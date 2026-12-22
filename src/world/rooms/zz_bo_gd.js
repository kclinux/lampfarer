// Bosses test arena (debug build only): a copy of gd_08, so a build of the `bosses` content set without the
// `levels` set can run the fight (ARCHITECTURE 1.5). A copy, not an import: content files do not import each
// other (ARCHITECTURE 1.4). Keep the layout and objects identical to gd_08; only the id, the exit and the map position
// (none here) differ, and tests/unit/bosses.fights.test.mjs holds the copy to that.
export default {
  id: 'zz_bo_gd',
  name: 'The Glass Throne',
  region: 'glimmerdeep',
  w: 28,
  h: 18,
  layout: [
    '############################',
    '#TTTTTTTTTTTTTTTTTTTTTTTTTT#',
    '#T........................T#',
    '#T..T......,,,,,,......T..T#',
    '#T......oo........oo......T#',
    '#T......oo..iiii..oo......T#',
    '#T.ooo..oo..iiii..oo..ooo.T#',
    '#T......oo..iiii..oo......T#',
    '#T......oo........oo......T#',
    '#T........................T#',
    '#T......oo........oo......T#',
    '#T......oo..iiii..oo......T#',
    '#T.ooo..oo..iiii..oo..ooo.T#',
    '#T......oo..iiii..oo......T#',
    '#T..T..................T..T#',
    '#TT..........,,..........TT#',
    '#TTTTTTTTTTTT..TTTTTTTTTTTT#',
    '#############..#############',
  ],
  objects: [
    { type: 'exit', x: 13, y: 17, w: 2, h: 1, to: 'zz_bo_cf', spawn: 's' },
    { type: 'boss', kind: 'glasswarden', x: 13, y: 9 },
  ],
  spawns: { default: [13, 16], s: [13, 16] },
  props: { dark: 0.45, music: 'subboss', ambience: 'cave', weather: 'snow' },
  onEnter: null,
};
