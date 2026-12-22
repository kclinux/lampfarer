// Story strings. Prefixes kept here: item. gear. res. relic. kindling.
// region. name. quest. bounty. credits.  (codex. keys are derived from src/story/codex.js.)
// Names and their reasons: docs/STORY.md section 11.
import { defineStrings } from '../../core/registry.js';
import { CREDITS } from '../_credits.js';

const CREDIT_STRINGS = CREDITS.reduce((table, credit, i) => {
  table['credits.l' + String(i + 1).padStart(2, '0')] = credit;
  return table;
}, /** @type {Record<string, string>} */ ({}));

defineStrings('en', CREDIT_STRINGS);

defineStrings('en', {
  // Speakers (display names for dialogue)
  'name.hero': '{name}',
  'name.maren': 'Elder Maren',
  'name.brannoch': 'Brannoch',
  'name.tindra': 'Tindra',
  'name.fenn': 'Fenn',
  'name.briarmother': 'The Briarmother',
  'name.glasswarden': 'The Glass Warden',
  'name.bellowsking': 'The Bellows King',
  'name.colossus': 'The Hollow Colossus',

  // Regions
  'region.hearthglade.name': 'Hearthglade',
  'region.hearthglade.desc': 'The village under the dark Lantern.',
  'region.thornwood.name': 'Thornwood',
  'region.thornwood.desc': "The Lantern's old orchard, gone wild.",
  'region.glimmerdeep.name': 'Glimmerdeep',
  'region.glimmerdeep.desc': 'Crystal mines and a frozen lake.',
  'region.cinderforge.name': 'Cinderforge',
  'region.cinderforge.desc': "The Lampwrights' foundry in the mountain.",
  'region.hollow.name': 'The Hollow',
  'region.hollow.desc': 'The vault beneath the Great Lantern.',

  // Relics
  'relic.kindle.name': 'Kindle',
  'relic.kindle.desc': 'Your shots carry the flame. They light braziers and burn bramble.',
  'relic.windstep.name': 'Windstep',
  'relic.windstep.desc': 'Your dash becomes a blink across pits, water and lava.',
  'relic.prism.name': 'Prism',
  'relic.prism.desc': 'Your shots bounce off mirrors, and once off walls.',

  // Kindlings
  'kindling.root.name': 'Kindling of Root',
  'kindling.root.desc': 'An ember of the Everwick. Orla Mossbeck kept it in her garden.',
  'kindling.glass.name': 'Kindling of Glass',
  'kindling.glass.desc': 'An ember of the Everwick. Neve Lacewell hid it among a thousand lights.',
  'kindling.cinder.name': 'Kindling of Cinder',
  'kindling.cinder.desc': 'An ember of the Everwick. Ewart Ferrow kept it in the great furnace.',

  // Resources
  'res.glim.name': 'Glim',
  'res.glim.desc': 'Motes of light. Everyone in Hearthglade takes them.',
  'res.resin.name': 'Thornresin',
  'res.resin.desc': 'Sticky, sweet-smelling, burns slow. From the Thornwood.',
  'res.glass.name': 'Deepglass',
  'res.glass.desc': 'Cold to the touch, even in the forge. From Glimmerdeep.',
  'res.ore.name': 'Cinder Ore',
  'res.ore.desc': 'Still warm from the mountain. From the Cinderforge.',
  'res.core.name': 'Warden Core',
  'res.core.desc': "The hearthstone of a Warden's sanctum. Brannoch's rarest metal.",

  // Items and pickups
  'item.heart.name': 'Heartwax',
  'item.heart.desc': "Wax from the Great Lantern's first candle. Still warm. Max health +10.",
  'item.key.name': 'Lampwright Key',
  'item.key.desc': 'Opens one locked door in its own region.',
  'item.moth.name': 'Lantern-moth',
  'item.moth.desc': 'Drawn to where light used to be. Tindra wants these.',
  'item.health.name': 'Hearth Mote',
  'item.health.desc': 'A little warmth. Heals a little.',

  // Gear (names fixed by DESIGN 5.2; the upgrade verb is "temper")
  'gear.focus.emberwright.name': 'Cinderwand',
  'gear.focus.gladewatch.name': 'Thornbow',
  'gear.focus.stonewarden.name': 'Rune Gauntlet',
  'gear.focus.desc': 'Your weapon. Each temper adds shot damage.',
  'gear.focus.perk3': 'Shots pierce one more foe.',
  'gear.focus.perk5': 'Shots fly faster and farther.',
  'gear.mantle.name': "Warden's Mantle",
  'gear.mantle.desc': 'Each temper adds health and turns aside a little harm.',
  'gear.mantle.perk3': 'A burst of speed when you are hurt.',
  'gear.mantle.perk5': 'Whatever strikes you gets burned for it.',
  'gear.greaves.name': "Wayfarer's Greaves",
  'gear.greaves.desc': 'Each temper makes your dash come back sooner, and your step quicker.',
  'gear.greaves.perk3': 'Your dash leaves a trail of embers.',
  'gear.greaves.perk5': 'One more dash.',
  'gear.lantern.name': 'Lantern',
  'gear.lantern.desc': "Lit from Maren's last spark. Each temper adds aether and light.",
  'gear.lantern.perk3': 'Skills cost less aether.',
  'gear.lantern.perk5': 'Skills heal you a little.',

  // Main quests
  'quest.q_dark_lantern.title': 'The Dark Lantern',
  'quest.q_dark_lantern.desc': 'The last lamp on the green has gone out. Maren is waiting under the Lantern.',
  'quest.q_dark_lantern.s0': 'Speak with Elder Maren beneath the Great Lantern.',
  'quest.q_dark_lantern.s1': 'Find the road to the Thornwood.',

  'quest.q_root.title': 'The Kindling of Root',
  'quest.q_root.desc': 'Orla Mossbeck carried the Kindling of Root into the Thornwood and never came home.',
  'quest.q_root.s0': 'Enter the Thornwood.',
  'quest.q_root.s1': 'Search the ruins for what the Lampwrights left behind.',
  'quest.q_root.s2': "Find Orla's walled garden and set her free.",

  'quest.q_glass.title': 'The Kindling of Glass',
  'quest.q_glass.desc': 'Neve Lacewell hid the Kindling of Glass somewhere under the frozen lake.',
  'quest.q_glass.s0': 'Burn through the bramble on the Glimmerdeep road.',
  'quest.q_glass.s1': 'Find what the Lampwrights left in the deep.',
  'quest.q_glass.s2': 'Find Neve beneath the frozen lake and set her free.',

  'quest.q_cinder.title': 'The Kindling of Cinder',
  'quest.q_cinder.desc': "Ewart Ferrow took the Kindling of Cinder to the Lampwrights' foundry.",
  'quest.q_cinder.s0': 'Blink across the broken bridge to the Cinderforge.',
  'quest.q_cinder.s1': 'Find what the Lampwrights left in their foundry.',
  'quest.q_cinder.s2': 'Find Ewart at the great furnace and set him free.',

  'quest.q_hollow.title': 'The Shut Lantern',
  'quest.q_hollow.desc': 'Three Kindlings, home. Now the door beneath the Lantern, and what waits below it.',
  'quest.q_hollow.s0': 'Bring the three Kindlings to the door beneath the Lantern.',
  'quest.q_hollow.s1': 'Go down into the Hollow.',
  'quest.q_hollow.s2': 'Help Oathstone let go of the Everwick.',

  // Side quests
  'quest.q_first_temper.title': 'A First Temper',
  'quest.q_first_temper.desc': 'Brannoch says your kit is old. He will temper the first piece cheap.',
  'quest.q_first_temper.s0': 'Bring Brannoch what he needs and temper one piece of gear.',

  'quest.q_moths.title': 'Jars for Tindra',
  'quest.q_moths.desc': 'Tindra catches lantern-moths. Every three you find, she has something for you.',
  'quest.q_moths.s0': 'Find three lantern-moths and show Tindra.',
  'quest.q_moths.s1': 'Find six lantern-moths and show Tindra.',
  'quest.q_moths.s2': 'Find all nine lantern-moths and show Tindra.',

  'quest.q_ring.title': 'The Ember Ring',
  'quest.q_ring.desc': "Fenn's practice ring. Three trials. Fenn will be watching. Fenn will be talking.",
  'quest.q_ring.s0': 'Win the first trial of the Ember Ring.',
  'quest.q_ring.s1': 'Win the second trial of the Ember Ring.',
  'quest.q_ring.s2': 'Win the third trial of the Ember Ring.',

  // Bounties: notices on the board, written by Fenn
  'bounty.b_tw_1.title': 'Thornling Trouble',
  'bounty.b_tw_1.desc': 'Thornlings are hopping into the turnip beds again. Thin them out. The turnips thank you.',
  'bounty.b_tw_2.title': 'Resin for the Forge',
  'bounty.b_tw_2.desc':
    "Brannoch wants Thornresin knots broken open. He says please. He didn't, but I'm saying it for him.",
  'bounty.b_tw_3.title': 'Not a Scratch',
  'bounty.b_tw_3.desc': 'Clear the marked Thornwood room without taking a single hit. Bragging rights included.',
  'bounty.b_gd_1.title': 'Crack the Shardbacks',
  'bounty.b_gd_1.desc': 'Shardbacks are hard to crack from the front. Somebody please try the back.',
  'bounty.b_gd_2.title': 'Deepglass Wanted',
  'bounty.b_gd_2.desc': 'Break open glass clusters in Glimmerdeep. Mind your fingers. Mind everything, really.',
  'bounty.b_gd_3.title': 'Cold Feet, Clean Hands',
  'bounty.b_gd_3.desc': 'Clear the marked Glimmerdeep room without taking a single hit. Ice counts as a floor.',
  'bounty.b_cf_1.title': 'Quiet the Hounds',
  'bounty.b_cf_1.desc': 'Ash Hounds have been howling down the Cinderforge road all week. Quieter, please.',
  'bounty.b_cf_2.title': 'Ore for the Anvil',
  'bounty.b_cf_2.desc': 'Break open Cinder Ore veins. Brannoch has started saying please. Worrying.',
  'bounty.b_cf_3.title': 'Fireproof',
  'bounty.b_cf_3.desc': 'Clear the marked Cinderforge room without taking a single hit. Lava is not a floor.',
});
