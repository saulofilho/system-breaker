// The mixer's effects, measured in the sound: how much, when, how long, and never over the ceiling.
import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
const u = (p) => new URL("../" + p, import.meta.url), mod = new WebAssembly.Module(readFileSync(u("docs/wasm/breaker.wasm"))), { engines, strip, master } = JSON.parse(readFileSync(u("docs/js/params.json"))), N = 128, CEIL = 0.8912510;
const S = (id) => strip.findIndex((p) => p.id === id), M = (id) => master.findIndex((p) => p.id === id), E = (id) => engines.findIndex((e) => e.id === id), dB = (x) => 20 * Math.log10(x);
function rig(sr = 48000) {
  const x = new WebAssembly.Instance(mod, {}).exports; x._initialize?.(); x.sb_init(sr); x.sb_tempo(120); let skip = x.sb_latency();
  const r = { x, sr, strip: (k, o) => { for (const i in o) x.sb_strip(k, S(i), o[i]); }, master: (o) => { for (const i in o) x.sb_master(M(i), o[i]); },
    play(k, data, vel = 0.8) { x.sb_engine(k, E("sampler")); new Float32Array(x.memory.buffer, x.sb_sample_begin(k), data.length).set(data); x.sb_sample_end(k, data.length, sr); x.sb_param(k, 5, 10); x.sb_trigger(k, vel, 60); skip = x.sb_latency(); },
    run(s) { if (skip) { x.sb_process(skip); skip = 0; } const n = Math.ceil((s * sr) / N), l = new Float32Array(n * N), rr = new Float32Array(n * N); for (let b = 0; b < n; b++) { x.sb_process(N); l.set(new Float32Array(x.memory.buffer, x.sb_left(), N), b * N); rr.set(new Float32Array(x.memory.buffer, x.sb_right(), N), b * N); } return [l, rr]; } };
  return r;
}
const sine = (f, s = 1, a = 0.2, sr = 48000) => Float32Array.from({ length: s * sr }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / sr));
const amp = (d, f, from = 0.3, len = 0.5, sr = 48000) => { let a = 0, b = 0; const s = Math.floor(from * sr), n = Math.floor(len * sr); for (let i = 0; i < n; i++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n), p = (2 * Math.PI * f * i) / sr; a += d[s + i] * w * Math.cos(p); b += d[s + i] * w * Math.sin(p); } return (4 * Math.hypot(a, b)) / n; };
const rms = (d, a, b, sr = 48000) => { let s = 0; const i = Math.floor(a * sr), j = Math.floor(b * sr); for (let k = i; k < j; k++) s += d[k] * d[k]; return Math.sqrt(s / (j - i)); };
const tone = (f, set, mset = {}, a) => { const r = rig(); r.strip(0, set); r.master(mset); r.run(0.1); r.play(0, sine(f, 1, a)); return r.run(0.9); };

test("EQ: each band gives what its knob says where it works, and leaves the others alone", () => {
  for (const [band, f, far] of [["low", 40, 3000], ["mid", 1000, 60], ["high", 15000, 400]]) for (const g of [-12, 12]) {
    const d = (h) => dB(amp(tone(h, { [band]: g })[0], h) / amp(tone(h, {})[0], h)); assert.ok(Math.abs(d(f) - g) < 1.2, `${band} ${g} dB at ${f} Hz: ${d(f).toFixed(2)}`); assert.ok(Math.abs(d(far)) < 0.5, `${band} ${g} dB at ${far} Hz: ${d(far).toFixed(2)}`);
  }
  const m = (h) => dB(amp(tone(h, { mid: 12, midf: 4000 })[0], h) / amp(tone(h, {})[0], h)); assert.ok(m(4000) > 11.5 && m(500) < 1.5, "MID FREQ moves the bell");
});
test("drive adds harmonics and keeps the level", () => { const a = tone(200, {}, {}, 1)[0], b = tone(200, { drive: 0.8 }, {}, 1)[0], h = dB(amp(b, 600) / amp(b, 200)), g = dB(rms(b, 0.3, 0.8) / rms(a, 0.3, 0.8)); assert.ok(amp(a, 600) < 1e-4); assert.ok(h > -20, "third harmonic " + h); assert.ok(Math.abs(g) < 4, "louder by " + g); });
test("chorus makes one sound two, and both sides keep the level", () => { const [l, r] = tone(500, { chorus: 1 }), [a] = tone(500, {}); let d = 0; for (let i = 20000; i < 40000; i++) d = Math.max(d, Math.abs(l[i] - r[i])); assert.ok(d > 0.01, "sides differ by " + d); for (const x of [l, r]) assert.ok(Math.abs(dB(rms(x, 0.1, 0.9) / rms(a, 0.1, 0.9))) < 4); });
test("effects turned back to zero leave the sound bit for bit as it was", () => {
  const go = (used) => { const r = rig(); if (used) { r.strip(0, { drive: 1, low: 9, mid: -9, high: 9, chorus: 1 }); r.master({ glue: 1, tape: 1, wobble: 1, gain: 6 }); } r.run(0.2); r.strip(0, { drive: 0, low: 0, mid: 0, high: 0, chorus: 0 }); r.master({ glue: 0, tape: 0, wobble: 0, gain: 0 }); r.run(1); r.play(0, sine(300)); return r.run(0.5)[0]; };
  const a = go(true), b = go(false); let n = 0; a.forEach((v, i) => (n += v !== b[i])); assert.equal(n, 0, n + " samples differ");
});

for (const [i, [name, steps]] of master[0].choices.map((c, i) => [c, master[0].steps[i]]).entries()) test(`delay ${name}: repeats land on time, from side to side, and fade as FEEDBACK says`, () => {
  const r = rig(), click = sine(1000, 0.01, 0.5), step = 6000 * steps; r.strip(0, { echo: 1 }); r.master({ time: i, again: 0.5, etone: 16000, elevel: 1, rlevel: 0 }); r.run(0.1); r.play(0, click); const [l, rr] = r.run((step * 4.5) / 48000), dry = rms(l, 0, 0.002);
  assert.ok(dry > 0.01, "dry " + dry); const peakIn = (d, at) => { let m = 0, w = 0; for (let j = Math.max(0, Math.floor(at - step / 3)); j < at + step / 3; j++) if (Math.abs(d[j]) > m) m = Math.abs(d[j]); for (let j = Math.max(0, Math.floor(at - step / 3)); !w; j++) if (Math.abs(d[j]) > m / 2) w = j; return [m, w - at]; };
  const on = peakIn(l, 0)[1], e = [1, 2, 3, 4].map((n) => { const [a, da] = peakIn(l, n * step), [b, db] = peakIn(rr, n * step), left = n % 2 === 1; assert.ok((left ? a : b) > 20 * (left ? b : a) + 1e-9, `repeat ${n} is on one side`); assert.ok(Math.abs((left ? da : db) - on) <= 4, `repeat ${n} is ${(left ? da : db) - on} samples off`); return left ? a : b; });
  assert.ok(Math.abs(e[2] / e[0] - 0.5) < 0.12, "one round trip leaves half: " + (e[2] / e[0]).toFixed(2));
});
test("a tempo change bends the delay to the new time without a click", () => { const r = rig(); r.strip(0, { echo: 1 }); r.master({ time: 2, again: 0.9, elevel: 1 }); r.run(0.1); r.play(0, sine(200, 1)); r.run(1); r.x.sb_tempo(150); const [l] = r.run(1); let j = 0; for (let i = 1; i < l.length; i++) j = Math.max(j, Math.abs(l[i] - l[i - 1])); assert.ok(j < 0.03, "jump " + j); });

for (const T of [0.5, 2, 6]) test(`reverb: DECAY ${T} s falls 60 dB in about that time, wide and without ringing`, () => {
  const r = rig(), burst = Float32Array.from({ length: 2400 }, (_, i) => Math.sin(i * (0.03 + i * 0.00003)) * 0.9); r.strip(0, { room: 1 }); r.master({ decay: T, rtone: 16000, rlevel: 1, elevel: 0 }); r.run(0.1); r.play(0, burst); const [l, rr] = r.run(0.3 + T * 0.75), a = dB(rms(l, 0.2, 0.3)), at = 0.2 + T * 0.5, b = dB(rms(l, at, at + 0.1)), t60 = (-60 * (at - 0.2)) / (b - a);
  assert.ok(Math.abs(t60 / T - 1) < 0.2, `measured ${t60.toFixed(2)} s`); let s = 0, x = 0, y = 0; for (let i = 9600; i < 14400; i++) { s += l[i] * rr[i]; x += l[i] ** 2; y += rr[i] ** 2; } assert.ok(Math.abs(s / Math.sqrt(x * y)) < 0.4, "the sides are different"); assert.ok(a > -50, "you can hear it: " + a.toFixed(1));
});
test("tails end: afterwards the output is really zero", () => { const r = rig(); r.strip(0, { room: 1, echo: 1, chorus: 1 }); r.master({ decay: 0.4, again: 0.2 }); r.run(0.1); r.play(0, sine(300, 0.1)); r.run(9); const [l, q] = r.run(0.2); assert.ok(l.every((v) => v === 0) && q.every((v) => v === 0)); });

test("duck: the key pushes the track down and lets it back, muted or not, and is not pushed itself", () => {
  const go = (mute, amount) => { const r = rig(); r.master({ key: 3, release: 0.2 }); r.strip(5, { duck: amount }); r.strip(3, { duck: 1 }); r.x.sb_mix(3, 0.8, 0.5, mute, 0); r.run(0.1); r.play(5, sine(1000, 2)); r.run(0.3); r.play(3, sine(60, 0.05, 0.9)); return r.run(0.9)[0]; };
  const free = go(1, 0), full = go(1, 1), half = go(1, 0.5), at = (d, t) => amp(d, 1000, t, 0.02) / amp(free, 1000, t, 0.02);
  assert.ok(at(full, 0.02) < 0.05, "down to " + at(full, 0.02)); assert.ok(Math.abs(at(half, 0.02) - 0.5) < 0.06); assert.ok(at(full, 0.14) > 0.2 && at(full, 0.14) < 0.95, "on its way back: " + at(full, 0.14)); assert.ok(at(full, 0.7) > 0.97, "back: " + at(full, 0.7)); assert.ok(amp(go(0, 0), 60, 0, 0.05) > 0.05, "the key sounds");
});
test("compressor: loud and quiet come closer, and a mix at its usual level keeps it", () => {
  const go = (a, glue) => dB(rms(tone(300, {}, { glue }, a)[0], 0.4, 0.8)), before = go(0.9, 0) - go(0.09, 0), after = go(0.9, 1) - go(0.09, 1); assert.ok(Math.abs(before - 20) < 0.5); assert.ok(after < 15 && after > 5, "20 dB became " + after.toFixed(1)); assert.ok(Math.abs(go(0.9, 1) - go(0.9, 0)) < 3, "the loud one moved " + (go(0.9, 1) - go(0.9, 0)).toFixed(1));
});
test("tape: warmer, wobbling as told, about as loud", () => { const a = tone(400, {}, {}, 0.6)[0], b = tone(400, {}, { tape: 1 }, 0.6)[0], w = tone(400, {}, { wobble: 1 }, 0.6)[0]; assert.ok(amp(b, 1200) > 20 * amp(a, 1200)); assert.ok(Math.abs(dB(amp(b, 400) / amp(a, 400))) < 3.5, "louder by " + dB(amp(b, 400) / amp(a, 400))); assert.ok(amp(w, 400, 0.05, 0.8) < 0.98 * amp(a, 400, 0.05, 0.8), "the pitch moves"); });

test("the limiter does nothing under the ceiling, and holds it above", () => {
  const go = (gain, a) => { const r = rig(); r.master({ gain }); r.run(0.1); r.play(0, sine(220, 1, a), 1); return [r.run(0.9)[0], r.x.sb_down(1)]; }, [q, g0] = go(0, 0.5), [l, g1] = go(12, 1);
  assert.equal(g0, 1); let top = 0; for (const v of l) top = Math.max(top, Math.abs(v)); assert.ok(top <= CEIL && top > 0.85, "top " + top); assert.ok(g1 < 0.8); assert.ok(amp(l, 660) / amp(l, 220) < 0.03, "it turns down, it does not clip: " + amp(l, 660) / amp(l, 220)); assert.ok(q.length);
});
test("nothing passes -1 dBFS: every engine, every knob of the mixer at random, at four sample rates", () => {
  let s = 5; const R = () => (s = (s * 48271) % 2147483647) / 2147483647;
  for (const sr of [44100, 48000, 96000, 192000]) {
    const r = rig(sr); for (let k = 0; k < 16; k++) { r.play(k, Float32Array.from({ length: 9000 }, () => R() * 2 - 1), 1); r.x.sb_engine(k, k % engines.length); r.x.sb_mix(k, 1, R(), 0, 0); for (let i = 0; i < 32; i++) if (R() < 0.6) r.x.sb_step(0, k, i, 1, 30 + Math.floor(R() * 60), 0, 0, 0, 1, 0, 100, 0, 1, 0); } r.x.sb_play(); let over = 0;
    for (let i = 0; i < 60; i++) { for (let k = 0; k < 16; k++) { const j = Math.floor(R() * strip.length), p = strip[j]; r.x.sb_strip(k, j, R() < 0.5 ? p.max : R() < 0.5 ? p.min : p.min + R() * (p.max - p.min)); } const j = Math.floor(R() * master.length), p = master[j]; r.x.sb_master(j, R() < 0.5 ? p.max : R() < 0.3 ? p.min : p.min + R() * (p.max - p.min)); for (const d of r.run(0.1)) for (const v of d) if (!(Math.abs(v) <= CEIL)) over++; }
    assert.equal(over, 0, sr + " Hz");
  }
});
