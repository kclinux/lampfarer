# LAMPFARER: Story Bible

Read `docs/DESIGN.md` first. Ids, region names, relic names and the game's structure are
fixed there; this document fills them with people, history and words. If game text and this
bible disagree, the bible is fixed first and then the text.

Where the data lives: `src/story/` (dialogue, cutscenes, codex, strings, flags, voice).
`node tools/validate-story.mjs` checks it.

Contents: 1 Pitch. 2 Tone guide. 3 The world and its history. 4 The turn and the payoff.
5 The hero. 6 The regions. 7 The people of Hearthglade. 8 Beat sheet. 9 The codex.
10 Ending and epilogue. 11 Names for things. 12 What the game data relies on. 13 Fixed facts.

---

## 1. Pitch

The valley of Hearthmere was lit for an age by the Everwick, a flame made from a coal out
of every hearth in the valley. Twenty-four years ago its guardian, Oathstone, went dark,
swallowed the flame and sank beneath the Great Lantern. The valley has told it the same way
ever since: the guardian turned thief.

You are the last apprentice Warden. Elder Maren lights your lantern from her own last
spark and sends you after the three embers the lost Wardens carried away. Each Warden you
free tells you a little more of what really happened that night, until you go down into the
Hollow and find the truth in the Colossus's chest: the flame was never stolen. It was held.

_Carry the flame. Come home._

---

## 2. Tone guide

- **Warm and spare, with a dry edge.** Storybook, not grimdark. Melancholy is allowed for a
  breath, then someone says something kind or funny. Suitable for all ages.
- **Short lines that sound spoken.** One idea per line. Most lines under 90 characters;
  never over 140. If a line needs a comma and an "and", it may be two lines.
- **Say it once.** Players read while fighting. Directions are given once, plainly. Lore
  lives in tablets and in optional talk choices, never in the way.
- **Concrete over grand.** Coals, jars, hammers, turnips, cold tea. Not "ancient evil",
  "destiny", "realm", "prophecy", "chosen one" or "journey".
- **Cutscenes show.** One strong image per beat, few words, camera and timing doing the
  work. A caption is a line under a picture, not a paragraph.
- **Release, not slaughter.** The sub-bosses are people the dark took. Their fights end
  with relief. Nobody gloats.
- **The hero speaks rarely.** Mostly through choices. When the hero does speak, it matters.
- **Emphasis** (`*word*`) at most once per line, for the word a reader would stress aloud.
- **Hero pronouns:** none. Use "you", `{name}`, or rephrase.

Words the game uses for itself: flame, ember, Kindling, lantern, lamp, coal, hearth, wick,
dark, Gloam, hollow, home. "Come home" is the game's quiet refrain.

---

## 3. The world and its history

### 3.1 Hearthmere and the Everwick

Hearthmere is a long green valley: forest to the east (Thornwood), crystal caves and a
frozen lake beneath the northern hills (Glimmerdeep), and an old volcano with a foundry
dug into it (Cinderforge). The village of **Hearthglade** sits at the valley's heart,
under the **Great Lantern**: nine panes of glass in brass, on a stone plinth, on the hill
above the green. It is a lantern, never a tower.

The **Everwick** was the flame in the Great Lantern. The Lampwrights lit it at the
**First Lighting**: they went to every house in the valley and asked for one live coal from
its hearth. Every house gave one. They laid the coals together in the Lantern and the
flame that rose from them never went out. That is why the flame matters: it is not a
lord's fire or a wizard's. It is everybody's. Each family in Hearthmere has a little of
their own hearth in it, and every lamp in the valley used to be lit from it.

Its light kept the Gloam down at the valley's edges for an age.

### 3.2 The Lampwrights

Makers who came up the valley long ago with lamps and chisels. They lit the Everwick,
built the Great Lantern, carried light into the mines in glass lanterns, and dug their
foundry into Cinderforge's warm rock. They wrote everything down, usually on stone.
Their last generation trained the first Wardens and then, one by one, were gone. Their
records are the tablets the hero finds.

### 3.3 Oathstone

The Lampwrights' guardian for the Everwick: a colossus of rune-carved stone that stood
beside the Great Lantern. Every Lampwright carved one rune into it as they swore the same
oath: **"Keep the flame, whatever comes."** Hence the name.

Its heart is a stone quarried from deep under Glimmerdeep, a stone that rings when struck.
It had **one hairline flaw**. The Lampwrights saw it and kept the stone anyway, because it
rang truer than any other.

Its heart was also built to do one more thing, written down in the foundry's plans and
nowhere else: **if the dark ever reached the Lantern, Oathstone was to close its body
around the flame "as a hand closes around a match in the wind"**, and hold it until the dark
was driven off. The Lampwrights called this "the shut lantern". By the time of the Fall
nobody alive remembered it.

### 3.4 The Gloam

The dark at the bottom of the valley, older than the Lampwrights. It does not burn and it
does not bite. **It hollows.** What it touches keeps its shape but is empty inside: a house
with no warmth, a song with no tune, a knight with no one in the armor.

The one rule the Lampwrights learned, and the one the story turns on: **the Gloam fills
what is left alone.** An empty house goes first. A lamp nobody tends. A person who shuts
the door on everyone. It has no will and no plan. It is closer to damp than to a villain.

The creatures in the regions are Gloam-touched: forest things, cave things and forge
things that have gone hollow and mean. The Hollow's knights and shades are hollowed
shapes of the Lantern's old guards and of the dark itself.

### 3.5 The Wardens

The order the Lampwrights trained to tend the Everwick and carry its light out to the
valley. A Warden keeps a lantern lit from the Everwick, walks the valley's edges, and
pushes the Gloam back. Apprentices train in one of three disciplines:

- **Emberwright**: flame-casters who throw the lantern's fire.
- **Gladewatch**: rangers of the forest edges, with bows strung for the dark.
- **Stonewarden**: rune guardians who learned the Lampwrights' carving.

At the Fall there were a dozen apprentices. Most were sent home. Now there is one.

The order has no other name: plain "the Wardens", "a Warden". The game's title, Lampfarer,
is not a word in the story, and nobody in the valley says it.

### 3.6 The Fall (twenty-four years ago)

What happened, in order:

1. A long hard winter. The Gloam crept up the valley further than anyone had seen.
2. It found the hairline flaw in Oathstone's heart and seeped in. The guardian went dark.
3. The Gloam reached for the Everwick through the guardian's hollowed body. Oathstone did
   the one thing its heart was built for: it **closed around the flame** (the shut lantern)
   and sank beneath the Great Lantern, into the vault the valley now calls the Hollow,
   taking the flame out of the dark's reach. The Gloam has been trying to put the flame out
   from inside the stone ever since. Oathstone's heart has held it. Its hollowed body,
   driven by the Gloam, fights anyone who comes near.
4. Three embers had flown loose when the flame was taken. **Elder Maren**, then the senior
   Warden, came down to the vault alone that night. The stone raised a hand. She ran.
5. Believing the guardian had stolen the flame, Maren ordered the three other senior
   Wardens to take the embers, the **Kindlings**, and hide them where the stone could never
   reach. They sealed themselves in three sanctums.
6. Alone, for years, each of them went hollow. The Gloam fills what is left alone.

What the valley believes: Oathstone turned on the flame and stole it, and the Wardens died
keeping the Kindlings from it. The opening cutscene tells it this way, in Maren's words,
without a single false sentence ("it swallowed the Everwick whole").

### 3.7 The three lost Wardens

| Warden            | Kindling | Sanctum                                                | What the dark made of them | Tie to Hearthglade       |
| ----------------- | -------- | ------------------------------------------------------ | -------------------------- | ------------------------ |
| **Orla Mossbeck** | Root     | A walled garden at the heart of the Thornwood ruins    | **The Briarmother**        | Maren's oldest friend    |
| **Neve Lacewell** | Glass    | A hall of mirrors under the frozen lake of Glimmerdeep | **The Glass Warden**       | Tindra's grandmother     |
| **Ewart Ferrow**  | Cinder   | The great furnace of the Lampwrights' foundry          | **The Bellows King**       | Brannoch's older brother |

Each hid the Kindling in a way that suited them, and each way became the shape of their
hollowing (section 6).

### 3.8 Hearthglade now

The Great Lantern has been dark for twenty-four years. The village's lamps were lit from
the last sparks of the Everwick and have been passed from wick to wick since, burning
lower every winter. The Gloam comes a little closer to the fences each year. Hearthglade
is still a warm place: people bake, mend, argue about turnips. They just keep their doors
shut a little more than they used to, which, as the tablets explain, is exactly the wrong
thing to do.

On the night the game opens, the last lamp on the green goes out. Maren's lantern holds
the last spark in the village. She lights the apprentice's lantern from it.

---

## 4. The turn and the payoff

**The turn, in one sentence:** the Hollow Colossus never stole the Everwick; when the Gloam
cracked its heart, Oathstone closed itself around the flame to shield it and has held it
against the dark ever since, while the Wardens, mistaking the guardian for a thief, hid the
embers alone, and being alone is what hollowed them.

**The second edge of the turn:** Maren gave the order to hide. She ran from the guardian
that night and has carried that for twenty-four years.

### 4.1 Where it is planted (fair play)

| Where                   | Plant                                                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cs_intro`              | Told in Maren's voice "as we tell it in Hearthglade". Every sentence is literally true. The guardian "swallowed the Everwick whole", which is exactly what it did. |
| `cs_arrival`            | Maren: "Come home between. Whatever you find." The refrain the payoff turns on.                                                                                    |
| Maren's optional talk   | The Gloam "fills what is left alone".                                                                                                                              |
| `tab_tw_2`              | The Lampwrights' one rule about the Gloam: a house with no one in it goes first.                                                                                   |
| `tab_tw_3`, `tab_tw_4`  | Orla: "Maren says hide it." Then Orla alone, listening to the roots.                                                                                               |
| `cs_briarmother_defeat` | Orla: "Tell Maren I don't blame her." Blame for what?                                                                                                              |
| `tab_gd_2`              | Oathstone's heart had a hairline flaw.                                                                                                                             |
| `tab_gd_4`              | Neve, in the ice: "The stone didn't snatch the flame. It cupped it."                                                                                               |
| `cs_glasswarden_defeat` | Neve: "We hid from the wrong thing. It was never the stone." **The turn is spoken.**                                                                               |
| `tab_cf_2`              | The shut lantern: the heart was built to close around the flame. **The turn is proved.**                                                                           |
| `tab_cf_4`              | Ewart, to Maren, too late: "It isn't keeping the flame from us. It's keeping it from _that_."                                                                      |
| `cs_bellowsking_defeat` | Ewart: "Oathstone never stole the flame. It's holding it."                                                                                                         |
| `cs_hollow_open`        | Maren confesses: she ran, she sent them away. "You came home every time. They never could."                                                                        |
| `tab_ho_2`              | Maren's mark, scratched in the Hollow twenty-four years ago.                                                                                                       |
| `cs_colossus_phase2`    | The chest opens: the Everwick inside, stone ribs curled round it like fingers. "Not stolen. _Held._"                                                               |

### 4.2 The payoff

- **In the fight.** The last phase turns the Colossus's own eye-beam, the Everwick's light
  shining out through it, back onto the dark with Prism. The flame frees its keeper. The
  mechanics of DESIGN 8 already say this; the story makes them mean it.
- **In the ending.** The Gloam runs out of the stone. Oathstone, empty and free, opens its
  hands and lifts the Everwick back up to the Great Lantern, finishing its oath. The hero
  sets the three Kindlings into the flame, one for each Warden, and the Everwick wakes
  whole. Its light runs down the valley into every house that gave a coal.
- **The bookend.** The ending's last panel is the opening's first painting, and its first
  line answers the opening's: "This is how we tell it in Hearthglade _now_."
- **The theme paid.** The Wardens kept the light by hiding it alone, and lost it and
  themselves. The hero kept coming home: to Maren, to the forge, to Tindra's jars and
  Fenn's ring. The game's hub loop is the moral, and Maren says so once, at the door.

---

## 5. The hero

The last apprentice Warden, named by the player. Age unstated (old enough to carry a
lantern alone, young enough to still be an apprentice). Class is their discipline.

- **Start:** carries the flame because there is no one else. Maren's spark is in their
  lantern. The village watches them go with hope and some doubt (Fenn, cheerfully, has
  the most doubt).
- **Middle:** learns, Warden by Warden, that the flame is shared or it is lost. Brings the
  Wardens' last words home to the people they were meant for: Orla's to Maren, Neve's to
  Tindra, Ewart's to Brannoch. Each delivery changes that person.
- **Turn:** learns the guardian is not the enemy, and that the job is not to win the flame
  back but to help the guardian let it go.
- **End:** gives the flame back to everyone. Maren names them Warden, no longer an
  apprentice. Fenn asks to be an apprentice again because of them.

Mechanical rhyme: the Lantern (gear) is the hero's lantern lit from Maren's spark.

---

## 6. The regions

### 6.0 Hearthglade (`hg`): the hub

A village of slate roofs and shut doors around a green, under the dark Great Lantern on
its hill. Brannoch's forge glows at one side; Tindra's moth jars hang along a fence; Fenn's
notice board and the Ember Ring sit at the green's edge. Beneath the Lantern, a round
stone door marked with three empty sockets: the way into the Hollow.

The **Ember Ring** (`hg_ring`) is the old apprentices' practice ring, a circle of braziers
that once taught a dozen apprentices not to die. Fenn keeps the braziers lit and runs the
trials himself, with commentary.

### 6.1 Thornwood (`tw`): the garden that grew a wall

**Then:** the Lantern's orchard and terraces, tended by Lampwright gardeners. Old stone
paths, fallen arches, a well, fruit trees gone wild. Dusk green and gold.

**Orla Mossbeck**, Warden of Root: Maren's oldest friend, a gardener who talked to plants
and swore they listened. Told to hide the Kindling of Root, she buried it at the heart of
her walled garden and grew a wall of briars around it "that no stone could climb". Then
she stayed inside the wall to tend it. Year by year she listened to the roots more than to
anything else, and the Gloam came up through them.

**The Briarmother:** Orla's wall with Orla in it. A vast rooted bloom whose bud holds the
Kindling. _Orla's wall still stands. Orla is the wall now._ Burning her bramble anchors
with Kindle (fire, the thing a garden fears) opens her up. When she is freed, the briars
let go and flower.

Relic: **Kindle**, left in the ruins by the Lampwrights for whoever came after.

### 6.2 Glimmerdeep (`gd`): the hall of a thousand lights

**Then:** the Lampwrights' mines, where light was carried down in glass lanterns. Crystal
caverns and a frozen lake. Blue and violet, properly dark. Lantern-moths followed the
glass lamps down and still drift there.

**Neve Lacewell**, Warden of Glass: mirror-maker, precise and proud, quick to laugh. She
kept lantern-moths in glass jars as lights for the mines and taught her daughter Wren to
do the same. Told to hide the Kindling of Glass, she sealed it in a hall of mirrors under
the frozen lake, so that it showed as a thousand little lights and no one could tell which
was real. Alone among the reflections, she stopped being able to tell which one was her.

**The Glass Warden:** a crystal knight with a mirror shield that shatters and reforms, and
in its second phase a mirrored twin (the real one glows warmer: Neve is the warm one).
Freed, she is the first to say the turn aloud.

Relic: **Windstep**, which lets the hero blink across the gaps the Lampwrights left in the
deep.

### 6.3 Cinderforge (`cf`): the fire that would not stop

**Then:** the Lampwrights' foundry dug into a warm volcano. Brass, red rock, great bellows,
lava channels, the forge where Oathstone's runes were cut. The foundry's records are here.

**Ewart Ferrow**, Warden of Cinder: the foundry's master, big, loud, generous, Brannoch's
older brother and first teacher. Told to hide the Kindling of Cinder, he decided the best
hiding place was the hottest place, and stoked the great furnace day and night so no dark
could stand near it. He never stopped stoking. Near the end he read the foundry's old plans
and learned what Oathstone's heart was built to do, and wrote it down for Maren. By then he
could not leave the fire.

**The Bellows King:** Ewart and his furnace grown into one engine of brass and slag. When
he overheats, the vent on his back opens. Freed, he confirms the turn and sends his brother
a message about hammers.

Relic: **Prism**, a Lampwright lens that makes the hero's shots turn off mirrors.

### 6.4 The Hollow (`ho`): the shut lantern

**Then:** the vault beneath the Great Lantern where the Lampwrights kept their tools for
the flame. Now: Gloam, stone, and the stolen light. Gloam knights (the old Lantern guards,
hollowed) and shades.

**The Hollow Colossus:** Oathstone, hollowed. Its torso fills the arena's top; its hands
roam the floor; its lantern-eye glows with the Everwick's light leaking out through it.

- **Phase 1:** the hands, the Gloam's grip on the stone. Break the runes on them.
- **Phase 2:** the chest opens: the Everwick, cradled in curled stone ribs, behind a veil of
  Gloam. Lighting the braziers (Kindle) drops the veil. _Not stolen. Held._
- **Phase 3:** the Gloam drags the guardian loose; the floor breaks into islands
  (Windstep). Its eye-beam, the flame's own light, can be turned back on it (Prism).

No Warden's name card at the end. The ending is Oathstone's release.

---

## 7. The people of Hearthglade

Each NPC has a voice note, an arc, and a test line. Cover the name: you should still know
who is speaking.

### 7.1 Elder Maren (`maren`)

Senior Warden at the Fall, now about seventy. Keeper of the last spark.

**Voice:** short, plain sentences. Teaches by asking. Calls the hero by name. Dry about her
age. Never says more than she has to, until she has to.

**Arc:** sends the hero out as she once sent the Wardens, and this time asks them to come
home between. Each Warden's freedom loosens something in her. At the Hollow door she tells
the truth: she ran, she sent them away. After the ending she climbs the Lantern stair for
the first time in twenty-four years.

**Test line:** "Sit down before you fall down. Then tell me everything."

### 7.2 Brannoch (`brannoch`)

The village smith. Upgrades gear. Ewart's younger brother; Ewart taught him the trade.

**Voice:** talks like he hammers: short and flat, then one well-placed blow. Few words,
plenty of meaning. Calls the hero "apprentice" until the ending, then "Warden".

**Arc:** gruff, practical, steady. Keeps his brother's old hammer on the wall and never
uses it. After the Bellows King, when the hero brings Ewart's message ("his hammer's still
too light"), he takes the old hammer down and works with it.

**Test line:** "Bring me resin. I'll bring you a better bow. Fair trade."

### 7.3 Tindra (`tindra`)

About ten. Catches lantern-moths in jars. Rewards every third moth found.

**Voice:** fast and bright, all questions and facts, several of them true. Lists things.
Changes subject mid-sentence and comes back to it.

**Arc:** collects moths because her ma, Wren, keeps one jar by the window and says her own
mother made it. After the Glass Warden, the hero brings Neve's words home ("tell her the
moths were for her"). Tindra realizes the moths were always a message. At the end she lets
them all go.

**Test line:** "Moths go where light used to be. That's a fact. I made it up but it's still true."

### 7.4 Fenn (`fenn`)

About nineteen. Keeper of the Ember Ring. Writes the notices on the bounty board.

**Voice:** jokes first, truth second. Announces things like a herald at a fair. Rates
everything. Deflects fear with a joke and nearly gets away with it.

**Arc:** was an apprentice Warden and quit the year the dark came close, because he was
afraid of it. Keeps the old practice ring lit so somebody can learn what he didn't. Doubts
the hero out loud, then cheers for them louder. At the end he asks Maren to take him back
as an apprentice.

**Test line:** "Welcome to the Ember Ring, where the fire is warm and the floor is mostly safe."

### 7.5 The three Wardens, freed

They speak only in their defeat cutscenes, as captions in quotes, after their name card.
Orla: kind, earthy, unhurried. Neve: precise, wry, the first to see clearly. Ewart: loud,
warm, teasing his little brother to the last.

---

## 8. Beat sheet

Cutscene ids in **bold**. Talk states are the NPC rules in `src/story/dialogue/`.

| #   | Beat                                                                                                                                 | Where                    | Cutscene / text                                                                                                                     | State after                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 1   | The valley's story, told by Maren over painted panels (about a minute).                                                              | New game                 | **`cs_intro`** (panels: everwick_dawn, lampwrights, gloam_rising, oathstone_hollowed, flame_swallowed, three_wardens, dark_lantern) |                                                |
| 2   | The last lamp goes out. Maren lights the hero's lantern from her own and sends them to the Thornwood. "Come home between."           | `hg_01`                  | **`cs_arrival`**, dialogue `arrival_maren`                                                                                          | `met_maren`; quests `q_dark_lantern`, `q_root` |
| 3   | Meet Brannoch (first temper), Tindra (moths), Fenn (ring, board). Optional lore from Maren.                                          | Hearthglade              | NPC talk                                                                                                                            | `brannoch_met`, `tindra_met`, `fenn_met`       |
| 4   | Thornwood: ruins, the orchard terraces, Orla's planting records.                                                                     | Thornwood                | tablets `tab_tw_1..4`                                                                                                               |                                                |
| 5   | Kindle found.                                                                                                                        | Thornwood relic room     | **`cs_relic_kindle`**                                                                                                               | `has.kindle`                                   |
| 6   | Orla's wall. "Orla is the wall now."                                                                                                 | Briarmother arena        | **`cs_briarmother_intro`**                                                                                                          | `boss.briarmother.seen`                        |
| 7   | Orla freed. "Tell Maren I don't blame her."                                                                                          | arena                    | **`cs_briarmother_defeat`**                                                                                                         | `boss.briarmother.dead`, Kindling of Root      |
| 8   | Home. Maren hears Orla's words; something she won't say yet. Fenn is impressed you came back.                                        | Hearthglade              | talk `maren_root`, `fenn_root`                                                                                                      | `q_glass`                                      |
| 9   | Burn the bramble on the Glimmerdeep road. Mines, moths, Neve's mirrors, the ice remembers.                                           | Glimmerdeep              | tablets `tab_gd_1..4`                                                                                                               |                                                |
| 10  | Windstep found.                                                                                                                      | Glimmerdeep relic room   | **`cs_relic_windstep`**                                                                                                             | `has.windstep`                                 |
| 11  | A thousand lights. "Only one of them is Neve."                                                                                       | Glass Warden arena       | **`cs_glasswarden_intro`**                                                                                                          |                                                |
| 12  | Neve freed. "We hid from the wrong thing. It was never the stone." **The turn spoken.**                                              | arena                    | **`cs_glasswarden_defeat`**                                                                                                         | Kindling of Glass                              |
| 13  | Home. The hero brings Neve's words to Tindra. Maren goes quiet at "the wrong thing". Brannoch asks the hero to look for his brother. | Hearthglade              | talk `tindra_gran`, `maren_glass`, `brannoch_cf`                                                                                    | `q_cinder`                                     |
| 14  | Blink the broken bridge. The foundry: the oath, the shut lantern, Ewart's tally, Ewart's last note. **The turn proved.**             | Cinderforge              | tablets `tab_cf_1..4`                                                                                                               |                                                |
| 15  | Prism found.                                                                                                                         | Cinderforge relic room   | **`cs_relic_prism`**                                                                                                                | `has.prism`                                    |
| 16  | "Ewart swore he'd keep the fires lit. He never stopped."                                                                             | Bellows King arena       | **`cs_bellowsking_intro`**                                                                                                          |                                                |
| 17  | Ewart freed. "It's _holding_ it." "Tell Brannoch his hammer's still too light."                                                      | arena                    | **`cs_bellowsking_defeat`**                                                                                                         | Kindling of Cinder, `kindlings.3`              |
| 18  | Home. Brannoch takes down his brother's hammer. Maren says: meet me at the door.                                                     | Hearthglade              | talk `brannoch_ewart`, `maren_three`                                                                                                | `q_hollow`                                     |
| 19  | At the door Maren tells the truth. The three Kindlings open the Hollow.                                                              | Hollow door, Hearthglade | **`cs_hollow_open`**, dialogue `hollow_maren`                                                                                       | `hollow_open`                                  |
| 20  | The Hollow: Maren's old mark, the last Lampwright's message.                                                                         | The Hollow               | tablets `tab_ho_1..2`                                                                                                               |                                                |
| 21  | Oathstone rises.                                                                                                                     | Colossus arena           | **`cs_colossus_intro`**                                                                                                             |                                                |
| 22  | The chest opens. "Not stolen. _Held._" **The payoff seen.**                                                                          | arena                    | **`cs_colossus_phase2`**                                                                                                            |                                                |
| 23  | The Gloam drags the guardian loose. "Turn its own light on the dark."                                                                | arena                    | **`cs_colossus_phase3`**                                                                                                            |                                                |
| 24  | The flame lifted home, three Kindlings for three Wardens, the valley relit, the bookend.                                             | after the fight          | **`cs_ending`** (panels)                                                                                                            | `boss.colossus.dead`                           |
| 25  | Credits.                                                                                                                             |                          | **`cs_credits`**                                                                                                                    |                                                |
| 26  | Epilogue: the village after. Every NPC has new words.                                                                                | Hearthglade              | talk `*_end`                                                                                                                        |                                                |

---

## 9. The codex

### 9.1 How the tablets tell the story

Fourteen tablets, each one piece. Read in any order they make sense on their own; read all
of them and the player can assemble the whole Fall, and the turn, before the game says it.
Every region's set moves from old history (the Lampwrights) to the region's Warden (their
own words, scratched later).

| Id         | Title                  | Voice                  | The piece it holds                                              |
| ---------- | ---------------------- | ---------------------- | --------------------------------------------------------------- |
| `tab_tw_1` | The First Lighting     | Lampwright record      | A coal from every hearth. Why the flame belongs to everyone.    |
| `tab_tw_2` | What the Gloam Wants   | Lampwright field note  | The rule: the Gloam fills what is left alone.                   |
| `tab_tw_3` | Orla's Planting Book   | Orla                   | "Maren says hide it." The briar wall begins.                    |
| `tab_tw_4` | The Last Page          | Orla, later            | Alone, listening to the roots. The hollowing, gently.           |
| `tab_gd_1` | Lamps for the Deep     | Lampwright record      | Light carried underground; lantern-moths follow the flame.      |
| `tab_gd_2` | The Stone That Rings   | Lampwright quarry note | Oathstone's heart came from here, with one hairline flaw.       |
| `tab_gd_3` | A Thousand Lights      | Neve                   | The hall of mirrors. "Some days neither can I."                 |
| `tab_gd_4` | What the Ice Remembers | Neve, later            | "The stone didn't snatch the flame. It cupped it."              |
| `tab_cf_1` | The Foundry Oath       | Carved by many hands   | "Keep the flame, whatever comes." Where Oathstone got its name. |
| `tab_cf_2` | The Shut Lantern       | Lampwright plan        | The heart was built to close around the flame. **The proof.**   |
| `tab_cf_3` | Ewart's Tally          | Ewart                  | Stoking the fire. Loud, funny, about his brother.               |
| `tab_cf_4` | For Maren              | Ewart, last            | "It's keeping it from _that_." Too late to leave the fire.      |
| `tab_ho_1` | To Whoever Comes Down  | The last Lampwright    | How to help the guardian: show it the flame. A fight hint.      |
| `tab_ho_2` | Scratched by the Door  | Maren, 24 years ago    | She came down alone, ran, and told the others to run.           |

### 9.2 Other entries (`cx_`)

Fourteen entries unlocked by story progress, never by reading. Text in `src/story/codex.js`.

| Group  | Entries                                                 | Unlock                                                            |
| ------ | ------------------------------------------------------- | ----------------------------------------------------------------- |
| World  | `cx_everwick`, `cx_gloam`, `cx_wardens`, `cx_oathstone` | meeting Maren (`met_maren`)                                       |
| World  | `cx_shut_lantern`                                       | the Hollow opens (`hollow_open`)                                  |
| People | `cx_maren`                                              | `met_maren`                                                       |
| People | `cx_brannoch`, `cx_tindra`, `cx_fenn`                   | meeting each (`brannoch_met`, `tindra_met`, `fenn_met`)           |
| People | `cx_orla`, `cx_neve`, `cx_ewart`                        | their release (`boss.<briarmother/glasswarden/bellowsking>.dead`) |
| Foes   | `cx_gloam_touched`                                      | first steps in the Thornwood (`visited.tw_01`)                    |
| Foes   | `cx_colossus`                                           | first sight of the Colossus (`boss.colossus.seen`)                |

No entry says more than the story has already said: the turn is spoken at beat 12 and confirmed at beat 17.

---

## 10. Ending and epilogue

`cs_ending` (panels, about a minute):

1. **everwick_freed** — The dark runs out of the stone. Oathstone opens its hands and lifts
   the Everwick back up through the Hollow, "the way it was made to".
2. **kindling_root / kindling_glass / kindling_cinder** — The hero sets each Kindling into
   the flame: "for Orla", "for Neve", "for Ewart".
3. **hearthmere_dawn** — The Everwick wakes. Its light runs down the valley into every
   house that gave a coal. Nobody sleeps; they are too busy lighting lamps.
4. **everwick_dawn** (the opening's first painting) — "This is how we tell it in
   Hearthglade now." Oathstone kept the flame until someone came to help it let go. That
   someone was `{name}`. _Warden._

**Epilogue** (NPC talk after `boss.colossus.dead`):

- **Maren** has climbed the Lantern stair. Three new lamps hang on it, one for each Warden.
  She calls the hero "Warden" and offers tea.
- **Brannoch** works with his brother's hammer. "Too light. He was right."
- **Tindra** has let all her moths go. They circle the Lantern now.
- **Fenn** has asked Maren to take him back as an apprentice. She said yes. He is
  insufferable about it.
- **Oathstone** stands beside the Lantern again. The crack in its heart glows gold.

---

## 11. Names for things

For the other parts of the game. Strings with these keys live in `src/story/strings/story.js` unless the
key belongs to another part (marked); for those, use this wording; the story may reword
after integration if needed.

### 11.1 Items, resources, relics, Kindlings

| Thing                             | Name               | One line (for tooltips)                                                | Key                |
| --------------------------------- | ------------------ | ---------------------------------------------------------------------- | ------------------ |
| `heart` pickup                    | **Heartwax**       | Wax from the Great Lantern's first candle. Still warm. Max health +10. | `item.heart.*`     |
| small key                         | **Lampwright Key** | Opens one locked door in its own region.                               | `item.key.*`       |
| lantern-moth                      | **Lantern-moth**   | Drawn to where light used to be. Tindra wants these.                   | `item.moth.*`      |
| health mote                       | **Hearth Mote**    | A little warmth. Heals a little.                                       | `item.health.*`    |
| `glim`                            | Glim               | Motes of light. Everyone in Hearthglade takes them.                    | `res.glim.*`       |
| `resin`                           | Thornresin         | Sticky, sweet-smelling, burns slow.                                    | `res.resin.*`      |
| `glass`                           | Deepglass          | Cold to the touch, even in the forge.                                  | `res.glass.*`      |
| `ore`                             | Cinder Ore         | Still warm from the mountain.                                          | `res.ore.*`        |
| `core`                            | Warden Core        | The hearthstone of a Warden's sanctum. Brannoch's rarest metal.        | `res.core.*`       |
| Kindle                            | Kindle             | Your shots carry the flame: they light braziers and burn bramble.      | `relic.kindle.*`   |
| Windstep                          | Windstep           | Your dash becomes a blink across pits, water and lava.                 | `relic.windstep.*` |
| Prism                             | Prism              | Your shots turn off mirrors, and bounce once off walls.                | `relic.prism.*`    |
| Kindling of Root / Glass / Cinder | as named           | An ember of the Everwick, carried by Orla / Neve / Ewart.              | `kindling.<id>.*`  |

### 11.2 Gear (names fixed by DESIGN 5.2; keys `gear.*`)

Cinderwand, Thornbow, Rune Gauntlet (the class `focus`), Warden's Mantle, Wayfarer's
Greaves, Lantern. Upgrade verb: **temper** ("Temper the Cinderwand to Lv3").

### 11.3 Enemies (`enemy.<kind>.name`)

| Kind        | Name       | Kind          | Name         |
| ----------- | ---------- | ------------- | ------------ |
| `thornling` | Thornling  | `frostcaster` | Frostcaster  |
| `spitter`   | Spitbloom  | `imp`         | Cinder Imp   |
| `boar`      | Briar Boar | `hound`       | Ash Hound    |
| `wisp`      | Gloam-wisp | `golem`       | Slag Golem   |
| `bat`       | Glimmerbat | `knight`      | Gloam Knight |
| `shardback` | Shardback  | `shade`       | Hollow Shade |

### 11.4 Bosses (`boss.<kind>.name` and `.title`)

| Kind          | Name                | Title (name card subtitle)               |
| ------------- | ------------------- | ---------------------------------------- |
| `briarmother` | The Briarmother     | Warden of Root, lost to the Gloam        |
| `glasswarden` | The Glass Warden    | Warden of Glass, lost to the Gloam       |
| `bellowsking` | The Bellows King    | Warden of Cinder, lost to the Gloam      |
| `colossus`    | The Hollow Colossus | Once Oathstone, guardian of the Everwick |

`name.<kind>` (the dialogue speaker names) are defined in the story strings with the same
names.

### 11.5 Places

| Id            | Name        | Short line                                |
| ------------- | ----------- | ----------------------------------------- |
| `hearthglade` | Hearthglade | The village under the dark Lantern.       |
| `thornwood`   | Thornwood   | The Lantern's old orchard, gone wild.     |
| `glimmerdeep` | Glimmerdeep | Crystal mines and a frozen lake.          |
| `cinderforge` | Cinderforge | The Lampwrights' foundry in the mountain. |
| `hollow`      | The Hollow  | The vault beneath the Great Lantern.      |

Landmarks rooms may be named after: the Great Lantern, Lantern Green, Brannoch's
forge, the Ember Ring, the notice board, the Hollow door; Thornwood's orchard terraces,
the old well, Orla's walled garden; Glimmerdeep's lamp-runs, the moth galleries, the
frozen lake, the hall of mirrors; Cinderforge's bellows hall, the rune forge, the record
vault, the great furnace; the Hollow's tool vaults and the guardian's pit.

### 11.6 Panel briefs (the cutscene panels; ids are fixed in `PANEL_IDS`)

| Panel                | What it shows                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `everwick_dawn`      | The Great Lantern on its hill at dawn, the Everwick bright inside, the valley below lit warm. Used first and last. |
| `lampwrights`        | Lampwrights in a line up the hill, each carrying a coal in tongs; doors open behind them; Oathstone half-carved.   |
| `gloam_rising`       | The valley floor at dusk, a slow dark tide in the low fields, a lit farmhouse and an empty one.                    |
| `oathstone_hollowed` | Oathstone beside the Lantern in winter, a dark line running through its chest, its rune-light going out.           |
| `flame_swallowed`    | The guardian bent over the Lantern, the flame vanishing between its closing hands, ground cracking open beneath.   |
| `three_wardens`      | Three Wardens walking away in three directions (forest, lake, mountain), each carrying a small ember.              |
| `dark_lantern`       | Hearthglade today at night: the dark Lantern, low lamps in windows, one small figure with a lantern on the green.  |
| `kindling_root`      | A walled garden in bloom, briars flowering, a green-gold ember rising; a woman's shape in the light.               |
| `kindling_glass`     | A hall of mirrors gone still, one warm reflection among cold ones, a blue-white ember rising.                      |
| `kindling_cinder`    | A great furnace gone quiet, bellows sagging, a red-gold ember rising over the anvil.                               |
| `hollow_gate`        | The round door under the Lantern, three sockets alight, stairs spiraling down into dark.                           |
| `everwick_freed`     | Oathstone's vast stone hands opening upward, the Everwick rising from them, Gloam pouring away like water.         |
| `hearthmere_dawn`    | Light running down the valley; every window lit; people on doorsteps lighting lamps from each other.               |
| `credits_bg`         | Quiet: the lit Lantern from far off, lantern-moths circling it, Oathstone standing guard beside it.                |

---

## 12. What the game data relies on

The story data (`src/story/`) assumes the following of the rest of the game. None of it changes
the architecture's contracts.

**Levels:**

1. `hg_01` (the start room) contains the `npc` `maren` (object id `maren`) and an object with
   `id: 'great_lantern'` at the foot of the Lantern (a `sign` or a `torch`). `cs_arrival`
   points the camera at both (`obj:maren`, `obj:great_lantern`).
2. The Hollow door in Hearthglade is in the same room as Maren, who speaks at the door in the
   cutscene: an object with `id: 'hollow_door'`, a trigger with `cutscene: 'cs_hollow_open'`,
   `when: 'kindlings>=3'`, `once: true`, and the door's lock `'flag:hollow_open'` (the cutscene
   sets that flag). The exit beyond it requires `hollow_open`. Before three Kindlings, its
   `requiresText` reads: "Three empty sockets. Three Kindlings to find."
3. NPC objects are `{ type: 'npc', id: '<npcId>' }` with no fixed `dialogue`, so the talk rules
   choose the line. Brannoch stands near the forge, Tindra by her jars, Fenn by the board and
   the Ring.
4. Each relic plays `cs_relic_<relic>` once when it is taken: a `once` trigger on the relic
   chest's tile with `when: 'relic:<relic>'`.
5. The quest logic is in `src/world/data/quests.js`. The quest strings have exactly these
   steps, so the step count of a quest and its strings change together.

| Quest            | kind, order | start                        | steps (`done`)                                                                        |
| ---------------- | ----------- | ---------------------------- | ------------------------------------------------------------------------------------- |
| `q_dark_lantern` | main 10     | `''`                         | `flag:met_maren`; `flag:visited.tw_01`                                                |
| `q_root`         | main 20     | `flag:met_maren`             | `flag:visited.tw_01`; `relic:kindle`; `flag:boss.briarmother.dead`                    |
| `q_glass`        | main 30     | `flag:boss.briarmother.dead` | `flag:visited.gd_01`; `relic:windstep`; `flag:boss.glasswarden.dead`                  |
| `q_cinder`       | main 40     | `flag:boss.glasswarden.dead` | `flag:visited.cf_01`; `relic:prism`; `flag:boss.bellowsking.dead`                     |
| `q_hollow`       | main 50     | `kindlings>=3`               | `flag:hollow_open`; `flag:visited.ho_01`; `flag:boss.colossus.dead`                   |
| `q_first_temper` | side 60     | `flag:brannoch_met`          | `flag:gear.upgraded`                                                                  |
| `q_moths`        | side 70     | `flag:tindra_met`            | `flag:tindra_three`; `flag:tindra_six`; `flag:tindra_nine` (each with its own reward) |
| `q_ring`         | side 80     | `flag:fenn_met`              | `flag:ring.tier1`; `flag:ring.tier2`; `flag:ring.tier3`                               |

`q_moths` waits on Tindra's flags rather than the moth counts so that her reward arrives
when she hands it over: her talk rules only offer those lines once `moths.3`, `moths.6`
or `moths.9` is set, and the highest one reached sets the lower flags too.

Bounties: Fenn writes the notices. The text names no numbers or rooms, so the counts and
rooms can change freely. `_1` is to defeat an enemy kind (Thornwood `thornling`,
Glimmerdeep `shardback`, Cinderforge `hound`), `_2` to break resource nodes of the region,
and `_3` to clear a marked room without being hit. The board shows the room name for `_3`
from `clean.room`.

**Engine:**

1. The `cs.<id>.<stepIndex>` key for a scene step with a subtitle (`title` with `subtitle`): the
   key `.s` holds the subtitle of that step.
2. In a boss's `defeat` cutscene the boss has dissolved, so the defeat scenes point the
   camera and effects at `hero`, never `boss`.
3. `cs_credits` plays after `cs_ending`. It is a panels cutscene over `credits_bg`, and the
   same lines are the `credits.l01`... keys (one source, `src/story/_credits.js`).
4. `name.hero` is `{name}`, so the hero's lines show the player's name. `format` runs on speaker
   names too.
5. `tools/validate-story.mjs` reads the story files through a loader hook that captures the
   `defineX` calls, so it runs without the game's kernel. It switches to `src/core/const.js`
   and the kernel's `Condition.parse` by itself once those load in Node.

**Graphics:** panel briefs are in 11.6. Cutscenes use only `hero` and `obj:` targets, and
the freed Wardens appear in the `kindling_*` panels.

**UI:** gear strings are `gear.<slot>.name` / `.desc` / `.perk3` / `.perk5`, with the
weapon's name per class as `gear.focus.<classId>.name`. Region lines: `region.<id>.name`,
`region.<id>.desc`.

---

## 13. Fixed facts

| Fact                    | Value                                                                          |
| ----------------------- | ------------------------------------------------------------------------------ |
| Years since the Fall    | 24                                                                             |
| The oath                | "Keep the flame, whatever comes."                                              |
| Oathstone's heart       | Stone from under Glimmerdeep; rings when struck; one hairline flaw             |
| The shut lantern        | The heart closes the guardian around the flame if the dark reaches the Lantern |
| The Gloam's rule        | It fills what is left alone                                                    |
| The First Lighting      | One coal from every hearth in Hearthmere                                       |
| Maren                   | ~70, senior Warden at the Fall; Orla's oldest friend                           |
| Orla Mossbeck           | Warden of Root; gardener                                                       |
| Neve Lacewell           | Warden of Glass; mirror-maker; mother of Wren, grandmother of Tindra           |
| Ewart Ferrow            | Warden of Cinder; foundry master; Brannoch's older brother                     |
| Brannoch Ferrow         | Smith, ~55                                                                     |
| Wren                    | Tindra's mother, ~34; was ten at the Fall; not met in game                     |
| Tindra                  | ~10                                                                            |
| Fenn                    | ~19; quit his apprenticeship at about fifteen                                  |
| Apprentices at the Fall | about a dozen; one left now                                                    |
