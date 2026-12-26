// The notes the core really played, as a standard MIDI file: one track per track, with the tempo and the names of the parts.
import { partOf } from "./generate.js"; import { starts } from "./song.js";
const PPQ = 480, STEP = PPQ / 4, GM = { kick: 36, snare: 38, clap: 39, hat: 42, open: 46, rim: 37, perc: 56, tom: 45, shaker: 70 };
const big = (n, w) => Array.from({ length: w }, (_, i) => (n >>> (8 * (w - 1 - i))) & 255), vary = (n) => { const o = [n & 127]; while ((n >>>= 7)) o.unshift((n & 127) | 128); return o; };
const chunk = (id, b) => [...id].map((c) => c.charCodeAt(0)).concat(big(b.length, 4), b), words = (type, s) => { const b = [...new TextEncoder().encode(s)]; return [255, type, ...vary(b.length), ...b]; };
const track = (list) => { let at = 0; const o = []; for (const [t, b] of [...list].sort((x, y) => x[0] - y[0] || x[2] - y[2])) { o.push(...vary(t - at), ...b); at = t; } return chunk("MTrk", [...o, 0, 255, 47, 0]); };
/** notes: [{pos, k, note, vel, hold, tie}] in the order they were played -> [{k, note, vel, on, off}] in ticks. */
export function lengths(notes) {
  const out = [], byTrack = Map.groupBy(notes, (n) => n.k);
  for (const [k, l] of byTrack) {
    const places = [...new Set(l.map((n) => n.pos))].sort((a, b) => a - b), open = new Map();
    for (const n of l) { const on = Math.max(0, Math.round(n.pos * STEP)), next = places.find((p) => p > n.pos + 1e-6) ?? Infinity, off = Math.max(on + 1, Math.round((n.hold > 0 ? n.pos + n.hold : Math.min(n.pos + 0.9, next)) * STEP)), was = open.get(n.note); if (n.tie && was && was.off >= on - 1) { was.off = off; continue; } if (was && was.off > on) was.off = Math.max(was.on + 1, on); const o = { k, note: n.note, vel: Math.max(1, Math.round(n.vel * 127)), on, off }; open.set(n.note, o); out.push(o); }
  }
  return out;
}
export function midi(P, notes, song = P.song) {
  const us = Math.round(6e7 / P.bpm), at = starts(song), head = [[0, words(3, "SYSTEM BREAKER"), 0], [0, [255, 81, 3, ...big(us, 3)], 0], [0, [255, 88, 4, 4, 2, 24, 8], 0], ...song.map((r, i) => [at[i] * STEP, words(6, r.name || "PART " + (i + 1)), 0])], all = Map.groupBy(lengths(notes), (n) => n.k), free = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15]; let used = 0;
  const tracks = [...all].sort((a, b) => a[0] - b[0]).map(([k, l]) => { const t = P.tracks[k], drum = t.fam === 0 && new Set(l.map((n) => n.note)).size === 1 ? GM[partOf(t, k)] ?? 56 : 0, ch = drum ? 9 : free[used++ % free.length]; return track([[0, words(3, t.name), 0], ...l.flatMap((n) => [[n.on, [0x90 | ch, drum || n.note, n.vel], 2], [n.off, [0x80 | ch, drum || n.note, 0], 1]])]); });
  return new Uint8Array([...chunk("MThd", [0, 1, ...big(tracks.length + 1, 2), ...big(PPQ, 2)]), track(head), ...tracks].flat());
}
