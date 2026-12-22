// Fallback score: `cinderforge`. The Lampwrights' foundry in a warm volcano: brass, red rock, great bellows.
// D minor, 4/4, 108 beats a minute, 32 bars (71 s). Form a a2 b a3. A work song: the anvil rings on two and
// four, low strings hammer three-three-two, and the bellows (a cymbal swell) fill every fourth bar.
// The horn drives the "come home" head with a pushed rhythm (A D C Bb A in one bar), then climbs to the top A.
//   a   Dm Dm Bb C | Dm Dm Eb A        horn
//   a2  the same, a fiddle an octave above the horn, strings, the big drum
//   b   F C Dm Bb | F C Gm-Eb Asus-A   the generous middle: fiddle and reed in octaves, no anvil
//   a3  as a2
// Listed tones outside the scale: E flat (the chord a semitone above home: the heat) and C sharp (over A).
import { defineTrack } from '../../core/registry.js';
import { score } from './_score.js';

defineTrack(
  'cinderforge',
  score({
    key: 'd',
    mode: 'minor',
    chroma: ['eb', 'c#'],
    bpm: 108,
    stepsPerBar: 16,
    form: 'a a2 b a3',
    like: { a2: 'a', a3: 'a' },
    chords: {
      a: 'dm | dm | bb | c | dm | dm | eb | a',
      b: 'f | c | dm | bb | f | c | gm:8 eb:8 | asus4:8 a:8',
    },
    voices: [
      {
        instrument: 'horn',
        volume: 0.8,
        reverb: 0.25,
        role: 'lead',
        lines: {
          a: 'a3:3 d4:5 c4:4 bb3:4 | a3:14 -:2 | bb3:3 d4:5 f4:8 | e4:8 c4:4 e4:4 | f4:8 d4:4 e4:4 | f4:4 g4:4 a4:8 | g4:8 bb4:8 | a4:12 -:4',
        },
      },
      {
        instrument: 'fiddle',
        volume: 0.66,
        reverb: 0.28,
        role: 'lead',
        lines: {
          b: 'c5:8 a4:4 c5:4 | e5:12 c5:4 | d5:8 f5:4 e5:4 | d5:12 -:4 | c5:8 a4:4 c5:4 | e5:8 g5:8 | d5:4 bb4 eb5 g5 | e5:8 c#5:8',
        },
      },
      { instrument: 'fiddle', volume: 0.34, reverb: 0.28, from: 0, transpose: 12, on: 'a2 a3' },
      { instrument: 'reed', volume: 0.4, reverb: 0.25, from: 1, transpose: -12, on: 'b' },
      { instrument: 'cello', volume: 0.46, reverb: 0.12, lowest: 38, figure: '0:2^ 0 2 0^ 0 2 0^ 2' },
      { instrument: 'strings', volume: 0.44, reverb: 0.3, hold: 1, lowest: 53, on: 'a2 b a3' },
      {
        instrument: 'drum',
        volume: 0.36,
        reverb: 0.15,
        role: 'perc',
        loop: 1,
        on: 'a a2 a3',
        lines: 'K:4 A:4 K:2 K:2 A:4',
      },
      { instrument: 'drum', volume: 0.4, reverb: 0.15, role: 'perc', loop: 1, on: 'b', lines: 'K:4 H:4 R:4 H:4' },
      { instrument: 'drum', volume: 0.5, reverb: 0.3, role: 'perc', loop: 1, lines: '-:48 C:16' },
      { instrument: 'drum', volume: 0.28, reverb: 0.25, role: 'perc', loop: 1, on: 'a2 a3', lines: 'B:32' },
      // two toms at the end of the first eight bars, so the full band does not arrive out of nothing
      { instrument: 'drum', volume: 0.42, reverb: 0.2, role: 'perc', on: 'a', lines: '-:120 T:2 T U U' },
    ],
  }),
);
