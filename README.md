# SYSTEM BREAKER

A music studio in text mode, for desktop browsers. 16 tracks, 64 patterns of up to 128 steps, 17 sound
engines, 150 presets, a sample editor, a mixer with effects and a generator that writes patterns and whole songs, on one screen of 160 x 45 characters. The sound comes from a C++ core compiled to WebAssembly. No account, no server, nothing to install.

This is **phase 6** of [the plan](PLAN.md): the sample editor.

![The studio: pattern, track, project, mixer and sample panels in text mode](docs/media/studio.png)

![The piano roll: a held note, a chord and their velocities](docs/media/roll.png)

![The sound browser: 150 presets in six groups, with the knobs of the one being tried](docs/media/sounds.png)

![The mixer: sixteen strips with drive, EQ, chorus, ducking and sends, and the master](docs/media/mixer.png)

![GENERATE: ten styles, the tracks one seed wrote, and a song built around them](docs/media/generate.png)

![The sample editor: the original in slices above, its settings and what really plays below](docs/media/sample.png)

## Run it

```bash
python3 -m http.server 9433 --directory docs
```

Open <http://localhost:9433> and press Space. It needs a window about 1280 pixels wide or more.

## What works

- **Patterns:** 64, with 1 to 128 steps per track, so tracks of different lengths run against each other. A pattern
  chosen while another plays starts on the next bar.
- **Steps:** up to 4 notes, velocity, chance, conditions (`1:2`, fill...), 1 to 8 hits, timing up to half a step early
  or late, ties that hold and glide, and up to 4 locked knobs that change one step only.
- **Editing:** click or drag to paint; select with Shift, then copy, cut, paste or change many steps at once.
- **Piano roll** (P): 9 scales, chords, drag right to hold a note, velocities below.
- **Arpeggiator** per track: 5 orders, 7 rates, 1 to 4 octaves. It runs for as long as the chord is tied.
- **Engines:** 17, any of them on any track. Drums: kick, snare, hat, clap, perc. Synths: acid, analog, FM (4 operators),
  wavetable, harmonic, modal, supersaw, keys, ensemble, chip. From a sample: sampler, granular.
- **Sounds** (B): 150 presets in six groups. The arrows try them on the track, Enter keeps one, Escape goes back.
- **Movement** (V): 2 LFOs and 2 envelopes per track. Each moves a knob, the pitch or the volume. LFOs follow the tempo or run free.
- **Samples:** drop a sound on a track, press W, or record from the microphone. Up to 60 seconds each, in mono, and 128 MB
  for all tracks together.
- **Sample editor** (C): start, end, fades, gain, normalise, reverse, pitch without changing the length, stretch without
  changing the pitch, fit to a number of steps at any tempo. The original is never changed.
- **Slices:** at the hits, in equal parts, or by hand, up to 64. Each one plays on its own note, from C4 up. N writes them
  into the pattern as steps.
- **A folder of sounds** (O in the editor): sorted by how they sound into kicks, snares, claps, hats and so on, and K builds
  a kit from them. The sorting was tuned on this studio's own drum sounds, so expect some surprises with yours.
- **Mixer** (X): level, pan, mute, solo and a meter per track, and on each one drive, 3-band EQ, chorus, ducking and two sends.
- **Delay and reverb,** shared by the sends. The delay goes from side to side in time with the tempo.
- **Sidechain:** any track can push the others down. It works with the key track muted, too.
- **Master:** compressor, tape, wobble, gain, and a limiter that never lets a sample over -1 dBFS.
- **GENERATE** (G): ten styles (house, techno, hypnotic, acid, minimal, electro, breaks, trance, chip, dub). A style and a
  seed from 1 to 9999 write drums, bass, chords, a tune, the sounds and the mix. The same seed gives the same music.
- **Keep, mutate, compare:** keep the tracks you like and write the rest again, move a few things, or hold two versions
  and switch between them. It works on music made by hand, too. Tracks hold one sound for all patterns, so a new seed changes how the other patterns sound.
- **Write a song:** takes the pattern you hear and makes an intro, builds, a break, drops and an ending from it, in empty
  patterns. It plays from any part to the end.
- **Undo** for every change, with the list on screen. A drag is one step.
- **Autosave** in this browser, samples included.
- Five colour themes (F2). F1 shows every key.

Editing the song by hand and export come in later phases, so they are not on the screen.

### What a step shows

| you see | it means |
|---|---|
| `▂▂` `▅▅` `██` | velocity |
| `██³` | three hits in one step |
| `██━██` | tied |
| `?█` | chance under 100 %, or a condition |
| `‹█` `›█` | early, late |
| `██*` | has locked knobs |

## How it is built

| where | what |
|---|---|
| `core/` | the C++ core: sequencer, 32 voices, engines, mixer. No allocation, no libm |
| `docs/js/params.json` | every knob; makes the C++ header and the screen |
| `docs/js/worklet.js`, `audio.js` | the core in an AudioWorklet, and the bridge to it |
| `core/effects.cpp` | the mixer's effects |
| `core/synths.cpp` | the ten engines of phase 3 |
| `docs/js/presets.js`, `trims.js` | the presets, and the measured gains that make them equally loud |
| `docs/js/styles.js`, `generate.js` | the ten styles as rules, and what turns a seed into music |
| `docs/js/sample.js`, `sample-worker.js` | the arithmetic of the sample editor, and the Worker it runs in |
| `docs/js/kit.js` | sorts sounds by how they sound and picks a kit |
| `docs/js/project.js` | project data, undo, versions, autosave |
| `docs/play/` | the screen, drawn with [Cellframe](https://github.com/saulofilho/cellframe) |
| `docs/moodboard/` | the mood board, kept as it was |

The sequencer runs inside the core and counts samples, so a busy screen cannot move the beat. It decides each step half
a step ahead, which is what lets a hit come early. The core uses only
arithmetic that IEEE defines exactly, so the native and the WebAssembly builds give the same bits.

## Build and test

Needs Emscripten, a C++17 compiler, Python 3 and Node 22 or newer. The built `.wasm` is in the repository.

```bash
make
```

The tests compare native and WASM bit by bit, check that every step starts on its exact sample for 10 minutes at four
tempos, push every knob of every engine to its corners, and check undo, old projects and damaged projects. For each step
feature, a test finds every hit in the rendered sound and compares its exact sample and note. Pitched engines are
checked for tuning over four octaves, and every preset for loudness and clipping. The effects are measured too: EQ in dB,
the delay in samples, the reverb by the time it takes to fall 60 dB, the limiter by turning every knob at random.
GENERATE is checked for 200 seeds of each style: the kick where the style wants it, every note in key, no two alike. A
fingerprint fails the tests if an old seed ever changes. For the sample editor, cuts, stretches and slices are compared
sample by sample, in the arithmetic and in the sound the core makes.

`node tools/ui.mjs` uses the screen with real keys and mouse in Chrome and checks what each one did.
`node tools/seeds.mjs 1000` renders 1,000 seeds of each style and lists any that is silent or clips.
`node tools/load.mjs` measures the CPU and fails if an engine is over its budget. `node tools/mixload.mjs` does the same with every
effect on. `node tools/levels.mjs` measures the loudness of each engine. `node tools/presets.mjs` levels the presets again after a change to an engine or a preset, and
`node tools/longrun.mjs 10` plays for 10 minutes in Chrome while resizing the page and counts dropouts.
