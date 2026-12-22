// Flags and the condition mini-language (ARCHITECTURE 3.14): the closed set of flag names a save may hold, setting a
// flag, and the `cond` strings rooms, quests and dialogue test. DOM-free, so the Node validators import Condition too.
import {
  RELIC_IDS,
  KINDLING_IDS,
  BOSS_KINDS,
  NPC_IDS,
  CUTSCENE_IDS,
  QUEST_IDS,
  BOUNTY_IDS,
  isOneOf,
} from '../core/const.js';
import { Registry } from '../core/registry.js';
import { parseRoom } from '../world/puzzle-core.js';
import { Events } from '../core/events.js';
import { Log, messageOf } from '../core/errors.js';
import { Game, State } from './state.js';

const NAME = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/; // dot-separated lower-case words
// Automatic flags that no registry lists: the Ember Ring tiers, the first smith upgrade and the collection steps.
const FIXED = new Set([
  'ring.tier1',
  'ring.tier2',
  'ring.tier3',
  'gear.upgraded',
  'moths.3',
  'moths.6',
  'moths.9',
  'kindlings.1',
  'kindlings.2',
  'kindlings.3',
]);
const payload = { name: '' }; // the one flag:set payload, reused (no allocation per event)

// The closed set of ARCHITECTURE 5.2: declared flags plus every automatic flag, listed out from what is registered. Not
// a pattern. Object keys are flags only for the object types that store one (ARCHITECTURE 5.3).
const KEYED = ['chest', 'door', 'gate', 'emitter', 'bramble', 'trigger', 'waves'];
/** @type {Set<string> | null} */
let closed = null;
let closedSignature = '';
/**
 * The flag name of a room object that stores one saved boolean: the same key room.js gives it (Room.keyOf); a unit
 * test holds the two together.
 * @param {string} roomId the room
 * @param {import('../world/puzzle-core.js').ObjectSpec} spec the object as parseRoom lists it: its id, or its type, x
 *   and y
 * @returns {string} `<room>.<id>`, or `<room>.<type>.<x>.<y>` for an object without an id
 */
function objectKey(roomId, spec) {
  return typeof spec.id === 'string' && spec.id.length > 0
    ? roomId + '.' + spec.id
    : roomId + '.' + spec.type + '.' + ((spec.x ?? 0) | 0) + '.' + ((spec.y ?? 0) | 0);
}
// The closed set, built from the registry and rebuilt only when the count of rooms or declared flags changes.
function closedSet() {
  const signature = Registry.count('room') + ':' + Registry.count('flag');
  if (closed !== null && signature === closedSignature) return closed;
  const set = new Set();
  /**
   * Adds a name to the set when it is a valid flag name.
   * @param {string} name the name
   */
  const add = function (name) {
    if (typeof name === 'string' && name.length <= 48 && NAME.test(name)) set.add(name);
  };
  FIXED.forEach(add);
  Registry.ids('flag').forEach(add);
  for (let i = 0; i < CUTSCENE_IDS.length; i++) add('cs.' + CUTSCENE_IDS[i]);
  for (let i = 0; i < NPC_IDS.length; i++) add('talk.' + NPC_IDS[i]);
  for (let i = 0; i < RELIC_IDS.length; i++) add('has.' + RELIC_IDS[i]);
  for (let i = 0; i < KINDLING_IDS.length; i++) add('kindling.' + KINDLING_IDS[i]);
  for (let i = 0; i < BOSS_KINDS.length; i++) {
    add('boss.' + BOSS_KINDS[i] + '.seen');
    add('boss.' + BOSS_KINDS[i] + '.dead');
  }
  const rooms = Registry.ids('room');
  for (let i = 0; i < rooms.length; i++) {
    const id = rooms[i];
    add('visited.' + id);
    add(id + '.solved');
    add(id + '.cleared');
    const objects = parseRoom(Registry.get('room', id)).objects;
    for (let k = 0; k < objects.length; k++) if (KEYED.indexOf(objects[k].type) >= 0) add(objectKey(id, objects[k]));
  }
  closed = set;
  closedSignature = signature;
  return set;
}
/**
 * Whether a name is in the closed flag set.
 * @param {unknown} name the name to test
 * @returns {boolean} true for a flag a save may hold
 */
function known(name) {
  return typeof name === 'string' && closedSet().has(name);
}

/** The story flags in Game.flags: read, set, and the closed set of names. */
export const Flags = {
  /**
   * Whether a flag is set.
   * @param {string} name the flag
   * @returns {boolean} true when it is set
   */
  get(name) {
    return Game.flags.has(name);
  },
  /**
   * Sets a flag and emits `flag:set` the first time. A name outside the closed set is logged and ignored.
   * @param {string} name the flag
   * @returns {boolean} true when the flag was not set before and now is
   */
  set(name) {
    if (!known(name)) {
      Log.error('unknown flag "' + String(name) + '" (declare it with defineFlags)');
      return false;
    }
    if (Game.flags.has(name)) return false;
    Game.flags.add(name);
    State.touch();
    payload.name = name;
    Events.emit('flag:set', payload);
    return true;
  },
  known,
  /**
   * The whole closed set, for the save module (ARCHITECTURE 5.2).
   * @returns {string[]} every flag name a save may hold
   */
  names() {
    return Array.from(closedSet());
  },
  /** @testSeam */
  objectKey,
};

// The condition grammar (ARCHITECTURE 3.14):
// expression := term ( '&' term )*
// term := 'flag:' NAME | '!flag:' NAME | 'relic:' RELIC_ID | 'kindlings>=' INT | 'level>=' INT
//       | 'quest:' QUEST_ID ':done' | 'quest:' QUEST_ID ':active'
/**
 * One parsed term of a condition: kind names the kind, and the other fields are that kind's.
 * @typedef {{ kind: 'flag', name: string, not: boolean } | { kind: 'relic', id: string }
 *   | { kind: 'level' | 'kindlings', amount: number } | { kind: 'quest', id: string, want: string }} ConditionTerm
 */
/** @type {Map<string, ConditionTerm[]>} */
const cache = new Map(); // condition text -> its parsed terms
// The conditions Condition.test found bad and logged: a text by itself, any other value by its type. Each is logged
// once; a bad text is false from then on without being parsed again.
const broken = new Set();
/**
 * One term of a condition.
 * @param {string} src the term, trimmed
 * @param {string} whole the whole condition, for the error message
 * @returns {ConditionTerm} the parsed term
 * @throws {Error} on a term that does not follow the grammar
 */
function parseTerm(src, whole) {
  /**
   * Refuses the term.
   * @param {string} why what is wrong with it
   * @returns {never} it always throws
   * @throws {Error} always, naming the whole condition and why
   */
  const bad = (why) => {
    throw new Error('bad condition "' + whole + '": ' + why);
  };
  if (src.startsWith('flag:') || src.startsWith('!flag:')) {
    const not = src[0] === '!',
      name = src.slice(not ? 6 : 5);
    if (!NAME.test(name) || name.length > 48) bad('flag name "' + name + '"');
    return { kind: 'flag', name, not };
  }
  if (src.startsWith('relic:')) {
    const id = src.slice(6);
    if (!isOneOf(RELIC_IDS, id)) bad('unknown relic "' + id + '"');
    return { kind: 'relic', id };
  }
  if (src.startsWith('kindlings>=') || src.startsWith('level>=')) {
    const isLevel = src[0] === 'l',
      digits = src.slice(isLevel ? 7 : 11);
    if (!/^[0-9]{1,2}$/.test(digits)) bad('number "' + digits + '"');
    return { kind: isLevel ? 'level' : 'kindlings', amount: +digits };
  }
  if (src.startsWith('quest:')) {
    const rest = src.slice(6),
      colon = rest.lastIndexOf(':');
    const id = colon < 0 ? '' : rest.slice(0, colon),
      want = colon < 0 ? '' : rest.slice(colon + 1);
    if (!isOneOf(QUEST_IDS, id) && !isOneOf(BOUNTY_IDS, id)) bad('unknown quest "' + id + '"');
    if (want !== 'done' && want !== 'active') bad('quest state "' + want + '"');
    return { kind: 'quest', id, want };
  }
  return bad('unknown term "' + src + '"');
}

/** The condition mini-language: parse a `cond` string and test it against Game. */
export const Condition = {
  /**
   * Parses a condition. Results are cached by their text.
   * @param {string | null | undefined} expression the condition; empty or missing means always true
   * @returns {ConditionTerm[]} the terms, all of which must hold
   * @throws {Error} when the condition is not text, is over 200 characters, or does not follow the grammar
   */
  parse(expression) {
    if (expression === undefined || expression === null || expression === '') return [];
    if (typeof expression !== 'string') throw new Error('a condition must be text');
    if (expression.length > 200) throw new Error('condition longer than 200 characters');
    const hit = cache.get(expression);
    if (hit) return hit;
    const parts = expression.split('&'),
      syntaxTree = [];
    for (let i = 0; i < parts.length; i++) syntaxTree.push(parseTerm(parts[i].trim(), expression));
    cache.set(expression, syntaxTree);
    return syntaxTree;
  },
  /**
   * Tests a condition against the game state. A condition that Condition.parse refuses is false, and is logged the
   * first time only: each bad text once, and a value that is not text once per type.
   * @param {string | null | undefined} expression the condition; empty or missing is true
   * @returns {boolean} true when every term holds
   */
  test(expression) {
    if (typeof expression === 'string' && broken.has(expression)) return false;
    let syntaxTree;
    try {
      syntaxTree = Condition.parse(expression);
    } catch (error) {
      const key = typeof expression === 'string' ? expression : 'a value of type ' + typeof expression;
      if (!broken.has(key)) {
        broken.add(key);
        Log.error(messageOf(error));
      }
      return false;
    }
    /** @type {Readonly<Record<string, boolean>>} each relic, true once found */
    const relics = Game.relics;
    /** @type {Readonly<Record<string, boolean>>} each kindling, true once lit */
    const kindlings = Game.kindlings;
    for (let i = 0; i < syntaxTree.length; i++) {
      const term = syntaxTree[i];
      let ok = false;
      if (term.kind === 'flag') ok = Game.flags.has(term.name) !== term.not;
      else if (term.kind === 'relic') ok = relics[term.id] === true;
      else if (term.kind === 'level') ok = Game.hero.level >= term.amount;
      else if (term.kind === 'kindlings') {
        let count = 0;
        for (let j = 0; j < KINDLING_IDS.length; j++) if (kindlings[KINDLING_IDS[j]]) count++;
        ok = count >= term.amount;
      } else if (term.kind === 'quest') {
        const quest = Game.quests.get(term.id);
        ok = !!quest && (term.want === 'done' ? quest.s === 2 : quest.s === 1);
      }
      if (!ok) return false;
    }
    return true;
  },
};
