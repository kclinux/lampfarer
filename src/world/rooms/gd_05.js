// Glimmerdeep 5: RELIC ROOM (Windstep) and its TEACH. One idea: your dash now blinks over
// gaps, one, two, then three tiles wide, and lands on the first solid tile beyond.
// Islets step up the gap: 1, 2, 3. The plate is on the last islet. Solver assumes Windstep.
export default {
  id: 'gd_05',
  name: 'The Shrine of Windstep',
  region: 'glimmerdeep',
  w: 24,
  h: 14,
  layout: [
    '########################',
    '#TTTTTTTTTTTTTTTTTTTTTT#',
    '#T.....#ooooooooo.....T#',
    '#T.....#ooooooooo.....T#',
    '#T.,,,.#ooooooooo.....T#',
    '#T.,C,.#ooooooooo.....T#',
    '#T.,,,.#o.oooPooo.....G.',
    '#T.....#ooooooooo.....G.',
    '#T......ooooooooo.....T#',
    '#T......o.ooooooo.....T#',
    '#T......ooooooooo...R.T#',
    '#TR.....ooooooooo.....T#',
    '#TT..TTTTTTTTTTTTTTTTTT#',
    '###..###################',
  ],
  objects: [
    { type: 'trigger', x: 3, y: 4, w: 3, h: 3, once: true, when: 'relic:windstep', cutscene: 'cs_relic_windstep' },
    { type: 'exit', x: 3, y: 13, w: 2, h: 1, to: 'gd_04', spawn: 'n' },
    { type: 'exit', x: 23, y: 6, w: 1, h: 2, to: 'gd_06', spawn: 'w' },
    { type: 'chest', x: 4, y: 5, loot: { relic: 'windstep' } },
    { type: 'tablet', x: 2, y: 3, codex: 'tab_gd_3' },
    { type: 'torch', x: 6, y: 2 },
  ],
  spawns: { default: [3, 12], s: [3, 12], e: [21, 6] },
  props: { dark: 0.6, music: 'glimmerdeep', ambience: 'cave', weather: 'snow' },
  puzzle: { kind: 'mixed', goal: 'group:A', solvedFlag: 'gd_05.solved', relics: ['windstep'] },
  hints: [
    'Open the shrine chest. What it holds lets your dash cross the dark.',
    'A Windstep dash crosses up to three tiles of chasm if there is ground to land on. Each islet is one step further.',
    'From the shore beside the near islet, blink east. Then blink north, then east to the plate, then east to the far shore.',
  ],
  onEnter: null,
  map: [0, 2],
};
