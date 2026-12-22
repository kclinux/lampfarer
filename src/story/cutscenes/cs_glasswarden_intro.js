// cs_glasswarden_intro: first entry to the Glass Warden's arena.
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_glasswarden_intro',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true },
    { do: 'camera', to: 'boss', duration: 1.6, zoom: 1.1 },
    { do: 'sfx', id: 'gw_voice' },
    { do: 'shake', amount: 0.5 },
    { do: 'wait', duration: 1.6 },
    {
      do: 'caption',
      text: 'Neve hid her ember among a thousand lights. Then she hid herself.',
      duration: 5.5,
      voice: 'nar_glasswarden_intro_01',
    },
    { do: 'title', text: 'The Glass Warden', subtitle: 'Warden of Glass, lost to the Gloam', duration: 2.5 },
    { do: 'camera', to: 'hero', duration: 0.8 },
    { do: 'letterbox', on: false },
  ],
});
