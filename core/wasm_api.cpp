// C API for the web: a standalone .wasm with no imports.
#include "studio.h"
namespace { sb::Studio g; float gL[sb::kBlock], gR[sb::kBlock]; }
#define API extern "C" __attribute__((used, visibility("default")))
API void sb_init(float sr) { g.init(sr); }
API void sb_engine(int k, int e) { g.setEngine(k, e); }
API void sb_param(int k, int i, float v) { g.setParam(k, i, v); }
API void sb_mix(int k, float level, float pan, int mute, int solo) { g.setMix(k, level, pan, mute != 0, solo != 0); }
API void sb_step(int k, int s, int on, float vel, float note) { g.setStep(k, s, on != 0, vel, note); }
API void sb_length(int n) { g.setLength(n); }
API void sb_tempo(float bpm) { g.setTempo(bpm); }
API void sb_play() { g.play(); }
API void sb_stop() { g.stop(); }
API void sb_trigger(int k, float vel, float note) { g.trigger(k, vel, note); }
API float* sb_sample_begin(int k) { return g.sampleBegin(k); }
API void sb_sample_end(int k, int len, float rate) { g.sampleEnd(k, len, rate); }
API int sb_sample_max() { return sb::kSampleMax; }
API void sb_process(int n) { g.process(gL, gR, n > sb::kBlock ? sb::kBlock : n); }
API float* sb_left() { return gL; }
API float* sb_right() { return gR; }
API int sb_step_now() { return g.step(); }
API unsigned sb_step_count() { return g.stepCount(); }
API int sb_step_offset() { return g.stepOffset(); }
API int sb_voices() { return g.activeVoices(); }
API float sb_peak(int k) { return g.takePeak(k); }
