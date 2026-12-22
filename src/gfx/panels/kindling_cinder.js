// Panel `kindling_cinder`: the Bellows-King's great furnace, gone quiet. The bellows sag, the coals
// are going gray, and the Kindling of Cinder rises red-gold over the anvil; a broad shape stands in its
// light for a moment: Ewart, at his own forge (STORY 3.6, 6, 11.6). Pan: down from the furnace mouth to the anvil.
import { definePanel } from '../../core/registry.js';
import {
  CINDERFORGE,
  HEARTHGLADE,
  HERO,
  CINDER,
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
  dabs,
  ember,
  spirit,
  blocks,
  flecks,
  smoke,
  finish,
} from './_kit.js';
import { Paint } from '../paint.js';

const IRON = mix(CINDERFORGE.dark, HEARTHGLADE.alternate, 0.35);

/**
 * A hanging chain of oval links, alternately face on and edge on.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} x its x
 * @param {number} y0 top y
 * @param {number} y1 bottom y
 * @param {number} size a link's size
 * @param {string} color its color
 */
function chain(ctx, x, y0, y1, size, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = size * 0.3;
  for (let y = y0, i = 0; y < y1; y += size * 1.1, i++) {
    ctx.beginPath();
    ctx.ellipse(x, y, i % 2 ? size * 0.22 : size * 0.42, size * 0.75, 0, 0, TAU);
    ctx.stroke();
  }
}

definePanel('kindling_cinder', {
  layers: [
    // The forge hall and the furnace: a mouth as big as a house, its fire nearly out.
    {
      depth: 0,
      paint(ctx, width, height, rng) {
        const wall = mix(CINDERFORGE.base, CINDERFORGE.dark, 0.35);
        wash(ctx, 0, 0, width, height, [
          0,
          darken(wall, 0.45),
          0.5,
          wall,
          0.68,
          mix(wall, CINDERFORGE.midtone, 0.3),
          1,
          darken(wall, 0.3),
        ]);
        blocks(ctx, rng, 0, 0, width, 470, wall, 34, 0.4);
        // the furnace: a stone breast, a hood going up out of sight, an arched mouth
        const stone = mix(CINDERFORGE.midtone, CINDERFORGE.base, 0.45);
        const stoneStops = [0, lighten(stone, 0.1), 0.5, stone, 1, darken(stone, 0.4)];
        ctx.fillStyle = linearGradient(ctx, 330, 0, 870, 0, stoneStops);
        ctx.beginPath();
        ctx.moveTo(300, 470);
        ctx.lineTo(330, 150);
        ctx.lineTo(450, 0);
        ctx.lineTo(750, 0);
        ctx.lineTo(870, 150);
        ctx.lineTo(900, 470);
        ctx.closePath();
        ctx.fill();
        ctx.save();
        ctx.clip();
        blocks(ctx, rng, 290, 0, 620, 470, stone, 26, 0.5);
        ctx.restore();
        ctx.lineWidth = 2;
        ctx.strokeStyle = darken(stone, 0.6);
        ctx.stroke();
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(450, 470);
        ctx.lineTo(450, 310);
        ctx.arc(600, 310, 150, Math.PI, 0);
        ctx.lineTo(750, 470);
        ctx.closePath();
        ctx.fillStyle = linearGradient(ctx, 0, 160, 0, 470, [
          0,
          darken(CINDERFORGE.dark, 0.3),
          0.6,
          mix(CINDERFORGE.dark, CINDERFORGE.midtone, 0.4),
          1,
          mix(CINDERFORGE.midtone, HERO.ember, 0.35),
        ]);
        ctx.fill();
        ctx.clip();
        // the coals: mostly gray now, a few still red
        for (let i = 0; i < 150; i++) {
          const x = 455 + rng.next() * 290,
            y = 470 - rng.next() * rng.next() * 90,
            radius = 5 + rng.next() * 9,
            hot = rng.chance(0.3);
          ctx.fillStyle = hot
            ? mix(HERO.ember, CINDERFORGE.midtone, 0.3 + rng.next() * 0.4)
            : mix(CINDERFORGE.dark, CINDERFORGE.alternate, rng.next() * 0.5);
          ctx.beginPath();
          ctx.ellipse(x, y, radius, radius * 0.7, rng.next() * 3, 0, TAU);
          ctx.fill();
        }
        glow(ctx, 600, 470, 240, HERO.ember, 0.35);
        ctx.restore();
        ctx.beginPath();
        ctx.moveTo(450, 470);
        ctx.lineTo(450, 310);
        ctx.arc(600, 310, 150, Math.PI, 0);
        ctx.lineTo(750, 470);
        ctx.lineWidth = 22;
        ctx.strokeStyle = darken(stone, 0.25);
        ctx.stroke();
        ctx.lineWidth = 3;
        ctx.strokeStyle = lighten(stone, 0.2);
        ctx.stroke();
        smoke(ctx, rng, 560, 330, 200, mix(CINDERFORGE.alternate, CINDERFORGE.base, 0.5), 0.3);
        smoke(ctx, rng, 650, 350, 170, mix(CINDERFORGE.alternate, CINDERFORGE.base, 0.5), 0.25);
        const groundStops = [0, mix(CINDERFORGE.base, CINDERFORGE.midtone, 0.3), 1, darken(CINDERFORGE.dark, 0.1)];
        wash(ctx, 0, 470, width, height - 470, groundStops);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // The bellows, sagging on their frame; the quench trough and the tool rack; chains from the roof.
    {
      depth: 0.45,
      paint(ctx, width, height, rng) {
        const wood = mix(CINDERFORGE.alternate, CINDERFORGE.base, 0.5),
          hide = mix(CINDERFORGE.midtone, CINDERFORGE.light, 0.2),
          floor = mix(CINDERFORGE.base, CINDERFORGE.dark, 0.3);
        const floorStops = [0, mix(floor, CINDERFORGE.midtone, 0.3), 0.3, floor, 1, darken(CINDERFORGE.dark, 0.2)];
        wash(ctx, 0, 492, width, height - 492, floorStops);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 492, width, height - 492);
        ctx.clip();
        blocks(ctx, rng, 0, 492, width, 190, floor, 30, 0.3);
        ctx.restore();
        // bellows: nozzle toward the furnace, top board fallen, the leather in slack folds
        Paint.shadow(ctx, 230, 506, 210, 16, 0.5);
        Paint.poly(ctx, [60, 500, 400, 500, 432, 478, 400, 462, 60, 440], darken(wood, 0.2), {
          lineWidth: 1.6,
          shade: 0.3,
          highlight: 0.15,
        });
        ctx.fillStyle = linearGradient(ctx, 0, 360, 0, 470, [0, lighten(hide, 0.1), 1, darken(hide, 0.45)]);
        ctx.beginPath();
        ctx.moveTo(64, 442);
        ctx.quadraticCurveTo(120, 350, 200, 384);
        ctx.quadraticCurveTo(290, 412, 398, 458);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = rgba(darken(hide, 0.6), 0.7);
        ctx.lineWidth = 2;
        for (let i = 0; i < 7; i++) {
          const along = i / 7;
          ctx.beginPath();
          ctx.moveTo(84 + along * 290, 440 + along * 16);
          ctx.quadraticCurveTo(110 + along * 250, 400 + along * 40, 96 + along * 250 + 30, 372 + along * 70);
          ctx.stroke();
        }
        Paint.poly(ctx, [50, 392, 250, 372, 410, 448, 404, 462, 246, 392, 58, 410], wood, {
          lineWidth: 1.6,
          shade: 0.3,
          highlight: 0.2,
        });
        Paint.poly(ctx, [400, 456, 470, 470, 470, 484, 402, 490], IRON, { lineWidth: 1.4, shade: 0.3, highlight: 0.2 });
        // the lever that worked them, hanging loose
        ctx.strokeStyle = darken(wood, 0.3);
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(40, 150);
        ctx.lineTo(330, 250);
        ctx.stroke();
        ctx.lineCap = 'butt';
        chain(ctx, 300, 250, 372, 12, IRON);
        chain(ctx, 70, 0, 160, 12, IRON);
        // right: trough, rack of hammers and tongs
        Paint.poly(ctx, [850, 470, 1050, 470, 1036, 520, 864, 520], mix(CINDERFORGE.alternate, CINDERFORGE.dark, 0.5), {
          lineWidth: 1.6,
          shade: 0.3,
          highlight: 0.15,
        });
        ctx.fillStyle = rgba(mix(HEARTHGLADE.alternate, CINDERFORGE.dark, 0.5), 0.9);
        ctx.fillRect(858, 472, 184, 7);
        ctx.fillStyle = darken(wood, 0.25);
        ctx.fillRect(930, 250, 220, 12);
        for (let i = 0; i < 6; i++) {
          const x = 948 + i * 36,
            len = 70 + rng.next() * 60;
          ctx.fillStyle = darken(wood, 0.1);
          ctx.fillRect(x - 3, 262, 6, len);
          ctx.fillStyle = IRON;
          if (i % 2) ctx.fillRect(x - 13, 262 + len, 26, 18);
          else {
            ctx.fillRect(x - 6, 262 + len, 3, 34);
            ctx.fillRect(x + 3, 262 + len, 3, 34);
          }
        }
        chain(ctx, 1120, 0, 200, 12, IRON);
        glow(ctx, 600, 480, 420, HERO.ember, 0.16);
        mist(ctx, 0, height - 170, width, 170, darken(CINDERFORGE.dark, 0.2), 0.6);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // The anvil, and over it the Kindling; Ewart's shape behind, where he always stood.
    {
      depth: 0.75,
      paint(ctx, width, height, rng) {
        spirit(ctx, 600, 548, 300, mix(CINDER, HERO.gold, 0.4), 0.5, 1.5);
        rays(ctx, rng, 600, 262, 30, 420, 18, CINDER, 0.1);
        // anvil on its block
        Paint.shadow(ctx, 604, 560, 130, 14, 0.55);
        Paint.poly(ctx, [548, 500, 652, 500, 664, 560, 536, 560], mix(CINDERFORGE.alternate, CINDERFORGE.dark, 0.45), {
          lineWidth: 1.6,
          shade: 0.35,
          highlight: 0.15,
        });
        Paint.poly(
          ctx,
          [470, 428, 522, 440, 700, 440, 712, 428, 700, 462, 650, 470, 640, 500, 560, 500, 552, 470, 522, 462],
          IRON,
          { lineWidth: 1.8, shade: 0.4, highlight: 0.2 },
        );
        ctx.fillStyle = linearGradient(ctx, 470, 0, 712, 0, [
          0,
          rgba(CINDER, 0.2),
          0.5,
          rgba(lighten(CINDER, 0.3), 0.95),
          1,
          rgba(CINDER, 0.2),
        ]);
        ctx.fillRect(474, 428, 236, 5);
        glow(ctx, 600, 430, 190, CINDER, 0.4);
        ember(ctx, rng, 600, 282, 48, CINDER, 130);
        glow(ctx, 600, 260, 280, CINDER, 0.3);
        flecks(ctx, rng, 80, 400, 80, 400, 400, lighten(CINDER, 0.4), 0.7, 0.7, 2.2);
        mist(ctx, 0, height - 110, width, 110, darken(CINDERFORGE.dark, 0.2), 0.75);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // Nearest: a hook on its chain, a hammer left where it lay, dark.
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        const deep = darken(CINDERFORGE.dark, 0.15);
        chain(ctx, 1050, 0, 250, 20, deep);
        ctx.strokeStyle = deep;
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(1050, 250);
        ctx.lineTo(1050, 286);
        ctx.arc(1030, 290, 20, 0, Math.PI * 0.95);
        ctx.stroke();
        ctx.lineCap = 'butt';
        chain(ctx, 170, 0, 150, 18, deep);
        wash(ctx, 0, 604, width, 71, [0, rgba(deep, 0), 0.6, rgba(deep, 0.95), 1, deep]);
        ctx.fillStyle = deep;
        ctx.beginPath();
        ctx.moveTo(-10, 600);
        ctx.lineTo(120, 560);
        ctx.lineTo(240, 610);
        ctx.lineTo(260, 690);
        ctx.lineTo(-10, 690);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(1210, 590);
        ctx.lineTo(1100, 574);
        ctx.lineTo(980, 630);
        ctx.lineTo(960, 690);
        ctx.lineTo(1210, 690);
        ctx.closePath();
        ctx.fill();
        dabs(ctx, rng, 30, 0, 640, width, 30, rgba(CINDERFORGE.midtone, 0.15), { len: 30, width: 1.6, jitter: 0.05 });
        finish(ctx, width, height, rng, 0.4);
      },
    },
  ],
});
