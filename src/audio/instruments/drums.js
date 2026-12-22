// The drums of the fallback score. One instrument, `drum`: the MIDI note picks the sound
// (the letters are the names the score notation uses, src/audio/tracks/_score.js):
//   35 B  big drum       36 K  frame drum      37 R  rim tick       38 S  slap
//   42 H  shaker         45 T  low tom         47 U  high tom       49 C  cymbal swell (as long as the note)
//   51 A  anvil          54 M  tambourine
// Hand drums and metal, nothing electric: this is a folk band beside an orchestra.
import { defineInstrument } from '../../core/registry.js';
import { Synth } from '../synth.js';
import { fall, osc, filter, gain, noise, place } from './_kit.js';

/**
 * A burst of noise through one filter with a struck shape.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} to where it goes
 * @param {number} time the context time it starts
 * @param {'lowpass'|'highpass'|'bandpass'|'lowshelf'|'highshelf'|'peaking'|'notch'|'allpass'} type the filter type
 * @param {number} frequency the filter frequency, Hz
 * @param {number} qFactor the filter's Q
 * @param {number} peak the peak level
 * @param {number} attack the rise in seconds
 * @param {number} decay the fall in seconds
 */
function hiss(audioCtx, to, time, type, frequency, qFactor, peak, attack, decay) {
  const gainNode = gain(audioCtx, 0),
    filterNode = filter(audioCtx, type, frequency, qFactor);
  const end = fall(gainNode.gain, time, peak, attack, decay);
  noise(audioCtx, filterNode, time, end);
  filterNode.connect(gainNode);
  gainNode.connect(to);
}

defineInstrument('drum', function (audioCtx, out, time, midi, len, velocity) {
  const note = Math.round(midi);
  /** @type {(frequency: number, endFrequency: number, duration: number, volume: number) => void} the body of a hit */
  const thud = (frequency, endFrequency, duration, volume) =>
    Synth.thump(audioCtx, out, { frequency, endFrequency, startTime: time, duration, volume });
  if (note === 36) {
    // frame drum: a soft low thud with a little skin
    thud(105, 52, 0.24, 0.55 * velocity);
    hiss(audioCtx, out, time, 'bandpass', 700, 0.8, 0.1 * velocity, 0.002, 0.06);
  } else if (note === 35) {
    // big drum: deep, long, felt more than heard
    thud(78, 38, 0.7, 0.62 * velocity);
    hiss(audioCtx, out, time, 'lowpass', 260, 0.6, 0.22 * velocity, 0.004, 0.3);
  } else if (note === 45 || note === 47) {
    // toms
    const frequency = note === 45 ? 132 : 188;
    Synth.thump(audioCtx, place(audioCtx, out, note === 45 ? 0.3 : -0.3), {
      frequency,
      endFrequency: frequency * 0.6,
      startTime: time,
      duration: 0.32,
      volume: 0.5 * velocity,
    });
    hiss(audioCtx, out, time, 'bandpass', frequency * 4, 1, 0.07 * velocity, 0.002, 0.07);
  } else if (note === 38) {
    // slap: the hand on the edge of the drum
    hiss(audioCtx, out, time, 'bandpass', 1700, 0.9, 0.34 * velocity, 0.002, 0.15);
    thud(210, 150, 0.09, 0.2 * velocity);
  } else if (note === 37) {
    // rim tick
    Synth.tone(audioCtx, place(audioCtx, out, -0.2), {
      type: 'triangle',
      frequency: 840,
      startTime: time,
      duration: 0.05,
      volume: 0.22 * velocity,
      attack: 0.001,
      release: 0.045,
    });
    Synth.click(audioCtx, out, { startTime: time, volume: 0.1 * velocity, frequency: 2400 });
  } else if (note === 42) {
    // shaker: no edge to it
    hiss(audioCtx, place(audioCtx, out, 0.35), time, 'highpass', 6200, 0.7, 0.13 * velocity, 0.012, 0.07);
  } else if (note === 54) {
    // tambourine
    hiss(audioCtx, place(audioCtx, out, -0.35), time, 'bandpass', 7800, 1.6, 0.16 * velocity, 0.003, 0.16);
  } else if (note === 49) {
    // cymbal swell: grows for the whole note, then lets go
    const gainNode = gain(audioCtx, 0),
      filterNode = filter(audioCtx, 'bandpass', 5200, 0.6);
    const duration = Math.max(0.4, len);
    gainNode.gain.setValueAtTime(0, time);
    gainNode.gain.linearRampToValueAtTime(0.05 * velocity, time + duration * 0.6);
    gainNode.gain.linearRampToValueAtTime(0.2 * velocity, time + duration);
    gainNode.gain.linearRampToValueAtTime(0.05 * velocity, time + duration + 0.35);
    gainNode.gain.linearRampToValueAtTime(0, time + duration + 1.4);
    filterNode.frequency.setValueAtTime(3600, time);
    filterNode.frequency.linearRampToValueAtTime(7000, time + duration);
    noise(audioCtx, filterNode, time, time + duration + 1.4);
    filterNode.connect(gainNode);
    gainNode.connect(out);
  } else if (note === 51) {
    // anvil: a hammer on iron
    const to = place(audioCtx, out, 0.3),
      gainNode = gain(audioCtx, 0),
      depth = gain(audioCtx, 0);
    const end = fall(gainNode.gain, time, 0.2 * velocity, 0.001, 0.42);
    const carrier = osc(audioCtx, 'sine', 1320, time, end),
      modulator = osc(audioCtx, 'sine', 1320 * 1.483, time, end);
    fall(depth.gain, time, 1320 * 1.483 * 2.4, 0.001, 0.3);
    modulator.connect(depth);
    depth.connect(carrier.frequency);
    carrier.connect(gainNode);
    gainNode.connect(to);
    Synth.click(audioCtx, to, { startTime: time, volume: 0.2 * velocity, frequency: 4200 });
  }
});
