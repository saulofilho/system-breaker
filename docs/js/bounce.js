// Export: the same core, run as fast as it goes. One pass makes the mix and all its stems. Runs in a Worker, and in Node for the tests.
import { Audio } from "./audio.js"; import { starts, clipsOf } from "./song.js"; import { Wav, zip } from "./files.js"; import { midi } from "./midi.js";
const BLOCK = 128, TAIL = 20, FADE = 0.5; export const RATES = [44100, 48000], BITS = [16, 24, 32];
/** job: {P, engines, mod, fx, wasm (bytes or module), dishes: [what each track plays or null], sources: Map(id, sample), what: "song" | "pattern", pat, rate}. */
export function stage(job, rate = job.rate) {
  const { P, engines, mod, fx } = job, m = job.wasm instanceof WebAssembly.Module ? job.wasm : new WebAssembly.Module(job.wasm), x = new WebAssembly.Instance(m, {}).exports, a = new Audio(engines, null, mod, fx), run = (l) => l.forEach(([f, ...z]) => x["sb_" + f](...z));
  const write = (at, d) => { if (!at) throw new Error("the samples do not fit in 128 MB"); new Float32Array(x.memory.buffer, at, d.length).set(d); };
  x._initialize?.(); x.sb_init(rate); run([["tempo", P.bpm], ...a.masterCmds(P)]);
  P.tracks.forEach((t, k) => { run([...a.trackCmds(t, k), ...a.stripCmds(t, k), ["mix", k, t.level, t.pan, +t.mute, +t.solo], a.arpCmd(t, k)]); const s = job.dishes[k]; if (s?.data.length) { write(x.sb_sample_begin(k, s.data.length), s.data); x.sb_sample_end(k, s.data.length, s.rate); run(a.sliceCmds(k, s.marks)); } });
  P.pats.forEach((q, i) => q && run(a.patCmds(P, i))); let song = P.song;
  if (job.what === "pattern") { song = [{ name: "PATTERN " + (job.pat + 1), bars: Math.min(64, Math.ceil(Math.max(...(P.pats[job.pat]?.len ?? [16])) / 16)), pat: job.pat }]; run([["song", 1], ["song_row", 0, job.pat, song[0].bars, 0, 1, 0]]); }
  else { const ids = [...new Set(clipsOf(P.song).map((c) => c.id))].filter((id) => job.sources.has(id)); ids.forEach((id, i) => { const s = job.sources.get(id), n = s.data.length; const at = x.sb_source_begin(i, n, +!!s.right); write(at, s.data); if (s.right) write(at + n * 4, s.right); x.sb_source_end(i, n, s.rate); }); run([...a.rowCmds(P), ...a.laneCmds(P), ...a.autoCmds(P), ...a.clipCmds(P, (id) => { const i = ids.indexOf(id); return i < 0 ? null : { slot: i, rate: job.sources.get(id).rate }; })]); }
  if (!song.length) throw new Error("there is no song"); run([["seed", a.seedOf(P)]]); return { x, song, seconds: (starts(song).at(-1) * 15) / P.bpm };
}
/** Plays it all. onBlock({sides(i) -> [left, right] of tap i, mix, n}) for each piece; stems and mix start together. onNotes gets what was played. */
export function play(job, { rate = job.rate, taps = false, onBlock, onNotes, onProgress } = {}) {
  const { x, seconds } = stage(job, rate), late = x.sb_latency(), view = (at, n) => new Float32Array(x.memory.buffer, at, n), names = [...Array(22).keys(), -1], ptr = new Map(names.map((i) => [i, [x.sb_tap(i, 0), x.sb_tap(i, 1)]]));
  x.sb_taps(+taps); x.sb_log(+!!onNotes); x.sb_song_play(0); let after = 0, quiet = 0, done = 0, held = null; const limit = TAIL * rate, soft = FADE * rate;
  for (let b = 0; ; b++) {
    x.sb_process(BLOCK); const l = view(x.sb_left(), BLOCK), r = view(x.sb_right(), BLOCK);
    if (onNotes) { const n = x.sb_log_take(), at = view(x.sb_log_at(), n * 6); for (let i = 0; i < n; i++) onNotes({ pos: at[i * 6], k: at[i * 6 + 1], note: at[i * 6 + 2], vel: at[i * 6 + 3], hold: at[i * 6 + 4], tie: at[i * 6 + 5] > 0 }); }
    const over = x.sb_row() === -2; if (over) { after += BLOCK; let top = 0; for (let i = 0; i < BLOCK; i++) top = Math.max(top, Math.abs(l[i]), Math.abs(r[i])); quiet = top < 3e-5 ? quiet + BLOCK : 0; }
    if (onBlock) {                                                // the limiter looks ahead, so the mix comes out late: hold the stems back by as much
      const now = names.map((i) => ptr.get(i).map((p) => (taps ? view(p, BLOCK).slice() : null))), mix = [l.slice(), r.slice()]; const g = after > limit - soft ? Math.max(0, (limit - after) / soft) : 1;
      if (held) { const n = BLOCK, shift = (a, c) => { const o = new Float32Array(n); o.set(a.subarray(late)); o.set(c.subarray(0, late), n - late); if (g < 1) for (let i = 0; i < n; i++) o[i] *= g; return o; }, same = (a) => (g < 1 ? a.map((v) => v * g) : a); onBlock({ n, mix: [shift(held.mix[0], mix[0]), shift(held.mix[1], mix[1])], sides: (i) => held.now[names.indexOf(i)].map(same) }); }
      held = { now, mix };
    }
    done += BLOCK; if (onProgress && b % 256 === 0) onProgress(Math.min(0.99, done / rate / (seconds + 1)));
    if (over && (quiet >= rate * 0.25 || after >= limit)) return done / rate; if (over && !onBlock) return done / rate;
  }
}
export const fileName = (s) => String(s).replace(/[^\w \-+]/g, "").trim().slice(0, 40) || "untitled";
/** -> { name, blob, seconds, turned (dB the stems were lowered, or 0) } */
export function exportAudio(job, onProgress) {
  const { P, rate, bits, stems } = job, base = fileName(job.name), make = () => new Wav(rate, bits), names = [...P.tracks.map((t, k) => `${String(k + 1).padStart(2, "0")} ${fileName(t.name)}`), ...P.lanes.map((t, i) => `${17 + i} ${fileName(t.name)}`), "21 DELAY", "22 REVERB"];
  let gain = 1; for (;;) {
    const mix = make(), dry = stems ? make() : null, parts = stems ? names.map(() => ({ wav: make(), top: 0 })) : []; let top = 0; const peak = (s) => { let m = 0; for (const a of s) for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]); if (v > m) m = v; } return m; }, pile = []; let n = 0;
    const flush = () => { if (!n) return; const one = (get) => [0, 1].map((c) => { const o = new Float32Array(n); let at = 0; for (const p of pile) { o.set(get(p)[c], at); at += p.n; } return o; }); mix.add(one((p) => p.mix)); if (stems) { const d = one((p) => p.dry); top = Math.max(top, peak(d)); dry.add(d, n, gain); parts.forEach((q, i) => { const s = one((p) => p.taps[i]); q.top = Math.max(q.top, peak(s)); q.wav.add(s, n, gain); }); } pile.length = n = 0; };
    const seconds = play(job, { taps: !!stems, onProgress, onBlock: (b) => { pile.push({ n: b.n, mix: b.mix, ...(stems ? { dry: b.sides(-1), taps: names.map((_, i) => b.sides(i)) } : {}) }); n += b.n; if (n >= 32768) flush(); } }); flush();
    const high = Math.max(top, ...parts.map((p) => p.top)); if (stems && bits < 32 && high * gain > 0.999) { gain = 0.98 / high; continue; }   // a stem alone may be louder than the mix: lower all of them alike
    if (!stems) return { name: base + ".wav", blob: mix.blob(), seconds, turned: 0 };
    return { name: base + " stems.zip", blob: zip([mix.entry(`${base}/${base}.wav`), dry.entry(`${base}/no master.wav`), ...parts.flatMap((p, i) => (p.top > 1e-6 ? [p.wav.entry(`${base}/stems/${names[i]}.wav`)] : []))]), seconds, turned: gain < 1 ? 20 * Math.log10(gain) : 0 };
  }
}
export function exportMidi(job) { const notes = []; const { song } = stage(job, 22050); play(job, { rate: 22050, onNotes: (n) => notes.push(n) }); return { name: fileName(job.name) + ".mid", blob: new Blob([midi(job.P, notes, song)], { type: "audio/midi" }), notes: notes.length }; }
