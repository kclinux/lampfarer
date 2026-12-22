// cs_relic_windstep: plays once when the Windstep relic is taken. Says what it does, once.
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_relic_windstep',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true, duration: 0.3 },
    { do: 'camera', to: 'hero', duration: 0.6, zoom: 1.3 },
    { do: 'sfx', id: 'relic_get' },
    { do: 'fx', id: 'blink_in', at: 'hero' },
    { do: 'flash', color: '#cfe6ff', alpha: 0.4, duration: 0.3 },
    { do: 'title', text: 'Windstep', subtitle: 'Your dash becomes a blink', duration: 2.4 },
    {
      do: 'caption',
      text: 'Dash at a gap to blink across pits, water and lava.',
      duration: 5.1,
      voice: 'nar_relic_windstep_01',
    },
    { do: 'camera', to: 'hero', duration: 0.5, zoom: 1 },
    { do: 'letterbox', on: false, duration: 0.3 },
  ],
});
