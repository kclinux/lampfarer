// Kernel sample: the copyable example of defineInstrument. Debug build only; the real
// instruments live in src/audio/instruments/.
//
// fn(audioCtx, out, time, midi, len, velocity) schedules ONE note: it starts at context time `time`, has the pitch of
// the MIDI note number `midi` (Synth.hertz turns it into Hz), is held for `len` seconds, and is played
// at strength `velocity` (0..1). Connect to `out` and return nothing. A release may ring past time + len.
// The track sets the voice volume; keep one note near 0.5 at velocity 1 so chords have room.
import { defineInstrument } from '../../core/registry.js';
import { Synth } from '../synth.js';

// The plainest instrument: one sine with a soft start and end.
defineInstrument('zz_kernel_sine', function (audioCtx, out, time, midi, len, velocity) {
  Synth.tone(audioCtx, out, {
    type: 'sine',
    frequency: Synth.hertz(midi),
    startTime: time,
    duration: len + 0.12,
    volume: 0.5 * velocity,
    attack: 0.03,
    release: 0.12,
  });
});

// A plucked string: FM that starts bright and goes dull, over a quiet triangle an octave down.
defineInstrument('zz_kernel_pluck', function (audioCtx, out, time, midi, len, velocity) {
  const frequency = Synth.hertz(midi),
    duration = Math.max(0.3, len + 0.25);
  Synth.frequencyModulation(audioCtx, out, {
    frequency,
    ratio: 2,
    index: 1.8 * velocity,
    index2: 0.05,
    startTime: time,
    duration,
    volume: 0.42 * velocity,
    attack: 0.004,
    release: duration * 0.8,
  });
  Synth.tone(audioCtx, out, {
    type: 'triangle',
    frequency: frequency * 0.5,
    startTime: time,
    duration: duration * 0.6,
    volume: 0.12 * velocity,
    attack: 0.004,
    release: duration * 0.5,
  });
});
