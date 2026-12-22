// waystone. A standing stone with a lamp-niche. E: the flame rises, then the kernel's rest (restAt in
// src/world/objects.js: full heal, the respawn point here, fast travel, `waystone:use`, the save); then the
// `waystone` screen (rest and fast travel) opens if that screen is in the build. A Waystone the hero has woken holds
// the Everwick's flame in its niche (lamps lit from it use the hero's colors, docs/LOOK.md); one never used is a cold
// lamp.
import { defineObject, defineSprite } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
import { Game } from '../../game/state.js';
import { restAt } from '../objects.js';
import {
  sfx,
  fx,
  frozenArgs,
  drawSprite,
  regionId,
  makeLight,
  toast,
  openScreen,
  flame,
  flameGlow,
} from './_common.js';

defineSprite(
  'obj:waystone',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string }>} */ ({
    width: 48,
    height: 76,
    anchorX: 24,
    anchorY: 58,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        stone = Paint.mix(palette.alternate, palette.light, 0.25);
      Paint.poly(ctx, [8, 70, 40, 70, 37, 60, 11, 60], Paint.darken(stone, 0.2));
      Paint.poly(ctx, [12, 62, 14, 14, 24, 4, 34, 14, 36, 62], stone, { shade: 0.3 });
      // the niche
      Paint.roundedRect(ctx, 17, 18, 14, 20, 7);
      ctx.fillStyle = Paint.darken(stone, 0.65);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = Paint.outlineOf(stone);
      ctx.stroke();
      ctx.fillStyle = Paint.darken(stone, 0.4);
      ctx.fillRect(15, 39, 18, 2.5);
      // carved strokes down the face
      ctx.strokeStyle = Paint.darken(stone, 0.35);
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(19 + k * 5, 46);
        ctx.lineTo(19 + k * 5, 56);
        ctx.stroke();
      }
      Paint.grain(ctx, 8, 2, 32, 70, rng, 1.4);
    },
  }),
);

/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ sprite: Readonly<{ region: string }>, fire: Light, cold: Light, rise: number }} WaystoneData a waystone's own state, in waystone.data */
defineObject(
  'waystone',
  /** @satisfies {import('../objects.js').ObjectDefinition<WaystoneData, import('../puzzle-core.js').StaticRecord>} */ ({
    init(waystone) {
      waystone.shadow = 18;
      waystone.shadowY = 14;
      waystone.data = {
        sprite: frozenArgs('ws|' + regionId(waystone), { region: regionId(waystone) }),
        fire: makeLight(190, Palette.hero.gold, 1, 0.1),
        cold: makeLight(40, Palette.region(regionId(waystone)).light, 0.3),
        rise: 0,
      };
    },
    update(waystone, room, dt) {
      waystone.light = Game.waystones.has(room.id) ? waystone.data.fire : waystone.data.cold;
      if (waystone.data.rise > 0) waystone.data.rise = Math.max(0, waystone.data.rise - dt);
    },
    draw(ctx, waystone) {
      drawSprite(ctx, waystone.data.sprite, 'obj:waystone', waystone.rx, waystone.ry);
      if (Game.waystones.has(waystone.room.id)) {
        flame(
          ctx,
          waystone.rx,
          waystone.ry - 22,
          15 + waystone.data.rise * 8 + Math.sin(Renderer.time * 8 + waystone.tileX) * 0.8,
          Math.sin(Renderer.time * 1.9) * 1.5,
        );
      }
    },
    drawGlow(ctx, waystone) {
      if (Game.waystones.has(waystone.room.id)) {
        flameGlow(ctx, waystone.rx, waystone.ry - 22, 15 + waystone.data.rise * 20, 0.9);
      }
    },
    prompt() {
      return 'obj.prompt.rest';
    },
    interact(waystone, room) {
      waystone.data.rise = 1;
      sfx('waystone', waystone);
      fx('waystone_rise', waystone.x, waystone.y - 20);
      restAt(room);
      if (!openScreen('waystone', { roomId: room.id })) toast(translate('obj.waystone.rested'), 'info', true);
    },
  }),
);
