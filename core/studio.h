// SYSTEM BREAKER core, phase 1: 16 tracks, 32 voices, a step sequencer counted in samples, a mixer.
// No allocation: everything here is fixed size. One thread calls everything.
#pragma once
#include "maths.h"
#include "params.gen.h"
namespace sb {
constexpr int kTracks = 16, kMaxSteps = 128, kBlock = 128;
constexpr int kVoices = 32, kSlots = 40;  // 8 spare slots let a stolen voice fade out
constexpr int kSampleMax = 480000;        // per track: 10 s at 48 kHz, mono

struct Step { bool on = false; float vel = .85f; float note = 60.f; };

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

struct Track {
    int engine = 0;
    float p[kParams] = {};
    float level = .8f, pan = .5f;
    bool mute = false, solo = false;
    float gl = 0, gr = 0, peak = 0;  // smoothed gains; peak since the last read
    Step steps[kMaxSteps];
    float* sample = nullptr; int sampleLen = 0; float sampleRate = 48000.f;
};

struct Voice {
    bool on = false;
    int track = 0, engine = 0, wait = 0;
    uint32_t age = 0;
    float vel = 0, hz = 0, note = 60, fade = 1, fadeStep = 0;
    float amp = 0, env = 0, env2 = 0, cut = 0;
    bool rising = false;
    float ph[6] = {};
    double pos = 0;
    int t = 0;
    Noise rnd;
    Svf f1, f2;
    Ladder lad;
};

class Studio {
public:
    void init(float sampleRate);
    void setEngine(int track, int engine);            // also loads that engine's default parameters
    void setParam(int track, int index, float value); // real units, clamped to the table
    void setMix(int track, float level, float pan, bool mute, bool solo);
    void setStep(int track, int step, bool on, float vel, float note);
    void setLength(int steps);
    void setTempo(float bpm);
    void play();
    void stop();
    void trigger(int track, float vel, float note);   // audition
    float* sampleBegin(int track);                    // silences the track, returns its buffer
    void sampleEnd(int track, int len, float rate);
    void process(float* l, float* r, int n);          // n <= kBlock

    int step() const { return lastStep_; }
    uint32_t stepCount() const { return fired_; }
    int activeVoices() const;
    float takePeak(int track) { const float p = tracks_[track].peak; tracks_[track].peak = 0; return p; }
    int stepOffset() const { return stepOffset_; }    // sample in the last block where a step began, or -1

private:
    void fire();
    void render(Voice& v, float* out, int n);
    void segment(float* l, float* r, int n);
    void release(Voice& v);

    float sr_ = 48000.f, bpm_ = 128.f, smooth_ = .01f;
    Track tracks_[kTracks];
    Voice voices_[kSlots];
    float bus_[kTracks][kBlock] = {};
    int length_ = 32, lastStep_ = -1, stepOffset_ = -1;
    bool playing_ = false;
    int64_t clock_ = 0;      // samples since the origin
    int64_t count_ = 0;      // steps since the origin
    int64_t base_ = 0;       // pattern steps played before the origin (tempo changes move it)
    double stepLen_ = 0;
    uint32_t fired_ = 0, age_ = 0;
};
}  // namespace sb
