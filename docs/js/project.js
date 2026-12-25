// The project: plain data, changed only through History.edit, so undo, autosave and the core stay in step.
export const VERSION = 1, TRACKS = 16, STEPS = 32;
export const defaults = (eng) => Object.fromEntries(eng.params.map((p) => [p.id, p.def]));
export function blank(engines) {
  return { v: VERSION, bpm: 128, tracks: Array.from({ length: TRACKS }, (_, k) => ({ name: "TRACK " + (k + 1), short: "T" + String(k + 1).padStart(2, "0"), fam: 0, engine: "kick", p: defaults(engines[0]), level: 0.8, pan: 0.5, mute: false, solo: false, sample: null, steps: Array(STEPS).fill(null) })) };
}

// migrations[n] turns a version n project into version n + 1. Version 1 is the first.
const migrations = {};
const num = (x, lo, hi, d) => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
/** Brings any saved project to the current version and repairs values out of range. Throws if it is not a project. */
export function load(raw, engines) {
  let p = structuredClone(raw);
  if (!p || !Number.isInteger(p.v) || !Array.isArray(p.tracks)) throw new Error("not a project");
  if (p.v > VERSION) throw new Error("made by a newer version");
  while (p.v < VERSION) { p = migrations[p.v](p); }
  const out = blank(engines); out.bpm = num(p.bpm, 40, 240, 128);
  out.tracks = out.tracks.map((d, k) => {
    const t = p.tracks[k]; if (!t) return d;
    const eng = engines.find((e) => e.id === t.engine) ?? engines[0];
    return { name: String(t.name ?? d.name).slice(0, 8), short: String(t.short ?? d.short).slice(0, 3), fam: num(t.fam, 0, 3, 0) | 0, engine: eng.id, p: Object.fromEntries(eng.params.map((q) => [q.id, num(t.p?.[q.id], q.min, q.max, q.def)])),
      level: num(t.level, 0, 1, 0.8), pan: num(t.pan, 0, 1, 0.5), mute: !!t.mute, solo: !!t.solo, sample: typeof t.sample === "string" ? t.sample : null,
      steps: d.steps.map((_, s) => { const c = t.steps?.[s]; return c ? { v: num(c.v, 0, 1, 0.85), n: num(c.n, 0, 127, eng.note) } : null; }) };
  });
  return out;
}

const get = (o, path) => path.reduce((x, k) => x[k], o);
const put = (o, path, v) => { get(o, path.slice(0, -1))[path.at(-1)] = v; };
/** Every change is a list of [path, new value]. `merge`: edits with the same key become one undo step. */
export class History {
  constructor(project, onChange, max = 2000) { this.p = project; this.on = onChange; this.max = max; this.done = []; this.undone = []; }
  edit(label, changes, merge = null) {
    changes = changes.filter(([path, v]) => get(this.p, path) !== v); if (!changes.length) return;
    const list = changes.map(([path, to]) => ({ path, from: get(this.p, path), to })), top = this.done.at(-1);
    if (merge !== null && top?.merge === merge && !this.undone.length) {
      for (const c of list) { const same = top.list.find((x) => x.path.join() === c.path.join()); same ? (same.to = c.to) : top.list.push(c); } top.label = label;
    } else { this.done.push({ label, list, merge }); if (this.done.length > this.max) this.done.shift(); }
    this.undone = []; for (const c of list) { put(this.p, c.path, c.to); this.on(c.path); }
  }
  undo() { const e = this.done.pop(); if (!e) return null; for (const c of [...e.list].reverse()) { put(this.p, c.path, c.from); this.on(c.path); } this.undone.push(e); e.merge = null; return e.label; }
  redo() { const e = this.undone.pop(); if (!e) return null; for (const c of e.list) { put(this.p, c.path, c.to); this.on(c.path); } this.done.push(e); return e.label; }
}

// ---------- autosave: IndexedDB in this browser ----------
const open = () => new Promise((ok, no) => { const r = indexedDB.open("system-breaker", 1); r.onupgradeneeded = () => { r.result.createObjectStore("project"); r.result.createObjectStore("samples"); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function tx(stores, mode, f) { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction(stores, mode); let out; f(t, (v) => (out = v)); t.oncomplete = () => ok(out); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } }
export const saveProject = (p) => tx(["project"], "readwrite", (t) => t.objectStore("project").put(JSON.parse(JSON.stringify(p)), "current"));
export const saveSample = (id, s) => tx(["samples"], "readwrite", (t) => t.objectStore("samples").put(s, id));
/** -> {project, samples: Map}; samples no track uses any more are deleted here, when no undo can need them. */
export function restore() {
  return tx(["project", "samples"], "readwrite", (t, out) => {
    const samples = new Map(), r = t.objectStore("project").get("current");
    r.onsuccess = () => {
      const project = r.result ?? null, used = new Set(project?.tracks?.map((x) => x.sample)); out({ project, samples });
      const c = t.objectStore("samples").openCursor(); c.onsuccess = () => { const cur = c.result; if (!cur) return; used.has(cur.key) ? samples.set(cur.key, cur.value) : project && cur.delete(); cur.continue(); };
    };
  });
}
