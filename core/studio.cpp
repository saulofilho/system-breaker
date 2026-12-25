#include "studio.h"
namespace sb {
namespace {
float gPool[kTracks][kSampleMax];
// Band-limited edge for saw and square (PolyBLEP).
inline float blep(float p, float d) {
    if (p < d) { const float x = p / d; return x + x - x * x - 1.f; }
    if (p > 1.f - d) { const float x = (p - 1.f) / d; return x * x + x + x + 1.f; }
    return 0.f;
}
inline float saw(float p, float d) { return 2.f * p - 1.f - blep(p, d); }
inline float square(float p, float d) { float q = p + .5f; if (q >= 1.f) q -= 1.f; return (p < .5f ? 1.f : -1.f) + blep(p, d) - blep(q, d); }
inline void turn(float& p, float d) { p += d; if (p >= 1.f) p -= 1.f; }
inline float midiHz(float note) { return 440.f * semis(note - 69.f); }
}  // namespace

void Studio::init(float sampleRate) {
    sr_ = sampleRate;
    smooth_ = 1.f - pow2(-1.f / (.004f * sr_));  // mixer moves settle in a few ms
    for (int k = 0; k < kTracks; ++k) { tracks_[k] = Track{}; tracks_[k].sample = gPool[k]; setEngine(k, 0); }
    for (Voice& v : voices_) v = Voice{};
    length_ = 32; age_ = 0; fired_ = 0;
    playing_ = false; lastStep_ = -1;
    setTempo(128.f);
}
void Studio::setEngine(int k, int e) {
    if (k < 0 || k >= kTracks || e < 0 || e >= kEngines) return;
    for (Voice& v : voices_) if (v.on && v.track == k) release(v);
    tracks_[k].engine = e;
    for (int i = 0; i < kParams; ++i) tracks_[k].p[i] = kInfo[e][i].def;
}
void Studio::setParam(int k, int i, float x) {
    if (k < 0 || k >= kTracks || i < 0 || i >= kParams || !(x == x)) return;
    const ParamInfo& p = kInfo[tracks_[k].engine][i];
    tracks_[k].p[i] = clampf(x, p.min, p.max);
}
void Studio::setMix(int k, float level, float pan, bool mute, bool solo) {
    if (k < 0 || k >= kTracks) return;
    Track& t = tracks_[k];
    t.level = clampf(level, 0.f, 1.f); t.pan = clampf(pan, 0.f, 1.f); t.mute = mute; t.solo = solo;
}
void Studio::setStep(int k, int s, bool on, float vel, float note) {
    if (k < 0 || k >= kTracks || s < 0 || s >= kMaxSteps) return;
    tracks_[k].steps[s] = Step{on, clampf(vel, 0.f, 1.f), clampf(note, 0.f, 127.f)};
}
void Studio::setLength(int n) { length_ = n < 1 ? 1 : (n > kMaxSteps ? kMaxSteps : n); }
void Studio::setTempo(float bpm) {
    bpm_ = clampf(bpm, 40.f, 240.f);
    const double len = double(sr_) * 60.0 / double(bpm_) / 4.0;
    if (playing_ && count_ > 0) {  // keep the place inside the current step, then count from here
        const double left = (double(count_) * stepLen_ - double(clock_)) / stepLen_;
        base_ += count_ - 1; count_ = 1;
        clock_ = int64_t((1.0 - left) * len);
    }
    stepLen_ = len;
}
void Studio::play() { clock_ = 0; count_ = 0; base_ = 0; playing_ = true; }
void Studio::stop() { playing_ = false; lastStep_ = -1; for (Voice& v : voices_) if (v.on) release(v); }
void Studio::release(Voice& v) { if (v.fadeStep == 0.f) v.fadeStep = 1.f / (.002f * sr_); }
int Studio::activeVoices() const { int n = 0; for (const Voice& v : voices_) n += v.on && v.fadeStep == 0.f; return n; }

void Studio::trigger(int k, float vel, float note) {
    if (k < 0 || k >= kTracks) return;
    Track& t = tracks_[k];
    if (t.engine == kSampler && t.sampleLen < 2) return;
    // Room on the track (analog rings up to 4 voices, the others 1), then in the pool.
    auto trim = [&](int limit, bool all) {
        int n = 0; Voice* old = nullptr;
        for (Voice& v : voices_) if (v.on && v.fadeStep == 0.f && (all || v.track == k)) { ++n; if (!old || v.age < old->age) old = &v; }
        if (n >= limit) release(*old);
    };
    trim(t.engine == kAnalog ? 4 : 1, false);
    trim(kVoices, true);
    Voice* slot = nullptr;
    for (Voice& v : voices_) if (!v.on) { slot = &v; break; }
    if (!slot) for (Voice& v : voices_) if (!slot || v.fade < slot->fade) slot = &v;  // the one closest to silence
    *slot = Voice{};
    Voice& v = *slot;
    v.on = true; v.track = k; v.engine = t.engine; v.age = ++age_; v.vel = vel; v.note = note; v.hz = midiHz(note);
    v.rnd.s = 0x9E3779B9u * (v.age + 1u) | 1u;
    v.env = v.env2 = 1.f; v.cut = -1.f;
    if (t.engine == kAnalog || t.engine == kSampler) { v.env = 0.f; v.rising = true; }
    if (t.engine == kAnalog) { v.ph[1] = .37f; v.ph[2] = .11f; }
    if (t.engine == kHat) for (int i = 0; i < 6; ++i) v.ph[i] = .5f * (v.rnd.next() + 1.f) * .999f;
    if (t.engine == kSampler) v.pos = double(clampf(t.p[p_sampler::start], 0.f, .999f)) * t.sampleLen;
}

void Studio::fire() {
    const int s = int((base_ + count_) % length_);
    ++count_; ++fired_; lastStep_ = s;
    for (int k = 0; k < kTracks; ++k) { const Step& st = tracks_[k].steps[s]; if (st.on) trigger(k, st.vel, st.note); }
}

float* Studio::sampleBegin(int k) {
    if (k < 0 || k >= kTracks) return nullptr;
    for (Voice& v : voices_) if (v.track == k && v.engine == kSampler) v.on = false;
    tracks_[k].sampleLen = 0;
    return tracks_[k].sample;
}
void Studio::sampleEnd(int k, int len, float rate) {
    if (k < 0 || k >= kTracks) return;
    tracks_[k].sampleLen = len < 0 ? 0 : (len > kSampleMax ? kSampleMax : len);
    tracks_[k].sampleRate = clampf(rate, 4000.f, 192000.f);
}

// Adds n samples of one voice to its track's bus.
void Studio::render(Voice& v, float* out, int n) {
    const Track& t = tracks_[v.track];
    const float* p = t.p;
    const float vol = v.vel * v.vel;
    float buf[kBlock];
    bool done = false;
    switch (v.engine) {
        case kKick: {
            using namespace p_kick;
            const float d = decay60(p[decay], sr_), dp = decay60(p[sweept] * 3.f, sr_), dc = decay60(.012f, sr_);
            const float base = p[tune] * semis(v.note - 36.f) / sr_, k = 1.f + p[drive] * 7.f, norm = .82f / softClip(k * .9f), ck = p[click] * .5f;
            for (int i = 0; i < n; ++i) {
                turn(v.ph[0], clampf(base * semis(p[sweep] * v.env2), 0.f, .45f));
                const float s = softClip(sin1(v.ph[0]) * v.env * k * .9f) * norm;
                buf[i] = s + v.rnd.next() * ck * v.amp;
                if (v.t++ == 0) v.amp = 1.f;
                v.env *= d; v.env2 *= dp; v.amp *= dc;
            }
            done = v.env < 1e-4f;
            break;
        }
        case kSnare: {
            using namespace p_snare;
            const float db = decay60(p[body], sr_), dn = decay60(p[decay], sr_), w = p[tune] * semis(v.note - 60.f) / sr_;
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
            const float d = decay60(p[decay], sr_), w = p[tune] * semis(v.note - 60.f) / sr_;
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
            v.f1.set(p[tone] * semis(v.note - 60.f), 3.2f - 2.5f * p[width], sr_);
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
            const float d = decay60(p[decay] * (1.f - acc * .5f), sr_), da = decay60(p[length] * 2.5f, sr_), dph = clampf(v.hz / sr_, 0.f, .45f);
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
                v.env *= da; v.env2 *= d; ++v.t;
            }
            done = v.env < 1e-4f;
            break;
        }
        case kAnalog: {
            using namespace p_analog;
            const float da = decay60(p[decay], sr_), up = 1.f / (p[attack] * sr_), dt = semis(p[detune] * .005f);
            const float a = clampf(v.hz * dt / sr_, 0.f, .45f), b = clampf(v.hz / dt / sr_, 0.f, .45f), c = clampf(v.hz * .5f / sr_, 0.f, .45f), q = .6f + p[res] * p[res] * 11.f;
            if (v.cut < 0.f) v.cut = p[cutoff];
            for (int i = 0; i < n; ++i) {
                v.cut += (p[cutoff] - v.cut) * smooth_;
                if ((v.t & 7) == 0) v.f1.set(v.cut * semis(p[env] * v.env), q, sr_);
                turn(v.ph[0], a); turn(v.ph[1], b); turn(v.ph[2], c);
                const float s = saw(v.ph[0], a) + saw(v.ph[1], b), r = square(v.ph[0], a) + square(v.ph[1], b);
                v.f1.tick(((s + (r * .7f - s) * p[wave]) * .5f + sin1(v.ph[2]) * p[sub]) * .5f);
                buf[i] = softClip(v.f1.lp) * v.env * 2.f;
                if (v.rising) { v.env += up; if (v.env >= 1.f) { v.env = 1.f; v.rising = false; } } else v.env *= da;
                ++v.t;
            }
            done = !v.rising && v.env < 1e-4f;
            break;
        }
        case kSampler: {
            using namespace p_sampler;
            const int len = t.sampleLen;
            const double from = double(clampf(p[start], 0.f, .999f)) * len, to = double(p[end]) * len;
            const double inc = double(t.sampleRate / sr_ * semis(v.note - 60.f + p[tune]));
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
                if (v.rising) { v.env += up; if (v.env >= 1.f) { v.env = 1.f; v.rising = false; } } else v.env *= d;
                v.pos += inc;
            }
            done = done || (!v.rising && v.env < 1e-4f);
            break;
        }
        default: done = true; for (int i = 0; i < n; ++i) buf[i] = 0.f;
    }
    if (v.fadeStep > 0.f) {
        for (int i = 0; i < n; ++i) { v.fade -= v.fadeStep; if (v.fade <= 0.f) { v.fade = 0.f; done = true; } out[i] += buf[i] * vol * v.fade; }
    } else for (int i = 0; i < n; ++i) out[i] += buf[i] * vol;
    if (done) v.on = false;
}

void Studio::segment(float* l, float* r, int n) {
    bool used[kTracks] = {}, solo = false;
    for (const Track& t : tracks_) solo = solo || t.solo;
    for (Voice& v : voices_) {
        if (!v.on) continue;
        if (!used[v.track]) { used[v.track] = true; for (int i = 0; i < n; ++i) bus_[v.track][i] = 0.f; }
        render(v, bus_[v.track], n);
    }
    for (int i = 0; i < n; ++i) l[i] = r[i] = 0.f;
    for (int k = 0; k < kTracks; ++k) {
        Track& t = tracks_[k];
        const bool open = !t.mute && (!solo || t.solo);
        const float g = open ? t.level * t.level * 1.4142f : 0.f;
        const float gl = g * sin1(.25f + t.pan * .25f), gr = g * sin1(t.pan * .25f);  // equal power
        if (!used[k]) { t.gl = gl; t.gr = gr; continue; }
        for (int i = 0; i < n; ++i) {
            t.gl += (gl - t.gl) * smooth_; t.gr += (gr - t.gr) * smooth_;
            const float a = bus_[k][i] * t.gl, b = bus_[k][i] * t.gr;
            l[i] += a; r[i] += b;
            const float m = absf(a) > absf(b) ? absf(a) : absf(b);
            if (m > t.peak) t.peak = m;
        }
    }
    // Safety only (the real limiter is phase 4): straight up to 0.8, then bends towards 1.
    auto guard = [](float x) { const float m = absf(x); if (m <= .8f) return x; const float y = .8f + .2f * softClip((m - .8f) * 5.f); return x < 0.f ? -y : y; };
    for (int i = 0; i < n; ++i) { l[i] = guard(l[i] * .56f); r[i] = guard(r[i] * .56f); }
}

void Studio::process(float* l, float* r, int n) {
    stepOffset_ = -1;
    int done = 0;
    while (done < n) {
        int run = n - done;
        if (playing_) {
            const int64_t due = int64_t(double(count_) * stepLen_ + .5);  // the exact sample of the next step
            if (clock_ >= due) { fire(); stepOffset_ = done; continue; }
            if (due - clock_ < run) run = int(due - clock_);
        }
        segment(l + done, r + done, run);
        done += run;
        if (playing_) clock_ += run;
    }
}
}  // namespace sb
