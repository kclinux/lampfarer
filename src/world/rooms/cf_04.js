// Cinderforge 4: TWIST on beams. One idea: the stone in the light's path is also the stone
// you need. Sunk in the lava it clears the beam and becomes the step beside the mirror.
// Solution: docs/LEVELS.md, cf_04.
export default {
  id: 'cf_04',
  name: 'The Crucible Walk',
  region: 'cinderforge',
  w: 24,
  h: 14,
  layout: [
    '####..##################',
    '#t..GG...........t.....#',
    '#.........LLLLL........#',
    '#.E.......LLMLL........#',
    '#.........LLLLL........#',
    '#....T.................#',
    '#......................#',
    '#.......B.....T........#',
    '#....T.................#',
    '#......................#',
    '#...........r..........#',
    '#.R....................#',
    '#t.........,,.........t#',
    '###########..###########',
  ],
  legend: {
    E: { tile: 'floor', obj: { type: 'emitter', dir: 'e' } },
    r: { tile: 'floor', obj: { type: 'receptor', group: 'A' } },
  },
  objects: [
    { type: 'exit', x: 11, y: 13, w: 2, h: 1, to: 'cf_03', spawn: 'n' },
    { type: 'exit', x: 4, y: 0, w: 2, h: 1, to: 'cf_05', spawn: 's' },
  ],
  spawns: { default: [11, 12], s: [11, 12], n: [4, 2] },
  props: { dark: 0.4, music: 'cinderforge', ambience: 'forge', weather: 'embers' },
  puzzle: { kind: 'beams', goal: 'group:A', solvedFlag: 'cf_04.solved', relics: [] },
  hints: [
    'The mirror in the lava sends the beam the wrong way, and you cannot reach it.',
    'A stone pushed into lava sinks and leaves a walkway. Beams cross walkways too.',
    'Push the stone east four times, then north three times so it sinks below the mirror. Stand on it and turn the mirror.',
  ],
  onEnter: null,
  map: [2, 2],
};
