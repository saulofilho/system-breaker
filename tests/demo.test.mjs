import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import { Audio } from "../docs/js/audio.js"; import { demo, factory } from "../docs/js/demo.js";
const u = (p) => new URL("../" + p, import.meta.url), { engines } = JSON.parse(readFileSync(u("docs/js/params.json")));
test("the demo: every track sounds and the mix stays under the safety curve", () => {
  const x = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(u("docs/wasm/breaker.wasm"))), {}).exports, P = demo(engines), S = factory(); x._initialize?.(); x.sb_init(48000); x.sb_tempo(P.bpm);
  P.tracks.forEach((t, k) => { const e = engines.findIndex((g) => g.id === t.engine), s = S.get(t.sample); x.sb_engine(k, e); engines[e].params.forEach((p, i) => x.sb_param(k, i, t.p[p.id])); x.sb_mix(k, t.level, t.pan, 0, 0); if (s) { new Float32Array(x.memory.buffer, x.sb_sample_begin(k), s.data.length).set(s.data); x.sb_sample_end(k, s.data.length, s.rate); } });
  const a = new Audio(engines, null), run = (l) => l.forEach(([f, ...z]) => x["sb_" + f](...z)); run(a.patCmds(P, 0)); P.tracks.forEach((t, k) => run([a.arpCmd(t, k)]));
  x.sb_play(); const pk = Array(16).fill(0); let top = 0, sum = 0, n = 0;
  for (let b = 0; b < 3000; b++) { x.sb_process(128); for (const v of new Float32Array(x.memory.buffer, x.sb_left(), 128)) { top = Math.max(top, Math.abs(v)); sum += v * v; n++; } for (let k = 0; k < 16; k++) pk[k] = Math.max(pk[k], x.sb_peak(k)); }
  console.log("mix peak", top.toFixed(3), "rms dB", (10 * Math.log10(sum / n)).toFixed(1), "| tracks", P.tracks.map((t, k) => t.short + " " + pk[k].toFixed(2)).join(", "));
  assert.ok(pk.every((p) => p > 0.03)); assert.ok(top < 0.8 && top > 0.4, "peak " + top);
});
