// Panel `kindling_root`: the Briarmother's walled garden, in bloom at last. The briars are flowering,
// the Kindling of Root rises green-gold, and for a moment there is a woman's shape in its light: Orla, who
// kept this garden (STORY 3.6, 6, 11.6). Pan: up from the beds to the ember, or a slow drift across it.
import { definePanel } from '../../core/registry.js';
import {
  THORNWOOD,
  HEARTHGLADE,
  HERO,
  ROOT,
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
  ridge,
  crest,
  dabs,
  tree,
  grass,
  ember,
  spirit,
  blocks,
  flecks,
  noise,
  finish,
} from './_kit.js';

/** @typedef {import('./_kit.js').RandomGenerator} RandomGenerator */

const PETAL = mix(HEARTHGLADE.accent, HERO.flame, 0.45),
  ROSE = mix(HEARTHGLADE.detail, HEARTHGLADE.accent, 0.55);

/**
 * A flowering briar: a long arching cane from (x, y), leaves along it, blossoms where it bends.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x start x
 * @param {number} y start y
 * @param {number} len length
 * @param {number} baseAngle direction, radians
 * @param {number} width the cane's width at the start
 * @param {string} cane the cane's color
 * @param {string} leaf the leaves' color
 * @param {number} bloom the blossoms' size, as a multiple of the cane's width
 */
function briar(ctx, rng, x, y, len, baseAngle, width, cane, leaf, bloom) {
  const steps = 26,
    bend = (rng.next() - 0.3) * 1.6 * rng.sign(),
    phase = rng.next() * 6,
    rootX = [],
    rootY = [];
  let tipX = x,
    tipY = y;
  for (let i = 0; i <= steps; i++) {
    const fraction = i / steps,
      angle = baseAngle + bend * fraction * fraction + Math.sin(phase + fraction * 5) * 0.25;
    rootX.push(tipX);
    rootY.push(tipY);
    tipX += (Math.cos(angle) * len) / steps;
    tipY += (Math.sin(angle) * len) / steps + ((fraction * len) / steps) * 0.5;
  }
  ctx.lineCap = 'round';
  ctx.strokeStyle = cane;
  for (let i = 0; i < steps; i++) {
    ctx.lineWidth = Math.max(1, width * (1 - (i / steps) * 0.8));
    ctx.beginPath();
    ctx.moveTo(rootX[i], rootY[i]);
    ctx.lineTo(rootX[i + 1], rootY[i + 1]);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.fillStyle = leaf;
  ctx.beginPath();
  for (let i = 2; i <= steps; i++) {
    for (let j = 0; j < 2; j++) {
      const angle = rng.next() * TAU,
        radius = width * (0.9 + rng.next() * 1.2),
        leafX = rootX[i] + Math.cos(angle) * radius * 1.5,
        leafY = rootY[i] + Math.sin(angle) * radius * 1.5;
      ctx.moveTo(leafX + radius, leafY);
      ctx.ellipse(leafX, leafY, radius, radius * 0.5, angle, 0, TAU);
    }
  }
  ctx.fill();
  for (let i = 3; i <= steps; i += 2 + rng.integer(3)) {
    const radius = width * (0.9 + rng.next() * 0.8) * bloom,
      budX = rootX[i] + (rng.next() - 0.5) * width * 3,
      budY = rootY[i] + (rng.next() - 0.5) * width * 3,
      color = rng.chance(0.6) ? PETAL : ROSE;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let petal = 0; petal < 5; petal++) {
      const angle = (petal * TAU) / 5 + i;
      ctx.moveTo(budX + Math.cos(angle) * radius * 0.6 + radius * 0.62, budY + Math.sin(angle) * radius * 0.6);
      ctx.arc(budX + Math.cos(angle) * radius * 0.6, budY + Math.sin(angle) * radius * 0.6, radius * 0.62, 0, TAU);
    }
    ctx.fill();
    ctx.fillStyle = rgba(darken(color, 0.25), 0.5);
    ctx.beginPath();
    ctx.arc(budX, budY, radius * 0.62, 0, TAU);
    ctx.fill();
    ctx.fillStyle = HERO.gold;
    ctx.beginPath();
    ctx.arc(budX, budY, radius * 0.28, 0, TAU);
    ctx.fill();
  }
}

definePanel('kindling_root', {
  layers: [
    // Morning coming through the wood beyond the wall.
    {
      depth: 0,
      paint(ctx, width, height, rng) {
        const top = mix(THORNWOOD.base, THORNWOOD.midtone, 0.5),
          midtone = mix(THORNWOOD.light, HERO.flame, 0.35),
          low = mix(THORNWOOD.light, THORNWOOD.midtone, 0.4);
        wash(ctx, 0, 0, width, height, [0, top, 0.3, mix(top, midtone, 0.6), 0.52, midtone, 0.8, low, 1, low]);
        glow(ctx, 600, 250, 560, HERO.flame, 0.5);
        const far = mix(THORNWOOD.midtone, midtone, 0.6);
        for (let i = 0; i < 46; i++) {
          const x = rng.next() * width,
            distance = Math.abs(x - 600) / 600;
          tree(
            ctx,
            rng,
            x,
            440 + rng.next() * 30,
            170 + rng.next() * 150 + distance * 80,
            mix(far, THORNWOOD.base, distance * 0.5 + rng.next() * 0.2),
            { tall: rng.chance(0.5) },
          );
        }
        rays(ctx, rng, 600, 120, 60, 760, 16, HERO.flame, 0.1, Math.PI * 0.2, Math.PI * 0.8);
        mist(ctx, 0, 300, width, 200, lighten(midtone, 0.3), 0.45);
        finish(ctx, width, height, rng, 0.4);
      },
    },
    // The garden wall and its gate, and the old briars over all of it.
    {
      depth: 0.4,
      paint(ctx, width, height, rng) {
        const stone = mix(THORNWOOD.alternate, THORNWOOD.light, 0.3),
          wave = noise(rng, 3);
        /**
         * The top of the old wall, raised at the middle into the arch.
         * @param {number} x the x
         * @returns {number} the y
         */
        const topOf = function (x) {
          return (
            262 + wave(x / 160) * 9 + (Math.abs(x - 600) < 150 ? -34 * Math.cos((((x - 600) / 150) * Math.PI) / 2) : 0)
          );
        };
        ctx.save();
        crest(ctx, topOf, width, height);
        ctx.clip();
        wash(ctx, 0, 220, width, height - 220, [0, lighten(stone, 0.12), 0.4, stone, 1, darken(stone, 0.45)]);
        blocks(ctx, rng, 0, 224, width, 300, stone, 22, 0.45);
        dabs(ctx, rng, 500, 0, 230, width, 260, rgba(mix(THORNWOOD.midtone, stone, 0.3), 0.3), {
          len: 16,
          width: 4,
          jitter: 0.4,
        });
        ctx.restore();
        // the gate: an arch with the morning in it
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(520, 520);
        ctx.lineTo(520, 356);
        ctx.arc(600, 356, 80, Math.PI, 0);
        ctx.lineTo(680, 520);
        ctx.closePath();
        ctx.fillStyle = linearGradient(ctx, 0, 270, 0, 520, [
          0,
          mix(HERO.flame, THORNWOOD.light, 0.3),
          0.5,
          mix(THORNWOOD.light, THORNWOOD.midtone, 0.45),
          1,
          mix(THORNWOOD.midtone, THORNWOOD.base, 0.3),
        ]);
        ctx.fill();
        ctx.lineWidth = 12;
        ctx.strokeStyle = darken(stone, 0.2);
        ctx.stroke();
        ctx.lineWidth = 3;
        ctx.strokeStyle = lighten(stone, 0.25);
        ctx.stroke();
        ctx.restore();
        glow(ctx, 600, 300, 260, HERO.flame, 0.25);
        const cane = darken(THORNWOOD.base, 0.35),
          leaf = mix(THORNWOOD.midtone, THORNWOOD.base, 0.3);
        for (let i = 0; i < 30; i++) {
          const x = rng.next() * width;
          if (Math.abs(x - 600) < 90) continue;
          briar(
            ctx,
            rng,
            x,
            470 + rng.next() * 40,
            200 + rng.next() * 220,
            -Math.PI / 2 + (rng.next() - 0.5) * 1.2,
            5 + rng.next() * 3,
            cane,
            rng.chance(0.5) ? leaf : lighten(leaf, 0.15),
            1.1,
          );
        }
        briar(ctx, rng, 500, 300, 190, -0.5, 6, cane, leaf, 1.2);
        briar(ctx, rng, 700, 300, 190, Math.PI + 0.5, 6, cane, leaf, 1.2);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // The garden: beds either side of the path, the Kindling rising over them, and Orla's shape in its light.
    {
      depth: 0.72,
      paint(ctx, width, height, rng) {
        const turf = mix(THORNWOOD.midtone, THORNWOOD.light, 0.25),
          deep = mix(THORNWOOD.base, THORNWOOD.dark, 0.3);
        const crestY = ridge(ctx, width, height, rng, {
          y: 468,
          amplitude: 7,
          len: 240,
          top: lighten(turf, 0.1),
          bot: deep,
          fall: 200,
          brush: 620,
          depth: 200,
          strokeLength: 12,
          lit: mix(THORNWOOD.light, HERO.gold, 0.3),
        });
        ctx.save();
        crest(ctx, crestY, width, height);
        ctx.clip();
        // the path from the gate, widening toward us
        ctx.fillStyle = rgba(mix(HEARTHGLADE.light, THORNWOOD.light, 0.4), 0.7);
        ctx.beginPath();
        ctx.moveTo(568, 460);
        ctx.lineTo(632, 460);
        ctx.quadraticCurveTo(660, 560, 800, 690);
        ctx.lineTo(400, 690);
        ctx.quadraticCurveTo(540, 560, 568, 460);
        ctx.fill();
        glow(ctx, 600, 500, 330, ROOT, 0.3);
        // flowers in the beds: nearer ones bigger
        for (let pass = 0; pass < 3; pass++) {
          ctx.fillStyle = [PETAL, ROSE, lighten(THORNWOOD.accent, 0.2)][pass];
          ctx.beginPath();
          for (let i = 0; i < 150; i++) {
            const y = 474 + rng.next() * rng.next() * 150,
              x = rng.next() * width,
              radius = 1.4 + (y - 470) * 0.022;
            if (Math.abs(x - 600) < 44 + (y - 460) * 0.9) continue;
            ctx.moveTo(x + radius, y);
            ctx.arc(x, y, radius, 0, TAU);
          }
          ctx.fill();
        }
        ctx.restore();
        rays(ctx, rng, 600, 250, 30, 420, 20, ROOT, 0.1);
        spirit(ctx, 600, 484, 214, mix(ROOT, HERO.flame, 0.6), 1);
        ember(ctx, rng, 600, 262, 46, ROOT, 170);
        glow(ctx, 600, 240, 260, ROOT, 0.3);
        flecks(ctx, rng, 90, 380, 120, 440, 380, lighten(ROOT, 0.4), 0.7, 0.8, 2.4);
        mist(ctx, 0, height - 150, width, 150, darken(deep, 0.35), 0.7);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // Nearest: flowering canes arching in from both sides, the dark of the bed below.
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        const cane = darken(THORNWOOD.dark, 0.1),
          leaf = darken(THORNWOOD.base, 0.25),
          deep = darken(THORNWOOD.dark, 0.1);
        for (let i = 0; i < 7; i++) {
          briar(
            ctx,
            rng,
            -20 + rng.next() * 60,
            400 + i * 40,
            300 + rng.next() * 200,
            -1.2 + rng.next() * 0.5,
            7,
            cane,
            i % 2 ? leaf : lighten(leaf, 0.12),
            1.15,
          );
          briar(
            ctx,
            rng,
            1220 - rng.next() * 60,
            400 + i * 40,
            300 + rng.next() * 200,
            Math.PI + 1.2 - rng.next() * 0.5,
            7,
            cane,
            i % 2 ? leaf : lighten(leaf, 0.12),
            1.15,
          );
        }
        const wave = noise(rng, 3);
        /**
         * The near ground's crest.
         * @param {number} x the x
         * @returns {number} the y
         */
        const crestY = function (x) {
          return (
            636 +
            wave(x / 200) * 8 -
            40 * Math.exp((-x * x) / 60000) -
            40 * Math.exp((-(x - 1200) * (x - 1200)) / 60000)
          );
        };
        crest(ctx, crestY, width, height);
        ctx.fillStyle = linearGradient(ctx, 0, 590, 0, height, [0, mix(THORNWOOD.dark, THORNWOOD.base, 0.35), 1, deep]);
        ctx.fill();
        grass(ctx, rng, crestY, 0, width, 150, 18, mix(THORNWOOD.dark, THORNWOOD.base, 0.3));
        finish(ctx, width, height, rng, 0.4);
      },
    },
  ],
});
