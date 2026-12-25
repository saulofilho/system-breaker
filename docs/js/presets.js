// 150 sounds of our own. Each line: name, engine, its knobs in the order of params.json, then any LFOs, envelopes and sample.
//   "L shape rate target amount" is an LFO ("r" at the end: starts again with each note), "E attack decay target amount" an envelope.
// The gains that make them equally loud are measured, not written: tools/presets.mjs fills trims.js.
import { TRIMS } from "./trims.js"; import { still } from "./project.js";
const LIST = {
  DRUMS: `
House Kick       kick    46 26 .03 .38 .3 .25
Deep Round       kick    42 18 .045 .55 .08 .1
Warehouse        kick    50 34 .022 .42 .45 .7
Long Boom        kick    38 22 .05 1.4 .12 .2
Tight Knock      kick    58 30 .016 .17 .5 .4
Rubber Kick      kick    44 40 .09 .4 .1 .3
Gravel Kick      kick    48 28 .03 .3 .7 1
Felt Kick        kick    55 12 .02 .22 .05 0
Low Tom          kick    62 9 .06 .42 .06 .1
High Tom         kick    88 9 .05 .3 .06 .1
Plain Snare      snare   185 .12 .6 .18 1700
Fat Snare        snare   150 .2 .5 .26 1200
Paper Snare      snare   240 .05 .85 .12 3200
Hall Snare       snare   170 .16 .7 .75 1500
Rim Click        snare   400 .035 .15 .03 1700
Brush            snare   200 .03 1 .22 4200
Closed Hat       hat     430 .65 .05 7500
Open Hat         hat     430 .6 .32 6500
Dusty Hat        hat     380 .2 .04 5200
Tin Hat          hat     620 .95 .07 8500
Long Ride        hat     520 .85 1.1 6000
Egg Shaker       hat     430 0 .07 5200
Room Clap        clap    1400 .55 .011 .17
Tight Clap       clap    1800 .4 .006 .08
Big Clap         clap    1100 .75 .016 .5
Finger Snap      clap    2600 .15 .004 .05
Cowbell          perc    560 .92 .1 0 3000 0 .28 .01
Conga Open       perc    215 .12 0 .12 2200 5 .32 .015
Conga Slap       perc    330 .2 .1 .5 3500 8 .09 .03
Wood Block       perc    900 .45 .2 .1 5000 3 .06 .008
Clave            perc    1900 .02 0 .05 6000 0 .07 .005
Metal Pipe       perc    420 .77 .6 .1 6000 0 .7 .02
Tabla Bend       perc    160 .08 0 .15 2600 -0 .4 .01 E .08 .3 pitch .35
Laser Tom        perc    180 .1 .1 .05 3000 30 .3 .02
Anvil            perc    1100 1 .8 .3 8000 0 .45 .03
Skin Drum        modal   3 1800 .2 0 .3 .3 .5
Glass Tick       modal   4 9000 .4 .2 .5 .1 .18
Chip Kick        chip    3 36 .06 0 0 .05 .001 .16
Chip Snare       chip    4 -12 .08 0 0 .05 .001 .14
Chip Hat         chip    4 0 .1 0 24 .01 .001 .045`,
  BASS: `
Acid Saw         acid    0 420 .72 32 .22 .6 .3 .16
Acid Square      acid    1 360 .8 36 .18 .7 .45 .14
Acid Squelch     acid    0 240 .92 44 .3 .8 .5 .22
Rubber Line      acid    1 700 .35 14 .12 .3 .1 .2
Burnt Line       acid    0 900 .6 24 .25 .8 1 .25
Sub Sine         analog  .2 0 1 160 0 6 .002 .4
Round Bass       analog  .1 6 .6 380 .15 14 .002 .35
Square Bass      analog  1 4 .4 600 .25 18 .002 .28
Growl Bass       analog  .3 14 .5 500 .5 10 .002 .6 L triangle 1/8 cutoff .22
Slow Opening     analog  0 10 .5 220 .4 0 .005 1.6 E .5 .8 cutoff .4
Pluck Bass       analog  0 8 .3 260 .3 40 .001 .16
Reese            super   .55 .35 .2 700 .1 0 .004 1.2 L sine 1/2 cutoff .1
Wide Saw Bass    super   .35 .5 .5 900 .2 22 .002 .4
FM Slap          fm      0 1 1 .55 .09 .2 .001 .35
FM Solid         fm      0 1 2 .32 .3 .35 .001 .45
FM Wood          fm      4 3 1 .3 .05 0 .001 .28
Organ Bass       fm      5 2 3 .25 1 .1 .002 .3
Hollow Bass      wave    4 .3 .25 6 1200 .2 .002 .45
Wobble           wave    0 .75 0 10 700 .45 .003 1.5 L sine 1/8T cutoff .3
Talking Bass     wave    2 .1 .7 4 3500 .1 .002 .5
Upright Pluck    modal   0 900 .25 .02 .55 .25 .9
Tube Thump       modal   5 700 .5 0 .8 .1 .6
Triangle Bass    chip    3 0 .1 0 0 .05 .001 .35
Pulse Bass       chip    1 0 .1 0 12 .02 .001 .22`,
  LEADS: `
Saw Lead         analog  0 9 .1 3200 .25 14 .004 .7
Soft Square      analog  1 5 0 1800 .1 10 .02 .8 L sine 5Hz pitch .1
Sync Bite        analog  .6 22 0 2400 .6 26 .002 .4
Hands Up         super   .6 .85 .1 7000 .1 10 .003 .8
Trance Pluck     super   .5 .8 .1 900 .15 42 .001 .32
Stadium          super   .75 1 .25 9000 .05 6 .01 1.4
Narrow Saw       super   .12 .4 0 4200 .3 16 .002 .5
Bell Lead        fm      4 3.5 1 .5 .5 0 .002 1.1
Glass Lead       fm      1 4 2 .35 .8 .05 .004 1
Brass Stab       fm      0 1 1 .5 .7 .3 .03 .5
Reed Lead        fm      2 2 3 .3 1.2 .15 .02 .8 L sine 5Hz pitch .1
Vowel Lead       wave    2 .5 -.4 8 8000 .1 .005 .9 L sine 5Hz pitch .09
Thin Pulse       wave    1 .7 .3 10 9000 .15 .002 .6 L triangle 1Hz pos .25
Climber          wave    3 0 1 4 12000 .1 .002 .7
Whistle          harm    .1 .5 1 .3 0 0 .03 .9 L sine 5Hz pitch .12
Clarinet Line    harm    .55 0 3 .2 0 .2 .03 1
Pulse Hero       chip    1 0 .1 .4 0 .05 .001 .8
Coin             chip    2 0 .1 0 5 .07 .001 .5
Octave Hopper    chip    0 0 .1 .1 12 .05 .001 .35 L square 1/16 pitch .7
Tri Flute        chip    3 0 .1 .5 0 .05 .02 .9`,
  KEYS: `
Tine Piano       keys    0 .4 .35 .3 0 5 2.4
Tine Tremolo     keys    0 .35 .25 .2 .7 5.5 3
Reed Piano       keys    1 .45 .15 .45 .2 5 1.8
Reed Growl       keys    1 .8 .1 .9 0 5 1.4
Digital Piano    keys    2 .4 .6 .1 0 5 2.8
Soft Keys        keys    0 .12 .05 .05 .15 3 2.2
Toy Piano        modal   1 5000 .3 -.2 .4 .2 .7
Vibes            modal   1 1600 .5 -.05 .5 .05 3 L sine 5Hz volume .45
Marimba          modal   1 900 .5 .1 .8 .2 .6
Kalimba          modal   1 2200 .15 .25 .6 .3 .8
Music Box        modal   4 7000 .3 -.1 .3 .05 1.6
Church Bell      modal   2 3500 .35 0 .15 .05 6
Nylon String     modal   0 2200 .22 .01 .45 .15 1.6
Harp             modal   0 3500 .4 0 .35 .05 2.4
Clavi            modal   0 8000 .08 0 .25 .35 .5
Drawbar Organ    fm      5 2 3 .7 1 .15 .003 1.2
Perc Organ       fm      5 3 4 .45 1 .05 .001 .4 E .001 .08 index .4
FM Bells         fm      1 3.5 7 .3 1.4 0 .001 3
Harmonic Pluck   harm    .7 .5 5 .1 0 .8 .001 .9
Hollow Pluck     harm    .65 .1 7 .3 .05 .7 .001 .7
House Stab       analog  0 16 .2 900 .35 30 .001 .26
Dub Chord        super   .3 .6 .2 700 .3 26 .001 .4 L sine 1/2 cutoff .12`,
  PADS: `
String Machine   strings .3 .8 .4 .5 .8 5000 .12 2.5
Slow Strings     strings .5 .9 .2 .65 .5 2800 .9 5
High Strings     strings 0 .4 1 .6 1.2 9000 .3 3
Dark Strings     strings .9 .5 0 .8 .3 1100 .6 5
Night Pad        analog  0 14 .1 500 .1 16 .5 4
Square Fog       analog  1 18 .3 700 .1 6 1 6 L sine 4bars cutoff .2
Sweep Pad        analog  .2 20 .2 300 .45 0 .6 6 L triangle 4bars cutoff .45
Super Pad        super   .7 .95 .2 2200 .05 4 .8 5
Air Pad          super   .5 1 0 6000 .1 0 1.4 6 L sine 2bars volume .25
Glass Pad        wave    5 .3 .4 14 9000 .05 .6 5 L sine 2bars pos .3
Choir Pad        wave    2 .5 0 18 4000 .05 .7 5 L sine 1bar pos .3
Comb Pad         wave    3 .2 0 12 7000 .1 .8 6 L triangle 8bars pos .8
Hollow Pad       wave    4 .6 -.4 16 3000 .1 .5 5
Drawn Pad        harm    .35 .5 6 .5 0 0 .8 5 L sine 1bar peak .25
Odd Choir        harm    .5 .15 5 .6 .05 .1 .6 5 L sine .5Hz peak .12
Metal Air        harm    .6 .6 9 .5 .5 .15 1 6
FM Mist          fm      1 1 2 .22 4 .1 1 6 L sine 2bars index .15
FM Horizon       fm      2 .5 3 .25 6 .15 1.4 6 L triangle 4bars index .25
Voice Cloud      grain   .35 .15 .25 24 .05 0 .6 5 S factory-voice
Chord Cloud      grain   .3 .3 .35 20 .1 0 .8 6 S factory-chord
Octave Cloud     grain   .5 .4 .3 26 .2 12 .8 6 S factory-chord
Frozen Chord     grain   .5 .02 .5 14 0 -12 .5 6 S factory-chord`,
  EFFECTS: `
Noise Rise       sampler 0 1 0 0 .6 5 18000 S factory-sweep
Voice Ah         sampler 0 1 0 0 .001 .7 18000 S factory-voice
Voice Low        sampler 0 1 -12 0 .001 1.2 5000 S factory-voice
Chord Hit        sampler 0 .5 0 0 .001 .6 18000 S factory-chord
Laser            chip    2 40 .09 0 0 .05 .001 .3
Power Up         chip    1 -36 .3 0 12 .3 .001 .7
Explosion        chip    4 24 .4 0 0 .05 .001 1.6
Data Stream      chip    1 0 .1 0 0 .05 .001 1.5 L random 1/32 pitch .75
Robot Talk       wave    2 .5 0 4 6000 .3 .002 1.6 L random 1/16 pos 1
Random Filter    analog  0 12 .3 900 .65 0 .002 1.5 L random 1/16 cutoff .4
Siren            super   .1 .3 0 5000 .2 0 .05 4 L sine 1/2 pitch .5
Falling Star     harm    .3 .5 8 .5 .2 .3 .001 2 E .001 1.4 pitch .8
Rising Tone      harm    .4 .5 4 .3 0 0 .3 3 L ramp-up 2bars pitch .85 r
Dive Bomb        super   .8 1 .3 6000 .2 10 .001 2 E .001 1.2 pitch 1
Metal Scrape     fm      0 7.25 11.5 .9 3 .9 .01 1.4 L random 12Hz ratio .2
Broken Radio     fm      2 5.25 3.75 .7 2 1 .001 1.5 L square 1/16 volume 1
Gong             modal   2 2500 .6 .5 .05 .3 8
Prepared Wire    modal   0 6000 .12 .8 .3 .5 2
Glass Smash      modal   4 12000 .7 .7 .2 1 .7
Swarm            grain   .4 1 .04 70 .5 0 .3 4 S factory-voice L random 1/16 tune .3
Stutter          grain   .1 0 .06 8 0 0 .001 1.4 S factory-chord L square 1/8 volume .6
Dust             grain   .6 1 .012 34 1 12 .01 3 S factory-sweep`,
};
export const CATEGORIES = Object.keys(LIST);
export function presets(engines, mod) {
  const out = [];
  for (const cat of CATEGORIES) for (const line of LIST[cat].trim().split("\n")) {
    const name = line.slice(0, 17).trim(), [id, ...w] = line.slice(17).trim().split(/\s+/), eng = engines.find((e) => e.id === id), p = {}, m = still(); let sample = null, l = 0, v = 0;
    for (const q of eng.params) p[q.id] = Number(w.shift()) + 0;
    while (w.length) {
      const what = w.shift();
      if (what === "S") sample = w.shift();
      else if (what === "L") { const [shape, rate, to, amt] = w.splice(0, 4); m.lfo[l++] = { shape: mod.shapes.indexOf(shape.replace("-", " ")), rate: mod.rates.findIndex((r) => r.label.replace(" ", "") === rate.replace(/^\./, "0.")), retrig: w[0] === "r" && !!w.shift(), to, amt: Number(amt) }; }
      else if (what === "E") { const [a, d, to, amt] = w.splice(0, 4); m.env[v++] = { a: Number(a), d: Number(d), to, amt: Number(amt) }; }
      else throw new Error(`${name}: what is ${what}?`);
    }
    out.push({ name, cat, engine: id, p, m, sample, trim: TRIMS[name] ?? 1, note: cat === "BASS" ? 36 : eng.note });
  }
  return out;
}
