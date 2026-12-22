// World-object strings. ARCHITECTURE 3.20: the `obj.` prefix.
// {key} is the interact button's label, filled in by the kernel when it draws the prompt.
import { defineStrings } from '../../core/registry.js';

defineStrings('en', {
  'obj.prompt.turn': '{key}  Turn the mirror',
  'obj.prompt.reset': '{key}  Reset the room',
  'obj.prompt.unlock': '{key}  Unlock',
  'obj.prompt.need_key': 'Locked. It needs a Lampwright Key.',
  'obj.prompt.open': '{key}  Open',
  'obj.prompt.sealed': 'Sealed',
  'obj.prompt.rest': '{key}  Rest',
  'obj.prompt.read': '{key}  Read',
  'obj.prompt.talk': '{key}  Talk',
  'obj.prompt.board': '{key}  Notice board',
  'obj.prompt.smith': '{key}  The forge',
  'obj.prompt.ring': '{key}  The Ember Ring',
  'obj.door.locked': 'Locked. A Lampwright Key from this region opens it.',
  'obj.chest.sealed': 'The chest is sealed. Something in this room opens it.',
  'obj.waystone.rested': 'You rest at the Waystone. Your wounds close.',
  'obj.tablet.read': 'Tablet: {title}',
  'obj.moth.found': 'A lantern-moth ({count} of 9)',
});
