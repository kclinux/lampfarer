// Elder Maren. Voice: short, plain sentences. Teaches by asking. Dry about her age.
// Never says more than she has to, until she has to. See docs/STORY.md 7.1.
import { defineDialogue, defineNpcTalk } from '../../core/registry.js';

const ASK_OR_GO = [
  { text: 'I have questions.', to: 'maren_ask' },
  { text: "I'm going.", to: null },
];
const MORE_OR_THANKS = [
  { text: 'Ask something else.', to: 'maren_ask' },
  { text: 'Thank you.', to: null },
];

defineDialogue({
  // Fallback first meeting, if the arrival scene never set met_maren
  maren_first: {
    speaker: 'maren',
    lines: [
      { text: '{name}. Good. Hold up your lantern.' },
      { text: 'One spark from mine. Look after it.', set: ['met_maren'] },
      { text: 'Start in the Thornwood. And come home between.' },
    ],
  },

  maren_thornwood: {
    speaker: 'maren',
    lines: [
      { text: "The Thornwood was the Lantern's orchard once. Orla made it her garden." },
      { text: 'The Kindling of Root is in there. So is Orla, in a way.', choice: ASK_OR_GO },
    ],
  },

  // Optional lore, reached only by choice
  maren_ask: {
    speaker: 'maren',
    lines: [
      {
        text: "Ask, then. I'm old, not busy.",
        choice: [
          { text: 'What is the Gloam?', to: 'maren_lore_gloam' },
          { text: 'Who were the Wardens?', to: 'maren_lore_wardens' },
          { text: 'Why does the flame matter?', to: 'maren_lore_everwick' },
          { text: "Nothing. I'm off.", to: null },
        ],
      },
    ],
  },
  maren_lore_gloam: {
    speaker: 'maren',
    lines: [
      { text: "It doesn't burn. It doesn't bite. It *hollows*." },
      { text: 'Whatever it touches keeps its shape, with nothing left inside.' },
      { text: "And it goes for what's left alone. An empty house. A lamp no one tends.", choice: MORE_OR_THANKS },
    ],
  },
  maren_lore_wardens: {
    speaker: 'maren',
    lines: [
      { text: 'Orla, Neve and Ewart. The best of us. My friends.' },
      { text: 'Orla could grow a pear tree out of an old boot. Neve made mirrors that told the truth.' },
      {
        text: 'Ewart could lift an anvil and laugh while he did it. His brother is our smith.',
        choice: MORE_OR_THANKS,
      },
    ],
  },
  maren_lore_everwick: {
    speaker: 'maren',
    lines: [
      { text: 'The Lampwrights went door to door and asked every house for one live coal.' },
      { text: 'Every house gave one. They laid them together, and the Everwick rose.' },
      { text: "So it isn't the Lantern's flame, {name}. It's ours. All of ours.", choice: MORE_OR_THANKS },
    ],
  },

  // After the Briarmother
  maren_root: {
    speaker: 'maren',
    lines: [
      { text: "You're back. Sit down before you fall down. Then tell me everything." },
      { speaker: 'hero', text: "Orla said to tell you she doesn't blame you." },
      { text: 'Did she.' },
      { text: "Orla always forgave people before they'd finished being wrong.", set: ['maren_root'] },
      { text: "The Glimmerdeep road is choked with bramble. You've got the fire for it now.", choice: ASK_OR_GO },
    ],
  },
  maren_root_again: {
    speaker: 'maren',
    lines: [
      { text: "Burn the bramble on the Glimmerdeep road. Neve's down there, past the frozen lake.", choice: ASK_OR_GO },
    ],
  },

  // After the Glass Warden
  maren_glass: {
    speaker: 'maren',
    lines: [
      { text: 'Two Kindlings. Two of my friends home. Tell me about Neve.' },
      { speaker: 'hero', text: 'She said they hid from the wrong thing. That it was never the stone.' },
      { text: 'The wrong thing.' },
      { text: 'Go on to the Cinderforge. Ewart will want to hear that too. I need to think.', set: ['maren_glass'] },
      { text: 'The bridge is broken, but you can blink now. Mind your feet.', choice: ASK_OR_GO },
    ],
  },
  maren_glass_again: {
    speaker: 'maren',
    lines: [
      { text: "Blink across the broken bridge to the Cinderforge. Ewart's at the great furnace.", choice: ASK_OR_GO },
    ],
  },

  // All three Kindlings, door not yet open
  maren_three: {
    speaker: 'maren',
    lines: [
      { text: 'Three Kindlings. Ewart too, then. Brannoch should hear it from you.' },
      { text: "Meet me at the door beneath the Lantern. There's something I owe you first." },
    ],
  },

  // The Hollow is open
  maren_hollow: {
    speaker: 'maren',
    lines: [
      { text: "The door is open. I'll keep my lamp lit at the top of the stairs." },
      { text: 'Help it let go, {name}. Then come home.' },
    ],
  },

  // Epilogue
  maren_end_first: {
    speaker: 'maren',
    lines: [
      { text: "Look at that. Twenty-four years, and I'd forgotten how bright it was." },
      { text: 'I climbed the Lantern stair this morning. First time since. My knees have opinions.' },
      { text: 'There are three new lamps on the stair now. One for each of them.' },
      { text: 'Warden {name}. Not apprentice. Not anymore.', set: ['maren_end'] },
    ],
  },
  maren_end: {
    speaker: 'maren',
    lines: [
      {
        text: "Tea's on, Warden. Sit with me a while.",
        choice: [
          { text: 'I have questions.', to: 'maren_ask' },
          { text: 'Another time.', to: null },
        ],
      },
    ],
  },
});

defineNpcTalk({
  maren: [
    { when: '!flag:met_maren', say: 'maren_first' },
    { when: 'flag:boss.colossus.dead & !flag:maren_end', say: 'maren_end_first' },
    { when: 'flag:boss.colossus.dead', say: 'maren_end' },
    { when: 'flag:hollow_open', say: 'maren_hollow' },
    { when: 'kindlings>=3', say: 'maren_three' },
    { when: 'flag:boss.glasswarden.dead & !flag:maren_glass', say: 'maren_glass' },
    { when: 'flag:boss.glasswarden.dead', say: 'maren_glass_again' },
    { when: 'flag:boss.briarmother.dead & !flag:maren_root', say: 'maren_root' },
    { when: 'flag:boss.briarmother.dead', say: 'maren_root_again' },
    { when: '', say: 'maren_thornwood' },
  ],
});
