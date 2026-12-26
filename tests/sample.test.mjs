// The sample editor: every place is checked to the sample, in the arithmetic and in the sound the core makes.
import test from "node:test"; import assert from "node:assert/strict"; import { raw, render, hits, parts, cleanCut, slicesToSteps, isPlain, SLICES, TOP } from "../docs/js/sample.js"; import { features, kindOf, pickKit, KINDS } from "../docs/js/kit.js";
import { engines, fx, lib, core } from "./play.mjs"; import { blank, load, emptyPattern } from "../docs/js/project.js"; const R = 48000, cut = (o) => ({ ...raw(), ...o });
let seed = 9; const rnd = () => (seed = (seed * 48271) % 2147483647) / 1073741823.5 - 1, noise = Float32Array.from({ length: 48000 }, () => rnd() * 0.5), sine = (f, s) => Float32Array.from({ length: s * R }, (_, i) => Math.sin((2 * Math.PI * f * i) / R) * 0.5);
const drums = (at, len) => { const x = new Float32Array(len); for (const a of at) for (let i = 0; i < 5000 && a + i < len; i++) x[a + i] += Math.exp(-i / 900) * (rnd() * 0.3 + 0.6 * Math.cos(i * 0.03)); return x; };
const pitch = (x) => { let c = 0, first = 0, last = 0; for (let i = 4801; i < x.length - 4800; i++) if (x[i - 1] < 0 && x[i] >= 0) { const at = i - x[i] / (x[i] - x[i - 1]); if (!c++) first = at; last = at; } return ((c - 1) * R) / (last - first); };

test("a cut keeps exactly the samples between START and END, and the original", () => { const was = noise.slice(), r = render(noise, R, cut({ from: 1234, to: 40001 })); assert.deepEqual(r.data, noise.slice(1234, 40001)); r.data.fill(0); assert.deepEqual(noise, was); });
test("reverse, gain, normalise and fades", () => {
  assert.deepEqual(render(noise, R, cut({ from: 10, to: 1000, rev: true })).data, noise.slice(10, 1000).reverse()); const g = render(noise, R, cut({ gain: -6 })).data; assert.ok(Math.abs(g[777] / noise[777] - 10 ** -0.3) < 1e-5);
  assert.ok(Math.abs(Math.max(...render(noise, R, cut({ norm: true })).data.map(Math.abs)) - TOP) < 1e-6); const f = render(new Float32Array(R).fill(1), R, cut({ fin: 0.1, fout: 0.2 })).data; assert.equal(f[0], 0); assert.ok(Math.abs(f[2400] - 0.5) < 0.01); assert.equal(f[4800], 1); assert.equal(f[R - 9601], 1); assert.ok(Math.abs(f[R - 4801] - 0.5) < 0.01); assert.equal(f[R - 1], 0);
});
test("the hits of a drum loop are found where they were put", () => { const at = [0, 6000, 9000, 14001, 21000, 30007, 40000]; const h = hits(drums(at, 48000), R); assert.equal(h.length, at.length, String(h)); h.forEach((v, i) => assert.ok(Math.abs(v - at[i]) <= 2, `${v} for ${at[i]}`)); assert.deepEqual(hits(new Float32Array(9000), R), []); assert.equal(hits(sine(110, 1), R).length, 1, "a steady tone is one hit"); });
for (const stretch of [0.5, 0.8, 1.25, 1.5, 2, 4]) test(`stretched ${stretch} times: exact length, slices on their exact sample, attacks unchanged`, () => {
  const at = [6000, 14001, 21000, 30007], x = drums([0, ...at], 48000), r = render(x, R, cut({ stretch, marks: at })); assert.equal(r.data.length, 48000 * stretch); assert.deepEqual(r.marks, at.map((m) => Math.round(m * stretch)));
  at.forEach((a, i) => { for (let j = 0; j < 480; j++) assert.equal(r.data[r.marks[i] + j], x[a + j], `slice ${i}, sample ${j}`); }); const h = hits(r.data, R); assert.equal(h.length, 5, "no hit is lost or doubled: " + h); h.slice(1).forEach((v, i) => assert.ok(Math.abs(v - r.marks[i]) <= 66, `${v} for ${r.marks[i]}`));
});
test("stretching keeps the pitch and the level; pitch keeps the length", () => {
  const x = sine(220, 2), lvl = (d) => Math.sqrt(d.slice(9600, -9600).reduce((n, v) => n + v * v, 0) / (d.length - 19200)); for (const stretch of [0.6, 1.7, 3]) { const d = render(x, R, cut({ stretch })).data; assert.ok(Math.abs(1200 * Math.log2(pitch(d) / 220)) < 3, pitch(d) + " Hz"); assert.ok(Math.abs(lvl(d) / lvl(x) - 1) < 0.03); }
  for (const p of [-12, -5, 0.5, 7, 12]) { const d = render(x, R, cut({ pitch: p })).data; assert.equal(d.length, x.length); assert.ok(Math.abs(1200 * Math.log2(pitch(d) / 220) - p * 100) < 4, `${p}: ${pitch(d)} Hz`); assert.ok(Math.abs(lvl(d) / lvl(x) - 1) < 0.03); }
});
test("pitching up does not fold high tones back", () => { const d = render(sine(15000, 1), R, cut({ pitch: 12 })).data; let m = 0; for (let i = 4800; i < 43200; i++) m = Math.max(m, Math.abs(d[i])); assert.ok(m < 0.005, "left over: " + m); });
test("marks survive pitch, reverse and a cut", () => { const at = [6000, 21000], x = drums([0, ...at], 48000); assert.deepEqual(render(x, R, cut({ pitch: 7, marks: at })).marks, at); assert.deepEqual(render(x, R, cut({ rev: true, marks: at })).marks, [27000, 42000]); assert.deepEqual(render(x, R, cut({ from: 5000, to: 20000, marks: at })).marks, [1000]); });
test("fit lasts the steps asked for at any tempo", () => { for (const bpm of [90, 128, 141.5]) for (const fit of [8, 12, 16]) assert.ok(Math.abs(render(noise, R, cut({ fit }), bpm).data.length - (fit * 15 * R) / bpm) <= 1); assert.equal(render(noise, R, cut({ fit: 128 }), 60).data.length, 48000 * 4, "it stops at 4 times"); });
test("60 seconds are edited in under a second", () => { const x = drums(Array.from({ length: 240 }, (_, i) => i * 12000), 60 * R); for (const o of [{ from: 99, rev: true, norm: true }, { stretch: 1.5 }, { pitch: 5 }]) { const t = performance.now(); render(x, R, cut(o)); const ms = performance.now() - t; assert.ok(ms < 1000, `${JSON.stringify(o)}: ${ms} ms`); } });
test("extreme and damaged recipes give a sound, never an error", () => {
  for (let i = 0; i < 150; i++) { const c = cleanCut({ from: Math.abs(rnd()) * 60000, to: rnd() * 60000, rev: i % 2, norm: i % 3, gain: rnd() * 99, fin: rnd() * 2, fout: rnd() * 9, pitch: rnd() * 20, stretch: Math.abs(rnd()) * 5, fit: i % 20, marks: Array.from({ length: i }, () => rnd() * 60000) }), r = render(noise, R, c, 60 + i); assert.ok(r.data.length >= 2); assert.ok(r.data.every(Number.isFinite)); assert.ok(r.marks.length < SLICES); r.marks.reduce((a, b) => (assert.ok(b > a && b < r.data.length), b), 0); assert.deepEqual(cleanCut(c), c); }
  assert.equal(cleanCut(null), null); assert.deepEqual(cleanCut({ from: "x", marks: 7 }), raw()); assert.ok(isPlain(cut({ marks: [4] }))); render(new Float32Array(2), R, cut({ stretch: 4, pitch: 12 }));
  const P = blank(engines, fx); P.tracks[3].cut = cut({ stretch: 1.5, marks: [5, 9] }); assert.deepEqual(load(P, engines, fx), P);
});

const put = (x, k, data, marks = []) => { const at = x.sb_sample_begin(k, data.length); if (!at) return false; new Float32Array(x.memory.buffer, at, data.length).set(data); x.sb_sample_end(k, data.length, R); [0, ...marks].forEach((m, i) => x.sb_slice(k, i, m)); x.sb_slices(k, marks.length ? marks.length + 1 : 0); return true; };
/** A sampler whose fader has already risen: the first sound on a track fades in for a few ms. */
const sampler = () => { const x = core(blank(engines, fx)); x.sb_engine(0, 6); x.sb_param(0, 5, 10); put(x, 0, new Float32Array(9000).fill(0.01)); x.sb_trigger(0, 1, 60); for (let b = 0; b < 100; b++) x.sb_process(128); return x; };
const play = (x, n) => { const o = new Float32Array(n * 128); for (let b = 0; b < n; b++) { x.sb_process(128); o.set(new Float32Array(x.memory.buffer, x.sb_left(), 128), b * 128); } return o; };
test("the core plays each slice from its first sample to its last, at the same pitch on every note", () => {
  const marks = [4000, 9000, 9500], data = new Float32Array(16000); [0, ...marks].forEach((a, i) => data.fill(0.2 * (i + 1), a, marks[i] ?? 16000)); const x = sampler(); put(x, 0, data, marks); x.sb_param(0, 6, 18000); const level = (d) => d[395], got = [];
  for (const n of [60, 61, 62, 63, 64, 59]) { x.sb_trigger(0, 1, n); const d = play(x, 140), on = d.findIndex((v) => v !== 0), off = d.findLastIndex((v) => v !== 0); got.push([Math.round((level(d) / 0.2) * 100) / 100, off - on + 1]); play(x, 40); }
  const one = got[0][0]; assert.deepEqual(got.map((g) => Math.round(g[0] / one)), [1, 2, 3, 4, 1, 4], "notes choose slices, round and round"); [4000, 5000, 500, 6500, 4000, 6500].forEach((len, i) => assert.ok(Math.abs(got[i][1] - len) <= 2, `slice ${i}: ${got[i][1]} of ${len}`));
  x.sb_slices(0, 0); x.sb_trigger(0, 1, 72); assert.ok(play(x, 140).findLastIndex((v) => v !== 0) < 8200, "in one piece, notes change the pitch again");
});
test("slices written as steps play the loop again", () => {
  const at = [6000, 12000, 21000, 24000, 33000, 42300], x = drums([0, ...at], 48000), { steps, length } = slicesToSteps(at, 48000, R, 120); assert.equal(length, 8); assert.deepEqual(steps.slice(0, 3), [[0, 0, 0], [1, 1, 0], [2, 2, 0]]);
  const e = [0, 6000, 12000, 24000, 30000, 42000], y = drums(e, 48000), P = blank(engines, fx), w = slicesToSteps(e.slice(1), 48000, R, 120); Object.assign(P.tracks[0], { engine: "sampler", p: { ...Object.fromEntries(engines[6].params.map((q) => [q.id, q.def])), decay: 10 } }); P.bpm = 120; P.pats[0].len[0] = w.length; for (const [s, i, m] of w.steps) P.pats[0].steps[0][s] = { v: 0.85, n: [60 + i], ...(m ? { m } : {}) };
  const c = core(P); put(c, 0, y, e.slice(1)); c.sb_play(); const h = hits(play(c, 370), R), late = c.sb_latency(); assert.equal(h.length, 6); h.forEach((v, i) => assert.ok(Math.abs(v - e[i] - late) <= (i ? 3 : 40), `${v - late} for ${e[i]}`));
});
test("equal parts", () => { assert.deepEqual(parts(100, 900, 4), [300, 500, 700]); assert.deepEqual(parts(0, 9, 1), []); });
test("the pool: 60 seconds fit, sixteen tracks do not disturb each other, and a full pool says so", () => {
  const x = sampler(), long = new Float32Array(60 * R); for (let k = 0; k < 11; k++) assert.ok(put(x, k, long), "track " + k); assert.equal(put(x, 11, long), false, "11.6 of them fill 128 MB"); assert.equal(x.sb_sample_begin(12, 6000000), 0, "over 60 s at 96 kHz");
  put(x, 0, noise); x.sb_param(0, 6, 18000); x.sb_trigger(0, 1, 60); const a = play(x, 100); put(x, 11, new Float32Array(200000).fill(1)); x.sb_stop(); play(x, 50); x.sb_trigger(0, 1, 60); const b = play(x, 100); let d = 0; a.forEach((v, i) => (d = Math.max(d, Math.abs(v - b[i])))); assert.ok(d < 1e-6, "the other sample is where it was: " + d);
});

test("sounds are sorted by sound: our 40 drum presets, whose kinds are known", () => {
  const want = { Kick: [0], Boom: [0], Round: [0], Knock: [0], Warehouse: [0], Tom: [0, 5], Snare: [1], Brush: [1], Hat: [3, 4], Ride: [4], Shaker: [3], Clap: [2], Snap: [2] }, wrong = [];
  for (const p of lib.sounds.filter((s) => s.cat === "DRUMS")) { const P = blank(engines, fx); Object.assign(P.tracks[0], { engine: p.engine, p: p.p, m: p.m, trim: p.trim }); const x = core(P); x.sb_trigger(0, 0.85, p.note); const k = kindOf(features(play(x, 700), R)), w = Object.entries(want).find(([n]) => p.name.includes(n))?.[1] ?? [5, 6]; if (!w.includes(k)) wrong.push(`${p.name}: ${KINDS[k]}`); }
  assert.ok(wrong.length <= 2, wrong.join(", ")); assert.equal(features(new Float32Array(R), R), null); assert.equal(kindOf(features(sine(300, 5), R)), 7);
});
test("a kit uses each sound once while there are others", () => { const kinds = [0, 0, 1, 2, 3, 3, 6], parts = ["kick", "snare", "clap", "hat", "open", "perc", "tom", "shaker"], a = pickKit(kinds, parts, 0), b = pickKit(kinds, parts, 1); for (const l of [a, b]) { const u = l.filter((i) => i >= 0); assert.equal(new Set(u).size, u.length); } assert.equal(kinds[a[0]], 0); assert.notEqual(a[0], b[0]); });
