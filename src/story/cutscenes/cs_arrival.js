// cs_arrival: hg_01, first entry. The camera tilts up to the dark Lantern, finds Maren,
// and she lights the hero's lantern from her own last spark. Needs objects with ids
// 'great_lantern' and 'maren' in hg_01 (docs/STORY.md 12).
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_arrival',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true },
    { do: 'camera', to: 'obj:great_lantern', duration: 2.4, zoom: 1.1 },
    { do: 'caption', text: 'The Great Lantern. Dark for twenty-four years.', duration: 3.9, voice: 'nar_arrival_01' },
    { do: 'camera', to: 'obj:maren', duration: 1.6, zoom: 1.15 },
    { do: 'say', dialogue: 'arrival_maren_a' },
    { do: 'camera', to: 'hero', duration: 0.8, zoom: 1.3 },
    { do: 'sfx', id: 'kindling_get' },
    { do: 'fx', id: 'kindle_ignite', at: 'hero' },
    { do: 'flash', color: '#ffd58a', alpha: 0.35, duration: 0.4 },
    { do: 'wait', duration: 0.8 },
    { do: 'say', dialogue: 'arrival_maren_b' },
    { do: 'camera', to: 'hero', duration: 0.8, zoom: 1 },
    { do: 'letterbox', on: false },
  ],
});
