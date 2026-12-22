// Sound effects and ambience beds, in Node against a small fake context that records every node.
// What the sounds actually put out is measured in the browser by tests/e2e/audio.sfx*.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AMBIENCE_IDS } from '../../src/core/const.js';
import { Registry } from '../../src/core/registry.js';
import { Log } from '../../src/core/errors.js';
import { Sfx } from '../../src/audio/sfx.js';
import { sfxIds } from './kernel.audio-ids.mjs';
import { DESIGN, TIERS, FREQUENT, FAMILIES } from './audio.sfx-design.mjs';

Log.quiet = true;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SFX_DIR = path.join(ROOT, 'src/audio/sfx'),
  AMBIENCE_DIR = path.join(ROOT, 'src/audio/ambience');
const mine = (/** @type {string} */ dir) =>
  fs.readdirSync(dir).filter((file) => file.endsWith('.js') && !file.startsWith('zz_') && !file.endsWith('.debug.js'));
for (const file of mine(SFX_DIR)) await import('../../src/audio/sfx/' + file);
for (const file of mine(AMBIENCE_DIR)) await import('../../src/audio/ambience/' + file);

// ---- A fake context: nodes, params with their automation, start and stop times.
class Param {
  /** @param {number} value the value before any automation */
  constructor(value) {
    this.value = value;
    /** @type {[string, number, number][]} each call: its kind (set, lin, exp, tgt), value and time */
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
    assert.ok(value > 0, 'an exponential ramp to ' + value);
    this.events.push(['exp', value, time]);
    return this;
  }
  /**
   * @param {number} value the target
   * @param {number} time when the approach starts
   * @returns {this} the parameter
   */
  setTargetAtTime(value, time) {
    this.events.push(['tgt', value, time]);
    return this;
  }
  cancelScheduledValues() {
    return this;
  }
}
/**
 * A node the fake context made, as a test reads it back: with the members of every kind (a test reads only those of
 * the kind it looks at), and a source's start and stop times.
 * @typedef {FakeNode & { t0: number | null, t1: number | null, gain: Param, frequency: Param, Q: Param, pan: Param,
 *   playbackRate: Param }} Made
 */
class FakeNode {
  /**
   * @param {FakeContext} audioContext the context that makes it
   * @param {string} kind what it is (gain, osc, buf, biquad, pan, dest)
   */
  constructor(audioContext, kind) {
    this.context = audioContext;
    this.kind = kind;
    /** @type {unknown[]} */
    this.outs = [];
    /** @type {FakeNode} */
    const node = this;
    audioContext.nodes.push(/** @type {Made} */ (node)); // the create methods add the members of its kind
  }
  /**
   * @template T
   * @param {T} destination the node or parameter it feeds
   * @returns {T} destination
   */
  connect(destination) {
    this.outs.push(destination);
    return destination;
  }
  disconnect() {
    this.outs.length = 0;
  }
}
class FakeContext {
  constructor() {
    /** @type {Made[]} */
    this.nodes = [];
    this.currentTime = 0;
    this.sampleRate = 48000;
    this.destination = new FakeNode(this, 'dest');
  }
  /**
   * @param {string} kind osc or buf
   * @returns {FakeNode & { t0: number | null, t1: number | null, start: (time: number) => void,
   *   stop: (time: number) => void }} a source that records when it starts and stops
   */
  src(kind) {
    const node = Object.assign(new FakeNode(this, kind), {
      t0: /** @type {number | null} */ (null),
      t1: /** @type {number | null} */ (null),
    });
    return Object.assign(node, {
      start: (/** @type {number} */ time) => {
        node.t0 = time;
      },
      stop: (/** @type {number} */ time) => {
        node.t1 = time;
      },
    });
  }
  createGain() {
    return Object.assign(new FakeNode(this, 'gain'), { gain: new Param(1) });
  }
  createOscillator() {
    return Object.assign(this.src('osc'), { frequency: new Param(440), type: 'sine' });
  }
  createBufferSource() {
    return Object.assign(this.src('buf'), { buffer: null, loop: false, playbackRate: new Param(1) });
  }
  createBiquadFilter() {
    return Object.assign(new FakeNode(this, 'biquad'), {
      frequency: new Param(350),
      Q: new Param(1),
      gain: new Param(0),
      type: 'lowpass',
    });
  }
  createStereoPanner() {
    return Object.assign(new FakeNode(this, 'pan'), { pan: new Param(0) });
  }
  /**
   * @param {number} channelCount the channels
   * @param {number} len the length in samples
   * @param {number} rate the sample rate
   * @returns {{ length: number, sampleRate: number, getChannelData: (channel: number) => Float32Array }} the buffer
   */
  createBuffer(channelCount, len, rate) {
    /** @type {Float32Array[]} */
    const channels = [];
    for (let i = 0; i < channelCount; i++) channels.push(new Float32Array(len));
    return { length: len, sampleRate: rate, getChannelData: (channel) => channels[channel] };
  }
  sources() {
    return this.nodes.filter((node) => node.kind === 'osc' || node.kind === 'buf');
  }
}
/**
 * A fake context where a recipe wants a real one. The fake has only the members the recipes call; the tests also read
 * what it recorded (`nodes`, `sources`) and move its clock (`currentTime`).
 * @typedef {BaseAudioContext & FakeContext} TestContext
 */
/**
 * A new fake context, typed as the context it stands in for.
 * @returns {TestContext} the context
 */
function newContext() {
  return /** @type {TestContext} */ (/** @type {unknown} */ (new FakeContext()));
}
/** @type {(pitch: number, seed: number) => { pitch: number, random: () => number }} */
const makePlayParams = (pitch, seed) => {
  let seedState = seed >>> 0 || 1;
  return {
    pitch,
    random() {
      seedState = (Math.imul(seedState, 1664525) + 1013904223) >>> 0;
      return seedState / 4294967296;
    },
  };
};

test('every sound-effect id of ARCHITECTURE 3.10 is defined, and nothing else', () => {
  const { ids } = sfxIds();
  assert.equal(ids.length, 191);
  assert.deepEqual(Object.keys(DESIGN).sort(), ids.slice().sort(), 'the design table covers exactly the ids of 3.10');
  for (const id of ids) assert.ok(Registry.has('sfx', id), id + ' is not defined');
  const extra = Registry.ids('sfx').filter((id) => !id.startsWith('zz_') && !ids.includes(id));
  assert.deepEqual(extra, [], 'defined but not in 3.10');
});

test('the design table is well formed', () => {
  for (const [id, row] of Object.entries(DESIGN)) {
    assert.ok(FAMILIES.includes(row[0]), id + ' family');
    assert.ok(TIERS[row[1]], id + ' tier');
    assert.ok(typeof row[3] === 'string' && row[3].length > 10 && row[3].length < 140, id + ' design line');
  }
  for (const id of FREQUENT) assert.ok(DESIGN[id], id);
  for (const family of FAMILIES) {
    assert.ok(
      Object.values(DESIGN).some((row) => row[0] === family),
      family + ' is empty',
    );
  }
});

test('every definition passes the kernel field checks; frequent ones vary their pitch', () => {
  for (const id of Object.keys(DESIGN)) assert.deepEqual(Sfx.check(Registry.get('sfx', id)), [], id);
  for (const id of FREQUENT) {
    const sfxDefinition = Registry.get('sfx', id);
    assert.ok(sfxDefinition, id + ' is registered');
    assert.ok(
      sfxDefinition.pitchVariation !== undefined && sfxDefinition.pitchVariation >= 0.05,
      id + ' pitchVariation ' + sfxDefinition.pitchVariation,
    );
    assert.ok(
      sfxDefinition.maxVoices !== undefined && sfxDefinition.maxVoices >= 3,
      id + ' maxVoices ' + sfxDefinition.maxVoices,
    );
  }
});

test('every build() returns its length, stops every source it starts, and starts nothing before t', () => {
  for (const id of Object.keys(DESIGN)) {
    for (const [pitch, seed] of [
      [1, 1],
      [0.92, 77],
      [1.08, 9001],
    ]) {
      const audioContext = newContext(),
        out = audioContext.createGain(),
        startTime = 3.5;
      const sfxDefinition = Registry.get('sfx', id);
      assert.ok(sfxDefinition, id + ' is registered');
      const duration = sfxDefinition.build(audioContext, out, startTime, makePlayParams(pitch, seed));
      assert.ok(
        typeof duration === 'number' && duration > 0 && duration <= TIERS[DESIGN[id][1]].maxDuration,
        id + ' length ' + duration,
      );
      const sources = audioContext.sources();
      assert.ok(sources.length > 0, id + ' makes no sound source');
      for (const source of sources) {
        assert.ok(
          source.t0 !== null && source.t0 >= startTime - 1e-9,
          id + ': a ' + source.kind + ' starts at ' + source.t0,
        );
        assert.ok(
          source.t1 !== null && source.t1 <= startTime + duration + 0.05,
          id + ': a ' + source.kind + ' stops at ' + source.t1 + ', after the length ' + duration,
        );
      }
      // Every volume envelope (a gain automated from 0) ends at 0.
      for (const gain of audioContext.nodes.filter(
        (node) => node.kind === 'gain' && node.gain.events.length && node.gain.events[0][1] === 0,
      )) {
        const last = gain.gain.events[gain.gain.events.length - 1];
        assert.equal(last[1], 0, id + ': an envelope ends at ' + last[1]);
      }
    }
  }
});

test('the recipes use only the time they are given and the per-play random numbers', () => {
  for (const file of mine(SFX_DIR).concat(mine(AMBIENCE_DIR).map((name) => '../ambience/' + name))) {
    const text = fs.readFileSync(path.join(SFX_DIR, file), 'utf8');
    assert.ok(!/Math\.random|Rng\.(game|fx)/.test(text), file + ' uses a random source it must not');
    if (!file.startsWith('../')) {
      assert.ok(!/currentTime/.test(text), file + ' reads the context time; build() must use t');
    }
  }
});

test('every ambience id has a bed that starts, ticks sparsely and stops every source', () => {
  for (const id of AMBIENCE_IDS) {
    if (id === 'none') continue;
    const definition = Registry.get('ambience', id);
    assert.ok(definition && typeof definition.build === 'function', id + ' has no bed');
    const audioContext = newContext(),
      out = audioContext.createGain();
    audioContext.currentTime = 2;
    const handle = definition.build(audioContext, out);
    assert.equal(typeof handle.stop, 'function');
    assert.ok(typeof handle.tick === 'function', id + ': the bed has no tick');
    const base = audioContext.nodes.length;
    let busy = 0,
      ticks = 0;
    for (let time = 2; time < 62; time += 1 / 60) {
      const nodeCount = audioContext.nodes.length;
      handle.tick(time);
      handle.tick(time);
      ticks++;
      if (audioContext.nodes.length > nodeCount) busy++;
    }
    assert.ok(audioContext.nodes.length > base, id + ': no one-shot in a minute');
    assert.ok(busy / ticks < 0.05, id + ': ' + busy + ' of ' + ticks + ' ticks made nodes');
    const continuing = audioContext.sources().filter((source) => source.t1 === null);
    handle.stop(70);
    for (const source of continuing) {
      assert.equal(source.t1, 70, id + ': a ' + source.kind + ' of the bed is not stopped');
    }
    // A long stall (hidden page) does not make the bed catch up.
    const nodeCount = audioContext.nodes.length;
    handle.tick(400);
    assert.ok(
      audioContext.nodes.length - nodeCount < 40,
      id + ': ' + (audioContext.nodes.length - nodeCount) + ' nodes after a stall',
    );
  }
});
