// Stand-in sound and pattern rules for the mood board. The real core is C++ (see PLAN.md).
export const ROWS = 16, COLS = 32;
// name, short name, family (0 drums, 1 bass, 2 synths, 3 pads), cutoff, resonance, level, pan, delay (all 0..1)
export const TRACKS = [
  ["KICK", "KCK", 0, 1, 0, 0.8, 0.5, 0], ["SNARE", "SNR", 0, 1, 0, 0.72, 0.5, 0], ["CLAP", "CLP", 0, 1, 0, 0.7, 0.45, 0.1], ["HAT", "HAT", 0, 1, 0, 0.7, 0.6, 0],
  ["OPEN HAT", "OHT", 0, 1, 0, 0.66, 0.4, 0], ["RIM", "RIM", 0, 1, 0, 0.7, 0.7, 0.4], ["TOM", "TOM", 0, 1, 0, 0.7, 0.35, 0.15], ["SHAKER", "SHK", 0, 1, 0, 0.6, 0.68, 0],
  ["ACID", "ACD", 1, 0.86, 0.35, 0.66, 0.5, 0.18], ["SUB", "SUB", 1, 0.62, 0.1, 0.78, 0.5, 0], ["STAB", "STB", 2, 0.8, 0.2, 0.72, 0.4, 0.5], ["ARP", "ARP", 2, 0.84, 0.2, 0.68, 0.66, 0.45],
  ["LEAD", "LED", 2, 0.85, 0.15, 0.68, 0.45, 0.4], ["PAD", "PAD", 3, 0.7, 0.1, 0.75, 0.5, 0.2], ["VOICE", "VOX", 3, 0.9, 0.1, 0.7, 0.3, 0.55], ["NOISE", "NOI", 3, 0.95, 0.2, 0.62, 0.7, 0.3],
];
export const cell = (v = 0.85, o = {}) => ({ v, p: 1, r: 1, tie: false, n: 0, ...o });
export const S = { grid: [], mute: Array(ROWS).fill(false), knob: TRACKS.map((t) => ({ cut: t[3], res: t[4], vol: t[5], pan: t[6], dly: t[7] })), bpm: 128, root: 0 };
export const cutHz = (c) => 80 * 2 ** (c * 7.8);

function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function generate(style, seed) {
  const R = rng(seed), g = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  const put = (t, s, v, o) => { g[t][s] = cell(v, o); };
  const each = (f) => { for (let s = 0; s < COLS; s++) f(s, s % 16); };
  const broken = style === "Electro" || style === "Breaks", dub = style === "Dub";
  const kick = { Electro: [0, 6, 10], Breaks: [0, 2, 10] }[style] ?? [0, 4, 8, 12];
  const scale = [0, 3, 5, 7, 10, 12], pick = () => scale[Math.floor(R() * scale.length)];
  S.root = Math.floor(R() * 5);
  each((s, b) => {
    if (kick.includes(b)) put(0, s, 1);
    if (broken && (b === 4 || b === 12)) put(1, s, 0.95);
    if (style === "Breaks" && (b === 7 || b === 9) && R() < 0.7) put(1, s, 0.35);
    if (!broken && (b === 4 || b === 12)) put(2, s, 0.8);
    if (b % 4 !== 0 ? R() < (dub ? 0.35 : 0.75) : R() < 0.3) put(3, s, b % 2 ? 0.4 : 0.7, { r: R() < 0.08 ? 2 : 1 });
    if (!broken && b % 4 === 2) put(4, s, 0.75);
    if (R() < 0.09) put(5, s, 0.6, { p: 0.6 });
    if (s >= 28 && R() < 0.5) put(6, s, 0.8, { n: (31 - s) * 2 });
    if (style !== "Acid" && b % 2 === 0 && R() < 0.5) put(7, s, 0.35);
    if (style === "Acid" ? R() < 0.72 : style === "Techno" && R() < 0.3) put(8, s, R() < 0.3 ? 1 : 0.6, { n: pick(), tie: R() < 0.25 });
    if (style !== "Acid" && !kick.includes(b) && R() < (dub ? 0.22 : 0.33)) put(9, s, 0.85, { n: R() < 0.75 ? 0 : 3 });
    if ((dub ? [3, 11] : [3, 6, 11]).includes(b) && style !== "Acid" && R() < 0.75) put(10, s, 0.7);
    if (["House", "Electro"].includes(style) && s >= 16 && R() < 0.45) put(11, s, 0.5, { n: pick() });
    if (s >= 24 && R() < 0.22) put(12, s, 0.65, { n: pick(), r: R() < 0.25 ? 3 : 1 });
  });
  for (let s = 0; s < 8; s++) put(13, s, 0.6, { tie: s < 7 });
  if (R() < 0.7) put(14, 14, 0.6, { p: 0.5 });
  put(15, 30, 0.6, { r: 4 });
  for (const row of g) row.forEach((c, s) => { if (c?.tie && !row[s + 1]) c.tie = false; });
  return g;
}

// ---------- sound: every function below plays into the current context ----------
let ac, gains, noiseBuf, live;
function chain(ctx) {
  ac = ctx;
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
  const out = ac.createGain(); out.gain.value = 0.6; out.connect(comp).connect(ac.destination);
  const dly = ac.createDelay(2), fb = ac.createGain(), tone = ac.createBiquadFilter();
  dly.delayTime.value = (60 / S.bpm) * 0.75; fb.gain.value = 0.45; tone.type = "bandpass"; tone.frequency.value = 1400; tone.Q.value = 0.4;
  dly.connect(tone).connect(fb).connect(dly); tone.connect(out);
  const strips = S.knob.map(() => { const g = ac.createGain(), f = ac.createBiquadFilter(), p = ac.createStereoPanner(), s = ac.createGain(); g.connect(f).connect(p).connect(out); p.connect(s).connect(dly); return { g, f, p, s }; });
  gains = strips.map((s) => s.g);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const c = { ac, gains, noiseBuf, strips, comp, dly };
  strips.forEach((_, k) => setKnobs(c, k)); return c;
}
function setKnobs(c, k) {
  const q = S.knob[k], s = c.strips[k], t = c.ac.currentTime;
  s.g.gain.setTargetAtTime(q.vol ** 2 * 1.6, t, 0.005); s.f.frequency.setTargetAtTime(Math.min(cutHz(q.cut), c.ac.sampleRate * 0.45), t, 0.01);
  s.f.Q.setTargetAtTime(q.res * 20, t, 0.01); s.p.pan.setTargetAtTime(q.pan * 2 - 1, t, 0.01); s.s.gain.setTargetAtTime(q.dly * 0.7, t, 0.01);
}
const use = (c) => ({ ac, gains, noiseBuf } = c);
function env(dest, t, a, len) { const g = ac.createGain(); g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len); g.connect(dest); return g; }
function osc(type, f, t, len, dest, f2, sweep) { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + sweep); o.connect(dest); o.start(t); o.stop(t + len); }
function filt(type, f, q, dest) { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(dest); return b; }
function noise(t, len, a, type, f, q, dest) { const n = ac.createBufferSource(); n.buffer = noiseBuf; n.loop = true; n.connect(filt(type, f, q, env(dest, t, a, len))); n.start(t, Math.random() * 0.5); n.stop(t + len); }
const hz = (n) => 55 * 2 ** ((n + S.root) / 12);
function hit(k, c, t, sl) {
  const g = gains[k], v = c.v;
  if (k === 0) osc("sine", 170, t, 0.4, env(g, t, v, 0.38), 46, 0.07);
  else if (k === 1) { noise(t, 0.17, v * 0.6, "highpass", 1500, 0.5, g); osc("triangle", 210, t, 0.12, env(g, t, v * 0.5, 0.11), 150, 0.08); }
  else if (k === 2) for (const o of [0, 0.011, 0.024]) noise(t + o, o ? 0.16 : 0.03, v * 0.5, "bandpass", 1400, 1.2, g);
  else if (k === 3) noise(t, 0.045, v * 0.4, "highpass", 8000, 1, g);
  else if (k === 4) noise(t, 0.2, v * 0.3, "highpass", 7000, 1, g);
  else if (k === 5) osc("square", 830, t, 0.04, env(g, t, v * 0.2, 0.035));
  else if (k === 6) osc("sine", 95 + c.n * 12, t, 0.25, env(g, t, v * 0.6, 0.24), 70, 0.2);
  else if (k === 7) noise(t, 0.07, v * 0.25, "bandpass", 5500, 2, g);
  else if (k === 8) { const len = c.tie ? sl * 1.9 : sl * 0.95, f = filt("lowpass", 300, 14, env(g, t, 0.3, len)); f.frequency.setValueAtTime(400 + v * 2600, t); f.frequency.exponentialRampToValueAtTime(240, t + 0.2); osc("sawtooth", hz(c.n), t, len, f); }
  else if (k === 9) osc("triangle", hz(c.n), t, 0.22, env(g, t, v * 0.8, 0.21));
  else if (k === 10) { const f = filt("lowpass", 1500, 3, env(g, t, v * 0.17, 0.22)); for (const n of [24, 27, 31, 34]) osc("sawtooth", hz(n), t, 0.22, f); }
  else if (k === 11) osc("square", hz(c.n + 36), t, 0.12, env(g, t, v * 0.13, 0.11));
  else if (k === 12) osc("sawtooth", hz(c.n + 36), t, 0.2, filt("lowpass", 2600, 2, env(g, t, v * 0.16, 0.19)));
  else if (k === 13) { const f = filt("lowpass", 700, 1, env(g, t, v * 0.06, sl * 5)); for (const n of [24, 27, 31]) osc("sawtooth", hz(n) * 1.004, t, sl * 5, f); }
  else if (k === 14) { const e = env(g, t, v * 0.5, 0.4); for (const [f, q] of [[700, 9], [1150, 12]]) osc("sawtooth", hz(24), t, 0.4, filt("bandpass", f, q, e)); }
  else noise(t, 0.09, v * 0.2, "bandpass", 3000, 1, g);
}

const stepLen = () => 60 / S.bpm / 4;
function playStep(pos, t) {
  const sl = stepLen(), hits = [];
  for (let k = 0; k < ROWS; k++) {
    const c = S.grid[k][pos]; if (!c || S.mute[k] || Math.random() > c.p) continue;
    for (let r = 0; r < c.r; r++) hit(k, c, t + (r * sl) / c.r, sl);
    hits.push([k, c.v]);
  }
  return hits;
}
let next = 0, pos = 0, timer = 0, queue = [];
export const analyser = () => live?.an;
export async function start() {
  if (!live) { live = chain(new AudioContext()); live.an = live.ac.createAnalyser(); live.an.fftSize = 2048; live.comp.connect(live.an); }
  await live.ac.resume(); clearInterval(timer); queue = []; pos = 0; next = live.ac.currentTime + 0.06;
  const run = () => { use(live); while (next < live.ac.currentTime + 0.12) { queue.push({ pos, t: next, hits: playStep(pos, next) }); next += stepLen(); pos = (pos + 1) % COLS; } };
  timer = setInterval(run, 25); run();
}
export function stop() { clearInterval(timer); timer = 0; queue = []; }
export const playing = () => timer !== 0;
export function due() { const o = []; while (queue.length && queue[0].t <= live.ac.currentTime) o.push(queue.shift()); return o; }
export function knob(k) { if (live) setKnobs(live, k); }
export function tempo() { if (live) live.dly.delayTime.setTargetAtTime((60 / S.bpm) * 0.75, live.ac.currentTime, 0.05); }
// Render the 32 steps offline: this is what the SAMPLE box draws and plays.
export async function bounce() {
  const sr = 44100, off = new OfflineAudioContext(2, Math.ceil(COLS * stepLen() * sr), sr), c = chain(off);
  for (let s = 0; s < COLS; s++) playStep(s, s * stepLen());
  if (live) use(live);
  return off.startRendering();
}
export async function playSlice(buf, i, n) {
  if (!live) { live = chain(new AudioContext()); live.an = live.ac.createAnalyser(); live.an.fftSize = 2048; live.comp.connect(live.an); }
  await live.ac.resume(); const b = live.ac.createBufferSource(); b.buffer = buf; b.connect(live.comp); b.start(0, (buf.duration * i) / n, buf.duration / n);
}
