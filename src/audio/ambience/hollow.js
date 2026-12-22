// The Hollow: beneath the Lantern, where the Gloam lives. A low hum whose two near-unison sines beat slowly,
// with quiet upper partials so it still reads on small speakers; dark air; now and then a whisper-like swell of
// narrow noise and a deep distant beat, as if something very large were still alive down there.
import { defineAmbience } from '../../core/registry.js';
import { Synth } from '../synth.js';
import { air, hum, lfo, every, stopAll } from './_bed.js';

defineAmbience('hollow', {
  build(audioCtx, out) {
    const t0 = audioCtx.currentTime,
      random = Synth.random;
    const dark = air(audioCtx, out, t0, 'lowpass', 240, 0.6, 0.18, 0.79);
    const breath = air(audioCtx, out, t0, 'bandpass', 700, 1.2, 0.02, 1.09);
    const sources = [
      dark.src,
      breath.src,
      hum(audioCtx, out, t0, 55, 0.036),
      hum(audioCtx, out, t0, 55.37, 0.032),
      hum(audioCtx, out, t0, 110.4, 0.022),
      hum(audioCtx, out, t0, 165.2, 0.012),
      hum(audioCtx, out, t0, 220.9, 0.006),
      lfo(audioCtx, dark.gain.gain, t0, 0.037, 0.055),
      lfo(audioCtx, breath.filter.frequency, t0, 0.061, 200),
      lfo(audioCtx, breath.gain.gain, t0, 0.089, 0.012),
    ];
    const whisper = every(
      t0 + 4 + 4 * random(),
      () => 6 + 7 * random(),
      (time) => {
        const frequency = 900 + 600 * random();
        Synth.noise(audioCtx, out, {
          filter: 'bandpass',
          frequency,
          endFrequency: frequency * (0.7 + 0.6 * random()),
          Q: 4,
          startTime: time,
          duration: 1.6 + random(),
          volume: 0.09,
          attack: 0.7,
          release: 0.8,
        });
      },
    );
    const beat = every(
      t0 + 7 + 6 * random(),
      () => 10 + 10 * random(),
      (time) => {
        Synth.thump(audioCtx, out, { frequency: 70, endFrequency: 38, startTime: time, duration: 0.5, volume: 0.12 });
        Synth.noise(audioCtx, out, {
          filter: 'bandpass',
          frequency: 260,
          endFrequency: 160,
          Q: 1,
          startTime: time,
          duration: 0.4,
          volume: 0.12,
          attack: 0.004,
          release: 0.35,
        });
        Synth.thump(audioCtx, out, {
          frequency: 66,
          endFrequency: 36,
          startTime: time + 0.32,
          duration: 0.45,
          volume: 0.08,
        });
      },
    );
    return {
      tick(time) {
        whisper(time);
        beat(time);
      },
      stop(time) {
        stopAll(sources, time);
      },
    };
  },
});
