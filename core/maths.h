// Maths built only from + - * / and bit casts. IEEE defines those exactly, so a native build
// (with -ffp-contract=off) and the WebAssembly build give the same bits. No libm here.
#pragma once
#include <cstdint>
#include <cstring>
namespace sb {
inline float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }
inline float absf(float v) { return v < 0.f ? -v : v; }
// 2^x, relative error under 3e-6.
inline float pow2(float x) {
    x = clampf(x, -120.f, 120.f);
    int i = int(x); if (float(i) > x) --i;
    const float f = x - float(i);
    const float m = 1.f + f * (.693147f + f * (.240227f + f * (.0555041f + f * (.00961813f + f * (.00133336f + f * .000154f)))));
    const uint32_t bits = uint32_t(i + 127) << 23;
    float e; std::memcpy(&e, &bits, 4);
    return m * e;
}
// log2 for positive x, error under 2e-6.
inline float log2of(float x) {
    uint32_t b; std::memcpy(&b, &x, 4);
    int e = int(b >> 23) - 127; b = (b & 0x7FFFFFu) | 0x3F800000u;
    float m; std::memcpy(&m, &b, 4);
    if (m > 1.41421356f) { m *= .5f; ++e; }
    const float t = (m - 1.f) / (m + 1.f), t2 = t * t;
    return float(e) + 2.88539008f * t * (1.f + t2 * (1.f / 3.f + t2 * (.2f + t2 * (1.f / 7.f + t2 * (1.f / 9.f)))));
}
inline float frac(float x) { x -= float(int(x)); return x < 0.f ? x + 1.f : x; }
inline float semis(float st) { return pow2(st * (1.f / 12.f)); }
// Multiplier per sample for an exponential that falls 60 dB in t seconds.
inline float decay60(float t, float sr) { return pow2(-9.965784f / (t * sr)); }
// sin(2 pi p) for p in [0, 1).
inline float sin1(float p) {
    float t = p - .5f;
    if (t > .25f) t = .5f - t; else if (t < -.25f) t = -.5f - t;
    const float y = t * 6.2831853f, y2 = y * y;
    return -y * (1.f + y2 * (-1.f / 6.f + y2 * (1.f / 120.f + y2 * (-1.f / 5040.f + y2 * (1.f / 362880.f)))));
}
// tan(pi x), x in [0, .45]: the filters' cutoff.
inline float tanPi(float x) { return sin1(x * .5f) / sin1(x * .5f + .25f); }
// tanh-like, reaches +-1 at +-3.
inline float softClip(float x) {
    if (x > 3.f) return 1.f;
    if (x < -3.f) return -1.f;
    const float x2 = x * x;
    return x * (27.f + x2) / (27.f + 9.f * x2);
}
struct Noise {
    uint32_t s = 1;
    float next() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return float(int32_t(s)) * (1.f / 2147483648.f); }
};
}  // namespace sb
