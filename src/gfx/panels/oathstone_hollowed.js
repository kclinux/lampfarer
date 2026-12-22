// Panel `oathstone_hollowed`: Oathstone beside the Lantern in winter, a dark line running through its
// chest, its rune-light going out (STORY 3.3, 3.6, 11.6). The Lantern is still lit: the only warm thing in the
// picture. Pan: a slow push in on the crack in the guardian's heart.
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
  wash,
  mist,
  glow,
  ridge,
  clouds,
  flecks,
  tree,
  greatLantern,
  lanternLight,
  oathstone,
  crack,
  tendril,
  finish,
} from './_kit.js';

const STONE_HEIGHT = 420,
  GROUND_Y = 552,
  LANTERN_X = 318,
  GATE_X = 700;

definePanel('oathstone_hollowed', {
  layers: [
    // A low winter sky, snow coming down over the far hills.
    {
      depth: 0,
      paint(ctx, width, height, rng) {
        const slate = mix(HEARTHGLADE.alternate, GLIMMERDEEP.base, 0.45),
          pale = mix(GLIMMERDEEP.light, HOLLOW.light, 0.5),
          snow = lighten(GLIMMERDEEP.detail, 0.5);
        wash(ctx, 0, 0, width, height, [
          0,
          darken(slate, 0.35),
          0.3,
          slate,
          0.62,
          mix(slate, pale, 0.6),
          0.78,
          lighten(pale, 0.3),
          1,
          lighten(pale, 0.3),
        ]);
        clouds(ctx, rng, 14, -60, 20, width + 120, 300, darken(slate, 0.2), mix(slate, pale, 0.6), 0.55, -8, -4);
        glow(ctx, 330, 250, 520, pale, 0.22);
        ridge(ctx, width, height, rng, {
          y: 470,
          amplitude: 40,
          len: 260,
          top: mix(pale, slate, 0.4),
          bot: lighten(pale, 0.4),
          fall: 100,
          brush: 120,
          depth: 50,
          lit: snow,
        });
        ridge(ctx, width, height, rng, {
          y: 505,
          amplitude: 24,
          len: 200,
          top: mix(pale, slate, 0.25),
          bot: snow,
          fall: 120,
          brush: 160,
          depth: 60,
          lit: snow,
        });
        for (let i = 0; i < 18; i++) {
          const x = rng.next() * width;
          tree(ctx, rng, x, 520 + rng.next() * 30, 22 + rng.next() * 20, slate, {
            bare: true,
            trunk: mix(slate, HOLLOW.dark, 0.4),
          });
        }
        flecks(ctx, rng, 500, 0, 0, width, height, snow, 0.5, 0.6, 1.8);
        finish(ctx, width, height, rng, 0.4);
      },
    },
    // The hilltop in snow: the Lantern, still burning, and its guardian with the dark line through its heart.
    {
      depth: 0.5,
      paint(ctx, width, height, rng) {
        const snow = lighten(GLIMMERDEEP.detail, 0.55),
          shade = mix(GLIMMERDEEP.light, HEARTHGLADE.alternate, 0.5);
        ridge(ctx, width, height, rng, {
          y: GROUND_Y - 6,
          amplitude: 8,
          len: 260,
          shape(x) {
            return 30 * Math.pow((x - 520) / 600, 2);
          },
          top: snow,
          bot: mix(shade, snow, 0.3),
          fall: 130,
          brush: 380,
          depth: 120,
          strokeLength: 18,
          lit: lighten(snow, 0.5),
          shade,
        });
        // long blue shadows on the snow, away from the Lantern
        ctx.fillStyle = rgba(mix(shade, GLIMMERDEEP.midtone, 0.4), 0.35);
        ctx.beginPath();
        ctx.moveTo(GATE_X - 100, GROUND_Y + 2);
        ctx.lineTo(GATE_X + 110, GROUND_Y + 2);
        ctx.lineTo(GATE_X + 520, GROUND_Y + 70);
        ctx.lineTo(GATE_X + 120, GROUND_Y + 76);
        ctx.closePath();
        ctx.fill();
        const stone = mix(mix(HEARTHGLADE.alternate, HEARTHGLADE.light, 0.45), HOLLOW.base, 0.4);
        const placed = oathstone(ctx, rng, GATE_X, GROUND_Y + 4, STONE_HEIGHT, {
          stone,
          rune: HEARTHGLADE.accent,
          runeAlpha: 0,
          eye: HERO.gold,
          eyeAlpha: 0.3,
          top: snow,
          topAlpha: 0.9,
          shade: 0.55,
          bow: 1,
        });
        // the Gloam in the flaw: a hairline, wider at the heart, its stain spreading into the stone
        glow(ctx, placed.cx - 6, placed.cy, 120, GLOAM, 0.5, false);
        crack(
          ctx,
          rng,
          GATE_X - STONE_HEIGHT * 0.15,
          GROUND_Y - STONE_HEIGHT * 0.82,
          GATE_X + STONE_HEIGHT * 0.12,
          GROUND_Y - STONE_HEIGHT * 0.5,
          7,
          GLOAM,
          1,
        );
        crack(ctx, rng, placed.cx - 30, placed.cy - 34, placed.cx + 34, placed.cy + 40, 4, darken(GLOAM, 0.4), 1);
        crack(ctx, rng, placed.cx - 8, placed.cy - 4, placed.cx - 70, placed.cy + 60, 3, GLOAM, 0.9);
        crack(ctx, rng, placed.cx + 6, placed.cy + 6, placed.cx + 76, placed.cy - 34, 3, GLOAM, 0.9);
        for (let i = 0; i < 5; i++) {
          tendril(
            ctx,
            rng,
            placed.cx - 20 + i * 12,
            placed.cy + (i - 2) * 9,
            26 + rng.next() * 30,
            rng.angle(),
            3.5,
            GLOAM,
            0.75,
          );
        }
        glow(ctx, placed.cx, placed.cy, 60, GLOAM_LIP, 0.22);
        const flame = greatLantern(ctx, rng, LANTERN_X, GROUND_Y - 2, STONE_HEIGHT, {
          lit: 0.85,
          top: snow,
          topAlpha: 0.85,
        });
        lanternLight(ctx, rng, flame[0], flame[1], STONE_HEIGHT * 0.62, 0.8);
        // warm light from the lamp room on the snow and on the guardian's near side
        glow(ctx, LANTERN_X + 40, GROUND_Y + 20, 260, HERO.gold, 0.16);
        glow(ctx, GATE_X - STONE_HEIGHT * 0.3, GROUND_Y - STONE_HEIGHT * 0.66, 150, HERO.gold, 0.12);
        mist(ctx, 0, height - 90, width, 90, shade, 0.35);
        flecks(ctx, rng, 260, 0, 0, width, height, snow, 0.7, 0.8, 2.4);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // Nearest: a drift, bare twigs, big flakes. Plain, for the captions.
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        const snow = lighten(GLIMMERDEEP.detail, 0.45),
          shade = mix(GLIMMERDEEP.light, HEARTHGLADE.alternate, 0.6);
        tree(ctx, rng, 1120, 700, 420, shade, {
          bare: true,
          trunk: darken(mix(HEARTHGLADE.alternate, HOLLOW.dark, 0.5), 0.3),
        });
        ridge(ctx, width, height, rng, {
          y: 626,
          amplitude: 14,
          len: 300,
          shape(x) {
            return -40 * Math.exp((-(x - 1100) * (x - 1100)) / 80000) - 26 * Math.exp((-x * x) / 60000);
          },
          top: mix(snow, shade, 0.35),
          bot: mix(shade, GLIMMERDEEP.midtone, 0.45),
          fall: 70,
          brush: 200,
          depth: 60,
          strokeLength: 20,
          lit: snow,
          rim: lighten(snow, 0.5),
          rimAlpha: 0.5,
          rimWidth: 2,
        });
        flecks(ctx, rng, 60, 0, 0, width, height, snow, 0.75, 1.6, 4.2);
        finish(ctx, width, height, rng, 0.4);
      },
    },
  ],
});
