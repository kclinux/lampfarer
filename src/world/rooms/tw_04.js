// Thornwood 4: TWIST on blocks. One idea: a stone pushed into water becomes a bridge, and a
// bridge carries stones as well as you. The log along the east wall is a walk-only crossing
// (a stone pushed onto it can never be steered west again). Solution: docs/LEVELS.md, tw_04.
export default {
  id: 'tw_04',
  name: 'Fenwater Ford',
  region: 'thornwood',
  w: 24,
  h: 14,
  layout: [
    '###########..###########',
    '#TTTTTTTTTTGG.......TTT#',
    '#......TPT......P......#',
    '#......................#',
    '#..T...............T...#',
    '#~~~~~~~~~~~~~~~~~~~~~=#',
    '#~~~~~~~~~~~~~~~~~~~~~=#',
    '#......................#',
    '#.........B............#',
    '#.....B................#',
    '#.......B..............#',
    '#..R.T..........T......#',
    '#T.........,,........TT#',
    '###########..###########',
  ],
  objects: [
    { type: 'exit', x: 11, y: 13, w: 2, h: 1, to: 'tw_03', spawn: 'n' },
    { type: 'exit', x: 11, y: 0, w: 2, h: 1, to: 'tw_05', spawn: 's' },
    { type: 'sign', x: 21, y: 8, text: 'The ford is gone. Old Thornwood folk crossed on stones they sank themselves.' },
  ],
  spawns: { default: [11, 12], s: [11, 12], n: [11, 2] },
  props: { dark: 0.2, music: 'thornwood', ambience: 'forest', weather: 'motes' },
  puzzle: { kind: 'blocks', goal: 'group:A', solvedFlag: 'tw_04.solved', relics: [] },
  hints: [
    'Both plates are across the water. You can cross on the log; the stones cannot.',
    'A stone pushed into water sinks and leaves a bridge. A bridge carries stones as well as you.',
    'Sink two stones in column 8, below the walled plate. Push the third over them onto it, then stand on the other plate.',
  ],
  onEnter: null,
  map: [1, 2],
};
