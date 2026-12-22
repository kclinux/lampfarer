// bramble. Gloam-bramble: a view of puzzle-core's bramble record. A Kindle shot burns it
// (puzzle-core decides; a permanent one is saved by the kernel). Standing: dark wood taken by the Gloam,
// lit edge upper left, bone thorn tips, Gloam in the cracks; it sways a little. Burned: scorch on the floor. The burn itself
// is a short fire and a puff of ash.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
import { Sprites } from '../../gfx/sprites.js';
import { TAU } from '../../core/mathx.js';
import { sfx, fx, frozenArgs, drawSprite, regionId, toward } from './_common.js';

defineSprite(
  'obj:bramble',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, permanent: number }>} */ ({
    width: 52,
    height: 56,
    anchorX: 26,
    anchorY: 36,
    paint(ctx, width, height, args, rng) {
      // A plant the Gloam has taken: dark wood lit from the upper left like every solid thing (the paint
      // rules at the top of src/gfx/paint.js), pale bone thorn tips, and Gloam in its cracks. The Gloam
      // itself (the damp at the foot, the cracks) keeps no core, no edge and no glow; nothing glows.
      const hollow = Palette.region('hollow'),
        palette = Palette.region(args.region);
      const gloam = Paint.darken(hollow.alternate, 0.7),
        damp = Paint.mix(hollow.alternate, hollow.accent, 0.4);
      const wood = Paint.darken(Paint.mix(palette.dark, hollow.alternate, 0.35), 0.15),
        lit = Paint.lighten(wood, 0.45),
        line = Paint.outlineOf(wood);
      const bone = Palette.ui.parchment,
        boneLine = Paint.darken(Palette.ui.parchmentDark, 0.45);
      const flat = { outline: false, shade: 0, highlight: 0 };
      Paint.shadow(ctx, 29, 40, 22, 9, 0.5);
      // the Gloam damp the plant stands in (no edge)
      Paint.blob(ctx, 26, 40, 21, 9, Paint.rgba(gloam, 0.6), flat);
      const count = args.permanent ? 7 : 5;
      /** @type {number[][]} each stem's curve: x0, y0, control x, control y, x1, y1 */
      const stems = [];
      for (let k = 0; k < count; k++) {
        const x0 = 14 + rng.next() * 24,
          x1 = 6 + (k + 0.5) * (40 / count) + (rng.next() - 0.5) * 6,
          y1 = 6 + rng.next() * 14;
        const cx = (x0 + x1) / 2 + (rng.next() - 0.5) * 14,
          cy = 26 + (rng.next() - 0.5) * 6;
        stems.push([x0, 41, cx, cy, x1, y1]);
      }
      ctx.lineCap = 'round';
      /**
       * Strokes every stem once.
       * @param {number} lineWidth the line width
       * @param {string} color the color
       * @param {number} dx shift right, px
       * @param {number} dy shift down, px
       */
      const pass = (lineWidth, color, dx, dy) => {
        ctx.lineWidth = lineWidth;
        ctx.strokeStyle = color;
        for (const stem of stems) {
          ctx.beginPath();
          ctx.moveTo(stem[0] + dx, stem[1] + dy);
          ctx.quadraticCurveTo(stem[2] + dx, stem[3] + dy, stem[4] + dx, stem[5] + dy);
          ctx.stroke();
        }
      };
      pass(args.permanent ? 9 : 8, line, 0, 0); // outline
      pass(args.permanent ? 6 : 5, wood, 0, 0); // body
      pass(1.5, lit, -1.2, -1.2); // the lit edge, upper left
      pass(1.2, gloam, 1.4, 1.2); // Gloam in the cracks, lower right
      ctx.lineCap = 'butt';
      // thorns: pale bone points along each stem and at its tip
      for (const stem of stems) {
        for (let j = 1; j <= 3; j++) {
          const fraction = j / 3.3,
            rest = 1 - fraction;
          const x = rest * rest * stem[0] + 2 * rest * fraction * stem[2] + fraction * fraction * stem[4],
            y = rest * rest * stem[1] + 2 * rest * fraction * stem[3] + fraction * fraction * stem[5];
          const tangentX = 2 * rest * (stem[2] - stem[0]) + 2 * fraction * (stem[4] - stem[2]),
            tangentY = 2 * rest * (stem[3] - stem[1]) + 2 * fraction * (stem[5] - stem[3]),
            len = Math.hypot(tangentX, tangentY) || 1;
          const side = j % 2 ? 1 : -1,
            normalX = (-tangentY / len) * side,
            normalY = (tangentX / len) * side;
          ctx.beginPath();
          ctx.moveTo(x + (tangentX / len) * 2.2, y + (tangentY / len) * 2.2);
          ctx.lineTo(x + normalX * 5, y + normalY * 5);
          ctx.lineTo(x - (tangentX / len) * 2.2, y - (tangentY / len) * 2.2);
          ctx.closePath();
          ctx.fillStyle = bone;
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = boneLine;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(stem[4], stem[5], 1.8, 0, TAU);
        ctx.fillStyle = bone;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = boneLine;
        ctx.stroke();
      }
      // a damp lip of Gloam at the foot, upper-left side (soft, no edge)
      Paint.blob(ctx, 20, 37, 9, 3, Paint.rgba(damp, 0.35), flat);
      Paint.grain(ctx, 4, 4, width - 8, height - 8, rng, 1.5);
    },
  }),
);
defineSprite(
  'obj:scorch',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string }>} */ ({
    width: 44,
    height: 32,
    paint(ctx, width, height, args, rng) {
      const color = Paint.darken(Palette.region(args.region).dark, 0.2);
      for (let k = 0; k < 8; k++) {
        Paint.blob(ctx, 8 + rng.next() * 28, 8 + rng.next() * 16, 5 + rng.next() * 4, 3 + rng.next() * 3, color, {
          outline: false,
          shade: 0,
          highlight: 0,
        });
      }
      ctx.globalCompositeOperation = 'destination-in';
      Paint.shadow(ctx, 22, 16, 22, 16, 1);
      ctx.globalCompositeOperation = 'source-over';
    },
  }),
);

/** @typedef {{ sprite: Readonly<{ region: string, permanent: number }>, scorch: Readonly<{ region: string }>, burn: number }} BrambleData a bramble's own state, in bramble.data */
defineObject(
  'bramble',
  /** @satisfies {import('../objects.js').ObjectDefinition<BrambleData, import('../puzzle-core.js').BrambleRecord>} */ ({
    init(bramble) {
      const region = regionId(bramble);
      bramble.shadow = 18;
      bramble.shadowY = 10;
      bramble.data = {
        sprite: frozenArgs('br|' + region + '|' + (bramble.params.permanent ? 1 : 0), {
          region,
          permanent: bramble.params.permanent ? 1 : 0,
        }),
        scorch: frozenArgs('sc|' + region, { region }),
        burn: bramble.record && bramble.record.burned ? 1 : 0,
      };
    },
    update(bramble, room, dt) {
      const burned = !!bramble.record && bramble.record.burned;
      bramble.data.burn = toward(bramble.data.burn, burned ? 1 : 0, burned ? 2.5 : 100, dt);
      bramble.shadow = bramble.data.burn < 0.6 ? 18 : 0;
    },
    drawDecal(ctx, bramble) {
      if (bramble.data.burn > 0.3) {
        drawSprite(
          ctx,
          bramble.data.scorch,
          'obj:scorch',
          bramble.rx,
          bramble.ry + 6,
          Math.min(1, bramble.data.burn * 1.4),
        );
      }
    },
    draw(ctx, bramble) {
      const opened = bramble.data.burn;
      if (opened >= 1) return;
      const sway = Math.sin(Renderer.time * 1.4 + bramble.tileX * 0.9) * 0.025 * (1 - opened);
      if (opened <= 0 && sway === 0) drawSprite(ctx, bramble.data.sprite, 'obj:bramble', bramble.rx, bramble.ry);
      else {
        Sprites.drawTransformed(
          ctx,
          Sprites.get('obj:bramble', bramble.data.sprite),
          bramble.rx,
          bramble.ry + opened * 8,
          sway,
          1 - opened * 0.3,
          1 - opened * 0.6,
          1 - opened,
        );
      }
    },
    onPuzzle(bramble, room, event) {
      if (event.type !== 'bramble') return;
      sfx('bramble_burn', bramble);
      fx('bramble_burn', bramble.x, bramble.y - 8);
      fx('flame_burst', bramble.x, bramble.y - 10);
      fx('smoke', bramble.x, bramble.y - 14);
    },
  }),
);
