// Measuring tools for the fallback score: __LF.extensions.aumusic. Debug build only.
// Nobody can listen in the test container, so the score is judged by numbers. The kernel's own tool
// (__LF.extensions.audio.track) reports levels; this one keeps the rendered samples as well, so a test can look
// across the loop seam, weigh the spectrum, and write the samples to a file a person can listen to later.
//
//   await lf('LF.extensions.aumusic.render("hearthglade", 80)')    the track through the real chain -> a report
//   await lf('LF.extensions.aumusic.note("harp", 62, 0.5, 1)')     one note of one instrument, bare -> a report
//   LF.extensions.aumusic.left, .right                              the samples of the last render (Float32Array, 48
//   kHz)
// A render report: { id, seconds, rate, loopLen, notes, peak, peakDb, rmsDb, lufs, over, preMasterPeakDb,
//   loops: [{ rmsDb, lufs }],            each time round the loop (the first starts from silence)
//   seam:  { at, jump, bend, step },     at the loop point: largest sample-to-sample jump, largest change of
//                                        slope, and the level step in dB from the 0.25 s before to the 0.25 s after
//   bars:  { jump, bend, step },         the largest of the same three over every other bar line
//   bands: { sub, low, lowmid, mid, high, air }   share of the energy: below 60 Hz, to 250, to 500, to 2000, to 6000, above
//   quiet: the lowest 0.4 s level in dB (a hole in the music), loud: the highest }
import { defineDebug } from '../../core/debug.js';
import { Registry } from '../../core/registry.js';
import { messageOf } from '../../core/errors.js';
import { clamp, TAU } from '../../core/mathx.js';
import { AudioSystem, buildGraph, setLevels } from '../engine.js';
import { makeSynthMusic, compileTrack, MUSIC } from '../music.js';
import { synthSeed } from '../synth.js';
import { decibels, renderBuffer } from '../sfx/zz_kernel_audio.debug.js';

const RATE = 48000;
/** @type {Float32Array | null} the last render's left channel */
let lastLeft = null;
/** @type {Float32Array | null} the last render's right channel */
let lastRight = null;

/**
 * The levels of two channels from one sample to another.
 * @param {Float32Array} left the left channel
 * @param {Float32Array} right the right channel
 * @param {number} from the first sample
 * @param {number} to the sample after the last
 * @returns {{ peak: number, over: number, rms: number }} the peak, the samples at full scale, and the RMS
 */
function level(left, right, from, to) {
  let sum = 0,
    peak = 0,
    over = 0;
  for (let i = from; i < to; i++) {
    const sampleLeft = left[i],
      sampleRight = right[i],
      magnitude = Math.max(sampleLeft < 0 ? -sampleLeft : sampleLeft, sampleRight < 0 ? -sampleRight : sampleRight);
    if (magnitude > peak) peak = magnitude;
    if (magnitude >= 0.999) over++;
    sum += sampleLeft * sampleLeft + sampleRight * sampleRight;
  }
  return { peak, over, rms: Math.sqrt(sum / (2 * Math.max(1, to - from))) };
}
/**
 * Loudness the way broadcast meters weigh it (the two K-weighting filters at 48 kHz), without gating.
 * @param {Float32Array} left the left channel
 * @param {Float32Array} right the right channel
 * @param {number} from the first sample
 * @param {number} to the sample after the last
 * @returns {number} the loudness in LUFS, to one decimal; -200 for silence
 */
function lufs(left, right, from, to) {
  let sum = 0;
  for (let channel = 0; channel < 2; channel++) {
    const samples = channel ? right : left;
    let sample1 = 0,
      sample2 = 0,
      shelved1 = 0,
      shelved2 = 0,
      band1 = 0,
      band2 = 0,
      out1 = 0,
      out2 = 0;
    for (let i = from; i < to; i++) {
      const sample = samples[i];
      const shelved =
        1.53512485958697 * sample -
        2.69169618940638 * sample1 +
        1.19839281085285 * sample2 +
        1.69065929318241 * shelved1 -
        0.73248077421585 * shelved2;
      sample2 = sample1;
      sample1 = sample;
      shelved2 = shelved1;
      shelved1 = shelved;
      const weighted = shelved - 2 * band1 + band2 + 1.99004745483398 * out1 - 0.99007225036621 * out2;
      band2 = band1;
      band1 = shelved;
      out2 = out1;
      out1 = weighted;
      sum += weighted * weighted;
    }
  }
  const meanSquare = sum / Math.max(1, to - from);
  return meanSquare > 0 ? Math.round((-0.691 + (10 * Math.log(meanSquare)) / Math.LN10) * 10) / 10 : -200;
}
/**
 * At a sample: the largest jump and the largest change of slope within 20 ms either side, and the level step.
 * @param {Float32Array} left the left channel
 * @param {Float32Array} right the right channel
 * @param {number} sample the sample
 * @param {number} end the samples there are
 * @returns {{ jump: number, bend: number, step: number }} the jump, the change of slope, and the level step in dB
 */
function edge(left, right, sample, end) {
  const reach = Math.round(0.02 * RATE),
    quarter = Math.round(0.25 * RATE);
  let jump = 0,
    bend = 0;
  for (let k = Math.max(2, sample - reach); k < Math.min(end, sample + reach); k++) {
    for (let channel = 0; channel < 2; channel++) {
      const samples = channel ? right : left;
      const slope = Math.abs(samples[k] - samples[k - 1]),
        curve = Math.abs(samples[k] - 2 * samples[k - 1] + samples[k - 2]);
      if (slope > jump) jump = slope;
      if (curve > bend) bend = curve;
    }
  }
  const before = level(left, right, Math.max(0, sample - quarter), sample).rms,
    after = level(left, right, sample, Math.min(end, sample + quarter)).rms;
  return {
    jump: Math.round(jump * 1e5) / 1e5,
    bend: Math.round(bend * 1e5) / 1e5,
    step: before > 0 && after > 0 ? Math.round((decibels(after) - decibels(before)) * 10) / 10 : 0,
  };
}
/**
 * In-place radix-2 FFT (real, imaginary of length n, a power of two).
 * @param {Float64Array} real the real parts, changed in place
 * @param {Float64Array} imaginary the imaginary parts, changed in place
 */
function fft(real, imaginary) {
  const size = real.length;
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let swap = real[i];
      real[i] = real[j];
      real[j] = swap;
      swap = imaginary[i];
      imaginary[i] = imaginary[j];
      imaginary[j] = swap;
    }
  }
  for (let len = 2; len <= size; len <<= 1) {
    const angleStep = -TAU / len,
      stepReal = Math.cos(angleStep),
      stepImaginary = Math.sin(angleStep);
    for (let i = 0; i < size; i += len) {
      let twiddleReal = 1,
        twiddleImaginary = 0;
      for (let k = 0; k < len / 2; k++) {
        const lower = i + k,
          upper = lower + len / 2;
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
const EDGES = [60, 250, 500, 2000, 6000];
const NAMES = ['sub', 'low', 'lowmid', 'mid', 'high', 'air'];
/**
 * The spectral centroid and the energy share of each band, from one sample to another.
 * @param {Float32Array} left the left channel
 * @param {Float32Array} right the right channel
 * @param {number} from the first sample
 * @param {number} to the sample after the last
 * @returns {Record<string, number | Record<string, number>>} centroid, the six shares by name, levels: the six in dB,
 *   and above2k
 */
function bands(left, right, from, to) {
  const size = 4096,
    real = new Float64Array(size),
    imaginary = new Float64Array(size),
    sums = [0, 0, 0, 0, 0, 0];
  let centroid = 0,
    total = 0,
    blocks = 0;
  for (let at = from; at + size <= to; at += size) {
    blocks++;
    for (let i = 0; i < size; i++) {
      real[i] = (left[at + i] + right[at + i]) * 0.5 * (0.5 - 0.5 * Math.cos((TAU * i) / (size - 1)));
      imaginary[i] = 0;
    }
    fft(real, imaginary);
    for (let k = 1; k < size / 2; k++) {
      const frequency = (k * RATE) / size,
        power = real[k] * real[k] + imaginary[k] * imaginary[k];
      let band = 0;
      while (band < 5 && frequency >= EDGES[band]) band++;
      sums[band] += power;
      centroid += power * frequency;
      total += power;
    }
  }
  /** @type {Record<string, number | Record<string, number>>} */
  const out = { centroid: total > 0 ? Math.round(centroid / total) : 0 };
  for (let i = 0; i < 6; i++) out[NAMES[i]] = total > 0 ? Math.round((1000 * sums[i]) / total) / 10 : 0;
  // The same bands as levels (dB, on one scale for every render), and the share above 2 kHz to two places.
  /** @type {Record<string, number>} */
  const levels = {};
  out.levels = levels;
  for (let i = 0; i < 6; i++) {
    levels[NAMES[i]] =
      sums[i] > 0 && blocks
        ? Math.round((100 * Math.log(sums[i] / blocks / ((size * size) / 16))) / Math.LN10) / 10
        : -200;
  }
  out.above2k = total > 0 ? Math.round((10000 * (sums[4] + sums[5])) / total) / 100 : 0;
  return out;
}

/**
 * The track through the real chain (compressor, soft clip, reverb) at the default option volumes.
 * @param {string | import('../music.js').TrackDefinition} id the track id, or an inline definition
 * @param {number} [seconds] the length rendered, 1 to 400; two loops and two seconds by default
 * @param {{ music?: number, seed?: number, from?: number, duckAt?: number }} [options] music: the music level; seed;
 *   from: the seconds into the loop to start at; duckAt: when a dialogue duck starts
 * @returns {Promise<Record<string, unknown>>} the report described at the top of this file, or { id, error }
 */
function render(id, seconds, options) {
  const definition = typeof id === 'string' ? Registry.get('track', id) : id;
  if (!definition) return Promise.resolve({ id, error: 'not defined' });
  const settings = options || {};
  const track = compileTrack(definition);
  const renderSeconds = clamp(typeof seconds === 'number' ? seconds : track.loopLen * 2 + 2, 1, 400);
  const audioCtx = AudioSystem.offline(renderSeconds, 4, RATE);
  if (!audioCtx) return Promise.resolve({ id, error: 'this browser has no offline audio context' });
  const merger = audioCtx.createChannelMerger(4);
  merger.connect(audioCtx.destination);
  const graph = buildGraph(audioCtx, null);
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
  tap(graph.out, 0);
  tap(graph.bus.master, 2);
  setLevels(graph, 0.8, 0.8, typeof settings.music === 'number' ? settings.music : 0.6, 0, false);
  const music = makeSynthMusic(audioCtx, graph.bus.music, graph.send.music);
  const was = synthSeed((settings.seed || 1) + 0xa0d105);
  const deck = music.play(definition, 0, 0);
  // options.from: start the render this many seconds into the loop (notes that began earlier are left out), so
  // the end of the loop and its seam can be measured without rendering the whole track.
  const from = typeof settings.from === 'number' && settings.from > 0 ? Math.min(settings.from, track.loopLen) : 0;
  if (from && deck) deck.t0 -= from;
  const skip = from ? 0 : -1;
  if (typeof settings.duckAt === 'number') {
    music.duck(MUSIC.DUCK_DIALOGUE, MUSIC.DUCK_DURATION, settings.duckAt);
    music.duck(1, MUSIC.DUCK_DURATION, settings.duckAt + 4);
  }
  // The notes are scheduled a second at a time while the render is held, as the live player schedules a
  // little ahead of the clock. (Scheduling a whole track at once works too, but every waiting note costs
  // time in every block, and a render then takes as long as the music.)
  const CHUNK = 1;
  music.schedule(CHUNK + 0.5, skip);
  if (audioCtx.suspend) {
    /**
     * Holds the render every CHUNK seconds to schedule the next notes, as the live player does.
     * @param {number} time the render time to hold at
     */
    const hold = function (time) {
      if (time >= renderSeconds) return;
      audioCtx.suspend(time).then(function () {
        music.schedule(time + CHUNK + 0.5, skip);
        music.sweep(time);
        hold(time + CHUNK);
        audioCtx.resume();
      });
    };
    hold(CHUNK);
  } else music.schedule(renderSeconds, skip);
  return renderBuffer(audioCtx).then(function (buf) {
    synthSeed(was);
    const left = buf.getChannelData(0),
      right = buf.getChannelData(1),
      count = buf.length;
    lastLeft = left;
    lastRight = right;
    const all = level(left, right, 0, count),
      dry = level(buf.getChannelData(2), buf.getChannelData(3), 0, count);
    const loop = Math.round(track.loopLen * RATE),
      lead = Math.round((MUSIC.LEAD - from) * RATE),
      bar = track.stepsPerBar * track.stepDuration * RATE;
    const report = {
      id: typeof id === 'string' ? id : '(inline)',
      from,
      seconds: count / RATE,
      rate: RATE,
      loopLen: Math.round(track.loopLen * 1000) / 1000,
      bars: track.bars,
      bpm: track.bpm,
      notes: track.noteCount,
      problems: track.problems,
      peak: Math.round(all.peak * 1e4) / 1e4,
      peakDb: decibels(all.peak),
      rmsDb: decibels(all.rms),
      lufs: lufs(left, right, 0, count),
      over: all.over,
      preMasterPeakDb: decibels(dry.peak),
      /** @type {{ rmsDb: number, lufs: number, peakDb: number }[]} */
      loops: [],
      /** @type {(ReturnType<typeof edge> & { at: number }) | null} */
      seam: null,
      /** @type {typeof worst | null} */
      bars2: null,
      bands: bands(left, right, 0, count),
      quiet: 0,
      loud: 0,
    };
    for (let k = 0; lead + (k + 1) * loop <= count; k++) {
      const start = lead + k * loop,
        stop = start + loop;
      if (start < 0) continue;
      const measured = level(left, right, start, stop);
      report.loops.push({
        rmsDb: decibels(measured.rms),
        lufs: lufs(left, right, start, stop),
        peakDb: decibels(measured.peak),
      });
    }
    if (lead + loop + RATE / 2 < count) {
      report.seam = Object.assign(
        { at: Math.round(((lead + loop) / RATE) * 1000) / 1000 },
        edge(left, right, lead + loop, count),
      );
    }
    const worst = { jump: 0, bend: 0, step: 0, stepBar: 0, steps: /** @type {string[]} */ ([]) };
    for (let k = 1; k < track.bars; k++) {
      const sample = lead + Math.round(k * bar);
      if (sample < RATE * 2) continue; // a bar line before the render began, or among its first notes
      if (sample + RATE / 2 >= count) break;
      const edges = edge(left, right, sample, count);
      if (edges.jump > worst.jump) worst.jump = edges.jump;
      if (edges.bend > worst.bend) worst.bend = edges.bend;
      if (Math.abs(edges.step) > Math.abs(worst.step)) {
        worst.step = edges.step;
        worst.stepBar = k + 1;
      }
      if (Math.abs(edges.step) >= 6) worst.steps.push(k + 1 + ':' + edges.step);
    }
    report.bars2 = worst;
    // The quietest and the loudest 0.4 s after the first bar (a hole or a bump in the arrangement).
    const windowSize = Math.round(0.4 * RATE);
    let quietest = Infinity,
      loudest = 0;
    for (let start = Math.max(lead + Math.round(bar), RATE * 2); start + windowSize <= count; start += windowSize) {
      const rms = level(left, right, start, start + windowSize).rms;
      if (rms < quietest) quietest = rms;
      if (rms > loudest) loudest = rms;
    }
    report.quiet = decibels(quietest === Infinity ? 0 : quietest);
    report.loud = decibels(loudest);
    return report;
  });
}

/**
 * One note of one instrument on a bare context (no buses, no reverb): its level, how long it rings,
 * and how strong its first eight harmonics are (relative to the strongest, in dB).
 * @param {string} instrumentId the instrument id
 * @param {number} midi the MIDI note
 * @param {number} [len] its length in seconds; 0.5 by default
 * @param {number} [velocity] its velocity; 1 by default
 * @returns {Promise<Record<string, unknown>>} the note's levels, ring, harmonics and bands, or { instrument, error }
 */
function note(instrumentId, midi, len, velocity) {
  const instrument = Registry.get('instrument', instrumentId);
  if (typeof instrument !== 'function') return Promise.resolve({ instrument: instrumentId, error: 'not defined' });
  const renderSeconds = (len || 0.5) + 4.5;
  const audioCtx = AudioSystem.offline(renderSeconds, 2, RATE);
  if (!audioCtx) {
    return Promise.resolve({ instrument: instrumentId, error: 'this browser has no offline audio context' });
  }
  const was = synthSeed(7 + 0xa0d105);
  let error = '';
  try {
    instrument(audioCtx, audioCtx.destination, 0.05, midi, len || 0.5, velocity === undefined ? 1 : velocity);
  } catch (err) {
    error = messageOf(err);
  }
  synthSeed(was);
  return renderBuffer(audioCtx).then(function (buf) {
    const left = buf.getChannelData(0),
      right = buf.getChannelData(1),
      count = buf.length;
    const all = level(left, right, 0, count);
    let last = 0,
      bad = 0;
    for (let i = 0; i < count; i++) {
      if (Math.abs(left[i]) > 0.001 || Math.abs(right[i]) > 0.001) last = i;
      if (Number.isNaN(left[i]) || Number.isNaN(right[i])) bad++;
    }
    const frequency = 440 * Math.pow(2, (midi - 69) / 12),
      span = Math.min(count, Math.round(((len || 0.5) + 0.05) * RATE)),
      from = Math.round(0.05 * RATE);
    /** @type {number[]} */
    const harmonics = [];
    let top = 0;
    for (let harmonic = 1; harmonic <= 8; harmonic++) {
      const omega = (TAU * frequency * harmonic) / RATE;
      let real = 0,
        imaginary = 0;
      for (let i = from; i < span; i++) {
        const sample = (left[i] + right[i]) * 0.5;
        real += sample * Math.cos(omega * i);
        imaginary += sample * Math.sin(omega * i);
      }
      const amplitude = (2 * Math.sqrt(real * real + imaginary * imaginary)) / Math.max(1, span - from);
      harmonics.push(amplitude);
      if (amplitude > top) top = amplitude;
    }
    const edges = edge(left, right, Math.round((0.05 + (len || 0.5)) * RATE), count);
    return {
      instrument: instrumentId,
      midi,
      error,
      nan: bad,
      peak: Math.round(all.peak * 1000) / 1000,
      peakDb: decibels(all.peak),
      rmsDb: decibels(level(left, right, from, span).rms),
      ends: Math.round((last / RATE) * 100) / 100,
      endLevel: Math.max(Math.abs(left[count - 1]), Math.abs(right[count - 1])),
      jump: edges.jump,
      harmonics: harmonics.map(function (amplitude) {
        return top > 0 ? decibels(amplitude / top) : -200;
      }),
      bands: bands(left, right, 0, count),
    };
  });
}

/** The helpers under __LF.extensions.aumusic. */
const helpers = {
  render,
  note,
  /**
   * The length of a track's loop in seconds.
   * @param {string} id the track id
   * @returns {number} the length; 0 for an unknown track
   */
  loop(id) {
    const definition = Registry.get('track', id);
    return definition ? compileTrack(definition).loopLen : 0;
  },
  /**
   * Of the last render: the levels between two times.
   * @param {number} fromSeconds the start, s
   * @param {number} toSeconds the end, s
   * @returns {{ rmsDb: number, peakDb: number, lufs: number, over: number } | null} the levels, or null before a render
   */
  level(fromSeconds, toSeconds) {
    const left = lastLeft,
      right = lastRight;
    if (!left || !right) return null;
    const start = Math.max(0, Math.round(fromSeconds * RATE)),
      end = Math.min(left.length, Math.round(toSeconds * RATE)),
      measured = level(left, right, start, end);
    return {
      rmsDb: decibels(measured.rms),
      peakDb: decibels(measured.peak),
      lufs: lufs(left, right, start, end),
      over: measured.over,
    };
  },
  /**
   * Of the last render: its samples between two times as 16-bit stereo PCM in base64.
   * @param {number} fromSeconds the start, s
   * @param {number} toSeconds the end, s
   * @returns {string} the PCM; '' before a render
   */
  pcm(fromSeconds, toSeconds) {
    const left = lastLeft,
      right = lastRight;
    if (!left || !right) return '';
    const start = Math.max(0, Math.round(fromSeconds * RATE)),
      end = Math.min(left.length, Math.round(toSeconds * RATE));
    let out = '';
    for (let at = start; at < end; at += 6000) {
      // 6000 frames = 24000 bytes, a multiple of three: the pieces join
      const frameCount = Math.min(end, at + 6000) - at,
        bytes = new Uint8Array(frameCount * 4);
      for (let k = 0; k < frameCount; k++) {
        for (let channel = 0; channel < 2; channel++) {
          const sample = (channel ? right : left)[at + k],
            word = clamp(Math.round(sample * 32767), -32768, 32767) & 0xffff;
          bytes[k * 4 + channel * 2] = word & 255;
          bytes[k * 4 + channel * 2 + 1] = word >> 8;
        }
      }
      let binary = '';
      for (let k = 0; k < bytes.length; k += 8000) binary += String.fromCharCode(...bytes.subarray(k, k + 8000));
      out += btoa(binary);
    }
    return out;
  },
  get length() {
    return lastLeft ? lastLeft.length / RATE : 0;
  },
  get left() {
    return lastLeft;
  },
  get right() {
    return lastRight;
  },
  // What every registered track says about itself: the checks of the notation (an empty list is good).
  errors() {
    /** @type {Record<string, string[]>} */
    const out = {};
    for (const id of Registry.ids('track')) {
      const definition = Registry.get('track', id);
      if (definition && definition.meta && definition.meta.errors.length) out[id] = definition.meta.errors;
    }
    return out;
  },
};
/** @typedef {typeof helpers} MusicDebug The fallback score's measuring tools, __LF.extensions.aumusic (DebugGroups) */

defineDebug('aumusic', helpers);
