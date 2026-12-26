// Plays a command script with the native core and writes raw 32-bit floats (left, right, per block).
#include "studio.h"
#include <cstdio>
#include <cstring>
static sb::Studio g;
int main(int argc, char** argv) {
    if (argc < 3) return 2;
    FILE* in = std::fopen(argv[1], "r"); FILE* out = std::fopen(argv[2], "wb");
    if (!in || !out) return 2;
    g.init(48000.f);
    char op[16]; double a[14]; float l[sb::kBlock], r[sb::kBlock];
    auto get = [&](int n) { for (int i = 0; i < n; ++i) if (std::fscanf(in, "%lf", &a[i]) != 1) return false; return true; };
    while (std::fscanf(in, "%15s", op) == 1) {
        if (!std::strcmp(op, "play")) g.play();
        else if (!std::strcmp(op, "stop")) g.stop();
        else if (op[0] == 'e' && get(2)) g.setEngine(int(a[0]), int(a[1]));
        else if (op[0] == 'p' && get(3)) g.setParam(int(a[0]), int(a[1]), float(a[2]));
        else if (op[0] == 'm' && get(5)) g.setMix(int(a[0]), float(a[1]), float(a[2]), a[3] != 0, a[4] != 0);
        else if (op[0] == 's' && get(14)) {
            sb::Step x; x.count = uint8_t(a[3]); for (int i = 0; i < 4; ++i) x.note[i] = uint8_t(a[4 + i]);
            x.vel = float(a[8]); x.tie = a[9] != 0; x.chance = uint8_t(a[10]); x.cond = uint8_t(a[11]); x.ratchet = uint8_t(a[12]); x.micro = float(a[13]);
            g.setStep(int(a[0]), int(a[1]), int(a[2]), x);
        }
        else if (op[0] == 'l' && get(5)) g.addLock(int(a[0]), int(a[1]), int(a[2]), int(a[3]), float(a[4]));
        else if (op[0] == 'n' && get(3)) g.setLength(int(a[0]), int(a[1]), int(a[2]));
        else if (op[0] == 'r' && get(4)) g.setArp(int(a[0]), int(a[1]), float(a[2]), int(a[3]));
        else if (op[0] == 'w' && get(8)) g.setLfo(int(a[0]), int(a[1]), int(a[2]), a[3] != 0, float(a[4]), a[5] != 0, int(a[6]), float(a[7]));
        else if (op[0] == 'v' && get(6)) g.setEnv(int(a[0]), int(a[1]), float(a[2]), float(a[3]), int(a[4]), float(a[5]));
        else if (op[0] == 'x' && get(2)) g.setTrim(int(a[0]), float(a[1]));
        else if (op[0] == 'k' && get(3)) g.setStrip(int(a[0]), int(a[1]), float(a[2]));
        else if (op[0] == 'z' && get(2)) g.setMaster(int(a[0]), float(a[1]));
        else if (op[0] == 'c' && get(1)) g.setPattern(int(a[0]));
        else if (op[0] == 'j' && get(1)) g.setSong(int(a[0]));
        else if (op[0] == 'y' && get(3)) g.setSongRow(int(a[0]), int(a[1]), int(a[2]));
        else if (op[0] == 'u' && get(1)) g.playSong(int(a[0]));
        else if (op[0] == 'f' && get(1)) g.setFill(a[0] != 0);
        else if (op[0] == 'q' && get(1)) g.setSeed(uint32_t(a[0]));
        else if (op[0] == 't' && get(1)) g.setTempo(float(a[0]));
        else if (op[0] == 'g' && get(3)) g.trigger(int(a[0]), float(a[1]), float(a[2]));
        else if (op[0] == 'a' && get(3)) { float* d = g.sampleBegin(int(a[0])); for (int i = 0; i < int(a[1]); ++i) d[i] = float(double((i * 7919) % 2000) / 1000.0 - 1.0); g.sampleEnd(int(a[0]), int(a[1]), float(a[2])); }
        else if (op[0] == 'h' && get(3)) g.setSlice(int(a[0]), int(a[1]), int(a[2]));
        else if (op[0] == 'd' && get(2)) g.setSlices(int(a[0]), int(a[1]));
        else if (op[0] == 'A' && get(4)) g.setAuto(int(a[0]), int(a[1]), int(a[2]), int(a[3]));
        else if (op[0] == 'P' && get(3)) g.addPoint(int(a[0]), float(a[1]), float(a[2]));
        else if (op[0] == 'N' && get(1)) g.setAutos(int(a[0]));
        else if (op[0] == 'S' && get(4)) { const int n = int(a[1]), two = int(a[2]); float* d = g.sourceBegin(int(a[0]), n, two != 0); for (int i = 0; i < n * (1 + two); ++i) d[i] = float(double((i * 7919) % 2000) / 1000.0 - 1.0); g.sourceEnd(int(a[0]), n, float(a[3])); }
        else if (op[0] == 'C' && get(9)) g.setClip(int(a[0]), int(a[1]), int(a[2]), a[3], int(a[4]), int(a[5]), float(a[6]), float(a[7]), float(a[8]));
        else if (op[0] == 'K' && get(1)) g.setClips(int(a[0]));
        else if (op[0] == 'L' && get(7)) g.setLane(int(a[0]), float(a[1]), float(a[2]), a[3] != 0, a[4] != 0, float(a[5]), float(a[6]));
        else if (op[0] == 'T' && get(1)) g.setTaps(a[0] != 0);
        else if (op[0] == 'X' && get(3)) g.setScene(int(a[0]), uint32_t(a[1]), int(a[2]));
        else if (op[0] == 'R' && get(2)) g.setRests(uint32_t(a[0]), a[1] != 0);
        else if (op[0] == 'H' && get(3)) g.noteOn(int(a[0]), float(a[1]), float(a[2]));
        else if (op[0] == 'O' && get(2)) g.noteOff(int(a[0]), float(a[1]));
        else if (op[0] == 'B' && get(2)) g.setBend(int(a[0]), float(a[1]));
        else if (op[0] == 'b' && get(1)) for (int b = 0; b < int(a[0]); ++b) { g.process(l, r, sb::kBlock); std::fwrite(l, 4, sb::kBlock, out); std::fwrite(r, 4, sb::kBlock, out); }
        else return 3;
    }
    std::fclose(out); return 0;
}
