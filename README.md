# SYSTEM BREAKER

A music studio in text mode, for desktop browsers. 16 tracks, 64 patterns of up to 128 steps, 17 sound
engines, 150 presets, a sample editor, a mixer with effects, a generator that writes patterns and whole songs, a song timeline with audio and automation, a room for playing live, MIDI in and out, and export to WAV, stems and MIDI files, on one screen of 160 x 45 characters. The sound comes from a C++ core compiled to WebAssembly. No account, no server, nothing to install.

**[Open it](https://saulofilho.github.io/system-breaker/)**, take the [tour](https://saulofilho.github.io/system-breaker/play/?tour), or read the [manual](https://saulofilho.github.io/system-breaker/manual/).

This is the first part of **phase 9** of [the plan](PLAN.md): tour, manual, offline use and front page. Six demo songs come before version 1.0.

![The studio: pattern, track, project, mixer and sample panels in text mode](docs/media/studio.png)

![The piano roll: a held note, a chord and their velocities](docs/media/roll.png)

![The sound browser: 150 presets in six groups, with the knobs of the one being tried](docs/media/sounds.png)

![The mixer: sixteen strips with drive, EQ, chorus, ducking and sends, and the master](docs/media/mixer.png)

![GENERATE: ten styles, the tracks one seed wrote, and a song built around them](docs/media/generate.png)

![The sample editor: the original in slices above, its settings and what really plays below](docs/media/sample.png)

![The song: parts, the sixteen tracks, four audio lanes and one drawn knob](docs/media/song.png)

![Live: sixteen scenes, sixteen tracks to rest, two pads, and a performance being recorded](docs/media/live.png)

![MIDI: what comes in, what goes out, and the controls that are tied](docs/media/midi.png)

## Run it

```bash
python3 -m http.server 9433 --directory docs
```

Open <http://localhost:9433/play/> and press Space. It needs a window about 1280 pixels wide or more.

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
  for all tracks and audio lanes together.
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
- **Song** (A): parts with their own length and pattern. Add, copy, move, rename them, and let any track rest in any part.
- **Audio lanes:** 4, for sounds of up to 5 minutes in stereo. Load or record while the song plays, then move, trim, cut in
  two, fade. They have level, pan, mute, solo and both sends.
- **Automation:** draw any knob of a track, the mixer or the master along the song, up to 32 of them. After the song each
  knob goes back to its own place. Parts carry their audio and their lines when they move.
- **Export** (O): the song or one pattern as WAV in 16, 24 or 32 bits, alone or with a stem for every track, lane, the delay
  and the reverb. Made by the same core you hear, so it is the same sound. You can keep playing while it works.
- **MIDI file:** the notes as they were played, with arpeggios, repeats and chance. Knobs and audio are not in it.
- **Project file** (`.breaker`): everything, sounds included, to keep or open in another browser.
- **Live** (Q): 16 scenes, each a pattern with the tracks that rest in it, started on the next bar or on every 2 or 4. Letters
  rest tracks and bring them back, on the bar or at once.
- **Two pads:** each moves two knobs, any two of the mixer, the master or a track, and springs back or stays. The first starts
  as a low-pass and high-pass filter over everything. A pad never changes the project.
- **Record a performance** (P in Live): scenes, rests, fills and pads become a song with parts and drawn lines, ready to edit.
  Scenes, rests and fills play back bit by bit as they were. Pads are written once a step, so a flick shorter than that is
  lost. Notes played by hand are not in it: record those into the pattern.
- **Play notes** (N): the computer's keys become a piano. Enter records into the pattern, on the step or as played, or step
  by step while stopped.
- **MIDI** (I): notes, velocity, bend and the sustain pedal, for the chosen track or a channel per track. Tie any knob, slider
  or key to a knob, a pad, a scene, a rest or Play. Follow a clock, or send one, and send every note that plays. It needs a
  browser with Web MIDI: tested in Chrome, with pretended devices only. Safari has none.
- **Tour** (F3): eleven steps, each waits until you have done it. At the end your work can go back to how it was.
- **Manual and shortcut sheet,** the sheet on one page of A4.
- **Without internet:** after the first visit to the site it opens offline, and Chrome, Edge and Safari can install it as an app.
- **Undo** for every change, with the list on screen. A drag is one step.
- **Autosave** in this browser, samples included.
- Five colour themes (F2). F1 shows every key.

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
| `docs/js/song.js` | parts, audio clips and drawn knobs |
| `docs/js/bounce.js`, `export-worker.js` | renders the song faster than real time, in a Worker |
| `docs/js/files.js`, `midi.js` | WAV, ZIP, project files, MIDI files |
| `docs/js/perform.js` | scenes, pads, a performance written down as a song, notes written into steps |
| `docs/js/midi-io.js` | MIDI messages, clock in and out, notes out |
| `docs/js/project.js` | project data, undo, versions, autosave |
| `docs/index.html`, `site.js` | the front page, which plays the demo with the real core |
| `docs/manual/`, `docs/js/keys.js` | the manual, and every key in one table that fills manual and sheet |
| `docs/sw.js`, `docs/js/offline.js` | offline use. `tools/build-sw.mjs` writes the list of files; `make` runs it |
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
sample by sample, in the arithmetic and in the sound the core makes. For export, the stems must add up to the mix without the
master, the mix must equal what the page plays bit by bit, and a project file must bring back every sample.
For playing live, a performance with scenes, rests and fills is played back as a song and must be the same sound bit by bit. The
clock is followed with 3 ms of jitter, and the clock that is sent is checked tick by tick.

`node tools/ui.mjs` uses the screen with real keys and mouse in Chrome and checks what each one did.
`node tools/ui-live.mjs` does it for the live room, notes on the keys and MIDI, with a pretended keyboard and synth. Both can run at once.
`node tools/ui-tour.mjs` takes the whole tour. `node tools/ui-site.mjs` checks the pages, then turns the server off and uses the studio offline.
`swift tools/webkit.swift http://127.0.0.1:9433/` uses it in the Mac's own WebKit, the engine of Safari. `node tools/pictures.mjs` draws the icons and the
share picture. On localhost the offline copy is off, so you always see your last change; add `?sw` to turn it on.
`node tools/seeds.mjs 1000` renders 1,000 seeds of each style and lists any that is silent or clips.
`node tools/load.mjs` measures the CPU and fails if an engine is over its budget. `node tools/mixload.mjs` does the same with every
effect on. `node tools/levels.mjs` measures the loudness of each engine. `node tools/presets.mjs` levels the presets again after a change to an engine or a preset, and
`node tools/longrun.mjs 10` plays for 10 minutes in Chrome while resizing the page and counts dropouts. With `1 shot.png song` it plays
a song with audio and automation, and exports it over and over meanwhile.
