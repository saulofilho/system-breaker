// Runs the C++ core. Messages in: {init: bytes}, then lists of [function, ...arguments], and samples as {begin}, {chunk}..., {end}. Telemetry out, about 47 times a second.
const now = globalThis.performance?.now ? () => performance.now() : () => Date.now(), EVERY = 8;
class Breaker extends AudioWorkletProcessor {
  constructor() { super(); this.x = null; this.room = []; this.wait = []; this.n = 0; this.busy = 0; this.steps = []; this.seen = 0; this.logs = false; this.out = [0, 0]; this.scope = new Float32Array(128 * EVERY); this.port.onmessage = (e) => (e.data.init ? this.init(e.data.init) : this.x ? this.take(e.data) : this.wait.push(e.data)); }
  init(bytes) { const x = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports; x._initialize?.(); x.sb_init(sampleRate); this.x = x; this.wait.forEach((m) => this.take(m)); this.wait = []; this.port.postMessage({ ready: true }); }
  take(m) {
    const x = this.x;
    if (m.begin) { const { k, n, source, stereo } = m.begin, i = source ? 16 + k : k; this.room[i] = source ? n && x.sb_source_begin(k, n, +stereo) : x.sb_sample_begin(k, Math.max(1, n)); if (!this.room[i] && (n || !source)) this.port.postMessage({ full: i }); if (source && !n) x.sb_source_begin(k, 0, 0); return; }
    if (m.chunk) { const { at, data, source } = m.chunk, i = source ? 16 + m.chunk.k : m.chunk.k; if (this.room[i]) new Float32Array(x.memory.buffer, this.room[i] + at * 4, data.length).set(data); return; }
    if (m.end) { if (m.end.source) x.sb_source_end(m.end.k, m.end.n, m.end.rate); else x.sb_sample_end(m.end.k, m.end.n, m.end.rate); return; }
    for (const [f, ...a] of m) { x["sb_" + f](...a); if (f === "log") this.logs = a[0] > 0; }
  }
  process(_, [out]) {
    const x = this.x; if (!x) return true;
    const t = now(), n = out[0].length; x.sb_process(n);
    const l = new Float32Array(x.memory.buffer, x.sb_left(), n), r = new Float32Array(x.memory.buffer, x.sb_right(), n);
    out[0].set(l); (out[1] ?? out[0]).set(r); this.scope.set(l, this.n * 128); for (let i = 0; i < n; i++) { const a = Math.abs(l[i]), b = Math.abs(r[i]); if (a > this.out[0]) this.out[0] = a; if (b > this.out[1]) this.out[1] = b; }
    const c = x.sb_step_count(); if (c !== this.seen) { this.seen = c; this.steps.push([x.sb_step_now(), currentTime + Math.max(0, x.sb_step_offset()) / sampleRate, x.sb_pattern_now(), x.sb_row()]); }
    if (this.logs) { const m = x.sb_log_take(); if (m) this.port.postMessage({ notes: new Float32Array(x.memory.buffer, x.sb_log_at(), m * 6).slice(), place: x.sb_place(), at: currentTime + n / sampleRate }); }   // for MIDI out, at once
    this.busy += now() - t;
    if (++this.n === EVERY) {
      const moved = x.sb_moves_take();
      this.port.postMessage({ place: x.sb_place(), at: currentTime + n / sampleRate, moves: moved ? new Float32Array(x.memory.buffer, x.sb_moves_at(), moved * 3).slice() : null, steps: this.steps, peaks: Array.from({ length: 16 }, (_, k) => x.sb_peak(k)), out: this.out, down: [0, 1, 2].map((i) => x.sb_down(i)), lanes: [0, 1, 2, 3].map((i) => x.sb_lane_peak(i)), voices: x.sb_voices(), row: x.sb_row(), load: this.busy / ((EVERY * 128 * 1000) / sampleRate), scope: this.scope.slice() });
      this.n = 0; this.out = [0, 0]; this.busy = 0; this.steps = [];
    }
    return true;
  }
}
registerProcessor("breaker", Breaker);
// Listens to the microphone and hands over what it hears, in one channel.
registerProcessor("recorder", class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; this.told = false; }
  process([input]) { const c = input.length; if (!c) return true; if (!this.told) { this.told = true; this.port.postMessage({ from: currentTime }); } for (let i = 0; i < input[0].length; i++) { let v = 0; for (let j = 0; j < c; j++) v += input[j][i]; this.buf[this.n++] = v / c; if (this.n === 2048) { this.port.postMessage(this.buf); this.n = 0; } } return true; }
});
