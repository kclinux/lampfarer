// Panel `dark_lantern`: Hearthglade today, at night. The Great Lantern stands over the village as it
// always has, and it is cold: an empty cradle behind dark glass. Low lamps in a few windows, shut doors, a
// street climbing toward the hill, and one small figure with a lantern on the square (STORY 3.8, 11.6).
// The apprentice's lantern is the only gold in the picture. Pan: down from the cold lamp to the figure.
import { definePanel } from '../../core/registry.js';
import { Palette } from '../palette.js';
import {
  HEARTHGLADE,
  THORNWOOD,
  GLIMMERDEEP,
  HOLLOW,
  CINDERFORGE,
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
  dabs,
  tree,
  house,
  figure,
  greatLantern,
  gloam,
  noise,
  finish,
} from './_kit.js';

/** @typedef {import('./_kit.js').RandomGenerator} RandomGenerator */

const LAMP = mix(HEARTHGLADE.accent, HEARTHGLADE.detail, 0.35); // the village's low lamps: the Everwick's light, twenty-four winters thin
const LANTERN_SIZE = 300,
  LANTERN_Y = 372; // the Lantern: its height, and y of its foot

/**
 * The Lantern Square's cobbles: the square below and the street narrowing uphill between the houses, washed, dry-brushed
 * and warmed where the apprentice's lantern lights them.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} width the layer's width
 * @param {number} height the layer's height
 * @param {RandomGenerator} rng the layer's generator
 * @param {string} night the color of the night over the square
 */
function cobbles(ctx, width, height, rng, night) {
  const stone = mix(HEARTHGLADE.base, GLIMMERDEEP.base, 0.45);
  ctx.beginPath();
  ctx.moveTo(-10, 690);
  ctx.lineTo(-10, 548);
  ctx.lineTo(330, 520);
  ctx.lineTo(520, 486);
  ctx.lineTo(680, 486);
  ctx.lineTo(870, 520);
  ctx.lineTo(1210, 548);
  ctx.lineTo(1210, 690);
  ctx.closePath();
  ctx.save();
  ctx.clip();
  wash(ctx, 0, 480, width, height - 480, [
    0,
    darken(night, 0.3),
    0.3,
    mix(stone, GLIMMERDEEP.midtone, 0.22),
    1,
    darken(night, 0.5),
  ]);
  dabs(ctx, rng, 900, 0, 486, width, 200, rgba(GLIMMERDEEP.light, 0.07), { len: 9, width: 2.4, jitter: 0.1 });
  dabs(ctx, rng, 900, 0, 486, width, 200, rgba(darken(night, 0.6), 0.2), { len: 9, width: 2.2, jitter: 0.1 });
  glow(ctx, 600, 548, 250, HERO.gold, 0.2);
  ctx.restore();
}

/**
 * The houses along the street, in pairs across it: the far pairs first, so each nearer roof overlaps the one behind it.
 * The left house of a pair stands where its row says; the right one mirrors it, a little off, with its gable on the
 * right and more windows lit where the left one has fewer.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 */
function streetHouses(ctx, rng) {
  const wall = darken(mix(HEARTHGLADE.light, GLIMMERDEEP.base, 0.55), 0.1),
    roof = mix(HEARTHGLADE.alternate, GLIMMERDEEP.base, 0.5);
  // each row: the left house's x, its y and its size
  const rows = [
    [508, 498, 78],
    [436, 512, 104],
    [344, 532, 136],
    [226, 560, 178],
    [70, 600, 236],
  ];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i],
      dim = [0.8, 0.6, 0.75, 0.55, 0.7][i];
    house(ctx, rng, row[0], row[1], row[2], { lamp: LAMP, dim, door: 'shut', flip: false, wall, roof });
    house(ctx, rng, 1200 - row[0] + (i % 2 ? 14 : -8), row[1] + (i % 2 ? 4 : -3), row[2] * (i % 2 ? 0.94 : 1.05), {
      lamp: LAMP,
      dim: 1.3 - dim,
      door: 'shut',
      flip: true,
      wall,
      roof,
    });
  }
}

/**
 * The square's own lamp post, out, and the apprentice beside it: hood up and no color of its own (the player chooses
 * the hero's cloak, hair and skin), so the painting shows only a small dark shape and the light it carries.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {string} night the color of the night over the square
 */
function lampAndApprentice(ctx, night) {
  ctx.strokeStyle = darken(HEARTHGLADE.alternate, 0.6);
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(752, 566);
  ctx.lineTo(752, 486);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.fillStyle = darken(GLIMMERDEEP.base, 0.2);
  ctx.fillRect(743, 464, 18, 24);
  ctx.strokeStyle = darken(HEARTHGLADE.alternate, 0.6);
  ctx.lineWidth = 2;
  ctx.strokeRect(743, 464, 18, 24);
  ctx.fillStyle = rgba(HERO.gold, 0.16);
  ctx.beginPath();
  ctx.ellipse(608, 550, 112, 17, 0, 0, 6.3);
  ctx.fill();
  figure(ctx, 592, 548, 60, {
    cloak: mix(Palette.look.cloak[6], night, 0.4),
    skin: mix(Palette.look.skin[2], night, 0.45),
    dir: 1,
    hood: true,
    carry: 'lantern',
    lit: HERO.gold,
  });
}

definePanel('dark_lantern', {
  layers: [
    // Night, a thin moon behind cloud, the Gloam lying along the far hills.
    {
      depth: 0,
      paint(ctx, width, height, rng) {
        const top = darken(mix(GLIMMERDEEP.base, HOLLOW.alternate, 0.35), 0.35),
          midtone = mix(GLIMMERDEEP.base, HEARTHGLADE.alternate, 0.5),
          low = mix(HEARTHGLADE.alternate, HOLLOW.light, 0.3);
        wash(ctx, 0, 0, width, height, [
          0,
          darken(top, 0.3),
          0.3,
          top,
          0.6,
          midtone,
          0.78,
          mix(midtone, low, 0.5),
          1,
          mix(midtone, low, 0.5),
        ]);
        stars(ctx, rng, 220, 0, 0, width, 420, lighten(GLIMMERDEEP.detail, 0.4), 0.7);
        glow(ctx, 668, 196, 400, lighten(GLIMMERDEEP.light, 0.3), 0.26);
        glow(ctx, 668, 196, 70, lighten(GLIMMERDEEP.detail, 0.6), 0.5);
        clouds(ctx, rng, 12, -60, 60, width + 120, 300, mix(top, midtone, 0.5), mix(midtone, low, 0.7), 0.55, 4, -4);
        ridge(ctx, width, height, rng, {
          y: 430,
          amplitude: 34,
          len: 240,
          top: mix(midtone, low, 0.2),
          bot: mix(midtone, low, 0.5),
          fall: 100,
        });
        const wave = noise(rng, 3);
        gloam(
          ctx,
          width,
          height,
          rng,
          function (x) {
            return 470 + wave(x / 300) * 14;
          },
          0.5,
        );
        finish(ctx, width, height, rng, 0.4);
      },
    },
    // The hill: the cold Lantern on its stair, the upper village on the slope, the lane climbing to it.
    {
      depth: 0.4,
      paint(ctx, width, height, rng) {
        const night = mix(mix(THORNWOOD.base, HEARTHGLADE.alternate, 0.5), GLIMMERDEEP.base, 0.6),
          wall = darken(mix(HEARTHGLADE.light, GLIMMERDEEP.base, 0.6), 0.2),
          roof = mix(HEARTHGLADE.alternate, GLIMMERDEEP.base, 0.6);
        const crestY = ridge(ctx, width, height, rng, {
          y: LANTERN_Y + 100,
          amplitude: 8,
          len: 190,
          shape(x) {
            const fraction = (x - 600) / 370;
            return (
              -104 * Math.exp(-fraction * fraction * fraction * fraction) -
              40 * Math.exp((-(x - 600) * (x - 600)) / 20000)
            );
          },
          top: mix(night, GLIMMERDEEP.light, 0.16),
          bot: darken(night, 0.45),
          fall: 220,
          brush: 560,
          depth: 220,
          strokeLength: 14,
          rim: GLIMMERDEEP.light,
          rimAlpha: 0.22,
          rimWidth: 2,
          rimDir: 1,
        });
        ctx.save();
        crest(ctx, crestY, width, height);
        ctx.clip();
        // the lane: pale where the moon finds it, winding up to the stair
        ctx.fillStyle = rgba(mix(HEARTHGLADE.light, GLIMMERDEEP.light, 0.5), 0.13);
        ctx.beginPath();
        ctx.moveTo(560, 640);
        ctx.bezierCurveTo(548, 560, 650, 520, 628, 470);
        ctx.bezierCurveTo(612, 436, 578, 430, 596, 392);
        ctx.lineTo(606, 392);
        ctx.bezierCurveTo(596, 428, 634, 436, 652, 470);
        ctx.bezierCurveTo(680, 524, 610, 566, 650, 640);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        // the upper village, small, most of its windows dark; the roofs overlap as they climb
        const upperHouses = [];
        for (let i = 0; i < 26; i++) {
          const x = 90 + rng.next() * 1020,
            y = crestY(x) + 26 + rng.next() * 96;
          if (Math.abs(x - 600) > 70 + (y - 380) * 0.2) upperHouses.push([x, y]);
        }
        upperHouses.sort(function (left, right) {
          return left[1] - right[1];
        });
        for (let i = 0; i < upperHouses.length; i++) {
          const x = upperHouses[i][0],
            y = upperHouses[i][1],
            size = 34 + (y - 380) * 0.2;
          if (i % 3 === 0) {
            tree(ctx, rng, x + size * 0.8, y + 2, size * 0.9, darken(night, 0.3), { bare: rng.chance(0.5) });
          }
          house(ctx, rng, x, y, size, { far: true, lamp: LAMP, dim: 0.72, door: 'shut', flip: x > 600, wall, roof });
        }
        greatLantern(ctx, rng, 600, LANTERN_Y, LANTERN_SIZE, {
          lit: 0,
          stone: mix(mix(HEARTHGLADE.light, HEARTHGLADE.alternate, 0.45), GLIMMERDEEP.base, 0.5),
          brass: mix(CINDERFORGE.alternate, GLIMMERDEEP.base, 0.55),
          glass: mix(GLIMMERDEEP.base, GLIMMERDEEP.midtone, 0.35),
        });
        mist(ctx, 0, height - 200, width, 200, darken(night, 0.6), 0.8);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // The Lantern Square and the street out of it: houses stepping back on both sides, a lamp here and there.
    {
      depth: 0.75,
      paint(ctx, width, height, rng) {
        const night = mix(HEARTHGLADE.base, GLIMMERDEEP.base, 0.6);
        cobbles(ctx, width, height, rng, night);
        streetHouses(ctx, rng);
        lampAndApprentice(ctx, night);
        mist(ctx, 0, 478, width, 44, darken(night, 0.5), 0.45, true);
        mist(ctx, 0, height - 90, width, 90, darken(night, 0.6), 0.7);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // Nearest: an eave and a chimney on either side, dark against the square.
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        const deep = darken(mix(HEARTHGLADE.dark, GLIMMERDEEP.dark, 0.5), 0.1),
          edge = mix(HEARTHGLADE.alternate, GLIMMERDEEP.base, 0.7);
        ctx.fillStyle = deep;
        ctx.beginPath();
        ctx.moveTo(-10, 500);
        ctx.lineTo(96, 560);
        ctx.lineTo(200, 640);
        ctx.lineTo(214, 690);
        ctx.lineTo(-10, 690);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(1210, 486);
        ctx.lineTo(1110, 552);
        ctx.lineTo(1004, 644);
        ctx.lineTo(992, 690);
        ctx.lineTo(1210, 690);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(24, 470, 40, 80);
        ctx.fillRect(1132, 452, 42, 84);
        ctx.strokeStyle = rgba(edge, 0.5);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-10, 500);
        ctx.lineTo(96, 560);
        ctx.lineTo(200, 640);
        ctx.moveTo(1210, 486);
        ctx.lineTo(1110, 552);
        ctx.lineTo(1004, 644);
        ctx.stroke();
        wash(ctx, 0, 630, width, 45, [0, rgba(deep, 0), 1, rgba(deep, 0.92)]);
        finish(ctx, width, height, rng, 0.4);
      },
    },
  ],
});
