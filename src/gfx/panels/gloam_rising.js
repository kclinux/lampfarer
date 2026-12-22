// Panel `gloam_rising`: the valley floor at dusk, a slow dark tide in the low fields, a lit farmhouse
// and an empty one (STORY 3.4, 11.6). The Gloam fills what is left alone: the house with a lamp stands clear
// on its rise; the house nobody tends keeps its shape and nothing else. Pan: a tilt down into the low fields.
import { definePanel } from '../../core/registry.js';
import {
  HEARTHGLADE,
  THORNWOOD,
  GLIMMERDEEP,
  HOLLOW,
  HERO,
  GLOAM,
  GLOAM_LIP,
  mix,
  darken,
  lighten,
  rgba,
  wash,
  mist,
  glow,
  ridge,
  clouds,
  stars,
  tree,
  grass,
  house,
  smoke,
  gloam,
  tendril,
  noise,
  finish,
} from './_kit.js';

definePanel('gloam_rising', {
  layers: [
    {
      depth: 0,
      paint(ctx, width, height, rng) {
        const top = mix(GLIMMERDEEP.base, HOLLOW.alternate, 0.3),
          midtone = mix(HEARTHGLADE.alternate, HOLLOW.alternate, 0.45),
          amber = mix(HEARTHGLADE.accent, HEARTHGLADE.detail, 0.35);
        wash(ctx, 0, 0, width, height, [
          0,
          darken(top, 0.3),
          0.2,
          top,
          0.36,
          midtone,
          0.45,
          mix(midtone, amber, 0.6),
          0.5,
          lighten(amber, 0.25),
          1,
          lighten(amber, 0.25),
        ]);
        stars(ctx, rng, 110, 0, 0, width, 220, lighten(HEARTHGLADE.accent, 0.8), 0.7);
        glow(ctx, 880, 345, 520, lighten(amber, 0.3), 0.4);
        clouds(ctx, rng, 9, -60, 130, width + 120, 160, mix(top, midtone, 0.5), amber, 0.6, 8, 6);
        const far = mix(midtone, amber, 0.25);
        ridge(ctx, width, height, rng, {
          y: 320,
          amplitude: 44,
          len: 260,
          top: mix(far, top, 0.35),
          bot: mix(far, amber, 0.4),
          fall: 100,
          rim: lighten(amber, 0.3),
          rimAlpha: 0.3,
          rimWidth: 2,
          rimDir: -1,
        });
        ridge(ctx, width, height, rng, {
          y: 352,
          amplitude: 26,
          len: 180,
          top: mix(far, top, 0.55),
          bot: mix(far, midtone, 0.5),
          fall: 120,
          brush: 140,
          depth: 60,
        });
        finish(ctx, width, height, rng, 0.4);
      },
    },
    // The rise with the lit farmhouse: smoke, a lamp in every window, hedges, a field still being worked.
    {
      depth: 0.35,
      paint(ctx, width, height, rng) {
        const dusk = mix(mix(THORNWOOD.base, HEARTHGLADE.alternate, 0.5), HOLLOW.alternate, 0.25),
          warm = lighten(HEARTHGLADE.accent, 0.2);
        /**
         * The ridge's rise under the farmhouse, and a dip to the west, added to its crest.
         * @param {number} x the x
         * @returns {number} the change in y
         */
        const rise = function (x) {
          const fraction = (x - 760) / 330;
          return -74 * Math.exp(-fraction * fraction) + 30 * Math.exp((-(x - 250) * (x - 250)) / 120000);
        };
        const crestY = ridge(ctx, width, height, rng, {
          y: 404,
          amplitude: 12,
          len: 260,
          shape: rise,
          top: mix(dusk, warm, 0.2),
          bot: darken(dusk, 0.4),
          fall: 220,
          brush: 700,
          depth: 240,
          strokeLength: 15,
          lit: mix(THORNWOOD.midtone, warm, 0.3),
          rim: warm,
          rimAlpha: 0.35,
          rimWidth: 2,
          rimDir: -1,
        });
        for (let i = 0; i < 9; i++) {
          ctx.strokeStyle = rgba(darken(dusk, 0.5), 0.16);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          const x0 = 560 + i * 44;
          ctx.moveTo(x0, crestY(x0) + 34);
          ctx.quadraticCurveTo(x0 + 30, crestY(x0) + 70, x0 + 90, crestY(x0 + 90) + 120);
          ctx.stroke();
        }
        for (let i = 0; i < 30; i++) {
          const x = rng.next() * width,
            y = crestY(x) + 16 + rng.next() * 120;
          if (Math.abs(x - 760) > 90) tree(ctx, rng, x, y, 16 + rng.next() * 22, mix(THORNWOOD.base, dusk, 0.5));
        }
        const hillY = crestY(770) + 14;
        tree(ctx, rng, 690, hillY + 4, 92, mix(THORNWOOD.base, THORNWOOD.midtone, 0.4), {
          lit: mix(THORNWOOD.midtone, HERO.gold, 0.3),
        });
        smoke(ctx, rng, 792, hillY - 62, 110, lighten(HEARTHGLADE.accent, 0.6), 0.32);
        house(ctx, rng, 770, hillY, 92, {
          lamp: HERO.gold,
          door: 'open',
          wall: mix(HEARTHGLADE.light, dusk, 0.2),
          roof: mix(HEARTHGLADE.alternate, dusk, 0.2),
        });
        glow(ctx, 770, hillY - 14, 190, HERO.gold, 0.26);
        mist(ctx, 0, height - 220, width, 220, darken(dusk, 0.5), 0.7);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // The low fields and the tide. The empty house stands in it to the sills: same shape, no lamp, no smoke.
    {
      depth: 0.7,
      paint(ctx, width, height, rng) {
        const dusk = mix(mix(THORNWOOD.base, HEARTHGLADE.alternate, 0.5), HOLLOW.alternate, 0.45);
        /**
         * The dip in the middle ridge, added to its crest.
         * @param {number} x the x
         * @returns {number} the change in y
         */
        const dip = function (x) {
          const fraction = (x - 470) / 420;
          return 30 * Math.exp(-fraction * fraction);
        };
        const crestY = ridge(ctx, width, height, rng, {
          y: 468,
          amplitude: 12,
          len: 240,
          shape: dip,
          top: mix(dusk, HOLLOW.base, 0.3),
          bot: darken(dusk, 0.5),
          fall: 160,
          brush: 600,
          depth: 160,
          strokeLength: 16,
        });
        for (let i = 0; i < 26; i++) {
          const x = rng.next() * width,
            y = crestY(x) + 8 + rng.next() * 50;
          if (Math.abs(x - 430) > 130) {
            tree(ctx, rng, x, y, 20 + rng.next() * 26, mix(THORNWOOD.base, dusk, 0.7), { bare: rng.chance(0.3) });
          }
        }
        // fence running down into the dark
        ctx.strokeStyle = darken(HEARTHGLADE.midtone, 0.5);
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < 12; i++) {
          const x = 720 + i * 38,
            y = crestY(x) + 30 + i * 9;
          ctx.moveTo(x, y);
          ctx.lineTo(x + 1, y - 22);
          if (i < 11) {
            ctx.moveTo(x, y - 16);
            ctx.lineTo(x + 38, y - 7);
          }
        }
        ctx.stroke();
        ctx.lineCap = 'butt';
        const endX = 430,
          endY = 536,
          gray = mix(HOLLOW.light, HOLLOW.base, 0.62);
        tree(ctx, rng, endX - 150, endY + 10, 190, HOLLOW.base, { bare: true, trunk: darken(HOLLOW.base, 0.45) });
        house(ctx, rng, endX, endY, 170, {
          lamp: null,
          door: 'shut',
          wall: gray,
          roof: mix(HOLLOW.base, HOLLOW.alternate, 0.5),
        });
        // the door stands open on nothing
        ctx.fillStyle = darken(GLOAM, 0.4);
        ctx.fillRect(endX + 18, endY - 36, 15, 36);
        // the tide: its surface climbs the house wall and the fence
        const wave = noise(rng, 3);
        /**
         * The surface of the rising Gloam.
         * @param {number} x the x
         * @returns {number} the y
         */
        const tide = function (x) {
          return (
            516 +
            wave(x / 260) * 12 -
            16 * Math.exp((-(x - 470) * (x - 470)) / 70000) +
            Math.max(0, (x - 800) / 400) * 60 +
            Math.max(0, (200 - x) / 200) * 30
          );
        };
        glow(ctx, 470, 560, 380, GLOAM_LIP, 0.12);
        gloam(ctx, width, height, rng, tide, 0.6);
        for (let i = 0; i < 6; i++) {
          tendril(
            ctx,
            rng,
            endX - 84 + i * 34,
            tide(endX) + 8,
            30 + rng.next() * 50,
            -Math.PI / 2 + (rng.next() - 0.5) * 0.4,
            6,
            mix(GLOAM, GLOAM_LIP, 0.12),
            0.85,
          );
        }
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // Nearest: the tide itself, flat and quiet, with the last grass standing in it.
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        const wave = noise(rng, 3);
        /**
         * The near ground's crest.
         * @param {number} x the x
         * @returns {number} the y
         */
        const crestY = function (x) {
          return 604 + wave(x / 300) * 12;
        };
        grass(ctx, rng, crestY, 0, width, 150, 26, darken(mix(THORNWOOD.base, HOLLOW.alternate, 0.5), 0.55));
        gloam(ctx, width, height, rng, crestY, 0.4);
        mist(ctx, 0, 560, width, 60, GLOAM, 0.25, false);
        finish(ctx, width, height, rng, 0.4);
      },
    },
  ],
});
