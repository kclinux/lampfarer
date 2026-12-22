// Glimmerdeep 6: TWIST on Windstep. One idea: four tiles is one too far, so fill one.
// A stone pushed into a pit falls and leaves floor. Only one row has ground on the far side.
// Solution: docs/LEVELS.md, gd_06.
export default {
  id: 'gd_06',
  name: 'The Sunken Stair',
  region: 'glimmerdeep',
  w: 24,
  h: 14,
  layout: [
    '#################..#####',
    '#TTTTTTTooooTTTTTGGTTTT#',
    '#T......ooooT....,,...T#',
    '#T......ooooT....P....T#',
    '#T......oooo..B.......T#',
    '#T......ooooT.........T#',
    '....T...ooooT.........T#',
    '........ooooT.........T#',
    '#T......ooooT.........T#',
    '#T..B...ooooT...........',
    '#T......ooooT...........',
    '#TR.....ooooT.......R.T#',
    '#TTTTTTTooooTTTTTTTTTTT#',
    '########################',
  ],
  objects: [
    { type: 'exit', x: 0, y: 6, w: 1, h: 2, to: 'gd_05', spawn: 'e' },
    { type: 'exit', x: 17, y: 0, w: 2, h: 1, to: 'gd_07', spawn: 's' },
    { type: 'exit', x: 23, y: 9, w: 1, h: 2, to: 'gd_03', spawn: 'e' },
    { type: 'tablet', x: 20, y: 6, codex: 'tab_gd_4' },
  ],
  spawns: { default: [1, 6], w: [1, 6], n: [17, 2], e: [22, 9] },
  props: { dark: 0.6, music: 'glimmerdeep', ambience: 'cave', weather: 'snow' },
  puzzle: { kind: 'mixed', goal: 'group:A', solvedFlag: 'gd_06.solved', relics: ['windstep'] },
  hints: [
    'The chasm is four tiles wide. Windstep crosses three.',
    'A stone pushed into a pit falls and fills it. Only one row has ground to land on across the chasm.',
    'Push the stone east once, north five times, then east three times into the pit. Stand there and blink east.',
  ],
  onEnter: null,
  map: [1, 2],
};
