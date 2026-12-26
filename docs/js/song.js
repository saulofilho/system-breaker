// The song: a list of parts. A part is {name, bars, pat} and, only when set: mute (tracks that rest), auto ({knob: [[step, 0..1], ...]}) and clips (audio).
// Parts that a performance wrote may also have: plain (no fill of their own at the end) and on (the pattern of the part before goes on instead of starting again).
// Everything inside a part counts from the part's own start, so it moves with it. No DOM.
export const BAR = 16, LANES = 4, PARTS = 128, AUTOS = 32, POINTS = 512, CLIPS = 256, LANE_SECONDS = 300;
export const freshLanes = () => Array.from({ length: LANES }, (_, i) => ({ name: "AUDIO " + (i + 1), level: 0.8, pan: 0.5, mute: false, solo: false, echo: 0, room: 0 }));
/** Where each part starts, in steps; the last number is the end of the song. */
export function starts(song) { let n = 0; const o = [0]; for (const r of song) o.push((n += r.bars * BAR)); return o; }
export const partAt = (at, step) => { let i = 0; while (i + 2 < at.length && step >= at[i + 1]) i++; return i; };
/** Reads a knob's name ("8.p.cutoff", "3.fx.room", "3.level", "m.tape"). Null when it is no knob; p is null when the track's engine does not have it now. */
export function knobOf(key, tracks, engines, fx) {
  const [a, b, c, more] = String(key).split("."); if (more !== undefined) return null;
  if (key === "m.fill") return { kind: 6, k: 0, index: 0, p: { id: "fill", label: "FILL", min: 0, max: 1, def: 0, unit: "switch" }, path: null };
  if (a === "m") { const index = fx.master.findIndex((p) => p.id === b && !p.choices && !p.step); return index < 0 || c !== undefined ? null : { kind: 4, k: 0, index, p: fx.master[index], path: ["master", b] }; }
  const k = /^\d{1,2}$/.test(a) ? +a : -1; if (!(k >= 0 && k < tracks.length) || String(k) !== a) return null;
  if (b === "rest" && c === undefined) return { kind: 5, k, index: 0, p: { id: "rest", label: "REST", min: 0, max: 1, def: 0, unit: "switch" }, path: null };
  if (c === undefined) return b === "level" || b === "pan" ? { kind: b === "level" ? 2 : 3, k, index: 0, p: { id: b, label: b.toUpperCase(), min: 0, max: 1, def: b === "pan" ? 0.5 : 0.8, unit: "%" }, path: ["tracks", k, b] } : null;
  if (b === "fx") { const index = fx.strip.findIndex((p) => p.id === c); return index < 0 ? null : { kind: 1, k, index, p: fx.strip[index], path: ["tracks", k, "fx", c] }; }
  if (b !== "p" || !engines.some((e) => e.params.some((p) => p.id === c))) return null;
  const list = engines.find((e) => e.id === tracks[k].engine).params, index = list.findIndex((p) => p.id === c); return { kind: 0, k, index, p: list[index] ?? null, path: ["tracks", k, "p", c] };
}
/** The points of one knob over the whole song: [[step, value, part, index in the part]]. Points past the end of their part are not heard. */
export function pointsOf(song, key, at = starts(song)) { return song.flatMap((r, i) => (r.auto?.[key] ?? []).map(([s, v], j) => [at[i] + s, v, i, j]).filter(([s]) => s < at[i + 1])); }
export function clipsOf(song, at = starts(song)) { return song.flatMap((r, i) => (r.clips ?? []).map((c, j) => ({ ...c, pos: at[i] + c.at, part: i, i: j })).filter((c) => c.at < r.bars * BAR)); }
/** The value a knob has at a step, or null when nothing is drawn. */
export function valueAt(pts, step) { if (!pts.length) return null; let i = 0; while (i + 1 < pts.length && pts[i + 1][0] <= step) i++; const [a, v] = pts[i], n = pts[i + 1]; return step <= a || !n ? v : v + ((n[1] - v) * (step - a)) / (n[0] - a); }
const slim = (r) => { const o = { name: r.name, bars: r.bars, pat: r.pat }; if (r.plain) o.plain = true; if (r.on) o.on = true; if (r.mute?.length) o.mute = r.mute; const a = Object.entries(r.auto ?? {}).filter(([, l]) => l.length); if (a.length) o.auto = Object.fromEntries(a); if (r.clips?.length) o.clips = r.clips; return o; };
export const withPart = (song, i, o) => song.map((r, j) => (j === i ? slim({ ...r, ...o }) : r));
export const flipMute = (song, i, k) => { const m = song[i].mute ?? []; return withPart(song, i, { mute: m.includes(k) ? m.filter((x) => x !== k) : [...m, k].sort((a, b) => a - b) }); };
/** Puts a point at a step of the song, or moves the value of the one that is there. */
export function setPoint(song, key, step, v) { const at = starts(song), i = partAt(at, step), s = Math.round(step - at[i]), old = song[i].auto?.[key] ?? []; return withPart(song, i, { auto: { ...song[i].auto, [key]: [...old.filter((q) => q[0] !== s), [s, Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000]].sort((a, b) => a[0] - b[0]) } }); }
export function dropPoint(song, key, part, j) { return withPart(song, part, { auto: { ...song[part].auto, [key]: song[part].auto[key].filter((_, i) => i !== j) } }); }
export const dropKnob = (song, key) => song.map((r) => (r.auto?.[key] ? slim({ ...r, auto: Object.fromEntries(Object.entries(r.auto).filter(([k]) => k !== key)) }) : r));
/** Puts a clip at a step of the song: it belongs to the part that starts before it. */
export function putClip(song, clip, step) { const at = starts(song), i = partAt(at, Math.max(0, step)), { pos, part, i: _, ...c } = clip; return withPart(song, i, { clips: [...(song[i].clips ?? []), { ...c, at: Math.max(0, step) - at[i] }] }); }
export const dropClip = (song, part, i) => withPart(song, part, { clips: song[part].clips.filter((_, j) => j !== i) });
export const setClip = (song, part, i, o) => withPart(song, part, { clips: song[part].clips.map((c, j) => (j === i ? { ...c, ...o } : c)) });
/** Cuts a clip in two at a step of the song. The two halves play as the whole did. */
export function splitClip(song, clip, step, bpm) { const s = ((step - clip.pos) * 15) / bpm; if (s <= 0.005 || s >= clip.len - 0.005) return null; return putClip(setClip(song, clip.part, clip.i, { len: s, fout: 0 }), { ...clip, from: clip.from + s, len: clip.len - s, fin: 0 }, step); }

const num = (x, lo, hi, d) => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
export const cleanLanes = (l) => freshLanes().map((d, i) => { const t = Array.isArray(l) ? l[i] : null; return { name: String(t?.name ?? d.name).slice(0, 9), level: num(t?.level, 0, 1, d.level), pan: num(t?.pan, 0, 1, d.pan), mute: !!t?.mute, solo: !!t?.solo, echo: num(t?.echo, 0, 1, 0), room: num(t?.room, 0, 1, 0) }; });
export function cleanSong(song, tracks, engines, fx, patterns) {
  let clips = 0; const left = new Map();
  return (Array.isArray(song) ? song : []).slice(0, PARTS).filter((r) => r && typeof r === "object").map((r) => {
    const auto = {}; for (const [key, l] of Object.entries(r.auto && typeof r.auto === "object" ? r.auto : {})) {
      if (!Array.isArray(l) || !knobOf(key, tracks, engines, fx) || (!left.has(key) && left.size >= AUTOS)) continue; const room = left.get(key) ?? POINTS, seen = new Map();
      for (const q of l) if (Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1]) && q[0] >= 0 && q[0] < 64 * BAR) seen.set(Math.round(q[0]), num(q[1], 0, 1, 0)); const pts = [...seen].sort((a, b) => a[0] - b[0]).slice(0, room); left.set(key, room - pts.length); auto[key] = pts;
    }
    const list = (Array.isArray(r.clips) ? r.clips : []).filter((c) => c && typeof c.id === "string" && Number.isFinite(c.len) && c.len > 0).slice(0, CLIPS - clips).map((c) => ({ lane: Math.round(num(c.lane, 0, LANES - 1, 0)), at: num(c.at, 0, 64 * BAR, 0), id: c.id, from: num(c.from, 0, LANE_SECONDS, 0), len: num(c.len, 0.001, LANE_SECONDS, 1), gain: num(c.gain, -24, 24, 0), fin: num(c.fin, 0, 30, 0), fout: num(c.fout, 0, 30, 0) })); clips += list.length;
    return slim({ plain: r.plain === true, on: r.on === true, name: String(r.name ?? "").slice(0, 10), bars: Math.round(num(r.bars, 1, 64, 4)), pat: Math.round(num(r.pat, 0, patterns - 1, 0)), mute: (Array.isArray(r.mute) ? [...new Set(r.mute)] : []).filter((k) => Number.isInteger(k) && k >= 0 && k < tracks.length).sort((a, b) => a - b), auto, clips: list });
  });
}
export const cleanKnobs = (l, song, tracks, engines, fx) => [...new Set([...(Array.isArray(l) ? l : []), ...song.flatMap((r) => Object.keys(r.auto ?? {}))])].filter((k) => knobOf(k, tracks, engines, fx)).slice(0, AUTOS);
