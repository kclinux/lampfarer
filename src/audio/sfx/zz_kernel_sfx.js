// Kernel sample: the copyable example of defineSfx. Debug build only; the real effects live in
// src/audio/sfx/<group>.js (several per file is fine) and use the ids of ARCHITECTURE 3.10.
//
// build(audioCtx, out, time, play) creates the sound from `time` on the context `audioCtx`, connects it to `out`, and
// returns its total length in seconds (the kernel cuts the voice a moment after that).
//   play.pitch     the pitch factor of this play: Sfx.play's `pitch` times the random pitchVariation. Multiply
//                  your frequencies by it.
//   play.random()  a random number in [0, 1) for this play. Never use Math.random, Rng.game or Rng.fx here.
// Do not touch `out` itself (its gain is the voice volume), and do not use audioCtx.currentTime: use time.
// A good effect has three layers: a transient (click), a body, and a tail.
import { defineSfx } from '../../core/registry.js';
import { Synth } from '../synth.js';

// A short hit: click + thump + a puff of noise.
defineSfx('zz_kernel_hit', {
  volume: 0.9, // base volume 0..1
  pitchVariation: 0.06, // each play is up to 6% higher or lower
  cooldown: 0.03, // seconds before this id may play again
  maxVoices: 4, // of this id at once; a fifth play makes the oldest give way
  reverb: 0.15, // how much goes to the shared reverb, 0..1
  build(audioCtx, out, time, play) {
    Synth.click(audioCtx, out, { startTime: time, volume: 0.5, frequency: 3200 * play.pitch }); // transient
    Synth.thump(audioCtx, out, {
      startTime: time,
      frequency: 150 * play.pitch,
      endFrequency: 48,
      duration: 0.16,
      volume: 0.8,
    }); // body
    Synth.noise(audioCtx, out, {
      startTime: time + 0.01,
      duration: 0.22,
      volume: 0.3,
      frequency: 1800 * play.pitch,
      endFrequency: 500,
      Q: 0.8,
      release: 0.2,
    }); // tail
    return 0.24;
  },
});

// A soft two-note chime: FM bell tones with a long tail and more reverb. Every field but build is optional.
defineSfx('zz_kernel_chime', {
  volume: 0.7,
  pitchVariation: 0.02,
  cooldown: 0.08,
  maxVoices: 2,
  reverb: 0.45,
  build(audioCtx, out, time, play) {
    const frequency = 660 * play.pitch;
    const gap = 0.09 + 0.02 * play.random(); // a little different each time
    Synth.click(audioCtx, out, { startTime: time, volume: 0.12, frequency: 5000 });
    Synth.frequencyModulation(audioCtx, out, {
      frequency,
      ratio: 3.5,
      index: 1.4,
      index2: 0,
      startTime: time,
      duration: 0.7,
      volume: 0.45,
      attack: 0.003,
      release: 0.6,
    });
    Synth.frequencyModulation(audioCtx, out, {
      frequency: frequency * 1.5,
      ratio: 3.5,
      index: 1.1,
      index2: 0,
      startTime: time + gap,
      duration: 0.8,
      volume: 0.4,
      attack: 0.003,
      release: 0.7,
    });
    Synth.tone(audioCtx, out, {
      type: 'sine',
      frequency: frequency * 0.5,
      startTime: time,
      duration: 0.5,
      volume: 0.15,
      attack: 0.01,
      release: 0.4,
    });
    return gap + 0.8;
  },
});
