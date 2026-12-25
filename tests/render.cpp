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
    char op[16]; double a[5]; float l[sb::kBlock], r[sb::kBlock];
    auto get = [&](int n) { for (int i = 0; i < n; ++i) if (std::fscanf(in, "%lf", &a[i]) != 1) return false; return true; };
    while (std::fscanf(in, "%15s", op) == 1) {
        if (!std::strcmp(op, "play")) g.play();
        else if (!std::strcmp(op, "stop")) g.stop();
        else if (op[0] == 'e' && get(2)) g.setEngine(int(a[0]), int(a[1]));
        else if (op[0] == 'p' && get(3)) g.setParam(int(a[0]), int(a[1]), float(a[2]));
        else if (op[0] == 'm' && get(5)) g.setMix(int(a[0]), float(a[1]), float(a[2]), a[3] != 0, a[4] != 0);
        else if (op[0] == 's' && get(5)) g.setStep(int(a[0]), int(a[1]), a[2] != 0, float(a[3]), float(a[4]));
        else if (op[0] == 't' && get(1)) g.setTempo(float(a[0]));
        else if (op[0] == 'g' && get(3)) g.trigger(int(a[0]), float(a[1]), float(a[2]));
        else if (op[0] == 'a' && get(3)) { float* d = g.sampleBegin(int(a[0])); for (int i = 0; i < int(a[1]); ++i) d[i] = float(double((i * 7919) % 2000) / 1000.0 - 1.0); g.sampleEnd(int(a[0]), int(a[1]), float(a[2])); }
        else if (op[0] == 'b' && get(1)) for (int b = 0; b < int(a[0]); ++b) { g.process(l, r, sb::kBlock); std::fwrite(l, 4, sb::kBlock, out); std::fwrite(r, 4, sb::kBlock, out); }
        else return 3;
    }
    std::fclose(out); return 0;
}
