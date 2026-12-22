# Lampfarer: Levels

The room-by-room design of the game: the world graph, every puzzle with its solution and
hints, the fights, the arenas, the secrets, the placement tables, the economy and the
checks that prove it. A puzzle's solution is spoilers.

Everything here is data in `src/world/rooms/*.js` (one file per room),
`src/world/data/quests.js` and `src/world/data/flags.js`. Coordinates are tiles, `(x,y)`,
origin top-left. "N/E/S/W" are up/right/down/left on screen.

Contents: 1 World graph. 2 Room list. 3 Puzzles (idea, solution, hints). 4 Fights.
5 Arenas. 6 Secrets and returning-player rewards. 7 Placement tables. 8 Quests, bounties,
flags. 9 Economy. 10 Ember Ring. 11 Checks. 12 Settled rules and limits.

---

## 1. World graph

31 rooms: Hearthglade 4, Thornwood 8, Glimmerdeep 8, Cinderforge 8, Hollow 3.
14 puzzle rooms. Each region follows the same spine:

`fight (teach) → puzzle (teach) → fight (test) → puzzle (twist) → relic shrine (teach the
relic) → puzzle on the relic (twist) → approach (gauntlet + Waystone) → arena`

The relic of each region opens the road to the next, so the order is natural but not
locked by story flags: Kindle burns the bramble on the Glimmerdeep road, Windstep blinks
the broken bridge on the Cinderforge road, all three Kindlings open the Hollow door.

```text
                                    ho_03  The Heart of the Hollow (Colossus)
                                      |
                                    ho_02  The Gloam Stair (Waystone)
                                      |
                                    ho_01  The Glyph Stair (runes)
                                      |  requires hollow_open (3 Kindlings + cs_hollow_open)
 tw_01 ──W── hg_01 Lantern Green ──E── hg_02 Smithy Lane ──E (Windstep gap)── cf_01
              |  (start, Maren,        |    |
              |   Waystone, board)     |    S── hg_03 Lampwrights' Garden (runes, heart)
              S── hg_ring              N (Kindle bramble)
                  Ember Ring           |
                                     gd_01
```

### Thornwood (west of Lantern Green)

```text
                      tw_08 Briarmother
                        |
 tw_05 ──E── tw_06 ──E── tw_07 (Waystone)
  |  Kindle    |
 tw_04         S (shortcut: Gloam-bramble, burned from tw_03's side once you have Kindle)
  |            |
 tw_03 ──E─────┘
  |
 tw_02
  |
 tw_01 ──E── hg_01
```

### Glimmerdeep (north of Smithy Lane)

```text
                     gd_08 Glass Warden
                       |
 gd_05 ──E── gd_06 ──N── gd_07 (Waystone)
  |Windstep    |
 gd_04         E (shortcut: ledge across 3 pits in gd_03, door opens when gd_06 is solved)
  |            |
 gd_03 ────────┘
  |
 gd_02
  |
 gd_01 ──S── hg_02
```

### Cinderforge (east of Smithy Lane)

```text
                     cf_08 Bellows King
                       |
 cf_05 ──N── cf_06 ──E── cf_07 (Waystone)
  |Prism       |
 cf_04         W (shortcut: door in cf_03 opens once you have been in cf_06)
  |            |
 cf_03 ────────┘
  |
 cf_02 ──W── cf_01 ──W── hg_02
```

(cf_01 → cf_02 → cf_03 run east; cf_03 → cf_04 → cf_05 run north; cf_05 → cf_06 north;
cf_06 → cf_07 east; cf_07 → cf_08 north.)

### Every connection

| Room    | Exit                           | To (spawn)                        | Condition                                                              |
| ------- | ------------------------------ | --------------------------------- | ---------------------------------------------------------------------- |
| hg_01   | W (0,10)                       | tw_01 (e)                         |                                                                        |
| hg_01   | E (35,10)                      | hg_02 (w)                         |                                                                        |
| hg_01   | S (17,21)                      | hg_ring (n)                       |                                                                        |
| hg_01   | N (17,0)                       | ho_01 (s)                         | `requires: hollow_open`; doors (17,1),(18,1) lock `flag:hollow_open`   |
| hg_02   | W (0,8)                        | hg_01 (e)                         |                                                                        |
| hg_02   | N (8,0)                        | gd_01 (s)                         | permanent Gloam-bramble at (7..10, 2..3): Kindle                       |
| hg_02   | E (35,8)                       | cf_01 (w)                         | broken bridge, pits x28..30: Windstep                                  |
| hg_02   | S (26,17)                      | hg_03 (n)                         |                                                                        |
| hg_03   | N (11,0)                       | hg_02 (s)                         |                                                                        |
| hg_ring | N (13,0)                       | hg_01 (s)                         |                                                                        |
| tw_01   | E (31,7)                       | hg_01 (w)                         |                                                                        |
| tw_01   | N (8,0)                        | tw_02 (s)                         |                                                                        |
| tw_02   | S (11,13) / N (11,0)           | tw_01 (n) / tw_03 (s)             | N: gates, tw_02 puzzle                                                 |
| tw_03   | S (13,15) / N (13,0)           | tw_02 (n) / tw_04 (s)             |                                                                        |
| tw_03   | E (27,7)                       | tw_06 (s)                         | permanent brambles (24,7),(24,8): Kindle                               |
| tw_04   | S (11,13) / N (11,0)           | tw_03 (n) / tw_05 (s)             | N: gates, tw_04 puzzle                                                 |
| tw_05   | S (11,13) / E (23,6)           | tw_04 (n) / tw_06 (w)             | E: gates, tw_05 puzzle                                                 |
| tw_06   | W (0,6) / E (23,6) / S (11,13) | tw_05 (e) / tw_07 (w) / tw_03 (e) | E: gates, tw_06 puzzle                                                 |
| tw_07   | W (0,6) / N (26,0)             | tw_06 (e) / tw_08 (s)             | waves lock the room while they run                                     |
| tw_08   | S (13,17)                      | tw_07 (n)                         | sealed while the boss lives                                            |
| gd_01   | S (13,15) / N (14,0)           | hg_02 (n) / gd_02 (s)             |                                                                        |
| gd_02   | S (11,13) / N (11,0)           | gd_01 (n) / gd_03 (s)             | N: gates, gd_02 puzzle                                                 |
| gd_03   | S (14,17) / N (14,0)           | gd_02 (n) / gd_04 (s)             |                                                                        |
| gd_03   | E (29,9)                       | gd_06 (e)                         | 3-pit gap (Windstep) and doors (28,9),(28,10) lock `flag:gd_06.solved` |
| gd_04   | S (11,13) / N (12,0)           | gd_03 (n) / gd_05 (s)             | N: gate, gd_04 puzzle                                                  |
| gd_05   | S (3,13) / E (23,6)            | gd_04 (n) / gd_06 (w)             | E: gates, gd_05 puzzle                                                 |
| gd_06   | W (0,6) / N (17,0) / E (23,9)  | gd_05 (e) / gd_07 (s) / gd_03 (e) | N: gates, gd_06 puzzle                                                 |
| gd_07   | S (17,13) / N (26,0)           | gd_06 (n) / gd_08 (s)             | waves                                                                  |
| gd_08   | S (13,17)                      | gd_07 (n)                         | boss                                                                   |
| cf_01   | W (0,7) / E (31,6)             | hg_02 (e) / cf_02 (w)             |                                                                        |
| cf_02   | W (0,6) / E (23,6)             | cf_01 (e) / cf_03 (w)             | E: gates, cf_02 puzzle                                                 |
| cf_03   | W (0,6) / N (14,0)             | cf_02 (e) / cf_04 (s)             |                                                                        |
| cf_03   | E (29,9)                       | cf_06 (w)                         | doors (27,9),(27,10) lock `flag:visited.cf_06`                         |
| cf_04   | S (11,13) / N (4,0)            | cf_03 (n) / cf_05 (s)             | N: gates, cf_04 puzzle                                                 |
| cf_05   | S (11,13) / N (11,0)           | cf_04 (n) / cf_06 (s)             | N: gates, cf_05 puzzle                                                 |
| cf_06   | S (11,13) / E (23,9) / W (0,9) | cf_05 (n) / cf_07 (w) / cf_03 (e) | E: doors `solved`                                                      |
| cf_07   | W (0,9) / N (26,0)             | cf_06 (e) / cf_08 (s)             | waves                                                                  |
| cf_08   | S (13,17)                      | cf_07 (n)                         | boss                                                                   |
| ho_01   | S (11,13) / N (10,0)           | hg_01 (n) / ho_02 (s)             | N: doors `solved`                                                      |
| ho_02   | S (14,21) / N (14,0)           | ho_01 (n) / ho_03 (s)             | pits (Windstep), bramble (Kindle), door `group:P` (Prism)              |
| ho_03   | S (14,19)                      | ho_02 (n)                         | boss                                                                   |

Rule kept everywhere: a puzzle gate stands at the exit edge, and the spawn on its far side
is inside the room, so a hero arriving from either side reaches the reset rune and can
solve the room. Shortcuts open from the far side only (tw_03 bramble needs the relic found
beyond it; gd_03 and cf_03 doors read a flag set beyond them), so no shortcut skips a
puzzle.

---

## 2. Room list

| Room    | Name                      | Size  | Purpose                              | Idea                                                                |
| ------- | ------------------------- | ----- | ------------------------------------ | ------------------------------------------------------------------- |
| hg_01   | Lantern Green             | 36×22 | hub, start                           | Maren, Fenn, board, Waystone, the Great Lantern and the Hollow door |
| hg_02   | Smithy Lane               | 36×18 | hub                                  | Brannoch (smith), Tindra; the two blocked roads seen from day one   |
| hg_03   | The Lampwrights' Garden   | 24×14 | optional puzzle (teach runes), heart | two rune sets: a row of 3 and a 2×2 square                          |
| hg_ring | The Ember Ring            | 28×18 | trial arena                          | open ring of ember floor, 4 pillars for cover                       |
| tw_01   | Thornwood Verge           | 32×16 | fight (teach)                        | thornlings in the open, one spitter; trees as cover                 |
| tw_02   | The Mossed Court          | 24×14 | puzzle (teach blocks)                | three plates, two stones: you are the third weight                  |
| tw_03   | Bramblecross              | 28×16 | fight (test)                         | mixed Thornwood roster in a crossroads; clean-room bounty           |
| tw_04   | Fenwater Ford             | 24×14 | puzzle (twist blocks)                | stones sink in water and become bridges                             |
| tw_05   | The Rootfire Shrine       | 24×14 | relic shrine (teach Kindle)          | Kindle chest; light two braziers, burn a bramble                    |
| tw_06   | The Lamplit Mere          | 24×14 | puzzle (twist Kindle)                | four ordered braziers in a pond; lit braziers block shots           |
| tw_07   | Briarwatch                | 32×14 | approach                             | three waves, Waystone, Prism secret                                 |
| tw_08   | The Briarmother's Thicket | 28×18 | sub-boss arena                       | Briarmother                                                         |
| gd_01   | The Glimmer Gate          | 30×16 | fight (teach)                        | bats, a frostcaster, a sliding ice floor                            |
| gd_02   | The Skating Hall          | 24×14 | puzzle (teach ice)                   | slide from pillar to pillar to a plate                              |
| gd_03   | The Shard Gallery         | 30×18 | fight (test) + teach crystal switch  | shardbacks; a switch to shoot over pits; clean-room bounty          |
| gd_04   | The Still Mirror          | 24×14 | puzzle (twist ice)                   | no pillar lines up: slide a stone to make one                       |
| gd_05   | The Shrine of Windstep    | 24×14 | relic shrine (teach Windstep)        | islets in a chasm, each one blink further                           |
| gd_06   | The Sunken Stair          | 24×14 | puzzle (twist Windstep)              | 4-tile chasm: drop a stone in to make it 3                          |
| gd_07   | The Frozen Choir          | 32×14 | approach                             | three waves, Waystone, blink moth                                   |
| gd_08   | The Glass Throne          | 28×18 | sub-boss arena                       | Glass Warden; pit lanes to blink behind it                          |
| cf_01   | The Cinder Steps          | 32×16 | fight (teach)                        | imps and hounds around lava pools                                   |
| cf_02   | The Lens Room             | 24×14 | puzzle (teach beams)                 | two mirrors take a lamp's beam round a lava pool                    |
| cf_03   | The Brass Junction        | 30×18 | fight (test)                         | golem, imps, hounds; clean-room bounty; Prism vault                 |
| cf_04   | The Crucible Walk         | 24×14 | puzzle (twist beams)                 | sink a stone in lava to reach a mirror                              |
| cf_05   | The Prism Vault           | 24×14 | relic shrine (teach Prism)           | two shots off fixed mirrors into crystals                           |
| cf_06   | The Shared Lens           | 24×14 | puzzle (twist Prism)                 | one mirror serves a beam and a shot, turned opposite ways           |
| cf_07   | The Bellows Gallery       | 32×14 | approach                             | three waves, Waystone, Kindle moth                                  |
| cf_08   | The Furnace Heart         | 28×18 | sub-boss arena                       | Bellows King; four fixed corner mirrors                             |
| ho_01   | The Glyph Stair           | 24×14 | puzzle (twist runes)                 | 3×3 rune floor with one way in                                      |
| ho_02   | The Gloam Stair           | 32×22 | approach (traversal exam)            | each relic once, a fight, Waystone                                  |
| ho_03   | The Heart of the Hollow   | 30×20 | final arena                          | Colossus; braziers, mirrors, breakable floor                        |

Teach / test / twist per mechanic:

| Mechanic          | Teach (safe, one idea)            | Test                        | Twist (once)                                         |
| ----------------- | --------------------------------- | --------------------------- | ---------------------------------------------------- |
| Stones and plates | tw_02                             | tw_04 (with water)          | tw_04: water turns stones into bridges               |
| Kindle            | tw_05 (two braziers, one bramble) | tw_06                       | tw_06: order, and a lit brazier blocks the next shot |
| Ice               | gd_02 (hero only)                 | gd_04                       | gd_04: a sliding stone becomes the stopper           |
| Crystal switch    | gd_03 (shoot it over pits)        | tw_07, cf_03, ho_02 secrets | with Prism, off a mirror                             |
| Windstep          | gd_05 (islets)                    | gd_06                       | gd_06: fill one pit so 4 becomes 3                   |
| Beams and mirrors | cf_02                             | cf_04                       | cf_04: reach the mirror over sunk-stone walkway      |
| Prism             | cf_05                             | cf_06                       | cf_06: one mirror, two jobs                          |
| Runes             | hg_03                             | ho_01                       | ho_01: one entry, a 3×3 grid, walking order matters  |

---

## 3. Puzzles

Every solution below was replayed step by step on the real `src/world/puzzle-core.js`
with the room's listed relics and again with all three relics; all 14 end in the solved
state. The machine proofs are `tools/solve.mjs`'s
(section 11): every room from every entry spawn, with the listed relics and with all three,
from every saved-latch start, stored in `tests/solutions/<roomId>.json` as action text
(`n e s w` step or push, `Bd` blink, `Sd` shoot, `Fx,y` flip). The solver's action lists
are not always the shortest; the written ones below are the ones to read.

Notation: "push N" = walk into the stone from its south side, moving it one tile north.
The hint lines are the room's `hints` array, in order: nudge, pointer, answer.

### hg_03 The Lampwrights' Garden (runes, teach, optional)

Idea: a glyph flips itself and its neighbors of the same set. Row A: three runes
(4..6, 4). Square B: 2×2 at (16..17, 4..5). Both sets lit opens the doors (11..12, 8) to a
chest with a heart.

1. Walk to (5,3), above the middle rune of the row. Step S onto (5,4): all three light.
2. Walk to (15,4), west of the square. Step E onto (16,4).
3. Step S onto (16,5). 4. Step E onto (17,5). 5. Step N onto (17,4). Each square rune is
   entered once and flipped three times, so all four are lit. The doors open.
   Hints: "Step onto a glyph. Watch which glyphs change with it." / "A glyph flips itself and
   the glyphs beside it. Step onto the middle of the row from above." / "Row: step onto the
   middle one from outside. Square: walk onto each of the four once, without stepping off."

### tw_02 The Mossed Court (stones, teach)

Idea: three plates, two stones, gate opens while all three are pressed; you are the third
weight. Plates (6,3), (11,4), (17,3). Stones (8,7), (14,6).

1. West stone: from (9,7) push W twice, to (6,7).
2. From (6,8) push N four times: the stone stands on plate (6,3).
3. East stone: from (13,6) push E three times, to (17,6).
4. From (17,7) push N three times: on plate (17,3).
5. Stand on the middle plate (11,4). The gates (11..12, 1) open and the room latches solved.
   The reset rune stands at (3,11), with the tree at (2,12) cleared, so no canopy covers it.
   Hints: "The gate opens while all three plates are pressed at once. You can only stand on
   one." / "Walk into a stone to push it. Stones can hold a plate down for you." / "West
   stone: west twice, north four times. East stone: east three times, north three times. Then
   stand on the middle plate."

### tw_04 Fenwater Ford (stones, twist: water)

Idea: two plates across a two-row river; you cross on the log (x22), the stones cannot.
A stone pushed into water sinks and leaves a bridge. Plate (8,2) is walled on both sides,
so only a stone pushed straight up column 8 reaches it. Stones (10,8), (6,9), (8,10).

1. From (8,11) push the south stone N four times: it sinks at (8,6).
2. From (5,9) push the west stone E twice, to (8,9).
3. From (8,10) push it N four times: over the bridge at (8,6), it sinks at (8,5).
4. From (11,8) push the east stone W twice, to (8,8).
5. From (8,9) push it N six times: over both bridges onto plate (8,2).
6. Walk across and stand on plate (16,2). 18 pushes.
   The reset rune stands at (3,11), with the tree at (2,12) cleared, so no canopy covers it.
   Hints: "Both plates are across the water. You can cross on the log; the stones cannot." /
   "A stone pushed into water sinks and leaves a bridge. A bridge carries stones as well as
   you." / "Sink two stones in column 8, below the walled plate. Push the third over them
   onto it, then stand on the other plate."

### tw_05 The Rootfire Shrine (Kindle, teach)

Idea: open the chest (Kindle), then two braziers open the east gates. The south brazier is
behind a bramble. Chest (11,4); braziers (20,4), (20,9); bramble (18,9).

1. Open the chest. `cs_relic_kindle` plays (trigger round the chest, when `relic:kindle`).
2. From (13,4) shoot E: the north brazier lights.
3. From (17,9) shoot E: the bramble at (18,9) burns.
4. Shoot E again: the south brazier lights. Gates (22,6..7) open.
   Pillars (18,8) and (18,10) put the bramble in a one-tile corridor, so no slanted shot
   slips past its corner to the brazier, and the bramble can only be burned along row 9.
   Hints: "Open the shrine chest first. What it holds changes what your shots can do." /
   "Kindled shots light braziers and burn brambles. Both braziers must burn to open the
   gate." / "Shoot the north brazier from anywhere along its row. Burn the bramble west of
   the south brazier, then shoot through the gap."

### tw_06 The Lamplit Mere (Kindle, twist: order and occlusion)

Idea: four braziers in a pond, marked 1 to 4 (pips), must be lit in order; a wrong one puts
the group out. A lit brazier still stops shots, so 3 (center-west) must be lit after 1 and
2, which it would hide. Braziers 1 (9,4), 2 (9,8), 3 (9,6), 4 (14,6). Shore brambles (5,5),
(5,8) separate the west landing from the ring path. Each brazier stands in a
pillar channel (x8 and x10, rows 3-5 and 7-9, and (9,5), (9,7)), open only along its own
line, so a slanted shot from the west gap cannot light 1 or 2 out of turn.

1. From (5,6) shoot N: the bramble (5,5) burns.
2. Walk the north shore to (9,2). Shoot S: brazier 1.
3. Round the east path to (9,11). Shoot N: brazier 2.
4. Back to (5,6). Shoot E: brazier 3.
5. From (14,11) shoot N (or from (14,2) S, or (18,6) W): brazier 4. Gates (22,6..7) open.
   Hints: "Count the pips on each brazier. A wrong one puts them all out." / "A lit brazier
   still stops your shot. Light the far ones before the near ones block the way." / "Burn a
   shore bramble to reach the ring path. Light 1 from the north shore, 2 from the south
   shore, 3 from the west gap, then 4."

### gd_02 The Skating Hall (ice, teach)

Idea: on ice you slide until a pillar or stone stops you. Plate (19,8); pillars (5,3),
(10,3), (15,4), (14,9). The walkway along row 12 enters the ice at the gaps (5,11), (21,11).

1. Walk W along the walkway to (5,12).
2. Step N: slide to (5,4) under the pillar.
3. Step E: slide to (14,4) against (15,4).
4. Step S: slide to (14,8) above (14,9).
5. Step E: slide onto the plate (19,8), which is stone floor and stops you.
   Hints: "On ice you cannot stop until something stops you. Stepping onto stone stops you
   too." / "Every slide ends against a pillar or on stone. Look for the pillar that lines you
   up with the plate." / "Enter by the gap. Slide north, east, south, then east onto the
   plate."

### gd_04 The Still Mirror (ice, twist: the stone is the stopper)

Idea: no pillar lines up with plate (12,6); a stone slid north stops at row 5 under the
pillar (3,4) and becomes the stopper. Stone (3,9).

1. Enter by the west gap and slide to (3,10), below the stone.
2. Push N: the stone slides to (3,5).
3. Walk N to (3,6), under it.
4. Step E: slide along row 6 onto the plate (12,6). The gate (12,1) opens.
   Without the stone the room is unsolvable (the solver confirms this with the stone removed).
   Hints: "No pillar lines you up with the plate. Something else will have to stop you." /
   "A pushed stone slides on ice until it hits something. Then it stops you like a pillar." /
   "Reach the stone from below and push it north. Slide north under it, then east onto the
   plate."

### gd_05 The Shrine of Windstep (Windstep, teach)

Idea: open the chest (Windstep); blinks cross up to three gap tiles to ground. Islets
(9,9) and (9,6); plate (13,6) on its own islet; east shore beyond.

1. Open the chest (4,5). `cs_relic_windstep` plays.
2. From (7,9) blink E to the islet (9,9).
3. Blink N to (9,6).
4. Blink E onto the plate (13,6): the gates (22,6..7) open.
5. Blink E to the far shore.
   Hints: "Open the shrine chest. What it holds lets your dash cross the dark." / "A Windstep
   dash crosses up to three tiles of chasm if there is ground to land on. Each islet is one
   step further." / "From the shore beside the near islet, blink east. Then blink north, then
   east to the plate, then east to the far shore."

### gd_06 The Sunken Stair (Windstep, twist: fill one pit)

Idea: the chasm (x8..11) is four tiles; Windstep crosses three. A stone pushed into a pit
falls and leaves floor. Only row 4 has ground across, at (12,4). Stone (4,9).

1. From (3,9) push E once, to (5,9).
2. From (5,10) push N five times, to (5,4).
3. From (4,4) push E three times: the stone falls into (8,4), which becomes floor.
4. Step E onto (8,4). Blink E over (9..11, 4) to (12,4).
5. Walk to the plate (17,3). The gates (17..18, 1) open.
   Way back west after solving: the stone at (14,4) on the east side can be pushed into the
   chasm to make a return bridge for anyone who comes from the north or east (section 11,
   exits after solving).
   Hints: "The chasm is four tiles wide. Windstep crosses three." / "A stone pushed into a
   pit falls and fills it. Only one row has ground to land on across the chasm." / "Push the
   stone east once, north five times, then east three times into the pit. Stand there and
   blink east."

### cf_02 The Lens Room (beams, teach)

Idea: the lamp (6,2) shines S; two mirrors turned the right way carry it round the lava to
the receptor (17,4). Mirrors (6,9) `/`, (17,9) `\`.

1. Stand by (17,9) and turn it to `/`.
2. Stand by (6,9) and turn it to `\`.
   The beam runs S, E along row 9, N up column 17 into the receptor. Gates (22,6..7) open.
   Hints: "The receptor wakes when the beam touches it. Follow the light from the lamp." /
   "Stand beside a mirror and turn it. Each mirror bends the beam a quarter turn."
   / "Turn the west mirror so the beam runs east. Turn the east mirror so it runs north into
   the receptor."

### cf_04 The Crucible Walk (beams, twist: sink a stone to reach a mirror)

Idea: the lamp (2,3) shines E into a mirror (12,3) standing in lava; it points the beam the
wrong way and you cannot reach it. A stone sunk at (12,4) makes a walkway beside it.
Receptor (12,10). Stone (8,7).

1. From (7,7) push E four times, to (12,7).
2. From (12,8) push N three times: it sinks at (12,4).
3. Stand on (12,4) and turn the mirror to `\`. The beam turns S down column 12 into the
   receptor. Gates (4..5, 1) open.
   Hints: "The mirror in the lava sends the beam the wrong way, and you cannot reach it." /
   "A stone pushed into lava sinks and leaves a walkway. Beams cross walkways too." / "Push
   the stone east four times, then north three times so it sinks below the mirror. Stand on
   it and turn the mirror."

### cf_05 The Prism Vault (Prism, teach)

Idea: open the chest (Prism); shots now turn off mirrors. Two crystal switches sit in
shafts above two fixed mirrors, (3,5) `\` and (20,5) `/`; both on opens the gates.
Lava (2,5), (4,5), (19,5), (21,5) and pillars (2,6), (4,6), (19,6), (21,6) stand beside each
mirror: without them a slanted shot could thread the mirror's corner into the shaft with no
relic at all. Shots cross lava; the hero cannot stand there.

1. Open the chest (11,5). `cs_relic_prism` plays.
2. From (17,5) shoot E: the shot turns N at (20,5) into the switch (20,1).
3. From (6,5) shoot W: it turns N at (3,5) into the switch (3,1). Gates (11..12, 1) open.
   Hints: "Open the vault chest. What it holds bends your shots." / "With the Prism, a shot
   that hits a mirror turns the way the mirror slants. Each crystal hides above a mirror." /
   "Shoot west at the west mirror from close by, and east at the east mirror. Each shot
   turns north into a crystal."

### cf_06 The Shared Lens (Prism, twist: one mirror, two jobs)

Idea: the lamp (2,7) shines E into the mirror (12,7); the crystal (16,7) in its niche
across three lava tiles, and the receptor (12,11) below, both need that mirror, turned
opposite ways. A struck crystal stays on; the beam only matters at the end. Goal: switch
and receptor. Doors (22,9..10) open on `solved`.

1. Stand at (12,8). Turn the mirror to `/`.
2. Shoot N: the shot turns E over the lava into the crystal (16,7). It stays on.
3. Turn the mirror back to `\`: the beam turns S into the receptor. Solved.
   Hints: "The receptor and the crystal both need the center mirror, and they need it turned
   opposite ways." / "A struck crystal stays lit. The beam only matters at the end." / "Turn
   the mirror to /. Shoot north at it from below so the shot turns east into the crystal.
   Turn the mirror back."
   The hero cannot stand west of the mirror ((11,7) is lava, (10,6) a pillar): a steep shot
   into its west face from (11,7) would otherwise reflect as if it came from below. The face
   rule (section 6) closes that as well; the room keeps both. The crystal sits in a pillar
   niche, so no slanted shot from the floor reaches it past the mirror.

### ho_01 The Glyph Stair (runes, twist)

Idea: a 3×3 rune grid (10..12, 4..6) walled in, entered only from (11,7). Entering a rune
flips it and its neighbors; you can only move rune to rune or back out the bottom.
All lit opens the doors (10..13, 2).
Enter, in order: (11,6), (11,5), (10,5), (10,4), (10,5), (10,6), (11,6), (12,6), (12,5),
(12,4), (12,5). That is: up, up, left, up, down, down, right, right, up, up, down.
Hints: "There is only one way onto the glyph floor, and every glyph you enter flips its
neighbors." / "You can step back out the way you came. Count how many times each glyph
will flip." / "From the foot of the stair, enter: up, up, left, up, down, down, right,
right, up, up, down."

---

## 4. Fights

Placed enemies wait until they see the hero or he comes within 8 tiles (ARCHITECTURE 4.8), so each
room's entrance has a short safe strip, and each fight has cover (trees, pillars) and
dash space (open floor of at least 3×3 by every cover piece).

| Room  | Roster                                                                              | Shape and reason                                                                                                                                                              |
| ----- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| tw_01 | thornling ×3, spitter                                                               | Teach. Open floor, trees to break the spitter's line; thornlings come in ones.                                                                                                |
| tw_03 | thornling ×3, spitter ×2, boar, wisp                                                | Test. Crossroads; trees at the center stop the boar's charge (stunned on walls). Two spitters at range push you to move; the wisp punishes standing still. Clean-room bounty. |
| tw_07 | spitter; waves: thornling ×3 / boar + spitter ×2 / elite thornling + wisp ×2 + boar | Gauntlet before the arena. Waves trigger mid-glade and lock exits; Waystone after.                                                                                            |
| gd_01 | bat ×3, frostcaster                                                                 | Teach. Bats are erratic; the frostcaster sits behind ice you slide on.                                                                                                        |
| gd_03 | shardback ×2, bat ×3, frostcaster                                                   | Test. Pillars let you get behind shardbacks (frontal armor). Clean-room bounty.                                                                                               |
| gd_07 | waves: bat ×3 / shardback ×2 + frostcaster / elite shardback + bat ×2 + frostcaster | Gauntlet, Waystone.                                                                                                                                                           |
| cf_01 | imp ×2, hound ×2                                                                    | Teach. Lava pools split the floor; hounds rush across the open middle.                                                                                                        |
| cf_03 | golem, imp ×2, hound ×2                                                             | Test. The golem holds the center; imps at range; hounds flank. Clean-room bounty.                                                                                             |
| cf_07 | waves: imp ×3 / hound ×2 + imp / golem + elite hound + imp ×2                       | Gauntlet, Waystone.                                                                                                                                                           |
| ho_02 | waves: shade ×3 / knight + shade ×2 / elite knight + knight + shade ×2              | Final gauntlet in the middle hall, between the chasm and the bramble wall.                                                                                                    |

Difficulty curve (enemies on a first pass, excluding arenas): Thornwood 4 → 7 → 11;
Glimmerdeep 4 → 6 → 10; Cinderforge 4 → 5 (with a golem) → 10; Hollow 10 (knights).
Each region's first fight is its teach room, the second a mixed test, the third a locked
gauntlet with one elite in the last wave. Ember Ring tiers are 10, 13 and 18 enemies.

Puzzle rooms hold no enemies, pots or nodes (ARCHITECTURE 4.1).

---

## 5. Arenas

All arenas: one entrance at the bottom center, sealed while the boss lives; respawn at the
approach Waystone. Each boss has its id marker only (`{ type: 'boss', kind }`); anything
the boss code needs to find (mirrors, braziers) carries an `id` or a group.

- **tw_08 The Briarmother's Thicket** (28×18). Boss (13,8), rooted. The floor2 ring
  (9..18, 5..11) marks her root reach. Four clear anchor spots at (6,4), (21,4), (6,12),
  (21,12) for `Boss.part` bramble anchors; each can be shot from two sides. Pillars (4,8),
  (23,8), (10,14), (17,14) give cover from seed volleys.
- **gd_08 The Glass Throne** (28×18). Boss (13,9). Two vertical pit lanes (x8..9 and
  x18..19, rows 4..8 and 10..13) and four side bars (3 tiles) are all blinkable, so the
  hero can get behind the shield. Row 9 and rows 2..3, 14 are solid floor all round.
  Ice pads (12..15, 5..7) and (12..15, 11..13) mark where it lays ice.
- **cf_08 The Furnace Heart** (28×18). Boss (13,8). Fixed mirrors `mirror_nw` (5,4) `\`,
  `mirror_ne` (22,4) `/`, `mirror_sw` (5,13) `/`, `mirror_se` (22,13) `\`. A Prism shot
  fired along a wall turns at a corner mirror and crosses the arena behind the boss. Lava
  corners are where phase 2's creeping lava starts.
- **ho_03 The Heart of the Hollow** (30×20). Boss (14,3); the torso fills the floor2 band
  (rows 2..4). Braziers group `V`, `timed: 20`, at (3,9), (26,9), (3,16), (26,16): the boss
  reads `group:V` for the phase 2 veil. Fixed mirrors `mirror_w` (8,13) `/` and `mirror_e`
  (21,13) `\` for phase 3. The open floor (2..27, 5..17) is where the boss breaks islands.

### 5.1 How each arena meets its boss

- tw_08: the anchors and pillars stand where the Briarmother's code looks for them.
- gd_08: the blink lanes and ice pads match the Glass Warden's moves.
- cf_08: the four overheat stations back onto mirror lanes: row 13 (fired north from
  (5,14..15) or (22,14..15) into `mirror_sw` / `mirror_se`) and columns 5 and 22 (fired east
  or west along row 13 from the corners). Every lane tile is plain floor; the lava corners
  (2..3, 2..3 and 14..15, and their mirrors on the east) touch no firing spot.
- ho_03: bar 3 turns x10..11 and x18..19, rows 5..17, into pits. The braziers (x3, x26) and
  mirrors (x8, x21) stay on the outer islands, the exit (14..15) on the middle one, and a
  2-wide pit is inside a blink (3).

### 5.2 Pace

Target: a competent player needs 2 to 4 minutes for a Warden and longer for the Colossus.
The bot times below are for perfect aim at levels 3, 6, 9 and 12 (the arrival levels of
9.4 are close to these). A player misses, moves to dodge and waits on windows the bot takes
at once, so the human estimate is about 1.8 times the bot time. A fight at human pace is
not part of the test suite. Arrival levels follow the XP curve (9.4): Briarmother L3, Glass
Warden L6 (full pass L7), Bellows King L11 on the main path (the bot fights at L9: about 2
more might points, +13% damage, and the L9 talent), Colossus L12 (full pass L14).

| Boss         | Health             | What sets its pace                                         | Bot          | Human estimate |
| ------------ | ------------------ | ---------------------------------------------------------- | ------------ | -------------- |
| Briarmother  | 1300               | closed-bud multiplier 0.15; open window `TIMES.open` 1.8 s | ~72 s        | ~2.2 min       |
| Glass Warden | 1100               | none (already in the band)                                 | 118 s        | ~3.5 min       |
| Bellows King | 1700               | `HEAT_MAX` 6 (a vent every 6 attacks); `VENT_TIME` 4.0 s   | ~93 s at L11 | ~2.8 min       |
| Colossus     | 1200 / 1400 / 1600 | none (already in the band)                                 | 167 s        | ~4.5-5 min     |

Briarmother: almost all damage lands in open windows, and the closed bud takes 0.15 of
damage, so the chip damage between windows is small. Bellows King: damage lands in vents
(a multiplier of 1.3 on the vent part; the brass takes 0.12, or 0.2 while the vent is
open). The numbers live in `src/game/bosses/briarmother/briarmother.js` (`bars`,
`MULTIPLIER.closed`, `TIMES.open`) and `bellowsking/bellowsking.js` (`bars`, `HEAT_MAX`, `VENT_TIME`).

---

## 6. Secrets and returning players

| Where                | What                                 | How                                                                                                                                                        | First visit?                 |
| -------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| tw_01 (1,12)         | moth_tw_3                            | ledge across a 2-pit gap: Windstep                                                                                                                         | no (Windstep is in region 2) |
| tw_03 (1..2, 3..4)   | moth_tw_1 + chest (30 Glim, 3 resin) | burn the bramble (4,4): Kindle                                                                                                                             | no                           |
| tw_03 E              | shortcut to tw_06                    | burn the brambles (24,7..8)                                                                                                                                | no                           |
| tw_07 (29,11)        | moth_tw_2                            | tree pocket off the south path, in view                                                                                                                    | yes                          |
| tw_07 (13..14, 1..2) | chest (40 Glim, 3 resin)             | Prism: from (5,4) shoot E over the pool (7,4) into the fixed mirror (8,4); the shot turns N up the shaft into the crystal (8,1); gate (13,3) opens         | no (Prism, region 3)         |
| hg_03                | heart + 20 Glim                      | rune puzzle                                                                                                                                                | yes                          |
| gd_01 (1,4)          | moth_gd_3                            | ledge across 3 pits: Windstep                                                                                                                              | no                           |
| gd_03 (1..2, 2)      | moth_gd_1 + heart chest              | shoot the crystal (8,2) over the pits from (8,5)                                                                                                           | yes (teaches switches)       |
| gd_03 E              | shortcut to gd_06                    | blink 3 pits; door opens once gd_06 is solved                                                                                                              | after gd_06                  |
| gd_07 (1,2)          | moth_gd_2                            | ledge across 3 pits, seen from the path                                                                                                                    | yes                          |
| cf_01 (10,3)         | moth_cf_1                            | one-tile islet in lava: blink N from (10,5)                                                                                                                | yes                          |
| cf_03 (1..2, 2)      | moth_cf_2 + heart chest              | Prism: from (13,4) shoot N over the lava tile (13,3) into the fixed mirror (13,2); the shot turns W over the lava into the crystal (8,2); gate (2,4) opens | no                           |
| cf_03 E              | shortcut to cf_06                    | door opens once cf_06 visited                                                                                                                              | after cf_06                  |
| cf_07 (1,2)          | moth_cf_3                            | burn the bramble (2,2): Kindle                                                                                                                             | yes                          |

All switch secrets (and ho_02's stair door, which works the same way) are checked by
`tools/solve.mjs --all` with `tools/lib/solver/shots.mjs`:

- **On puzzle-core**: the intended cardinal shot opens the gate with the relic and does
  nothing without it, within 7 tiles of path (MAX_PUZZLE_SHOT).
- **The game's shot**: a shot is a point that starts at the hero's center and is tested
  against tiles at the end of each sub-step (at most 0.175 tile), so it can skip a tile
  corner. At a mirror (with Prism) it snaps to the mirror's tile center and leaves in an
  exact cardinal direction, turned by the face of the mirror tile it crossed into. Only when
  one sub-step crosses two faces (a corner) does the larger part of its velocity decide; the
  model allows both whenever the tile before the mirror was crossed for less than one
  sub-step. Only the middle shard of the Stonewarden's fan acts on puzzle pieces. A crystal
  counts as hit only when a sub-step ends inside its tile (margin 0). A wall bounce flips the
  velocity and costs no range, and there is none without Prism. `shots.mjs` models exactly
  that.
- **Sealed against free aim**: no shot reaches the crystal without Prism, from
  any point (5 × 5 per tile, kept 0.3 tile from walls as the hero's body is) of any tile
  the hero can stand on (a flood from every spawn with Windstep blinks, every block,
  bramble, gate and door counted as gone except the switch's own), at any angle (64 rays
  across the crystal's cone), within 13.8 tiles (Thornbow 12 × 1.15). This side reads the
  game leniently: a blocking tile stops the shot only if the ray crosses at least 0.175
  tile of it, and any touch of the crystal's tile counts as a hit.
- **No fine angle**: from every hero position in the stand tile (a 4 × 4 grid and the
  center), at the shortest class range (Stonewarden, 8 tiles), the intended shot still
  works when the aim strays to either side of straight by at least 3.5°: gd_03 and tw_07
  ±3.75° (±10.5° from the tile center), cf_03 and ho_02 ±5.75° (±16.5°). This side reads
  the game strictly: a clean path, the first object hit, a mirror entered by the intended
  face with no corner doubt, the crystal tile entered by at least 0.175. The solver prints
  the half-width the band guarantees to each side, because the band can sit off center.
- **Secret proofs**: `tools/solve.mjs` writes `tests/solutions/secrets/<room>.json`, the
  action list from every spawn to the crystal shot (with the relic, and with all three),
  and `--check` replays them on puzzle-core with the shape hash. `tests/e2e/levels.secrets.mjs`
  replays them in the running game with real controls for all three classes; walks to the
  designed stand tile, asks the model (`aimMargin`) for the working offsets from the exact
  point the bot stopped at, and aims 0.5° inside each edge and ±3.5° (all must hit, every
  class); then, without the relic, sweeps the aim from the stand tile -40° to +40° in 5°
  steps (the crystal stays off).
- **Puzzles against free aim**: every puzzle room with a mirror, crystal, brazier or
  bramble is also searched with free-aim shots added as moves (from any standing point
  (5 × 5 per tile), every 0.5°, under the lenient reading, reflected by the game's rule),
  from the default spawn with no relic, the room's relic sets and all three. The check
  fails if free aim solves a room the grid cannot, or in fewer moves. The verdict is stored
  with the proofs (`freeAim`) and checked by `--check`. Rooms tw_05, tw_06, cf_05 and cf_06
  are laid out to close the skips it found (section 3).

**Closed corners.** A shallow shot from the floor tile beside a mirror could thread the
corner between the mirror and the pillar next to it and run down the lava strip (or up the
shaft) onto the crystal without Prism. Every 90° mirror turn has that corner, so the rooms
close the approach to it: in cf_03 (13,3) is lava and (14,3) a pillar; in ho_02 (9,4) is lava
and (10,4) a pillar; in tw_07 (7,4) and (9,4) are water and (7,5), (9,5) pillars. The stand
tiles and shots are unaffected.

Moths: 6 can be had on a first pass in order, 3 need a later relic (tw_1, tw_3, gd_3 by
backtracking, cf_2 by Prism). Tindra pays at 3, 6 and 9, so the last heart asks for a
return trip to Thornwood and the Glimmer Gate.

---

## 7. Placement tables

**Waystones** (5): hg_01 (21,13), tw_07 (25,3), gd_07 (25,3), cf_07 (24,3), ho_02 (28,5).

**NPCs** (no fixed `dialogue`; the story's talk rules choose): Maren hg_01 (17,12); Fenn hg_01
(12,13) by the board and the way to the Ring; Brannoch hg_02 (15,7) by the forge sign
(13,7, `opens: 'smith'`); Tindra hg_02 (17,15). Cutscene targets: `great_lantern` (sign at
hg_01 (18,11)), `maren`, `hollow_door` (door at hg_01 (17,1)).

**Tablets** (14): tab_tw_1 tw_01 (13,3); tab_tw_2 tw_03 (16,2); tab_tw_3 tw_05 (4,5);
tab_tw_4 tw_07 (20,2); tab_gd_1 gd_01 (20,3); tab_gd_2 gd_07 (10,6); tab_gd_3 gd_05 (2,3);
tab_gd_4 gd_06 (20,6); tab_cf_1 cf_01 (5,3); tab_cf_2 cf_03 (18,4); tab_cf_3 cf_05 (6,9);
tab_cf_4 cf_07 (6,4); tab_ho_1 ho_01 (20,6); tab_ho_2 ho_02 (2,18).

**Moths** (9): see section 6.

**Hearts** (6, the most allowed): hg_03 chest, gd_03 chest, cf_03 chest, Tindra ×3
(q_moths steps).

**Chests**: relic chests tw_05 (kindle), gd_05 (windstep), cf_05 (prism), each with a
`once` trigger round it that plays `cs_relic_<relic>` when the relic is held. Loot chests:
tw_03, tw_07, hg_03, gd_03, cf_03. No core in chests.

**Cutscene and flag triggers**: hg_01 `seen.hollow_door` (15..20, 2..4); hg_01
`cs_hollow_open` when `kindlings>=3`, once, same zone; hg_02 `seen.bramble_road`,
`seen.broken_bridge`. `cs_arrival` is played by the new-game flow, not by the room.

**Signs**: tw_01 (27,5), tw_04 (21,8), gd_01 (9,12),
gd_02 (22,12), cf_01 (3,9), hg_01/hg_02 road signs, hg_03 (20,2), ho_02 (22,19).

**Nodes** carry their kind explicitly (`resin`/`glass`/`ore`) so `node:break` bounties
match: Thornwood 7, Glimmerdeep 6, Cinderforge 8.

---

## 8. Quests, bounties, flags

`src/world/data/quests.js` follows the table in STORY 12 exactly, so the step strings
line up. Main: q_dark_lantern (10), q_root (20), q_glass (30), q_cinder (40), q_hollow (50).
Side: q_first_temper (60), q_moths (70, step rewards), q_ring (80).

| Bounty | Start         | Task          | Reward           |
| ------ | ------------- | ------------- | ---------------- |
| b_tw_1 | visited.tw_01 | 12 thornlings | 20 Glim, 3 resin |
| b_tw_2 | visited.tw_01 | 6 resin nodes | 15 Glim, 4 resin |
| b_tw_3 | visited.tw_03 | clean tw_03   | 30 Glim, 4 resin |
| b_gd_1 | visited.gd_01 | 4 shardbacks  | 30 Glim, 3 glass |
| b_gd_2 | visited.gd_01 | 6 glass nodes | 25 Glim, 4 glass |
| b_gd_3 | visited.gd_03 | clean gd_03   | 45 Glim, 5 glass |
| b_cf_1 | visited.cf_01 | 8 hounds      | 40 Glim, 3 ore   |
| b_cf_2 | visited.cf_01 | 6 ore nodes   | 35 Glim, 4 ore   |
| b_cf_3 | visited.cf_03 | clean cf_03   | 60 Glim, 5 ore   |

Thornlings on a first pass: 10 (+ respawns on re-entry), so b_tw_1 finishes on the way
back. Clean rooms are fight rooms with placed enemies only, so a failed try is retried by
leaving and coming back.

Level flags (`src/world/data/flags.js`): `seen.hollow_door`, `seen.bramble_road`,
`seen.broken_bridge`. Every other condition uses story flags or automatic flags.

---

## 9. Economy

The numbers below are the ones in `src/world/economy.js`. They were tuned from DESIGN's
defaults with a model: every placed enemy, wave enemy, pot, node and chest per region
(expected values), ×1.25 for re-entries on a normal pass, plus quests and bounties, then a
greedy shopper buying the cheapest upgrade it can afford. The 9.3 figures come from that
model.

### 9.1 Upgrade costs (same for every slot)

| To level | Glim | Materials        |
| -------- | ---- | ---------------- |
| 2        | 70   | 5 resin          |
| 3        | 140  | 4 resin, 6 glass |
| 4        | 230  | 5 glass, 7 ore   |
| 5        | 300  | 5 ore, 1 core    |

Maxing all four: 2960 Glim, 36 resin, 44 glass, 48 ore, 4 cores. A region pays far more
Glim than its upgrades cost, so the Glim cost of Lv5 is held at 300 to keep the last four
upgrades from becoming a grind, and more of the cost sits in Lv2 and Lv3.

### 9.2 Drops and XP

| Kind                     | Glim  | Material      | materialChance | materialCount | Health | XP  |
| ------------------------ | ----- | ------------- | -------------- | ------------- | ------ | --- |
| thornling                | 1–4   | resin         | 0.25           | 1             | 0.06   | 10  |
| spitter                  | 2–5   | resin         | 0.25           | 1             | 0.06   | 13  |
| boar                     | 5–9   | resin         | 0.50           | 1–2           | 0.10   | 22  |
| wisp                     | 1–3   | resin         | 0.15           | 1             | 0.08   | 11  |
| bat                      | 1–4   | glass         | 0.20           | 1             | 0.06   | 20  |
| shardback                | 7–12  | glass         | 0.50           | 1–2           | 0.10   | 44  |
| frostcaster              | 5–9   | glass         | 0.35           | 1             | 0.08   | 33  |
| imp                      | 4–8   | ore           | 0.25           | 1             | 0.06   | 80  |
| hound                    | 5–8   | ore           | 0.25           | 1             | 0.08   | 88  |
| golem                    | 12–20 | ore           | 0.70           | 1–2           | 0.15   | 190 |
| knight                   | 10–16 | ore           | 0.40           | 1–2           | 0.12   | 90  |
| shade                    | 8–12  | glass         | 0.30           | 1–2           | 0.10   | 70  |
| pot                      | 2–5   |               |                |               | 0.10   |     |
| node_resin / glass / ore |       | that material | 1              | 1–2           |        |     |

`eliteMultiplier` (XP) 2.5, `eliteDropMultiplier` 2. Bosses XP: briarmother 400, glasswarden 1150,
bellowsking 1300, colossus 0 (the XP is tuned to the pacing of 9.4). `healthMote` 20,
`deathGlimLoss` 0.10. `firstTemperBonus` 30 Glim (paid as q_first_temper's reward; see 9.6).

### 9.3 What a normal pass earns (expected, all bounties done)

| Point             | Upgrades owned | Levels (focus/mantle/greaves/lantern) | Left over                  |
| ----------------- | -------------- | ------------------------------------- | -------------------------- |
| after Thornwood   | 4              | 2/2/2/2                               | 153 Glim, 25 resin, 1 core |
| + Ring 1          | 4              |                                       |                            |
| after Glimmerdeep | 8              | 3/3/3/3                               | 97 Glim, 16 glass          |
| after Cinderforge | 11             | 4/4/4/3                               | 142 Glim, 20 ore           |
| + Ring 3          | 12             | 4/4/4/4                               | 4 cores                    |
| at the Colossus   | 13             | one Lv5                               |                            |

A player who skips bounties is about one upgrade behind per region (3/6/9), which is
DESIGN's "about 3 per region". The first Lv5 is affordable before the Colossus; the other
three take choosing, or 3 to 4 Ember Ring tier 3 wins (about 3 minutes each).

### 9.4 XP

XP to next level is `40 + 30L + 6L²`, cap 15 (cumulative: L3 200, L6 980, L9 2624,
L12 5456, L14 8164, L15 9800). Quests give no XP (ARCHITECTURE 4.4: a reward is chest loot;
`grantLoot` has no `xp`), so the levers are enemy and boss XP.

**The main path alone reaches L12 on entering the Hollow.** The main path is every room in
order, each placed and wave enemy killed once, each boss; no Ember Ring, no bounties. The
targets are L3 inside Thornwood, L6 inside Glimmerdeep, L9 inside Cinderforge and L12 at the
Hollow. Quests cannot carry XP, so the targets are met with the Wardens' XP (briarmother 400,
glasswarden 1150, bellowsking 1300) and the Cinderforge kinds (imp 80, hound 88, golem 190).

The model is `tools/lib/solver/pacing.mjs`, tested by `tests/unit/levels.economy.test.mjs`.

| Point                                            | Main path XP | Level             | Full pass XP (bounties + Ring) | Level               |
| ------------------------------------------------ | ------------ | ----------------- | ------------------------------ | ------------------- |
| tw_07 (before the Briarmother)                   | 292          | **3**             | 292                            | 3                   |
| after the Briarmother (end of Thornwood)         | 692          | 5                 | 712, + Ring 1 859              | 5                   |
| gd_07 (before the Glass Warden)                  | 1330         | **6**             | 1497                           | 7                   |
| after the Glass Warden (end of Glimmerdeep)      | 2480         | 8                 | 2647, + Ring 2 3110            | 9                   |
| cf_01                                            | 2816         | **9**             | 3446                           | 10                  |
| cf_07 (before the Bellows King)                  | 4408         | 11                | 5038                           | 11                  |
| after the Bellows King = **entering the Hollow** | 5708         | **12** (252 over) | 6426, + Ring 3 8290            | **14**              |
| ho_02, before the Colossus                       | 6603         | 12                | 9185                           | 14 (cap 15 at 9800) |

The Ring stays worth doing: +2 levels at the Hollow (L14, about 26% more XP) on top of
its Glim, materials and cores. On the full pass the hero reaches L9 at the end of
Glimmerdeep (2647 after the Glass Warden), not inside Cinderforge. That is the optional
content paying out, and the main path, which is what the targets are for, crosses every
gate in its own region. Real players re-kill some enemies and land a little higher.

### 9.5 Rewards outside the upgrade table

Quests give Glim and materials, never XP. The bounty rewards are in section 8, the Ember
Ring rewards in section 10 and the three moth rewards (a heart and Glim each: 25, 40 and 60)
in `src/world/data/quests.js`.

### 9.6 The first-temper bonus

`ECONOMY.firstTemperBonus` (30 Glim) is the same loot as the reward of `q_first_temper`. A
player is paid once, by the quest's reward: the quest system pays rewards, so the bonus
exists as a number only so that the validator and a unit test can keep the two equal.

---

## 10. The Ember Ring

Tiers unlock after each sub-boss. Rewards: tier 1 80 Glim + 5 resin; tier 2 140 Glim +
6 glass; tier 3 220 Glim + 6 ore + 1 core (core on the first win only). Replays pay the
Glim and materials again (section 12, rule 3). Positions are hg_ring tiles, all on free floor, none within
4 tiles of the entrance (13,2).

```js
  ring: { tiers: [
    { requires: 'flag:boss.briarmother.dead',              // tier 1
      reward: { glim: 80, resin: 5 },
      waves: [
        [ { kind: 'thornling', x: 6, y: 8 }, { kind: 'thornling', x: 21, y: 8 }, { kind: 'thornling', x: 13, y: 12 } ],
        [ { kind: 'spitter', x: 4, y: 5 }, { kind: 'spitter', x: 23, y: 5 }, { kind: 'boar', x: 13, y: 9 } ],
        [ { kind: 'thornling', x: 13, y: 13, elite: true }, { kind: 'wisp', x: 6, y: 12 }, { kind: 'wisp', x: 21, y: 12 }, { kind: 'boar', x: 4, y: 10 } ],
      ] },
    { requires: 'flag:boss.glasswarden.dead',              // tier 2
      reward: { glim: 140, glass: 6 },
      waves: [
        [ { kind: 'bat', x: 6, y: 6 }, { kind: 'bat', x: 21, y: 6 }, { kind: 'bat', x: 13, y: 12 }, { kind: 'shardback', x: 13, y: 9 } ],
        [ { kind: 'frostcaster', x: 4, y: 4 }, { kind: 'frostcaster', x: 23, y: 4 }, { kind: 'shardback', x: 7, y: 12 }, { kind: 'shardback', x: 20, y: 12 } ],
        [ { kind: 'shardback', x: 13, y: 10, elite: true }, { kind: 'bat', x: 5, y: 9 }, { kind: 'bat', x: 22, y: 9 }, { kind: 'frostcaster', x: 13, y: 14 }, { kind: 'boar', x: 16, y: 7 } ],
      ] },
    { requires: 'flag:boss.bellowsking.dead',              // tier 3
      reward: { glim: 220, ore: 6, core: 1 },
      waves: [
        [ { kind: 'imp', x: 5, y: 5 }, { kind: 'imp', x: 22, y: 5 }, { kind: 'hound', x: 6, y: 12 }, { kind: 'hound', x: 21, y: 12 } ],
        [ { kind: 'golem', x: 13, y: 9 }, { kind: 'imp', x: 4, y: 13 }, { kind: 'imp', x: 23, y: 13 }, { kind: 'frostcaster', x: 13, y: 14 } ],
        [ { kind: 'hound', x: 13, y: 12, elite: true }, { kind: 'hound', x: 5, y: 8 }, { kind: 'hound', x: 22, y: 8 }, { kind: 'shardback', x: 10, y: 5 }, { kind: 'shardback', x: 17, y: 5 } ],
        [ { kind: 'golem', x: 13, y: 8, elite: true }, { kind: 'imp', x: 6, y: 13 }, { kind: 'imp', x: 21, y: 13 }, { kind: 'spitter', x: 4, y: 4 }, { kind: 'spitter', x: 23, y: 4 } ],
      ] },
  ] },
```

Each tier mixes the region just finished with one kind from before, so tier 3 is the
whole game's roster in one room.

---

## 11. Checks

- `node tools/validate-rooms.mjs [--room id] [--quiet] [--report]`: the structural half of
  the ARCHITECTURE 4.1 rules. It also checks that `firstTemperBonus` equals q_first_temper's
  reward, and fails two objects in one room with the same saved key.
- `node tools/solve.mjs --all`: proves every puzzle room (14, plus the three test rooms
  `zz_kernel_court`, `zz_wo_fire` and `zz_wo_lab`) on puzzle-core and writes
  `tests/solutions/<id>.json`; about 2 minutes, most of it tw_04.
  `node tools/solve.mjs --all --check` (the gate's `rooms` stage) replays what is stored in
  a few seconds and fails a room whose file changed since its proof.
  A proof covers, for every entry spawn × {listed relics, all three} × every subset of the
  room's saved latches (doors with `latch` or a `key` lock, ARCHITECTURE 3.15):
  - solved by a best-first macro search (region of free steps, every other action), the
    answer replayed through `Puzzle.apply`;
  - the same actions still solve with every action taking 1.5× its time (rule 6);
  - no unstable state at entry or on the way (rule 5); rooms with an emitter (cf_02, cf_04,
    cf_06) are also searched exhaustively, Reset included: none found. Rooms without an
    emitter cannot loop (plates, switches, braziers and runes do not change during a
    settle), so their entry and proof states are checked;
  - in the solved state, every exit reachable from every entry spawn and from the state the
    proof leaves the room in, Reset allowed; the paths are stored and replayed;
  - quality bar: blocks ≤ 4, pushes (most any proof used) ≤ about 25, shots ≤ 7 tiles;
  - free aim: shots at any angle added as moves; fails a room they solve sooner (section 6).
- Secrets: section 6 (sealed against free aim, no fine angle, stored secret-shot proofs).
- Unit tests: `tests/unit/levels.*.test.mjs` (rooms, solver, shots, economy).
- In the running game: `tests/e2e/levels.secrets.mjs` (section 6); the world-object test
  `objects.replay.mjs` replays one stored proof per entry spawn (the one with only the
  room's own relics and no saved latches) with real controls, and `objects.triggers.mjs`
  runs the relic and Hollow scenes. The solver checks all of the proofs on puzzle-core; the
  game replays one per entrance.
- Walk check (a scratch script, not in the gate): every region room, from every entry
  spawn, with the relics it is first entered with and with all three, fresh and with its
  solved flag set. The bot walks to the reset rune (Reset puts it back at the spawn) and to
  every exit, and where its path finder cannot (ice slides, pushes) it replays the solver's
  stored exit path. Every exit and rune was reached except where the way needs a blink or a
  burn the bot does not do (hg_02's roads, the tw_03 and gd_03 east shortcuts, the east side
  of gd_05 and gd_06, and tw_06's east rune from the west landing, which has its own),
  behind an unsolved puzzle, a living boss, or ho_02's crystal stair door; the solver proves
  those with the relic. No room seals the hero in or strands them.
- Not run by the level checks: a full human-pace playthrough; boss fights at human pace.
  (TESTING, section 16, records the one play-through a person has made.)

---

## 12. Settled rules and limits

Rules the levels settled on:

1. Exits after solving: an exit is "reachable with actions", and Reset works in a solved
   room (the pieces and the entry spawn come back, the room stays solved). Proved per room
   (section 11).
2. The hero counts as a weight: a plate is active while the player or a block is on its tile (DESIGN 6.3).
3. Ring replays pay Glim and materials on every win; the tier 3 core on the first win only.
4. `firstTemperBonus` is paid once, by q_first_temper's reward; the quest system pays
   rewards only. The validator and a unit test keep the two equal (9.6).
5. `when` triggers are checked while the hero is inside the zone; the relic triggers stay.
6. Brazier order pips are drawn by the brazier object (DESIGN 6.3, `order`).
7. Free-aim and bank shots at sealed crystals are excluded by geometry (section 6), against
   the real shot code as well; the secrets and the four puzzle rooms that free aim could
   skip are laid out to close them.
8. Node kinds stay explicit (`resin`, `glass`, `ore`), so `node:break` bounties match.

How the running game reads DESIGN 6.3 for these rooms:

- `once` triggers are counted by their flag or scene; nothing else sets those flags or
  scenes, so they behave as a saved key.
- Hazards stay quiet until their first warning and hurt for 15. No region room holds a
  hazard object; lava and pits are tiles.
- Ore nodes take 3 hits (the drops are unchanged).
- Shots and the dash break pots. No puzzle room has a pot (a unit test keeps it so);
  elsewhere a pot is loot.
- Sealed exits show as stakes and a red band (seen in the arenas and the wave rooms).

Limits:

- Mirrors turn a shot by the face it entered. The solver models this, and the free-aim
  search over every puzzle room under it finds no skip and loses no proof.
- The proofs do not model Prism's wall bounce (puzzle-core has none). The free-aim check
  counts no bounce either; with Prism a bounce only adds ways for a player who already
  qualifies, and Reset is always in reach, so it cannot lock a room.
- Boss pace (5.2) is estimated; no fight at human pace was timed.
