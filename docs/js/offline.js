// Keeps the whole studio in the browser, so it opens without internet. While developing on this computer it stays out of the way; ?sw turns it on.
const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) && !new URLSearchParams(location.search).has("sw"), root = new URL("../", import.meta.url);
export async function offline({ ready, update } = {}) {
  if (local || !navigator.serviceWorker) return false;
  try {
    const had = !!navigator.serviceWorker.controller, r = await navigator.serviceWorker.register(new URL("sw.js", root), { scope: root.pathname, updateViaCache: "none" });
    const tell = () => (had ? update?.() : ready?.()), watch = (w) => w && (w.state === "installed" ? tell() : w.addEventListener("statechange", () => w.state === "installed" && tell()));
    if (r.waiting) update?.(); else watch(r.installing); r.addEventListener("updatefound", () => watch(r.installing)); if (had && !r.waiting && !r.installing) ready?.(); return true;
  } catch (e) { console.warn(e); return false; }
}
/** An installed studio asks the browser not to clear its work. */
export const settled = () => matchMedia("(display-mode: standalone)").matches && navigator.storage?.persist?.().catch(() => {});
