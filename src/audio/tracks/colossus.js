// Fallback score: `colossus`. Oathstone, hollowed: a giant that fills the top of the room. Not a thief. A keeper.
// D minor, 4/4, 138 beats a minute, 44 bars (77 s). Form i a a2 b c a3.
// The "come home" head is DRIVEN here. Low strings play it four times a bar as the engine of the fight
// (A D C Bb, A D C Bb: its fifth note is its first again, so it never stops), moved to fit each chord, while
// the horns sound the same five notes eight times slower above it (A - D - C Bb A -).
//   i   Dm, four bars                    the engine and the big drum
//   a   Dm Dm Bb Dm/A | Gm Gm A A        horns: the head in long notes, then up the A chord
//   a2  the same, fiddles an octave above the horns, voices, shaker
//   b   Bb C Dm Dm | Bb C F A            the lift: fiddle and flute over the same engine
//   c   Dm C F/A Bb | Gm Dm/F Eb A       the truth, quietly: the engine stops; flute and harp play the head plainly
//   a3  as a2
// Listed tones outside the scale: C sharp (over A) and E flat (bar 35).
import { defineTrack } from '../../core/registry.js';
import { score } from './_score.js';

// The engine, one bar for each chord it runs under.
const ENGINE_D = 'a2:2^ d3 c3 bb2 a2^ d3 c3 bb2 | ',
  ENGINE_BB = 'f2:2^ bb2 a2 g2 f2^ bb2 a2 g2 | ',
  ENGINE_C = 'g2:2^ c3 bb2 a2 g2^ c3 bb2 a2 | ';
const ENGINE_G = 'd3:2^ g3 f3 e3 d3^ g3 f3 e3 | ',
  ENGINE_A = 'e2:2^ a2 g2 f2 e2^ a2 g2 f2 | ',
  ENGINE_F = 'c3:2^ f3 e3 d3 c3^ f3 e3 d3 | ';

defineTrack(
  'colossus',
  score({
    key: 'd',
    mode: 'minor',
    chroma: ['c#', 'eb'],
    bpm: 138,
    stepsPerBar: 16,
    form: 'i a a2 b c a3',
    like: { a2: 'a', a3: 'a' },
    chords: {
      i: 'dm:64',
      a: 'dm:16 | dm | bb | dm/a | gm | gm | a | a',
      b: 'bb | c | dm | dm | bb | c | f | a',
      c: 'dm | c | f/a | bb | gm | dm/f | eb | a',
    },
    voices: [
      {
        instrument: 'horn',
        volume: 0.6,
        reverb: 0.28,
        role: 'lead',
        lines: {
          a: 'a3:16 | d4:16 | c4:8 bb3:8 | a3:16 | bb3:8 d4:8 | g4:12 f4:4 | c#4:8 e4:8 | a4:16',
        },
      },
      { instrument: 'fiddle', volume: 0.3, reverb: 0.28, from: 0, transpose: 12, on: 'a2 a3' },
      {
        instrument: 'fiddle',
        volume: 0.5,
        reverb: 0.28,
        role: 'lead',
        lines: {
          b: 'd5:8 f5:8 | e5:12 c5:4 | d5:16 | -:8 a4:8 | d5:8 f5:8 | g5:12 e5:4 | f5:8 c5:8 | c#5:8 e5:8',
        },
      },
      { instrument: 'flute', volume: 0.36, reverb: 0.3, from: 2, on: 'b' },
      {
        instrument: 'flute',
        volume: 0.56,
        reverb: 0.36,
        role: 'lead',
        lines: {
          c: 'a4:8 d5:8 | c5:12 bb4:4 | a4:16 | -:8 d5:8 | bb4:8 d5:8 | f5:16 | g5:8 eb5:8 | e5:8 c#5:8',
        },
      },
      {
        instrument: 'cello',
        volume: 0.5,
        reverb: 0.12,
        lines: {
          i: ENGINE_D + ENGINE_D + ENGINE_D + ENGINE_D,
          a: ENGINE_D + ENGINE_D + ENGINE_BB + ENGINE_D + ENGINE_G + ENGINE_G + ENGINE_A + ENGINE_A,
          b: ENGINE_BB + ENGINE_C + ENGINE_D + ENGINE_D + ENGINE_BB + ENGINE_C + ENGINE_F + ENGINE_A,
        },
      },
      { instrument: 'strings', volume: 0.32, reverb: 0.3, hold: 1, lowest: 53, on: 'a a2 b c a3' },
      { instrument: 'strings', volume: 0.4, reverb: 0.2, lowest: 38, figure: '0:16', on: 'a a2 b c a3' },
      { instrument: 'choir', volume: 0.3, reverb: 0.4, hold: 1, lowest: 57, on: 'a2 c a3' },
      {
        instrument: 'harp',
        volume: 0.45,
        reverb: 0.25,
        lowest: 50,
        voicing: 'fold',
        figure: '0:2 1 2 3 2 1 2 1',
        on: 'c',
      },
      {
        instrument: 'drum',
        volume: 0.5,
        reverb: 0.2,
        role: 'perc',
        loop: 1,
        on: 'a a2 b a3',
        lines: 'B:6 K:2 S:4 K:4',
      },
      { instrument: 'drum', volume: 0.5, reverb: 0.3, role: 'perc', loop: 1, on: 'i c', lines: 'B:16_' },
      {
        instrument: 'drum',
        volume: 0.34,
        reverb: 0.12,
        role: 'perc',
        loop: 1,
        on: 'a2 b a3',
        lines: 'H:2 H_ H H_ H H_ H H_',
      },
      {
        instrument: 'drum',
        volume: 0.42,
        reverb: 0.2,
        role: 'perc',
        loop: 1,
        on: 'a a2 b a3',
        lines: '-:112 T:2 T U U T T U U',
      },
      { instrument: 'drum', volume: 0.52, reverb: 0.3, role: 'perc', loop: 1, on: 'i c', lines: '-:48 C:16' },
      { instrument: 'drum', volume: 0.42, reverb: 0.2, role: 'perc', on: 'i', lines: '-:56 T:2 T U U' }, // the toms hand the intro to the horns
    ],
  }),
);
