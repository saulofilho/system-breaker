// Plays a whole project in the WASM core, the way the page does, and measures it.
import { readFileSync } from "node:fs"; import { Audio } from "../docs/js/audio.js"; import { factory } from "../docs/js/demo.js"; import { presets } from "../docs/js/presets.js";
const u = (p) => new URL("../" + p, import.meta.url); export const { engines, mod, ...fx } = JSON.parse(readFileSync(u("docs/js/params.json"))); export const lib = { engines, fx, sounds: presets(engines, mod) };
const wasm = new WebAssembly.Module(readFileSync(u("docs/wasm/breaker.wasm"))), S = factory(), bridge = new Audio(engines, null, mod, fx);
export function core(P) {
  const x = new WebAssembly.Instance(wasm, {}).exports, run = (l) => l.forEach(([f, ...z]) => x["sb_" + f](...z)); x._initialize?.(); x.sb_init(48000); run([["tempo", P.bpm], ...bridge.masterCmds(P)]);
  P.tracks.forEach((t, k) => { const s = S.get(t.sample); run([...bridge.trackCmds(t, k), ...bridge.stripCmds(t, k), ["mix", k, t.level, t.pan, 0, 0], bridge.arpCmd(t, k)]); if (s) { new Float32Array(x.memory.buffer, x.sb_sample_begin(k), s.data.length).set(s.data); x.sb_sample_end(k, s.data.length, s.rate); } });
  P.pats.forEach((q, i) => q && run(bridge.patCmds(P, i))); run([...bridge.rowCmds(P), ...bridge.laneCmds(P), ...bridge.autoCmds(P)]); return x;
}
/** -> { top, rms (dB), peaks of the 16 tracks, limiter (gain) } of `steps` steps of pattern i. */
export function measure(P, i, steps) {
  const x = core(P), peaks = Array(16).fill(0), blocks = Math.ceil((steps * 48000 * 60) / P.bpm / 4 / 128); let top = 0, sum = 0; x.sb_pattern(i); x.sb_play();
  for (let b = 0; b < blocks; b++) { x.sb_process(128); for (const at of [x.sb_left(), x.sb_right()]) for (const v of new Float32Array(x.memory.buffer, at, 128)) { if (!Number.isFinite(v)) return { top: Infinity }; top = Math.max(top, Math.abs(v)); sum += v * v; } for (let k = 0; k < 16; k++) peaks[k] = Math.max(peaks[k], x.sb_peak(k)); }
  return { top, rms: 10 * Math.log10(sum / blocks / 256 + 1e-12), peaks, limiter: x.sb_down(1) };
}
