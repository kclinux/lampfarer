// gfx test room (debug builds only): the palest floor of the game, to judge effects on at 1x: a
// sheet of ice (the lightest floor anywhere), with a band of Hearthglade's brick lane below it.
// The gray cobbles are the next room, zz_gx_yard.
export default {
  id: 'zz_gx_pale',
  name: 'Effect Yard: pale floors',
  region: 'hearthglade',
  w: 24,
  h: 14,
  layout: [
    '########################',
    '#iiiiiiiiiiiiiiiiiiiiii#',
    '#iiiiiiiiiiiiiiiiiiiiii#',
    '#iiiiiiiiiiiiiiiiiiiiii#',
    '#iiiiiiiiiiiiiiiiiiiiii#',
    '#iiiiiiiiiiiiiiiiiiiiii#',
    '#iiiiiiiiiiiiiiiiiiiiii#',
    '#iiiiiiiiiiiiiiiiiiiii..',
    '#iiiiiiiiiiiiiiiiiiiiii#',
    '#iiiiiiiiiiiiiiiiiiiiii#',
    '#,,,,,,,,,,,,,,,,,,,,,,#',
    '#,,,,,,,,,,,,,,,,,,,,,,#',
    '#,,,,,,,,,,,,,,,,,,,,,,#',
    '########################',
  ],
  objects: [{ type: 'exit', x: 23, y: 7, w: 1, h: 1, to: 'zz_gx_dark', spawn: 'e' }],
  spawns: { default: [1, 12], e: [22, 7] },
  props: { dark: 0, weather: 'none' },
  onEnter: null,
};
