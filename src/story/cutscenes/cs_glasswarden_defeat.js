// cs_glasswarden_defeat: Neve is freed, and says the turn aloud.
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_glasswarden_defeat',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true, duration: 0.6 },
    { do: 'camera', to: 'hero', duration: 1.2, zoom: 1.15 },
    { do: 'sfx', id: 'cs_stinger_light' },
    { do: 'fx', id: 'mirror_glint', at: 'hero' },
    { do: 'wait', duration: 0.8 },
    {
      do: 'panel',
      art: 'kindling_glass',
      duration: 13.4,
      pan: { from: [0.42, 0.5, 1.1], to: [0.56, 0.5, 1.0] },
      lines: [
        {
          text: 'The mirrors go still. One reflection is warmer than the rest.',
          at: 0.4,
          voice: 'nar_glasswarden_defeat_01',
        },
        { text: '"We hid from the wrong thing. It was never the stone."', at: 5.5 },
        { text: '"Is my Wren grown? Tell her the moths were for her."', at: 9.5 },
      ],
    },
    { do: 'title', text: 'Neve Lacewell', subtitle: 'Warden of Glass, home at last', duration: 3 },
    { do: 'camera', to: 'hero', duration: 0.8, zoom: 1 },
    { do: 'letterbox', on: false },
  ],
});
