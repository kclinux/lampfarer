// Kernel sample projectile (debug builds only): the shape of a defineProjectile file.
import { defineProjectile } from '../../core/registry.js';
import { Sprites } from '../../gfx/sprites.js';
import { TAU } from '../../core/mathx.js';

defineProjectile(
  'zz_kernel_bolt',
  /** @satisfies {import('../projectiles.js').ProjectileDefinition} */ ({
    radius: 5,
    trail: null,
    light: { r: 50, color: '#ff8a70', i: 0.6 },
    hitFx: 'hit_spark',
    wallFx: 'wall_puff',
    wallSfx: 'hit_wall',
    draw(ctx, projectile) {
      ctx.fillStyle = '#ffd0c0';
      ctx.beginPath();
      ctx.arc(projectile.rx, projectile.ry, 4, 0, TAU);
      ctx.fill();
    },
    drawGlow(ctx, projectile) {
      const glow = Sprites.glow('#ff5a3c');
      ctx.drawImage(glow.canvas, projectile.rx - 14, projectile.ry - 14, 28, 28);
    },
  }),
);
