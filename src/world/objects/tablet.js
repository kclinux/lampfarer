// tablet. A Lampwright lore tablet. E reads it: the codex entry `codex` is unlocked
// (Progress.unlockCodex), `tablet:read` goes on the bus, and its title shows as a toast. The Codex
// tab of the journal holds the full text. Unread, its carved strokes glow in the region's light so it
// can be found; read, it is plain stone.
import { defineObject, defineSprite, Registry } from '../../core/registry.js';
import { Events } from '../../core/events.js';
import { translate, Strings } from '../../core/strings.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
import { Progress } from '../../game/progress.js';
import { Game } from '../../game/state.js';
import { sfx, fx, frozenArgs, drawSprite, regionId, makeLight, toast } from './_common.js';

/**
 * The tablet's carved lines.
 * @param {CanvasRenderingContext2D} ctx the drawing context
 * @param {string} color the color
 * @param {number} lineWidth the line width
 */
function strokes(ctx, color, lineWidth) {
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  for (let row = 0; row < 4; row++) {
    const y = 14 + row * 7;
    ctx.beginPath();
    ctx.moveTo(13, y);
    ctx.lineTo(18 + (row % 2) * 4, y);
    ctx.moveTo(22 + (row % 2) * 4, y);
    ctx.lineTo(31, y);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}
defineSprite(
  'obj:tablet',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string }>} */ ({
    width: 44,
    height: 52,
    anchorX: 22,
    anchorY: 34,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        stone = Paint.mix(palette.alternate, palette.light, 0.2);
      Paint.poly(ctx, [8, 8, 22, 3, 36, 8, 36, 46, 8, 46], stone, { shade: 0.25 });
      strokes(ctx, Paint.darken(stone, 0.45), 2);
      Paint.grain(ctx, 6, 2, 32, 46, rng, 1.3);
    },
  }),
);
defineSprite(
  'obj:tablet_glow',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ color: string }>} */ ({
    width: 44,
    height: 52,
    anchorX: 22,
    anchorY: 34,
    paint(ctx, width, height, args) {
      strokes(ctx, args.color, 2);
    },
  }),
);

/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ id: string, sprite: Readonly<{ region: string }>, glow: Readonly<{ color: string }>, light: Light }} TabletData a tablet's own state, in tablet.data */
defineObject(
  'tablet',
  /** @satisfies {import('../objects.js').ObjectDefinition<TabletData, import('../puzzle-core.js').StaticRecord>} */ ({
    init(tablet) {
      const region = regionId(tablet),
        accent = Palette.region(region).accent;
      tablet.shadow = 14;
      tablet.shadowY = 12;
      tablet.data = {
        id: typeof tablet.params.codex === 'string' ? tablet.params.codex : '',
        sprite: frozenArgs('tb|' + region, { region }),
        glow: frozenArgs('tbg|' + accent, { color: accent }),
        light: makeLight(60, accent, 0.5),
      };
    },
    update(tablet) {
      tablet.light = Game.codex.has(tablet.data.id) ? null : tablet.data.light;
    },
    draw(ctx, tablet) {
      drawSprite(ctx, tablet.data.sprite, 'obj:tablet', tablet.rx, tablet.ry);
    },
    drawGlow(ctx, tablet) {
      if (!Game.codex.has(tablet.data.id)) {
        drawSprite(
          ctx,
          tablet.data.glow,
          'obj:tablet_glow',
          tablet.rx,
          tablet.ry,
          0.55 + 0.25 * Math.sin(Renderer.time * 1.6 + tablet.tileX),
        );
      }
    },
    prompt(tablet) {
      return tablet.data.id ? 'obj.prompt.read' : null;
    },
    interact(tablet) {
      const id = tablet.data.id;
      if (!id) return;
      const first = !Game.codex.has(id);
      if (Registry.has('codex', id)) Progress.unlockCodex(id); // (a build without the story set has no codex)
      sfx('tablet_read', tablet);
      if (first) fx('rune_glow', tablet.x, tablet.y - 14);
      Events.emit('tablet:read', { id });
      const definition = Registry.get('codex', id),
        title = Strings.resolve(
          'codex.' + id + '.title',
          definition && typeof definition.title === 'string' ? definition.title : id,
        );
      // One voice for one piece of news (ARCHITECTURE 3.19): on a first read the HUD announces the
      // new journal entry from codex:unlock, so the tablet stays quiet; it names itself on a later read, or when
      // nobody listens for the unlock (a build without the screens).
      const told = first && Game.codex.has(id) && Events.count('codex:unlock') > 0;
      if (!told) toast(translate('obj.tablet.read', { title: String(title) }), 'info', true);
    },
  }),
);
