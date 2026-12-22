// Fallback score: `subboss`. The three lost Wardens: people the dark took. The fight is a release, not a slaughter.
// D minor, 6/8, 152 quarter beats a minute (101 dotted beats), 48 bars (57 s). Form i a a2 b c a3.
// Low strings gallop underneath; above them the fiddle pleads with the "come home" head, twice in every a
// (from A: A D C Bb A, then from D: D G F E D), and in c the horn and the fiddle hand it back and forth.
//   i   Dm, eight bars               the gallop alone, then the horn calls the leap, A to D, twice
//   a   Dm Bb Gm A (two bars each)   fiddle
//   a2  the same, a horn an octave under the fiddle, strings, the big drum
//   b   Bb F Gm A                    the person inside: a long warm line, the drums step back
//   c   Gm Dm Eb A                   horn from D, fiddle from A, horn from G, fiddle climbs the A chord
//   a3  as a2
// Listed tones outside the scale: C sharp (over A) and E flat (the chord in c).
import { defineTrack } from '../../core/registry.js';
import { score } from './_score.js';

defineTrack(
  'subboss',
  score({
    key: 'd',
    mode: 'minor',
    chroma: ['c#', 'eb'],
    bpm: 152,
    stepsPerBar: 12,
    beat: 6,
    form: 'i a a2 b c a3',
    like: { a2: 'a', a3: 'a' },
    chords: { i: 'dm:96', a: 'dm:24 bb gm a', b: 'bb:24 f gm a', c: 'gm:24 dm eb a' },
    voices: [
      {
        instrument: 'fiddle',
        volume: 0.72,
        reverb: 0.26,
        role: 'lead',
        lines: {
          a: 'a4:6 d5:6 | c5:4 bb4:2 a4:6 | bb4:6 d5:6 | f5:8 d5:4 | d5:6 g5:6 | f5:4 e5:2 d5:6 | c#5:6 e5:6 | a4:12',
          b: 'd5:12 | f5:8 d5:4 | c5:12 | a4:8 c5:4 | d5:6 bb4:6 | g4:12 | a4:6 c#5:6 | e5:12',
          c: '-:24 | a4:6 d5:6 | c5:4 bb4:2 a4:6 | -:24 | a4:6 c#5:6 | e5:12',
        },
      },
      { instrument: 'horn', volume: 0.5, reverb: 0.25, from: 0, transpose: -12, on: 'a2 a3' },
      {
        instrument: 'horn',
        volume: 0.62,
        reverb: 0.25,
        role: 'lead',
        lines: {
          i: '-:48 | a3:6 d4:18 | a3:6 d4:18',
          c: 'd4:6 g4:6 | f4:4 e4:2 d4:6 | -:24 | g3:6 c4:6 | bb3:4 a3:2 g3:6 | -:24',
        },
      },
      { instrument: 'flute', volume: 0.46, reverb: 0.3, from: 0, on: 'b' },
      { instrument: 'cello', volume: 0.46, reverb: 0.12, lowest: 38, figure: '0:2^ 0 2 0^ 2 3' },
      { instrument: 'strings', volume: 0.44, reverb: 0.3, hold: 1, lowest: 53, on: 'a2 b c a3' },
      {
        instrument: 'drum',
        volume: 0.45,
        reverb: 0.15,
        role: 'perc',
        loop: 1,
        on: 'i a a2 c a3',
        lines: 'K:6 S:4 K:2',
      },
      { instrument: 'drum', volume: 0.4, reverb: 0.15, role: 'perc', loop: 1, on: 'b', lines: 'K:12' },
      {
        instrument: 'drum',
        volume: 0.36,
        reverb: 0.12,
        role: 'perc',
        loop: 1,
        on: 'a a2 b c a3',
        lines: 'H:2 H_ H_ H H_ H_',
      },
      { instrument: 'drum', volume: 0.42, reverb: 0.2, role: 'perc', loop: 1, lines: '-:84 T:2 T T U U U' },
      { instrument: 'drum', volume: 0.45, reverb: 0.25, role: 'perc', loop: 1, on: 'a2 c a3', lines: 'B:24_' },
    ],
  }),
);
