// Thornwood 5: RELIC ROOM (Kindle) and its TEACH. One idea: your shots now carry flame. They
// light braziers and burn brambles, and a bramble in the way of a brazier must burn first.
// The relic chest is on the dais; the solver assumes Kindle (puzzle.relics).
export default {
  id: 'tw_05',
  name: 'The Rootfire Shrine',
  region: 'thornwood',
  w: 24,
  h: 14,
  layout: [
    '########################',
    '#TTTTTTTTTTTTTTTTTTTTTT#',
    '#TT.....,,,,,,,,.....TT#',
    '#T...t..,,,,,,..t....TT#',
    '#T......,,,C,,,.....F.T#',
    '#T......,,,,,,,.......T#',
    '#T....................G.',
    '#T....................G.',
    '#T................TTTTT#',
    '#T................%.FTT#',
    '#T.R..............TTTTT#',
    '#TT........,,.......TTT#',
    '#TTTTTTTTTT,,TTTTTTTTTT#',
    '###########..###########',
  ],
  objects: [
    { type: 'trigger', x: 10, y: 3, w: 3, h: 3, once: true, when: 'relic:kindle', cutscene: 'cs_relic_kindle' },
    { type: 'exit', x: 11, y: 13, w: 2, h: 1, to: 'tw_04', spawn: 'n' },
    { type: 'exit', x: 23, y: 6, w: 1, h: 2, to: 'tw_06', spawn: 'w' },
    { type: 'chest', x: 11, y: 4, loot: { relic: 'kindle' } },
    { type: 'tablet', x: 4, y: 5, codex: 'tab_tw_3' },
  ],
  spawns: { default: [11, 12], s: [11, 12], e: [21, 6] },
  props: { dark: 0.3, music: 'thornwood', ambience: 'forest', weather: 'motes' },
  puzzle: { kind: 'braziers', goal: 'group:A', solvedFlag: 'tw_05.solved', relics: ['kindle'] },
  hints: [
    'Open the shrine chest first. What it holds changes what your shots can do.',
    'Kindled shots light braziers and burn brambles. Both braziers must burn to open the gate.',
    'Shoot the north brazier from anywhere along its row. Burn the bramble west of the south brazier, then shoot through the gap.',
  ],
  onEnter: null,
  map: [1, 1],
};
