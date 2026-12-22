// Panel `lampwrights`: the First Lighting. Lampwrights in a line up the hill at dusk, each carrying a
// coal in tongs; doors stand open behind them; on the summit the Great Lantern waits and Oathstone is half
// out of its block (STORY 3.1, 3.3, 11.6). Pan: left to right, from the open doors to the guardian.
import { definePanel } from '../../core/registry.js';
import { clamp } from '../../core/mathx.js';
import { Palette } from '../palette.js';
import {
  HEARTHGLADE,
  THORNWOOD,
  GLIMMERDEEP,
  HOLLOW,
  HERO,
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
  tree,
  grass,
  house,
  figure,
  smoke,
  greatLantern,
  oathstone,
  stonework,
  stonePoly,
  finish,
} from './_kit.js';

/**
 * The hillside's rise from the left, eased: negative is up.
 * @param {number} x the x
 * @returns {number} px
 */
function slope(x) {
  const fraction = clamp((x - 150) / 800, 0, 1),
    eased = fraction * fraction * (3 - 2 * fraction);
  return -250 * eased;
}
const LANTERN_X = 905,
  GATE_X = 1075,
  LANTERN_HEIGHT = 196;

definePanel('lampwrights', {
  layers: [
    // Dusk: the sun just down on the left, the first stars.
    {
      depth: 0,
      paint(ctx, width, height, rng) {
        const top = mix(GLIMMERDEEP.base, HOLLOW.alternate, 0.35),
          midtone = mix(HEARTHGLADE.alternate, HOLLOW.alternate, 0.5),
          rose = mix(HEARTHGLADE.accent, HEARTHGLADE.detail, 0.45),
          peach = lighten(HEARTHGLADE.accent, 0.2);
        wash(ctx, 0, 0, width, height, [
          0,
          darken(top, 0.2),
          0.25,
          top,
          0.5,
          midtone,
          0.66,
          rose,
          0.74,
          peach,
          1,
          peach,
        ]);
        stars(ctx, rng, 150, 0, 0, width, 330, lighten(HEARTHGLADE.accent, 0.8), 0.8);
        glow(ctx, 120, 505, 560, peach, 0.5);
        clouds(ctx, rng, 9, -60, 250, width + 120, 190, mix(midtone, top, 0.5), rose, 0.55, -10, 6);
        const far = mix(midtone, rose, 0.3);
        ridge(ctx, width, height, rng, {
          y: 470,
          amplitude: 40,
          len: 240,
          top: mix(far, top, 0.3),
          bot: mix(far, peach, 0.45),
          fall: 110,
          rim: peach,
          rimAlpha: 0.3,
          rimWidth: 2,
        });
        finish(ctx, width, height, rng, 0.4);
      },
    },
    // The valley behind: far houses, every door open, small lights already on the roads.
    {
      depth: 0.35,
      paint(ctx, width, height, rng) {
        const cool = mix(THORNWOOD.base, HEARTHGLADE.alternate, 0.6),
          dusk = mix(cool, HOLLOW.alternate, 0.35);
        const crestY = ridge(ctx, width, height, rng, {
          y: 500,
          amplitude: 18,
          len: 300,
          top: mix(dusk, HEARTHGLADE.accent, 0.22),
          bot: darken(dusk, 0.3),
          fall: 170,
          brush: 420,
          depth: 170,
          strokeLength: 15,
          rim: lighten(HEARTHGLADE.accent, 0.3),
          rimAlpha: 0.3,
          rimWidth: 2,
        });
        for (let i = 0; i < 40; i++) {
          const x = rng.next() * width,
            y = crestY(x) + 12 + rng.next() * 110;
          tree(ctx, rng, x, y, 12 + rng.next() * 16, mix(THORNWOOD.base, dusk, 0.6));
        }
        for (let i = 0; i < 13; i++) {
          const x = 20 + rng.next() * 760,
            y = crestY(x) + 20 + rng.next() * 90,
            size = 16 + rng.next() * 10;
          house(ctx, rng, x, y, size, {
            far: true,
            lamp: HERO.gold,
            door: 'open',
            dim: 0.6,
            wall: mix(HEARTHGLADE.light, dusk, 0.5),
            roof: mix(HEARTHGLADE.alternate, dusk, 0.5),
            flip: rng.chance(0.5),
          });
        }
        ctx.fillStyle = HERO.gold;
        for (let i = 0; i < 46; i++) {
          const roll = rng.next(),
            x = 40 + roll * 700 + rng.next() * 40,
            y = crestY(x) + 30 + rng.next() * 90;
          glow(ctx, x, y, 7, HERO.gold, 0.5);
          ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
        }
        mist(ctx, 0, 480, width, 70, lighten(HEARTHGLADE.accent, 0.3), 0.2, true);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // The hill: the path, the line of Lampwrights, the Lantern waiting, the guardian half out of the stone.
    {
      depth: 0.7,
      paint(ctx, width, height, rng) {
        const dusk = mix(THORNWOOD.base, HOLLOW.alternate, 0.3),
          warm = lighten(HEARTHGLADE.accent, 0.2);
        const crestY = ridge(ctx, width, height, rng, {
          y: 560,
          amplitude: 9,
          len: 140,
          shape: slope,
          top: mix(dusk, THORNWOOD.midtone, 0.4),
          bot: darken(dusk, 0.45),
          fall: 240,
          brush: 900,
          depth: 240,
          strokeLength: 12,
          lit: mix(THORNWOOD.light, warm, 0.4),
          rim: warm,
          rimAlpha: 0.4,
        });
        // the path up
        /**
         * The path's x as it climbs.
         * @param {number} fraction 0 to 1, along it
         * @returns {number} the x
         */
        const pathX = function (fraction) {
          return 60 + fraction * 800 + Math.sin(fraction * 9) * 14;
        };
        /**
         * The path's y as it climbs, a little below the crest.
         * @param {number} fraction 0 to 1, along it
         * @returns {number} the y
         */
        const pathY = function (fraction) {
          const x = pathX(fraction);
          return crestY(x) + 22 + (1 - fraction) * (1 - fraction) * 60;
        };
        ctx.save();
        crest(ctx, crestY, width, height);
        ctx.clip();
        ctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const fraction = i / 40;
          if (i === 0) ctx.moveTo(pathX(fraction), pathY(fraction));
          else ctx.lineTo(pathX(fraction), pathY(fraction));
        }
        for (let i = 40; i >= 0; i--) {
          const fraction = i / 40;
          ctx.lineTo(pathX(fraction) + 4, pathY(fraction) + 5 + (1 - fraction) * 16);
        }
        ctx.closePath();
        ctx.fillStyle = rgba(mix(HEARTHGLADE.light, HEARTHGLADE.midtone, 0.4), 0.55);
        ctx.fill();
        ctx.restore();
        // a second path comes up from the houses on the right
        /**
         * The second path's x as it climbs.
         * @param {number} fraction 0 to 1, along it
         * @returns {number} the x
         */
        const laneX = function (fraction) {
          return 1130 - fraction * 470 + Math.sin(fraction * 7) * 12;
        };
        /**
         * The second path's y as it climbs to meet the first.
         * @param {number} fraction 0 to 1, along it
         * @returns {number} the y
         */
        const laneY = function (fraction) {
          return 620 - fraction * (620 - pathY(0.76)) + Math.sin(fraction * 3.1) * 14;
        };
        ctx.save();
        crest(ctx, crestY, width, height);
        ctx.clip();
        ctx.beginPath();
        for (let i = 0; i <= 30; i++) {
          const fraction = i / 30;
          if (i === 0) ctx.moveTo(laneX(fraction), laneY(fraction));
          else ctx.lineTo(laneX(fraction), laneY(fraction));
        }
        for (let i = 30; i >= 0; i--) {
          const fraction = i / 30;
          ctx.lineTo(laneX(fraction) + 3, laneY(fraction) + 5 + (1 - fraction) * 12);
        }
        ctx.closePath();
        ctx.fillStyle = rgba(mix(HEARTHGLADE.light, HEARTHGLADE.midtone, 0.4), 0.4);
        ctx.fill();
        ctx.restore();
        // houses on the slope, doors open, the hearths inside giving up a coal each
        const lots = [
          [330, 125, 86],
          [470, 110, 76],
          [620, 92, 70],
          [800, 215, 84],
          [930, 190, 96],
          [1090, 150, 90],
          [640, 190, 92],
          [1010, 80, 70],
        ];
        for (let i = 0; i < lots.length; i++) {
          const x = lots[i][0],
            y = crestY(x) + lots[i][1],
            size = lots[i][2];
          tree(ctx, rng, x - size * 0.7, y + 2, size * 1.1, mix(THORNWOOD.base, dusk, 0.4));
          house(ctx, rng, x, y, size, {
            lamp: HERO.gold,
            door: 'open',
            dim: 0.7,
            flip: i % 2 === 1,
            wall: darken(mix(HEARTHGLADE.light, dusk, 0.45), 0.12),
            roof: mix(HEARTHGLADE.alternate, dusk, 0.4),
          });
          smoke(ctx, rng, x + size * 0.12, y - size * 0.8, 60, lighten(HEARTHGLADE.accent, 0.5), 0.2);
        }
        for (let i = 0; i < 14; i++) {
          const x = 240 + rng.next() * 940,
            y = crestY(x) + 50 + rng.next() * 200;
          tree(ctx, rng, x, y, 30 + rng.next() * 30, mix(THORNWOOD.base, dusk, 0.5), { tall: rng.chance(0.3) });
        }
        // summit: the Great Lantern, dark glass, the first coals laid in it
        const flame = greatLantern(ctx, rng, LANTERN_X, crestY(LANTERN_X) + 6, LANTERN_HEIGHT, { lit: 0.18 });
        glow(ctx, flame[0], flame[1] - 12, 70, HERO.gold, 0.4);
        // Oathstone half-carved: the block, then the guardian coming out of it from the shoulders down
        const gateY = crestY(GATE_X) + 10,
          gateSize = LANTERN_HEIGHT * 1.02,
          stone = mix(HEARTHGLADE.alternate, HEARTHGLADE.light, 0.45);
        ctx.save();
        ctx.beginPath();
        ctx.rect(GATE_X - gateSize, gateY - gateSize * 1.1, gateSize * 2, gateSize * 0.66);
        ctx.clip();
        oathstone(ctx, rng, GATE_X, gateY, gateSize, { stone, runeAlpha: 0.75, rune: HERO.gold, eyeAlpha: 0 });
        ctx.restore();
        stonework(
          ctx,
          rng,
          [
            [
              stonePoly(
                rng,
                GATE_X,
                gateY,
                gateSize,
                1,
                [
                  -0.43, 0, -0.45, 0.3, -0.4, 0.47, -0.3, 0.44, -0.24, 0.5, -0.1, 0.46, 0.05, 0.5, 0.2, 0.45, 0.32,
                  0.49, 0.44, 0.4, 0.46, 0.2, 0.42, 0,
                ],
                0.012,
              ),
              darken(stone, 0.12),
            ],
            [
              stonePoly(rng, GATE_X, gateY, gateSize, 1, [-0.52, 0, -0.5, 0.1, -0.36, 0.13, -0.3, 0], 0.01),
              darken(stone, 0.2),
            ],
            [
              stonePoly(rng, GATE_X, gateY, gateSize, 1, [0.3, 0, 0.34, 0.12, 0.5, 0.08, 0.54, 0], 0.01),
              darken(stone, 0.26),
            ],
          ],
          { base: stone, shade: 0.45 },
        );
        // scaffold, ladder, two carvers at work with a lamp
        const wood = darken(HEARTHGLADE.midtone, 0.35);
        ctx.strokeStyle = wood;
        ctx.lineCap = 'round';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(GATE_X - gateSize * 0.5, gateY);
        ctx.lineTo(GATE_X - gateSize * 0.47, gateY - gateSize * 0.92);
        ctx.moveTo(GATE_X + gateSize * 0.52, gateY);
        ctx.lineTo(GATE_X + gateSize * 0.49, gateY - gateSize * 0.8);
        ctx.moveTo(GATE_X - gateSize * 0.56, gateY - gateSize * 0.52);
        ctx.lineTo(GATE_X - gateSize * 0.3, gateY - gateSize * 0.52);
        ctx.moveTo(GATE_X + gateSize * 0.3, gateY - gateSize * 0.56);
        ctx.lineTo(GATE_X + gateSize * 0.58, gateY - gateSize * 0.56);
        ctx.moveTo(GATE_X - gateSize * 0.56, gateY - gateSize * 0.78);
        ctx.lineTo(GATE_X - gateSize * 0.36, gateY - gateSize * 0.78);
        ctx.stroke();
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(GATE_X + gateSize * 0.36, gateY);
        ctx.lineTo(GATE_X + gateSize * 0.42, gateY - gateSize * 0.56);
        ctx.moveTo(GATE_X + gateSize * 0.43, gateY);
        ctx.lineTo(GATE_X + gateSize * 0.49, gateY - gateSize * 0.56);
        for (let i = 1; i < 8; i++) {
          const fraction = i / 8;
          ctx.moveTo(GATE_X + gateSize * (0.36 + 0.06 * fraction), gateY - gateSize * 0.56 * fraction);
          ctx.lineTo(GATE_X + gateSize * (0.43 + 0.06 * fraction), gateY - gateSize * 0.56 * fraction);
        }
        ctx.stroke();
        ctx.lineCap = 'butt';
        figure(ctx, GATE_X - gateSize * 0.43, gateY - gateSize * 0.52, 22, {
          cloak: mix(Palette.look.cloak[5], dusk, 0.3),
          dir: 1,
          carry: 'lantern',
          soft: true,
        });
        figure(ctx, GATE_X + gateSize * 0.45, gateY - gateSize * 0.56, 22, {
          cloak: mix(Palette.look.cloak[2], dusk, 0.3),
          dir: -1,
          soft: true,
        });
        // the lines of Lampwrights, nearest last
        for (let i = 5; i >= 1; i--) {
          const fraction = 0.1 + i * 0.16 + (rng.next() - 0.5) * 0.03,
            size = 62 - 22 * fraction;
          figure(ctx, laneX(fraction), laneY(fraction) + 3, size, {
            cloak: mix(Palette.look.cloak[(i * 5 + 2) % 8], dusk, 0.35),
            dir: -1,
            hood: i % 2 === 0,
            carry: 'tongs',
            skin: Palette.look.skin[(i * 3 + 1) % 6],
            hair: Palette.look.hair[(i * 3) % 8],
          });
        }
        for (let i = 11; i >= 0; i--) {
          const fraction = 0.05 + i * 0.079 + (rng.next() - 0.5) * 0.02,
            size = 66 - 32 * fraction;
          figure(ctx, pathX(fraction) + 2, pathY(fraction) + 3, size, {
            cloak: mix(Palette.look.cloak[(i * 3 + 1) % 8], dusk, 0.35),
            dir: 1,
            hood: i % 3 === 0,
            carry: 'tongs',
            skin: Palette.look.skin[(i * 2) % 6],
            hair: Palette.look.hair[(i * 5) % 8],
          });
        }
        mist(ctx, 0, height - 120, width, 120, darken(dusk, 0.6), 0.6);
        finish(ctx, width, height, rng, 0.6);
      },
    },
    // Nearest: one doorway on the left, wide open, and the dark verge the captions sit on.
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        const deep = mix(THORNWOOD.dark, HOLLOW.dark, 0.5),
          dusk = mix(THORNWOOD.base, HOLLOW.alternate, 0.3);
        house(ctx, rng, 96, 624, 270, {
          lamp: HERO.gold,
          door: 'open',
          dim: 0.5,
          wall: darken(mix(HEARTHGLADE.light, dusk, 0.5), 0.25),
          roof: darken(mix(HEARTHGLADE.alternate, dusk, 0.5), 0.3),
        });
        const crestY = ridge(ctx, width, height, rng, {
          y: 622,
          amplitude: 10,
          len: 220,
          shape(x) {
            return -26 * Math.exp((-x * x) / 60000) + 22 * Math.exp((-(x - 640) * (x - 640)) / 90000);
          },
          top: mix(deep, dusk, 0.3),
          bot: darken(deep, 0.3),
          fall: 70,
          brush: 220,
          depth: 60,
          rim: lighten(HEARTHGLADE.accent, 0.2),
          rimAlpha: 0.16,
          rimWidth: 2,
        });
        glow(ctx, 150, 640, 190, HERO.gold, 0.22);
        grass(ctx, rng, crestY, 0, width, 380, 14, mix(deep, dusk, 0.25));
        finish(ctx, width, height, rng, 0.6);
      },
    },
  ],
});
