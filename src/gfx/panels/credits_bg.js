// Panel `credits_bg`: quiet. The lit Lantern from far off, lantern-moths circling it, Oathstone
// standing guard beside it (STORY 11.6). Names pass over this for a long while, so nothing in it asks to be
// looked at twice: one small light, a great deal of night. Pan: a slow rise, easing back.
import { definePanel } from '../../core/registry.js';
import {
  HEARTHGLADE,
  THORNWOOD,
  GLIMMERDEEP,
  HOLLOW,
  HERO,
  TAU,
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
  greatLantern,
  lanternLight,
  oathstone,
  noise,
  finish,
} from './_kit.js';

const LANTERN_X = 640,
  LANTERN_SIZE = 96;

/**
 * A lantern-moth: two pale wings and a speck of light; `size` is a wing's half-width.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} size a wing's half-width
 * @param {number} alpha strength, 0 to 1
 * @param {number} tilt the wings' tilt, radians
 */
function moth(ctx, x, y, size, alpha, tilt) {
  glow(ctx, x, y, size * 5, HERO.gold, 0.3 * alpha);
  ctx.fillStyle = rgba(lighten(HERO.flame, 0.2), 0.85 * alpha);
  ctx.beginPath();
  ctx.ellipse(x - size * 0.7, y - size * 0.2, size, size * 0.55, tilt - 0.5, 0, TAU);
  ctx.ellipse(x + size * 0.7, y - size * 0.2, size, size * 0.55, tilt + 0.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = rgba(HERO.gold, alpha);
  ctx.beginPath();
  ctx.arc(x, y, size * 0.32, 0, TAU);
  ctx.fill();
}

definePanel('credits_bg', {
  layers: [
    {
      depth: 0,
      paint(ctx, width, height, rng) {
        const top = darken(mix(GLIMMERDEEP.base, HOLLOW.alternate, 0.3), 0.4),
          midtone = mix(GLIMMERDEEP.base, HEARTHGLADE.alternate, 0.35),
          low = mix(HEARTHGLADE.alternate, GLIMMERDEEP.midtone, 0.45);
        wash(ctx, 0, 0, width, height, [0, top, 0.4, mix(top, midtone, 0.6), 0.62, midtone, 0.72, low, 1, low]);
        // the river of stars, slantwise
        ctx.save();
        ctx.translate(600, 200);
        ctx.rotate(-0.42);
        glow(ctx, 0, 0, 10, GLIMMERDEEP.light, 0);
        ctx.scale(1, 0.2);
        glow(ctx, 0, 0, 760, GLIMMERDEEP.light, 0.16);
        ctx.restore();
        stars(ctx, rng, 420, 0, 0, width, 470, lighten(GLIMMERDEEP.detail, 0.5), 0.8);
        glow(ctx, LANTERN_X, 400, 420, mix(HERO.gold, HEARTHGLADE.accent, 0.5), 0.16);
        clouds(ctx, rng, 6, -60, 300, width + 120, 100, mix(top, midtone, 0.5), low, 0.4, 0, 4);
        ridge(ctx, width, height, rng, {
          y: 448,
          amplitude: 34,
          len: 260,
          top: mix(midtone, low, 0.5),
          bot: mix(midtone, low, 0.2),
          fall: 100,
          rim: GLIMMERDEEP.light,
          rimAlpha: 0.14,
          rimWidth: 2,
          rimDir: 0,
        });
        finish(ctx, width, height, rng, 0.4);
      },
    },
    // The hill, the Lantern, the guardian, the moths.
    {
      depth: 0.45,
      paint(ctx, width, height, rng) {
        const night = mix(mix(THORNWOOD.base, HEARTHGLADE.alternate, 0.5), GLIMMERDEEP.base, 0.6);
        const crestY = ridge(ctx, width, height, rng, {
          y: 500,
          amplitude: 8,
          len: 260,
          shape(x) {
            const fraction = (x - LANTERN_X - 44) / 265;
            return (
              -84 * Math.exp(-fraction * fraction * fraction * fraction) -
              20 * Math.exp((-(x - 180) * (x - 180)) / 60000)
            );
          },
          top: mix(night, GLIMMERDEEP.light, 0.1),
          bot: darken(night, 0.45),
          fall: 180,
          brush: 380,
          depth: 170,
          strokeLength: 14,
        });
        glow(ctx, LANTERN_X + 20, crestY(LANTERN_X) + 30, 260, HERO.gold, 0.22);
        for (let i = 0; i < 22; i++) {
          const x = rng.next() * width,
            y = crestY(x) + 14 + rng.next() * 70;
          if (Math.abs(x - LANTERN_X - 30) > 110) tree(ctx, rng, x, y, 22 + rng.next() * 26, darken(night, 0.3));
        }
        const glowX = LANTERN_X + 86;
        oathstone(ctx, rng, glowX, crestY(glowX) + 6, LANTERN_SIZE * 0.98, {
          far: true,
          stone: mix(mix(HEARTHGLADE.light, HEARTHGLADE.alternate, 0.5), GLIMMERDEEP.base, 0.4),
          runeAlpha: 0.5,
          rune: HERO.gold,
          eyeAlpha: 0.9,
          eye: HERO.gold,
          heart: HERO.gold,
          heartAlpha: 1,
          shade: 0.5,
        });
        const flame = greatLantern(ctx, rng, LANTERN_X, crestY(LANTERN_X) + 5, LANTERN_SIZE, {
          lit: 1,
          stone: mix(mix(HEARTHGLADE.light, HEARTHGLADE.alternate, 0.4), GLIMMERDEEP.base, 0.3),
        });
        lanternLight(ctx, rng, flame[0], flame[1], LANTERN_SIZE * 0.8, 0.7);
        // lantern-moths: a slow ring of them round the lamp room, a few strays further out
        for (let i = 0; i < 26; i++) {
          const angle = rng.next() * TAU,
            distance = 26 + rng.next() * rng.next() * 150,
            x = flame[0] + Math.cos(angle) * distance * 1.25,
            y = flame[1] - 4 + Math.sin(angle) * distance * 0.62;
          moth(ctx, x, y, 1.6 + rng.next() * 1.6, 0.5 + rng.next() * 0.5, angle);
        }
        mist(ctx, 0, height - 230, width, 230, darken(night, 0.6), 0.8);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // Nearest: a dark rise, grass, two moths that have wandered this far.
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        const deep = darken(mix(HEARTHGLADE.dark, GLIMMERDEEP.dark, 0.5), 0.05),
          wave = noise(rng, 3);
        const crestY = ridge(ctx, width, height, rng, {
          y: 628,
          amplitude: 6,
          len: 300,
          shape(x) {
            return (
              -34 * Math.exp((-x * x) / 90000) - 26 * Math.exp((-(x - 1200) * (x - 1200)) / 70000) + wave(x / 200) * 4
            );
          },
          top: mix(deep, GLIMMERDEEP.base, 0.4),
          bot: deep,
          fall: 50,
        });
        grass(ctx, rng, crestY, 0, width, 150, 16, deep);
        moth(ctx, 236, 470, 4.5, 0.7, 0.4);
        moth(ctx, 1010, 388, 3.6, 0.6, -0.3);
        finish(ctx, width, height, rng, 0.4);
      },
    },
  ],
});
