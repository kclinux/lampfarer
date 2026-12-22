// Kernel strings. ARCHITECTURE 3.20: the `sys.` prefix. Each other prefix has a strings file of its own.
import { defineStrings } from '../../core/registry.js';

defineStrings('en', {
  'sys.storage.use_export': "Saving isn't working in this browser. Use Export in the pause menu to keep your progress.",
  'sys.exit.locked': 'The way is shut.',
  'sys.import.confirm': 'Put the imported game in slot {slot}?',
  'sys.import.replace': 'Slot {slot} already holds a game. Replace it with the imported one?',
  // Prompts of the kernel's plain object views, used only for an object type with no registered definition.
  'sys.prompt.turn': '{key}  Turn',
  'sys.prompt.reset': '{key}  Reset the room',
  'sys.prompt.unlock': '{key}  Unlock',
  'sys.prompt.open': '{key}  Open',
  'sys.prompt.rest': '{key}  Rest',
  'sys.prompt.read': '{key}  Read',
  'sys.prompt.light': '{key}  Light',
  // The UI kernel and the story runners.
  'sys.yes': 'Yes',
  'sys.no': 'No',
  'sys.cs.skip': 'Hold to skip',
});
