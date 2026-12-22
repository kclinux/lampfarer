// Cinderforge 8: SUB-BOSS ARENA, The Bellows King (DESIGN 8). Four fixed mirrors stand near the
// corners (ids mirror_nw/ne/sw/se). A Prism shot fired along a wall turns at a mirror and
// crosses the arena, so the open vent on its back can be hit while you face it. The lava
// corners are where phase 2's creeping lava starts. Pillars at the sides block its breath.
export default {
  id: 'cf_08',
  name: 'The Furnace Heart',
  region: 'cinderforge',
  w: 28,
  h: 18,
  layout: [
    '############################',
    '#TTTTTTTTTTTTTTTTTTTTTTTTTT#',
    '#TLL....................LLT#',
    '#TL......................LT#',
    '#T........................T#',
    '#T........................T#',
    '#T........................T#',
    '#T........................T#',
    '#T..T..................T..T#',
    '#T........................T#',
    '#T........................T#',
    '#T........................T#',
    '#T........................T#',
    '#T........................T#',
    '#TL......................LT#',
    '#TLL.........,,.........LLT#',
    '#TTTTTTTTTTTT..TTTTTTTTTTTT#',
    '#############..#############',
  ],
  objects: [
    { type: 'exit', x: 13, y: 17, w: 2, h: 1, to: 'cf_07', spawn: 'n' },
    { type: 'mirror', x: 5, y: 4, orient: '\\', fixed: true, id: 'mirror_nw' },
    { type: 'mirror', x: 22, y: 4, orient: '/', fixed: true, id: 'mirror_ne' },
    { type: 'mirror', x: 5, y: 13, orient: '/', fixed: true, id: 'mirror_sw' },
    { type: 'mirror', x: 22, y: 13, orient: '\\', fixed: true, id: 'mirror_se' },
    { type: 'boss', kind: 'bellowsking', x: 13, y: 8 },
  ],
  spawns: { default: [13, 16], s: [13, 16] },
  props: { dark: 0.3, music: 'subboss', ambience: 'forge', weather: 'embers' },
  onEnter: null,
  map: [4, 0],
};
