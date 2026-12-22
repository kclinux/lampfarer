// Pathfinding. ARCHITECTURE 3.11. Line of sight, the shared flood field to the hero, paths. DOM-free.
import { TILE, MAX_ROOM_WIDTH, MAX_ROOM_HEIGHT } from '../core/const.js';
import { Collide } from './collide.js';
import { TAU } from '../core/mathx.js';

/** @typedef {import('./room.js').Room} Room */

const SIZE = MAX_ROOM_WIDTH * MAX_ROOM_HEIGHT;
const fields = { walk: new Int16Array(SIZE), fly: new Int16Array(SIZE) };
const stamp = { walk: '', fly: '' };
const queue = new Int16Array(SIZE);
const previous = new Int16Array(SIZE);
const seen = new Int16Array(SIZE);
/** @type {{ x: number, y: number } | null} */
let hero = null;
const STEP_X = [0, 1, 0, -1],
  STEP_Y = [-1, 0, 1, 0];

/**
 * Flood fill of a room from one tile.
 * @param {Room} room the room
 * @param {Int16Array} field receives the steps to each tile, index tileY * room.w + tileX; -1 = unreachable
 * @param {number} startX start column
 * @param {number} startY start row
 * @param {string} mode the Collide mode it moves by
 * @param {number} max the most tiles to expand
 * @returns {number} the number of tiles reached
 */
function flood(room, field, startX, startY, mode, max) {
  const columns = room.width,
    rows = room.height;
  field.fill(-1, 0, columns * rows);
  if (startX < 0 || startY < 0 || startX >= columns || startY >= rows) return 0;
  let head = 0,
    tail = 0;
  field[startY * columns + startX] = 0;
  queue[tail++] = startY * columns + startX;
  while (head < tail && head < max) {
    const idx = queue[head++],
      x = idx % columns,
      y = (idx - x) / columns,
      distance = field[idx] + 1;
    for (let k = 0; k < 4; k++) {
      const nextX = x + STEP_X[k],
        nextY = y + STEP_Y[k];
      if (nextX < 0 || nextY < 0 || nextX >= columns || nextY >= rows) continue;
      const nextIndex = nextY * columns + nextX;
      if (field[nextIndex] >= 0 || Collide.blocked(nextX, nextY, mode)) continue;
      field[nextIndex] = distance;
      queue[tail++] = nextIndex;
    }
  }
  return tail;
}

/**
 * Line of sight, the shared flood field to the hero, and paths (ARCHITECTURE 3.11).
 */
export const Pathfinding = {
  /**
   * Sets the entity the hero field floods from.
   * @param {{ x: number, y: number } | null} entity the hero
   */
  setHero(entity) {
    hero = entity;
  },
  /**
   * Drops the cached hero fields; the next heroField call floods again.
   */
  invalidate() {
    stamp.walk = '';
    stamp.fly = '';
  },
  /**
   * A clear line for that way of moving.
   * @param {number} x1 start x
   * @param {number} y1 start y
   * @param {number} x2 end x
   * @param {number} y2 end y
   * @param {string} [mode] Collide mode (default 'shot')
   * @returns {boolean} true when nothing blocks the line
   */
  lineOfSight(x1, y1, x2, y2, mode) {
    return !Collide.raycast(x1, y1, x2, y2, mode || 'shot', null);
  },
  /**
   * Steps to the hero's tile per tile, -1 = unreachable. Cached per hero tile and room change.
   * @param {string} [mode] 'fly', or anything else for 'walk'
   * @returns {Int16Array} the field, index tileY * room.w + tileX; shared, so read it before the next call
   */
  heroField(mode) {
    const walkMode = mode === 'fly' ? 'fly' : 'walk',
      field = fields[walkMode],
      room = Collide.room;
    if (!room || !hero) return field;
    const tileX = Math.floor(hero.x / TILE),
      tileY = Math.floor(hero.y / TILE);
    const key = room.id + ':' + room.version + ':' + tileX + ':' + tileY;
    if (stamp[walkMode] !== key) {
      stamp[walkMode] = key;
      flood(room, field, tileX, tileY, walkMode, SIZE);
    }
    return field;
  },
  /**
   * The unit direction from (x, y) that reduces the field's distance.
   * @param {Int16Array} field a field from heroField
   * @param {number} x world x
   * @param {number} y world y
   * @param {{ x: number, y: number }} out receives the direction
   * @returns {boolean} false at the goal or off the field
   */
  fieldDir(field, x, y, out) {
    const room = Collide.room;
    if (!room) return false;
    const columns = room.width,
      rows = room.height,
      tileX = Math.floor(x / TILE),
      tileY = Math.floor(y / TILE);
    if (tileX < 0 || tileY < 0 || tileX >= columns || tileY >= rows) return false;
    const here = field[tileY * columns + tileX];
    if (here <= 0) return false;
    let best = here,
      bestX = 0,
      bestY = 0;
    for (let k = 0; k < 4; k++) {
      const nextX = tileX + STEP_X[k],
        nextY = tileY + STEP_Y[k];
      if (nextX < 0 || nextY < 0 || nextX >= columns || nextY >= rows) continue;
      const distance = field[nextY * columns + nextX];
      if (distance >= 0 && distance < best) {
        best = distance;
        bestX = nextX;
        bestY = nextY;
      }
    }
    if (best === here) return false;
    const dx = (bestX + 0.5) * TILE - x,
      dy = (bestY + 0.5) * TILE - y,
      len = Math.sqrt(dx * dx + dy * dy) || 1;
    out.x = dx / len;
    out.y = dy / len;
    return true;
  },
  /**
   * Shortest path on the grid. Fills out with tileX, tileY pairs after the start tile, the goal last. At most 600 tiles are
   * expanded.
   * @param {number} x1 start x
   * @param {number} y1 start y
   * @param {number} x2 goal x
   * @param {number} y2 goal y
   * @param {string} mode Collide mode
   * @param {Int16Array} out receives the tile pairs
   * @returns {number} number of tiles, 0 = no path
   */
  path(x1, y1, x2, y2, mode, out) {
    const room = Collide.room;
    if (!room) return 0;
    const columns = room.width,
      rows = room.height,
      walkMode = mode || 'walk';
    const startX = Math.floor(x1 / TILE),
      startY = Math.floor(y1 / TILE),
      goalX = Math.floor(x2 / TILE),
      goalY = Math.floor(y2 / TILE);
    if (
      startX < 0 ||
      startY < 0 ||
      startX >= columns ||
      startY >= rows ||
      goalX < 0 ||
      goalY < 0 ||
      goalX >= columns ||
      goalY >= rows
    ) {
      return 0;
    }
    if (startX === goalX && startY === goalY) return 0;
    seen.fill(-1, 0, columns * rows);
    let head = 0,
      tail = 0,
      found = false;
    const goal = goalY * columns + goalX;
    seen[startY * columns + startX] = 0;
    queue[tail++] = startY * columns + startX;
    while (head < tail && head < 600) {
      const idx = queue[head++];
      if (idx === goal) {
        found = true;
        break;
      }
      const x = idx % columns,
        y = (idx - x) / columns;
      for (let k = 0; k < 4; k++) {
        const nextX = x + STEP_X[k],
          nextY = y + STEP_Y[k];
        if (nextX < 0 || nextY < 0 || nextX >= columns || nextY >= rows) continue;
        const nextIndex = nextY * columns + nextX;
        if (seen[nextIndex] >= 0 || Collide.blocked(nextX, nextY, walkMode)) continue;
        seen[nextIndex] = seen[idx] + 1;
        previous[nextIndex] = idx;
        queue[tail++] = nextIndex;
      }
    }
    if (!found) return 0;
    const steps = seen[goal];
    if (steps * 2 > out.length) return 0;
    let idx = goal;
    for (let i = steps - 1; i >= 0; i--) {
      out[i * 2] = idx % columns;
      out[i * 2 + 1] = (idx - (idx % columns)) / columns;
      idx = previous[idx];
    }
    return steps;
  },
  /**
   * A free walkable point between minDistance and maxDistance px of nearX,nearY, at a tile center. Up to 24 tries.
   * @param {{ next: () => number }} rng a generator
   * @param {number} nearX x of the near point
   * @param {number} nearY y of the near point
   * @param {number} minDistance least distance, px
   * @param {number} maxDistance most distance, px
   * @param {{ x: number, y: number }} out receives the point
   * @returns {boolean} true when a point was found
   */
  randomFloor(rng, nearX, nearY, minDistance, maxDistance, out) {
    for (let i = 0; i < 24; i++) {
      const angle = rng.next() * TAU,
        distance = minDistance + rng.next() * (maxDistance - minDistance);
      const tileX = Math.floor((nearX + Math.cos(angle) * distance) / TILE),
        tileY = Math.floor((nearY + Math.sin(angle) * distance) / TILE);
      if (Collide.blocked(tileX, tileY, 'walk')) continue;
      out.x = (tileX + 0.5) * TILE;
      out.y = (tileY + 0.5) * TILE;
      return true;
    }
    return false;
  },
  /**
   * randomFloor with a clear line from the near point (ARCHITECTURE 3.11, "Placed in sight": nothing is placed where the
   * hero has no clear line to it). Pass the hero's position as the near point. The line is the shot raycast: no solid
   * tile and no closed barrier (a bramble, a gate, a block) between.
   * @param {{ next: () => number }} rng a generator
   * @param {number} nearX x of the near point
   * @param {number} nearY y of the near point
   * @param {number} minDistance least distance, px
   * @param {number} maxDistance most distance, px
   * @param {{ x: number, y: number }} out receives the point
   * @param {number} [tries] picks to try (default 8)
   * @returns {boolean} true when a point was found; when false, `out` holds no usable point
   */
  seenFloor(rng, nearX, nearY, minDistance, maxDistance, out, tries) {
    const count = tries !== undefined && tries > 0 ? tries : 8;
    for (let i = 0; i < count; i++) {
      if (!Pathfinding.randomFloor(rng, nearX, nearY, minDistance, maxDistance, out)) return false;
      if (Pathfinding.lineOfSight(nearX, nearY, out.x, out.y, 'shot')) return true;
    }
    return false;
  },
  /**
   * Whether the hero can reach the tile on foot.
   * @param {number} tileX tile column
   * @param {number} tileY tile row
   * @returns {boolean} true when reachable
   * @testSeam
   */
  reachable(tileX, tileY) {
    const room = Collide.room;
    if (!room || tileX < 0 || tileY < 0 || tileX >= room.width || tileY >= room.height) return false;
    return Pathfinding.heroField('walk')[tileY * room.width + tileX] >= 0;
  },
};
