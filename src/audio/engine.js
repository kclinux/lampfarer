// Audio engine. ARCHITECTURE 3.10, 7.2. The context, the master chain, the buses and their volumes.
// The context is made inside the first raw input event (AudioSystem.unlock), never earlier.
// Chain: sfx (-> the effects' duck), music, ambience -> master -> compressor -> soft clip -> destination.
// Sends: sfx (through the same duck) and music each have a send into one short generated reverb that returns into
// master.
// This is the only file that may name the context constructors (ARCHITECTURE 7.1, S5).
// The players (sfx, music, ambience, voice) import this file; it imports none of them, so its module body always
// runs before theirs. src/audio/audio.js binds the players to the Cue seam.
import { Options } from '../core/options.js';
import { Registry } from '../core/registry.js';
import { Events } from '../core/events.js';
import { Platform } from '../core/platform/platform.js';
import { Log, messageOf } from '../core/errors.js';
import { makeRng } from '../core/rng.js';
import { clampedNumber } from '../core/mathx.js';

/** Master chain values (compressor, soft clip, reverb, ambience bus). One table so they can be tuned in one place. */
export const MASTER = Object.freeze({
  threshold: -12,
  knee: 10,
  ratio: 4,
  attack: 0.004,
  release: 0.14, // compressor
  clipKnee: 0.75,
  clipMax: 0.93, // soft clip: untouched below the knee, never above clipMax
  wet: 0.5, // reverb return level
  reverbSeconds: 1.2,
  reverbPreDelay: 0.012, // impulse length and pre-delay
  ambience: 1, // the ambience bus follows the sfx option times this
});

/** @type {Float32Array<ArrayBuffer> | null} */
let clipCurve = null;
function makeClipCurve() {
  if (clipCurve) return clipCurve;
  const size = 2049,
    curve = new Float32Array(size),
    knee = MASTER.clipKnee,
    span = MASTER.clipMax - knee;
  for (let i = 0; i < size; i++) {
    const input = (i - (size - 1) / 2) / ((size - 1) / 2),
      magnitude = Math.abs(input);
    const output = magnitude <= knee ? magnitude : knee + span * Math.tanh((magnitude - knee) / span);
    curve[i] = input < 0 ? -output : output;
  }
  clipCurve = curve;
  return curve;
}

// The reverb impulse: two channels of decaying noise that grows darker as it fades. Same numbers every time.
const impulses = new Map(); // sample rate -> [Float32Array, Float32Array]
/**
 * The reverb impulse for a sample rate, made once and kept.
 * @param {number} rate the sample rate
 * @returns {Float32Array[]} the two channels
 */
function impulseData(rate) {
  let data = impulses.get(rate);
  if (data) return data;
  const len = Math.floor(rate * MASTER.reverbSeconds),
    preDelay = Math.floor(rate * MASTER.reverbPreDelay);
  data = [new Float32Array(len), new Float32Array(len)];
  for (let channel = 0; channel < 2; channel++) {
    const rng = makeRng(0x5eed0 + channel * 977),
      out = data[channel];
    let filtered = 0;
    for (let i = preDelay; i < len; i++) {
      const progress = (i - preDelay) / (len - preDelay);
      const decay = Math.pow(1 - progress, 2.2) * Math.exp(-3.2 * progress);
      const smooth = 0.18 + 0.6 * progress; // more smoothing later: the tail loses its top end
      filtered += (rng.next() * 2 - 1 - filtered) * (1 - smooth);
      out[i] = filtered * decay;
    }
  }
  impulses.set(rate, data);
  return data;
}

/**
 * Makes a node two-channel, whatever it is given.
 * @template {AudioNode} N
 * @param {N} node the node
 * @returns {N} the same node
 */
function stereo(node) {
  node.channelCount = 2;
  node.channelCountMode = 'explicit';
  return node;
}

/**
 * A level 0..1 that moves in straight lines on a context's clock: the ducks of the music, the ambience and the effects
 * use it.
 * @typedef {object} Ramp
 * @property {(time: number) => number} at the level at a time
 * @property {(amount: number, duration: number, time: number) => void} move moves the level to amount (0..1, clamped;
 *   anything else than a number is 1) over duration seconds from time, going on from where it stands then
 * @property {number} to the level it is moving to, or stands at
 */
/**
 * Makes a ramp that drives some gains, all alike. They start at 1.
 * @param {AudioParam[]} params the gains
 * @returns {Ramp} the ramp
 */
export function makeRamp(params) {
  const state = { from: 1, to: 1, t0: 0, duration: 0 };
  /**
   * The level at a time.
   * @param {number} time the context time
   * @returns {number} the level, 0..1
   */
  function at(time) {
    if (!(state.duration > 0) || time >= state.t0 + state.duration) return state.to;
    if (time <= state.t0) return state.from;
    return state.from + ((state.to - state.from) * (time - state.t0)) / state.duration;
  }
  return {
    at,
    get to() {
      return state.to;
    },
    move(amount, duration, time) {
      const current = at(time),
        to = clampedNumber(amount, 1, 0, 1),
        span = duration > 0 ? duration : 0;
      state.from = current;
      state.to = to;
      state.t0 = time;
      state.duration = span;
      for (const param of params) {
        param.cancelScheduledValues(time);
        param.setValueAtTime(current, time);
        if (span > 0) param.linearRampToValueAtTime(to, time + span);
        else param.setValueAtTime(to, time);
      }
    },
  };
}

/**
 * Builds the whole chain on any context (the live one, or an offline one for measuring).
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode|null} dest the node the chain ends in, or null to leave the end unconnected (the caller taps
 *   graph.out)
 * @returns {{ context: BaseAudioContext, bus: { master: GainNode, sfx: GainNode, music: GainNode, ambience: GainNode },
 *   send: { sfx: GainNode, music: GainNode }, effects: Ramp, compressor: DynamicsCompressorNode,
 *   clip: WaveShaperNode, out: WaveShaperNode }} the graph; effects is the effects' duck (Sfx.duck), after the sfx
 *   bus and the sfx send alike
 */
export function buildGraph(audioCtx, dest) {
  const master = stereo(audioCtx.createGain());
  const sfx = audioCtx.createGain(),
    music = audioCtx.createGain(),
    ambienceBus = audioCtx.createGain(),
    effectsDry = audioCtx.createGain(),
    effectsWet = audioCtx.createGain();
  sfx.connect(effectsDry);
  effectsDry.connect(master);
  music.connect(master);
  ambienceBus.connect(master);
  const compressor = audioCtx.createDynamicsCompressor();
  compressor.threshold.value = MASTER.threshold;
  compressor.knee.value = MASTER.knee;
  compressor.ratio.value = MASTER.ratio;
  compressor.attack.value = MASTER.attack;
  compressor.release.value = MASTER.release;
  const clip = audioCtx.createWaveShaper();
  clip.curve = makeClipCurve();
  master.connect(compressor);
  compressor.connect(clip);
  if (dest) clip.connect(dest);
  const convolver = audioCtx.createConvolver();
  const data = impulseData(audioCtx.sampleRate);
  const buf = audioCtx.createBuffer(2, data[0].length, audioCtx.sampleRate);
  buf.getChannelData(0).set(data[0]);
  buf.getChannelData(1).set(data[1]);
  convolver.buffer = buf;
  const wet = audioCtx.createGain();
  wet.gain.value = MASTER.wet;
  const sendSfx = audioCtx.createGain(),
    sendMusic = audioCtx.createGain();
  sendSfx.connect(effectsWet);
  effectsWet.connect(convolver);
  sendMusic.connect(convolver);
  convolver.connect(wet);
  wet.connect(master);
  return {
    context: audioCtx,
    bus: { master, sfx, music, ambience: ambienceBus },
    send: { sfx: sendSfx, music: sendMusic },
    effects: makeRamp([effectsDry.gain, effectsWet.gain]),
    compressor,
    clip,
    out: clip,
  };
}

/**
 * Sets the bus volumes and the reverb sends. The ambience bus follows the sfx level times MASTER.ambience.
 * @param {{ bus: { master: GainNode, sfx: GainNode, music: GainNode, ambience: GainNode },
 *   send: { sfx: GainNode, music: GainNode } }} graph a graph from buildGraph
 * @param {number} master the master level
 * @param {number} sfx the sound-effect level
 * @param {number} music the music level
 * @param {number} time the context time they apply at
 * @param {boolean} smooth false sets them at time exactly (offline); true eases to them (live)
 * @returns {void}
 */
export function setLevels(graph, master, sfx, music, time, smooth) {
  /**
   * Sets a level now, or eases it there.
   * @param {AudioParam} param the level
   * @param {number} value the new value
   */
  const put = function (param, value) {
    if (smooth) {
      param.cancelScheduledValues(time);
      param.setTargetAtTime(value, time, 0.02);
    } else param.setValueAtTime(value, time);
  };
  put(graph.bus.master.gain, master);
  put(graph.bus.sfx.gain, sfx);
  put(graph.send.sfx.gain, sfx);
  put(graph.bus.music.gain, music);
  put(graph.send.music.gain, music);
  put(graph.bus.ambience.gain, sfx * MASTER.ambience);
}

/** The players' hooks, in the order they registered (each at its import). */
/** @type {((kind: string, key?: string, value?: string | number | boolean) => void)[]} */
const hooks = [];
/**
 * Registers a player's hook. fn(kind, key, value) is called with kind 'init', 'unlock', 'tick', 'volume', 'option'
 * (with the option's key and value), 'suspend', 'resume' or 'reset'. A hook that throws is logged; the others still
 * run.
 * @param {(kind: string, key?: string, value?: string|number|boolean) => void} fn the hook; anything else is ignored
 * @returns {void}
 */
export function hook(fn) {
  if (typeof fn === 'function') hooks.push(fn);
}
/** @typedef {ReturnType<typeof buildGraph>} Graph */
/** @type {Graph | null} */
let graph = null;
let initialized = false,
  armed = false,
  unlockAt = 0;
const listener = { on: false, x: 0, y: 0 };

/**
 * Calls every hook with a kind; one that throws is logged and the others still run.
 * @param {string} kind the kind: 'init', 'unlock', 'tick', 'volume', 'option', 'suspend', 'resume' or 'reset'
 * @param {string} [first] for 'option': the key
 * @param {string | number | boolean} [second] for 'option': the value
 */
function fire(kind, first, second) {
  for (let i = 0; i < hooks.length; i++) {
    try {
      hooks[i](kind, first, second);
    } catch (error) {
      Log.error('an audio hook threw on "' + kind + '": ' + messageOf(error), error);
    }
  }
}
function applyLevels() {
  if (graph) {
    const master = Options.get('muted') ? 0 : Options.get('master');
    setLevels(graph, master, Options.get('sfx'), Options.get('music'), graph.context.currentTime, true);
  }
  fire('volume');
}
function quiet() {}
function resume() {
  const audioCtx = AudioSystem.audioContext;
  if (!audioCtx || AudioSystem.hidden || audioCtx.state === 'running' || !audioCtx.resume) return;
  // A refusal (no user gesture yet, or a closed context) rejects the Promise: the unlock on the next raw input
  // tries again, so there is nothing to do. An older browser may return no Promise at all.
  const promise = audioCtx.resume();
  if (promise && promise.catch) promise.catch(quiet);
}
/**
 * Suspends the context while the page is hidden, and resumes it when it is shown.
 * @param {boolean} on true: hidden
 */
function setHidden(on) {
  if (AudioSystem.hidden === on) return;
  AudioSystem.hidden = on;
  const audioCtx = AudioSystem.audioContext;
  if (on) {
    if (audioCtx && audioCtx.suspend) {
      try {
        const promise = audioCtx.suspend();
        if (promise && promise.catch) promise.catch(quiet);
      } catch {
        // A context that cannot suspend (a closed one) has nothing left to stop; the hooks below run either way.
      }
    }
    fire('suspend');
  } else {
    resume();
    fire('resume');
  }
}

/**
 * Whether an id names a registered sample of the debug build: it starts with 'zz_' and the registry holds it under
 * the type. Samples are in no shipped id list (TRACK_IDS, AMBIENCE_IDS), so the players ask this beside the list.
 * @param {'track' | 'ambience'} type the registry type
 * @param {unknown} id the id
 * @returns {boolean} true for a registered sample
 */
export function isSample(type, id) {
  // The prefix is tested by char code: the release build refuses a bundle that holds the fixture prefix as text.
  return (
    typeof id === 'string' &&
    id.charCodeAt(0) === 122 &&
    id.charCodeAt(1) === 122 &&
    id.charCodeAt(2) === 95 &&
    Registry.has(type, id)
  );
}

/** The audio system: the context, the buses, the listener and the unlock on the first input gesture. */
export const AudioSystem = {
  /** @type {AudioContext | null} the context, or null before the first input gesture */
  audioContext: null,
  /** @type {Graph['bus'] | null} the master, sfx, music and ambience gains, or null before unlock */
  bus: null,
  /** @type {Graph['send'] | null} the sfx and music reverb send inputs */
  send: null,
  /** @type {Graph | null} the whole chain (buildGraph): the effects' duck, and the debug tools */
  graph: null,
  unlocked: false, // true once a raw input event has run unlock(), with or without Web Audio
  hidden: false, // true while the page is hidden: the context is suspended
  listener, // where positional sounds are heard from (the camera center)

  /**
   * Boot: call once after Platform.input.attach. Arms the unlock for the first raw input event, follows
   * Options, suspends while the page is hidden, and lets the players wire themselves (hook 'init'). Later calls
   * do nothing.
   * @returns {void}
   */
  init() {
    if (initialized) return;
    initialized = true;
    armed = true;
    Platform.gesture(AudioSystem.unlock);
    Events.on('options:change', function (payload) {
      if (
        payload.key === 'master' ||
        payload.key === 'sfx' ||
        payload.key === 'music' ||
        payload.key === 'voice' ||
        payload.key === 'muted'
      ) {
        applyLevels();
      }
      fire('option', payload.key, payload.value);
    });
    Platform.window.onHidden(function () {
      setHidden(true);
    });
    Platform.window.onVisible(function () {
      setHidden(false);
    });
    fire('init');
  },
  /**
   * Runs inside a raw input event. The first call makes the context; later calls wake it if a browser put it to
   * sleep. Without Web Audio the game goes on silent and the warning is logged.
   * @returns {void}
   */
  unlock() {
    armed = false;
    if (!AudioSystem.unlocked) {
      AudioSystem.unlocked = true;
      unlockAt = Platform.now();
      /** @type {typeof AudioContext | null} */
      let ContextClass = null;
      if (typeof window !== 'undefined') ContextClass = window.AudioContext || window.webkitAudioContext || null;
      if (ContextClass) {
        try {
          const audioCtx = new ContextClass();
          const built = buildGraph(audioCtx, audioCtx.destination);
          graph = built;
          AudioSystem.audioContext = audioCtx;
          AudioSystem.bus = built.bus;
          AudioSystem.send = built.send;
          AudioSystem.graph = built;
          const master = Options.get('muted') ? 0 : Options.get('master');
          setLevels(built, master, Options.get('sfx'), Options.get('music'), audioCtx.currentTime, false);
          // One silent sample, started inside the gesture: some browsers only then let the context run.
          const source = audioCtx.createBufferSource();
          source.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
          source.connect(audioCtx.destination);
          source.start(0);
        } catch (error) {
          AudioSystem.audioContext = null;
          AudioSystem.bus = null;
          AudioSystem.send = null;
          AudioSystem.graph = null;
          graph = null;
          Log.warn('no Web Audio, the game runs without synthesized sound: ' + messageOf(error));
        }
      }
      resume();
      fire('unlock');
    } else resume();
  },
  /**
   * Called by Music.update() every step. Asks for a new gesture when the context is not running, then lets the
   * players tidy up (hook 'tick').
   * @returns {void}
   */
  update() {
    if (initialized && !armed && !AudioSystem.hidden) {
      const audioCtx = AudioSystem.audioContext;
      if (!AudioSystem.unlocked || (audioCtx && audioCtx.state !== 'running')) {
        armed = true;
        Platform.gesture(AudioSystem.unlock);
      }
    }
    fire('tick');
  },
  /**
   * The context's clock.
   * @returns {number} the context time in seconds, or 0 before there is a context
   * @testSeam
   */
  now() {
    const audioCtx = AudioSystem.audioContext;
    return audioCtx ? audioCtx.currentTime : 0;
  },
  /**
   * Whether a sound scheduled now will be heard now: not while hidden, not while the browser holds the context
   * back. For half a second after the unlock the context counts as running, while the browser starts it.
   * @returns {boolean} true when it will be heard
   */
  ready() {
    const audioCtx = AudioSystem.audioContext;
    if (!audioCtx || AudioSystem.hidden) return false;
    return audioCtx.state === 'running' || Platform.now() - unlockAt < 0.5;
  },
  /**
   * Mutes or unmutes everything (the 'muted' option) and applies the levels at once.
   * @param {boolean} on true to mute
   * @returns {void}
   */
  mute(on) {
    Options.set('muted', !!on);
    applyLevels();
  },
  /**
   * Sets where positional sounds are heard from. Called once per step, after Camera.update.
   * @param {number} x the camera center in world px
   * @param {number} y the camera center in world px
   * @returns {void}
   */
  setListener(x, y) {
    listener.on = true;
    listener.x = x;
    listener.y = y;
  },
  // Players register here. fn(kind, a, b); kind: 'init' 'unlock' 'tick' 'volume' 'option' 'suspend' 'resume'.
  /** @testSeam */
  hook,
  /**
   * An offline context of the same kind, for measuring what the chain puts out (debug tools and tests).
   * @param {number} seconds the length to render
   * @param {number} [channels] the channel count; 2 by default
   * @param {number} [rate] the sample rate; 48000 by default
   * @returns {OfflineAudioContext|null} the context, or null without Web Audio
   */
  offline(seconds, channels, rate) {
    /** @type {typeof OfflineAudioContext | null} */
    let OfflineClass = null;
    if (typeof window !== 'undefined') {
      OfflineClass = window.OfflineAudioContext || window.webkitOfflineAudioContext || null;
    }
    if (!OfflineClass) return null;
    const sampleRate = rate || 48000;
    return new OfflineClass(channels || 2, Math.max(1, Math.ceil(seconds * sampleRate)), sampleRate);
  },
  /**
   * Unit tests only: forget the context and every flag. The hooks stay (the players registered them at import).
   * Does nothing outside a DEBUG build.
   * @returns {void}
   * @testSeam
   */
  _testReset() {
    if (DEBUG) {
      AudioSystem.audioContext = null;
      AudioSystem.bus = null;
      AudioSystem.send = null;
      AudioSystem.graph = null;
      graph = null;
      AudioSystem.unlocked = false;
      AudioSystem.hidden = false;
      initialized = false;
      armed = false;
      unlockAt = 0;
      listener.on = false;
      listener.x = 0;
      listener.y = 0;
      fire('reset');
    }
  },
};
