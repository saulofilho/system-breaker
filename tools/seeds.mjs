// node tools/seeds.mjs [seeds per style = 24] [first = 1]   Renders 4 bars of each seed in several processes and lists what is silent, clips or stands out in level.
import { fork } from "node:child_process"; import { availableParallelism } from "node:os";
import { STYLES, generateInto } from "../docs/js/generate.js"; import { blank, History } from "../docs/js/project.js"; import { engines, fx, lib, measure } from "../tests/play.mjs"; import { wrong } from "../tests/rules.mjs";
if (process.send) {
  process.on("message", ({ style, seed }) => {
    const h = new History(blank(engines, fx), () => {}), P = h.p; h.edit("x", generateInto(lib, P, 0, style, seed)); const m = measure(P, 0, 64), bad = wrong({ ...P, pat: P.pats[0] }, style); if (m.top > 0.8912510) bad.push("clips " + m.top);
    P.tracks.forEach((t, k) => { if (P.pats[0].steps[k].slice(0, 64).some((c) => c && c.when !== "fill" && !c.ch) && !(m.peaks?.[k] > 0.004)) bad.push(`${t.name} (${t.pre}) is silent: ${m.peaks?.[k]}`); });
    process.send({ style, seed, bad, rms: m.rms, limiter: m.limiter });
  });
} else {
  const n = +(process.argv[2] ?? 24), first = +(process.argv[3] ?? 1), jobs = STYLES.flatMap((s) => Array.from({ length: n }, (_, i) => ({ style: s.id, seed: first + i }))), out = [], t0 = Date.now(), total = jobs.length;
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 3) }, () => new Promise((ok, no) => { const w = fork(process.argv[1]), next = () => { const j = jobs.pop(); j ? w.send(j) : (w.kill(), ok()); }; w.on("message", (r) => { out.push(r); next(); }); w.on("error", no); w.on("exit", (c) => c && no(new Error("a worker died"))); next(); })));
  for (const s of STYLES) { const l = out.filter((r) => r.style === s.id), v = l.map((r) => r.rms).sort((a, b) => a - b), q = (p) => v[Math.floor(p * (v.length - 1))].toFixed(1); console.log(`${s.name.padEnd(9)} level ${q(0)} to ${q(1)} dB, middle ${q(0.5)}   limiter at most ${(20 * Math.log10(Math.min(...l.map((r) => r.limiter)))).toFixed(1)} dB   wrong ${l.filter((r) => r.bad.length).length}`); }
  const bad = out.filter((r) => r.bad.length); for (const r of bad.slice(0, 12)) console.log(`${r.style} ${r.seed}: ${r.bad.slice(0, 3).join("; ")}`); console.log(`${total} seeds, ${bad.length} wrong, ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(bad.length ? 1 : 0);
}
