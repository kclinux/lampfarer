// Thornwood 7: SUB-BOSS APPROACH (gauntlet + Waystone). Three waves in the glade before the
// Briarmother's hollow; the Waystone waits by the arena path. Secret (Prism, late game): a
// crystal sealed above a fixed mirror opens the nook with a chest. Moth in the south-east
// tree-pocket, visible from the glade.
export default {
  id: 'tw_07',
  name: 'Briarwatch',
  region: 'thornwood',
  w: 32,
  h: 14,
  layout: [
    '##########################..####',
    '#TTTTTTTsTTTTC.TTTTTTTTTTT..TTT#',
    '#TTTTTTT.TTTT..TTTT.......,,TTT#',
    '#TT....T.T..TgT..........Y..TTT#',
    '#T.....~m~......,,,......T....T#',
    '#T,,...T.T.T......,,,.......TTT#',
    '.......,,,.......T.........,..T#',
    '.......,,,....p.............n.T#',
    '#T.......T.........,,,.......TT#',
    '#T..n.......,,,.......T........#',
    '#TT.......T..........,,.....TTT#',
    '#TTT..p.........T...........TxT#',
    '#TTTT.....,,,.........n........#',
    '################################',
  ],
  legend: {
    n: { tile: 'floor', obj: { type: 'node', kind: 'resin' } },
    m: { tile: 'floor', obj: { type: 'mirror', orient: '/', fixed: true } },
    s: { tile: 'floor', obj: { type: 'switch', group: 'S', mode: 'toggle' } },
    g: { tile: 'floor', obj: { type: 'gate', group: 'S' } },
  },
  objects: [
    { type: 'exit', x: 0, y: 6, w: 1, h: 2, to: 'tw_06', spawn: 'e' },
    { type: 'exit', x: 26, y: 0, w: 2, h: 1, to: 'tw_08', spawn: 's' },
    { type: 'chest', x: 13, y: 1, loot: { glim: 40, resin: 3 } },
    { type: 'moth', x: 29, y: 11, id: 'moth_tw_2' },
    { type: 'tablet', x: 20, y: 2, codex: 'tab_tw_4' },
    { type: 'enemy', kind: 'spitter', x: 22, y: 10 },
    {
      type: 'waves',
      trigger: [10, 4, 10, 6],
      lock: true,
      waves: [
        [
          { kind: 'thornling', x: 12, y: 6 },
          { kind: 'thornling', x: 18, y: 9 },
          { kind: 'thornling', x: 15, y: 5 },
        ],
        [
          { kind: 'boar', x: 20, y: 7 },
          { kind: 'spitter', x: 12, y: 9 },
          { kind: 'spitter', x: 22, y: 5 },
        ],
        [
          { kind: 'thornling', x: 16, y: 8, elite: true },
          { kind: 'wisp', x: 11, y: 4 },
          { kind: 'wisp', x: 19, y: 6 },
          { kind: 'boar', x: 14, y: 6 },
        ],
      ],
    },
  ],
  spawns: { default: [1, 6], w: [1, 6], n: [26, 1] },
  props: { dark: 0.3, music: 'thornwood', ambience: 'forest', weather: 'leaves' },
  onEnter: null,
  map: [3, 1],
};
