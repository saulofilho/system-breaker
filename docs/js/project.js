// The project: plain data, changed only through History.edit, so undo, autosave and the core stay in step.
// A step is null, or {v: velocity, n: [notes]} and, only when set: tie, ch (chance %), when, r (ratchet), m (timing, % of a step), l (locks, {parameter: value}).
import { cleanCut } from "./sample.js";
import { cleanSong, cleanLanes, cleanKnobs, freshLanes } from "./song.js"; import { usedBy } from "./files.js"; import { freshLive, cleanLive } from "./perform.js";
export const VERSION = 8, TRACKS = 16, PATTERNS = 64, STEPS = 32, MAX_STEPS = 128, NOTES = 4, LOCKS = 4;
export const WHEN = ["always", "fill", "no fill", ...[2, 3, 4, 8].flatMap((b) => Array.from({ length: b }, (_, a) => `${a + 1}:${b}`))];
export const ARP = { modes: ["off", "up", "down", "up+down", "random", "as written"], every: [["1/4", 4], ["1/8", 2], ["1/8T", 4 / 3], ["1/16", 1], ["1/16T", 2 / 3], ["1/32", 0.5], ["1/64", 0.25]] };
export const SCALES = [["chromatic", [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]], ["major", [0, 2, 4, 5, 7, 9, 11]], ["minor", [0, 2, 3, 5, 7, 8, 10]], ["dorian", [0, 2, 3, 5, 7, 9, 10]], ["phrygian", [0, 1, 3, 5, 7, 8, 10]], ["harm. minor", [0, 2, 3, 5, 7, 8, 11]], ["minor penta", [0, 3, 5, 7, 10]], ["major penta", [0, 2, 4, 7, 9]], ["blues", [0, 3, 5, 6, 7, 10]]];
/** A track's modulation when nothing moves. "to" is "off", "pitch", "volume" or the id of a knob; rate and shape point into "mod" of params.json. */
export const still = () => ({ lfo: [0, 1].map(() => ({ shape: 0, rate: 5, retrig: false, to: "off", amt: 0 })), env: [0, 1].map(() => ({ a: 0.001, d: 0.3, to: "off", amt: 0 })) });
export const SHAPES = 6, RATES = 22, targetsOf = (eng) => ["off", "pitch", "volume", ...eng.params.map((p) => p.id)];
/** The mixer at rest: every effect at zero, the delay, reverb and sidechain ready to use. `fx` is { strip, master } of params.json. */
export const plain = (list) => Object.fromEntries(list.map((p) => [p.id, p.def]));
export const defaults = (eng) => Object.fromEntries(eng.params.map((p) => [p.id, p.def]));
export const emptyPattern = () => ({ len: Array(TRACKS).fill(STEPS), steps: Array.from({ length: TRACKS }, () => Array(MAX_STEPS).fill(null)) });
/** What GENERATE remembers: the style and seed it used last, its chords, how much Mutate moves, which slot is heard and what the other one holds, and the patterns a written song may use again. */
export const fresh = () => ({ style: "house", seed: 0, prog: null, amount: 1, moved: 0, slot: "A", other: null, made: [] });
export function blank(engines, fx) {
  return { v: VERSION, name: "untitled", bpm: 128, master: plain(fx.master), root: 0, scale: 0, gen: fresh(), song: [], lanes: freshLanes(), autos: [], live: freshLive(), pats: Array.from({ length: PATTERNS }, (_, i) => (i ? null : emptyPattern())),
    tracks: Array.from({ length: TRACKS }, (_, k) => ({ name: "TRACK " + (k + 1), short: "T" + String(k + 1).padStart(2, "0"), fam: 0, engine: "kick", p: defaults(engines[0]), level: 0.8, pan: 0.5, mute: false, solo: false, sample: null, arp: 0, every: 3, oct: 1, m: still(), trim: 1, pre: null, fx: plain(fx.strip), keep: false, cut: null })) };
}

// migrations[n] turns a version n project into version n + 1.
const migrations = {
  7: (p) => ({ ...p, v: 8 }),                                     // scenes and pads: load() starts them fresh
  6: (p) => ({ ...p, v: 7 }),                                     // audio lanes and automation: load() starts them empty
  5: (p) => ({ ...p, v: 6 }),                                     // the sample editor: no sample is edited yet
  4: (p) => ({ ...p, v: 5 }),                                     // GENERATE and the song: load() starts them empty
  3: (p) => ({ ...p, v: 4 }),                                     // the mixer: load() puts it at rest
  2: (p) => ({ ...p, v: 3 }),                                     // LFOs, envelopes, trim and preset: load() fills them in
  1: (p) => ({ ...p, v: 2, pats: [{ len: Array(TRACKS).fill(STEPS), steps: p.tracks.map((t) => (Array.isArray(t?.steps) ? t.steps.map((c) => c && { v: c.v, n: [c.n] }) : [])) }] }),
};
const num = (x, lo, hi, d) => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d), int = (x, lo, hi, d) => Math.round(num(x, lo, hi, d));
function cleanStep(c, eng) {
  if (!c || typeof c !== "object") return null; const n = [...new Set((Array.isArray(c.n) ? c.n : []).filter(Number.isFinite).map((x) => int(x, 0, 127, 60)))].slice(0, NOTES), o = { v: num(c.v, 0, 1, 0.85), n: n.length ? n : [eng.note] };
  if (c.tie) o.tie = true; if (Number.isFinite(c.ch) && c.ch < 100) o.ch = int(c.ch, 0, 100, 100); if (WHEN.indexOf(c.when) > 0) o.when = c.when;
  if (c.r > 1) o.r = int(c.r, 1, 8, 1); if (Number.isFinite(c.m) && c.m) o.m = int(c.m, -50, 50, 0);
  const l = eng.params.filter((q) => Number.isFinite(c.l?.[q.id])).slice(0, LOCKS).map((q) => [q.id, num(c.l[q.id], q.min, q.max, q.def)]); if (l.length) o.l = Object.fromEntries(l); return o;
}
function cleanMod(m, eng) {
  const o = still(), to = targetsOf(eng), dest = (x) => (to.includes(x) ? x : "off");
  o.lfo = o.lfo.map((d, i) => { const l = m?.lfo?.[i] ?? d; return { shape: int(l.shape, 0, SHAPES - 1, 0), rate: int(l.rate, 0, RATES - 1, 5), retrig: !!l.retrig, to: dest(l.to), amt: num(l.amt, -1, 1, 0) }; });
  o.env = o.env.map((d, i) => { const v = m?.env?.[i] ?? d; return { a: num(v.a, 0.001, 4, 0.001), d: num(v.d, 0.01, 10, 0.3), to: dest(v.to), amt: num(v.amt, -1, 1, 0) }; }); return o;
}
const cleanFx = (v, list) => Object.fromEntries(list.map((p) => [p.id, p.choices || p.step ? int(v?.[p.id], p.min, p.max, p.def) : num(v?.[p.id], p.min, p.max, p.def)]));
/** Brings any saved project to the current version and repairs values out of range. Throws if it is not a project. */
export function load(raw, engines, fx) {
  let p = structuredClone(raw);
  if (!p || !Number.isInteger(p.v) || !Array.isArray(p.tracks)) throw new Error("not a project");
  if (p.v > VERSION) throw new Error("made by a newer version");
  while (p.v < VERSION) { if (!migrations[p.v]) throw new Error("not a project"); p = migrations[p.v](p); }
  const out = blank(engines, fx); out.master = cleanFx(p.master, fx.master); out.bpm = num(p.bpm, 40, 240, 128); out.root = int(p.root, 0, 11, 0); out.scale = int(p.scale, 0, SCALES.length - 1, 0);
  const enginesOf = (list) => out.tracks.map((_, k) => engines.find((e) => e.id === list[k]?.engine) ?? engines[0]), engs = enginesOf(p.tracks), clean = out.tracks;
  const cleanTracks = (list, es) => clean.map((d, k) => {
    const t = list[k], eng = es[k]; if (!t) return d;
    return { name: String(t.name ?? d.name).slice(0, 8), short: String(t.short ?? d.short).slice(0, 3), fam: int(t.fam, 0, 3, 0), engine: eng.id, p: Object.fromEntries(eng.params.map((q) => [q.id, num(t.p?.[q.id], q.min, q.max, q.def)])),
      level: num(t.level, 0, 1, 0.8), pan: num(t.pan, 0, 1, 0.5), mute: !!t.mute, solo: !!t.solo, sample: typeof t.sample === "string" ? t.sample : null, arp: int(t.arp, 0, ARP.modes.length - 1, 0), every: int(t.every, 0, ARP.every.length - 1, 3), oct: int(t.oct, 1, 4, 1), m: cleanMod(t.m, eng), trim: num(t.trim, 0.05, 8, 1), pre: typeof t.pre === "string" ? t.pre.slice(0, 16) : null, fx: cleanFx(t.fx, fx.strip), keep: !!t.keep, cut: cleanCut(t.cut) };
  });
  const cleanPat = (q, es) => ({ len: es.map((_, k) => int(q.len?.[k], 1, MAX_STEPS, STEPS)), steps: es.map((e, k) => Array.from({ length: MAX_STEPS }, (_, s) => cleanStep(q.steps?.[k]?.[s], e))) });
  out.tracks = cleanTracks(p.tracks, engs);
  out.pats = out.pats.map((d, i) => { const q = p.pats?.[i]; return q && typeof q === "object" ? cleanPat(q, engs) : d; });
  const about = (g) => ({ style: typeof g?.style === "string" ? g.style.slice(0, 16) : "house", seed: int(g?.seed, 0, 9999, 0), prog: Array.isArray(g?.prog) && g.prog.length === 4 ? g.prog.map((x) => int(x, 0, 11, 0)) : null, moved: int(g?.moved, 0, 9999, 0) });
  const g = p.gen, o = g?.other; out.gen = { ...fresh(), ...about(g), amount: int(g?.amount, 0, 2, 1), slot: g?.slot === "B" ? "B" : "A", made: Array.isArray(g?.made) ? [...new Set(g.made.map((x) => int(x, 0, PATTERNS - 1, 0)))] : [] };
  if (o && Array.isArray(o.tracks) && o.pat) { const es = enginesOf(o.tracks); out.gen.other = { ...about(o), at: int(o.at, 0, PATTERNS - 1, 0), bpm: num(o.bpm, 40, 240, 128), root: int(o.root, 0, 11, 0), scale: int(o.scale, 0, SCALES.length - 1, 0), master: cleanFx(o.master, fx.master), tracks: cleanTracks(o.tracks, es), pat: cleanPat(o.pat, es) }; }
  out.name = typeof p.name === "string" && p.name.trim() ? p.name.replace(/[<>&]/g, "").slice(0, 32) : "untitled"; out.lanes = cleanLanes(p.lanes); out.song = cleanSong(p.song, out.tracks, engines, fx, PATTERNS); out.autos = cleanKnobs(p.autos, out.song, out.tracks, engines, fx);
  out.live = cleanLive(p.live, out.tracks, engines, fx, PATTERNS);
  return out;
}
export const isEmpty = (pat) => !pat || pat.steps.every((t) => t.every((c) => !c));

const get = (o, path) => path.reduce((x, k) => x[k], o);
const put = (o, path, v) => { get(o, path.slice(0, -1))[path.at(-1)] = v; };
/** Every change is a list of [path, new value]. `merge`: edits with the same key become one undo step. */
export class History {
  constructor(project, onChange, max = 2000) { this.p = project; this.on = onChange; this.max = max; this.done = []; this.undone = []; }
  edit(label, changes, merge = null) {
    const list = [], top = this.done.at(-1);                      // one at a time: a later change may live inside an earlier one
    for (const [path, to] of changes) { const from = get(this.p, path); if (from === to) continue; put(this.p, path, to); list.push({ path, from, to }); }
    if (!list.length) return;
    if (merge !== null && top?.merge === merge && !this.undone.length) {
      for (const c of list) { const same = top.list.find((x) => x.path.join() === c.path.join()); same ? (same.to = c.to) : top.list.push(c); } top.label = label;
    } else { this.done.push({ label, list, merge }); if (this.done.length > this.max) this.done.shift(); }
    this.undone = []; for (const c of list) this.on(c.path);
  }
  undo() { const e = this.done.pop(); if (!e) return null; for (const c of [...e.list].reverse()) { put(this.p, c.path, c.from); this.on(c.path); } this.undone.push(e); e.merge = null; return e.label; }
  redo() { const e = this.undone.pop(); if (!e) return null; for (const c of e.list) { put(this.p, c.path, c.to); this.on(c.path); } this.done.push(e); return e.label; }
}

// ---------- autosave: IndexedDB in this browser ----------
const open = () => new Promise((ok, no) => { const r = indexedDB.open("system-breaker", 1); r.onupgradeneeded = () => { r.result.createObjectStore("project"); r.result.createObjectStore("samples"); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function tx(stores, mode, f) { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction(stores, mode); let out; f(t, (v) => (out = v)); t.oncomplete = () => ok(out); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } }
export const saveProject = (p) => tx(["project"], "readwrite", (t) => t.objectStore("project").put(JSON.parse(JSON.stringify(p)), "current"));
export const saveSample = (id, s) => tx(["samples"], "readwrite", (t) => t.objectStore("samples").put(s, id));
/** Saving again over a project of an older version keeps the older one as "before". */
export const keepOld = (p) => tx(["project"], "readwrite", (t) => t.objectStore("project").put(p, "before"));
/** -> {project, samples: Map}; samples no track, slot or clip uses any more are deleted here, when no undo can need them. */
export function restore() {
  return tx(["project", "samples"], "readwrite", (t, out) => {
    const samples = new Map(), r = t.objectStore("project").get("current");
    r.onsuccess = () => {
      const project = r.result ?? null, used = usedBy(project); out({ project, samples });
      const c = t.objectStore("samples").openCursor(); c.onsuccess = () => { const cur = c.result; if (!cur) return; used.has(cur.key) ? samples.set(cur.key, cur.value) : project && cur.delete(); cur.continue(); };
    };
  });
}
