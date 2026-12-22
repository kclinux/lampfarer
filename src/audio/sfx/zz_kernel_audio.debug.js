// Kernel debug tools for audio: __LF.extensions.audio. Debug build only (ARCHITECTURE 3.23).
// Nobody can listen in the test container, so sound is proved by measurement: the same chain and the
// same players are built on an offline context, rendered faster than real time, and the samples are
// measured. Levels are in dBFS (0 dB = full scale = 1.0).
//
// From a test (tests/e2e/<set>.<topic>.mjs), with `lf` from the e2e runner:
//   await lf('LF.extensions.audio.sfx("hit_soft")')              one effect            -> a row, see sfxRow below
//   await lf('LF.extensions.audio.all("sfx")')                   every registered one  -> a list of rows
//   await lf('LF.extensions.audio.track("thornwood", 20)')       a fallback track      -> a report with .loop
//   await lf('LF.extensions.audio.ambience("forest", 12)')       an ambience bed       -> a report
//   await lf('LF.extensions.audio.render({ seconds, events })')  anything, mixed       -> a report
//   lf('LF.extensions.audio.check()')                            field checks of every definition -> { 'sfx:id':
//   [problems] }
// Events of render(): { at, sfx: id, volume, pitch, pan, vary }   { at, music: id | definition | null, fade }
//                     { at, duck: 0..1, duration }              { at, ambience: id | null, fade }
//                     { at, bedDuck: 0..1, duration }           the ambience's duck
//                     { at, fxDuck: 0..1, duration }            the effects' duck
//                     { at, narration: seconds }                a narration line heard from at for that long: the
//                                                               ducks of the music, the ambience and the effects the
//                                                               narrator makes (narrationDucks in voice.js; the line
//                                                               itself is not rendered, the voice never goes through
//                                                               Web Audio). The lines of one render are one
//                                                               cutscene's: no hold after the last, unless one of
//                                                               them has dialogueAfter: true (a dialogue follows the
//                                                               last; its own duck is not rendered)
// The same spec gives the same report every time (spec.seed changes the random numbers the sounds draw).
// A report: { seconds, rate, out, preMaster, compressor, dry, silent, limited, events, envelope }
//   out         what reaches the speakers (after the compressor and the soft clip)
//   preMaster   the mix before the compressor
//   compressor  after the compressor, before the soft clip
//   dry         the sfx bus alone (no reverb)
//   each: { peak, peakDb, rms, rmsDb, over (samples at or above 0.999), dcOffset, peakAt (seconds) }
//   silent      out.peak below 0.0001
//   limited     the soft clip had work to do (compressor.peak above its knee)
//   envelope    { dt, out: [rms per window], preMaster: [...], tones: { '220': [amplitude per window, at
//               `preMaster`] }, tonesOut: { same, at `out` } } (spec.envelopeWindow sets the window, 0.05 s;
//               spec.tones lists the frequencies to follow)
import { defineDebug } from '../../core/debug.js';
import { Registry } from '../../core/registry.js';
import { Options } from '../../core/options.js';
import { makeRng } from '../../core/rng.js';
import { clamp, TAU } from '../../core/mathx.js';
import { AudioSystem, buildGraph, setLevels, MASTER } from '../engine.js';
import { Sfx, sfxVoice, sfxPitch, sfxError, SFX } from '../sfx.js';
import { Music, makeSynthMusic, compileTrack, checkTrack, MUSIC } from '../music.js';
import { Ambience, makeAmbiencePlayer } from '../ambience.js';
import { Voice, narrationDucks } from '../voice.js';
import { synthSeed } from '../synth.js';

/**
 * The level over time of a rendered sound: the window length, the RMS of the output and of the bus before the master
 * chain per window, and the same for each asked-for tone frequency.
 * @typedef {{ dt: number, out: number[], preMaster: number[], tones: Record<string, number[]>,
 *   tonesOut: Record<string, number[]> }} EnvelopeTrace
 */
/**
 * The levels of a stretch of two channels.
 * @typedef {{ peak: number, peakDb: number, rms: number, rmsDb: number, over: number, dcOffset: number,
 *   peakAt: number }} Stats
 */
/**
 * One timed event of a render: an effect, a track, a duck or an ambience bed.
 * @typedef {object} RenderEvent
 * @property {number} [at] the time it happens, in seconds from the start
 * @property {string} [sfx] an effect id
 * @property {number} [volume] the effect's level, times its own
 * @property {number} [pitch] the effect's pitch factor
 * @property {number} [pan] the effect's pan, -1 left .. 1 right
 * @property {boolean} [vary] true: a random pitch roll, as the live player gives
 * @property {string | import('../music.js').TrackDefinition | null} [music] a track id or definition, or null for
 *   silence
 * @property {number} [fade] the track's or bed's fade in seconds
 * @property {number} [duck] the music's duck level
 * @property {number} [bedDuck] the ambience's duck level
 * @property {number} [fxDuck] the effects' duck level
 * @property {number} [duration] the duck's length in seconds
 * @property {number} [narration] a narration line's length in seconds: the ducks it makes
 * @property {boolean} [dialogueAfter] on a narration line: a dialogue follows the scene's last line
 * @property {string | null} [ambience] an ambience id, or null for silence
 */
/**
 * What a render is asked to do.
 * @typedef {object} RenderSpec
 * @property {number} [seconds] the length rendered, 0.05 to 180; 4 by default
 * @property {number} [rate] the sample rate
 * @property {RenderEvent[]} [events] what happens, in any order
 * @property {number} [seed] the seed of the random rolls
 * @property {{ master?: number, sfx?: number, music?: number }} [levels] the option levels; the defaults otherwise
 * @property {number} [envelopeWindow] the envelope's window in seconds, 0.05 by default
 * @property {number[]} [tones] frequencies whose level the envelope follows
 */
/**
 * A render's log of one event.
 * @typedef {object} LogEntry
 * @property {number} at the time it happened
 * @property {string} [sfx] the effect id
 * @property {number} [duration] the effect's length in seconds
 * @property {string} [error] what went wrong, or ''
 * @property {number} [cutDb] how loud the sfx bus still is where the voice is cut
 * @property {string | null} [music] the track id, '(inline)', or null
 * @property {string[]} [problems] what is wrong with the track
 * @property {number} [duck] the duck level
 * @property {number} [bedDuck] the ambience's duck level
 * @property {number} [fxDuck] the effects' duck level
 * @property {string | null} [ambience] the ambience id
 */
/**
 * What a render measured.
 * @typedef {object} RenderReport
 * @property {number} seconds the length rendered
 * @property {number} rate the sample rate
 * @property {Stats} out the output
 * @property {Stats} preMaster the bus before the master chain
 * @property {Stats} compressor the compressor's output
 * @property {Stats} dry the sfx bus alone
 * @property {boolean} silent true when the output never rose above -80 dB
 * @property {boolean} limited true when the compressor went over its knee
 * @property {LogEntry[]} events the log of each event
 * @property {EnvelopeTrace} envelope the levels over time
 */
/** @typedef {{ error: string }} RenderError a render that could not run */
/**
 * One effect's row of measurements (sfxRow).
 * @typedef {{ id: string, error: string, duration?: number, peakDb?: number, rmsDb?: number, preMasterPeakDb?: number,
 *   dryPeakDb?: number, cutDb?: number, silent?: boolean, limited?: boolean }} SfxRow
 */
/**
 * One track's row of measurements (all('track')).
 * @typedef {{ id: string, error: string, peakDb: number | null, rmsDb: number | null, preMasterPeakDb: number | null,
 *   silent: boolean, limited: boolean, loop: TrackReport['loop'] | null, problems: string[] }} TrackRow
 */
/**
 * A track's render, with its loop's levels and the problems of its definition.
 * @typedef {RenderReport & { id: string, loop: { seconds: number, notes: number, firstDb: number,
 *   secondDb: number | null }, problems: string[] }} TrackReport
 */

/**
 * A number, or the default for anything else (NaN included).
 * @param {unknown} value the value
 * @param {number} fallback the default
 * @returns {number} value when it is a number, else fallback
 */
export function numberOr(value, fallback) {
  return typeof value === 'number' && !Number.isNaN(value) ? value : fallback;
}
/**
 * A level in dB, to one decimal.
 * @param {number} gain the linear level
 * @returns {number} the dB value; -200 for 0 or less
 */
export function decibels(gain) {
  return gain > 0 ? Math.round((200 * Math.log(gain)) / Math.LN10) / 10 : -200;
}
/**
 * A number rounded to a step of 1 / k.
 * @param {number} value the number
 * @param {number} steps the steps per unit
 * @returns {number} the rounded number
 */
function round(value, steps) {
  return Math.round(value * steps) / steps;
}

/**
 * The levels of two channels from one sample to another.
 * @param {Float32Array} left the left channel
 * @param {Float32Array} right the right channel
 * @param {number} [from] the first sample; 0 by default
 * @param {number} [to] the sample after the last; the end by default
 * @returns {Stats} the peak, RMS, samples over full scale, DC offset and where the peak is
 */
function stats(left, right, from, to) {
  const begin = from || 0,
    end = to === undefined ? left.length : Math.min(to, left.length);
  let peak = 0,
    sum = 0,
    over = 0,
    offset = 0,
    at = 0;
  for (let i = begin; i < end; i++) {
    const sampleLeft = left[i],
      sampleRight = right[i],
      sizeLeft = sampleLeft < 0 ? -sampleLeft : sampleLeft,
      sizeRight = sampleRight < 0 ? -sampleRight : sampleRight,
      magnitude = sizeLeft > sizeRight ? sizeLeft : sizeRight;
    if (magnitude > peak) {
      peak = magnitude;
      at = i;
    }
    if (magnitude >= 0.999) over++;
    sum += sampleLeft * sampleLeft + sampleRight * sampleRight;
    offset += sampleLeft + sampleRight;
  }
  const count = Math.max(1, end - begin),
    rms = Math.sqrt(sum / (2 * count));
  return {
    peak: round(peak, 1e5),
    peakDb: decibels(peak),
    rms: round(rms, 1e5),
    rmsDb: decibels(rms),
    over,
    dcOffset: round(offset / (2 * count), 1e6),
    peakAt: at,
  };
}
/**
 * The amplitude of one frequency in a window (Goertzel with a Hann window).
 * @param {Float32Array} samples the channel
 * @param {number} from the window's first sample
 * @param {number} count the window's length in samples
 * @param {number} frequency the frequency, Hz
 * @param {number} rate the sample rate
 * @returns {number} the amplitude
 */
function tone(samples, from, count, frequency, rate) {
  const coefficient = 2 * Math.cos((TAU * frequency) / rate),
    step = TAU / (count - 1);
  let previous = 0,
    beforePrevious = 0;
  for (let i = 0; i < count; i++) {
    const state = samples[from + i] * (0.5 - 0.5 * Math.cos(step * i)) + coefficient * previous - beforePrevious;
    beforePrevious = previous;
    previous = state;
  }
  return (
    (4 *
      Math.sqrt(
        Math.max(0, previous * previous + beforePrevious * beforePrevious - coefficient * previous * beforePrevious),
      )) /
    count
  );
}
/**
 * Renders an offline context. Settles once, whether the browser reports through the promise or oncomplete.
 * @param {OfflineAudioContext} audioCtx the context, with everything scheduled
 * @returns {Promise<AudioBuffer>} the rendered buffer
 */
export function renderBuffer(audioCtx) {
  return new Promise(function (resolve, reject) {
    let done = false;
    /**
     * Settles with the buffer, once.
     * @param {AudioBuffer} buf the rendered buffer
     */
    const finish = function (buf) {
      if (!done) {
        done = true;
        resolve(buf);
      }
    };
    audioCtx.oncomplete = function (event) {
      finish(event.renderedBuffer);
    };
    let promise;
    try {
      promise = audioCtx.startRendering();
    } catch (error) {
      reject(error);
      return;
    }
    if (promise && promise.then) promise.then(finish, reject);
  });
}
/**
 * How long build() says the effect is, without rendering anything.
 * @param {import('../sfx.js').SfxDefinition} definition the effect definition
 * @returns {number} the length in seconds, or 0 when build() failed
 */
function sfxLength(definition) {
  const audioCtx = AudioSystem.offline(0.01, 1, 48000);
  if (!audioCtx) return 0;
  return sfxVoice(audioCtx, audioCtx.destination, null, definition, 0, 1, 0, 1, 1, {});
}
/**
 * A track definition from an id or an inline definition.
 * @param {string | import('../music.js').TrackDefinition | null | undefined} track the id or the definition
 * @returns {import('../music.js').TrackDefinition | null} the definition, or null when there is none
 */
function trackDefinition(track) {
  return typeof track === 'string'
    ? Registry.get('track', track) || null
    : track && typeof track === 'object'
      ? track
      : null;
}

/** @type {ReadonlyArray<'out' | 'preMaster' | 'compressor' | 'dry'>} the four taps of a render */
const STAT_KEYS = ['out', 'preMaster', 'compressor', 'dry'];
/**
 * Renders a list of timed events offline through the whole chain and measures the result.
 * @param {RenderSpec} [spec] what to render; every field is optional
 * @returns {Promise<RenderError | RenderReport>} the measurements, or why it could not run
 */
function render(spec) {
  /** @type {RenderSpec} */
  const options = spec || {};
  const seconds = clamp(numberOr(options.seconds, 4), 0.05, 180);
  const audioCtx = AudioSystem.offline(seconds, 8, options.rate);
  if (!audioCtx) return Promise.resolve({ error: 'this browser has no offline audio context' });
  const merger = audioCtx.createChannelMerger(8);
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
  graph.bus.sfx.connect(dry);
  tap(graph.out, 0);
  tap(graph.bus.master, 2);
  tap(graph.compressor, 4);
  tap(dry, 6);
  /** @type {NonNullable<RenderSpec['levels']>} */
  const levels = options.levels || {};
  // the default option values
  setLevels(graph, numberOr(levels.master, 0.8), numberOr(levels.sfx, 0.8), numberOr(levels.music, 0.6), 0, false);
  const music = makeSynthMusic(audioCtx, graph.bus.music, graph.send.music);
  const ambience = makeAmbiencePlayer(audioCtx, graph.bus.ambience, { offline: true }); // every bed is heard for its own span (see ambience.js)
  const rng = makeRng(numberOr(options.seed, 1));
  // the same render gives the same numbers every time
  const liveStream = synthSeed(numberOr(options.seed, 1) + 0xa0d105);
  const asked = Array.isArray(options.events) ? options.events : [];
  /** @type {[number, number][]} */
  const lines = [];
  let dialogueAfter = false;
  for (const event of asked) {
    if (event.narration === undefined) continue;
    lines.push([numberOr(event.at, 0), numberOr(event.at, 0) + event.narration]);
    if (event.dialogueAfter === true) dialogueAfter = true;
  }
  lines.sort(function (left, right) {
    return left[0] - right[0];
  });
  const events = asked.filter((event) => event.narration === undefined);
  for (const move of narrationDucks(lines, dialogueAfter)) {
    if (move.music !== undefined) events.push({ at: move.at, duck: move.music, duration: move.duration });
    if (move.beds !== undefined) events.push({ at: move.at, bedDuck: move.beds, duration: move.duration });
    if (move.effects !== undefined) events.push({ at: move.at, fxDuck: move.effects, duration: move.duration });
  }
  events.sort(function (left, right) {
    return numberOr(left.at, 0) - numberOr(right.at, 0);
  });
  /** @type {LogEntry[]} */
  const log = [];
  let ticked = 0;
  /**
   * Schedules the music and ticks the ambience up to a time.
   * @param {number} time the render time, s
   */
  const runTo = function (time) {
    music.schedule(time, -1);
    for (; ticked < time; ticked += 1 / 60) ambience.tick(ticked);
  };
  for (const event of events) {
    const at = Math.max(0, numberOr(event.at, 0));
    runTo(at);
    if (event.sfx !== undefined) {
      const definition = Registry.get('sfx', event.sfx);
      if (!definition) {
        log.push({ at, sfx: event.sfx, duration: 0, error: 'not defined' });
        continue;
      }
      const roll = event.vary ? rng.next() : 0.5,
        /** @type {Partial<import('../sfx.js').VoiceNodes>} */
        nodes = {};
      const volume = numberOr(definition.volume, SFX.volume) * numberOr(event.volume, 1);
      const duration = sfxVoice(
        audioCtx,
        graph.bus.sfx,
        graph.send.sfx,
        definition,
        at,
        volume,
        numberOr(event.pan, 0),
        sfxPitch(definition, numberOr(event.pitch, 1), roll),
        Math.floor(roll * 4294967296),
        nodes,
      );
      // where the live player cuts the voice
      if (duration > 0 && nodes.gain) nodes.gain.gain.setValueAtTime(0, at + duration + 0.1);
      log.push({ at, sfx: event.sfx, duration, error: duration > 0 ? '' : sfxError() });
    } else if (event.music !== undefined) {
      const definition = trackDefinition(event.music);
      if (event.music !== null && !definition) log.push({ at, music: String(event.music), error: 'not defined' });
      else {
        log.push({
          at,
          music: typeof event.music === 'string' ? event.music : event.music === null ? null : '(inline)',
          problems: definition ? checkTrack(definition) : [],
        });
      }
      music.play(definition, numberOr(event.fade, MUSIC.FADE), at);
    } else if (event.duck !== undefined) {
      music.duck(event.duck, numberOr(event.duration, MUSIC.DUCK_DURATION), at);
      log.push({ at, duck: event.duck });
    } else if (event.bedDuck !== undefined) {
      ambience.duck(event.bedDuck, numberOr(event.duration, MUSIC.DUCK_DURATION), at);
      log.push({ at, bedDuck: event.bedDuck });
    } else if (event.fxDuck !== undefined) {
      graph.effects.move(event.fxDuck, numberOr(event.duration, MUSIC.DUCK_DURATION), at);
      log.push({ at, fxDuck: event.fxDuck });
    } else if (event.ambience !== undefined) {
      const definition = typeof event.ambience === 'string' ? Registry.get('ambience', event.ambience) || null : null;
      if (typeof event.ambience === 'string' && !definition) {
        log.push({ at, ambience: event.ambience, error: 'not defined' });
      } else log.push({ at, ambience: event.ambience });
      ambience.set(definition, numberOr(event.fade, 1.5), at);
    }
  }
  runTo(seconds);
  synthSeed(liveStream);
  return renderBuffer(audioCtx).then(function (buf) {
    const channels = [];
    for (let i = 0; i < 8; i++) channels.push(buf.getChannelData(i));
    const rate = buf.sampleRate,
      total = buf.length;
    lastOut = { rate, left: channels[0], right: channels[1] };
    const envelopeWindow = Math.max(16, Math.round(numberOr(options.envelopeWindow, 0.05) * rate)),
      count = Math.floor(total / envelopeWindow);
    /** @type {EnvelopeTrace} */
    const trace = { dt: envelopeWindow / rate, out: [], preMaster: [], tones: {}, tonesOut: {} };
    /** @type {RenderReport} */
    const report = {
      seconds: total / rate,
      rate,
      out: stats(channels[0], channels[1]),
      preMaster: stats(channels[2], channels[3]),
      compressor: stats(channels[4], channels[5]),
      dry: stats(channels[6], channels[7]),
      silent: false,
      limited: false,
      events: log,
      envelope: trace,
    };
    report.silent = report.out.peak < 1e-4;
    report.limited = report.compressor.peak > MASTER.clipKnee;
    for (const stat of STAT_KEYS) report[stat].peakAt = round(report[stat].peakAt / rate, 1000);
    for (const entry of log) {
      // how loud the sfx bus still is where each voice gets cut (should be near silence)
      if (entry.sfx !== undefined && entry.duration !== undefined && entry.duration > 0) {
        const cutAt = Math.floor((entry.at + entry.duration) * rate),
          cutEnd = Math.floor((entry.at + entry.duration + 0.1) * rate);
        entry.cutDb = cutAt < total ? stats(channels[6], channels[7], cutAt, cutEnd).peakDb : -200;
      }
    }
    const tones = Array.isArray(options.tones) ? options.tones : [];
    for (const frequency of tones) {
      trace.tones[String(frequency)] = [];
      trace.tonesOut[String(frequency)] = [];
    }
    for (let envelopeWindowIdx = 0; envelopeWindowIdx < count; envelopeWindowIdx++) {
      const start = envelopeWindowIdx * envelopeWindow;
      trace.out.push(stats(channels[0], channels[1], start, start + envelopeWindow).rms);
      trace.preMaster.push(stats(channels[2], channels[3], start, start + envelopeWindow).rms);
      for (const frequency of tones) {
        trace.tones[String(frequency)].push(round(tone(channels[2], start, envelopeWindow, frequency, rate), 1e5));
        trace.tonesOut[String(frequency)].push(round(tone(channels[0], start, envelopeWindow, frequency, rate), 1e5));
      }
    }
    return report;
  });
}

/**
 * One effect, alone, at its base volume and pitch, at the default option volumes.
 * -> { id, duration, peakDb, rmsDb, preMasterPeakDb, dryPeakDb, cutDb, silent, limited, error }
 *    peakDb, rmsDb: at the output, over the whole render (the effect plus its reverb tail)
 *    preMasterPeakDb: before the compressor       dryPeakDb: the sfx bus alone
 *    cutDb: how loud the effect still is where the kernel cuts it. Above about -50, build() returns too short a length
 * @param {string} id the effect id
 * @param {{ volume?: number, pitch?: number, pan?: number, vary?: boolean, seed?: number,
 *   levels?: RenderSpec['levels'] }} [options] the play's level, pitch, pan and roll, and the option levels
 * @returns {Promise<SfxRow>} the measurements
 */
function sfxRow(id, options) {
  const definition = Registry.get('sfx', id);
  if (!definition) return Promise.resolve({ id, error: 'not defined' });
  const settings = options || {},
    duration = sfxLength(definition);
  if (!(duration > 0)) return Promise.resolve({ id, duration: 0, error: sfxError() });
  const event = {
    at: 0.05,
    sfx: id,
    volume: settings.volume,
    pitch: settings.pitch,
    pan: settings.pan,
    vary: settings.vary,
  };
  return render({
    seconds: 0.05 + duration + 0.1 + MASTER.reverbSeconds + 0.2,
    events: [event],
    seed: settings.seed,
    levels: settings.levels,
  }).then(function (result) {
    if ('error' in result) return { id, error: result.error };
    return {
      id,
      duration: result.events[0].duration,
      peakDb: result.out.peakDb,
      rmsDb: result.out.rmsDb,
      preMasterPeakDb: result.preMaster.peakDb,
      dryPeakDb: result.dry.peakDb,
      cutDb: result.events[0].cutDb,
      silent: result.silent,
      limited: result.limited,
      error: result.events[0].error || '',
    };
  });
}
/**
 * A track rendered for two loops and a second: its levels, and whether the second loop is as loud as the first.
 * @param {string | import('../music.js').TrackDefinition} id the track id, or an inline definition
 * @param {number} [seconds] the length rendered; two loops and a second by default, at most 90
 * @returns {Promise<RenderError | TrackReport | { id: string, error: string }>} the report, or why there is none
 */
function trackReport(id, seconds) {
  const definition = trackDefinition(id);
  if (!definition) return Promise.resolve({ id, error: 'not defined' });
  const track = compileTrack(definition);
  const len = numberOr(seconds, Math.min(track.loopLen * 2 + 1, 90));
  return render({ seconds: len, events: [{ at: 0, music: definition, fade: 0 }], envelopeWindow: 0.1 }).then(
    function (result) {
      if ('error' in result) return result;
      // The second time round should be as loud as the first: a loop that fades or swells is a mistake in the score.
      const per = Math.round(track.loopLen / result.envelope.dt);
      let sumA = 0,
        sumB = 0,
        countA = 0,
        countB = 0;
      for (let i = 0; i < result.envelope.preMaster.length; i++) {
        const power = result.envelope.preMaster[i] * result.envelope.preMaster[i];
        if (i < per) {
          sumA += power;
          countA++;
        } else if (i < per * 2) {
          sumB += power;
          countB++;
        }
      }
      /** @type {TrackReport} */
      const report = Object.assign(result, {
        id: typeof id === 'string' ? id : '(inline)',
        loop: {
          seconds: round(track.loopLen, 1000),
          notes: track.noteCount,
          firstDb: decibels(Math.sqrt(sumA / Math.max(1, countA))),
          secondDb: countB ? decibels(Math.sqrt(sumB / countB)) : null,
        },
        problems: track.problems,
      });
      return report;
    },
  );
}
/**
 * Runs one measurement after another, never two at once.
 * @template R
 * @param {string[]} ids the ids
 * @param {(id: string) => Promise<R>} one measures one id
 * @returns {Promise<R[]>} every result, in order
 */
function chain(ids, one) {
  /** @type {R[]} */
  const out = [];
  let promise = Promise.resolve();
  for (const id of ids) {
    promise = promise
      .then(function () {
        return one(id);
      })
      .then(function (row) {
        out.push(row);
      });
  }
  return promise.then(function () {
    return out;
  });
}
/** @type {{ rate: number, left: Float32Array, right: Float32Array } | null} the output of the last render() */
let lastOut = null;
/** @type {AnalyserNode | null} */
let analyser = null;
/** @type {Float32Array<ArrayBuffer> | null} */
let scratch = null;

/** The helpers under __LF.extensions.audio. */
const helpers = {
  AudioSystem,
  Sfx,
  Music,
  Ambience,
  Voice,
  MASTER,
  init() {
    AudioSystem.init();
  },
  // One step of what the kernel does every step.
  update() {
    Music.update();
    Ambience.update();
  },
  /**
   * Reads an option, after setting it when a value is given.
   * @param {string} key the option name
   * @param {unknown} [value] the new value
   * @returns {unknown} its value
   */
  option(key, value) {
    if (value !== undefined) Options.set(key, value);
    return Options.get(key);
  },
  state() {
    const audioCtx = AudioSystem.audioContext;
    return {
      unlocked: AudioSystem.unlocked,
      hidden: AudioSystem.hidden,
      contextState: audioCtx ? audioCtx.state : null,
      time: audioCtx ? audioCtx.currentTime : 0,
      rate: audioCtx ? audioCtx.sampleRate : 0,
      voices: Sfx.count,
      music: Music.info(),
      ambience: Ambience.current,
      beds: Ambience.beds,
      bedLevel: Ambience.level,
      fxLevel: Sfx.level,
      voiceOff: Voice.stopped,
      gain: AudioSystem.bus
        ? {
            master: AudioSystem.bus.master.gain.value,
            sfx: AudioSystem.bus.sfx.gain.value,
            music: AudioSystem.bus.music.gain.value,
            ambience: AudioSystem.bus.ambience.gain.value,
          }
        : null,
    };
  },
  // The loudest sample at the live output over the last 2048 samples (about 43 ms). Call it a few times while something plays.
  livePeak() {
    const graph = AudioSystem.graph;
    if (!graph) return -1;
    if (!analyser || !scratch) {
      analyser = graph.context.createAnalyser();
      analyser.fftSize = 2048;
      graph.out.connect(analyser);
      scratch = new Float32Array(2048);
    }
    analyser.getFloatTimeDomainData(scratch);
    let peak = 0;
    for (let i = 0; i < scratch.length; i++) {
      const magnitude = scratch[i] < 0 ? -scratch[i] : scratch[i];
      if (magnitude > peak) peak = magnitude;
    }
    return peak;
  },
  render,
  /**
   * The output of the last render() between two times, as stereo 32-bit float samples (left, right, left, ...,
   * little-endian) in base64, for a measuring tool outside the page. Ask for ten seconds or so at a time.
   * @param {number} fromSeconds the start, s
   * @param {number} toSeconds the end, s
   * @returns {string} the samples; '' before a render
   */
  pcm(fromSeconds, toSeconds) {
    if (!lastOut) return '';
    const left = lastOut.left,
      right = lastOut.right,
      start = clamp(Math.round(fromSeconds * lastOut.rate), 0, left.length),
      end = clamp(Math.round(toSeconds * lastOut.rate), start, left.length),
      interleaved = new Float32Array((end - start) * 2);
    for (let i = start; i < end; i++) {
      interleaved[(i - start) * 2] = left[i];
      interleaved[(i - start) * 2 + 1] = right[i];
    }
    const bytes = new Uint8Array(interleaved.buffer);
    let binary = '';
    for (let k = 0; k < bytes.length; k += 8190) binary += String.fromCharCode(...bytes.subarray(k, k + 8190));
    return btoa(binary);
  },
  sfx: sfxRow,
  track: trackReport,
  /**
   * An ambience bed rendered on its own.
   * @param {string | null} id the bed id
   * @param {number} [seconds] the length rendered; 10 by default
   * @returns {Promise<RenderError | RenderReport>} the measurements
   */
  ambience(id, seconds) {
    return render({ seconds: numberOr(seconds, 10), events: [{ at: 0, ambience: id, fade: 0 }], envelopeWindow: 0.1 });
  },
  /**
   * Every registered effect or track, one after the other. kind: 'sfx' | 'track'.
   * @param {'sfx' | 'track'} kind which
   * @returns {Promise<(SfxRow | TrackRow)[]>} one row per id
   */
  all(kind) {
    if (kind === 'track') {
      return chain(Registry.ids('track'), function (id) {
        return trackReport(id).then(function (result) {
          if ('error' in result) {
            return {
              id,
              error: result.error,
              peakDb: null,
              rmsDb: null,
              preMasterPeakDb: null,
              silent: false,
              limited: false,
              loop: null,
              problems: [],
            };
          }
          return {
            id,
            error: '',
            peakDb: result.out.peakDb,
            rmsDb: result.out.rmsDb,
            preMasterPeakDb: result.preMaster.peakDb,
            silent: result.silent,
            limited: result.limited,
            loop: result.loop,
            problems: result.problems,
          };
        });
      });
    }
    return chain(Registry.ids('sfx'), function (id) {
      return sfxRow(id);
    });
  },
  // Field checks of every sound definition in the build. -> { 'sfx:<id>': [problems], 'track:<id>': [...], ... } (empty when all is well)
  check() {
    /** @type {Record<string, string[]>} */
    const out = {};
    for (const id of Registry.ids('sfx')) {
      const problems = Sfx.check(Registry.get('sfx', id));
      if (problems.length) out['sfx:' + id] = problems;
    }
    for (const id of Registry.ids('track')) {
      const definition = Registry.get('track', id),
        problems = checkTrack(definition).slice();
      if (definition && Array.isArray(definition.voices)) {
        for (const voice of definition.voices) {
          if (voice && typeof voice.instrument === 'string' && !Registry.has('instrument', voice.instrument)) {
            problems.push('instrument "' + voice.instrument + '" is not defined');
          }
        }
      }
      if (problems.length) out['track:' + id] = problems;
    }
    for (const id of Registry.ids('instrument')) {
      if (typeof Registry.get('instrument', id) !== 'function') out['instrument:' + id] = ['not a function'];
    }
    for (const id of Registry.ids('ambience')) {
      const definition = Registry.get('ambience', id);
      if (!definition || typeof definition.build !== 'function') out['ambience:' + id] = ['build is not a function'];
    }
    return out;
  },
};
/** @typedef {typeof helpers} AudioDebug The audio kernel's measuring tools, __LF.extensions.audio (DebugGroups) */

defineDebug('audio', helpers);
