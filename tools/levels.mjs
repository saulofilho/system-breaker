// Peak and RMS (first 100 ms) of one default hit per engine: node tools/levels.mjs
import { readFileSync } from "node:fs";
const u = (p) => new URL("../" + p, import.meta.url), m = new WebAssembly.Module(readFileSync(u("docs/wasm/breaker.wasm")));
for (const [e, g] of JSON.parse(readFileSync(u("docs/js/params.json"))).engines.entries()) {
  const x = new WebAssembly.Instance(m, {}).exports; x._initialize?.(); x.sb_init(48000);
  new Float32Array(x.memory.buffer, x.sb_sample_begin(0), 24000).set(Float32Array.from({ length: 24000 }, (_, i) => Math.sin(i * 0.05) * 0.8)); x.sb_sample_end(0, 24000, 48000);
  x.sb_engine(0, e); x.sb_trigger(0, 0.85, g.note); let pk = 0, s = 0;
  for (let b = 0; b < 200; b++) { x.sb_process(128); for (const v of new Float32Array(x.memory.buffer, x.sb_left(), 128)) { pk = Math.max(pk, Math.abs(v)); if (b < 38) s += v * v; } }
  console.log(g.label.padEnd(8), "peak", pk.toFixed(3), " rms", Math.sqrt(s / 38 / 128).toFixed(3));
}
