// The five weathers. ARCHITECTURE 3.8: defineWeather(id, { fx, rate }) drops one particle of a
// preset at `rate` per second somewhere in the view. Ids are WEATHER_IDS; a room picks one in its
// props. Each has its own preset here (prefix wx_). They start small and grow or fade, so a
// particle appearing in mid-air does not pop. None uses the hero's golds.
import { defineFx, defineWeather } from '../../core/registry.js';
import { Paint } from '../paint.js';
import { Palette } from '../palette.js';

const lighten = Paint.lighten,
  mix = Paint.mix;
const hearthglade = Palette.region('hearthglade'),
  thornwood = Palette.region('thornwood'),
  glimmerdeep = Palette.region('glimmerdeep'),
  cinderforge = Palette.region('cinderforge'),
  hollow = Palette.region('hollow');

// motes: dust in lantern light, drifting any way. Hearthglade and calm rooms.
defineFx('wx_mote', {
  count: 1,
  speed: [3, 12],
  life: [4, 7],
  size: [1.4, 2.4],
  sizeEnd: 2,
  color: [lighten(hearthglade.light, 0.3), hearthglade.accent],
  alpha: 0.5,
  alphaEnd: 0,
  shape: 'mote',
  add: true,
  unscaled: true,
});
defineWeather('motes', { fx: 'wx_mote', rate: 7 });
// leaves: Thornwood. They fall slanting east and turn as they go.
defineFx('wx_leaf', {
  count: 1,
  speed: [22, 52],
  angle: 0.95,
  spread: 0.8,
  life: [4, 7],
  size: [2.6, 4],
  sizeEnd: 0.9,
  color: [
    thornwood.detail,
    thornwood.light,
    mix(thornwood.detail, thornwood.midtone, 0.5),
    mix(thornwood.midtone, thornwood.light, 0.3),
  ],
  alpha: 0.95,
  alphaEnd: 0,
  spin: 1.7,
  gravity: 5,
  shape: 'leaf',
  unscaled: true,
});
defineWeather('leaves', { fx: 'wx_leaf', rate: 4 });
// snow: glints sinking through the cold of Glimmerdeep.
defineFx('wx_snow', {
  count: 1,
  speed: [8, 26],
  angle: Math.PI / 2,
  spread: 1,
  life: [3.5, 6],
  size: [1.6, 2.8],
  sizeEnd: 1.3,
  color: [lighten(glimmerdeep.detail, 0.5), lighten(Palette.ui.parchment, 0.55)],
  alpha: 0.75,
  alphaEnd: 0,
  shape: 'mote',
  add: true,
  unscaled: true,
});
defineWeather('snow', { fx: 'wx_snow', rate: 12 });
// embers: sparks rising off the Cinderforge. The region's red, not the hero's gold.
defineFx('wx_ember', {
  count: 1,
  speed: [14, 40],
  angle: -Math.PI / 2,
  spread: 0.9,
  life: [2.5, 4.5],
  size: [2.2, 4],
  sizeEnd: 0.2,
  color: [cinderforge.accent, lighten(cinderforge.accent, 0.3), cinderforge.detail],
  alpha: 0.85,
  alphaEnd: 0,
  gravity: -6,
  shape: 'mote',
  add: true,
  unscaled: true,
});
defineWeather('embers', { fx: 'wx_ember', rate: 10 });
// gloam: slow violet wisps, the Hollow's breath.
defineFx('wx_gloam', {
  count: 1,
  speed: [4, 16],
  life: [4, 7],
  size: [8, 15],
  sizeEnd: 1.8,
  color: [hollow.accent, hollow.alternate, mix(hollow.accent, hollow.alternate, 0.5)],
  alpha: 0.2,
  alphaEnd: 0,
  shape: 'smoke',
  add: true,
  unscaled: true,
});
defineWeather('gloam', { fx: 'wx_gloam', rate: 5 });
