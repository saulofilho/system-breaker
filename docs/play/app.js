// The studio's screen: 160 x 45 text cells. Cellframe draws the frames and controls; the layers here draw what moves.
import { History, load, defaults, restore, saveProject, saveSample, keepOld, emptyPattern, isEmpty, TRACKS, PATTERNS, MAX_STEPS, NOTES, LOCKS, WHEN, ARP, SCALES, VERSION, still, targetsOf } from "../js/project.js";
import { demo, factory } from "../js/demo.js"; import { arrange } from "./arrange.js"; import { exporting } from "./out.js"; import { playing as playLive } from "./live.js"; import { wires } from "./midi.js"; import { guide } from "./tour.js"; import { offline, settled } from "../js/offline.js"; import { noteCells } from "../js/perform.js"; import { knobTitle } from "./arrange.js"; import { knobOf } from "../js/song.js"; import { openFile } from "../js/files.js"; import { clipsOf, LANE_SECONDS } from "../js/song.js";
import { Audio } from "../js/audio.js"; import { presets, CATEGORIES } from "../js/presets.js"; import { STYLES, AMOUNTS, generateInto, mutateInto, otherSlot, songInto, kept, partOf } from "../js/generate.js";
import { raw, region, isPlain, keyOf, hits, parts, outline, slicesToSteps, MAX_SECONDS, SLICES, PITCH, STRETCH, FITS } from "../js/sample.js"; import { features, kindOf, pickKit, KINDS } from "../js/kit.js";
const $ = (id) => document.getElementById(id), app = $("app"), CF = () => window.Cellframe;
const url = (p) => new URL(p, import.meta.url);
const say = (t) => ($("say").textContent = t), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const LV = " ▁▂▃▄▅▆▇█", NOTES12 = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"], noteName = (n) => NOTES12[n % 12] + (Math.floor(n / 12) - 1);
const THEMES = [["night-shift", "Night shift"], ["press-f1", "PRESS F1"], ["back-to-1985", "Back to 1985"], ["burn-in", "BURN-IN"], ["cold-case", "COLD CASE"]];
const [{ engines, mod, ...fx }, bytes] = await Promise.all([fetch(url("../js/params.json")).then((r) => r.json()), fetch(url("../wasm/breaker.wasm")).then((r) => r.arrayBuffer())]);
const audio = new Audio(engines, bytes, mod, fx), samples = factory(), SOUNDS = presets(engines, mod), usesSample = (t) => t.engine === "sampler" || t.engine === "grain", engOf = (t) => engines.find((e) => e.id === t.engine);

// ---------- project ----------
let first = demo(engines, mod, fx), greeting = "Press Space to play. F3 shows you around.", canSave = true;
try { const r = await restore(); if (r.project) { first = load(r.project, engines, fx); if (r.project.v < VERSION) await keepOld(r.project); greeting = "Your work is back. Press Space to play."; } for (const [id, s] of r.samples) samples.set(id, s); }
catch (e) { console.warn(e); canSave = e.message !== "made by a newer version"; greeting = canSave ? "The saved project could not be read, so this is the demo." : "The saved project was made by a newer version. Changes here are not saved."; }
const PAGE = 32, NONE = emptyPattern();                        // NONE stands for patterns that do not exist yet; never edited
let cur = [8, 0], anchor = null, pat = 0, par = 0, fld = 1, lock = false, now = null, dirty = true, hitDirty = true, gesture = 0, saveT = 0, savedAt = null, clip = null;
const level = new Float32Array(TRACKS), H = new History(first, changed), P = H.p, T = () => P.tracks[cur[0]], Q = () => P.pats[pat] ?? NONE, row = (k = cur[0]) => Q().steps[k], at = () => row()[cur[1]], base = () => Math.floor(cur[1] / PAGE) * PAGE;
const mixCmd = (k) => ["mix", k, P.tracks[k].level, P.tracks[k].pan, +P.tracks[k].mute, +P.tracks[k].solo];
// Samples as they are heard. An edited one is cooked in a Worker; until it is ready the old sound goes on.
const cooked = new Map(), sent = Array(TRACKS).fill(null), held = Array(TRACKS).fill(null), known = new Set(), chef = new Worker(url("../js/sample-worker.js"), { type: "module" }); let cooking = null, tidy = 0;
function dish(t) {
  const s = usesSample(t) && samples.get(t.sample); if (!s) return null; const key = keyOf(t.sample, t.cut, P.bpm); if (isPlain(t.cut)) return { key, data: s.data, rate: s.rate, marks: (t.cut?.marks ?? []).filter((m) => m < s.data.length), ratio: 1 };
  const c = cooked.get(key); if (!c) return null; cooked.delete(key); cooked.set(key, c); return { key, rate: s.rate, ...c };
}
function cook() {
  if (cooking) return; const t = [P.tracks[cur[0]], ...P.tracks].find((x) => usesSample(x) && samples.has(x.sample) && !dish(x)); if (!t) return;
  const s = samples.get(t.sample); if (!known.has(t.sample)) { known.add(t.sample); chef.postMessage({ id: t.sample, data: s.data, rate: s.rate }); } cooking = keyOf(t.sample, t.cut, P.bpm); chef.postMessage({ key: cooking, id: t.sample, cut: t.cut, bpm: P.bpm });
}
chef.onmessage = ({ data: { key, ...d } }) => { cooked.set(key, d); while (cooked.size > 24) cooked.delete(cooked.keys().next().value); cooking = null; for (let k = 0; k < TRACKS; k++) setSample(k); hitDirty = dirty = true; };
chef.onerror = (e) => { console.error(e.message); cooking = null; say("This edit could not be made."); };
function setSample(k) {
  const t = P.tracks[k], d = dish(t); if (!d && usesSample(t) && samples.has(t.sample)) return cook(); cook(); if (!audio.node) return; const key = d?.key ?? ""; if (sent[k] === key) return;
  if (d && held[k] === d.data) audio.send(...audio.sliceCmds(k, d.marks)); else audio.sample(k, d); sent[k] = key; held[k] = d?.data ?? null;
}
// The sounds of the audio lanes: each different one has a place in the core, sent once.
const slots = Array(32).fill(null); let clipsWere = "";
function setLanes(force) {
  if (!audio.node) return; const need = new Set(clipsOf(P.song).map((c) => c.id).filter((id) => samples.has(id))); slots.forEach((id, i) => { if (id && !need.has(id)) { slots[i] = null; audio.source(i, null); } });
  for (const id of need) if (!slots.includes(id)) { const i = slots.indexOf(null); if (i < 0) break; slots[i] = id; audio.source(i, samples.get(id)); }
  const c = audio.clipCmds(P, (id) => { const slot = slots.indexOf(id); return slot < 0 ? null : { slot, rate: samples.get(id).rate }; }), s = JSON.stringify(c); if (force || s !== clipsWere) { clipsWere = s; audio.send(...c); }   // the same clips are not sent again, so what sounds goes on
}
// No gap was long enough: empty the pool and pack it again, once. If that fails there is truly no room.
audio.onfull = (k) => { if (Date.now() - tidy < 3000) return say(`${P.tracks[k]?.name ?? "An audio lane"} stays silent: all samples together may take 128 MB.`); tidy = Date.now(); for (let j = 0; j < TRACKS; j++) audio.sample(j, null); slots.forEach((id, i) => id && audio.source(i, null)); slots.fill(null); sent.fill(null); held.fill(null); for (let j = 0; j < TRACKS; j++) setSample(j); setLanes(true); };
function changed(path) {
  const [root, k, what, x, y] = path; dirty = true;
  if (root === "bpm") { audio.send(["tempo", P.bpm]); $("bpm").value = P.bpm; if (P.tracks.some((t) => t.cut?.fit)) for (let j = 0; j < TRACKS; j++) setSample(j); }
  else if (root === "master") audio.send(...(k === undefined ? audio.masterCmds(P) : [["master", fx.master.findIndex((p) => p.id === k), P.master[k]]]));
  else if (root === "song") { audio.send(...audio.rowCmds(P), ...audio.autoCmds(P)); setLanes(); } else if (root === "autos") audio.send(...audio.autoCmds(P)); else if (root === "lanes") audio.send(...audio.laneCmds(P)); else if (root === "live" || root === "gen" || root === "name" || what === "keep") {}
  else if (root === "pats") {
    if (what === undefined || !P.pats[k]) audio.send(...audio.patCmds(P, k)); else if (what === "len") audio.send(["length", k, x, P.pats[k].len[x]]);
    else audio.send(...audio.stepCmds(engOf(P.tracks[x]), k, x, y, P.pats[k].steps[x][y]));
    if (k === pat && x === cur[0]) hitDirty = true;
  }
  else if (what === "engine" || (what === "p" && x === undefined)) { audio.send(...audio.trackCmds(P.tracks[k], k)); if (what === "engine") { setSample(k); audio.send(...audio.autoCmds(P)); } hitDirty = true; }
  else if (what === "p") { audio.send(["param", k, engOf(P.tracks[k]).params.findIndex((p) => p.id === x), P.tracks[k].p[x]]); hitDirty = true; }
  else if (what === "m" || what === "trim") { audio.send(...audio.modCmds(P.tracks[k], k), ["trim", k, P.tracks[k].trim]); hitDirty = true; }
  else if (what === "sample" || what === "cut") { setSample(k); hitDirty = true; }
  else if (what === "fx") audio.send(...(x === undefined ? audio.stripCmds(P.tracks[k], k) : [["strip", k, fx.strip.findIndex((p) => p.id === x), P.tracks[k].fx[x]]]));
  else if (["level", "pan", "mute", "solo"].includes(what)) audio.send(mixCmd(k));
  else if (["arp", "every", "oct"].includes(what)) audio.send(audio.arpCmd(P.tracks[k], k));
  clearTimeout(saveT); saveT = setTimeout(save, 500);
}
async function save() { clearTimeout(saveT); saveT = 0; if (!canSave) return; try { await saveProject(P); savedAt = new Date(); } catch (e) { console.warn(e); canSave = false; say("This browser does not let the page keep your work."); } dirty = true; }
addEventListener("visibilitychange", () => document.hidden && saveT && save()); addEventListener("pagehide", () => saveT && save());
function everything() {
  sent.fill(null); held.fill(null);
  audio.send(["tempo", P.bpm], ["pattern", pat], ...audio.masterCmds(P), ...audio.rowCmds(P), ...audio.laneCmds(P)); P.pats.forEach((q, i) => q && audio.send(...audio.patCmds(P, i)));
  for (let k = 0; k < TRACKS; k++) { audio.send(...audio.trackCmds(P.tracks[k], k), ...audio.stripCmds(P.tracks[k], k), mixCmd(k), audio.arpCmd(P.tracks[k], k)); setSample(k); }
  audio.send(...audio.autoCmds(P)); slots.fill(null); setLanes(true); audio.send(...live.cmds()); mio.setLog();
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
const cells = [], names = [], beats = [];
function grid(el, n, width, cols, list, tags) { for (let k = 0; k < n; k++) { const d = document.createElement("div"), mk = () => { const i = document.createElement("i"); i.textContent = " "; d.append(i); return i; }; tags[k] = mk(); list[k] = Array.from({ length: cols }, mk); el.prepend(d); } }
function buildSeq() { const el = $("l-seq"); grid(el, TRACKS, 13, PAGE, cells, names); const h = document.createElement("div"); h.className = "e"; h.textContent = " "; el.prepend(h); beats[0] = h; }
function put(el, text, cls) { if (el._t !== text) el.firstChild.data = el._t = text; if (el._c !== cls) el.className = el._c = cls; }
const beat = (s) => `${1 + Math.floor(s / 16)}.${1 + (Math.floor(s / 4) % 4)}`, quiet = (t) => t.mute || (P.tracks.some((x) => x.solo) && !t.solo), nowOn = (k) => (now && now.pat === pat ? now.step % Q().len[k] : -1);
const tied = (r, s, len) => s + 1 < len && r[s] && r[s + 1]?.tie;
function glyph(r, s, len) {
  const c = r[s], wide = s % 4 === 3; if (s >= len) return "   " + (wide ? " " : ""); if (!c) return (s % 4 ? "··" : "∙∙") + (wide ? "  " : " ");
  const b = LV[Math.max(1, Math.round(c.v * 8))], tie = tied(r, s, len) ? "━" : "", mark = c.r ? "²³⁴⁵⁶⁷⁸"[c.r - 2] : tie || (c.l ? "*" : " ");
  return (c.ch !== undefined || c.when ? "?" : c.m ? (c.m < 0 ? "‹" : "›") : b) + b + mark + (wide ? tie || " " : "");
}
const area = () => { const a = anchor ?? cur; return { k0: Math.min(a[0], cur[0]), k1: Math.max(a[0], cur[0]), s0: Math.min(a[1], cur[1]), s1: Math.max(a[1], cur[1]) }; };
function title(id, name, foot) { const d = $(id).dataset; if (d.title !== name) d.title = name; if (foot !== undefined && d.foot !== foot) d.foot = foot; }
function drawSeq() {
  const b = base(), q = Q(), a = anchor && area(), most = Math.max(...q.len);
  title("seq", "PATTERN " + two(pat + 1), `steps ${b + 1} to ${b + PAGE}, longest track ${most}`);
  let h = " ".repeat(13); for (let i = 0; i < PAGE; i += 4) h += pad(beat(b + i), 13); if (beats[0].textContent !== h) beats[0].textContent = h;
  P.tracks.forEach((t, k) => {
    const f = "f" + t.fam, off = quiet(t) || live.rests(k), sel = cur[0] === k, n = nowOn(k), r = q.steps[k], len = q.len[k]; put(names[k], `${two(k + 1)} ${pad(t.name, 8)}${t.solo ? "s" : t.mute ? "m" : " "} `, sel ? "sel" : off ? "off" : f);
    for (let i = 0; i < PAGE; i++) { const s = b + i, c = s < len && r[s]; put(cells[k][i], glyph(r, s, len), (c ? f + " on" : "q") + (off ? " off" : "") + (n === s ? " now" : "") + (a && k >= a.k0 && k <= a.k1 && s >= a.s0 && s <= a.s1 ? " pick" : "") + (sel && cur[1] === s ? " cur" : "")); }
  });
}
// a setting's place on its bar (0..1) and back
const toBar = (p, v) => (p.log ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min)), fromBar = (p, x) => (p.choices ? p.min + Math.round(x * (p.max - p.min)) : p.step ? Math.round((p.min + (p.max - p.min) * x) / p.step) * p.step : p.log ? p.min * (p.max / p.min) ** x : p.min + (p.max - p.min) * x);
const show = (p, v) => (p.choices ? p.choices[v] : p.unit === "%" ? Math.round(v * 100) + " %" : p.unit === "x" ? v.toFixed(2) + " x" : p.unit === "Hz" ? (v < 20 ? v.toFixed(1) + " Hz" : v < 1000 ? Math.round(v) + " Hz" : (v / 1000).toFixed(1) + " kHz") : p.unit === "s" ? (v < 0.9995 ? Math.round(v * 1000) + " ms" : v.toFixed(2) + " s") : `${v.toFixed(p.unit === "st" ? 1 : 0)} ${p.unit}`);
const PL = 12, PW = 15, HW = 36, HM = 400; let hit = new Float32Array(HW);
function drawTrack() {
  const t = T(), k = cur[0], e = engOf(t), f = "f" + t.fam; if (!view) par = Math.min(par, e.params.length - 1);
  rows("l-eng", [sp("ac", "◂ ") + sp("hi", pad(e.label, 9)) + sp("ac", " ▸ ") + sp("e", pad(t.pre ? t.pre + (changedSound(t) ? "*" : "") : t.name, 15))]);
  rows("l-tab", [sp("e", "─") + PAGES.map((n, i) => sp(i === view ? "sel" : "e", ` ${n} `)).join(sp("e", "─")) + sp("e", "─".repeat(14))]); app.classList.toggle("moving", view > 0);
  const focus = document.activeElement === $("l-par");
  if (view) {
    const L = modRows(); par = Math.min(par, L.length - 1); if (!L[par]?.go) par = L.findIndex((x) => x?.go);
    rows("l-par", Array.from({ length: 14 }, (_, i) => { const x = L[i]; if (!x) return ""; if (!x.go) return sp("ac", pad(x.l, HW)); const n = x.bar ? Math.round(clamp(x.bar()) * PW) : 0; return sp(focus && par === i ? "sel" : "", pad(x.l, PL - 1)) + " " + (x.bar ? sp(f, "█".repeat(n)) + sp("q", "·".repeat(PW - n)) + x.v().padStart(9) : pad(x.v(), 24)); }));
    return title("trk", "TRACK " + two(k + 1), view === 1 ? "slow movements, over and over" : "one movement for each note");
  }
  const c = at(), locks = lock && c ? c.l ?? {} : {};
  rows("l-par", Array.from({ length: layers["l-par"]?.length ?? 8 }, (_, i) => {
    const p = e.params[i]; if (!p) return ""; const own = p.id in locks, v = own ? locks[p.id] : t.p[p.id], n = Math.round(toBar(p, v) * PW * 8), full = Math.floor(n / 8), part = "▏▎▍▌▋▊▉"[(n % 8) - 1] ?? "";
    return sp(focus && par === i ? "sel" : "", pad(p.label, PL - 1)) + (c?.l && p.id in c.l ? sp("ac", "*") : " ") + sp(own ? "ac" : f, "█".repeat(full) + part) + sp("q", "·".repeat(PW - full - (part ? 1 : 0))) + show(p, v).padStart(9);
  }));
  if (hitDirty) { hitDirty = false; hit = audio.hit(t, k, noteOf(k), dish(t), HW, HM); }
  const top = Math.max(0.25, ...hit), out = [sp("e", "─".repeat(HW))]; for (let y = 4; y >= 0; y--) out.push([...hit].map((v) => fill(f, Math.round((v / top) * 40 - y * 8))).join("")); out[5] = out[5] || " ";
  rows("l-hit", out); title("trk", lock ? `STEP ${cur[1] + 1} OF ${t.name}` : "TRACK " + two(k + 1), lock ? "locks: this step only" : `one hit, ${HM} ms`);
}
const PAGES = ["SOUND", "LFO", "ENV"]; let view = 0;
const changedSound = (t) => { const x = SOUNDS.find((q) => q.name === t.pre); return !x || x.engine !== t.engine || x.trim !== t.trim || engOf(t).params.some((q) => x.p[q.id] !== t.p[q.id]) || JSON.stringify(x.m) !== JSON.stringify(t.m); };
/** The rows of the LFO and ENV pages: null is an empty line, a row without "go" is a heading. */
function modRows() {
  const t = T(), e = engOf(t), to = targetsOf(e), name = (id) => (id === "off" || id === "pitch" || id === "volume" ? id : e.params.find((p) => p.id === id).label.toLowerCase()), out = [];
  const near = (n, i, d) => clamp(i + d, 0, n - 1), set = (label, path, v, merge) => edit(`${t.name} ${label}`, [[tp("m", ...path), v]], merge);
  const amount = (o, path, label) => ({ l: "AMOUNT", v: () => Math.round(o.amt * 100) + " %", bar: () => (o.amt + 1) / 2, go: (d, big, m) => set(label + " amount", [...path, "amt"], clamp(Math.round(o.amt * 100 + d * (big ? 10 : 1)) / 100, -1), m), set: (x, m) => set(label + " amount", [...path, "amt"], Math.abs(x - 0.5) < 0.02 ? 0 : Math.round(x * 200 - 100) / 100, m), def: () => set(label + " amount", [...path, "amt"], 0) });
  const target = (o, path, label) => ({ l: "MOVES", v: () => name(o.to), go: (d) => edit(`${t.name} ${label} moves ${name(to[near(to.length, to.indexOf(o.to), d)])}`, [[tp("m", ...path, "to"), to[near(to.length, to.indexOf(o.to), d)]], ...(o.amt ? [] : [[tp("m", ...path, "amt"), 0.3]])]), def: () => set(label + " off", [...path, "to"], "off") });
  if (view === 1) t.m.lfo.forEach((o, i) => { const w = ["lfo", i], n = "LFO " + (i + 1); out.push({ l: n }, target(o, w, n), amount(o, w, n),
    { l: "SHAPE", v: () => mod.shapes[o.shape], go: (d) => set(n + " shape", [...w, "shape"], near(mod.shapes.length, o.shape, d)), def: () => set(n + " shape", [...w, "shape"], 0) },
    { l: "SPEED", v: () => mod.rates[o.rate].label, go: (d) => set(n + " speed", [...w, "rate"], near(mod.rates.length, o.rate, d)), def: () => set(n + " speed", [...w, "rate"], 5) },
    { l: "STARTS", v: () => (o.retrig ? "with each note" : "with the song"), go: (d) => set(n + " start", [...w, "retrig"], d > 0), def: () => set(n + " start", [...w, "retrig"], false) }, null); });
  else {
    const time = (o, w, n, key, label, q) => ({ l: label, v: () => show(q, o[key]), bar: () => toBar(q, o[key]), go: (d, big, m) => set(`${n} ${label.toLowerCase()}`, [...w, key], fromBar(q, clamp(toBar(q, o[key]) + d / (big ? 10 : 60))), m), set: (x, m) => set(`${n} ${label.toLowerCase()}`, [...w, key], fromBar(q, clamp(x)), m), def: () => set(`${n} ${label.toLowerCase()}`, [...w, key], q.def) });
    t.m.env.forEach((o, i) => { const w = ["env", i], n = "ENV " + (i + 1); out.push({ l: n }, target(o, w, n), amount(o, w, n), time(o, w, n, "a", "ATTACK", mod.attack), time(o, w, n, "d", "DECAY", mod.decay), null); });
    const gain = { min: 0.05, max: 8, log: true, def: 1 }, put = (v, m) => edit(`${t.name} trim`, [[tp("trim"), v]], m);
    out.push({ l: "TRIM", v: () => (20 * Math.log10(t.trim)).toFixed(1) + " dB", bar: () => toBar(gain, t.trim), go: (d, big, m) => put(clamp(t.trim * 10 ** ((d * (big ? 3 : 0.5)) / 20), 0.05, 8), m), set: (x, m) => put(fromBar(gain, clamp(x)), m), def: () => put(1) });
  }
  return out;
}
const tellMod = () => { const x = modRows()[par]; if (x?.go) say(`${T().name}, ${x.l.toLowerCase()}: ${x.v()}`); dirty = true; };
function turnView(i = (view + 1) % 3) { view = i; par = 0; dirty = true; say(["The knobs of the engine.", "Two LFOs: each moves one knob, the pitch or the volume.", "Two envelopes: each moves one thing when a note starts."][view]); }
const noteOf = (k) => row(k).find(Boolean)?.n[0] ?? engOf(P.tracks[k]).note;
const MH = 11, db = (l) => (l ? Math.max(-60, 40 * Math.log10(l)) : -99);
function drawMix() {
  const out = [], master = audio.playing || level.some((l) => l > 0.01) ? peak : 0;
  for (let y = MH - 1; y >= 0; y--) out.push(P.tracks.map((t, k) => fill("f" + t.fam, Math.round(level[k] * MH * 8 - y * 8)) + (Math.round(t.level * (MH - 1)) === y ? sp("hi", "[]") : sp("q", "│ ")) + " ").join("") + fill("ac", Math.round(master * MH * 8 - y * 8)).repeat(3));
  const line = (fn) => P.tracks.map((t, k) => fn(t, k) + " ").join("");
  out.push(line((t, k) => sp(cur[0] === k ? "sel" : quiet(t) ? "off" : "f" + t.fam, pad(t.short, 3))) + sp("hi", "OUT"), line((t) => sp("e", t.level ? String(Math.round(db(t.level))).padStart(3) : "off")) + sp("e", " dB"));
  out.push(line((t) => { const p = Math.round((t.pan - 0.5) * 100); return sp(p ? "hi" : "q", p ? (p < 0 ? "L" : "R") + two(Math.abs(p)) : " C "); }) + sp("e", "pan"), line((t) => (t.mute ? sp("sel", "[M]") : sp("q", "[m]"))) + sp("e", "mut"), line((t) => (t.solo ? sp("inv ac", "[S]") : sp("q", "[s]"))) + sp("e", "sol"), sp("ac", "X") + sp("e", pad("  opens the effects: drive, EQ, chorus, duck, delay, reverb", 66))); rows("l-mix", out);
}
// ---------- the step panel ----------
const near = (list, i, d) => list[clamp(i + d, 0, list.length - 1)];
const FIELDS = [
  { l: "NOTES", v: (c) => c.n.map(noteName).join(" "), go: (c, d, big) => ({ ...c, n: moved(c.n, d * (big ? 12 : 1)) }) },
  { l: "VELOCITY", bar: (c) => c.v, v: (c) => Math.round(c.v * 100) + " %", go: (c, d, big) => ({ ...c, v: clamp(Math.round(c.v * 100 + d * (big ? 10 : 2)) / 100, 0.01) }), set: (c, x) => ({ ...c, v: Math.max(0.01, Math.round(x * 100) / 100) }), def: { v: 0.85 } },
  { l: "CHANCE", bar: (c) => (c.ch ?? 100) / 100, v: (c) => (c.ch ?? 100) + " %", go: (c, d, big) => ({ ...c, ch: clamp((c.ch ?? 100) + d * (big ? 25 : 5), 0, 100) }), set: (c, x) => ({ ...c, ch: Math.round(x * 20) * 5 }), def: { ch: 100 } },
  { l: "WHEN", v: (c) => c.when ?? "always", go: (c, d) => ({ ...c, when: near(WHEN, WHEN.indexOf(c.when ?? "always"), d) }), def: { when: "always" } },
  { l: "RATCHET", bar: (c) => (c.r ?? 1) / 8, v: (c) => (c.r > 1 ? c.r + " hits" : "1 hit"), go: (c, d) => ({ ...c, r: clamp((c.r ?? 1) + d, 1, 8) }), set: (c, x) => ({ ...c, r: clamp(Math.ceil(x * 8), 1, 8) }), def: { r: 1 } },
  { l: "TIMING", bar: (c) => 0.5 + (c.m ?? 0) / 100, v: (c) => (c.m ? `${Math.abs(c.m)} % ${c.m < 0 ? "early" : "late"}` : "on time"), go: (c, d, big) => ({ ...c, m: clamp((c.m ?? 0) + d * (big ? 10 : 1), -50, 50) }), set: (c, x) => ({ ...c, m: Math.round(x * 100) - 50 }), def: { m: 0 } },
  { l: "TIE", v: (c) => (c.tie ? "to the step before" : "no"), go: (c, d) => ({ ...c, tie: d > 0 }), def: { tie: false } },
  { l: "LOCKS", v: (c) => (c.l ? engOf(T()).params.filter((p) => p.id in c.l).map((p) => p.label.toLowerCase()).join(", ") : "none"), go: (c, d) => (d < 0 ? { ...c, l: undefined } : c), def: { l: undefined } },
  { l: "TRACK LENGTH", tr: () => Q().len[cur[0]] + " steps", bar: () => Q().len[cur[0]] / MAX_STEPS, len: true },
  { l: "ARPEGGIO", tr: () => ARP.modes[T().arp], key: "arp", lo: 0, hi: ARP.modes.length - 1, d0: 0 },
  { l: "ARP RATE", tr: () => ARP.every[T().every][0], key: "every", lo: 0, hi: ARP.every.length - 1, d0: 3 },
  { l: "ARP OCTAVES", tr: () => String(T().oct), key: "oct", lo: 1, hi: 4, d0: 1 },
];
const moved = (n, d) => (n.some((x) => x + d < 0 || x + d > 127) ? n : n.map((x) => x + d));
function norm(c) { const o = { v: c.v, n: c.n }; if (c.tie) o.tie = true; if (c.ch !== undefined && c.ch < 100) o.ch = c.ch; if (c.when && c.when !== "always") o.when = c.when; if (c.r > 1) o.r = c.r; if (c.m) o.m = c.m; if (c.l && Object.keys(c.l).length) o.l = c.l; return o; }
const FB = 18, FL = 14, fieldAt = (y) => (y >= 1 && y <= 8 ? y - 1 : y >= 10 && y <= 13 ? y - 2 : -1);
function drawStep() {
  const c = at(), t = T(), focus = document.activeElement === $("l-step"), a = area(), n = anchor ? targets().length : 0, f = "f" + t.fam;
  const line = (F, i) => {
    const lab = sp(focus && fld === i ? "sel" : F.tr || c ? "" : "q", pad(F.l, FL - 1)) + " ", val = F.tr ? F.tr() : c ? F.v(c) : "-"; if (!F.bar || (!F.tr && !c)) return lab + sp(F.tr || c ? "hi" : "q", esc(pad(val, 32)));
    const x = Math.round(clamp(F.bar(c)) * FB); return lab + sp(f, "█".repeat(x)) + sp("q", "·".repeat(FB - x)) + val.padStart(13);
  };
  const s = samples.get(t.sample), L = FIELDS.map(line);
  rows("l-step", [sp("hi", pad(n > 1 || (anchor && !c) ? `${a.k1 - a.k0 + 1} x ${a.s1 - a.s0 + 1} selected, ${n} on` : `${t.name}, step ${cur[1] + 1}: ${c ? "on" : cur[1] < Q().len[cur[0]] ? "off, Enter turns it on" : "after the track's end"}`, 46)), ...L.slice(0, 8), sp("e", "─".repeat(46)), ...L.slice(8), sp("e", "─".repeat(46)),
    usesSample(t) ? (s ? esc(pad("SAMPLE        " + s.name, 38)) + ((s.data.length / s.rate).toFixed(2) + " s").padStart(8) : pad("No sample: silent until you load one.", 46)) : sp("q", pad("A WAV dropped on a track makes it a SAMPLER.", 46))]);
}
function drawProject() {
  const list = []; for (let y = 0; y < 8; y++) { let h = ""; for (let x = 0; x < 8; x++) { const i = y * 8 + x, live = now && now.pat === i; h += sp(i === pat ? "sel" : live ? "now on" : isEmpty(P.pats[i]) ? "q" : "hi", two(i + 1)) + (live ? sp("ac", "▸") : " ") + " "; } list.push(h); } rows("l-pat", list);
  const L = H.done.slice(-5).reverse().map((e, i) => sp(i ? "e" : "", esc(pad((i ? "  " : "› ") + e.label, 34))));
  rows("l-his", [sp("e", "─".repeat(34)), ...Array.from({ length: 5 }, (_, i) => L[i] ?? (i === 0 ? sp("q", pad("  nothing to undo", 34)) : " ".repeat(34))), sp("e", pad(canSave ? (savedAt ? "Saved " + savedAt.toTimeString().slice(0, 8) : "Saves by itself as you work") : "Not saving", 34))]);
}

// ---------- the piano roll ----------
const RP = 28, RK = 6, RV = 5; let rolling = false, low = 40, pitch = 60; const rc = [], rn = [];
function buildRoll() { const el = $("l-roll"); grid(el, RP, RK, PAGE, rc, rn); for (let i = 0; i < 2; i++) { const d = document.createElement("div"); d.textContent = " "; el.prepend(d); beats[2 - i] = d; } const v = document.createElement("div"); v.id = "l-vel"; v.style.height = "auto"; el.append(v); }
const inScale = (n) => SCALES[P.scale][1].includes((n - P.root + 120) % 12);
function drawRoll() {
  if (!rolling) return; const t = T(), f = "f" + t.fam, b = base(), r = row(), len = Q().len[cur[0]], n = nowOn(cur[0]); low = clamp(low, 0, 128 - RP);
  const head = `${two(cur[0] + 1)} ${t.name}   PATTERN ${two(pat + 1)}   KEY ${NOTES12[P.root]} ${SCALES[P.scale][0]}   ${noteName(pitch)}, step ${cur[1] + 1}`; if (beats[1].textContent !== head) beats[1].textContent = head;
  let h = " ".repeat(RK); for (let i = 0; i < PAGE; i += 4) h += pad(beat(b + i), 16); if (beats[2].textContent !== h) { beats[2].textContent = h; beats[2].className = "e"; }
  for (let i = 0; i < RP; i++) {
    const p = low + i, key = inScale(p), root = (p - P.root + 120) % 12 === 0; put(rn[i], pad(noteName(p), RK), p === pitch ? "sel" : root ? "ac" : key ? "" : "q");
    for (let j = 0; j < PAGE; j++) { const s = b + j, c = s < len ? r[s] : null, on = c?.n.includes(p); put(rc[i][j], s >= len ? "    " : on ? (tied(r, s, len) && r[s + 1].n.includes(p) ? "████" : "███ ") : root ? "∙∙∙ " : key ? "·   " : "    ", (on ? f + " on" : "q") + (n === s ? " now" : "") + (cur[1] === s && p === pitch ? " cur" : "")); }
  }
  const v = [sp("e", "─".repeat(RK + PAGE * 4))]; for (let y = RV - 1; y >= 0; y--) v.push((y === RV - 1 ? sp("e", "VEL   ") : " ".repeat(RK)) + Array.from({ length: PAGE }, (_, j) => { const c = b + j < len ? r[b + j] : null, m = c ? Math.round(c.v * RV * 8) - y * 8 : 0; return m > 0 ? fill(f, m).repeat(3) + " " : sp("q", y ? "    " : "·   "); }).join(""));
  const c = at(); rows("l-side", [sp("hi", pad("STEP " + (cur[1] + 1), 18)), ...(c ? FIELDS.slice(0, 8).flatMap((F) => (F.l === "NOTES" ? ["", sp("e", "NOTES"), ...Array.from({ length: NOTES }, (_, i) => pad(c.n[i] === undefined ? "" : noteName(c.n[NOTES > c.n.length ? c.n.length - 1 - i : NOTES - 1 - i]), 18)), ""] : F.l === "LOCKS" ? [sp("e", pad("LOCKS", 10)) + String(Object.keys(c.l ?? {}).length)] : [sp("e", pad(F.l, 10)) + pad(F.l === "TIE" ? (c.tie ? "yes" : "no") : F.v(c), 8)])) : [pad("off", 18), ...Array(14).fill("")])]);
  v.push(sp("e", pad("Click writes or erases, drag right holds   Enter Note   T Tie   Shift+Up, Down Octave   K Scale   Shift+K Key   Esc Close", 134))); rows("l-vel", v);
}
let peak = 0;
function drawTop() {
  const s = Math.max(0, now?.step ?? 0), sc = audio.tele?.scope, W = 56; let line = "▁".repeat(W);
  if (sc && audio.playing) { line = ""; const st = Math.floor(sc.length / W); for (let i = 0; i < W; i++) { let m = 0; for (let j = 0; j < st; j++) m = Math.max(m, Math.abs(sc[i * st + j])); line += LV[1 + Math.min(7, Math.round(Math.sqrt(m) * 8))]; } }
  const n = Math.min(18, Math.round(peak * 18)), ld = Math.round(audio.load * 100);
  rows("l-top", [`POSITION ${sp("hi", `${1 + Math.floor(s / 16)}.${1 + (Math.floor(s / 4) % 4)}.${1 + (s % 4)}`)}   WAVE ${sp("ac", line)}   OUT ${sp("ac", "█".repeat(n))}${sp("q", "░".repeat(18 - n))}   VOICES ${sp("hi", String(audio.tele?.voices ?? 0).padStart(2))}   LOAD ${sp("hi", String(ld).padStart(2) + " %")}`]);
}

// ---------- actions ----------
const edit = (label, ch, merge) => H.edit(label, ch, merge), tp = (...x) => ["tracks", cur[0], ...x];
const sp1 = (k, s) => ["pats", pat, "steps", k, s], edits = (label, ch, merge) => edit(label, P.pats[pat] ? ch : [[["pats", pat], emptyPattern()], ...ch], merge);
function targets() { const a = area(), o = []; for (let k = a.k0; k <= a.k1; k++) for (let s = a.s0; s <= a.s1 && s < Q().len[k]; s++) if (row(k)[s]) o.push([k, s]); return o; }
const who = (l) => (l.length > 1 ? `${l.length} steps` : `${P.tracks[l[0][0]].name} step ${l[0][1] + 1}`);
/** Changes every selected step that is on, or the one under the cursor. */
function editSteps(what, fn, merge) { const l = targets(); if (!l.length) { say("This step is off. Enter turns it on."); return false; } edits(`${who(l)} ${what}`, l.map(([k, s]) => [sp1(k, s), norm(fn(row(k)[s], k))]), merge); return true; }
function tellStep() { const c = at(); say(`${T().name}, step ${cur[1] + 1}: ${c ? c.n.map(noteName).join(" ") + (c.tie ? ", tied" : "") : cur[1] < Q().len[cur[0]] ? "off" : "after the track's end"}`); dirty = true; }
function tellPar() { const p = engOf(T()).params[par], own = lock && at()?.l?.[p.id]; say(`${T().name}${own !== undefined && own !== false ? ` step ${cur[1] + 1}` : ""}, ${p.label.toLowerCase()}: ${show(p, own || own === 0 ? own : T().p[p.id])}`); dirty = true; }
function go(k, s = cur[1], keep = false) { if (keep) anchor ??= cur; else anchor = null; if (k !== cur[0]) hitDirty = true; cur = [k, s]; dirty = true; }
async function hear(k, note, vel = 0.85) { if (await sound()) audio.send(["trigger", k, vel, note]); }
const chordBefore = (k, s) => row(k).slice(0, s).findLast(Boolean)?.n ?? [noteOf(k)];
function setStep(on) {
  const [k, s] = cur, t = P.tracks[k]; if (s >= Q().len[k]) return say(`${t.name} ends at step ${Q().len[k]}. TRACK LENGTH in the STEP box makes it longer.`);
  edits(`${t.name} step ${s + 1} ${on ? "on" : "off"}`, [[sp1(k, s), on ? { v: 0.85, n: [...chordBefore(k, s)] } : null]], "paint" + gesture); if (on && !audio.playing) hear(k, at().n[0]); tellStep();
}
function transpose(d) { if (!editSteps(d > 0 ? "note up" : "note down", (c) => ({ ...c, n: moved(c.n, d) }), `note${cur}${anchor}`)) return; const c = at(); if (c && !audio.playing) hear(cur[0], c.n[0]); tellStep(); }
function tie() {
  const [k, s] = cur, c = at(); if (!anchor && !c) { if (!s || !row(k)[s - 1] || s >= Q().len[k]) return say("A tie needs a note on the step before."); edits(`${T().name} step ${s + 1} tied`, [[sp1(k, s), { v: row(k)[s - 1].v, n: [...row(k)[s - 1].n], tie: true }]]); return tellStep(); }
  const l = targets(), on = l.some(([a, b]) => !row(a)[b].tie); if (editSteps(on ? "tied" : "not tied", (x) => ({ ...x, tie: on }))) tellStep();
}
function wipe(label = "erased") { const l = targets(); if (!l.length) return say("Nothing here to erase."); edits(`${who(l)} ${label}`, l.map(([k, s]) => [sp1(k, s), null])); say(`${who(l)} ${label}.`); }
function copy() { const a = area(); clip = []; for (let k = a.k1; k >= a.k0; k--) clip.push({ engine: P.tracks[k].engine, cells: Array.from({ length: a.s1 - a.s0 + 1 }, (_, i) => structuredClone(a.s0 + i < Q().len[k] ? row(k)[a.s0 + i] : null)) }); say(`${clip.length} x ${clip[0].cells.length} copied. Paste puts them at the cursor.`); }
function paste() {
  if (!clip) return say("Nothing copied yet."); const a = area(), top = a.k1, s0 = a.s0, ch = [];
  clip.forEach((r, j) => { const k = top - j; if (k < 0) return; r.cells.forEach((c, i) => { if (s0 + i < Q().len[k]) { const x = structuredClone(c); if (x?.l && r.engine !== P.tracks[k].engine) delete x.l; ch.push([sp1(k, s0 + i), x]); } }); });
  edits("paste", ch); anchor = null; cur = [top, s0]; say("Pasted."); dirty = true;
}
function setField(d, big, x, merge) {
  const F = FIELDS[fld];
  if (F.tr) {
    const a = area(), ks = Array.from({ length: a.k1 - a.k0 + 1 }, (_, i) => a.k0 + i), name = ks.length > 1 ? ks.length + " tracks" : T().name;
    if (F.len) { const v = x !== undefined ? clamp(Math.round(x * MAX_STEPS), 1, MAX_STEPS) : null; edits(`${name} length`, ks.map((k) => [["pats", pat, "len", k], v ?? clamp(Q().len[k] + d * (big ? 16 : 1), 1, MAX_STEPS)]), merge); }
    else if (d) edit(`${name} ${F.l.toLowerCase()}`, ks.map((k) => [["tracks", k, F.key], clamp(P.tracks[k][F.key] + d, F.lo, F.hi)]), merge);
    return say(`${T().name}, ${F.l.toLowerCase()}: ${F.tr()}`);
  }
  if (x !== undefined && !F.set) return; if (editSteps(F.l.toLowerCase(), (c) => (x !== undefined ? F.set(c, clamp(x)) : F.go(c, d, big)), merge) && at()) { if (!fld && !audio.playing) hear(cur[0], at().n[0]); say(`${T().name}, step ${cur[1] + 1}, ${F.l.toLowerCase()}: ${F.v(at())}`); }
}
function plainField() { const F = FIELDS[fld]; if (F.len) edits(`${T().name} length`, [[["pats", pat, "len", cur[0]], 32]]); else if (F.tr) edit(`${T().name} ${F.l.toLowerCase()} default`, [[tp(F.key), F.d0]]); else if (F.def) editSteps(F.l.toLowerCase() + " default", (c) => ({ ...c, ...F.def })); }
function pattern(i) { pat = (i + PATTERNS) % PATTERNS; anchor = null; if (cur[1] >= Math.max(...Q().len)) cur = [cur[0], cur[1] % PAGE]; hitDirty = true; audio.send(["pattern", pat]); say(`Pattern ${pat + 1}${isEmpty(P.pats[pat]) ? ", empty" : ""}.${audio.playing && now?.pat !== pat ? " It starts on the next bar." : ""}`); dirty = true; }
function duplicate() { const i = P.pats.findIndex((q, j) => j > pat && isEmpty(q)), to = i < 0 ? P.pats.findIndex(isEmpty) : i; if (to < 0) return say("All 64 patterns are in use."); const from = pat; edit(`pattern ${from + 1} copied to ${to + 1}`, [[["pats", to], structuredClone(Q())]]); pattern(to); say(`Pattern ${from + 1} copied to ${to + 1}.`); }
function setLock(on) { lock = on; $("b-lock").setAttribute("aria-pressed", on); say(on ? "Lock is on: the knobs of TRACK change only the selected steps." : "Lock is off: the knobs change the whole track."); dirty = true; }
function setPar(x, merge, clear) {
  const p = engOf(T()).params[par], v = clear ? p.def : fromBar(p, clamp(x)); if (!lock) { edit(`${T().name} ${p.label.toLowerCase()}`, [[tp("p", p.id), v]], merge); return tellPar(); }
  const id = T().engine, l = targets().filter(([k]) => P.tracks[k].engine === id); if (!l.length) return say("This step is off. Enter turns it on, then it can hold a lock.");
  if (!clear && l.some(([k, s]) => { const o = row(k)[s].l; return o && !(p.id in o) && Object.keys(o).length >= LOCKS; })) return say(`A step holds ${LOCKS} locks at most. Two clicks on a locked knob free it.`);
  edits(`${who(l)} lock ${p.label.toLowerCase()}`, l.map(([k, s]) => { const c = row(k)[s], o = { ...c.l }; if (clear) delete o[p.id]; else o[p.id] = v; return [sp1(k, s), norm({ ...c, l: o })]; }), merge); tellPar();
}
// Changing engine: notes still on the old engine's own note move to the new one's, so a kick's low C does not transpose a sample. Locks belong to the old knobs.
function swap(k, e) {
  const t = P.tracks[k], old = engOf(t).note, all = P.pats.flatMap((q) => (q ? q.steps[k].filter(Boolean) : [])), plain = all.every((c) => c.n.length === 1 && c.n[0] === old), ch = [];
  P.pats.forEach((q, i) => q?.steps[k].forEach((c, s) => { if (c && (plain || c.l)) ch.push([["pats", i, "steps", k, s], norm({ ...c, n: plain ? [e.note] : c.n, l: undefined })]); }));
  return [[["tracks", k, "p"], defaults(e)], [["tracks", k, "engine"], e.id], [["tracks", k, "m"], still()], [["tracks", k, "trim"], 1], [["tracks", k, "pre"], null], ...ch];
}
function nextEngine(d) { const t = T(), e = engines[(engines.indexOf(engOf(t)) + d + engines.length) % engines.length]; edit(`${t.name} plays ${e.label}`, swap(cur[0], e)); par = 0; say(`${t.name} plays ${e.label}.` + (usesSample(t) && !t.sample ? " Load a WAV to hear it." : "")); if (!audio.playing) hear(cur[0], noteOf(cur[0])); }
const flip = (k, w) => { const t = P.tracks[k]; edit(`${t.name} ${w} ${t[w] ? "off" : "on"}`, [[["tracks", k, w], !t[w]]]); say(`${t.name}: ${w} ${t[w] ? "on" : "off"}.`); };
const undo = () => { const l = H.undo(); say(l ? "Undone: " + l : "Nothing to undo."); dirty = true; }, redo = () => { const l = H.redo(); say(l ? "Done again: " + l : "Nothing to redo."); dirty = true; };
let busy = false;
async function toggle(same) { if (busy) return; busy = true; try { if (audio.playing) { const end = audio.place(); audio.stop(); now = null; halted(end); } else if (await sound()) { audio.send(["pattern", pat]); audio.play(same === true ? audio.seedOf() : undefined); } CF().set($("b-play"), audio.playing ? "Stop" : "Play"); } finally { busy = false; dirty = true; } }
function whole(label, p) { edit(label, [["name", "bpm", "root", "scale", "master", "gen", "song", "lanes", "autos", "live"].map((x) => [[x], p[x]]), p.tracks.flatMap((t, k) => Object.entries(t).map(([w, v]) => [["tracks", k, w], v])), p.pats.map((q, i) => [["pats", i], q])].flat()); }
function room(name) { app.classList.toggle("room", !!name); app.classList.toggle("rolling", name === "roll"); app.classList.toggle("browsing", name === "sounds"); app.classList.toggle("mixing", name === "desk"); app.classList.toggle("writing", name === "gen"); writing = name === "gen"; app.classList.toggle("cutting", name === "cut"); cutting = name === "cut"; app.classList.toggle("arranging", name === "song"); arr.on = name === "song"; app.classList.toggle("exporting", name === "out"); outing = name === "out"; app.classList.toggle("performing", name === "live"); live.on = name === "live"; app.classList.toggle("wiring", name === "midi"); mio.on = name === "midi"; if (typing && name && name !== "roll") setTyping(false); rolling = name === "roll"; browsing = name === "sounds"; mixing = name === "desk"; title("roll", { sounds: "SOUNDS", desk: "MIXER", gen: "GENERATE", cut: "SAMPLE", song: "SONG", out: "EXPORT", live: "LIVE", midi: "MIDI" }[name] ?? "PIANO ROLL"); if (name) CF().refresh(); $({ roll: "l-roll", sounds: "l-brow", desk: "l-desk", gen: "l-gen", cut: "l-cut", song: "l-song", out: "l-out", live: "l-live", midi: "l-midi" }[name] ?? "l-seq").focus({ preventScroll: true }); dirty = true; }
function roll(on) { if (on) { anchor = null; pitch = at()?.n[0] ?? noteOf(cur[0]); low = pitch - 13; room("roll"); say("Piano roll. Escape goes back."); } else { room(null); tellStep(); } }

// ---------- the mixer room ----------
// Sixteen strips and the master. A place is [column, row]: column 16 is the master, whose rows are its own knobs.
const DL = 9, DC = 7, DB = 6, DF = 10, DX = DL + DC * TRACKS + 2, KN = fx.strip.length, MB = 10; let mixing = false, desk = [0, 0]; const down = [1, 1, 1], outs = [0, 0];
const fxShow = (p, v) => (p.unit === "track" ? P.tracks[v].name : p.unit === "dB" ? (v > 0 ? "+" : "") + v.toFixed(1) + " dB" : show(p, v)), small = (p, v) => (p.unit === "dB" ? (v > 0 ? "+" : "") + v.toFixed(1) : p.unit === "Hz" ? (v < 1000 ? String(Math.round(v)) : (v / 1000).toFixed(1) + "k") : Math.round(v * 100) + " %");
const MROWS = fx.master.flatMap((p, i) => (p.group ? [...(i ? [null] : []), p.group, p] : [p]));
/** The knob under the cursor: where it lives, how to read it and what it does to the project. */
function knob([c, r] = desk) {
  if (c === TRACKS) { const p = fx.master[r]; return { p, name: `${MROWS.slice(0, MROWS.indexOf(p)).findLast((x) => typeof x === "string").toLowerCase()} ${p.label.toLowerCase()}`, v: P.master[p.id], path: ["master", p.id] }; }
  const t = P.tracks[c]; if (r < KN) { const p = fx.strip[r]; return { p, name: `${t.name} ${p.label.toLowerCase()}`, v: t.fx[p.id], path: ["tracks", c, "fx", p.id] }; }
  if (r === KN) return { p: { min: 0, max: 1, def: 0.8, unit: "%" }, name: `${t.name} level`, v: t.level, path: ["tracks", c, "level"], say: () => db(P.tracks[c].level).toFixed(1) + " dB" };
  if (r === KN + 1) return { p: { min: 0, max: 1, def: 0.5, unit: "%" }, name: `${t.name} pan`, v: t.pan, path: ["tracks", c, "pan"], say: () => String(Math.round((P.tracks[c].pan - 0.5) * 100)) };
  return { flip: r === KN + 2 ? "mute" : "solo", name: `${t.name} ${r === KN + 2 ? "mute" : "solo"}` };
}
const tellKnob = () => { const q = knob(); say(q.flip ? `${q.name}: ${P.tracks[desk[0]][q.flip] ? "on" : "off"}` : `${q.name}: ${q.say ? q.say() : fxShow(q.p, q.v)}`); dirty = true; };
function turn(x, merge) { const q = knob(); if (q.flip) return; let v = fromBar(q.p, clamp(x)); if (q.p.unit === "dB") { v = Math.round(v * 2) / 2; } edit(q.name, [[q.path, v]], merge); tellKnob(); }
function nudge(d, big, merge) { const q = knob(); if (q.flip) { if (!!P.tracks[desk[0]][q.flip] !== d > 0) flip(desk[0], q.flip); return; } turn(toBar(q.p, q.v) + d * (q.p.choices || q.p.step ? 1 / (q.p.max - q.p.min) : big ? 0.1 : 1 / 60), merge); }
const rest = () => { const q = knob(); if (q.flip) return; edit(`${q.name} default`, [[q.path, q.p.def]]); tellKnob(); };
function deskGo(c, r) { const old = desk[0]; desk = [(c + TRACKS + 1) % (TRACKS + 1), r]; const n = desk[0] === TRACKS ? fx.master.length : KN + 4; if ((old === TRACKS) !== (desk[0] === TRACKS)) desk[1] = Math.min(desk[1], n - 1); desk[1] = (desk[1] + n) % n; if (desk[0] < TRACKS && desk[0] !== cur[0]) go(desk[0]); tellKnob(); }
function openDesk(on = !mixing) { if (on) { desk = [cur[0], Math.min(desk[1], KN + 3)]; room("desk"); say("Mixer. Arrows move, Alt with the arrows turns a knob, Escape goes back."); } else { room(null); tellStep(); } }
function deskBar(p, v, n, f) {                                    // a knob that goes both ways grows from the middle
  const x = clamp(toBar(p, v)), both = p.min < 0, a = both ? Math.min(0.5, x) : 0, b = both ? Math.max(0.5, x) : x; if (both && Math.abs(x - 0.5) < 0.004) return sp("q", "·".repeat(n / 2 - 1) + "││" + "·".repeat(n / 2 - 1));
  const i = both ? Math.floor(a * n + 0.01) : 0, j = Math.max(i + (x > 0 ? 1 : 0), Math.round(b * n)); return sp("q", "·".repeat(i)) + sp(f, "█".repeat(j - i)) + sp("q", "·".repeat(n - j));
}
function drawDesk() {
  const on = (c, r) => desk[0] === c && desk[1] === r, strip = (lab, r, fn) => sp(desk[0] < TRACKS && desk[1] === r ? "hi" : "e", pad(lab, DL)) + P.tracks.map((t, k) => fn(t, k, "f" + t.fam) + " ").join(""), L = [];
  L.push(strip("", -1, (t, k, f) => sp(desk[0] === k ? "sel" : quiet(t) ? "off" : f, pad(two(k + 1) + " " + t.short, DB))));
  fx.strip.forEach((p, r) => { L.push(strip(p.label, r, (t, k, f) => deskBar(p, t.fx[p.id], DB, quiet(t) ? "off" : p.id === "midf" && !t.fx.mid ? "q" : f)), strip("", r, (t, k) => { const v = t.fx[p.id], idle = p.id === "midf" ? !t.fx.mid : v === p.def; return sp(on(k, r) ? "cur" : idle ? "q" : "hi", pad(small(p, v), DB)); })); });
  L.push(sp("e", "─".repeat(DL + DC * TRACKS - 1) + " "));
  for (let y = DF - 1; y >= 0; y--) L.push(strip(y === DF - 1 ? "LEVEL" : "", KN, (t, k, f) => fill(f, Math.round(level[k] * DF * 8 - y * 8)).repeat(2) + (Math.round(t.level * (DF - 1)) === y ? sp("hi", "[  ]") : sp("q", " ││ "))));
  L.push(strip("", KN, (t, k) => sp(on(k, KN) ? "cur" : "e", pad(t.level ? db(t.level).toFixed(1) : "off", DB))), strip("PAN", KN + 1, (t, k) => { const p = Math.round((t.pan - 0.5) * 100); return sp(on(k, KN + 1) ? "cur" : p ? "hi" : "q", pad(p ? (p < 0 ? "L" : "R") + two(Math.abs(p)) : "C", DB)); }));
  L.push(strip("MUTE", KN + 2, (t, k) => sp(on(k, KN + 2) ? "cur" : t.mute ? "sel" : "q", t.mute ? "[MUTE]" : "[mute]")), strip("SOLO", KN + 3, (t, k) => sp(on(k, KN + 3) ? "cur" : t.solo ? "inv ac" : "q", t.solo ? "[SOLO]" : "[solo]")));
  const R = MROWS.map((p) => { if (!p) return ""; if (typeof p === "string") return sp("ac", pad(p, 31)); const v = P.master[p.id], r = fx.master.indexOf(p); return sp(on(TRACKS, r) ? "cur" : "", pad(p.label, 10)) + " " + (p.choices || p.step ? sp("hi", pad(fxShow(p, v), 20)) : deskBar(p, v, MB, "ac") + fxShow(p, v).padStart(10)); });
  const cutBar = (name, g, d = -20 * Math.log10(Math.max(g, 0.001))) => { const n = Math.min(MB, Math.round(d / 1.5)); return pad(name, 11) + sp("f1", "█".repeat(n)) + sp("q", "·".repeat(MB - n)) + (d < 0.05 ? "0" : "-" + d.toFixed(1)).padStart(7) + " dB"; }, outBar = (name, v) => { const d = v > 0.001 ? 20 * Math.log10(v) : -60, n = Math.round(clamp((d + 40) / 40) * MB); return pad(name, 11) + sp("ac", "█".repeat(n)) + sp("q", "·".repeat(MB - n)) + (d <= -60 ? "off" : d.toFixed(1)).padStart(7) + " dB"; };
  R.push("", sp("ac", pad("TURNED DOWN", 31)), cutBar("Compressor", down[0]), cutBar("Limiter", down[1]), cutBar("Sidechain", down[2]), "", sp("ac", pad("OUT", 31)), outBar("Left", outs[0]), outBar("Right", outs[1]), sp("e", pad("Never over -1 dB", 31)));
  L.push("", sp("e", pad("Arrows Move   Alt+Arrows Turn   Delete Default   Drag Turn   M Mute   S Solo   H Hear   Space Play   Esc Back", DX)));
  rows("l-desk", L.map((l, i) => (R[i] ? (l || " ".repeat(DX - 2)) + "  " + R[i] : l)));
}
/** What is under the pointer: [column, row], or null. */
function deskAt(x, y) {
  y = Math.floor(y); if (x >= DX) { const p = MROWS[y]; return p && typeof p !== "string" ? [TRACKS, fx.master.indexOf(p)] : null; }
  const c = Math.floor((x - DL) / DC); if (c < 0 || c >= TRACKS) return null; if (y === 0) return [c, desk[0] < TRACKS ? desk[1] : 0]; const f = 1 + KN * 2 + 1; if (y >= 1 && y <= KN * 2) return [c, (y - 1) >> 1]; if (y >= f && y <= f + DF) return [c, KN]; const r = y - f - DF; return r >= 1 && r <= 3 ? [c, KN + r] : null;
}

// ---------- GENERATE ----------
// Three places: the styles, the tracks (which to keep) and the song. gat is [place, row].
let writing = false, gat = [0, 0], typed = ""; const lib = { engines, fx, sounds: SOUNDS }, GS = 58, SW = 154;
const GO = [["G", "New seed", () => compose()], ["T", "Mutate", () => stir()], ["A", "Other slot", () => other()], ["W", "Write a song", () => song()], ["P", "Play the song", () => playSong()]], goAt = []; { let x = 0; for (const [k, l] of GO) { const n = k.length + l.length + 5; goAt.push([x, x + n]); x += n + 2; } }
const genName = (g = P.gen) => (g.seed ? `${STYLES.find((s) => s.id === g.style)?.name ?? g.style} ${g.seed}${g.moved ? ` + ${g.moved} moved` : ""}` : "your own music"), mins = (bars) => { const s = Math.round((bars * 240) / P.bpm); return `${Math.floor(s / 60)}:${two(s % 60)}`; };
function openGen(on = !writing) { if (on) { gat = [0, Math.max(0, STYLES.findIndex((s) => s.id === P.gen.style))]; typed = ""; room("gen"); say("Choose a style and press Enter. Each press writes something new, and U takes it back."); } else { room(null); tellStep(); } }
/** After a change to the whole pattern: hear it at once. A song that is playing gives way to the pattern. */
async function hearAll() { hitDirty = dirty = true; if (audio.playing) { if (audio.tele?.row >= 0) audio.send(["pattern", pat]); } else await toggle(); }
function compose(seed = 1 + Math.floor(Math.random() * 9999)) { const st = STYLES[gat[0] === 0 ? gat[1] : Math.max(0, STYLES.findIndex((s) => s.id === P.gen.style))], stay = kept(P); typed = ""; if (P.tracks.every((t) => t.keep)) return say("Every track is kept, so there is nothing to write."); edit(`${st.name} ${seed}`, generateInto(lib, P, pat, st.id, seed)); say(`${genName()}, in pattern ${pat + 1}.${stay ? " Kept tracks, key and tempo stay." : ""}`); return hearAll(); }
function stir() { if (isEmpty(P.pats[pat])) return say("This pattern is empty, so there is nothing to mutate."); edit("mutate " + AMOUNTS[P.gen.amount], mutateInto(lib, P, pat, Math.floor(Math.random() * 2 ** 31))); say(`Moved ${AMOUNTS[P.gen.amount]}: ${genName()}.`); return hearAll(); }
function other() { const first = !P.gen.other, at = P.gen.other?.at ?? pat; edit("slot " + (P.gen.slot === "A" ? "B" : "A"), otherSlot(P, pat)); if (at !== pat) pattern(at); say(first ? `Slot ${P.gen.slot} starts as a copy. Change it: the other slot waits.` : `Slot ${P.gen.slot}: ${genName()}.`); return hearAll(); }
function song() { if (isEmpty(P.pats[pat])) return say("This pattern is empty. A song needs one to start from."); const ch = songInto(lib, P, pat); if (!ch) return say("A song needs up to ten empty patterns, and there are not enough."); edit("write a song", ch); gat = [2, 0]; say(`A song of ${P.song.length} parts around pattern ${pat + 1}, ${mins(P.song.reduce((n, r) => n + r.bars, 0))}. P plays it.`); dirty = true; }
async function playSong(from = 0) { if (!P.song.length) return say("There is no song yet. W writes one."); if (busy) return; busy = true; try { if (await sound()) { now = null; audio.playSong(from); say(`The song, from ${P.song[from].name}.`); CF().set($("b-play"), "Stop"); } } finally { busy = false; dirty = true; } }
const setAmount = (d) => { edit("mutate amount", [[["gen"], { ...P.gen, amount: (P.gen.amount + d + 3) % 3 }]], "amount"); say(`Mutate moves ${AMOUNTS[P.gen.amount]}.`); };
const keep = (k) => { const t = P.tracks[k]; edit(`${t.name} ${t.keep ? "free" : "kept"}`, [[["tracks", k, "keep"], !t.keep]]); say(t.keep ? `${t.name} stays when you generate or mutate.` : `${t.name} may change again.`); };
function genGo(dx, dy) {
  let [c, r] = gat; if (c === 2) { if (dy < 0) { c = 0; r = STYLES.length - 1; } else r = (r + dx + P.song.length) % P.song.length; }
  else { if (dx) { c = 1 - c; r = Math.min(r, c ? TRACKS - 1 : STYLES.length - 1); } const n = c ? TRACKS : STYLES.length; r += dy; if (r >= n && P.song.length) { c = 2; r = 0; } else r = (r + n) % n; }
  gat = [c, r]; if (c === 1) cur = [TRACKS - 1 - r, cur[1]]; say(c === 0 ? `${STYLES[r].name}: ${STYLES[r].about}` : c === 1 ? `${T().name}: ${T().keep ? "kept" : "may change"}` : `${P.song[r].name}: ${P.song[r].bars} bars of pattern ${P.song[r].pat + 1}`); dirty = true;
}
/** Where each part of the song starts and ends on the screen. */
function songCols() { const all = P.song.reduce((n, r) => n + r.bars, 0); let b = 0; return P.song.map((r) => { const a = Math.round((b / all) * SW); b += r.bars; return [a, Math.round((b / all) * SW)]; }); }
function drawGen() {
  const g = P.gen, L = [], R = [sp("ac", pad("TRACKS", 34)) + sp("e", "K keeps one as it is")], st = (i) => { const s = STYLES[i]; return sp(gat[0] === 0 && gat[1] === i ? "sel" : s.id === g.style && g.seed ? "ac" : "hi", pad(" " + s.name, 11)) + sp("e", pad(" " + s.about, GS - 13)); };
  L.push(sp("ac", pad("STYLE", GS - 2)), ...STYLES.map((_, i) => st(i)), " ".repeat(GS - 2));
  const field = (l, v, c = "hi") => sp("e", pad(l, 11)) + sp(c, pad(" " + v, GS - 13));
  L.push(field("SEED", typed ? typed + "_   Enter writes it" : g.seed ? String(g.seed) : "none yet, type one or press G", typed ? "ac" : "hi"), field("KEY, TEMPO", `${NOTES12[P.root]} ${SCALES[P.scale][0]}, ${P.bpm} BPM`), field("MUTATE", `${AMOUNTS[g.amount]}   - + change it`), sp("e", pad("HEARING", 11)) + " " + ["A", "B"].map((s) => sp(g.slot === s ? "sel" : "q", ` ${s} `)).join(" ") + sp("e", pad("   " + (g.other ? `other: ${genName(g.other)}` : "A opens a second one"), GS - 13 - 8)), field("PATTERN", `${pat + 1}: ${genName()}`));
  for (let i = 0; i < TRACKS; i++) { const k = TRACKS - 1 - i, t = P.tracks[k], n = nowOn(k), f = "f" + t.fam, r = Q().steps[k], len = Q().len[k], b = n >= 0 ? Math.floor(n / PAGE) * PAGE : 0, any = r.slice(0, len).some(Boolean);
    R.push(sp(gat[0] === 1 && gat[1] === i ? "sel" : any ? f : "q", `${two(k + 1)} ${pad(t.name, 9)}`) + " " + sp(t.keep ? "inv ac" : "q", t.keep ? "[KEEP]" : "[keep]") + "  " + sp(any ? "" : "q", pad(any ? t.pre ?? engOf(t).label : "rests", 16)) + " " + Array.from({ length: PAGE }, (_, s) => { const c = b + s < len ? r[b + s] : null; return sp((c ? f : "q") + (n === b + s ? " now" : ""), c ? LV[Math.max(1, Math.round(c.v * 8))] : b + s < len ? (s % 4 ? "·" : "∙") : " ") + (s % 4 === 3 ? " " : ""); }).join("")); }
  const out = Array.from({ length: 17 }, (_, i) => (L[i] ?? " ".repeat(GS - 2)) + "  " + (R[i] ?? "")); out.push("", GO.map(([k, l]) => sp("e", "[ ") + sp("ac", k) + " " + sp("hi", l) + sp("e", " ]")).join("  "), sp("e", "─".repeat(SW)));
  const song = P.song, all = song.reduce((n, r) => n + r.bars, 0), cols = songCols(), live = audio.playing && now?.row >= 0 && now.row < song.length ? now.row : -1;
  if (!song.length) out.push(sp("ac", "SONG"), "", sp("e", "No song yet. W takes this pattern and writes the rest around it: an intro, a build, a break, a drop, an ending."), "", "", "", "", "", "", "");
  else {
    out.push(sp("ac", "SONG") + sp("e", `   ${song.length} parts, ${all} bars, ${mins(all)}`), "");
    out.push(song.map((r, i) => sp(gat[0] === 2 && gat[1] === i ? "sel" : i === live ? "ac" : "hi", pad(r.name, cols[i][1] - cols[i][0] - 1)) + " ").join(""));
    [0, 1, 2, 3].forEach((f) => out.push(song.map((r, i) => { const q = P.pats[r.pat] ?? NONE, ks = P.tracks.map((t, k) => k).filter((k) => P.tracks[k].fam === f && q.steps[k].slice(0, q.len[k]).some(Boolean)).length, of = Math.max(1, P.tracks.filter((t) => t.fam === f).length); return (ks ? fill("f" + f, Math.max(1, Math.round((ks / of) * 7))) : sp("q", "·")).repeat(cols[i][1] - cols[i][0] - 1) + " "; }).join("")));
    out.push(song.map((r, i) => sp("e", pad(`${r.bars}`, cols[i][1] - cols[i][0] - 1)) + " ").join(""));
    const where = live < 0 ? -1 : Math.min(cols[live][1] - 1, cols[live][0] + Math.floor((now.step / 16 / song[live].bars) * (cols[live][1] - cols[live][0]))); out.push(where < 0 ? "" : " ".repeat(where) + sp("ac", "▲"), "");
  }
  out.push(sp("e", pad("Arrows Move   Enter Write, keep or play from here   0-9 Seed   K Keep   M Mute   S Solo   Space Pattern   U Undo   Esc Back", SW))); rows("l-gen", out);
}

// ---------- the sample editor ----------
// The wave of the original above, its settings below left, what really plays below right. cr is the row: -1 is the wave. cx is the cursor, vw the part of the wave in view, both in samples of the original.
let cutting = false, listing = false, cr = -1, cx = 0, vw = [0, 1], sense = 0.5, rec = null, asking = false, seenOf = null, edge = null; const CW = 154, CB = 16, CL = 12, RX = 58, RW = 96;
const orig = () => (usesSample(T()) ? samples.get(T().sample) : null), cutOf = () => T().cut ?? raw(), ss = (n, rate) => (n / rate).toFixed(n / rate < 10 ? 3 : 2) + " s", sayCut = () => { const F = CROWS[cr]; if (F) say(`${T().name}, ${F.l.toLowerCase()}: ${F.v()}`); dirty = true; };
const setCut = (label, o, merge) => edit(`${T().name} ${label}`, [[tp("cut"), { ...cutOf(), ...o }]], merge), reg = () => region(cutOf(), orig()?.data.length ?? 2), sorted = (l) => [...new Set(l.map(Math.round))].sort((a, b) => a - b).slice(0, SLICES - 1);
const inside = () => { const [a, b] = reg(); return cutOf().marks.filter((m) => m > a && m < b); };
function findHits() { const s = orig(), [a, b] = reg(), m = hits(s.data.subarray(a, b), s.rate, sense).filter((h) => h > s.rate * 0.02).map((h) => h + a); setCut("slices at the hits", { marks: sorted(m) }, "sense"); }
function equalParts(n) { const [a, b] = reg(); setCut(n > 1 ? `in ${n} parts` : "in one piece", { marks: n > 1 ? sorted(parts(a, b, n)) : [] }, "parts"); }
const place = (which, v, m) => { const n = orig().data.length, [a, b] = reg(); setCut(which, which === "start" ? { from: Math.round(clamp(v, 0, b - 2)) } : { to: v >= n ? null : Math.round(clamp(v, a + 2, n)) }, m); };
const secs = (l, key) => ({ l, v: () => ss(cutOf()[key], 1), bar: () => Math.sqrt(cutOf()[key] / 10), go: (d, big, m) => setCut(l.toLowerCase(), { [key]: clamp(Math.round((cutOf()[key] + d * (big ? 0.1 : 0.005)) * 1000) / 1000, 0, MAX_SECONDS) }, m), set: (x, m) => setCut(l.toLowerCase(), { [key]: Math.round(clamp(x) ** 2 * 10000) / 1000 }, m), def: () => setCut(l.toLowerCase() + " off", { [key]: 0 }) });
const sw = (l, key) => ({ l, v: () => (cutOf()[key] ? "yes" : "no"), go: (d) => setCut(`${l.toLowerCase()} ${d > 0 ? "on" : "off"}`, { [key]: d > 0 }), flip: () => setCut(`${l.toLowerCase()} ${cutOf()[key] ? "off" : "on"}`, { [key]: !cutOf()[key] }) });
const span = () => orig().data.length, CROWS = [
  { l: "START", v: () => ss(reg()[0], orig().rate), bar: () => reg()[0] / span(), go: (d, big, m) => place("start", reg()[0] + d * orig().rate * (big ? 0.1 : 0.002), m), set: (x, m) => place("start", clamp(x) * span(), m), def: () => place("start", 0) },
  { l: "END", v: () => ss(reg()[1], orig().rate), bar: () => reg()[1] / span(), go: (d, big, m) => place("end", reg()[1] + d * orig().rate * (big ? 0.1 : 0.002), m), set: (x, m) => place("end", clamp(x) * span(), m), def: () => place("end", span()) },
  secs("FADE IN", "fin"), secs("FADE OUT", "fout"),
  { l: "GAIN", v: () => (cutOf().gain > 0 ? "+" : "") + cutOf().gain.toFixed(1) + " dB", bar: () => (cutOf().gain + 24) / 48, go: (d, big, m) => setCut("gain", { gain: clamp(cutOf().gain + d * (big ? 3 : 0.5), -24, 24) }, m), set: (x, m) => setCut("gain", { gain: Math.round(clamp(x) * 96) / 2 - 24 }, m), def: () => setCut("gain", { gain: 0 }) },
  sw("NORMALISE", "norm"), sw("REVERSE", "rev"),
  { l: "PITCH", v: () => (cutOf().pitch > 0 ? "+" : "") + cutOf().pitch.toFixed(1) + " st", bar: () => (cutOf().pitch / PITCH + 1) / 2, go: (d, big, m) => setCut("pitch", { pitch: clamp(Math.round((cutOf().pitch + d * (big ? 1 : 0.1)) * 10) / 10, -PITCH, PITCH) }, m), set: (x, m) => setCut("pitch", { pitch: Math.round((clamp(x) * 2 - 1) * PITCH) }, m), def: () => setCut("pitch", { pitch: 0 }) },
  { l: "STRETCH", v: () => (cutOf().fit ? "by the fit" : cutOf().stretch.toFixed(2) + " x"), bar: () => (Math.log2(cutOf().fit ? 1 : cutOf().stretch) + 2) / 4, go: (d, big, m) => setCut("stretch", { fit: 0, stretch: clamp(Math.round((cutOf().stretch + d * (big ? 0.1 : 0.01)) * 100) / 100, ...STRETCH) }, m), set: (x, m) => setCut("stretch", { fit: 0, stretch: Math.round(2 ** (clamp(x) * 4 - 2) * 100) / 100 }, m), def: () => setCut("stretch", { fit: 0, stretch: 1 }) },
  { l: "FIT", v: () => (cutOf().fit ? `${cutOf().fit} steps` : "off"), go: (d, big, m) => { const f = cutOf().fit, [a, b] = reg(), now = ((b - a) / orig().rate) * (P.bpm / 15); setCut("fit to the tempo", { fit: f ? near(FITS, FITS.indexOf(f), d) : d > 0 ? FITS.slice(1).reduce((x, y) => (Math.abs(Math.log(y / now)) < Math.abs(Math.log(x / now)) - 1e-6 ? y : x)) : 0 }, m); }, def: () => setCut("fit off", { fit: 0 }) },
  { l: "HITS", v: () => `${Math.round(sense * 100)} %`, bar: () => sense, go: (d, big) => { sense = clamp(sense + d * (big ? 0.2 : 0.05)); findHits(); }, set: (x) => { sense = Math.round(clamp(x) * 20) / 20; findHits(); }, def: () => { sense = 0.5; findHits(); } },
  { l: "SLICES", v: () => { const n = inside().length + 1; return n > 1 ? String(n) : "one piece"; }, go: (d) => equalParts(clamp((inside().length + 1 === 1 && d > 0 ? 1 : inside().length + 1) + d, 1, SLICES)), def: () => equalParts(1) },
];
const CGO = [["Enter", "Hear", () => hearSlice()], ["I", "Mark", () => mark()], ["N", "Slices to steps", () => toSteps()], ["R", "Record", () => record()], ["O", "Open a folder", () => $("folder").click()], ["W", "Load WAV", () => $("file").click()]], cgoAt = []; { let x = 0; for (const [k, l] of CGO) { const n = k.length + l.length + 5; cgoAt.push([x, x + n]); x += n + 2; } }
function openCut(on = !cutting) { if (on) { listing = false; cr = -1; room("cut"); say(orig() ? `${T().name} plays ${orig().name}. The original is never changed.` : `${T().name} has no sample yet. W loads one, R records, O opens a folder.`); } else { if (rec) record(); listing = false; room(null); tellStep(); } }
/** A slice's number in the sound that plays: a reversed sample counts from the other end. */
function sliceAt(at) { const m = inside(), i = m.filter((x) => x <= at).length; return cutOf().rev ? m.length - i : i; }
const hearSlice = () => (orig() ? (hear(cur[0], 60 + (inside().length ? sliceAt(cx) : 0)), say(inside().length ? `Slice ${sliceAt(cx) + 1} of ${inside().length + 1}, note ${noteName(60 + sliceAt(cx))}` : orig().name)) : say("There is no sample to hear."));
function mark() { const s = orig(); if (!s) return say("There is no sample to slice."); const near1 = (vw[1] - vw[0]) / CW, m = cutOf().marks, old = m.find((x) => Math.abs(x - cx) <= near1), [a, b] = reg(); if (old === undefined && (cx <= a || cx >= b)) return say("A slice begins between START and END."); if (old === undefined && m.length >= SLICES - 1) return say(`${SLICES} slices at most.`); setCut(old === undefined ? "slice added" : "slice removed", { marks: old === undefined ? sorted([...m, cx]) : m.filter((x) => x !== old) }); say(`${inside().length + 1} slices.`); }
function toSteps() {
  const d = dish(T()), k = cur[0]; if (!d?.marks.length) return say("There are no slices yet. Turn HITS or SLICES first."); const { steps, length } = slicesToSteps(d.marks, d.data.length, d.rate, P.bpm), line = Array(MAX_STEPS).fill(null); for (const [s, i, m] of steps) line[s] = { v: 0.85, n: [60 + i], ...(m ? { m } : {}) };
  edits(`${T().name} slices to steps`, [...line.map((c, s) => [sp1(k, s), c]), [["pats", pat, "len", k], length]]); say(`${steps.length} slices on ${length} steps of pattern ${pat + 1}.${steps.length <= d.marks.length ? " Slices that share a step were left out." : ""} Now move them around.`);
}
function zoom(by, at = cx) { const n = orig()?.data.length; if (!n) return; const w = clamp((vw[1] - vw[0]) * by, Math.min(n, CW), n), r = (at - vw[0]) / (vw[1] - vw[0]), a = clamp(at - r * w, 0, n - w); vw = [a, a + w]; dirty = true; }
function moveCursor(d) { const n = span(); cx = Math.round(clamp(cx + d, 0, n - 1)); const w = vw[1] - vw[0]; if (cx < vw[0]) vw = [cx, cx + w]; else if (cx >= vw[1]) vw = [cx + 1 - w, cx + 1]; say(`${ss(cx, orig().rate)}${inside().length ? `, slice ${sliceAt(cx) + 1}` : ""}`); dirty = true; }
const waves = new Map(); function waveOf(data, a, b, cols) { const c = waves.get(cols); if (c && c.data === data && c.a === a && c.b === b) return c.o; const o = outline(data, a, b, cols); waves.set(cols, { data, a, b, o }); return o; }
/** `h` rows of a wave, half up and half down. look(column) -> [class, character that stands in its place] */
function waveRows(o, h, cols, look) { let top = 0.05; for (const v of o) top = Math.max(top, v); const L = []; for (let y = h / 2 - 1; y >= -h / 2; y--) { let r = ""; for (let c = 0; c < cols; c++) { const [cl, ch] = look(c); if (ch) { r += sp(cl, ch); continue; } const up = y >= 0, v = (o[c * 2 + (up ? 0 : 1)] / top) * (h / 2) * 8, n = Math.round(v - (up ? y : -y - 1) * 8); r += n > 0 ? fill(cl, n, !up) : up && y === 0 ? sp("q", "▁") : " "; } L.push(r); } return L; }
function drawCut() {
  if (listing) return drawFolder(); const t = T(), s = orig(), f = "f" + t.fam, L = [], head = sp("hi", `${two(cur[0] + 1)} ${pad(t.name, 9)}`);
  if (rec) { const n = rec.n / audio.ctx.sampleRate, m = Math.round(clamp(Math.sqrt(rec.peak)) * 60); rec.peak *= 0.8; L.push(head + sp("f1", ` RECORDING ${n.toFixed(1)} s`), "", sp("f1", "█".repeat(m)) + sp("q", "·".repeat(60 - m)), "", sp("e", "R stops and puts it on this track. 60 seconds at most.")); return rows("l-cut", [...L, ...Array(28).fill("")]); }
  const buttons = CGO.map(([k, l]) => sp("e", "[ ") + sp("ac", k) + " " + sp("hi", l) + sp("e", " ]")).join("  "), help = ["Up, Down Row   Left, Right Turn or move the cursor   Shift Faster   Delete Default   + - Zoom   [ ] Start, end at the cursor   PgUp PgDn Track", "Click Hear a slice   Drag Move an edge or a mark   Two clicks Mark   Space Play   U Undo   Esc Back"].map((x) => sp("e", pad(x, CW)));
  if (!s) return rows("l-cut", [head + sp("e", " no sample"), "", sp("e", "Drop a sound here, press W to load one, R to record one, or O to open a folder and sort it by sound."), ...Array(23).fill(""), buttons, "", ...help]);
  if (seenOf !== s) { seenOf = s; vw = [0, s.data.length]; cx = 0; }
  const d = dish(t), [a, b] = reg(), per = (vw[1] - vw[0]) / CW, col = (x) => Math.floor((x - vw[0]) / per), m = inside(), mc = new Set(m.map(col)), cc = col(cx), foc = cr === -1;
  L.push(head + " " + sp("ac", pad(s.name, 40)) + sp("e", pad(`the original, ${ss(s.data.length, s.rate)}${per * CW < s.data.length - 1 ? `, seen from ${ss(vw[0], s.rate)} to ${ss(vw[1], s.rate)}` : ""}`, 80)));
  L.push(...waveRows(waveOf(s.data, vw[0], vw[1], CW), 10, CW, (c) => (c === cc ? [foc ? "cur" : "hi", foc ? " " : "│"] : mc.has(c) ? ["ac", "│"] : [c < col(a) || c > col(b - 1) ? "q" : f])));
  const rule = Array(CW).fill(" "), put1 = (x, w) => [...w].forEach((ch, i) => x + i >= 0 && x + i < CW && (rule[x + i] = ch)); m.forEach((x, i) => put1(col(x), String((cutOf().rev ? m.length - i - 1 : i + 1) + 1))); put1(col(a), "├"); put1(Math.min(CW - 1, col(b - 1)), "┤"); if (rule[cc] !== undefined) rule[cc] = "▲"; L.push(sp("ac", rule.join("")), sp("e", "─".repeat(CW)));
  const left = CROWS.map((F, i) => { const lab = sp(cr === i ? "sel" : "", pad(F.l, CL - 1)) + " "; if (!F.bar) return lab + sp("hi", pad(F.v(), 44)); const n = Math.round(clamp(F.bar()) * CB); return lab + sp(f, "█".repeat(n)) + sp("q", "·".repeat(CB - n)) + pad(F.v().padStart(12), 28); }), right = [];
  if (!d) right.push(sp("ac", "WHAT PLAYS") + sp("e", "   working...")); else {
    const all = P.tracks.reduce((n, x) => n + (dish(x)?.data.length ?? 0), 0) / 262144, dm = new Set(d.marks.map((x) => Math.floor((x / d.data.length) * RW))), steps = (d.data.length / d.rate) * (P.bpm / 15), want = cutOf().fit && Math.abs(steps - cutOf().fit) > 0.02;
    right.push(sp("ac", "WHAT PLAYS") + sp("e", `   ${ss(d.data.length, d.rate)}, ${steps.toFixed(steps % 1 < 0.01 || steps % 1 > 0.99 ? 0 : 1)} steps${d.marks.length ? `, ${d.marks.length + 1} slices on the notes from C4 up` : ""}`), ...waveRows(waveOf(d.data, 0, d.data.length, RW), 8, RW, (c) => (dm.has(c) ? ["ac", "│"] : [f])), "", sp("e", want ? "It cannot be stretched that far: 4 times longer or shorter at most." : t.engine === "grain" ? "The granular engine takes its grains from this." : ""), sp("e", `All samples take ${all.toFixed(all < 10 ? 1 : 0)} of 128 MB`));
  }
  left.forEach((l, i) => L.push(l + "  " + (right[i] ?? ""))); rows("l-cut", [...L, "", buttons, "", ...help]);
}
/** What is under the pointer on the wave, for dragging: an edge, a mark, or nothing. */
function grab(x) { const per = (vw[1] - vw[0]) / CW, at = vw[0] + x * per, [a, b] = reg(), m = inside().find((v) => Math.abs(v - at) < per * 1.2); return m !== undefined ? { mark: m } : Math.abs(a - at) < per * 1.5 ? { edge: "start" } : Math.abs(b - at) < per * 1.5 ? { edge: "end" } : null; }
const newSample = async (s) => { const id = crypto.randomUUID(); samples.set(id, s); if (canSave) await saveSample(id, s).catch((e) => { console.warn(e); say("The sample plays, but this browser has no room to keep it."); }); return id; };
const wear = (k, id) => [...(usesSample(P.tracks[k]) ? [] : swap(k, engines.find((x) => x.id === "sampler"))), [["tracks", k, "sample"], id], [["tracks", k, "cut"], null]];
async function record(to = null) {
  if (rec) { const r = rec; rec = null; r.stream.getTracks().forEach((x) => x.stop()); r.src.disconnect(); r.node.port.onmessage = null; dirty = true; let top = 0; const longest = r.to ? LANE_SECONDS : MAX_SECONDS, data = new Float32Array(Math.min(r.n, longest * audio.ctx.sampleRate)); let at = 0; for (const c of r.parts) { data.set(c.subarray(0, data.length - at), at); at += c.length; if (at >= data.length) break; } for (const v of data) top = Math.max(top, Math.abs(v)); if (top < 1e-4) return say("The microphone gave only silence."); const n = [...samples.values()].filter((x) => /^Recording/.test(x.name)).length + 1, k = r.k, id = await newSample({ name: "Recording " + n, rate: audio.ctx.sampleRate, data });
    if (r.to) { const lag = audio.ctx.outputLatency || audio.ctx.baseLatency || 0, from = clamp((audio.songAt ?? r.from) + lag + (r.src.mediaStream.getAudioTracks()[0]?.getSettings().latency ?? 0) - r.from, 0, data.length / audio.ctx.sampleRate - 0.01); if (audio.playing) await toggle(); arr.add(id, r.to.lane, r.to.step, from); return say(`Recording ${n} is on ${P.lanes[r.to.lane].name}, in time with the song. Alt with the arrows moves it if it is not.`); } edit(`${P.tracks[k].name} records`, wear(k, id)); return say(`Recording ${n} is on ${P.tracks[k].name}. Cut it with START and END.`); }
  if (asking) return say("The browser is still asking about the microphone."); asking = true; try {
    if (!navigator.mediaDevices?.getUserMedia) return say("This browser gives no microphone here."); if (!(await sound())) return; say("Allow the microphone to record. It stays in this browser.");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }), src = audio.ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(audio.ctx, "recorder", { numberOfOutputs: 0 });
    if (!cutting && !(to && arr.on)) { stream.getTracks().forEach((x) => x.stop()); return; } rec = { stream, src, node, parts: [], n: 0, peak: 0, k: cur[0], to, from: 0 }; node.port.onmessage = ({ data }) => { if (!rec) return; if (data.from !== undefined) { rec.from = data.from; return; } rec.parts.push(data); rec.n += data.length; for (const v of data) rec.peak = Math.max(rec.peak, Math.abs(v)); dirty = true; if (rec.n >= (rec.to ? LANE_SECONDS : MAX_SECONDS) * audio.ctx.sampleRate) record(); }; src.connect(node); if (to) await playSong(to.part); say("Recording. R stops.");
  } catch (e) { console.warn(e); say("The microphone was not allowed, or there is none."); } finally { asking = false; }
}
// ---------- the song room and the export room ----------
let outing = false; const seen = { get P() { return P; }, fx, engines, samples, audio, edit, say, sp, fill, pad, two, clamp, rows, db, show: fxShow, fromBar, toBar, room, undo, quiet, go, draw: () => (dirty = true), pat: () => pat, cur: () => cur[0], now: () => (audio.playing ? now : null), gesture: () => gesture, playing: () => audio.playing, recording: () => !!rec };
const arr = arrange({ ...seen, P, anySolo: () => P.tracks.some((t) => t.solo) || P.lanes.some((t) => t.solo), play: (i) => (audio.playing ? toggle() : playSong(i)), out: () => openOut(true), pattern: (i) => { room(null); pattern(i); }, load: () => $("file").click(), record: (to) => record(to), stopRecord: () => record() });
const exporter = exporting({ ...seen, P, pickProject: () => $("project").click(), job: () => ({ engines, mod, fx, wasm: bytes, sources: new Map([...new Set(clipsOf(P.song).map((c) => c.id))].filter((id) => samples.has(id)).map((id) => [id, samples.get(id)])) }), everyDish });
const live = playLive({ ...seen, P, level: (k) => level[k], toggle, sound, pattern, setPat: (p) => { pat = p; hitDirty = dirty = true; } });
/** A knob moved by a controller: an edit like any other, and part of a performance. */
function moveKnob(k, v) { const q = knobOf(k, P.tracks, engines, fx); if (!q?.p || !q.path) return; const plain1 = q.kind === 2 || q.kind === 3, old = q.path.reduce((o, w) => o[w], P), to = plain1 ? v : fromBar(q.p, v), n = knobTitle(k, P, engines, fx); edit(n, [[q.path, to]], "cc" + k); live.wrote(k, v, plain1 ? old : clamp(toBar(q.p, old))); say(`${n}: ${q.kind === 2 ? db(v).toFixed(1) + " dB" : q.kind === 3 ? Math.round((v - 0.5) * 100) : fxShow(q.p, to)}`); dirty = true; }
const mio = wires({ ...seen, P, live, toggle, pattern, moveKnob, noteName, noteOn, noteOff, armed: () => armed, arm, restart: async () => { await toggle(); await toggle(); }, showTempo: (b) => b && ($("bpm").value = b.toFixed(1)), ownTempo: () => { audio.send(["tempo", P.bpm]); $("bpm").value = P.bpm; } });
audio.onmoves = (m) => live.took(m); audio.onnotes = (m) => mio.play(m); audio.ontick = () => { mio.tick(); settle(); };
function halted(end) { live.stopped(end); mio.stopped(); settle(true); }
function openLive(on = !live.on) { if (on) { room("live"); live.open(); } else { room(null); if (live.count()) say(`${live.count()} tracks still rest. Q goes back to Live, where M lets them play.`); else tellStep(); } }
function openMidi(on = !mio.on) { if (on) { room("midi"); mio.open(); } else { room(null); tellStep(); } }

// ---------- notes played by hand, on a keyboard or on the computer's keys ----------
let typing = false, armed = false, octave = 3, force = 0.8, take = 0, chord = 0; const downs = new Map(), waiting = [], codes = new Map(), PIANO = ["KeyA", "KeyW", "KeyS", "KeyE", "KeyD", "KeyF", "KeyT", "KeyG", "KeyY", "KeyH", "KeyU", "KeyJ", "KeyK", "KeyO", "KeyL", "KeyP", "Semicolon"];
function arm(on) { armed = on; take++; say(on ? (audio.playing ? "Recording the notes you play into this pattern." : "Recording notes. Stopped, each one is written at the cursor. While it plays, where you play it.") : "Notes are no longer recorded."); bar(); dirty = true; }
async function noteOn(k, note, vel, ms = performance.now(), exact = false) {
  if (note < 0 || note > 127) return; const id = k * 128 + note, d = { gone: false }; downs.set(id, d); if (!audio.node && !(await sound())) return; if (d.gone) return; audio.send(["note_on", k, vel, note]); if (!armed) return;
  if (audio.playing) { const w = audio.spot(ms); if (w && audio.tele?.row < 0) Object.assign(d, { k, note, vel, exact, from: w.step, pat: w.pat, place: audio.place(ms), ms }); return; }
  const len = Q().len[k], s = cur[1] % len; if (!chord) take++; edit(`${P.tracks[k].name} ${noteName(note)}`, [...(P.pats[pat] ? [] : [[["pats", pat], emptyPattern()]]), ...noteCells(chord ? row(k) : row(k).with(s, null), len, { from: s, to: s, note, vel, mono: !engOf(P.tracks[k]).poly }).map(([i, c]) => [["pats", pat, "steps", k, i], c])], "take" + take); chord++; d.entry = true; if (cur[0] !== k) go(k, s); hitDirty = dirty = true;
}
function noteOff(k, note, ms = performance.now()) {
  const id = k * 128 + note, d = downs.get(id); downs.delete(id); audio.send(["note_off", k, note]); if (!d) return; d.gone = true; if (d.entry) { if (--chord <= 0) { chord = 0; go(cur[0], (cur[1] + 1) % Q().len[cur[0]]); } return; }
  if (d.from !== undefined) { d.to = d.from + Math.max(0, ms - d.ms) / 1000 / audio.step; const s = Math.round(d.from), long = Math.max(1, Math.round(d.to - d.from)); d.ready = d.place + s - d.from + long - 0.4; waiting.push(d); }
}
/** A recorded note is written once its steps have gone by, so it is not heard twice. */
function settle(all) { if (!waiting.length) return; const p = audio.place(performance.now()); for (let i = 0; i < waiting.length; ) { const d = waiting[i]; if (!all && p !== null && p < d.ready) { i++; continue; } waiting.splice(i, 1); const q = P.pats[d.pat]; edit(`${P.tracks[d.k].name} ${noteName(d.note)} played`, [...(q ? [] : [[["pats", d.pat], emptyPattern()]]), ...noteCells(q?.steps[d.k] ?? [], q?.len[d.k] ?? 32, { ...d, mono: !engOf(P.tracks[d.k]).poly }).map(([s, c]) => [["pats", d.pat, "steps", d.k, s], c])], "take" + take); hitDirty = dirty = true; } }
const lift = () => { for (const [k, n] of codes.values()) noteOff(k, n); codes.clear(); };
function setTyping(on) { typing = on; lift(); if (!on && armed) arm(false); say(on ? `The keys play ${T().name}. Escape gives them back.` : "The keys are commands again."); bar(); dirty = true; }
/** True when the key was a note, or something the piano needs. */
function typed1(e, key) {
  const n = PIANO.indexOf(e.code); if (n >= 0) { if (!e.repeat && !codes.has(e.code)) { const note = 12 * (octave + 1) + n; codes.set(e.code, [cur[0], note]); noteOn(cur[0], note, force, e.timeStamp || undefined, mio.cfg().exact); if (!armed) say(`${T().name}: ${noteName(note)}`); } return true; }
  if (key === "z" || key === "x") { octave = Math.min(8, Math.max(0, octave + (key === "x" ? 1 : -1))); say(`Octave ${octave}`); } else if (key === "c" || key === "v") { force = Math.min(1, Math.max(0.1, Math.round((force + (key === "v" ? 0.1 : -0.1)) * 10) / 10)); say(`Velocity ${Math.round(force * 100)} %`); } else if (key === "enter") { if (!e.repeat) arm(!armed); } else if (key === "escape" || key === "n") setTyping(false); else return /^[a-z]$/.test(key); bar(); return true;
}
const bar = () => { $("keys").textContent = pad(typing ? ` THE KEYS PLAY ${T().name}   A to ; White keys   W to P Black keys   Z X Octave ${octave}   C V Velocity ${Math.round(force * 100)}   Enter ${armed ? "STOP RECORDING" : "Record"}   Space Play   Esc Commands` : " F1 Help  Space Play  Enter Step  L Lock  P Roll  B Sounds  V LFO  X Mixer  G Generate  C Sample  A Song  O Export  Q Live  N Notes  I MIDI" + (armed ? "  * REC" : ""), 160); };
function openSong(on = !arr.on) { if (on) { room("song"); arr.open(); } else { if (rec) record(); room(null); tellStep(); } }
function openOut(on = !outing) { if (on) { room("out"); say("Choose what to write. Escape goes back."); } else { room(null); tellStep(); } }
/** What every track plays, once every edited sample has been cooked. */
async function everyDish() { for (let i = 0; i < 600; i++) { if (!P.tracks.some((t) => usesSample(t) && samples.has(t.sample) && !dish(t))) return P.tracks.map(dish); cook(); await new Promise((r) => setTimeout(r, 50)); } throw new Error("a sample edit does not finish"); }
async function laneFile(file, l, step) { if (!file || busy) return; busy = true; try { if (!(await sound())) return; const { cut, ...s } = await decode(file, true), id = await newSample(s); arr.add(id, l, step); say(`${s.name} is on ${P.lanes[l].name}.${cut ? ` Only the first ${LANE_SECONDS / 60} minutes are used.` : " Alt with the arrows moves it."}`); } catch (e) { console.warn(e); say(`${file.name} is not a sound this browser can read.`); } finally { busy = false; } }
async function openProject(file) {
  if (!file) return; try { const { project, samples: got } = openFile(new Uint8Array(await file.arrayBuffer())), p = load(project, engines, fx); for (const [id, s] of got) if (!samples.has(id)) { samples.set(id, s); if (canSave) await saveSample(id, s).catch((e) => { console.warn(e); say("The project opens, but this browser has no room to keep its sounds."); }); }
    if (audio.playing) await toggle(); whole(`open ${file.name}`, p); pattern(0); hitDirty = dirty = true; say(`${file.name} is open. U returns to what was here before.`); } catch (e) { console.warn(e); say(`${file.name} could not be opened: ${e.message}.`); }
}
// ---------- a folder, sorted by sound ----------
let files = [], fp = [0, 0], turns = 0, scan = 0, still1 = null; const FC = 19, FR = 25, inKind = (c) => files.filter((x) => x.kind === c);
async function decode(file, lane = false) { const b = await audio.ctx.decodeAudioData(await file.arrayBuffer()); if (lane) { const n = Math.min(b.length, LANE_SECONDS * b.sampleRate); if (n < 2) throw new Error("empty"); const side = (c) => b.getChannelData(c).slice(0, n); return { name: file.name.replace(/\.[^.]+$/, ""), rate: b.sampleRate, data: side(0), ...(b.numberOfChannels > 1 ? { right: side(1) } : {}), cut: b.length > n }; } const n = Math.min(b.length, MAX_SECONDS * b.sampleRate), data = new Float32Array(n); if (n < 2) throw new Error("empty"); for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) data[i] += d[i] / b.numberOfChannels; } return { name: file.name.replace(/\.[^.]+$/, ""), rate: b.sampleRate, data, cut: b.length > n }; }
async function openFolder(list) {
  const all = [...list].filter((f) => /\.(wav|aiff?|mp3|ogg|flac|m4a)$/i.test(f.name) && f.size < 60e6).slice(0, 1000), id = ++scan; if (!all.length) return say("There are no sounds in this folder."); if (!(await sound())) return; files = []; fp = [0, 0]; turns = 0; if (!cutting) openCut(true); listing = true; let bad = 0;
  for (const [i, file] of all.entries()) { if (scan !== id || !listing) return; try { const s = await decode(file); files.push({ file, name: s.name, kind: kindOf(features(s.data, s.rate)), len: s.data.length / s.rate }); } catch { bad++; } if (i % 8 === 7 || i === all.length - 1) { say(`Listening to ${i + 1} of ${all.length}.`); dirty = true; await new Promise((r) => setTimeout(r)); } }
  if (!inKind(fp[0]).length) fp = [Math.max(0, KINDS.findIndex((_, c) => inKind(c).length)), 0]; say(`${files.length} sounds, sorted by how they sound.${bad ? ` ${bad} could not be read.` : ""} K builds a kit.`); dirty = true;
}
function drawFolder() {
  const L = [sp("hi", pad(`${files.length} sounds`, 14)) + sp("e", pad(`Enter puts one on ${T().name}. K puts a kit on the drum tracks.`, 90)), "", KINDS.map((k, c) => sp("ac", pad(k, 10)) + sp("e", pad(String(inKind(c).length), FC - 10))).join("")], cols = KINDS.map((_, c) => inKind(c)), from = cols.map((l, c) => (c === fp[0] ? clamp(fp[1] - FR + 3, 0, Math.max(0, l.length - FR)) : 0));
  for (let y = 0; y < FR; y++) L.push(cols.map((l, c) => { const x = l[from[c] + y]; return x ? sp(c === fp[0] && from[c] + y === fp[1] ? "sel" : "", esc(pad(x.name, FC - 2))) + "  " : " ".repeat(FC); }).join(""));
  L.push("", sp("e", pad("Arrows Move and hear   Enter Use this one   K Build a kit, again for another   PgUp PgDn Track   Space Play   U Undo   Esc Back to the editor", CW))); rows("l-cut", L);
}
async function hearFile() { const x = inKind(fp[0])[fp[1]]; dirty = true; if (!x) return; say(`${x.name}: ${KINDS[x.kind].toLowerCase()}, ${x.len.toFixed(2)} s`); try { const s = await decode(x.file); if (inKind(fp[0])[fp[1]] !== x) return; still1?.stop(); const b = audio.ctx.createBuffer(1, s.data.length, s.rate); b.copyToChannel(s.data, 0); still1 = audio.ctx.createBufferSource(); still1.buffer = b; const g = audio.ctx.createGain(); g.gain.value = 0.6; still1.connect(g).connect(audio.ctx.destination); still1.start(); } catch (e) { console.warn(e); } }
async function useFile() { const x = inKind(fp[0])[fp[1]], k = cur[0]; if (!x) return; listing = false; await wav(x.file, k); }
async function buildKit() {
  const ks = P.tracks.map((t, k) => k).filter((k) => P.tracks[k].fam === 0 && !P.tracks[k].keep), picks = pickKit(files.map((f) => f.kind), ks.map((k) => partOf(P.tracks[k], k)), turns++), ch = [], got = []; if (picks.every((i) => i < 0)) return say("No drum sounds here for the drum tracks.");
  for (const [j, i] of picks.entries()) if (i >= 0) { const s = await decode(files[i].file), id = await newSample({ name: s.name, rate: s.rate, data: s.data }); ch.push(...wear(ks[j], id)); got.push(P.tracks[ks[j]].name); } edit("a kit from the folder", ch); say(`A kit on ${got.join(", ")}. K again for another, U for the old one.`); dirty = true;
}

// ---------- the sounds ----------
// Seven columns: the drums take two. Moving tries a sound on the track at once; it is all one undo step.
const COLS = CATEGORIES.flatMap((c) => { const l = SOUNDS.filter((p) => p.cat === c); return c === "DRUMS" ? [l.slice(0, 20), l.slice(20)] : [l]; }), BW = 22; let browsing = false, pick = [0, 0], tried = null;
function browse(on, keep = true) {
  if (on) { const i = COLS.findIndex((c) => c.some((p) => p.name === T().pre)); if (i >= 0) pick = [i, COLS[i].findIndex((p) => p.name === T().pre)]; else pick = [[0, 2, 3, 5][T().fam], 0]; tried = null; room("sounds"); return say(`Sounds for ${T().name}. Arrows try them, Enter keeps one.`); }
  if (!keep && tried) H.undo(); const name = T().pre; room(null); say(keep && tried ? `${T().name} plays ${name}.` : `${T().name} is as it was.`); tried = null;
}
function tryOn(x) {
  tried ??= "sound" + ++gesture; const k = cur[0], t = T(), e = engines.find((q) => q.id === x.engine), ch = swap(k, e).filter(([p]) => t.engine !== x.engine || p[0] !== "pats").filter(([p]) => !["p", "m", "trim", "pre"].includes(p[2]) || p[0] === "pats");
  edit(`${t.name} sounds like ${x.name}`, [[tp("p"), { ...x.p }], ...ch, [tp("m"), structuredClone(x.m)], [tp("trim"), x.trim], [tp("pre"), x.name], ...(x.sample ? [[tp("sample"), x.sample], [tp("cut"), null]] : [])], tried);
  if (!audio.playing) hear(k, row(k).some(Boolean) ? noteOf(k) : x.note); say(`${x.name}: ${e.label}`);
}
const movePick = (dx, dy) => { const c = (pick[0] + dx + COLS.length) % COLS.length, n = COLS[c].length; pick = [c, dx ? Math.min(pick[1], n - 1) : (pick[1] + dy + n) % n]; tryOn(COLS[pick[0]][pick[1]]); };
function drawBrowse() {
  const heads = COLS.map((c, i) => (i && COLS[i - 1][0].cat === c[0].cat ? "" : c[0].cat)), out = [sp("ac", heads.map((h) => pad(h, BW)).join(""))], x = COLS[pick[0]][pick[1]], t = T();
  for (let y = 0; y < 24; y++) out.push(COLS.map((c, i) => { const p = c[y]; return p ? sp(i === pick[0] && y === pick[1] ? "sel" : p.name === t.pre ? "ac" : p.engine === t.engine ? "hi" : "", pad(" " + p.name, 17)) + " ".repeat(BW - 17) : " ".repeat(BW); }).join(""));
  const e = engOf(t), to = (id) => (["pitch", "volume"].includes(id) ? id : e.params.find((q) => q.id === id).label.toLowerCase());
  out.push("", sp("e", "─".repeat(154)), sp("hi", pad(`${two(cur[0] + 1)} ${t.name}`, 14)) + pad(`${e.label}${t.pre ? "   " + t.pre + (changedSound(t) ? "*" : "") : "   no preset"}`, 60), "");
  for (let i = 0; i < 8; i += 4) out.push(pad(e.params.slice(i, i + 4).map((q) => pad(`${q.label.toLowerCase()} ${show(q, t.p[q.id])}`, 30)).join(""), 154));
  const moves = [...t.m.lfo.map((l) => l.to !== "off" && `${mod.shapes[l.shape]} LFO at ${mod.rates[l.rate].label} moves the ${to(l.to)}`), ...t.m.env.map((v) => v.to !== "off" && `an envelope of ${show(mod.decay, v.d)} moves the ${to(v.to)}`)].filter(Boolean).join(", ");
  out.push(pad(moves, 154), "", sp("e", pad("Arrows Try   Enter Keep   Esc Go back   H Hear   Space Play   Bright names use the same engine as now", 154))); rows("l-brow", out);
}
function rollNote(s = cur[1], p = pitch) {                      // -> true when a note was written
  const k = cur[0], c = row(k)[s]; if (s >= Q().len[k]) { say(`${T().name} ends at step ${Q().len[k]}.`); return false; }
  const has = c?.n.includes(p); if (c && !has && c.n.length >= NOTES) { say(`A step holds ${NOTES} notes at most.`); return false; }
  const n = has ? c.n.filter((x) => x !== p) : [...(c?.n ?? []), p].sort((a, b) => a - b); edits(`${T().name} ${noteName(p)} ${has ? "erased" : "written"}`, [[sp1(k, s), n.length ? { ...(c ?? { v: 0.85 }), n } : null]], "roll" + gesture); if (!has && !audio.playing) hear(k, p); tellStep(); return !has;
}
async function wav(file, k) {
  if (!file) return; say(`Reading ${file.name}.`);
  try {
    if (!(await sound())) return; const { cut, ...s } = await decode(file), id = await newSample(s), t = P.tracks[k]; go(k); edit(`${t.name} loads ${s.name}`, wear(k, id));
    say(`${t.name} plays ${s.name}.` + (cut ? ` Only the first ${MAX_SECONDS} s are used.` : " C cuts and edits it.")); if (!audio.playing) hear(k, noteOf(k));
  } catch (e) { console.warn(e); say(`${file.name} is not a sound this browser can read.`); }
}
function theme(i) { const [id, n] = THEMES[i]; document.body.dataset.cfTheme = id; CF().set($("b-theme"), "Theme: " + n); theme.i = i; try { localStorage.setItem("breaker.theme", id); } catch {} }

// ---------- hands ----------
document.addEventListener("keydown", (e) => {
  if (e.key === "F1") { e.preventDefault(); return $("help").hidden ? CF().open($("help")) : CF().close($("help")); }
  if (e.key === "F2") { e.preventDefault(); return theme((theme.i + 1) % THEMES.length); }
  if (e.key === "F3") { e.preventDefault(); if (!e.repeat) tour.start(); return; }
  if (!$("help").hidden) { if (e.key === "Escape") { e.preventDefault(); CF().close($("help")); } return; }
  const t = e.target, key = e.key.toLowerCase(), field = t.matches("input");
  if (field) { if (key === "enter") t.blur(); return; }
  if ((e.metaKey || e.ctrlKey) && (key === "z" || key === "y")) { e.preventDefault(); return key === "y" || e.shiftKey ? redo() : undo(); }
  if (typing && !e.metaKey && !e.ctrlKey && !e.altKey && typed1(e, key)) return e.preventDefault();
  const cmd = e.metaKey || e.ctrlKey; if ((!cmd && t.matches("button") && (key === "enter" || key === " "))) return;
  const ar = { arrowup: [0, 1], arrowdown: [0, -1], arrowleft: [-1, 0], arrowright: [1, 0] }[key], [k, s] = cur, end = Math.max(...Q().len);
  if (cmd && (browsing || mixing || writing || cutting || arr.on || outing || live.on || mio.on)) return;
  if (live.on || mio.on) { if (e.altKey) return; if ((live.on ? live : mio).key(e, key, ar)) return e.preventDefault(); if (key === "escape") live.on ? openLive(false) : openMidi(false); else return; return e.preventDefault(); }
  if (arr.on) { if (rec && !["r", " ", "escape"].includes(key)) return e.preventDefault(); if (rec && key === " ") { record(); return e.preventDefault(); } if (e.altKey && !ar) return; if (arr.key(e, key, ar)) return e.preventDefault(); if (key === "escape" || key === "a") { openSong(false); e.preventDefault(); } return; }
  if (outing) { if (e.altKey) return; if (exporter.key(e, key, ar)) return e.preventDefault(); if (key === "escape" || key === "o") openOut(false); else if (key === " ") toggle(); else if (key === "u") undo(); else if (key === "a") openSong(true); else return; return e.preventDefault(); }
  if (cmd) {
    if (key === "c") copy(); else if (key === "x") { copy(); wipe("cut"); } else if (key === "v") paste(); else if (key === "a") { anchor = [k, 0]; cur = [k, Q().len[k] - 1]; say(`${T().name}: all ${Q().len[k]} steps selected.`); dirty = true; } else return; return e.preventDefault();
  }
  if (e.altKey && !ar) return;
  if (browsing) {
    if (ar) movePick(ar[0], -ar[1]); else if (e.repeat) return; else if (key === "escape") browse(false, false); else if (key === "enter" || key === "b") browse(false); else if (key === "h") hear(k, noteOf(k)); else if (key === " ") toggle(); else return;
    return e.preventDefault();
  }
  if (mixing) {
    if (ar && e.altKey) nudge(ar[1] || ar[0], !!ar[0], `desk${desk}`); else if (ar) deskGo(desk[0] + ar[0], desk[1] - ar[1]); else if (e.repeat) return; else if (key === "escape" || key === "x") openDesk(false);
    else if (key === "delete" || key === "backspace") rest(); else if (key === "enter") { const q = knob(); if (q.flip) flip(desk[0], q.flip); } else if (key === "m" || key === "s") { if (desk[0] < TRACKS) flip(desk[0], key === "m" ? "mute" : "solo"); }
    else if (key === "h") hear(k, noteOf(k)); else if (key === " ") toggle(); else if (key === "u") undo(); else if (key === "r") redo(); else if (key === "[" || key === "]") pattern(pat + (key === "]" ? 1 : -1)); else if (key === "f") audio.send(["fill", 1]); else return;
    return e.preventDefault();
  }
  if (writing) {
    if (ar && !e.altKey) genGo(ar[0], -ar[1]); else if (e.repeat) return; else if (/^\d$/.test(key)) { typed = String(+(typed + key)).slice(-4); if (typed === "0") typed = ""; dirty = true; say(`Seed ${typed || "none"}. Enter writes it.`); }
    else if (key === "backspace" && typed) { typed = typed.slice(0, -1); dirty = true; } else if (key === "escape") { if (typed) { typed = ""; dirty = true; } else openGen(false); }
    else if (key === "enter") { if (typed) compose(+typed); else if (gat[0] === 0) compose(); else if (gat[0] === 1) keep(cur[0]); else playSong(gat[1]); }
    else if (key === "g") compose(); else if (key === "t") stir(); else if (key === "a") other(); else if (key === "w") song(); else if (key === "p") playSong(); else if (key === "k") keep(cur[0]); else if (key === "-" || key === "+" || key === "=") setAmount(key === "-" ? -1 : 1);
    else if (key === "m" || key === "s") flip(cur[0], key === "m" ? "mute" : "solo"); else if (key === " ") toggle(); else if (key === "u") undo(); else if (key === "r") redo(); else if (key === "[" || key === "]") pattern(pat + (key === "]" ? 1 : -1)); else if (key === "h") hear(k, noteOf(k)); else if (key === "f") audio.send(["fill", 1]); else return;
    return e.preventDefault();
  }
  if (cutting) {
    const s = orig(), page = key === "pageup" ? 1 : key === "pagedown" ? -1 : 0; if (rec && key !== "r" && key !== "escape" && key !== " ") return e.preventDefault();
    if (listing) { if (ar) { const n = inKind((fp[0] + ar[0] + 8) % 8).length; fp = ar[0] ? [(fp[0] + ar[0] + 8) % 8, Math.max(0, Math.min(fp[1], n - 1))] : [fp[0], n ? (fp[1] - ar[1] + n) % n : 0]; hearFile(); } else if (e.repeat) return; else if (key === "escape") { listing = false; dirty = true; } else if (key === "enter") useFile(); else if (key === "h") hearFile(); else if (key === "k") buildKit(); else if (key === " ") toggle(); else if (key === "u") undo(); else if (page) { go((k + page + TRACKS) % TRACKS); say(T().name); } else return; return e.preventDefault(); }
    if (ar && !e.altKey) { if (!s) return e.preventDefault(); if (ar[1]) { cr = ((cr + 1 - ar[1] + CROWS.length + 1) % (CROWS.length + 1)) - 1; cr < 0 ? moveCursor(0) : sayCut(); } else if (cr < 0) moveCursor(ar[0] * Math.max(1, ((vw[1] - vw[0]) / CW) * (e.shiftKey ? 10 : 1))); else { CROWS[cr].go(ar[0], e.shiftKey, `cut${k}.${cr}`); sayCut(); } }
    else if (page) { go((k + page + TRACKS) % TRACKS); say(`${T().name}: ${orig()?.name ?? "no sample"}`); } else if (key === "+" || key === "=") zoom(0.5); else if (key === "-") zoom(2); else if (e.repeat) return;
    else if (key === "escape" || key === "c") openCut(false); else if (key === "r") record(); else if (key === "w") $("file").click(); else if (key === "o") $("folder").click(); else if (key === " ") toggle(); else if (key === "u") undo(); else if (key === "m" || key === "s") flip(k, key === "m" ? "mute" : "solo");
    else if (!s) return; else if (key === "enter" || key === "h") { if (CROWS[cr]?.flip) { CROWS[cr].flip(); sayCut(); } else hearSlice(); } else if (key === "i") mark(); else if (key === "n") toSteps(); else if (key === "[" || key === "]") place(key === "[" ? "start" : "end", cx); else if (key === "delete" || key === "backspace") { if (cr >= 0) { (CROWS[cr].def ?? (() => CROWS[cr].go(-1)))(); sayCut(); } } else return;
    return e.preventDefault();
  }
  if (rolling && key === "escape") roll(false);
  else if (rolling && ar && !e.altKey) { if (ar[1]) { pitch = clamp(pitch + ar[1] * (e.shiftKey ? 12 : 1), 0, 127); if (pitch < low) low = pitch; if (pitch >= low + RP) low = pitch - RP + 1; } else cur = [k, (s + ar[0] + Q().len[k]) % Q().len[k]]; tellStep(); say(`${noteName(pitch)}, step ${cur[1] + 1}${at()?.n.includes(pitch) ? ": note" : ""}`); }
  else if (rolling && key === "enter" && !e.repeat) { gesture++; rollNote(); }
  else if (rolling && key === "k") { if (e.shiftKey) edit("key", [[["root"], (P.root + 1) % 12]], "key"); else edit("scale", [[["scale"], (P.scale + 1) % SCALES.length]], "scale"); say(`Key: ${NOTES12[P.root]} ${SCALES[P.scale][0]}`); }
  else if (ar && t.id === "l-par" && view) { const L = modRows(); if (ar[1]) { do par = (par - ar[1] + L.length) % L.length; while (!L[par]?.go); } else L[par].go(ar[0], e.shiftKey, `key.m${k}.${view}.${par}`); tellMod(); }
  else if (ar && t.id === "l-par") { if (ar[1]) { const n = engOf(T()).params.length; par = (par - ar[1] + n) % n; tellPar(); } else { const p = engOf(T()).params[par], v = (lock && at()?.l?.[p.id]) ?? T().p[p.id]; setPar(toBar(p, v === false ? T().p[p.id] : v) + (p.choices || p.step ? (ar[0] * (p.step ?? 1) * (p.step && e.shiftKey ? 4 : 1)) / (p.max - p.min) : ar[0] / (e.shiftKey ? 10 : 60)), `key.p${cur}.${par}.${lock}`); } }
  else if (ar && t.id === "l-step") { if (ar[1]) { fld = (fld - ar[1] + FIELDS.length) % FIELDS.length; dirty = true; const F = FIELDS[fld]; say(`${F.l.toLowerCase()}: ${F.tr ? F.tr() : at() ? F.v(at()) : "the step is off"}`); } else setField(ar[0], e.shiftKey, undefined, `key.f${fld}.${cur}.${anchor}`); }
  else if (ar && t.id === "l-mix") { if (ar[1]) { edit(`${T().name} level`, [[tp("level"), clamp(T().level + ar[1] / 50)]], "key.l" + k); say(`${T().name} level: ${db(T().level).toFixed(1)} dB`); } else if (e.shiftKey) { edit(`${T().name} pan`, [[tp("pan"), clamp(T().pan + ar[0] / 50)]], "key.n" + k); say(`${T().name} pan: ${Math.round((T().pan - 0.5) * 100)}`); } else { go((k + ar[0] + TRACKS) % TRACKS); say(T().name); } }
  else if (ar && e.altKey) transpose(ar[1] || ar[0] * 12);
  else if (ar && e.shiftKey) { go(clamp(k + ar[1], 0, TRACKS - 1), clamp(s + ar[0], 0, MAX_STEPS - 1), true); const a = area(); say(`${a.k1 - a.k0 + 1} x ${a.s1 - a.s0 + 1} selected`); }
  else if (ar) { go((k + ar[1] + TRACKS) % TRACKS, (s + ar[0] + end) % end); tellStep(); }
  else if (e.repeat) return;
  else if (key === "escape" && anchor) { anchor = null; tellStep(); }
  else if (key === "pagedown" || key === "pageup") { const x = s + (key === "pagedown" ? PAGE : -PAGE); if (x < 0 || Math.floor(x / PAGE) * PAGE >= Math.max(end, PAGE)) say("No more steps this way."); else { go(k, x); tellStep(); } }
  else if (key === "[" || key === "]") pattern(pat + (key === "]" ? 1 : -1));
  else if (key === "delete" || key === "backspace") wipe();
  else if (key === " ") toggle(); else if (key === "enter") { gesture++; setStep(!at()); }
  else if (key === "f") { audio.send(["fill", 1]); say("Fill: steps marked fill play while F is held."); }
  else if (key === "t") tie(); else if (key === "l") setLock(!lock); else if (key === "p") roll(!rolling); else if (key === "b") browse(true); else if (key === "x") openDesk(); else if (key === "g") openGen(true); else if (key === "c") openCut(true); else if (key === "a") openSong(true); else if (key === "o") openOut(true); else if (key === "q") openLive(true); else if (key === "i") openMidi(true); else if (key === "n") setTyping(true); else if (key === "v") turnView(); else if (key === "d") duplicate();
  else if (key === "m") flip(k, "mute"); else if (key === "s") flip(k, "solo"); else if (key === "e") nextEngine(e.shiftKey ? -1 : 1);
  else if (key === "h") hear(k, at()?.n[0] ?? noteOf(k)); else if (key === "u") undo(); else if (key === "r") redo(); else if (key === "w") $("file").click(); else return;
  e.preventDefault();
});
addEventListener("keyup", (e) => { if (["f", "z"].includes(e.key.toLowerCase())) audio.send(["fill", 0]); const c = codes.get(e.code); if (c) { codes.delete(e.code); noteOff(...c, e.timeStamp || undefined); } }); addEventListener("blur", () => { audio.send(["fill", 0]); lift(); });
const pt = (id, e) => { const b = $(id).getBoundingClientRect(), a = app.getBoundingClientRect(); return [((e.clientX - b.left) * 160) / a.width, ((e.clientY - b.top) * 45) / a.height]; };
function drag(id, down, move, up) {
  const el = $(id); let on = false; el.addEventListener("pointerdown", (e) => { if (e.button) return; gesture++; on = down(...pt(id, e), e) !== false; if (on) el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", (e) => on && move?.(...pt(id, e))); for (const n of ["pointerup", "pointercancel"]) el.addEventListener(n, () => { if (on) up?.(); on = false; });
}
const seqAt = (x, y) => { const k = TRACKS - Math.floor(y), u = x - 13; if (k < 0 || k >= TRACKS) return null; if (u < 0) return [k, -1]; const b = Math.min(7, Math.floor(u / 13)); return [k, base() + b * 4 + Math.min(3, Math.floor((u - b * 13) / 3))]; };
let paint = false;
drag("l-seq", (x, y, e) => {
  const p = seqAt(x, y); if (!p) return false; if (p[1] < 0) { go(p[0]); say(T().name); return false; } if (e.shiftKey) { paint = null; go(...p, true); return; }
  go(...p); paint = !at(); setStep(paint);
}, (x, y) => { const p = seqAt(x, y); if (!p || p[1] < 0 || (p[0] === cur[0] && p[1] === cur[1])) return; if (paint === null) return go(...p, true); if (p[1] >= Q().len[p[0]]) return; go(...p); if (!!at() !== paint) setStep(paint); });
let rd = null;
const rollAt = (x, y) => [base() + clamp(Math.floor((x - RK) / 4), 0, PAGE - 1), Math.floor(y)], setVel = (s, y) => { if (s >= Q().len[cur[0]] || !row()[s]) return; cur = [cur[0], s]; const v = clamp(Math.round((1 - (y - RP - 3) / RV) * 100) / 100, 0.01); edits(`${T().name} velocity`, [[sp1(cur[0], s), { ...at(), v }]], "vel" + gesture); say(`Step ${s + 1}, velocity: ${Math.round(v * 100)} %`); };
drag("l-roll", (x, y) => {
  const [s, r] = rollAt(x, y); if (r >= RP + 3) { if (r >= RP + 3 + RV) return false; rd = null; return setVel(s, y); } if (r < 2 || r >= RP + 2) return false; pitch = low + RP - 1 - (r - 2); dirty = true; if (x < RK) { hear(cur[0], pitch); return false; }
  cur = [cur[0], s]; if (!rollNote(s, pitch)) return false; rd = { s, last: s, was: structuredClone(row().slice(0, Q().len[cur[0]])) };
}, (x, y) => {                                                    // dragging right holds the note with ties; dragging back gives the steps back
  const [s] = rollAt(x, y); if (!rd) return setVel(s, y); const to = Math.max(rd.s, Math.min(s, Q().len[cur[0]] - 1)); if (to === rd.last) return; const c = rd.was[rd.s], ch = [];
  for (let i = rd.s + 1; i <= Math.max(to, rd.last); i++) ch.push([sp1(cur[0], i), i <= to ? { v: c.v, n: [...c.n], tie: true } : rd.was[i]]); rd.last = to; edits(`${T().name} ${noteName(pitch)} held`, ch, "roll" + gesture); say(`${noteName(pitch)}: ${to - rd.s + 1} steps`);
});
$("l-roll").addEventListener("wheel", (e) => { e.preventDefault(); low += Math.sign(e.deltaY) * -1; dirty = true; }, { passive: false });
drag("l-pat", (x, y) => { const i = Math.floor(y) * 8 + Math.floor(x / 4); if (i >= 0 && i < PATTERNS) pattern(i); return false; });
drag("l-step", (x, y) => { const i = fieldAt(Math.floor(y)); if (i < 0) return false; fld = i; dirty = true; const F = FIELDS[i]; if (x < FL) return false; if (F.bar) return setField(0, false, (x - FL) / FB, "drag" + gesture); setField(x < 30 ? 1 : -1); return false; }, (x) => FIELDS[fld].bar && setField(0, false, (x - FL) / FB, "drag" + gesture));
$("l-step").addEventListener("dblclick", (e) => { if (pt("l-step", e)[0] < FL || FIELDS[fld].bar) plainField(); });
drag("l-par", (x, y) => {
  const n = Math.floor(y); if (view) { const F = modRows()[n]; if (!F?.go) return false; par = n; if (x < PL) { tellMod(); return false; } if (F.set) F.set((x - PL) / PW, "drag" + gesture); else F.go(x < PL + 12 ? 1 : -1); tellMod(); return !!F.set; }
  if (n >= engOf(T()).params.length || n < 0) return false; par = n; if (x < PL) { tellPar(); return false; } setPar((x - PL) / PW, "drag" + gesture); }, (x) => { if (view) { modRows()[par].set?.((x - PL) / PW, "drag" + gesture); tellMod(); } else setPar((x - PL) / PW, "drag" + gesture); });
$("l-par").addEventListener("dblclick", () => view ? (modRows()[par].def?.(), tellMod()) : setPar(toBar(engOf(T()).params[par], engOf(T()).params[par].def), null, true));
let dk = null;
drag("l-desk", (x, y) => { const p = deskAt(x, y); if (!p) return false; deskGo(...p); const q = knob(); if (q.flip) { flip(p[0], q.flip); return false; } dk = { x, y, v: toBar(q.p, q.v), wide: p[0] === TRACKS ? 20 : 24, fader: p[1] === KN && p[0] < TRACKS }; },
  (x, y) => { const d = dk.fader ? (dk.y - y) / (DF - 1) : (x - dk.x) / dk.wide + (dk.y - y) / 12; if (Math.abs(x - dk.x) + Math.abs(y - dk.y) > 0.3) turn(dk.v + d, "drag" + gesture); });
$("l-desk").addEventListener("dblclick", (e) => { if (deskAt(...pt("l-desk", e))) rest(); });
drag("l-gen", (x, y) => {
  y = Math.floor(y); if (y >= 1 && y <= 10 && x < GS) { gat = [0, y - 1]; compose(); } else if (y >= 1 && y <= 16 && x >= GS) { gat = [1, y - 1]; cur = [TRACKS - y, cur[1]]; if (x - GS >= 13 && x - GS < 19) keep(cur[0]); else say(T().name); } else if (y === 14) setAmount(1); else if (y === 15) { if (x >= 12 && x < 19 && (x < 15 ? "A" : "B") !== P.gen.slot) other(); }
  else if (y === 18) { const i = goAt.findIndex(([a, b]) => x >= a && x < b); if (i >= 0) GO[i][2](); } else if (y >= 22 && y <= 28 && P.song.length) { const i = songCols().findIndex(([a, b]) => x >= a && x < b); if (i >= 0) { gat = [2, i]; playSong(i); } } dirty = true; return false;
});
drag("l-cut", (x, y) => {
  y = Math.floor(y); if (rec) { record(); return false; } if (listing) { const c = Math.floor(x / FC), l = inKind(c), from = c === fp[0] ? clamp(fp[1] - FR + 3, 0, Math.max(0, l.length - FR)) : 0; if (y >= 3 && y < 3 + FR && l[from + y - 3]) { fp = [c, from + y - 3]; hearFile(); } return false; }
  if (y === 26) { const i = cgoAt.findIndex(([a, b]) => x >= a && x < b); if (i >= 0) CGO[i][2](); return false; } if (!orig()) return false; edge = null; dirty = true;
  if (y >= 1 && y <= 11) { cr = -1; edge = grab(x) ?? {}; cx = Math.round(clamp(vw[0] + (x * (vw[1] - vw[0])) / CW, 0, span() - 1)); if (!edge.edge && !edge.mark) { if (inside().length) hearSlice(); else moveCursor(0); return false; } return true; }
  const F = CROWS[y - 13]; if (!F || x > RX) return false; cr = y - 13; if (x < CL) { sayCut(); return false; } if (F.set) F.set((x - CL) / CB, "drag" + gesture); else if (F.flip) F.flip(); else F.go(x < CL + 10 ? 1 : -1); sayCut(); return !!F.set;
}, (x) => {
  if (!edge) { CROWS[cr].set((x - CL) / CB, "drag" + gesture); return sayCut(); } const at = Math.round(clamp(vw[0] + (x * (vw[1] - vw[0])) / CW, 0, span())); if (edge.edge) { place(edge.edge, at, "drag" + gesture); return say(`${edge.edge}: ${ss(at, orig().rate)}`); }
  const [a, b] = reg(), to = clamp(at, a + 1, b - 1); if (cutOf().marks.includes(to)) return; setCut("slice moved", { marks: sorted([...cutOf().marks.filter((m) => m !== edge.mark), to]) }, "drag" + gesture); edge.mark = to; cx = to; say(`Slice at ${ss(to, orig().rate)}`);
});
$("l-cut").addEventListener("dblclick", (e) => { if (!orig() || listing) return; const [x, y] = pt("l-cut", e); if (y >= 1 && y < 12) return mark(); const F = CROWS[Math.floor(y) - 13]; if (F && x < RX && (F.bar || x < CL)) { F.def?.(); sayCut(); } });
$("l-cut").addEventListener("wheel", (e) => { if (!orig() || listing) return; e.preventDefault(); const w = vw[1] - vw[0]; if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { const a = clamp(vw[0] + (e.deltaX / 400) * w, 0, span() - w); vw = [a, a + w]; dirty = true; } else zoom(2 ** (e.deltaY / 200), vw[0] + (pt("l-cut", e)[0] / CW) * w); }, { passive: false });
drag("l-song", (x, y) => { if (rec) { record(); return false; } return arr.down(x, y); }, (x, y) => arr.move(x, y)); $("l-song").addEventListener("dblclick", (e) => arr.double(...pt("l-song", e))); drag("l-out", (x, y) => exporter.down(x, y));
drag("l-live", (x, y) => live.down(x, y), (x, y) => live.move(x, y), () => live.up()); $("l-live").addEventListener("dblclick", (e) => live.double(...pt("l-live", e))); drag("l-midi", (x, y) => mio.down(x, y));
let md = null; const setLevel = (y) => { edit(`${P.tracks[md[0]].name} level`, [[["tracks", md[0], "level"], clamp(1 - (y - 0.5) / (MH - 1))]], "drag" + gesture); say(`${P.tracks[md[0]].name} level: ${db(P.tracks[md[0]].level).toFixed(1)} dB`); };
drag("l-mix", (x, y) => { const k = Math.floor(x / 4), r = Math.floor(y); if (r === MH + 5) { openDesk(true); return false; } if (k < 0 || k >= TRACKS) return false; go(k); md = [k, r, x, P.tracks[k].pan]; if (r < MH) return setLevel(y); if (r === MH + 3) return flip(k, "mute"), false; if (r === MH + 4) return flip(k, "solo"), false; if (r !== MH + 2) return false; },
  (x, y) => { if (md[1] < MH) return setLevel(y); const v = clamp(md[3] + (x - md[2]) / 12); edit(`${P.tracks[md[0]].name} pan`, [[["tracks", md[0], "pan"], Math.abs(v - 0.5) < 0.02 ? 0.5 : v]], "drag" + gesture); say(`${P.tracks[md[0]].name} pan: ${Math.round((P.tracks[md[0]].pan - 0.5) * 100)}`); });
$("l-mix").addEventListener("dblclick", () => { if (!md) return; if (md[1] < MH) edit(`${T().name} level default`, [[tp("level"), 0.8]]); else if (md[1] === MH + 2) edit(`${T().name} pan centre`, [[tp("pan"), 0.5]]); });
drag("l-eng", (x) => { if (x < 14) nextEngine(x < 6 ? -1 : 1); else browse(true); return false; });
drag("l-tab", (x) => { const i = x < 9 ? 0 : x < 15 ? 1 : 2; if (x < 21) turnView(i); return false; });
drag("l-brow", (x, y) => { const c = COLS[Math.floor(x / BW)], p = c?.[Math.floor(y) - 1]; if (!p) return false; pick = [Math.floor(x / BW), Math.floor(y) - 1]; tryOn(p); return false; });
$("l-brow").addEventListener("dblclick", () => browse(false));
for (const id of ["l-par", "l-mix", "l-step"]) for (const n of ["focus", "blur"]) $(id).addEventListener(n, () => (dirty = true));
const click = (id, f) => $(id).addEventListener("click", f);
click("b-play", toggle); click("b-undo", undo); click("b-redo", redo); click("b-wav", () => $("file").click()); click("b-theme", () => theme((theme.i + 1) % THEMES.length));
click("b-clear", () => { edits(`clear pattern ${pat + 1}`, Q().steps.flatMap((r, k) => r.flatMap((c, s) => (c ? [[sp1(k, s), null]] : [])))); say(`Pattern ${pat + 1} is empty. U brings its steps back.`); });
click("b-dup", duplicate); click("b-gen", () => openGen(true)); click("b-cut", () => openCut(true)); click("b-song", () => openSong(true)); click("b-out", () => openOut(true)); click("b-live", () => openLive(true)); click("b-midi", () => openMidi(true)); $("project").addEventListener("change", () => { openProject($("project").files[0]); $("project").value = ""; }); $("folder").addEventListener("change", () => { openFolder([...$("folder").files]); $("folder").value = ""; }); click("b-roll", () => roll(!rolling)); click("b-brow", () => browse(true)); click("b-lock", () => setLock(!lock));
click("b-demo", () => { whole("load the demo", demo(engines, mod, fx)); say("The demo is back. U returns to your work."); });
$("file").addEventListener("change", () => { arr.on ? laneFile($("file").files[0], ...arr.target()) : wav($("file").files[0], cur[0]); $("file").value = ""; });
$("bpm").addEventListener("change", () => { const v = parseFloat($("bpm").value.replace(",", ".")); if (v >= 40 && v <= 240) edit(`tempo ${v}`, [[["bpm"], v]]); else say("Tempo goes from 40 to 240."); $("bpm").value = P.bpm; });
addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("drop"); }); addEventListener("dragleave", (e) => e.relatedTarget || document.body.classList.remove("drop"));
addEventListener("drop", (e) => { e.preventDefault(); document.body.classList.remove("drop"); const f0 = e.dataTransfer.files[0]; if (!f0) return; if (/\.breaker$/i.test(f0.name)) return openProject(f0); if (arr.on) return laneFile(f0, ...(arr.at(...pt("l-song", e)) ?? arr.target())); const p = seqAt(...pt("l-seq", e)); wav(e.dataTransfer.files[0], !cutting && p && pt("l-seq", e)[0] < 116 ? p[0] : cur[0]); });

function frame() {
  requestAnimationFrame(frame);                                            // first, so an error in a drawing never freezes the screen
  if (audio.ctx) {
    if (audio.playing) { for (const [step, , p, row] of audio.due()) if (step >= 0) { now = { step, pat: p, row }; dirty = true; } if (audio.over) { audio.ended(); mio.stopped(); now = null; CF().set($("b-play"), "Play"); say("The song has ended."); dirty = true; } }
    let mv = false; for (let k = 0; k < TRACKS; k++) { const p = Math.min(1, Math.sqrt(audio.peaks[k])); audio.peaks[k] = 0; let v = p > level[k] ? p : level[k] * 0.92; if (v < 0.01) v = 0; if (v !== level[k]) { level[k] = v; mv = true; } }
    let m = 0; if (audio.tele) for (const v of audio.tele.scope) m = Math.max(m, Math.abs(v)); const old = peak; peak = Math.max(m, peak * 0.92); if (peak < 0.01) peak = 0; if (audio.playing || mv || peak !== old) { drawTop(); if (!dirty && !rolling && !browsing && !mixing && !writing && !cutting && !arr.on && !outing && !live.on && !mio.on) drawMix(); }
    if (live.on && (mv || audio.playing)) dirty = true;
    if (mixing) { let b = mv; for (const i of [0, 1, 2]) { const g = audio.down[i]; audio.down[i] = 1; let v = g < down[i] ? g : 1 - (1 - down[i]) * 0.94; if (v > 0.997) v = 1; if (v !== down[i]) { down[i] = v; b = true; } } for (const i of [0, 1]) { let v = Math.max(audio.out[i], outs[i] * 0.95); audio.out[i] = 0; if (v < 0.001) v = 0; if (v !== outs[i]) { outs[i] = v; b = true; } } if (b && !dirty) drawDesk(); }
  }
  if (dirty) { dirty = false; if (rolling) drawRoll(); else if (browsing) drawBrowse(); else if (mixing) drawDesk(); else if (writing) drawGen(); else if (cutting) drawCut(); else if (arr.on) arr.draw(); else if (outing) exporter.draw(); else if (live.on) live.draw(); else if (mio.on) mio.draw(); else { drawSeq(); drawTrack(); drawMix(); drawStep(); drawProject(); } drawTop(); }
}
const tour = guide({ P, H, audio, live, say, sp, pad, room, whole, toggle, pat: () => pat, at: (c) => app.classList.contains(c), focus: () => $(["l-roll", "l-brow", "l-desk", "l-gen", "l-cut", "l-song", "l-out", "l-live", "l-midi"].find((i) => getComputedStyle($(i)).visibility === "visible") ?? "l-seq").focus({ preventScroll: true }) }); click("b-tour", () => { tour.start(); $("l-seq").focus({ preventScroll: true }); });
bar();
buildSeq(); buildRoll(); fit(); addEventListener("resize", fit); $("bpm").value = P.bpm;
let look = 0; try { look = Math.max(0, THEMES.findIndex((t) => t[0] === localStorage.getItem("breaker.theme"))); } catch {}
theme(look); say(greeting); frame(); window.breaker = { audio, H, samples, out: exporter, midi: mio, tour }; settled(); offline({ update: () => say("A new version is ready. It opens after you close every page of this one. Your work is saved.") }); if (new URLSearchParams(location.search).has("tour")) { history.replaceState(null, "", location.pathname); tour.start(); }
