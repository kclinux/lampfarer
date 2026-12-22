// Thornwood: wind moving through overgrown ruins at dusk. Leaves (a band of noise that gusts on two slow
// unrelated cycles), a low wash of air, birds calling in short phrases of rising and falling chirps, and now and
// then a rustle close by. Birdsong is made up from random slides, never a known call; it is rare (about four short
// phrases a minute), soft and often far, so a wrong guess about how it sounds cannot wear on the player.
import { defineAmbience } from '../../core/registry.js';
import { Synth } from '../synth.js';
import { air, lfo, every, stopAll } from './_bed.js';

defineAmbience('forest', {
  build(audioCtx, out) {
    const t0 = audioCtx.currentTime,
      random = Synth.random;
    const leaves = air(audioCtx, out, t0, 'bandpass', 1700, 0.5, 0.07, 1.03);
    const high = air(audioCtx, out, t0, 'bandpass', 3200, 0.8, 0.025, 0.77);
    const low = air(audioCtx, out, t0, 'lowpass', 260, 0.5, 0.2, 0.61);
    const sources = [
      leaves.src,
      high.src,
      low.src,
      lfo(audioCtx, leaves.gain.gain, t0, 0.083, 0.04),
      lfo(audioCtx, leaves.filter.frequency, t0, 0.051, 600),
      lfo(audioCtx, high.gain.gain, t0, 0.127, 0.015),
      lfo(audioCtx, low.gain.gain, t0, 0.043, 0.06),
    ];
    const birds = every(
      t0 + 4 + 6 * random(),
      () => 9 + 12 * random(),
      (time) => {
        const base = 1900 + 1000 * random(),
          count = 1 + Math.floor(3 * random()),
          up = random() < 0.5,
          far = 0.5 + 0.5 * random();
        for (let i = 0; i < count; i++) {
          const frequency = base * (0.92 + 0.16 * random()),
            duration = 0.05 + 0.06 * random();
          Synth.tone(audioCtx, out, {
            frequency,
            endFrequency: up ? frequency * 1.15 : frequency * 0.85,
            startTime: time + i * (0.1 + 0.08 * random()),
            duration,
            volume: (0.009 + 0.006 * random()) * far,
            attack: 0.015,
            release: duration * 0.7,
          });
        }
      },
    );
    const rustle = every(
      t0 + 4 + 5 * random(),
      () => 6 + 9 * random(),
      (time) => {
        Synth.noise(audioCtx, out, {
          filter: 'bandpass',
          frequency: 2500 + 1500 * random(),
          endFrequency: 1800,
          Q: 0.9,
          startTime: time,
          duration: 0.35 + 0.3 * random(),
          volume: 0.05,
          attack: 0.08,
          release: 0.25,
        });
      },
    );
    return {
      tick(time) {
        birds(time);
        rustle(time);
      },
      stop(time) {
        stopAll(sources, time);
      },
    };
  },
});
