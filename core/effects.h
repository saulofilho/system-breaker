// The mixer's effects: a strip on every track, one delay, one reverb, and the master chain. Fixed memory, no libm.
#pragma once
#include "filters.h"
#include "params.gen.h"
namespace sb {
struct Band {  // one EQ band on a state-variable filter (after Andrew Simper's shelves and bell)
    float a1 = 1, a2 = 0, a3 = 0, m0 = 1, m1 = 0, m2 = 0, s1 = 0, s2 = 0;
    void set(int kind, float fc, float q, float db, float sr);  // 0 low shelf, 1 bell, 2 high shelf
    float tick(float x) { const float v3 = x - s2, b = a1 * s1 + a2 * v3, l = s2 + a2 * s1 + a3 * v3; s1 = 2.f * b - s1; s2 = 2.f * l - s2; return m0 * x + m1 * b + m2 * l; }
};

struct Strip {  // drive, 3-band EQ, chorus. At zero each one is skipped, so an untouched track passes bit by bit.
    static constexpr int kLine = 4096;
    float to[strip::count] = {}, now[strip::count] = {};
    bool moving = false;
    void init(float sr);
    void settle();                                    // jump to the wanted values, when nothing sounds
    void clear();
    bool busy() const { return drives() || equal() || wide(); }
    void run(const float* in, float* l, float* r, int n, const float*& outL, const float*& outR);
private:
    bool drives() const { return now[strip::drive] > 0.f || to[strip::drive] > 0.f; }
    bool equal() const { return now[strip::low] != 0.f || now[strip::mid] != 0.f || now[strip::high] != 0.f || to[strip::low] != 0.f || to[strip::mid] != 0.f || to[strip::high] != 0.f; }
    bool wide() const { return now[strip::chorus] > 0.f || to[strip::chorus] > 0.f; }
    void bands();
    float sr_ = 48000.f, last_ = 0, ph_ = 0, line_[kLine] = {};
    int at_ = 0;
    Band low_, mid_, high_;
};

struct Echo {  // ping-pong delay in time with the music. A tempo change bends it, as on tape.
    static constexpr int kLine = 1 << 17;
    void init(float sr);
    void set(float samples, float again, float tone, float level);
    void run(const float* in, float* l, float* r, int n, bool fed);
private:
    void clear();
    float sr_ = 48000.f, want_ = 1, len_ = 0, again_ = 0, level_ = 0, wantAgain_ = 0, wantLevel_ = 0, tone_ = 1, cut_ = 0, lp_[2] = {}, hp_[2] = {};
    int at_ = 0, still_ = 0; bool awake_ = false;
};

struct Room {  // reverb: 4 allpasses a side into 8 delay lines that feed each other (a feedback delay network)
    static constexpr int kLines = 8, kLine = 1 << 14, kPre = 1 << 15, kPass = 2048;
    void init(float sr);
    void set(float decay, float pre, float tone, float level);
    void run(const float* inL, const float* inR, float* l, float* r, int n, bool fed);
private:
    void clear();
    float sr_ = 48000.f, g_[kLines] = {}, tone_ = 1, cut_ = 0, level_ = 0, wantLevel_ = 0, norm_ = 0, lp_[kLines] = {}, hp_[2] = {}, ph_ = 0, decay_ = 1;
    int len_[kLines] = {}, pass_[2][4] = {}, pre_ = 1, at_ = 0, still_ = 0; bool awake_ = false;
};

struct Master {  // compressor, tape, gain, limiter
    static constexpr int kAhead = 96, kLine = 1024;
    static constexpr float kCeiling = .8912509f;       // -1 dBFS
    void init(float sr);
    void set(float glue, float tape, float wobble, float gain);
    void setSweep(float x, float res) { sweepTo_ = x; edge_ = res; }  // -1 closes a low-pass, 1 a high-pass, 0 is out of the way
    void run(float* l, float* r, int n);
    float takeGlue() { const float x = lowGlue_; lowGlue_ = 1; return x; }
    float takeLimit() { const float x = lowLimit_; lowLimit_ = 1; return x; }
private:
    float sr_ = 48000.f, to_[4] = {}, now_[4] = {}, power_ = 0, downDb_ = 0, up_ = 0, fall_ = 0, move_ = 0, free_ = 0;
    float lowGlue_ = 1, lowLimit_ = 1;
    float tape_[2][kLine] = {}, loss_[2] = {}, last_[2] = {}, wow_ = 0, flutter_ = 0; int tapeAt_ = 0;
    Band bump_[2]; Svf sweep_[2]; float sweepTo_ = 0, edge_ = .25f, sweepNow_ = 0, sweepWet_ = 0; int sweepTick_ = 0;
    void filter(float* l, float* r, int n);
    float line_[2][kAhead] = {}, need_[kAhead] = {}, box_[kAhead] = {}, held_ = 1; double sum_ = 0; int at_ = 0;
    int head_ = 0, size_ = 0; int64_t clock_ = 0; int64_t when_[kAhead] = {};
};
}  // namespace sb
