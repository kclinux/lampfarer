// Sound effect player. ARCHITECTURE 3.10. Every effect is synthesized by its build() at play time.
// Limits: `maxVoices` per id (the oldest of that id makes way), 24 voices in all (the quietest, then
// oldest, makes way), `cooldown` seconds between two plays of one id.
// Each play draws exactly one number from Rng.fx, whether or not the sound is heard, so the cosmetic
// stream does not depend on audio timing. p.random() inside build() runs on a seed made from that number.
// All the effects can be ducked as a whole (Sfx.duck, after the sfx bus): the narrator lowers them while a line is
// heard (voice.js).
import { Registry } from '../core/registry.js';
import { Rng } from '../core/rng.js';
import { Log, messageOf } from '../core/errors.js';
import { clamp, clampedNumber } from '../core/mathx.js';
import { Platform } from '../core/platform/platform.js';
import { AudioSystem, hook, makeRamp } from './engine.js';

/** The player's limits, the defaults of defineSfx, and the numbers of the pan and the distance fade. */
export const SFX = Object.freeze({
  MAX_VOICES: 24, // voices in all
  MAX_DURATION: 12, // the longest length a build() may return, in seconds
  // Defaults of defineSfx:
  volume: 1,
  pitchVariation: 0.06,
  cooldown: 0.03,
  maxVoices: 4,
  reverb: 0.15,
  PAN_WIDTH: 600, // px left or right of the listener for the full pan
  PAN_MAX: 0.7, // the full pan (1 would be one speaker only)
  // Distance fade: full volume inside NEAR px, FAR_VOLUME beyond FAR px.
  NEAR: 300,
  FAR: 1000,
  FAR_VOLUME: 0.15,
  STEAL_FADE: 0.02, // seconds a voice takes to fade out when it makes way
});

const RECORDS = 40; // 24 playing, the rest fading out after they made way
/**
 * A sound effect definition (ARCHITECTURE 3.10, defineSfx).
 * @typedef {object} SfxDefinition
 * @property {(audioCtx: BaseAudioContext, out: AudioNode, time: number,
 *   play: { pitch: number, random: () => number }) => unknown} build creates and schedules the nodes from `time`,
 *   connected to out, and returns the length in seconds; the player checks it, and drops the voice of a build that
 *   returns anything else
 * @property {number} [volume] base volume, 0 to 1
 * @property {number} [pitchVariation] random pitch per play, plus or minus this fraction
 * @property {number} [cooldown] seconds before the same id may play again
 * @property {number} [maxVoices] of this id at once
 * @property {number} [reverb] the reverb send, 0 to 1
 */
/**
 * One voice of the player, or the record an offline tool hands sfxVoice.
 * @typedef {{ gain: GainNode | null, pan: StereoPannerNode | null, send: GainNode | null }} VoiceNodes
 */
/** @type {(VoiceNodes & { used: boolean, dying: boolean, id: string, t0: number, end: number, volume: number })[]} */
const records = [];
/** @typedef {(typeof records)[number]} SfxRecord */
for (let i = 0; i < RECORDS; i++) {
  records.push({ used: false, dying: false, id: '', t0: 0, end: 0, volume: 0, gain: null, pan: null, send: null });
}
const lastStart = new Map(); // id -> start time of the last play
const badDefinitions = new Set();
const duckJs = makeRamp([]); // the duck asked for, on the platform clock, so a context made later starts at it

let lastError = '';
let randomState = 1;
const play = {
  pitch: 1,
  random() {
    // mulberry32 on the per-play seed
    randomState = (randomState + 0x6d2b79f5) >>> 0;
    let mix = randomState;
    mix = Math.imul(mix ^ (mix >>> 15), mix | 1);
    mix ^= mix + Math.imul(mix ^ (mix >>> 7), mix | 61);
    return ((mix ^ (mix >>> 14)) >>> 0) / 4294967296;
  },
};

/**
 * Disconnects a voice and marks it free.
 * @param {SfxRecord} record the voice
 */
function drop(record) {
  if (record.gain) record.gain.disconnect();
  if (record.pan) record.pan.disconnect();
  if (record.send) record.send.disconnect();
  record.used = false;
  record.dying = false;
  record.gain = null;
  record.pan = null;
  record.send = null;
}
/**
 * Frees the voices whose sound has ended.
 * @param {number} now the context time
 */
function sweep(now) {
  for (let i = 0; i < RECORDS; i++) {
    const record = records[i];
    if (record.used && record.end <= now) drop(record);
  }
}
/**
 * Fades a voice out quickly so its record can be reused.
 * @param {SfxRecord} record the voice
 * @param {number} now the context time
 */
function steal(record, now) {
  if (!record.gain) return; // a voice in use always has its gain
  const param = record.gain.gain;
  param.cancelScheduledValues(now);
  param.setValueAtTime(record.volume, now);
  param.linearRampToValueAtTime(0, now + SFX.STEAL_FADE);
  record.dying = true;
  record.end = now + SFX.STEAL_FADE + 0.02;
}
function freeRecord() {
  /** @type {SfxRecord | null} */
  let dying = null;
  for (let i = 0; i < RECORDS; i++) {
    const record = records[i];
    if (!record.used) return record;
    if (record.dying && (!dying || record.end < dying.end)) dying = record;
  }
  if (dying) {
    drop(dying);
    return dying;
  }
  return null;
}

/**
 * Builds one voice of `definition` on any context: gain -> (pan) -> bus, with the reverb send. Fills nodes.gain,
 * nodes.pan, nodes.send. The live player and the offline measuring tools both come through here. When build()
 * throws or returns a bad length, the voice is disconnected and sfxError() says why.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} bus the sound-effect bus
 * @param {AudioNode|null} send the reverb send, or null for none
 * @param {SfxDefinition} definition a defineSfx definition
 * @param {number} time the start time on the context's clock
 * @param {number} volume the voice's level
 * @param {number} pan -1 left .. 1 right
 * @param {number} pitch the pitch factor, passed to build() as p.pitch
 * @param {number} seed the seed of p.random()
 * @param {Partial<VoiceNodes>} nodes the voice record whose gain, pan and send it sets
 * @returns {number} the length in seconds, or 0 when build() failed
 */
export function sfxVoice(audioCtx, bus, send, definition, time, volume, pan, pitch, seed, nodes) {
  const gain = audioCtx.createGain();
  gain.gain.value = volume;
  let tail = /** @type {AudioNode} */ (gain);
  /** @type {StereoPannerNode | null} */
  let panner = null;
  /** @type {GainNode | null} */
  let sendGain = null;
  if (pan !== 0 && audioCtx.createStereoPanner) {
    panner = audioCtx.createStereoPanner();
    panner.pan.value = pan;
    gain.connect(panner);
    tail = panner;
  }
  tail.connect(bus);
  const reverb = clampedNumber(definition.reverb, SFX.reverb, 0, 1);
  if (reverb > 0 && send) {
    sendGain = audioCtx.createGain();
    sendGain.gain.value = reverb;
    tail.connect(sendGain);
    sendGain.connect(send);
  }
  nodes.gain = gain;
  nodes.pan = panner;
  nodes.send = sendGain;
  play.pitch = pitch;
  randomState = seed >>> 0 || 1;
  let duration;
  lastError = '';
  try {
    duration = definition.build(audioCtx, gain, time, play);
  } catch (error) {
    lastError = 'build() threw: ' + messageOf(error);
    duration = 0;
  }
  if (!(typeof duration === 'number' && duration > 0 && duration <= SFX.MAX_DURATION)) {
    if (!lastError) lastError = 'build() must return its length in seconds (above 0, at most ' + SFX.MAX_DURATION + ')';
    gain.disconnect();
    if (panner) panner.disconnect();
    if (sendGain) sendGain.disconnect();
    nodes.gain = null;
    nodes.pan = null;
    nodes.send = null;
    return 0;
  }
  return duration;
}

/**
 * Why the last sfxVoice call returned 0.
 * @returns {string} the reason, or '' when it did not fail
 */
export function sfxError() {
  return lastError;
}

/**
 * The pitch factor of one play: base pitch times 1 +- pitchVariation.
 * @param {SfxDefinition} definition a defineSfx definition (its pitchVariation, or SFX.pitchVariation)
 * @param {number} base the base pitch factor
 * @param {number} roll a number in [0, 1)
 * @returns {number} the pitch factor
 */
export function sfxPitch(definition, base, roll) {
  return base * (1 + (roll * 2 - 1) * clampedNumber(definition.pitchVariation, SFX.pitchVariation, 0, 0.5));
}

/** The live sound-effect player. */
export const Sfx = {
  /**
   * Plays an effect. Safe to call at any time. Before the first input gesture, and while the page is hidden, the
   * sound is dropped. An unknown id is logged as missing.
   * @param {string} id the effect's registry id
   * @param {{ x?: number, y?: number, volume?: number, pitch?: number, delay?: number }} [options] x, y in world px
   *   (pans and fades with distance from the listener); volume 1, pitch 1 and delay 0 by default
   * @returns {void}
   */
  play(id, options) {
    const definition = Registry.get('sfx', id);
    if (!definition || typeof definition.build !== 'function') {
      Log.missing('sfx', id);
      return;
    }
    const roll = Rng.fx.next();
    const audioCtx = AudioSystem.audioContext,
      bus = AudioSystem.bus; // set with the context
    if (!audioCtx || !bus || !AudioSystem.ready()) return;
    const now = audioCtx.currentTime;
    sweep(now);
    let volume = clampedNumber(definition.volume, SFX.volume, 0, 1),
      pitch = 1,
      delay = 0,
      pan = 0;
    if (options) {
      volume *= clampedNumber(options.volume, 1, 0, 4);
      pitch = clampedNumber(options.pitch, 1, 0.05, 8);
      delay = clampedNumber(options.delay, 0, 0, 10);
      const listener = AudioSystem.listener;
      if (listener.on && typeof options.x === 'number' && typeof options.y === 'number') {
        const dx = options.x - listener.x,
          dy = options.y - listener.y,
          distance = Math.sqrt(dx * dx + dy * dy);
        pan = clamp(dx / SFX.PAN_WIDTH, -1, 1) * SFX.PAN_MAX;
        const far = clamp((distance - SFX.NEAR) / (SFX.FAR - SFX.NEAR), 0, 1);
        volume *= 1 - (1 - SFX.FAR_VOLUME) * far * far * (3 - 2 * far);
      }
    }
    if (!(volume > 0.0005)) return;
    const time = now + delay;
    const last = lastStart.get(id);
    if (last !== undefined && Math.abs(time - last) < clampedNumber(definition.cooldown, SFX.cooldown, 0, 10)) return;
    // Room for it: per id first, then the cap for everything.
    const maxId = clampedNumber(definition.maxVoices, SFX.maxVoices, 1, SFX.MAX_VOICES);
    let live = 0,
      same = 0;
    /** @type {SfxRecord | null} */
    let oldestSame = null;
    /** @type {SfxRecord | null} */
    let victim = null;
    for (let i = 0; i < RECORDS; i++) {
      const voice = records[i];
      if (!voice.used || voice.dying) continue;
      live++;
      if (voice.id === id) {
        same++;
        if (!oldestSame || voice.t0 < oldestSame.t0) oldestSame = voice;
      }
      if (
        !victim ||
        voice.volume < victim.volume - 1e-6 ||
        (Math.abs(voice.volume - victim.volume) <= 1e-6 && voice.t0 < victim.t0)
      ) {
        victim = voice;
      }
    }
    if (same >= maxId && oldestSame) {
      steal(oldestSame, now);
      live--;
      if (victim === oldestSame) victim = null;
    }
    if (live >= SFX.MAX_VOICES) {
      if (!victim) {
        // the quietest was the one that just made way: look again
        for (let i = 0; i < RECORDS; i++) {
          const voice = records[i];
          if (!voice.used || voice.dying) continue;
          if (
            !victim ||
            voice.volume < victim.volume - 1e-6 ||
            (Math.abs(voice.volume - victim.volume) <= 1e-6 && voice.t0 < victim.t0)
          ) {
            victim = voice;
          }
        }
      }
      if (victim) steal(victim, now);
    }
    const slot = freeRecord();
    if (!slot) return;
    const duration = sfxVoice(
      audioCtx,
      bus.sfx,
      AudioSystem.send ? AudioSystem.send.sfx : null,
      definition,
      time,
      volume,
      pan,
      sfxPitch(definition, pitch, roll),
      Math.floor(roll * 4294967296),
      slot,
    );
    if (duration === 0) {
      if (!badDefinitions.has(id)) {
        badDefinitions.add(id);
        Log.error('sfx "' + id + '": ' + lastError);
      }
      return;
    }
    slot.used = true;
    slot.dying = false;
    slot.id = id;
    slot.t0 = time;
    slot.volume = volume;
    slot.end = time + duration + 0.1;
    lastStart.set(id, time);
  },
  /**
   * Fades out everything that is playing (scene changes).
   * @returns {void}
   * @testSeam
   */
  stopAll() {
    const audioCtx = AudioSystem.audioContext;
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    for (let i = 0; i < RECORDS; i++) {
      const voice = records[i];
      if (voice.used && !voice.dying) steal(voice, now);
    }
  },
  /**
   * Moves the level of all the effects towards `amount` (the dry path and the reverb send alike), as Music.duck does
   * for the music; Sfx.duck(1) restores. The narrator lowers the effects while a line is heard (voice.js).
   * @param {number} amount the level, 0..1
   * @param {number} duration the seconds it takes
   * @returns {void}
   */
  duck(amount, duration) {
    duckJs.move(amount, duration, Platform.now());
    const audioCtx = AudioSystem.audioContext;
    if (AudioSystem.graph && audioCtx) AudioSystem.graph.effects.move(duckJs.to, duration, audioCtx.currentTime);
  },
  /**
   * The level of all the effects right now: 1, or less while they are ducked.
   * @returns {number} the level, 0..1
   */
  get level() {
    return duckJs.at(Platform.now());
  },
  /**
   * Voices playing now (not counting the ones fading out after they made way).
   * @returns {number} the count
   */
  get count() {
    let count = 0;
    for (let i = 0; i < RECORDS; i++) if (records[i].used && !records[i].dying) count++;
    return count;
  },
  /**
   * Voices of one effect playing now (not counting the ones fading out).
   * @param {string} id the effect's registry id
   * @returns {number} the count
   * @testSeam
   */
  countOf(id) {
    let count = 0;
    for (let i = 0; i < RECORDS; i++) if (records[i].used && !records[i].dying && records[i].id === id) count++;
    return count;
  },
  /**
   * For content unit tests: what is wrong with a defineSfx definition.
   * @param {Readonly<Record<string, unknown>> | null | undefined} definition the definition; nothing, as Registry.get
   *   gives for an unknown id, is a problem too
   * @returns {string[]} the problems; an empty list means it is fine
   */
  check(definition) {
    const bad = [];
    if (!definition || typeof definition !== 'object') return ['the definition is not an object'];
    if (typeof definition.build !== 'function') bad.push('build is not a function');
    /**
     * Notes a problem when a field is present and not a number in min..max.
     * @param {string} key the field
     * @param {number} min the lowest allowed
     * @param {number} max the highest allowed
     */
    const range = function (key, min, max) {
      if (
        definition[key] !== undefined &&
        !(typeof definition[key] === 'number' && definition[key] >= min && definition[key] <= max)
      ) {
        bad.push(key + ' must be a number from ' + min + ' to ' + max);
      }
    };
    range('volume', 0, 1);
    range('pitchVariation', 0, 0.5);
    range('cooldown', 0, 10);
    range('maxVoices', 1, SFX.MAX_VOICES);
    range('reverb', 0, 1);
    for (const key of Object.keys(definition)) {
      if (['volume', 'pitchVariation', 'cooldown', 'maxVoices', 'reverb', 'build'].indexOf(key) < 0) {
        bad.push('unknown field "' + key + '"');
      }
    }
    return bad;
  },
};

hook(function (kind) {
  if (kind === 'tick') {
    const audioCtx = AudioSystem.audioContext;
    if (audioCtx) sweep(audioCtx.currentTime);
  } else if (kind === 'unlock') {
    const audioCtx = AudioSystem.audioContext;
    if (AudioSystem.graph && audioCtx) AudioSystem.graph.effects.move(duckJs.to, 0, audioCtx.currentTime);
  } else if (kind === 'reset') {
    duckJs.move(1, 0, 0);
    for (let i = 0; i < RECORDS; i++) {
      const slot = records[i];
      slot.used = false;
      slot.dying = false;
      slot.gain = null;
      slot.pan = null;
      slot.send = null;
    }
    lastStart.clear();
    badDefinitions.clear();
  }
});
