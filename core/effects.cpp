#include "effects.h"
namespace sb {
namespace {
float gEcho[2][Echo::kLine], gRoom[Room::kLines][Room::kLine], gPre[2][Room::kPre], gPass[2][4][Room::kPass];
void wipe(float* p, int n) { for (int i = 0; i < n; ++i) p[i] = 0.f; }
inline float sat(float x, float k, float norm) { return softClip(x * k) * norm; }
}  // namespace

void Band::set(int kind, float fc, float q, float db, float sr) {
    const float A = pow2(db * .0830482f), root = pow2(db * .0415241f), w = tanPi(clampf(fc / sr, .0002f, .45f));
    const float g = kind == 0 ? w / root : (kind == 2 ? w * root : w), k = kind == 1 ? 1.f / (q * A) : 1.f / q;
    a1 = 1.f / (1.f + g * (g + k)); a2 = g * a1; a3 = g * a2;
    if (kind == 0) { m0 = 1.f; m1 = k * (A - 1.f); m2 = A * A - 1.f; }
    else if (kind == 1) { m0 = 1.f; m1 = k * (A * A - 1.f); m2 = 0.f; }
    else { m0 = A * A; m1 = k * (1.f - A) * A; m2 = 1.f - A * A; }
}

// ---------- strip ----------
void Strip::init(float sr) { *this = Strip{}; sr_ = sr; bands(); }
void Strip::bands() { low_.set(0, 160.f, .7071f, now[strip::low], sr_); mid_.set(1, now[strip::midf], .8f, now[strip::mid], sr_); high_.set(2, 5000.f, .7071f, now[strip::high], sr_); }
void Strip::settle() { if (!moving) return; for (int i = 0; i < strip::count; ++i) now[i] = to[i]; bands(); moving = false; }
void Strip::clear() { wipe(line_, kLine); low_.s1 = low_.s2 = mid_.s1 = mid_.s2 = high_.s1 = high_.s2 = last_ = 0.f; }
void Strip::run(const float* in, float* l, float* r, int n, const float*& outL, const float*& outR) {
    const float d0 = now[strip::drive], c0 = now[strip::chorus];
    if (moving) {                                     // towards the wanted values, most of the way in 20 ms
        const float k = 1.f - pow2(-float(n) / (.006f * sr_)); moving = false;
        for (int i = 0; i < strip::count; ++i) {
            const float d = to[i] - now[i], range = kStripInfo[i].max - kStripInfo[i].min;
            if (absf(d) < 2e-4f * range) now[i] = to[i]; else { now[i] += d * k; moving = true; }
        }
        bands();
    }
    outL = outR = in;
    const float d1 = now[strip::drive], c1 = now[strip::chorus];
    const bool dr = d0 > 0.f || d1 > 0.f, eq = equal(), ch = c0 > 0.f || c1 > 0.f;
    if (!dr && !eq && !ch) return;
    if (dr) {                                         // clipped at twice the rate, by a point halfway, which lowers aliasing
        const float step = (d1 - d0) / float(n); float d = d0;
        const float k = 1.f + 24.f * d1 * d1, norm = .32f / softClip(k * .32f);
        for (int i = 0; i < n; ++i) { d += step; const float x = in[i], y = .5f * (sat(.5f * (x + last_), k, norm) + sat(x, k, norm)), m = clampf(d * 8.f, 0.f, 1.f); last_ = x; l[i] = x + (y - x) * m; }
    } else for (int i = 0; i < n; ++i) l[i] = in[i];
    if (eq) for (int i = 0; i < n; ++i) l[i] = high_.tick(mid_.tick(low_.tick(l[i])));
    outL = outR = l;
    if (!ch) return;
    const float step = (c1 - c0) / float(n), mid = .0085f * sr_, wide = .0028f * sr_; float c = c0;
    for (int i = 0; i < n; ++i) {
        c += step; ph_ += .55f / sr_; if (ph_ >= 1.f) ph_ -= 1.f;
        line_[at_] = l[i];
        auto tap = [&](float p) { const float d = mid + wide * sin1(p); const int a = int(d); const float f = d - float(a); const float x = line_[(at_ - a) & (kLine - 1)], y = line_[(at_ - a - 1) & (kLine - 1)]; return x + (y - x) * f; };
        const float x = l[i], g = 1.f / (1.f + .3f * c);
        l[i] = (x + c * .8f * tap(ph_)) * g; r[i] = (x + c * .8f * tap(frac(ph_ + .5f))) * g;
        at_ = (at_ + 1) & (kLine - 1);
    }
    outR = r;
}

// ---------- delay ----------
void Echo::init(float sr) { *this = Echo{}; sr_ = sr; cut_ = 1.f - pow2(-6.2831853f * 1.442695f * 110.f / sr_); clear(); }
void Echo::clear() { wipe(gEcho[0], kLine); wipe(gEcho[1], kLine); lp_[0] = lp_[1] = hp_[0] = hp_[1] = 0.f; awake_ = false; len_ = want_; }
void Echo::set(float samples, float again, float tone, float level) {
    while (samples > float(kLine - 4)) samples *= .5f;
    want_ = samples; wantAgain_ = again; wantLevel_ = level * level * 2.f; tone_ = 1.f - pow2(-9.0647f * clampf(tone / sr_, 0.f, .45f));
    if (!awake_) { len_ = want_; again_ = wantAgain_; level_ = wantLevel_; }
}
void Echo::run(const float* in, float* l, float* r, int n, bool fed) {
    if (fed) awake_ = true;
    if (!awake_) return;
    const float move = 1.f - pow2(-1.f / (.004f * sr_)), slide = 1.f - pow2(-1.f / (.06f * sr_)); float top = 0.f;
    for (int i = 0; i < n; ++i) {
        const float gap = want_ - len_; if (absf(gap) < .01f) len_ = want_; else len_ += gap * slide;
        again_ += (wantAgain_ - again_) * move; level_ += (wantLevel_ - level_) * move;
        const int a = int(len_); const float f = len_ - float(a); float y[2];
        for (int c = 0; c < 2; ++c) {
            const float p = gEcho[c][(at_ - a) & (kLine - 1)], q = gEcho[c][(at_ - a - 1) & (kLine - 1)], x = p + (q - p) * f;
            lp_[c] += (x - lp_[c]) * tone_; hp_[c] += (lp_[c] - hp_[c]) * cut_; y[c] = lp_[c] - hp_[c];
        }
        gEcho[0][at_] = softClip(in[i] + y[1] * again_) + 1e-20f;           // left first, then from side to side
        gEcho[1][at_] = softClip(y[0]);
        at_ = (at_ + 1) & (kLine - 1);
        l[i] += y[0] * level_; r[i] += y[1] * level_;
        const float m = absf(gEcho[0][(at_ - 1) & (kLine - 1)]) + absf(y[0]) + absf(y[1]); if (m > top) top = m;
    }
    still_ = top > 1e-6f ? 0 : still_ + n;
    if (!fed && still_ > int(2.f * want_) + 1000) { clear(); still_ = 0; }  // everything has died away: sleep
}

// ---------- reverb ----------
void Room::init(float sr) {
    *this = Room{}; sr_ = sr;
    constexpr int lines[kLines] = {1433, 1723, 2089, 2381, 2801, 3253, 3697, 4271}, pass[2][4] = {{149, 211, 379, 487}, {157, 227, 367, 509}};
    float k = sr / 48000.f; if (k > 3.f) k = 3.f;
    for (int i = 0; i < kLines; ++i) len_[i] = int(float(lines[i]) * k) | 1;
    for (int c = 0; c < 2; ++c) for (int i = 0; i < 4; ++i) pass_[c][i] = int(float(pass[c][i]) * k) | 1;
    cut_ = 1.f - pow2(-6.2831853f * 1.442695f * 130.f / sr_); clear();
}
void Room::clear() { for (auto& x : gRoom) wipe(x, kLine); for (auto& x : gPre) wipe(x, kPre); for (auto& c : gPass) for (auto& x : c) wipe(x, kPass); for (float& x : lp_) x = 0.f; hp_[0] = hp_[1] = 0.f; awake_ = false; }
void Room::set(float decay, float pre, float tone, float level) {
    float loss = 0.f;
    for (int i = 0; i < kLines; ++i) { g_[i] = pow2(-9.965784f * float(len_[i]) / (decay * sr_)); loss += 1.f - g_[i] * g_[i]; }
    norm_ = pow2(.5f * log2of(loss / float(kLines))) * .9f;                 // a longer tail is not a louder one
    decay_ = decay; pre_ = int(clampf(pre * sr_, 1.f, float(kPre - 1))); tone_ = 1.f - pow2(-9.0647f * clampf(tone / sr_, 0.f, .45f)); wantLevel_ = level * level * 2.6f;
    if (!awake_) level_ = wantLevel_;
}
void Room::run(const float* inL, const float* inR, float* l, float* r, int n, bool fed) {
    if (fed) awake_ = true;
    if (!awake_) return;
    const float move = 1.f - pow2(-1.f / (.004f * sr_)); float top = 0.f;
    ph_ = frac(ph_ + .37f * float(n) / sr_);
    for (int i = 0; i < n; ++i) {
        level_ += (wantLevel_ - level_) * move;
        float x[2] = {inL[i] + 1e-20f, inR[i] + 1e-20f};
        for (int c = 0; c < 2; ++c) {
            gPre[c][at_ & (kPre - 1)] = x[c]; float y = gPre[c][(at_ - pre_) & (kPre - 1)];
            hp_[c] += (y - hp_[c]) * cut_; y -= hp_[c];
            for (int j = 0; j < 4; ++j) { float* b = gPass[c][j]; const float d = b[(at_ - pass_[c][j]) & (kPass - 1)], v = y - .62f * d; b[at_ & (kPass - 1)] = v; y = d + .62f * v; }
            x[c] = y;
        }
        float s[kLines];
        for (int j = 0; j < kLines; ++j) { const float d = gRoom[j][(at_ - len_[j]) & (kLine - 1)]; lp_[j] += (d - lp_[j]) * tone_; s[j] = lp_[j] * g_[j]; }
        const float a = (s[0] - s[2] + s[4] - s[6]) * norm_, b = (s[1] - s[3] + s[5] - s[7]) * norm_;
        for (int h = 1; h < kLines; h *= 2) for (int j = 0; j < kLines; ++j) if (!(j & h)) { const float p = s[j], q = s[j + h]; s[j] = p + q; s[j + h] = p - q; }  // Hadamard
        for (int j = 0; j < kLines; ++j) gRoom[j][at_ & (kLine - 1)] = s[j] * .35355339f + x[j & 1];
        ++at_; if (at_ == 1 << 30) at_ = 0;
        l[i] += a * level_; r[i] += b * level_;
        const float m = absf(x[0]) + absf(x[1]) + absf(s[0]) + absf(s[1]); if (m > top) top = m;
    }
    still_ = top > 1e-6f ? 0 : still_ + n;
    if (!fed && still_ > int(.3f * sr_) + pre_) { clear(); still_ = 0; }
}

// ---------- master ----------
void Master::init(float sr) {
    *this = Master{}; sr_ = sr;
    up_ = 1.f - pow2(-1.f / (.006f * sr)); fall_ = 1.f - pow2(-1.f / (.09f * sr)); move_ = 1.f - pow2(-1.f / (.006f * sr)); free_ = 1.f - pow2(-1.f / (.06f * sr));
    for (int i = 0; i < kAhead; ++i) { need_[i] = box_[i] = 1.f; } sum_ = kAhead;
    for (Band& b : bump_) b.set(0, 90.f, .9f, 0.f, sr);
}
void Master::set(float glue, float tape, float wobble, float gain) { to_[0] = glue; to_[1] = tape; to_[2] = wobble; to_[3] = pow2(gain * .1660964f); if (clock_ == 0) for (int i = 0; i < 4; ++i) now_[i] = to_[i]; }
// The filter of the live pads. It fades in and out around the middle, where it does nothing at all.
void Master::filter(float* l, float* r, int n) {
    if (sweepWet_ == 0.f) { sweepNow_ = 0.f; for (Svf& f : sweep_) f = Svf{}; sweepTick_ = 0; }
    for (int i = 0; i < n; ++i) {
        sweepNow_ += (sweepTo_ - sweepNow_) * move_;
        const float a = absf(sweepNow_), want = absf(sweepTo_) < .02f ? 0.f : 1.f; sweepWet_ += (want - sweepWet_) * move_;
        if (want == 0.f && sweepWet_ < 1e-4f) { sweepWet_ = 0.f; return; }
        const bool high = sweepNow_ > 0.f;
        if ((sweepTick_++ & 15) == 0) { const float hz = high ? 20.f * pow2(a * 8.6f) : 18000.f * pow2(-a * 8.2f); for (Svf& f : sweep_) f.set(hz, .6f + edge_ * edge_ * 7.f, sr_); }
        float* side[2] = {l, r};
        for (int c = 0; c < 2; ++c) { const float x = side[c][i]; sweep_[c].tick(x); side[c][i] = x + ((high ? sweep_[c].hp(x) : sweep_[c].lp) - x) * sweepWet_; }
    }
}
void Master::run(float* l, float* r, int n) {
    if (sweepWet_ > 0.f || absf(sweepTo_) >= .02f) filter(l, r, n);
    for (int i = 0; i < 4; ++i) if (absf(to_[i] - now_[i]) < 1e-4f) now_[i] = to_[i];
    const bool glue = now_[0] > 0.f || to_[0] > 0.f, tape = now_[1] > 0.f || to_[1] > 0.f, wob = now_[2] > 0.f || to_[2] > 0.f;
    if (tape) for (Band& b : bump_) b.set(0, 90.f, .9f, 2.f * now_[1], sr_);
    if (!glue) { power_ = 0.f; downDb_ = 0.f; }
    for (int i = 0; i < n; ++i) {
        for (int j = 0; j < 4; ++j) now_[j] += (to_[j] - now_[j]) * move_;
        float x[2] = {l[i] * .56f, r[i] * .56f};
        if (glue) {                                   // both sides together, on power, so it squeezes without pumping on single peaks
            const float p = .5f * (x[0] * x[0] + x[1] * x[1]); power_ += (p - power_) * (p > power_ ? up_ : fall_);
            const float c = now_[0], thr = -14.f - 14.f * c, slope = 1.f - 1.f / (1.5f + 3.f * c), db = 3.0103f * log2of(power_ + 1e-12f), over = db - thr;
            const float want = over <= -4.f ? 0.f : (over < 4.f ? (over + 4.f) * (over + 4.f) * (1.f / 16.f) : over) * slope;
            downDb_ += (want - downDb_) * up_;
            const float g = pow2(-downDb_ * .1660964f); if (g < lowGlue_) lowGlue_ = g;
            const float ref = -18.f - thr, back = (ref <= -4.f ? 0.f : (ref < 4.f ? (ref + 4.f) * (ref + 4.f) * (1.f / 16.f) : ref)) * slope;  // what a mix at -18 dB loses, given back
            const float m = clampf(c * 10.f, 0.f, 1.f), k = 1.f + (g * pow2(back * .1660964f) - 1.f) * m; x[0] *= k; x[1] *= k;
        }
        if (wob) {                                    // wow and flutter
            wow_ += .57f / sr_; if (wow_ >= 1.f) wow_ -= 1.f;
            flutter_ += 6.1f / sr_; if (flutter_ >= 1.f) flutter_ -= 1.f;
            const float d = now_[2] * sr_ * (.0022f * (1.f + sin1(wow_)) + .00011f * (1.f + sin1(flutter_))); const int a = int(d); const float f = d - float(a);
            for (int c = 0; c < 2; ++c) { tape_[c][tapeAt_] = x[c]; const float p = tape_[c][(tapeAt_ - a) & (kLine - 1)], q = tape_[c][(tapeAt_ - a - 1) & (kLine - 1)]; x[c] = p + (q - p) * f; }
        } else { tape_[0][tapeAt_] = x[0]; tape_[1][tapeAt_] = x[1]; }
        tapeAt_ = (tapeAt_ + 1) & (kLine - 1);
        if (tape) {                                   // soft saturation, a little more bass, a little less top
            const float t = now_[1], k = 1.2f + 3.8f * t, norm = .2f / softClip(.2f * k), m = clampf(t * 8.f, 0.f, 1.f), keep = .95f - .4f * t;
            for (int c = 0; c < 2; ++c) {
                const float y = bump_[c].tick(x[c]), z = .5f * (sat(.5f * (y + last_[c]), k, norm) + sat(y, k, norm)); last_[c] = y;
                loss_[c] += (z - loss_[c]) * keep; x[c] += (loss_[c] - x[c]) * m;
            }
        }
        x[0] *= now_[3]; x[1] *= now_[3];
        // Limiter. The gain a sample needs is known 2 ms before it leaves: the lowest need in that window, averaged over
        // the same window, has always arrived when the peak comes out. Nothing passes the ceiling.
        const float a = absf(x[0]), b = absf(x[1]), m = a > b ? a : b, need = m > kCeiling ? kCeiling / m : 1.f;
        while (size_ && need_[(head_ + size_ - 1) % kAhead] >= need) --size_;
        if (size_ && when_[head_] <= clock_ - kAhead) { head_ = (head_ + 1) % kAhead; --size_; }
        const int back = (head_ + size_) % kAhead; need_[back] = need; when_[back] = clock_; ++size_;
        held_ = held_ > .99999f ? 1.f : held_ + (1.f - held_) * free_; if (need_[head_] < held_) held_ = need_[head_];
        sum_ += double(held_) - double(box_[at_]); box_[at_] = held_;
        const float g = clampf(float(sum_ * (1.0 / kAhead)), 0.f, 1.f); if (g < lowLimit_) lowLimit_ = g;
        line_[0][at_] = x[0]; line_[1][at_] = x[1];
        at_ = at_ + 1 == kAhead ? 0 : at_ + 1; ++clock_;
        l[i] = clampf(line_[0][at_] * g, -kCeiling, kCeiling); r[i] = clampf(line_[1][at_] * g, -kCeiling, kCeiling);
    }
}
}  // namespace sb
