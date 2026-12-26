// The live room: sixteen scenes, sixteen rests, two pads, and a performance that becomes a song. Nothing here changes the project until a performance ends.
import * as Song from "../js/song.js"; import { Performance, maskOf, listOf, EVERY, SCENES } from "../js/perform.js"; import { knobTitle } from "./arrange.js";
const W = 19, PW = 50, PH = 12, GAP = 6, AT = { scenes: 3, tracks: 10, pads: 16, go: 29 }, KEYS = "QWERTYUIASDFGHJK";
export function playing(C) {
  const { P, fx, engines, audio, edit, say, sp, fill, pad, two, clamp, rows, draw } = C, S = { on: false }; let real = 0, wish = 0, waits = -1, sel = 0, hand = 0, picking = null, pick = 0, perf = null, held = false; const pads = [{}, {}];
  const L = () => P.live, set = (o, label = "live settings") => edit(label, [[["live"], { ...L(), ...o }]]), title = (k) => knobTitle(k, P, engines, fx), knob = (k) => Song.knobOf(k, P.tracks, engines, fx), playedPat = () => C.now()?.pat ?? C.pat(), key = (i, ax) => L().pads[i][ax];
  const base = (k) => { const q = knob(k); if (!q?.p) return 0; const v = q.path.reduce((o, w) => o[w], P); return q.kind === 2 || q.kind === 3 ? v : clamp(C.toBar(q.p, v)); }, at = (i, ax) => pads[i][ax] ?? base(key(i, ax));
  const shown = (k, v) => { const q = knob(k); return !q?.p ? "not on this engine" : q.kind === 2 ? C.db(v).toFixed(1) + " dB" : q.kind === 3 ? String(Math.round((v - 0.5) * 100)) : k === "m.sweep" ? (Math.abs(v - 0.5) < 0.01 ? "open" : `${v < 0.5 ? "low" : "high"} pass ${Math.round(Math.abs(v - 0.5) * 200)} %`) : C.show(q.p, C.fromBar(q.p, v)); };
  function send(k, v) { const q = knob(k); if (!q?.p) return; const x = q.kind === 2 || q.kind === 3 ? v : C.fromBar(q.p, v), t = P.tracks[q.k]; audio.send(q.kind === 0 ? ["param", q.k, q.index, x] : q.kind === 1 ? ["strip", q.k, q.index, x] : q.kind === 4 ? ["master", q.index, x] : ["mix", q.k, q.kind === 2 ? x : t.level, q.kind === 3 ? x : t.pan, +t.mute, +t.solo]); }
  /** Tells the performance that a knob moved from `was` to v. */
  S.wrote = (k, v, was) => { const p = perf && audio.place(); if (p !== null && perf) perf.knob(k, Math.max(0, p ?? 0), v, was); };
  function move(i, ax, v) { const k = key(i, ax), was = at(i, ax); v = clamp(v); if (k === "m.sweep" && Math.abs(v - 0.5) < 0.02) v = 0.5; if (v === was && pads[i][ax] !== undefined) return; pads[i][ax] = v; send(k, v); S.wrote(k, v, was); draw(); }
  function home(i) { for (const ax of ["x", "y"]) if (pads[i][ax] !== undefined) { const k = key(i, ax), was = pads[i][ax], b = base(k); delete pads[i][ax]; send(k, b); S.wrote(k, b, was); } draw(); }
  const tellPad = (i) => say(`${title(key(i, "x"))}: ${shown(key(i, "x"), at(i, "x"))}   ${title(key(i, "y"))}: ${shown(key(i, "y"), at(i, "y"))}`);
  S.axis = (i, ax, v) => { move(i, ax, v); tellPad(i); };

  // ---------- scenes and rests ----------
  const store = (i) => { const l = [...L().scenes]; l[i] = { pat: playedPat(), rest: listOf(wish) }; set({ scenes: l }, `scene ${i + 1}`); sel = i; say(`Scene ${i + 1} is pattern ${l[i].pat + 1} with ${16 - l[i].rest.length} tracks playing.`); draw(); };
  S.launch = async (i) => { const s = L().scenes[i]; if (!s) return store(i); sel = i; if (!(await C.sound())) return; wish = maskOf(s.rest); audio.send(["scene", s.pat, wish, L().every]); C.setPat(s.pat); if (audio.playing) { waits = i; say(`Scene ${i + 1} starts on the next ${L().every === 1 ? "bar" : `group of ${L().every} bars`}.`); } else { real = wish; say(`Scene ${i + 1}. Space plays it.`); } draw(); };
  const rests = (mask) => { wish = mask >>> 0; audio.send(["rests", wish, +L().now]); if (!audio.playing) real = wish; draw(); };
  S.rest = (k) => { rests(wish ^ (1 << k)); say(`${P.tracks[k].name} ${(wish >>> k) & 1 ? "rests" : "plays"}${audio.playing ? (L().now ? "." : " from the next bar.") : "."}`); };
  S.clear = () => rests(0);
  S.rests = (k) => !!((real >>> k) & 1); S.count = () => listOf(real).length;
  const fromSong = () => { if (!P.song.length) return say("There is no song to take scenes from."); const seen = new Set(), l = []; for (const r of P.song) { const s = { pat: r.pat, rest: r.mute ?? [] }, id = JSON.stringify(s); if (!seen.has(id) && l.length < SCENES) { seen.add(id); l.push(s); } } set({ scenes: Array.from({ length: SCENES }, (_, i) => l[i] ?? null) }, "scenes from the song"); say(`${l.length} scenes, one for each different part of the song.`); draw(); };
  /** What the core did: place, kind, value. */
  S.took = (m) => { perf?.took(m); for (let i = 0; i < m.length; i += 3) { if (m[i + 1] === 0) waits = -1; if (m[i + 1] === 1) real = m[i + 2] >>> 0; } draw(); };
  S.cmds = () => { for (const i of [0, 1]) for (const ax of ["x", "y"]) if (pads[i][ax] !== undefined) send(key(i, ax), pads[i][ax]); return [["rests", wish, 1]]; };

  // ---------- the performance ----------
  S.perform = async () => { if (perf) return C.toggle(); if (audio.playing) await C.toggle(); if (!(await C.sound())) return; perf = new Performance(); for (const i of [0, 1]) for (const ax of ["x", "y"]) if (pads[i][ax] !== undefined) perf.knob(key(i, ax), 0, pads[i][ax], base(key(i, ax))); await C.toggle(true); say("Recording from the top. Space or P ends it."); draw(); };
  S.recording = () => !!perf;
  S.stopped = (end) => {
    waits = -1; real = wish; if (!perf) return; const q = perf; perf = null; say("Writing the performance down.");
    setTimeout(() => { const w = q.song(Math.max(1, end ?? 1)), had = P.song.length; edit("performance", [[["song"], w.song], [["autos"], w.autos]]); const n = Song.starts(w.song).at(-1) / 16; say(`${n} bars are now the song, in ${w.song.length} parts${w.autos.length ? ` with ${w.autos.length} lines` : ""}. A shows it${had ? ", U brings the old one back" : ""}.${w.left ? " It was too long to keep all of it." : ""}`); draw(); }, 150);   // the last word of the core is on its way
  };

  // ---------- drawing ----------
  const targets = () => { const k = C.cur(), t = P.tracks[k]; return [...fx.master.filter((p) => !p.choices && !p.step).map((p) => "m." + p.id), `${k}.level`, `${k}.pan`, ...fx.strip.map((p) => `${k}.fx.${p.id}`), ...engines.find((e) => e.id === t.engine).params.map((p) => `${k}.p.${p.id}`)]; };
  const GO = () => [["Space", audio.playing ? "Stop" : "Play", () => C.toggle()], ["P", perf ? "End the performance" : "Record a performance", () => S.perform()], ["N", "Keep as a scene", () => keep()], ["L", `Scenes: ${L().every} bar${L().every > 1 ? "s" : ""}`, () => every()], ["B", `Rests: ${L().now ? "at once" : "on the bar"}`, () => when()], ["M", "All play", () => all()]];
  const keep = () => store(L().scenes[sel] ? Math.max(0, L().scenes.findIndex((s) => !s)) : sel), every = () => { const e = EVERY[(EVERY.indexOf(L().every) + 1) % EVERY.length]; set({ every: e }); say(`Scenes start on every ${e === 1 ? "bar" : e + " bars"}.`); draw(); }, when = () => { set({ now: !L().now }); say(L().now ? "Rests begin on the next step." : "Rests wait for the next bar."); draw(); }, all = () => { rests(0); say("Every track plays."); };
  S.open = () => { picking = null; say("Live. The letters rest tracks, 1 to 8 start scenes. What you do here never changes your patterns."); draw(); };
  S.draw = () => {
    const now = C.now(), p = playedPat(), o = [], place = audio.place(), rec = perf ? Math.max(0, place ?? 0) * audio.step : 0;
    o.push(sp("hi", pad("LIVE", 6)) + sp("e", pad(`pattern ${p + 1}${now ? `, step ${now.step + 1}` : ""}   ${16 - listOf(real).length} of 16 tracks play`, 60)) + (perf ? sp("sel", ` REC ${Math.floor(rec / 60)}:${two(Math.floor(rec % 60))} `) + sp("ac", "  this becomes the song") : ""), "", sp("ac", pad("SCENES", W)) + sp("e", "1 to 8 start one, with Shift 9 to 16. An empty one keeps what plays now. Delete empties it. Shift+N takes them from the song."));
    for (let r = 0; r < 2; r++) { const l = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => r * 8 + c), sc = L().scenes, here = (i) => sc[i] && waits < 0 && audio.playing && sc[i].pat === p && maskOf(sc[i].rest) === real;
      o.push(l.map((i) => sp(waits === i ? "sel" : here(i) ? "inv ac" : i === sel ? "hi" : sc[i] ? "" : "q", pad(` ${i + 1}  ${sc[i] ? `P${two(sc[i].pat + 1)}${waits === i ? "  next" : ""}` : "empty"}`, W - 2)) + "  ").join(""), l.map((i) => " " + (sc[i] ? P.tracks.map((t, k) => (sc[i].rest.includes(k) ? sp("q", "·") : sp("f" + t.fam, "▆"))).join("") : sp("q", "·".repeat(16))) + "  ").join(""), ""); }
    o.push(sp("ac", pad("TRACKS", W)) + sp("e", "The letter rests a track or lets it play again. What it already plays rings out."));
    for (let r = 0; r < 2; r++) { const l = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => r * 8 + c), off = (k) => (real >>> k) & 1, to = (k) => (wish >>> k) & 1; o.push(l.map((k) => sp("ac", " " + KEYS[k]) + " " + sp(off(k) ? "off" : "inv f" + P.tracks[k].fam, pad(` ${P.tracks[k].name}`, W - 5)) + "  ").join(""), l.map((k) => { const n = Math.round(clamp(C.level(k)) * 8); return "   " + (off(k) !== to(k) ? sp("hi", pad(to(k) ? "rests next" : "plays next", W - 5)) : off(k) ? sp("q", pad("rests", W - 5)) : sp("f" + P.tracks[k].fam, "▂".repeat(n)) + " ".repeat(W - 5 - n)) + "  "; }).join("")); }
    o.push("");
    if (picking) { const T = targets(); o.push(sp("ac", pad(`WHAT MOVES PAD ${picking.i + 1} ${picking.ax === "x" ? "SIDEWAYS" : "UP AND DOWN"}`, 60)) + sp("e", "Arrows   Enter Choose   PgUp PgDn Other track   Esc")); for (let r = 0; r < PH; r++) o.push([0, 1, 2, 3].map((c) => { const i = c * PH + r; return T[i] ? sp(i === pick ? "sel" : "", pad(" " + title(T[i]), 30)) + " " : ""; }).join("")); }
    else {
      const name = (i) => sp(hand === i ? "sel" : "ac", ` PAD ${i + 1} `) + sp("e", pad(` ${title(key(i, "x"))} and ${title(key(i, "y"))}${L().pads[i].hold ? ", stays" : ""}`, PW - 7)); o.push(name(0) + " ".repeat(GAP) + name(1));
      const line = (i, r) => { const X = Math.min(PW - 1, Math.floor(at(i, "x") * PW)), Y = PH - 1 - Math.min(PH - 1, Math.floor(at(i, "y") * PH)), on = pads[i].x !== undefined || pads[i].y !== undefined, c = on ? "ac" : "e"; let s = ""; if (r === Y) s = sp(c, "─".repeat(X)) + sp(on ? "sel" : "hi", "■") + sp(c, "─".repeat(PW - 1 - X)); else { const d = (a, b) => Array.from({ length: b - a }, (_, j) => ((a + j) % 5 === 2 && r % 2 ? "·" : " ")).join(""); s = sp("q", d(0, X)) + sp(c, "│") + sp("q", d(X + 1, PW)); } return s; };
      const info = [sp("ac", "PADS"), ...[0, 1].flatMap((i) => ["x", "y"].map((ax) => sp("e", `${i + 1} ${ax === "x" ? "↔" : "↕"} `) + pad(title(key(i, ax)), 20) + sp("hi", shown(key(i, ax), at(i, ax)).padStart(16)))), "", sp("e", "Drag, or the arrows. , . other pad"), sp("e", "C V  choose what a pad moves"), sp("e", `X    ${L().pads[hand].hold ? "let it spring back" : "make it stay"}`), sp("e", "0    pads to rest   Z  fill"), "", ""];
      for (let r = 0; r < PH; r++) o.push(line(0, r) + " ".repeat(GAP) + line(1, r) + " ".repeat(GAP) + (info[r] ?? ""));
    }
    o.push("", GO().map(([k, l]) => sp("e", "[ ") + sp("ac", k) + " " + sp("hi", l) + sp("e", " ]")).join("  "), "", sp("e", pad("1-8 Scenes   Q-I, A-K Rests   Arrows Pad   Z Fill   [ ] Pattern   P Record   Cmd+Z Undo   Esc Back", 150)), "");
    rows("l-live", o);
  };

  // ---------- keys and pointer ----------
  S.key = (e, k, ar) => {
    if (picking) { const n = targets().length; if (ar) pick = clamp(pick + (ar[0] ? ar[0] * PH : -ar[1]), 0, n - 1); else if (k === "pageup" || k === "pagedown") { C.go((C.cur() + (k === "pageup" ? 1 : 15)) % 16); pick = Math.min(pick, targets().length - 1); say(P.tracks[C.cur()].name); } else if (k === "enter") choose(); else if (k === "escape") picking = null; else return false; draw(); return true; }
    if (ar) { const d = e.shiftKey ? 0.1 : 0.025, ax = ar[0] ? "x" : "y"; S.axis(hand, ax, at(hand, ax) + (ar[0] || ar[1]) * d); return true; }
    if (k === "[" || k === "]") { C.pattern(C.pat() + (k === "]" ? 1 : -1)); return true; } if (e.repeat) return true;
    const dig = /^Digit([1-8])$/.exec(e.code), t = /^Key([A-Z])$/.exec(e.code), track = t ? KEYS.indexOf(t[1]) : -1;
    if (dig) S.launch(+dig[1] - 1 + (e.shiftKey ? 8 : 0)); else if (track >= 0) S.rest(track); else if (k === " ") C.toggle(); else if (k === "p") S.perform(); else if (k === "n") e.shiftKey ? fromSong() : keep(); else if (k === "l") every(); else if (k === "b") when(); else if (k === "m") all();
    else if (k === "z") { audio.send(["fill", 1]); say("Fill, while Z is held."); } else if (k === "x") { const l = L().pads.map((q, i) => (i === hand ? { ...q, hold: !q.hold } : q)); set({ pads: l }); if (!l[hand].hold) home(hand); say(l[hand].hold ? `Pad ${hand + 1} stays where you leave it.` : `Pad ${hand + 1} springs back when you let go.`); }
    else if (k === "c" || k === "v") openPick(hand, k === "c" ? "x" : "y"); else if (k === "," || k === ".") { hand = 1 - hand; tellPad(hand); } else if (k === "0") { home(0); home(1); say("Both pads are at rest."); }
    else if (k === "delete" || k === "backspace") { if (L().scenes[sel]) { set({ scenes: L().scenes.map((s, i) => (i === sel ? null : s)) }, `scene ${sel + 1} emptied`); say(`Scene ${sel + 1} is empty. Cmd+Z brings it back.`); } } else return false; draw(); return true;
  };
  const openPick = (i, ax) => { picking = { i, ax }; pick = Math.max(0, targets().indexOf(key(i, ax))); draw(); say("Choose what this pad moves. PgUp and PgDn show the knobs of other tracks."); };
  const choose = () => { const k = targets()[pick], { i, ax } = picking; if (!k) return; home(i); set({ pads: L().pads.map((q, j) => (j === i ? { ...q, [ax]: k } : q)) }, `pad ${i + 1}`); picking = null; say(`Pad ${i + 1} moves ${title(k)}.`); draw(); };
  const place = (x, y) => { const x0 = hand * (PW + GAP); move(hand, "x", (x - x0) / PW); move(hand, "y", 1 - (y - AT.pads) / PH); tellPad(hand); };
  S.down = (x, y) => {
    const r = Math.floor(y), c = Math.floor(x / W); if (r === AT.go) { let q = 0; for (const [k, l, f] of GO()) { const n = k.length + l.length + 5; if (x >= q && x < q + n) { f(); break; } q += n + 2; } return false; }
    if (r >= AT.scenes && r < AT.tracks - 1 && c < 8 && (r - AT.scenes) % 3 < 2) { S.launch(Math.floor((r - AT.scenes) / 3) * 8 + c); return false; } if (r >= AT.tracks && r < AT.tracks + 4 && c < 8) { S.rest(Math.floor((r - AT.tracks) / 2) * 8 + c); return false; }
    if (picking) { const i = Math.floor(x / 31) * PH + r - AT.pads; if (r >= AT.pads && r < AT.pads + PH && targets()[i]) { pick = i; choose(); } return false; }
    if (r >= AT.pads - 1 && r < AT.pads + PH) { const i = x < PW ? 0 : x >= PW + GAP && x < PW * 2 + GAP ? 1 : -1; if (i < 0) return false; hand = i; if (r < AT.pads) { tellPad(i); draw(); return false; } held = true; place(x, y); return true; } return false;
  };
  S.move = (x, y) => held && place(x, y); S.up = () => { if (held && !L().pads[hand].hold) home(hand); held = false; };
  S.double = (x, y) => { const r = Math.floor(y); if (r === AT.pads - 1 && x < PW * 2 + GAP) { hand = x < PW ? 0 : 1; openPick(hand, "x"); } };
  return S;
}
