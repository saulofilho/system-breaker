import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import { Audio } from "../docs/js/audio.js"; import { demo, factory } from "../docs/js/demo.js";
const u = (p) => new URL("../" + p, import.meta.url), { engines, mod, ...fx } = JSON.parse(readFileSync(u("docs/js/params.json")));
test("the demo: every track sounds and the mix holds -1 dBFS without leaning on the limiter", () => {
  const x = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(u("docs/wasm/breaker.wasm"))), {}).exports, P = demo(engines, mod, fx), S = factory(); x._initialize?.(); x.sb_init(48000); x.sb_tempo(P.bpm);
  P.tracks.forEach((t, k) => { const e = engines.findIndex((g) => g.id === t.engine), s = S.get(t.sample); x.sb_engine(k, e);  x.sb_mix(k, t.level, t.pan, 0, 0); if (s) { new Float32Array(x.memory.buffer, x.sb_sample_begin(k), s.data.length).set(s.data); x.sb_sample_end(k, s.data.length, s.rate); } });
  const a = new Audio(engines, null, mod, fx), run = (l) => l.forEach(([f, ...z]) => x["sb_" + f](...z)); run(a.patCmds(P, 0)); P.tracks.forEach((t, k) => run([...a.trackCmds(t, k), a.arpCmd(t, k)]));
  run(a.masterCmds(P)); P.tracks.forEach((t, k) => run(a.stripCmds(t, k)));
  x.sb_play(); const pk = Array(16).fill(0); let top = 0, sum = 0, n = 0;
  for (let b = 0; b < 3000; b++) { x.sb_process(128); for (const v of new Float32Array(x.memory.buffer, x.sb_left(), 128)) { top = Math.max(top, Math.abs(v)); sum += v * v; n++; } for (let k = 0; k < 16; k++) pk[k] = Math.max(pk[k], x.sb_peak(k)); }
  const down = x.sb_down(1); console.log("limiter", (20 * Math.log10(down)).toFixed(1), "dB, mix peak", top.toFixed(3), "rms dB", (10 * Math.log10(sum / n)).toFixed(1), "| tracks", P.tracks.map((t, k) => t.short + " " + pk[k].toFixed(2)).join(", "));
  assert.ok(pk.every((p) => p > 0.03)); assert.ok(top <= 0.8912510 && top > 0.5, "peak " + top); assert.ok(down > 0.7, "the limiter takes 3 dB at most: " + down);
});
