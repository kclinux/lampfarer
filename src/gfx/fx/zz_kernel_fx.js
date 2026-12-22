// Kernel sample: six particle presets (ARCHITECTURE 3.8): a puff, a spark, a mote, and a painted body with and
// without its bright core. A spec is a module-level constant.
import { defineFx } from '../../core/registry.js';
import { TAU } from '../../core/mathx.js';

defineFx('zz_kernel_puff', {
  count: [6, 9],
  speed: [20, 70],
  life: [0.25, 0.5],
  size: [3, 6],
  sizeEnd: 0.2,
  color: ['#e9e2d0', '#c9bfa6'],
  alpha: 0.8,
  alphaEnd: 0,
  drag: 3,
  shape: 'smoke',
});
defineFx('zz_kernel_spark', {
  count: [8, 12],
  speed: [90, 220],
  spread: TAU,
  life: [0.15, 0.35],
  size: [3, 5],
  sizeEnd: 0,
  color: ['#ffd27a', '#ff9a3c'],
  drag: 4,
  shape: 'spark',
  add: true,
  light: { r: 70, color: '#ffc46b', i: 0.9 },
});
defineFx('zz_kernel_mote', {
  count: 1,
  speed: [4, 14],
  life: [3, 6],
  size: [1.5, 3],
  sizeEnd: 1,
  color: '#fff3c4',
  alpha: 0.5,
  alphaEnd: 0,
  shape: 'mote',
  add: true,
  unscaled: true,
});
// A painted body that names a bright core (`also`, ARCHITECTURE 3.8). The body is not additive: it is drawn under the darkness
// and dims with it. The core is additive: it is drawn above the darkness, so the effect reads in a dark room.
// zz_kernel_plain is the same body without a core, for the test that compares the two.
defineFx('zz_kernel_plain', {
  count: 8,
  speed: [4, 12],
  life: [2, 2.5],
  size: [8, 10],
  sizeEnd: 1,
  color: '#7a6f8c',
  alpha: 1,
  alphaEnd: 0.9,
  shape: 'dot',
});
defineFx('zz_kernel_body', {
  count: 8,
  speed: [4, 12],
  life: [2, 2.5],
  size: [8, 10],
  sizeEnd: 1,
  color: '#7a6f8c',
  alpha: 1,
  alphaEnd: 0.9,
  shape: 'dot',
  also: 'zz_kernel_core',
});
defineFx('zz_kernel_core', {
  count: 8,
  speed: [1, 5],
  life: [2, 2.5],
  size: [8, 10],
  sizeEnd: 1,
  color: '#ffe9b0',
  alpha: 0.9,
  alphaEnd: 0.7,
  shape: 'mote',
  add: true,
});
