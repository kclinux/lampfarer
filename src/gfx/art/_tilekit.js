// Tile kit. Shared by the five region tilesets in tilesets.js. Not a content file (leading _).
//
// How a tile is put together, so edges blend whatever the bake order:
//   - A tile paints its ground strictly inside its own 40 x 40 box (clipped). Whatever belongs to the
//     meeting of two tiles is painted by one of them, inside itself: a low tile (pit, water, lava)
//     paints its own banks; a floor2 tile paints its ragged rim over the plain floor; a ground tile
//     paints the shadow that the wall or pillar to its north or west drops on it.
//   - Tall things (pillars, the lip of a wall) overdraw upward and to the left only, where the bake
//     has already been. Their tops go to the `over` layer so the hero can stand behind them.
//   - The view is three-quarter: a wall with open ground to its south shows a front face.
import { TILE } from '../../core/const.js';
import { Paint } from '../paint.js';
import { TAU } from '../../core/mathx.js';

/** @typedef {ReturnType<typeof import('../../core/rng.js').makeRng>} RandomGenerator a tile's random generator */
/** @typedef {{ width: number, height: number, tileAt: (x: number, y: number) => number }} Grid the room being baked */
/** @typedef {Record<string, string>} Columns a tileset's named colors; each painter lists the names it reads */
/** @typedef {{ face: string, faceShadow: string, lip: string, rim: string, bit: string | null }} BankColumns a bank's colors */
/** @typedef {{ base: string, highlight: string, shadow: string, crack: string, glint: string | null }} RockColumns cave rock's colors */

export { TILE }; // tile size in px, from core/const.js, for the tilesets
/**
 * Tile ids, the same numbers as Tile in world/puzzle-core.js. The kit keeps its own short names for the tilesets.
 */
export const VOID = 0,
  WALL = 1,
  FLOOR = 2,
  FLOOR2 = 3,
  PIT = 4,
  WATER = 5,
  LAVA = 6,
  ICE = 7,
  BRIDGE = 8,
  PILLAR = 9;
/**
 * Px of wall top shown above a front face.
 */
export const CAP = 15;
const SHADOW_TONE = 'rgba(20,13,28,'; // the shadow tone of paint.js

/**
 * The tile id at (x, y), or `own` outside the room, so a tile at the edge blends as if the room went on.
 * @param {Grid} room the room being baked
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {number} own the id to use outside the room
 * @returns {number} the tile id
 */
export function tileOrOwn(room, x, y, own) {
  return x < 0 || y < 0 || x >= room.width || y >= room.height ? own : room.tileAt(x, y);
}
/**
 * True for tiles that cast shadows on their neighbors: void and wall.
 * @param {number} id tile id
 * @returns {boolean} whether it is void or wall
 */
export function solid(id) {
  return id === VOID || id === WALL;
}
/**
 * True for the low tiles that paint their own banks: pit, water and lava.
 * @param {number} id tile id
 * @returns {boolean} whether it is pit, water or lava
 */
export function low(id) {
  return id === PIT || id === WATER || id === LAVA;
}

// ---- small drawing helpers -------------------------------------------------------------------

/**
 * Fills a box with one color.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {string} color color
 * @param {number} x left
 * @param {number} y top
 * @param {number} width width
 * @param {number} height height
 */
export function fill(ctx, color, x, y, width, height) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, height);
}
/**
 * Strokes one straight line.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {string} color color
 * @param {number} lineWidth line width
 * @param {number} x0 start x
 * @param {number} y0 start y
 * @param {number} x1 end x
 * @param {number} y1 end y
 */
export function line(ctx, color, lineWidth, x0, y0, x1, y1) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}
/**
 * Fills an ellipse.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {string} color color
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} radiusX x radius
 * @param {number} [radiusY] y radius (default radiusX)
 * @param {number} [rotation] rotation, radians (default 0)
 */
export function dot(ctx, color, x, y, radiusX, radiusY, rotation) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, radiusX, radiusY === undefined ? radiusX : radiusY, rotation || 0, 0, TAU);
  ctx.fill();
}
/**
 * Soft blotches: flat, faint, overlapping. Gives a surface its uneven tone before the grain.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {RandomGenerator} rng the tile's generator
 * @param {number} count number of blotches
 * @param {string} light color of every other blotch
 * @param {string} dark color of the rest
 * @param {number} alpha opacity, 0 to 1
 */
export function blotches(ctx, rng, count, light, dark, alpha) {
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = alpha * (0.5 + rng.next() * 0.5);
    dot(
      ctx,
      i % 2 ? light : dark,
      rng.next() * TILE,
      rng.next() * TILE,
      5 + rng.next() * 9,
      3 + rng.next() * 6,
      rng.next() * 3,
    );
  }
  ctx.globalAlpha = 1;
}
/**
 * A blotch field that runs across tile borders: every tile owns `count` blotches placed by a hash of its position, and
 * a tile paints its own and those of its eight neighbors that reach in.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @param {number} salt mixed into the hash, so two fields in one room differ
 * @param {number} count blotches per tile
 * @param {string} light color of every other blotch
 * @param {string} dark color of the rest
 * @param {number} alpha opacity, 0 to 1
 */
export function field(ctx, tileX, tileY, salt, count, light, dark, alpha) {
  for (let offsetY = -1; offsetY <= 1; offsetY++) {
    for (let offsetX = -1; offsetX <= 1; offsetX++) {
      let hash = (Math.imul(tileX + offsetX + 977, 73856093) ^ Math.imul(tileY + offsetY + 131, 19349663) ^ salt) >>> 0;
      for (let i = 0; i < count; i++) {
        hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
        const x = offsetX * TILE + (hash / 4294967296) * TILE;
        hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
        const y = offsetY * TILE + (hash / 4294967296) * TILE;
        hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
        const radiusX = 7 + (hash / 4294967296) * 11;
        hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
        const radiusY = 4 + (hash / 4294967296) * 7;
        hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
        const value = hash / 4294967296;
        if (x + radiusX < 0 || x - radiusX > TILE || y + radiusX < 0 || y - radiusX > TILE) continue;
        ctx.globalAlpha = alpha * (0.45 + 0.55 * value);
        dot(ctx, (i + tileX + offsetX + tileY + offsetY) % 2 ? light : dark, x, y, radiusX, radiusY, value * 3);
      }
    }
  }
  ctx.globalAlpha = 1;
}
// grainTile's stand-in generator: it answers the stain and fine window positions from the tile's place in
// the room and passes every other draw to the tile's own rng.
let drawCount = 0,
  grainTileX = 0,
  grainTileY = 0;
/** @type {RandomGenerator | null} */
let grainRng = null;
const seamRng = {
  next() {
    const draw = drawCount++ % 4,
      layer = (drawCount - 1) >> 2;
    if (draw === 0) return (((((grainTileX + layer * 3) % 8) + 8) % 8) * TILE + 0.5) / 280;
    if (draw === 1) return (((((grainTileY + layer * 5) % 8) + 8) % 8) * TILE + 0.5) / 280;
    return grainRng ? grainRng.next() : 0; // grainTile sets grainRng before each use
  },
};
/**
 * Paint.grain for one tile, with the stains taken from the same place of the stamp that the tile has in the room, so
 * they run on across tile borders. (Paint.grain draws from its rng, per layer: the stain window x and y, then the fine
 * window x and y.)
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @param {RandomGenerator} rng the tile's generator
 * @param {number} [amount] grain amount, as for Paint.grain
 */
export function grainTile(ctx, tileX, tileY, rng, amount) {
  drawCount = 0;
  grainTileX = tileX;
  grainTileY = tileY;
  grainRng = rng;
  Paint.grain(ctx, 0, 0, TILE, TILE, seamRng, amount);
}
/**
 * A crack: a short broken line somewhere in the tile.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {RandomGenerator} rng the tile's generator
 * @param {string} color color
 * @param {number} lineWidth line width
 */
export function crack(ctx, rng, color, lineWidth) {
  let x = 4 + rng.next() * 32,
    y = 4 + rng.next() * 32,
    angle = rng.angle();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 0; i < 3; i++) {
    angle += (rng.next() - 0.5) * 1.6;
    x += Math.cos(angle) * (4 + rng.next() * 6);
    y += Math.sin(angle) * (4 + rng.next() * 6);
    ctx.lineTo(x, y);
  }
  ctx.stroke();
}

// ---- surfaces (each fills the 40 x 40 box; the caller clips) -----------------------------------

/**
 * Rounded flagstones, four to a tile, split off-center.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {RandomGenerator} rng the tile's generator
 * @param {Columns} colors the tileset's colors: { joint, base, variant, tint (three stone tones), highlight, shadow }
 */
export function flags(ctx, rng, colors) {
  fill(ctx, colors.joint, 0, 0, TILE, TILE);
  const startX = 15 + rng.integer(11),
    startY = 15 + rng.integer(11);
  for (let i = 0; i < 4; i++) {
    const x = i & 1 ? startX : 0,
      y = i & 2 ? startY : 0,
      width = i & 1 ? TILE - startX : startX,
      height = i & 2 ? TILE - startY : startY;
    const roll = rng.next();
    ctx.fillStyle = roll < 0.4 ? colors.base : roll < 0.75 ? colors.variant : colors.tint;
    Paint.roundedRect(ctx, x + 1.2, y + 1.2, width - 2.4, height - 2.4, 4.5);
    ctx.fill();
    ctx.globalAlpha = 0.5;
    fill(ctx, colors.highlight, x + 4, y + 2.2, width - 9, 1.2);
    fill(ctx, colors.highlight, x + 2.2, y + 4, 1.2, height - 9);
    fill(ctx, colors.shadow, x + 4, y + height - 3.4, width - 8, 1.3);
    fill(ctx, colors.shadow, x + width - 3.4, y + 4, 1.3, height - 8);
    ctx.globalAlpha = 1;
  }
}
/**
 * Big slabs spanning `span` tiles, laid in a running bond.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {RandomGenerator} rng the tile's generator
 * @param {Columns} colors the tileset's colors: { base, joint, highlight, shadow }
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @param {number} span slab size in tiles
 */
export function slabs(ctx, rng, colors, tileX, tileY, span) {
  fill(ctx, colors.base, 0, 0, TILE, TILE);
  blotches(ctx, rng, 3, colors.highlight, colors.shadow, 0.1);
  const row = Math.floor(tileY / span),
    off = row % 2 ? Math.floor(span / 2) : 0;
  if (tileY % span === 0) {
    fill(ctx, colors.joint, 0, 0, TILE, 2);
    ctx.globalAlpha = 0.45;
    fill(ctx, colors.highlight, 0, 2, TILE, 1.2);
    ctx.globalAlpha = 1;
  }
  if ((tileY + 1) % span === 0) {
    ctx.globalAlpha = 0.5;
    fill(ctx, colors.shadow, 0, TILE - 1.5, TILE, 1.5);
    ctx.globalAlpha = 1;
  }
  if ((tileX + off) % span === 0) {
    fill(ctx, colors.joint, 0, 0, 2, TILE);
    ctx.globalAlpha = 0.45;
    fill(ctx, colors.highlight, 2, 0, 1.2, TILE);
    ctx.globalAlpha = 1;
  }
  if ((tileX + off + 1) % span === 0) {
    ctx.globalAlpha = 0.5;
    fill(ctx, colors.shadow, TILE - 1.5, 0, 1.5, TILE);
    ctx.globalAlpha = 1;
  }
  if (rng.chance(0.3)) crack(ctx, rng, colors.joint, 1);
}
/**
 * Packed earth or moss: uneven tone, a pebble or two.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {RandomGenerator} rng the tile's generator
 * @param {Columns} colors the tileset's colors: { base, highlight, shadow, bit }
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 */
export function earth(ctx, rng, colors, tileX, tileY) {
  fill(ctx, colors.base, 0, 0, TILE, TILE);
  field(ctx, tileX, tileY, 11, 3, colors.highlight, colors.shadow, 0.2);
  const count = rng.integer(3);
  for (let i = 0; i < count; i++) {
    const x = 4 + rng.next() * 32,
      y = 4 + rng.next() * 32,
      radius = 1 + rng.next() * 1.6;
    dot(ctx, colors.shadow, x + 0.6, y + 0.8, radius + 0.5, radius * 0.8);
    dot(ctx, colors.bit, x, y, radius, radius * 0.75);
  }
}
/**
 * Grass: tone, then tufts of blades leaning with the light.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {RandomGenerator} rng the tile's generator
 * @param {Columns} colors the tileset's colors: { base, highlight, shadow, blade, bladeShadow, flower }
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 */
export function grass(ctx, rng, colors, tileX, tileY) {
  fill(ctx, colors.base, 0, 0, TILE, TILE);
  field(ctx, tileX, tileY, 23, 3, colors.highlight, colors.shadow, 0.24);
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 7; i++) {
    const x = 3 + rng.next() * 34,
      y = 6 + rng.next() * 31,
      height = 3 + rng.next() * 3.5;
    ctx.strokeStyle = i % 3 ? colors.blade : colors.bladeShadow;
    ctx.beginPath();
    ctx.moveTo(x - 2, y);
    ctx.lineTo(x - 3, y - height * 0.8);
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.5, y - height);
    ctx.moveTo(x + 2, y);
    ctx.lineTo(x + 3.5, y - height * 0.7);
    ctx.stroke();
  }
  if (colors.flower && rng.chance(0.35)) {
    const x = 6 + rng.next() * 28,
      y = 6 + rng.next() * 28;
    dot(ctx, colors.shadow, x + 0.5, y + 1, 1.9);
    dot(ctx, colors.flower, x, y, 1.5);
    dot(ctx, colors.flower, x + 4, y + 2.5, 1.1);
  }
}
/**
 * Cave rock: flat facets and cracks, a glint here and there.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {RandomGenerator} rng the tile's generator
 * @param {RockColumns} colors the tileset's colors: { base, highlight, shadow, crack, glint (null for none) }
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 */
export function rock(ctx, rng, colors, tileX, tileY) {
  fill(ctx, colors.base, 0, 0, TILE, TILE);
  field(ctx, tileX, tileY, 37, 2, colors.highlight, colors.shadow, 0.14);
  for (let i = 0; i < 3; i++) {
    const x = rng.next() * TILE,
      y = rng.next() * TILE,
      radius = 7 + rng.next() * 9,
      startAngle = rng.angle();
    ctx.globalAlpha = 0.16 + rng.next() * 0.12;
    ctx.fillStyle = i % 2 ? colors.highlight : colors.shadow;
    ctx.beginPath();
    for (let k = 0; k < 5; k++) {
      const angle = startAngle + k * 1.2566,
        pointRadius = radius * (0.6 + rng.next() * 0.5);
      ctx.lineTo(x + Math.cos(angle) * pointRadius, y + Math.sin(angle) * pointRadius * 0.7);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (rng.chance(0.45)) crack(ctx, rng, colors.crack, 1.1);
  if (colors.glint && rng.chance(0.4)) {
    const x = 5 + rng.next() * 30,
      y = 5 + rng.next() * 30;
    dot(ctx, colors.glint, x, y, 1.1);
    ctx.globalAlpha = 0.35;
    dot(ctx, colors.glint, x, y, 2.6);
    ctx.globalAlpha = 1;
  }
}
/**
 * Foundry plates: one beveled plate a tile, rivets in the corners.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {RandomGenerator} rng the tile's generator
 * @param {Columns} colors the tileset's colors: { base, joint, highlight, shadow, rivet }
 */
export function plates(ctx, rng, colors) {
  fill(ctx, colors.joint, 0, 0, TILE, TILE);
  ctx.fillStyle = colors.base;
  Paint.roundedRect(ctx, 1.2, 1.2, TILE - 2.4, TILE - 2.4, 2.5);
  ctx.fill();
  blotches(ctx, rng, 3, colors.highlight, colors.shadow, 0.13);
  ctx.globalAlpha = 0.55;
  fill(ctx, colors.highlight, 3, 2.4, TILE - 6, 1.3);
  fill(ctx, colors.highlight, 2.4, 3, 1.3, TILE - 6);
  fill(ctx, colors.shadow, 3, TILE - 3.8, TILE - 6, 1.5);
  fill(ctx, colors.shadow, TILE - 3.8, 3, 1.5, TILE - 6);
  ctx.globalAlpha = 1;
  for (let i = 0; i < 4; i++) {
    const x = i & 1 ? TILE - 6.5 : 6.5,
      y = i & 2 ? TILE - 6.5 : 6.5;
    dot(ctx, colors.shadow, x + 0.5, y + 0.7, 1.8);
    dot(ctx, colors.rivet, x, y, 1.4);
  }
  if (rng.chance(0.22)) crack(ctx, rng, colors.joint, 1);
}
/**
 * Small pavers in a running bond, two courses a tile.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {RandomGenerator} rng the tile's generator
 * @param {Columns} colors the tileset's colors: { joint, base, variant, tint, highlight, shadow }
 * @param {number} tileY tile row, which sets the bond's offset
 */
export function pavers(ctx, rng, colors, tileY) {
  fill(ctx, colors.joint, 0, 0, TILE, TILE);
  for (let row = 0; row < 4; row++) {
    const off = (row + tileY * 4) % 2 ? -10 : 0;
    for (let x = off; x < TILE; x += 20) {
      const roll = rng.next();
      ctx.fillStyle = roll < 0.4 ? colors.base : roll < 0.75 ? colors.variant : colors.tint;
      Paint.roundedRect(ctx, x + 0.8, row * 10 + 0.8, 18.4, 8.4, 2);
      ctx.fill();
      ctx.globalAlpha = 0.45;
      fill(ctx, colors.highlight, x + 2.5, row * 10 + 1.4, 14, 1);
      fill(ctx, colors.shadow, x + 2.5, row * 10 + 7.9, 15, 1.1);
      ctx.globalAlpha = 1;
    }
  }
}
/**
 * Planks in the box x0, y0, width, height.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {RandomGenerator} rng the tile's generator
 * @param {Record<'base' | 'variant' | 'joint' | 'highlight' | 'shadow', string>} colors the tileset's colors: { base, variant, joint, highlight, shadow }
 * @param {number} dir 0 = boards run east-west, 1 = north-south
 * @param {number} x0 box left
 * @param {number} y0 box top
 * @param {number} width box width
 * @param {number} height box height
 */
export function planks(ctx, rng, colors, dir, x0, y0, width, height) {
  const count = 4,
    along = dir ? height : width,
    across = dir ? width : height,
    bandWidth = across / count;
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = (i + rng.integer(2)) % 2 ? colors.base : colors.variant;
    if (dir) ctx.fillRect(x0 + i * bandWidth, y0, bandWidth, height);
    else ctx.fillRect(x0, y0 + i * bandWidth, width, bandWidth);
    ctx.globalAlpha = 0.5;
    if (dir) {
      fill(ctx, colors.joint, x0 + i * bandWidth, y0, 1.2, height);
      fill(ctx, colors.highlight, x0 + i * bandWidth + 1.2, y0, 1, height);
    } else {
      fill(ctx, colors.joint, x0, y0 + i * bandWidth, width, 1.2);
      fill(ctx, colors.highlight, x0, y0 + i * bandWidth + 1.2, width, 1);
    }
    ctx.globalAlpha = 1;
    // an end joint and a nail
    const offset = (0.25 + rng.next() * 0.5) * along;
    if (dir) {
      fill(ctx, colors.joint, x0 + i * bandWidth, y0 + offset, bandWidth, 1.2);
      dot(ctx, colors.shadow, x0 + i * bandWidth + bandWidth / 2, y0 + offset + 3.2, 0.9);
    } else {
      fill(ctx, colors.joint, x0 + offset, y0 + i * bandWidth, 1.2, bandWidth);
      dot(ctx, colors.shadow, x0 + offset + 3.2, y0 + i * bandWidth + bandWidth / 2, 0.9);
    }
  }
}
/**
 * Masonry courses for a wall face in the box x, y, width, height.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {RandomGenerator} rng the tile's generator
 * @param {Columns} colors the tileset's colors: { joint, base, variant, highlight, shadow }
 * @param {number} x box left
 * @param {number} y box top
 * @param {number} width box width
 * @param {number} height box height
 * @param {number} courseHeight course height
 * @param {number} fullBrickWidth brick width
 * @param {number} seed odd or even: which courses start half a brick in
 */
export function courses(ctx, rng, colors, x, y, width, height, courseHeight, fullBrickWidth, seed) {
  fill(ctx, colors.joint, x, y, width, height);
  let row = 0;
  for (let rowY = y; rowY < y + height - 0.5; rowY += courseHeight, row++) {
    const rowHeight = Math.min(courseHeight, y + height - rowY);
    for (
      let columnX = x - ((row + seed) % 2 ? fullBrickWidth / 2 : 0);
      columnX < x + width;
      columnX += fullBrickWidth
    ) {
      const brickLeft = Math.max(x, columnX),
        brickWidth = Math.min(x + width, columnX + fullBrickWidth) - brickLeft;
      if (brickWidth < 1) continue;
      ctx.fillStyle = rng.chance(0.5) ? colors.base : colors.variant;
      ctx.fillRect(brickLeft + 0.7, rowY + 0.7, brickWidth - 1.4, rowHeight - 1.4);
      ctx.globalAlpha = 0.5;
      fill(ctx, colors.highlight, brickLeft + 1.2, rowY + 0.9, brickWidth - 2.4, 1);
      fill(ctx, colors.shadow, brickLeft + 1.2, rowY + rowHeight - 1.9, brickWidth - 2.4, 1.1);
      ctx.globalAlpha = 1;
    }
  }
}

// ---- what tiles do to each other ---------------------------------------------------------------

/**
 * Shadow that a wall or pillar to the north, west or north-west drops on this tile. Three soft bands.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {Grid} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @param {number} own this tile's id, used for neighbors outside the room
 * @param {number} strength strength, 1 = standard
 */
export function castShadows(ctx, room, tileX, tileY, own, strength) {
  const north = tileOrOwn(room, tileX, tileY - 1, own),
    west = tileOrOwn(room, tileX - 1, tileY, own),
    northWest = tileOrOwn(room, tileX - 1, tileY - 1, own);
  const alpha = 0.115 * strength;
  ctx.fillStyle = SHADOW_TONE + alpha.toFixed(3) + ')';
  if (solid(north)) {
    ctx.fillRect(0, 0, TILE, 4);
    ctx.fillRect(0, 0, TILE, 9);
    ctx.fillRect(0, 0, TILE, 15);
  }
  if (solid(west)) {
    ctx.fillRect(0, 0, 3, TILE);
    ctx.fillRect(0, 0, 7, TILE);
    ctx.fillRect(0, 0, 12, TILE);
  }
  if (solid(northWest) && !solid(north) && !solid(west)) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(13, 0);
    ctx.lineTo(0, 13);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 8);
    ctx.closePath();
    ctx.fill();
  }
  // a pillar's soft shadow reaches into the tiles east and south of it
  if (west === PILLAR) Paint.shadow(ctx, -7, 32, 26, 12, 0.5 * strength);
  if (north === PILLAR) Paint.shadow(ctx, 26, -3, 24, 13, 0.42 * strength);
  if (northWest === PILLAR && north !== PILLAR && west !== PILLAR) Paint.shadow(ctx, -4, -1, 16, 10, 0.36 * strength);
}

/**
 * The ragged rim of a floor2 patch: a path that hugs the tile edge where the neighbor continues the patch and pulls
 * in where plain floor begins. The caller clips to it and paints the floor2 surface.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {Grid} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @param {RandomGenerator} rng the tile's generator
 * @param {number} inset how far the rim pulls in, px
 * @param {(id: number) => boolean} same whether a neighbor continues the patch
 * @returns {number} a 4-bit mask of the sides that pulled in (1 N, 2 E, 4 S, 8 W)
 */
export function patchPath(ctx, room, tileX, tileY, rng, inset, same) {
  const north = !same(tileOrOwn(room, tileX, tileY - 1, FLOOR2)),
    east = !same(tileOrOwn(room, tileX + 1, tileY, FLOOR2));
  const south = !same(tileOrOwn(room, tileX, tileY + 1, FLOOR2)),
    west = !same(tileOrOwn(room, tileX - 1, tileY, FLOOR2));
  const wobble = inset * 0.55;
  const left = west ? inset : 0,
    right = east ? TILE - inset : TILE,
    top = north ? inset : 0,
    bottom = south ? TILE - inset : TILE;
  ctx.beginPath();
  // top edge, left to right
  ctx.moveTo(north && west ? left + inset : left, top);
  if (north) {
    ctx.lineTo(13, top + (rng.next() - 0.5) * wobble * 2);
    ctx.lineTo(27, top + (rng.next() - 0.5) * wobble * 2);
  }
  ctx.lineTo(north && east ? right - inset : right, top);
  if (north && east) ctx.lineTo(right, top + inset);
  if (east) {
    ctx.lineTo(right + (rng.next() - 0.5) * wobble * 2, 13);
    ctx.lineTo(right + (rng.next() - 0.5) * wobble * 2, 27);
  }
  ctx.lineTo(right, south && east ? bottom - inset : bottom);
  if (south && east) ctx.lineTo(right - inset, bottom);
  if (south) {
    ctx.lineTo(27, bottom + (rng.next() - 0.5) * wobble * 2);
    ctx.lineTo(13, bottom + (rng.next() - 0.5) * wobble * 2);
  }
  ctx.lineTo(south && west ? left + inset : left, bottom);
  if (south && west) ctx.lineTo(left, bottom - inset);
  if (west) {
    ctx.lineTo(left + (rng.next() - 0.5) * wobble * 2, 27);
    ctx.lineTo(left + (rng.next() - 0.5) * wobble * 2, 13);
  }
  ctx.lineTo(left, north && west ? top + inset : top);
  ctx.closePath();
  return (north ? 1 : 0) | (east ? 2 : 0) | (south ? 4 : 0) | (west ? 8 : 0);
}

/**
 * Banks of a low tile (pit, water, lava), painted inside the low tile.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {Grid} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @param {number} own this tile's id
 * @param {RandomGenerator} rng the tile's generator
 * @param {BankColumns} colors the tileset's colors: { face (the cut bank), faceShadow, lip (top edge of the bank),
 *   rim, bit (pebbles in the bank, or null for none) }
 * @param {number} depth px of bank face under a north bank
 * @param {number} shade strength of the shadows the banks drop in, 1 = standard
 */
export function banks(ctx, room, tileX, tileY, own, rng, colors, depth, shade) {
  /**
   * Whether a neighbor carries this tile on: the same id, or a bridge over it.
   * @param {number} id the neighbor's tile id
   * @returns {boolean} true when it does
   */
  const same = (id) => id === own || id === BRIDGE;
  const north = tileOrOwn(room, tileX, tileY - 1, own),
    south = tileOrOwn(room, tileX, tileY + 1, own),
    west = tileOrOwn(room, tileX - 1, tileY, own),
    east = tileOrOwn(room, tileX + 1, tileY, own);
  const northWest = tileOrOwn(room, tileX - 1, tileY - 1, own),
    northEast = tileOrOwn(room, tileX + 1, tileY - 1, own);
  // The far bank: we look at its face.
  if (!same(north) && !solid(north)) {
    fill(ctx, colors.face, 0, 0, TILE, depth);
    ctx.globalAlpha = 0.55;
    for (let x = rng.next() * 9; x < TILE; x += 6 + rng.next() * 9) {
      fill(ctx, colors.faceShadow, x, 1.5, 1.3, depth * (0.5 + rng.next() * 0.5));
    }
    ctx.globalAlpha = 1;
    fill(ctx, colors.lip, 0, 0, TILE, 1.8);
    fill(ctx, colors.faceShadow, 0, depth - 1.6, TILE, 1.6);
    ctx.fillStyle = SHADOW_TONE + (0.2 * shade).toFixed(3) + ')';
    ctx.fillRect(0, depth, TILE, 4);
    ctx.fillRect(0, depth, TILE, 9);
  } else if (solid(north)) {
    ctx.fillStyle = SHADOW_TONE + (0.16 * shade).toFixed(3) + ')';
    ctx.fillRect(0, 0, TILE, 5);
    ctx.fillRect(0, 0, TILE, 11);
    ctx.fillRect(0, 0, TILE, 17);
  } else {
    // open water continues north, but a bank may end at this tile's upper corners
    if (!same(northWest) && !solid(northWest) && same(west)) {
      fill(ctx, colors.face, 0, 0, 3, depth);
    }
    if (!same(northEast) && !solid(northEast) && same(east)) {
      fill(ctx, colors.faceShadow, TILE - 2.5, 0, 2.5, depth);
    }
  }
  // The west bank drops a shadow in; the east and south banks show a lit rim.
  if (!same(west)) {
    fill(ctx, colors.faceShadow, 0, 0, 2.2, TILE);
    ctx.fillStyle = SHADOW_TONE + (0.15 * shade).toFixed(3) + ')';
    ctx.fillRect(2.2, 0, 4, TILE);
    ctx.fillRect(2.2, 0, 9, TILE);
  }
  if (!same(east) && !solid(east)) {
    fill(ctx, colors.faceShadow, TILE - 2.6, 0, 2.6, TILE);
    ctx.globalAlpha = 0.7;
    fill(ctx, colors.rim, TILE - 1.1, 0, 1.1, TILE);
    ctx.globalAlpha = 1;
  }
  if (!same(south) && !solid(south)) {
    fill(ctx, colors.faceShadow, 0, TILE - 2.8, TILE, 2.8);
    ctx.globalAlpha = 0.8;
    fill(ctx, colors.rim, 0, TILE - 1.2, TILE, 1.2);
    ctx.globalAlpha = 1;
  }
  // A few stones or tufts break the straight edges where the bank is soft ground.
  if (colors.bit) {
    if (!same(west) && !solid(west) && rng.chance(0.7)) {
      const y = 8 + rng.next() * 26;
      dot(ctx, colors.faceShadow, 2.2, y + 0.8, 3.6, 2.6);
      dot(ctx, colors.bit, 1.4, y, 3.2, 2.3);
    }
    if (!same(east) && !solid(east) && rng.chance(0.7)) {
      const y = 8 + rng.next() * 26;
      dot(ctx, colors.faceShadow, TILE - 1.4, y + 0.8, 3.6, 2.6);
      dot(ctx, colors.bit, TILE - 0.8, y, 3.2, 2.3);
    }
    if (!same(south) && !solid(south) && rng.chance(0.8)) {
      const x = 6 + rng.next() * 28;
      dot(ctx, colors.faceShadow, x, TILE - 1.2, 4.2, 2.6);
      dot(ctx, colors.bit, x - 0.5, TILE - 0.4, 3.8, 2.2);
    }
  }
}

/**
 * Which way a bridge runs.
 * @param {Grid} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @returns {number} 1 = you walk north-south (water east and west), 0 = east-west
 */
export function bridgeDir(room, tileX, tileY) {
  const north = tileOrOwn(room, tileX, tileY - 1, BRIDGE),
    south = tileOrOwn(room, tileX, tileY + 1, BRIDGE),
    west = tileOrOwn(room, tileX - 1, tileY, BRIDGE),
    east = tileOrOwn(room, tileX + 1, tileY, BRIDGE);
  const acrossX = (low(west) ? 1 : 0) + (low(east) ? 1 : 0),
    acrossY = (low(north) ? 1 : 0) + (low(south) ? 1 : 0);
  if (acrossX !== acrossY) return acrossX > acrossY ? 1 : 0;
  return north === BRIDGE || south === BRIDGE ? 1 : 0;
}
/**
 * The low tile a bridge crosses, read from its neighbors. Water when nothing says otherwise.
 * @param {Grid} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @returns {number} the tile id of pit, water or lava
 */
export function under(room, tileX, tileY) {
  for (let i = 0; i < 4; i++) {
    const id = tileOrOwn(
      room,
      tileX + (i === 0 ? -1 : i === 1 ? 1 : 0),
      tileY + (i === 2 ? -1 : i === 3 ? 1 : 0),
      BRIDGE,
    );
    if (low(id)) return id;
  }
  return WATER;
}
