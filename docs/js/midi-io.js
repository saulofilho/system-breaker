// MIDI while playing: reading messages, what a controller is tied to, following a clock, sending notes and a clock. No DOM and no Web MIDI here: times are in milliseconds.
/** -> {type, ch, a, b} or null. Notes with velocity 0 are note offs, as MIDI has it. */
export function parse(d) {
  if (!d?.length) return null; const s = d[0]; if (s >= 0xf0) return { type: { 0xf8: "clock", 0xfa: "start", 0xfb: "continue", 0xfc: "stop" }[s] ?? "other", ch: -1, a: 0, b: 0 };
  const type = { 8: "off", 9: d[2] ? "on" : "off", 11: "cc", 12: "program", 14: "bend" }[s >> 4]; if (s < 0x80 || !type || d.length < (type === "program" ? 2 : 3)) return null;
  return type === "bend" ? { type, ch: s & 15, a: 0, b: ((d[1] | (d[2] << 7)) - 8192) / (d[2] >= 64 ? 8191 : 8192) } : { type, ch: s & 15, a: d[1] & 127, b: (d[2] ?? 0) & 127 };
}
/** The name of a control: "cc 3 74" or "note 10 36", channels from 1. */
export const nameOf = (m) => (m.type === "cc" ? `cc ${m.ch + 1} ${m.a}` : m.type === "on" || m.type === "off" ? `note ${m.ch + 1} ${m.a}` : null);
/** What a control may be tied to: a knob ("8.p.cutoff", "m.tape"), a knob of the chosen track ("cur.0".."cur.7", "cur.level", "cur.pan"), a pad ("pad.0.x"), or something done ("do.play", "scene.3", "rest.12"). */
export const isAction = (t) => /^(do\.(play|perform|fill)|scene\.\d+|rest\.\d+)$/.test(t);
export const isTarget = (t) => typeof t === "string" && t.length < 40 && (isAction(t) || /^(pad\.[01]\.[xy]|cur\.([0-7]|level|pan)|m\.\w+|\d{1,2}\.(level|pan|(p|fx)\.\w+))$/.test(t));
export const cleanMidi = (o) => ({ plays: o?.plays === "channels" ? "channels" : "chosen", follow: !!o?.follow, notes: !!o?.notes, clock: !!o?.clock, out: typeof o?.out === "string" ? o.out : "", exact: !!o?.exact, map: Object.fromEntries(Object.entries(o?.map && typeof o.map === "object" ? o.map : {}).filter(([k, v]) => /^(cc|note) (1[0-6]|[1-9]) (12[0-7]|1[01]\d|\d{1,2})$/.test(k) && isTarget(v)).slice(0, 128)) });

/** Keys that are down, with the sustain pedal: tells when a note really ends. */
export class Keys {
  constructor() { this.down = new Map(); this.kept = new Map(); this.pedal = new Set(); }
  on(ch, note, track) { const id = ch * 128 + note, was = this.down.get(id) ?? this.kept.get(id); this.kept.delete(id); this.down.set(id, track); return was === undefined ? null : [was, note]; }
  off(ch, note) { const id = ch * 128 + note, t = this.down.get(id); if (t === undefined) return null; this.down.delete(id); if (this.pedal.has(ch)) { this.kept.set(id, t); return null; } return [t, note]; }
  sustain(ch, on) { if (on) { this.pedal.add(ch); return []; } this.pedal.delete(ch); const o = []; for (const [id, t] of this.kept) if (id >> 7 === ch) { o.push([t, id & 127]); this.kept.delete(id); } return o; }
  clear() { const o = [...this.down, ...this.kept].map(([id, t]) => [t, id & 127]); this.down.clear(); this.kept.clear(); this.pedal.clear(); return o; }
}

/** Follows a MIDI clock, 24 ticks a beat. A straight line through the last ticks takes the jitter out. */
export class ClockIn {
  constructor() { this.reset(); }
  reset() { this.t = []; this.n = -1; this.running = false; }
  start() { this.t = []; this.n = -1; this.running = true; }
  stop() { this.running = false; }
  tick(ms) { const l = this.t.at(-1); if (l && ms - l[1] > 500) this.t = []; this.n++; this.t.push([this.n, ms]); if (this.t.length > 48) this.t.shift(); }
  line() { const t = this.t, k = t.length; if (k < 6) return null; let x = 0, y = 0; for (const [n, ms] of t) { x += n; y += ms; } x /= k; y /= k; let a = 0, b = 0; for (const [n, ms] of t) { a += (n - x) * (ms - y); b += (n - x) ** 2; } const slope = a / b; return slope > 0 ? { slope, at: y - x * slope } : null; }
  get bpm() { const l = this.line(); return l ? 2500 / l.slope : null; }
  /** Where the other machine is, in steps since its start. */
  place(ms) { const l = this.line(); return l ? (ms - l.at) / l.slope / 6 : null; }
  alive(ms) { return this.t.length > 0 && ms - this.t.at(-1)[1] < 500; }
  /** The tempo that keeps us together: its own, a little faster or slower while we are behind or ahead. */
  tempo(ms, ours) { const b = this.bpm; if (!b) return null; const off = ours === null || !this.running ? 0 : this.place(ms) - ours; return Math.min(240, Math.max(40, b * (1 + Math.min(0.12, Math.max(-0.12, off * 0.12))))); }
}
/** Sends a clock a little ahead of time, each tick with the moment it is due. */
export class ClockOut {
  constructor(send) { this.send = send; this.next = -1; }
  /** place: steps heard at `ms`; stepMs: how long a step is. */
  run(place, ms, stepMs, ahead = 60) { const due = (i) => ms + (i / 6 - place) * stepMs; if (this.next < 0) { this.next = Math.max(0, Math.ceil(place * 6 - 1e-6)); this.send([this.next ? 0xfb : 0xfa], Math.max(ms, due(this.next) - 1)); } while (due(this.next) < ms + ahead) this.send([0xf8], Math.max(ms, due(this.next++))); }
  stop(ms) { if (this.next >= 0) this.send([0xfc], ms); this.next = -1; }
}
/** Sends what the pattern plays: track 1 on channel 1, and so on. */
export class NotesOut {
  constructor(send) { this.send = send; this.on = []; }
  /** l: place, track, note, velocity, steps held, tied, six numbers each. when(place) -> ms. */
  play(l, when, stepMs) {
    for (let i = 0; i + 5 < l.length; i += 6) {
      const [pos, k, note, vel, hold, tie] = l.subarray ? l.subarray(i, i + 6) : l.slice(i, i + 6), t = when(pos), end = t + (hold > 0 ? hold + 0.02 : 0.8) * stepMs, same = this.on.find((x) => x.k === k && x.note === note);
      if (same) { if (tie && same.end >= t - 5) { same.end = end; continue; } this.send([0x80 | k, note, 0], Math.min(same.end, t - 0.5)); this.on.splice(this.on.indexOf(same), 1); }
      this.send([0x90 | k, note, Math.max(1, Math.min(127, Math.round(vel * 127)))], t); this.on.push({ k, note, end });
    }
  }
  flush(ms, ahead = 30) { this.on = this.on.filter((x) => { if (x.end > ms + ahead) return true; this.send([0x80 | x.k, x.note, 0], Math.max(ms, x.end)); return false; }); }
  stop(ms) { for (const x of this.on) this.send([0x80 | x.k, x.note, 0], ms); this.on = []; }
}
