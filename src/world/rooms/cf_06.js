// Cinderforge 6: TWIST on Prism and beams. One idea: one mirror serves two masters. Turned
// one way it carries the beam to the receptor; turned the other it carries your shot to the
// crystal. The crystal stays lit, so do the shot first. Solution: docs/LEVELS.md, cf_06.
export default {
  id: 'cf_06',
  name: 'The Shared Lens',
  region: 'cinderforge',
  w: 24,
  h: 14,
  layout: [
    '########################',
    '#t....................t#',
    '#......................#',
    '#....T...........T.....#',
    '#......................#',
    '#......................#',
    '#.........T#####TT.....#',
    '#.E........LWLLLS#.....#',
    '#..........#.#####.....#',
    '...........#.#..........',
    '.............#..........',
    '#.R.........r..........#',
    '#t.........,,.........t#',
    '###########..###########',
  ],
  legend: {
    E: { tile: 'floor', obj: { type: 'emitter', dir: 'e' } },
    r: { tile: 'floor', obj: { type: 'receptor', group: 'A' } },
    S: { tile: 'floor', obj: { type: 'switch', group: 'A', mode: 'toggle' } },
  },
  objects: [
    { type: 'exit', x: 11, y: 13, w: 2, h: 1, to: 'cf_05', spawn: 'n' },
    { type: 'exit', x: 23, y: 9, w: 1, h: 2, to: 'cf_07', spawn: 'w' },
    { type: 'exit', x: 0, y: 9, w: 1, h: 2, to: 'cf_03', spawn: 'e' },
    { type: 'door', x: 22, y: 9, lock: 'solved', latch: true },
    { type: 'door', x: 22, y: 10, lock: 'solved', latch: true },
  ],
  spawns: { default: [11, 12], s: [11, 12], e: [21, 9], w: [1, 9] },
  props: { dark: 0.45, music: 'cinderforge', ambience: 'forge', weather: 'embers' },
  puzzle: { kind: 'mixed', goal: 'group:A', solvedFlag: 'cf_06.solved', relics: ['prism'] },
  hints: [
    'The receptor and the crystal both need the center mirror, and they need it turned opposite ways.',
    'A struck crystal stays lit. The beam only matters at the end.',
    'Turn the mirror to /. Shoot north at it from below so the shot turns east into the crystal. Turn the mirror back.',
  ],
  onEnter: null,
  map: [3, 1],
};
