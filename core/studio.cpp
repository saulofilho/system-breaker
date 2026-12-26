#include "studio.h"
#include "osc.h"
namespace sb {
namespace {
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
    playing_ = fill_ = song_ = false; shownRow_ = -1; rowCount_ = 0; lastStep_ = -1; seed_ = 1;
    setTempo(128.f);
}
void Studio::setEngine(int k, int e) {
    if (k < 0 || k >= kTracks || e < 0 || e >= kEngines) return;
    for (Voice& v : voices_) if (v.on && v.track == k) release(v);
    tracks_[k].engine = e;
    for (int i = 0; i < kParams; ++i) setParam(k, i, kInfo[e][i].def);
}
void Studio::setParam(int k, int i, float x) {
    if (k < 0 || k >= kTracks || i < 0 || i >= kParams || !(x == x)) return;
    const ParamInfo& p = kInfo[tracks_[k].engine][i];
    if (p.max <= p.min) return;
    x = clampf(x, p.min, p.max);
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
    strips_[k].to[i] = clampf(x, kStripInfo[i].min, kStripInfo[i].max); strips_[k].moving = true;
}
void Studio::setMaster(int i, float x) {
    if (i < 0 || i >= master::count || !(x == x)) return;
    mp_[i] = clampf(x, kMasterInfo[i].min, kMasterInfo[i].max);
    if (i <= master::elevel) setEcho();
    else if (i <= master::rlevel) room_.set(mp_[master::decay], mp_[master::pre], mp_[master::rtone], mp_[master::rlevel]);
    else if (i >= master::glue) master_.set(mp_[master::glue], mp_[master::tape], mp_[master::wobble], mp_[master::gain]);
}
void Studio::setEcho() { echo_.set(kEchoSteps[int(mp_[master::time] + .5f)] * float(stepLen_), mp_[master::again], mp_[master::etone], mp_[master::elevel]); }
void Studio::setTrim(int k, float g) { if (k >= 0 && k < kTracks && g == g) tracks_[k].trim = clampf(g, .05f, 8.f); }
void Studio::setMix(int k, float level, float pan, bool mute, bool solo) {
    if (k < 0 || k >= kTracks) return;
    Track& t = tracks_[k];
    t.level = clampf(level, 0.f, 1.f); t.pan = clampf(pan, 0.f, 1.f); t.mute = mute; t.solo = solo;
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
    song_ = false; if (shownRow_ >= 0) shownRow_ = -1;     // choosing a pattern leaves the song
    if (playing_) nextPattern_ = p; else { pattern_ = shown_ = p; nextPattern_ = -1; }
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
    song_ = false; shownRow_ = -1;
    clock_ = next_ = start_ = 0; clock0_ = pos0_ = 0; queued_ = 0; playing_ = true;
    if (nextPattern_ >= 0) { pattern_ = nextPattern_; nextPattern_ = -1; }
    for (Track& t : tracks_) { t.heldCount = 0; t.lfo[0].phase = t.lfo[1].phase = 0; }
}
void Studio::setSong(int n) { rowCount_ = n < 0 ? 0 : (n > kRows ? kRows : n); if (!rowCount_) song_ = false; else if (row_ >= rowCount_) row_ = rowCount_ - 1; }
void Studio::setSongRow(int i, int p, int bars) { if (i >= 0 && i < kRows && p >= 0 && p < kPatterns) { rows_[i].pattern = uint8_t(p); rows_[i].bars = uint8_t(bars < 1 ? 1 : (bars > 64 ? 64 : bars)); } }
void Studio::playSong(int from) {
    if (!rowCount_) return;
    nextPattern_ = -1; play();
    row_ = from < 0 || from >= rowCount_ ? 0 : from; pattern_ = shown_ = rows_[row_].pattern; rowStart_ = 0; shownRow_ = row_; song_ = true;
}
void Studio::stop() {
    song_ = false; shownRow_ = -1;
    playing_ = false; lastStep_ = -1; queued_ = 0;
    if (nextPattern_ >= 0) { pattern_ = shown_ = nextPattern_; nextPattern_ = -1; }
    for (Voice& v : voices_) if (v.on) release(v);
}
void Studio::release(Voice& v) { if (v.fadeStep == 0.f) v.fadeStep = 1.f / (.002f * sr_); }
int Studio::activeVoices() const { int n = 0; for (const Voice& v : voices_) n += v.on && v.fadeStep == 0.f; return n; }

void Studio::trigger(int k, float vel, float note) {
    if (k < 0 || k >= kTracks || !(vel == vel) || !(note == note)) return;
    const uint8_t n = uint8_t(clampf(note, 0.f, 127.f) + .5f);
    hit(k, clampf(vel, 0.f, 1.f), &n, 1, 0, nullptr);
}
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
        nextPattern_ = rows_[++row_].pattern; rowStart_ = n;
    }
    const bool fill = fill_ || (song_ && n - rowStart_ >= int64_t(rows_[row_].bars - 1) * kBar);
    if (nextPattern_ >= 0 && (n - start_) % kBar == 0) { pattern_ = nextPattern_; nextPattern_ = -1; start_ = n; }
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
    for (int at = 0; at + len <= kPool;) {
        const Track* hit = nullptr;
        for (const Track& o : tracks_) if (o.sampleCap && at < o.sampleAt + o.sampleCap && o.sampleAt < at + len) { hit = &o; break; }
        if (!hit) { t.sampleAt = at; t.sampleCap = len; return t.sample = gPool + at; }
        at = hit->sampleAt + hit->sampleCap;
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
            if (e) { const float q = was[1] + d[1] * float(i); el_[i] += (x + y) * q * q * .7071f; }
            if (m) { const float q = was[2] + d[2] * float(i); rl_[i] += x * q * q; rr_[i] += y * q * q; }
            const float p = absf(x) > absf(y) ? absf(x) : absf(y);
            if (p > t.peak) t.peak = p;
        }
    }
    echo_.run(el_, l, r, n, echo);
    room_.run(rl_, rr_, l, r, n, room);
    master_.run(l, r, n);
}

void Studio::process(float* l, float* r, int n) {
    stepOffset_ = -1;
    int done = 0;
    while (done < n) {
        int run = n - done;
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
        segment(l + done, r + done, run);
        done += run;
        if (playing_) clock_ += run;
    }
}
}  // namespace sb
