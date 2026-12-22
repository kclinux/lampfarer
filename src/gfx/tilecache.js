// The tile cache: layers 1 (floor), 2 (animated tiles) and 6 (overhang) of ARCHITECTURE 3.6, painted by the region's
// tileset (ARCHITECTURE 3.7). Static tiles are baked once per room into 12 x 12-tile chunks (ARCHITECTURE 7.3, P2).
// When puzzle-core changes a tile, that chunk is baked again. It also merges glowing tiles into a few room lights.
import { TILE } from '../core/const.js';
import { Tile, TILE_NAMES } from '../world/tiles.js';
import { Registry } from '../core/registry.js';
import { Rng } from '../core/rng.js';
import { Log, messageOf } from '../core/errors.js';
import { ctx2d, makeCanvas, Sprites } from './sprites.js';
import { Palette } from './palette.js';
import { TAU } from '../core/mathx.js';

const CHUNK = 12,
  PAD = 20; // tiles per chunk side; a tile may overdraw 20 px into its neighbors
/**
 * The room the cache holds: the live room (ARCHITECTURE 3.15), or a stand-in with the fields the cache reads. A
 * tileset may also read the live room's objects (a stand-in has none).
 * @typedef {{ id: string, region: string, width: number, height: number, tileAt: (tileX: number, tileY: number) => number,
 *   objects?: ReadonlyArray<{ type: string, tileX: number, tileY: number, width: number, height: number }> }} CacheRoom
 */
/** @typedef {ReturnType<typeof import('../core/rng.js').makeRng>} RandomGenerator a tile's random generator */
/** @typedef {{ r: number, color: string, i?: number, flicker?: number }} TileLight the light a lit tile gives */
/**
 * Paints one tile into a chunk, with the origin at the tile's top-left corner.
 * @typedef {(ctx: CanvasRenderingContext2D, room: CacheRoom, tileX: number, tileY: number, id: number, rng: RandomGenerator) => void}
 *   TilePaint
 */
/**
 * A region's tileset (ARCHITECTURE 3.7), as defineTileset registers it.
 * @typedef {object} TilesetDefinition
 * @property {TilePaint} paintTile paints a tile on the floor layer, once when its chunk is baked
 * @property {TilePaint} [paintOver] paints what of a tile stands on the over layer (layer 6)
 * @property {string[]} [animated] the names of the tiles that also get drawAnimated
 * @property {(ctx: CanvasRenderingContext2D, room: CacheRoom, tileX: number, tileY: number, id: number, time: number) =>
 *   void} [drawAnimated] draws an animated tile, every frame it is in view
 * @property {(name: string) => TileLight | null} [tileLight] the light a tile gives, by tile name, or null
 */
/** @type {CacheRoom | null} */
let room = null;
/** @type {TilesetDefinition | null} the room's tileset, as the registry holds it */
let set = null;
let columns = 0,
  rows = 0,
  scale = 1;
/** @type {(HTMLCanvasElement | null)[]} the floor layer's chunks, row by row */
let floor = [];
/** @type {(HTMLCanvasElement | null)[]} the over layer's chunks, row by row */
let over = [];
/** @type {number[]} */
let animated = [];
let hasOver = false;
/** @type {string[] | null} */
let animationIds = null;

/**
 * The flat color of a tile in the plain tileset.
 * @param {Record<string, string>} palette the region's palette (Palette.region)
 * @param {number} id the tile id
 * @returns {string} CSS color
 */
function plainColor(palette, id) {
  switch (id) {
    case Tile.WALL:
      return palette.dark;
    case Tile.FLOOR:
      return palette.base;
    case Tile.FLOOR2:
      return palette.alternate;
    case Tile.PIT:
      return '#0b0a10';
    case Tile.WATER:
      return '#2c5d7a';
    case Tile.LAVA:
      return '#c5491c';
    case Tile.ICE:
      return '#bfe3ee';
    case Tile.BRIDGE:
      return palette.detail;
    case Tile.PILLAR:
      return palette.midtone;
    default:
      return '#000000';
  }
}

// The plain tileset used for a region that has no tileset in the build (and for test rooms).
const PLAIN_LAVA = Object.freeze({ r: 110, color: '#ff7a30', i: 0.8 });
/** @type {TilesetDefinition} */
const plain = {
  tileLight(name) {
    return name === 'lava' ? PLAIN_LAVA : null;
  },
  paintTile(ctx, cacheRoom, tileX, tileY, id, rng) {
    const palette = Palette.region(cacheRoom.region);
    ctx.fillStyle = plainColor(palette, id);
    ctx.fillRect(0, 0, TILE, TILE);
    if (id === Tile.FLOOR || id === Tile.FLOOR2 || id === Tile.ICE || id === Tile.BRIDGE) {
      ctx.fillStyle = 'rgba(0,0,0,0.07)';
      ctx.fillRect(0, TILE - 1, TILE, 1);
      ctx.fillRect(TILE - 1, 0, 1, TILE);
      if (rng.chance(0.25)) ctx.fillRect(rng.integer(30) + 4, rng.integer(30) + 4, 3, 2);
    }
    if (id === Tile.WALL) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, 0, TILE, 4);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(0, TILE - 5, TILE, 5);
    }
    if (id === Tile.PILLAR) {
      ctx.fillStyle = palette.dark;
      ctx.beginPath();
      ctx.arc(TILE / 2, TILE / 2, 15, 0, TAU);
      ctx.fill();
      ctx.fillStyle = palette.light;
      ctx.beginPath();
      ctx.arc(TILE / 2 - 3, TILE / 2 - 4, 9, 0, TAU);
      ctx.fill();
    }
    if (id === Tile.BRIDGE) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (let i = 6; i < TILE; i += 10) ctx.fillRect(0, i, TILE, 2);
    }
  },
};

/**
 * Paints one chunk of one layer into its canvas (made on first use), PAD px wider on every side for overdraw. A
 * tileset hook that throws is logged and the rest of that chunk is left unpainted.
 * @param {(HTMLCanvasElement | null)[]} list the layer's chunks, row by row
 * @param {number} chunkX chunk column
 * @param {number} chunkY chunk row
 * @param {'floor' | 'over'} which the layer: paintTile or paintOver
 */
function bake(list, chunkX, chunkY, which) {
  const cacheRoom = /** @type {CacheRoom} */ (room); // build() sets it before it bakes
  const idx = chunkY * columns + chunkX;
  let canvas = list[idx];
  const width = Math.min(CHUNK, cacheRoom.width - chunkX * CHUNK),
    height = Math.min(CHUNK, cacheRoom.height - chunkY * CHUNK);
  if (!canvas) {
    canvas = list[idx] = makeCanvas((width * TILE + PAD * 2) * scale, (height * TILE + PAD * 2) * scale);
  }
  const ctx = ctx2d(canvas);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const paint = !set ? undefined : which === 'over' ? set.paintOver : set.paintTile;
  if (!set || !paint) return; // build() sets the tileset first, and bakes 'over' only for one with paintOver
  // Neighboring tiles of other chunks are painted too, so overdraw across a chunk edge is kept.
  for (let tileY = chunkY * CHUNK - 1; tileY < chunkY * CHUNK + height + 1; tileY++) {
    for (let tileX = chunkX * CHUNK - 1; tileX < chunkX * CHUNK + width + 1; tileX++) {
      if (tileX < 0 || tileY < 0 || tileX >= cacheRoom.width || tileY >= cacheRoom.height) continue;
      const id = cacheRoom.tileAt(tileX, tileY);
      ctx.setTransform(
        scale,
        0,
        0,
        scale,
        ((tileX - chunkX * CHUNK) * TILE + PAD) * scale,
        ((tileY - chunkY * CHUNK) * TILE + PAD) * scale,
      );
      try {
        paint.call(
          set,
          ctx,
          cacheRoom,
          tileX,
          tileY,
          id,
          Rng.generator(cacheRoom.id + ':' + tileX + ':' + tileY + ':' + which),
        );
      } catch (error) {
        Log.error('tileset ' + which + ' failed at ' + tileX + ',' + tileY + ': ' + messageOf(error), error);
        return;
      }
    }
  }
}

// Tile lights (ARCHITECTURE 3.7, DESIGN 9: lava and crystal light the room). Lit tiles are merged into a few lights: one for each
// square of tiles that holds any, at the middle of its lit tiles, a little wider when there are many. If a room would
// have more than LIGHT_CAP the squares grow. Built with the room and after a tile change, never in a step.
const LIGHT_CAP = 28;
/** @type {ReturnType<typeof clusterLights>} the room's merged tile lights */
let tileLights = [];
let stale = false; // a tile changed since the animated list and the tile lights were scanned
/** Scans the animated tiles and the tile lights again if a tile changed since the last scan. */
function rescan() {
  if (stale && room) {
    stale = false;
    TileCache.scanAnimated();
    TileCache.scanLights();
  }
}
/**
 * Merges the lit tiles of a room into at most LIGHT_CAP lights. Tiles are grouped by color in squares of `cell`
 * tiles, starting at 3 and growing to 12 until the count fits; each group's light sits at the mean of its tiles and
 * its reach grows by a fifth for each further square root of its tile count. Pure.
 * @param {{ width: number, height: number, tileAt: (tileX: number, tileY: number) => number }} cacheRoom the room
 * @param {(id: number) => ({ r: number, color: string, i?: number, flicker?: number } | null)} lightOf a tile's light
 * @returns {{ x: number, y: number, count: number, light: { r: number, color: string, i: number, flicker: number } }[]}
 *   the merged lights, world px, with n the tiles in each
 */
function clusterLights(cacheRoom, lightOf) {
  /** @type {{ sumX: number, sumY: number, count: number, light: TileLight }[]} the groups: the sums of their tiles' x and y */
  let out = [];
  for (let cell = 3; cell <= 12; cell++) {
    out = [];
    /** @type {Map<string, (typeof out)[number]>} */
    const byCell = new Map();
    for (let tileY = 0; tileY < cacheRoom.height; tileY++) {
      for (let tileX = 0; tileX < cacheRoom.width; tileX++) {
        const light = lightOf(cacheRoom.tileAt(tileX, tileY));
        if (!light || !(light.r > 0)) continue;
        const key = Math.floor(tileY / cell) * 4096 + Math.floor(tileX / cell) + ':' + light.color;
        let group = byCell.get(key);
        if (!group) {
          group = { sumX: 0, sumY: 0, count: 0, light };
          byCell.set(key, group);
          out.push(group);
        }
        group.sumX += tileX + 0.5;
        group.sumY += tileY + 0.5;
        group.count++;
      }
    }
    if (out.length <= LIGHT_CAP) break;
  }
  return out.slice(0, LIGHT_CAP).map(function (group) {
    return {
      x: (group.sumX / group.count) * TILE,
      y: (group.sumY / group.count) * TILE,
      count: group.count,
      light: {
        r: group.light.r * (1 + 0.2 * (Math.sqrt(group.count) - 1)),
        color: group.light.color,
        i: group.light.i === undefined ? 1 : group.light.i,
        flicker: group.light.flicker || 0,
      },
    };
  });
}

/** The baked tile layers of the present room. */
export const TileCache = {
  /**
   * Bakes every chunk of a room with its region's tileset (or the plain one), and scans its animated and lit tiles.
   * @param {CacheRoom} cacheRoom the live room (ARCHITECTURE 3.15), or a stand-in with the fields the cache reads
   */
  build(cacheRoom) {
    room = cacheRoom;
    scale = Sprites.scale;
    /** @type {TilesetDefinition} the region's tileset, or the plain one */
    let found = Registry.get('tileset', cacheRoom.region) || plain;
    if (!found.paintTile) found = plain;
    set = found;
    columns = Math.ceil(cacheRoom.width / CHUNK);
    rows = Math.ceil(cacheRoom.height / CHUNK);
    floor = new Array(columns * rows).fill(null);
    over = new Array(columns * rows).fill(null);
    hasOver = typeof found.paintOver === 'function';
    animationIds = Array.isArray(found.animated) && typeof found.drawAnimated === 'function' ? found.animated : null;
    for (let chunkY = 0; chunkY < rows; chunkY++) {
      for (let chunkX = 0; chunkX < columns; chunkX++) {
        bake(floor, chunkX, chunkY, 'floor');
        if (hasOver) bake(over, chunkX, chunkY, 'over');
      }
    }
    TileCache.scanAnimated();
    TileCache.scanLights();
    stale = false;
  },
  /** Lists the room's tiles that the tileset animates (the tileset's `animated` names), as tileX, tileY, id triples. */
  scanAnimated() {
    animated = [];
    if (!animationIds || !room) return;
    for (let tileY = 0; tileY < room.height; tileY++) {
      for (let tileX = 0; tileX < room.width; tileX++) {
        const id = room.tileAt(tileX, tileY);
        if (animationIds.indexOf(TILE_NAMES[id]) >= 0) animated.push(tileX, tileY, id);
      }
    }
  },
  /**
   * A tile changed (a block sank): bakes its chunk again, and a neighbor chunk when the tile is on an edge. The
   * animated list and the tile lights are scanned again when next asked for, once however many tiles changed.
   * @param {number} tileX tile column
   * @param {number} tileY tile row
   */
  rebake(tileX, tileY) {
    if (!room) return;
    for (let chunkY = Math.floor((tileY - 1) / CHUNK); chunkY <= Math.floor((tileY + 1) / CHUNK); chunkY++) {
      for (let chunkX = Math.floor((tileX - 1) / CHUNK); chunkX <= Math.floor((tileX + 1) / CHUNK); chunkX++) {
        if (chunkX < 0 || chunkY < 0 || chunkX >= columns || chunkY >= rows) continue;
        bake(floor, chunkX, chunkY, 'floor');
        if (hasOver) bake(over, chunkX, chunkY, 'over');
      }
    }
    stale = true;
  },
  /**
   * The room the cache holds, or null.
   * @returns {{ id: string, region: string, width: number, height: number, tileAt: (tileX: number, tileY: number) => number } | null}
   *   the live room
   */
  get room() {
    return room;
  },
  /** Drops the room and every chunk. */
  clear() {
    room = null;
    floor = [];
    over = [];
    animated = [];
    tileLights = [];
    stale = false;
  },
  /**
   * Draws the chunks of one layer that touch the view.
   * @param {CanvasRenderingContext2D} ctx the context, with the world transform set
   * @param {{ x: number, y: number, width: number, height: number }} view the world rectangle in view
   * @param {'floor' | 'over'} which the layer
   */
  draw(ctx, view, which) {
    if (!room) return;
    const list = which === 'over' ? over : floor;
    if (which === 'over' && !hasOver) return;
    const x0 = Math.max(0, Math.floor(view.x / (CHUNK * TILE))),
      y0 = Math.max(0, Math.floor(view.y / (CHUNK * TILE)));
    const x1 = Math.min(columns - 1, Math.floor((view.x + view.width) / (CHUNK * TILE))),
      y1 = Math.min(rows - 1, Math.floor((view.y + view.height) / (CHUNK * TILE)));
    for (let chunkY = y0; chunkY <= y1; chunkY++) {
      for (let chunkX = x0; chunkX <= x1; chunkX++) {
        const chunk = list[chunkY * columns + chunkX];
        if (chunk) {
          ctx.drawImage(
            chunk,
            chunkX * CHUNK * TILE - PAD,
            chunkY * CHUNK * TILE - PAD,
            chunk.width / scale,
            chunk.height / scale,
          );
        }
      }
    }
  },
  /**
   * Draws layer 2: the tileset's drawAnimated for each animated tile in view, with the origin at the tile.
   * @param {CanvasRenderingContext2D} ctx the context, with the world transform set
   * @param {{ x: number, y: number, width: number, height: number }} view the world rectangle in view
   * @param {number} time cosmetic time, seconds
   */
  drawAnimated(ctx, view, time) {
    rescan();
    if (!animationIds || !animated.length || !set || !set.drawAnimated || !room) return; // build() set all three
    for (let i = 0; i < animated.length; i += 3) {
      const tileX = animated[i],
        tileY = animated[i + 1];
      const x = tileX * TILE,
        y = tileY * TILE;
      if (x + TILE < view.x || y + TILE < view.y || x > view.x + view.width || y > view.y + view.height) continue;
      ctx.save();
      ctx.translate(x, y);
      set.drawAnimated(ctx, room, tileX, tileY, animated[i + 2], time);
      ctx.restore();
    }
  },
  /**
   * The light a tile gives in the present tileset, or null.
   * @param {number} id the tile id
   * @returns {{ r: number, color: string, i?: number, flicker?: number } | null} the light
   */
  tileLight(id) {
    return set && set.tileLight ? set.tileLight(TILE_NAMES[id]) : null;
  },
  /** Merges the room's lit tiles into its tile lights. Run when the room is built and after a tile change. */
  scanLights() {
    tileLights = room ? clusterLights(room, TileCache.tileLight) : [];
  },
  /**
   * Hands the tile lights near the view to add (the renderer passes Lights.item), once a frame.
   * @param {{ x: number, y: number, width: number, height: number }} view the world rectangle in view
   * @param {(x: number, y: number, light: { r: number, color?: string, i?: number, flicker?: number }) => void} add
   *   receives each light
   */
  lights(view, add) {
    rescan();
    for (let i = 0; i < tileLights.length; i++) {
      const tileLight = tileLights[i],
        reach = tileLight.light.r;
      if (
        tileLight.x < view.x - reach ||
        tileLight.x > view.x + view.width + reach ||
        tileLight.y < view.y - reach ||
        tileLight.y > view.y + view.height + reach
      ) {
        continue;
      }
      add(tileLight.x, tileLight.y, tileLight.light);
    }
  },
  /** @testSeam */
  clusterLights, // exported for the unit tests
};
