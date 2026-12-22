// Dialogues played inside cutscenes. A dialogue used by a cutscene `say` step has
// no `choice`, so skipping the scene leaves the same flags set as watching it.
import { defineDialogue } from '../../core/registry.js';

defineDialogue({
  // cs_arrival, before the spark
  arrival_maren_a: {
    speaker: 'maren',
    lines: [
      { text: 'There you are, {name}. The last lamp on the green went out tonight.' },
      { text: 'Hold up your lantern. Mine has one spark left in it.' },
    ],
  },

  // cs_arrival, after the spark
  arrival_maren_b: {
    speaker: 'maren',
    lines: [
      { text: 'There. Now so does yours.', set: ['met_maren'] },
      { text: 'Three Kindlings are still out there. Bring them home and we can wake the Everwick.' },
      { text: 'Start in the Thornwood. Orla Mossbeck carried the Kindling of Root.' },
      { text: 'And {name}? Come home between. Whatever you find, come home and tell me.' },
    ],
  },

  // cs_hollow_open: Maren tells the truth
  hollow_maren: {
    speaker: 'maren',
    lines: [
      { text: 'Before you go down, there is something you should hear from me.' },
      { text: 'The night it fell, I came down here alone. The stone raised its hand, and I ran.' },
      { text: 'I told Orla, Neve and Ewart to take the embers and hide. I thought I was saving them.' },
      { text: 'It was never reaching for me. It was guarding the flame. Neve saw it. Ewart proved it.' },
      { text: 'They went away to keep it safe, and they went alone. You came home every time.' },
      { text: "That's the difference, {name}. Go down and help it let go." },
    ],
  },
});
