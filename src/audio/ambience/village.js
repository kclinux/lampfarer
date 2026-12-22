// Hearthglade: a lantern-lit village at evening. Soft warm air, a hearth crackling somewhere near, now and
// then a distant wind chime of warm bells and a sleepy bird. The quietest bed: the village is home.
import { defineAmbience } from '../../core/registry.js';
import { Synth } from '../synth.js';
import { bell, WARM, hertz } from '../sfx/_kit.js';
import { air, lfo, every, stopAll } from './_bed.js';

const CHIME = [72, 74, 76, 79, 81, 84];

defineAmbience('village', {
  build(audioCtx, out) {
    const t0 = audioCtx.currentTime,
      random = Synth.random;
    const low = air(audioCtx, out, t0, 'lowpass', 420, 0.5, 0.22, 0.83);
    const middle = air(audioCtx, out, t0, 'bandpass', 1100, 0.6, 0.035, 1.07);
    const sources = [
      low.src,
      middle.src,
      lfo(audioCtx, low.gain.gain, t0, 0.071, 0.07),
      lfo(audioCtx, middle.gain.gain, t0, 0.113, 0.02),
    ];
    const crackle = every(
      t0 + 0.4,
      () => 0.15 + 1.1 * random(),
      (time) =>
        Synth.click(audioCtx, out, {
          startTime: time,
          volume: 0.02 + 0.03 * random(),
          frequency: 1800 + 2500 * random(),
        }),
    );
    const chime = every(
      t0 + 3 + 4 * random(),
      () => 7 + 9 * random(),
      (time) => {
        const count = 2 + Math.floor(2 * random());
        for (let i = 0; i < count; i++) {
          bell(
            audioCtx,
            out,
            WARM,
            hertz(CHIME[Math.floor(random() * CHIME.length)]),
            time + i * (0.18 + 0.2 * random()),
            1.6,
            0.022,
          );
        }
      },
    );
    const bird = every(
      t0 + 6 + 6 * random(),
      () => 11 + 12 * random(),
      (time) => {
        const frequency = 1900 + 500 * random();
        Synth.tone(audioCtx, out, {
          frequency,
          endFrequency: frequency * 1.25,
          startTime: time,
          duration: 0.12,
          volume: 0.02,
          attack: 0.02,
          release: 0.08,
        });
        Synth.tone(audioCtx, out, {
          frequency: frequency * 1.2,
          endFrequency: frequency * 0.95,
          startTime: time + 0.2,
          duration: 0.18,
          volume: 0.018,
          attack: 0.02,
          release: 0.12,
        });
      },
    );
    return {
      tick(time) {
        crackle(time);
        chime(time);
        bird(time);
      },
      stop(time) {
        stopAll(sources, time);
      },
    };
  },
});
