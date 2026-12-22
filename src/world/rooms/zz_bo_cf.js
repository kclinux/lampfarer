// Bosses test arena (debug build only): a copy of cf_08, so a build of the `bosses` content set without the
// `levels` set can run the fight (ARCHITECTURE 1.5). A copy, not an import: content files do not import each
// other (ARCHITECTURE 1.4). Keep the layout and objects identical to cf_08; only the id, the exit and the map position
// (none here) differ, and tests/unit/bosses.fights.test.mjs holds the copy to that.
export default {
  id: 'zz_bo_cf',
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
    { type: 'exit', x: 13, y: 17, w: 2, h: 1, to: 'zz_bo_ho', spawn: 's' },
    { type: 'mirror', x: 5, y: 4, orient: '\\', fixed: true, id: 'mirror_nw' },
    { type: 'mirror', x: 22, y: 4, orient: '/', fixed: true, id: 'mirror_ne' },
    { type: 'mirror', x: 5, y: 13, orient: '/', fixed: true, id: 'mirror_sw' },
    { type: 'mirror', x: 22, y: 13, orient: '\\', fixed: true, id: 'mirror_se' },
    { type: 'boss', kind: 'bellowsking', x: 13, y: 8 },
  ],
  spawns: { default: [13, 16], s: [13, 16] },
  props: { dark: 0.3, music: 'subboss', ambience: 'forge', weather: 'embers' },
  onEnter: null,
};
