// The Bellows King: his picture. DESIGN 8, STORY 6.3: Ewart Coalby's furnace automaton, the one machine
// in the game. Nothing here decides anything about the fight. It reads the boss's data and draws:
//   a riveted barrel of soot-dark iron hooped in brass, seen toward us, side on or from behind; a grate belly with
//   Ewart's Kindling burning behind the bars; a cowl with two furnace-glass ports under a crown of chimney stacks that
//   smoke; a great hammer dragged on the floor, heaved overhead as the slam is warned and brought down where the
//   circle was; on his back (the vent part) a pack with two bellows that pump and the vent between them, which opens
//   and shines when he overheats; seams that glow with his heat; the flame he breathes; the lava that creeps in.
// Every big shape is a cached sprite (ARCHITECTURE 7.3). The per-frame part is drawImage and a few strokes.
import { TILE } from '../../../core/const.js';
import { defineSprite, defineFx } from '../../../core/registry.js';
import { Rng } from '../../../core/rng.js';
import { angleDifference, clamp, easeToward, smoothstep } from '../../../core/mathx.js';
import { Paint } from '../../../gfx/paint.js';
import { Sprites } from '../../../gfx/sprites.js';
import { Renderer } from '../../../gfx/renderer.js';
import { Particles } from '../../../gfx/particles.js';
import { CINDERFORGE, HEARTHGLADE, UI_PALETTE, CINDER, TAU, glow, shapeOfLight, flame } from '../_draw.js';

// ---- tones
const IRON = Paint.mix(HEARTHGLADE.alternate, CINDERFORGE.dark, 0.35),
  IRON_LIGHT = Paint.lighten(IRON, 0.2),
  IRON_DARK = Paint.darken(IRON, 0.38);
const BRASS = CINDERFORGE.alternate,
  BRASS_LIGHT = CINDERFORGE.detail,
  BRASS_DARK = Paint.darken(CINDERFORGE.alternate, 0.35);
const SOOT = Paint.darken(CINDERFORGE.dark, 0.2),
  BOX = Paint.darken(CINDERFORGE.dark, 0.35);
/**
 * The fire of his grate, bright and brighter; bellowsking.js paints the mortar shot's glowing core with them.
 */
export const FIRE = CINDERFORGE.accent,
  FIRE_LIGHT = Paint.mix(CINDERFORGE.accent, CINDERFORGE.detail, 0.55);
const FIRE_DARK = Paint.mix(CINDERFORGE.accent, UI_PALETTE.danger, 0.5);
/**
 * The dark slag crust of the mortar shot (bellowsking.js).
 */
export const SLAG = Paint.darken(CINDERFORGE.base, 0.25);
const CRUST = Paint.darken(CINDERFORGE.midtone, 0.5),
  LEATHER = Paint.mix(CINDERFORGE.midtone, CINDERFORGE.alternate, 0.3);
const NO_ARGUMENTS = Object.freeze({});
const HEAT_MAX = 5; // only to scale the glow: the fight's own number lives in bellowsking.js
const LIGHT_COOL = { r: 230, color: CINDERFORGE.accent, i: 0.6, flicker: 0.15 },
  LIGHT_HOT = { r: 280, color: CINDERFORGE.accent, i: 0.85, flicker: 0.25 };
const LIGHT_FREE = { r: 300, color: CINDER, i: 0.9, flicker: 0.08 };

// ---- small painters (sprite time only)
const LINE_STYLE = { lineWidth: 2.2, shade: 0.3, highlight: 0.16 },
  PLATE_STYLE = { lineWidth: 1.6, shade: 0.26, highlight: 0.2 },
  FLAT = { outline: false, shade: 0, highlight: 0 };
/**
 * Paints a row of rivets.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number[]} list their centers, as x, y pairs
 * @param {string} [color] their color; light brass when left out
 */
function rivets(ctx, list, color) {
  for (let i = 0; i < list.length; i += 2) {
    Paint.blob(ctx, list[i], list[i + 1], 2.5, 2.5, color || BRASS_LIGHT, {
      lineWidth: 1,
      shade: 0.25,
      highlight: 0.4,
    });
  }
}
/**
 * Paints rivets spaced evenly along an arc of an ellipse, both ends included.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} cx the ellipse's center, x
 * @param {number} cy the ellipse's center, y
 * @param {number} radiusX its radius across
 * @param {number} radiusY its radius down
 * @param {number} startAngle the arc's start, radians
 * @param {number} endAngle the arc's end, radians
 * @param {number} count how many rivets, at least 2
 * @param {string} [color] their color; light brass when left out
 */
function arcRivets(ctx, cx, cy, radiusX, radiusY, startAngle, endAngle, count, color) {
  for (let i = 0; i < count; i++) {
    const angle = startAngle + ((endAngle - startAngle) * i) / (count - 1);
    Paint.blob(ctx, cx + Math.cos(angle) * radiusX, cy + Math.sin(angle) * radiusY, 2.5, 2.5, color || BRASS_LIGHT, {
      lineWidth: 1,
      shade: 0.25,
      highlight: 0.4,
    });
  }
}
/**
 * Paints a hoop round the barrel: the front half of an ellipse, as a band.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} cx the ellipse's center, x
 * @param {number} cy the ellipse's center, y
 * @param {number} radiusX its radius across
 * @param {number} radiusY its radius down
 * @param {number} width the band's width
 * @param {string} color the band's color
 */
function hoop(ctx, cx, cy, radiusX, radiusY, width, color) {
  ctx.lineCap = 'butt';
  ctx.strokeStyle = Paint.outlineOf(color);
  ctx.lineWidth = width + 3.4;
  ctx.beginPath();
  ctx.ellipse(cx, cy, radiusX, radiusY, 0, 0.04, Math.PI - 0.04);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.ellipse(cx, cy, radiusX, radiusY, 0, 0, Math.PI);
  ctx.stroke();
  ctx.strokeStyle = Paint.rgba(BRASS_LIGHT, 0.7);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(cx, cy - width * 0.26, radiusX, radiusY, 0, Math.PI * 0.55, Math.PI * 0.95);
  ctx.stroke();
}
/**
 * Paints smudges of soot at random in a box.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../../core/rng.js').Random} rng the painter's generator
 * @param {number} x0 the box's left
 * @param {number} y0 the box's top
 * @param {number} x1 the box's right
 * @param {number} y1 the box's bottom
 * @param {number} count how many smudges
 */
function soot(ctx, rng, x0, y0, x1, y1, count) {
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = 0.3;
    Paint.blob(ctx, rng.range(x0, x1), rng.range(y0, y1), rng.range(8, 20), rng.range(5, 11), SOOT, FLAT);
  }
  ctx.globalAlpha = 1;
}
/**
 * Paints one chimney stack standing on (x, y).
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x its foot, x
 * @param {number} y its foot, y
 * @param {number} width its width
 * @param {number} height its height
 * @param {number} lean how far its top stands to the right of its foot
 */
function stack(ctx, x, y, width, height, lean) {
  const topX = x + lean;
  Paint.poly(
    ctx,
    [x - width / 2 - 1, y, topX - width / 2 + 1, y - height, topX + width / 2 - 1, y - height, x + width / 2 + 1, y],
    IRON,
    PLATE_STYLE,
  );
  Paint.poly(
    ctx,
    [
      topX - width / 2 - 2,
      y - height + 5,
      topX - width / 2 - 2,
      y - height - 2,
      topX + width / 2 + 2,
      y - height - 2,
      topX + width / 2 + 2,
      y - height + 5,
    ],
    BRASS,
    PLATE_STYLE,
  );
  Paint.blob(ctx, topX, y - height - 2, width / 2 + 1, 3.4, SOOT, { lineWidth: 1.2, shade: 0, highlight: 0 });
}

// ---- the body. v 0: toward us, 1: side on (facing right), 2: from behind. Feet (the floor) at the anchor.
const VIEWS = [0, 1, 2].map(function (view) {
  return Object.freeze({ variant: view });
});
const CROWN = [-31, 24, -4, -16, 36, -3, 0, 48, 0, 16, 36, 3, 31, 24, 4]; // x, height, lean for each stack
defineSprite('bo:bk_body', {
  width: 210,
  height: 236,
  anchorX: 105,
  anchorY: 214,
  paint(ctx, width, height, args, rng) {
    const variant = args.variant;
    ctx.save();
    ctx.translate(105, 214);
    // the crown of chimney stacks behind the cowl
    for (let i = 0; i < CROWN.length; i += 3) {
      if (i !== 6) {
        stack(
          ctx,
          CROWN[i] * (variant === 1 ? 0.8 : 1),
          -150 + Math.abs(CROWN[i]) * 0.12,
          13,
          CROWN[i + 1],
          CROWN[i + 2],
        );
      }
    }
    // the arm that does not hold the hammer (his left): hangs on the far side
    if (variant === 0) arm(ctx, 64);
    else if (variant === 2) arm(ctx, -64);
    // the barrel
    Paint.blob(ctx, 0, -74, 60, 56, IRON, { lineWidth: 2.6, shade: 0.34, highlight: 0.2 });
    Paint.poly(ctx, [-48, -110, -40, -128, 40, -128, 48, -110], IRON, LINE_STYLE);
    ctx.strokeStyle = Paint.rgba(IRON_DARK, 0.8);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = -2; i <= 2; i++) {
      if (variant !== 2 && i === 0) continue;
      ctx.moveTo(i * 22, -124);
      ctx.quadraticCurveTo(i * 27, -74, i * 22, -24);
    }
    ctx.stroke();
    soot(ctx, rng, -46, -122, 46, -92, 7);
    hoop(ctx, 0, -108, 50, 9, 9, BRASS);
    hoop(ctx, 0, -40, 51, 10, 9, BRASS);
    arcRivets(ctx, 0, -108, 50, 9, 0.25, Math.PI - 0.25, 7, IRON_LIGHT);
    arcRivets(ctx, 0, -40, 51, 10, 0.25, Math.PI - 0.25, 7, IRON_LIGHT);
    if (variant === 0) {
      // the firebox: a brass mouth, dark inside (the fire and the bars are drawn over it each frame)
      Paint.poly(ctx, [-32, -40, -32, -78, -22, -94, 22, -94, 32, -78, 32, -40], BRASS, LINE_STYLE);
      Paint.poly(ctx, [-25, -45, -25, -76, -17, -88, 17, -88, 25, -76, 25, -45], BOX, {
        lineWidth: 1.8,
        shade: 0,
        highlight: 0,
      });
      rivets(ctx, [-28, -52, -28, -70, 28, -52, 28, -70, -14, -91, 14, -91], IRON_LIGHT);
      rivets(ctx, [-52, -74, 52, -74, -47, -92, 47, -92, -47, -56, 47, -56]);
    } else if (variant === 1) {
      // the firebox juts out on the side he faces
      Paint.poly(ctx, [40, -42, 40, -92, 58, -88, 68, -76, 68, -44], BRASS, LINE_STYLE);
      Paint.poly(ctx, [52, -47, 52, -84, 60, -80, 64, -74, 64, -47], BOX, { lineWidth: 1.6, shade: 0, highlight: 0 });
      rivets(ctx, [44, -50, 44, -84, -30, -74, -10, -74, 12, -74, -40, -92, -40, -56]);
    } else {
      // his back: a round port where the pack sits, plates and rivets
      Paint.blob(ctx, 0, -72, 27, 25, IRON_DARK, { lineWidth: 2, shade: 0.3, highlight: 0.05 });
      Paint.blob(ctx, 0, -72, 19, 17, BRASS_DARK, { lineWidth: 1.6, shade: 0.3, highlight: 0.1 });
      rivets(ctx, [-52, -74, 52, -74, -47, -92, 47, -92, -47, -56, 47, -56, -34, -74, 34, -74]);
    }
    // shoulders
    if (variant !== 1) {
      Paint.blob(ctx, -60, -112, 22, 19, BRASS, { lineWidth: 2.2, shade: 0.3, highlight: 0.3 });
      Paint.blob(ctx, 60, -112, 22, 19, BRASS, { lineWidth: 2.2, shade: 0.34, highlight: 0.2 });
      rivets(ctx, [-68, -108, -54, -102, 68, -108, 54, -102], IRON_LIGHT);
    } else {
      Paint.blob(ctx, -4, -112, 24, 20, BRASS, { lineWidth: 2.2, shade: 0.3, highlight: 0.3 });
      rivets(ctx, [-14, -106, 2, -102], IRON_LIGHT);
    }
    // the cowl
    Paint.blob(ctx, 0, -140, 41, 27, IRON, { lineWidth: 2.6, shade: 0.34, highlight: 0.2 });
    Paint.poly(ctx, [-40, -134, -36, -146, 36, -146, 40, -134, 30, -126, -30, -126], BRASS, PLATE_STYLE);
    if (variant === 0) {
      port(ctx, -16, -143);
      port(ctx, 16, -143);
      Paint.poly(ctx, [-9, -127, 9, -127, 6, -119, -6, -119], BRASS_DARK, PLATE_STYLE);
    } else if (variant === 1) {
      port(ctx, 24, -143);
      Paint.poly(ctx, [28, -127, 40, -129, 42, -121, 30, -119], BRASS_DARK, PLATE_STYLE);
    } else rivets(ctx, [-22, -138, 0, -136, 22, -138], IRON_LIGHT);
    stack(ctx, 0, -158, 15, 48, 0);
    ctx.restore();
    Paint.grain(ctx, 0, 0, width, height, rng, 1);
  },
});
/**
 * Paints an arm hanging at one side of the body, with its fist.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x the shoulder, x; below 0 the arm is on the left
 */
function arm(ctx, x) {
  const side = x < 0 ? -1 : 1;
  Paint.poly(ctx, [x - 9, -110, x + 9, -110, x + 12 * side + 8, -62, x + 12 * side - 8, -60], IRON, LINE_STYLE);
  Paint.blob(ctx, x + 12 * side, -58, 13, 12, BRASS, { lineWidth: 2, shade: 0.3, highlight: 0.3 });
  for (let i = -1; i <= 1; i++) {
    Paint.poly(
      ctx,
      [
        x + 12 * side + i * 8 - 3.5,
        -52,
        x + 12 * side + i * 8 + 3.5,
        -52,
        x + 12 * side + i * 10 + 2,
        -34,
        x + 12 * side + i * 10 - 2,
        -34,
      ],
      IRON_LIGHT,
      PLATE_STYLE,
    );
  }
}
/**
 * Paints a furnace-glass port: one of his eyes.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x its center, x
 * @param {number} y its center, y
 */
function port(ctx, x, y) {
  // a furnace-glass port: his eyes
  Paint.blob(ctx, x, y, 10.5, 9.5, BRASS_DARK, { lineWidth: 2, shade: 0.3, highlight: 0.2 });
  Paint.blob(ctx, x, y, 7, 6.2, BOX, { lineWidth: 1.2, shade: 0, highlight: 0 });
  Paint.blob(ctx, x, y + 0.5, 4.6, 4, FIRE, { outline: false, shade: 0.1, highlight: 0.5 });
}
// The bars of the grate, over the fire. v 0: toward us, 1: side on.
const GRATE = [Object.freeze({ variant: 0 }), Object.freeze({ variant: 1 })];
defineSprite('bo:bk_grate', {
  width: 60,
  height: 60,
  anchorX: 30,
  anchorY: 54,
  paint(ctx, width, height, args) {
    ctx.save();
    ctx.translate(30, 54);
    ctx.lineCap = 'butt';
    const count = args.variant ? 2 : 5,
      x0 = args.variant ? -4 : -18,
      dx = args.variant ? 8 : 9;
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass ? IRON_LIGHT : IRON_DARK;
      ctx.lineWidth = pass ? 3 : 5.4;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        ctx.moveTo(x0 + i * dx, 0);
        ctx.lineTo(x0 + i * dx, -42);
      }
      ctx.moveTo(x0 - 6, -22);
      ctx.lineTo(x0 + (count - 1) * dx + 6, -22);
      ctx.stroke();
    }
    ctx.restore();
  },
});
// One leg and its foot, seen from the front. Stands on its anchor.
defineSprite('bo:bk_leg', {
  width: 60,
  height: 56,
  anchorX: 30,
  anchorY: 46,
  paint(ctx) {
    ctx.save();
    ctx.translate(30, 46);
    Paint.poly(ctx, [-11, -4, -13, -38, 13, -38, 11, -4], IRON, LINE_STYLE);
    Paint.poly(ctx, [-14, -24, 14, -24, 14, -16, -14, -16], BRASS, PLATE_STYLE);
    Paint.poly(ctx, [-22, 6, -19, -9, 19, -9, 24, 6], IRON_DARK, LINE_STYLE);
    Paint.poly(ctx, [-20, -4, -18, -10, 18, -10, 21, -4], BRASS, PLATE_STYLE);
    rivets(ctx, [-12, 1, 0, 2, 12, 1], IRON_LIGHT);
    ctx.restore();
  },
});
// The hammer and the forearm that holds it. Points right from the shoulder (the anchor); the head is 118 out.
const HAMMER_REACH = 118;
defineSprite('bo:bk_hammer', {
  width: 190,
  height: 84,
  anchorX: 20,
  anchorY: 42,
  paint(ctx, width, height, args, rng) {
    ctx.save();
    ctx.translate(20, 42);
    Paint.poly(ctx, [34, -4.5, 100, -4.5, 100, 4.5, 34, 4.5], IRON_DARK, PLATE_STYLE); // haft
    Paint.poly(ctx, [-6, -10, 30, -9, 36, 0, 30, 9, -6, 10], IRON, LINE_STYLE); // forearm
    Paint.blob(ctx, 36, 0, 12, 12, BRASS, { lineWidth: 2, shade: 0.3, highlight: 0.3 }); // fist
    Paint.poly(ctx, [94, -34, 142, -34, 146, -26, 146, 26, 142, 34, 94, 34, 90, 26, 90, -26], IRON, {
      lineWidth: 2.8,
      shade: 0.34,
      highlight: 0.2,
    });
    Paint.poly(ctx, [100, -35, 110, -35, 110, 35, 100, 35], BRASS, PLATE_STYLE);
    Paint.poly(ctx, [126, -35, 136, -35, 136, 35, 126, 35], BRASS, PLATE_STYLE);
    Paint.poly(ctx, [146, -22, 154, -18, 154, 18, 146, 22], IRON_LIGHT, PLATE_STYLE); // the striking face
    rivets(ctx, [105, -24, 105, 0, 105, 24, 131, -24, 131, 0, 131, 24], IRON_LIGHT);
    soot(ctx, rng, 96, -28, 140, 28, 3);
    ctx.restore();
    Paint.grain(ctx, 0, 0, width, height, rng, 1);
  },
});
// A dent where the hammer came down.
defineSprite('bo:bk_dent', {
  width: 150,
  height: 110,
  anchorX: 75,
  anchorY: 55,
  paint(ctx, width, height, args, rng) {
    Paint.shadow(ctx, 75, 55, 62, 40, 0.6);
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const angle = (i / 9) * TAU + rng.range(-0.2, 0.2),
        innerRadius = rng.range(12, 22),
        outerRadius = rng.range(42, 68),
        middleX = 75 + Math.cos(angle + 0.2) * (innerRadius + outerRadius) * 0.5,
        middleY = 55 + Math.sin(angle + 0.2) * (innerRadius + outerRadius) * 0.32;
      ctx.strokeStyle = SOOT;
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(75 + Math.cos(angle) * innerRadius, 55 + Math.sin(angle) * innerRadius * 0.64);
      ctx.lineTo(middleX, middleY);
      ctx.lineTo(75 + Math.cos(angle) * outerRadius, 55 + Math.sin(angle) * outerRadius * 0.64);
      ctx.stroke();
      ctx.strokeStyle = Paint.rgba(FIRE, 0.5);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  },
});

// ---- on his back (the vent part): the pack, its two bellows, the vent between them.
const PACK = [0, 1, 2, 3].map(function (variant) {
  return Object.freeze({ side: variant & 1, open: variant >> 1 });
});
defineSprite('bo:bk_pack', {
  width: 110,
  height: 100,
  anchorX: 55,
  anchorY: 56,
  paint(ctx, width, height, args, rng) {
    const open = args.open === 1;
    ctx.save();
    ctx.translate(55, 56);
    if (args.side) {
      // in profile: the housing, the vent's rim at the back end (left)
      Paint.poly(ctx, [-26, 30, -30, -26, 22, -32, 34, 28], IRON, LINE_STYLE);
      Paint.poly(ctx, [-36, 22, -38, -20, -26, -24, -24, 26], BRASS, LINE_STYLE);
      Paint.blob(ctx, -37, 1, 6, 19, open ? FIRE_LIGHT : BOX, {
        lineWidth: 1.8,
        shade: open ? 0 : 0.2,
        highlight: open ? 0.4 : 0,
      });
      rivets(ctx, [-14, -22, 6, -24, -12, 22, 12, 22]);
    } else {
      Paint.poly(ctx, [-44, 30, -40, -26, 40, -26, 44, 30], IRON, LINE_STYLE);
      Paint.blob(ctx, 0, 0, 29, 27, BRASS, { lineWidth: 2.4, shade: 0.3, highlight: 0.3 });
      Paint.blob(ctx, 0, 0, 21, 19, open ? FIRE_LIGHT : BOX, {
        lineWidth: 1.8,
        shade: open ? 0.05 : 0.2,
        highlight: open ? 0.4 : 0,
      });
      if (open) {
        Paint.blob(ctx, 0, 1, 12, 10, Paint.lighten(CINDERFORGE.detail, 0.4), FLAT);
        // the louvers swung up out of the way
        for (let i = -1; i <= 1; i++) {
          Paint.poly(
            ctx,
            [-19, -23 - (i + 1) * 5, 19, -23 - (i + 1) * 5, 17, -19 - (i + 1) * 5, -17, -19 - (i + 1) * 5],
            IRON_LIGHT,
            PLATE_STYLE,
          );
        }
      } else {
        for (let i = -1; i <= 1; i++) {
          Paint.poly(ctx, [-19, i * 11 - 4, 19, i * 11 - 4, 17, i * 11 + 4, -17, i * 11 + 4], IRON_LIGHT, PLATE_STYLE);
        }
      }
      arcRivets(ctx, 0, 0, 25, 23, 0, TAU * 0.9, 9, IRON_LIGHT);
    }
    ctx.restore();
    Paint.grain(ctx, 0, 0, width, height, rng, 1);
  },
});
// One bellows: leather in folds between two boards. Stands on its foot; it is squeezed by scaling its height.
defineSprite('bo:bk_bellows', {
  width: 44,
  height: 76,
  anchorX: 22,
  anchorY: 70,
  paint(ctx) {
    ctx.save();
    ctx.translate(22, 70);
    for (let i = 0; i < 5; i++) {
      const y = -8 - i * 11,
        halfWidth = 17 - (i % 2) * 3;
      Paint.poly(
        ctx,
        [-halfWidth, y, -halfWidth + 3, y - 11, halfWidth - 3, y - 11, halfWidth, y],
        i % 2 ? LEATHER : Paint.darken(LEATHER, 0.2),
        PLATE_STYLE,
      );
    }
    Paint.poly(ctx, [-19, 0, -19, -8, 19, -8, 19, 0], BRASS, PLATE_STYLE);
    Paint.poly(ctx, [-17, -63, -15, -70, 15, -70, 17, -63], BRASS, PLATE_STYLE);
    rivets(ctx, [-12, -4, 0, -4, 12, -4], IRON_LIGHT);
    ctx.restore();
  },
});

// ---- fire: the breath, the lava
const JET = [Object.freeze({ variant: 0 }), Object.freeze({ variant: 1 })];
// 360 wide: the tongues reach 355 px from the canvas's left edge at most (the last one's center at 14 + 280, its
// half-width up to 40 x (0.6 + 280 / 300)); measured, variant 0 paints to 355 and variant 1 to 340.
defineSprite('bo:bk_jet', {
  width: 360,
  height: 170,
  anchorX: 14,
  anchorY: 85,
  paint(ctx, width, height, args, rng) {
    if (args.variant) {
      rng.next();
      rng.next();
      rng.next();
    }
    ctx.save();
    ctx.translate(14, 85);
    // tongues of flame along a cone 290 long that opens to the width of the sweep (0.24 rad either side)
    for (let layer = 0; layer < 3; layer++) {
      const color = layer === 0 ? FIRE_DARK : layer === 1 ? FIRE : FIRE_LIGHT,
        scale = 1 - layer * 0.24,
        count = 9 - layer * 2;
      ctx.globalAlpha = layer === 0 ? 0.8 : 0.9;
      for (let i = 0; i < count; i++) {
        const radius = 30 + (i / (count - 1)) * 250 * (1 - layer * 0.12),
          half = radius * 0.25 * scale,
          y = rng.range(-0.5, 0.5) * half * 0.9,
          radiusX = rng.range(26, 40) * (0.6 + radius / 300),
          radiusY = Math.max(7, half * rng.range(0.55, 0.8));
        ctx.save();
        ctx.translate(radius, y);
        ctx.rotate(y * 0.01);
        Paint.blob(ctx, 0, 0, radiusX, radiusY, color, FLAT);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    Paint.blob(ctx, 26, 0, 30, 9, Paint.lighten(CINDERFORGE.detail, 0.35), FLAT);
    ctx.restore();
  },
});
const LAVA = [0, 1, 2].map(function (variant) {
  return Object.freeze({ variant });
});
defineSprite(
  'bo:bk_lava',
  /** @satisfies {import('../../../gfx/sprites.js').SpriteDefinition<{ variant: number }>} */ ({
    width: TILE,
    height: TILE,
    anchorX: 0,
    anchorY: 0,
    paint(ctx, width, height, args, rng) {
      for (let i = 0; i < args.variant * 2; i++) rng.next();
      ctx.fillStyle = FIRE_DARK;
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = FIRE;
      ctx.fillRect(2, 2, width - 4, height - 4);
      Paint.glow(ctx, width / 2 + rng.range(-6, 6), height / 2 + rng.range(-6, 6), 15, FIRE_LIGHT, 0.9);
      // plates of dark crust with the glow in the cracks between them
      for (let i = 0; i < 5; i++) {
        const cx = rng.range(5, width - 5),
          cy = rng.range(5, height - 5),
          radius = rng.range(6, 11),
          points = [];
        for (let k = 0; k < 5; k++) {
          const angle = (k / 5) * TAU + rng.range(-0.3, 0.3),
            spotRadius = radius * rng.range(0.7, 1.1);
          points.push(cx + Math.cos(angle) * spotRadius, cy + Math.sin(angle) * spotRadius * 0.8);
        }
        Paint.poly(ctx, points, CRUST, { lineWidth: 1.2, shade: 0.2, highlight: 0.1 });
      }
    },
  }),
);

defineFx('bk_soot', {
  count: [1, 2],
  speed: [14, 34],
  angle: -Math.PI / 2,
  spread: 0.5,
  life: [0.9, 1.5],
  size: [5, 9],
  sizeEnd: 2.2,
  color: [SOOT, IRON_DARK, CINDERFORGE.dark],
  gravity: -34,
  drag: 0.8,
  shape: 'smoke',
});
defineFx('bk_cough', {
  count: [8, 12],
  speed: [50, 150],
  angle: -Math.PI / 2,
  spread: 0.8,
  life: [0.4, 0.9],
  size: [3, 7],
  sizeEnd: 1.6,
  color: [SOOT, FIRE, FIRE_LIGHT],
  gravity: -20,
  drag: 1.2,
  shape: 'smoke',
});
defineFx('bk_sparks', {
  count: [3, 5],
  speed: [40, 130],
  spread: 1.1,
  life: [0.25, 0.5],
  size: [1.5, 3],
  sizeEnd: 0,
  color: [FIRE, FIRE_LIGHT],
  gravity: 260,
  drag: 0.6,
  shape: 'spark',
  add: true,
});
defineFx('bk_embers', {
  count: [8, 12],
  speed: [14, 60],
  angle: -Math.PI / 2,
  spread: 1.4,
  life: [0.9, 1.6],
  size: [1.5, 3.5],
  sizeEnd: 0,
  color: [CINDER, FIRE_LIGHT],
  gravity: -44,
  drag: 1,
  shape: 'mote',
  add: true,
  unscaled: true,
});

// ---- pose (eased on cosmetic time; read only by the drawing)
const MARKS = 4;
/**
 * The art's own state, kept on the King's data as `art`.
 * @typedef {object} BellowsArt
 * @property {number} t the renderer time of the last pose step
 * @property {number} done the renderer time of the frame the pose was last stepped for
 * @property {number} lastX where he stood at the last pose step, x
 * @property {number} lastY where he stood at the last pose step, y
 * @property {number} walk how fast he walks, 0 to 1
 * @property {number} step the walk cycle's phase, radians
 * @property {number} heat how hot he looks
 * @property {number} slump how far he slumps, 0 to 1
 * @property {number} inhale how far he draws breath while a fire breath is warned, 0 to 1
 * @property {number} cough when he last coughed slag, renderer time
 * @property {number} puff seconds to the next puff of smoke from the crown
 * @property {number} releaseCount how many bursts of the release have shown, while he dies
 * @property {number} hammer when the hammer last came down, renderer time; nothing reads it
 * @property {Float32Array} marks the hammer's dents: x, y and renderer time for each of MARKS
 * @property {number} markIndex the dent written next
 * @property {number} seen the hammer's swing: -1 none, 0 warned, 1 come down
 */
/**
 * The art's state on the King's data, made on first use.
 * @param {import('./bellowsking.js').BellowsData} data the boss's data
 * @returns {BellowsArt} its art state
 */
function artOf(data) {
  return (
    data.art ||
    (data.art = {
      t: -99,
      done: -1,
      lastX: 0,
      lastY: 0,
      walk: 0,
      step: 0,
      heat: 0,
      slump: 0,
      inhale: 0,
      cough: -99,
      puff: 0,
      releaseCount: 0,
      hammer: -99,
      marks: new Float32Array(MARKS * 3),
      markIndex: 0,
      seen: -1,
    })
  );
}
const DIR = [0, 1, 2, 3, 4, 5].map(function (k) {
  return Object.freeze({ dir: k * 1.05 });
});
/**
 * Steps the art's state once per frame: the walk, the heat, the slump, the hammer's dents, the smoke.
 * @param {import('../../entities.js').Entity<import('./bellowsking.js').BellowsData>} boss the boss entity
 * @returns {BellowsArt} its art state
 */
function pose(boss) {
  const data = boss.data,
    art = artOf(data),
    now = Renderer.time;
  if (art.done === now) return art;
  let dt = now - art.t;
  art.t = now;
  art.done = now;
  const gap = !(dt >= 0) || dt > 0.25;
  if (gap) dt = 9;
  const dying = boss.stun > 50,
    vent = data.vent === 'open' && !dying;
  // how fast he is walking, from how far he has moved since the last frame
  const moved = gap
    ? 0
    : Math.sqrt((boss.x - art.lastX) * (boss.x - art.lastX) + (boss.y - art.lastY) * (boss.y - art.lastY)) /
      Math.max(0.001, dt);
  art.lastX = boss.x;
  art.lastY = boss.y;
  art.walk = easeToward(art.walk, Math.min(1, moved / 50), 8, dt);
  if (!gap) art.step += dt * (data.state === 'stamp' ? 11 : 6) * art.walk;
  art.heat = easeToward(art.heat, dying ? 0 : vent || data.state === 'stamp' ? 1.25 : data.heat / HEAT_MAX, 3, dt);
  art.slump = easeToward(art.slump, vent ? 1 : dying ? 0.6 : 0, vent ? 8 : 3, dt);
  const breath = data.breath,
    warned = breath && breath.on && !breath.fired && breath.tag === 'breath';
  art.inhale = easeToward(art.inhale, warned ? 1 : 0, warned ? 3 : 12, dt);
  // the hammer has come down: remember where, for the dent
  if (data.pose === 'hammer') {
    const warnTime = warnOf(data);
    if (data.poseTimer >= warnTime && art.seen === 0) {
      art.seen = 1;
      art.hammer = now;
      const mark = art.markIndex;
      art.markIndex = (mark + 1) % MARKS;
      art.marks[mark * 3] = data.aimX;
      art.marks[mark * 3 + 1] = data.aimY;
      art.marks[mark * 3 + 2] = now;
      for (let k = 0; k < 6; k++) Particles.emit('bk_sparks', data.aimX, data.aimY, DIR[k]);
    } else if (data.poseTimer < warnTime) art.seen = 0;
  } else art.seen = -1;
  // smoke from the crown: a puff now and then, thick and fast when he is hot; a cough of slag when the mortars go
  if (!gap && !dying) {
    art.puff -= dt * (0.6 + art.heat * 2.4);
    if (art.puff <= 0) {
      art.puff = 0.5;
      Particles.emit('bk_soot', boss.x + Rng.fx.range(-30, 30), boss.y - 196);
    }
    if (data.pose === 'mortar' && data.poseTimer < 0.2 && now - art.cough > 0.6) {
      art.cough = now;
      Particles.emit('bk_cough', boss.x - 18, boss.y - 200);
      Particles.emit('bk_cough', boss.x + 18, boss.y - 196);
    }
    if (warned && Rng.fx.chance(0.25)) {
      Particles.emit('bk_sparks', boss.x + Math.cos(data.face) * 40, boss.y - 60 + Math.sin(data.face) * 16);
    }
  }
  return art;
}
/**
 * How long the hammer's warning lasts.
 * @param {import('./bellowsking.js').BellowsData} data the boss's data
 * @returns {number} seconds
 */
function warnOf(data) {
  return 0.8 * (data.phase > 1 ? 0.85 : 1);
}

// ---- the hooks
/**
 * Layer 3 (on the floor): the lava that has crept in, the dents of the hammer.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./bellowsking.js').BellowsData>} boss the boss entity
 */
export function drawDecal(ctx, boss) {
  const data = boss.data,
    art = pose(boss),
    now = Renderer.time,
    list = data.atk;
  for (let i = 0; i < list.length; i++) {
    const slot = list[i];
    if (!slot.on || !slot.keep || !slot.fired || !slot.tiles) continue;
    for (let j = 0; j < slot.n; j++) {
      const tileX = slot.tiles[j * 2],
        tileY = slot.tiles[j * 2 + 1];
      ctx.drawImage(
        Sprites.get('bo:bk_lava', LAVA[(tileX * 7 + tileY * 3) % 3]).canvas,
        tileX * TILE,
        tileY * TILE,
        TILE,
        TILE,
      );
    }
  }
  const dent = Sprites.get('bo:bk_dent', NO_ARGUMENTS);
  for (let i = 0; i < MARKS; i++) {
    const t0 = art.marks[i * 3 + 2];
    if (!(t0 > 0)) continue;
    const age = now - t0;
    if (age < -1 || age > 14) continue;
    Sprites.drawTransformed(
      ctx,
      dent,
      art.marks[i * 3],
      art.marks[i * 3 + 1],
      i * 1.9,
      1,
      1,
      age > 10 ? (14 - age) / 4 : 1,
    );
  }
}
/**
 * Which way he is drawn, from where he faces.
 * @param {number} face where he faces, radians
 * @returns {number} 0 toward us, 1 side on, 2 away from us
 */
function viewOf(face) {
  const faceY = Math.sin(face);
  return faceY > 0.45 ? 0 : faceY < -0.45 ? 2 : 1;
}
/**
 * Draws the hammer: dragged at rest, heaved overhead as the slam is warned, brought down toward the warned circle.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./bellowsking.js').BellowsData>} boss the boss entity
 * @param {BellowsArt} art its art state
 * @param {number} handX the hammer hand, x from the boss
 * @param {number} handY the hammer hand, y from the boss
 * @param {number} faceX where he faces, x of the unit vector
 * @param {number} faceY where he faces, y of the unit vector
 * @param {boolean} far true when the hand is on his far side, drawn behind him and a little smaller
 */
function hammer(ctx, boss, art, handX, handY, faceX, faceY, far) {
  const data = boss.data,
    now = Renderer.time,
    sprite = Sprites.get('bo:bk_hammer', NO_ARGUMENTS),
    side = handX < 0 ? -1 : 1;
  // dragged behind him at rest; spent (the vent open), it drops in front of him so that it never covers the vent
  const rest =
    Math.PI / 2 -
    side * 0.42 * (1 - (handX > -10 && handX < 10 ? 2.4 : -0.5) * art.slump) +
    Math.sin(art.step) * 0.05 * art.walk;
  let rotation = rest,
    len = 1;
  if (data.pose === 'hammer') {
    const warnTime = warnOf(data),
      poseTimer = data.poseTimer;
    const up = -Math.PI / 2 - (faceX >= 0 ? 1 : -1) * 0.35,
      aimX = faceX * 92 - handX,
      aimY = faceY * 92 - handY;
    const hit = Math.atan2(aimY, aimX),
      reach = clamp(Math.sqrt(aimX * aimX + aimY * aimY) / HAMMER_REACH, 0.78, 1.3);
    const raise = smoothstep(poseTimer / (warnTime * 0.55)),
      fall = poseTimer < warnTime ? 0 : Math.min(1, (poseTimer - warnTime) / 0.06),
      back = smoothstep((poseTimer - warnTime - 0.45) / 0.35);
    const quiver = poseTimer < warnTime ? Math.sin(now * 40) * 0.03 * raise * (poseTimer / warnTime) : 0;
    rotation = rest + angleDifference(rest, up) * raise + quiver;
    if (fall > 0) {
      rotation = up + angleDifference(up, hit) * fall * fall;
      len = 1 + (reach - 1) * fall;
    }
    if (back > 0) {
      rotation = hit + angleDifference(hit, rest) * back;
      len = reach + (1 - reach) * back;
    }
  }
  Sprites.drawTransformed(ctx, sprite, boss.rx + handX, boss.ry + handY, rotation, len, far ? 0.9 : 1, 1);
  if (boss.flash > 0) {
    Sprites.drawTransformed(
      ctx,
      Sprites.flash(sprite),
      boss.rx + handX,
      boss.ry + handY,
      rotation,
      len,
      far ? 0.9 : 1,
      0.3,
    );
  }
}
/**
 * Draws the fire breath: a pilot flame while it is warned, then the jet along the sweep.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./bellowsking.js').BellowsData>} boss the boss entity
 * @param {boolean} add true on the glow layer (drawn additively)
 */
function jet(ctx, boss, add) {
  const breath = boss.data.breath,
    now = Renderer.time;
  if (!breath || !breath.on || breath.tag !== 'breath') return;
  if (!breath.fired) {
    // warned: a pilot flame licks out along the edge the sweep starts from
    const warned = breath.t / breath.warn,
      sprite = Sprites.get('bo:bk_jet', JET[0]);
    Sprites.drawTransformed(
      ctx,
      sprite,
      breath.x,
      breath.y,
      breath.p1,
      0.1 + 0.16 * warned + Math.sin(now * 31) * 0.02,
      0.3 + 0.2 * warned,
      add ? 0.5 : 0.9,
    );
    return;
  }
  const progress = (breath.t - breath.warn) / breath.live,
    angle = breath.p1 + angleDifference(breath.p1, breath.p2) * progress,
    flicker = Math.floor(now * 14) % 2;
  const grow = Math.min(1, progress * 9) * (progress > 0.92 ? (1 - progress) / 0.08 : 1);
  Sprites.drawTransformed(
    ctx,
    Sprites.get('bo:bk_jet', JET[flicker]),
    breath.x,
    breath.y,
    angle,
    grow * (1 + Math.sin(now * 23) * 0.03),
    flicker ? -1 : 1,
    add ? 0.55 : 1,
  );
}
/**
 * Layer 5: the King, with his hammer and the flame he breathes.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./bellowsking.js').BellowsData>} boss the boss entity
 */
export function drawBody(ctx, boss) {
  const data = boss.data,
    art = pose(boss),
    now = Renderer.time,
    dying = boss.stun > 50;
  const deathFraction = dying && data.dieAt >= 0 ? Math.min(1, (now - data.dieAt) / 1.3) : 0;
  const faceX = Math.cos(data.face),
    faceY = Math.sin(data.face),
    view = viewOf(data.face),
    flip = faceX < 0 ? -1 : 1,
    verticalFlip = view === 1 ? flip : 1;
  const x = boss.rx,
    y = boss.ry,
    hit = boss.flash > 0;
  boss.light = dying ? LIGHT_FREE : art.heat > 0.7 ? LIGHT_HOT : LIGHT_COOL;
  if (dying && art.releaseCount < 3 && deathFraction >= art.releaseCount * 0.3) {
    art.releaseCount++;
    Particles.emit('bk_embers', boss.x, boss.y - 70);
  }
  // breathing, walking, the pump of the bellows through his frame
  const stamp = data.state === 'stamp',
    pump = Math.sin(now * (2.2 + art.heat * 3 + art.inhale * 9));
  const stepSine = Math.sin(art.step),
    bob =
      -Math.abs(stepSine) * (stamp ? 5 : 2.4) * art.walk +
      pump * 0.9 * (1 - art.slump) +
      art.slump * 7 +
      deathFraction * 5;
  const swell = art.inhale * 0.05 + pump * 0.006,
    shake = hit ? Math.sin(now * 90) * 1.6 : stamp ? Math.sin(now * 37) * 0.8 : 0;
  const lean =
    (art.slump * 0.1 + deathFraction * 0.06 - art.inhale * 0.05) * (view === 1 ? flip : view === 0 ? 0.3 : -0.3) +
    stepSine * 0.02 * art.walk;
  const breathUp =
    data.breath &&
    data.breath.on &&
    data.breath.tag === 'breath' &&
    Math.sin(
      data.breath.fired
        ? data.breath.p1 +
            angleDifference(data.breath.p1, data.breath.p2) * ((data.breath.t - data.breath.warn) / data.breath.live)
        : data.breath.p1,
    ) < -0.1;
  if (breathUp) jet(ctx, boss, false);
  // legs
  const leg = Sprites.get('bo:bk_leg', NO_ARGUMENTS),
    lift = stamp ? 9 : 5;
  if (view === 1) {
    Sprites.drawTransformed(
      ctx,
      leg,
      x - 14 * flip + stepSine * 5 * art.walk * flip,
      y - 2 - Math.max(0, -stepSine) * lift * art.walk,
      0,
      0.8,
      1,
      1,
    );
    Sprites.drawTransformed(
      ctx,
      leg,
      x + 12 * flip - stepSine * 5 * art.walk * flip,
      y + 3 - Math.max(0, stepSine) * lift * art.walk,
      0,
      0.85,
      1,
      1,
    );
  } else {
    Sprites.drawTransformed(ctx, leg, x - 28, y - Math.max(0, stepSine) * lift * art.walk, 0, 1, 1, 1);
    Sprites.drawTransformed(ctx, leg, x + 28, y - Math.max(0, -stepSine) * lift * art.walk, 0, -1, 1, 1);
  }
  // his hammer hand is his right: on our left when he faces us, toward us when he faces right
  const handX = view === 0 ? -62 : view === 2 ? 62 : -4 * flip,
    handY = -112 + bob,
    far = view === 1 && faceX < 0;
  if (far) hammer(ctx, boss, art, handX, handY, faceX, faceY, true);
  const body = Sprites.get('bo:bk_body', VIEWS[view]);
  ctx.save();
  ctx.translate(x + shake, y + bob);
  ctx.rotate(lean);
  ctx.scale(verticalFlip * (1 + swell), 1 + swell * 0.6);
  const baseAlpha = ctx.globalAlpha;
  ctx.drawImage(body.canvas, -body.anchorX, -body.anchorY, body.width, body.height);
  if (view !== 2) {
    // the fire in the grate: Ewart's Kindling. It gutters when he is spent and stands steady when he is freed.
    const grateX = view === 1 ? 58 : 0,
      hot = 0.75 + art.heat * 0.3 + art.inhale * 0.3,
      grateScale = view === 1 ? 0.5 : 1;
    const flameSize = dying ? 1 + deathFraction * 0.35 : art.slump > 0.5 ? 0.6 + Math.sin(now * 19) * 0.12 : hot;
    for (let i = -1; i <= 1; i++) {
      if (view === 1 && i !== 0) continue;
      const wobble = dying ? 0 : Math.sin(now * (9 + i * 2) + i * 2) * 2;
      flame(ctx, grateX + i * 13 * grateScale + wobble * 0.4, -46, (i === 0 ? 40 : 30) * flameSize + wobble, CINDER, 1);
    }
    const grate = Sprites.get('bo:bk_grate', GRATE[view === 1 ? 1 : 0]);
    ctx.drawImage(grate.canvas, grateX - grate.anchorX, -46 - grate.anchorY, grate.width, grate.height);
  }
  if (hit) {
    const flash = Sprites.flash(body);
    ctx.globalAlpha = baseAlpha * 0.35;
    ctx.drawImage(flash.canvas, -flash.anchorX, -flash.anchorY, flash.width, flash.height);
    ctx.globalAlpha = baseAlpha;
  }
  ctx.restore();
  if (!far) hammer(ctx, boss, art, handX, handY, faceX, faceY, false);
  if (!breathUp) jet(ctx, boss, false);
}
/**
 * The pack on his back (the vent part). It is where the fight's code puts the weak point: on the floor behind him.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<{ role: string }>} part the part entity; part.owner is the boss
 */
export function drawVent(ctx, part) {
  // A vent's owner is the Bellows King: bellowsking.js makes the vent with Boss.part(boss, ...).
  const boss = /** @type {import('../../entities.js').Entity<import('./bellowsking.js').BellowsData> | null} */ (
    part.owner
  );
  if (!boss || !boss.data) return;
  const data = boss.data,
    art = pose(boss),
    now = Renderer.time,
    open = data.vent === 'open' && !(boss.stun > 50);
  const faceY = Math.sin(data.face),
    faceX = Math.cos(data.face),
    side = Math.abs(faceY) <= 0.45 ? 1 : 0,
    flip = faceX < 0 ? -1 : 1;
  part.sortBias = faceY > 0.45 ? -40 : 6;
  const x = part.rx,
    y = part.ry - 40 + art.slump * 6;
  const rate = 2.2 + art.heat * 3 + art.inhale * 9,
    pump = boss.stun > 50 ? 0.3 : open ? 0.2 + Math.sin(now * 3) * 0.04 : 0.5 + 0.5 * Math.sin(now * rate);
  const bellows = Sprites.get('bo:bk_bellows', NO_ARGUMENTS),
    pack = Sprites.get('bo:bk_pack', PACK[side + (open ? 2 : 0)]);
  if (side) {
    Sprites.drawTransformed(ctx, bellows, x + 2 * flip, y - 14, 0, 1, 0.55 + 0.45 * pump, 1);
    Sprites.drawTransformed(ctx, pack, x, y, 0, flip, 1, 1);
    Sprites.drawTransformed(ctx, bellows, x + 12 * flip, y - 10, 0, 1, 0.55 + 0.45 * (1 - pump), 1);
  } else {
    Sprites.drawTransformed(ctx, bellows, x - 34, y - 16, 0, 1, 0.55 + 0.45 * pump, 1);
    Sprites.drawTransformed(ctx, bellows, x + 34, y - 16, 0, 1, 0.55 + 0.45 * (1 - pump), 1);
    Sprites.drawTransformed(ctx, pack, x, y, 0, 1, 1, 1);
  }
  if (part.flash > 0) Sprites.drawTransformed(ctx, Sprites.flash(pack), x, y, 0, side ? flip : 1, 1, 0.7);
  if (open && Rng.fx.chance(0.2)) Particles.emit('bk_steam', part.x, part.y - 50);
}
const SEAM = [-48, -108, 48, -108, -50, -40, 50, -40, -22, -124, -27, -74, 22, -124, 27, -74]; // hoops and plate seams
/**
 * Layer 9: the heat in his seams and ports, the fire in the grate, the open vent, the flame, the lava.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./bellowsking.js').BellowsData>} boss the boss entity
 */
export function drawGlow(ctx, boss) {
  const data = boss.data,
    art = pose(boss),
    now = Renderer.time,
    dying = boss.stun > 50,
    x = boss.rx,
    y = boss.ry,
    list = data.atk;
  const faceX = Math.cos(data.face),
    view = viewOf(data.face),
    flip = faceX < 0 ? -1 : 1;
  const deathFraction = dying && data.dieAt >= 0 ? Math.min(1, (now - data.dieAt) / 1.3) : 0;
  // lava: a slow breathing glow on each tile
  ctx.fillStyle = FIRE;
  for (let i = 0; i < list.length; i++) {
    const slot = list[i];
    if (!slot.on || !slot.keep || !slot.fired || !slot.tiles) continue;
    for (let j = 0; j < slot.n; j++) {
      ctx.globalAlpha = 0.16 + Math.sin(now * 2.4 + j * 1.3) * 0.08;
      ctx.fillRect(slot.tiles[j * 2] * TILE, slot.tiles[j * 2 + 1] * TILE, TILE, TILE);
    }
  }
  ctx.globalAlpha = 1;
  jet(ctx, boss, true);
  const breath = data.breath;
  if (breath && breath.on && breath.fired && breath.tag === 'breath') {
    const progress = (breath.t - breath.warn) / breath.live,
      angle = breath.p1 + angleDifference(breath.p1, breath.p2) * progress;
    glow(ctx, breath.x + Math.cos(angle) * 60, breath.y + Math.sin(angle) * 60, 90, FIRE, 0.6);
    glow(ctx, breath.x + Math.cos(angle) * 190, breath.y + Math.sin(angle) * 190, 120, FIRE, 0.45);
  }
  // the grate and the ports
  const heat = Math.min(1.25, art.heat),
    heatPulse = heat * (0.85 + Math.sin(now * 7) * 0.15);
  if (view !== 2) {
    const grateX = x + (view === 1 ? 58 * flip : 0);
    glow(
      ctx,
      grateX,
      y - 66,
      60 + heat * 20 + art.inhale * 30 + deathFraction * 60,
      CINDER,
      dying ? 0.6 + deathFraction * 0.3 : art.slump > 0.5 ? 0.3 : 0.5 + heat * 0.2 + art.inhale * 0.3,
    );
    if (view === 0) {
      glow(ctx, x - 16, y - 143, 16 + heat * 8, FIRE, (0.5 + heatPulse * 0.4) * (1 - deathFraction));
      glow(ctx, x + 16, y - 143, 16 + heat * 8, FIRE, (0.5 + heatPulse * 0.4) * (1 - deathFraction));
    } else glow(ctx, x + 24 * flip, y - 143, 16 + heat * 8, FIRE, (0.5 + heatPulse * 0.4) * (1 - deathFraction));
  }
  // seams: nothing when he is cool, bright lines round the hoops and down the plates when he is hot
  if (heat > 0.15 && !dying) {
    ctx.strokeStyle = FIRE;
    ctx.lineCap = 'round';
    ctx.lineWidth = 3;
    ctx.globalAlpha = Math.min(1, (heat - 0.15) * heatPulse);
    ctx.beginPath();
    ctx.ellipse(x, y - 113, 50, 9, 0, 0.1, Math.PI - 0.1);
    ctx.moveTo(x + 51, y - 45);
    ctx.ellipse(x, y - 45, 51, 10, 0, 0, Math.PI);
    if (view !== 0) {
      ctx.moveTo(x, y - 122);
      ctx.quadraticCurveTo(x, y - 74, x, y - 28);
    }
    ctx.moveTo(x + SEAM[8], y + SEAM[9]);
    ctx.quadraticCurveTo(x + SEAM[10], y + SEAM[11], x + SEAM[8], y - 26);
    ctx.moveTo(x + SEAM[12], y + SEAM[13]);
    ctx.quadraticCurveTo(x + SEAM[14], y + SEAM[15], x + SEAM[12], y - 26);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineCap = 'butt';
    glow(ctx, x, y - 76, 110, FIRE, 0.18 * heat);
  }
  // the vent: open, it shines
  const vent = data.ventPart;
  if (vent && !vent.dead && data.vent === 'open' && !dying) {
    const flicker = 0.8 + Math.sin(now * 9) * 0.15;
    glow(ctx, vent.rx, vent.ry - 40, 120, FIRE, 0.55 * flicker);
    glow(ctx, vent.rx, vent.ry - 40, 50, Paint.lighten(CINDERFORGE.detail, 0.4), 0.9 * flicker);
  }
  if (dying) {
    glow(ctx, x, y - 80, 80 + 160 * deathFraction, CINDER, 0.5 * deathFraction);
    shapeOfLight(ctx, x, y - 8 - 44 * deathFraction, 140, CINDER, deathFraction, true);
  }
}
