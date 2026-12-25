// Phase 0 question: can one AudioWorklet carry 16 tracks?
// Stand-in: 16 separate copies of the ACID ENGINEER core, each with its own effects.
// Usage: node tools/budget.mjs [path/to/acid-engineer.wasm]
import { readFileSync } from "node:fs";
const path = process.argv[2] ?? new URL("../../acid-engineer/docs/wasm/acid-engineer.wasm", import.meta.url);
const mod = await WebAssembly.compile(readFileSync(path));
const SR = 48000, N = 128, SECONDS = 20, budget = (N / SR) * 1000;
// Parameter numbers from acid-engineer/core/params.gen.h
const P = { voiceMode: 3, oscbEngine: 4, oscbLevel: 10, ins1: 72, ins1Mix: 75, sendLevel: 81 };
async function run(tracks, chord, engine = 0, fx = false) {
  const cores = [];
  for (let t = 0; t < tracks; t++) {
    const { exports: e } = await WebAssembly.instantiate(mod, {});
    e._initialize?.();
    e.ae_init(SR);
    for (let s = 0; s < 16; s++) e.ae_set_step(s, 36 + ((t * 5 + s * 7) % 24), 1, s % 4 === 0 ? 1 : 0, 0);
    if (chord) { e.ae_set_param(P.voiceMode, 1); e.ae_set_param(P.oscbEngine, engine); e.ae_set_param(P.oscbLevel, 0.6); }
    if (fx) { e.ae_set_param(P.ins1, 2); e.ae_set_param(P.ins1Mix, 0.5); e.ae_set_param(P.sendLevel, 0.4); }
    e.ae_play();
    for (let v = 0; v < chord; v++) e.ae_note_on(60 + v * 4);
    cores.push(e);
  }
  const times = [];
  let voices = 0;
  for (let b = 0; b < (SR * SECONDS) / N; b++) {
    const a = performance.now();
    for (const e of cores) e.ae_process(N);
    times.push(performance.now() - a);
    if (b === 2000) voices = cores.reduce((x, e) => x + e.ae_voices(), 0);
  }
  times.sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b) / times.length, p99 = times[Math.floor(times.length * 0.99)];
  const pc = (x) => ((x / budget) * 100).toFixed(1).padStart(5) + "%";
  console.log(`${["wavetable","harmonic","granular","modal"][engine].padEnd(9)} fx ${fx ? "on " : "off"} ${String(tracks).padStart(2)} tracks  ${String(voices).padStart(3)} voices  mean ${pc(mean)}  p99 ${pc(p99)}`);
}
console.log(`share of one ${budget.toFixed(2)} ms audio block`);
await run(1, 0); await run(16, 0); await run(16, 0, 0, true);
for (const engine of [0, 1, 2, 3]) await run(16, 3, engine, true);
