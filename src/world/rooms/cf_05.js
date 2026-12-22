// Cinderforge 5: RELIC ROOM (Prism) and its TEACH. One idea: your shots now bounce off
// mirrors. Two crystals sit in sealed niches; each can only be struck by a shot turned by
// the mirror below it. Solver assumes Prism.
export default {
  id: 'cf_05',
  name: 'The Prism Vault',
  region: 'cinderforge',
  w: 24,
  h: 14,
  layout: [
    '###########..###########',
    '###S#######GG#######S###',
    '###.#t............t#.###',
    '###.#..............#.###',
    '###.#....,,,,,,....#.###',
    '#.LWL...,,,C,,,....LML.#',
    '#.T.T...,,,,,,,....T.T.#',
    '#......................#',
    '#......................#',
    '#..t...............t...#',
    '#......................#',
    '#.R....................#',
    '#.........,,,,.........#',
    '###########..###########',
  ],
  legend: {
    W: { tile: 'floor', obj: { type: 'mirror', orient: '\\', fixed: true } },
    M: { tile: 'floor', obj: { type: 'mirror', orient: '/', fixed: true } },
  },
  objects: [
    { type: 'trigger', x: 10, y: 4, w: 3, h: 3, once: true, when: 'relic:prism', cutscene: 'cs_relic_prism' },
    { type: 'exit', x: 11, y: 13, w: 2, h: 1, to: 'cf_04', spawn: 'n' },
    { type: 'exit', x: 11, y: 0, w: 2, h: 1, to: 'cf_06', spawn: 's' },
    { type: 'chest', x: 11, y: 5, loot: { relic: 'prism' } },
    { type: 'tablet', x: 6, y: 9, codex: 'tab_cf_3' },
  ],
  spawns: { default: [11, 12], s: [11, 12], n: [11, 2] },
  props: { dark: 0.45, music: 'cinderforge', ambience: 'forge', weather: 'embers' },
  puzzle: { kind: 'switches', goal: 'group:A', solvedFlag: 'cf_05.solved', relics: ['prism'] },
  hints: [
    'Open the vault chest. What it holds bends your shots.',
    'With the Prism, a shot that hits a mirror turns the way the mirror slants. Each crystal hides above a mirror.',
    'Shoot west at the west mirror from close by, and east at the east mirror. Each shot turns north into a crystal.',
  ],
  onEnter: null,
  map: [2, 1],
};
