// The game's palette (ARCHITECTURE 3.7). Key names are fixed (code looks them up); the values are art and may be tuned.
// Pure data: nothing here touches a canvas, so Node tools and tests can import it.
//
// How a region's seven colors are meant to be used, so all the art reads them the same way:
//   base       the ground the hero walks on. Most of the screen. Shots and pickups must read on it.
//   midtone    the second ground tone (floor2 patches) and the body of wall faces.
//   dark       the deepest local tone: wall sides in shade, pits, cracks. Never black.
//   light      lit tops and edges: wall caps, lit stone. The lightest local tone.
//   alternate  the region's second material, a clear step in hue away from base (slate, old stone,
//              amethyst, brass, stained stone). Roofs, paths, fittings, big props.
//   detail     small accents only: flowers, trim, moss, runes. Never a large area.
//   accent     the region's own glow: its lamps, crystals, lava, Gloam. Use it for `light` fields and
//              glow-layer cores. It is never a gold: gold-orange belongs to Palette.hero alone (ARCHITECTURE
//              7.4).
//
// Measured (tests/unit/gfx.palette.test.mjs): Palette.hero.gold against every base is at least 4.5:1,
// against every midtone at least 3:1 (WCAG relative-luminance contrast).

import { hashText } from '../core/rng.js';

/**
 * Freezes a table of colors, so no drawing code can change one by mistake.
 * @template {object} T
 * @param {T} table the table
 * @returns {Readonly<T>} the same table, frozen
 */
function freeze(table) {
  return Object.freeze(table);
}

/**
 * A region's seven colors, each a '#rrggbb' hex string.
 * @typedef {Readonly<{ base: string, dark: string, midtone: string, light: string, alternate: string, detail: string,
 *   accent: string }>} RegionColors
 */
/** @type {Readonly<Record<string, RegionColors>>} the colors of each region, by region id */
const REGIONS = freeze({
  // Warm lantern-lit village at dusk: umber cobbles, timber, cream plaster, slate roofs, brick-red doors.
  hearthglade: freeze({
    base: '#664f3f',
    dark: '#2b2029',
    midtone: '#8b6843',
    light: '#e2c898',
    alternate: '#55617b',
    detail: '#a8503d',
    accent: '#ffb27f',
  }),
  // Overgrown orchard ruins at dusk: moss and grass greens, old stone, dull leaf-gold, firefly glow.
  thornwood: freeze({
    base: '#375236',
    dark: '#16261f',
    midtone: '#51703d',
    light: '#bfcb80',
    alternate: '#687059',
    detail: '#c6b24c',
    accent: '#d8ec7a',
  }),
  // Crystal caverns and a frozen lake, properly dark: indigo rock, amethyst, pale ice, cyan crystal light.
  glimmerdeep: freeze({
    base: '#202749',
    dark: '#0c0e21',
    midtone: '#333a76',
    light: '#89a3ea',
    alternate: '#5a3f96',
    detail: '#b9e7f5',
    accent: '#69d5ff',
  }),
  // The foundry in the volcano: basalt red, red rock, copper light, brass, lava vermilion.
  cinderforge: freeze({
    base: '#4a2a29',
    dark: '#1e1018',
    midtone: '#72362c',
    light: '#d2916c',
    alternate: '#93783d',
    detail: '#d6c07a',
    accent: '#ff5434',
  }),
  // Beneath the Lantern: ash-mauve stone, pale worn edges, Gloam stain, verdigris, Gloam violet.
  hollow: freeze({
    base: '#3e3941',
    dark: '#16121c',
    midtone: '#5b545f',
    light: '#aaa3a8',
    alternate: '#4b3862',
    detail: '#7f9a90',
    accent: '#b567f2',
  }),
});

// The player's light. gold: the body of a shot and of a flame. ember: the deep orange at a flame's
// foot, trails and sparks. flame: the hot core. Nothing else in the game may use these three.
const HERO = freeze({ gold: '#ffc247', ember: '#ff8626', flame: '#fff2c2' });

// Parchment and brass. ink is both the text color on parchment and the fill of dark panels.
// gold is a bright gilt for dark panels, trims and crit numbers: on parchment it is too pale to
// read, so colored text on parchment uses brass. danger and good hold 3:1 on parchment and on ink.
const UI_PALETTE = freeze({
  parchment: '#ecdcb6',
  parchmentDark: '#cbb284',
  ink: '#2d2230',
  brass: '#86601f',
  brassLight: '#d6b267',
  gold: '#eebb48',
  danger: '#d63a2b',
  good: '#2e8a4e',
  dim: '#77664f',
});

// Puzzle groups: a color and a glyph each, so a link reads without color vision. The six colors
// were searched for the widest worst-case separation under protanopia, deuteranopia and tritanopia
// (CIEDE2000 on Machado-simulated colors, at least 18 for every pair) with the hero's gold-orange
// band left out. A to D, the groups rooms use most, are the best separated.
const GROUPS = freeze([
  freeze({ color: '#6ce4fe', glyph: 'circle' }), // A  sky
  freeze({ color: '#d1429b', glyph: 'diamond' }), // B  magenta
  freeze({ color: '#348f62', glyph: 'triangle' }), // C  jade
  freeze({ color: '#ebefd6', glyph: 'square' }), // D  ivory
  freeze({ color: '#9c81ff', glyph: 'star' }), // E  violet
  freeze({ color: '#f01208', glyph: 'cross' }), // F  scarlet
]);
/** @type {Readonly<Record<string, number>>} the index into GROUPS of each fixed group name */
const GROUP_INDEX = freeze({ 'A': 0, 'B': 1, 'C': 2, 'D': 3, 'E': 4, 'F': 5 });

// Resource colors for icons, pickups and cost rows. None is a gold.
/** @type {Readonly<Record<string, string>>} the color of each resource, by resource id */
const RESOURCES = freeze({
  glim: '#cff7d8', // motes of light: pale mint, clear of the hero's flame core
  resin: '#a3c644', // Thornresin: sap green
  glass: '#7fdcf5', // Deepglass: cold cyan
  ore: '#f8866e', // Cinder Ore: hot coral
  core: '#c8b4ff', // Warden Core: lilac silver
});
const RESOURCE_FALLBACK = '#d9d2c4';

// Creation choices. Saves store the index, so the order is fixed: only append.
const LOOK = freeze({
  cloak: freeze(['#b5423e', '#3f7c50', '#3f61b5', '#7a4a9f', '#2f8c8a', '#8b5a35', '#565a6c', '#d9d0ba']),
  skin: freeze(['#f5d8bf', '#e8b88e', '#cf9566', '#a9714a', '#7b4e33', '#4f3225']),
  hair: freeze(['#2b2331', '#4b3023', '#7b4627', '#a8492b', '#dcc58c', '#b9bcc7', '#eeeae0', '#3f7f99']),
});

/**
 * The palette: region colors, the hero's and the UI's colors, puzzle group colors, resource colors and the
 * villagers' looks.
 */
export const Palette = freeze({
  /**
   * A region's seven colors. An unknown region never throws: it gets Hearthglade's colors.
   * @param {string} regionId region id, e.g. 'thornwood'
   * @returns {RegionColors} { base, dark, midtone, light, alternate, detail, accent }; the same frozen object
   *   every call
   */
  region(regionId) {
    return Object.prototype.hasOwnProperty.call(REGIONS, regionId) ? REGIONS[regionId] : REGIONS.hearthglade;
  },
  hero: HERO,
  ui: UI_PALETTE,
  /**
   * A puzzle group's color and glyph. A to F are fixed; any other group name reuses one of the six by hash.
   * @param {string | number} name group name
   * @returns {Readonly<{ color: string, glyph: string }>} glyph is one of 'circle' 'diamond' 'triangle' 'square' 'star' 'cross'
   */
  group(name) {
    const key = typeof name === 'string' ? name : String(name);
    if (Object.prototype.hasOwnProperty.call(GROUP_INDEX, key)) return GROUPS[GROUP_INDEX[key]];
    return GROUPS[hashText(key) % 6];
  },
  /**
   * A resource's color. An unknown id gets a plain bone color.
   * @param {string} id glim, resin, glass, ore or core
   * @returns {string} hex color
   */
  resource(id) {
    return Object.prototype.hasOwnProperty.call(RESOURCES, id) ? RESOURCES[id] : RESOURCE_FALLBACK;
  },
  look: LOOK,
});
