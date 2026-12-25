// Runs the C++ core. Messages in: {init: bytes}, then lists of [function, ...arguments] and {sample}. Telemetry out, about 47 times a second.
const now = globalThis.performance?.now ? () => performance.now() : () => Date.now(), EVERY = 8;
class Breaker extends AudioWorkletProcessor {
  constructor() { super(); this.x = null; this.wait = []; this.n = 0; this.busy = 0; this.steps = []; this.seen = 0; this.out = [0, 0]; this.scope = new Float32Array(128 * EVERY); this.port.onmessage = (e) => (e.data.init ? this.init(e.data.init) : this.x ? this.take(e.data) : this.wait.push(e.data)); }
  init(bytes) { const x = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports; x._initialize?.(); x.sb_init(sampleRate); this.x = x; this.wait.forEach((m) => this.take(m)); this.wait = []; this.port.postMessage({ ready: true }); }
  take(m) {
    const x = this.x;
    if (m.sample) { const { k, data, rate } = m.sample, n = Math.min(data.length, x.sb_sample_max()); new Float32Array(x.memory.buffer, x.sb_sample_begin(k), n).set(data.subarray(0, n)); x.sb_sample_end(k, n, rate); return; }
    for (const [f, ...a] of m) x["sb_" + f](...a);
  }
  process(_, [out]) {
    const x = this.x; if (!x) return true;
    const t = now(), n = out[0].length; x.sb_process(n);
    const l = new Float32Array(x.memory.buffer, x.sb_left(), n), r = new Float32Array(x.memory.buffer, x.sb_right(), n);
    out[0].set(l); (out[1] ?? out[0]).set(r); this.scope.set(l, this.n * 128); for (let i = 0; i < n; i++) { const a = Math.abs(l[i]), b = Math.abs(r[i]); if (a > this.out[0]) this.out[0] = a; if (b > this.out[1]) this.out[1] = b; }
    const c = x.sb_step_count(); if (c !== this.seen) { this.seen = c; this.steps.push([x.sb_step_now(), currentTime + Math.max(0, x.sb_step_offset()) / sampleRate, x.sb_pattern_now(), x.sb_row()]); }
    this.busy += now() - t;
    if (++this.n === EVERY) {
      this.port.postMessage({ steps: this.steps, peaks: Array.from({ length: 16 }, (_, k) => x.sb_peak(k)), out: this.out, down: [0, 1, 2].map((i) => x.sb_down(i)), voices: x.sb_voices(), row: x.sb_row(), load: this.busy / ((EVERY * 128 * 1000) / sampleRate), scope: this.scope.slice() });
      this.n = 0; this.out = [0, 0]; this.busy = 0; this.steps = [];
    }
    return true;
  }
}
registerProcessor("breaker", Breaker);
