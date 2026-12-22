// Panel `everwick_freed`: Oathstone's vast stone hands opening upward, the Everwick rising from them,
// and the Gloam pouring away like water (STORY 4, 11.6). The same hands that closed over the lamp in
// `flame_swallowed`, drawn the same way, open. Pan: up from the wrists and the falling dark to the flame.
import { definePanel } from '../../core/registry.js';
import {
  HEARTHGLADE,
  THORNWOOD,
  HOLLOW,
  HERO,
  GLOAM,
  GLOAM_LIP,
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
  flame,
  flecks,
  stonework,
  runes,
  tendril,
  gloam,
  noise,
  finish,
} from './_kit.js';

/** @typedef {import('./_kit.js').RandomGenerator} RandomGenerator */
/** @typedef {import('./_kit.js').StonePart} StonePart */

const MEET_X = 600,
  MEET_Y = 500; // the heels of the two hands meet here
const STONE = mix(mix(HEARTHGLADE.alternate, HEARTHGLADE.light, 0.5), HOLLOW.light, 0.3);

/**
 * One hewn stone of a finger: a rough quad from (x, y) along angle a, no corner quite where a ruler would put
 * it. tip = the last stone: a fifth corner, blunt and a little off-center. Returns [points, end x, end y].
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x start x
 * @param {number} y start y
 * @param {number} angle direction, radians
 * @param {number} len length
 * @param {number} startWidth width at the start
 * @param {number} endWidth width at the end
 * @param {number} [tip] 1 for the last stone
 * @returns {[number[], number, number]} [points, end x, end y]
 */
function slab(rng, x, y, angle, len, startWidth, endWidth, tip) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle),
    endX = x + cos * len,
    endY = y + sin * len,
    jitter = function () {
      return (rng.next() - 0.5) * 8;
    };
  const points = [
    x - (sin * startWidth) / 2 + jitter(),
    y + (cos * startWidth) / 2 + jitter(),
    endX - (sin * endWidth) / 2 + jitter(),
    endY + (cos * endWidth) / 2 + jitter(),
  ];
  if (tip) {
    const offset = (rng.next() - 0.5) * endWidth * 0.4;
    points.push(endX + cos * len * 0.2 - sin * offset, endY + sin * len * 0.2 + cos * offset);
  }
  points.push(
    endX + (sin * endWidth) / 2 + jitter(),
    endY - (cos * endWidth) / 2 + jitter(),
    x + (sin * startWidth) / 2 + jitter(),
    y - (cos * startWidth) / 2 + jitter(),
  );
  return [points, endX, endY];
}
/**
 * One open hand, built like the rest of Oathstone: a big block for the hand, stacked stones for the fingers,
 * the forearm rising out of the dark. side = -1 left, 1 right. Fingers fan up and outward; the thumb stands
 * nearest the flame.
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} side -1 left, 1 right
 * @param {string} tone the stone's tone
 * @returns {StonePart[]} its parts, for stonework
 */
function hand(rng, side, tone) {
  /** @type {StonePart[]} */
  const parts = [],
    up = -Math.PI / 2;
  /**
   * Adds a part, darkened (or lightened, for a negative shade) from the hand's tone.
   * @param {number[]} points its points
   * @param {number} shade how much darker than the tone
   * @param {number} [lies] 1: moss settles on it
   */
  const add = function (points, shade, lies) {
    parts.push([points, shade > 0 ? darken(tone, shade) : lighten(tone, -shade), lies || 0]);
  };
  /**
   * Points about where the heels meet, mirrored by the hand's side and each a little off.
   * @param {number[]} offsets [x, y, ...] from the meeting point, x outward
   * @returns {number[]} [x, y, ...] in px
   */
  const place = function (offsets) {
    const out = [];
    for (let i = 0; i < offsets.length; i += 2) {
      out.push(MEET_X + side * offsets[i] + (rng.next() - 0.5) * 6, MEET_Y + offsets[i + 1] + (rng.next() - 0.5) * 6);
    }
    return out;
  };
  add(place([36, 190, 256, 190, 240, 120, 222, 44, 68, 8, 48, 100]), 0.16); // forearm, rising out of the dark
  add(place([54, 30, 130, 52, 230, 62, 238, 30, 150, 14, 62, -2]), 0.22); // wrist stone
  const widths = [42, 52, 56, 50];
  for (let j = 0; j < 4; j++) {
    // fingers, the outermost first
    const fraction = (3 - j) / 3,
      baseX = MEET_X + side * (150 + fraction * 104),
      baseY = MEET_Y - 92 + fraction * 44,
      angle = up + side * (0.2 + fraction * 0.62),
      baseWidth = widths[j] + (side > 0 ? 3 : 0);
    const lowSlab = slab(rng, baseX, baseY, angle, 96 - fraction * 14, baseWidth, baseWidth - 5),
      middleSlab = slab(
        rng,
        lowSlab[1],
        lowSlab[2],
        angle - side * 0.3,
        74 - fraction * 10,
        baseWidth - 6,
        baseWidth - 11,
      ),
      topSlab = slab(
        rng,
        middleSlab[1],
        middleSlab[2],
        angle - side * 0.62,
        46 - fraction * 8,
        baseWidth - 12,
        baseWidth - 20,
        1,
      );
    add(lowSlab[0], 0.1 + fraction * 0.12);
    add(middleSlab[0], 0.04 + fraction * 0.12);
    add(topSlab[0], fraction * 0.12 - 0.04, 1);
  }
  add(place([6, 14, 120, 36, 232, 46, 262, 4, 272, -46, 214, -84, 150, -110, 86, -84, 32, -46]), 0.06); // the hand
  const thumbSlab = slab(rng, MEET_X + side * 70, MEET_Y - 40, up + side * 0.06, 92, 56, 48),
    upperSlab = slab(rng, thumbSlab[1], thumbSlab[2], up - side * 0.18, 58, 46, 34, 1);
  add(thumbSlab[0], -0.04);
  add(upperSlab[0], -0.1, 1); // thumb
  return parts;
}
/**
 * Wear on one hand: the joints between its blocks, chips, lichen. Kept inside the hand block and forearm.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} side -1 left, 1 right
 * @param {string} tone the stone's tone
 */
function wear(ctx, rng, side, tone) {
  /**
   * An x out from where the heels meet, on the hand's side.
   * @param {number} fraction px outward
   * @returns {number} the x
   */
  const pathX = function (fraction) {
    return MEET_X + side * fraction;
  };
  ctx.strokeStyle = rgba(darken(tone, 0.75), 0.4);
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pathX(120), MEET_Y + 34);
  ctx.lineTo(pathX(128 + rng.next() * 8), MEET_Y - 20);
  ctx.lineTo(pathX(150), MEET_Y - 104);
  ctx.moveTo(pathX(128), MEET_Y - 20);
  ctx.lineTo(pathX(200), MEET_Y - 30 + rng.next() * 8);
  ctx.lineTo(pathX(266), MEET_Y - 30);
  ctx.moveTo(pathX(140), MEET_Y + 60);
  ctx.lineTo(pathX(150 + rng.next() * 10), MEET_Y + 120);
  ctx.lineTo(pathX(140), MEET_Y + 190);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.fillStyle = rgba(darken(tone, 0.7), 0.4);
  ctx.beginPath();
  for (let i = 0; i < 7; i++) {
    const x = pathX(40 + rng.next() * 190),
      y = MEET_Y - 70 + rng.next() * 230,
      radius = 4 + rng.next() * 5,
      angle = rng.next() * TAU;
    ctx.moveTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
    ctx.lineTo(x + Math.cos(angle + 2.2) * radius, y + Math.sin(angle + 2.2) * radius * 0.6);
    ctx.lineTo(x + Math.cos(angle + 4) * radius * 0.7, y + Math.sin(angle + 4) * radius);
    ctx.closePath();
  }
  ctx.fill();
  ctx.fillStyle = rgba(mix(THORNWOOD.detail, lighten(tone, 0.3), 0.5), 0.22);
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const x = pathX(50 + rng.next() * 180),
      y = MEET_Y - 60 + rng.next() * 220,
      radius = 3 + rng.next() * 7;
    ctx.moveTo(x + radius, y);
    ctx.ellipse(x, y, radius, radius * 0.7, rng.next() * 3, 0, TAU);
  }
  ctx.fill();
}
/**
 * A fall of Gloam off the edge of the stone: one soft sheet from (x, y), width wide, leaning by dx as it
 * drops off the bottom of the painting, with a few pale threads in it where it catches the light.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x start x
 * @param {number} y start y
 * @param {number} dx how far it leans by the bottom
 * @param {number} width its width
 * @param {number} bottom y of the painting's bottom edge
 */
function fall(ctx, rng, x, y, dx, width, bottom) {
  for (let j = 0; j < 6; j++) {
    const waveWidth = width * (1.1 - j * 0.16),
      farWidth = waveWidth * 1.5;
    ctx.fillStyle = linearGradient(ctx, 0, y, 0, bottom, [
      0,
      rgba(GLOAM, 0.34),
      0.7,
      rgba(GLOAM, 0.3),
      1,
      rgba(GLOAM, 0.22),
    ]);
    ctx.beginPath();
    ctx.moveTo(x - waveWidth / 2, y);
    ctx.quadraticCurveTo(x - waveWidth / 2 + dx * 0.15, (y + bottom) / 2, x + dx - farWidth / 2, bottom + 10);
    ctx.lineTo(x + dx + farWidth / 2, bottom + 10);
    ctx.quadraticCurveTo(x + waveWidth / 2 + dx * 0.15, (y + bottom) / 2, x + waveWidth / 2, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const offset = (rng.next() - 0.5) * width * 0.7,
      y0 = y + 10 + rng.next() * 60,
      len = 50 + rng.next() * 110,
      startFraction = (y0 - y) / (bottom - y),
      endFraction = (y0 + len - y) / (bottom - y);
    ctx.strokeStyle = rgba(GLOAM_LIP, 0.22 + rng.next() * 0.2);
    ctx.lineWidth = 1 + rng.next() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x + offset + dx * startFraction * startFraction, y0);
    ctx.lineTo(x + offset * 1.2 + dx * endFraction * endFraction, y0 + len);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

definePanel('everwick_freed', {
  layers: [
    // The Hollow, with light in it for the first time: gold above, the old dark going down and away.
    {
      depth: 0,
      paint(ctx, width, height, rng) {
        const deep = darken(GLOAM, 0.3),
          violet = mix(HOLLOW.alternate, HOLLOW.dark, 0.45),
          warm = mix(HOLLOW.alternate, HERO.ember, 0.45);
        wash(ctx, 0, 0, width, height, [0, mix(warm, HERO.gold, 0.35), 0.3, warm, 0.6, violet, 1, deep]);
        glow(ctx, MEET_X, 210, 760, HERO.gold, 0.55);
        glow(ctx, MEET_X, 210, 330, HERO.flame, 0.5);
        rays(ctx, rng, MEET_X, 210, 60, 900, 34, HERO.flame, 0.13);
        // the cavern's walls, far off on either side, catching the first light on their edges
        const wave = noise(rng, 4);
        for (let k = -1; k <= 1; k += 2) {
          ctx.beginPath();
          ctx.moveTo(MEET_X + k * 620, -10);
          for (let y = -10; y <= height + 10; y += 12) {
            ctx.lineTo(
              MEET_X +
                k *
                  (430 + wave(y / 120 + k * 7) * 46 - Math.pow(y / height, 2) * 130 + (y < 200 ? (200 - y) * 0.5 : 0)),
              y,
            );
          }
          ctx.lineTo(MEET_X + k * 620, height + 10);
          ctx.closePath();
          ctx.fillStyle = linearGradient(ctx, MEET_X + k * 330, 0, MEET_X + k * 600, 0, [
            0,
            mix(violet, HERO.gold, 0.28),
            0.25,
            mix(violet, HOLLOW.dark, 0.35),
            1,
            darken(HOLLOW.dark, 0.2),
          ]);
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = rgba(HERO.gold, 0.3);
          ctx.stroke();
        }
        gloam(
          ctx,
          width,
          height,
          rng,
          function (x) {
            return 560 + wave(x / 260) * 16;
          },
          0.4,
        );
        flecks(ctx, rng, 150, 0, 0, width, 560, HERO.flame, 0.6, 0.6, 2);
        finish(ctx, width, height, rng, 0.4);
      },
    },
    // The hands, open, and the Gloam running off them.
    {
      depth: 0.5,
      paint(ctx, width, height, rng) {
        // the dark that was held in the stone, pouring off the wrists and between the fingers
        fall(ctx, rng, MEET_X - 246, MEET_Y + 4, -50, 70, height);
        fall(ctx, rng, MEET_X + 246, MEET_Y + 4, 50, 70, height);
        const options = { base: STONE, lineWidth: 2, shade: 0.3, top: mix(HERO.gold, STONE, 0.3), topAlpha: 0.55 };
        stonework(ctx, rng, hand(rng, -1, STONE), options);
        stonework(ctx, rng, hand(rng, 1, STONE), options);
        wear(ctx, rng, -1, STONE);
        wear(ctx, rng, 1, STONE);
        // the three runes cut on each hand, lit again
        runes(ctx, rng, MEET_X - 226, MEET_Y - 2, MEET_X - 150, MEET_Y - 12, 3, 9, HERO.gold, 0.95, STONE);
        runes(ctx, rng, MEET_X + 150, MEET_Y - 12, MEET_X + 226, MEET_Y - 2, 3, 9, HERO.gold, 0.95, STONE);
        // the flame's light on the palms and the inner faces of the fingers
        glow(ctx, MEET_X, MEET_Y - 130, 300, HERO.gold, 0.3);
        glow(ctx, MEET_X, MEET_Y - 70, 150, HERO.flame, 0.18);
        // a last thread of Gloam running off the heel of each hand
        fall(ctx, rng, MEET_X, MEET_Y + 26, 0, 50, height);
        for (let i = 0; i < 6; i++) {
          const side = i % 2 ? 1 : -1;
          tendril(
            ctx,
            rng,
            MEET_X + side * (250 + rng.next() * 110),
            MEET_Y - 60 + rng.next() * 160,
            80 + rng.next() * 70,
            Math.PI / 2 + side * (0.3 + rng.next() * 0.5),
            7,
            mix(GLOAM, GLOAM_LIP, 0.15),
            0.5,
          );
        }
        // the Everwick, rising
        rays(ctx, rng, MEET_X, 232, 40, 520, 26, HERO.flame, 0.16);
        ctx.fillStyle = rgba(HERO.flame, 0.85);
        for (let i = 0; i < 22; i++) {
          const fraction = (i + rng.next()) / 22,
            radius = (1 - fraction) * 4 + 0.8;
          ctx.beginPath();
          ctx.arc(MEET_X + Math.sin(fraction * 9 + i) * 26 * fraction, 330 + fraction * 110, radius, 0, TAU);
          ctx.fill();
        }
        flame(ctx, MEET_X, 322, 170, { halo: 1 });
        glow(ctx, MEET_X, 250, 420, HERO.gold, 0.22);
        mist(ctx, 0, height - 90, width, 90, darken(GLOAM, 0.3), 0.8);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // Nearest: the last of the Gloam draining off the floor, and sparks going up.
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        const wave = noise(rng, 3);
        gloam(
          ctx,
          width,
          height,
          rng,
          function (x) {
            const fraction = (x - 600) / 600;
            return 648 - 34 * fraction * fraction + wave(x / 220) * 8;
          },
          0.35,
        );
        flecks(ctx, rng, 70, 100, 120, 1000, 480, HERO.flame, 0.7, 0.8, 2.6);
        finish(ctx, width, height, rng, 0.4);
      },
    },
  ],
});
