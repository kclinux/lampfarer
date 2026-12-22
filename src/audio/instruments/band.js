// The instruments of the fallback score. ARCHITECTURE 3.10: fn(audioCtx, out, time, midi, len, velocity)
// schedules ONE note: start time `time`, MIDI pitch, held for len seconds, strength velocity 0..1.
// A small folk band with an orchestra behind it, to sit beside the recorded score: harp, plucked strings,
// flute, reed, fiddle, string section, low strings, horn, voices and glass bells. Drums are in drums.js.
// One note peaks near 0.4 at velocity 1 where it enters the voice, so a chord has room. Each instrument has a
// place between the speakers (harp a little left, flute a little right, and so on).
import { defineInstrument } from '../../core/registry.js';
import { Synth } from '../synth.js';
import { fall, held, osc, vibrato, filter, gain, airy, place, hertz } from './_kit.js';
import { clamp } from '../../core/mathx.js';

// Harp: a string that starts bright and rings on as a pure tone. Low strings ring longer.
defineInstrument('harp', function (audioCtx, out, time, midi, len, velocity) {
  const frequency = hertz(midi),
    to = place(audioCtx, out, -0.3);
  const t0 = time + Synth.random() * 0.007; // no finger is exactly on time
  const ring = clamp(2.5 - (midi - 52) * 0.035, 0.9, 2.8);
  const gainNode = gain(audioCtx, 0),
    depth = gain(audioCtx, 0);
  const end = fall(gainNode.gain, t0, 0.4 * velocity, 0.003, ring);
  const carrier = osc(audioCtx, 'sine', frequency, t0, end),
    modulator = osc(audioCtx, 'sine', frequency, t0, end);
  // The brightness: full at the pluck, most of it gone in a third of a second, a little left while the string rings.
  const bright = frequency * (1.3 + 2.4 * velocity) * clamp(1.25 - (midi - 48) / 50, 0.45, 1.2);
  depth.gain.setValueAtTime(bright, t0);
  depth.gain.linearRampToValueAtTime(bright * 0.45, t0 + 0.09);
  depth.gain.linearRampToValueAtTime(bright * 0.16, t0 + 0.32);
  depth.gain.linearRampToValueAtTime(bright * 0.06, end);
  modulator.connect(depth);
  depth.connect(carrier.frequency);
  carrier.connect(gainNode);
  gainNode.connect(to);
  Synth.click(audioCtx, to, { startTime: t0, volume: 0.035 + 0.05 * velocity, frequency: 3400 }); // the fingertip leaving the string
  // and the string's first bright snap
  fall(airy(audioCtx, to, t0, t0 + 0.07, 3000, 1.2).gain, t0, 0.45 * velocity, 0.001, 0.045);
});

// Plucked low strings (pizzicato): short, round, darker than the harp.
defineInstrument('pizz', function (audioCtx, out, time, midi, len, velocity) {
  const frequency = hertz(midi),
    to = place(audioCtx, out, 0.22);
  const decay = clamp(0.8 - (midi - 36) * 0.011, 0.26, 0.85);
  const gainNode = gain(audioCtx, 0),
    lowpass = filter(audioCtx, 'lowpass', 1000, 0.8);
  const end = fall(gainNode.gain, time, 0.3 * velocity, 0.003, decay);
  lowpass.frequency.setValueAtTime(Math.min(frequency * (5 + 8 * velocity), 7000), time);
  lowpass.frequency.exponentialRampToValueAtTime(Math.max(frequency * 1.3, 110), time + decay * 0.5);
  osc(audioCtx, 'sawtooth', frequency, time, end).connect(lowpass);
  osc(audioCtx, 'triangle', frequency, time, end).connect(lowpass);
  lowpass.connect(gainNode);
  gainNode.connect(to);
  // The finger's snap. Next to nothing on the bass notes, which have no business above a few kHz.
  fall(
    airy(audioCtx, to, time, time + 0.06, 2500, 1.2).gain,
    time,
    0.3 * velocity * clamp((midi - 45) / 24, 0.05, 1),
    0.001,
    0.035,
  );
});

// Wooden flute: a pure tone with its octave, a breath at the start, and a slow waver once the note is held.
defineInstrument('flute', function (audioCtx, out, time, midi, len, velocity) {
  const frequency = hertz(midi),
    to = place(audioCtx, out, 0.18);
  const gainNode = gain(audioCtx, 0),
    harmonic2 = gain(audioCtx, 0.18 + 0.22 * velocity),
    harmonic3 = gain(audioCtx, 0.05 + 0.08 * velocity);
  const end = held(gainNode.gain, time, len, 0.36 * velocity, 0.055, 0.25, 0.84, 0.15);
  const partial1 = osc(audioCtx, 'sine', frequency, time, end),
    partial2 = osc(audioCtx, 'sine', frequency * 2, time, end),
    partial3 = osc(audioCtx, 'sine', frequency * 3, time, end);
  partial1.detune.setValueAtTime(-16, time);
  partial1.detune.linearRampToValueAtTime(0, time + 0.07); // the note is found from just below
  partial2.detune.setValueAtTime(-16, time);
  partial2.detune.linearRampToValueAtTime(0, time + 0.07);
  partial1.connect(gainNode);
  partial2.connect(harmonic2);
  harmonic2.connect(gainNode);
  partial3.connect(harmonic3);
  harmonic3.connect(gainNode);
  gainNode.connect(to);
  vibrato(audioCtx, [partial1, partial2, partial3], time, end, 5.1, 8, 0.24);
  // The breath: strongest as the note speaks, then a steady whisper under the tone.
  held(
    airy(audioCtx, to, time, end, Math.min(2700 + frequency * 0.8, 3600), 1.1).gain,
    time,
    len,
    0.27 * velocity,
    0.02,
    0.12,
    0.4,
    0.1,
  );
});

// Reed pipe: hollow and a little nasal, for the lines that search.
defineInstrument('reed', function (audioCtx, out, time, midi, len, velocity) {
  const frequency = hertz(midi),
    to = place(audioCtx, out, -0.12);
  const gainNode = gain(audioCtx, 0),
    lowpass = filter(audioCtx, 'lowpass', Math.min(frequency * (4.5 + 3 * velocity), 5200), 1.1);
  const end = held(gainNode.gain, time, len, 0.17 * velocity, 0.045, 0.2, 0.86, 0.11);
  const oscA = osc(audioCtx, 'square', frequency, time, end),
    oscB = osc(audioCtx, 'sawtooth', frequency, time, end, 4);
  oscA.connect(lowpass);
  oscB.connect(lowpass);
  lowpass.connect(gainNode);
  gainNode.connect(to);
  vibrato(audioCtx, [oscA, oscB], time, end, 4.8, 7, 0.3);
});

// Fiddle: one bowed string with a singing waver. The bow bites first, then the tone opens.
defineInstrument('fiddle', function (audioCtx, out, time, midi, len, velocity) {
  const frequency = hertz(midi),
    to = place(audioCtx, out, -0.2);
  const top = Math.min(frequency * (6 + 5 * velocity), 6000);
  const gainNode = gain(audioCtx, 0),
    lowpass = filter(audioCtx, 'lowpass', top, 0.9);
  const end = held(gainNode.gain, time, len, 0.2 * velocity, 0.065, 0.3, 0.9, 0.17);
  lowpass.frequency.setValueAtTime(Math.min(frequency * 2.2, top), time);
  lowpass.frequency.linearRampToValueAtTime(top, time + 0.09);
  const oscA = osc(audioCtx, 'sawtooth', frequency, time, end, -4),
    oscB = osc(audioCtx, 'sawtooth', frequency, time, end, 5);
  oscA.connect(lowpass);
  oscB.connect(lowpass);
  lowpass.connect(gainNode);
  gainNode.connect(to);
  vibrato(audioCtx, [oscA, oscB], time, end, 5.6, 11, 0.18);
  // The hair of the bow: clearest on the upper strings.
  held(
    airy(audioCtx, to, time, end, 3200, 1).gain,
    time,
    len,
    0.08 * velocity * clamp((midi - 51) / 14, 0.04, 1),
    0.03,
    0.15,
    0.6,
    0.12,
  );
});

// String section: slow bows, many players a little out of tune with each other. High parts sit left, low parts right.
// A firm bow (velocity above a half) opens the tone; played softly the section stays dark, as `hollow` asks.
defineInstrument('strings', function (audioCtx, out, time, midi, len, velocity) {
  const frequency = hertz(midi),
    to = place(audioCtx, out, midi >= 64 ? -0.28 : midi < 52 ? 0.28 : 0);
  const gainNode = gain(audioCtx, 0),
    lowpass = filter(
      audioCtx,
      'lowpass',
      Math.min(1500 + frequency * (3.5 + 3 * velocity) + 700 * clamp((velocity - 0.5) / 0.3, 0, 1), 6200),
      0.6,
    );
  const end = held(gainNode.gain, time, len, 0.15 * velocity, Math.min(0.32, 0.08 + len * 0.3), 0.4, 0.9, 0.55);
  const spread = 5 + 4 * Synth.random();
  osc(audioCtx, 'sawtooth', frequency, time, end, -spread).connect(lowpass);
  osc(audioCtx, 'sawtooth', frequency, time, end, spread + 1).connect(lowpass);
  lowpass.connect(gainNode);
  gainNode.connect(to);
});

// Low strings played short and firm: the engine under the fights.
defineInstrument('cello', function (audioCtx, out, time, midi, len, velocity) {
  const frequency = hertz(midi),
    to = place(audioCtx, out, 0.25);
  const gainNode = gain(audioCtx, 0),
    lowpass = filter(audioCtx, 'lowpass', Math.min(frequency * (5 + 5 * velocity), 3800), 0.8);
  const end = held(gainNode.gain, time, len, 0.2 * velocity, 0.025, 0.12, 0.8, 0.09);
  osc(audioCtx, 'sawtooth', frequency, time, end, -3).connect(lowpass);
  osc(audioCtx, 'sawtooth', frequency, time, end, 4).connect(lowpass);
  lowpass.connect(gainNode);
  gainNode.connect(to);
});

// Horn: the tone opens as the player leans in, then settles. Louder is brighter.
defineInstrument('horn', function (audioCtx, out, time, midi, len, velocity) {
  const frequency = hertz(midi),
    to = place(audioCtx, out, 0.3);
  const gainNode = gain(audioCtx, 0),
    lowpass = filter(audioCtx, 'lowpass', frequency * 1.3, 1.3);
  const end = held(gainNode.gain, time, len, 0.24 * velocity, 0.05, 0.3, 0.82, 0.16);
  lowpass.frequency.setValueAtTime(frequency * 1.3, time);
  lowpass.frequency.linearRampToValueAtTime(Math.min(frequency * (3 + 4 * velocity), 5000), time + 0.07);
  lowpass.frequency.linearRampToValueAtTime(Math.min(frequency * (2.4 + 2.2 * velocity), 3800), time + 0.4);
  osc(audioCtx, 'sawtooth', frequency, time, end, -3).connect(lowpass);
  osc(audioCtx, 'sawtooth', frequency, time, end, 3).connect(lowpass);
  lowpass.connect(gainNode);
  gainNode.connect(to);
});

// Voices humming without words: two sources through three fixed mouth resonances.
defineInstrument('choir', function (audioCtx, out, time, midi, len, velocity) {
  const frequency = hertz(midi),
    to = place(audioCtx, out, midi >= 60 ? 0.2 : -0.2);
  const gainNode = gain(audioCtx, 0),
    mix = gain(audioCtx, 1);
  const end = held(
    gainNode.gain,
    time,
    len,
    0.5 * velocity * clamp(1.15 - (midi - 55) * 0.025, 0.55, 1.15),
    Math.min(0.4, 0.1 + len * 0.3),
    0.4,
    0.9,
    0.6,
  );
  const oscA = osc(audioCtx, 'sawtooth', frequency, time, end, -8),
    oscB = osc(audioCtx, 'sawtooth', frequency, time, end, 7);
  oscA.connect(mix);
  oscB.connect(mix);
  const formant1 = filter(audioCtx, 'bandpass', Math.max(430, frequency * 1.02), 3.5),
    formant2 = filter(audioCtx, 'bandpass', 860, 5),
    formant3 = filter(audioCtx, 'bandpass', 2900, 5),
    formant3Gain = gain(audioCtx, 0.6);
  mix.connect(formant1);
  mix.connect(formant2);
  mix.connect(formant3);
  formant1.connect(gainNode);
  formant2.connect(gainNode);
  formant3.connect(formant3Gain);
  formant3Gain.connect(gainNode);
  gainNode.connect(to);
  vibrato(audioCtx, [oscA, oscB], time, end, 4.6, 9, 0.35);
});

// Glass bells: a struck crystal. The strike is bright and out of tune with itself, the ring is pure and long.
defineInstrument('glass', function (audioCtx, out, time, midi, len, velocity) {
  const frequency = hertz(midi),
    to = place(audioCtx, out, 0.3);
  const ring = clamp(3 - (midi - 60) * 0.035, 1.3, 3.3);
  const gainNode = gain(audioCtx, 0),
    depth = gain(audioCtx, 0),
    shimmer = gain(audioCtx, 0);
  const end = fall(gainNode.gain, time, 0.34 * velocity, 0.002, ring);
  const carrier = osc(audioCtx, 'sine', frequency, time, end),
    modulator = osc(audioCtx, 'sine', frequency * 3.5, time, end);
  fall(depth.gain, time, frequency * 3.5 * (0.35 + 0.8 * velocity), 0.001, 0.5);
  modulator.connect(depth);
  depth.connect(carrier.frequency);
  carrier.connect(gainNode);
  gainNode.connect(to);
  const shimmerEnd = fall(shimmer.gain, time, 0.045 * velocity, 0.001, 0.3);
  osc(audioCtx, 'sine', Math.min(frequency * 5.4, 12000), time, shimmerEnd).connect(shimmer);
  shimmer.connect(to);
});
