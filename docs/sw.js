// Made by tools/build-sw.mjs. A new version waits until every open page of the old one is closed, so the two never mix.
const NAME = "breaker-463e8d9aff3a", FILES = ["icons/180.png","icons/192.png","icons/512.png","icons/icon.svg","icons/mask.png","./","js/audio.js","js/bounce.js","js/demo.js","js/export-worker.js","js/files.js","js/generate.js","js/keys.js","js/kit.js","js/midi-io.js","js/midi.js","js/offline.js","js/params.json","js/perform.js","js/presets.js","js/project.js","js/sample-worker.js","js/sample.js","js/song.js","js/styles.js","js/trims.js","js/worklet.js","manifest.webmanifest","manual/","manual/keys.html","media/generate.png","media/live.png","media/midi.png","media/mixer.png","media/roll.png","media/sample.png","media/song.png","media/sounds.png","media/studio.png","media/tour.png","play/app.js","play/arrange.js","play/","play/live.js","play/midi.js","play/out.js","play/style.css","play/tour.js","site.css","site.js","vendor/cellframe/cellframe.css","vendor/cellframe/cellframe.js","vendor/cellframe/themes.css","wasm/breaker.wasm"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((n) => n.startsWith("breaker-") && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url); if (e.request.method !== "GET" || u.origin !== location.origin) return;
  u.search = u.hash = ""; u.pathname = u.pathname.replace(/index\.html$/, "");
  e.respondWith(caches.open(NAME).then((c) => c.match(u.href)).then((r) => r ?? fetch(e.request)));
});
