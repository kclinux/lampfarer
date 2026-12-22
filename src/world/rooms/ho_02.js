// Hollow 2: APPROACH to the final arena (traversal exam + gauntlet + Waystone). Each relic
// once, in the order they were found, then a fight. 1) Windstep: a three-tile chasm crosses
// the room. 2) A fight in the middle hall: knights and shades. 3) Kindle: Gloam-bramble seals
// the stair north. 4) Prism: the stair door answers a crystal switch beyond a lava strip; fire
// north into the fixed mirror at its end and the shot turns west onto the switch. The door
// latches open. The Waystone waits on the top landing.
export default {
  id: 'ho_02',
  name: 'The Gloam Stair',
  region: 'hollow',
  w: 32,
  h: 22,
  layout: [
    '##############..################',
    '#TTTTTTTTTTTTT..TTTTTTTTTTTTTTT#',
    '#TTTTTTTTTTTTTDDTTTTTTTTTTTTTTT#',
    '#TTTsLLLLk.....,,.............T#',
    '#TTTTTTTTLT...T.......T......TT#',
    '#......t.......,,.......t...Y..#',
    '#....T....................T....#',
    '#TTTTTTTTTTTTTbbTTTTTTTTTTTTTTT#',
    '#..............................#',
    '#...T......,,........,,....T...#',
    '#......T..............T........#',
    '#..........T......T............#',
    '#....,,..................,,....#',
    '#...T......................T...#',
    '#oooooooooooooooooooooooooooooo#',
    '#oooooooooooooooooooooooooooooo#',
    '#oooooooooooooooooooooooooooooo#',
    '#....T.....,,......,,.....T....#',
    '#..........t......t............#',
    '#TT...........,,.............TT#',
    '#TTTTTTTTTTTTT..TTTTTTTTTTTTTTT#',
    '##############..################',
  ],
  legend: {
    s: { tile: 'floor', obj: { type: 'switch', group: 'P', mode: 'toggle' } },
    k: { tile: 'floor', obj: { type: 'mirror', orient: '\\', fixed: true } },
    D: { tile: 'floor', obj: { type: 'door', lock: 'group:P', latch: true } },
    b: { tile: 'floor', obj: { type: 'bramble', permanent: true } },
  },
  objects: [
    { type: 'exit', x: 14, y: 21, w: 2, h: 1, to: 'ho_01', spawn: 'n' },
    { type: 'exit', x: 14, y: 0, w: 2, h: 1, to: 'ho_03', spawn: 's' },
    { type: 'tablet', x: 2, y: 18, codex: 'tab_ho_2' },
    {
      type: 'sign',
      x: 22,
      y: 19,
      text: 'Below the Lantern the old stair goes down into the Gloam. Bring every gift you have.',
    },
    {
      type: 'waves',
      trigger: [8, 8, 14, 3],
      lock: true,
      waves: [
        [
          { kind: 'shade', x: 6, y: 10 },
          { kind: 'shade', x: 24, y: 10 },
          { kind: 'shade', x: 15, y: 12 },
        ],
        [
          { kind: 'knight', x: 15, y: 9 },
          { kind: 'shade', x: 5, y: 12 },
          { kind: 'shade', x: 25, y: 12 },
        ],
        [
          { kind: 'knight', x: 9, y: 9, elite: true },
          { kind: 'knight', x: 21, y: 9 },
          { kind: 'shade', x: 15, y: 12 },
          { kind: 'shade', x: 3, y: 8 },
        ],
      ],
    },
  ],
  spawns: { default: [14, 20], s: [14, 20], n: [14, 1] },
  props: { dark: 0.6, music: 'hollow', ambience: 'hollow', weather: 'gloam' },
  onEnter: null,
  map: [0, 1],
};
