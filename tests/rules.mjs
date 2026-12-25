// What must be true of everything GENERATE writes. Returns the list of what is wrong.
import { SCALES, NOTES, MAX_STEPS } from "../docs/js/project.js"; import { STYLES } from "../docs/js/styles.js";
export const inKey = (g, n) => SCALES[g.scale][1].includes((((n - g.root) % 12) + 12) % 12);
export const plays = (pat, k) => pat.steps[k].slice(0, pat.len[k]).some(Boolean);
export function wrong(g, style) {
  const st = STYLES.find((s) => s.id === style), out = [];
  for (let s = 0; s < 32; s++) if (st.at.includes(s % 16)) { const c = g.pat.steps[0][s]; if (!c || c.when || c.ch || c.v < 0.75) out.push(`no kick at ${s}`); }
  if (g.bpm < st.bpm[0] || g.bpm > st.bpm[1]) out.push("tempo " + g.bpm);
  for (const k of [0, 3, 8]) if (!plays(g.pat, k)) out.push(`track ${k} is empty`);
  if (g.pat.steps.filter((_, k) => plays(g.pat, k)).length < 6) out.push("too few tracks");
  g.pat.steps.forEach((r, k) => { if (r.length !== MAX_STEPS) out.push("row length"); r.forEach((c, s) => { if (!c) return; if (s >= g.pat.len[k]) out.push("a note after the end"); if (!(c.v > 0 && c.v <= 1)) out.push("velocity " + c.v); if (!c.n.length || c.n.length > NOTES || new Set(c.n).size !== c.n.length || c.n.some((n) => !Number.isInteger(n) || n < 12 || n > 115)) out.push(`notes ${c.n} of track ${k}`); if (k > 7 && c.n.some((n) => !inKey(g, n))) out.push(`track ${k} out of key: ${c.n}`); if (c.tie && !r[s - 1] && s) out.push(`track ${k} step ${s} tied to nothing`); }); });
  return out;
}
