// gate. A view of puzzle-core's gate record. Closed: an iron portcullis in a stone frame with
// the group's glyph on a plaque above the bars. Open: the bars sink into a floor slot that still
// shows the glyph, so the player can see which group holds it open. The kernel's rule that a gate
// never closes on the hero or a block is puzzle-core's (it waits); the view only follows `open`.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Sprites } from '../../gfx/sprites.js';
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
  toward,
} from './_common.js';

// The frame and bars. args: region, color (group color), invert (inverted gate: the plaque is ringed twice).
defineSprite(
  'obj:gate',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, invert: number, color: string }>} */ ({
    width: 44,
    height: 56,
    anchorX: 22,
    anchorY: 36,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        stone = Paint.mix(palette.alternate, palette.midtone, 0.3),
        iron = Paint.mix(palette.dark, palette.alternate, 0.35);
      // posts
      Paint.poly(ctx, [2, 8, 9, 8, 9, 54, 2, 54], stone);
      Paint.poly(ctx, [35, 8, 42, 8, 42, 54, 35, 54], stone);
      // bars
      for (let k = 0; k < 4; k++) {
        const x = 11.5 + k * 6.5;
        ctx.fillStyle = Paint.outlineOf(iron);
        ctx.fillRect(x - 0.5, 12, 4, 42);
        ctx.fillStyle = iron;
        ctx.fillRect(x, 12, 3, 41);
        ctx.fillStyle = Paint.lighten(iron, 0.35);
        ctx.fillRect(x, 12, 1, 41);
        ctx.fillStyle = Paint.darken(iron, 0.2);
        ctx.beginPath();
        ctx.moveTo(x - 1, 53);
        ctx.lineTo(x + 4, 53);
        ctx.lineTo(x + 1.5, 56);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = iron;
      ctx.fillRect(9, 26, 26, 3);
      ctx.fillRect(9, 42, 26, 3);
      // lintel with the plaque
      Paint.poly(ctx, [0, 2, 44, 2, 44, 13, 0, 13], Paint.mix(stone, palette.light, 0.15));
      Paint.roundedRect(ctx, 13, 0, 18, 15, 4);
      ctx.fillStyle = Paint.darken(stone, 0.5);
      ctx.fill();
      ctx.lineWidth = args.invert ? 3 : 2;
      ctx.strokeStyle = args.color;
      ctx.stroke();
      Paint.grain(ctx, 0, 0, width, height, rng, 1);
    },
  }),
);
defineSprite(
  'obj:gate_slot',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, color: string }>} */ ({
    width: 40,
    height: 40,
    paint(ctx, width, height, args) {
      const palette = Palette.region(args.region),
        shade = Paint.darken(palette.alternate, 0.45);
      Paint.roundedRect(ctx, 4, 14, 32, 12, 3);
      ctx.fillStyle = shade;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = Paint.outlineOf(shade);
      ctx.stroke();
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = Paint.darken(shade, 0.4);
        ctx.fillRect(9 + k * 6.5, 17, 3, 6);
      }
      Paint.roundedRect(ctx, 4, 14, 32, 12, 3);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = Paint.rgba(args.color, 0.7);
      ctx.stroke();
    },
  }),
);

/** @typedef {import('./_common.js').GlyphArgs} GlyphArgs */
/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ sprite: Readonly<{ region: string, color: string, invert: number }>, slot: Readonly<{ region: string, color: string }>, glyphPlate: GlyphArgs, glyphOff: GlyphArgs, glyphGlow: GlyphArgs, opening: number, lit: Light }} GateData a gate's own state, in gate.data */
defineObject(
  'gate',
  /** @satisfies {import('../objects.js').ObjectDefinition<GateData, import('../puzzle-core.js').GateRecord>} */ ({
    init(gate) {
      const region = regionId(gate),
        style = groupStyle(gate.params.group),
        palette = Palette.region(region);
      gate.shadow = 0;
      gate.data = {
        sprite: frozenArgs('gt|' + region + '|' + style.color + '|' + (gate.params.invert ? 1 : 0), {
          region,
          color: style.color,
          invert: gate.params.invert ? 1 : 0,
        }),
        slot: frozenArgs('gs|' + region + '|' + style.color, { region, color: style.color }),
        glyphPlate: glyphArgs(gate.params.group, 'lit', 5),
        glyphOff: glyphArgs(gate.params.group, 'carved', 6, palette.alternate),
        glyphGlow: glyphArgs(gate.params.group, 'glow', 5),
        opening: gate.record && gate.record.open ? 1 : 0,
        lit: makeLight(60, style.color, 0.45),
      };
      gate.sortBias = 6;
    },
    update(gate, room, dt) {
      const open = !!gate.record && gate.record.open;
      gate.data.opening = toward(gate.data.opening, open ? 1 : 0, open ? 4 : 6, dt);
      gate.shadow = gate.data.opening < 0.9 ? 18 : 0;
      gate.light = open ? gate.data.lit : null;
    },
    drawDecal(ctx, gate) {
      if (gate.data.opening <= 0) return;
      drawSprite(ctx, gate.data.slot, 'obj:gate_slot', gate.rx, gate.ry);
      drawGlyph(ctx, gate.data.glyphOff, gate.rx, gate.ry + 0.5, gate.data.opening);
    },
    draw(ctx, gate) {
      const opened = gate.data.opening;
      if (opened >= 1) return;
      const sprite = Sprites.get('obj:gate', gate.data.sprite);
      // the bars sink: draw the sprite clipped to what is still above the floor
      if (opened <= 0) Sprites.draw(ctx, sprite, gate.rx, gate.ry);
      else {
        ctx.save();
        ctx.beginPath();
        ctx.rect(gate.rx - 24, gate.ry - 40, 48, 58);
        ctx.clip();
        Sprites.drawTransformed(ctx, sprite, gate.rx, gate.ry + opened * 40, 0, 1, 1, 1 - opened * 0.3);
        ctx.restore();
      }
      drawGlyph(ctx, gate.data.glyphPlate, gate.rx, gate.ry - 29 + opened * 40, 1 - opened);
    },
    drawGlow(ctx, gate) {
      const opened = gate.data.opening;
      drawGlyph(
        ctx,
        gate.data.glyphGlow,
        gate.rx,
        opened < 0.5 ? gate.ry - 29 : gate.ry,
        0.35 + 0.35 * Math.abs(opened - 0.5) * 2,
      );
    },
    onPuzzle(gate, room, event) {
      if (event.type !== 'gate') return;
      sfx(event.open ? 'gate_open' : 'gate_close', gate);
      fx('gate_dust', gate.x, gate.y + 14);
    },
  }),
);
