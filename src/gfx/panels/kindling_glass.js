// Panel `kindling_glass`: the Glasswarden's hall of mirrors, gone still. Every glass holds a cold
// reflection but one, which holds a warm one: Neve as she was. The Kindling of Glass rises blue-white from
// the broken mirror in the middle of the floor (STORY 3.6, 6, 11.6). Pan: across the hall to the warm glass.
import { definePanel } from '../../core/registry.js';
import {
  GLIMMERDEEP,
  HOLLOW,
  HERO,
  GLASS,
  TAU,
  mix,
  darken,
  lighten,
  rgba,
  linearGradient,
  wash,
  mist,
  glow,
  rays,
  dabs,
  ember,
  spirit,
  flecks,
  finish,
} from './_kit.js';

/** @typedef {import('./_kit.js').RandomGenerator} RandomGenerator */

const WARM = mix(HERO.gold, HERO.flame, 0.35);

/**
 * A tall standing mirror with an arched head. (x, y) = middle of its foot, width and height = size of the glass.
 * options: { frame, alpha = how bright the glass is, warm (true: the one that remembers), figure (0..1 reflection
 * strength) }
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x the middle of its foot
 * @param {number} y the foot
 * @param {number} width the glass's width
 * @param {number} height the glass's height
 * @param {{ frame: string, alpha: number, warm?: boolean, figure: number }} options { frame, alpha = how bright the glass
 *   is, warm (true: the one that remembers), figure (0..1 reflection strength) }
 */
function mirror(ctx, rng, x, y, width, height, options) {
  const frame = options.frame,
    bright = options.alpha,
    radius = width / 2,
    top = y - height + radius,
    warm = options.warm;
  /**
   * Begins the arched outline of the glass, grown outward by grow px.
   * @param {number} grow px
   */
  const shape = function (grow) {
    ctx.beginPath();
    ctx.moveTo(x - radius - grow, y + grow * 0.4);
    ctx.lineTo(x - radius - grow, top);
    ctx.arc(x, top, radius + grow, Math.PI, 0);
    ctx.lineTo(x + radius + grow, y + grow * 0.4);
    ctx.closePath();
  };
  // feet
  ctx.fillStyle = darken(frame, 0.3);
  ctx.beginPath();
  ctx.moveTo(x - radius * 1.5, y + width * 0.09);
  ctx.lineTo(x - radius * 0.9, y - width * 0.03);
  ctx.lineTo(x + radius * 0.9, y - width * 0.03);
  ctx.lineTo(x + radius * 1.5, y + width * 0.09);
  ctx.closePath();
  ctx.fill();
  shape(width * 0.09);
  ctx.fillStyle = linearGradient(ctx, x - radius, 0, x + radius, 0, [
    0,
    lighten(frame, 0.25 * bright),
    0.5,
    frame,
    1,
    darken(frame, 0.4),
  ]);
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = darken(frame, 0.6);
  ctx.stroke();
  ctx.save();
  shape(0);
  ctx.clip();
  const innerColor = warm
      ? mix(WARM, HOLLOW.midtone, 0.25)
      : mix(GLIMMERDEEP.midtone, GLIMMERDEEP.light, 0.35 * bright + 0.1),
    outerColor = warm
      ? mix(HERO.ember, GLIMMERDEEP.base, 0.55)
      : mix(GLIMMERDEEP.base, GLIMMERDEEP.midtone, 0.4 * bright);
  wash(ctx, x - radius, y - height, width, height, [0, innerColor, 0.7, outerColor, 1, darken(outerColor, 0.3)]);
  if (warm) glow(ctx, x, y - height * 0.55, height * 0.6, HERO.gold, 0.5);
  if (options.figure > 0) {
    spirit(
      ctx,
      x + (warm ? 0 : (rng.next() - 0.5) * width * 0.2),
      y - height * 0.03,
      height * 0.74,
      warm ? lighten(WARM, 0.2) : GLIMMERDEEP.light,
      options.figure,
      1,
    );
  }
  // the sheen: two slanting bars of light across the glass
  ctx.fillStyle = rgba(warm ? HERO.flame : GLIMMERDEEP.detail, 0.1 + 0.1 * bright);
  for (let i = 0; i < 2; i++) {
    const streakX = x - radius + width * (0.1 + i * 0.4 + rng.next() * 0.1),
      streakWidth = width * (0.1 + rng.next() * 0.12);
    ctx.beginPath();
    ctx.moveTo(streakX + height * 0.3, y - height);
    ctx.lineTo(streakX + height * 0.3 + streakWidth, y - height);
    ctx.lineTo(streakX + streakWidth - height * 0.1, y);
    ctx.lineTo(streakX - height * 0.1, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  shape(0);
  ctx.lineWidth = 1;
  ctx.strokeStyle = rgba(warm ? HERO.flame : GLIMMERDEEP.detail, 0.12 + 0.4 * bright);
  ctx.stroke();
}
/**
 * The ice floor: what stands on it shows again below as a soft streak.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} x its middle
 * @param {number} y its top
 * @param {number} width its width
 * @param {number} len its length
 * @param {string} color its color
 * @param {number} alpha its strength at the top
 */
function streak(ctx, x, y, width, len, color, alpha) {
  ctx.fillStyle = linearGradient(ctx, 0, y, 0, y + len, [0, rgba(color, alpha), 1, rgba(color, 0)]);
  ctx.fillRect(x - width / 2, y, width, len);
}

definePanel('kindling_glass', {
  layers: [
    // The cavern, and the far wall with its rank of small dim glasses.
    {
      depth: 0,
      paint(ctx, width, height, rng) {
        const top = darken(GLIMMERDEEP.dark, 0.1),
          midtone = mix(GLIMMERDEEP.base, GLIMMERDEEP.midtone, 0.35),
          low = mix(GLIMMERDEEP.base, GLIMMERDEEP.dark, 0.4);
        wash(ctx, 0, 0, width, height, [
          0,
          top,
          0.45,
          midtone,
          0.62,
          mix(midtone, GLIMMERDEEP.midtone, 0.4),
          0.7,
          low,
          1,
          darken(low, 0.3),
        ]);
        glow(ctx, 600, 300, 620, GLIMMERDEEP.light, 0.22);
        // columns of ice from roof to floor
        for (let i = 0; i < 16; i++) {
          const x = ((i + rng.next() * 0.8) * width) / 16,
            halfWidth = 20 + rng.next() * 50,
            color = mix(GLIMMERDEEP.midtone, GLIMMERDEEP.light, 0.1 + rng.next() * 0.25);
          ctx.fillStyle = linearGradient(ctx, x - halfWidth, 0, x + halfWidth, 0, [
            0,
            rgba(color, 0),
            0.4,
            rgba(lighten(color, 0.2), 0.55),
            0.6,
            rgba(color, 0.5),
            1,
            rgba(color, 0),
          ]);
          ctx.fillRect(x - halfWidth, 0, halfWidth * 2, 440);
        }
        // icicles from the roof
        ctx.fillStyle = rgba(mix(GLIMMERDEEP.midtone, GLIMMERDEEP.detail, 0.3), 0.6);
        ctx.beginPath();
        for (let i = 0; i < 70; i++) {
          const x = rng.next() * width,
            len = 30 + rng.next() * rng.next() * 170,
            halfWidth = 4 + len * 0.06;
          ctx.moveTo(x - halfWidth, 0);
          ctx.lineTo(x + halfWidth, 0);
          ctx.lineTo(x + (rng.next() - 0.5) * 4, len);
          ctx.closePath();
        }
        ctx.fill();
        const frame = mix(GLIMMERDEEP.alternate, GLIMMERDEEP.midtone, 0.5);
        for (let i = 0; i < 9; i++) {
          const x = 80 + i * 130 + (rng.next() - 0.5) * 20;
          if (Math.abs(x - 600) > 50) {
            mirror(ctx, rng, x, 436, 46, 130 + rng.next() * 30, { frame, alpha: 0.3, figure: 0.25 });
          }
        }
        wash(ctx, 0, 436, width, height - 436, [
          0,
          mix(GLIMMERDEEP.midtone, GLIMMERDEEP.light, 0.2),
          0.3,
          mix(GLIMMERDEEP.base, GLIMMERDEEP.midtone, 0.4),
          1,
          darken(GLIMMERDEEP.base, 0.4),
        ]);
        mist(ctx, 0, 330, width, 120, GLIMMERDEEP.light, 0.2);
        finish(ctx, width, height, rng, 0.4);
      },
    },
    // The hall: tall glasses standing about the floor, cold in all of them but one.
    {
      depth: 0.45,
      paint(ctx, width, height, rng) {
        const frame = mix(mix(GLIMMERDEEP.alternate, GLIMMERDEEP.light, 0.3), GLIMMERDEEP.base, 0.25);
        const set = [
          [150, 486, 118, 318, 0],
          [372, 462, 96, 262, 0],
          [828, 462, 96, 262, 1],
          [1056, 488, 120, 322, 0],
        ];
        // the floor first, with every glass standing on its own reflection
        wash(ctx, 0, 452, width, height - 452, [
          0,
          rgba(mix(GLIMMERDEEP.midtone, GLIMMERDEEP.light, 0.25), 0.9),
          0.35,
          mix(GLIMMERDEEP.base, GLIMMERDEEP.midtone, 0.5),
          1,
          darken(GLIMMERDEEP.base, 0.45),
        ]);
        for (let i = 0; i < set.length; i++) {
          const spec = set[i];
          streak(ctx, spec[0], spec[1] + 8, spec[2], 170, spec[4] ? WARM : GLIMMERDEEP.light, spec[4] ? 0.4 : 0.22);
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 452, width, height - 452);
        ctx.clip();
        dabs(ctx, rng, 260, 0, 456, width, 220, rgba(GLIMMERDEEP.detail, 0.08), { len: 60, width: 1.6, jitter: 0.02 });
        ctx.restore();
        for (let i = 0; i < set.length; i++) {
          const spec = set[i];
          mirror(ctx, rng, spec[0], spec[1], spec[2], spec[3], {
            frame: spec[4] ? mix(frame, HERO.gold, 0.3) : frame,
            alpha: 0.8,
            warm: spec[4] === 1,
            figure: spec[4] ? 0.95 : 0.4,
          });
        }
        glow(ctx, 828, 340, 260, HERO.gold, 0.22);
        mist(ctx, 0, height - 170, width, 170, darken(GLIMMERDEEP.dark, 0.1), 0.6);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // The broken glass in the middle of the floor, and the Kindling rising out of it.
    {
      depth: 0.75,
      paint(ctx, width, height, rng) {
        const frame = mix(GLIMMERDEEP.alternate, GLIMMERDEEP.light, 0.35);
        // the Glasswarden's own mirror: an empty frame, its glass on the floor
        /**
         * Strokes what is left of the empty frame: its two posts and the stubs of its arch.
         * @param {number} lineWidth line width
         * @param {string} color its color
         */
        const post = function (lineWidth, color) {
          ctx.lineWidth = lineWidth;
          ctx.strokeStyle = color;
          ctx.beginPath();
          ctx.moveTo(534, 530);
          ctx.lineTo(534, 420);
          ctx.arc(600, 420, 66, Math.PI, Math.PI * 1.36);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(666, 530);
          ctx.lineTo(666, 446);
          ctx.stroke();
        };
        ctx.lineCap = 'round';
        post(15, darken(frame, 0.45));
        post(9, frame);
        post(2.5, lighten(frame, 0.3));
        ctx.lineCap = 'butt';
        ctx.fillStyle = darken(frame, 0.4);
        ctx.beginPath();
        ctx.moveTo(500, 540);
        ctx.lineTo(524, 524);
        ctx.lineTo(676, 524);
        ctx.lineTo(700, 540);
        ctx.closePath();
        ctx.fill();
        streak(ctx, 600, 524, 150, 150, GLASS, 0.3);
        // shards
        for (let i = 0; i < 46; i++) {
          const angle = rng.next() * TAU,
            distance = 20 + rng.next() * rng.next() * 260,
            x = 600 + Math.cos(angle) * distance * 1.3,
            y = 540 + Math.sin(angle) * distance * 0.22,
            size = 5 + rng.next() * 16,
            rotation = rng.next() * TAU;
          ctx.fillStyle = rgba(
            rng.chance(0.3) ? lighten(GLASS, 0.3) : mix(GLIMMERDEEP.light, GLIMMERDEEP.midtone, rng.next() * 0.7),
            0.85,
          );
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(rotation) * size, y + Math.sin(rotation) * size * 0.3);
          ctx.lineTo(x + Math.cos(rotation + 2.2) * size * 0.6, y + Math.sin(rotation + 2.2) * size * 0.2);
          ctx.lineTo(x + Math.cos(rotation + 4) * size * 0.8, y + Math.sin(rotation + 4) * size * 0.26);
          ctx.closePath();
          ctx.fill();
        }
        rays(ctx, rng, 600, 250, 26, 400, 18, GLASS, 0.07);
        ember(ctx, rng, 600, 262, 46, GLASS, 230);
        glow(ctx, 600, 240, 280, GLASS, 0.12);
        flecks(ctx, rng, 80, 380, 100, 440, 420, lighten(GLASS, 0.4), 0.7, 0.7, 2.2);
        mist(ctx, 0, height - 120, width, 120, darken(GLIMMERDEEP.dark, 0.1), 0.7);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // Nearest: the edge of a glass on either side, dark, and the dark floor.
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        const frame = darken(mix(GLIMMERDEEP.alternate, GLIMMERDEEP.dark, 0.7), 0.5),
          deep = darken(GLIMMERDEEP.dark, 0.1);
        mirror(ctx, rng, -70, 700, 250, 600, { frame, alpha: 0.15, figure: 0.12 });
        mirror(ctx, rng, 1270, 700, 250, 620, { frame, alpha: 0.15, figure: 0.12 });
        wash(ctx, 0, 600, width, 75, [0, rgba(deep, 0), 0.7, rgba(deep, 0.95), 1, deep]);
        finish(ctx, width, height, rng, 0.4);
      },
    },
  ],
});
