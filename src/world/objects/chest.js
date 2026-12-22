// chest. E opens it once and for good (the opened state is the object's saved flag, ARCHITECTURE 5.3):
// loot through Progress.grantLoot, `chest:open` on the bus. A chest with a `lock` opens only when the
// lock allows ('group:X' signal on, 'enemies' room cleared, 'solved' room solved, 'flag:NAME' set,
// 'key' spends a small key); until then it shows the group glyph or the lock's sigil and its prompt
// says it is sealed. A relic chest is the shrine kind: larger, banded in brass, a stone of the
// region's glow on the lid.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Events } from '../../core/events.js';
import { translate } from '../../core/strings.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Progress } from '../../game/progress.js';
import { Flags } from '../../game/flags.js';
import { Game } from '../../game/state.js';
import {
  sfx,
  fx,
  frozenArgs,
  drawSprite,
  drawGlyph,
  glyphArgs,
  lockGroup,
  regionId,
  makeLight,
  toast,
} from './_common.js';

defineSprite(
  'obj:chest',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, relic: number, open: number }>} */ ({
    width: 48,
    height: 44,
    anchorX: 24,
    anchorY: 26,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        wood = Paint.mix(palette.midtone, palette.detail, 0.25),
        band = args.relic
          ? Paint.mix(palette.alternate, palette.light, 0.5)
          : Paint.mix(palette.alternate, palette.dark, 0.2);
      const bodyWidth = args.relic ? 40 : 34,
        x0 = 24 - bodyWidth / 2;
      // body
      Paint.poly(ctx, [x0, 20, x0 + bodyWidth, 20, x0 + bodyWidth, 40, x0, 40], Paint.darken(wood, 0.12));
      ctx.fillStyle = band;
      ctx.fillRect(x0 + 5, 20, 3, 20);
      ctx.fillRect(x0 + bodyWidth - 8, 20, 3, 20);
      if (args.open) {
        // open: the lid thrown back, the inside dark and empty
        Paint.poly(ctx, [x0, 8, x0 + bodyWidth, 8, x0 + bodyWidth, 20, x0, 20], Paint.darken(wood, 0.5), {
          shade: 0.1,
        });
        Paint.poly(ctx, [x0 + 2, 1, x0 + bodyWidth - 2, 1, x0 + bodyWidth, 8, x0, 8], wood);
      } else {
        Paint.poly(ctx, [x0, 9, x0 + bodyWidth, 9, x0 + bodyWidth, 21, x0, 21], wood, { shade: 0.2 });
        ctx.fillStyle = band;
        ctx.fillRect(x0 + 5, 9, 3, 12);
        ctx.fillRect(x0 + bodyWidth - 8, 9, 3, 12);
        // clasp
        Paint.roundedRect(ctx, 20, 17, 8, 9, 2);
        ctx.fillStyle = Paint.mix(palette.alternate, palette.light, 0.55);
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = Paint.outlineOf(band);
        ctx.stroke();
        if (args.relic) Paint.blob(ctx, 24, 12, 4, 3.4, palette.accent, { shade: 0.2, highlight: 0.45, lineWidth: 1 });
      }
      Paint.grain(ctx, x0, 0, bodyWidth, 42, rng, 1);
    },
  }),
);

/**
 * Whether a chest's lock is undone: no lock, its group's signal, the room cleared or solved, or a key held.
 * @param {import('../objects.js').WorldObject} chest the chest
 * @param {import('../room.js').Room} room its room
 * @returns {boolean} true when it may be opened
 */
function unlocked(chest, room) {
  const lock = chest.params.lock;
  if (typeof lock !== 'string' || !lock) return true;
  const group = lockGroup(lock);
  if (group) return room.signal(group);
  if (lock === 'enemies') return room.cleared;
  if (lock === 'solved') return room.solved;
  if (lock.startsWith('flag:')) return Flags.get(lock.slice(5));
  if (lock === 'key') return Game.res.keys[room.region] > 0;
  return true;
}

/** @typedef {import('./_common.js').GlyphArgs} GlyphArgs */
/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ shut: Readonly<{ region: string, relic: number, open: number }>, open: Readonly<{ region: string, relic: number, open: number }>, glyph: GlyphArgs | null, glyphOff: GlyphArgs | null, glyphGlow: GlyphArgs | null, gem: Light, relic: number, pop: number }} ChestData a chest's own state, in chest.data */
defineObject(
  'chest',
  /** @satisfies {import('../objects.js').ObjectDefinition<ChestData, import('../puzzle-core.js').StaticRecord>} */ ({
    init(chest, room) {
      const region = regionId(chest),
        hasRelic = chest.params.loot && typeof chest.params.loot.relic === 'string' ? 1 : 0,
        group = lockGroup(chest.params.lock);
      chest.shadow = hasRelic ? 22 : 19;
      chest.shadowY = 12;
      chest.state = room.saved(chest) ? 'open' : '';
      chest.data = {
        shut: frozenArgs('ch|' + region + '|' + hasRelic + '|0', { region, relic: hasRelic, open: 0 }),
        open: frozenArgs('ch|' + region + '|' + hasRelic + '|1', { region, relic: hasRelic, open: 1 }),
        glyph: group ? glyphArgs(group, 'lit', 4.5) : null,
        glyphOff: group ? glyphArgs(group, 'carved', 4.5, Palette.region(region).midtone) : null,
        glyphGlow: group ? glyphArgs(group, 'glow', 4.5) : null,
        gem: makeLight(60, Palette.region(region).accent, 0.5),
        relic: hasRelic,
        pop: 0,
      };
    },
    update(chest, room, dt) {
      chest.light = chest.state !== 'open' && chest.data.relic ? chest.data.gem : null;
      if (chest.data.pop > 0) chest.data.pop = Math.max(0, chest.data.pop - dt * 3);
    },
    draw(ctx, chest) {
      const data = chest.data,
        open = chest.state === 'open';
      drawSprite(ctx, open ? data.open : data.shut, 'obj:chest', chest.rx, chest.ry - data.pop * 3);
      if (data.glyph && data.glyphOff && !open) {
        drawGlyph(ctx, unlocked(chest, chest.room) ? data.glyph : data.glyphOff, chest.rx, chest.ry + 6);
      }
    },
    drawGlow(ctx, chest) {
      if (chest.data.glyphGlow && chest.state !== 'open') {
        drawGlyph(ctx, chest.data.glyphGlow, chest.rx, chest.ry + 6, unlocked(chest, chest.room) ? 0.7 : 0.3);
      }
    },
    prompt(chest, room) {
      if (chest.state === 'open') return null;
      if (unlocked(chest, room)) return chest.params.lock === 'key' ? 'obj.prompt.unlock' : 'obj.prompt.open';
      return chest.params.lock === 'key' ? 'obj.prompt.need_key' : 'obj.prompt.sealed';
    },
    interact(chest, room) {
      if (chest.state === 'open') return;
      if (!unlocked(chest, room)) {
        sfx('door_locked', chest);
        toast(translate('obj.chest.sealed'), 'info', true);
        return;
      }
      if (chest.params.lock === 'key' && !Progress.useKey(room.region)) return;
      chest.state = 'open';
      room.save(chest);
      chest.data.pop = 1;
      sfx('chest_open', chest);
      fx('chest_open', chest.x, chest.y - 10);
      Progress.grantLoot(chest.params.loot, chest.x, chest.y - 24);
      Events.emit('chest:open', { roomId: room.id, key: chest.key, loot: chest.params.loot || null });
    },
  }),
);
