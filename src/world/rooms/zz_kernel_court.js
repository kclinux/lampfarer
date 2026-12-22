// Kernel sample room (debug builds only): one of each thing the room format can say that the kernel
// runs by itself. Push the stone onto the plate, the gate by the east exit opens, the exit leads to
// zz_kernel_hall. The spawn of an exit stands inside its gate, so the room can be solved from either side.
// Copy it as a starting point; a real room file has no `zz_` prefix (ARCHITECTURE 4.1, 8).
export default {
  id: 'zz_kernel_court',
  name: 'Kernel Court',
  region: 'thornwood',
  w: 24,
  h: 14,
  layout: [
    '########################',
    '#......................#',
    '#......................#',
    '#................,,....#',
    '#................,,....#',
    '#......................#',
    '#...B.P...............G.',
    '#.....................G.',
    '#......................#',
    '#......................#',
    '#.R....................#',
    '#......................#',
    '#......................#',
    '########################',
  ],
  objects: [{ type: 'exit', x: 23, y: 6, w: 1, h: 2, to: 'zz_kernel_hall', spawn: 'w' }],
  spawns: { default: [2, 6], e: [21, 6] },
  props: { dark: 0.2, weather: 'none' },
  puzzle: { kind: 'blocks', goal: 'group:A', solvedFlag: 'zz_kernel_court.solved', relics: [] },
  hints: ['The gate wants weight.', 'The stone can stand in for you.', 'Push the stone east twice, onto the plate.'],
  onEnter: null,
};
