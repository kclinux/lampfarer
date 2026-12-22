// XP pacing model of LEVELS.md 9.4. One normal first pass: every room in region order, each placed and wave enemy
// killed once (no re-kills counted), the kill bounties topped up with extra kills where the rooms hold too few, each
// boss once, each Ember Ring tier won once right after its region. Quests give no XP (ARCHITECTURE 4.4).
// Targets: on the main path alone (no Ring, no bounties) level 3 is reached inside Thornwood, 6 inside Glimmerdeep,
// 9 inside Cinderforge and 12 on entering the Hollow; the full pass is held to the same. The level curve is
// 40 + 30L + 6L^2 XP per level, capped at 15.
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './ids.mjs';

/**
 * The XP needed to go from one level to the next.
 * @param {number} level the current level, 1 to 15
 * @returns {number} the XP for the next level; 0 at the cap
 */
export const xpToNext = (level) => (level >= 15 ? 0 : 40 + 30 * level + 6 * level * level);

/**
 * The level a total of XP reaches.
 * @param {number} experience XP gathered since level 1
 * @returns {number} the level, 1 to 15
 */
export function levelAt(experience) {
  let level = 1,
    need = 0;
  while (level < 15 && experience >= need + xpToNext(level)) {
    need += xpToNext(level);
    level++;
  }
  return level;
}
/**
 * The total XP needed to reach a level from level 1.
 * @param {number} level the level, 1 to 15
 * @returns {number} the XP
 */
export function xpFor(level) {
  let total = 0;
  for (let reached = 1; reached < level; reached++) total += xpToNext(reached);
  return total;
}

/**
 * The XP at the pacing checkpoints: for each region (tw, gd, cf) on arrival, after its boss and bounty, and after its
 * Ring tier; for the Hollow on entering it and after its last fight.
 * @typedef {{ tw: RegionXp, gd: RegionXp, cf: RegionXp, hollow: { enter: number, colossus?: number } }} Checkpoints
 */
/** @typedef {{ before: number, after: number, afterRing: number }} RegionXp the XP at one region's checkpoints */
/** @typedef {'tw' | 'gd' | 'cf'} RegionCode the code of a region with a boss, a bounty and a Ring tier */

/** @type {{ code: RegionCode, boss: string, bounty: (string | number)[], ring: number }[]} */
const REGIONS = [
  { code: 'tw', boss: 'briarmother', bounty: ['thornling', 12], ring: 0 }, // b_tw_1
  { code: 'gd', boss: 'glasswarden', bounty: ['shardback', 4], ring: 1 }, // b_gd_1
  { code: 'cf', boss: 'bellowsking', bounty: ['hound', 8], ring: 2 }, // b_cf_1
];
/** @type {Record<RegionCode | 'hollow', number>} the level each region's target is */
const TARGETS = { 'tw': 3, 'gd': 6, 'cf': 9, 'hollow': 12 };

/**
 * Imports every room of the game (debug rooms and helpers left out).
 * @returns {Promise<Record<string, import('../../../src/world/puzzle-core.js').RoomDefinition>>} the room definitions
 *   by id
 * @throws {Error} when the rooms folder or a room file cannot be read
 */
export async function loadRoomDefinitions() {
  const dir = path.join(ROOT, 'src/world/rooms');
  /** @type {Record<string, import('../../../src/world/puzzle-core.js').RoomDefinition>} */
  const out = {};
  for (const file of readdirSync(dir).filter(
    (name) => name.endsWith('.js') && !name.startsWith('zz_') && !name.startsWith('_'),
  )) {
    const definition = (await import(pathToFileURL(path.join(dir, file)).href)).default;
    out[definition.id] = definition;
  }
  return out;
}

/**
 * The enemies a room object places: an enemy itself, or every enemy of a waves object.
 * @param {import('../../../src/world/puzzle-core.js').ObjectSpec} object the object
 * @returns {{ kind: string, elite?: boolean }[]} the enemies; none for any other object
 */
function enemiesOf(object) {
  // validate-rooms requires an enemy's kind and a waves object's list of waves, so neither check drops one
  if (object.type === 'enemy') return object.kind === undefined ? [] : [{ kind: object.kind, elite: object.elite }];
  return object.type === 'waves' && object.waves ? object.waves.flat() : [];
}

/**
 * Plays the XP model through the first pass.
 * @param {{ xp: Record<string, number>, ring: { tiers: { waves: { kind: string, elite?: boolean }[][] }[] } }} ECONOMY
 *   the game's economy table (src/world/economy.js): its xp values and Ring tiers
 * @param {Record<string, import('../../../src/world/puzzle-core.js').RoomDefinition>} rooms the room definitions by id (loadRoomDefinitions)
 * @param {{ ring?: boolean, bounties?: boolean }} [opts] both true (the default) for the full pass, both false for
 *   the main path alone
 * @returns {{ rows: { at: string, xp: number, level: number }[], checkpoints: Checkpoints }} the XP and level after
 *   each step, and the XP at the checkpoints
 */
export function pacing(ECONOMY, rooms, { ring = true, bounties = true } = {}) {
  const xpTable = ECONOMY.xp;
  /** @type {(kind: string, elite: boolean | undefined) => number} */
  const kill = (kind, elite) => (xpTable[kind] || 0) * (elite ? xpTable.eliteMultiplier : 1);
  /** @type {{ at: string, xp: number, level: number }[]} */
  const rows = [];
  let experience = 0;
  /** @type {(at: string) => number} */
  const mark = (at) => rows.push({ at, xp: Math.round(experience), level: levelAt(experience) });
  /** @type {Partial<Checkpoints>} */
  const checkpoints = {};
  for (const region of REGIONS) {
    const before = experience;
    /** @type {Record<string, number>} enemies placed in the region, by kind */
    const kinds = {};
    for (const id of Object.keys(rooms)
      .filter((roomId) => roomId.startsWith(region.code + '_'))
      .sort()) {
      for (const object of rooms[id].objects || []) {
        for (const enemy of enemiesOf(object)) {
          experience += kill(enemy.kind, enemy.elite);
          kinds[enemy.kind] = (kinds[enemy.kind] || 0) + 1;
        }
      }
      if (id === region.code + '_08') experience += xpTable[region.boss] || 0;
      mark(id);
    }
    if (bounties) {
      const [kind, bountyCount] = /** @type {[string, number]} */ (region.bounty),
        extra = Math.max(0, bountyCount - (kinds[kind] || 0));
      experience += extra * kill(kind, false);
      mark(`bounty: ${extra} more ${kind}`);
    }
    const after = experience;
    if (ring) {
      for (const enemy of ECONOMY.ring.tiers[region.ring].waves.flat()) experience += kill(enemy.kind, enemy.elite);
      mark(`ring tier ${region.ring + 1}`);
    }
    checkpoints[region.code] = {
      before: Math.round(before),
      after: Math.round(after),
      afterRing: Math.round(experience),
    };
  }
  checkpoints.hollow = { enter: Math.round(experience) };
  mark('enter the Hollow');
  for (const id of ['ho_01', 'ho_02']) {
    for (const object of (rooms[id] && rooms[id].objects) || []) {
      for (const enemy of enemiesOf(object)) experience += kill(enemy.kind, enemy.elite);
    }
    mark(id);
  }
  checkpoints.hollow.colossus = Math.round(experience);
  return { rows, checkpoints: /** @type {Checkpoints} */ (checkpoints) }; // every region and the Hollow are filled in
}

/**
 * Checks the targets: each region's target level is crossed inside it, below the target on arrival (after the
 * previous Ring tier) and at or above it when the region (boss and bounty) is done.
 * @param {Checkpoints} checkpoints the checkpoints from pacing()
 * @returns {Record<string, boolean>} for tw, gd, cf and hollow: whether that region's target is met
 */
export function meetsTargets(checkpoints) {
  /** @type {Record<string, boolean>} */
  const out = {};
  for (const code of /** @type {RegionCode[]} */ (['tw', 'gd', 'cf'])) {
    const need = xpFor(TARGETS[code]);
    out[code] = checkpoints[code].before < need && checkpoints[code].after >= need;
  }
  out.hollow = checkpoints.hollow.enter >= xpFor(TARGETS.hollow);
  return out;
}
