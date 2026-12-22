// Debug tools for the sound effects: __LF.extensions.sfxlab. Debug build only (ARCHITECTURE 3.23; 7.1, S16).
// Builds on the kernel's measuring tools (zz_kernel_audio.debug.js) and adds what an effect designer needs:
// the spectral centroid, the share of energy in the speech band, the short-term loudness, the edges (clicks),
// and a raw render of a sequence as 16-bit PCM in base64 for the listening pack (written to WAV by the test).
// Nobody can listen in the test container: everything here is measured, not heard.
import { defineDebug } from '../../core/debug.js';
import { Registry } from '../../core/registry.js';
import { clamp, TAU } from '../../core/mathx.js';
import { AudioSystem, buildGraph, setLevels } from '../engine.js';
import { sfxVoice, sfxPitch, sfxError, SFX } from '../sfx.js';
import { makeAmbiencePlayer } from '../ambience.js';
import { synthSeed } from '../synth.js';
import { numberOr, decibels, renderBuffer } from './zz_kernel_audio.debug.js';

/** @typedef {{ context: OfflineAudioContext, graph: import('../engine.js').Graph }} LabChain an offline chain, from setup */
/** @typedef {{ id: string, error: string }} NotMeasured an effect or bed that could not be measured, and why */
/**
 * One effect alone, measured (measure).
 * @typedef {{ id: string, duration: number, ring: number, peakDb: number, over: number, loudDb: number, rmsDb: number,
 *   dryPeakDb: number, centroid: number, voice: number, low: number, high: number, smallDb: number, dcOffset: number,
 *   firstMagnitude: number, edgeStartDb: number, endDb: number, cutDb: number, error: string }} SfxMeasure
 */
/**
 * An ambience bed alone, measured (bed).
 * @typedef {{ id: string, seconds: number, peakDb: number, rmsDb: number, over: number, centroid: number,
 *   voice: number, low: number, high: number, windowLevels: number[], stepDb: number, halvesDb: number[], dcOffset:
 *   number, pcm?: string }} BedMeasure
 */
/**
 * The shape of one effect (detail).
 * @typedef {{ id: string, duration: number, edges: number[], bandsDb: number[], midDb: number, midRmsDb: number,
 *   rmsDb: number, envelope: number[], contour: number[][], attackMs: number, peakMs: number, fall20Ms: number,
 *   error: string }} SfxDetail
 */

/**
 * A number to two decimals.
 * @param {number} value the number
 * @returns {number} the rounded number
 */
function round2(value) {
  return Math.round(value * 100) / 100;
}

/**
 * The real chain on an offline context; channels 0-1 the output, 2-3 the sfx bus alone (dry), 4-5 the ambience bus.
 * @param {number} seconds the length
 * @param {number} [rate] the sample rate; 48000 by default
 * @returns {LabChain} the context and its chain
 * @throws {Error} when the browser has no offline audio context
 */
function setup(seconds, rate) {
  const audioCtx = AudioSystem.offline(seconds, 6, rate || 48000);
  if (!audioCtx) throw new Error('au_lab: this browser has no Web Audio');
  const merger = audioCtx.createChannelMerger(6);
  merger.connect(audioCtx.destination);
  /**
   * Records a stereo node on two channels of the merger.
   * @param {AudioNode} node the node
   * @param {number} channel the first of its two channels
   */
  const tap = function (node, channel) {
    const splitter = audioCtx.createChannelSplitter(2);
    node.connect(splitter);
    splitter.connect(merger, 0, channel);
    splitter.connect(merger, 1, channel + 1);
  };
  const graph = buildGraph(audioCtx, null);
  const dry = audioCtx.createGain();
  dry.channelCount = 2;
  dry.channelCountMode = 'explicit';
  const ambienceBus = audioCtx.createGain();
  ambienceBus.channelCount = 2;
  ambienceBus.channelCountMode = 'explicit';
  graph.bus.sfx.connect(dry);
  graph.bus.ambience.connect(ambienceBus);
  tap(graph.out, 0);
  tap(dry, 2);
  tap(ambienceBus, 4);
  setLevels(graph, 0.8, 0.8, 0.6, 0, false); // the default option volumes
  return { context: audioCtx, graph };
}
/**
 * Plays one effect at time `at` exactly as the live player would (base volume, the pitch of draw r).
 * @param {LabChain} chain the offline chain
 * @param {string} id the effect id
 * @param {number} at the time it starts
 * @param {number} roll the random draw, 0..1, for its pitch and seed
 * @param {number} [volume] its level, times its own; 1 by default
 * @returns {{ duration: number, error: string }} its length, and what went wrong, or ''
 */
function voice(chain, id, at, roll, volume) {
  const definition = Registry.get('sfx', id);
  if (!definition) return { duration: 0, error: 'not defined' };
  /** @type {Partial<import('../sfx.js').VoiceNodes>} */
  const record = {};
  const duration = sfxVoice(
    chain.context,
    chain.graph.bus.sfx,
    chain.graph.send.sfx,
    definition,
    at,
    numberOr(definition.volume, SFX.volume) * numberOr(volume, 1),
    0,
    sfxPitch(definition, 1, roll),
    Math.floor(roll * 4294967296),
    record,
  );
  if (duration > 0 && record.gain) record.gain.gain.setValueAtTime(0, at + duration + 0.1);
  return { duration, error: duration > 0 ? '' : sfxError() };
}

/**
 * In-place radix-2 FFT (real, imaginary of length n, a power of two).
 * @param {Float64Array} real the real parts, changed in place
 * @param {Float64Array} imaginary the imaginary parts, changed in place
 */
function fft(real, imaginary) {
  const len = real.length;
  for (let i = 1, j = 0; i < len; i++) {
    let bit = len >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let held = real[i];
      real[i] = real[j];
      real[j] = held;
      held = imaginary[i];
      imaginary[i] = imaginary[j];
      imaginary[j] = held;
    }
  }
  for (let size = 2; size <= len; size <<= 1) {
    const angleStep = -TAU / size,
      stepReal = Math.cos(angleStep),
      stepImaginary = Math.sin(angleStep),
      half = size >> 1;
    for (let start = 0; start < len; start += size) {
      let twiddleReal = 1,
        twiddleImaginary = 0;
      for (let k = 0; k < half; k++) {
        const lower = start + k,
          upper = lower + half;
        const productReal = real[upper] * twiddleReal - imaginary[upper] * twiddleImaginary,
          productImaginary = real[upper] * twiddleImaginary + imaginary[upper] * twiddleReal;
        real[upper] = real[lower] - productReal;
        imaginary[upper] = imaginary[lower] - productImaginary;
        real[lower] += productReal;
        imaginary[lower] += productImaginary;
        const nextReal = twiddleReal * stepReal - twiddleImaginary * stepImaginary;
        twiddleImaginary = twiddleReal * stepImaginary + twiddleImaginary * stepReal;
        twiddleReal = nextReal;
      }
    }
  }
}
/**
 * Energy-weighted spectral centroid and band shares of L+R over [a, b) samples.
 * @param {Float32Array} left the left channel
 * @param {Float32Array} right the right channel
 * @param {number} from the first sample
 * @param {number} to the sample after the last
 * @param {number} rate the sample rate
 * @returns {{ centroid: number, voice: number, low: number, high: number, small: number }} the centroid in Hz, the
 *   shares of the speech band, the lows and the highs, and the level above 150 Hz in dB
 */
function spectrum(left, right, from, to, rate) {
  const size = 2048,
    hop = 1024,
    real = new Float64Array(size),
    imaginary = new Float64Array(size);
  let powerSum = 0,
    weightedFrequencySum = 0,
    voiceEnergy = 0,
    lowEnergy = 0,
    highEnergy = 0,
    smallEnergy = 0,
    total = 0;
  const last = Math.max(from + 1, to - size);
  for (let start = from; start < last || start === from; start += hop) {
    for (let i = 0; i < size; i++) {
      const index = start + i,
        sample = index < to && index < left.length ? (left[index] + right[index]) * 0.5 : 0;
      real[i] = sample * (0.5 - 0.5 * Math.cos((TAU * i) / (size - 1)));
      imaginary[i] = 0;
    }
    fft(real, imaginary);
    for (let i = 1; i < size / 2; i++) {
      const power = real[i] * real[i] + imaginary[i] * imaginary[i],
        frequency = (i * rate) / size;
      powerSum += power;
      weightedFrequencySum += power * frequency;
      total += power;
      if (frequency >= 300 && frequency <= 3000) voiceEnergy += power;
      if (frequency < 250) lowEnergy += power;
      if (frequency > 4000) highEnergy += power;
      if (frequency >= 150) smallEnergy += power;
    }
    if (start + hop >= last) break;
  }
  return {
    centroid: powerSum > 0 ? Math.round(weightedFrequencySum / powerSum) : 0,
    voice: total > 0 ? round2(voiceEnergy / total) : 0,
    low: total > 0 ? round2(lowEnergy / total) : 0,
    high: total > 0 ? round2(highEnergy / total) : 0,
    small: total > 0 ? decibels(Math.sqrt(smallEnergy / total)) : -200,
  };
}
/**
 * The peak of two channels from one sample to another.
 * @param {Float32Array} left the left channel
 * @param {Float32Array} right the right channel
 * @param {number} from the first sample
 * @param {number} to the sample after the last
 * @returns {number} the peak, linear
 */
function peakOf(left, right, from, to) {
  let peak = 0;
  for (let i = Math.max(0, from); i < Math.min(to, left.length); i++) {
    const level = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    if (level > peak) peak = level;
  }
  return peak;
}
/**
 * The RMS of two channels from one sample to another.
 * @param {Float32Array} left the left channel
 * @param {Float32Array} right the right channel
 * @param {number} from the first sample
 * @param {number} to the sample after the last
 * @returns {number} the RMS, linear; 0 for no samples
 */
function rmsOf(left, right, from, to) {
  let sum = 0,
    count = 0;
  for (let i = Math.max(0, from); i < Math.min(to, left.length); i++) {
    sum += left[i] * left[i] + right[i] * right[i];
    count += 2;
  }
  return count ? Math.sqrt(sum / count) : 0;
}

/**
 * The level of two channels in steps of a few samples, re a reference level.
 * @param {Float32Array} left the left channel
 * @param {Float32Array} right the right channel
 * @param {number} from the first sample
 * @param {number} to the sample after the last
 * @param {number} step the samples in one step
 * @param {number} reference the level that is 0 dB, linear
 * @returns {number[]} the RMS of each step, dB re the reference
 */
function stepLevels(left, right, from, to, step, reference) {
  const levels = [];
  for (let start = from; start < to; start += step) {
    levels.push(decibels(rmsOf(left, right, start, start + step) / reference));
  }
  return levels;
}

/**
 * One effect alone. -> { id, duration, ring, peakDb, over, loudDb, rmsDb, dryPeakDb, centroid, voice, low, high, dcOffset, firstMagnitude, edgeStartDb, endDb, cutDb, error }
 *   duration what build() returns          ring   seconds until the dry sound stays 40 dB under its peak
 *   peakDb   at the output (after the compressor and soft clip; reverb included)
 *   loudDb   the loudest 50 ms window (RMS) at the output: short-term loudness
 *   rmsDb    RMS at the output over the effect's own length
 *   centroid energy-weighted spectral centroid of the dry effect, Hz;  voice/low/high: energy share 300-3000 Hz, below 250, above 4000
 *   smallDb  the level of what is above 150 Hz, re the whole (what a laptop speaker can still play)
 *   dcOffset mean of the dry effect over its length, as a fraction of its peak
 *   firstMagnitude the first dry sample (a sound must start from zero)
 *   edgeStartDb the dry peak in its first 0.5 ms, re its own peak (a ramp, not a step)
 *   endDb    the dry peak in the last 5 ms of its length, re its peak;  cutDb: dry peak after the kernel's cut, dBFS
 * @param {string} id the effect id
 * @param {{ seed?: number, roll?: number }} [options] seed: the render's seed; roll: the pitch roll, 0.5 by default
 * @returns {Promise<SfxMeasure | NotMeasured>} the measurements
 */
function measure(id, options) {
  const settings = options || {};
  const definition = Registry.get('sfx', id);
  if (!definition) return Promise.resolve({ id, error: 'not defined' });
  const probe = AudioSystem.offline(0.01, 1, 48000);
  const lengthEstimate = probe ? sfxVoice(probe, probe.destination, null, definition, 0, 1, 0, 1, 1, {}) : 0;
  if (!(lengthEstimate > 0)) return Promise.resolve({ id, error: sfxError() || 'no length' });
  const at = 0.02,
    seconds = at + lengthEstimate + 1.6;
  const chain = setup(seconds, 48000);
  const was = synthSeed(numberOr(settings.seed, 1) + 0xa0d105);
  const played = voice(chain, id, at, numberOr(settings.roll, 0.5));
  synthSeed(was);
  return renderBuffer(chain.context).then(function (buf) {
    const rate = buf.sampleRate,
      outLeft = buf.getChannelData(0),
      outRight = buf.getChannelData(1),
      dryLeft = buf.getChannelData(2),
      dryRight = buf.getChannelData(3);
    const from = Math.round(at * rate),
      to = Math.round((at + played.duration) * rate);
    const dryPeak = peakOf(dryLeft, dryRight, from, to) || 1e-9;
    let over = 0,
      outPeak = 0;
    for (let i = 0; i < outLeft.length; i++) {
      const level = Math.max(Math.abs(outLeft[i]), Math.abs(outRight[i]));
      if (level > outPeak) outPeak = level;
      if (level >= 0.999) over++;
    }
    let loud = 0;
    const step = Math.round(0.05 * rate);
    for (let start = from; start < to + Math.round(0.3 * rate); start += Math.round(step / 2)) {
      loud = Math.max(loud, rmsOf(outLeft, outRight, start, start + step));
    }
    let ringEnd = from;
    const threshold = dryPeak * 0.01;
    for (let i = to + Math.round(0.1 * rate); i >= from; i--) {
      if (Math.abs(dryLeft[i]) > threshold || Math.abs(dryRight[i]) > threshold) {
        ringEnd = i;
        break;
      }
    }
    let offset = 0;
    for (let i = from; i < to; i++) offset += (dryLeft[i] + dryRight[i]) * 0.5;
    offset = offset / Math.max(1, to - from) / dryPeak;
    const bands = spectrum(dryLeft, dryRight, from, to, rate);
    return {
      id,
      duration: Math.round(played.duration * 1000) / 1000,
      ring: Math.round(((ringEnd - from) / rate) * 1000) / 1000,
      peakDb: decibels(outPeak),
      over,
      loudDb: decibels(loud),
      rmsDb: decibels(rmsOf(outLeft, outRight, from, to)),
      dryPeakDb: decibels(dryPeak),
      centroid: bands.centroid,
      voice: bands.voice,
      low: bands.low,
      high: bands.high,
      smallDb: bands.small,
      dcOffset: Math.round(offset * 10000) / 10000,
      firstMagnitude: Math.abs(dryLeft[from]) + Math.abs(dryRight[from]),
      edgeStartDb: decibels(peakOf(dryLeft, dryRight, from, from + Math.round(0.0005 * rate)) / dryPeak),
      endDb: decibels(peakOf(dryLeft, dryRight, to - Math.round(0.005 * rate), to) / dryPeak),
      cutDb: decibels(peakOf(dryLeft, dryRight, to, to + Math.round(0.1 * rate))),
      error: played.error,
    };
  });
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/**
 * Interleaved 16-bit little-endian PCM of two channels, in base64.
 * @param {Float32Array} left the left channel
 * @param {Float32Array} right the right channel
 * @returns {string} the PCM in base64
 */
function pcm64(left, right) {
  const count = left.length,
    bytes = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    for (let channel = 0; channel < 2; channel++) {
      let sample = (channel ? right[i] : left[i]) * 32767;
      sample = sample > 32767 ? 32767 : sample < -32768 ? -32768 : Math.round(sample);
      const offset = i * 4 + channel * 2;
      bytes[offset] = sample & 255;
      bytes[offset + 1] = (sample >> 8) & 255;
    }
  }
  const parts = [];
  let chunk = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const byte0 = bytes[i],
      byte1 = i + 1 < bytes.length ? bytes[i + 1] : 0,
      byte2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    chunk +=
      B64[byte0 >> 2] +
      B64[((byte0 & 3) << 4) | (byte1 >> 4)] +
      (i + 1 < bytes.length ? B64[((byte1 & 15) << 2) | (byte2 >> 6)] : '=') +
      (i + 2 < bytes.length ? B64[byte2 & 63] : '=');
    if (chunk.length > 65536) {
      parts.push(chunk);
      chunk = '';
    }
  }
  parts.push(chunk);
  return parts.join('');
}

/**
 * A listening sequence: each id twice, `gap` seconds of silence after each play. -> { rate, seconds, order: [{ id, at }], pcm }
 * @param {string[]} ids the effect ids
 * @param {number} [gap] the silence after each play in seconds; 0.6 by default
 * @param {number} [rate] the sample rate; 44100 by default
 * @returns {Promise<{ rate: number, seconds: number, order: { id: string, at: number }[], peakDb: number,
 *   pcm: string }>} the sequence, where each play starts, and its PCM
 */
function pack(ids, gap, rate) {
  const gapSeconds = numberOr(gap, 0.6),
    lens = [];
  let total = 0.3;
  for (const id of ids) {
    const definition = Registry.get('sfx', id);
    const probe = AudioSystem.offline(0.01, 1, 48000);
    const duration = definition && probe ? sfxVoice(probe, probe.destination, null, definition, 0, 1, 0, 1, 1, {}) : 0;
    lens.push(duration);
    total += 2 * (duration + gapSeconds) + gapSeconds;
  }
  total += 1.2;
  const chain = setup(total, rate || 44100);
  const was = synthSeed(0xa0d106);
  /** @type {{ id: string, at: number }[]} */
  const order = [];
  let at = 0.3,
    lenIndex = 0;
  for (const id of ids) {
    const duration = lens[lenIndex++];
    for (let i = 0; i < 2; i++) {
      order.push({ id, at: Math.round(at * 100) / 100 });
      voice(chain, id, at, i ? 0.27 : 0.73);
      at += duration + gapSeconds;
    }
    at += gapSeconds;
  }
  synthSeed(was);
  return renderBuffer(chain.context).then(function (buf) {
    return {
      rate: buf.sampleRate,
      seconds: buf.length / buf.sampleRate,
      order,
      peakDb: decibels(peakOf(buf.getChannelData(0), buf.getChannelData(1), 0, buf.length)),
      pcm: pcm64(buf.getChannelData(0), buf.getChannelData(1)),
    };
  });
}

/**
 * An ambience bed alone, its tick run 60 times a second as in play (noTick: the continuous layers only).
 * -> { id, seconds, peakDb, rmsDb, over, centroid, voice, low, high, windowLevels: [rms dB per 0.1 s], stepDb, halvesDb: [a, b], dcOffset, pcm? }
 * @param {string} id the bed id
 * @param {number} [seconds] the length, 2 to 120; 20 by default
 * @param {boolean} [withPcm] true: the PCM of the output too
 * @param {number} [rate] the sample rate; 48000 by default
 * @param {boolean} [noTick] true: the continuous layers only
 * @returns {Promise<BedMeasure | NotMeasured>} the measurements
 */
function bed(id, seconds, withPcm, rate, noTick) {
  const definition = Registry.get('ambience', id);
  if (!definition) return Promise.resolve({ id, error: 'not defined' });
  const len = clamp(numberOr(seconds, 20), 2, 120);
  const chain = setup(len, rate || 48000);
  const was = synthSeed(0xa0d107);
  const player = makeAmbiencePlayer(chain.context, chain.graph.bus.ambience);
  player.set(definition, 0, 0);
  if (!noTick) for (let time = 0; time < len; time += 1 / 60) player.tick(time);
  synthSeed(was);
  return renderBuffer(chain.context).then(function (buf) {
    const rate2 = buf.sampleRate,
      outLeft = buf.getChannelData(0),
      outRight = buf.getChannelData(1),
      ambienceLeft = buf.getChannelData(4),
      ambienceRight = buf.getChannelData(5);
    const count = buf.length,
      stride = Math.round(0.1 * rate2),
      windowLevels = [];
    for (let start = 0; start + stride <= count; start += stride) {
      windowLevels.push(decibels(rmsOf(outLeft, outRight, start, start + stride)));
    }
    let step = 0;
    for (let i = 21; i < windowLevels.length; i++) {
      step = Math.max(step, Math.abs(windowLevels[i] - windowLevels[i - 1])); // after the first 2 s
    }
    let over = 0,
      offset = 0;
    for (let i = 0; i < count; i++) {
      if (Math.abs(outLeft[i]) >= 0.999 || Math.abs(outRight[i]) >= 0.999) over++;
      offset += ambienceLeft[i] + ambienceRight[i];
    }
    const half = Math.floor(count / 2),
      bands = spectrum(ambienceLeft, ambienceRight, 0, count, rate2);
    /** @type {BedMeasure} */
    const out = {
      id,
      seconds: count / rate2,
      peakDb: decibels(peakOf(outLeft, outRight, 0, count)),
      rmsDb: decibels(rmsOf(outLeft, outRight, 0, count)),
      over,
      centroid: bands.centroid,
      voice: bands.voice,
      low: bands.low,
      high: bands.high,
      windowLevels,
      stepDb: round2(step),
      halvesDb: [
        decibels(rmsOf(outLeft, outRight, Math.round(rate2), half)),
        decibels(rmsOf(outLeft, outRight, half, count)),
      ],
      dcOffset: Math.round((offset / (2 * count)) * 1e6) / 1e6,
    };
    if (withPcm) out.pcm = pcm64(outLeft, outRight);
    return out;
  });
}

/**
 * A sequence of ambience changes on the kernel's bed player: events [{ at, ambience: id | null, fade }].
 * The kernel's render() drops a bed from the graph as soon as its fade is planned to end, which offline (where
 * everything is planned before rendering) silences the whole sequence; here each bed's own tick is called
 * instead, and nothing is let go before the render. -> { peakDb, over, envelope: [RMS dB per 50 ms window] }
 * @param {{ at: number, ambience?: string | null, fade?: number }[]} events the changes
 * @param {number} [seconds] the length, 1 to 60; 10 by default
 * @returns {Promise<{ peakDb: number, over: number, envelope: number[] }>} the peak, samples over full scale, and the
 *   RMS per 50 ms window
 */
function ambienceSequence(events, seconds) {
  const len = clamp(numberOr(seconds, 10), 1, 60);
  const chain = setup(len, 48000);
  const was = synthSeed(0xa0d108);
  const player = makeAmbiencePlayer(chain.context, chain.graph.bus.ambience);
  const sorted = events.slice().sort(function (left, right) {
    return left.at - right.at;
  });
  let eventIndex = 0;
  for (let time = 0; time < len; time += 1 / 60) {
    while (eventIndex < sorted.length && sorted[eventIndex].at <= time) {
      const next = sorted[eventIndex++];
      player.set(
        next.ambience ? Registry.get('ambience', next.ambience) || null : null,
        numberOr(next.fade, 1.5),
        next.at,
      );
    }
    for (let i = 0; i < player.beds.length; i++) {
      const ambienceBed = player.beds[i];
      if (ambienceBed.tick && ambienceBed.handle.tick && (!ambienceBed.endAt || time < ambienceBed.endAt)) {
        ambienceBed.handle.tick(time);
      }
    }
  }
  synthSeed(was);
  return renderBuffer(chain.context).then(function (buf) {
    const left = buf.getChannelData(0),
      right = buf.getChannelData(1),
      step = Math.round(0.05 * buf.sampleRate),
      out = [];
    let over = 0;
    for (let i = 0; i < left.length; i++) if (Math.abs(left[i]) >= 0.999 || Math.abs(right[i]) >= 0.999) over++;
    for (let start = 0; start + step <= left.length; start += step) {
      out.push(decibels(rmsOf(left, right, start, start + step)));
    }
    return { peakDb: decibels(peakOf(left, right, 0, left.length)), over, envelope: out };
  });
}

// The fields of every registered effect (not build): { id: { volume, pitchVariation, cooldown, maxVoices, reverb } }.
// The shape of one effect, to check it against its design line. -> { id, duration, edges, bandsDb, midDb, midRmsDb,
// rmsDb, envelope, contour, attackMs, peakMs, fall20Ms }
//   bandsDb   the level of each band between `edges` (Hz), re the whole (dB)
//   midDb     the level of 150 Hz to 2 kHz re the whole: what any small speaker plays well
//   midRmsDb  that band's RMS over the effect's length, dBFS at the output's level: comparable between effects
//   envelope  dry RMS in 10 ms windows, dB re the dry peak;  attackMs, peakMs: to 3 dB under the loudest window, and to it
//   fall20Ms  from the loudest window until the level stays 20 dB under it
//   contour   per 21 ms frame: [seconds, strongest frequency Hz, frame level dB re the dry peak]
const EDGES = [0, 150, 300, 600, 1000, 2000, 4000, 8000, 24000];
/**
 * The shape of one effect, to check it against its design line; the fields are described above EDGES.
 * @param {string} id the effect id
 * @param {{ seed?: number, roll?: number }} [options] seed: the render's seed; roll: the pitch roll, 0.5 by default
 * @returns {Promise<SfxDetail | NotMeasured>} the shape
 */
function detail(id, options) {
  const settings = options || {};
  const definition = Registry.get('sfx', id);
  if (!definition) return Promise.resolve({ id, error: 'not defined' });
  const probe = AudioSystem.offline(0.01, 1, 48000);
  const lengthEstimate = probe ? sfxVoice(probe, probe.destination, null, definition, 0, 1, 0, 1, 1, {}) : 0;
  if (!(lengthEstimate > 0)) return Promise.resolve({ id, error: sfxError() || 'no length' });
  const at = 0.02,
    chain = setup(at + lengthEstimate + 0.5, 48000);
  const was = synthSeed(numberOr(settings.seed, 1) + 0xa0d105);
  const played = voice(chain, id, at, numberOr(settings.roll, 0.5));
  synthSeed(was);
  return renderBuffer(chain.context).then(function (buf) {
    const rate = buf.sampleRate,
      outLeft = buf.getChannelData(0),
      outRight = buf.getChannelData(1),
      dryLeft = buf.getChannelData(2),
      dryRight = buf.getChannelData(3);
    const from = Math.round(at * rate),
      to = Math.round((at + played.duration) * rate),
      dryPeak = peakOf(dryLeft, dryRight, from, to) || 1e-9;
    const size = 2048,
      hop = 1024,
      real = new Float64Array(size),
      imaginary = new Float64Array(size),
      band = new Float64Array(EDGES.length - 1),
      contour = [];
    let total = 0;
    for (let pos = from; pos < to; pos += hop) {
      for (let i = 0; i < size; i++) {
        const index = pos + i,
          sample = index < to ? (dryLeft[index] + dryRight[index]) * 0.5 : 0;
        real[i] = sample * (0.5 - 0.5 * Math.cos((TAU * i) / (size - 1)));
        imaginary[i] = 0;
      }
      fft(real, imaginary);
      let frameEnergy = 0,
        best = 0,
        bestBin = 0;
      for (let i = 1; i < size / 2; i++) {
        const power = real[i] * real[i] + imaginary[i] * imaginary[i],
          frequency = (i * rate) / size;
        total += power;
        frameEnergy += power;
        for (let k = 0; k < band.length; k++) {
          if (frequency >= EDGES[k] && frequency < EDGES[k + 1]) {
            band[k] += power;
            break;
          }
        }
        if (power > best) {
          best = power;
          bestBin = i;
        }
      }
      const frameDb = decibels(Math.sqrt(frameEnergy / (size * 0.375)) / dryPeak);
      contour.push([round2((pos - from) / rate), Math.round((bestBin * rate) / size), frameDb]);
    }
    const envelopeDb = stepLevels(dryLeft, dryRight, from, to, Math.round(0.01 * rate), dryPeak);
    let peakIndex = 0;
    for (let i = 1; i < envelopeDb.length; i++) if (envelopeDb[i] > envelopeDb[peakIndex]) peakIndex = i;
    let attack = 0;
    while (attack < peakIndex && envelopeDb[attack] < envelopeDb[peakIndex] - 3) attack++;
    let fall = envelopeDb.length - 1;
    while (fall > peakIndex && envelopeDb[fall] < envelopeDb[peakIndex] - 20) fall--;
    /**
     * The level of the bands from low to high, re the whole.
     * @param {number} low the lowest edge, Hz
     * @param {number} high the highest edge, Hz
     * @returns {number} the share, linear
     */
    const share = function (low, high) {
      let sum = 0;
      for (let k = 0; k < band.length; k++) if (EDGES[k] >= low && EDGES[k + 1] <= high) sum += band[k];
      return total > 0 ? Math.sqrt(sum / total) : 0;
    };
    const rms = rmsOf(outLeft, outRight, from, to),
      middle = share(150, 2000);
    return {
      id,
      duration: Math.round(played.duration * 1000) / 1000,
      edges: EDGES,
      bandsDb: Array.from(band, function (power) {
        return total > 0 ? decibels(Math.sqrt(power / total)) : -200;
      }),
      midDb: decibels(middle),
      midRmsDb: decibels(rms * middle),
      rmsDb: decibels(rms),
      envelope: envelopeDb,
      contour,
      attackMs: attack * 10,
      peakMs: peakIndex * 10,
      fall20Ms: (fall + 1 - peakIndex) * 10,
      error: played.error,
    };
  });
}

function definitions() {
  /** @type {Record<string, Pick<import('../sfx.js').SfxDefinition, 'volume' | 'pitchVariation' | 'cooldown' | 'maxVoices' | 'reverb'>>} */
  const out = {};
  for (const id of Registry.ids('sfx')) {
    const definition = Registry.get('sfx', id);
    if (!definition) continue; // never: every id Registry.ids lists is registered
    out[id] = {
      volume: definition.volume,
      pitchVariation: definition.pitchVariation,
      cooldown: definition.cooldown,
      maxVoices: definition.maxVoices,
      reverb: definition.reverb,
    };
  }
  return out;
}

/** The helpers under __LF.extensions.sfxlab. */
const helpers = { measure, detail, pack, bed, ambienceSequence, definitions };
/** @typedef {typeof helpers} SfxLabDebug The sound effects' measuring tools, __LF.extensions.sfxlab (DebugGroups) */

defineDebug('sfxlab', helpers);
