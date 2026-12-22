// The Briarmother: her picture. DESIGN 8, STORY 6.1: Orla Mossbeck's wall of briars with Orla in it,
// a vast rooted bloom at the center of tw_08. Nothing here decides anything about the fight. It reads her data and draws:
//   on the floor, a mat of dark bark roots across the middle of the arena and a root run out to each bramble anchor;
//   a wreath of thorned vines; in it the bud, built of eight sepals that stand shut and hard (armored) and fold back
//   as petals when she opens, with the heart and Orla's Kindling in it; two curled vines at her sides, one of which
//   reaches out and sweeps as the thorned frond of the whip; roots that hump along the warned lines and burst up.
// Deep rose and wine on the Thornwood's green, pale thorn tips, Gloam violet in the cracks of the bark.
// Every big shape is a cached sprite (ARCHITECTURE 7.3). The per-frame part is drawImage, no allocation.
import { TILE } from '../../../core/const.js';
import { defineSprite, defineFx } from '../../../core/registry.js';
import { angleDifference, easeToward } from '../../../core/mathx.js';
import { Paint } from '../../../gfx/paint.js';
import { Sprites } from '../../../gfx/sprites.js';
import { Renderer } from '../../../gfx/renderer.js';
import { Rng } from '../../../core/rng.js';
import { Particles } from '../../../gfx/particles.js';
import { Boss } from '../../boss.js';
import { THORNWOOD, HEARTHGLADE, HOLLOW, ROOT, GLOAM, GLOAM_LIP, TAU, glow, shapeOfLight, flame } from '../_draw.js';

// ---- tones (computed once)
/**
 * Her rose, and its lighter tone; briarmother.js uses them for the seed shot and her effects.
 */
export const ROSE = Paint.darken(Paint.mix(HEARTHGLADE.detail, HOLLOW.accent, 0.3), 0.1),
  ROSE_LIGHT = Paint.mix(ROSE, HEARTHGLADE.light, 0.42);
/**
 * Deep wine, the dark of her petals; briarmother.js outlines the thorn shot with it.
 */
export const WINE = Paint.darken(Paint.mix(HEARTHGLADE.detail, HOLLOW.alternate, 0.5), 0.3);
/**
 * The pale tone of a thorn tip; briarmother.js paints the thorn shot with it.
 */
export const THORN = Paint.mix(HEARTHGLADE.light, THORNWOOD.light, 0.3);
/**
 * Her bark, and its lighter tone; briarmother.js colors the splinters of her effects with them.
 */
export const BARK = Paint.mix(HEARTHGLADE.dark, HEARTHGLADE.base, 0.4),
  BARK_LIGHT = Paint.mix(BARK, HEARTHGLADE.light, 0.34);
const PETAL = Paint.mix(ROSE, HEARTHGLADE.light, 0.62),
  BARK_DARK = Paint.darken(BARK, 0.35),
  ASH = Paint.mix(THORNWOOD.dark, THORNWOOD.alternate, 0.35);
const CRACK = Paint.mix(HOLLOW.alternate, HOLLOW.accent, 0.5),
  HEART = Paint.mix(ROOT, WINE, 0.3);
const BLOOM_A = HEARTHGLADE.light,
  BLOOM_B = Paint.mix(THORNWOOD.light, HEARTHGLADE.light, 0.5);
const LIGHT_SHUT = { r: 240, color: THORNWOOD.accent, i: 0.7, flicker: 0.1 },
  LIGHT_OPEN = { r: 330, color: ROOT, i: 0.95, flicker: 0.12 };

/** @typedef {import('../../../gfx/sprites.js').RandomGenerator} RandomGenerator */
/** @typedef {import('./briarmother.js').BriarData} BriarData */
/** @typedef {import('../../entities.js').Entity<BriarData>} BriarEntity */

// ---- small painters (sprite time only)
const THIN_LINE = { lineWidth: 1.2, shade: 0.2, highlight: 0.1 },
  FLAT = { outline: false, shade: 0.2, highlight: 0.1 },
  NOLINE = { outline: false, shade: 0, highlight: 0 };
/**
 * One pale thorn.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x its foot's x, px
 * @param {number} y its foot's y, px
 * @param {number} angle the way it points, radians
 * @param {number} len its length, px
 * @param {string} [color] its color; THORN when left out
 */
function thorn(ctx, x, y, angle, len, color) {
  const dirX = Math.cos(angle),
    dirY = Math.sin(angle),
    perpendicularX = -dirY,
    perpendicularY = dirX,
    halfWidth = len * 0.3,
    sideX = perpendicularX * halfWidth,
    sideY = perpendicularY * halfWidth;
  Paint.poly(
    ctx,
    [x + sideX, y + sideY, x + dirX * len, y + dirY * len, x - sideX, y - sideY],
    color || THORN,
    THIN_LINE,
  );
}
/**
 * A quadratic sampled into count + 1 points, with a slow wobble across it.
 * @param {RandomGenerator} rng the painter's random generator
 * @param {number} x0 start x, px
 * @param {number} y0 start y, px
 * @param {number} controlX control x, px
 * @param {number} controlY control y, px
 * @param {number} x1 end x, px
 * @param {number} y1 end y, px
 * @param {number} count the segments
 * @param {number} wobbleSize the wobble's size, px
 * @returns {Float32Array} x, y, ... of the points
 */
function curve(rng, x0, y0, controlX, controlY, x1, y1, count, wobbleSize) {
  const points = new Float32Array((count + 1) * 2),
    dx = x1 - x0,
    dy = y1 - y0,
    distance = Math.sqrt(dx * dx + dy * dy) || 1,
    normalX = -dy / distance,
    normalY = dx / distance;
  const phase = rng.angle(),
    waves = rng.range(1.6, 2.8);
  for (let i = 0; i <= count; i++) {
    const fraction = i / count,
      rest = 1 - fraction,
      options = Math.sin(fraction * waves * Math.PI + phase) * wobbleSize * Math.sin(fraction * Math.PI);
    points[i * 2] = rest * rest * x0 + 2 * rest * fraction * controlX + fraction * fraction * x1 + normalX * options;
    points[i * 2 + 1] =
      rest * rest * y0 + 2 * rest * fraction * controlY + fraction * fraction * y1 + normalY * options;
  }
  return points;
}
/**
 * One stroke pass along a strand, segment by segment, its width going from startWidth to endWidth.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {Float32Array} points x, y, ... of the strand
 * @param {number} startWidth the width at the start, px
 * @param {number} endWidth the width at the end, px
 * @param {number} extra px added to each segment's line width
 * @param {number} share the share of the width this pass strokes
 * @param {number} offsetX the pass's x offset, in widths
 * @param {number} offsetY the pass's y offset, in widths
 * @param {string} color the color
 */
function pass(ctx, points, startWidth, endWidth, extra, share, offsetX, offsetY, color) {
  const count = points.length / 2 - 1;
  ctx.strokeStyle = color;
  for (let i = 0; i < count; i++) {
    const width = startWidth + (endWidth - startWidth) * (i / count);
    ctx.lineWidth = Math.max(0.8, width * share + extra);
    ctx.beginPath();
    ctx.moveTo(points[i * 2] + offsetX * width, points[i * 2 + 1] + offsetY * width);
    ctx.lineTo(points[i * 2 + 2] + offsetX * width, points[i * 2 + 3] + offsetY * width);
    ctx.stroke();
  }
}
/**
 * One strand of bark vine along points, startWidth wide at the start and endWidth at the end: outline, body, a lit upper edge, a
 * shaded lower one, Gloam violet in its cracks, pale thorns.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {RandomGenerator} rng the painter's random generator
 * @param {Float32Array} points x, y, ... of the strand
 * @param {number} startWidth the width at the start, px
 * @param {number} endWidth the width at the end, px
 * @param {{ color?: string, highlight?: string, thorn?: number, thornLength?: number, crack?: number }} options color: the bark color; highlight:
 *   the lit edge's; thorn: a thorn every that many points (0 or left out: none); thornLength: the thorns' length; crack: the
 *   chance of a crack at a point
 */
function strand(ctx, rng, points, startWidth, endWidth, options) {
  const count = points.length / 2 - 1,
    color = options.color || BARK;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  pass(ctx, points, startWidth, endWidth, 4.2, 1, 0, 0, Paint.outlineOf(color));
  pass(ctx, points, startWidth, endWidth, 0, 1, 0, 0, color);
  ctx.globalAlpha = 0.7;
  pass(ctx, points, startWidth, endWidth, 0, 0.34, 0.2, 0.22, Paint.darken(color, 0.3));
  ctx.globalAlpha = 0.85;
  pass(ctx, points, startWidth, endWidth, 0, 0.26, -0.2, -0.24, options.highlight || BARK_LIGHT);
  ctx.globalAlpha = 1;
  const crack = options.crack === undefined ? 0.3 : options.crack;
  for (let i = 1; i < count - 1; i++) {
    if (!rng.chance(crack)) continue;
    const width = startWidth + (endWidth - startWidth) * (i / count);
    if (width < 6) continue;
    const next = Math.min(count, i + 1),
      offsetX = rng.range(-0.12, 0.12) * width,
      offsetY = rng.range(-0.12, 0.12) * width;
    ctx.strokeStyle = GLOAM;
    ctx.lineWidth = Math.max(2, width * 0.26);
    ctx.beginPath();
    ctx.moveTo(points[i * 2] + offsetX, points[i * 2 + 1] + offsetY);
    ctx.lineTo(points[next * 2] + offsetX, points[next * 2 + 1] + offsetY);
    ctx.stroke();
    ctx.strokeStyle = CRACK;
    ctx.lineWidth = Math.max(1.2, width * 0.11);
    ctx.stroke();
    i += 2;
  }
  const every = options.thorn || 0;
  if (every > 0) {
    let side = rng.sign();
    for (let i = 2; i < count; i += every) {
      const width = startWidth + (endWidth - startWidth) * (i / count),
        angle = Math.atan2(points[i * 2 + 3] - points[i * 2 - 1], points[i * 2 + 2] - points[i * 2 - 2]);
      const perpendicularX = -Math.sin(angle) * side,
        perpendicularY = Math.cos(angle) * side;
      thorn(
        ctx,
        points[i * 2] + perpendicularX * width * 0.42,
        points[i * 2 + 1] + perpendicularY * width * 0.42,
        angle + side * rng.range(0.9, 1.35),
        (options.thornLength || 9) * rng.range(0.8, 1.2),
      );
      side = -side;
    }
  }
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
}
/**
 * A five-petaled blossom.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {RandomGenerator} rng the painter's random generator
 * @param {number} x center x, px
 * @param {number} y center y, px
 * @param {number} radius px
 */
function blossom(ctx, rng, x, y, radius) {
  for (let k = 0; k < 5; k++) {
    Paint.blob(
      ctx,
      x + Math.cos((k * TAU) / 5) * radius,
      y + Math.sin((k * TAU) / 5) * radius,
      radius * 0.9,
      radius * 0.9,
      k % 2 ? BLOOM_A : BLOOM_B,
      FLAT,
    );
  }
  Paint.blob(ctx, x, y, radius * 0.55, radius * 0.55, THORNWOOD.detail, NOLINE);
}

// ---- on the floor: the root mat, the runs to the anchors
const NO_ARGUMENTS = Object.freeze({});
defineSprite('bo:bm_mat', {
  width: 780,
  height: 540,
  anchorX: 390,
  anchorY: 262,
  paint(ctx, width, height, args, rng) {
    const cx = 390,
      cy = 262;
    Paint.shadow(ctx, cx, cy + 14, 330, 200, 0.26);
    Paint.shadow(ctx, cx, cy + 12, 190, 112, 0.4);
    for (let i = 0; i < 30; i++) {
      // fallen petals
      const angle = rng.angle(),
        radius = rng.range(120, 330);
      ctx.save();
      ctx.translate(cx + Math.cos(angle) * radius * 1.08, cy + Math.sin(angle) * radius * 0.62);
      ctx.rotate(rng.angle());
      Paint.blob(ctx, 0, 0, rng.range(3.5, 6), rng.range(2, 3.4), i % 3 ? ROSE : i % 2 ? ROSE_LIGHT : WINE, FLAT);
      ctx.restore();
    }
    const count = 10,
      options = { thorn: 7, thornLength: 8, crack: 0.28 },
      fine = { thorn: 0, crack: 0 };
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * TAU + 0.3 + rng.range(-0.14, 0.14),
        len = rng.range(215, 335),
        bend = rng.range(-0.4, 0.4);
      const points = curve(
        rng,
        cx + Math.cos(angle) * 44,
        cy + 12 + Math.sin(angle) * 26,
        cx + Math.cos(angle + bend) * len * 0.6,
        cy + 12 + Math.sin(angle + bend) * len * 0.38,
        cx + Math.cos(angle) * len * 1.1,
        cy + 12 + Math.sin(angle) * len * 0.68,
        28,
        10,
      );
      for (let fork = 0; fork < 2; fork++) {
        // forks first: the main root lies over them
        const point = 9 + rng.integer(12),
          forkAngle = angle + rng.sign() * rng.range(0.45, 0.9),
          forkLength = rng.range(40, 90),
          x0 = points[point * 2],
          y0 = points[point * 2 + 1];
        strand(
          ctx,
          rng,
          curve(
            rng,
            x0,
            y0,
            x0 + Math.cos(forkAngle) * forkLength * 0.5,
            y0 + Math.sin(forkAngle) * forkLength * 0.4,
            x0 + Math.cos(forkAngle) * forkLength,
            y0 + Math.sin(forkAngle) * forkLength * 0.7,
            10,
            3,
          ),
          10 - point * 0.2,
          2.5,
          fine,
        );
      }
      strand(ctx, rng, points, rng.range(22, 28), 4, options);
    }
    for (let i = 0; i < 7; i++) {
      const angle = rng.angle(),
        radius = rng.range(30, 120);
      Paint.glow(
        ctx,
        cx + Math.cos(angle) * radius,
        cy + 12 + Math.sin(angle) * radius * 0.6,
        rng.range(30, 54),
        GLOAM,
        0.5,
      );
    }
    Paint.grain(ctx, 0, 0, width, height, rng, 1);
  },
});
// The flowers that open along the roots when she is released (drawn over the mat, fading in).
defineSprite('bo:bm_matbloom', {
  width: 780,
  height: 540,
  anchorX: 390,
  anchorY: 262,
  paint(ctx, width, height, args, rng) {
    for (let i = 0; i < 80; i++) {
      const angle = rng.angle(),
        radius = rng.range(70, 330);
      blossom(
        ctx,
        rng,
        390 + Math.cos(angle) * radius * 1.08,
        274 + Math.sin(angle) * radius * 0.64,
        rng.range(2.6, 4.4),
      );
    }
  },
});
// A root run from her (the left end) to an anchor: 330 long before it is stretched to fit. burnt: charred, broken.
const RUN_LEN = 330;
const RUN_ARGS = [0, 1, 2, 3].map(function (variant) {
  return Object.freeze({ variant: variant % 2, burnt: variant >> 1 });
});
defineSprite('bo:bm_run', {
  width: 360,
  height: 90,
  anchorX: 12,
  anchorY: 45,
  paint(ctx, width, height, args, rng) {
    if (args.variant) {
      rng.next();
      rng.next();
      rng.next();
    }
    const burnt = args.burnt === 1,
      options = burnt
        ? { color: ASH, highlight: Paint.lighten(ASH, 0.18), thorn: 0, crack: 0 }
        : { thorn: 5, thornLength: 9, crack: 0.3 };
    const points = curve(rng, 12, 45, 150 + rng.range(-30, 30), 45 + rng.range(-34, 34), 12 + RUN_LEN, 45, 34, 12);
    if (burnt) {
      // charred lengths with gaps
      for (let k = 0; k < 3; k++) {
        const first = 2 + k * 11,
          part = points.subarray(first * 2, (first + 8) * 2);
        strand(ctx, rng, part, 12 - k * 2, 9 - k * 2, options);
      }
      for (let i = 0; i < 16; i++) {
        const point = rng.integer(34);
        Paint.blob(
          ctx,
          points[point * 2] + rng.range(-12, 12),
          points[point * 2 + 1] + rng.range(-9, 9),
          rng.range(2, 4),
          rng.range(1.4, 2.6),
          i % 2 ? ASH : THORNWOOD.dark,
          NOLINE,
        );
      }
    } else {
      for (let fork = 0; fork < 3; fork++) {
        const point = 6 + fork * 9,
          forkAngle = rng.sign() * rng.range(0.5, 1.0),
          x0 = points[point * 2],
          y0 = points[point * 2 + 1];
        strand(
          ctx,
          rng,
          curve(rng, x0, y0, x0 + 20, y0 + Math.sin(forkAngle) * 14, x0 + 44, y0 + Math.sin(forkAngle) * 30, 8, 2),
          6,
          2,
          { thorn: 3, thornLength: 6, crack: 0 },
        );
      }
      strand(ctx, rng, points, 20, 12, options);
    }
    Paint.grain(ctx, 0, 0, width, height, rng, 1);
  },
});
// Where the roots are about to come up: split soil and a root's back.
defineSprite('bo:bm_hump', {
  width: 64,
  height: 44,
  anchorX: 32,
  anchorY: 24,
  paint(ctx, width, height, args, rng) {
    Paint.shadow(ctx, 32, 26, 30, 16, 0.5);
    ctx.strokeStyle = Paint.rgba(THORNWOOD.dark, 0.9);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = rng.angle();
      ctx.moveTo(32 + Math.cos(angle) * 8, 25 + Math.sin(angle) * 5);
      ctx.lineTo(32 + Math.cos(angle) * rng.range(18, 28), 25 + Math.sin(angle) * rng.range(9, 15));
    }
    ctx.stroke();
    ctx.lineCap = 'butt';
    strand(ctx, rng, curve(rng, 14, 28, 32, 8, 50, 27, 8, 1), 9, 8, { thorn: 3, thornLength: 6, crack: 0.3 });
  },
});
// A root burst up through the floor: thorned tips out of broken soil. Stands on its anchor.
const SPIKE_ARGS = [0, 1, 2].map(function (variant) {
  return Object.freeze({ variant });
});
defineSprite(
  'bo:bm_spike',
  /** @satisfies {import('../../../gfx/sprites.js').SpriteDefinition<{ variant: number }>} */ ({
    width: 72,
    height: 96,
    anchorX: 36,
    anchorY: 80,
    paint(ctx, width, height, args, rng) {
      for (let i = 0; i < args.variant; i++) rng.next();
      Paint.shadow(ctx, 38, 82, 30, 11, 0.5);
      const count = 3;
      for (let i = 0; i < count; i++) {
        const baseX = 22 + i * 14 + rng.range(-3, 3),
          top = i === 1 ? rng.range(8, 16) : rng.range(26, 40),
          lean = (i - 1) * rng.range(6, 12);
        strand(
          ctx,
          rng,
          curve(rng, baseX, 82, baseX + lean * 0.2, 50, baseX + lean, top, 9, 2),
          i === 1 ? 14 : 10,
          2.5,
          {
            thorn: 2,
            thornLength: 9,
            crack: 0.25,
          },
        );
      }
      for (let i = 0; i < 7; i++) {
        Paint.blob(
          ctx,
          36 + rng.range(-26, 26),
          82 + rng.range(-4, 5),
          rng.range(3, 6),
          rng.range(2, 3.4),
          i % 2 ? THORNWOOD.dark : BARK,
          FLAT,
        );
      }
    },
  }),
);

// ---- the wreath of vines she sits in (back half, front half), and its flowers
const WREATH = [Object.freeze({ front: 0 }), Object.freeze({ front: 1 })];
/**
 * An arc of an ellipse sampled into count + 1 points, its radius wobbling.
 * @param {RandomGenerator} rng the painter's random generator
 * @param {number} cx center x, px
 * @param {number} cy center y, px
 * @param {number} radiusX x radius, px
 * @param {number} radiusY y radius, px
 * @param {number} startAngle the start angle, radians
 * @param {number} endAngle the end angle, radians
 * @param {number} count the segments
 * @param {number} wobbleSize the wobble, a share of the radius
 * @param {number} phase the wobble's phase
 * @returns {Float32Array} x, y, ... of the points
 */
function ring(rng, cx, cy, radiusX, radiusY, startAngle, endAngle, count, wobbleSize, phase) {
  const points = new Float32Array((count + 1) * 2);
  for (let i = 0; i <= count; i++) {
    const fraction = i / count,
      angle = startAngle + (endAngle - startAngle) * fraction,
      wobble = 1 + Math.sin(fraction * 5.3 + phase) * wobbleSize;
    points[i * 2] = cx + Math.cos(angle) * radiusX * wobble;
    points[i * 2 + 1] = cy + Math.sin(angle) * radiusY * wobble;
  }
  return points;
}
defineSprite('bo:bm_wreath', {
  width: 340,
  height: 200,
  anchorX: 170,
  anchorY: 100,
  paint(ctx, width, height, args, rng) {
    const front = args.front === 1,
      cx = 170,
      cy = 100;
    if (!front) Paint.shadow(ctx, cx, cy + 16, 150, 70, 0.5);
    const startAngle = front ? -0.22 : Math.PI - 0.22,
      endAngle = startAngle + Math.PI + 0.44;
    const options = { thorn: 3, thornLength: 11, crack: 0.22 };
    for (let k = 0; k < 3; k++) {
      const radiusX = 118 - k * 17 + (front ? 4 : 0),
        radiusY = 50 - k * 9 + (front ? 4 : 0);
      strand(
        ctx,
        rng,
        ring(
          rng,
          cx,
          cy + (front ? 4 : 0),
          radiusX,
          radiusY,
          startAngle + k * 0.12,
          endAngle - k * 0.1,
          30,
          0.07,
          rng.angle(),
        ),
        15 - k * 1.5,
        13 - k * 1.5,
        options,
      );
    }
    // loose ends that curl up out of it
    for (let i = 0; i < (front ? 3 : 4); i++) {
      const angle = front ? 0.5 + i * 1.05 : Math.PI + 0.45 + i * 0.75,
        x0 = cx + Math.cos(angle) * 112,
        y0 = cy + Math.sin(angle) * 46,
        up = front ? 16 : 30;
      strand(
        ctx,
        rng,
        curve(rng, x0, y0, x0 + Math.cos(angle) * 26, y0 - up * 0.3, x0 + Math.cos(angle) * 14, y0 - up, 9, 3),
        8,
        2.5,
        { thorn: 2, thornLength: 8, crack: 0 },
      );
    }
    Paint.grain(ctx, 0, 0, width, height, rng, 1);
  },
});
defineSprite('bo:bm_wreathbloom', {
  width: 340,
  height: 200,
  anchorX: 170,
  anchorY: 100,
  paint(ctx, width, height, args, rng) {
    for (let i = 0; i < 34; i++) {
      const angle = rng.angle(),
        scale = rng.range(0.78, 1.1);
      blossom(ctx, rng, 170 + Math.cos(angle) * 112 * scale, 102 + Math.sin(angle) * 48 * scale, rng.range(3.4, 5.4));
    }
  },
});
// A curled vine at her side (the whip at rest). side -1 left, 1 right. Stands on its foot.
const ARMS = [Object.freeze({ side: -1 }), Object.freeze({ side: 1 })];
defineSprite(
  'bo:bm_arm',
  /** @satisfies {import('../../../gfx/sprites.js').SpriteDefinition<{ side: number }>} */ ({
    width: 120,
    height: 170,
    anchorX: 60,
    anchorY: 156,
    paint(ctx, width, height, args, rng) {
      const side = args.side;
      if (side > 0) {
        rng.next();
        rng.next();
      }
      const points = new Float32Array(34 * 2);
      // up and out, then a fiddlehead curl inward at the tip (ux: offset from the foot, negative = outward)
      for (let i = 0; i < 34; i++) {
        const along = i / 33;
        let stemX, y;
        if (along < 0.6) {
          const rise = along / 0.6;
          stemX = -(rise * 18 + Math.sin(rise * Math.PI) * 12);
          y = 156 - rise * 100;
        } else {
          const curl = (along - 0.6) / 0.4,
            phase = Math.PI + curl * 4.3,
            radius = 16 - 10 * curl;
          stemX = -2 + radius * Math.cos(phase);
          y = 56 + radius * Math.sin(phase);
        }
        points[i * 2] = 60 - side * stemX;
        points[i * 2 + 1] = y;
      }
      strand(ctx, rng, points, 20, 7, { thorn: 3, thornLength: 12, crack: 0.15 });
      Paint.grain(ctx, 0, 0, width, height, rng, 1);
    },
  }),
);
// The whip: a thorned frond 300 long (the sweep's reach), widening to the width of the sweep that is warned.
defineSprite('bo:bm_whip', {
  width: 340,
  height: 170,
  anchorX: 14,
  anchorY: 85,
  paint(ctx, width, height, args, rng) {
    const x0 = 14,
      y0 = 85;
    const main = curve(rng, x0, y0, x0 + 150, y0 + 26, x0 + 298, y0 - 4, 36, 5);
    const shootStyle = { thorn: 2, thornLength: 9, crack: 0 };
    for (let i = 0; i < 6; i++) {
      // side shoots, swept back like a frond
      const point = 9 + i * 4,
        side = i % 2 ? 1 : -1,
        shootStart = (point / 36) * 298,
        shootEnd = Math.min(296, shootStart + 86),
        lateral = side * shootEnd * 0.19;
      const shootX = main[point * 2],
        shootY = main[point * 2 + 1];
      strand(
        ctx,
        rng,
        curve(
          rng,
          shootX,
          shootY,
          shootX + (shootEnd - shootStart) * 0.6,
          shootY + lateral * 0.25,
          x0 + shootEnd,
          y0 + lateral,
          12,
          2,
        ),
        8,
        2.5,
        shootStyle,
      );
    }
    strand(ctx, rng, main, 20, 6, { thorn: 3, thornLength: 12, crack: 0.25 });
    thorn(ctx, x0 + 296, y0 - 4, 0, 16);
    Paint.grain(ctx, 0, 0, width, height, rng, 1);
  },
});

// ---- the bud: one sepal, seen from outside (hard, plated, thorned) and from inside (a petal). k 0 large, 1 small.
const SEPAL = [Object.freeze({ size: 0 }), Object.freeze({ size: 1 })];
const SEPAL_LENGTH = [112, 88],
  SEPAL_WIDTH = [62, 52];
/**
 * A sepal's outline, pointing up from (0, 0).
 * @param {number} len its length, px
 * @param {number} wide its width, px
 * @returns {number[]} x, y, ... of its corners
 */
function leaf(len, wide) {
  return [
    -wide * 0.3,
    0,
    -wide * 0.5,
    -len * 0.28,
    -wide * 0.44,
    -len * 0.58,
    -wide * 0.2,
    -len * 0.86,
    0,
    -len,
    wide * 0.2,
    -len * 0.86,
    wide * 0.44,
    -len * 0.58,
    wide * 0.5,
    -len * 0.28,
    wide * 0.3,
    0,
  ];
}
/**
 * Half a sepal's width at a point along it, on the outline leaf() draws.
 * @param {number} wide its width, px
 * @param {number} fraction how far along, 0 at the foot to 1 at the tip
 * @returns {number} px
 */
function halfWidthAt(wide, fraction) {
  return fraction < 0.28
    ? wide * (0.3 + (0.2 * fraction) / 0.28)
    : fraction < 0.58
      ? wide * (0.5 - (0.06 * (fraction - 0.28)) / 0.3)
      : fraction < 0.86
        ? wide * (0.44 - (0.24 * (fraction - 0.58)) / 0.28)
        : wide * 0.2 * (1 - (fraction - 0.86) / 0.14);
}
defineSprite(
  'bo:bm_sepal',
  /** @satisfies {import('../../../gfx/sprites.js').SpriteDefinition<{ size: number }>} */ ({
    width: 80,
    height: 136,
    anchorX: 40,
    anchorY: 124,
    paint(ctx, width, height, args, rng) {
      const len = SEPAL_LENGTH[args.size],
        wide = SEPAL_WIDTH[args.size];
      ctx.save();
      ctx.translate(40, 124);
      Paint.poly(ctx, leaf(len, wide), WINE, { lineWidth: 2.6, shade: 0.3, highlight: 0.1 });
      // three plates, the lower over the upper, each with a pale lip
      for (let i = 2; i >= 0; i--) {
        const startFraction = 0.04 + i * 0.27,
          endFraction = startFraction + 0.2,
          lipEnd = Math.min(0.97, startFraction + 0.4),
          startWidth = halfWidthAt(wide, startFraction) - 2,
          endWidth = halfWidthAt(wide, endFraction) - 2;
        const color = i === 2 ? ROSE : i === 1 ? Paint.mix(ROSE, WINE, 0.32) : Paint.mix(ROSE, WINE, 0.6);
        Paint.poly(
          ctx,
          [
            -startWidth,
            -len * startFraction,
            -endWidth,
            -len * endFraction,
            0,
            -len * lipEnd,
            endWidth,
            -len * endFraction,
            startWidth,
            -len * startFraction,
            0,
            -len * startFraction + 7,
          ],
          color,
          {
            lineWidth: 1.8,
            shade: 0.36,
            highlight: 0.1,
          },
        );
        ctx.strokeStyle = Paint.rgba(ROSE_LIGHT, 0.75);
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-endWidth + 2, -len * endFraction - 1);
        ctx.lineTo(-1, -len * lipEnd + 3);
        ctx.stroke();
        ctx.lineCap = 'butt';
        thorn(ctx, -endWidth + 1, -len * endFraction, -Math.PI * 0.82, 9);
        thorn(ctx, endWidth - 1, -len * endFraction, -Math.PI * 0.18, 9);
      }
      ctx.strokeStyle = Paint.rgba(Paint.darken(WINE, 0.3), 0.6);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.lineTo(0, -len * 0.9);
      ctx.stroke();
      Paint.poly(ctx, [-5.5, -len + 13, 0, -len - 9, 5.5, -len + 13], THORN, {
        lineWidth: 1.6,
        shade: 0.2,
        highlight: 0.2,
      });
      ctx.restore();
      Paint.grain(ctx, 0, 0, width, height, rng, 1);
    },
  }),
);
defineSprite(
  'bo:bm_petal',
  /** @satisfies {import('../../../gfx/sprites.js').SpriteDefinition<{ size: number }>} */ ({
    width: 80,
    height: 136,
    anchorX: 40,
    anchorY: 124,
    paint(ctx, width, height, args, rng) {
      const len = SEPAL_LENGTH[args.size],
        wide = SEPAL_WIDTH[args.size];
      ctx.save();
      ctx.translate(40, 124);
      Paint.poly(ctx, leaf(len, wide), PETAL, { lineWidth: 2.4, shade: 0.28, highlight: 0.2 });
      ctx.save();
      ctx.beginPath();
      const leafPoints = leaf(len, wide);
      ctx.moveTo(leafPoints[0], leafPoints[1]);
      for (let i = 2; i < leafPoints.length; i += 2) ctx.lineTo(leafPoints[i], leafPoints[i + 1]);
      ctx.closePath();
      ctx.clip();
      Paint.glow(ctx, 0, -len * 0.08, len * 0.62, WINE, 0.85);
      Paint.glow(ctx, 0, -len * 0.2, len * 0.5, ROSE, 0.7);
      ctx.strokeStyle = Paint.rgba(ROSE, 0.7);
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = -2; i <= 2; i++) {
        ctx.moveTo(i * 3, -len * 0.1);
        ctx.quadraticCurveTo(i * wide * 0.16, -len * 0.5, i * wide * 0.17, -len * (0.86 - Math.abs(i) * 0.1));
      }
      ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.restore();
      ctx.strokeStyle = Paint.rgba(HEARTHGLADE.light, 0.7);
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-wide * 0.44, -len * 0.56);
      ctx.lineTo(-wide * 0.2, -len * 0.85);
      ctx.lineTo(-2, -len * 0.97);
      ctx.stroke();
      ctx.lineCap = 'butt';
      Paint.poly(ctx, [-4, -len + 9, 0, -len - 6, 4, -len + 9], THORN, { lineWidth: 1.4, shade: 0.2, highlight: 0.2 });
      ctx.restore();
      Paint.grain(ctx, 0, 0, width, height, rng, 1);
    },
  }),
);
// The heart of the bloom: a dark cup, a ring of pale stamens, the pod the Kindling stands on.
defineSprite('bo:bm_heart', {
  width: 96,
  height: 80,
  anchorX: 48,
  anchorY: 44,
  paint(ctx, width, height, args, rng) {
    Paint.blob(ctx, 48, 44, 40, 30, Paint.darken(WINE, 0.25), { lineWidth: 2.4, shade: 0.4, highlight: 0.05 });
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * TAU + rng.range(-0.1, 0.1),
        x = 48 + Math.cos(angle) * 30,
        y = 44 + Math.sin(angle) * 21;
      ctx.strokeStyle = Paint.rgba(PETAL, 0.8);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(48 + Math.cos(angle) * 16, 44 + Math.sin(angle) * 11);
      ctx.lineTo(x, y);
      ctx.stroke();
      Paint.blob(ctx, x, y, 3.2, 3.2, THORN, { lineWidth: 1, shade: 0.2, highlight: 0.3 });
    }
    Paint.blob(ctx, 48, 46, 19, 14, HEART, { lineWidth: 2, shade: 0.3, highlight: 0.4 });
  },
});

// ---- a bramble anchor: a knot of her vine out of the floor with a bud of its own
defineSprite('bo:bm_anchor', {
  width: 96,
  height: 120,
  anchorX: 48,
  anchorY: 92,
  paint(ctx, width, height, args, rng) {
    Paint.shadow(ctx, 50, 96, 34, 12, 0.5);
    const options = { thorn: 2, thornLength: 9, crack: 0.12 };
    // three coils, widest at the floor, back halves first
    for (let k = 0; k < 3; k++) {
      strand(
        ctx,
        rng,
        ring(rng, 48, 88 - k * 17, 26 - k * 5, 10 - k * 1.5, Math.PI, TAU, 12, 0.04, rng.angle()),
        12 - k,
        12 - k,
        { thorn: 0, crack: 0 },
      );
    }
    Paint.poly(ctx, [40, 92, 43, 40, 53, 40, 57, 92], BARK_DARK, { lineWidth: 2, shade: 0.3, highlight: 0.1 });
    for (let k = 0; k < 3; k++) {
      strand(
        ctx,
        rng,
        ring(rng, 48, 88 - k * 17, 26 - k * 5, 10 - k * 1.5, -0.1, Math.PI + 0.1, 14, 0.04, rng.angle()),
        13 - k,
        13 - k,
        options,
      );
    }
    // its own small bud, shut
    ctx.save();
    ctx.translate(48, 44);
    for (let i = -1; i <= 1; i++) {
      ctx.save();
      ctx.rotate(i * 0.42);
      ctx.scale(0.36, 0.36);
      Paint.poly(ctx, leaf(96, 58), i === 0 ? ROSE : Paint.mix(ROSE, WINE, 0.4), {
        lineWidth: 5,
        shade: 0.32,
        highlight: 0.2,
      });
      ctx.restore();
    }
    ctx.save();
    ctx.scale(0.34, 0.34);
    Paint.poly(ctx, leaf(80, 50), Paint.mix(ROSE, ROSE_LIGHT, 0.4), { lineWidth: 5, shade: 0.3, highlight: 0.24 });
    ctx.restore();
    thorn(ctx, 0, -30, -Math.PI / 2, 9);
    thorn(ctx, -12, -24, -Math.PI * 0.72, 7);
    thorn(ctx, 12, -24, -Math.PI * 0.28, 7);
    ctx.restore();
    Paint.grain(ctx, 0, 0, width, height, rng, 1);
  },
});
defineSprite('bo:bm_stub', {
  width: 72,
  height: 48,
  anchorX: 36,
  anchorY: 30,
  paint(ctx, width, height, args, rng) {
    Paint.shadow(ctx, 36, 30, 34, 16, 0.5);
    for (let i = 0; i < 12; i++) {
      Paint.blob(
        ctx,
        36 + rng.range(-22, 22),
        31 + rng.range(-8, 8),
        rng.range(3, 7),
        rng.range(2, 4),
        i % 3 ? ASH : THORNWOOD.dark,
        FLAT,
      );
    }
    strand(ctx, rng, ring(rng, 36, 30, 16, 6, Math.PI * 0.9, TAU * 1.05, 9, 0.05, 1), 8, 7, {
      color: ASH,
      highlight: Paint.lighten(ASH, 0.18),
      thorn: 0,
      crack: 0,
    });
  },
});

defineFx('bm_spit', {
  count: [6, 9],
  speed: [50, 130],
  angle: -Math.PI / 2,
  spread: 1.0,
  life: [0.3, 0.55],
  size: [2, 5],
  sizeEnd: 0.3,
  color: [ROSE_LIGHT, THORN, ROSE],
  gravity: 260,
  drag: 1,
  spin: 5,
  shape: 'leaf',
});
defineFx('bm_gloam_out', {
  count: [7, 10],
  speed: [14, 50],
  angle: -Math.PI / 2,
  spread: 1.3,
  life: [0.9, 1.5],
  size: [9, 18],
  sizeEnd: 1.8,
  color: [GLOAM, Paint.mix(GLOAM, HOLLOW.alternate, 0.4)],
  gravity: -50,
  drag: 0.8,
  shape: 'smoke',
  unscaled: true,
});

// ---- pose: eased on cosmetic time, read only by the drawing
// The eight sepals. Each: [row (0 back, 1 side, 2 front), size, shut angle, open angle, shut length, open length,
// shut foot x, y, open foot x, y]. A negative open length is a petal folded down toward us.
const SEPAL_POSES = [
  0, 0, -0.2, -0.62, 1.0, 0.84, -9, -22, -13, -30, 0, 0, 0.2, 0.62, 1.0, 0.84, 9, -22, 13, -30, 0, 0, 0, 0, 1.04, 0.8,
  0, -24, 0, -34, 1, 0, -0.46, -1.42, 0.86, 0.98, -17, -8, -22, -20, 1, 0, 0.46, 1.42, 0.86, 0.98, 17, -8, 22, -20, 2,
  0, -0.24, 0.72, 0.8, -0.6, -11, 0, -13, -12, 2, 0, 0.24, -0.72, 0.8, -0.6, 11, 0, 13, -12, 2, 1, 0, 0, 0.78, -0.62, 0,
  6, 0, -8,
];
const SEPAL_COUNT = 8,
  SLOTS = 24,
  BUD_Y = 8,
  BUD_K = 1.12;
/**
 * The art's own state, kept on the boss's data as `art` and made on the first frame it is drawn. The pose values ease
 * toward the fight's state every frame.
 * @typedef {object} BriarArt
 * @property {number} t the renderer time of the last pose step
 * @property {number} done the renderer time of the frame the pose was last stepped for
 * @property {number} open how far the bud is open
 * @property {number} lean her lean, radians
 * @property {number} sq how far the bud squashes (less than 0: stretches)
 * @property {number} swell how far she swells
 * @property {number} wreath how far the wreath bristles
 * @property {number} armL the left arm's size, 0 while the whip is on that side, to 1
 * @property {number} armR the right arm's size, 0 while the whip is on that side, to 1
 * @property {Float32Array} seen per attack slot: when its roots burst (more than 0), -1 when they are due, 0 for none
 * @property {number} flex how far the sepals flex
 * @property {number} wA the whip's angle, radians
 * @property {number} wDir the whip's sweep direction, 1 or -1
 * @property {number} wT when the whip last swept, renderer time
 * @property {number} spitT when she last spat seeds, renderer time
 * @property {number} relN the puffs of Gloam let out while she dies
 * @property {Float32Array} ax each anchor's last x, px
 * @property {Float32Array} ay each anchor's last y, px
 * @property {Uint8Array} has 1 for each anchor seen
 */
/**
 * The art's state on the boss's data, made on first use.
 * @param {BriarData} data the boss's data
 * @returns {BriarArt} its art state
 */
function artOf(data) {
  return (
    data.art ||
    (data.art = {
      t: -99,
      done: -1,
      open: 0,
      lean: 0,
      sq: 0,
      swell: 0,
      wreath: 0,
      armL: 1,
      armR: 1,
      seen: new Float32Array(SLOTS),
      flex: 0,
      wA: 0,
      wDir: 1,
      wT: -99,
      spitT: -99,
      relN: 0,
      ax: new Float32Array(4),
      ay: new Float32Array(4),
      has: new Uint8Array(4),
    })
  );
}
/**
 * Advances the pose values once a frame (cosmetic time).
 * @param {BriarEntity} boss the boss entity
 * @returns {BriarArt} its art state, stepped to this frame
 */
function pose(boss) {
  const data = boss.data,
    art = artOf(data),
    now = Renderer.time;
  if (art.done === now) return art;
  let dt = now - art.t;
  art.t = now;
  art.done = now;
  if (!(dt >= 0) || dt > 0.25) dt = 9; // first frame, or after a gap in drawing: take up the pose at once
  const dying = boss.stun > 50,
    list = data.atk;
  let open = data.bud === 'open' ? 1 : data.bud === 'stunned' ? 1.14 : 0,
    lean = 0,
    squeeze = 0,
    swell = 0,
    wreath = 0,
    armLeft = 1,
    armRight = 1;
  if (dying) open = 1.24;
  else {
    for (let i = 0; i < list.length && i < SLOTS; i++) {
      const slot = list[i],
        tag = slot.tag;
      if (tag === 'roots' || tag === 'bristle') {
        if (slot.on && !slot.fired) {
          art.seen[i] = -1;
          const warned = slot.t / slot.warn;
          if (tag === 'roots') squeeze = Math.max(squeeze, 0.5 + 0.5 * warned);
          else wreath = Math.max(wreath, warned);
        } else if (slot.fired && art.seen[i] === -1) art.seen[i] = now;
        else if (!slot.fired) art.seen[i] = 0;
        continue;
      }
      if (!slot.on) continue;
      if (tag === 'whip') {
        const dir = angleDifference(slot.p1, slot.p2) < 0 ? -1 : 1;
        art.wDir = dir;
        if (!slot.fired) {
          art.wA = slot.p1;
          lean = -0.1 * Math.cos(slot.p1);
        } else {
          const progress = (slot.t - slot.warn) / slot.live;
          art.wA = slot.p1 + angleDifference(slot.p1, slot.p2) * progress;
          lean = 0.1 * Math.cos(art.wA);
        }
        art.wT = now;
        if (Math.cos(slot.p1) < 0) armLeft = 0;
        else armRight = 0;
      } else if (tag === 'burst' && !slot.fired) {
        swell = Math.max(swell, slot.t / slot.warn);
      }
    }
    // a volley of seeds: she gathers, then throws her head up
    if (data.pose === 'seeds' && data.poseT < 0.5 && open < 0.5) {
      squeeze = data.poseT < 0.16 ? 1 : -0.9;
      if (now - art.spitT > 1) {
        art.spitT = now;
        Particles.emit('bm_spit', boss.x, boss.y - 100);
      }
    }
    if (now - art.wT < 0.4) {
      if (Math.cos(art.wA) < 0) armLeft = 0;
      else armRight = 0;
    }
  }
  art.open = easeToward(art.open, open, open > art.open ? 9 : 5, dt);
  art.lean = easeToward(art.lean, lean, 7, dt);
  art.sq = easeToward(art.sq, squeeze, 12, dt);
  art.swell = easeToward(art.swell, swell, 10, dt);
  art.wreath = easeToward(art.wreath, wreath, 10, dt);
  art.armL = easeToward(art.armL, armLeft, 6, dt);
  art.armR = easeToward(art.armR, armRight, 6, dt);
  return art;
}

// ---- drawing
// Layer 2 (the floor): the mat, the runs to the anchors, where the roots will come up.
// One pool of Gloam: a pale lip under two dark stamps, drawn once and cached as a sprite.
defineSprite('bo:bm_pool', {
  width: 192,
  height: 192,
  anchorX: 96,
  anchorY: 96,
  paint(ctx) {
    glow(ctx, 96, 96, 96, GLOAM_LIP, 0.34);
    glow(ctx, 96, 96, 78, GLOAM, 0.75);
    glow(ctx, 96, 96, 60, GLOAM, 0.6);
  },
});
/**
 * Layer 3 (on the floor): the mat of roots, a root run to each anchor (a stub where one has burned), the Gloam
 * pooling over the roots in the second half, and humps along the warned lines where roots will burst.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./briarmother.js').BriarData>} boss the boss entity
 */
export function drawDecal(ctx, boss) {
  const data = boss.data,
    art = pose(boss),
    now = Renderer.time,
    dying = boss.stun > 50;
  const deathFraction = dying && data.dieAt >= 0 ? Math.min(1, (now - data.dieAt) / 1.2) : 0;
  Sprites.drawTransformed(ctx, Sprites.get('bo:bm_mat', NO_ARGUMENTS), boss.rx, boss.ry, 0, 1, 1, 1);
  for (let i = 0; i < 4; i++) {
    const anchor = data.anchors[i];
    if (anchor && !anchor.dead) {
      art.ax[i] = anchor.x;
      art.ay[i] = anchor.y;
      art.has[i] = 1;
    }
    if (!art.has[i]) continue;
    const live = !!anchor && !anchor.dead,
      dx = art.ax[i] - boss.rx,
      dy = art.ay[i] - (boss.ry + 12),
      distance = Math.sqrt(dx * dx + dy * dy);
    const growth = live && anchor.data && anchor.data.grow > 0 ? 1 - anchor.data.grow : 1;
    Sprites.drawTransformed(
      ctx,
      Sprites.get('bo:bm_run', RUN_ARGS[(i % 2) + (live ? 0 : 2)]),
      boss.rx,
      boss.ry + 12,
      Math.atan2(dy, dx),
      (distance / RUN_LEN) * (0.25 + 0.75 * growth),
      i < 2 ? 1 : -1,
      live ? 1 : 0.8,
    );
    if (!live) Sprites.drawTransformed(ctx, Sprites.get('bo:bm_stub', NO_ARGUMENTS), art.ax[i], art.ay[i], 0, 1, 1, 1);
  }
  if (deathFraction > 0) {
    Sprites.drawTransformed(ctx, Sprites.get('bo:bm_matbloom', NO_ARGUMENTS), boss.rx, boss.ry, 0, 1, 1, deathFraction);
  }
  // the second half of the fight: the Gloam in her shows, slow and soft over the roots; it lifts when she is freed
  if (data.phase > 1 && deathFraction < 1) {
    for (let k = 0; k < 5; k++) {
      const gloamX = boss.rx + Math.cos(now * 0.31 + k * 1.4) * (130 + k * 16),
        gloamY = boss.ry + 18 + Math.sin(now * 0.23 + k * 2.1) * 66,
        gloamAlpha = 1 - deathFraction;
      // one cached pool (the same three soft stamps, laid once); stamp by stamp only while it fades at her release
      if (deathFraction <= 0) {
        Sprites.drawTransformed(ctx, Sprites.get('bo:bm_pool', NO_ARGUMENTS), gloamX, gloamY, 0, 1, 1, 1);
      } else {
        glow(ctx, gloamX, gloamY, 96, GLOAM_LIP, 0.34 * gloamAlpha);
        glow(ctx, gloamX, gloamY, 78, GLOAM, 0.75 * gloamAlpha);
        glow(ctx, gloamX, gloamY, 60, GLOAM, 0.6 * gloamAlpha);
      }
    }
  }
  if (dying) return;
  // roots about to erupt: humps run out along each warned line as the warning runs down
  const list = data.atk,
    hump = Sprites.get('bo:bm_hump', NO_ARGUMENTS);
  for (let i = 0; i < list.length; i++) {
    const slot = list[i];
    if (!slot.on || slot.fired || slot.tag !== 'roots') continue;
    const dx = slot.p1 - slot.x,
      dy = slot.p2 - slot.y,
      distance = Math.sqrt(dx * dx + dy * dy) || 1,
      unitX = dx / distance,
      unitY = dy / distance,
      warned = slot.t / slot.warn,
      rotation = Math.atan2(unitY, unitX);
    const reach = Math.min(1, warned * 1.25) * distance;
    for (let radius = 26, k = 0; radius < reach; radius += 50, k++) {
      const x = slot.x + unitX * radius,
        y = slot.y + unitY * radius;
      if (!onFloor(x, y)) break;
      const near = Math.min(1, (reach - radius) / 80),
        scale = (0.55 + 0.45 * warned) * (0.5 + 0.5 * near) * (1 + Math.sin(now * 22 + k * 1.7) * 0.05 * warned);
      Sprites.drawTransformed(ctx, hump, x, y, rotation, scale, scale, 0.5 + 0.5 * near);
    }
  }
}
/**
 * Whether a point is on the arena floor, clear of the walls.
 * @param {number} x world x, px
 * @param {number} y world y, px
 * @returns {boolean} true when on the floor, or when no room is set
 */
function onFloor(x, y) {
  const room = Boss.room;
  return !room || (x > TILE * 1.6 && y > TILE * 1.6 && x < (room.width - 1.6) * TILE && y < (room.height - 1.6) * TILE);
}

/**
 * The sepals of one row of the bud.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {BriarArt} art the art state
 * @param {number} row the row of SEPAL_POSES drawn
 * @param {number} open how far the bud is open
 * @param {number} flash the flash on the petals, 0 to 1
 */
function sepals(ctx, art, row, open, flash) {
  for (let i = 0; i < SEPAL_COUNT; i++) {
    const base = i * 10;
    if (SEPAL_POSES[base] !== row) continue;
    const size = SEPAL_POSES[base + 1],
      sepalOpen = row === 2 ? open : Math.min(1.3, open * (1 + (i % 2) * 0.08));
    const rotation =
      SEPAL_POSES[base + 2] +
      (SEPAL_POSES[base + 3] - SEPAL_POSES[base + 2]) * sepalOpen +
      (row === 2 ? 0 : art.flex * (SEPAL_POSES[base + 2] < 0 ? -1 : SEPAL_POSES[base + 2] > 0 ? 1 : 0));
    const len = SEPAL_POSES[base + 4] + (SEPAL_POSES[base + 5] - SEPAL_POSES[base + 4]) * Math.min(1.1, sepalOpen),
      widthScale = 1 + (row === 2 ? 0.1 * Math.min(1, open) : 0);
    const x = SEPAL_POSES[base + 6] + (SEPAL_POSES[base + 8] - SEPAL_POSES[base + 6]) * Math.min(1, sepalOpen),
      y = SEPAL_POSES[base + 7] + (SEPAL_POSES[base + 9] - SEPAL_POSES[base + 7]) * Math.min(1, sepalOpen);
    const spriteArgs = SEPAL[size];
    if (row === 2) {
      const sprite = Sprites.get(len >= 0 ? 'bo:bm_sepal' : 'bo:bm_petal', spriteArgs);
      Sprites.drawTransformed(ctx, sprite, x, y, rotation, widthScale, len, 1);
      if (flash > 0) Sprites.drawTransformed(ctx, Sprites.flash(sprite), x, y, rotation, widthScale, len, flash);
    } else {
      const fraction = open <= 0.12 ? 0 : open >= 0.6 ? 1 : (open - 0.12) / 0.48,
        inner = Sprites.get('bo:bm_petal', spriteArgs);
      if (fraction > 0) Sprites.drawTransformed(ctx, inner, x, y, rotation, widthScale, len, 1);
      if (fraction < 1) {
        Sprites.drawTransformed(
          ctx,
          Sprites.get('bo:bm_sepal', spriteArgs),
          x,
          y,
          rotation,
          widthScale,
          len,
          1 - fraction,
        );
      }
      if (flash > 0) Sprites.drawTransformed(ctx, Sprites.flash(inner), x, y, rotation, widthScale, len, flash);
    }
  }
}

/**
 * Layer 5: the wreath, the side vines, the bud, the whip, the roots that are up.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./briarmother.js').BriarData>} boss the boss entity
 */
export function drawBody(ctx, boss) {
  const data = boss.data,
    art = pose(boss),
    now = Renderer.time,
    dying = boss.stun > 50,
    x = boss.rx,
    y = boss.ry;
  const deathFraction = dying && data.dieAt >= 0 ? Math.min(1, (now - data.dieAt) / 1.2) : 0;
  const fast = data.phase > 1 ? 1.7 : 1,
    stunned = data.bud === 'stunned' && !dying;
  const breath = Math.sin(now * 1.9 * fast),
    hit = boss.flash > 0 ? 1 : 0;
  const quiver = (art.swell + art.wreath * 0.6) * Math.sin(now * 46);
  boss.light = art.open > 0.5 ? LIGHT_OPEN : LIGHT_SHUT;
  // release: the Gloam leaves her in three breaths
  if (dying && art.relN < 3 && deathFraction >= art.relN * 0.28) {
    art.relN++;
    Particles.emit('bm_gloam_out', boss.x + (art.relN - 2) * 50, boss.y - 30);
  }

  const whipOn = now - art.wT < 0.4,
    whipUp = Math.sin(art.wA) < 0;
  if (!dying) erupt(ctx, boss, art, now, true);
  if (whipOn && whipUp) whip(ctx, boss, art, now);
  const wreathScale = 1 + art.wreath * 0.07 + art.sq * 0.03 + breath * 0.006 + quiver * 0.01;
  Sprites.drawTransformed(ctx, Sprites.get('bo:bm_wreath', WREATH[0]), x, y + 14, 0, wreathScale, wreathScale, 1);
  // the side vines: they sway, hang when she is stunned, and one is away while it whips
  const sway = Math.sin(now * 1.3 * fast) * 0.06,
    droop = stunned ? 0.5 : dying ? 0.2 * deathFraction : 0;
  if (art.armL > 0.02) {
    Sprites.drawTransformed(
      ctx,
      Sprites.get('bo:bm_arm', ARMS[0]),
      x - 96,
      y + 6,
      sway - droop - art.swell * 0.12,
      art.armL,
      art.armL * (1 + breath * 0.02),
      1,
    );
  }
  if (art.armR > 0.02) {
    Sprites.drawTransformed(
      ctx,
      Sprites.get('bo:bm_arm', ARMS[1]),
      x + 96,
      y + 6,
      -sway * 0.8 + droop + art.swell * 0.12,
      art.armR,
      art.armR * (1 - breath * 0.02),
      1,
    );
  }

  // the bud
  const open =
    art.open +
    (art.open < 0.1
      ? 0.018 * (1 + breath) + art.swell * 0.1 + Math.abs(quiver) * 0.03
      : stunned
        ? Math.sin(now * 2.2) * 0.03
        : 0);
  art.flex = art.open < 0.1 ? breath * 0.015 : 0;
  const flash = hit ? (art.open > 0.5 ? 0.7 : 0.4) : 0,
    shake = hit ? Math.sin(now * 95) * 2.2 : 0;
  const scaleX = BUD_K * (1 + art.sq * 0.07 + art.swell * 0.08 + breath * 0.012),
    scaleY = BUD_K * (1 - art.sq * 0.09 + art.swell * 0.08 + breath * 0.02 + (hit ? -0.03 : 0));
  ctx.save();
  ctx.translate(x + shake, y + BUD_Y);
  const budRotation =
    art.lean + (stunned ? 0.07 + Math.sin(now * 1.7) * 0.02 : Math.sin(now * 0.9 * fast) * 0.014) + quiver * 0.012;
  ctx.rotate(budRotation);
  ctx.scale(scaleX, scaleY);
  sepals(ctx, art, 0, open, flash);
  sepals(ctx, art, 1, open, flash);
  if (open > 0.08) {
    const heartAlpha = Math.min(1, (open - 0.08) / 0.3);
    Sprites.drawTransformed(ctx, Sprites.get('bo:bm_heart', NO_ARGUMENTS), 0, -26, 0, 1, 1, heartAlpha);
    flame(
      ctx,
      Math.sin(now * 7) * 0.8,
      -26,
      (30 + Math.sin(now * 9) * 2 + deathFraction * 16) * (stunned ? 0.8 + Math.sin(now * 23) * 0.12 : 1),
      ROOT,
      heartAlpha,
    );
  }
  if (open < 0.5) sepals(ctx, art, 2, open, flash);
  ctx.restore();
  Sprites.drawTransformed(ctx, Sprites.get('bo:bm_wreath', WREATH[1]), x, y + 14, 0, wreathScale, wreathScale, 1);
  if (open >= 0.5) {
    ctx.save();
    ctx.translate(x + shake, y + BUD_Y);
    ctx.rotate(budRotation);
    ctx.scale(scaleX, scaleY);
    sepals(ctx, art, 2, open, flash);
    ctx.restore();
  }
  if (deathFraction > 0) {
    Sprites.drawTransformed(
      ctx,
      Sprites.get('bo:bm_wreathbloom', NO_ARGUMENTS),
      x,
      y + 14,
      0,
      wreathScale,
      wreathScale,
      deathFraction,
    );
  }
  if (dying) return;

  erupt(ctx, boss, art, now, false);
  if (whipOn && !whipUp) whip(ctx, boss, art, now);
}
// Roots that have burst up along a line, and a ring of them when she bristles: up fast, down slowly. Called twice,
// for those behind her (before her body is drawn) and those in front.
/**
 * The burst roots of one side.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {BriarEntity} boss the boss entity
 * @param {BriarArt} art the art state
 * @param {number} now the renderer time
 * @param {boolean} back true for the roots behind her
 */
function erupt(ctx, boss, art, now, back) {
  const list = boss.data.atk;
  for (let i = 0; i < list.length && i < SLOTS; i++) {
    const t0 = art.seen[i];
    if (!(t0 > 0)) continue;
    const age = now - t0;
    if (age > 0.75) continue;
    const slot = list[i],
      up = age < 0.08 ? age / 0.08 : age < 0.4 ? 1 : 1 - (age - 0.4) / 0.35;
    if (slot.tag === 'roots') {
      const dx = slot.p1 - slot.x,
        dy = slot.p2 - slot.y,
        distance = Math.sqrt(dx * dx + dy * dy) || 1,
        unitX = dx / distance,
        unitY = dy / distance;
      for (let radius = 56, k = 0; radius < distance; radius += 58, k++) {
        const thornX = slot.x + unitX * radius - unitY * ((k % 2) * 2 - 1) * 7,
          thornY = slot.y + unitY * radius + unitX * ((k % 2) * 2 - 1) * 7;
        if (!onFloor(thornX, thornY)) break;
        if (thornY < boss.ry !== back) continue;
        Sprites.drawTransformed(
          ctx,
          Sprites.get('bo:bm_spike', SPIKE_ARGS[k % 3]),
          thornX,
          thornY + 10,
          0,
          k % 2 ? 0.9 : -0.9,
          up * (0.8 + (k % 3) * 0.1),
          1,
        );
      }
    } else if (slot.tag === 'bristle') {
      for (let k = 0; k < 12; k++) {
        const angle = (k / 12) * TAU + 0.26,
          pointX = slot.x + Math.cos(angle) * (slot.p1 - 16),
          pointY = slot.y + 8 + Math.sin(angle) * (slot.p1 - 16) * 0.8;
        if (Math.sin(angle) < 0 !== back) continue;
        Sprites.drawTransformed(
          ctx,
          Sprites.get('bo:bm_spike', SPIKE_ARGS[k % 3]),
          pointX,
          pointY + 10,
          Math.cos(angle) * 0.5,
          0.9,
          up * 0.9,
          1,
        );
      }
    }
  }
}
/**
 * The whip. Warned: it reaches out along the edge the sweep starts from, bowed back. Live: it sweeps. Then it draws
 * in.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {BriarEntity} boss the boss entity
 * @param {BriarArt} art the art state
 * @param {number} now the renderer time
 */
function whip(ctx, boss, art, now) {
  const whipSlot = boss.data.whip,
    sprite = Sprites.get('bo:bm_whip', NO_ARGUMENTS);
  let len = 1,
    angle = art.wA,
    whipAlpha = 1;
  if (whipSlot && whipSlot.on && whipSlot.tag === 'whip') {
    if (!whipSlot.fired) {
      const warned = whipSlot.t / whipSlot.warn;
      len = 0.3 + 0.7 * Math.min(1, warned / 0.6) * (2 - Math.min(1, warned / 0.6));
      angle -= art.wDir * (0.1 + 0.05 * Math.sin(now * 30) * warned);
    }
  } else {
    const progress = (now - art.wT) / 0.4;
    len = 1 - 0.7 * progress;
    whipAlpha = 1 - progress * progress;
  }
  Sprites.drawTransformed(ctx, sprite, boss.rx, boss.ry, angle, len, art.wDir * (0.8 + 0.2 * len), whipAlpha);
}

/**
 * Layer 9: her light. Shut, a little of the wood's own glow at the seams; open, Orla's Kindling; released, Orla.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./briarmother.js').BriarData>} boss the boss entity
 */
export function drawGlow(ctx, boss) {
  const data = boss.data,
    art = pose(boss),
    now = Renderer.time,
    x = boss.rx,
    y = boss.ry + BUD_Y - 26 * BUD_K;
  if (art.open > 0.08) {
    const opened = Math.min(1, art.open),
      flicker = data.bud === 'stunned' ? 0.75 + Math.sin(now * 23) * 0.15 : 1;
    glow(ctx, x, y - 8, 150 * opened, ROOT, (0.5 + Math.sin(now * 5) * 0.08) * opened * flicker);
    glow(ctx, x, y - 10, 54, ROOT, 0.7 * opened * flicker);
  } else glow(ctx, x, y - 30, 80, THORNWOOD.accent, 0.12 + art.swell * 0.3 + Math.sin(now * 2) * 0.03);
  if (boss.stun > 50 && data.dieAt >= 0) {
    const progress = Math.min(1, (now - data.dieAt) / 1.3);
    glow(ctx, x, y, 240, ROOT, 0.5 * progress);
    shapeOfLight(ctx, x, y + 20 - 56 * progress, 130, ROOT, progress, false);
  }
}

/**
 * A bramble anchor (a part): the knot sways a little, flashes when it is hit, grows in when it regrows.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {import('../../entities.js').Entity<import('./briarmother.js').AnchorData>} part the part entity; part.owner is the boss
 */
export function drawAnchor(ctx, part) {
  const sprite = Sprites.get('bo:bm_anchor', NO_ARGUMENTS),
    growth = part.data && part.data.grow > 0 ? 1 - part.data.grow : 1;
  const rotation =
    Math.sin(Renderer.time * 1.6 + part.x * 0.01) * 0.035 + (part.flash > 0 ? Math.sin(Renderer.time * 90) * 0.06 : 0);
  Sprites.drawTransformed(ctx, sprite, part.rx, part.ry + 14, rotation, growth, growth, 1);
  if (part.flash > 0) {
    Sprites.drawTransformed(ctx, Sprites.flash(sprite), part.rx, part.ry + 14, rotation, growth, growth, 0.65);
  }
  if (part.data && part.data.grow > 0) part.data.grow = Math.max(0, part.data.grow - 0.02);
  if (part.burnT > 0 && Rng.fx.chance(0.3)) {
    Particles.emit('flame', part.x + Rng.fx.range(-12, 12), part.y - 18 - Rng.fx.range(0, 30));
  }
}
