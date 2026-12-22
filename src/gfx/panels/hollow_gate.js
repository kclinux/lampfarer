// Panel `hollow_gate`: the round door under the Lantern, open. One viewpoint: we stand on the sill
// and look down through the door-ring into the stairwell. The ring's three sockets are alight, one for
// each Kindling, and they are the only light: it falls on the first turns of the stair and gives out. Below
// that the stair goes on winding into the dark (STORY 11.6). Pan: down into the well, pushing in.
import { definePanel } from '../../core/registry.js';
import {
  HEARTHGLADE,
  HOLLOW,
  GLIMMERDEEP,
  HERO,
  GLOAM,
  GLOAM_LIP,
  ROOT,
  GLASS,
  CINDER,
  TAU,
  mix,
  darken,
  lighten,
  rgba,
  linearGradient,
  radialGradient,
  wash,
  glow,
  dabs,
  flame,
  blocks,
  tendril,
  flecks,
  finish,
} from './_kit.js';

const RING_X = 600,
  RING_Y = 346,
  RING_INNER = 236,
  RING_OUTER = 310; // the door-ring: center, opening, outer edge
const STAIR_X = 600,
  STAIR_Y = 396; // where the stair is lost: lower than the ring's center, for we look down and forward
const STONE = mix(HOLLOW.light, HEARTHGLADE.alternate, 0.5);
/** @type {[number, string][]} angle round the ring, then color */
const SOCK = [
  [-Math.PI / 2, GLASS],
  [(Math.PI * 5) / 6, ROOT],
  [Math.PI / 6, CINDER],
]; // crown, lower left, lower right

/**
 * How much of each socket's light reaches a point round the well. The nearest socket wins.
 * @param {number} angle angle round the well, radians
 * @returns {[string, number]} the color and its strength, 0 to 1
 */
function lightAt(angle) {
  let best = 0,
    color = HERO.gold;
  for (let i = 0; i < 3; i++) {
    let distance = Math.abs(angle - SOCK[i][0]) % TAU;
    if (distance > Math.PI) distance = TAU - distance;
    const near = Math.max(0, 1 - distance / 1.5);
    if (near > best) {
      best = near;
      color = SOCK[i][1];
    }
  }
  return [color, best];
}

definePanel('hollow_gate', {
  layers: [
    // The stairwell: a round shaft of old masonry, the treads winding down round it, the dark at the bottom.
    {
      depth: 0,
      paint(ctx, width, height, rng) {
        const wall = mix(HOLLOW.midtone, HOLLOW.dark, 0.35),
          tread = mix(STONE, HOLLOW.midtone, 0.35),
          pit = darken(GLOAM, 0.45);
        wash(ctx, 0, 0, width, height, [0, darken(wall, 0.4), 1, darken(wall, 0.6)]);
        // the shaft's wall: rings of blocks, each ring smaller, lower and darker
        for (let i = 0; i < 9; i++) {
          const fraction = i / 9,
            radius = 380 * Math.pow(0.8, i),
            cx = RING_X + (STAIR_X - RING_X) * fraction,
            cy = RING_Y + (STAIR_Y - RING_Y) * Math.min(1, fraction * 1.3),
            depth = Math.pow(1 - fraction, 1.8);
          ctx.fillStyle = mix(pit, mix(wall, STONE, 0.3), depth);
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = rgba(darken(pit, 0.3), 0.5 + 0.3 * fraction);
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.strokeStyle = rgba(darken(pit, 0.2), 0.45);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          const teeth = 22 - i * 2;
          for (let j = 0; j < teeth; j++) {
            const angle = ((j + (i % 2) * 0.5) * TAU) / teeth;
            ctx.moveTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
            ctx.lineTo(cx + Math.cos(angle) * radius * 0.8, cy + Math.sin(angle) * radius * 0.8);
          }
          ctx.stroke();
        }
        // the stair: wedge treads round the wall, two full turns and more, each lower, smaller and darker;
        // the nearest catch the color of the socket above them
        for (let i = 0; i < 46; i++) {
          const fraction = i / 45,
            startAngle = 2.3 + i * 0.36,
            endAngle = startAngle + 0.4,
            outerRadius = 330 * Math.pow(0.935, i),
            innerRadius = outerRadius * 0.5,
            cx = RING_X + (STAIR_X - RING_X) * Math.min(1, fraction * 1.6),
            cy = RING_Y + (STAIR_Y - RING_Y) * Math.min(1, fraction * 1.6);
          const depth = Math.pow(1 - fraction, 2.1),
            light = lightAt(((((startAngle + 0.2) % TAU) + TAU + Math.PI) % TAU) - Math.PI),
            tone = mix(pit, mix(tread, light[0], 0.28 * light[1]), depth * (0.55 + 0.45 * light[1]));
          /**
           * A point about the center.
           * @param {number} angle radians
           * @param {number} radius px
           * @returns {number[]} [x, y]
           */
          const pointAt = function (angle, radius) {
              return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
            },
            innerStart = pointAt(startAngle, innerRadius),
            outerStart = pointAt(startAngle, outerRadius),
            outerEnd = pointAt(endAngle, outerRadius),
            innerEnd = pointAt(endAngle, innerRadius);
          // the riser under the tread's leading edge, then the tread
          ctx.fillStyle = darken(tone, 0.5);
          ctx.beginPath();
          ctx.moveTo(innerStart[0], innerStart[1]);
          ctx.lineTo(outerStart[0], outerStart[1]);
          ctx.lineTo(outerStart[0], outerStart[1] + 10 * depth + 2);
          ctx.lineTo(innerStart[0], innerStart[1] + 10 * depth + 2);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = tone;
          ctx.beginPath();
          ctx.moveTo(innerStart[0], innerStart[1]);
          ctx.lineTo(outerStart[0], outerStart[1]);
          ctx.lineTo(outerEnd[0], outerEnd[1]);
          ctx.lineTo(innerEnd[0], innerEnd[1]);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = rgba(lighten(mix(light[0], tread, 0.4), 0.25), 0.8 * depth * (0.3 + 0.7 * light[1]));
          ctx.lineWidth = 1 + 1.6 * depth;
          ctx.beginPath();
          ctx.moveTo(innerStart[0], innerStart[1]);
          ctx.lineTo(outerStart[0], outerStart[1]);
          ctx.stroke();
        }
        // the bottom: nothing
        ctx.fillStyle = radialGradient(ctx, STAIR_X, STAIR_Y, 6, 150, [0, pit, 0.4, rgba(pit, 0.92), 1, rgba(pit, 0)]);
        ctx.fillRect(STAIR_X - 160, STAIR_Y - 160, 320, 320);
        for (let i = 0; i < 4; i++) {
          tendril(
            ctx,
            rng,
            STAIR_X - 30 + i * 20,
            STAIR_Y + 6,
            46 + rng.next() * 40,
            -Math.PI / 2 + (rng.next() - 0.5) * 1.6,
            5,
            mix(GLOAM, GLOAM_LIP, 0.25),
            0.4,
          );
        }
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // The floor of the undercroft and the door-ring set in it, the three sockets burning; the door itself,
    // a wheel of stone, lies rolled back at the right.
    {
      depth: 0.5,
      paint(ctx, width, height, rng) {
        const floor = mix(HOLLOW.midtone, HEARTHGLADE.alternate, 0.3);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, height);
        ctx.moveTo(RING_X + RING_INNER, RING_Y);
        ctx.arc(RING_X, RING_Y, RING_INNER, 0, TAU, true);
        ctx.clip('evenodd');
        wash(ctx, 0, 0, width, height, [0, darken(floor, 0.35), 0.5, floor, 1, darken(floor, 0.45)]);
        blocks(ctx, rng, 0, 0, width, height, floor, 58, 0.4);
        dabs(ctx, rng, 700, 0, 0, width, height, rgba(darken(floor, 0.5), 0.16), { len: 22, width: 3, jitter: 0.5 });
        dabs(ctx, rng, 400, 0, 0, width, height, rgba(lighten(floor, 0.3), 0.1), { len: 18, width: 2.4, jitter: 0.5 });
        // the door, rolled aside: its carving is the Lampwrights' spiral
        const doorX = RING_X + 452,
          doorY = RING_Y - 196;
        ctx.fillStyle = rgba(HOLLOW.dark, 0.5);
        ctx.beginPath();
        ctx.arc(doorX + 10, doorY + 16, RING_INNER + 4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = linearGradient(
          ctx,
          doorX - RING_INNER,
          doorY - RING_INNER,
          doorX + RING_INNER,
          doorY + RING_INNER,
          [0, lighten(STONE, 0.08), 0.5, darken(STONE, 0.12), 1, darken(STONE, 0.5)],
        );
        ctx.beginPath();
        ctx.arc(doorX, doorY, RING_INNER - 4, 0, TAU);
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = darken(STONE, 0.65);
        ctx.stroke();
        ctx.strokeStyle = rgba(darken(STONE, 0.6), 0.9);
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i <= 90; i++) {
          const angle = 0.9 + i * 0.16,
            radius = 14 + i * 2,
            x = doorX + Math.cos(angle) * radius,
            y = doorY + Math.sin(angle) * radius;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.lineCap = 'butt';
        // the ring of wedge stones
        ctx.beginPath();
        ctx.arc(RING_X, RING_Y, RING_OUTER, 0, TAU);
        ctx.fillStyle = linearGradient(
          ctx,
          RING_X - RING_OUTER,
          RING_Y - RING_OUTER,
          RING_X + RING_OUTER,
          RING_Y + RING_OUTER,
          [0, lighten(STONE, 0.14), 0.5, STONE, 1, darken(STONE, 0.4)],
        );
        ctx.fill();
        ctx.save();
        ctx.clip();
        dabs(
          ctx,
          rng,
          360,
          RING_X - RING_OUTER,
          RING_Y - RING_OUTER,
          RING_OUTER * 2,
          RING_OUTER * 2,
          rgba(darken(STONE, 0.5), 0.2),
          {
            len: 14,
            width: 3,
            jitter: 1,
          },
        );
        dabs(
          ctx,
          rng,
          240,
          RING_X - RING_OUTER,
          RING_Y - RING_OUTER,
          RING_OUTER * 2,
          RING_OUTER * 2,
          rgba(lighten(STONE, 0.3), 0.14),
          {
            len: 12,
            width: 2.2,
            jitter: 1,
          },
        );
        ctx.strokeStyle = rgba(darken(STONE, 0.65), 0.8);
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 21; i++) {
          const angle = ((i + 0.5) * TAU) / 21;
          ctx.moveTo(RING_X + Math.cos(angle) * RING_INNER, RING_Y + Math.sin(angle) * RING_INNER);
          ctx.lineTo(RING_X + Math.cos(angle) * RING_OUTER, RING_Y + Math.sin(angle) * RING_OUTER);
        }
        ctx.stroke();
        ctx.restore();
        ctx.lineWidth = 2;
        ctx.strokeStyle = darken(STONE, 0.7);
        ctx.beginPath();
        ctx.arc(RING_X, RING_Y, RING_OUTER, 0, TAU);
        ctx.stroke();
        ctx.restore();
        // the opening's inner lip: the thickness of the ring, in shadow
        ctx.lineWidth = 12;
        ctx.strokeStyle = rgba(darken(HOLLOW.dark, 0.2), 0.75);
        ctx.beginPath();
        ctx.arc(RING_X, RING_Y, RING_INNER + 5, 0, TAU);
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.strokeStyle = rgba(lighten(STONE, 0.3), 0.5);
        ctx.beginPath();
        ctx.arc(RING_X, RING_Y, RING_INNER + 12, 0, TAU);
        ctx.stroke();
        // three sockets, three Kindlings, and the light running in the channel between them
        const middleRadius = (RING_INNER + RING_OUTER) / 2 + 4;
        for (let i = 0; i < 3; i++) {
          const angle = SOCK[i][0],
            color = SOCK[i][1],
            x = RING_X + Math.cos(angle) * middleRadius,
            y = RING_Y + Math.sin(angle) * middleRadius;
          ctx.lineWidth = 3;
          ctx.strokeStyle = rgba(lighten(color, 0.3), 0.55);
          ctx.beginPath();
          ctx.arc(RING_X, RING_Y, middleRadius, angle + 0.12, angle + Math.PI / 3);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(RING_X, RING_Y, middleRadius, angle - Math.PI / 3, angle - 0.12);
          ctx.stroke();
          ctx.fillStyle = darken(STONE, 0.7);
          ctx.beginPath();
          ctx.arc(x, y, 25, 0, TAU);
          ctx.fill();
          ctx.fillStyle = radialGradient(ctx, x, y, 2, 21, [0, lighten(color, 0.5), 0.6, color, 1, darken(color, 0.4)]);
          ctx.beginPath();
          ctx.arc(x, y, 20, 0, TAU);
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = rgba(lighten(color, 0.4), 0.9);
          ctx.beginPath();
          ctx.arc(x, y, 25, 0, TAU);
          ctx.stroke();
          flame(ctx, x, y + 12, 26, { body: color, foot: mix(color, HERO.ember, 0.4), halo: 0.5 });
          glow(ctx, x, y, 230, color, 0.42);
        }
        // away from the sockets the undercroft is dark
        ctx.fillStyle = radialGradient(ctx, RING_X, RING_Y, 330, 800, [
          0,
          rgba(HOLLOW.dark, 0),
          1,
          rgba(darken(HOLLOW.dark, 0.3), 0.9),
        ]);
        ctx.fillRect(0, 0, width, height);
        flecks(ctx, rng, 70, 250, 60, 700, 540, lighten(HERO.gold, 0.3), 0.45, 0.6, 1.8);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // Nearest: the sill we stand on, and the dark closing in at the corners.
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        const deep = darken(HOLLOW.dark, 0.25);
        ctx.fillStyle = radialGradient(ctx, 600, 360, 430, 760, [
          0,
          rgba(deep, 0),
          0.6,
          rgba(deep, 0.6),
          1,
          rgba(deep, 0.95),
        ]);
        ctx.fillRect(0, 0, width, height);
        wash(ctx, 0, 600, width, 75, [0, rgba(deep, 0), 0.7, rgba(deep, 0.9), 1, deep]);
        ctx.fillStyle = rgba(GLIMMERDEEP.light, 0.06);
        ctx.fillRect(0, 640, width, 2);
        finish(ctx, width, height, rng, 0.4);
      },
    },
  ],
});
