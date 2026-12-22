// Kernel sample: a sprite and a tileset. Copy this shape for real art (ARCHITECTURE 3.7, 8).
// Debug build only, like every zz_ file.
import { defineSprite, defineTileset } from '../../core/registry.js';
import { TILE } from '../../core/const.js';
import { Paint } from '../paint.js';
import { Palette } from '../palette.js';

// paint() draws in logical px into a w x h box. It runs once per distinct args; the result is cached.
defineSprite('zz_kernel_orb', {
  width: 32,
  height: 32,
  paint(ctx, width, height, args) {
    const color = args.lit ? Palette.hero.gold : Palette.ui.dim;
    Paint.blob(ctx, width / 2, height / 2, 11, 11, color);
  },
});

// A tileset is keyed by region id. Test rooms may use the region 'zz_kernel'.
defineTileset('zz_kernel', {
  paintTile(ctx, room, tileX, tileY, tileId, rng) {
    const palette = Palette.region('hearthglade');
    const wall = tileId === 1 || tileId === 9 || tileId === 0;
    ctx.fillStyle = wall
      ? palette.dark
      : tileId === 3
        ? palette.alternate
        : tileId === 4
          ? '#0b0a10'
          : tileId === 5
            ? '#2c5d7a'
            : tileId === 6
              ? '#c5491c'
              : tileId === 7
                ? '#bfe3ee'
                : tileId === 8
                  ? palette.detail
                  : palette.base;
    ctx.fillRect(0, 0, TILE, TILE);
    if (!wall) Paint.grain(ctx, 0, 0, TILE, TILE, rng, 0.25);
    else {
      ctx.fillStyle = Paint.lighten(palette.dark, 0.12);
      ctx.fillRect(0, 0, TILE, 5);
    }
  },
  animated: ['water', 'lava'],
  drawAnimated(ctx, room, tileX, tileY, tileId, time) {
    ctx.globalAlpha = 0.18 + 0.1 * Math.sin(time * 2 + tileX * 0.9 + tileY * 1.3);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(4, 10 + 6 * Math.sin(time + tileX), TILE - 8, 2);
    ctx.globalAlpha = 1;
  },
  tileLight(tileName) {
    return tileName === 'lava' ? { r: 90, color: '#ff7a2a', i: 0.8 } : null;
  },
});
