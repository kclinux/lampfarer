// Hollow 1: TWIST on runes (taught in hg_03). One idea: the glyph floor can only be crossed
// on the glyphs themselves, so every step you take flips something. Light all nine.
// Solution: docs/LEVELS.md, ho_01.
export default {
  id: 'ho_01',
  name: 'The Glyph Stair',
  region: 'hollow',
  w: 24,
  h: 14,
  layout: [
    '##########....##########',
    '#TTTTTTTTT....TTTTTTTTT#',
    '#T........DDDD........T#',
    '#T..t....#####....t...T#',
    '#T.......#aaa#........T#',
    '#T.......#aaa#........T#',
    '#T.......#aaa#........T#',
    '#T.......##.##........T#',
    '#T....................T#',
    '#T.R..t...........t...T#',
    '#T....................T#',
    '#TT..................TT#',
    '#TTTTTTTTTT,,TTTTTTTTTT#',
    '###########..###########',
  ],
  legend: {
    a: { tile: 'floor', obj: { type: 'rune', group: 'A' } },
    D: { tile: 'floor', obj: { type: 'door', lock: 'solved', latch: true } },
  },
  objects: [
    { type: 'exit', x: 11, y: 13, w: 2, h: 1, to: 'hg_01', spawn: 'n' },
    { type: 'exit', x: 10, y: 0, w: 4, h: 1, to: 'ho_02', spawn: 's' },
    { type: 'tablet', x: 20, y: 6, codex: 'tab_ho_1' },
  ],
  spawns: { default: [11, 12], s: [11, 12], n: [9, 2] },
  props: { dark: 0.6, music: 'hollow', ambience: 'hollow', weather: 'gloam' },
  puzzle: { kind: 'runes', goal: 'group:A', solvedFlag: 'ho_01.solved', relics: [] },
  hints: [
    'There is only one way onto the glyph floor, and every glyph you enter flips its neighbors.',
    'You can step back out the way you came. Count how many times each glyph will flip.',
    'From the foot of the stair, enter: up, up, left, up, down, down, right, right, up, up, down.',
  ],
  onEnter: null,
  map: [0, 2],
};
