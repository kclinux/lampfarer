// Bosses test arena (debug build only): a copy of ho_03, so a build of the `bosses` content set without the
// `levels` set can run the fight (ARCHITECTURE 1.5). A copy, not an import: content files do not import each
// other (ARCHITECTURE 1.4). Keep the layout and objects identical to ho_03; only the id, the exit and the map position
// (none here) differ, and tests/unit/bosses.fights.test.mjs holds the copy to that.
export default {
  id: 'zz_bo_ho',
  name: 'The Heart of the Hollow',
  region: 'hollow',
  w: 30,
  h: 20,
  layout: [
    '##############################',
    '#TTTTTTTTTTTTTTTTTTTTTTTTTTTT#',
    '#TTT,,,,,,,,,,,,,,,,,,,,,,TTT#',
    '#TT,,,,,,,,,,,,,,,,,,,,,,,,TT#',
    '#T,,,,,,,,,,,,,,,,,,,,,,,,,,T#',
    '#T..........................T#',
    '#T..........................T#',
    '#T..........................T#',
    '#T..T....................T..T#',
    '#T.V......................V.T#',
    '#T..........................T#',
    '#T..........................T#',
    '#T..........................T#',
    '#T..........................T#',
    '#T..........................T#',
    '#T..........................T#',
    '#T.V......................V.T#',
    '#TT...........,,...........TT#',
    '#TTTTTTTTTTTTT..TTTTTTTTTTTTT#',
    '##############..##############',
  ],
  legend: {
    V: { tile: 'floor', obj: { type: 'brazier', group: 'V', timed: 20 } },
  },
  objects: [
    { type: 'exit', x: 14, y: 19, w: 2, h: 1, to: 'zz_bo_tw', spawn: 's' },
    { type: 'mirror', x: 8, y: 13, orient: '/', fixed: true, id: 'mirror_w' },
    { type: 'mirror', x: 21, y: 13, orient: '\\', fixed: true, id: 'mirror_e' },
    { type: 'boss', kind: 'colossus', x: 14, y: 3 },
  ],
  spawns: { default: [14, 18], s: [14, 18] },
  props: { dark: 0.55, music: 'colossus', ambience: 'hollow', weather: 'gloam' },
  onEnter: null,
};
