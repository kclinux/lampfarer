// Constants and fixed id lists of the game (ARCHITECTURE 0). DOM-free and imports nothing, so every module and
// every Node tool can use it. The id lists are the whitelist for save validation and for audio file paths, so an
// id is added here before any content uses it.
// WEATHER_IDS, PANEL_IDS and TABLET_IDS are typed as constant tuples, so a reader gets each id as a literal; the
// other lists stay string lists for now, because code checks plain strings against them with includes or indexOf.
// DEBUG and BUILD are not exports: the build replaces those two names in every file (ARCHITECTURE 0).

/**
 * The logical view (VIEW_WIDTH x VIEW_HEIGHT pixels), the tile size in pixels, the fixed step in seconds and the most
 * steps one animation frame may run before the loop drops time instead of catching up (ARCHITECTURE 2.1).
 */
export const VIEW_WIDTH = 960,
  VIEW_HEIGHT = 540,
  TILE = 40,
  FIXED_STEP = 1 / 60,
  MAX_STEPS_PER_FRAME = 5;
/** The largest room, in tiles. */
export const MAX_ROOM_WIDTH = 44,
  MAX_ROOM_HEIGHT = 30;
/** The four directions as unit tile steps; y grows downward. */
export const DIRS = Object.freeze({
  'n': Object.freeze([0, -1]),
  'e': Object.freeze([1, 0]),
  's': Object.freeze([0, 1]),
  'w': Object.freeze([-1, 0]),
});
/**
 * Each region id with the two-letter code that starts its room ids. The tools read it by name (readConsts in
 * tools/lib/solver/ids.mjs, through a namespace import of this file), so no import statement names it.
 */
export const REGIONS = Object.freeze({
  hearthglade: Object.freeze({ code: 'hg' }),
  thornwood: Object.freeze({ code: 'tw' }),
  glimmerdeep: Object.freeze({ code: 'gd' }),
  cinderforge: Object.freeze({ code: 'cf' }),
  hollow: Object.freeze({ code: 'ho' }),
});
/** The region ids: the village, the three numbered regions in order, then the Hollow (DESIGN). */
export const REGION_IDS = Object.freeze(
  /** @type {const} */ (['hearthglade', 'thornwood', 'glimmerdeep', 'cinderforge', 'hollow']),
);
/** The three hero classes. */
export const CLASS_IDS = Object.freeze(/** @type {const} */ (['emberwright', 'gladewatch', 'stonewarden']));
/** Each class's two-letter short form, used in talent ids. */
export const CLASS_SHORT = Object.freeze({ emberwright: 'ew', gladewatch: 'gw', stonewarden: 'sw' });
/** The five hero attributes. */
export const ATTRIBUTE_IDS = Object.freeze(/** @type {const} */ (['might', 'vigor', 'swift', 'focus', 'luck']));
/** The Boons a hero can pick at creation. */
export const BOON_IDS = Object.freeze(
  /** @type {const} */ (['kindled_heart', 'fleetfoot', 'deadeye', 'scavenger', 'aether_touched', 'second_wind']),
);
/** The three relics. */
export const RELIC_IDS = Object.freeze(/** @type {const} */ (['kindle', 'windstep', 'prism']));
/** The three Kindlings, one won from each of the three numbered regions' bosses (DESIGN). */
export const KINDLING_IDS = Object.freeze(/** @type {const} */ (['root', 'glass', 'cinder']));
/** The resources the hero carries. */
export const RESOURCE_IDS = Object.freeze(/** @type {const} */ (['glim', 'resin', 'glass', 'ore', 'core']));
/** The four gear slots. */
export const GEAR_SLOTS = Object.freeze(/** @type {const} */ (['focus', 'mantle', 'greaves', 'lantern']));
/** The difficulty settings (Story, Adventure, Heroic). */
export const DIFFICULTIES = Object.freeze(/** @type {const} */ (['story', 'adventure', 'heroic']));
/** The enemy kinds. */
export const ENEMY_KINDS = Object.freeze(
  /** @type {const} */ ([
    'thornling',
    'spitter',
    'boar',
    'wisp',
    'bat',
    'shardback',
    'frostcaster',
    'imp',
    'hound',
    'golem',
    'knight',
    'shade',
  ]),
);
/** The boss kinds: one for each numbered region, then the final boss. */
export const BOSS_KINDS = Object.freeze(
  /** @type {const} */ (['briarmother', 'glasswarden', 'bellowsking', 'colossus']),
);
/** The village characters. */
export const NPC_IDS = Object.freeze(/** @type {const} */ (['maren', 'brannoch', 'tindra', 'fenn']));
/** The music tracks; the only names a music file path may be built from (ARCHITECTURE 7.1, S7). */
export const TRACK_IDS = Object.freeze(
  /** @type {const} */ ([
    'title',
    'hearthglade',
    'thornwood',
    'glimmerdeep',
    'cinderforge',
    'hollow',
    'subboss',
    'colossus',
    'ending',
  ]),
);
/** The ambience beds a room may name; 'none' is silence. */
export const AMBIENCE_IDS = Object.freeze(
  /** @type {const} */ (['none', 'village', 'forest', 'cave', 'forge', 'hollow']),
);
/** The weather a room may name; 'none' is clear. */
export const WEATHER_IDS = Object.freeze(/** @type {const} */ (['none', 'motes', 'leaves', 'snow', 'embers', 'gloam']));
/** The painted story panels. */
export const PANEL_IDS = Object.freeze(
  /** @type {const} */ ([
    'everwick_dawn',
    'lampwrights',
    'gloam_rising',
    'oathstone_hollowed',
    'flame_swallowed',
    'three_wardens',
    'dark_lantern',
    'kindling_root',
    'kindling_glass',
    'kindling_cinder',
    'hollow_gate',
    'everwick_freed',
    'hearthmere_dawn',
    'credits_bg',
  ]),
);
/** The cutscenes. */
export const CUTSCENE_IDS = Object.freeze(
  /** @type {const} */ ([
    'cs_intro',
    'cs_arrival',
    'cs_relic_kindle',
    'cs_relic_windstep',
    'cs_relic_prism',
    'cs_briarmother_intro',
    'cs_briarmother_defeat',
    'cs_glasswarden_intro',
    'cs_glasswarden_defeat',
    'cs_bellowsking_intro',
    'cs_bellowsking_defeat',
    'cs_hollow_open',
    'cs_colossus_intro',
    'cs_colossus_phase2',
    'cs_colossus_phase3',
    'cs_ending',
    'cs_credits',
  ]),
);
/** The quests. */
export const QUEST_IDS = Object.freeze(
  /** @type {const} */ ([
    'q_dark_lantern',
    'q_root',
    'q_glass',
    'q_cinder',
    'q_hollow',
    'q_first_temper',
    'q_moths',
    'q_ring',
  ]),
);
/** The bounties, three in each of the three numbered regions. */
export const BOUNTY_IDS = Object.freeze(
  /** @type {const} */ (['b_tw_1', 'b_tw_2', 'b_tw_3', 'b_gd_1', 'b_gd_2', 'b_gd_3', 'b_cf_1', 'b_cf_2', 'b_cf_3']),
);
/** The lore tablets. */
export const TABLET_IDS = Object.freeze(
  /** @type {const} */ ([
    'tab_tw_1',
    'tab_tw_2',
    'tab_tw_3',
    'tab_tw_4',
    'tab_gd_1',
    'tab_gd_2',
    'tab_gd_3',
    'tab_gd_4',
    'tab_cf_1',
    'tab_cf_2',
    'tab_cf_3',
    'tab_cf_4',
    'tab_ho_1',
    'tab_ho_2',
  ]),
);
/** The collectable moths, three in each of the three numbered regions. */
export const MOTH_IDS = Object.freeze(
  /** @type {const} */ ([
    'moth_tw_1',
    'moth_tw_2',
    'moth_tw_3',
    'moth_gd_1',
    'moth_gd_2',
    'moth_gd_3',
    'moth_cf_1',
    'moth_cf_2',
    'moth_cf_3',
  ]),
);
/** The 24 talents: class short form, the level they open at (3, 6, 9, 12), and choice a or b. */
export const TALENT_IDS = Object.freeze(
  /** @type {const} */ ([
    'ew_3a',
    'ew_3b',
    'ew_6a',
    'ew_6b',
    'ew_9a',
    'ew_9b',
    'ew_12a',
    'ew_12b',
    'gw_3a',
    'gw_3b',
    'gw_6a',
    'gw_6b',
    'gw_9a',
    'gw_9b',
    'gw_12a',
    'gw_12b',
    'sw_3a',
    'sw_3b',
    'sw_6a',
    'sw_6b',
    'sw_9a',
    'sw_9b',
    'sw_12a',
    'sw_12b',
  ]),
);
/** The room a new game starts in. */
export const START_ROOM = 'hg_01';
/**
 * The room of the Ember Ring. The tools read it by name (readConsts in tools/lib/solver/ids.mjs, through a
 * namespace import of this file), so no import statement names it.
 */
export const RING_ROOM = 'hg_ring';

/** Fixed pool sizes (ARCHITECTURE 7.3, rule P4): nothing of these kinds is made beyond them. */
export const MAX_PARTICLES = 3000,
  MAX_PROJECTILES = 256,
  MAX_ENEMIES = 128,
  MAX_LIGHTS = 64,
  MAX_FLOAT_TEXT = 96,
  MAX_PICKUPS = 64;

/**
 * Where a value stands in one of the id lists above: the list's indexOf, for a value of any type.
 * @param {readonly string[]} list the id list
 * @param {unknown} value the value to look for
 * @returns {number} its index, or -1 when the list does not hold it
 */
export function indexIn(list, value) {
  /** @type {readonly unknown[]} */
  const items = list;
  return items.indexOf(value);
}
/**
 * Whether a value is one of an id list's ids, such as a string from a save or a room checked against RELIC_IDS.
 * @template {string} T
 * @param {readonly T[]} list the id list
 * @param {unknown} value the value to check
 * @returns {value is T} true when the list holds it
 */
export function isOneOf(list, value) {
  return indexIn(list, value) >= 0;
}
/**
 * Whether a value is a record whose fields can be read by name: an object, not null and not an array. Saves, options
 * and other data from outside are checked with it before a field is read.
 * @param {unknown} value the value
 * @returns {value is Record<string, unknown>} true for such an object
 */
export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
/**
 * Whether a value is any object, not null: arrays, Maps and class instances included. The debug tools walk and copy
 * values with it; data is checked with isRecord.
 * @param {unknown} value the value
 * @returns {value is Record<string, unknown>} true for an object
 */
export function isObjectLike(value) {
  return value !== null && typeof value === 'object';
}

/**
 * The region a room belongs to, read from the code that starts its id ('tw_02' gives 'thornwood').
 * @param {unknown} roomId the room id
 * @returns {string|null} the region id, or null for a test room ('zz_...'), an unknown code or a non-string
 */
export function regionOfRoom(roomId) {
  if (typeof roomId !== 'string') return null;
  const code = roomId.slice(0, 2);
  /** @type {Readonly<Record<string, Readonly<{ code: string }>>>} */
  const regions = REGIONS;
  for (let i = 0; i < REGION_IDS.length; i++) {
    if (regions[REGION_IDS[i]].code === code && roomId[2] === '_') return REGION_IDS[i];
  }
  return null;
}
