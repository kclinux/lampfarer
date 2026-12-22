// Fallback score: `thornwood`. The Lantern's orchard gone wild at dusk: green and gold, old stone, a wall of briars.
// A minor, 6/8, 96 quarter beats a minute (64 dotted beats), 40 bars (75 s). Form a a2 b b2 c.
// The "come home" head goes looking: from E (E A G F E, but the tune falls on past E), from A (it stops
// short on B), and in c it sinks a step at a time, from E, from D, from C, into the roots.
//   a   Am Am Dm G | Am Em F Em     reed over plucked strings
//   a2  the same, a flute holding long notes above, strings, a hand drum
//   b   C G Am Em | F C Dm Em       the gold in the light: the flute takes the tune
//   b2  C G Am F | Dm Am F G
//   c   Am Am Dm Dm | Am Am F-G Em  a low fiddle and voices; the last leap, B to E, hands over to bar 1
import { defineTrack } from '../../core/registry.js';
import { score } from './_score.js';

defineTrack(
  'thornwood',
  score({
    key: 'a',
    mode: 'minor',
    bpm: 96,
    gain: 1.1,
    stepsPerBar: 12,
    beat: 6,
    form: 'a a2 b b2 c',
    like: { a2: 'a', b2: 'b' },
    chords: {
      a: 'am | am | dm | g | am | em | f | em',
      b: 'c | g | am | em | f | c | dm | em',
      b2: 'c | g | am | f | dm | am | f | g',
      c: 'am | am | dm | dm | am | am | f:6 g:6 | em:12',
    },
    voices: [
      {
        instrument: 'reed',
        volume: 0.5,
        reverb: 0.28,
        role: 'lead',
        lines: {
          a: 'e4:4 a4:2 g4:4 f4:2 | e4:6 c4:6 | a4:4 d5:2 c5:4 b4:2 | b4:8 d5:4 | e5:4 d5:2 c5:4 a4:2 | b4:6 g4:6 | a4:4 b4:2 c5:4 a4:2 | b4:12',
        },
      },
      {
        instrument: 'flute',
        volume: 0.5,
        reverb: 0.34,
        role: 'lead',
        lines: {
          a2: 'e5:24 | f5:12 | d5 | e5 | e5:6 g5 | f5:12 | e5',
          b: 'g4:6 c5:4 e5:2 | d5:8 b4:4 | c5:4 a4:2 c5:4 e5:2 | b4:12 | a4:6 c5:4 f5:2 | e5:8 c5:4 | d5:4 e5:2 f5:4 d5:2 | e5:6 b4:6',
          b2: 'g4:6 c5:4 e5:2 | d5:8 g5:4 | e5:4 c5:2 a4:6 | a4:4 c5:2 a4:6 | f4:4 a4:2 d5:6 | c5:4 b4:2 a4:6 | a4:4 g4:2 f4:6 | g4:6 b4:6',
        },
      },
      {
        instrument: 'fiddle',
        volume: 0.4,
        reverb: 0.3,
        role: 'lead',
        lines: {
          c: 'e4:4 a4:2 g4:4 f4:2 | e4:12 | d4:4 g4:2 f4:4 e4:2 | d4:12 | c4:4 f4:2 e4:4 d4:2 | c4:12 | a3:6 b3:6 | b3:4 e4:8',
        },
      },
      { instrument: 'pizz', volume: 0.5, reverb: 0.15, lowest: 40, figure: '0:2 2 3 4 3 2' },
      { instrument: 'harp', volume: 0.4, reverb: 0.25, lowest: 52, voicing: 'fold', figure: '-:6 0+1+2:6' },
      { instrument: 'strings', volume: 0.34, reverb: 0.3, hold: 1, lowest: 52, on: 'a2 b b2' },
      { instrument: 'choir', volume: 0.3, reverb: 0.4, hold: 1, lowest: 57, on: 'c' },
      {
        instrument: 'drum',
        volume: 0.4,
        reverb: 0.15,
        role: 'perc',
        loop: 1,
        on: 'a2 b b2 c',
        lines: 'K:4 H:2 R:4 H:2',
      },
    ],
  }),
);
