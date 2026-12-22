// Panel `everwick_dawn`: the Great Lantern on its hill at dawn, the Everwick bright inside, the valley
// below lit warm (STORY 11.6). The game opens on this painting and closes on it, so it has to be true both
// times: Oathstone stands beside the Lantern, quiet, in the "age" the intro tells of and in the "now" of the
// ending. Pan: a slow tilt up from the valley to the flame, with a small push in (and the reverse at the end).
import { definePanel } from '../../core/registry.js';
import {
  HEARTHGLADE,
  THORNWOOD,
  GLIMMERDEEP,
  HERO,
  mix,
  darken,
  lighten,
  rgba,
  linearGradient,
  wash,
  mist,
  glow,
  dabs,
  ridge,
  crest,
  clouds,
  stars,
  tree,
  bigTree,
  grass,
  house,
  smoke,
  greatLantern,
  lanternLight,
  oathstone,
  noise,
  finish,
} from './_kit.js';

const LANTERN_X = 680,
  LANTERN_HEIGHT = 204; // the Lantern: x of its foot and its height
/**
 * A bell curve: 1 at middle, falling off over width either side.
 * @param {number} x the x
 * @param {number} middle the middle
 * @param {number} width the width
 * @returns {number} 0 to 1
 */
function gauss(x, middle, width) {
  const fraction = (x - middle) / width;
  return Math.exp(-fraction * fraction);
}
/**
 * The height of the Lantern's hill above its foot, with the lower rises either side: negative is up.
 * @param {number} x the x
 * @returns {number} px
 */
function hill(x) {
  const fraction = (x - LANTERN_X - 78) / 330;
  return (
    -205 * Math.exp(-fraction * fraction * fraction * fraction) - 60 * gauss(x, 380, 200) - 30 * gauss(x, 1080, 120)
  );
}

definePanel('everwick_dawn', {
  layers: [
    // Sky, the sun coming up behind the far hills on the left, long streaks of cloud lit from below.
    {
      depth: 0,
      paint(ctx, width, height, rng) {
        const top = mix(HEARTHGLADE.alternate, GLIMMERDEEP.midtone, 0.5),
          rose = mix(HEARTHGLADE.alternate, HEARTHGLADE.accent, 0.55),
          peach = lighten(HEARTHGLADE.accent, 0.25),
          cream = lighten(HEARTHGLADE.accent, 0.72);
        wash(ctx, 0, 0, width, height, [
          0,
          darken(top, 0.3),
          0.18,
          top,
          0.36,
          rose,
          0.455,
          peach,
          0.5,
          cream,
          1,
          cream,
        ]);
        stars(ctx, rng, 70, 0, 0, width, 170, cream, 0.5);
        glow(ctx, 230, 338, 640, cream, 0.7);
        glow(ctx, 230, 338, 230, lighten(HERO.flame, 0.3), 0.7);
        clouds(
          ctx,
          rng,
          9,
          -60,
          110,
          width + 120,
          150,
          mix(top, rose, 0.45),
          lighten(HEARTHGLADE.accent, 0.5),
          0.55,
          -10,
          5,
        );
        clouds(ctx, rng, 6, -60, 250, width + 120, 60, mix(rose, peach, 0.4), cream, 0.6, -8, 4);
        const far = mix(rose, HEARTHGLADE.alternate, 0.45);
        ridge(ctx, width, height, rng, {
          y: 322,
          amplitude: 50,
          len: 250,
          top: mix(far, peach, 0.25),
          bot: mix(far, cream, 0.6),
          fall: 110,
          rim: cream,
          rimAlpha: 0.35,
          rimWidth: 2,
        });
        ridge(ctx, width, height, rng, {
          y: 350,
          amplitude: 30,
          len: 170,
          top: mix(far, HEARTHGLADE.alternate, 0.35),
          bot: mix(far, cream, 0.5),
          fall: 120,
          brush: 160,
          depth: 60,
          mist: cream,
          mistAlpha: 0.3,
        });
        finish(ctx, width, height, rng, 0.4);
      },
    },
    // The valley of Hearthmere: fields, the river catching the sky, farm lamps, the Everwick's light pooling.
    {
      depth: 0.35,
      paint(ctx, width, height, rng) {
        const cool = mix(THORNWOOD.base, HEARTHGLADE.alternate, 0.55),
          haze = lighten(HEARTHGLADE.accent, 0.5);
        ridge(ctx, width, height, rng, {
          y: 380,
          amplitude: 24,
          len: 300,
          top: mix(cool, haze, 0.42),
          bot: mix(cool, haze, 0.2),
          fall: 70,
          brush: 120,
          depth: 50,
          rim: haze,
          rimAlpha: 0.4,
          rimWidth: 2,
        });
        const crestY = ridge(ctx, width, height, rng, {
          y: 404,
          amplitude: 14,
          len: 420,
          top: mix(cool, haze, 0.24),
          bot: mix(THORNWOOD.base, HEARTHGLADE.alternate, 0.25),
          fall: 230,
          brush: 620,
          depth: 260,
          strokeLength: 16,
          lit: mix(THORNWOOD.light, haze, 0.5),
        });
        ctx.save();
        crest(ctx, crestY, width, height);
        ctx.clip();
        // field strips, drawn in perspective toward a point under the sun
        const tints = [
          THORNWOOD.midtone,
          THORNWOOD.detail,
          mix(THORNWOOD.base, HEARTHGLADE.base, 0.5),
          THORNWOOD.light,
          cool,
        ];
        for (let i = 0; i < 34; i++) {
          const y0 = 416 + rng.next() * 150,
            x0 = rng.next() * width - 60,
            streakWidth = 70 + (y0 - 400) * 1.2 + rng.next() * 90,
            streakHeight = 5 + (y0 - 405) * 0.1;
          const skew = (x0 - 300) * 0.16;
          ctx.fillStyle = rgba(tints[rng.integer(tints.length)], 0.14 + rng.next() * 0.16);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x0 + streakWidth, y0 + rng.next() * 3);
          ctx.lineTo(x0 + streakWidth + (skew * streakHeight) / 14, y0 + streakHeight);
          ctx.lineTo(x0 + (skew * streakHeight) / 14, y0 + streakHeight + rng.next() * 3);
          ctx.closePath();
          ctx.fill();
        }
        // the river: a ribbon of sky on the valley floor, winding down from under the sun
        const wave = noise(rng, 3);
        /**
         * The river's x as it winds down the valley.
         * @param {number} fraction 0 to 1, along it
         * @returns {number} the x
         */
        const riverX = function (fraction) {
          return (
            300 + Math.sin(fraction * 7.5) * (10 + 150 * fraction) - fraction * 120 + wave(fraction * 3) * 30 * fraction
          );
        };
        ctx.beginPath();
        for (let i = 0; i <= 50; i++) {
          const fraction = i / 50,
            y = 410 + Math.pow(fraction, 1.6) * 290;
          if (i === 0) ctx.moveTo(riverX(fraction), y);
          else ctx.lineTo(riverX(fraction), y);
        }
        for (let i = 50; i >= 0; i--) {
          const fraction = i / 50,
            y = 410 + Math.pow(fraction, 1.6) * 290;
          ctx.lineTo(riverX(fraction) + 2.5 + fraction * fraction * 110, y + 1 + fraction * 5);
        }
        ctx.closePath();
        ctx.fillStyle = linearGradient(ctx, 0, 410, 0, 640, [
          0,
          lighten(HEARTHGLADE.accent, 0.8),
          0.4,
          mix(lighten(HEARTHGLADE.accent, 0.7), GLIMMERDEEP.light, 0.25),
          1,
          mix(HEARTHGLADE.accent, GLIMMERDEEP.light, 0.5),
        ]);
        ctx.fill();
        ctx.save();
        ctx.clip();
        dabs(ctx, rng, 90, 0, 440, 400, 240, rgba(lighten(HERO.flame, 0.5), 0.5), { len: 9, width: 0.9, jitter: 0.04 });
        dabs(ctx, rng, 70, 0, 440, 400, 240, rgba(cool, 0.3), { len: 12, width: 1, jitter: 0.04 });
        ctx.restore();
        // hedgerow trees and far farmhouses, each with its lamp
        for (let i = 0; i < 60; i++) {
          const x = rng.next() * width,
            y = 414 + Math.pow(rng.next(), 1.4) * 150,
            size = 9 + (y - 405) * 0.15;
          tree(ctx, rng, x, y, size, mix(THORNWOOD.base, cool, 0.45));
        }
        for (let i = 0; i < 14; i++) {
          const x = 30 + rng.next() * (width - 60),
            y = 420 + rng.next() * 110,
            size = 12 + (y - 410) * 0.12;
          house(ctx, rng, x, y, size, {
            far: true,
            lamp: HERO.gold,
            wall: mix(HEARTHGLADE.light, cool, 0.35),
            roof: mix(HEARTHGLADE.alternate, cool, 0.3),
            flip: rng.chance(0.5),
          });
        }
        glow(ctx, LANTERN_X - 60, 520, 560, HERO.gold, 0.16);
        mist(ctx, 0, 392, width, 80, haze, 0.34, true);
        ctx.restore();
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // The hill, Hearthglade on its shoulder, the Great Lantern and its guardian.
    {
      depth: 0.7,
      paint(ctx, width, height, rng) {
        const sun = lighten(HEARTHGLADE.accent, 0.45),
          green = mix(THORNWOOD.midtone, HEARTHGLADE.midtone, 0.4);
        const crestY = ridge(ctx, width, height, rng, {
          y: 572,
          amplitude: 15,
          len: 110,
          shape: hill,
          top: mix(green, sun, 0.12),
          bot: darken(mix(THORNWOOD.base, HEARTHGLADE.base, 0.4), 0.34),
          fall: 250,
          brush: 1000,
          depth: 250,
          strokeLength: 12,
          lit: mix(THORNWOOD.detail, sun, 0.4),
          rim: sun,
          rimAlpha: 0.6,
        });
        ctx.save();
        crest(ctx, crestY, width, height);
        ctx.clip();
        glow(ctx, LANTERN_X, crestY(LANTERN_X) - 20, 260, HERO.gold, 0.3);
        glow(ctx, 120, 480, 420, sun, 0.16);
        ctx.fillStyle = linearGradient(ctx, LANTERN_X + 60, 0, width, 0, [
          0,
          rgba(darken(THORNWOOD.dark, 0.3), 0),
          1,
          rgba(darken(THORNWOOD.dark, 0.3), 0.5),
        ]);
        ctx.fillRect(LANTERN_X + 60, 0, width, height);
        // the lantern path, winding down the shoulder to the square
        const wave = noise(rng, 2);
        /**
         * The lantern path's x as it winds down the shoulder.
         * @param {number} fraction 0 to 1, along it
         * @returns {number} the x
         */
        const pathX = function (fraction) {
          return (
            LANTERN_X - 4 - fraction * 300 + Math.sin(fraction * 7) * (10 + fraction * 46) + wave(fraction * 2) * 10
          );
        };
        ctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const fraction = i / 40,
            x = pathX(fraction);
          if (i === 0) ctx.moveTo(x, crestY(x) + 4 + fraction * fraction * 150);
          else ctx.lineTo(x, crestY(x) + 4 + fraction * fraction * 150);
        }
        for (let i = 40; i >= 0; i--) {
          const fraction = i / 40,
            x = pathX(fraction);
          ctx.lineTo(x + 5 + fraction * 16, crestY(x) + 6 + fraction * fraction * 150 + fraction * 5);
        }
        ctx.closePath();
        ctx.fillStyle = rgba(mix(HEARTHGLADE.light, HEARTHGLADE.midtone, 0.35), 0.6);
        ctx.fill();
        ctx.restore();
        // Hearthglade: slate roofs stepping down the shoulder, chimney smoke catching the first sun
        const lots = [];
        for (let i = 0; i < 32; i++) {
          const left = i % 3 !== 0,
            x = left ? 250 + rng.next() * 340 : 830 + rng.next() * 280,
            y = crestY(x) + 16 + rng.next() * (left ? 88 : 100);
          lots.push([y, x, 21 + (y - 400) * 0.09 + rng.next() * 7]);
        }
        lots.sort(function (left, right) {
          return left[0] - right[0];
        });
        for (let i = 0; i < lots.length; i++) {
          const y = lots[i][0],
            x = lots[i][1],
            size = lots[i][2];
          if (rng.chance(0.55)) {
            tree(
              ctx,
              rng,
              x - size * (0.5 + rng.next() * 0.5),
              y + 3,
              size * (0.9 + rng.next() * 0.5),
              mix(THORNWOOD.base, THORNWOOD.midtone, 0.4 + rng.next() * 0.4),
            );
          }
          if (rng.chance(0.45)) {
            smoke(
              ctx,
              rng,
              x + size * 0.1,
              y - size * 0.75,
              34 + rng.next() * 40,
              lighten(HEARTHGLADE.accent, 0.6),
              0.3,
            );
          }
          house(ctx, rng, x, y, size, {
            lamp: HERO.gold,
            flip: rng.chance(0.4),
            dim: 0.25,
            far: size < 24,
            door: 'shut',
          });
        }
        for (let i = 0; i < 16; i++) {
          const x = 60 + rng.next() * 1080,
            y = crestY(x) + 40 + rng.next() * 130;
          if (Math.abs(x - LANTERN_X) > 120) {
            tree(ctx, rng, x, y, 20 + rng.next() * 26, mix(THORNWOOD.base, THORNWOOD.midtone, rng.next() * 0.7), {
              tall: rng.chance(0.25),
            });
          }
        }
        // the guardian, then the Lantern and its light
        oathstone(ctx, rng, LANTERN_X + 158, crestY(LANTERN_X + 158) + 10, LANTERN_HEIGHT * 0.96, {
          rune: HERO.gold,
          runeAlpha: 0.55,
          eyeAlpha: 0.8,
          eye: HERO.gold,
          top: THORNWOOD.midtone,
          topAlpha: 0.5,
          grass: mix(THORNWOOD.midtone, THORNWOOD.light, 0.3),
          shade: 0.5,
        });
        const flame = greatLantern(ctx, rng, LANTERN_X, crestY(LANTERN_X) + 7, LANTERN_HEIGHT, { lit: 1 });
        lanternLight(ctx, rng, flame[0], flame[1], LANTERN_HEIGHT, 1);
        mist(ctx, 0, height - 130, width, 130, darken(THORNWOOD.dark, 0.2), 0.55);
        finish(ctx, width, height, rng, 0.6);
      },
    },
    // Near slope and a framing tree, kept dark and plain: the captions sit over this.
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        const deep = mix(THORNWOOD.dark, HEARTHGLADE.dark, 0.5),
          sun = lighten(HEARTHGLADE.accent, 0.4);
        /**
         * The near slope's rise at the left and right edges, added to its crest.
         * @param {number} x the x
         * @returns {number} the change in y
         */
        const shape = function (x) {
          const fraction = x / width;
          return -120 * Math.pow(1 - fraction, 3) - 50 * Math.pow(fraction, 4);
        };
        bigTree(ctx, rng, 20, 650, 560, darken(THORNWOOD.dark, 0.25), mix(THORNWOOD.base, sun, 0.3), 0.5);
        const crestY = ridge(ctx, width, height, rng, {
          y: 616,
          amplitude: 12,
          len: 200,
          shape,
          top: mix(deep, THORNWOOD.base, 0.35),
          bot: darken(deep, 0.3),
          fall: 90,
          brush: 260,
          depth: 70,
          lit: mix(THORNWOOD.midtone, sun, 0.3),
          rim: sun,
          rimAlpha: 0.2,
          rimWidth: 2,
        });
        grass(ctx, rng, crestY, 0, width, 420, 15, mix(deep, THORNWOOD.base, 0.3));
        grass(ctx, rng, crestY, 0, width, 90, 12, rgba(mix(THORNWOOD.midtone, sun, 0.4), 0.55));
        finish(ctx, width, height, rng, 0.6);
      },
    },
  ],
});
