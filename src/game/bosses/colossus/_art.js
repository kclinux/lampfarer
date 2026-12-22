// The Hollow Colossus: its picture. docs/LOOK.md "Oathstone and the Hollow Colossus": a standing stone
// that learned to stand guard, hollowed, seen from the arena floor. Old, weathered, gentle: never a machine.
// Nothing here decides anything about the fight. It reads the boss's data and draws it:
//   the torso in parts (chest, two unequal boulder shoulders, a leaning capstone head with the one niche eye) so it
//   can breathe, turn its eye to the hero, strain and bow; the chest's arch stones around the keystone heart, which
//   part like fingers uncurling on the Everwick; the hands (a block of stacked hewn stones, three finger stones and a
//   thumb, three runes on the back) in four poses with a shadow that knows their height; cracks where they slam.
// Every big shape is a cached sprite (ARCHITECTURE 7.3). The per-frame part is drawImage, a few strokes, no allocation.
import { defineSprite, defineFx } from '../../../core/registry.js';
import { angleDifference, clamp, easeToward, smoothstep } from '../../../core/mathx.js';
import { Paint } from '../../../gfx/paint.js';
import { Sprites } from '../../../gfx/sprites.js';
import { Renderer } from '../../../gfx/renderer.js';
import { Particles } from '../../../gfx/particles.js';
import {
  HEARTHGLADE,
  HOLLOW,
  THORNWOOD,
  GLIMMERDEEP,
  HERO,
  UI_PALETTE,
  GLOAM,
  GLOAM_LIP,
  TAU,
  glow,
  rune,
  flame,
} from '../_draw.js';

/**
 * Where the eye and the heart sit, in px below the boss entity (the torso's center): the eye 71 above, the heart 56
 * below. The fight's code (colossus.js) aims and sounds from them.
 */
export const EYE_DY = -71,
  HEART_DY = 56;

const STONE = Paint.mix(HEARTHGLADE.alternate, HEARTHGLADE.light, 0.45),
  MOSS = THORNWOOD.midtone,
  MOSS_LIGHT = Paint.mix(THORNWOOD.midtone, THORNWOOD.light, 0.35);
const STONE_TOP = Paint.lighten(STONE, 0.1),
  STONE_MIDTONE = Paint.darken(STONE, 0.1),
  STONE_FRONT = Paint.darken(STONE, 0.24),
  STONE_DEEP = Paint.darken(STONE, 0.42);
const SOOT = Paint.darken(HEARTHGLADE.base, 0.4),
  CHEST_HOLLOW = Paint.darken(HOLLOW.dark, 0.15),
  RUNE_CUT = Paint.darken(STONE, 0.55);
const KEY = Paint.mix(Paint.lighten(STONE, 0.12), GLIMMERDEEP.light, 0.25);
const BEAM_COLOR = Paint.mix(HOLLOW.accent, HOLLOW.light, 0.55),
  BEAM_EDGE = Paint.mix(HOLLOW.accent, UI_PALETTE.danger, 0.35),
  FIRE = Paint.mix(HOLLOW.accent, UI_PALETTE.danger, 0.5);
const RUNE_LIT = Paint.lighten(HERO.gold, 0.35);
const BIG = Object.freeze({ scale: 2 }),
  SMALL = Object.freeze({ scale: 0.8 });
const PUFF = [0, 1, 2, 3, 4, 5].map(function (k) {
  return Object.freeze({ dir: k * 1.05 });
}); // a ring of dust, outward

/** @typedef {import('../../../gfx/sprites.js').RandomGenerator} RandomGenerator */
/** @typedef {import('../../../gfx/sprites.js').Sprite} Sprite */
/** @typedef {import('./colossus.js').ColossusData} ColossusData */
/** @typedef {import('../../entities.js').Entity<ColossusData>} ColossusEntity */
/** @typedef {import('../../entities.js').Entity<import('./colossus.js').HandData>} HandEntity */

// ---- small painters (sprite time only)
const LINE_STYLE = { lineWidth: 2.2, shade: 0.3, highlight: 0.14 },
  STONE_STYLE = { lineWidth: 1.6, shade: 0.26, highlight: 0.12 },
  FLAT = { outline: false, shade: 0.2, highlight: 0.1 };
/**
 * Shifts every coordinate of a point list by up to amount, in place.
 * @param {RandomGenerator} rng the painter's random generator
 * @param {number[]} points x, y, ... in px
 * @param {number} amount the largest shift, px
 * @returns {number[]} points
 */
function jitterPoints(rng, points, amount) {
  for (let i = 0; i < points.length; i++) points[i] += rng.range(-amount, amount);
  return points;
}
/**
 * One hewn stone: the polygon, a little uneven, outlined.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {RandomGenerator} rng the painter's random generator
 * @param {number[]} points its corners, x, y, ... in px
 * @param {string} tone its color
 * @param {boolean} [small] a small stone: less unevenness and a thinner line
 */
function stone(ctx, rng, points, tone, small) {
  Paint.poly(ctx, jitterPoints(rng, points, small ? 1 : 1.8), tone, small ? STONE_STYLE : LINE_STYLE);
}
/**
 * Moss pads along a ledge.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {RandomGenerator} rng the painter's random generator
 * @param {number} x the middle, px
 * @param {number} y the ledge, px
 * @param {number} width how far either side of x they spread, px
 * @param {number} count how many
 */
function moss(ctx, rng, x, y, width, count) {
  for (let i = 0; i < count; i++) {
    const markX = x + rng.range(-width, width),
      markY = y + rng.range(-3, 4),
      radius = rng.range(5, 12);
    Paint.blob(ctx, markX, markY, radius, radius * rng.range(0.35, 0.55), i % 3 ? MOSS : MOSS_LIGHT, FLAT);
  }
}
/**
 * A tuft of four grass blades.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {RandomGenerator} rng the painter's random generator
 * @param {number} x the middle of its foot, px
 * @param {number} y its foot, px
 */
function tuft(ctx, rng, x, y) {
  ctx.strokeStyle = MOSS_LIGHT;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const barX = x + (i - 1.5) * 3;
    ctx.moveTo(barX, y);
    ctx.quadraticCurveTo(barX + (i - 1.5) * 1.5, y - 6, barX + (i - 1.5) * 3.4, y - rng.range(8, 13));
  }
  ctx.stroke();
  ctx.lineCap = 'butt';
}
/**
 * Chipped dents and pale flecks in a box.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {RandomGenerator} rng the painter's random generator
 * @param {number} x0 left, px
 * @param {number} y0 top, px
 * @param {number} x1 right, px
 * @param {number} y1 bottom, px
 * @param {number} count how many of each
 */
function chips(ctx, rng, x0, y0, x1, y1, count) {
  ctx.fillStyle = Paint.rgba(STONE_DEEP, 0.5);
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const pointX = rng.range(x0, x1),
      pointY = rng.range(y0, y1),
      radius = rng.range(2, 4.5),
      angle = rng.angle();
    ctx.moveTo(pointX + Math.cos(angle) * radius, pointY + Math.sin(angle) * radius);
    ctx.lineTo(pointX + Math.cos(angle + 2.2) * radius, pointY + Math.sin(angle + 2.2) * radius * 0.6);
    ctx.lineTo(pointX + Math.cos(angle + 4) * radius * 0.7, pointY + Math.sin(angle + 4) * radius);
    ctx.closePath();
  }
  ctx.fill();
  ctx.fillStyle = Paint.rgba(Paint.mix(THORNWOOD.detail, STONE_TOP, 0.5), 0.3);
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const pointX = rng.range(x0, x1),
      pointY = rng.range(y0, y1),
      radius = rng.range(1.5, 4);
    ctx.moveTo(pointX + radius, pointY);
    ctx.ellipse(pointX, pointY, radius, radius * 0.7, rng.angle(), 0, TAU);
  }
  ctx.fill();
}
/**
 * Faint soot smudges in a box.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {RandomGenerator} rng the painter's random generator
 * @param {number} x0 left, px
 * @param {number} y0 top, px
 * @param {number} x1 right, px
 * @param {number} y1 bottom, px
 * @param {number} count how many
 */
function soot(ctx, rng, x0, y0, x1, y1, count) {
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = 0.22;
    Paint.blob(ctx, rng.range(x0, x1), rng.range(y0, y1), rng.range(10, 26), rng.range(4, 10), SOOT, {
      outline: false,
      shade: 0,
      highlight: 0,
    });
  }
  ctx.globalAlpha = 1;
}
/**
 * Dark carved runes with a pale lip.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number[]} list x, y and shape k of each rune, in threes
 * @param {number} radius half a rune's height, px
 * @param {number} lineWidth the line width
 */
function cuts(ctx, list, radius, lineWidth) {
  // dark carved runes: list = [x, y, k, ...]
  ctx.strokeStyle = RUNE_CUT;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < list.length; i += 3) rune(ctx, list[i], list[i + 1], radius, list[i + 2]);
  ctx.stroke();
  ctx.strokeStyle = Paint.rgba(STONE_TOP, 0.35);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < list.length; i += 3) rune(ctx, list[i] + 1.4, list[i + 1] + 1.2, radius, list[i + 2]);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
}
/**
 * A soft, wet Gloam stain (LOOK: no core, no edge): the cached glow stamp in the Gloam's color, drawn as paint.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x center x, px
 * @param {number} y center y, px
 * @param {number} radius px
 * @param {number} alpha its strength
 */
function gloamDab(ctx, x, y, radius, alpha) {
  glow(ctx, x, y, radius, GLOAM, alpha);
  glow(ctx, x, y, radius, GLOAM, alpha);
  glow(ctx, x, y, radius * 0.8, GLOAM, alpha);
}

// ---- the chest: arch stones leaning on the hollow where the heart sits
const RIBS = 6,
  RIB_ANGLE0 = (Math.PI * 5) / 6,
  RIB_STEP = (Math.PI * 4) / 3 / RIBS,
  RIB_RADIUS_IN = 43,
  RIB_RADIUS_OUT = 96,
  RIB_RADIUS_Y = 0.82;
const RIB_ARGS = [0, 1, 2, 3, 4, 5].map(function (rib) {
  return Object.freeze({ rib });
});
// Where each arch stone lies inside its 220 x 190 sprite (from the heart: x, y, w, h, with room for moss, chips and
// outline). Only that box is blitted each frame: the rest of the sprite is empty.
const RIB_BOX = new Float32Array(RIBS * 4);
for (let i = 0; i < RIBS; i++) {
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  for (let k = 0; k <= 8; k++) {
    for (let j = 0; j < 2; j++) {
      const angle = RIB_ANGLE0 + (i + k / 8) * RIB_STEP,
        radius = j ? RIB_RADIUS_OUT : RIB_RADIUS_IN,
        x = Math.cos(angle) * radius,
        y = Math.sin(angle) * radius * RIB_RADIUS_Y;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  x0 = Math.max(-110, Math.floor(x0 - 22));
  y0 = Math.max(-95, Math.floor(y0 - 22));
  x1 = Math.min(110, Math.ceil(x1 + 22));
  y1 = Math.min(95, Math.ceil(y1 + 22));
  RIB_BOX[i * 4] = x0;
  RIB_BOX[i * 4 + 1] = y0;
  RIB_BOX[i * 4 + 2] = x1 - x0;
  RIB_BOX[i * 4 + 3] = y1 - y0;
}
/**
 * Blits one rib's box of a rib sprite (or of its flash) with the heart at (-drawX, -drawY). The source box is snapped to whole
 * sprite pixels, so the picture is the same as blitting the whole sprite.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {Sprite} sprite the rib sprite
 * @param {number} rib the rib
 * @param {number} drawX the heart's x offset, px
 * @param {number} drawY the heart's y offset, px
 */
function ribBlit(ctx, sprite, rib, drawX, drawY) {
  const scale = sprite.canvas.width / sprite.width,
    sourceX = Math.floor((RIB_BOX[rib * 4] + sprite.anchorX) * scale),
    sourceY = Math.floor((RIB_BOX[rib * 4 + 1] + sprite.anchorY) * scale);
  const sourceWidth = Math.min(sprite.canvas.width - sourceX, Math.ceil(RIB_BOX[rib * 4 + 2] * scale) + 1),
    sourceHeight = Math.min(sprite.canvas.height - sourceY, Math.ceil(RIB_BOX[rib * 4 + 3] * scale) + 1);
  ctx.drawImage(
    sprite.canvas,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    sourceX / scale - sprite.anchorX - drawX,
    sourceY / scale - sprite.anchorY - drawY,
    sourceWidth / scale,
    sourceHeight / scale,
  );
}
const KEY_ARGS = [Object.freeze({ side: 0 }), Object.freeze({ side: 1 })];
const CHEST_RUNES = [
  -150, -22, 0, -158, 8, 1, -154, 38, 2, -146, 68, 3, 148, -18, 2, 158, 12, 0, 154, 42, 3, 146, 70, 1,
];

defineSprite('bo:co_chest', {
  width: 440,
  height: 200,
  anchorX: 220,
  anchorY: 70,
  paint(ctx, width, height, args, rng) {
    ctx.save();
    ctx.translate(220, 70);
    const silhouette = [-178, -48, 176, -44, 198, 6, 190, 60, 180, 108, -178, 110, -192, 58, -200, 4];
    Paint.poly(ctx, silhouette, STONE_DEEP, { lineWidth: 0, shade: 0.2, highlight: 0, outline: false });
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < silhouette.length; i += 2) {
      if (i === 0) ctx.moveTo(silhouette[0], silhouette[1]);
      else ctx.lineTo(silhouette[i], silhouette[i + 1]);
    }
    ctx.closePath();
    ctx.clip();
    // the outer course: big stones whose joints run out from the heart, like the joints of an arch
    const count = 11,
      tones = [STONE, STONE_TOP, STONE_MIDTONE, STONE_MIDTONE, STONE_FRONT, STONE_MIDTONE];
    let angle = Math.PI * 0.14;
    for (let i = 0; i < count; i++) {
      const endAngle = angle + (TAU / count) * rng.range(0.85, 1.15),
        gap = 0.012;
      const points = [];
      for (let k = 0; k <= 2; k++) {
        const edgeAngle = angle + gap + ((endAngle - angle - gap * 2) * k) / 2;
        points.push(Math.cos(edgeAngle) * 101, HEART_DY + Math.sin(edgeAngle) * 101 * RIB_RADIUS_Y);
      }
      for (let k = 2; k >= 0; k--) {
        const edgeAngle = angle + gap + ((endAngle - angle - gap * 2) * k) / 2;
        points.push(Math.cos(edgeAngle) * 270, HEART_DY + Math.sin(edgeAngle) * 270 * RIB_RADIUS_Y);
      }
      const up = Math.sin((angle + endAngle) / 2) < -0.2;
      stone(ctx, rng, points, up ? tones[i % 3] : tones[3 + (i % 3)]);
      angle = endAngle;
    }
    // a second joint across the long side stones, so no stone is bigger than a hand
    ctx.strokeStyle = Paint.rgba(Paint.outlineOf(STONE), 0.75);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-200, 30);
    ctx.lineTo(-150, 26);
    ctx.lineTo(-128, 34);
    ctx.moveTo(198, 34);
    ctx.lineTo(150, 28);
    ctx.lineTo(126, 38);
    ctx.moveTo(-70, -48);
    ctx.lineTo(-64, -30);
    ctx.moveTo(74, -46);
    ctx.lineTo(66, -28);
    ctx.stroke();
    ctx.lineCap = 'butt';
    soot(ctx, rng, -190, 40, 190, 108, 16);
    moss(ctx, rng, -120, -42, 50, 6);
    moss(ctx, rng, 120, -40, 50, 5);
    chips(ctx, rng, -190, -40, 190, 100, 18);
    ctx.restore();
    cuts(ctx, CHEST_RUNES, 9, 3.4);
    // the hollow: the sill it stands on, then the dark where the flame is held
    Paint.blob(ctx, 0, HEART_DY - 4, 88, 72, CHEST_HOLLOW, { lineWidth: 2.4, shade: 0.35, highlight: 0 });
    gloamDab(ctx, 0, HEART_DY, 110, 0.9);
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = GLOAM_LIP;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(0, HEART_DY - 4, 82, 66, 0, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.globalAlpha = 1;
    // the sill the flame stands on, like the heel of a hand
    stone(ctx, rng, [-92, 84, -34, 74, -30, 110, -98, 110], STONE_FRONT);
    stone(ctx, rng, [-34, 74, 34, 74, 30, 110, -30, 110], STONE_MIDTONE);
    stone(ctx, rng, [34, 74, 92, 84, 98, 110, 30, 110], STONE_FRONT);
    // outline of the whole mass
    ctx.strokeStyle = Paint.outlineOf(STONE);
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < silhouette.length; i += 2) {
      if (i === 0) ctx.moveTo(silhouette[0], silhouette[1]);
      else ctx.lineTo(silhouette[i], silhouette[i + 1]);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.lineJoin = 'miter';
    ctx.restore();
    Paint.grain(ctx, 0, 0, width, height, rng, 1.5);
  },
});
// One arch stone of the inner ring, painted where it lies when the chest is shut. The anchor is the heart.
defineSprite(
  'bo:co_rib',
  /** @satisfies {import('../../../gfx/sprites.js').SpriteDefinition<{ rib: number }>} */ ({
    width: 220,
    height: 190,
    anchorX: 110,
    anchorY: 95,
    paint(ctx, width, height, args, rng) {
      const rib = args.rib,
        startAngle = RIB_ANGLE0 + rib * RIB_STEP + 0.03,
        endAngle = RIB_ANGLE0 + (rib + 1) * RIB_STEP - 0.03,
        points = [];
      ctx.save();
      ctx.translate(110, 95);
      for (let k = 0; k <= 3; k++) {
        const angle = startAngle + ((endAngle - startAngle) * k) / 3;
        points.push(Math.cos(angle) * RIB_RADIUS_OUT, Math.sin(angle) * RIB_RADIUS_OUT * RIB_RADIUS_Y);
      }
      for (let k = 2; k >= 0; k--) {
        const angle = startAngle + ((endAngle - startAngle) * k) / 2;
        points.push(Math.cos(angle) * RIB_RADIUS_IN, Math.sin(angle) * RIB_RADIUS_IN * RIB_RADIUS_Y);
      }
      stone(ctx, rng, points, rib % 2 ? Paint.lighten(STONE, 0.04) : STONE_TOP);
      // the knuckle joint across it: two stones to a finger
      const middleAngle = (startAngle + endAngle) / 2,
        middleRadius = (RIB_RADIUS_IN + RIB_RADIUS_OUT) / 2 + 4;
      ctx.strokeStyle = Paint.rgba(Paint.outlineOf(STONE), 0.7);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(Math.cos(startAngle + 0.04) * middleRadius, Math.sin(startAngle + 0.04) * middleRadius * RIB_RADIUS_Y);
      ctx.quadraticCurveTo(
        Math.cos(middleAngle) * (middleRadius + 3),
        Math.sin(middleAngle) * (middleRadius + 3) * RIB_RADIUS_Y,
        Math.cos(endAngle - 0.04) * middleRadius,
        Math.sin(endAngle - 0.04) * middleRadius * RIB_RADIUS_Y,
      );
      ctx.stroke();
      if (Math.sin(middleAngle) < -0.3) {
        moss(
          ctx,
          rng,
          Math.cos(middleAngle) * (RIB_RADIUS_OUT - 8),
          Math.sin(middleAngle) * (RIB_RADIUS_OUT - 8) * RIB_RADIUS_Y,
          14,
          3,
        );
      }
      chips(
        ctx,
        rng,
        Math.cos(middleAngle) * 70 - 20,
        Math.sin(middleAngle) * 70 * RIB_RADIUS_Y - 14,
        Math.cos(middleAngle) * 70 + 20,
        Math.sin(middleAngle) * 70 * RIB_RADIUS_Y + 14,
        3,
      );
      ctx.restore();
      Paint.grain(ctx, 0, 0, width, height, rng, 1.5);
    },
  }),
);
// The keystone heart, in its two halves either side of the hairline flaw the Gloam found. Anchor: the heart.
defineSprite('bo:co_key', {
  width: 110,
  height: 100,
  anchorX: 55,
  anchorY: 48,
  paint(ctx, width, height, args, rng) {
    ctx.save();
    ctx.translate(55, 48);
    const left = args.side === 0;
    // five sides, point down; the flaw runs from the upper left down across it
    const flaw = [-8, -31, 4, -12, -5, 6, 3, 24, 0, 42];
    const outline = left
      ? [-36, -31, -8, -31, 4, -12, -5, 6, 3, 24, 0, 42, -43, 2]
      : [-8, -31, 36, -31, 43, 2, 0, 42, 3, 24, -5, 6, 4, -12];
    Paint.poly(ctx, outline, left ? KEY : Paint.darken(KEY, 0.06), { lineWidth: 2.2, shade: 0.28, highlight: 0.22 });
    ctx.strokeStyle = GLOAM;
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(flaw[0], flaw[1]);
    for (let i = 2; i < flaw.length; i += 2) ctx.lineTo(flaw[i], flaw[i + 1]);
    ctx.stroke();
    ctx.strokeStyle = GLOAM_LIP;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    if (left) cuts(ctx, [-22, -6, 1], 9, 3);
    ctx.restore();
    Paint.grain(ctx, 0, 0, width, height, rng, 1);
  },
});

// ---- the shoulders: two boulders, not a pair. Ours-left is bigger and higher. Each carries the stones of an upper
// arm that hang to the floor and end where the Gloam took the hand away.
const ARGS_SHOULDER_LEFT = Object.freeze({ side: 0 }),
  ARGS_SHOULDER_RIGHT = Object.freeze({ side: 1 });
const SHOULDER_LEFT_X = -305,
  SHOULDER_LEFT_Y = -3,
  SHOULDER_RIGHT_X = 288,
  SHOULDER_RIGHT_Y = 6,
  HEAD_K = 1.1,
  HEAD_Y = -EYE_DY * (HEAD_K - 1); // where the parts are drawn from the boss
defineSprite('bo:co_shoulder', {
  width: 380,
  height: 250,
  anchorX: 190,
  anchorY: 125,
  paint(ctx, width, height, args, rng) {
    ctx.save();
    if (args.side === 0) {
      ctx.translate(190 + 275, 125 - 5); // the sprite's anchor is (-275, 5) from the boss
      // the arm stones first (they hang behind the boulder's front)
      stone(ctx, rng, [-436, 26, -352, 40, -350, 78, -440, 66], STONE_FRONT);
      stone(ctx, rng, [-430, 64, -356, 76, -362, 106, -420, 98], STONE_DEEP);
      gloamDab(ctx, -392, 106, 54, 0.85);
      // front face, in fitted blocks
      stone(ctx, rng, [-420, -20, -392, -4, -388, 50, -432, 36], STONE_FRONT);
      stone(ctx, rng, [-392, -4, -330, 2, -326, 60, -388, 50], STONE_MIDTONE);
      stone(ctx, rng, [-330, 2, -240, 4, -238, 64, -326, 60], STONE_FRONT);
      stone(ctx, rng, [-240, 4, -160, -4, -150, 58, -238, 64], STONE_MIDTONE);
      stone(ctx, rng, [-160, -4, -120, -24, -114, 46, -150, 58], STONE_FRONT);
      // the top face: one great rounded stone, split by two joints
      stone(
        ctx,
        rng,
        [
          -420, -20, -396, -60, -332, -86, -250, -96, -178, -84, -130, -54, -120, -24, -160, -4, -240, 4, -330, 2, -392,
          -4,
        ],
        STONE_TOP,
      );
      ctx.strokeStyle = Paint.rgba(Paint.outlineOf(STONE), 0.6);
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-318, -88);
      ctx.lineTo(-300, -40);
      ctx.lineTo(-312, 0);
      ctx.moveTo(-212, -92);
      ctx.lineTo(-226, -44);
      ctx.lineTo(-216, 2);
      ctx.moveTo(-300, -40);
      ctx.lineTo(-226, -44);
      ctx.stroke();
      ctx.lineCap = 'butt';
      soot(ctx, rng, -420, 10, -130, 60, 9);
      moss(ctx, rng, -330, -84, 60, 9);
      moss(ctx, rng, -210, -88, 40, 6);
      moss(ctx, rng, -394, -40, 14, 4);
      moss(ctx, rng, -270, -30, 70, 5);
      tuft(ctx, rng, -300, -90);
      tuft(ctx, rng, -388, -58);
      tuft(ctx, rng, -196, -90);
      chips(ctx, rng, -410, -70, -130, 50, 20);
      cuts(ctx, [-362, 26, 0, -300, 32, 1, -248, 34, 2, -196, 30, 3], 9, 3.2);
    } else {
      ctx.translate(190 - 260, 125 - 12); // anchor (260, 12)
      stone(ctx, rng, [348, 38, 420, 26, 424, 62, 344, 76], STONE_DEEP);
      stone(ctx, rng, [352, 72, 414, 60, 406, 96, 356, 104], STONE_DEEP);
      gloamDab(ctx, 382, 104, 50, 0.85);
      stone(ctx, rng, [130, -10, 178, 14, 176, 68, 126, 56], STONE_MIDTONE);
      stone(ctx, rng, [178, 14, 258, 20, 256, 74, 176, 68], STONE_FRONT);
      stone(ctx, rng, [258, 20, 338, 16, 340, 70, 256, 74], STONE_DEEP);
      stone(ctx, rng, [338, 16, 386, 2, 396, 54, 340, 70], STONE_FRONT);
      stone(
        ctx,
        rng,
        [130, -10, 148, -44, 198, -64, 270, -68, 336, -52, 380, -24, 386, 2, 338, 16, 258, 20, 178, 14],
        STONE_MIDTONE,
      );
      ctx.strokeStyle = Paint.rgba(Paint.outlineOf(STONE), 0.6);
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(232, -66);
      ctx.lineTo(246, -24);
      ctx.lineTo(236, 18);
      ctx.moveTo(246, -24);
      ctx.lineTo(380, -22);
      ctx.stroke();
      ctx.lineCap = 'butt';
      soot(ctx, rng, 130, 20, 390, 70, 8);
      moss(ctx, rng, 240, -62, 60, 8);
      moss(ctx, rng, 340, -40, 20, 4);
      moss(ctx, rng, 200, -10, 40, 3);
      tuft(ctx, rng, 300, -62);
      tuft(ctx, rng, 372, -30);
      chips(ctx, rng, 140, -50, 380, 60, 16);
      cuts(ctx, [208, 44, 2, 262, 48, 0, 316, 44, 1], 9, 3.2);
    }
    ctx.restore();
    Paint.grain(ctx, 0, 0, width, height, rng, 1.5);
  },
});

// ---- the head: one leaning capstone sunk between the shoulders, and in it the lantern-eye's niche
const A_HEAD = Object.freeze({});
defineSprite('bo:co_head', {
  width: 200,
  height: 150,
  anchorX: 100,
  anchorY: 144,
  paint(ctx, width, height, args, rng) {
    ctx.save();
    ctx.translate(100, 144);
    // front face, then the lighter top face that leans to our right
    stone(ctx, rng, [-72, -24, -86, -74, -66, -118, -4, -138, 62, -116, 84, -78, 60, -22], STONE);
    stone(ctx, rng, [-79, -97, -66, -118, -4, -138, 62, -116, 77, -98, 30, -107, -30, -111], STONE_TOP);
    chips(ctx, rng, -76, -112, 76, -30, 12);
    // the niche: an arched hollow with a sill under it
    Paint.poly(ctx, [-23, -44, -23, -80, -14, -97, 0, -103, 14, -97, 23, -80, 23, -44], Paint.darken(SOOT, 0.25), {
      lineWidth: 2.2,
      shade: 0.12,
      highlight: 0,
    });
    ctx.fillStyle = Paint.rgba(CHEST_HOLLOW, 0.75);
    ctx.beginPath();
    ctx.moveTo(-21, -46);
    ctx.lineTo(-21, -80);
    ctx.lineTo(-12, -96);
    ctx.lineTo(-2, -101);
    ctx.lineTo(-9, -80);
    ctx.lineTo(-9, -46);
    ctx.closePath();
    ctx.fill();
    stone(ctx, rng, [-32, -44, 32, -44, 30, -35, -30, -35], STONE_TOP, true);
    ctx.strokeStyle = Paint.rgba(Paint.outlineOf(STONE), 0.55);
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-84, -66);
    ctx.lineTo(-48, -62);
    ctx.lineTo(-30, -70);
    ctx.moveTo(30, -66);
    ctx.lineTo(56, -60);
    ctx.lineTo(82, -64);
    ctx.moveTo(40, -84);
    ctx.lineTo(46, -60);
    ctx.stroke();
    ctx.lineCap = 'butt';
    moss(ctx, rng, -20, -126, 36, 7);
    moss(ctx, rng, 40, -114, 20, 4);
    moss(ctx, rng, -62, -106, 8, 3);
    tuft(ctx, rng, -30, -130);
    tuft(ctx, rng, 30, -124);
    tuft(ctx, rng, -64, -114);
    soot(ctx, rng, -60, -40, 60, -26, 4);
    ctx.restore();
    Paint.grain(ctx, 0, 0, width, height, rng, 1.5);
  },
});

// ---- what lies on the floor: the torso's cast shadow, the cracks of a slam, a broken hand
const ARGS_NONE = Object.freeze({});
defineSprite('bo:co_cast', {
  width: 1000,
  height: 170,
  anchorX: 500,
  anchorY: 0,
  paint(ctx) {
    Paint.shadow(ctx, 510, 66, 470, 78, 0.7);
    Paint.shadow(ctx, 510, 50, 300, 60, 0.55);
    Paint.shadow(ctx, 120, 90, 110, 60, 0.6);
    Paint.shadow(ctx, 890, 88, 100, 56, 0.6);
  },
});
defineSprite('bo:co_crack', {
  width: 400,
  height: 320,
  anchorX: 200,
  anchorY: 160,
  paint(ctx, width, height, args, rng) {
    // the dent, then cracks running out from under where the hand lay
    Paint.shadow(ctx, 200, 160, 120, 92, 0.55);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? Paint.rgba(HOLLOW.light, 0.7) : Paint.darken(HOLLOW.dark, 0.3);
      const off = pass ? 0 : 2;
      ctx.beginPath();
      for (let i = 0; i < 11; i++) {
        const angle = (i / 11) * TAU + 0.25 * Math.sin(i * 7.3),
          len = 70 + 50 * Math.abs(Math.sin(i * 3.1));
        let x = 200 + Math.cos(angle) * 62,
          y = 160 + Math.sin(angle) * 48;
        ctx.moveTo(x + off, y + off);
        for (let k = 1; k <= 4; k++) {
          const jitter = Math.sin(i * 12.9 + k * 4.7) * 0.3,
            distance = 62 + (len * k) / 4;
          x = 200 + Math.cos(angle + jitter) * distance;
          y = 160 + Math.sin(angle + jitter) * distance * 0.78;
          ctx.lineTo(x + off, y + off);
          if (k === 2 && i % 2 === 0) {
            ctx.lineTo(x + Math.cos(angle + 1.1) * 22 + off, y + Math.sin(angle + 1.1) * 16 + off);
            ctx.moveTo(x + off, y + off);
          }
        }
      }
      ctx.lineWidth = pass === 0 ? 2.4 : 3.6;
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    // loose chips knocked out of the floor
    for (let i = 0; i < 12; i++) {
      const angle = rng.angle(),
        distance = rng.range(80, 150),
        x = 200 + Math.cos(angle) * distance,
        y = 160 + Math.sin(angle) * distance * 0.78,
        radius = rng.range(3, 6);
      Paint.poly(
        ctx,
        [
          x - radius,
          y,
          x,
          y - radius * 0.8,
          x + radius,
          y - radius * 0.2,
          x + radius * 0.6,
          y + radius * 0.7,
          x - radius * 0.5,
          y + radius * 0.6,
        ],
        i % 2 ? HOLLOW.midtone : HOLLOW.light,
        { lineWidth: 1, shade: 0.2, highlight: 0.1 },
      );
    }
  },
});
defineSprite('bo:co_stump', {
  width: 210,
  height: 150,
  anchorX: 105,
  anchorY: 84,
  paint(ctx, width, height, args, rng) {
    Paint.shadow(ctx, 110, 100, 92, 36, 0.6);
    const tones = [STONE_FRONT, STONE_MIDTONE, STONE, STONE_TOP];
    for (let i = 0; i < 11; i++) {
      const x = 30 + ((i * 37) % 130) + rng.range(-8, 8),
        y = 54 + (i % 3) * 20 + rng.range(-6, 6),
        size = rng.range(18, 34);
      stone(
        ctx,
        rng,
        [
          x,
          y,
          x + size,
          y - rng.range(2, 8),
          x + size + rng.range(2, 8),
          y + size * 0.6,
          x + size * 0.4,
          y + size * 0.8,
          x - 4,
          y + size * 0.5,
        ],
        tones[i % 4],
      );
    }
    // the stone that carried the runes lies face up
    stone(ctx, rng, [64, 44, 138, 38, 148, 78, 72, 86], STONE_TOP);
    cuts(ctx, [86, 62, 0, 106, 60, 1, 126, 58, 2], 9, 3);
    moss(ctx, rng, 100, 42, 30, 4);
    Paint.grain(ctx, 0, 0, width, height, rng, 1.5);
  },
});

// ---- the hands. Painted with the fingers toward the arena (down the screen) and the wrist toward the torso.
// The anchor is the middle of the back of the hand. Poses: 0 open (hover, bare), 1 fist (slam), 2 claw (grab),
// 3 edge-on (sweep; the fingers lead).
/** @type {Readonly<{ left: number, pose: number }>[]} the hand sprite's args: side 0 poses 0 to 3, then side 1 */
const HAND_ARGS = [];
for (let side = 0; side < 2; side++) {
  for (let handPose = 0; handPose < 4; handPose++) HAND_ARGS.push(Object.freeze({ left: 1 - side, pose: handPose }));
}
const HAND_RUNES = [-42, -20, 0, 0, -26, 1, 42, -20, 2],
  HAND_OFFSET_Y = 22;
defineSprite('bo:co_hand', {
  width: 270,
  height: 280,
  anchorX: 135,
  anchorY: 140 + HAND_OFFSET_Y,
  paint(ctx, width, height, args, rng) {
    const handPose = args.pose,
      mirror = args.left === 1 ? 1 : -1; // mirror flips x: the thumb is on the inside
    ctx.save();
    ctx.translate(135, 140);
    /**
     * Mirrors a point list in x, in place, for the hand that needs it.
     * @param {number[]} points x, y, ... in px
     * @returns {number[]} points
     */
    const mirrored = function (points) {
      if (mirror < 0) for (let i = 0; i < points.length; i += 2) points[i] = -points[i];
      return points;
    };
    if (handPose === 3) {
      // edge-on, for the sweep (the anchor is its middle): a narrow wrist, the tall heel of the hand with the thumb
      // folded on top, then three finger stones stepping down to the tip, which leads (toward +x * mirror)
      ctx.translate(0, HAND_OFFSET_Y);
      stone(ctx, rng, mirrored([-128, -22, -96, -28, -92, 30, -126, 26]), STONE_DEEP);
      stone(ctx, rng, mirrored([-98, -34, -62, -40, -58, 36, -94, 34]), STONE_FRONT);
      stone(ctx, rng, mirrored([-62, -30, 2, -34, 6, 46, -58, 44]), STONE_FRONT); // front of the heel
      stone(ctx, rng, mirrored([-64, -50, 0, -54, 2, -30, -62, -28]), STONE_TOP); // its top
      stone(ctx, rng, mirrored([-44, -66, -4, -70, 10, -52, -50, -48]), STONE_MIDTONE); // the thumb
      stone(ctx, rng, mirrored([2, -46, 44, -44, 46, -22, 4, -26]), STONE_TOP);
      stone(ctx, rng, mirrored([4, -26, 46, -22, 48, 42, 6, 46]), STONE_MIDTONE);
      stone(ctx, rng, mirrored([44, -38, 84, -32, 86, -14, 48, -18]), STONE);
      stone(ctx, rng, mirrored([48, -18, 86, -14, 86, 36, 50, 42]), STONE_FRONT);
      stone(ctx, rng, mirrored([84, -26, 118, -16, 122, 0, 88, -8]), STONE);
      stone(ctx, rng, mirrored([88, -8, 122, 0, 116, 28, 88, 34]), STONE_DEEP);
      moss(ctx, rng, mirror * -30, -52, 26, 4);
      chips(ctx, rng, -100, -30, 100, 36, 10);
      cuts(ctx, mirrored([-46, 6, 0, -26, 4, 1, -6, 8, 2]), 9, 3);
    } else {
      // the wrist: two courses of stone, the upper one broken off, wet with Gloam
      gloamDab(ctx, 0, -118, 60, 0.8);
      stone(ctx, rng, mirrored([-36, -112, 34, -116, 44, -84, -44, -80]), STONE_FRONT);
      stone(ctx, rng, mirrored([-50, -84, 50, -88, 60, -52, -60, -48]), STONE_MIDTONE);
      // the thumb, on the inside
      if (handPose === 1) stone(ctx, rng, mirrored([58, 6, 96, 0, 104, 34, 70, 50]), STONE_FRONT);
      else if (handPose === 2) {
        stone(ctx, rng, mirrored([74, -12, 112, -34, 128, -10, 96, 16]), STONE_MIDTONE);
        stone(ctx, rng, mirrored([108, -8, 132, -6, 128, 34, 104, 30]), STONE_FRONT);
      } else {
        stone(ctx, rng, mirrored([74, -8, 108, -22, 122, 6, 94, 22]), STONE_MIDTONE);
        stone(ctx, rng, mirrored([98, 14, 124, 10, 122, 46, 100, 46]), STONE_FRONT);
      }
      // the fingers: three, of two stones each. Fist: the knuckles only, the fingers folded under.
      const fingerOffsets = [-52, 0, 52],
        splay = handPose === 2 ? 0.34 : 0.07;
      for (let k = 0; k < 3; k++) {
        const fingerX = fingerOffsets[k],
          splayAngle = (k - 1) * splay,
          splayCos = Math.cos(splayAngle),
          splaySin = Math.sin(splayAngle);
        /**
         * Turns a finger stone's points about the knuckle by the splay, in place, then mirrors them.
         * @param {number[]} points x, y, ... in px
         * @returns {number[]} points
         */
        const turned = function (points) {
          for (let i = 0; i < points.length; i += 2) {
            const pointX = points[i],
              pointY = points[i + 1] - 40;
            points[i] = fingerX + pointX * splayCos - pointY * splaySin;
            points[i + 1] = 40 + pointX * splaySin + pointY * splayCos;
          }
          return mirrored(points);
        };
        if (handPose === 1) {
          stone(ctx, rng, turned([-23, 36, 23, 36, 24, 62, -24, 62]), k === 1 ? STONE_TOP : STONE);
          stone(ctx, rng, turned([-24, 62, 24, 62, 21, 80, -21, 80]), STONE_DEEP);
        } else {
          const extra = handPose === 2 ? 12 : 0;
          stone(ctx, rng, turned([-23, 38, 23, 38, 22, 76 + extra, -22, 76 + extra]), k === 1 ? STONE_TOP : STONE);
          stone(ctx, rng, turned([-21, 76 + extra, 21, 76 + extra, 17, 106 + extra, -17, 106 + extra]), STONE_MIDTONE);
          const lowest = turned([-17, 106 + extra, 17, 106 + extra, 15, 116 + extra, -15, 116 + extra]);
          stone(ctx, rng, lowest, STONE_DEEP, true);
        }
      }
      // the back of the hand: a block of stacked hewn stones, with a dark front edge under it
      stone(ctx, rng, mirrored([-78, 30, 78, 28, 76, 46, -76, 48]), STONE_DEEP);
      stone(ctx, rng, mirrored([-74, -50, -6, -53, -4, -6, -84, -6]), STONE_TOP);
      stone(ctx, rng, mirrored([-6, -53, 70, -52, 82, -8, -4, -6]), Paint.lighten(STONE, 0.05));
      stone(ctx, rng, mirrored([-84, -6, -28, -6, -26, 36, -78, 38]), STONE);
      stone(ctx, rng, mirrored([-28, -6, 30, -7, 30, 35, -26, 36]), STONE_TOP);
      stone(ctx, rng, mirrored([30, -7, 82, -8, 78, 34, 30, 35]), STONE_MIDTONE);
      moss(ctx, rng, mirror * -30, -50, 36, 6);
      moss(ctx, rng, mirror * 46, -50, 16, 3);
      moss(ctx, rng, 0, -86, 30, 3);
      chips(ctx, rng, -76, -46, 76, 32, 12);
      cuts(ctx, mirrored(HAND_RUNES.slice()), 12, 4);
    }
    ctx.restore();
    Paint.grain(ctx, 0, 0, width, height, rng, 1.5);
  },
});

// ---- the Gloam that drags it loose (bar 3): a slow tendril, painted lying to the right from its root
defineSprite('bo:co_tendril', {
  width: 260,
  height: 90,
  anchorX: 14,
  anchorY: 45,
  paint(ctx) {
    for (let i = 0; i < 13; i++) {
      const fraction = i / 12;
      gloamDab(ctx, 24 + fraction * 206, 45 + Math.sin(fraction * 5) * 12, 44 - fraction * 24, 0.9 - fraction * 0.15);
    }
    ctx.globalAlpha = 0.35;
    for (let i = 0; i < 6; i++) {
      const fraction = i / 5;
      glow(ctx, 30 + fraction * 190, 45 + Math.sin(fraction * 5 + 0.6) * 12 + 8, 12 - fraction * 5, GLOAM_LIP, 0.5);
    }
    ctx.globalAlpha = 1;
  },
});
// The strain: cracks across a shoulder with the Gloam in them.
defineSprite('bo:co_strain', {
  width: 380,
  height: 250,
  anchorX: 190,
  anchorY: 125,
  paint(ctx, width, height, args, rng) {
    ctx.save();
    const left = args.side === 0;
    if (left) ctx.translate(190 + 275, 125 - 5);
    else ctx.translate(190 - 260, 125 - 12);
    const lines = left
      ? [
          -400, -30, -360, -52, -330, -30, -296, -46, -250, -20, -220, -40, -186, -14, -150, -30, -330, -30, -322, 10,
          -340, 44, -220, -40, -206, 6, -214, 50,
        ]
      : [150, -20, 190, -40, 226, -18, 270, -36, 312, -12, 350, -30, 378, -8, 270, -36, 262, 8, 276, 56];
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass ? GLOAM : Paint.rgba(GLOAM_LIP, 0.55);
      ctx.lineWidth = pass ? 4 : 7;
      ctx.beginPath();
      const first = left ? 16 : 14;
      ctx.moveTo(lines[0], lines[1]);
      for (let i = 2; i < first; i += 2) ctx.lineTo(lines[i], lines[i + 1]);
      for (let i = first; i < lines.length; i += 6) {
        ctx.moveTo(lines[i], lines[i + 1]);
        ctx.lineTo(lines[i + 2], lines[i + 3]);
        ctx.lineTo(lines[i + 4], lines[i + 5]);
      }
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    for (let i = 0; i < 5; i++) {
      gloamDab(ctx, (left ? -400 : 150) + i * (left ? 60 : 56), (left ? -30 : -22) + rng.range(-8, 14), 26, 0.5);
    }
    ctx.restore();
  },
});
// A shoulder with its cracks already on it: what bar 3 shows whenever nothing is easing (one blit, not two).
defineSprite('bo:co_shoulder_torn', {
  width: 380,
  height: 250,
  anchorX: 190,
  anchorY: 125,
  paint(ctx, width, height, args) {
    const shoulder = args.side === 0 ? ARGS_SHOULDER_LEFT : ARGS_SHOULDER_RIGHT;
    ctx.drawImage(Sprites.get('bo:co_shoulder', shoulder).canvas, 0, 0, width, height);
    ctx.drawImage(Sprites.get('bo:co_strain', shoulder).canvas, 0, 0, width, height);
  },
});
// A falling stone (the rubble) and its little shadow.
defineSprite('bo:co_rock', {
  width: 70,
  height: 70,
  anchorX: 35,
  anchorY: 38,
  paint(ctx, width, height, args, rng) {
    stone(ctx, rng, [12, 30, 26, 10, 48, 12, 60, 34, 50, 56, 22, 58], STONE_MIDTONE);
    stone(ctx, rng, [12, 30, 26, 10, 48, 12, 44, 30, 24, 34], STONE_TOP);
    chips(ctx, rng, 16, 14, 54, 52, 4);
    Paint.grain(ctx, 0, 0, width, height, rng, 1.5);
  },
});

defineFx('co_dust', {
  count: [5, 8],
  speed: [10, 50],
  angle: Math.PI / 2,
  spread: 1.2,
  life: [0.6, 1.2],
  size: [6, 12],
  sizeEnd: 2,
  color: [Paint.mix(STONE, HOLLOW.midtone, 0.4), HOLLOW.light],
  alpha: 0.4,
  gravity: 60,
  drag: 1.5,
  shape: 'smoke',
});
defineFx('co_puff', {
  count: [3, 4],
  speed: [70, 170],
  spread: 0.7,
  life: [0.5, 0.9],
  size: [12, 20],
  sizeEnd: 2.2,
  color: [Paint.mix(STONE, HOLLOW.midtone, 0.3), HOLLOW.light, HOLLOW.midtone],
  alpha: 0.6,
  drag: 3.5,
  shape: 'smoke',
});
defineFx('co_grit', {
  count: [3, 5],
  speed: [20, 80],
  angle: Math.PI / 2,
  spread: 0.7,
  life: [0.5, 0.9],
  size: [2, 4],
  sizeEnd: 0.5,
  color: [STONE, STONE_FRONT],
  gravity: 500,
  drag: 0.4,
  spin: 6,
  shape: 'shard',
});
defineFx('co_release', {
  count: [10, 14],
  speed: [10, 60],
  angle: -Math.PI / 2,
  spread: 2.2,
  life: [1.0, 1.8],
  size: [2, 5],
  sizeEnd: 0,
  color: [HERO.gold, HERO.flame],
  gravity: -30,
  drag: 1,
  shape: 'mote',
  add: true,
  unscaled: true,
});
defineFx('co_gloam_out', {
  count: [5, 8],
  speed: [20, 70],
  angle: -Math.PI / 2,
  spread: 1.6,
  life: [0.8, 1.4],
  size: [8, 16],
  sizeEnd: 2.2,
  color: [GLOAM, HOLLOW.alternate],
  alpha: 0.6,
  gravity: -40,
  drag: 1,
  shape: 'smoke',
  unscaled: true,
});

// ---- the art's own state, kept on the boss's data and made on the first frame it is drawn
const MARKS = 6;
/**
 * The art's own state, kept on the boss's data as `art` and made on the first frame it is drawn. The pose values
 * ease toward the fight's state every frame.
 * @typedef {object} ColossusArt
 * @property {number} t the renderer time of the last pose step
 * @property {number} phase the phase last drawn
 * @property {number} phaseTime when that phase began, renderer time
 * @property {number} open how far the chest's arch stones are parted
 * @property {number} bow the bow forward (more than 0) or the lean back (less than 0)
 * @property {number} sag how far the shoulders sag
 * @property {number} rise how far it rises (less than 0) or sinks, px
 * @property {number} charge how far the eye gathers its beam
 * @property {number} shrug how far the shoulders shrug
 * @property {number} jolt the lurch of bar 3, easing back to 0
 * @property {number} joltAt when the next lurch comes, renderer time
 * @property {number} strain how hard it strains against the Gloam
 * @property {number} veil how far the veil is up
 * @property {Float32Array} marks the floor marks where hands came down: x, y and time for each of MARKS
 * @property {number} markIndex the mark written next
 * @property {number} headX the head's x this frame, px
 * @property {number} headY the head's y this frame, px
 * @property {number} headTilt the head's tilt, radians
 * @property {number} eyeX the eye's x this frame, px
 * @property {number} eyeY the eye's y this frame, px
 * @property {number} dustAt when dust may fall again, renderer time
 * @property {number} done the renderer time of the frame the pose was last stepped for
 */
/**
 * Whether an entity is the Colossus, so its data is the Colossus's.
 * @param {import('../../entities.js').Entity | null} entity the entity, or null
 * @returns {entity is ColossusEntity} true for the Colossus
 */
export function isColossus(entity) {
  return entity !== null && entity.kind === 'colossus';
}
/**
 * The art's state on the boss's data, made on first use.
 * @param {ColossusData} data the boss's data
 * @returns {ColossusArt} its art state
 */
function artOf(data) {
  if (data.art) return data.art;
  data.art = {
    t: -99,
    phase: 1,
    phaseTime: -99,
    open: 0,
    bow: 0,
    sag: 0,
    rise: 0,
    charge: 0,
    shrug: 0,
    jolt: 0,
    joltAt: 0,
    strain: 0,
    veil: 1,
    marks: new Float32Array(MARKS * 3),
    markIndex: 0,
    headX: 0,
    headY: 0,
    headTilt: 0,
    eyeX: 0,
    eyeY: 0,
    dustAt: 0,
    done: -1,
  };
  for (let i = 0; i < MARKS; i++) data.art.marks[i * 3 + 2] = -99;
  return data.art;
}
/**
 * Marks the floor where a hand came down.
 * @param {ColossusData} data the boss's data
 * @param {number} x world x, px
 * @param {number} y world y, px
 */
function markSlam(data, x, y) {
  const art = artOf(data),
    mark = art.markIndex;
  art.marks[mark * 3] = x;
  art.marks[mark * 3 + 1] = y;
  art.marks[mark * 3 + 2] = Renderer.time;
  art.markIndex = (mark + 1) % MARKS;
}

/**
 * Advances the pose values once a frame (cosmetic time): everything eases, nothing snaps.
 * @param {ColossusEntity} boss the boss entity
 * @returns {ColossusArt} its art state, stepped to this frame
 */
function pose(boss) {
  const data = boss.data,
    art = artOf(data),
    now = Renderer.time;
  let dt = now - art.t;
  if (dt < 0) dt = 0;
  if (dt > 0.25) {
    dt = 9;
  } // not drawn for a while (off screen, a paused tab): take up the pose at once
  else if (dt > 0.05) dt = 0.05;
  if (art.done === now) return art;
  art.t = now;
  art.done = now;
  const dying = boss.stun > 50,
    staggered = !dying && boss.stun > 0;
  if (data.phase !== art.phase) {
    art.phase = data.phase;
    art.phaseTime = now;
  }
  const beam = data.beam && data.beam.on && data.beam.tag === 'beam' ? data.beam : null,
    lance = data.lance && data.lance.on && data.lance.tag === 'lance' ? data.lance : null;
  const warnBeam = (beam && !beam.fired) || (lance && !lance.fired),
    liveBeam = (beam && beam.fired) || (lance && lance.fired);
  let open = data.phase > 1 ? smoothstep(data.open) : 0,
    bow = 0,
    sag = 0,
    rise = 0,
    charge = 0,
    shrug = 0,
    strain = 0,
    veil = data.phase === 2 && data.veil === 'up' ? 1 : 0;
  if (data.phase === 3) {
    rise = -12;
    strain = 1;
    open = 1 + Math.sin(now * 6.3) * 0.03;
  }
  if (warnBeam) {
    charge = 1;
    bow = 0.3;
  } else if (liveBeam) {
    charge = 0.8;
    bow = 0.2;
  }
  if (data.pose === 'rubble' && data.poseTimer < 0.9) shrug = 1;
  if (data.pose === 'ring' && data.poseTimer < 1.0) {
    open = 0.3;
    shrug = 0.5;
  } else if (data.pose === 'ring' && data.poseTimer < 1.5) open = 1.25;
  if (data.pose === 'break' && data.poseTimer < 1.6) {
    rise = -24;
    shrug = 1;
  }
  if (staggered && data.phase === 2) {
    bow = 0.8;
    sag = 1;
    open = 1.25;
  }
  if (staggered && data.phase === 3) {
    bow = -0.6;
    sag = 0.4;
    open = 1.3;
    rise = -4;
  }
  if (dying) {
    const progress = smoothstep((now - data.dieAt) / 1.3);
    bow = progress;
    sag = progress;
    rise = 6 * progress;
    open = 1.25;
    strain = 1 - progress;
    charge = 0;
    shrug = 0;
    veil = 0;
  }
  art.open = easeToward(art.open, open, data.pose === 'ring' && data.poseTimer >= 1.0 ? 14 : 5, dt);
  art.bow = easeToward(art.bow, bow, dying ? 6 : 4, dt);
  art.sag = easeToward(art.sag, sag, 3, dt);
  art.rise = easeToward(art.rise, rise, rise > art.rise ? 9 : 2.5, dt);
  art.charge = easeToward(art.charge, charge, 3, dt);
  art.shrug = easeToward(art.shrug, shrug, 8, dt);
  art.strain = easeToward(art.strain, strain, 1.2, dt);
  art.veil = easeToward(art.veil, veil, 3.5, dt);
  // bar 3: every few breaths the Gloam hauls on it and it lurches
  if (data.phase === 3 && !dying && !staggered && now > art.joltAt) {
    art.joltAt = now + 2.3 + Math.sin(now * 1.7) * 0.5;
    art.jolt = 1;
    Particles.emit('co_dust', boss.x - 300, boss.y - 20);
    Particles.emit('co_dust', boss.x + 280, boss.y - 10);
    Particles.emit('co_grit', boss.x - 180, boss.y + 60);
    Particles.emit('co_grit', boss.x + 200, boss.y + 70);
  }
  art.jolt = easeToward(art.jolt, 0, 5, dt > 1 ? 0 : dt);
  if (art.shrug > 0.5 && now > art.dustAt) {
    art.dustAt = now + 0.18;
    Particles.emit('co_dust', boss.x + Math.sin(now * 31) * 330, boss.y - 30);
    Particles.emit('co_grit', boss.x + Math.sin(now * 17) * 300, boss.y + 40);
  }
  if (dying && now > art.dustAt) {
    art.dustAt = now + 0.12;
    Particles.emit('co_gloam_out', boss.x + Math.sin(now * 23) * 320, boss.y - 20);
    Particles.emit('co_release', boss.x + Math.sin(now * 13) * 60, boss.y + HEART_DY);
  }
  // where the head and its eye are this frame
  const breath = Math.sin(now * 0.9) * 2;
  const look = dying || staggered ? Math.PI / 2 : data.look,
    lookX = Math.cos(look);
  art.headTilt =
    lookX * 0.05 * (1 - Math.abs(art.bow)) -
    art.bow * 0.05 +
    art.strain * (0.07 + Math.sin(now * 0.8) * 0.025) +
    art.jolt * 0.04;
  art.headX = boss.rx + lookX * 4;
  art.headY = boss.ry + art.rise + breath * 1.4 + (art.bow > 0 ? art.bow * 13 : art.bow * 7) - art.shrug * 3;
  art.eyeX = art.headX - Math.sin(art.headTilt) * EYE_DY;
  art.eyeY = art.headY + Math.cos(art.headTilt) * EYE_DY;
  return art;
}

// ---- layer 3: on the floor
/**
 * Layer 3 (on the floor): the torso's shadow, the cracks where a hand came down, the hands' shadows and the shadows
 * of the falling stones.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./colossus.js').ColossusData>} boss the boss entity
 */
export function drawDecal(ctx, boss) {
  const data = boss.data,
    art = pose(boss);
  // the torso's shadow falls onto the arena under it; bigger when it has torn free
  const scale = 1 + -art.rise * 0.012;
  Sprites.drawTransformed(ctx, Sprites.get('bo:co_cast', ARGS_NONE), boss.rx + 8, boss.ry + 34, 0, scale, scale, 0.85);
  // cracks where a hand came down
  const crack = Sprites.get('bo:co_crack', ARGS_NONE);
  for (let i = 0; i < MARKS; i++) {
    const age = Renderer.time - art.marks[i * 3 + 2];
    if (age < -1 || age > 16) continue;
    Sprites.drawTransformed(
      ctx,
      crack,
      art.marks[i * 3] - boss.x + boss.rx,
      art.marks[i * 3 + 1] - boss.y + boss.ry,
      0,
      i % 2 ? -1 : 1,
      1,
      age > 12 ? (16 - age) / 4 : 1,
    );
  }
  // the hands' shadows: wide and soft from on high, tight and heavy near the floor
  for (let i = 0; i < 2; i++) {
    const hand = data.hands[i];
    if (!hand || hand.dead) continue;
    const lift = handZ(hand),
      alpha = 0.95 - lift * 0.004,
      shadowRadius = 128 + lift * 0.35;
    Paint.shadow(
      ctx,
      hand.rx + 16 + lift * 0.2,
      hand.ry + 22 + lift * 0.3,
      shadowRadius,
      shadowRadius * 0.78,
      alpha < 0.4 ? 0.4 : alpha,
    );
  }
  // falling stones announce themselves with a shadow that tightens
  const list = data.atk;
  for (let i = 0; i < list.length; i++) {
    const slot = list[i];
    if (!slot.on || slot.fired || slot.tag !== 'rubble') continue;
    const fraction = slot.t / slot.warn;
    Paint.shadow(
      ctx,
      slot.x - boss.x + boss.rx,
      slot.y - boss.y + boss.ry,
      20 + fraction * 26,
      12 + fraction * 16,
      0.25 + fraction * 0.5,
    );
  }
}

// ---- layer 5: the torso
/**
 * Layer 5: the torso (shoulders, the heart under its arch stones, the head and its lantern-eye), the stumps of
 * broken hands, falling stones, the ring of gloam-fire and the beams.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./colossus.js').ColossusData>} boss the boss entity
 */
export function drawBody(ctx, boss) {
  const data = boss.data,
    art = pose(boss),
    now = Renderer.time,
    dying = boss.stun > 50;
  const breath = Math.sin(now * 0.9) * 2,
    bodyY = boss.ry + art.rise + breath;
  const joltX = art.jolt * Math.sin(now * 40) * 3 + (art.shrug > 0.3 ? Math.sin(now * 55) * 1.5 * art.shrug : 0);
  const lean = data.phase > 2 ? Math.sin(now * 0.8) * 0.012 : 0;
  const hit = boss.flash > 0 ? 0.35 : 0;
  const chest = Sprites.get('bo:co_chest', ARGS_NONE);
  Sprites.drawTransformed(ctx, chest, boss.rx + joltX, bodyY, lean, 1, 1, 1);
  if (hit > 0) Sprites.drawTransformed(ctx, Sprites.flash(chest), boss.rx + joltX, bodyY, lean, 1, 1, hit);
  // the shoulders heave one after the other; the bigger one sinks when it is spent
  const shoulderLeft = Sprites.get('bo:co_shoulder', ARGS_SHOULDER_LEFT),
    shoulderRight = Sprites.get('bo:co_shoulder', ARGS_SHOULDER_RIGHT);
  // torn free, it stands twisted: the big shoulder dragged up, the other down
  const shoulderLeftY =
      bodyY +
      SHOULDER_LEFT_Y +
      Math.sin(now * 0.9 - 0.9) * 2.2 +
      art.sag * 10 -
      art.shrug * 7 -
      art.jolt * 5 -
      art.strain * 10,
    shoulderRightY =
      bodyY +
      SHOULDER_RIGHT_Y +
      Math.sin(now * 0.9 - 1.7) * 1.8 +
      art.sag * 4 -
      art.shrug * 5 +
      art.jolt * 3 +
      art.strain * 5;
  // steady: the cracks are fully in and lie within a quarter pixel of where the stone is, so stone and cracks are one sprite
  const torn = art.strain > 0.995 && art.sag + art.jolt < 0.06 && !dying;
  Sprites.drawTransformed(
    ctx,
    torn ? Sprites.get('bo:co_shoulder_torn', ARGS_SHOULDER_LEFT) : shoulderLeft,
    boss.rx + SHOULDER_LEFT_X + joltX,
    shoulderLeftY,
    lean - art.sag * 0.02 - art.jolt * 0.02 + art.strain * 0.035,
    1,
    1,
    1,
  );
  Sprites.drawTransformed(
    ctx,
    torn ? Sprites.get('bo:co_shoulder_torn', ARGS_SHOULDER_RIGHT) : shoulderRight,
    boss.rx + SHOULDER_RIGHT_X + joltX,
    shoulderRightY,
    lean + art.jolt * 0.015 + art.strain * 0.03,
    1,
    1,
    1,
  );
  if (hit > 0) {
    Sprites.drawTransformed(
      ctx,
      Sprites.flash(shoulderLeft),
      boss.rx + SHOULDER_LEFT_X + joltX,
      shoulderLeftY,
      lean,
      1,
      1,
      hit,
    );
    Sprites.drawTransformed(
      ctx,
      Sprites.flash(shoulderRight),
      boss.rx + SHOULDER_RIGHT_X + joltX,
      shoulderRightY,
      lean,
      1,
      1,
      hit,
    );
  }
  if (art.strain > 0.02) {
    if (!torn) {
      Sprites.drawTransformed(
        ctx,
        Sprites.get('bo:co_strain', ARGS_SHOULDER_LEFT),
        boss.rx + SHOULDER_LEFT_X + joltX,
        shoulderLeftY,
        lean + art.strain * 0.035,
        1,
        1,
        art.strain,
      );
      Sprites.drawTransformed(
        ctx,
        Sprites.get('bo:co_strain', ARGS_SHOULDER_RIGHT),
        boss.rx + SHOULDER_RIGHT_X + joltX,
        shoulderRightY,
        lean + art.strain * 0.03,
        1,
        1,
        art.strain,
      );
    }
    // bar 3: the Gloam has it by the shoulders and hauls: slow tendrils over the stone, from behind and above
    const tendril = Sprites.get('bo:co_tendril', ARGS_NONE);
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1,
        place = i % 3,
        x = boss.rx + side * (170 + place * 105),
        y = (side < 0 ? shoulderLeftY : shoulderRightY) - 96 + place * 14 + (side > 0 ? 18 : 0);
      Sprites.drawTransformed(
        ctx,
        tendril,
        x,
        y,
        Math.PI / 2 + side * (0.5 - place * 0.3) + Math.sin(now * (0.7 + place * 0.2) + i) * 0.14,
        0.62 + art.jolt * 0.08,
        0.62,
        art.strain * 0.7,
      );
    }
  }
  // the heart: the Everwick in the hollow, the veil, then the arch stones and the keystone over it
  const heartX = boss.rx + joltX,
    heartY = bodyY + HEART_DY;
  if (data.phase > 1 || art.open > 0.02) {
    const glowSize = 50 + Math.sin(now * 7.3) * 2.5 + Math.sin(now * 11.9) * 1.5;
    flame(ctx, heartX + Math.sin(now * 2.1) * 1.5, heartY + 26, glowSize, HERO.gold, 1);
    if (art.veil > 0.02) {
      // soft sheets, slowly turning over; a damp lip where they hang lowest
      for (let i = 0; i < 3; i++) {
        glow(
          ctx,
          heartX + Math.sin(now * 0.6 + i * 2.1) * 18,
          heartY - 4 + Math.cos(now * 0.5 + i * 2.3) * 12 + (1 - art.veil) * 40,
          74 + (i % 2) * 12,
          GLOAM,
          art.veil * 0.62,
        );
      }
      for (let i = 0; i < 5; i++) {
        glow(
          ctx,
          heartX - 52 + i * 26 + Math.sin(now * 0.8 + i) * 6,
          heartY + 22 + Math.sin(now * 1.1 + i * 2) * 7 + (i % 2) * 8,
          20,
          GLOAM_LIP,
          art.veil * 0.55,
        );
      }
    }
  }
  for (let i = 0; i < RIBS; i++) {
    // each stone leans back about its outer end, one a moment after the other: fingers uncurling
    const uncurl = clamp(art.open * 1.25 - (i % 3) * 0.12 - (i > 2 ? 0.06 : 0), 0, 1.3);
    const middleAngle = RIB_ANGLE0 + (i + 0.5) * RIB_STEP,
      pointX = Math.cos(middleAngle) * RIB_RADIUS_OUT,
      pointY = Math.sin(middleAngle) * RIB_RADIUS_OUT * RIB_RADIUS_Y,
      sprite = Sprites.get('bo:co_rib', RIB_ARGS[i]);
    ctx.save();
    ctx.translate(
      heartX + pointX + Math.cos(middleAngle) * uncurl * 15,
      heartY + pointY + Math.sin(middleAngle) * uncurl * 12,
    );
    ctx.rotate(middleAngle);
    ctx.scale(1 - 0.38 * (uncurl > 1 ? 1 + (uncurl - 1) * 0.5 : uncurl), 1 - uncurl * 0.06);
    ctx.rotate(-middleAngle);
    ribBlit(ctx, sprite, i, pointX, pointY);
    if (hit > 0 && data.phase > 1) {
      ctx.globalAlpha = 0.7;
      ribBlit(ctx, Sprites.flash(sprite), i, pointX, pointY);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
  const openness = art.open > 1 ? 1 : art.open;
  Sprites.drawTransformed(
    ctx,
    Sprites.get('bo:co_key', KEY_ARGS[0]),
    heartX - openness * 60,
    heartY + openness * 34,
    -openness * 0.9,
    1 - openness * 0.12,
    1 - openness * 0.12,
    1,
  );
  Sprites.drawTransformed(
    ctx,
    Sprites.get('bo:co_key', KEY_ARGS[1]),
    heartX + openness * 60,
    heartY + openness * 36,
    openness * 0.9,
    1 - openness * 0.12,
    1 - openness * 0.12,
    1,
  );
  // the head, turned a little to whoever it watches
  const head = Sprites.get('bo:co_head', A_HEAD);
  Sprites.drawTransformed(ctx, head, art.headX + joltX, art.headY - HEAD_Y, art.headTilt, HEAD_K, HEAD_K, 1);
  if (hit > 0) {
    Sprites.drawTransformed(
      ctx,
      Sprites.flash(head),
      art.headX + joltX,
      art.headY - HEAD_Y,
      art.headTilt,
      HEAD_K,
      HEAD_K,
      hit,
    );
  }
  // the lantern-eye: a small flame standing in the niche, leaning toward the hero; low when the head is bowed
  const look = dying || boss.stun > 0 ? Math.PI / 2 : data.look,
    lookX = Math.cos(look),
    lookY = Math.sin(look);
  const eyeSize = (dying ? 22 : 26) * (1 + art.charge * 0.55) + Math.sin(now * 9) * 1.2;
  ctx.save();
  ctx.translate(
    art.eyeX + joltX + lookX * 11,
    art.eyeY + 15 + (lookY > 0 ? lookY * 4 : 0) + (art.bow > 0 ? art.bow * 6 : 0),
  );
  ctx.rotate(lookX * 0.42);
  flame(ctx, 0, 0, eyeSize, HERO.gold, dying ? 0.9 : boss.stun > 0 && data.phase === 2 ? 0.55 : 1);
  ctx.restore();
  // stumps of the broken hands lie where they fell
  for (let i = 0; i < 2; i++) {
    if (data.stumps[i * 2] > 0) {
      Sprites.drawTransformed(
        ctx,
        Sprites.get('bo:co_stump', ARGS_NONE),
        data.stumps[i * 2] - boss.x + boss.rx,
        data.stumps[i * 2 + 1] - boss.y + boss.ry,
        0,
        i ? -1 : 1,
        1,
        1,
      );
    }
  }
  // stones on their way down
  const list = data.atk,
    rock = Sprites.get('bo:co_rock', ARGS_NONE);
  for (let i = 0; i < list.length; i++) {
    const slot = list[i];
    if (!slot.on || slot.fired || slot.tag !== 'rubble') continue;
    const left = slot.warn - slot.t;
    if (left > 0.45) continue;
    Sprites.drawTransformed(
      ctx,
      rock,
      slot.x - boss.x + boss.rx,
      slot.y - boss.y + boss.ry - left * left * 2600,
      i * 1.1 + left * 6,
      1.2,
      1.2,
      1,
    );
  }
  // the ring of gloam-fire as it runs out over the floor
  for (let i = 0; i < list.length; i++) {
    const slot = list[i];
    if (!slot.on || !slot.fired || slot.tag !== 'ring' || slot.live <= 0) continue;
    const fraction = (slot.t - slot.warn) / slot.live,
      radius = slot.p1 + (slot.p2 - slot.p1) * fraction,
      x = slot.x - boss.x + boss.rx,
      y = slot.y - boss.y + boss.ry;
    ctx.globalAlpha = 0.5 * (1 - fraction * 0.4);
    ctx.strokeStyle = GLOAM;
    ctx.lineWidth = slot.p3 * 1.15;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 0.85 * (1 - fraction * 0.3);
    ctx.strokeStyle = FIRE;
    ctx.lineWidth = slot.p3 * 0.5;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // the eye-beam and the lance, from the niche
  const beam = data.beam;
  if (beam && beam.on && beam.fired && beam.tag === 'beam') {
    const fraction = (beam.t - beam.warn) / beam.live,
      beamAngle = beam.p1 + angleDifference(beam.p1, beam.p2) * fraction;
    beamStroke(
      ctx,
      art.eyeX + joltX,
      art.eyeY + 6,
      beam.x + Math.cos(beamAngle) * 900 - boss.x + boss.rx,
      beam.y + Math.sin(beamAngle) * 900 - boss.y + boss.ry,
      14,
    );
  }
  const lance = data.lance;
  if (lance && lance.on && lance.fired && lance.tag === 'lance') {
    beamStroke(ctx, art.eyeX + joltX, art.eyeY + 6, lance.p1 - boss.x + boss.rx, lance.p2 - boss.y + boss.ry, 20);
  }
}
/**
 * The eye's beam as two strokes: its edge, then its core.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x1 start x, px
 * @param {number} y1 start y, px
 * @param {number} x2 end x, px
 * @param {number} y2 end y, px
 * @param {number} width its width, px
 */
function beamStroke(ctx, x1, y1, x2, y2, width) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = BEAM_EDGE;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = width * 1.9;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.strokeStyle = BEAM_COLOR;
  ctx.globalAlpha = 1;
  ctx.lineWidth = width * 0.7;
  ctx.stroke();
  ctx.lineCap = 'butt';
}

// ---- layer 9: light
/**
 * Layer 9: the light of the eye and the heart, the runes on a bare hand, the runes of its chest once it is
 * released, and the light of the ring of gloam-fire and the beams.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./colossus.js').ColossusData>} boss the boss entity
 * @returns {void}
 */
export function drawGlow(ctx, boss) {
  const data = boss.data,
    art = pose(boss),
    now = Renderer.time,
    dying = boss.stun > 50;
  const bodyY = boss.ry + art.rise;
  glow(
    ctx,
    art.eyeX,
    art.eyeY + 8,
    110 + art.charge * 130,
    HERO.gold,
    0.6 + art.charge * 0.35 + Math.sin(now * (6 + art.charge * 20)) * 0.06,
  );
  if (art.charge > 0.3) glow(ctx, art.eyeX, art.eyeY + 6, 40 + art.charge * 30, HERO.flame, art.charge * 0.8);
  if (data.phase > 1) {
    const open = 1 - art.veil;
    glow(ctx, boss.rx, bodyY + HEART_DY, 90 + open * 150, HERO.gold, 0.22 + open * 0.6 + Math.sin(now * 5) * 0.04);
    if (open > 0.5) glow(ctx, boss.rx, bodyY + HEART_DY + 4, 46, HERO.flame, 0.7);
  }
  if (data.reflected > 0 || (boss.stun > 0 && data.phase === 3 && !dying)) {
    glow(ctx, art.eyeX, art.eyeY, 260, HERO.flame, 0.6);
  }
  handRuneLight(ctx, data, now);
  if (dying && data.dieAt >= 0) chestRuneLight(ctx, boss, bodyY, now);
  attackLight(ctx, boss, art);
}
/**
 * The three runes on the back of each hand that is bare, lit and pulsing, with a glow over them.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('./colossus.js').ColossusData} data the boss's data, with its two hands
 * @param {number} now the renderer's time in seconds
 * @returns {void}
 */
function handRuneLight(ctx, data, now) {
  for (let i = 0; i < 2; i++) {
    const hand = data.hands[i];
    if (!hand || hand.dead || !(hand.data.exposed > 0)) continue;
    const pulse = 0.75 + Math.sin(now * 9) * 0.25;
    glow(ctx, hand.rx, hand.ry - 22 - HAND_OFFSET_Y, 120, HERO.gold, 0.45 * pulse);
    ctx.strokeStyle = RUNE_LIT;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    handRunes(ctx, hand, 0);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineCap = 'butt';
  }
}
/**
 * Once the Colossus is released: the runes of its chest wake one after another, and the heart's light comes up steady.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./colossus.js').ColossusData>} boss the boss entity
 * @param {number} bodyY the y its body is drawn at
 * @param {number} now the renderer's time in seconds
 * @returns {void}
 */
function chestRuneLight(ctx, boss, bodyY, now) {
  const progress = (now - boss.data.dieAt) / 1.3;
  ctx.strokeStyle = RUNE_LIT;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < CHEST_RUNES.length; i += 3) {
    const alpha = smoothstep(progress * 2.2 - i / CHEST_RUNES.length);
    if (alpha <= 0) continue;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    rune(ctx, boss.rx + CHEST_RUNES[i], bodyY + CHEST_RUNES[i + 1], 9, CHEST_RUNES[i + 2]);
    ctx.stroke();
    glow(ctx, boss.rx + CHEST_RUNES[i], bodyY + CHEST_RUNES[i + 1], 34, HERO.gold, alpha * 0.5);
  }
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  glow(ctx, boss.rx, bodyY + HEART_DY, 150 + 220 * smoothstep(progress), HERO.gold, 0.5 + 0.4 * smoothstep(progress));
  glow(ctx, boss.rx, bodyY + HEART_DY, 70, HERO.flame, 0.8 * smoothstep(progress));
}
/**
 * The light of the attacks under way: the ring of gloam-fire, the beam and the lance.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./colossus.js').ColossusData>} boss the boss entity
 * @param {ReturnType<typeof pose>} art the pose of this frame, with the eye's position
 * @returns {void}
 */
function attackLight(ctx, boss, art) {
  const data = boss.data,
    list = data.atk;
  for (let i = 0; i < list.length; i++) {
    const slot = list[i];
    if (!slot.on || !slot.fired || slot.tag !== 'ring' || slot.live <= 0) continue;
    const fraction = (slot.t - slot.warn) / slot.live,
      radius = slot.p1 + (slot.p2 - slot.p1) * fraction;
    ctx.globalAlpha = 0.5 * (1 - fraction * 0.5);
    ctx.strokeStyle = FIRE;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(slot.x - boss.x + boss.rx, slot.y - boss.y + boss.ry, radius, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const beam = data.beam;
  if (beam && beam.on && beam.fired && beam.tag === 'beam') {
    const fraction = (beam.t - beam.warn) / beam.live,
      beamAngle = beam.p1 + angleDifference(beam.p1, beam.p2) * fraction;
    glowLine(
      ctx,
      art.eyeX,
      art.eyeY + 6,
      beam.x + Math.cos(beamAngle) * 900 - boss.x + boss.rx,
      beam.y + Math.sin(beamAngle) * 900 - boss.y + boss.ry,
      6,
    );
  }
  const lance = data.lance;
  if (lance && lance.on && lance.fired && lance.tag === 'lance') {
    glowLine(ctx, art.eyeX, art.eyeY + 6, lance.p1 - boss.x + boss.rx, lance.p2 - boss.y + boss.ry, 9);
  }
}
/**
 * A beam's light, one stroke in the glow layer.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x1 start x, px
 * @param {number} y1 start y, px
 * @param {number} x2 end x, px
 * @param {number} y2 end y, px
 * @param {number} width px
 */
function glowLine(ctx, x1, y1, x2, y2, width) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = BEAM_COLOR;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
}

// ---- the hands
/**
 * How high a hand is drawn above the floor: the fight's own height, plus the last lift before it comes down.
 * @param {HandEntity} hand the hand
 * @returns {number} px
 */
function handZ(hand) {
  const handData = hand.data,
    slot = handData.slot;
  let lift = handData.height || 0;
  // it gathers itself over the warned circle, then starts down just before the warning ends
  if ((handData.mode === 'slam' || handData.mode === 'grab') && slot && slot.on && !slot.fired) {
    const fraction = slot.t / slot.warn;
    lift =
      (lift + (handData.mode === 'slam' ? 46 : 20) * smoothstep(fraction)) *
      (1 - 0.8 * smoothstep((fraction - 0.86) / 0.14));
  }
  return lift;
}
/**
 * Adds the three runes on the back of a hand to the current path.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {HandEntity} hand the hand
 * @param {number} raise px added to its height
 */
function handRunes(ctx, hand, raise) {
  const handData = hand.data,
    mirror = handData.side ? -1 : 1,
    lift = handZ(hand) + raise;
  for (let k = 0; k < 3; k++) {
    rune(
      ctx,
      hand.rx + mirror * HAND_RUNES[k * 3],
      hand.ry - lift + HAND_RUNES[k * 3 + 1] - HAND_OFFSET_Y,
      12,
      HAND_RUNES[k * 3 + 2],
    );
  }
}
const HAND_LIGHT = { r: 150, color: HERO.gold, i: 0.55, flicker: 0.1 };
/**
 * A hand (a part) in its pose, with the shadow that shows its height and the runes on its back.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./colossus.js').HandData>} part the part entity; handPose.owner is the boss
 */
export function drawHand(ctx, part) {
  const handData = part.data,
    now = Renderer.time,
    lift = handZ(part),
    boss = part.owner;
  const bare = handData.exposed > 0,
    sweep = handData.mode === 'sweep',
    warn = handData.slot && handData.slot.on && !handData.slot.fired;
  // the moment it lands: mark the floor, raise dust
  if (bare && !handData.artDown) {
    handData.artDown = true;
    handData.landedAt = now;
    if (isColossus(boss) && boss.data) markSlam(boss.data, part.x, part.y + 8);
    for (let k = 0; k < 6; k++) {
      Particles.emit('co_puff', part.x + Math.cos(k * 1.05) * 96, part.y + 10 + Math.sin(k * 1.05) * 74, PUFF[k]);
    }
    Particles.emit('co_grit', part.x - 60, part.y + 40, BIG);
    Particles.emit('co_grit', part.x + 60, part.y + 40, BIG);
  } else if (!bare && handData.artDown) handData.artDown = false;
  part.light = bare ? HAND_LIGHT : null;
  const poseI = sweep ? 3 : handData.mode === 'slam' && !bare ? 1 : handData.mode === 'grab' ? 2 : 0;
  // the sweeping hand leads with its fingers: hand 0 runs left to right (its sprite's fingers point right)
  const sprite = Sprites.get('bo:co_hand', HAND_ARGS[(handData.side ? 4 : 0) + poseI]);
  const land = bare ? Math.max(0, 1 - (now - (handData.landedAt || 0)) / 0.18) : 0;
  const scale = 1 + lift / 700,
    scaleY = scale * (1 - land * 0.1),
    scaleX = scale * (1 + land * 0.06);
  const rotation = sweep
    ? 0
    : (handData.mode === 'hover' ? Math.sin(now * 1.3 + handData.side * 2) * 0.035 : 0) +
      (warn && handData.mode === 'slam' ? Math.sin(now * 38) * 0.012 : 0) +
      (bare ? (handData.side ? 0.05 : -0.05) : 0);
  const shake = part.flash > 0 ? Math.sin(now * 80) * 2.5 : 0;
  Sprites.drawTransformed(ctx, sprite, part.rx + shake, part.ry - lift, rotation, scaleX, scaleY, 1);
  if (part.flash > 0) {
    Sprites.drawTransformed(ctx, Sprites.flash(sprite), part.rx + shake, part.ry - lift, rotation, scaleX, scaleY, 0.6);
  }
  if (sweep && !warn && Math.sin(now * 50) > 0) Particles.emit('co_dust', part.x, part.y + 40, SMALL);
  // the runes show gold through the day's dark only while it lies bare (the lit strokes are in the glow layer)
  if (bare) {
    ctx.strokeStyle = HERO.gold;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    handRunes(ctx, part, 0);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
}
