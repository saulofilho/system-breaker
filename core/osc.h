// Oscillators shared by the engines.
#pragma once
#include "maths.h"
namespace sb {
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
void buildTables();                                     // wavetables, once
}  // namespace sb
