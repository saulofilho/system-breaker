// One list of commands, played by the native build (render.cpp) and by the WASM build (core.test.mjs).
import { readFileSync, writeFileSync } from "node:fs";
const { engines, strip, master } = JSON.parse(readFileSync(new URL("../docs/js/params.json", import.meta.url)));
export function script() {
  let seed = 11; const R = () => (seed = (seed * 48271) % 2147483647) / 2147483647, o = [];
  o.push("a 14 30000 44100", "a 15 9000 22050");                            // two samples
  for (let k = 0; k < 16; k++) {
    const e = k < 14 ? [0, 1, 7, 8, 9, 10, 11, 12, 13, 14, 16, 4, 5, 3][k] : k === 14 ? 15 : 6;
    o.push(`e ${k} ${e}`, `m ${k} ${(0.5 + R() * 0.4).toFixed(3)} ${R().toFixed(3)} 0 0`);
    for (let s = 0; s < 32; s++) if (R() < 0.45) {
      const n = engines[e].note, many = R() < 0.2 ? 1 + Math.floor(R() * 4) : 1, pat = R() < 0.3 ? 1 : 0;
      o.push(`s ${pat} ${k} ${s} ${many} ${n + Math.floor(R() * 12)} ${n + 3} ${n + 7} ${n + 12} ${(0.3 + R() * 0.7).toFixed(3)} ${R() < 0.3 ? 1 : 0} ${R() < 0.2 ? 50 : 100} ${R() < 0.2 ? 8 * 2 + 1 + Math.floor(R() * 2) : 0} ${R() < 0.2 ? 1 + Math.floor(R() * 8) : 1} ${R() < 0.3 ? (R() - 0.5).toFixed(3) : 0}`);
      if (R() < 0.3) o.push(`l ${pat} ${k} ${s} ${Math.floor(R() * 8)} ${(R() * 400).toFixed(3)}`);
    }
  }
  o.push("n 0 3 7", "n 0 4 29", "n 1 6 128", "r 13 3 0.6667 2", "r 5 4 0.5 3", "q 5", ...Array.from({ length: 16 }, (_, k) => [`w ${k} 0 ${k % 6} ${k % 2} ${(0.5 + R() * 9).toFixed(3)} ${k % 3 ? 0 : 1} ${Math.floor(R() * 11) - 1} ${(R() * 2 - 1).toFixed(3)}`, `w ${k} 1 ${(k + 3) % 6} 0 5.5 1 8 ${(R() * 0.3).toFixed(3)}`, `v ${k} 0 ${(R() * 0.1 + 0.001).toFixed(4)} ${(R() + 0.02).toFixed(3)} ${Math.floor(R() * 10)} ${(R() * 2 - 1).toFixed(3)}`, `x ${k} ${(0.6 + R() * 0.8).toFixed(3)}`]).flat(), "t 133.7", "play", "b 800");
  for (let i = 0; i < 160; i++) {                                           // turn knobs, mute, solo, change tempo and engines
    const k = Math.floor(R() * 16), x = R();
    if (x < 0.6) o.push(`p ${k} ${Math.floor(R() * 8)} ${(R() * (R() < 0.5 ? 1 : 2000)).toFixed(4)}`);
    else if (x < 0.75) o.push(`m ${k} ${R().toFixed(3)} ${R().toFixed(3)} ${R() < 0.3 ? 1 : 0} ${R() < 0.1 ? 1 : 0}`);
    else if (x < 0.85) o.push(`t ${(80 + R() * 100).toFixed(2)}`);
    else if (x < 0.95) o.push(`g ${k} ${R().toFixed(3)} ${40 + Math.floor(R() * 40)}`);
    else if (x < 0.97) o.push(`c ${Math.floor(R() * 2)}`, `f ${Math.floor(R() * 2)}`);
    else o.push(`e ${k} ${Math.floor(R() * engines.length)}`);
    o.push(`b ${1 + Math.floor(R() * 60)}`);
  }
  const any = (p) => (R() < 0.2 ? p.min : p.min + R() * (p.max - p.min)).toFixed(4);           // the mixer: every knob, on everything
  for (let k = 0; k < 16; k++) strip.forEach((p, i) => R() < 0.6 && o.push(`k ${k} ${i} ${any(p)}`)); master.forEach((p, i) => o.push(`z ${i} ${any(p)}`)); o.push("b 700");
  for (let i = 0; i < 120; i++) { const j = Math.floor(R() * master.length), h = Math.floor(R() * strip.length); o.push(R() < 0.3 ? `z ${j} ${any(master[j])}` : `k ${Math.floor(R() * 16)} ${h} ${any(strip[h])}`, `b ${1 + Math.floor(R() * 30)}`); if (i % 30 === 0) o.push(`t ${(60 + R() * 120).toFixed(2)}`); }
  o.push("stop", "b 1500", "j 3", "y 0 1 1", "y 1 0 2", "y 2 1 1", "t 174", "u 0", "b 2400");
  o.push("h 15 0 0", "h 15 1 2000", "h 15 2 5111", "d 15 3", "e 15 6", "h 14 0 0", "h 14 1 9000", "d 14 2", "e 14 6");                // slices, on both samples
  for (let i = 0; i < 12; i++) o.push(`g ${14 + (i % 2)} 0.9 ${58 + i}`, "b 25");
  o.push("S 0 40000 1 44100", "S 3 30000 0 48000", "L 0 0.8 0.3 0 0 0.4 0.3", "L 2 0.6 0.9 0 0 0 0", "C 0 0 0 1.37 0 40000 0.7 0 0.1", "C 1 2 3 9 500 20000 0.5 0.05 0", "C 2 0 0 20 8000 9000 1.2 0 0", "K 3");   // audio, drawn knobs, stems
  [[0, 2, 1], [0, 5, 0], [1, 7, 8], [2, 3, 0], [3, 4, 0], [4, 0, 13], [4, 0, 5]].forEach(([kind, k, i], j) => { o.push(`A ${j} ${kind} ${k} ${i}`); for (let s = Math.floor(R() * 9); s < 60; s += 1 + Math.floor(R() * 20)) o.push(`P ${j} ${s} ${R().toFixed(3)}`); });
  o.push("N 7", "u 0", "b 500", "p 2 1 700", "t 133", "b 300", "T 1", "b 900", "stop", "b 200", "u 1", "b 700", "stop", "T 0", "b 60");
  o.push("z 14 -0.6", "z 15 0.9", "play", "b 200", "X 1 9 2", "R 258 0", "b 700", "R 4 1", "H 5 0.8 50", "H 11 0.7 62", "b 90", "B 5 1.5", "z 14 0.7", "b 90", "O 5 50", "B 5 0", "b 60", "O 11 62", "X 0 0 1", "b 700", "z 14 0", "b 300", "stop", "R 0 1", "b 60");   // live
  return o;                                    // a song of four bars, to its end
}
if (process.argv[2]) writeFileSync(process.argv[2], script().join("\n") + "\n");
