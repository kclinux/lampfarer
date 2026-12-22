// cs_bellowsking_defeat: Ewart is freed and confirms the turn.
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_bellowsking_defeat',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true, duration: 0.6 },
    { do: 'camera', to: 'hero', duration: 1.2, zoom: 1.15 },
    { do: 'sfx', id: 'cs_stinger_light' },
    { do: 'fx', id: 'smoke', at: 'hero' },
    { do: 'wait', duration: 0.8 },
    {
      do: 'panel',
      art: 'kindling_cinder',
      duration: 14.3,
      pan: { from: [0.5, 0.42, 1.12], to: [0.5, 0.56, 1.0] },
      lines: [
        { text: 'The great bellows breathe out, and rest.', at: 0.4, voice: 'nar_bellowsking_defeat_01' },
        { text: '"Oathstone never stole the flame. It\'s *holding* it. All this time."', at: 3.9 },
        { text: '"Go and tell it the dark is leaving. And tell Brannoch his hammer\'s still too light."', at: 8.5 },
      ],
    },
    { do: 'title', text: 'Ewart Ferrow', subtitle: 'Warden of Cinder, home at last', duration: 3 },
    { do: 'camera', to: 'hero', duration: 0.8, zoom: 1 },
    { do: 'letterbox', on: false },
  ],
});
