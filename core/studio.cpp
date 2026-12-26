#include "studio.h"
#include "osc.h"
namespace sb {
namespace {
constexpr int kKey = 1 << 30;  // held for as long as a key is down
float gPool[kPool];
}  // namespace

void Studio::init(float sampleRate) {
    sr_ = sampleRate; buildTables();
    smooth_ = 1.f - pow2(-1.f / (.004f * sr_));  // mixer moves settle in a few ms
    for (int k = 0; k < kTracks; ++k) { strips_[k].init(sr_); for (int i = 0; i < strip::count; ++i) setStrip(k, i, kStripInfo[i].def); strips_[k].settle(); }
    echo_.init(sr_); room_.init(sr_); master_.init(sr_); duck_ = duckPeak_ = 0;
    for (int i = 0; i < master::count; ++i) setMaster(i, kMasterInfo[i].def);
    for (int k = 0; k < kTracks; ++k) { tracks_[k] = Track{}; setEngine(k, 0); }
    for (Voice& v : voices_) v = Voice{};
    for (int p = 0; p < kPatterns; ++p) clearPattern(p);
    age_ = 0; fired_ = 0; queued_ = 0; pattern_ = shown_ = 0; nextPattern_ = -1;
    playing_ = fill_ = song_ = false; shownRow_ = -1; rowCount_ = 0; lastStep_ = -1; seed_ = 1; nextScene_ = -1; restWait_ = moved_ = 0; rests_ = 0;
    setTempo(128.f);
}
void Studio::setEngine(int k, int e) {
    if (k < 0 || k >= kTracks || e < 0 || e >= kEngines) return;
    for (Voice& v : voices_) if (v.on && v.track == k) release(v);
    for (Auto& a : autos_) if (a.kind == kAutoParam && a.track == k) a.held = false;
    tracks_[k].engine = e;
    for (int i = 0; i < kParams; ++i) setParam(k, i, kInfo[e][i].def);
}
void Studio::setParam(int k, int i, float x) {
    if (k < 0 || k >= kTracks || i < 0 || i >= kParams || !(x == x)) return;
    const ParamInfo& p = kInfo[tracks_[k].engine][i];
    if (p.max <= p.min) return;
    x = clampf(x, p.min, p.max);
    if (Auto* a = driver(kAutoParam, k, i)) a->base = x; else rawParam(k, i, x);
}
void Studio::rawParam(int k, int i, float x) {
    const ParamInfo& p = kInfo[tracks_[k].engine][i];
    tracks_[k].p[i] = x;
    tracks_[k].bar[i] = p.log ? log2of(x / p.min) / log2of(p.max / p.min) : (x - p.min) / (p.max - p.min);
}
void Studio::setLfo(int k, int i, int shape, bool sync, float rate, bool retrig, int target, float amount) {
    if (k < 0 || k >= kTracks || i < 0 || i > 1 || !(rate == rate) || !(amount == amount)) return;
    Lfo& l = tracks_[k].lfo[i];
    l.shape = shape < 0 || shape > 5 ? 0 : shape; l.sync = sync; l.rate = clampf(rate, .01f, 256.f); l.retrig = retrig;
    l.target = target < 0 || target > kVolume ? int(kNone) : target; l.amount = clampf(amount, -1.f, 1.f);
    Track& t = tracks_[k]; t.moving = t.lfo[0].target >= 0 || t.lfo[1].target >= 0 || t.env[0].target >= 0 || t.env[1].target >= 0;
}
void Studio::setEnv(int k, int i, float attack, float decay, int target, float amount) {
    if (k < 0 || k >= kTracks || i < 0 || i > 1 || !(attack == attack) || !(decay == decay) || !(amount == amount)) return;
    Env& e = tracks_[k].env[i];
    e.attack = clampf(attack, .001f, 4.f); e.decay = clampf(decay, .01f, 10.f);
    e.target = target < 0 || target > kVolume ? int(kNone) : target; e.amount = clampf(amount, -1.f, 1.f);
    Track& t = tracks_[k]; t.moving = t.lfo[0].target >= 0 || t.lfo[1].target >= 0 || t.env[0].target >= 0 || t.env[1].target >= 0;
}
void Studio::setStrip(int k, int i, float x) {
    if (k < 0 || k >= kTracks || i < 0 || i >= strip::count || !(x == x)) return;
    x = clampf(x, kStripInfo[i].min, kStripInfo[i].max);
    if (Auto* a = driver(kAutoStrip, k, i)) a->base = x; else rawStrip(k, i, x);
}
void Studio::rawStrip(int k, int i, float x) { strips_[k].to[i] = x; strips_[k].moving = true; }
void Studio::setMaster(int i, float x) {
    if (i < 0 || i >= master::count || !(x == x)) return;
    x = clampf(x, kMasterInfo[i].min, kMasterInfo[i].max);
    if (Auto* a = driver(kAutoMaster, 0, i)) a->base = x; else rawMaster(i, x);
}
void Studio::rawMaster(int i, float x) {
    mp_[i] = x;
    if (i <= master::elevel) setEcho();
    else if (i <= master::rlevel) room_.set(mp_[master::decay], mp_[master::pre], mp_[master::rtone], mp_[master::rlevel]);
    else if (i >= master::sweep) master_.setSweep(mp_[master::sweep], mp_[master::edge]);
    else if (i >= master::glue) master_.set(mp_[master::glue], mp_[master::tape], mp_[master::wobble], mp_[master::gain]);
}
void Studio::setEcho() { echo_.set(kEchoSteps[int(mp_[master::time] + .5f)] * float(stepLen_), mp_[master::again], mp_[master::etone], mp_[master::elevel]); }
void Studio::setTrim(int k, float g) { if (k >= 0 && k < kTracks && g == g) tracks_[k].trim = clampf(g, .05f, 8.f); }
void Studio::setMix(int k, float level, float pan, bool mute, bool solo) {
    if (k < 0 || k >= kTracks) return;
    Track& t = tracks_[k];
    level = clampf(level, 0.f, 1.f); pan = clampf(pan, 0.f, 1.f); t.mute = mute; t.solo = solo;
    if (Auto* a = driver(kAutoLevel, k, 0)) a->base = level; else t.level = level;
    if (Auto* a = driver(kAutoPan, k, 0)) a->base = pan; else t.pan = pan;
}
void Studio::setStep(int p, int k, int s, const Step& x) {
    if (p < 0 || p >= kPatterns || k < 0 || k >= kTracks || s < 0 || s >= kMaxSteps) return;
    Step& d = steps_[p][k][s];
    d = x;
    if (d.count > kNotes) d.count = kNotes;
    for (uint8_t& n : d.note) if (n > 127) n = 127;
    if (d.chance > 100) d.chance = 100;
    if (d.ratchet < 1) d.ratchet = 1;
    if (d.ratchet > 8) d.ratchet = 8;
    if (d.cond > 72 || (d.cond > 2 && d.cond < 17)) d.cond = 0;
    d.vel = d.vel == d.vel ? clampf(d.vel, 0.f, 1.f) : .85f; d.micro = d.micro == d.micro ? clampf(d.micro, -.5f, .5f) : 0.f;
    d.locks.n = 0;
}
void Studio::addLock(int p, int k, int s, int index, float value) {
    if (p < 0 || p >= kPatterns || k < 0 || k >= kTracks || s < 0 || s >= kMaxSteps || index < 0 || index >= kParams || !(value == value)) return;
    Locks& l = steps_[p][k][s].locks;
    if (l.n < kLocks) { l.index[l.n] = uint8_t(index); l.value[l.n++] = value; }
}
void Studio::setLength(int p, int k, int n) {
    if (p < 0 || p >= kPatterns || k < 0 || k >= kTracks) return;
    length_[p][k] = uint8_t(n < 1 ? 1 : (n > kMaxSteps ? kMaxSteps : n));
}
void Studio::clearPattern(int p) {
    if (p < 0 || p >= kPatterns) return;
    for (int k = 0; k < kTracks; ++k) { length_[p][k] = 32; for (Step& s : steps_[p][k]) s = Step{}; }
}
void Studio::setPattern(int p) {
    if (p < 0 || p >= kPatterns) return;
    if (song_) releaseAutos();
    song_ = false; if (shownRow_ >= 0) shownRow_ = -1;     // choosing a pattern leaves the song
    nextScene_ = -1; if (playing_) nextPattern_ = p; else { pattern_ = shown_ = p; nextPattern_ = -1; }
}
void Studio::setArp(int k, int mode, float every, int octaves) {
    if (k < 0 || k >= kTracks || !(every == every)) return;
    Track& t = tracks_[k];
    t.arp = mode < 0 || mode > 5 ? 0 : mode; t.arpEvery = clampf(every, .25f, 16.f); t.octaves = octaves < 1 ? 1 : (octaves > 4 ? 4 : octaves);
}
void Studio::setTempo(float bpm) {
    if (!(bpm == bpm)) return;
    bpm_ = clampf(bpm, 40.f, 240.f);
    if (playing_ && clock_ > 0) { pos0_ += (double(clock_) - clock0_) / stepLen_; clock0_ = double(clock_); }  // count from here on
    stepLen_ = double(sr_) * 60.0 / double(bpm_) / 4.0;
    setEcho();
}
void Studio::play() {
    releaseAutos(); song_ = false; songAt_ = 0; shownRow_ = -1;
    clock_ = next_ = start_ = 0; clock0_ = pos0_ = 0; queued_ = 0; playing_ = true;
    if (nextPattern_ >= 0) { pattern_ = nextPattern_; nextPattern_ = -1; }
    nextScene_ = -1; if (restWait_) { rests_ = nextRests_; restWait_ = 0; } moved_ = 0;
    for (Track& t : tracks_) { t.heldCount = 0; t.lfo[0].phase = t.lfo[1].phase = 0; }
}
void Studio::setSong(int n) { rowCount_ = n < 0 ? 0 : (n > kRows ? kRows : n); if (!rowCount_) song_ = false; else if (row_ >= rowCount_) row_ = rowCount_ - 1; }
void Studio::setSongRow(int i, int p, int bars, uint32_t mute, bool fill, bool on) { if (i >= 0 && i < kRows && p >= 0 && p < kPatterns) { rows_[i].on = on; rows_[i].mute = mute; rows_[i].fill = fill; rows_[i].pattern = uint8_t(p); rows_[i].bars = uint8_t(bars < 1 ? 1 : (bars > 64 ? 64 : bars)); } }
void Studio::playSong(int from) {
    if (!rowCount_) return;
    nextPattern_ = -1; play();
    row_ = from < 0 || from >= rowCount_ ? 0 : from; pattern_ = shown_ = rows_[row_].pattern; rowStart_ = 0; shownRow_ = row_; song_ = true;
    for (int i = row_; i > 0 && rows_[i].on && rows_[i].pattern == rows_[i - 1].pattern; --i) start_ -= int64_t(rows_[i - 1].bars) * kBar;  // where the pattern would be by now
    for (int i = 0; i < row_; ++i) songAt_ += double(int(rows_[i].bars) * kBar);
    for (Clip& c : clips_) c.on = c.done = false;
    autoAt_ = -1; laneFade_ = 1.f; for (Auto& a : autos_) a.at = 0;
}

// ---------- automation ----------
Auto* Studio::driver(int kind, int k, int i) { for (int j = 0; j < autoCount_; ++j) { Auto& a = autos_[j]; if (a.held && a.kind == kind && (kind == kAutoMaster || a.track == k) && a.index == i) return &a; } return nullptr; }
float Studio::knobNow(const Auto& a) const {
    const Track& t = tracks_[a.track];
    return a.kind == kAutoParam ? t.p[a.index] : a.kind == kAutoStrip ? strips_[a.track].to[a.index] : a.kind == kAutoLevel ? t.level : a.kind == kAutoPan ? t.pan : mp_[a.index];
}
void Studio::knobTo(const Auto& a, float v) {
    if (a.kind == kAutoParam) rawParam(a.track, a.index, v); else if (a.kind == kAutoStrip) rawStrip(a.track, a.index, v);
    else if (a.kind == kAutoLevel) tracks_[a.track].level = v; else if (a.kind == kAutoPan) tracks_[a.track].pan = v; else rawMaster(a.index, v);
}
void Studio::applyAutos() {
    const float here = float(songAt_ + pos0_ + (double(clock_) - clock0_) / stepLen_);
    for (int j = 0; j < autoCount_; ++j) {
        Auto& a = autos_[j]; if (!a.n || a.kind >= kAutoRest) continue;
        if (!a.held) { a.base = knobNow(a); a.held = true; }
        while (a.at + 1 < a.n && a.pos[a.at + 1] <= here) ++a.at;
        float x = a.val[a.at];
        if (here > a.pos[a.at] && a.at + 1 < a.n) x += (a.val[a.at + 1] - x) * (here - a.pos[a.at]) / (a.pos[a.at + 1] - a.pos[a.at]);
        if (a.kind == kAutoLevel || a.kind == kAutoPan) { knobTo(a, x); continue; }
        const ParamInfo& q = a.kind == kAutoParam ? kInfo[tracks_[a.track].engine][a.index] : a.kind == kAutoStrip ? kStripInfo[a.index] : kMasterInfo[a.index];
        if (q.max <= q.min) continue;
        const float v = q.log ? q.min * pow2(x * log2of(q.max / q.min)) : q.min + x * (q.max - q.min);
        if (v != knobNow(a)) knobTo(a, clampf(v, q.min, q.max));
    }
}
void Studio::releaseAutos() { for (Auto& a : autos_) if (a.held) { a.held = false; knobTo(a, a.base); } }
void Studio::setAuto(int i, int kind, int k, int index) {
    if (i < 0 || i >= kAutos) return;
    releaseAutos(); Auto& a = autos_[i]; a = Auto{};
    if (kind < 0 || kind > kAutoFill || k < 0 || k >= kTracks || index < 0 || index >= (kind == kAutoParam ? kParams : kind == kAutoStrip ? int(strip::count) : kind == kAutoMaster ? int(master::count) : 1)) return;
    a.kind = kind; a.track = k; a.index = index;
}
void Studio::addPoint(int i, float pos, float v) {
    if (i < 0 || i >= kAutos || !(pos == pos) || !(v == v)) return;
    Auto& a = autos_[i]; if (a.n >= kPoints || (a.n && pos <= a.pos[a.n - 1])) return;
    a.pos[a.n] = pos; a.val[a.n++] = clampf(v, 0.f, 1.f);
}
bool Studio::gate(int kind, int k, int64_t n) const {
    const float here = float(songAt_ + double(n)) + 1e-3f;
    for (int j = 0; j < autoCount_; ++j) { const Auto& a = autos_[j]; if (a.kind != kind || a.track != k || !a.n) continue; int i = 0; while (i + 1 < a.n && a.pos[i + 1] <= here) ++i; return a.val[i] >= .5f; }
    return false;
}
void Studio::setAutos(int n) { releaseAutos(); autoCount_ = n < 0 ? 0 : (n > kAutos ? kAutos : n); drawn_ = false; for (int i = 0; i < autoCount_; ++i) drawn_ = drawn_ || autos_[i].kind < kAutoRest; autoAt_ = -1; for (Auto& a : autos_) a.at = 0; }

// ---------- audio lanes ----------
void Studio::setClip(int i, int lane, int source, double pos, int from, int len, float gain, float fin, float fout) {
    if (i < 0 || i >= kClips) return;
    Clip& c = clips_[i]; c = Clip{};
    if (lane < 0 || lane >= kLanes || source < 0 || source >= kSources || !(pos == pos) || !(gain == gain) || !(fin == fin) || !(fout == fout)) return;
    c.lane = lane; c.source = source; c.pos = pos; c.from = from < 0 ? 0 : from; c.len = len < 0 ? 0 : len; c.gain = clampf(gain, 0.f, 16.f); c.fin = clampf(fin, 0.f, 60.f); c.fout = clampf(fout, 0.f, 60.f);
}
void Studio::setClips(int n) { clipCount_ = n < 0 ? 0 : (n > kClips ? kClips : n); }
void Studio::setLane(int i, float level, float pan, bool mute, bool solo, float echo, float room) {
    if (i < 0 || i >= kLanes || !(level == level) || !(pan == pan) || !(echo == echo) || !(room == room)) return;
    Lane& a = lanes_[i]; a.level = clampf(level, 0.f, 1.f); a.pan = clampf(pan, 0.f, 1.f); a.mute = mute; a.solo = solo; a.echo = clampf(echo, 0.f, 1.f); a.room = clampf(room, 0.f, 1.f);
}
void Studio::lanes(float* l, float* r, int n, bool solo, bool& echo, bool& room) {
    const float step = song_ ? 0.f : 1.f / (.005f * sr_), fade = laneFade_;  // a stop in the middle of a clip does not click
    laneFade_ = laneFade_ > step * float(n) ? laneFade_ - step * float(n) : 0.f;
    for (int j = 0; j < kLanes; ++j) {
        Lane& a = lanes_[j]; bool any = false;
        const float g = !a.mute && (!solo || a.solo) ? a.level * a.level * 1.4142f : 0.f, gl = g * sin1(.25f + a.pan * .25f), gr = g * sin1(a.pan * .25f);
        for (int q = 0; q < clipCount_; ++q) {
            Clip& c = clips_[q]; if (c.lane != j || c.done) continue;
            const Source& s = sources_[c.source];
            if (!c.on) {
                if (!song_ || !playing_) continue;
                const int64_t due = sampleOf(c.pos - songAt_);
                if (due >= clock_ + n) continue;
                c.on = true; c.at = clock_ - due; c.ran = c.at > 0 || c.from > 0 ? 0 : 64;
            }
            const double inc = double(s.rate / sr_); const int left = s.len - c.from, len = c.len < left ? c.len : left;
            if (len < 1 || !s.data) { c.on = false; c.done = true; continue; }
            if (!any) { any = true; for (int i = 0; i < n; ++i) laneBus_[0][i] = laneBus_[1][i] = 0.f; }
            const float total = float(double(len) / inc), up = c.fin * sr_, down = c.fout * sr_;
            const double over = double(left - len) / inc; const float extra = down > 0.f ? 0.f : (over < 64.0 ? float(int(over)) : 64.f);  // a cut in the middle of a sound fades past its end, so two halves add up to the whole
            for (int i = 0; i < n; ++i, ++c.at) {
                if (c.at < 0) continue;
                const double x = double(c.at) * inc; if (float(c.at) >= total + extra || x >= double(left)) { c.on = false; c.done = true; break; }
                float e = c.gain * (fade - step * float(i) > 0.f ? fade - step * float(i) : 0.f);
                if (up > 0.f && float(c.at) < up) e *= float(c.at) / up;
                if (down > 0.f && total - float(c.at) < down) e *= (total - float(c.at)) / down;
                if (extra > 0.f && float(c.at) >= total) e *= 1.f - (float(c.at) - total + 1.f) * (1.f / 64.f) > 0.f ? 1.f - (float(c.at) - total + 1.f) * (1.f / 64.f) : 0.f;
                if (c.ran < 64) e *= float(++c.ran) * (1.f / 64.f);
                const int k = c.from + int(x); const float f = float(x - double(int(x)));
                for (int side = 0; side < (s.stereo ? 2 : 1); ++side) {
                    const float* d = s.data + side * s.cap; float y = d[k];
                    if (f != 0.f) {
                        const float a0 = k > 0 ? d[k - 1] : 0.f, b = d[k], c0 = k + 1 < s.len ? d[k + 1] : 0.f, e0 = k + 2 < s.len ? d[k + 2] : 0.f;
                        const float c1 = .5f * (c0 - a0), c2 = a0 - 2.5f * b + 2.f * c0 - .5f * e0, c3 = .5f * (e0 - a0) + 1.5f * (b - c0);
                        y = ((c3 * f + c2) * f + c1) * f + b;
                    }
                    laneBus_[side][i] += y * e; if (!s.stereo) laneBus_[1][i] += y * e;
                }
            }
        }
        if (!any) { a.live = false; continue; }
        if (!a.live) { a.live = true; a.gl = gl; a.gr = gr; }
        const bool e = a.echo > 0.f, m = a.room > 0.f; echo = echo || e; room = room || m;
        for (int i = 0; i < n; ++i) {
            a.gl += (gl - a.gl) * smooth_; a.gr += (gr - a.gr) * smooth_;
            const float x = laneBus_[0][i] * a.gl, y = laneBus_[1][i] * a.gr; l[i] += x; r[i] += y;
            if (taps_) { tap_[kTracks + j][0][off_ + i] = x * .56f; tap_[kTracks + j][1][off_ + i] = y * .56f; }
            if (e) el_[i] += (x + y) * a.echo * a.echo * .7071f;
            if (m) { rl_[i] += x * a.room * a.room; rr_[i] += y * a.room * a.room; }
            const float p = absf(x) > absf(y) ? absf(x) : absf(y); if (p > a.peak) a.peak = p;
        }
    }
    if (!song_ && laneFade_ <= 0.f) for (Clip& c : clips_) if (c.on) { c.on = false; c.done = true; }
}
float* Studio::sourceBegin(int i, int len, bool stereo) {
    if (i < 0 || i >= kSources) return nullptr;
    for (Clip& c : clips_) if (c.source == i) { c.on = false; }
    Source& s = sources_[i]; s = Source{};
    if (len < 1 || len > kSourceMax) return nullptr;
    int at = 0; float* d = room(stereo ? len * 2 : len, at);
    if (d) { s.data = d; s.at = at; s.cap = len; s.stereo = stereo; }
    return d;
}
void Studio::sourceEnd(int i, int len, float rate) { if (i >= 0 && i < kSources) { Source& s = sources_[i]; s.len = len < 0 ? 0 : (len > s.cap ? s.cap : len); s.rate = clampf(rate, 4000.f, 192000.f); } }
void Studio::stop() {
    releaseAutos();
    song_ = false; shownRow_ = -1;
    playing_ = false; lastStep_ = -1; queued_ = 0;
    if (nextPattern_ >= 0) { pattern_ = shown_ = nextPattern_; nextPattern_ = -1; }
    if (restWait_) { rests_ = nextRests_; restWait_ = 0; }
    if (nextScene_ >= 0) { pattern_ = shown_ = nextScene_; rests_ = sceneRests_; nextScene_ = -1; }
    for (Voice& v : voices_) if (v.on) release(v);
}
void Studio::release(Voice& v) { if (v.fadeStep == 0.f) v.fadeStep = 1.f / (.002f * sr_); }
int Studio::activeVoices() const { int n = 0; for (const Voice& v : voices_) n += v.on && v.fadeStep == 0.f; return n; }

void Studio::trigger(int k, float vel, float note) {
    if (k < 0 || k >= kTracks || !(vel == vel) || !(note == note)) return;
    const uint8_t n = uint8_t(clampf(note, 0.f, 127.f) + .5f);
    if (!song_) releaseAutos();
    hit(k, clampf(vel, 0.f, 1.f), &n, 1, 0, nullptr);
}
void Studio::noteOn(int k, float vel, float note) {
    if (k < 0 || k >= kTracks || !(vel == vel) || !(note == note)) return;
    const uint8_t n = uint8_t(clampf(note, 0.f, 127.f) + .5f); Track& t = tracks_[k]; const uint32_t last = t.hit;
    const bool drum = t.engine == kKick || t.engine == kSnare || t.engine == kHat || t.engine == kClap || t.engine == kPerc;
    if (!song_) releaseAutos();
    hit(k, clampf(vel, 0.f, 1.f), &n, 1, drum ? 0 : kKey, nullptr);
    t.hit = last;                                     // a tie in the pattern never takes hold of a note that is played by hand
}
void Studio::noteOff(int k, float note) { for (Voice& v : voices_) if (v.on && v.track == k && v.hold > kKey / 2 && v.note0 == note) v.hold = 0; }
void Studio::setBend(int k, float x) { if (k >= 0 && k < kTracks && x == x) tracks_[k].bend = clampf(x, -24.f, 24.f); }
void Studio::setScene(int p, uint32_t rests, int bars) {
    if (p < 0 || p >= kPatterns) return;
    setPattern(p); restWait_ = 0; if (!playing_) { rests_ = rests; return; }
    nextPattern_ = -1; nextScene_ = p; sceneRests_ = rests; sceneBars_ = bars < 1 ? 1 : (bars > 16 ? 16 : bars);
}
void Studio::setRests(uint32_t mask, bool now) { if (nextScene_ >= 0) sceneRests_ = mask; if (!playing_) { rests_ = mask; restWait_ = 0; } else { nextRests_ = mask; restWait_ = now ? 1 : 2; } }
// A new attack, one note or a chord. Poly engines let up to 4 voices ring; the others cut their last hit.
void Studio::hit(int k, float vel, const uint8_t* note, int count, int hold, const Locks* locks) {
    Track& t = tracks_[k];
    if ((t.engine == kSampler || t.engine == kGrain) && t.sampleLen < 2) return;
    if (!kPoly[t.engine]) for (Voice& v : voices_) if (v.on && v.track == k) release(v);
    t.hit = ++age_;
    for (int i = 0; i < count; ++i) spawn(k, vel, note[i], i, hold, locks);
}
void Studio::spawn(int k, float vel, int note, int index, int hold, const Locks* locks) {
    const Track& t = tracks_[k];
    auto trim = [&](int limit, bool all) {
        int n = 0; Voice* old = nullptr;
        for (Voice& v : voices_) if (v.on && v.fadeStep == 0.f && (all || v.track == k)) { ++n; if (!old || v.age < old->age) old = &v; }
        if (n >= limit) release(*old);
    };
    trim(kNotes, false);
    trim(kVoices, true);
    Voice* slot = nullptr;
    for (Voice& v : voices_) if (!v.on) { slot = &v; break; }
    if (!slot) for (Voice& v : voices_) if (!slot || v.fade < slot->fade) slot = &v;  // the one closest to silence
    *slot = Voice{};
    Voice& v = *slot;
    v.on = true; v.track = k; v.engine = t.engine; v.age = ++age_; v.hit = t.hit; v.index = index; v.hold = hold;
    v.vel = vel; v.note = v.target = v.note0 = float(note); v.hz = midiHz(v.note);
    if (locks) v.locks = *locks;
    v.rnd.s = 0x9E3779B9u * (v.age + 1u) | 1u;
    v.env = v.env2 = 1.f; v.cut = -1.f;
    if (kSlow[t.engine]) { v.env = 0.f; v.rising = true; }
    if (t.engine == kSuper || t.engine == kStrings || t.engine == kPerc) for (int i = 0; i < 9; ++i) v.z[i] = t.engine == kPerc ? 0.f : .5f * (v.rnd.next() + 1.f) * .999f;
    if (t.engine == kAnalog) { v.ph[1] = .37f; v.ph[2] = .11f; }
    if (t.engine == kHat) for (int i = 0; i < 6; ++i) v.ph[i] = .5f * (v.rnd.next() + 1.f) * .999f;
    if (t.engine == kSampler) {
        float from = t.p[p_sampler::start];
        for (int i = 0; i < v.locks.n; ++i) if (v.locks.index[i] == p_sampler::start) from = v.locks.value[i];
        double a = 0, b = t.sampleLen;
        if (t.slices) { v.slice = ((note - 60) % t.slices + t.slices) % t.slices; a = t.slice[v.slice]; if (v.slice + 1 < t.slices) b = t.slice[v.slice + 1]; }
        v.pos = a + double(clampf(from, 0.f, .999f)) * (b - a);
    }
}

float Studio::luck(uint32_t a, uint32_t b) const {
    uint32_t x = seed_ * 0x9E3779B9u ^ a * 0x85EBCA6Bu ^ b * 0xC2B2AE35u;
    x ^= x >> 16; x *= 0x7FEB352Du; x ^= x >> 15; x *= 0x846CA68Bu; x ^= x >> 16;
    return float(x >> 8) * (1.f / 16777216.f);
}
void Studio::push(const Event& e) {
    if (queued_ >= int(sizeof queue_ / sizeof queue_[0])) return;
    int i = queued_++;
    for (; i > 0 && queue_[i - 1].pos > e.pos; --i) queue_[i] = queue_[i - 1];
    queue_[i] = e;
}
// Decides everything step n will play. Runs half a step early, the most a step can be moved forward in time.
void Studio::plan(int64_t n) {
    if (song_ && n - rowStart_ >= int64_t(rows_[row_].bars) * kBar) {
        if (row_ + 1 >= rowCount_) { Event e; e.track = -2; e.pos = double(n); push(e); return; }
        ++row_; if (!rows_[row_].on || rows_[row_].pattern != pattern_) nextPattern_ = rows_[row_].pattern;
        rowStart_ = n;
    }
    if (!song_ && restWait_ && (restWait_ == 1 || n % kBar == 0)) { rests_ = nextRests_; restWait_ = 0; }
    bool begins = n == 0;
    if (!song_ && nextScene_ >= 0 && n % (int64_t(sceneBars_) * kBar) == 0) { pattern_ = nextScene_; rests_ = sceneRests_; nextScene_ = -1; start_ = n; begins = true; }
    const bool fill = fill_ || (song_ && gate(kAutoFill, 0, n)) || (song_ && rows_[row_].fill && n - rowStart_ >= int64_t(rows_[row_].bars - 1) * kBar);
    if (nextPattern_ >= 0 && (n - start_) % kBar == 0) { pattern_ = nextPattern_; nextPattern_ = -1; start_ = n; begins = true; }
    if (!song_) {                                     // what the performance did, for the one who writes it down
        if (begins) move(n, 0, uint32_t(pattern_));
        if (n == 0 || rests_ != toldRests_) move(n, 1, toldRests_ = rests_);
        if (n == 0 || fill != toldFill_) move(n, 2, uint32_t(toldFill_ = fill));
    }
    const uint32_t rests = song_ ? rows_[row_].mute : rests_;
    Event g; g.pos = double(n); g.step = int(n - start_); g.pattern = pattern_; g.count = song_ ? row_ : -1; push(g);
    for (int k = 0; k < kTracks; ++k) {
        Track& t = tracks_[k];
        const int len = length_[pattern_][k];
        const int64_t in = n - start_, pass = in / len;
        const Step* row = steps_[pattern_][k];
        const Step& s = row[in % len];
        bool go = s.count > 0;
        if (s.cond == 1) go = go && fill;
        else if (s.cond == 2) go = go && !fill;
        else if (s.cond > 2) go = go && pass % ((s.cond - 1) / 8) == (s.cond - 1) % 8;
        if (go && s.chance < 100) go = luck(uint32_t(k), uint32_t(n)) * 100.f < float(s.chance);
        if ((rests >> k & 1u) || (song_ && gate(kAutoRest, k, n))) go = false;
        if (!go) { t.heldCount = 0; continue; }
        Event e; e.track = k; e.count = s.count; e.vel = s.vel; e.locks = s.locks;
        for (int i = 0; i < kNotes; ++i) e.note[i] = s.note[i];
        const double at = double(n) + double(s.micro);
        if (t.arp) {
            if (!s.tie || !t.heldCount) t.heldAt = n;
            t.heldCount = s.count;
            for (int i = 0; i < s.count; ++i) {  // low to high, unless played as written
                int j = i; const uint8_t x = s.note[i];
                if (t.arp != 5) for (; j > 0 && t.held[j - 1] > x; --j) t.held[j] = t.held[j - 1];
                t.held[j] = x;
            }
            const int all = s.count * t.octaves, turn = t.arp == 3 && all > 1 ? 2 * all - 2 : all;
            const double every = double(t.arpEvery) > .66 && double(t.arpEvery) < .67 ? 2.0 / 3.0 : (double(t.arpEvery) > 1.33 && double(t.arpEvery) < 1.34 ? 4.0 / 3.0 : double(t.arpEvery)), gone = double(n - t.heldAt);
            int64_t i = int64_t(gone / every);
            while (double(i) * every < gone - 1e-6) ++i;
            for (; double(i) * every < gone + 1.0 - 1e-6; ++i) {
                int j = int(i % turn);
                if (t.arp == 2) j = all - 1 - j;
                else if (t.arp == 3 && j >= all) j = 2 * all - 2 - j;
                else if (t.arp == 4) j = int(luck(uint32_t(k) + 64u, uint32_t(t.heldAt * 64 + i)) * float(all));
                const int note = t.held[j % s.count] + 12 * (j / s.count);
                e.count = 1; e.note[0] = uint8_t(note > 127 ? 127 : note); e.tie = false; e.pos = at + double(i) * every - gone;
                push(e);
            }
            continue;
        }
        const Step& after = row[(in + 1) % len];
        for (int j = 0; j < s.ratchet; ++j) {
            e.tie = s.tie && j == 0; e.pos = at + double(j) / double(s.ratchet);
            e.hold = j == s.ratchet - 1 && after.count && after.tie ? float(double(n + 1) + double(after.micro) - e.pos) : 0.f;
            push(e);
        }
    }
}
void Studio::fire(const Event& e) {
    if (e.track == -2) { playing_ = song_ = false; lastStep_ = -1; queued_ = 0; shownRow_ = -2; return; }  // what sounds may ring out
    if (e.track < 0) { shownRow_ = e.count; lastStep_ = e.step; shown_ = e.pattern; ++fired_; return; }
    Track& t = tracks_[e.track];
    if (logs_) for (int i = 0; i < e.count && logged_ < kLog; ++i) { float* o = log_[logged_++]; o[0] = float(songAt_ + e.pos); o[1] = float(e.track); o[2] = float(e.note[i]); o[3] = e.vel; o[4] = e.hold; o[5] = e.tie ? 1.f : 0.f; }
    const int hold = e.hold > 0.f ? int(double(e.hold) * stepLen_) + 2 : 0;
    Voice* mine[kNotes] = {}; bool any = false;
    if (e.tie) for (Voice& v : voices_) if (v.on && v.fadeStep == 0.f && v.track == e.track && v.engine == t.engine && v.hit == t.hit) { mine[v.index] = &v; any = true; }
    if (!any) { hit(e.track, e.vel, e.note, e.count, hold, &e.locks); return; }
    for (int i = 0; i < kNotes; ++i) {
        Voice* v = mine[i];
        if (i >= e.count) { if (v) release(*v); continue; }
        if (!v) { spawn(e.track, e.vel, e.note[i], i, hold, &e.locks); continue; }
        v->target = float(e.note[i]); v->glide = (v->target - v->note) / (.06f * sr_); v->hold = hold; v->locks = e.locks;
    }
}

// The pool never moves what is in it, so a sample that plays is never disturbed: each new one takes the first gap that fits.
float* Studio::sampleBegin(int k, int len) {
    if (k < 0 || k >= kTracks) return nullptr;
    for (Voice& v : voices_) if (v.track == k && (v.engine == kSampler || v.engine == kGrain)) v.on = false;
    Track& t = tracks_[k];
    t.sampleLen = t.sampleCap = t.slices = 0; t.sample = nullptr;
    if (len < 1 || len > kSampleMax) return nullptr;
    int at = 0; float* d = room(len, at);
    if (d) { t.sampleAt = at; t.sampleCap = len; t.sample = d; }
    return d;
}
float* Studio::room(int len, int& at) const {
    for (at = 0; at + len <= kPool;) {
        int next = -1;
        for (const Track& o : tracks_) if (o.sampleCap && at < o.sampleAt + o.sampleCap && o.sampleAt < at + len) next = o.sampleAt + o.sampleCap;
        for (const Source& o : sources_) { const int c = o.stereo ? o.cap * 2 : o.cap; if (c && at < o.at + c && o.at < at + len) next = o.at + c; }
        if (next < 0) return gPool + at;
        at = next;
    }
    return nullptr;
}
void Studio::sampleEnd(int k, int len, float rate) {
    if (k < 0 || k >= kTracks) return;
    tracks_[k].sampleLen = len < 0 ? 0 : (len > tracks_[k].sampleCap ? tracks_[k].sampleCap : len);
    tracks_[k].sampleRate = clampf(rate, 4000.f, 192000.f);
}
void Studio::setSlice(int k, int i, int at) { if (k >= 0 && k < kTracks && i >= 0 && i < kSlices) tracks_[k].slice[i] = at < 0 ? 0 : (at > tracks_[k].sampleLen ? tracks_[k].sampleLen : at); }
void Studio::setSlices(int k, int n) { if (k >= 0 && k < kTracks) tracks_[k].slices = n < 0 ? 0 : (n > kSlices ? kSlices : n); }

float Studio::wobble(const Lfo& l, const Voice& v, int k, int i, int at) const {
    const double inc = l.sync ? 1.0 / (double(l.rate) * stepLen_) : double(l.rate) / double(sr_);
    const double x = l.retrig ? double(v.life) * inc : l.phase + double(at) * inc;
    const int64_t turn = int64_t(x); const float p = float(x - double(turn));
    switch (l.shape) {
        case 0: return sin1(p);
        case 1: return p < .25f ? 4.f * p : (p < .75f ? 2.f - 4.f * p : 4.f * p - 4.f);
        case 2: return 2.f * p - 1.f;
        case 3: return 1.f - 2.f * p;
        case 4: return p < .5f ? 1.f : -1.f;
        default: return 2.f * luck(uint32_t(k * 2 + i) + 128u + (l.retrig ? v.hit * 97u : 0u), uint32_t(turn)) - 1.f;
    }
}
// Adds n samples of one voice to its track's bus. Glides and modulation move every 32 samples.
void Studio::render(Voice& v, float* out, int n) {
    int at = 0;
    while (n > 0 && v.on) {
        const int m = (v.glide != 0.f || tracks_[v.track].moving) && n > 32 ? 32 : n;
        if (v.glide != 0.f) {
            v.note += v.glide * float(m);
            if ((v.glide > 0.f) == (v.note >= v.target)) { v.note = v.target; v.glide = 0.f; }
            v.hz = midiHz(v.note);
        }
        voice(v, out, m, at); v.life += m; out += m; n -= m; at += m;
    }
}
void Studio::voice(Voice& v, float* out, int n, int at) {
    const Track& t = tracks_[v.track];
    float p[kParams], note = v.note, hz = v.hz, loud = 1.f;
    for (int i = 0; i < kParams; ++i) p[i] = t.p[i];
    const bool own = v.engine == t.engine;
    if (t.bend != 0.f) { note += t.bend; hz = midiHz(note); }
    if (own) for (int i = 0; i < v.locks.n; ++i) { const ParamInfo& q = kInfo[v.engine][v.locks.index[i]]; p[v.locks.index[i]] = clampf(v.locks.value[i], q.min, q.max); }
    if (own && t.moving) {
        float add[kParams] = {}, bend = 0.f; bool any[kParams] = {};
        auto apply = [&](int target, float amount, float x, float up) {  // x: the shape; up: the same from 0 to 1, for volume
            if (target < 0) return;
            if (target < kParams) { add[target] += amount * x; any[target] = true; }
            else if (target == kPitch) bend += amount * absf(amount) * 24.f * x;
            else loud *= amount >= 0.f ? 1.f - amount + amount * up : 1.f + amount * up;
        };
        for (int i = 0; i < 2; ++i) if (t.lfo[i].target >= 0) { const float x = wobble(t.lfo[i], v, v.track, i, at); apply(t.lfo[i].target, t.lfo[i].amount, x, .5f + .5f * x); }
        for (const Env& e : t.env) if (e.target >= 0) {
            const float s = float(v.life) / sr_, x = s < e.attack ? s / e.attack : pow2(-9.965784f * (s - e.attack) / e.decay);
            apply(e.target, e.amount, x, x);
        }
        for (int i = 0; i < kParams; ++i) if (any[i]) {
            const ParamInfo& q = kInfo[v.engine][i];
            if (q.max <= q.min) continue;
            float b = t.bar[i];
            for (int j = 0; j < v.locks.n; ++j) if (v.locks.index[j] == i) b = q.log ? log2of(p[i] / q.min) / log2of(q.max / q.min) : (p[i] - q.min) / (q.max - q.min);
            b = clampf(b + add[i], 0.f, 1.f);
            p[i] = q.log ? q.min * pow2(b * log2of(q.max / q.min)) : q.min + b * (q.max - q.min);
        }
        if (bend != 0.f) { note += bend; hz = midiHz(note); }
    }
    if (v.life == 0) v.loud = loud;
    const float vol = v.vel * v.vel * t.trim;
    float buf[kBlock];
    bool done = false;
    switch (v.engine) {
        case kKick: {
            using namespace p_kick;
            const float d = decay60(p[decay], sr_), dp = decay60(p[sweept] * 3.f, sr_), dc = decay60(.012f, sr_);
            const float base = p[tune] * semis(note - 36.f) / sr_, k = 1.f + p[drive] * 7.f, norm = .82f / softClip(k * .9f), ck = p[click] * .5f;
            for (int i = 0; i < n; ++i) {
                turn(v.ph[0], clampf(base * semis(p[sweep] * v.env2), 0.f, .45f));
                const float s = softClip(sin1(v.ph[0]) * v.env * k * .9f) * norm;
                buf[i] = s + v.rnd.next() * ck * v.amp;
                if (v.t++ == 0) v.amp = 1.f;
                if (v.hold > 0) --v.hold; else v.env *= d;
                v.env2 *= dp; v.amp *= dc;
            }
            done = v.env < 1e-4f;
            break;
        }
        case kSnare: {
            using namespace p_snare;
            const float db = decay60(p[body], sr_), dn = decay60(p[decay], sr_), w = p[tune] * semis(note - 60.f) / sr_;
            v.f1.set(p[tone], .7f, sr_);
            for (int i = 0; i < n; ++i) {
                const float bend = 1.f + v.env * v.env * .6f;
                turn(v.ph[0], w * bend); turn(v.ph[1], w * 1.78f * bend);
                const float x = v.rnd.next(); v.f1.tick(x);
                buf[i] = (sin1(v.ph[0]) * .6f + sin1(v.ph[1]) * .3f) * v.env * (1.f - p[snap] * .5f) + v.f1.hp(x) * v.env2 * p[snap] * .75f;
                v.env *= db; v.env2 *= dn;
            }
            done = v.env < 1e-4f && v.env2 < 1e-4f;
            break;
        }
        case kHat: {
            using namespace p_hat;
            constexpr float ratio[6] = {1.f, 1.342f, 1.2312f, 1.6532f, 1.9523f, 2.1523f};
            const float d = decay60(p[decay], sr_), w = p[tune] * semis(note - 60.f) / sr_;
            v.f1.set(p[tone], .9f, sr_); v.f2.set(p[tone] * .8f, .7f, sr_);
            for (int i = 0; i < n; ++i) {
                float m = 0.f;
                for (int j = 0; j < 6; ++j) { const float dj = clampf(w * ratio[j] * 2.f, 0.f, .45f); turn(v.ph[j], dj); m += square(v.ph[j], dj); }
                const float x = m * .22f * p[metal] + v.rnd.next() * (1.f - p[metal]) * .8f;
                v.f1.tick(x); const float h = v.f1.hp(x); v.f2.tick(h);
                buf[i] = v.f2.hp(h) * v.env * 3.4f;
                v.env *= d;
            }
            done = v.env < 1e-4f;
            break;
        }
        case kClap: {
            using namespace p_clap;
            const float d = decay60(p[decay], sr_), db = decay60(p[spread] * 1.6f, sr_);
            const int gap = int(p[spread] * sr_);
            v.f1.set(p[tone] * semis(note - 60.f), 3.2f - 2.5f * p[width], sr_);
            for (int i = 0; i < n; ++i) {
                if (v.t < gap * 3 && v.t % gap == 0) v.env = 1.f;       // three short claps, then the room
                if (v.t == gap * 3) { v.env = 0.f; v.env2 = 1.f; }
                const float e = v.t < gap * 3 ? v.env : v.env2;
                v.f1.tick(v.rnd.next());
                buf[i] = v.f1.bp * v.f1.k * e * 1.7f;
                if (v.t < gap * 3) v.env *= db; else v.env2 *= d;
                ++v.t;
            }
            done = v.t > gap * 3 && v.env2 < 1e-4f;
            break;
        }
        case kAcid: {
            using namespace p_acid;
            const float acc = v.vel > .9f ? p[accent] : 0.f;
            const float d = decay60(p[decay] * (1.f - acc * .5f), sr_), da = decay60(p[length] * 2.5f, sr_), dph = clampf(hz / sr_, 0.f, .45f);
            const float k = 1.f + p[drive] * 5.f, norm = 1.f / softClip(k);
            const bool sq = p[wave] >= .5f;
            if (v.cut < 0.f) v.cut = p[cutoff];
            for (int i = 0; i < n; ++i) {
                v.cut += (p[cutoff] - v.cut) * smooth_;
                if ((v.t & 7) == 0) v.lad.set(v.cut * semis((p[env] + acc * 14.f) * v.env2), clampf(p[res] + acc * .12f, 0.f, 1.f), sr_);
                turn(v.ph[0], dph);
                const float x = sq ? square(v.ph[0], dph) * .7f : saw(v.ph[0], dph);
                const float up = v.t < 64 ? float(v.t) * (1.f / 64.f) : 1.f;
                buf[i] = softClip(v.lad.tick(x * .8f) * k) * norm * v.env * up * 1.25f * (1.f + acc * .4f);
                if (v.hold > 0) --v.hold; else v.env *= da;
                v.env2 *= d; ++v.t;
            }
            done = v.env < 1e-4f;
            break;
        }
        case kAnalog: {
            using namespace p_analog;
            const float da = decay60(p[decay], sr_), up = 1.f / (p[attack] * sr_), dt = semis(p[detune] * .005f);
            const float a = clampf(hz * dt / sr_, 0.f, .45f), b = clampf(hz / dt / sr_, 0.f, .45f), c = clampf(hz * .5f / sr_, 0.f, .45f), q = .6f + p[res] * p[res] * 11.f;
            if (v.cut < 0.f) v.cut = p[cutoff];
            for (int i = 0; i < n; ++i) {
                v.cut += (p[cutoff] - v.cut) * smooth_;
                if ((v.t & 7) == 0) v.f1.set(v.cut * semis(p[env] * v.env), q, sr_);
                turn(v.ph[0], a); turn(v.ph[1], b); turn(v.ph[2], c);
                const float s = saw(v.ph[0], a) + saw(v.ph[1], b), r = square(v.ph[0], a) + square(v.ph[1], b);
                v.f1.tick(((s + (r * .7f - s) * p[wave]) * .5f + sin1(v.ph[2]) * p[sub]) * .5f);
                buf[i] = softClip(v.f1.lp) * v.env * 2.f;
                if (v.rising) { v.env += up; if (v.env >= 1.f) { v.env = 1.f; v.rising = false; } } else if (v.hold <= 0) v.env *= da;
                if (v.hold > 0) --v.hold;
                ++v.t;
            }
            done = !v.rising && v.env < 1e-4f;
            break;
        }
        case kSampler: {
            using namespace p_sampler;
            const int len = t.sampleLen;
            double a0 = 0, b0 = len;
            if (v.slice >= 0 && v.slice < t.slices) { a0 = t.slice[v.slice]; if (v.slice + 1 < t.slices) b0 = t.slice[v.slice + 1]; }
            const double from = a0 + double(clampf(p[start], 0.f, .999f)) * (b0 - a0), to = a0 + double(p[end]) * (b0 - a0);
            const double inc = double(t.sampleRate / sr_ * semis((v.slice < 0 ? note : 60.f + note - v.note0) - 60.f + p[tune]));
            const float d = decay60(p[decay], sr_), up = 1.f / (p[attack] * sr_);
            const bool loops = p[loop] >= .5f && to - from > 32.0;
            v.f1.set(p[tone], .7f, sr_);
            auto at = [&](int i) { return i < 0 || i >= len ? 0.f : t.sample[i]; };
            for (int i = 0; i < n; ++i) {
                if (v.pos >= to) { if (loops) { while (v.pos >= to) v.pos -= to - from; } else { done = true; for (; i < n; ++i) buf[i] = 0.f; break; } }
                const int j = int(v.pos); const float f = float(v.pos - double(j));
                const float a = at(j - 1), b = at(j), c = at(j + 1), e = at(j + 2);  // 4-point Hermite
                const float c1 = .5f * (c - a), c2 = a - 2.5f * b + 2.f * c - .5f * e, c3 = .5f * (e - a) + 1.5f * (b - c);
                float x = ((c3 * f + c2) * f + c1) * f + b;
                if (!loops) { const double left = (to - v.pos) / inc; if (left < 64.0) x *= float(left) * (1.f / 64.f); }  // no click at END
                v.f1.tick(x);
                buf[i] = (p[tone] >= 17999.f ? x : v.f1.lp) * v.env;
                if (v.rising) { v.env += up; if (v.env >= 1.f) { v.env = 1.f; v.rising = false; } } else if (v.hold <= 0) v.env *= d;
                if (v.hold > 0) --v.hold;
                v.pos += inc;
            }
            done = done || (!v.rising && v.env < 1e-4f);
            break;
        }
        default: done = synth(v, p, hz, buf, n);
    }
    if (v.loud != 1.f || loud != 1.f) { const float d = (loud - v.loud) / float(n); for (int i = 0; i < n; ++i) { v.loud += d; buf[i] *= v.loud; } v.loud = loud; }
    if (v.fadeStep > 0.f) {
        for (int i = 0; i < n; ++i) { v.fade -= v.fadeStep; if (v.fade <= 0.f) { v.fade = 0.f; done = true; } out[i] += buf[i] * vol * v.fade; }
    } else for (int i = 0; i < n; ++i) out[i] += buf[i] * vol;
    if (done) v.on = false;
}

float Studio::duckDown() const { return pow2(-2.5f / (mp_[master::release] * sr_)); }
void Studio::segment(float* l, float* r, int n) {
    bool used[kTracks] = {}, solo = false;
    for (const Track& t : tracks_) solo = solo || t.solo;
    for (const Lane& a : lanes_) solo = solo || a.solo;
    if (taps_) for (auto& t : tap_) for (auto& side : t) for (int i = 0; i < n; ++i) side[off_ + i] = 0.f;
    for (Voice& v : voices_) {
        if (!v.on) continue;
        if (!used[v.track]) { used[v.track] = true; for (int i = 0; i < n; ++i) bus_[v.track][i] = 0.f; }
        render(v, bus_[v.track], n);
    }
    for (int i = 0; i < n; ++i) l[i] = r[i] = el_[i] = rl_[i] = rr_[i] = 0.f;
    const int key = int(mp_[master::key] + .5f);
    bool echo = false, room = false;
    for (int j = 0; j < kTracks; ++j) {                       // the key track goes first: the others duck under it
        const int k = j == 0 ? key : (j <= key ? j - 1 : j);
        Track& t = tracks_[k]; Strip& s = strips_[k];
        for (Lfo& y : t.lfo) if (y.target >= 0) y.phase += double(n) * (y.sync ? 1.0 / (double(y.rate) * stepLen_) : double(y.rate) / double(sr_));
        const bool open = !t.mute && (!solo || t.solo);
        const float g = open ? t.level * t.level * 1.4142f : 0.f;
        const float gl = g * sin1(.25f + t.pan * .25f), gr = g * sin1(t.pan * .25f);  // equal power
        if (used[k]) t.tail = int(sr_ * .3f);
        else if (t.tail > 0 && s.busy()) { t.tail -= n; for (int i = 0; i < n; ++i) bus_[k][i] = 0.f; if (t.tail <= 0) s.clear(); }
        else {
            t.gl = gl; t.gr = gr; t.tail = 0; s.settle();
            if (j == 0) for (int i = 0; i < n; ++i) { duck_ *= duckDown(); duckBuf_[i] = duck_; }
            continue;
        }
        const float *a = bus_[k], *b = bus_[k];
        const float was[3] = {s.now[strip::duck], s.now[strip::echo], s.now[strip::room]};
        s.run(bus_[k], sl_, sr2_, n, a, b);
        const float d[3] = {(s.now[strip::duck] - was[0]) / float(n), (s.now[strip::echo] - was[1]) / float(n), (s.now[strip::room] - was[2]) / float(n)};
        if (j == 0) {                                         // how loud the key is, before its fader, so it works muted too
            const float down = duckDown(), up = 1.f - pow2(-1.f / (.0007f * sr_));
            for (int i = 0; i < n; ++i) {
                const float x = clampf((absf(a[i]) > absf(b[i]) ? absf(a[i]) : absf(b[i])) * 3.f, 0.f, 1.f);
                if (x > duck_) duck_ += (x - duck_) * up; else duck_ *= down;
                duckBuf_[i] = duck_; if (duck_ > duckPeak_) duckPeak_ = duck_;
            }
        }
        const bool e = was[1] > 0.f || s.now[strip::echo] > 0.f, m = was[2] > 0.f || s.now[strip::room] > 0.f, u = j != 0 && (was[0] > 0.f || s.now[strip::duck] > 0.f);
        echo = echo || e; room = room || m;
        for (int i = 0; i < n; ++i) {
            t.gl += (gl - t.gl) * smooth_; t.gr += (gr - t.gr) * smooth_;
            const float z = u ? 1.f - (was[0] + d[0] * float(i)) * duckBuf_[i] : 1.f, x = a[i] * t.gl * z, y = b[i] * t.gr * z;
            l[i] += x; r[i] += y;
            if (taps_) { tap_[k][0][off_ + i] = x * .56f; tap_[k][1][off_ + i] = y * .56f; }
            if (e) { const float q = was[1] + d[1] * float(i); el_[i] += (x + y) * q * q * .7071f; }
            if (m) { const float q = was[2] + d[2] * float(i); rl_[i] += x * q * q; rr_[i] += y * q * q; }
            const float p = absf(x) > absf(y) ? absf(x) : absf(y);
            if (p > t.peak) t.peak = p;
        }
    }
    lanes(l, r, n, solo, echo, room);
    if (taps_) {                                              // the same sound, with the delay and the reverb also kept apart
        for (int j = 0; j < 2; ++j) {
            for (int i = 0; i < n; ++i) wet_[0][i] = wet_[1][i] = 0.f;
            if (j == 0) echo_.run(el_, wet_[0], wet_[1], n, echo); else room_.run(rl_, rr_, wet_[0], wet_[1], n, room);
            for (int i = 0; i < n; ++i) { l[i] += wet_[0][i]; r[i] += wet_[1][i]; for (int c = 0; c < 2; ++c) tap_[kTracks + kLanes + j][c][off_ + i] = wet_[c][i] * .56f; }
        }
        for (int i = 0; i < n; ++i) { dry_[0][off_ + i] = l[i] * .56f; dry_[1][off_ + i] = r[i] * .56f; }
    } else { echo_.run(el_, l, r, n, echo); room_.run(rl_, rr_, l, r, n, room); }
    master_.run(l, r, n);
}

void Studio::process(float* l, float* r, int n) {
    stepOffset_ = -1;
    int done = 0;
    while (done < n) {
        int run = n - done;
        if (song_ && drawn_) {                            // drawn knobs move every 64 samples, counted from the start
            if (clock_ % 64 == 0 && clock_ != autoAt_) { autoAt_ = clock_; applyAutos(); }
            if (const int g = 64 - int(clock_ % 64); g < run) run = g;
        }
        if (playing_) {
            const int64_t look = next_ == 0 ? 0 : sampleOf(double(next_) - .5);
            if (clock_ >= look) { plan(next_++); continue; }
            if (look - clock_ < run) run = int(look - clock_);
            if (queued_) {
                const int64_t due = sampleOf(queue_[0].pos);  // the exact sample of the next thing to play
                if (clock_ >= due) {
                    const Event e = queue_[0];
                    --queued_; for (int i = 0; i < queued_; ++i) queue_[i] = queue_[i + 1];
                    if (e.track < 0) stepOffset_ = done;
                    fire(e); continue;
                }
                if (due - clock_ < run) run = int(due - clock_);
            }
        }
        off_ = done; segment(l + done, r + done, run);
        done += run;
        if (playing_) clock_ += run;
    }
}
}  // namespace sb
