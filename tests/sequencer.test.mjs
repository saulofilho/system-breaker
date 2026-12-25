// Every step feature, heard: a 400-sample tone of constant 1 makes each hit a burst whose start is its time and whose length is its note.
import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
const mod = new WebAssembly.Module(readFileSync(new URL("../docs/wasm/breaker.wasm", import.meta.url))), N = 128, LEN = 6000;   // 120 BPM at 48 kHz: 6000 samples a step
function rig(track = 0) {
  const x = new WebAssembly.Instance(mod, {}).exports; x._initialize?.(); x.sb_init(48000); x.sb_tempo(120); x.sb_engine(track, 6);
  new Float32Array(x.memory.buffer, x.sb_sample_begin(track), 400).fill(1); x.sb_sample_end(track, 400, 48000); x.sb_param(track, 5, 4); let clock = 0, burst = null, late = x.sb_latency();   // the limiter looks ahead, so everything leaves this much later
  const step = (s, o = {}) => { const n = o.n ?? [60]; x.sb_step(o.pat ?? 0, o.k ?? track, s, n.length, n[0], n[1] ?? 0, n[2] ?? 0, n[3] ?? 0, o.v ?? 0.8, o.tie ?? 0, o.chance ?? 100, o.cond ?? 0, o.ratchet ?? 1, o.micro ?? 0); };
  const run = (samples) => { const o = []; if (late) { x.sb_process(late); late = 0; } for (let end = clock + samples; clock < end; clock += N) { x.sb_process(N); const l = new Float32Array(x.memory.buffer, x.sb_left(), N); for (let i = 0; i < N; i++) { if (l[i] !== 0) { if (burst === null) burst = { t: clock + i - 1, n: 0 }; burst.n++; } else if (burst) { o.push([burst.t, Math.round(60 - 12 * Math.log2((burst.n + 1) / 400))]); burst = null; } } } return o; };
  return { x, step, run, times: (s) => run(s).map((h) => h[0]) };
}
const at = (...steps) => steps.map((s) => Math.floor(s * LEN + 0.5));

test("a hit is found where it was written, with its note", () => { const r = rig(); r.step(0); r.step(3, { n: [72] }); r.step(5, { n: [55] }); r.x.sb_play(); assert.deepEqual(r.run(LEN * 8), [[0, 60], [3 * LEN, 72], [5 * LEN, 55]]); });
test("ratchets split the step evenly", () => { for (let n = 2; n <= 8; n++) { const r = rig(); r.step(1, { ratchet: n }); r.x.sb_play(); assert.deepEqual(r.times(LEN * 4), at(...Array.from({ length: n }, (_, j) => 1 + j / n))); } });
test("microtiming moves a hit both ways, and never before the start", () => {
  const r = rig(); r.step(0, { micro: -0.3 }); r.step(2, { micro: -0.5 }); r.step(4, { micro: 0.25 }); r.step(6, { micro: 0.5 }); r.step(8, { micro: 0.125, ratchet: 2 }); r.x.sb_length(0, 0, 16); r.x.sb_play();
  assert.deepEqual(r.times(LEN * 17), at(0, 1.5, 4.25, 6.5, 8.125, 8.625, 15.7));
});
test("a:b plays pass a of every b", () => { for (const [a, b] of [[1, 2], [2, 2], [3, 4], [8, 8]]) { const r = rig(); r.x.sb_length(0, 0, 4); r.step(1, { cond: b * 8 + a }); r.x.sb_play(); assert.deepEqual(r.times(LEN * 4 * b * 2), at((a - 1) * 4 + 1, (a - 1 + b) * 4 + 1)); } });
test("fill and not fill", () => { const r = rig(); r.x.sb_length(0, 0, 4); r.step(0, { cond: 1 }); r.step(2, { cond: 2 }); r.x.sb_play(); assert.deepEqual(r.times(LEN * 3.2), at(2)); r.x.sb_fill(1); assert.deepEqual(r.times(LEN * 4), at(4)); });
test("chance: the right share, the same with the same seed", () => {
  const go = (seed, chance) => { const r = rig(); r.x.sb_seed(seed); for (let s = 0; s < 32; s++) r.step(s, { chance }); r.x.sb_play(); return r.times(LEN * 1000); };
  const a = go(7, 30); assert.ok(Math.abs(a.length - 300) < 45, a.length + " of 1000"); assert.deepEqual(go(7, 30), a); assert.notDeepEqual(go(8, 30), a); assert.equal(go(7, 0).length, 0); assert.equal(go(7, 100).length, 1000);
});
test("tracks of different lengths run against each other", () => { for (const len of [1, 3, 5, 100, 128]) { const r = rig(); r.x.sb_length(0, 0, len); r.step(len - 1); r.x.sb_play(); const want = []; for (let s = len - 1; s < 300; s += len) want.push(s); assert.deepEqual(r.times(LEN * 300), at(...want), "length " + len); } });
test("a new pattern waits for the bar and begins at its first step", () => {
  const r = rig(); r.x.sb_length(0, 0, 5); r.step(0); r.step(0, { pat: 9, n: [72] }); r.step(3, { pat: 9, n: [67], micro: -0.25 }); r.x.sb_length(9, 0, 7); r.x.sb_play();
  const a = r.run(LEN * 11); r.x.sb_pattern(9); const all = [...a, ...r.run(LEN * 14)]; assert.deepEqual(all, [[0, 60], [5 * LEN, 60], [10 * LEN, 60], [15 * LEN, 60], [16 * LEN, 72], [18.75 * LEN, 67], [23 * LEN, 72]]); assert.equal(r.x.sb_pattern_now(), 9);
});
test("a pattern chosen while stopped plays at once", () => { const r = rig(); r.step(1, { pat: 3 }); r.x.sb_pattern(3); r.x.sb_play(); assert.deepEqual(r.times(LEN * 4), at(1)); });
test("a tempo change keeps ratchets and moved steps in place", () => {
  const r = rig(); r.step(1, { ratchet: 4 }); r.step(3, { micro: 0.5 }); r.x.sb_play(); const a = r.times(69 * N); r.x.sb_tempo(60);        // the core is ahead of the speakers by the latency
  const c = 69 * N + r.x.sb_latency(), want = (p) => Math.floor(c + (p - c / LEN) * LEN * 2 + 0.5); assert.deepEqual([...a, ...r.times(LEN * 8)], [...at(1, 1.25), want(1.5), want(1.75), want(3.5)]);
});
test("a lock changes one step and no other", () => { const r = rig(); for (const s of [0, 2, 4]) r.step(s); r.x.sb_lock(0, 0, 2, 2, 12); r.x.sb_play(); assert.deepEqual(r.run(LEN * 6).map((h) => h[1]), [60, 72, 60]); });

for (const [name, mode, oct, want] of [["up", 1, 1, [57, 60, 64, 57, 60, 64, 57, 60]], ["down", 2, 1, [64, 60, 57, 64, 60, 57, 64, 60]], ["up and down", 3, 1, [57, 60, 64, 60, 57, 60, 64, 60]], ["as written", 5, 1, [64, 57, 60, 64, 57, 60, 64, 57]], ["two octaves", 1, 2, [57, 60, 64, 69, 72, 76, 57, 60]]])
  test("arpeggio, " + name, () => {
    const r = rig(); r.x.sb_arp(0, mode, 0.5, oct); const n = [64, 57, 60]; r.step(0, { n }); for (const s of [1, 2, 3]) r.step(s, { n, tie: 1 }); r.x.sb_play();
    assert.deepEqual(r.run(LEN * 8), want.map((v, i) => [i * LEN / 2, v]));
  });
test("arpeggio in triplets, and it stops with the chord", () => { const r = rig(); r.x.sb_arp(0, 1, 0.6667, 1); r.step(4, { n: [57, 60] }); r.step(5, { n: [57, 60], tie: 1 }); r.x.sb_play(); assert.deepEqual(r.times(LEN * 10), at(4, 4 + 2 / 3, 4 + 4 / 3)); });

test("a tie keeps one voice, holds it and glides", () => {
  const go = (tie) => {
    const r = rig(1), x = r.x; x.sb_engine(1, 4); x.sb_param(1, 7, 0.04); x.sb_param(1, 1, 5000); r.step(0, { n: [45] }); r.step(1, { n: [57], tie }); r.step(2, { n: [57], tie }); x.sb_play(); let e = 0, mx = 0, cross = 0, last = 0, c = 0;
    for (; c < LEN * 2.9; c += N) { x.sb_process(N); mx = Math.max(mx, x.sb_voices()); const l = new Float32Array(x.memory.buffer, x.sb_left(), N); for (const v of l) { if (c > LEN * 0.8 && c < LEN * 0.95) e += v * v; if (c > LEN * 1.6 && c < LEN * 2.6) { if (last < 0 && v >= 0) cross++; } last = v; } }
    return { e, mx, cross };
  };
  const a = go(0), b = go(1); assert.equal(b.mx, 1); assert.ok(b.e > a.e * 20, `held ${b.e} against ${a.e}`); assert.ok(Math.abs(b.cross - 220 / 8) <= 3, "220 Hz after the glide: " + b.cross);
});
test("chords play on every engine, and a tie across two chords stays at 4 voices", () => {
  for (let e = 0; e < 17; e++) { const r = rig(); r.x.sb_engine(0, e); r.step(0, { n: [48, 52, 55, 59] }); r.x.sb_play(); r.x.sb_process(N); assert.equal(r.x.sb_voices(), 4, "engine " + e); }
  const r = rig(); r.x.sb_engine(0, 5); r.x.sb_param(0, 7, 6); r.step(0, { n: [48, 52, 55, 59] }); r.step(1, { n: [50, 53], tie: 1 }); r.step(2, { n: [50, 53, 57], tie: 1 }); r.x.sb_play(); r.run(LEN * 1.5); assert.equal(r.x.sb_voices(), 2); r.run(LEN); assert.equal(r.x.sb_voices(), 3);
});
test("the busiest pattern keeps every hit", () => {
  const r = rig(), x = r.x; for (let k = 1; k < 16; k++) x.sb_mix(k, 0, 0.5, 1, 0); for (let k = 0; k < 16; k++) for (let s = 0; s < 32; s++) r.step(s, { k, ratchet: 8, micro: s % 2 ? 0.5 : -0.5 }); x.sb_play(); const t = r.times(LEN * 4); assert.equal(t.length, 16, "4 kept from before the start, 8 and 4 later"); for (let i = 0; i < 8; i++) assert.ok(t.includes(Math.floor((1.5 + i / 8) * LEN + 0.5)), "hit " + i);
});
