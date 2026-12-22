// pot. A clay pot. A hero shot (onShot) or the hero's dash breaks it: it stops the shot, stops being solid
// (room.setStatic), rolls the `pot` drop table and tells the bus (`pot:break`). Pots come back on
// every entry (ARCHITECTURE 5.3: nothing is saved). An enemy shot just stops on it.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Events } from '../../core/events.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Drops } from '../../game/drops.js';
import { Entities } from '../../game/entities.js';
import { Hero } from '../../game/hero/hero.js';
import { sfx, fx, frozenArgs, drawSprite, regionId } from './_common.js';

defineSprite(
  'obj:pot',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, broken: number }>} */ ({
    width: 36,
    height: 40,
    anchorX: 18,
    anchorY: 26,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        clay = Paint.mix(palette.detail, palette.midtone, 0.45);
      if (args.broken) {
        // shards on the floor
        for (let k = 0; k < 5; k++) {
          Paint.poly(
            ctx,
            [8 + k * 5, 30, 13 + k * 5, 27 + (k % 2) * 2, 15 + k * 4, 33, 9 + k * 5, 34],
            k % 2 ? clay : Paint.darken(clay, 0.2),
            { lineWidth: 1, shade: 0.15 },
          );
        }
        return;
      }
      Paint.blob(ctx, 18, 26, 12, 11, clay, { highlight: 0.3 });
      Paint.blob(ctx, 18, 13, 7, 3.5, Paint.darken(clay, 0.25), { lineWidth: 1.5, shade: 0.1 });
      Paint.blob(ctx, 18, 13, 4.5, 2, Paint.darken(clay, 0.6), { outline: false, shade: 0, highlight: 0 });
      ctx.fillStyle = Paint.darken(clay, 0.3);
      ctx.fillRect(8, 24, 20, 1.5);
      Paint.grain(ctx, 4, 8, 28, 30, rng, 1);
    },
  }),
);

/**
 * Px from the pot's center within which a dashing hero breaks it.
 */
export const DASH_REACH = 34;
/**
 * Breaks a pot: its drop, its sound and dust, and the tile freed.
 * @param {import('../objects.js').WorldObject} pot the pot
 * @param {import('../room.js').Room} room its room
 */
function smash(pot, room) {
  pot.state = 'broken';
  pot.shadow = 0;
  room.setStatic(pot, false);
  sfx('pot_break', pot);
  fx('pot_break', pot.x, pot.y - 6);
  Drops.roll('pot', pot.x, pot.y);
  Events.emit('pot:break', { roomId: room.id, x: pot.x, y: pot.y });
}

/** @typedef {{ whole: Readonly<{ region: string, broken: number }>, broken: Readonly<{ region: string, broken: number }> }} PotData a pot's own state, in pot.data */
defineObject(
  'pot',
  /** @satisfies {import('../objects.js').ObjectDefinition<PotData, import('../puzzle-core.js').StaticRecord>} */ ({
    init(pot) {
      pot.shadow = 12;
      pot.shadowY = 9;
      pot.data = {
        whole: frozenArgs('pt|' + regionId(pot) + '|0', { region: regionId(pot), broken: 0 }),
        broken: frozenArgs('pt|' + regionId(pot) + '|1', { region: regionId(pot), broken: 1 }),
      };
    },
    drawDecal(ctx, pot) {
      if (pot.state === 'broken') drawSprite(ctx, pot.data.broken, 'obj:pot', pot.rx, pot.ry);
    },
    draw(ctx, pot) {
      if (pot.state !== 'broken') drawSprite(ctx, pot.data.whole, 'obj:pot', pot.rx, pot.ry);
    },
    // A dash that runs into the pot breaks it too: the hero dashing within DASH_REACH of its center.
    update(pot, room) {
      if (pot.state === 'broken' || !Hero.dashing) return;
      const hero = Entities.hero;
      if (!hero || hero.dead) return;
      const dx = hero.x - pot.x,
        dy = hero.y - pot.y;
      if (dx * dx + dy * dy <= DASH_REACH * DASH_REACH) smash(pot, room);
    },
    onShot(pot, room, shot) {
      if (pot.state === 'broken') return 'pass';
      if (shot.team !== 'hero') return 'stop';
      smash(pot, room);
      return 'stop';
    },
  }),
);
