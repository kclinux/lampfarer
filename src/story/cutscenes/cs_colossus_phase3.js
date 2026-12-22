// cs_colossus_phase3: the Gloam drags the guardian loose. One hint for Prism.
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_colossus_phase3',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true, duration: 0.3 },
    { do: 'sfx', id: 'co_tear_free' },
    { do: 'shake', amount: 0.9 },
    { do: 'camera', to: 'boss', duration: 0.8, zoom: 0.9 },
    { do: 'wait', duration: 0.8 },
    {
      do: 'caption',
      text: 'The Gloam drags the guardian loose. Its hands are still closed around the light.',
      duration: 6.3,
      voice: 'nar_colossus_phase3_01',
    },
    {
      do: 'caption',
      text: "Turn the flame's own light back on the dark.",
      duration: 4.3,
      voice: 'nar_colossus_phase3_02',
    },
    { do: 'camera', to: 'hero', duration: 0.6, zoom: 1 },
    { do: 'letterbox', on: false, duration: 0.3 },
  ],
});
