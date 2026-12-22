// Kernel sample: the copyable example of defineTrack. Debug build only; the real fallback score
// lives in src/audio/tracks/<trackId>.js, one file per id of TRACK_IDS.
//
// The sequencer loops the track for ever. One step is a quarter of a beat (a sixteenth note), so
// stepsPerBar 16 is 4/4 and 12 is 3/4. A note is [bar, step, midi, lenSteps, velocity]:
//   bar and step count from 0; midi 60 is middle C; lenSteps is how long it is held; velocity is 0..1 (0.8 if
//   left out).
// A note may ring over the end of the last bar into the first: that is what makes a loop seamless.
// Each voice plays one instrument. `volume` is the voice volume, `reverb` its send to the shared reverb (0.1 if
// left out).
import { defineTrack } from '../../core/registry.js';

defineTrack('zz_kernel_track', {
  bpm: 96,
  bars: 4,
  stepsPerBar: 16,
  voices: [
    {
      instrument: 'zz_kernel_sine',
      volume: 0.4,
      reverb: 0.2,
      notes: [
        // two held chords: A minor, then F major
        [0, 0, 57, 32, 0.7],
        [0, 0, 60, 32, 0.6],
        [0, 0, 64, 32, 0.6],
        [2, 0, 53, 32, 0.7],
        [2, 0, 57, 32, 0.6],
        [2, 0, 60, 32, 0.6],
      ],
    },
    {
      instrument: 'zz_kernel_pluck',
      volume: 0.5,
      notes: [
        // a rising figure in eighth notes
        [0, 0, 69, 2],
        [0, 4, 72, 2],
        [0, 8, 76, 2],
        [0, 12, 72, 2, 0.6],
        [1, 0, 69, 2],
        [1, 4, 72, 2],
        [1, 8, 76, 2],
        [1, 12, 81, 4, 0.9],
        [2, 0, 65, 2],
        [2, 4, 69, 2],
        [2, 8, 72, 2],
        [2, 12, 69, 2, 0.6],
        [3, 0, 65, 2],
        [3, 4, 69, 2],
        [3, 8, 72, 2],
        [3, 12, 77, 4, 0.9],
      ],
    },
  ],
});
