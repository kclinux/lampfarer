// Building blocks for the instruments. A private helper: the instrument files beside it import it.
// Only oscillators, the kernel's shared noise buffer, gains and filters (ARCHITECTURE 7.2). Every envelope is
// made of straight ramps and ends at exactly zero before its sources stop, so no note can click.
import { Synth } from '../synth.js';
import { clamp } from '../../core/mathx.js';

/**
 * A plucked or struck shape: 0 -> peak over `attack`, then a fall close to a natural decay that reaches 0 after `decay`.
 * @param {AudioParam} param the parameter to shape (a gain)
 * @param {number} time the start time
 * @param {number} peak the top level
 * @param {number} attack the attack in seconds
 * @param {number} decay the decay in seconds, after the attack
 * @returns {number} the time it ends
 */
export function fall(param, time, peak, attack, decay) {
  const t0 = time + attack;
  param.setValueAtTime(0, time);
  param.linearRampToValueAtTime(peak, t0);
  param.linearRampToValueAtTime(peak * 0.58, t0 + decay * 0.1);
  param.linearRampToValueAtTime(peak * 0.29, t0 + decay * 0.25);
  param.linearRampToValueAtTime(peak * 0.11, t0 + decay * 0.47);
  param.linearRampToValueAtTime(peak * 0.03, t0 + decay * 0.73);
  param.linearRampToValueAtTime(0, t0 + decay);
  return t0 + decay;
}
/**
 * A blown or bowed shape: 0 -> peak over `attack`, eases to peak * sustain over `decay`, holds to time + len, lets go
 * over `release`.
 * A short note cuts the attack and the decay short, so it never ends before it has sounded.
 * @param {AudioParam} param the parameter to shape (a gain)
 * @param {number} time the start time
 * @param {number} len the held length in seconds
 * @param {number} peak the top level
 * @param {number} attack the attack in seconds
 * @param {number} decay the decay in seconds
 * @param {number} sustain the sustain level, relative to peak
 * @param {number} release the release in seconds
 * @returns {number} the time it ends
 */
export function held(param, time, len, peak, attack, decay, sustain, release) {
  const rise = clamp(len * 0.6, Math.min(attack, 0.004), attack);
  const off = Math.max(time + len, time + rise + 0.002);
  let level = peak;
  param.setValueAtTime(0, time);
  param.linearRampToValueAtTime(peak, time + rise);
  if (sustain < 1) {
    const decayed = Math.min(1, (off - time - rise) / decay);
    level = peak * (1 - (1 - sustain) * decayed);
    param.linearRampToValueAtTime(level, time + rise + decay * decayed);
  }
  param.setValueAtTime(level, off);
  param.linearRampToValueAtTime(level * 0.3, off + release * 0.4);
  param.linearRampToValueAtTime(0, off + release);
  return off + release;
}
/**
 * One oscillator that runs from time to just after `end`, not yet connected.
 * @param {BaseAudioContext} audioCtx the context
 * @param {'sine'|'triangle'|'square'|'sawtooth'} type the wave
 * @param {number} frequency the frequency in Hz
 * @param {number} time the start time
 * @param {number} end the time the note's envelope ends
 * @param {number} [cents] a detune in cents
 * @returns {OscillatorNode} the oscillator
 */
export function osc(audioCtx, type, frequency, time, end, cents) {
  const oscNode = audioCtx.createOscillator();
  oscNode.type = type;
  oscNode.frequency.setValueAtTime(frequency, time);
  if (cents) oscNode.detune.setValueAtTime(cents, time);
  oscNode.start(time);
  oscNode.stop(end + 0.03);
  return oscNode;
}
/**
 * Vibrato on a list of oscillators: `cents` deep at `rate` Hz, arriving `delay` seconds into the note. A note
 * too short to waver gets none.
 * @param {BaseAudioContext} audioCtx the context
 * @param {OscillatorNode[]} oscillators the oscillators to move
 * @param {number} time the note's start time
 * @param {number} end the time the note's envelope ends
 * @param {number} rate the vibrato speed in Hz
 * @param {number} cents the vibrato depth in cents
 * @param {number} delay the seconds before it starts
 * @returns {void}
 */
export function vibrato(audioCtx, oscillators, time, end, rate, cents, delay) {
  if (end - time < delay + 0.2) return; // too short a note to waver
  const lfo = audioCtx.createOscillator(),
    gainNode = audioCtx.createGain();
  lfo.frequency.setValueAtTime(rate, time);
  gainNode.gain.setValueAtTime(0, time);
  gainNode.gain.setValueAtTime(0, time + delay);
  gainNode.gain.linearRampToValueAtTime(cents, time + delay + 0.3);
  lfo.connect(gainNode);
  for (let i = 0; i < oscillators.length; i++) gainNode.connect(oscillators[i].detune);
  lfo.start(time);
  lfo.stop(end + 0.03);
}
/**
 * A biquad filter, not yet connected.
 * @param {BaseAudioContext} audioCtx the context
 * @param {'lowpass'|'highpass'|'bandpass'|'lowshelf'|'highshelf'|'peaking'|'notch'|'allpass'} type the
 *   filter type
 * @param {number} frequency the frequency in Hz
 * @param {number} qFactor the Q
 * @returns {BiquadFilterNode} the filter
 */
export function filter(audioCtx, type, frequency, qFactor) {
  const filterNode = audioCtx.createBiquadFilter();
  filterNode.type = type;
  filterNode.frequency.value = frequency;
  filterNode.Q.value = qFactor;
  return filterNode;
}
/**
 * A gain node at a fixed level, not yet connected.
 * @param {BaseAudioContext} audioCtx the context
 * @param {number} level the level
 * @returns {GainNode} the gain node
 */
export function gain(audioCtx, level) {
  const gainNode = audioCtx.createGain();
  gainNode.gain.value = level;
  return gainNode;
}
/**
 * A burst of the shared noise from time to just after `end`, connected to `to`. It starts at a random place in
 * the buffer, so two bursts do not sound alike.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} to where the noise goes
 * @param {number} time the start time
 * @param {number} end the time the note's envelope ends
 * @returns {AudioBufferSourceNode} the source
 */
export function noise(audioCtx, to, time, end) {
  const source = audioCtx.createBufferSource();
  source.buffer = Synth.noiseBuffer(audioCtx);
  source.loop = true;
  source.connect(to);
  source.start(time, Synth.random() * 1.9);
  source.stop(end + 0.03);
  return source;
}
/**
 * Noise shaped to sit around `frequency` and to fall away above 4.8 kHz (the breath in a pipe, the hair of a bow, a
 * fingertip on a string): brightness without hiss.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} to where the noise goes
 * @param {number} time the start time
 * @param {number} end the time the note's envelope ends
 * @param {number} frequency the band-pass center in Hz
 * @param {number} qFactor the band-pass Q
 * @returns {GainNode} the gain at level 0; the caller shapes its level
 */
export function airy(audioCtx, to, time, end, frequency, qFactor) {
  const bandpass = filter(audioCtx, 'bandpass', frequency, qFactor),
    lowpass = filter(audioCtx, 'lowpass', 4800, 1),
    secondLowpass = filter(audioCtx, 'lowpass', 4800, 1),
    gainNode = gain(audioCtx, 0);
  noise(audioCtx, bandpass, time, end);
  bandpass.connect(lowpass);
  lowpass.connect(secondLowpass);
  secondLowpass.connect(gainNode);
  gainNode.connect(to);
  return gainNode;
}
// Where an instrument sits between the speakers: -1 left .. 1 right. One panner per voice and place, kept
// for as long as the voice's own output node lives. Without a panner (an old browser) it is the output itself.
const places = new WeakMap();
/**
 * The node to connect a voice to so it sounds at `pan`.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out the voice's output node
 * @param {number} pan -1 left .. 1 right; 0 is the center
 * @returns {AudioNode} a stereo panner into `out`, or `out` itself at the center or without panners
 */
export function place(audioCtx, out, pan) {
  if (!pan || !audioCtx.createStereoPanner) return out;
  let byPan = places.get(out);
  if (!byPan) {
    byPan = new Map();
    places.set(out, byPan);
  }
  let panner = byPan.get(pan);
  if (!panner) {
    panner = audioCtx.createStereoPanner();
    panner.pan.value = pan;
    panner.connect(out);
    byPan.set(pan, panner);
  }
  return panner;
}
/**
 * The frequency of a MIDI note (Synth.hertz).
 * @param {number} midi the note number; fractions give pitches in between
 * @returns {number} the frequency in Hz
 */
export function hertz(midi) {
  return Synth.hertz(midi);
}
