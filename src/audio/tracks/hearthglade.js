// Fallback score: `hearthglade`. The village under the dark Lantern: warm, a little sad, at home.
// D dorian, 3/4, 100 beats a minute, 40 bars (72 s). Form a a2 b b2 a3, eight bars each.
// This is the "come home" tune, stated plainly: the head (a rising fourth, then three steps back down:
// A D | C B A) and the close (F | E - | D: "come home"). Every other track quotes one or the other.
//   a   Dm Am G C | Dm Am F-C Dm     flute and harp alone
//   a2  the same, a reed in sixths below, strings
//   b   F C Am G | Dm C F-G Am       the tune looks outward and stops on the fifth
//   b2  F C Am G | Am C Dm G         climbs to the top F, then walks down D C B into the first note of a3
//   a3  the tune again, flute and fiddle together; the last bar turns to G to lead back to the start
import { defineTrack } from '../../core/registry.js';
import { score } from './_score.js';

const A_TUNE = 'a4:8 d5:4 | c5:6 b4:2 a4:4 | g4:8 f4:4 | e4:12 | a4:8 d5:4 | c5:6 b4:2 a4:4 | f4:4 e4:8 | d4:12';
const B_HEAD = 'f4:4 a4 c5 | e5:8 d5:4 | c5:8 a4:4 | g4:12 | ';

defineTrack(
  'hearthglade',
  score({
    key: 'd',
    mode: 'dorian',
    bpm: 100,
    gain: 0.88,
    stepsPerBar: 12,
    form: 'a a2 b b2 a3',
    like: { a2: 'a', a3: 'a', b2: 'b' },
    chords: {
      a: 'dm | am | g | c | dm | am | f:4 c:8 | dm:12',
      a3: 'dm | am | g | c | dm | am | f:4 c:8 | dm:8 g:4',
      b: 'f | c | am | g | dm | c | f:8 g:4 | am:12',
      b2: 'f | c | am | g | am | c | dm | g',
    },
    voices: [
      {
        instrument: 'flute',
        volume: 0.62,
        reverb: 0.3,
        role: 'lead',
        lines: {
          a: A_TUNE,
          b: B_HEAD + 'a4:4 c5 a4 | g4:8 e4:4 | f4:4 g4 a4 | a4:12',
          b2: B_HEAD + 'c5:4 d5 e5 | e5:4 d5 e5 | f5:8 e5:4 | d5:4 c5 b4',
        },
      },
      { instrument: 'fiddle', volume: 0.34, reverb: 0.28, from: 0, on: 'b2 a3' },
      {
        instrument: 'reed',
        volume: 0.3,
        reverb: 0.25,
        role: 'counter',
        on: 'a2 a3',
        lines: {
          a: 'f4:12 | e4:8 c4:4 | b3:8 d4:4 | g3:4 c4 d4 | f4:12 | e4:8 c4:4 | a3:4 g3:8 | f3:12',
        },
      },
      { instrument: 'harp', volume: 0.5, reverb: 0.22, lowest: 45, voicing: 'fold', figure: '0:2 1 2 3 2 1' },
      {
        instrument: 'pizz',
        volume: 0.5,
        lowest: 38,
        figure: { a: '0:12', a2: '0:8 2:4_', a3: '0:8 2:4_', b: '0:8 2:4_' },
      },
      { instrument: 'strings', volume: 0.36, reverb: 0.3, hold: 1, lowest: 53, on: 'a2 b b2 a3' },
    ],
  }),
);
