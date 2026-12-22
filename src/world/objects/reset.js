// reset. The reset rune. A wide floor circle with a turning-back arrow, softly lit in the
// region's own glow so it can be found in any room, dark or not. E puts every puzzle piece back and
// the hero at the spawn they came in by (Play.resetPuzzle, the same as holding R or the pause menu).
// It works in a solved room too: the pieces go back and the room stays solved (DESIGN 6.3).
import { defineObject, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
import { Sprites } from '../../gfx/sprites.js';
import { Play } from '../../game/play.js';
import { TAU } from '../../core/mathx.js';
import { fx, frozenArgs, drawSprite, regionId, makeLight } from './_common.js';

/**
 * The "turn back" arrow: three quarters of a circle with a head.
 * @param {CanvasRenderingContext2D} ctx the drawing context
 * @param {number} cx center x, px
 * @param {number} cy center y, px
 * @param {number} radius px
 * @param {string} color the color
 * @param {number} lineWidth the line width
 */
function arrow(ctx, cx, cy, radius, color, lineWidth) {
  // three quarters of a circle, counterclockwise, with a head: "turn back"
  ctx.beginPath();
  ctx.arc(cx, cy, radius, -Math.PI * 0.35, Math.PI * 1.15);
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = color;
  ctx.stroke();
  const angle = -Math.PI * 0.35,
    headX = cx + Math.cos(angle) * radius,
    headY = cy + Math.sin(angle) * radius;
  ctx.beginPath();
  ctx.moveTo(headX + 5, headY - 1);
  ctx.lineTo(headX - 2, headY - 6);
  ctx.lineTo(headX - 1, headY + 4);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

defineSprite(
  'obj:reset',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string }>} */ ({
    width: 40,
    height: 40,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        stone = Paint.mix(palette.alternate, palette.dark, 0.2),
        accent = palette.accent;
      Paint.blob(ctx, 20, 20, 18, 18, stone, { shade: 0.15, highlight: 0.1 });
      ctx.beginPath();
      ctx.arc(20, 20, 16, 0, TAU);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = Paint.mix(accent, stone, 0.4);
      ctx.stroke();
      for (let k = 0; k < 4; k++) {
        const angle = (k * Math.PI) / 2 + Math.PI / 4;
        ctx.beginPath();
        ctx.arc(20 + Math.cos(angle) * 16, 20 + Math.sin(angle) * 16, 2, 0, TAU);
        ctx.fillStyle = accent;
        ctx.fill();
      }
      arrow(ctx, 20, 20, 9, Paint.mix(accent, stone, 0.15), 3);
      Paint.grain(ctx, 2, 2, 36, 36, rng, 0.7);
    },
  }),
);
defineSprite(
  'obj:reset_glow',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ color: string }>} */ ({
    width: 40,
    height: 40,
    paint(ctx, width, height, args) {
      arrow(ctx, 20, 20, 9, args.color, 3);
    },
  }),
);

/** @typedef {{ sprite: Readonly<{ region: string }>, glow: Readonly<{ color: string }>, pulse: number }} ResetData a reset rune's own state, in resetRune.data */
defineObject(
  'reset',
  /** @satisfies {import('../objects.js').ObjectDefinition<ResetData, import('../puzzle-core.js').ResetRecord>} */ ({
    init(resetRune) {
      const region = regionId(resetRune),
        accent = Palette.region(region).accent;
      resetRune.data = {
        sprite: frozenArgs('rs|' + region, { region }),
        glow: frozenArgs('rsg|' + accent, { color: accent }),
        pulse: 0,
      };
      resetRune.light = makeLight(64, accent, 0.45);
    },
    update(resetRune, room, dt) {
      if (resetRune.data.pulse > 0) resetRune.data.pulse = Math.max(0, resetRune.data.pulse - dt * 1.5);
    },
    drawDecal(ctx, resetRune) {
      drawSprite(ctx, resetRune.data.sprite, 'obj:reset', resetRune.rx, resetRune.ry);
    },
    drawGlow(ctx, resetRune) {
      const strength = 0.4 + 0.2 * Math.sin(Renderer.time * 2) + resetRune.data.pulse;
      Sprites.drawTransformed(
        ctx,
        Sprites.get('obj:reset_glow', resetRune.data.glow),
        resetRune.rx,
        resetRune.ry,
        -Renderer.time * 0.6 - resetRune.data.pulse * 6,
        1,
        1,
        Math.min(1, strength),
      );
    },
    prompt(resetRune, room) {
      return room.definition.puzzle ? 'obj.prompt.reset' : null;
    },
    interact(resetRune) {
      if (!Play.resetPuzzle()) return;
      resetRune.data.pulse = 1;
      fx('rune_glow', resetRune.x, resetRune.y);
    },
    onRoomEvent(resetRune, room, name) {
      if (name === 'reset') resetRune.data.pulse = 1;
    },
  }),
);
