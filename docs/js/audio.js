// Between the project and the core. One core plays in the AudioWorklet; a second, silent one draws single hits.
import { WHEN, ARP } from "./project.js"; import { knobOf, pointsOf, clipsOf } from "./song.js";
const cond = (w) => { const i = WHEN.indexOf(w ?? "always"); if (i < 3) return Math.max(0, i); const [a, b] = w.split(":"); return +b * 8 + +a; };
const here = (p) => new URL(p, import.meta.url);
export class Audio {
  constructor(engines, bytes, mod, fx) { this.bpm = 128; this.fx = fx; this.mod = mod; this.engines = engines; this.bytes = bytes; this.ctx = null; this.node = null; this.playing = false; this.tele = null; this.queue = []; this.peaks = new Float32Array(16); this.load = 0; this.out = [0, 0]; this.down = [1, 1, 1]; this.pv = null; this.pvSample = null; this.trail = []; }
  /** Needs a click or key press. `send` posts the whole project once the core exists. */
  async start(full) {
    this.starting ??= (async () => {
      const ctx = new AudioContext({ latencyHint: "interactive" }); await ctx.audioWorklet.addModule(here("worklet.js"));
      const node = new AudioWorkletNode(ctx, "breaker", { numberOfInputs: 0, outputChannelCount: [2] });
      const ready = new Promise((ok, no) => { node.onprocessorerror = () => no(new Error("the sound core stopped")); node.port.onmessage = (e) => (e.data.ready ? ok() : this.receive(e.data)); });
      node.port.postMessage({ init: this.bytes }); await ready; this.ctx = ctx; this.node = node; full(); node.connect(ctx.destination);
    })().catch((e) => { this.starting = null; throw e; });
    await this.starting; if (this.ctx.state !== "running") await this.ctx.resume();
  }
  receive(m) { if (m.full !== undefined) return this.onfull?.(m.full); if (m.notes) return this.onnotes?.(m); this.tele = m; this.trail.push(...m.steps); if (this.trail.length > 64) this.trail.splice(0, this.trail.length - 64); if (m.moves) this.onmoves?.(m.moves); this.ontick?.(); if (m.steps.length) { this.begun = true; this.songAt ??= m.steps[0][1]; } m.out.forEach((p, i) => (this.out[i] = Math.max(this.out[i], p))); m.down.forEach((d, i) => (this.down[i] = Math.min(this.down[i], d))); this.queue.push(...m.steps); m.peaks.forEach((p, k) => (this.peaks[k] = Math.max(this.peaks[k], p))); this.load += (m.load - this.load) * 0.1; }
  send(...cmds) { for (const c of cmds) if (c[0] === "tempo") this.bpm = c[1]; this.node?.port.postMessage(cmds); }
  /** A sample travels in pieces, so a long one never holds up the sound. s: { data, rate, marks } or null. */
  sample(k, s) {
    const p = this.node?.port, n = s?.data.length ?? 0; if (!p) return; p.postMessage({ begin: { k, n } });
    for (let at = 0; at < n; at += 65536) { const data = s.data.slice(at, at + 65536); p.postMessage({ chunk: { k, at, data } }, [data.buffer]); }
    p.postMessage({ end: { k, n, rate: s?.rate ?? 48000 } }); this.send(...this.sliceCmds(k, s?.marks));
  }
  /** The same for the audio lanes: up to 32 sounds, mono or stereo. */
  source(i, s) {
    const p = this.node?.port, n = s?.data.length ?? 0; if (!p) return; p.postMessage({ begin: { source: true, k: i, n, stereo: !!s?.right } });
    [s?.data, s?.right].forEach((d, side) => { for (let at = 0; d && at < n; at += 65536) { const data = d.slice(at, at + 65536); p.postMessage({ chunk: { source: true, k: i, at: at + side * n, data } }, [data.buffer]); } });
    p.postMessage({ end: { source: true, k: i, n, rate: s?.rate ?? 48000 } });
  }
  sliceCmds(k, marks) { return marks?.length ? [...[0, ...marks].map((m, i) => ["slice", k, i, m]), ["slices", k, marks.length + 1]] : [["slices", k, 0]]; }
  get step() { return 15 / this.bpm; }                          // seconds
  /** The moment of the sound clock that is heard at a time of performance.now(), and the other way round. */
  heardAt(ms) { const t = this.ctx.getOutputTimestamp?.(); return t?.performanceTime > 0 ? t.contextTime + (ms - t.performanceTime) / 1000 : this.ctx.currentTime - (this.ctx.outputLatency || 0) + (ms - performance.now()) / 1000; }
  whenHeard(time) { return performance.now() + (time - this.heardAt(performance.now())) * 1000; }
  /** Steps since the beginning: what is being made now, or what was heard at a time. Null when nothing plays. */
  place(ms) { const m = this.tele; if (!this.playing || !m || !(m.place >= 0)) return null; return m.place + ((ms === undefined ? this.ctx.currentTime : this.heardAt(ms)) - m.at) / this.step; }
  /** { step, pat } of the pattern that was heard at a time, step with its fraction. */
  spot(ms) { if (!this.playing) return null; const t = this.heardAt(ms), s = this.trail.findLast((x) => x[1] <= t + this.step / 2 && x[0] >= 0); return s ? { step: s[0] + (t - s[1]) / this.step, pat: s[2] } : null; }
  play(seed = (Math.random() * 2 ** 32) >>> 0) { this.trail = []; if (this.tele) this.tele.place = -1; this.queue = []; this.playing = true; this.begun = false; this.send(["seed", seed], ["play"]); }
  /** Plays the song from one of its rows to the end, once. */
  playSong(from = 0) { this.trail = []; if (this.tele) this.tele.place = -1; this.queue = []; this.playing = true; this.begun = false; this.songAt = null; if (this.tele) this.tele.row = from; this.send(["seed", this.seedOf()], ["song_play", from]); }
  /** True once the song has ended and its last step has been heard. */
  get over() { return this.playing && this.begun && this.tele?.row === -2 && !this.queue.length; }
  /** The song came to its end by itself: what still sounds rings out. */
  ended() { this.playing = false; this.queue = []; }
  rowCmds(P) { return [["song", P.song.length], ...P.song.map((r, i) => ["song_row", i, r.pat, r.bars, (r.mute ?? []).reduce((m, k) => m | (1 << k), 0) >>> 0, +!!r.plain, +!!r.on])]; }
  laneCmds(P) { return P.lanes.map((l, i) => ["lane", i, l.level, l.pan, +l.mute, +l.solo, l.echo, l.room]); }
  /** Knobs drawn along the song. One the engine does not have now waits, unheard. */
  autoCmds(P) { const out = [["autos", 0]]; let n = 0; for (const key of P.autos) { const q = knobOf(key, P.tracks, this.engines, this.fx), pts = pointsOf(P.song, key); if (!q?.p || !pts.length) continue; out.push(["auto", n, q.kind, q.k, q.index], ...pts.map(([s, v]) => ["point", n, s, v])); n++; } return [...out, ["autos", n]]; }
  /** where(id) -> {slot, rate} of a clip's sound in the core, or null while it is not there. */
  clipCmds(P, where) { const l = clipsOf(P.song).flatMap((c) => { const w = where(c.id); return w ? [["clip", c.lane, w.slot, c.pos, Math.round(c.from * w.rate), Math.round(c.len * w.rate), 10 ** (c.gain / 20), c.fin, c.fout]] : []; }); return [["clips", 0], ...l.map(([f, ...a], i) => [f, i, ...a]), ["clips", l.length]]; }
  /** The song's luck is always the same, so the export is what was heard. */
  seedOf() { return 1; }
  stop() { this.playing = false; this.queue = []; this.send(["stop"]); }
  /** [step, time, pattern, row of the song or -1] of the steps whose sound has reached the speakers. */
  due() { const o = [], t = this.ctx.currentTime - (this.ctx.outputLatency || 0); while (this.queue.length && this.queue[0][1] <= t) o.push(this.queue.shift()); return o; }
  trackCmds(t, k) { const e = this.engines.findIndex((x) => x.id === t.engine); return [["engine", k, e], ...this.engines[e].params.map((p, i) => ["param", k, i, t.p[p.id]]), ...this.modCmds(t, k), ["trim", k, t.trim]]; }
  modCmds(t, k) {
    const e = this.engines.find((x) => x.id === t.engine), to = (id) => (id === "pitch" ? 8 : id === "volume" ? 9 : e.params.findIndex((p) => p.id === id));
    return [...t.m.lfo.map((l, i) => { const r = this.mod.rates[l.rate]; return ["lfo", k, i, l.shape, r.steps ? 1 : 0, r.steps ?? r.hz, +l.retrig, to(l.to), l.amt]; }), ...t.m.env.map((v, i) => ["env", k, i, v.a, v.d, to(v.to), v.amt])];
  }
  stripCmds(t, k) { return this.fx.strip.map((p, i) => ["strip", k, i, t.fx[p.id]]); }
  masterCmds(P) { return this.fx.master.map((p, i) => ["master", i, P.master[p.id]]); }
  arpCmd(t, k) { return ["arp", k, t.arp, ARP.every[t.every][1], t.oct]; }
  stepCmds(eng, i, k, s, c) {
    if (!c) return [["step", i, k, s, 0, 0, 0, 0, 0, 0, 0, 100, 0, 1, 0]];
    const out = [["step", i, k, s, c.n.length, c.n[0], c.n[1] ?? 0, c.n[2] ?? 0, c.n[3] ?? 0, c.v, +!!c.tie, c.ch ?? 100, cond(c.when), c.r ?? 1, (c.m ?? 0) / 100]];
    if (c.l) eng.params.forEach((p, j) => p.id in c.l && out.push(["lock", i, k, s, j, c.l[p.id]])); return out;
  }
  patCmds(P, i) {
    const q = P.pats[i], out = [["clear", i]]; if (!q) return out;
    q.steps.forEach((row, k) => { const e = this.engines.find((x) => x.id === P.tracks[k].engine); out.push(["length", i, k, q.len[k]]); row.forEach((c, s) => c && out.push(...this.stepCmds(e, i, k, s, c))); }); return out;
  }
  /** Peaks of one hit of a track, `cols` columns over `ms`. */
  hit(t, k, note, sample, cols, ms) {
    if (!this.pv) { this.pv = new WebAssembly.Instance(new WebAssembly.Module(this.bytes), {}).exports; this.pv._initialize?.(); this.pv.sb_init(48000); }
    const x = this.pv, key = sample?.data ?? null; x.sb_stop(); for (let i = 0; i < 2; i++) x.sb_process(128);
    if ((t.engine === "sampler" || t.engine === "grain") && this.pvSample !== key) { const n = Math.min(sample?.data.length ?? 0, x.sb_sample_max()), at = x.sb_sample_begin(0, Math.max(1, n)); if (n) new Float32Array(x.memory.buffer, at, n).set(sample.data.subarray(0, n)); x.sb_sample_end(0, n, sample?.rate ?? 48000); this.pvSample = key; }
    for (const [f, , ...a] of this.sliceCmds(0, sample?.marks)) x["sb_" + f](0, ...a);
    for (const [f, , ...a] of this.trackCmds(t, 0)) x["sb_" + f](0, ...a);
    x.sb_mix(0, 0.84, 0.5, 0, 0); x.sb_trigger(0, 0.85, note);
    const out = new Float32Array(cols), blocks = Math.ceil((ms * 48) / 128);
    for (let b = 0; b < blocks; b++) { x.sb_process(128); const d = new Float32Array(x.memory.buffer, x.sb_left(), 128); for (let i = 0; i < 128; i++) { const c = Math.floor(((b * 128 + i) * cols) / (blocks * 128)); out[c] = Math.max(out[c], Math.abs(d[i])); } }
    return out;
  }
}
