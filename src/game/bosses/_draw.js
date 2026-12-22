// Shared boss drawing. The released Warden as a shape of light (docs/LOOK.md "The three Wardens"), a soft glow, a
// quick stone-rune stroke. Colors are computed once here. The name card of a boss met again is not drawn here: the
// kernel's card cue (src/game/boss.js, ARCHITECTURE 3.18) is its one owner.
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Sprites } from '../../gfx/sprites.js';
import { Renderer } from '../../gfx/renderer.js';
import { TAU } from '../../core/mathx.js';

/** A full turn in radians, passed on from core/mathx.js for the boss files that take their kit from here. */
export { TAU };
/** Region and shared palettes the bosses paint with. */
export const HEARTHGLADE = Palette.region('hearthglade'),
  THORNWOOD = Palette.region('thornwood'),
  GLIMMERDEEP = Palette.region('glimmerdeep');
/** More palettes: Cinderforge, the Hollow, the hero's flame colors, and the UI's. */
export const CINDERFORGE = Palette.region('cinderforge'),
  HOLLOW = Palette.region('hollow'),
  HERO = Palette.hero,
  UI_PALETTE = Palette.ui;
/** The Kindlings' colors (LOOK.md): Root green-gold, Glass blue-white, Cinder red-gold. */
export const ROOT = Paint.mix(HERO.gold, THORNWOOD.accent, 0.55),
  GLASS = Paint.mix(HERO.flame, GLIMMERDEEP.accent, 0.5),
  CINDER = Paint.mix(HERO.ember, CINDERFORGE.accent, 0.5);
/** The Gloam's color as LOOK gives it, and the lighter lip of a Gloam veil. */
export const GLOAM = Paint.darken(HOLLOW.alternate, 0.7),
  GLOAM_LIP = Paint.mix(HOLLOW.alternate, HOLLOW.accent, 0.4);

/**
 * Draws a soft additive glow (layer 9 is already 'lighter').
 * @param {CanvasRenderingContext2D} ctx the glow layer's context (layer 9, drawn additively)
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} radius the outer edge of the halo
 * @param {string} color color
 * @param {number} strength strength, 0 to 1; nothing at 0 or below
 */
export function glow(ctx, x, y, radius, color, strength) {
  if (strength <= 0) return;
  const sprite = Sprites.glow(color),
    baseAlpha = ctx.globalAlpha;
  ctx.globalAlpha = baseAlpha * Math.min(1, strength);
  ctx.drawImage(sprite.canvas, x - radius, y - radius, radius * 2, radius * 2);
  ctx.globalAlpha = baseAlpha;
}

/**
 * Draws a released Warden: a faceless shape of light in the Kindling's color, drawn additively. Small oval head,
 * sloped shoulders, a gown that flares and fades before the ground.
 * @param {CanvasRenderingContext2D} ctx the glow layer's context (layer 9, drawn additively)
 * @param {number} x foot x
 * @param {number} y foot y
 * @param {number} size height
 * @param {string} color the Kindling's color
 * @param {number} strength strength, 0 to 1; nothing at 0 or below
 * @param {boolean} [wide] a broader figure (half as wide again)
 */
export function shapeOfLight(ctx, x, y, size, color, strength, wide) {
  if (strength <= 0) return;
  const spread = wide ? 1.5 : 1,
    baseAlpha = ctx.globalAlpha;
  glow(ctx, x, y - size * 0.55, size * 1.3, color, 0.55 * strength);
  ctx.globalAlpha = baseAlpha * strength * 0.55;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - size * 0.1 * spread, y - size * 0.78);
  ctx.quadraticCurveTo(x - size * 0.2 * spread, y - size * 0.74, x - size * 0.22 * spread, y - size * 0.55);
  ctx.quadraticCurveTo(x - size * 0.3 * spread, y - size * 0.2, x - size * 0.36 * spread, y - size * 0.08);
  ctx.lineTo(x + size * 0.36 * spread, y - size * 0.08);
  ctx.quadraticCurveTo(x + size * 0.3 * spread, y - size * 0.2, x + size * 0.22 * spread, y - size * 0.55);
  ctx.quadraticCurveTo(x + size * 0.2 * spread, y - size * 0.74, x + size * 0.1 * spread, y - size * 0.78);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = baseAlpha * strength * 0.75;
  ctx.beginPath();
  ctx.ellipse(x, y - size * 0.87, size * 0.075 * (wide ? 1.2 : 1), size * 0.095, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = baseAlpha * strength * 0.35;
  ctx.beginPath();
  ctx.ellipse(x, y - size * 0.45, size * 0.1 * spread, size * 0.3, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = baseAlpha;
}

/**
 * A boss painter: one layer of a boss, drawn from its entity and data.
 * @template {{ dieAt: number }} [D={ dieAt: number }] the type of the boss's data
 * @typedef {(ctx: CanvasRenderingContext2D, boss: import('../entities.js').Entity<D>) => void} BossPainter
 */

// When the last bar empties, the boss runner (src/game/boss.js) sets a stun of 99 for the death sequence; no stun in
// a fight comes near this.
const DYING_STUN = 50;
/**
 * The draw hooks every boss shares: its floor layer, body and glow, with the moment the death sequence began
 * recorded for the art.
 * @template {{ dieAt: number }} D the type of the boss's data
 * @param {BossPainter<D>} decal the boss's floor-layer painter
 * @param {BossPainter<D>} body the boss's body painter
 * @param {BossPainter<D>} glowFn the boss's light painter
 * @returns {{ drawDecal: BossPainter<D>, draw: BossPainter<D>, drawGlow: BossPainter<D> }} the hooks, to spread last
 *   into a defineBoss definition
 */
export function bossDrawHooks(decal, body, glowFn) {
  return {
    drawDecal(ctx, boss) {
      if (boss.stun > DYING_STUN && boss.data.dieAt < 0) boss.data.dieAt = Renderer.time;
      decal(ctx, boss);
    },
    draw: body,
    drawGlow: glowFn,
  };
}
/**
 * Adds short carved strokes (a rune) to the current path; the caller strokes it, so many runes cost one stroke.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} radius half the rune's height
 * @param {number} shape picks one of four shapes (shape mod 4)
 */
export function rune(ctx, x, y, radius, shape) {
  ctx.moveTo(x, y - radius);
  ctx.lineTo(x, y + radius);
  if (shape % 4 === 0) {
    ctx.moveTo(x - radius * 0.6, y - radius * 0.3);
    ctx.lineTo(x + radius * 0.6, y - radius * 0.3);
  } else if (shape % 4 === 1) {
    ctx.moveTo(x, y - radius);
    ctx.lineTo(x + radius * 0.7, y - radius * 0.2);
    ctx.lineTo(x, y + radius * 0.2);
  } else if (shape % 4 === 2) {
    ctx.moveTo(x - radius * 0.6, y + radius * 0.5);
    ctx.lineTo(x, y - radius * 0.2);
    ctx.lineTo(x + radius * 0.6, y + radius * 0.5);
  } else {
    ctx.moveTo(x - radius * 0.6, y - radius);
    ctx.lineTo(x + radius * 0.6, y - radius);
    ctx.moveTo(x - radius * 0.5, y + radius * 0.4);
    ctx.lineTo(x + radius * 0.5, y);
  }
}

/**
 * Draws a flame teardrop (LOOK.md "Flame and ember"): body color, a flame-colored core. For the Kindlings and the
 * Everwick.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x foot x
 * @param {number} y foot y
 * @param {number} size height
 * @param {string} body the body color
 * @param {number} alpha opacity, 0 to 1
 */
export function flame(ctx, x, y, size, body, alpha) {
  const baseAlpha = ctx.globalAlpha;
  ctx.globalAlpha = baseAlpha * alpha;
  tear(ctx, x, y, size * 0.55, size, body);
  tear(ctx, x, y, size * 0.34, size * 0.62, HERO.flame);
  ctx.globalAlpha = baseAlpha;
}
/**
 * Fills one teardrop, point up, widest a quarter of the way up.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x foot x
 * @param {number} y foot y
 * @param {number} width width
 * @param {number} height height, up from the foot to the point
 * @param {string} color fill color
 */
function tear(ctx, x, y, width, height, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - height);
  ctx.bezierCurveTo(
    x + width * 0.2,
    y - height * 0.6,
    x + width * 0.62,
    y - height * 0.38,
    x + width * 0.5,
    y - height * 0.15,
  );
  ctx.quadraticCurveTo(x + width * 0.35, y, x, y);
  ctx.quadraticCurveTo(x - width * 0.35, y, x - width * 0.5, y - height * 0.15);
  ctx.bezierCurveTo(x - width * 0.62, y - height * 0.38, x - width * 0.2, y - height * 0.6, x, y - height);
  ctx.fill();
}
