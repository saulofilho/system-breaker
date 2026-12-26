// C API for the web: a standalone .wasm with no imports.
#include "studio.h"
namespace { sb::Studio g; float gL[sb::kBlock], gR[sb::kBlock]; }
#define API extern "C" __attribute__((used, visibility("default")))
API void sb_init(float sr) { g.init(sr); }
API void sb_engine(int k, int e) { g.setEngine(k, e); }
API void sb_param(int k, int i, float v) { g.setParam(k, i, v); }
API void sb_lfo(int k, int i, int shape, int sync, float rate, int retrig, int target, float amount) { g.setLfo(k, i, shape, sync != 0, rate, retrig != 0, target, amount); }
API void sb_env(int k, int i, float attack, float decay, int target, float amount) { g.setEnv(k, i, attack, decay, target, amount); }
API void sb_trim(int k, float gain) { g.setTrim(k, gain); }
API void sb_strip(int k, int i, float v) { g.setStrip(k, i, v); }
API void sb_master(int i, float v) { g.setMaster(i, v); }
API int sb_latency() { return sb::Studio::latency(); }
API float sb_down(int i) { return g.takeDown(i); }
API void sb_mix(int k, float level, float pan, int mute, int solo) { g.setMix(k, level, pan, mute != 0, solo != 0); }
API void sb_step(int p, int k, int s, int count, int a, int b, int c, int d, float vel, int tie, int chance, int cond, int ratchet, float micro) {
    sb::Step x; auto u = [](int v) { return uint8_t(v < 0 ? 0 : (v > 255 ? 255 : v)); };
    x.count = u(count); x.note[0] = u(a); x.note[1] = u(b); x.note[2] = u(c); x.note[3] = u(d);
    x.vel = vel; x.tie = tie != 0; x.chance = u(chance); x.cond = u(cond); x.ratchet = u(ratchet); x.micro = micro;
    g.setStep(p, k, s, x);
}
API void sb_lock(int p, int k, int s, int index, float v) { g.addLock(p, k, s, index, v); }
API void sb_length(int p, int k, int n) { g.setLength(p, k, n); }
API void sb_clear(int p) { g.clearPattern(p); }
API void sb_pattern(int p) { g.setPattern(p); }
API void sb_arp(int k, int mode, float every, int octaves) { g.setArp(k, mode, every, octaves); }
API void sb_fill(int on) { g.setFill(on != 0); }
API void sb_seed(unsigned s) { g.setSeed(s); }
API int sb_pattern_now() { return g.pattern(); }
API void sb_tempo(float bpm) { g.setTempo(bpm); }
API void sb_play() { g.play(); }
API void sb_song(int rows) { g.setSong(rows); }
API void sb_song_row(int i, int p, int bars, unsigned mute, int plain, int on) { g.setSongRow(i, p, bars, mute, !plain, on != 0); }
API void sb_auto(int i, int kind, int k, int index) { g.setAuto(i, kind, k, index); }
API void sb_point(int i, float pos, float v) { g.addPoint(i, pos, v); }
API void sb_autos(int n) { g.setAutos(n); }
API void sb_clip(int i, int lane, int source, double pos, int from, int len, float gain, float fin, float fout) { g.setClip(i, lane, source, pos, from, len, gain, fin, fout); }
API void sb_clips(int n) { g.setClips(n); }
API void sb_lane(int i, float level, float pan, int mute, int solo, float echo, float room) { g.setLane(i, level, pan, mute != 0, solo != 0, echo, room); }
API float* sb_source_begin(int i, int len, int stereo) { return g.sourceBegin(i, len, stereo != 0); }
API void sb_source_end(int i, int len, float rate) { g.sourceEnd(i, len, rate); }
API float sb_lane_peak(int i) { return i < 0 || i >= sb::kLanes ? 0.f : g.takeLanePeak(i); }
API void sb_taps(int on) { g.setTaps(on != 0); }
API const float* sb_tap(int i, int side) { return g.tap(i, side); }
API void sb_log(int on) { g.setLog(on != 0); }
API int sb_log_take() { return g.takeLog(); }
API const float* sb_log_at() { return g.log(); }
API void sb_song_play(int from) { g.playSong(from); }
API int sb_row() { return g.songRow(); }
API void sb_stop() { g.stop(); }
API void sb_trigger(int k, float vel, float note) { g.trigger(k, vel, note); }
API void sb_note_on(int k, float vel, float note) { g.noteOn(k, vel, note); }
API void sb_note_off(int k, float note) { g.noteOff(k, note); }
API void sb_bend(int k, float x) { g.setBend(k, x); }
API void sb_scene(int p, unsigned rests, int bars) { g.setScene(p, rests, bars); }
API void sb_rests(unsigned mask, int now) { g.setRests(mask, now != 0); }
API double sb_place() { return g.place(); }
API int sb_moves_take() { return g.takeMoves(); }
API const float* sb_moves_at() { return g.moves(); }
API float* sb_sample_begin(int k, int len) { return g.sampleBegin(k, len > 0 ? len : 480000); }
API void sb_slice(int k, int i, int at) { g.setSlice(k, i, at); }
API void sb_slices(int k, int n) { g.setSlices(k, n); }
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
