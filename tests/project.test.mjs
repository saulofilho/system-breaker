import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import { blank, load, History, defaults, emptyPattern, isEmpty, plain, still, SHAPES, RATES } from "../docs/js/project.js"; import { demo, factory } from "../docs/js/demo.js";
const { engines, mod, ...fx } = JSON.parse(readFileSync(new URL("../docs/js/params.json", import.meta.url)));
/** A project as an older version wrote it: without the two knobs of the live filter, which must be at rest. */
const calm = (p) => { for (const q of [p, p.gen?.other]) if (q?.master) { assert.equal(q.master.sweep, 0); delete q.master.sweep; delete q.master.edge; } return p; };
test("undo and redo give back exactly what was there", () => {
  const p = demo(engines, mod, fx), start = structuredClone(p), seen = [], h = new History(p, (path) => seen.push(path.join("."))); let s = 5; const R = (n) => (s = (s * 48271) % 2147483647) % n;
  for (let i = 0; i < 500; i++) { const k = R(16), x = R(4);
    if (x === 0) h.edit("step", [[["pats", 0, "steps", k, R(128)], R(2) ? { v: 0.8, n: [R(90)], r: 2 } : null]]);
    else if (x === 1) { const e = engines[R(7)]; h.edit("engine", [[["tracks", k, "p"], defaults(e)], [["tracks", k, "engine"], e.id]]); }
    else if (x === 2) h.edit("level", [[["tracks", k, "level"], R(100) / 100]], "drag" + (i >> 2)); else h.edit("tempo", [[["bpm"], 60 + R(100)]]); }
  const end = structuredClone(p); while (h.undo()); assert.deepEqual(p, start); while (h.redo()); assert.deepEqual(p, end); assert.ok(seen.length > 1000);
});
test("a drag is one undo step, and an edit after undo drops the redo list", () => {
  const h = new History(blank(engines, fx), () => {}); for (let i = 1; i < 9; i++) h.edit("level", [[["tracks", 0, "level"], i / 10]], "g1");
  assert.equal(h.done.length, 1); h.undo(); assert.equal(h.p.tracks[0].level, 0.8); h.edit("tempo", [[["bpm"], 90]]); assert.equal(h.redo(), null);
  h.edit("same", [[["bpm"], 90]]); assert.equal(h.done.length, 1, "no change, no undo step");
});
test("a saved version 1 project still opens", () => { const raw = JSON.parse(readFileSync(new URL("projects/v1.json", import.meta.url))); const p = load(raw, engines, fx);
  assert.equal(p.v, 8); assert.deepEqual(load(p, engines, fx), p); assert.equal(p.bpm, raw.bpm);
  raw.tracks.forEach((t, k) => { const { steps, ...rest } = t; for (const key in rest) assert.deepEqual(p.tracks[k][key], rest[key]); steps.forEach((c, s) => assert.deepEqual(p.pats[0].steps[k][s], c && { v: c.v, n: [c.n] })); });
});
test("a new pattern, its steps and their undo", () => {
  const h = new History(blank(engines, fx), () => {}), start = structuredClone(h.p); h.edit("new", [[["pats", 5], emptyPattern()], [["pats", 5, "steps", 2, 7], { v: 1, n: [40] }]]); h.edit("len", [[["pats", 5, "len", 2], 64]]);
  const end = structuredClone(h.p); h.undo(); h.undo(); assert.deepEqual(h.p, start); h.redo(); h.redo(); assert.deepEqual(h.p, end); assert.equal(isEmpty(h.p.pats[4]), true); assert.equal(isEmpty(h.p.pats[5]), false);
});
test("step details out of range are repaired", () => {
  const p = blank(engines, fx); p.pats[0].steps[0][0] = { v: 3, n: [60, 60, 200, 1, 2, 3], ch: -5, when: "9:9", r: 40, m: 900, tie: 1, l: { tune: 1e9, nope: 1 } }; p.pats[0].len[3] = 999;
  const q = load(p, engines, fx), eng = engines[0].params.find((x) => x.id === "tune"); assert.deepEqual(q.pats[0].steps[0][0], { v: 1, n: [60, 127, 1, 2], tie: true, ch: 0, r: 8, m: 50, l: { tune: eng.max } }); assert.equal(q.pats[0].len[3], 128);
});
test("a damaged project is repaired or refused", () => {
  const p = demo(engines, mod, fx); p.bpm = 9999; p.tracks[0].level = NaN; p.tracks[1].engine = "nope"; p.tracks[2].p.decay = -4; p.pats[0].steps[3] = null; p.pats[2] = 7; p.tracks.length = 9;
  const q = load(p, engines, fx); assert.equal(q.bpm, 240); assert.equal(q.tracks[0].level, 0.8); assert.equal(q.tracks[1].engine, "kick"); assert.equal(q.tracks[2].p.decay, 0.03); assert.equal(q.tracks.length, 16); assert.equal(q.pats[0].steps[3].length, 128); assert.equal(q.pats[2], null);
  for (const bad of [null, {}, { v: 1 }, { v: 0, tracks: [] }, { v: 99, tracks: [] }]) assert.throws(() => load(bad, engines, fx));
});
test("the demo is valid and its samples are in range", () => { assert.deepEqual(load(demo(engines, mod, fx), engines, fx), demo(engines, mod, fx)); for (const s of factory().values()) { let m = 0; for (const v of s.data) { assert.ok(Number.isFinite(v)); m = Math.max(m, Math.abs(v)); } assert.ok(m > 0.7 && m < 0.81); } });
test("a version 2 project gets still LFOs, and the tables agree with the constants", () => {
  const p = demo(engines, mod, fx), old = structuredClone(p); old.v = 2; for (const t of old.tracks) { delete t.m; delete t.trim; delete t.pre; } const q = load(old, engines, fx);
  assert.equal(q.v, 8); assert.deepEqual(q.tracks[3].m, still()); assert.equal(q.tracks[3].trim, 1); assert.deepEqual(q.pats, p.pats); assert.equal(mod.shapes.length, SHAPES); assert.equal(mod.rates.length, RATES); assert.equal(mod.rates[still().lfo[0].rate].label, "1/4");
  p.tracks[0].m.lfo[0] = { shape: 99, rate: -3, to: "cutoff", amt: 7 }; assert.deepEqual(load(p, engines, fx).tracks[0].m.lfo[0], { shape: 5, rate: 0, retrig: false, to: "off", amt: 1 });
});
test("a project saved by phase 2 opens with its steps as they were", () => {
  const old = JSON.parse(readFileSync(new URL("projects/v2.json", import.meta.url))); assert.equal(old.v, 2); const p = load(structuredClone(old), engines, fx);
  assert.equal(p.v, 8); assert.deepEqual(p.pats, old.pats); old.tracks.forEach((t, k) => { assert.equal(p.tracks[k].engine, t.engine); assert.deepEqual(p.tracks[k].p, t.p); assert.deepEqual(p.tracks[k].m, still()); });
});
test("a project saved by phase 3 opens as it was, with the mixer at rest", () => {
  const old = JSON.parse(readFileSync(new URL("projects/v3.json", import.meta.url))); assert.equal(old.v, 3); const p = load(structuredClone(old), engines, fx);
  assert.equal(p.v, 8); assert.deepEqual(p.pats, old.pats); old.tracks.forEach((t, k) => { const { fx: f, keep, cut, ...rest } = p.tracks[k]; assert.deepEqual(rest, t); assert.deepEqual(f, plain(fx.strip)); }); assert.deepEqual(p.master, plain(fx.master));
  p.tracks[2].fx = { drive: 9, low: "x", midf: 3 }; p.master = { key: 3.4, time: 99, decay: -1 }; const q = load(p, engines, fx); assert.deepEqual([q.tracks[2].fx.drive, q.tracks[2].fx.low, q.tracks[2].fx.midf], [1, 0, 150]); assert.deepEqual([q.master.key, q.master.time, q.master.decay], [3, 5, 0.2]);
});
test("a project saved by phase 4 opens as it was, with nothing kept and no song", () => {
  const old = JSON.parse(readFileSync(new URL("projects/v4.json", import.meta.url))); assert.equal(old.v, 4); const p = load(structuredClone(old), engines, fx), { gen, song, lanes, autos, name, live, ...rest } = p;
  assert.deepEqual({ ...calm(rest), v: 4, tracks: p.tracks.map(({ keep, cut, ...t }) => t) }, old); assert.deepEqual(song, []); assert.equal(gen.slot, "A"); assert.ok(p.tracks.every((t) => t.keep === false));
  p.gen = { style: 4, seed: -7, prog: [1], slot: "Z", other: { tracks: 3 }, made: ["x", 900] }; p.song = [null, { name: 5, bars: 0, pat: 99 }]; const q = load(p, engines, fx); assert.deepEqual(q.gen, { style: "house", seed: 0, prog: null, amount: 1, moved: 0, slot: "A", other: null, made: [0, 63] }); assert.deepEqual(q.song, [{ name: "5", bars: 1, pat: 63 }]);
});
test("a project saved by phase 5 opens as it was: song, slots, seeds", () => {
  const old = JSON.parse(readFileSync(new URL("projects/v5.json", import.meta.url))); assert.equal(old.v, 5); const p = load(structuredClone(old), engines, fx), bare = (l) => l.map(({ cut, ...t }) => t); const { lanes, autos } = p; delete p.name; delete p.live; calm(p); delete p.lanes; delete p.autos; assert.equal(lanes.length, 4); assert.deepEqual(autos, []);
  assert.deepEqual({ ...p, v: 5, tracks: bare(p.tracks), gen: { ...p.gen, other: { ...p.gen.other, tracks: bare(p.gen.other.tracks) } } }, old); assert.ok(p.song.length > 8); assert.ok(p.tracks.every((t) => t.cut === null));
});
test("a project saved by phase 6 opens as it was, with empty audio lanes and nothing drawn", () => {
  const old = JSON.parse(readFileSync(new URL("projects/v6.json", import.meta.url))); assert.equal(old.v, 6); const p = load(old, engines, fx), { lanes, autos, name, live, ...rest } = p; assert.deepEqual({ ...calm(rest), v: 6 }, old); assert.equal(lanes.length, 4); assert.deepEqual(autos, []); assert.deepEqual(p.tracks[14].cut.marks, [4000]);
});
test("a project saved by phase 7 opens as it was, with fresh scenes and pads", () => {
  const old = JSON.parse(readFileSync(new URL("projects/v7.json", import.meta.url))); assert.equal(old.v, 7); const { live, ...rest } = load(old, engines, fx); assert.deepEqual({ ...calm(rest), v: 7 }, old); assert.ok(live.scenes.every((c) => c === null)); assert.deepEqual(live.pads.map((q) => [q.x, q.y, q.hold]), [["m.sweep", "m.edge", false], ["m.again", "m.rlevel", false]]);
});
