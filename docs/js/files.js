// Files made and read in the browser: WAV, ZIP (stored, not compressed) and the .breaker project file. No DOM.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n >>> 0; });
export function crc(bytes, c = 0) { c = ~c; for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
const text = (s) => new TextEncoder().encode(s);

/** Writes a WAV piece by piece. bits: 16 (with dither), 24 or 32 (float). */
export class Wav {
  constructor(rate, bits, channels = 2) { this.rate = rate; this.bits = bits; this.channels = channels; this.frames = 0; this.crc = 0; this.parts = []; this.seed = 1; }
  add(sides, n = sides[0].length, gain = 1) {
    const c = this.channels, w = this.bits / 8, out = new Uint8Array(n * c * w), v = new DataView(out.buffer); let o = 0, r = this.seed;
    const luck = () => (r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < n; i++) for (let j = 0; j < c; j++, o += w) {
      const x = sides[j][i] * gain; if (w === 4) { v.setFloat32(o, x, true); continue; } if (w === 2) { v.setInt16(o, Math.min(32767, Math.max(-32768, Math.round(x * 32768 + luck() - luck()))), true); continue; }
      const y = Math.min(8388607, Math.max(-8388608, Math.round(x * 8388608))); out[o] = y; out[o + 1] = y >> 8; out[o + 2] = y >> 16;
    }
    this.seed = r; this.frames += n; this.parts.push(out); if (this.parts.length > 200) this.parts = [new Blob(this.parts)]; this.crc = join(this.crc, crc(out), out.length); return this;
  }
  head() { const w = (this.channels * this.bits) / 8, size = this.frames * w, b = new Uint8Array(44), v = new DataView(b.buffer); b.set(text("RIFF")); v.setUint32(4, 36 + size, true); b.set(text("WAVEfmt "), 8); v.setUint32(16, 16, true); v.setUint16(20, this.bits === 32 ? 3 : 1, true); v.setUint16(22, this.channels, true); v.setUint32(24, this.rate, true); v.setUint32(28, this.rate * w, true); v.setUint16(32, w, true); v.setUint16(34, this.bits, true); b.set(text("data"), 36); v.setUint32(40, size, true); return b; }
  get size() { return 44 + (this.frames * this.channels * this.bits) / 8; }
  blob() { return new Blob([this.head(), ...this.parts], { type: "audio/wav" }); }
  entry(name) { const h = this.head(); return { name, size: this.size, crc: join(crc(h), this.crc, this.size - 44), parts: [h, ...this.parts] }; }
}
/** The CRC of two pieces from the CRC of each (after Mark Adler's crc32_combine), so a long file is only read once. */
function join(a, b, len) {
  if (!len) return a; const times = (m, v) => { let s = 0; for (let i = 0; v; v >>>= 1, i++) if (v & 1) s ^= m[i]; return s >>> 0; }, square = (m) => m.map((v) => times(m, v));
  let m = square(square([0xedb88320, ...Array.from({ length: 31 }, (_, i) => (1 << i) >>> 0)])); for (; len; len = Math.floor(len / 2)) { m = square(m); if (len % 2) a = times(m, a); } return (a ^ b) >>> 0;
}
/** entries: {name, bytes} or {name, size, crc, parts}. -> Blob */
export function zip(entries) {
  const parts = [], dir = []; let at = 0;
  for (const e of entries) {
    const name = text(e.name), size = e.size ?? e.bytes.length, sum = e.crc ?? crc(e.bytes), h = new Uint8Array(30 + name.length), v = new DataView(h.buffer), d = new Uint8Array(46 + name.length), w = new DataView(d.buffer);
    if (at + size > 0xf0000000) throw new Error("more than 4 GB");
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x800, true); v.setUint16(12, 0x5b99, true); v.setUint32(14, sum, true); v.setUint32(18, size, true); v.setUint32(22, size, true); v.setUint16(26, name.length, true); h.set(name, 30);
    w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x800, true); w.setUint16(14, 0x5b99, true); w.setUint32(16, sum, true); w.setUint32(20, size, true); w.setUint32(24, size, true); w.setUint16(28, name.length, true); w.setUint32(42, at, true); d.set(name, 46);
    parts.push(h, ...(e.parts ?? [e.bytes])); dir.push(d); at += h.length + size;
  }
  const n = dir.reduce((s, d) => s + d.length, 0), z = new Uint8Array(22), v = new DataView(z.buffer); v.setUint32(0, 0x06054b50, true); v.setUint16(8, dir.length, true); v.setUint16(10, dir.length, true); v.setUint32(12, n, true); v.setUint32(16, at, true);
  return new Blob([...parts, ...dir, z], { type: "application/zip" });
}
/** Reads a stored ZIP -> Map(name, bytes). Every length is checked: the file may be damaged. */
export function unzip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), bad = () => { throw new Error("not a project file, or a damaged one"); }; let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) if (--e < b.length - 66000) bad(); if (e < 0) bad();
  const out = new Map(); let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    if (p + 46 > b.length || v.getUint32(p, true) !== 0x02014b50) bad(); const size = v.getUint32(p + 24, true), n = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true); if (v.getUint16(p + 10, true)) throw new Error("a compressed ZIP: open the file as it was saved");
    if (at + 30 > b.length) bad(); const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true); if (from + size > b.length) bad(); const data = b.subarray(from, from + size); if (crc(data) !== v.getUint32(p + 16, true)) bad();
    out.set(new TextDecoder().decode(b.subarray(p + 46, p + 46 + n)), data); p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}
const floats = (bytes) => { const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), c = v.getUint16(22, true), rate = v.getUint32(24, true), n = Math.min(v.getUint32(40, true), bytes.length - 44); if (v.getUint16(20, true) !== 3 || v.getUint16(34, true) !== 32 || c < 1 || c > 2 || rate < 4000 || rate > 192000) throw new Error("a sample in it cannot be read"); const side = Array.from({ length: c }, () => new Float32Array(Math.floor(n / 4 / c))); for (let i = 0; i < side[0].length; i++) for (let j = 0; j < c; j++) { const x = v.getFloat32(44 + (i * c + j) * 4, true); side[j][i] = Number.isFinite(x) ? x : 0; } return { rate, data: side[0], ...(side[1] ? { right: side[1] } : {}) }; };
/** Every sample a project uses, in tracks, in the other slot and in the song. */
export const usedBy = (p) => new Set([...(p?.tracks ?? []), ...(p?.gen?.other?.tracks ?? [])].map((t) => t?.sample).concat((p?.song ?? []).flatMap((r) => (r?.clips ?? []).map((c) => c?.id))).filter(Boolean));
/** The .breaker file: a ZIP with project.json, samples.json and one float WAV per sample, bit by bit as it is. */
export function saveFile(P, samples) {
  const list = [...usedBy(P)].filter((id) => !id.startsWith("factory-") && samples.has(id)), about = list.map((id, i) => ({ id, name: samples.get(id).name, file: `samples/${i + 1}.wav` }));
  return zip([{ name: "project.json", bytes: text(JSON.stringify(P)) }, { name: "samples.json", bytes: text(JSON.stringify(about)) }, ...about.map(({ id, file }) => { const s = samples.get(id); return new Wav(Math.round(s.rate), 32, s.right ? 2 : 1).add(s.right ? [s.data, s.right] : [s.data]).entry(file); })]);
}
/** -> { project (not checked yet: give it to load()), samples: Map } */
export function openFile(bytes) {
  const z = unzip(bytes), read = (n) => { if (!z.has(n)) throw new Error("not a project file"); return JSON.parse(new TextDecoder().decode(z.get(n))); }, project = read("project.json"), samples = new Map();
  for (const s of read("samples.json")) if (typeof s?.id === "string" && !s.id.startsWith("factory-") && z.has(s.file)) samples.set(s.id, { name: String(s.name ?? "sample").slice(0, 80), ...floats(z.get(s.file)) }); return { project, samples };
}
