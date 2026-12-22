<!--
  Lampfarer Player's Guide: source. Built by tools/build-guide.mjs.
  Dialect: `#` chapter (new page, in the contents), `##` section, `###` small heading,
  `[[Key]]` a key cap, `![caption](img/<name>.png){w=60}` a figure,
  `:::tip` / `:::note` / `:::warn` / `:::spoiler Title` ... `:::` boxes, `:::row` of images,
  `:::pins img/x.png (N | x% | y% | text)`, `{{pagebreak}}`, `[NEED: ...]` a gap still to fill.
  Numbers and names in this guide come from src/.
-->
<!-- The chapters are H1 headings on purpose: the builder starts a new page at each one and lists it in the contents, so the single-H1 rule cannot apply to this file. -->
<!-- markdownlint-disable MD025 -->

# Welcome to Lampfarer

**Carry the flame. Come home.**

Lampfarer is an original top-down fantasy action-adventure that runs in a web browser from a single file. You are the last apprentice Warden of the valley of Hearthmere. The great flame that once lit the valley is gone, and the dark is creeping in. You will move, aim and shoot, dash, solve puzzles, grow your Warden, and go looking for three lost Wardens and the thing that waits at the end of the road.

![The title screen](img/title.png){w=72}

## What you do

- **Fight.** Shoot foes from a distance, dash through danger and use your class skill. Every enemy gives a clear warning before it hurts you.
- **Solve puzzles.** Push stones, turn mirrors, light braziers and cross gaps. A puzzle can never trap you: there is a hint button, and you can always put the room back as it was.
- **Grow.** Gain levels, choose talents, gather materials and have the smith temper your gear.
- **Explore.** Travel out from the village of Hearthglade into four regions and come back home between trips.
- **Come home.** Restore the flame.

## At a glance

|              |                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| **Genre**    | Top-down action-adventure with puzzles                                                                        |
| **Play**     | One player. Keyboard and mouse, or a gamepad                                                                  |
| **Where**    | Your web browser. Made for a desktop browser; automated tests ran in Chromium, the browser Chrome is built on |
| **Classes**  | Three: Emberwright, Gladewatch and Stonewarden                                                                |
| **World**    | The village of Hearthglade and four regions, about thirty rooms in all                                        |
| **Length**   | Designed to take about 60 to 90 minutes on a first play-through                                               |
| **Saving**   | Three save slots, with export and import to a file                                                            |
| **Internet** | Not needed. The game makes no network requests                                                                |

:::note A word on spoilers
This guide is safe to read before you play. The chapter on bosses keeps everything about the fights behind headings marked **SPOILER**. In the web page version they stay closed until you open them.
:::

# Getting started

## Get the game

The game comes as one ZIP file, `lampfarer-<version>.zip`, on the Releases page of the game's repository on GitHub. `<version>` is the version number, for example 1.1.0. Unzip it. Inside are the game, `lampfarer.html`, a `voice` folder with the narration, and this guide as a PDF and as a web page. Keep the `voice` folder next to `lampfarer.html`; the game plays without it, with captions and no narrator. There is nothing to install and no account to make.

## Open it in Chrome

Lampfarer is made for a desktop browser. The automated tests ran in Chromium, the open-source browser that Chrome is built on. The project owner has played it through by hand in **Google Chrome** on a Mac, with a keyboard and a gamepad. Other browsers have not been tested, and no test has run with a real gamepad.

1. Open Chrome.
2. Drag `lampfarer.html` onto the Chrome window. Or right-click the file, choose **Open With** (on a Windows PC, **Open with**), then choose **Chrome**.
3. On the title screen, pick **New Game**, make a Warden and press **Begin**.
4. Press [[F]] for full screen. Press [[F]] again to leave it.

:::warn Other browsers
**Safari and Firefox have not been tested.** The game may work in them, or parts of it may not. If something looks wrong, try Chrome first.
:::

## What you need

- A computer with a keyboard and mouse. A gamepad is optional (see the next chapter for what a gamepad can and cannot do).
- A recent version of Chrome.
- Speakers or headphones, if you want sound. The game has music and sound effects, and the music is made by the game itself as you play.

## Your first minutes

1. **Make your Warden.** Choose a name, a class, a boon, and spend four attribute points. The next chapters explain each choice. You can come back to the attributes later.
2. **Talk to Elder Maren** under the Great Lantern in Hearthglade. Walk up to a person and press [[E]].
3. **Follow the objective** at the top right of the screen. It always tells you what to do next.
4. **Find the road to the Thornwood**, the first region.

If you get stuck on a puzzle, press [[H]] for a hint. If you get lost, press [[Tab]] to open the journal and look at the Tasks and Map pages.

![Hearthglade, the village where every journey starts and ends](img/village.png){w=72}

# Controls

## Keyboard and mouse

| Action                        | Keys                                      |
| ----------------------------- | ----------------------------------------- |
| Move                          | [[W]] [[A]] [[S]] [[D]] or the arrow keys |
| Aim                           | Move the mouse                            |
| Shoot                         | Hold the left mouse button                |
| Class skill                   | Right mouse button or [[Q]]               |
| Dash                          | [[Space]] or [[Shift]]                    |
| Interact, talk, turn a mirror | [[E]]                                     |
| Hint for this room            | [[H]]                                     |
| Reset the puzzle in this room | Hold [[R]]                                |
| Journal                       | [[Tab]] or [[I]]                          |
| Pause                         | [[Esc]] or [[P]]                          |
| Full screen                   | [[F]]                                     |
| Mute                          | [[M]]                                     |

## Gamepad

A gamepad with the standard layout should work in Chrome. The project owner used a real pad when playing the game through; no test has run on a real pad. Press a button once so the browser notices it.

| Action                        | Button                       |
| ----------------------------- | ---------------------------- |
| Move                          | Left stick                   |
| Aim                           | Right stick                  |
| Shoot                         | Right trigger                |
| Class skill                   | Left trigger or right bumper |
| Dash                          | A or left bumper             |
| Interact, talk, turn a mirror | X                            |
| Hint for this room            | Y                            |
| Journal                       | View                         |
| Pause                         | Menu                         |

There is no gamepad button for reset, full screen or mute. To reset a puzzle with a gamepad, open Pause and choose **Reset puzzle**.

:::note What a gamepad cannot do
A gamepad cannot type, so a Warden made with a gamepad keeps the name "Warden". A gamepad also cannot open the file picker that **Import** needs: use the keyboard or mouse for that.
:::

## In the menus

Menus work with the keyboard, the mouse and a gamepad. Use the arrow keys or [[W]] [[A]] [[S]] [[D]] to move, [[Enter]] or [[Space]] to choose and [[Esc]] to go back. On pages with tabs, such as the journal and the options, [[Q]] and [[E]] (or the left and right bumpers) turn the pages. In a dialogue, a cutscene or the name field, the game does not use [[Tab]], so it moves the focus off the game, as it does on any web page.

## Aiming and firing

You aim with the mouse. You shoot where the mouse points, not where you walk, so you can back away from a foe and keep firing. With a gamepad, the right stick aims.

In **Options**, **Hold to fire** is on by default: hold the button to keep firing. Turn it off and one press starts firing and the next press stops. The **Aim line** (on by default) draws a faint line where your shots will go.

## What is on the screen

:::pins img/combat.png
1 | 3 | 4 | Health. The red bar and your health number.
2 | 13 | 8 | Aether. The blue bar powers your class skill. The small mark shows the skill's cost, and the bar glows brighter when the skill is ready.
3 | 20 | 13 | Dash charges. One dot for each dash charge. A gold dot is ready.
4 | 16 | 12 | A reminder that you have points or a talent waiting to spend in the journal (press [[Tab]]). The relics and Kindlings you have found show as small icons in this row.
5 | 73 | 6 | Your current objective.
6 | 9 | 96 | Glim, the game's currency. Other materials show here for a few seconds when you gain them, and always while you are in Hearthglade.
7 | 60 | 61 | The aim line, and the damage you just dealt.
:::

The name of the room appears on screen when you walk in. During a boss fight, the boss's name and health bar sit at the bottom of the screen and fade when you stand under them, so they never hide you.

# Making your Warden

Choose **New Game** on the title screen. The game uses the first free slot. If all three slots are in use, it asks which one to replace, and it shows you what is in that slot before it does anything.

![Character creation](img/create.png){w=76}

You set:

- **Name.** Up to 14 letters, digits, spaces or dashes. A name needs at least one letter or digit.
- **Class.** Three classes, each with its own weapon, class skill and passive.
- **Boon.** One small gift that stays with you.
- **Attributes.** Four points to spend on five attributes. Points you do not spend keep until later.
- **Looks.** Cloak, skin, hair colour and hair style. Looks are only looks: they change nothing else.
- **Difficulty.** Story, Adventure or Heroic. You can change it at any time in Options while you play, and nothing is lost.

## The three classes

:::row
![Emberwright](img/class_emberwright.png)
![Gladewatch](img/class_gladewatch.png)
![Stonewarden](img/class_stonewarden.png)
:::

|                                               | **Emberwright**                                     | **Gladewatch**                 | **Stonewarden**                                           |
| --------------------------------------------- | --------------------------------------------------- | ------------------------------ | --------------------------------------------------------- |
| Style                                         | Flame-caster. Quick bolts, close warmth             | Ranger. Slow, hard, long shots | Rune guardian. Three shards at a time, hard to knock down |
| Weapon                                        | Cinderwand                                          | Thornbow                       | Rune Gauntlet                                             |
| Shots a second                                | 5.0                                                 | 2.2                            | 3.0 (each shot is three shards)                           |
| Damage per shot                               | 9                                                   | 22                             | 7 per shard                                               |
| Shot speed                                    | 520                                                 | 760                            | 480                                                       |
| Range, in tiles                               | 9                                                   | 12                             | 8                                                         |
| Class skill (aether cost)                     | **Nova** (40)                                       | **Volley** (35)                | **Bulwark** (45)                                          |
| Passive                                       | Every fifth bolt blazes: it hits harder and pierces | The dash holds two charges     | Dashing through enemies hurts them and stops them short   |
| Base health                                   | 90                                                  | 100                            | 130                                                       |
| Starting Might, Vigor, Swiftness, Focus, Luck | 2, 1, 2, 4, 1                                       | 3, 2, 3, 1, 3                  | 3, 4, 1, 2, 1                                             |

These are base numbers. Your attributes, gear and talents change them, and the character screen shows your real numbers as you choose.

**Emberwright.** Nova sends a ring of flame out from you and throws enemies back. Every fifth bolt is a blazing bolt that does more damage and passes through one more foe. Fast and close: a good first choice if you like to stay on the move.

**Gladewatch.** Volley looses five arrows in a fan, and every arrow goes straight through what it hits. Arrows hit hard and fly far, but you shoot slowly, so make each one count. Your dash holds two charges, so you can dash twice in a row.

**Stonewarden.** Your gauntlet throws a short spread of three shards. Bulwark raises a ward that turns enemy shots back at their source for 1.5 seconds, then breaks outward in a shockwave. The Stonewarden has the most health. Dash straight through foes to hurt and stagger them.

:::tip Puzzles and the Stonewarden
In puzzles, only the centre shard of the Stonewarden's spread acts on puzzle pieces such as crystals. Aim the middle of the spread at what you want to hit.
:::

## Attributes

You start with four free points. Each level gives you one more, which you spend on the Warden page of the journal. No attribute can go above 12.

| Attribute     | What each point gives                                                                 |
| ------------- | ------------------------------------------------------------------------------------- |
| **Might**     | +8% shot damage                                                                       |
| **Vigor**     | +12 maximum health                                                                    |
| **Swiftness** | +3% move speed and a 4% shorter dash cooldown                                         |
| **Focus**     | +6% fire rate and +8% aether regeneration                                             |
| **Luck**      | +2% critical chance (a critical hit does double damage) and +5% more finds from drops |

A good habit: pick the attribute that fixes what is giving you trouble. Taking too much damage? Add Vigor. Running out of aether? Add Focus. Missing the openings? Add Swiftness.

## Boons

| Boon               | What it does                                                         |
| ------------------ | -------------------------------------------------------------------- |
| **Kindled Heart**  | +15 maximum health                                                   |
| **Fleetfoot**      | +8% move speed                                                       |
| **Deadeye**        | +6% critical chance                                                  |
| **Scavenger**      | +20% Glim from everything                                            |
| **Aether-touched** | Aether comes back 25% faster                                         |
| **Second Wind**    | Once in each room, a blow that would drop you leaves you at 1 health |

## Difficulty

| Setting       | What changes                                                                 |
| ------------- | ---------------------------------------------------------------------------- |
| **Story**     | Foes hit half as hard and have 20% less health. For the tale and the puzzles |
| **Adventure** | The game as it was made to be played                                         |
| **Heroic**    | Foes hit 15% harder and have 30% more health                                 |

Puzzles are the same on every difficulty.

# Fighting

## The basics

- **Move and shoot at the same time.** Your shots go where the mouse points, not where you are walking.
- **Dash.** [[Space]] or [[Shift]] sends you about three tiles in a very short burst. You cannot be hurt during the dash, and it has a short cooldown (0.75 seconds to begin with). The dash is your best defence: use it to get out of a warning shape, not to get into one.
- **Class skill.** [[Q]] or the right mouse button. It costs aether, and aether refills over time (9 a second to begin with, up to a maximum of 100). Wait for the aether bar to brighten before you use a skill.
- **After a hit** you flicker and are safe for a short moment. When you enter a room or wake after a fall, you also get a second in which nothing can hurt you.
- **Health motes.** Foes and pots sometimes drop a small glowing mote. Walk over it to heal a little (20 health).
- **If you fall,** you wake at the entrance of the room where you fell, at full health, having lost a tenth of the Glim you carry. Nothing else is lost. In a boss arena you wake at the last Waystone you used instead.

## Reading enemy warnings

Every enemy tells you before it attacks. It winds up, a line or a circle often shows on the floor where it will strike, and then it strikes. Learn the tell and you can almost always avoid the hit.

- A **line** on the floor shows a charge, a leap or a dive. Step out of the line, or dash across it.
- A **circle** on the floor shows a slam, a burst or the spot a lobbed shot will land. Step out of the circle.
- Many enemies' **eyes turn red** as they wind up. That is the moment to move.
- After a lunge, a leap or a slam, many enemies are **open** for a moment. That is when to shoot them.

Touching an enemy's body can hurt, but only once you have had at least half a second to see it. Some enemies are larger and glow: these tougher foes have more health, are worth more experience and drop more.

:::tip Read before you shoot
When a new kind of enemy shows up, stand back and watch its first attack. The warning is always long enough to see. Shooting comes second.
:::

### Thornwood

| Enemy          | The warning                                                                                                                        | What to do                                                                         |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **Thornling**  | Crouches for 0.4 seconds, then hops about three tiles at you                                                                       | Sidestep or dash as it crouches                                                    |
| **Spitbloom**  | Petals open, the eye turns red, and a line shows its aim for 0.5 seconds. It then spits a seed. A tougher one spits three in a fan | Leave the line. It is rooted, so you can walk around it                            |
| **Briar Boar** | Lowers its head and snorts for 0.65 seconds while a line shows the whole charge. It then charges down that line                    | Step aside. If it hits a wall it is stunned for 1.5 seconds and takes extra damage |
| **Gloam-wisp** | When close, stops and swells for 0.7 seconds over a circle. Then it bursts                                                         | Shoot it down before it arms (it only pops), or leave the circle                   |

### Glimmerdeep

| Enemy           | The warning                                                                                                               | What to do                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Glimmerbat**  | Circles you, then screeches for 0.45 seconds with a line showing its dive                                                 | Leave the line. It flies over gaps                                                                                             |
| **Shardback**   | Its crystal shell turns shots from the front back at you. It rears up for 0.55 seconds over a short line, then lunges     | Walk around it, because it turns slowly, and shoot the glowing patch on its back. After its lunge it lies open for 1.4 seconds |
| **Frostcaster** | Keeps its distance. Lifts its staff for 0.5 seconds, then lobs a frost orb. The landing circle shows for the whole flight | Leave the circle. Frost left on the floor slows you for a few seconds                                                          |

### Cinderforge

| Enemy          | The warning                                                                                                                               | What to do                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **Cinder Imp** | Hunches over a glowing cinder for 0.45 seconds, then lobs it. The landing circle shows for the whole flight                               | Leave the circle. A tougher imp lobs two                                           |
| **Ash Hound**  | Howls when it first sees you, crouches for 0.45 seconds while a line shows its leap, then leaps. After landing it pants for half a second | Dash across the line. They come in packs from different sides                      |
| **Slag Golem** | Slow. When you are close it raises both fists for 0.8 seconds over a circle, then slams                                                   | Leave the circle. After a slam it bends over its fists for a second: shoot it then |

### The Hollow

| Enemy            | The warning                                                                                                                                                                                                                | What to do                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **Gloam Knight** | Its shield blocks everything from the front. It draws its blade back for 0.5 seconds with a line showing the lunge                                                                                                         | Dodge the lunge. Afterwards it stands low for 0.9 seconds with the shield down |
| **Hollow Shade** | Two tells. It thins out for 0.45 seconds before it blinks (and cannot be hurt while thin), with a circle where it will appear. Or it lifts its claws for 0.5 seconds and then casts a slow spiral of shots for 1.2 seconds | Move out of the circle, or weave between the spiral's arms                     |

# Growing stronger

## Levels and experience

Defeating enemies earns experience. When you have enough, you gain a level. Each level gives you **one attribute point** to spend in the journal and **fully heals you**. Level 15 is as strong as a Warden gets.

The first level takes 76 experience, and each level after that takes more. The game is paced so that, if you follow the main path, you reach about level 3 in Thornwood, level 6 in Glimmerdeep, level 9 in Cinderforge and level 12 as you enter the Hollow.

## Talents

At levels 3, 6, 9 and 12 you choose **one talent out of two**. The other is left behind, so think about how you like to play. A screen opens when a talent is ready. If you are in the middle of something, choose **Later**: it waits for you in the journal on the Warden page.

![A talent choice](img/talent.png){w=64}

### Emberwright

| Level | Choose one                                                                                                                                                         |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 3     | **Hot Coals**: +12% shot damage. **Quick Wick**: +12% fire rate                                                                                                    |
| 6     | **Scorching Nova**: Nova sets what it hits burning. **Easy Breath**: Nova costs 20% less aether                                                                    |
| 9     | **Short Fuse**: every fourth bolt blazes, not every fifth. **Bursting Blaze**: a blazing bolt bursts where it hits                                                 |
| 12    | **Second Nova**: Nova rings out twice, with a wider and softer echo. **White Heat**: +10% critical chance, and critical hits do 2.5 times damage instead of double |

### Gladewatch

| Level | Choose one                                                                                                                       |
| ----- | -------------------------------------------------------------------------------------------------------------------------------- |
| 3     | **Heavy Draw**: +12% shot damage. **Light Step**: +8% move speed and a quicker dash                                              |
| 6     | **Seven Arrows**: Volley looses seven arrows in a wider fan. **Steady Hands**: Volley costs 20% less aether                      |
| 9     | **Through and Through**: arrows pass through one more enemy. **Roll and Loose**: after a dash, your next arrow is a critical hit |
| 12    | **Pinning Volley**: Volley arrows slow what they hit. **Third Wind**: one more dash charge                                       |

### Stonewarden

| Level | Choose one                                                                                                              |
| ----- | ----------------------------------------------------------------------------------------------------------------------- |
| 3     | **Stout**: +25 maximum health. **Rune-cut Shards**: +12% shot damage                                                    |
| 6     | **Long Watch**: Bulwark holds for 2.2 seconds. **Quick Ward**: Bulwark costs 20% less aether                            |
| 9     | **Battering Ram**: dashing through enemies hits much harder and throws them aside. **Stone Skin**: take 10% less damage |
| 12    | **Warm Ward**: each shot Bulwark turns back heals you a little. **Long Reach**: shards fly 20% farther and 15% faster   |

## The journal

Press [[Tab]] or [[I]] (View on a gamepad) to open the journal. It has five pages: **Warden** (attributes, talents and your numbers), **Gear**, **Tasks**, **Notes** (the tablets you have read and what the story has told you) and **Map**.

:::row
![The Warden page](img/journal-warden.png)
![The Gear page](img/journal-gear.png)
:::

## Glim and materials

| Resource        | Where to find it                                                                                                                 |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Glim**        | Motes of light, the game's currency. Dropped by every enemy, and found in pots and chests                                        |
| **Thornresin**  | Thornwood foes, resin knots and chests                                                                                           |
| **Deepglass**   | Glimmerdeep foes, glass clusters and chests                                                                                      |
| **Cinder Ore**  | Cinderforge foes, ore veins and chests                                                                                           |
| **Warden Core** | The rarest material. One from each of the three lost Wardens, and one from the Ember Ring (see below). You can hold at most four |

Shoot pots and resource nodes to break them open. A node you break stays broken until you next go home to Hearthglade and set out again.

## Gear and the smith

You carry four pieces of gear. **Brannoch**, the smith in Hearthglade, tempers each piece from level 1 up to level 5, for Glim and materials. The Gear page of the journal shows the next upgrade for each piece and what you are still missing.

| Piece                                                   | Each level adds                                               | Level 3                                            | Level 5                          |
| ------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------- | -------------------------------- |
| **Cinderwand, Thornbow or Rune Gauntlet** (your weapon) | +14% shot damage                                              | Shots pierce one more foe                          | Shots fly 15% faster and farther |
| **Warden's Mantle**                                     | +14 maximum health and 3% less damage taken                   | A burst of speed when you are hurt                 | Attackers take 10 damage         |
| **Wayfarer's Greaves**                                  | 6% shorter dash cooldown and +2% move speed                   | Your dash leaves a trail of embers that hurts foes | One more dash charge             |
| **Lantern**                                             | +12 maximum aether, +8% aether regeneration and a wider light | Skills cost 15% less aether                        | Skills heal you by 10            |

The cost to reach each level is the same for every piece:

| To reach | Glim | Materials                   |
| -------- | ---- | --------------------------- |
| Level 2  | 70   | 5 Thornresin                |
| Level 3  | 140  | 4 Thornresin, 6 Deepglass   |
| Level 4  | 230  | 5 Deepglass, 7 Cinder Ore   |
| Level 5  | 300  | 5 Cinder Ore, 1 Warden Core |

Four Warden Cores exist and there are four pieces of gear, so to bring everything to level 5 you need every core, including the one from the Ember Ring.

Brannoch also has a first job for you, **A First Temper**, with a small bonus of 30 Glim when you temper your first piece.

## Relics

Three relics are hidden in the world, one in each of the first three regions. Each one changes what your shots or your dash can do, and each opens a way that was shut. The game tells you when you find one.

| Relic        | What it does                                                                       |
| ------------ | ---------------------------------------------------------------------------------- |
| **Kindle**   | Your shots carry the flame. They light braziers, burn bramble and set foes burning |
| **Windstep** | Your dash becomes a blink across pits, water and lava (up to about three tiles)    |
| **Prism**    | Your shots bounce off mirrors, and once off walls                                  |

## Tasks, bounties and favors

Press [[Tab]] and open **Tasks**.

- **The way home** is the main thread of the story. The objective at the top right of the screen follows it.
- **Favors** are side jobs people ask of you in Hearthglade. Tindra collects lantern-moths, and every third moth you show her earns a reward. There are nine hidden around the world. Fenn runs the Ember Ring.
- **Bounties** are posted on the **notice board** in Hearthglade as you reach each region. Each one asks you to defeat a number of one kind of foe, break a number of resource nodes, or clear a marked room without being hit. They pay Glim and materials.
- **Lore tablets** are found in the world. Read one with [[E]] and it is written into the **Notes** page.
- **Other journal entries** come with the story: when you meet someone, reach a place that matters or defeat a Warden, the game writes a line about it into the journal, and tells you with "Written in the journal". When several come at once, they are shown one after another. A game you saved with an older version gets the entries you have already earned when you load it.

Other things worth looking for: **Heartwax**, found in the world, raises your maximum health by 10. **Lampwright Keys** each open one locked door in their own region.

## The Ember Ring

The **Ember Ring** in Hearthglade is a repeatable trial against waves of foes, run by Fenn. It has three tiers. Each tier opens when you have put one of the lost Wardens to rest.

| Trial | Waves | Pays                                                        |
| ----- | ----- | ----------------------------------------------------------- |
| 1     | 3     | 80 Glim and 5 Thornresin                                    |
| 2     | 3     | 140 Glim and 6 Deepglass                                    |
| 3     | 4     | 220 Glim and 6 Cinder Ore, and a Warden Core the first time |

You can repeat any trial that you have unlocked: each win pays the Glim and materials again. The Warden Core is paid on the first win of trial 3 only. If you fall during a trial, the Ring simply waits for you to try again.

# Exploring the world

## Hearthglade

The village of **Hearthglade** is your home. Come back to it between trips. In and around the village you will find:

- **Elder Maren**, who sends you on your way.
- **Brannoch**, the smith, who tempers your gear.
- **Tindra**, who collects lantern-moths.
- **Fenn**, who keeps the notice board and the Ember Ring.

## The regions

| Region          | What it is                                                             |
| --------------- | ---------------------------------------------------------------------- |
| **Hearthglade** | The village under the Great Lantern                                    |
| **Thornwood**   | The Lantern's old orchard, gone wild. Thornwood is open from the start |
| **Glimmerdeep** | Crystal mines and a frozen lake. It is properly dark down there        |
| **Cinderforge** | The Lampwrights' foundry in the mountain                               |
| **The Hollow**  | The vault beneath the Great Lantern                                    |

You will meet roads that are shut until you find the right relic, so a region you cannot get into yet is not a mistake. Look for what is blocking it, and for what you might be missing. The objective on the screen points the way.

## Waystones

A **Waystone** is a standing stone with a lamp, found in some rooms. Stand at one and press [[E]]:

- It **heals you fully**.
- It **saves your game**.
- It becomes the place you return to if you ask the game to take you back.

Once you have used a Waystone it is lit, and you can **travel between lit Waystones**. When you stand at a Waystone, a screen offers the others. The **Map** page of the journal does the same: stand at a lit Waystone, open the map and choose where to go.

**Return to Waystone** in the Pause menu takes you back to your last Waystone from anywhere. It is greyed out during a fight (a sealed room, a boss or an Ember Ring trial), or when your Waystone is in the room you are already in.

![The Pause menu](img/pause.png){w=64}

# Puzzles

Most puzzle rooms teach one idea, then twist it. **Puzzles never trap you.** Each one has a hint button and a way to start over.

![A puzzle room in Thornwood](img/puzzle.png){w=72}

## The pieces

| Piece                    | How it works                                                                                                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Stones**               | Walk straight into a stone and hold for a moment to push it one tile. You cannot pull. A stone pushed into water or lava makes a bridge. Pushed into a pit, it fills the pit |
| **Pressure plates**      | Active while you or a stone stands on it                                                                                                                                     |
| **Gates**                | Open while their group is active, for example when all linked plates are pressed                                                                                             |
| **Crystal switches**     | Shoot a crystal to flip it. Some stay on only for a short time                                                                                                               |
| **Braziers**             | Lit by a shot, once you have **Kindle**. Some must be lit in order, and some go out after a time                                                                             |
| **Bramble**              | Burn it with a Kindle shot                                                                                                                                                   |
| **Mirrors and beams**    | Press [[E]] next to a mirror to turn it. A beam turns where it meets a mirror. With **Prism**, your shots bounce off mirrors too                                             |
| **Runes**                | Step on a rune glyph and it lights, and so do the runes next to it. Light them all                                                                                           |
| **Ice**                  | You slide in the direction you were moving until you reach something solid. You cannot dash on ice. You can shoot                                                            |
| **Pits, water and lava** | Stop you walking and dashing. **Windstep** lets you blink across                                                                                                             |
| **Spikes and jets**      | Hurt you when active. They give a clear warning first, and the dash passes through                                                                                           |
| **Doors and keys**       | A Lampwright Key opens a locked door in its own region                                                                                                                       |

Pieces that work together share a **colour and a shape symbol**, so you can tell which gate belongs to which plate even without seeing colours.

## Hints

In any puzzle room, press [[H]] (Y on a gamepad) for a hint, or choose **Hint** in the Pause menu. You get one hint at a time, from a nudge to the full answer in words. The screen tells you how many hints are left for the room.

![The hint screen](img/puzzle-hint.png){w=64}

:::tip Try first, then hint
The first hint is only a nudge. Take hints one at a time, and stop when you can see it.
:::

## Starting over

A **reset rune** stands in every puzzle room, so you can always put the room back as it was. Any of these works:

- Walk up to the rune and press [[E]].
- **Hold** [[R]] for about a second.
- Open Pause and choose **Reset puzzle**.

Reset puts every stone, mirror, rune, brazier and crystal back and moves you to where you came in. It works even after the room is solved, so a wrong push can never strand you. If you leave a puzzle room unsolved and come back, it has been reset for you.

# Bosses

## What to expect

Every boss fight follows the same rules, so you can learn them once:

- **Every attack is warned.** A shape appears on the floor for at least half a second before an attack hurts, and only what stands inside the shape is hit. If you got hit by a boss attack, there was a warning you can learn.
- **A health bar with marks.** The bar shows your boss's health. A mark on it shows where the fight changes. The fight gets harder and faster when it does.
- **Health motes appear** when a fight changes phase, so you have a chance to recover.
- **Each boss is built around the relic from its region.** You will need to use what you have found.
- **There is a Waystone before the boss.** If you fall in a boss arena, you wake at the last Waystone and can try again at full health.
- **Come prepared.** Bring gear that you have tempered, and spend your attribute points.

A boss room is sealed once the fight begins, so prepare before you go in. The health numbers below are for Adventure. Story and Heroic scale them in the same way as other foes (20% less on Story, 30% more on Heroic).

:::tip Before a boss
Rest at the Waystone to heal. Spend any unspent attribute points and choose a waiting talent. Temper what you can at the forge. If you are stuck, drop to a lower difficulty for a while: it can be changed in Options at any time.
:::

:::note Spoilers ahead
The rest of this chapter is about each boss: its name, its attacks and how to beat it. Each boss is behind its own heading marked **SPOILER**. In the web page version, each stays closed until you open it.
:::

:::spoiler SPOILER: The Briarmother (Thornwood)
The first of the lost Wardens, rooted at the centre of her arena. She has **1,300 health** and two phases.

- **Her attacks.** Vine-whip sweeps, seed volleys that sprout thornlings, and roots that burst up out of the floor in lines. Each is warned.
- **Her bud is armoured.** While it is closed, shots do only 15% of their damage. It opens for a short time after she finishes a combination of attacks. Shoot it then.
- **Four bramble anchors** stand around the arena. They burn only to fire, so you need **Kindle**. Burn all four and she is stunned open for several seconds.
- **At half health** she gets quicker, and adds radial bursts of thorns.
- **Tip.** Stay moving, burn the anchors early, and spend her open moments on the bud.
  :::

:::spoiler SPOILER: The Glass Warden (Glimmerdeep)
A crystal knight in a frozen arena. It has **1,100 health** and two phases.

- **Its mirror shield** turns shots from the front aside. It can be hurt from behind, and from any side while it is charging a beam.
- **It shatters and reforms** somewhere else in the arena, with a warned burst where it comes back.
- **Its attacks.** Prismatic beams, ice spikes and fans of shards. The ice slows you.
- **Pit lanes** cross the arena. With **Windstep** you can blink across them to reach the knight's back.
- **At half health** a mirrored twin made of colder glass joins in and copies its attacks. The real one glows warmer.
  :::

:::spoiler SPOILER: The Bellows King (Cinderforge)
A furnace machine of brass and rivets. It has **1,700 health** and two phases.

- **Its attacks.** Sweeping flame-breath, hammer slams that send out shockwave rings, and mortar shots with markers on the ground. Each attack adds to its heat.
- **When it overheats,** it stamps to a station and the vent on its back opens. That vent is the weak point. The brass body takes only a scratch.
- **The mirrors.** The vent is on the line of one of the arena's fixed mirrors. With **Prism**, a shot that bounces off a mirror reaches the vent from the front of the arena.
- **At half health** lava creeps in from the four corners, ring by ring. Each ring is warned before it runs, and it never covers the places you need to stand to shoot the mirrors.
  :::

:::spoiler SPOILER: The Hollow Colossus (The Hollow)
The final boss. A giant of old stone with three phases and a separate health bar for each: **1,200, then 1,400, then 1,600**. The camera pulls back so that you can see the whole arena.

- **Phase 1: the hands.** Two great hands slam, sweep and grab. After a slam, the three runes on the back of that hand are bare for a moment. That is the only place it can be hurt. Break both hands.
- **Phase 2: the veil.** Its chest opens to show the stolen flame behind a veil of Gloam. Light the four braziers in the arena with **Kindle** and the veil drops for a short window. Watch for eye-beam sweeps, falling rubble and other foes.
- **Phase 3: islands.** It tears free, and the floor breaks into three islands. **Windstep** crosses the channels. Rings of Gloam-fire spread outward, and the eye casts a long lance. Stand behind one of the two fixed mirrors and the lance is turned back into the eye with **Prism**, which staggers the giant for a long moment and opens its heart.
  :::

# Saving and loading

## Slots and autosaves

There are **three save slots**. Each holds one game. Your game is saved automatically at these moments:

- when you **enter a room** (but not the first room right after you load a game);
- at a **Waystone**;
- after a **boss's defeat scene** (a game saved there loads in that boss's arena);
- after a **gear upgrade** at the smith;
- after a **quest reward**;
- after an **Ember Ring** win;
- before an **Export**, and when you **quit to the title** (both only if something has changed, and neither during a fight);
- when the **browser page is hidden or closed**, if something has changed.

**Pause, Save** saves by hand. It does not work while "foes are near", which means during a fight in a sealed room, a boss fight or an Ember Ring trial. A small message tells you each time a hand save worked.

If you quit to the title during a fight, the game warns you that your progress since the last save will be lost and asks first.

If a save cannot be written, the game shows **Not saved** at the top right. Before the first save of a new game, the Pause card says **Not saved yet**.

:::pins img/pause.png
1 | 42 | 11 | The Pause card for your Warden: class, level, where you are, how long you have played, and when you last saved.
2 | 78 | 27 | Save, Export and Load Game.
3 | 78 | 57 | Hint, Reset puzzle and Return to Waystone.
:::

## Where saves live

Your browser keeps saves for the page, and writes them to disk a few seconds after the game saves. If the browser crashes (not a normal close) in those few seconds, the last few seconds of saves can be lost. A slot is never damaged by this. Each slot also keeps a backup copy of the previous good save, and the game uses it if the main copy cannot be read.

If you open the game as a file from your computer, there is one more thing to know. In Chromium, the browser Chrome is built on, every local file you open gets one shared storage area. Any other HTML file you open from your disk can read, change or erase the game's saves, and all of those files share one storage quota. The automated checks confirmed this in Chromium; other browsers were not checked and may differ.

:::warn Export is your lasting backup
Saves live in the browser. Clearing the browser's site data can remove them. **Export a save file now and then**, and keep it somewhere safe.
:::

## Export

Choose **Pause, Export**. The game writes a file such as `lampfarer-slot1-20261217-1430.wick.json` to your downloads folder. If your computer has no working clock, the date part is left out. The file name still ends in `.wick.json`: the extension was kept on purpose when the game was renamed. The game now and then reminds you to export, for example after your first save and after two hours of play since your last export. You can turn the reminders off in Options.

You can also export from the **Load Game** screen, where each slot has **Export to a file**.

## Import

On the title screen choose **Import**, pick a slot, then choose the file.

- If the slot already holds a game, the game asks first (**Replace**, **Export first** or **Cancel**), and asks once more after it has read the file (**Yes** or **No**).
- The game checks the file. It tells you if it had to correct anything, and warns you if the file was changed after it was saved, or has no check mark.
- While the game waits for the file, the screen says "Choose the file in the window that opened." and shows **Back**. If you close the file window without choosing a file and the game keeps waiting, press **Back**. A file you choose after pressing **Back** is still read.
- A gamepad cannot open the file picker: use the keyboard or mouse.

## Load, erase and recover

**Load Game** on the title screen shows each slot: the class and level, where you are, how long you have played and when you last saved. Choose a slot to see what you can do with it:

- **Load**, **New game here**, **Export to a file** and **Import a file here**.
- **Erase** clears a slot after a question. An erased game **can still be brought back** with **Recover erased save**, until something new is saved in that slot.
- **Go back to last save** returns to your last save while you are playing that slot. Anything since is lost.
- **Export pre-update save** keeps a copy of the save from before the last update of the game, when there is one.
- A slot marked **(newer version)** was saved by a newer version of the game. This version leaves it alone. Export it, then play it in the newer version.
- A slot marked **(damaged)** cannot be read. The game tries the backup copy first. **Export what is there** saves the damaged text and its backup as files.

## If "Not saved" shows

It means the browser is not keeping the game. You can play on, but your progress lives only in this window.

1. Open Pause and choose **Export** now. Keep the file.
2. Free some space, or try another browser, then save again. "Saving works again" shows when it succeeds.
3. Do not close the tab before you export. To go on later, use **Import** with the file.

While "Not saved" shows, **Erase** is refused too, because an erase that could not be kept would bring the game back later. Erase works again once saving does.

# Options

Open Options from the title screen or from the Pause menu. Every option takes effect at once and is remembered.

:::row
![Sound](img/options-sound.png)
![Play](img/options-play.png)
![Screen](img/options-screen.png)
:::

## Sound

| Option         | What it does                                                                                                                                                                | Starts at |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| **All sound**  | The volume of everything                                                                                                                                                    | 80%       |
| **Music**      | The volume of the music                                                                                                                                                     | 60%       |
| **Effects**    | The volume of shots, steps and the world                                                                                                                                    | 80%       |
| **Voices**     | The volume of spoken lines                                                                                                                                                  | 80%       |
| **Mute**       | Silences everything. [[M]] does the same in play                                                                                                                            | Off       |
| **Music from** | **Recorded** plays recorded music when the game has it. **Made live** plays the music that the game makes as you play. A track that is missing falls back to the live music | Recorded  |

## Play

| Option               | What it does                                                                | Starts at      |
| -------------------- | --------------------------------------------------------------------------- | -------------- |
| **Difficulty**       | Story, Adventure or Heroic. Shown only while you play. Change it any time   | What you chose |
| **Hold to fire**     | On: hold to keep firing. Off: one press starts firing and the next stops it | On             |
| **Aim line**         | A faint line shows where your shots will go                                 | On             |
| **Text speed**       | How fast talk appears: Normal, Slow, Fast or All at once                    | Normal         |
| **Button prompts**   | Show keyboard keys, gamepad buttons, or whichever you used last             | Last used      |
| **Export reminders** | Now and then, a reminder to keep a copy of your game as a file              | On             |

## Screen

| Option           | What it does                                                                  | Starts at |
| ---------------- | ----------------------------------------------------------------------------- | --------- |
| **Screen shake** | How much the screen shakes on big hits. Zero turns it off. It goes up to 150% | 100%      |
| **Flashes**      | **Reduced** keeps bright flashes small and soft                               | Full      |
| **Detail**       | Less detail runs smoother on a slow machine: Automatic, Low, Medium or High   | Automatic |

## Comfort settings

- To turn **screen shake off**, set Screen shake to zero.
- To keep **bright flashes small**, set Flashes to Reduced.
- To make **talk appear all at once**, set Text speed to All at once.
- To see the right **button names**, set Button prompts to Keyboard or Gamepad.
- To **lower the difficulty** without losing anything, set it to Story in Options while you play.
- On a slow computer, set **Detail** to Low.

# Ten tips for new Wardens

1. **Press [[H]] early.** Puzzles never trap you, and the first hint is only a nudge.
2. **Watch a new enemy's first attack** before you shoot back. Lines and circles on the floor show where it will hit.
3. **Dash out of danger, not into it.** You cannot be hurt during the dash, and the dash comes back quickly, but not at once.
4. **Keep moving while you shoot.** Your shots go where the mouse points, so you can back away and keep firing.
5. **Spend your points.** The **Tab** prompt in the top left means you have attribute points or a talent waiting.
6. **Use Waystones.** They heal you, save your game and set where you come back to. Rest at one before a boss.
7. **Walk around a Shardback.** Its shell turns shots from the front. The glowing patch on its back is the place to hit.
8. **Make a Briar Boar hit a wall.** Its charge line shows where it will go. A wall stuns it for 1.5 seconds, and it takes extra damage while it is dazed.
9. **Visit the smith and the notice board** every time you come home. Brannoch tempers your gear, and the board posts bounties that pay materials.
10. **Export a save file now and then.** It is your lasting backup.

# Troubleshooting

| Problem                                              | What to try                                                                                                                                                |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The file opens as text, or the page is blank         | Open it in Chrome: right-click the file, then **Open With**, then **Chrome**.                                                                              |
| Something looks or sounds wrong in Safari or Firefox | These browsers are untested. Try Chrome                                                                                                                    |
| It runs slowly or stutters                           | Close other tabs and programs. Set **Detail** to Low in Options, Screen. Try full screen ([[F]])                                                           |
| There is no sound                                    | Check **All sound**, **Music** and **Effects** in Options, make sure **Mute** is off ([[M]]), and check your computer's volume                             |
| The gamepad does nothing                             | Press a button on it once. Use a gamepad with the standard layout, in Chrome. A gamepad cannot type a name or open the file picker                         |
| "Not saved" appears                                  | See "If Not saved shows" in the saving chapter. Export your game, then free space or try another browser                                                   |
| I made a puzzle impossible                           | You cannot: hold [[R]] (or use Pause, **Reset puzzle**) and the room goes back. Press [[H]] for hints                                                      |
| I lost a game                                        | Open **Load Game** on the title screen and look at the slot. Try **Recover erased save**, **Go back to last save**, or **Import** from a file you exported |
| A slot says "(newer version)"                        | That save is from a newer version of the game. It is kept as it is. Export it and play it in the newer version                                             |
| I want to move my game to another computer           | Export on this computer, copy the `.wick.json` file over, and use **Import** on the other one                                                              |
| I cannot get past a boss                             | Rest at the Waystone, spend attribute points, pick a talent, temper your gear, and try again. You can lower the difficulty in Options at any time          |

If a private or guest browser window is in use, or the browser blocks site storage, the game cannot keep your saves. The game tells you with a "Not saved" message. Export before you close the window.

# About

**Lampfarer** is an original game: its world, story, art and music were made for it.

## Made by

**Made by Kyle and his team of AI assistants.**

|       |                    |
| ----- | ------------------ |
| Larry | coordination       |
| Cade  | code and music     |
| Mazie | levels and puzzles |
| Loren | story              |
| Vera  | QA                 |
| Knox  | security           |
| Noah  | recovery           |
| Paige | documentation      |

_Thank you for carrying the flame._

Lampfarer was made by Kyle and his team of AI assistants. The code, graphics, levels, story and sound were all made by AI assistants under Kyle's direction. The narrator's voice is AI-generated; it is not a recording of a real person.

## Version

Lampfarer version 1.1.0.

Free to play. Copyright (c) 2026 Agentic Plumb Line, LLC. All rights reserved.

You may download it and play it, free of charge, for your own personal, non-commercial use, and keep copies of the download for that use. Everything else is reserved: without written permission you may not copy, change, publish, share, sell, rent or otherwise distribute Lampfarer or any part of it, and you may not use any part of it in other works. As the one exception, you may copy the source code to your own computer, build the game from it and run its tests, only to review how it was made. That gives you no other permission to use it. To ask for permission, use the contact form at agenticplumbline.com.

This guide describes the version above. A later version of the game may change some numbers or screens.
