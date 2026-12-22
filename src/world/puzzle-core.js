// The pure puzzle model of ARCHITECTURE 3.15.
//
// It implements DESIGN 6.3 to 6.5 as amended in ARCHITECTURE section 9. It imports nothing,
// touches no DOM, reads no clock and no random source, and gives the same result for the
// same input every time. The running game (room.act) and the level solver both call it, so
// the game cannot behave differently from what was proved.
//
// Readings taken where the documents leave a rule open:
//   1. state.player is { x, y, x0, y0 }. x0, y0 is the entry spawn. reset() needs it to put
//      the hero back (ARCHITECTURE section 9, item 6) and 3.15 lists no field for it.
//   2. hashState() does not cover state.time. No rule reads it, and with it no two states of
//      a search would ever be equal. Timer countdowns (`left`) are covered, rounded to 0.25 s.
//      Blocks are hashed as a sorted set: two states that differ only in which stone stands
//      where are the same play state.
//   3. An `enemy` or `waves` object with `group: 'X'` declares the input `enemies:X` of group
//      X. It is the key 'enemies:X' in state.external, false until setExternal() turns it on.
//   4. A switch hit by a beam when the state is created (or reset) does not flip: nothing
//      "starts" hitting it. A timed one is simply held on.
//   5. A lit brazier hit again with Kindle is never "wrong". If it is timed its timer starts
//      over. An ordered brazier may be lit when every brazier of its group with a lower
//      `order` is lit.
//   6. A latched door (`latch`, or a `key` lock) that opens stays open through reset(), as
//      ARCHITECTURE 3.15 says ("forever"): its open0 becomes true. The same holds for a burned permanent
//      bramble (burned0).
//   7. apply() returns null for an action that cannot change anything: a shot that reaches
//      nothing that reacts to it, and a wait while no timer is running. actions() lists the
//      same set.
//   8. apply({type:'reset'}) does not advance time afterwards, so the state it leaves equals
//      the state createState() made. ACTION_TIME.reset is what the reset costs the player.
//   9. blinkDest() answers null without the Windstep relic. The gap starts on the tile next
//      to x,y. A blink (or a step) that lands on ice slides on, as DESIGN 6.4 says.
//  10. A beam segment ends on the last tile the beam enters: the tile of the object that
//      stops, turns or absorbs it, or the last free tile before a wall, a pillar or the
//      room's edge. traceBeam() and traceShot() paths follow the same convention.
//  11. Events of a push: `block_move` has delay 0. Everything the arrival causes has
//      delay = 0.25 s for the first tile plus 40/300 s for each further tile of an ice
//      slide (the slide speed of DESIGN 6.4).
//  12. reset() returns `reset`, one `tile` event per restored tile, and `solved` or
//      `unstable` if they apply. A view re-reads every record on `reset`. Reset works in a
//      solved room as well (DESIGN 6.3): everything goes back, the room
//      stays solved, and actions() lists `reset` in every state.
//  13. traceShot() follows mirrors with Prism, as ARCHITECTURE 3.15 says. It does not model the single
//      wall bounce of DESIGN 6.5: the solver never banks a shot off a wall, so every room
//      must be solvable without one (ARCHITECTURE 3.15). In the running game the bounce belongs to the
//      projectile code; this module only applies what a shot does to the object it reaches.
//  14. state.unstable is true when the last change did not settle within 8 passes. It is
//      true exactly when the events of that call hold `unstable`, and createState() sets it
//      for the entry state, which has no event list. hashState() covers it.
//  15. options.flags of createState() is the room's saved object flags, { '<objectKey>': true }
//      (ARCHITECTURE 5.3). A door with `latch` or a `key` lock whose record key is in it starts open, and
//      a permanent bramble starts burned, whether or not the room is solved.

// ---------------------------------------------------------------- types

/**
 * An object as a room writes it (DESIGN 6.3, ARCHITECTURE 4.1), and as parseRoom hands it on, merged with its layout
 * character's object. One flat shape for every type: a param name means one thing wherever it appears, except `lock`,
 * whose form depends on the type. Only `type` is sure; whoever reads a param checks it.
 * @typedef {object} ObjectSpec
 * @property {string} type the object type
 * @property {number} [x] tile column; a legend object has none until parseRoom places it
 * @property {number} [y] tile row
 * @property {number} [w] width in tiles (exit, trigger)
 * @property {number} [h] height in tiles (exit, trigger)
 * @property {string} [id] its name in the room, unique there; an npc's or a moth's id
 * @property {string} [group] the signal group it feeds or reads
 * @property {string | boolean} [lock] a door's or chest's lock ('enemies', 'group:X', 'key', 'flag:NAME', 'solved');
 *   for waves, false leaves the exits open
 * @property {boolean} [latch] a door stays open once opened
 * @property {boolean} [invert] a gate is open while its signal is OFF
 * @property {string} [mode] a switch's mode: 'toggle' or 'timed'
 * @property {number} [time] seconds a timed switch stays on
 * @property {number} [on] a hazard's seconds active in each period
 * @property {boolean} [lit] a rune or brazier starts lit
 * @property {number} [order] a brazier's place in its group's lighting order
 * @property {number} [timed] seconds a brazier burns
 * @property {boolean} [permanent] a bramble stays burned for good
 * @property {string} [dir] an emitter's or jet's direction: 'n', 'e', 's' or 'w'
 * @property {string} [orient] a mirror's orientation: '/' or '\\'
 * @property {boolean} [fixed] a mirror cannot be turned
 * @property {string} [kind] an enemy's, boss's, hazard's or node's kind
 * @property {boolean} [elite] an enemy is elite
 * @property {number} [period] a hazard's cycle, seconds
 * @property {number} [offset] a hazard's shift in its cycle, seconds
 * @property {import('../game/progress.js').Loot} [loot] a chest's loot
 * @property {string} [dialogue] an npc's dialogue id
 * @property {string} [codex] a tablet's codex entry
 * @property {string} [text] a sign's line
 * @property {string} [textLit] a sign's line once its group is ON
 * @property {string} [opens] a sign opens this screen instead: 'board', 'ring' or 'smith'
 * @property {number} [radius] a torch's light radius, px
 * @property {string} [color] a torch's light color
 * @property {string} [to] an exit's target room
 * @property {string} [spawn] an exit's spawn in the target room
 * @property {string} [requires] an exit's flag
 * @property {string} [requiresText] an exit's line while its flag is not set
 * @property {number[]} [trigger] a waves zone: x, y, w, h in tiles
 * @property {{ kind: string, x: number, y: number, elite?: boolean }[][]} [waves] the waves, in order
 * @property {boolean} [once] a trigger fires once
 * @property {string} [when] a trigger's condition
 * @property {string} [cutscene] a trigger's cutscene
 * @property {string} [flag] a trigger's flag
 * @property {string} [toast] a trigger's line
 */
/** @typedef {{ tile: string, obj?: ObjectSpec }} LegendEntry a layout character's tile, and its object, which has no x, y */
/**
 * A room definition: a room module's default export (ARCHITECTURE 4.1). parseRoom and createState still check every
 * field they read, since tools hand them rooms straight from the files.
 * @typedef {object} RoomDefinition
 * @property {string} id the room id
 * @property {string} name its name, before translation
 * @property {string} region its region
 * @property {number} w width in tiles
 * @property {number} h height in tiles
 * @property {string[]} layout h rows of w tile characters
 * @property {Record<string, LegendEntry>} [legend] extra layout characters
 * @property {ObjectSpec[]} [objects] the objects not in the layout, and params for those that are
 * @property {Record<string, number[]>} spawns spawn tiles by name, each [x, y]; `default` is required
 * @property {{ dark?: number, music?: string, ambience?: string, weather?: string }} [props] darkness, music, bed
 *   and weather
 * @property {{ kind: string, goal: string, solvedFlag: string, relics?: string[], timed?: boolean }} [puzzle] the
 *   puzzle, for a puzzle room; timed when it runs on a timer
 * @property {string[]} [hints] three hints, for a puzzle room
 * @property {string | null} [onEnter] a cutscene played once on the first entry, or null
 * @property {number[]} [map] its cell on the region map, [x, y]
 */
/**
 * What every record has: index, key and tile.
 * @typedef {{ index: number, key: string, x: number, y: number }} RecordBase
 */
/** @typedef {RecordBase & { type: 'block', x0: number, y0: number, gone: boolean }} BlockRecord a block */
/** @typedef {RecordBase & { type: 'plate', group: string, on: boolean }} PlateRecord a plate */
/**
 * @typedef {RecordBase & { type: 'switch', group: string, mode: string, time: number, on: boolean, on0: boolean,
 *   left: number, beamed: boolean }} SwitchRecord a switch
 */
/**
 * @typedef {RecordBase & { type: 'brazier', group: string, order: number, timed: number, lit: boolean, lit0: boolean,
 *   left: number }} BrazierRecord a brazier
 */
/** @typedef {RecordBase & { type: 'bramble', permanent: boolean, burned: boolean, burned0: boolean }} BrambleRecord a bramble */
/** @typedef {RecordBase & { type: 'emitter', dir: string, group: string | null, on: boolean }} EmitterRecord an emitter */
/** @typedef {RecordBase & { type: 'mirror', orientation: string, orientation0: string, fixed: boolean }} MirrorRecord a mirror */
/** @typedef {RecordBase & { type: 'receptor', group: string, on: boolean }} ReceptorRecord a receptor */
/** @typedef {RecordBase & { type: 'rune', group: string, lit: boolean, lit0: boolean }} RuneRecord a rune */
/** @typedef {RecordBase & { type: 'gate', group: string, invert: boolean, open: boolean }} GateRecord a gate */
/**
 * @typedef {RecordBase & { type: 'door', lock: string, group: string | null, latch: boolean, open: boolean,
 *   open0: boolean }} DoorRecord a door
 */
/** @typedef {RecordBase & { type: 'reset' }} ResetRecord a reset rune */
/** @typedef {RecordBase & { type: 'static', src: string, solid: boolean }} StaticRecord a chest, npc, torch, tablet, sign, waystone, pot or node */
/**
 * An object record in state.objects (ARCHITECTURE 3.15): one of the record kinds, told apart by `type`.
 * @typedef {BlockRecord | PlateRecord | SwitchRecord | BrazierRecord | BrambleRecord | EmitterRecord | MirrorRecord |
 *   ReceptorRecord | RuneRecord | GateRecord | DoorRecord | ResetRecord | StaticRecord} PuzzleRecord
 */
/**
 * An event that only marks a moment: the beams changed, the room settled unsolved or solved, or it was reset.
 * @template {'unstable' | 'beams' | 'solved' | 'reset'} K
 * @typedef {{ type: K, delay: number }} MomentEvent
 */
/**
 * An event that turns record `index` on or off.
 * @template {'plate' | 'receptor' | 'switch' | 'emitter'} K
 * @typedef {{ type: K, index: number, on: boolean, delay: number }} OnEvent
 */
/**
 * An event that opens or closes record `index`.
 * @template {'gate' | 'door'} K
 * @typedef {{ type: K, index: number, open: boolean, delay: number }} OpenEvent
 */
/**
 * An event that lights record `index` or puts it out.
 * @template {'rune' | 'brazier'} K
 * @typedef {{ type: K, index: number, lit: boolean, delay: number }} LitEvent
 */
/**
 * An event (ARCHITECTURE 3.15): `type` names it, `delay` is the seconds after the action at which a view shows it,
 * and the other fields depend on `type`. Each kind is its own member, so a check of `type` gives its fields.
 * @typedef {MomentEvent<'unstable'> | MomentEvent<'beams'> | MomentEvent<'solved'> | MomentEvent<'reset'>
 *   | OnEvent<'plate'> | OnEvent<'receptor'> | OnEvent<'switch'> | OnEvent<'emitter'>
 *   | { type: 'signal', group: string, on: boolean, delay: number }
 *   | OpenEvent<'gate'> | OpenEvent<'door'> | LitEvent<'rune'> | LitEvent<'brazier'>
 *   | { type: 'block_move', index: number, fromX: number, fromY: number, x: number, y: number, distance: number,
 *     slide: boolean, delay: number }
 *   | { type: 'block_sink', index: number, x: number, y: number, into: 'lava' | 'water', delay: number }
 *   | { type: 'block_fall', index: number, x: number, y: number, delay: number }
 *   | { type: 'tile', x: number, y: number, tile: number, delay: number }
 *   | { type: 'mirror', index: number, orientation: string, delay: number }
 *   | { type: 'brazier_wrong', group: string, delay: number }
 *   | { type: 'bramble', index: number, delay: number }
 *   | { type: 'timer', index: number, left: number, delay: number }} PuzzleEvent
 */
/**
 * A solver action (ARCHITECTURE 3.15).
 * @typedef {{ type: string, dir?: string, x?: number, y?: number }} PuzzleAction
 */
/**
 * The puzzle state (ARCHITECTURE 3.15). Every field is listed; nothing else exists.
 * @typedef {object} State
 * @property {number} width width in tiles
 * @property {number} height height in tiles
 * @property {Uint8Array} tiles tile ids, index y * width + x; changes when a block sinks or falls
 * @property {Uint8Array} tiles0 the tiles at creation, for reset
 * @property {PuzzleRecord[]} objects the object records, fixed order and length for the life of the state
 * @property {Int16Array} solidAt index into objects of the solid object on each tile, or -1
 * @property {Int16Array} floorAt index of the plate, rune or reset on each tile, or -1
 * @property {string[]} groups group names, sorted
 * @property {Uint8Array} signals per group: 1 = signal ON
 * @property {Record<string, boolean>} external runtime-only inputs, e.g. 'enemies:A'; a null-prototype object
 * @property {{ emitter: number, x0: number, y0: number, x1: number, y1: number }[]} beams straight beam segments in tiles
 * @property {{ x: number, y: number, x0: number, y0: number }} player the hero's tile and the spawn reset returns to
 * @property {{ kindle: boolean, windstep: boolean, prism: boolean }} relics the relics carried
 * @property {string[]} goal group names that must all be ON; [] when the room has no puzzle
 * @property {boolean} solved once true the goal groups read ON forever
 * @property {boolean} unstable the last change did not settle within 8 passes
 * @property {number} time seconds since creation or reset
 */

// ---------------------------------------------------------------- constants

/**
 * Tile ids (ARCHITECTURE 3.15).
 */
export const Tile = Object.freeze({
  VOID: 0,
  WALL: 1,
  FLOOR: 2,
  FLOOR2: 3,
  PIT: 4,
  WATER: 5,
  LAVA: 6,
  ICE: 7,
  BRIDGE: 8,
  PILLAR: 9,
});
/**
 * Layout character of each tile id.
 * @type {Readonly<Record<string, number>>}
 */
export const TILE_CHARS = Object.freeze({
  ' ': 0,
  '#': 1,
  '.': 2,
  ',': 3,
  'o': 4,
  '~': 5,
  'L': 6,
  'i': 7,
  '=': 8,
  'T': 9,
});
/**
 * Name of each tile id, indexed by id.
 */
export const TILE_NAMES = Object.freeze([
  'void',
  'wall',
  'floor',
  'floor2',
  'pit',
  'water',
  'lava',
  'ice',
  'bridge',
  'pillar',
]);
//                                    void   wall   floor floor2 pit    water  lava   ice   bridge pillar
/**
 * Per tile id: the hero may walk on it.
 */
export const TILE_WALK = Object.freeze([false, false, true, true, false, false, false, true, true, false]);
/**
 * Per tile id: a shot passes over it.
 */
export const TILE_SHOT = Object.freeze([false, false, true, true, true, true, true, true, true, false]);
/**
 * Per tile id: a beam passes over it.
 */
export const TILE_BEAM = Object.freeze([false, false, true, true, true, true, true, true, true, false]);
/**
 * Per tile id: a gap a blink may cross (pit, water, lava).
 */
export const TILE_GAP = Object.freeze([false, false, false, false, true, true, true, false, false, false]);

/**
 * A default legend entry: the object on a floor tile, both frozen.
 * @param {ObjectSpec} spec the object, without x, y
 * @returns {Readonly<LegendEntry>} the entry
 */
function legendEntry(spec) {
  return Object.freeze({ tile: 'floor', obj: Object.freeze(spec) });
}
/**
 * The DESIGN 6.1 layout shorthands: B P G S F % M W C p n t R Y x. Each puts an object on a floor tile.
 * @type {Readonly<Record<string, Readonly<LegendEntry>>>}
 */
export const DEFAULT_LEGEND = Object.freeze({
  'B': legendEntry({ type: 'block' }),
  'P': legendEntry({ type: 'plate', group: 'A' }),
  'G': legendEntry({ type: 'gate', group: 'A' }),
  'S': legendEntry({ type: 'switch', group: 'A', mode: 'toggle' }),
  'F': legendEntry({ type: 'brazier', group: 'A' }),
  '%': legendEntry({ type: 'bramble' }),
  'M': legendEntry({ type: 'mirror', orient: '/' }),
  'W': legendEntry({ type: 'mirror', orient: '\\' }),
  'C': legendEntry({ type: 'chest' }),
  'p': legendEntry({ type: 'pot' }),
  'n': legendEntry({ type: 'node' }),
  't': legendEntry({ type: 'torch' }),
  'R': legendEntry({ type: 'reset' }),
  'Y': legendEntry({ type: 'waystone' }),
  'x': legendEntry({ type: 'moth' }),
});

/**
 * How each mirror orientation turns a direction: MIRROR[orientation][from] is the new direction.
 */
export const MIRROR = Object.freeze({
  '/': Object.freeze({ 'e': 'n', 'n': 'e', 'w': 's', 's': 'w' }),
  '\\': Object.freeze({ 'e': 's', 's': 'e', 'w': 'n', 'n': 'w' }),
});
/**
 * Most gap tiles a blink crosses (ARCHITECTURE 3.15).
 */
export const BLINK_MAX_GAP = 3;
/**
 * Most tiles a beam travels.
 */
export const MAX_BEAM = 60;
/**
 * Most tiles of path of a shot in the solver's model.
 */
export const MAX_PUZZLE_SHOT = 7;
/**
 * Seconds each solver action costs; apply() advances time by it.
 */
export const ACTION_TIME = Object.freeze({
  step: 0.25,
  push: 0.55,
  blink: 0.3,
  flip: 0.2,
  shoot: 0.35,
  wait: 0.25,
  reset: 0.5,
});

// ---------------------------------------------------------------- internal tables

const TILE_FLOOR = 2,
  TILE_FLOOR2 = 3,
  TILE_PIT = 4,
  TILE_WATER = 5,
  TILE_LAVA = 6,
  TILE_ICE = 7,
  TILE_BRIDGE = 8;
const WALK = new Uint8Array([0, 0, 1, 1, 0, 0, 0, 1, 1, 0]);
const PASS = new Uint8Array([0, 0, 1, 1, 1, 1, 1, 1, 1, 0]); // shots and beams
const GAP = new Uint8Array([0, 0, 0, 0, 1, 1, 1, 0, 0, 0]);
const DIR_NAMES = ['n', 'e', 's', 'w'];
const STEP_X = [0, 1, 0, -1];
const STEP_Y = [-1, 0, 1, 0];
const MIRROR_SLASH = [1, 0, 3, 2]; // '/':  n to e, e to n, s to w, w to s
const MIRROR_BACK = [3, 2, 1, 0]; // '\\': n to w, e to s, s to e, w to n
const MAX_PASSES = 8;
const MAX_SIDE = 128; // parseRoom refuses a larger room: tile indexes are Int16
const MAX_OBJECTS = 32000;
const EPSILON = 1e-9;
const BLOCK_FIRST = 0.25; // seconds a pushed block takes over its first tile
const BLOCK_SLIDE = 40 / 300; // and over each further tile of an ice slide

const SOLID_TYPES = {
  block: 1,
  gate: 1,
  door: 1,
  switch: 1,
  brazier: 1,
  bramble: 1,
  emitter: 1,
  mirror: 1,
  receptor: 1,
  chest: 1,
  npc: 1,
  torch: 1,
  tablet: 1,
  sign: 1,
  waystone: 1,
  pot: 1,
  node: 1,
};
const STATIC_TYPES = { chest: 1, npc: 1, torch: 1, tablet: 1, sign: 1, waystone: 1, pot: 1, node: 1 };
const FLOOR_TYPES = { plate: 1, rune: 1, reset: 1 };

const has = Object.prototype.hasOwnProperty;
/**
 * Whether an object has a key of its own, not through its prototype.
 * @param {object} owner the object
 * @param {string} key the key
 * @returns {boolean} true when the key is its own
 */
function own(owner, key) {
  return has.call(owner, key);
}
/**
 * Whether a value is a record whose fields can be read by name: an object, not null and not an array. The same check
 * as isRecord in src/core/const.js, written out here because this module imports nothing (ARCHITECTURE 1.4): the
 * level solver proves exactly this file.
 * @param {unknown} value the value
 * @returns {value is Record<string, unknown>} true for such an object
 */
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
/**
 * Whether a value is a whole number within a billion of zero.
 * @param {unknown} value the value
 * @returns {value is number} true for such a number
 */
function isInteger(value) {
  return typeof value === 'number' && value === Math.floor(value) && value > -1e9 && value < 1e9;
}
/**
 * A direction name as an index into STEP_X and STEP_Y.
 * @param {unknown} dir 'n', 'e', 's' or 'w'
 * @returns {number} 0 to 3, or -1 for anything else
 */
function dirIndex(dir) {
  return dir === 'n' ? 0 : dir === 'e' ? 1 : dir === 's' ? 2 : dir === 'w' ? 3 : -1;
}
/**
 * Whether a value is a direction name.
 * @param {unknown} dir the value
 * @returns {dir is string} true for 'n', 'e', 's' or 'w'
 */
function isDir(dir) {
  return dirIndex(dir) >= 0;
}

// Scratch space. Written and read inside one call, never kept between calls.
let currentDelay = 0; // the delay stamped on events being made
let initMode = false; // true while the first settle of a new or reset state runs
let beamsTold = false; // one `beams` event per settle
let mark = new Uint8Array(64); // objects hit by a beam in this pass
let groupTotal = new Int16Array(16); // inputs per group
let groupActive = new Int16Array(16); // active inputs per group
/** @type {number[]} beam segments of this pass: emitter, x0, y0, x1, y1, ... */
const segments = [];
let segmentLen = 0;
let traceHit = -1,
  traceX = 0,
  traceY = 0,
  traceDir = 0; // result of traceShotInto
let pushPlanIndex = -1,
  pushPlanX = 0,
  pushPlanY = 0,
  pushPlanCount = 0,
  pushPlanEnd = 0; // result of pushPlan
let hashOut = '',
  hashBits = 0,
  hashCount = 0; // hashState
let blockCodes = new Int32Array(8);

// cloneState does not copy the two tile-sized arrays that change (tiles, solidAt). It marks
// them here, and whoever changes one first takes its own copy before writing. An array that
// was never through cloneState is never replaced, so the running game keeps the ones it has.
const SHARED = new WeakSet();

/**
 * Sets one tile of solidAt, copying the array first when a clone shares it.
 * @param {State} state the state
 * @param {number} idx the tile index
 * @param {number} value the record index, or -1
 */
function setSolid(state, idx, value) {
  let solidAt = state.solidAt;
  if (SHARED.has(solidAt)) {
    solidAt = solidAt.slice();
    state.solidAt = solidAt;
  }
  solidAt[idx] = value;
}

/**
 * Sets one tile, copying the tile array first when a clone shares it.
 * @param {State} state the state
 * @param {number} idx the tile index
 * @param {number} value the tile id
 */
function setTile(state, idx, value) {
  let tiles = state.tiles;
  if (SHARED.has(tiles)) {
    tiles = tiles.slice();
    state.tiles = tiles;
  }
  tiles[idx] = value;
}

// ---------------------------------------------------------------- parseRoom

/**
 * A tile name as its id.
 * @param {unknown} name the tile name, one of TILE_NAMES
 * @returns {number} the id, or -1 for an unknown name
 */
function tileIdOf(name) {
  for (let i = 0; i < TILE_NAMES.length; i++) if (TILE_NAMES[i] === name) return i;
  return -1;
}

/**
 * Copies an object's own fields onto another, all but `__proto__`.
 * @param {Partial<ObjectSpec>} to the object written to
 * @param {Readonly<ObjectSpec>} from the object read
 * @returns {asserts to is ObjectSpec} nothing; `to` now holds every field of `from`, `type` among them
 */
function copyParams(to, from) {
  /** @type {Record<string, unknown>} */
  const out = to;
  /** @type {Readonly<Record<string, unknown>>} */
  const fields = from;
  for (const key in fields) if (own(fields, key) && key !== '__proto__') out[key] = fields[key];
}

/**
 * Layout and legend to tiles plus one flat object list (layout-derived first, row by row, then definition.objects). The
 * runtime, the validator and the solver all start here.
 * @param {RoomDefinition | undefined} definition the room definition; undefined, which Registry.get gives for an id it
 *   does not have, parses as an empty room with an error
 * @returns {{ width: number, height: number, tiles: Uint8Array, objects: ObjectSpec[], errors: string[] }} errors lists
 *   bad row lengths, unknown characters, objects outside the room and two solids on a tile
 */
export function parseRoom(definition) {
  /** @type {string[]} */
  const errors = [];
  /** @type {ObjectSpec[]} */
  const objects = [];
  /** @type {Partial<RoomDefinition>} the definition, or nothing for a caller that passes no object */
  const room = definition !== null && typeof definition === 'object' ? definition : {};
  if (room !== definition) errors.push('the room definition is not an object');
  const dataWidth = room.w,
    dataHeight = room.h;
  let columns = 0,
    rows = 0;
  if (!isInteger(dataWidth) || dataWidth < 1 || dataWidth > MAX_SIDE) errors.push('bad width ' + String(dataWidth));
  else columns = dataWidth;
  if (!isInteger(dataHeight) || dataHeight < 1 || dataHeight > MAX_SIDE) {
    errors.push('bad height ' + String(dataHeight));
  } else rows = dataHeight;
  if (columns === 0 || rows === 0) {
    columns = 0;
    rows = 0;
  }
  const tiles = new Uint8Array(columns * rows);
  const layout = Array.isArray(room.layout) ? room.layout : [];
  if (layout.length !== rows) errors.push('layout has ' + layout.length + ' rows, h is ' + rows);
  const legend = isRecord(room.legend) ? room.legend : null;

  for (let y = 0; y < rows; y++) {
    const row = typeof layout[y] === 'string' ? layout[y] : '';
    if (row.length !== columns) errors.push('row ' + y + ' has ' + row.length + ' chars, w is ' + columns);
    for (let x = 0; x < columns; x++) {
      const character = x < row.length ? row[x] : ' ';
      if (own(TILE_CHARS, character)) {
        tiles[y * columns + x] = TILE_CHARS[character];
        continue;
      }
      const entry =
        legend !== null && own(legend, character)
          ? legend[character]
          : own(DEFAULT_LEGEND, character)
            ? DEFAULT_LEGEND[character]
            : null;
      if (!isRecord(entry)) {
        errors.push("unknown char '" + character + "' at " + x + ',' + y);
        continue;
      }
      const id = tileIdOf(entry.tile);
      if (id < 0) errors.push("legend '" + character + "' has unknown tile '" + String(entry.tile) + "'");
      else tiles[y * columns + x] = id;
      if (isRecord(entry.obj) && typeof entry.obj.type === 'string') {
        /** @type {Partial<ObjectSpec>} */
        const record = {};
        copyParams(record, entry.obj);
        record.x = x;
        record.y = y;
        objects.push(record);
      } else if (entry.obj !== undefined && entry.obj !== null) errors.push("legend '" + character + "' has a bad obj");
    }
  }

  const layoutCount = objects.length;
  const list = Array.isArray(room.objects) ? room.objects : [];
  for (let k = 0; k < list.length; k++) {
    const src = list[k];
    if (!isRecord(src) || typeof src.type !== 'string') {
      errors.push('objects[' + k + '] is not an object with a type');
      continue;
    }
    let merged = false;
    for (let j = 0; j < layoutCount; j++) {
      const placed = objects[j];
      if (placed.type === src.type && placed.x === src.x && placed.y === src.y) {
        copyParams(placed, src);
        merged = true;
        break;
      }
    }
    if (!merged) {
      /** @type {Partial<ObjectSpec>} */
      const copy = {};
      copyParams(copy, src);
      objects.push(copy);
    }
  }

  const solidSeen = new Int16Array(columns * rows).fill(-1);
  const floorSeen = new Int16Array(columns * rows).fill(-1);
  for (let k = 0; k < objects.length; k++) {
    const record = objects[k];
    if (record.type === 'waves') continue;
    const where = record.type + ' at ' + String(record.x) + ',' + String(record.y);
    if (!isInteger(record.x) || !isInteger(record.y)) {
      errors.push(record.type + ' has no tile position');
      continue;
    }
    const objectWidth = isInteger(record.w) && record.w > 0 ? record.w : 1,
      objectHeight = isInteger(record.h) && record.h > 0 ? record.h : 1;
    if (record.x < 0 || record.y < 0 || record.x + objectWidth > columns || record.y + objectHeight > rows) {
      errors.push(where + ' is outside the room');
      continue;
    }
    const idx = record.y * columns + record.x,
      tile = tiles[idx];
    const plain = tile === TILE_FLOOR || tile === TILE_FLOOR2 || tile === TILE_BRIDGE;
    if (own(SOLID_TYPES, record.type)) {
      if (solidSeen[idx] >= 0) {
        errors.push(
          'two solids on ' + record.x + ',' + record.y + ': ' + objects[solidSeen[idx]].type + ' and ' + record.type,
        );
      } else solidSeen[idx] = k;
      if (!plain && !(record.type === 'block' && tile === TILE_ICE)) {
        errors.push(where + " sits on '" + TILE_NAMES[tile] + "'");
      }
    } else if (own(FLOOR_TYPES, record.type)) {
      if (floorSeen[idx] >= 0) {
        errors.push(
          'two floor objects on ' +
            record.x +
            ',' +
            record.y +
            ': ' +
            objects[floorSeen[idx]].type +
            ' and ' +
            record.type,
        );
      } else floorSeen[idx] = k;
      if (!plain) errors.push(where + " sits on '" + TILE_NAMES[tile] + "'");
    } else if (record.type === 'moth') {
      if (!plain) errors.push(where + " sits on '" + TILE_NAMES[tile] + "'");
    }
  }
  return { width: columns, height: rows, tiles, objects, errors };
}

// ---------------------------------------------------------------- records

// One maker per type, used by createState and cloneState, so every record of a type has
// the same shape.
/**
 * A block record.
 * @param {number} index its index in objects
 * @param {string} key its persistence key
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {number} x0 its entry column
 * @param {number} y0 its entry row
 * @param {boolean} gone true once it has sunk or fallen
 * @returns {BlockRecord} the record
 */
function makeBlock(index, key, x, y, x0, y0, gone) {
  return { type: 'block', index, key, x, y, x0, y0, gone };
}
/**
 * A plate record.
 * @param {number} index its index in objects
 * @param {string} key its persistence key
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {string} group its group
 * @param {boolean} on pressed
 * @returns {PlateRecord} the record
 */
function makePlate(index, key, x, y, group, on) {
  return { type: 'plate', index, key, x, y, group, on };
}
/**
 * A switch record.
 * @param {number} index its index in objects
 * @param {string} key its persistence key
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {string} group its group
 * @param {string} mode 'toggle' or 'timed'
 * @param {number} time seconds a timed switch stays on
 * @param {boolean} on on
 * @param {boolean} on0 on at entry
 * @param {number} left seconds left on its timer
 * @param {boolean} beamed a beam holds it
 * @returns {SwitchRecord} the record
 */
function makeSwitch(index, key, x, y, group, mode, time, on, on0, left, beamed) {
  return { type: 'switch', index, key, x, y, group, mode, time, on, on0, left, beamed };
}
/**
 * A brazier record.
 * @param {number} index its index in objects
 * @param {string} key its persistence key
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {string} group its group
 * @param {number} order its place in a lighting order, or 0
 * @param {number} timed seconds it burns, or 0 for ever
 * @param {boolean} lit lit
 * @param {boolean} lit0 lit at entry
 * @param {number} left seconds left to burn
 * @returns {BrazierRecord} the record
 */
function makeBrazier(index, key, x, y, group, order, timed, lit, lit0, left) {
  return { type: 'brazier', index, key, x, y, group, order, timed, lit, lit0, left };
}
/**
 * A bramble record.
 * @param {number} index its index in objects
 * @param {string} key its persistence key
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {boolean} permanent stays burned for good
 * @param {boolean} burned burned
 * @param {boolean} burned0 burned at entry
 * @returns {BrambleRecord} the record
 */
function makeBramble(index, key, x, y, permanent, burned, burned0) {
  return { type: 'bramble', index, key, x, y, permanent, burned, burned0 };
}
/**
 * A emitter record.
 * @param {number} index its index in objects
 * @param {string} key its persistence key
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {string} dir 'n', 'e', 's' or 'w'
 * @param {string | null} group the group that switches it on, or null for always on
 * @param {boolean} on on
 * @returns {EmitterRecord} the record
 */
function makeEmitter(index, key, x, y, dir, group, on) {
  return { type: 'emitter', index, key, x, y, dir, group, on };
}
/**
 * A mirror record.
 * @param {number} index its index in objects
 * @param {string} key its persistence key
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {string} orientation '/' or '\\'
 * @param {string} orientation0 its orientation at entry
 * @param {boolean} fixed cannot be turned
 * @returns {MirrorRecord} the record
 */
function makeMirror(index, key, x, y, orientation, orientation0, fixed) {
  return { type: 'mirror', index, key, x, y, orientation, orientation0, fixed };
}
/**
 * A receptor record.
 * @param {number} index its index in objects
 * @param {string} key its persistence key
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {string} group its group
 * @param {boolean} on a beam reaches it
 * @returns {ReceptorRecord} the record
 */
function makeReceptor(index, key, x, y, group, on) {
  return { type: 'receptor', index, key, x, y, group, on };
}
/**
 * A rune record.
 * @param {number} index its index in objects
 * @param {string} key its persistence key
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {string} group its group
 * @param {boolean} lit lit
 * @param {boolean} lit0 lit at entry
 * @returns {RuneRecord} the record
 */
function makeRune(index, key, x, y, group, lit, lit0) {
  return { type: 'rune', index, key, x, y, group, lit, lit0 };
}
/**
 * A gate record.
 * @param {number} index its index in objects
 * @param {string} key its persistence key
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {string} group its group
 * @param {boolean} invert open while the signal is OFF
 * @param {boolean} open open
 * @returns {GateRecord} the record
 */
function makeGate(index, key, x, y, group, invert, open) {
  return { type: 'gate', index, key, x, y, group, invert, open };
}
/**
 * A door record.
 * @param {number} index its index in objects
 * @param {string} key its persistence key
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {string} lock its lock: 'enemies', 'group:X', 'key', 'flag:NAME', 'solved' or ''
 * @param {string | null} group the group of a group lock, or null
 * @param {boolean} latch stays open once opened
 * @param {boolean} open open
 * @param {boolean} open0 open at entry
 * @returns {DoorRecord} the record
 */
function makeDoor(index, key, x, y, lock, group, latch, open, open0) {
  return { type: 'door', index, key, x, y, lock, group, latch, open, open0 };
}
/**
 * A reset record.
 * @param {number} index its index in objects
 * @param {string} key its persistence key
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {ResetRecord} the record
 */
function makeReset(index, key, x, y) {
  return { type: 'reset', index, key, x, y };
}
/**
 * A static record.
 * @param {number} index its index in objects
 * @param {string} key its persistence key
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {string} src the object type it stands for
 * @param {boolean} solid blocks its tile
 * @returns {StaticRecord} the record
 */
function makeStatic(index, key, x, y, src, solid) {
  return { type: 'static', index, key, x, y, src, solid };
}

/**
 * A copy of a record, made by its type's maker.
 * @param {PuzzleRecord} record the record
 * @returns {PuzzleRecord} the copy
 */
function cloneRecord(record) {
  switch (record.type) {
    case 'block':
      return makeBlock(record.index, record.key, record.x, record.y, record.x0, record.y0, record.gone);
    case 'plate':
      return makePlate(record.index, record.key, record.x, record.y, record.group, record.on);
    case 'switch':
      return makeSwitch(
        record.index,
        record.key,
        record.x,
        record.y,
        record.group,
        record.mode,
        record.time,
        record.on,
        record.on0,
        record.left,
        record.beamed,
      );
    case 'brazier':
      return makeBrazier(
        record.index,
        record.key,
        record.x,
        record.y,
        record.group,
        record.order,
        record.timed,
        record.lit,
        record.lit0,
        record.left,
      );
    case 'bramble':
      return makeBramble(record.index, record.key, record.x, record.y, record.permanent, record.burned, record.burned0);
    case 'emitter':
      return makeEmitter(record.index, record.key, record.x, record.y, record.dir, record.group, record.on);
    case 'mirror':
      return makeMirror(
        record.index,
        record.key,
        record.x,
        record.y,
        record.orientation,
        record.orientation0,
        record.fixed,
      );
    case 'receptor':
      return makeReceptor(record.index, record.key, record.x, record.y, record.group, record.on);
    case 'rune':
      return makeRune(record.index, record.key, record.x, record.y, record.group, record.lit, record.lit0);
    case 'gate':
      return makeGate(record.index, record.key, record.x, record.y, record.group, record.invert, record.open);
    case 'door':
      return makeDoor(
        record.index,
        record.key,
        record.x,
        record.y,
        record.lock,
        record.group,
        record.latch,
        record.open,
        record.open0,
      );
    case 'reset':
      return makeReset(record.index, record.key, record.x, record.y);
    default:
      return makeStatic(record.index, record.key, record.x, record.y, record.src, record.solid);
  }
}

/**
 * A group name, or 'A' when there is none.
 * @param {unknown} value the group param
 * @returns {string} the name
 */
function groupName(value) {
  return typeof value === 'string' && value.length > 0 ? value : 'A';
}
/**
 * Whether a param is a group name.
 * @param {unknown} value the param
 * @returns {value is string} true for a non-empty string
 */
function isGroup(value) {
  return typeof value === 'string' && value.length > 0;
}

/**
 * Whether a door follows its signal like a gate (section 9, item 12).
 * @param {DoorRecord} record the door
 * @returns {record is DoorRecord & { group: string }} true for a group lock without a latch
 */
function followsSignal(record) {
  return record.group !== null && !record.latch;
}

/**
 * Whether a record blocks its tile now.
 * @param {PuzzleRecord} record the record
 * @returns {boolean} true when solid
 */
function isSolidNow(record) {
  switch (record.type) {
    case 'block':
      return !record.gone;
    case 'gate':
    case 'door':
      return !record.open;
    case 'bramble':
      return !record.burned;
    case 'static':
      return record.solid;
    case 'switch':
    case 'brazier':
    case 'emitter':
    case 'mirror':
    case 'receptor':
      return true;
    default:
      return false;
  }
}

/**
 * A group's index in the state's sorted group list.
 * @param {string[]} groups the group names
 * @param {string | null} name the group
 * @returns {number} the index, or -1
 */
function groupIndexOf(groups, name) {
  for (let i = 0; i < groups.length; i++) if (groups[i] === name) return i;
  return -1;
}

// ---------------------------------------------------------------- createState

/**
 * A new puzzle state for an entry into the room. Returns no events: read state.solved and state.unstable for the
 * entry state. See readings 1, 6 and 15 at the top of the file.
 * @param {RoomDefinition} definition the room definition
 * @param {{ relics?: { kindle?: boolean, windstep?: boolean, prism?: boolean }, spawn?: string, solved?: boolean,
 *   flags?: Record<string, boolean>, external?: Record<string, boolean> }} [options]
 *   spawn: a name in definition.spawns (default 'default'); flags: the room's saved object flags (ARCHITECTURE 5.3)
 * @returns {State} the state
 */
export function createState(definition, options) {
  const parsed = parseRoom(definition);
  /** @type {Partial<RoomDefinition>} the definition, or nothing for a caller that passes no object */
  const room = definition !== null && typeof definition === 'object' ? definition : {};
  const settings = isRecord(options) ? options : {};
  const columns = parsed.width,
    rows = parsed.height,
    size = columns * rows;
  const roomId = typeof room.id === 'string' && room.id.length > 0 ? room.id : 'room';
  const flags = isRecord(settings.flags) ? settings.flags : null;
  /**
   * Whether the room's saved flags hold a record key.
   * @param {string} key the record key
   * @returns {boolean} true when it is saved as true
   */
  const flagSet = (key) => flags !== null && own(flags, key) && flags[key] === true;

  /** @type {PuzzleRecord[]} */
  const objects = [];
  /** @type {Record<string, boolean>} */
  const groupSeen = Object.create(null);
  /** @type {string[]} */
  const externalKeys = [];
  for (let k = 0; k < parsed.objects.length && objects.length < MAX_OBJECTS; k++) {
    const spec = parsed.objects[k],
      type = spec.type;
    if (type === 'enemy' || type === 'waves') {
      if (isGroup(spec.group)) {
        groupSeen[spec.group] = true;
        externalKeys.push('enemies:' + spec.group);
      }
      continue;
    }
    const x = spec.x,
      y = spec.y;
    if (!isInteger(x) || !isInteger(y) || x < 0 || y < 0 || x >= columns || y >= rows) continue;
    const index = objects.length;
    const key =
      typeof spec.id === 'string' && spec.id.length > 0
        ? roomId + '.' + spec.id
        : roomId + '.' + type + '.' + x + '.' + y;
    /** @type {PuzzleRecord | null} */
    let record = null;
    switch (type) {
      case 'block':
        record = makeBlock(index, key, x, y, x, y, false);
        break;
      case 'plate':
        record = makePlate(index, key, x, y, groupName(spec.group), false);
        break;
      case 'switch': {
        const timed = spec.mode === 'timed';
        const time = timed && typeof spec.time === 'number' && spec.time > 0 && spec.time < 1e6 ? spec.time : 0;
        /** @type {unknown} a switch's `on` start state: no param of DESIGN 6.3, where `on` is a hazard's seconds */
        const initialOn = spec.on;
        record = makeSwitch(
          index,
          key,
          x,
          y,
          groupName(spec.group),
          timed ? 'timed' : 'toggle',
          time,
          false,
          initialOn === true,
          0,
          false,
        );
        break;
      }
      case 'brazier': {
        const order = isInteger(spec.order) && spec.order >= 1 ? spec.order : 0;
        const timed = typeof spec.timed === 'number' && spec.timed > 0 && spec.timed < 1e6 ? spec.timed : 0;
        record = makeBrazier(index, key, x, y, groupName(spec.group), order, timed, false, spec.lit === true, 0);
        break;
      }
      case 'bramble': {
        const permanent = spec.permanent === true;
        record = makeBramble(index, key, x, y, permanent, false, permanent && flagSet(key));
        break;
      }
      case 'emitter': {
        const dir = isDir(spec.dir) ? spec.dir : 'n';
        record = makeEmitter(index, key, x, y, dir, isGroup(spec.group) ? spec.group : null, false);
        break;
      }
      case 'mirror': {
        const orientation = spec.orient === '\\' ? '\\' : '/';
        record = makeMirror(index, key, x, y, orientation, orientation, spec.fixed === true);
        break;
      }
      case 'receptor':
        record = makeReceptor(index, key, x, y, groupName(spec.group), false);
        break;
      case 'rune':
        record = makeRune(index, key, x, y, groupName(spec.group), false, spec.lit === true);
        break;
      case 'gate':
        record = makeGate(index, key, x, y, groupName(spec.group), spec.invert === true, false);
        break;
      case 'door': {
        const lock = typeof spec.lock === 'string' ? spec.lock : '';
        const group = lock.length > 6 && lock.slice(0, 6) === 'group:' ? lock.slice(6) : null;
        const latch = spec.latch === true;
        record = makeDoor(index, key, x, y, lock, group, latch, false, (latch || lock === 'key') && flagSet(key));
        break;
      }
      case 'reset':
        record = makeReset(index, key, x, y);
        break;
      default:
        if (own(STATIC_TYPES, type)) record = makeStatic(index, key, x, y, type, true);
    }
    if (record === null) continue;
    if ('group' in record && typeof record.group === 'string') groupSeen[record.group] = true;
    objects.push(record);
  }

  /** @type {string[]} */
  const goal = [];
  if (isRecord(room.puzzle) && typeof room.puzzle.goal === 'string') {
    const parts = room.puzzle.goal.split('&');
    for (let k = 0; k < parts.length; k++) {
      const part = parts[k].trim();
      if (part.length > 6 && part.slice(0, 6) === 'group:' && goal.indexOf(part.slice(6)) < 0) {
        goal.push(part.slice(6));
        groupSeen[part.slice(6)] = true;
      }
    }
  }
  /** @type {string[]} */
  const groups = [];
  for (const group in groupSeen) groups.push(group);
  groups.sort();

  /** @type {Record<string, boolean>} */
  const externalFlags = Object.create(null);
  externalKeys.sort();
  for (let k = 0; k < externalKeys.length; k++) externalFlags[externalKeys[k]] = false;
  if (isRecord(settings.external)) {
    for (const key in settings.external) {
      if (own(settings.external, key)) externalFlags[key] = settings.external[key] === true;
    }
  }

  let playerX = 0,
    playerY = 0;
  if (isRecord(room.spawns)) {
    const name = typeof settings.spawn === 'string' && own(room.spawns, settings.spawn) ? settings.spawn : 'default';
    const spawn = own(room.spawns, name) ? room.spawns[name] : null;
    if (Array.isArray(spawn) && isInteger(spawn[0]) && isInteger(spawn[1])) {
      playerX = spawn[0];
      playerY = spawn[1];
    }
  }
  const relics = isRecord(settings.relics) ? settings.relics : {};

  const floorAt = new Int16Array(size).fill(-1);
  for (let i = 0; i < objects.length; i++) {
    const record = objects[i];
    if (
      (record.type === 'plate' || record.type === 'rune' || record.type === 'reset') &&
      floorAt[record.y * columns + record.x] < 0
    ) {
      floorAt[record.y * columns + record.x] = i;
    }
  }

  /** @type {State} */
  const state = {
    width: columns,
    height: rows,
    tiles: parsed.tiles,
    tiles0: parsed.tiles.slice(),
    objects,
    solidAt: new Int16Array(size).fill(-1),
    floorAt,
    groups,
    signals: new Uint8Array(groups.length),
    external: externalFlags,
    beams: [],
    player: { x: playerX, y: playerY, x0: playerX, y0: playerY },
    relics: { kindle: relics.kindle === true, windstep: relics.windstep === true, prism: relics.prism === true },
    goal,
    solved: settings.solved === true,
    unstable: false,
    time: 0,
  };
  enterRoom(state, []);
  return state;
}

/**
 * Puts every record at its entry value, the hero on the entry spawn, and settles. Shared by createState and reset, so
 * the two cannot differ. Only `solved` and `unstable` reach `events`.
 * @param {State} state the state
 * @param {PuzzleEvent[]} events gets the events
 */
function enterRoom(state, events) {
  const objects = state.objects,
    columns = state.width,
    player = state.player;
  for (let i = 0; i < objects.length; i++) {
    const record = objects[i];
    switch (record.type) {
      case 'block':
        record.x = record.x0;
        record.y = record.y0;
        record.gone = false;
        break;
      case 'plate':
        record.on = false;
        break;
      case 'switch':
        record.on = record.on0;
        record.beamed = false;
        record.left = record.on0 && record.mode === 'timed' ? record.time : 0;
        break;
      case 'brazier':
        record.lit = record.lit0;
        record.left = record.lit0 ? record.timed : 0;
        break;
      case 'bramble':
        record.burned = record.burned0;
        break;
      case 'emitter':
        record.on = record.group === null;
        break;
      case 'mirror':
        record.orientation = record.orientation0;
        break;
      case 'receptor':
        record.on = false;
        break;
      case 'rune':
        record.lit = record.lit0;
        break;
      case 'gate':
        record.open = false;
        break;
      case 'door':
        record.open = followsSignal(record) ? false : record.open0;
        break;
      default:
        break;
    }
  }
  player.x = player.x0;
  player.y = player.y0;
  state.signals.fill(0);
  state.beams = [];
  state.time = 0;
  // A gate never closes on the hero or a block, so one that is stood in starts open and waits.
  for (let i = 0; i < objects.length; i++) {
    const record = objects[i];
    if (record.type !== 'gate' && !(record.type === 'door' && followsSignal(record))) continue;
    if (record.x === player.x && record.y === player.y) {
      record.open = true;
      continue;
    }
    for (let j = 0; j < objects.length; j++) {
      const block = objects[j];
      if (block.type === 'block' && !block.gone && block.x === record.x && block.y === record.y) {
        record.open = true;
        break;
      }
    }
  }
  let solidAt = state.solidAt;
  if (SHARED.has(solidAt)) {
    solidAt = new Int16Array(solidAt.length);
    state.solidAt = solidAt;
  }
  solidAt.fill(-1);
  for (let i = 0; i < objects.length; i++) {
    const record = objects[i];
    if (record.type !== 'block' && isSolidNow(record) && solidAt[record.y * columns + record.x] < 0) {
      solidAt[record.y * columns + record.x] = i;
    }
  }
  for (let i = 0; i < objects.length; i++) {
    const record = objects[i];
    if (record.type === 'block' && !record.gone) solidAt[record.y * columns + record.x] = i;
  }
  /** @type {PuzzleEvent[]} */
  const quiet = [];
  const keepDelay = currentDelay;
  currentDelay = 0;
  initMode = true;
  settle(state, quiet);
  initMode = false;
  currentDelay = keepDelay;
  for (let i = 0; i < quiet.length; i++) {
    if (quiet[i].type === 'solved' || quiet[i].type === 'unstable') events.push(quiet[i]);
  }
}

// ---------------------------------------------------------------- cloneState, hashState

/**
 * A copy that behaves as a deep, independent one: nothing done to either state through this module shows in the
 * other. What never changes after createState (tiles0, floorAt, groups, goal) and what is only ever replaced whole
 * (beams) is not duplicated. tiles and solidAt are copied on the first change (see SHARED). After a state has been
 * cloned, its own tiles and solidAt may therefore be new arrays after its next change: read them through the state.
 * @param {State} state the state to copy
 * @returns {State} the copy
 */
export function cloneState(state) {
  const count = state.objects.length;
  /** @type {PuzzleRecord[]} */
  const objects = new Array(count);
  for (let i = 0; i < count; i++) objects[i] = cloneRecord(state.objects[i]);
  /** @type {Record<string, boolean>} */
  const externalCopy = Object.create(null);
  for (const key in state.external) externalCopy[key] = state.external[key];
  SHARED.add(state.tiles);
  SHARED.add(state.solidAt);
  return {
    width: state.width,
    height: state.height,
    tiles: state.tiles,
    tiles0: state.tiles0,
    objects,
    solidAt: state.solidAt,
    floorAt: state.floorAt,
    groups: state.groups,
    signals: state.signals.slice(),
    external: externalCopy,
    beams: state.beams,
    player: { x: state.player.x, y: state.player.y, x0: state.player.x0, y0: state.player.y0 },
    relics: { kindle: state.relics.kindle, windstep: state.relics.windstep, prism: state.relics.prism },
    goal: state.goal,
    solved: state.solved,
    unstable: state.unstable,
    time: state.time,
  };
}

/**
 * Adds one bit to the hash being built.
 * @param {boolean} bit the bit
 */
function hashBit(bit) {
  hashBits = (hashBits << 1) | (bit ? 1 : 0);
  if (++hashCount === 14) {
    hashOut += String.fromCharCode(hashBits + 32);
    hashBits = 0;
    hashCount = 0;
  }
}

/**
 * Equal for equal play states of one room. See reading 2 at the top of the file. `tiles` and `beams` are covered
 * through the fields that decide them (sunk blocks, emitters).
 * @param {State} state the state
 * @returns {string} the hash; its first two characters are the hero's tile
 */
export function hashState(state) {
  const objects = state.objects,
    count = objects.length,
    columns = state.width;
  let blockCount = 0,
    timers = '';
  hashOut = String.fromCharCode((state.player.x + 32) & 0x7fff, (state.player.y + 32) & 0x7fff);
  hashBits = 0;
  hashCount = 0;
  hashBit(state.solved);
  hashBit(state.unstable);
  hashBit(state.relics.kindle);
  hashBit(state.relics.windstep);
  hashBit(state.relics.prism);
  for (let i = 0; i < count; i++) {
    const record = objects[i];
    switch (record.type) {
      case 'block':
        if (blockCount === blockCodes.length) {
          const grown = new Int32Array(blockCount * 2);
          grown.set(blockCodes);
          blockCodes = grown;
        }
        blockCodes[blockCount++] = ((record.y * columns + record.x) << 1) | (record.gone ? 1 : 0);
        break;
      case 'plate':
        hashBit(record.on);
        break;
      case 'switch':
        hashBit(record.on);
        hashBit(record.beamed);
        if (record.mode === 'timed') timers += Math.round(record.left * 4) + ',';
        break;
      case 'brazier':
        hashBit(record.lit);
        if (record.timed > 0) timers += Math.round(record.left * 4) + ',';
        break;
      case 'bramble':
        hashBit(record.burned);
        hashBit(record.burned0);
        break;
      case 'emitter':
        hashBit(record.on);
        break;
      case 'mirror':
        hashBit(record.orientation === '/');
        break;
      case 'receptor':
        hashBit(record.on);
        break;
      case 'rune':
        hashBit(record.lit);
        break;
      case 'gate':
        hashBit(record.open);
        break;
      case 'door':
        hashBit(record.open);
        hashBit(record.open0);
        break;
      case 'static':
        hashBit(record.solid);
        break;
      default:
        break;
    }
  }
  const signals = state.signals;
  for (let i = 0; i < signals.length; i++) hashBit(signals[i] === 1);
  let out = hashOut + String.fromCharCode(hashBits + 32); // the bit count is fixed for a room, so no length is needed
  for (let i = 1; i < blockCount; i++) {
    // insertion sort: a handful of blocks at most
    const value = blockCodes[i];
    let before = i - 1;
    while (before >= 0 && blockCodes[before] > value) {
      blockCodes[before + 1] = blockCodes[before];
      before--;
    }
    blockCodes[before + 1] = value;
  }
  for (let i = 0; i < blockCount; i++) out += String.fromCharCode(blockCodes[i] + 32);
  if (timers !== '') out += '|' + timers;
  /** @type {string[] | null} */
  let keys = null;
  for (const key in state.external) {
    if (keys === null) keys = [];
    keys.push(key);
  }
  if (keys !== null) {
    keys.sort();
    out += '|';
    for (let i = 0; i < keys.length; i++) out += keys[i] + (state.external[keys[i]] ? '=1;' : '=0;');
  }
  hashOut = '';
  return out;
}

// ---------------------------------------------------------------- settle

/**
 * Runs passes until nothing changes, at most MAX_PASSES.
 * @param {State} state the state
 * @param {PuzzleEvent[]} events gets the events
 */
function settle(state, events) {
  beamsTold = false;
  let changed = true,
    pass = 0;
  while (changed && pass < MAX_PASSES) {
    changed = settlePass(state, events);
    pass++;
  }
  // Still changing on the last pass: the room cannot settle (section 9, rule 15). The state
  // keeps that pass, says so in `unstable`, and the caller gets the event.
  state.unstable = changed;
  if (changed) events.push({ type: 'unstable', delay: currentDelay });
}

/**
 * One pass, in the order 3.15 fixes: plates, beams from emitters that are on, receptors and beamed switches, signals,
 * emitters and gates and doors, solved.
 * @param {State} state the state
 * @param {PuzzleEvent[]} events gets the events
 * @returns {boolean} true if anything changed
 */
function settlePass(state, events) {
  const objects = state.objects,
    count = objects.length,
    columns = state.width,
    rows = state.height;
  const player = state.player,
    groups = state.groups,
    signals = state.signals;
  const playerIndex =
    player.x >= 0 && player.y >= 0 && player.x < columns && player.y < rows ? player.y * columns + player.x : -1;
  const groupCount = groups.length;
  let changed = false;

  if (mark.length < count) mark = new Uint8Array(count * 2);
  if (groupTotal.length < groupCount) {
    groupTotal = new Int16Array(groupCount * 2);
    groupActive = new Int16Array(groupCount * 2);
  }
  for (let i = 0; i < count; i++) mark[i] = 0;
  segmentLen = 0;

  // plates, and the beams of emitters that are on
  const solidAt = state.solidAt; // read only here: the gates below may replace it
  for (let i = 0; i < count; i++) {
    const record = objects[i];
    if (record.type === 'plate') {
      const idx = record.y * columns + record.x,
        solid = solidAt[idx];
      const on = idx === playerIndex || (solid >= 0 && objects[solid].type === 'block');
      if (on !== record.on) {
        record.on = on;
        changed = true;
        events.push({ type: 'plate', index: i, on, delay: currentDelay });
      }
    }
  }
  for (let i = 0; i < count; i++) {
    const record = objects[i];
    if (record.type === 'emitter' && record.on) {
      const hit = beamTrace(state, record, null);
      if (hit >= 0) mark[hit] = 1;
    }
  }
  if (beamsDiffer(state.beams)) {
    const beamCount = segmentLen / 5;
    /** @type {State['beams']} */
    const beams = new Array(beamCount);
    for (let k = 0; k < beamCount; k++) {
      beams[k] = {
        emitter: segments[k * 5],
        x0: segments[k * 5 + 1],
        y0: segments[k * 5 + 2],
        x1: segments[k * 5 + 3],
        y1: segments[k * 5 + 4],
      };
    }
    state.beams = beams;
    changed = true;
    if (!beamsTold) {
      beamsTold = true;
      events.push({ type: 'beams', delay: currentDelay });
    }
  }

  // receptors and beamed switches, and the count of inputs per group
  for (let groupIndex = 0; groupIndex < groupCount; groupIndex++) {
    groupTotal[groupIndex] = 0;
    groupActive[groupIndex] = 0;
  }
  for (let i = 0; i < count; i++) {
    const record = objects[i];
    let active;
    switch (record.type) {
      case 'plate':
        active = record.on;
        break;
      case 'receptor': {
        const on = mark[i] === 1;
        if (on !== record.on) {
          record.on = on;
          changed = true;
          events.push({ type: 'receptor', index: i, on, delay: currentDelay });
        }
        active = on;
        break;
      }
      case 'switch': {
        const beamed = mark[i] === 1;
        if (beamed !== record.beamed) {
          record.beamed = beamed;
          changed = true;
          if (record.mode === 'timed') {
            record.left = record.time;
            if (beamed && !record.on) {
              record.on = true;
              events.push({ type: 'switch', index: i, on: true, delay: currentDelay });
            }
          } else if (beamed && !initMode) {
            record.on = !record.on;
            events.push({ type: 'switch', index: i, on: record.on, delay: currentDelay });
          }
        }
        active = record.on;
        break;
      }
      case 'brazier':
        active = record.lit;
        break;
      case 'rune':
        active = record.lit;
        break;
      default:
        continue;
    }
    const groupIndex = groupIndexOf(groups, record.group);
    if (groupIndex >= 0) {
      groupTotal[groupIndex]++;
      if (active) groupActive[groupIndex]++;
    }
  }
  for (const key in state.external) {
    if (key.length > 8 && key.slice(0, 8) === 'enemies:') {
      const groupIndex = groupIndexOf(groups, key.slice(8));
      if (groupIndex >= 0) {
        groupTotal[groupIndex]++;
        if (state.external[key] === true) groupActive[groupIndex]++;
      }
    }
  }

  // signals
  for (let groupIndex = 0; groupIndex < groupCount; groupIndex++) {
    let active = groupTotal[groupIndex] > 0 && groupTotal[groupIndex] === groupActive[groupIndex] ? 1 : 0;
    if (active === 0 && state.solved && state.goal.indexOf(groups[groupIndex]) >= 0) active = 1;
    if (signals[groupIndex] !== active) {
      signals[groupIndex] = active;
      changed = true;
      events.push({ type: 'signal', group: groups[groupIndex], on: active === 1, delay: currentDelay });
    }
  }

  // emitters, gates, doors
  for (let i = 0; i < count; i++) {
    const record = objects[i];
    if (record.type === 'emitter') {
      const on = record.group === null || signalOn(state, record.group);
      if (on !== record.on) {
        record.on = on;
        changed = true;
        events.push({ type: 'emitter', index: i, on, delay: currentDelay });
      }
    } else if (record.type === 'gate') {
      if (setOpen(state, record, signalOn(state, record.group) !== record.invert, playerIndex)) {
        changed = true;
        events.push({ type: 'gate', index: i, open: record.open, delay: currentDelay });
      }
    } else if (record.type === 'door') {
      if (followsSignal(record)) {
        if (setOpen(state, record, signalOn(state, record.group), playerIndex)) {
          changed = true;
          events.push({ type: 'door', index: i, open: record.open, delay: currentDelay });
        }
      } else if (!record.open && doorUnlocked(state, record)) {
        setOpen(state, record, true, playerIndex);
        if (record.latch || record.lock === 'key') record.open0 = true;
        changed = true;
        events.push({ type: 'door', index: i, open: true, delay: currentDelay });
      }
    }
  }

  // solved
  if (!state.solved && state.goal.length > 0) {
    let all = true;
    for (let k = 0; k < state.goal.length; k++) {
      if (!signalOn(state, state.goal[k])) {
        all = false;
        break;
      }
    }
    if (all) {
      state.solved = true;
      changed = true;
      events.push({ type: 'solved', delay: currentDelay });
    }
  }
  return changed;
}

/**
 * Whether a group's signal is ON.
 * @param {State} state the state
 * @param {string} group the group
 * @returns {boolean} true when ON
 */
function signalOn(state, group) {
  const groupIndex = groupIndexOf(state.groups, group);
  return groupIndex >= 0 && state.signals[groupIndex] === 1;
}

/**
 * Opens or closes a gate or door. A closing one waits while the hero or a block is in it.
 * @param {State} state the state
 * @param {GateRecord | DoorRecord} record the gate or door
 * @param {boolean} want true to open
 * @param {number} playerIndex the hero's tile index, or -1
 * @returns {boolean} true when it changed
 */
function setOpen(state, record, want, playerIndex) {
  if (want === record.open) return false;
  const idx = record.y * state.width + record.x;
  if (want) {
    record.open = true;
    if (state.solidAt[idx] === record.index) setSolid(state, idx, -1);
    return true;
  }
  if (idx === playerIndex || state.solidAt[idx] >= 0) return false;
  record.open = false;
  setSolid(state, idx, record.index);
  return true;
}

/**
 * Whether a door's lock is undone.
 * @param {State} state the state
 * @param {DoorRecord} record the door
 * @returns {boolean} true when it may open
 */
function doorUnlocked(state, record) {
  const lock = record.lock,
    externalInputs = state.external;
  if (record.group !== null) return signalOn(state, record.group);
  if (lock === 'solved') return state.solved;
  if (lock === 'enemies') return externalInputs.enemies === true;
  if (lock === 'key') return externalInputs['key:' + record.key] === true;
  if (lock.length > 5 && lock.slice(0, 5) === 'flag:') return externalInputs[lock] === true;
  return false;
}

/**
 * Follows one emitter's beam. With `path` it lists the tiles entered. Without, it adds the straight segments to
 * `segments`.
 * @param {State} state the state
 * @param {EmitterRecord} emitter the emitter
 * @param {number[] | null} path gets the tiles entered as x, y, ...; null to add segments instead
 * @returns {number} the index of the object the beam ends on, or -1
 */
function beamTrace(state, emitter, path) {
  const columns = state.width,
    rows = state.height,
    tiles = state.tiles,
    solidAt = state.solidAt,
    objects = state.objects;
  let x = emitter.x,
    y = emitter.y,
    dir = dirIndex(emitter.dir),
    startX = x,
    startY = y,
    hit = -1;
  if (dir < 0) return -1;
  for (let k = 0; k < MAX_BEAM; k++) {
    const nextX = x + STEP_X[dir],
      nextY = y + STEP_Y[dir];
    if (nextX < 0 || nextY < 0 || nextX >= columns || nextY >= rows) break;
    const idx = nextY * columns + nextX;
    if (PASS[tiles[idx]] === 0) break;
    x = nextX;
    y = nextY;
    if (path !== null) path.push(x, y);
    const solid = solidAt[idx];
    if (solid >= 0) {
      const record = objects[solid];
      if (record.type !== 'mirror') {
        hit = solid;
        break;
      }
      if (path === null) addSegment(emitter.index, startX, startY, x, y);
      startX = x;
      startY = y;
      dir = record.orientation === '/' ? MIRROR_SLASH[dir] : MIRROR_BACK[dir];
    }
  }
  if (path === null && (x !== startX || y !== startY)) addSegment(emitter.index, startX, startY, x, y);
  return hit;
}

/**
 * Adds one straight beam segment to `segments`.
 * @param {number} emitter the emitter's index
 * @param {number} x0 start column
 * @param {number} y0 start row
 * @param {number} x1 end column
 * @param {number} y1 end row
 */
function addSegment(emitter, x0, y0, x1, y1) {
  segments[segmentLen] = emitter;
  segments[segmentLen + 1] = x0;
  segments[segmentLen + 2] = y0;
  segments[segmentLen + 3] = x1;
  segments[segmentLen + 4] = y1;
  segmentLen += 5;
}

/**
 * Whether the state's beams differ from the segments of this pass.
 * @param {State['beams']} beams the state's beams
 * @returns {boolean} true when they differ
 */
function beamsDiffer(beams) {
  if (beams.length * 5 !== segmentLen) return true;
  for (let k = 0; k < beams.length; k++) {
    const beam = beams[k],
      offset = k * 5;
    if (
      beam.emitter !== segments[offset] ||
      beam.x0 !== segments[offset + 1] ||
      beam.y0 !== segments[offset + 2] ||
      beam.x1 !== segments[offset + 3] ||
      beam.y1 !== segments[offset + 4]
    ) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- mutators

/**
 * Moves the hero. A move onto a rune by `enter` flips it and the runes of its group beside it.
 * @param {State} state the state
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {boolean} enter true for a step or blink, false for being put there
 * @param {PuzzleEvent[]} events gets the events
 */
function setPlayer(state, x, y, enter, events) {
  const player = state.player;
  if (player.x === x && player.y === y) return;
  player.x = x;
  player.y = y;
  if (!enter || x < 0 || y < 0 || x >= state.width || y >= state.height) return;
  const floor = state.floorAt[y * state.width + x];
  if (floor < 0 || state.objects[floor].type !== 'rune') return;
  const rune = state.objects[floor];
  flipRune(rune, events);
  for (let dir = 0; dir < 4; dir++) {
    const nextX = x + STEP_X[dir],
      nextY = y + STEP_Y[dir];
    if (nextX < 0 || nextY < 0 || nextX >= state.width || nextY >= state.height) continue;
    const nextFloor = state.floorAt[nextY * state.width + nextX];
    if (nextFloor >= 0 && state.objects[nextFloor].type === 'rune' && state.objects[nextFloor].group === rune.group) {
      flipRune(state.objects[nextFloor], events);
    }
  }
}

/**
 * Flips a rune.
 * @param {RuneRecord} rune the rune
 * @param {PuzzleEvent[]} events gets the event
 */
function flipRune(rune, events) {
  rune.lit = !rune.lit;
  events.push({ type: 'rune', index: rune.index, lit: rune.lit, delay: currentDelay });
}

/**
 * The player walked or blinked onto tile x,y: plates, runes and waiting gates react.
 * @param {State} state the puzzle state
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {PuzzleEvent[]} the events, possibly none; the state is left settled
 */
export function movePlayer(state, x, y) {
  /** @type {PuzzleEvent[]} */
  const events = [];
  if (!isInteger(x) || !isInteger(y)) return events;
  setPlayer(state, x, y, true, events);
  settle(state, events);
  return events;
}

/**
 * The player was put on tile x,y (spawn, reset): plates react, runes do not toggle.
 * @param {State} state the puzzle state
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {PuzzleEvent[]} the events, possibly none; the state is left settled
 */
export function placePlayer(state, x, y) {
  /** @type {PuzzleEvent[]} */
  const events = [];
  if (!isInteger(x) || !isInteger(y)) return events;
  setPlayer(state, x, y, false, events);
  settle(state, events);
  return events;
}

/**
 * What a pushed block does on a tile.
 * @param {State} state the state
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {((x: number, y: number) => boolean) | null} occupied the runtime's "an enemy is there" test, or null
 * @returns {number} 0 = it may not go there, 1 = it lands, 2 = it sinks (water, lava), 3 = it falls (pit)
 */
function pushTarget(state, x, y, occupied) {
  const columns = state.width;
  if (x < 0 || y < 0 || x >= columns || y >= state.height) return 0;
  const idx = y * columns + x,
    tile = state.tiles[idx];
  let kind;
  if (tile === TILE_FLOOR || tile === TILE_FLOOR2 || tile === TILE_BRIDGE || tile === TILE_ICE) kind = 1;
  else if (tile === TILE_WATER || tile === TILE_LAVA) kind = 2;
  else if (tile === TILE_PIT) kind = 3;
  else return 0;
  if (state.solidAt[idx] >= 0) return 0;
  const floor = state.floorAt[idx];
  if (floor >= 0 && state.objects[floor].type === 'reset') return 0;
  if (state.player.x === x && state.player.y === y) return 0;
  if (occupied !== null && occupied(x, y)) return 0;
  return kind;
}

/**
 * Works out where the block at blockX, blockY ends up when pushed in direction dir, into pushPlanIndex, pushPlanX, pushPlanY, pushPlanCount and pushPlanEnd. Changes
 * nothing in the state.
 * @param {State} state the state
 * @param {unknown} blockX block column
 * @param {unknown} blockY block row
 * @param {number} dir the direction's index, or -1
 * @param {((x: number, y: number) => boolean) | null} occupied the runtime's "an enemy is there" test, or null
 * @returns {boolean} true when the push is legal
 */
function pushPlan(state, blockX, blockY, dir, occupied) {
  if (
    dir < 0 ||
    !isInteger(blockX) ||
    !isInteger(blockY) ||
    blockX < 0 ||
    blockY < 0 ||
    blockX >= state.width ||
    blockY >= state.height
  ) {
    return false;
  }
  const solid = state.solidAt[blockY * state.width + blockX];
  if (solid < 0 || state.objects[solid].type !== 'block') return false;
  let x = blockX,
    y = blockY,
    count = 0,
    end = 0;
  for (;;) {
    const nextX = x + STEP_X[dir],
      nextY = y + STEP_Y[dir];
    const landing = pushTarget(state, nextX, nextY, occupied);
    if (landing === 0) break;
    x = nextX;
    y = nextY;
    count++;
    end = landing;
    if (landing !== 1 || state.tiles[nextY * state.width + nextX] !== TILE_ICE) break;
  }
  if (count === 0) return false;
  pushPlanIndex = solid;
  pushPlanX = x;
  pushPlanY = y;
  pushPlanCount = count;
  pushPlanEnd = end;
  return true;
}

/**
 * Carries out the push pushPlan worked out, and settles.
 * @param {State} state the state
 * @param {PuzzleEvent[]} events gets the events
 */
function doPush(state, events) {
  const columns = state.width,
    block = state.objects[pushPlanIndex];
  if (block.type !== 'block') return; // never: pushPlan sets pushPlanIndex only to a block's index
  const fromX = block.x,
    fromY = block.y,
    to = pushPlanY * columns + pushPlanX;
  setSolid(state, fromY * columns + fromX, -1);
  block.x = pushPlanX;
  block.y = pushPlanY;
  events.push({
    type: 'block_move',
    index: block.index,
    fromX,
    fromY,
    x: pushPlanX,
    y: pushPlanY,
    distance: pushPlanCount,
    slide: pushPlanCount > 1,
    delay: 0,
  });
  currentDelay = BLOCK_FIRST + (pushPlanCount - 1) * BLOCK_SLIDE;
  if (pushPlanEnd === 1) {
    setSolid(state, to, block.index);
  } else {
    block.gone = true;
    if (pushPlanEnd === 2) {
      events.push({
        type: 'block_sink',
        index: block.index,
        x: pushPlanX,
        y: pushPlanY,
        into: state.tiles[to] === TILE_LAVA ? 'lava' : 'water',
        delay: currentDelay,
      });
      setTile(state, to, TILE_BRIDGE);
    } else {
      events.push({ type: 'block_fall', index: block.index, x: pushPlanX, y: pushPlanY, delay: currentDelay });
      setTile(state, to, TILE_FLOOR);
    }
    events.push({ type: 'tile', x: pushPlanX, y: pushPlanY, tile: state.tiles[to], delay: currentDelay });
  }
  settle(state, events);
  currentDelay = 0;
}

/**
 * The occupied test, or null when none was given.
 * @param {((x: number, y: number) => boolean) | undefined} occupied the caller's argument
 * @returns {((x: number, y: number) => boolean) | null} the test, or null
 */
function occupiedFn(occupied) {
  return typeof occupied === 'function' ? occupied : null;
}

/**
 * Pushes the block at blockX, blockY one tile.
 * @param {State} state the puzzle state
 * @param {number} blockX block column
 * @param {number} blockY block row
 * @param {string} dir 'n', 'e', 's' or 'w'
 * @param {(x: number, y: number) => boolean} [occupied] the runtime's "an enemy is there" test
 * @returns {PuzzleEvent[]} the events; none when the push is not legal
 */
export function tryPush(state, blockX, blockY, dir, occupied) {
  /** @type {PuzzleEvent[]} */
  const events = [];
  if (!pushPlan(state, blockX, blockY, dirIndex(dir), occupiedFn(occupied))) return events;
  doPush(state, events);
  return events;
}

/**
 * Whether tryPush would move the block. No side effects.
 * @param {State} state the puzzle state
 * @param {number} blockX block column
 * @param {number} blockY block row
 * @param {string} dir 'n', 'e', 's' or 'w'
 * @param {(x: number, y: number) => boolean} [occupied] the runtime's "an enemy is there" test
 * @returns {boolean} true when the push is legal
 */
export function canPush(state, blockX, blockY, dir, occupied) {
  return pushPlan(state, blockX, blockY, dirIndex(dir), occupiedFn(occupied));
}

/**
 * The mirror on a tile that may be turned.
 * @param {State} state the state
 * @param {unknown} x tile column
 * @param {unknown} y tile row
 * @returns {MirrorRecord | null} the mirror, or null when there is none or it is fixed
 */
function mirrorAt(state, x, y) {
  if (!isInteger(x) || !isInteger(y) || x < 0 || y < 0 || x >= state.width || y >= state.height) return null;
  const solid = state.solidAt[y * state.width + x];
  if (solid < 0) return null;
  const record = state.objects[solid];
  return record.type === 'mirror' && !record.fixed ? record : null;
}

/**
 * Turns the mirror on tile x,y to its other orientation, unless it is fixed.
 * @param {State} state the puzzle state
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {PuzzleEvent[]} the events, possibly none; the state is left settled
 */
export function flipMirror(state, x, y) {
  /** @type {PuzzleEvent[]} */
  const events = [];
  const mirror = mirrorAt(state, x, y);
  if (mirror === null) return events;
  mirror.orientation = mirror.orientation === '/' ? '\\' : '/';
  events.push({ type: 'mirror', index: mirror.index, orientation: mirror.orientation, delay: currentDelay });
  settle(state, events);
  return events;
}

/**
 * Whether every brazier of a group is lit.
 * @param {State} state the state
 * @param {string} group the group
 * @returns {boolean} true when none is out
 */
function groupLit(state, group) {
  const objects = state.objects;
  for (let i = 0; i < objects.length; i++) {
    const record = objects[i];
    if (record.type === 'brazier' && record.group === group && !record.lit) return false;
  }
  return true;
}

/**
 * A hero shot reached object record. Changes the object, does not settle.
 * @param {State} state the state
 * @param {PuzzleRecord} record the object
 * @param {number} dir the shot's direction index, or -1
 * @param {boolean} kindle the shot carries Kindle
 * @param {boolean} prism the shot carries Prism
 * @param {PuzzleEvent[]} events gets the events
 * @returns {string} 'stop', or 'reflect' (then traceDir holds the new direction)
 */
function hitObject(state, record, dir, kindle, prism, events) {
  switch (record.type) {
    case 'switch':
      if (record.mode === 'timed') {
        record.left = record.time;
        if (!record.on) {
          record.on = true;
          events.push({ type: 'switch', index: record.index, on: true, delay: currentDelay });
        }
      } else {
        record.on = !record.on;
        events.push({ type: 'switch', index: record.index, on: record.on, delay: currentDelay });
      }
      return 'stop';
    case 'brazier': {
      if (!kindle) return 'stop';
      if (record.lit) {
        if (record.timed > 0) record.left = record.timed;
        return 'stop';
      }
      const objects = state.objects;
      let wrong = false;
      if (record.order > 0) {
        for (let i = 0; i < objects.length; i++) {
          const other = objects[i];
          if (
            other.type === 'brazier' &&
            other.group === record.group &&
            other.order > 0 &&
            other.order < record.order &&
            !other.lit
          ) {
            wrong = true;
            break;
          }
        }
      }
      if (wrong) {
        events.push({ type: 'brazier_wrong', group: record.group, delay: currentDelay });
        for (let i = 0; i < objects.length; i++) {
          const other = objects[i];
          if (other.type === 'brazier' && other.group === record.group && other.lit) {
            other.lit = false;
            other.left = 0;
            events.push({ type: 'brazier', index: other.index, lit: false, delay: currentDelay });
          }
        }
      } else {
        record.lit = true;
        record.left = record.timed;
        events.push({ type: 'brazier', index: record.index, lit: true, delay: currentDelay });
      }
      return 'stop';
    }
    case 'bramble':
      if (kindle && !record.burned) {
        record.burned = true;
        if (record.permanent) record.burned0 = true;
        const idx = record.y * state.width + record.x;
        if (state.solidAt[idx] === record.index) setSolid(state, idx, -1);
        events.push({ type: 'bramble', index: record.index, delay: currentDelay });
      }
      return 'stop';
    case 'mirror':
      if (prism && dir >= 0) {
        traceDir = record.orientation === '/' ? MIRROR_SLASH[dir] : MIRROR_BACK[dir];
        return 'reflect';
      }
      return 'stop';
    default:
      return 'stop';
  }
}

/**
 * A hero shot reached the solid object on tile x,y.
 * @param {State} state the puzzle state
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {{ dir?: string, kindle?: boolean, prism?: boolean }} shot the shot's direction and the relics it carries
 * @returns {{ result: string, dir: string | null, events: PuzzleEvent[] }} result is 'stop', 'reflect' (dir is the new
 *   direction) or 'pass' (nothing solid there any more)
 */
export function shotHit(state, x, y, shot) {
  /** @type {PuzzleEvent[]} */
  const events = [];
  const spec = isRecord(shot) ? shot : {};
  const dirNumber = dirIndex(spec.dir);
  const dir = dirNumber >= 0 ? DIR_NAMES[dirNumber] : null;
  if (!isInteger(x) || !isInteger(y) || x < 0 || y < 0 || x >= state.width || y >= state.height) {
    return { result: 'pass', dir, events };
  }
  const solid = state.solidAt[y * state.width + x];
  if (solid < 0) return { result: 'pass', dir, events };
  const result = hitObject(state, state.objects[solid], dirNumber, spec.kindle === true, spec.prism === true, events);
  settle(state, events);
  return { result, dir: result === 'reflect' ? DIR_NAMES[traceDir] : dir, events };
}

/**
 * DESIGN 6.3 `reset`. It works in a solved room too: the pieces, the changed tiles and the hero go back, and the room
 * stays solved (enterRoom never touches `solved`, so the goal groups still read ON and what they opened is open). The
 * state it leaves is the state createState makes for an entry into that room, solved or not.
 * @param {State} state the puzzle state
 * @returns {PuzzleEvent[]} `reset`, one `tile` event per restored tile, then `solved` or `unstable` if they apply
 */
export function reset(state) {
  /** @type {PuzzleEvent[]} */
  const events = [{ type: 'reset', delay: 0 }];
  const tiles = state.tiles,
    tiles0 = state.tiles0,
    columns = state.width;
  let restored = false;
  for (let idx = 0; idx < tiles.length; idx++) {
    if (tiles[idx] !== tiles0[idx]) {
      restored = true;
      events.push({
        type: 'tile',
        x: idx % columns,
        y: (idx - (idx % columns)) / columns,
        tile: tiles0[idx],
        delay: 0,
      });
    }
  }
  if (restored) {
    if (SHARED.has(tiles)) state.tiles = tiles0.slice();
    else tiles.set(tiles0);
  }
  enterRoom(state, events);
  return events;
}

/**
 * Counts timed switches and braziers down. Does not settle.
 * @param {State} state the state
 * @param {number} dt seconds
 * @param {PuzzleEvent[]} events gets the events
 * @returns {boolean} true if one of them went off or out
 */
function runTimers(state, dt, events) {
  const objects = state.objects,
    count = objects.length;
  let went = false,
    braziers = false;
  state.time += dt;
  if (dt <= 0) return false;
  if (mark.length < count) mark = new Uint8Array(count * 2);
  for (let i = 0; i < count; i++) {
    const record = objects[i];
    if (record.type === 'switch') {
      if (record.mode !== 'timed' || !record.on || record.beamed) continue;
      countDown(record, dt, events);
      if (record.left <= 0) {
        record.on = false;
        went = true;
        events.push({ type: 'switch', index: i, on: false, delay: currentDelay });
      }
    } else if (record.type === 'brazier' && record.lit && record.timed > 0) {
      // 1 = this brazier counts down. Decided for all of them before any goes out in this tick.
      mark[i] = groupLit(state, record.group) ? 0 : 1;
      braziers = true;
    }
  }
  if (!braziers) return went;
  for (let i = 0; i < count; i++) {
    const record = objects[i];
    if (record.type !== 'brazier' || !record.lit || record.timed <= 0 || mark[i] !== 1) continue;
    countDown(record, dt, events);
    if (record.left <= 0) {
      record.lit = false;
      went = true;
      events.push({ type: 'brazier', index: i, lit: false, delay: currentDelay });
    }
  }
  return went;
}

/**
 * Counts one timer down, with a `timer` event each time its whole seconds fall.
 * @param {SwitchRecord | BrazierRecord} record the timed switch or brazier
 * @param {number} dt seconds
 * @param {PuzzleEvent[]} events gets the events
 */
function countDown(record, dt, events) {
  const before = Math.ceil(record.left - EPSILON);
  record.left -= dt;
  if (record.left <= EPSILON) {
    record.left = 0;
    return;
  }
  const after = Math.ceil(record.left - EPSILON);
  if (after < before) events.push({ type: 'timer', index: record.index, left: after, delay: currentDelay });
}

/**
 * Advances time and settles.
 * @param {State} state the state
 * @param {unknown} dt seconds; anything but a positive number below a billion counts as 0
 * @param {PuzzleEvent[]} events gets the events
 * @returns {PuzzleEvent[]} events
 */
function tickInto(state, dt, events) {
  runTimers(state, typeof dt === 'number' && dt > 0 && dt < 1e9 ? dt : 0, events);
  settle(state, events);
  return events;
}

/**
 * The time an action takes, inside apply(). The action has just settled the state, so a second settle is only needed
 * when a timer went off.
 * @param {State} state the state
 * @param {number} dt seconds
 * @param {PuzzleEvent[]} events gets the events
 * @returns {PuzzleEvent[]} events
 */
function passTime(state, dt, events) {
  if (runTimers(state, dt, events)) {
    const was = state.unstable; // the action's own settle, which has just run
    settle(state, events);
    if (was) state.unstable = true;
  }
  return events;
}

/**
 * Advances time: timed switches and braziers count down.
 * @param {State} state the puzzle state
 * @param {number} dt seconds
 * @returns {PuzzleEvent[]} the events, possibly none; the state is left settled
 */
export function tick(state, dt) {
  return tickInto(state, dt, []);
}

/**
 * Sets a runtime input: 'enemies', 'enemies:<group>', 'flag:<name>' or 'key:<objectKey>'. The solver leaves them false.
 * @param {State} state the puzzle state
 * @param {string} key the input
 * @param {boolean} on its value
 * @returns {PuzzleEvent[]} the events, possibly none; the state is left settled
 */
export function setExternal(state, key, on) {
  /** @type {PuzzleEvent[]} */
  const events = [];
  if (typeof key !== 'string' || key.length === 0 || key.length > 96) return events;
  state.external[key] = on === true;
  settle(state, events);
  return events;
}

/**
 * A static object on tile x,y appeared or went (a pot broke).
 * @param {State} state the puzzle state
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {boolean} solid whether it now blocks the tile
 * @returns {PuzzleEvent[]} the events, possibly none; the state is left settled
 */
export function setStatic(state, x, y, solid) {
  /** @type {PuzzleEvent[]} */
  const events = [];
  if (!isInteger(x) || !isInteger(y) || x < 0 || y < 0 || x >= state.width || y >= state.height) return events;
  const objects = state.objects,
    idx = y * state.width + x;
  for (let i = 0; i < objects.length; i++) {
    const record = objects[i];
    if (record.type !== 'static' || record.x !== x || record.y !== y) continue;
    record.solid = solid === true;
    if (record.solid) {
      if (state.solidAt[idx] < 0) setSolid(state, idx, i);
    } else if (state.solidAt[idx] === i) setSolid(state, idx, -1);
    break;
  }
  settle(state, events);
  return events;
}

/**
 * The running game changes a tile while the room runs (a boss breaks the floor, lava creeps in). It is not a player
 * action: `apply` and `actions` know nothing of it, so the solver never sees it. The entry layout (`tiles0`) is
 * untouched, so `reset` and a fresh entry put the tile back. What stands on the tile stays where it is (the caller's
 * affair). Settles, because a beam may now pass where it stopped.
 * @param {State} state the puzzle state
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {number} tile the new tile id
 * @returns {PuzzleEvent[]} one `tile` event and what settling causes; none when nothing changed or the input is bad
 */
export function setTileAt(state, x, y, tile) {
  /** @type {PuzzleEvent[]} */
  const events = [];
  if (!isInteger(x) || !isInteger(y) || x < 0 || y < 0 || x >= state.width || y >= state.height) return events;
  if (!isInteger(tile) || tile < 0 || tile >= TILE_NAMES.length) return events;
  const idx = y * state.width + x;
  if (state.tiles[idx] === tile) return events;
  setTile(state, idx, tile);
  events.push({ type: 'tile', x, y, tile, delay: 0 });
  settle(state, events);
  return events;
}

/**
 * The running game puts out every lit brazier of one group (a boss's window ends). Not a player action either.
 * Nothing else in the room is touched: blocks, mirrors, switches and the hero stay. Settles, so the group's signal and
 * what follows it turn off by the usual rules (a latched door stays open, a solved room stays solved).
 * @param {State} state the puzzle state
 * @param {string} group the group name
 * @returns {PuzzleEvent[]} one `brazier` event per brazier put out, then what settling causes; none when none was lit
 */
export function douseGroup(state, group) {
  /** @type {PuzzleEvent[]} */
  const events = [];
  if (!isGroup(group)) return events;
  const objects = state.objects;
  for (let i = 0; i < objects.length; i++) {
    const record = objects[i];
    if (record.type === 'brazier' && record.group === group && record.lit) {
      record.lit = false;
      record.left = 0;
      events.push({ type: 'brazier', index: record.index, lit: false, delay: 0 });
    }
  }
  if (events.length > 0) settle(state, events);
  return events;
}

/**
 * Sets the relics the hero carries.
 * @param {State} state the puzzle state
 * @param {{ kindle?: boolean, windstep?: boolean, prism?: boolean }} relics each true when carried
 * @returns {PuzzleEvent[]} the events, possibly none; the state is left settled
 */
export function setRelics(state, relics) {
  /** @type {PuzzleEvent[]} */
  const events = [];
  if (isRecord(relics)) {
    state.relics.kindle = relics.kindle === true;
    state.relics.windstep = relics.windstep === true;
    state.relics.prism = relics.prism === true;
  }
  settle(state, events);
  return events;
}

// ---------------------------------------------------------------- queries

/**
 * Whether a group's signal is ON.
 * @param {State} state the puzzle state
 * @param {string} group the group name
 * @returns {boolean} true when ON
 */
export function signal(state, group) {
  return signalOn(state, group);
}

/**
 * Whether a player on foot may stand on tile x,y.
 * @param {State} state the puzzle state
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {boolean} true when the tile is walkable and nothing solid is on it
 */
export function walkable(state, x, y) {
  if (!isInteger(x) || !isInteger(y) || x < 0 || y < 0 || x >= state.width || y >= state.height) return false;
  const idx = y * state.width + x;
  return WALK[state.tiles[idx]] === 1 && state.solidAt[idx] < 0;
}

/**
 * DESIGN 6.4: where a walker on ice comes to rest. Leaves the resting tile in traceX, traceY.
 * @param {State} state the state
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {number} dir the direction index, or -1
 */
function slideInto(state, x, y, dir) {
  const columns = state.width,
    tiles = state.tiles;
  if (dir >= 0 && x >= 0 && y >= 0 && x < columns && y < state.height) {
    while (tiles[y * columns + x] === TILE_ICE) {
      const nextX = x + STEP_X[dir],
        nextY = y + STEP_Y[dir];
      if (!walkable(state, nextX, nextY)) break;
      x = nextX;
      y = nextY;
    }
  }
  traceX = x;
  traceY = y;
}

/**
 * DESIGN 6.4: where a player who entered ice tile x,y moving dir comes to rest.
 * @param {State} state the puzzle state
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {string} dir 'n', 'e', 's' or 'w'
 * @returns {{ x: number, y: number }} the resting tile
 */
export function slideDest(state, x, y, dir) {
  if (!isInteger(x) || !isInteger(y)) return { x, y };
  slideInto(state, x, y, dirIndex(dir));
  return { x: traceX, y: traceY };
}

/**
 * Windstep on the grid (section 9, item 2). Leaves the landing tile in traceX, traceY.
 * @param {State} state the state
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {number} dir the direction index, or -1
 * @returns {boolean} true when there is a landing tile
 */
function blinkInto(state, x, y, dir) {
  if (dir < 0 || !state.relics.windstep) return false;
  const columns = state.width,
    rows = state.height;
  let count = 0;
  for (;;) {
    x += STEP_X[dir];
    y += STEP_Y[dir];
    if (x < 0 || y < 0 || x >= columns || y >= rows) return false;
    if (GAP[state.tiles[y * columns + x]] === 0) break;
    if (++count > BLINK_MAX_GAP) return false;
  }
  if (count < 1 || !walkable(state, x, y)) return false;
  traceX = x;
  traceY = y;
  return true;
}

/**
 * Windstep on the grid: 1 to BLINK_MAX_GAP gap tiles, then a walkable tile. See reading 9 at the top of the file.
 * @param {State} state the puzzle state
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {string} dir 'n', 'e', 's' or 'w'
 * @returns {{ x: number, y: number } | null} the landing tile, or null when there is none or no Windstep
 */
export function blinkDest(state, x, y, dir) {
  if (!isInteger(x) || !isInteger(y)) return null;
  return blinkInto(state, x, y, dirIndex(dir)) ? { x: traceX, y: traceY } : null;
}

/**
 * A cardinal hero shot from tile x,y. Leaves the object it ends on in traceHit (or -1), its last tile in traceX, traceY
 * and the direction it arrives with in traceDir.
 * @param {State} state the state
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {number} dir the direction index
 * @param {number} max the most tiles it crosses
 * @param {boolean} prism it follows mirrors
 * @param {number[] | null} path gets the tiles entered as x, y, ...; null for none
 */
function traceShotInto(state, x, y, dir, max, prism, path) {
  const columns = state.width,
    rows = state.height,
    tiles = state.tiles,
    solidAt = state.solidAt,
    objects = state.objects;
  traceHit = -1;
  for (let k = 0; k < max; k++) {
    const nextX = x + STEP_X[dir],
      nextY = y + STEP_Y[dir];
    if (nextX < 0 || nextY < 0 || nextX >= columns || nextY >= rows) break;
    const idx = nextY * columns + nextX;
    if (PASS[tiles[idx]] === 0) break;
    x = nextX;
    y = nextY;
    if (path !== null) path.push(x, y);
    const solid = solidAt[idx];
    if (solid >= 0) {
      const record = objects[solid];
      if (!prism || record.type !== 'mirror') {
        traceHit = solid;
        break;
      }
      dir = record.orientation === '/' ? MIRROR_SLASH[dir] : MIRROR_BACK[dir];
    }
  }
  traceX = x;
  traceY = y;
  traceDir = dir;
}

/**
 * A cardinal hero shot from tile x,y. Follows mirrors when state.relics.prism. Never bounces off a wall (reading 13).
 * Changes nothing.
 * @param {State} state the puzzle state
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {string} dir 'n', 'e', 's' or 'w'
 * @param {number} [maxTiles] path length limit (default MAX_PUZZLE_SHOT, at most 1024)
 * @returns {{ path: number[], hit: { x: number, y: number, index: number } | null }} the tiles crossed as [x, y, ...]
 *   and the object hit
 */
export function traceShot(state, x, y, dir, maxTiles) {
  /** @type {number[]} */
  const path = [];
  const dirNumber = dirIndex(dir);
  if (dirNumber < 0 || !isInteger(x) || !isInteger(y)) return { path, hit: null };
  const max = typeof maxTiles === 'number' && maxTiles >= 0 ? Math.min(Math.floor(maxTiles), 1024) : MAX_PUZZLE_SHOT;
  traceShotInto(state, x, y, dirNumber, max, state.relics.prism, path);
  return { path, hit: traceHit >= 0 ? { x: traceX, y: traceY, index: traceHit } : null };
}

/**
 * The path of one emitter's beam. Changes nothing.
 * @param {State} state the puzzle state
 * @param {number} emitterIndex index of the emitter in state.objects
 * @returns {{ path: number[], hit: { x: number, y: number, index: number } | null }} the tiles crossed as [x, y, ...]
 *   and the object that stops it
 */
export function traceBeam(state, emitterIndex) {
  /** @type {number[]} */
  const path = [];
  const emitter =
    isInteger(emitterIndex) && emitterIndex >= 0 && emitterIndex < state.objects.length
      ? state.objects[emitterIndex]
      : null;
  if (emitter === null || emitter.type !== 'emitter') return { path, hit: null };
  const hit = beamTrace(state, emitter, path);
  return { path, hit: hit >= 0 ? { x: state.objects[hit].x, y: state.objects[hit].y, index: hit } : null };
}

// ---------------------------------------------------------------- the solver's interface

const ACTION_STEP = Object.freeze([0, 1, 2, 3].map((dir) => Object.freeze({ type: 'step', dir: DIR_NAMES[dir] })));
const ACTION_BLINK = Object.freeze([0, 1, 2, 3].map((dir) => Object.freeze({ type: 'blink', dir: DIR_NAMES[dir] })));
const ACTION_SHOOT = Object.freeze([0, 1, 2, 3].map((dir) => Object.freeze({ type: 'shoot', dir: DIR_NAMES[dir] })));
const ACTION_WAIT = Object.freeze({ type: 'wait' });
const ACTION_RESET = Object.freeze({ type: 'reset' });

/**
 * What a step from the hero's tile does.
 * @param {State} state the state
 * @param {number} dir the direction index
 * @returns {number} 0 = not legal, 1 = walk (and slide), 2 = push the block there
 */
function stepKind(state, dir) {
  const player = state.player,
    x = player.x + STEP_X[dir],
    y = player.y + STEP_Y[dir];
  if (x < 0 || y < 0 || x >= state.width || y >= state.height) return 0;
  const idx = y * state.width + x,
    solid = state.solidAt[idx];
  if (solid >= 0) return state.objects[solid].type === 'block' && pushPlan(state, x, y, dir, null) ? 2 : 0;
  return WALK[state.tiles[idx]] === 1 ? 1 : 0;
}

/**
 * Traces the hero's shot and says whether what it reaches reacts to it. Leaves the trace in tr*.
 * @param {State} state the state
 * @param {number} dir the direction index
 * @returns {boolean} true when it reaches something that reacts
 */
function shotReacts(state, dir) {
  const player = state.player,
    relics = state.relics;
  traceShotInto(state, player.x, player.y, dir, MAX_PUZZLE_SHOT, relics.prism, null);
  if (traceHit < 0) return false;
  const record = state.objects[traceHit];
  if (record.type === 'switch') return true;
  if (record.type === 'brazier') return relics.kindle && (!record.lit || record.timed > 0);
  if (record.type === 'bramble') return relics.kindle;
  return false;
}

/**
 * Whether a timer is counting down, so waiting changes something.
 * @param {State} state the state
 * @returns {boolean} true when one is
 */
function timerRunning(state) {
  const objects = state.objects;
  for (let i = 0; i < objects.length; i++) {
    const record = objects[i];
    if (record.type === 'switch') {
      if (record.mode === 'timed' && record.on && !record.beamed) return true;
    } else if (record.type === 'brazier' && record.lit && record.timed > 0 && !groupLit(state, record.group)) {
      return true;
    }
  }
  return false;
}

/**
 * Whether the hero stands inside the room.
 * @param {State} state the state
 * @returns {boolean} true when on a tile of the room
 */
function playerOnGrid(state) {
  const player = state.player;
  return player.x >= 0 && player.y >= 0 && player.x < state.width && player.y < state.height;
}

/**
 * Applies one solver action and advances time by ACTION_TIME[action.type]. One action is one node expansion.
 * @param {State} state the puzzle state
 * @param {PuzzleAction} action step, blink, flip, shoot, wait or reset (ARCHITECTURE 3.15)
 * @returns {PuzzleEvent[] | null} the events, or null when the action is not legal or changes nothing (reading 7)
 */
export function apply(state, action) {
  if (!isRecord(action) || !playerOnGrid(state)) return null;
  const player = state.player;
  /** @type {PuzzleEvent[]} */
  const events = [];
  switch (action.type) {
    case 'step': {
      const dir = dirIndex(action.dir);
      if (dir < 0) return null;
      const kind = stepKind(state, dir);
      if (kind === 0) return null;
      if (kind === 2) {
        doPush(state, events);
        return passTime(state, ACTION_TIME.push, events);
      }
      slideInto(state, player.x + STEP_X[dir], player.y + STEP_Y[dir], dir);
      setPlayer(state, traceX, traceY, true, events);
      settle(state, events);
      return passTime(state, ACTION_TIME.step, events);
    }
    case 'blink': {
      const dir = dirIndex(action.dir);
      if (!blinkInto(state, player.x, player.y, dir)) return null;
      slideInto(state, traceX, traceY, dir);
      setPlayer(state, traceX, traceY, true, events);
      settle(state, events);
      return passTime(state, ACTION_TIME.blink, events);
    }
    case 'flip': {
      const x = action.x,
        y = action.y;
      if (!isInteger(x) || !isInteger(y) || Math.abs(x - player.x) + Math.abs(y - player.y) !== 1) return null;
      const mirror = mirrorAt(state, x, y);
      if (mirror === null) return null;
      mirror.orientation = mirror.orientation === '/' ? '\\' : '/';
      events.push({ type: 'mirror', index: mirror.index, orientation: mirror.orientation, delay: 0 });
      settle(state, events);
      return passTime(state, ACTION_TIME.flip, events);
    }
    case 'shoot': {
      const dir = dirIndex(action.dir);
      if (dir < 0 || !shotReacts(state, dir)) return null;
      hitObject(state, state.objects[traceHit], traceDir, state.relics.kindle, false, events);
      settle(state, events);
      return passTime(state, ACTION_TIME.shoot, events);
    }
    case 'wait':
      if (!timerRunning(state)) return null;
      return tickInto(state, ACTION_TIME.wait, events);
    case 'reset':
      return reset(state);
    default:
      return null;
  }
}

/**
 * Every legal action from state.player, in a fixed order: steps n e s w, blinks n e s w, flips of the mirrors to the
 * n e s w, shots n e s w, wait, reset. The step, blink, shoot, wait and reset objects are shared and frozen.
 * @param {State} state the puzzle state
 * @returns {PuzzleAction[]} the actions
 */
export function actions(state) {
  /** @type {PuzzleAction[]} */
  const out = [];
  if (!playerOnGrid(state)) return out;
  const player = state.player;
  for (let dir = 0; dir < 4; dir++) if (stepKind(state, dir) !== 0) out.push(ACTION_STEP[dir]);
  if (state.relics.windstep) {
    for (let dir = 0; dir < 4; dir++) if (blinkInto(state, player.x, player.y, dir)) out.push(ACTION_BLINK[dir]);
  }
  for (let dir = 0; dir < 4; dir++) {
    if (mirrorAt(state, player.x + STEP_X[dir], player.y + STEP_Y[dir]) !== null) {
      out.push({ type: 'flip', x: player.x + STEP_X[dir], y: player.y + STEP_Y[dir] });
    }
  }
  for (let dir = 0; dir < 4; dir++) if (shotReacts(state, dir)) out.push(ACTION_SHOOT[dir]);
  if (timerRunning(state)) out.push(ACTION_WAIT);
  out.push(ACTION_RESET);
  return out;
}
