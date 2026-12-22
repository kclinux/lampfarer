// Hearthglade: the Ember Ring. Repeatable wave trial (DESIGN 2). The sign opens the ring
// screen; waves and rewards live in ECONOMY.ring (src/world/economy.js), positions in this
// room's tile coordinates. Pillars give cover; the ring of ember-floor is the arena.
export default {
  id: 'hg_ring',
  name: 'The Ember Ring',
  region: 'hearthglade',
  w: 28,
  h: 18,
  layout: [
    '#############..#############',
    '#TTTTTTTTTTTT..TTTTTTTTTTTT#',
    '#TT.....t.....,.....t....TT#',
    '#T........................T#',
    '#T...,,,,,,,,,,,,,,,,,,...T#',
    '#T...,................,...T#',
    '#T...,...T........T...,...T#',
    '#T...,................,...T#',
    '#T...,................,...T#',
    '#T...,................,...T#',
    '#T...,................,...T#',
    '#T...,...T........T...,...T#',
    '#T...,................,...T#',
    '#T...,,,,,,,,,,,,,,,,,,...T#',
    '#T........................T#',
    '#TT.....t..........t.....TT#',
    '#TTTTTTTTTTTTTTTTTTTTTTTTTT#',
    '############################',
  ],
  objects: [
    { type: 'exit', x: 13, y: 0, w: 2, h: 1, to: 'hg_01', spawn: 's' },
    { type: 'sign', x: 11, y: 2, opens: 'ring', text: 'The Ember Ring. Step in and the flames will test you.' },
  ],
  spawns: { default: [13, 2], n: [13, 2] },
  props: { dark: 0.3, music: 'hearthglade', ambience: 'village', weather: 'embers' },
  onEnter: null,
  map: [1, 2],
};
