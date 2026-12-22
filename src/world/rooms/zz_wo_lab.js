// World-objects test room (debug builds only): light pieces. B: turn the mirror so the lamp's beam runs
// north into the eye. D: step on the middle rune of three (it turns its neighbors too). Dark, so every
// piece carries its own light. Fire pieces are in zz_wo_fire (south), the rest in zz_wo_yard (east).
export default {
  id: 'zz_wo_lab',
  name: 'Objects Lab',
  region: 'cinderforge',
  w: 24,
  h: 14,
  layout: [
    '########################',
    '#......................#',
    '#......................#',
    '#.....q................#',
    '#......................#',
    '#......................#',
    '#.E...W.........rrr.....',
    '#.......................',
    '#......................#',
    '#......................#',
    '#......................#',
    '#.R....................#',
    '#......................#',
    '###########..###########',
  ],
  legend: {
    E: { tile: 'floor', obj: { type: 'emitter', dir: 'e' } },
    q: { tile: 'floor', obj: { type: 'receptor', group: 'B' } },
    r: { tile: 'floor', obj: { type: 'rune', group: 'D' } },
  },
  objects: [
    { type: 'exit', x: 23, y: 6, w: 1, h: 2, to: 'zz_wo_yard', spawn: 'w' },
    { type: 'exit', x: 11, y: 13, w: 2, h: 1, to: 'zz_wo_fire', spawn: 'n' },
  ],
  spawns: { default: [11, 12], s: [11, 12], e: [22, 6] },
  props: { dark: 0.6, weather: 'none' },
  puzzle: { kind: 'mixed', goal: 'group:B & group:D', solvedFlag: 'zz_wo_lab.solved', relics: [] },
  hints: ['Each piece wears its group sign.', 'The eye wants the lamp.', 'A rune turns its neighbours.'],
  onEnter: null,
};
