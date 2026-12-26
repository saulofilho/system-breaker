// Cooks edited samples away from the screen and the sound. In: {id, data, rate} once per original, then {key, id, cut, bpm}. Out: {key, data, marks, ratio}.
import { render } from "./sample.js"; const raws = new Map();
onmessage = ({ data: m }) => { if (m.data) { raws.set(m.id, m); return; } const s = raws.get(m.id), r = render(s.data, s.rate, m.cut, m.bpm); postMessage({ key: m.key, ...r }, [r.data.buffer]); };
