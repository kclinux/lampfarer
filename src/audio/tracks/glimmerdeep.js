// Fallback score: `glimmerdeep`. Crystal caverns and a frozen lake, properly dark: a hall of a thousand little lights.
// B flat lydian (the notes of D minor, heard from B flat), 4/4, 60 beats a minute, 20 bars (80 s). Form i a b.
// This is the mirror-maker's hall, so the "come home" head is answered by its reflection: the flute plays it
// the right way up (D G F E D), glass bells play it upside down (down a fourth, then three steps up).
//   i   Bb C/Bb Bb C/Bb                        bells and low strings; the mirror alone, from D
//   a   Bb Bb C/Bb C/Bb | Gm7 Gm7 Dm/A C/E     flute: F Bb A G, left hanging; the bells mirror it from G; flute: D G F E D
//   b   Gm7 Dm/F EbM7 Bb/D | Gm7 Dm/F C/E F    colder; the bells mirror from Bb; F leads back to B flat
// Listed tone outside the scale: E flat (the one shadowed chord, bar 15).
import { defineTrack } from '../../core/registry.js';
import { score } from './_score.js';

defineTrack(
  'glimmerdeep',
  score({
    key: 'bb',
    mode: 'lydian',
    chroma: ['eb'],
    bpm: 60,
    gain: 1.06,
    stepsPerBar: 16,
    form: 'i a b',
    chords: {
      i: 'bb | c/bb | bb | c/bb',
      a: 'bb | bb | c/bb | c/bb | gm7 | gm7 | dm/a | c/e',
      b: 'gm7 | dm/f | ebM7 | bb/d | gm7 | dm/f | c/e | f',
    },
    voices: [
      {
        instrument: 'flute',
        volume: 0.5,
        reverb: 0.45,
        role: 'lead',
        lines: {
          a: '-:8 f5:8 | bb5:12 a5:4 | g5:16 | -:16 | -:16 | -:8 d5:8 | g5:12 f5:4 | e5:8 d5:8',
          b: 'd5:8 g5:8 | f5:12 d5:4 | bb5:12 g5:4 | f5:16 | d5:8 g5:8 | a5:12 f5:4 | g5:8 e5:8 | f5:12 -:4',
        },
      },
      {
        instrument: 'glass',
        volume: 0.4,
        reverb: 0.5,
        role: 'lead',
        lines: {
          i: '-:32 | d6:4 a5 bb5 c6 | d6:8 -:8',
          a: '-:48 | g5:4 d5 e5:8 | f5:8 g5:8 | -:48',
          b: '-:48 | bb5:4 f5 g5 a5 | bb5:8 -:8 | -:40 c6:4 a5:4',
        },
      },
      { instrument: 'glass', volume: 0.34, reverb: 0.45, lowest: 58, voicing: 'fold', figure: '0:2 1 2 x 2 1 3:4' },
      { instrument: 'strings', volume: 0.36, reverb: 0.35, hold: 1, lowest: 53 },
      { instrument: 'strings', volume: 0.42, reverb: 0.2, lowest: 36, figure: '0:16' },
      { instrument: 'choir', volume: 0.3, reverb: 0.45, hold: 1, lowest: 58, on: 'b' },
      { instrument: 'drum', volume: 0.4, reverb: 0.4, role: 'perc', loop: 1, on: 'b', lines: 'B:16_ -:48' },
    ],
  }),
);
