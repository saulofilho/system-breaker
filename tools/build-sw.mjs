// Writes docs/sw.js: the list of files the studio needs without internet, and a version made from their contents. `--check` only compares.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"; import { createHash } from "node:crypto"; import { join } from "node:path";
const root = new URL("../docs/", import.meta.url).pathname, skip = /^(moodboard|sw\.js|og\.png)|(^|\/)\./, files = [];
const walk = (d) => readdirSync(join(root, d)).sort().forEach((n) => { const p = d + n; if (skip.test(p)) return; statSync(join(root, p)).isDirectory() ? walk(p + "/") : files.push(p); }); walk("");
const h = createHash("sha256"); for (const f of files) h.update(f).update(readFileSync(join(root, f)));
const text = `// Made by tools/build-sw.mjs. A new version waits until every open page of the old one is closed, so the two never mix.
const NAME = "breaker-${h.digest("hex").slice(0, 12)}", FILES = ${JSON.stringify(files.map((f) => f.replace(/index\.html$/, "")).map((f) => f || "./"))};
self.addEventListener("install", (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((n) => n.startsWith("breaker-") && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url); if (e.request.method !== "GET" || u.origin !== location.origin) return;
  u.search = u.hash = ""; u.pathname = u.pathname.replace(/index\\.html$/, "");
  e.respondWith(caches.open(NAME).then((c) => c.match(u.href)).then((r) => r ?? fetch(e.request)));
});
`;
const out = join(root, "sw.js"); if (process.argv.includes("--check")) { let now = ""; try { now = readFileSync(out, "utf8"); } catch {} if (now !== text) { console.error("docs/sw.js is old: run node tools/build-sw.mjs"); process.exit(1); } } else { writeFileSync(out, text); console.log(`${files.length} files for offline use, ${Math.round(files.reduce((a, f) => a + statSync(join(root, f)).size, 0) / 1000)} kB`); }
