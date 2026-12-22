// The synthesis helpers for sound effects, instruments and ambience beds (ARCHITECTURE 3.10). Each helper
// schedules its nodes on `audioCtx` from `startTime`, connects them to `out`, and returns nothing. Only oscillators,
// buffers, gains and filters (ARCHITECTURE 7.2). Envelopes are straight ramps: they behave the
// same in every browser and always end at exactly zero, so nothing clicks.
// At volume = 1 a helper peaks at or just under 1.0 at `out`. Layer several and keep the sum near 1.
import { makeRng } from '../core/rng.js';
import { clamp } from '../core/mathx.js';

const noiseBuffers = new WeakMap(); // context -> AudioBuffer
const noiseData = new Map(); // sample rate -> Float32Array
const audioRng = makeRng(0xa0d105); // audio-only stream. Never Rng.game, never Rng.fx (see Synth.random)
const noisePhases = new WeakMap(); // context -> where the next burst starts in the shared buffer (0..1)
/**
 * A different slice of the shared buffer for each burst. Kept per context, so an offline render
 * starts from the same place every time and the same render gives the same numbers.
 * @param {BaseAudioContext} audioCtx the context
 * @returns {number} the burst's start in the shared buffer, 0..1
 */
function nextPhase(audioCtx) {
  const phase = ((noisePhases.get(audioCtx) || 0) + 0.6180339887) % 1;
  noisePhases.set(audioCtx, phase);
  return phase;
}
/**
 * Sets the audio-only random stream, so a render repeats exactly. For the measuring tools of the debug build only.
 * @param {number} seed the new state, as an unsigned 32-bit integer (0 is replaced by 1)
 * @returns {number} the state it had, to put back afterwards
 */
export function synthSeed(seed) {
  const was = audioRng.state;
  audioRng.state = seed >>> 0 || 1;
  return was;
}

/**
 * 0 -> volume over `attack`, hold, then a three-step fall (close to a natural decay) that reaches 0 at time + duration.
 * @param {AudioParam} param the gain to shape
 * @param {number} time the context time it starts
 * @param {number} duration the length in seconds
 * @param {number} volume the peak level
 * @param {number} attack the rise in seconds
 * @param {number} release the fall in seconds
 */
function envelope(param, time, duration, volume, attack, release) {
  const rise = clamp(attack, Math.min(0.0005, duration * 0.5), duration * 0.5);
  const fall = clamp(release, Math.min(0.002, duration - rise), duration - rise);
  const t1 = time + duration - fall;
  param.setValueAtTime(0, time);
  param.linearRampToValueAtTime(volume, time + rise);
  if (t1 > time + rise) param.setValueAtTime(volume, t1);
  param.linearRampToValueAtTime(volume * 0.4, t1 + fall * 0.3);
  param.linearRampToValueAtTime(volume * 0.12, t1 + fall * 0.65);
  param.linearRampToValueAtTime(0, time + duration);
}
/**
 * Sets the param to frequency at time and, when endFrequency differs, slides it exponentially to endFrequency (at least
 * 1 Hz) at time + duration.
 * @param {AudioParam} param the frequency
 * @param {number} frequency the start frequency, Hz
 * @param {number} endFrequency the end frequency, Hz
 * @param {number} time the context time it starts
 * @param {number} duration the slide's length in seconds
 */
function slide(param, frequency, endFrequency, time, duration) {
  param.setValueAtTime(frequency, time);
  if (endFrequency !== frequency) param.exponentialRampToValueAtTime(Math.max(1, endFrequency), time + duration);
}

/** The helpers. Every envelope starts and ends at exactly zero. */
export const Synth = {
  /**
   * One oscillator whose pitch slides frequency -> endFrequency over duration. Nothing is made unless frequency and
   * duration are above 0.
   * @param {BaseAudioContext} audioCtx the context
   * @param {AudioNode} out where the sound goes
   * @param {object} options the note
   * @param {'sine'|'triangle'|'square'|'sawtooth'} [options.type] the wave; 'sine' by default
   * @param {number} options.frequency the start frequency in Hz
   * @param {number} [options.endFrequency] the end frequency in Hz; frequency when absent
   * @param {number} options.startTime the start time on the context's clock
   * @param {number} options.duration the length in seconds
   * @param {number} [options.volume] the peak level; 1 by default
   * @param {number} [options.attack] the attack in seconds; 0.005 by default
   * @param {number} [options.release] the release in seconds; 0.05 by default
   */
  tone(
    audioCtx,
    out,
    {
      type = 'sine',
      frequency,
      endFrequency = frequency,
      startTime: time,
      duration,
      volume = 1,
      attack = 0.005,
      release = 0.05,
    },
  ) {
    if (!(frequency > 0) || !(duration > 0)) return;
    const osc = audioCtx.createOscillator(),
      gain = audioCtx.createGain();
    osc.type = type;
    slide(osc.frequency, frequency, endFrequency, time, duration);
    envelope(gain.gain, time, duration, volume, attack, release);
    osc.connect(gain);
    gain.connect(out);
    osc.start(time);
    osc.stop(time + duration + 0.02);
  },
  /**
   * Filtered white noise from the shared buffer, its cutoff sliding frequency -> endFrequency. Nothing is made unless
   * duration is above 0.
   * @param {BaseAudioContext} audioCtx the context
   * @param {AudioNode} out where the sound goes
   * @param {object} options the sound
   * @param {number} options.startTime the start time on the context's clock
   * @param {number} options.duration the length in seconds
   * @param {number} [options.volume] the peak level; 1 by default
   * @param {number} [options.attack] the attack in seconds; 0.002 by default
   * @param {number} [options.release] the release in seconds; 0.05 by default
   * @param {'lowpass'|'highpass'|'bandpass'|'lowshelf'|'highshelf'|'peaking'|'notch'|'allpass'|'none'} [options.filter] the
   *   biquad filter type; 'bandpass' by default, 'none' for raw noise
   * @param {number} [options.frequency] the start cutoff in Hz; 1000 by default
   * @param {number} [options.endFrequency] the end cutoff in Hz; frequency when absent
   * @param {number} [options.Q] the filter's Q; 1 by default
   */
  noise(
    audioCtx,
    out,
    {
      startTime: time,
      duration,
      volume = 1,
      attack = 0.002,
      release = 0.05,
      filter = 'bandpass',
      frequency = 1000,
      endFrequency = frequency,
      Q: qFactor = 1,
    },
  ) {
    if (!(duration > 0)) return;
    const src = audioCtx.createBufferSource(),
      gain = audioCtx.createGain();
    src.buffer = Synth.noiseBuffer(audioCtx);
    src.loop = true;
    envelope(gain.gain, time, duration, volume, attack, release);
    if (filter === 'none') src.connect(gain);
    else {
      const filterNode = audioCtx.createBiquadFilter();
      filterNode.type = filter;
      slide(filterNode.frequency, Math.max(1, frequency), endFrequency, time, duration);
      filterNode.Q.value = qFactor;
      src.connect(filterNode);
      filterNode.connect(gain);
    }
    gain.connect(out);
    src.start(time, nextPhase(audioCtx) * 1.9);
    src.stop(time + duration + 0.02);
  },
  /**
   * Two-operator FM (frequency modulation): a sine carrier at frequency and a sine modulator at frequency * ratio; the
   * index (brightness) slides index -> index2. Nothing is made unless frequency and duration are above 0.
   * @param {BaseAudioContext} audioCtx the context
   * @param {AudioNode} out where the sound goes
   * @param {object} options the sound
   * @param {number} options.frequency the carrier frequency in Hz
   * @param {number} [options.ratio] modulator to carrier frequency; 2 by default
   * @param {number} [options.index] the start index; 2 by default
   * @param {number} [options.index2] the end index; 0 by default
   * @param {number} options.startTime the start time on the context's clock
   * @param {number} options.duration the length in seconds
   * @param {number} [options.volume] the peak level; 1 by default
   * @param {number} [options.attack] the attack in seconds; 0.005 by default
   * @param {number} [options.release] the release in seconds; 0.1 by default
   */
  frequencyModulation(
    audioCtx,
    out,
    {
      frequency,
      ratio = 2,
      index = 2,
      index2 = 0,
      startTime: time,
      duration,
      volume = 1,
      attack = 0.005,
      release = 0.1,
    },
  ) {
    if (!(frequency > 0) || !(duration > 0)) return;
    const carrier = audioCtx.createOscillator(),
      modulator = audioCtx.createOscillator(),
      depth = audioCtx.createGain(),
      gain = audioCtx.createGain();
    const modulatorFrequency = frequency * ratio;
    carrier.frequency.setValueAtTime(frequency, time);
    modulator.frequency.setValueAtTime(modulatorFrequency, time);
    depth.gain.setValueAtTime(index * modulatorFrequency, time);
    if (index2 !== index) depth.gain.linearRampToValueAtTime(index2 * modulatorFrequency, time + duration);
    envelope(gain.gain, time, duration, volume, attack, release);
    modulator.connect(depth);
    depth.connect(carrier.frequency);
    carrier.connect(gain);
    gain.connect(out);
    carrier.start(time);
    modulator.start(time);
    carrier.stop(time + duration + 0.02);
    modulator.stop(time + duration + 0.02);
  },
  /**
   * The body of a hit: a sine that drops frequency -> endFrequency and dies away over duration.
   * @param {BaseAudioContext} audioCtx the context
   * @param {AudioNode} out where the sound goes
   * @param {object} options the sound
   * @param {number} [options.frequency] the start frequency in Hz; 120 by default
   * @param {number} [options.endFrequency] the end frequency in Hz; 40 by default
   * @param {number} options.startTime the start time on the context's clock
   * @param {number} [options.duration] the length in seconds; 0.18 by default
   * @param {number} [options.volume] the peak level; 1 by default
   */
  thump(audioCtx, out, { frequency = 120, endFrequency = 40, startTime: time, duration = 0.18, volume = 1 }) {
    if (!(duration > 0)) return;
    const osc = audioCtx.createOscillator(),
      gain = audioCtx.createGain();
    slide(osc.frequency, Math.max(1, frequency), endFrequency, time, duration);
    envelope(gain.gain, time, duration, volume, 0.002, duration - 0.002);
    osc.connect(gain);
    gain.connect(out);
    osc.start(time);
    osc.stop(time + duration + 0.02);
  },
  /**
   * The transient of a sound: 14 ms of band-passed noise around frequency.
   * @param {BaseAudioContext} audioCtx the context
   * @param {AudioNode} out where the sound goes
   * @param {object} options the sound
   * @param {number} options.startTime the start time on the context's clock
   * @param {number} [options.volume] the level; 1 by default
   * @param {number} [options.frequency] the center frequency in Hz; 3000 by default
   */
  click(audioCtx, out, { startTime: time, volume = 1, frequency = 3000 }) {
    const src = audioCtx.createBufferSource(),
      filterNode = audioCtx.createBiquadFilter(),
      gain = audioCtx.createGain();
    src.buffer = Synth.noiseBuffer(audioCtx);
    src.loop = true;
    filterNode.type = 'bandpass';
    filterNode.frequency.value = Math.max(1, frequency);
    filterNode.Q.value = 0.7;
    envelope(gain.gain, time, 0.014, volume * 1.6, 0.0005, 0.0135);
    src.connect(filterNode);
    filterNode.connect(gain);
    gain.connect(out);
    src.start(time, nextPhase(audioCtx) * 1.9);
    src.stop(time + 0.03);
  },
  /**
   * The shared 2 s of white noise for a context, made once per context from a fixed seed. Never create another.
   * @param {BaseAudioContext} audioCtx the context
   * @returns {AudioBuffer} the mono noise buffer
   */
  noiseBuffer(audioCtx) {
    let buf = noiseBuffers.get(audioCtx);
    if (buf) return buf;
    const rate = audioCtx.sampleRate;
    let samples = noiseData.get(rate);
    if (!samples) {
      samples = new Float32Array(Math.floor(rate * 2));
      const rng = makeRng(0x0153);
      for (let i = 0; i < samples.length; i++) samples[i] = rng.next() * 2 - 1;
      noiseData.set(rate, samples);
    }
    buf = audioCtx.createBuffer(1, samples.length, rate);
    buf.getChannelData(0).set(samples);
    noiseBuffers.set(audioCtx, buf);
    return buf;
  },
  /**
   * A MIDI note number as a frequency (equal temperament, 69 = A4 = 440 Hz).
   * @param {number} midi the note number; fractions give pitches in between
   * @returns {number} the frequency in Hz
   */
  hertz(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  },
  /**
   * A random number for audio only: a little detune in an instrument, the gap to the next bird in a bed. Sound runs
   * on real time, so drawing from Rng.fx or Rng.game here would make those differ from run to run.
   * @returns {number} a number in [0, 1)
   */
  random() {
    return audioRng.next();
  },
};
