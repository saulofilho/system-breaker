// GENERATE: a style and a seed make a pattern, its sounds and its mix. Mutate changes a few things. Arrange turns one pattern into a whole song.
// The same style and seed give the same music for ever: every part has its own dice, the dice are whole-number arithmetic, and a test keeps a fingerprint.
// Changing a rule in styles.js or here changes old seeds, so do it only on purpose, together with that fingerprint.
import { STYLES } from "./styles.js"; import { MAX_STEPS, TRACKS, SCALES, STEPS, still, plain, emptyPattern } from "./project.js";
export { STYLES };
//  id, name, short, family, level, pan, and the part's own mix. Sends and ducking are multiplied by the style's.
export const PARTS = [
  ["kick", "KICK", "KCK", 0, .87, .5, {}], ["snare", "SNARE", "SNR", 0, .78, .5, { room: .8 }], ["clap", "CLAP", "CLP", 0, .76, .47, { room: 1, low: -8 }], ["hat", "HAT", "HAT", 0, .56, .6, { low: -15 }], ["open", "OPEN HAT", "OHT", 0, .5, .42, { low: -15, duck: .5, room: .4 }],
  ["perc", "PERC", "PRC", 0, .62, .72, { low: -6, room: .8, echo: .8 }], ["tom", "TOM", "TOM", 0, .6, .3, { room: .9, echo: .4 }], ["shaker", "SHAKER", "SHK", 0, .42, .68, { low: -15, room: .3 }],
  ["bass", "BASS", "BAS", 1, .74, .5, { duck: 1, dirt: 1 }], ["sub", "SUB", "SUB", 1, .72, .5, { duck: 1.4, high: -15 }], ["stab", "STAB", "STB", 2, .64, .42, { low: -8, duck: .8, room: 1, echo: 1.2, chorus: .4 }], ["arp", "ARP", "ARP", 2, .56, .66, { low: -10, duck: .5, room: 1, echo: 1.1 }],
  ["lead", "LEAD", "LED", 2, .64, .52, { low: -8, room: 1.1, echo: 1.2 }], ["pad", "PAD", "PAD", 3, .56, .5, { low: -10, duck: 1.3, room: 1.4, chorus: .6 }], ["voice", "VOICE", "VOX", 3, .62, .34, { low: -10, room: 1.2, echo: 1.3 }], ["fx", "NOISE", "NOI", 3, .5, .6, { low: -6, room: 1.2, duck: 1 }],
].map(([id, name, short, fam, level, pan, fx]) => ({ id, name, short, fam, level, pan, fx }));
const COMMON = { voice: ["Voice Ah", "Voice Low", "Chord Hit"], fx: ["Noise Rise", "Rising Tone", "Falling Star"], sub: ["Sub Sine"] };

/** Dice: the same words give the same rolls on every machine. */
export function dice(...words) {
  let h = 2166136261; for (const c of words.join("|")) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } h >>>= 0;
  const roll = () => { h = (h + 0x6d2b79f5) >>> 0; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return Object.assign(roll, { int: (a, b) => a + Math.floor(roll() * (b - a + 1)), pick: (l) => l[Math.floor(roll() * l.length)], yes: (p) => roll() < p });
}
const clean = (x) => Number(x.toPrecision(3)), inside = (p, v) => Math.min(p.max, Math.max(p.min, clean(v)));
const SOFT = new Set(["cutoff", "decay", "pos", "detune", "bright", "env", "sweept", "damp", "tone", "spread"]);   // knobs that may drift without spoiling the level
function drift(sound, eng, R, much) { const p = { ...sound }; for (const q of eng.params) if (SOFT.has(q.id) && !q.choices && R.yes(.6)) { const d = (R() - .5) * 2 * much; p[q.id] = inside(q, q.log ? p[q.id] * (1 + d * 1.6) : p[q.id] + d * (q.max - q.min) * .6); } return p; }
const note = (root, scale, degree) => { const s = SCALES[scale][1], n = s.length, o = Math.floor(degree / n); return root + s[degree - o * n] + 12 * o; };
const into = (n, lo) => lo + ((((n - lo) % 12) + 12) % 12);           // the same name of note in the octave that starts at lo
/** A chord of `size` notes on a degree, each note put as close as it goes to the chord before. */
function chord(ctx, degree, size, lo, before) {
  const five = SCALES[ctx.scale][1].length < 7, pcs = Array.from({ length: size }, (_, i) => note(ctx.root, ctx.scale, degree + i * (five ? 1 : 2)));
  const out = pcs.map((p, i) => { let n = into(p, lo); if (before) { const b = before[i % before.length]; for (const x of [n + 12, n - 12]) if (x >= lo - 5 && x <= lo + 19 && Math.abs(x - b) < Math.abs(n - b)) n = x; } return n; });
  return [...new Set(out)].sort((a, b) => a - b);
}
const VEL = { X: 1, g: .28, o: .6, r: .6, R: .6, f: .7 };
/** One bar of a rhythm -> 16 steps or nulls, still without notes. */
function bar(line, R) {
  return [...line].map((c) => { if (c === ".") return null; if (c === "t") return { v: .8, tie: true }; const v = VEL[c] ?? +c / 10, o = { v: clean(Math.min(1, Math.max(.05, v + (c === "X" ? 0 : (R() - .5) * .08)))) }; if (c === "o") o.ch = 50; if (c === "r") o.r = 2; if (c === "R") o.r = 3; if (c === "f") o.when = "fill"; return o; });
}
const long = (list) => [...list, ...Array(MAX_STEPS - list.length).fill(null)];
const swung = (list, amount) => (amount ? list.map((c, s) => (c && s % 2 ? { ...c, m: amount } : c)) : list);

function drums(id, st, R, eng) {
  const lines = st.rhythm[id], main = R.pick(lines), other = R.pick(lines), out = [];
  for (let b = 0; b < 2; b++) out.push(...bar(b && R.yes(.4) ? other : main, R));
  if (id === "kick") { for (const s of [28, 30]) if (R.yes(.35) && !out[s + 1]) out[s + 1] = { v: .55, when: "fill" }; if (R.yes(.6)) for (let s = 24; s < 28; s++) if (out[s] && !st.at.includes(s % 16)) out[s].when = "no fill"; }
  if (id === "snare" || (id === "clap" && !R.int(0, 2))) { const from = R.pick([24, 28]); for (let s = from; s < 32; s++) if (!out[s] && (R.yes(.75) || s > 29)) out[s] = { v: clean(.35 + (s - from) * .06), when: "fill", ...(s === 31 && R.yes(.5) ? { r: R.pick([2, 3, 4]) } : {}) }; }
  if ((id === "hat" || id === "shaker") && R.yes(.5) && out[31]) out[31].r = R.pick([2, 3]);
  if ((id === "perc" || id === "tom") && R.yes(.4)) { const s = R.int(16, 31); if (!out[s]) out[s] = { v: .5, ch: 50 }; }
  return out.map((c) => c && { ...c, n: [eng.note] });
}
function bassLine(st, ctx, R, id) {
  const lines = st.rhythm[id] ?? st.rhythm.bass, main = R.pick(lines), way = id === "sub" ? "pedal" : st.bass, out = [], lo = 31, n = SCALES[ctx.scale][1].length; let last = null, two = null;
  const bars = ctx.prog.every((d) => d === ctx.prog[0]) ? 2 : 4, own = Array.from({ length: 16 }, () => [R(), R(), R()]);         // the same moves in every bar make it a riff
  for (let b = 0; b < bars; b++) {
    const deg = ctx.prog[b], root = into(note(ctx.root, ctx.scale, deg), lo), turn = b === bars - 1, line = bar(turn && R.yes(.5) ? R.pick(lines) : main, R); let first = true;
    line.forEach((c, s) => {
      if (!c) { out.push(null); last = null; return; } const [a, q, z] = own[s]; let x = root;
      if (c.tie) { if (!last) { out.push(null); return; } out.push({ ...c, v: last.v, n: [...last.n] }); return; }
      if (way === "octave") x = root + (s % 4 === 2 || a > .75 ? 12 : 0);
      else if (way === "bounce") x = first ? root : a < .55 ? root : a < .72 ? root + 12 : into(note(ctx.root, ctx.scale, deg + (q < .5 ? 4 : n - 1)), root);
      else if (way === "walk") x = first ? root : into(note(ctx.root, ctx.scale, deg + [0, 2, 4, 4, n - 1][Math.floor(a * 5)]), root);
      else if (way === "acid") { x = a < .5 ? root : into(note(ctx.root, ctx.scale, deg + Math.floor(q * n)), root); if (z > .72) x += 12; if (z < .1) x -= 12; }
      else if (turn && s > 11 && a > .7) x = into(note(ctx.root, ctx.scale, deg + (q < .5 ? 1 : n - 1)), root);
      const o = { ...c, n: [x] }; if (way === "acid") { if (last && z > .3 && z < .55) o.tie = true; if (a > .8) o.v = 1; } out.push(o); last = o; first = false;
    });
    two ??= out.slice();
  }
  return out;
}
function chords(st, ctx, R) { let before = null; const lo = 52 + R.int(0, 3); return ctx.prog.map((d) => (before = chord(ctx, d, st.size, lo, before))); }
function stabs(st, ctx, R, all) { const main = R.pick(st.rhythm.stab), flat = ctx.prog.every((d) => d === ctx.prog[0]), bars = flat ? 2 : 4, out = []; for (let b = 0; b < bars; b++) out.push(...bar(b % 2 && R.yes(.35) ? R.pick(st.rhythm.stab) : main, R).map((c) => c && { ...c, n: [...all[b]] })); return out; }
function pads(ctx, R, all) { const flat = ctx.prog.every((d) => d === ctx.prog[0]), out = [], v = clean(.6 + R() * .15); for (let b = 0; b < (flat ? 2 : 4); b++) for (let s = 0; s < 16; s++) { const held = s > 0 || (b > 0 && all[b].join() === all[b - 1].join()); out.push(s < 15 || held ? { v, n: [...all[b]], ...(held ? { tie: true } : {}) } : null); } return out; }
/** Chords held for the arpeggiator, or a short written figure; in styles with odd lengths the figure is 3 to 14 steps long. */
function arps(st, ctx, R, all) {
  if (!st.odd && R.yes(st.fast ? .8 : .6)) { const flat = ctx.prog.every((d) => d === ctx.prog[0]), out = [], gate = st.fast ? 8 : R.pick([4, 8, 16]); for (let b = 0; b < (flat ? 2 : 4); b++) for (let s = 0; s < 16; s++) out.push({ v: clean(s % gate ? .55 : .72), n: all[b].slice(0, 3).map((x) => x + 12), ...(s % gate ? { tie: true } : {}) }); return { steps: out, arp: { arp: R.pick([1, 3, 3, 2]), every: st.fast ? R.pick([3, 5]) : 3, oct: R.pick([1, 2, 2]) } }; }
  const flat = ctx.prog.every((d) => d === ctx.prog[0]), len = st.odd ? R.pick([3, 5, 6, 7, 10, 12, 14]) : 16, dense = .45 + R() * .3, base = Array.from({ length: len }, (_, s) => (s === 0 || R.yes(dense) ? [R.pick([0, 1, 2, 2, 3]), R.yes(.2) ? 12 : 0, clean(.5 + R() * .35)] : null)), out = [], bars = st.odd || flat ? 1 : 4;
  for (let b = 0; b < bars; b++) for (const c of base) out.push(c && { v: c[2], n: [all[b][c[0] % all[b].length] + 12 + c[1]] }); return { steps: out, arp: { arp: 0, every: 3, oct: 1 } };
}
/** A tune: one bar that asks, repeated with another ending, then answered. Strong beats use notes of the chord. */
function tune(st, ctx, R, all, lo = 67) {
  const s0 = SCALES[ctx.scale][1], n = s0.length, line = R.pick(st.rhythm.lead), shape = Array.from({ length: 16 }, () => R.pick([-2, -1, -1, 0, 1, 1, 2])), out = []; let at = R.int(0, n - 1); const ladder = Array.from({ length: n * 2 }, (_, i) => note(into(ctx.root, lo - 12), ctx.scale, i + Math.floor(n / 2))), start = at + 2;
  for (let b = 0; b < 4; b++) {
    at = start; bar(b === 3 && R.yes(.6) ? R.pick(st.rhythm.lead) : line, R).forEach((c, s) => {
      if (!c) return out.push(null); at = Math.min(ladder.length - 1, Math.max(0, at + (b === 1 && s > 7 ? -shape[s] : shape[s]))); let x = ladder[at];
      if (s % 8 === 0) { const pcs = all[b].map((q) => q % 12); let best = at; for (let d = 0; d < 4; d++) { const j = [at - d, at + d].find((k) => ladder[k] !== undefined && pcs.includes(ladder[k] % 12)); if (j !== undefined) { best = j; break; } } at = best; x = ladder[at]; }
      out.push({ ...c, n: [x] });
    });
  }
  return out;
}
const oneShot = (st, ctx, R, all, id) => bar(R.pick(st.rhythm.voice), R).concat(Array(16).fill(null)).map((c) => c && { ...c, n: [id === "drum" ? 60 : into(all[0][0], 57)], ...(R.yes(.5) ? { when: R.pick(["1:2", "2:2"]) } : {}) });

/** The parts of one seed: what every track plays, with what sound and in what mix. `from`: { root, scale, prog } to stay in, when some tracks are kept. */
export function generate({ engines, fx, sounds }, style, seed, from = null) {
  const st = STYLES.find((s) => s.id === style) ?? STYLES[0], G = dice(st.id, seed, "all"), key = G.int(0, 11), mode = G.pick(st.scales), ctx = { root: key, scale: SCALES.findIndex((s) => s[0] === mode), prog: G.pick(st.chords) }, bpm = G.int(...st.bpm), swing = G.int(...st.swing);
  if (from) { ctx.root = from.root; ctx.scale = from.scale; if (from.prog) ctx.prog = from.prog; }
  const all = chords(st, ctx, dice(st.id, seed, "chords")), tracks = [], steps = [], len = [], master = { ...plain(fx.master), gain: 5, ...st.master };
  master.release = clean(.11 + G() * .12); master.key = 0;
  PARTS.forEach((part, k) => {
    const R = dice(st.id, seed, part.id), on = R() < (st.chance[part.id] ?? 1), want = R.pick(st.sound[part.id] ?? COMMON[part.id]), x = sounds.find((s) => s.name === want), eng = engines.find((e) => e.id === x.engine); let list = [], arp = { arp: 0, every: 3, oct: 1 };
    if (k < 8) list = drums(part.id, st, R, eng); else if (part.id === "bass" || part.id === "sub") list = bassLine(st, ctx, R, part.id); else if (part.id === "stab") list = stabs(st, ctx, R, all); else if (part.id === "pad") list = pads(ctx, R, all);
    else if (part.id === "arp") ({ steps: list, arp } = arps(st, ctx, R, all)); else if (part.id === "lead") list = tune(st, ctx, R, all); else if (part.id === "voice") list = oneShot(st, ctx, R, all, part.id);
    else { list = Array(64).fill(null); list[0] = { v: .7, n: [into(ctx.root, 57)] }; if (R.yes(.5)) list[32] = { v: .5, n: [into(ctx.root, 57)], when: "fill" }; }
    const swings = part.id !== "kick" && part.id !== "pad" && part.id !== "fx" && !arp.arp && list.length % 2 === 0; list = on ? (swings ? swung(list, swing) : list) : Array(STEPS).fill(null);
    const m = part.fx, mix = { ...plain(fx.strip), drive: clean(st.mix.dirt * (m.dirt ?? (k === 0 ? .4 : 0))), duck: clean(Math.min(1, st.mix.duck * (m.duck ?? 0))), room: clean(Math.min(.9, st.mix.room * (m.room ?? 0) * (.8 + R() * .4))), echo: clean(Math.min(.9, st.mix.echo * (m.echo ?? 0) * (.7 + R() * .6))), chorus: m.chorus && R.yes(.6) ? m.chorus : 0, low: m.low ?? 0, high: m.high ?? 0 };
    if (part.id === "stab" && st.id === "dub") mix.echo = .8;
    tracks.push({ name: part.name, short: part.short, fam: part.fam, engine: eng.id, p: drift(x.p, eng, R, .08), m: structuredClone(x.m ?? still()), trim: x.trim, pre: x.name, sample: x.sample, level: part.level, pan: k && part.id !== "bass" && part.id !== "sub" ? clean(Math.min(1, Math.max(0, part.pan + (R() - .5) * .12))) : .5, fx: mix, ...arp });
    steps.push(long(list)); len.push(list.length);
  });
  return { style: st.id, seed, bpm, root: ctx.root, scale: ctx.scale, prog: [...ctx.prog], master, tracks, pat: { len, steps } };
}

// ---------- mutate ----------
const inKey = (root, scale, n, d) => { const s = SCALES[scale][1]; let x = n; do x += d; while (!s.includes((((x - root) % 12) + 12) % 12)); return x; };
export const AMOUNTS = ["a little", "some", "a lot"];
/** A pattern and its tracks with a few things moved. Works on anything, made by hand or not. The kick keeps its beats, notes stay in the key. -> { pat, tracks: Map(k -> { p }) } */
export function mutate({ engines }, project, i, seed, amount = 1, may = () => true, sounds = true) {
  const pat = structuredClone(project.pats[i] ?? emptyPattern()), tracks = new Map(), G = dice("mutate", seed), chance = [.35, .6, .9][amount], times = [1, 2, 4][amount];
  const ks = Array.from({ length: TRACKS }, (_, k) => k).filter((k) => may(k) && pat.steps[k].slice(0, pat.len[k]).some(Boolean)), sure = ks.length ? G.pick(ks) : -1;
  for (const k of ks) {
    const R = dice("mutate", seed, k); if (k !== sure && !R.yes(chance)) continue;
    const t = project.tracks[k], eng = engines.find((e) => e.id === t.engine), row = pat.steps[k], len = pat.len[k], on = () => row.slice(0, len).map((c, s) => (c ? s : -1)).filter((s) => s >= 0), kick = t.engine === "kick" && t.fam === 0 && k === 0, held = on().filter((s) => row[s].tie).length > on().length / 3;
    const drum = t.fam === 0, spare = (s) => !(kick && s % 4 === 0) && !(drum && (s % 16 === 4 || s % 16 === 12) && row[s]?.v > .65);
    for (let j = 0; j < times; j++) {
      const l = on(), s = R.pick(l), free = Array.from({ length: len }, (_, q) => q).filter((q) => !row[q] && q % 4), to = free.length ? R.pick(free) : -1, x = R();
      if (sounds && x < .3) { tracks.set(k, { p: drift(tracks.get(k)?.p ?? t.p, eng, R, .12) }); }
      else if (held) { if (!drum && t.arp) { const d = R.pick([-1, 1]); row.forEach((c, q) => { if (c && q < len && c.n.every((n) => n > 40 && n < 90)) row[q] = { ...c, n: [...new Set(c.n.map((n) => inKey(project.root, project.scale, n, d)))] }; }); } else { const v = Math.min(1, Math.max(.3, clean(row[s].v + (R() - .5) * .2))); row.forEach((c, q) => c && q < len && (row[q] = { ...c, v })); } }
      else if (x < .5 && to >= 0) { row[to] = drum ? { v: clean(.3 + R() * .3), n: [...row[s].n], ...(R.yes(.3) ? { ch: 50 } : {}) } : { v: row[s].v, n: [...row[s].n] }; if (row[s].m && to % 2) row[to].m = row[s].m; }
      else if (x < .62 && l.length > 2 && spare(s) && !row[s + 1]?.tie) { row[s] = null; }
      else if (drum) { if (spare(s)) { row[s] = { ...row[s], ...(R.yes(.4) ? { r: R.pick([2, 3]) } : { v: Math.min(1, Math.max(.15, clean(row[s].v + (R() - .5) * .4))) }) }; } }
      else if (row[s].n.every((n) => n > 20 && n < 105)) { const d = R.pick([-1, 1]), n = [...new Set(row[s].n.map((q) => inKey(project.root, project.scale, q, d)))]; row[s] = { ...row[s], n }; for (let q = s + 1; q < len && row[q]?.tie && t.engine !== "acid"; q++) row[q] = { ...row[q], n: [...n] }; }
    }
  }
  if (sure >= 0 && JSON.stringify([pat, [...tracks]]) === JSON.stringify([project.pats[i], [...tracks.keys()].map((k) => [k, { p: project.tracks[k].p }])])) { const s = pat.steps[sure].findIndex(Boolean), c = pat.steps[sure][s]; pat.steps[sure][s] = { ...c, v: clean(c.v > .6 ? c.v - .15 : c.v + .15) }; }
  return { pat, tracks };
}

// ---------- into the project ----------
// These return lists of changes for History.edit, so one Undo takes back all of it.
const LEAVE = new Set(["mute", "solo", "keep"]);
const lay = (P, i, s) => [["bpm", "root", "scale", "master"].map((x) => [[x], s[x]]), s.tracks.flatMap((t, k) => Object.entries(t.engine ? { cut: null, ...t } : t).filter(([w]) => !LEAVE.has(w)).map(([w, v]) => [["tracks", k, w], v])), [[["pats", i], s.pat]]].flat();
export const kept = (P) => P.tracks.some((t) => t.keep), about = (g) => ({ style: g.style, seed: g.seed, prog: g.prog, moved: g.moved });
/** New music in pattern i. Kept tracks stay, and then so do the key, the tempo and the master. */
export function generateInto(lib, P, i, style, seed) {
  const stay = kept(P), g = generate(lib, style, seed, stay ? { root: P.root, scale: P.scale, prog: P.gen.prog } : null), old = P.pats[i] ?? emptyPattern();
  if (stay) { g.bpm = P.bpm; g.master = P.master; P.tracks.forEach((t, k) => { if (t.keep) { g.tracks[k] = {}; g.pat.len[k] = old.len[k]; g.pat.steps[k] = old.steps[k]; } }); }
  return [...lay(P, i, g), [["gen"], { ...P.gen, style: g.style, seed, prog: g.prog, moved: 0 }]];
}
export function mutateInto(lib, P, i, seed) {
  const m = mutate(lib, P, i, seed, P.gen.amount, (k) => !P.tracks[k].keep); return [...[...m.tracks].map(([k, t]) => [["tracks", k, "p"], t.p]), [["pats", i], m.pat], [["gen"], { ...P.gen, moved: P.gen.moved + 1 }]];
}
/** Hears the other slot. The first time it is a copy, so that one can change while the other waits. */
export function otherSlot(P, i) {
  const snap = structuredClone({ ...about(P.gen), at: i, bpm: P.bpm, root: P.root, scale: P.scale, master: P.master, tracks: P.tracks, pat: P.pats[i] ?? emptyPattern() }), o = P.gen.other, slot = P.gen.slot === "A" ? "B" : "A";
  return [...(o ? lay(P, o.at, o) : []), [["gen"], { ...P.gen, ...(o ? about(o) : {}), slot, other: snap }]];
}
/** Writes a song around pattern i into empty patterns, or into those of the song written before. Null: not enough room. */
export function songInto(lib, P, i) {
  const list = arrange(lib, P, i, P.gen.seed), free = P.pats.map((q, j) => j).filter((j) => j !== i && (P.gen.made.includes(j) || !P.pats[j] || P.pats[j].steps.every((r) => r.every((c) => !c)))), need = list.filter((s) => s.pat).length; if (free.length < need) return null;
  const made = [], ch = [], song = list.map((s) => { let j = i; if (s.pat) { j = free.shift(); made.push(j); ch.push([["pats", j], s.pat]); } return { name: s.name, bars: s.bars, pat: j }; });
  for (const j of P.gen.made) if (j !== i && !made.includes(j)) ch.push([["pats", j], null]);
  return [...ch, [["song"], song], [["gen"], { ...P.gen, made }]];
}

// ---------- a whole song ----------
const CLUB = [["INTRO", 16, "kick hat shaker perc"], ["BUILD", 16, "kick hat shaker perc tom clap bass sub"], ["GROOVE", 16, "-lead -pad -voice"], ["BREAK", 16, "pad arp stab voice fx shaker"], ["RISE", 8, "pad arp lead hat snare fx", "roll"], ["DROP", 16, ""], ["DROP 2", 16, "", "vary"], ["BREATH", 8, "bass sub hat pad perc lead"], ["LAST", 16, "", "vary2"], ["OUTRO", 16, "kick hat shaker perc bass"]];
const TUNE = [["INTRO", 8, "pad arp hat fx"], ["VERSE", 16, "-lead -stab -voice"], ["RISE", 8, "pad arp stab hat snare fx", "roll"], ["DROP", 16, ""], ["BREAK", 16, "pad lead voice stab"], ["VERSE 2", 16, "-stab -pad", "vary"], ["RISE 2", 8, "pad arp stab lead hat snare fx", "roll"], ["LAST", 16, "", "vary2"], ["OUTRO", 8, "kick hat bass arp"]];
/** What a track is, by its name first, then by its sound. */
export function partOf(t, k) { const n = t.name.toLowerCase(), hit = PARTS.find((p) => p.name.toLowerCase() === n); if (hit) return hit.id; if (n === "rim") return "perc"; if (n === "acid") return "bass"; if (["kick", "snare", "clap", "hat"].includes(t.engine)) return t.engine === "kick" && k ? "tom" : t.engine; return ["perc", "bass", t.arp ? "arp" : k % 2 ? "lead" : "stab", "pad"][t.fam]; }
/** Sections made from pattern i: who plays, a snare roll, variations, and a lift in the last bar. -> [{ name, bars, pat }], pat null: the pattern itself */
export function arrange(lib, project, i, seed) {
  const base = project.pats[i], parts = project.tracks.map(partOf), plan = ["trance", "chip", "electro", "breaks"].includes(project.gen?.style) ? TUNE : CLUB, has = (k) => base.steps[k].slice(0, base.len[k]).some(Boolean), total = parts.filter((_, k) => has(k)).length;
  return plan.map(([name, bars, who, how], j) => {
    const words = who.split(" ").filter(Boolean), less = words.filter((w) => w[0] === "-").map((w) => w.slice(1)), more = words.filter((w) => w[0] !== "-"), vary = how?.startsWith("vary") ? mutate(lib, project, i, `${seed} ${name}`, how === "vary2" ? 1 : 0, () => true, false).pat : structuredClone(base);
    let plays = parts.map((p, k) => has(k) && !less.includes(p) && (!more.length || more.includes(p)));
    for (let k = TRACKS - 1; k >= 0 && plays.filter(Boolean).length < Math.min(3, total); k--) if (has(k) && !(how === "roll" && parts[k] === "kick")) plays[k] = true;   // never an empty room
    const steps = vary.steps.map((row, k) => (plays[k] ? row : Array(MAX_STEPS).fill(null))), len = [...vary.len], drop = /DROP|LAST|GROOVE/.test(name);
    if (how === "roll") { const k = parts.findIndex((p) => p === "snare" || p === "clap"); if (k >= 0) { const eng = lib.engines.find((e) => e.id === project.tracks[k].engine), n = base.steps[k].find(Boolean)?.n ?? [eng.note]; len[k] = 128; steps[k] = Array.from({ length: 128 }, (_, s) => (s % (s < 64 ? 4 : s < 96 ? 2 : 1) ? null : { v: clean(.25 + (s / 128) * .6), n: [...n], ...(s >= 120 ? { r: 2 } : {}) })); } }
    const kick = parts.indexOf("kick"); if (kick >= 0 && plays[kick] && !drop && name !== "OUTRO") steps[kick] = steps[kick].map((c, s) => (c && s < len[kick] && s % 32 >= 24 && !c.when ? { ...c, when: "no fill" } : c));   // the kick steps back before the next section
    const same = steps.every((r, k) => len[k] === base.len[k] && JSON.stringify(r) === JSON.stringify(base.steps[k])); return { name, bars, pat: same ? null : { len, steps } };
  });
}
