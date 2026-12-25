// SYSTEM BREAKER mood board: one 160 x 45 text screen. Cellframe draws frames, controls and windows;
// the parts that move are plain text layers placed on the same cells.
import * as E from "./engine.js";
const { S, ROWS, COLS, TRACKS, cell } = E;
const $ = (id) => document.getElementById(id), app = $("app");
const LV = " ▁▂▃▄▅▆▇█", SUP = ["", "", "²", "³", "⁴"];
const THEMES = [["night-shift", "Night shift"], ["press-f1", "PRESS F1"], ["back-to-1985", "Back to 1985"], ["burn-in", "BURN-IN"], ["cold-case", "COLD CASE"]];
let cur = [8, 0], now = -1, undo = [], buf = null, dirty = true;
const level = Array(ROWS).fill(0), pad = (s, n) => String(s).padEnd(n).slice(0, n), two = (n) => String(n).padStart(2, "0");
const say = (t) => ($("say").textContent = t);

// ---------- fit 160 x 45 cells to the window ----------
function fit() {
  app.style.setProperty("--cf-size", "100px");
  const ratio = app.getBoundingClientRect().width / 160 / 100;                // width of a cell per font pixel
  const byW = innerWidth / 160 / ratio, lh = Math.max(13, Math.floor(Math.min(innerHeight / 45, byW * 1.2 + 0.5)));
  app.style.setProperty("--cf-size", Math.min(byW * 0.998, lh / 1.17).toFixed(3) + "px"); app.style.setProperty("--cf-lh", lh + "px");
  window.Cellframe?.refresh();
}
const layers = {};
function rows(id, list) {                                                     // write only the rows that changed
  const el = $(id), L = (layers[id] ??= []);
  while (el.children.length < list.length) { const d = document.createElement("div"); el.append(d); }
  list.forEach((h, i) => { if (L[i] !== h) { el.children[i].innerHTML = h || " "; L[i] = h; } });
}
// A cell filled n eighths from the bottom (or the top): painted, so rows meet with no gap at any font size.
const fill = (c, n, top) => (n <= 0 ? " " : `<i class="px ${c}${top ? " top" : ""}" style="--n:${Math.min(8, n)}"> </i>`);
const sp = (c, t) => `<i class="${c}">${t}</i>`;

// ---------- pattern ----------
const cells = [], names = [];
function buildSeq() {
  const el = $("l-seq"); let head = " ".repeat(13);
  for (let s = 0; s < COLS; s++) head += (s % 4 ? "   " : pad(`${1 + Math.floor(s / 16)}.${1 + (Math.floor(s / 4) % 4)}`, 3)) + (s % 4 === 3 ? " " : "");
  const h = document.createElement("div"); h.className = "e"; h.textContent = head; el.append(h);
  for (let k = ROWS - 1; k >= 0; k--) {
    const d = document.createElement("div"), n = document.createElement("i"); names[k] = n; d.append(n); cells[k] = [];
    for (let s = 0; s < COLS; s++) { const c = document.createElement("i"); c.textContent = " "; cells[k][s] = c; d.append(c); }
    el.append(d);
  }
}
function glyph(c, s) {
  const gap = s % 4 === 3 ? 2 : 1;
  if (!c) return (s % 4 ? "··" : "∙∙") + " ".repeat(gap);
  const g = LV[Math.max(1, Math.round(c.v * 8))];
  return (c.p < 1 ? "?" : g) + (c.r > 1 ? SUP[c.r] : g) + (c.tie ? "━" : " ").repeat(gap);
}
function put(el, text, cls) { if (el._t !== text) el.firstChild.data = el._t = text; if (el._c !== cls) el.className = el._c = cls; }
function drawSeq() {
  for (let k = 0; k < ROWS; k++) {
    const f = "f" + TRACKS[k][2], m = S.mute[k], sel = cur[0] === k;
    if (!names[k].firstChild) names[k].textContent = " ";
    put(names[k], `${two(k + 1)} ${pad(TRACKS[k][0], 8)}${m ? "m" : " "} `, sel ? "sel" : m ? "off" : f);
    for (let s = 0; s < COLS; s++) {
      const c = S.grid[k][s];
      put(cells[k][s], glyph(c, s), (c ? f + " on" : "q") + (m ? " off" : "") + (now === s ? " now" : "") + (sel && cur[1] === s ? " cur" : ""));
    }
  }
}

// ---------- track ----------
const KN = [["cut", (v) => { const h = E.cutHz(v); return h < 1000 ? Math.round(h) + " Hz" : (h / 1000).toFixed(1) + " kHz"; }], ["res", (v) => Math.round(v * 100) + " %"], ["vol", (v) => (v ? (40 * Math.log10(v)).toFixed(1) : "-inf") + " dB"], ["pan", (v) => { const p = Math.round((v - 0.5) * 200); return p ? (p < 0 ? "L " : "R ") + Math.abs(p) : "centre"; }], ["dly", (v) => Math.round(v * 100) + " %"]];
const KW = 18;
function drawTrack() {
  const k = cur[0], q = S.knob[k], f = "f" + TRACKS[k][2];
  rows("l-eng", [sp("hi", pad(TRACKS[k][0] + (S.mute[k] ? "  (muted)" : ""), 26))]);
  rows("l-knb", KN.map(([p, show]) => {
    const n = Math.round(q[p] * KW * 8), full = Math.floor(n / 8), part = "▏▎▍▌▋▊▉"[(n % 8) - 1] ?? "";
    const bar = p === "pan" ? sp("q", "─".repeat(Math.round(q.pan * (KW - 1)))) + sp(f, "█") + sp("q", "─".repeat(KW - 1 - Math.round(q.pan * (KW - 1)))) : sp(f, "█".repeat(full) + part) + sp("q", "·".repeat(KW - full - (part ? 1 : 0)));
    return bar + show(q[p]).padStart(8);
  }));
  const W = 36, H = 7, fc = E.cutHz(q.cut), Q = 10 ** (q.res * 20 / 20), hs = [];  // the same lowpass the sound goes through
  for (let x = 0; x < W; x++) { const w = (30 * 2 ** ((x / (W - 1)) * 9.3)) / fc, db = -10 * Math.log10((1 - w * w) ** 2 + (w / Q) ** 2); hs.push(Math.max(0, Math.min(H * 8, ((db + 30) / 52) * H * 8))); }
  const out = []; for (let y = H - 1; y >= 0; y--) out.push(hs.map((h) => fill(f, Math.round(h - y * 8))).join(""));
  out.push(sp("e", pad("30 Hz", 14) + pad("500", 17) + "19k")); rows("l-crv", out);
  $("trk").dataset.title = `TRACK ${two(k + 1)}`;
}

// ---------- mixer ----------
const MH = 8;
function drawMix() {
  const out = [], mv = Math.max(...level.map((l, k) => l * S.knob[k].vol));
  for (let y = MH - 1; y >= 0; y--) {
    let r = "";
    for (let k = 0; k < ROWS; k++) { const f = "f" + TRACKS[k][2], h = Math.round(level[k] * S.knob[k].vol * MH * 8 - y * 8); r += fill(f, h) + (Math.round(S.knob[k].vol * (MH - 1)) === y ? sp("hi", "[]") : sp("q", "│ ")) + " "; }
    out.push(r + fill("ac", Math.round(mv * MH * 8 - y * 8)).repeat(3));
  }
  out.push(TRACKS.map((t, k) => sp(cur[0] === k ? "sel" : S.mute[k] ? "off" : "f" + t[2], t[1]) + " ").join("") + sp("hi", "OUT"));
  out.push(TRACKS.map((_, k) => (S.mute[k] ? sp("hi", "[M]") : sp("q", "[m]")) + " ").join("")); rows("l-mix", out);
}

// ---------- sample: the pattern rendered offline ----------
const SW = 46, SL = 8, WH = 4; let peaks = Array(SW).fill(0), picked = -1, bt = 0;
function drawSample() {
  const at = (x) => Math.floor((x * SL) / SW), first = (x) => x === 0 || at(x) !== at(x - 1); let head = "";
  for (let x = 0; x < SW; x++) head += first(x) ? sp(at(x) === picked ? "ac" : "hi", at(x) + 1) : " ";
  const out = [head], cls = (x) => (at(x) === picked ? "ac" : at(x) % 2 ? "f2" : "f0");
  for (let y = 0; y < WH * 2; y++) { const up = y < WH, d = up ? WH - 1 - y : y - WH; out.push(peaks.map((p, x) => fill(cls(x), Math.round(p * WH * 8 - d * 8), !up)).join("")); }
  out.push(buf ? `LENGTH ${sp("hi", buf.duration.toFixed(3) + " s")}   SLICE ${sp("hi", (buf.duration / SL).toFixed(3) + " s")}` : "rendering"); rows("l-smp", out);
}
function rebounce() {
  clearTimeout(bt); bt = setTimeout(async () => {
    buf = await E.bounce(); const d = buf.getChannelData(0), n = Math.floor(d.length / SW); let top = 0;
    peaks = peaks.map((_, x) => { let m = 0; for (let i = x * n; i < (x + 1) * n; i += 3) m = Math.max(m, Math.abs(d[i])); top = Math.max(top, m); return m; }).map((p) => (top ? p / top : 0));
    drawSample();
  }, 350);
}

// ---------- song ----------
function drawSong() {
  const P = [["INTRO", 8, "1001"], ["BUILD", 4, "1101"], ["DROP", 16, "1111"], ["BREAK", 8, "0011"], ["BUILD", 4, "1011"], ["DROP", 16, "1111"], ["BRIDGE", 8, "1010"], ["OUTRO", 8, "1000"]];
  let a = "        ", bar = 1; const fam = ["DRUMS", "BASS", "SYNTHS", "PADS"].map((n, i) => sp("f" + i, pad(n, 8))); let au = sp("e", pad("CUTOFF", 8));
  for (const [n, b, on] of P) {
    const w = b * 2; a += sp("e", "│") + sp("hi", pad(n, w - 1)); fam.forEach((_, i) => (fam[i] += on[i] === "1" ? fill("f" + i, 7).repeat(w - 1) + " " : sp("q", "·".repeat(w - 1)) + " "));
    for (let x = 0; x < w; x++) { const v = n === "BUILD" ? x / w : n === "BREAK" ? 0.25 + 0.2 * Math.sin(x / 2) : n === "OUTRO" ? 1 - x / w : n === "INTRO" ? 0.2 + (x / w) * 0.3 : 0.85; au += fill("ac", 1 + Math.round(v * 7)); } bar += b;
  }
  rows("l-song", [a, ...fam, au]);
}

// ---------- top line ----------
function drawTop() {
  const s = Math.max(0, now), an = E.analyser(); let sc = "▁".repeat(66), pk = 0;
  if (an && E.playing()) { const d = new Float32Array(2048); an.getFloatTimeDomainData(d); sc = ""; for (let i = 0; i < 66; i++) { let m = 0; for (let j = 0; j < 30; j++) m = Math.max(m, Math.abs(d[i * 30 + j])); pk = Math.max(pk, m); sc += LV[1 + Math.min(7, Math.round(Math.sqrt(m) * 8))]; } }
  const n = Math.min(20, Math.round(pk * 20));
  rows("l-top", [`POSITION ${sp("hi", `${1 + Math.floor(s / 16)}.${1 + (Math.floor(s / 4) % 4)}.${1 + (s % 4)}`)}   KEY ${sp("hi", (["A", "A#", "B", "C", "C#"][S.root] + " minor").padEnd(8))}   WAVE ${sp("ac", sc)}   OUT ${sp("ac", "█".repeat(n))}${sp("q", "░".repeat(20 - n))}`]);
}

// ---------- actions ----------
const keep = () => { undo.push([structuredClone(S.grid), S.root]); if (undo.length > 200) undo.shift(); };
function changed() { dirty = true; rebounce(); }
const style = () => document.querySelector("input[name=st]:checked").value;
function generate() { keep(); const seed = +$("seed").value || 0; S.grid = E.generate(style(), seed); changed(); say(`${style()}, seed ${seed}.`); }
function newSeed() { $("seed").value = Math.floor(Math.random() * 1e6); generate(); }
function mutate() { keep(); const root = S.root, g = E.generate(style(), Math.floor(Math.random() * 1e6)), ks = [...Array(ROWS).keys()].sort(() => Math.random() - 0.5).slice(0, 4); S.root = root; for (const k of ks) S.grid[k] = g[k]; changed(); say(`New steps on ${ks.map((k) => TRACKS[k][0].toLowerCase()).join(", ")}. U brings the old ones back.`); }
function back() { if (!undo.length) return say("Nothing to undo."); [S.grid, S.root] = undo.pop(); changed(); say(`Undone. ${undo.length} left.`); }
async function toggle() { E.playing() ? (E.stop(), (now = -1)) : await E.start(); window.Cellframe.set($("b-play"), E.playing() ? "Stop" : "Play"); dirty = true; }
function theme(i) { const [id, n] = THEMES[i]; document.body.dataset.cfTheme = id; window.Cellframe.set($("b-theme"), "Theme: " + n); theme.i = i; try { localStorage.setItem("breaker.theme", id); } catch {} }
function step() { const [k, s] = cur, c = S.grid[k][s]; say(`${TRACKS[k][0]}, step ${s + 1}: ` + (c ? `velocity ${Math.round(c.v * 100)}, ratchet ${c.r}, probability ${Math.round(c.p * 100)} %${c.tie ? ", tied" : ""}` : "off")); dirty = true; }

document.addEventListener("keydown", (e) => {
  if (e.key === "F1") { e.preventDefault(); return $("help").hidden ? window.Cellframe.open($("help")) : window.Cellframe.close($("help")); }
  if (e.key === "F2") { e.preventDefault(); return theme((theme.i + 1) % THEMES.length); }
  if (!$("help").hidden && e.key === "Escape") { e.preventDefault(); return window.Cellframe.close($("help")); }
  if (!$("help").hidden || e.altKey) return;
  if ((e.metaKey || e.ctrlKey) && e.key === "z") { e.preventDefault(); return back(); }
  const t = e.target, field = t.matches("input:not([type=radio])");
  if (e.metaKey || e.ctrlKey || field || (t.matches("button") && "Enter ".includes(e.key)) || (t.matches("input[type=radio]") && (e.key.startsWith("Arrow") || e.key === " "))) return;
  const [k, s] = cur, c = S.grid[k][s], mv = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key], ed = (f) => { if (c) { keep(); f(S.grid[k][s]); changed(); } step(); }, key = e.key.toLowerCase();
  if (mv) { cur = [(k + mv[0] + ROWS) % ROWS, (s + mv[1] + COLS) % COLS]; step(); }
  else if (key === " ") toggle();
  else if (key === "enter") { keep(); S.grid[k][s] = c ? null : cell(); changed(); step(); }
  else if (key === "m") { S.mute[k] = !S.mute[k]; changed(); }
  else if (key === "g") newSeed(); else if (key === "t") mutate(); else if (key === "u") back();
  else if ("1234".includes(key)) ed((c) => (c.r = +key));
  else if (key === "-") ed((c) => (c.v = Math.max(0.1, c.v - 0.1))); else if (key === "=") ed((c) => (c.v = Math.min(1, c.v + 0.1)));
  else if (key === "p") ed((c) => (c.p = c.p < 1 ? 1 : 0.5)); else if (key === "y") ed((c) => (c.tie = !c.tie));
  else return;
  e.preventDefault();
});
const pt = (id, e) => { const b = $(id).getBoundingClientRect(), w = app.getBoundingClientRect().width / 160, h = app.getBoundingClientRect().height / 45; return [(e.clientX - b.left) / w, (e.clientY - b.top) / h]; };
function drag(id, down, move) {
  const el = $(id); let on = false;
  el.addEventListener("pointerdown", (e) => { if (e.button) return; on = down(...pt(id, e)) !== false; if (on) el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", (e) => on && move?.(...pt(id, e)));
  for (const n of ["pointerup", "pointercancel"]) el.addEventListener(n, () => (on = false));
}
const seqAt = (x, y) => { const k = ROWS - Math.floor(y), u = x - 13; if (k < 0 || k >= ROWS) return null; if (u < 0) return [k, -1]; const b = Math.min(7, Math.floor(u / 13)); return [k, b * 4 + Math.min(3, Math.floor((u - b * 13) / 3))]; };
let paint = false;
drag("l-seq", (x, y) => { const p = seqAt(x, y); if (!p) return false; if (p[1] < 0) { if (cur[0] === p[0]) { S.mute[p[0]] = !S.mute[p[0]]; changed(); } cur = [p[0], cur[1]]; dirty = true; return false; } keep(); cur = p; paint = !S.grid[p[0]][p[1]]; S.grid[p[0]][p[1]] = paint ? cell() : null; changed(); step(); },
  (x, y) => { const p = seqAt(x, y); if (!p || p[1] < 0 || (p[0] === cur[0] && p[1] === cur[1])) return; cur = p; if (!!S.grid[p[0]][p[1]] !== paint) S.grid[p[0]][p[1]] = paint ? cell() : null; changed(); step(); });
let kn = 0; const setK = (x) => { S.knob[cur[0]][KN[kn][0]] = Math.max(0, Math.min(1, x / KW)); E.knob(cur[0]); changed(); };
drag("l-knb", (x, y) => { kn = Math.min(4, Math.max(0, Math.floor(y))); setK(x); }, setK);
let fd = 0; const setF = (y) => { S.knob[fd].vol = Math.max(0, Math.min(1, 1 - (y - 0.5) / (MH - 1))); E.knob(fd); changed(); };
drag("l-mix", (x, y) => { fd = Math.floor(x / 4); if (fd >= ROWS) return false; cur = [fd, cur[1]]; dirty = true; if (y >= 9) { S.mute[fd] = !S.mute[fd]; changed(); return false; } if (y >= MH) return false; setF(y); }, (x, y) => setF(y));
drag("l-smp", (x) => { if (!buf) return false; picked = Math.min(SL - 1, Math.floor((Math.floor(x) * SL) / SW)); E.playSlice(buf, picked, SL); drawSample(); return false; });
$("b-play").addEventListener("click", toggle); $("b-gen").addEventListener("click", newSeed); $("b-mut").addEventListener("click", mutate); $("b-undo").addEventListener("click", back);
$("b-theme").addEventListener("click", () => theme((theme.i + 1) % THEMES.length));
$("seed").addEventListener("change", generate); for (const r of document.querySelectorAll("input[name=st]")) r.addEventListener("change", generate);
$("bpm").addEventListener("change", () => { S.bpm = Math.max(60, Math.min(200, +$("bpm").value || 128)); $("bpm").value = S.bpm; E.tempo(); rebounce(); });

function frame() {
  if (E.playing()) { for (const q of E.due()) { now = q.pos; dirty = true; for (const [k, v] of q.hits) level[k] = v; } drawTop(); }
  let mv = false; level.forEach((l, k) => { if (l > 0.004) { level[k] = l * 0.9; mv = true; } });
  if (dirty) { dirty = false; drawSeq(); drawTrack(); drawMix(); if (!E.playing()) drawTop(); } else if (mv) drawMix();
  requestAnimationFrame(frame);
}
$("keys").textContent = " F1 Help  F2 Theme  Space Play  Arrows Move  Enter Step  1-4 Ratchet  - = Velocity  P Probability  Y Tie  M Mute  G Generate  T Mutate  U Undo";
S.grid = E.generate("House", 7); buildSeq(); drawSample(); drawSong(); rebounce(); fit(); addEventListener("resize", fit);
let saved = 0; try { saved = Math.max(0, THEMES.findIndex((t) => t[0] === localStorage.getItem("breaker.theme"))); } catch {}
theme(saved); say("House, seed 7. Press Space to play."); frame();
