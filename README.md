# SYSTEM BREAKER

A music studio in text mode, for desktop browsers. 16 tracks, 32 steps, 7 sound engines and a mixer on one screen of
160 x 45 characters. The sound comes from a C++ core compiled to WebAssembly. No account, no server, nothing to install.

This is **phase 1** of [the plan](PLAN.md): the pattern plays.

![The studio: pattern, track, project, mixer and sample panels in text mode](docs/media/studio.png)

## Run it

```bash
python3 -m http.server 9433 --directory docs
```

Open <http://localhost:9433> and press Space. It needs a window about 1280 pixels wide or more.

## What works

- **Pattern:** 16 tracks x 32 steps. Click or drag to paint; arrows and Enter from the keyboard. Shift with the arrows
  changes a step's note.
- **Engines:** kick, snare, hat, clap, acid, analog (up to 4 voices) and sampler. Any engine on any track.
- **Sampler:** drop a WAV on a track, or press W. The first 10 seconds at 48 kHz are used, in mono.
- **Mixer:** level, pan, mute, solo and a meter per track.
- **Undo** for every change, with the list on screen. A drag is one step.
- **Autosave** in this browser, samples included.
- Five colour themes (F2). F1 shows every key.

Velocity can be heard and seen in the demo but not edited yet; that, ties, ratchets and probability are phase 2. Effects,
GENERATE, the sample editor and the song come later, so they are not on the screen.

## How it is built

| where | what |
|---|---|
| `core/` | the C++ core: sequencer, 32 voices, engines, mixer. No allocation, no libm |
| `docs/js/params.json` | every knob; makes the C++ header and the screen |
| `docs/js/worklet.js`, `audio.js` | the core in an AudioWorklet, and the bridge to it |
| `docs/js/project.js` | project data, undo, versions, autosave |
| `docs/play/` | the screen, drawn with [Cellframe](https://github.com/saulofilho/cellframe) |
| `docs/moodboard/` | the mood board, kept as it was |

The sequencer runs inside the core and counts samples, so a busy screen cannot move the beat. The core uses only
arithmetic that IEEE defines exactly, so the native and the WebAssembly builds give the same bits.

## Build and test

Needs Emscripten, a C++17 compiler, Python 3 and Node 22 or newer. The built `.wasm` is in the repository.

```bash
make
```

The tests compare native and WASM bit by bit, check that every step starts on its exact sample for 10 minutes at four
tempos, push every knob of every engine to its corners, and check undo, old projects and damaged projects.
`node tools/load.mjs` measures the CPU, `node tools/levels.mjs` the loudness of each engine, and
`node tools/longrun.mjs 10` plays for 10 minutes in Chrome while resizing the page and counts dropouts.
