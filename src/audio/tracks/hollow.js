// Fallback score: `hollow`. Beneath the Lantern: Gloam, stone, and the light that was held. A song with no tune.
// D minor, 4/4, 54 beats a minute, 16 bars (71 s). Form a b. Almost nothing moves: a low D, a slow heartbeat
// on the big drum, and voices that try to hum the "come home" head and cannot. It is BROKEN here on purpose:
//   bars 2-4    A D C ... and it stops
//   bars 5-7    A D C Bb, and then A flat, a semitone under the note it left: the walk home misses
//   bars 9-12   A C: the leap falls short, and the line sinks, Bb, G
// In bars 13-14 glass bells sound three notes of an E flat chord, far up: the flame, still there.
//   a   D5 D5 Bb/D Bb/D | D5 Gm/D Ddim D5
//   b   Dm Dm/C Bb Gm | EbM7 EbM7 A5 A5      the bare fifth on A leads back to the bare fifth on D
// Listed tones outside the scale: A flat (the broken note) and E flat.
import { defineTrack } from '../../core/registry.js';
import { score } from './_score.js';

defineTrack(
  'hollow',
  score({
    key: 'd',
    mode: 'minor',
    chroma: ['ab', 'eb'],
    bpm: 54,
    stepsPerBar: 16,
    form: 'a b',
    chords: {
      a: 'd5 | d5 | bb/d | bb/d | d5 | gm/d | ddim | d5',
      b: 'dm | dm/c | bb | gm | ebM7 | ebM7 | a5 | a5',
    },
    voices: [
      {
        instrument: 'choir',
        volume: 0.8,
        reverb: 0.5,
        role: 'lead',
        lines: {
          a: '-:24 a3:8 | d4:12 -:4 | c4:8 -:8 | -:8 a3:8 | d4:8 c4:4 bb3:4 | ab3:12 -:4 | -:16',
          b: '-:8 a3:8 | c4:12 -:4 | bb3:16 | g3:12 -:4 | -:32 | e4:16 | a3:8 -:8',
        },
      },
      {
        instrument: 'glass',
        volume: 0.38,
        reverb: 0.55,
        role: 'lead',
        lines: { b: '-:64 | g5:8 bb5:8 | d6:16 | -:16 | -:8 a5:8' },
      },
      { instrument: 'strings', volume: 0.81, velocity: 0.55, reverb: 0.4, hold: 1, lowest: 50 },
      { instrument: 'strings', volume: 0.73, velocity: 0.55, reverb: 0.25, lowest: 34, figure: '0:16' },
      { instrument: 'drum', volume: 0.44, reverb: 0.35, role: 'perc', loop: 1, lines: 'B:2 B:14_ -:16' },
    ],
  }),
);
