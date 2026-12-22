// cs_colossus_phase2: the chest opens. The payoff seen: not stolen, held.
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_colossus_phase2',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true, duration: 0.4 },
    { do: 'camera', to: 'boss', duration: 1.0, zoom: 1.2 },
    { do: 'sfx', id: 'cs_stinger_light' },
    { do: 'flash', color: '#ffd58a', alpha: 0.3, duration: 0.5 },
    { do: 'wait', duration: 1.5 },
    {
      do: 'caption',
      text: 'Inside, cupped in stone, behind a veil of dark: the Everwick.',
      duration: 5.1,
      voice: 'nar_colossus_phase2_01',
    },
    { do: 'caption', text: 'Not stolen. *Held.*', duration: 2.6, voice: 'nar_colossus_phase2_02' },
    { do: 'camera', to: 'hero', duration: 0.8, zoom: 1 },
    { do: 'letterbox', on: false, duration: 0.4 },
  ],
});
