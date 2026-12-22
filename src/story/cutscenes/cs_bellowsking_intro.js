// cs_bellowsking_intro: first entry to the Bellows King's arena.
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_bellowsking_intro',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true },
    { do: 'camera', to: 'boss', duration: 1.6, zoom: 1.05 },
    { do: 'sfx', id: 'bk_voice' },
    { do: 'shake', amount: 0.7 },
    { do: 'wait', duration: 1.6 },
    {
      do: 'caption',
      text: "Ewart swore he'd keep the fire lit. He never stopped.",
      duration: 4.7,
      voice: 'nar_bellowsking_intro_01',
    },
    { do: 'title', text: 'The Bellows King', subtitle: 'Warden of Cinder, lost to the Gloam', duration: 2.5 },
    { do: 'camera', to: 'hero', duration: 0.8 },
    { do: 'letterbox', on: false },
  ],
});
