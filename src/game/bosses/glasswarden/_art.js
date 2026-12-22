// The Glass Warden: its picture. DESIGN 8, STORY 6.2: Neve Hollin's frozen guard, a knight of living
// crystal. Nothing here decides anything about the fight. It reads the boss's data and draws:
//   the knight in three views (toward us, side on, from behind) built of faceted planes, with no face: a dark cleft in
//   the helm and one cold light deep in it; the mirror shield with its bright bevel on the side it faces (its dark
//   back when the Warden has turned away: that is when to strike); a crystal blade in the other hand;
//   the poses of its attacks (the mirror laid flat to gather a beam, the blade driven into the floor for ice, swept
//   back for a fan of shards), its shattering into shards and gathering again where the warning shows, the twin, and
//   the small warm light of Neve's Kindling that only the true one carries.
// Every big shape is a cached sprite (ARCHITECTURE 7.3). The per-frame part is drawImage and a few strokes.
import { TILE } from '../../../core/const.js';
import { defineSprite, defineFx } from '../../../core/registry.js';
import { angleDifference, clamp, easeToward, smoothstep } from '../../../core/mathx.js';
import { Paint } from '../../../gfx/paint.js';
import { Sprites } from '../../../gfx/sprites.js';
import { Renderer } from '../../../gfx/renderer.js';
import { Particles } from '../../../gfx/particles.js';
import { GLIMMERDEEP, HERO, UI_PALETTE, GLASS, TAU, glow, shapeOfLight, flame } from '../_draw.js';

// ---- tones
/**
 * The crystal's brightest facet and its lit face; glasswarden.js paints the shard shot with them.
 */
export const CRYSTAL_HIGHLIGHT = Paint.lighten(GLIMMERDEEP.detail, 0.45),
  CRYSTAL_LIGHT = Paint.mix(GLIMMERDEEP.detail, GLIMMERDEEP.light, 0.2);
const CRYSTAL_MIDTONE = Paint.mix(GLIMMERDEEP.detail, GLIMMERDEEP.light, 0.78);
/**
 * The crystal's dark face; glasswarden.js paints the shard shot's shaded side with it.
 */
export const CRYSTAL_DARK = Paint.mix(GLIMMERDEEP.light, GLIMMERDEEP.midtone, 0.62);
const CRYSTAL_DEEP = Paint.mix(GLIMMERDEEP.midtone, GLIMMERDEEP.alternate, 0.5);
const CRYSTAL_VOID = Paint.darken(GLIMMERDEEP.base, 0.45),
  CRYSTAL_LINE = Paint.darken(GLIMMERDEEP.midtone, 0.5);
const BEAM_COLOR = Paint.mix(GLIMMERDEEP.accent, CRYSTAL_HIGHLIGHT, 0.6),
  BEAM_EDGE = Paint.mix(GLIMMERDEEP.accent, UI_PALETTE.danger, 0.35);
const NO_ARGUMENTS = Object.freeze({});
// The knight's sprites are painted large and drawn at this scale: about 183 px from foot to crest. Its highest reform
// spot and the end of its retreat are at row 4.5 (glasswarden.js), which keeps the helm on screen at this size.
const SCALE = 0.82;

/** @typedef {import('../../../gfx/sprites.js').RandomGenerator} RandomGenerator */
/** @typedef {import('./glasswarden.js').WardenData} WardenData */
/** @typedef {import('../../entities.js').Entity} Entity */
/** @typedef {import('../_common.js').AttackSlot} AttackSlot */

// ---- small painters (sprite time only)
const FACET = { lineWidth: 2.6, shade: 0.18, highlight: 0.26 },
  FACET_THIN = { lineWidth: 1.9, shade: 0.16, highlight: 0.3 };
/**
 * One facet of glass.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number[]} points its corners, x, y, ... in px
 * @param {string} tone its color
 * @param {{ lineWidth: number, shade: number, highlight: number }} [style] the outline and shading; FACET when left out
 */
function facet(ctx, points, tone, style) {
  Paint.poly(ctx, points, tone, style || FACET);
}
/**
 * A bright line of sheen.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x0 start x, px
 * @param {number} y0 start y, px
 * @param {number} x1 end x, px
 * @param {number} y1 end y, px
 * @param {number} [alpha] its strength; 0.7 when left out
 */
function sheen(ctx, x0, y0, x1, y1, alpha) {
  ctx.strokeStyle = Paint.rgba(CRYSTAL_HIGHLIGHT, alpha === undefined ? 0.7 : alpha);
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.lineCap = 'butt';
}
/**
 * A point list mirrored in x.
 * @param {number[]} points x, y, ... in px
 * @returns {number[]} a mirrored copy
 */
function mirrorX(points) {
  const copy = points.slice();
  for (let i = 0; i < copy.length; i += 2) copy[i] = -copy[i];
  return copy;
}
/**
 * A standing crystal: a lit plane and a shaded plane meeting at a point.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x the middle of its foot, px
 * @param {number} y its foot, px
 * @param {number} width px
 * @param {number} height px
 * @param {number} lean px its point leans to the right
 * @param {string} [light] the lit plane's color; CRYSTAL_LIGHT when left out
 * @param {string} [dark] the shaded plane's color; CRYSTAL_DARK when left out
 */
function crystal(ctx, x, y, width, height, lean, light, dark) {
  const tipX = x + lean,
    tipY = y - height,
    middleX = x + lean * 0.25;
  facet(
    ctx,
    [x - width / 2, y, x - width / 2 + lean * 0.7, y - height * 0.72, tipX, tipY, middleX, y],
    light || CRYSTAL_LIGHT,
    FACET_THIN,
  );
  facet(
    ctx,
    [middleX, y, tipX, tipY, x + width / 2 + lean * 0.7, y - height * 0.72, x + width / 2, y],
    dark || CRYSTAL_DARK,
    FACET_THIN,
  );
}
/**
 * Short bright strokes scattered in a box, each running down from a random point in it.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {RandomGenerator} rng the painter's random generator
 * @param {number} x0 the box's left, px
 * @param {number} y0 the box's top, px
 * @param {number} x1 the box's right, px
 * @param {number} y1 the box's bottom, px
 * @param {number} node how many strokes
 */
function veins(ctx, rng, x0, y0, x1, y1, node) {
  // the life in the crystal: fine bright lines inside a plane
  ctx.strokeStyle = Paint.rgba(GLIMMERDEEP.accent, 0.4);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < node; i++) {
    const x = rng.range(x0, x1),
      y = rng.range(y0, y1);
    ctx.moveTo(x, y);
    ctx.lineTo(x + rng.range(-7, 7), y + rng.range(6, 14));
  }
  ctx.stroke();
}

// ---- the knight's body. v 0: facing us, 1: side on (facing right), 2: from behind. Feet at the anchor.
const VIEWS = [0, 1, 2].map(function (view) {
  return Object.freeze({ variant: view });
});
defineSprite('bo:gw_body', {
  width: 160,
  height: 250,
  anchorX: 80,
  anchorY: 236,
  paint(ctx, width, height, args, rng) {
    const variant = args.variant;
    ctx.save();
    ctx.translate(80, 236);
    Paint.shadow(ctx, 3, 2, 48, 15, 0.5);
    if (variant === 1) side(ctx, rng);
    else frontOrBack(ctx, rng, variant === 2);
    ctx.restore();
    Paint.grain(ctx, 0, 0, width, height, rng, 0.5);
  },
});
/**
 * The knight seen from the front, or from the back in the darker tones.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {RandomGenerator} rng the painter's random generator
 * @param {boolean} back true for the back
 */
function frontOrBack(ctx, rng, back) {
  const light = back ? CRYSTAL_MIDTONE : CRYSTAL_LIGHT,
    midtone = back ? CRYSTAL_DARK : CRYSTAL_MIDTONE,
    dark = back ? CRYSTAL_DEEP : CRYSTAL_DARK;
  // legs
  const legLeft = [-26, 0, -31, -34, -25, -64, -7, -64, -6, -30, -9, 0];
  facet(ctx, legLeft, midtone);
  facet(ctx, mirrorX(legLeft), dark);
  facet(ctx, [-33, 2, -29, -11, -8, -11, -6, 2], dark);
  facet(ctx, [33, 2, 29, -11, 8, -11, 6, 2], CRYSTAL_DEEP);
  if (!back) {
    crystal(ctx, -18, -52, 17, 24, -2);
    crystal(ctx, 18, -52, 17, 24, 2, CRYSTAL_MIDTONE, CRYSTAL_DEEP);
  }
  // tassets
  const tassets = [-36, -58, -31, -94, -8, -94, -9, -50, -22, -43];
  facet(ctx, tassets, midtone);
  facet(ctx, mirrorX(tassets), dark);
  facet(ctx, [-13, -94, 13, -94, 9, -50, 0, -39, -9, -50], back ? dark : light);
  // arms
  const arm = [-54, -126, -41, -134, -37, -100, -47, -82, -58, -92];
  facet(ctx, arm, midtone);
  facet(ctx, mirrorX(arm), dark);
  facet(ctx, [-58, -92, -47, -82, -44, -70, -56, -70], light, FACET_THIN);
  facet(ctx, [58, -92, 47, -82, 44, -70, 56, -70], midtone, FACET_THIN);
  // chest
  facet(ctx, [-37, -130, -23, -144, 23, -144, 37, -130, 27, -90, -27, -90], midtone);
  facet(ctx, [-37, -130, -23, -144, -10, -118, -27, -90], light);
  facet(ctx, [37, -130, 23, -144, 10, -118, 27, -90], dark);
  facet(ctx, [-23, -144, 23, -144, 10, -118, -10, -118], back ? midtone : CRYSTAL_HIGHLIGHT);
  facet(ctx, [-10, -118, 10, -118, 27, -90, -27, -90], midtone);
  veins(ctx, rng, -30, -128, 30, -100, 6);
  if (back) {
    // the flaw down its back, where the light inside shows
    ctx.strokeStyle = CRYSTAL_VOID;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(1, -142);
    ctx.lineTo(-3, -128);
    ctx.lineTo(2, -114);
    ctx.lineTo(-2, -100);
    ctx.lineTo(1, -90);
    ctx.moveTo(2, -114);
    ctx.lineTo(11, -108);
    ctx.moveTo(-3, -128);
    ctx.lineTo(-12, -124);
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    crystal(ctx, -16, -128, 12, 22, -5, midtone, dark);
    crystal(ctx, 16, -128, 12, 22, 5, dark, CRYSTAL_DEEP);
  } else {
    // the socket where a heart would be
    facet(ctx, [0, -114, 9, -103, 0, -92, -9, -103], CRYSTAL_VOID, { lineWidth: 1.6, shade: 0, highlight: 0 });
    sheen(ctx, -30, -127, -22, -139);
    sheen(ctx, -6, -140, 6, -140, 0.9);
  }
  // pauldrons: clusters of crystal
  crystal(ctx, -57, -122, 17, 30, -9, light, midtone);
  crystal(ctx, -45, -127, 19, 42, -5, back ? light : CRYSTAL_HIGHLIGHT, midtone);
  crystal(ctx, -34, -130, 15, 26, 1, light, midtone);
  crystal(ctx, 57, -122, 17, 30, 9, midtone, dark);
  crystal(ctx, 45, -127, 19, 42, 5, light, dark);
  crystal(ctx, 34, -130, 15, 26, -1, midtone, dark);
  // gorget
  facet(ctx, [-16, -140, 16, -140, 12, -150, -12, -150], dark, FACET_THIN);
  // helm: a great cut gem
  facet(ctx, [-29, -152, -31, -180, -17, -203, 17, -203, 31, -180, 29, -152, 12, -140, -12, -140], midtone);
  facet(ctx, [-29, -152, -31, -180, -12, -174, -10, -150, -12, -140], light);
  facet(ctx, [29, -152, 31, -180, 12, -174, 10, -150, 12, -140], dark);
  facet(ctx, [-31, -180, -17, -203, 17, -203, 31, -180, 12, -174, -12, -174], back ? light : CRYSTAL_HIGHLIGHT);
  facet(ctx, [-12, -174, 12, -174, 10, -150, 12, -140, -12, -140, -10, -150], back ? dark : midtone);
  if (!back) {
    // no face: a cleft, and one cold light deep in it
    facet(ctx, [0, -173, 10, -157, 0, -141, -10, -157], CRYSTAL_VOID, { lineWidth: 1.8, shade: 0, highlight: 0 });
    Paint.glow(ctx, 0, -157, 11, GLIMMERDEEP.accent, 0.8);
    Paint.blob(ctx, 0, -157, 3.4, 4.2, CRYSTAL_HIGHLIGHT, { outline: false, shade: 0, highlight: 0 });
    sheen(ctx, -26, -178, -16, -198);
    sheen(ctx, -24, -156, -25, -172, 0.5);
  } else {
    sheen(ctx, -26, -178, -16, -198, 0.5);
    ctx.strokeStyle = Paint.rgba(CRYSTAL_LINE, 0.5);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -172);
    ctx.lineTo(0, -142);
    ctx.stroke();
  }
  // crest
  crystal(ctx, -15, -199, 12, 19, -5, light, midtone);
  crystal(ctx, 15, -199, 12, 19, 5, midtone, dark);
  crystal(ctx, 0, -201, 15, 29, 0, back ? light : CRYSTAL_HIGHLIGHT, midtone);
}
/**
 * The knight seen from the side, stepping.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {RandomGenerator} rng the painter's random generator
 */
function side(ctx, rng) {
  // back leg, front leg stepping
  facet(ctx, [-17, 0, -19, -34, -11, -64, 4, -64, 2, -30, -3, 0], CRYSTAL_DEEP);
  facet(ctx, [-21, 2, -18, -10, 1, -10, 6, 2], CRYSTAL_DEEP);
  facet(ctx, [3, 0, 1, -34, 7, -64, 23, -64, 21, -30, 23, 0], CRYSTAL_DARK);
  facet(ctx, [1, 2, 3, -10, 25, -10, 33, 2], CRYSTAL_DARK);
  crystal(ctx, 16, -52, 16, 24, 4, CRYSTAL_LIGHT, CRYSTAL_MIDTONE);
  // fins down its back
  crystal(ctx, -24, -96, 15, 34, -13, CRYSTAL_MIDTONE, CRYSTAL_DEEP);
  crystal(ctx, -22, -120, 13, 30, -14, CRYSTAL_MIDTONE, CRYSTAL_DEEP);
  // tasset
  facet(ctx, [-20, -58, -17, -94, 21, -94, 26, -56, 5, -43], CRYSTAL_MIDTONE);
  facet(ctx, [3, -94, 21, -94, 26, -56, 5, -43], CRYSTAL_LIGHT, FACET_THIN);
  // chest in profile: the lit front, the shaded back
  facet(ctx, [-21, -130, -9, -144, 17, -144, 26, -127, 21, -90, -19, -90], CRYSTAL_DARK);
  facet(ctx, [5, -144, 17, -144, 26, -127, 21, -90, 6, -90, 10, -118], CRYSTAL_LIGHT);
  facet(ctx, [-9, -144, 5, -144, 10, -118, -6, -112, -21, -130], CRYSTAL_MIDTONE);
  veins(ctx, rng, -14, -126, 8, -98, 4);
  facet(ctx, [17, -113, 24, -104, 18, -94, 13, -103], CRYSTAL_VOID, { lineWidth: 1.4, shade: 0, highlight: 0 });
  // the near arm and its pauldron
  facet(ctx, [-8, -132, 8, -134, 11, -100, 1, -82, -11, -92], CRYSTAL_MIDTONE);
  facet(ctx, [-11, -92, 1, -82, 3, -70, -9, -70], CRYSTAL_LIGHT, FACET_THIN);
  crystal(ctx, -12, -126, 16, 28, -8, CRYSTAL_LIGHT, CRYSTAL_MIDTONE);
  crystal(ctx, 1, -130, 20, 44, -2, CRYSTAL_HIGHLIGHT, CRYSTAL_MIDTONE);
  crystal(ctx, 13, -130, 15, 26, 5, CRYSTAL_LIGHT, CRYSTAL_DARK);
  facet(ctx, [-8, -140, 14, -140, 12, -150, -8, -150], CRYSTAL_DARK, FACET_THIN);
  // helm in profile: the cleft is on the side it faces
  facet(
    ctx,
    [-27, -152, -29, -180, -15, -203, 15, -203, 27, -187, 31, -164, 23, -148, 8, -140, -15, -140],
    CRYSTAL_MIDTONE,
  );
  facet(ctx, [-27, -152, -29, -180, -15, -203, -6, -174, -8, -144, -15, -140], CRYSTAL_DARK);
  facet(ctx, [-15, -203, 15, -203, 27, -187, 8, -178, -6, -174], CRYSTAL_HIGHLIGHT);
  facet(ctx, [8, -178, 27, -187, 31, -164, 23, -148, 8, -140, 10, -148], CRYSTAL_LIGHT);
  facet(ctx, [17, -177, 28, -166, 19, -148, 13, -160], CRYSTAL_VOID, { lineWidth: 1.6, shade: 0, highlight: 0 });
  Paint.glow(ctx, 21, -162, 10, GLIMMERDEEP.accent, 0.8);
  Paint.blob(ctx, 21, -162, 3, 3.8, CRYSTAL_HIGHLIGHT, { outline: false, shade: 0, highlight: 0 });
  sheen(ctx, -10, -199, 10, -199, 0.8);
  sheen(ctx, -24, -178, -14, -198, 0.4);
  crystal(ctx, -14, -197, 12, 19, -10, CRYSTAL_MIDTONE, CRYSTAL_DARK);
  crystal(ctx, 10, -200, 11, 17, -2, CRYSTAL_LIGHT, CRYSTAL_MIDTONE);
  crystal(ctx, -2, -201, 15, 29, -8, CRYSTAL_HIGHLIGHT, CRYSTAL_MIDTONE);
}

// ---- the mirror shield: its face (a mirror in a bright bevel) and its back.
const SHIELD = [Object.freeze({ back: 0 }), Object.freeze({ back: 1 })];
const SHIELD_OUT = [0, -64, 41, -46, 45, 6, 0, 64, -45, 6, -41, -46],
  SHIELD_IN = [0, -51, 31, -37, 34, 3, 0, 49, -34, 3, -31, -37];
defineSprite('bo:gw_shield', {
  width: 110,
  height: 148,
  anchorX: 55,
  anchorY: 74,
  paint(ctx, width, height, args, rng) {
    ctx.save();
    ctx.translate(55, 74);
    if (args.back === 1) {
      facet(ctx, SHIELD_OUT, CRYSTAL_DEEP, { lineWidth: 2.4, shade: 0.24, highlight: 0.1 });
      facet(ctx, SHIELD_IN, Paint.darken(CRYSTAL_DEEP, 0.18), { lineWidth: 1.4, shade: 0.2, highlight: 0.05 });
      ctx.strokeStyle = Paint.rgba(CRYSTAL_DARK, 0.8);
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-24, -18);
      ctx.lineTo(24, -18);
      ctx.moveTo(-22, 8);
      ctx.lineTo(22, 8);
      ctx.stroke();
    } else {
      facet(ctx, SHIELD_OUT, CRYSTAL_HIGHLIGHT, { lineWidth: 2.6, shade: 0.1, highlight: 0.3 }); // the bevel
      facet(ctx, SHIELD_IN, Paint.mix(GLIMMERDEEP.light, GLIMMERDEEP.detail, 0.45), {
        lineWidth: 1.6,
        shade: 0.22,
        highlight: 0.2,
      });
      // the mirror: slanted bars of sky and one of the dark it stands in
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(SHIELD_IN[0], SHIELD_IN[1]);
      for (let i = 2; i < SHIELD_IN.length; i += 2) ctx.lineTo(SHIELD_IN[i], SHIELD_IN[i + 1]);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = Paint.rgba(GLIMMERDEEP.midtone, 0.5);
      ctx.beginPath();
      ctx.moveTo(-40, 30);
      ctx.lineTo(40, -22);
      ctx.lineTo(40, -4);
      ctx.lineTo(-40, 48);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = Paint.rgba(CRYSTAL_HIGHLIGHT, 0.85);
      ctx.beginPath();
      ctx.moveTo(-40, -8);
      ctx.lineTo(40, -60);
      ctx.lineTo(40, -44);
      ctx.lineTo(-40, 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = Paint.rgba(CRYSTAL_HIGHLIGHT, 0.6);
      ctx.beginPath();
      ctx.moveTo(-40, 12);
      ctx.lineTo(40, -40);
      ctx.lineTo(40, -34);
      ctx.lineTo(-40, 18);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      for (let i = 0; i < SHIELD_OUT.length; i += 2) {
        const next = (i + 2) % SHIELD_OUT.length;
        if (i === 0 || i === 8 || i === 10) {
          sheen(
            ctx,
            SHIELD_OUT[i] * 0.93,
            SHIELD_OUT[i + 1] * 0.93,
            SHIELD_OUT[next] * 0.93,
            SHIELD_OUT[next + 1] * 0.93,
            0.95,
          );
        }
      }
    }
    ctx.restore();
    Paint.grain(ctx, 0, 0, width, height, rng, 0.5);
  },
});
// ---- the blade: one long crystal, pointing right, held at the anchor.
defineSprite('bo:gw_blade', {
  width: 170,
  height: 48,
  anchorX: 28,
  anchorY: 24,
  paint(ctx) {
    ctx.save();
    ctx.translate(28, 24);
    facet(ctx, [-22, 0, -16, -6, -10, 0, -16, 6], CRYSTAL_LIGHT, FACET_THIN);
    facet(ctx, [-10, -3.5, 8, -3.5, 8, 3.5, -10, 3.5], CRYSTAL_DEEP, FACET_THIN);
    crystal(ctx, 10, 0, 9, 19, 2, CRYSTAL_LIGHT, CRYSTAL_DARK);
    ctx.save();
    ctx.scale(1, -1);
    crystal(ctx, 10, 0, 9, 19, 2, CRYSTAL_MIDTONE, CRYSTAL_DEEP);
    ctx.restore();
    facet(ctx, [8, -8, 100, -6, 134, 0, 8, 0], CRYSTAL_LIGHT, FACET_THIN);
    facet(ctx, [8, 0, 134, 0, 100, 6, 8, 8], CRYSTAL_DARK, FACET_THIN);
    sheen(ctx, 16, -5, 96, -4, 0.85);
    ctx.restore();
  },
});
// ---- shards: what it breaks into, what gathers when it reforms, what hangs in the air before a fan
const PIECES = [0, 1, 2, 3].map(function (piece) {
  return Object.freeze({ variant: piece });
});
defineSprite(
  'bo:gw_piece',
  /** @satisfies {import('../../../gfx/sprites.js').SpriteDefinition<{ variant: number }>} */ ({
    width: 36,
    height: 48,
    anchorX: 18,
    anchorY: 24,
    paint(ctx, width, height, args, rng) {
      for (let i = 0; i < args.variant * 3; i++) rng.next();
      ctx.save();
      ctx.translate(18, 24);
      const shardHeight = rng.range(15, 21),
        shardWidth = rng.range(6, 10),
        skew = rng.range(-4, 4);
      facet(
        ctx,
        [-shardWidth, 4 + skew, skew, -shardHeight, 1, shardHeight * 0.9],
        args.variant % 2 ? CRYSTAL_LIGHT : CRYSTAL_HIGHLIGHT,
        FACET_THIN,
      );
      facet(
        ctx,
        [1, shardHeight * 0.9, skew, -shardHeight, shardWidth, -2 - skew],
        args.variant % 2 ? CRYSTAL_DARK : CRYSTAL_MIDTONE,
        FACET_THIN,
      );
      ctx.restore();
    },
  }),
);
// ---- ice: frost on the tiles that are warned, the spikes that come up
defineSprite('bo:gw_frost', {
  width: 48,
  height: 48,
  anchorX: 24,
  anchorY: 24,
  paint(ctx, width, height, args, rng) {
    Paint.glow(ctx, 24, 24, 24, CRYSTAL_LIGHT, 0.55);
    ctx.strokeStyle = Paint.rgba(CRYSTAL_HIGHLIGHT, 0.8);
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * TAU + rng.range(-0.2, 0.2),
        radius = rng.range(11, 20),
        x = 24 + Math.cos(angle) * radius,
        y = 24 + Math.sin(angle) * radius;
      ctx.moveTo(24, 24);
      ctx.lineTo(x, y);
      ctx.moveTo(24 + Math.cos(angle) * radius * 0.6, 24 + Math.sin(angle) * radius * 0.6);
      ctx.lineTo(24 + Math.cos(angle + 0.5) * radius * 0.85, 24 + Math.sin(angle + 0.5) * radius * 0.85);
    }
    ctx.stroke();
    ctx.lineCap = 'butt';
  },
});
const SPIKES = [0, 1].map(function (variant) {
  return Object.freeze({ variant });
});
defineSprite('bo:gw_ice', {
  width: 56,
  height: 80,
  anchorX: 28,
  anchorY: 62,
  paint(ctx, width, height, args, rng) {
    if (args.variant) {
      rng.next();
      rng.next();
    }
    ctx.save();
    ctx.translate(28, 62);
    Paint.shadow(ctx, 2, 2, 24, 9, 0.45);
    crystal(ctx, -12, 2, 13, rng.range(26, 36), -6, CRYSTAL_MIDTONE, CRYSTAL_DARK);
    crystal(ctx, 12, 3, 13, rng.range(24, 34), 7, CRYSTAL_LIGHT, CRYSTAL_DARK);
    crystal(ctx, 0, 5, 17, rng.range(46, 56), rng.range(-3, 3), CRYSTAL_HIGHLIGHT, CRYSTAL_MIDTONE);
    crystal(ctx, -5, 8, 9, 16, -3, CRYSTAL_LIGHT, CRYSTAL_MIDTONE);
    crystal(ctx, 8, 9, 8, 13, 3, CRYSTAL_LIGHT, CRYSTAL_DARK);
    ctx.restore();
  },
});

defineFx('gw_glint', {
  count: [3, 5],
  speed: [10, 50],
  life: [0.3, 0.6],
  size: [1.5, 3],
  sizeEnd: 0,
  color: [CRYSTAL_HIGHLIGHT, GLIMMERDEEP.accent],
  gravity: -20,
  drag: 1,
  shape: 'mote',
  add: true,
});
defineFx('gw_motes', {
  count: [8, 12],
  speed: [16, 70],
  angle: -Math.PI / 2,
  spread: 1.4,
  life: [0.9, 1.6],
  size: [1.5, 3.5],
  sizeEnd: 0,
  color: [GLASS, CRYSTAL_HIGHLIGHT, HERO.flame],
  gravity: -46,
  drag: 1,
  shape: 'mote',
  add: true,
  unscaled: true,
});

// ---- pose (eased on cosmetic time; read only by the drawing)
const SLOTS = 24,
  SHARD_COUNT = 14;
/**
 * The art's own state, kept on the boss's data as `art` and made on the first frame it is drawn.
 * @typedef {object} WardenArt
 * @property {number} t the renderer time of the last pose step
 * @property {number} done the renderer time of the frame the pose was last stepped for
 * @property {number} charge how far it gathers a beam
 * @property {number} kneel how far it kneels, staggered
 * @property {number} chargeTime 0 when the state is made; nothing reads it
 * @property {Float32Array} seen per attack slot: when its ice burst (more than 0), -1 while warned, 0 for none
 * @property {number} releaseCount the puffs of Gloam let out while it dies
 * @property {number} hurtTime -99 when the state is made; nothing reads it
 */
/**
 * The art's state on the boss's data, made on first use.
 * @param {WardenData} data the boss's data
 * @returns {WardenArt} its art state
 */
function artOf(data) {
  return (
    data.art ||
    (data.art = {
      t: -99,
      done: -1,
      charge: 0,
      kneel: 0,
      chargeTime: 0,
      seen: new Float32Array(SLOTS),
      releaseCount: 0,
      hurtTime: -99,
    })
  );
}
/**
 * Advances the pose values once a frame (cosmetic time).
 * @param {import('../../entities.js').Entity<WardenData>} boss the boss entity
 * @returns {WardenArt} its art state, stepped to this frame
 */
function pose(boss) {
  const data = boss.data,
    art = artOf(data),
    now = Renderer.time;
  if (art.done === now) return art;
  let dt = now - art.t;
  art.t = now;
  art.done = now;
  if (!(dt >= 0) || dt > 0.25) dt = 9;
  const staggered = boss.stun > 0 && boss.stun < 50;
  art.charge = easeToward(art.charge, data.charging && !staggered ? 1 : 0, 7, dt);
  art.kneel = easeToward(art.kneel, staggered ? 1 : 0, staggered ? 10 : 4, dt);
  const list = data.atk;
  for (let i = 0; i < list.length && i < SLOTS; i++) {
    const slot = list[i];
    if (slot.tag !== 'ice') continue;
    if (slot.on && !slot.fired) art.seen[i] = -1;
    else if (slot.fired && art.seen[i] === -1) art.seen[i] = now;
    else if (!slot.fired) art.seen[i] = 0;
  }
  return art;
}
/**
 * How long a move is warned, seconds.
 * @param {WardenData} data the boss's data
 * @param {string} name the move
 * @returns {number} seconds
 */
function warnOf(data, name) {
  const scale = data.phase > 1 ? 0.85 : 1;
  return (name === 'beam' ? 1.0 : name === 'ice' ? 0.85 : 0.65) * scale;
}

/**
 * One knight: the Warden or its twin.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {Entity} entity the Warden or its twin
 * @param {number} face where it faces, radians
 * @param {WardenData} data the Warden's data
 * @param {WardenArt} art the art state
 * @param {boolean} real it carries the Kindling
 * @param {number} alpha its opacity, while forming
 * @param {number} grow how far it has formed, 0 to 1
 * @param {boolean} staggered it is staggered
 */
function knight(ctx, entity, face, data, art, real, alpha, grow, staggered) {
  const now = Renderer.time,
    faceX = Math.cos(face),
    faceY = Math.sin(face);
  const view = faceY > 0.45 ? 0 : faceY < -0.45 ? 2 : 1,
    flip = faceX < 0 ? -1 : 1,
    verticalFlip = view === 1 ? flip : 1;
  const body = Sprites.get('bo:gw_body', VIEWS[view]);
  const hit = entity.flash > 0,
    shake = hit ? Math.sin(now * 95) * 2 : 0;
  const kneel = staggered ? art.kneel : 0,
    charge = staggered ? 0 : art.charge;
  const name = staggered ? '' : data.pose,
    poseTime = data.poseTimer,
    warn = warnOf(data, name);
  const bob = Math.sin(now * 2.2 + (real ? 0 : 1.3)) * 1.5 * (1 - kneel);
  const bodyY = bob + kneel * 16 - (hit ? 2 : 0);
  // the blade hand is its right: toward us when it faces right
  let near = faceX >= 0,
    bladeX = -faceY * 48,
    bladeY = -86 + faceX * 9 + bodyY + kneel * 18,
    rotation = -Math.PI / 2 - faceY * 0.13 + Math.sin(now * 1.1) * 0.02 + kneel * 0.5 * (faceX >= 0 ? 1 : -1);
  if (name === 'ice') {
    // lifted point down, then driven into the floor as the warning ends
    const up = smoothstep(poseTime / 0.3),
      down = smoothstep((poseTime - warn * 0.82) / (warn * 0.18)),
      back = smoothstep((poseTime - warn - 0.35) / 0.3),
      pull = up * (1 - back);
    bladeX += (faceX * 30 - bladeX) * pull;
    bladeY += (-150 + down * 56 - bladeY) * pull;
    rotation += angleDifference(rotation, Math.PI / 2 + faceX * 0.12) * pull;
    near = faceY > -0.2;
  } else if (name === 'shards') {
    // swept back, then cut across as the fan flies
    const wind = smoothstep(poseTime / 0.25),
      cut = smoothstep((poseTime - warn) / 0.1),
      back = smoothstep((poseTime - warn - 0.3) / 0.3);
    rotation +=
      angleDifference(rotation, face + 2.5) * wind * (1 - cut) +
      angleDifference(rotation, face - 0.7) * cut * (1 - back);
    bladeY -= 14 * wind * (1 - back);
  } else if (charge > 0) rotation += 0.5 * charge * (faceX >= 0 ? -1 : 1);
  // the shield: before it, a little to its left hand; laid flat and low while a beam gathers
  const shieldX = faceX * 42 + faceY * 20,
    shieldY = -80 + faceY * 36 + bodyY + charge * 36 + kneel * 30;
  const shieldScaleX = (0.44 + 0.56 * Math.abs(faceY)) * (1 + charge * 0.12),
    shieldScaleY = 1 - charge * 0.52 - kneel * 0.1,
    swayRotation = faceX * 0.1 + kneel * 0.5 * flip;
  const shieldFar = faceY < -0.3;
  const blade = Sprites.get('bo:gw_blade', NO_ARGUMENTS),
    shield = Sprites.get('bo:gw_shield', SHIELD[shieldFar ? 1 : 0]);
  ctx.save();
  ctx.translate(entity.rx + shake, entity.ry);
  ctx.scale(SCALE * (grow < 1 ? 0.9 + 0.1 * grow : 1), SCALE * grow * (1 - kneel * 0.08));
  const baseAlpha = ctx.globalAlpha;
  ctx.globalAlpha = baseAlpha * alpha;
  if (shieldFar) Sprites.drawTransformed(ctx, shield, shieldX, shieldY, swayRotation, shieldScaleX, shieldScaleY, 1);
  if (!near) Sprites.drawTransformed(ctx, blade, bladeX, bladeY, rotation, 1, 1, 1);
  Sprites.drawTransformed(ctx, body, 0, bodyY, kneel * 0.1 * flip + charge * -0.03 * flip, verticalFlip, 1, 1);
  if (hit) Sprites.drawTransformed(ctx, Sprites.flash(body), 0, bodyY, kneel * 0.1 * flip, verticalFlip, 1, 0.65);
  // Neve's Kindling, small, in the socket of the true one
  if (real && view !== 2) {
    flame(ctx, view === 1 ? 18 * flip : 0, (view === 1 ? -95 : -93) + bodyY, 15 + Math.sin(now * 8) * 1.2, GLASS, 0.9);
  }
  if (near) Sprites.drawTransformed(ctx, blade, bladeX, bladeY, rotation, 1, 1, 1);
  if (!shieldFar) {
    Sprites.drawTransformed(ctx, shield, shieldX, shieldY, swayRotation, shieldScaleX, shieldScaleY, 1);
    if (hit) {
      Sprites.drawTransformed(
        ctx,
        Sprites.flash(shield),
        shieldX,
        shieldY,
        swayRotation,
        shieldScaleX,
        shieldScaleY,
        0.4,
      );
    }
  }
  ctx.globalAlpha = baseAlpha;
  ctx.restore();
}
/**
 * Shards on a ring about (x, y).
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x center x, px
 * @param {number} y center y, px
 * @param {number} radius how far out from the center, px
 * @param {number} turn how far the ring has turned, radians
 * @param {number} solid how solid, 0 to 1
 * @param {number} lift how high they rise, px
 */
function ringOfShards(ctx, x, y, radius, turn, solid, lift) {
  for (let i = 0; i < SHARD_COUNT; i++) {
    const angle = (i / SHARD_COUNT) * TAU + turn + (i % 3) * 0.3,
      shardRadius = radius * (0.7 + (i % 4) * 0.12);
    Sprites.drawTransformed(
      ctx,
      Sprites.get('bo:gw_piece', PIECES[i % 4]),
      x + Math.cos(angle) * shardRadius,
      y - 70 - lift * (0.4 + (i % 5) * 0.2) + Math.sin(angle) * shardRadius * 0.75,
      angle * 2 + turn * 3,
      solid * 1.35,
      solid * 1.35,
      Math.min(1, solid * 1.4),
    );
  }
}
/**
 * A beam slot's three strokes.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {AttackSlot} slot the beam: from x, y to p1, p2
 * @param {number} progress how far through, 0 to 1; it thins
 */
function beamOf(ctx, slot, progress) {
  const pulse = 1 - progress * 0.5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = Paint.rgba(BEAM_EDGE, 0.75);
  ctx.lineWidth = 26 * pulse;
  ctx.beginPath();
  ctx.moveTo(slot.x, slot.y);
  ctx.lineTo(slot.p1, slot.p2);
  ctx.stroke();
  ctx.strokeStyle = BEAM_COLOR;
  ctx.lineWidth = 15 * pulse;
  ctx.stroke();
  ctx.strokeStyle = CRYSTAL_HIGHLIGHT;
  ctx.lineWidth = 6 * pulse;
  ctx.stroke();
  ctx.lineCap = 'butt';
}
/**
 * Whether a slot starts at an entity.
 * @param {AttackSlot} slot the attack slot
 * @param {Entity} entity the knight
 * @returns {boolean} true when it starts within about 42 px of it
 */
function fromHere(slot, entity) {
  const dx = slot.x - entity.x,
    dy = slot.y - entity.y;
  return dx * dx + dy * dy < 1800;
}
/**
 * What hangs before a knight as a fan of shards is warned: one shard on each lane, turning to point along it.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {WardenData} data the Warden's data
 * @param {Entity} entity the knight
 */
function fanOf(ctx, data, entity) {
  const list = data.atk;
  for (let i = 0; i < list.length; i++) {
    const slot = list[i];
    if (!slot.on || slot.fired || slot.tag !== 'shards' || !fromHere(slot, entity)) continue;
    const warned = slot.t / slot.warn,
      piece = Sprites.get('bo:gw_piece', PIECES[1]);
    for (let j = 0; j < slot.n; j++) {
      const angle = slot.lanes[j],
        radius = 38 + 14 * warned;
      Sprites.drawTransformed(
        ctx,
        piece,
        entity.rx + Math.cos(angle) * radius,
        entity.ry - 14 + Math.sin(angle) * radius,
        angle + Math.PI / 2,
        0.5 + 0.5 * warned,
        0.6 + 0.6 * warned,
        Math.min(1, warned * 3),
      );
    }
  }
}

// ---- the hooks
/**
 * Layer 3 (on the floor): frost creeping over the tiles that are warned.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./glasswarden.js').WardenData>} boss the boss entity
 */
export function drawDecal(ctx, boss) {
  const data = boss.data,
    list = data.atk,
    frost = Sprites.get('bo:gw_frost', NO_ARGUMENTS);
  pose(boss);
  for (let i = 0; i < list.length; i++) {
    const slot = list[i];
    if (!slot.on || slot.fired || slot.tag !== 'ice' || !slot.tiles) continue;
    const warned = slot.t / slot.warn;
    for (let j = 0; j < slot.n; j++) {
      Sprites.drawTransformed(
        ctx,
        frost,
        (slot.tiles[j * 2] + 0.5) * TILE,
        (slot.tiles[j * 2 + 1] + 0.5) * TILE,
        j * 1.3,
        0.5 + 0.6 * warned,
        0.5 + 0.6 * warned,
        warned,
      );
    }
  }
}
/**
 * Layer 5: the live beams, the ice that has come up, and the Warden: whole, broken into shards, or coming apart
 * at its release.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./glasswarden.js').WardenData>} boss the boss entity
 */
export function drawBody(ctx, boss) {
  const data = boss.data,
    art = pose(boss),
    now = Renderer.time,
    dying = boss.stun > 50,
    list = data.atk;
  // the beams that are live
  for (let i = 0; i < list.length; i++) {
    const slot = list[i];
    if (slot.on && slot.fired && slot.tag === 'beam' && slot.live > 0) {
      beamOf(ctx, slot, (slot.t - slot.warn) / slot.live);
    }
  }
  // ice that has come up: fast up, slowly down
  for (let i = 0; i < list.length && i < SLOTS; i++) {
    const t0 = art.seen[i],
      slot = list[i];
    if (!(t0 > 0) || slot.tag !== 'ice' || !slot.tiles) continue;
    const age = now - t0;
    if (age > 0.8) continue;
    const up = age < 0.07 ? age / 0.07 : age < 0.45 ? 1 : 1 - (age - 0.45) / 0.35;
    for (let j = 0; j < slot.n; j++) {
      Sprites.drawTransformed(
        ctx,
        Sprites.get('bo:gw_ice', SPIKES[j % 2]),
        (slot.tiles[j * 2] + 0.5) * TILE,
        (slot.tiles[j * 2 + 1] + 0.5) * TILE + 8,
        0,
        j % 3 ? 1 : -1,
        up,
        1,
      );
    }
  }
  if (dying) {
    // release: the crystal lets go of her. It comes apart in slow shards and the light is left.
    const progress = data.dieAt >= 0 ? Math.min(1, (now - data.dieAt) / 1.3) : 0;
    if (art.releaseCount < 3 && progress >= art.releaseCount * 0.3) {
      art.releaseCount++;
      Particles.emit('gw_motes', boss.x, boss.y - 70);
    }
    if (progress < 0.75) knight(ctx, boss, data.face, data, art, true, 1 - progress / 0.75, 1, false);
    ringOfShards(ctx, boss.rx, boss.ry, 24 + 90 * progress, progress * 1.2, 1 - progress * 0.8, 60 * progress);
    return;
  }
  if (data.state === 'gone') {
    const since = 1.5 - data.t;
    if (boss.invuln > 0) {
      // broken: its shards fly from where it stood, then gather where the warning shows
      if (since < 0.45) {
        ringOfShards(
          ctx,
          boss.rx,
          boss.ry,
          30 + 150 * smoothstep(since / 0.45),
          since * 2,
          1 - since / 0.45,
          -40 * since,
        );
      }
      if (data.chargeX > 0 && since > 0.2) {
        const fraction = Math.min(1, (since - 0.2) / 0.7);
        ringOfShards(
          ctx,
          data.chargeX,
          data.chargeY,
          96 * (1 - fraction * fraction) + 8,
          -since * 4,
          0.35 + 0.65 * fraction,
          30 * (1 - fraction),
        );
      }
      return;
    }
    const reform = Math.min(1, (0.6 - data.t) / 0.3);
    knight(ctx, boss, data.face, data, art, true, 0.5 + 0.5 * reform, 0.86 + 0.14 * smoothstep(reform), false);
    if (reform < 1) ringOfShards(ctx, boss.rx, boss.ry, 10 + 40 * reform, reform * 2, 1 - reform, 0);
    return;
  }
  knight(ctx, boss, data.face, data, art, true, 1, 1, boss.stun > 0);
  fanOf(ctx, data, boss);
}
/**
 * The twin (a part): the same knight without the Kindling. It gathers out of shards as it forms.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./glasswarden.js').TwinData>} part the part entity; part.owner is the boss
 */
export function drawTwin(ctx, part) {
  // The twin's owner is the Glass Warden: glasswarden.js makes the twin with Boss.part(boss, ...).
  const boss = /** @type {import('../../entities.js').Entity<import('./glasswarden.js').WardenData> | null} */ (
    part.owner
  );
  if (!boss || !boss.data) return;
  const data = boss.data,
    art = pose(boss),
    fraction = part.data.form > 0 ? 1 - part.data.form / 0.8 : 1;
  if (boss.stun > 50) {
    const progress = data.dieAt >= 0 ? Math.min(1, (Renderer.time - data.dieAt) / 0.6) : 0;
    if (progress < 1) {
      knight(ctx, part, part.data.face, data, art, false, 1 - progress, 1, false);
      ringOfShards(ctx, part.rx, part.ry, 20 + 80 * progress, progress, 1 - progress, 20 * progress);
    }
    return;
  }
  if (fraction < 1) {
    ringOfShards(
      ctx,
      part.rx,
      part.ry,
      80 * (1 - fraction * fraction) + 8,
      fraction * 3,
      0.4 + 0.6 * fraction,
      20 * (1 - fraction),
    );
  }
  knight(
    ctx,
    part,
    part.data.face,
    data,
    art,
    false,
    fraction < 1 ? fraction * fraction : 1,
    0.86 + 0.14 * smoothstep(fraction),
    false,
  );
  if (fraction >= 1) fanOf(ctx, data, part);
}
/**
 * Layer 9: the cold light in the helm, the light on the mirror while a beam gathers, the beams, the Kindling.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {Entity} entity the Warden or its twin
 * @param {number} face where it faces, radians
 * @param {WardenData} data the Warden's data
 * @param {WardenArt} art the art state
 * @param {boolean} real it carries the Kindling
 * @param {number} alpha its opacity, while forming
 */
function lights(ctx, entity, face, data, art, real, alpha) {
  const now = Renderer.time,
    faceX = Math.cos(face),
    faceY = Math.sin(face),
    view = faceY > 0.45 ? 0 : faceY < -0.45 ? 2 : 1,
    flip = faceX < 0 ? -1 : 1;
  const x = entity.rx,
    y = entity.ry;
  if (view !== 2) {
    glow(
      ctx,
      x + (view === 1 ? 21 * SCALE * flip : 0),
      y - 157 * SCALE,
      28,
      GLIMMERDEEP.accent,
      (0.5 + Math.sin(now * 3 + (real ? 0 : 2)) * 0.08) * alpha,
    );
  }
  if (real) {
    // the warm core: small, steady, seen through the crystal from any side
    const coreOffsetX = view === 1 ? 18 * SCALE * flip : 0,
      coreY = y - 101 * SCALE,
      pulse = 0.5 + Math.sin(now * 2.4) * 0.1;
    glow(ctx, x + coreOffsetX, coreY, view === 2 ? 26 : 32, GLASS, pulse * alpha * (view === 2 ? 0.8 : 1));
    glow(ctx, x + coreOffsetX, coreY, 12, HERO.flame, 0.55 * alpha);
  }
  if (art.charge > 0.02 && !(entity.stun > 0)) {
    const shieldX = x + (faceX * 42 + faceY * 20) * SCALE,
      shieldY = y + (-80 + faceY * 36 + art.charge * 36) * SCALE,
      warned = Math.min(1, data.poseTimer / warnOf(data, 'beam'));
    glow(
      ctx,
      shieldX,
      shieldY,
      40 + 50 * warned,
      GLIMMERDEEP.accent,
      art.charge * (0.5 + 0.4 * warned + Math.sin(now * 26) * 0.08) * alpha,
    );
    glow(ctx, shieldX, shieldY, 16 + 16 * warned, CRYSTAL_HIGHLIGHT, art.charge * 0.9 * alpha);
  }
}
/**
 * Layer 9: the live beams; the lights of the Warden and of its twin (helm, mirror, Kindling); the gathering of
 * light while it is broken up; at its release, Neve's light.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./glasswarden.js').WardenData>} boss the boss entity
 */
export function drawGlow(ctx, boss) {
  const data = boss.data,
    art = pose(boss),
    now = Renderer.time,
    list = data.atk,
    dying = boss.stun > 50;
  for (let i = 0; i < list.length; i++) {
    const slot = list[i];
    if (!slot.on || !slot.fired || slot.tag !== 'beam' || !(slot.live > 0)) continue;
    const strength = 1 - ((slot.t - slot.warn) / slot.live) * 0.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = Paint.rgba(GLIMMERDEEP.accent, 0.35 * strength);
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(slot.x, slot.y);
    ctx.lineTo(slot.p1, slot.p2);
    ctx.stroke();
    ctx.lineCap = 'butt';
    glow(ctx, slot.x, slot.y, 60, CRYSTAL_HIGHLIGHT, 0.8 * strength);
    glow(ctx, slot.p1, slot.p2, 46, GLIMMERDEEP.accent, 0.7 * strength);
  }
  if (dying) {
    const progress = data.dieAt >= 0 ? Math.min(1, (now - data.dieAt) / 1.3) : 0;
    lights(ctx, boss, data.face, data, art, true, 1 - progress);
    glow(ctx, boss.rx, boss.ry - 80, 60 + 150 * progress, GLASS, 0.6 * progress);
    shapeOfLight(ctx, boss.rx, boss.ry - 6 - 40 * progress, 120, GLASS, progress, false);
    return;
  }
  const twin = data.twin;
  if (twin && !twin.dead) {
    lights(ctx, twin, twin.data.face, data, art, false, twin.data.form > 0 ? 1 - twin.data.form / 0.8 : 1);
  }
  if (data.state === 'gone') {
    if (boss.invuln > 0) {
      if (data.chargeX > 0) {
        const fraction = clamp((1.5 - data.t - 0.2) / 0.7, 0, 1);
        glow(ctx, data.chargeX, data.chargeY - 60, 40 + 60 * fraction, GLIMMERDEEP.accent, 0.5 * fraction);
      }
      return;
    }
    const reform = Math.min(1, (0.6 - data.t) / 0.3);
    glow(ctx, boss.rx, boss.ry - 80, 150 * (1 - reform * 0.5), CRYSTAL_HIGHLIGHT, 0.8 * (1 - reform));
    lights(ctx, boss, data.face, data, art, true, reform);
    return;
  }
  lights(ctx, boss, data.face, data, art, true, 1);
}
