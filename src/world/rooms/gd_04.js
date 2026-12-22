// Glimmerdeep 4: TWIST on ice. One idea: you cannot stop beside the plate, so make your own
// stop. A stone pushed on ice slides until it hits something, and then it is a pillar for you.
// Solution: docs/LEVELS.md, gd_04.
export default {
  id: 'gd_04',
  name: 'The Still Mirror',
  region: 'glimmerdeep',
  w: 24,
  h: 14,
  layout: [
    '############.###########',
    '#TTTTTTTTTTTGTTTTTTTTTT#',
    '#TTTTTTTTTTTRTTTTTTTTTT#',
    '#TiiiTiiiiiiiiiiiiiiiiT#',
    '#TiTiiiiiiiiiiiiiiiiiiT#',
    '#TiiiiiiiiiiiiiiiiiiiiT#',
    '#TiiiiiiiiiiPiiiiiiiiiT#',
    '#TiiiiiiiiiiiiiiiiiiiiT#',
    '#TiiiiiiiiiiiiiiiiiiiiT#',
    '#TiBiiiiiiiiiiiiiiiiiiT#',
    '#TTiiiiiiiiiiiiiiiiiiiT#',
    '#TTTT.TTTTTTTTTTTTTTT.T#',
    '#.R........,,..........#',
    '###########..###########',
  ],
  objects: [
    { type: 'exit', x: 11, y: 13, w: 2, h: 1, to: 'gd_03', spawn: 'n' },
    { type: 'exit', x: 12, y: 0, w: 1, h: 1, to: 'gd_05', spawn: 's' },
  ],
  spawns: { default: [11, 12], s: [11, 12], n: [12, 2] },
  props: { dark: 0.55, music: 'glimmerdeep', ambience: 'cave', weather: 'snow' },
  puzzle: { kind: 'ice', goal: 'group:A', solvedFlag: 'gd_04.solved', relics: [] },
  hints: [
    'No pillar lines you up with the plate. Something else will have to stop you.',
    'A pushed stone slides on ice until it hits something. Then it stops you like a pillar.',
    'Reach the stone from below and push it north. Slide north under it, then east onto the plate.',
  ],
  onEnter: null,
  map: [0, 3],
};
