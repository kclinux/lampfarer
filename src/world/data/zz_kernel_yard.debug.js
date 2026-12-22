// Kernel sample room for the sample object and the sample enemy (debug builds only). It is defined
// here and not in src/world/rooms/ because it uses test-only ids (zz_kernel_lamp, zz_kernel_dummy)
// that the room validator rightly refuses in a room file. Reach it with __LF.warp('zz_kernel_yard').
import { defineRoom } from '../../core/registry.js';

defineRoom({
  id: 'zz_kernel_yard',
  name: 'Kernel Yard',
  region: 'thornwood',
  w: 24,
  h: 14,
  layout: [
    '########################',
    '#......................#',
    '#..l...................#',
    '#......................#',
    '#......................#',
    '#......................#',
    '#......................#',
    '#......................#',
    '#......................#',
    '#......................#',
    '#......................#',
    '#......................#',
    '#......................#',
    '########################',
  ],
  legend: { l: { tile: 'floor', obj: { type: 'zz_kernel_lamp' } } },
  objects: [{ type: 'enemy', kind: 'zz_kernel_dummy', x: 19, y: 6 }],
  spawns: { default: [2, 6] },
  props: { dark: 0.35, weather: 'none' },
  onEnter: null,
});
