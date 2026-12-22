// Thornwood 6: TWIST on Kindle. One idea: the braziers must be lit in the order their pips
// show, and a lit brazier still stops a shot, so the one in front hides the one behind.
// Four braziers stand on islets in a pond; each can be lit only from certain shores.
// Solution: docs/LEVELS.md, tw_06.
export default {
  id: 'tw_06',
  name: 'The Lamplit Mere',
  region: 'thornwood',
  w: 24,
  h: 14,
  layout: [
    '########################',
    '#TTTTTTTTTTTTTTTTTTTTTT#',
    '#TTTT..............TTTT#',
    '#TTTT.~~T~T~~~~~~~.TTTT#',
    '#TTTT.~~T1T~~~~~~~.TTTT#',
    '#TTTT%~~TTT~~~~~~~.TTTT#',
    '......~~~3~~~~4~~~....G.',
    '..R...~~TTT~~~~~~~....G.',
    '#TTTT%~~T2T~~~~~~~.TTTT#',
    '#TTTT.~~T~T~~~~~~~.TTTT#',
    '#TTTT.~~~~~~~~~~~~.TTTT#',
    '#TTTT.............RTTTT#',
    '#TTTTTTTTTT..TTTTTTTTTT#',
    '###########..###########',
  ],
  legend: {
    1: { tile: 'floor', obj: { type: 'brazier', group: 'A', order: 1 } },
    2: { tile: 'floor', obj: { type: 'brazier', group: 'A', order: 2 } },
    3: { tile: 'floor', obj: { type: 'brazier', group: 'A', order: 3 } },
    4: { tile: 'floor', obj: { type: 'brazier', group: 'A', order: 4 } },
  },
  objects: [
    { type: 'exit', x: 0, y: 6, w: 1, h: 2, to: 'tw_05', spawn: 'e' },
    { type: 'exit', x: 23, y: 6, w: 1, h: 2, to: 'tw_07', spawn: 'w' },
    { type: 'exit', x: 11, y: 13, w: 2, h: 1, to: 'tw_03', spawn: 'e' },
  ],
  spawns: { default: [1, 6], w: [1, 6], e: [21, 6], s: [11, 12] },
  props: { dark: 0.35, music: 'thornwood', ambience: 'forest', weather: 'motes' },
  puzzle: { kind: 'braziers', goal: 'group:A', solvedFlag: 'tw_06.solved', relics: ['kindle'] },
  hints: [
    'Count the pips on each brazier. A wrong one puts them all out.',
    'A lit brazier still stops your shot. Light the far ones before the near ones block the way.',
    'Burn a shore bramble to reach the ring path. Light 1 from the north shore, 2 from the south shore, 3 from the west gap, then 4.',
  ],
  onEnter: null,
  map: [2, 1],
};
