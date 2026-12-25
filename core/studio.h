// SYSTEM BREAKER core: 16 tracks, 32 voices, 64 patterns, a step sequencer counted in samples, a mixer.
// No allocation: everything here is fixed size. One thread calls everything.
#pragma once
#include "maths.h"
#include "params.gen.h"
namespace sb {
constexpr int kTracks = 16, kMaxSteps = 128, kBlock = 128, kPatterns = 64, kNotes = 4, kLocks = 4, kBar = 16;
constexpr int kVoices = 32, kSlots = 40;  // 8 spare slots let a stolen voice fade out
constexpr int kSampleMax = 480000;        // per track: 10 s at 48 kHz, mono

struct Locks { uint8_t n = 0, index[kLocks] = {}; float value[kLocks] = {}; };  // parameters this step holds for itself
struct Step {
    uint8_t count = 0, note[kNotes] = {};  // 0 notes: the step is off
    bool tie = false;                      // goes on from the step before: no new attack, the pitch glides
    uint8_t chance = 100, cond = 0;        // cond: 0 always, 1 fill, 2 not fill, 8 b + a = "a:b", pass a of every b
    uint8_t ratchet = 1;                   // 1-8 hits inside the step
    float vel = .85f, micro = 0;           // micro: -.5 to .5 of a step
    Locks locks;
};
struct Event {                             // something due at a place in the music, counted in steps
    double pos = 0;
    int track = -1;                        // -1: the playhead enters a step
    int count = 0; uint8_t note[kNotes] = {};
    float vel = 0, hold = 0;               // hold: steps to sustain, when the next step is tied
    bool tie = false;
    int step = 0, pattern = 0;             // for the playhead
    Locks locks;
};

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

enum Target : int { kNone = -1, kPitch = kParams, kVolume };  // 0 to 7: a knob of the engine
struct Lfo { int shape = 0, target = kNone; bool sync = false, retrig = false; float rate = 1.f, amount = 0; double phase = 0; };  // rate: steps a cycle, or Hz
struct Env { int target = kNone; float attack = .001f, decay = .3f, amount = 0; };
struct Track {
    int engine = 0;
    float p[kParams] = {};
    float bar[kParams] = {};         // the same knobs from 0 to 1, where modulation adds up
    Lfo lfo[2]; Env env[2]; bool moving = false;
    float level = .8f, pan = .5f, trim = 1.f;
    bool mute = false, solo = false;
    float gl = 0, gr = 0, peak = 0;  // smoothed gains; peak since the last read
    uint32_t hit = 0;                // voices of the last hit carry this number
    int arp = 0, octaves = 1; float arpEvery = 1.f;
    int heldCount = 0; uint8_t held[kNotes] = {}; int64_t heldAt = 0;  // the chord the arpeggiator is on
    float* sample = nullptr; int sampleLen = 0; float sampleRate = 48000.f;
};

struct Voice {
    bool on = false;
    int track = 0, engine = 0, index = 0, hold = 0;  // index: place in the chord; hold: samples left to sustain
    uint32_t age = 0, hit = 0;
    float vel = 0, hz = 0, note = 60, fade = 1, fadeStep = 0, target = 60, glide = 0;
    Locks locks;
    float amp = 0, env = 0, env2 = 0, cut = 0;
    bool rising = false;
    float ph[6] = {};
    double pos = 0, grain[8] = {};
    float z[80] = {};                // partials, modes, extra oscillators, grains
    float loud = 1;                  // volume modulation, smoothed
    int64_t life = 0;                // samples since the attack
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
    void setLfo(int track, int i, int shape, bool sync, float rate, bool retrig, int target, float amount);
    void setEnv(int track, int i, float attack, float decay, int target, float amount);
    void setTrim(int track, float gain);              // evens out presets
    void setMix(int track, float level, float pan, bool mute, bool solo);
    void setStep(int pattern, int track, int step, const Step& s);
    void addLock(int pattern, int track, int step, int index, float value);
    void setLength(int pattern, int track, int steps);
    void clearPattern(int pattern);
    void setPattern(int pattern);                     // at once when stopped, on the next bar when playing
    void setArp(int track, int mode, float every, int octaves);  // 0 off, 1 up, 2 down, 3 up and down, 4 random, 5 as written
    void setFill(bool on) { fill_ = on; }
    void setSeed(uint32_t s) { seed_ = s; }           // same seed, same luck
    void setTempo(float bpm);
    void play();
    void stop();
    void trigger(int track, float vel, float note);   // audition
    float* sampleBegin(int track);                    // silences the track, returns its buffer
    void sampleEnd(int track, int len, float rate);
    void process(float* l, float* r, int n);          // n <= kBlock

    int step() const { return lastStep_; }            // steps since the pattern began
    int pattern() const { return shown_; }
    uint32_t stepCount() const { return fired_; }
    int activeVoices() const;
    float takePeak(int track) { const float p = tracks_[track].peak; tracks_[track].peak = 0; return p; }
    int stepOffset() const { return stepOffset_; }    // sample in the last block where a step began, or -1

private:
    void plan(int64_t n);
    void push(const Event& e);
    void fire(const Event& e);
    void hit(int track, float vel, const uint8_t* note, int count, int hold, const Locks* locks);
    void spawn(int track, float vel, int note, int index, int hold, const Locks* locks);
    float luck(uint32_t a, uint32_t b) const;         // 0 to 1, from the seed
    int64_t sampleOf(double pos) const { return int64_t(clock0_ + (pos - pos0_) * stepLen_ + .5); }
    void render(Voice& v, float* out, int n);
    void voice(Voice& v, float* out, int n, int at);
    bool synth(Voice& v, const float* p, float hz, float* buf, int n);  // synths.cpp; true when it has ended
    float wobble(const Lfo& l, const Voice& v, int track, int i, int at) const;
    void segment(float* l, float* r, int n);
    void release(Voice& v);

    float sr_ = 48000.f, bpm_ = 128.f, smooth_ = .01f;
    Track tracks_[kTracks];
    Voice voices_[kSlots];
    float bus_[kTracks][kBlock] = {};
    Step steps_[kPatterns][kTracks][kMaxSteps];
    uint8_t length_[kPatterns][kTracks];
    Event queue_[512]; int queued_ = 0;               // sorted by place
    int pattern_ = 0, nextPattern_ = -1, shown_ = 0, lastStep_ = -1, stepOffset_ = -1;
    bool playing_ = false, fill_ = false;
    int64_t clock_ = 0, next_ = 0, start_ = 0;        // samples since play; the next step to plan; where the pattern began
    double clock0_ = 0, pos0_ = 0, stepLen_ = 0;      // sample clock0_ is at place pos0_ (a tempo change moves both)
    uint32_t fired_ = 0, age_ = 0, seed_ = 1;
};
}  // namespace sb
