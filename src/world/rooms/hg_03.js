// Hearthglade 3: TEACH runes (optional, open from the start). One idea: stepping onto a glyph
// flips it and every glyph touching it. A row of three, then a square of four. The Hollow
// uses this again (ho_01). Solution: docs/LEVELS.md, hg_03.
export default {
  id: 'hg_03',
  name: "The Lampwrights' Garden",
  region: 'hearthglade',
  w: 24,
  h: 14,
  layout: [
    '###########..###########',
    '#TT........,,........TT#',
    '#T....................T#',
    '#T..,,,,.......,,,,...T#',
    '#T..aaa.........bb....T#',
    '#T..,,,,.......,bb,...T#',
    '#T.............,,,,...T#',
    '#T.R..................T#',
    '#T......###DD###......T#',
    '#T......#......#......T#',
    '#T......#..C...#......T#',
    '#T......########......T#',
    '#TT,,,,,,,,,,,,,,,,,,TT#',
    '########################',
  ],
  legend: {
    a: { tile: 'floor', obj: { type: 'rune', group: 'A' } },
    b: { tile: 'floor', obj: { type: 'rune', group: 'B' } },
    D: { tile: 'floor', obj: { type: 'door', lock: 'solved', latch: true } },
  },
  objects: [
    { type: 'exit', x: 11, y: 0, w: 2, h: 1, to: 'hg_02', spawn: 's' },
    { type: 'chest', x: 11, y: 10, loot: { heart: 1, glim: 20 } },
    {
      type: 'sign',
      x: 20,
      y: 2,
      text: 'Here the Lampwrights practiced their glyphs. Light every one and the bower opens.',
    },
  ],
  spawns: { default: [11, 1], n: [11, 1] },
  props: { dark: 0.1, music: 'hearthglade', ambience: 'village', weather: 'motes' },
  puzzle: { kind: 'runes', goal: 'group:A & group:B', solvedFlag: 'hg_03.solved', relics: [] },
  hints: [
    'Step onto a glyph. Watch which glyphs change with it.',
    'A glyph flips itself and the glyphs beside it. Step onto the middle of the row from above.',
    'Row: step onto the middle one from outside. Square: walk onto each of the four once, without stepping off.',
  ],
  onEnter: null,
  map: [2, 2],
};
