// Glimmerdeep 7: SUB-BOSS APPROACH (gauntlet + Waystone). Three waves on the frozen choir
// floor before the Glass Warden. Secret: a moth on a ledge across three pits in the north-west
// corner (Windstep), in plain view from the Waystone path.
export default {
  id: 'gd_07',
  name: 'The Frozen Choir',
  region: 'glimmerdeep',
  w: 32,
  h: 14,
  layout: [
    '##########################..####',
    '#TTTTTTTTTTTTTTTTTTTTTTTTT..TTT#',
    '#x..ooo........,,,...........TT#',
    '#...ooo......t.....T.....Y.....#',
    '#TTTooo..........,,,...........#',
    '#TTTTTT....T..........,,......T#',
    '#......,,,.......T........p....#',
    '#..T..........,,..........T....#',
    '#......T.............,,,.......#',
    '#...n......,,........T.......n.#',
    '#.......T...........,,......T..#',
    '#TT....p.........,,........TTTT#',
    '#TTTTTTTTTTTTTTTT..TTTTTTTTTTTT#',
    '#################..#############',
  ],
  legend: {
    n: { tile: 'floor', obj: { type: 'node', kind: 'glass' } },
  },
  objects: [
    { type: 'exit', x: 17, y: 13, w: 2, h: 1, to: 'gd_06', spawn: 'n' },
    { type: 'exit', x: 26, y: 0, w: 2, h: 1, to: 'gd_08', spawn: 's' },
    { type: 'moth', x: 1, y: 2, id: 'moth_gd_2' },
    { type: 'tablet', x: 10, y: 6, codex: 'tab_gd_2' },
    {
      type: 'waves',
      trigger: [9, 4, 14, 6],
      lock: true,
      waves: [
        [
          { kind: 'bat', x: 12, y: 3 },
          { kind: 'bat', x: 20, y: 7 },
          { kind: 'bat', x: 8, y: 9 },
        ],
        [
          { kind: 'shardback', x: 21, y: 5 },
          { kind: 'shardback', x: 9, y: 8 },
          { kind: 'frostcaster', x: 24, y: 9 },
        ],
        [
          { kind: 'shardback', x: 15, y: 8, elite: true },
          { kind: 'bat', x: 10, y: 4 },
          { kind: 'bat', x: 22, y: 4 },
          { kind: 'frostcaster', x: 6, y: 10 },
        ],
      ],
    },
  ],
  spawns: { default: [17, 12], s: [17, 12], n: [26, 1] },
  props: { dark: 0.5, music: 'glimmerdeep', ambience: 'cave', weather: 'snow' },
  onEnter: null,
  map: [1, 1],
};
