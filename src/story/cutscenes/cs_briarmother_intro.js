// cs_briarmother_intro: first entry to the Briarmother's arena.
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_briarmother_intro',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true },
    { do: 'camera', to: 'boss', duration: 1.6, zoom: 1.1 },
    { do: 'sfx', id: 'bm_voice' },
    { do: 'shake', amount: 0.6 },
    { do: 'wait', duration: 1.6 },
    {
      do: 'caption',
      text: "Orla's wall still stands. Orla is the wall now.",
      duration: 4.3,
      voice: 'nar_briarmother_intro_01',
    },
    { do: 'title', text: 'The Briarmother', subtitle: 'Warden of Root, lost to the Gloam', duration: 2.5 },
    { do: 'camera', to: 'hero', duration: 0.8 },
    { do: 'letterbox', on: false },
  ],
});
