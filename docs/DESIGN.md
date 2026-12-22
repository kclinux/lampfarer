# LAMPFARER: Game Design Brief

The design of Lampfarer: what the game is, its rules and its numbers. It describes the
game as it ships. `docs/ARCHITECTURE.md` says how the code is built, and `docs/LEVELS.md`
holds the room-by-room design.

Lampfarer is a polished, top-down fantasy action-adventure that runs in a web browser.

## 0. Non-negotiables

1. **Everything is original.** No names, characters, art, music, maps, sounds or UI copied
   or closely imitated from any existing game, book, film or brand. The genre is "top-down
   action-adventure with puzzles". The content is original.
2. **No third-party code or assets in the shipped game.** Plain JavaScript, Canvas 2D,
   Web Audio. Dev tools (esbuild, Playwright) never ship. No fonts, images or samples from
   anywhere except music generated for this project.
3. **Offline and self-contained.** The shipped game makes zero network requests. No
   analytics, no CDN, no remote fonts. No `eval`, no `new Function`, no string timers.
4. **Never trust save data.** Imported and stored saves are validated field by field
   (types, ranges, known ids) before use. Player-typed text (hero name) is never put into
   HTML; it is only drawn on canvas with `fillText`.
5. **Every puzzle is provably solvable and can never soft-lock.** Each puzzle room has a
   reset, resets when re-entered while unsolved, and ships with a machine-checked solution.
6. **It must feel great.** Visuals, puzzle clarity, moment-to-moment feel and sound come
   first when trading off scope. Cut content before cutting polish.
7. **Clean run.** No console errors, no unhandled promise rejections, no NaN positions,
   steady 60 fps on a modern Mac at 1080p and above.

## 1. High concept

**Lampfarer** — _Carry the flame. Come home._

The valley of Hearthmere lived for an age under the light of the **Everwick**, a flame kept
in the Great Lantern above the village of **Hearthglade**. Its light held back the
**Gloam**, a creeping dark that hollows out whatever it touches. The **Lampwrights** who lit
the Everwick also built its guardian: **Oathstone**, a colossus of rune-carved stone.

A generation ago the Gloam found a crack in Oathstone's heart. Hollowed, the guardian
swallowed the Everwick whole and sank beneath the Lantern. Three senior **Wardens**
each carried away a surviving ember of the flame, a **Kindling**, and sealed themselves in
three sanctums to keep the embers from the Colossus. None returned. The Gloam reached them
too.

The player is the last apprentice Warden. Elder Maren sends them to recover the three
Kindlings (of **Root**, **Glass** and **Cinder**), open the **Hollow** beneath the Lantern,
and face the **Hollow Colossus** to free the Everwick.

Tone: warm, a little melancholy, hopeful. Storybook, not grimdark. Brief, well-written
text. The three sub-bosses are the lost Wardens: fights should feel like release, not
slaughter. (The story bible, `docs/STORY.md`, names the people and gives their history.
Ids, region names, relic names and the structure below are fixed.)

## 2. Structure

| #   | Region (id prefix)     | Theme                                                     | Relic found                                               | Sub-boss (own level)                                       | Reward                          |
| --- | ---------------------- | --------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------- |
| 0   | **Hearthglade** (`hg`) | Lantern-lit village hub                                   | none                                                      | none                                                       | none                            |
| 1   | **Thornwood** (`tw`)   | Overgrown forest ruins, dusk greens and gold              | **Kindle** (shots ignite)                                 | **The Briarmother** (`briarmother`)                        | Kindling of Root, Warden Core   |
| 2   | **Glimmerdeep** (`gd`) | Dark crystal caverns and a frozen lake, blues and violets | **Windstep** (dash becomes a blink over gaps)             | **The Glass Warden** (`glasswarden`)                       | Kindling of Glass, Warden Core  |
| 3   | **Cinderforge** (`cf`) | The Lampwrights' foundry in a volcano, reds and brass     | **Prism** (shots ricochet off mirrors and once off walls) | **The Bellows King** (`bellowsking`)                       | Kindling of Cinder, Warden Core |
| 4   | **The Hollow** (`ho`)  | Beneath the Lantern. Gloam, stone, the stolen flame       | none                                                      | **The Hollow Colossus** (`colossus`), the giant final boss | Ending                          |

Gating (hub exits): Thornwood is open from the start. The Glimmerdeep road is choked with
Gloam-bramble (needs **Kindle**). The Cinderforge road crosses a broken bridge (needs
**Windstep**). The Hollow door opens with all three Kindlings.

Each region: about 6 rooms (combat, puzzle, relic room, a second puzzle using the relic),
then a **sub-boss level** of two rooms: an approach gauntlet with a Waystone, then the
arena. Target about 30 rooms total, play time 60 to 90 minutes. Fewer, better rooms beat
more rooms.

Plus **The Ember Ring** (`hg_ring`): a repeatable wave-survival trial in Hearthglade with
three tiers (unlocking after each region), paying resources and one Warden Core at tier 3.

## 3. Controls

| Action                              | Keyboard / mouse      | Gamepad                         |
| ----------------------------------- | --------------------- | ------------------------------- |
| Move                                | W A S D (arrows also) | Left stick                      |
| Aim                                 | Mouse                 | Right stick                     |
| Shoot (hold)                        | Left mouse            | RT                              |
| Class skill                         | Right mouse or Q      | LT or RB                        |
| Dash                                | Space or Shift        | A or LB                         |
| Interact / talk / rotate            | E                     | X                               |
| Hint for this room                  | H                     | Y                               |
| Reset the puzzle in this room       | Hold R                | none (Pause, then Reset puzzle) |
| Character, gear, quests, codex, map | Tab or I              | View (Back)                     |
| Pause, save, options                | Esc or P              | Menu (Start)                    |
| Fullscreen / mute                   | F / M                 | none                            |

Menus work with keyboard, mouse and gamepad.

## 4. The hero

### 4.1 Attributes (all start at the class values; +4 free points at creation; +1 per level)

| Attribute     | Effect per point                                        |
| ------------- | ------------------------------------------------------- |
| **Might**     | +8% shot damage                                         |
| **Vigor**     | +12 max health                                          |
| **Swiftness** | +3% move speed, −4% dash cooldown                       |
| **Focus**     | +6% fire rate, +8% aether regeneration                  |
| **Luck**      | +2% critical chance (crits deal 2×), +5% resource drops |

Cap each attribute at 12.

### 4.2 Classes (unique stats, weapon, skill, passive)

|                                            | **Emberwright**                        | **Gladewatch**                              | **Stonewarden**                                                       |
| ------------------------------------------ | -------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------- |
| Fantasy                                    | Flame-caster                           | Ranger                                      | Rune guardian                                                         |
| Start Might/Vigor/Swift/Focus/Luck         | 2 / 1 / 2 / 4 / 1                      | 3 / 2 / 3 / 1 / 3                           | 3 / 4 / 1 / 2 / 1                                                     |
| Base health                                | 90                                     | 100                                         | 130                                                                   |
| Weapon ("Focus" gear)                      | Cinderwand: fast ember bolts           | Thornbow: slow, hard, long shots            | Rune Gauntlet: 3-shard spread, short range                            |
| Shots/sec, damage, speed px/s, range tiles | 5.0, 9, 520, 9                         | 2.2, 22, 760, 12                            | 3.0, 7×3 (14° spread), 480, 8                                         |
| Skill (aether)                             | **Nova** (40): radial burst, knockback | **Volley** (35): 5 piercing arrows in a fan | **Bulwark** (45): 1.5 s barrier that reflects shots, then a shockwave |
| Passive                                    | Every 5th bolt blazes and pierces      | Dash holds 2 charges                        | Dashing through enemies damages and staggers them                     |

Aether: max 100, regen 9/s base. Dash: 0.16 s burst, about 3 tiles, 0.75 s cooldown base,
invulnerable during the burst.

Shot range is at least 8 tiles for every class. **No puzzle may need a shot longer than
7 tiles.**

### 4.3 Creation

Name (max 14 chars, letters/digits/space/'-'), class, 4 free attribute points, one
**Boon**, and looks (cloak color, skin tone, hair color and style). A live preview shows
the hero.

Boons: Kindled Heart (+15 max health), Fleetfoot (+8% move speed), Deadeye (+6% crit),
Scavenger (+20% Glim), Aether-touched (+25% aether regen), Second Wind (once per room,
survive a killing blow at 1 health).

### 4.4 Growth (character development)

- **XP and levels**, cap 15. XP to next level: `40 + 30·L + 6·L²`. Each level: +1
  attribute point (spent in the Character screen), full heal, fanfare.
- **Talents** at levels 3, 6, 9 and 12: pick one of two, per class (8 per class).
- Deaths: respawn at the room entrance (boss arenas: at the approach Waystone) with full
  health, losing 10% of carried Glim. Nothing else is lost.

## 5. Gear, resources and objectives

### 5.1 Resources

| Id      | Name                                | Where                                        |
| ------- | ----------------------------------- | -------------------------------------------- |
| `glim`  | Glim (motes of light, the currency) | Every enemy, pot, chest                      |
| `resin` | Thornresin                          | Thornwood enemies, resin knots, chests       |
| `glass` | Deepglass                           | Glimmerdeep enemies, glass clusters, chests  |
| `ore`   | Cinder Ore                          | Cinderforge enemies, ore veins, chests       |
| `core`  | Warden Core                         | One per sub-boss, one from Ember Ring tier 3 |

### 5.2 Gear (four pieces, levels 1 to 5, upgraded by Brannoch the smith in Hearthglade)

| Slot      | Name               | Per level                                             | Perks                                                                |
| --------- | ------------------ | ----------------------------------------------------- | -------------------------------------------------------------------- |
| `focus`   | class weapon       | +14% shot damage                                      | Lv3: +1 pierce. Lv5: +15% shot speed and range                       |
| `mantle`  | Warden's Mantle    | +14 max health, +3% damage resist                     | Lv3: brief burst of speed when hurt. Lv5: thorns (attackers take 10) |
| `greaves` | Wayfarer's Greaves | −6% dash cooldown, +2% move speed                     | Lv3: dash leaves a damaging ember trail. Lv5: +1 dash charge         |
| `lantern` | Lantern            | +12 max aether, +8% aether regen, bigger light radius | Lv3: skill costs −15%. Lv5: skill also heals 10                      |

Upgrade costs (the table is in `src/world/economy.js`; every slot pays the same):

| To level | Glim | Materials        |
| -------- | ---- | ---------------- |
| 2        | 70   | 5 resin          |
| 3        | 140  | 4 resin, 6 glass |
| 4        | 230  | 5 glass, 7 ore   |
| 5        | 300  | 5 ore, 1 core    |

There are 4 cores and 4 pieces: maxing everything requires clearing all sub-bosses and the
Ember Ring. Resources must be earnable without grinding more than a few minutes: tune
drops so a normal first pass through a region funds about 3 upgrades.

### 5.3 Objectives (quest log)

- **Main quests**: one per region plus the opening and the finale.
- **Gear objectives**: the log always shows the next upgrade for each gear piece, what it
  costs, and what the player still lacks ("Temper the Cinderwand to Lv3: 2 more Deepglass").
  Brannoch gives a first guided upgrade quest with a bonus.
- **Bounties** on the Hearthglade notice board: 2 or 3 per region (defeat N of an enemy,
  break N nodes, clear a room without being hit), paying resources.
- **Lantern-moths**: 9 hidden collectibles (3 per region). Tindra rewards every third.
- **Lore tablets**: fill the Codex when read. The other 14 entries come with the story: meeting a person, finding a place, defeating a Warden or first seeing the Colossus writes one into the journal (`unlock` in `src/story/codex.js`).
- **Ember Ring** tiers.

## 6. World rules and the room format

Rooms are tile grids. Tile = 40 px. The view is 960×540 (24×13.5 tiles). A standard room is
24×14; rooms may be larger (the camera scrolls), up to 44×30.

### 6.1 Tiles (layout characters)

| Char | Tile id  | Walk         | Shots pass | Beams pass | Notes                                    |
| ---- | -------- | ------------ | ---------- | ---------- | ---------------------------------------- |
| `#`  | `wall`   | no           | no         | no         | Region-styled wall                       |
| `.`  | `floor`  | yes          | yes        | yes        |                                          |
| `,`  | `floor2` | yes          | yes        | yes        | Decorative variant (grass, rug, grating) |
| `o`  | `pit`    | no           | yes        | yes        | Windstep blink crosses up to 3 tiles     |
| `~`  | `water`  | no           | yes        | yes        | A pushed block makes a bridge            |
| `L`  | `lava`   | no           | yes        | yes        | A pushed block makes a bridge. Glows     |
| `i`  | `ice`    | yes (slides) | yes        | yes        | See 6.4                                  |
| `=`  | `bridge` | yes          | yes        | yes        | Also what a block in water/lava becomes  |
| `T`  | `pillar` | no           | no         | no         | Tree, stalagmite or column by region     |
| ` `  | `void`   | no           | no         | no         | Outside the room, drawn black            |

Any other character must be defined in the room's `legend` (see 6.2). The default legend
also maps these object shorthands (floor underneath): `B` block, `P` plate (group `A`),
`G` gate (group `A`), `S` switch (group `A`, toggle), `F` brazier (group `A`),
`%` bramble, `M` mirror `/`, `W` mirror `\`, `C` chest (needs `loot` via `objects`),
`p` pot, `n` resource node (region default), `t` torch, `R` reset rune, `Y` waystone,
`x` lantern-moth.

### 6.2 Room data (one ES module per room in `src/world/rooms/`)

```js
export default {
  id: 'tw_02',
  name: 'The Weighing Court',
  region: 'thornwood',
  w: 24,
  h: 14,
  layout: [/* h strings, each exactly w chars */],
  legend: { a: { tile: 'floor', obj: { type: 'plate', group: 'B' } } }, // optional
  objects: [
    // tile coordinates, 0-based, x right, y down
    { type: 'exit', x: 23, y: 6, w: 1, h: 2, to: 'tw_03', spawn: 'w' },
    { type: 'door', x: 12, y: 0, lock: 'group:A', latch: true },
    { type: 'enemy', kind: 'thornling', x: 10, y: 4 },
    { type: 'chest', x: 20, y: 3, loot: { resin: 3, glim: 25 } },
  ],
  spawns: { default: [2, 7], w: [1, 7], e: [22, 7] }, // tile coords, by entry name
  props: { dark: 0.25, music: 'thornwood', ambience: 'forest', weather: 'motes' },
  puzzle: { kind: 'blocks', goal: 'group:A', solvedFlag: 'tw_02.solved' }, // optional
  hints: ['A gentle nudge.', 'A stronger nudge.', 'The full answer in words.'],
  onEnter: null, // cutscene id played once on first entry
};
```

### 6.3 Objects (the contract between level data, the solver and the runtime)

**Signals.** A _group_ is a short string. A group's signal is ON when **all** of its inputs
are active (inputs: plates, receptors, braziers, switches, rune sets). A group with no
inputs is OFF. Outputs (gates, doors, emitters with a `group`, chests with a `lock`) read
it. `latch: true` on an output means once it opens it stays open (and the solved flag is
stored in the save).

| Type          | Params                                                       | Exact behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exit`        | `x,y,w,h,to,spawn,requires?`                                 | Walking into the zone moves to room `to` at its spawn `spawn`. `requires` is a flag name; unmet shows `requiresText`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `door`        | `lock`, `latch?`                                             | Solid tile until unlocked. `lock` is `'enemies'` (all enemies in the room dead), `'group:X'`, `'key'` (uses one small key from `res.keys[region]`), `'flag:NAME'`, or `'solved'` (room puzzle solved).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `gate`        | `group`, `invert?`                                           | Solid while the signal is OFF (or ON if `invert`). Never closes on top of the player or a block; it waits.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `block`       | none                                                         | Stone, one tile, grid-aligned. The player pushes it by walking straight into it for 0.3 s while within 40% of a tile of its row or column. It moves exactly one tile in that cardinal direction if the target tile is `floor`, `floor2`, `bridge`, `ice` or holds a `plate` or `rune`, and holds no solid object (block, closed gate or door, bramble, brazier, mirror, chest, npc, emitter, receptor, switch) and no enemy. Target `water` or `lava`: the block sinks and that tile becomes `bridge`. Target `pit`: the block falls and that tile becomes `floor`. On `ice` it keeps sliding until the next tile is not valid. Blocks cannot be pulled. Blocks stop shots and beams. |
| `plate`       | `group`                                                      | Active while the player or a block is on its tile.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `switch`      | `group`, `mode: 'toggle' \| 'timed'`, `time?`                | A crystal. A player shot (or a beam) hitting it flips it (`toggle`) or turns it on for `time` seconds (`timed`). Solid. Stops shots.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `brazier`     | `group`, `order?`, `timed?`                                  | Lit by a player shot only with the **Kindle** relic. All braziers of a group lit turns the signal on. With `order` (1..n) they must be lit in ascending order; a wrong one puts the whole group out. With `timed` (seconds) each goes out after that long. Solid. Stops shots.                                                                                                                                                                                                                                                                                                                                                                                                        |
| `bramble`     | `permanent?`                                                 | Solid. A player shot with **Kindle** burns it away. Regrows when the room is re-entered unless `permanent` (then stored as a flag).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `emitter`     | `dir: 'n'\|'e'\|'s'\|'w'`, `group?`                          | Fires a beam along the grid from its tile in `dir`. On when it has no `group` or its group is ON. Solid.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| beam rules    |                                                              | A beam goes tile by tile. It passes tiles marked "beams pass". It stops at walls, pillars, blocks, closed gates and doors, braziers, chests, npcs and other emitters. At a `mirror` it turns. At a `receptor` or `switch` it stops and activates it. Max length 60 tiles (loops just end).                                                                                                                                                                                                                                                                                                                                                                                            |
| `mirror`      | `orient: '/' \| '\\'`, `fixed?`                              | Solid. **E** next to it flips it between `/` and `\` unless `fixed`. Travel direction mapping. `/`: east→north, north→east, west→south, south→west. `\`: east→south, south→east, west→north, north→west. With the **Prism** relic, player shots reflect off mirrors by the same mapping (a shot is treated by its dominant axis when it hits).                                                                                                                                                                                                                                                                                                                                        |
| `receptor`    | `group`                                                      | Active while a beam hits it. Solid.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `rune`        | `group`, `lit?`                                              | A floor glyph. When the player _enters_ its tile it toggles itself and the orthogonally adjacent runes of the same group. Signal ON when all runes of the group are lit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `reset`       | none                                                         | Reset rune. **E** restores every block, mirror, rune, brazier, switch and timed thing in the room to its initial state and puts the hero back at the spawn they entered by. It keeps working after the room is solved: the pieces go back and the room stays solved (so a wrong push in a solved room can never strand the hero). Every puzzle room must have one reachable from the entry without solving anything.                                                                                                                                                                                                                                                                  |
| `hazard`      | `kind: 'spikes'\|'jet'`, `period`, `on`, `offset?`, `dir?`   | Hurts (15) while active. Active for `on` seconds every `period` seconds, shifted by `offset`. `jet` also covers the 2 tiles in `dir`. A clear telegraph precedes activation by 0.5 s. Dash invulnerability passes through.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `chest`       | `loot`, `lock?`                                              | **E** opens. `loot` keys: `glim, resin, glass, ore, core, key, relic, moth, heart`. Opened state is saved.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `pot`, `node` | `kind?`                                                      | Breakable by shots. Pots drop Glim and sometimes health. Nodes (`resin`, `glass`, `ore`) drop 1 to 2 of the region material. Respawn on room re-entry (nodes only once per visit to the region hub).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `npc`         | `id`, `dialogue`                                             | **E** talks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `tablet`      | `codex`                                                      | **E** reads a lore tablet, unlocking its codex entry. The other codex entries unlock by story progress, not here.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `sign`        | `text`                                                       | **E** reads a short line.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `waystone`    | none                                                         | **E**: full heal, save, set respawn. Listed for fast travel between found Waystones.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `torch`       | `radius?`, `color?`                                          | Light source. Solid.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `enemy`       | `kind`, `elite?`, `group?`                                   | Spawns that enemy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `waves`       | `trigger: [x,y,w,h]`, `waves: [[{kind,x,y}...]...]`, `lock?` | When the player enters the trigger, exits seal and the waves spawn in order.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `trigger`     | `x,y,w,h`, `once?`, `cutscene?`, `flag?`, `toast?`           | Invisible zone.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `boss`        | `kind`                                                       | Boss spawn point and arena controller.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `moth`        | `id`                                                         | Collectible lantern-moth.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

### 6.4 Ice

When the player's center enters an `ice` tile they slide in the cardinal direction of
their dominant movement at 300 px/s, input ignored, until the next tile in that direction
is not `ice`-walkable (they stop on the last ice tile) or is non-ice walkable floor (they
step onto it and regain control). Dash is disabled while sliding. Shooting is allowed.

### 6.5 Relic effects (all puzzle uses)

- **Kindle**: player shots light braziers and burn brambles. Shots also burn enemies
  (3 damage/s for 2 s).
- **Windstep**: the dash becomes a blink: it may cross up to 3 tiles of `pit`, `water` and
  `lava` if a walkable tile lies beyond them to land on; otherwise it stops at the edge. Without the
  relic those tiles stop a dash.
- **Prism**: player shots reflect off mirrors (unlimited, within range) and bounce once
  off walls.

### 6.6 Puzzle quality bar

- One idea per room, taught in a safe first room, then twisted once or twice. No pixel
  hunting, no hidden rules, no trial-and-error with a cost.
- Combat and puzzle rarely at the same moment. If enemies share a puzzle room, they are
  cleared first or are stationary.
- Every puzzle room ships: a machine-checked solution (`tools/solve.mjs`), three hints of
  rising strength, a reset rune, and a written solution in `docs/LEVELS.md`.
- Sokoban-style rooms: at most 4 blocks, minimal solution at most about 25 pushes.
- The player can always return to the region entrance and to Hearthglade.

## 7. Enemies

About a dozen kinds, each with one clear behavior and a readable tell before it hurts.

| Region      | Kinds (id)                                                                                                                                                                         |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thornwood   | `thornling` (hopping chaser), `spitter` (rooted bloom, aimed seed shots), `boar` (briar boar: telegraphed line charge, stunned on walls), `wisp` (drifting gloam-wisp that bursts) |
| Glimmerdeep | `bat` (erratic swooper), `shardback` (armored front reflects shots; open after its lunge), `frostcaster` (slow orbs that leave slowing frost)                                      |
| Cinderforge | `imp` (hops, lobs arcing cinders), `hound` (pack leaper), `golem` (slow slag golem, ground-slam ring)                                                                              |
| The Hollow  | `knight` (gloam knight: shield, lunge), `shade` (blinks, fires spiral shots)                                                                                                       |

A shade blinks only to floor with a clear line to the hero (no solid tile or closed barrier between), 140 to 260 px away. If eight tries find no such spot, it does not blink. Why: a shade that lands beyond a bramble wall while the waves keep the room sealed would leave one enemy out of the player's reach.

Touching an enemy's body is fair once the player could see that enemy for at least 0.5 s. A boss's own attacks stay under the strict rule: every hit is warned first. Contact from adds a boss spawns (the Briarmother's sprouted thornlings, for example) counts as ordinary enemy contact.

Elites (`elite: true`): larger, glowing, +150% health, drop more. Contact and shot damage
10 to 25; the player never dies in fewer than 4 hits at base health. Enemies drop Glim,
region material (by Luck), XP, and sometimes a health mote.

## 8. Bosses

Shared rules: a named intro (letterbox, camera pan, name card, roar and shake); a health
bar with phase pips; every attack is telegraphed for at least 0.5 s; no unavoidable
damage; health motes appear at phase changes; a death sequence (hit-stop, flashes,
dissolve); a short cutscene; rewards. Each fight uses its region's relic.

| Boss                    | Health                       | Sketch                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **The Briarmother**     | 1300                         | A vast rooted bloom at arena center. Vine-whip sweeps, seed volleys that sprout thornlings, roots that erupt in lines. Her bud is armored (15% damage) until it opens after a combo. Burning the four bramble anchors with Kindle stuns her open. Phase 2 at 50%: faster, radial thorn bursts.                                                                                                                                                                                                                                                |
| **The Glass Warden**    | 1100                         | A crystal knight. Its mirror shield reflects frontal shots. It shatters and reforms elsewhere, fires telegraphed prismatic beams, lays ice. Vulnerable from behind and while charging. The arena has pits to blink across. Phase 2: a mirrored twin (the real one glows warmer).                                                                                                                                                                                                                                                              |
| **The Bellows King**    | 1700                         | A furnace automaton. Flame-breath sweeps, hammer slams with shockwave rings, slag mortars with ground markers. When overheated, the vent on its back opens: the weak point. Arena mirrors let Prism shots strike the vent from the front. Phase 2: lava creeps in from the edges.                                                                                                                                                                                                                                                             |
| **The Hollow Colossus** | 3 phases, 1200 / 1400 / 1600 | **Giant.** Its torso fills the top of a 30×20 arena; two huge hands roam the floor; a lantern-eye in its head. P1: hands slam, sweep and grab; the rune on a hand is vulnerable after a slam; break both. P2: the chest opens on the stolen Everwick behind a Gloam veil; lighting the arena braziers (Kindle) drops the veil for a window; eye-beam sweeps, falling rubble, adds. P3: it tears free; the floor breaks into islands (Windstep); rings of gloam-fire; arena mirrors can turn its own eye-beam back (Prism) for a long stagger. |

## 9. Look

Procedural, generated at load, cached to offscreen canvases. Painterly-vector with soft
shading, not chunky pixels.

- Light from the upper left. Every solid thing has a soft contact shadow.
- Dark outline at 70% of the local color's darkness, never pure black. 2 px at 1×.
- Each region has a 6-color palette plus an accent glow; the hero's shots and the Kindle
  flame are always warm gold-orange so the player's light reads against any palette.
- Dynamic lighting: per-room ambient darkness, with lights from the hero's lantern, shots,
  torches, crystals, lava, braziers and bosses. Glimmerdeep is properly dark.
- Juice: screen shake (trauma model, scalable in Options), hit-stop on big hits, hit
  flashes, damage numbers, dash afterimages, shot trails, impact sparks, death dissolves,
  dust, floating motes, leaves, snow-glints, embers. Particles are additive where they
  glow.
- Boss bar: it stays at the bottom of the screen and fades to about 30% while the hero is under it, because the hero enters every boss room at the bottom center.
- UI: parchment-and-brass panels drawn procedurally, system serif type
  (`Palatino, 'Palatino Linotype', 'Book Antiqua', Georgia, serif`), gold accents.
- Cutscenes: letterboxed. Painted panels (procedural illustrations with slow pan and
  parallax) for the intro and ending; in-world scripted scenes elsewhere. Skippable.
- Accessibility options: screen-shake scale, flash reduction, aim line toggle, hold-to-fire
  toggle, volume sliders, difficulty (Story / Adventure / Heroic).

## 10. Sound

- **Music** (generated for this project; one looping track each): `title`, `hearthglade`,
  `thornwood`, `glimmerdeep`, `cinderforge`, `hollow`, `subboss`, `colossus`, `ending`.
  The game must also run with any or all tracks missing, using a built-in synthesized
  fallback score. Cross-fades between tracks; the music ducks under dialogue and under
  narration.
- **Effects**: all synthesized with Web Audio at run time. Punchy: layered transient plus
  body plus tail, a master compressor, a short generated reverb. Slight random pitch per
  play. The full event list is in `docs/ARCHITECTURE.md`.
- Per-region ambience beds (wind and birds, cave drips, forge rumble, the Hollow's hum).
- **Narration**: the opening, the ending and the story captions have a narrator, a voice
  that is AI-generated and says so in the credits. There are 42 recorded lines, one file
  each, shipped with the release. A line that is not there is silent and the caption stands
  alone. While a line sounds the music, the ambience and the effects are lowered under it
  (the numbers are in `docs/ARCHITECTURE.md` 3.10).

## 11. Save and load

- Three save slots. Each holds the latest state (manual saves and autosaves share a slot).
- Autosave on every room change and at Waystones. Manual save from the pause menu.
- Title: Continue, New Game (pick a slot), Load Game (slot summaries), Options.
- **Export** a slot to a `.wick.json` file and **import** one, for backup and moving
  between machines.
- Saves are versioned (`v`), validated on load, and migrated forward.
- Storage goes through `Platform.storage` so a native wrapper can swap it.

## 12. Platform seams

- No entitlement seam and no paywall: the whole game is open from the first room to the credits.
- One storage seam and one input seam (touch could be added later).
- All player-facing text lives in `src/story/` so it can be localized.
- Nothing in the game names the tools used to make it.
