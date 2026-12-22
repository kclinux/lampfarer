// Panel `flame_swallowed`: the guardian bent over the Lantern, the flame vanishing between its closing
// hands, the ground cracking open beneath (STORY 3.6, 4, 11.6). Maren tells it as a theft and every stroke
// here can be read that way. It is also exactly what happened: the dark reaches up out of the ground for the
// flame, and the stone hands close round it "as a hand closes round a match in the wind". Nothing in the
// picture says which. Pan: starts close on the hands, pulls back and down to the breaking ground.
import { definePanel } from '../../core/registry.js';
import {
  HEARTHGLADE,
  GLIMMERDEEP,
  HOLLOW,
  HERO,
  GLOAM,
  GLOAM_LIP,
  mix,
  darken,
  lighten,
  rgba,
  linearGradient,
  wash,
  mist,
  glow,
  rays,
  ridge,
  clouds,
  flecks,
  dabs,
  greatLantern,
  eyeNiche,
  stonework,
  stonePoly,
  crack,
  tendril,
  gloam,
  noise,
  finish,
} from './_kit.js';

const LANTERN_X = 600,
  LANTERN_Y = 570,
  LANTERN_HEIGHT = 360; // the Lantern
const FLAME_Y = LANTERN_Y - LANTERN_HEIGHT * 0.74; // the flame, behind the hands

definePanel('flame_swallowed', {
  layers: [
    // The night of the Fall: a hard winter sky, the dark coming up over the hills, snow driven on the wind.
    {
      depth: 0,
      paint(ctx, width, height, rng) {
        const top = darken(mix(GLIMMERDEEP.base, HOLLOW.alternate, 0.4), 0.3),
          midtone = mix(GLIMMERDEEP.midtone, HOLLOW.alternate, 0.6),
          low = mix(HOLLOW.alternate, HOLLOW.accent, 0.25);
        wash(ctx, 0, 0, width, height, [
          0,
          darken(top, 0.3),
          0.3,
          top,
          0.62,
          midtone,
          0.8,
          mix(midtone, low, 0.5),
          1,
          darken(midtone, 0.3),
        ]);
        clouds(ctx, rng, 16, -60, 10, width + 120, 360, darken(top, 0.35), mix(midtone, low, 0.5), 0.6, -6, 5);
        glow(ctx, LANTERN_X, FLAME_Y, 520, HERO.ember, 0.16);
        ridge(ctx, width, height, rng, {
          y: 500,
          amplitude: 36,
          len: 240,
          top: mix(midtone, GLIMMERDEEP.light, 0.25),
          bot: darken(midtone, 0.3),
          fall: 90,
          brush: 120,
          depth: 50,
        });
        const wave = noise(rng, 3);
        gloam(
          ctx,
          width,
          height,
          rng,
          function (x) {
            return 540 + wave(x / 280) * 22;
          },
          0.7,
        );
        dabs(ctx, rng, 420, 0, 0, width, height, rgba(lighten(GLIMMERDEEP.detail, 0.4), 0.3), {
          len: 9,
          width: 0.6,
          angle: 0.5,
          jitter: 0.08,
        });
        finish(ctx, width, height, rng, 0.4);
      },
    },
    // The guardian and the Lantern.
    {
      depth: 0.5,
      paint(ctx, width, height, rng) {
        const snow = mix(lighten(GLIMMERDEEP.detail, 0.4), GLIMMERDEEP.light, 0.35),
          shade = mix(GLIMMERDEEP.midtone, HOLLOW.alternate, 0.5);
        const stone = mix(mix(HEARTHGLADE.alternate, HEARTHGLADE.light, 0.4), HOLLOW.base, 0.5),
          darker = darken(stone, 0.12),
          darkest = darken(stone, 0.26);
        /**
         * A polygon about the Lantern's foot, in px (see stonePoly).
         * @param {number} mirror 1, or -1 to mirror x
         * @param {number[]} offsets [x, y, ...] from the Lantern's foot, y up
         * @returns {number[]} [x, y, ...] in px
         */
        const poly = function (mirror, offsets) {
          return stonePoly(rng, LANTERN_X, LANTERN_Y, 1, mirror, offsets, 2.4);
        };
        // snow ground, already breaking: slabs tilt toward the tower
        ridge(ctx, width, height, rng, {
          y: LANTERN_Y - 2,
          amplitude: 7,
          len: 200,
          top: mix(snow, shade, 0.45),
          bot: darken(shade, 0.25),
          fall: 110,
          brush: 320,
          depth: 100,
          strokeLength: 18,
          lit: snow,
        });
        // back of the guardian: the rock it grows from, wide behind the mound, and the bowed torso
        /** @type {import('./_kit.js').StonePart[]} */
        const back = [];
        back.push([poly(1, [-206, -4, -192, 58, -172, 112, -160, 152, 164, 152, 180, 104, 196, 50, 212, -4]), darkest]);
        back.push([poly(1, [-246, -6, -232, 30, -196, 40, -176, -6]), darken(stone, 0.32), 1]);
        back.push([poly(1, [182, -6, 200, 34, 238, 26, 252, -6]), darken(stone, 0.32), 1]);
        back.push([poly(1, [-178, 170, 178, 170, 196, 128, 90, 96, -90, 96, -196, 128]), darkest]);
        back.push([poly(1, [-236, 352, -120, 392, 120, 392, 236, 352, 172, 160, -172, 160]), darker]);
        stonework(ctx, rng, back, { base: stone, lineWidth: 2, shade: 0.6 });
        // the flaw: a dark line down through the chest, and the stain around it
        glow(ctx, LANTERN_X - 96, LANTERN_Y - 250, 110, GLOAM, 0.55, false);
        crack(ctx, rng, LANTERN_X - 150, LANTERN_Y - 350, LANTERN_X - 70, LANTERN_Y - 170, 6, GLOAM, 1);
        crack(ctx, rng, LANTERN_X - 104, LANTERN_Y - 262, LANTERN_X - 168, LANTERN_Y - 196, 3, GLOAM, 0.9);
        // the Lantern, its lamp room still full of light
        stonework(
          ctx,
          rng,
          [[poly(1, [-176, 0, -150, 44, -112, 70, -96, 100, 96, 100, 118, 66, 150, 40, 176, 0]), darkest, 1]],
          {
            base: stone,
            lineWidth: 2,
            shade: 0.4,
            top: snow,
            topAlpha: 0.7,
          },
        );
        greatLantern(ctx, rng, LANTERN_X, LANTERN_Y - 98, 300, { lit: 1, top: snow, topAlpha: 0.7 });
        glow(ctx, LANTERN_X, FLAME_Y, 300, HERO.gold, 0.5);
        glow(ctx, LANTERN_X, FLAME_Y, 120, HERO.flame, 0.75);
        rays(ctx, rng, LANTERN_X, FLAME_Y, 30, 560, 22, HERO.gold, 0.11);
        // front of the guardian: shoulders, arms coming round, the head bowed over the cap
        /** @type {import('./_kit.js').StonePart[]} */
        const front = [];
        for (let k = -1; k <= 1; k += 2) {
          front.push([poly(k, [238, 330, 300, 316, 286, 196, 214, 200]), k < 0 ? darker : darkest]);
          front.push([poly(k, [296, 232, 206, 176, 130, 236, 150, 296, 214, 268, 268, 278]), k < 0 ? stone : darker]);
        }
        // shoulders like boulders, the left one bigger and higher: no two stones of it are alike
        front.push([
          poly(-1, [116, 320, 130, 372, 186, 406, 262, 400, 324, 358, 342, 300, 306, 258, 216, 284, 138, 296]),
          lighten(stone, 0.04),
          1,
        ]);
        front.push([
          poly(1, [126, 314, 146, 362, 204, 386, 266, 374, 312, 336, 320, 290, 290, 256, 214, 280, 142, 294]),
          darker,
          1,
        ]);
        front.push([poly(1, [-74, 372, -58, 412, 58, 412, 74, 372]), darkest]);
        front.push([poly(1, [-54, 362, -68, 412, -50, 450, -10, 468, 34, 460, 62, 426, 60, 382, 46, 362]), stone, 1]);
        // hands: palms either side of the lamp room, fingers closing across it, thumbs over the cap
        for (let k = -1; k <= 1; k += 2) {
          front.push([poly(k, [150, 318, 86, 326, 66, 290, 72, 206, 142, 200, 156, 250]), k < 0 ? stone : darker]);
          front.push([
            poly(k, [120, 330, 104, 352, 30, 336, 26, 316, 92, 318]),
            k < 0 ? lighten(stone, 0.05) : stone,
            1,
          ]);
          for (let i = 0; i < 4; i++) {
            const y0 = 306 - i * 26,
              tip = 10 + (i === 0 || i === 3 ? 9 : 0) + (k > 0 ? 5 : 0);
            front.push([
              poly(k, [
                84,
                y0 + 4,
                46,
                y0 + 7,
                tip + 4,
                y0 + 3,
                tip,
                y0 - 8,
                tip + 5,
                y0 - 19,
                46,
                y0 - 17,
                84,
                y0 - 20,
              ]),
              i % 2 ? (k < 0 ? stone : darker) : k < 0 ? lighten(stone, 0.05) : stone,
            ]);
          }
        }
        stonework(ctx, rng, front, { base: stone, lineWidth: 2, shade: 0.5, top: snow, topAlpha: 0.55 });
        // the lantern-eye in its niche, its light sunk low: it is looking down at the flame
        eyeNiche(ctx, LANTERN_X - 2, LANTERN_Y - 410, 15, stone, HERO.gold, 0.85, true);
        // the last of the light, between the fingers
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = linearGradient(ctx, 0, FLAME_Y - 60, 0, FLAME_Y + 60, [
          0,
          rgba(HERO.gold, 0),
          0.5,
          rgba(HERO.flame, 0.95),
          1,
          rgba(HERO.gold, 0),
        ]);
        ctx.fillRect(LANTERN_X - 6, FLAME_Y - 60, 12, 120);
        ctx.fillStyle = rgba(HERO.gold, 0.7);
        for (let i = 0; i < 3; i++) {
          ctx.fillRect(LANTERN_X - 78, LANTERN_Y - 281 + i * 26 - 1.5, 156, 3);
        }
        ctx.globalCompositeOperation = 'source-over';
        glow(ctx, LANTERN_X, FLAME_Y, 90, HERO.flame, 0.7);
        rays(ctx, rng, LANTERN_X, FLAME_Y, 8, 300, 12, HERO.flame, 0.22, -Math.PI * 0.62, -Math.PI * 0.38);
        rays(ctx, rng, LANTERN_X, FLAME_Y, 8, 300, 12, HERO.flame, 0.22, Math.PI * 0.38, Math.PI * 0.62);
        // warm light under the bowed head and along the arms; cold everywhere else
        glow(ctx, LANTERN_X, LANTERN_Y - 380, 120, HERO.gold, 0.2);
        glow(ctx, LANTERN_X - 180, FLAME_Y + 10, 130, HERO.ember, 0.14);
        glow(ctx, LANTERN_X + 180, FLAME_Y + 10, 130, HERO.ember, 0.14);
        // the ground opening: fissures out from the tower's foot, the dark welling in them and reaching up
        for (let i = 0; i < 5; i++) {
          const angle = Math.PI * (0.04 + (0.92 * (i + rng.next() * 0.5)) / 5),
            reach = 200 + rng.next() * 240;
          const endX = LANTERN_X + Math.cos(angle) * reach * 1.7,
            endY = LANTERN_Y + 10 + Math.sin(angle) * reach * 0.26;
          crack(
            ctx,
            rng,
            LANTERN_X + Math.cos(angle) * 70,
            LANTERN_Y + 10,
            endX,
            endY,
            3 + rng.next() * 3,
            darken(GLOAM, 0.2),
            0.75,
          );
          crack(ctx, rng, LANTERN_X + Math.cos(angle) * 70, LANTERN_Y + 13, endX, endY + 3, 1.5, GLOAM_LIP, 0.35);
        }
        mist(ctx, 0, LANTERN_Y - 70, width, 150, darken(GLOAM, 0.2), 0.6);
        for (let i = 0; i < 8; i++) {
          const x = LANTERN_X - 300 + i * 86 + (rng.next() - 0.5) * 40,
            up = Math.abs(x - LANTERN_X) < 180;
          tendril(
            ctx,
            rng,
            x,
            LANTERN_Y + 16 + rng.next() * 24,
            (up ? 130 : 60) + rng.next() * 80,
            -Math.PI / 2 + (LANTERN_X - x) / 700,
            7,
            mix(GLOAM, GLOAM_LIP, 0.1),
            0.55,
          );
        }
        flecks(ctx, rng, 220, 0, 0, width, height, lighten(GLIMMERDEEP.detail, 0.5), 0.6, 0.8, 2.2);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // Nearest: the lip of the breaking ground, the dark in it, snow on the wind.
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        const shade = mix(GLIMMERDEEP.midtone, HOLLOW.alternate, 0.5),
          snow = mix(lighten(GLIMMERDEEP.detail, 0.4), GLIMMERDEEP.light, 0.45);
        const wave = noise(rng, 3);
        /**
         * The surface of the Gloam in the pit.
         * @param {number} x the x
         * @returns {number} the y
         */
        const pit = function (x) {
          return 636 + wave(x / 240) * 14;
        };
        gloam(ctx, width, height, rng, pit, 0.7);
        // tilted slabs of the old hilltop, either side
        /**
         * A tilted slab of the old hilltop, weathered and snow-covered.
         * @param {number[]} points [x, y, ...] in px, y up from 0
         * @param {string} tone its tone
         */
        const slab = function (points, tone) {
          stonework(ctx, rng, [[stonePoly(rng, 0, 0, 1, 1, points, 3), tone, 1]], {
            base: tone,
            lineWidth: 2,
            shade: 0.5,
            top: snow,
            topAlpha: 0.7,
          });
        };
        slab([-20, -690, -20, -596, 150, -570, 262, -604, 300, -690], darken(shade, 0.35));
        slab([1220, -690, 1220, -584, 1060, -556, 940, -612, 900, -690], darken(shade, 0.45));
        slab([420, -690, 452, -640, 560, -622, 690, -648, 720, -690], darken(shade, 0.5));
        for (let i = 0; i < 7; i++) {
          tendril(
            ctx,
            rng,
            90 + i * 170 + rng.next() * 40,
            650,
            50 + rng.next() * 60,
            -Math.PI / 2 + (rng.next() - 0.5) * 0.6,
            6,
            mix(GLOAM, GLOAM_LIP, 0.1),
            0.8,
          );
        }
        dabs(ctx, rng, 90, 0, 0, width, height, rgba(lighten(GLIMMERDEEP.detail, 0.5), 0.5), {
          len: 16,
          width: 1,
          angle: 0.5,
          jitter: 0.06,
        });
        mist(ctx, 0, 600, width, 75, darken(GLOAM, 0.3), 0.35);
        finish(ctx, width, height, rng, 0.4);
      },
    },
  ],
});
