// The mixer's share of the CPU: node tools/mixload.mjs. 16 tracks with every effect on, on the demo's usual engines and on the heaviest one.
import { readFileSync } from "node:fs";
const u = (p) => new URL("../" + p, import.meta.url), m = new WebAssembly.Module(readFileSync(u("docs/wasm/breaker.wasm"))), { engines, strip, master } = JSON.parse(readFileSync(u("docs/js/params.json"))), budget = (128 / 48000) * 1000, share = 50;
let bad = 0;
for (const [name, eng] of [["mixed kit", (k) => k % 17], ["16 x HARMONIC", () => 9]]) for (const on of [false, true]) {
  const x = new WebAssembly.Instance(m, {}).exports; x._initialize?.(); x.sb_init(48000);
  for (let k = 0; k < 16; k++) { const e = eng(k); new Float32Array(x.memory.buffer, x.sb_sample_begin(k), 96000).fill(0.1); x.sb_sample_end(k, 96000, 48000); x.sb_engine(k, e); engines[e].params.forEach((p, i) => /decay/.test(p.id) && x.sb_param(k, i, p.max)); for (let s = 0; s < 32; s++) x.sb_step(0, k, s, 1, engines[e].note, 0, 0, 0, 0.8, 0, 100, 0, 1, 0); if (on) strip.forEach((p, i) => x.sb_strip(k, i, p.id === "midf" ? p.def : p.max * 0.6)); }
  if (on) { x.sb_master(4, 6); [10, 11, 12].forEach((i) => x.sb_master(i, 0.6)); x.sb_master(14, 0.3); }
  x.sb_play(); const t = []; for (let b = 0; b < 7500; b++) { const a = performance.now(); x.sb_process(128); t.push(performance.now() - a); } t.sort((a, b) => a - b); const pc = (y) => (y / budget) * 100, p99 = pc(t[7425]); if (p99 > share) bad = 1;
  console.log(name.padEnd(14), on ? "every effect" : "no effects  ", "mean", pc(t.reduce((a, b) => a + b) / t.length).toFixed(1) + "%", " p99", p99.toFixed(1) + "%");
}
process.exit(bad);
