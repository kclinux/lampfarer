// Save, load, export and import. ARCHITECTURE 3.22, 5.1, 5.2, 5.3, and the rules S6, S9 and S15 of ARCHITECTURE 7.1.
// A bare section number in this file (5.2, 3.22) is a section of ARCHITECTURE.
//
// Never trust a save. Stored text and imported text are equally hostile. Everything from outside goes
// through Save.parse: a size cap, JSON.parse inside try, a version check, the migration chain, and then
// Save.sanitize, which builds a NEW object by reading only fixed key names with own-property checks.
//
// Rules this file keeps (5.2, and 7.1 rule S9), checked in part by tools/check-forbidden.mjs:
//   - No spread, no for-in, no Object.assign / keys / entries / values / getOwnPropertyNames.
//   - Save data is read by fixed key names only. Arrays are walked by index up to their cap.
//   - Types by typeof and strict equality, never by conversion. Number order: type, finite, floor, clamp.
//   - A string from a save is used as a key only after a Map.has or Registry.has match, and the output holds
//     the whitelist's own string. One exception, documented at spawnOf(): a spawn name is tested with an
//     own-property check on the registered room's `spawns` object after a length and pattern test.
//
// The pure parts (serialize, parse, migrate, sanitize, writeWith, loadWith and the other *With functions)
// touch no DOM and take the store as a parameter, so Node tests can inject faults. The wired parts
// (write, load, erase, ...) call them with Platform.storage.
//
// This file imports nothing from the game layer. The live state object Game (src/game/state.js), the stat
// formulas (src/game/stats.js) and the closed flag set (src/game/flags.js) reach it through
// Save.configure(). Until they are wired, built-in stand-ins that follow DESIGN 4.2, 4.4 and
// ARCHITECTURE 3.14 are used, so the module can be tested alone.
//
// Beyond the names of 3.22 this module adds, for the game layer:
//   Save.configure({ getState, setState, rev, xpToNext, startAttributes, maxima, flagKnown, flagNames,
//                    confirmImport, now, seed })      functions only; see `environment` below for each signature
//   Save.init()            at boot: storage check, options, meta. Returns the health
//   Save.begin(slot)       New Game calls it for its slot before the new game's first save
//   Save.dirty()           has Game changed since the last load or verified write (the page-hide test of 5.3)
//   Save.continueSlot()    the slot Continue loads, or -1
//   Save.refresh()         forget the cached summaries
//   Save.toState(save)     a sanitized save as the state shape of 5.1 (what setState is given)
// and additive result fields: `fixed` (the repaired paths, at most 40), `check` ('ok' | 'bad' | 'none') on
// an import result, `fromBackup` on a summary read from the backup, `held` on a write the in-memory
// fallback kept, and `build` on a newer-version refusal.
//
// Which game owns a slot is never judged by object identity (Game may be one object for the whole run).
// It is judged by what this session did with the slot: Save.load, Save.begin (New Game), an import, and
// a continuity test on the hero's name, class and play time. See writeWith().
import { Platform } from '../core/platform/platform.js';
import { Registry } from '../core/registry.js';
import { Events } from '../core/events.js';
import { Log } from '../core/errors.js';
import { Options } from '../core/options.js';
import { Strings } from '../core/strings.js';
import { hashText } from '../core/rng.js';
import { clamp } from '../core/mathx.js';
import {
  CLASS_IDS,
  CLASS_SHORT,
  ATTRIBUTE_IDS,
  BOON_IDS,
  RELIC_IDS,
  KINDLING_IDS,
  GEAR_SLOTS,
  DIFFICULTIES,
  REGION_IDS,
  QUEST_IDS,
  BOUNTY_IDS,
  MOTH_IDS,
  TALENT_IDS,
  CUTSCENE_IDS,
  NPC_IDS,
  BOSS_KINDS,
  START_ROOM,
  regionOfRoom,
  isOneOf,
  isRecord,
} from '../core/const.js';
import * as Puzzle from '../world/puzzle-core.js';

/** @typedef {import('./state.js').GameState} GameState */
/** @typedef {import('./state.js').HeroState} HeroState */
/**
 * A save (ARCHITECTURE 5.2), as sanitize builds it: the state's saved fields, with Sets and Maps as sorted arrays.
 * @typedef {object} SaveData
 * @property {string} format FORMAT, 'lampfarer-save'
 * @property {number} v the save format version
 * @property {HeroState} hero the hero
 * @property {GameState['gear']} gear gear levels
 * @property {GameState['res']} res resources and small keys
 * @property {GameState['relics']} relics the relics found
 * @property {GameState['kindlings']} kindlings the kindlings lit
 * @property {import('./state.js').Place} pos where a load puts the hero
 * @property {import('./state.js').Place} respawn the last Waystone used
 * @property {string[]} waystones room ids of the found Waystones, sorted
 * @property {string[]} flags the flags, sorted
 * @property {{ id: string, s: number, step: number, n: number }[]} quests quest states, sorted by id
 * @property {string[]} codex unlocked codex entries, sorted
 * @property {string[]} moths found lantern-moths, sorted
 * @property {{ id: string, c: number, n: number, nb: number, h: number }[]} rooms room stamps, sorted by id
 * @property {number} hubVisits returns to Hearthglade
 * @property {GameState['ring']} ring Ember Ring: best tier won, total wins
 * @property {GameState['tally']} tally play time in seconds and counters
 * @property {string} difficulty the difficulty id
 * @property {number} rngSeed the seed of Rng.game
 * @property {GameState['meta']} meta shown in slot summaries only
 */
/**
 * What parse returns for a text it reads: the sanitized save, the repairs made and the version it was written at.
 * @typedef {{ ok: true, save: SaveData, fixes: number, v: number, fixed: string[] }} ParseOk
 */
/**
 * A refusal: the reason, and the build when the text is from a newer one.
 * @typedef {{ ok: false, reason: string, build?: string }} Refusal
 */
/** @typedef {ParseOk | Refusal} ParseResult what parse returns: ok with the sanitized save, or the reason it was refused */
/**
 * What classify finds in a stored text.
 * @typedef {{ state: 'empty' } | { state: 'ok', result: ParseOk } | { state: 'newer', build?: string }
 *   | { state: 'damaged', reason: string }} SlotText
 */
/**
 * The storage seam (ARCHITECTURE 3.22): Platform.storage, or a test's fake with the same get, set and remove.
 * @typedef {{ get: (key: string) => string | null, set: (key: string, text: string) => boolean,
 *   remove: (key: string) => boolean }} Store
 */
/**
 * One slot as the slots screen shows it: a summary of its save ({ name, heroClass, level, regionId, roomName, playTime,
 * savedAt, kind, pre, fromBackup? }), or what stands in the slot's way ({ locked, build }, { erased: true } or
 * { damaged }). It holds the fields of whichever it is, so each field is optional here; the screens tell them apart
 * by which fields are there.
 * @typedef {{ name?: string, heroClass?: string, level?: number, regionId?: string | null, roomName?: string, playTime?: number,
 *   savedAt?: number, kind?: string, pre?: boolean, fromBackup?: boolean, locked?: string, build?: string,
 *   erased?: boolean, damaged?: string }} SlotSummary
 */
/**
 * A slot summary of a loadable game.
 * @typedef {SlotSummary & { name: string, heroClass: string, level: number, regionId: string | null, roomName: string,
 *   playTime: number, savedAt: number, kind: string, pre: boolean }} GameSummary
 */
/** @typedef {{ v: number, last: number, canary: string, exported: number[], played: number[] }} SaveMeta */
/** @typedef {{ savedAt: number, kind: string, build: string }} SaveMetaFields a save's meta: when, what asked, which build */
/**
 * What a write gives: ok only when it was verified; else the reason ('storage', 'corrupt', 'too_big', 'locked' or
 * 'not_save'), and `held: true` when the store kept the text for this session only.
 * @typedef {{ ok: true, reason?: undefined, held?: undefined } | { ok: false, reason: string, held?: boolean }} WriteResult
 */
/**
 * Where the game in a slot was loaded from (Save.load), for the write path: the version it was written at and the
 * sanitized save. A save of an older version also keeps the text it was read from, which the first write after the
 * load stores as the pre-update copy (step 5), once; `preUpdateDone` turns true then. A save of the current version
 * keeps no text.
 * @typedef {{ version: number, text: string, save: SaveData, preUpdateDone: boolean }
 *   | { version: number, text: null, save: SaveData, preUpdateDone: boolean }} LoadedFrom
 */
/** @typedef {Extract<LoadedFrom, { text: string }>} OlderText a save of an older version, with its text */
/**
 * @typedef {{ name: string, heroClass: string, time: number }} GameKey one game in a slot: hero name, class, play
 *   time
 */
/**
 * What this session knows of one store, slot by slot (see sessionOf).
 * @typedef {{ loaded: (LoadedFrom | null)[], current: (GameKey | null)[], dropPreUpdate: boolean[] }} Session
 */
/**
 * The repairs sanitize makes to one save: how many, and the path of each of the first 40 ('hero.level', 'flags[]').
 * @typedef {{ count: number, list: string[] }} Repairs
 */
/**
 * What the game layer gives the save module at boot (Save.configure). The nulls stay null until it does.
 * @typedef {object} SaveEnvironment
 * @property {(level: number) => number} xpToNext XP to the next level; 0 at level 15
 * @property {(classId: string) => Record<string, number>} startAttributes a class's start attributes
 * @property {(save: SaveData) => { maxHp: number, maxAether: number }} maxima a sanitized save's health and aether
 *   maxima
 * @property {((name: string) => boolean) | null} flagKnown whether a flag is in the closed set of 5.2
 * @property {(() => string[]) | null} flagNames that whole set
 * @property {(() => GameState | null) | null} getState the live state, or null with no game in play
 * @property {((state: GameState, slot: number) => void) | null} setState makes `state` the live state
 * @property {((info: { slot: number, incoming: SlotSummary, fixes: number | undefined, check: string,
 *   replaces: SlotSummary | null }, answer: (yes: boolean) => void) => void) | null} confirmImport asks the player
 * @property {(() => number) | null} rev a number that changes whenever something saved changed
 * @property {() => number} now the clock, epoch ms
 * @property {() => number} seed a fresh seed for Rng.game
 */

// ---------------------------------------------------------------- fixed values

/** The `format` field of every save this build writes. */
const FORMAT = 'lampfarer-save';
/**
 * The `format` field that 1.0.0, and every build before the game was renamed Lampfarer (2026-12-20), wrote. A stored
 * save or an exported file that carries it is read as if it carried FORMAT, and its next write carries FORMAT; nothing
 * writes this one.
 */
const LEGACY_FORMAT = 'wickwarden-save';
/**
 * The codex id that 1.0.0, and every build before the game was renamed Lampfarer (2026-12-20), gave the entry on the
 * Wardens. A save that holds it is read as holding WARDENS_CODEX, with no repair; nothing writes this one.
 */
const LEGACY_WARDENS_CODEX = 'cx_wickwardens';
/** The id that entry has now (src/story/codex.js). */
const WARDENS_CODEX = 'cx_wardens';
/** The current save format version. */
const SAVE_VERSION = 1;
/**
 * MIGRATIONS[n - 1] turns a v(n) object into a v(n + 1) object. None at v1.
 * @type {readonly ((raw: Record<string, unknown>) => unknown)[]}
 */
const MIGRATIONS = Object.freeze([]);
/**
 * The schema the code works to, its version and its migrations: SAVE_VERSION and MIGRATIONS, except in a unit test
 * that pretends the format is at another version (Save._test.setVersion, which does nothing in the release build).
 * @type {{ version: number, migrations: readonly ((raw: Record<string, unknown>) => unknown)[] }}
 */
let schema = { version: SAVE_VERSION, migrations: MIGRATIONS };
// Stored slot text, in characters (5.2). Part of the save format: a lower cap would refuse saves that load today.
const MAX_TEXT = 65536;
const MAX_IMPORT = 262144; // imported file (5.2)
const MAX_OPTIONS = 4096;
const MAX_META = 256;
const META_VERSION = 1,
  OPTIONS_VERSION = 1;
const META_CANARY = 'wick-meta';
const DEFAULT_NAME = 'Warden';
const DEFAULT_SPAWN = 'default';
const SLOT_KEYS = ['slot0', 'slot1', 'slot2'];
const BACKUP_KEYS = ['slot0.bak', 'slot1.bak', 'slot2.bak'];
const PRE_UPDATE_KEYS = ['slot0.pre', 'slot1.pre', 'slot2.pre'];
const KEY_OPTIONS = 'options',
  KEY_META = 'meta';
const KINDS = ['auto', 'manual', 'waystone'];
const CAP = { talents: 4, waystones: 24, quests: 32, codex: 64, moths: 9, rooms: 80 };
const ID_LEN = 48; // no id or flag in a save is longer
// The caps of 5.2 for the counters that play only ever raises. The wiring stops each counter at its cap before a
// write (savewire.js), so a very long game is not one the pre-write check refuses.
const LIMITS = Object.freeze({
  time: 3600000,
  deaths: 99999,
  kills: 999999,
  hubVisits: 1000000,
  ringWins: 9999,
  roomCount: 1000000,
  questCount: 9999,
});
// The one rule for a hero's name (5.2). State.newGame and the name field ask nameOk; nothing else holds a copy.
const NAME_MAX = 14;
const NAME_CHARS = /^[A-Za-z0-9 -]+$/;
/**
 * The one rule for a hero's name (5.2): 1 to NAME_MAX letters, digits, spaces or hyphens, with no space at either
 * end. A name that passes is kept exactly as it is.
 * @param {unknown} name the name to test
 * @returns {boolean} true when the save keeps it as it is
 */
function nameOk(name) {
  return (
    typeof name === 'string' &&
    name.length >= 1 &&
    name.length <= NAME_MAX &&
    NAME_CHARS.test(name) &&
    name.trim() === name
  );
}
const BUILD_PATTERN = /^[0-9a-z.+-]{0,24}$/;
const SPAWN_PATTERN = /^[a-z0-9_]{1,24}$/;
const CHECK_TAIL = /,"check":"([0-9a-f]{8})"\}$/;
/** @type {ReadonlyArray<readonly [keyof HeroState['look'], number]>} each look field and its largest value (5.2) */
const LOOK_MAX = [
  ['cloak', 7],
  ['skin', 5],
  ['hair', 7],
  ['style', 5],
];
const TIERS = [3, 6, 9, 12];
// Types whose objects may store one saved flag (5.3). The game layer's own list wins once it is wired.
const FLAG_TYPES = ['chest', 'door', 'gate', 'emitter', 'bramble', 'trigger', 'waves'];

// DESIGN 4.2, in ATTRIBUTE_IDS order. Stand-in until src/game/stats.js is wired through Save.configure.
const CLASS_RULES = new Map([
  ['emberwright', { hp: 90, attributes: [2, 1, 2, 4, 1] }],
  ['gladewatch', { hp: 100, attributes: [3, 2, 3, 1, 3] }],
  ['stonewarden', { hp: 130, attributes: [3, 4, 1, 2, 1] }],
]);

/**
 * A whitelist of ids as a Map from each id to itself, so a lookup answers with the list's own string.
 * @param {readonly string[]} list the ids
 * @returns {Map<string, string>} each id to itself
 */
function mapOf(list) {
  /** @type {Map<string, string>} */
  const map = new Map();
  for (let i = 0; i < list.length; i++) map.set(list[i], list[i]);
  return map;
}
const MAP_CLASS = mapOf(CLASS_IDS),
  MAP_BOON = mapOf(BOON_IDS),
  MAP_DIFFICULTY = mapOf(DIFFICULTIES),
  MAP_KIND = mapOf(KINDS);
/** @type {readonly string[]} the quest ids, to join with the bounty ids */
const questIds = QUEST_IDS;
const MAP_MOTH = mapOf(MOTH_IDS),
  MAP_QUEST = mapOf(questIds.concat(BOUNTY_IDS));
/** @type {Map<string, { id: string, heroClass: string | null, tier: number }>} talent id -> its id, class and tier */
const MAP_TALENT = new Map();
/** @type {Readonly<Record<string, string>>} each class's short form, read by class id */
const SHORT_OF = CLASS_SHORT;
for (let i = 0; i < TALENT_IDS.length; i++) {
  const id = TALENT_IDS[i],
    cut = id.indexOf('_');
  const short = id.slice(0, cut),
    tierText = id.slice(cut + 1, id.length - 1);
  /** @type {string | null} */
  let classId = null,
    tier = 0;
  for (let classIndex = 0; classIndex < CLASS_IDS.length; classIndex++) {
    if (SHORT_OF[CLASS_IDS[classIndex]] === short) classId = CLASS_IDS[classIndex];
  }
  for (let tierIndex = 0; tierIndex < TIERS.length; tierIndex++) {
    if (tierText === '' + TIERS[tierIndex]) tier = TIERS[tierIndex];
  }
  MAP_TALENT.set(id, { id, heroClass: classId, tier });
}

// ---------------------------------------------------------------- small readers

const ownProperty = Object.prototype.hasOwnProperty;
/**
 * Whether an object has a property of its own by that name; an inherited one (`toString`, `__proto__`) never counts.
 * @param {object} record the object
 * @param {string} key the property name
 * @returns {boolean} true when it is the object's own
 */
function own(record, key) {
  return ownProperty.call(record, key);
}
/**
 * A field of a checked object, read by a fixed name with an own-property check.
 * @param {Record<string, unknown>} record the object
 * @param {string} key the field's name
 * @returns {unknown} its value; undefined when it is not the object's own
 */
function field(record, key) {
  return own(record, key) ? record[key] : undefined;
}
/**
 * A field of a checked object that should itself be an object.
 * @param {Record<string, unknown>} record the object
 * @param {string} key the field's name
 * @returns {Record<string, unknown> | null} the field when it is the object's own and a plain object, else null
 */
function subRecord(record, key) {
  const value = own(record, key) ? record[key] : undefined;
  return isRecord(value) ? value : null;
}
/**
 * The order of two values for sort(), by JavaScript's own < and >.
 * @template T
 * @param {T} left a value
 * @param {T} right another of the same kind
 * @returns {number} -1, 1, or 0 when neither is less
 */
function compare(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}
/**
 * The order of two rows by their ids, for sort().
 * @template T
 * @param {{ id: T }} left a row
 * @param {{ id: T }} right another
 * @returns {number} -1, 1, or 0 when neither id is less
 */
function compareId(left, right) {
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}
/**
 * A text without the byte-order mark it may start with.
 * @param {string} text the text
 * @returns {string} the text after one leading mark, if there is one
 */
function stripBom(text) {
  return text.startsWith('\uFEFF') ? text.slice(1) : text;
}

/**
 * Counts one repair and keeps its path while fewer than 40 are kept.
 * @param {Repairs} repairs the repairs so far
 * @param {string} path what was repaired, as 'hero.level' or 'flags[]'
 */
function fix(repairs, path) {
  repairs.count++;
  if (repairs.list.length < 40) repairs.list.push(path);
}

/**
 * A whole number from a save, in the order type, finite, floor, clamp.
 * @param {Repairs} repairs the repairs so far
 * @param {string} path the field's path, for a repair
 * @param {unknown} value the value the save holds
 * @param {number} min the smallest allowed
 * @param {number} max the largest allowed
 * @param {number} fallback the value when it is not a finite number
 * @returns {number} the value floored and clamped, or fallback; a repair is counted when that is not the value held
 */
function wholeNumber(repairs, path, value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fix(repairs, path);
    return fallback;
  }
  return clamped(repairs, path, value, Math.floor(value), min, max);
}
/**
 * A number from a save, in the order type, finite, clamp.
 * @param {Repairs} repairs the repairs so far
 * @param {string} path the field's path, for a repair
 * @param {unknown} value the value the save holds
 * @param {number} min the smallest allowed
 * @param {number} max the largest allowed
 * @param {number} fallback the value when it is not a finite number
 * @returns {number} the value clamped, or fallback; a repair is counted when that is not the value held
 */
function finiteNumber(repairs, path, value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fix(repairs, path);
    return fallback;
  }
  return clamped(repairs, path, value, value, min, max);
}
/**
 * The last two steps for a number already checked as finite: clamp `rounded` (the value, or the value floored) into
 * min..max, never answer -0, and count a repair when the answer is not the value the save held.
 * @param {Repairs} repairs the repairs so far
 * @param {string} path the field's path, for a repair
 * @param {number} value the value the save holds
 * @param {number} rounded the value, or the value floored
 * @param {number} min the smallest allowed
 * @param {number} max the largest allowed
 * @returns {number} the clamped number
 */
function clamped(repairs, path, value, rounded, min, max) {
  let out = clamp(rounded, min, max);
  if (out === 0) out = 0; // never -0
  if (out !== value) fix(repairs, path);
  return out;
}
/**
 * A whole-number field of a parent object that may be missing. The missing parent was counted as one repair already.
 * @param {Repairs} repairs the repairs so far
 * @param {Record<string, unknown> | null} parent the parent object, or null when the save lacks it
 * @param {string} base the parent's path
 * @param {string} key the field's name
 * @param {number} min the smallest allowed
 * @param {number} max the largest allowed
 * @param {number} fallback the value when the parent is missing or the field is not a finite number
 * @returns {number} the field as wholeNumber() reads it, or fallback
 */
function integerIn(repairs, parent, base, key, min, max, fallback) {
  return parent === null ? fallback : wholeNumber(repairs, base + '.' + key, field(parent, key), min, max, fallback);
}
/**
 * A whole-number field of a row of 5.2 whose repair is a fixed value, not a clamp (look, small keys): type, finite,
 * floor, then the range. Outside the range gives the fixed value.
 * @param {Repairs} repairs the repairs so far
 * @param {Record<string, unknown> | null} parent the parent object, or null when the save lacks it
 * @param {string} base the parent's path
 * @param {string} key the field's name
 * @param {number} min the smallest allowed
 * @param {number} max the largest allowed
 * @param {number} fallback the fixed value
 * @returns {number} the value floored, or fallback when it is missing, not finite or out of range
 */
function integerOr(repairs, parent, base, key, min, max, fallback) {
  if (parent === null) return fallback;
  const value = field(parent, key);
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fix(repairs, base + '.' + key);
    return fallback;
  }
  let floored = Math.floor(value);
  if (floored < min || floored > max) floored = fallback;
  if (floored === 0) floored = 0;
  if (floored !== value) fix(repairs, base + '.' + key);
  return floored;
}
/**
 * A number of a row of 5.2 whose repair is a fixed value (savedAt): type, finite, then the range.
 * @param {Repairs} repairs the repairs so far
 * @param {string} path the field's path, for a repair
 * @param {unknown} value the value the save holds
 * @param {number} min the smallest allowed
 * @param {number} max the largest allowed
 * @param {number} fallback the fixed value
 * @returns {number} the value (never -0), or fallback when it is not a finite number in range
 */
function numberOr(repairs, path, value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    fix(repairs, path);
    return fallback;
  }
  return value === 0 ? 0 : value;
}
/**
 * A boolean from a save: only `true` is true.
 * @param {Repairs} repairs the repairs so far
 * @param {string} path the field's path, for a repair
 * @param {unknown} value the value the save holds
 * @returns {boolean} true for true; false otherwise, with a repair counted for anything but false
 */
function boolean(repairs, path, value) {
  if (value === true) return true;
  if (value !== false) fix(repairs, path);
  return false;
}
/**
 * A string from the save, looked up in a whitelist Map. The output is the Map's own string.
 * @param {Repairs} repairs the repairs so far
 * @param {string} path the field's path, for a repair
 * @param {unknown} value the value the save holds
 * @param {Map<string, string>} map the whitelist, each id to itself
 * @param {string} fallback the value when it is not in the whitelist
 * @returns {string} the whitelist's string, or fallback with a repair counted
 */
function pick(repairs, path, value, map, fallback) {
  const canon = typeof value === 'string' && value.length <= ID_LEN ? map.get(value) : undefined;
  if (canon !== undefined) return canon;
  fix(repairs, path);
  return fallback;
}

// ---------------------------------------------------------------- what the game layer supplies

/**
 * The stand-in for the XP curve (DESIGN 4.2) until the game layer gives its own.
 * @param {number} level the hero's level
 * @returns {number} the XP from that level to the next; 0 at level 15
 */
function standInXp(level) {
  return level >= 15 ? 0 : 40 + 30 * level + 6 * level * level;
}
/**
 * The stand-in for a class's start attributes (DESIGN 4.4) until the game layer gives its own.
 * @param {string} classId the class id
 * @returns {Record<string, number>} each attribute id to its start value; 1 each for an unknown class
 */
function standInStart(classId) {
  const rules = CLASS_RULES.get(classId);
  /** @type {Record<string, number>} */
  const out = {};
  for (let i = 0; i < ATTRIBUTE_IDS.length; i++) out[ATTRIBUTE_IDS[i]] = rules ? rules.attributes[i] : 1;
  return out;
}
/**
 * The stand-in for ARCHITECTURE 3.14's maxHp and maxAether. Talent mods come from the registered talent definitions.
 * @param {SaveData} save a sanitized save
 * @returns {{ maxHp: number, maxAether: number }} the hero's health and aether maxima
 */
function standInMaxima(save) {
  const rules = CLASS_RULES.get(save.hero.cls);
  let hp = (rules ? rules.hp : 90) + 12 * save.hero.attrs.vigor + 14 * (save.gear.mantle - 1) + 10 * save.hero.hearts;
  if (save.hero.boon === 'kindled_heart') hp += 15;
  let aether = 100 + 12 * (save.gear.lantern - 1);
  for (let i = 0; i < save.hero.talents.length; i++) {
    /** @type {unknown} a registered talent definition, read as data */
    const definition = Registry.get('talent', save.hero.talents[i]);
    const mods = isRecord(definition) && isRecord(definition.mods) ? definition.mods : null;
    if (mods === null) continue;
    if (own(mods, 'maxHp') && typeof mods.maxHp === 'number' && Number.isFinite(mods.maxHp)) hp += mods.maxHp;
    if (own(mods, 'maxAether') && typeof mods.maxAether === 'number' && Number.isFinite(mods.maxAether)) {
      aether += mods.maxAether;
    }
  }
  return { maxHp: hp, maxAether: aether };
}
let seedCount = 0;
/**
 * The stand-in for a fresh seed for Rng.game, from the clock and a counter.
 * @returns {number} a 32-bit unsigned seed
 */
function standInSeed() {
  seedCount = (seedCount + 1) >>> 0;
  const now = Platform.wallTime();
  const low = typeof now === 'number' && Number.isFinite(now) ? Math.floor(now % 4294967296) : 0;
  return (Math.imul(low ^ 0x9e3779b9, 2654435761) ^ Math.imul(seedCount, 0x85ebca6b)) >>> 0;
}

/** @type {SaveEnvironment} */
const environment = {
  xpToNext: standInXp, // (level) -> n. 0 at level 15
  startAttributes: standInStart, // (classId) -> { might, vigor, swift, focus, luck }
  maxima: standInMaxima, // (sanitized save) -> { maxHp, maxAether }
  flagKnown: null, // (name) -> boolean. The closed set of 5.2. null: the stand-in built below
  flagNames: null, // () -> string[] of that whole set
  getState: null, // () -> G
  setState: null, // (state, slot): make the fields of `state` the live G (State.install)
  confirmImport: null, // (info, answer): ask the player, then call answer(true | false)
  rev: null, // () -> a number that changes whenever something saved changed (State.rev)
  /**
   * The stand-in clock until the game layer gives its own.
   * @returns {number} the wall clock, epoch ms
   */
  now() {
    return Platform.wallTime();
  },
  seed: standInSeed,
};
/** @type {(keyof SaveEnvironment)[]} the names Save.configure takes */
const ENVIRONMENT_KEYS = [
  'xpToNext',
  'startAttributes',
  'maxima',
  'flagKnown',
  'flagNames',
  'getState',
  'setState',
  'confirmImport',
  'rev',
  'now',
  'seed',
];

/**
 * Takes one function the game layer gives (Save.configure) in place of environment's own. A key the object does not
 * own, or a value that is not a function, leaves environment as it is.
 * @template {keyof SaveEnvironment} K
 * @param {Partial<SaveEnvironment>} dependencies what Save.configure was given
 * @param {K} name the name
 */
function wire(dependencies, name) {
  if (!own(dependencies, name)) return;
  const given = dependencies[name];
  // A function is never undefined; the undefined test is what lets the check see that `given` is environment's kind of
  // value.
  if (given !== undefined && typeof given === 'function') environment[name] = given;
}

// ---------------------------------------------------------------- content tables (built from the registry)

/** @type {ReturnType<typeof buildTables> | null} */
let tables = null,
  tablesSignature = '';
/**
 * What the content tables were built from: the registry's counts and whether it is locked.
 * @returns {string} a text that changes when the registry does
 */
function signatureNow() {
  return (
    Registry.count('room') +
    ':' +
    Registry.count('flag') +
    ':' +
    Registry.count('codex') +
    ':' +
    Registry.count('cutscene') +
    ':' +
    (Registry.locked ? 'L' : 'U')
  );
}
/**
 * Adds a flag name to a flag Map, each name to itself. An empty name or one that is not a string is skipped; one longer
 * than ID_LEN is logged and skipped.
 * @param {Map<string, string>} map the flag Map
 * @param {unknown} name the name
 */
function addFlag(map, name) {
  if (typeof name !== 'string' || name.length === 0) return;
  if (name.length > ID_LEN) {
    Log.error('save: the flag "' + name + '" is longer than ' + ID_LEN + ' characters and cannot be saved');
    return;
  }
  map.set(name, name);
}
/**
 * The content tables from the registry: the room and codex ids, the rooms with a Waystone, and the closed flag set.
 * @returns {{ rooms: Map<string, string>, codex: Map<string, string>, waystones: Map<string, string>,
 *   flags: Map<string, string>, derived: Map<string, string> }} each a whitelist Map, each id to itself
 */
function buildTables() {
  const rooms = mapOf(Registry.ids('room')),
    codex = mapOf(Registry.ids('codex'));
  /** @type {Map<string, string>} */
  const waystones = new Map();
  /** @type {Map<string, string>} */
  const flags = new Map();
  const declared = Registry.ids('flag');
  for (let i = 0; i < declared.length; i++) addFlag(flags, declared[i]);
  const roomIds = Registry.ids('room');
  for (let i = 0; i < roomIds.length; i++) {
    const id = roomIds[i],
      definition = Registry.get('room', id);
    addFlag(flags, 'visited.' + id);
    addFlag(flags, id + '.solved');
    addFlag(flags, id + '.cleared');
    /** @type {readonly unknown[]} the room's parsed objects, read as data */
    let objects = [];
    try {
      objects = Puzzle.parseRoom(definition).objects;
    } catch {
      Log.error('save: could not read the objects of room ' + id);
    }
    for (let k = 0; k < objects.length; k++) {
      const objectDefinition = objects[k];
      if (!isRecord(objectDefinition) || typeof objectDefinition.type !== 'string') continue;
      if (objectDefinition.type === 'waystone') waystones.set(id, id);
      if (FLAG_TYPES.indexOf(objectDefinition.type) < 0) continue;
      if (typeof objectDefinition.id === 'string' && objectDefinition.id.length > 0) {
        addFlag(flags, id + '.' + objectDefinition.id);
      } else if (typeof objectDefinition.x === 'number' && typeof objectDefinition.y === 'number') {
        addFlag(flags, id + '.' + objectDefinition.type + '.' + objectDefinition.x + '.' + objectDefinition.y);
      } else if (
        Array.isArray(objectDefinition.trigger) &&
        typeof objectDefinition.trigger[0] === 'number' &&
        typeof objectDefinition.trigger[1] === 'number'
      ) {
        addFlag(
          flags,
          id + '.' + objectDefinition.type + '.' + objectDefinition.trigger[0] + '.' + objectDefinition.trigger[1],
        );
      }
    }
  }
  /** @type {readonly string[]} the fixed cutscene ids, to join with the registered ones */
  const fixedScenes = CUTSCENE_IDS;
  const scenes = fixedScenes.concat(Registry.ids('cutscene'));
  for (let i = 0; i < scenes.length; i++) addFlag(flags, 'cs.' + scenes[i]);
  for (let i = 0; i < NPC_IDS.length; i++) addFlag(flags, 'talk.' + NPC_IDS[i]);
  for (let i = 0; i < BOSS_KINDS.length; i++) {
    addFlag(flags, 'boss.' + BOSS_KINDS[i] + '.seen');
    addFlag(flags, 'boss.' + BOSS_KINDS[i] + '.dead');
  }
  for (let i = 1; i <= 3; i++) addFlag(flags, 'ring.tier' + i);
  addFlag(flags, 'gear.upgraded');
  const derived = derivedNames();
  for (let i = 0; i < derived.length; i++) addFlag(flags, derived[i]);
  return { rooms, codex, waystones, flags, derived: mapOf(derived) };
}
/**
 * The content tables, rebuilt when the registry has changed.
 * @returns {ReturnType<typeof buildTables>} rooms, codex, waystones, flags and the derived flag names
 */
function flagTables() {
  const signature = signatureNow();
  if (tables === null || signature !== tablesSignature) {
    tables = buildTables();
    tablesSignature = signature;
    flagMapCache = null;
  }
  return tables;
}
/**
 * The derived flag names: has.*, kindling.*, kindlings.N, moths.N, recomputed from relics, kindlings and moths and
 * never trusted (5.2).
 * @returns {string[]} every derived name
 */
function derivedNames() {
  /** @type {string[]} */
  const out = [];
  for (let i = 0; i < RELIC_IDS.length; i++) out.push('has.' + RELIC_IDS[i]);
  for (let i = 0; i < KINDLING_IDS.length; i++) out.push('kindling.' + KINDLING_IDS[i]);
  out.push('kindlings.1', 'kindlings.2', 'kindlings.3', 'moths.3', 'moths.6', 'moths.9');
  return out;
}
/**
 * The derived flags one game has.
 * @param {Readonly<Record<string, unknown>>} relics the relics, each found one true
 * @param {Readonly<Record<string, unknown>>} kindlings the kindlings, each lit one true
 * @param {number} mothCount how many lantern-moths were found
 * @returns {string[]} its has.*, kindling.*, kindlings.N and moths.N flags
 */
function derivedFor(relics, kindlings, mothCount) {
  /** @type {string[]} */
  const out = [];
  let lit = 0;
  for (let i = 0; i < RELIC_IDS.length; i++) if (relics[RELIC_IDS[i]] === true) out.push('has.' + RELIC_IDS[i]);
  for (let i = 0; i < KINDLING_IDS.length; i++) {
    if (kindlings[KINDLING_IDS[i]] === true) {
      out.push('kindling.' + KINDLING_IDS[i]);
      lit++;
    }
  }
  for (let i = 1; i <= 3; i++) if (lit >= i) out.push('kindlings.' + i);
  for (let i = 3; i <= 9; i += 3) if (mothCount >= i) out.push('moths.' + i);
  return out;
}
/** @type {Map<string, string> | null} */
let flagMapCache = null;
/**
 * The closed flag set as a Map, each name to the set's own string. From the game layer when it is wired.
 * @returns {Map<string, string>} the flag Map
 */
function flagMap() {
  if (environment.flagNames === null) return flagTables().flags;
  if (flagMapCache === null) {
    const names = environment.flagNames();
    /** @type {Map<string, string>} */
    const map = new Map();
    if (Array.isArray(names)) for (let i = 0; i < names.length; i++) addFlag(map, names[i]);
    const derived = derivedNames();
    for (let i = 0; i < derived.length; i++) addFlag(map, derived[i]);
    flagMapCache = map;
  }
  return flagMapCache;
}
/**
 * A flag name from a save as the closed set's own string.
 * @param {string} flag the name
 * @returns {string | undefined} the set's string; undefined when the name is not in the set
 */
function canonFlag(flag) {
  const map = flagMap();
  if (!map.has(flag)) return undefined;
  if (environment.flagKnown !== null && environment.flagKnown(flag) !== true) return undefined;
  return map.get(flag);
}
// "One of its spawns" (5.2). The room definition is registered content, not save data. Its `spawns` is a
// plain object, and this file may not list an object's keys (7.1 rule S9), so the name from the save is tested
// by length, by pattern and then with an own-property check. Nothing is written and no inherited name
// (`__proto__`, `toString`, ...) can match an own-property test.
/**
 * A spawn name from a save, when it is one of the room's spawns.
 * @param {string} roomId the room id, a whitelisted one
 * @param {unknown} spawn the name the save holds
 * @returns {string | undefined} the name; undefined when the room has no spawn by that name
 */
function spawnOf(roomId, spawn) {
  if (typeof spawn !== 'string' || spawn.length > 24 || !SPAWN_PATTERN.test(spawn)) return undefined;
  /** @type {unknown} the registered room definition, read as data */
  const definition = Registry.get('room', roomId);
  if (
    !isRecord(definition) ||
    !isRecord(definition.spawns) ||
    !own(definition.spawns, spawn) ||
    !Array.isArray(definition.spawns[spawn])
  ) {
    return undefined;
  }
  return spawn;
}

// ---------------------------------------------------------------- sanitize

/**
 * Walks a list of id strings by index up to its cap. Bad entries and duplicates are dropped, the result is sorted.
 * Zero repairs means the output equals the input exactly, but for an old id that `canon` gives under its new name.
 * @param {Repairs} repairs the repairs so far
 * @param {string} path the list's path, for a repair
 * @param {unknown} value the list the save holds
 * @param {number} cap the most entries kept
 * @param {(id: string) => string | undefined} canon an entry as the whitelist's own string, or undefined to drop it
 * @returns {string[]} the kept ids, sorted
 */
function idList(repairs, path, value, cap, canon) {
  /** @type {string[]} */
  const out = [];
  if (!Array.isArray(value)) {
    fix(repairs, path);
    return out;
  }
  const before = repairs.count,
    seen = new Set();
  const count = value.length > cap ? cap : value.length;
  if (value.length > cap) fix(repairs, path + '.length');
  for (let i = 0; i < count; i++) {
    const item = value[i];
    const id = typeof item === 'string' && item.length <= ID_LEN ? canon(item) : undefined;
    if (id === undefined || seen.has(id)) {
      fix(repairs, path + '[]');
      continue;
    }
    seen.add(id);
    out.push(id);
  }
  const given = out.slice(); // the kept ids in the save's order, for the order check
  out.sort(compare);
  if (repairs.count === before) {
    for (let i = 0; i < out.length; i++) {
      if (out[i] !== given[i]) {
        fix(repairs, path + '.order');
        break;
      }
    }
  }
  return out;
}

/**
 * The hero of a save, rebuilt field by field (5.2). Each field starts at a placeholder that the code below replaces; hp
 * and aether are set by sanitize, last, against the maxima of the whole save.
 * @param {Repairs} repairs the repairs so far
 * @param {Record<string, unknown>} raw the save's hero object
 * @param {string} classId the hero's class, the whitelist's own string
 * @returns {HeroState} the hero
 */
function sanitizeHero(repairs, raw, classId) {
  /** @type {HeroState} */
  const hero = {
    name: DEFAULT_NAME,
    cls: classId,
    boon: 'kindled_heart',
    look: { cloak: 0, skin: 0, hair: 0, style: 0 }, // in LOOK_MAX order
    level: 1,
    xp: 0,
    attrs: { might: 0, vigor: 0, swift: 0, focus: 0, luck: 0 }, // in ATTRIBUTE_IDS order
    points: 0,
    talents: [],
    hearts: 0,
    hp: 1,
    aether: 0,
  };
  // Name: length first, then trim, then the pattern.
  const rawName = field(raw, 'name');
  /** @type {string | null} */
  let name = null;
  if (typeof rawName === 'string' && rawName.length <= 64) {
    const trimmed = rawName.trim();
    if (nameOk(trimmed)) name = trimmed;
  }
  if (name === null) fix(repairs, 'hero.name');
  else {
    hero.name = name;
    if (name !== rawName) fix(repairs, 'hero.name');
  }
  hero.boon = pick(repairs, 'hero.boon', field(raw, 'boon'), MAP_BOON, 'kindled_heart');
  const look = subRecord(raw, 'look');
  if (look === null) fix(repairs, 'hero.look');
  for (let i = 0; i < LOOK_MAX.length; i++) {
    const part = LOOK_MAX[i][0];
    hero.look[part] = integerOr(repairs, look, 'hero.look', part, 0, LOOK_MAX[i][1], 0);
  }
  hero.level = wholeNumber(repairs, 'hero.level', field(raw, 'level'), 1, 15, 1);
  const need = environment.xpToNext(hero.level);
  hero.xp = wholeNumber(repairs, 'hero.xp', field(raw, 'xp'), 0, hero.level >= 15 || !(need > 0) ? 0 : need - 1, 0);
  const start = environment.startAttributes(classId),
    attributes = subRecord(raw, 'attrs');
  if (attributes === null) fix(repairs, 'hero.attrs');
  /** @type {Record<string, number>} the hero's attributes by id, for the loop below */
  const attributeById = hero.attrs;
  let spent = 0;
  for (let i = 0; i < ATTRIBUTE_IDS.length; i++) {
    const attribute = ATTRIBUTE_IDS[i],
      startValue = start[attribute];
    attributeById[attribute] = integerIn(repairs, attributes, 'hero.attrs', attribute, startValue, 12, startValue);
    spent += attributeById[attribute] - startValue;
  }
  // points: 0..18, and spent + unspent <= 4 + level - 1. Clamped down.
  let room = 4 + hero.level - 1 - spent;
  if (room < 0) room = 0;
  hero.points = wholeNumber(repairs, 'hero.points', field(raw, 'points'), 0, room < 18 ? room : 18, 0);
  // talents: at most 4, of the hero's class, one per tier, tier <= level.
  /** @type {Set<number>} */
  const tiers = new Set();
  hero.talents = idList(repairs, 'hero.talents', field(raw, 'talents'), CAP.talents, function (talent) {
    const canonName = MAP_TALENT.get(talent);
    if (canonName === undefined) return undefined;
    if (canonName.heroClass !== classId || canonName.tier > hero.level || tiers.has(canonName.tier)) return undefined;
    tiers.add(canonName.tier);
    return canonName.id;
  });
  hero.hearts = wholeNumber(repairs, 'hero.hearts', field(raw, 'hearts'), 0, 6, 0);
  return hero;
}

/**
 * A place of a save (pos, respawn): a whitelisted room and one of its spawns. The fallback (the start room,
 * `default`) is always accepted, registered or not, so that a repaired save is a fixed point of sanitize.
 * @param {Repairs} repairs the repairs so far
 * @param {string} path the place's path, for a repair
 * @param {Record<string, unknown> | null} place the place the save holds, or null when it lacks one
 * @param {Map<string, string>} rooms the room whitelist
 * @param {Set<string> | null} allowed the rooms allowed besides the start room; null for any whitelisted room
 * @returns {import('./state.js').Place} the place
 */
function sanitizePlace(repairs, path, place, rooms, allowed) {
  /** @type {import('./state.js').Place} */
  const out = { room: START_ROOM, spawn: DEFAULT_SPAWN };
  if (place === null) {
    fix(repairs, path);
    return out;
  }
  const roomId = field(place, 'room'),
    spawnName = field(place, 'spawn');
  /** @type {string | undefined} */
  let room;
  if (typeof roomId === 'string' && roomId.length <= ID_LEN) {
    if (rooms.has(roomId)) room = rooms.get(roomId);
    else if (roomId === START_ROOM) room = START_ROOM;
  }
  if (room !== undefined && allowed !== null && room !== START_ROOM && !allowed.has(room)) room = undefined;
  if (room === undefined) {
    fix(repairs, path + '.room');
    if (spawnName !== DEFAULT_SPAWN) fix(repairs, path + '.spawn');
    return out;
  }
  out.room = room;
  if (spawnName === DEFAULT_SPAWN) return out; // every room has `default` (4.1)
  const spawn = spawnOf(room, spawnName);
  if (spawn === undefined) fix(repairs, path + '.spawn');
  else out.spawn = spawn;
  return out;
}

/**
 * The quest states of a save, by index up to their cap: a whitelisted id once each, sorted by id.
 * @param {Repairs} repairs the repairs so far
 * @param {unknown} value the list the save holds
 * @returns {SaveData['quests']} the quest rows
 */
function sanitizeQuests(repairs, value) {
  /** @type {SaveData['quests']} */
  const out = [];
  if (!Array.isArray(value)) {
    fix(repairs, 'quests');
    return out;
  }
  /** @type {Set<string>} */
  const seen = new Set();
  const count = value.length > CAP.quests ? CAP.quests : value.length;
  if (value.length > CAP.quests) fix(repairs, 'quests.length');
  let sorted = true;
  for (let i = 0; i < count; i++) {
    // A row that is not an object reads as {}: it has no id, so it is dropped.
    const raw = objectOrEmpty(value[i]);
    const rawId = field(raw, 'id');
    const id =
      typeof rawId === 'string' && rawId.length <= ID_LEN && MAP_QUEST.has(rawId) ? MAP_QUEST.get(rawId) : undefined;
    if (id === undefined || seen.has(id)) {
      fix(repairs, 'quests[]');
      continue;
    }
    seen.add(id);
    if (out.length > 0 && out[out.length - 1].id > id) sorted = false;
    out.push({
      id,
      s: wholeNumber(repairs, 'quests[].s', field(raw, 's'), 0, 2, 0),
      step: wholeNumber(repairs, 'quests[].step', field(raw, 'step'), 0, 15, 0),
      n: wholeNumber(repairs, 'quests[].n', field(raw, 'n'), 0, LIMITS.questCount, 0),
    });
  }
  if (!sorted) {
    out.sort(compareId);
    fix(repairs, 'quests.order');
  }
  return out;
}

/**
 * The room stamps of a save, by index up to their cap: a whitelisted room id once each, sorted by id.
 * @param {Repairs} repairs the repairs so far
 * @param {unknown} value the list the save holds
 * @param {Map<string, string>} rooms the room whitelist
 * @returns {SaveData['rooms']} the room rows
 */
function sanitizeRooms(repairs, value, rooms) {
  /** @type {SaveData['rooms']} */
  const out = [];
  if (!Array.isArray(value)) {
    fix(repairs, 'rooms');
    return out;
  }
  /** @type {Set<string>} */
  const seen = new Set();
  const count = value.length > CAP.rooms ? CAP.rooms : value.length;
  if (value.length > CAP.rooms) fix(repairs, 'rooms.length');
  let sorted = true;
  for (let i = 0; i < count; i++) {
    // A row that is not an object reads as {}: it has no id, so it is dropped.
    const raw = objectOrEmpty(value[i]);
    const rawId = field(raw, 'id');
    const id = typeof rawId === 'string' && rawId.length <= ID_LEN && rooms.has(rawId) ? rooms.get(rawId) : undefined;
    if (id === undefined || seen.has(id)) {
      fix(repairs, 'rooms[]');
      continue;
    }
    seen.add(id);
    if (out.length > 0 && out[out.length - 1].id > id) sorted = false;
    out.push({
      id,
      c: wholeNumber(repairs, 'rooms[].c', field(raw, 'c'), 0, LIMITS.roomCount, 0),
      n: wholeNumber(repairs, 'rooms[].n', field(raw, 'n'), 0, LIMITS.roomCount, 0),
      nb: wholeNumber(repairs, 'rooms[].nb', field(raw, 'nb'), 0, 65535, 0),
      h: wholeNumber(repairs, 'rooms[].h', field(raw, 'h'), 0, 3, 0),
    });
  }
  if (!sorted) {
    out.sort(compareId);
    fix(repairs, 'rooms.order');
  }
  return out;
}

/**
 * Rebuilds a save from the whitelist of 5.2: a NEW object, read by fixed key names with own-property checks. A value
 * out of range or of the wrong type is repaired to its default and counted. Never throws for a JSON value.
 * @param {unknown} raw any JSON value, already migrated to the current version
 * @returns {{ save: SaveData | null, fixes: number, fixed: string[], reason?: string }} the save with the number of
 *   repairs and the repaired paths (at most 40); or, for the two rows of 5.2 that reject, save null with reason
 *   'corrupt'
 */
function sanitize(raw) {
  /** @type {Repairs} */
  const repairs = { count: 0, list: [] };
  const reject = { save: null, fixes: 0, fixed: [], reason: 'corrupt' };
  if (!isRecord(raw)) return reject;
  const hero = subRecord(raw, 'hero');
  if (hero === null) return reject;
  const rawHeroClass = field(hero, 'cls');
  const classId =
    typeof rawHeroClass === 'string' && rawHeroClass.length <= ID_LEN ? MAP_CLASS.get(rawHeroClass) : undefined;
  if (classId === undefined) return reject;
  const flagTableSet = flagTables();

  // Each part is built in turn, in the order its repairs are counted, and the save is put together from the parts at
  // the end. An object below that starts with placeholders (gear, relics, kindlings) lists its keys in the order of the
  // id list its loop walks, and the loop sets every one.
  const heroOut = sanitizeHero(repairs, hero, classId);

  const gear = subRecord(raw, 'gear');
  if (gear === null) fix(repairs, 'gear');
  /** @type {GameState['gear']} */
  const gearOut = { focus: 1, mantle: 1, greaves: 1, lantern: 1 }; // in GEAR_SLOTS order
  /** @type {Record<string, number>} the gear levels by slot, for the loop below */
  const gearBySlot = gearOut;
  for (let i = 0; i < GEAR_SLOTS.length; i++) {
    const gearSlot = GEAR_SLOTS[i];
    gearBySlot[gearSlot] = integerIn(repairs, gear, 'gear', gearSlot, 1, 5, 1);
  }

  const resources = subRecord(raw, 'res');
  if (resources === null) fix(repairs, 'res');
  /** @type {Record<string, number>} small keys by region id */
  const keysOut = {};
  /** @type {GameState['res']} */
  const resourcesOut = {
    glim: integerIn(repairs, resources, 'res', 'glim', 0, 99999, 0),
    resin: integerIn(repairs, resources, 'res', 'resin', 0, 999, 0),
    glass: integerIn(repairs, resources, 'res', 'glass', 0, 999, 0),
    ore: integerIn(repairs, resources, 'res', 'ore', 0, 999, 0),
    core: integerIn(repairs, resources, 'res', 'core', 0, 4, 0),
    keys: keysOut,
  };
  const keys = resources === null ? null : subRecord(resources, 'keys');
  if (resources !== null && keys === null) fix(repairs, 'res.keys');
  for (let i = 0; i < REGION_IDS.length; i++) {
    const regionId = REGION_IDS[i];
    keysOut[regionId] = integerOr(repairs, keys, 'res.keys', regionId, 0, 9, 0);
  }

  const relics = subRecord(raw, 'relics');
  if (relics === null) fix(repairs, 'relics');
  /** @type {GameState['relics']} */
  const relicsOut = { kindle: false, windstep: false, prism: false }; // in RELIC_IDS order
  /** @type {Record<string, boolean>} the relics by id, for the loop below */
  const relicById = relicsOut;
  for (let i = 0; i < RELIC_IDS.length; i++) {
    relicById[RELIC_IDS[i]] =
      relics === null ? false : boolean(repairs, 'relics.' + RELIC_IDS[i], field(relics, RELIC_IDS[i]));
  }
  const kindlings = subRecord(raw, 'kindlings');
  if (kindlings === null) fix(repairs, 'kindlings');
  /** @type {GameState['kindlings']} */
  const kindlingsOut = { root: false, glass: false, cinder: false }; // in KINDLING_IDS order
  /** @type {Record<string, boolean>} the kindlings by id, for the loop below */
  const kindlingById = kindlingsOut;
  for (let i = 0; i < KINDLING_IDS.length; i++) {
    kindlingById[KINDLING_IDS[i]] =
      kindlings === null ? false : boolean(repairs, 'kindlings.' + KINDLING_IDS[i], field(kindlings, KINDLING_IDS[i]));
  }

  // Waystones first: respawn.room must be one of them, or the start room.
  const waystones = idList(repairs, 'waystones', field(raw, 'waystones'), CAP.waystones, function (waystone) {
    return flagTableSet.waystones.get(waystone);
  });
  const waystoneSet = new Set(waystones);
  const pos = sanitizePlace(repairs, 'pos', subRecord(raw, 'pos'), flagTableSet.rooms, null);
  const respawn = sanitizePlace(repairs, 'respawn', subRecord(raw, 'respawn'), flagTableSet.rooms, waystoneSet);

  const moths = idList(repairs, 'moths', field(raw, 'moths'), CAP.moths, function (moth) {
    return MAP_MOTH.get(moth);
  });

  // Flags: the closed set only. The derived ones are recomputed, never trusted.
  const flagNames = flagMap();
  const fileFlags = idList(repairs, 'flags', field(raw, 'flags'), flagNames.size, canonFlag);
  const want = derivedFor(relicsOut, kindlingsOut, moths.length);
  const wantSet = new Set(want);
  /** @type {string[]} */
  const flags = [];
  let derivedFix = false;
  for (let i = 0; i < fileFlags.length; i++) {
    const fileFlag = fileFlags[i];
    if (flagTableSet.derived.has(fileFlag)) {
      if (wantSet.has(fileFlag)) wantSet.delete(fileFlag);
      else {
        derivedFix = true;
        continue;
      }
    }
    flags.push(fileFlag);
  }
  for (let i = 0; i < want.length; i++) {
    if (wantSet.has(want[i])) {
      flags.push(want[i]);
      derivedFix = true;
    }
  }
  if (derivedFix) {
    fix(repairs, 'flags.derived');
    flags.sort(compare);
  }

  const quests = sanitizeQuests(repairs, field(raw, 'quests'));
  const codex = idList(repairs, 'codex', field(raw, 'codex'), CAP.codex, function (entry) {
    return flagTableSet.codex.get(entry === LEGACY_WARDENS_CODEX ? WARDENS_CODEX : entry);
  });
  const rooms = sanitizeRooms(repairs, field(raw, 'rooms'), flagTableSet.rooms);
  const hubVisits = wholeNumber(repairs, 'hubVisits', field(raw, 'hubVisits'), 0, LIMITS.hubVisits, 0);

  const ring = subRecord(raw, 'ring');
  if (ring === null) fix(repairs, 'ring');
  const ringOut = {
    best: integerIn(repairs, ring, 'ring', 'best', 0, 3, 0),
    wins: integerIn(repairs, ring, 'ring', 'wins', 0, LIMITS.ringWins, 0),
  };
  const tally = subRecord(raw, 'tally');
  if (tally === null) fix(repairs, 'tally');
  const tallyOut = {
    time: tally === null ? 0 : finiteNumber(repairs, 'tally.time', field(tally, 'time'), 0, LIMITS.time, 0),
    deaths: integerIn(repairs, tally, 'tally', 'deaths', 0, LIMITS.deaths, 0),
    kills: integerIn(repairs, tally, 'tally', 'kills', 0, LIMITS.kills, 0),
  };
  const difficulty = pick(repairs, 'difficulty', field(raw, 'difficulty'), MAP_DIFFICULTY, 'adventure');
  const seed = field(raw, 'rngSeed');
  /** @type {number} */
  let rngSeed;
  if (
    typeof seed === 'number' &&
    Number.isFinite(seed) &&
    Math.floor(seed) === seed &&
    seed >= 0 &&
    seed <= 4294967295
  ) {
    rngSeed = seed === 0 ? 0 : seed;
  } else {
    fix(repairs, 'rngSeed');
    rngSeed = environment.seed() >>> 0;
  }

  const meta = subRecord(raw, 'meta');
  if (meta === null) fix(repairs, 'meta');
  /** @type {GameState['meta']} */
  const metaOut = {
    savedAt: meta === null ? 0 : numberOr(repairs, 'meta.savedAt', field(meta, 'savedAt'), 0, 9e15, 0),
    kind: meta === null ? 'auto' : pick(repairs, 'meta.kind', field(meta, 'kind'), MAP_KIND, 'auto'),
    build: '',
  };
  if (meta !== null) {
    const build = field(meta, 'build');
    if (typeof build === 'string' && build.length <= 24 && BUILD_PATTERN.test(build)) metaOut.build = build;
    else fix(repairs, 'meta.build');
  }

  /** @type {SaveData} the whole save, in the key order of 5.2 */
  const save = {
    format: FORMAT,
    v: schema.version,
    hero: heroOut,
    gear: gearOut,
    res: resourcesOut,
    relics: relicsOut,
    kindlings: kindlingsOut,
    pos,
    respawn,
    waystones,
    flags,
    quests,
    codex,
    moths,
    rooms,
    hubVisits,
    ring: ringOut,
    tally: tallyOut,
    difficulty,
    rngSeed,
    meta: metaOut,
  };
  // Last: hp and aether against freshly computed stats.
  const maxima = environment.maxima(save);
  const maxHp =
    isRecord(maxima) && typeof maxima.maxHp === 'number' && Number.isFinite(maxima.maxHp) && maxima.maxHp >= 1
      ? maxima.maxHp
      : 1;
  const maxAether =
    isRecord(maxima) &&
    typeof maxima.maxAether === 'number' &&
    Number.isFinite(maxima.maxAether) &&
    maxima.maxAether >= 0
      ? maxima.maxAether
      : 0;
  const hp = field(hero, 'hp'),
    aether = field(hero, 'aether');
  if (typeof hp === 'number' && Number.isFinite(hp) && hp >= 1 && hp <= maxHp) save.hero.hp = hp;
  else {
    fix(repairs, 'hero.hp');
    save.hero.hp = maxHp;
  }
  if (typeof aether === 'number' && Number.isFinite(aether) && aether >= 0 && aether <= maxAether) {
    save.hero.aether = aether === 0 ? 0 : aether;
  } else {
    fix(repairs, 'hero.aether');
    save.hero.aether = maxAether;
  }

  return { save, fixes: repairs.count, fixed: repairs.list };
}

// ---------------------------------------------------------------- parse and migrate

/**
 * Whether a value is a format version: a whole number from 1 up (checked in the order type, finite, floor, range).
 * @param {unknown} value the value
 * @returns {value is number} true for a version
 */
function isVersion(value) {
  return typeof value === 'number' && Number.isFinite(value) && Math.floor(value) === value && value >= 1;
}

/**
 * The build that wrote a save, for a newer-version refusal.
 * @param {Record<string, unknown>} raw the parsed save
 * @returns {string} its meta.build when that is a valid build text, else ''
 */
function readBuild(raw) {
  const meta = subRecord(raw, 'meta');
  if (meta === null) return '';
  const build = field(meta, 'build');
  return typeof build === 'string' && build.length <= 24 && BUILD_PATTERN.test(build) ? build : '';
}

/**
 * The first look at a text: size, JSON, shape, format, version. Nothing else is read here.
 * @param {unknown} text the text
 * @param {number} max the size cap, in characters
 * @returns {{ kind: 'empty' } | { kind: 'bad', reason: string } | { kind: 'newer', build: string }
 *   | { kind: 'save', version: number, raw: Record<string, unknown> }} what it is
 */
function head(text, max) {
  if (text === null || text === undefined) return { kind: 'empty' };
  if (typeof text !== 'string') return { kind: 'bad', reason: 'not_json' };
  if (text.length > max) return { kind: 'bad', reason: 'too_big' };
  /** @type {unknown} */
  let raw;
  try {
    raw = JSON.parse(stripBom(text));
  } catch {
    return { kind: 'bad', reason: 'not_json' };
  }
  if (!isRecord(raw)) return { kind: 'bad', reason: 'not_save' };
  if (!own(raw, 'format') || (raw.format !== FORMAT && raw.format !== LEGACY_FORMAT)) {
    return { kind: 'bad', reason: 'not_save' };
  }
  const version = field(raw, 'v');
  if (!isVersion(version)) return { kind: 'bad', reason: 'not_save' };
  if (version > schema.version) return { kind: 'newer', build: readBuild(raw) };
  return { kind: 'save', version, raw };
}

/**
 * Runs the migration chain: v(n) -> v(n + 1) steps, in order, up to the current version.
 * @param {unknown} raw a parsed save that already passed the format and version check
 * @returns {unknown} the save at the current version; anything that is not an object comes back unchanged
 * @throws {Error} when a step is missing or returns something other than an object at the next version
 */
function migrate(raw) {
  if (!isRecord(raw)) return raw;
  let current = raw,
    version = field(raw, 'v');
  if (!isVersion(version)) return raw;
  while (version < schema.version) {
    const step = schema.migrations[version - 1];
    if (typeof step !== 'function') throw new Error('no migration from v' + version);
    const next = step(current);
    if (!isRecord(next) || field(next, 'v') !== version + 1) {
      throw new Error('migration from v' + version + ' gave a bad object');
    }
    current = next;
    version++;
  }
  return current;
}

/**
 * parse() with a size cap of `max` characters: the import path allows a larger file than a stored slot.
 * @param {unknown} text the text
 * @param {number} max the size cap, in characters
 * @returns {ParseResult} as parse
 */
function parseMax(text, max) {
  const header = head(text, max);
  if (header.kind === 'empty') return { ok: false, reason: 'not_json' };
  if (header.kind === 'bad') return { ok: false, reason: header.reason };
  if (header.kind === 'newer') return { ok: false, reason: 'newer_version', build: header.build };
  let out;
  try {
    out = sanitize(migrate(header.raw));
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
  if (out.save === null) return { ok: false, reason: 'corrupt' };
  return { ok: true, save: out.save, fixes: out.fixes, v: header.version, fixed: out.fixed };
}
/**
 * Parses a stored save text: size cap, JSON.parse inside try, the version check, the migration chain, sanitize.
 * @param {string} text the text, with at most one byte-order mark
 * @returns {ParseResult} ok with the sanitized save and the version it was written at; or not ok with the reason:
 *   'not_json', 'not_save', 'too_big', 'corrupt', or 'newer_version' with the build that wrote it
 */
function parse(text) {
  return parseMax(text, MAX_TEXT);
}

// ---------------------------------------------------------------- serialize, and state <-> save

/**
 * A set of a state (a Set) or of a save (an array) as a sorted array.
 * @param {unknown} value the set
 * @returns {unknown[]} its entries, sorted; [] when it is neither
 */
function listOf(value) {
  if (value instanceof Set) return Array.from(value).sort(compare);
  if (Array.isArray(value)) return value.slice().sort(compare);
  return [];
}
/**
 * The rows of a table of a state (a Map from id to row) or of a save (an array of rows with an id), sorted by id.
 * @template {{ id: unknown }} R
 * @param {unknown} value the table
 * @param {(id: unknown, row: Record<string, unknown>) => R} make the saved row of one id and its row
 * @returns {R[]} a row for each row that is an object, sorted by id; [] when it is neither
 */
function rowsOf(value, make) {
  /** @type {R[]} */
  const out = [];
  if (value instanceof Map) {
    value.forEach(function (row, id) {
      if (isRecord(row)) out.push(make(id, row));
    });
  } else if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      /** @type {unknown} */
      const row = value[i];
      if (isRecord(row)) out.push(make(row.id, row));
    }
  }
  return out.sort(compareId);
}
/**
 * A quest's saved row.
 * @param {unknown} id the quest id
 * @param {Record<string, unknown>} quest its state
 * @returns {{ id: unknown, s: unknown, step: unknown, n: unknown }} the row of 5.2
 */
function questRow(id, quest) {
  return { id, s: quest.s, step: quest.step, n: quest.n };
}
/**
 * A room's saved row.
 * @param {unknown} id the room id
 * @param {Record<string, unknown>} room its stamps
 * @returns {{ id: unknown, c: unknown, n: unknown, nb: unknown, h: unknown }} the row of 5.2
 */
function roomRow(id, room) {
  return { id, c: room.c, n: room.n, nb: room.nb, h: room.h };
}
/**
 * A value as an object to read fields from.
 * @param {unknown} value the value
 * @returns {Record<string, unknown>} the value when it is a plain object, else an empty one
 */
function objectOrEmpty(value) {
  return isRecord(value) ? value : {};
}
/**
 * The flags of a save text. The derived flags (has.*, kindling.*, kindlings.N, moths.N) in it are always the computed
 * ones (5.2), whatever the state's own flag set holds for those names.
 * @param {Record<string, unknown>} state the state or the save
 * @returns {unknown[]} its flags that are not derived names, with the derived flags it has, sorted
 */
function flagList(state) {
  const all = listOf(state.flags),
    derived = flagTables().derived;
  /** @type {unknown[]} */
  const out = [];
  for (let i = 0; i < all.length; i++) {
    const flag = all[i];
    // derived.has() is false for anything but a string, so a flag that is not a string stays in the list.
    if (typeof flag !== 'string' || !derived.has(flag)) out.push(flag);
  }
  const mothCount = state.moths instanceof Set ? state.moths.size : Array.isArray(state.moths) ? state.moths.length : 0;
  const derivedFlags = derivedFor(objectOrEmpty(state.relics), objectOrEmpty(state.kindlings), mothCount);
  for (let i = 0; i < derivedFlags.length; i++) out.push(derivedFlags[i]);
  return out.sort(compare);
}

/**
 * Builds the object of 5.2 from the state of 5.1 (Sets and Maps) or from a sanitized save (sorted arrays). A plain
 * copy, key by key. Apart from the derived flags it repairs nothing: the pre-write check is what refuses a bad state.
 * @param {unknown} state the state or the save; any part of it may be missing
 * @param {SaveMetaFields | null} meta the meta to write, or null for the state's own
 * @returns {Record<string, unknown>} the object of 5.2, its values as the state holds them
 */
function plain(state, meta) {
  const stateObject = objectOrEmpty(state),
    hero = objectOrEmpty(stateObject.hero),
    look = objectOrEmpty(hero.look),
    attributes = objectOrEmpty(hero.attrs),
    resources = objectOrEmpty(stateObject.res),
    keys = objectOrEmpty(resources.keys);
  const metaRecord = meta || objectOrEmpty(stateObject.meta);
  /** @type {Record<string, unknown>} */
  const attributesOut = {};
  /** @type {Record<string, unknown>} */
  const gearOut = {};
  /** @type {Record<string, unknown>} */
  const keysOut = {};
  /** @type {Record<string, unknown>} */
  const relicsOut = {};
  /** @type {Record<string, unknown>} */
  const kindlingsOut = {};
  const out = {
    format: FORMAT,
    v: schema.version,
    hero: {
      name: hero.name,
      cls: hero.cls,
      boon: hero.boon,
      look: { cloak: look.cloak, skin: look.skin, hair: look.hair, style: look.style },
      level: hero.level,
      xp: hero.xp,
      attrs: attributesOut,
      points: hero.points,
      talents: listOf(hero.talents),
      hearts: hero.hearts,
      hp: hero.hp,
      aether: hero.aether,
    },
    gear: gearOut,
    res: {
      glim: resources.glim,
      resin: resources.resin,
      glass: resources.glass,
      ore: resources.ore,
      core: resources.core,
      keys: keysOut,
    },
    relics: relicsOut,
    kindlings: kindlingsOut,
    pos: { room: objectOrEmpty(stateObject.pos).room, spawn: objectOrEmpty(stateObject.pos).spawn },
    respawn: { room: objectOrEmpty(stateObject.respawn).room, spawn: objectOrEmpty(stateObject.respawn).spawn },
    waystones: listOf(stateObject.waystones),
    flags: flagList(stateObject),
    quests: rowsOf(stateObject.quests, questRow),
    codex: listOf(stateObject.codex),
    moths: listOf(stateObject.moths),
    rooms: rowsOf(stateObject.rooms, roomRow),
    hubVisits: stateObject.hubVisits,
    ring: { best: objectOrEmpty(stateObject.ring).best, wins: objectOrEmpty(stateObject.ring).wins },
    tally: {
      time: objectOrEmpty(stateObject.tally).time,
      deaths: objectOrEmpty(stateObject.tally).deaths,
      kills: objectOrEmpty(stateObject.tally).kills,
    },
    difficulty: stateObject.difficulty,
    rngSeed: stateObject.rngSeed,
    meta: { savedAt: metaRecord.savedAt, kind: metaRecord.kind, build: metaRecord.build },
  };
  for (let i = 0; i < ATTRIBUTE_IDS.length; i++) attributesOut[ATTRIBUTE_IDS[i]] = attributes[ATTRIBUTE_IDS[i]];
  for (let i = 0; i < GEAR_SLOTS.length; i++) gearOut[GEAR_SLOTS[i]] = objectOrEmpty(stateObject.gear)[GEAR_SLOTS[i]];
  for (let i = 0; i < REGION_IDS.length; i++) keysOut[REGION_IDS[i]] = keys[REGION_IDS[i]];
  for (let i = 0; i < RELIC_IDS.length; i++) relicsOut[RELIC_IDS[i]] = objectOrEmpty(stateObject.relics)[RELIC_IDS[i]];
  for (let i = 0; i < KINDLING_IDS.length; i++) {
    kindlingsOut[KINDLING_IDS[i]] = objectOrEmpty(stateObject.kindlings)[KINDLING_IDS[i]];
  }
  return out;
}
/**
 * The save text of a state.
 * @param {unknown} state the state or the save, as plain() reads it
 * @param {SaveMetaFields | null} meta the meta to write, or null for the state's own
 * @returns {string} the text; '' when it cannot be written
 */
function serializeWith(state, meta) {
  try {
    return JSON.stringify(plain(state, meta));
  } catch {
    return '';
  }
}
/**
 * The save text of a state or a sanitized save: plain JSON of the 5.2 shape, without a write time.
 * @param {Omit<GameState, 'slot'> | SaveData} state the live state (5.1 shape; its slot is not saved) or a sanitized
 *   save
 * @returns {string} the text; '' when it cannot be written
 */
function serialize(state) {
  return serializeWith(state, null);
}

/**
 * Turns a sanitized save into the in-memory shape of 5.1 (Sets and Maps), as fresh objects. `slot` is not saved:
 * Save.load adds it; `session` is the state module's to add.
 * @param {SaveData} save a sanitized save
 * @returns {Omit<GameState, 'slot'>} every field of the state but `slot`
 */
function toState(save) {
  const heroState = save.hero;
  /** @type {GameState['quests']} */
  const quests = new Map();
  /** @type {GameState['rooms']} */
  const rooms = new Map();
  for (let i = 0; i < save.quests.length; i++) {
    const quest = save.quests[i];
    quests.set(quest.id, { s: quest.s, step: quest.step, n: quest.n });
  }
  for (let i = 0; i < save.rooms.length; i++) {
    const room = save.rooms[i];
    rooms.set(room.id, { c: room.c, n: room.n, nb: room.nb, h: room.h });
  }
  /** @type {Record<string, number>} small keys by region id */
  const keys = {};
  for (let i = 0; i < REGION_IDS.length; i++) keys[REGION_IDS[i]] = save.res.keys[REGION_IDS[i]];
  // attrs, gear, relics and kindlings list their keys in the order of ATTRIBUTE_IDS, GEAR_SLOTS, RELIC_IDS and
  // KINDLING_IDS.
  /** @type {Omit<GameState, 'slot'>} */
  const step = {
    v: schema.version,
    hero: {
      name: heroState.name,
      cls: heroState.cls,
      boon: heroState.boon,
      look: {
        cloak: heroState.look.cloak,
        skin: heroState.look.skin,
        hair: heroState.look.hair,
        style: heroState.look.style,
      },
      level: heroState.level,
      xp: heroState.xp,
      attrs: {
        might: heroState.attrs.might,
        vigor: heroState.attrs.vigor,
        swift: heroState.attrs.swift,
        focus: heroState.attrs.focus,
        luck: heroState.attrs.luck,
      },
      points: heroState.points,
      talents: heroState.talents.slice(),
      hearts: heroState.hearts,
      hp: heroState.hp,
      aether: heroState.aether,
    },
    gear: { focus: save.gear.focus, mantle: save.gear.mantle, greaves: save.gear.greaves, lantern: save.gear.lantern },
    res: {
      glim: save.res.glim,
      resin: save.res.resin,
      glass: save.res.glass,
      ore: save.res.ore,
      core: save.res.core,
      keys,
    },
    relics: { kindle: save.relics.kindle, windstep: save.relics.windstep, prism: save.relics.prism },
    kindlings: { root: save.kindlings.root, glass: save.kindlings.glass, cinder: save.kindlings.cinder },
    pos: { room: save.pos.room, spawn: save.pos.spawn },
    respawn: { room: save.respawn.room, spawn: save.respawn.spawn },
    waystones: new Set(save.waystones),
    flags: new Set(save.flags),
    quests,
    codex: new Set(save.codex),
    moths: new Set(save.moths),
    rooms,
    hubVisits: save.hubVisits,
    ring: { best: save.ring.best, wins: save.ring.wins },
    tally: { time: save.tally.time, deaths: save.tally.deaths, kills: save.tally.kills },
    difficulty: save.difficulty,
    rngSeed: save.rngSeed,
    meta: { savedAt: save.meta.savedAt, kind: save.meta.kind, build: save.meta.build },
  };
  return step;
}
/**
 * Gives a state from toState the slot it is loaded into, on the same object (Save.load).
 * @param {Omit<GameState, 'slot'> & { slot?: number }} state the state, as toState gave it
 * @param {number} slot 0, 1 or 2
 * @returns {asserts state is GameState} nothing; the state now has every field of GameState, `slot` among them
 */
function giveSlot(state, slot) {
  state.slot = slot;
}

// ---------------------------------------------------------------- the store, and what one session knows

/**
 * Whether a value is a slot number.
 * @param {unknown} slot the value
 * @returns {boolean} true for 0, 1 and 2
 */
function validSlot(slot) {
  return slot === 0 || slot === 1 || slot === 2;
}
/**
 * A stored text. A store that throws, or holds something other than a text, reads as empty.
 * @param {Store} store the storage seam
 * @param {string} key the key
 * @returns {string | null} the text, or null
 */
function storeGet(store, key) {
  try {
    const value = store.get(key);
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}
/**
 * Removes a key, and reads it back.
 * @param {Store} store the storage seam
 * @param {string} key the key
 * @returns {boolean} true when the key reads as empty afterwards
 */
function storeRemove(store, key) {
  try {
    store.remove(key);
  } catch {
    /* the read-back decides */
  }
  return storeGet(store, key) === null;
}
/**
 * One write, read back and compared. persisted: the store said it reached persistent storage and the read-back is
 * equal. held: the read-back is equal (the in-memory fallback of 3.22 gives held without persisted). Neither: the
 * write failed, and the key holds whatever the store left there.
 * @param {Store} store the storage seam
 * @param {string} key the key
 * @param {string} text the text to store
 * @returns {{ persisted: boolean, held: boolean }} what the write and its read-back found
 */
function storePut(store, key, text) {
  let said;
  try {
    said = store.set(key, text) === true;
  } catch {
    said = false;
  }
  const held = storeGet(store, key) === text;
  return { persisted: said && held, held };
}
/**
 * After a write whose read-back differed: puts the key back as it was, if the store left something else there. Best
 * effort. It never makes things worse: the key already holds a text nobody asked for.
 * @param {Store} store the storage seam
 * @param {string} key the key
 * @param {string | null} was its text before the write, or null when it had none
 */
function storeUndo(store, key, was) {
  if (storeGet(store, key) === was) return;
  if (was === null) storeRemove(store, key);
  else storePut(store, key, was);
}

// Per store, per slot, what this session knows:
//   loaded         { v, text, save, preUpdateDone } of the save Save.load read into the slot, or null
//   current        { name, heroClass, time } of the game that last used the slot (set by a load and by each write
//                  the store kept), or null when no game of this session owns it
//   dropPreUpdate  true while a replacement (New Game, Import) still waits for its first verified write
/** @type {WeakMap<Store, Session>} */
const sessions = new WeakMap();
/**
 * What this session knows of a store, made empty the first time the store is seen.
 * @param {Store} store the storage seam
 * @returns {Session} its record
 */
function sessionOf(store) {
  let session = sessions.get(store);
  if (!session) {
    session = { loaded: [null, null, null], current: [null, null, null], dropPreUpdate: [false, false, false] };
    sessions.set(store, session);
  }
  return session;
}
/**
 * What tells one game from another in a slot: the hero's name and class, and the play time so far.
 * @param {unknown} heroName the hero's name
 * @param {unknown} classId the hero's class
 * @param {unknown} time the play time, in seconds
 * @returns {GameKey | null} the key; null when the name or the class is not a text or the time not a number, which
 *   no game that was loaded or written has (see writeWith)
 */
function gameKey(heroName, classId, time) {
  return typeof heroName === 'string' && typeof classId === 'string' && typeof time === 'number'
    ? { name: heroName, heroClass: classId, time }
    : null;
}
/**
 * New Game takes the slot: whatever was loaded into it is no longer the game in play.
 * @param {Store} store the storage seam: Platform.storage, or a test's fake with the same get, set and remove
 * @param {number} slot 0, 1 or 2
 */
function beginWith(store, slot) {
  if (!validSlot(slot)) return;
  const session = sessionOf(store);
  session.loaded[slot] = null;
  session.current[slot] = null;
}

/**
 * What a stored text holds.
 * @param {string | null} text the stored text, or null when there is none
 * @returns {SlotText} empty; ok with the parse result; newer, with the build; or damaged, with the reason
 */
function classify(text) {
  if (text === null) return { state: 'empty' };
  const parsed = parse(text);
  if (parsed.ok) return { state: 'ok', result: parsed };
  if (parsed.reason === 'newer_version') return { state: 'newer', build: parsed.build };
  return { state: 'damaged', reason: parsed.reason };
}

// ---------------------------------------------------------------- the write path (3.22)

/**
 * Steps 2 to 7 of the write path (3.22).
 * @param {Store} store the storage seam
 * @param {number} slot 0, 1 or 2
 * @param {string} text the new main copy
 * @param {{ origin: OlderText | null, replace: boolean, dropPreUpdate: boolean }} options origin: the older-version
 *   text this game was loaded from (step 5), or null. replace: true when a different game takes the slot (New Game,
 *   Import); a slot whose copies are all unreadable is then refused. dropPreUpdate: true until the first verified write
 *   after such a replacement; the pre-update copy goes then
 * @returns {WriteResult} ok only for a verified write; else the reason, and `held` when the store kept the text for
 *   this session
 */
function commit(store, slot, text, options) {
  const kMain = SLOT_KEYS[slot],
    kBackup = BACKUP_KEYS[slot],
    kPreUpdate = PRE_UPDATE_KEYS[slot];
  // 2. Pre-write check: the new text must load, with zero fixes, and fit the cap.
  if (typeof text !== 'string' || text.length === 0) {
    Log.error('save: the state could not be serialized');
    return { ok: false, reason: 'corrupt' };
  }
  if (text.length > MAX_TEXT) {
    Log.error('save: the save text is ' + text.length + ' characters, the cap is ' + MAX_TEXT);
    return { ok: false, reason: 'too_big' };
  }
  const check = parse(text);
  if (!check.ok || check.fixes !== 0 || check.v !== schema.version) {
    Log.error(
      'save: the pre-write check refused the state' +
        (check.ok ? ' (repairs needed: ' + check.fixed.join(', ') + ')' : ' (' + check.reason + ')'),
    );
    return { ok: false, reason: 'corrupt' };
  }
  // 3. A slot saved by a newer build is locked.
  const mainText = storeGet(store, kMain),
    backupText = storeGet(store, kBackup);
  const main = classify(mainText);
  if (main.state === 'newer' || head(backupText, MAX_TEXT).kind === 'newer') return { ok: false, reason: 'locked' };
  // A slot that holds only unreadable text is never written over by another game. Erase comes first.
  if (options.replace) {
    const backup = classify(backupText);
    if ((main.state === 'damaged' && backup.state !== 'ok') || (main.state === 'empty' && backup.state === 'damaged')) {
      return { ok: false, reason: 'locked' };
    }
  }
  let persisted = true;
  // 4. The main copy becomes the backup, only if it parses ok at the current version and differs from it. (A text
  // classified ok is not null: classify(null) is 'empty'.)
  if (main.state === 'ok' && mainText !== null && main.result.v === schema.version && mainText !== backupText) {
    const backupPut = storePut(store, kBackup, mainText);
    if (!backupPut.held) {
      storeUndo(store, kBackup, backupText);
      return { ok: false, reason: 'storage' };
    } // stop: the main copy is still good
    if (!backupPut.persisted) persisted = false;
  }
  // 5. Keep the text a migration started from, once.
  const origin = options.origin;
  if (origin && !origin.preUpdateDone) {
    const preUpdateText = storeGet(store, kPreUpdate);
    let same = false;
    if (preUpdateText !== null) {
      const preUpdateParsed = parse(preUpdateText);
      same = preUpdateParsed.ok && preUpdateParsed.v === origin.version;
    }
    if (!same) {
      const preUpdatePut = storePut(store, kPreUpdate, origin.text);
      if (!preUpdatePut.held) {
        storeUndo(store, kPreUpdate, preUpdateText);
        return { ok: false, reason: 'storage' };
      } // stop: the main copy still holds the old text
      if (!preUpdatePut.persisted) persisted = false;
    }
    origin.preUpdateDone = true;
  }
  // 6. Write the main copy. Read it back. Compare.
  const mainPut = storePut(store, kMain, text);
  // 7. The compare failed. The backup still holds the previous good save. If the store left a broken
  // text in the main key, the text that was there before is put back (or the key removed if it was empty).
  if (!mainPut.held) {
    storeUndo(store, kMain, mainText);
    return { ok: false, reason: 'storage' };
  }
  if (!mainPut.persisted) persisted = false;
  if (!persisted) return { ok: false, reason: 'storage', held: true };
  // The pre-update copy of the game that used to own this slot goes at the first verified write.
  if (options.dropPreUpdate && storeGet(store, kPreUpdate) !== null) storeRemove(store, kPreUpdate);
  return { ok: true };
}

/**
 * The build text this build writes into a save's meta.
 * @returns {string} BUILD when it is a valid build text, else ''
 */
function buildText() {
  const build = typeof BUILD === 'string' ? BUILD : '';
  return build.length <= 24 && BUILD_PATTERN.test(build) ? build : '';
}
/**
 * The clock for a save's meta: environment.now() as a whole number of milliseconds from 0 to 9e15.
 * @returns {number} the time; 0 when the clock gives no finite number from 0 up
 */
function nowMs() {
  const now = environment.now();
  if (typeof now !== 'number' || !Number.isFinite(now) || now < 0) return 0;
  return now > 9e15 ? 9e15 : Math.floor(now);
}

/**
 * The write path (3.22): checks the state, writes the main copy and the backup, and reads them back. With the
 * in-memory fallback the copies are kept current but nothing counts as saved: reason 'storage', and `held: true`
 * says the store holds the new text for this session.
 * @param {Store} store the storage seam: Platform.storage, or a test's fake with the same get, set and remove
 * @param {number} slot 0, 1 or 2
 * @param {Omit<GameState, 'slot'>} state the live state (its own slot is not read: `slot` says where it goes)
 * @param {'auto' | 'manual' | 'waystone'} kind what asked for the save
 * @returns {WriteResult} ok only for a verified write; else the reason:
 *   'storage', 'corrupt', 'too_big' or 'locked'
 */
function writeWith(store, slot, state, kind) {
  if (!validSlot(slot) || KINDS.indexOf(kind) < 0 || !isRecord(state)) {
    Log.error('save: bad arguments to the write path');
    return { ok: false, reason: 'corrupt' };
  }
  const session = sessionOf(store),
    loaded = session.loaded[slot],
    current = session.current[slot];
  const hero = objectOrEmpty(state.hero),
    time = objectOrEmpty(state.tally).time;
  // The same game goes on if this session loaded or wrote the slot and the hero and the clock agree.
  // A hero's name and class never change and play time never runs backwards, so anything else is
  // another game taking the slot (New Game), also when Save.begin was not called.
  const continues =
    current !== null &&
    hero.name === current.name &&
    hero.cls === current.heroClass &&
    typeof time === 'number' &&
    time >= current.time;
  const meta = { savedAt: nowMs(), kind, build: buildText() };
  const text = serializeWith(state, meta);
  // loaded.text is a string exactly when loaded.version was below schema.version at the load, and schema changes only
  // through the test seam _test.setVersion, which does nothing in the release build: there the text test is true
  // whenever the version is.
  const origin =
    continues && loaded !== null && loaded.text !== null && loaded.version < schema.version ? loaded : null;
  const wantDrop = !continues || session.dropPreUpdate[slot];
  const result = commit(store, slot, text, { origin, replace: !continues, dropPreUpdate: wantDrop });
  if (result.ok || result.held === true) {
    state.meta = meta;
    // A write the store kept passed the pre-write check, which reads the name and class back as text and the play
    // time as a number; the state the game hands over (Game) holds them as such, so gameKey always makes a key here.
    session.current[slot] = gameKey(hero.name, hero.cls, time);
    if (!continues) session.loaded[slot] = null;
    // Still owed if the write was not verified, or if the store would not remove the copy.
    session.dropPreUpdate[slot] = wantDrop && (!result.ok || storeGet(store, PRE_UPDATE_KEYS[slot]) !== null);
  }
  return result;
}

// ---------------------------------------------------------------- the load path (3.22)

/**
 * The load path (3.22): the main copy, or the backup when the main copy is damaged. A slot written by a newer build
 * is never loaded, from either copy; an erased slot is recovered, not loaded.
 * @param {Store} store the storage seam: Platform.storage, or a test's fake with the same get, set and remove
 * @param {number} slot 0, 1 or 2
 * @returns {(ParseOk & { restored: boolean }) | Refusal} ok with the sanitized save (restored: it came from the backup); or the
 *   reason, with the newer build when there is one
 */
function loadWith(store, slot) {
  if (!validSlot(slot)) return { ok: false, reason: 'not_save' };
  const mainText = storeGet(store, SLOT_KEYS[slot]);
  const main = classify(mainText);
  /** @type {ParseOk} */
  let from;
  /** @type {string | null} */
  let text;
  let restored = false;
  if (main.state === 'ok') {
    from = main.result;
    text = mainText;
  } else if (main.state === 'newer') {
    return { ok: false, reason: 'newer_version', build: main.build };
  } // never the backup
  else {
    const backupText = storeGet(store, BACKUP_KEYS[slot]);
    const backup = classify(backupText);
    if (backup.state === 'newer') return { ok: false, reason: 'newer_version', build: backup.build };
    // An erased slot is recovered, not loaded.
    if (main.state === 'empty') return { ok: false, reason: backup.state === 'damaged' ? backup.reason : 'not_save' };
    if (backup.state !== 'ok') return { ok: false, reason: main.reason };
    from = backup.result;
    text = backupText;
    restored = true;
  }
  const session = sessionOf(store);
  // text is not null here: it was classified ok, and classify(null) is 'empty'.
  session.loaded[slot] =
    from.v < schema.version && text !== null
      ? { version: from.v, text, save: from.save, preUpdateDone: false }
      : { version: from.v, text: null, save: from.save, preUpdateDone: false };
  session.current[slot] = gameKey(from.save.hero.name, from.save.hero.cls, from.save.tally.time);
  session.dropPreUpdate[slot] = false;
  return { ok: true, save: from.save, restored, fixes: from.fixes, v: from.v, fixed: from.fixed };
}

// ---------------------------------------------------------------- summaries, erase, recover

/**
 * What the slots screen shows of a sanitized save.
 * @param {SaveData} save the save
 * @param {boolean} preUpdate whether the slot keeps a pre-update copy
 * @param {boolean} fromBackup whether the save was read from the backup
 * @returns {GameSummary} its summary; fromBackup is there only when true
 */
function summaryOf(save, preUpdate, fromBackup) {
  /** @type {unknown} the registered room definition, read as data */
  const definition = Registry.get('room', save.pos.room);
  const regionId =
    isRecord(definition) && typeof definition.region === 'string' && isOneOf(REGION_IDS, definition.region)
      ? definition.region
      : regionOfRoom(save.pos.room);
  const roomName = Strings.resolve(
    'room.' + save.pos.room + '.name',
    isRecord(definition) && typeof definition.name === 'string' ? definition.name : '',
  );
  /** @type {GameSummary} */
  const summary = {
    name: save.hero.name,
    heroClass: save.hero.cls,
    level: save.hero.level,
    regionId,
    roomName,
    playTime: save.tally.time,
    savedAt: save.meta.savedAt,
    kind: save.meta.kind,
    pre: preUpdate,
  };
  if (fromBackup) summary.fromBackup = true;
  return summary;
}
/**
 * Whether the slot keeps a pre-update copy that still parses as an older-version save.
 * @param {Store} store the storage seam
 * @param {number} slot 0, 1 or 2
 * @returns {boolean} true when it does
 */
function preUpdateExists(store, slot) {
  const text = storeGet(store, PRE_UPDATE_KEYS[slot]);
  if (text === null) return false;
  const parsed = parse(text);
  return parsed.ok && parsed.v < schema.version;
}
/**
 * One slot's summary, from the main copy or else the backup.
 * @param {Store} store the storage seam
 * @param {number} slot the slot, 0 to 2
 * @returns {SlotSummary | null} a summary, { locked }, { erased }, { damaged }, or null when empty
 */
function summaryWith(store, slot) {
  const main = classify(storeGet(store, SLOT_KEYS[slot]));
  if (main.state === 'newer') return { locked: 'newer_version', build: main.build };
  if (main.state === 'ok') return summaryOf(main.result.save, preUpdateExists(store, slot), false);
  const backup = classify(storeGet(store, BACKUP_KEYS[slot]));
  if (backup.state === 'newer') return { locked: 'newer_version', build: backup.build };
  if (main.state === 'empty') {
    if (backup.state === 'ok') return { erased: true };
    if (backup.state === 'damaged') return { damaged: backup.reason };
    return null;
  }
  if (backup.state === 'ok') return summaryOf(backup.result.save, preUpdateExists(store, slot), true);
  return { damaged: main.reason };
}
/**
 * The three slots as the slots screen shows them.
 * @param {Store} store the storage seam: Platform.storage, or a test's fake with the same get, set and remove
 * @returns {(SlotSummary | null)[]} per slot: { name, heroClass, level, regionId, roomName, playTime, savedAt, kind,
 *   pre, fromBackup? }; { locked: 'newer_version', build }; { erased: true }; { damaged: reason }; or null when empty
 */
function summariesWith(store) {
  return [summaryWith(store, 0), summaryWith(store, 1), summaryWith(store, 2)];
}

/**
 * Erases a slot. Removes the main copy and keeps it as the backup, so Recover gives back exactly the erased game.
 * The copy follows the write path's step 4: only a main copy that parses at the current version, and differs from
 * the backup, becomes the backup; a backup saved by a newer build is never written over (step 3). If the copy is not
 * kept, nothing is removed. On a slot with no main copy it removes the backup: that is the second, final step, and
 * the only way to clear a locked or damaged backup. The pre-update copy is left alone.
 * @param {Store} store the storage seam: Platform.storage, or a test's fake with the same get, set and remove
 * @param {number} slot 0, 1 or 2
 * @returns {boolean} false for a bad slot, or when storage refused the change
 */
function eraseWith(store, slot) {
  if (!validSlot(slot)) return false;
  const mainText = storeGet(store, SLOT_KEYS[slot]);
  if (mainText !== null) {
    const main = classify(mainText),
      backupText = storeGet(store, BACKUP_KEYS[slot]);
    if (
      main.state === 'ok' &&
      main.result.v === schema.version &&
      mainText !== backupText &&
      head(backupText, MAX_TEXT).kind !== 'newer'
    ) {
      const backupPut = storePut(store, BACKUP_KEYS[slot], mainText);
      if (!backupPut.held) {
        storeUndo(store, BACKUP_KEYS[slot], backupText);
        return false;
      } // the main copy stays
    }
    return storeRemove(store, SLOT_KEYS[slot]);
  }
  if (storeGet(store, BACKUP_KEYS[slot]) !== null) return storeRemove(store, BACKUP_KEYS[slot]);
  return true;
}

/**
 * Puts the backup back as the main copy, through the normal write path. Only for an erased slot.
 * @param {Store} store the storage seam: Platform.storage, or a test's fake with the same get, set and remove
 * @param {number} slot 0, 1 or 2
 * @returns {WriteResult} as writeWith; reason 'locked' when the slot is not
 *   erased or the backup is newer, 'not_save' or the damage when there is no good backup
 */
function recoverWith(store, slot) {
  if (!validSlot(slot)) return { ok: false, reason: 'not_save' };
  if (storeGet(store, SLOT_KEYS[slot]) !== null) return { ok: false, reason: 'locked' };
  const backupText = storeGet(store, BACKUP_KEYS[slot]);
  const backup = classify(backupText);
  if (backup.state === 'newer') return { ok: false, reason: 'locked' };
  if (backup.state !== 'ok') return { ok: false, reason: backup.state === 'empty' ? 'not_save' : backup.reason };
  // backupText is not null here: it was classified ok, and classify(null) is 'empty'.
  const origin =
    backup.result.v < schema.version && backupText !== null
      ? { version: backup.result.v, text: backupText, save: backup.result.save, preUpdateDone: false }
      : null;
  return commit(store, slot, serialize(backup.result.save), { origin, replace: false, dropPreUpdate: false });
}

// ---------------------------------------------------------------- export and import

/**
 * A 32-bit number as 8 lower-case hex digits.
 * @param {number} value the number
 * @returns {string} its low 32 bits, unsigned, as 8 hex digits
 */
function hex8(value) {
  const hex = (value >>> 0).toString(16);
  return '00000000'.slice(hex.length) + hex;
}
/**
 * The same JSON text as the slot, plus "check": FNV-1a of the text without that field (5.2).
 * @param {string} text a save text
 * @returns {string} the text with the check as its last field; the text as it is when it does not end in '}'
 */
function withCheck(text) {
  if (text.length < 3 || text.charCodeAt(text.length - 1) !== 125) return text;
  return text.slice(0, text.length - 1) + ',"check":"' + hex8(hashText(text)) + '"}';
}
/**
 * Takes the check field off an imported text.
 * @param {string} text the imported text
 * @returns {{ text: string, check: 'ok' | 'bad' | 'none' }} the text without the check, and whether the check matched
 *   it ('none' when there is no check)
 */
function splitCheck(text) {
  const match = text.length <= MAX_IMPORT ? CHECK_TAIL.exec(text) : null;
  if (match === null) return { text, check: 'none' };
  const base = text.slice(0, match.index) + '}';
  return { text: base, check: hex8(hashText(base)) === match[1] ? 'ok' : 'bad' };
}
/**
 * Parses an imported file's text, with the larger import cap. A wrong or missing check is a warning, not a
 * rejection: the data is sanitized either way.
 * @param {unknown} text the file's text
 * @returns {(ParseOk & { check: string }) | Refusal} parse()'s result plus `check`: 'ok', 'bad' or 'none'; reason 'too_big'
 *   over MAX_IMPORT
 */
function importText(text) {
  if (typeof text !== 'string') return { ok: false, reason: 'not_json' };
  if (text.length > MAX_IMPORT) return { ok: false, reason: 'too_big' };
  const body = stripBom(text); // one BOM, as for a stored text
  if (body.startsWith('\uFEFF')) return { ok: false, reason: 'not_json' };
  const split = splitCheck(body);
  const parsed = parseMax(split.text, MAX_IMPORT);
  if (!parsed.ok) return parsed;
  return { ok: true, save: parsed.save, fixes: parsed.fixes, v: parsed.v, fixed: parsed.fixed, check: split.check };
}
/**
 * Writes an imported save into a slot: Save.serialize(result.save), never the file's own text, through the normal
 * write path. The slot then holds no game of this session.
 * @param {Store} store the storage seam: Platform.storage, or a test's fake with the same get, set and remove
 * @param {number} slot 0, 1 or 2
 * @param {SaveData} save the sanitized save from importText
 * @returns {WriteResult} as writeWith
 */
function importWriteWith(store, slot, save) {
  if (!validSlot(slot) || !isRecord(save)) return { ok: false, reason: 'corrupt' };
  const session = sessionOf(store);
  const result = commit(store, slot, serialize(save), { origin: null, replace: true, dropPreUpdate: true });
  if (result.ok || result.held === true) {
    session.loaded[slot] = null;
    session.current[slot] = null;
    session.dropPreUpdate[slot] = !result.ok || storeGet(store, PRE_UPDATE_KEYS[slot]) !== null;
  }
  return result;
}
/**
 * What Export hands to Platform.files.
 * @param {Store} store the storage seam: Platform.storage, or a test's fake with the same get, set and remove
 * @param {number} slot 0, 1 or 2
 * @param {'save' | 'pre' | 'damaged'} which 'save': the slot's loadable (or newer-version) text, untouched, plus the
 *   check field; 'pre': the pre-update copy, while it still parses as an older-version save, plus the check field;
 *   'damaged': both raw texts in one file, untouched by sanitize
 * @returns {{ kind: string, text: string } | null} null when there is nothing of that kind
 */
function exportTextWith(store, slot, which) {
  if (!validSlot(slot)) return null;
  const mainText = storeGet(store, SLOT_KEYS[slot]),
    backupText = storeGet(store, BACKUP_KEYS[slot]);
  if (which === 'save') {
    // A text classified ok or newer is not null: classify(null) is 'empty'.
    const mainKind = classify(mainText);
    if ((mainKind.state === 'ok' || mainKind.state === 'newer') && mainText !== null) {
      return { kind: 'save', text: withCheck(mainText) };
    }
    const backupKind = classify(backupText);
    if ((backupKind.state === 'ok' || backupKind.state === 'newer') && backupText !== null) {
      return { kind: 'save', text: withCheck(backupText) };
    }
    return null;
  }
  if (which === 'pre') {
    const text = storeGet(store, PRE_UPDATE_KEYS[slot]);
    if (text === null) return null;
    const parsed = parse(text);
    return parsed.ok && parsed.v < schema.version ? { kind: 'pre', text: withCheck(text) } : null;
  }
  if (which === 'damaged') {
    if (mainText === null && backupText === null) return null;
    const mainOr = mainText === null ? '' : mainText,
      backupOr = backupText === null ? '' : backupText;
    return {
      kind: 'damaged',
      text:
        'damaged save, slot ' +
        (slot + 1) +
        '\n== main copy, ' +
        mainOr.length +
        ' characters ==\n' +
        mainOr +
        '\n== backup copy, ' +
        backupOr.length +
        ' characters ==\n' +
        backupOr +
        '\n',
    };
  }
  return null;
}

/**
 * The game in play as an export text, for Export when the last save was refused and the slot still holds an older
 * game (Save.exportSlot(slot, 'live')). It is the text the write path would store, with the check field like any
 * other export. A state the pre-write check would refuse is repaired first, so the file always imports with no
 * repair.
 * @param {Omit<GameState, 'slot'> | null} state the live state (its slot is not read), or null with no game in play
 * @returns {{ kind: 'save', text: string } | null} null when there is no state, when it cannot be read as a save, or when the
 *   text is over the import cap
 */
function liveTextWith(state) {
  if (state === null || !isRecord(state)) return null;
  let text = serializeWith(state, { savedAt: nowMs(), kind: 'manual', build: buildText() });
  if (text.length === 0) return null;
  const parsed = parseMax(text, MAX_IMPORT);
  if (!parsed.ok || parsed.v !== schema.version) return null;
  if (parsed.fixes !== 0) text = serialize(parsed.save);
  const out = withCheck(text);
  return out.length > MAX_IMPORT ? null : { kind: 'save', text: out };
}

// ---------------------------------------------------------------- options and meta (stored apart)

/**
 * Whether this file passes an option value on: a finite number, a boolean or a string of at most 16 characters.
 * @param {unknown} value the stored value
 * @returns {value is string | number | boolean} true when it may be passed on
 */
function optionValueOk(value) {
  return (
    (typeof value === 'number' && Number.isFinite(value)) ||
    value === true ||
    value === false ||
    (typeof value === 'string' && value.length <= 16)
  );
}
/**
 * Parses the stored options. Reads only the keys in Options.KEYS, each with an own-property check, and passes on
 * only plain numbers, booleans and short strings. Options.apply then checks each value against its range or set.
 * @param {unknown} text the stored text
 * @returns {{ ok: boolean, values: Record<string, number | boolean | string>, newer: boolean }} ok false: the text is damaged and the defaults stand;
 *   newer: a newer build wrote it, so it is read but never written over
 */
function parseOptions(text) {
  const bad = { ok: false, values: {}, newer: false };
  if (typeof text !== 'string' || text.length > MAX_OPTIONS) return bad;
  /** @type {unknown} */
  let raw;
  try {
    raw = JSON.parse(stripBom(text));
  } catch {
    return bad;
  }
  if (!isRecord(raw)) return bad;
  const version = field(raw, 'v');
  if (!isVersion(version)) return bad;
  /** @type {Record<string, string | number | boolean>} */
  const values = {};
  for (let i = 0; i < Options.KEYS.length; i++) {
    const key = Options.KEYS[i];
    if (!own(raw, key)) continue;
    const value = raw[key];
    if (optionValueOk(value)) values[key] = value;
  }
  return { ok: true, values, newer: version > OPTIONS_VERSION };
}
/**
 * The options as their stored text.
 * @returns {string} JSON of v and each option, in Options.KEYS order
 */
function optionsText() {
  const snap = Options.snapshot();
  /** @type {Record<string, number | boolean | string>} */
  const out = { v: OPTIONS_VERSION };
  for (let i = 0; i < Options.KEYS.length; i++) out[Options.KEYS[i]] = snap[Options.KEYS[i]];
  return JSON.stringify(out);
}
/**
 * The meta record of a fresh install.
 * @returns {SaveMeta} a new record
 */
function metaDefaults() {
  return { v: META_VERSION, last: 0, canary: META_CANARY, exported: [0, 0, 0], played: [0, 0, 0] };
}
/**
 * Parses the stored meta record: { v: int, last: int 0..2, canary: one fixed string, exported: [3 numbers],
 * played?: [3 numbers] }. Anything else gives the defaults. `exported` is the clock time of each slot's last export
 * (ms); `played` is the play time (Game.tally.time, seconds) of the game that export held, for the reminder to export
 * after two hours of play. A meta text written before `played` existed reads as played [0, 0, 0].
 * @param {unknown} text the stored text
 * @returns {{ ok: boolean, meta: SaveMeta, newer: boolean }} ok false: damaged, and meta holds the defaults; newer: a
 *   newer build wrote it
 */
function parseMeta(text) {
  const bad = { ok: false, meta: metaDefaults(), newer: false };
  if (typeof text !== 'string' || text.length > MAX_META) return bad;
  /** @type {unknown} */
  let raw;
  try {
    raw = JSON.parse(stripBom(text));
  } catch {
    return bad;
  }
  if (!isRecord(raw)) return bad;
  const version = field(raw, 'v');
  if (!isVersion(version)) return bad;
  if (field(raw, 'canary') !== META_CANARY) return bad;
  const last = field(raw, 'last'),
    exported = field(raw, 'exported');
  if (last !== 0 && last !== 1 && last !== 2) return bad;
  if (!Array.isArray(exported) || exported.length !== 3) return bad;
  const meta = metaDefaults();
  meta.last = last;
  for (let i = 0; i < 3; i++) {
    /** @type {unknown} */
    const entry = exported[i];
    if (typeof entry !== 'number' || !Number.isFinite(entry) || entry < 0 || entry > 9e15) return bad;
    meta.exported[i] = Math.floor(entry);
  }
  if (own(raw, 'played')) {
    const played = field(raw, 'played');
    if (!Array.isArray(played) || played.length !== 3) return bad;
    for (let i = 0; i < 3; i++) {
      /** @type {unknown} */
      const entry = played[i];
      if (typeof entry !== 'number' || !Number.isFinite(entry) || entry < 0 || entry > LIMITS.time) return bad;
      meta.played[i] = Math.floor(entry);
    }
  }
  return { ok: true, meta, newer: version > META_VERSION };
}
/**
 * The meta record as its stored text, with exactly the fields parseMeta reads.
 * @param {SaveMeta} meta the record
 * @returns {string} its JSON
 */
function metaText(meta) {
  return JSON.stringify({
    v: META_VERSION,
    last: meta.last,
    canary: META_CANARY,
    exported: [meta.exported[0], meta.exported[1], meta.exported[2]],
    played: [meta.played[0], meta.played[1], meta.played[2]],
  });
}
/**
 * A play time as a whole number of seconds from 0 to LIMITS.time.
 * @param {unknown} time the play time
 * @returns {number} the time floored and capped; 0 for anything that is not a positive finite number
 */
function clampTime(time) {
  return typeof time === 'number' && Number.isFinite(time) && time > 0 ? Math.min(Math.floor(time), LIMITS.time) : 0;
}
/**
 * What an export of a slot adds to the meta record, so the export reminder knows which game was exported.
 *   - A slot that is not the one in play (or no game in play): its stored copy is the game that slot will load, so
 *     the export counts, with that copy's play time.
 *   - The slot in play: the export counts only when the file holds the game in play: 'live', or a stored copy of the
 *     same game (same hero name and class, play time not ahead of the game in play, the rule writeWith uses). A
 *     stored copy of another game (a New Game whose saves are refused leaves the old game in the slot) counts for
 *     nothing: the game in play was not exported, and its reminders go on.
 * The play time recorded is never ahead of the game in play.
 * @param {Store} store the storage seam: Platform.storage, or a test's fake with the same get, set and remove
 * @param {number} slot 0, 1 or 2
 * @param {string} which the export's kind, as exportSlot takes it
 * @param {GameState | null} state the game in play (environment.getState()), or null
 * @returns {{ played: number } | null} the play time of the game the file holds, or null to record nothing
 */
function exportRecord(store, slot, which, state) {
  const inPlay = isRecord(state) && state.slot === slot;
  const live = inPlay ? clampTime(objectOrEmpty(state.tally).time) : 0;
  if (which === 'live') return inPlay ? { played: live } : null;
  const summary = summaryWith(store, slot);
  if (!goodSummary(summary) || typeof summary.playTime !== 'number') return inPlay ? null : { played: 0 };
  const time = clampTime(summary.playTime);
  if (!inPlay) return { played: time };
  const hero = objectOrEmpty(state.hero),
    liveTime = objectOrEmpty(state.tally).time;
  // The game's play time is a number (Game.tally.time: 0 at a new game, a sanitized number after a load, plus
  // FIXED_STEP a frame), so the typeof test is true for every state the game hands over.
  if (
    summary.name !== hero.name ||
    summary.heroClass !== hero.cls ||
    (typeof liveTime === 'number' && summary.playTime > liveTime)
  ) {
    return null;
  }
  return { played: Math.min(time, live) };
}

// ---------------------------------------------------------------- the wired part (Platform.storage, Game, events)

/** @type {'ok' | 'session' | null} null until the first check */
let health = null;
// The last Save.write was refused, whatever the reason. Cleared by a good write, a load, or New Game.
let unsaved = false;
let storageFailTold = false; // save:fail with reason 'storage' is emitted once, not on every autosave
/** @type {(SlotSummary | null)[] | null} */
let cache = null; // Save.summaries() result until something changes
let meta = metaDefaults();
let metaFrozen = false,
  optionsFrozen = false; // a newer build wrote them: read, never rewritten
/** @type {number | null} */
let lastRev = null; // environment.rev() at the last load or verified write

/**
 * Storage health, checking the store the first time it is asked.
 * @returns {'ok' | 'session'} the health
 */
function healthNow() {
  if (health === null) health = Platform.storage.check() === 'ok' ? 'ok' : 'session';
  return health;
}
/** Stores the meta record, unless a newer build wrote the stored one. */
function writeMeta() {
  if (!metaFrozen) Platform.storage.set(KEY_META, metaText(meta));
}
/** Stores the options, unless a newer build wrote the stored ones. Options calls it on every change. */
function persistOptions() {
  if (!optionsFrozen) Platform.storage.set(KEY_OPTIONS, optionsText());
}
/**
 * A refused write: emits save:fail, once only for a storage failure, and drops to session health.
 * @param {number} slot the slot
 * @param {string} reason why the write was refused
 */
function failed(slot, reason) {
  if (reason === 'storage') {
    health = 'session';
    if (storageFailTold) return;
    storageFailTold = true;
  }
  Events.emit('save:fail', { slot, reason });
}
/**
 * A verified write: storage is healthy, and if it was not, save:ok says so.
 * @param {number} slot the slot
 */
function wrote(slot) {
  const was = health;
  health = 'ok';
  cache = null;
  if (was === 'session') {
    storageFailTold = false;
    Events.emit('save:ok', { slot });
  }
}
/**
 * Whether a summary is of a loadable game (not locked, erased, damaged or empty).
 * @param {SlotSummary | null} summary a slot's summary
 * @returns {summary is GameSummary} true for a loadable game
 */
function goodSummary(summary) {
  return summary !== null && typeof summary.name === 'string';
}
/**
 * The slot with the newest loadable game by savedAt.
 * @returns {number} the slot, or -1 when none holds one
 */
function newestGood() {
  const summaries = Save.summaries();
  let best = -1;
  for (let i = 0; i < 3; i++) {
    const summary = summaries[i];
    if (!goodSummary(summary)) continue;
    const bestSummary = best < 0 ? null : summaries[best];
    if (!goodSummary(bestSummary) || summary.savedAt > bestSummary.savedAt) best = i;
  }
  return best;
}
/**
 * The state's revision now.
 * @returns {number | null} environment.rev(), or null when it is not wired or gives no number
 */
function revNow() {
  if (environment.rev === null) return null;
  const rev = environment.rev();
  return typeof rev === 'number' ? rev : null;
}

/** Save, load, export and import of the three slots, the options and the meta record. */
export const Save = {
  /**
   * The `format` field every save carries.
   * @testSeam
   */
  FORMAT,
  /**
   * The `format` field older builds wrote, which is read as FORMAT and never written.
   * @testSeam
   */
  LEGACY_FORMAT,
  /**
   * The codex id older builds wrote for the entry on the Wardens, read as WARDENS_CODEX and never written.
   * @testSeam
   */
  LEGACY_WARDENS_CODEX,
  /**
   * The id of the codex entry on the Wardens.
   * @testSeam
   */
  WARDENS_CODEX,
  /**
   * The largest stored slot text, in characters.
   * @testSeam
   */
  MAX_TEXT,
  /**
   * The largest imported file, in characters.
   * @testSeam
   */
  MAX_IMPORT,
  /** The hero's name when a save holds none that passes nameOk. */
  DEFAULT_NAME,
  /**
   * The longest hero name.
   * @testSeam
   */
  NAME_MAX,
  /** The caps of the counters that play only ever raises; savewire.js stops each counter here before a write. */
  LIMITS,
  nameOk,
  /**
   * The current save format version.
   * @returns {number} the version
   * @testSeam
   */
  get version() {
    return schema.version;
  },
  /**
   * Storage health.
   * @returns {'ok' | 'session'} 'ok': the last write reached persistent storage and read back equal. 'session':
   *   storage is missing, full or refused; the game runs on Game in memory and nothing counts as saved
   */
  get health() {
    return healthNow();
  },
  /**
   * Whether the last save of the game in play was refused, for any reason ('storage', 'corrupt', 'too_big',
   * 'locked'). Nothing counts as saved then, so the close warning is on. `health` tells storage only.
   * @returns {boolean} true while it was refused
   */
  get unsaved() {
    return unsaved;
  },

  /**
   * Wires the game layer in at boot (see the top of this file). Keys that are unknown, or not functions, are
   * ignored.
   * @param {Partial<SaveEnvironment>} dependencies any of getState, setState, rev, xpToNext, startAttributes, maxima,
   *   flagKnown, flagNames, confirmImport, now, seed; see `environment` for each signature
   */
  configure(dependencies) {
    if (!isRecord(dependencies)) return;
    for (let i = 0; i < ENVIRONMENT_KEYS.length; i++) wire(dependencies, ENVIRONMENT_KEYS[i]);
    flagMapCache = null;
    cache = null;
  },
  /**
   * At boot: checks storage, then reads the options and the meta record. A damaged one falls back to defaults and is
   * rewritten. It never blocks boot, and it is safe to call again.
   * @returns {'ok' | 'session'} the storage health
   */
  init() {
    health = Platform.storage.check() === 'ok' ? 'ok' : 'session';
    cache = null;
    const storedOptions = Platform.storage.get(KEY_OPTIONS);
    optionsFrozen = false;
    if (storedOptions !== null) {
      const parsedOptions = parseOptions(storedOptions);
      if (parsedOptions.ok) {
        Options.apply(parsedOptions.values);
        optionsFrozen = parsedOptions.newer;
      } else persistOptions();
    }
    Options.persist = persistOptions;
    const storedMeta = Platform.storage.get(KEY_META);
    metaFrozen = false;
    meta = metaDefaults();
    const parsedMeta = storedMeta === null ? null : parseMeta(storedMeta);
    if (parsedMeta !== null && parsedMeta.ok) {
      meta = parsedMeta.meta;
      metaFrozen = parsedMeta.newer;
    } else {
      // Missing or damaged: the last slot used is not known, so Continue goes by savedAt (3.22).
      const newest = newestGood();
      if (newest >= 0) meta.last = newest;
      if (parsedMeta !== null) writeMeta();
    }
    return health;
  },

  /**
   * The three slots as the slots screen shows them, cached until something changes.
   * @returns {(SlotSummary | null)[]} as summariesWith
   */
  summaries() {
    if (cache === null) cache = summariesWith(Platform.storage);
    return cache;
  },
  /** Forgets the cached summaries, so the next call reads the slots again. */
  refresh() {
    cache = null;
  },
  /**
   * The slot Continue loads: the last one used if it holds a good save, else the newest good one by savedAt. A
   * damaged, locked, erased or empty slot is skipped.
   * @returns {number} the slot, or -1 when there is none
   */
  continueSlot() {
    return goodSummary(Save.summaries()[meta.last]) ? meta.last : newestGood();
  },

  /**
   * Saves the game in play into a slot and emits `save:done`, or `save:fail` with the reason.
   * @param {number} slot 0, 1 or 2
   * @param {'auto' | 'manual' | 'waystone'} kind what asked for the save
   * @returns {boolean} true only for a verified persistent write
   */
  write(slot, kind) {
    const state = environment.getState !== null ? environment.getState() : null;
    if (!isRecord(state)) {
      Log.error('save: no state to write (Save.configure was not given getState)');
      return false;
    }
    if (healthNow() !== 'ok') Platform.storage.check(); // every later save tries the real store again
    const result = writeWith(Platform.storage, slot, state, kind);
    cache = null;
    if (!result.ok) {
      unsaved = true;
      failed(slot, result.reason);
      return false;
    } // set first: listeners of save:fail read it
    unsaved = false;
    wrote(slot);
    lastRev = revNow();
    if (meta.last !== slot) {
      meta.last = slot;
      writeMeta();
    }
    Events.emit('save:done', { slot, kind });
    return true;
  },
  /**
   * Whether Game has changed since the last load or verified write (5.3). The page-hide handler asks this before its
   * one Save.write, so the second of two hide events is a no-op.
   * @returns {boolean} true when it has changed, or when that cannot be told
   */
  dirty() {
    const rev = revNow();
    return rev === null || lastRev === null || rev !== lastRev;
  },
  /**
   * New Game calls this for its slot before the first save of the new game. The pre-update copy of the game that
   * used to own the slot then goes at the first verified write (5.2).
   * @param {number} slot 0, 1 or 2
   */
  begin(slot) {
    beginWith(Platform.storage, slot);
    lastRev = null;
    unsaved = false;
  },
  /**
   * Loads a slot and, on success, makes it the live Game through setState.
   * @param {number} slot 0, 1 or 2
   * @returns {{ ok: boolean, restored?: boolean, fixes?: number, savedAt?: number, reason?: string, build?: string }}
   *   ok with whether it came from the backup, the repairs made and when it was saved; else the reason, as loadWith
   */
  load(slot) {
    if (environment.setState === null) {
      Log.error('save: cannot load (Save.configure was not given setState)');
      return { ok: false, reason: 'corrupt' };
    }
    const result = loadWith(Platform.storage, slot);
    if (!result.ok) {
      return result.reason === 'newer_version'
        ? { ok: false, reason: result.reason, build: result.build }
        : { ok: false, reason: result.reason };
    }
    const state = toState(result.save);
    giveSlot(state, slot);
    unsaved = false; // the game in play is now the stored one
    environment.setState(state, slot);
    lastRev = revNow();
    if (meta.last !== slot) {
      meta.last = slot;
      writeMeta();
    }
    return { ok: true, restored: result.restored, fixes: result.fixes, savedAt: result.save.meta.savedAt };
  },
  /**
   * Erases a slot, keeping the game as the backup so Recover can give it back (see eraseWith). While writes do not
   * last (health 'session', and the store still refuses them when tried again) nothing is erased: an erase kept for
   * this tab only would bring the game back at the next visit, or at the first save once storage works. It is refused
   * as a save is, with save:fail and reason 'storage'.
   * @param {number} slot 0, 1 or 2
   * @returns {boolean} false for a bad slot, while writes do not last, or when storage refused the change
   */
  erase(slot) {
    if (validSlot(slot) && healthNow() !== 'ok' && Platform.storage.check() !== 'ok') {
      failed(slot, 'storage');
      return false;
    }
    const ok = eraseWith(Platform.storage, slot);
    cache = null;
    return ok;
  },
  /**
   * Gives back an erased slot's game from its backup.
   * @param {number} slot 0, 1 or 2
   * @returns {boolean} true when it was written back and verified
   */
  recover(slot) {
    const result = recoverWith(Platform.storage, slot);
    cache = null;
    if (result.ok) wrote(slot);
    else if (result.reason === 'storage') failed(slot, 'storage');
    return result.ok === true;
  },
  /**
   * Exports a slot as a file download through Platform.files, and records a good export for the export reminder.
   * @param {number} slot 0, 1 or 2
   * @param {'save' | 'damaged' | 'pre' | 'live'} [which] 'save' (the default); 'damaged': both raw texts,
   *   untouched; 'pre': the pre-update copy; 'live': the game in play, not the stored copy, for when its last save
   *   was refused
   * @returns {boolean} true when the download was asked for
   */
  exportSlot(slot, which) {
    const kind = which === undefined ? 'save' : which;
    /** @type {{ kind: string, text: string } | null} */
    let exported = null;
    if (kind !== 'live') exported = exportTextWith(Platform.storage, slot, kind);
    else if (validSlot(slot) && environment.getState !== null) exported = liveTextWith(environment.getState());
    if (exported === null) return false;
    const ok = Platform.files.saveText(exported.kind, slot, exported.text) === true;
    if (ok && exported.kind === 'save') {
      const record = exportRecord(
        Platform.storage,
        slot,
        kind,
        environment.getState !== null ? environment.getState() : null,
      );
      if (record !== null) {
        meta.exported[slot] = nowMs();
        meta.played[slot] = record.played;
        writeMeta();
      }
    }
    return ok;
  },
  /**
   * Imports a file into a slot: file picker, parse, the player's confirmation, then the normal write path. Call it
   * inside Platform.gesture, because a browser opens a file picker only from a user's input.
   * @param {number} slot 0, 1 or 2
   * @param {(result: { ok: boolean, reason?: string, fixes?: number, build?: string }) => void} done called once with
   *   the result; reasons include 'too_big', 'canceled', 'not_json' and 'newer_version'
   */
  importSlot(slot, done) {
    const finish = typeof done === 'function' ? done : function () {};
    if (!validSlot(slot)) {
      finish({ ok: false, reason: 'corrupt' });
      return;
    }
    Platform.files.pickText(MAX_IMPORT, function (text, why) {
      if (text === null) {
        finish({ ok: false, reason: why === 'size' ? 'too_big' : why === 'none' ? 'canceled' : 'not_json' });
        return;
      }
      const result = importText(text);
      if (!result.ok) {
        finish(
          result.reason === 'newer_version'
            ? { ok: false, reason: result.reason, build: result.build }
            : { ok: false, reason: result.reason },
        );
        return;
      }
      /** @param {unknown} yes the player's answer; only true writes */
      const write = function (yes) {
        if (yes !== true) {
          finish({ ok: false, reason: 'canceled' });
          return;
        }
        const written = importWriteWith(Platform.storage, slot, result.save);
        cache = null;
        if (!written.ok) {
          if (written.reason === 'storage') failed(slot, 'storage');
          finish({ ok: false, reason: written.reason });
          return;
        }
        wrote(slot);
        finish({ ok: true, fixes: result.fixes });
      };
      if (environment.confirmImport === null) {
        Log.error('save: import needs a confirm step (Save.configure was not given confirmImport)');
        write(false);
        return;
      }
      environment.confirmImport(
        {
          slot,
          incoming: summaryOf(result.save, false, false),
          fixes: result.fixes,
          check: result.check,
          replaces: Save.summaries()[slot],
        },
        write,
      );
    });
  },
  /**
   * When the slot was last exported.
   * @param {number} slot 0, 1 or 2
   * @returns {number} the clock time in ms; 0 for none or a bad slot
   */
  lastExport(slot) {
    return validSlot(slot) ? meta.exported[slot] : 0;
  },
  /**
   * The play time of the game the slot's last export held, for the reminder to export after two hours of play.
   * @param {number} slot 0, 1 or 2
   * @returns {number} seconds; 0 with no export
   */
  lastExportPlay(slot) {
    return validSlot(slot) && meta.exported[slot] > 0 ? meta.played[slot] : 0;
  },

  // Pure, DOM-free parts (unit-tested, usable from Node, and where faults are injected).
  serialize,
  parse,
  /** @testSeam */
  migrate,
  /** @testSeam */
  sanitize,
  /** @testSeam */
  writeWith,
  loadWith,
  /** @testSeam */
  toState,
  /** @testSeam */
  beginWith,
  /** @testSeam */
  summariesWith,
  /** @testSeam */
  eraseWith,
  /** @testSeam */
  recoverWith,
  /** @testSeam */
  exportTextWith,
  /** @testSeam */
  liveTextWith,
  /** @testSeam */
  exportRecord,
  /** @testSeam */
  importText,
  /** @testSeam */
  importWriteWith,
  /** @testSeam */
  parseOptions,
  /** @testSeam */
  parseMeta,
  /**
   * The closed flag set of 5.2: the game layer's own set when wired, else the stand-in.
   * @returns {string[]} the flag names, sorted
   * @testSeam
   */
  knownFlags() {
    /** @type {string[]} */
    const out = [];
    flagMap().forEach(function (name) {
      out.push(name);
    });
    return out.sort(compare);
  },

  /**
   * Unit tests only. Each method does nothing in the release build, where DEBUG is false.
   * @testSeam
   */
  _test: {
    /**
     * Pretends the format is at a version, with a migration chain to reach it.
     * @param {number} version the version
     * @param {((raw: Record<string, unknown>) => unknown)[]} [steps] steps[n - 1] turns a version(n) object into a version(n + 1)
     *   object
     */
    setVersion(version, steps) {
      if (DEBUG) {
        schema = { version, migrations: steps || [] };
        tables = null;
        cache = null;
      }
    },
    /** Puts every module-level value back as it was at load, so each test starts clean. */
    reset() {
      if (DEBUG) {
        schema = { version: SAVE_VERSION, migrations: MIGRATIONS };
        tables = null;
        flagMapCache = null;
        cache = null;
        health = null;
        storageFailTold = false;
        meta = metaDefaults();
        metaFrozen = false;
        optionsFrozen = false;
        seedCount = 0;
        lastRev = null;
        unsaved = false;
        environment.xpToNext = standInXp;
        environment.startAttributes = standInStart;
        environment.maxima = standInMaxima;
        environment.flagKnown = null;
        environment.flagNames = null;
        environment.getState = null;
        environment.setState = null;
        environment.confirmImport = null;
        environment.rev = null;
        environment.seed = standInSeed;
        environment.now = function () {
          return Platform.wallTime();
        };
      }
    },
  },
};
