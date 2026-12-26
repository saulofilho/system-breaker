import test from "node:test"; import assert from "node:assert/strict"; import { createHash } from "node:crypto"; import { readFileSync } from "node:fs";
import { generate, generateInto, mutateInto, otherSlot, songInto, STYLES, PARTS } from "../docs/js/generate.js"; import { blank, load, History, emptyPattern, isEmpty, SCALES, LOCKS } from "../docs/js/project.js"; import { demo } from "../docs/js/demo.js";
import { engines, mod, fx, lib, core, measure } from "./play.mjs"; import { wrong, inKey, plays } from "./rules.mjs";
const LEN = 6000, open = (p) => { const h = new History(p, () => {}); return { h, P: h.p, does: (ch) => { assert.ok(ch); h.edit("x", ch); } }; };

test("the core plays the rows of a song in order, fills in the last bar of each, and ends", () => {
  const P = blank(engines, fx), x = core(P); x.sb_tempo(120); for (const [p, cond] of [[0, 0], [1, 2], [2, 1]]) for (const s of [4, 20]) x.sb_step(p, 0, s, 1, 36, 0, 0, 0, 0.8, 0, 100, cond, 1, 0);
  x.sb_song(3); x.sb_song_row(0, 2, 2); x.sb_song_row(1, 0, 1); x.sb_song_row(2, 1, 2); const go = (from) => { x.sb_song_play(from); const seen = []; let last = "", n = x.sb_step_count(); for (let b = 0; b < (LEN * 16 * 6) / 128; b++) { x.sb_process(128); const c = x.sb_step_count(); if (c !== n) { n = c; const w = `${x.sb_row()}:${x.sb_pattern_now()}`; if (w !== last) seen.push([w, Math.round((b * 128) / LEN)]); last = w; } } return seen; };
  assert.deepEqual(go(0), [["0:2", 0], ["1:0", 32], ["2:1", 48]]); assert.equal(x.sb_row(), -2, "it has ended"); assert.deepEqual(go(1), [["1:0", 0], ["2:1", 16]]);
  const hits = (from, bars) => { x.sb_stop(); for (let b = 0; b < 2000; b++) x.sb_process(128); x.sb_peak(0); x.sb_song_play(from); const o = []; for (let b = 0; b < bars; b++) { let m = 0; for (let i = 0; i < 750; i++) { x.sb_process(128); m = Math.max(m, x.sb_peak(0)); } o.push(m > 0.05); } return o; };
  assert.deepEqual(hits(0, 5), [false, true, true, true, false], "'fill' only in the last bar, 'no fill' in the others");
  x.sb_song_play(0); x.sb_process(128); x.sb_pattern(1); for (let b = 0; b < 800; b++) x.sb_process(128); assert.equal(x.sb_row(), -1, "choosing a pattern leaves the song"); assert.equal(x.sb_pattern_now(), 1);
});
test("every name in the styles exists", () => {
  for (const s of STYLES) { for (const l of Object.values(s.sound)) for (const n of l) assert.ok(lib.sounds.some((x) => x.name === n), `${s.id}: ${n}`); for (const c of s.scales) assert.ok(SCALES.some((x) => x[0] === c)); for (const l of Object.values(s.rhythm)) for (const r of l) assert.match(r, /^[.1-9XgorRft]{16}$/, s.id); assert.ok(s.chords.every((c) => c.length === 4)); }
});
for (const st of STYLES) test(`${st.name}: 200 seeds follow the rules, and no two are the same`, () => {
  const all = new Set(); for (let seed = 1; seed <= 200; seed++) { const g = generate(lib, st.id, seed); assert.deepEqual(wrong(g, st.id), [], `seed ${seed}`); all.add(JSON.stringify(g.pat)); } assert.equal(all.size, 200);
});
test("the same seed gives the same music for ever", () => {
  const h = createHash("sha256"); for (const s of STYLES) for (const seed of [1, 42, 9999]) { const g = generate(lib, s.id, seed); assert.equal(g.master.sweep, 0); delete g.master.sweep; delete g.master.edge; h.update(JSON.stringify(g)); }   /* phase 8 gave the master a filter, at rest */ const got = h.digest("hex").slice(0, 16), want = readFileSync(new URL("fingerprint.txt", import.meta.url), "utf8").trim();
  assert.equal(got, want, "the styles changed: old seeds now sound different. If that is on purpose, write the new value to tests/fingerprint.txt");
});
for (const st of STYLES) test(`${st.name}: every track sounds and nothing clips`, () => {
  for (const seed of [3, 77]) { const { P, does } = open(blank(engines, fx)); does(generateInto(lib, P, 0, st.id, seed)); const m = measure(P, 0, 64); assert.ok(m.top <= 0.8912510, "peak " + m.top); assert.ok(m.rms > -28, "level " + m.rms); P.tracks.forEach((t, k) => { const now = P.pats[0].steps[k].slice(0, 64).some((c) => c && c.when !== "fill" && !c.ch); if (now) assert.ok(m.peaks[k] > 0.004, `seed ${seed}: ${t.name} (${t.pre}) is silent`); }); }
});
test("what GENERATE writes is a valid project, and one undo takes it back", () => {
  const { h, P, does } = open(demo(engines, mod, fx)), start = structuredClone(P); does(generateInto(lib, P, 3, "breaks", 12)); assert.deepEqual(load(P, engines, fx), P); assert.deepEqual(P.pats[0], start.pats[0], "other patterns stay"); assert.equal(h.done.length, 1); h.undo(); assert.deepEqual(P, start);
});
test("kept tracks stay, with the key and the tempo", () => {
  const { P, does } = open(blank(engines, fx)); does(generateInto(lib, P, 0, "house", 5)); P.tracks[8].keep = P.tracks[1].keep = true; const was = structuredClone(P);
  for (const [s, seed] of [["trance", 9], ["dub", 10], ["chip", 11]]) { does(generateInto(lib, P, 0, s, seed)); for (const k of [1, 8]) { assert.deepEqual(P.tracks[k], was.tracks[k]); assert.deepEqual(P.pats[0].steps[k], was.pats[0].steps[k]); } assert.deepEqual([P.bpm, P.root, P.scale, P.master], [was.bpm, was.root, was.scale, was.master]); P.pats[0].steps.forEach((r, k) => k > 7 && r.forEach((c) => c && assert.ok(c.n.every((n) => inKey(P, n)), `${s} track ${k}`))); assert.notDeepEqual(P.pats[0].steps[3], was.pats[0].steps[3]); }
});
test("mutate changes something, keeps the beat, the key and the kept tracks", () => {
  for (const st of STYLES) for (let amount = 0; amount < 3; amount++) for (let seed = 1; seed < 12; seed++) {
    const { P, does } = open(blank(engines, fx)); does(generateInto(lib, P, 0, st.id, seed)); P.tracks[8].keep = true; P.gen.amount = amount; const was = structuredClone(P); does(mutateInto(lib, P, 0, seed * 31)); assert.notDeepEqual([P.pats[0], P.tracks], [was.pats[0], was.tracks]);
    assert.deepEqual([P.pats[0].steps[8], P.tracks[8]], [was.pats[0].steps[8], was.tracks[8]]); for (let s = 0; s < 32; s++) if (st.at.includes(s % 16)) assert.ok(P.pats[0].steps[0][s], `${st.id}: kick at ${s}`);
    P.pats[0].steps.forEach((r, k) => { assert.ok(!plays(was.pats[0], k) || plays(P.pats[0], k), "a track went silent"); if (k > 7) r.forEach((c) => c && assert.ok(c.n.every((n) => inKey(P, n)), `${st.id} ${seed} track ${k}: ${c.n}`)); }); assert.deepEqual(load(P, engines, fx), P);
  }
});
test("mutate works on music made by hand", () => { const { P, does } = open(demo(engines, mod, fx)); for (let i = 1; i < 60; i++) does(mutateInto(lib, P, 0, i)); assert.deepEqual(load(P, engines, fx), P); P.pats[0].steps.forEach((r, k) => r.forEach((c) => c?.l && assert.ok(Object.keys(c.l).length <= LOCKS))); const e = open(blank(engines, fx)); e.does(mutateInto(lib, e.P, 0, 1)); assert.ok(isEmpty(e.P.pats[0])); });
test("A and B hold two versions, through undo and saving", () => {
  const { h, P, does } = open(blank(engines, fx)), heard = () => structuredClone([P.bpm, P.root, P.scale, P.master, P.tracks, P.pats[0], P.gen.style, P.gen.seed]); does(generateInto(lib, P, 0, "acid", 1)); const a = heard();
  does(otherSlot(P, 0)); assert.equal(P.gen.slot, "B"); assert.deepEqual(heard(), a, "B starts as a copy"); does(generateInto(lib, P, 0, "dub", 2)); const b = heard(); does(otherSlot(P, 0)); assert.equal(P.gen.slot, "A"); assert.deepEqual(heard(), a); does(otherSlot(P, 0)); assert.deepEqual(heard(), b);
  assert.deepEqual(load(P, engines, fx), P); h.undo(); assert.deepEqual(heard(), a); assert.equal(P.gen.slot, "A");
});
for (const st of STYLES) test(`${st.name}: a written song`, () => {
  for (const seed of [2, 8, 31]) {
    const { P, does } = open(blank(engines, fx)); does(generateInto(lib, P, 0, st.id, seed)); does(songInto(lib, P, 0)); assert.deepEqual(load(P, engines, fx), P); const bars = P.song.reduce((n, r) => n + r.bars, 0), min = (bars * 240) / P.bpm / 60; assert.ok(min > 2.4 && min < 6, min + " minutes"); const has = PARTS.map((_, k) => plays(P.pats[0], k)).filter(Boolean).length;
    for (const r of P.song) { const n = PARTS.filter((_, k) => plays(P.pats[r.pat], k)).length; assert.ok(n >= Math.min(3, has), `${r.name} has ${n} tracks`); } const drop = P.song.find((r) => r.name === "DROP"); assert.equal(drop.pat, 0, "the drop is the pattern itself"); assert.ok(!plays(P.pats[P.song.find((r) => r.name === "BREAK").pat], 0), "the kick rests in the break");
    const used = P.pats.filter((q) => !isEmpty(q)).length; does(songInto(lib, P, 0)); assert.equal(P.pats.filter((q) => !isEmpty(q)).length, used, "writing it again uses the same patterns");
  }
});
test("a song never writes over your patterns, and says when there is no room", () => {
  const { P, does } = open(demo(engines, mod, fx)), was = structuredClone(P.pats); does(songInto(lib, P, 0)); was.forEach((q, i) => !isEmpty(q) && assert.deepEqual(P.pats[i], q)); assert.deepEqual(load(P, engines, fx), P);
  const full = blank(engines, fx); for (let i = 0; i < 64; i++) { full.pats[i] = emptyPattern(); full.pats[i].steps[0][0] = { v: 1, n: [36] }; } assert.equal(songInto(lib, full, 0), null);
});
test("a whole song plays to its end without clipping", () => {
  const { P, does } = open(blank(engines, fx)); does(generateInto(lib, P, 0, "chip", 4)); does(songInto(lib, P, 0)); P.song.forEach((r) => (r.bars = 2)); const x = core(P), rows = new Set(); x.sb_song_play(0); let top = 0, b = 0;
  while (x.sb_row() !== -2 && b++ < 60000) { x.sb_process(128); rows.add(x.sb_row()); if (b % 3 === 0) for (const v of new Float32Array(x.memory.buffer, x.sb_left(), 128)) top = Math.max(top, Math.abs(v)); } assert.equal(rows.size, P.song.length + 1); assert.ok(top > 0.2 && top <= 0.8912510);
});
