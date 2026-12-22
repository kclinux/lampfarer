// Collide. ARCHITECTURE 3.11. Circles against the tile grid. All solid objects fill whole tiles.
// The grid comes from the live room: its tiles, the puzzle-core solid table and the room's own
// extra solids (a block still sliding, sealed exits). DOM-free.
import { TILE } from '../core/const.js';
import { BLOCKS } from './tiles.js';

/** @typedef {import('./room.js').Room} Room */

/** @type {Room | null} */
let room = null;
let columns = 0,
  rows = 0;

/**
 * Whether a tile of the room blocks: off the room always, else by its tile type, a solid object or a runtime block.
 * @param {Room} testRoom the room (the one set, whose size is columns by rows)
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @param {Uint8Array} table the mode's table: 1 for each tile type that blocks it
 * @param {boolean} ghost true: only the room's edge blocks
 * @returns {boolean} true when blocked
 */
function blockedAt(testRoom, tileX, tileY, table, ghost) {
  if (tileX < 0 || tileY < 0 || tileX >= columns || tileY >= rows) return true;
  if (ghost) return false;
  const idx = tileY * columns + tileX;
  return table[testRoom.puzzle.tiles[idx]] === 1 || testRoom.puzzle.solidAt[idx] >= 0 || testRoom.extra[idx] > 0;
}
/**
 * Whether a circle stands clear of every blocking tile of the room.
 * @param {number} x center x, px
 * @param {number} y center y, px
 * @param {number} radius px
 * @param {string} mode the move mode, a key of BLOCKS
 * @returns {boolean} true when free; true when no room is set
 */
function free(x, y, radius, mode) {
  if (!room) return true;
  const table = BLOCKS[mode] || BLOCKS.walk,
    ghost = mode === 'ghost';
  const x0 = Math.floor((x - radius) / TILE),
    x1 = Math.floor((x + radius) / TILE),
    y0 = Math.floor((y - radius) / TILE),
    y1 = Math.floor((y + radius) / TILE);
  for (let tileY = y0; tileY <= y1; tileY++) {
    for (let tileX = x0; tileX <= x1; tileX++) {
      if (!blockedAt(room, tileX, tileY, table, ghost)) continue;
      // nearest point of the tile to the circle center
      const nearestX = x < tileX * TILE ? tileX * TILE : x > (tileX + 1) * TILE ? (tileX + 1) * TILE : x;
      const nearestY = y < tileY * TILE ? tileY * TILE : y > (tileY + 1) * TILE ? (tileY + 1) * TILE : y;
      const dx = x - nearestX,
        dy = y - nearestY;
      if (dx * dx + dy * dy < radius * radius - 1e-6) return false;
    }
  }
  return true;
}
/**
 * The largest part of a step along one axis that stays free, by halving.
 * @param {{ x: number, y: number, r: number }} entity the mover: center and radius
 * @param {boolean} horizontal false for x, true for y
 * @param {number} delta the step, px
 * @param {string} mode the move mode
 * @returns {number} 0 to 1
 */
function reach(entity, horizontal, delta, mode) {
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 5; i++) {
    const middle = (lo + hi) / 2;
    if (
      free(entity.x + (horizontal ? 0 : delta * middle), entity.y + (horizontal ? delta * middle : 0), entity.r, mode)
    ) {
      lo = middle;
    } else hi = middle;
  }
  return lo;
}
/**
 * Moves along one axis as far as is free, then rounds a corner when a small sideways shift frees the way.
 * @param {{ x: number, y: number, r: number }} entity the mover: center and radius
 * @param {boolean} horizontal false for x, true for y
 * @param {number} delta the step, px
 * @param {string} mode the move mode
 * @returns {boolean} true when it was blocked
 */
function axis(entity, horizontal, delta, mode) {
  if (delta === 0) return false;
  if (free(entity.x + (horizontal ? 0 : delta), entity.y + (horizontal ? delta : 0), entity.r, mode)) {
    if (horizontal) entity.y += delta;
    else entity.x += delta;
    return false;
  }
  const share = reach(entity, horizontal, delta, mode);
  if (horizontal) entity.y += delta * share;
  else entity.x += delta * share;
  // Round a corner: if a small sideways shift frees the way, slide toward it.
  const side = Math.min(Math.abs(delta), 3);
  for (let sign = -1; sign <= 1; sign += 2) {
    const probeX = horizontal ? sign * 10 : delta,
      probeY = horizontal ? delta : sign * 10;
    if (
      free(entity.x + probeX, entity.y + probeY, entity.r, mode) &&
      free(entity.x + (horizontal ? sign * side : 0), entity.y + (horizontal ? 0 : sign * side), entity.r, mode)
    ) {
      if (horizontal) entity.x += sign * side;
      else entity.y += sign * side;
      break;
    }
  }
  return true;
}

/**
 * Collision against the live room's grid (ARCHITECTURE 3.11).
 */
export const Collide = {
  /**
   * Sets the room to collide against.
   * @param {Room | null} nextRoom the live room, or null for none
   */
  setRoom(nextRoom) {
    room = nextRoom;
    columns = nextRoom ? nextRoom.width : 0;
    rows = nextRoom ? nextRoom.height : 0;
  },
  /**
   * The room set by setRoom.
   * @returns {Room | null} the room, or null
   */
  get room() {
    return room;
  },
  /**
   * Moves by dx,dy in steps, sliding along walls, by entity.move ('fixed' does not move).
   * @param {{ x: number, y: number, r: number, move?: string }} entity the entity: center, radius and move mode
   * @param {number} dx px
   * @param {number} dy px
   * @returns {number} flags: 1 = hit on x, 2 = hit on y
   */
  move(entity, dx, dy) {
    const mode = entity.move || 'walk';
    if (mode === 'fixed' || !room) return 0;
    let flags = 0;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / Math.max(4, entity.r * 0.75)));
    const stepX = dx / steps,
      stepY = dy / steps;
    for (let i = 0; i < steps; i++) {
      if (axis(entity, false, stepX, mode)) flags |= 1;
      if (axis(entity, true, stepY, mode)) flags |= 2;
    }
    return flags;
  },
  /**
   * Whether a tile blocks the mode. Outside the room every tile blocks.
   * @param {number} tileX tile column
   * @param {number} tileY tile row
   * @param {string} mode 'walk', 'fly', 'shot', 'beam' or 'ghost'
   * @returns {boolean} true when blocked; false when no room is set
   */
  blocked(tileX, tileY, mode) {
    return room ? blockedAt(room, tileX, tileY, BLOCKS[mode] || BLOCKS.walk, mode === 'ghost') : false;
  },
  /**
   * Whether a circle fits without touching a blocked tile.
   * @param {number} x center x
   * @param {number} y center y
   * @param {number} radius radius
   * @param {string} [mode] 'walk', 'fly', 'shot', 'beam' or 'ghost' (default 'walk')
   * @returns {boolean} true when free
   * @testSeam
   */
  circleFree(x, y, radius, mode) {
    return free(x, y, radius, mode || 'walk');
  },
  /**
   * Walks the grid from (x1, y1) to (x2, y2) and stops at the first blocked tile after the start tile.
   * @param {number} x1 start x
   * @param {number} y1 start y
   * @param {number} x2 end x
   * @param {number} y2 end y
   * @param {string} mode 'walk', 'fly', 'shot', 'beam' or 'ghost'; unknown modes use 'shot'
   * @param {Record<string, unknown> | null} [out] filled on a hit: { x, y, tileX, tileY, normalX, normalY, object }: the hit
   *   point, the tile, the face normal, and the solid object or null
   * @returns {boolean} true if blocked
   */
  raycast(x1, y1, x2, y2, mode, out) {
    if (!room) return false;
    const table = BLOCKS[mode] || BLOCKS.shot,
      ghost = mode === 'ghost';
    let tileX = Math.floor(x1 / TILE),
      tileY = Math.floor(y1 / TILE);
    const endTileX = Math.floor(x2 / TILE),
      endTileY = Math.floor(y2 / TILE);
    const dx = x2 - x1,
      dy = y2 - y1;
    const stepX = dx > 0 ? 1 : -1,
      stepY = dy > 0 ? 1 : -1;
    const stepTimeX = dx !== 0 ? Math.abs(TILE / dx) : Infinity,
      stepTimeY = dy !== 0 ? Math.abs(TILE / dy) : Infinity;
    let nextTimeX = dx !== 0 ? (dx > 0 ? (tileX + 1) * TILE - x1 : x1 - tileX * TILE) / Math.abs(dx) : Infinity;
    let nextTimeY = dy !== 0 ? (dy > 0 ? (tileY + 1) * TILE - y1 : y1 - tileY * TILE) / Math.abs(dy) : Infinity;
    let along = 0,
      normalX = 0,
      normalY = 0;
    for (let guard = 0; guard < 200; guard++) {
      if (guard > 0 && blockedAt(room, tileX, tileY, table, ghost)) {
        if (out) {
          out.x = x1 + dx * along;
          out.y = y1 + dy * along;
          out.tileX = tileX;
          out.tileY = tileY;
          out.normalX = normalX;
          out.normalY = normalY;
          out.object = tileX >= 0 && tileY >= 0 && tileX < columns && tileY < rows ? room.objectAt(tileX, tileY) : null;
        }
        return true;
      }
      if (tileX === endTileX && tileY === endTileY) break;
      if (nextTimeX < nextTimeY) {
        along = nextTimeX;
        nextTimeX += stepTimeX;
        tileX += stepX;
        normalX = -stepX;
        normalY = 0;
      } else {
        along = nextTimeY;
        nextTimeY += stepTimeY;
        tileY += stepY;
        normalX = 0;
        normalY = -stepY;
      }
      if (along > 1) break;
    }
    return false;
  },
  /**
   * Nudges an entity out of a tile that became solid: the nearest free spot within two tiles.
   * @param {{ x: number, y: number, r: number, move?: string }} entity the entity: center, radius and move mode
   * @returns {boolean} true when it moved
   */
  pushOut(entity) {
    const mode = entity.move || 'walk';
    if (!room || free(entity.x, entity.y, entity.r, mode)) return false;
    for (let distance = 4; distance <= 80; distance += 4) {
      for (let step = 0; step < 8; step++) {
        const x = entity.x + Math.cos((step * Math.PI) / 4) * distance,
          y = entity.y + Math.sin((step * Math.PI) / 4) * distance;
        if (free(x, y, entity.r, mode)) {
          entity.x = x;
          entity.y = y;
          return true;
        }
      }
    }
    return false;
  },
  /**
   * Whether two circles overlap.
   * @param {{ x: number, y: number, r: number }} first first circle
   * @param {{ x: number, y: number, r: number }} second second circle
   * @returns {boolean} true when they overlap
   */
  overlap(first, second) {
    const dx = first.x - second.x,
      dy = first.y - second.y,
      radii = first.r + second.r;
    return dx * dx + dy * dy < radii * radii;
  },
};
