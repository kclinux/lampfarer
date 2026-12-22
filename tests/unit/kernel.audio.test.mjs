// The audio engine (ARCHITECTURE 3.10). Run by `npm test` with tools/lib/test-globals.mjs preloaded.
// Node has no Web Audio, so these tests drive the real modules against a small fake context that
// records every node, connection and automation call. What the chain actually puts out is measured
// in the browser by tests/e2e/kernel.audio.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import typescript from 'typescript';
import { ROOT } from '../../tools/lib/util.mjs';
import { TRACK_IDS, AMBIENCE_IDS } from '../../src/core/const.js';
import {
  Registry,
  defineSfx,
  defineInstrument,
  defineTrack,
  defineAmbience,
  defineVoiceIds,
} from '../../src/core/registry.js';
import { Events } from '../../src/core/events.js';
import { Log } from '../../src/core/errors.js';
import { Rng } from '../../src/core/rng.js';
import { Options } from '../../src/core/options.js';
import { Platform } from '../../src/core/platform/platform.js';
import { AudioSystem, buildGraph, MASTER, hook } from '../../src/audio/engine.js';
import { install } from '../../src/audio/audio.js';
import { Cue } from '../../src/core/cue.js';
import { Input } from '../../src/core/input.js';
import { Camera } from '../../src/gfx/camera.js';
import { Synth } from '../../src/audio/synth.js';
import { Sfx, SFX, sfxPitch } from '../../src/audio/sfx.js';
import { Music, MUSIC, musicPath, fadeGain, checkTrack, compileTrack, makeSynthMusic } from '../../src/audio/music.js';
import { Ambience, makeAmbiencePlayer } from '../../src/audio/ambience.js';
import { Voice, VOICE, voicePath, narrationDucks } from '../../src/audio/voice.js';
import { sfxIds } from './kernel.audio-ids.mjs';

/** @typedef {import('../../src/audio/sfx.js').SfxDefinition} SfxDefinition */
/** @typedef {import('../../src/audio/music.js').TrackDefinition} TrackDefinition */
/** @typedef {import('../../src/audio/ambience.js').AmbienceHandle} AmbienceHandle */
/** @typedef {import('../../src/audio/ambience.js').AmbienceDefinition} AmbienceDefinition */

Log.quiet = true;

// ---- A fake context.
/** One automation call a parameter recorded: its kind (set, lin, exp, tgt), value, time and time constant. */
/** @typedef {[string, number, number, number?]} ParamEvent */
class Param {
  /** @param {number} value the value before any automation */
  constructor(value) {
    this.value = value;
    /** @type {ParamEvent[]} */
    this.events = [];
  }
  /**
   * @param {number} value the value
   * @param {number} time when
   * @returns {this} the parameter
   */
  setValueAtTime(value, time) {
    this.events.push(['set', value, time]);
    return this;
  }
  /**
   * @param {number} value the value
   * @param {number} time when it is reached
   * @returns {this} the parameter
   */
  linearRampToValueAtTime(value, time) {
    this.events.push(['lin', value, time]);
    return this;
  }
  /**
   * @param {number} value the value
   * @param {number} time when it is reached
   * @returns {this} the parameter
   */
  exponentialRampToValueAtTime(value, time) {
    this.events.push(['exp', value, time]);
    return this;
  }
  /**
   * @param {number} value the target
   * @param {number} time when the approach starts
   * @param {number} timeConstant the approach's time constant
   * @returns {this} the parameter
   */
  setTargetAtTime(value, time, timeConstant) {
    this.events.push(['tgt', value, time, timeConstant]);
    return this;
  }
  /**
   * @param {number} time the calls from this time on are dropped
   * @returns {this} the parameter
   */
  cancelScheduledValues(time) {
    this.events = this.events.filter((event) => event[2] < time);
    return this;
  }
  /**
   * The value at `time`. A target is taken as reached.
   * @param {number} time the time
   * @returns {number} the value
   */
  at(time) {
    let value = this.value,
      valueTime = 0;
    for (const [kind, eventValue, eventTime] of this.events) {
      if (eventTime <= time) {
        value = eventValue;
        valueTime = eventTime;
        continue;
      }
      if (kind === 'lin') return value + ((eventValue - value) * (time - valueTime)) / (eventTime - valueTime);
      if (kind === 'exp') return value * Math.pow(eventValue / value, (time - valueTime) / (eventTime - valueTime));
      return value;
    }
    return value;
  }
  get max() {
    let peak = -Infinity;
    for (const event of this.events) if (event[1] > peak) peak = event[1];
    return peak;
  }
  get last() {
    return this.events.length ? this.events[this.events.length - 1] : null;
  }
}
/**
 * A node the fake context made, as the tests read it back: an audio node with what the fake recorded (its kind, what
 * it feeds) and the members of every kind. A test reads only the members of the kind it asked for (`nodesOf('gain')`).
 * @typedef {AudioNode & Node & { gain: AudioParam & Param, frequency: AudioParam & Param, pan: AudioParam & Param,
 *   buffer: AudioBuffer, type: string, t0: number, t1: number, off: number }} FakeNode
 */
class Node {
  /**
   * @param {FakeContext} audioContext the context that makes it
   * @param {string} kind what it is (gain, osc, src, biquad, comp, shaper, conv, pan, destination)
   */
  constructor(audioContext, kind) {
    this.context = audioContext;
    this.kind = kind;
    /** @type {FakeNode[]} */
    this.outs = [];
    this.live = true;
    audioContext.nodes.push(this);
  }
  /**
   * @param {FakeNode} destination the node it feeds
   * @returns {FakeNode} destination
   */
  connect(destination) {
    this.outs.push(destination);
    return destination;
  }
  disconnect() {
    this.outs.length = 0;
    this.live = false;
  }
  /**
   * @param {unknown} destination a node or a parameter, of the fake context or the engine's (both are the fake's)
   * @returns {boolean} whether this node feeds it
   */
  to(destination) {
    return /** @type {unknown[]} */ (this.outs).indexOf(destination) >= 0;
  }
}
class FakeContext {
  constructor() {
    /** @type {Node[]} */
    this.nodes = [];
    this.currentTime = 0;
    this.sampleRate = 48000;
    this.state = 'suspended';
    this.resumes = 0;
    this.destination = new Node(this, 'destination');
    FakeContext.made.push(this);
  }
  resume() {
    this.resumes++;
    this.state = 'running';
    return Promise.resolve();
  }
  suspend() {
    this.state = 'suspended';
    return Promise.resolve();
  }
  createGain() {
    return Object.assign(new Node(this, 'gain'), { gain: new Param(1) });
  }
  createOscillator() {
    /** @type {Node & { frequency: Param, type: string, t0?: number, t1?: number }} */
    const node = Object.assign(new Node(this, 'osc'), { frequency: new Param(440), type: 'sine' });
    return Object.assign(node, {
      start: (/** @type {number} */ time) => {
        node.t0 = time;
      },
      stop: (/** @type {number} */ time) => {
        node.t1 = time;
      },
    });
  }
  createBufferSource() {
    /** @type {Node & { buffer: AudioBuffer | null, loop: boolean, t0?: number, t1?: number, off?: number }} */
    const node = Object.assign(new Node(this, 'src'), { buffer: null, loop: false });
    return Object.assign(node, {
      start: (/** @type {number} */ time, /** @type {number} */ off) => {
        node.t0 = time;
        node.off = off;
      },
      stop: (/** @type {number} */ time) => {
        node.t1 = time;
      },
    });
  }
  createBiquadFilter() {
    return Object.assign(new Node(this, 'biquad'), { frequency: new Param(350), Q: new Param(1), type: 'lowpass' });
  }
  createDynamicsCompressor() {
    return Object.assign(new Node(this, 'comp'), {
      threshold: new Param(0),
      knee: new Param(0),
      ratio: new Param(0),
      attack: new Param(0),
      release: new Param(0),
    });
  }
  createWaveShaper() {
    return Object.assign(new Node(this, 'shaper'), { curve: null });
  }
  createConvolver() {
    return Object.assign(new Node(this, 'conv'), { buffer: null });
  }
  createStereoPanner() {
    return Object.assign(new Node(this, 'pan'), { pan: new Param(0) });
  }
  /**
   * @param {number} channelCount the channels
   * @param {number} len the length in samples
   * @param {number} rate the sample rate
   * @returns {{ numberOfChannels: number, length: number, sampleRate: number,
   *   getChannelData: (channel: number) => Float32Array }} the buffer
   */
  createBuffer(channelCount, len, rate) {
    /** @type {Float32Array[]} */
    const channels = [];
    for (let i = 0; i < channelCount; i++) channels.push(new Float32Array(len));
    return {
      numberOfChannels: channelCount,
      length: len,
      sampleRate: rate,
      getChannelData: (channel) => channels[channel],
    };
  }
  /**
   * @param {string} kind a node kind
   * @returns {FakeNode[]} the nodes of that kind it made
   */
  nodesOf(kind) {
    // The fake nodes stand in for audio nodes; the type says so (see FakeNode).
    return /** @type {FakeNode[]} */ (/** @type {unknown} */ (this.nodes.filter((node) => node.kind === kind)));
  }
}
/** @type {FakeContext[]} every fake context made since the last fresh() */
FakeContext.made = [];

// ---- A fake audio element.
class FakeAudio {
  constructor() {
    this.volume = 1;
    this.paused = true;
    this.ended = false;
    this.currentTime = 0;
    this.duration = NaN;
    this.src = '';
    /** @type {{ code: number } | null} */
    this.error = null;
    /** @type {Record<string, (() => void)[]>} */
    this.on = {};
    this.plays = 0;
    this.loads = 0;
    this.result = 'ok';
    /** @type {string[]} */
    this.sources = [];
    FakeAudio.all.push(this);
    return new Proxy(this, {
      set(target, key, value) {
        if (key === 'src') target.sources.push(value);
        /** @type {Record<string | symbol, unknown>} */ (target)[key] = value;
        return true;
      },
    });
  }
  /**
   * @param {string} type the event
   * @param {() => void} listener the listener
   */
  addEventListener(type, listener) {
    (this.on[type] = this.on[type] || []).push(listener);
  }
  /** @param {string} type the event to fire */
  emit(type) {
    for (const listener of this.on[type] || []) listener();
  }
  load() {
    this.loads++;
  }
  play() {
    this.plays++;
    if (this.result === 'ok') {
      this.paused = false;
      this.ended = false;
      return Promise.resolve();
    }
    const error = new Error('refused');
    error.name = this.result;
    return Promise.reject(error);
  }
  pause() {
    this.paused = true;
  }
  /** @param {string} name the attribute */
  removeAttribute(name) {
    if (name === 'src') this.src = '';
  }
}
/** @type {FakeAudio[]} every fake audio element made since the last fresh() */
FakeAudio.all = [];

/**
 * A fake context where the engine wants a real one. The fake has only the members the engine calls; the tests also
 * read what it recorded (`nodesOf`, `nodes`) and move its clock (`currentTime`).
 * @typedef {BaseAudioContext & FakeContext} TestContext
 */
/**
 * A new fake context, typed as the context it stands in for.
 * @returns {TestContext} the context
 */
function newContext() {
  return /** @type {TestContext} */ (/** @type {unknown} */ (new FakeContext()));
}
/**
 * The context the engine made: the fake one, or a failed test when there is none.
 * @param {BaseAudioContext | null} ctx the context, such as AudioSystem.audioContext
 * @returns {TestContext} the same context
 */
function fake(ctx) {
  assert.ok(ctx instanceof FakeContext, 'the engine made a fake context');
  return ctx;
}
/**
 * A node the fake context made, with the connections it recorded: a failed test for anything else.
 * @param {AudioNode | null} node the node
 * @returns {AudioNode & Node} the same node
 */
function wired(node) {
  assert.ok(node instanceof Node, 'a node of the fake context');
  return node;
}
/**
 * A parameter (a gain, a frequency, a pan) the fake context made, with the automation it recorded.
 * @param {AudioParam} param the parameter
 * @returns {AudioParam & Param} the same parameter
 */
function record(param) {
  assert.ok(param instanceof Param, 'a parameter of the fake context');
  return param;
}
/**
 * The engine's buses: a failed test when it has made none.
 * @returns {NonNullable<typeof AudioSystem.bus>} the buses
 */
function buses() {
  assert.ok(AudioSystem.bus, 'the engine has its buses');
  return AudioSystem.bus;
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

// ---- The platform seams these tests steer.
let clock = 100;
/** @type {(() => void)[]} */
const gestures = [];
/** @type {{ hide: (() => void) | null, show: (() => void) | null }} what the page-hide seam was given */
const hidden = { hide: null, show: null };
Platform.now = () => clock;
Platform.gesture = (fn) => {
  gestures.push(fn);
};
Platform.window.onHidden = (fn) => {
  hidden.hide = fn;
};
Platform.window.onVisible = (fn) => {
  hidden.show = fn;
};
/** Hides the page through the seam the engine registered. */
function pageHide() {
  assert.ok(hidden.hide, 'the engine listens for the page hidden');
  hidden.hide();
}
/** Shows the page again through the seam the engine registered. */
function pageShow() {
  assert.ok(hidden.show, 'the engine listens for the page shown');
  hidden.show();
}
function gesture() {
  const list = gestures.splice(0);
  for (const listener of list) listener();
  return list.length;
}

/**
 * Resets the engine, the registries and the fakes, and puts a window with the fake context in place.
 * @param {{ noAudio?: boolean }} [options] noAudio: a window with no AudioContext
 */
function fresh(options = {}) {
  AudioSystem._testReset();
  Events._testReset();
  Options.persist = null;
  Options.reset();
  Log.clear();
  for (const type of ['sfx', 'instrument', 'track', 'ambience', 'voice']) Registry._testReset(type);
  FakeContext.made.length = 0;
  FakeAudio.all.length = 0;
  gestures.length = 0;
  clock = 100;
  Rng.fx.state = 12345;
  // Stand-ins: a window with only an AudioContext (or none), and the fake audio element.
  globalThis.window = /** @type {Window & typeof globalThis} */ (
    /** @type {unknown} */ (options.noAudio ? {} : { AudioContext: FakeContext })
  );
  globalThis.Audio = /** @type {typeof Audio} */ (/** @type {unknown} */ (FakeAudio));
}
/**
 * A fresh engine, unlocked.
 * @param {{ noAudio?: boolean }} [options] as for fresh()
 * @returns {TestContext} the context it made
 */
function unlocked(options) {
  fresh(options);
  AudioSystem.unlock();
  return fake(AudioSystem.audioContext);
}
const errors = () => Log.errors.filter((error) => error.type === 'log.error').map((error) => error.msg);
/** @type {(duration?: number, extra?: Partial<SfxDefinition>) => SfxDefinition} */
const beep = (duration = 0.2, extra = {}) =>
  Object.assign(
    {
      /** @type {SfxDefinition['build']} */
      build(audioContext, out, time, playParams) {
        Synth.tone(audioContext, out, { frequency: 440 * playParams.pitch, startTime: time, duration });
        return duration;
      },
    },
    extra,
  );
const lastVoice = (/** @type {TestContext} */ audioContext) => {
  const gains = audioContext
    .nodesOf('gain')
    .filter((node) => node.to(buses().sfx) || node.outs.some((out) => out.kind === 'pan'));
  return gains[gains.length - 1];
};

// =============================================================== engine
test('engine: install() arms the unlock and binds the audio cues: sfx, music, ambience, audio.update (mute key, listener)', () => {
  fresh();
  for (const name of /** @type {const} */ (['sfx', 'music', 'ambience', 'audio.update'])) Cue.bind(name, null);
  assert.equal(AudioSystem.hook, hook, 'the players register through the hoisted function');
  install();
  assert.equal(gestures.length, 1, 'the unlock waits for the first raw input event');
  for (const name of /** @type {const} */ (['sfx', 'music', 'ambience', 'audio.update'])) {
    assert.ok(Cue.bound(name), name);
  }
  gesture();
  const audioContext = fake(AudioSystem.audioContext);
  defineSfx('zz_a', beep(0.2));
  defineInstrument('lead', () => {});
  defineTrack('title', {
    bpm: 120,
    bars: 1,
    stepsPerBar: 16,
    voices: [{ instrument: 'lead', volume: 1, notes: [[0, 0, 60, 4, 1]] }],
  });
  defineAmbience('forest', {
    build() {
      return { stop() {} };
    },
  });
  Options.set('musicSource', 'synth');
  // The listener is the camera center, set once per step.
  Camera.x = 1000;
  Camera.y = 500;
  Input.setContext('game');
  Cue.run('audio.update');
  assert.deepEqual([AudioSystem.listener.on, AudioSystem.listener.x, AudioSystem.listener.y], [true, 1000, 500]);
  Cue.sfx('zz_a');
  assert.equal(Sfx.count, 1);
  assert.ok(audioContext);
  assert.equal(audioContext.nodesOf('pan').length, 0, 'no position: centered');
  audioContext.currentTime += 0.1;
  Cue.sfx('zz_a', 1300, 500);
  assert.equal(Sfx.count, 2);
  assert.ok(audioContext.nodesOf('pan')[0].pan.value > 0, 'to the right of the camera');
  Cue.run('music', 'title');
  assert.equal(Music.current, 'title');
  Cue.run('music', undefined);
  assert.equal(Music.current, null, 'a room without music stops it');
  Cue.run('ambience', 'forest');
  assert.equal(Ambience.current, 'forest');
  Cue.run('ambience', undefined);
  assert.equal(Ambience.current, 'none');
  // M toggles `muted`, except while a text field has the keys.
  const was = Input.pressed;
  let key = true;
  try {
    Input.pressed = (action) => action === 'mute' && key;
    Cue.run('audio.update');
    assert.equal(Options.get('muted'), true);
    assert.ok(AudioSystem.bus);
    assert.equal(record(AudioSystem.bus.master.gain).at(audioContext.currentTime + 1), 0);
    Cue.run('audio.update');
    assert.equal(Options.get('muted'), false);
    Input.setContext('text');
    Cue.run('audio.update');
    assert.equal(Options.get('muted'), false, 'typing an m does not mute');
    key = false;
    Input.setContext('game');
    Cue.run('audio.update');
    assert.equal(Options.get('muted'), false);
  } finally {
    Input.pressed = was;
    Input.setContext('menu');
    Camera.x = 640;
    Camera.y = 360;
  }
  assert.deepEqual(errors(), []);
});

test('engine: the chain is sfx, music, ambience -> master -> compressor -> soft clip -> destination, with a reverb return', () => {
  const audioContext = newContext();
  const graph = buildGraph(audioContext, audioContext.destination);
  for (const bus of /** @type {const} */ (['music', 'ambience'])) {
    assert.ok(wired(graph.bus[bus]).to(graph.bus.master), bus + ' feeds master');
  }
  // the effects go through their duck, one gain on the dry path and one on the send, both at 1 until it moves
  const effectsDry = wired(graph.bus.sfx).outs,
    effectsWet = wired(graph.send.sfx).outs;
  assert.equal(effectsDry.length, 1, 'sfx feeds its duck alone');
  assert.equal(effectsWet.length, 1, 'the sfx send feeds its duck alone');
  assert.ok(effectsDry[0].to(graph.bus.master), 'the duck feeds master');
  assert.equal(effectsDry[0].gain.at(0), 1);
  assert.equal(effectsWet[0].gain.at(0), 1);
  graph.effects.move(0.15, 0.3, 2);
  assert.deepEqual([effectsDry[0].gain.at(2.15), effectsWet[0].gain.at(2.3)], [0.575, 0.15], 'both move alike');
  assert.ok(
    wired(graph.bus.master).to(graph.compressor) &&
      wired(graph.compressor).to(graph.clip) &&
      wired(graph.clip).to(audioContext.destination),
  );
  assert.equal(graph.out, graph.clip);
  assert.equal(wired(graph.bus.master).outs.length, 1, 'nothing reaches the destination around the compressor');
  const convolver = audioContext.nodesOf('conv')[0];
  assert.ok(effectsWet[0].to(convolver) && wired(graph.send.music).to(convolver));
  assert.ok(convolver.outs[0].to(graph.bus.master), 'the reverb returns into master, before the compressor');
  assert.equal(convolver.outs[0].gain.value, MASTER.wet);
  assert.equal(graph.compressor.threshold.value, MASTER.threshold);
  assert.equal(graph.compressor.ratio.value, MASTER.ratio);
  assert.equal(graph.compressor.attack.value, MASTER.attack);
  assert.equal(graph.compressor.release.value, MASTER.release);
  const open = buildGraph(newContext(), null);
  assert.equal(wired(open.clip).outs.length, 0, 'dest = null leaves the end for the caller to tap');
});

test('engine: the soft clip leaves quiet signal alone and never passes clipMax', () => {
  const channel = buildGraph(newContext(), null).clip.curve;
  assert.ok(channel);
  assert.equal(channel.length % 2, 1);
  const middle = (channel.length - 1) / 2;
  assert.equal(channel[middle], 0);
  let max = 0;
  for (let i = 0; i < channel.length; i++) {
    const input = (i - middle) / middle;
    if (Math.abs(input) <= MASTER.clipKnee) assert.ok(Math.abs(channel[i] - input) < 1e-6, 'identity below the knee');
    if (i > 0) assert.ok(channel[i] >= channel[i - 1], 'never folds back');
    assert.ok(Math.abs(channel[i] + channel[channel.length - 1 - i]) < 1e-6, 'the same both ways');
    max = Math.max(max, Math.abs(channel[i]));
  }
  assert.ok(max < MASTER.clipMax && max > MASTER.clipKnee);
});

test('engine: the reverb impulse is generated, starts after a pre-delay, dies away, and is the same every time', () => {
  const first = buildGraph(newContext(), null),
    second = buildGraph(newContext(), null);
  const firstImpulse = fake(first.context).nodesOf('conv')[0].buffer,
    secondImpulse = fake(second.context).nodesOf('conv')[0].buffer;
  assert.equal(firstImpulse.numberOfChannels, 2);
  assert.equal(firstImpulse.length, Math.floor(48000 * MASTER.reverbSeconds));
  const left = firstImpulse.getChannelData(0),
    right = firstImpulse.getChannelData(1);
  assert.deepEqual(Array.from(left.slice(0, 2000)), Array.from(secondImpulse.getChannelData(0).slice(0, 2000)));
  for (let i = 0; i < Math.floor(48000 * MASTER.reverbPreDelay); i++) assert.equal(left[i], 0);
  /** @type {(x: Float32Array, from: number, count: number) => number} */
  const rms = (samples, from, count) => {
    let sum = 0;
    for (let i = from; i < from + count; i++) sum += samples[i] * samples[i];
    return Math.sqrt(sum / count);
  };
  assert.ok(rms(left, 1000, 4000) > 10 * rms(left, left.length - 8000, 4000));
  assert.ok(rms(left, left.length - 400, 400) < 1e-3, 'ends in silence');
  let same = 0;
  for (let i = 1000; i < 3000; i++) if (left[i] === right[i]) same++;
  assert.ok(same < 10, 'left and right differ');
});

test('engine: nothing exists before the first gesture; unlock makes the context and sets the buses from Options', () => {
  fresh();
  assert.equal(AudioSystem.audioContext, null);
  assert.equal(AudioSystem.bus, null);
  assert.equal(AudioSystem.now(), 0);
  assert.equal(AudioSystem.ready(), false);
  assert.equal(FakeContext.made.length, 0, 'no context at import or before input');
  Options.set('master', 0.5);
  Options.set('sfx', 0.4);
  Options.set('music', 0.3);
  AudioSystem.unlock();
  const audioContext = fake(AudioSystem.audioContext);
  assert.ok(audioContext instanceof FakeContext);
  assert.equal(FakeContext.made.length, 1);
  assert.equal(audioContext.state, 'running', 'resume() was called inside the gesture');
  const bus = buses();
  assert.equal(record(bus.master.gain).at(0), 0.5);
  assert.equal(record(bus.sfx.gain).at(0), 0.4);
  assert.equal(record(bus.music.gain).at(0), 0.3);
  assert.equal(record(bus.ambience.gain).at(0), 0.4 * MASTER.ambience);
  assert.ok(AudioSystem.send);
  assert.equal(record(AudioSystem.send.sfx.gain).at(0), 0.4, 'the reverb send follows its bus');
  assert.equal(record(AudioSystem.send.music.gain).at(0), 0.3);
  audioContext.currentTime = 2.5;
  assert.equal(AudioSystem.now(), 2.5);
  AudioSystem.unlock();
  assert.equal(FakeContext.made.length, 1, 'a second unlock does not make a second context');
});

test('engine: mute, option changes and a webkit-only browser', () => {
  fresh();
  AudioSystem.init();
  assert.equal(gesture(), 1, 'init arms the unlock for the next raw input event');
  const audioContext = fake(AudioSystem.audioContext);
  assert.ok(audioContext);
  audioContext.currentTime = 1;
  AudioSystem.mute(true);
  assert.equal(Options.get('muted'), true);
  assert.ok(AudioSystem.bus);
  assert.equal(record(AudioSystem.bus.master.gain).at(2), 0);
  AudioSystem.mute(false);
  assert.equal(record(AudioSystem.bus.master.gain).at(2), 0.8);
  Options.set('music', 0.25);
  assert.equal(record(AudioSystem.bus.music.gain).at(2), 0.25, 'options:change reaches the bus');
  Options.set('muted', true);
  assert.equal(record(AudioSystem.bus.master.gain).at(2), 0, 'the M key path (Options) mutes as well');
  // Old Safari: only the prefixed constructor.
  AudioSystem._testReset();
  globalThis.window = /** @type {Window & typeof globalThis} */ (
    /** @type {unknown} */ ({ webkitAudioContext: FakeContext })
  );
  AudioSystem.unlock();
  assert.ok(AudioSystem.audioContext instanceof FakeContext);
});

test('engine: no Web Audio at all is not an error; a sleeping context asks for a new gesture; hidden suspends', () => {
  fresh({ noAudio: true });
  AudioSystem.init();
  gesture();
  assert.equal(AudioSystem.unlocked, true);
  assert.equal(AudioSystem.audioContext, null);
  Sfx.play('nope');
  Music.update();
  Ambience.update();
  assert.deepEqual(errors(), []);

  fresh();
  AudioSystem.init();
  AudioSystem.update();
  assert.equal(gestures.length, 1, 'armed once, not once per step');
  gesture();
  const audioContext = fake(AudioSystem.audioContext);
  AudioSystem.update();
  assert.equal(gestures.length, 0, 'a running context needs no gesture');
  assert.ok(audioContext);
  audioContext.state = 'interrupted';
  AudioSystem.update();
  AudioSystem.update();
  assert.equal(gestures.length, 1);
  gesture();
  assert.equal(audioContext.state, 'running');
  pageHide();
  assert.equal(audioContext.state, 'suspended');
  assert.equal(AudioSystem.hidden, true);
  assert.equal(AudioSystem.ready(), false);
  AudioSystem.update();
  assert.equal(gestures.length, 0, 'no gesture is asked for while the page is hidden');
  pageShow();
  assert.equal(audioContext.state, 'running');
  assert.equal(AudioSystem.hidden, false);
});

// =============================================================== synth
test('synth: every helper ends at exactly zero, never exceeds its volume, and stops its sources', () => {
  /** @type {['tone' | 'noise' | 'frequencyModulation' | 'thump' | 'click', object, number, number][]} */
  const cases = [
    ['tone', { frequency: 440, endFrequency: 220, startTime: 1, duration: 0.3, volume: 0.7 }, 0.3, 0.7],
    ['tone', { frequency: 440, startTime: 1, duration: 0.01, volume: 1, attack: 0.5, release: 0.5 }, 0.01, 1],
    ['noise', { startTime: 1, duration: 0.2, volume: 0.5, frequency: 2000, endFrequency: 400 }, 0.2, 0.5],
    ['noise', { startTime: 1, duration: 0.2, filter: 'none' }, 0.2, 1],
    ['frequencyModulation', { frequency: 300, startTime: 1, duration: 0.5, volume: 0.6 }, 0.5, 0.6],
    ['thump', { startTime: 1, volume: 0.9 }, 0.18, 0.9],
    ['click', { startTime: 1, volume: 0.5 }, 0.014, 0.5 * 1.6],
  ];
  for (const [name, options, duration, volume] of cases) {
    const audioContext = newContext(),
      out = audioContext.createGain();
    // Each row's options are the ones its helper takes; the table cannot say so row by row.
    const helper = /** @type {(audioContext: BaseAudioContext, out: AudioNode, options: object) => unknown} */ (
      Synth[name]
    );
    assert.equal(helper(audioContext, out, options), undefined, name + ' returns nothing');
    const envelopes = audioContext.nodesOf('gain').filter((node) => node !== out && node.to(out));
    assert.equal(envelopes.length, 1, name + ' connects one envelope to out');
    const param = envelopes[0].gain;
    assert.equal(param.at(1), 0, name + ' starts at zero');
    assert.ok(Math.abs(param.max - volume) < 1e-9, name + ' peaks at its volume');
    assert.ok(param.last, name + ' automates its envelope');
    assert.equal(param.last[1], 0);
    assert.ok(Math.abs(param.last[2] - (1 + duration)) < 1e-9, name + ' is silent at t + duration');
    for (let i = 1; i < param.events.length; i++) {
      assert.ok(param.events[i][2] >= param.events[i - 1][2], name + ': automation times never go back');
    }
    for (const source of audioContext.nodesOf('osc').concat(audioContext.nodesOf('src'))) {
      assert.equal(source.t0, 1);
      assert.ok(source.t1 >= 1 + duration && source.t1 < 1 + duration + 0.05, name + ' stops its source');
    }
  }
  const audioContext = newContext(),
    out = audioContext.createGain();
  Synth.tone(audioContext, out, { frequency: 0, startTime: 0, duration: 1 });
  Synth.tone(audioContext, out, { frequency: 440, startTime: 0, duration: 0 });
  Synth.frequencyModulation(audioContext, out, { frequency: -1, startTime: 0, duration: 1 });
  assert.equal(audioContext.nodesOf('osc').length, 0, 'a tone with no pitch or no length makes nothing');
});

test('synth: pitch slide, fm index, the shared noise, hz and random', () => {
  const audioContext = newContext(),
    out = audioContext.createGain();
  Synth.tone(audioContext, out, { type: 'square', frequency: 800, endFrequency: 200, startTime: 2, duration: 0.5 });
  const osc = audioContext.nodesOf('osc')[0];
  assert.equal(osc.type, 'square');
  assert.equal(osc.frequency.at(2), 800);
  assert.equal(osc.frequency.at(2.5), 200);
  assert.ok(Math.abs(osc.frequency.at(2.25) - 400) < 1e-6, 'the slide is exponential (even in pitch)');
  const fmContext = newContext(),
    out2 = fmContext.createGain();
  Synth.frequencyModulation(fmContext, out2, {
    frequency: 200,
    ratio: 3,
    index: 2,
    index2: 0,
    startTime: 0,
    duration: 1,
  });
  const [carrier, modulator] = fmContext.nodesOf('osc');
  assert.equal(carrier.frequency.at(0), 200);
  assert.equal(modulator.frequency.at(0), 600);
  const depth = fmContext.nodesOf('gain').find((node) => node.to(carrier.frequency));
  assert.ok(depth, 'a gain drives the carrier frequency');
  assert.equal(depth.gain.at(0), 1200);
  assert.equal(depth.gain.at(1), 0);
  const buffer = Synth.noiseBuffer(audioContext);
  assert.equal(Synth.noiseBuffer(audioContext), buffer, 'one buffer per context');
  assert.equal(buffer.length, 96000);
  const samples = buffer.getChannelData(0);
  let lowest = 1,
    highest = -1,
    sum = 0;
  for (let i = 0; i < samples.length; i++) {
    if (samples[i] < lowest) lowest = samples[i];
    if (samples[i] > highest) highest = samples[i];
    sum += samples[i];
  }
  assert.ok(lowest < -0.99 && lowest >= -1 && highest > 0.99 && highest <= 1 && Math.abs(sum / samples.length) < 0.01);
  assert.deepEqual(
    Array.from(Synth.noiseBuffer(newContext()).getChannelData(0).slice(0, 50)),
    Array.from(samples.slice(0, 50)),
    'the same noise in every context',
  );
  Synth.noise(audioContext, out, { startTime: 0, duration: 0.1 });
  Synth.noise(audioContext, out, { startTime: 0, duration: 0.1 });
  const sources = audioContext.nodesOf('src');
  assert.equal(sources[0].buffer, buffer);
  assert.notEqual(sources[0].off, sources[1].off, 'each burst reads another slice');
  assert.equal(Synth.hertz(69), 440);
  assert.ok(Math.abs(Synth.hertz(60) - 261.6256) < 1e-3);
  assert.equal(Synth.hertz(81), 880);
  const fxState = Rng.fx.state,
    game = Rng.game.state;
  for (let i = 0; i < 100; i++) {
    const value = Synth.random();
    assert.ok(value >= 0 && value < 1);
  }
  assert.equal(Rng.fx.state, fxState);
  assert.equal(Rng.game.state, game);
});

// =============================================================== sfx
test('sfx: dropped before unlock, a missing id is recorded and never throws', () => {
  fresh();
  defineSfx('a', beep());
  Sfx.play('a');
  Sfx.play('a', { x: 1, y: 2, volume: 2 });
  assert.equal(Sfx.count, 0);
  assert.equal(FakeContext.made.length, 0);
  Sfx.play('nope');
  Sfx.play(/** @type {string} */ (/** @type {unknown} */ (undefined))); // no id, as an untyped caller could
  Sfx.play('nope');
  assert.deepEqual(Log.missingList.slice(), ['sfx:nope', 'sfx:undefined']);
  assert.deepEqual(errors(), []);
});

test('sfx: a play builds one voice into the sfx bus and the reverb send, and is cut after its length', () => {
  const audioContext = unlocked();
  defineSfx('a', beep(0.2, { volume: 0.5, reverb: 0.3 }));
  assert.ok(audioContext);
  audioContext.currentTime = 1;
  Sfx.play('a', { volume: 0.5, delay: 0.25 });
  assert.equal(Sfx.count, 1);
  assert.equal(Sfx.countOf('a'), 1);
  const voice = lastVoice(audioContext);
  assert.equal(voice.gain.value, 0.25, 'definition volume times play volume');
  assert.ok(AudioSystem.bus);
  assert.ok(voice.to(AudioSystem.bus.sfx));
  const send = voice.outs.find((node) => node !== buses().sfx);
  assert.ok(send, 'the voice feeds a send');
  assert.equal(send.gain.value, 0.3);
  assert.ok(AudioSystem.send);
  assert.ok(send.to(AudioSystem.send.sfx));
  assert.equal(audioContext.nodesOf('osc')[0].t0, 1.25, 'delay moves the start');
  audioContext.currentTime = 1.4;
  Music.update();
  assert.equal(Sfx.count, 1, 'still sounding');
  audioContext.currentTime = 1.25 + 0.2 + 0.11;
  Music.update();
  assert.equal(Sfx.count, 0);
  assert.equal(voice.live, false, 'the kernel disconnects the voice after its length');
  assert.equal(send.live, false);
  defineSfx('dry', beep(0.2, { reverb: 0 }));
  Sfx.play('dry');
  assert.deepEqual(lastVoice(audioContext).outs, [AudioSystem.bus.sfx], 'reverb 0 makes no send');
});

test('sfx: one Rng.fx number per play, heard or not; pitch varies inside pitchVariation; p.random repeats for the same draw', () => {
  fresh();
  /** @type {[number, number, number][]} */
  const seen = [];
  defineSfx('a', {
    pitchVariation: 0.1,
    cooldown: 0,
    maxVoices: 24,
    /** @type {SfxDefinition['build']} */
    build(audioContext, out, time, playParams) {
      seen.push([playParams.pitch, playParams.random(), playParams.random()]);
      return 0.1;
    },
  });
  const stateBefore = Rng.fx.state;
  Sfx.play('a');
  const one = Rng.fx.state;
  assert.notEqual(one, stateBefore, 'drawn before unlock too');
  Rng.fx.state = stateBefore;
  Rng.fx.next();
  assert.equal(Rng.fx.state, one, 'exactly one draw');
  Sfx.play('missing');
  assert.equal(Rng.fx.state, one, 'an unknown id draws nothing');
  AudioSystem.unlock();
  Rng.fx.state = 777;
  for (let i = 0; i < 200; i++) Sfx.play('a', { pitch: 2 });
  assert.equal(seen.length, 200);
  let lowest = 9,
    highest = 0;
  for (const [pitch, firstDraw, secondDraw] of seen) {
    lowest = Math.min(lowest, pitch);
    highest = Math.max(highest, pitch);
    assert.ok(firstDraw >= 0 && firstDraw < 1 && firstDraw !== secondDraw);
  }
  assert.ok(lowest >= 2 * 0.9 && highest <= 2 * 1.1 && highest - lowest > 0.3, 'spread ' + lowest + '..' + highest);
  const after = Rng.fx.state;
  Rng.fx.state = 777;
  for (let i = 0; i < 200; i++) Rng.fx.next();
  assert.equal(Rng.fx.state, after, 'p.random() does not draw from Rng.fx');
  seen.length = 0;
  Rng.fx.state = 42;
  Sfx.play('a');
  Rng.fx.state = 42;
  Sfx.play('a');
  assert.deepEqual(seen[0], seen[1], 'the same draw gives the same sound');
  assert.equal(sfxPitch(/** @type {SfxDefinition} */ ({ pitchVariation: 0.06 }), 1, 0.5), 1);
  assert.ok(Math.abs(sfxPitch(/** @type {SfxDefinition} */ ({}), 1, 0) - (1 - SFX.pitchVariation)) < 1e-12);
});

test('sfx: cooldown, the per-id limit (the oldest makes way) and the cap of 24 (the quietest, then oldest, makes way)', () => {
  const audioContext = unlocked();
  defineSfx('cd', beep(1, { cooldown: 0.1 }));
  assert.ok(audioContext);
  audioContext.currentTime = 1;
  Sfx.play('cd');
  audioContext.currentTime = 1.05;
  Sfx.play('cd');
  assert.equal(Sfx.countOf('cd'), 1, 'inside the cooldown');
  audioContext.currentTime = 1.11;
  Sfx.play('cd');
  assert.equal(Sfx.countOf('cd'), 2);

  defineSfx('two', beep(1, { cooldown: 0, maxVoices: 2 }));
  audioContext.currentTime = 2;
  Sfx.play('two');
  const first = lastVoice(audioContext);
  audioContext.currentTime = 2.1;
  Sfx.play('two');
  const second = lastVoice(audioContext);
  audioContext.currentTime = 2.2;
  Sfx.play('two');
  assert.equal(Sfx.countOf('two'), 2);
  assert.equal(first.gain.at(2.2 + SFX.STEAL_FADE), 0, 'the oldest fades out fast, without a click');
  assert.equal(first.gain.at(2.2), 1);
  assert.equal(second.gain.events.length, 0, 'the younger one is untouched');

  const voiceContext = unlocked();
  for (let i = 0; i < 30; i++) {
    defineSfx('v' + i, beep(5, { cooldown: 0, volume: i === 3 ? 0.2 : i === 7 ? 0.2 : 0.8 }));
  }
  const voices = [];
  for (let i = 0; i < 24; i++) {
    assert.ok(voiceContext);
    voiceContext.currentTime = 1 + i * 0.01;
    Sfx.play('v' + i);
    voices.push(lastVoice(voiceContext));
  }
  assert.equal(Sfx.count, 24);
  assert.ok(voiceContext);
  voiceContext.currentTime = 2;
  Sfx.play('v24');
  assert.equal(Sfx.count, 24, 'never more than ' + SFX.MAX_VOICES);
  assert.equal(voices[3].gain.at(2.1), 0, 'the quietest went; of two equally quiet, the older');
  assert.equal(voices[7].gain.events.length, 0);
  Sfx.play('v25');
  assert.equal(voices[7].gain.at(2.1), 0);
  Sfx.play('v26');
  assert.equal(voices[0].gain.at(2.1), 0, 'then the oldest of the rest');
  assert.equal(Sfx.count, 24);
  Sfx.stopAll();
  assert.equal(Sfx.count, 0);
});

test('sfx: position pans and fades with distance from the listener; without a listener it plays centered', () => {
  const audioContext = unlocked();
  defineSfx('a', beep(0.1, { cooldown: 0, maxVoices: 24 }));
  Sfx.play('a', { x: 5000, y: 0 });
  assert.equal(lastVoice(audioContext).gain.value, 1, 'no listener yet: full volume');
  assert.ok(audioContext);
  assert.equal(audioContext.nodesOf('pan').length, 0);
  AudioSystem.setListener(1000, 500);
  Sfx.play('a', { x: 1000, y: 500 });
  assert.equal(lastVoice(audioContext).gain.value, 1);
  assert.equal(audioContext.nodesOf('pan').length, 0, 'at the listener: centered');
  Sfx.play('a', { x: 1000 + SFX.PAN_WIDTH / 2, y: 500 });
  let panner = audioContext.nodesOf('pan').pop();
  assert.ok(panner, 'a panner for a sound off to the side');
  assert.ok(Math.abs(panner.pan.value - SFX.PAN_MAX / 2) < 1e-9, 'half way to the right');
  assert.ok(AudioSystem.bus);
  assert.ok(panner.to(AudioSystem.bus.sfx));
  assert.equal(lastVoice(audioContext).gain.value, 1, 'inside NEAR: full volume');
  Sfx.play('a', { x: 1000 - 5000, y: 500 });
  panner = audioContext.nodesOf('pan').pop();
  assert.equal(panner?.pan.value, -SFX.PAN_MAX);
  assert.ok(Math.abs(lastVoice(audioContext).gain.value - SFX.FAR_VOLUME) < 1e-9, 'beyond FAR: faint, not gone');
  Sfx.play('a', { x: 1000, y: 500 + (SFX.NEAR + SFX.FAR) / 2 });
  const midway = lastVoice(audioContext).gain.value;
  assert.ok(midway < 1 && midway > SFX.FAR_VOLUME && Math.abs(midway - (1 + SFX.FAR_VOLUME) / 2) < 1e-9);
});

test('sfx: a build that throws or returns no length is logged once and leaves nothing behind; Sfx.check', () => {
  const audioContext = unlocked();
  defineSfx('boom', {
    cooldown: 0,
    build() {
      throw new Error('bad build');
    },
  });
  defineSfx('nolen', {
    cooldown: 0,
    /**
     * Returns no length, on purpose.
     * @param {BaseAudioContext} context the context
     * @param {AudioNode} out where the voice goes
     * @param {number} time when it starts
     */
    build(context, out, time) {
      Synth.tone(context, out, { frequency: 440, startTime: time, duration: 0.1 });
    },
  });
  defineSfx('long', {
    cooldown: 0,
    build() {
      return SFX.MAX_DURATION + 1;
    },
  });
  for (let i = 0; i < 3; i++) {
    Sfx.play('boom');
    Sfx.play('nolen');
    Sfx.play('long');
  }
  assert.equal(Sfx.count, 0);
  const errorList = errors();
  assert.equal(errorList.length, 3, 'once per id');
  assert.ok(/sfx "boom": build\(\) threw: bad build/.test(errorList[0]));
  assert.ok(/sfx "nolen": build\(\) must return its length/.test(errorList[1]));
  assert.ok(audioContext);
  assert.equal(
    audioContext.nodesOf('gain').filter((node) => node.to(buses().sfx)).length,
    0,
    'the failed voices are disconnected',
  );
  assert.deepEqual(Sfx.check(beep()), []);
  assert.deepEqual(
    Sfx.check({
      volume: 1,
      pitchVariation: 0.06,
      cooldown: 0.03,
      maxVoices: 4,
      reverb: 0.15,
      build() {
        return 1;
      },
    }),
    [],
  );
  assert.equal(Sfx.check({ volume: 2, build() {} }).length, 1);
  assert.equal(Sfx.check({ vol: 1, build() {} })[0], 'unknown field "vol"');
  assert.equal(Sfx.check({})[0], 'build is not a function');
  assert.equal(Sfx.check(null).length, 1);
});

// =============================================================== music: paths and ids
test('music: the file path is built only from an id of TRACK_IDS', () => {
  fresh();
  for (const id of TRACK_IDS) assert.equal(musicPath(id), 'music/' + id + '.mp3');
  // Ids the type forbids, as an untyped caller could pass them.
  for (const bad of /** @type {string[]} */ ([
    '',
    'Title',
    'title.mp3',
    '../title',
    'music/title',
    'zz_kernel_track',
    'title ',
    '__proto__',
    'constructor',
    'toString',
    null,
    undefined,
    5,
    {},
    ['title'],
  ])) {
    assert.equal(musicPath(bad), null, String(bad));
  }
  defineTrack('zz_x', { bpm: 60, bars: 1, voices: [{ instrument: 'i', notes: [] }] });
  assert.equal(musicPath('zz_x'), null, 'a sample track never gets a file path');
  assert.equal(Music.source('zz_x'), 'synth');
  assert.equal(Music.source('nope'), 'none');
  assert.equal(Music.source('title'), 'file', 'not known to be missing, source auto');
  Options.set('musicSource', 'synth');
  assert.equal(Music.source('title'), 'none', 'synth only, and no synth track is registered');
  defineTrack('title', { bpm: 60, bars: 1, voices: [{ instrument: 'i', notes: [] }] });
  assert.equal(Music.source('title'), 'synth');
});

test('music: an id outside the list is ignored with a logged error; the same id again does nothing; null stops', () => {
  fresh();
  Options.set('musicSource', 'synth');
  // The last two are ids the type forbids, as an untyped caller could pass them.
  for (const bad of /** @type {string[]} */ (['boss', '../title', 'zz_not_registered', 7, {}])) Music.play(bad);
  assert.equal(Music.current, null);
  assert.equal(errors().length, 5);
  assert.equal(FakeAudio.all.length, 0);
  Music.play('title');
  assert.equal(Music.current, 'title');
  assert.deepEqual(
    Log.missingList.slice(),
    ['track:title'],
    'rule 4: a missing synthesized track is silence, and is recorded',
  );
  Music.play('title');
  Music.play(null);
  assert.equal(Music.current, null);
  Music.play('ending');
  Music.stop();
  assert.equal(Music.current, null);
  assert.equal(FakeAudio.all.length, 0, 'musicSource synth never touches music files');
});

// =============================================================== music: the score and the sequencer
const SCORE = {
  bpm: 120,
  bars: 2,
  stepsPerBar: 16,
  voices: [
    {
      instrument: 'lead',
      volume: 0.5,
      reverb: 0.3,
      notes: [
        [1, 0, 72, 4, 1],
        [0, 0, 60, 4],
        [0, 8, 64, 2, 0.5],
      ],
    },
    { instrument: 'bass', volume: 0.8, reverb: 0, notes: [[0, 0, 36, 16, 0.9]] },
  ],
};

test('music: a valid score checks clean and compiles once into notes sorted by time', () => {
  assert.deepEqual(checkTrack(SCORE), []);
  const compiled = compileTrack(SCORE);
  assert.equal(compileTrack(SCORE), compiled, 'compiled once');
  assert.equal(compiled.stepDuration, 0.125, 'a step is a quarter of a beat');
  assert.equal(compiled.loopLen, 4);
  assert.equal(compiled.noteCount, 4);
  assert.deepEqual(Array.from(compiled.time), [0, 0, 1, 2], 'sorted by time');
  assert.deepEqual(Array.from(compiled.midi), [60, 36, 64, 72]);
  assert.deepEqual(Array.from(compiled.voice), [0, 1, 0, 0], 'notes at the same moment keep their written order');
  assert.deepEqual(Array.from(compiled.len), [0.5, 2, 0.25, 0.5]);
  assert.ok(Math.abs(compiled.velocity[0] - 0.8) < 1e-6, 'velocity left out is 0.8');
  assert.deepEqual(compiled.voices, [
    { instrument: 'lead', volume: 0.5, reverb: 0.3 },
    { instrument: 'bass', volume: 0.8, reverb: 0 },
  ]);
  assert.equal(
    compileTrack({ bpm: 60, bars: 1, stepsPerBar: 12, voices: [{ instrument: 'x', notes: [] }] }).loopLen,
    3,
    '12 steps is a bar of three beats',
  );
  assert.equal(compileTrack({ voices: [{ instrument: 'x', notes: [] }] }).voices[0].reverb, MUSIC.VOICE_REVERB);
  const bad = {
    bpm: 5,
    bars: 0,
    stepsPerBar: 2.5,
    voices: [
      {
        instrument: 'x',
        volume: 3,
        notes: [[0, 0, 60], [99, 0, 60, 1], [0, 99, 60, 1], [0, 0, 200, 1], [0, 0, 60, 0], [0, 0, 60, 1, 2], 'x'],
      },
      { notes: [] },
    ],
  };
  const problems = checkTrack(bad);
  assert.ok(problems.includes('bpm must be 20 to 300'));
  assert.ok(problems.some((problem) => /^bars/.test(problem)));
  assert.ok(problems.some((problem) => /^stepsPerBar/.test(problem)));
  assert.ok(problems.includes('voice 0: volume must be 0 to 1'));
  assert.ok(problems.includes('voice 1: instrument must be an instrument id'));
  assert.ok(problems.includes('voice 0: 4 more bad note(s)'));
  assert.equal(
    compileTrack(/** @type {TrackDefinition} */ (/** @type {unknown} */ (bad))).noteCount,
    0,
    'bad notes are left out, nothing throws',
  );
  assert.ok(checkTrack(null).length === 1 && checkTrack({}).length === 1 && checkTrack({ voices: [] }).length === 1);
});

test('music: the sequencer schedules every note once, at its time, and loops for ever', () => {
  fresh();
  /** @type {[string, number, number, number, number, AudioNode][]} */
  const calls = [];
  defineInstrument('lead', (audioContext, out, time, midi, len, velocity) => {
    calls.push(['lead', time, midi, len, velocity, out]);
  });
  defineInstrument('bass', (audioContext, out, time, midi, len, velocity) => {
    calls.push(['bass', time, midi, len, velocity, out]);
  });
  const audioContext = newContext(),
    bus = audioContext.createGain(),
    send = audioContext.createGain();
  const music = makeSynthMusic(audioContext, bus, send);
  const deck = music.play(SCORE, 0, 10);
  const startTime = 10 + MUSIC.LEAD;
  assert.ok(deck);
  assert.equal(deck.voiceGains[0].gain.value, 0.5);
  assert.equal(deck.voiceGains[1].gain.value, 0.8);
  assert.ok(
    wired(deck.voiceGains[0]).to(deck.dry) && wired(deck.dry).outs[0].to(bus),
    'voice -> track -> duck -> music bus',
  );
  assert.equal(deck.voiceSends[0]?.gain.value, 0.3);
  assert.ok(deck.wet);
  assert.ok(
    wired(deck.voiceSends[0]).to(deck.wet) && wired(deck.wet).outs[0].to(send),
    'the reverb send goes the same way',
  );
  assert.equal(deck.voiceSends[1], null, 'reverb 0 makes no send');
  music.schedule(startTime + 0.25, startTime - 1);
  assert.equal(calls.length, 2, 'only what starts inside the look-ahead');
  assert.deepEqual(
    calls.map((call) => call[0] + call[2]),
    ['lead60', 'bass36'],
  );
  assert.equal(calls[0][5], deck.voiceGains[0]);
  assert.equal(calls[1][5], deck.voiceGains[1]);
  assert.ok(
    Math.abs(calls[0][1] - startTime) < 1e-9 &&
      Math.abs(calls[0][3] - 0.5) < 1e-9 &&
      Math.abs(calls[1][4] - 0.9) < 1e-6,
  );
  music.schedule(startTime + 0.25, startTime - 1);
  assert.equal(calls.length, 2, 'asking again schedules nothing twice');
  for (let time = startTime; time < startTime + 12; time += 1 / 60) music.schedule(time + MUSIC.LOOKAHEAD, time - 0.02);
  const perLoop = 4,
    loops = Math.floor((12 + MUSIC.LOOKAHEAD) / 4);
  assert.ok(calls.length >= perLoop * loops && calls.length <= perLoop * (loops + 1));
  for (let i = 0; i < calls.length; i++) {
    const loop = Math.floor(i / 4),
      within = [0, 0, 1, 2][i % 4];
    assert.ok(Math.abs(calls[i][1] - (startTime + loop * 4 + within)) < 1e-6, 'note ' + i + ' at ' + calls[i][1]);
  }
  // After a stall, the notes that are already in the past are skipped, not played in a burst.
  const callCount = calls.length;
  music.schedule(startTime + 100.25, startTime + 100);
  assert.ok(calls.length - callCount <= 2);
  assert.ok(calls.slice(callCount).every((call) => call[1] >= startTime + 100));
});

test('music: a missing instrument is recorded and silent; one that throws is logged once', () => {
  fresh();
  let builds = 0;
  defineInstrument('bass', () => {
    builds++;
    throw new Error('broken');
  });
  const audioContext = newContext();
  const music = makeSynthMusic(audioContext, audioContext.createGain(), null);
  music.play(SCORE, 0, 0);
  music.schedule(20, -1);
  assert.deepEqual(Log.missingList.slice(), ['instrument:lead']);
  assert.ok(builds >= 4);
  assert.deepEqual(errors(), ['instrument "bass" threw: broken']);
});

test('music: cross-fade, stop and duck as automation (0.707 at the half-way point, straight ramps)', () => {
  assert.equal(fadeGain(0), 0);
  assert.equal(fadeGain(1), 1);
  assert.ok(Math.abs(fadeGain(0.5) - Math.SQRT1_2) < 1e-6);
  assert.ok(
    Math.abs(fadeGain(0.5) ** 2 + fadeGain(0.5) ** 2 - 1) < 1e-6,
    'two tracks crossing: the same power at the middle',
  );
  for (let fade = 0; fade < 1; fade += 0.01) assert.ok(fadeGain(fade + 0.01) > fadeGain(fade));
  fresh();
  const audioContext = newContext(),
    bus = audioContext.createGain();
  const music = makeSynthMusic(audioContext, bus, null);
  const deckA = music.play(SCORE, 0, 0);
  assert.ok(deckA);
  assert.equal(record(deckA.dry.gain).at(0), 1, 'fade 0 starts at full level');
  const deckB = music.play({ bpm: 100, bars: 1, voices: [{ instrument: 'x', notes: [] }] }, 2, 5);
  assert.equal(record(deckA.dry.gain).at(5), 1);
  assert.ok(Math.abs(record(deckA.dry.gain).at(6) - Math.SQRT1_2) < 1e-6);
  assert.equal(record(deckA.dry.gain).at(7), 0);
  assert.ok(deckB);
  assert.equal(record(deckB.dry.gain).at(5), 0);
  assert.ok(Math.abs(record(deckB.dry.gain).at(6) - Math.SQRT1_2) < 1e-6);
  assert.equal(record(deckB.dry.gain).at(7), 1);
  assert.ok(Math.abs(record(deckA.dry.gain).at(5.5) - (1 - 0.25 * 0.58578644)) < 1e-6);
  assert.equal(music.active, 1);
  assert.equal(music.decks.length, 2);
  music.sweep(7.04);
  assert.equal(music.decks.length, 2);
  music.sweep(7.06);
  assert.equal(music.decks.length, 1, 'the old track is dropped once it is silent');
  assert.equal(wired(deckA.dry).live, false);
  // Cut short half-way through a fade-in: it fades out from where it is.
  const deckC = music.play(SCORE, 2, 10);
  music.play(null, 1, 11);
  assert.ok(deckC);
  assert.ok(Math.abs(record(deckC.dry.gain).at(11) - Math.SQRT1_2) < 1e-6);
  assert.equal(record(deckC.dry.gain).at(12), 0);
  assert.ok(record(deckC.dry.gain).at(11.5) < Math.SQRT1_2);
  assert.equal(music.active, 0);
  // Duck.
  const duck = wired(deckB.dry).outs[0];
  assert.ok(duck.to(bus));
  music.duck(0.45, 0.3, 20);
  assert.equal(duck.gain.at(20), 1);
  assert.ok(Math.abs(duck.gain.at(20.15) - 0.725) < 1e-9);
  assert.equal(duck.gain.at(20.3), 0.45);
  assert.equal(music.duckAt(25), 0.45);
  music.duck(1, 0.3, 30.1);
  assert.equal(duck.gain.at(30.1), 0.45);
  assert.equal(duck.gain.at(30.5), 1);
  music.duck(0.45, 0.4, 40);
  music.duck(1, 0.2, 40.2);
  assert.ok(Math.abs(duck.gain.at(40.2) - 0.725) < 1e-9, 'a duck cut short goes on from where it is');
  assert.equal(duck.gain.at(40.5), 1);
  music.duck(7, 0, 50);
  assert.equal(duck.gain.at(50), 1, 'clamped to 0..1');
});

// =============================================================== music: the live player
test('music: synth source: waits for the unlock, then plays, cross-fades and ducks under dialogue', () => {
  fresh();
  Options.set('musicSource', 'synth');
  let notes = 0;
  defineInstrument('lead', () => {
    notes++;
  });
  defineInstrument('bass', () => {
    notes++;
  });
  defineTrack('title', SCORE);
  defineTrack('hollow', { bpm: 90, bars: 1, voices: [{ instrument: 'lead', notes: [[0, 0, 60, 4]] }] });
  AudioSystem.init();
  Music.play('title');
  Music.update();
  assert.equal(notes, 0);
  assert.equal(Music.info().synthActive, 0, 'nothing before the first gesture');
  gesture();
  const audioContext = fake(AudioSystem.audioContext);
  assert.equal(Music.info().synthActive, 1, 'the track asked for earlier starts at the unlock');
  assert.equal(Music.info().kind, 'synth');
  assert.equal(Music.info().source, 'synth');
  assert.ok(audioContext);
  audioContext.currentTime = 0.01;
  Music.update();
  assert.equal(notes, 2);
  Music.play('hollow', { fade: 0.5 });
  assert.equal(Music.current, 'hollow');
  assert.equal(Music.info().synth, 2);
  assert.equal(Music.info().synthActive, 1);
  audioContext.currentTime = 0.01 + 0.5 + 0.2;
  Music.update();
  assert.equal(Music.info().synth, 1, 'the old track is gone after the fade');
  // Dialogue ducks through the events bus.
  Events.emit('dialogue:start', { id: 'x', npc: null });
  clock += MUSIC.DUCK_DURATION + 0.01;
  assert.equal(Music.info().duck, MUSIC.DUCK_DIALOGUE);
  assert.equal(MUSIC.DUCK_DIALOGUE, 0.45);
  const duckNode = audioContext.nodesOf('gain').find((node) => node.to(buses().music));
  assert.ok(duckNode, 'a gain feeds the music bus');
  assert.equal(duckNode.gain.last?.[1], 0.45);
  Events.emit('dialogue:end', { id: 'x' });
  clock += 1;
  assert.equal(Music.info().duck, 1);
  assert.equal(duckNode.gain.last?.[1], 1);
  Music.stop(0.2);
  assert.equal(Music.current, null);
  assert.equal(Music.info().synthActive, 0);
  assert.equal(FakeAudio.all.length, 0);
  assert.deepEqual(errors(), []);
});

test('music: a file is asked for only when its track is first played, plays through two elements, never through Web Audio', async () => {
  fresh();
  AudioSystem.init();
  assert.equal(FakeAudio.all.length, 0, 'nothing is looked for at boot');
  Music.play('title');
  assert.equal(FakeAudio.all.length, 2, 'elements are made on first need: two per track');
  const [first, second] = FakeAudio.all;
  assert.deepEqual(first.sources, ['music/title.mp3']);
  assert.deepEqual(
    second.sources,
    [],
    'the second element waits until the first can play: a missing file is asked for once',
  );
  assert.equal(first.plays, 0, 'no play() before the gesture');
  first.duration = 60;
  first.emit('canplay');
  assert.deepEqual(second.sources, ['music/title.mp3']);
  assert.equal(first.plays, 0);
  assert.equal(Music.info().files[0].state, 'ready');
  gesture();
  assert.equal(first.plays, 1, 'play() runs inside the unlock gesture');
  await settle();
  assert.equal(Music.info().files[0].state, 'play');
  assert.equal(Music.info().kind, 'file');
  assert.ok(AudioSystem.audioContext);
  assert.equal(
    fake(AudioSystem.audioContext)
      .nodesOf('gain')
      .filter((node) => node.to(buses().music)).length,
    1,
    'only the (idle) synth player is on the music bus',
  );
  clock += 0.6;
  Music.update();
  assert.ok(Math.abs(first.volume - 0.8 * 0.6 * fadeGain(0.5)) < 1e-9, 'fading in: master x music x fade');
  clock += 0.7;
  Music.update();
  assert.ok(Math.abs(first.volume - 0.48) < 1e-9);
  assert.equal(second.volume, 0);
  Options.set('music', 1);
  Music.update();
  assert.ok(Math.abs(first.volume - 0.8) < 1e-9, 'the music option reaches the element');
  Options.set('muted', true);
  Music.update();
  assert.equal(first.volume, 0);
  Options.set('muted', false);
  Options.set('music', 0.6);
  Music.duck(0.45, 0.3);
  clock += 0.31;
  Music.update();
  assert.ok(Math.abs(first.volume - 0.48 * 0.45) < 1e-9, 'ducked');
  Music.duck(1, 0);
  Music.update();
  // The loop: 2.5 s before the end the second element starts from 0 and they cross.
  first.currentTime = 57.4;
  Music.update();
  assert.equal(second.plays, 0);
  first.currentTime = 57.5 + 1.25;
  Music.update();
  assert.equal(second.plays, 1);
  assert.equal(second.currentTime, 0);
  assert.ok(
    Math.abs(first.volume - 0.48 * Math.SQRT1_2) < 1e-6 && Math.abs(second.volume - 0.48 * Math.SQRT1_2) < 1e-6,
    'equal power at the middle of the overlap',
  );
  first.currentTime = 60;
  first.ended = true;
  Music.update();
  assert.equal(first.paused, true);
  assert.equal(first.volume, 0);
  assert.ok(Math.abs(second.volume - 0.48) < 1e-9);
  assert.equal(Music.info().files[0].current, 1);
  second.duration = 60;
  second.currentTime = 59;
  Music.update();
  assert.equal(first.plays, 2, 'and back again, for ever');
  assert.equal(first.currentTime, 0);
  // Cross-fade to another file track: the old one fades and frees its elements.
  Music.play('ending', { fade: 1 });
  const third = FakeAudio.all[2];
  assert.deepEqual(third.sources, ['music/ending.mp3']);
  third.duration = 30;
  third.emit('canplay');
  await settle();
  clock += 0.5;
  Music.update();
  // The old track is in the middle of its own loop hand-over, so its level is the power sum of its two elements.
  const old = Math.hypot(first.volume, second.volume);
  assert.ok(
    Math.abs(old - 0.48 * fadeGain(0.5)) < 0.005 && Math.abs(third.volume - 0.48 * fadeGain(0.5)) < 0.005,
    'both at 0.707 half-way',
  );
  clock += 0.6;
  Music.update();
  assert.equal(Music.info().files.length, 1);
  assert.equal(second.paused, true);
  assert.equal(second.src, '');
  assert.equal(first.paused, true);
  assert.equal(first.src, '');
  assert.ok(Math.abs(third.volume - 0.48) < 1e-9);
  assert.deepEqual(Music.info().failed, []);
  assert.deepEqual(errors(), []);
});

test('music: a missing or broken file falls back to the synthesized track and is not asked for again', async () => {
  fresh();
  let notes = 0;
  defineInstrument('lead', () => {
    notes++;
  });
  defineInstrument('bass', () => {
    notes++;
  });
  defineTrack('title', SCORE);
  defineTrack('hollow', SCORE);
  AudioSystem.init();
  gesture();
  Music.play('title');
  const first = FakeAudio.all[0];
  first.error = { code: 4 };
  first.emit('error');
  assert.deepEqual(Music.info().failed, ['title']);
  assert.equal(Music.source('title'), 'synth');
  assert.equal(Music.info().kind, 'synth');
  assert.equal(Music.info().synthActive, 1);
  assert.equal(Music.current, 'title', 'the player sees nothing');
  assert.equal(first.src, '', 'the element is released');
  assert.ok(AudioSystem.audioContext);
  fake(AudioSystem.audioContext).currentTime = 0.02;
  Music.update();
  assert.ok(notes > 0);
  Music.play('hollow', { fade: 0 });
  const used = FakeAudio.all
    .map((element) => element.sources.filter((src) => src !== '').length)
    .reduce((sum, count) => sum + count, 0);
  const hollow = FakeAudio.all.find((element) => element.src === 'music/hollow.mp3');
  assert.ok(hollow, 'an element for the hollow track');
  // play() rejects for a reason other than "no gesture": failed as well.
  hollow.result = 'NotSupportedError';
  hollow.duration = 10;
  hollow.emit('canplay');
  await settle();
  assert.deepEqual(Music.info().failed, ['title', 'hollow']);
  assert.equal(Music.info().kind, 'synth');
  Music.play('title', { fade: 0 });
  Music.play('hollow', { fade: 0 });
  Music.play('title', { fade: 0 });
  const now = FakeAudio.all
    .map((element) => element.sources.filter((src) => src !== '').length)
    .reduce((sum, count) => sum + count, 0);
  assert.equal(
    now,
    used + 1,
    'a failed track never touches its file again in this session (only the second hollow element was added)',
  );
  assert.deepEqual(errors(), []);
});

test('music: not playable within 4 s is a failure; "no user gesture yet" is not, and the next raw input tries again', async () => {
  fresh();
  AudioSystem.init();
  gesture();
  Music.play('subboss');
  clock += MUSIC.PROBE_TIMEOUT - 0.1;
  Music.update();
  assert.deepEqual(Music.info().failed, []);
  clock += 0.2;
  Music.update();
  assert.deepEqual(Music.info().failed, ['subboss']);
  assert.deepEqual(Log.missingList.slice(), ['track:subboss']);

  Music.play('colossus');
  const colossusElement = FakeAudio.all.find((element) => element.src === 'music/colossus.mp3');
  assert.ok(colossusElement, 'an element for the colossus track');
  colossusElement.result = 'NotAllowedError';
  colossusElement.duration = 20;
  colossusElement.emit('canplay');
  await settle();
  assert.deepEqual(Music.info().failed, ['subboss'], 'not counted as missing');
  assert.equal(Music.info().files[0].blocked, true);
  const plays = colossusElement.plays;
  for (let i = 0; i < 30; i++) {
    clock += 0.2;
    Music.update();
  }
  assert.equal(colossusElement.plays, plays, 'no play() spam while it waits for a gesture');
  assert.deepEqual(Music.info().failed, ['subboss'], 'the 4 s limit is about loading, not about the gesture');
  colossusElement.result = 'ok';
  assert.ok(gesture() >= 1);
  await settle();
  assert.equal(colossusElement.plays, plays + 1);
  assert.equal(Music.info().files[0].state, 'play');
});

test('music: the page hidden pauses the elements; shown again they go on; switching the source option restarts the track', async () => {
  fresh();
  defineInstrument('lead', () => {});
  defineInstrument('bass', () => {});
  defineTrack('title', SCORE);
  AudioSystem.init();
  gesture();
  Music.play('title');
  const first = FakeAudio.all[0];
  first.duration = 60;
  first.emit('canplay');
  await settle();
  assert.equal(first.paused, false);
  pageHide();
  assert.equal(first.paused, true);
  pageShow();
  await settle();
  assert.equal(first.paused, false);
  assert.deepEqual(Music.info().failed, []);
  clock += 2;
  Music.update();
  Options.set('musicSource', 'synth');
  assert.equal(Music.info().kind, 'synth');
  assert.equal(Music.info().synthActive, 1);
  assert.equal(Music.current, 'title');
  clock += 1;
  Music.update();
  assert.equal(Music.info().files.length, 0);
  assert.equal(first.src, '');
  Options.set('musicSource', 'auto');
  assert.equal(Music.info().kind, 'file');
  assert.equal(Music.info().synthActive, 0);
});

// =============================================================== voice
test('voice: the path is built only from a registered id; missing files are silent; three misses in a row stop the probing', async () => {
  fresh();
  defineVoiceIds(['v_one', 'v_two', 'v_three', 'v_four', 'v_five']);
  assert.equal(voicePath('v_one'), 'voice/v_one.mp3');
  for (const bad of ['v_nope', '../v_one', 'V_ONE', 'v_one.mp3', '', null, 5, 'title']) {
    assert.equal(voicePath(bad), null, String(bad));
  }
  Voice.play('v_one');
  assert.equal(FakeAudio.all.length, 0, 'nothing before the first gesture');
  AudioSystem.init();
  gesture();
  Voice.play('v_nope');
  assert.equal(FakeAudio.all.length, 0);
  assert.deepEqual(Log.missingList.slice(), ['voice:v_nope']);
  Voice.play('v_one');
  const element = FakeAudio.all[0];
  assert.equal(element.src, 'voice/v_one.mp3');
  assert.equal(element.plays, 1);
  assert.ok(Math.abs(element.volume - 0.8 * 0.8) < 1e-9, 'master x voice');
  Options.set('voice', 0.5);
  assert.ok(Math.abs(element.volume - 0.4) < 1e-9);
  element.emit('playing');
  assert.equal(Voice.playing, true);
  Voice.stop();
  assert.equal(element.paused, true);
  assert.equal(element.src, '');
  assert.equal(Voice.playing, false);
  const miss = (/** @type {string} */ id) => {
    Voice.play(id);
    element.error = { code: 4 };
    element.emit('error');
    element.error = null;
  };
  miss('v_two');
  miss('v_three');
  assert.equal(Voice.stopped, false);
  Voice.play('v_one');
  element.emit('playing'); // a hit: the count starts again
  miss('v_four');
  assert.equal(Voice.stopped, false);
  const plays = element.plays;
  Voice.play('v_two');
  assert.equal(element.plays, plays, 'a file known to be missing is not asked for again');
  Voice.play('v_one');
  element.emit('playing');
  element.result = 'NotSupportedError';
  Voice.play('v_five');
  await settle();
  assert.equal(Voice.stopped, false);
  fresh();
  defineVoiceIds(['a1', 'a2', 'a3', 'a4']);
  AudioSystem.init();
  gesture();
  Voice.play('a1');
  const brokenElement = FakeAudio.all[0];
  for (const id of ['a1', 'a2', 'a3']) {
    Voice.play(id);
    brokenElement.error = { code: 4 };
    brokenElement.emit('error');
    brokenElement.error = null;
  }
  assert.equal(Voice.stopped, true);
  const playsBefore = brokenElement.plays;
  Voice.play('a4');
  assert.equal(brokenElement.plays, playsBefore, 'no more probing this session');
  assert.deepEqual(errors(), []);
});

/**
 * Whether a mention of src is the unload, `<element>.removeAttribute('src')`.
 * @param {import('typescript').Node} node the mention
 * @returns {boolean} true for the unload
 */
function isSrcUnload(node) {
  const call = node.parent;
  return (
    typescript.isStringLiteralLike(node) &&
    typescript.isCallExpression(call) &&
    call.arguments.length === 1 &&
    typescript.isPropertyAccessExpression(call.expression) &&
    call.expression.name.text === 'removeAttribute'
  );
}

/**
 * Whether a value is a name declared once in the function around it, as a const set from voicePath().
 * @param {import('typescript').Expression} value the value written
 * @returns {boolean} true when it is
 */
function fromVoicePath(value) {
  if (!typescript.isIdentifier(value)) return false;
  let scope = value.parent;
  while (scope && !typescript.isFunctionLike(scope)) scope = scope.parent;
  /** @type {import('typescript').Node[]} the declarations of the name in that function */
  const declarations = [];
  /** @param {import('typescript').Node} node a node of the function */
  const visit = (node) => {
    const named = typescript.isVariableDeclaration(node) || typescript.isParameter(node);
    if (named && typescript.isIdentifier(node.name) && node.name.text === value.text) declarations.push(node);
    typescript.forEachChild(node, visit);
  };
  if (scope) visit(scope);
  const [declaration] = declarations;
  return (
    declarations.length === 1 &&
    typescript.isVariableDeclaration(declaration) &&
    typescript.isVariableDeclarationList(declaration.parent) &&
    (declaration.parent.flags & typescript.NodeFlags.Const) !== 0 &&
    !!declaration.initializer &&
    typescript.isCallExpression(declaration.initializer) &&
    declaration.initializer.expression.getText() === 'voicePath'
  );
}

/**
 * What breaks rule S7 in the text of voice.js: every mention of the name src in the code (comments aside) must be the
 * one plain assignment `<element>.src = <name>`, where <name> is a const of the same function set from voicePath(),
 * this file's own function, or the one unload `removeAttribute('src')`.
 * @param {string} text the source of voice.js
 * @returns {string[]} what breaks the rule, one line each; none when it holds
 */
function voiceSrcProblems(text) {
  const source = typescript.createSourceFile('voice.js', text, typescript.ScriptTarget.Latest, true);
  /** @type {import('typescript').Node[]} */
  const mentions = [];
  /** @param {import('typescript').Node} node a node of the file */
  const visit = (node) => {
    if ((typescript.isIdentifier(node) || typescript.isStringLiteralLike(node)) && node.text === 'src') {
      mentions.push(node);
    }
    typescript.forEachChild(node, visit);
  };
  visit(source);
  const problems = [];
  let writes = 0;
  for (const node of mentions) {
    if (isSrcUnload(node)) continue;
    const access = node.parent,
      write = access.parent;
    const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    if (
      !typescript.isPropertyAccessExpression(access) ||
      access.name !== node ||
      !typescript.isBinaryExpression(write) ||
      write.left !== access ||
      write.operatorToken.kind !== typescript.SyntaxKind.EqualsToken
    ) {
      problems.push(`line ${line}: src is named outside the one assignment and the unload: ${access.getText()}`);
      continue;
    }
    writes++;
    if (!fromVoicePath(write.right)) {
      problems.push(`line ${line}: src takes a value that is not one const set from voicePath(): ${write.getText()}`);
    }
  }
  if (writes !== 1) problems.push(`src is written ${writes} times, not once`);
  const own = source.statements.some(
    (statement) => typescript.isFunctionDeclaration(statement) && statement.name?.text === 'voicePath',
  );
  if (!own) problems.push('voicePath is not a function of voice.js');
  return problems;
}

test('voice: the one write of src in voice.js takes its value from voicePath (S7)', () => {
  // Read from the source, so a second write of src added later fails here, not only in review.
  const text = fs.readFileSync(path.join(ROOT, 'src/audio/voice.js'), 'utf8');
  assert.deepEqual(voiceSrcProblems(text), []);
  // The check itself, on changed copies of the text: each change breaks the rule and is named.
  const line = 'lineElement.src = path;';
  assert.ok(text.includes(line) && text.includes('const path = voicePath(voiceId);'));
  const changed = {
    'a second write': text.replace(line, line + "\n    lineElement.src = 'voice/' + voiceId;"),
    'a write from a string': text.replace(line, "lineElement.src = 'voice/' + voiceId + '.mp3';"),
    'a let': text.replace('const path = voicePath(voiceId);', 'let path = voicePath(voiceId);'),
    'another function': text.replace('const path = voicePath(voiceId);', 'const path = String(voiceId);'),
    'a set attribute': text.replace(line, line + "\n    lineElement.setAttribute('src', voiceId);"),
    'a computed name': text.replace(line, line + "\n    lineElement['src'] = voiceId;"),
    'a compound write': text.replace(line, 'lineElement.src += path;'),
    'no write': text.replace(line, ''),
    'an imported voicePath': text.replace('export function voicePath(', 'export function voicePathOld('),
  };
  for (const [what, copy] of Object.entries(changed)) {
    assert.notEqual(copy, text, what);
    assert.ok(voiceSrcProblems(copy).length > 0, what + ' is caught');
  }
});

test('voice: busy() while a line is loading, playing or held by a pause; pause() and resume(); never busy with no file', async () => {
  fresh();
  defineVoiceIds(['n_one', 'n_two', 'n_gone']);
  AudioSystem.init();
  gesture();
  assert.equal(Voice.busy('n_one'), false, 'nothing loaded');
  Voice.pause();
  Voice.resume();
  assert.equal(FakeAudio.all.length, 0, 'pause and resume with nothing loaded do nothing');
  Voice.play('n_one');
  const element = FakeAudio.all[0];
  assert.equal(Voice.busy('n_one'), true, 'loading counts: the line is still to be heard');
  assert.equal(Voice.busy('n_two'), false, 'only the line that is loaded');
  element.emit('playing');
  assert.equal(Voice.busy('n_one'), true);
  Voice.pause();
  assert.equal(element.paused, true, 'pause() pauses the element');
  assert.equal(Voice.busy('n_one'), true, 'a line held by the pause menu is not over');
  pageHide(); // the page hidden and shown again while paused: it stays paused
  pageShow();
  assert.equal(element.paused, true, 'the page coming back does not undo the pause menu');
  const plays = element.plays;
  Voice.resume();
  assert.equal(element.plays, plays + 1);
  assert.equal(element.paused, false, 'resume() goes on');
  element.ended = true;
  element.paused = true;
  element.emit('ended');
  assert.equal(Voice.busy('n_one'), false, 'an ended line is over');
  Voice.resume();
  assert.equal(element.plays, plays + 1, 'an ended line is not started again');
  Voice.play('n_two');
  Voice.play('n_one');
  assert.equal(Voice.busy('n_two'), false, 'a replaced line is over');
  Voice.stop();
  assert.equal(Voice.busy('n_one'), false, 'a stopped line is over');
  // A missing file: busy only until the element says so.
  Voice.play('n_gone');
  element.error = { code: 4 };
  element.emit('error');
  element.error = null;
  assert.equal(Voice.busy('n_gone'), false);
  // The browser refuses to play (no gesture): the line is kept, but it holds nothing.
  element.result = 'NotAllowedError';
  Voice.play('n_one');
  await settle();
  assert.equal(Voice.busy('n_one'), false, 'a refused line holds nothing');
  assert.equal(Voice.stopped, false, 'and it is not a miss');
  assert.deepEqual(errors(), []);
});

/**
 * Moves the platform clock on and runs one audio step there (the narrator's hold is counted on that clock).
 * @param {number} seconds how far
 */
function step(seconds) {
  clock += seconds;
  Music.update();
}
/** @returns {number[]} the music's and the ambience's duck levels now, to 0.001 */
function levels() {
  return [Math.round(Music.info().duck * 1000) / 1000, Math.round(Ambience.level * 1000) / 1000];
}
test('voice: while a narration file sounds the music goes to 0.2 and the ambience to 0.4 over 0.1 s; they hold 4.5 s after a line and come back over 1 s; a dialogue keeps its own duck; no file, no change', async () => {
  fresh();
  defineVoiceIds(['n_one', 'n_two', 'n_gone']);
  AudioSystem.init();
  gesture();
  assert.deepEqual([VOICE.DUCK, VOICE.BEDS, VOICE.ATTACK, VOICE.HOLD, VOICE.RELEASE], [0.2, 0.4, 0.1, 4.5, 1]);
  Voice.play('n_gone');
  const element = FakeAudio.all[0];
  step(1);
  assert.deepEqual(levels(), [1, 1], 'loading is not sounding');
  element.error = { code: 4 };
  element.emit('error');
  element.error = null;
  step(5);
  assert.deepEqual(levels(), [1, 1], 'a missing file changes nothing');
  Voice.play('n_one');
  element.emit('playing');
  step(VOICE.ATTACK / 2);
  assert.ok(levels()[0] > VOICE.DUCK && levels()[0] < 1, 'the music goes down in a straight line, not at once');
  step(VOICE.ATTACK / 2);
  assert.deepEqual(levels(), [VOICE.DUCK, VOICE.BEDS], 'both are down once the attack is over');
  element.ended = true;
  element.paused = true;
  element.emit('ended');
  step(VOICE.HOLD - 0.1);
  assert.deepEqual(levels(), [VOICE.DUCK, VOICE.BEDS], 'they hold after the line, waiting for the next');
  step(0.2);
  assert.ok(levels()[0] < 0.5, 'the release has only begun');
  step(VOICE.RELEASE);
  assert.deepEqual(levels(), [1, 1], 'back after the hold and the release');
  // The lines of one cutscene: the beds stay down through the gaps between them, and do not swell.
  Voice.play('n_one');
  element.emit('playing');
  step(1);
  element.ended = true;
  element.emit('ended');
  for (let k = 0; k < 10; k++) {
    step(0.25);
    assert.deepEqual(levels(), [VOICE.DUCK, VOICE.BEDS], 'held in a 2.5 s gap');
  }
  Voice.play('n_two');
  element.ended = false;
  element.emit('playing');
  step(4);
  assert.deepEqual(levels(), [VOICE.DUCK, VOICE.BEDS], 'still down while the next line sounds');
  // Stopped (a tap, a skip), held by the pause menu, or failed: the beds come back after the hold.
  Voice.stop();
  element.emit('pause');
  step(VOICE.HOLD + 0.1);
  step(VOICE.RELEASE);
  assert.deepEqual(levels(), [1, 1], 'back after a stop');
  Voice.play('n_two');
  element.emit('playing');
  Voice.pause();
  element.emit('pause');
  step(1);
  Voice.resume();
  element.emit('playing');
  step(VOICE.HOLD);
  assert.deepEqual(levels(), [VOICE.DUCK, VOICE.BEDS], 'a short pause menu does not bring them back');
  element.error = { code: 3 };
  element.emit('error');
  element.error = null;
  step(VOICE.HOLD + 0.1);
  step(VOICE.RELEASE);
  assert.deepEqual(levels(), [1, 1], 'back after a failure');
  // The cutscene ends: back at once, without the hold; never while a line still sounds.
  Voice.play('n_one');
  element.emit('playing');
  step(1);
  Events.emit('cutscene:end', { id: 'x', skipped: false });
  step(VOICE.RELEASE);
  assert.deepEqual(levels(), [VOICE.DUCK, VOICE.BEDS], 'not while the line sounds');
  Voice.stop();
  element.emit('pause');
  step(0.1);
  Events.emit('cutscene:end', { id: 'x', skipped: true });
  step(VOICE.RELEASE);
  assert.deepEqual(levels(), [1, 1], 'the end of the cutscene brings them back at once');
  assert.deepEqual(errors(), []);
});

test("voice: after a cutscene's last narrated line (play's `last`) the music and the ambience come back over 1 s as soon as it ends, stops or fails, with no hold; the effects keep their 0.3 s; the pause menu keeps the hold", () => {
  fresh();
  defineVoiceIds(['n_one', 'n_two']);
  AudioSystem.init();
  gesture();
  const effects = () => Math.round(Sfx.level * 1000) / 1000;
  /** @param {FakeAudio} element the narrator's element, at the end of its line */
  const end = (element) => {
    element.ended = true;
    element.paused = true;
    element.emit('ended');
  };
  Voice.play('n_one');
  const element = FakeAudio.all[0];
  element.emit('playing');
  step(1);
  end(element);
  step(1);
  assert.deepEqual(levels(), [VOICE.DUCK, VOICE.BEDS], 'held after a line that has another after it');
  Voice.play('n_two', { last: true });
  element.ended = false;
  element.paused = false;
  element.emit('playing');
  step(2);
  assert.deepEqual(
    [effects(), ...levels()],
    [VOICE.EFFECTS, VOICE.DUCK, VOICE.BEDS],
    'down while the last line sounds',
  );
  end(element);
  step(VOICE.RETURN);
  assert.equal(effects(), 1, 'the effects are back over their own 0.3 s');
  step(VOICE.RELEASE / 2 - VOICE.RETURN);
  assert.ok(levels()[0] > VOICE.DUCK && levels()[0] < 1, 'the release has begun at once');
  step(VOICE.RELEASE / 2);
  assert.deepEqual(levels(), [1, 1], 'back 1 s after the last line, with no hold');
  // Stopped (a tap on the last painting): the same.
  Voice.play('n_two', { last: true });
  element.ended = false;
  element.emit('playing');
  step(1);
  Voice.stop();
  element.emit('pause');
  step(VOICE.RELEASE);
  assert.deepEqual(levels(), [1, 1], 'back 1 s after a stop');
  // The pause menu holds the last line: it is waiting, not over.
  Voice.play('n_two', { last: true });
  element.paused = false;
  element.emit('playing');
  step(1);
  Voice.pause();
  element.emit('pause');
  step(1);
  assert.deepEqual(levels(), [VOICE.DUCK, VOICE.BEDS], 'the pause menu does not bring them back');
  Voice.resume();
  element.emit('playing');
  step(VOICE.HOLD);
  assert.deepEqual(levels(), [VOICE.DUCK, VOICE.BEDS], 'the line goes on under the same ducks');
  end(element);
  step(VOICE.RELEASE);
  assert.deepEqual(levels(), [1, 1], 'and they come back as soon as it ends');
  // Failed (its file is then missing for the session): the same.
  Voice.play('n_two', { last: true });
  element.ended = false;
  element.paused = false;
  element.emit('playing');
  step(1);
  element.error = { code: 3 };
  element.emit('error');
  element.error = null;
  step(VOICE.RELEASE);
  assert.deepEqual(levels(), [1, 1], 'back 1 s after a failure');
  // A line played with no option holds (a dialogue's voice, for one).
  Voice.play('n_one');
  element.ended = false;
  element.paused = false;
  element.emit('playing');
  step(1);
  end(element);
  step(VOICE.HOLD - 0.1);
  assert.deepEqual(levels(), [VOICE.DUCK, VOICE.BEDS], 'held by default');
  assert.deepEqual(errors(), []);
});

test('voice: a dialogue that opens within the hold after a line takes the music from 0.2 straight to its 0.45, with no rise between; the ambience comes back after the hold', () => {
  fresh();
  defineVoiceIds(['n_one']);
  AudioSystem.init();
  gesture();
  Voice.play('n_one'); // a dialogue follows it in its cutscene: not the last spoken part, so no `last`
  const element = FakeAudio.all[0];
  element.emit('playing');
  step(1);
  element.ended = true;
  element.paused = true;
  element.emit('ended');
  // As in cs_arrival, where Maren's first line opens 2.7 s after the narrator's ends.
  /** @type {number[]} */
  const music = [];
  for (let k = 0; k < 27; k++) {
    step(0.1);
    music.push(levels()[0]);
  }
  assert.deepEqual(music, Array(27).fill(VOICE.DUCK), 'held at 0.2 until the dialogue opens');
  Events.emit('dialogue:start', { id: 'x', npc: null });
  /** @type {number} */
  let previous = VOICE.DUCK;
  for (let k = 0; k < 10; k++) {
    step(0.05);
    const now = levels()[0];
    assert.ok(now >= previous && now <= MUSIC.DUCK_DIALOGUE, 'straight up to 0.45, never past it: ' + now);
    previous = now;
  }
  assert.deepEqual(levels(), [MUSIC.DUCK_DIALOGUE, VOICE.BEDS], "at the dialogue's 0.45");
  step(VOICE.HOLD);
  step(VOICE.RELEASE);
  assert.deepEqual(
    levels(),
    [MUSIC.DUCK_DIALOGUE, 1],
    'the hold ends in the dialogue: its 0.45 stands, the ambience is back',
  );
  Events.emit('dialogue:end', { id: 'x' });
  step(1);
  assert.deepEqual(levels(), [1, 1], 'the dialogue closes: the music is back');
  assert.deepEqual(errors(), []);
});

test('voice: the effects go to 0.15 with each line and come back over 0.3 s when it stops, through the live chain', () => {
  fresh();
  defineVoiceIds(['n_one', 'n_two', 'n_gone']);
  Sfx.duck(0.5, 0);
  AudioSystem.init();
  gesture();
  const effectsDry = wired(AudioSystem.bus && AudioSystem.bus.sfx).outs[0].gain,
    effectsWet = wired(AudioSystem.send && AudioSystem.send.sfx).outs[0].gain;
  assert.deepEqual(
    [effectsDry.last, effectsWet.last],
    [
      ['set', 0.5, 0],
      ['set', 0.5, 0],
    ],
    'a context made later starts at the duck asked for',
  );
  Sfx.duck(1, 0);
  const effects = () => Math.round(Sfx.level * 1000) / 1000;
  assert.deepEqual([VOICE.EFFECTS, VOICE.ATTACK, VOICE.RETURN], [0.15, 0.1, 0.3]);
  Voice.play('n_gone');
  const element = FakeAudio.all[0];
  element.error = { code: 4 };
  element.emit('error');
  element.error = null;
  step(1);
  assert.equal(effects(), 1, 'a missing file changes nothing');
  Voice.play('n_one');
  step(0.5);
  assert.equal(effects(), 1, 'loading is not sounding');
  element.emit('playing');
  step(VOICE.ATTACK / 2);
  assert.ok(effects() > VOICE.EFFECTS && effects() < 1, 'down in a straight line, not at once');
  step(VOICE.ATTACK / 2);
  assert.equal(effects(), VOICE.EFFECTS);
  assert.deepEqual(effectsDry.last && effectsDry.last.slice(0, 2), ['lin', VOICE.EFFECTS], 'the chain follows');
  assert.deepEqual(effectsWet.last && effectsWet.last.slice(0, 2), ['lin', VOICE.EFFECTS], 'the reverb send too');
  element.ended = true;
  element.paused = true;
  element.emit('ended');
  step(VOICE.RETURN);
  assert.deepEqual([effects(), ...levels()], [1, VOICE.DUCK, VOICE.BEDS], 'the effects are back, the beds wait');
  Voice.play('n_two');
  element.ended = false;
  element.paused = false;
  element.emit('playing');
  step(VOICE.ATTACK);
  assert.equal(effects(), VOICE.EFFECTS, 'down again with the next line');
  Voice.pause();
  element.emit('pause');
  step(VOICE.RETURN);
  assert.equal(effects(), 1, 'the pause menu is heard in full');
  Voice.resume();
  element.emit('playing');
  step(VOICE.ATTACK);
  Voice.stop();
  element.emit('pause');
  step(VOICE.RETURN);
  assert.equal(effects(), 1, 'back after a stop');
  assert.deepEqual(errors(), []);
});

test("voice: a dialogue's 0.45 is never undone by the narrator; the ambience follows the narration alone", () => {
  fresh();
  defineVoiceIds(['n_one', 'n_two']);
  AudioSystem.init();
  gesture();
  // A dialogue opens while the narrator speaks: its 0.45 stands, and the narrator's end does not undo it.
  Voice.play('n_one');
  const element = FakeAudio.all[0];
  element.emit('playing');
  step(1);
  Events.emit('dialogue:start', { id: 'x', npc: null });
  step(1);
  assert.deepEqual(levels(), [MUSIC.DUCK_DIALOGUE, VOICE.BEDS]);
  element.ended = true;
  element.paused = true;
  element.emit('ended');
  step(VOICE.HOLD + 0.1);
  step(VOICE.RELEASE);
  assert.deepEqual(levels(), [MUSIC.DUCK_DIALOGUE, 1], "the dialogue's duck is not undone; the ambience comes back");
  Voice.play('n_two');
  element.ended = false;
  element.emit('playing');
  step(1);
  assert.deepEqual(
    levels(),
    [MUSIC.DUCK_DIALOGUE, VOICE.BEDS],
    'no narration duck of the music while a dialogue is open',
  );
  Events.emit('dialogue:end', { id: 'x' });
  step(1);
  assert.deepEqual(
    levels(),
    [VOICE.DUCK, VOICE.BEDS],
    'the dialogue closes while the narrator speaks: the narration duck',
  );
  Voice.stop();
  element.emit('pause');
  step(VOICE.HOLD + 0.1);
  step(VOICE.RELEASE);
  assert.deepEqual(levels(), [1, 1]);
  assert.deepEqual(errors(), []);
});

test('voice: its level is master x voice alone; the music and effects sliders and the ducks never change it', () => {
  fresh();
  defineVoiceIds(['n_one']);
  AudioSystem.init();
  gesture();
  Voice.play('n_one');
  const element = FakeAudio.all[0];
  element.emit('playing');
  const near = (/** @type {number} */ value, /** @type {number} */ want) => Math.abs(value - want) < 1e-9;
  assert.ok(near(element.volume, 0.8 * 0.8), 'the defaults: master 0.8 x voice 0.8');
  for (const [key, value] of /** @type {const} */ ([
    ['music', 0],
    ['music', 1],
    ['sfx', 0],
    ['sfx', 1],
  ])) {
    Options.set(key, value);
    assert.ok(near(element.volume, 0.64), key + ' at ' + value + ' leaves the voice alone');
  }
  Options.set('music', 0.05);
  clock += 5;
  Music.update();
  assert.ok(near(element.volume, 0.64), 'turning the music down never makes the voice quieter');
  Options.set('voice', 0.5);
  assert.ok(near(element.volume, 0.8 * 0.5), 'the voice slider sets it');
  Options.set('master', 1);
  assert.ok(near(element.volume, 0.5), 'the master slider scales it');
  Options.set('voice', 1);
  assert.equal(element.volume, 1, 'both at the top: full volume, never more');
  AudioSystem.mute(true);
  assert.equal(element.volume, 0, 'muted');
  AudioSystem.mute(false);
  assert.equal(element.volume, 1);
  // The narration's ducks are on the music and the ambience, after their sliders: the music bus keeps master x music.
  Options.set('music', 0.6);
  assert.ok(AudioSystem.bus);
  assert.equal(record(AudioSystem.bus.music.gain).last?.[1], 0.6);
  assert.equal(record(AudioSystem.bus.ambience.gain).last?.[1], Options.get('sfx') * MASTER.ambience);
  assert.deepEqual(errors(), []);
});

test('voice: narrationDucks writes the live rule down for offline renders; from the gains, the worst line measured with the old duck ends at least 6 dB over the music and the loudest effect 6 dB under it', () => {
  fresh();
  const down = { music: VOICE.DUCK, beds: VOICE.BEDS, duration: VOICE.ATTACK };
  const up = { music: 1, beds: 1, duration: VOICE.RELEASE };
  const under = { effects: VOICE.EFFECTS, duration: VOICE.ATTACK };
  const back = { effects: 1, duration: VOICE.RETURN };
  assert.deepEqual(narrationDucks([]), []);
  assert.deepEqual(
    narrationDucks([[2, 5]], true),
    [
      { at: 2, ...down },
      { at: 2, ...under },
      { at: 5, ...back },
      { at: 5 + VOICE.HOLD, ...up },
    ],
    'a dialogue follows the last line: the hold bridges into it (its own duck is not modelled)',
  );
  assert.deepEqual(
    narrationDucks([[2, 5]]),
    [
      { at: 2, ...down },
      { at: 2, ...under },
      { at: 5, ...back },
      { at: 5, ...up },
    ],
    "a cutscene's only line: the music and the ambience come back as soon as it ends",
  );
  assert.deepEqual(
    narrationDucks([
      [0, 3],
      [5.5, 8],
      [13, 15],
    ]),
    [
      { at: 0, ...down },
      { at: 0, ...under },
      { at: 3, ...back },
      { at: 5.5, ...under },
      { at: 8, ...back },
      { at: 8 + VOICE.HOLD, ...up },
      { at: 13, ...down },
      { at: 13, ...under },
      { at: 15, ...back },
      { at: 15, ...up },
    ],
    'a gap up to the hold keeps the music and the ambience down, a longer one lets them come back; after the last ' +
      'line they come back with no hold; the effects follow each line',
  );
  // Offline, from the gains alone (the defaults: master 0.8, voice 0.8, music 0.6) and the levels measured on
  // 2026-12-20 with BS.1770 (gated) over each narrated line, at the output, the old 0.5 duck in place: the 42 takes
  // as played (dual mono, master x voice) and the score's music at its loudest over a line, in the intro, the ending
  // and the four boss intros. Measured that way the narration sat between 0.5 dB under and 5.9 dB over the music.
  const toDecibels = (/** @type {number} */ gain) => 20 * Math.log10(gain);
  const worstOld = -0.5; // nar_intro_12 over the title track, narration minus music, with the 0.5 duck
  const worstNew = worstOld - toDecibels(VOICE.DUCK) + toDecibels(0.5);
  assert.ok(worstNew >= 6, 'the worst line is ' + worstNew.toFixed(1) + ' dB over the music');
  // The effects, measured the same way: the loudest over a narrated line was cs_stinger_light, rung with the first
  // line of cs_colossus_phase2, 10.0 dB over the narration with nothing lowered.
  const worstEffect = 10.0 + toDecibels(VOICE.EFFECTS);
  assert.ok(worstEffect <= -6, 'the loudest effect is ' + (-worstEffect).toFixed(1) + ' dB under the narration');
  assert.equal(Options.get('voice'), 0.8);
  assert.equal(Options.get('music'), 0.6);
  assert.equal(Options.get('master'), 0.8);
});

// =============================================================== ambience
test('ambience: one bed at a time, cross-faded; tick while it plays; stop(t) at the end of the fade', () => {
  fresh();
  /** @type {string[]} */
  const log = [];
  /** @type {(name: string) => AmbienceDefinition} */
  const bed = (name) => ({
    build(audioContext, out) {
      log.push(name + ' build');
      const node = audioContext.createGain();
      node.connect(out);
      return {
        tick() {
          log.push(name + ' tick');
        },
        stop(time) {
          log.push(name + ' stop ' + time.toFixed(2));
        },
      };
    },
  });
  defineAmbience('forest', bed('forest'));
  defineAmbience('cave', bed('cave'));
  defineAmbience('zz_kernel_x', {
    build() {
      return { stop() {} };
    },
  });
  Ambience.set('forest');
  assert.equal(Ambience.current, 'forest');
  assert.deepEqual(log, [], 'nothing before the first gesture');
  AudioSystem.init();
  gesture();
  const audioContext = fake(AudioSystem.audioContext);
  assert.deepEqual(log, ['forest build'], 'the bed asked for earlier starts at the unlock');
  assert.ok(audioContext);
  const duckGain = audioContext.nodesOf('gain').find((node) => node.to(buses().ambience));
  assert.ok(duckGain, "the beds' duck feeds the ambience bus");
  assert.equal(duckGain.gain.at(0), 1, 'and is open');
  const bedGain = audioContext.nodesOf('gain').find((node) => node.to(duckGain));
  assert.ok(bedGain, "each bed's gain feeds the duck");
  assert.equal(bedGain.gain.at(0), 0);
  assert.equal(bedGain.gain.at(2), 1);
  Ambience.update();
  assert.deepEqual(log.splice(0), ['forest build', 'forest tick']);
  Ambience.set('forest');
  assert.equal(Ambience.beds, 1, 'the same id does nothing');
  audioContext.currentTime = 10;
  Ambience.set('cave', 2);
  assert.deepEqual(log.splice(0), ['forest stop 12.03', 'cave build']);
  assert.equal(bedGain.gain.at(10), 1);
  assert.ok(bedGain.gain.at(11) < 0.6 && bedGain.gain.at(11) > 0.4);
  assert.equal(bedGain.gain.at(12.02), 0);
  Ambience.update();
  assert.deepEqual(log.splice(0), ['cave tick'], 'the bed that is leaving is not ticked');
  assert.equal(Ambience.beds, 2);
  audioContext.currentTime = 12.1;
  Ambience.update();
  assert.equal(Ambience.beds, 1);
  assert.equal(bedGain.live, false);
  Ambience.set('none', 0.5);
  assert.equal(Ambience.current, 'none');
  audioContext.currentTime = 13;
  Ambience.update();
  assert.equal(Ambience.beds, 0);
  Ambience.set(null);
  Ambience.set('zz_kernel_x');
  assert.equal(Ambience.current, 'zz_kernel_x', 'a registered sample id is accepted');
  Ambience.set('swamp');
  Ambience.set('zz_nope');
  Ambience.set(/** @type {string} */ (/** @type {unknown} */ (4))); // a number, as an untyped caller could pass
  assert.equal(Ambience.current, 'zz_kernel_x');
  assert.equal(errors().length, 3);
  Ambience.set('village');
  assert.deepEqual(
    Log.missingList.slice(),
    ['ambience:village'],
    'a listed id with no bed is silence, and is recorded',
  );
  for (const id of AMBIENCE_IDS) Ambience.set(id, 0);
  assert.equal(errors().length, 3);
});

test('ambience: a bed that throws or returns no stop() is logged and silent', () => {
  fresh();
  const audioContext = newContext(),
    out = audioContext.createGain();
  const player = makeAmbiencePlayer(audioContext, out);
  assert.equal(
    player.set(
      {
        build() {
          throw new Error('no bed');
        },
      },
      1,
      0,
    ),
    null,
  );
  assert.equal(
    player.set(
      {
        build() {
          return /** @type {AmbienceHandle} */ ({}); // a handle with no stop
        },
      },
      1,
      0,
    ),
    null,
  );
  assert.equal(player.set(null, 1, 0), null);
  assert.equal(player.active, 0);
  const duckGains = audioContext.nodesOf('gain').filter((node) => node.to(out));
  assert.equal(duckGains.length, 1, "only the beds' duck reaches out");
  assert.equal(audioContext.nodesOf('gain').filter((node) => node.to(duckGains[0])).length, 0, 'no bed is left');
  let ticks = 0;
  player.set(
    {
      build() {
        return {
          stop() {},
          tick() {
            ticks++;
            throw new Error('tick');
          },
        };
      },
    },
    0,
    0,
  );
  player.tick(1);
  player.tick(2);
  player.tick(3);
  assert.equal(ticks, 1, 'a tick that throws is not called again');
  assert.equal(errors().length, 3);
});

// =============================================================== the samples and the id table
test('samples: each zz_kernel_ file registers, passes its check, and builds on a context', async () => {
  fresh();
  await import('../../src/audio/sfx/zz_kernel_sfx.js');
  await import('../../src/audio/instruments/zz_kernel_inst.js');
  await import('../../src/audio/tracks/zz_kernel_track.js');
  await import('../../src/audio/ambience/zz_kernel_amb.js');
  assert.deepEqual(Registry.ids('sfx'), ['zz_kernel_chime', 'zz_kernel_hit']);
  assert.deepEqual(Registry.ids('instrument'), ['zz_kernel_pluck', 'zz_kernel_sine']);
  assert.deepEqual(Registry.ids('track'), ['zz_kernel_track']);
  assert.deepEqual(Registry.ids('ambience'), ['zz_kernel_amb']);
  for (const id of Registry.ids('sfx')) assert.deepEqual(Sfx.check(Registry.get('sfx', id)), [], id);
  const track = Registry.get('track', 'zz_kernel_track');
  assert.ok(track);
  assert.deepEqual(checkTrack(track), []);
  for (const voice of track.voices) assert.ok(Registry.has('instrument', voice.instrument), voice.instrument);
  AudioSystem.init();
  gesture();
  const audioContext = fake(AudioSystem.audioContext);
  Sfx.play('zz_kernel_hit');
  Sfx.play('zz_kernel_chime', { x: 0, y: 0 });
  assert.equal(Sfx.count, 2);
  Options.set('musicSource', 'synth');
  Music.play('zz_kernel_track', { fade: 0 });
  assert.equal(Music.source('zz_kernel_track'), 'synth');
  for (let time = 0; time < 12; time += 0.1) {
    assert.ok(audioContext);
    audioContext.currentTime = time;
    Music.update();
  }
  assert.ok(audioContext);
  assert.ok(audioContext.nodesOf('osc').length > 40, 'the track schedules notes through its instruments');
  Ambience.set('zz_kernel_amb', 0);
  for (let time = 12; time < 30; time += 0.1) {
    audioContext.currentTime = time;
    Ambience.update();
  }
  assert.equal(Ambience.beds, 1);
  Ambience.set('none', 0);
  assert.deepEqual(errors(), []);
  assert.deepEqual(Log.missingList.slice(), []);
  assert.equal(FakeAudio.all.length, 0, 'a sample track never looks for a file');
});

test('the sound-effect table of ARCHITECTURE 3.10 reads as one list without repeats; no sample id is in it', () => {
  const { ids, groups } = sfxIds();
  assert.equal(ids.length, 191);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(Object.keys(groups), [
    'UI',
    'Hero',
    'Combat',
    'Enemies',
    'Pickups',
    'World',
    'Bosses',
    'Story',
    'Ring',
  ]);
  for (const id of ids) assert.ok(/^[a-z0-9_]+$/.test(id) && !id.startsWith('zz_'), id);
});
