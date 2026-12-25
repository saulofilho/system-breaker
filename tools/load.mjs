// How much of an audio block does the real core use? node tools/load.mjs
import { readFileSync } from "node:fs";
const share = 40, over = [];   // the budget: p99 of 16 tracks on the same engine, in % of the audio time
const u = (p) => new URL("../" + p, import.meta.url), m = new WebAssembly.Module(readFileSync(u("docs/wasm/breaker.wasm")));
const { engines } = JSON.parse(readFileSync(u("docs/js/params.json"))), budget = (128 / 48000) * 1000;
function run(name, engineOf, long) {
  const x = new WebAssembly.Instance(m, {}).exports; x._initialize?.(); x.sb_init(48000);
  for (let k = 0; k < 16; k++) { const e = engineOf(k); new Float32Array(x.memory.buffer, x.sb_sample_begin(k), 240000).fill(0.1); x.sb_sample_end(k, 240000, 44100); x.sb_engine(k, e); for (const i of [0, 1]) { x.sb_lfo(k, i, i, 0, 3 + i, 0, i, 0.2); x.sb_env(k, i, 0.01, 1, 2 + i, 0.2); } if (long) engines[e].params.forEach((p, i) => /decay|length|body/.test(p.id) && x.sb_param(k, i, p.max)); for (let s = 0; s < 32; s++) x.sb_step(0, k, s, 1, engines[e].note + (s % 7), 0, 0, 0, 0.8, 0, 100, 0, 1, 0); }
  x.sb_play(); const t = []; let v = 0;
  for (let b = 0; b < 7500; b++) { const a = performance.now(); x.sb_process(128); t.push(performance.now() - a); v = Math.max(v, x.sb_voices()); }
  t.sort((a, b) => a - b); const pc = (y) => ((y / budget) * 100).toFixed(1).padStart(5) + "%";
  if ((t[Math.floor(t.length * 0.99)] / budget) * 100 > share) over.push(name);
  console.log(name.padEnd(34), String(v).padStart(2), "voices  mean", pc(t.reduce((a, b) => a + b) / t.length), " p99", pc(t[Math.floor(t.length * 0.99)]));
}
for (const [e, g] of engines.entries()) run("16 x " + g.label + ", every step, longest", () => e, true);
run("mixed kit, every step, longest", (k) => k % engines.length, true);
if (over.length) { console.log("over the budget:", over.join("; ")); process.exit(1); }
