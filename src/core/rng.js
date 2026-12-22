// Seeded random numbers (ARCHITECTURE 3.4), so every run can be repeated from its seed. DOM-free. Math.random is
// banned everywhere (ARCHITECTURE 0): play reads Rng.game, cosmetics Rng.fx, art generation Rng.generator(key).
import { TAU } from './mathx.js';

/**
 * The 32-bit FNV-1a hash of a string's UTF-16 code units.
 * @param {string} text the text
 * @returns {number} an unsigned 32-bit integer
 */
export function hashText(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * A seeded random number generator, as makeRng makes it.
 * @typedef {object} Random
 * @property {() => number} next a number in [0, 1)
 * @property {(count: number) => number} integer a whole number in 0..count-1 (0 when count <= 0)
 * @property {(min: number, max: number) => number} range a number in [min, max)
 * @property {<T>(items: ReadonlyArray<T>) => T | undefined} pick an element (undefined for an empty array)
 * @property {(probability: number) => boolean} chance true with the given probability
 * @property {() => number} sign -1 or 1
 * @property {() => number} angle an angle in [0, 2 PI)
 * @property {number} state the 32-bit state, to save and restore
 */

/**
 * A random number generator (mulberry32) from a seed. Every seed works, 0 too: each step adds an odd constant to the
 * state before mixing it, so the state runs through all 2^32 values whatever it starts at.
 * @param {number} seed the seed, taken as an unsigned 32-bit integer
 * @returns {Random} the generator
 */
export function makeRng(seed) {
  let state = seed >>> 0;
  /** @type {Random} */
  const rng = {
    next() {
      // mulberry32
      state = (state + 0x6d2b79f5) >>> 0;
      let mixed = state;
      mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    },
    integer(count) {
      return count > 0 ? Math.floor(rng.next() * count) : 0;
    },
    range(min, max) {
      return min + (max - min) * rng.next();
    },
    pick(items) {
      return items.length ? items[Math.floor(rng.next() * items.length)] : undefined;
    },
    chance(probability) {
      return rng.next() < probability;
    },
    sign() {
      return rng.next() < 0.5 ? -1 : 1;
    },
    angle() {
      return rng.next() * TAU;
    },
    get state() {
      return state;
    },
    set state(value) {
      state = value >>> 0;
    },
  };
  return rng;
}

/** The game's shared generators. */
export const Rng = {
  game: makeRng(1), // play-affecting
  fx: makeRng(0xc0ffee), // cosmetic only. Play code must never read it
  /**
   * A fresh generator for art generation, the same for the same key on every run.
   * @param {unknown} key the key, read as a string
   * @returns {ReturnType<typeof makeRng>} the generator
   */
  generator(key) {
    return makeRng(hashText(String(key)));
  },
  /**
   * Reseeds Rng.game on a room entry, so a room plays out the same from the same save and inputs.
   * @param {number} seed the game's seed (Game.rngSeed)
   * @param {string} roomId the room entered
   * @param {number} visit which entry of the room this is since Play.start, this one counted: 1 the first time
   */
  reseedGame(seed, roomId, visit) {
    Rng.game.state = (hashText(roomId + '#' + (visit | 0)) ^ (seed >>> 0)) >>> 0;
  },
};
