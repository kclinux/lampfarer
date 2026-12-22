// mirror. A view of puzzle-core's mirror record. A silvered pane on a swivel stand, standing on
// the tile's diagonal exactly as puzzle-core turns beams and Prism shots: '/' runs from lower left to
// upper right, '\' from upper left to lower right. The pane is drawn as a long bright bar so its
// slant reads at a glance. A mirror E can turn has a brass turning ring with two arrow notches; a
// fixed one is bolted down with four rivets and no ring. Turning animates a quarter turn.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Sprites } from '../../gfx/sprites.js';
import { Renderer } from '../../gfx/renderer.js';
import { TAU } from '../../core/mathx.js';
import { sfx, fx, frozenArgs, regionId, makeLight } from './_common.js';

const GLASS = Paint.lighten(Palette.resource('glass'), 0.5);

// The stand (does not turn). args: region, fixed
defineSprite(
  'obj:mirror_base',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, fixed: number }>} */ ({
    width: 44,
    height: 44,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        stone = Paint.mix(palette.alternate, palette.midtone, 0.3),
        brass = Paint.mix(palette.alternate, Palette.ui.brassLight, 0.55);
      Paint.blob(ctx, 22, 26, 17, 12, stone, { shade: 0.25 });
      if (args.fixed) {
        for (let k = 0; k < 4; k++) {
          const angle = (k * Math.PI) / 2 + Math.PI / 4;
          Paint.blob(ctx, 22 + Math.cos(angle) * 12, 26 + Math.sin(angle) * 8, 2.4, 2.4, Paint.darken(stone, 0.5), {
            shade: 0,
            highlight: 0,
            lineWidth: 1,
          });
        }
      } else {
        ctx.beginPath();
        ctx.ellipse(22, 26, 14, 9.5, 0, 0, TAU);
        ctx.lineWidth = 3;
        ctx.strokeStyle = brass;
        ctx.stroke();
        // two arrow notches on the ring: it turns
        ctx.fillStyle = Paint.lighten(brass, 0.3);
        ctx.beginPath();
        ctx.moveTo(36, 24);
        ctx.lineTo(39, 28);
        ctx.lineTo(33, 28);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(8, 28);
        ctx.lineTo(5, 24);
        ctx.lineTo(11, 24);
        ctx.closePath();
        ctx.fill();
      }
      Paint.grain(ctx, 4, 12, 36, 28, rng, 1);
    },
  }),
);
// The pane, drawn for '/' and rotated for '\' and for the turn. Centered.
defineSprite(
  'obj:mirror_pane',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string }>} */ ({
    width: 52,
    height: 52,
    paint(ctx, width, height, args) {
      const palette = Palette.region(args.region),
        frame = Paint.mix(palette.dark, palette.alternate, 0.5);
      ctx.save();
      ctx.translate(26, 26);
      ctx.rotate(-Math.PI / 4);
      Paint.roundedRect(ctx, -22, -5.5, 44, 11, 3);
      ctx.fillStyle = frame;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = Paint.outlineOf(frame);
      ctx.stroke();
      Paint.roundedRect(ctx, -19.5, -3.2, 39, 6.4, 2);
      ctx.fillStyle = GLASS;
      ctx.fill();
      ctx.fillStyle = Paint.lighten(GLASS, 0.6);
      ctx.fillRect(-17, -2.6, 30, 1.6);
      ctx.restore();
    },
  }),
);

/** @typedef {{ base: Readonly<{ region: string, fixed: number }>, pane: Readonly<{ region: string }>, rotation: number, glint: number }} MirrorData a mirror's own state, in mirror.data */
defineObject(
  'mirror',
  /** @satisfies {import('../objects.js').ObjectDefinition<MirrorData, import('../puzzle-core.js').MirrorRecord>} */ ({
    init(mirror) {
      const region = regionId(mirror),
        fixed = mirror.params.fixed === true;
      mirror.shadow = 16;
      mirror.shadowY = 10;
      mirror.data = {
        base: frozenArgs('mb|' + region + '|' + (fixed ? 1 : 0), { region, fixed: fixed ? 1 : 0 }),
        pane: frozenArgs('mp|' + region, { region }),
        rotation: 0,
        glint: 0,
      };
      mirror.light = makeLight(52, GLASS, 0.4);
      mirror.data.rotation = mirror.record && mirror.record.orientation === '\\' ? Math.PI / 2 : 0;
    },
    update(mirror, room, dt) {
      const want = mirror.record && mirror.record.orientation === '\\' ? Math.PI / 2 : 0,
        data = mirror.data;
      if (data.rotation !== want) {
        const step = dt * Math.PI * 2.5;
        data.rotation =
          Math.abs(want - data.rotation) <= step ? want : data.rotation + Math.sign(want - data.rotation) * step;
      }
      if (data.glint > 0) data.glint = Math.max(0, data.glint - dt * 3);
    },
    draw(ctx, mirror) {
      Sprites.draw(ctx, Sprites.get('obj:mirror_base', mirror.data.base), mirror.rx, mirror.ry);
      Sprites.drawTransformed(
        ctx,
        Sprites.get('obj:mirror_pane', mirror.data.pane),
        mirror.rx,
        mirror.ry - 6,
        mirror.data.rotation,
        1,
        1,
        1,
      );
    },
    drawGlow(ctx, mirror) {
      // a sheen that runs along the pane now and then, stronger just after a turn
      const sheen =
        0.25 +
        0.2 * Math.max(0, Math.sin(Renderer.time * 1.3 + mirror.tileX * 2.1 + mirror.tileY)) +
        mirror.data.glint * 0.6;
      Sprites.drawTransformed(
        ctx,
        Sprites.get('obj:mirror_pane', mirror.data.pane),
        mirror.rx,
        mirror.ry - 6,
        mirror.data.rotation,
        1,
        1,
        sheen,
      );
    },
    prompt(mirror) {
      return mirror.record && !mirror.record.fixed ? 'obj.prompt.turn' : null;
    },
    interact(mirror, room) {
      if (mirror.record && !mirror.record.fixed) room.act({ type: 'flip', x: mirror.tileX, y: mirror.tileY });
    },
    onPuzzle(mirror, room, event) {
      if (event.type !== 'mirror') return;
      sfx('mirror_turn', mirror);
      fx('mirror_glint', mirror.x, mirror.y - 6);
      mirror.data.glint = 1;
    },
  }),
);
