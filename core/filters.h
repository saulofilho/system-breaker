// Filters shared by the engines and the effects.
#pragma once
#include "maths.h"
namespace sb {
struct Svf {  // state-variable filter, TPT form (Zavalishin / Simper)
    float a1 = 0, a2 = 0, a3 = 0, k = 2, s1 = 0, s2 = 0, bp = 0, lp = 0;
    void set(float fc, float q, float sr) { const float g = tanPi(clampf(fc / sr, .0002f, .45f)); k = 1.f / q; a1 = 1.f / (1.f + g * (g + k)); a2 = g * a1; a3 = g * a2; }
    void tick(float x) { const float v3 = x - s2; bp = a1 * s1 + a2 * v3; lp = s2 + a2 * s1 + a3 * v3; s1 = 2.f * bp - s1; s2 = 2.f * lp - s2; }
    float hp(float x) const { return x - k * bp - lp; }
};
struct Ladder {  // 4 one-pole TPT stages, zero-delay feedback, soft-clipped input (after ACID ENGINEER's)
    float G = 0, b = 1, k = 0, s[4] = {};
    void set(float fc, float res, float sr) { const float g = tanPi(clampf(fc / sr, .0002f, .45f)); G = g / (1.f + g); b = 1.f / (1.f + g); k = 3.9f * res; }
    float tick(float x) {
        const float S = b * (G * (G * (G * s[0] + s[1]) + s[2]) + s[3]), G4 = G * G * G * G;
        float y = softClip((x - k * S) / (1.f + k * G4));
        for (float& z : s) { const float v = (y - z) * G; y = v + z; z = y + v; }
        return y;
    }
};
}  // namespace sb
