// The engines of phase 3 and the modulation: in tune, clean at the top, and moved by the LFOs and envelopes as written.
import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
const u = (p) => new URL("../" + p, import.meta.url), mod = new WebAssembly.Module(readFileSync(u("docs/wasm/breaker.wasm"))), { engines } = JSON.parse(readFileSync(u("docs/js/params.json"))), N = 128, SR = 48000;
const E = (id) => engines.findIndex((e) => e.id === id), I = (e, id) => engines[e].params.findIndex((p) => p.id === id);
function play(id, set = {}, note = 57, seconds = 1, more = () => {}) {
  const x = new WebAssembly.Instance(mod, {}).exports, e = E(id); x._initialize?.(); x.sb_init(SR); x.sb_engine(0, e);
  const tone = Float32Array.from({ length: SR }, (_, i) => Math.sin((2 * Math.PI * 261.625565 * i) / SR) * 0.7); new Float32Array(x.memory.buffer, x.sb_sample_begin(0), SR).set(tone); x.sb_sample_end(0, SR, SR);
  for (const k in set) x.sb_param(0, I(e, k), set[k]); more(x, e); x.sb_trigger(0, 0.8, note); const o = new Float32Array(Math.ceil((seconds * SR) / N) * N); for (let b = 0; b < o.length; b += N) { x.sb_process(N); o.set(new Float32Array(x.memory.buffer, x.sb_left(), N), b); } return o;
}
const power = (d, f, from = 0.1, len = 0.5) => { let a = 0, b = 0; const s = Math.floor(from * SR), n = Math.floor(len * SR); for (let i = 0; i < n; i++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n), p = (2 * Math.PI * f * i) / SR; a += d[s + i] * w * Math.cos(p); b += d[s + i] * w * Math.sin(p); } return Math.hypot(a, b) / n; };
const rms = (d, from, to) => { let s = 0; const a = Math.floor(from * SR), b = Math.floor(to * SR); for (let i = a; i < b; i++) s += d[i] * d[i]; return Math.sqrt(s / (b - a)); };
/** The strongest frequency near f, in cents from f. */
function cents(d, f) { let best = 0, at = 0; for (let c = -60; c <= 60; c += 2) { const p = power(d, f * 2 ** (c / 1200)); if (p > best) { best = p; at = c; } } return at; }

const PITCHED = { fm: { decay: 4 }, wave: { detune: 0, decay: 4 }, harm: { decay: 4 }, modal: { decay: 4 }, super: { detune: 0, decay: 4 }, keys: { decay: 4 }, strings: { depth: 0, decay: 4, low: 0 }, chip: { decay: 4, vib: 0 }, grain: { decay: 8, spray: 0, scan: 0, size: 0.6, rate: 2 } };
for (const id in PITCHED) test(`${id} is in tune over four octaves`, () => { for (const n of [45, 57, 69, 81, 93]) { const f = 440 * 2 ** ((n - 69) / 12), c = cents(play(id, PITCHED[id], n), f); assert.ok(Math.abs(c) <= (id === "grain" ? 12 : 4), `note ${n}: ${c} cents`); } });

for (const id of ["fm", "wave", "harm", "super", "strings", "keys"]) test(`${id} keeps false tones low at the top of the keyboard`, () => {
  const n = 96, f = 440 * 2 ** ((n - 69) / 12), set = { ...PITCHED[id], ...(id === "wave" ? { table: 0, pos: 0.66, sweep: 0, cutoff: 18000 } : id === "super" ? { cutoff: 18000, mix: 0, sub: 0 } : id === "strings" ? { tone: 16000, high: 0 } : id === "fm" ? { index: 0.6, ratio: 2, ratiob: 1, algo: 1 } : {}) }, d = play(id, set, n);
  const main = power(d, f); let worst = 0, where = 0; for (let g = 300; g < 15000; g += 50) { const r = g / f; if (Math.abs(r - Math.round(r * 2) / 2) * f < 40) continue; const p = power(d, g); if (p > worst) { worst = p; where = g; } }
  assert.ok(20 * Math.log10(worst / main) < -30, `${(20 * Math.log10(worst / main)).toFixed(1)} dB at ${where} Hz`);
});

test("an LFO on pitch bends as far as written, both ways", () => {                    // square, 1 Hz, amount .5 = 6 semitones
  const d = play("chip", { wave: 3, decay: 10, vib: 0 }, 69, 1, (x) => x.sb_lfo(0, 0, 4, 0, 1, 1, 8, 0.5)), near = (f, s) => power(d, f, s, 0.35);
  assert.ok(near(440 * 2 ** 0.5, 0.05) > 20 * near(440 * 2 ** -0.5, 0.05)); assert.ok(near(440 * 2 ** -0.5, 0.55) > 20 * near(440 * 2 ** 0.5, 0.55));
});
test("an LFO on volume closes it all the way at 100 %", () => { const d = play("harm", { decay: 10, attack: 0.001 }, 57, 1, (x) => x.sb_lfo(0, 0, 4, 0, 1, 1, 9, 1)); assert.ok(rms(d, 0.1, 0.45) > 0.03); assert.ok(rms(d, 0.55, 0.95) < 1e-4); });
test("a synced LFO follows the tempo from the start of play", () => {
  const x = new WebAssembly.Instance(mod, {}).exports; x._initialize?.(); x.sb_init(SR); x.sb_tempo(120); const e = E("harm"); x.sb_engine(0, e); x.sb_param(0, I(e, "decay"), 10); x.sb_lfo(0, 0, 4, 1, 4, 0, 9, 1); x.sb_step(0, 0, 0, 1, 57, 0, 0, 0, 0.8, 0, 100, 0, 1, 0); x.sb_play();
  const o = new Float32Array(SR * 2); for (let b = 0; b + N <= o.length; b += N) { x.sb_process(N); o.set(new Float32Array(x.memory.buffer, x.sb_left(), N), b); } for (const q of [0, 1, 2, 3]) { assert.ok(rms(o, q * 0.5 + 0.02, q * 0.5 + 0.23) > 0.01, "open in beat " + q); assert.ok(rms(o, q * 0.5 + 0.27, q * 0.5 + 0.48) < 1e-4, "closed in beat " + q); }
});
test("an envelope moves a knob and then lets it back", () => {                          // opens the filter of the supersaw for 100 ms
  const hi = (d, a, b) => { let s = 0; for (let i = Math.floor(a * SR); i < b * SR; i++) s += (d[i] - d[i - 1]) ** 2; return Math.sqrt(s / ((b - a) * SR)); }, set = { cutoff: 200, env: 0, decay: 10, mix: 0, detune: 0, sub: 0, attack: 0.001 };
  const a = play("super", set), b = play("super", set, 57, 1, (x, e) => x.sb_env(0, 0, 0.001, 0.1, I(e, "cutoff"), 1)); assert.ok(hi(b, 0.005, 0.03) > 4 * hi(a, 0.005, 0.03)); assert.ok(Math.abs(hi(b, 0.6, 0.9) / hi(a, 0.6, 0.9) - 1) < 0.02);
});
test("trim changes only the level", () => { const a = play("keys"), b = play("keys", {}, 57, 1, (x) => x.sb_trim(0, 0.5)); for (let i = 0; i < a.length; i += 97) assert.ok(Math.abs(a[i] * 0.5 - b[i]) < 1e-5); });
test("full modulation on every knob of every engine stays in range", () => {
  for (const [e, g] of engines.entries()) for (let i = 0; i <= 9; i++) { if (i < 8 && i >= g.params.length) continue; const d = play(g.id, {}, 60, 0.4, (x) => { x.sb_lfo(0, 0, 5, 0, 12, 0, i, 1); x.sb_lfo(0, 1, 0, 0, 7, 1, i, -1); x.sb_env(0, 0, 0.01, 0.2, i, 1); }); for (const v of d) if (!(Math.abs(v) <= 1)) assert.fail(`${g.id} target ${i}: ${v}`); }
});
