// switch. A crystal on a pedestal: a view of puzzle-core's switch record. A hero shot or a beam
// flips it (puzzle-core decides). Off: a dull, clouded crystal. On: clear and glowing in the group
// color, with a light. The pedestal carries the group's glyph. A timed crystal wears a brass ring
// round its foot that runs down while it is on, and ticks each second.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
import { TAU } from '../../core/mathx.js';
import {
  sfx,
  fx,
  frozenArgs,
  drawSprite,
  drawGlyph,
  glyphArgs,
  groupStyle,
  regionId,
  makeLight,
  ring,
} from './_common.js';

defineSprite(
  'obj:switch',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, on: number, timed: number, color: string }>} */ ({
    width: 40,
    height: 60,
    anchorX: 20,
    anchorY: 44,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        stone = Paint.mix(palette.alternate, palette.midtone, 0.25);
      // pedestal
      Paint.poly(ctx, [7, 40, 33, 40, 30, 56, 10, 56], Paint.darken(stone, 0.1));
      Paint.blob(ctx, 20, 40, 14, 5, Paint.mix(stone, palette.light, 0.2), { shade: 0.15 });
      if (args.timed) {
        ctx.beginPath();
        ctx.ellipse(20, 52, 12, 3.5, 0, 0, TAU);
        ctx.lineWidth = 2;
        ctx.strokeStyle = Paint.mix(palette.alternate, palette.light, 0.5);
        ctx.stroke();
      }
      // the crystal: a tall faceted shard
      const color = args.on ? args.color : Paint.mix(args.color, palette.dark, 0.55);
      Paint.poly(ctx, [20, 6, 28, 20, 25, 40, 15, 40, 12, 20], color, {
        shade: 0.35,
        highlight: args.on ? 0.45 : 0.15,
      });
      ctx.beginPath();
      ctx.moveTo(20, 6);
      ctx.lineTo(20, 40);
      ctx.lineWidth = 1;
      ctx.strokeStyle = Paint.rgba(Paint.lighten(color, 0.5), args.on ? 0.8 : 0.35);
      ctx.stroke();
      if (!args.on) {
        ctx.fillStyle = Paint.rgba(palette.dark, 0.25);
        ctx.beginPath();
        ctx.moveTo(14, 26);
        ctx.lineTo(26, 24);
        ctx.lineTo(25, 32);
        ctx.lineTo(15, 33);
        ctx.closePath();
        ctx.fill();
      }
      Paint.grain(ctx, 6, 38, 28, 20, rng, 1);
    },
  }),
);

/** @typedef {import('./_common.js').GlyphArgs} GlyphArgs */
/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ off: Readonly<{ region: string, color: string, on: number, timed: number }>, on: Readonly<{ region: string, color: string, on: number, timed: number }>, glyph: GlyphArgs, glyphOff: GlyphArgs, glyphGlow: GlyphArgs, litLight: Light, dimLight: Light, flash: number, color: string, ink: string, brass: string }} SwitchData a switch's own state, in crystal.data */
defineObject(
  'switch',
  /** @satisfies {import('../objects.js').ObjectDefinition<SwitchData, import('../puzzle-core.js').SwitchRecord>} */ ({
    init(crystal) {
      const region = regionId(crystal),
        style = groupStyle(crystal.params.group),
        palette = Palette.region(region),
        timed = crystal.params.mode === 'timed' ? 1 : 0;
      crystal.shadow = 14;
      crystal.shadowY = 12;
      crystal.data = {
        off: frozenArgs('sw|' + region + '|' + style.color + '|0|' + timed, {
          region,
          color: style.color,
          on: 0,
          timed,
        }),
        on: frozenArgs('sw|' + region + '|' + style.color + '|1|' + timed, {
          region,
          color: style.color,
          on: 1,
          timed,
        }),
        glyph: glyphArgs(crystal.params.group, 'lit', 4.5),
        glyphOff: glyphArgs(crystal.params.group, 'carved', 5, palette.alternate),
        glyphGlow: glyphArgs(crystal.params.group, 'glow', 5),
        litLight: makeLight(110, style.color, 0.85, 0.05),
        dimLight: makeLight(48, style.color, 0.3),
        flash: 0,
        color: style.color,
        ink: Palette.ui.ink,
        brass: Palette.ui.brassLight,
      };
    },
    update(crystal, room, dt) {
      const on = !!crystal.record && crystal.record.on;
      crystal.light = on ? crystal.data.litLight : crystal.data.dimLight;
      if (crystal.data.flash > 0) crystal.data.flash = Math.max(0, crystal.data.flash - dt * 4);
    },
    draw(ctx, crystal) {
      const on = !!crystal.record && crystal.record.on,
        data = crystal.data;
      drawSprite(ctx, on ? data.on : data.off, 'obj:switch', crystal.rx, crystal.ry);
      drawGlyph(ctx, on ? data.glyph : data.glyphOff, crystal.rx, crystal.ry + 5);
      if (crystal.record && crystal.record.mode === 'timed' && on && crystal.record.time > 0) {
        ring(ctx, crystal.rx, crystal.ry + 9, 12, crystal.record.left / crystal.record.time, data.brass, data.ink);
      }
    },
    drawGlow(ctx, crystal) {
      const on = !!crystal.record && crystal.record.on,
        data = crystal.data;
      const pulse = on ? 0.75 + 0.15 * Math.sin(Renderer.time * 3 + crystal.tileX) : 0.25;
      drawGlyph(ctx, data.glyphGlow, crystal.rx, crystal.ry + 5, 0.3 + (on ? 0.3 : 0));
      if (on || data.flash > 0) {
        drawGlyph(ctx, data.glyphGlow, crystal.rx, crystal.ry - 20, Math.min(1, pulse + data.flash));
      }
    },
    onPuzzle(crystal, room, event) {
      if (event.type === 'switch') {
        sfx(event.on ? 'switch_on' : 'switch_off', crystal);
        if (!event.on && crystal.record && crystal.record.mode === 'timed') sfx('timer_end', crystal);
        fx('switch_spark', crystal.x, crystal.y - 20);
        crystal.data.flash = 1;
      } else if (event.type === 'timer') sfx('timer_tick', crystal);
    },
  }),
);
