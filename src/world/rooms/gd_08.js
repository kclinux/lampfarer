// Glimmerdeep 8: SUB-BOSS ARENA, The Glass Warden (DESIGN 8). Two pit lanes split the floor
// into three bands, and four short pit bars sit at the sides: each is two or four tiles, so a
// blink (Windstep) gets you behind the Warden when its shield faces you. The ice pads mark
// where it lays ice. Pillars in the corners break its prismatic beams.
export default {
  id: 'gd_08',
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
    { type: 'exit', x: 13, y: 17, w: 2, h: 1, to: 'gd_07', spawn: 'n' },
    { type: 'boss', kind: 'glasswarden', x: 13, y: 9 },
  ],
  spawns: { default: [13, 16], s: [13, 16] },
  props: { dark: 0.45, music: 'subboss', ambience: 'cave', weather: 'snow' },
  onEnter: null,
  map: [1, 0],
};
