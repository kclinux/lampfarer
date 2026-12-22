// Brannoch the smith. Voice: talks like he hammers. Short and flat, then one
// well-placed blow. Calls the hero "apprentice" until the end. See docs/STORY.md 7.2.
import { defineDialogue, defineNpcTalk } from '../../core/registry.js';

const SMITH = [
  { text: 'Temper my gear.', to: '@smith' },
  { text: 'Just passing.', to: null },
];

defineDialogue({
  brannoch_first: {
    speaker: 'brannoch',
    lines: [
      { text: "Apprentice. Maren said you'd come." },
      { text: "That kit's old. Bring me Glim and Thornresin and I'll temper it." },
      {
        text: "First one I'll do cheap. Don't tell anyone.",
        set: ['brannoch_met'],
        choice: [
          { text: 'Show me the forge.', to: '@smith' },
          { text: 'Later.', to: null },
        ],
      },
    ],
  },

  brannoch_temper: { speaker: 'brannoch', lines: [{ text: 'Glim and resin. Then we talk.', choice: SMITH }] },

  brannoch_idle: { speaker: 'brannoch', lines: [{ text: 'Better. Still not good. Bring more.', choice: SMITH }] },

  // After the Briarmother
  brannoch_gd: {
    speaker: 'brannoch',
    lines: [{ text: 'Deepglass next. Cold stuff. Holds an edge like a grudge.', choice: SMITH }],
  },

  // After the Glass Warden: the Cinderforge is his brother's
  brannoch_brother: {
    speaker: 'brannoch',
    lines: [
      { text: "Cinderforge. That's my brother's forge." },
      { text: 'Ewart. Big. Loud. Taught me everything, then went and sat in a fire for twenty-four years.' },
      { text: "If he's in there... tell him I kept the forge going.", set: ['brannoch_asked'], choice: SMITH },
    ],
  },
  brannoch_cf: {
    speaker: 'brannoch',
    lines: [{ text: 'Cinder Ore. Hot, heavy, worth the trouble. Like Ewart.', choice: SMITH }],
  },

  // After the Bellows King
  brannoch_ewart: {
    speaker: 'brannoch',
    lines: [
      { speaker: 'hero', text: "Ewart said to tell you your hammer's still too light." },
      { text: 'Ha.' },
      { text: "Twenty-four years in a furnace and he's still on about my hammer." },
      { text: 'Hang on.' },
      {
        text: "His. Off the wall. Heavier, see? He was right. Don't tell him.",
        set: ['brannoch_ewart'],
        choice: SMITH,
      },
    ],
  },
  brannoch_after: {
    speaker: 'brannoch',
    lines: [{ text: 'Working with his hammer now. Arm aches. Worth it.', choice: SMITH }],
  },

  // Epilogue
  brannoch_end: {
    speaker: 'brannoch',
    lines: [
      { text: 'Warden. Not apprentice. Suits you.' },
      { text: 'Whole village wants its lamp hooks mended. Good problem.', choice: SMITH },
    ],
  },
});

defineNpcTalk({
  brannoch: [
    { when: '!flag:brannoch_met', say: 'brannoch_first' },
    { when: 'flag:boss.colossus.dead', say: 'brannoch_end' },
    { when: 'flag:boss.bellowsking.dead & !flag:brannoch_ewart', say: 'brannoch_ewart' },
    { when: 'flag:boss.bellowsking.dead', say: 'brannoch_after' },
    { when: 'flag:boss.glasswarden.dead & !flag:brannoch_asked', say: 'brannoch_brother' },
    { when: 'flag:boss.glasswarden.dead', say: 'brannoch_cf' },
    { when: 'flag:boss.briarmother.dead', say: 'brannoch_gd' },
    { when: 'flag:gear.upgraded', say: 'brannoch_idle' },
    { when: '', say: 'brannoch_temper' },
  ],
});
