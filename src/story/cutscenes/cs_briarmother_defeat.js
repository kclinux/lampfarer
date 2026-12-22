// cs_briarmother_defeat: Orla is freed. Release, not slaughter. The boss has
// dissolved by now, so the camera stays on the hero; the painting does the work.
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_briarmother_defeat',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true, duration: 0.6 },
    { do: 'camera', to: 'hero', duration: 1.2, zoom: 1.15 },
    { do: 'sfx', id: 'cs_stinger_light' },
    { do: 'fx', id: 'flame', at: 'hero' },
    { do: 'wait', duration: 0.8 },
    {
      do: 'panel',
      art: 'kindling_root',
      duration: 12.9,
      pan: { from: [0.5, 0.6, 1.0], to: [0.5, 0.44, 1.12] },
      lines: [
        { text: 'The briars let go. They flower as they fall.', at: 0.4, voice: 'nar_briarmother_defeat_01' },
        { text: "\"Oh. You're Maren's, aren't you? Tell her the wall held.\"", at: 4.7 },
        { text: '"And tell her I don\'t blame her. She\'ll know what for."', at: 8.9 },
      ],
    },
    { do: 'title', text: 'Orla Mossbeck', subtitle: 'Warden of Root, home at last', duration: 3 },
    { do: 'camera', to: 'hero', duration: 0.8, zoom: 1 },
    { do: 'letterbox', on: false },
  ],
});
