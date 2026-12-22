// Fixed id lists for the level tools and the story checker, read from src/core/const.js, their one source (ARCHITECTURE
// section 0). There is no second copy: a list that const.js does not export stops the tool with an error naming it.

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as Const from '../../../src/core/const.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** The project's root folder, as an absolute path. */
export const ROOT = path.resolve(HERE, '../../..');

/**
 * The named lists of src/core/const.js, in the given order.
 * @template {keyof typeof Const} K
 * @param {K[]} names the list names
 * @returns {Pick<typeof Const, K>} a new object with those lists
 * @throws {Error} when const.js exports no value under one of the names
 */
export function constLists(names) {
  const missing = names.filter((name) => Const[name] === undefined);
  if (missing.length) throw new Error('src/core/const.js exports no ' + missing.join(', '));
  return /** @type {Pick<typeof Const, K>} */ (Object.fromEntries(names.map((name) => [name, Const[name]])));
}

/**
 * The names of the fixed lists the level tools use (loadIds).
 * @typedef {'MAX_ROOM_WIDTH' | 'MAX_ROOM_HEIGHT' | 'REGIONS' | 'RELIC_IDS' | 'KINDLING_IDS' | 'RESOURCE_IDS' |
 *   'GEAR_SLOTS' | 'ENEMY_KINDS' | 'BOSS_KINDS' | 'NPC_IDS' | 'TRACK_IDS' | 'AMBIENCE_IDS' | 'WEATHER_IDS' |
 *   'CUTSCENE_IDS' | 'QUEST_IDS' | 'BOUNTY_IDS' | 'TABLET_IDS' | 'MOTH_IDS' | 'START_ROOM' | 'RING_ROOM'} IdName
 */
/**
 * The fixed lists the level tools use, from src/core/const.js.
 * @returns {Pick<typeof Const, IdName>} the lists by name
 * @throws {Error} when const.js lacks one of them
 */
export function loadIds() {
  return constLists([
    'MAX_ROOM_WIDTH',
    'MAX_ROOM_HEIGHT',
    'REGIONS',
    'RELIC_IDS',
    'KINDLING_IDS',
    'RESOURCE_IDS',
    'GEAR_SLOTS',
    'ENEMY_KINDS',
    'BOSS_KINDS',
    'NPC_IDS',
    'TRACK_IDS',
    'AMBIENCE_IDS',
    'WEATHER_IDS',
    'CUTSCENE_IDS',
    'QUEST_IDS',
    'BOUNTY_IDS',
    'TABLET_IDS',
    'MOTH_IDS',
    'START_ROOM',
    'RING_ROOM',
  ]);
}
