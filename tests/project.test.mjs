import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import { blank, load, History, defaults, emptyPattern, isEmpty } from "../docs/js/project.js"; import { demo, factory } from "../docs/js/demo.js";
const { engines } = JSON.parse(readFileSync(new URL("../docs/js/params.json", import.meta.url)));
test("undo and redo give back exactly what was there", () => {
  const p = demo(engines), start = structuredClone(p), seen = [], h = new History(p, (path) => seen.push(path.join("."))); let s = 5; const R = (n) => (s = (s * 48271) % 2147483647) % n;
  for (let i = 0; i < 500; i++) { const k = R(16), x = R(4);
    if (x === 0) h.edit("step", [[["pats", 0, "steps", k, R(128)], R(2) ? { v: 0.8, n: [R(90)], r: 2 } : null]]);
    else if (x === 1) { const e = engines[R(7)]; h.edit("engine", [[["tracks", k, "p"], defaults(e)], [["tracks", k, "engine"], e.id]]); }
    else if (x === 2) h.edit("level", [[["tracks", k, "level"], R(100) / 100]], "drag" + (i >> 2)); else h.edit("tempo", [[["bpm"], 60 + R(100)]]); }
  const end = structuredClone(p); while (h.undo()); assert.deepEqual(p, start); while (h.redo()); assert.deepEqual(p, end); assert.ok(seen.length > 1000);
});
test("a drag is one undo step, and an edit after undo drops the redo list", () => {
  const h = new History(blank(engines), () => {}); for (let i = 1; i < 9; i++) h.edit("level", [[["tracks", 0, "level"], i / 10]], "g1");
  assert.equal(h.done.length, 1); h.undo(); assert.equal(h.p.tracks[0].level, 0.8); h.edit("tempo", [[["bpm"], 90]]); assert.equal(h.redo(), null);
  h.edit("same", [[["bpm"], 90]]); assert.equal(h.done.length, 1, "no change, no undo step");
});
test("a saved version 1 project still opens", () => { const raw = JSON.parse(readFileSync(new URL("projects/v1.json", import.meta.url))); const p = load(raw, engines);
  assert.equal(p.v, 2); assert.deepEqual(load(p, engines), p); assert.equal(p.bpm, raw.bpm);
  raw.tracks.forEach((t, k) => { const { steps, ...rest } = t; for (const key in rest) assert.deepEqual(p.tracks[k][key], rest[key]); steps.forEach((c, s) => assert.deepEqual(p.pats[0].steps[k][s], c && { v: c.v, n: [c.n] })); });
});
test("a new pattern, its steps and their undo", () => {
  const h = new History(blank(engines), () => {}), start = structuredClone(h.p); h.edit("new", [[["pats", 5], emptyPattern()], [["pats", 5, "steps", 2, 7], { v: 1, n: [40] }]]); h.edit("len", [[["pats", 5, "len", 2], 64]]);
  const end = structuredClone(h.p); h.undo(); h.undo(); assert.deepEqual(h.p, start); h.redo(); h.redo(); assert.deepEqual(h.p, end); assert.equal(isEmpty(h.p.pats[4]), true); assert.equal(isEmpty(h.p.pats[5]), false);
});
test("step details out of range are repaired", () => {
  const p = blank(engines); p.pats[0].steps[0][0] = { v: 3, n: [60, 60, 200, 1, 2, 3], ch: -5, when: "9:9", r: 40, m: 900, tie: 1, l: { tune: 1e9, nope: 1 } }; p.pats[0].len[3] = 999;
  const q = load(p, engines), eng = engines[0].params.find((x) => x.id === "tune"); assert.deepEqual(q.pats[0].steps[0][0], { v: 1, n: [60, 127, 1, 2], tie: true, ch: 0, r: 8, m: 50, l: { tune: eng.max } }); assert.equal(q.pats[0].len[3], 128);
});
test("a damaged project is repaired or refused", () => {
  const p = demo(engines); p.bpm = 9999; p.tracks[0].level = NaN; p.tracks[1].engine = "nope"; p.tracks[2].p.decay = -4; p.pats[0].steps[3] = null; p.pats[2] = 7; p.tracks.length = 9;
  const q = load(p, engines); assert.equal(q.bpm, 240); assert.equal(q.tracks[0].level, 0.8); assert.equal(q.tracks[1].engine, "kick"); assert.equal(q.tracks[2].p.decay, 0.03); assert.equal(q.tracks.length, 16); assert.equal(q.pats[0].steps[3].length, 128); assert.equal(q.pats[2], null);
  for (const bad of [null, {}, { v: 1 }, { v: 0, tracks: [] }, { v: 99, tracks: [] }]) assert.throws(() => load(bad, engines));
});
test("the demo is valid and its samples are in range", () => { assert.deepEqual(load(demo(engines), engines), demo(engines)); for (const s of factory().values()) { let m = 0; for (const v of s.data) { assert.ok(Number.isFinite(v)); m = Math.max(m, Math.abs(v)); } assert.ok(m > 0.7 && m < 0.81); } });
