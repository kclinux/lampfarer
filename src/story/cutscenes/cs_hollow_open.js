// cs_hollow_open: at the Hollow door in Hearthglade, with three Kindlings. Maren tells
// the truth, the door opens. Sets hollow_open (the door's lock). Needs an object with
// id 'hollow_door' in its room (docs/STORY.md 12).
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_hollow_open',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true },
    { do: 'camera', to: 'obj:hollow_door', duration: 1.4, zoom: 1.1 },
    { do: 'say', dialogue: 'hollow_maren' },
    { do: 'sfx', id: 'kindling_get' },
    { do: 'fx', id: 'flame_burst', at: 'hero' },
    { do: 'flash', color: '#ffd58a', alpha: 0.35, duration: 0.4 },
    {
      do: 'panel',
      art: 'hollow_gate',
      duration: 6,
      pan: { from: [0.5, 0.4, 1.0], to: [0.5, 0.58, 1.16] },
      lines: [{ text: 'Root, Glass and Cinder. The door remembers all three.', at: 2.0, voice: 'nar_hollow_open_01' }],
    },
    { do: 'sfx', id: 'door_open' },
    { do: 'flag', set: 'hollow_open' },
    { do: 'shake', amount: 0.3 },
    { do: 'camera', to: 'hero', duration: 0.8, zoom: 1 },
    { do: 'letterbox', on: false },
  ],
});
