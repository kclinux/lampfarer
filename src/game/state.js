// The game state (ARCHITECTURE 5.1): one object, Game, that holds everything a save holds. In memory it uses Sets and
// Maps; the save file uses sorted arrays (ARCHITECTURE 5.2). DOM-free. Only the save module reads or writes saved text.

import { CLASS_IDS, BOON_IDS, DIFFICULTIES, START_ROOM, ATTRIBUTE_IDS, isOneOf } from '../core/const.js';
import { CLASS_BASE } from './stats.js';
import { Strings } from '../core/strings.js';
import { Cue } from '../core/cue.js';
import { Save } from './save.js';

/** @typedef {{ room: string, spawn: string }} Place a room and the spawn point in it */
/** @typedef {{ s: number, step: number, n: number }} QuestRecord a quest's state: s 0 locked, 1 active, 2 done */
/** @typedef {{ c: number, n: number, nb: number, h: number }} RoomRecord a room's saved stamps (ARCHITECTURE 5.3) */
/**
 * The hero's saved part of the state (ARCHITECTURE 5.1).
 * @typedef {object} HeroState
 * @property {string} name the hero's name
 * @property {string} cls the class id
 * @property {string} boon the boon id
 * @property {{ cloak: number, skin: number, hair: number, style: number }} look palette and style indexes
 * @property {number} level the level
 * @property {number} xp progress within the level
 * @property {{ might: number, vigor: number, swift: number, focus: number, luck: number }} attrs current values
 * @property {number} points unspent attribute points
 * @property {string[]} talents picked talent ids
 * @property {number} hearts heart upgrades found
 * @property {number} hp health, copied from the hero entity before a save
 * @property {number} aether aether, copied from the hero entity before a save
 */
/**
 * The game state (ARCHITECTURE 5.1). Every field is listed; nothing else exists.
 * @typedef {object} GameState
 * @property {number} v the save format version, 1
 * @property {HeroState} hero the hero
 * @property {{ focus: number, mantle: number, greaves: number, lantern: number }} gear levels, 1 to 5
 * @property {{ glim: number, resin: number, glass: number, ore: number, core: number,
 *   keys: Record<string, number> }} res resources, and small keys by region id
 * @property {{ kindle: boolean, windstep: boolean, prism: boolean }} relics the relics found
 * @property {{ root: boolean, glass: boolean, cinder: boolean }} kindlings the kindlings lit
 * @property {Place} pos where a load puts the hero
 * @property {Place} respawn the last Waystone used
 * @property {Set<string>} waystones room ids of the found Waystones
 * @property {Set<string>} flags every flag set
 * @property {Map<string, QuestRecord>} quests quest id to its state
 * @property {Set<string>} codex unlocked codex entries
 * @property {Set<string>} moths found lantern-moths
 * @property {Map<string, RoomRecord>} rooms room id to its stamps
 * @property {number} hubVisits returns to Hearthglade
 * @property {{ best: number, wins: number }} ring Ember Ring: best tier won, total wins
 * @property {{ time: number, deaths: number, kills: number }} tally play time in seconds and counters
 * @property {string} difficulty the difficulty id
 * @property {number} rngSeed the seed of Rng.game
 * @property {{ savedAt: number, kind: string, build: string }} meta shown in slot summaries only
 * @property {number} slot the active slot; not saved
 */

/**
 * A fresh state with every field at its start value.
 * @returns {GameState} a new state object in the shape of ARCHITECTURE 5.1
 */
function blank() {
  return {
    v: 1,
    hero: {
      name: 'Warden',
      cls: 'emberwright',
      boon: 'kindled_heart',
      look: { cloak: 0, skin: 0, hair: 0, style: 0 },
      level: 1,
      xp: 0,
      attrs: { might: 0, vigor: 0, swift: 0, focus: 0, luck: 0 },
      points: 0,
      talents: [],
      hearts: 0,
      hp: 1,
      aether: 100,
    },
    gear: { focus: 1, mantle: 1, greaves: 1, lantern: 1 },
    res: {
      glim: 0,
      resin: 0,
      glass: 0,
      ore: 0,
      core: 0,
      keys: { hearthglade: 0, thornwood: 0, glimmerdeep: 0, cinderforge: 0, hollow: 0 },
    },
    relics: { kindle: false, windstep: false, prism: false },
    kindlings: { root: false, glass: false, cinder: false },
    pos: { room: START_ROOM, spawn: 'default' },
    respawn: { room: START_ROOM, spawn: 'default' },
    waystones: new Set(),
    flags: new Set(),
    quests: new Map(),
    codex: new Set(),
    moths: new Set(),
    rooms: new Map(),
    hubVisits: 0,
    ring: { best: 0, wins: 0 },
    tally: { time: 0, deaths: 0, kills: 0 },
    difficulty: 'adventure',
    rngSeed: 1,
    meta: { savedAt: 0, kind: 'auto', build: '' },
    slot: 0,
  };
}

// How many choices each look field has (ARCHITECTURE 5.2: cloak 0..7, skin 0..5, hair 0..7, style 0..5).
const LOOK_COUNT = { cloak: 8, skin: 6, hair: 8, style: 6 };

/**
 * The one live game state. Its identity never changes: State.install copies fields into it.
 * @type {GameState}
 */
export const Game = blank();

/** What changes the game state as a whole: a new game, an installed save, the change counter. */
export const State = {
  rev: 0, // goes up whenever something saved changed. Save compares it with the last write
  active: false, // true while a game is in play
  /** Marks the state as changed (the save's "dirty" test reads `rev`). */
  touch() {
    State.rev++;
  },
  blank,
  /**
   * Replaces every field of Game with the fields of `next`; a field `next` lacks gets its start value.
   * @param {Partial<GameState>} next a full state object, as blank() makes or the save module's toState gives
   */
  install(next) {
    // The three states by field name, for the copy below, which treats every field alike.
    /** @type {Record<string, unknown>} */
    const game = Game;
    /** @type {Readonly<Record<string, unknown>>} */
    const from = next;
    /** @type {Readonly<Record<string, unknown>>} */
    const blankState = blank();
    for (const key of Object.keys(blankState)) {
      game[key] = Object.prototype.hasOwnProperty.call(from, key) ? from[key] : blankState[key];
    }
    State.rev++;
  },
  /**
   * Starts a fresh game in Game. A value that is missing or not allowed falls back to its default.
   * @param {{ name?: string, cls?: string, boon?: string, attrs?: Record<string, number>,
   *   look?: Record<string, number>, difficulty?: string, seed?: number, slot?: number }} [options] the choices made
   *   on the creation screen; `attrs` are the points added to the class's start values (4 at most in all)
   * @returns {GameState} Game
   */
  newGame(options) {
    const settings = options || {},
      game = blank();
    const heroState = game.hero;
    // The name is trimmed before the test, as the save module trims it (ARCHITECTURE 5.2): a name the save would have
    // to repair would make a game that can never be saved.
    const name = typeof settings.name === 'string' && settings.name.length <= 64 ? settings.name.trim() : '';
    if (Save.nameOk(name)) heroState.name = name; // the rule itself lives in the save module, once
    if (settings.cls !== undefined && isOneOf(CLASS_IDS, settings.cls)) heroState.cls = settings.cls;
    if (settings.boon !== undefined && isOneOf(BOON_IDS, settings.boon)) heroState.boon = settings.boon;
    const base = CLASS_BASE[heroState.cls].attributes;
    /** @type {Record<string, number>} the attributes by id */
    const attributes = heroState.attrs;
    let free = 4;
    for (let i = 0; i < ATTRIBUTE_IDS.length; i++) {
      const attribute = ATTRIBUTE_IDS[i];
      let add =
        settings.attrs && Number.isInteger(settings.attrs[attribute]) && settings.attrs[attribute] > 0
          ? settings.attrs[attribute]
          : 0;
      if (add > free) add = free;
      free -= add;
      attributes[attribute] = Math.min(12, base[attribute] + add);
    }
    heroState.points = free;
    if (settings.look) {
      for (const part of /** @type {const} */ (['cloak', 'skin', 'hair', 'style'])) {
        if (
          Number.isInteger(settings.look[part]) &&
          settings.look[part] >= 0 &&
          settings.look[part] < LOOK_COUNT[part]
        ) {
          heroState.look[part] = settings.look[part];
        }
      }
    }
    if (settings.difficulty !== undefined && isOneOf(DIFFICULTIES, settings.difficulty)) {
      game.difficulty = settings.difficulty;
    }
    game.rngSeed = typeof settings.seed === 'number' && Number.isInteger(settings.seed) ? settings.seed >>> 0 : 1;
    game.slot = settings.slot === 1 || settings.slot === 2 ? settings.slot : 0;
    heroState.hp = 1e9; // Hero.recalculate clamps it to the real maximum
    State.install(game);
    State.active = true;
    Cue.run('save.begin', Game.slot); // the save module: this slot now belongs to a new game (ARCHITECTURE 3.22)
    return Game;
  },
  /**
   * The saved record of a room (ARCHITECTURE 5.3), made empty on first use.
   * @param {string} id the room id
   * @returns {RoomRecord} the room's record in Game.rooms
   */
  room(id) {
    let room = Game.rooms.get(id);
    if (!room) {
      room = { c: 0, n: 0, nb: 0, h: 0 };
      Game.rooms.set(id, room);
    }
    return room;
  },
};
// The strings module fills in the hero's name and class while a game is in play.
Strings.setHeroSource(function () {
  return State.active ? { name: Game.hero.name, heroClass: Game.hero.cls } : null;
});
