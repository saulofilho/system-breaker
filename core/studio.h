// SYSTEM BREAKER core: 16 tracks, 32 voices, 64 patterns, a step sequencer counted in samples, a mixer with effects.
// No allocation: everything here is fixed size. One thread calls everything.
#pragma once
#include "maths.h"
#include "params.gen.h"
#include "filters.h"
#include "effects.h"
namespace sb {
constexpr int kTracks = 16, kMaxSteps = 128, kBlock = 128, kPatterns = 64, kNotes = 4, kLocks = 4, kBar = 16, kRows = 128;
constexpr int kVoices = 32, kSlots = 40;  // 8 spare slots let a stolen voice fade out
constexpr int kSampleMax = 5760000;       // one sample: 60 s at 96 kHz, mono
constexpr int kPool = 32 * 1024 * 1024;   // all samples together: 128 MB
constexpr int kSlices = 64;
constexpr int kLanes = 4, kClips = 256, kSources = 32, kSourceMax = 14400000;  // audio lanes; a source: 5 min at 48 kHz, one side
constexpr int kAutos = 32, kPoints = 512, kTaps = kTracks + kLanes + 2;        // taps: every track, every lane, the delay, the reverb
constexpr int kLog = 1024, kMoves = 256;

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
    int track = -1;                        // -1: the playhead enters a step, -2: the song ends
    int count = 0; uint8_t note[kNotes] = {};
    float vel = 0, hold = 0;               // hold: steps to sustain, when the next step is tied
    bool tie = false;
    int step = 0, pattern = 0;             // for the playhead
    Locks locks;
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
    int tail = 0;                    // samples the effects go on after the last voice
    uint32_t hit = 0;                // voices of the last hit carry this number
    int arp = 0, octaves = 1; float arpEvery = 1.f;
    float bend = 0;                  // pitch wheel, semitones
    int heldCount = 0; uint8_t held[kNotes] = {}; int64_t heldAt = 0;  // the chord the arpeggiator is on
    float* sample = nullptr; int sampleLen = 0, sampleAt = 0, sampleCap = 0; float sampleRate = 48000.f;  // its place in the pool
    int slices = 0, slice[kSlices] = {};  // where each slice starts; with slices, notes from 60 up choose one
};

struct Voice {
    bool on = false;
    int track = 0, engine = 0, index = 0, hold = 0;  // index: place in the chord; hold: samples left to sustain
    uint32_t age = 0, hit = 0;
    float vel = 0, hz = 0, note = 60, fade = 1, fadeStep = 0, target = 60, glide = 0, note0 = 60;  // note0: as struck
    Locks locks;
    float amp = 0, env = 0, env2 = 0, cut = 0;
    bool rising = false;
    float ph[6] = {};
    double pos = 0, grain[8] = {}; int slice = -1;
    float z[80] = {};                // partials, modes, extra oscillators, grains
    float loud = 1;                  // volume modulation, smoothed
    int64_t life = 0;                // samples since the attack
    int t = 0;
    Noise rnd;
    Svf f1, f2;
    Ladder lad;
};

enum AutoKind : int { kAutoParam, kAutoStrip, kAutoLevel, kAutoPan, kAutoMaster, kAutoRest, kAutoFill };  // the last two are switches: a track rests, the fills play
struct Auto {                        // a knob drawn along the song. Values go from 0 to 1, as on the screen.
    int kind = 0, track = 0, index = 0, n = 0, at = 0;
    float pos[kPoints] = {}, val[kPoints] = {}, base = 0;
    bool held = false;               // it is driving its knob now; base is what the knob goes back to
};
struct Source { float* data = nullptr; int at = 0, cap = 0, len = 0; bool stereo = false; float rate = 48000.f; };  // the right side follows the left
struct Clip {                        // a piece of a source at a place in the song
    int lane = 0, source = 0, from = 0, len = 0; double pos = 0; float gain = 1, fin = 0, fout = 0;
    bool on = false, done = false; int64_t at = 0; int ran = 0;
};
struct Lane { float level = .8f, pan = .5f, echo = 0, room = 0, gl = 0, gr = 0, peak = 0; bool mute = false, solo = false, live = false; };

class Studio {
public:
    void init(float sampleRate);
    void setEngine(int track, int engine);            // also loads that engine's default parameters
    void setParam(int track, int index, float value); // real units, clamped to the table
    void setLfo(int track, int i, int shape, bool sync, float rate, bool retrig, int target, float amount);
    void setEnv(int track, int i, float attack, float decay, int target, float amount);
    void setTrim(int track, float gain);              // evens out presets
    void setStrip(int track, int index, float value); // drive, EQ, chorus, duck, sends
    void setMaster(int index, float value);           // delay, reverb, sidechain, compressor, tape, gain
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
    void play();                                      // the pattern, round and round
    void setSong(int rows);
    void setSongRow(int i, int pattern, int bars, uint32_t mute = 0, bool fill = true, bool on = false);  // mute: a bit for each track that rests; on: the pattern of the row before goes on
    void setAuto(int i, int kind, int track, int index);        // empties it
    void addPoint(int i, float pos, float value);               // pos: steps from the start of the song, in order
    void setAutos(int n);
    void setClip(int i, int lane, int source, double pos, int from, int len, float gain, float fin, float fout);
    void setClips(int n);
    void setLane(int i, float level, float pan, bool mute, bool solo, float echo, float room);
    float* sourceBegin(int i, int len, bool stereo);            // room for one or two sides, or null when the pool is full
    void sourceEnd(int i, int len, float rate);
    float takeLanePeak(int i) { const float p = lanes_[i].peak; lanes_[i].peak = 0; return p; }
    void setTaps(bool on) { taps_ = on; }                       // also keep every part of the mix apart, for stems
    const float* tap(int i, int side) const { return i < 0 || i >= kTaps ? dry_[side & 1] : tap_[i][side & 1]; }  // -1: the mix before the master
    void setLog(bool on) { logs_ = on; logged_ = 0; }
    int takeLog() { const int n = logged_; logged_ = 0; return n; }
    const float* log() const { return log_[0]; }                // place, track, note, velocity, steps held (0: not), tied
    void playSong(int from);                          // the rows from here to the end, once; the last bar of each is a fill
    int songRow() const { return shownRow_; }         // -1: no song, -2: it has ended
    void stop();
    void trigger(int track, float vel, float note);   // audition
    void noteOn(int track, float vel, float note);    // a key goes down: it sounds until noteOff, drums apart
    void noteOff(int track, float note);
    void setBend(int track, float semitones);
    // Live: they wait for their place in the bar. The song has rests of its own, so these do not touch it.
    void setScene(int pattern, uint32_t rests, int bars);  // on the next bar whose number divides by bars
    void setRests(uint32_t mask, bool now);           // on the next step, or on the next bar
    double place() const { return playing_ ? songAt_ + pos0_ + (double(clock_) - clock0_) / stepLen_ : -1.0; }  // steps since the beginning
    int takeMoves() { const int n = moved_; moved_ = 0; return n; }
    const float* moves() const { return move_[0]; }   // place, kind (0 a pattern begins, 1 the rests, 2 fills on or off), value
    float* sampleBegin(int track, int len = 480000);  // silences the track, returns room for len samples, or null when the pool is full
    void sampleEnd(int track, int len, float rate);
    void setSlice(int track, int i, int at);
    void setSlices(int track, int n);                 // 0: the sample is one piece
    void process(float* l, float* r, int n);          // n <= kBlock

    int step() const { return lastStep_; }            // steps since the pattern began
    int pattern() const { return shown_; }
    uint32_t stepCount() const { return fired_; }
    int activeVoices() const;
    float takePeak(int track) { const float p = tracks_[track].peak; tracks_[track].peak = 0; return p; }
    float takeDown(int i) { return i == 0 ? master_.takeGlue() : i == 1 ? master_.takeLimit() : takeDuck(); }  // lowest gain since the last read
    static constexpr int latency() { return Master::kAhead - 1; }  // samples the limiter looks ahead
    int stepOffset() const { return stepOffset_; }    // sample in the last block where a step began, or -1

private:
    float* room(int len, int& at) const;
    void rawParam(int k, int i, float v); void rawStrip(int k, int i, float v); void rawMaster(int i, float v);
    Auto* driver(int kind, int k, int i);
    void applyAutos(); void releaseAutos();
    float knobNow(const Auto& a) const; void knobTo(const Auto& a, float v);
    void lanes(float* l, float* r, int n, bool solo, bool& echo, bool& room);
    float takeDuck() { const float d = 1.f - duckPeak_; duckPeak_ = 0; return d; }
    void setEcho();
    float duckDown() const;
    void plan(int64_t n);
    void move(int64_t n, int kind, uint32_t value) { if (moved_ < kMoves) { float* o = move_[moved_++]; o[0] = float(n); o[1] = float(kind); o[2] = float(value); } }
    bool gate(int kind, int track, int64_t n) const;  // a switch drawn along the song
    void push(const Event& e);
    void fire(const Event& e);
    void hit(int track, float vel, const uint8_t* note, int count, int hold, const Locks* locks);
    void spawn(int track, float vel, int note, int index, int hold, const Locks* locks);
    float luck(uint32_t a, uint32_t b) const;         // 0 to 1, from the seed
    int64_t sampleOf(double pos) const { const double x = clock0_ + (pos - pos0_) * stepLen_; return x < 0 ? -int64_t(.5 - x) : int64_t(x + .5); }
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
    Strip strips_[kTracks]; Echo echo_; Room room_; Master master_;
    float mp_[master::count] = {};
    float duck_ = 0, duckPeak_ = 0, duckBuf_[kBlock] = {}, sl_[kBlock] = {}, sr2_[kBlock] = {}, el_[kBlock] = {}, rl_[kBlock] = {}, rr_[kBlock] = {};
    Step steps_[kPatterns][kTracks][kMaxSteps];
    uint8_t length_[kPatterns][kTracks];
    Event queue_[512]; int queued_ = 0;               // sorted by place
    int pattern_ = 0, nextPattern_ = -1, shown_ = 0, lastStep_ = -1, stepOffset_ = -1;
    bool playing_ = false, fill_ = false, song_ = false;
    struct Row { uint8_t pattern = 0, bars = 4; bool fill = true, on = false; uint32_t mute = 0; } rows_[kRows]; int rowCount_ = 0, row_ = 0, shownRow_ = -1; int64_t rowStart_ = 0;
    int64_t clock_ = 0, next_ = 0, start_ = 0;        // samples since play; the next step to plan; where the pattern began
    double clock0_ = 0, pos0_ = 0, stepLen_ = 0;      // sample clock0_ is at place pos0_ (a tempo change moves both)
    Auto autos_[kAutos]; int autoCount_ = 0; bool drawn_ = false; int64_t autoAt_ = -1; double songAt_ = 0;  // songAt_: the step of the song where play began
    Source sources_[kSources]; Clip clips_[kClips]; int clipCount_ = 0; Lane lanes_[kLanes]; float laneFade_ = 0;
    bool taps_ = false, logs_ = false; int off_ = 0, logged_ = 0;
    float tap_[kTaps][2][kBlock] = {}, dry_[2][kBlock] = {}, wet_[2][kBlock] = {}, laneBus_[2][kBlock] = {}, log_[kLog][6] = {};
    int nextScene_ = -1, sceneBars_ = 1, restWait_ = 0; uint32_t rests_ = 0, nextRests_ = 0, sceneRests_ = 0, toldRests_ = 0; bool toldFill_ = false;  // restWait_: 1 the next step, 2 the next bar
    int moved_ = 0; float move_[kMoves][3] = {};
    uint32_t fired_ = 0, age_ = 0, seed_ = 1;
};
}  // namespace sb
