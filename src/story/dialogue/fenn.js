// Fenn, keeper of the Ember Ring. Voice: jokes first, truth second. Announces
// things. Writes the bounty notices. See docs/STORY.md 7.4.
import { defineDialogue, defineNpcTalk } from '../../core/registry.js';

const RING_OR_BOARD = [
  { text: 'The Ember Ring.', to: '@ring' },
  { text: 'The notice board.', to: '@board' },
  { text: 'Just saying hello.', to: null },
];

defineDialogue({
  fenn_first: {
    speaker: 'fenn',
    lines: [
      { text: 'A customer! Welcome to the Ember Ring, where the fire is warm and the floor is mostly safe.' },
      { text: "I'm Fenn. I keep the braziers lit, I run the trials, and I write the notices. Gifted." },
      { text: 'I was an apprentice too, once. Then the dark came close, and I found I liked it far away.' },
      {
        text: 'So. Fight in my Ring, or read my notices. Both build character.',
        set: ['fenn_met'],
        choice: RING_OR_BOARD,
      },
    ],
  },

  fenn_idle: {
    speaker: 'fenn',
    lines: [
      { text: "The Ring's lit and the notices are fresh. Mostly fresh. One's about turnips.", choice: RING_OR_BOARD },
    ],
  },

  // After the Briarmother
  fenn_root: {
    speaker: 'fenn',
    lines: [
      { text: 'You came back. From the Thornwood. With an *ember*.' },
      {
        text: "I had a little bet with myself that you wouldn't. Never been happier to lose.",
        set: ['fenn_root'],
        choice: RING_OR_BOARD,
      },
    ],
  },
  fenn_idle_mid: {
    speaker: 'fenn',
    lines: [
      {
        text: "There's a story going around the green about you. I may have started it. It's flattering.",
        choice: RING_OR_BOARD,
      },
    ],
  },
  fenn_idle_late: {
    speaker: 'fenn',
    lines: [
      { text: 'Two Wardens home. People keep asking me what you are like. I tell them taller.', choice: RING_OR_BOARD },
    ],
  },

  // Ember Ring tier 3 won
  fenn_champ: {
    speaker: 'fenn',
    lines: [
      { text: "Third trial. Won. I've kept this ring four years and nobody has done that." },
      { text: "I'll need a bigger board. For the notice about you.", set: ['fenn_champ'], choice: RING_OR_BOARD },
    ],
  },

  // The Hollow is open
  fenn_hollow: {
    speaker: 'fenn',
    lines: [
      { text: "You're going down there. Under the Lantern. On purpose." },
      {
        text: "I'm not coming. I want that clear. But every brazier in the Ring stays lit till you're back.",
        choice: RING_OR_BOARD,
      },
    ],
  },

  // Epilogue
  fenn_end_first: {
    speaker: 'fenn',
    lines: [
      { text: "I asked Maren to take me back. As an apprentice. She said yes before I'd finished asking." },
      { text: "So that's your fault. I hope you're happy. I'm a bit happy." },
      { text: "Ring's still open. I'll be needing the practice.", set: ['fenn_end'], choice: RING_OR_BOARD },
    ],
  },
  fenn_end: {
    speaker: 'fenn',
    lines: [
      { text: 'Apprentice Fenn, reporting. Not afraid of the dark. Mildly concerned by it.', choice: RING_OR_BOARD },
    ],
  },
});

defineNpcTalk({
  fenn: [
    { when: '!flag:fenn_met', say: 'fenn_first' },
    { when: 'flag:boss.colossus.dead & !flag:fenn_end', say: 'fenn_end_first' },
    { when: 'flag:boss.colossus.dead', say: 'fenn_end' },
    { when: 'flag:ring.tier3 & !flag:fenn_champ', say: 'fenn_champ' },
    { when: 'flag:hollow_open', say: 'fenn_hollow' },
    { when: 'flag:boss.briarmother.dead & !flag:fenn_root', say: 'fenn_root' },
    { when: 'flag:boss.glasswarden.dead', say: 'fenn_idle_late' },
    { when: 'flag:boss.briarmother.dead', say: 'fenn_idle_mid' },
    { when: '', say: 'fenn_idle' },
  ],
});
