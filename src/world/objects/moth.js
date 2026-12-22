// moth. A lantern-moth: a collectible (`id` in MOTH_IDS). It flutters round its tile with a small
// soft light; the hero touching it (within 22 px of its body) catches it: Progress.foundMoth(id),
// which plays the pickup sound, tells the bus and counts toward Tindra's rewards. A moth already
// caught is not there. Not solid. Its light is a pale cream, never the hero's gold.
import { defineObject } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { MOTH_IDS, isOneOf } from '../../core/const.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
import { Progress } from '../../game/progress.js';
import { Entities } from '../../game/entities.js';
import { Game } from '../../game/state.js';
import { TAU } from '../../core/mathx.js';
import { fx, makeLight, toast } from './_common.js';

/**
 * Px from the moth's center within which the hero catches it.
 */
export const CATCH_RADIUS = 22;

/** @typedef {{ id: string, homeX: number, homeY: number, body: string, wing: string, core: string }} MothData a moth's own state, in moth.data */
defineObject(
  'moth',
  /** @satisfies {import('../objects.js').ObjectDefinition<MothData>} */ ({
    init(moth) {
      const id = typeof moth.params.id === 'string' && isOneOf(MOTH_IDS, moth.params.id) ? moth.params.id : '';
      const body = Paint.lighten(Palette.ui.parchment, 0.3),
        wing = Paint.mix(Palette.ui.parchment, Palette.region(moth.room.region).accent, 0.25);
      moth.data = { id, homeX: moth.x, homeY: moth.y, body, wing, core: Paint.lighten(body, 0.6) };
      moth.hidden = !id || Game.moths.has(id);
      moth.light = makeLight(70, body, 0.6, 0.1);
      moth.sortBias = 20;
    },
    update(moth) {
      const data = moth.data;
      if (moth.hidden) {
        moth.light = null;
        return;
      }
      // a lazy figure of eight round the home tile
      const phase = moth.elapsed * 0.9 + moth.tileX;
      moth.x = data.homeX + Math.sin(phase) * 10;
      moth.y = data.homeY - 10 + Math.sin(phase * 2) * 5;
      const hero = Entities.hero;
      if (!hero || hero.dead) return;
      const dx = hero.x - moth.x,
        dy = hero.y - (moth.y + 10);
      if (dx * dx + dy * dy > CATCH_RADIUS * CATCH_RADIUS) return;
      moth.hidden = true;
      moth.light = null;
      fx('moth_flutter', moth.x, moth.y);
      Progress.foundMoth(data.id);
      toast(translate('obj.moth.found', { count: Game.moths.size }), 'info', true);
    },
    draw(ctx, moth) {
      const data = moth.data,
        flap = Math.abs(Math.sin(Renderer.time * 14 + moth.tileX)) * 0.8 + 0.2;
      ctx.fillStyle = data.wing;
      ctx.beginPath();
      ctx.ellipse(moth.rx - 4, moth.ry, 5 * flap, 3.5, -0.4, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(moth.rx + 4, moth.ry, 5 * flap, 3.5, 0.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = data.body;
      ctx.beginPath();
      ctx.ellipse(moth.rx, moth.ry, 1.6, 3.5, 0, 0, TAU);
      ctx.fill();
    },
    drawGlow(ctx, moth) {
      Paint.glow(ctx, moth.rx, moth.ry, 20, moth.data.body, 0.7 + 0.2 * Math.sin(Renderer.time * 3 + moth.tileX));
    },
  }),
);
