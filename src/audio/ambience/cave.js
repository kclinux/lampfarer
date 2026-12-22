// Glimmerdeep: dark crystal caverns over a frozen lake. Deep still air that swells very slowly, a faint
// glassy shimmer high up, water dripping with a short echo off the walls, and now and then crystal ringing
// somewhere far off.
import { defineAmbience } from '../../core/registry.js';
import { Synth } from '../synth.js';
import { bell, GLASS, hertz } from '../sfx/_kit.js';
import { air, lfo, every, stopAll } from './_bed.js';

const RING = [86, 89, 91, 93, 96, 98];

defineAmbience('cave', {
  build(audioCtx, out) {
    const t0 = audioCtx.currentTime,
      random = Synth.random;
    const deep = air(audioCtx, out, t0, 'lowpass', 190, 0.6, 0.32, 0.71);
    const room = air(audioCtx, out, t0, 'bandpass', 520, 0.7, 0.03, 0.93);
    const glint = air(audioCtx, out, t0, 'bandpass', 6500, 1.2, 0.008, 1.13);
    const sources = [
      deep.src,
      room.src,
      glint.src,
      lfo(audioCtx, deep.gain.gain, t0, 0.047, 0.1),
      lfo(audioCtx, glint.gain.gain, t0, 0.093, 0.006),
    ];
    const drip = every(
      t0 + 0.8,
      () => 1.1 + 3 * random(),
      (time) => {
        const frequency = 1250 + 700 * random(),
          volume = 0.04 + 0.04 * random(),
          echo = 0.11 + 0.14 * random();
        Synth.tone(audioCtx, out, {
          frequency,
          endFrequency: frequency * 0.62,
          startTime: time,
          duration: 0.07,
          volume,
          attack: 0.002,
          release: 0.06,
        });
        Synth.tone(audioCtx, out, {
          frequency,
          endFrequency: frequency * 0.62,
          startTime: time + echo,
          duration: 0.07,
          volume: volume * 0.3,
          attack: 0.002,
          release: 0.06,
        });
        Synth.tone(audioCtx, out, {
          frequency,
          endFrequency: frequency * 0.62,
          startTime: time + 2 * echo,
          duration: 0.07,
          volume: volume * 0.1,
          attack: 0.002,
          release: 0.06,
        });
      },
    );
    const crystal = every(
      t0 + 5 + 4 * random(),
      () => 8 + 9 * random(),
      (time) => {
        bell(audioCtx, out, GLASS, hertz(RING[Math.floor(random() * RING.length)]), time, 1.4, 0.02);
        if (random() < 0.5) {
          bell(
            audioCtx,
            out,
            GLASS,
            hertz(RING[Math.floor(random() * RING.length)]),
            time + 0.3 + 0.4 * random(),
            1.2,
            0.014,
          );
        }
      },
    );
    return {
      tick(time) {
        drip(time);
        crystal(time);
      },
      stop(time) {
        stopAll(sources, time);
      },
    };
  },
});
