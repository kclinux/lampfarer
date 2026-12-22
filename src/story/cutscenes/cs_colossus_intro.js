// cs_colossus_intro: Oathstone rises in the Hollow.
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_colossus_intro',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true, duration: 0.8 },
    { do: 'camera', to: 'boss', duration: 2.4, zoom: 0.85 },
    { do: 'sfx', id: 'co_voice' },
    { do: 'shake', amount: 0.8 },
    { do: 'wait', duration: 2.2 },
    {
      do: 'caption',
      text: 'Down here, Oathstone still keeps its oath. The Gloam keeps Oathstone.',
      duration: 5.1,
      voice: 'nar_colossus_intro_01',
    },
    { do: 'title', text: 'The Hollow Colossus', subtitle: 'Once Oathstone, guardian of the Everwick', duration: 3 },
    { do: 'camera', to: 'hero', duration: 1 },
    { do: 'letterbox', on: false },
  ],
});
