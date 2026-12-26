// Runs one export away from the screen and the sound.
import { exportAudio, exportMidi } from "./bounce.js";
onmessage = ({ data: job }) => { try { postMessage({ done: job.kind === "midi" ? exportMidi(job) : exportAudio(job, (p) => postMessage({ progress: p })) }); } catch (e) { postMessage({ error: e.message }); } };
