// The guided tour: a strip over the top bar. Each step waits until you have really done it. At the end your work can go back to how it was.
const W = 130;
export function guide(C) {
  const { P, H, audio, live, say, sp, pad, room } = C, el = document.getElementById("tour"), S = { on: false }; let i = 0, was = null, mark = null, seen = false, ticked = 0, timer = 0;
  const music = () => JSON.stringify([P.pats[C.pat()]?.steps]), sounds = () => JSON.stringify(P.tracks.map((t) => [t.engine, t.p, t.m])), song = () => JSON.stringify(P.song), count = () => H.done.length, visit = (f) => () => { if (f()) seen = true; return seen && !f(); };
  const STEPS = [
    ["Press play", "Press Space, or click Play. Sixteen tracks play at once, one on each row, read from left to right.", "Nothing here can go wrong: every change can be undone, and the end of the tour can put everything back.", null, () => audio.playing],
    ["Write a step", "Click an empty place in the pattern, or go there with the arrows and press Enter. Drag to write more.", "A tall block is loud, a low one is soft. The line at the bottom says every step in words.", music, (m) => music() !== m],
    ["Turn a knob", "The box on the right is the sound of the chosen track. Drag any of its bars to the left or right.", "By keyboard: Tab until that box is marked, up and down to choose, left and right to turn.", sounds, (m) => sounds() !== m],
    ["Try other sounds", "Press B. The arrows try sounds on this track while everything plays. Enter keeps one, Escape goes back.", "There are 150, in six groups. Any track can hold any of them.", null, visit(() => C.at("browsing"))],
    ["Mix", "Press X. Each column is a track, the master is on the far right. Drag a bar or a fader, then press Escape.", "DELAY and REVERB send a track into the echo and the room that all tracks share.", null, visit(() => C.at("mixing"))],
    ["Let it write", "Press G, choose a style with up and down, and press Enter. It writes new music into this pattern.", "Do it as often as you like. The seed is its number: the same number always gives the same music.", () => JSON.stringify(P.gen), (m) => C.at("writing") && JSON.stringify(P.gen) !== m],
    ["Take it back", "Press U. It takes back the last thing you did, whatever it was. R does it again.", "The list of what you did is in the PROJECT box.", null, () => H.undone.length > 0],
    ["Make a whole song", "Still in GENERATE, press W. It takes this pattern and writes an intro, builds, a break and an ending from it.", "If you left the room, G brings you back to it.", song, (m) => song() !== m],
    ["Hear the song", "Press Escape, then A. The parts go from left to right. Space plays from the cursor.", "If the pattern is still playing, Space stops it first. Press it again to hear the song.", null, () => C.at("arranging") && audio.playing && audio.tele?.row >= 0],
    ["Play it live", "Stop with Space, press Escape, then Q. The letters beside the track names take tracks out and bring them back.", "Space plays the pattern again. Take a few tracks out, then press M to bring all of them back.", null, visit(() => C.at("performing") && live.count() > 0)],
    ["Take it with you", "Press Escape, then O. From here the music leaves as WAV, as one file per track, as MIDI, or as a project file.", "Your work is also saved in this browser as you go, but browsers can clear that. The project file is yours.", null, () => C.at("exporting")],
  ], changed = () => JSON.stringify(P) !== was;
  const button = (id, t) => `<button type="button" data-do="${id}">[ ${t} ]</button>`;
  function draw() {
    const end = i >= STEPS.length, [t, a, b] = end ? ["That is the tour", "F1 shows every key, and the manual has the rest. F3 starts the tour again.", changed() ? "You changed things on the way. Keep them, or put your work back to how it was?" : "Nothing in your work was changed."] : STEPS[i];
    const bar = end ? (changed() ? button("keep", "Keep them") + " " + button("back", "Put it back") : button("keep", "Close")) : ticked ? "" : button("skip", "Skip") + " " + button("end", "End"), wide = bar.replace(/<[^>]+>/g, "").length, head = end ? "" : `${i + 1} of ${STEPS.length}  `;
    el.innerHTML = `<div>${sp("tb", ` ${head}${t}${ticked ? "  ✓ done" : ""}`.padEnd(W - wide - 1))}${bar} </div><div>${pad(" " + a, W)}</div><div>${sp("td", pad(" " + b, W))}</div>`;
  }
  const begin = () => { ticked = 0; seen = false; mark = STEPS[i]?.[3]?.() ?? null; draw(); }, next = () => { i++; begin(); };
  function look() { if (!S.on || i >= STEPS.length) return; if (ticked) { if (Date.now() - ticked > 900) next(); } else if (STEPS[i][4](mark)) { ticked = Date.now(); draw(); } }
  S.start = () => { if (S.on) return S.skip(); room(null); S.on = true; i = 0; was = JSON.stringify(P); el.hidden = false; begin(); clearInterval(timer); timer = setInterval(look, 120); say("The tour is in the bar at the top. F3 skips a step."); };
  S.skip = () => (i >= STEPS.length ? close() : next());
  const close = () => { S.on = false; el.hidden = true; clearInterval(timer); };
  const finish = () => { if (i < STEPS.length && changed()) { i = STEPS.length; return begin(); } close(); say("F3 starts the tour again."); };
  const back = async () => { if (audio.playing) await C.toggle(); live.clear(); C.whole("back to before the tour", JSON.parse(was)); close(); room(null); say("Your work is as it was before the tour."); };
  el.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; ({ skip: S.skip, end: finish, keep: () => { close(); say("Kept. F3 starts the tour again."); }, back })[b.dataset.do](); C.focus(); });
  S.step = () => i; return S;
}
