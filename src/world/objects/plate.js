// plate. A pressure plate: a view of puzzle-core's plate record. Flat on the floor (decal layer),
// with its group's glyph. Up: a raised slab with the glyph carved dark. Down: sunk, the glyph filled
// and glowing in the group color, with a small light.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { sfx, fx, frozenArgs, drawSprite, drawGlyph, glyphArgs, groupStyle, regionId, makeLight } from './_common.js';

defineSprite(
  'obj:plate',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, down: number, color: string }>} */ ({
    width: 40,
    height: 40,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        rim = Paint.mix(palette.alternate, palette.dark, 0.25),
        top = args.down ? Paint.darken(palette.alternate, 0.25) : Paint.mix(palette.alternate, palette.light, 0.15);
      Paint.shadow(ctx, 20, 22, 18, 17, 0.3);
      Paint.roundedRect(ctx, 3, 3, 34, 34, 6);
      ctx.fillStyle = rim;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = Paint.outlineOf(rim);
      ctx.stroke();
      const inset = args.down ? 7 : 5;
      Paint.roundedRect(ctx, inset, inset - (args.down ? 0 : 1.5), 40 - inset * 2, 40 - inset * 2, 4);
      ctx.fillStyle = top;
      ctx.fill();
      if (!args.down) {
        ctx.strokeStyle = Paint.lighten(top, 0.3);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(inset + 3, inset + 1);
        ctx.lineTo(40 - inset - 3, inset + 1);
        ctx.stroke();
      }
      // a ring of the group color round the slab: which group this plate feeds, even when up
      Paint.roundedRect(ctx, 3, 3, 34, 34, 6);
      ctx.lineWidth = 2;
      ctx.strokeStyle = Paint.rgba(args.color, args.down ? 0.95 : 0.55);
      ctx.stroke();
      Paint.grain(ctx, 3, 3, 34, 34, rng, 0.8);
    },
  }),
);

/** @typedef {import('./_common.js').GlyphArgs} GlyphArgs */
/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ up: Readonly<{ region: string, color: string, down: number }>, down: Readonly<{ region: string, color: string, down: number }>, glyphOff: GlyphArgs, glyphOn: GlyphArgs, glyphGlow: GlyphArgs, press: number, lit: Light, dim: Light }} PlateData a plate's own state, in plate.data */
defineObject(
  'plate',
  /** @satisfies {import('../objects.js').ObjectDefinition<PlateData, import('../puzzle-core.js').PlateRecord>} */ ({
    init(plate) {
      const region = regionId(plate),
        style = groupStyle(plate.params.group),
        palette = Palette.region(region);
      plate.data = {
        up: frozenArgs('pl|' + region + '|' + style.color + '|0', { region, color: style.color, down: 0 }),
        down: frozenArgs('pl|' + region + '|' + style.color + '|1', { region, color: style.color, down: 1 }),
        glyphOff: glyphArgs(plate.params.group, 'carved', 8, palette.alternate),
        glyphOn: glyphArgs(plate.params.group, 'lit', 8),
        glyphGlow: glyphArgs(plate.params.group, 'glow', 7),
        press: 0,
        // a dim light of its own when up, so a plate reads in a dark room; a strong one when down
        lit: makeLight(70, style.color, 0.55),
        dim: makeLight(44, style.color, 0.22),
      };
      plate.light = null;
    },
    update(plate, room, dt) {
      const on = !!plate.record && plate.record.on;
      plate.data.press = on ? Math.min(1, plate.data.press + dt * 10) : Math.max(0, plate.data.press - dt * 10);
      plate.light = on ? plate.data.lit : plate.data.dim;
    },
    drawDecal(ctx, plate) {
      const on = !!plate.record && plate.record.on,
        data = plate.data;
      drawSprite(ctx, on ? data.down : data.up, 'obj:plate', plate.rx, plate.ry);
      drawGlyph(ctx, on ? data.glyphOn : data.glyphOff, plate.rx, plate.ry + (on ? 0.5 : -0.5));
    },
    // The glyph in the glow layer: faint when up, strong when down. The darkness never hides it.
    drawGlow(ctx, plate) {
      drawGlyph(ctx, plate.data.glyphGlow, plate.rx, plate.ry, 0.34 + plate.data.press * 0.5);
    },
    onPuzzle(plate, room, event) {
      if (event.type !== 'plate') return;
      sfx(event.on ? 'plate_down' : 'plate_up', plate);
      if (event.on) fx('plate_click', plate.x, plate.y);
    },
  }),
);
