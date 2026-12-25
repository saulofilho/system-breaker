// The ten engines of phase 3. Each fills buf with n samples of one voice and says when the voice has ended.
#include "studio.h"
#include "osc.h"
namespace sb {
namespace {
constexpr int kTables = 6, kFrames = 8, kMips = 8, kSize = 1024, kPartials = 24, kModes = 12;
float gWave[kTables][kFrames][kMips][kSize + 1];
float gLog[kPartials + 1];

// How loud harmonic h is in frame f (0 to 1) of a table.
float harmonic(int table, float f, int h) {
    const float n = float(h), odd = h & 1 ? 1.f : 0.f;
    auto bump = [&](float at, float wide) { const float d = (n - at) / wide; return pow2(-2.f * d * d); };
    switch (table) {
        case 0: {  // sine, triangle, saw, square
            const float sine = h == 1 ? 1.f : 0.f, tri = odd * (h & 2 ? -1.f : 1.f) / (n * n), sw = 1.f / n, sq = odd * 1.27f / n, x = f * 3.f;
            return x < 1.f ? sine + (tri - sine) * x : (x < 2.f ? tri + (sw - tri) * (x - 1.f) : sw + (sq - sw) * (x - 2.f));
        }
        case 1: return sin1(frac(n * (.5f - .46f * f) * .5f)) / n;                                          // a pulse getting thin
        case 2: {  // vowels: two peaks that move
            const float a = 3.f + 5.f * sin1(frac(f * .5f)), b = 8.f + 14.f * f;
            return (bump(a, 1.6f) + .6f * bump(b, 2.2f) + .25f * bump(26.f, 4.f) + (h == 1 ? .5f : 0.f)) / (1.f + .04f * n);
        }
        case 3: return h > 1 + int(f * 30.f) ? 0.f : (h == 1 + int(f * 30.f) ? .7f : .5f / n);                // one harmonic climbs
        case 4: return odd / n * (.4f + .6f * absf(sin1(frac(n * (.06f + .12f * f)))));                     // hollow
        default: { const bool in = h == 1 || h == 2 || h == 5 || h == 11 || h == 17 || h == 23 || h == 31; return in ? pow2(-(2.2f - 1.9f * f) * log2of(n) * .7f) : 0.f; }  // glass
    }
}
// Rise, then fall 60 dB in `decay` seconds unless a tie holds it.
struct Amp {
    float up, down;
    Amp(float attack, float decay, float sr) : up(1.f / (attack * sr)), down(decay60(decay, sr)) {}
    float tick(Voice& v) const {
        const float e = v.env;
        if (v.rising) { v.env += up; if (v.env >= 1.f) { v.env = 1.f; v.rising = false; } } else if (v.hold <= 0) v.env *= down;
        if (v.hold > 0) --v.hold;
        return e;
    }
};
inline bool ended(const Voice& v) { return !v.rising && v.env < 1e-4f; }
inline float cents(float c) { return pow2(c * (1.f / 1200.f)); }
constexpr float kRatio[6][kModes] = {
    {1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12},                                                          // string
    {1, 2.756f, 5.404f, 8.933f, 13.34f, 18.64f, 24.81f, 31.86f, 39.8f, 48.6f, 58.3f, 68.9f},            // bar
    {.5f, 1, 1.183f, 1.506f, 2, 2.514f, 2.662f, 3.011f, 4.166f, 5.433f, 6.796f, 8.215f},                // bell
    {1, 1.594f, 2.136f, 2.296f, 2.653f, 2.918f, 3.156f, 3.501f, 3.6f, 3.652f, 4.06f, 4.154f},             // skin
    {1, 2.32f, 4.25f, 6.63f, 9.38f, 12.22f, 15.6f, 19.3f, 23.4f, 27.9f, 32.8f, 38.f},                     // glass
    {1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23}};                                                       // tube
}  // namespace

void buildTables() {
    static bool ready = false;
    if (ready) return;
    ready = true;
    static float sine[kSize];
    for (int i = 0; i < kSize; ++i) sine[i] = sin1(float(i) / float(kSize));
    for (int i = 1; i <= kPartials; ++i) gLog[i] = log2of(float(i));
    for (int t = 0; t < kTables; ++t) for (int f = 0; f < kFrames; ++f) {
        float amp[129];
        for (int h = 1; h <= 128; ++h) amp[h] = harmonic(t, float(f) / float(kFrames - 1), h);
        float top = 0.f;
        for (int m = 0; m < kMips; ++m) {
            float* w = gWave[t][f][m];
            for (int i = 0; i < kSize; ++i) w[i] = 0.f;
            for (int h = 1; h <= (128 >> m); ++h) if (amp[h] != 0.f) for (int i = 0; i < kSize; ++i) w[i] += amp[h] * sine[(i * h) & (kSize - 1)];
            if (m == 0) for (int i = 0; i < kSize; ++i) if (absf(w[i]) > top) top = absf(w[i]);
            for (int i = 0; i < kSize; ++i) w[i] /= top;
            w[kSize] = w[0];
        }
    }
}

bool Studio::synth(Voice& v, const float* p, float hz, float* buf, int n) {
    const Track& t = tracks_[v.track];
    const float w = clampf(hz / sr_, 0.f, .45f);
    switch (v.engine) {
        case kFm: {
            using namespace p_fm;
            const Amp amp(p[attack], p[decay], sr_);
            const int shape = int(p[algo] + .5f);
            const float a = p[ratio], b = p[ratiob], big = a > b ? (a > 1.f ? a : 1.f) : (b > 1.f ? b : 1.f);
            const float dm = decay60(p[mod], sr_), depth = p[index] * p[index] * 1.9f * (.4f + .6f * v.vel) * clampf(5000.f / (hz * big), 0.f, 1.f), back = p[fb] * p[fb] * .28f;
            const float wa = clampf(w * a, 0.f, .45f), wb = clampf(w * b, 0.f, .45f), wd = clampf(w * 1.0023f, 0.f, .45f);
            for (int i = 0; i < n; ++i) {
                const float x = depth * v.env2;                                                         // in turns: .16 is one radian
                const float o4 = sin1(frac(v.ph[3] + back * (v.z[0] + v.z[1]))); v.z[1] = v.z[0]; v.z[0] = o4;
                float y;
                if (shape == 0) { const float o3 = sin1(frac(v.ph[2] + x * o4)), o2 = sin1(frac(v.ph[1] + x * o3)); y = sin1(frac(v.ph[0] + x * o2)); }
                else if (shape == 1) y = .5f * (sin1(frac(v.ph[0] + x * sin1(v.ph[1]))) + sin1(frac(v.ph[2] + x * o4)));
                else if (shape == 2) y = sin1(frac(v.ph[0] + x * .6f * (sin1(v.ph[1]) + sin1(v.ph[2]) + o4)));
                else if (shape == 3) y = .45f * (sin1(frac(v.ph[0] + x * o4)) + .7f * sin1(frac(v.ph[1] + x * o4)) + .6f * sin1(frac(v.ph[2] + x * o4)));
                else if (shape == 4) { const float o3 = sin1(v.ph[2]), o2 = sin1(frac(v.ph[1] + x * .5f * o3)); y = .75f * sin1(frac(v.ph[0] + x * o2)) + .3f * o4 * v.env2; }
                else y = .4f * (sin1(v.ph[0]) + sin1(v.ph[1]) * p[index] + sin1(v.ph[2]) * p[index] + .5f * o4);
                turn(v.ph[0], w); turn(v.ph[1], wa); turn(v.ph[2], wb); turn(v.ph[3], wd);
                buf[i] = y * amp.tick(v) * .72f;
                v.env2 *= dm;
            }
            return ended(v);
        }
        case kWave: {
            using namespace p_wave;
            const Amp amp(p[attack], p[decay], sr_);
            const int set = int(p[table] + .5f);
            const float d = cents(p[detune] * .5f), wa = clampf(w * d, 0.f, .45f), wb = clampf(w / d, 0.f, .45f), ds = decay60(p[decay] * .8f, sr_);
            int mip = 0;
            while (mip < kMips - 1 && float(128 >> mip) * wa > .45f) ++mip;
            const float q = .6f + p[res] * p[res] * 9.f;
            if (v.cut < 0.f) { v.cut = p[cutoff]; v.z[0] = clampf(p[pos] + p[sweep], 0.f, 1.f); }
            for (int i = 0; i < n; ++i) {
                v.cut += (p[cutoff] - v.cut) * smooth_;
                if ((v.t++ & 15) == 0) v.f1.set(v.cut, q, sr_);
                v.z[0] += (clampf(p[pos] + p[sweep] * v.env2, 0.f, 1.f) - v.z[0]) * smooth_;
                const float x = v.z[0] * float(kFrames - 1) * .99999f; const int f = int(x); const float m = x - float(f);
                const float *lo = gWave[set][f][mip], *hi = gWave[set][f + 1][mip];
                auto read = [&](float ph) { const float y = ph * float(kSize); const int j = int(y) & (kSize - 1); const float k = y - float(int(y)); const float a = lo[j] + (lo[j + 1] - lo[j]) * k, b = hi[j] + (hi[j + 1] - hi[j]) * k; return a + (b - a) * m; };
                v.f1.tick(.5f * (read(v.ph[0]) + read(v.ph[1])));
                turn(v.ph[0], wa); turn(v.ph[1], wb);
                buf[i] = softClip(v.f1.lp) * amp.tick(v) * .9f;
                v.env2 *= ds;
            }
            return ended(v);
        }
        case kHarm: {
            using namespace p_harm;
            const Amp amp(p[attack], p[decay], sr_);
            float *c = v.z, *s = v.z + kPartials, *a = v.z + 2 * kPartials, want[kPartials], sum = 0.f;
            const float roll = 3.4f - 3.1f * p[bright], old = v.env2 > 1e-6f ? log2of(v.env2) : -20.f, B = p[stretch] * p[stretch] * .012f;
            for (int h = 0; h < kPartials; ++h) {
                const float k = float(h + 1), d = (gLog[h + 1] - log2of(p[peak])) * 2.6f;
                float g = pow2(-roll * gLog[h + 1]) * (1.f - p[focus]) + p[focus] * pow2(-d * d);
                g *= h & 1 ? clampf(2.f * p[odd], 0.f, 1.f) : clampf(2.f - 2.f * p[odd], h ? 0.f : .3f, 1.f);
                sum += g;
                want[h] = g * pow2(old * p[damp] * float(h) * .35f);
                if (k * (1.f + B * k * k) * w > .45f) want[h] = 0.f;
            }
            for (int i = 0; i < n; ++i) buf[i] = 0.f;
            const float norm = .95f / (.35f * sum + .65f);
            for (int h = 0; h < kPartials; ++h) {
                const float to = want[h] * norm;
                if (v.life == 0) { c[h] = 1.f; s[h] = 0.f; a[h] = to; }
                if (to < 1e-5f && a[h] < 1e-5f) { a[h] = to; continue; }
                const float k = float(h + 1), x = clampf(k * (1.f + B * k * k) * w, 0.f, .45f), si = sin1(x), co = sin1(frac(x + .25f)), da = (to - a[h]) / float(n);
                float cc = c[h], ss = s[h], aa = a[h];
                for (int i = 0; i < n; ++i) { aa += da; buf[i] += ss * aa; const float y = cc * co - ss * si; ss = ss * co + cc * si; cc = y; }
                const float fix = 1.5f - .5f * (cc * cc + ss * ss);
                c[h] = cc * fix; s[h] = ss * fix; a[h] = to;
            }
            const float d2 = decay60(p[decay], sr_);
            for (int i = 0; i < n; ++i) { buf[i] *= amp.tick(v); v.env2 *= d2; }
            return ended(v);
        }
        case kModal: {
            using namespace p_modal;
            const int kind = int(p[material] + .5f);
            const float len = clampf(sr_ * .5f / p[strike], 2.f, 400.f), dl = decay60(p[decay], sr_);
            float hit[kBlock];
            bool struck = false;
            for (int i = 0; i < n; ++i) {
                const float x = float(v.life + i);
                hit[i] = 0.f;
                if (x < len) { hit[i] = sin1(x / len * .5f) * 1.5708f / len; struck = true; }
                if (p[noise] > 0.f && x < len * 6.f) { hit[i] += v.rnd.next() * p[noise] * .35f * (1.f - x / (len * 6.f)) / (4.f + .2f * len); struck = true; }
                buf[i] = 0.f;
            }
            const bool held = v.hold > 0;
            for (int m = 0; m < kModes; ++m) {
                const float k = kRatio[kind][m] * pow2(p[stretch] * .35f * float(m) / float(kModes - 1) * 3.f), x = k * w;
                if (x > .45f) continue;
                const float g = (.25f + .75f * absf(sin1(frac((float(m) + 1.f) * (.04f + p[pos] * .46f) * .5f)))) / (1.f + .25f * float(m)) * 1.5f;
                const float r = held ? 1.f : decay60(p[decay] / (1.f + p[damp] * p[damp] * 6.f * (k - 1.f > 0.f ? k - 1.f : 0.f)), sr_), co = sin1(frac(x + .25f)) * r, si = sin1(x) * r;
                float a = v.z[2 * m], b = v.z[2 * m + 1];
                if (!struck && absf(a) + absf(b) < 1e-6f) continue;
                for (int i = 0; i < n; ++i) { const float y = a * co - b * si + hit[i] * g; b = a * si + b * co; a = y; buf[i] += b; }
                v.z[2 * m] = a; v.z[2 * m + 1] = b;
            }
            for (int i = 0; i < n; ++i) { buf[i] = softClip(buf[i] * .3f); if (v.hold > 0) --v.hold; else v.env *= dl; }
            return v.env < 1e-4f;
        }
        case kSuper: {
            using namespace p_super;
            constexpr float off[7] = {0.f, -.11002313f, -.06288439f, -.01952356f, .01991221f, .06216538f, .10745242f};
            const Amp amp(p[attack], p[decay], sr_);
            float inc[7];
            const float d = p[detune] * p[detune] * .75f, side = p[mix] * .42f, mid = 1.f - .55f * p[mix], half = clampf(w * .5f, 0.f, .45f), q = .6f + p[res] * p[res] * 9.f;
            for (int j = 0; j < 7; ++j) inc[j] = clampf(w * (1.f + off[j] * d), 0.f, .45f);
            if (v.cut < 0.f) v.cut = p[cutoff];
            for (int i = 0; i < n; ++i) {
                v.cut += (p[cutoff] - v.cut) * smooth_;
                if ((v.t++ & 7) == 0) { v.f1.set(v.cut * semis(p[env] * v.env), q, sr_); v.f2.set(hz * .7f, .7f, sr_); }
                float x = saw(v.z[0], inc[0]) * mid;
                turn(v.z[0], inc[0]);
                for (int j = 1; j < 7; ++j) { x += saw(v.z[j], inc[j]) * side; turn(v.z[j], inc[j]); }
                v.f2.tick(x); v.f1.tick(v.f2.hp(x) * .5f + sin1(v.ph[0]) * p[sub] * .7f);
                turn(v.ph[0], half);
                buf[i] = softClip(v.f1.lp) * amp.tick(v) * 1.05f;
            }
            return ended(v);
        }
        case kKeys: {
            using namespace p_keys;
            const int kind = int(p[type] + .5f);
            const float dl = decay60(p[decay], sr_), dm = decay60(p[decay] * .45f, sr_), dt = decay60(.09f, sr_), hot = .35f + .65f * v.vel;
            const float k = 1.f + p[bark] * p[bark] * 5.f * hot, norm = 1.f / softClip(k * .8f), depth = p[bright] * .5f * hot * clampf(2400.f / hz, 0.f, 1.f);
            const float bellw = w * (kind == 1 ? 7.f : 14.f), ting = bellw < .45f ? p[bell] * .4f * hot : 0.f, lfo = p[speed] / sr_;
            for (int i = 0; i < n; ++i) {
                const float m = depth * v.env2, tk = ting * v.amp;
                float x;
                if (kind == 0) x = sin1(frac(v.ph[0] + m * .55f * sin1(v.ph[1]))) * .85f + sin1(v.ph[2]) * tk;                    // struck rod
                else if (kind == 1) { const float y = sin1(frac(v.ph[0] + m * .35f * sin1(frac(v.ph[1] * 2.f)))); x = (y + (.35f + .3f * p[bright]) * (y * y - .5f)) * .8f + sin1(v.ph[2]) * tk * .6f; }  // plucked reed
                else x = .45f * sin1(frac(v.ph[0] + m * .5f * sin1(v.ph[1]))) + .45f * sin1(frac(v.ph[3] + tk * .6f * sin1(v.ph[2])));  // two FM pairs
                turn(v.ph[0], w); turn(v.ph[1], clampf(w * 1.0007f, 0.f, .45f)); turn(v.ph[2], clampf(bellw, 0.f, .45f)); turn(v.ph[3], clampf(w * 1.0035f, 0.f, .45f));
                const float up = v.t < 48 ? float(v.t) * (1.f / 48.f) : 1.f; ++v.t;
                buf[i] = softClip(x * k * .8f) * norm * .8f * v.env * up * (1.f - p[trem] * .5f * (1.f - sin1(v.ph[4])));
                turn(v.ph[4], lfo);
                if (v.hold > 0) --v.hold; else v.env *= dl;
                v.env2 *= dm; v.amp = v.t == 1 ? 1.f : v.amp * dt;
            }
            return v.env < 1e-4f;
        }
        case kStrings: {
            using namespace p_strings;
            const Amp amp(p[attack], p[decay], sr_);
            const float foot[3] = {p[low], p[mid], p[high]}, norm = .42f / (.6f + .4f * (foot[0] + foot[1] + foot[2]));
            const float slow = p[speed] / sr_, fast = clampf(p[speed] * 7.3f, 0.f, 14.f) / sr_, deep = p[depth];
            if ((v.t++, v.cut) < 0.f) v.cut = p[tone];
            for (int i = 0; i < n; ) {
                const int m = n - i < 16 ? n - i : 16;
                float inc[9];
                for (int j = 0; j < 3; ++j) {
                    const float bend = 1.f + deep * (.0075f * sin1(frac(v.ph[0] + float(j) / 3.f)) + .0016f * sin1(frac(v.ph[1] + float(j) / 3.f)));
                    for (int o = 0; o < 3; ++o) inc[o * 3 + j] = clampf(w * (o == 0 ? .5f : (o == 1 ? 1.f : 2.f)) * bend, 0.f, .45f);
                }
                v.cut += (p[tone] - v.cut) * .08f; v.f1.set(v.cut, .7f, sr_); v.f2.set(140.f, .7f, sr_);
                for (int e = i + m; i < e; ++i) {
                    float x = 0.f;
                    for (int o = 0; o < 3; ++o) if (foot[o] > 0.f) { float y = 0.f; for (int j = 0; j < 3; ++j) { const int q = o * 3 + j; y += saw(v.z[q], inc[q]); turn(v.z[q], inc[q]); } x += y * foot[o]; }
                    v.f1.tick(x * norm); v.f2.tick(v.f1.lp);
                    buf[i] = softClip(v.f2.hp(v.f1.lp)) * amp.tick(v) * 1.1f;
                }
                turn(v.ph[0], slow * float(m)); turn(v.ph[1], fast * float(m));
            }
            return ended(v);
        }
        case kPerc: {
            using namespace p_perc;
            constexpr float part[6] = {0.f, .52f, 1.11f, 1.63f, 2.31f, 3.07f}, gain[6] = {1.f, .6f, .45f, .35f, .28f, .22f};
            const float base = p[tune] * semis(hz > 0.f ? 12.f * log2of(hz * (1.f / 261.625565f)) : 0.f) / sr_, d = decay60(p[decay], sr_), dc = decay60(p[crack], sr_), dp = decay60(.09f, sr_);
            v.f1.set(p[tone], .8f, sr_);
            for (int i = 0; i < n; ++i) {
                const float bend = semis(p[drop] * v.env2);
                float x = 0.f, r = 1.f;
                for (int j = 0; j < 6; ++j) { const float y = sin1(v.z[j]); x += y * gain[j]; if (j < 4) r *= j & 1 ? 1.f : y * 1.2f; turn(v.z[j], clampf(base * (1.f + part[j] * p[spread]) * bend, 0.f, .45f)); }
                const float z = v.rnd.next(); v.f1.tick(z);
                const float up = v.t < 24 ? float(v.t) * (1.f / 24.f) : 1.f; ++v.t;
                buf[i] = softClip((x * .55f * (1.f - p[ring]) + r * p[ring] * 1.1f) * v.env * up * (1.f - .6f * p[noise]) + v.f1.bp * v.f1.k * v.amp * p[noise] * 1.8f);
                if (v.hold > 0) --v.hold; else v.env *= d;
                v.env2 *= dp; v.amp = v.t == 1 ? 1.f : v.amp * dc;
            }
            return v.env < 1e-4f && v.amp < 1e-4f;
        }
        case kGrain: {
            using namespace p_grain;
            const Amp amp(p[attack], p[decay], sr_);
            const int len = t.sampleLen;
            const float over = p[size] * p[rate], norm = 1.f / (over > 1.f ? 1.f + (over - 1.f) * .32f : 1.f), wide = p[size] * sr_;
            const double inc = double(t.sampleRate / sr_ * (hz / 261.625565f) * semis(p[tune])), scan1 = double(p[scan]) * double(t.sampleRate / sr_);
            float *age = v.z, *size1 = v.z + 8, *speed = v.z + 16;                                        // size1 0: free
            for (int i = 0; i < n; ++i) {
                if (--v.t < 0) {
                    v.t = int(sr_ / p[rate] * (1.f + .35f * v.rnd.next()));
                    for (int j = 0; j < 8; ++j) if (size1[j] == 0.f) {
                        double at = double(p[pos]) * len + v.pos + double(v.rnd.next() * p[spray]) * len * .5;
                        while (at < 0.0) at += len;
                        while (at >= double(len)) at -= len;
                        v.grain[j] = at; age[j] = 0.f; size1[j] = wide; speed[j] = float(inc);
                        break;
                    }
                }
                float x = 0.f;
                for (int j = 0; j < 8; ++j) if (size1[j] > 0.f) {
                    const int a = int(v.grain[j]); const float f = float(v.grain[j] - double(a));
                    const float y = a < len ? t.sample[a] : 0.f, z = a + 1 < len ? t.sample[a + 1] : 0.f, q = sin1(age[j] / size1[j] * .5f);
                    x += (y + (z - y) * f) * q * q;
                    v.grain[j] += double(speed[j]); if (v.grain[j] >= double(len)) v.grain[j] -= double(len) * double(int64_t(v.grain[j] / double(len)));
                    age[j] += 1.f; if (age[j] >= size1[j]) size1[j] = 0.f;
                }
                v.pos += scan1; if (v.pos > double(len) || v.pos < -double(len)) v.pos -= v.pos > 0.0 ? double(len) : -double(len);
                buf[i] = softClip(x * norm * 1.2f) * amp.tick(v);
            }
            return ended(v);
        }
        case kChip: {
            using namespace p_chip;
            const Amp amp(p[attack], p[decay], sr_);
            const int kind = int(p[wave] + .5f);
            const float ds = decay60(p[sweept] * 3.f, sr_), duty = kind == 0 ? .125f : (kind == 1 ? .25f : .5f);
            const int late = int(p[jumpt] * sr_), wait = int(.12f * sr_);
            for (int i = 0; i < n; ++i) {
                if ((v.t & 15) == 0) v.cut = clampf(w * semis(p[sweep] * v.env2 + (v.t >= late ? p[jump] : 0.f) + (v.t > wait ? p[vib] * p[vib] * 2.f * sin1(v.ph[1]) : 0.f)), 0.f, .45f);
                const float d = v.cut;
                float x;
                if (kind < 3) { float q = v.ph[0] + 1.f - duty; if (q >= 1.f) q -= 1.f; x = .75f * (saw(v.ph[0], d) - saw(q, d)) * (kind == 0 ? .9f : .75f); }
                else if (kind == 3) { const int s = int(v.ph[0] * 32.f); x = float(s < 16 ? s : 31 - s) * (2.f / 15.f) - 1.f; }
                else { v.ph[2] += d * 16.f; while (v.ph[2] >= 1.f) { v.ph[2] -= 1.f; v.z[0] = v.rnd.next() > 0.f ? .6f : -.6f; } x = v.z[0]; }
                turn(v.ph[0], d); turn(v.ph[1], 6.f / sr_);
                const float e = amp.tick(v), step = float(int(e * 15.f + .5f)) * (1.f / 15.f);               // 16 volume steps, as on the chips
                v.z[1] += (step - v.z[1]) * .02f;
                buf[i] = x * v.z[1] * .8f;
                v.env2 *= ds; ++v.t;
            }
            return ended(v);
        }
        default: break;
    }
    for (int i = 0; i < n; ++i) buf[i] = 0.f;
    return true;
}
}  // namespace sb
