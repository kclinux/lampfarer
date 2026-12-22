// Structural reachability on a parsed room, for tools/validate-rooms.mjs. No puzzle simulation: this answers
// "can the hero get from here to there" under a stated set of assumptions.
//
// mode 'static'  : the room as entered, no action taken. Closed gates and doors, unburned
//                  brambles, blocks and every other solid object stop the hero. Ice slides
//                  (DESIGN 6.4). Used for "reset reachable from every spawn" (4.1 rule 2).
// mode 'open'    : every gate, door and bramble may be opened, blocks may be moved out of
//                  the way, and (if blink) Windstep crosses 1 to 3 gap tiles. Used for "every
//                  exit, spawn and pickup can be reached at all". It over-approximates on
//                  purpose: the hero may stop anywhere on ice (a pushed stone can make a stop),
//                  and in a room with stones every gap tile may be filled. The exact answer for
//                  puzzle rooms comes from the solver.

/** @type {Record<string, [number, number]>} a direction letter (n, e, s, w) to its one-tile step */
const DIR_STEP = { 'n': [0, -1], 'e': [1, 0], 's': [0, 1], 'w': [-1, 0] };
/** @type {Record<string, number>} the tile types the hero walks on, each 1 */
const WALK = { floor: 1, floor2: 1, ice: 1, bridge: 1 };
/** @type {Record<string, number>} the gap tile types, each 1 */
const GAP = { pit: 1, water: 1, lava: 1 };
const OPENABLE = new Set(['gate', 'door', 'bramble', 'block']);

/** @typedef {import('../../../src/world/puzzle-core.js').ObjectSpec} ObjectSpec */

/**
 * The walking grid of a room under one set of assumptions (see the modes above).
 * @param {{ objects: ObjectSpec[], solidAt: Map<string, ObjectSpec>,
 *   tileAt: (x: number, y: number) => string }} room the parsed room (readRoom in tools/validate-rooms.mjs)
 * @param {'static' | 'open'} mode which assumptions
 * @param {{ blink?: boolean }} [options] blink: Windstep may cross 1 to 3 gap tiles
 * @returns {{ tile: (x: number, y: number) => string, walk: (x: number, y: number) => boolean,
 *   solid: Map<string, ObjectSpec>, blink: boolean }} the grid
 */
export function makeGrid(room, mode, options = {}) {
  /** @type {Map<string, ObjectSpec>} */
  const solid = new Map();
  for (const [tile, object] of room.solidAt) {
    if (mode === 'open' && OPENABLE.has(object.type)) continue;
    if (mode === 'static' && object.type === 'gate' && object.invert) continue; // inverted gates start open
    solid.set(tile, object);
  }
  const fill = mode === 'open' && room.objects.some((object) => object.type === 'block');
  /** @type {(x: number, y: number) => string} */
  const tile = (x, y) => {
    const tileType = room.tileAt(x, y);
    if (mode === 'open' && tileType === 'ice') return 'floor';
    if (fill && GAP[tileType]) return 'bridge';
    return tileType;
  };
  /** @type {(x: number, y: number) => boolean} */
  const walk = (x, y) => !!WALK[tile(x, y)] && !solid.has(x + ',' + y);
  return { tile, walk, solid, blink: !!options.blink };
}

/**
 * Where a slide on ice stops: at the last ice tile before something the hero cannot walk on, or on the first tile
 * that is not ice.
 * @param {{ tile: (x: number, y: number) => string, walk: (x: number, y: number) => boolean }} grid a grid from
 *   makeGrid
 * @param {number} x the column of the ice tile the slide starts on
 * @param {number} y its row
 * @param {string} direction n, e, s or w
 * @returns {[number, number]} the tile the slide stops on
 */
function slide(grid, x, y, direction) {
  let currentX = x,
    currentY = y;
  for (let i = 0; i < 200; i++) {
    const nextX = currentX + DIR_STEP[direction][0],
      nextY = currentY + DIR_STEP[direction][1];
    if (!grid.walk(nextX, nextY)) return [currentX, currentY];
    if (grid.tile(nextX, nextY) === 'ice') {
      currentX = nextX;
      currentY = nextY;
      continue;
    }
    return [nextX, nextY];
  }
  return [currentX, currentY];
}

/**
 * Every tile the hero can reach from a start, on ice sliding to where the slide stops.
 * @param {{ tile: (x: number, y: number) => string, walk: (x: number, y: number) => boolean, blink: boolean }} grid a
 *   grid from makeGrid
 * @param {number} startX the start tile's column
 * @param {number} startY the start tile's row
 * @returns {Set<string>} the reached tiles as "x,y"
 */
export function flood(grid, startX, startY) {
  const seen = new Set([startX + ',' + startY]);
  const queue = [[startX, startY]];
  while (queue.length) {
    const [x, y] = /** @type {number[]} */ (queue.pop()); // the loop runs while the queue has entries
    for (const direction of 'nesw') {
      const nextX = x + DIR_STEP[direction][0],
        nextY = y + DIR_STEP[direction][1];
      if (grid.walk(nextX, nextY)) {
        const [stopX, stopY] =
          grid.tile(nextX, nextY) === 'ice' ? slide(grid, nextX, nextY, direction) : [nextX, nextY];
        const spot = stopX + ',' + stopY;
        if (!seen.has(spot)) {
          seen.add(spot);
          queue.push([stopX, stopY]);
        }
      }
      if (grid.blink) {
        let blinkX = x,
          blinkY = y,
          gaps = 0;
        for (;;) {
          blinkX += DIR_STEP[direction][0];
          blinkY += DIR_STEP[direction][1];
          if (GAP[grid.tile(blinkX, blinkY)]) {
            gaps++;
            continue;
          }
          break;
        }
        if (gaps >= 1 && gaps <= 3 && grid.walk(blinkX, blinkY)) {
          const spot = blinkX + ',' + blinkY;
          if (!seen.has(spot)) {
            seen.add(spot);
            queue.push([blinkX, blinkY]);
          }
        }
      }
    }
  }
  return seen;
}

/**
 * Whether an object can be used from the reached tiles. A solid object (chest, npc, tablet, sign, waystone,
 * switch...) is usable from a reached tile orthogonally next to it; a floor thing (moth, plate, rune, reset) must
 * be stood on.
 * @param {Set<string>} seen the reached tiles, from flood
 * @param {number} x the object's column
 * @param {number} y the object's row
 * @param {boolean} solid whether the object is solid
 * @returns {boolean} true when it can be used
 */
export function touches(seen, x, y, solid) {
  if (!solid) return seen.has(x + ',' + y);
  for (const direction of 'nesw') {
    if (seen.has(x + DIR_STEP[direction][0] + ',' + (y + DIR_STEP[direction][1]))) return true;
  }
  return false;
}

/**
 * Whether any tile of a zone (an exit, a trigger) is reached.
 * @param {Set<string>} seen the reached tiles, from flood
 * @param {ObjectSpec} object the zone's record: x, y, and w and h when it is larger than one tile
 * @returns {boolean} true when the hero can step into it
 */
export function zoneHit(seen, object) {
  if (object.x === undefined || object.y === undefined) return false; // no tile: nothing of it is reached
  for (let x = object.x; x < object.x + (object.w || 1); x++) {
    for (let y = object.y; y < object.y + (object.h || 1); y++) if (seen.has(x + ',' + y)) return true;
  }
  return false;
}
