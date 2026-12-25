// The kit and pattern a new visitor hears. Original; sounds come from the core and from the two samples made below.
import { blank, defaults, MAX_STEPS } from "./project.js"; import { presets } from "./presets.js";
const bars = (s) => [...s.replace(/[ |]/g, "")].map((c) => (c === "." ? null : c === "X" ? 1 : +c / 10));
//  name, short, family, engine, changes to the engine's defaults, level, pan, steps (velocity 1-9, X = full), notes
const KIT = [
  ["KICK", "KCK", 0, "kick", {}, 0.87, 0.5, "X...X...X...X...|X...X...X...X..5"],
  ["SNARE", "SNR", 0, "snare", { snap: 0.75 }, 0.82, 0.5, "...............3|..........3..5.6"],
  ["CLAP", "CLP", 0, "clap", {}, 0.8, 0.47, "....9.......9...|....9.......9..."],
  ["HAT", "HAT", 0, "hat", {}, 0.52, 0.6, "8.5.8.5.8.5.8.55|8.5.8.5.8.5.8565"],
  ["OPEN HAT", "OHT", 0, "hat", { decay: 0.32, tone: 6500 }, 0.47, 0.42, "..8...8...8...8.|..8...8...8...8."],
  ["RIM", "RIM", 0, "snare", { tune: 400, body: 0.035, snap: 0.15, decay: 0.03 }, 0.66, 0.72, "...7..7....7....|...7..7...7..7.."],
  ["TOM", "TOM", 0, "kick", { tune: 60, sweep: 9, sweept: 0.06, decay: 0.3, click: 0.05 }, 0.62, 0.32, "................|............8.79", [[28, 48], [30, 45], [31, 41]]],
  ["SHAKER", "SHK", 0, "hat", { metal: 0, decay: 0.07, tone: 5200 }, 0.38, 0.7, "4365436543654365|4365436543654365"],
  ["ACID", "ACD", 1, "acid", {}, 0.72, 0.5, "8.8X.8.8X.8.88.X|8.8X.8.8X.8X8.88", [[0, 45], [2, 45], [3, 57], [5, 45], [7, 48], [8, 45], [10, 52], [12, 45], [13, 43], [15, 55], [16, 45], [18, 45], [19, 57], [21, 45], [23, 48], [24, 45], [26, 52], [27, 60], [28, 57], [30, 43], [31, 40]]],
  ["SUB", "SUB", 1, "analog", { sub: 1, wave: 0.2, detune: 0, cutoff: 160, res: 0, env: 6, decay: 0.24 }, 0.78, 0.5, "..8...8...8...8.|..8...8...8...8.", [[2, 33], [6, 33], [10, 33], [14, 36], [18, 33], [22, 33], [26, 31], [30, 28]]],
  ["STAB", "STB", 2, "analog", { detune: 16, cutoff: 700, res: 0.35, env: 30, decay: 0.26 }, 0.7, 0.4, "...8......8.....|...8......8..6..", [[3, 69], [10, 67], [19, 69], [26, 72], [29, 71]]],
  ["ARP", "ARP", 2, "analog", { wave: 1, detune: 4, sub: 0, cutoff: 1500, env: 20, decay: 0.12 }, 0.66, 0.68, "................|7.6.7.6.7.6.7.67", [[16, 81], [18, 76], [20, 72], [22, 76], [24, 81], [26, 76], [28, 74], [30, 71], [31, 74]]],
  ["LEAD", "LED", 2, "analog", { wave: 0.6, detune: 12, cutoff: 2600, res: 0.3, env: 12, attack: 0.02, decay: 0.7 }, 0.78, 0.45, "................|........7..7..7.", [[24, 76], [27, 79], [30, 74]]],
  ["PAD", "PAD", 3, "analog", { detune: 14, sub: 0.1, cutoff: 500, res: 0.1, env: 16, attack: 0.5, decay: 4 }, 0.54, 0.5, "7...............|7...............", [[0, [57, 60, 64]], [16, [53, 57, 60]]]],
  ["VOICE", "VOX", 3, "sampler", { decay: 0.7 }, 0.74, 0.34, "..............7.|......7.........", [[14, 57], [22, 60]], "factory-voice"],
  ["NOISE", "NOI", 3, "sampler", { attack: 0.6, decay: 5 }, 0.72, 0.6, "................|7...............", [], "factory-sweep"],
];
const SOUNDS = { RIM: "Wood Block", STAB: "Dub Chord", ARP: "Harmonic Pluck", LEAD: "Glass Lead", PAD: "Choir Pad" };
// The mix: room for the kick at the bottom, the bass and pads ducking under it, space around the rest.
const MIX = { KICK: { drive: 0.12, low: 2 }, SNARE: { room: 0.35, mid: 2, midf: 2200 }, CLAP: { room: 0.5, low: -8 }, HAT: { low: -15, high: 3 }, "OPEN HAT": { low: -15, high: 3, duck: 0.3, room: 0.2 }, RIM: { low: -6, echo: 0.45, room: 0.4 }, TOM: { room: 0.45 }, SHAKER: { low: -15, room: 0.2 },
  ACID: { drive: 0.35, low: -2, high: 3, echo: 0.3, duck: 0.35 }, SUB: { duck: 0.75, high: -15, drive: 0.15 }, STAB: { low: -8, duck: 0.4, echo: 0.55, room: 0.45, chorus: 0.5 }, ARP: { low: -10, echo: 0.6, room: 0.5, duck: 0.25 }, LEAD: { low: -8, high: 3, echo: 0.55, room: 0.55 }, PAD: { low: -10, chorus: 0.7, room: 0.7, duck: 0.7 }, VOICE: { low: -10, echo: 0.65, room: 0.6 }, NOISE: { room: 0.5, duck: 0.6 } };
export function demo(engines, mod, fx) {
  const p = blank(engines, fx), list = presets(engines, mod); p.bpm = 128;
  KIT.forEach(([name, short, fam, engine, ch, level, pan, st, notes = [], sample = null], k) => {
    const e = engines.find((x) => x.id === engine), at = new Map(notes);
    p.pats[0].steps[k] = [...bars(st).map((v, s) => (v === null ? null : { v, n: [at.get(s) ?? e.note].flat() })), ...Array(MAX_STEPS - 32).fill(null)];
    Object.assign(p.tracks[k], { name, short, fam, engine, p: { ...defaults(e), ...ch }, level, pan, sample }); Object.assign(p.tracks[k].fx, MIX[name]);
    const x = list.find((q) => q.name === SOUNDS[name]); if (x) Object.assign(p.tracks[k], { engine: x.engine, p: { ...x.p }, m: structuredClone(x.m), trim: x.trim, pre: x.name });
  });
  Object.assign(p.master, { again: 0.42, etone: 3800, decay: 2.2, rtone: 5500, release: 0.16, glue: 0.35, tape: 0.3, gain: 4 });
  // What a step can do, in the first pattern: ratchets, chance, a slide, a lock, an arpeggio, a track of 12 steps.
  const at = (name) => KIT.findIndex((x) => x[0] === name), S = (name, s, more) => Object.assign(p.pats[0].steps[at(name)][s], more), A = p.pats[0];
  S("HAT", 15, { r: 3 }); S("HAT", 31, { r: 4 }); S("RIM", 22, { ch: 50 }); S("SNARE", 15, { when: "2:2" }); S("SNARE", 29, { m: 12 });
  S("ACID", 8, { tie: true }); S("ACID", 28, { tie: true }); S("ACID", 15, { l: { cutoff: 1400 } }); S("ACID", 27, { l: { cutoff: 2200 } });
  const shk = at("SHAKER"); A.len[shk] = 12; A.steps[shk].fill(null, 12);
  const arp = at("ARP"); Object.assign(p.tracks[arp], { arp: 3, every: 3, oct: 2 }); A.steps[arp].fill(null);
  for (let s = 16; s < 32; s++) A.steps[arp][s] = { v: s % 2 ? 0.55 : 0.7, n: s < 24 ? [69, 72, 76] : [67, 71, 74], ...(s % 8 ? { tie: true } : {}) };
  // The second pattern: the same groove with the kick out and the chords moved, to switch to while it plays.
  const B = structuredClone(A); B.steps[0].forEach((c, s) => { if (c && s % 32) B.steps[0][s] = null; }); B.steps[at("PAD")] = B.steps[at("PAD")].map((c) => c && { ...c, n: c.n.map((x) => x + 5) }); B.steps[arp] = B.steps[arp].map((c, s) => (s < 16 ? structuredClone(A.steps[arp][s + 16]) : c)); p.pats[1] = B;
  return p;
}
export function factory() {
  const rate = 44100, voice = new Float32Array(rate * 0.8), sweep = new Float32Array(rate * 2); let s = 9, a = 0, b = 0;
  const noise = () => ((s = (s * 48271) % 2147483647) / 2147483647) * 2 - 1;
  for (const [f, q, g] of [[700, 0.004, 1], [1150, 0.005, 0.6], [2500, 0.007, 0.25]]) {          // a sung "ah": pulses through three resonances
    const w = (2 * Math.PI * f) / rate, r = Math.exp(-Math.PI * f * q * 12 / rate); let y1 = 0, y2 = 0, ph = 0;
    for (let i = 0; i < voice.length; i++) { ph += (261.6 * (1 + 0.006 * Math.sin((i / rate) * 34))) / rate; let x = 0; if (ph >= 1) { ph -= 1; x = 1; } const y = x + 2 * r * Math.cos(w) * y1 - r * r * y2; y2 = y1; y1 = y; voice[i] += y * g * Math.min(1, i / 900) * Math.min(1, (voice.length - i) / 9000); }
  }
  for (let i = 0; i < sweep.length; i++) { const t = i / sweep.length, g = 0.02 + 0.3 * t * t; a += g * (noise() - a - 0.4 * b); b += g * a; sweep[i] = a * Math.min(1, i / 2000) * Math.min(1, (sweep.length - i) / 3000); }
  const chord = new Float32Array(rate * 2.5);                    // a soft minor ninth, five notes of a few partials each
  [110, 164.81, 220, 261.63, 493.88].forEach((f, j) => { for (let h = 1; h < 7; h++) for (const d of [-1.3, 1.3]) { const w = (2 * Math.PI * (f * h + d * h * 0.4)) / rate; for (let i = 0; i < chord.length; i++) chord[i] += (Math.sin(w * i + j + h) / h ** 1.6) * Math.exp((-i / rate) * (0.12 + h * 0.1)) * Math.min(1, i / 500) * Math.min(1, (chord.length - i) / 8000); } });
  for (const d of [voice, sweep, chord]) { let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] *= 0.8 / m; }
  return new Map([["factory-voice", { name: "voice ah", rate, data: voice }], ["factory-sweep", { name: "noise sweep", rate, data: sweep }], ["factory-chord", { name: "soft chord", rate, data: chord }]]);
}
