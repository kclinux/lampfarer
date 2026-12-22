// Panel `three_wardens`: three Wardens walking away in three directions, each carrying a small ember
// (STORY 3.6, 3.7, 11.6). Orla toward the forest on the left, Neve up the middle road to the frozen lake,
// Ewart toward the mountain on the right. Nobody walks with anybody. Pan: a slow drift right and back, so
// the three roads open up and the space between the walkers grows.
import { definePanel } from '../../core/registry.js';
import { clamp } from '../../core/mathx.js';
import { Palette } from '../palette.js';
import {
  HEARTHGLADE,
  THORNWOOD,
  GLIMMERDEEP,
  CINDERFORGE,
  HOLLOW,
  mix,
  darken,
  lighten,
  rgba,
  wash,
  mist,
  glow,
  ridge,
  crest,
  clouds,
  stars,
  flecks,
  tree,
  grass,
  figure,
  ember,
  smoke,
  noise,
  finish,
  ROOT,
  GLASS,
  CINDER,
} from './_kit.js';

/**
 * A road over the ground, narrowing into the distance.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {(x: number) => number} crestY the ground's crest
 * @param {number[]} points [x, dy, ...] from near to far; dy is added to crestY(x)
 * @param {number} startWidth the near width
 * @param {number} endWidth the far width
 * @param {string} color its color
 */
function road(ctx, crestY, points, startWidth, endWidth, color) {
  // points = [x, dy, ...] from near to far; dy is added to crestY(x)
  const count = points.length >> 1;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const fraction = i / (count - 1),
      x = points[i * 2],
      y = crestY(x) + points[i * 2 + 1],
      halfWidth = (startWidth + (endWidth - startWidth) * fraction) / 2;
    if (i === 0) ctx.moveTo(x - halfWidth, y);
    else ctx.lineTo(x - halfWidth, y);
  }
  for (let i = count - 1; i >= 0; i--) {
    const fraction = i / (count - 1),
      x = points[i * 2],
      y = crestY(x) + points[i * 2 + 1],
      halfWidth = (startWidth + (endWidth - startWidth) * fraction) / 2;
    ctx.lineTo(x + halfWidth, y + 1 + (1 - fraction) * 4);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

definePanel('three_wardens', {
  layers: [
    // A clear cold night. Far off: the forest's dark edge, the pale hills over the lake, the mountain's glow.
    {
      depth: 0,
      paint(ctx, width, height, rng) {
        const top = darken(mix(GLIMMERDEEP.base, HOLLOW.alternate, 0.3), 0.25),
          midtone = mix(GLIMMERDEEP.midtone, HEARTHGLADE.alternate, 0.5),
          low = mix(HEARTHGLADE.alternate, GLIMMERDEEP.light, 0.45);
        wash(ctx, 0, 0, width, height, [0, darken(top, 0.3), 0.3, top, 0.52, midtone, 0.62, low, 1, low]);
        stars(ctx, rng, 240, 0, 0, width, 400, lighten(GLIMMERDEEP.detail, 0.5), 0.85);
        glow(ctx, 600, 400, 520, lighten(GLIMMERDEEP.light, 0.3), 0.22);
        clouds(ctx, rng, 7, -60, 250, width + 120, 120, mix(top, midtone, 0.5), low, 0.5, 0, -4);
        // the mountain, right: a broken cone, a red breath at its mouth
        /**
         * The mountain's rise: a broken cone, notched at its mouth.
         * @param {number} x the x
         * @returns {number} the change in y
         */
        const mountainY = function (x) {
          const fraction = Math.abs(x - 1010) / 330;
          return -210 * Math.max(0, 1 - Math.pow(fraction, 0.85)) + (Math.abs(x - 1010) < 26 ? 12 : 0);
        };
        glow(ctx, 1010, 196, 150, CINDERFORGE.accent, 0.4);
        smoke(ctx, rng, 1010, 208, 120, mix(CINDERFORGE.accent, CINDERFORGE.midtone, 0.5), 0.3);
        ridge(ctx, width, height, rng, {
          y: 404,
          amplitude: 16,
          len: 140,
          shape: mountainY,
          top: mix(midtone, CINDERFORGE.base, 0.45),
          bot: mix(midtone, low, 0.4),
          fall: 230,
          brush: 240,
          depth: 170,
          lit: CINDERFORGE.light,
          rim: CINDERFORGE.accent,
          rimAlpha: 0.22,
          rimWidth: 2,
          rimDir: 0,
        });
        // the lake hills, middle: pale, a cold gleam between them
        ridge(ctx, width, height, rng, {
          y: 392,
          amplitude: 30,
          len: 190,
          shape(x) {
            const fraction = (x - 560) / 240;
            return -40 * Math.exp(-fraction * fraction);
          },
          top: mix(low, GLIMMERDEEP.light, 0.4),
          bot: mix(low, midtone, 0.4),
          fall: 90,
          brush: 160,
          depth: 60,
          lit: GLIMMERDEEP.detail,
          rim: GLIMMERDEEP.detail,
          rimAlpha: 0.4,
          rimWidth: 2,
          rimDir: 0,
        });
        glow(ctx, 585, 400, 90, GLIMMERDEEP.accent, 0.3);
        ctx.fillStyle = rgba(GLIMMERDEEP.detail, 0.7);
        ctx.beginPath();
        ctx.ellipse(585, 412, 74, 4, 0, 0, 6.3);
        ctx.fill();
        // the forest, left: a wall of crowns
        const foothillY = ridge(ctx, width, height, rng, {
          y: 414,
          amplitude: 8,
          len: 90,
          shape(x) {
            const fraction = clamp((x - 260) / 300, 0, 1);
            return -26 + 60 * fraction * fraction * (3 - 2 * fraction);
          },
          top: mix(mix(low, GLIMMERDEEP.light, 0.4), midtone, 0.5),
          bot: mix(low, midtone, 0.5),
          fall: 90,
        });
        for (let i = 0; i < 90; i++) {
          const roll = rng.next(),
            x = roll * roll * 520 - 20;
          tree(
            ctx,
            rng,
            x,
            foothillY(x) + 6 + rng.next() * 12,
            (30 + rng.next() * 44) * (1 - x / 700),
            mix(darken(THORNWOOD.base, 0.35), midtone, 0.3 + (0.3 * x) / 520),
            { tall: rng.chance(0.35) },
          );
        }
        finish(ctx, width, height, rng, 0.4);
      },
    },
    // Open country under snow, and the three roads going their three ways.
    {
      depth: 0.4,
      paint(ctx, width, height, rng) {
        const snow = mix(GLIMMERDEEP.light, lighten(GLIMMERDEEP.detail, 0.3), 0.5),
          shade = mix(GLIMMERDEEP.midtone, HEARTHGLADE.alternate, 0.55),
          pathColor = rgba(mix(HEARTHGLADE.base, shade, 0.5), 0.75);
        const crestY = ridge(ctx, width, height, rng, {
          y: 432,
          amplitude: 14,
          len: 300,
          top: mix(snow, shade, 0.5),
          bot: mix(shade, GLIMMERDEEP.base, 0.4),
          fall: 200,
          brush: 520,
          depth: 220,
          strokeLength: 18,
          lit: snow,
          rim: lighten(snow, 0.4),
          rimAlpha: 0.35,
          rimWidth: 2,
          rimDir: 0,
        });
        ctx.save();
        crest(ctx, crestY, width, height);
        ctx.clip();
        road(ctx, crestY, [420, 210, 330, 130, 250, 78, 190, 44, 130, 20, 60, 4], 30, 3, pathColor);
        road(ctx, crestY, [600, 210, 606, 130, 590, 76, 602, 40, 588, 16, 584, 2], 26, 2, pathColor);
        road(ctx, crestY, [800, 210, 880, 130, 960, 76, 1010, 42, 1040, 18, 1040, 2], 30, 3, pathColor);
        ctx.restore();
        for (let i = 0; i < 44; i++) {
          const x = rng.next() * width,
            y = crestY(x) + 10 + rng.next() * 150;
          if (Math.abs(x - 600) > 50) {
            tree(ctx, rng, x, y, 14 + (y - 430) * 0.2, x < 420 ? mix(THORNWOOD.base, shade, 0.45) : shade, {
              bare: x > 420 && rng.chance(0.7),
            });
          }
        }
        mist(ctx, 0, 420, width, 70, lighten(GLIMMERDEEP.light, 0.3), 0.25, true);
        mist(ctx, 0, height - 170, width, 170, darken(shade, 0.5), 0.6);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // The parting of the ways, and the three of them, already apart.
    {
      depth: 0.75,
      paint(ctx, width, height, rng) {
        const snow = mix(GLIMMERDEEP.light, lighten(GLIMMERDEEP.detail, 0.3), 0.35),
          shade = mix(GLIMMERDEEP.midtone, HEARTHGLADE.alternate, 0.5),
          pathColor = rgba(mix(HEARTHGLADE.base, GLIMMERDEEP.base, 0.45), 0.8);
        const crestY = ridge(ctx, width, height, rng, {
          y: 520,
          amplitude: 10,
          len: 260,
          shape(x) {
            const fraction = (x - 600) / 700;
            return 26 * fraction * fraction;
          },
          top: mix(snow, shade, 0.55),
          bot: darken(shade, 0.4),
          fall: 150,
          brush: 560,
          depth: 150,
          strokeLength: 18,
          lit: snow,
        });
        ctx.save();
        crest(ctx, crestY, width, height);
        ctx.clip();
        road(ctx, crestY, [600, 160, 520, 96, 430, 52, 350, 22, 300, 0], 120, 34, pathColor);
        road(ctx, crestY, [600, 160, 604, 96, 600, 52, 604, 22, 600, 0], 110, 28, pathColor);
        road(ctx, crestY, [600, 160, 690, 96, 780, 52, 850, 22, 890, 0], 120, 34, pathColor);
        // each ember throws a little color on the snow ahead of its bearer
        glow(ctx, 318, crestY(318) + 18, 150, ROOT, 0.26);
        glow(ctx, 602, crestY(602) + 4, 120, GLASS, 0.24);
        glow(ctx, 872, crestY(872) + 22, 160, CINDER, 0.26);
        ctx.restore();
        const cloaks = Palette.look.cloak;
        // Neve, furthest along, small on the middle road
        ember(ctx, rng, 622, crestY(602) - 20, 10, GLASS, 0);
        figure(ctx, 602, crestY(602) + 8, 58, {
          cloak: mix(cloaks[2], shade, 0.35),
          dir: 0,
          side: 1,
          hair: Palette.look.hair[5],
          lit: GLASS,
        });
        // Orla, left, toward the trees
        ember(ctx, rng, 286, crestY(318) - 30, 14, ROOT, 0);
        figure(ctx, 318, crestY(318) + 30, 92, {
          cloak: mix(cloaks[1], shade, 0.3),
          dir: 0,
          side: -1,
          hood: true,
          lit: ROOT,
        });
        // Ewart, right, broad in the shoulder, toward the mountain
        ember(ctx, rng, 910, crestY(872) - 34, 15, CINDER, 0);
        figure(ctx, 872, crestY(872) + 36, 108, {
          cloak: mix(cloaks[5], shade, 0.3),
          dir: 0,
          side: 1,
          hair: Palette.look.hair[1],
          lit: CINDER,
        });
        // their tracks, three lines leaving one trampled place
        ctx.fillStyle = rgba(mix(shade, GLIMMERDEEP.base, 0.5), 0.5);
        for (let i = 0; i < 26; i++) {
          const fraction = i / 26,
            lane = i % 3,
            x = lane === 0 ? 600 - fraction * 270 : lane === 1 ? 600 + (i % 2 ? 4 : -4) : 600 + fraction * 260,
            y = crestY(x) + 150 - fraction * (lane === 1 ? 138 : 114);
          ctx.beginPath();
          ctx.ellipse(x + (i % 2 ? 5 : -5), y, 5 - fraction * 3, 2.4 - fraction * 1.2, 0, 0, 6.3);
          ctx.fill();
        }
        mist(ctx, 0, height - 110, width, 110, darken(shade, 0.6), 0.65);
        flecks(ctx, rng, 120, 0, 0, width, height, lighten(GLIMMERDEEP.detail, 0.5), 0.5, 0.6, 1.8);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // Nearest: the snowy verge, a bare thorn, nothing else.
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        const shade = mix(GLIMMERDEEP.midtone, HEARTHGLADE.alternate, 0.5),
          deep = mix(GLIMMERDEEP.base, HOLLOW.dark, 0.4);
        tree(ctx, rng, 70, 660, 330, shade, { bare: true, trunk: darken(deep, 0.2) });
        const wave = noise(rng, 3);
        const crestY = ridge(ctx, width, height, rng, {
          y: 628,
          amplitude: 10,
          len: 260,
          shape(x) {
            return (
              -30 * Math.exp((-x * x) / 70000) - 18 * Math.exp((-(x - 1200) * (x - 1200)) / 50000) + wave(x / 90) * 3
            );
          },
          top: mix(shade, deep, 0.45),
          bot: darken(deep, 0.2),
          fall: 60,
          brush: 200,
          depth: 50,
          strokeLength: 18,
          lit: mix(GLIMMERDEEP.light, shade, 0.5),
          rim: GLIMMERDEEP.light,
          rimAlpha: 0.3,
          rimWidth: 2,
          rimDir: 0,
        });
        grass(ctx, rng, crestY, 0, width, 120, 16, darken(deep, 0.1));
        finish(ctx, width, height, rng, 0.4);
      },
    },
  ],
});
