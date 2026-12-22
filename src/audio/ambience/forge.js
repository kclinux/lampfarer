// Cinderforge: the Lampwrights' foundry inside a volcano. A low rumble and hum, great bellows breathing in
// and out (a band of noise whose level rises and falls every few seconds), fire crackling, steam hissing now and
// then, and distant metal ringing as if something old were still being worked.
import { defineAmbience } from '../../core/registry.js';
import { Synth } from '../synth.js';
import { bell, METAL } from '../sfx/_kit.js';
import { air, hum, lfo, every, stopAll } from './_bed.js';

defineAmbience('forge', {
  build(audioCtx, out) {
    const t0 = audioCtx.currentTime,
      random = Synth.random;
    const rumble = air(audioCtx, out, t0, 'lowpass', 140, 0.7, 0.38, 0.67);
    const bellows = air(audioCtx, out, t0, 'bandpass', 480, 0.8, 0.07, 0.89);
    const roar = air(audioCtx, out, t0, 'bandpass', 1400, 0.6, 0.012, 1.17);
    const sources = [
      rumble.src,
      bellows.src,
      roar.src,
      hum(audioCtx, out, t0, 49, 0.04),
      hum(audioCtx, out, t0, 98.3, 0.012),
      lfo(audioCtx, bellows.gain.gain, t0, 0.21, 0.065),
      lfo(audioCtx, bellows.filter.frequency, t0, 0.21, 120),
      lfo(audioCtx, rumble.gain.gain, t0, 0.057, 0.1),
    ];
    const crackle = every(
      t0 + 0.3,
      () => 0.08 + 0.6 * random(),
      (time) =>
        Synth.click(audioCtx, out, {
          startTime: time,
          volume: 0.025 + 0.04 * random(),
          frequency: 2000 + 3000 * random(),
        }),
    );
    const clank = every(
      t0 + 3 + 3 * random(),
      () => 4 + 6 * random(),
      (time) => {
        bell(audioCtx, out, METAL, 140 + 160 * random(), time, 1.1, 0.03);
        if (random() < 0.4) bell(audioCtx, out, METAL, 150 + 160 * random(), time + 0.45, 0.9, 0.02);
      },
    );
    const steam = every(
      t0 + 7 + 5 * random(),
      () => 9 + 10 * random(),
      (time) => {
        Synth.noise(audioCtx, out, {
          filter: 'bandpass',
          frequency: 5000,
          endFrequency: 3500,
          Q: 0.7,
          startTime: time,
          duration: 1.2 + random(),
          volume: 0.03,
          attack: 0.3,
          release: 0.8,
        });
      },
    );
    return {
      tick(time) {
        crackle(time);
        clank(time);
        steam(time);
      },
      stop(time) {
        stopAll(sources, time);
      },
    };
  },
});
