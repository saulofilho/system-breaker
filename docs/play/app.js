// The studio's screen: 160 x 45 text cells. Cellframe draws the frames and controls; the layers here draw what moves.
import { History, load, blank, defaults, restore, saveProject, saveSample, TRACKS, STEPS } from "../js/project.js";
import { demo, factory } from "../js/demo.js";
import { Audio } from "../js/audio.js";
const $ = (id) => document.getElementById(id), app = $("app"), CF = () => window.Cellframe;
const url = (p) => new URL(p, import.meta.url);
const say = (t) => ($("say").textContent = t), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const LV = " ▁▂▃▄▅▆▇█", NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"], noteName = (n) => NOTES[n % 12] + (Math.floor(n / 12) - 1);
const THEMES = [["night-shift", "Night shift"], ["press-f1", "PRESS F1"], ["back-to-1985", "Back to 1985"], ["burn-in", "BURN-IN"], ["cold-case", "COLD CASE"]];
const [{ engines }, bytes] = await Promise.all([fetch(url("../js/params.json")).then((r) => r.json()), fetch(url("../wasm/breaker.wasm")).then((r) => r.arrayBuffer())]);
const audio = new Audio(engines, bytes), samples = factory(), engOf = (t) => engines.find((e) => e.id === t.engine);

// ---------- project ----------
let first = demo(engines), greeting = "Press Space to play.", canSave = true;
try { const r = await restore(); if (r.project) { first = load(r.project, engines); greeting = "Your work is back. " + greeting; } for (const [id, s] of r.samples) samples.set(id, s); }
catch (e) { console.warn(e); canSave = e.message !== "made by a newer version"; greeting = canSave ? "The saved project could not be read, so this is the demo." : "The saved project was made by a newer version. Changes here are not saved."; }
let cur = [8, 0], par = 0, now = -1, dirty = true, hitDirty = true, gesture = 0, saveT = 0, savedAt = null;
const level = new Float32Array(TRACKS), H = new History(first, changed), P = H.p, T = () => P.tracks[cur[0]];
const mixCmd = (k) => ["mix", k, P.tracks[k].level, P.tracks[k].pan, +P.tracks[k].mute, +P.tracks[k].solo];
const stepCmd = (k, s) => { const c = P.tracks[k].steps[s]; return ["step", k, s, c ? 1 : 0, c?.v ?? 0, c?.n ?? 60]; };
const setSample = (k) => audio.sample(k, samples.get(P.tracks[k].sample));
function changed(path) {
  const [root, k, what, x] = path; dirty = true;
  if (root === "bpm") { audio.send(["tempo", P.bpm]); $("bpm").value = P.bpm; }
  else if (what === "steps") audio.send(stepCmd(k, x));
  else if (what === "engine" || (what === "p" && x === undefined)) { audio.send(...audio.trackCmds(P.tracks[k], k)); hitDirty = true; }
  else if (what === "p") { audio.send(["param", k, engOf(P.tracks[k]).params.findIndex((p) => p.id === x), P.tracks[k].p[x]]); hitDirty = true; }
  else if (what === "sample") { setSample(k); hitDirty = true; }
  else if (["level", "pan", "mute", "solo"].includes(what)) audio.send(mixCmd(k));
  clearTimeout(saveT); saveT = setTimeout(save, 500);
}
async function save() { clearTimeout(saveT); saveT = 0; if (!canSave) return; try { await saveProject(P); savedAt = new Date(); } catch (e) { console.warn(e); canSave = false; say("This browser does not let the page keep your work."); } dirty = true; }
addEventListener("visibilitychange", () => document.hidden && saveT && save()); addEventListener("pagehide", () => saveT && save());
function everything() {
  audio.send(["length", STEPS], ["tempo", P.bpm]);
  for (let k = 0; k < TRACKS; k++) { audio.send(...audio.trackCmds(P.tracks[k], k), mixCmd(k), ...P.tracks[k].steps.map((_, s) => stepCmd(k, s))); setSample(k); }
}
const sound = () => audio.start(everything).then(() => true, (e) => { console.error(e); say("The sound could not start: " + e.message); return false; });

// ---------- text layers ----------
const layers = {}, esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]), pad = (s, n) => String(s).padEnd(n).slice(0, n), two = (n) => String(n).padStart(2, "0");
const sp = (c, t) => `<i class="${c}">${t}</i>`, fill = (c, n, top) => (n <= 0 ? " " : `<i class="px ${c}${top ? " top" : ""}" style="--n:${Math.min(8, n)}"> </i>`);
function rows(id, list) { const el = $(id), L = (layers[id] ??= []); while (el.children.length < list.length) el.append(document.createElement("div")); list.forEach((h, i) => { if (L[i] !== h) { el.children[i].innerHTML = h || " "; L[i] = h; } }); }
function fit() {
  app.style.setProperty("--cf-size", "100px"); const ratio = app.getBoundingClientRect().width / 16000, w = Math.max(1180, innerWidth) / 160 / ratio, lh = Math.max(14, Math.floor(Math.min(innerHeight / 45, w * 1.2 + 0.5)));
  app.style.setProperty("--cf-size", Math.min(w * 0.998, lh / 1.17).toFixed(3) + "px"); app.style.setProperty("--cf-lh", lh + "px"); CF()?.refresh();
}
const cells = [], names = [];
function buildSeq() {
  const el = $("l-seq"), h = document.createElement("div"); h.className = "e"; h.textContent = " ".repeat(13);
  for (let s = 0; s < STEPS; s++) h.textContent += (s % 4 ? "   " : pad(`${1 + Math.floor(s / 16)}.${1 + (Math.floor(s / 4) % 4)}`, 3)) + (s % 4 === 3 ? " " : ""); el.append(h);
  for (let k = TRACKS - 1; k >= 0; k--) { const d = document.createElement("div"), mk = () => { const i = document.createElement("i"); i.textContent = " "; d.append(i); return i; }; names[k] = mk(); cells[k] = Array.from({ length: STEPS }, mk); el.append(d); }
}
function put(el, text, cls) { if (el._t !== text) el.firstChild.data = el._t = text; if (el._c !== cls) el.className = el._c = cls; }
const quiet = (t) => t.mute || (P.tracks.some((x) => x.solo) && !t.solo);
function drawSeq() {
  P.tracks.forEach((t, k) => {
    const f = "f" + t.fam, q = quiet(t), sel = cur[0] === k; put(names[k], `${two(k + 1)} ${pad(t.name, 8)}${t.solo ? "s" : t.mute ? "m" : " "} `, sel ? "sel" : q ? "off" : f);
    t.steps.forEach((c, s) => { const gap = s % 4 === 3 ? "  " : " "; put(cells[k][s], (c ? LV[Math.max(1, Math.round(c.v * 8))].repeat(2) : s % 4 ? "··" : "∙∙") + gap, (c ? f + " on" : "q") + (q ? " off" : "") + (now === s ? " now" : "") + (sel && cur[1] === s ? " cur" : "")); });
  });
}
// a setting's place on its bar (0..1) and back
const toBar = (p, v) => (p.log ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min)), fromBar = (p, x) => (p.choices ? Math.round(x) : p.log ? p.min * (p.max / p.min) ** x : p.min + (p.max - p.min) * x);
const show = (p, v) => (p.choices ? p.choices[v] : p.unit === "%" ? Math.round(v * 100) + " %" : p.unit === "Hz" ? (v < 1000 ? Math.round(v) + " Hz" : (v / 1000).toFixed(1) + " kHz") : p.unit === "s" ? (v < 0.9995 ? Math.round(v * 1000) + " ms" : v.toFixed(2) + " s") : `${v.toFixed(p.unit === "st" ? 1 : 0)} ${p.unit}`);
const PL = 12, PW = 15, HW = 36, HM = 400; let hit = new Float32Array(HW);
function drawTrack() {
  const t = T(), k = cur[0], e = engOf(t), f = "f" + t.fam; par = Math.min(par, e.params.length - 1);
  rows("l-eng", [sp("ac", "◂ ") + sp("hi", pad(e.label, 9)) + sp("ac", "▸") + "   " + sp("e", pad(t.name, 9))]);
  const focus = document.activeElement === $("l-par");
  rows("l-par", Array.from({ length: 8 }, (_, i) => {
    const p = e.params[i]; if (!p) return ""; const v = t.p[p.id], n = Math.round(toBar(p, v) * PW * 8), full = Math.floor(n / 8), part = "▏▎▍▌▋▊▉"[(n % 8) - 1] ?? "";
    return sp(focus && par === i ? "sel" : "", pad(p.label, PL - 1)) + " " + sp(f, "█".repeat(full) + part) + sp("q", "·".repeat(PW - full - (part ? 1 : 0))) + show(p, v).padStart(9);
  }));
  if (hitDirty) { hitDirty = false; hit = audio.hit(t, k, noteOf(t), samples.get(t.sample), HW, HM); }
  const top = Math.max(0.25, ...hit), out = [sp("e", "─".repeat(HW))]; for (let y = 4; y >= 0; y--) out.push([...hit].map((v) => fill(f, Math.round((v / top) * 40 - y * 8))).join("")); out[5] = out[5] || " ";
  rows("l-hit", out); $("trk").dataset.title = "TRACK " + two(k + 1); const foot = `one hit, ${HM} ms`; if ($("trk").dataset.foot !== foot) $("trk").dataset.foot = foot;
}
const noteOf = (t) => t.steps.find(Boolean)?.n ?? engOf(t).note;
const MH = 11, db = (l) => (l ? Math.max(-60, 40 * Math.log10(l)) : -99);
function drawMix() {
  const out = [], master = audio.playing || level.some((l) => l > 0.01) ? peak : 0;
  for (let y = MH - 1; y >= 0; y--) out.push(P.tracks.map((t, k) => fill("f" + t.fam, Math.round(level[k] * MH * 8 - y * 8)) + (Math.round(t.level * (MH - 1)) === y ? sp("hi", "[]") : sp("q", "│ ")) + " ").join("") + fill("ac", Math.round(master * MH * 8 - y * 8)).repeat(3));
  const line = (fn) => P.tracks.map((t, k) => fn(t, k) + " ").join("");
  out.push(line((t, k) => sp(cur[0] === k ? "sel" : quiet(t) ? "off" : "f" + t.fam, pad(t.short, 3))) + sp("hi", "OUT"), line((t) => sp("e", t.level ? String(Math.round(db(t.level))).padStart(3) : "off")) + sp("e", " dB"));
  out.push(line((t) => { const p = Math.round((t.pan - 0.5) * 100); return sp(p ? "hi" : "q", p ? (p < 0 ? "L" : "R") + two(Math.abs(p)) : " C "); }) + sp("e", "pan"), line((t) => (t.mute ? sp("sel", "[M]") : sp("q", "[m]"))) + sp("e", "mut"), line((t) => (t.solo ? sp("inv ac", "[S]") : sp("q", "[s]"))) + sp("e", "sol")); rows("l-mix", out);
}
let smpKey = null; const SW = 46, SH = 6;
function drawSample() {
  const t = T(), s = samples.get(t.sample), on = t.engine === "sampler", key = [t.sample, on, on && t.p.start, on && t.p.end, cur[0]].join(); if (key === smpKey) return; smpKey = key;
  if (!s) return rows("l-smp", [sp("hi", pad(`${t.name}: no sample.`, SW)), on ? pad("It stays silent until you load one.", SW) : pad(`It plays ${engOf(t).label}. A WAV makes it a SAMPLER.`, SW), ...Array(14).fill("")]);
  const pk = new Float32Array(SW), n = s.data.length / SW; s.data.forEach((v, i) => { const x = Math.min(SW - 1, Math.floor(i / n)); pk[x] = Math.max(pk[x], Math.abs(v)); });
  const c = (x) => (on && ((x + 0.5) / SW < t.p.start || (x + 0.5) / SW > t.p.end) ? "q" : "f" + t.fam), out = [sp("hi", esc(pad(s.name, SW))), ""];
  for (let y = 0; y < SH * 2; y++) { const up = y < SH, d = up ? SH - 1 - y : y - SH; out.push([...pk].map((p, x) => fill(c(x), Math.round(p * SH * 8 - d * 8), !up)).join("")); }
  out.push("", `${(s.data.length / s.rate).toFixed(2)} s   ${s.rate} Hz` + (on ? "" : `   not in use: ${engOf(t).label} plays`)); rows("l-smp", out);
}
function drawProject() {
  const L = H.done.slice(-12).reverse().map((e, i) => sp(i ? "e" : "", esc(pad((i ? "  " : "› ") + e.label, 34))));
  rows("l-his", [...Array.from({ length: 13 }, (_, i) => L[i] ?? (i === 0 ? sp("q", pad("  nothing to undo", 34)) : " ".repeat(34))), sp("e", pad(canSave ? (savedAt ? "Saved " + savedAt.toTimeString().slice(0, 8) : "Saves by itself as you work") : "Not saving", 34))]);
}
let peak = 0;
function drawTop() {
  const s = Math.max(0, now), sc = audio.tele?.scope, W = 56; let line = "▁".repeat(W);
  if (sc && audio.playing) { line = ""; const st = Math.floor(sc.length / W); for (let i = 0; i < W; i++) { let m = 0; for (let j = 0; j < st; j++) m = Math.max(m, Math.abs(sc[i * st + j])); line += LV[1 + Math.min(7, Math.round(Math.sqrt(m) * 8))]; } }
  const n = Math.min(18, Math.round(peak * 18)), ld = Math.round(audio.load * 100);
  rows("l-top", [`POSITION ${sp("hi", `${1 + Math.floor(s / 16)}.${1 + (Math.floor(s / 4) % 4)}.${1 + (s % 4)}`)}   WAVE ${sp("ac", line)}   OUT ${sp("ac", "█".repeat(n))}${sp("q", "░".repeat(18 - n))}   VOICES ${sp("hi", String(audio.tele?.voices ?? 0).padStart(2))}   LOAD ${sp("hi", String(ld).padStart(2) + " %")}`]);
}

// ---------- actions ----------
const edit = (label, ch, merge) => H.edit(label, ch, merge), tp = (...x) => ["tracks", cur[0], ...x];
function tellStep() { const [k, s] = cur, c = P.tracks[k].steps[s]; say(`${P.tracks[k].name}, step ${s + 1}: ${c ? noteName(c.n) : "off"}`); dirty = true; }
function tellPar() { const e = engOf(T()), p = e.params[par]; say(`${T().name}, ${p.label.toLowerCase()}: ${show(p, T().p[p.id])}`); dirty = true; }
function go(k, s = cur[1]) { if (k !== cur[0]) hitDirty = true; cur = [k, s]; dirty = true; }
async function hear(k, note, vel = 0.85) { if (await sound()) audio.send(["trigger", k, vel, note]); }
function setStep(on) { const [k, s] = cur, t = P.tracks[k], last = t.steps.slice(0, s).findLast(Boolean); edit(`${t.name} step ${s + 1} ${on ? "on" : "off"}`, [[["tracks", k, "steps", s], on ? { v: 0.85, n: last?.n ?? noteOf(t) } : null]], "paint" + gesture); if (on && !audio.playing) hear(k, t.steps[s].n); tellStep(); }
function transpose(d) { const [k, s] = cur, c = P.tracks[k].steps[s]; if (!c) return say("This step is off. Enter switches it on."); const n = clamp(c.n + d, 12, 108); edit(`${T().name} step ${s + 1} ${noteName(n)}`, [[["tracks", k, "steps", s], { ...c, n }]], `note${k}.${s}`); if (!audio.playing) hear(k, n); tellStep(); }
function setPar(x, merge) { const p = engOf(T()).params[par]; edit(`${T().name} ${p.label.toLowerCase()}`, [[tp("p", p.id), fromBar(p, clamp(x))]], merge); tellPar(); }
// Changing engine: steps still on the old engine's own note move to the new one's, so a kick's low C does not transpose a sample.
function swap(k, e) { const t = P.tracks[k], old = engOf(t).note, plain = t.steps.every((c) => !c || c.n === old); return [[["tracks", k, "p"], defaults(e)], [["tracks", k, "engine"], e.id], ...(plain ? t.steps.flatMap((c, s) => (c ? [[["tracks", k, "steps", s], { ...c, n: e.note }]] : [])) : [])]; }
function nextEngine(d) { const t = T(), e = engines[(engines.indexOf(engOf(t)) + d + engines.length) % engines.length]; edit(`${t.name} plays ${e.label}`, swap(cur[0], e)); par = 0; say(`${t.name} plays ${e.label}.` + (e.id === "sampler" && !t.sample ? " Load a WAV to hear it." : "")); if (!audio.playing) hear(cur[0], noteOf(t)); }
const flip = (k, w) => { const t = P.tracks[k]; edit(`${t.name} ${w} ${t[w] ? "off" : "on"}`, [[["tracks", k, w], !t[w]]]); say(`${t.name}: ${w} ${t[w] ? "on" : "off"}.`); };
const undo = () => { const l = H.undo(); say(l ? "Undone: " + l : "Nothing to undo."); dirty = true; }, redo = () => { const l = H.redo(); say(l ? "Done again: " + l : "Nothing to redo."); dirty = true; };
let busy = false;
async function toggle() { if (busy) return; busy = true; try { if (audio.playing) { audio.stop(); now = -1; } else if (await sound()) audio.play(); CF().set($("b-play"), audio.playing ? "Stop" : "Play"); } finally { busy = false; dirty = true; } }
function whole(label, p) { edit(label, [...(p.bpm ? [[["bpm"], p.bpm]] : []), ...p.tracks.flatMap((t, k) => Object.entries(t).flatMap(([w, v]) => (w === "steps" ? v.map((c, s) => [["tracks", k, "steps", s], c]) : [[["tracks", k, w], v]])))]); }
async function wav(file, k) {
  if (!file) return; say(`Reading ${file.name}.`);
  try {
    if (!(await sound())) return; const b = await audio.ctx.decodeAudioData(await file.arrayBuffer()), n = Math.min(b.length, 480000); if (b.length < 2) throw new Error("empty");
    const data = new Float32Array(n); for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) data[i] += d[i] / b.numberOfChannels; }
    const id = crypto.randomUUID(), s = { name: file.name.replace(/\.[^.]+$/, ""), rate: b.sampleRate, data }; samples.set(id, s); if (canSave) await saveSample(id, s).catch((e) => { console.warn(e); say("The sample plays, but this browser has no room to keep it."); });
    const e = engines.find((x) => x.id === "sampler"), t = P.tracks[k]; go(k); edit(`${t.name} loads ${s.name}`, [...(t.engine === "sampler" ? [] : swap(k, e)), [["tracks", k, "sample"], id]]);
    say(`${t.name} plays ${s.name}.` + (b.length > n ? ` Only the first ${(n / b.sampleRate).toFixed(1)} s are used.` : "")); if (!audio.playing) hear(k, noteOf(t));
  } catch (e) { console.warn(e); say(`${file.name} is not a sound this browser can read.`); }
}
function theme(i) { const [id, n] = THEMES[i]; document.body.dataset.cfTheme = id; CF().set($("b-theme"), "Theme: " + n); theme.i = i; try { localStorage.setItem("breaker.theme", id); } catch {} }

// ---------- hands ----------
document.addEventListener("keydown", (e) => {
  if (e.key === "F1") { e.preventDefault(); return $("help").hidden ? CF().open($("help")) : CF().close($("help")); }
  if (e.key === "F2") { e.preventDefault(); return theme((theme.i + 1) % THEMES.length); }
  if (!$("help").hidden) { if (e.key === "Escape") { e.preventDefault(); CF().close($("help")); } return; }
  const t = e.target, key = e.key.toLowerCase(), field = t.matches("input");
  if (field) { if (key === "enter") t.blur(); return; }
  if ((e.metaKey || e.ctrlKey) && (key === "z" || key === "y")) { e.preventDefault(); return key === "y" || e.shiftKey ? redo() : undo(); }
  if (e.metaKey || e.ctrlKey || e.altKey || (t.matches("button") && (key === "enter" || key === " "))) return;
  const ar = { arrowup: [0, 1], arrowdown: [0, -1], arrowleft: [-1, 0], arrowright: [1, 0] }[key], [k, s] = cur;
  if (ar && t.id === "l-par") { if (ar[1]) { const n = engOf(T()).params.length; par = (par - ar[1] + n) % n; tellPar(); } else { const p = engOf(T()).params[par]; setPar(p.choices ? (ar[0] > 0 ? 1 : 0) : toBar(p, T().p[p.id]) + ar[0] / (e.shiftKey ? 10 : 60), `key.p${k}.${par}`); } }
  else if (ar && t.id === "l-mix") { if (ar[1]) { edit(`${T().name} level`, [[tp("level"), clamp(T().level + ar[1] / 50)]], "key.l" + k); say(`${T().name} level: ${db(T().level).toFixed(1)} dB`); } else if (e.shiftKey) { edit(`${T().name} pan`, [[tp("pan"), clamp(T().pan + ar[0] / 50)]], "key.n" + k); say(`${T().name} pan: ${Math.round((T().pan - 0.5) * 100)}`); } else { go((k + ar[0] + TRACKS) % TRACKS); say(T().name); } }
  else if (ar && e.shiftKey) transpose(ar[1] || ar[0] * 12);
  else if (ar) { go((k + ar[1] + TRACKS) % TRACKS, (s + ar[0] + STEPS) % STEPS); tellStep(); }
  else if (e.repeat) return;
  else if (key === " ") toggle(); else if (key === "enter") { gesture++; setStep(!P.tracks[k].steps[s]); }
  else if (key === "m") flip(k, "mute"); else if (key === "s") flip(k, "solo"); else if (key === "e") nextEngine(e.shiftKey ? -1 : 1);
  else if (key === "h") hear(k, P.tracks[k].steps[s]?.n ?? noteOf(T())); else if (key === "u") undo(); else if (key === "r") redo(); else if (key === "w") $("file").click(); else return;
  e.preventDefault();
});
const pt = (id, e) => { const b = $(id).getBoundingClientRect(), a = app.getBoundingClientRect(); return [((e.clientX - b.left) * 160) / a.width, ((e.clientY - b.top) * 45) / a.height]; };
function drag(id, down, move) {
  const el = $(id); let on = false; el.addEventListener("pointerdown", (e) => { if (e.button) return; gesture++; on = down(...pt(id, e)) !== false; if (on) el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", (e) => on && move?.(...pt(id, e))); for (const n of ["pointerup", "pointercancel"]) el.addEventListener(n, () => (on = false));
}
const seqAt = (x, y) => { const k = TRACKS - Math.floor(y), u = x - 13; if (k < 0 || k >= TRACKS) return null; if (u < 0) return [k, -1]; const b = Math.min(7, Math.floor(u / 13)); return [k, b * 4 + Math.min(3, Math.floor((u - b * 13) / 3))]; };
let paint = false;
drag("l-seq", (x, y) => { const p = seqAt(x, y); if (!p) return false; if (p[1] < 0) { go(p[0]); say(T().name); return false; } go(...p); paint = !P.tracks[p[0]].steps[p[1]]; setStep(paint); }, (x, y) => { const p = seqAt(x, y); if (!p || p[1] < 0 || (p[0] === cur[0] && p[1] === cur[1])) return; go(...p); if (!!P.tracks[p[0]].steps[p[1]] !== paint) setStep(paint); });
drag("l-par", (x, y) => { const n = Math.floor(y); if (n >= engOf(T()).params.length || n < 0) return false; par = n; if (x < PL) { tellPar(); return false; } setPar((x - PL) / PW, "drag" + gesture); }, (x) => setPar((x - PL) / PW, "drag" + gesture));
$("l-par").addEventListener("dblclick", () => { const p = engOf(T()).params[par]; edit(`${T().name} ${p.label.toLowerCase()} default`, [[tp("p", p.id), p.def]]); tellPar(); });
let md = null; const setLevel = (y) => { edit(`${P.tracks[md[0]].name} level`, [[["tracks", md[0], "level"], clamp(1 - (y - 0.5) / (MH - 1))]], "drag" + gesture); say(`${P.tracks[md[0]].name} level: ${db(P.tracks[md[0]].level).toFixed(1)} dB`); };
drag("l-mix", (x, y) => { const k = Math.floor(x / 4), r = Math.floor(y); if (k < 0 || k >= TRACKS) return false; go(k); md = [k, r, x, P.tracks[k].pan]; if (r < MH) return setLevel(y); if (r === MH + 3) return flip(k, "mute"), false; if (r === MH + 4) return flip(k, "solo"), false; if (r !== MH + 2) return false; },
  (x, y) => { if (md[1] < MH) return setLevel(y); const v = clamp(md[3] + (x - md[2]) / 12); edit(`${P.tracks[md[0]].name} pan`, [[["tracks", md[0], "pan"], Math.abs(v - 0.5) < 0.02 ? 0.5 : v]], "drag" + gesture); say(`${P.tracks[md[0]].name} pan: ${Math.round((P.tracks[md[0]].pan - 0.5) * 100)}`); });
$("l-mix").addEventListener("dblclick", () => { if (!md) return; if (md[1] < MH) edit(`${T().name} level default`, [[tp("level"), 0.8]]); else if (md[1] === MH + 2) edit(`${T().name} pan centre`, [[tp("pan"), 0.5]]); });
drag("l-eng", (x) => { if (x < 13) nextEngine(x < 6 ? -1 : 1); return false; });
for (const id of ["l-par", "l-mix"]) for (const n of ["focus", "blur"]) $(id).addEventListener(n, () => (dirty = true));
const click = (id, f) => $(id).addEventListener("click", f);
click("b-play", toggle); click("b-undo", undo); click("b-redo", redo); click("b-wav", () => $("file").click()); click("b-theme", () => theme((theme.i + 1) % THEMES.length));
click("b-clear", () => { edit("clear all steps", P.tracks.flatMap((t, k) => t.steps.map((_, s) => [["tracks", k, "steps", s], null]))); say("All steps are off. U brings them back."); });
click("b-demo", () => { whole("load the demo", demo(engines)); say("The demo is back. U returns to your work."); });
$("file").addEventListener("change", () => { wav($("file").files[0], cur[0]); $("file").value = ""; });
$("bpm").addEventListener("change", () => { const v = parseFloat($("bpm").value.replace(",", ".")); if (v >= 40 && v <= 240) edit(`tempo ${v}`, [[["bpm"], v]]); else say("Tempo goes from 40 to 240."); $("bpm").value = P.bpm; });
addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("drop"); }); addEventListener("dragleave", (e) => e.relatedTarget || document.body.classList.remove("drop"));
addEventListener("drop", (e) => { e.preventDefault(); document.body.classList.remove("drop"); const p = seqAt(...pt("l-seq", e)); wav(e.dataTransfer.files[0], p && p[1] < STEPS && pt("l-seq", e)[0] < 116 ? p[0] : cur[0]); });

function frame() {
  if (audio.ctx) {
    if (audio.playing) for (const [s] of audio.due()) if (s >= 0) { now = s; dirty = true; }
    let mv = false; for (let k = 0; k < TRACKS; k++) { const p = Math.min(1, Math.sqrt(audio.peaks[k])); audio.peaks[k] = 0; const v = p > level[k] ? p : level[k] * 0.92; if (Math.abs(v - level[k]) > 0.002) { level[k] = v; mv = true; } }
    let m = 0; if (audio.tele) for (const v of audio.tele.scope) m = Math.max(m, Math.abs(v)); peak = Math.max(m, peak * 0.92); if (audio.playing || mv || peak > 0.01) { drawTop(); if (!dirty) drawMix(); }
  }
  if (dirty) { dirty = false; drawSeq(); drawTrack(); drawMix(); drawSample(); drawProject(); drawTop(); }
  requestAnimationFrame(frame);
}
$("keys").textContent = pad(" F1 Help  F2 Theme  Space Play  Arrows Move  Enter Step  Shift+Arrows Note  M Mute  S Solo  E Engine  H Hear  W Load WAV  U Undo  R Redo  Tab Next part", 160);
buildSeq(); fit(); addEventListener("resize", fit); $("bpm").value = P.bpm;
let at = 0; try { at = Math.max(0, THEMES.findIndex((t) => t[0] === localStorage.getItem("breaker.theme"))); } catch {}
theme(at); say(greeting); frame(); window.breaker = { audio, H, samples };
