// Tindra, the moth-catcher. Voice: fast and bright, all questions and facts, several
// of them true. Lists things. See docs/STORY.md 7.3.
// Her moth talks set tindra_three / _six / _nine; q_moths steps complete on those flags,
// so the reward arrives when she hands it over. The highest count reached sets the lower
// flags too, so one talk catches up.
import { defineDialogue, defineNpcTalk } from '../../core/registry.js';

defineDialogue({
  tindra_first: {
    speaker: 'tindra',
    lines: [
      { text: "Don't move! There's a lantern-moth on your... oh. It's gone. You scared it." },
      { text: "I'm Tindra. I catch lantern-moths. I've got four jars and none of them are full." },
      { text: "They go where light used to be. That's a fact. I made it up, but it's still true." },
      {
        text: "If you find any out there, bring them. Every three, I'll give you something good.",
        set: ['tindra_met'],
      },
    ],
  },

  tindra_idle: {
    speaker: 'tindra',
    lines: [
      { text: 'Moths like old lamps, cold hearths, places that used to be warm. Look there.' },
      { text: "Ma keeps one jar by the window. Her ma made it. It's the only one that glows." },
    ],
  },

  tindra_three: {
    speaker: 'tindra',
    lines: [
      { text: "Three! Look at them. They're showing off." },
      { text: "Here. Fair's fair. That's for you.", set: ['tindra_three'] },
    ],
  },
  tindra_six: {
    speaker: 'tindra',
    lines: [
      { text: 'Six! The jars are humming. Do moths hum? These ones do now.' },
      { text: "Your prize. Don't spend it on anything boring.", set: ['tindra_three', 'tindra_six'] },
    ],
  },
  tindra_nine: {
    speaker: 'tindra',
    lines: [
      { text: "All nine. *All nine.* Nobody's ever found all nine. Except me. And now you." },
      {
        text: 'Best prize I have. And you can come and see them glow whenever you like.',
        set: ['tindra_three', 'tindra_six', 'tindra_nine'],
      },
    ],
  },

  // After the Glass Warden: the hero brings Neve's words home
  tindra_gran: {
    speaker: 'tindra',
    lines: [
      { speaker: 'hero', text: 'Tindra. I met your gran, under the lake.' },
      { text: "My gran? Gran's been gone since before Ma was grown up." },
      { speaker: 'hero', text: 'She said: tell Wren the moths were for her.' },
      { text: "Wren's my ma." },
      { text: "So the jar by the window... she made it for Ma. On purpose. So she'd have a light." },
      { text: "I'm going home. Right now. Ma needs to hear this from me.", set: ['tindra_gran'] },
    ],
  },
  tindra_idle_gran: {
    speaker: 'tindra',
    lines: [
      { text: 'Ma cried, then laughed, then made me help her wash every jar we own.' },
      { text: "We're going to fill them all. One moth for every lamp Gran ever lit." },
    ],
  },

  // Epilogue
  tindra_end: {
    speaker: 'tindra',
    lines: [
      { text: 'I let them all go. Every one. They flew straight to the Lantern.' },
      { text: "Ma says that's where they always wanted to be. I'm doing fireflies next. Different." },
    ],
  },
});

defineNpcTalk({
  tindra: [
    { when: '!flag:tindra_met', say: 'tindra_first' },
    { when: 'flag:boss.glasswarden.dead & !flag:tindra_gran', say: 'tindra_gran' },
    { when: 'flag:moths.9 & !flag:tindra_nine', say: 'tindra_nine' },
    { when: 'flag:moths.6 & !flag:tindra_six', say: 'tindra_six' },
    { when: 'flag:moths.3 & !flag:tindra_three', say: 'tindra_three' },
    { when: 'flag:boss.colossus.dead', say: 'tindra_end' },
    { when: 'flag:tindra_gran', say: 'tindra_idle_gran' },
    { when: '', say: 'tindra_idle' },
  ],
});
