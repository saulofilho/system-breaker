# SYSTEM BREAKER: plan

A complete music studio in a desktop browser: 16 tracks, synths, drums, sampler, song, mixer, export, and a
GENERATE button that writes a whole track. Nothing to install, no account, no server.

The starting point is MY-DAW 1.9 by David Amo, an app for Miyoo handhelds. We take the *scope* as a yardstick, from its
public product page. We do not copy its name, screens, texts, presets, demo songs or style data.

- **Platform:** desktop browsers (Chrome, Edge, Firefox, Safari), window from 1280 x 720. No phone layout.
- **Language:** interface, code and docs in English.
- **Preview:** `launch.json` "system-breaker", port **9433**, serves `docs/`. Mood board in `docs/moodboard/`.
- **Stack:** C++17 core compiled to WebAssembly, plain JS modules and Cellframe for the interface, no framework.

## The look: text mode

Chosen by the user on 2026-12-25: the look of our own **Cellframe** kit. The whole studio is one text screen of
160 x 45 cells, scaled to the window. No page scroll, no icons, no pictures. Every part is a box with a name in its edge.

- **Cellframe draws** frames, rules, buttons, radios, fields and windows. It is copied into `docs/vendor/cellframe/`.
- **Live layers draw what moves** (pattern, meters, curves): plain cells placed on the same grid, only changed cells are
  written. Redrawing whole Cellframe boxes on every step would drop focus and waste time.
- **Curves and meters are painted cells**, filled in eighths, so rows meet without gaps at any font size.
- **Five themes:** Night shift (ours: blue night, lamp, heater, television, kitchen light) and the four Cellframe themes.
  Four family colours: drums, bass, synths, pads.

| you see | it means |
|---|---|
| `▂▂` `▅▅` `██` | velocity |
| `██²` `██³` ... `██⁸` | ratchet |
| `?█` | chance under 100 %, or a condition |
| `‹█` `›█` | early, late |
| `██*` | locked knobs |
| `██━██` | tie |
| `··` | off |
| dim row and `m` | mute |
| inverted cell | cursor |

The line above the keys always says the current step in words. Rooms that need more space (piano roll, sample editor,
timeline) open full screen in the same grid; dialogs are Cellframe windows.

The mood board is this screen and it plays: pattern, mixer, track knobs, GENERATE, mutate, undo and themes work on a
small Web Audio stand-in. The SAMPLE box shows the pattern really rendered offline. SONG is only a drawing. The first
look, a block of flats, is kept in `docs/moodboard/tower/` for reference.

## What "complete" means

| area | version 1.0 |
|---|---|
| Tracks | 16, each mono or poly (4 voices), 32 voices in total, any engine on any track |
| Patterns | 64 per project, 1 to 128 steps per track (polymeter) |
| Step | note or chord, velocity, tie, probability, condition (1:2, fill...), ratchet, microtiming, 4 parameter locks |
| Drum engines | kick, snare, hat, clap, percussion (6 oscillators and noise) |
| Synth engines | analog, acid, FM (4 operators), wavetable, harmonic, modal, supersaw, keys, string ensemble, chip |
| Sample engines | sampler (one-shot, loop, slices), granular |
| Per track | drive, 3-band EQ, chorus, 2 LFOs, 2 envelopes, arpeggiator, sends |
| Master | reverb, delay, compressor with sidechain, tape, limiter |
| Editing | piano roll with scales, multi-select, copy and paste, unlimited undo within a memory cap |
| GENERATE | 10 styles, seed shown, lock tracks, mutate, compare A/B, "write a song" |
| Sample editor | trim, fades, normalise, reverse, pitch, stretch, fit to tempo, slice by hand or by hits, record from the mic |
| Song | pattern rows and a timeline with audio lanes, mutes and automation |
| Live | mutes, scenes that switch on the bar, two XY effect pads, record the performance |
| Export | WAV 16/24/32f mix and stems, MIDI file, project file |
| In and out | MIDI keyboards and clock where the browser has Web MIDI; computer keyboard always |

Not in 1.0: phones, plugins (VST/AU), accounts, cloud, collaboration, syncing two computers.

## Architecture

```
main thread                    AudioWorklet (one)               Workers
interface (text cells)    -->  core.wasm: sequencer, voices, -> export: same core.wasm, offline
project store, undo       <--  mixer, effects                   analysis: hits, pitch, stretch
        |                      telemetry ~30/s
   IndexedDB / files
```

1. **The sequencer runs inside the core, counted in samples.** The interface can freeze and the beat holds.
2. **One command list.** Every edit is a small command `{do, undo}`; it changes the project and goes to the core by
   `postMessage`. Undo, autosave and tests all use the same list.
3. **One WASM module on one thread.** GitHub Pages cannot send the headers that `SharedArrayBuffer` needs, so the design
   does not depend on it.
4. **Export is the same core** run faster than real time in a worker, so the file is what you heard. Random choices
   (probability, noise) come from a stored seed.
5. **No allocation while audio runs.** Voices, delay lines and a sample pool are reserved at start. Default sample pool
   128 MB, shown in the interface.
6. **Parameters live in one JSON table** that generates the C++ header, the panels, the lock menu and the docs.
7. **Projects are versioned.** Every old version keeps a migration and a test file. Autosave to IndexedDB, plus a
   `.breaker` file (zip with JSON and WAVs), because browsers may clear storage.

### Taken from ACID ENGINEER

The original stays as it is. Phase 1 took the ladder, the state-variable filter, the parameter generator, the WASM
build without a runtime and the native against WASM test, rewritten without libm so both builds match bit by bit.
Phase 3 wrote its ten engines new, without libm. Phase 4 wrote its effects new as well.

### Does it fit in the CPU? Measured before phase 1

`node tools/budget.mjs` runs 16 separate copies of the ACID ENGINEER core. It is heavier than the design, which shares
one reverb and one delay. Apple M2 Pro, Node 26, 48 kHz, share of one 2.67 ms block:

| case | mean | p99 |
|---|---|---|
| 16 tracks, 16 voices, no effects | 8 % | 10 % |
| 16 tracks, 16 voices, chorus and reverb on every track | 11 % | 13 % |
| 16 tracks, 64 voices, wavetable, effects | 21 % | 48 % |
| 16 tracks, 64 voices, harmonic (the heaviest), effects | 40 % | 50 % |

One run on a fast machine, in Node and not in a browser. A slower laptop is still to be measured (phase 1).
**Budget for 1.0: the busiest demo stays under 50 % p99 on the M2 Pro.** Past the limit, the core drops voices, never
the beat.

## Phases

Each phase ends usable, with tests green and the README updated.

0. **Plan, mood board, CPU measure.** This document. *Done 2026-12-25.*
1. **The pattern plays.** Multitrack core, sample-accurate sequencer, 4 drum engines, acid, analog and sampler, volume,
   pan, mute, solo. The 16 x 32 grid with mouse and keyboard. Undo and autosave from the first day.
   *Done when:* a 16-track pattern plays for 10 minutes with no dropout while the window is resized; native and WASM
   renders match. *Done 2026-12-25: 10 minutes in
   Chrome with 2,377 resizes, 0 dropouts, at most 3.1 % of the audio time (`node tools/longrun.mjs 10`, M2 Pro).*
2. **Every step detail.** Velocity, ties, probability, conditions, ratchets, microtiming, locks, polymeter to 128 steps,
   64 patterns, multi-select, copy and paste, piano roll, arpeggiator.
   *Done when:* a test reads the exact sample of every hit for each feature. *Done 2026-12-25
   (`tests/sequencer.test.mjs`; the screen is checked by `tools/ui.mjs`).*
3. **All the engines.** FM, wavetable, harmonic, modal, supersaw, keys, ensemble, percussion, granular, chip. Synth
   panel, LFOs, envelopes, preset browser, 150 presets of our own.
   *Done when:* no engine is over its share of the budget, all presets are level-matched and none clips. *Done 2026-12-25: 16 tracks on one
   engine with everything ringing and 4 modulators take at most 14 % p99 (harmonic) of the audio time, for a share of
   40 % (`tools/load.mjs`, M2 Pro, in Node). Presets sit within 1 dB of each other, except those with
   sharp peaks (mostly drums and plucks), which a peak limit holds lower (`tests/presets.test.mjs`). Not yet judged by ear.*
4. **The mixer.** EQ, drive, chorus, sends, sidechain, tape, limiter, meters.
   *Done when:* the limiter holds -1 dBFS on every demo. *Done 2026-12-25: it holds -1 dBFS (sample peaks) on the demo
   and with every knob at random at 44.1, 48, 96 and 192 kHz (`tests/effects.test.mjs`). It looks 2 ms ahead, so all sound
   leaves 95 samples later. Every effect on 16 tracks takes about 2 % more of the audio time (`tools/mixload.mjs`, M2 Pro). Not yet
   judged by ear. A filter per track was left out: the engines that need one have their own.*
5. **GENERATE.** Ten styles as rules plus a seed: house, techno, hypnotic, acid, minimal, electro, breaks, trance, chip,
   dub. Mutate, lock, compare, write a song. Same seed, same music, for ever.
   *Done when:* 1,000 seeds per style pass the checks (kick where the style wants it, notes in key, no silent track, no
   clipping) and the user likes at least 7 of 10 by ear. *Built 2026-12-25: 10,000 seeds, four bars of each rendered, pass
   the checks (`tools/seeds.mjs 1000`). The user's ear has not judged it yet, so the phase is not closed. The song is written and played from any part;
   editing it by hand stays in phase 7.*
6. **The sample editor.** Import, mic recording, all edits without touching the original, slices, granular source,
   sort a folder of samples by sound and build a kit from it.
   *Done when:* cut, stretch and slice land on the right sample in tests; a 60 s file edits without a visible wait. *Done 2026-12-25: slices keep
   their exact sample at every stretch tested. In Chrome, with the pattern playing, 60 s take 0.02 to 0.27 s to edit, off the
   page and with no dropout. The microphone was tested with a tone in its place, not with a real one, and the sorting of a
   folder only with sounds made here.*
7. **Song and export.** Rows, timeline, audio lanes, automation, WAV, stems, MIDI file, project file.
   *Done when:* the stems add up to the mix with the master effects off; a 4-minute song exports in under a minute. *Done 2026-12-26:
   the stems and the mix without the master differ by less than one part in a million (`tests/song.test.mjs`); 4 minutes with
   all stems take 14 s (M2 Pro, in Node). In Chrome, one minute of a song with 4 audio lanes and 8 drawn knobs, exported
   three times meanwhile, had 0 dropouts. Not yet judged by ear; the microphone was tested with a tone made by the page.*
8. **Live and MIDI.** Scenes, XY pads, performance recording, Web MIDI notes, knobs and clock.
   *Done 2026-12-26: a recorded performance with scenes, rests, fills and chance plays back as a song with the same bits
   (`tests/live.test.mjs`). A clock with 3 ms of jitter is followed within a tenth of a step. In Chrome the clock sent had no
   tick more than 0.12 ms from the mean, by the times handed to Web MIDI. MIDI was tested with pretended devices only, and
   nothing was judged by ear.*
9. **Release 1.0.** Six demo songs, guided tour, manual, shortcut sheet, offline install as a desktop web app, landing
   page, share image, checks in Chrome, Firefox and Safari.
   *First part done 2026-12-26: tour, manual, shortcut sheet, offline install, front page and share image. In Chrome the studio
   opens, plays and exports with the server off, and a new version waits for the old one to close. In WebKit, Safari's engine,
   it plays, generates, exports and saves. To do: the six demo songs, which wait for the user's ear, and a check in Firefox and
   in Safari itself.*

Order matters: 1 to 4 make an instrument, 5 makes it fun, 6 and 7 make it a studio. After phase 5 it is worth showing.

## Desktop interface

- One window, no page scroll: transport, pattern, track, GENERATE, mixer, sample and song all in view.
- `Space` play, arrows move, `Enter` toggle, `1`-`4` ratchet, `-` `=` velocity, `P` probability, `M` mute, `S` solo,
  `Y` tie, `G` generate, `T` mutate, `U` or `Cmd/Ctrl+Z` undo, `F1` help, `F2` theme. Letter keys play notes in keyboard mode.
- Drag to paint, right-click for step details, drop WAVs on a track.
- Everything reachable by keyboard. A step is never told by colour alone. Reduced motion is respected.

## Risks

| risk | answer |
|---|---|
| It is a big project | every phase ends in something that plays; phases 6 to 8 can swap places |
| GENERATE sounds random | few styles done well, checked by rules and then by ear; the user's ear decides |
| Safari and Firefox lack Web MIDI or folder access | feature check, computer keyboard and normal file dialogs as the fallback |
| Storage cleared by the browser | ask for persistent storage, remind to save the project file |
| Stretching sounds poor | WSOLA for drums and loops first; phase vocoder only if tests by ear ask for it |
| Text gets too small | below 1280 px wide the screen scrolls instead of shrinking; big rooms open full screen |
| A font without the block glyphs | Cellframe checks that every glyph is one cell wide; ship a font if a system fails |
| Style and sample rights | rules written by us, sounds made by our own engines, no transcribed songs |

## The name

SYSTEM BREAKER, chosen by the user on 2026-12-25 (the working title was Sixteen Floors, from the first look). A quick
web search that day found no music software with this name; it was not a trademark search.
