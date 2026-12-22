// Shared helpers of the save tests. Not a test file.
//
// The save tests do not load the game's real rooms or story: they register a small made-up set, so a
// change in a content set cannot turn a kernel test red. Only kernel.save.size.test.mjs reads the
// real content, because its question is about the real content.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { Registry, defineRoom, defineFlags, defineCodex, defineTalent } from '../../src/core/registry.js';
import * as Const from '../../src/core/const.js';
import { Save } from '../../src/game/save.js';

/** @typedef {import('../../src/game/save.js').SaveData} SaveData */
/** @typedef {import('../../src/game/save.js').ParseOk} ParseOk */
/** @typedef {import('../../src/game/save.js').Refusal} Refusal */
/**
 * A test's store over a Map, with what the save module asks of a store (get, set, remove; ARCHITECTURE 3.22) and
 * what the tests read back: the Map it keeps (data) and every changing call as 'set <key>' or 'remove <key>'
 * (operations). Its remove answers as the real store's does: whether the key is gone (the save module reads the key
 * back instead).
 * @typedef {{ data: Map<string, string>, operations: string[], get: (key: string) => string | null,
 *   set: (key: string, text: string) => boolean, remove: (key: string) => boolean }} TestStore
 */

/** The repository root. */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** tests/unit/fixtures: exact bytes, never rewritten by a test. */
export const FIXTURES = path.join(ROOT, 'tests/unit/fixtures');
/** The hostile save corpus, one file per case; hostile-expected.json beside it records each result. */
const HOSTILE = path.join(FIXTURES, 'hostile');
/** The reasons Save.parse can refuse a text with (ARCHITECTURE 3.22); 'storage', 'locked' and 'canceled' never come from parse. */
export const PARSE_REASONS = ['too_big', 'not_json', 'not_save', 'newer_version', 'corrupt'];

// ---------------------------------------------------------------- made-up content

/**
 * A made-up room: a 10 by 6 box with the given objects and spawns.
 * @param {string} id the room id
 * @param {string} name its name
 * @param {string} region its region id
 * @param {import('../../src/world/puzzle-core.js').ObjectSpec[]} objects its objects
 * @param {Record<string, number[]>} spawns its spawn points
 * @returns {import('../../src/world/puzzle-core.js').RoomDefinition} the room definition
 */
function room(id, name, region, objects, spawns) {
  const layout = ['##########', '#........#', '#........#', '#........#', '#........#', '##########'];
  return { id, name, region, w: 10, h: 6, layout, objects, spawns };
}
/** The made-up rooms setupContent defines. */
const ROOM_IDS = ['gd_01', 'hg_01', 'tw_01', 'tw_02'];
/** The made-up rooms that hold a Waystone. */
const WAYSTONE_ROOMS = ['gd_01', 'hg_01', 'tw_01'];
/** The made-up codex entries. */
const CODEX_IDS = ['tab_gd_1', 'tab_tw_1', 'tab_tw_2'];
/** The made-up declared flags. */
const DECLARED_FLAGS = ['hollow_open', 'met_maren', 'tindra_three'];

/**
 * Registers the small made-up content set the save tests use (rooms, codex entries, flags, quests), once per
 * process: a second call does nothing.
 */
export function setupContent() {
  if (Registry.count('room') > 0) return;
  defineRoom(
    room('hg_01', 'Lantern Green', 'hearthglade', [{ type: 'waystone', x: 2, y: 2 }], { default: [4, 3], n: [4, 1] }),
  );
  defineRoom(
    room(
      'tw_01',
      'Bramble Gate',
      'thornwood',
      [
        { type: 'waystone', x: 2, y: 2 },
        { type: 'chest', x: 3, y: 2 },
        { type: 'door', id: 'gate_a', x: 5, y: 2 },
        { type: 'pot', x: 6, y: 2 },
      ],
      { 'default': [4, 3], 'e': [8, 3] },
    ),
  );
  defineRoom(room('tw_02', 'Quiet Fork', 'thornwood', [{ type: 'chest', x: 3, y: 3 }], { default: [4, 3] }));
  defineRoom(
    room(
      'gd_01',
      'Glass Stair',
      'glimmerdeep',
      [
        { type: 'waystone', x: 2, y: 2 },
        { type: 'chest', x: 7, y: 2 },
      ],
      { default: [4, 3], w: [1, 3] },
    ),
  );
  defineFlags(DECLARED_FLAGS);
  defineCodex({
    tab_tw_1: { group: 'thornwood', title: 'One', body: 'One.' },
    tab_tw_2: { group: 'thornwood', title: 'Two', body: 'Two.' },
    tab_gd_1: { group: 'glimmerdeep', title: 'Three', body: 'Three.' },
  });
  defineTalent('gw_3a', { mods: { maxHp: 20 } });
  defineTalent('gw_6a', { mods: { maxAether: 15 } });
}

/**
 * A valid version-1 save for the made-up content: Save.parse gives it back with zero fixes. The hero's name is
 * made up.
 * @returns {SaveData} a fresh raw save
 */
export function baseSave() {
  return {
    format: Save.FORMAT,
    v: 1,
    hero: {
      name: 'Pip Ashdown',
      cls: 'gladewatch',
      boon: 'fleetfoot',
      look: { cloak: 2, skin: 1, hair: 3, style: 0 },
      level: 4,
      xp: 57,
      attrs: { might: 4, vigor: 3, swift: 4, focus: 1, luck: 3 },
      points: 1,
      talents: ['gw_3a'],
      hearts: 1,
      hp: 77.5,
      aether: 40,
    },
    gear: { focus: 2, mantle: 2, greaves: 1, lantern: 1 },
    res: {
      glim: 340,
      resin: 12,
      glass: 0,
      ore: 3,
      core: 1,
      keys: { hearthglade: 0, thornwood: 2, glimmerdeep: 0, cinderforge: 0, hollow: 0 },
    },
    relics: { kindle: true, windstep: false, prism: false },
    kindlings: { root: false, glass: false, cinder: false },
    pos: { room: 'tw_01', spawn: 'e' },
    respawn: { room: 'tw_01', spawn: 'default' },
    waystones: ['hg_01', 'tw_01'],
    flags: ['cs.cs_intro', 'has.kindle', 'met_maren', 'tw_01.chest.3.2', 'visited.hg_01', 'visited.tw_01'],
    quests: [
      { id: 'b_tw_1', s: 1, step: 0, n: 3 },
      { id: 'q_dark_lantern', s: 2, step: 3, n: 0 },
    ],
    codex: ['tab_tw_1'],
    moths: ['moth_tw_1'],
    rooms: [{ id: 'tw_01', c: 1, n: 1, nb: 5, h: 2 }],
    hubVisits: 2,
    ring: { best: 1, wins: 2 },
    tally: { time: 1234.5, deaths: 2, kills: 40 },
    difficulty: 'heroic',
    rngSeed: 123456789,
    meta: { savedAt: 1797500000000, kind: 'manual', build: '0.1.0+test' },
  };
}
/**
 * A second, different valid game (another hero), for "old save or new save" tests.
 * @returns {SaveData} a fresh raw save
 */
export function otherSave() {
  const save = baseSave();
  save.hero.name = 'Juno Fell';
  save.hero.cls = 'stonewarden';
  save.hero.boon = 'kindled_heart';
  save.hero.attrs = { might: 3, vigor: 4, swift: 1, focus: 2, luck: 1 };
  save.hero.points = 0;
  save.hero.talents = [];
  save.hero.level = 1;
  save.hero.xp = 0;
  save.hero.hearts = 0;
  save.hero.hp = 100;
  save.hero.aether = 100;
  save.tally = { time: 5, deaths: 0, kills: 0 };
  save.rngSeed = 42;
  return save;
}
/**
 * A deep copy through JSON.
 * @template T
 * @param {T} value a JSON value
 * @returns {T} a deep copy of it
 */
export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
/**
 * The live-state shape (Sets and Maps) of a valid raw save.
 * @param {SaveData} raw a raw save that needs no repair
 * @returns {Omit<import('../../src/game/state.js').GameState, 'slot'>} the state the game would hold, but its slot (a
 *   save has none)
 */
export function stateOf(raw) {
  const result = Save.sanitize(raw);
  assert.equal(result.fixes, 0, 'stateOf needs a valid save, got fixes: ' + result.fixed.join(', '));
  return Save.toState(need(result.save, 'the sanitized save'));
}
/**
 * Sanitizes a raw save that must come out as a save: what Save.sanitize answers, or a failed test when it kept none.
 * @param {unknown} raw a raw save
 * @returns {{ save: SaveData, fixes: number, fixed: string[] }} the save, the number of repairs and their names
 */
export function sanitized(raw) {
  const result = Save.sanitize(raw);
  assert.ok(result.save, 'sanitize kept a save' + (result.reason ? ', not: ' + result.reason : ''));
  return /** @type {{ save: SaveData, fixes: number, fixed: string[] }} */ (result); // the save is there, as just asserted
}
/**
 * A result that must hold a save (of parse, load, import or classify): the result, or a failed test with the reason it
 * was refused.
 * @template {{ ok: boolean }} R
 * @param {R} result the result
 * @param {string} [what] what was read, for the message
 * @returns {Extract<R, { ok: true }>} the result
 */
export function accepted(result, what = 'the save') {
  assert.equal(result.ok, true, what + ' is taken, not refused: ' + JSON.stringify(result).slice(0, 200));
  return /** @type {Extract<R, { ok: true }>} */ (result); // ok, as just asserted
}
/**
 * A result that must be a refusal: the result, or a failed test when the save was taken.
 * @template {{ ok: boolean }} R
 * @param {R} result the result
 * @param {string} [what] what was read, for the message
 * @returns {Extract<R, { ok: false }>} the result
 */
export function refused(result, what = 'the save') {
  assert.equal(result.ok, false, what + ' is refused, not taken');
  return /** @type {Extract<R, { ok: false }>} */ (result); // not ok, as just asserted
}
/**
 * A value handed on as the type the code under test asks for, though it is not of that type: the broken and hostile
 * inputs the save module must hold against (a state it cannot write, a step that is no function, a fake with only
 * the members the test needs). Nothing is checked or changed; the type is taken from where the value goes.
 * @template T
 * @param {unknown} value the value
 * @returns {T} the same value
 */
export function asIf(value) {
  return /** @type {T} */ (value);
}
/**
 * A value a test cannot go on without: the value, or a failed test that names what is missing.
 * @template T
 * @param {T | null | undefined} value the value
 * @param {string} what what it is, for the message
 * @returns {T} the value
 */
export function need(value, what) {
  assert.ok(value !== null && value !== undefined, what + ' is missing');
  return value;
}

// ---------------------------------------------------------------- an independent check of a sanitized save

/** @type {Record<string, number[]>} */
const START = { emberwright: [2, 1, 2, 4, 1], gladewatch: [3, 2, 3, 1, 3], stonewarden: [3, 4, 1, 2, 1] }; // DESIGN 4.2
/** @type {Record<string, number>} */
const BASE_HP = { emberwright: 90, gladewatch: 100, stonewarden: 130 };
/** @type {Record<string, { maxHp?: number, maxAether?: number }>} */
const TALENT_MODS = { gw_3a: { maxHp: 20 }, gw_6a: { maxAether: 15 } };
/** @type {(value: unknown, low: number, high: number) => boolean} */
const isInteger = (value, low, high) =>
  typeof value === 'number' && Number.isInteger(value) && value >= low && value <= high && !Object.is(value, -0);
/** @type {(value: unknown, low: number, high: number) => boolean} */
const isNumber = (value, low, high) =>
  typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high && !Object.is(value, -0);
/** @type {(object: object, keys: ReadonlyArray<string>, what: string) => void} */
function keysAre(object, keys, what) {
  assert.ok(object !== null && typeof object === 'object' && !Array.isArray(object), what + ' is an object');
  assert.equal(Object.getPrototypeOf(object), Object.prototype, what + ' is a plain object');
  assert.deepEqual(Object.keys(object).sort(), keys.slice().sort(), what + ' holds exactly the schema keys');
}
/** @type {(list: ReadonlyArray<string>, what: string) => void} */
function sortedUnique(list, what) {
  assert.ok(Array.isArray(list), what + ' is an array');
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1] < list[i], what + ' is sorted, without duplicates');
}
/**
 * Checks every row of the ARCHITECTURE 5.2 table against `save`, with code written apart from save.js.
 * @param {SaveData} save a sanitized save
 * @param {{ rooms?: string[], waystones?: string[], codex?: string[], flags?: string[], skipMaxima?: boolean }}
 *   [options] the content to check against: `flags`, `rooms` and the like default to the made-up content above;
 *   skipMaxima leaves out the check of hp and aether against the maxima
 */
export function assertValidSave(save, options = {}) {
  const roomIds = options.rooms || ROOM_IDS,
    wayRooms = options.waystones || WAYSTONE_ROOMS,
    codexIds = options.codex || CODEX_IDS;
  const known = new Set(options.flags || Save.knownFlags());
  keysAre(
    save,
    [
      'format',
      'v',
      'hero',
      'gear',
      'res',
      'relics',
      'kindlings',
      'pos',
      'respawn',
      'waystones',
      'flags',
      'quests',
      'codex',
      'moths',
      'rooms',
      'hubVisits',
      'ring',
      'tally',
      'difficulty',
      'rngSeed',
      'meta',
    ],
    'save',
  );
  assert.equal(save.format, Save.FORMAT);
  assert.equal(save.v, Save.version);
  const hero = save.hero;
  keysAre(
    hero,
    ['name', 'cls', 'boon', 'look', 'level', 'xp', 'attrs', 'points', 'talents', 'hearts', 'hp', 'aether'],
    'hero',
  );
  assert.match(hero.name, /^[A-Za-z0-9 -]{1,14}$/);
  assert.equal(hero.name, hero.name.trim(), 'the name is trimmed');
  assert.ok(Const.isOneOf(Const.CLASS_IDS, hero.cls), 'cls');
  assert.ok(Const.isOneOf(Const.BOON_IDS, hero.boon), 'boon');
  keysAre(hero.look, ['cloak', 'skin', 'hair', 'style'], 'hero.look');
  assert.ok(
    isInteger(hero.look.cloak, 0, 7) &&
      isInteger(hero.look.skin, 0, 5) &&
      isInteger(hero.look.hair, 0, 7) &&
      isInteger(hero.look.style, 0, 5),
    'look',
  );
  assert.ok(isInteger(hero.level, 1, 15), 'level');
  const toNext = hero.level >= 15 ? 0 : 40 + 30 * hero.level + 6 * hero.level * hero.level;
  assert.ok(isInteger(hero.xp, 0, hero.level >= 15 ? 0 : toNext - 1), 'xp ' + hero.xp);
  keysAre(hero.attrs, Const.ATTRIBUTE_IDS, 'hero.attrs');
  let spent = 0;
  Const.ATTRIBUTE_IDS.forEach((attribute, i) => {
    assert.ok(isInteger(hero.attrs[attribute], START[hero.cls][i], 12), 'attr ' + attribute);
    spent += hero.attrs[attribute] - START[hero.cls][i];
  });
  assert.ok(isInteger(hero.points, 0, 18), 'points');
  assert.ok(hero.points === 0 || spent + hero.points <= 4 + hero.level - 1, 'spent + unspent points');
  sortedUnique(hero.talents, 'talents');
  assert.ok(hero.talents.length <= 4);
  const tiers = new Set();
  for (const talent of hero.talents) {
    assert.ok(Const.isOneOf(Const.TALENT_IDS, talent), 'talent id');
    assert.equal(talent.split('_')[0], Const.CLASS_SHORT[hero.cls], 'talent of the hero class');
    const tier = parseInt(talent.split('_')[1], 10);
    assert.ok(tier <= hero.level && !tiers.has(tier), 'talent tier');
    tiers.add(tier);
  }
  assert.ok(isInteger(hero.hearts, 0, 6), 'hearts');
  keysAre(save.gear, Const.GEAR_SLOTS, 'gear');
  for (const slot of Const.GEAR_SLOTS) {
    assert.ok(isInteger(save.gear[slot], 1, 5), 'gear ' + slot);
  }
  let maxHp =
    BASE_HP[hero.cls] +
    12 * hero.attrs.vigor +
    14 * (save.gear.mantle - 1) +
    10 * hero.hearts +
    (hero.boon === 'kindled_heart' ? 15 : 0);
  let maxAether = 100 + 12 * (save.gear.lantern - 1);
  for (const talent of hero.talents) {
    const mods = TALENT_MODS[talent] || {};
    maxHp += mods.maxHp || 0;
    maxAether += mods.maxAether || 0;
  }
  if (!options.skipMaxima) {
    assert.ok(isNumber(hero.hp, 1, maxHp), 'hp ' + hero.hp + ' of ' + maxHp);
    assert.ok(isNumber(hero.aether, 0, maxAether), 'aether');
  }
  keysAre(save.res, ['glim', 'resin', 'glass', 'ore', 'core', 'keys'], 'res');
  assert.ok(
    isInteger(save.res.glim, 0, 99999) &&
      isInteger(save.res.resin, 0, 999) &&
      isInteger(save.res.glass, 0, 999) &&
      isInteger(save.res.ore, 0, 999) &&
      isInteger(save.res.core, 0, 4),
    'res',
  );
  keysAre(save.res.keys, Const.REGION_IDS, 'res.keys');
  for (const region of Const.REGION_IDS) assert.ok(isInteger(save.res.keys[region], 0, 9), 'keys ' + region);
  keysAre(save.relics, Const.RELIC_IDS, 'relics');
  keysAre(save.kindlings, Const.KINDLING_IDS, 'kindlings');
  for (const relic of Const.RELIC_IDS) assert.equal(typeof save.relics[relic], 'boolean');
  for (const kindling of Const.KINDLING_IDS) assert.equal(typeof save.kindlings[kindling], 'boolean');
  sortedUnique(save.waystones, 'waystones');
  assert.ok(save.waystones.length <= 24);
  for (const waystone of save.waystones) assert.ok(wayRooms.includes(waystone), 'waystone room ' + waystone);
  for (const place of /** @type {const} */ (['pos', 'respawn'])) {
    keysAre(save[place], ['room', 'spawn'], place);
    assert.ok(save[place].room === 'hg_01' || roomIds.includes(save[place].room), place + '.room ' + save[place].room);
    const definition = Registry.get('room', save[place].room);
    assert.ok(
      save[place].spawn === 'default' || (definition && Object.keys(definition.spawns).includes(save[place].spawn)),
      place + '.spawn ' + save[place].spawn,
    );
  }
  assert.ok(
    save.respawn.room === 'hg_01' || save.waystones.includes(save.respawn.room),
    'respawn.room is a found waystone',
  );
  sortedUnique(save.flags, 'flags');
  for (const flag of save.flags) {
    assert.ok(typeof flag === 'string' && flag.length <= 48, 'flag length');
    assert.ok(known.has(flag), 'flag in the closed set: ' + flag);
  }
  const want = [];
  for (const relic of Const.RELIC_IDS) if (save.relics[relic]) want.push('has.' + relic);
  let kindlingCount = 0;
  for (const kindling of Const.KINDLING_IDS) {
    if (save.kindlings[kindling]) {
      want.push('kindling.' + kindling);
      kindlingCount++;
    }
  }
  for (let i = 1; i <= 3; i++) if (kindlingCount >= i) want.push('kindlings.' + i);
  for (const count of [3, 6, 9]) if (save.moths.length >= count) want.push('moths.' + count);
  const derived = save.flags.filter((flag) => /^(has\.|kindling\.|kindlings\.[0-9]$|moths\.[0-9]$)/.test(flag));
  assert.deepEqual(derived, want.sort(), 'the derived flags are the computed ones');
  assert.ok(Array.isArray(save.quests) && save.quests.length <= 32);
  sortedUnique(
    save.quests.map((quest) => quest.id),
    'quest ids',
  );
  for (const quest of save.quests) {
    keysAre(quest, ['id', 's', 'step', 'n'], 'quest row');
    assert.ok(Const.isOneOf(Const.QUEST_IDS, quest.id) || Const.isOneOf(Const.BOUNTY_IDS, quest.id), 'quest id');
    assert.ok(isInteger(quest.s, 0, 2) && isInteger(quest.step, 0, 15) && isInteger(quest.n, 0, 9999), 'quest values');
  }
  sortedUnique(save.codex, 'codex');
  assert.ok(save.codex.length <= 64);
  for (const codexId of save.codex) assert.ok(codexIds.includes(codexId), 'codex id');
  sortedUnique(save.moths, 'moths');
  assert.ok(save.moths.length <= 9);
  for (const moth of save.moths) assert.ok(Const.isOneOf(Const.MOTH_IDS, moth), 'moth id');
  assert.ok(Array.isArray(save.rooms) && save.rooms.length <= 80);
  sortedUnique(
    save.rooms.map((roomRecord) => roomRecord.id),
    'room stamp ids',
  );
  for (const roomRecord of save.rooms) {
    keysAre(roomRecord, ['id', 'c', 'n', 'nb', 'h'], 'room row');
    assert.ok(roomIds.includes(roomRecord.id), 'room stamp id');
    assert.ok(
      isInteger(roomRecord.c, 0, 1000000) &&
        isInteger(roomRecord.n, 0, 1000000) &&
        isInteger(roomRecord.nb, 0, 65535) &&
        isInteger(roomRecord.h, 0, 3),
      'room stamp values',
    );
  }
  assert.ok(isInteger(save.hubVisits, 0, 1000000), 'hubVisits');
  keysAre(save.ring, ['best', 'wins'], 'ring');
  assert.ok(isInteger(save.ring.best, 0, 3) && isInteger(save.ring.wins, 0, 9999), 'ring');
  keysAre(save.tally, ['time', 'deaths', 'kills'], 'tally');
  assert.ok(
    isNumber(save.tally.time, 0, 3600000) &&
      isInteger(save.tally.deaths, 0, 99999) &&
      isInteger(save.tally.kills, 0, 999999),
    'tally',
  );
  assert.ok(Const.isOneOf(Const.DIFFICULTIES, save.difficulty), 'difficulty');
  assert.ok(isInteger(save.rngSeed, 0, 4294967295), 'rngSeed');
  keysAre(save.meta, ['savedAt', 'kind', 'build'], 'meta');
  assert.ok(isNumber(save.meta.savedAt, 0, 9e15), 'savedAt');
  assert.ok(['auto', 'manual', 'waystone'].includes(save.meta.kind), 'kind');
  assert.match(save.meta.build, /^[0-9a-z.+-]{0,24}$/);
}

// ---------------------------------------------------------------- prototypes stay clean

/**
 * @returns {{ object: string, array: string, fn: string }} the own keys of the three built-in prototypes, to
 *   compare with assertPrototypeClean after a hostile input
 */
export function prototypeSnap() {
  const names = (/** @type {object} */ object) => Reflect.ownKeys(object).map(String).sort().join(',');
  return { object: names(Object.prototype), array: names(Array.prototype), fn: names(Function.prototype) };
}
/**
 * Asserts that no built-in prototype changed since `before` and that nothing named `polluted` appeared on them.
 * @param {{ object: string, array: string, fn: string }} before a prototypeSnap() taken earlier
 * @param {string} what the input just handled, for the message
 */
export function assertPrototypeClean(before, what) {
  assert.deepEqual(prototypeSnap(), before, 'a built-in prototype changed: ' + what);
  assert.equal(
    /** @type {{ polluted?: unknown }} */ ({}).polluted,
    undefined,
    'Object.prototype.polluted after ' + what,
  );
  assert.equal(Reflect.get([], 'polluted'), undefined);
}

/**
 * The checks ARCHITECTURE 5.2 asks for after each corpus entry: a refusal carries a known reason and no save; a
 * save is valid, fits the size cap, and loads again unchanged with no repair.
 * @param {{ ok: boolean, reason?: string, save?: SaveData | null, fixes?: number }} result a parse or import result
 * @param {string} what the entry, for the messages
 * @param {Parameters<typeof assertValidSave>[1]} [options] passed to assertValidSave
 */
export function assertResult(result, what, options) {
  assert.ok(result !== null && typeof result === 'object', what + ': a result object');
  if (result.ok !== true) {
    assert.equal(result.ok, false, what);
    assert.ok(
      result.reason !== undefined && PARSE_REASONS.includes(result.reason),
      what + ': reason "' + result.reason + '"',
    );
    assert.equal(result.save, undefined, what + ': no save with a reason');
    return;
  }
  assert.ok(typeof result.fixes === 'number' && Number.isInteger(result.fixes) && result.fixes >= 0, what + ': fixes');
  const save = need(result.save, what + ': the save');
  assertValidSave(save, options);
  // Stable: sanitizing the serialized result again changes nothing.
  const text = Save.serialize(save);
  assert.ok(text.length > 0 && text.length <= Save.MAX_TEXT, what + ': serialized length ' + text.length);
  const again = Save.parse(text);
  assert.equal(again.ok, true, what + ': the serialized result loads');
  assert.equal(again.fixes, 0, what + ': the serialized result needs no repair, got ' + (again.fixed || []).join(', '));
  assert.equal(Save.serialize(again.save), text, what + ': stable');
}
/**
 * Freezes a value and everything in it (up to 200 levels and 2000 array items), so that a write to a test input
 * throws.
 * @template T
 * @param {T} value the value
 * @param {number} [depth] the current depth, for the recursion
 * @returns {T} the same value, frozen
 */
export function deepFreeze(value, depth = 0) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value) || depth > 200) return value;
  Object.freeze(value);
  if (Array.isArray(value)) {
    const count = Math.min(value.length, 2000);
    for (let i = 0; i < count; i++) deepFreeze(value[i], depth + 1);
  } else {
    for (const name of Object.getOwnPropertyNames(value)) {
      deepFreeze(/** @type {Record<string, unknown>} */ (value)[name], depth + 1);
    }
  }
  return value;
}

// ---------------------------------------------------------------- the hostile corpus on disk

/**
 * @returns {{ name: string, text: string }[]} every file of the hostile corpus, by name, as UTF-8 text
 */
export function corpusFiles() {
  return fs
    .readdirSync(HOSTILE)
    .sort()
    .map((name) => ({ name, text: fs.readFileSync(path.join(HOSTILE, name), 'utf8') }));
}

// ---------------------------------------------------------------- stores

/**
 * A working store over a Map; `operations` records every changing call as 'set <key>' or 'remove <key>'.
 * @param {Map<string, string>} [data] what a real browser would keep between page loads
 * @returns {TestStore} the store
 */
export function memStore(data = new Map()) {
  return {
    data,
    operations: [],
    get(key) {
      const value = data.get(key); // never undefined for a key it has: it keeps texts only
      return value === undefined ? null : value;
    },
    set(key, text) {
      this.operations.push('set ' + key);
      data.set(key, String(text));
      return true;
    },
    remove(key) {
      this.operations.push('remove ' + key);
      data.delete(key);
      return true;
    },
  };
}
// A store that fails. Changing calls (set and remove) are counted from 0; `plan.at` is the one that goes
// wrong, `plan.mode` says how:
//   throw     set throws (quota, security error). Nothing changes.
//   refuse    set returns false. Nothing changes.
//   lie       set returns true. Nothing changes, so the read-back differs.
//   garble    set stores a cut-off text and returns true, so the read-back differs.
//   garble_f  set stores a cut-off text and returns false.
//   stop      that call and every later one does nothing: the page died there.
//   stop_throw  that call and every later one throws.
// A remove that goes wrong does nothing. Reads always work.
/** The ways faultStore can fail, as described above. */
export const FAULT_MODES = ['throw', 'refuse', 'lie', 'garble', 'garble_f', 'stop', 'stop_throw'];
/**
 * A store that fails once, as described above.
 * @param {Map<string, string>} data what the store keeps
 * @param {{ at: number, mode: string }} plan the changing call that goes wrong (from 0), and one of FAULT_MODES
 * @returns {TestStore & { hits: number, count: number }} the store; `hits` counts the failures that happened, `count`
 *   the changing calls
 */
export function faultStore(data, plan) {
  let calls = 0,
    dead = false;
  const hit = () => {
    const call = calls++;
    if (dead) return true;
    if (call === plan.at) {
      if (plan.mode === 'stop' || plan.mode === 'stop_throw') dead = true;
      return true;
    }
    return false;
  };
  return {
    data,
    operations: [],
    hits: 0,
    get count() {
      return calls;
    },
    get(key) {
      const value = data.get(key); // never undefined for a key it has: it keeps texts only
      return value === undefined ? null : value;
    },
    set(key, text) {
      this.operations.push('set ' + key);
      if (!hit()) {
        data.set(key, String(text));
        return true;
      }
      this.hits++;
      switch (plan.mode) {
        case 'throw':
        case 'stop_throw': {
          const error = new Error('The quota has been exceeded.');
          error.name = 'QuotaExceededError';
          throw error;
        }
        case 'lie':
          return true;
        case 'garble':
          data.set(key, String(text).slice(0, Math.floor(String(text).length / 2)));
          return true;
        case 'garble_f':
          data.set(key, String(text).slice(0, Math.floor(String(text).length / 2)));
          return false;
        default:
          return false;
      }
    },
    remove(key) {
      this.operations.push('remove ' + key);
      if (!hit()) {
        data.delete(key);
        return true;
      }
      this.hits++;
      if (plan.mode === 'stop_throw') throw new Error('storage is gone');
      return false;
    },
  };
}
/**
 * The in-memory fallback of storage-local.js (ARCHITECTURE 3.22): it keeps the text for this page only and says
 * false.
 * @param {Map<string, string>} [persistent] what the browser kept from before, readable through the fallback
 * @returns {TestStore & { memory: Map<string, string> }} the store; `memory` is what it keeps for this page
 */
export function sessionStore(persistent = new Map()) {
  const memory = new Map(persistent);
  return {
    data: persistent,
    memory,
    operations: [],
    get(key) {
      const value = memory.get(key); // never undefined for a key it has: it keeps texts only
      return value === undefined ? null : value;
    },
    set(key, text) {
      this.operations.push('set ' + key);
      memory.set(key, String(text));
      return false;
    },
    remove(key) {
      this.operations.push('remove ' + key);
      return memory.delete(key); // as the real fallback: whether it was there
    },
  };
}
/**
 * @param {Map<string, string>} data a store's data
 * @returns {string} a text that is equal for equal contents, whatever the order of the keys
 */
export function snapshot(data) {
  return JSON.stringify([...data.entries()].sort());
}

/**
 * A small fixed-seed generator (no Math.random in tests).
 * @param {number} seed any number; its low 32 bits are used
 * @returns {() => number} the next value in [0, 1) at each call
 */
export function lcg(seed) {
  let seedState = seed >>> 0;
  return () => {
    seedState = (Math.imul(seedState, 1664525) + 1013904223) >>> 0;
    return seedState / 4294967296;
  };
}
