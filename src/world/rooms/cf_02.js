// Cinderforge 2: TEACH beams and mirrors. One idea: the light goes where the mirrors send it.
// Press E beside a mirror to turn it. Guide the beam to the receptor.
export default {
  id: 'cf_02',
  name: 'The Lens Room',
  region: 'cinderforge',
  w: 24,
  h: 14,
  layout: [
    '########################',
    '#..t..............t....#',
    '#.....E................#',
    '#......................#',
    '#................r.....#',
    '#........LLLLL.........#',
    '.........LLLLL........G.',
    '.........LLLLL........G.',
    '#........LLLLL.........#',
    '#.....M..........W.....#',
    '#......................#',
    '#.R....................#',
    '#..t..............t....#',
    '########################',
  ],
  legend: {
    E: { tile: 'floor', obj: { type: 'emitter', dir: 's' } },
    r: { tile: 'floor', obj: { type: 'receptor', group: 'A' } },
  },
  objects: [
    { type: 'exit', x: 0, y: 6, w: 1, h: 2, to: 'cf_01', spawn: 'e' },
    { type: 'exit', x: 23, y: 6, w: 1, h: 2, to: 'cf_03', spawn: 'w' },
  ],
  spawns: { default: [1, 6], w: [1, 6], e: [21, 6] },
  props: { dark: 0.4, music: 'cinderforge', ambience: 'forge', weather: 'embers' },
  puzzle: { kind: 'beams', goal: 'group:A', solvedFlag: 'cf_02.solved', relics: [] },
  hints: [
    'The receptor wakes when the beam touches it. Follow the light from the lamp.',
    'Stand beside a mirror and turn it. Each mirror bends the beam a quarter turn.',
    'Turn the west mirror so the beam runs east. Turn the east mirror so it runs north into the receptor.',
  ],
  onEnter: null,
  map: [1, 3],
};
