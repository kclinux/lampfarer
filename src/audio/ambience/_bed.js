// Private helpers of the ambience beds. The content index does not import files that start with "_".
// A bed is a few continuous layers that never repeat audibly, plus sparse one-shots scheduled from tick(t).
// No seam: nothing is a fixed-length loop except the kernel's shared 2 s noise buffer, and every noise layer
// reads it at its own odd speed, so two layers line up again only after minutes. Slow LFOs at unrelated
// rates move levels and filters, so the bed breathes instead of standing still. Randomness: Synth.random() only.
import { Synth } from '../synth.js';

/**
 * A continuous band of noise: shared buffer at playback `rate` -> biquad -> gain(volume) -> out. It runs until
 * stopped.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the bed goes
 * @param {number} time the start time
 * @param {'lowpass'|'highpass'|'bandpass'|'lowshelf'|'highshelf'|'peaking'|'notch'|'allpass'} type the
 *   filter type
 * @param {number} frequency the filter frequency in Hz
 * @param {number} qFactor the filter's Q
 * @param {number} volume the level
 * @param {number} rate the playback rate of the noise buffer; an odd value keeps layers from lining up
 * @returns {{ src: AudioBufferSourceNode, gain: GainNode, filter: BiquadFilterNode }} the nodes, for LFOs and stopAll
 */
export function air(audioCtx, out, time, type, frequency, qFactor, volume, rate) {
  const src = audioCtx.createBufferSource(),
    filterNode = audioCtx.createBiquadFilter(),
    gain = audioCtx.createGain();
  src.buffer = Synth.noiseBuffer(audioCtx);
  src.loop = true;
  src.playbackRate.value = rate;
  filterNode.type = type;
  filterNode.frequency.value = frequency;
  filterNode.Q.value = qFactor;
  gain.gain.value = volume;
  src.connect(filterNode);
  filterNode.connect(gain);
  gain.connect(out);
  src.start(time, 1.9 * Synth.random());
  return { src, gain, filter: filterNode };
}
/**
 * A held sine (a hum). It runs until stopped.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the bed goes
 * @param {number} time the start time
 * @param {number} frequency the frequency in Hz
 * @param {number} volume the level
 * @returns {OscillatorNode} the oscillator
 */
export function hum(audioCtx, out, time, frequency, volume) {
  const osc = audioCtx.createOscillator(),
    gain = audioCtx.createGain();
  osc.frequency.value = frequency;
  gain.gain.value = volume;
  osc.connect(gain);
  gain.connect(out);
  osc.start(time);
  return osc;
}
/**
 * A slow oscillator moving `param` by +- depth around its value. It runs until stopped.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioParam} param the parameter to move
 * @param {number} time the start time
 * @param {number} rate the speed in Hz
 * @param {number} depth how far it moves, in the parameter's units
 * @returns {OscillatorNode} the oscillator
 */
export function lfo(audioCtx, param, time, rate, depth) {
  const osc = audioCtx.createOscillator(),
    gain = audioCtx.createGain();
  osc.frequency.value = rate;
  gain.gain.value = depth;
  osc.connect(gain);
  gain.connect(param);
  osc.start(time);
  return osc;
}
/**
 * A one-shot clock for tick(t). Plans 0.2 s ahead. After a long stall (a hidden page) it skips ahead instead
 * of catching up. At most one event fires per call.
 * @param {number} first the time of the first event
 * @param {() => number} gap the seconds from one event to the next
 * @param {(at: number) => void} fire schedules one event at `at`
 * @returns {(time: number) => void} the clock: call it from the bed's tick(time)
 */
export function every(first, gap, fire) {
  let next = first;
  return function (time) {
    if (time + 0.2 < next) return;
    if (next < time) next = time + 0.05;
    fire(next);
    next += gap();
  };
}
/**
 * Stops every source in a list at time.
 * @param {AudioScheduledSourceNode[]} list the sources
 * @param {number} time the stop time
 * @returns {void}
 */
export function stopAll(list, time) {
  for (let i = 0; i < list.length; i++) list[i].stop(time);
}
