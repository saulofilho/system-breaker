import test from "node:test"; import assert from "node:assert/strict";
import { presets, CATEGORIES } from "../docs/js/presets.js"; import { TRIMS } from "../docs/js/trims.js"; import { measure, TARGET, CAP, samples } from "../tools/presets.mjs"; import { readFileSync } from "node:fs";
const { engines, mod } = JSON.parse(readFileSync(new URL("../docs/js/params.json", import.meta.url))), list = presets(engines, mod);
test("150 presets, every name once, every value in range, every engine used", () => {
  assert.equal(list.length, 150); assert.equal(new Set(list.map((p) => p.name)).size, 150); assert.equal(new Set(list.map((p) => p.engine)).size, engines.length); assert.deepEqual(Object.keys(TRIMS).sort(), list.map((p) => p.name).sort());
  for (const p of list) {
    const e = engines.find((x) => x.id === p.engine), to = ["off", "pitch", "volume", ...e.params.map((q) => q.id)]; assert.ok(p.name.length <= 15 && CATEGORIES.includes(p.cat), p.name);
    for (const q of e.params) assert.ok(p.p[q.id] >= q.min && p.p[q.id] <= q.max, `${p.name} ${q.id}: ${p.p[q.id]}`);
    for (const l of p.m.lfo) assert.ok(l.shape >= 0 && l.rate >= 0 && to.includes(l.to) && Math.abs(l.amt) <= 1, `${p.name} LFO ${JSON.stringify(l)}`);
    for (const v of p.m.env) assert.ok(v.a >= mod.attack.min && v.a <= mod.attack.max && v.d >= mod.decay.min && v.d <= mod.decay.max && to.includes(v.to) && Math.abs(v.amt) <= 1, `${p.name} ENV ${JSON.stringify(v)}`);
    assert.ok(p.sample === null || samples.has(p.sample), p.name); assert.equal(["sampler", "grain"].includes(p.engine), p.sample !== null, p.name);
  }
});
test("all presets are equally loud, or held by the peak limit, and none clips", () => {
  let quiet = 0; for (const p of list) { const m = measure(p, p.trim); assert.equal(m.bad, 0, p.name); assert.ok(m.peak <= CAP * 1.02, `${p.name} peak ${m.peak}`); assert.ok(Math.abs(m.loud - TARGET) < 1 || m.peak > CAP * 0.97, `${p.name}: ${m.loud.toFixed(1)} dB, peak ${m.peak.toFixed(3)}`); assert.ok(m.loud > -33, `${p.name} is too quiet: ${m.loud.toFixed(1)}`); if (m.loud < -26) quiet++; }
  assert.ok(quiet < 20, quiet + " presets far under the rest");
});
