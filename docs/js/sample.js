// The sample editor's arithmetic. The original is never changed: an edit is a short recipe ("cut") kept in the project, and render() cooks it.
// No page, no audio context: it runs in a Worker, in the page and in Node.
export const MAX_SECONDS = 60, SLICES = 64, PITCH = 12, STRETCH = [0.25, 4], FITS = [0, 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128], TOP = 0.891, MOST = 5760000;
/** Places (from, to, marks) count samples of the original. to null: its end. fit: how many steps it must last, 0 for off. */
export const raw = () => ({ from: 0, to: null, rev: false, norm: false, gain: 0, fin: 0, fout: 0, pitch: 0, stretch: 1, fit: 0, marks: [] });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), num = (x, a, b, d) => (Number.isFinite(x) ? clamp(x, a, b) : d);
/** Repairs a recipe from a file. null stays null. */
export function cleanCut(c) {
  if (!c || typeof c !== "object") return null; const from = Math.round(num(c.from, 0, 1e8, 0));
  return { from, to: Number.isFinite(c.to) ? Math.round(clamp(c.to, from + 2, 1e8)) : null, rev: !!c.rev, norm: !!c.norm, gain: num(c.gain, -24, 24, 0), fin: num(c.fin, 0, MAX_SECONDS, 0), fout: num(c.fout, 0, MAX_SECONDS, 0), pitch: num(c.pitch, -PITCH, PITCH, 0), stretch: num(c.stretch, ...STRETCH, 1), fit: FITS.includes(c.fit) ? c.fit : 0, marks: [...new Set((Array.isArray(c.marks) ? c.marks : []).filter(Number.isFinite).map((m) => Math.round(clamp(m, 1, 1e8))))].sort((a, b) => a - b).slice(0, SLICES - 1) };
}
/** True when only the slices differ from the original. */
export const isPlain = (c) => !c || (c.from === 0 && c.to === null && !c.rev && !c.norm && !c.gain && !c.fin && !c.fout && !c.pitch && c.stretch === 1 && !c.fit);
export function region(c, len) { const a = clamp(c.from, 0, Math.max(0, len - 2)); return [a, clamp(c.to ?? len, Math.min(len, a + 2), len)]; }
/** How many times longer it gets. A fit that would need more than STRETCH allows stops there. */
export function ratioOf(c, len, rate, bpm) { const [a, b] = region(c, len); return clamp(c.fit ? (c.fit * 15 * rate) / bpm / (b - a) : c.stretch, STRETCH[0], Math.max(STRETCH[0], Math.min(STRETCH[1], MOST / (b - a)))); }
/** What a rendered sample depends on, as text. */
export const keyOf = (id, c, bpm) => `${id}|${c ? JSON.stringify(c) : ""}|${c?.fit ? bpm : ""}`;

/** -> { data, marks: starts of the slices after the first, in the new sound, ratio } */
export function render(src, rate, cut, bpm = 120) {
  const c = cut ?? raw(), [a, b] = region(c, src.length), L = b - a, ratio = ratioOf(c, src.length, rate, bpm), f = 2 ** (c.pitch / 12), n = Math.max(2, Math.round(L * ratio));
  let x = src.subarray(a, b), marks = c.marks.filter((m) => m > a && m < b).map((m) => m - a); if (c.rev) { x = x.slice().reverse(); marks = marks.map((m) => L - m).reverse(); }
  const out = marks.map((m) => Math.round(m * ratio)), S = Math.round(n * f); let y;
  if (S === L) y = x; else {                                      // marks and hits are pinned, so attacks stay sharp and slices start where they should
    const pins = marks.map((m, i) => [m, Math.round(out[i] * f)]), gap = rate * 0.03; for (const h of hits(x, rate, 0.5)) if (h > gap && h < L - gap && pins.every(([m]) => Math.abs(m - h) > gap)) pins.push([h, Math.round((h * S) / L)]);
    y = stretch(x, rate, [[0, 0], ...pins.sort((p, q) => p[0] - q[0]), [L, S]]);
  }
  y = f === 1 ? (y.buffer === src.buffer ? y.slice() : y) : resample(y, f, n);
  let g = 10 ** (c.gain / 20); if (c.norm) { let m = 0; for (let i = 0; i < y.length; i++) { const v = Math.abs(y[i]); if (v > m) m = v; } if (m > 1e-6) g *= TOP / m; } if (g !== 1) for (let i = 0; i < y.length; i++) y[i] *= g;
  const fade = (s, at) => { const k = Math.min(y.length, Math.round(s * rate)); for (let i = 0; i < k; i++) y[at(i)] *= Math.sin(((i / k) * Math.PI) / 2) ** 2; }; fade(c.fin, (i) => i); fade(c.fout, (i) => y.length - 1 - i);
  const seen = new Set(); return { data: y, marks: out.filter((m) => m > 0 && m < y.length && !seen.has(m) && seen.add(m)), ratio };
}
/** Longer or shorter at the same pitch (WSOLA). Each piece between two pins [from, to] begins with exact copies of the original. */
function stretch(x, rate, pins) {
  const out = new Float32Array(pins.at(-1)[1]), H = Math.round(rate * 0.02), R = Math.round(rate * 0.01), J = 64;
  for (let s = 0; s + 1 < pins.length; s++) {
    const [a0, o0] = pins[s], [a1, o1] = pins[s + 1], n = a1 - a0, m = o1 - o0; if (m <= 0) continue;
    for (let i = 0; i < Math.min(H, n, m); i++) out[o0 + i] = x[a0 + i];
    if (n < 2 * H) { for (let i = Math.min(H, n, m); i < Math.min(n, m); i++) out[o0 + i] = x[a0 + i]; const e = Math.min(n, m); if (e < m) for (let i = 0; i < Math.min(J, e); i++) out[o0 + e - 1 - i] *= i / J; }
    else for (let j = 1, prev = a0; j * H < m; j++) {
      const ref = prev + H, lo = a0, hi = a1 - 2 * H, want = clamp(Math.round(a0 + (j * H * n) / m), lo, hi), p = match(x, ref, clamp(want - R, lo, hi), clamp(want + R, lo, hi), H), k = Math.min(H, m - j * H), at = o0 + j * H;
      for (let i = 0; i < k; i++) { const w = i / H; out[at + i] = x[ref + i] * (1 - w) + x[p + i] * w; } prev = p;
    }
    if (a1 < x.length) for (let i = 1; i <= Math.min(J, m, n); i++) { const w = 1 - i / (J + 1); out[o1 - i] = out[o1 - i] * (1 - w) + x[a1 - i] * w; }   // into the next piece without a click
  }
  return out;
}
/** The place between lo and hi that continues the sound at ref best: every 8th first, then around the best one. */
function match(x, ref, lo, hi, H) {
  if (ref >= lo && ref <= hi) return ref; let best = lo, top = -Infinity;
  const score = (p, d) => { let c = 0, e = 1e-9; for (let i = 0; i < H; i += d) { const v = x[p + i]; c += v * x[ref + i]; e += v * v; } return c / Math.sqrt(e); };
  for (let p = lo; p <= hi; p += 8) { const s = score(p, 8); if (s > top) { top = s; best = p; } }
  const mid = best; top = -Infinity; for (let p = Math.max(lo, mid - 8); p <= Math.min(hi, mid + 8); p++) { const s = score(p, 4); if (s > top) { top = s; best = p; } } return best;
}
/** Reads f times faster, with a windowed sinc that keeps what would fold out. */
function resample(x, f, n) {
  const cut = Math.min(1, 1 / f) * 0.95, half = Math.ceil(16 / Math.min(1, 1 / f)), T = half * 2, PH = 512, tab = new Float32Array((PH + 1) * T), out = new Float32Array(n), L = x.length;
  for (let q = 0; q <= PH; q++) { let sum = 0; for (let i = 0; i < T; i++) { const d = i - half + 1 - q / PH, w = Math.abs(d) >= half ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * d) / half), v = (d === 0 ? cut : Math.sin(Math.PI * d * cut) / (Math.PI * d)) * w; tab[q * T + i] = v; sum += v; } for (let i = 0; i < T; i++) tab[q * T + i] /= sum; }
  for (let k = 0; k < n; k++) { const at = k * f, j = Math.floor(at), row = Math.round((at - j) * PH) * T, s = j - half + 1; let v = 0; const i0 = Math.max(0, -s), i1 = Math.min(T, L - s); for (let i = i0; i < i1; i++) v += x[s + i] * tab[row + i]; out[k] = v; } return out;
}

/** Where things are struck: places in samples. sense 0 finds only the clearest, 1 almost any. */
export function hits(x, rate, sense = 0.5) {
  const hop = Math.max(16, Math.round(rate * 0.003)), n = Math.floor(x.length / hop), e = new Float32Array(n), out = []; let top = 0;
  for (let i = 0, last = 0; i < n; i++) { let s = 0; for (let j = i * hop; j < (i + 1) * hop; j++) { const v = x[j], d = v - last; last = v; s += v * v * 0.1 + d * d; } e[i] = Math.sqrt(s / hop); if (e[i] > top) top = e[i]; }
  if (top < 1e-5) return out; const floor = top * 10 ** (-(1 + sense * 2)), need = 2.6 - sense * 1.7, gap = Math.round(0.045 / 0.003); let next = 0;
  for (let i = 0; i < n; i++) {
    if (i < next || e[i] < floor) continue; let was = 0; for (let j = Math.max(0, i - 8); j < i; j++) was += e[j]; was /= Math.max(1, Math.min(8, i)); let peak = e[i]; for (let j = i; j < Math.min(n, i + 3); j++) peak = Math.max(peak, e[j]);
    if (Math.log(peak + floor * 0.3) - Math.log(was + floor * 0.3) < need) continue;
    const a = Math.max(0, (i - 1) * hop), b = Math.min(x.length, (i + 4) * hop); let loud = 0, quiet = 0; for (let j = a; j < b; j++) loud = Math.max(loud, Math.abs(x[j])); for (let j = Math.max(0, a - hop * 2); j < a; j++) quiet = Math.max(quiet, Math.abs(x[j]));
    const line = Math.min(loud * 0.5, quiet * 1.3 + loud * 0.04); let at = a; while (at < b && Math.abs(x[at]) <= line) at++; for (let j = 0; j < hop && at > 0 && Math.abs(x[at - 1]) > quiet * 1.05 + 1e-7 && Math.abs(x[at - 1]) <= Math.abs(x[at]); j++) at--;
    out.push(at); next = i + gap;
  }
  return out;
}
export const parts = (from, to, n) => Array.from({ length: n - 1 }, (_, i) => Math.round(from + ((to - from) * (i + 1)) / n));

/** Slices as steps that play the sound again in time: [[step, slice, timing in % of a step]], and how many steps it lasts. */
export function slicesToSteps(marks, len, rate, bpm, most = 128) {
  const per = (rate * 15) / bpm, out = [], used = new Set(); [0, ...marks].forEach((m, i) => { const t = m / per, s = Math.round(t); if (s >= most || used.has(s)) return; used.add(s); const late = Math.round((t - s) * 100); out.push([s, i, Math.abs(late) < 3 ? 0 : clamp(late, -50, 50)]); });
  return { steps: out, length: clamp(Math.round(len / per / 4) * 4 || 4, 1, most) };
}
/** Highest and lowest in each of `cols` columns between two places. */
export function outline(x, a, b, cols) { const o = new Float32Array(cols * 2), w = (b - a) / cols; for (let c = 0; c < cols; c++) { const i0 = Math.max(0, Math.floor(a + c * w)), i1 = Math.min(x.length, Math.max(i0 + 1, Math.floor(a + (c + 1) * w))), d = Math.max(1, Math.floor((i1 - i0) / 2000)); let lo = 0, hi = 0; for (let i = i0; i < i1; i += d) { const v = x[i]; if (v > hi) hi = v; else if (v < lo) lo = v; } o[c * 2] = hi; o[c * 2 + 1] = -lo; } return o; }
