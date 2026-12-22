// Fallback score: `title`. The title screen: one lantern in a dark valley. "Carry the last flame."
// D minor, 4/4, 66 beats a minute, 24 bars (87 s). Form i a a2 o.
// The bass walks down a whole octave under the tune (D C Bb A G F E, then A): an old lament, with the
// "come home" head sung slowly over it, once from A (A D C Bb A) and once from F (F Bb A G F).
//   i   Dm Dm Bb C                         harp, glass and low strings: no tune yet
//   a   Dm Dm/C Bb F/A | Gm Dm/F Gm/E A    flute
//   a2  the same, a fiddle an octave under the flute, voices; ends A to C sharp, the leading note
//   o   Dm Bb Gm A                         D C Bb, the walk home, left unfinished on the fifth
// Listed tone outside the scale: C sharp (the leading note over the A chord).
import { defineTrack } from '../../core/registry.js';
import { score } from './_score.js';

const A_HEAD =
  '-:4 a4:4 d5:8 | c5:6 bb4:2 a4:8 | -:4 f4:4 bb4:8 | a4:6 g4:2 f4:8 | -:4 g4 bb4 d5 | f5:6 e5:2 d5:8 | d5:4 bb4:4 g4:8 | ';

defineTrack(
  'title',
  score({
    key: 'd',
    mode: 'minor',
    chroma: ['c#'],
    bpm: 66,
    stepsPerBar: 16,
    form: 'i a a2 o',
    like: { a2: 'a' },
    chords: {
      i: 'dm | dm | bb | c',
      a: 'dm | dm/c | bb | f/a | gm | dm/f | gm/e | a',
      o: 'dm:16 | bb | gm | a',
    },
    voices: [
      {
        instrument: 'flute',
        volume: 0.6,
        reverb: 0.34,
        role: 'lead',
        lines: {
          a: A_HEAD + 'a4:12 -:4',
          a2: A_HEAD + 'a4:8 c#5:8',
          o: 'd5:12 -:4 | d5:4 c5:4 bb4:8 | g4:8 bb4:8 | a4:16',
        },
      },
      { instrument: 'fiddle', volume: 0.3, reverb: 0.3, from: 0, transpose: -12, on: 'a2' },
      { instrument: 'harp', volume: 0.5, reverb: 0.25, lowest: 50, voicing: 'fold', figure: '0:2 1 2 3:4 2:2 1:4' },
      { instrument: 'strings', volume: 0.34, reverb: 0.3, hold: 1, lowest: 50 },
      { instrument: 'strings', volume: 0.4, reverb: 0.2, lowest: 40, figure: '0:16' },
      { instrument: 'glass', volume: 0.22, reverb: 0.45, lowest: 62, voicing: 'fold', figure: '-:12 5:4 | -:8 4:8' },
      { instrument: 'choir', volume: 0.3, reverb: 0.4, hold: 1, lowest: 57, on: 'a2 o' },
    ],
  }),
);
