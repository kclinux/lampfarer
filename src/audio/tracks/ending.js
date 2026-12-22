// Fallback score: `ending`. The Everwick wakes, and its light runs down the valley into every house that gave a coal.
// D major, 3/4, 92 beats a minute, 40 bars (78 s). Form a a2 b b2 a3.
// The "come home" tune, WHOLE: the village tune of `hearthglade`, bar for bar, lifted from D dorian into
// D major, and for the first time its close (F sharp | E - | D) lands on a true dominant to tonic cadence.
//   a   D A/C# G-D/F# A | D A/C# D/F#-A D     flute and harp, as it was first heard in the village
//   a2  the same, a horn in sixths below, strings, fiddle with the flute
//   b   G D/F# Bm A | G D/F# Em A
//   b2  G D/F# Bm A | Bm G Em Asus-A          climbs to the top G, then walks down D C# B into a3
//   a3  everyone, voices and bells; the last bar turns to G to lead back to the start
import { defineTrack } from '../../core/registry.js';
import { score } from './_score.js';

const B_HEAD = 'g4:4 b4 d5 | f#5:8 e5:4 | d5:8 b4:4 | a4:12 | ';

defineTrack(
  'ending',
  score({
    key: 'd',
    mode: 'major',
    bpm: 92,
    gain: 0.84,
    stepsPerBar: 12,
    form: 'a a2 b b2 a3',
    like: { a2: 'a', a3: 'a', b2: 'b' },
    chords: {
      a: 'd | a/c# | g:8 d/f#:4 | a:12 | d | a/c# | d/f#:4 a:8 | d:12',
      a3: 'd | a/c# | g:8 d/f#:4 | a:12 | d | a/c# | d/f#:4 a:8 | d:8 g:4',
      b: 'g | d/f# | bm | a | g | d/f# | em | a',
      b2: 'g | d/f# | bm | a | bm | g | em | asus4:4 a:8',
    },
    voices: [
      {
        instrument: 'flute',
        volume: 0.6,
        reverb: 0.32,
        role: 'lead',
        lines: {
          a: 'a4:8 d5:4 | c#5:6 b4:2 a4:4 | g4:8 f#4:4 | e4:12 | a4:8 d5:4 | c#5:6 b4:2 a4:4 | f#4:4 e4:8 | d4:12',
          b: B_HEAD + 'b4:4 d5 b4 | a4:8 f#4:4 | g4:4 a4 b4 | a4:12',
          b2: B_HEAD + 'd5:4 e5 f#5 | g5:8 f#5:4 | e5:12 | d5:4 c#5 b4',
        },
      },
      { instrument: 'fiddle', volume: 0.36, reverb: 0.3, from: 0, on: 'a2 b b2 a3' },
      {
        instrument: 'horn',
        volume: 0.34,
        reverb: 0.28,
        role: 'counter',
        on: 'a2 a3',
        lines: {
          a: 'f#4:12 | e4:8 c#4:4 | b3:8 d4:4 | a3:4 c#4 e4 | f#4:12 | e4:8 c#4:4 | a3:4 g3:8 | f#3:12',
        },
      },
      { instrument: 'harp', volume: 0.5, reverb: 0.22, lowest: 45, voicing: 'fold', figure: '0:2 1 2 3 2 1' },
      {
        instrument: 'pizz',
        volume: 0.5,
        lowest: 37,
        figure: { a: '0:12', a2: '0:8 2:4_', a3: '0:8 2:4_', b: '0:8 2:4_' },
      },
      { instrument: 'strings', volume: 0.36, reverb: 0.3, hold: 1, lowest: 54, on: 'a2 b b2 a3' },
      { instrument: 'choir', volume: 0.3, reverb: 0.4, hold: 1, lowest: 57, on: 'b2 a3' },
      { instrument: 'glass', volume: 0.26, reverb: 0.45, lowest: 62, voicing: 'fold', figure: '-:8 5:4', on: 'b2 a3' },
      { instrument: 'drum', volume: 0.4, reverb: 0.3, role: 'perc', loop: 1, on: 'b2', lines: '-:72 C:24' },
      { instrument: 'drum', volume: 0.4, reverb: 0.3, role: 'perc', loop: 1, on: 'a3', lines: 'B:24_' },
    ],
  }),
);
