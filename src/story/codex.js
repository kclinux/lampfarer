// The codex. Fourteen tablets, each one piece of the Fall; read together they tell
// the turn before the game says it. Plus cx_ entries unlocked by story progress.
// Order and purpose: docs/STORY.md section 9.
import { defineCodex } from '../core/registry.js';

defineCodex({
  // Thornwood: the First Lighting, the Gloam's rule, Orla
  tab_tw_1: {
    group: 'thornwood',
    title: 'The First Lighting',
    body: 'Lampwright record. We went to every door in the valley and asked for one live coal from the hearth. Nobody refused. The miller gave one. The widow on the hill gave one. A boy brought his in a teacup and burned his fingers. We laid them all together in the Lantern, and the flame that rose was taller than any of us. We have named it the Everwick. It is not ours. It belongs to every house that gave a coal, which is all of them.',
  },
  tab_tw_2: {
    group: 'thornwood',
    title: 'What the Gloam Wants',
    body: 'Field note, the orchard terraces. Three winters watching the dark at the foot of the valley. It does not burn. It does not bite. It wants nothing. It fills. An empty barn goes first, then a lamp nobody trims, then a dog left out alone. Where people are together, cooking and talking and quarrelling, it keeps away. So, our one rule for whoever keeps the flame after us: never leave anything alone too long. Not a house, not a lamp, not a friend.',
  },
  tab_tw_3: {
    group: 'thornwood',
    title: "Orla's Planting Book",
    body: "Orla Mossbeck, Warden of Root. Spring. Maren says hide it, so I'm hiding it. The Kindling of Root is buried at the heart of my garden, and I've planted briars all around, thick as a wall. No stone will climb that. Summer. The wall is taller than me. The pears are doing well. I talk to them, which Maren says is silly, but they listen better than she does. I miss her. I'm not to go back until it's safe.",
  },
  tab_tw_4: {
    group: 'thornwood',
    title: 'The Last Page',
    body: "Orla. I've lost count of the springs. The wall is very tall now. I don't remember planting all of it. The roots talk at night. Not words. A low hum, saying stay, stay. I think I've been listening too hard. If anyone finds this: the Kindling is safe. Tell Maren the garden held. Tell her I'd have liked a visitor.",
  },

  // Glimmerdeep: light underground, the flawed heart-stone, Neve
  tab_gd_1: {
    group: 'glimmerdeep',
    title: 'Lamps for the Deep',
    body: 'Lampwright record, the mines. No flame burns well this far down, so we carry the light of the Everwick in glass lanterns, lit at the Lantern and walked here by hand. Small moths follow the lanterns down and will not leave them, even after the lamps go out. They seem to remember where the light was. The miners call them lantern-moths. The children want to keep them in jars. We have said yes.',
  },
  tab_gd_2: {
    group: 'glimmerdeep',
    title: 'The Stone That Rings',
    body: "Quarry note. We have found the guardian's heart: a stone from the bottom of the deep, big as a cart, that rings like a bell when you tap it. There is a crack in it, fine as a hair, running almost to the middle. We argued for a week. In the end we kept it. No other stone in the valley rings so true. A heart with a flaw in it, said our master, is still a heart. We will carve around the crack and keep watch on it.",
  },
  tab_gd_3: {
    group: 'glimmerdeep',
    title: 'A Thousand Lights',
    body: "Neve Lacewell, Warden of Glass. I've hidden the Kindling of Glass in the hall under the lake. Every wall is mirror now, angled just so, until one ember shows as a thousand. Nobody could tell which one is real. Not a stone giant, not a thief, not even me on a bad day. The moths like it. I keep a few in jars for light. Wren would love this room. She's ten. I'll show her when I'm home.",
  },
  tab_gd_4: {
    group: 'glimmerdeep',
    title: 'What the Ice Remembers',
    body: "Neve. The lake ice holds pictures if you look long enough, and I've had time. Last night it showed me the night it fell. The guardian bent over the Lantern, the dark all around it and inside it. But its hands. The stone didn't snatch the flame. It *cupped* it, the way you'd shelter a candle on a windy step. Why would a thief be gentle? I keep asking the mirrors. They keep asking me back.",
  },

  // Cinderforge: the oath, the shut lantern, Ewart
  tab_cf_1: {
    group: 'cinderforge',
    title: 'The Foundry Oath',
    body: 'Cut into the foundry wall in many hands, each name followed by the same words. Haldis Tarn: keep the flame, whatever comes. Pell of the Mill: keep the flame, whatever comes. Oswy, apprentice: keep the flame, whatever comes. On down the wall, hundreds of names. Each Lampwright who swore it carved one rune into the guardian with their own chisel. That is why it is called Oathstone. Every rune on it is a promise.',
  },
  tab_cf_2: {
    group: 'cinderforge',
    title: 'The Shut Lantern',
    body: "Foundry plan, the guardian's heart. The last working, done in secret so the dark can never learn of it. If the Gloam should ever reach the Lantern, the heart will close the guardian around the Everwick, as a hand closes around a match in the wind, and carry it down out of reach. It will hold the flame until the dark is driven off. Or forever, if no one comes. We call this the shut lantern. May no Warden ever need to read this.",
  },
  tab_cf_3: {
    group: 'cinderforge',
    title: "Ewart's Tally",
    body: "Ewart Ferrow, Warden of Cinder. Day one: lit the great furnace. Nothing dark will come near this. Day forty: still lit. My little brother would say the bellows are too big. My little brother is wrong. Day three hundred: lost a boot. Found the boot. Don't ask. Year two: the fire hums back at me now. Funny. Year five: stopped counting days. Just stoke. Keep it hot. That's the job. That's the whole job.",
  },
  tab_cf_4: {
    group: 'cinderforge',
    title: 'For Maren',
    body: "Maren. Found the old plans in the record vault. Read them twice. We had it backwards. The stone never stole the flame. Its heart did what it was built to do: shut tight around the Everwick and take it down where the dark couldn't reach. It isn't keeping the flame from us. It's keeping it from *that*. Someone has to go down and tell it the dark is going. I'd go myself. I can't seem to leave the fire. E.",
  },

  // The Hollow: the last Lampwright, Maren's mark
  tab_ho_1: {
    group: 'hollow',
    title: 'To Whoever Comes Down',
    body: "Cut by the last Lampwright, at the foot of the guardian's pit. If you are reading this, the shut lantern has closed and the dark is inside the stone. The guardian will not know you. It knows only two things now: the dark, and the flame it holds. Break the dark's grip on its hands. Show it fire, so it remembers what it keeps. And when it looks at you with the Everwick's own light, give that light back. It will understand.",
  },
  tab_ho_2: {
    group: 'hollow',
    title: 'Scratched by the Door',
    body: "Scratched small into the wall with a lantern hook. I came down alone the night it fell. It raised its hand and I ran. I've told Orla, Neve and Ewart to take the embers and hide, far apart, and not to come back until it's safe. I don't know if that was right. I only know I was afraid. If you are reading this, you came farther than I did. M.",
  },

  // World
  cx_everwick: {
    group: 'world',
    title: 'The Everwick',
    unlock: 'flag:met_maren',
    body: 'The flame in the Great Lantern, lit at the First Lighting from a coal out of every hearth in Hearthmere. For an age it lit the valley and every lamp in it, and kept the Gloam down at the edges. It has been gone for twenty-four years.',
  },
  cx_gloam: {
    group: 'world',
    title: 'The Gloam',
    unlock: 'flag:met_maren',
    body: 'The dark at the bottom of the valley. It does not burn or bite. It hollows: what it touches keeps its shape, with nothing left inside. It fills what is left alone first. It is closer to damp than to a villain, and just as patient.',
  },
  cx_wardens: {
    group: 'world',
    title: 'The Wardens',
    unlock: 'flag:met_maren',
    body: "The order the Lampwrights trained to tend the Everwick and carry its light to the edges of the valley. Apprentices learn one of three ways: Emberwright, who throw the lantern's fire; Gladewatch, rangers of the forest edge; and Stonewarden, carvers of the old runes. There were a dozen apprentices once. There is one now.",
  },
  cx_oathstone: {
    group: 'world',
    title: 'Oathstone',
    unlock: 'flag:met_maren',
    body: "The guardian the Lampwrights carved to keep the Everwick, every rune on it a Lampwright's oath. Twenty-four winters ago the Gloam found a crack in its heart. It swallowed the flame and sank beneath the Lantern. Hearthglade calls what is down there the Hollow Colossus.",
  },
  cx_shut_lantern: {
    group: 'world',
    title: 'The Shut Lantern',
    unlock: 'flag:hollow_open',
    body: "What the Lampwrights built into Oathstone's heart: if the dark ever reached the Lantern, the guardian would close around the flame and carry it out of reach, and hold it until the dark was driven off. It did. It has been holding the Everwick against the Gloam for twenty-four years.",
  },

  // People
  cx_maren: {
    group: 'people',
    title: 'Elder Maren',
    unlock: 'flag:met_maren',
    body: 'Senior Warden when the Everwick fell, and the keeper of its last spark in Hearthglade. Plain-spoken, patient, dry about her age. Orla Mossbeck was her oldest friend. She has not climbed the Lantern stair in twenty-four years.',
  },
  cx_brannoch: {
    group: 'people',
    title: 'Brannoch',
    unlock: 'flag:brannoch_met',
    body: "The village smith, and the one who tempers your gear. Few words, heavy hands. His older brother Ewart taught him the trade. Ewart's old hammer hangs on the forge wall, unused.",
  },
  cx_tindra: {
    group: 'people',
    title: 'Tindra',
    unlock: 'flag:tindra_met',
    body: 'Ten years old, and the best lantern-moth catcher in Hearthglade, by her own count. Her mother, Wren, keeps one old jar of moths by the window that glows when the others do not.',
  },
  cx_fenn: {
    group: 'people',
    title: 'Fenn',
    unlock: 'flag:fenn_met',
    body: 'Keeper of the Ember Ring and author of every notice on the board. He was an apprentice Warden until the dark came close. He keeps the old practice ring lit so somebody can learn what he did not.',
  },
  cx_orla: {
    group: 'people',
    title: 'Orla Mossbeck',
    unlock: 'flag:boss.briarmother.dead',
    body: 'Warden of Root. A gardener who swore plants listened to her. She hid the Kindling of Root inside a wall of briars and stayed to tend it, alone, until the Gloam came up through the roots and made her the Briarmother. Free now. The briars flowered.',
  },
  cx_neve: {
    group: 'people',
    title: 'Neve Lacewell',
    unlock: 'flag:boss.glasswarden.dead',
    body: "Warden of Glass, mirror-maker, Tindra's grandmother. She hid the Kindling of Glass among a thousand reflections and lost track of which one was her. In the ice she saw the truth first: the stone had cupped the flame, not stolen it.",
  },
  cx_ewart: {
    group: 'people',
    title: 'Ewart Ferrow',
    unlock: 'flag:boss.bellowsking.dead',
    body: "Warden of Cinder, master of the foundry, Brannoch's older brother. He kept the Kindling of Cinder in a furnace he never stopped stoking, and became the Bellows King. He found the shut lantern plans before the end, and wrote them down for Maren.",
  },

  // Foes
  cx_gloam_touched: {
    group: 'foes',
    title: 'The Gloam-touched',
    unlock: 'flag:visited.tw_01',
    body: 'Forest things, cave things and forge things the Gloam has hollowed. They keep their old shapes and forget everything else, except how to bite. They scatter from warm light, and fall apart when struck hard enough.',
  },
  cx_colossus: {
    group: 'foes',
    title: 'The Hollow Colossus',
    unlock: 'flag:boss.colossus.seen',
    body: "Oathstone, hollowed. Its hands are the Gloam's grip on the stone. Its lantern-eye shines with a light it cannot help leaking: the Everwick's own. Whatever drives the stone, its heart has not let go of the flame.",
  },
});
