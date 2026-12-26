// Opens the studio in headless Chrome and hands over real keys and a real mouse. Each script takes its own port, so they can run at the same time.
import { spawn } from "node:child_process"; import { mkdtempSync, writeFileSync, rmSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), codeOf = (k) => (/^[a-z]$/i.test(k) ? "Key" + k.toUpperCase() : /^\d$/.test(k) ? "Digit" + k : { " ": "Space", ";": "Semicolon" }[k] ?? k);
export async function studio(port, out, folder) {
  const dir = mkdtempSync(join(tmpdir(), "breaker-")), root = folder ?? new URL("../docs/", import.meta.url).pathname;
  const web = spawn("python3", ["-m", "http.server", String(port + 1), "--bind", "127.0.0.1", "--directory", root], { stdio: "ignore" });
  const chrome = spawn(process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--mute-audio", "--no-first-run", `--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, "about:blank"], { stdio: "ignore" });
  const close = async () => { chrome.kill(); web.kill(); await wait(500); rmSync(dir, { recursive: true, force: true }); };
  try {
  let tab; for (let i = 0; i < 50 && !tab; i++) { await wait(200); tab = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === "page"), () => null); }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const open = new Map(), errors = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { open.get(m.id)(m); open.delete(m.id); } else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description); };
  const cdp = (method, params = {}) => new Promise((r) => { open.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (x) => { const r = (await cdp("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
  const VK = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Enter: 13, Escape: 27, Delete: 46, PageUp: 33, PageDown: 34, F1: 112, F2: 113, Tab: 9, " ": 32 }, M = { alt: 1, ctrl: 2, cmd: 4, shift: 8 };
  const key = async (k, mod = "", n = 1) => { const p = { key: k, code: codeOf(k), windowsVirtualKeyCode: VK[k] ?? k.toUpperCase().charCodeAt(0), modifiers: mod.split("+").reduce((a, m) => a | (M[m] ?? 0), 0) }; for (let i = 0; i < n; i++) { await cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", ...p }); await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...p }); } };
  const press = (k, mod = "") => cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code: codeOf(k), windowsVirtualKeyCode: VK[k] ?? k.toUpperCase().charCodeAt(0), modifiers: M[mod] ?? 0 }), lift = (k) => cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: codeOf(k), windowsVirtualKeyCode: VK[k] ?? k.toUpperCase().charCodeAt(0) });
  let box; const cell = (x, y) => ({ x: box.x + (x * box.w) / 160, y: box.y + (y * box.h) / 45 });
  const mouse = async (points, mod = "", count = 1, slow = 0) => { const p = { button: "left", buttons: 1, clickCount: count, modifiers: M[mod] ?? 0 }, [a, ...b] = points; await run("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))"); /* a room takes clicks once it is drawn */ await cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...cell(...a), ...p }); for (const q of b) { await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...cell(...q), ...p }); if (slow) await wait(slow); } await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...cell(...(b.at(-1) ?? a)), ...p }); };
  const say = () => run("document.getElementById('say').textContent"), P = (x) => run(`(P => ${x})(breaker.H.p)`), text = (i) => run(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(document.getElementById('${i}').innerText))))`);
  const shot = async (n) => { if (out) { await wait(150); writeFileSync(join(out, n + ".png"), Buffer.from((await cdp("Page.captureScreenshot")).result.data, "base64")); } };
  const go = async (q) => { await cdp("Page.navigate", { url: `http://127.0.0.1:${port + 1}/play/?${q}` }); await wait(1500); box = await run("(b => ({ x: b.left, y: b.top, w: b.width, h: b.height }))(document.getElementById('app').getBoundingClientRect())"); };
  await cdp("Runtime.enable"); await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  return { wait, cdp, run, key, press, lift, mouse, say, P, text, shot, go, errors, dir, close, cut: () => web.kill() };
  } catch (e) { await close(); throw e; }
}
