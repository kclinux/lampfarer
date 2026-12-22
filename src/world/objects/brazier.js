// brazier. A view of puzzle-core's brazier record. A Kindle shot lights it (puzzle-core decides).
// Unlit: a cold iron bowl of ash. Lit: the hero's own flame (Palette.hero: lit braziers are one of the
// three things allowed those golds), a warm light. The stand carries the group's glyph; an ordered
// brazier carries its place in the order as pips (1 to 4) on a plaque under the bowl, lit once it
// burns. A timed brazier wears a ring that runs down. A wrong one puts the group out: every brazier
// that goes out gives off smoke.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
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
  pips,
  PIP_GAP,
  ring,
  flame,
  flameGlow,
} from './_common.js';

defineSprite(
  'obj:brazier',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, lit: number, order: number, color: string }>} */ ({
    width: 44,
    height: 56,
    anchorX: 22,
    anchorY: 40,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        iron = Paint.mix(palette.dark, palette.alternate, 0.5),
        stone = Paint.mix(palette.alternate, palette.midtone, 0.3);
      // stand
      Paint.poly(ctx, [12, 30, 32, 30, 35, 54, 9, 54], stone);
      ctx.fillStyle = Paint.darken(stone, 0.3);
      ctx.fillRect(10, 50, 24, 2);
      // bowl
      Paint.poly(ctx, [3, 16, 41, 16, 35, 31, 9, 31], iron, { shade: 0.3 });
      Paint.blob(ctx, 22, 16, 19, 5, Paint.darken(iron, 0.35), { shade: 0, highlight: 0 });
      // coals: ash gray when cold, banked red when lit (the flame itself is drawn live)
      const coal = args.lit
        ? Paint.mix(Palette.hero.ember, palette.dark, 0.35)
        : Paint.mix(palette.light, palette.dark, 0.6);
      for (let k = 0; k < 5; k++) {
        Paint.blob(ctx, 12 + k * 5, 16 - (k % 2), 3.2, 2.2, coal, { outline: false, shade: 0.2, highlight: 0 });
      }
      // order plaque
      if (args.order) {
        Paint.roundedRect(ctx, 22 - ((args.order * PIP_GAP) / 2 + 4), 35.5, args.order * PIP_GAP + 8, 10, 3);
        ctx.fillStyle = Paint.darken(stone, 0.55);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = args.color;
        ctx.stroke();
      }
      Paint.grain(ctx, 2, 12, 40, 44, rng, 1);
    },
  }),
);

/** @typedef {import('./_common.js').GlyphArgs} GlyphArgs */
/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ cold: Readonly<{ region: string, color: string, lit: number, order: number }>, lit: Readonly<{ region: string, color: string, lit: number, order: number }>, glyphOff: GlyphArgs, glyphOn: GlyphArgs, glyphGlow: GlyphArgs, fire: Light, dim: Light, order: number, color: string, ink: string, bone: string, gold: string, ember: string, core: string, flare: number }} BrazierData a brazier's own state, in brazier.data */
defineObject(
  'brazier',
  /** @satisfies {import('../objects.js').ObjectDefinition<BrazierData, import('../puzzle-core.js').BrazierRecord>} */ ({
    init(brazier) {
      const region = regionId(brazier),
        style = groupStyle(brazier.params.group),
        palette = Palette.region(region);
      const order = brazier.record ? brazier.record.order : 0;
      brazier.shadow = 16;
      brazier.shadowY = 12;
      brazier.data = {
        cold: frozenArgs('bz|' + region + '|' + style.color + '|0|' + order, {
          region,
          color: style.color,
          lit: 0,
          order,
        }),
        lit: frozenArgs('bz|' + region + '|' + style.color + '|1|' + order, {
          region,
          color: style.color,
          lit: 1,
          order,
        }),
        glyphOff: glyphArgs(brazier.params.group, 'carved', 4.5, palette.alternate),
        glyphOn: glyphArgs(brazier.params.group, 'lit', 4.5),
        glyphGlow: glyphArgs(brazier.params.group, 'glow', 4.5),
        fire: makeLight(165, Palette.hero.gold, 1, 0.18),
        dim: makeLight(44, style.color, 0.3),
        order,
        color: style.color,
        ink: Palette.ui.ink,
        bone: Palette.ui.parchment,
        gold: Palette.hero.gold,
        ember: Palette.hero.ember,
        core: Palette.hero.flame,
        flare: 0,
      };
    },
    update(brazier, room, dt) {
      const lit = !!brazier.record && brazier.record.lit;
      brazier.light = lit ? brazier.data.fire : brazier.data.dim;
      if (brazier.data.flare > 0) brazier.data.flare = Math.max(0, brazier.data.flare - dt * 2.5);
    },
    draw(ctx, brazier) {
      const record = brazier.record,
        lit = !!record && record.lit,
        data = brazier.data;
      drawSprite(ctx, lit ? data.lit : data.cold, 'obj:brazier', brazier.rx, brazier.ry);
      if (data.order) pips(ctx, brazier.rx, brazier.ry + 0.5, data.order, lit, lit ? data.gold : data.bone, data.ink);
      drawGlyph(ctx, lit ? data.glyphOn : data.glyphOff, brazier.rx, brazier.ry + (data.order ? 11 : 6));
      if (record && record.timed > 0 && lit) {
        ring(ctx, brazier.rx + 15, brazier.ry - 26, 6, record.left / record.timed, data.gold, data.ink);
      }
      if (lit) {
        flame(
          ctx,
          brazier.rx,
          brazier.ry - 20,
          26 * (1 + data.flare * 0.5) + Math.sin(Renderer.time * 9 + brazier.tileX) * 1.5,
          Math.sin(Renderer.time * 2.3 + brazier.tileX * 1.7) * 3,
        );
      }
    },
    drawGlow(ctx, brazier) {
      const lit = !!brazier.record && brazier.record.lit,
        data = brazier.data;
      drawGlyph(ctx, data.glyphGlow, brazier.rx, brazier.ry + (data.order ? 11 : 6), lit ? 0.5 : 0.3);
      if (lit) {
        flameGlow(
          ctx,
          brazier.rx,
          brazier.ry - 20,
          26 + data.flare * 16,
          0.9 + 0.1 * Math.sin(Renderer.time * 11 + brazier.tileX),
        );
      }
    },
    onPuzzle(brazier, room, event) {
      if (event.type === 'brazier') {
        if (event.lit) {
          sfx('brazier_light', brazier);
          fx('kindle_ignite', brazier.x, brazier.y - 26);
          fx('flame_burst', brazier.x, brazier.y - 26);
          brazier.data.flare = 1;
        } else {
          sfx('brazier_out', brazier);
          fx('smoke', brazier.x, brazier.y - 28);
        }
      } else if (event.type === 'timer') sfx('timer_tick', brazier, 0, 0.7);
    },
  }),
);
