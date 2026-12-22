// Cinderforge 7: SUB-BOSS APPROACH (gauntlet + Waystone). Three waves among the bellows pits:
// imps, then hounds, then a golem with an elite hound. Secret: a moth behind a bramble in the
// north-west corner (Kindle).
export default {
  id: 'cf_07',
  name: 'The Bellows Gallery',
  region: 'cinderforge',
  w: 32,
  h: 14,
  layout: [
    '##########################..####',
    '#TTTTTTTTTTTTTTTTTTTTTTTTT..TTT#',
    '#xb......LLLL.......,,.........#',
    '#TT......LLLL.....T.....Y......#',
    '#..T.....,,,.........n.......T.#',
    '#.............T..........,,....#',
    '#.....p.....LLL........T.......#',
    '#..T........LLL...............p#',
    '#........T.........,,,.....T...#',
    '...........,,.......T..........#',
    '.....n.........T.........p.....#',
    '#TT.......,,..........T......TT#',
    '#TTTTTTTTTTTTTTTTTTTTTTTTTTTTTT#',
    '################################',
  ],
  legend: {
    n: { tile: 'floor', obj: { type: 'node', kind: 'ore' } },
    b: { tile: 'floor', obj: { type: 'bramble', permanent: true } },
  },
  objects: [
    { type: 'exit', x: 0, y: 9, w: 1, h: 2, to: 'cf_06', spawn: 'e' },
    { type: 'exit', x: 26, y: 0, w: 2, h: 1, to: 'cf_08', spawn: 's' },
    { type: 'moth', x: 1, y: 2, id: 'moth_cf_3' },
    { type: 'tablet', x: 6, y: 4, codex: 'tab_cf_4' },
    {
      type: 'waves',
      trigger: [12, 7, 6, 4],
      lock: true,
      waves: [
        [
          { kind: 'imp', x: 16, y: 5 },
          { kind: 'imp', x: 8, y: 9 },
          { kind: 'imp', x: 24, y: 7 },
        ],
        [
          { kind: 'hound', x: 18, y: 10 },
          { kind: 'hound', x: 6, y: 7 },
          { kind: 'imp', x: 22, y: 4 },
        ],
        [
          { kind: 'golem', x: 17, y: 8 },
          { kind: 'hound', x: 10, y: 5, elite: true },
          { kind: 'imp', x: 25, y: 9 },
          { kind: 'imp', x: 7, y: 10 },
        ],
      ],
    },
  ],
  spawns: { default: [1, 9], w: [1, 9], n: [26, 1] },
  props: { dark: 0.35, music: 'cinderforge', ambience: 'forge', weather: 'embers' },
  onEnter: null,
  map: [4, 1],
};
