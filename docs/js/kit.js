// Listens to short sounds and says what they are, by sound alone: file names are not read. Then picks a drum kit from them.
export const KINDS = ["KICK", "SNARE", "CLAP", "HAT", "OPEN HAT", "TOM", "PERC", "OTHER"];
const N = 2048, cos = new Float64Array(N / 2), sin = new Float64Array(N / 2); for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / N); sin[i] = Math.sin((2 * Math.PI * i) / N); }
function power(x, at) {
  const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) { let j = 0; for (let b = 1, r = N >> 1; b < N; b <<= 1, r >>= 1) if (i & b) j |= r; re[j] = (x[at + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); }
  for (let s = 2; s <= N; s <<= 1) for (let i = 0; i < N; i += s) for (let k = 0; k < s / 2; k++) { const c = cos[(k * N) / s], d = -sin[(k * N) / s], a = i + k, b = a + s / 2, r = re[b] * c - im[b] * d, m = re[b] * d + im[b] * c; re[b] = re[a] - r; im[b] = im[a] - m; re[a] += r; im[a] += m; }
  return Float64Array.from({ length: N / 2 }, (_, i) => re[i] ** 2 + im[i] ** 2);
}
/** What can be measured: length (s until 40 dB down), low, high (shares of power), bright (Hz), noisy (0 a tone, 1 noise), pitch (Hz), bursts (hits in the first 60 ms). Null: silence. */
export function features(data, rate) {
  let top = 0; const most = Math.min(data.length, rate * 6); for (let i = 0; i < most; i++) top = Math.max(top, Math.abs(data[i])); if (top < 1e-4) return null;
  let a = 0; while (Math.abs(data[a]) < top * 0.05) a++; const hop = Math.round(rate * 0.004), env = []; for (let i = a; i < most; i += hop) { let m = 0; for (let j = i; j < Math.min(most, i + hop); j++) m = Math.max(m, Math.abs(data[j])); env.push(m); }
  const peak = Math.max(...env.slice(0, 40)), end = env.findLastIndex((v) => v > peak * 0.01), half = env.findLastIndex((v) => v > peak * 0.1);
  const p = new Float64Array(N / 2), frames = Math.max(1, Math.min(10, Math.ceil((half * hop) / (N / 2)))); for (let f = 0; f < frames; f++) power(x(data, a, f), 0).forEach((v, i) => (p[i] += v));
  const hz = rate / N; let all = 0, low = 0, high = 0, sum = 0, best = 1, logs = 0, lin = 0, cnt = 0; for (let i = 1; i < N / 2; i++) { const f = i * hz, v = p[i]; all += v; sum += v * f; if (f < 160) low += v; if (f > 5000) high += v; if (v > p[best]) best = i; if (f > 300 && f < 9000) { logs += Math.log(v + 1e-12 * top); lin += v; cnt++; } }
  let near = 0; for (let i = Math.max(1, best - 3); i <= best + 3; i++) near += p[i];
  let bursts = 0; for (let i = 1; i < Math.min(16, env.length - 1); i++) if (env[i] > env[i - 1] * 1.35 && env[i] >= env[i + 1] && env[i] > peak * 0.35) bursts++;
  return { length: (end * hop) / rate, body: (half * hop) / rate, low: low / all, high: high / all, bright: sum / all, noisy: Math.min(1, Math.exp(logs / cnt) / (lin / cnt + 1e-15) / 0.56), pitch: best * hz, tone: near / all, bursts, seconds: data.length / rate };
}
const x = (d, a, f) => d.subarray(a + (f * N) / 2, a + (f * N) / 2 + N);
/** Which of KINDS it is, as an index. */
export function kindOf(f) {
  if (!f || f.length > 2.6 || (f.seconds > 4 && f.length > 1.5)) return 7;
  if (f.pitch < 130 && (f.low > 0.45 || (f.bright < 400 && f.pitch < 75))) return f.pitch > 72 ? 5 : 0;
  if ((f.high > 0.55 && (f.noisy < 0.45 || f.high > 0.97)) || (f.noisy > 0.6 && f.length < 0.04)) return f.length > 0.17 ? 4 : 3;
  if (f.noisy > 0.25) return (f.bursts >= 2 && f.high < 0.4) || (f.pitch > 700 && f.bright < 4500 && f.length < 0.6) ? 2 : 1;
  if (f.pitch < 300 && f.noisy < 0.12 && f.high < 0.05) return 5;
  if (f.noisy > 0.12 && f.pitch < 320) return 1;
  return 6;
}
/** Which kinds a track of the kit takes, best first. */
export const WANTS = { kick: [0, 5], snare: [1, 2], clap: [2, 1], hat: [3, 4], open: [4, 3], perc: [6, 5], tom: [5, 6], shaker: [3, 4, 6] };
/** One sound per part, not twice the same while there are others. `turn` 0, 1, 2... gives other choices. -> index into kinds, or -1 */
export function pickKit(kinds, partsWanted, turn = 0) {
  const used = new Set(); return partsWanted.map((part) => { for (const k of WANTS[part] ?? []) { const l = kinds.map((q, i) => (q === k ? i : -1)).filter((i) => i >= 0), free = l.filter((i) => !used.has(i)), from = free.length ? free : []; if (from.length) { const i = from[turn % from.length]; used.add(i); return i; } } return -1; });
}
