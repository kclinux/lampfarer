// cs_relic_kindle: plays once when the Kindle relic is taken. Says what it does, once.
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_relic_kindle',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true, duration: 0.3 },
    { do: 'camera', to: 'hero', duration: 0.6, zoom: 1.3 },
    { do: 'sfx', id: 'relic_get' },
    { do: 'fx', id: 'kindle_ignite', at: 'hero' },
    { do: 'flash', color: '#ffcf73', alpha: 0.4, duration: 0.3 },
    { do: 'title', text: 'Kindle', subtitle: 'Your shots carry the flame', duration: 2.4 },
    {
      do: 'caption',
      text: 'Light braziers. Burn bramble. Foes catch fire too.',
      duration: 4.0,
      voice: 'nar_relic_kindle_01',
    },
    { do: 'camera', to: 'hero', duration: 0.5, zoom: 1 },
    { do: 'letterbox', on: false, duration: 0.3 },
  ],
});
