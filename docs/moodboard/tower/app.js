// Mood board: one pattern, three looks, a small Web Audio stand-in for the real core.
const ROWS = 16, COLS = 32;
// Floor 1 (index 0) is at the bottom of the building.
const TRACKS = [
  ["KICK", 0], ["SNARE", 0], ["CLAP", 0], ["HAT", 0], ["OPEN HAT", 0], ["RIM", 0], ["TOM", 0], ["SHAKER", 0],
  ["ACID", 1], ["SUB", 1], ["STAB", 2], ["ARP", 2], ["LEAD", 2], ["PAD", 3], ["VOICE", 3], ["NOISE", 3],
];
const LAMP = ["#FFC85A", "#FF6B4A", "#8FD8F2", "#CDEB8B"];
const STYLES = ["House", "Techno", "Acid", "Electro", "Breaks", "Dub"];
const $ = (id) => document.getElementById(id);
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const S = { grid: [], mute: Array(ROWS).fill(false), vol: Array(ROWS).fill(0.75), level: Array(ROWS).fill(0), step: -1, cur: [0, 0], playing: false, dirty: true, root: 0 };
const cell = (v = 0.85, o = {}) => ({ v, p: 1, r: 1, tie: false, n: 0, ...o });

// ---------- generate: rules plus a seed ----------
function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function generate(style, seed) {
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
  S.grid = g; S.dirty = true;
}

// ---------- sound: a stand-in, not the real engine ----------
let ac, out, gains, noiseBuf, next = 0, pos = 0, timer, queue = [];
function audio() {
  if (ac) return;
  ac = new AudioContext();
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
  out = ac.createGain(); out.gain.value = 0.6; out.connect(comp).connect(ac.destination);
  gains = S.vol.map((v) => { const g = ac.createGain(); g.gain.value = v * v * 1.6; g.connect(out); return g; });
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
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
const stepLen = () => 60 / +$("bpm").value / 4;
function schedule() {
  while (next < ac.currentTime + 0.12) {
    const sl = stepLen(), hits = [];
    for (let k = 0; k < ROWS; k++) {
      const c = S.grid[k][pos]; if (!c || S.mute[k] || Math.random() > c.p) continue;
      for (let r = 0; r < c.r; r++) hit(k, c, next + (r * sl) / c.r, sl);
      hits.push([k, c.v]);
    }
    queue.push({ pos, t: next, hits }); next += sl; pos = (pos + 1) % COLS;
  }
}
async function toggle() {
  audio(); await ac.resume(); S.playing = !S.playing; $("play").textContent = S.playing ? "Stop" : "Play";
  clearInterval(timer); queue = [];
  if (S.playing) { pos = 0; next = ac.currentTime + 0.06; timer = setInterval(schedule, 25); schedule(); } else S.step = -1;
  S.dirty = true;
}

// ---------- drawing ----------
function fit(cv) { const d = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); } const x = cv.getContext("2d"); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); return [x, w, h]; }
function geo(w, h, pad = 40, left = 128, top = 10, bot = 10, beat = 8) { const cw = (w - pad * 2 - left - beat * 7) / COLS, rh = (h - top - bot) / ROWS; return { cw, rh, pad, left, top, x: (s) => pad + left + s * cw + Math.floor(s / 4) * beat, y: (k) => top + (ROWS - 1 - k) * rh }; }
function pane(x, c, X, Y, W, H, col, glass, lit) {
  x.fillStyle = glass; x.fillRect(X, Y, W, H);
  if (!c) return;
  const top = Y + H * (1 - c.v) * 0.82;                     // the blind: lower blind, softer hit
  x.globalAlpha = lit; x.fillStyle = col; x.fillRect(X, top, W, Y + H - top);
  if (c.p < 1) { x.save(); x.beginPath(); x.rect(X, top, W, Y + H - top); x.clip(); x.strokeStyle = glass; x.lineWidth = 2.4; for (let i = -H; i < W + H; i += 6) { x.beginPath(); x.moveTo(X + i, Y + H); x.lineTo(X + i + H, Y); x.stroke(); } x.restore(); }
  x.globalAlpha = 1;
  x.fillStyle = glass; for (let i = 1; i < c.r; i++) x.fillRect(X + (W * i) / c.r - 1.25, Y, 2.5, H);
}
const LOOK = {
  tower(cv) {
    const [x, w, h] = fit(cv), G = geo(w, h), wall = css("--wall"), ink = css("--ink"), day = document.documentElement.dataset.time === "day";
    const glass = day ? "#3E5F6C" : "#142830";
    x.fillStyle = wall; x.fillRect(0, 0, w, h);
    for (let k = 0; k < ROWS; k++) {
      const y = G.y(k), col = LAMP[TRACKS[k][1]];
      x.fillStyle = day ? "rgba(60,20,10,.22)" : "rgba(0,0,0,.28)"; x.fillRect(0, y + G.rh - 3, w, 3);
      x.textBaseline = "middle"; x.textAlign = "left"; const fs = Math.min(27, G.rh * 0.68), my = y + G.rh / 2 - 1;
      x.font = `900 ${fs}px "Sofia Sans Extra Condensed"`; x.fillStyle = S.mute[k] ? glass : day ? "#15262E" : col; x.fillText(String(k + 1).padStart(2, "0"), G.pad, my);
      x.font = `800 ${fs}px "Sofia Sans Extra Condensed"`; x.fillStyle = S.mute[k] ? glass : css("--text"); x.fillText(TRACKS[k][0], G.pad + 34, my);
      for (let s = 0; s < COLS; s++) {
        const c = S.grid[k][s], X = G.x(s) + 2, Y = y + 4, W = G.cw - 4, H = G.rh - 11, now = S.step === s;
        pane(x, c, X, Y, W, H, now && c && !S.mute[k] ? "#FFFFFF" : col, now ? (day ? "#6E8F9B" : "#29485A") : glass, S.mute[k] ? 0.16 : 1);
        if (c?.tie && !S.mute[k]) { x.fillStyle = col; x.fillRect(X + W, Y + H * 0.62, G.x(s + 1) + 2 - X - W, H * 0.38); }
      }
    }
    cursor(x, cv, G, css("--text"));
  },
  loom(cv) {
    const [x, w, h] = fit(cv), G = geo(w, h, 34, 104, 26, 26, 8);
    x.fillStyle = "#E9B8A2"; x.fillRect(0, 0, w, h); x.fillStyle = "#4E6E5D";
    for (let i = 0; i < 24; i++) for (const y of [12, h - 12]) { x.beginPath(); x.arc(20 + (i * (w - 40)) / 23, y, 4.5, 0, 7); x.fill(); }
    if (S.step >= 0) { x.fillStyle = "rgba(255,255,255,.4)"; x.fillRect(G.x(S.step), 24, G.cw, h - 48); }
    for (let k = 0; k < ROWS; k++) {
      const y = G.y(k) + G.rh / 2; x.fillStyle = "#3B2620"; x.globalAlpha = S.mute[k] ? 0.35 : 1; x.font = `800 15px Rokkitt`; x.textBaseline = "middle"; x.fillText(TRACKS[k][0].toLowerCase(), G.pad, y);
      for (let s = 0; s < COLS; s++) {
        const c = S.grid[k][s], X = G.x(s) + G.cw / 2, R = Math.min(G.cw, G.rh) * 0.42;
        if (!c) { x.fillStyle = "rgba(59,38,32,.35)"; x.beginPath(); x.arc(X, y, 1.3, 0, 7); x.fill(); continue; }
        x.fillStyle = ["#24382E", "#A3212B", "#1F4E8C", "#5B3A78"][TRACKS[k][1]]; x.strokeStyle = x.fillStyle; x.lineWidth = 1.6;
        if (c.tie) x.fillRect(X, y - 2, G.x(s + 1) + G.cw / 2 - X, 4);
        for (let r = 0; r < c.r; r++) { x.beginPath(); x.arc(X + (r - (c.r - 1) / 2) * R * 0.75, y, (R * (0.45 + c.v * 0.55)) / (c.r > 1 ? 1.9 : 1), 0, 7); c.p < 1 ? x.stroke() : x.fill(); }
      }
    }
    x.globalAlpha = 1; cursor(x, cv, G, "#3B2620");
  },
  glass(cv) {
    const [x, w, h] = fit(cv), G = geo(w, h, 28, 104, 18, 18, 8), on = "#1A2410";
    x.fillStyle = "#B4CC5C"; x.fillRect(0, 0, w, h);
    for (let k = 0; k < ROWS; k++) {
      const y = G.y(k); x.fillStyle = on; x.globalAlpha = S.mute[k] ? 0.3 : 1; x.font = "15px DotGothic16"; x.textBaseline = "middle"; x.fillText(TRACKS[k][0], G.pad, y + G.rh / 2);
      for (let s = 0; s < COLS; s++) {
        const c = S.grid[k][s], n = 4, W = G.cw - 5, H = G.rh - 7, lit = c ? Math.max(1, Math.round(c.v * n)) : 0, X = G.x(s) + 2;
        for (let i = 0; i < n; i++) { x.globalAlpha = i < lit ? (S.mute[k] ? 0.3 : c.p < 1 ? 0.55 : 1) : S.step === s ? 0.28 : 0.08; const Y = y + 3 + H - ((i + 1) * H) / n; for (let r = 0; r < (c?.r ?? 1); r++) x.fillRect(X + (W * r) / (c?.r ?? 1), Y, W / (c?.r ?? 1) - 1.5, H / n - 1.2); }
        if (c?.tie) { x.globalAlpha = 1; x.fillRect(X + W - 1, y + 1 + H, G.x(s + 1) - X - W + 4, 2); }
      }
    }
    x.globalAlpha = 1; cursor(x, cv, G, on);
  },
};
function cursor(x, cv, G, col) { if (document.activeElement !== cv) return; const [k, s] = S.cur; x.strokeStyle = col; x.lineWidth = 2; x.strokeRect(G.x(s), G.y(k) + 1, G.cw, G.rh - 5); }
const GEO = { tower: (w, h) => geo(w, h), loom: (w, h) => geo(w, h, 34, 104, 26, 26, 8), glass: (w, h) => geo(w, h, 28, 104, 18, 18, 8) };

function lifts() {
  const [x, w, h] = fit($("lifts")), cw = w / ROWS;
  x.fillStyle = css("--wall"); x.fillRect(0, 0, w, h);
  for (let k = 0; k < ROWS; k++) {
    const X = k * cw + cw * 0.2, W = cw * 0.6, top = 16, H = h - 62, col = LAMP[TRACKS[k][1]], y = top + (H - 34) * (1 - S.vol[k]);
    x.fillStyle = "#142830"; x.fillRect(X, top, W, H);
    x.fillStyle = col; x.globalAlpha = 0.45; const L = H * S.level[k] * S.vol[k]; x.fillRect(X, top + H - L, W, L); x.globalAlpha = 1;
    x.strokeStyle = "#6F8E92"; x.lineWidth = 1.5; x.beginPath(); x.moveTo(X + W / 2, top); x.lineTo(X + W / 2, y); x.stroke();
    x.fillStyle = "#EAF1EE"; x.fillRect(X + 3, y, W - 6, 34); x.fillStyle = col; x.fillRect(X + 7, y + 5, W / 2 - 8, 24); x.fillRect(X + W / 2 + 1, y + 5, W / 2 - 8, 24);
    x.fillStyle = css("--text"); x.textAlign = "center"; x.textBaseline = "alphabetic"; x.font = '800 20px "Sofia Sans Extra Condensed"'; x.fillText(TRACKS[k][0], X + W / 2, h - 18);
  }
}
function song() {
  const [x, w, h] = fit($("song")), R = rng(9), parts = [["INTRO", 8, 5], ["BUILD", 4, 8], ["DROP", 16, 15], ["BREAK", 8, 4], ["BUILD", 4, 9], ["DROP", 16, 16], ["BRIDGE", 8, 7], ["OUTRO", 8, 4]];
  const total = parts.reduce((a, p) => a + p[1], 0), gap = 10, unit = (w - gap * 7) / total, base = h - 44; let X = 0;
  for (const [name, bars, floors] of parts) {
    const W = bars * unit, fh = (base - 14) / 16, H = floors * fh, n = Math.max(3, Math.round(W / 15)), ww = (W - 12) / n;
    x.fillStyle = css("--wall"); x.fillRect(X, base - H - 6, W, H + 6);
    for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) { x.fillStyle = R() < 0.55 ? LAMP[TRACKS[Math.min(15, Math.round((f / Math.max(1, floors - 1)) * 15))][1]] : "#142830"; x.fillRect(X + 6 + i * ww + 1.5, base - (f + 1) * fh + 2, ww - 3, fh - 5); }
    x.fillStyle = css("--text"); x.textAlign = "left"; x.textBaseline = "alphabetic"; x.font = '800 22px "Sofia Sans Extra Condensed"'; x.fillText(name, X, h - 18);
    if (W > 90) { x.fillStyle = css("--soft"); x.textAlign = "right"; x.fillText(bars + " bars", X + W, h - 18); }
    X += W + gap;
  }
  x.fillStyle = css("--ink"); x.fillRect(0, base, w, 5);
}
function wave() {
  const [x, w, h] = fit($("wave")), R = rng(4), cuts = [0, 0.13, 0.25, 0.375, 0.5, 0.63, 0.75, 0.88, 1], amp = [1, 0.4, 0.85, 0.5, 0.95, 0.35, 0.8, 0.65];
  x.fillStyle = "#0E1E27"; x.fillRect(0, 0, w, h); const mid = h / 2 - 8;
  x.fillStyle = "#1C3A47"; x.fillRect(cuts[4] * w, 0, (cuts[5] - cuts[4]) * w, h - 46);
  for (let i = 0; i < w; i += 2) { const p = i / w, s = cuts.findLastIndex((c) => p >= c), a = (amp[s] ?? 0) * Math.exp(-(p - cuts[s]) * 22) * (0.35 + R() * 0.65) * (mid - 34); x.fillStyle = s === 4 ? "#FFFFFF" : "#8FD8F2"; x.fillRect(i, mid - a, 1.4, a * 2 + 1); }
  x.font = '800 21px "Sofia Sans Extra Condensed"'; x.textBaseline = "alphabetic"; x.textAlign = "left";
  cuts.slice(0, 8).forEach((c, i) => { x.fillStyle = "#FFC85A"; x.fillRect(c * w, 0, 2, h - 46); x.fillText(String(i + 1), c * w + 8, 24); });
  x.fillStyle = "#EAF1EE"; ["SLICE 5 OF 8", "START 1.000 s", "LENGTH 0.260 s", "PITCH +0", "STRETCH 100 %", "FADE 2 ms", "REVERSE OFF"].forEach((t, i) => x.fillText(t, 16 + (i * (w - 32)) / 7, h - 16));
}
const LEG = [["Light on", "the step plays", [cell(1)]], ["Blind", "velocity", [cell(0.25), cell(0.6), cell(1)]], ["Panes", "ratchet, 2 to 4 hits", [cell(1, { r: 2 }), cell(1, { r: 3 }), cell(1, { r: 4 })]], ["Hatched curtain", "it may not play", [cell(1, { p: 0.5 })]],
  ["Light runs on", "tied to the next step", [cell(1, { tie: true }), cell(1)]], ["Plant", "this step changes a knob", [cell(1, { plant: true })]], ["Dark floor", "muted, still readable", [cell(1), null, cell(1)], true], ["Lamp colour", "drums, bass, synths, pads", [0, 1, 2, 3]]];
function legend() {
  if (!$("legend").children.length) for (const l of LEG) { const d = document.createElement("div"); d.innerHTML = `<canvas aria-hidden="true"></canvas><b>${l[0]}</b><span>${l[1]}</span>`; $("legend").append(d); }
  LEG.forEach(([, , cells, dark], i) => {
    const [x, w, h] = fit($("legend").children[i].firstChild); x.fillStyle = css("--wall"); x.fillRect(0, 0, w, h);
    const W = Math.min(54, (w - 30) / cells.length - 10), x0 = (w - cells.length * (W + 10) + 10) / 2;
    cells.forEach((c, j) => { const X = x0 + j * (W + 10), num = typeof c === "number"; pane(x, num ? cell(1) : c, X, 18, W, 58, LAMP[num ? c : 0], "#142830", dark ? 0.16 : 1);
      if (c?.tie) { x.fillStyle = LAMP[0]; x.fillRect(X + W, 54, 10, 22); }
      if (c?.plant) { x.fillStyle = "#2F8F4E"; for (const a of [-0.7, 0, 0.7]) { x.beginPath(); x.ellipse(X + W / 2 + a * 9, 56, 4, 13, a, 0, 7); x.fill(); } x.fillStyle = "#B4442C"; x.fillRect(X + W / 2 - 9, 64, 18, 12); } });
  });
}
function swatches() { $("swatches").innerHTML = [["Night", "#12283B", 1], ["Dusk", "#C9604A"], ["Concrete", "#35565A", 1], ["Glass", "#142830", 1], ["Lamp, drums", LAMP[0]], ["Heater, bass", LAMP[1]], ["Television, synths", LAMP[2]], ["Kitchen, pads", LAMP[3]]].map(([n, c, l]) => `<div style="background:${c};color:${l ? "#EAF1EE" : "#10232C"}">${n}<br>${c}</div>`).join(""); }

// ---------- hands ----------
let paint = null;
function at(cv, e) { const b = cv.getBoundingClientRect(), G = GEO[cv.id](b.width, b.height), X = e.clientX - b.left, Y = e.clientY - b.top, k = ROWS - 1 - Math.floor((Y - G.top) / G.rh); if (k < 0 || k >= ROWS) return null; if (X < G.x(0)) return [k, -1]; for (let s = COLS - 1; s >= 0; s--) if (X >= G.x(s)) return [k, s]; }
function say() { const [k, s] = S.cur, c = S.grid[k][s]; $("read").textContent = `Floor ${k + 1}, ${TRACKS[k][0].toLowerCase()}, step ${s + 1}: ` + (c ? `velocity ${Math.round(c.v * 100)}, ratchet ${c.r}, probability ${Math.round(c.p * 100)} %${c.tie ? ", tied" : ""}` : "off") + (S.mute[k] ? ". Muted" : ""); S.dirty = true; }
for (const id of ["tower", "loom", "glass"]) {
  const cv = $(id);
  cv.addEventListener("pointerdown", (e) => { const p = at(cv, e); if (!p || e.button) return; const [k, s] = p; if (s < 0) { S.mute[k] = !S.mute[k]; S.cur[0] = k; return say(); } paint = !S.grid[k][s]; cv.setPointerCapture(e.pointerId); S.grid[k][s] = paint ? cell() : null; S.cur = [k, s]; say(); });
  cv.addEventListener("pointermove", (e) => { if (paint === null) return; const p = at(cv, e); if (!p || p[1] < 0) return; const [k, s] = p; if (!!S.grid[k][s] !== paint) S.grid[k][s] = paint ? cell() : null; S.cur = p; say(); });
  for (const n of ["pointerup", "pointercancel"]) cv.addEventListener(n, () => (paint = null));
  for (const n of ["focus", "blur"]) cv.addEventListener(n, () => (S.dirty = true));
  cv.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const [k, s] = S.cur, c = S.grid[k][s], mv = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (mv) S.cur = [(k + mv[0] + ROWS) % ROWS, (s + mv[1] + COLS) % COLS];
    else if (e.key === "Enter") S.grid[k][s] = c ? null : cell();
    else if (e.key === " ") toggle();
    else if (e.key === "m") S.mute[k] = !S.mute[k];
    else if (c && "1234".includes(e.key)) c.r = +e.key;
    else if (c && e.key === "-") c.v = Math.max(0.1, c.v - 0.1);
    else if (c && e.key === "=") c.v = Math.min(1, c.v + 0.1);
    else if (c && e.key === "p") c.p = c.p < 1 ? 1 : 0.5;
    else return;
    e.preventDefault(); say();
  });
}
let lift = -1;
function setLift(e) { const b = $("lifts").getBoundingClientRect(); S.vol[lift] = Math.max(0, Math.min(1, 1 - (e.clientY - b.top - 33) / (b.height - 96))); if (ac) gains[lift].gain.setTargetAtTime(S.vol[lift] ** 2 * 1.6, ac.currentTime, 0.01); S.dirty = true; }
$("lifts").addEventListener("pointerdown", (e) => { const b = $("lifts").getBoundingClientRect(); lift = Math.min(15, Math.max(0, Math.floor(((e.clientX - b.left) / b.width) * ROWS))); $("lifts").setPointerCapture(e.pointerId); setLift(e); });
$("lifts").addEventListener("pointermove", (e) => lift >= 0 && setLift(e));
for (const n of ["pointerup", "pointercancel"]) $("lifts").addEventListener(n, () => (lift = -1));
$("play").onclick = toggle;
$("bpm").oninput = () => ($("bpmv").textContent = $("bpm").value);
$("time").onclick = () => { const d = document.documentElement, day = d.dataset.time === "day"; d.dataset.time = day ? "night" : "day"; $("time").textContent = day ? "Day" : "Night"; still(); };
for (const st of STYLES) { const b = document.createElement("button"); b.textContent = st; b.onclick = () => { const seed = Math.floor(Math.random() * 1e6); generate(st, seed); for (const o of $("bells").children) o.setAttribute("aria-pressed", o === b); $("read").textContent = `${st}, seed ${seed}. Press again for another one.`; }; $("bells").append(b); }

function still() { legend(); song(); wave(); S.dirty = true; }
function frame() {
  if (S.playing) {
    while (queue.length && queue[0].t <= ac.currentTime) { const q = queue.shift(); S.step = q.pos; for (const [k, v] of q.hits) S.level[k] = v; S.dirty = true; }
  }
  if (S.level.some((l) => l > 0.01)) { S.level = S.level.map((l) => l * 0.9); S.dirty = true; }
  if (S.dirty) { S.dirty = false; for (const id in LOOK) { const b = $(id).getBoundingClientRect(); if (b.bottom > 0 && b.top < innerHeight) LOOK[id]($(id)); } lifts(); }
  requestAnimationFrame(frame);
}
addEventListener("resize", still); addEventListener("scroll", () => (S.dirty = true), { passive: true });
generate("House", 7); $("bells").children[0].setAttribute("aria-pressed", true);
swatches(); still(); frame();
document.fonts.ready.then(still);
Promise.all(['800 20px "Sofia Sans Extra Condensed"', '900 20px "Sofia Sans Extra Condensed"', "800 15px Rokkitt", "15px DotGothic16"].map((f) => document.fonts.load(f))).then(still);
