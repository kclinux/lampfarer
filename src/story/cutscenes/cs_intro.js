// cs_intro: the valley's story as Hearthglade tells it, in Maren's voice, over painted
// panels. About a minute. Every sentence is true; the turn (docs/STORY.md 4) rereads it.
// Every line is narrated (voice id `voice`, src/story/voice.js); its times fit the spoken line.
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_intro',
  kind: 'panels',
  music: 'title',
  panels: [
    {
      art: 'everwick_dawn',
      duration: 8.9,
      pan: { from: [0.5, 0.58, 1.0], to: [0.5, 0.46, 1.08] },
      lines: [
        { text: 'Listen. This is how we tell it in Hearthglade.', at: 0.5, voice: 'nar_intro_01' },
        { text: 'For an age, one flame lit our valley. The *Everwick*.', at: 4.8, voice: 'nar_intro_02' },
      ],
    },
    {
      art: 'lampwrights',
      duration: 9.5,
      pan: { from: [0.38, 0.52, 1.06], to: [0.6, 0.48, 1.06] },
      lines: [
        { text: 'The Lampwrights lit it with a coal from every hearth.', at: 0.4, voice: 'nar_intro_03' },
        { text: 'Then they carved a guardian to keep it. *Oathstone*.', at: 5.1, voice: 'nar_intro_04' },
      ],
    },
    {
      art: 'gloam_rising',
      duration: 9.7,
      pan: { from: [0.5, 0.4, 1.0], to: [0.5, 0.61, 1.05] },
      lines: [
        { text: "Below the valley lies the *Gloam*. It doesn't burn. It hollows.", at: 0.4, voice: 'nar_intro_05' },
        { text: 'What it touches keeps its shape, and nothing else.', at: 5.5, voice: 'nar_intro_06' },
      ],
    },
    {
      art: 'oathstone_hollowed',
      duration: 8.5,
      pan: { from: [0.5, 0.5, 1.0], to: [0.52, 0.42, 1.18] },
      lines: [
        { text: "Twenty-four winters ago, it found a crack in Oathstone's heart.", at: 0.4, voice: 'nar_intro_07' },
        { text: 'The guardian went dark.', at: 5.5, voice: 'nar_intro_08' },
      ],
    },
    {
      art: 'flame_swallowed',
      duration: 7,
      pan: { from: [0.5, 0.4, 1.12], to: [0.5, 0.56, 1.0] },
      lines: [
        { text: 'It swallowed the Everwick whole, and sank beneath the Lantern.', at: 0.4, voice: 'nar_intro_09' },
      ],
    },
    {
      art: 'three_wardens',
      duration: 11.8,
      pan: { from: [0.44, 0.5, 1.1], to: [0.56, 0.5, 1.0] },
      lines: [
        { text: 'Three Wardens each saved an ember. A *Kindling*.', at: 0.4, voice: 'nar_intro_10' },
        { text: 'They carried them far away, where the stone could never reach.', at: 4.3, voice: 'nar_intro_11' },
        { text: 'None of them came home.', at: 9.4, voice: 'nar_intro_12' },
      ],
    },
    {
      art: 'dark_lantern',
      duration: 10.7,
      pan: { from: [0.5, 0.4, 1.0], to: [0.5, 0.6, 1.14] },
      lines: [
        { text: 'Our lamps burn lower every winter. The dark comes a little closer.', at: 0.4, voice: 'nar_intro_13' },
        { text: 'One apprentice left. One small flame to carry.', at: 5.9, voice: 'nar_intro_14' },
      ],
    },
  ],
});
