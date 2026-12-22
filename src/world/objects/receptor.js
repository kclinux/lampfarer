// receptor. A view of puzzle-core's receptor record: a carved stone eye set in a frame, its lid
// shut when dark. A beam on it opens the eye, which fills with the group color and lights the
// frame. The frame carries the group's glyph above the eye.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
import { sfx, fx, frozenArgs, drawSprite, drawGlyph, glyphArgs, groupStyle, regionId, makeLight } from './_common.js';

defineSprite(
  'obj:receptor',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, on: number, color: string }>} */ ({
    width: 44,
    height: 52,
    anchorX: 22,
    anchorY: 32,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        stone = Paint.mix(palette.alternate, palette.light, 0.1);
      Paint.poly(ctx, [5, 14, 39, 14, 37, 50, 7, 50], Paint.darken(stone, 0.12));
      Paint.roundedRect(ctx, 4, 4, 36, 30, 8);
      ctx.fillStyle = stone;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = Paint.outlineOf(stone);
      ctx.stroke();
      // the eye: almond socket
      ctx.beginPath();
      ctx.moveTo(8, 20);
      ctx.quadraticCurveTo(22, 8, 36, 20);
      ctx.quadraticCurveTo(22, 32, 8, 20);
      ctx.closePath();
      ctx.fillStyle = Paint.darken(stone, 0.6);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = args.color;
      ctx.stroke();
      if (args.on) {
        Paint.blob(ctx, 22, 20, 8, 8, args.color, { shade: 0.2, highlight: 0.5, lineWidth: 1.5 });
        Paint.blob(ctx, 22, 20, 3, 3, Paint.lighten(args.color, 0.7), { outline: false, shade: 0, highlight: 0 });
      } else {
        // the shut lid
        ctx.beginPath();
        ctx.moveTo(10, 20);
        ctx.quadraticCurveTo(22, 13, 34, 20);
        ctx.quadraticCurveTo(22, 23, 10, 20);
        ctx.closePath();
        ctx.fillStyle = Paint.mix(stone, palette.dark, 0.25);
        ctx.fill();
      }
      Paint.grain(ctx, 4, 4, 36, 46, rng, 1);
    },
  }),
);

/** @typedef {import('./_common.js').GlyphArgs} GlyphArgs */
/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ off: Readonly<{ region: string, color: string, on: number }>, on: Readonly<{ region: string, color: string, on: number }>, glyph: GlyphArgs, glyphGlow: GlyphArgs, litLight: Light, dimLight: Light, color: string, flash: number }} ReceptorData a receptor's own state, in receptor.data */
defineObject(
  'receptor',
  /** @satisfies {import('../objects.js').ObjectDefinition<ReceptorData, import('../puzzle-core.js').ReceptorRecord>} */ ({
    init(receptor) {
      const region = regionId(receptor),
        style = groupStyle(receptor.params.group);
      receptor.shadow = 16;
      receptor.shadowY = 12;
      receptor.data = {
        off: frozenArgs('rc|' + region + '|' + style.color + '|0', { region, color: style.color, on: 0 }),
        on: frozenArgs('rc|' + region + '|' + style.color + '|1', { region, color: style.color, on: 1 }),
        glyph: glyphArgs(receptor.params.group, 'lit', 4.5),
        glyphGlow: glyphArgs(receptor.params.group, 'glow', 5),
        litLight: makeLight(110, style.color, 0.85),
        dimLight: makeLight(46, style.color, 0.3),
        color: style.color,
        flash: 0,
      };
    },
    update(receptor, room, dt) {
      receptor.light = receptor.record && receptor.record.on ? receptor.data.litLight : receptor.data.dimLight;
      if (receptor.data.flash > 0) receptor.data.flash = Math.max(0, receptor.data.flash - dt * 3);
    },
    draw(ctx, receptor) {
      const on = !!receptor.record && receptor.record.on;
      drawSprite(ctx, on ? receptor.data.on : receptor.data.off, 'obj:receptor', receptor.rx, receptor.ry);
      drawGlyph(ctx, receptor.data.glyph, receptor.rx, receptor.ry - 23);
    },
    drawGlow(ctx, receptor) {
      const on = !!receptor.record && receptor.record.on;
      drawGlyph(ctx, receptor.data.glyphGlow, receptor.rx, receptor.ry - 23, on ? 0.7 : 0.35);
      if (on || receptor.data.flash > 0) {
        Paint.glow(
          ctx,
          receptor.rx,
          receptor.ry - 12,
          34,
          receptor.data.color,
          Math.min(1, 0.6 + 0.15 * Math.sin(Renderer.time * 5) + receptor.data.flash),
        );
      }
    },
    onPuzzle(receptor, room, event) {
      if (event.type !== 'receptor') return;
      sfx(event.on ? 'receptor_on' : 'receptor_off', receptor);
      if (event.on) {
        fx('beam_hit', receptor.x, receptor.y - 12);
        receptor.data.flash = 1;
      }
    },
  }),
);
