// World-objects test room (debug builds only): weight and fire. A: push the stone onto the plate, the
// gate of the west alcove opens. C: light the braziers in the order of their pips. E: shoot the
// crystal beyond the bramble (burn it with Kindle), the alcove's door opens. Dark, so every piece
// carries its own light.
export default {
  id: 'zz_wo_fire',
  name: 'Objects Forge',
  region: 'thornwood',
  w: 24,
  h: 14,
  layout: [
    '###########..###########',
    '#...#..................#',
    '#...G..B.P....1.....2..#',
    '#...#..................#',
    '##D##..................#',
    '#......................#',
    '#..R...................#',
    '#......................#',
    '#####%##################',
    '#......................#',
    '#..........S...........#',
    '#......................#',
    '#......................#',
    '########################',
  ],
  legend: {
    1: { tile: 'floor', obj: { type: 'brazier', group: 'C', order: 1 } },
    2: { tile: 'floor', obj: { type: 'brazier', group: 'C', order: 2 } },
    S: { tile: 'floor', obj: { type: 'switch', group: 'E', mode: 'toggle' } },
    D: { tile: 'floor', obj: { type: 'door', lock: 'group:E' } },
  },
  objects: [
    { type: 'exit', x: 11, y: 0, w: 2, h: 1, to: 'zz_wo_lab', spawn: 's' },
    { type: 'chest', x: 2, y: 2, loot: { glim: 10 } },
  ],
  spawns: { default: [11, 1], n: [11, 1] },
  props: { dark: 0.6, weather: 'none' },
  puzzle: { kind: 'mixed', goal: 'group:A & group:C & group:E', solvedFlag: 'zz_wo_fire.solved', relics: ['kindle'] },
  hints: ['Each piece wears its group sign.', 'Count the pips.', 'Bramble burns.'],
  onEnter: null,
};
