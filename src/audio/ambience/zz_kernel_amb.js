// Kernel sample: the copyable example of defineAmbience. Debug build only; the real beds live in
// src/audio/ambience/<id>.js, one per id of AMBIENCE_IDS except 'none'.
//
// build(audioCtx, out) starts a bed that plays until it is stopped, and returns { stop(t), tick(t) }.
//   stop(t)  stop every source at context time t. The kernel has faded the bed to silence by then.
//   tick(t)  optional. Called every step with the context time. Use it to schedule a sparse sound
//            (a bird, a drip) a moment ahead. It must do nothing, and allocate nothing, most of the time.
// The kernel fades the bed in and out and sets its volume. Keep a bed quiet: it sits under everything.
// Randomness comes from Synth.random() only.
import { defineAmbience } from '../../core/registry.js';
import { Synth } from '../synth.js';

defineAmbience('zz_kernel_amb', {
  build(audioCtx, out) {
    const t0 = audioCtx.currentTime;
    // The bed: the shared noise, low-passed into a rumble of air, swelling slowly.
    const src = audioCtx.createBufferSource(),
      lowpass = audioCtx.createBiquadFilter(),
      gain = audioCtx.createGain();
    src.buffer = Synth.noiseBuffer(audioCtx);
    src.loop = true;
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 420;
    lowpass.Q.value = 0.4;
    gain.gain.value = 0.3;
    const lfo = audioCtx.createOscillator(),
      depth = audioCtx.createGain();
    lfo.frequency.value = 0.13; // one swell every 8 seconds or so
    depth.gain.value = 0.12;
    lfo.connect(depth);
    depth.connect(gain.gain);
    src.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(out);
    src.start(t0);
    lfo.start(t0);
    // A drip every 2 to 5 seconds.
    let next = t0 + 1.5;
    return {
      tick(time) {
        if (time + 0.2 < next) return;
        if (next < time) next = time + 0.05; // the game stood still for a while: do not catch up
        Synth.tone(audioCtx, out, {
          frequency: 1400 + 500 * Synth.random(),
          endFrequency: 900,
          startTime: next,
          duration: 0.09,
          volume: 0.1,
          attack: 0.002,
          release: 0.08,
        });
        next += 2 + 3 * Synth.random();
      },
      stop(time) {
        src.stop(time);
        lfo.stop(time);
      },
    };
  },
});
