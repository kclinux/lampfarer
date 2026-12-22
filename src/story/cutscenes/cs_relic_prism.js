// cs_relic_prism: plays once when the Prism relic is taken. Says what it does, once.
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_relic_prism',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true, duration: 0.3 },
    { do: 'camera', to: 'hero', duration: 0.6, zoom: 1.3 },
    { do: 'sfx', id: 'relic_get' },
    { do: 'fx', id: 'mirror_glint', at: 'hero' },
    { do: 'flash', color: '#f4e9ff', alpha: 0.4, duration: 0.3 },
    { do: 'title', text: 'Prism', subtitle: 'Your shots bounce off mirrors', duration: 2.4 },
    {
      do: 'caption',
      text: 'Aim at a mirror. Shots turn, and bounce once off walls.',
      duration: 5.1,
      voice: 'nar_relic_prism_01',
    },
    { do: 'camera', to: 'hero', duration: 0.5, zoom: 1 },
    { do: 'letterbox', on: false, duration: 0.3 },
  ],
});
