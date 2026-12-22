// Hollow 3: FINAL ARENA, The Hollow Colossus (DESIGN 8). 30x20. Its torso fills the top
// rows (the floor2 band); the hands roam the open floor below. Phase 2: four timed braziers
// (group V, 20 s each) at the corners of the floor; lighting all four with Kindle drops the
// Gloam veil (the boss code reads group V). Phase 3: the floor breaks into islands (boss code)
// and the two fixed mirrors (ids mirror_w, mirror_e) can turn its eye-beam back with Prism.
// Pillars by the upper braziers give cover from the eye-beam sweep.
export default {
  id: 'ho_03',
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
    { type: 'exit', x: 14, y: 19, w: 2, h: 1, to: 'ho_02', spawn: 'n' },
    { type: 'mirror', x: 8, y: 13, orient: '/', fixed: true, id: 'mirror_w' },
    { type: 'mirror', x: 21, y: 13, orient: '\\', fixed: true, id: 'mirror_e' },
    { type: 'boss', kind: 'colossus', x: 14, y: 3 },
  ],
  spawns: { default: [14, 18], s: [14, 18] },
  props: { dark: 0.55, music: 'colossus', ambience: 'hollow', weather: 'gloam' },
  onEnter: null,
  map: [0, 0],
};
