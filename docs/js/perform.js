// Playing live: scenes, pads, a performance written down as a song, and notes played by hand written into a pattern. No DOM.
import { BAR, POINTS, PARTS, AUTOS, starts, partAt, knobOf } from "./song.js";
export const SCENES = 16, EVERY = [1, 2, 4];
/** A scene is null or {pat, rest: [tracks]}. A pad moves two knobs; hold: it stays where you leave it. */
export const freshLive = () => ({ scenes: Array(SCENES).fill(null), pads: [{ x: "m.sweep", y: "m.edge", hold: false }, { x: "m.again", y: "m.rlevel", hold: false }], every: 1, now: false });
export function cleanLive(l, tracks, engines, fx, patterns) {
  const o = freshLive(), knob = (k, d) => { const q = typeof k === "string" && knobOf(k, tracks, engines, fx); return q && q.path ? k : d; };
  o.scenes = o.scenes.map((_, i) => { const s = l?.scenes?.[i]; return s && Number.isInteger(s.pat) && s.pat >= 0 && s.pat < patterns ? { pat: s.pat, rest: (Array.isArray(s.rest) ? [...new Set(s.rest)] : []).filter((k) => Number.isInteger(k) && k >= 0 && k < tracks.length).sort((a, b) => a - b) } : null; });
  o.pads = o.pads.map((d, i) => { const q = l?.pads?.[i]; return { x: knob(q?.x, d.x), y: knob(q?.y, d.y), hold: !!q?.hold }; }); o.every = EVERY.includes(l?.every) ? l.every : 1; o.now = !!l?.now; return o;
}
export const maskOf = (list) => list.reduce((m, k) => m | (1 << k), 0) >>> 0, listOf = (mask) => Array.from({ length: 16 }, (_, k) => k).filter((k) => (mask >>> k) & 1);

/** Fewer points for the same line: none is further than `eps` from it (Ramer, Douglas and Peucker). */
export function simplify(pts, eps) {
  if (pts.length < 3) return pts; const keep = new Set([0, pts.length - 1]), todo = [[0, pts.length - 1]];
  while (todo.length) { const [a, b] = todo.pop(), [x0, y0] = pts[a], [x1, y1] = pts[b]; let far = eps, at = -1; for (let i = a + 1; i < b; i++) { const d = Math.abs(pts[i][1] - (y0 + ((y1 - y0) * (pts[i][0] - x0)) / (x1 - x0))); if (d > far) { far = d; at = i; } } if (at > 0) { keep.add(at); todo.push([a, at], [at, b]); } }
  return pts.filter((_, i) => keep.has(i));
}
/** Takes down what the core says it did and how the knobs were moved, and makes a song of it. */
export class Performance {
  constructor() { this.moves = []; this.knobs = new Map(); }
  /** From the core: place, kind (0 a pattern begins, 1 the rests, 2 fills), value, three numbers each. */
  took(m) { for (let i = 0; i + 2 < m.length; i += 3) this.moves.push([m[i], m[i + 1], m[i + 2]]); }
  /** A knob moved to v (0 to 1) at a place; it stood at `was` before. */
  knob(key, place, v, was) { if (!this.knobs.has(key)) this.knobs.set(key, [[-1, was]]); this.knobs.get(key).push([place, v]); }
  /** -> { song, autos, left } for a performance that ended at a place; left: knobs that did not fit. */
  song(end) {
    const bars = Math.max(1, Math.ceil((end - 0.5) / BAR)), last = bars * BAR, state = { pat: 0, mask: 0, fill: 0 }, at = new Map(), rests = [], fills = [];
    for (const [n, kind, v] of this.moves) { if (n >= last) continue; if (kind === 1) rests.push([n, v]); else if (kind === 2) fills.push([n, v]); if (n % BAR === 0 && kind < 2) at.set(n, { ...at.get(n), [kind ? "mask" : "pat"]: v }); }
    const uneven = new Set(); let m0 = 0; for (const [n, v] of rests) { if (n % BAR) listOf(v ^ m0).forEach((k) => uneven.add(k)); m0 = v; }   // these tracks change inside a bar: they get a line of their own
    const free = ~maskOf([...uneven]), rows = []; let from = 0;
    for (const n of [...at.keys()].sort((a, b) => a - b)) { const c = at.get(n), pat = c.pat ?? state.pat, mask = c.mask ?? state.mask, begins = c.pat !== undefined; if (n === 0 || begins || ((mask ^ state.mask) & free)) rows.push({ at: n, pat, mask: (mask & free) >>> 0, on: !begins }); state.pat = pat; state.mask = mask; }
    if (!rows.length || rows[0].at) rows.unshift({ at: 0, pat: state.pat, mask: 0, on: false });
    let song = rows.flatMap((r, i) => { const o = []; let left = ((rows[i + 1]?.at ?? last) - r.at) / BAR; for (let on = r.on; left > 0; on = true) { const n = Math.min(64, left); left -= n; const mute = listOf(r.mask); o.push({ name: `P${String(r.pat + 1).padStart(2, "0")}`, bars: n, pat: r.pat, plain: true, ...(on ? { on: true } : {}), ...(mute.length ? { mute } : {}) }); } return o; }); const all = song.length; song = song.slice(0, PARTS);
    const stop = starts(song).at(-1), lines = new Map(), steps = (list) => { const o = []; let old = null; for (const [n, v] of list) { if (v === old) continue; if (old !== null && n - 1 > o.at(-1)[0]) o.push([n - 1, old]); o.push([n, v]); old = v; } return o; };
    for (const k of uneven) lines.set(`${k}.rest`, steps(rests.map(([n, m]) => [n, (m >>> k) & 1]))); if (fills.some((f) => f[1])) lines.set("m.fill", steps(fills));
    for (const [key, l] of this.knobs) {                          // one value a step, a corner before each move, then only the points that matter
      const by = new Map(); for (const [p, v] of l) by.set(Math.max(0, Math.min(stop - 1, Math.round(p))), v); const o = [], was = l[0][1]; let old = was, seen = -1; for (const [s, v] of [...by].sort((a, b) => a[0] - b[0])) { if (s > 0 && s - 1 > seen) o.push([s - 1, old]); o.push([s, v]); old = v; seen = s; }
      let eps = 0.004, q = simplify(o, eps); while (q.length > POINTS) q = simplify(o, (eps *= 1.6)); if (q.some(([, v]) => v !== was)) lines.set(key, q);
    }
    const autos = [...lines.keys()].slice(0, AUTOS), begin = starts(song); song = song.map((r) => ({ ...r })); for (const key of autos) for (const [s, v] of lines.get(key)) { if (s >= stop) continue; const i = partAt(begin, s), r = song[i]; r.auto ??= {}; (r.auto[key] ??= []).push([s - begin[i], Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000]); }
    return { song, autos, left: lines.size - autos.length + (all > PARTS ? 1 : 0) };
  }
}

/** The steps a note changes: [[step, cell]]. from and to: places in the pattern, with fractions. mono: the track plays one note at a time. */
export function noteCells(row, len, { from, to, note, vel, exact = false, mono = false, max = 4 }) {
  const s = Math.round(from), first = ((s % len) + len) % len, m = exact ? Math.max(-50, Math.min(50, Math.round((from - s) * 100))) : 0, long = Math.max(1, Math.min(len, Math.round(to - from))), out = [];
  const add = (c) => (mono || !c ? [note] : c.n.includes(note) ? c.n : [...c.n, note].slice(-max)), v = Math.round(Math.min(1, Math.max(0.01, vel)) * 100) / 100, old = row[first];
  const cell = { ...(old ?? {}), v: old && !mono ? Math.max(old.v, v) : v, n: add(old) }; delete cell.tie; delete cell.m; if (Math.abs(m) >= 3) cell.m = m; out.push([first, cell]);
  for (let i = 1; i < long; i++) { const at = (first + i) % len, c = row[at]; if (at === first || at < first || (c && !c.tie)) break; out.push([at, { v, n: add(c), tie: true }]); }   // it is held with ties, up to the next note or the end of the pattern
  return out;
}
