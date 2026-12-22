// rune. A floor glyph: a view of puzzle-core's rune record. Entering its tile flips it and its
// same-group neighbors (puzzle-core decides). Dark: a carved stone disc with the group's glyph cut
// in. Lit: the disc's ring and glyph burn in the group color, with a small light. Thin carved lines
// join each rune to its same-group neighbors, so the player can see which glyphs flip together.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
import { TAU } from '../../core/mathx.js';
import {
  TILE,
  sfx,
  fx,
  frozenArgs,
  drawSprite,
  drawGlyph,
  glyphArgs,
  groupStyle,
  regionId,
  makeLight,
} from './_common.js';

defineSprite(
  'obj:rune',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, on: number, color: string }>} */ ({
    width: 40,
    height: 40,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        stone = Paint.mix(palette.alternate, palette.midtone, 0.35);
      Paint.blob(ctx, 20, 20, 17, 17, stone, { shade: 0.15, highlight: 0.1 });
      ctx.beginPath();
      ctx.arc(20, 20, 13.5, 0, TAU);
      ctx.lineWidth = args.on ? 2.5 : 1.5;
      ctx.strokeStyle = args.on ? args.color : Paint.darken(stone, 0.45);
      ctx.stroke();
      for (let k = 0; k < 8; k++) {
        const angle = (k * Math.PI) / 4;
        ctx.beginPath();
        ctx.arc(20 + Math.cos(angle) * 15.5, 20 + Math.sin(angle) * 15.5, 1.1, 0, TAU);
        ctx.fillStyle = args.on ? Paint.lighten(args.color, 0.3) : Paint.darken(stone, 0.4);
        ctx.fill();
      }
      Paint.grain(ctx, 2, 2, 36, 36, rng, 0.8);
    },
  }),
);

/** @typedef {import('./_common.js').GlyphArgs} GlyphArgs */
/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ off: Readonly<{ region: string, color: string, on: number }>, on: Readonly<{ region: string, color: string, on: number }>, glyphOff: GlyphArgs, glyphOn: GlyphArgs, glyphGlow: GlyphArgs, litLight: Light, color: string, line: string, glow: number, east: boolean, south: boolean }} RuneData a rune's own state, in rune.data */
defineObject(
  'rune',
  /** @satisfies {import('../objects.js').ObjectDefinition<RuneData, import('../puzzle-core.js').RuneRecord>} */ ({
    init(rune, room) {
      const region = regionId(rune),
        style = groupStyle(rune.params.group),
        palette = Palette.region(region);
      rune.data = {
        off: frozenArgs('rn|' + region + '|' + style.color + '|0', { region, color: style.color, on: 0 }),
        on: frozenArgs('rn|' + region + '|' + style.color + '|1', { region, color: style.color, on: 1 }),
        glyphOff: glyphArgs(rune.params.group, 'carved', 7, palette.alternate),
        glyphOn: glyphArgs(rune.params.group, 'lit', 7),
        glyphGlow: glyphArgs(rune.params.group, 'glow', 7),
        litLight: makeLight(70, style.color, 0.6),
        color: style.color,
        line: Paint.darken(palette.alternate, 0.4),
        glow: 0,
        // neighbors of the same group to the east and south (each link drawn once)
        east: false,
        south: false,
      };
      const runes = room.byType('rune');
      for (let i = 0; i < runes.length; i++) {
        const neighbor = runes[i];
        if (neighbor === rune || neighbor.params.group !== rune.params.group) continue;
        if (neighbor.tileX === rune.tileX + 1 && neighbor.tileY === rune.tileY) rune.data.east = true;
        if (neighbor.tileX === rune.tileX && neighbor.tileY === rune.tileY + 1) rune.data.south = true;
      }
    },
    update(rune, room, dt) {
      const on = !!rune.record && rune.record.lit;
      rune.data.glow = on ? Math.min(1, rune.data.glow + dt * 6) : Math.max(0, rune.data.glow - dt * 6);
      rune.light = on ? rune.data.litLight : null;
    },
    drawDecal(ctx, rune) {
      const on = !!rune.record && rune.record.lit,
        data = rune.data;
      ctx.lineWidth = 3;
      ctx.strokeStyle = data.line;
      if (data.east) {
        ctx.beginPath();
        ctx.moveTo(rune.rx + 17, rune.ry);
        ctx.lineTo(rune.rx + TILE - 17, rune.ry);
        ctx.stroke();
      }
      if (data.south) {
        ctx.beginPath();
        ctx.moveTo(rune.rx, rune.ry + 17);
        ctx.lineTo(rune.rx, rune.ry + TILE - 17);
        ctx.stroke();
      }
      drawSprite(ctx, on ? data.on : data.off, 'obj:rune', rune.rx, rune.ry);
      drawGlyph(ctx, on ? data.glyphOn : data.glyphOff, rune.rx, rune.ry);
    },
    drawGlow(ctx, rune) {
      const data = rune.data;
      drawGlyph(
        ctx,
        data.glyphGlow,
        rune.rx,
        rune.ry,
        0.2 + data.glow * (0.55 + 0.1 * Math.sin(Renderer.time * 2.5 + rune.tileX + rune.tileY)),
      );
    },
    onPuzzle(rune, room, event) {
      if (event.type !== 'rune') return;
      sfx(event.lit ? 'rune_on' : 'rune_off', rune, 0, 0.8);
      if (event.lit) fx('rune_glow', rune.x, rune.y);
    },
  }),
);
