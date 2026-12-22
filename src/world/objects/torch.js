// torch. A standing torch: a light source, solid. Its flame is a lamp lit from the Everwick
// (docs/LOOK.md: the hero's colors, the teardrop flame that leans and never forks). Params: radius
// (the light's reach in px, default 170) and color (a light color override; the flame keeps its own).
import { defineObject, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
import { frozenArgs, drawSprite, regionId, makeLight, flame, flameGlow } from './_common.js';
import { lanternLit } from './sign.js';

defineSprite(
  'obj:torch',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string }>} */ ({
    width: 28,
    height: 56,
    anchorX: 14,
    anchorY: 44,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        metal = Paint.mix(palette.alternate, palette.dark, 0.3),
        wood = Paint.mix(palette.midtone, palette.dark, 0.3);
      Paint.poly(ctx, [12, 16, 16, 16, 17, 52, 11, 52], wood, { lineWidth: 1.5 });
      Paint.poly(ctx, [6, 8, 22, 8, 18, 18, 10, 18], metal, { lineWidth: 1.5, highlight: 0.3 });
      Paint.poly(ctx, [7, 48, 21, 48, 22, 54, 6, 54], Paint.darken(metal, 0.2), { lineWidth: 1.5 });
      Paint.grain(ctx, 4, 6, 20, 50, rng, 1);
    },
  }),
);

// In Hearthglade the lamps burn low while the Great Lantern is dark, and at full strength once it is lit
// again (flag boss.colossus.dead, the epilogue).
/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ sprite: Readonly<{ region: string }>, full: Light, low: Light, village: boolean, scale: number }} TorchData a torch's own state, in torch.data */
defineObject(
  'torch',
  /** @satisfies {import('../objects.js').ObjectDefinition<TorchData, import('../puzzle-core.js').StaticRecord>} */ ({
    init(torch) {
      const radius =
        typeof torch.params.radius === 'number' && torch.params.radius > 0 ? Math.min(400, torch.params.radius) : 170;
      const color =
        typeof torch.params.color === 'string' && /^#[0-9a-f]{6}$/i.test(torch.params.color)
          ? torch.params.color
          : Palette.hero.gold;
      torch.shadow = 9;
      torch.shadowY = 10;
      const full = makeLight(radius, color, 0.95, 0.15);
      torch.data = {
        sprite: frozenArgs('tc|' + regionId(torch), { region: regionId(torch) }),
        full,
        low: makeLight(Math.round(radius * 0.65), color, 0.7, 0.22),
        village: regionId(torch) === 'hearthglade',
        scale: 1,
      };
      torch.light = full;
    },
    update(torch) {
      const data = torch.data,
        full = !data.village || lanternLit();
      torch.light = full ? data.full : data.low;
      data.scale = full ? 1 : 0.72;
    },
    draw(ctx, torch) {
      drawSprite(ctx, torch.data.sprite, 'obj:torch', torch.rx, torch.ry);
      flame(
        ctx,
        torch.rx,
        torch.ry - 35,
        (17 + Math.sin(Renderer.time * 9 + torch.tileX * 2) * 1.2) * torch.data.scale,
        Math.sin(Renderer.time * 2.1 + torch.tileY) * 2.5,
      );
    },
    drawGlow(ctx, torch) {
      flameGlow(
        ctx,
        torch.rx,
        torch.ry - 35,
        17 * torch.data.scale,
        (0.85 + 0.15 * Math.sin(Renderer.time * 13 + torch.tileX)) * torch.data.scale,
      );
    },
  }),
);
