// The five region tilesets. ARCHITECTURE 3.7, DESIGN 6.1 and 9. The shared way a tile is built
// is in _tilekit.js; this file holds what makes each region its own place:
//   hearthglade  warm cobbles and paved lanes, timber houses under slate roofs, autumn trees
//   thornwood    mossy earth and deep grass, overgrown ruin walls, great dusk-green trees
//   glimmerdeep  dark blue cave rock, crystal clusters, a frozen lake
//   cinderforge  riveted foundry plates, brass gratings over the glow, banded masonry, lava
//   hollow       monumental gray slabs with gloam in the cracks, rune-inlaid bands, broken columns
// Colors come from Palette.region(id) only. Lava is the Cinderforge accent and ice the Glimmerdeep
// detail in every region, so a hazard looks the same wherever it is met.
import { defineTileset, defineSprite } from '../../core/registry.js';
import { Rng } from '../../core/rng.js';
import { clamp, TAU } from '../../core/mathx.js';
import { Paint } from '../paint.js';
import { Palette } from '../palette.js';
import { Sprites } from '../sprites.js';
import {
  TILE,
  CAP,
  VOID,
  WALL,
  FLOOR,
  FLOOR2,
  PIT,
  WATER,
  LAVA,
  ICE,
  BRIDGE,
  PILLAR,
  tileOrOwn,
  solid,
  low,
  fill,
  line,
  dot,
  blotches,
  field,
  grainTile,
  crack,
  flags,
  slabs,
  earth,
  grass,
  rock,
  plates,
  pavers,
  planks,
  courses,
  castShadows,
  patchPath,
  banks,
  bridgeDir,
  under,
} from './_tilekit.js';

/** @typedef {import('./_tilekit.js').RandomGenerator} RandomGenerator */
/** @typedef {import('./_tilekit.js').Columns} Columns */
/** @typedef {import('./_tilekit.js').BankColumns} BankColumns */
/** @typedef {import('../tilecache.js').CacheRoom} CacheRoom */
/** @typedef {import('../tilecache.js').TileLight} TileLight */
/** @typedef {import('../tilecache.js').TilesetDefinition} TilesetDefinition */
/**
 * @typedef {ReturnType<typeof Palette.region>} RegionPalette a region's palette: base, dark, midtone, light, alternate,
 *   detail, accent
 */
/** @typedef {{ kind: string, color: string, variant?: number }} Shimmer the args of a gx:shimmer sprite (see its painter) */
/** @typedef {{ base: string, variant: string, joint: string, highlight: string, shadow: string, rivet?: undefined }} PlankDeck planks */
/** @typedef {{ base: string, highlight: string, shadow: string, rivet: string | null }} SlabDeck a slab, with or without rivets */
/**
 * The colors every region shares, made by common(): pit, lava and ice, their banks and rims, and lava's light and
 * shimmer. A region's own colors may replace any of them.
 * @typedef {Record<'pit' | 'lava' | 'lavaHot' | 'lavaMidtone' | 'lavaCrust' | 'lavaCrustHighlight' | 'ice' |
 *   'iceHighlight' | 'iceShadow' | 'iceLine' | 'iceDeep' | 'pitRim' | 'lavaGlow' | 'lavaSeam' | 'ground', string> & { bank: BankColumns,
 *   lavaBank: BankColumns, pitGlow: string | null, lavaLight: TileLight, shimmerLava: Shimmer, shimmerLava2: Shimmer,
 *   shimmerLava3: Shimmer }} Common
 */
/**
 * The colors the engine (tileset()) reads from every region's own.
 * @typedef {object} TileBase
 * @property {string} wallTopFlat the top of a wall where it stands over the ground behind it
 * @property {string} wallRim the lit rim of a wall's top
 * @property {string} wallLip the edge of a wall's top over its face
 * @property {string} water water
 * @property {string} waterDeep the deep blotches of water
 * @property {string} waterHighlight the light blotches of water
 * @property {Shimmer} shimmerWater the first of the three ripple shimmers on water
 * @property {Shimmer} shimmerWater2 the second
 * @property {Shimmer} shimmerWater3 the third
 * @property {PlankDeck | SlabDeck} deck a bridge's deck: planks for a theme with deck 'planks', else a slab
 * @property {string} [patchRim] the dark rim of a floor2 patch, for a theme with patch above 0
 */
/**
 * A region's colors as its painters get them: the shared ones under its own.
 * @template {TileBase} C
 * @typedef {Common & C} Kit
 */
/**
 * Paints the ground or a wall of one tile in a region's own way.
 * @template {TileBase} C
 * @typedef {(ctx: CanvasRenderingContext2D, colors: Kit<C>, rng: RandomGenerator, tileX: number, tileY: number, room: CacheRoom) => void}
 *   ThemePaint
 */
/**
 * What makes one region's tileset its own; tileset() turns it into the tileset. C is the region's own colors.
 * @template {TileBase} C
 * @typedef {object} Theme
 * @property {string} region the region id, for Palette.region
 * @property {number} patch how far a floor2 patch's rim pulls in, px (patchPath); 0: floor2 is painted whole
 * @property {(id: number) => boolean} [patchSame] whether a neighbor carries a floor2 patch on; isFloor2 when left out
 * @property {number} shade the strength of the shadows walls and pillars cast, 1 = standard
 * @property {number} grain the grain of the ground, as for Paint.grain
 * @property {number} grainWall the grain of walls
 * @property {number} overY how far below the tile's top a pillar reaches on the over layer, px
 * @property {'planks' | 'slab'} deck how a bridge's deck is built
 * @property {(palette: RegionPalette) => C} colors the region's own colors, made once from its palette
 * @property {ThemePaint<C>} floor paints a floor tile
 * @property {ThemePaint<C>} floor2 paints a floor2 tile
 * @property {ThemePaint<C>} wallTop paints the top of a wall
 * @property {ThemePaint<C>} wallFace paints the front face of a wall, under its top
 * @property {(ctx: CanvasRenderingContext2D, colors: Kit<C>, rng: RandomGenerator) => void} [waterBits] adds the
 *   region's own things on water
 * @property {(ctx: CanvasRenderingContext2D, colors: Kit<C>, rng: RandomGenerator, room: CacheRoom, tileX: number, tileY: number) =>
 *   void} pillar paints a whole pillar in tile space, on the floor layer and again on the over layer
 * @property {(ctx: CanvasRenderingContext2D, colors: Kit<C>, room: CacheRoom, tileX: number, tileY: number) => void} [block]
 *   paints a pillar tile of a 3 x 3 square of pillars or more: a stone base
 * @property {(name: string, colors: Kit<C>) => TileLight | null} [light] the light a tile of the region gives, other
 *   than lava's, or null
 */

const SHADOW_TONE = 'rgba(20,13,28,';
const darken = Paint.darken,
  lighten = Paint.lighten,
  mix = Paint.mix;

// ---- colors shared by every region ------------------------------------------------------------

/**
 * The colors every region shares, from its palette.
 * @param {RegionPalette} palette the region's palette
 * @returns {Common} the shared colors
 */
function common(palette) {
  const hot = Palette.region('cinderforge').accent,
    warm = Palette.region('cinderforge').detail,
    cold = Palette.region('glimmerdeep');
  return {
    bank: {
      face: darken(palette.base, 0.32),
      faceShadow: darken(palette.base, 0.58),
      lip: lighten(palette.base, 0.3),
      rim: lighten(palette.base, 0.2),
      bit: null,
    },
    pit: darken(palette.dark, 0.4),
    pitGlow: null,
    lava: mix(hot, palette.dark, 0.1),
    lavaHot: lighten(mix(hot, warm, 0.6), 0.3),
    lavaMidtone: mix(hot, warm, 0.4),
    lavaCrust: darken(hot, 0.74),
    lavaCrustHighlight: darken(hot, 0.5),
    lavaBank: {
      face: darken(hot, 0.62),
      faceShadow: darken(hot, 0.8),
      lip: mix(lighten(palette.base, 0.25), hot, 0.35),
      rim: mix(palette.base, hot, 0.5),
      bit: null,
    },
    lavaLight: { r: 96, color: lighten(hot, 0.2), i: 0.85 },
    ice: mix(cold.detail, cold.light, 0.4),
    iceHighlight: lighten(cold.detail, 0.55),
    iceShadow: mix(cold.detail, cold.midtone, 0.5),
    iceLine: lighten(cold.detail, 0.75),
    iceDeep: mix(cold.light, cold.midtone, 0.6),
    shimmerLava: { kind: 'l', color: lighten(mix(hot, warm, 0.6), 0.45) },
    shimmerLava2: { kind: 'm', color: mix(hot, warm, 0.5) },
    shimmerLava3: { kind: 'h', color: lighten(mix(hot, warm, 0.7), 0.4) },
    // the lit edge of ground over a pit (and the whole top of an islet), and the heat lava throws on the floor beside it
    pitRim: mix(palette.light, palette.accent, 0.3),
    lavaGlow: hot,
    lavaSeam: lighten(mix(hot, warm, 0.45), 0.08),
    ground: mix(palette.base, palette.midtone, 0.5),
  };
}

// ---- pillars -----------------------------------------------------------------------------------
// A pillar painter draws the whole thing in tile space. The engine draws it once on the floor layer
// and once more, clipped above `overY`, on the over layer. So everything wider than the tile or
// higher than its top must sit above overY, and it must not use the bake's rng.

// What the player must always see: a canopy never covers one of these (see tree()).
/** @type {Record<string, number>} object type to 1 */
const SEEN = {
  rune: 1,
  reset: 1,
  chest: 1,
  door: 1,
  exit: 1,
  plate: 1,
  switch: 1,
  sign: 1,
  tablet: 1,
  waystone: 1,
  receptor: 1,
  emitter: 1,
  mirror: 1,
  node: 1,
  block: 1,
  gate: 1,
  npc: 1,
  brazier: 1,
  torch: 1,
  pot: 1,
  moth: 1,
};
/**
 * Whether a tile holds an object the player must always see (SEEN).
 * @param {CacheRoom} room the room being baked; a stand-in without objects holds none
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @returns {boolean} true when one covers the tile
 */
function held(room, tileX, tileY) {
  const objects = room && room.objects;
  if (!objects) return false;
  for (let i = 0; i < objects.length; i++) {
    const worldObject = objects[i];
    if (
      SEEN[worldObject.type] === 1 &&
      tileX >= worldObject.tileX &&
      tileX < worldObject.tileX + worldObject.width &&
      tileY >= worldObject.tileY &&
      tileY < worldObject.tileY + worldObject.height
    ) {
      return true;
    }
  }
  return false;
}
/**
 * A pillar tile that is part of a full 3 x 3 square of pillars (or more): a stone base, not a clump of
 * single things. (Two rows of trees meeting in a corner make a 2 x 2: those stay trees.)
 * @param {CacheRoom} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @returns {boolean} true for a pillar tile inside such a square
 */
function inBlock(room, tileX, tileY) {
  for (let offsetY = -2; offsetY <= 0; offsetY++) {
    for (let offsetX = -2; offsetX <= 0; offsetX++) {
      let all = true;
      for (let j = 0; j < 3 && all; j++) {
        for (let i = 0; i < 3; i++) {
          if (tileOrOwn(room, tileX + offsetX + i, tileY + offsetY + j, FLOOR) !== PILLAR) {
            all = false;
            break;
          }
        }
      }
      if (all) return true;
    }
  }
  return false;
}

/**
 * A tree on a pillar tile: a full crown, or a narrow or squat one beside a thing the player must see.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {{ tree: Record<'trunk' | 'leafShadow' | 'leaf' | 'leafHighlight' | 'fleck' | 'bright', string> }} colors the region's colors
 * @param {RandomGenerator} rng the pillar's generator
 * @param {CacheRoom} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 */
function tree(ctx, colors, rng, room, tileX, tileY) {
  const tones = colors.tree;
  // With a thing to see on the tile behind it the tree is a squat one whose crown keeps to its own
  // tile; with one beside it (or behind and to one side) the crown is narrow. Otherwise it is full.
  const up = held(room, tileX, tileY - 1),
    side =
      up ||
      held(room, tileX - 1, tileY) ||
      held(room, tileX + 1, tileY) ||
      held(room, tileX - 1, tileY - 1) ||
      held(room, tileX + 1, tileY - 1);
  const scaleX = side ? 0.78 : 1,
    scaleY = up ? 0.5 : 1,
    shrink = up ? 0.76 : 1;
  Paint.shadow(ctx, 26, 36, 19 * scaleX, 7.5, 0.55);
  // trunk and root flare
  Paint.poly(ctx, [14, 37, 16.5, 22, 23.5, 22, 26, 37, 30, 38.5, 10, 38.5], tones.trunk, {
    shade: 0.3,
    highlight: 0.15,
    lineWidth: 1.6,
  });
  // canopy: the dark mass first, then clumps toward the light. x, y, rx, ry
  const clumps = [
    20, 6, 20, 14, 4, 9, 12, 10, 36, 9, 12, 10, 9, -3, 14, 11, 31, -4, 14, 11, 20, -9, 13, 8.5, 16, 6, 15, 10,
  ];
  for (let i = 0; i < clumps.length; i += 4) {
    const clump = i / 4,
      dx = (rng.next() - 0.5) * 4,
      dy = (rng.next() - 0.5) * 2;
    Paint.blob(
      ctx,
      20 + (clumps[i] + dx - 20) * scaleX,
      21 - (21 - clumps[i + 1] - dy) * scaleY,
      clumps[i + 2] * scaleX,
      clumps[i + 3] * shrink,
      clump < 3 ? tones.leafShadow : clump < 5 ? tones.leaf : tones.leafHighlight,
      { shade: 0.3, highlight: 0.16, lineWidth: 1.6 },
    );
  }
  // loose leaves catching the light, and a few of the region's bright ones
  for (let i = 0; i < 10; i++) {
    const x = 1 + rng.next() * 34,
      y = -13 + rng.next() * 28;
    dot(
      ctx,
      i < 7 ? tones.fleck : tones.bright,
      20 + (x - 20) * scaleX,
      21 - (21 - y) * scaleY,
      2.3,
      1.3,
      -0.6 + rng.next() * 0.8,
    );
  }
}

// Village green: a lawn around every tree and a verge of grass along every wall, painted over the
// cobbles. The shapes are made from world positions only, so they run on from tile to tile.
/**
 * How far a verge reaches in from its wall at one place along it.
 * @param {number} along world px along the wall
 * @param {number} seed the wall's own phase
 * @returns {number} the reach, px
 */
function wobble(along, seed) {
  return 11 + 2.6 * Math.sin(along * 0.19 + seed) + 1.8 * Math.sin(along * 0.071 + seed * 2.3);
}
/**
 * Adds the green's outline in this tile to a new path: lawns round trees and verges along walls.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {CacheRoom} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @param {number} grow px added to every reach
 * @returns {boolean} true when the tile has any green
 */
function vergePath(ctx, room, tileX, tileY, grow) {
  let any = false;
  ctx.beginPath();
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (tileOrOwn(room, tileX + dx, tileY + dy, FLOOR) !== PILLAR) continue;
      const cx = dx * TILE + 20,
        cy = dy * TILE + 25,
        radius = 41 + (((tileX + dx) * 7 + (tileY + dy) * 13) % 8) + grow;
      ctx.moveTo(cx + radius, cy);
      ctx.ellipse(cx, cy, radius, radius * 0.86, 0, 0, TAU);
      any = true;
    }
  }
  const north = solid(tileOrOwn(room, tileX, tileY - 1, FLOOR)),
    south = solid(tileOrOwn(room, tileX, tileY + 1, FLOOR)),
    west = solid(tileOrOwn(room, tileX - 1, tileY, FLOOR)),
    east = solid(tileOrOwn(room, tileX + 1, tileY, FLOOR));
  const tileLeft = tileX * TILE,
    tileTop = tileY * TILE;
  // every piece runs clockwise, so pieces that overlap add up instead of cutting holes
  if (north) {
    ctx.moveTo(-1, -1);
    ctx.lineTo(TILE + 1, -1);
    for (let x = TILE + 1; x >= -1; x -= 3) ctx.lineTo(x, wobble(tileLeft + x, tileY) + grow);
    ctx.closePath();
    any = true;
  }
  if (south) {
    ctx.moveTo(-1, TILE - wobble(tileLeft - 1, tileY + 4) * 0.8 - grow);
    for (let x = 2; x <= TILE + 1; x += 3) ctx.lineTo(x, TILE - wobble(tileLeft + x, tileY + 4) * 0.8 - grow);
    ctx.lineTo(TILE + 1, TILE + 1);
    ctx.lineTo(-1, TILE + 1);
    ctx.closePath();
    any = true;
  }
  if (west) {
    ctx.moveTo(-1, -1);
    for (let y = -1; y <= TILE + 1; y += 3) ctx.lineTo(wobble(tileTop + y, tileX + 2) + grow, y);
    ctx.lineTo(-1, TILE + 1);
    ctx.closePath();
    any = true;
  }
  if (east) {
    ctx.moveTo(TILE + 1, -1);
    ctx.lineTo(TILE + 1, TILE + 1);
    for (let y = TILE + 1; y >= -1; y -= 3) ctx.lineTo(TILE - wobble(tileTop + y, tileX + 7) * 0.8 - grow, y);
    ctx.closePath();
    any = true;
  }
  // a wall that only touches a corner: the two verges that meet there turn round it
  for (let i = 0; i < 4; i++) {
    const dx = i & 1 ? 1 : -1,
      dy = i & 2 ? 1 : -1;
    if ((dx < 0 ? west : east) || (dy < 0 ? north : south) || !solid(tileOrOwn(room, tileX + dx, tileY + dy, FLOOR))) {
      continue;
    }
    const cx = dx < 0 ? 0 : TILE,
      cy = dy < 0 ? 0 : TILE,
      radius = (dy < 0 ? wobble(tileLeft + cx, tileY) : wobble(tileLeft + cx, tileY + 4) * 0.8) + grow;
    ctx.moveTo(cx + radius, cy);
    ctx.arc(cx, cy, radius, 0, TAU);
    any = true;
  }
  return any;
}
/**
 * Paints the green on a floor tile: a dark edge, then grass inside it.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {CacheRoom} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @param {RandomGenerator} rng the tile's generator
 * @param {Columns} colors the green's colors: { rim } and those of grass()
 */
function verge(ctx, room, tileX, tileY, rng, colors) {
  if (!vergePath(ctx, room, tileX, tileY, 1.6)) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, TILE, TILE);
  ctx.clip();
  vergePath(ctx, room, tileX, tileY, 1.6);
  ctx.fillStyle = colors.rim;
  ctx.fill(); // the dark edge where grass meets stone
  vergePath(ctx, room, tileX, tileY, 0);
  ctx.clip();
  grass(ctx, rng, colors, tileX, tileY);
  ctx.restore();
}

/**
 * A crystal cluster on a pillar tile (Glimmerdeep).
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {{ crystal: Record<'base' | 'variant' | 'facet' | 'core' | 'rock' | 'glow', string> }} colors the region's colors
 * @param {RandomGenerator} rng the pillar's generator
 */
function crystal(ctx, colors, rng) {
  const tones = colors.crystal;
  Paint.shadow(ctx, 25, 36, 17, 6.5, 0.5);
  Paint.glow(ctx, 20, 16, 56, tones.glow, 0.3);
  // rubble at the foot
  Paint.blob(ctx, 12, 33, 8, 5, tones.rock, { shade: 0.3, highlight: 0.1, lineWidth: 1.5 });
  Paint.blob(ctx, 28, 34, 9, 5, tones.rock, { shade: 0.3, highlight: 0.1, lineWidth: 1.5 });
  const tall = rng.next() * 6,
    lean = (rng.next() - 0.5) * 5,
    pick = rng.integer(3);
  const toneA = pick === 2 ? tones.variant : tones.base,
    toneB = pick === 1 ? tones.variant : tones.base;
  // side shards, then the tall one
  Paint.poly(ctx, [5, 34, 4, 18, 9 + lean * 0.3, 10, 14, 19, 14, 34], toneB, {
    shade: 0.34,
    highlight: 0.3,
    lineWidth: 1.5,
  });
  Paint.poly(ctx, [26, 35, 26, 16, 31 - lean * 0.3, 6, 36, 17, 35, 35], toneA, {
    shade: 0.34,
    highlight: 0.3,
    lineWidth: 1.5,
  });
  Paint.poly(ctx, [12, 36, 12, 4 - tall, 19 + lean, -14 - tall, 26, 3 - tall, 27, 36], toneA, {
    shade: 0.3,
    highlight: 0.36,
    lineWidth: 1.6,
  });
  // the lit facet of each shard, and a hot core line
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = tones.facet;
  ctx.beginPath();
  ctx.moveTo(13.5, 33);
  ctx.lineTo(13.5, 5 - tall);
  ctx.lineTo(19 + lean, -11 - tall);
  ctx.lineTo(18, 33);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(27.2, 33);
  ctx.lineTo(27.2, 17);
  ctx.lineTo(31 - lean * 0.3, 9);
  ctx.lineTo(30, 33);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 0.9;
  line(ctx, tones.core, 1.2, 15.5, 2 - tall, 15.5, 24);
  ctx.globalAlpha = 1;
  dot(ctx, tones.core, 19 + lean, -9 - tall, 1.3);
}

/**
 * A column on a plinth. style 0 = banded forge stack (whole), 1 = broken hollow column.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {{ column: Record<'plinth' | 'shaft' | 'shaftHighlight' | 'shaftShadow' | 'band' | 'bandHighlight' | 'cap' |
 *   'mouth' | 'glow' | 'stain', string> }} colors the region's colors
 * @param {RandomGenerator} rng the pillar's generator
 * @param {number} style 0 or 1
 */
function column(ctx, colors, rng, style) {
  const tones = colors.column;
  const broken = style === 1 && rng.chance(0.45);
  const top = broken ? 2 + rng.integer(8) : -13;
  Paint.shadow(ctx, 26, 36, 18, 7, 0.55);
  if (tones.glow) Paint.glow(ctx, 20, 30, 34, tones.glow, 0.16);
  // plinth
  Paint.poly(ctx, [5, 38, 5, 30, 35, 30, 35, 38], tones.plinth, { shade: 0.3, highlight: 0.12, lineWidth: 1.6 });
  // shaft: a fill, a lit band on the left, a shade band on the right
  const x0 = 9,
    x1 = 31;
  ctx.fillStyle = Paint.outlineOf(tones.shaft);
  Paint.roundedRect(ctx, x0 - 1.5, top - 1.5, x1 - x0 + 3, 32 - top + 1.5, 3);
  ctx.fill();
  fill(ctx, tones.shaft, x0, top, x1 - x0, 31 - top);
  fill(ctx, tones.shaftHighlight, x0 + 2, top, 5, 31 - top);
  fill(ctx, tones.shaftShadow, x1 - 7, top, 7, 31 - top);
  ctx.globalAlpha = 0.5;
  fill(ctx, tones.shaftShadow, x1 - 11, top, 4, 31 - top);
  ctx.globalAlpha = 1;
  // flutes or bands
  if (style === 0) {
    for (let y = top + 6; y < 26; y += 13) {
      fill(ctx, Paint.outlineOf(tones.band), x0 - 1.5, y - 1, x1 - x0 + 3, 7);
      fill(ctx, tones.band, x0 - 0.5, y, x1 - x0 + 1, 5);
      fill(ctx, tones.bandHighlight, x0 + 1, y + 0.6, 8, 1.6);
      for (let x = x0 + 3; x < x1; x += 6) dot(ctx, tones.bandHighlight, x, y + 3.2, 0.9);
    }
  } else {
    ctx.globalAlpha = 0.5;
    for (let x = x0 + 7; x < x1 - 2; x += 5) fill(ctx, tones.shaftShadow, x, top + 2, 1.2, 28 - top);
    ctx.globalAlpha = 1;
    fill(ctx, tones.band, x0, 22, x1 - x0, 3);
    fill(ctx, tones.bandHighlight, x0 + 1, 22.4, 7, 1.1);
    if (rng.chance(0.6)) {
      ctx.globalAlpha = 0.6;
      line(ctx, tones.stain, 1.6, x0 + 6 + rng.next() * 10, top + 3, x0 + 4 + rng.next() * 14, 20);
      ctx.globalAlpha = 1;
    }
  }
  // capital, or the broken top
  if (broken) {
    Paint.poly(
      ctx,
      [
        x0 - 0.5,
        top + 3,
        x0 + 5,
        top - 3,
        x0 + 11,
        top + 2,
        x0 + 16,
        top - 4,
        x1 + 0.5,
        top + 1,
        x1 + 0.5,
        top + 6,
        x0 - 0.5,
        top + 6,
      ],
      tones.shaft,
      { shade: 0.25, highlight: 0.2, lineWidth: 1.5 },
    );
    Paint.blob(ctx, 33, 36, 4, 2.6, tones.shaft, { shade: 0.3, highlight: 0.1, lineWidth: 1.4 });
  } else {
    Paint.poly(ctx, [6, top + 3, 6, top - 3, 34, top - 3, 34, top + 3], tones.cap, {
      shade: 0.26,
      highlight: 0.2,
      lineWidth: 1.6,
    });
    if (style === 0) {
      Paint.blob(ctx, 20, top - 4, 9, 3.2, tones.mouth, { shade: 0.1, highlight: 0, lineWidth: 1.4 });
    }
  }
}

// ---- edges between kinds of ground ---------------------------------------------------------------

/**
 * A color with no alpha, for the far end of a gradient (fading to transparent black would dirty it).
 * @param {string} hex the color
 * @returns {string} the color at alpha 0
 */
function clear(hex) {
  return Paint.rgba(hex, 0);
}
const SIDE_X = [0, 1, 0, -1],
  SIDE_Y = [-1, 0, 1, 0]; // sides: 0 north, 1 east, 2 south, 3 west
/**
 * A band along one side of the tile, `depth` px deep, fading inward from `alpha` to nothing.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {number} side 0 north, 1 east, 2 south, 3 west
 * @param {number} depth px
 * @param {string} color the color
 * @param {number} alpha the opacity at the side
 */
function fade(ctx, side, depth, color, alpha) {
  const gradient =
    side === 0
      ? ctx.createLinearGradient(0, 0, 0, depth)
      : side === 2
        ? ctx.createLinearGradient(0, TILE, 0, TILE - depth)
        : side === 3
          ? ctx.createLinearGradient(0, 0, depth, 0)
          : ctx.createLinearGradient(TILE, 0, TILE - depth, 0);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, clear(color));
  ctx.globalAlpha = alpha;
  ctx.fillStyle = gradient;
  if (side === 0) ctx.fillRect(0, 0, TILE, depth);
  else if (side === 2) ctx.fillRect(0, TILE - depth, TILE, depth);
  else if (side === 3) ctx.fillRect(0, 0, depth, TILE);
  else ctx.fillRect(TILE - depth, 0, depth, TILE);
  ctx.globalAlpha = 1;
}
/**
 * A point `along` px along a side and `inward` px in from it, in tile space.
 * @param {number} side 0 north, 1 east, 2 south, 3 west
 * @param {number} along px along the side
 * @param {number} inward px in from it
 * @returns {number} the point's x
 */
function sideX(side, along, inward) {
  return side === 0 || side === 2 ? along : side === 3 ? inward : TILE - inward;
}
/**
 * The y of a point along a side; see sideX().
 * @param {number} side 0 north, 1 east, 2 south, 3 west
 * @param {number} along px along the side
 * @param {number} inward px in from it
 * @returns {number} the point's y
 */
function sideY(side, along, inward) {
  return side === 0 ? inward : side === 2 ? TILE - inward : along;
}
/**
 * A blob lying along a side: `radiusAlong` along it, `radiusAcross` across it.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {string} color the color
 * @param {number} side 0 north, 1 east, 2 south, 3 west
 * @param {number} along its center, px along the side
 * @param {number} inward its center, px in from the side
 * @param {number} radiusAlong its radius along the side
 * @param {number} radiusAcross its radius across it
 */
function lump(ctx, color, side, along, inward, radiusAlong, radiusAcross) {
  if (side === 0 || side === 2) {
    dot(ctx, color, sideX(side, along, inward), sideY(side, along, inward), radiusAlong, radiusAcross);
  } else dot(ctx, color, sideX(side, along, inward), sideY(side, along, inward), radiusAcross, radiusAlong);
}

/**
 * What walkable ground shows of the low or slippery tile next to it. Drawing only: nothing here moves an edge.
 * a pit: the edge you can fall from is lit (the region's own light, Glimmerdeep's crystals), and ground with
 * the pit on three or four sides, an islet, has its whole top lit, so where to stand or land reads at a glance;
 * lava: its heat on the floor beside it;   ice: frost blown out over the stone, so ice does not end in a ruler line.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {CacheRoom} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @param {number} id this tile's id
 * @param {RandomGenerator} rng the tile's generator
 * @param {Common} colors the region's colors
 */
function groundEdges(ctx, room, tileX, tileY, id, rng, colors) {
  let pits = 0;
  for (let i = 0; i < 4; i++) if (tileOrOwn(room, tileX + SIDE_X[i], tileY + SIDE_Y[i], id) === PIT) pits++;
  if (pits >= 3) {
    ctx.globalAlpha = 0.38;
    fill(ctx, colors.pitRim, 0, 0, TILE, TILE);
    ctx.globalAlpha = 1;
  }
  for (let i = 0; i < 4; i++) {
    const other = tileOrOwn(room, tileX + SIDE_X[i], tileY + SIDE_Y[i], id);
    if (other === PIT) {
      fade(ctx, i, 8, colors.pitRim, pits >= 3 ? 0.5 : 0.36);
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = colors.pitRim;
      if (i === 0) ctx.fillRect(0, 0, TILE, 1.7);
      else if (i === 2) ctx.fillRect(0, TILE - 1.7, TILE, 1.7);
      else if (i === 3) ctx.fillRect(0, 0, 1.7, TILE);
      else ctx.fillRect(TILE - 1.7, 0, 1.7, TILE);
      ctx.globalAlpha = 1;
    } else if (other === LAVA) {
      fade(ctx, i, 15, colors.lavaGlow, 0.3);
      fade(ctx, i, 5, colors.lavaGlow, 0.28);
    } else if (other === ICE && id !== ICE) {
      fade(ctx, i, 11, colors.iceHighlight, 0.4);
      for (let j = 0; j < 11; j++) {
        const reach = rng.next() * rng.next() * 9; // most of it against the ice, a little blown further
        ctx.globalAlpha = 0.75 - reach * 0.05;
        lump(
          ctx,
          colors.iceHighlight,
          i,
          rng.next() * TILE,
          reach,
          (1.6 + rng.next() * 3.2) * (1 - reach / 14),
          (1.1 + rng.next() * 2.2) * (1 - reach / 14),
        );
      }
      ctx.globalAlpha = 1;
    }
  }
}

/**
 * Lava cools where it meets ground: a dark, lumpy crust all along its rim, inside the tile (the hazard is
 * the whole tile, as before), with a bright seam where the crust gives way to the melt.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {CacheRoom} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @param {RandomGenerator} rng the tile's generator
 * @param {Common} colors the region's colors
 */
function lavaRim(ctx, room, tileX, tileY, rng, colors) {
  /**
   * Whether a neighbor carries the lava on: lava, or a bridge over it.
   * @param {number} tile the neighbor's tile id
   * @returns {boolean} true when it does
   */
  const open = (tile) => tile === LAVA || tile === BRIDGE;
  for (let i = 0; i < 4; i++) {
    const other = tileOrOwn(room, tileX + SIDE_X[i], tileY + SIDE_Y[i], LAVA);
    if (open(other)) continue;
    const base = i === 0 && !solid(other) ? 6 : 0; // under the far bank's face, which banks() has drawn
    // the bright seam first, then the crust over its outer part
    ctx.globalAlpha = 0.85;
    for (let along = -3; along < TILE + 3; along += 4 + rng.next() * 3) {
      lump(ctx, colors.lavaSeam, i, along, base + 5 + rng.next() * 3.6, 4 + rng.next() * 2, 2.4 + rng.next() * 1.2);
    }
    ctx.globalAlpha = 1;
    for (let along = -3; along < TILE + 3; along += 3.6 + rng.next() * 3.4) {
      const depth = 3.4 + rng.next() * 4.4,
        radiusAlong = 3.4 + rng.next() * 3;
      lump(ctx, colors.lavaCrust, i, along, base + depth * 0.45, radiusAlong, depth);
      if (rng.chance(0.5)) {
        ctx.globalAlpha = 0.55;
        lump(
          ctx,
          colors.lavaCrustHighlight,
          i,
          along - 0.6,
          base + depth * 0.5 - (i === 2 ? -0.8 : 0.8),
          radiusAlong * 0.5,
          0.8,
        );
        ctx.globalAlpha = 1;
      }
    }
    ctx.fillStyle = colors.lavaCrust;
    if (i === 0) ctx.fillRect(0, base, TILE, 2.4);
    else if (i === 2) ctx.fillRect(0, TILE - 2.4, TILE, 2.4);
    else if (i === 3) ctx.fillRect(0, 0, 2.4, TILE);
    else ctx.fillRect(TILE - 2.4, 0, 2.4, TILE);
  }
  // an inside corner of the pool: ground touches this tile at one corner only
  for (let i = 0; i < 4; i++) {
    const dx = i & 1 ? 1 : -1,
      dy = i & 2 ? 1 : -1;
    if (
      open(tileOrOwn(room, tileX + dx, tileY + dy, LAVA)) ||
      !open(tileOrOwn(room, tileX + dx, tileY, LAVA)) ||
      !open(tileOrOwn(room, tileX, tileY + dy, LAVA))
    ) {
      continue;
    }
    const x = dx > 0 ? TILE : 0,
      y = dy > 0 ? TILE : 0;
    ctx.globalAlpha = 0.85;
    dot(ctx, colors.lavaSeam, x, y, 9.5, 9);
    ctx.globalAlpha = 1;
    dot(ctx, colors.lavaCrust, x, y, 7.5, 7);
  }
}

/**
 * Ice keeps its square to the pixel (it is slippery to the tile's edge), but its rim is frost, not a line:
 * rime heaped unevenly along the edge, the ground showing through in a few bites, on every side where it meets ground.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {CacheRoom} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @param {RandomGenerator} rng the tile's generator
 * @param {Common} colors the region's colors
 */
function iceRim(ctx, room, tileX, tileY, rng, colors) {
  for (let i = 0; i < 4; i++) {
    const other = tileOrOwn(room, tileX + SIDE_X[i], tileY + SIDE_Y[i], ICE);
    if (other === ICE || solid(other)) continue;
    fade(ctx, i, 7, colors.iceHighlight, 0.45);
    // the sheet's edge is broken: the ground shows through in a few bites
    ctx.globalAlpha = 0.92;
    for (let j = 0; j < 4; j++) {
      lump(ctx, colors.ground, i, 2 + rng.next() * 36, 0, 2.6 + rng.next() * 3.6, 1.6 + rng.next() * 2.2);
    }
    // rime heaped along it, deeper in some places than others
    ctx.globalAlpha = 0.85;
    for (let along = -2; along < TILE + 2; along += 3 + rng.next() * 3.5) {
      lump(ctx, colors.iceHighlight, i, along, 0.8 + rng.next() * 3.4, 2.6 + rng.next() * 3.4, 1.5 + rng.next() * 2.4);
    }
    ctx.globalAlpha = 0.45;
    for (let j = 0; j < 3; j++) {
      lump(
        ctx,
        colors.iceHighlight,
        i,
        rng.next() * TILE,
        5 + rng.next() * 5,
        1.6 + rng.next() * 2,
        1 + rng.next() * 1.2,
      );
    }
    ctx.globalAlpha = 1;
  }
}

// ---- the engine --------------------------------------------------------------------------------

/**
 * A region's tileset from its theme: the engine that paints walls, low tiles, ice, bridges and edges the same way
 * in every region, and calls the theme for what is the region's own.
 * @template {TileBase} C
 * @param {Theme<C>} theme the region's theme
 * @returns {TilesetDefinition} the tileset, for defineTileset
 */
function tileset(theme) {
  /** @type {Kit<C> | null} */
  let cached = null;
  const themeColors = function () {
    if (cached !== null) return cached;
    const palette = Palette.region(theme.region);
    const made = Object.assign(common(palette), theme.colors(palette));
    cached = made;
    return made;
  };

  /**
   * A wall tile: the theme's top, its face where open ground lies to the south, and the edges that tie it in.
   * @param {CanvasRenderingContext2D} ctx the tile's context
   * @param {CacheRoom} room the room being baked
   * @param {number} tileX tile column
   * @param {number} tileY tile row
   * @param {RandomGenerator} rng the tile's generator
   * @param {Kit<C>} colors the region's colors
   */
  function wall(ctx, room, tileX, tileY, rng, colors) {
    const north = tileOrOwn(room, tileX, tileY - 1, WALL),
      south = tileOrOwn(room, tileX, tileY + 1, WALL),
      west = tileOrOwn(room, tileX - 1, tileY, WALL),
      east = tileOrOwn(room, tileX + 1, tileY, WALL);
    const face = !solid(south);
    theme.wallTop(ctx, colors, rng, tileX, tileY, room);
    if (face) {
      theme.wallFace(ctx, colors, rng, tileX, tileY, room);
      // the edge of the top, the shade it drops on the face, and the foot of the wall
      fill(ctx, colors.wallLip, 0, CAP - 2.4, TILE, 2.4);
      ctx.fillStyle = SHADOW_TONE + '0.16)';
      ctx.fillRect(0, CAP, TILE, 3);
      ctx.fillRect(0, CAP, TILE, 7);
      ctx.fillStyle = SHADOW_TONE + '0.2)';
      ctx.fillRect(0, TILE - 2.5, TILE, 2.5);
      ctx.fillRect(0, TILE - 5, TILE, 5);
      // where the wall turns a corner the face ends in a lit or a shaded edge
      const southWest = tileOrOwn(room, tileX - 1, tileY + 1, WALL),
        southEast = tileOrOwn(room, tileX + 1, tileY + 1, WALL);
      if (!solid(west)) {
        ctx.globalAlpha = 0.6;
        fill(ctx, colors.wallLip, 0, CAP, 1.6, TILE - CAP);
        ctx.globalAlpha = 1;
      } else if (solid(southWest)) {
        ctx.fillStyle = SHADOW_TONE + '0.14)';
        ctx.fillRect(0, CAP, 4, TILE - CAP);
        ctx.fillRect(0, CAP, 10, TILE - CAP);
      }
      if (!solid(east)) {
        ctx.fillStyle = SHADOW_TONE + '0.3)';
        ctx.fillRect(TILE - 2.2, CAP, 2.2, TILE - CAP);
      } else if (solid(southEast)) {
        ctx.fillStyle = SHADOW_TONE + '0.1)';
        ctx.fillRect(TILE - 5, CAP, 5, TILE - CAP);
      }
    }
    const height = face ? CAP - 2.4 : TILE;
    if (!solid(north)) {
      ctx.globalAlpha = 0.85;
      fill(ctx, colors.wallRim, 0, 0, TILE, 1.8);
      ctx.globalAlpha = 1;
    }
    if (!solid(west)) {
      ctx.globalAlpha = 0.7;
      fill(ctx, colors.wallRim, 0, 0, 1.8, height);
      ctx.globalAlpha = 1;
    }
    if (!solid(east)) {
      ctx.fillStyle = SHADOW_TONE + '0.32)';
      ctx.fillRect(TILE - 2.2, 0, 2.2, height);
    }
    // the room ends: the wall sinks into the dark
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    if (north === VOID) {
      ctx.fillRect(0, 0, TILE, 8);
      ctx.fillRect(0, 0, TILE, 17);
      ctx.fillRect(0, 0, TILE, 27);
    }
    if (south === VOID) {
      ctx.fillRect(0, TILE - 8, TILE, 8);
      ctx.fillRect(0, TILE - 17, TILE, 17);
      ctx.fillRect(0, TILE - 27, TILE, 27);
    }
    if (west === VOID) {
      ctx.fillRect(0, 0, 8, TILE);
      ctx.fillRect(0, 0, 17, TILE);
      ctx.fillRect(0, 0, 27, TILE);
    }
    if (east === VOID) {
      ctx.fillRect(TILE - 8, 0, 8, TILE);
      ctx.fillRect(TILE - 17, 0, 17, TILE);
      ctx.fillRect(TILE - 27, 0, 27, TILE);
    }
    grainTile(ctx, tileX, tileY, rng, theme.grainWall);
  }

  /**
   * A low tile: a pit, water or lava, with its own banks.
   * @param {CanvasRenderingContext2D} ctx the tile's context
   * @param {CacheRoom} room the room being baked
   * @param {number} tileX tile column
   * @param {number} tileY tile row
   * @param {number} id the tile's id: PIT, WATER or LAVA
   * @param {RandomGenerator} rng the tile's generator
   * @param {Kit<C>} colors the region's colors
   */
  function lowTile(ctx, room, tileX, tileY, id, rng, colors) {
    if (id === PIT) {
      fill(ctx, colors.pit, 0, 0, TILE, TILE);
      if (colors.pitGlow) {
        Paint.glow(
          ctx,
          8 + rng.next() * 24,
          22 + rng.next() * 14,
          34 + rng.next() * 14,
          colors.pitGlow,
          0.2 + rng.next() * 0.12,
        );
      }
      banks(ctx, room, tileX, tileY, id, rng, colors.bank, 17, 1.5);
      // the drop edge facing the viewer, under ground you can stand on: a lit lip and a face that catches a little of it
      const north = tileOrOwn(room, tileX, tileY - 1, PIT);
      if (north !== PIT && north !== BRIDGE && !solid(north)) {
        fade(ctx, 0, 12, colors.pitRim, 0.26);
        ctx.globalAlpha = 0.85;
        fill(ctx, colors.pitRim, 0, 0, TILE, 1.5);
        ctx.globalAlpha = 1;
      }
    } else if (id === WATER) {
      fill(ctx, colors.water, 0, 0, TILE, TILE);
      field(ctx, tileX, tileY, 51, 2, colors.waterHighlight, colors.waterDeep, 0.3);
      if (theme.waterBits) theme.waterBits(ctx, colors, rng);
      banks(ctx, room, tileX, tileY, id, rng, colors.bank, 7, 0.9);
    } else {
      fill(ctx, colors.lava, 0, 0, TILE, TILE);
      // slow bright currents, then plates of dark crust riding on them
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = 0.5;
        dot(
          ctx,
          i ? colors.lavaMidtone : colors.lavaHot,
          rng.next() * TILE,
          rng.next() * TILE,
          7 + rng.next() * 9,
          3 + rng.next() * 4,
          rng.next() * 3,
        );
      }
      ctx.globalAlpha = 1;
      const count = 2 + rng.integer(2);
      for (let i = 0; i < count; i++) {
        const x = 6 + rng.next() * 28,
          y = 8 + rng.next() * 26,
          radius = 4 + rng.next() * 6,
          startAngle = rng.angle();
        ctx.fillStyle = colors.lavaCrust;
        ctx.beginPath();
        for (let j = 0; j < 6; j++) {
          const angle = startAngle + j * 1.047,
            pointRadius = radius * (0.65 + rng.next() * 0.5);
          ctx.lineTo(x + Math.cos(angle) * pointRadius, y + Math.sin(angle) * pointRadius * 0.7);
        }
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 0.6;
        dot(ctx, colors.lavaCrustHighlight, x - radius * 0.2, y - radius * 0.2, radius * 0.4, radius * 0.22);
        ctx.globalAlpha = 1;
      }
      // brighter toward the middle of a pool
      let inner = 0;
      for (let i = 0; i < 4; i++) {
        const other = tileOrOwn(room, tileX + SIDE_X[i], tileY + SIDE_Y[i], LAVA);
        if (other === LAVA || other === BRIDGE) inner++;
      }
      Paint.glow(ctx, 20, 20, 26, colors.lavaHot, inner === 4 ? 0.34 : 0.2);
      banks(ctx, room, tileX, tileY, id, rng, colors.lavaBank, 6, 0.5);
      lavaRim(ctx, room, tileX, tileY, rng, colors);
    }
    grainTile(ctx, tileX, tileY, rng, 0.5);
  }

  /**
   * An ice tile, its sheen and cracks and its frost rim.
   * @param {CanvasRenderingContext2D} ctx the tile's context
   * @param {CacheRoom} room the room being baked
   * @param {number} tileX tile column
   * @param {number} tileY tile row
   * @param {RandomGenerator} rng the tile's generator
   * @param {Kit<C>} colors the region's colors
   */
  function ice(ctx, room, tileX, tileY, rng, colors) {
    fill(ctx, colors.ice, 0, 0, TILE, TILE);
    field(ctx, tileX, tileY, 67, 2, colors.iceHighlight, colors.iceDeep, 0.22);
    // sheen: pale bands lying along the light
    ctx.fillStyle = colors.iceHighlight;
    for (let i = 0; i < 2; i++) {
      const x = -8 + rng.next() * 34,
        width = 3 + rng.next() * 5;
      ctx.globalAlpha = 0.2 + rng.next() * 0.14;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + width, 0);
      ctx.lineTo(x + width + 22, TILE);
      ctx.lineTo(x + 22, TILE);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 0.75;
    if (rng.chance(0.55)) crack(ctx, rng, colors.iceLine, 1);
    if (rng.chance(0.3)) crack(ctx, rng, colors.iceShadow, 0.9);
    ctx.globalAlpha = 1;
    iceRim(ctx, room, tileX, tileY, rng, colors);
  }

  /**
   * A bridge tile: what it spans, then its deck of planks or a slab.
   * @param {CanvasRenderingContext2D} ctx the tile's context
   * @param {CacheRoom} room the room being baked
   * @param {number} tileX tile column
   * @param {number} tileY tile row
   * @param {RandomGenerator} rng the tile's generator
   * @param {Kit<C>} colors the region's colors
   */
  function bridge(ctx, room, tileX, tileY, rng, colors) {
    const below = under(room, tileX, tileY),
      dir = bridgeDir(room, tileX, tileY);
    fill(ctx, below === PIT ? colors.pit : below === LAVA ? colors.lava : colors.water, 0, 0, TILE, TILE);
    const west = low(tileOrOwn(room, tileX - 1, tileY, BRIDGE)),
      east = low(tileOrOwn(room, tileX + 1, tileY, BRIDGE)),
      north = low(tileOrOwn(room, tileX, tileY - 1, BRIDGE)),
      south = low(tileOrOwn(room, tileX, tileY + 1, BRIDGE));
    const x0 = west ? 3 : 0,
      y0 = north ? 3 : 0,
      x1 = east ? TILE - 3 : TILE,
      y1 = south ? TILE - 4 : TILE;
    // the shade under its east and south edges, then the deck
    ctx.fillStyle = SHADOW_TONE + '0.45)';
    if (east) ctx.fillRect(x1, y0 + 2, 3, y1 - y0);
    if (south) ctx.fillRect(x0 + 2, y1, x1 - x0, 4);
    fill(ctx, Paint.outlineOf(colors.deck.base), x0, y0, x1 - x0, y1 - y0);
    const deck = colors.deck; // a theme with deck 'planks' has plank colors, the joint between boards among them
    if (theme.deck === 'planks' && 'joint' in deck) {
      planks(ctx, rng, deck, dir ? 0 : 1, x0 + 1, y0 + 1, x1 - x0 - 2, y1 - y0 - 2);
    } else {
      ctx.fillStyle = colors.deck.base;
      Paint.roundedRect(ctx, x0 + 1.2, y0 + 1.2, x1 - x0 - 2.4, y1 - y0 - 2.4, 3);
      ctx.fill();
      blotches(ctx, rng, 3, colors.deck.highlight, colors.deck.shadow, 0.14);
      ctx.globalAlpha = 0.6;
      fill(ctx, colors.deck.highlight, x0 + 3, y0 + 2.2, x1 - x0 - 6, 1.4);
      fill(ctx, colors.deck.highlight, x0 + 2.2, y0 + 3, 1.4, y1 - y0 - 6);
      fill(ctx, colors.deck.shadow, x0 + 3, y1 - 3.8, x1 - x0 - 6, 1.6);
      fill(ctx, colors.deck.shadow, x1 - 3.8, y0 + 3, 1.6, y1 - y0 - 6);
      ctx.globalAlpha = 1;
      if (colors.deck.rivet) {
        for (let i = 0; i < 4; i++) dot(ctx, colors.deck.rivet, i & 1 ? x1 - 7 : x0 + 7, i & 2 ? y1 - 7 : y0 + 7, 1.5);
      }
      if (rng.chance(0.4)) crack(ctx, rng, colors.deck.shadow, 1);
    }
  }

  return {
    paintTile(ctx, room, tileX, tileY, id, rng) {
      const colors = themeColors();
      if (id === VOID) {
        fill(ctx, '#000000', 0, 0, TILE, TILE);
        return;
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, TILE, TILE);
      ctx.clip();
      if (id === WALL) wall(ctx, room, tileX, tileY, rng, colors);
      else if (low(id)) lowTile(ctx, room, tileX, tileY, id, rng, colors);
      else {
        if (id === ICE) ice(ctx, room, tileX, tileY, rng, colors);
        else if (id === BRIDGE) bridge(ctx, room, tileX, tileY, rng, colors);
        else if (id === FLOOR2) {
          if (theme.patch > 0) {
            theme.floor(ctx, colors, rng, tileX, tileY, room);
            ctx.save();
            patchPath(ctx, room, tileX, tileY, rng, theme.patch, theme.patchSame || isFloor2);
            if (colors.patchRim) ctx.strokeStyle = colors.patchRim; // every theme with a patch names its rim
            ctx.lineWidth = 2.4;
            ctx.lineJoin = 'round';
            ctx.stroke();
            ctx.clip();
            theme.floor2(ctx, colors, rng, tileX, tileY, room);
            ctx.restore();
          } else theme.floor2(ctx, colors, rng, tileX, tileY, room);
        } else theme.floor(ctx, colors, rng, tileX, tileY, room);
        castShadows(ctx, room, tileX, tileY, id, theme.shade);
        if (id !== BRIDGE) groundEdges(ctx, room, tileX, tileY, id, rng, colors);
        grainTile(ctx, tileX, tileY, rng, id === ICE ? 0.4 : theme.grain);
      }
      ctx.restore();
      if (id === PILLAR) {
        if (theme.block && inBlock(room, tileX, tileY)) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, TILE, TILE);
          ctx.clip();
          theme.block(ctx, colors, room, tileX, tileY);
          ctx.restore();
        } else {
          theme.pillar(
            ctx,
            colors,
            Rng.generator('gx:pillar:' + room.id + ':' + tileX + ':' + tileY),
            room,
            tileX,
            tileY,
          );
        }
      }
    },
    paintOver(ctx, room, tileX, tileY, id) {
      const colors = themeColors();
      if (id === PILLAR) {
        if (theme.block && inBlock(room, tileX, tileY)) return; // a stone base is all floor layer: what stands on it is never painted over
        ctx.save();
        ctx.beginPath();
        ctx.rect(-22, -24, TILE + 44, 24 + theme.overY);
        ctx.clip();
        theme.pillar(
          ctx,
          colors,
          Rng.generator('gx:pillar:' + room.id + ':' + tileX + ':' + tileY),
          room,
          tileX,
          tileY,
        );
        ctx.restore();
      } else if (id === WALL && tileY > 0) {
        // the lip of a wall stands a little over the ground behind it
        const north = room.tileAt(tileX, tileY - 1);
        if (!solid(north) && north !== PILLAR) {
          fill(ctx, colors.wallTopFlat, 0, -6, TILE, 6.5);
          ctx.globalAlpha = 0.85;
          fill(ctx, colors.wallRim, 0, -6, TILE, 1.8);
          ctx.globalAlpha = 1;
          if (!solid(tileOrOwn(room, tileX - 1, tileY, WALL))) {
            ctx.globalAlpha = 0.7;
            fill(ctx, colors.wallRim, 0, -6, 1.8, 6);
            ctx.globalAlpha = 1;
          }
          if (!solid(tileOrOwn(room, tileX + 1, tileY, WALL))) {
            ctx.fillStyle = SHADOW_TONE + '0.32)';
            ctx.fillRect(TILE - 2.2, -6, 2.2, 6);
          }
        }
      }
    },
    animated: ['water', 'lava'],
    drawAnimated(ctx, room, tileX, tileY, id, time) {
      const colors = themeColors(),
        phase = tileX * 1.7 + tileY * 2.3;
      const variant = (tileX + tileY * 2) % 3;
      const shadeA =
        id === LAVA
          ? colors.shimmerLava
          : variant === 0
            ? colors.shimmerWater
            : variant === 1
              ? colors.shimmerWater2
              : colors.shimmerWater3;
      const shadeB =
        id === LAVA
          ? colors.shimmerLava2
          : variant === 0
            ? colors.shimmerWater2
            : variant === 1
              ? colors.shimmerWater3
              : colors.shimmerWater;
      const speed = id === LAVA ? 1.7 : 1;
      Sprites.drawTransformed(
        ctx,
        Sprites.get('gx:shimmer', shadeA),
        20 + Math.sin(time * 0.7 * speed + phase) * 2.5,
        21,
        0,
        1,
        1,
        0.34 + 0.3 * Math.sin(time * 1.3 * speed + phase),
      );
      Sprites.drawTransformed(
        ctx,
        Sprites.get('gx:shimmer', shadeB),
        20 - Math.sin(time * 0.5 * speed + phase * 1.3) * 2.5,
        22,
        0,
        1,
        1,
        0.34 + 0.3 * Math.sin(time * 1.05 * speed + phase * 0.7 + 2.1),
      );
      if (id === LAVA) {
        Sprites.drawTransformed(
          ctx,
          Sprites.get('gx:shimmer', colors.shimmerLava3),
          20,
          20,
          0,
          1,
          1,
          0.3 + 0.22 * Math.sin(time * 0.9 + phase * 0.6),
        );
      } // the melt swells bright in the middle
    },
    tileLight(name) {
      const colors = themeColors();
      if (name === 'lava') return colors.lavaLight;
      return theme.light ? theme.light(name, colors) : null;
    },
  };
}
/**
 * Whether a neighbor carries a floor2 patch on, for patchPath: floor2, a wall or void, or a pillar.
 * @param {number} id the neighbor's tile id
 * @returns {boolean} true when it does
 */
function isFloor2(id) {
  return id === FLOOR2 || solid(id) || id === PILLAR;
}

// Moving light on water and lava: short soft strokes on a clear 40 x 40 sprite, kept clear of the
// tile's edges so banks stay still. k: 'w' ripples, 'l' bright lava seams, 'm' slow lava swell, 'h' the hot middle.
defineSprite(
  'gx:shimmer',
  /** @satisfies {import('../sprites.js').SpriteDefinition<{ kind: string, color: string }>} */ ({
    width: 40,
    height: 40,
    paint(ctx, width, height, args, rng) {
      ctx.lineCap = 'round';
      if (args.kind === 'w') {
        ctx.strokeStyle = args.color;
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 3; i++) {
          const radius = 4 + rng.next() * 6,
            x = 6 + radius + rng.next() * (28 - radius * 2),
            y = 14 + rng.next() * 20;
          ctx.globalAlpha = 0.3 + rng.next() * 0.45;
          ctx.beginPath();
          ctx.ellipse(x, y, radius, radius * 0.22, 0, Math.PI * 1.08, Math.PI * 1.92);
          ctx.stroke();
        }
      } else if (args.kind === 'h') {
        Paint.glow(ctx, 20, 20, 12, args.color, 0.9);
      } else if (args.kind === 'l') {
        ctx.strokeStyle = args.color;
        ctx.lineWidth = 1.8;
        for (let i = 0; i < 3; i++) {
          let x = 7 + rng.next() * 12,
            y = 12 + rng.next() * 22;
          ctx.globalAlpha = 0.6 + rng.next() * 0.4;
          ctx.beginPath();
          ctx.moveTo(x, y);
          for (let j = 0; j < 3; j++) {
            x += 4 + rng.next() * 5;
            y += (rng.next() - 0.5) * 7;
            ctx.lineTo(Math.min(34, x), clamp(y, 11, 35));
          }
          ctx.stroke();
        }
      } else {
        for (let i = 0; i < 3; i++) {
          ctx.globalAlpha = 0.35 + rng.next() * 0.3;
          dot(
            ctx,
            args.color,
            10 + rng.next() * 20,
            14 + rng.next() * 18,
            4 + rng.next() * 4,
            2 + rng.next() * 2.5,
            rng.next() * 3,
          );
        }
      }
      ctx.globalAlpha = 1;
    },
  }),
);

// ---- hearthglade -------------------------------------------------------------------------------

defineTileset(
  'hearthglade',
  tileset({
    region: 'hearthglade',
    patch: 3,
    shade: 1,
    grain: 1,
    grainWall: 0.8,
    overY: 23,
    deck: 'planks',
    colors(/** @type {RegionPalette} */ palette) {
      const plaster = mix(palette.light, palette.midtone, 0.22),
        timber = darken(palette.base, 0.42);
      const stone = mix(mix(palette.light, palette.alternate, 0.62), palette.base, 0.2),
        thornwood = Palette.region('thornwood'),
        green = mix(thornwood.midtone, palette.light, 0.14);
      return {
        // cobbles in a cool gray, so the warm things (hero, lantern light, brick path, timber, trees) stand out on them
        flag: {
          joint: darken(stone, 0.36),
          base: stone,
          variant: lighten(stone, 0.07),
          tint: mix(stone, palette.alternate, 0.22),
          highlight: lighten(stone, 0.24),
          shadow: darken(stone, 0.3),
        },
        green: {
          base: green,
          highlight: lighten(green, 0.16),
          shadow: darken(green, 0.22),
          blade: lighten(green, 0.3),
          bladeShadow: darken(green, 0.3),
          flower: palette.accent,
          rim: darken(green, 0.42),
        },
        pave: {
          joint: darken(palette.midtone, 0.52),
          base: palette.midtone,
          variant: lighten(palette.midtone, 0.1),
          tint: mix(palette.midtone, palette.detail, 0.3),
          highlight: lighten(palette.midtone, 0.35),
          shadow: darken(palette.midtone, 0.42),
        },
        patchRim: darken(palette.base, 0.5),
        roof: palette.alternate,
        roofB: darken(palette.alternate, 0.14),
        roofShadow: darken(palette.alternate, 0.45),
        roofHighlight: lighten(palette.alternate, 0.22),
        wallTopFlat: darken(palette.alternate, 0.1),
        wallRim: lighten(palette.alternate, 0.35),
        wallLip: darken(palette.alternate, 0.45),
        plaster,
        plasterShadow: darken(plaster, 0.16),
        plasterHighlight: lighten(plaster, 0.25),
        timber,
        timberHighlight: lighten(timber, 0.2),
        pane: palette.accent,
        paneHighlight: lighten(palette.accent, 0.45),
        brick: mix(palette.detail, palette.base, 0.3),
        // the village's lamps were lit from the Everwick: the hero's flame, dimmer and nearer its ember (docs/LOOK.md)
        lamp: darken(mix(Palette.hero.ember, Palette.hero.gold, 0.35), 0.1),
        lampHighlight: mix(Palette.hero.gold, Palette.hero.flame, 0.35),
        glass: mix(palette.alternate, palette.dark, 0.5),
        glassHighlight: lighten(palette.alternate, 0.3),
        ridge: lighten(palette.alternate, 0.3),
        ridgeHighlight: lighten(palette.alternate, 0.5),
        slateNew: mix(lighten(palette.alternate, 0.3), palette.light, 0.18),
        moss: mix(thornwood.midtone, palette.alternate, 0.45),
        shutter: mix(thornwood.midtone, palette.dark, 0.45),
        block: {
          base: mix(palette.light, stone, 0.42),
          highlight: lighten(mix(palette.light, stone, 0.42), 0.28),
          shadow: darken(mix(palette.light, stone, 0.42), 0.2),
          joint: darken(mix(palette.light, stone, 0.42), 0.4),
          face: darken(mix(palette.light, stone, 0.42), 0.3),
        },
        tree: {
          trunk: darken(palette.base, 0.2),
          leafShadow: mix(palette.detail, palette.dark, 0.38),
          leaf: mix(palette.detail, palette.midtone, 0.35),
          leafHighlight: mix(palette.midtone, palette.accent, 0.3),
          fleck: mix(palette.accent, palette.light, 0.4),
          bright: palette.detail,
        },
        water: mix(palette.alternate, palette.dark, 0.4),
        waterDeep: mix(palette.alternate, palette.dark, 0.68),
        waterHighlight: lighten(palette.alternate, 0.25),
        shimmerWater: { kind: 'w', color: lighten(palette.alternate, 0.6) },
        shimmerWater2: { kind: 'w', color: lighten(palette.alternate, 0.4), variant: 1 },
        shimmerWater3: { kind: 'w', color: lighten(palette.alternate, 0.4), variant: 2 },
        deck: {
          base: palette.midtone,
          variant: darken(palette.midtone, 0.13),
          joint: darken(palette.midtone, 0.58),
          highlight: lighten(palette.midtone, 0.3),
          shadow: darken(palette.midtone, 0.5),
        },
      };
    },
    floor(ctx, colors, rng, tileX, tileY, room) {
      flags(ctx, rng, colors.flag);
      verge(ctx, room, tileX, tileY, rng, colors.green);
    },
    floor2(ctx, colors, rng, tileX, tileY) {
      pavers(ctx, rng, colors.pave, tileY);
    },
    wallTop(ctx, colors, rng, tileX, tileY, room) {
      // slate shingles in four courses, each tile's courses offset from the next row's
      fill(ctx, colors.roofShadow, 0, 0, TILE, TILE);
      for (let row = 0; row < 4; row++) {
        const off = (row + tileY) % 2 ? -5 : 0;
        for (let x = off; x < TILE; x += 10) {
          ctx.fillStyle = rng.chance(0.55) ? colors.roof : colors.roofB;
          Paint.roundedRect(ctx, x + 0.6, row * 10 - 1, 8.8, 10, 2.6);
          ctx.fill();
          ctx.globalAlpha = 0.4;
          fill(ctx, colors.roofHighlight, x + 2, row * 10 + 0.2, 5.5, 1.1);
          ctx.globalAlpha = 1;
        }
      }
      field(ctx, tileX, tileY, 91, 2, colors.roofHighlight, colors.roofShadow, 0.16);
      roofBits(ctx, colors, room, tileX, tileY);
    },
    wallFace(ctx, colors, rng, tileX, tileY) {
      const y = CAP,
        height = TILE - CAP;
      fill(ctx, colors.plaster, 0, y, TILE, height);
      blotches(ctx, rng, 3, colors.plasterHighlight, colors.plasterShadow, 0.3);
      // a stone footing, a timber post every second tile, and a beam under the eave
      fill(ctx, colors.brick, 0, TILE - 7, TILE, 7);
      ctx.globalAlpha = 0.5;
      for (let x = (tileX % 2) * 6; x < TILE; x += 13) fill(ctx, colors.timber, x, TILE - 7, 1.2, 7);
      fill(ctx, colors.timber, 0, TILE - 7.6, TILE, 1.2);
      ctx.globalAlpha = 1;
      fill(ctx, colors.timber, 0, y, TILE, 3.4);
      fill(ctx, colors.timberHighlight, 0, y + 0.6, TILE, 1);
      if (tileX % 2 === 0) {
        fill(ctx, colors.timber, 0, y, 4, height - 7);
        fill(ctx, colors.timberHighlight, 0.6, y + 3, 1, height - 10);
      }
      // variant steps by 2 from one tile to the next along a wall, so no two neighbors are the same
      const variant = (tileX * 7 + tileY * 13) % 5;
      if (variant === 1) {
        // a window with a lamp behind it: the Everwick's flame burning low, and its glow on the plaster
        Paint.glow(ctx, 21.5, y + 12, 17, colors.lamp, 0.3);
        fill(ctx, colors.timber, 13, y + 6, 17, 12);
        fill(ctx, colors.lamp, 14.5, y + 7.5, 14, 9);
        ctx.globalAlpha = 0.8;
        fill(ctx, colors.lampHighlight, 15.5, y + 11, 5, 5.5);
        ctx.globalAlpha = 0.45;
        fill(ctx, colors.lampHighlight, 22.2, y + 12.6, 5.3, 3.9);
        ctx.globalAlpha = 1;
        fill(ctx, colors.timber, 20.8, y + 7.5, 1.4, 9);
        fill(ctx, colors.timber, 14.5, y + 11.4, 14, 1.2);
        if (tileX % 3 === 0) {
          fill(ctx, colors.timber, 12, y + 18, 19, 2.6);
          for (let i = 0; i < 5; i++) dot(ctx, i % 2 ? colors.shutter : colors.pane, 14 + i * 3.8, y + 17.6, 1.7, 1.4);
        } // a flower box
      } else if (variant === 3) {
        // an unlit window, one shutter swung open
        fill(ctx, colors.timber, 13, y + 6, 17, 12);
        fill(ctx, colors.glass, 14.5, y + 7.5, 14, 9);
        ctx.globalAlpha = 0.35;
        fill(ctx, colors.glassHighlight, 15.2, y + 8.2, 2, 7.6);
        fill(ctx, colors.glassHighlight, 18, y + 8.2, 1, 7.6);
        ctx.globalAlpha = 1;
        fill(ctx, colors.timber, 20.8, y + 7.5, 1.4, 9);
        fill(ctx, colors.timber, 14.5, y + 11.4, 14, 1.2);
        const shutterX = (tileX + tileY) % 2 ? 30.5 : 7;
        fill(ctx, colors.timber, shutterX - 0.6, y + 5.6, 6.7, 12.8);
        fill(ctx, colors.shutter, shutterX, y + 6.2, 5.5, 11.6);
        ctx.globalAlpha = 0.5;
        for (let i = 0; i < 4; i++) fill(ctx, colors.timber, shutterX + 0.6, y + 8 + i * 2.6, 4.3, 0.8);
        ctx.globalAlpha = 1;
      } else if (variant === 2) {
        ctx.globalAlpha = 0.8;
        line(ctx, colors.timber, 2.6, 6, y + 4, 34, TILE - 9);
        ctx.globalAlpha = 1;
      } else if (variant === 4 && tileX % 2) {
        ctx.globalAlpha = 0.8;
        line(ctx, colors.timber, 2.6, 34, y + 4, 6, TILE - 9);
        ctx.globalAlpha = 1;
      }
    },
    pillar(ctx, colors, rng, room, tileX, tileY) {
      tree(ctx, colors, rng, room, tileX, tileY);
    },
    // The Great Lantern's base (hg_01) is a block of pillar tiles: dressed stone with a flat top, one
    // base however many tiles. Lit rim to the north and west, shade to the east, a front face to the south.
    block(ctx, colors, room, tileX, tileY) {
      const tones = colors.block,
        pillarId = PILLAR;
      const north = tileOrOwn(room, tileX, tileY - 1, FLOOR) === pillarId,
        south = tileOrOwn(room, tileX, tileY + 1, FLOOR) === pillarId,
        west = tileOrOwn(room, tileX - 1, tileY, FLOOR) === pillarId,
        east = tileOrOwn(room, tileX + 1, tileY, FLOOR) === pillarId;
      const rng = Rng.generator('gx:block:' + room.id + ':' + tileX + ':' + tileY);
      fill(ctx, tones.base, 0, 0, TILE, TILE);
      blotches(ctx, rng, 3, tones.highlight, tones.shadow, 0.12);
      // the joints between the dressed blocks: fine, so the base reads as one
      ctx.globalAlpha = 0.4;
      if (east) fill(ctx, tones.joint, TILE - 1, 0, 1, TILE);
      if (south) fill(ctx, tones.joint, 0, TILE - 1, TILE, 1);
      if ((tileX + tileY) % 2) fill(ctx, tones.joint, 19.5, south ? 0 : 0, 1, south ? TILE : TILE - 9);
      ctx.globalAlpha = 1;
      if (!north) {
        fill(ctx, tones.highlight, 0, 0, TILE, 2.2);
        ctx.globalAlpha = 0.5;
        fill(ctx, tones.joint, 0, 4.6, TILE, 0.9);
        ctx.globalAlpha = 1;
      }
      if (!west) {
        fill(ctx, tones.highlight, 0, 0, 2.2, TILE);
        ctx.globalAlpha = 0.5;
        fill(ctx, tones.joint, 4.6, north ? 0 : 4.6, 0.9, TILE);
        ctx.globalAlpha = 1;
      }
      if (!east) {
        fill(ctx, tones.shadow, TILE - 3, 0, 3, TILE);
        fill(ctx, tones.joint, TILE - 1.2, 0, 1.2, TILE);
      }
      if (!south) {
        // the front face: a molded lip, the face in shade, a dark foot
        fill(ctx, tones.face, 0, TILE - 9, TILE, 9);
        fill(ctx, tones.highlight, 0, TILE - 10.4, TILE, 1.6);
        ctx.globalAlpha = 0.6;
        fill(ctx, tones.joint, 0, TILE - 8.8, TILE, 1);
        ctx.globalAlpha = 1;
        fill(ctx, tones.joint, 0, TILE - 1.6, TILE, 1.6);
        if (!west) fill(ctx, tones.highlight, 0, TILE - 9, 1.6, 7.4);
        if (!east) fill(ctx, tones.joint, TILE - 1.6, TILE - 9, 1.6, 9);
      }
    },
  }),
);

// Roof furniture (Hearthglade). Every roof gets a ridge along its middle with a lit and a shaded
// pitch; variant = (tileX + 2 tileY) mod 5 differs between any two tiles that touch, and picks the small things:
// newer slates, a missing one, moss. Chimneys and dormers sit on a sparser grid, well inside a roof.
/**
 * Whether a tile is roof: a wall or void inside the room.
 * @param {import('./_tilekit.js').Grid} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @returns {boolean} true for roof
 */
function roofTile(room, tileX, tileY) {
  return tileX >= 0 && tileY >= 0 && tileX < room.width && tileY < room.height && solid(room.tileAt(tileX, tileY));
}
/**
 * How many roof tiles run on from a tile, north or south, up to 12.
 * @param {import('./_tilekit.js').Grid} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @param {number} dy -1 north, 1 south
 * @returns {number} the count
 */
function roofSpan(room, tileX, tileY, dy) {
  let count = 0;
  while (count < 12 && roofTile(room, tileX, tileY + (count + 1) * dy)) count++;
  return count;
}
/**
 * Whether a roof tile is on its roof's ridge: in a row, about halfway between the roof's north and south ends.
 * @param {import('./_tilekit.js').Grid} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 * @returns {boolean} true on the ridge
 */
function isRidge(room, tileX, tileY) {
  if (!roofTile(room, tileX, tileY) || !(roofTile(room, tileX - 1, tileY) || roofTile(room, tileX + 1, tileY))) {
    return false;
  }
  const up = roofSpan(room, tileX, tileY, -1),
    below = roofSpan(room, tileX, tileY, 1);
  return up + below >= 2 && below >= 1 && (up === below || up === below + 1);
}
/**
 * The roof furniture of one tile: its pitch, the ridge, a chimney or a dormer, newer slates, moss or a gap.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {Record<'roofShadow' | 'roofHighlight' | 'roofB' | 'ridge' | 'ridgeHighlight' | 'brick' | 'timber' | 'plaster'
 *   | 'plasterHighlight' | 'plasterShadow' | 'lamp' | 'lampHighlight' | 'glass' | 'slateNew' | 'moss', string>} colors
 *   the region's colors
 * @param {import('./_tilekit.js').Grid} room the room being baked
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 */
function roofBits(ctx, colors, room, tileX, tileY) {
  const up = roofSpan(room, tileX, tileY, -1),
    below = roofSpan(room, tileX, tileY, 1);
  const ridge = isRidge(room, tileX, tileY),
    pitched = up + below >= 2;
  // the two pitches: the north one catches the light, the south one is in shade
  if (pitched && !ridge) {
    ctx.globalAlpha = up > below ? 0.13 : 0.08;
    fill(ctx, up > below ? colors.roofShadow : colors.roofHighlight, 0, 0, TILE, TILE);
    ctx.globalAlpha = 1;
  }
  const inside =
    roofTile(room, tileX, tileY - 1) &&
    roofTile(room, tileX, tileY + 1) &&
    roofTile(room, tileX - 1, tileY) &&
    roofTile(room, tileX + 1, tileY);
  if (ridge) {
    ctx.globalAlpha = 0.08;
    fill(ctx, colors.roofHighlight, 0, 0, TILE, 17);
    ctx.globalAlpha = 0.13;
    fill(ctx, colors.roofShadow, 0, 23, TILE, 17);
    ctx.globalAlpha = 1;
    const leftRidge = isRidge(room, tileX - 1, tileY),
      rightRidge = isRidge(room, tileX + 1, tileY),
      x0 = leftRidge ? 0 : 6,
      x1 = rightRidge ? TILE : TILE - 6;
    fill(ctx, colors.roofShadow, x0, 21.5, x1 - x0, 3.2);
    for (let x = x0; x < x1 - 1; x += 10) {
      const width = Math.min(9.4, x1 - x);
      ctx.fillStyle = colors.ridge;
      Paint.roundedRect(ctx, x + 0.3, 15.6, width, 6.6, 2.2);
      ctx.fill();
      ctx.globalAlpha = 0.7;
      fill(ctx, colors.ridgeHighlight, x + 1.6, 16.6, width - 3.4, 1.3);
      ctx.globalAlpha = 1;
    }
    // where the ridge ends, the hips run down to the corners
    ctx.globalAlpha = 0.55;
    ctx.lineCap = 'round';
    if (!leftRidge) {
      line(ctx, colors.ridge, 2, 6, 19, 0, 8);
      line(ctx, colors.roofShadow, 2, 6, 20, 0, 31);
    }
    if (!rightRidge) {
      line(ctx, colors.ridge, 2, TILE - 6, 19, TILE, 8);
      line(ctx, colors.roofShadow, 2, TILE - 6, 20, TILE, 31);
    }
    ctx.globalAlpha = 1;
    return;
  }
  const variant = (tileX + 2 * tileY) % 5,
    hash = (tileX * 31 + tileY * 17) % 13;
  if (inside && hash === 0) {
    // a chimney: brick with a dark flue, or a clay pot on a stone base
    Paint.shadow(ctx, 25, 27, 13, 6, 0.4);
    if ((tileX + tileY) % 2) {
      Paint.poly(ctx, [12, 26, 12, 10, 27, 10, 27, 26], colors.brick, { shade: 0.3, highlight: 0.15, lineWidth: 1.6 });
      fill(ctx, colors.timber, 14.5, 12, 10, 5);
      ctx.globalAlpha = 0.5;
      fill(ctx, colors.plasterHighlight, 12.8, 10.8, 13.4, 1.2);
      ctx.globalAlpha = 1;
    } else {
      Paint.poly(ctx, [11, 27, 11, 16, 28, 16, 28, 27], colors.plasterShadow, {
        shade: 0.3,
        highlight: 0.15,
        lineWidth: 1.6,
      });
      Paint.blob(ctx, 19.5, 13, 5.2, 4.6, colors.brick, { shade: 0.3, highlight: 0.2, lineWidth: 1.5 });
      dot(ctx, colors.timber, 19.5, 11.6, 2.9, 1.9);
    }
  } else if (inside && pitched && up > below && (tileX * 13 + tileY * 29) % 11 === 4) {
    // a dormer on the south pitch: a small gable, its window lit on some
    Paint.shadow(ctx, 23, 30, 13, 5, 0.35);
    fill(ctx, colors.timber, 9, 15, 22, 15);
    fill(ctx, colors.plaster, 10.4, 16.4, 19.2, 12.6);
    const lit = (tileX + tileY) % 3 !== 0;
    fill(ctx, colors.timber, 14.4, 18.6, 11.2, 9.4);
    fill(ctx, lit ? colors.lamp : colors.glass, 15.6, 19.8, 8.8, 7);
    if (lit) {
      ctx.globalAlpha = 0.75;
      fill(ctx, colors.lampHighlight, 16.4, 22.6, 3, 4.2);
      ctx.globalAlpha = 1;
    }
    fill(ctx, colors.timber, 19.4, 19.8, 1.2, 7);
    Paint.poly(ctx, [6, 17.5, 20, 5, 34, 17.5, 31, 19.5, 20, 9.6, 9, 19.5], colors.roofB, {
      shade: 0.3,
      highlight: 0.2,
      lineWidth: 1.5,
    });
  } else if (variant === 1 && (tileX * 5 + tileY * 3) % 3 !== 0) {
    // a patch of newer slates: one, two or three, never the same patch twice running
    const shift = (tileX * 3 + tileY) % 2 ? 10 : 0,
      count = 1 + ((tileX + tileY * 2) % 3),
      rowShift = tileY % 2 ? -5 : 0;
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = colors.slateNew;
    Paint.roundedRect(ctx, 10.6 + shift + rowShift, 9, 8.8, 10, 2.6);
    ctx.fill();
    if (count > 1) {
      Paint.roundedRect(ctx, 15.6 + shift - rowShift - 5, 19, 8.8, 10, 2.6);
      ctx.fill();
    }
    if (count > 2) {
      Paint.roundedRect(ctx, 20.6 + shift + rowShift, 9, 8.8, 10, 2.6);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (variant === 3) {
    // moss in the laps
    ctx.globalAlpha = 0.6;
    const shift = ((tileX + tileY * 3) % 3) * 7;
    dot(ctx, colors.moss, 8 + shift, 19.6, 4.6, 1.7);
    dot(ctx, colors.moss, 15 + shift, 29.4, 3.4, 1.4);
    dot(ctx, colors.moss, 21 + shift * 0.5, 9.8, 2.6, 1.2);
    ctx.globalAlpha = 1;
  } else if (variant === 4 && (tileX + tileY) % 2) {
    // a slate gone: the batten shows
    const shift = ((tileX * 5 + tileY) % 3) * 8;
    fill(ctx, colors.roofShadow, 6.2 + shift, 19.4, 8.4, 9.2);
    ctx.globalAlpha = 0.7;
    fill(ctx, colors.timber, 6.2 + shift, 22.4, 8.4, 1.6);
    ctx.globalAlpha = 1;
  }
}

// ---- thornwood ---------------------------------------------------------------------------------

defineTileset(
  'thornwood',
  tileset({
    region: 'thornwood',
    patch: 5,
    shade: 1.15,
    grain: 1.2,
    grainWall: 1.2,
    overY: 23,
    deck: 'planks',
    colors(/** @type {RegionPalette} */ palette) {
      const wood = mix(palette.detail, palette.dark, 0.62),
        stone = palette.alternate;
      return {
        earth: {
          base: palette.base,
          highlight: mix(palette.base, palette.midtone, 0.6),
          shadow: darken(palette.base, 0.3),
          bit: mix(palette.alternate, palette.base, 0.3),
        },
        grass: {
          base: mix(palette.midtone, palette.base, 0.25),
          highlight: mix(palette.midtone, palette.light, 0.3),
          shadow: mix(palette.midtone, palette.base, 0.75),
          blade: mix(palette.midtone, palette.light, 0.55),
          bladeShadow: darken(palette.midtone, 0.3),
          flower: palette.detail,
        },
        patchRim: darken(palette.base, 0.3),
        leaf: mix(palette.detail, palette.base, 0.35),
        top: {
          base: darken(stone, 0.45),
          highlight: darken(stone, 0.2),
          shadow: darken(stone, 0.65),
          crack: darken(stone, 0.75),
          glint: null,
        },
        moss: mix(palette.midtone, palette.base, 0.4),
        mossHighlight: mix(palette.midtone, palette.light, 0.25),
        wallTopFlat: darken(stone, 0.45),
        wallRim: mix(stone, palette.light, 0.3),
        wallLip: darken(stone, 0.6),
        face: {
          joint: darken(stone, 0.62),
          base: stone,
          variant: darken(stone, 0.13),
          highlight: lighten(stone, 0.26),
          shadow: darken(stone, 0.4),
        },
        tree: {
          trunk: wood,
          leafShadow: darken(palette.base, 0.3),
          leaf: mix(palette.base, palette.midtone, 0.55),
          leafHighlight: mix(palette.midtone, palette.light, 0.22),
          fleck: mix(palette.light, palette.midtone, 0.3),
          bright: palette.detail,
        },
        bank: {
          face: darken(wood, 0.1),
          faceShadow: darken(wood, 0.45),
          lip: mix(palette.midtone, palette.light, 0.35),
          rim: mix(palette.midtone, palette.light, 0.2),
          bit: mix(palette.midtone, palette.base, 0.4),
        },
        water: mix(palette.dark, palette.midtone, 0.3),
        waterDeep: darken(palette.dark, 0.15),
        waterHighlight: mix(palette.dark, palette.light, 0.3),
        pad: mix(palette.midtone, palette.light, 0.15),
        padShadow: darken(palette.midtone, 0.4),
        shimmerWater: { kind: 'w', color: palette.light },
        shimmerWater2: { kind: 'w', color: mix(palette.light, palette.midtone, 0.4), variant: 1 },
        shimmerWater3: { kind: 'w', color: mix(palette.light, palette.midtone, 0.4), variant: 2 },
        deck: {
          base: wood,
          variant: darken(wood, 0.14),
          joint: darken(wood, 0.6),
          highlight: lighten(wood, 0.25),
          shadow: darken(wood, 0.5),
        },
      };
    },
    floor(ctx, colors, rng, tileX, tileY) {
      earth(ctx, rng, colors.earth, tileX, tileY);
      if (rng.chance(0.3)) {
        const x = 6 + rng.next() * 28,
          y = 6 + rng.next() * 28,
          angle = rng.angle();
        dot(ctx, colors.earth.shadow, x + 0.6, y + 0.9, 3.4, 1.7, angle);
        dot(ctx, colors.leaf, x, y, 3.2, 1.5, angle);
      }
      if (rng.chance(0.25)) {
        ctx.lineCap = 'round';
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = colors.grass.blade;
        const x = 5 + rng.next() * 30,
          y = 10 + rng.next() * 26;
        ctx.beginPath();
        ctx.moveTo(x - 2, y);
        ctx.lineTo(x - 3, y - 3.5);
        ctx.moveTo(x, y);
        ctx.lineTo(x + 0.5, y - 4.5);
        ctx.moveTo(x + 2, y);
        ctx.lineTo(x + 3.2, y - 3);
        ctx.stroke();
      }
    },
    floor2(ctx, colors, rng, tileX, tileY) {
      grass(ctx, rng, colors.grass, tileX, tileY);
    },
    wallTop(ctx, colors, rng, tileX, tileY) {
      rock(ctx, rng, colors.top, tileX, tileY);
      // moss creeping over the stone
      for (let i = 0; i < 3; i++) {
        const x = rng.next() * TILE,
          y = rng.next() * TILE,
          radius = 4 + rng.next() * 7;
        ctx.globalAlpha = 0.75;
        dot(ctx, colors.moss, x, y, radius, radius * 0.7, rng.next() * 3);
        ctx.globalAlpha = 0.6;
        dot(ctx, colors.mossHighlight, x - radius * 0.25, y - radius * 0.2, radius * 0.45, radius * 0.3);
      }
      ctx.globalAlpha = 1;
    },
    wallFace(ctx, colors, rng, tileX) {
      courses(ctx, rng, colors.face, 0, CAP, TILE, TILE - CAP, 8.4, 20, tileX);
      // moss hanging from the top, and now and then a vine
      for (let x = rng.next() * 8; x < TILE; x += 5 + rng.next() * 9) {
        const radius = 2.5 + rng.next() * 3.5;
        dot(ctx, colors.moss, x, CAP + 1 + radius * 0.4, radius, radius * 0.9);
        ctx.globalAlpha = 0.6;
        dot(ctx, colors.mossHighlight, x - 1, CAP + radius * 0.2, radius * 0.5, radius * 0.4);
        ctx.globalAlpha = 1;
      }
      if (rng.chance(0.3)) {
        const x = 6 + rng.next() * 28;
        ctx.strokeStyle = colors.moss;
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, CAP);
        ctx.quadraticCurveTo(x + 5, CAP + 9, x - 2, CAP + 16 + rng.next() * 6);
        ctx.stroke();
        dot(ctx, colors.mossHighlight, x + 2.5, CAP + 7, 2, 1.2, 0.5);
        dot(ctx, colors.mossHighlight, x - 1, CAP + 14, 2, 1.2, -0.5);
      }
    },
    waterBits(ctx, colors, rng) {
      if (!rng.chance(0.3)) return;
      const x = 10 + rng.next() * 20,
        y = 16 + rng.next() * 16;
      dot(ctx, colors.padShadow, x + 0.6, y + 1, 4.6, 3.1);
      dot(ctx, colors.pad, x, y, 4.2, 2.8);
      ctx.fillStyle = colors.water;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 5, y - 1.5);
      ctx.lineTo(x + 5, y + 1.5);
      ctx.closePath();
      ctx.fill();
    },
    pillar(ctx, colors, rng, room, tileX, tileY) {
      tree(ctx, colors, rng, room, tileX, tileY);
    },
  }),
);

// ---- glimmerdeep -------------------------------------------------------------------------------

defineTileset(
  'glimmerdeep',
  tileset({
    region: 'glimmerdeep',
    patch: 5,
    shade: 1.3,
    grain: 1,
    grainWall: 1,
    overY: 9,
    deck: 'slab',
    colors(/** @type {RegionPalette} */ palette) {
      const face = mix(palette.base, palette.midtone, 0.55);
      return {
        // the floor is painted at a middle tone and the room's darkness does the rest, so a light shows a real pool
        rock: {
          base: mix(palette.midtone, palette.light, 0.1),
          highlight: mix(palette.midtone, palette.light, 0.3),
          shadow: mix(palette.base, palette.midtone, 0.4),
          crack: darken(palette.dark, 0.1),
          glint: palette.detail,
        },
        dust: {
          base: mix(palette.midtone, palette.alternate, 0.6),
          highlight: mix(palette.alternate, palette.light, 0.35),
          shadow: mix(palette.base, palette.alternate, 0.4),
          crack: palette.dark,
          glint: palette.accent,
        },
        patchRim: mix(palette.base, palette.dark, 0.6),
        shard: palette.light,
        shardHighlight: palette.detail,
        top: {
          base: mix(palette.dark, palette.base, 0.3),
          highlight: mix(palette.dark, palette.midtone, 0.4),
          shadow: darken(palette.dark, 0.3),
          crack: darken(palette.dark, 0.5),
          glint: null,
        },
        wallTopFlat: mix(palette.dark, palette.base, 0.3),
        wallRim: mix(palette.midtone, palette.light, 0.3),
        wallLip: darken(palette.dark, 0.2),
        face,
        faceHighlight: mix(palette.midtone, palette.light, 0.3),
        faceShadow: mix(palette.base, palette.dark, 0.4),
        vein: palette.accent,
        veinB: palette.alternate,
        crystal: {
          base: mix(palette.light, palette.accent, 0.45),
          variant: mix(palette.alternate, palette.light, 0.45),
          facet: palette.detail,
          core: lighten(palette.detail, 0.6),
          rock: mix(palette.base, palette.midtone, 0.5),
          glow: palette.accent,
        },
        bank: {
          face: mix(palette.base, palette.midtone, 0.35),
          faceShadow: mix(palette.base, palette.dark, 0.6),
          lip: mix(palette.midtone, palette.light, 0.45),
          rim: mix(palette.midtone, palette.light, 0.2),
          bit: null,
        },
        pit: darken(palette.dark, 0.55),
        pitRim: mix(palette.accent, palette.light, 0.45),
        ground: mix(palette.midtone, palette.light, 0.1),
        crystalLight: { r: 64, color: palette.accent, i: 0.4 },
        water: mix(palette.dark, palette.midtone, 0.45),
        waterDeep: darken(palette.dark, 0.1),
        waterHighlight: mix(palette.midtone, palette.accent, 0.3),
        shimmerWater: { kind: 'w', color: palette.accent },
        shimmerWater2: { kind: 'w', color: palette.detail, variant: 1 },
        shimmerWater3: { kind: 'w', color: palette.detail, variant: 2 },
        deck: {
          base: mix(palette.midtone, palette.light, 0.3),
          highlight: mix(palette.light, palette.detail, 0.4),
          shadow: mix(palette.base, palette.dark, 0.3),
          rivet: null,
        },
      };
    },
    floor(ctx, colors, rng, tileX, tileY) {
      rock(ctx, rng, colors.rock, tileX, tileY);
    },
    floor2(ctx, colors, rng, tileX, tileY) {
      rock(ctx, rng, colors.dust, tileX, tileY);
      // crystal chips trodden into the floor
      for (let i = 0; i < 4; i++) {
        const x = 5 + rng.next() * 30,
          y = 5 + rng.next() * 30,
          size = 1.6 + rng.next() * 2.2,
          angle = rng.angle();
        ctx.fillStyle = i % 2 ? colors.shard : colors.shardHighlight;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(angle) * size * 1.6, y + Math.sin(angle) * size * 1.6);
        ctx.lineTo(x + Math.cos(angle + 2) * size, y + Math.sin(angle + 2) * size);
        ctx.lineTo(x + Math.cos(angle + 4.2) * size, y + Math.sin(angle + 4.2) * size);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
    wallTop(ctx, colors, rng, tileX, tileY) {
      rock(ctx, rng, colors.top, tileX, tileY);
    },
    wallFace(ctx, colors, rng) {
      const y = CAP,
        height = TILE - CAP;
      fill(ctx, colors.face, 0, y, TILE, height);
      // rough upright facets: lit ones lean left, dark ones right
      for (let x = -4 + rng.next() * 6; x < TILE; x += 7 + rng.next() * 8) {
        const width = 5 + rng.next() * 7,
          lit = rng.chance(0.5);
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = lit ? colors.faceHighlight : colors.faceShadow;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + width, y);
        ctx.lineTo(x + width + (lit ? -2 : 3), y + height * (0.5 + rng.next() * 0.5));
        ctx.lineTo(x + (lit ? -3 : 2), y + height * (0.4 + rng.next() * 0.6));
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // a seam of crystal in the rock
      if (rng.chance(0.4)) {
        const x = 5 + rng.next() * 28,
          color = rng.chance(0.6) ? colors.vein : colors.veinB;
        ctx.globalAlpha = 0.3;
        line(ctx, color, 3.6, x, y + 4, x + 4, TILE - 5);
        ctx.globalAlpha = 0.95;
        line(ctx, color, 1.3, x, y + 4, x + 4, TILE - 5);
        ctx.globalAlpha = 1;
        Paint.poly(ctx, [x + 1, y + 14, x + 4, y + 8, x + 7, y + 14, x + 4, y + 19], color, {
          shade: 0.25,
          highlight: 0.4,
          lineWidth: 1.2,
        });
      }
    },
    pillar(ctx, colors, rng) {
      crystal(ctx, colors, rng);
    },
    light(name, colors) {
      return name === 'pillar' ? colors.crystalLight : null;
    },
  }),
);

// ---- cinderforge -------------------------------------------------------------------------------

defineTileset(
  'cinderforge',
  tileset({
    region: 'cinderforge',
    patch: 0,
    shade: 1.2,
    grain: 1,
    grainWall: 0.9,
    overY: 6,
    deck: 'slab',
    colors(/** @type {RegionPalette} */ palette) {
      const iron = mix(palette.alternate, palette.dark, 0.6),
        soot = mix(palette.dark, palette.base, 0.5);
      return {
        // soot-black iron plates with brass rivets; the works below show orange through a seam here and there
        plate: {
          base: soot,
          joint: darken(palette.dark, 0.35),
          highlight: mix(soot, palette.midtone, 0.4),
          shadow: darken(soot, 0.45),
          rivet: mix(palette.alternate, palette.detail, 0.3),
        },
        seam: palette.accent,
        seamHighlight: mix(palette.accent, palette.detail, 0.5),
        heat: palette.accent,
        under: darken(palette.dark, 0.35),
        glow: palette.accent,
        bar: palette.alternate,
        barHighlight: palette.detail,
        barShadow: darken(palette.alternate, 0.45),
        frame: darken(palette.alternate, 0.28),
        top: {
          base: mix(palette.dark, palette.base, 0.3),
          joint: darken(palette.dark, 0.4),
          highlight: mix(palette.base, palette.midtone, 0.2),
          shadow: darken(palette.dark, 0.45),
        },
        wallTopFlat: mix(palette.dark, palette.base, 0.3),
        wallRim: mix(palette.alternate, palette.detail, 0.35),
        wallLip: darken(palette.dark, 0.3),
        face: {
          joint: darken(palette.midtone, 0.66),
          base: mix(palette.midtone, palette.accent, 0.1),
          variant: darken(palette.midtone, 0.16),
          highlight: mix(palette.midtone, palette.light, 0.3),
          shadow: darken(palette.midtone, 0.5),
        },
        band: palette.alternate,
        bandHighlight: palette.detail,
        bandShadow: darken(palette.alternate, 0.5),
        column: {
          plinth: mix(palette.base, palette.midtone, 0.4),
          shaft: mix(palette.midtone, palette.light, 0.22),
          shaftHighlight: mix(palette.midtone, palette.light, 0.6),
          shaftShadow: darken(palette.midtone, 0.3),
          band: palette.alternate,
          bandHighlight: palette.detail,
          cap: palette.alternate,
          mouth: darken(palette.dark, 0.2),
          glow: palette.accent,
          stain: palette.dark,
        },
        bank: {
          face: mix(palette.base, palette.dark, 0.3),
          faceShadow: darken(palette.dark, 0.1),
          lip: lighten(palette.base, 0.3),
          rim: lighten(palette.base, 0.18),
          bit: null,
        },
        pitGlow: palette.accent,
        water: mix(palette.dark, palette.alternate, 0.22),
        waterDeep: darken(palette.dark, 0.2),
        waterHighlight: mix(palette.dark, palette.light, 0.3),
        shimmerWater: { kind: 'w', color: palette.light },
        shimmerWater2: { kind: 'w', color: palette.detail, variant: 1 },
        shimmerWater3: { kind: 'w', color: palette.detail, variant: 2 },
        deck: {
          base: iron,
          highlight: mix(iron, palette.detail, 0.45),
          shadow: darken(iron, 0.5),
          rivet: palette.detail,
        },
      };
    },
    floor(ctx, colors, rng, tileX, tileY) {
      plates(ctx, rng, colors.plate);
      // heat: one seam in five glows from the works below, on a different edge from tile to tile
      const variant = (tileX + 2 * tileY) % 5;
      if (variant === 0 && (tileX * 3 + tileY * 7) % 4 !== 1) {
        const along = (tileX + tileY) % 2 === 0,
          at = (tileX * 3 + tileY) % 2 ? TILE - 1.2 : 0;
        ctx.globalAlpha = 0.34;
        Paint.glow(ctx, along ? 20 : at + 0.6, along ? at + 0.6 : 20, 19, colors.heat, 1);
        ctx.globalAlpha = 1;
        ctx.globalAlpha = 0.7;
        if (along) fill(ctx, colors.seam, 4, at, TILE - 8, 1.2);
        else fill(ctx, colors.seam, at, 4, 1.2, TILE - 8);
        ctx.globalAlpha = 0.6;
        if (along) fill(ctx, colors.seamHighlight, 11, at + 0.2, TILE - 22, 0.8);
        else fill(ctx, colors.seamHighlight, at + 0.2, 11, 0.8, TILE - 22);
        ctx.globalAlpha = 1;
      }
    },
    floor2(ctx, colors, rng, tileX, tileY, room) {
      // a brass grating over the glow of the works below
      fill(ctx, colors.under, 0, 0, TILE, TILE);
      ctx.globalAlpha = 0.2 + rng.next() * 0.2;
      dot(
        ctx,
        colors.glow,
        8 + rng.next() * 24,
        8 + rng.next() * 24,
        13 + rng.next() * 6,
        8 + rng.next() * 5,
        rng.next() * 3,
      );
      ctx.globalAlpha = 1;
      for (let y = 3; y < TILE; y += 7) {
        fill(ctx, colors.barShadow, 0, y + 2.6, TILE, 1.6);
        fill(ctx, colors.bar, 0, y, TILE, 3);
        ctx.globalAlpha = 0.7;
        fill(ctx, colors.barHighlight, 0, y + 0.4, TILE, 0.9);
        ctx.globalAlpha = 1;
      }
      fill(ctx, colors.barShadow, 19, 0, 2.6, TILE);
      fill(ctx, colors.bar, 18, 0, 2.6, TILE);
      // the frame, on the sides where the grating ends
      const own = FLOOR2;
      if (tileOrOwn(room, tileX, tileY - 1, own) !== own) {
        fill(ctx, colors.frame, 0, 0, TILE, 3.4);
        ctx.globalAlpha = 0.6;
        fill(ctx, colors.barHighlight, 0, 0.5, TILE, 1);
        ctx.globalAlpha = 1;
      }
      if (tileOrOwn(room, tileX - 1, tileY, own) !== own) {
        fill(ctx, colors.frame, 0, 0, 3.4, TILE);
        ctx.globalAlpha = 0.6;
        fill(ctx, colors.barHighlight, 0.5, 0, 1, TILE);
        ctx.globalAlpha = 1;
      }
      if (tileOrOwn(room, tileX, tileY + 1, own) !== own) fill(ctx, colors.frame, 0, TILE - 3.4, TILE, 3.4);
      if (tileOrOwn(room, tileX + 1, tileY, own) !== own) fill(ctx, colors.frame, TILE - 3.4, 0, 3.4, TILE);
    },
    wallTop(ctx, colors, rng, tileX, tileY) {
      slabs(ctx, rng, colors.top, tileX, tileY, 2);
    },
    wallFace(ctx, colors, rng, tileX) {
      courses(ctx, rng, colors.face, 0, CAP, TILE, TILE - CAP, 12.5, 26, tileX);
      // a riveted brass band runs along every wall
      fill(ctx, colors.bandShadow, 0, CAP + 5, TILE, 6.4);
      fill(ctx, colors.band, 0, CAP + 5, TILE, 5);
      ctx.globalAlpha = 0.75;
      fill(ctx, colors.bandHighlight, 0, CAP + 5.6, TILE, 1.1);
      ctx.globalAlpha = 1;
      for (let x = 5; x < TILE; x += 10) {
        dot(ctx, colors.bandShadow, x + 0.4, CAP + 8, 1.5);
        dot(ctx, colors.bandHighlight, x, CAP + 7.6, 1.1);
      }
      // forge light from below: the foot of every wall is lit orange, and soot hangs under the cap
      const gradient = ctx.createLinearGradient(0, TILE - 13, 0, TILE);
      gradient.addColorStop(0, clear(colors.heat));
      gradient.addColorStop(1, colors.heat);
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = gradient;
      ctx.fillRect(0, TILE - 13, TILE, 13);
      ctx.globalAlpha = 1;
      ctx.globalAlpha = 0.22;
      fill(ctx, colors.wallLip, 0, CAP, TILE, 4.5);
      ctx.globalAlpha = 1;
    },
    pillar(ctx, colors, rng) {
      column(ctx, colors, rng, 0);
    },
  }),
);

// ---- the hollow --------------------------------------------------------------------------------

/**
 * Flagstones laid before the village was: one, two or three to a tile, no two tiles next to each other
 * cut the same way, corners worn round and pale, the joints wide, dark and damp with Gloam.
 * @param {CanvasRenderingContext2D} ctx the tile's context
 * @param {RandomGenerator} rng the tile's generator
 * @param {Columns} colors the flagstones' colors: { base, variant, joint, highlight, shadow, worn, damp }
 * @param {number} tileX tile column
 * @param {number} tileY tile row
 */
function oldFlags(ctx, rng, colors, tileX, tileY) {
  fill(ctx, colors.joint, 0, 0, TILE, TILE);
  const variant = (tileX + 2 * tileY) % 5,
    cut = 15 + ((tileX * 7 + tileY * 3) % 4) * 3.4;
  // stones as x, y, width, height
  const stones =
    variant === 0
      ? [1.2, 1.2, 37.6, 37.6]
      : variant === 1
        ? [1.2, 1.2, cut - 2, 37.6, cut + 1.2, 1.2, 37.6 - cut, 37.6]
        : variant === 2
          ? [1.2, 1.2, 37.6, cut - 2, 1.2, cut + 1.2, 37.6, 37.6 - cut]
          : variant === 3
            ? [1.2, 1.2, cut - 2, 37.6, cut + 1.2, 1.2, 37.6 - cut, 17.2, cut + 1.2, 20.6, 37.6 - cut, 18.2]
            : [1.2, 1.2, 37.6, cut - 2, 1.2, cut + 1.2, 18.4, 37.6 - cut, 21.8, cut + 1.2, 17, 37.6 - cut];
  for (let i = 0; i < stones.length; i += 4) {
    const x = stones[i],
      y = stones[i + 1],
      width = stones[i + 2],
      height = stones[i + 3],
      pebbleRadius = 2.6 + rng.next() * 2.6;
    ctx.fillStyle = rng.chance(0.3) ? colors.variant : colors.base;
    Paint.roundedRect(ctx, x, y, width, height, pebbleRadius);
    ctx.fill();
    // worn pale along the lit edges, sunk along the others
    ctx.globalAlpha = 0.2 + rng.next() * 0.12;
    fill(ctx, colors.worn, x + pebbleRadius, y + 0.5, width - pebbleRadius * 2, 1.2);
    fill(ctx, colors.worn, x + 0.5, y + pebbleRadius, 1.2, height - pebbleRadius * 2);
    ctx.globalAlpha = 0.5;
    fill(ctx, colors.shadow, x + pebbleRadius, y + height - 1.6, width - pebbleRadius * 2, 1.2);
    fill(ctx, colors.shadow, x + width - 1.6, y + pebbleRadius, 1.2, height - pebbleRadius * 2);
    ctx.globalAlpha = 1;
  }
  blotches(ctx, rng, 3, colors.highlight, colors.shadow, 0.1);
  // damp in the joints: a wet violet line in the inner cut, and a glint
  if (variant !== 0) {
    ctx.globalAlpha = 0.55;
    if (variant === 1 || variant === 3) {
      fill(ctx, colors.damp, cut - 0.6, 5 + rng.next() * 8, 1.1, 10 + rng.next() * 14);
    } else fill(ctx, colors.damp, 5 + rng.next() * 8, cut - 0.6, 10 + rng.next() * 14, 1.1);
    ctx.globalAlpha = 1;
  }
  if (rng.chance(0.25)) crack(ctx, rng, colors.joint, 1);
}

defineTileset(
  'hollow',
  tileset({
    region: 'hollow',
    patch: 0,
    shade: 1.25,
    grain: 1.1,
    grainWall: 1.1,
    overY: 6,
    deck: 'slab',
    colors(/** @type {RegionPalette} */ palette) {
      const inlay = mix(palette.base, palette.alternate, 0.5),
        flagBase = mix(palette.midtone, palette.alternate, 0.1);
      return {
        // old flagstones: violet-gray and cold, no warmer than the Gloam that sits wet in their joints
        slab: {
          base: flagBase,
          variant: mix(flagBase, palette.light, 0.1),
          joint: mix(darken(palette.alternate, 0.6), flagBase, 0.3),
          highlight: mix(flagBase, palette.light, 0.3),
          shadow: darken(flagBase, 0.4),
          worn: palette.light,
          damp: mix(palette.alternate, palette.accent, 0.4),
        },
        gloam: palette.alternate,
        gloamHighlight: palette.accent,
        inlay: { base: inlay, joint: darken(inlay, 0.5), highlight: lighten(inlay, 0.15), shadow: darken(inlay, 0.4) },
        rune: palette.detail,
        runeShadow: darken(palette.detail, 0.5),
        top: {
          base: mix(palette.dark, palette.base, 0.4),
          joint: darken(palette.dark, 0.3),
          highlight: mix(palette.base, palette.midtone, 0.25),
          shadow: darken(palette.dark, 0.4),
        },
        wallTopFlat: mix(palette.dark, palette.base, 0.4),
        wallRim: mix(palette.midtone, palette.light, 0.4),
        wallLip: darken(palette.dark, 0.2),
        face: {
          joint: darken(mix(palette.midtone, palette.alternate, 0.3), 0.6),
          base: mix(palette.midtone, palette.light, 0.14),
          variant: mix(palette.midtone, palette.light, 0.26),
          highlight: mix(palette.midtone, palette.light, 0.5),
          shadow: darken(mix(palette.midtone, palette.alternate, 0.3), 0.42),
        },
        column: {
          plinth: palette.midtone,
          shaft: mix(palette.midtone, palette.light, 0.55),
          shaftHighlight: palette.light,
          shaftShadow: mix(palette.midtone, palette.base, 0.4),
          band: palette.detail,
          bandHighlight: lighten(palette.detail, 0.4),
          cap: mix(palette.midtone, palette.light, 0.4),
          mouth: palette.dark,
          glow: palette.accent,
          stain: palette.alternate,
        },
        bank: {
          face: mix(palette.base, palette.dark, 0.3),
          faceShadow: darken(palette.dark, 0.1),
          lip: lighten(palette.base, 0.28),
          rim: lighten(palette.base, 0.16),
          bit: null,
        },
        pit: darken(palette.dark, 0.5),
        pitGlow: palette.accent,
        water: mix(palette.dark, palette.alternate, 0.45),
        waterDeep: darken(palette.dark, 0.2),
        waterHighlight: mix(palette.alternate, palette.accent, 0.4),
        shimmerWater: { kind: 'w', color: lighten(palette.accent, 0.35) },
        shimmerWater2: { kind: 'w', color: palette.light, variant: 1 },
        shimmerWater3: { kind: 'w', color: palette.light, variant: 2 },
        deck: {
          base: mix(palette.midtone, palette.light, 0.25),
          highlight: palette.light,
          shadow: darken(palette.midtone, 0.45),
          rivet: null,
        },
      };
    },
    floor(ctx, colors, rng, tileX, tileY) {
      oldFlags(ctx, rng, colors.slab, tileX, tileY);
      // gloam seeping up through a crack
      if (rng.chance(0.16)) {
        ctx.globalAlpha = 0.5;
        crack(ctx, rng, colors.gloam, 2.4);
        ctx.globalAlpha = 1;
        Paint.glow(ctx, 8 + rng.next() * 24, 8 + rng.next() * 24, 30, colors.gloamHighlight, 0.2);
      }
    },
    floor2(ctx, colors, rng, tileX, tileY) {
      slabs(ctx, rng, colors.inlay, tileX, tileY, 1);
      // a square of verdigris inlay and one carved rune, different on every slab
      ctx.strokeStyle = colors.runeShadow;
      ctx.lineWidth = 2.6;
      ctx.strokeRect(6.5, 6.5, 27, 27);
      ctx.strokeStyle = colors.rune;
      ctx.lineWidth = 1.3;
      ctx.strokeRect(6.5, 6.5, 27, 27);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let pass = 0; pass < 2; pass++) {
        const save = rng.state;
        ctx.strokeStyle = pass ? colors.rune : colors.runeShadow;
        ctx.lineWidth = pass ? 1.5 : 3;
        ctx.beginPath();
        let x = 14 + rng.integer(3) * 6,
          y = 13;
        ctx.moveTo(x, y);
        for (let i = 0; i < 4; i++) {
          const nextX = 14 + rng.integer(3) * 6,
            nextY = 13 + rng.integer(3) * 7;
          if (nextX !== x || nextY !== y) ctx.lineTo(nextX, nextY);
          x = nextX;
          y = nextY;
        }
        ctx.stroke();
        if (!pass) rng.state = save;
      }
    },
    wallTop(ctx, colors, rng, tileX, tileY) {
      slabs(ctx, rng, colors.top, tileX, tileY, 2);
    },
    wallFace(ctx, colors, rng, tileX) {
      courses(ctx, rng, colors.face, 0, CAP, TILE, TILE - CAP, 12.5, 40, tileX);
      // gloam stains run down the old stone
      if (rng.chance(0.45)) {
        const x = 5 + rng.next() * 30,
          width = 2 + rng.next() * 3;
        ctx.globalAlpha = 0.3;
        fill(ctx, colors.gloam, x, CAP, width, 10 + rng.next() * 13);
        ctx.globalAlpha = 0.2;
        fill(ctx, colors.gloam, x + width * 0.3, CAP, width * 0.5, 18 + rng.next() * 6);
        ctx.globalAlpha = 1;
      }
    },
    pillar(ctx, colors, rng) {
      column(ctx, colors, rng, 1);
    },
  }),
);
