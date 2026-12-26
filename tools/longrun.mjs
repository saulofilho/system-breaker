// The phase 1 check in a real browser: node tools/longrun.mjs [minutes] [screenshot.png] [song]
// With "song": a song with four audio lanes and eight drawn knobs, exported again and again while it plays.
// Plays the demo in headless Chrome (muted), really resizing the page all the time, and reads Chrome's own dropout counter.
import { spawn } from "node:child_process"; import { mkdtempSync, writeFileSync, rmSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const minutes = +(process.argv[2] ?? 10), port = 9477, dir = mkdtempSync(join(tmpdir(), "breaker-")), wait = (ms) => new Promise((r) => setTimeout(r, ms)), root = new URL("../docs/", import.meta.url).pathname;
const web = spawn("python3", ["-m", "http.server", "9478", "--bind", "127.0.0.1", "--directory", root], { stdio: "ignore" });
const chrome = spawn(process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--no-first-run", `--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, "about:blank"], { stdio: "ignore" });
let code = 1;
try {
  let tab; for (let i = 0; i < 50 && !tab; i++) { await wait(200); tab = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === "page"), () => null); }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const open = new Map(), errors = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { open.get(m.id)(m); open.delete(m.id); } else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description); };
  const cdp = (method, params = {}) => new Promise((r) => { open.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }), run = async (x) => (await cdp("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true })).result.result?.value;
  const size = (width, height) => cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await cdp("Runtime.enable"); await size(1440, 900); await cdp("Page.navigate", { url: "http://127.0.0.1:9478/play/" }); await wait(2500);
  const song = process.argv[4] === "song", press = (k) => run(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: ${JSON.stringify(k)}, bubbles: true }))`); let made = 0;
  if (song) { console.log(await run(`(() => { const n = 48000 * 50, side = (q) => Float32Array.from({ length: n }, (_, i) => Math.sin(i * q) * 0.2), P = breaker.H.p; [0, 1, 2, 3].forEach((l) => breaker.samples.set("t" + l, { name: "T" + l, rate: l % 2 ? 44100 : 48000, data: side(0.01 + l / 100), right: side(0.013 + l / 90) }));
    const autos = ["8.p.cutoff", "3.level", "4.pan", "13.fx.room", "11.fx.echo", "m.elevel", "m.tape", "m.gain"], auto = Object.fromEntries(autos.map((k, j) => [k, [[0, 0.4], [30 + j, 0.7], [90, 0.5]]])); const s = Array.from({ length: 40 }, (_, i) => ({ name: "P" + i, bars: 8, pat: i % 2, auto, clips: [0, 1, 2, 3].map((lane) => ({ lane, at: lane * 3, id: "t" + lane, from: lane, len: 14, gain: -6, fin: 1, fout: 1 })) }));
    breaker.H.edit("long", [[["song"], s], [["autos"], autos]]); return "song of " + P.song.length + " parts"; })()`)); await press("a"); }
  if (song) { await press(" "); await wait(1500); await press("o"); } else await run("document.getElementById('b-play').click()"); await wait(2000); const end = Date.now() + minutes * 60000; let n = 0, load = 0;
  while (Date.now() < end) { await size(1200 + (n * 137) % 900, 720 + (n * 91) % 500); n++; await wait(250); if (song && !(await run("breaker.out.busy()"))) { await press("e"); made++; } if (n % 20 === 0) load = Math.max(load, await run("breaker.audio.load")); }
  await size(1440, 900); await wait(500); const s = await run("({ ...breaker.audio.ctx.playbackStats.toJSON(), playing: breaker.audio.playing, voices: breaker.audio.tele.voices, row: breaker.audio.tele.row, lanes: Array.from(breaker.audio.tele.lanes, (v) => +v.toFixed(3)) })"); if (song) s.exports = made;
  if (process.argv[3]) writeFileSync(process.argv[3], Buffer.from((await cdp("Page.captureScreenshot")).result.data, "base64"));
  console.log(JSON.stringify({ minutes, resizes: n, maxLoad: +load.toFixed(3), errors, ...s })); code = s.playing && !s.underrunEvents && !errors.length ? 0 : 1;
} finally { chrome.kill(); web.kill(); await wait(500); rmSync(dir, { recursive: true, force: true }); }
process.exit(code);
