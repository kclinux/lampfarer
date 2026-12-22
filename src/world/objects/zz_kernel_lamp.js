// Kernel sample object (debug builds only): the shape of a defineObject file. A lamp you can light.
// It is not a puzzle type, so it holds its own state; a puzzle type would draw from o.record instead.
import { defineObject } from '../../core/registry.js';
import { Cue } from '../../core/cue.js';
import { TAU } from '../../core/mathx.js';

/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ light: Light }} LampData a lamp's own state, in lamp.data */
defineObject(
  'zz_kernel_lamp',
  /** @satisfies {import('../objects.js').ObjectDefinition<LampData>} */ ({
    init(lamp) {
      lamp.state = 'off';
      lamp.shadow = 8;
      lamp.data = { light: { r: 170, color: '#ffc070', i: 1, flicker: 0.15 } };
    },
    update(lamp) {
      lamp.light = lamp.state === 'on' ? lamp.data.light : null;
    },
    draw(ctx, lamp) {
      ctx.fillStyle = '#5a4630';
      ctx.fillRect(lamp.x - 3, lamp.y - 14, 6, 22);
      ctx.fillStyle = lamp.state === 'on' ? '#ffd27a' : '#7a6a55';
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y - 18, 7, 0, TAU);
      ctx.fill();
    },
    prompt(lamp) {
      return lamp.state === 'on' ? null : 'sys.prompt.light';
    },
    interact(lamp) {
      lamp.state = 'on';
      Cue.sfx('brazier_light', lamp.x, lamp.y);
    },
  }),
);
