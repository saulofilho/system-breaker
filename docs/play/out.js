// The export room: what to write, how, and the files themselves.
import { usedBy, saveFile } from "../js/files.js"; import { fileName, RATES, BITS } from "../js/bounce.js"; import { starts } from "../js/song.js";
export function exporting(C) {
  const { P, say, sp, pad, two, rows, edit, draw } = C, S = {}, o = { what: "song", rate: 48000, bits: 24, stems: false }; let y = 0, job = null, naming = null, last = "";
  const what = () => (P.song.length ? o.what : "pattern"), near = (l, v, d) => l[Math.min(l.length - 1, Math.max(0, l.indexOf(v) + d))], bars = () => (what() === "song" ? starts(P.song).at(-1) / 16 : Math.ceil(Math.max(...(P.pats[C.pat()]?.len ?? [16])) / 16)), secs = () => (bars() * 240) / P.bpm, clock = (s) => `${Math.floor(s / 60)}:${two(Math.floor(s % 60))}`;
  const files = () => { const pats = what() === "song" ? P.song : [{ pat: C.pat() }], lanes = new Set(what() === "song" ? P.song.flatMap((r) => (r.clips ?? []).map((c) => c.lane)) : []); return 4 + lanes.size + P.tracks.filter((t, k) => !C.quiet(t) && pats.some((r) => !r.mute?.includes(k) && P.pats[r.pat]?.steps[k].some((c) => c))).length; };
  const F = [
    ["NAME", () => (naming !== null ? naming + "_" : P.name), () => { naming = ""; }, "Enter, then type it. The files take this name."],
    ["WHAT", () => (what() === "song" ? "the song" : `pattern ${C.pat() + 1}`), (d) => { if (P.song.length) o.what = o.what === "song" ? "pattern" : "song"; else say("There is no song yet, so this is the pattern."); }, "The song has its lines, audio and rests. The pattern plays once."],
    ["FILES", () => (o.stems ? "the mix and its stems" : "the mix"), () => (o.stems = !o.stems), "Stems: every track, audio lane, the delay and the reverb, in one ZIP. Together they are the mix before the master."],
    ["BITS", () => (o.bits === 32 ? "32, float" : String(o.bits)), (d) => (o.bits = near(BITS, o.bits, d)), "24 suits most programs. 16 is for CDs and small files. 32 keeps everything."],
    ["RATE", () => `${o.rate} Hz`, (d) => (o.rate = near(RATES, o.rate, d)), "48000 for video and most work, 44100 for music releases."],
  ];
  const GO = [["E", "Export audio", () => start("audio")], ["M", "Export MIDI", () => start("midi")], ["S", "Save the project", () => save()], ["L", "Load a project", () => C.pickProject()], ["X", "Stop", () => stop()]];
  function give(name, blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 120000); last = `${name}, ${blob.size < 1e6 ? Math.ceil(blob.size / 1000) + " kB" : (blob.size / 1e6).toFixed(1) + " MB"}`; S.last = { name, blob }; }
  async function start(kind) {
    if (kind === "audio" && (secs() + 20) * (o.bits / 8) * 2 * o.rate * (o.stems ? files() : 1) > 3.9e9) return say("That is more than 4 GB, too much for one file. Choose fewer bits, or the mix alone.");
    if (job) return say("One export at a time. X stops it."); job = { p: 0, kind, t: performance.now() }; const mine = job; say("Getting the sounds ready."); draw();
    try {
      const wait = await C.everyDish(); if (job !== mine) return; const w = (job.w = new Worker(new URL("../js/export-worker.js", import.meta.url), { type: "module" })), over = () => { w.terminate(); if (job === mine) job = null; draw(); };
      w.onmessage = ({ data: m }) => { if (m.progress !== undefined) { mine.p = m.progress; return draw(); } over(); if (m.error) return say("The export stopped: " + m.error); give(m.done.name, m.done.blob); const s = ((performance.now() - mine.t) / 1000).toFixed(1); say(kind === "midi" ? `${m.done.notes} notes written to ${m.done.name}.` : `${m.done.name}: ${clock(m.done.seconds)} of music, made in ${s} s.${m.done.turned ? ` The stems are ${(-m.done.turned).toFixed(1)} dB lower, all alike, so none is cut off.` : ""}`); };
      w.onerror = (e) => { over(); console.error(e.message); say("The export stopped: " + (e.message || "the browser gave no reason")); };
      w.postMessage({ ...C.job(), P: structuredClone(P), dishes: wait, ...o, what: what(), pat: C.pat(), name: P.name, kind }); say(kind === "midi" ? "Writing the notes." : "Exporting. You can go on working and playing.");
    } catch (e) { job = null; console.error(e); say("The export could not start: " + e.message); draw(); }
  }
  const stop = () => { if (!job) return say("Nothing is being exported."); job.w?.terminate(); job = null; say("Export stopped."); draw(); };
  const save = () => { try { give(fileName(P.name) + ".breaker", saveFile(P, C.samples)); say(`${last}. It holds everything, sounds included.`); } catch (e) { say("The project could not be saved: " + e.message); } draw(); };
  S.draw = () => {
    const s = secs(), w = (o.bits / 8) * 2 * o.rate, used = usedBy(P).size, L = [sp("hi", pad("EXPORT", 12)) + sp("e", "Made by the same core you hear, in this browser. Nothing is sent anywhere."), ""]; F.forEach(([l, v], i) => L.push(sp(i === y ? "sel" : "", pad(l, 11)) + " " + sp("hi", pad(v(), 40)))); L.push("", sp("e", pad(F[y][3], 150)), "");
    L.push(sp("e", pad(`${bars()} bars, ${clock(s)} and what rings after.${o.stems ? ` About ${Math.round(((s + 6) * w * files()) / 1e6)} MB in ${files()} files.` : ` About ${Math.max(1, Math.round((s * w) / 1e6))} MB.`}`, 150)), "", GO.map(([k, l]) => sp("e", "[ ") + sp("ac", k) + " " + sp("hi", l) + sp("e", " ]")).join("  "), "");
    const n = job ? Math.round(job.p * 100) : 0; L.push(job ? sp("ac", "█".repeat(n)) + sp("q", "·".repeat(100 - n)) + ` ${String(n).padStart(3)} %` : sp("e", pad(last ? "Last file: " + last : "", 150)), "", sp("ac", "THE FILES"), ...[["WAV", "The mix, or a ZIP with the mix, the mix without the master and one file per stem, all of the same length."], ["MIDI", "The notes as they were played: arpeggios, repeats and chance included. Drums go to channel 10. Knobs and audio are not in it."], [".breaker", `The whole project with its sounds (${used} here), to keep or to open in another browser. This browser may clear what it saved by itself.`]].map(([a, b]) => sp("hi", pad(a, 12)) + sp("e", pad(b, 142))), ...Array(8).fill(""), sp("e", pad("Up, Down Row   Left, Right Change   Enter Name   Space Play   Esc Back", 150)));
    rows("l-out", L);
  };
  S.key = (e, k, ar) => {
    if (naming !== null) { if (k === "enter") { const n = naming.trim(); naming = null; if (n) edit(`project named ${n}`, [[["name"], n]]); } else if (k === "escape") naming = null; else if (k === "backspace") naming = naming.slice(0, -1); else if (e.key.length === 1 && naming.length < 32 && !/[<>&]/.test(e.key)) naming += e.key; draw(); return true; }
    if (ar) { if (ar[1]) y = (y - ar[1] + F.length) % F.length; else if (y) F[y][2](ar[0]); if (y) say(`${F[y][0].toLowerCase()}: ${F[y][1]()}`); draw(); return true; } if (e.repeat) return true; if (k === "enter") { F[y][2](1); draw(); return true; } const g = GO.find((q) => q[0].toLowerCase() === k); if (g) { g[2](); return true; } return false;
  };
  S.down = (cx, cy) => { const r = Math.floor(cy); if (r === 11) { let c = 0; for (const [k, l, f] of GO) { const n = k.length + l.length + 5; if (cx >= c && cx < c + n) { f(); break; } c += n + 2; } } else if (r >= 2 && r < 2 + F.length) { y = r - 2; F[y][2](F[y][2].length && F[y][0] !== "WHAT" ? (F[y][0] === "BITS" && o.bits === 32 ? -2 : F[y][0] === "RATE" && o.rate === 48000 ? -1 : 1) : 1); } draw(); return false; };
  S.busy = () => !!job; return S;
}
