// Free-aim shot geometry. The puzzle solver only shoots along the grid; in the running
// game the hero aims anywhere. This module checks, on the tile grid and with the running
// game's own rules, what a free-aimed shot can do:
//   sealed():  no shot reaches a secret crystal without its relic, from any point the hero can
//              stand on, at any angle;
//   window():  the intended secret shot works over a wide band of angles, not a fine one;
//   freeAim(): every object a free-aimed shot can reach from a set of tiles, and how it
//              arrives (for the puzzle rooms: can free aim skip a puzzle?).
//
// The running game's shot (src/game/projectiles.js):
//   * a point, starting at the hero's center, moved in sub-steps of at most max(2, r) px
//     (r is 4 to 7 px, so at most 0.175 tile); only the sub-step's end point is tested, so a
//     shot can pass the corner of a blocking tile it crosses for less than one sub-step;
//   * it meets a puzzle object when a sub-step ends in the object's tile; the object is told
//     the shot's main axis (`dir` = the larger of |vx|, |vy|) and nothing else; a switch has no
//     margin round it;
//   * a mirror (with Prism) puts the shot on the mirror tile's center and sends it out in an
//     exact cardinal direction: from there it is puzzle-core's traceShot;
//   * a wall bounce (Prism only) flips the velocity; without Prism there is none.
// So the checks below use the leaky reading where it helps a cheat (a blocking tile crossed for
// less than SKIP does not stop a shot; any touch of a crystal tile counts) and the strict
// reading where it helps the intended shot (no touch of anything on the way, and the object
// tile entered for at least SKIP). Units are tiles.
import * as puzzleCore from '../../../src/world/puzzle-core.js';

/** @typedef {import('../../../src/world/puzzle-core.js').RoomDefinition} RoomDefinition */
/** @typedef {import('./search.mjs').PuzzleState} PuzzleState */
/**
 * A free-aim shot as an action: the object tile reached and the side it is struck from, the angle in degrees, the
 * tile shot from, and how many of the rays that made it were clean and how many made it.
 * @typedef {{ type: 'aim', x: number, y: number, dir: string, degrees: number, from: number[], clean?: number,
 *   rays?: number }} AimAction
 */
/**
 * An object a free-aimed shot reaches (freeAim): its tile and the side it is struck from, its object index, the tile
 * shot from and the angle of the first clean ray (of the first ray while none is clean), that ray's distance to it,
 * how many rays made it and how many of them cleanly (crossing no corner for less than SKIP).
 * @typedef {{ x: number, y: number, dir: string, objectIndex: number, from: number[], degrees: number, distance: number, rays: number,
 *   clean: number }} AimHit
 */
/**
 * Called by castRay for each tile the ray crosses, with the ray's entry and exit distance in tiles.
 * @callback RayVisit
 * @param {number} tileX the tile's column
 * @param {number} tileY the tile's row
 * @param {number} entry the distance where the ray enters it
 * @param {number} exit the distance where it leaves it (or ends)
 * @returns {boolean} true to stop the ray there
 */

const SKIP = 0.175; // longest sub-step: max(2, r) px with r <= 7, TILE 40
/** Degrees the aim may stray either side of straight, from every point of the stand tile, for a secret shot. */
export const MIN_MARGIN = 3.5;
/** The shortest shot range of any class, in tiles: Stonewarden's 8, no Focus bonus (src/game/stats.js). */
export const SHORTEST_RANGE = 8;

// The game's mirror rule: a shot turns by the face of the
// mirror tile it crossed into, the way the wall bounce picks its normal. Only when one sub-step
// crosses two faces (a corner) does the larger part of its velocity decide. On an exact ray the
// face is the step between the previous tile and the mirror's; the game can take the corner
// branch only if that previous tile was crossed for less than one sub-step (SKIP), so its
// sub-step may have come from the tile before (diagonal). `previousShort` is false when the previous
// tile is the one the shot starts in (it starts at the hero's center, inside it).
/**
 * The face of a tile a ray crosses into from the tile next to it.
 * @param {number} previousX the previous tile's column
 * @param {number} previousY the previous tile's row
 * @param {number} tileX the tile's column
 * @param {number} tileY the tile's row
 * @returns {string} 'n', 'e', 's' or 'w': the way the ray moves
 */
function faceDir(previousX, previousY, tileX, tileY) {
  return tileX !== previousX ? (tileX > previousX ? 'e' : 'w') : tileY > previousY ? 's' : 'n';
}
/**
 * The way a shot enters a mirror tile, by the mirror rule above.
 * @param {number} previousX the previous tile's column
 * @param {number} previousY the previous tile's row
 * @param {number} tileX the mirror tile's column
 * @param {number} tileY the mirror tile's row
 * @param {number} dx the shot's x velocity
 * @param {number} dy the shot's y velocity
 * @param {boolean} previousShort whether the previous tile was crossed for less than one sub-step
 * @returns {string[]} the entry direction ('n', 'e', 's' or 'w'); two when the corner branch may apply
 */
export function entryDirs(previousX, previousY, tileX, tileY, dx, dy, previousShort) {
  const face = faceDir(previousX, previousY, tileX, tileY),
    major = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy > 0 ? 's' : 'n';
  return previousShort && major !== face ? [face, major] : [face];
}
const LONGEST_RANGE = 12 * 1.15; // Gladewatch 12 tiles, Focus Lv5 +15% (src/game/stats.js shotRange)
const OPEN_TYPES = new Set(['block', 'gate', 'door', 'bramble']);
const DIRS = ['n', 'e', 's', 'w'];

/**
 * The secret switches outside puzzle rooms. `needs` is the relic the shot needs (null: none); `from` and `dir` are
 * the intended stand tile and cardinal aim, checked on puzzle-core too.
 * @type {{ room: string, at: number[], needs: string | null, group: string, from: number[], dir: string,
 *   opens: string }[]}
 */
export const SECRETS = [
  {
    room: 'gd_03',
    at: [8, 2],
    needs: null,
    group: 'C',
    from: [8, 5],
    dir: 'n',
    opens: 'gate C (chest nook: heart, moth_gd_1)',
  },
  { room: 'tw_07', at: [8, 1], needs: 'prism', group: 'S', from: [5, 4], dir: 'e', opens: 'gate S (chest nook)' },
  {
    room: 'cf_03',
    at: [8, 2],
    needs: 'prism',
    group: 'V',
    from: [13, 4],
    dir: 'n',
    opens: 'gate V (vault: heart, moth_cf_2)',
  },
  { room: 'ho_02', at: [4, 3], needs: 'prism', group: 'P', from: [9, 5], dir: 'n', opens: 'door P (stair to ho_03)' },
];

/**
 * Walks the segment from (startX, startY) along unit (dx, dy) for `range` tiles through the grid
 * (exact, Amanatides-Woo). visit(tileX, tileY, entry, exit) is called for every tile crossed, with the
 * ray's entry and exit distance; return true from it to stop.
 * @param {number} width the grid's width in tiles
 * @param {number} height the grid's height in tiles
 * @param {number} startX start x, in tiles
 * @param {number} startY start y, in tiles
 * @param {number} dx the unit direction's x
 * @param {number} dy the unit direction's y
 * @param {number} range how far the ray goes, in tiles
 * @param {RayVisit} visit called for each tile crossed
 * @returns {{ tileX: number, tileY: number, distance: number, out: boolean }} the last tile, the distance reached, and whether the
 *   ray left the grid
 */
function castRay(width, height, startX, startY, dx, dy, range, visit) {
  let tileX = Math.floor(startX),
    tileY = Math.floor(startY);
  const stepX = dx > 0 ? 1 : -1,
    stepY = dy > 0 ? 1 : -1;
  const crossStepX = dx !== 0 ? Math.abs(1 / dx) : Infinity,
    crossStepY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  let nextCrossX = dx !== 0 ? (dx > 0 ? tileX + 1 - startX : startX - tileX) * crossStepX : Infinity;
  let nextCrossY = dy !== 0 ? (dy > 0 ? tileY + 1 - startY : startY - tileY) * crossStepY : Infinity;
  let distance = 0;
  for (let guard = 0; guard < 400; guard++) {
    if (tileX < 0 || tileY < 0 || tileX >= width || tileY >= height) {
      return { tileX, tileY, distance, out: true };
    }
    const exit = Math.min(nextCrossX, nextCrossY, range);
    if (visit(tileX, tileY, distance, exit)) return { tileX, tileY, distance, out: false };
    if (exit >= range) return { tileX, tileY, distance: range, out: false };
    distance = exit;
    if (nextCrossX < nextCrossY) {
      tileX += stepX;
      nextCrossX += crossStepX;
    } else if (nextCrossY < nextCrossX) {
      tileY += stepY;
      nextCrossY += crossStepY;
    } else {
      tileX += stepX;
      tileY += stepY;
      nextCrossX += crossStepX;
      nextCrossY += crossStepY;
    }
  }
  return { tileX, tileY, distance, out: false };
}

/**
 * Tiles that stop a shot: walls and pillars (TILE_SHOT), and every solid puzzle object that
 * cannot open or move (blocks, gates, doors and brambles count as gone).
 * @param {PuzzleState} state the state
 * @returns {Uint8Array} 1 per tile that stops a shot, by y * width + x
 */
function blocker(state) {
  const width = state.width,
    blocking = new Uint8Array(width * state.height);
  for (let i = 0; i < blocking.length; i++) if (!puzzleCore.TILE_SHOT[state.tiles[i]]) blocking[i] = 1;
  for (const object of state.objects) {
    if (object.x === undefined || OPEN_TYPES.has(object.type)) continue;
    if (state.solidAt[object.y * width + object.x] >= 0) blocking[object.y * width + object.x] = 1;
  }
  return blocking;
}

// Points of tile (x, y), on a grid of substeps by substeps, where the hero's center can be: at least HERO_RADIUS from
// every tile the hero cannot enter (DESIGN 4.1: hero radius 12 px = 0.3 tile).
const HERO_RADIUS = 0.3;
/**
 * The points of a tile where the hero's center can be (see above).
 * @param {PuzzleState} state the state
 * @param {number} x the tile's column
 * @param {number} y the tile's row
 * @param {number} substeps points per tile side
 * @param {boolean} [solidAlso] whether solid objects keep the hero away too
 * @returns {[number, number][]} the points, in tiles
 */
function heroPoints(state, x, y, substeps, solidAlso = true) {
  /** @type {[number, number][]} */
  const out = [];
  const width = state.width,
    height = state.height;
  /** @type {(tileX: number, tileY: number) => boolean} */
  const blocked = (tileX, tileY) =>
    tileX < 0 ||
    tileY < 0 ||
    tileX >= width ||
    tileY >= height ||
    !puzzleCore.TILE_WALK[state.tiles[tileY * width + tileX]] ||
    (solidAlso && state.solidAt[tileY * width + tileX] >= 0);
  for (let column = 0; column < substeps; column++) {
    for (let row = 0; row < substeps; row++) {
      const pointX = x + (column + 0.5) / substeps,
        pointY = y + (row + 0.5) / substeps;
      let ok = true;
      for (let tileY = y - 1; tileY <= y + 1 && ok; tileY++) {
        for (let tileX = x - 1; tileX <= x + 1 && ok; tileX++) {
          if (!blocked(tileX, tileY)) continue;
          const dx = Math.max(tileX - pointX, 0, pointX - tileX - 1),
            dy = Math.max(tileY - pointY, 0, pointY - tileY - 1);
          if (dx * dx + dy * dy < HERO_RADIUS * HERO_RADIUS) ok = false;
        }
      }
      if (ok) out.push([pointX, pointY]);
    }
  }
  return out;
}

/**
 * Tiles the hero can stand on before the secret opens: a flood from every spawn over walkable
 * tiles, with Windstep blinks (gaps of 1 to 3 tiles). Generous on purpose: blocks and brambles
 * count as gone and every gate or door is open, except those the switch's own group works.
 * @param {RoomDefinition} definition the room definition
 * @param {PuzzleState} state its start state
 * @param {Uint8Array} blocking the blocking tiles (blocker)
 * @param {string | null} group the switch's group
 * @returns {Uint8Array} 1 per tile reached, by y * width + x
 */
function reachable(definition, state, blocking, group) {
  const width = state.width,
    height = state.height,
    reached = new Uint8Array(width * height),
    closed = new Uint8Array(width * height);
  for (const object of state.objects) {
    if (object.x === undefined) continue;
    if (
      (object.type === 'gate' && object.group === group) ||
      (object.type === 'door' && (object.lock === 'group:' + group || (group && object.group === group)))
    ) {
      closed[object.y * width + object.x] = 1;
    }
  }
  /** @type {(x: number, y: number) => boolean} */
  const ok = (x, y) =>
    x >= 0 &&
    y >= 0 &&
    x < width &&
    y < height &&
    puzzleCore.TILE_WALK[state.tiles[y * width + x]] &&
    !blocking[y * width + x] &&
    !closed[y * width + x];
  /** @type {number[]} the reached tiles not yet spread from */
  const pending = [];
  for (const key of Object.keys(definition.spawns || {})) {
    const [x, y] = definition.spawns[key];
    if (ok(x, y) && !reached[y * width + x]) {
      reached[y * width + x] = 1;
      pending.push(y * width + x);
    }
  }
  const STEP_X = [0, 1, 0, -1],
    STEP_Y = [-1, 0, 1, 0];
  while (pending.length) {
    const cell = /** @type {number} */ (pending.pop()), // the loop runs while there is one
      x = cell % width,
      y = (cell / width) | 0;
    for (let dirIndex = 0; dirIndex < 4; dirIndex++) {
      for (let hop = 1; hop <= 1 + puzzleCore.BLINK_MAX_GAP; hop++) {
        const nextX = x + STEP_X[dirIndex] * hop,
          nextY = y + STEP_Y[dirIndex] * hop;
        if (nextX < 0 || nextY < 0 || nextX >= width || nextY >= height) break;
        if (ok(nextX, nextY)) {
          if (!reached[nextY * width + nextX]) {
            reached[nextY * width + nextX] = 1;
            pending.push(nextY * width + nextX);
          }
          break;
        }
        if (!puzzleCore.TILE_GAP[state.tiles[nextY * width + nextX]]) break;
      }
    }
  }
  return reached;
}

/**
 * Looks for a shot without the relic that reaches a secret crystal: from 25 points of every tile the hero can stand
 * on, rays across the cone the crystal tile covers, within the longest range. Leaky reading: a blocking tile
 * crossed for less than SKIP does not stop it, and a touch of the crystal tile is a hit.
 * @param {RoomDefinition} definition the room definition
 * @param {number[]} at the crystal's tile, [x, y]
 * @param {{ range?: number, substeps?: number, rays?: number, group?: string | null }} [opts] range in tiles; substeps:
 *   points per tile side; rays: rays per cone; group: the switch group whose gates count as open
 * @returns {{ from: number[], degrees: number } | null} null when sealed, else a witness: the hero center and the
 *   angle in degrees
 */
export function sealed(definition, at, { range = LONGEST_RANGE, substeps = 5, rays = 64, group = null } = {}) {
  const state = puzzleCore.createState(definition, {});
  const width = state.width,
    height = state.height,
    crystalCell = at[1] * width + at[0];
  const blocking = blocker(state);
  const reached = reachable(definition, state, blocking, group);
  blocking[crystalCell] = 0;
  const cx = at[0] + 0.5,
    cy = at[1] + 0.5,
    radius = Math.SQRT1_2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!reached[y * width + x] || y * width + x === crystalCell) continue;
      for (const [pointX, pointY] of heroPoints(state, x, y, substeps, false)) {
        const distance = Math.hypot(cx - pointX, cy - pointY);
        if (distance - radius > range) continue;
        const centerAngle = Math.atan2(cy - pointY, cx - pointX),
          half = Math.asin(Math.min(1, radius / distance));
        for (let k = 0; k <= rays; k++) {
          const angle = centerAngle - half + (2 * half * k) / rays;
          let hit = false;
          castRay(
            width,
            height,
            pointX,
            pointY,
            Math.cos(angle),
            Math.sin(angle),
            range,
            (tileX, tileY, entry, exit) => {
              if (tileX === at[0] && tileY === at[1]) {
                hit = true;
                return true;
              }
              return blocking[tileY * width + tileX] === 1 && exit - entry >= SKIP;
            },
          );
          if (hit) {
            return {
              from: [Math.round(pointX * 100) / 100, Math.round(pointY * 100) / 100],
              degrees: Math.round((angle * 1800) / Math.PI) / 10,
            };
          }
        }
      }
    }
  }
  return null;
}

/** @typedef {{ x: number, y: number, dir: string, dirs: string[], distance: number }} CleanHit */
/**
 * Strict reading of one ray: the first tile it touches that holds a solid object or blocks.
 * `dirs` is the way in by the mirror rule (one entry, or two when the corner branch may apply).
 * @param {PuzzleState} state the state
 * @param {Uint8Array} blocking the blocking tiles (blocker), 1 where a shot stops
 * @param {number} pointX start x, in tiles
 * @param {number} pointY start y, in tiles
 * @param {number} angle the angle, radians
 * @param {number} range how far the shot goes, in tiles
 * @returns {CleanHit | null} the object tile, entered for at least SKIP with nothing touched before it, or null
 */
function cleanHit(state, blocking, pointX, pointY, angle, range) {
  const width = state.width,
    dx = Math.cos(angle),
    dy = Math.sin(angle),
    startTileX = Math.floor(pointX),
    startTileY = Math.floor(pointY);
  /** @type {CleanHit | null} */
  let result = null;
  let previousX = startTileX,
    previousY = startTileY,
    previousLength = Infinity;
  castRay(width, state.height, pointX, pointY, dx, dy, range, (tileX, tileY, entry, exit) => {
    const cell = tileY * width + tileX;
    if (tileX === startTileX && tileY === startTileY) return false;
    if (state.solidAt[cell] >= 0) {
      const dirs = entryDirs(previousX, previousY, tileX, tileY, dx, dy, previousLength < SKIP);
      if (exit - entry >= SKIP) result = { x: tileX, y: tileY, dir: dirs[0], dirs, distance: entry };
      return true;
    }
    previousX = tileX;
    previousY = tileY;
    previousLength = exit - entry;
    return blocking[cell] === 1;
  });
  return result;
}

// window(definition, secret): the angles (degrees) round the intended aim over which the shot reaches the
// intended first object (the mirror, or the crystal for a direct shot) cleanly and, at a mirror,
// enters by the intended face with no corner doubt, so the game turns it exactly as on the grid.
// Range is the shortest class's (every class must make the shot). Measured from a 4 x 4 grid of
// hero centers across the stand tile and from its center. `margin` is the claim a player relies
// on: the smallest, over those points, of how far the aim may stray to either side of straight
// (min of the two sides); `band` is the smallest total width, kept for comparison.
/**
 * The intended shot of a secret, measured as the comment above says.
 * @param {RoomDefinition} definition the room definition
 * @param {{ from: number[], dir: string, needs: string | null }} secret the secret (SECRETS)
 * @param {number} range the shot's range, in tiles
 * @returns {{ at: (pointX: number, pointY: number) => { low: number, high: number, width: number }, first: number[] }}
 *   at: from a hero center, the aim offsets in degrees either side of straight over which the shot works, and
 *   their span; first: the first object tile on the intended line
 */
function intended(definition, secret, range) {
  const state = puzzleCore.createState(definition, { relics: secret.needs ? { [secret.needs]: true } : {} });
  let firstX = secret.from[0],
    firstY = secret.from[1];
  const dirStep = /** @type {Record<string, number[]>} */ ({ 'n': [0, -1], 'e': [1, 0], 's': [0, 1], 'w': [-1, 0] })[
    secret.dir
  ];
  for (let k = 0; k < 20; k++) {
    firstX += dirStep[0];
    firstY += dirStep[1];
    if (state.solidAt[firstY * state.width + firstX] >= 0) break;
  }
  const blocking = blocker(state);
  const base = Math.atan2(dirStep[1], dirStep[0]);
  /** @type {(pointX: number, pointY: number, degrees: number) => boolean} */
  const works = (pointX, pointY, degrees) => {
    const hit = cleanHit(state, blocking, pointX, pointY, base + (degrees * Math.PI) / 180, range);
    return (
      !!hit &&
      hit.x === firstX &&
      hit.y === firstY &&
      (secret.needs !== 'prism' || (hit.dirs.length === 1 && hit.dir === secret.dir))
    );
  };
  /** @type {(pointX: number, pointY: number) => { low: number, high: number, width: number }} */
  const spanAt = (pointX, pointY) => {
    if (!works(pointX, pointY, 0)) return { low: 0, high: 0, width: 0 };
    let low = 0,
      high = 0;
    while (low > -89 && works(pointX, pointY, low - 0.25)) low -= 0.25;
    while (high < 89 && works(pointX, pointY, high + 0.25)) high += 0.25;
    return { low, high, width: high - low };
  };
  return { at: spanAt, first: [firstX, firstY] };
}

/**
 * From one hero center, the aim offsets at which the intended secret shot still works cleanly.
 * tests/e2e/levels.secrets.mjs aims just inside them from where the bot stopped.
 * @param {RoomDefinition} definition the room definition
 * @param {{ from: number[], dir: string, at: number[], needs: string | null }} secret the secret (SECRETS)
 * @param {number} pointX the hero center's x, in tiles
 * @param {number} pointY the hero center's y, in tiles
 * @param {{ range?: number }} [opts] range in tiles
 * @returns {{ low: number, high: number }} degrees, the sign as in Math.atan2 on screen axes, low <= 0 <= high; both 0
 *   when the straight shot fails
 */
export function aimMargin(definition, secret, pointX, pointY, { range = SHORTEST_RANGE } = {}) {
  const span = intended(definition, secret, range).at(pointX, pointY);
  return { low: span.low, high: span.high };
}

/**
 * The aim window of a secret shot (see the comment above `intended`).
 * @param {RoomDefinition} definition the room definition
 * @param {{ from: number[], dir: string, at: number[], needs: string | null }} secret the secret (SECRETS)
 * @param {{ range?: number }} [opts] range in tiles (the shortest class's by default)
 * @returns {{ band: number, margin: number, worst: { at: number[], low: number, high: number } | null, center: number, centerMargin: number,
 *   first: number[] }} in degrees: the smallest total band and the smallest one-side margin over the points of
 *   the stand tile, the point where the margin is smallest, the band and margin from the tile's center, and the
 *   first object tile the shot reaches
 */
export function window(definition, secret, { range = SHORTEST_RANGE } = {}) {
  const { at: spanAt, first } = intended(definition, secret, range);
  const firstX = first[0],
    firstY = first[1];
  let band = Infinity,
    margin = Infinity;
  /** @type {{ at: number[], low: number, high: number } | null} */
  let worst = null;
  const points = [];
  for (const offsetX of [0.2, 0.4, 0.6, 0.8]) {
    for (const offsetY of [0.2, 0.4, 0.6, 0.8]) points.push([offsetX, offsetY]);
  }
  points.push([0.5, 0.5]);
  for (const [offsetX, offsetY] of points) {
    const span = spanAt(secret.from[0] + offsetX, secret.from[1] + offsetY);
    band = Math.min(band, span.width);
    const sideMargin = Math.min(-span.low, span.high);
    if (sideMargin < margin) {
      margin = sideMargin;
      worst = { at: [offsetX, offsetY], low: span.low, high: span.high };
    }
  }
  const centerSpan = spanAt(secret.from[0] + 0.5, secret.from[1] + 0.5);
  return {
    band,
    margin,
    worst,
    center: centerSpan.width,
    centerMargin: Math.min(-centerSpan.low, centerSpan.high),
    first: [firstX, firstY],
  };
}

/**
 * The cardinal check on puzzle-core: the intended shot toggles the switch with the relic, and (when a relic is
 * needed) does nothing without it.
 * @param {RoomDefinition} definition the room definition
 * @param {{ from: number[], dir: string, at: number[], needs: string | null }} secret the secret (SECRETS)
 * @returns {{ withRelic: boolean, without: boolean }} whether the switch turned on with and without the relic
 */
export function cardinal(definition, secret) {
  /** @type {(relics: Record<string, boolean>) => boolean} */
  const run = (relics) => {
    const state = puzzleCore.createState(definition, { relics });
    puzzleCore.placePlayer(state, secret.from[0], secret.from[1]);
    const events = puzzleCore.apply(state, { type: 'shoot', dir: secret.dir });
    const switchObject = state.objects.find(
      (object) => object.type === 'switch' && object.x === secret.at[0] && object.y === secret.at[1],
    );
    return !!(events && switchObject && switchObject.type === 'switch' && switchObject.on);
  };
  const withRelic = run(secret.needs ? { [secret.needs]: true } : {});
  const without = secret.needs ? run({}) : false;
  return { withRelic, without };
}

/**
 * Every object a free-aimed shot can reach from the given tiles in this state, with the main axis it arrives on,
 * the game's way: leaky reading on the way (corners crossed for less than SKIP do not stop it), the first object
 * tile touched is hit; at a mirror with Prism the shot leaves the tile center cardinally (puzzle-core's traceShot
 * from there).
 * @param {PuzzleState} state the puzzle state
 * @param {number[]} tiles the tile indexes the hero may shoot from
 * @param {{ range?: number, substeps?: number, step?: number, allAngles?: boolean }} [opts] range in tiles; substeps:
 *   points per tile side; step: angle step in degrees; allAngles: try every angle, not only those near object tiles
 * @returns {Map<string, AimHit>} by 'x,y,dir': the object reached, the tile shot from and the angle, and how many
 *   rays made it, cleanly and in all
 */
export function freeAim(state, tiles, { range = LONGEST_RANGE, substeps = 5, step = 0.5, allAngles = false } = {}) {
  /** @type {Map<string, AimHit>} */
  const out = new Map();
  const width = state.width,
    height = state.height;
  const blocking = new Uint8Array(width * height);
  for (let i = 0; i < blocking.length; i++) if (!puzzleCore.TILE_SHOT[state.tiles[i]]) blocking[i] = 1;
  const prism = !!state.relics.prism;
  let skipped = false; // this ray passed a corner for less than SKIP
  /**
   * Notes a ray that reached an object.
   * @param {number} x the object's column
   * @param {number} y its row
   * @param {string} dir the side it was struck from
   * @param {number[]} from the tile shot from
   * @param {number} degrees the ray's angle, degrees
   * @param {number} distance how far along the ray the object's tile starts
   * @returns {void}
   */
  const record = (x, y, dir, from, degrees, distance) => {
    const visit = x + ',' + y + ',' + dir;
    let entry = out.get(visit);
    if (!entry) {
      out.set(
        visit,
        (entry = { x, y, dir, objectIndex: state.solidAt[y * width + x], from, degrees, distance, rays: 0, clean: 0 }),
      );
    }
    entry.rays++;
    if (!skipped) {
      entry.clean++;
      if (entry.clean === 1) {
        entry.from = from;
        entry.degrees = degrees;
      }
    }
  };
  // Only rays that cross a tile a shot can change are cast (a switch; a brazier or bramble with
  // Kindle; a mirror with Prism): a ray that crosses none of them changes nothing, so the result
  // is the same as casting every `step`, at a fraction of the cost. Same angle grid, same order.
  const kindle = !!state.relics.kindle;
  /** @type {number[]} the target tiles, as x, y pairs */
  const targets = [];
  for (const object of state.objects) {
    if (object.type === 'block' && object.gone) continue;
    if (
      object.type === 'switch' ||
      (kindle && (object.type === 'brazier' || object.type === 'bramble')) ||
      (prism && object.type === 'mirror')
    ) {
      targets.push(object.x, object.y);
    }
  }
  const per = Math.round(360 / step);
  /**
   * The angle steps worth casting from a point: those whose ray may cross a target tile.
   * @param {number} pointX the point's x, in tiles
   * @param {number} pointY its y
   * @returns {number[]} the steps k (the angle is k * step degrees), ascending
   */
  const angles = (pointX, pointY) => {
    if (allAngles) return Array.from({ length: per }, (_slot, k) => k);
    /** @type {Set<number>} */
    const steps = new Set();
    for (let j = 0; j < targets.length; j += 2) {
      const cx = targets[j] + 0.5 - pointX,
        cy = targets[j + 1] + 0.5 - pointY;
      const centerDegrees = (Math.atan2(cy, cx) * 180) / Math.PI;
      let low = 0,
        high = 0;
      for (const [cornerX, cornerY] of [
        [-0.5, -0.5],
        [0.5, -0.5],
        [-0.5, 0.5],
        [0.5, 0.5],
      ]) {
        let cornerDegrees = (Math.atan2(cy + cornerY, cx + cornerX) * 180) / Math.PI - centerDegrees;
        if (cornerDegrees > 180) cornerDegrees -= 360;
        else if (cornerDegrees < -180) cornerDegrees += 360;
        if (cornerDegrees < low) low = cornerDegrees;
        if (cornerDegrees > high) high = cornerDegrees;
      }
      if (Math.abs(cx) <= 0.5 && Math.abs(cy) <= 0.5) {
        low = -180;
        high = 180;
      } // standing inside it
      for (
        let k = Math.ceil((centerDegrees + low) / step - 1e-9);
        k <= Math.floor((centerDegrees + high) / step + 1e-9);
        k++
      ) {
        steps.add(((k % per) + per) % per);
      }
    }
    return [...steps].sort((left, right) => left - right);
  };
  for (const tile of tiles) {
    const startTileX = tile % width,
      startTileY = (tile / width) | 0;
    for (const [pointX, pointY] of heroPoints(state, startTileX, startTileY, substeps)) {
      for (const turn of angles(pointX, pointY)) {
        const degrees = turn * step;
        const angle = (degrees * Math.PI) / 180,
          dx = Math.cos(angle),
          dy = Math.sin(angle);
        skipped = false;
        let previousX = startTileX,
          previousY = startTileY,
          previousLength = Infinity; // the tile crossed before this one
        castRay(width, height, pointX, pointY, dx, dy, range, (tileX, tileY, entry, exit) => {
          const cell = tileY * width + tileX;
          if (tileX === startTileX && tileY === startTileY) return false;
          const previousShort = previousLength < SKIP;
          const into = entryDirs(previousX, previousY, tileX, tileY, dx, dy, previousShort);
          previousX = tileX;
          previousY = tileY;
          previousLength = exit - entry;
          if (exit - entry < SKIP && (blocking[cell] === 1 || state.solidAt[cell] >= 0)) skipped = true;
          if (state.solidAt[cell] >= 0) {
            const object = state.objects[state.solidAt[cell]];
            // leaky reading: every way in the game might take (the face, or the corner branch)
            for (const dir of into) {
              if (object.type === 'mirror' && prism) {
                const newDir = /** @type {Record<string, string>} */ (
                  object.orientation === '/'
                    ? { 'e': 'n', 'n': 'e', 'w': 's', 's': 'w' }
                    : { 'e': 's', 's': 'e', 'w': 'n', 'n': 'w' }
                )[dir];
                const left = Math.floor(range - entry + 0.5);
                const trace = puzzleCore.traceShot(state, tileX, tileY, newDir, left);
                if (trace.hit) {
                  const length = trace.path.length,
                    lastX = length >= 4 ? trace.path[length - 4] : tileX,
                    lastY = length >= 4 ? trace.path[length - 3] : tileY;
                  const arriveX = trace.hit.x - lastX,
                    arriveY = trace.hit.y - lastY;
                  record(
                    trace.hit.x,
                    trace.hit.y,
                    arriveX > 0 ? 'e' : arriveX < 0 ? 'w' : arriveY > 0 ? 's' : 'n',
                    [startTileX, startTileY],
                    degrees,
                    entry,
                  );
                }
              } else record(tileX, tileY, dir, [startTileX, startTileY], degrees, entry);
            }
            return exit - entry >= SKIP;
          }
          return blocking[cell] === 1 && exit - entry >= SKIP;
        });
      }
    }
  }
  return out;
}

/**
 * The objects cardinal shots reach from the same tiles (what the puzzle solver allows).
 * @param {PuzzleState} state the state
 * @param {number[]} tiles the tile indexes the hero may shoot from
 * @returns {Map<string, { x: number, y: number, dir: string }>} by 'x,y,dir', as freeAim keys them
 */
function cardinalAim(state, tiles) {
  /** @type {Map<string, { x: number, y: number, dir: string }>} */
  const out = new Map();
  const width = state.width;
  for (const tile of tiles) {
    const x = tile % width,
      y = (tile / width) | 0;
    for (const shotDir of DIRS) {
      const trace = puzzleCore.traceShot(state, x, y, shotDir, puzzleCore.MAX_PUZZLE_SHOT);
      if (!trace.hit) continue;
      const length = trace.path.length,
        lastX = length >= 4 ? trace.path[length - 4] : x,
        lastY = length >= 4 ? trace.path[length - 3] : y;
      const arriveX = trace.hit.x - lastX,
        arriveY = trace.hit.y - lastY;
      const dir = arriveX > 0 ? 'e' : arriveX < 0 ? 'w' : arriveY > 0 ? 's' : 'n';
      out.set(trace.hit.x + ',' + trace.hit.y + ',' + dir, { x: trace.hit.x, y: trace.hit.y, dir });
    }
  }
  return out;
}

/**
 * Free-aim search for a puzzle room (may free aim skip the puzzle?): the solver's search with one more kind of move,
 * "aim": any shot effect freeAim() finds from the hero's region that no cardinal shot gives. A room is skippable by
 * free aim if it solves with free aim and not on the grid (fewer relics), or with fewer moves.
 * @param {typeof import('./search.mjs').search} searchFn the solver's search
 * @param {PuzzleState} start the start state
 * @param {{ maxNodes?: number }} [opts] the node limit of each search
 * @returns {{ grid: { ok: true, moves: number } | { ok: false, reason: string },
 *   free: { ok: true, moves: number, aims: AimAction[] } | { ok: false, reason: string }, geometries: number }} the
 *   grid result, the free-aim result with its aimed shots, and how many shot geometries were worked out
 */
export function freeAimSearch(searchFn, start, { maxNodes = 2e5 } = {}) {
  /** @type {Map<string, { from: number, action: AimAction }[]>} the aimed shots, by room state and region */
  const cache = new Map();
  /**
   * The aimed shots from a node's region that no cardinal shot gives (the search's `extra`).
   * @param {PuzzleState} state the node's state
   * @param {{ idx: number[] }} region its region
   * @returns {{ from: number, action: AimAction }[]} each shot's tile index and action
   */
  const extra = (state, region) => {
    let key = '';
    for (let i = 0; i < state.solidAt.length; i++) key += state.solidAt[i] + ',';
    for (const object of state.objects) if (object.type === 'mirror') key += object.orientation;
    key +=
      '|' +
      region.idx
        .slice()
        .sort((left, right) => left - right)
        .join(',');
    let list = cache.get(key);
    if (!list) {
      const freeHits = freeAim(state, region.idx),
        cardinalHits = cardinalAim(state, region.idx);
      list = [];
      for (const [cell, hit] of freeHits) {
        if (!cardinalHits.has(cell)) {
          list.push({
            from: hit.from[1] * state.width + hit.from[0],
            action: {
              type: 'aim',
              x: hit.x,
              y: hit.y,
              dir: hit.dir,
              degrees: hit.degrees,
              from: hit.from,
              clean: hit.clean,
              rays: hit.rays,
            },
          });
        }
      }
      cache.set(key, list);
    }
    return list;
  };
  /**
   * Applies an aimed shot the way the game does (the search's `applyExtra`).
   * @param {PuzzleState} state the state, changed
   * @param {AimAction} action the shot
   * @returns {import('./search.mjs').PuzzleEvent[] | null} its events, or null when it changes nothing
   */
  const applyExtra = (state, action) => {
    const result = puzzleCore.shotHit(state, action.x, action.y, {
      dir: action.dir,
      kindle: !!state.relics.kindle,
      prism: !!state.relics.prism,
    });
    return result.events.length ? result.events : null;
  };
  /**
   * The moves that change the puzzle (plain walking emits no events).
   * @param {(import('./search.mjs').Action | AimAction)[]} acts the actions of a solution
   * @returns {number} how many of them changed something
   */
  const macro = (acts) => {
    const state = puzzleCore.cloneState(start);
    let moves = 0;
    for (const action of acts) {
      const events =
        action.type === 'aim' ? applyExtra(state, /** @type {AimAction} */ (action)) : puzzleCore.apply(state, action);
      if (events && events.length) moves++;
    }
    return moves;
  };
  const grid = searchFn(start, (state) => state.solved, { maxNodes });
  const free = searchFn(start, (state) => state.solved, { maxNodes, extra, applyExtra });
  // The 'aim' actions are the ones extra() made above.
  const isAim = /** @type {(action: import('./search.mjs').Action) => action is AimAction} */ (
    (action) => action.type === 'aim'
  );
  const aims = free.ok ? free.actions.filter(isAim) : [];
  return {
    grid: grid.ok ? { ok: true, moves: macro(grid.actions) } : { ok: false, reason: grid.reason },
    free: free.ok ? { ok: true, moves: macro(free.actions), aims } : { ok: false, reason: free.reason },
    geometries: cache.size,
  };
}

/**
 * Whether a room has anything a shot changes (switch, brazier, mirror, bramble).
 * @param {ReturnType<typeof puzzleCore.createState>} state the puzzle state
 * @returns {boolean} true when it has
 */
export function hasShotTargets(state) {
  return state.objects.some(
    (object) =>
      object.type === 'switch' || object.type === 'brazier' || object.type === 'mirror' || object.type === 'bramble',
  );
}
