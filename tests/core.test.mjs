import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import { script } from "./script.mjs";
const root = new URL("../", import.meta.url), mod = new WebAssembly.Module(readFileSync(new URL("docs/wasm/breaker.wasm", root)));
const { engines } = JSON.parse(readFileSync(new URL("docs/js/params.json", root))), N = 128;
function core(sr = 48000) {
  const x = new WebAssembly.Instance(mod, {}).exports; x._initialize?.(); x.sb_init(sr);
  const L = () => new Float32Array(x.memory.buffer, x.sb_left(), N), Rr = () => new Float32Array(x.memory.buffer, x.sb_right(), N);
  return { x, L, R: Rr, run(blocks, f) { for (let b = 0; b < blocks; b++) { x.sb_process(N); f?.(L(), Rr(), b); } } };
}
const load = (c, k, data, rate) => { new Float32Array(c.x.memory.buffer, c.x.sb_sample_begin(k), data.length).set(data); c.x.sb_sample_end(k, data.length, rate); };

test("the module needs nothing from outside", () => assert.deepEqual(WebAssembly.Module.imports(mod), []));

test("native and WASM renders are the same bits", () => {
  const nat = readFileSync(new URL("build/native.f32", root)), want = new Int32Array(nat.buffer.slice(nat.byteOffset, nat.byteOffset + nat.length));
  const c = core(); let at = 0, diff = 0, loud = 0, bad = 0;
  for (const line of script()) {
    const [op, ...s] = line.split(" "), a = s.map(Number);
    if (op === "play") c.x.sb_play(); else if (op === "stop") c.x.sb_stop();
    else if (op === "e") c.x.sb_engine(...a); else if (op === "p") c.x.sb_param(...a); else if (op === "h") c.x.sb_slice(...a); else if (op === "A") c.x.sb_auto(...a); else if (op === "P") c.x.sb_point(...a); else if (op === "N") c.x.sb_autos(...a); else if (op === "C") c.x.sb_clip(...a); else if (op === "K") c.x.sb_clips(...a); else if (op === "L") c.x.sb_lane(...a); else if (op === "T") c.x.sb_taps(...a); else if (op === "X") c.x.sb_scene(...a); else if (op === "R") c.x.sb_rests(...a); else if (op === "H") c.x.sb_note_on(...a); else if (op === "O") c.x.sb_note_off(...a); else if (op === "B") c.x.sb_bend(...a);
    else if (op === "S") { const at = c.x.sb_source_begin(...a), n = a[1] * (1 + a[2]); new Float32Array(c.x.memory.buffer, at, n).set(Float32Array.from({ length: n }, (_, i) => ((i * 7919) % 2000) / 1000 - 1)); c.x.sb_source_end(a[0], a[1], a[3]); } else if (op === "d") c.x.sb_slices(...a); else if (op === "m") c.x.sb_mix(...a);
    else if (op === "s") c.x.sb_step(...a); else if (op === "t") c.x.sb_tempo(...a); else if (op === "j") c.x.sb_song(...a); else if (op === "y") c.x.sb_song_row(...a); else if (op === "u") c.x.sb_song_play(...a); else if (op === "g") c.x.sb_trigger(...a);
    else if (op === "l") c.x.sb_lock(...a); else if (op === "n") c.x.sb_length(...a); else if (op === "r") c.x.sb_arp(...a); else if (op === "c") c.x.sb_pattern(...a); else if (op === "f") c.x.sb_fill(...a); else if (op === "q") c.x.sb_seed(...a); else if (op === "w") c.x.sb_lfo(...a); else if (op === "v") c.x.sb_env(...a); else if (op === "x") c.x.sb_trim(...a); else if (op === "k") c.x.sb_strip(...a); else if (op === "z") c.x.sb_master(...a);
    else if (op === "a") load(c, a[0], Float32Array.from({ length: a[1] }, (_, i) => ((i * 7919) % 2000) / 1000 - 1), a[2]);
    else c.run(a[0], (l, r) => { for (const ch of [l, r]) { const i = new Int32Array(ch.buffer, ch.byteOffset, N); for (let j = 0; j < N; j++) { if (i[j] !== want[at++]) diff++; loud = Math.max(loud, Math.abs(ch[j])); if (!Number.isFinite(ch[j])) bad++; } } });
  }
  assert.equal(at, want.length); assert.equal(bad, 0); assert.ok(loud > 0.2 && loud <= 1, "peak " + loud); assert.equal(diff, 0, diff + " samples differ");
});

for (const bpm of [60, 128, 133.7, 199.3]) test(`every step starts on its exact sample for 10 minutes at ${bpm} BPM`, () => {
  const c = core(); c.x.sb_tempo(bpm); c.x.sb_play();
  const len = (48000 * 60) / Math.fround(bpm) / 4; let n = 0, seen = 0;
  c.run(Math.ceil((48000 * 600) / N), (_l, _r, b) => { const now = c.x.sb_step_count() >>> 0; if (now === seen) return; assert.equal(now, seen + 1); assert.equal(b * N + c.x.sb_step_offset(), Math.floor(n * len + 0.5)); assert.equal(c.x.sb_step_now(), n); seen = now; n++; });
  assert.equal(n, Math.ceil((Math.ceil((48000 * 600) / N) * N - 0.5) / len));
});

test("a tempo change keeps the place inside the step", () => {
  const c = core(); c.x.sb_tempo(120); c.x.sb_play(); const hits = [];               // 6000 samples a step
  const go = (n, from) => c.run(n, (_l, _r, b) => { const o = c.x.sb_step_offset(); if (o >= 0) hits.push((from + b) * N + o); });
  go(70, 0); c.x.sb_tempo(60); go(200, 70);                                          // changed at 8960: 2960 into step 1
  assert.deepEqual(hits.slice(0, 2), [0, 6000]); assert.ok(Math.abs(hits[2] - (8960 + 3040 * 2)) <= 1, hits.join()); assert.equal(hits[3] - hits[2], 12000);
});

const silence = Float32Array.from({ length: 24000 }, (_, i) => Math.sin(i * 0.05) * 0.8);
for (const [e, eng] of engines.entries()) test(`${eng.label}: sounds, ends, never blows up at any knob`, () => {
  const c = core(); load(c, 0, silence, 48000); c.x.sb_engine(0, e); c.x.sb_trigger(0, 0.85, eng.note);
  let pk = 0; c.run(750, (l) => { for (const v of l) pk = Math.max(pk, Math.abs(v)); }); assert.ok(pk > 0.08 && pk < 0.6, "peak " + pk.toFixed(3));
  for (let i = 0; i < 2 ** eng.params.length; i++) {                                 // every corner of the knobs
    eng.params.forEach((p, j) => c.x.sb_param(0, j, i >> j & 1 ? p.max : p.min)); c.x.sb_trigger(0, 1, i & 1 ? 100 : 24);
    c.run(20, (l, r) => { for (let j = 0; j < N; j++) if (!(Math.abs(l[j]) <= 1 && Math.abs(r[j]) <= 1)) assert.fail(`corner ${i}: ${l[j]}`); });
  }
  eng.params.forEach((p, j) => c.x.sb_param(0, j, /^(decay|length|attack|crack)$/.test(p.id) ? p.min : p.def)); c.run(1500);
  assert.equal(c.x.sb_voices(), 0);
});

test("never more than 32 voices, 4 per analog track, and stealing makes no click", () => {
  const c = core(); for (let k = 0; k < 16; k++) { c.x.sb_engine(k, 5); c.x.sb_param(k, 7, 6); c.x.sb_param(k, 6, 0.05); c.x.sb_param(k, 3, 200); c.x.sb_param(k, 5, 0); c.x.sb_mix(k, 0.4, 0.5, 0, 0); }
  let mx = 0, last = 0, jump = 0;
  for (let i = 0; i < 200; i++) { c.x.sb_trigger(i % 16, 0.8, 40 + (i % 12)); c.run(4, (l) => { for (const v of l) { jump = Math.max(jump, Math.abs(v - last)); last = v; } }); mx = Math.max(mx, c.x.sb_voices()); }
  assert.equal(mx, 32); assert.ok(jump < 0.1, "jump " + jump);
  const d = core(); d.x.sb_engine(0, 5); d.x.sb_param(0, 7, 6); for (let i = 0; i < 9; i++) d.x.sb_trigger(0, 0.8, 50 + i); assert.equal(d.x.sb_voices(), 4);
});

test("mute, solo and pan", () => {
  const lvl = (set) => { const c = core(); set(c.x); c.run(20); c.x.sb_trigger(0, 1, 36); let l = 0, r = 0; c.run(60, (a, b) => { for (let i = 0; i < N; i++) { l = Math.max(l, Math.abs(a[i])); r = Math.max(r, Math.abs(b[i])); } }); return [l, r]; };
  const [l, r] = lvl(() => {}); assert.ok(l > 0.2 && Math.abs(l - r) < 1e-3);
  assert.ok(Math.max(...lvl((x) => x.sb_mix(0, 0.8, 0.5, 1, 0))) < 1e-6, "mute");
  assert.ok(Math.max(...lvl((x) => x.sb_mix(1, 0.8, 0.5, 0, 1))) < 1e-6, "another track is solo");
  assert.ok(lvl((x) => x.sb_mix(0, 0.8, 0.5, 1, 1))[0] < 1e-6, "mute wins over solo");
  const p = lvl((x) => x.sb_mix(0, 0.8, 0, 0, 0)); assert.ok(p[0] > 0.2 && p[1] < 1e-3, "left");
});

test("nonsense from outside is refused", () => {
  const { x, run } = core(); x.sb_engine(99, 0); x.sb_engine(0, 99); x.sb_param(-1, 0, 1); x.sb_param(0, 0, NaN); x.sb_step(0, 0, 999, 1, 60, 0, 0, 0, 1, 0, 100, 0, 1, 0); x.sb_step(64, 0, 0, 1, 60, 0, 0, 0, 1, 0, 100, 0, 1, 0); x.sb_lock(0, 0, 0, 99, 1); x.sb_pattern(64); x.sb_arp(0, 1, NaN, 1); x.sb_trigger(0, NaN, 60); x.sb_mix(20, 1, 1, 0, 0); x.sb_length(0, 0, 0); x.sb_length(0, 1, 9999); x.sb_length(0, 99, 4); x.sb_tempo(0); assert.equal(x.sb_sample_begin(16), 0);
  x.sb_play(); x.sb_step(0, 0, 0, 200, 250, 999, -4, 36, NaN, 1, 999, 7, 99, NaN); run(50, (l) => { for (const v of l) assert.ok(Number.isFinite(v)); });
});
