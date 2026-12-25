// Drives the studio in headless Chrome with real keys and mouse, and checks what each one did: node tools/ui.mjs [folder for screenshots]
import { spawn } from "node:child_process"; import assert from "node:assert/strict"; import { mkdtempSync, writeFileSync, rmSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const port = 9487, out = process.argv[2], dir = mkdtempSync(join(tmpdir(), "breaker-")), wait = (ms) => new Promise((r) => setTimeout(r, ms)), root = new URL("../docs/", import.meta.url).pathname;
const web = spawn("python3", ["-m", "http.server", "9488", "--bind", "127.0.0.1", "--directory", root], { stdio: "ignore" });
const chrome = spawn(process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--mute-audio", "--no-first-run", `--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, "about:blank"], { stdio: "ignore" });
let code = 1;
try {
  let tab; for (let i = 0; i < 50 && !tab; i++) { await wait(200); tab = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === "page"), () => null); }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const open = new Map(), errors = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { open.get(m.id)(m); open.delete(m.id); } else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description); };
  const cdp = (method, params = {}) => new Promise((r) => { open.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (x) => { const r = (await cdp("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
  const VK = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Enter: 13, Escape: 27, Delete: 46, PageUp: 33, PageDown: 34, F1: 112, F2: 113, Tab: 9, " ": 32 }, M = { alt: 1, ctrl: 2, cmd: 4, shift: 8 };
  const key = async (k, mod = "", n = 1) => { const p = { key: k, windowsVirtualKeyCode: VK[k] ?? k.toUpperCase().charCodeAt(0), modifiers: mod.split("+").reduce((a, m) => a | (M[m] ?? 0), 0) }; for (let i = 0; i < n; i++) { await cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", ...p }); await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...p }); } };
  let box; const cell = (x, y) => ({ x: box.x + (x * box.w) / 160, y: box.y + (y * box.h) / 45 });
  const mouse = async (points, mod = "", count = 1) => { const p = { button: "left", buttons: 1, clickCount: count, modifiers: M[mod] ?? 0 }, [a, ...b] = points; await cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...cell(...a), ...p }); for (const q of b) await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...cell(...q), ...p }); await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...cell(...(b.at(-1) ?? a)), ...p }); };
  const say = () => run("document.getElementById('say').textContent"), P = (x) => run(`(P => ${x})(breaker.H.p)`), text = (i) => run(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(document.getElementById('${i}').innerText))))`);
  const shot = async (n) => { if (out) { await wait(150); writeFileSync(join(out, n + ".png"), Buffer.from((await cdp("Page.captureScreenshot")).result.data, "base64")); } };
  const go = async (q) => { await cdp("Page.navigate", { url: "http://127.0.0.1:9488/play/?" + q }); await wait(1500); box = await run("(b => ({ x: b.left, y: b.top, w: b.width, h: b.height }))(document.getElementById('app').getBoundingClientRect())"); };
  const seq = (k, s) => { const i = s % 32; return [2 + 13 + Math.floor(i / 4) * 13 + (i % 4) * 3 + 0.7, 5 + 16 - k + 0.5]; };
  await cdp("Runtime.enable"); await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }); await go(1); await shot("studio");
  const start = await P("JSON.stringify(P)");

  await mouse([seq(8, 1)]); assert.deepEqual(await P("P.pats[0].steps[8][1]"), { v: 0.85, n: [45] }, "a click writes a step");
  await key("t"); await key("ArrowUp", "alt"); await key("ArrowRight", "alt"); assert.deepEqual(await P("P.pats[0].steps[8][1]"), { v: 0.85, n: [58], tie: true }, "tie and note keys");
  await mouse([[113, 28.5]]); await key("ArrowDown"); await key("ArrowLeft", "", 2); await key("ArrowDown"); await key("ArrowRight", "", 3); await key("ArrowDown"); await key("ArrowRight", "", 2); await key("ArrowDown"); await key("ArrowLeft", "", 7);
  assert.deepEqual(await P("P.pats[0].steps[8][1]"), { v: 0.85, n: [58], tie: true, ch: 90, when: "1:2", r: 3, m: -7 }, "the STEP box from the keyboard"); await shot("step");
  await key("l"); await mouse([[140, 8.5]]); assert.deepEqual(Object.keys(await P("P.pats[0].steps[8][1].l")), ["cutoff"]); assert.equal(await P("P.tracks[8].p.cutoff"), 420, "a lock leaves the track alone"); await shot("lock"); await key("l");

  await mouse([seq(8, 24)]); await key("Enter"); await mouse([seq(8, 24)]); await key("Escape"); const was = await P("JSON.stringify([P.pats[0].steps[8].slice(1, 4), P.pats[0].steps[7].slice(1, 4)])");
  await mouse([seq(8, 1)]); await mouse([seq(8, 1)]); await key("ArrowRight", "shift", 2); await key("ArrowDown", "shift"); assert.match(await text("l-step"), /2 x 3 selected/); await shot("select");
  const src = await P("JSON.stringify([P.pats[0].steps[8].slice(1, 4), P.pats[0].steps[9].slice(0, 0)])"); await key("c", "cmd"); await key("Escape"); await key("ArrowUp", "", 1); await key("ArrowRight", "", 13);
  await key("v", "cmd"); assert.equal(await P("JSON.stringify([P.pats[0].steps[8].slice(16, 19), []])"), src, "paste is what was copied"); assert.ok(was && src);
  await key("a", "cmd"); await key("Delete"); assert.equal(await P("P.pats[0].steps[8].slice(0, 32).every(c => !c)"), true, "select the track and erase");
  await key("u"); assert.equal(await P("P.pats[0].steps[8].slice(0, 32).some(c => c)"), true);

  await key("Escape"); await key("d"); assert.match(await say(), /copied to 3/); await key("]"); assert.match(await say(), /Pattern 4, empty/); await mouse([seq(2, 5)]); assert.deepEqual(await P("P.pats[3].steps[2][5]"), { v: 0.85, n: await P("P.pats[3].steps[2][5].n") });
  await mouse([[113, 36.5]]); await key("ArrowRight", "shift", 2); assert.equal(await P("P.pats[3].len[2]"), 64); await key("PageDown"); await mouse([seq(2, 40)]); assert.ok(await P("P.pats[3].steps[2][40]"), "page two of a 64-step track"); await shot("long");
  await mouse([[3, 27.5]]); assert.match(await say(), /^Pattern 1/);

  await mouse([seq(13, 24)]); await key("Enter"); await key("p"); await shot("roll-empty"); const n0 = await run("breaker.H.done.length"), k = 13;
  await key("k", "", 2); await key("k", "shift", 9); await mouse([[8 + 4 * 4 + 1, 12.5], [8 + 4 * 6 + 1, 12.5], [8 + 4 * 9 + 1, 12.5], [8 + 4 * 7 + 1, 12.5]]); const held = await P(`P.pats[0].steps[${k}].slice(4, 10)`);
  assert.equal(held[0].n.length, 1); assert.deepEqual(held.map((c) => c && !!c.tie), [false, true, true, true, null, null], "a dragged note is tied, and dragging back lets go"); assert.equal(await run("breaker.H.done.length") - n0, 3, "scale, key and the whole drag are one undo step each");
  await mouse([[8 + 4 * 4 + 1, 16.5]]); assert.equal(await P(`P.pats[0].steps[${k}][4].n.length`), 2, "a second note makes a chord");
  await mouse([[8 + 4 * 4 + 1, 39.5], [8 + 4 * 5 + 1, 37.5]]); const v = await P(`P.pats[0].steps[${k}].slice(4, 6).map(c => c.v)`); assert.ok(v[0] < 0.4 && v[1] > v[0], "velocity by dragging: " + v); await shot("roll"); await key("Escape");

  await mouse([seq(8, 0)]); await key("Escape"); const t8 = (x) => P("P.tracks[8]" + x), knobs = await t8(".p"); await key("v"); assert.match(await text("l-par"), /LFO 1[^]*MOVES[^]*LFO 2/); await mouse([[122, 8.5]]); await key("ArrowRight", "", 3);
  assert.equal(await t8(".m.lfo[0].to"), "wave", "the first knob comes after off, pitch and volume"); assert.equal(await t8(".m.lfo[0].amt"), 0.3, "choosing a target gives it something to do");
  await key("ArrowDown", "", 2); await key("ArrowRight", "", 2); await key("ArrowDown"); await key("ArrowRight", "", 3); await key("ArrowDown"); await key("ArrowRight"); assert.deepEqual(await t8(".m.lfo[0]"), { shape: 2, rate: 8, retrig: true, to: "wave", amt: 0.3 }, "the LFO page from the keyboard"); await shot("lfo");
  await mouse([[139, 6.5]]); assert.match(await text("l-par"), /ENV 1[^]*TRIM/); await mouse([[122, 8.5]]); await key("ArrowRight"); await mouse([[137, 9.5], [147, 9.5]]); assert.equal(await t8(".m.env[0].to"), "pitch"); assert.ok(await t8(".m.env[0].amt") > 0.5, "an amount by dragging"); await shot("env");
  await mouse([[124, 6.5]]); assert.match(await text("l-par"), /CUTOFF/); assert.deepEqual(await t8(".p"), knobs, "the pages leave the knobs alone");

  await mouse([seq(8, 0)]); await key("Escape"); const before = await t8(""), undo = await run("breaker.H.done.length"); await key("b"); await key("ArrowDown", "", 3); await key("ArrowRight", "", 2); await shot("sounds"); const now = await t8("");
  assert.ok(now.pre && now.pre !== before.pre, "arrows try a sound"); assert.equal(await run("breaker.H.done.length") - undo, 1, "trying five sounds is one undo step"); await key("Escape"); assert.deepEqual(await t8(""), before, "Escape gives the old sound back");
  await key("b"); await mouse([[2 + 22 * 5 + 2, 5 + 1 + 18 + 0.5]]); await key("Enter"); assert.equal(await t8(".pre"), "Voice Cloud"); assert.deepEqual([await t8(".engine"), await t8(".sample")], ["grain", "factory-voice"], "a granular sound brings its sample"); assert.ok(await run("!document.getElementById('app').classList.contains('room')")); await shot("kept");
  await key("u"); assert.deepEqual(await t8(""), before); await key("e"); assert.deepEqual(await t8(".m.lfo.map(l => l.to)"), ["off", "off"], "another engine starts with nothing moving"); await key("u"); assert.deepEqual(await t8(""), before, "engine and undo");

  await mouse([seq(8, 0)]); await key("Escape"); const mixWas = await P("JSON.stringify([P.tracks, P.master])"), f8 = (i) => P(`P.tracks[8].fx.${i}`), D = (c, y) => [2 + 9 + 7 * c + 3, 5 + y + 0.5]; await key("x"); await key("ArrowDown"); const low8 = await f8("low"); await key("ArrowUp", "alt", 3); assert.equal(await f8("low"), low8 + 1.5, "Alt and the arrows turn a knob"); await key("ArrowRight", "alt"); assert.equal(await f8("low"), low8 + 4.5, "and faster sideways");
  await key("Delete"); assert.equal(await f8("low"), 0, "Delete puts it back"); await key("ArrowUp"); await key("ArrowRight"); assert.match(await say(), /SUB drive/); await mouse([D(8, 17), [2 + 9 + 7 * 8 + 9, 5 + 17.5], [2 + 9 + 7 * 8 + 15, 5 + 17.5]]); assert.ok(Math.abs(await f8("room") - 0.5) < 0.1, "a knob by dragging: " + await f8("room"));
  await mouse([D(3, 32)]); assert.equal(await P("P.tracks[3].mute"), true); await mouse([D(3, 32)]); assert.equal(await P("P.tracks[3].mute"), false); await key("ArrowLeft", "", 4); await key("ArrowUp", "", 2); assert.match(await say(), /master|sidechain|delay|reverb/);
  await mouse([[2 + 125, 5 + 1.5]]); await key("ArrowUp", "alt"); assert.equal(await P("P.master.time"), 4, "the delay's time by name"); await mouse([[2 + 125, 5 + 13.5]]); await key("ArrowUp", "alt", 2); assert.equal(await P("P.master.key"), 2); assert.match(await say(), /CLAP/);
  await key(" "); await wait(1800); await shot("mixer"); assert.ok(await run("breaker.audio.out.length === 2 && breaker.audio.tele.down[0] < 1"), "the compressor's meter moves"); await key(" "); await key("Escape"); assert.ok(await run("!document.getElementById('app').classList.contains('room')")); for (let i = 0; i < 40 && (await P("JSON.stringify([P.tracks, P.master])")) !== mixWas; i++) await key("u"); assert.equal(await P("JSON.stringify([P.tracks, P.master])"), mixWas, "all of it can be undone");
  await mouse([[60, 40.5]]); assert.ok(await run("document.getElementById('app').classList.contains('mixing')"), "the last row of MIXER opens the room"); await key("x");

  await key(" "); await wait(2500); await shot("playing"); assert.equal(await run("breaker.audio.playing"), true); await key("]"); assert.match(await say(), /next bar/); let live = ""; for (let i = 0; i < 30 && !/02▸/.test(live); i++) { await wait(100); live = await text("l-pat"); } assert.match(live, /02▸/, "the next pattern starts by itself");
  await key("f"); await key(" "); await wait(1500); const idle = await run("[...document.querySelectorAll('#l-mix .px')].length"); assert.equal(idle, 0, "meters fall to zero after stop");
  await wait(600); const last = await P("JSON.stringify(P)"); await go(2); assert.ok(await P("JSON.stringify(P)") === last, "reload brings the work back");
  await go(3); await mouse([seq(0, 1)]); await key("u"); await key("F1"); await wait(700); await shot("help"); await key("Escape");
  await go(4); const keep = await P("JSON.stringify(P)"); await mouse([[24, 24.5]]); assert.ok(await P("JSON.stringify(P)") === start, "Demo gives back the demo"); await key("u"); assert.ok(await P("JSON.stringify(P)") === keep, "and it can be undone");
  assert.deepEqual(errors, []); console.log("the screen does what it says"); code = 0;
} catch (e) { console.error(e); } finally { chrome.kill(); web.kill(); await wait(500); rmSync(dir, { recursive: true, force: true }); }
process.exit(code);
