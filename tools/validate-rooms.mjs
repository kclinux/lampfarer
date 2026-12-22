#!/usr/bin/env node
// The structural half of ARCHITECTURE 4.1: every room, the room graph,
// the fixed id lists, quests, bounties and flags. The solver half (rules 4 to 8 for puzzle rooms)
// is tools/solve.mjs.
//
// Usage: node tools/validate-rooms.mjs [--room <id>] [--quiet] [--report]
//   --report  also print a per-region summary (rooms, enemies, nodes, chest loot).
// Exit code 0 when no errors. Warnings never fail the run.

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadIds, ROOT } from './lib/solver/ids.mjs';
import { makeGrid, flood, touches, zoneHit } from './lib/solver/reach.mjs';
import { readCommandLine } from './lib/cli.mjs';
import { parseRoom, TILE_NAMES } from '../src/world/puzzle-core.js';
import { isOneOf } from '../src/core/const.js';

const { values: args } = readCommandLine({
  usage: 'node tools/validate-rooms.mjs [--room <id>] [--quiet] [--report]',
  options: {
    room: { type: 'string' },
    quiet: { type: 'boolean', default: false },
    report: { type: 'boolean', default: false },
  },
});
const only = args.room ?? null;
const { quiet, report } = args;

const IDS = loadIds();
/** @type {string[]} */
const errors = [];
/** @type {string[]} */
const warnings = [];
/**
 * Records an error.
 * @param {string} where the room, object or file it is in
 * @param {string} msg what is wrong
 * @returns {number} the number of errors so far
 */
const err = (where, msg) => errors.push(`${where}: ${msg}`);
/**
 * Records a warning.
 * @param {string} where the room, object or file it is in
 * @param {string} msg what is wrong
 * @returns {number} the number of warnings so far
 */
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);
/** @type {[string, unknown][]} each condition to check once the flags are known, and where it is */
const pendingConditions = [];

const ID_PATTERN = /^[a-z0-9_]+$/;
const FLAG_PATTERN = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;
const GROUP_PATTERN = /^[A-Za-z0-9_]{1,8}$/;
const DIRS = ['n', 'e', 's', 'w'];
const LOOT_NUMBER = ['glim', 'resin', 'glass', 'ore', 'core', 'key', 'heart'];
const PUZZLE_KINDS = ['blocks', 'ice', 'plates', 'switches', 'braziers', 'beams', 'runes', 'mixed'];
const OPENS = ['board', 'ring', 'smith'];
/**
 * Whether a param is one of a list's values.
 * @param {ReadonlyArray<string>} list the values allowed
 * @param {string | undefined} value the param as the room gives it
 * @returns {boolean} true when it is listed; false when it is missing
 */
function listed(list, value) {
  return value !== undefined && list.includes(value);
}
/** Every object type a room may hold. */
const KNOWN_TYPES = new Set([
  'exit',
  'door',
  'gate',
  'block',
  'plate',
  'switch',
  'brazier',
  'bramble',
  'emitter',
  'mirror',
  'receptor',
  'rune',
  'reset',
  'hazard',
  'chest',
  'pot',
  'node',
  'npc',
  'tablet',
  'sign',
  'waystone',
  'torch',
  'enemy',
  'waves',
  'trigger',
  'boss',
  'moth',
]);
/** @type {Record<string, string>} each region's id code, by region */
const CODE_OF = Object.fromEntries(Object.entries(IDS.REGIONS).map(([id, region]) => [id, region.code]));

// ---------------------------------------------------------------- load rooms
const ROOM_DIR = path.join(ROOT, 'src/world/rooms');
const files = existsSync(ROOM_DIR)
  ? readdirSync(ROOM_DIR)
      .filter((file) => file.endsWith('.js') && !file.startsWith('_'))
      .sort()
  : [];
/** @typedef {import('../src/world/puzzle-core.js').RoomDefinition} RoomDefinition */
/** @type {Map<string, RoomDefinition>} the room files by id */
const rooms = new Map();
for (const file of files) {
  const id = file.slice(0, -3);
  try {
    const module = await import(pathToFileURL(path.join(ROOM_DIR, file)).href);
    if (!module.default || typeof module.default !== 'object') {
      err(file, 'no default export object');
      continue;
    }
    if (module.default.id !== id) err(file, `id '${module.default.id}' does not match the file name`);
    rooms.set(id, module.default);
  } catch (error) {
    err(file, 'failed to import: ' + /** @type {Error} */ (error).message);
  }
}
if (!rooms.size) err('rooms', 'no room files found in src/world/rooms/');

// ---------------------------------------------------------------- per room
/** @type {Map<string, ReturnType<typeof readRoom>>} the parsed rooms by id */
const parsed = new Map();
const tabletsSeen = new Map();
const mothsSeen = new Map();
let heartCount = 0;
const heartWhere = [];
/**
 * A region's counts for the report: rooms, placed and wave enemies, elites, nodes, pots, chests per room, puzzles,
 * and the chests' loot by kind (`loot_<kind>`).
 * @typedef {{ rooms: number, enemies: number, waveEnemies: number, elites: number, nodes: number, pots: number,
 *   chests: Record<string, number>, puzzles: number, [loot: `loot_${string}`]: number }} RegionStats
 */
/** @type {Record<string, RegionStats>} the report's counts, by region */
const regionStats = {};

/** @typedef {import('../src/world/puzzle-core.js').ObjectSpec} ObjectSpec */
// Object types that occupy a tile as a solid (ARCHITECTURE 3.15 solidity table). The kernel keeps the same table
// unexported; its parser reports two of these on one tile as an error.
const SOLID_TYPES = new Set([
  'block',
  'gate',
  'door',
  'switch',
  'brazier',
  'bramble',
  'emitter',
  'mirror',
  'receptor',
  'chest',
  'npc',
  'torch',
  'tablet',
  'sign',
  'waystone',
  'pot',
  'node',
]);
/**
 * A room as the game's parser reads it, with the tile and solid lookups the checks and the reach grids use.
 * @param {import('../src/world/puzzle-core.js').RoomDefinition} definition the room as its file exports it
 * @returns {{ objects: ObjectSpec[], errors: string[], tileAt: (x: number, y: number) => string, solidAt: Map<string, ObjectSpec> }}
 *   the objects (from the layout and the object list, merged where they meet), every rule the room breaks, a tile
 *   reader ('void' outside), and the first solid object on each "x,y"
 */
function readRoom(definition) {
  const parsedRoom = parseRoom(definition);
  /** @type {(x: number, y: number) => string} */
  const tileAt = (x, y) =>
    x < 0 || y < 0 || x >= parsedRoom.width || y >= parsedRoom.height
      ? 'void'
      : TILE_NAMES[parsedRoom.tiles[y * parsedRoom.width + x]];
  /** @type {Map<string, ObjectSpec>} */
  const solidAt = new Map();
  for (const object of parsedRoom.objects) {
    const spot = object.x + ',' + object.y;
    if (SOLID_TYPES.has(object.type) && !solidAt.has(spot)) solidAt.set(spot, object);
  }
  return { objects: parsedRoom.objects, errors: parsedRoom.errors, tileAt, solidAt };
}

/**
 * Checks a door's lock: enemies, key, solved, group:<group> or flag:<flag>.
 * @param {string} where the door, for a message
 * @param {unknown} lock the lock as the room gives it
 * @returns {void}
 */
function checkGroupLock(where, lock) {
  if (/** @type {unknown[]} */ (['enemies', 'key', 'solved']).includes(lock)) return;
  if (typeof lock !== 'string') {
    err(where, 'door lock missing');
    return;
  }
  if (lock.startsWith('group:') && GROUP_PATTERN.test(lock.slice(6))) return;
  if (lock.startsWith('flag:') && FLAG_PATTERN.test(lock.slice(5))) return;
  err(where, `bad door lock '${lock}'`);
}

/**
 * Checks a chest's loot (or a quest step's reward), and counts its hearts and moths.
 * @param {string} where the chest or step, for a message
 * @param {unknown} loot the loot as the data gives it
 * @param {string} roomId the room it is in; 'quest' for a quest reward, whose hearts are counted with the quests
 * @returns {void}
 */
function checkLoot(where, loot, roomId) {
  if (!loot || typeof loot !== 'object') {
    err(where, 'chest without loot');
    return;
  }
  for (const [item, value] of Object.entries(loot)) {
    if (LOOT_NUMBER.includes(item)) {
      if (!Number.isInteger(value) || value < 1) err(where, `loot ${item} must be a positive integer`);
      if (item === 'core') err(where, 'no core in chests (4.1)');
      if (item === 'heart' && roomId !== 'quest') {
        heartCount += value;
        heartWhere.push(roomId);
      } // quest hearts are counted once, with the quests
    } else if (item === 'relic') {
      if (!IDS.RELIC_IDS.includes(value)) err(where, `unknown relic '${value}'`);
    } else if (item === 'moth') {
      if (!IDS.MOTH_IDS.includes(value)) err(where, `unknown moth '${value}'`);
      else {
        if (mothsSeen.has(value)) err(where, `moth ${value} also placed in ${mothsSeen.get(value)}`);
        mothsSeen.set(value, roomId);
      }
    } else err(where, `unknown loot key '${item}'`);
  }
}

for (const [id, definition] of rooms) {
  if (only && id !== only) continue;
  const where = id;
  if (!ID_PATTERN.test(id)) err(where, 'room id must match [a-z0-9_]+');
  const code = id.slice(0, 2);
  if (!Object.values(CODE_OF).includes(code) && !id.startsWith('zz_')) {
    err(where, `id must start with a region code (hg tw gd cf ho)`);
  }
  if (!CODE_OF[definition.region]) err(where, `unknown region '${definition.region}'`);
  else if (!id.startsWith('zz_') && CODE_OF[definition.region] !== code) {
    err(where, `region ${definition.region} does not match the id prefix`);
  }
  if (typeof definition.name !== 'string' || !definition.name.length || definition.name.length > 40) {
    err(where, 'name must be 1 to 40 characters');
  }
  if (!Number.isInteger(definition.w) || definition.w < 24 || definition.w > IDS.MAX_ROOM_WIDTH) {
    err(where, `w ${definition.w} outside 24..${IDS.MAX_ROOM_WIDTH}`);
  }
  if (!Number.isInteger(definition.h) || definition.h < 14 || definition.h > IDS.MAX_ROOM_HEIGHT) {
    err(where, `h ${definition.h} outside 14..${IDS.MAX_ROOM_HEIGHT}`);
  }
  for (const [symbol, entry] of Object.entries(definition.legend || {})) {
    if (symbol.length !== 1) err(where, `legend key '${symbol}' must be one character`);
    if (!entry || typeof entry.tile !== 'string') err(where, `legend '${symbol}' needs a tile`);
    if (entry && entry.obj && !KNOWN_TYPES.has(entry.obj.type)) {
      err(where, `legend '${symbol}' has unknown object type '${entry.obj.type}'`);
    }
    if (entry && entry.obj && (entry.obj.x !== undefined || entry.obj.y !== undefined)) {
      err(where, `legend '${symbol}' object must not have x, y`);
    }
  }
  const room = readRoom(definition);
  for (const problem of room.errors) err(where, problem);
  parsed.set(id, room);
  // objects
  const idsInRoom = new Set(),
    keysInRoom = new Set();
  const stats = (regionStats[definition.region] = regionStats[definition.region] || {
    rooms: 0,
    enemies: 0,
    waveEnemies: 0,
    elites: 0,
    nodes: 0,
    pots: 0,
    chests: {},
    puzzles: 0,
  });
  stats.rooms++;
  let enemyCount = 0,
    nodeCount = 0;
  for (const object of room.objects) {
    const objectWhere = `${where} ${object.type}@${object.x},${object.y}`;
    if (!KNOWN_TYPES.has(object.type)) {
      err(objectWhere, 'unknown object type');
      continue;
    }
    if (object.id !== undefined && object.type !== 'npc') {
      if (!ID_PATTERN.test(object.id)) err(objectWhere, 'object id must match [a-z0-9_]+');
      if (idsInRoom.has(object.id)) err(objectWhere, `duplicate object id '${object.id}'`);
      idsInRoom.add(object.id);
    }
    if (object.type !== 'waves' && (!Number.isInteger(object.x) || !Number.isInteger(object.y))) {
      err(objectWhere, 'x and y must be integers');
    }
    // saved key (ARCH 5.3): <room>.<id>, or <room>.<type>.<x>.<y>; two objects must not share one
    if (object.type !== 'npc' && object.type !== 'enemy' && object.type !== 'waves') {
      const key = object.id !== undefined ? object.id : `${object.type}.${object.x}.${object.y}`;
      if (keysInRoom.has(key)) {
        err(objectWhere, `shares its saved key '${definition.id}.${key}' with another object; give one an id`);
      }
      keysInRoom.add(key);
    }
    switch (object.type) {
      case 'exit': {
        const target = object.to === undefined ? undefined : rooms.get(object.to);
        if (!target) {
          if (!only) err(objectWhere, `exit to unknown room '${object.to}'`);
        } else if (!target.spawns || object.spawn === undefined || !target.spawns[object.spawn]) {
          err(objectWhere, `room ${object.to} has no spawn '${object.spawn}'`);
        }
        if (object.requires !== undefined) {
          if (!FLAG_PATTERN.test(object.requires)) err(objectWhere, 'requires must be a flag name');
          if (typeof object.requiresText !== 'string') err(objectWhere, 'requires without requiresText');
        }
        break;
      }
      case 'door':
        checkGroupLock(objectWhere, object.lock);
        break;
      case 'gate':
      case 'plate':
      case 'receptor':
      case 'rune':
        if (!GROUP_PATTERN.test(object.group || 'A')) err(objectWhere, 'bad group');
        break;
      case 'switch':
        if (!['toggle', 'timed'].includes(object.mode || 'toggle')) {
          err(objectWhere, 'switch mode must be toggle or timed');
        }
        if (object.mode === 'timed' && !(object.time !== undefined && object.time > 0)) {
          err(objectWhere, 'timed switch needs time > 0');
        }
        break;
      case 'brazier':
        if (object.order !== undefined && !(Number.isInteger(object.order) && object.order >= 1)) {
          err(objectWhere, 'order must be 1..n');
        }
        if (object.timed !== undefined && !(object.timed > 0)) err(objectWhere, 'timed must be > 0');
        break;
      case 'emitter':
        if (!listed(DIRS, object.dir)) err(objectWhere, 'emitter dir must be n e s w');
        break;
      case 'mirror':
        if (!listed(['/', '\\'], object.orient)) err(objectWhere, "mirror orient must be '/' or '\\\\'");
        break;
      case 'hazard':
        if (!listed(['spikes', 'jet'], object.kind)) err(objectWhere, 'hazard kind must be spikes or jet');
        if (
          object.period === undefined ||
          object.on === undefined ||
          !(object.period > 0) ||
          !(object.on > 0) ||
          object.on >= object.period
        ) {
          err(objectWhere, 'hazard needs 0 < on < period');
        }
        if (object.kind === 'jet' && !listed(DIRS, object.dir)) err(objectWhere, 'jet needs dir');
        break;
      case 'chest':
        checkLoot(objectWhere, object.loot, id);
        stats.chests[id] = (stats.chests[id] || 0) + 1;
        for (const [item, value] of Object.entries(object.loot || {})) {
          if (typeof value === 'number') {
            const lootKey = /** @type {`loot_${string}`} */ ('loot_' + item);
            stats[lootKey] = (stats[lootKey] || 0) + value;
          }
        }
        break;
      case 'pot':
        stats.pots++;
        break;
      case 'node':
        nodeCount++;
        stats.nodes++;
        if (object.kind && !['resin', 'glass', 'ore'].includes(object.kind)) {
          err(objectWhere, 'node kind must be resin, glass or ore');
        }
        break;
      case 'npc':
        if (!listed(IDS.NPC_IDS, object.id)) err(objectWhere, `unknown npc id '${object.id}'`);
        if (object.dialogue !== undefined && typeof object.dialogue !== 'string') {
          err(objectWhere, 'npc dialogue must be a dialogue id; leave it out to use the talk rules (defineNpcTalk)');
        }
        break;
      case 'tablet':
        if (!listed(IDS.TABLET_IDS, object.codex)) err(objectWhere, `unknown tablet codex '${object.codex}'`);
        else {
          if (tabletsSeen.has(object.codex)) {
            err(objectWhere, `tablet ${object.codex} also placed in ${tabletsSeen.get(object.codex)}`);
          }
          tabletsSeen.set(object.codex, id);
        }
        break;
      case 'sign':
        if (object.opens !== undefined && !OPENS.includes(object.opens)) {
          err(objectWhere, `sign opens must be one of ${OPENS.join(', ')}`);
        }
        if (typeof object.text !== 'string' || object.text.length > 140) {
          err(objectWhere, 'sign text must be a string of at most 140 characters');
        }
        if (
          object.textLit !== undefined &&
          (object.id !== 'great_lantern' || typeof object.textLit !== 'string' || object.textLit.length > 140)
        ) {
          err(objectWhere, 'sign textLit is only for the great_lantern plaque: a string of at most 140 characters');
        }
        break;
      case 'torch':
        break;
      case 'enemy':
        enemyCount++;
        stats.enemies++;
        if (object.elite) stats.elites++;
        if (!listed(IDS.ENEMY_KINDS, object.kind)) err(objectWhere, `unknown enemy kind '${object.kind}'`);
        if (object.group !== undefined && !GROUP_PATTERN.test(object.group)) err(objectWhere, 'bad enemy group');
        break;
      case 'boss':
        if (!listed(IDS.BOSS_KINDS, object.kind)) err(objectWhere, `unknown boss kind '${object.kind}'`);
        break;
      case 'moth':
        if (!listed(IDS.MOTH_IDS, object.id)) err(objectWhere, `unknown moth id '${object.id}'`);
        else {
          if (mothsSeen.has(object.id)) {
            err(objectWhere, `moth ${object.id} also placed in ${mothsSeen.get(object.id)}`);
          }
          mothsSeen.set(object.id, id);
        }
        break;
      case 'trigger':
        if (object.cutscene !== undefined && !isOneOf(IDS.CUTSCENE_IDS, object.cutscene)) {
          err(objectWhere, `unknown cutscene '${object.cutscene}'`);
        }
        if (object.flag !== undefined && !FLAG_PATTERN.test(object.flag)) err(objectWhere, 'bad trigger flag name');
        if (object.when !== undefined) checkCondition(objectWhere, object.when);
        break;
      case 'waves': {
        const trigger = object.trigger;
        if (!Array.isArray(trigger) || trigger.length !== 4) err(objectWhere, 'waves.trigger must be [x,y,w,h]');
        if (!Array.isArray(object.waves) || !object.waves.length) {
          err(objectWhere, 'waves.waves must be a non-empty list');
        }
        for (const wave of object.waves || []) {
          for (const enemy of wave) {
            stats.waveEnemies++;
            if (enemy.elite) stats.elites++;
            if (!isOneOf(IDS.ENEMY_KINDS, enemy.kind)) err(objectWhere, `wave enemy kind '${enemy.kind}' unknown`);
            const tile = room.tileAt(enemy.x, enemy.y);
            if (!(tile === 'floor' || tile === 'floor2' || tile === 'bridge')) {
              err(objectWhere, `wave enemy at ${enemy.x},${enemy.y} stands on '${tile}'`);
            }
            if (room.solidAt.has(enemy.x + ',' + enemy.y)) {
              err(objectWhere, `wave enemy at ${enemy.x},${enemy.y} is inside a solid object`);
            }
          }
        }
        if (object.group !== undefined && !GROUP_PATTERN.test(object.group)) err(objectWhere, 'bad waves group');
        break;
      }
      default:
        break;
    }
    if (object.type === 'enemy' || object.type === 'boss') {
      const tile = object.x === undefined || object.y === undefined ? undefined : room.tileAt(object.x, object.y);
      if (!(tile === 'floor' || tile === 'floor2' || tile === 'bridge')) err(objectWhere, `stands on '${tile}'`);
      if (room.solidAt.has(object.x + ',' + object.y)) err(objectWhere, 'inside a solid object');
    }
  }
  if (enemyCount > 40) err(where, `${enemyCount} placed enemies (max 40)`);
  if (nodeCount > 16) err(where, `${nodeCount} nodes (max 16)`);
  // spawns
  if (!definition.spawns || !definition.spawns.default) err(where, 'spawns.default is required');
  for (const [name, spawn] of Object.entries(definition.spawns || {})) {
    if (!Array.isArray(spawn) || spawn.length !== 2) {
      err(where, `spawn ${name} must be [x, y]`);
      continue;
    }
    const tile = room.tileAt(spawn[0], spawn[1]);
    if (!(tile === 'floor' || tile === 'floor2' || tile === 'bridge')) {
      err(where, `spawn ${name} at ${spawn} is on '${tile}'`);
    }
    const solid = room.solidAt.get(spawn[0] + ',' + spawn[1]);
    if (solid) err(where, `spawn ${name} at ${spawn} is inside a ${solid.type}`);
  }
  // exits on the room edge and walkable
  for (const exit of room.objects.filter((object) => object.type === 'exit')) {
    let edge = true,
      walk = true;
    if (exit.x === undefined || exit.y === undefined) continue; // parseRoom reports it; it covers no tile
    for (let x = exit.x; x < exit.x + (exit.w || 1); x++) {
      for (let y = exit.y; y < exit.y + (exit.h || 1); y++) {
        if (!(x === 0 || y === 0 || x === definition.w - 1 || y === definition.h - 1)) edge = false;
        const tile = room.tileAt(x, y);
        if (!(tile === 'floor' || tile === 'floor2' || tile === 'bridge')) walk = false;
      }
    }
    if (!edge) warn(where, `exit to ${exit.to} is not on the room edge`);
    if (!walk) err(where, `exit to ${exit.to} covers a tile that cannot be walked`);
  }
  // props
  const properties = definition.props || {};
  if (properties.dark !== undefined && !(properties.dark >= 0 && properties.dark <= 0.9)) {
    err(where, 'props.dark must be 0..0.9');
  }
  if (properties.music !== undefined && !isOneOf(IDS.TRACK_IDS, properties.music)) {
    err(where, `unknown music '${properties.music}'`);
  }
  if (properties.ambience !== undefined && !isOneOf(IDS.AMBIENCE_IDS, properties.ambience)) {
    err(where, `unknown ambience '${properties.ambience}'`);
  }
  if (properties.weather !== undefined && !listed(IDS.WEATHER_IDS, properties.weather)) {
    err(where, `unknown weather '${properties.weather}'`);
  }
  if (
    definition.onEnter !== null &&
    definition.onEnter !== undefined &&
    !isOneOf(IDS.CUTSCENE_IDS, definition.onEnter)
  ) {
    err(where, `unknown onEnter cutscene '${definition.onEnter}'`);
  }
  if (
    definition.map !== undefined &&
    !(Array.isArray(definition.map) && definition.map.length === 2 && definition.map.every(Number.isInteger))
  ) {
    err(where, 'map must be [col, row]');
  }
  // puzzle rules (structural half)
  const puzzle = definition.puzzle;
  if (puzzle) {
    stats.puzzles++;
    if (!PUZZLE_KINDS.includes(puzzle.kind)) err(where, `puzzle.kind '${puzzle.kind}' unknown`);
    if (
      typeof puzzle.goal !== 'string' ||
      !puzzle.goal.split('&').every((/** @type {string} */ part) => /^group:[A-Za-z0-9_]{1,8}$/.test(part.trim()))
    ) {
      err(where, 'puzzle.goal must be group:X joined with &');
    }
    if (puzzle.solvedFlag !== id + '.solved') err(where, `puzzle.solvedFlag must be '${id}.solved'`);
    for (const relic of puzzle.relics || []) {
      if (!isOneOf(IDS.RELIC_IDS, relic)) err(where, `puzzle.relics: unknown relic '${relic}'`);
    }
    if (!Array.isArray(definition.hints) || definition.hints.length !== 3) {
      err(where, 'a puzzle room needs exactly three hints');
    }
    for (const hint of definition.hints || []) {
      if (typeof hint !== 'string' || !hint.length || hint.length > 140) {
        err(where, `hint too long or empty: '${hint}'`);
      }
    }
    const resets = room.objects.filter((object) => object.type === 'reset');
    if (!resets.length) err(where, 'puzzle room without a reset rune');
    for (const object of room.objects) {
      if (object.type === 'pot' || object.type === 'node') {
        err(where, `${object.type} at ${object.x},${object.y} not allowed in a puzzle room (4.1 rule 3)`);
      }
      if (object.type === 'bramble' && object.permanent) {
        err(where, `permanent bramble at ${object.x},${object.y} not allowed in a puzzle room`);
      }
      if (object.type === 'door' && typeof object.lock === 'string' && ['enemies', 'key'].includes(object.lock)) {
        err(where, `door lock '${object.lock}' in a puzzle room: the solver cannot open it`);
      }
      if (object.type === 'door' && String(object.lock).startsWith('flag:')) {
        warn(where, `door lock '${object.lock}' in a puzzle room: the solver treats it as shut`);
      }
    }
    const blocks = room.objects.filter((object) => object.type === 'block').length;
    if (blocks > 4) err(where, `${blocks} blocks (DESIGN 6.6: at most 4)`);
    const goalGroups = (puzzle.goal || '').split('&').map((/** @type {string} */ part) => part.trim().slice(6));
    for (const group of goalGroups) {
      const inputs = room.objects.filter(
        (object) =>
          (object.group || (['plate', 'switch', 'brazier', 'receptor', 'rune'].includes(object.type) ? 'A' : null)) ===
            group && ['plate', 'switch', 'brazier', 'receptor', 'rune'].includes(object.type),
      );
      if (!inputs.length) err(where, `goal group ${group} has no inputs`);
    }
    // reset reachable on foot from every spawn, no action taken
    const staticGrid = makeGrid(room, 'static');
    for (const [name, spawn] of Object.entries(definition.spawns || {})) {
      const seen = flood(staticGrid, spawn[0], spawn[1]);
      if (!resets.some((reset) => seen.has(reset.x + ',' + reset.y))) {
        err(where, `reset rune not reachable on foot from spawn '${name}' (4.1 rule 2)`);
      }
    }
    if (
      puzzle.timed &&
      !room.objects.some(
        (object) =>
          (object.type === 'switch' && object.mode === 'timed') || (object.type === 'brazier' && object.timed),
      )
    ) {
      warn(where, 'puzzle.timed set but nothing is timed');
    }
  } else if (definition.hints && definition.hints.length) err(where, 'hints are only for puzzle rooms');
  // structural reachability with everything openable and all relics
  const defaultSpawn = definition.spawns && definition.spawns.default;
  if (defaultSpawn) {
    const openGrid = makeGrid(room, 'open', { blink: true });
    const seen = flood(openGrid, defaultSpawn[0], defaultSpawn[1]);
    for (const [name, spawn] of Object.entries(definition.spawns)) {
      if (!seen.has(spawn[0] + ',' + spawn[1])) {
        err(where, `spawn '${name}' cannot be reached from default even with every relic`);
      }
    }
    for (const object of room.objects) {
      const objectWhere = `${where} ${object.type}@${object.x},${object.y}`;
      if (object.type === 'exit' && !zoneHit(seen, object)) {
        err(objectWhere, 'exit cannot be reached even with every relic');
      }
      if (
        ['chest', 'npc', 'tablet', 'sign', 'waystone'].includes(object.type) &&
        (object.x === undefined || object.y === undefined || !touches(seen, object.x, object.y, true))
      ) {
        err(objectWhere, 'cannot be reached to interact');
      }
      if (
        ['moth', 'reset', 'plate', 'rune'].includes(object.type) &&
        (object.x === undefined || object.y === undefined || !touches(seen, object.x, object.y, false))
      ) {
        err(objectWhere, 'cannot be stood on');
      }
    }
    // the "plain" view: what is reachable on foot without relics (informational for the report)
  }
}

// ---------------------------------------------------------------- exits match on both sides
for (const [id, definition] of rooms) {
  if (only && id !== only) continue;
  const room = parsed.get(id);
  if (!room) continue;
  for (const exit of room.objects.filter((object) => object.type === 'exit')) {
    if (exit.to === undefined) continue; // reported with the room's objects: an exit to no room
    const targetDefinition = rooms.get(exit.to);
    const targetRoom = parsed.get(exit.to);
    if (!targetDefinition || !targetRoom) continue;
    const back = targetRoom.objects.filter((object) => object.type === 'exit' && object.to === id);
    // debug rooms (zz_, never in a release) may link one way between themselves
    if (!back.length && id.startsWith('zz_') && exit.to.startsWith('zz_')) continue;
    if (!back.length) {
      err(`${id} exit->${exit.to}`, `${exit.to} has no exit back to ${id}`);
      continue;
    }
    const spawn = exit.spawn === undefined ? undefined : targetDefinition.spawns[exit.spawn];
    if (!spawn) continue;
    // the spawn we land on must be next to (within 2 tiles of) an exit of that room that leads back here
    const near = back.some(
      (backExit) =>
        backExit.x !== undefined &&
        backExit.y !== undefined &&
        spawn[0] >= backExit.x - 2 &&
        spawn[0] <= backExit.x + (backExit.w || 1) + 1 &&
        spawn[1] >= backExit.y - 2 &&
        spawn[1] <= backExit.y + (backExit.h || 1) + 1,
    );
    if (!near) {
      err(`${id} exit->${exit.to}`, `spawn '${exit.spawn}' in ${exit.to} is not beside its exit back to ${id}`);
    }
    // and that exit back must land beside this exit
    for (const backExit of back) {
      const backSpawn = backExit.spawn === undefined ? undefined : definition.spawns[backExit.spawn];
      if (!backSpawn) continue;
      const near2 =
        exit.x !== undefined &&
        exit.y !== undefined &&
        backSpawn[0] >= exit.x - 2 &&
        backSpawn[0] <= exit.x + (exit.w || 1) + 1 &&
        backSpawn[1] >= exit.y - 2 &&
        backSpawn[1] <= exit.y + (exit.h || 1) + 1;
      if (!near2 && back.length === 1) {
        err(`${exit.to} exit->${id}`, `lands on spawn '${backExit.spawn}', which is not beside the exit to ${exit.to}`);
      }
    }
  }
}

// ---------------------------------------------------------------- whole world
if (!only) {
  if (!rooms.has(IDS.START_ROOM)) err('world', `start room ${IDS.START_ROOM} missing`);
  if (!rooms.has(IDS.RING_ROOM)) err('world', `ring room ${IDS.RING_ROOM} missing`);
  // room graph reachable from the start
  const seen = new Set([IDS.START_ROOM]);
  const queue = [IDS.START_ROOM];
  while (queue.length) {
    const roomId = /** @type {string} */ (queue.pop()); // the loop runs while the queue has one
    const room = parsed.get(roomId);
    if (!room) continue;
    for (const exit of room.objects.filter((object) => object.type === 'exit')) {
      if (exit.to !== undefined && rooms.has(exit.to) && !seen.has(exit.to)) {
        seen.add(exit.to);
        queue.push(exit.to);
      }
    }
  }
  for (const id of rooms.keys()) {
    if (!seen.has(id) && !id.startsWith('zz_')) err(id, 'not reachable from the start room through exits');
  }
  for (const tablet of IDS.TABLET_IDS) if (!tabletsSeen.has(tablet)) err('world', `tablet ${tablet} is not placed`);
  const quests = /** @type {Record<string, QuestDefinition> | null} */ (await loadData('quests.js', 'defineQuests'));
  for (const quest of Object.values(quests || {})) {
    for (const reward of [quest.reward, ...(quest.steps || []).map((step) => step.reward)]) {
      if (reward && reward.heart) {
        heartCount += reward.heart;
        heartWhere.push('quest');
      }
    }
  }
  if (heartCount > 6) err('world', `${heartCount} hearts in the game (max 6): ${heartWhere.join(', ')}`);
  checkQuests(quests);
  await checkTemper(quests);
}

// moths are checked after quests so quest-given moths (none planned) would count
if (!only) for (const moth of IDS.MOTH_IDS) if (!mothsSeen.has(moth)) err('world', `moth ${moth} is not placed`);

// ---------------------------------------------------------------- quests, bounties, flags
/**
 * Reads a data file of src/world/data/ without booting the kernel: its define calls are captured, their arguments
 * merged (lists joined, maps assigned).
 * @param {string} file the file's name
 * @param {string} fnName the define function it calls
 * @returns {Promise<unknown[] | Record<string, unknown> | null>} what it defines; null when it is missing or fails
 */
async function loadData(file, fnName) {
  const filePath = path.join(ROOT, 'src/world/data', file);
  if (!existsSync(filePath)) {
    warn('data', `src/world/data/${file} not found`);
    return null;
  }
  let src = readFileSync(filePath, 'utf8');
  // Data files import their define function from the registry. Swap that import for a capture
  // so the file can be read here without booting the kernel.
  src = src.replace(
    /import\s*\{[^}]*\}\s*from\s*['"][^'"]*registry\.js['"];?/,
    `const __cap = []; const ${fnName} = (m) => __cap.push(m); export { __cap };`,
  );
  try {
    const module = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    /** @type {unknown[] | Record<string, unknown>} */
    const out = Array.isArray(module.__cap[0]) ? [] : {};
    // The calls all give lists or all give maps, so out is a list when an entry is one.
    for (const entry of module.__cap) {
      if (Array.isArray(entry)) /** @type {unknown[]} */ (out).push(...entry);
      else Object.assign(out, entry);
    }
    return out;
  } catch (error) {
    err('data', `src/world/data/${file} failed to load: ${/** @type {Error} */ (error).message}`);
    return null;
  }
}

// Every declared flag (the world's and the story's), with storyMissing set when src/story/flags.js does not exist
// yet. Read once, on first use.
/** @type {(Set<string> & { storyMissing?: boolean }) | null} */
let FLAGS = null;
/**
 * Every declared flag (see above).
 * @returns {Promise<Set<string> & { storyMissing?: boolean }>} the flags
 */
async function knownFlags() {
  if (FLAGS) return FLAGS;
  const flagList = await loadData('flags.js', 'defineFlags');
  FLAGS = new Set(/** @type {string[]} */ (flagList || []));
  const storyFile = path.join(ROOT, 'src/story/flags.js');
  FLAGS.storyMissing = !existsSync(storyFile);
  if (!FLAGS.storyMissing) {
    let src = readFileSync(storyFile, 'utf8');
    src = src.replace(
      /import\s*\{[^}]*\}\s*from\s*['"][^'"]*registry\.js['"];?/,
      'const __cap = []; const defineFlags = (m) => __cap.push(...m); export { __cap };',
    );
    try {
      const roomModule = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
      for (const flag of roomModule.__cap) FLAGS.add(flag);
    } catch (error) {
      warn('flags', 'src/story/flags.js failed to load: ' + /** @type {Error} */ (error).message);
    }
  }
  return FLAGS;
}

/**
 * Whether a flag the game sets by itself, without a declaration, is a real one (a room visited, solved or cleared, a
 * cutscene seen, a relic held, and the like).
 * @param {string} name the flag
 * @returns {boolean} true when it names something that exists
 */
function autoFlag(name) {
  const parts = name.split('.');
  if (parts[0] === 'visited' && parts.length === 2) return rooms.has(parts[1]);
  if (parts.length === 2 && rooms.has(parts[0]) && (parts[1] === 'solved' || parts[1] === 'cleared')) return true;
  if (parts.length === 2 && rooms.has(parts[0])) return true; // <roomId>.<objectId>
  if (parts.length === 4 && rooms.has(parts[0])) return true; // <roomId>.<type>.<x>.<y>
  if (parts[0] === 'cs' && parts.length === 2) return isOneOf(IDS.CUTSCENE_IDS, parts[1]);
  if (parts[0] === 'talk' && parts.length === 2) return isOneOf(IDS.NPC_IDS, parts[1]);
  if (parts[0] === 'has' && parts.length === 2) return isOneOf(IDS.RELIC_IDS, parts[1]);
  if (parts[0] === 'kindling' && parts.length === 2) return isOneOf(IDS.KINDLING_IDS, parts[1]);
  if (parts[0] === 'kindlings' && ['1', '2', '3'].includes(parts[1])) return true;
  if (parts[0] === 'boss' && parts.length === 3) {
    return isOneOf(IDS.BOSS_KINDS, parts[1]) && ['seen', 'dead'].includes(parts[2]);
  }
  if (parts[0] === 'ring' && ['tier1', 'tier2', 'tier3'].includes(parts[1])) return true;
  if (name === 'gear.upgraded') return true;
  if (parts[0] === 'moths' && ['3', '6', '9'].includes(parts[1])) return true;
  return false;
}

/**
 * Notes a condition, checked by flushConditions once the flags are known.
 * @param {string} where where it is, for a message
 * @param {unknown} expression the condition as the data gives it
 * @returns {void}
 */
function checkCondition(where, expression) {
  pendingConditions.push([where, expression]);
}
/**
 * Checks every noted condition: each term names a declared flag, a relic, a quest, or a kindling or level count.
 * @returns {Promise<void>}
 */
async function flushConditions() {
  const flags = await knownFlags();
  for (const [where, expression] of pendingConditions) {
    if (expression === '' || expression === undefined || expression === null) continue;
    if (typeof expression !== 'string' || expression.length > 200) {
      err(where, 'condition must be a string of at most 200 characters');
      continue;
    }
    for (const raw of expression.split('&')) {
      const term = raw.trim();
      let match;
      if ((match = /^!?flag:(.+)$/.exec(term))) {
        const flagName = match[1];
        if (!FLAG_PATTERN.test(flagName) || flagName.length > 48) err(where, `bad flag name '${flagName}'`);
        else if (!flags.has(flagName) && !autoFlag(flagName)) {
          if (flags.storyMissing) warn(where, `flag '${flagName}' is not declared (story flags not delivered yet)`);
          else err(where, `flag '${flagName}' is not declared`);
        }
      } else if ((match = /^relic:(.+)$/.exec(term))) {
        if (!isOneOf(IDS.RELIC_IDS, match[1])) err(where, `unknown relic '${match[1]}'`);
      } else if (/^kindlings>=\d+$/.test(term)) {
        /* ok */
      } else if (/^level>=\d+$/.test(term)) {
        /* ok */
      } else if ((match = /^quest:([a-z0-9_]+):(done|active)$/.exec(term))) {
        if (!isOneOf([...IDS.QUEST_IDS, ...IDS.BOUNTY_IDS], match[1])) err(where, `unknown quest '${match[1]}'`);
      } else err(where, `cannot parse condition term '${term}'`);
    }
  }
}

/**
 * A quest as src/world/data/quests.js defines it (ARCHITECTURE 4.4), in the shape these checks read it; each field is
 * checked before it is relied on.
 * @typedef {{ kind: string, order: number, start?: string, steps?: { done: string, reward?: Record<string, number> }[],
 *   reward?: Record<string, number>, count?: { event: string, target: number, match?: { kind?: string } },
 *   clean?: { room: string } }} QuestDefinition
 */
/**
 * Checks the quest table: every listed id defined and every defined id listed, kinds, order, conditions, rewards,
 * and the bounties' count or clean target.
 * @param {Record<string, QuestDefinition> | null} questDefinitions the quests by id; null when the file could not be
 *   read
 * @returns {void}
 */
function checkQuests(questDefinitions) {
  if (!questDefinitions) return;
  const all = [...IDS.QUEST_IDS, ...IDS.BOUNTY_IDS];
  for (const id of all) if (!questDefinitions[id]) err('quests', `${id} is not defined`);
  const goalEvents = ['enemy:dead', 'node:break', 'pot:break', 'chest:open'];
  for (const [id, quest] of Object.entries(questDefinitions)) {
    const where = 'quests ' + id;
    if (!isOneOf(all, id)) err(where, 'id not in QUEST_IDS or BOUNTY_IDS');
    if (!['main', 'side', 'bounty'].includes(quest.kind)) err(where, 'kind must be main, side or bounty');
    if (isOneOf(IDS.BOUNTY_IDS, id) !== (quest.kind === 'bounty')) {
      err(where, 'bounty ids must have kind bounty, and only they');
    }
    if (!Number.isInteger(quest.order)) err(where, 'order must be an integer');
    checkCondition(where + ' start', quest.start || '');
    for (const [i, step] of (quest.steps || []).entries()) {
      checkCondition(`${where} step ${i}`, step.done);
      if (step.reward) checkLoot(`${where} step ${i} reward`, step.reward, 'quest');
    }
    if (quest.reward) checkLootQuest(where, quest.reward);
    if (quest.kind === 'bounty') {
      if (!!quest.count === !!quest.clean) err(where, 'a bounty has exactly one of count or clean');
      if (quest.count) {
        if (!goalEvents.includes(quest.count.event)) err(where, `count.event must be one of ${goalEvents.join(', ')}`);
        if (!(Number.isInteger(quest.count.target) && quest.count.target > 0)) {
          err(where, 'count.target must be a positive integer');
        }
        if (
          quest.count.event === 'enemy:dead' &&
          quest.count.match &&
          quest.count.match.kind &&
          !isOneOf(IDS.ENEMY_KINDS, quest.count.match.kind)
        ) {
          err(where, 'count.match.kind unknown');
        }
      }
      if (quest.clean && !rooms.has(quest.clean.room)) err(where, `clean.room '${quest.clean.room}' does not exist`);
      if (quest.clean && rooms.has(quest.clean.room)) {
        const room = /** @type {ReturnType<typeof readRoom>} */ (parsed.get(quest.clean.room)); // every room is parsed
        if (!room.objects.some((object) => object.type === 'enemy')) {
          err(
            where,
            `clean.room ${quest.clean.room} has no placed enemies (waves never repeat, so it could not be retried)`,
          );
        }
      }
    } else if (!Array.isArray(quest.steps) || !quest.steps.length) err(where, 'main and side quests need steps');
  }
}
// The first-temper bonus is paid once, by q_first_temper's reward (the
// kernel pays quest rewards only). economy.firstTemperBonus must name the same loot.
/**
 * Checks that the first-temper bonus and q_first_temper's reward name the same loot.
 * @param {Record<string, QuestDefinition> | null} questDefinitions the quests by id
 * @returns {Promise<void>}
 */
async function checkTemper(questDefinitions) {
  const file = path.join(ROOT, 'src/world/economy.js');
  if (!questDefinitions || !questDefinitions.q_first_temper || !existsSync(file)) return;
  let economy;
  try {
    economy = (await import(pathToFileURL(file).href)).ECONOMY;
  } catch (error) {
    err('economy', 'economy.js failed to import: ' + /** @type {Error} */ (error).message);
    return;
  }
  const bonus = (economy && economy.firstTemperBonus) || {},
    reward = questDefinitions.q_first_temper.reward || {};
  const keys = new Set([...Object.keys(bonus), ...Object.keys(reward)]);
  for (const key of keys) {
    if ((bonus[key] || 0) !== (reward[key] || 0)) {
      err(
        'economy',
        `firstTemperBonus.${key} = ${bonus[key] || 0} but q_first_temper pays ${reward[key] || 0}; keep the two equal`,
      );
    }
  }
}
/**
 * Checks a quest's reward: positive whole counts of the loot kinds, a relic or a moth.
 * @param {string} where the quest, for a message
 * @param {Record<string, number>} loot the reward
 * @returns {void}
 */
function checkLootQuest(where, loot) {
  for (const [item, value] of Object.entries(loot)) {
    if (LOOT_NUMBER.includes(item)) {
      if (!Number.isInteger(value) || value < 1) err(where, `reward ${item} must be a positive integer`);
    } else if (item !== 'relic' && item !== 'moth') err(where, `unknown reward key '${item}'`);
  }
}

await flushConditions();

// ---------------------------------------------------------------- output
if (report) {
  console.log('ids: src/core/const.js; rooms: read by the game parser (puzzle-core parseRoom)');
  for (const [region, stats] of Object.entries(regionStats)) {
    const loot = Object.entries(stats)
      .filter(([key]) => key.startsWith('loot_'))
      .map(([key, value]) => `${key.slice(5)} ${value}`)
      .join(', ');
    console.log(
      `${region.padEnd(12)} rooms ${stats.rooms}, puzzles ${stats.puzzles}, placed enemies ${stats.enemies}, wave enemies ${stats.waveEnemies}, elites ${stats.elites}, nodes ${stats.nodes}, pots ${stats.pots}; chest loot: ${loot}`,
    );
  }
  console.log(
    `hearts ${heartCount}; tablets ${tabletsSeen.size}/${IDS.TABLET_IDS.length}; moths ${mothsSeen.size}/${IDS.MOTH_IDS.length}`,
  );
}
if (!quiet) for (const warning of warnings) console.log('WARN  ' + warning);
for (const error of errors) console.log('ERROR ' + error);
console.log(`validate-rooms: ${rooms.size} rooms, ${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);
