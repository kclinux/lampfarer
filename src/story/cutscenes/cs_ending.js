// cs_ending: the flame lifted home, three Kindlings for three Wardens, the valley
// relit. The last panel is the opening's first painting: the bookend.
// Every line is narrated (voice id `voice`, src/story/voice.js); its times fit the spoken line. A
// recording cannot say the player's name, so the two {name} lines are spoken without it.
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_ending',
  kind: 'panels',
  music: 'ending',
  panels: [
    {
      art: 'everwick_freed',
      duration: 14.9,
      pan: { from: [0.5, 0.62, 1.12], to: [0.5, 0.4, 1.0] },
      lines: [
        { text: 'The dark ran out of the stone like water from a cracked jug.', at: 0.4, voice: 'nar_ending_01' },
        { text: 'Oathstone, empty and free at last, opened its hands.', at: 6.3, voice: 'nar_ending_02' },
        { text: 'It lifted the Everwick home, the way it was made to.', at: 10.6, voice: 'nar_ending_03' },
      ],
    },
    {
      art: 'kindling_root',
      duration: 5.2,
      pan: { from: [0.48, 0.5, 1.0], to: [0.52, 0.48, 1.06] },
      lines: [{ text: '{name} set the Kindling of Root into the flame. For Orla.', at: 0.4, voice: 'nar_ending_04' }],
    },
    {
      art: 'kindling_glass',
      duration: 4,
      pan: { from: [0.52, 0.5, 1.0], to: [0.48, 0.48, 1.06] },
      lines: [{ text: 'The Kindling of Glass. For Neve.', at: 0.4, voice: 'nar_ending_05' }],
    },
    {
      art: 'kindling_cinder',
      duration: 4,
      pan: { from: [0.5, 0.52, 1.0], to: [0.5, 0.46, 1.06] },
      lines: [{ text: 'The Kindling of Cinder. For Ewart.', at: 0.4, voice: 'nar_ending_06' }],
    },
    {
      art: 'hearthmere_dawn',
      duration: 13.4,
      pan: { from: [0.4, 0.42, 1.1], to: [0.6, 0.55, 1.0] },
      lines: [
        { text: 'The Everwick woke, whole again.', at: 0.4, voice: 'nar_ending_07' },
        { text: 'Its light ran down the valley, into every house that gave a coal.', at: 3.1, voice: 'nar_ending_08' },
        { text: 'Nobody in Hearthmere slept that night. Too busy lighting lamps.', at: 9.0, voice: 'nar_ending_09' },
      ],
    },
    {
      art: 'everwick_dawn',
      duration: 15.7,
      pan: { from: [0.5, 0.46, 1.08], to: [0.5, 0.58, 1.0] },
      lines: [
        { text: 'Listen. This is how we tell it in Hearthglade *now*.', at: 0.4, voice: 'nar_ending_10' },
        {
          text: 'Oathstone never stole our flame. It kept it, until someone came to help it let go.',
          at: 5.1,
          voice: 'nar_ending_11',
        },
        { text: 'That someone was {name}. *Warden.*', at: 12.2, voice: 'nar_ending_12' },
      ],
    },
  ],
});
