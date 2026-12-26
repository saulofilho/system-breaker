// The front page plays the studio's demo with the studio's own core.
import { Audio } from "./js/audio.js"; import { demo, factory } from "./js/demo.js"; import { offline } from "./js/offline.js";
const $ = (id) => document.getElementById(id), at = (p) => new URL(p, import.meta.url), el = $("pat"), note = $("note"), STEPS = 32;
const { engines, mod, ...fx } = await fetch(at("js/params.json")).then((r) => r.json()), P = demo(engines, mod, fx), cells = [], heads = [];
const paint = (k, s) => { const c = P.pats[0].steps[k][s]; cells[k][s].style.setProperty("--v", c ? Math.max(18, Math.round(c.v * 92)) + "%" : "0%"); };
for (let k = 15; k >= 0; k--) { const f = "c" + P.tracks[k].fam, b = document.createElement("b"); b.className = f; b.textContent = P.tracks[k].name; el.append(b); cells[k] = []; for (let s = 0; s < STEPS; s++) { const i = document.createElement("i"); i.className = f + (s % 4 ? "" : " b"); i.dataset.at = `${k},${s}`; el.append(i); cells[k][s] = i; } for (let s = 0; s < STEPS; s++) paint(k, s); }
let audio = null, col = -1, pen = null, busy = false; const engOf = (k) => engines.find((e) => e.id === P.tracks[k].engine);
async function ready() {
  if (audio) return; note.textContent = "Waking the engine."; const a = new Audio(engines, await fetch(at("wasm/breaker.wasm")).then((r) => r.arrayBuffer()), mod, fx), sounds = factory();
  await a.start(() => { a.send(["tempo", P.bpm], ["pattern", 0], ...a.masterCmds(P), ...a.patCmds(P, 0)); P.tracks.forEach((t, k) => { a.send(...a.trackCmds(t, k), ...a.stripCmds(t, k), ["mix", k, t.level, t.pan, +t.mute, +t.solo], a.arpCmd(t, k)); if (t.sample) a.sample(k, sounds.get(t.sample) ?? null); }); }); audio = a; tick();
}
const show = (c) => { if (c === col) return; for (let k = 0; k < 16; k++) { cells[k][col]?.classList.remove("now"); cells[k][c]?.classList.add("now"); } col = c; };
function tick() { requestAnimationFrame(tick); if (audio.playing) for (const [s] of audio.due()) if (s >= 0) show(s % STEPS); }
$("play").addEventListener("click", async () => {
  if (busy) return; busy = true; try { await ready(); if (audio.playing) { audio.stop(); show(-1); note.textContent = "Stopped. In the studio, Space does this."; } else { audio.play(1); note.textContent = "Click or drag on the blocks to change what you hear. Each row is a track."; } $("play").textContent = audio.playing ? "Stop" : "Play this pattern"; }
  catch (e) { console.error(e); note.textContent = "The sound could not start in this browser: " + e.message; } busy = false;
});
const cell = (e) => document.elementFromPoint(e.clientX, e.clientY)?.dataset?.at?.split(",").map(Number);
function write(k, s, on) { const row = P.pats[0].steps[k]; if (!!row[s] === on) return; const near = row.slice(0, s).findLast((c) => c) ?? row.find((c) => c); row[s] = on ? { v: 0.85, n: near?.n ?? [48] } : null; paint(k, s); audio?.send(...audio.stepCmds(engOf(k), 0, k, s, row[s])); note.textContent = `${P.tracks[k].name}, step ${s + 1}: ${on ? "on" : "off"}. The studio has 64 patterns like this one.`; }
el.addEventListener("pointerdown", (e) => { const c = cell(e); if (!c || e.button) return; pen = !P.pats[0].steps[c[0]][c[1]]; write(...c, pen); });
el.addEventListener("pointermove", (e) => { if (pen === null || !e.buttons) return; const c = cell(e); if (c) write(...c, pen); }); for (const n of ["pointerup", "pointercancel"]) addEventListener(n, () => (pen = null));
let ask = null; addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ask = e; $("add").hidden = false; }); $("add").addEventListener("click", async () => { await ask?.prompt(); ask = null; $("add").hidden = true; });
document.body.dataset.ready = "1"; offline({ ready: () => ($("off").textContent = "The studio is now in this browser and opens without internet. Everything you make stays on your computer too: nothing is sent anywhere."), update: () => (note.textContent = "A new version is ready. It opens after you close every page of the old one.") });
