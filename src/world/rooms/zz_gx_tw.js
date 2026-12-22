// gfx test room (debug builds only): every tile kind of the thornwood tileset in one screen.
// Walk east for the next region's test room, west for the one before.
export default {
  id: 'zz_gx_tw',
  name: 'Tile Test: thornwood',
  region: 'thornwood',
  w: 24,
  h: 14,
  layout: [
    '########################',
    '#TT....,,,....###......#',
    '#T....,,,,,...###.iiii.#',
    '#......,,,......#.iiii.#',
    '#..ooo..........#.iiii.#',
    '#..ooo...T.............#',
    '#..ooo.......~~~~~.....#',
    '...........T.~~=~~......',
    '#..LLLL......~~=~~..T..#',
    '#..L=LL......~~~~~.....#',
    '#..LLLL..##.........TT.#',
    '#........##...,,....TTT#',
    '#.............,,..TTTTT#',
    '########################',
  ],
  objects: [
    { type: 'exit', x: 23, y: 7, w: 1, h: 1, to: 'zz_gx_gd', spawn: 'w' },
    { type: 'exit', x: 0, y: 7, w: 1, h: 1, to: 'zz_gx_hg', spawn: 'e' },
  ],
  spawns: { default: [2, 7], w: [1, 7], e: [22, 7] },
  props: { dark: 0.15, weather: 'leaves' },
  onEnter: null,
};
