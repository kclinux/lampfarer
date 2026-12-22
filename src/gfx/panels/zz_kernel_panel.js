// Kernel sample: a cutscene panel with two layers (ARCHITECTURE 3.7). Each layer is painted once
// into a 1200 x 675 canvas. depth 0 = far (moves least), 1 = near.
import { definePanel } from '../../core/registry.js';
import { Palette } from '../palette.js';
import { TAU } from '../../core/mathx.js';

definePanel('zz_kernel_panel', {
  layers: [
    {
      depth: 0,
      paint(ctx, width, height) {
        ctx.fillStyle = Palette.ui.ink;
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = Palette.hero.ember;
        ctx.beginPath();
        ctx.arc(width * 0.7, height * 0.35, 90, 0, TAU);
        ctx.fill();
      },
    },
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        ctx.fillStyle = Palette.ui.brass;
        for (let i = 0; i < 14; i++) {
          const x = rng.range(0, width);
          ctx.fillRect(x, height * 0.6 + rng.range(0, 60), 40, height);
        }
      },
    },
  ],
});
