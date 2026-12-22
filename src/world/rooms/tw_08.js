// Thornwood 8: SUB-BOSS ARENA, The Briarmother (DESIGN 8). She is rooted at the center.
// Four bramble anchors stand at (6,4), (21,4), (6,12) and (21,12): the boss code spawns them
// there as parts (Boss.part); burning all four with Kindle stuns her open. The tiles round
// each anchor are kept clear so a shot can reach it from two sides. Pillars give cover from
// seed volleys; the rings of floor2 mark where her roots erupt.
export default {
  id: 'tw_08',
  name: "The Briarmother's Thicket",
  region: 'thornwood',
  w: 28,
  h: 18,
  layout: [
    '############################',
    '#TTTTTTTTTTTTTTTTTTTTTTTTTT#',
    '#TT......................TT#',
    '#T........................T#',
    '#T........................T#',
    '#T.......,,,,,,,,,,.......T#',
    '#T.......,........,.......T#',
    '#T.......,........,.......T#',
    '#T..T....,........,....T..T#',
    '#T.......,........,.......T#',
    '#T.......,........,.......T#',
    '#T.......,,,,,,,,,,.......T#',
    '#T........................T#',
    '#T........................T#',
    '#T........T......T........T#',
    '#TT..........,,..........TT#',
    '#TTTTTTTTTTTT..TTTTTTTTTTTT#',
    '#############..#############',
  ],
  objects: [
    { type: 'exit', x: 13, y: 17, w: 2, h: 1, to: 'tw_07', spawn: 'n' },
    { type: 'boss', kind: 'briarmother', x: 13, y: 8 },
  ],
  spawns: { default: [13, 16], s: [13, 16] },
  props: { dark: 0.35, music: 'subboss', ambience: 'forest', weather: 'leaves' },
  onEnter: null,
  map: [3, 0],
};
