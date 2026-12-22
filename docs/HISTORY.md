# LAMPFARER: Build history

How the contracts of `docs/ARCHITECTURE.md` came to be as they are. This file is a record, not a
reference: it was moved out of `docs/ARCHITECTURE.md` so that the architecture document describes
the code as it is now and can be read in order. Where a line here and the code differ, the code
(and `docs/ARCHITECTURE.md`) is right. Section numbers such as 3.22 mean sections of
`docs/ARCHITECTURE.md`.

The release-by-release list of changes is `CHANGELOG.md`.

The game was called Wickwarden until 2026-12-20 and was renamed Lampfarer. This history keeps the
decisions as they were made and names every identifier under its current name: the virtual modules
start with `lf:`, the debug interface is `__LF`, and the storage prefixes are `lf1.` and `lf1d.`. The
store gate that several sections below describe (the entitlement seam, `FREE_REGIONS`, the paywall screen
and `Play.paywalled`) was removed on 2026-12-20; the code and `docs/ARCHITECTURE.md` no longer have it.

## How the kernel was delivered

Built in this order, each with its tests, so every content area can start on a working base.
The section "Amendments made while the kernel was built", below, describes pieces 1, 2, 4, 5 and 6 as built.

| #   | Piece                                                                                                                              | Proves                                                                                  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1   | `package.json`, `tools/build.mjs`, template, content plugin, `check-forbidden`, `test.mjs`, `smoke.mjs`, `shot.mjs`                | An empty game builds to one HTML file with a CSP, opens on `file://`, and the gate runs |
| 2   | `core/`: const, registry, events, rng, mathx, clock, loop, errors, strings, options, platform, input, scenes, debug                | Fixed step, manual clock, virtual input, error capture                                  |
| 3   | `world/puzzle-core.js` and its unit tests (every row of the DESIGN 6.3 table)                                                      | The contract the level solver builds on. Delivered early so the solver can start        |
| 4   | `gfx/`: renderer, camera, sprites, text, particles, lights, post, telegraph, panels, tile cache; seeds of paint and palette        | Layers, scaling, shake, pooled effects                                                  |
| 5   | `world/`: tiles, room, collide, nav, object runtime; `economy.js` seed                                                             | A room loads from data and can be walked                                                |
| 6   | `game/`: state, stats, flags, quests, progress, drops, entities, combat, projectiles, pickups, ai, boss, play; `hero/hero.js` seed | Move, shoot, dash, hurt, die, respawn                                                   |
| 7   | `game/save.js` and its tests                                                                                                       | Slots, backup, export/import, hostile-file tests                                        |
| 8   | `ui/`: stack, widgets, default skin; seeds of `title`, `hud`, `dialogue`                                                           | Menus by keyboard, mouse, gamepad and from tests                                        |
| 9   | `game/dialogue.js`, `game/cutscene.js`, skip-equality test                                                                         | Story data can run                                                                      |
| 10  | `audio/`: engine, synth, sfx, music (file and fallback), ambience, voice                                                           | Sound with nothing but oscillators; music fallback                                      |
| 11  | Seeds and samples: one `zz_kernel_*` room per feature, one placeholder of each content type, the strings file `kernel.js`          | A copyable example of every `defineX`                                                   |

Seeds are plain on purpose. The owning area replaces their insides; the exported names
stay.

## Changes in v1.1

The contract changes that the security review of the design and the recovery plan led to,
and where each landed.

| #   | Change                                                                                                                                 | Where                                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1   | Debug kept out by the module graph: `lf:debug`, `*.debug.js`, metafile check, release text scan, S16                                   | 3.1, 3.23, 1.5, 5.2 (`pos.room`), 6 (step 1, smoke), 7.1  |
| 2   | What ships: `release/` and `debug/` folders, `release.sha256`, `package` stage, S14                                                    | 1.2, 6, 7.1                                               |
| 3   | The embedding step: escape checks, function replacer, ASCII only, hashes from the written file, shape checks                           | 6 (steps 1 to 3)                                          |
| 4   | The policy's limits: never list, the one `file:` exception, no navigation, `createElement` list, no style attribute, textarea fallback | 7.1                                                       |
| 5   | The checker: lexer, three scan targets, no inline exemptions, self-test, more names                                                    | 7.1                                                       |
| 6   | Migration follows the reading rules and never throws                                                                                   | 5.2                                                       |
| 7   | Supply chain: exact pin, `.npmrc`, no `serve`, `deps` stage, pin moved to 0.28.2                                                       | 6                                                         |
| 8   | Proof of no contact: offline request recorder, storage-keys check, S15                                                                 | 6 (smoke), 7.1                                            |
| 9   | Sound files: size caps, MPEG frame check, no tags, scans cover `release/`                                                              | 6 (step 5), 7.1 (S12, S13)                                |
| 10  | Entitlement checked where rooms are built; never stored                                                                                | 3.22                                                      |
| 11  | Sanitizer details: types, ids, closed flag set, `lf1.meta` schema, size test, hostile corpus                                           | 5.2                                                       |
| 12  | File rules                                                                                                                             | 3.22                                                      |
| 13  | Text: one-pass `format`, key filter for typed text, capped caches                                                                      | 3.20, 3.3, 3.7                                            |
| 14  | Storage is untrusted; debug prefix `lf1d.`                                                                                             | 3.22                                                      |
| 15  | Repeatable build; machine-path scan                                                                                                    | 6, 7.1 (S12)                                              |
| 16  | Tool safety                                                                                                                            | 6                                                         |
| 17  | Repo hygiene: `.gitignore`, `.npmrc`, made-up fixture names                                                                            | 1.3, 5.2, the files themselves                            |
| 18  | A slot saved by a newer version is locked: no fallback, no write                                                                       | 3.22, 3.19 (`slots`), 5.2 (`lf1.meta` `v`)                |
| 19  | The debug build uses its own storage keys                                                                                              | 3.22, 3.19, 6 (smoke)                                     |
| 20  | In-memory storage never counts as saved; one behavior for full or refused storage                                                      | 3.22, 3.19 (`hud`, `pause`), 3.2 (`save:fail`, `save:ok`) |
| 21  | Write path with a pre-write check, DOM-free and fault-testable (`Save.writeWith`, `Save.loadWith`)                                     | 3.22, 6 (`unit`)                                          |
| 22  | Exact behavior on a damaged slot                                                                                                       | 3.22, 3.19                                                |
| 23  | Guards on New Game, Import and Erase; `Save.recover`                                                                                   | 3.22, 3.19                                                |
| 24  | Export reminders and last-export time; `backupReminders` option                                                                        | 3.22, 3.19, 7.5                                           |
| 25  | Migrations keep the save they started from (`.pre` key); release fixtures                                                              | 3.22, 5.2                                                 |
| 26  | Save when the window is hidden or closed                                                                                               | 5.3, 3.22 (`Platform.window.onHidden`)                    |
| 27  | Export file names carry date and time                                                                                                  | 3.22 (file rules), 7.1 (S6)                               |
| 28  | A full save always fits under the size cap                                                                                             | 5.2                                                       |
| 29  | Every release kept with checksums: `npm run release`, `MANIFEST.sha256`, `BUILD.txt`, `verify-manifest.mjs`, `engines`                 | 1.2, 6                                                    |
| 30  | Restore tests in the gate                                                                                                              | 6 (`unit`, `smoke`, `e2e`)                                |
| 31  | Two more Mac questions                                                                                                                 | 10                                                        |

Where two changes met, one scheme serves both:

| Topic            | Scheme                                                                                                                                                                                                                                                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Release folder   | `release/` and `debug/` inside every output folder; the kept copies are the same shape under `releases/<BUILD>/`. `release.sha256` is in the form `shasum -c` reads (for the restore steps); byte sizes are in `BUILD.txt` beside it, because a size column would break `shasum -c` |
| Storage prefixes | `lf1.` release, `lf1d.` debug (one scheme for both needs)                                                                                                                                                                                                                           |
| Save size cap    | Stays 65,536 characters. The `flags` cap is the size of the closed set, a unit test proves the largest save fits, and `Save.write` refuses longer text. The cap moves only by a deliberate change to this document and the code together                                            |
| Export file name | Dated, built only from fixed words, the slot digit and clock digits, and checked against one pattern before use                                                                                                                                                                     |

Also in v1.1: the answers of section 10; content sets and the preflight (1.5, 6); the
`TUNING` table (3.13); kernel samples named `zz_kernel_*` (1.3).

## Amendments made while the kernel was built

Where the code differed from, or added to, sections 1 to 10 of `docs/ARCHITECTURE.md` at the time. Every item here is now written into the section it amends, and the lines name that section; this is the record of how they got there.

### Build and tools (1.5, 6)

- Three virtual modules, all resolved by `tools/content-plugin.mjs`: `lf:content` (1.5),
  `lf:debug` and `lf:kernels`. `lf:debug` exports `Debug` (`src/core/debug.js`) and
  `gameDebug` (`src/game/play.debug.js`) in the debug build and `null` for both in the
  release; `main.js` calls `Debug.install(gameDebug())`. Stream debug helpers are still
  `*.debug.js` files with `defineDebug`.
- `lf:kernels`: a fixed list, `KERNEL_FILES` in `tools/content-plugin.mjs`, in boot order:
  `src/audio/audio.js`, `src/ui/ui.js`, `src/game/dialogue.js` and `src/game/cutscene.js`.
  The generated module imports `install` from each by name, so a kernel that stops
  exporting `export function install()` fails the build instead of dropping out of the game.
  The save module is not on the list: `main.js` installs it itself (`installSave`, wired by
  `src/game/savewire.js`, below). `main.js` calls each `install()` once, before
  `Registry.lock()`. A kernel piece plugs in this way and never edits `main.js` or `play.js`.
- **The Cue seam** (`src/core/cue.js`): how spine code reaches a kernel piece that may
  not be in the build. `Cue.bind(name, fn)`, `Cue.run(name, a, b, c)`, `Cue.bound(name)`,
  and the shorthands `Cue.sfx(id, x, y)`, `Cue.toast(text, kind)`, `Cue.screen(id,
params)`. Names in use: `sfx`, `music`, `ambience`, `audio.update`, `toast`, `screen`,
  `ui.step`, `ui.draw`, `save`, `cutscene` (id, done), `dialogue.update`,
  `cutscene.update`, `save.begin`, `card` (title, subtitle, duration). An unbound name does nothing. Stream content does not use Cue: it
  imports `Sfx`, `UI` and the rest by their documented paths.
- The debug guard is written `typeof DEBUG !== 'undefined' && DEBUG`, so the same file
  runs in Node tools without the build's define.
- Content sets: a file's set is its folder's, except `zz_<short>_*` files and
  `src/story/strings/<set or short code>.js`, which belong to the set their name says
  (so `strings/kernel.js` is kernel content, in the release too). `tools/lib/content-list.mjs`
  holds the table (`setOfPath`, `TYPE_SET`).
- `--content` narrows every stage: unit and e2e files by prefix, the forbidden scan
  (files of other sets are left out and counted), and the smoke stage. In a build of some
  sets the smoke stage reports `__LF.missing` as a note and names the ids a named set
  should have defined; in a build of all content any fallback fails the stage. The
  determinism check leaves `state.frame` out (it counts real frames before the manual
  clock starts; nothing in play reads it).
- Tools added: `tools/e2e.mjs`, `tools/lib/*`, `tools/style.css`, `tools/make-silent-mp3.mjs`.
  The build writes `<out>/debug.meta.json` and `<out>/release.meta.json` (bundle contents,
  for the size report). `npm run release` builds in `out/release-<BUILD>/` and copies.
  The build replaces non-ASCII characters in kept comments.
- S4: `blob:` is refused where a URL can start (after a quote, a bracket, `=` or a
  space), so an object key named `blob` (`Paint.blob`) passes.
- Smoke stage findings in this container's Chromium: both files run offline on
  `file://` with the hash CSP; a second local page in another folder **can** read the
  first page's `localStorage` (Chromium; other browsers were not checked) (so the `lf1.` and `lf1d.` prefixes are what keeps debug
  and release apart).

### Core (3.1 to 3.4)

- Registry type names: `talk` (NPC talk), `str` (strings), `voice`, `flag`; `Registry.count(type)`,
  `Registry.types()`.
- `Options` does not store itself: the save module sets `Options.persist` (called after
  every change) and hands what it parsed to `Options.apply` (S9: only `save.js` parses
  stored text).

### Gfx kernel (3.5 to 3.9)

- `Camera.sx`, `Camera.sy` (the center with shake applied, which the renderer and
  `worldToView` use), `Camera.rot`, `Camera.reset()`.
- The scene the renderer draws: `Renderer.world({ room, items, count, dark, over, ui, debug }, alpha)`.
  `items[0..count)` are the frame's drawables (room objects, enemies, neutrals, the hero,
  projectiles, pickups); `over(ctx, alpha)` is layer 11 extras, `ui(ctx, alpha)` is layer 13.
- Particles build their sprite when first drawn, never in a step (a step touches no
  canvas, so the world runs in Node). Weather is drawn in world space.
- `Telegraph` plays its warning sound through `Cue.sfx`; `Telegraph.count`.

### World (3.11, 3.15, 3.16)

- `Room` adds: `find(id)`, `visit` (entries this session, set by Play; seeds the room's
  random numbers), `version` (goes up when solidity changes; the paths cache reads it),
  `extra` (tiles held solid for a moment), `shotResult`, `relicsChanged()`, `flagSet()`,
  `name`, `runWaves(waves, { lock, group, onDone })`, `static keyOf(roomId, spec)`.
- Blocks: the puzzle state moves at once; the kernel slides the block's view over 0.2 s,
  keeps the tile it left solid until then, and holds back the events the arrival causes
  (the `delay` on each event).
- An entry state that does not settle (`state.unstable`) is a logged error.
- **Plain views.** A room object whose type has no `defineObject` gets the kernel's plain
  view and is recorded in `__LF.missing` as `object:<type>`. Exits, waves, mirrors, the
  reset rune, key doors, chests, Waystones and signs work in a plain view, with prompts
  from `sys.prompt.*`. An enemy kind that is not registered is recorded and not spawned;
  a room where nothing could spawn counts as cleared.
- The exit rule is always the kernel's (`Objects.useExit`): a sealed room, a locked
  region and the entitlement gate cannot be skipped by an object definition.
- **Zones.** A zone object has `o.inside` (the hero is in it), set
  before `def.update` every step. `onEnter` and `onLeave` are still told once. A `trigger`
  with `when` tests its condition while `o.inside` is true.
- **Reset.** The rune, hold-R (0.8 s) and the pause menu's reset are
  offered in every puzzle room, solved or not (`Play.resetPuzzle()`).
- `src/world/economy.js` was seeded by the kernel and is the levels area's file now.

### Game (2.4, 2.5, 3.11 to 3.14, 3.18)

- `Play`: `start()` (a new or loaded game is in `Game`), `enterRoom(roomId, spawn, options)` (the one
  function that builds a room, and the entitlement gate), `gotoRoom`, `respawn`,
  `resetPuzzle`, `returnToWaystone`, `fastTravel`, `save(kind)`, `canAutosave()`,
  `quitToTitle()`, `pushMode(pushed)` / `popMode(popped)` for `dialogue`, `cutscene` and `menu`,
  `simulate()` (the world part of a step; unit tests call it with `Play.headless = true`),
  `paywalled`.
- `State`: `rev` and `touch()` (something saved changed), `active`, `blank()`,
  `install(next)`, `newGame(options)`, `room(id)`.
- `Entities.add`, `makeHero`, `update`; entity fields `group`, `asleep`, `wave`, `boss`,
  `part`, `owner`, `share`, `mult`, `onZero`, `homeX`, `homeY`, `cd`. An enemy whose
  `update` throws is logged and removed.
- `Combat.resetRoom()`; `Hero.god`, `hurt`, `fromState`, `toState`, `fire`, `shot(angle,
over)`, `dash`, `heroClass()`. A projectile fired with no `type` gets a plain default.
  `Projectiles.collect`, `count`; `Pickups.leaveRoom`, `collect`, `count`.
- `Progress.addKey`, `useKey`, `foundMoth`, `unlockCodex`.
- **Rewards.** The kernel pays quest and step rewards, boss rewards
  and Ring rewards, and nothing else: it never pays `ECONOMY.firstTemperBonus`
  (`q_first_temper` pays it once as its reward). Every Ember Ring win pays its Glim and
  materials again; a `core` in a tier's reward is paid on the first win only.
- The title scene shows the `title` screen when the UI kernel and that screen are in the
  build; otherwise a plain title starts a new game on Enter.
- `__LF.state()` adds `telegraphs`. `__LF.save` (tests): `write(kind)`, `load(slot)`
  (starts play on success), `erase(slot)`, `summaries()`, `health()`, `dirty()`, and
  `probe(slot, text)`, which stores a text as a slot's main copy, reads it the way a load
  does and clears the slot again.

### Save wiring (3.22, 5.2, 5.3; `src/game/savewire.js`)

- `save.js` imports nothing from the game layer. `installSave()` (called by `main.js`
  before the other kernels) gives it the state, the formulas and the flag set through
  `Save.configure`, calls `Save.init()`, and binds two cues: `save` (`Play.save(kind)` →
  `Save.write(Game.slot, kind)`) and `save.begin` (`State.newGame` → `Save.begin(slot)`).
- The page-hide handler is one line: if the mode under any menus is `playing`,
  `Play.canAutosave()` and `Save.dirty()`, then `Play.save('auto')`, inside `try`.
  `Platform.window.warnOnClose` is on only while a game is in play and nothing counts as
  saved: `Save.health` is not `ok`, or `Save.unsaved` (the last write was refused for any
  reason). It is set again after every save result, load, New Game and scene change.
- **The state is settled before every write.** `getState` copies the hero in
  (`Hero.toState()`), then stops the counters that play only raises at `Save.LIMITS`
  (`tally.time`, `tally.deaths`, `tally.kills`, `hubVisits`, `ring.wins`, each room's `c`
  and `n`, each quest's `n`) and holds `hero.hp` in 1..max and `hero.aether` in 0..max.
  Without this a long game would reach a value the pre-write check refuses and could never
  be saved again. With no game in play `getState` answers null and the `save` cue answers
  false.
- **Autosave points the wiring owns** (5.3): after `gear:upgrade`, after a `quest:step`
  whose step pays a reward, and after `quest:done`. One debt (`owed`) is paid at once or
  at the first `play:mode` change that allows it; `under` is the mode beneath any menus,
  kept from `play:mode`. On `boss:dead` the wiring sets `Game.pos` to the arena (5.3).
- Import asks through the UI's `confirm` screen (`sys.import.confirm`,
  `sys.import.replace`); in a build without the UI an import is refused.
- **Flags are a listed set.** `Flags.known(name)` is membership of a set built from what
  is registered: declared flags, the fixed names, `cs.*`, `talk.*`, `has.*`,
  `kindling.*`, `boss.<kind>.seen/.dead`, and for every room `visited.<id>`,
  `<id>.solved`, `<id>.cleared` and the key of each `chest`, `door`, `gate`, `emitter`,
  `bramble`, `trigger` and `waves` object. `Flags.names()` hands the same set to the save
  module. An object of another type that wants a saved flag declares it with
  `defineFlags`.
- `TUNING.resourceCap.core` is 4 and `State.newGame` takes looks in 0..7 / 0..5 / 0..7 / 0..5,
  as 5.2 says; with the old values (9, and 0..15) a legal game could not be saved.
- A respawn point must be a Waystone room or `hg_01` (5.2), so a debug or plain-title
  new game in another room keeps `Game.respawn` at `hg_01`.
- `storage-local.js`: `check()` empties the in-memory map when storage works again.
- Proved in the browser by `tests/e2e/kernel.save.mjs`: an autosave on arrival, the page
  reloaded, the slot loaded with no repairs and play resumed; then the 163 files of the
  hostile corpus through real storage and the real load path (93 load, 70 are refused,
  as recorded). Not run: export and import through the real file picker; Safari.

### Samples (11, row 11)

- `src/world/rooms/zz_kernel_court.js` (block, plate, gates, reset rune, exit) and
  `zz_kernel_hall.js` (pit, water, ice, pillar) are plain room files and pass the room
  validator. `src/world/data/zz_kernel_yard.debug.js` defines a third room with
  `defineRoom`, because it uses the sample object and enemy, which the validator does not
  know. `src/world/objects/zz_kernel_lamp.js`, `src/game/enemies/zz_kernel_dummy.js`,
  `src/game/projectiles/zz_kernel_bolt.js`, the gfx samples under `src/gfx/**/zz_kernel_*`,
  `src/story/strings/kernel.js`.

### Later additions to the kernel

No exported name or signature changed. What content areas can now call, or must know:

#### Tiles and the room (3.15)

- `room.setTile(tileX, tileY, tile) → bool`. The running game changes a tile (the Colossus
  breaks the floor, the Bellows King's lava creeps). One call keeps collision, paths
  (`room.version`), the tile cache, the tile lights and the puzzle state in step. It is never
  saved, and reset or a fresh entry puts the room's own tile back. `false`: outside the
  room, not a tile id, or no change. In puzzle-core it is
  `setTileAt(state, x, y, tile) → events`, which is not a player action, so the solver
  never sees it. Do not write `room.puzzle.tiles` or dispatch a `tile` event by hand.
- `room.act({ type: 'douse', group }) → events`. Every lit brazier of the group goes out and
  nothing else in the room moves (`{ type: 'reset' }` resets everything). A latched door
  stays open and a solved room stays solved. In puzzle-core:
  `douseGroup(state, group) → events`, not a player action either.
- The tile cache rebuilds lazily: any number of `setTile` calls in one step cost one scan
  of animated tiles and tile lights, at the next draw.

#### Effects (3.8)

- **The draw rule.** The pool still holds 3000 particles. Drawing has a budget:
  `DRAW_BUDGET` = 1000 points a frame (exported by `src/gfx/particles.js`; `Particles.load`
  is the live cost). A particle costs `1 + floor((largest diameter / 32)²)` points, 1 to 4. Over the budget each layer draws a steady share, in sixteenths, the same particles
  every frame (no flicker); every effect stays visible, thinner. Nothing is dropped
  from the simulation. All particle sprites sit on one sheet; a preset pays nothing for
  it. A preset with `spin` or a turning shape costs about twice as much to draw as one
  that does not turn: keep big, long-lived presets unturned where the eye will not miss it.
- **`also: '<preset id>'`.** One `Particles.emit` (or `Particles.burst`) spawns a second preset at
  the same place with the same `dir` and `scale`, its own count, colors and life. The
  use: a painted body (`add: false`, layer 7, under the darkness, so it dims
  away from a light) names a small additive core (`add: true`, layer 9, above the
  darkness), and the effect reads in a dark room. One level only; a missing id is
  recorded in `__LF.missing` as `fx:<id>`. It costs nothing in `Particles.draw`. Example:

  ```js
  defineFx('hit_spark', {
    count: [6, 9],
    speed: [80, 220],
    life: [0.15, 0.3],
    size: [5, 8],
    color: ['#e8a33d', '#c9702a'],
    shape: 'spark',
    also: 'hit_spark_core',
  });
  defineFx('hit_spark_core', {
    count: [2, 3],
    speed: [40, 120],
    life: [0.1, 0.2],
    size: [3, 4],
    color: '#ffe9b0',
    shape: 'mote',
    add: true,
  });
  ```

  The kernel's sample is `zz_kernel_body` / `zz_kernel_core`; `tests/e2e/kernel.gfx.mjs`
  measures it in a dark room away from any light (floor 12.6, body alone 16.7, body with
  its core 95.4, luminance 0 to 255).

- Weather has no `layer` field. No weather used it and the renderer never
  read it; weather is pool particles, drawn in layer 7 or 9 by its preset's `add`, and so
  inside the draw budget. Row 10 of the 3.6 table is not a layer of its own.

#### Light and shadow (3.6, 3.7, 3.9)

- Lava and crystal tiles give light: `TileCache.lights(view, Lights.item)` is called by
  the renderer each frame for the tiles in view. Neighboring tiles are merged into one
  light per cluster and a room has at most 28 tile lights; they are built with the room
  and after a tile change, never in a step.
- An entity's `shadow` is drawn down and to the right of its feet by `0.25 r` and
  `r / 6` (the light is at the upper left, DESIGN 9), as the baked art's shadows are.
- `stats.lightRadius` is `220 + 20·u.lantern`; the hero adds nothing to it.

#### Pickups (3.13)

- A pickup draws `Sprites.get('pickup:<kind>')` when that sprite is registered and the
  plain circle when it is not.

#### Game rules content areas rely on

- **The save cue copies the hero first.** `Cue.run('save', kind)` (the boss runner, the
  Ember Ring, any screen) runs `Hero.toState()` before `Save.write`, as `Play.save`
  always did. Without it the autosave after a boss died would be refused (the hero's health
  in `Game` would be stale and fail the save's own check). A boss needs no workaround.
- **A new or loaded game takes nothing over.** `Play.start()` drops the pickups, shots,
  enemies, particles and telegraphs of the game before.
- **Entity ids start again in every room** (the hero is 1). A room plays the same
  whichever rooms came before it. Do not keep an entity id across rooms.
- `CLASS_BASE.spread` and `stats.spread` are the whole fan (3.13).

#### Events (3.2)

- `Events.count(name)` is the number of listeners now. `Events.emitted(name)` is new:
  how often the name was emitted since the page opened. No kernel test relied on the
  other meaning of `count`.
- `ring:tier` carries `{ tier, won, reward }`; `reward` is what that win paid.
- `tablet:read` is emitted by the objects area's tablet, not by the kernel.

#### Bosses and cards (3.18, 3.21)

- A boss met again: no intro, and its name (and its title, when the `titleKey` string
  exists) on a card for 1 s over play. `Cutscene.card(title, subtitle, duration)`, or
  `Cue.run('card', ...)` from the spine; in a build without the cutscene runner the cue
  does nothing.

#### Debug API (3.23), debug build only

- `__LF.ui.activate(id, value)`, `.open(id, params)`, `.close(id)`;
  `__LF.skipCutscene()`; `__LF.dialogue.advance()`, `.choose(i)`.
  `__LF.state()` adds `ui` (`UI.snapshot()`), `dialogue` (`Dialogue.snapshot()`),
  `cutscene` (the id or null) in every scene, and in play
  `ring: { active: { tier, wave, waves } | null, wins, best }`. The UI kernel's e2e use
  these in place of `__LF.extensions.kernel_ui` where the two overlap.
- `__LF.ring.start(tier)`, `.unlocked(tier)`, `.abort()`, `.tiers()`
  (`[{ requires, reward, kinds }]`), `.paid(clear?)` (the reward of each win so far).
  `tests/e2e/kernel.ring.mjs` wins tiers 1 and 3 twice each and checks the reward rule;
  it needs a build with the levels and gameplay sets, and says so in any other.
- `__LF.fx.emit(id, x, y, options)`, `.count()`, `.clear()`; `__LF.dark(k)` holds the
  room's darkness at `k` until the room is left (`null` gives it back to the room).
- `__LF.events.count(name)`, `.emitted(name)`.
- **The bot's blink obeys the dash cooldown.** `bot.blink` waits up to 240 steps for a
  dash charge and answers `false` if none comes. A replay cannot do what a player
  cannot; the objects replay passes without the waits it had added.

#### A cutscene target that is not there (3.21, 6)

- **The rule.** When a cutscene points at `obj:<id>` and the room has no such object, the
  hero is used and the fallback is recorded once in `__LF.missing` as
  `target:<cutscene id>:obj:<id>`. It is not an error: the object's room or content set may
  simply not be in the build (`cs_arrival` points at the Great Lantern, which a
  `kernel,story,ui` build does not have). `boss` with no boss and `actor:<id>` with no
  such actor are the script's own fault in any build and stay errors.
- **A build of all content still fails loudly**, three ways: the story validator checks
  every `obj:` target against the room that plays the cutscene, from the files; the smoke
  stage fails on any entry in `__LF.missing`; and `tools/e2e.mjs` fails a scenario that
  left a `target:` entry (it looks after every `evaluate()` call, so a page reload does not hide
  one). The e2e runner reads the build's `BUILD.txt` to know whether the build holds every
  set; `--partial` says so by hand, and the gate passes it for a partial `--content`.

#### Audio (3.10)

- `makeAmbiencePlayer(audioCtx, out, { offline: true })` for an offline render: nothing is
  disconnected while events are still being scheduled. Live play does not pass it.

#### Tools (6)

- `tools/shot.mjs` no longer fails on the console lines of missing music files.
- `tools/validate-story.mjs`: a `defineStrings` table may hold any `{word}` token (the
  caller of `translate(key, values)` fills it); inline story text keeps `{name}` and `{class}`
  only. `cs_arrival` (the new-game flow, in `START_ROOM`) and `cs_credits` (the runner,
  after `cs_ending`) are known to be played by code. Pans are checked by the runner's
  rule, a center between `0.4/zoom` and `1 - 0.4/zoom` (`panMargin`), as a warning,
  because the runner clamps and the game is safe either way.

#### UI kernel (3.19, 3.10)

- **Toasts and modal screens.** News that is up when a modal screen opens
  waits: it is not drawn, its clock stands still, and it comes back with its full time
  when no modal screen is open. A toast raised while a modal screen is open shows at once:
  the game stands still under every modal screen, so it is that screen's own answer to
  the player (an export, an erase, a save). `UI.toast(text, { hold: true })` makes such a
  toast wait like news. A warning (`kind: 'warn'`, the "saving did not work" line) or
  `{ now: true }` always shows at once. At most four that show and four that wait.
  News still waiting when the game is left (`room:leave` with `to: ''`: quit to the
  title, or another save loaded) is dropped.
- **No toast over a title.** `Widgets.title` notes where it drew (`Widgets.titleTop`, reset by every
  `UI.draw`). While a modal screen is open the toasts go above the highest title when
  they all fit there, else to the bottom of the view, over the key line. A screen that
  paints a title without `Widgets.title` lowers `Widgets.titleTop` itself in its `draw`. The banner
  keeps its place (the top 28 px).
- `UI.snapshot()`: `toasts` lists the toasts that show, `toastY` the top of each as last
  drawn (34 px high, -1 before a draw), `held` the ones that wait.
- **`ui.focus(id)`.** A widget that is declared now takes the focus at once.
  An id that is not declared yet (asked in `enter()`, or for a widget the next layout
  adds) is kept until the end of the next layout pass, which applies it or drops it.
  `ui.edit(id)` follows the same rule. Asked inside `layout`, the pass is the one running.
- **Title music.** The `audio.update` cue asks for the `title` track when the
  scene is `title`, no track is current, sound is unlocked and the build has the title
  score. So the first key or click starts it, no file is asked for before that, and a
  build without the score stays silent. `Play.quitToTitle` still asks for it itself.

### Integration

Rules settled where two content areas met. Each names its test.

- **A mirror turns a shot by the face it entered.** A hero shot
  that reaches a mirror's tile enters it from the face of the tile it crossed in that
  sub-step, the way a wall bounce picks its normal: crossing the west face it enters
  moving east, whatever its angle. Only across a corner (both tile coordinates change in
  one sub-step) does the larger part of its velocity decide. The shot still snaps to the
  tile center and leaves in an exact cardinal direction. The solver's model
  (`tools/lib/solver/shots.mjs`) follows the same rule. Test: "a steep shot into the side
  of a mirror turns by the face it entered" (`tests/unit/gameplay.hero.test.mjs`).
- **`spec.puzzle`.** `Projectiles.fire({ puzzle: false })`
  makes a hero shot that stops at a puzzle object without acting on it (no `room.act`).
  The default is true. Only the middle shard of the Stonewarden's fan acts on puzzle
  objects, so one fan flips a toggle crystal once. Test: "one Stonewarden fan flips a
  toggle crystal once" (same file).
- **Entry grace.** So that a player who walks in is never hit before they can act, for the first second after the hero enters a
  room, by any way in (a door, a warp, a load, a respawn), nothing damages the hero and
  nothing knocks the hero back: `Combat.damage` answers 0 and `Combat.knockback` does
  nothing while `Time.elapsed <= TUNING.entryGrace` (1 s, 60 steps; `Time.elapsed` is the room's own
  clock, set to 0 by `Play.enterRoom`). Burn is held off too. Enemies are not slowed and
  their attacks are not delayed: a blow that lands on step 61 counts. `Combat.grace` is
  true while it holds. Test: "entry grace: for the first 60 steps in a room, and after a
  respawn, nothing damages the hero or knocks the hero back"
  (`tests/unit/kernel.game.test.mjs`). A test that hits the hero must first step past it.
- **A knockback never carries the hero out of a room.**
  Only the hero's own walking or dash takes the hero through a door. In `Hero.update` a
  knockback step that would put the hero into an exit zone (`room.inExit(x, y)`, any exit,
  open or not) is stopped at the door line and the push ends there; the hero's own movement in
  the same step is not touched, so walking into the door works as before, also while a
  push is on. Nothing else carries the hero: there are no wind or push tiles (the ten
  tiles of 3.15 are void, wall, floor, floor2, pit, water, lava, ice, bridge, pillar), an
  ice slide starts from the hero's own step, and bosses push only through `Combat.knockback`.
  Tests: "a knockback aimed at an exit stops at the door line; the hero's own walking
  still goes through" (`tests/unit/kernel.game.test.mjs`) and `tests/e2e/kernel.door.mjs`
  (the south door of tw_03: the wisp's hit at step 84 leaves the hero in the room).
- **A hit on a boss plays `boss_hit`.** `Combat.damage` picks the hit sound:
  `hit_crit` for a crit, else `boss_hit` when the target is a boss or a boss part, else
  `hit_hard` from `TUNING.hardHit` up, else `hit_soft`. Test: `tests/unit/kernel.boss.test.mjs`.
- **One voice for one piece of news.** When a kernel event already has a
  listener that tells the player (the HUD's line for `codex:unlock`), the object that
  caused it stays quiet. A tablet read for the first time shows the HUD's "Written in the
  journal" line only; read again, or in a build where nothing listens for the unlock, it
  shows its own "Tablet: ..." line. Test: `tests/e2e/kernel.tablet.mjs`.
- **The banner gives way to a modal title.** The banner is 28 px high. While a
  modal screen has drawn a title that starts above 28 (the journal at 16, the create
  screen at 18), the strip ends 4 px under the title's top and is never thinner than 20,
  so it does not reach the letters. `UI.snapshot().bannerH` is its height as last drawn.
  Test: "the banner never reaches the letters of a modal screen's title"
  (`tests/unit/kernel.ui-toasts.test.mjs`).
- **The story checker's sounds are the 3.10 table.** `tools/validate-story.mjs`
  takes its sound ids from the table of 3.10 (`documentSfxIds()`) on top of its hand list, so
  a sound added to the table can be called from a scene at once. Test: "a scene may call
  any sound of the 3.10 table, and no other" (`tests/unit/story.validate.test.mjs`).
- **Placed in sight.** Nothing is placed where the hero
  has no clear line to it. `Pathfinding.randomFloor` has no line check; code that places a thing
  the player must find uses `Pathfinding.seenFloor(rng, hero.x, hero.y, minDistance, maxDistance, out, tries = 8)`:
  free floor with a clear shot line from the near point (no solid tile, no closed
  barrier), false if no pick fits. `Boss.motes` uses it, and a mote that finds no such
  floor lands on the hero's own tile. The bosses' unused `floorNear` was removed. Test:
  "boss: health motes land in sight of the hero, never beyond a wall or a closed barrier"
  (`tests/unit/kernel.boss.test.mjs`).
- **Debug only.** `bot.act` waits up to 120 steps for `Hero.fireWait` before a shot, the
  way the blink waits for the dash (without it a slow weapon loses the second of
  two shots). A debug switch, `__LF.extensions.gate`, shut and opened the entitlement seam for the
  gate's browser scenario. The store gate, the switch and the scenario were removed on 2026-12-20 (see the
  note at the top).
- **A test hero with a talent waiting.** The HUD offers the talent pick as soon as a room
  is calm, which pauses play. A test hero gets there quickly: `__LF.grant({ level })`, or
  the experience `__LF.killAll()` pays. The debug bot (`bot.walkTo`, `bot.act`, so
  `bot.solve` too) puts the pick off with its "Later" button before it moves; the HUD
  offers it once per room. A scenario that drives the hero with raw input does the same
  itself (`LF.ui.activate("later")`: `kernel.ring.mjs`, `audio.sfx-play.mjs`).

### Narration wiring

- The 42 narration ids and the `voice` on each narrated line are in (`src/story/voice.js`,
  `src/story/cutscenes/`). The 42 recordings are pinned by `assets/voice/MANIFEST.sha256` and
  ship with the release (6); a missing recording is silent.
- The request recorder accepts a missing `voice/<id>.mp3` for a registered id only
  (`openPage(..., { allowMissingVoice })`, fed by `voiceIds()` in `tools/lib/browser.mjs`,
  from `tools/e2e.mjs` and `tools/smoke.mjs`). `tests/e2e/kernel.play.mjs` proves both
  sides: an unlisted name (`zz_kernel_nothing`) is still a problem, a listed one is not.
- The cutscene runner stops the voice on a skip and when a cutscene is dropped (a load, a
  quit to the title), pauses and resumes it with the pause menu, and holds narrated
  captions and painting lines for their voice (4.3). `Voice.pause`, `Voice.resume`,
  `Voice.busy` are new in 3.10, as are the narrator's ducks of the music, the ambience and
  the effects (`VOICE`, 3.10) and `Voice.play`'s `last`, which the runner sets from
  `spokenLater` (4.3). `__LF.cutscene()` returns the runner's snapshot (3.23).
