# LAMPFARER: Architecture

The code contracts of Lampfarer. This document says how the game is built: the modules,
their interfaces, the data formats, the save format, the build and the rules the code is
held to. Every section describes the code as it is now. How it got there (the kernel's
delivery order, the v1.1 contract changes and the amendments made while it was built) is in
`docs/HISTORY.md`.

Read `docs/DESIGN.md` first. This document turns it into code contracts. Every content
area builds against what is written here. Exported names and signatures in this document
do not change without a documented change to this document and to the code together. If
you need something that is not here, do not invent a second way: add it here first.

Contents: 0 Conventions. 1 Module map and ownership. 2 The frame. 3 Interfaces.
4 Data formats. 5 Game state and persistence. 6 Build, test and tools. 7 Rules.
8 How to add. 9 Design clarifications. 10 Questions and answers.

What to read. Everyone reads sections 0, 1, 2, 3.1 to 3.4, 6, 7, 8 and 9. Then:

| Reader          | Also read                                           |
| --------------- | --------------------------------------------------- |
| story           | 3.14 (flags and conditions), 3.20, 3.21, 4.2 to 4.6 |
| levels          | 3.14, 3.15, 4.1, 4.4, 4.7, 4.8, 5.3                 |
| gfx             | 3.5 to 3.9, 3.19 (skin), 7.4                        |
| audio           | 3.10                                                |
| gameplay        | 3.5, 3.8, 3.9, 3.11 to 3.14, 3.17                   |
| world-objects   | 3.6, 3.8, 3.15, 3.16, 4.1, 5.3                      |
| ui              | 3.3, 3.19, 3.20, 3.22, 5.1, 7.5                     |
| bosses          | 3.8, 3.9, 3.11, 3.13, 3.17, 3.18                    |
| security review | 7.1, 7.2, 5.2, 3.22, 3.23, 3.10 (file paths), 6     |
| recovery review | 3.22, 5, 9 (items 4 to 8), 10                       |

---

## 0. Conventions

| Topic              | Rule                                                                                                                                                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Language           | Plain JavaScript, ES modules, ES2020 syntax. Named exports. No classes are required; plain objects and functions are preferred.                                                                                                                              |
| Units              | World positions in logical pixels, `TILE = 40`. Time in seconds. Angles in radians, 0 = east, clockwise (canvas convention). y grows downward.                                                                                                               |
| Tile coords        | `tx, ty` integers, 0-based, x right, y down. Tile center in px: `(tx + 0.5) * TILE`.                                                                                                                                                                         |
| Directions         | `'n' 'e' 's' 'w'`. `DIRS = { n:[0,-1], e:[1,0], s:[0,1], w:[-1,0] }`.                                                                                                                                                                                        |
| Ids                | Lowercase `[a-z0-9_]+`. Room ids start with a region code (`hg_ tw_ gd_ cf_ ho_`). Test rooms start with `zz_` and are left out of the release build.                                                                                                        |
| Region             | Region id is the full word: `hearthglade thornwood glimmerdeep cinderforge hollow`. Region code is the two letters: `hg tw gd cf ho`. Room data and save data use the id. Room id prefixes use the code. `REGIONS[id].code`, `regionOfRoom(roomId)` convert. |
| Namespaces         | Each kernel module exports one object named in capitals-first style (`Events`, `Camera`, `Sfx`). Import it by relative path.                                                                                                                                 |
| Import-time purity | A content module may only call `defineX(...)` and declare constants at top level. It must not touch `window`, `document`, a canvas, audio or `Game` at import time. This lets Node tools import any content module.                                          |
| Registration       | Content registers itself with `defineX`. Order of registration never matters. A duplicate id throws at boot.                                                                                                                                                 |
| Missing content    | A lookup of an unknown id never throws in play. It uses a plain fallback and records the id in the debug list `__LF.missing`. The QA gate requires that list to be empty.                                                                                    |
| Randomness         | `Math.random` is banned. Use `Rng.game` for anything that affects play, `Rng.fx` for cosmetics, `Rng.generator(key)` for art generation.                                                                                                                     |
| Time               | `setTimeout`, `setInterval`, `Date.now`, `performance.now` are banned outside `src/core/platform/`. Use `Clock` and the `dt` you are given.                                                                                                                  |
| Text               | Every player-facing string goes through `translate(key)`. See 3.20.                                                                                                                                                                                          |
| Errors             | Use `Log.warn` and `Log.error`. `console.*` is banned outside `src/core/errors.js` and `src/core/debug.js`. The release build prints nothing.                                                                                                                |

Constants (`src/core/const.js`):

```js
VIEW_WIDTH = 960;
VIEW_HEIGHT = 540;
TILE = 40;
FIXED_STEP = 1 / 60;
MAX_STEPS_PER_FRAME = 5;
MAX_ROOM_WIDTH = 44;
MAX_ROOM_HEIGHT = 30;
REGIONS = {
  hearthglade: { code: 'hg' },
  thornwood: { code: 'tw' },
  glimmerdeep: { code: 'gd' },
  cinderforge: { code: 'cf' },
  hollow: { code: 'ho' },
};
CLASS_IDS = ['emberwright', 'gladewatch', 'stonewarden']; // short: ew, gw, sw
ATTRIBUTE_IDS = ['might', 'vigor', 'swift', 'focus', 'luck'];
BOON_IDS = ['kindled_heart', 'fleetfoot', 'deadeye', 'scavenger', 'aether_touched', 'second_wind'];
RELIC_IDS = ['kindle', 'windstep', 'prism'];
KINDLING_IDS = ['root', 'glass', 'cinder'];
RESOURCE_IDS = ['glim', 'resin', 'glass', 'ore', 'core'];
GEAR_SLOTS = ['focus', 'mantle', 'greaves', 'lantern'];
DIFFICULTIES = ['story', 'adventure', 'heroic'];
ENEMY_KINDS = [
  'thornling',
  'spitter',
  'boar',
  'wisp',
  'bat',
  'shardback',
  'frostcaster',
  'imp',
  'hound',
  'golem',
  'knight',
  'shade',
];
BOSS_KINDS = ['briarmother', 'glasswarden', 'bellowsking', 'colossus'];
NPC_IDS = ['maren', 'brannoch', 'tindra', 'fenn'];
TRACK_IDS = [
  'title',
  'hearthglade',
  'thornwood',
  'glimmerdeep',
  'cinderforge',
  'hollow',
  'subboss',
  'colossus',
  'ending',
];
AMBIENCE_IDS = ['none', 'village', 'forest', 'cave', 'forge', 'hollow'];
WEATHER_IDS = ['none', 'motes', 'leaves', 'snow', 'embers', 'gloam'];
PANEL_IDS = [
  'everwick_dawn',
  'lampwrights',
  'gloam_rising',
  'oathstone_hollowed',
  'flame_swallowed',
  'three_wardens',
  'dark_lantern',
  'kindling_root',
  'kindling_glass',
  'kindling_cinder',
  'hollow_gate',
  'everwick_freed',
  'hearthmere_dawn',
  'credits_bg',
];
CUTSCENE_IDS = [
  'cs_intro',
  'cs_arrival',
  'cs_relic_kindle',
  'cs_relic_windstep',
  'cs_relic_prism',
  'cs_briarmother_intro',
  'cs_briarmother_defeat',
  'cs_glasswarden_intro',
  'cs_glasswarden_defeat',
  'cs_bellowsking_intro',
  'cs_bellowsking_defeat',
  'cs_hollow_open',
  'cs_colossus_intro',
  'cs_colossus_phase2',
  'cs_colossus_phase3',
  'cs_ending',
  'cs_credits',
];
QUEST_IDS = ['q_dark_lantern', 'q_root', 'q_glass', 'q_cinder', 'q_hollow', 'q_first_temper', 'q_moths', 'q_ring'];
BOUNTY_IDS = ['b_tw_1', 'b_tw_2', 'b_tw_3', 'b_gd_1', 'b_gd_2', 'b_gd_3', 'b_cf_1', 'b_cf_2', 'b_cf_3'];
TABLET_IDS = [
  'tab_tw_1',
  'tab_tw_2',
  'tab_tw_3',
  'tab_tw_4',
  'tab_gd_1',
  'tab_gd_2',
  'tab_gd_3',
  'tab_gd_4',
  'tab_cf_1',
  'tab_cf_2',
  'tab_cf_3',
  'tab_cf_4',
  'tab_ho_1',
  'tab_ho_2',
];
MOTH_IDS = [
  'moth_tw_1',
  'moth_tw_2',
  'moth_tw_3',
  'moth_gd_1',
  'moth_gd_2',
  'moth_gd_3',
  'moth_cf_1',
  'moth_cf_2',
  'moth_cf_3',
];
TALENT_IDS = [/* 24 ids: <ew|gw|sw>_<3|6|9|12><a|b>, for example 'ew_3a', 'sw_12b' */];
START_ROOM = 'hg_01';
RING_ROOM = 'hg_ring';
DEBUG; // boolean, replaced by the build. true only in the debug build. Use it only as
// `if (DEBUG) { ... }` around cheap asserts. Node tools and tests define it first, from
// `tools/lib/test-globals.mjs`. Never copy it into a variable (3.23)
BUILD; // string from package.json `version` only, e.g. '1.0.0'. The debug build adds '-debug'
```

These lists are the whitelist for save validation and for audio file paths. Adding an id
to one of them is a kernel edit; ask. `WEATHER_IDS`, `PANEL_IDS` and `TABLET_IDS` are typed
as constant tuples, so a reader gets each id as a literal; the other lists stay string lists.
To look a value of any type up in a list, use `indexIn(list, value)` (the list's `indexOf`) or
`isOneOf(list, value)` (true when the list holds it; the type of `value` narrows to the
list's ids), both exported by `src/core/const.js`.

---

## 1. Module map and ownership

### 1.1 Content areas

The code is split into content areas. The names are the content sets of the build (1.5).

| Content area | Builds                                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| kernel       | Engine, contracts, tools, seeds. Everything in this document marked kernel.                                   |
| story        | Strings, dialogue, NPC talk rules, cutscene scripts, codex, voice id list.                                    |
| levels       | Rooms, economy, quest logic, bounties, Ember Ring waves, solver, validator, `docs/LEVELS.md`.                 |
| gfx          | Tilesets, hero and NPC art, pickup and UI skin art, effect presets, weather, panel paintings, palette values. |
| audio        | Sound effects, instruments, fallback music tracks, ambience beds.                                             |
| gameplay     | Hero controller, classes, skills, talents, the 12 enemies, projectile kinds.                                  |
| objects      | Runtime of every object type in DESIGN 6.3.                                                                   |
| ui           | Every screen: title, creation, HUD, journal, smith, options, dialogue box, and so on.                         |
| bosses       | The four bosses.                                                                                              |

### 1.2 Directory layout

```text
package.json  package-lock.json  .gitignore
assets/music/<trackId>.mp3        optional, copied to <out>/music/ by the build
assets/voice/<voiceId>.mp3        the narration takes (not kept in git), copied to <out>/voice/
docs/   DESIGN.md  ARCHITECTURE.md  STORY.md  LEVELS.md
assets/music/MANIFEST.sha256      optional, SHA-256 of the chosen take of each track
assets/voice/MANIFEST.sha256      SHA-256 of each narration take (42 lines); the release ships exactly this set
dist/   release/  lampfarer.html  music/  voice/        the only folder that is ever shipped
        debug/    lampfarer-debug.html  music/  voice/
        release.sha256                                    one line per file under release/
        BUILD.txt                                         version, tool versions, track ids, sizes
out/    <area>/...              same shape as dist/. Per-build output, not committed
releases/<BUILD>/...              same shape, release only, plus MANIFEST.sha256. Never overwritten (6)
src/
  main.js                       boot: platform, canvas, registry lock, first scene
  core/
    const.js  registry.js  events.js  clock.js  loop.js  rng.js  mathx.js
    input.js  scenes.js  errors.js  strings.js  options.js  debug.js  cue.js
    platform/  platform.js  storage-local.js  input-web.js  files-web.js  window-web.js
  gfx/
    renderer.js  camera.js  sprites.js  particles.js  lights.js  post.js  text.js
    telegraph.js  panels.js  tilecache.js
    paint.js  palette.js        seeded by the kernel, then owned by gfx
    art/  fx/  weather/  panels/        gfx content
  audio/
    audio.js  engine.js  synth.js  sfx.js  music.js  ambience.js  voice.js
    sfx/  instruments/  tracks/  ambience/      audio content
  world/
    puzzle-core.js  tiles.js  room.js  collide.js  nav.js  objects.js
    economy.js                  seeded with DESIGN defaults, then owned by levels
    objects/                    objects content, one file per object type
    rooms/                      levels content, one file per room
    data/                       levels content: quests.js, flags.js
  game/
    state.js  entities.js  combat.js  projectiles.js  pickups.js  stats.js  progress.js
    drops.js  flags.js  quests.js  save.js  savewire.js  dialogue.js  cutscene.js  ai.js  boss.js  ring.js
    play.js  play.debug.js
    hero/                       gameplay content (hero.js seeded by the kernel)
    enemies/                    gameplay content, one file per enemy
    projectiles/                gameplay content
    bosses/                     bosses content, one directory per boss
  ui/
    ui.js  widgets.js
    screens/                    ui content, one file per screen (hud.js, dialogue.js, title.js seeded by the kernel)
  story/
    strings/<owner>.js          one strings file per content area (see 3.20)
    dialogue/  cutscenes/  codex.js  voice.js  flags.js      story content
tools/
  build.mjs  release.mjs  template.html  content-plugin.mjs  test.mjs  check-forbidden.mjs
  check-deps.mjs  check-members.mjs  check-package.mjs  smoke.mjs  shot.mjs  size-report.mjs
  make-silent-mp3.mjs  verify-manifest.mjs  lint.mjs  e2e.mjs  trace.mjs  sweep.mjs  play.mjs
  frametime.mjs  build-guide.mjs  style.css  tsconfig.json  eslint-warnings.json
  check-name.mjs  lib/                                                   kernel
  s13-words.txt, name-skip.txt (each optional, never ships)
  solve.mjs  validate-rooms.mjs  lib/solver/                             levels
  validate-story.mjs                                                     story
tests/
  unit/<area>.<topic>.test.mjs        each content area adds its own files
  e2e/<area>.<topic>.mjs              optional Playwright scenarios on the debug API
  e2e/lib/scenario.mjs                the shared checks and the typed page reads of the scenarios
  golden/                             the golden traces (6)
  tsconfig.json                       the third type-check program (6)
  solutions/<roomId>.json             levels: machine-found solutions (action lists)
```

A file whose name starts with `_` (for example `src/game/bosses/colossus/_art.js`) is a
private helper. The content index does not import it. Its siblings do.

### 1.3 Ownership table

Rule: a change stays inside the content area its files belong to. Kernel files accept
**small additive edits** from other areas only when there is no other way (a new constant
id, a new event name), and each such edit is reviewed as a change to the kernel.

| Path                                                                                                         | Area                      | Notes                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------ | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main.js`, `src/core/**`                                                                                 | kernel                    |                                                                                                                                                |
| `src/gfx/*.js` except the two below                                                                          | kernel                    |                                                                                                                                                |
| `src/gfx/paint.js`, `src/gfx/palette.js`                                                                     | kernel seeds, gfx owns    | Function signatures and palette key names are fixed here. gfx may change bodies and color values.                                              |
| `src/gfx/art/**`, `src/gfx/fx/**`, `src/gfx/weather/**`, `src/gfx/panels/**`                                 | gfx                       |                                                                                                                                                |
| `src/audio/*.js`                                                                                             | kernel                    |                                                                                                                                                |
| `src/audio/sfx/**`, `src/audio/instruments/**`, `src/audio/tracks/**`, `src/audio/ambience/**`               | audio                     |                                                                                                                                                |
| `src/world/*.js` except economy                                                                              | kernel                    | `puzzle-core.js` is also read by the level solver, so a change to it needs the solver's proofs re-run.                                         |
| `src/world/economy.js`                                                                                       | kernel seeds, levels owns | Shape fixed in 4.7.                                                                                                                            |
| `src/world/objects/**`                                                                                       | objects                   |                                                                                                                                                |
| `src/world/rooms/**`, `src/world/data/**`                                                                    | levels                    | Other areas may add `zz_<area>_*.js` test rooms.                                                                                               |
| `src/game/*.js`                                                                                              | kernel                    |                                                                                                                                                |
| `src/game/hero/**`, `src/game/enemies/**`, `src/game/projectiles/**`                                         | gameplay                  | `hero/hero.js` is seeded by the kernel. Its exported `Hero` contract (3.12) is fixed.                                                          |
| `src/game/bosses/**`                                                                                         | bosses                    |                                                                                                                                                |
| `src/ui/ui.js`, `src/ui/widgets.js`                                                                          | kernel                    |                                                                                                                                                |
| `src/ui/screens/**`                                                                                          | ui                        | `hud.js`, `dialogue.js`, `title.js` began as plain placeholders from the kernel.                                                               |
| `src/story/strings/<owner>.js`                                                                               | the named area            | One file each: `kernel.js`, `story.js`, `levels.js`, `gameplay.js`, `objects.js`, `ui.js`, `bosses.js`. The story area may reword any of them. |
| `src/story/**` (everything else)                                                                             | story                     |                                                                                                                                                |
| `tools/**` except the three below                                                                            | kernel                    |                                                                                                                                                |
| `tools/solve.mjs`, `tools/validate-rooms.mjs`, `tools/lib/solver/**`, `tests/solutions/**`, `docs/LEVELS.md` | levels                    |                                                                                                                                                |
| `tools/validate-story.mjs`, `docs/STORY.md`                                                                  | story                     |                                                                                                                                                |
| `tests/unit/<area>.*`, `tests/e2e/<area>.*`                                                                  | the named area            |                                                                                                                                                |
| `package.json`, `package-lock.json`, `.gitignore`, `.npmrc`                                                  | kernel                    |                                                                                                                                                |
| `docs/ARCHITECTURE.md`                                                                                       | kernel                    |                                                                                                                                                |
| `docs/DESIGN.md`                                                                                             | design                    |                                                                                                                                                |

Two areas may touch others' content, for one consistent result: story may reword any
string, and gfx may repaint any enemy or boss draw function. Neither changes behavior,
ids or signatures.

Files named `zz_kernel_*` anywhere under `src/` are kernel samples. They belong to the
kernel, are in the debug build only, and are the copyable example of each content type, except
`src/story/strings/kernel.js`, which is real kernel text and ships. The samples are:
two plain room files that pass the room validator (`src/world/rooms/zz_kernel_court.js`: block,
plate, gates, reset rune, exit; `zz_kernel_hall.js`: pit, water, ice, pillar); a third room made
with `defineRoom` in `src/world/data/zz_kernel_yard.debug.js`, because it uses the sample object and
enemy, which the validator does not know; `src/world/objects/zz_kernel_lamp.js`,
`src/game/enemies/zz_kernel_dummy.js`, `src/game/projectiles/zz_kernel_bolt.js`; and the gfx samples
`src/gfx/**/zz_kernel_*`. Their seeds are plain on purpose: the owning area replaces their
insides and keeps the exported names.

### 1.4 Dependency rules

- `src/world/puzzle-core.js` imports nothing. `src/game/stats.js` imports only
  `src/world/economy.js` and `src/core/const.js`. Both are pure and DOM-free.
- `src/core/registry.js`, `const.js`, `rng.js`, `mathx.js`, `events.js`, `strings.js`,
  `src/game/flags.js` (the `Condition` parser) and `src/game/save.js` (validation part) are
  DOM-free and can be imported from Node.
- Content modules import kernel modules. Kernel modules never import content modules by
  path, except these fixed-path files: `src/world/economy.js`, `src/game/hero/hero.js`,
  `src/gfx/palette.js`, `src/gfx/paint.js`.
- Content areas do not import each other's files. They meet through the registry, the
  events bus and the kernel interfaces. One exception: any area may import
  `src/gfx/paint.js` and `src/gfx/palette.js`.

### 1.5 The content index

There is no hand-written list of content. `tools/content-plugin.mjs` is an esbuild plugin
that resolves the import `lf:content` (used once, in `src/main.js`) to a module generated
in memory from the directory listing. Nothing is written to disk, so parallel builds
cannot collide.

It imports, sorted by path, every `*.js` file (not starting with `_`) under:
`src/story/`, `src/world/objects/`, `src/world/data/`, `src/world/rooms/`, `src/gfx/art/`,
`src/gfx/fx/`, `src/gfx/weather/`, `src/gfx/panels/`, `src/audio/sfx/`,
`src/audio/instruments/`, `src/audio/tracks/`, `src/audio/ambience/`, `src/game/hero/`,
`src/game/enemies/`, `src/game/projectiles/`, `src/game/bosses/`, `src/ui/screens/`.

A content file's path goes into the generated import line as it is, so it may hold only
letters, digits, `_`, `.`, `-` and `/` (`CONTENT_PATH_OK` in `tools/lib/content-list.mjs`).
A chosen file with any other path is left out of the list and reported, and the build
stops with `CONTENT ERROR` naming it.

Room files are data only (`export default {...}`); the generated module calls
`defineRoom(mod.default)` for each. In the release build, room files named `zz_*` are
skipped. Node tools get the same listing from `tools/lib/content-list.mjs`.

The plugin resolves three virtual modules, all built in memory by `tools/content-plugin.mjs`:

- `lf:content`, the generated import list above.
- `lf:debug`, which exports `Debug` (`src/core/debug.js`) and `gameDebug`
  (`src/game/play.debug.js`) in the debug build and `null` for both in the release build;
  `main.js` calls `Debug.install(gameDebug())` when `Debug` is not null (3.23). In the
  release build the plugin also skips every `zz_*` file (rooms and samples alike) and every
  `*.debug.js` file. Stream debug helpers are `*.debug.js` files that call `defineDebug`.
- `lf:kernels`, a fixed list: `KERNEL_FILES` in `tools/content-plugin.mjs`, in boot order:
  `src/audio/audio.js`, `src/ui/ui.js`, `src/game/dialogue.js` and `src/game/cutscene.js`. The
  generated module imports `install` from each by name, so a kernel that stops exporting
  `install` fails the build instead of dropping out of the game. The save module is not on the
  list: `main.js` installs it itself first (`installSave`, `src/game/savewire.js`, 3.22),
  because the title screen reads the slots. `main.js` then calls each `install()` once, each in
  its own `try`, before `Registry.lock()`. A kernel piece plugs in this way and never edits
  `main.js` or `play.js`. Spine code reaches such a piece through the Cue seam (3.4).

It does not follow symbolic links.

**Content sets.** Content areas are built independently, so a half-written file in one
must not stop another. The build and the gate take `--content <set>[,<set>...]` and
import only the named sets. The default is `all`.

| Set        | Files                                                                        |
| ---------- | ---------------------------------------------------------------------------- |
| `kernel`   | Every `zz_kernel_*` file. Always included, whatever else is named            |
| `story`    | `src/story/**`                                                               |
| `levels`   | `src/world/rooms/**` (except other areas' `zz_*`), `src/world/data/**`       |
| `gfx`      | `src/gfx/art/**`, `src/gfx/fx/**`, `src/gfx/weather/**`, `src/gfx/panels/**` |
| `audio`    | `src/audio/sfx/**`, `instruments/**`, `tracks/**`, `ambience/**`             |
| `gameplay` | `src/game/hero/**`, `src/game/enemies/**`, `src/game/projectiles/**`         |
| `objects`  | `src/world/objects/**`                                                       |
| `ui`       | `src/ui/screens/**`                                                          |
| `bosses`   | `src/game/bosses/**`                                                         |
| `all`      | Everything above                                                             |

An area's own `zz_<short>_*` test files (short names: `st lv gx au gp wo ui bo`) belong
to that area's set. So do `src/story/strings/<set or short code>.js` files: `strings/kernel.js`
is kernel content, in the release too. The fixed-path files of 1.4 are always in the bundle.
`tools/lib/content-list.mjs` holds the table (`setOfPath`, `TYPE_SET`).

`--content` narrows every stage of the gate (6): unit and e2e files by prefix, the forbidden
scan (files of other sets are left out and counted), and the smoke stage. In a build of some
sets the smoke stage reports `__LF.missing` as a note and names the ids a named set should
have defined; in a build of all content any fallback fails the stage.

**Preflight.** Before bundling, the build imports each chosen content file on its own in
Node (`tools/lib/preflight.mjs`). A file that fails to parse, imports a name that does
not exist, throws at import time or registers a duplicate id stops the build with one
line that names the file: `CONTENT ERROR src/story/<file>.js: <message>`. This works because
content modules are pure at import time (section 0).

---

## 2. The frame

### 2.1 Loop (`src/core/loop.js`)

Fixed 60 Hz update with an accumulator. Rendering runs once per display frame and
interpolates.

```text
frame(now):
  acc += min(now - last, 0.25)
  steps = 0
  while acc >= FIXED_STEP and steps < MAX_STEPS_PER_FRAME:
      Scenes.step()            // one fixed step, see 2.4
      acc -= FIXED_STEP; steps++
  if acc >= FIXED_STEP: acc %= FIXED_STEP       // drop the whole steps past the limit, never spiral; keep the part-step
  Scenes.render(acc / FIXED_STEP)   // alpha in [0,1) for interpolation
  Renderer.frameTime(ms, dt)   // the frame's own steps and render, in ms, and the time since the last frame
```

- `Loop.start()`, `Loop.stepManual(count, render)` (below) and the smoothed `Loop.timings`
  (`stepMs`, `renderMs`, `fps`). There is no stop: real mode is driven by `requestAnimationFrame`
  and runs while the page is open.
- `Renderer.frameTime` is fed once per drawn frame, in real mode only (the manual clock never
  calls it). It is what the Automatic detail setting reads (3.6).
- **Manual clock**: `Clock.setManual(true)` stops the loop from advancing the simulation.
  `Loop.stepManual(count, render)` then runs exactly `count` fixed steps synchronously and renders
  once if `render` is true. The result of `n` steps depends only on the seed, the save and
  the input fed in. It does not depend on wall time or machine load.
- **A step or a render that throws is caught, and logged once per run.** The loop catches what a step or a
  render throws, so one failure does not stop the page. A failure that repeats on every frame would log 60
  lines a second and fill the debug log's 500 entries in about eight seconds, so each kind (step, render)
  has a `RepeatLog`: the first failure of a run of the same failure is logged with its error, the repeats are
  only counted, and when the run ends (the call succeeds, or fails another way) one line tells how many more
  times it failed (`step failed: ... (59 more time(s) in a row)`). Test: "a step or render that throws
  on every frame is logged once, then the length of the run when it ends" (`tests/unit/kernel.loop.test.mjs`).
- Every moving thing keeps its previous position (`px, py`). The kernel copies `x,y` to
  `px,py` at the start of each step and sets `rx, ry` (render position) before drawing.
  Draw hooks use `rx, ry`. This keeps motion smooth on 120 Hz displays.
- The game pauses when the window loses focus (`blur`) or the page is hidden, but only in
  free play: when the play scene is in the `playing` mode, the pause screen opens as the
  pause key opens it (`pauseOnLeave` in `src/main.js`, wired to `Platform.window.onBlur`
  and `onHidden`). The title, a menu, a dialogue, a cutscene, a room change and the death
  screen are left as they are, and each goes on as before once the page is back. The pause
  screen stays open until the player resumes. Audio is suspended while hidden.

### 2.2 Time (`src/core/clock.js`)

```js
Clock.now(); // seconds. Real: from Platform. Manual: step count * FIXED_STEP
Clock.setManual(on);
Clock.frame; // integer count of fixed steps since boot

Time.scale; // read. 1 = normal. Set with Time.setScale
Time.setScale(scale, (duration = 0)); // ease the world time scale to scale over duration seconds (unscaled)
Time.hitStop(seconds, (force = false)); // freeze the world for seconds. Takes max(remaining, seconds), cap 0.25 unless force
Time.stopped; // true while hit-stop is running
Time.dt; // world dt this step = FIXED_STEP * scale, or 0 during hit-stop
Time.unscaledDt; // FIXED_STEP, always. For UI, camera, post effects
Time.elapsed; // world seconds since the room was entered (scaled)

// There is no timer API. Content times its work with the `dt` it is given.
```

During hit-stop the world is not updated at all. The camera (and its shake), particles
marked `unscaled`, post effects, UI and audio continue. Hit-stop is what makes a hit feel
heavy; call it through `Combat.damage` (automatic, 3.13) or directly for set pieces.

### 2.3 Scenes (`src/core/scenes.js`)

```js
Scenes.define(id, scene); // kernel only. scene = { enter(params), exit(), step(), render(alpha) }
Scenes.go(id, params); // replace the current scene (fade handled by the caller)
Scenes.current; // id
```

| Scene   | What it is                                                                 |
| ------- | -------------------------------------------------------------------------- |
| `title` | Title art and the screens `title`, `slots`, `options`, `create`. No world. |
| `play`  | The game. Holds the room, the hero, and the play mode stack below.         |

There is no `boot` scene. `boot()` in `src/main.js` does the start-up before the first scene opens: it starts the renderer and the platform seams, tells the input seam which keys the game reads (`Platform.input.setKeyUsed(Input.uses)`, 3.3), installs the save module, whose `Save.init` runs the storage check (3.22), and the other kernels, locks the registry, defines the two scenes, goes to `title` and starts the loop.

There is no separate cutscene scene. Panel cutscenes (`cs_intro`, `cs_ending`,
`cs_credits`) run inside `play` as a full-screen overlay.

New game: `title` → `create` screen → `startNewGame(options)` (`src/ui/screens/_lib.js`) →
`State.newGame(options)` → `Play.start()`, which builds the first room and, when the scene is
not yet `play`, calls `Scenes.go('play')` with no parameters → `cs_intro` plays over black →
first room fades in → `cs_arrival`.

### 2.4 Play modes (`src/game/play.js`)

`Play.mode` is the top of a small stack. Content areas do not set it directly. They call the
high-level functions in the right column.

| Mode         | Entered by                               | World sim                                 | Hero input | Cosmetic time (particles, weather, idle anims) | Who reads input |
| ------------ | ---------------------------------------- | ----------------------------------------- | ---------- | ---------------------------------------------- | --------------- |
| `playing`    | default                                  | runs                                      | yes        | runs                                           | hero            |
| `dialogue`   | `Dialogue.start`, `Dialogue.talk`        | frozen                                    | no         | runs                                           | dialogue        |
| `cutscene`   | `Cutscene.play`                          | frozen, except actors the cutscene drives | no         | runs                                           | cutscene (skip) |
| `menu`       | `UI.open` of a screen with `pause: true` | frozen                                    | no         | frozen                                         | the screen      |
| `transition` | `Play.gotoRoom`, respawn                 | frozen                                    | no         | runs                                           | nobody          |
| `death`      | hero health reaches 0                    | slow motion 0.3×, then frozen             | no         | runs                                           | nobody          |

`menu` may sit on top of any other mode (pause during a cutscene is allowed).

```js
Play.room; // the live Room (3.15), or null
Play.mode; // one of the six strings
Play.start(); // a new or loaded game is in `Game`: drop what the game before left, build the room `Game.pos` names, go to the play scene
Play.enterRoom(roomId, spawn, opts); // the one function that builds a room. A room change or a respawn calls it through `enterRoomOrRespawn` (below)
Play.gotoRoom(roomId, (spawn = 'default'), opts); // fade out 0.25 s, build room, autosave, fade in. opts: { instant, noSave }
Play.respawn(); // after death: reload at the entry (an arena whose boss stands, `bossAlive(room)`, the same test as a load's place: at G.respawn)
Play.resetPuzzle(); // same as the reset rune (section 9, item 6)
Play.returnToWaystone(); // pause-menu escape hatch: go to G.respawn, no cost
Play.fastTravel(roomId); // only to a room in G.waystones
Play.save(kind); // 'auto' | 'manual' | 'waystone' → bool
Play.canAutosave(); // a game is in play, in a room, in the playing mode, with no overlay but a menu (the page-hide save asks)
Play.quitToTitle();
Play.pushMode(pushed); // and Play.popMode(popped): for `dialogue`, `cutscene` and `menu`
Play.simulate(); // the world part of one step; unit tests call it with `Play.headless = true`
```

`Play.start()` takes nothing over from the game before: it drops the pickups, shots, enemies,
particles and telegraphs, tears down the old room, and clears the per-room visit counts. A room
plays the same whichever rooms came before it, and entity ids start again in every room (the hero
is 1), so never keep an entity id across rooms.

### 2.5 Order inside one play step

```text
 1  Input.poll()
 2  UI.step()                         top screen: layout, navigation, callbacks
 3  if mode is 'playing' (or 'death' slow motion) and not Time.stopped:
      a  Hero.update(dt)              input → move → push check → ice → shoot, dash, skill
      b  Room.update(dt)              puzzle-core tick, objects, zones, waves
      c  enemies, then bosses         def.update(e, room, dt)
      d  Projectiles.update(dt)
      e  contact damage, statuses, enemy separation
      f  Pickups.update(dt)
      g  Entities.flush()             removals happen only here
      h  Quests.update()
      i  Progress.unlockStoryCodex(false)   the codex entries whose unlock now holds (4.5)
    else (a hit-stop holds the world still):
      j  Hero.bufferInput()           mode 'playing' only: dash and skill presses go into their buffers
      k  Boss.update(0)               a boss that is active, with no time passing
 3m if mode is 'playing' (frozen or not):
      kernelInput(room)               interact, hint, the held reset, pause and journal, read on every step
 3d if mode is 'playing' and the hero is dead: a room change begun in this step is called off
    (`transition` is dropped and the fade undone), and the mode becomes 'death'
 4  Dialogue.update(unscaledDt), Cutscene.update(unscaledDt)
 5  Camera.update(unscaledDt), Fx.update(), Lights.update(unscaledDt), Post.update(unscaledDt), Telegraph.update(dt)
 6  Music.update(), Ambience.update()
 7  Input.endStep()
```

Never remove an entity or object from a list while it is being iterated. Mark it
(`entity.dead = true`, `Entities.remove(entity)`) and let step `g` do it.

A hit-stop freezes the world, not the player. `Input.pressed` is true for the step of the press only and `Input.endStep()`
clears it every step, so a press made on a frozen step would be lost if nothing read it. Play reads it there: `Hero.bufferInput()`
(3.12) puts a dash or skill press into its buffer, so it fires on the first step after the freeze, and `kernelInput` answers the
keys play owns. Movement, shooting, buffer countdowns and damage stay frozen. Tests: "a dash pressed inside the freeze after a hit
fires when the freeze ends; nothing moves before", "the keys play answers are read on a frozen step" (`tests/unit/kernel.game.test.mjs`)
and "pause opens during a boss's death freeze" (`tests/unit/kernel.boss.test.mjs`).

A death outranks an exit. `Combat.damage` has no play-mode check, so a blow can land in the same step that the hero stepped into an
exit, after `Objects.useExit` began the room change. The check at 3d sees the dead hero, calls the change off and starts the death,
so the respawn and the loss of Glim run in the room the hero fell in, and `Hero.init` no longer brings a hero with no health back to
life (only `Play.respawn`, which fills the health first, does). Test: "a lethal blow in the step the hero takes an exit calls the room
change off; the death runs in full" (`tests/unit/kernel.game.test.mjs`).

**A room that fails to build.** `enterRoomOrRespawn(roomId, spawn, options)` (`src/game/play.js`) builds the room a room change or a
respawn goes to. When the build throws, the failure is logged once and the hero goes to the respawn point (`Game.respawn`), or to
`START_ROOM` when that room is the one that failed or fails too, with the toast `sys.exit.locked` ("The way is shut."). When no room
can be built, play goes to the title. A failed room is tried once in a change, never again on the next step. Test: "a room that
throws while it is built: logged once, and the hero is brought to the respawn point" (`tests/unit/kernel.game.test.mjs`).

Step `i` runs after the quests so that an entry comes when play goes on after the dialogue line or
cutscene that set its flag. The same check runs on entering a room, after `Quests.update()` and
before the autosave, so an entry the arrival earned is in that save. `Play.start` runs it once more,
quietly, before the first room (3.14, 4.5). A boss's `done` runs it too, before the autosave it makes, so the save written at
the defeat holds the entry the defeat earned (4.5).

---

## 3. Interfaces

Signatures are exact. A one-line comment is the contract. `ctx` is always a
`CanvasRenderingContext2D` that the kernel has already transformed for you.

### 3.1 Registry (`src/core/registry.js`)

```js
// Code content
defineObject(type, definition)          // world object type, 3.16
defineEnemy(kind, definition)           // 3.17
defineBoss(kind, definition)            // 3.18
defineProjectile(id, definition)        // 3.13
defineClass(id, definition)             // hero class behavior, 3.12
defineTalent(id, definition)            // 3.14
defineScreen(id, definition)            // 3.19
defineSkin(definition)                  // UI skin painters, 3.19 (one only)
defineSprite(key, definition)           // 3.7
defineTileset(regionId, definition)     // 3.7
defineFx(id, spec)               // particle preset, 3.8
defineWeather(id, definition)           // 3.8
definePanel(id, definition)             // cutscene painting, 3.7
defineSfx(id, definition)               // 3.10
defineInstrument(id, fn)         // 3.10
defineTrack(id, definition)             // fallback score, 3.10
defineAmbience(id, definition)          // 3.10
// Data content
defineRoom(definition)                  // called by the content index for each room file
defineCutscene(definition)              // 4.3
defineDialogue(map)              // { id: {speaker, lines} }, merges, 4.2
defineNpcTalk(map)               // { npcId: [ {when, say} ] }, 4.2
defineQuests(map)                // 4.4
defineCodex(map)                 // 4.5
defineStrings(lang, map)         // 4.6
defineFlags(names)               // declares story flags so typos are caught, 3.14
defineVoiceIds(ids)              // narration file ids, 3.10. Each [a-z0-9_]{1,40}
// defineDebug(name, extension) is NOT here. It is exported by src/core/debug.js only (3.23)

Registry.get(type, id) → definition | undefined   // type is the lowercase noun: 'enemy', 'object', 'room', 'fx', ...
Registry.has(type, id) → bool
Registry.ids(type) → string[]            // sorted
Registry.count(type) → n                 // how many definitions the type has
Registry.types() → string[]              // the 26 type nouns
Registry.lock()                          // kernel calls after boot. Later defineX calls throw
```

Each `defineX` takes the definition type its kind registers, and `Registry.get` hands back that
type for the type noun it is asked for (`RegistryDefinitions` in `src/core/registry.js`, one entry
for each of the 26 type nouns). A kind whose definitions keep data of their own is generic over
that data: `defineObject`, `defineEnemy`, `defineBoss` and `defineScreen` take
`ObjectDefinition<data, record>`, `EntityDefinition<data>`, `BossDefinition<data>` and
`ScreenDefinition<data, params>`. A content file checks its definition against that type where it
writes it, as `/** @satisfies {EntityDefinition<ThornlingData>} */ ({ ... })`, which keeps the data
shape the file declares and still fails the type check on a wrong or missing member.

### 3.2 Events (`src/core/events.js`)

```js
Events.on(name, fn) → off()      // fn(payload). Called synchronously in registration order
Events.once(name, fn) → off()
Events.emit(name, payload)       // payload is a plain object. Listeners must not keep it or change it
Events.count(name) → n           // listeners the name has now
Events.emitted(name) → n         // times it has been emitted since the page opened, heard or not (tests)
```

A listener that throws is caught and logged; the others still run. Use events to react
to things you do not own (quests count kills, audio ducks under dialogue). Do not use
events to call into a module you could call directly.

Full list. Only these names may be emitted. Adding one is a small additive kernel edit in
`events.js` (the `EVENT_NAMES` list) and must be reported.

| Event             | Payload                                                             | Emitted by                                                             |
| ----------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `boot:ready`      | `{}`                                                                | kernel                                                                 |
| `scene:change`    | `{from, to}`                                                        | kernel                                                                 |
| `play:mode`       | `{mode, previous}`                                                  | kernel                                                                 |
| `room:enter`      | `{roomId, from, spawn, first}`                                      | kernel, after the room is built, before fade-in                        |
| `room:leave`      | `{roomId, to}`                                                      | kernel                                                                 |
| `room:cleared`    | `{roomId}`                                                          | kernel, when the last enemy of the room dies                           |
| `room:solved`     | `{roomId}`                                                          | kernel                                                                 |
| `room:reset`      | `{roomId}`                                                          | kernel                                                                 |
| `pz:<type>`       | the puzzle-core event (3.15)                                        | kernel, re-emitted from puzzle-core                                    |
| `hero:hurt`       | `{amount, kind, src, hp}`                                           | kernel (`Combat`)                                                      |
| `hero:heal`       | `{amount, hp}`                                                      | kernel                                                                 |
| `hero:dead`       | `{roomId, src}`                                                     | kernel                                                                 |
| `hero:respawn`    | `{roomId}`                                                          | kernel                                                                 |
| `hero:shoot`      | `{x, y, angle, heroClass, blaze}`                                   | gameplay                                                               |
| `hero:skill`      | `{id}`                                                              | gameplay                                                               |
| `hero:dash`       | `{x, y, dx, dy, blink}`                                             | gameplay                                                               |
| `hero:secondwind` | `{}`                                                                | kernel                                                                 |
| `hero:xp`         | `{amount, total}`                                                   | kernel (`Progress`)                                                    |
| `hero:levelup`    | `{level}`                                                           | kernel                                                                 |
| `hero:attr`       | `{attribute, value}`                                                | kernel                                                                 |
| `hero:talent`     | `{id}`                                                              | kernel                                                                 |
| `enemy:spawn`     | `{entity}`                                                          | kernel                                                                 |
| `enemy:hurt`      | `{entity, amount, critical, kind}`                                  | kernel                                                                 |
| `enemy:dead`      | `{entity, kind, elite, x, y, roomId, by}`                           | kernel                                                                 |
| `proj:hit`        | `{projectile, target, x, y}`                                        | kernel                                                                 |
| `proj:wall`       | `{projectile, x, y, normalX, normalY}`                              | kernel                                                                 |
| `boss:intro`      | `{kind}`                                                            | kernel (`Boss`)                                                        |
| `boss:phase`      | `{kind, phase}`                                                     | kernel                                                                 |
| `boss:stagger`    | `{kind, duration}`                                                  | bosses                                                                 |
| `boss:dead`       | `{kind}`                                                            | kernel                                                                 |
| `res:gain`        | `{id, amount, total, src}`                                          | kernel                                                                 |
| `res:spend`       | `{id, amount, total}`                                               | kernel                                                                 |
| `item:relic`      | `{id}`                                                              | kernel                                                                 |
| `item:kindling`   | `{id}`                                                              | kernel                                                                 |
| `item:heart`      | `{hearts}`                                                          | kernel                                                                 |
| `gear:upgrade`    | `{slot, level}`                                                     | kernel                                                                 |
| `chest:open`      | `{roomId, key, loot}`                                               | objects                                                                |
| `pot:break`       | `{roomId, x, y}`                                                    | objects                                                                |
| `node:break`      | `{roomId, kind, x, y}`                                              | objects                                                                |
| `moth:found`      | `{id, count}`                                                       | kernel                                                                 |
| `tablet:read`     | `{id}`                                                              | objects (`src/world/objects/tablet.js`)                                |
| `waystone:use`    | `{roomId}`                                                          | objects                                                                |
| `waves:start`     | `{roomId, total}`                                                   | kernel (`room.runWaves`)                                               |
| `waves:wave`      | `{roomId, wave, total}`                                             | kernel                                                                 |
| `waves:clear`     | `{roomId}`                                                          | kernel                                                                 |
| `ring:tier`       | `{tier, won, reward}` (`reward`: what this win paid, on a win only) | kernel (`Ring`)                                                        |
| `flag:set`        | `{name}`                                                            | kernel                                                                 |
| `quest:start`     | `{id}`                                                              | kernel                                                                 |
| `quest:step`      | `{id, step}`                                                        | kernel                                                                 |
| `quest:done`      | `{id}`                                                              | kernel                                                                 |
| `codex:unlock`    | `{id}`                                                              | kernel                                                                 |
| `dialogue:start`  | `{id, npc}`                                                         | kernel                                                                 |
| `dialogue:line`   | `{id, index, speaker}`                                              | kernel                                                                 |
| `dialogue:end`    | `{id}`                                                              | kernel                                                                 |
| `cutscene:start`  | `{id}`                                                              | kernel                                                                 |
| `cutscene:end`    | `{id, skipped}`                                                     | kernel                                                                 |
| `ui:open`         | `{id}`                                                              | kernel                                                                 |
| `ui:close`        | `{id}`                                                              | kernel                                                                 |
| `options:change`  | `{key, value}`                                                      | kernel                                                                 |
| `save:done`       | `{slot, kind}`                                                      | kernel                                                                 |
| `save:fail`       | `{slot, reason}`                                                    | kernel. With reason `storage`: once per session, not on every autosave |
| `save:ok`         | `{slot}`                                                            | kernel, when saving works again after a failure                        |

### 3.3 Input (`src/core/input.js`)

Game code reads **actions**, never keys. The device layer is `Platform.input` (3.22).

| Action               | Keyboard / mouse                                 | Gamepad (standard mapping)                        | Context                                                             |
| -------------------- | ------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------- |
| move (axis)          | W A S D, arrows                                  | left stick, dead zone 0.2                         | game                                                                |
| aim                  | mouse position                                   | right stick, dead zone 0.25, keeps last direction | game                                                                |
| `shoot`              | left mouse                                       | RT                                                | game                                                                |
| `skill`              | right mouse, Q                                   | LT, RB                                            | game                                                                |
| `dash`               | Space, Shift                                     | A, LB                                             | game                                                                |
| `interact`           | E                                                | X                                                 | game                                                                |
| `hint`               | H                                                | Y                                                 | game                                                                |
| `reset`              | R (held 0.8 s)                                   | none (pause menu)                                 | game                                                                |
| `journal`            | Tab, I                                           | Back/View                                         | game, menu                                                          |
| `pause`              | Esc, P                                           | Start                                             | game, cutscene                                                      |
| `fullscreen`         | F                                                | none                                              | any, handled inside the raw key event                               |
| `mute`               | M                                                | none                                              | any                                                                 |
| `up down left right` | arrows, W A S D                                  | d-pad, left stick                                 | menu                                                                |
| `confirm`            | Enter, Space, left mouse (E as well in dialogue) | A                                                 | menu, dialogue                                                      |
| `cancel`             | Esc, Backspace                                   | B                                                 | menu, dialogue                                                      |
| `tabPrev`, `tabNext` | Q, E                                             | LB, RB                                            | menu                                                                |
| `skip`               | Enter or Space held 0.8 s                        | A held 0.8 s                                      | cutscene (a ring fills while held; the pause menu also offers Skip) |

```js
Input.setContext(context)          // 'game' | 'menu' | 'dialogue' | 'cutscene' | 'text'. Kernel sets it from the mode
Input.down(action) → bool        // held now
Input.pressed(action) → bool     // went down this step. A tap between two steps is never lost: it is reported on the next step, and play reads its presses on every step, a frozen one too (2.5)
Input.released(action) → bool
Input.consume(action)            // nobody else sees this press in this step
Input.held(action) → seconds     // how long it has been down
Input.move                       // {x, y}, length <= 1. Read only
Input.aim                        // {mode:'mouse'|'stick', viewX, viewY, dx, dy}. viewX,viewY = pointer in view px (0..960, 0..540). dx,dy = unit stick direction
Input.pointer                    // {x, y, down, pressed, released, wheel} in view px
Input.device                     // 'kbm' | 'pad', whichever was used last
Input.text                       // in 'text' context: array of typed characters this step, plus 'Backspace'
Input.hint(action) → {kind:'key'|'mouse'|'pad', label}    // for key-hint drawing, follows Options.keyHints
Input.uses(code) → bool          // whether the binding context in force reads this key or button code: one of its own bindings, or one of those every context has
```

In the `text` context letter keys do not fire actions. The page calls `preventDefault`
on Space, the arrows and Backspace, and on the context menu on the canvas. It calls it on Tab
only while `Input.uses('Tab')` says yes: `main.js` hands `Input.uses` to the input seam through
`Platform.input.setKeyUsed` (3.22), and Tab is bound in the `game` and `menu` contexts (the
journal). In a dialogue, a cutscene and a text field nothing reads it, so Tab keeps its browser
action and moves the focus off the page (WCAG 2.1, 2.1.2 No Keyboard Trap). Until the game has set
the function, Tab is stopped as before. Tests: "input: Input.uses says which contexts read a key"
(`tests/unit/kernel.core.test.mjs`) and "Tab is stopped only while the game reads it"
(`tests/unit/kernel.input-web.test.mjs`).

`Input.text` takes a key event as a character only when `event.key` is one character,
the event is not composing, and neither Ctrl nor Cmd is held. Backspace is the one other
key it passes. There is no paste.

### 3.4 Small core modules

```js
// src/core/rng.js
makeRng(seed) → rng              // rng.next() [0,1), rng.integer(count) 0..count-1, rng.range(min,max), rng.pick(items),
                                 // rng.chance(probability), rng.sign(), rng.angle(), rng.state (get/set uint32)
Rng.game                         // play-affecting. Reseeded on every room entry from (G.rngSeed, roomId, visit count)
Rng.fx                           // cosmetic only. Play code must never read it
Rng.generator(key) → rng         // deterministic from the string key. For generating art
hashText(text) → uint32          // FNV-1a

// src/core/mathx.js   (pure functions, no allocation)
clamp(value,min,max)  clampedNumber(value,fallback,min,max)  lerp(from,to,fraction)  approach(value,target,maxDelta)  angleDifference(from,to)
normalize(x,y,out) → len         // out = {x,y}, scaled to length 1
ease.inOut(fraction)  ease.out(fraction)  ease.in(fraction)  ease.outBack(fraction)  ease.outElastic(fraction)
tileOf(position) → int           // Math.floor(position / TILE)
tileCenter(tile) → px

// src/core/errors.js
Log.warn(msg, data?)  Log.error(msg, data?)
messageOf(error) → string        // the text of a thrown value for a log line: an Error's message, else the value as a string. Never throws
// Debug build: recorded in __LF.errors and printed. Release build: counted, never printed.

// src/core/options.js
Options.get(key) → value         // typed by key (the `OptionValues` typedef). Keys and ranges in 7.5
Options.set(key, value)          // clamps, persists, emits options:change
// Options does not store itself: the save module sets Options.persist (called after every change) and hands
// what it parsed from storage to Options.apply (S9: only save.js parses stored text)

// src/core/cue.js    the seam between the core and the kernel pieces that may not be in the build
Cue.bind(name, fn)  Cue.run(name, a, b, c)  Cue.bound(name) → bool
Cue.sfx(id, x, y)   Cue.toast(text, kind)   Cue.screen(id, params)     // shorthands for the three most used names
```

The Cue seam is how spine code (core, the graphics kernel, world, game) reaches the audio, UI, save,
dialogue and cutscene pieces, which `lf:kernels` (1.5) installs and which may be missing from a
partial build. Each piece binds its functions at boot; an unbound name does nothing. The names
(`CueFunctions` in `src/core/cue.js`): `sfx`, `music`, `ambience`, `audio.update`, `toast`,
`screen`, `ui.step`, `ui.draw`, `save` (kind), `save.begin` (slot), `cutscene` (id, done),
`dialogue.update`, `cutscene.update` and `card` (title, subtitle, duration). Content does not use
Cue: it imports `Sfx`, `UI` and the rest by their documented paths.

### 3.5 Camera (`src/gfx/camera.js`)

```js
Camera.x, Camera.y               // center of the view in world px
Camera.sx, Camera.sy             // the center with shake and kicks applied; the renderer and worldToView use these
Camera.rot                       // the shake rotation, radians
Camera.zoom                      // 1 = normal
Camera.setRoom(widthPx, heightPx)   // clamp to the room. See below for small rooms
Camera.follow(newTarget, options)   // newTarget has x,y. options: { lerp = 8, lookAhead = 0.12 }. null stops following
Camera.snap()                    // jump to the follow target now
Camera.reset()                   // back to the start state (new game, room change)
Camera.panTo(x, y, duration, easeFn)  // scripted move. Camera.busy is true until it ends
Camera.zoomTo(zoom, duration)
Camera.lock(on)                  // cutscene control: follow is suspended while locked
Camera.shake(added)              // add trauma 0..1. Small hit 0.2, big hit 0.45, boss slam 0.8
Camera.kick(dx, dy)              // one directional impulse in px, decays in 0.12 s. For recoil and slams
Camera.worldToView(x, y, out) → out      // out = {x,y}
Camera.viewToWorld(viewX, viewY, out) → out
Camera.inView(x, y, margin = 40) → bool  // use it to skip drawing and far-away effects
```

Shake is a trauma model. `trauma` decays by 1.6 per second of unscaled time. Offset =
`14 px × trauma² × noise`, rotation = `0.02 rad × trauma² × noise`, both multiplied by
`Options.shake` (0 to 1.5). At 0 there is no shake at all.

Small rooms: if the room is larger than the view by 40 px or less on an axis (the
standard 24×14 room is 560 px tall against a 540 px view), the camera is fixed and
centered on that axis and the room is cropped evenly. A standard room never scrolls.

### 3.6 Renderer (`src/gfx/renderer.js`)

The canvas backing store is `960 × 540 × S`, where `S` is the render scale: the largest
of 1, 1.5, 2 that the window and device pixel ratio can use, capped by `Options.quality`
(`low` 1, `medium` 1.5, `high` 2, `auto` starts at 2 and steps down, 2 to 1.5 and then 1.5 to 1, each
time the average frame takes more than 20 ms for 3 s). The frame time it reads is the frame's
own work, the steps and the render, which the loop hands to `Renderer.frameTime` once per drawn
frame (2.1); it does not read the time between frames, which follows the display's refresh rate. All drawing uses logical units; the kernel sets the
transform. The canvas is letterboxed to 16:9 with CSS.

Draw order, back to front. You do not draw outside your hook.

| #   | Layer     | Space | Blend         | Lit | What goes there                                                                                      | Hook                         |
| --- | --------- | ----- | ------------- | --- | ---------------------------------------------------------------------------------------------------- | ---------------------------- |
| 1   | `floor`   | world | normal        | yes | Static tiles, baked per room in 12×12-tile chunks                                                    | tileset `paintTile`          |
| 2   | `anim`    | world | normal        | yes | Animated tiles (water, lava shimmer) for tiles in view                                               | tileset `drawAnimated`       |
| 3   | `decal`   | world | normal        | yes | Things flat on the floor: plates, runes, frost, scorch, telegraphs                                   | `drawDecal`                  |
| 4   | `shadow`  | world | normal        | yes | Soft contact shadows, drawn by the kernel from `shadow` fields                                       | none                         |
| 5   | `sorted`  | world | normal        | yes | Objects, hero, enemies, NPCs, pickups, y-sorted by `y + sortBias`                                    | `draw`                       |
| 6   | `over`    | world | normal        | yes | Static overhang: tree canopies, wall lips                                                            | tileset `paintOver`          |
| 7   | `fx`      | world | normal        | yes | Non-glowing particles: dust, leaves, smoke, shards                                                   | `Particles`                  |
| 8   | `light`   | world | darkness mask | -   | Ambient darkness with light holes                                                                    | `Lights`                     |
| 9   | `glow`    | world | additive      | no  | Glowing particles, beams, shot cores, flames, rings                                                  | `drawGlow`, `Particles`      |
| 10  | `weather` | -     | -             | -   | Not a layer of its own: weather is pool particles, drawn in layer 7 or 9 by its preset's `add` (3.8) | weather def                  |
| 11  | `overlay` | world | normal        | no  | Damage numbers, enemy health pips, interact prompts                                                  | `drawOver`, `Particles.text` |
| 12  | `post`    | view  | normal        | no  | Flash, vignette, hurt edge, fade, letterbox                                                          | `Post`                       |
| 13  | `ui`      | view  | normal        | no  | HUD, screens, dialogue, toasts                                                                       | screens                      |
| 14  | `debug`   | view  | normal        | no  | Debug build only                                                                                     | none                         |

Hooks on an entity or object definition (all optional except `draw`):

```js
draw(ctx, item, alpha); // layer 5. item.rx, item.ry is the interpolated position
drawDecal(ctx, item, alpha); // layer 3
drawGlow(ctx, item, alpha); // layer 9. globalCompositeOperation is already 'lighter'
drawOver(ctx, item, alpha); // layer 11
```

Fields the kernel reads on any entity or object:

```js
item.shadow; // number: radius in px of the contact shadow. 0 or undefined = none. Drawn down and to the right of the feet
//              by 0.25 r and r / 6 (the light is at the upper left, DESIGN 9), as the baked art's shadows are
item.light; // null or { r, color, i = 1, flicker = 0 }. Lit automatically every frame. Change the fields freely
item.sortBias; // number added to y for sorting. Default 0
item.hidden; // true = skip all hooks
```

```js
Renderer.context; // the 2D context. Only inside hooks
Renderer.scale; // current render scale S
Renderer.time; // cosmetic time in seconds (does not advance in 'menu' mode)
Renderer.viewRect; // {x, y, width, height} world rectangle in view, for culling
Renderer.world({ room, items, count, dark, over, ui, debug }, alpha); // draws one world frame, layers 1 to 14
```

`items[0..count)` are the frame's drawables: room objects, enemies, neutrals, the hero,
projectiles and pickups. `over(ctx, alpha)` draws the layer 11 extras, `ui(ctx, alpha)` layer 13, and
`debug(ctx)` layer 14 (debug build only). The tiles come from the tile cache, not from `room`.

The kernel culls entities and objects whose position is more than 80 px outside the view.
Things larger than that set `item.cullR` (radius in px).

### 3.7 Sprites, paint, palette, text, tilesets, panels

```js
// src/gfx/sprites.js
makeCanvas(width, height) → HTMLCanvasElement    // the ONLY way to create a canvas (no OffscreenCanvas)
ctx2d(canvas, options?) → CanvasRenderingContext2D   // the 2D context of a canvas from makeCanvas
defineSprite(key, { width, height, anchorX = width/2, anchorY = height/2, paint(ctx, width, height, args, rng) })
        // paint draws in logical px into a width×height box. Called once per distinct args, result cached at render scale
Sprites.get(key, args?) → sprite                 // args: small flat object of numbers/strings, e.g. {frame:2, cloak:3}
                                                 // The cache key holds each arg's name and value in the args' own order. The sprite's random
                                                 // details are seeded by the key and the values alone, in that order, so renaming an arg keeps the art
Sprites.draw(ctx, sprite, x, y)                  // anchor at x,y
Sprites.drawTransformed(ctx, sprite, x, y, rotation, scaleX, scaleY, alpha)   // rotation, squash and stretch, fade
Sprites.flash(sprite) → sprite                   // white silhouette of sprite, cached. For hit flashes
Sprites.glow(color) → sprite                     // soft radial glow, 64 px. Scale it with drawTransformed. A bloom stamp: see the rule below
Sprites.has(key) → bool
```

Sprite key convention (the kernel draws these when it needs them, with a plain fallback
shape if missing): `hero` (args `{heroClass, cloak, skin, hair, style, frame, view}`), `npc:<id>`,
`pickup:<kind>`, `icon:<name>`, `obj:<type>` (optional), `enemy:<kind>` (optional).

Animation is procedural: pick a discrete frame through `args` (cached), then apply
transforms at draw time (bob, lean, squash). Small per-frame vector drawing is allowed
(up to about 20 path operations per entity). `shadowBlur` and big gradients belong in
`paint`, never in a per-frame hook.

```js
// src/gfx/paint.js   (signatures fixed; gfx owns the bodies)
Paint.darken(hex, amount) → hex   Paint.lighten(hex, amount) → hex   Paint.mix(from, to, fraction) → hex
Paint.rgba(hex, alpha) → string   Paint.outlineOf(hex) → hex       // DESIGN 9: 70% darkness, never black
Paint.luma(hex) → 0..1            // how light a color reads: Rec. 709 weights on the sRGB channels; 0 for junk
Paint.roundedRect(ctx, x, y, width, height, radius)   // rounded-rect path (ctx.roundRect is banned)
Paint.blob(ctx, cx, cy, radiusX, radiusY, fill, options)   // shaded ellipse, lit from the upper left, 2 px outline
Paint.poly(ctx, points, fill, options)           // points = [x0,y0,x1,y1,...]. Shaded, outlined
Paint.shadow(ctx, cx, cy, radiusX, radiusY, strength = 0.35)   // soft contact shadow
Paint.glow(ctx, cx, cy, radius, color, alpha)    // radial glow (uses the cached glow sprite)
Paint.grain(ctx, x, y, width, height, rng, amount)   // painterly speckle for static art
// options: { outline = true, shade = 0.25, highlight = 0.2, lineWidth = 2 }

// src/gfx/palette.js   (key names fixed; gfx owns the values)
Palette.region(regionId) → { base, dark, midtone, light, alternate, detail, accent }    // 6 colors + accent glow
Palette.hero  = { gold, ember, flame }               // shots and the Kindle flame: always warm gold-orange
Palette.ui    = { parchment, parchmentDark, ink, brass, brassLight, gold, danger, good, dim }
Palette.group(name) → { color, glyph }               // puzzle group style, see below
Palette.resource(id) → hex                              // glim, resin, glass, ore, core
Palette.look  = { cloak:[8 hex], skin:[6 hex], hair:[8 hex] }      // creation choices; saves store the index
```

Puzzle group style. A group's inputs and outputs share a color **and** a glyph, so the
link reads without color vision: `A` circle, `B` diamond, `C` triangle, `D` square,
`E` star, `F` cross. Other group names reuse the six by hash. World-object art must show
the glyph on plates, switches, receptors, runes, gates and doors.

```js
// src/gfx/text.js
// The font is "Palatino, 'Palatino Linotype', 'Book Antiqua', Georgia, serif", a constant inside text.js
TextDraw.draw(ctx, value, x, y, style)               // one line. Uses fillText
TextDraw.rich(ctx, value, x, y, style, maxWidth) → height   // wraps, and draws *emphasis* in italic: brass under dark body text
                                                 // (parchment), gold under light body text (dark panels), or style.em
TextDraw.emphasisColor(bodyColor?) → hex             // the emphasis color rich() picks for that body color
TextDraw.measure(value, style) → width               // cached
TextDraw.wrap(value, style, maxWidth) → string[]     // cached
TextDraw.sprite(value, style) → sprite               // cached bitmap for static labels
// style: { size = 18, color = Pal.ui.ink, align = 'left', baseline = 'alphabetic',
//          weight = 400, italic = false, outline = null (hex), shadow = false, alpha = 1 }
```

The hero's name and every other save-derived string reach the screen only through
`TextDraw.draw` / `TextDraw.rich`.

The caches of `TextDraw.measure`, `TextDraw.wrap` and `TextDraw.sprite` are capped at 512 entries
each, least recently used out. `TextDraw.draw` and `TextDraw.rich` cut any string longer than
600 characters before drawing.

```js
// Tilesets: one per region (gfx)
defineTileset(regionId, {
  paintTile(ctx, room, tileX, tileY, id, rng), // ctx origin = top-left of the tile. Called once when the chunk is baked.
                                               // May overdraw up to 20 px into neighbors. Use room.tileAt for edges
  paintOver(ctx, room, tileX, tileY, id, rng), // optional, layer 6
  animated: ['water', 'lava'],                 // tile names that also get drawAnimated
  drawAnimated(ctx, room, tileX, tileY, id, time),   // per frame, only tiles in view. Keep it cheap
  tileLight(name) → null | {r, color, i},      // e.g. lava glows. Kernel merges neighbors into a few lights
});
```

When puzzle-core changes a tile (a block sinks), the kernel re-bakes that chunk.

```js
// Panels: full-screen paintings for cutscenes (gfx)
definePanel(id, {
  layers: [ { depth: 0, paint(ctx, width, height, rng) }, { depth: 0.5, paint }, ... ],   // 1 to 4 layers, back to front
});
// Each layer is painted once into a 1200×675 canvas (25% larger than the view, room to pan).
// depth 0 = far (moves least), 1 = near. Transparent where the layer is empty.
Panels.prepare(ids)              // paint ahead of a cutscene. At most 2 panels stay in memory
Panels.draw(ctx, id, panX, panY, zoom, alpha)      // kernel/cutscene use
```

### 3.8 Particles and weather (`src/gfx/particles.js`)

One pool of 3000 particles, 96 floating texts, 32 rings, 32 afterimages. When a pool is
full the call is dropped silently. Nothing here allocates per call. The pool holds 3000,
but a frame draws at most `DRAW_BUDGET` = 1000 points of them (below). A particle builds its
sprite when it is first drawn, never in a step: a step touches no canvas, so the world runs in
Node. Weather is drawn in world space.

```js
defineFx(id, spec)
Particles.emit(id, x, y, options?)      // options: { dir (rad), scale = 1, color (override), count (override count) }
Particles.burst(x, y, spec)             // one-off without a preset. spec object must be a module-level constant
Particles.text(x, y, text, kind)       // floating text. kind: 'dmg' | 'crit' | 'heal' | 'xp' | 'glim' | 'res' | 'hurt' | 'info'
Particles.ring(x, y, startRadius, endRadius, duration, color, width = 3)     // expanding ring (shockwaves)
Particles.afterimage(sprite, x, y, rotation, color, life = 0.25)    // dash trail
Particles.clear()                       // kernel, on room change
```

```js
spec = {
  count: [min, max], // count per emit
  speed: [min, max], // px/s
  angle: 0,
  spread: Math.PI * 2, // emission cone, radians. opts.dir replaces angle
  life: [min, max], // seconds
  size: [min, max],
  sizeEnd: 0, // px, linear to sizeEnd (multiplier of start size)
  color: '#fc6' | ['#fc6', '#f93'], // one is picked per particle
  alpha: 1,
  alphaEnd: 0,
  gravity: 0,
  drag: 0, // px/s², 1/s
  spin: 0, // rad/s, random sign
  shape: 'dot' | 'spark' | 'ring' | 'leaf' | 'shard' | 'smoke' | 'mote' | 'flame' | 'star',
  add: false, // true = layer 9 (glow, additive). false = layer 7
  unscaled: false, // true = keeps moving during hit-stop
  light: null | { r, color, i }, // short light flash at the emit point (life = max life)
  also: null | '<preset id>', // a second preset spawned by the same emit, same place, dir and scale (below).
  // One level only: the second preset's own `also` is not followed
};
```

**The draw rule.** Drawing has a budget. `DRAW_BUDGET` = 1000 points a frame (exported by
`src/gfx/particles.js`; `Particles.load` is the live cost). A particle costs
`1 + floor((largest diameter / 32)²)` points, 1 to 4. Over the budget each layer draws a steady
share, in sixteenths, the same particles every frame (no flicker); every effect stays visible,
thinner. Nothing is dropped from the simulation. All particle sprites sit on one sheet, so a
preset pays nothing for it. A preset with `spin` or a turning shape costs about twice as much to
draw as one that does not turn: keep big, long-lived presets unturned where the eye will not miss
it.

**`also: '<preset id>'`.** One `Particles.emit` (or `Particles.burst`) spawns a second preset at the
same place with the same `dir` and `scale`, and its own count, colors and life. The use: a painted
body (`add: false`, layer 7, under the darkness, so it dims away from a light) names a small additive
core (`add: true`, layer 9, above the darkness), and the effect reads in a dark room. A missing id is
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

The kernel's sample is `zz_kernel_body` / `zz_kernel_core`.

Standard preset ids. gfx implements them; any content area may emit them.

`hit_spark hit_crit hit_block muzzle shot_trail_ember shot_trail_arrow shot_trail_shard
wall_puff dust_step dust_land dash_trail blink_out blink_in hurt death_dissolve
elite_aura heal levelup pickup_glim pickup_res pickup_health pot_break node_break
chest_open flame flame_burst kindle_ignite bramble_burn smoke frost_puff ice_slide
splash_water splash_lava block_dust plate_click rune_glow beam_hit mirror_glint
switch_spark gate_dust waystone_rise moth_flutter spawn_in tele_flash nova shield_block
reflect boss_charge boss_slam boss_death gloam_wisp ember_trail`

A content area may define extra presets in its own files. Prefix the id (`bm_`, `gw_`, `bk_`,
`co_` for bosses; `en_` enemies; `ob_` objects) so ids never clash.

```js
defineWeather(id, { fx, rate }); // emits preset fx at `rate` per second across the view. There is no `layer`
// field: the preset's `add` picks layer 7 or 9
```

### 3.9 Lights, post effects, telegraphs

```js
// src/gfx/lights.js    Room darkness is room.properties.dark (0 = none, 0.9 = nearly black)
Lights.add(x, y, reach, color, intensity = 1) → id   // persistent light. Prefer the `light` field on your entity
Lights.set(id, x, y, reach, intensity)
Lights.remove(id)
Lights.flash(x, y, reach, color, intensity, duration)   // short pooled light: muzzle, impact, explosion
// Max 64 lights per frame, nearest to the camera win. No shadows are cast.
// Lava and crystal tiles give light too: the renderer calls TileCache.lights(view, Lights.item) each frame for the tiles
// in view. Neighboring tiles are merged into one light per cluster, a room has at most 28 tile lights, and they are
// built with the room and after a tile change, never in a step.

// src/gfx/post.js
Post.flash(color, start, duration)   // full-screen flash. Reduced-flash option caps start at 0.25 and 3 per second
Post.vignette(target, duration)
Post.hurt()                      // red edge pulse when the hero is hit
Post.fade(target, duration, color = '#000')// target: 1 = covered, 0 = clear. Post.fading is true until done
Post.letterbox(on, duration = 0.5)    // cinematic bars, 60 px each
Post.reset()                     // kernel: clears everything (room change, cutscene end)

// src/gfx/telegraph.js    Ground warnings. Visual only: you apply the damage yourself when it ends
Telegraph.circle(x, y, radius, duration, options?) → id
Telegraph.line(x1, y1, x2, y2, width, duration, options?) → id
Telegraph.cone(x, y, angle, spread, radius, duration, options?) → id
Telegraph.ring(x, y, startRadius, endRadius, duration, options?) → id    // band between two radii
Telegraph.rect(x, y, width, height, duration, options?) → id
Telegraph.tiles(tiles, duration, options?) → id  // tiles = [tx0,ty0,tx1,ty1,...]
Telegraph.cancel(id)
Telegraph.done(id) → bool                        // true on the step it finishes and after
Telegraph.count                                  // live telegraphs
// options: { color = danger red, sfx = 'tele_warn', follow = entity (moves with it) }. The warning sound goes through Cue.sfx
```

**Glow and light radius.** `Sprites.glow` (and `Paint.glow`, which draws it) is a bloom
stamp: its strength is half at a quarter of its radius and about a tenth at 60%, so `r`
is the outer edge of the halo, not the bright part. Ask for about three times the core
you want to see. A light's `r` is different: it is the light's reach. The darkness is
fully lifted out to 0.45 r, half lifted at 0.75 r and back at r (the mask has its own
stamp for this, not the glow sprite). The layer 9 bloom of a light is the glow sprite at
0.9 r.

A telegraph fills from the center over `duration`, then flashes. Every shape is drawn the same
way so that it reads on any floor: a dark line (`Palette.ui.ink`, 5 px) under a pale rim
(`Palette.ui.parchment`, 2 px), a faint wash of the whole area, and the growing fill in the
danger color (or `options.color`). The rim does not depend on hue: against the base and mid
floor colors of the five regions it measures 3.7:1 to 10.7:1, where danger red alone
was 1.6:1 on Hearthglade. Enemy attacks need
`duration >= 0.35`. Boss attacks and hazards need `duration >= 0.5` (DESIGN 8); the debug build
records an error for a shorter one.

### 3.10 Audio

All sound effects are synthesized. Music is a file if present, else a synthesized track.

`src/audio/audio.js` holds `install()`, the audio boot: it binds the sound, music and
ambience cues, and it is the one file that imports the engine and all four players. The
engine imports no player.

```js
// src/audio/engine.js
AudioSystem.audioContext         // AudioContext or null before the first input gesture
AudioSystem.unlock()             // kernel calls inside the first raw input event
AudioSystem.bus                  // { master, sfx, music, ambience } GainNodes. Chain: the effects (sfx bus, through the
                                 // effects' duck), music and ambience → master → compressor → soft clip → destination.
                                 // The effects and the music each have a send to a short generated reverb that returns
                                 // into master; the effects' send passes through the same duck as their dry path.
                                 // The soft clip (a WaveShaper: straight below 0.75, never above 0.93) is what stops
                                 // clipping
AudioSystem.now()                // audioContext.currentTime, or 0
AudioSystem.mute(on)
AudioSystem.setListener(x, y)    // where positional sounds are heard from: the camera center, set every step
buildGraph(audioCtx, dest)       // the same chain on any context; AudioSystem.offline(seconds, channels, rate) gives one to measure on.
                                 // Its `effects` is the effects' duck (a Ramp, below)
makeRamp(params) → Ramp          // a level 0..1 that moves in straight lines on a context's clock, driving the gains in
                                 // `params` alike (they start at 1). Ramp: at(time) → level, move(amount, duration,
                                 // time) (amount clamped to 0..1, anything else than a number is 1; goes on from where
                                 // the level stands at time), to (the level it moves to or stands at). The music's, the
                                 // ambience's and the effects' ducks are ramps

// src/audio/sfx.js
Sfx.play(id, options?)           // options: { x, y (world px: pans and fades with distance from the camera),
                                 //         volume = 1, pitch = 1, delay = 0 }. Safe to call before unlock (dropped)
Sfx.duck(amount, duration)       // moves the level of all the effects (the dry path and the reverb send alike) to
                                 // amount, 0..1, over duration seconds; Sfx.duck(1) restores. The narrator uses it
Sfx.level                        // the effects' level now: 1, or less while they are ducked
defineSfx(id, {
  volume: 1,                     // base volume 0..1
  pitchVariation: 0.06,          // random pitch per play, ± fraction (uses Rng.fx)
  cooldown: 0.03,                // seconds before the same id may play again
  maxVoices: 4,                  // of this id at once
  reverb: 0.15,                  // send amount 0..1
  build(audioCtx, out, time, play) → seconds   // create and schedule nodes starting at time, connect to `out`.
                                 // play = { pitch, random() }. Return the total duration in seconds (anything else drops the
                                 // voice); the kernel disconnects after it
});
// Global cap: 24 voices. When full, the quietest oldest voice is dropped.
// At `maxVoices` of one id, the oldest voice of that id makes way (20 ms fade).
// One play of a defined id draws one Rng.fx number, heard or not; play.random() is seeded from it.

// src/audio/synth.js   helpers for build(). Each schedules and connects, and returns nothing
Synth.tone(audioCtx, out, { type = 'sine', frequency, endFrequency = frequency, startTime, duration, volume = 1, attack = 0.005, release = 0.05 })   // pitch slides frequency → endFrequency
Synth.noise(audioCtx, out, { startTime, duration, volume = 1, attack = 0.002, release = 0.05, filter = 'bandpass', frequency = 1000, endFrequency = frequency, Q = 1 })
Synth.frequencyModulation(audioCtx, out, { frequency, ratio = 2, index = 2, index2 = 0, startTime, duration, volume = 1, attack = 0.005, release = 0.1 })
Synth.thump(audioCtx, out, { frequency = 120, endFrequency = 40, startTime, duration = 0.18, volume = 1 })   // body of a hit
Synth.click(audioCtx, out, { startTime, volume = 1, frequency = 3000 })                                      // transient
Synth.noiseBuffer(audioCtx) → AudioBuffer   // shared 2 s of white noise. Never create your own
Synth.hertz(midi) → Hz                   // 69 is 440
Synth.random() → [0, 1)                  // for instruments and beds: audio-only code, never Rng.game or Rng.fx
```

Sound-effect ids. audio implements all of them. Any content area may play any of them.

| Group   | Ids                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI      | `ui_move ui_select ui_back ui_open ui_close ui_tab ui_error ui_slider ui_type ui_save ui_toast ui_quest_new ui_quest_done ui_levelup ui_talent ui_upgrade ui_hint text_blip`                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Hero    | `step_soft step_hard step_ice shot_ember shot_ember_blaze shot_arrow shot_shard skill_nova skill_volley skill_bulwark_up skill_bulwark_reflect skill_bulwark_burst skill_fail dash blink hero_hurt hero_death hero_respawn heal second_wind`                                                                                                                                                                                                                                                                                                                                                        |
| Combat  | `hit_soft hit_hard hit_crit hit_armor hit_wall enemy_death elite_death burn_tick reflect tele_warn spawn_in`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Enemies | `thornling_hop spitter_spit boar_snort boar_charge boar_crash wisp_burst bat_screech shardback_lunge frost_cast frost_land imp_lob cinder_land hound_howl hound_leap golem_step golem_slam knight_lunge knight_block shade_blink shade_cast bat_swoop shardback_rear shardback_deflect shardback_land golem_raise golem_ring hound_land boar_skid knight_brace shade_spiral`                                                                                                                                                                                                                        |
| Pickups | `pickup_glim pickup_res pickup_health pickup_key pickup_core pickup_moth pickup_heart relic_get kindling_get`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| World   | `block_push block_slide block_stop block_sink block_fall plate_down plate_up switch_on switch_off timer_tick timer_end brazier_light brazier_out brazier_wrong bramble_burn mirror_turn beam_on beam_off receptor_on receptor_off rune_on rune_off gate_open gate_close door_open door_locked key_use puzzle_solved puzzle_reset chest_open pot_break node_break tablet_read sign_read waystone hazard_warn spikes_up jet_fire ice_slide splash lava_hiss`                                                                                                                                          |
| Bosses  | `boss_roar boss_slam boss_charge boss_hit boss_stagger boss_phase boss_death bm_whip bm_seed bm_roots bm_open gw_shatter gw_reform gw_beam gw_ice bk_breath bk_hammer bk_mortar bk_vent co_hand_slam co_sweep co_grab co_eye_beam co_rubble co_veil_drop co_tear_free co_floor_break co_fire_ring bm_voice bm_thorns bm_sprout bm_bristle bm_close bm_bloom gw_voice gw_deflect gw_shards gw_release bk_voice bk_shockwave bk_mortar_land bk_overheat bk_vent_shut bk_stamp bk_cool co_voice co_hand_break co_runes_bare co_rumble co_veil_rise co_lance co_lance_turned co_floor_crack co_crumble` |
| Story   | `cs_whoosh cs_title cs_stinger_dark cs_stinger_light page_turn`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Ring    | `ring_wave ring_clear ring_fail`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

A stream that needs a sound not listed asks the audio area; it does not define its own.

```js
// src/audio/music.js
Music.play(trackId, options?)    // options: { fade = 1.2 }. Cross-fades. Same id as current = no-op. null = stop
Music.stop(fade = 1.2)
Music.duck(amount, duration = 0.3)    // 0..1 volume multiplier target. The music module ducks on `dialogue:start` to
                                 // MUSIC.DUCK_DIALOGUE (0.45). Music.duck(1) restores
Music.current                    // track id or null
Music.source(trackId) → 'file' | 'synth' | 'none'
```

How a track is found. A track's file is looked for only when that track is first asked
for, never at boot and never all nine at once. Music files can be dropped beside the HTML
with no rebuild, so the look-up has to happen at run time.

1. `trackId` must be in `TRACK_IDS`, or the call is ignored with a logged error. (A
   registered `zz_kernel_*` sample track or bed is accepted too. It is in the debug build
   only and never has a file. One function in `src/audio/engine.js`, `isSample(type, id)`,
   answers that for the music player and the ambience player alike.)
2. If `Options.musicSource` is `auto` and this id has not failed before in this session,
   the path is exactly `'music/' + trackId + '.mp3'`. Two `HTMLAudioElement`s play it:
   when the first is 2.5 s from its end the second starts from 0 and they cross-fade, so
   the loop has no gap. Volume is set with `element.volume`. Music files are **never**
   routed through Web Audio (that can go silent on `file://`).
3. If the element fires `error`, or `play()` rejects for any reason except "no user
   gesture yet", or it is not playable within 4 s, the id is marked failed and the
   synthesized track with the same id plays instead. The player sees nothing.
4. A missing synthesized track is silence, with the id in `__LF.missing`.

```js
// Fallback score (audio)
defineInstrument(id, fn)         // fn(audioCtx, out, time, midi, len, velocity): schedule one note
defineTrack(trackId, {
  bpm: 84, bars: 16, stepsPerBar: 16,
  voices: [
    { instrument: 'pad', volume: 0.5, notes: [ [bar, step, midi, lenSteps, velocity], ... ] },
    ...
  ],
});
// The kernel sequencer loops the track and schedules notes 0.25 s ahead from Music.update().
// bar and step count from 0. One step is a quarter of a beat (60 / bpm / 4 seconds). velocity is optional (0.8).
// A voice may set `reverb: 0..1`, its send amount (0.1).

// src/audio/ambience.js
defineAmbience(id, { build(audioCtx, out) → { stop(time) } })     // a looping synthesized bed
// The returned object may also have tick(time): called every step while the bed plays (a drip, a bird).
Ambience.set(id, fade = 1.5)     // kernel calls from room.properties.ambience
Ambience.duck(amount, duration)  // moves the level of all the beds to amount, 0..1, over duration seconds, as
                                 // Music.duck does; Ambience.duck(1) restores. The narrator uses it
Ambience.level                   // the beds' level now: 1, or less while they are ducked
makeAmbiencePlayer(audioCtx, out, { offline: true })   // for an offline render: nothing is disconnected while events are still
                                 // being scheduled. Live play does not pass `offline`

// src/audio/voice.js            optional narration files, same pattern as music
Voice.play(voiceId, { last }?)   // path is exactly 'voice/' + voiceId + '.mp3', only if voiceId is in the registered list.
                                 // last: true when nothing spoken comes after the line in its cutscene (no narrated line,
                                 // no dialogue); the music and the ambience then come back as soon as it stops, with no
                                 // hold. The cutscene runner works it out (4.3)
Voice.stop()
Voice.pause()                    // the pause menu: the line waits where it is (the cutscene runner calls it)
Voice.resume()                   // goes on from there (not while the page is hidden; the page's own resume does it then)
Voice.busy(voiceId) → bool       // that line is loaded and still to be heard: loading, playing, or held by a pause or a
                                 // hidden page. False once it ended, failed, was stopped or replaced, or the browser refused
                                 // to play it; always false with no file. The cutscene runner holds narrated lines on it (4.3)
Voice.playing → bool             // the element is playing a line now
// The id list comes from defineVoiceIds([...]) in src/story/voice.js (story): 42 narration ids. Missing files are silent.
// After 3 misses in a row with no hit, voice probing stops for the session.
// The narrator is the anchor of the mix: while a narration file is actually sounding (from its 'playing' event to
// its end, stop, pause or failure) everything else goes under it, by the numbers of `VOICE` in src/audio/voice.js:
//   DUCK 0.2 (-14 dB)      the music's level, through Music.duck
//   BEDS 0.4 (-8 dB)       the ambience's level, through Ambience.duck
//   EFFECTS 0.15 (-16.5 dB) the effects' level, through Sfx.duck
//   ATTACK 0.1 s           the time all three take to go down when a line starts
//   HOLD 4.5 s             how long the music and the ambience stay down after a line ends, stops or fails, so they
//                          do not swell in the gap before the next spoken part; a line that starts within it keeps
//                          them down. Not after a cutscene's last spoken part (Voice.play's `last`): they start
//                          coming back at once. A line held by the pause menu or a hidden page is waiting, not
//                          over, so the hold applies then. When the cutscene ends or is skipped they come back at once
//   RELEASE 1 s            the time the music and the ambience take to come back
//   RETURN 0.3 s           the time the effects take to come back; they do not wait for the hold
// While a dialogue is open its own duck (MUSIC.DUCK_DIALOGUE, 0.45) owns the music's level and is never undone from
// here. A dialogue that opens within the hold takes the music from VOICE.DUCK to its own level; when it ends the
// music goes back to VOICE.DUCK if the narrator still holds it. The voice's own level is the element's volume, master
// times voice, and nothing else changes it. With no file nothing is ever lowered.
// narrationDucks(lines, dialogueAfter?) → moves   // the same ducks for a cutscene's lines at given times, for measuring
//                                                 // a scene offline the way the game plays it
```

### 3.11 Entities, movement, collision, sight, paths

```js
// src/game/entities.js    Entities are plain pooled objects
e = {
  id, kind, team,            // team: 'hero' | 'enemy' | 'neutral'
  def,                       // the registered definition
  x, y, px, py, rx, ry,      // position, previous, render
  vx, vy, kbx, kby,          // own velocity, knockback velocity (kernel integrates and damps knockback)
  r, mass, facing,           // radius px, mass (knockback divisor), radians
  move,                      // 'walk' | 'fly' | 'ghost' | 'fixed'
  hp, maxHp, dead,
  invuln, flash, stun,       // seconds left. While stun > 0 the kernel skips def.update
  slowK, slowT,              // speed multiplier and seconds left
  burnDps, burnT,
  spawning,                  // seconds left of spawn-in. Not updated, cannot be hit
  elite, scale,              // scale 1, or 1.3 for elites
  state, t,                  // free for the definition: state name and seconds in state
  data,                      // free object for the definition (create it in init, reuse it)
  z,                         // hop height in px, cosmetic
  shadow, light, sortBias, hidden, cullR,
  group, asleep, wave,       // group: the wave it belongs to. asleep until the hero comes near or into sight. wave: the wave run that spawned it
  boss, part, owner, share, mult, onZero,   // boss fields (3.18): a part's boss, whether it passes hits on, the share, and onZero at zero health
  homeX, homeY, cd,          // where it spawned; named timers of the AI helpers (Behavior.cooldown)
}
Entities.spawn(kind, x, y, options?) → entity | null   // options: { elite, group, data }. Enemies only. Emits enemy:spawn
Entities.remove(entity)                          // takes effect at Entities.flush()
Entities.hero                                    // the hero entity
Entities.enemies                                 // live array. Do not change it
Entities.neutrals
Entities.near(x, y, radius, team, out) → count        // fills the array `out`
Entities.nearest(x, y, team, maxRadius) → e | null
Entities.add(definition, kind, x, y, team) → entity   // the one pooled constructor; spawn and makeHero use it
Entities.makeHero(definition) → entity
Entities.update(dt, room)                        // the kernel's step for every entity. An enemy whose `update` throws is logged and removed

// src/world/collide.js    Circles against the tile grid. All solid objects fill whole tiles
Collide.move(entity, dx, dy) → flags                  // moves by dx,dy, sliding along walls, by e.move. flags: 1 = hit on x, 2 = hit on y
Collide.blocked(tileX, tileY, mode) → bool             // mode: 'walk' | 'fly' | 'shot' | 'beam'
Collide.circleFree(x, y, radius, mode) → bool
Collide.raycast(x1, y1, x2, y2, mode, out) → bool    // true if blocked. out = {x, y, tileX, tileY, normalX, normalY, object}
Collide.pushOut(entity)                            // nudge out of a tile that became solid
Collide.overlap(first, second) → bool                     // circle test

// src/world/nav.js
Pathfinding.lineOfSight(x1, y1, x2, y2, mode = 'shot') → bool    // clear line
Pathfinding.heroField(mode = 'walk') → Int16Array        // steps to the hero's tile per tile, -1 = unreachable. Cached per hero tile
Pathfinding.fieldDir(field, x, y, out) → bool            // out = unit direction that reduces the distance. false at the goal or off the field
Pathfinding.path(x1, y1, x2, y2, mode, out) → n          // A*. Fills out (Int16Array) with tile x, tile y pairs. n = tiles, 0 = no path. Max 600 nodes
Pathfinding.randomFloor(rng, nearX, nearY, minDistance, maxDistance, out) → bool   // a free walkable point. No line check
Pathfinding.seenFloor(rng, nearX, nearY, minDistance, maxDistance, out, tries = 8) → bool   // randomFloor with a clear shot line from the near point
Pathfinding.reachable(tileX, tileY) → bool               // on foot from the hero
```

Movement modes: `walk` is blocked by every tile that is not walkable and by solid
objects. `fly` is blocked only by `wall`, `pillar`, `void` and solid objects (it crosses
pits, water and lava). `ghost` is blocked by nothing but the room edge. `fixed` never
moves. Chasing enemies use `Pathfinding.heroField` (one flood fill for all of them), not A*.

**Placed in sight.** Nothing is placed where the hero has no clear line to it. Code that places a
thing the player must find uses `Pathfinding.seenFloor`, passing the hero's position as the near
point: free floor with a clear shot line (no solid tile, no closed barrier) from there, or false
when no pick in `tries` fits. `Boss.motes` uses it; a mote that finds no such floor lands on the
hero's own tile.

### 3.12 The hero (`src/game/hero/hero.js`, seeded by kernel, owned by gameplay)

```js
Hero.e; // the entity. Extra fields: e.aether, e.dashCharges, e.dashCd, e.hurtT
Hero.stats; // cached result of computeStats (3.14)
Hero.recalculate(); // call after anything that changes stats. Kernel calls it on level, gear, talent, relic
(Hero.tileX, Hero.tileY); // current tile
Hero.aimAngle; // radians
Hero.locked; // true: ignores input (dialogue, cutscene, transition)
Hero.lock(on);
Hero.place(x, y); // teleport, no rune or plate side effects beyond the kernel's tile tracking
Hero.face(angle);
Hero.addAether(amount); // up to the maximum; the step's regeneration (`aetherRegen`) goes through it
Hero.sliding; // true while on an ice slide
Hero.dashing; // true during the 0.16 s burst (invulnerable)
Hero.init(); // new room or respawn: clears transient combat state. A hero with no health stays dead: only a respawn, which fills the health first, brings the hero back
Hero.bufferInput(); // a step frozen by a hit-stop (2.5): a dash or skill press goes into its buffer, a shoot press toggles fire when hold-to-fire is off; nothing moves, fires or counts down
Hero.fromState(); // builds the hero entity from Game (a new game, a load). Hero.toState() copies health (at least 1) and aether back, before every save (3.22)
Hero.heroClass(); // the registered class definition
Hero.fire(angle); // one trigger pull: the class's fire() or the plain shot. Hero.shot(angle, over) fires one projectile
Hero.dash(moveX, moveY); // spends a charge; with Windstep blinks across a gap ahead (section 9, item 2). Emits hero:dash
Hero.hurt(); // Combat calls it when the hero took damage: the hurt pose, and the Mantle 3 speed boost
Hero.god; // debug only: takes no damage
Hero.update(dt); // kernel calls (2.5 step a)
Hero.draw(ctx); // kernel calls in the sorted layer; uses the `hero` sprite
```

Fixed numbers (DESIGN gives the rest): hero radius 12 px. Base move speed 180 px/s. Dash:
120 px in 0.16 s. After being hurt the hero is invulnerable for 0.8 s. A dash or skill
press is buffered for 0.12 s (`TUNING.buffer`), also when it is made on a step frozen by a hit-stop (2.5).

Rules the hero code must follow, because the solver and the levels rely on them:

- **Push** (DESIGN 6.3): the kernel helper `room.pushCheck(Hero.e, dirX, dirY, dt)` does
  the timing (0.3 s) and the 40% alignment test and calls `room.act({type:'push',...})`.
  The hero code calls it each step it is walking straight into a block.
- **Ice** (DESIGN 6.4): when the hero's center enters an ice tile, call
  `Puzzle.slideDest(room.puzzle, x, y, dir)` and slide to that tile's center at 300 px/s
  with input ignored and dash disabled.
- **Blink** (Windstep): ask `room.blinkTarget(x, y, dx, dy, out)`. It returns the landing
  point or false. See 9, clarification 2.
- **Shots**: hero projectiles set `kindle: Game.relics.kindle` and `mirrors: Game.relics.prism`,
  `bounce: Game.relics.prism ? 1 : 0`. A projectile fired with no `type` gets a plain default.
- **A knockback never carries the hero out of a room.** Only the hero's own walking or dash takes
  the hero through a door. In `Hero.update` a knockback step that would put the hero into an exit
  zone (`room.inExit(x, y)`, any exit, open or not) is stopped at the door line and the push ends
  there; the hero's own movement in the same step is not touched, so walking into the door works as
  before, also while a push is on. Nothing else carries the hero: there are no wind or push tiles
  (the ten tiles of 3.15 are void, wall, floor, floor2, pit, water, lava, ice, bridge, pillar), an ice
  slide starts from the hero's own step, and bosses push only through `Combat.knockback`. Tests:
  "a knockback aimed at an exit stops at the door line; the hero's own walking still goes through"
  (`tests/unit/kernel.game.test.mjs`) and `tests/e2e/kernel.door.mjs`.

```js
defineClass('emberwright', {
  fire(hero, stats, angle),            // spawn this class's projectiles for one trigger pull
  skill: { id: 'nova', use(hero, stats) → bool, update?(hero, dt), draw?(ctx, hero, alpha) },
  onDash?(hero, phase),                // 'start' | 'end'. Stonewarden passive lives here
  onShot?(hero, pulls),                // pulls = trigger pulls so far in the room. Emberwright's every-5th blaze lives here
});
```

### 3.13 Combat, projectiles, pickups

```js
// src/game/combat.js
Combat.damage(target, amount, info) → dealt
// info = { kind, src, x, y, dx, dy, knockback, critical, status, silent }
//   kind: 'shot' | 'contact' | 'melee' | 'skill' | 'burn' | 'hazard' | 'thorns' | 'trail' | 'beam'
//   src: attacking entity or null.  x,y: hit point.  dx,dy: unit hit direction.  knockback: speed px/s
//   critical: bool (attacker rolled it).  status: null | {burn:[t,dps]} | {slow:[t,k]} | {stun:t}.  silent: no feedback
Combat.heal(target, amount) → healed
Combat.status(target, kind, first, second)   // 'burn' (seconds, dps) | 'slow' (seconds, multiplier) | 'stun' (seconds)
Combat.knockback(target, dx, dy, speed)
Combat.rollCritical(chance) → bool       // uses Rng.game
Combat.hitArea(x, y, radius, amount, info, team) → hits     // damages every entity of `team` within radius
Combat.kill(target, info)
Combat.resetRoom()                       // makes Second Wind available again; called on a new room or a respawn
Combat.grace                             // true while the entry grace holds (step 1 below)
```

What `Combat.damage` does, in order. Call it and you get all of it.

1. Dead, spawning or invulnerable target: return 0 (burn ignores invulnerability). So does a
   hero in **entry grace**: for the first second after the hero enters a room by any way (a door, a
   warp, a load, a respawn), nothing damages the hero and nothing knocks the hero back (burn is held
   off too). The test is `Time.elapsed <= TUNING.entryGrace` (1 s, 60 steps; `Time.elapsed` is the
   room's own clock, set to 0 by `Play.enterRoom`), and `Combat.grace` is true while it holds.
   Enemies are not slowed and their attacks are not delayed: a blow that lands on step 61 counts. A
   test that hits the hero must first step past it (test "entry grace: for the first 60 steps in a
   room, and after a respawn, nothing damages the hero or knocks the hero back" in
   `tests/unit/kernel.game.test.mjs`).
2. `mult = target.def.onHit(target, info)` if defined (default 1). 0 means blocked:
   `hit_armor` sound, `hit_block` effect, return 0.
3. `amount × mult`, ×2 if `info.critical`.
4. Hero as target: `× TUNING.difficulty[difficulty].taken × (1 − stats.resist)`, at least 1. Then
   Second Wind if it would kill (once per room: health becomes 1, 1.5 s invulnerable).
5. Subtract health. Set `flash = 0.1`. Apply knockback and status.
6. Feedback unless `silent`: damage number, the hit sound, `hit_spark` effect, a light flash.
   The sound is `hit_crit` for a crit, else `boss_hit` when the target is a boss or a boss part,
   else `hit_hard` from `TUNING.hardHit` (15) up, else `hit_soft` (test:
   `tests/unit/kernel.boss.test.mjs`). Hit-stop: crit 0.04 s, kill 0.03 s,
   elite kill 0.09 s. Hero hurt: hit-stop 0.07 s, `Camera.shake(0.35)`, `Post.hurt()`,
   `hero_hurt`, 0.8 s invulnerable.
7. Events (`enemy:hurt` or `hero:hurt`).
8. Health at 0: `def.onDeath`, death effect and sound, `Drops.enemy`, `enemy:dead`,
   removal. For the hero: `hero:dead` and the `death` mode.

Kernel-run rules for every enemy: contact damage (`def.contact`, `def.dmg`, once per
0.5 s), burn ticks every 0.5 s, soft separation between enemies, a small health bar over
a damaged enemy. Elites: health ×2.5, scale 1.3, glow, drops ×2.

Every tunable number of this section and of 3.12 and 3.14 (base speed, hero radius,
invulnerability times, hit-stop lengths, elite and difficulty multipliers) lives in one
table, `TUNING` in `src/game/stats.js`. They are starting values and will be tuned after
playtests; change them there and nowhere else. Difficulty (`TUNING.difficulty`):

|                       | `story` | `adventure` | `heroic` |
| --------------------- | ------- | ----------- | -------- |
| Damage taken by hero  | ×0.5    | ×1          | ×1.15    |
| Enemy and boss health | ×0.8    | ×1          | ×1.3     |

```js
// src/game/projectiles.js    Pool of 256
defineProjectile(id, {
  radius: 5,
  draw(ctx, projectile, alpha), drawGlow?(ctx, projectile, alpha), drawOver?(ctx, projectile, alpha),
  trail: null,               // fx preset id, emitted every 0.03 s
  light: null,               // { r, color, i }
  hitFx: 'hit_spark', wallFx: 'wall_puff', wallSfx: 'hit_wall',
});
Projectiles.fire(spec) → p | null
// spec = { type, team, src, x, y, angle, speed, range, damage,
//          pierce = 0,        extra targets it passes through
//          bounce = 0,        wall bounces left
//          mirrors = false,   reflects off mirrors (Prism)
//          puzzle = true,     false: stops at a puzzle object without acting on it (no room.act)
//          kindle = false,    lights braziers, burns brambles, burns enemies (3 dps for 2 s)
//          critical = false, knockback = 120, status = null,
//          arc = null,        { targetX, targetY, time, radius }: lobbed over everything, lands at targetX,targetY, damages radius.
//                             The kernel shows a Telegraph.circle at the landing point for `time`
//          homing = 0,        rad/s turn toward the nearest target
//          onHit(projectile, target), onEnd(projectile, x, y),  optional
//          data }
Projectiles.reflect(projectile, team, angle)      // flip ownership and direction (Bulwark, shields)
Projectiles.clear(team?)
Projectiles.each(team, fn)
Projectiles.collect(items, count) → count      // appends the live projectiles to a draw list
Projectiles.count
```

Projectile rules: moved in sub-steps no longer than `radius`, so nothing tunnels. Tiles block
by the "Shots pass" column of DESIGN 6.1. On a solid object the kernel calls the object's
`onShot` (3.16). A projectile hits each target once. Enemy projectiles stop at solid
objects and never change puzzle objects. Only the middle shard of the Stonewarden's fan acts on
puzzle objects (the others are fired with `puzzle: false`), so one fan flips a toggle crystal once
(test: "one Stonewarden fan flips a toggle crystal once", `tests/unit/gameplay.hero.test.mjs`).

**A mirror turns a shot by the face it entered.** A hero shot that reaches a mirror's tile enters
it from the face of the tile it crossed in that sub-step, the way a wall bounce picks its normal:
crossing the west face it enters moving east, whatever its angle. Only across a corner (both tile
coordinates change in one sub-step) does the larger part of its velocity decide. The shot still
snaps to the tile center and leaves in an exact cardinal direction. The solver's model
(`tools/lib/solver/shots.mjs`) follows the same rule. Test: "a steep shot into the side of a
mirror turns by the face it entered" (`tests/unit/gameplay.hero.test.mjs`).

```js
// src/game/pickups.js
Pickups.spawn(kind, x, y, (count = 1)); // 'glim' | 'resin' | 'glass' | 'ore' | 'core' | 'health' | 'key'
// They scatter, then fly to the hero within 70 px. Resource pickups still on the floor when the
// hero leaves the room (Pickups.leaveRoom) are granted. Health motes are not.
// Pickups.collect(items, count) → count and Pickups.count serve the draw list. A pickup draws
// Sprites.get('pickup:<kind>') when that sprite is registered and a plain circle when it is not.
```

### 3.14 Stats, progression, drops, flags, quests

```js
// src/game/stats.js    Pure. No DOM, no G.
computeStats(hero, gear, relics, talentDefinitions) → stats
xpToNext(level) → n                // 40 + 30·L + 6·L². 0 at level 15
CLASS_BASE                         // the table of DESIGN 4.2 as data. `spread` is the WHOLE fan in radians (the
                                   // Stonewarden's 14 degrees is 7 either side of the aim), the
                                   // same meaning as Behavior.fan's `spread`. It is never the angle between two shots
```

Let `A` = attributes, `u.slot = gear level − 1` (level 1 gear is the plain starting kit),
`[x]` = 1 if true else 0, `m.key` = sum of that key over picked talents (default 0).
**All bonuses to one stat add together, then multiply the base once.**

| Stat          | Formula                                                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `maxHp`       | `class.hp + 12·A.vigor + 14·u.mantle + 15·[kindled_heart] + 10·hearts + m.maxHp`                                                             |
| `resist`      | `min(0.6, 0.03·u.mantle + m.resist)`                                                                                                         |
| `moveSpeed`   | `180 × (1 + 0.03·A.swift + 0.02·u.greaves + 0.08·[fleetfoot] + m.move)`                                                                      |
| `dashCd`      | `0.75 × max(0.4, 1 − 0.04·A.swift − 0.06·u.greaves − m.dashCd)`                                                                              |
| `dashCharges` | `1 + [gladewatch] + [greaves ≥ 5] + m.dashCharges`                                                                                           |
| `shotDmg`     | `class.damage × (1 + 0.08·A.might + 0.14·u.focus + m.damage)`                                                                                |
| `shotRate`    | `class.rate × (1 + 0.06·A.focus + m.rate)` shots per second                                                                                  |
| `shotSpeed`   | `class.speed × (1 + 0.15·[focus gear ≥ 5] + m.shotSpeed)`                                                                                    |
| `shotRange`   | `class.range × TILE × (1 + 0.15·[focus gear ≥ 5] + m.range)` px                                                                              |
| `pierce`      | `[focus gear ≥ 3] + m.pierce`                                                                                                                |
| `critChance`  | `min(0.6, 0.02·A.luck + 0.06·[deadeye] + m.critical)`                                                                                        |
| `critMult`    | `2 + m.criticalMultiplier`                                                                                                                   |
| `maxAether`   | `100 + 12·u.lantern + m.maxAether`                                                                                                           |
| `aetherRegen` | `9 × (1 + 0.08·A.focus + 0.08·u.lantern + 0.25·[aether_touched] + m.regeneration)` per second                                                |
| `skillCost`   | `class.skillCost × (1 − 0.15·[lantern ≥ 3] − m.skillCost)`                                                                                   |
| `skillHeal`   | `10·[lantern ≥ 5]`                                                                                                                           |
| `lightRadius` | `220 + 20·u.lantern` px                                                                                                                      |
| `dropMult`    | `1 + 0.05·A.luck + m.drops` (chance of material drops)                                                                                       |
| `glimMult`    | `1 + 0.20·[scavenger] + m.glim`                                                                                                              |
| `thorns`      | `10·[mantle ≥ 5]`                                                                                                                            |
| flags         | `hurtBoost = [mantle ≥ 3]`, `emberTrail = [greaves ≥ 3]`, `secondWind = [second_wind]`, plus `stats.t[flagName] = true` for each talent flag |

`A.focus` is the attribute. `focus gear` is the weapon slot. They share a word in the
brief and nowhere else.

```js
defineTalent('ew_3a', {            // id scheme: <ew|gw|sw>_<3|6|9|12><a|b>. gameplay owns the 24 definitions
  mods: { damage: 0.10 },           // any `m.key` from the table
  flags: ['nova_burns'],           // free names the class code reads from stats.t
});                                // name and description: strings talent.<id>.name / .desc

// src/game/progress.js
Progress.addXp(amount)                       // handles level-ups: +1 point, full heal, fanfare, events
Progress.spendPoint(attribute) → bool           // cap 12 per attribute
Progress.talentChoice() → [idA, idB] | null    // the pending pick, if a talent level has been reached
Progress.pickTalent(id) → bool
Progress.addResource(id, amount, src)         // clamps to the save caps, emits res:gain
Progress.canAfford(cost) → bool            // cost = { glim, resin, glass, ore, core } (any subset)
Progress.missing(cost) → { id: n }         // what is still lacking
Progress.spend(cost) → bool
Progress.upgradeCost(slot) → cost | null   // null at level 5
Progress.upgradeGear(slot) → bool
Progress.grantRelic(id)   Progress.grantKindling(id)
Progress.grantLoot(loot, x, y)             // chest loot object, DESIGN 6.3. Handles every key
Progress.heal(amount)                       // amount or 'full'
Progress.addKey(count, regionId)  Progress.useKey(regionId) → bool   // small keys, by region
Progress.foundMoth(id)  Progress.unlockCodex(id)
Progress.unlockStoryCodex(quiet?) → n      // unlocks each cx_ codex entry whose `unlock` holds now (4.5); n = how many.
                                           // quiet: no `codex:unlock`, and the state is not marked changed (see 4.5)

// src/game/drops.js
Drops.enemy(enemy)                         // kernel calls on death: XP and the ECONOMY.drops[enemy.kind] roll
Drops.roll(tableId, x, y, multiplier = 1)  // 'pot', 'node_resin', 'node_glass', 'node_ore', ...

// src/game/flags.js
Flags.get(name) → bool
Flags.set(name)                            // unknown name: logged error, ignored. Emits flag:set
Flags.known(name) → bool                   // membership of the closed set below
Flags.names() → string[]                   // the same set, handed to the save module
Condition.test(expression) → bool          // the condition mini-language. Parsed once, cached
Condition.parse(expression) → ast          // throws on a syntax error. Validators use it
```

Flag names match `^[a-z0-9_]+(\.[a-z0-9_]+)*$`, at most 48 characters. A flag is _known_
if it was declared with `defineFlags([...])` or is one of the kernel's automatic flags:

| Automatic flag                                                                | Set when                                                                                                                                                                                         |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `visited.<roomId>`                                                            | first entry                                                                                                                                                                                      |
| `<roomId>.solved`                                                             | the room's puzzle is solved                                                                                                                                                                      |
| `<roomId>.cleared`                                                            | the room was cleared at least once                                                                                                                                                               |
| `<objectKey>`                                                                 | an object saved itself (chest opened, latch, key door, permanent bramble, once-trigger, waves done). `objectKey` = `<roomId>.<type>.<x>.<y>`, or `<roomId>.<id>` if the object has an `id` param |
| `cs.<cutsceneId>`                                                             | that cutscene has been played or skipped                                                                                                                                                         |
| `talk.<npcId>`                                                                | first talk                                                                                                                                                                                       |
| `has.<relicId>`, `kindling.<id>`, `kindlings.1`, `kindlings.2`, `kindlings.3` | relics and Kindlings                                                                                                                                                                             |
| `boss.<kind>.seen`, `boss.<kind>.dead`                                        | boss intro seen, boss defeated                                                                                                                                                                   |
| `ring.tier1`, `ring.tier2`, `ring.tier3`                                      | Ember Ring tier won                                                                                                                                                                              |
| `gear.upgraded`                                                               | first gear upgrade                                                                                                                                                                               |
| `moths.3`, `moths.6`, `moths.9`                                               | moth counts reached                                                                                                                                                                              |

The set of known names is closed and built from what is registered: declared flags, the fixed
names above (`cs.*`, `talk.*`, `has.*`, `kindling.*`, `boss.<kind>.seen/.dead`), and for every
room `visited.<id>`, `<id>.solved`, `<id>.cleared` and the key of each `chest`, `door`, `gate`,
`emitter`, `bramble`, `trigger` and `waves` object (`KEYED` in `src/game/flags.js`). An object of
another type that wants a saved flag declares it with `defineFlags`.

**Rewards.** The kernel pays quest and step rewards, boss rewards and Ember Ring rewards, and
nothing else: it never pays `ECONOMY.firstTemperBonus` (`q_first_temper` pays it once as its
reward). Every Ember Ring win pays its Glim and materials again; a `core` in a tier's reward is
paid on the first win only (`tests/e2e/kernel.ring.mjs` wins tiers 1 and 3 twice each and checks
the rule; it needs a build with the levels and gameplay sets, and says so in any other).

Condition mini-language (hand-written parser, never evaluated as code):

```text
expr := term ( '&' term )*            spaces around '&' are allowed
term := 'flag:' NAME | '!flag:' NAME | 'relic:' RELIC_ID | 'kindlings>=' INT | 'level>=' INT
      | 'quest:' QUEST_ID ':done' | 'quest:' QUEST_ID ':active'
```

An empty or missing condition is true. A condition longer than 200 characters is rejected.

```js
// src/game/quests.js    Quests are declarative (4.4). The kernel advances them
Quests.state(id) → 'locked' | 'active' | 'done'
Quests.step(id) → index                    // current step
Quests.count(id) → n                       // bounty counter
Quests.start(id)                       // manual control, rarely needed
Quests.active() → string[]                 // in display order
Quests.gearObjectives() → [ { slot, toLevel, cost, missing } ]     // DESIGN 5.3, derived, never stored
```

### 3.15 The room and puzzle-core

```js
// src/world/room.js    Play.room
room.id, room.definition, room.region, room.width, room.height, room.properties
room.puzzle                      // puzzle-core state. Read it freely. Never write to it
room.objects                     // all object instances
room.visit, room.first           // entries to this room since the game was started or loaded (set by Play; seeds the room's
                                 // random numbers), and true on the first visit ever
room.name                        // the translated room name
room.version                     // goes up when solidity changes; the paths cache reads it
room.extra                       // Uint8Array of tiles held solid for a moment (a block's view still sliding)
room.entry                       // { spawn, x, y }
room.solved, room.cleared, room.sealed
room.tileAt(tileX, tileY) → tileId   // Tile.VOID outside the room
room.objectAt(tileX, tileY) → worldObject | null   // the solid object on that tile
room.byType(type) → worldObject[]    // cached list
room.find(id) → worldObject | null   // the object whose `id` param is id
room.signal(group) → bool
room.shotResult                  // what the last hero shot on a puzzle object did: { result: 'pass' | 'stop' | 'reflect', dir }
room.relicsChanged()             // the hero's relics changed: the puzzle state follows (the kernel calls it)
room.flagSet(name)               // a flag was set: turns on the room's `flag:<name>` input when it has one
room.inExit(x, y) → bool         // a point (px) lies in any exit zone, open or not
room.act(action) → events        // the ONLY way to change puzzle state. Applies it through puzzle-core,
                                 // updates solidity, re-emits events on the bus and to objects (onPuzzle)
room.pushCheck(hero, dirX, dirY, dt)   // hero push timing and alignment (3.12)
room.blinkTarget(x, y, dx, dy, out) → bool
room.spawnEnemy(kind, tileX, tileY, options?) → entity   // options: { elite, warn = true (0.6 s spawn-in marker), group }
room.enemiesAlive() → n
room.seal(on)                    // close all exits (waves, bosses)
room.spawnPoint(name, out) → out // px
room.saved(worldObject) → bool   // is the flag worldObject.key set
room.save(worldObject)           // set it
room.setStatic(worldObject, solid)   // a non-puzzle object changes solidity (a pot breaks)
room.setTile(tileX, tileY, tile) → bool   // the running game changes a tile (a boss breaks the floor). Keeps collision,
                                 // paths (room.version), the tile cache, tile lights and the puzzle state in step.
                                 // Never saved; reset and a fresh entry put the room's own tile back.
                                 // false: outside the room, not a tile id, or no change
room.nextHint() → string | null  // reveals the next hint (stored per room)
room.text(worldObject, field) → string   // an object's text param, with translation override (3.20)
room.runWaves(waves, options?) → id   // the wave runner of 4.1, shared by the `waves` object and the Ember Ring.
                                 // options: { lock = true, group, onDone() }. Emits waves:* events
Room.keyOf(roomId, spec) → string    // static: the persistence key of an object spec
// act actions: {type:'push', x, y, dir} {type:'flip', x, y} {type:'reset'} {type:'shot', x, y, dir, kindle, prism}
//              {type:'douse', group}   every lit brazier of the group goes out; nothing else in the room is touched
//              {type:'ext', key, on}   sets a runtime input (setExternal)
```

The kernel tracks the hero's tile and calls `Puzzle.movePlayer` itself. The puzzle state of a
pushed block moves at once; the kernel slides the block's view (over 0.25 s, plus 40/300 s for each
tile past the first), keeps the tile it left solid for the first 0.2 s, and holds back the
events the arrival causes (the `delay` on each event). While the block is sliding, both its final
tile and the tile it is drawn on are solid. An entry state that does not settle
(`state.unstable`) is a logged error.

`room.setTile(tileX, tileY, tile)` is for the running game, for example the Colossus breaking the
floor or the Bellows King's lava creeping. One call keeps collision, paths (`room.version`), the
tile cache, the tile lights and the puzzle state in step. It is never saved, and reset or a fresh
entry puts the room's own tile back. In puzzle-core it is `setTileAt(state, x, y, tile) → events`,
which is not a player action, so the solver never sees it. Do not write `room.puzzle.tiles` or
dispatch a `tile` event by hand. The tile cache rebuilds lazily: any number of `setTile` calls in
one step cost one scan of animated tiles and tile lights, at the next draw.

`room.act({ type: 'douse', group })` puts out every lit brazier of the group and moves nothing else
(`{ type: 'reset' }` resets everything). A latched door stays open and a solved room stays solved.
In puzzle-core it is `douseGroup(state, group) → events`, not a player action either.

#### puzzle-core (`src/world/puzzle-core.js`)

Pure, deterministic, DOM-free, imports nothing. The runtime and the level solver both use
it, so they cannot disagree. Imported as `import * as Puzzle from '.../puzzle-core.js'`.
It implements DESIGN 6.3 to 6.5 as amended in section 9.

```js
Tile = { VOID: 0, WALL: 1, FLOOR: 2, FLOOR2: 3, PIT: 4, WATER: 5, LAVA: 6, ICE: 7, BRIDGE: 8, PILLAR: 9 };
TILE_CHARS = { ' ': 0, '#': 1, '.': 2, ',': 3, o: 4, '~': 5, L: 6, i: 7, '=': 8, T: 9 };
TILE_NAMES = ['void', 'wall', 'floor', 'floor2', 'pit', 'water', 'lava', 'ice', 'bridge', 'pillar'];
(TILE_WALK[id], TILE_SHOT[id], TILE_BEAM[id], TILE_GAP[id]); // booleans. GAP = pit, water, lava
DEFAULT_LEGEND; // DESIGN 6.1 shorthands: B P G S F % M W C p n t R Y x
MIRROR = { '/': { e: 'n', n: 'e', w: 's', s: 'w' }, '\\': { e: 's', s: 'e', w: 'n', n: 'w' } };
BLINK_MAX_GAP = 3; // tiles
MAX_BEAM = 60; // tiles
MAX_PUZZLE_SHOT = 7; // tiles of path, the solver's limit
ACTION_TIME = { step: 0.25, push: 0.55, blink: 0.3, flip: 0.2, shoot: 0.35, wait: 0.25, reset: 0.5 };
```

State. Every field is listed; nothing else exists.

```js
state = {
  width,
  height,
  tiles, // Uint8Array(width*height), index = y*width + x. Changes when a block sinks or falls
  tiles0, // Uint8Array copy at creation, for reset
  objects, // array of records, fixed order and length for the life of the state (see below)
  solidAt, // Int16Array(width*height): index into objects of the solid object on the tile, or -1
  floorAt, // Int16Array(width*height): index of the plate, rune or reset on the tile, or -1
  groups, // string[] of group names, sorted
  signals, // Uint8Array(groups.length): 1 = signal ON
  external, // { key: bool } runtime-only inputs, e.g. 'enemies:A'. Null-prototype object
  beams, // [ { emitter, x0, y0, x1, y1 } ] straight segments in tile coords, for drawing
  player, // { x, y, x0, y0 } tiles. x0, y0 = the spawn the room was entered by; reset puts the hero back there
  relics, // { kindle, windstep, prism } booleans
  goal, // string[] of group names that must all be ON, or [] if the room has no puzzle
  solved, // bool. Once true the goal groups read ON forever. Reset still works and never clears it
  unstable, // bool. True when the last change did not settle within 8 passes (see `settle` below).
  // createState sets it for the entry state. A room that can make it true is a design error
  time, // seconds since creation or reset
};
```

Records in `objects` (`index` = place in the list, `x,y` = tile). Fields with a `0` suffix hold the initial
value for reset.

| `type`     | Fields                                                                                              |
| ---------- | --------------------------------------------------------------------------------------------------- |
| `block`    | `x, y, x0, y0, gone` (sunk or fallen)                                                               |
| `plate`    | `x, y, group, on`                                                                                   |
| `switch`   | `x, y, group, mode, time, on, on0, left` (seconds left when timed), `beamed`                        |
| `brazier`  | `x, y, group, order` (0 = none), `timed` (0 = none), `lit, lit0, left`                              |
| `bramble`  | `x, y, permanent, burned, burned0`                                                                  |
| `emitter`  | `x, y, dir, group` (or null), `on`                                                                  |
| `mirror`   | `x, y, orientation, orientation0, fixed`                                                            |
| `receptor` | `x, y, group, on`                                                                                   |
| `rune`     | `x, y, group, lit, lit0`                                                                            |
| `gate`     | `x, y, group, invert, open`                                                                         |
| `door`     | `x, y, lock, group` (when lock is `group:X`), `latch, open, open0`                                  |
| (all)      | every record also has `type`, `index` (its place in the list) and `key` (its persistence key, 3.14) |
| `reset`    | `x, y`                                                                                              |
| `static`   | `x, y, src` (the object type: chest, npc, torch, tablet, sign, waystone, pot, node), `solid`        |

Solidity, for walking, shots, beams and block pushes:

| Object                                                            | Solid to walking and blocks                                         | Shots                                       | Beams                 |
| ----------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------- | --------------------- |
| `block`                                                           | yes                                                                 | stop                                        | stop                  |
| `gate`, `door` when closed                                        | yes                                                                 | stop                                        | stop                  |
| `switch`                                                          | yes                                                                 | stop, and a hero shot activates it          | stop, and activate it |
| `brazier`                                                         | yes                                                                 | stop, and a hero shot with Kindle lights it | stop                  |
| `bramble` (not burned)                                            | yes                                                                 | stop, and a hero shot with Kindle burns it  | stop                  |
| `emitter`                                                         | yes                                                                 | stop                                        | stop                  |
| `mirror`                                                          | yes                                                                 | stop, or reflect a hero shot with Prism     | turn                  |
| `receptor`                                                        | yes                                                                 | stop                                        | stop, and activate it |
| `static` (chest, npc, torch, tablet, sign, waystone, pot, node)   | yes                                                                 | stop                                        | stop                  |
| `plate`, `rune`                                                   | no (a block may rest on them)                                       | pass                                        | pass                  |
| `reset`                                                           | no for walking, **yes for blocks** (a block may not enter its tile) | pass                                        | pass                  |
| open `gate` or `door`                                             | no                                                                  | pass                                        | pass                  |
| everything else (hazard, moth, trigger, exit, waves, boss, enemy) | no, not in puzzle-core                                              |                                             |                       |

Functions:

```js
parseRoom(definition) → { width, height, tiles, objects, errors }
        // Layout and legend → tiles plus one flat object list (layout-derived first, row by row, then definition.objects).
        // `errors` is a string list (bad row length, unknown char, object outside the room, two solids on a tile).
        // The runtime, the validator and the solver all start here.
createState(definition, options?) → state
        // options: { relics, spawn = 'default', solved = false, flags = {}, external = {} }
        // spawn: a name in definition.spawns. The hero starts on it and reset returns them to it (player.x0, y0).
        // flags: the room's saved object flags (5.3) as { '<objectKey>': true }. A door with `latch` or a `key`
        //        lock whose record `key` is in it starts open, and a permanent bramble starts burned, whether
        //        or not the room is solved. The solver proves a puzzle room from every such start.
        // Returns no events: read state.solved and state.unstable for the entry state.
cloneState(state) → state                // deep copy, independent
hashState(state) → string                // equal for equal play states. Covers every mutable field except `time`, which
                                         // no rule reads. Timer countdowns (`left`) are rounded to 0.25 s. Blocks count
                                         // as a set: which stone stands where is no difference. The first two characters
                                         // are the hero's tile and the rest is the room's configuration

// Mutators. Each returns an array of events (possibly empty) and leaves the state settled.
movePlayer(state, x, y) → events         // the player walked or blinked onto tile x,y: plates, runes, waiting gates
placePlayer(state, x, y) → events        // the player was put there (spawn, reset): plates only, runes do not toggle
tryPush(state, blockX, blockY, dir, occupied?) → events    // push the block at blockX,blockY. [] if not legal.
                                                    // occupied(x, y) → bool is the runtime's "an enemy is there" test
flipMirror(state, x, y) → events
shotHit(state, x, y, shot) → { result, dir, events }
        // A hero shot reached the solid object on tile x,y. shot = { dir, kindle, prism }.
        // result: 'stop' | 'reflect' (dir = new direction) | 'pass' (nothing solid there any more)
reset(state) → events                    // DESIGN reset as amended in 9. Works in a solved room too; the room stays solved
tick(state, dt) → events                 // timed switches and braziers
setExternal(state, key, on) → events     // runtime inputs: 'enemies', 'enemies:<group>', 'flag:<name>', 'key:<objectKey>'.
                                         // Door locks 'enemies', 'flag:NAME' and 'key' read them. The solver leaves them false
setStatic(state, x, y, solid) → events   // a static object appeared or went (a pot broke)
setTileAt(state, x, y, tile) → events    // the running game changes a tile. Not a player action: `apply`, `actions` and
                                         // the solver never see it; `tiles0` is untouched, so `reset` restores. One
                                         // {type:'tile', x, y, tile} event, then whatever settling causes. Bad input: []
douseGroup(state, group) → events        // every lit brazier of the group: lit = false, its timer cleared, one
                                         // {type:'brazier', index, lit:false} each, then settling (a latched door stays open,
                                         // a solved room stays solved). Not a player action. None lit: []
setRelics(state, relics) → events

// Queries. No side effects.
signal(state, group) → bool
walkable(state, x, y) → bool             // a player on foot may stand there
canPush(state, blockX, blockY, dir, occupied?) → bool
slideDest(state, x, y, dir) → { x, y }   // DESIGN 6.4: where a player who entered ice tile x,y moving dir comes to rest
blinkDest(state, x, y, dir) → { x, y } | null    // Windstep on the grid: 1 to BLINK_MAX_GAP gap tiles, then a walkable tile
traceShot(state, x, y, dir, maxTiles) → { path, hit }
        // A cardinal hero shot from tile x,y. path = [x,y,...] tiles crossed. hit = { x, y, index } or null.
        // Follows mirrors when state.relics.prism. Never bounces off a wall (rule below). Changes nothing.
traceBeam(state, emitterIndex) → { path, hit }

// The solver's interface. One action = one node expansion.
apply(state, action) → events | null     // null = not legal. Advances time by ACTION_TIME[action.type] via tick()
actions(state) → action[]                // every legal action from state.player
// action: {type:'step', dir}  walk one tile; if a block is there, push it instead (the player does not move);
//                             entering ice slides per 6.4
//         {type:'blink', dir}  needs relics.windstep
//         {type:'flip', x, y}  a mirror on one of the 4 neighboring tiles
//         {type:'shoot', dir}  cardinal, path at most MAX_PUZZLE_SHOT tiles
//         {type:'wait'}  {type:'reset'}
```

`settle` (internal, run by every mutator) repeats until nothing changes, at most 8 passes:
plates → beams from emitters that are on → receptors and beamed switches → signals →
emitters, gates, doors → solved. If it has not settled after 8 passes the state keeps
the eighth pass, `state.unstable` is true and the event `{type:'unstable'}` is returned; the
validator rejects any room that can produce it. To ask: read `state.unstable` after
`createState` (which returns no events) and after each `apply`. It is true exactly when
that call's events hold `unstable`, and it goes back to false when a later change settles.

Exact rules that DESIGN leaves open are in section 9. The ones every content area must know:

- A group's signal is ON when it has at least one input and all of them are active.
  Inputs: plates, receptors, switches, braziers, runes and `ext` keys `enemies:<group>`.
- Enemies do not press plates. Only the player and blocks do.
- A beam flips a `toggle` switch once, when it starts hitting it. It holds a `timed`
  switch on while it hits it, and for `time` seconds after.
- Timed braziers stop counting down while every brazier of their group is lit.
- A gate or door that should close while the player or a block stands in it stays open
  and closes when the tile is free.
- A door with a `group:X` lock and no `latch` follows the signal like a gate. Every other
  door stays open once opened, for the visit; with `latch` or a `key` lock, forever.
- A latch opened before the room is solved is saved (5.3), so a later visit starts
  unsolved with it open. `createState` builds that start from `options.flags`, and the
  solver proves each puzzle room from every such start.
- The solver never banks a shot off a wall. `traceShot` and `apply` do not model Prism's
  wall bounce (DESIGN 6.5), so every puzzle room must be solvable without one. In the
  running game the bounce is the projectile code's business; puzzle-core only applies
  what a shot does to the object it reaches (`shotHit`).

Events returned by mutators (bus name is `pz:` + `type`):

| `type`          | Fields                                                       |
| --------------- | ------------------------------------------------------------ |
| `block_move`    | `index, fromX, fromY, x, y, distance` (tiles moved), `slide` |
| `block_sink`    | `index, x, y, into` (`'water'` or `'lava'`)                  |
| `block_fall`    | `index, x, y`                                                |
| `tile`          | `x, y, tile` (a tile changed)                                |
| `plate`         | `index, on`                                                  |
| `switch`        | `index, on`                                                  |
| `timer`         | `index, left` (whole seconds left, once per second)          |
| `brazier`       | `index, lit`                                                 |
| `brazier_wrong` | `group`                                                      |
| `bramble`       | `index` (burned)                                             |
| `mirror`        | `index, orientation`                                         |
| `receptor`      | `index, on`                                                  |
| `rune`          | `index, lit`                                                 |
| `emitter`       | `index, on`                                                  |
| `beams`         | none (beam geometry changed; read `state.beams`)             |
| `gate`          | `index, open`                                                |
| `door`          | `index, open`                                                |
| `signal`        | `group, on`                                                  |
| `reset`         | none                                                         |
| `solved`        | none                                                         |
| `unstable`      | none (a design error, see above)                             |

Each event also carries `delay` (seconds): how long after the action it should be seen
and heard, so a gate opens when a sliding block arrives and not when it starts.
The kernel holds the bus event and the `onPuzzle` call back by that long.

### 3.16 World objects (`defineObject`, objects)

```js
defineObject('chest', {
  zone: false,                 // true for area objects (exit, trigger, waves, hazard): they get onEnter/onLeave
  init(worldObject, room) {},  // once, when the room is built. Read worldObject.params, set worldObject.state, .light, .shadow
  update(worldObject, room, dt) {},     // every play step
  draw(ctx, worldObject, alpha) {},     // sorted layer. Also drawDecal, drawGlow, drawOver (3.6)
  prompt(worldObject, room) → key | null,   // string key of the interact prompt ('prompt.open'), or null if not usable now
  interact(worldObject, room) {},       // E was pressed and this object is the focus
  onShot(worldObject, room, projectile) → 'stop' | 'pass' | 'reflect',   // non-puzzle objects only. Default: 'stop' if solid
  onSignal(worldObject, room, group, on) {},   // a group this object listens to changed (params.group, or params.lock 'group:X')
  onPuzzle(worldObject, room, event) {},       // a puzzle-core event for this object's record (animate, play a sound)
  onEnter(worldObject, room) {}, onLeave(worldObject, room) {},   // zone objects: the hero's center crossed the edge
  onRoomEvent?(worldObject, room, name) {},    // 'cleared' | 'solved' | 'reset' | 'sealed' | 'unsealed'
});
```

The instance:

```js
worldObject = {
  type,
  def,
  room,
  tileX,
  tileY,
  width,
  height, // tile position and size in tiles (1×1 unless a zone)
  x,
  y, // center in px
  params, // the object's params from the room data. Frozen. Do not change
  key, // persistence key (3.14 objectKey)
  record, // this object's puzzle-core record, or null. Read only
  state,
  elapsed, // seconds since the room was built
  data, // free for the definition
  shadow,
  light,
  sortBias,
  hidden,
};
```

Rules:

- Solidity is not declared here. It comes from the puzzle-core table in 3.15 and the
  object's type.
- For puzzle types (block, plate, switch, brazier, bramble, emitter, mirror, receptor,
  rune, gate, door, reset) the object is a **view**. All logic is in puzzle-core. The
  object draws from `worldObject.record`, animates in `onPuzzle`, and requests changes with `room.act`.
  Beams are drawn by the `emitter` object from `room.puzzle.beams`.
- Hero shots on puzzle objects are handled by the kernel (`room.act({type:'shot'})`). The
  object only reacts in `onPuzzle`.
- Interaction focus: among objects whose `prompt` returns a key and whose center is
  within 56 px of the hero, the nearest wins (ties: the one the hero faces). The kernel
  draws the prompt and calls `interact` on the `interact` action.
- A rest at a Waystone is one function, `restAt(room)` in `src/world/objects.js`, which the
  plain Waystone and the drawn one (`src/world/objects/waystone.js`) both call: full
  health, the room marked for fast travel and made the respawn point, `waystone:use`, then
  the save of kind `waystone`. Sound, effects and the screen are the caller's.
- Persistence: `room.saved(worldObject)` / `room.save(worldObject)` store one boolean per object. Moths,
  tablets, waystones and relics are stored by `Progress` and `Game`, not by flags.
- Text params (`sign.text`, `exit.requiresText`, `trigger.toast`) are resolved with
  `room.text(worldObject, field)`, which applies translation overrides (3.20).
- **Zones.** A zone object has `worldObject.inside` (the hero's center is in it), set before
  `def.update` every step. `onEnter` and `onLeave` are still told once. A `trigger` with `when` tests
  its condition while `inside` is true.
- **Plain views.** A room object whose type has no `defineObject` gets the kernel's plain view
  (`src/world/objects.js`) and is recorded in `__LF.missing` as `object:<type>`. Exits, waves,
  mirrors, the reset rune, key doors, chests, Waystones and signs work in a plain view, with
  prompts from `sys.prompt.*`. An enemy kind that is not registered is recorded and not spawned; a
  room where nothing could spawn counts as cleared.
- **The exit rule is always the kernel's.** `Objects.useExit` holds a sealed room and an exit whose
  `requires` flag is not set, so an object definition cannot skip either.

Types to implement (DESIGN 6.3): `exit door gate block plate switch brazier bramble
emitter mirror receptor rune reset hazard chest pot node npc tablet sign waystone torch
enemy waves trigger boss moth`. `enemy` and `boss` are spawn markers handled by the
kernel; they need no definition.

### 3.17 Enemies and AI helpers (`defineEnemy`, gameplay)

```js
defineEnemy('thornling', {
  hp: 30, dmg: 12,           // base health; contact (and default shot) damage, 10 to 25 per DESIGN 7
  speed: 100, r: 13, mass: 1,
  move: 'walk',              // 'walk' | 'fly' | 'ghost' | 'fixed'
  contact: true,             // touching the hero hurts
  shadow: 12, light: null,
  init(entity, room) {},     // set entity.state, create entity.data
  update(entity, room, dt) {},   // AI. Not called while stunned or spawning
  draw(ctx, entity, alpha) {},   // plus drawDecal, drawGlow, drawOver
  onHit(entity, info) → number,  // optional damage multiplier. 0 = blocked (shardback front, knight shield)
  onDeath(entity, room, info) {},   // optional extra (wisp burst). The kernel does the death effect, drops and XP
});
```

Health, damage and speed are tuned by gameplay inside DESIGN's ranges. XP and drops per kind
are in `ECONOMY` (levels).

```js
// src/game/ai.js    No allocation. `out` objects are yours
Behavior.setState(entity, name)                    // entity.state = name, entity.t = 0
Behavior.heroDistance(entity) → px                 Behavior.heroAngle(entity) → rad
Behavior.sees(entity, maxDistance = Infinity) → bool   // line of sight to the hero
Behavior.face(entity, angle, turnRate, dt)         // turn toward angle (turnRate rad/s, Infinity = snap)
Behavior.seek(entity, x, y, speed, dt) → arrived   // straight line with wall sliding
Behavior.chase(entity, speed, dt) → bool           // follow Pathfinding.heroField around walls. false if unreachable
Behavior.flee(entity, speed, dt)
Behavior.keepRange(entity, min, max, speed, dt)    // approach or back off to stay in the band, strafing a little
Behavior.wander(entity, speed, dt)                 // slow idle drift near its spawn point
Behavior.dashTo(entity, angle, speed, dt) → hitWall   // a committed charge or lunge in a fixed direction
Behavior.lead(shooter, shotSpeed) → rad            // aim angle that leads the hero's movement
Behavior.fire(shooter, angle, shotSpec) → projectile   // Projectiles.fire with team, src and position filled in
Behavior.fan(shooter, angle, count, spread, shotSpec)  // count shots across `spread` radians
Behavior.cooldown(entity, key, seconds) → bool     // true once every `seconds` seconds for this entity and key
```

Every attack that can hurt has a tell first: a wind-up pose plus a `Telegraph` for area
or line attacks (3.9). Enemy shots are slow enough to dodge (at most 320 px/s).

### 3.18 Bosses (`defineBoss`, bosses)

```js
defineBoss('briarmother', {
  nameKey: 'boss.briarmother.name', titleKey: 'boss.briarmother.title',
  bars: [1300],                // one entry per health bar. Colossus: [1200, 1400, 1600]
  phaseAt: [0.5],              // fractions of a bar at which the next phase starts (pips on the bar)
  r: 64, move: 'fixed',
  music: 'subboss',
  intro: 'cs_briarmother_intro', defeat: 'cs_briarmother_defeat',
  barCutscenes: [],            // colossus: [null, 'cs_colossus_phase2', 'cs_colossus_phase3'], played when that bar starts
  reward: { kindling: 'root', core: 1 },       // through Progress.grantLoot; colossus: {}
  init(boss, room) {}, update(boss, room, dt) {},
  draw(ctx, boss, alpha) {},   // plus drawDecal, drawGlow, drawOver
  onHit(boss, info) → number,  // damage multiplier: armor, shields, weak points
  onPhase(boss, room, phase) {},   // phase is 1-based and counts across bars
  onDeath(boss, room) {},
});

// src/game/boss.js
Boss.active                    // null or { kind, entity, definition, nameKey, hp, maxHp, bar, bars, phase, phases, pips, phaseAt, staggered }
Boss.part(boss, x, y, radius, options) → entity    // a hittable part (hand, anchor, vent, twin). Generic over its data.
        // options: { data (the part's own data, set before anything reads it), hp (own health) or share: true (damage goes
        // to the boss), multiplier = 1, onHit, onBreak, draw, move }
Boss.stagger(boss, seconds)    // opens a damage window: boss.staggered seconds, emits boss:stagger
Boss.motes(count)              // health motes on safe floor near the hero
Boss.clearShots()              // remove enemy projectiles (phase change, death)

// src/game/ring.js    The Ember Ring (room hg_ring). Wave data and rewards: ECONOMY.ring (4.7)
Ring.start(tier)               // 1..3. Seals the room, runs the tier's waves, pays the reward, sets ring.tier<N>
Ring.active                    // null or { tier, wave, waves }
Ring.unlocked(tier) → bool     // the tier's `requires` condition
```

Bosses share their draw hooks: `bossDrawHooks(decal, body, glowFn)` in `src/game/bosses/_draw.js`
returns `drawDecal`, `draw` and `drawGlow` for a `defineBoss` definition to spread in
last. There is no `drawOver` or `nameCard` there; the kernel's card cue draws the return-visit card.

The kernel runs the shared rules of DESIGN 8 so each boss gets them free:

| Moment                            | Kernel does                                                                                                                                                                                                                                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hero enters the arena, boss alive | Seals exits. First time: plays `intro` (letterbox, pan, name card, roar, shake), sets `boss.<kind>.seen`. Later: a 1 s name card (`Cue.run('card', name, title, 1)`: drawn over play, no letterbox, no mode change, gone with the room). Starts `music`. Emits `boss:intro`. |
| During the fight                  | Feeds `Boss.active` to the HUD health bar with phase pips. Checks telegraph times (3.9).                                                                                                                                                                                     |
| Phase change                      | Hit-stop 0.2 s, flash, `Camera.shake(0.6)`, `Boss.clearShots()`, 3 health motes, `boss_phase`, then `onPhase`. A new bar plays its `barCutscenes` entry first.                                                                                                               |
| Death                             | Hit-stop 0.5 s, slow motion 0.3× for 1.5 s, flashes, `boss_death`, dissolve, `onDeath`, `defeat` cutscene, rewards, `boss.<kind>.dead`, unseal, autosave.                                                                                                                    |
| Hero dies                         | Respawn at `Game.respawn` (the approach Waystone). The boss is at full health again.                                                                                                                                                                                         |
| Arena re-entered after victory    | No boss. The room is quiet.                                                                                                                                                                                                                                                  |

No attack may be unavoidable. Each fight must use its region's relic (DESIGN 8).

### 3.19 UI (`src/ui/ui.js`, `src/ui/widgets.js`; screens in the ui area)

Screens are retained-lite: each step the top screen rebuilds a small list of widgets in
`layout`; the kernel handles focus, mouse, gamepad and activation in the fixed step (so
headless tests can drive menus without rendering); `draw` paints.

```js
defineScreen('pause', {
  modal: true,               // input does not reach screens below or the game
  pause: true,               // play mode becomes 'menu' while open
  dim: 0.55,                 // darken what is underneath
  enter(ui, params) {}, exit(ui) {},
  layout(ui) {},             // every step while top-most: declare widgets (below)
  update(ui, dt) {},         // optional non-widget logic
  draw(ctx, ui) {},          // background art, then ui.drawWidgets(ctx), then anything on top
  back(ui) {},               // the cancel action. Default: UI.close()
});

UI.open(id, params?)         UI.close(id?)        UI.isOpen(id) → bool      UI.top → id | null
UI.toast(text, options?)     // options: { icon, duration = 2.5, sfx = 'ui_toast', kind, now, hold }. `text` is already translated (see "Toasts" below)
UI.confirm(text, onYes, onNo?)       // standard yes/no dialog
UI.banner(text, kind)        // persistent top-of-screen notice. kind: 'warn' | 'info'. Used for save problems

// Widget declarations, valid inside layout(ui). ids are unique per screen. All sizes in view px.
ui.label(id, x, y, text, style?)
ui.button(id, x, y, width, height, text, onPress, options?)  // options: { disabled, icon, subtitle (second line), hint }
ui.toggle(id, x, y, width, height, text, value, onChange)
ui.slider(id, x, y, width, height, text, value, min, max, step, onChange)
ui.choice(id, x, y, width, height, text, options, index, onChange)   // left/right cycles through options
ui.tabs(id, x, y, width, height, labels, index, onChange)    // also bound to tabPrev / tabNext
ui.list(id, x, y, width, height, rows, index, onSelect, options?)   // options: { rowHeight = 34, drawRow(ctx, row, x, y, width, height, focused) }
ui.textInput(id, x, y, width, height, value, maxLen, characterPattern, onChange)   // canvas-drawn. Sets the 'text' input context while focused
ui.custom(id, x, y, width, height, options)                  // options: { focusable, onPress, draw(ctx, item, focused) }
ui.focus(id)                 ui.focused → id     // a widget that is declared now takes the focus at once; an id not declared yet
                             // (asked in enter(), or for a widget the next layout adds) is kept until the end of the next
                             // layout pass, which applies it or drops it. ui.edit(id) follows the same rule. Asked inside
                             // layout, the pass is the one running
ui.drawWidgets(ctx)          // draws every declared widget with the skin

// Drawing helpers (src/ui/widgets.js), usable in any screen's draw
Widgets.panel(ctx, x, y, width, height, kind = 'parchment')   // 'parchment' | 'dark' | 'brass' | 'tooltip'
Widgets.title(ctx, text, x, y, width)               Widgets.divider(ctx, x, y, width)
Widgets.bar(ctx, x, y, width, height, fraction, color, options?)   // options: { back, pips: [fractions], ghost (delayed damage fraction) }
Widgets.icon(ctx, name, x, y, size)                 // sprite 'icon:<name>'
Widgets.keyHint(ctx, action, x, y, label?)          // "[E] Open", following Input.device and Options.keyHints
Widgets.keyHintWidth(action, label?) → px           // the width keyHint draws, without drawing, to lay a row of hints out first
Widgets.cost(ctx, cost, x, y) → px                   // resource icons with have/need coloring; returns the width it drew
Widgets.costWidth(cost, measure?) → px                // that width, without drawing: 0 for no cost, and only the entries Widgets.cost draws (an amount that is a number above 0) count; measure is TextDraw.measure unless a test passes a stand-in

defineSkin({                 // gfx: how widgets look. The kernel ships a flat default
  panel(ctx, x, y, width, height, kind), button(ctx, item, focused, pressed), toggle(...), slider(...),
  choice(...), tabs(...), listRow(...), textInput(...), focusRing(ctx, x, y, width, height, time),
});
```

**Toasts.** News that is up when a modal screen opens waits: it is not drawn, its clock stands
still, and it comes back with its full time when no modal screen is open. A toast raised while a
modal screen is open shows at once: the game stands still under every modal screen, so it is
that screen's own answer to the player (an export, an erase, a save). `UI.toast(text, { hold:
true })` makes such a toast wait like news. A warning (`kind: 'warn'`, the "saving did not work"
line) or `{ now: true }` always shows at once. At most four show and four wait (`TOAST_MAX`). News
still waiting when the game is left (`room:leave` with `to: ''`: quit to the title, or another save
loaded) is dropped.

**No toast over a title.** `Widgets.title` notes where it drew (`Widgets.titleTop`, reset by every
`UI.draw`). While a modal screen is open the toasts go above the highest title when they all fit
there, else to the bottom of the view, over the key line. A screen that paints a title without
`Widgets.title` lowers `Widgets.titleTop` itself in its `draw`. The banner is 28 px high; while a
modal screen has drawn a title that starts above 28 (the journal at 16, the create screen at 18),
the strip ends 4 px under the title's top and is never thinner than 20, so it does not reach the
letters (test: "the banner never reaches the letters of a modal screen's title",
`tests/unit/kernel.ui-toasts.test.mjs`).

`UI.snapshot()` (3.23) lists `toasts` (the ones that show), `toastY` (the top of each as last drawn,
34 px high, -1 before a draw), `held` (the ones that wait) and `bannerH` (the banner's height as
last drawn, 0 without one).

**Title music.** The `audio.update` cue asks for the `title` track when the scene is `title`, no
track is current, sound is unlocked and the build has the title score. So the first key or click
starts it, no file is asked for before that, and a build without the score stays silent.
`Play.quitToTitle` asks for it itself.

The title scene shows the `title` screen when the UI kernel and that screen are in the build;
otherwise a plain title starts a new game on Enter.

**One voice for one piece of news.** When a kernel event already has a listener that tells the
player (the HUD's line for `codex:unlock`), the object that caused it stays quiet. A tablet read
for the first time shows the HUD's "Written in the journal" line only; read again, or in a build
where nothing listens for the unlock, it shows its own "Tablet: ..." line (test:
`tests/e2e/kernel.tablet.mjs`).

**Entries that come together.** Meeting Maren unlocks five codex entries in one step, and starts a task at the
same moment. The HUD tells one entry that comes alone at once, in the same line as always (`ui.toast.codex`).
Further entries wait and are told 1.5 seconds apart (`CODEX_GAP` in `src/ui/screens/hud.js`), each in its own
line, in the order they came, and only while the game is in play (`Play.mode` is `'playing'`; under a modal
screen the HUD is not stepped, so the gap waits too). At that spacing the new task and at most three entries
show together, so none is pushed out of the four toasts the UI keeps (`TOAST_MAX`). A new game or a loaded one
drops the entries still waiting, and so does leaving the play scene: they are already in the journal, and only the line
is skipped (test: `tests/unit/ui.hud.test.mjs`).

Screen ids (fixed, so any content area can open them):

| Id         | Purpose                                                                                                                                                                                                                                                                                                                        | Opens from                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| `title`    | Continue, New Game, Load Game, Import, Options                                                                                                                                                                                                                                                                                 | title scene                                            |
| `slots`    | Three slot summaries; pick, load, erase, export, import. Shows the states of 3.22: "Saved by a newer version (build X)" (locked), "Damaged" (export raw, erase), "Recover erased save", "Export pre-update save". Replacing a slot in use asks first with Export first / Replace / Cancel. The debug build shows "DEBUG SAVES" | title, pause                                           |
| `create`   | Name, class, 4 points, boon, looks, live preview                                                                                                                                                                                                                                                                               | slots                                                  |
| `options`  | All options of 7.5                                                                                                                                                                                                                                                                                                             | title, pause                                           |
| `hud`      | Health, aether, dash charges, skill, resources, boss bar, quest tracker, hint key. A small "Not saved" marker while `Save.health` is not `ok`                                                                                                                                                                                  | always in play, not modal                              |
| `pause`    | Resume, Save, Export (with "Last exported: `<time>`" or "Never exported"), Options, Hint, Reset puzzle, Return to Waystone, Quit. While saving is not working, Quit asks "Your progress since `<time>` is only in this window. Export now?"                                                                                    | `pause` action                                         |
| `journal`  | Tabs: character, gear, quests, codex, map, shown as Warden, Gear, Tasks, Notes, Map. `params.tab` selects                                                                                                                                                                                                                      | `journal` action                                       |
| `talent`   | Pick one of two                                                                                                                                                                                                                                                                                                                | level 3, 6, 9, 12                                      |
| `smith`    | Gear upgrades at Brannoch                                                                                                                                                                                                                                                                                                      | dialogue choice, `UI.open`                             |
| `board`    | Bounties                                                                                                                                                                                                                                                                                                                       | a `sign` with `opens: 'board'`, or dialogue `'@board'` |
| `waystone` | Rest, fast travel list                                                                                                                                                                                                                                                                                                         | waystone object                                        |
| `ring`     | Ember Ring tier select and result. Starts `Ring.start(tier)`                                                                                                                                                                                                                                                                   | a `sign` with `opens: 'ring'`, or dialogue `'@ring'`   |
| `dialogue` | The dialogue box; draws `Dialogue.view`                                                                                                                                                                                                                                                                                        | `Dialogue`                                             |
| `hint`     | Shows revealed hints, offers the next                                                                                                                                                                                                                                                                                          | `hint` action, pause                                   |
| `death`    | "The flame gutters..." then respawn                                                                                                                                                                                                                                                                                            | `death` mode                                           |
| `saveinfo` | Explains a storage problem and offers Export                                                                                                                                                                                                                                                                                   | save failure                                           |
| `credits`  | Scrolling credits over `credits_bg`                                                                                                                                                                                                                                                                                            | `cs_credits`                                           |

### 3.20 Strings (`src/core/strings.js`)

```js
defineStrings(lang, map)         // lang 'en'. Keys are dotted lowercase. A duplicate key throws
translate(key, values?) → string   // lookup in the current language, then 'en'. Missing: returns '[' + key + ']' and records it
format(template, values?) → string   // replaces {name} and {class} from the hero, and any {x} from values. Unknown tokens stay as typed
Strings.lang                     // 'en'
Strings.resolve(key, fallback) → string      // translation override for inline text (below)
```

Every player-facing string is in the keyed table. There are two ways in:

1. **Keyed strings**: `defineStrings('en', { 'ui.pause.resume': 'Resume' })` in your
   area's file under `src/story/strings/`.
2. **Inline English with a derived key**: dialogue lines, cutscene captions, and room
   text (`name`, `hints`, sign text, `requiresText`, toasts) are written in place, as
   DESIGN 6.2 shows. Each has a fixed derived key, and a translation supplies that key
   with `defineStrings('<lang>', {...})`. The English text in the data is the default.

| Inline text                         | Derived key                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| Dialogue line                       | `dlg.<dialogueId>.<lineIndex>`, choices `dlg.<dialogueId>.<lineIndex>.c<choiceIndex>` |
| Cutscene caption, title, panel line | `cs.<cutsceneId>.<stepIndex>` and `.s` (subtitle), `.<lineIndex>` for panel lines     |
| Room name, hint                     | `room.<roomId>.name`, `room.<roomId>.hint.<0..2>`                                     |
| Object text                         | `room.<roomId>.<type>.<x>.<y>.<field>`                                                |
| Codex entry                         | `codex.<id>.title`, `codex.<id>.body`                                                 |

Key prefixes and their owners:

| Prefix                                                                                               | Owner                       | Examples                                        |
| ---------------------------------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------- |
| `ui.` `prompt.` `opt.`                                                                               | ui                          | `ui.title.continue`, `prompt.open`, `opt.shake` |
| `sys.`                                                                                               | kernel                      | `sys.exit.locked`, `sys.storage.use_export`     |
| `class.` `skill.` `talent.` `boon.` `attr.` `enemy.`                                                 | gameplay (wording by story) | `class.emberwright.name`, `enemy.boar.name`     |
| `boss.`                                                                                              | bosses (wording by story)   | `boss.colossus.name`                            |
| `item.` `gear.` `res.` `relic.` `kindling.` `region.` `name.` `quest.` `bounty.` `codex.` `credits.` | story                       | `name.maren`, `quest.q_root.title`              |
| `obj.`                                                                                               | objects                     | `obj.waystone.rested`                           |
| `lv.`                                                                                                | levels                      | `lv.ring.tier`                                  |

Text tokens: `{name}` (hero name), `{class}` (class display name), `*emphasis*`. A
dialogue or caption line is at most 140 characters. `format` output is only ever passed to
`TextDraw.draw` / `TextDraw.rich`.

`format` makes one pass over the template. Text it inserts is never scanned again for
tokens or `*emphasis*`. A token is looked up as an own property of `values`.

### 3.21 Dialogue and cutscene runners

```js
// src/game/dialogue.js
Dialogue.start(id, options?)     // options: { onEnd(), npc }. Enters 'dialogue' mode (the music module ducks on `dialogue:start`, 3.10)
Dialogue.talk(npcId)             // picks the first NPC_TALK rule whose `when` is true, then start()
Dialogue.active → bool
Dialogue.view                    // for the `dialogue` screen: { speakerKey, speakerId, text, shown (chars), done,
                                 //                               choices: [text] | null, choiceIndex }
Dialogue.advance()               // finish the typewriter, or go to the next line
Dialogue.choose(index)
Dialogue.applySets(id)           // kernel: set every `set` flag of a choice-free dialogue (used when skipping)
Dialogue.abort()                 // kernel: end it at once, without onEnd (a skip; the room or the play scene is left)
Dialogue.snapshot()              // tests and the debug API: { active, id, index, npc, speakerId, speaker, text, shown, done, choices, choiceIndex }
```

Typewriter speed follows `Options.textSpeed` (30 / 45 / 70 characters per second, or
instant). A line's `set` flags are applied when the line is first shown. A `choice`
option is `{ text, to, set? }`; `to` is a dialogue id or `null` to end. Special `to` values:
`'@smith'`, `'@board'`, `'@ring'` open that screen after the dialogue ends.

As built: the runner opens and closes the `dialogue` screen, which draws `Dialogue.view`.
`speakerKey` is a string key (`name.maren`; `name.hero` is `{name}`) or `''` for no name
plate (the narrator); draw it with `translate()`. `choices` is `null` until the line has finished
typing. Keys (context `dialogue`): `confirm` finishes the typing, then goes on or takes the
highlighted choice; `up` / `down` move the highlight; `cancel` only finishes the typing. A
`pause: true` screen on top freezes the dialogue. `onEnd` runs once, after the last
dialogue of a chain; an unknown id runs it at once. `talk()` also sets flag `talk.<npcId>`.

```js
// src/game/cutscene.js
Cutscene.play(id, options?) → bool   // options: { onEnd(), once }. Enters 'cutscene' mode. Sets flag cs.<id> when it ends.
                                 // false: it will not play (not in the build, or `once` and already seen); onEnd has run
Cutscene.active → id | null
Cutscene.skip()                  // also bound to the `skip` action, held for 0.8 s
Cutscene.card(title, subtitle, duration) → bool   // a name card over play: no cutscene, no mode change, input untouched. Cleared
                                 // on leaving the room. false while a cutscene plays. The spine reaches it as
                                 // Cue.run('card', title, subtitle, duration)
Cutscene.actor(id) → entity | null   // an actor spawned by the running cutscene, or left in the room with `keep`
Cutscene.snapshot()              // tests and the debug API: { active, step, steps, queued, caption, title, sub, panel, hold, actors }
```

**Skip rule.** Skipping must leave the game exactly as watching would. The runner
guarantees it this way: every step type is either _presentation_ (no lasting effect) or
_state_. On skip the runner runs the state part of every remaining step at once and drops
the presentation. Then both paths share one ending: letterbox off, camera unlocked and
snapped to the hero, time scale 1, `Post.reset()`, actors without `keep: true` removed,
flag `cs.<id>` set, `onEnd` called.

| Step                                                                | State part (always happens)                                          | Presentation part (skippable) |
| ------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------- |
| `flag`                                                              | sets the flag                                                        | none                          |
| `say`                                                               | sets the dialogue's `set` flags (the dialogue must have no `choice`) | the lines                     |
| `music`                                                             | the track is the current track at the end                            | the fade timing               |
| `actor`                                                             | final position, or removal                                           | the walk                      |
| `letterbox wait camera caption title shake flash sfx fade fx panel` | none                                                                 | all of it                     |

A unit test in the kernel plays every registered cutscene twice (watched and skipped)
from the same state and compares `Game` and the actor list. As built
(`tests/unit/kernel.story-data.test.mjs`): each cutscene is reached the way the game
reaches it, watched, then skipped at the start of every step, dialogue line and caption
and just after; `Game`, the music, the actors, the camera, the mode, the open screens and the
game's random numbers must be equal, at the end and 90 steps later.

**Who plays a cutscene.** The runner plays what it is asked for, through
`Cutscene.play(id, options)` or, from the spine, `Cue.run('cutscene', id, done)`. It starts
none by itself, with the one exception in the last row.

| Cutscene                                                                                       | Played by                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cs_intro`, then `cs_arrival`                                                                  | The new-game flow (the `create` screen; the `title` seed shows it): `State.newGame`, `Play.start()`, then `Cutscene.play('cs_intro', { onEnd() { Cutscene.play('cs_arrival'); } })`              |
| `cs_relic_*`, `cs_hollow_open`                                                                 | A `trigger` object of the room, for example `{ type: 'trigger', once: true, when: 'relic:kindle', cutscene: 'cs_relic_kindle' }` round the relic's chest. Taking a relic plays nothing by itself |
| `cs_<boss>_intro`, `cs_colossus_phase2`, `cs_colossus_phase3`, `cs_<boss>_defeat`, `cs_ending` | `Boss` (3.18): `intro`, `barCutscenes`, `defeat`                                                                                                                                                 |
| `cs_credits`                                                                                   | The runner, straight after `cs_ending` has ended and its `onEnd` (the boss's rewards and the autosave) has run. When the credits end the game goes on in the room                                |

**The credits.** The lines are the panel lines of `cs_credits` (one source:
`src/story/_credits.js`). When the build has a `credits` screen the runner opens it with
`{ lines: [{ text, at }], duration }` (the translated lines, and seconds from the start), draws no
captions itself, and closes the screen when the cutscene ends or is skipped. Without that
screen the lines show as captions.

**Requests.** One cutscene runs at a time. A request made meanwhile waits its turn (at
most 4; one more is dropped, and its `onEnd` runs). `once: true` does nothing when flag
`cs.<id>` is set or the same id is running or waiting. `onEnd` always runs: at the end,
watched or skipped, or at once for a request that will not play. Flag `cs.<id>` exists
only for the ids in `CUTSCENE_IDS`. A cutscene whose room is left (a load from the pause
menu) or whose scene ends (quit to title) is dropped, with nothing of it applied and no
`onEnd`; the same holds for a dialogue.

**Targets.** `'boss'` is the living boss (`Boss.active.entity`). In a defeat scene the boss
is already gone, so there `'boss'` is the place where this room's boss was last seen (the
runner notes it every step and forgets it when the room is left). In a room that never
had a boss the hero is used and an error is logged. `'obj:<objectId>'` is
`Play.room.find(objectId)`: the object needs that `id` in the room that hosts the
cutscene (`great_lantern`, `maren` and `hollow_door` in `hg_01`). When the room has no such
object, the hero is used and the fallback is recorded once in `__LF.missing` as
`target:<cutscene id>:obj:<id>`. That is not an error: the object's room or content set may
simply not be in the build (`cs_arrival` points at the Great Lantern, which a `kernel,story,ui`
build does not have). A build of all content still fails loudly, three ways: the story
validator checks every `obj:` target against the room that plays the cutscene, from the files;
the smoke stage fails on any entry in `__LF.missing`; and `tools/e2e.mjs` fails a scenario that
left a `target:` entry (it looks after every `evaluate()` call, so a page reload does not hide
one). The e2e runner reads the build's `BUILD.txt` to know whether the build holds every set;
`--partial` says so by hand, and the gate passes it for a partial `--content`. `boss` with no boss
and `actor:<id>` with no such actor are the script's own fault in any build and stay errors. `'actor:<id>'` is an
actor of this cutscene, or one an earlier cutscene left in the room with `keep`. A camera
move is held inside the room, by the follow camera's rule for the zoom asked.

**Keys and drawing.** Context `cutscene`: `skip` held for 0.8 s skips; a tap leaves a
panel early (never the credits); `pause` opens the pause menu, which freezes the
cutscene. While a `say` step runs the dialogue has the keys, and `confirm` held for 0.8 s
skips the cutscene. The runner draws through a screen of its own, `cutscene` (not in the
registry; above the HUD, below the dialogue box and the menus): paintings, captions, the
name card and the skip mark. Captions sit in the lower letterbox bar.

### 3.22 Save, load and the Platform seams

```js
// src/game/save.js
Save.health → 'ok' | 'session'
        // ok: the last write reached persistent storage and read back equal.
        // session: storage is missing, full or refused. The game runs on G in memory and nothing counts as saved.
        //   A store that can be read but not written (full) still shows its saved slots.
Save.unsaved → bool
        // true from a write that was refused for any reason (`corrupt`, `too_big`, `locked`, `storage`) until the
        // next verified write, a load or a New Game. `health` changes only on reason `storage`; this covers the rest.
Save.summaries() → [ s0, s1, s2 ]            // one of, per slot:
        //   null                                         empty
        //   { name, heroClass, level, regionId, roomName, playTime, savedAt, kind, pre }     a save. pre: a pre-update copy exists
        //   { erased: true }                             empty, but the backup still holds a save ("Recover erased save")
        //   { locked: 'newer_version', build }           saved by a newer build. Cannot be loaded or written
        //   { damaged: reason }                          main and backup both unreadable
Save.write(slot, kind) → bool                // 'auto' | 'manual' | 'waystone'. true only for a verified persistent write
Save.load(slot) → { ok: true, restored, fixes, savedAt } | { ok: false, reason }      // fills G on success
Save.erase(slot) → bool                      // copies a good main copy to the backup (write step 4's rule), then removes the
        // main copy; the backup stays until the slot is next written. A second erase removes the backup.
Save.recover(slot) → bool                    // puts the backup back as the main copy, through the normal write path: the erased game
Save.exportSlot(slot, which = 'save')        // 'save' | 'damaged' (both raw texts, untouched) | 'pre' (pre-update copy)
        // 'live': the game in play as it stands now, not what the slot holds. For Export after a save that failed.
        // The text is what the write path would store, repaired first if the pre-write check would refuse it, with
        // the `check` field like any export; it imports with no repair. Counts as an export of that slot.
Save.NAME_MAX → 14      Save.nameOk(name) → bool
        // The one rule for a hero's name: 1 to 14 of A-Z a-z 0-9 space hyphen, no space at either end.
        // `State.newGame` (after trimming), `Save.sanitize` and the creation screen's name field all ask this.
Save.LIMITS → { time, deaths, kills, hubVisits, ringWins, roomCount, questCount }     // the counter caps of 5.2
Save.importSlot(slot, done)                  // file picker → parse → confirm → write. done({ok, reason?, fixes?})
Save.lastExport(slot) → ms | 0               // from lf1.meta
Save.lastExportPlay(slot) → s | 0            // play time (G.tally.time) of the game that last export held; 0 with no export
// Pure, DOM-free parts (unit-tested, usable from Node, and where faults are injected):
Save.serialize(state) → string
Save.liveTextWith(state) → { kind: 'save', text } | null        // the 'live' export, DOM-free
Save.parse(text) → { ok: true, save, fixes, v } | { ok: false, reason, build? }
Save.migrate(raw) → raw                      // v(n) → v(n+1) steps, in order (5.2)
Save.sanitize(raw) → { save, fixes }         // whitelist rebuild, 5.2
Save.writeWith(store, slot, state, kind) → { ok: true } | { ok: false, reason }
Save.loadWith(store, slot) → { ok: true, save, restored, fixes, v } | { ok: false, reason, build? }
// `store` has get(key), set(key, text) → bool, remove(key). Save.write and Save.load call these with Platform.storage.
// reason: 'too_big' | 'not_json' | 'not_save' | 'newer_version' | 'corrupt' | 'storage' | 'locked' | 'canceled'
// Save.toState(save) is the state without its slot (Omit<GameState, 'slot'>); Save.load gives it the slot it is loaded into.
```

**Write path, every save, in this order.**

1. `text = Save.serialize(state)`.
2. Pre-write check: `Save.parse(text)` must return `ok` with zero fixes, and the text must
   be at most 65,536 characters. If not: write nothing, `Log.error`, `save:fail` with
   reason `corrupt` or `too_big`. Both stored copies stay as they are. So that play alone can
   never bring a game to this refusal, the wiring settles the state before every write
   (below): the counters that play only raises stop at `Save.LIMITS`, and the hero's health
   and aether are held inside their computed maximum.
3. If the slot's main or backup copy parses as `newer_version`, refuse: write nothing,
   reason `locked`.
4. Read the main copy. Only if it parses `ok` at the current version and differs from the
   backup, copy it to the backup key and read the backup back. If that copy fails, stop:
   the main copy is still good. A damaged or newer main copy is never copied to the backup.
5. If the save that was loaded into this slot had a lower `v` than the current one, and
   the pre-update key does not already hold a text of that same older `v`, copy the
   original stored text to the pre-update key first.
6. Write the main copy. Read it back. Compare.
7. If the compare fails: `save:fail`, health becomes `session`. The backup still holds the
   previous good save.

At every moment of this sequence one good copy is untouched. Unit tests make the store
fail or stop at each step and then load: the slot must give the old save or the new one,
never neither and never a damaged one.

**Load path.**

- Main copy parses: load it.
- Main copy is `newer_version`: **do not try the backup.** The slot is locked. Nothing in
  it is changed. The same holds if the main copy is damaged and the backup is
  `newer_version`.
- Main copy damaged, backup parses: load the backup, `restored: true`, and show a notice
  that stays until dismissed: "Your last save was damaged. Loaded the save from `<time>`
  instead." The next save writes the main copy normally.
- Both damaged: the slot shows "Damaged" with the reason. Export writes both raw texts
  into one file, untouched by `sanitize`. Erase needs a confirm.
- No automatic write ever goes to a damaged or locked slot. Continue skips such a slot
  and picks the newest good one by `savedAt` (also when `lf1.meta` is damaged). Autosave
  writes only to the slot being played.
- A damaged `lf1.options` or `lf1.meta` falls back to defaults and is rewritten. It never
  blocks boot.
- A slot is never silently deleted.

**The wiring (`src/game/savewire.js`).** `save.js` imports nothing from the game layer.
`installSave()`, which `main.js` calls before the other kernels (1.5), hands it the state, the
formulas and the flag set through `Save.configure`, calls `Save.init()`, and binds two cues
(3.4): `save` (`Play.save(kind)` → `Save.write(Game.slot, kind)`, answering false when no game is
in play) and `save.begin` (`State.newGame` → `Save.begin(slot)`).

- **The state is settled before every write.** `getState` copies the hero in (`Hero.toState()`),
  then stops the counters that play only raises at `Save.LIMITS` (`tally.time`, `tally.deaths`,
  `tally.kills`, `hubVisits`, `ring.wins`, each room's `c` and `n`, each quest's `n`) and holds
  `hero.hp` in 1..max and `hero.aether` in 0..max. Without this a long game would reach a value the
  pre-write check refuses and could never be saved again. With no game in play `getState`
  answers null. Every save, whoever asks (the play scene, the boss runner, the Ember Ring, a
  screen), goes through the `save` cue, so the hero is always copied in first.
- **The page-hide handler** is one line: if the mode under any menus is `playing`,
  `Play.canAutosave()` and `Save.dirty()`, then `Play.save('auto')`, inside `try`.
- **The close warning** (`Platform.window.warnOnClose`) is set again after every save result,
  load, New Game and scene change.
- **The autosave points the wiring owns** are in 5.3. On `boss:dead` the wiring sets `Game.pos` to
  the arena (5.3).
- **Import asks through the UI's `confirm` screen** (`sys.import.confirm`, `sys.import.replace`);
  in a build without the UI an import is refused, not written unasked.
- Proved in a browser by `tests/e2e/kernel.save.mjs`: an autosave on arrival, the page reloaded, the
  slot loaded with no repairs and play resumed; then every file of the hostile corpus
  (`tests/unit/fixtures/hostile/`, 163 files; `ls tests/unit/fixtures/hostile | wc -l`) through
  real storage and the real load path, where 93 load and 70 are refused, as
  `tests/unit/fixtures/hostile-expected.json` records. The scenario does not use the real file
  picker (`tests/e2e/kernel.files.mjs` does), and no automated test has run it in Safari.

**When storage does not work** (missing, full, refused, private mode).

- `Platform.storage.set` returns true only when the text reached persistent storage and
  read back equal. With the in-memory fallback in use it keeps the text in memory and
  returns false. A write that throws (quota, security error) is caught in
  `storage-local.js`, returns false, and leaves both existing copies as they were.
- **The boot check reads before it tests a write** (`Platform.storage.check()`). If the
  store can be read but refuses a new write (it is full, or writes are not allowed), the
  mode is `session` and the saves already in the store stay visible: the slots screen,
  Continue and Load read them. New texts and removals go to an in-memory overlay for the
  tab (`set` returns false), the game reads its own changes back from it, and nothing
  stored is changed or removed. If the reads throw too (the browser forbids storage), the
  in-memory map is all there is. When a later check finds writes working again, the
  overlay is dropped and the stored texts are read again. Proved by
  `tests/unit/kernel.storage.full.test.mjs`. The write test is a probe of the meta
  record: it writes the record with one more character (a trailing space, or `{}` when
  there is no record), reads it back, and puts the original back. Only when the probe
  read back equal and the original is back is the mode `ok`; a full store reads as
  `session`. In `ok` mode the boot check then makes the one-time copy of the keys that
  builds from before the rename stored (below); if that copy cannot be made, the mode is
  `session`. In `session` mode, while that copy is still due, the old saves are held in
  memory for the tab, so a player whose store refuses writes still sees them. `Save.init` runs the check at boot (`main.js` does not run it a second time). A probe that was not taken back
  (a tab closed between the write and the removal, two tabs probing at once, or a store that refuses removals) leaves a meta record that is only `{}`
  (or that text with the check's trailing space). The one-time copy does not count that record as something this build stored, so it does not stop the copy;
  the game's own meta record always holds its fields. A store that refuses removals reads `session` at that check, and the next boot makes the copy.
- `Save.erase` returns false and emits `save:fail` with reason `storage` while writes do
  not last (health is `session` and the store still refuses them). Nothing is removed
  then, so the slot stays as it was.
- `Save.write` then returns false, keeps `Game` in memory, and emits `save:fail` with reason
  `storage` once per session.
- The game never deletes or shrinks any stored key to make room, its own or another
  page's.
- While health is not `ok`: a banner stays ("Saving isn't working in this browser. Use
  Export in the pause menu to keep your progress."), the HUD shows "Not saved", Quit asks
  before leaving (3.19), and `Platform.window.warnOnClose(true)` asks the browser to
  confirm closing the tab. `warnOnClose(true)` adds one `beforeunload` listener in
  `window-web.js`; `warnOnClose(false)` removes it. It is attached only while a game is
  in play and nothing counts as saved: health is not `ok`, or the last write was refused
  for any reason (`Save.unsaved`; the HUD shows "Not saved" for that too). The handler calls `event.preventDefault()` and sets
  `event.returnValue = true`, and does nothing else: no storage write, no game code, no
  text of ours.
- Every later autosave tries the real store again. On the first success health returns to
  `ok`, the banner and marker go, `save:ok` is emitted and a toast says "Saving works
  again".

**Guards on a slot in use.** New Game, Import and Erase over a slot that holds a game ask
first, naming what will be replaced ("Replace `<hero name>`, level N, saved `<time>`?") with
Export first, Replace, Cancel. Import offers empty slots first, shows the number of
repairs and the `check` warning before it writes, and writes `Save.serialize(result.save)`,
never the file's own text. Erase first copies the main copy to the backup under write
step 4's rule (only if it parses at the current version and differs from the backup; never
over a backup saved by a newer build), then removes the main copy; if the copy is not kept,
nothing is removed. After Erase the slots screen offers "Recover erased save" while the
backup still parses, and Recover gives back exactly the game that was erased.

**Export reminders.** `lf1.meta` keeps the time of each slot's last export and the play
time of the game that export held (numbers only). The pause menu shows the time. For the
slot in play, an export counts only when the file holds the game in play: `'live'`, or a
stored copy of the same game (same hero and class, not ahead in play time); a stored
copy of another game counts for nothing (`Save.exportRecord`). Every Export
button for the slot in play (pause, the storage notice, the slot picker, "Export first")
sends the game in play (`'live'`) while its last save did not work. A non-blocking toast, "A good moment to export a backup
(Pause, then Export)", appears after the first save in a new browser, after each sub-boss
defeat, on reaching the Hollow door, and at any save after more than 2 hours of play since
the slot's last export (or, with none, since the game began). Play is `Game.tally.time`, which
runs only while the game is played: a game left open and paused does not count. At most once per event, never during combat or a cutscene, and
not while the banner above is showing. `Options.backupReminders` turns the toasts off.
Not yet built: if the Mac check shows that Safari loses `file://` storage on quit, the
title screen in Safari will say so and point to Export.

**Storage keys.** Release build prefix `lf1.`; debug build prefix `lf1d.` (set from
`DEBUG` in `storage-local.js` only), so a test or debug session never touches a player's
saves in the same browser profile. Builds from before the game was renamed (1.0.0 and
earlier) stored under two other prefixes, `LEGACY_PREFIX` and `LEGACY_DEBUG_PREFIX` in
`storage-local.js`, each one constant with a comment that says which builds wrote it.
Nothing writes under them.

| Key                                | Holds                                                                                                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<p>slot0`, `<p>slot1`, `<p>slot2` | The main copy of each slot                                                                                                                                                            |
| `<p>slot0.bak` (and 1, 2)          | The previous good save of that slot                                                                                                                                                   |
| `<p>slot0.pre` (and 1, 2)          | The stored text as it was before the last version migration. Written once per migration, never by ordinary saves                                                                      |
| `<p>options`                       | Options (7.5)                                                                                                                                                                         |
| `<p>meta`                          | Last slot used, storage canary, last export times and the play time each export held (5.2)                                                                                            |
| `<p>copied`                        | A marker for the one-time copy below: `pending` while the copy is made, then the number of keys copied (`0` when there was nothing to copy). The game never reads, writes or lists it |

**The one-time copy.** At boot, in `ok` mode, `Platform.storage.check()` copies each of the
game's eleven keys (the table above, without `copied`) from the old prefix of the same kind
(release or debug) to the new one, once. It is due only while there is no `<p>copied` marker
and none of the keys exists under the new prefix, or while the marker says `pending`, so a
copy cut short is made again, a copy never mixes with what the new build stored, and a save
the player erased later does not come back. The old keys are left in place and never
written. The copy is all or nothing: if a write fails, the copied keys and the marker are
removed and the next boot tries again. When the copy is not due, only a missing marker is
written. Proved by the nine tests named "the old prefixes" in
`tests/unit/kernel.storage.full.test.mjs`, over a stand-in store (including one that is
full, one that refuses writes and a copy cut short). Not verified: the copy in a real browser, with a store that holds
saves from 1.0.0.

The game stores nothing else under its prefix. Stored data is as untrusted as an imported file. Some
browsers may share one `localStorage` between all `file://` pages, so another local page
could read or change these keys. In Chromium, every local file you open gets one
shared storage area: any other HTML file opened from disk can read, change or erase the
game's saves, and all of those files share one storage quota. The automated checks
confirmed this in Chromium.

```js
// src/core/platform/platform.js    The seams a native wrapper would replace
Platform.now() → seconds                 // monotonic
Platform.wallTime() → ms                 // epoch time, for savedAt and export times only
Platform.storage.get(key) → string | null    // never throws
Platform.storage.set(key, text) → bool       // true only if the text reached persistent storage and read back equal
Platform.storage.remove(key) → bool
Platform.storage.check() → 'ok' | 'session'  // read, write test, then the one-time copy of the old keys, at boot; 'session': new writes stay in memory and do not last
Platform.storage.keys() → string[]           // the game's own keys only. For tests and the storage-keys check
Platform.files.saveText(kind, slot, text) → bool         // download. The file name is built inside (file rules below)
Platform.files.pickText(maxBytes, done)                  // done(text | null, reason). One .json file, read as text
Platform.input.attach(canvas)   Platform.input.sample(out)      // raw device state for src/core/input.js
Platform.input.setKeyUsed(fn)                             // fn(code) → bool: whether the game reads a key now (Input.uses). Tab keeps its browser action while it says no; null: Tab is always stopped
Platform.input.virtual                                    // null. Debug.install creates the injected device used by __LF.input
Platform.window.size() → { width, height, devicePixelRatio }   Platform.window.onResize(fn)   Platform.window.onHidden(fn)
Platform.window.onVisible(fn)            Platform.window.onBlur(fn)
Platform.window.fullscreen(on)           Platform.window.isFullscreen() → bool
Platform.window.warnOnClose(on)          // asks the browser to confirm closing while unsaved progress exists
Platform.gesture(fn)                     // run fn inside the next raw input event (file picker, fullscreen, audio unlock)
```

`Platform.window.onHidden(fn)` calls `fn` on `visibilitychange` when
`document.visibilityState` is `'hidden'`, and on `pagehide`. No other event. `unload` is
never used. `Platform.window.onBlur(fn)` calls `fn` on the window's `blur`. In free play both
hooks pause the game (2.1); a hidden page also saves (below), and `blur` does not.

**File rules (`files-web.js`).**

- `saveText(kind, slot, text)` builds the name itself. `kind` must be exactly `'save'`,
  `'pre'` or `'damaged'`, and `slot` exactly 0, 1 or 2, or nothing is downloaded. The
  date part comes from `Platform.wallTime()` through `new Date(ms)` and five getters
  only: `getFullYear`, `getMonth`, `getDate`, `getHours`, `getMinutes`. Each value must
  be an integer in range (year 2000 to 9999), and is zero-padded by arithmetic. No
  `toLocale*` call, no `toISOString`, no `Intl`, no `getTimezoneOffset`. The names are
  `lampfarer-slot<1-3>-<YYYYMMDD>-<HHMM>.wick.json` for `'save'`,
  `lampfarer-slot<1-3>-preupdate-<YYYYMMDD>-<HHMM>.wick.json` for `'pre'`, and
  `lampfarer-slot<1-3>-damaged-<YYYYMMDD>-<HHMM>.txt` for `'damaged'`. If any clock
  value is out of range, the date part is left out (`lampfarer-slot<1-3>.wick.json`,
  `-preupdate.wick.json`, `-damaged.txt`): a broken clock must not block Export. Before
  use the name must match
  `^lampfarer-slot[1-3](?:(?:-preupdate)?(?:-[0-9]{8}-[0-9]{4})?\.wick\.json|-damaged(?:-[0-9]{8}-[0-9]{4})?\.txt)$`,
  or nothing is downloaded. No save-derived or typed text can reach it. The Blob type is
  `application/json`, or `text/plain` for a damaged slot's raw text. The link always has
  `download` set. If a browser needs the link in the page to click it, it is removed
  straight after. The object URL is revoked once the download has started (a short
  platform timer).
- `pickText` makes one `<input type="file">` with `accept=".json,application/json"` and
  no `multiple`. It answers `done` exactly once, and only from the input's own events: `change`
  with a file reads it, and `change` with no file answers reason `none`. A picker closed without
  a file sends `cancel` in browsers that have that event. Where that event never comes, nothing
  answers: no timer runs and the window's focus does nothing, so the slots screen keeps waiting
  and shows Back (`ui.import.picking`, "Choose the file in the window that opened."). Back
  leaves the wait; a file chosen after it is still read. It uses `files[0]` only. It checks
  `size` is at most `maxBytes` before
  reading, reads as text, then checks the text length again. An empty file is not read
  either: it and an empty text answer reason `read` (the save module's `not_json`), not
  "too big". It never reads, stores or draws the file's name, path, type or date.
- Import writes `Save.serialize(result.save)` to the slot, never the file's own text.
- The window's `dragover` and `drop` events call `preventDefault`, so a dropped file
  cannot replace the page. A dropped file is not imported.

### 3.23 Debug and test API (`window.__LF`, debug build only)

Debug code is kept out of the release build by the module graph, not by dead-code
removal. `src/main.js` imports `lf:debug`. The content plugin (1.5) resolves that name to
`src/core/debug.js` in the debug build, and to an empty in-memory module
(`export const Debug = null;`) in the release build. `main.js` runs
`if (Debug) Debug.install(gameDebug ? gameDebug() : {});` after boot. No other file imports `src/core/debug.js`.

A content area's debug helpers live in files named `<name>.debug.js`. The content index imports
them in the debug build only, the same way it skips `zz_*` files. `defineDebug` is
exported by `src/core/debug.js` only and is called only in `*.debug.js` files.

`Platform.input.virtual` is created by `Debug.install`, not by the platform files.

Neither build reads the page URL, query or hash. The release build has no key sequence,
option, storage key or save field that turns on a debug feature. The release build adds
no property to `window`.

`DEBUG` is used only as `if (typeof DEBUG !== 'undefined' && DEBUG) { ... }` around cheap
asserts and the debug draw layer, so the same file runs in Node tools and tests without
the build's define. It is never copied into a variable, a parameter or an object.

```js
__LF.build, __LF.ready                   // string, bool (true after boot:ready)
__LF.errors                              // [ { type, msg, stack, frame } ]. type: 'error' | 'rejection' | 'log.error' |
                                         //   'log.warn' | 'assert' | 'nan' | 'console.error' | 'console.warn'
__LF.missing                             // [ 'fx:hit_spark', 'sfx:dash', 'str:ui.x', ... ] fallbacks used
__LF.state() → object                    // JSON-safe snapshot: scene, mode, frame, room {id, solved, cleared, sealed},
                                         //   hero {x, y, tx, ty, hp, maxHp, aether, level, xp, points, stats},
                                         //   res, gear, relics, kindlings, flags [], quests, enemies [{id,kind,x,y,hp,elite}],
                                         //   boss, pz {signals, blocks, mirrors, runes, switches, braziers, beams, solved},
                                         //   projectiles, telegraphs (counts), ring { active: { tier, wave, waves } | null, wins, best },
                                         //   ui = UI.snapshot() (see 3.19), dialogue = Dialogue.snapshot(), cutscene (the id or null),
                                         //   the last three in every scene; music {current, source}, save {health}
__LF.manual(on)                          // manual clock on/off
__LF.step(n = 1, render = false)         // run n fixed steps now
__LF.stepUntil(fn, maxSteps = 3600) → steps | -1     // fn(state) → bool, checked every step
__LF.seed(n)                             // set G.rngSeed and reseed
__LF.newGame(opts?)                      // { cls, name, boon, attrs, slot = 0, skipIntro = true, difficulty }
__LF.warp(roomId, spawn = 'default')
__LF.grant(what)                         // { relics: [...] | 'all', kindlings, res: {glim: 500}, level, xp, gear: {focus: 3},
                                         //   flags: [...], heal: true, god: bool }
__LF.input.press(action, steps = 2)      __LF.input.hold(action)       __LF.input.release(action)
__LF.input.move(x, y)                    __LF.input.aimAt(worldX, worldY)     __LF.input.aimDir(dx, dy)
__LF.input.type(text)                    __LF.input.clear()
__LF.ui.activate(id, value)              __LF.ui.open(id, params)      __LF.ui.close(id)    // value: the new value of a toggle, slider or text input, or the index of a choice, tabs or list
__LF.fx.emit(id, x, y, options)          __LF.fx.count()               __LF.fx.clear()
__LF.dark(k)                             // holds the room's darkness at k (0 to 1) until the room is left; anything but a number gives it back to the room
__LF.play.mode()  __LF.play.reset()  __LF.play.hint()     // the play mode, the room's puzzle reset, the next hint the room would give
__LF.bot.walkTo(tileX, tileY, maxSteps = 1200) → bool      // paths and walks with virtual input, stepping the clock
__LF.bot.act(action) → bool              // perform one solver action (3.15) with real controls: step, blink, flip, shoot, wait, reset
__LF.bot.solve(roomId, actions) → bool   // run a tests/solutions action list; true if the room ends solved
__LF.killAll()                           __LF.skipCutscene()           __LF.dialogue.advance()   __LF.dialogue.choose(i)
__LF.cutscene() → Cutscene.snapshot()    // the runner's view now: step, the caption or painting line on screen, the card, the painting
__LF.boss.setHp(n)
__LF.save.write(kind = 'manual') → bool  __LF.save.load(slot) → result (starts play on success)
__LF.save.erase(slot) → bool             __LF.save.summaries() → [s0, s1, s2]   __LF.save.health()   __LF.save.dirty()
__LF.save.exportSlot(slot, which) → bool // a real download through Platform.files
__LF.save.importSlot(slot)               // opens the file picker at the next key or click; the result lands in __LF.save.lastImport
__LF.save.probe(slot, text) → 'ok' | reason   // stores text as the slot's main copy, reads it as a load does, clears the slot
__LF.timings() → { fps, stepMs, renderMs, particles, entities, projectiles, lights, spritePixels }   // the last five only with the game layer
__LF.registry() → { type: [ids] }       __LF.storageKeys() → the keys in storage, sorted
__LF.events.count(name) → listeners now      __LF.events.emitted(name) → emits since the page opened
__LF.ring.start(tier) → bool             __LF.ring.unlocked(tier)      __LF.ring.abort()
__LF.ring.tiers() → [{ requires: [flags], reward, kinds }]             __LF.ring.paid(clear?) → [reward of each win]
__LF.trace.start(n) → true               // the golden trace (section 6): a checkpoint after every n-th step (0: none)
__LF.trace.mark(label) → true            __LF.trace.take() → [{ frame, label, fields }]   // and empties the list
__LF.trace.state() → the whole state as plain data (Game, random streams, entities, camera, state(), cutscene, music asked for)
__LF.extensions                          // content areas add helpers in a `<name>.debug.js` file: defineDebug('gp', { ... }) → __LF.extensions.gp
```

The API is written once, as the type `DebugApi` in `src/core/debug.js`: `DebugCore` (what
`Debug.install` builds in every debug build: `build`, `ready`, `errors`, `missing`,
`extensions`, `manual`, `step`, `stepUntil`, `state`, `input`, `timings`, `registry`,
`storageKeys`, `events`) joined to a `Partial` of the game's commands (`GameDebugApi`,
`src/game/play.debug.js`, handed in as `ctx.api`). In a build without the game layer the game
commands, the game's fields of `state()` and the game's counts of `timings()` are missing,
so each is optional in the type. The object `Debug.install` builds is typed `DebugApi`, so
the written type is checked against the code. `window.__LF` is declared in
`types/globals.d.ts`. `DebugGroups` names each helper group under `__LF.extensions` with the
type its own `*.debug.js` file writes, the way `RegistryDefinitions` types `Registry.get`;
`defineDebug(name, extension)` takes a name from it, and a group is there only when its
content is in the build. The helper records keep whole-word keys: `dcOffset` (the audio
tools), `left` and `right` (the score's last render), `radius` (boss and part info),
`elapsed`, `angle`, `shapeFirst` and `shapeSecond` (an attack slot of the boss art helper),
`tileX` and `tileY` (a world object's view). `state().res` and `state().pz` keep their
names.

The bot obeys the cooldowns a player cannot skip: `bot.blink` waits up to 240 steps for a dash
charge and answers `false` if none comes, and a shot waits up to 120 steps for `Hero.fireWait`
(a slow weapon would otherwise lose the second of two shots). The HUD offers the talent pick as soon
as a room is calm, which pauses play; a test hero gets there quickly (`__LF.grant({ level })`, or
the experience `__LF.killAll()` pays). The bot (`bot.walkTo`, `bot.act`, so `bot.solve` too) puts
the pick off with its "Later" button before it moves, and the HUD offers it once per room. A scenario
that drives the hero with raw input does the same itself (`LF.ui.activate("later")`:
`kernel.ring.mjs`, `audio.sfx-play.mjs`).

The debug build also checks every step that hero and entity positions are finite, wraps
`console.error` and `console.warn`, and listens for `error` and `unhandledrejection`.
Everything lands in `__LF.errors`. The QA gate requires `errors` and `missing` to be
empty at the end of a full playthrough.

---

## 4. Data formats

All example text below is placeholder wording, not story canon.

### 4.1 Room module (`src/world/rooms/<roomId>.js`, levels)

Data only. No imports. The format is DESIGN 6.2 with the additions marked _(added)_.

```js
export default {
  id: 'tw_02',
  name: 'The Weighing Court',
  region: 'thornwood',
  w: 24,
  h: 14,
  layout: [
    '########################',
    '#..........#...........#',
    '#..........#...........#',
    '#...B......#.......C...#',
    '#..........#...........#',
    '#......P...#...........#',
    '...........G............',
    '...........#............',
    '#.R........#...........#',
    '#..........#...........#',
    '#....,,....#....,,.....#',
    '#....,,....#....,,.....#',
    '#..........#...........#',
    '########################',
  ],
  legend: { a: { tile: 'floor', obj: { type: 'plate', group: 'B' } } }, // optional extra characters
  objects: [
    { type: 'exit', x: 0, y: 6, w: 1, h: 2, to: 'tw_01', spawn: 'e' },
    { type: 'exit', x: 23, y: 6, w: 1, h: 2, to: 'tw_03', spawn: 'w' },
    { type: 'chest', x: 19, y: 3, loot: { resin: 3, glim: 25 } }, // merges into the 'C' at 19,3
    { type: 'enemy', kind: 'thornling', x: 17, y: 9 },
  ],
  spawns: { default: [1, 6], w: [1, 6], e: [22, 6] },
  props: { dark: 0.25, music: 'thornwood', ambience: 'forest', weather: 'motes' },
  puzzle: { kind: 'blocks', goal: 'group:A', solvedFlag: 'tw_02.solved', relics: [] },
  hints: [
    'The gate wants weight.',
    'The stone can stand in for you.',
    'Push the block east three times, then south twice onto the plate.',
  ],
  onEnter: null,
  map: [2, 1], // (added) optional cell on the region map
};
```

Rules of the format:

| Topic                  | Rule                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Size                   | `w` 24 to 44, `h` 14 to 30. `layout` has exactly `h` strings of exactly `w` characters.                                                                                                                                                                                                                                                                                                 |
| Characters             | Tile characters and default legend of DESIGN 6.1, plus the room's `legend`. A legend entry is `{ tile, obj? }`; `obj` is an object without `x, y`.                                                                                                                                                                                                                                      |
| Merging                | An `objects` entry with the same `type`, `x`, `y` as a layout-made object adds its params to that object. It does not make a second one. This is how a `C` chest gets its `loot`.                                                                                                                                                                                                       |
| One solid per tile     | A tile holds at most one solid object, on a `floor`, `floor2` or `bridge` tile. Blocks may also start on `ice`. Nothing else may sit on `ice`.                                                                                                                                                                                                                                          |
| `id` param _(added)_   | Any object may carry `id: 'name'` (unique in the room). It replaces the position in the object's persistence key and lets cutscenes and bosses find it.                                                                                                                                                                                                                                 |
| `spawns`               | `default` is required. Every spawn tile is walkable and free. An exit's `spawn` names a spawn in the target room.                                                                                                                                                                                                                                                                       |
| `props`                | `dark` 0 to 0.9. `music` in `TRACK_IDS`. `ambience` in `AMBIENCE_IDS`. `weather` in `WEATHER_IDS`. All optional; defaults `0`, the region's track, the region's bed, `none`.                                                                                                                                                                                                            |
| `puzzle`               | `kind` is a label for tools and the journal: `blocks ice plates switches braziers beams runes mixed`. `goal` is `group:X`, or several joined with `&`. `solvedFlag` must be `<id>.solved`. `relics` _(added)_ lists the relics the solver may assume.                                                                                                                                   |
| `hints`                | Exactly three for a puzzle room, none otherwise. Each at most 140 characters.                                                                                                                                                                                                                                                                                                           |
| `exit.requires`        | A flag name. `requiresText` is the line shown when it is not set.                                                                                                                                                                                                                                                                                                                       |
| `door.lock`            | `'enemies'`, `'group:X'`, `'key'`, `'flag:NAME'`, `'solved'`.                                                                                                                                                                                                                                                                                                                           |
| `enemy.group`          | When every enemy tagged with group `X` is dead, that counts as one active input of group `X`.                                                                                                                                                                                                                                                                                           |
| `waves`                | `{ type:'waves', trigger:[x,y,w,h], waves:[ [ {kind, x, y, elite?}, ... ], ... ], lock?: true, group?: 'X' }`. `lock: false` leaves the exits open. `group` _(added)_ is an input that turns active when the last wave is cleared. Each enemy appears after a 0.6 s marker. The next wave starts 0.8 s after the last enemy of a wave dies. Finished waves are saved and do not repeat. |
| `trigger`              | DESIGN's params plus `when?` _(added)_, a condition string.                                                                                                                                                                                                                                                                                                                             |
| `chest.loot`           | Numbers for `glim resin glass ore core key heart`; `relic: '<relicId>'`; `moth: '<mothId>'`.                                                                                                                                                                                                                                                                                            |
| `sign.opens` _(added)_ | `'board'`, `'ring'` or `'smith'`: interacting opens that screen instead of showing `text`. This is how the notice board and the Ember Ring stand in the hub.                                                                                                                                                                                                                            |
| Start room             | A new game starts in `hg_01` at `default`. The Ember Ring is `hg_ring`.                                                                                                                                                                                                                                                                                                                 |

Rules for puzzle rooms that the validator must enforce (they follow from section 9):

1. `Puzzle.parseRoom` returns no errors.
2. A `reset` rune exists and is reachable on foot from every spawn with no action taken.
3. No `pot` or `node` objects, and no `permanent` brambles, in a room that has `puzzle`.
4. From every spawn, with the relics in `puzzle.relics`, the solver finds a solution using
   only `Puzzle.apply`. The same must hold with all three relics.
5. No reachable state returns the `unstable` event.
6. Timed puzzles are still solvable when every `ACTION_TIME` is multiplied by 1.5.
7. In the solved state every exit is reachable from every spawn.
8. Sokoban limits of DESIGN 6.6 (at most 4 blocks, about 25 pushes).

Rules for every room: every `exit.to` and its `spawn` exist; every id used (`kind`,
`relic`, `moth`, `codex`, `npc`, `cutscene`, `music`) is in its list; each of the 9 moths
and 14 tablets appears exactly once in the game; at most 6 `heart` in the whole game; no
`core` in chests; at most 16 nodes and 40 placed enemies in a room.

### 4.2 Dialogue and NPC talk (`src/story/dialogue/*.js`, story)

```js
import { defineDialogue, defineNpcTalk } from '../../core/registry.js';

defineDialogue({
  maren_first: {
    speaker: 'maren',
    lines: [
      { text: 'Come closer, {name}. Let me see who carries the flame now.' },
      { text: 'The Everwick is *swallowed*, not dead.', set: ['met_maren'] },
      { speaker: 'hero', text: 'Where do I begin?' },
      {
        text: 'Where the roots are deepest.',
        choice: [
          { text: 'Tell me of the Thornwood.', to: 'maren_thornwood' },
          { text: 'I am ready.', to: null },
        ],
      },
    ],
  },
});

defineNpcTalk({
  maren: [
    { when: 'kindlings>=3', say: 'maren_hollow' },
    { when: 'flag:met_maren & !flag:boss.briarmother.dead', say: 'maren_thornwood' },
    { when: '', say: 'maren_first' },
  ],
});
```

| Field          | Meaning                                                                                                                                                          |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| dialogue id    | `[a-z0-9_]+`, unique across all files                                                                                                                            |
| `speaker`      | Default speaker id for the lines. An id in `NPC_IDS`, a boss kind, `hero`, or `narrator`. Its display name is the string `name.<speaker>`.                       |
| line `text`    | Text, at most 140 characters. Tokens `{name}`, `{class}`, `*emphasis*`.                                                                                          |
| line `speaker` | Speaker override for this line.                                                                                                                                  |
| line `set`     | Array of flag names set when the line is shown. Flags must be declared with `defineFlags`.                                                                       |
| line `choice`  | Only on the last line. 2 to 4 options `{ text, to, set? }`. `to`: a dialogue id, `null` (end), `'@smith'`, `'@board'` or `'@ring'` (end, then open that screen). |
| line `voice`   | Optional voice id (3.10).                                                                                                                                        |
| talk rule      | `{ when, say }`. Rules are tried in order; the first whose `when` is true wins. The last rule should have `when: ''`.                                            |

### 4.3 Cutscenes (`src/story/cutscenes/<id>.js`, story)

```js
import { defineCutscene } from '../../core/registry.js';

defineCutscene({
  id: 'cs_intro',
  kind: 'panels',
  music: 'title',
  panels: [
    {
      art: 'everwick_dawn',
      duration: 7,
      pan: { from: [0.45, 0.5, 1.0], to: [0.55, 0.5, 1.1] }, // [center x, center y, zoom], x and y in 0..1 of the painting
      lines: [{ text: 'For an age, one flame kept the valley.', at: 0.5, voice: 'cs_intro_01' }],
    },
    {
      art: 'gloam_rising',
      duration: 6,
      pan: { from: [0.5, 0.4, 1], to: [0.5, 0.6, 1] },
      lines: [{ text: 'Then the dark found a way in.', at: 0.5 }],
    },
  ],
});

defineCutscene({
  id: 'cs_briarmother_intro',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true },
    { do: 'camera', to: 'boss', duration: 1.4, zoom: 1.1 },
    { do: 'sfx', id: 'boss_roar' },
    { do: 'shake', amount: 0.6 },
    { do: 'title', text: 'The Briarmother', subtitle: 'Warden of Root', duration: 2.5 },
    { do: 'camera', to: 'hero', duration: 0.8 },
    { do: 'letterbox', on: false },
  ],
});
```

Panels: each panel cross-fades in over 0.8 s, pans for `duration` seconds, shows its `lines`
as captions (`at` = seconds after the panel starts; each stays until the next or the
panel ends). Confirm moves to the next panel early.

Narration (`voice`, a voice id of 3.10, on a `caption` step or a panel line). The line plays
`voice/<v>.mp3` as it appears. When the file is there:

- A narrated caption ends at the later of its `duration` and the end of its voice, never later
  than `duration` + 6 s. While it waits it stays fully shown; its 0.25 s fade starts when the
  voice ends (or at the cap), and the step ends with the fade, as a caption always does.
- A narrated panel line holds the painting's line clock while its voice plays: the next
  line, and the painting's end, wait (the pan goes on). At most 6 s per line. A tap still
  moves on to the next painting, and stops the voice.
- A skip stops the voice; so does leaving the room or the play scene under a cutscene. The
  pause menu pauses it (`Voice.pause`), and closing the menu resumes it.
- Each narrated line is played with `Voice.play(id, { last })`. `last` is true when nothing
  spoken comes after the line in the cutscene: no later narrated caption, no later narrated
  panel line (in the same painting or a later one) and no `say` step (a dialogue). The runner
  works that out in one place, `spokenLater` in `src/game/cutscene.js`. A line with a spoken
  part after it holds the music and the ambience down in the gap (`VOICE.HOLD`, 3.10); the
  last one lets them come back at once.

With no file (or before sound is unlocked) `Voice.busy` is false and every timing is
exactly as without `voice`. Tests: `tests/unit/kernel.narration.test.mjs` (the runner with a
stand-in audio element), `tests/e2e/story.narration.mjs` (stub files in a real browser).

As the runner plays them (3.21): a panel is on screen for `duration` + 0.8 s, the cross-fade
included. A tap on `skip` (the confirm keys) leaves a panel early; held for 0.8 s it skips
the cutscene. The view shows 0.8 / zoom of the painting each way, so a `pan` center must
lie between `0.4 / zoom` and `1 − 0.4 / zoom` (0.40 to 0.60 at zoom 1; 0.36 to 0.64 at
1.1); a center outside that is held at the edge, and zoom below 0.8 is 0.8. The header
`music` plays from the start, and the room's music returns when the cutscene ends (unless
the next one brings its own). `cs_credits` is one panel; 3.21 says who shows its lines.

Scene steps. Each step runs to its end before the next unless it has `wait: false`. The steps are one union type, `CutsceneStep`, tagged by `do`; the runner (`src/game/cutscene.js`) and the story checker read the same fields.

| `do`        | Fields                                            | Meaning                                                                                                                                                                                                                                                                                                                                            |
| ----------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `letterbox` | `on, duration = 0.5`                              | Cinematic bars                                                                                                                                                                                                                                                                                                                                     |
| `wait`      | `duration`                                        | Pause                                                                                                                                                                                                                                                                                                                                              |
| `camera`    | `to, duration, zoom = 1, ease = 'inOut'`          | `to`: `[tx, ty]`, `'hero'`, `'boss'`, `'actor:<id>'`, `'obj:<objectId>'`                                                                                                                                                                                                                                                                           |
| `say`       | `dialogue`                                        | Run a dialogue (must have no `choice`)                                                                                                                                                                                                                                                                                                             |
| `caption`   | `text, duration = 3, voice?`                      | Narration line at the bottom                                                                                                                                                                                                                                                                                                                       |
| `title`     | `text, subtitle?, duration = 2.5`                 | Name card                                                                                                                                                                                                                                                                                                                                          |
| `shake`     | `amount`                                          | `Camera.shake(amount)`                                                                                                                                                                                                                                                                                                                             |
| `flash`     | `color = '#fff', alpha = 0.6, duration = 0.3`     | `Post.flash`                                                                                                                                                                                                                                                                                                                                       |
| `sfx`       | `id`                                              | `Sfx.play`                                                                                                                                                                                                                                                                                                                                         |
| `music`     | `id` (or `null`), `fade = 1.2`                    | `Music.play`                                                                                                                                                                                                                                                                                                                                       |
| `fade`      | `alpha, duration, color = '#000'`                 | `Post.fade`                                                                                                                                                                                                                                                                                                                                        |
| `fx`        | `id, at`                                          | `Particles.emit` at `[tx, ty]`, `'hero'`, `'boss'`, `'actor:<id>'`, `'obj:<objectId>'`                                                                                                                                                                                                                                                             |
| `panel`     | `art, duration, pan, lines`                       | Show one painting inside a scene                                                                                                                                                                                                                                                                                                                   |
| `actor`     | `id, action, at?, to?, duration?, sprite?, keep?` | `action`: `spawn` (needs `sprite`, `at`), `move` (`to`, `duration`), `face` (`to`), `remove`. A `panel` step's `lines` are `{ text, at, voice? }`. `sprite` is a sprite key such as `npc:maren`. `at` and `to` take the targets of `camera`. `keep: true` on any `action` leaves the actor in the room after the cutscene, until the room is left. |
| `flag`      | `set`                                             | Set a flag (one flag name)                                                                                                                                                                                                                                                                                                                         |

Steps that hold the scene for their time: `letterbox`, `wait`, `camera`, `say` (until the
player has read it), `caption`, `title`, `fade`, `panel` (`duration` + 0.8 s) and an `actor`
`move`. The others take no time. With `wait: false` the scene goes on while the step's
picture or sound finishes. What `'boss'` means once the boss has fallen, and where
`'obj:<objectId>'` is looked up, is in 3.21 (Targets). Text keys are in 3.20: `cs.<id>.<stepIndex>`
for a caption or title, `.s` for the subtitle, `.<lineIndex>` for a panel line (in a panel
cutscene the step index is the panel's index).

Every cutscene can be skipped (3.21). `CUTSCENE_IDS` is the complete list.

### 4.4 Quests (`src/world/data/quests.js`, levels; text by story)

```js
import { defineQuests } from '../../core/registry.js';

defineQuests({
  q_root: {
    kind: 'main',
    order: 20,
    start: 'flag:met_maren', // becomes active when this is true
    steps: [
      { done: 'flag:visited.tw_01' }, // steps complete in order as their conditions turn true
      { done: 'relic:kindle' },
      { done: 'flag:boss.briarmother.dead' },
    ],
    reward: { glim: 60 }, // paid when the last step completes
  },
  b_tw_1: {
    kind: 'bounty',
    order: 110,
    start: 'flag:visited.tw_01',
    count: { event: 'enemy:dead', match: { kind: 'thornling' }, target: 8 },
    reward: { glim: 40, resin: 2 },
  },
  b_tw_3: {
    kind: 'bounty',
    order: 112,
    start: 'flag:visited.tw_03',
    clean: { room: 'tw_04' }, // clear that room without being hit
    reward: { resin: 4 },
  },
});
```

| Field    | Meaning                                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| id       | In `QUEST_IDS` or `BOUNTY_IDS`                                                                                                                              |
| `kind`   | `main`, `side` or `bounty`                                                                                                                                  |
| `order`  | Sort key in the journal                                                                                                                                     |
| `start`  | Condition string. Checked whenever a flag, relic, level or quest changes                                                                                    |
| `steps`  | `[ { done: condition, reward? } ]`. A step may pay its own reward (Tindra's moths)                                                                          |
| `count`  | Bounties: `{ event, match, target }`. `event` is one of `enemy:dead`, `node:break`, `pot:break`, `chest:open`. `match` compares payload fields for equality |
| `clean`  | Bounties: `{ room }`                                                                                                                                        |
| `reward` | A loot object (same keys as chest loot). Paid at once, with a toast                                                                                         |

Strings: `quest.<id>.title`, `quest.<id>.desc`, `quest.<id>.s<stepIndex>` (bounties:
`bounty.<id>.title`, `.desc`). Gear objectives are not quests; `Quests.gearObjectives()`
derives them.

### 4.5 Codex (`src/story/codex.js`, story)

```js
import { defineCodex } from '../core/registry.js';
defineCodex({
  tab_tw_1: { group: 'thornwood', title: 'The First Root', body: 'Text of the tablet, up to 600 characters.' },
  cx_gloam: { group: 'world', title: 'The Gloam', body: '...', unlock: 'flag:met_maren' },
});
```

Tablet entries use the ids in `TABLET_IDS` and unlock when the tablet is read. Other
entries use ids starting with `cx_` (at most 40 of them) and unlock when `unlock` turns
true. `group` is a region id or `world`, `people`, `foes`.

`Progress.unlockStoryCodex(quiet)` (3.14) reads the `unlock` of every registered entry that is not a
tablet's, tests it with the game's own condition parser (`Condition.test`) and unlocks it through
`Progress.unlockCodex`, so `codex:unlock` is emitted as for a tablet. The list of entries and their conditions is
made again only when the count of codex entries changes, so a step that tests them allocates nothing. `Play`
runs it after the quests on every world step and on entering a room (2.5). A tablet's entry is left to its tablet.

**A save from before the fix gets its entries when it loads.** A game saved before entries unlocked by story
progress (every 1.0.0 save, and 1.1.0 builds before the fix) holds the flags but not the entries. `Play.start`
runs the same check quietly before the first room (`unlockStoryCodex(true)`): the entries the flags have earned
are added with no `codex:unlock`, so no toast, and without marking the game changed, because they can always be
worked out again from the flags; the next save writes them. It only ever adds to `Game.codex`, so nothing a save
held is lost. The save format, its version and its keys are unchanged. Tests: `kernel.game` (the live unlock and
the quiet catch-up) and `kernel.save.release` (every 1.0.0 release save loads with the entries its own flags
earned, and saves them back).

`tools/validate-story.mjs` fails on an `unlock` that could never come true (section 6).

### 4.6 Strings (`src/story/strings/<owner>.js`)

```js
import { defineStrings } from '../../core/registry.js';
defineStrings('en', {
  'ui.pause.resume': 'Resume',
  'prompt.open': 'Open',
  'quest.q_root.title': 'The Kindling of Root',
  'sys.storage.use_export': "Saving isn't working in this browser. Use Export in the pause menu to keep your progress.",
});
```

One flat map per call. Keys are dotted lowercase. Values are plain text with the tokens
of 3.20. No HTML, no markup beyond `*emphasis*`.

### 4.7 Economy and drop tables (`src/world/economy.js`, levels)

Plain data, no imports. The kernel seeds it with DESIGN's defaults.

```js
export const ECONOMY = {
  upgrade: {
    // cost to reach that level, the same for every slot
    2: { glim: 60, resin: 4 },
    3: { glim: 140, resin: 3, glass: 5 },
    4: { glim: 260, glass: 4, ore: 6 },
    5: { glim: 420, ore: 4, core: 1 },
  },
  firstTemperBonus: { glim: 30 }, // q_first_temper
  xp: {
    thornling: 6,
    spitter: 8,
    boar: 14,
    wisp: 7 /* ...one per enemy kind */,
    eliteMultiplier: 2.5,
    briarmother: 150,
    glasswarden: 220,
    bellowsking: 300,
    colossus: 0,
  },
  drops: {
    thornling: { glim: [2, 5], material: 'resin', materialChance: 0.25, materialCount: [1, 1], health: 0.06 },
    /* ...one per enemy kind */
    pot: { glim: [1, 4], health: 0.1 },
    node_resin: { material: 'resin', materialChance: 1, materialCount: [1, 2] },
    node_glass: { material: 'glass', materialChance: 1, materialCount: [1, 2] },
    node_ore: { material: 'ore', materialChance: 1, materialCount: [1, 2] },
  },
  eliteDropMultiplier: 2,
  healthMote: 20, // health per mote
  deathGlimLoss: 0.1,
  ring: {
    tiers: [
      {
        requires: 'flag:boss.briarmother.dead',
        waves: [
          [
            { kind: 'thornling', x: 6, y: 5 },
            { kind: 'thornling', x: 17, y: 8 },
          ],
        ],
        reward: { glim: 80, resin: 4 },
      },
      /* tier 2, tier 3 (tier 3 reward includes core: 1, paid once) */
    ],
  },
};
```

Drop roll for one table, using `Rng.game`: Glim = random integer in `glim` ×
`stats.glimMult`. Material: with probability `min(1, materialChance × stats.dropMult)`, a random
count in `materialCount`. Health mote: with probability `health`. Elites multiply Glim and
material counts by `eliteDropMultiplier` and always drop the material.

### 4.8 Enemy placement and waves (inside a room's `objects`)

```js
{ type: 'enemy', kind: 'boar', x: 14, y: 6 },
{ type: 'enemy', kind: 'spitter', x: 20, y: 3, elite: true, group: 'K' },     // dead K-enemies feed group K
{ type: 'waves', trigger: [8, 3, 8, 8], lock: true, group: 'W',
  waves: [
    [ { kind: 'thornling', x: 6, y: 4 }, { kind: 'thornling', x: 17, y: 9 } ],
    [ { kind: 'boar', x: 12, y: 3 }, { kind: 'spitter', x: 4, y: 10, elite: true } ],
  ] },
{ type: 'boss', kind: 'briarmother', x: 12, y: 6 },
```

Enemies come back when a room is entered again unless the room is still marked cleared
(5.3). Placed enemies stand still until the hero has line of sight or comes within 8
tiles.

---

## 5. Game state and persistence

### 5.1 The state object (`src/game/state.js`)

One object, `Game`. Everything that is saved is in it. Sets and maps are used in memory;
the save file uses sorted arrays (5.2).

| Field                              | In memory                                               | Meaning                                                            |
| ---------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------ |
| `Game.v`                           | int                                                     | Save format version, currently 1                                   |
| `Game.hero.name`                   | string                                                  | Hero name                                                          |
| `Game.hero.cls`                    | string                                                  | Class id                                                           |
| `Game.hero.boon`                   | string                                                  | Boon id                                                            |
| `Game.hero.look`                   | `{cloak, skin, hair, style}`                            | Palette and style indexes                                          |
| `Game.hero.level`, `Game.hero.xp`  | ints                                                    | XP is progress within the level                                    |
| `Game.hero.attrs`                  | `{might, vigor, swift, focus, luck}`                    | Current values                                                     |
| `Game.hero.points`                 | int                                                     | Unspent attribute points                                           |
| `Game.hero.talents`                | string[]                                                | Picked talent ids                                                  |
| `Game.hero.hearts`                 | int                                                     | Heart upgrades found                                               |
| `Game.hero.hp`, `Game.hero.aether` | numbers                                                 | Copied from the hero entity when saving                            |
| `Game.gear`                        | `{focus, mantle, greaves, lantern}`                     | Levels 1 to 5                                                      |
| `Game.res`                         | `{glim, resin, glass, ore, core, keys:{<regionId>: n}}` | Resources and small keys                                           |
| `Game.relics`                      | `{kindle, windstep, prism}`                             | booleans                                                           |
| `Game.kindlings`                   | `{root, glass, cinder}`                                 | booleans                                                           |
| `Game.pos`                         | `{room, spawn}`                                         | Where a load puts the hero: the entrance used for the current room |
| `Game.respawn`                     | `{room, spawn}`                                         | The last Waystone used                                             |
| `Game.waystones`                   | Set of room ids                                         | Found Waystones (fast travel)                                      |
| `Game.flags`                       | Set of strings                                          | All flags (3.14)                                                   |
| `Game.quests`                      | Map id → `{s, step, n}`                                 | `s`: 0 locked, 1 active, 2 done                                    |
| `Game.codex`                       | Set of ids                                              | Unlocked codex entries                                             |
| `Game.moths`                       | Set of ids                                              | Found lantern-moths                                                |
| `Game.rooms`                       | Map roomId → `{c, n, nb, h}`                            | Per-room stamps (5.3)                                              |
| `Game.hubVisits`                   | int                                                     | Counts returns to Hearthglade (5.3)                                |
| `Game.ring`                        | `{best, wins}`                                          | Ember Ring: best tier won, total wins                              |
| `Game.tally`                       | `{time, deaths, kills}`                                 | Play time in seconds, counters                                     |
| `Game.difficulty`                  | string                                                  | Difficulty id                                                      |
| `Game.rngSeed`                     | uint32                                                  | Seed for `Rng.game`                                                |
| `Game.meta`                        | `{savedAt, kind, build}`                                | Shown in slot summaries only                                       |
| `Game.slot`                        | int                                                     | **Not saved.** The active slot                                     |

`Game` is one object whose identity never changes. `State.newGame(options)` builds a fresh
state and `State.install(next)` copies its fields into `Game`; a load does the same with
the loaded state (`src/game/savewire.js`). Every field of `next` replaces the field of
`Game`, so never keep a reference to a sub-object (`Game.hero`, `Game.flags`, ...) across a
new game or a load.

`State` (`src/game/state.js`) holds what changes `Game` as a whole: `State.blank()` (every field at
its start value), `State.newGame(options)`, `State.install(next)`, `State.room(id)` (a room's saved
record, made empty on first use), `State.active` (true while a game is in play), and `State.rev`
with `State.touch()` (`rev` goes up whenever something saved changed; the save compares it with
the last write).

There is no `Game.session` and no other record of things that are not saved. What a session
remembers lives in the module that uses it: Second Wind's once-per-room flag in
`src/game/combat.js` (`secondWindUsed`, made available again by `Combat.resetRoom()`), and
the count of entries per room in `src/game/play.js` (a `Map`, cleared by `Play.start()`,
which seeds each room's random numbers through `room.visit`).

### 5.2 The save schema (version 1)

The stored text is JSON of exactly this object. `Save.sanitize` builds a **new** object
by reading only these keys from the parsed input. Anything else is ignored. A wrong value
is repaired as shown, and each repair counts as a fix. Only the rows marked _reject_ make
the load fail.

| Key                                           | Type               | Valid range or set                                                                                                                                                                                                                                        | If invalid                                                                      |
| --------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `format`                                      | string             | `'lampfarer-save'`, or the id that builds from before the rename wrote (`LEGACY_FORMAT` in `src/game/save.js`); a save or an exported file that carries the older id is read as if it carried the current one, and its next write carries the current one | reject `not_save`                                                               |
| `v`                                           | int                | 1 to current                                                                                                                                                                                                                                              | above current: reject `newer_version`. Below 1 or not an int: reject `not_save` |
| `hero`                                        | object             | present                                                                                                                                                                                                                                                   | reject `corrupt`                                                                |
| `hero.name`                                   | string             | 1 to 14 of `[A-Za-z0-9 -]` after trimming                                                                                                                                                                                                                 | default name                                                                    |
| `hero.cls`                                    | string             | in `CLASS_IDS`                                                                                                                                                                                                                                            | reject `corrupt`                                                                |
| `hero.boon`                                   | string             | in `BOON_IDS`                                                                                                                                                                                                                                             | `kindled_heart`                                                                 |
| `hero.look.cloak` / `skin` / `hair` / `style` | int                | 0..7 / 0..5 / 0..7 / 0..5                                                                                                                                                                                                                                 | 0                                                                               |
| `hero.level`                                  | int                | 1..15                                                                                                                                                                                                                                                     | clamp                                                                           |
| `hero.xp`                                     | int                | 0..`xpToNext(level) − 1` (0 at 15)                                                                                                                                                                                                                        | clamp                                                                           |
| `hero.attrs.<attr>`                           | int                | class start value..12                                                                                                                                                                                                                                     | clamp                                                                           |
| `hero.points`                                 | int                | 0..18, and spent + unspent ≤ 4 + level − 1                                                                                                                                                                                                                | clamp down                                                                      |
| `hero.talents`                                | string[]           | at most 4; each in `TALENT_IDS`, of the hero's class, one per tier, tier ≤ level                                                                                                                                                                          | bad entries dropped                                                             |
| `hero.hearts`                                 | int                | 0..6                                                                                                                                                                                                                                                      | clamp                                                                           |
| `hero.hp`                                     | number             | 1..`maxHp`                                                                                                                                                                                                                                                | `maxHp`                                                                         |
| `hero.aether`                                 | number             | 0..`maxAether`                                                                                                                                                                                                                                            | `maxAether`                                                                     |
| `gear.<slot>`                                 | int                | 1..5                                                                                                                                                                                                                                                      | clamp                                                                           |
| `res.glim`                                    | int                | 0..99999                                                                                                                                                                                                                                                  | clamp                                                                           |
| `res.resin` / `glass` / `ore`                 | int                | 0..999                                                                                                                                                                                                                                                    | clamp                                                                           |
| `res.core`                                    | int                | 0..4                                                                                                                                                                                                                                                      | clamp                                                                           |
| `res.keys.<regionId>`                         | int                | 0..9, for the five region ids only                                                                                                                                                                                                                        | 0                                                                               |
| `relics.<relicId>`                            | bool               |                                                                                                                                                                                                                                                           | false                                                                           |
| `kindlings.<id>`                              | bool               |                                                                                                                                                                                                                                                           | false                                                                           |
| `pos.room`, `pos.spawn`                       | strings            | a registered room and one of its spawns                                                                                                                                                                                                                   | `hg_01`, `default`                                                              |
| `respawn.room`, `respawn.spawn`               | strings            | same, and `respawn.room` is in the sanitized `waystones` list or is `hg_01`                                                                                                                                                                               | `hg_01`, `default`                                                              |
| `waystones`                                   | string[]           | at most 24; rooms that contain a waystone                                                                                                                                                                                                                 | bad entries dropped                                                             |
| `flags`                                       | string[]           | each at most 48 chars and in the closed set of known flags (below). The cap is the size of that set                                                                                                                                                       | bad entries dropped                                                             |
| `quests`                                      | array              | at most 32 of `{id, s, step, n}`; `id` in `QUEST_IDS` or `BOUNTY_IDS`, `s` 0..2, `step` 0..15, `n` 0..9999                                                                                                                                                | bad entries dropped, values clamped                                             |
| `codex`                                       | string[]           | at most 64; registered codex ids. The id that builds from before the rename gave the entry on the Wardens (`LEGACY_WARDENS_CODEX` in `src/game/save.js`) is read as `cx_wardens`, with no repair counted                                                  | bad entries dropped                                                             |
| `moths`                                       | string[]           | at most 9; in `MOTH_IDS`                                                                                                                                                                                                                                  | bad entries dropped                                                             |
| `rooms`                                       | array              | at most 80 of `{id, c, n, nb, h}`; `id` a registered room, `c` and `n` 0..1000000, `nb` 0..65535, `h` 0..3                                                                                                                                                | bad entries dropped, values clamped                                             |
| `hubVisits`                                   | int                | 0..1000000                                                                                                                                                                                                                                                | clamp                                                                           |
| `ring.best` / `ring.wins`                     | int                | 0..3 / 0..9999                                                                                                                                                                                                                                            | clamp                                                                           |
| `tally.time` / `deaths` / `kills`             | number / int / int | 0..3600000 / 0..99999 / 0..999999                                                                                                                                                                                                                         | clamp                                                                           |
| `difficulty`                                  | string             | in `DIFFICULTIES`                                                                                                                                                                                                                                         | `adventure`                                                                     |
| `rngSeed`                                     | int                | 0..4294967295                                                                                                                                                                                                                                             | a fresh seed                                                                    |
| `meta.savedAt`                                | number             | 0..9e15                                                                                                                                                                                                                                                   | 0                                                                               |
| `meta.kind`                                   | string             | `auto`, `manual`, `waystone`                                                                                                                                                                                                                              | `auto`                                                                          |
| `meta.build`                                  | string             | at most 24 of `[0-9a-z.+-]`                                                                                                                                                                                                                               | `''`                                                                            |

After the field pass:

- Derived flags (`has.*`, `kindling.*`, `kindlings.N`, `moths.N`) are recomputed from
  `relics`, `kindlings` and `moths`. They are never trusted from the file.
- Duplicates are removed from every list. Lists are sorted.
- `hp` and `aether` are clamped against freshly computed stats.

Hard limits and safety rules:

| Rule                             | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stored slot text                 | at most 65,536 characters. Longer: reject `too_big` before parsing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Imported file                    | at most 262,144 bytes, checked before reading. One file, read as text                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Parsing                          | `JSON.parse` inside `try`. The result must be a non-null, non-array object                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Reading                          | Only fixed key names, each with an own-property check. Arrays are walked by index up to their cap. No `Object.assign`, spread, `for...in` or `Object.keys` over save data                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Lookups                          | A string from a save is first tested with `Set.has`, `Map.has` or `Registry.has`. Only a string that matched may be used as a key. The registries and the strings table are `Map`s, so `constructor`, `__proto__` and `toString` are never found                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Types                            | Checked with `typeof` and strict equality, never by conversion. Number: `typeof v === 'number'` and `Number.isFinite(v)`. Bool: `v === true` or `v === false`. String: `typeof v === 'string'`. Array: `Array.isArray(v)`. Object: not null, `typeof` `'object'`, not an array. No `Number(v)`, `parseInt`, unary `+`, `String(v)`, template string or `==` on save data                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Order for a number               | Type, finite, floor (ints), clamp                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Ids                              | The output holds the constant from the whitelist, not the string from the file                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Known flags                      | A closed `Set` built at boot: declared flags, plus every automatic flag listed out from the registered rooms, objects, cutscenes, NPC ids and boss kinds. Not a pattern match                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `lf1.meta`                       | At most 256 characters. `{ v: int, last: int 0..2, canary: one fixed string, exported: [3 numbers], played: [3 numbers] }` (time of each slot's last export, and the play time in seconds, 0 to the save's `tally.time` cap, of the game it held; a text without `played` reads as zeros), read under the same rules. Anything else: defaults. A `meta` or `options` text whose `v` is above this build's is read for the fields this build knows and is never rewritten by this build                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Size                             | A unit test builds the largest save `sanitize` can return (every registered flag, quest, codex entry, room stamp, moth and Waystone, longest ids and name) and checks that `Save.serialize` gives at most 65,536 characters. If content ever grows past it the gate fails; the cap is raised only by changing this document and the code together. `Save.write` refuses longer text (`save:fail`, reason `too_big`) rather than store a slot that cannot load                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Stable                           | For every corpus file that loads, sanitizing the serialized result again changes nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Hostile corpus                   | `tests/unit/fixtures/hostile/`, used by the unit stage and the smoke test. At least: an empty file; a BOM; text that is not JSON; cut-off JSON; a top-level array, `null`, number and string; 100,000 nested `[`; `1e999` and `-1e999`; `-0`; an integer above 2^53; a fraction where an int belongs; a string where a number belongs, and the reverse; an array where an object belongs; `__proto__`, `constructor`, `prototype`, `toString` and `hasOwnProperty` as keys at every level and as entries in every id list; a 200,000-character string in every string field; a 100,000-entry array in every list; duplicate keys; `v` as `1.5`, `"1"`, `0` and current + 1; `format` in the wrong case; a name of 15 characters, and names holding `{name}`, `*`, a NUL, an emoji and a right-to-left mark; `pos.room` as a `zz_` id and as a paid-region room                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| After each corpus file           | No throw. `Object.prototype` and `Array.prototype` have no new property. The result is a reason, or a save                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Fixture names                    | Fixture saves use made-up hero names                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Strings                          | Length is checked before any pattern test                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Numbers                          | Must pass `Number.isFinite`. Ints are floored                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Export file                      | The same JSON text as the slot, plus `"check"`: FNV-1a of the text without that field. A wrong or missing `check` is a warning to the player, not a rejection; the data is sanitized either way                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Migration                        | `Save.parse` checks `format` and `v` first. Then `Save.migrate` runs `v1→v2`, `v2→v3`, ... in order. Each step is a pure function that reads its input under the Reading, Lookups and Types rows of this table, builds a new object, and never throws for any JSON value. The chain runs inside the same `try` as `JSON.parse`; a throw is `corrupt`. Each step has a unit test, a sample file in `tests/unit/fixtures/`, and a run over the hostile corpus. `sanitize` always runs last, on the migrated object. At every release one real save from a full playthrough of that version is added to `tests/unit/fixtures/` and never edited; every later build must load every fixture with the expected result. 1.0.0: six files, `save-1.0.0-mid-<class>.wick.json` (after the Briarmother) and `save-1.0.0-end-<class>.wick.json` (after the credits), one hero per class, exported by the 1.0.0 debug build through `tools/play.mjs --keep-saves`. `tests/unit/kernel.save.release.test.mjs` checks each file's SHA-256 against the recorded value, then imports it through `Save.importSlot` with the real wiring and content, loads it, starts play and saves again; `tests/e2e/integration.release-saves.mjs` imports each one through the file chooser of the built game and plays it. A later release adds its own files and rows |
| Pre-update copy (`<p>slotN.pre`) | Holds only a text that `Save.load` read in this session and `Save.parse` accepted with a `v` below the current one, so it is at most 65,536 characters. If the text is read from storage again before the copy, it must pass the size check and parse as that same older `v` again. Copied unchanged and verified by read-back. Never a damaged, over-size or newer text. It is never loaded into `Game`. It is never read except through the size check and `Save.parse`, including the look at its `v` in write step 5. "Export pre-update save" is offered only while it still parses as an older-version save. It is replaced at the next migration of that slot, and removed at the first verified write after New Game or Import replaces the slot. Ordinary saves and Erase leave it alone                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Options                          | Stored apart under `lf1.options`, at most 4,096 characters, same whitelist treatment (7.5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

### 5.3 What persists per room

A room is rebuilt from its data every time it is entered. Only this survives:

| Thing                                                                                                                       | Stored as                                                                       | Lasts                                      |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------ |
| Puzzle solved                                                                                                               | flag `<roomId>.solved`                                                          | forever. The goal groups then read ON      |
| Chest opened, key door opened, `latch` output opened, `once` trigger fired, waves finished, permanent bramble burned        | flag `<objectKey>`                                                              | forever                                    |
| Boss defeated                                                                                                               | flag `boss.<kind>.dead`                                                         | forever                                    |
| Moth, tablet, Waystone, relic, heart                                                                                        | `Game.moths`, `Game.codex`, `Game.waystones`, `Game.relics`, `Game.hero.hearts` | forever                                    |
| Hints revealed                                                                                                              | `Game.rooms[id].h`                                                              | forever                                    |
| Room cleared of enemies                                                                                                     | `Game.rooms[id].c = Game.hubVisits + 1`                                         | until the hero next returns to Hearthglade |
| Nodes broken                                                                                                                | `Game.rooms[id].n = Game.hubVisits + 1`, `nb` = bit mask of broken nodes        | until the hero next returns to Hearthglade |
| Blocks, mirrors, runes, switches, braziers, timed things, non-permanent brambles, pots, enemy positions and health, pickups | nothing                                                                         | reset on every entry                       |

`Game.hubVisits` goes up by one each time the hero enters a `hg_` room from a room of
another region (on foot or by fast travel). A room is still "cleared" if
`rooms[id].c == hubVisits + 1`. Clearing needs every enemy dead; a partly cleared room
refills. Dying reloads the room, so it refills too (the hero is at full health).

Autosave happens on arrival in a room (also on the way back from a death; not for the
first room of a game that was just loaded, where nothing has changed), at a Waystone,
after a boss's defeat cutscene, after a won tier of the Ember Ring, after a gear upgrade
and after a quest reward (a quest step that pays a reward, and a completed quest).

The save after a gear upgrade or a quest reward is made by the save wiring, which listens
to `gear:upgrade`, `quest:step` and `quest:done`. It is made at once when the mode is
`playing`, or `menu` with `playing` under it (the smith's screen), and the hero is alive.
In `transition`, `death`, `cutscene` or `dialogue`, or in a menu opened over one of
those, it is owed, and it is made at the first change of mode that allows it. If another
save was made meanwhile (arrival in a room, a Waystone), nothing is written a second
time. A debt never crosses into another game: a load and New Game clear it. A write that
fails here is a failed save like any other: `save:fail`, `Save.unsaved`, "Not saved".

Autosave also happens when the page is hidden or
closed, if the mode is `playing` (or `menu` over `playing`) and `Game` has changed since the
last save; never in `transition`, `death` or `cutscene`. `localStorage` writes are
synchronous, so the write finishes inside the event handler. The handler makes one
synchronous call to `Save.write(slot, 'auto')` through the write path of 3.22, inside
`try`. It starts no timer and no promise, shows nothing, downloads nothing and changes no
other state. Both events can fire for one close; the "has `Game` changed since the last
save" test makes the second a no-op. This save is a best effort. The room-change autosave
is what the player relies on. How it behaves in Safari on the Mac is not recorded. Manual save does the same from the pause
menu. Both write `Game.pos` = the current room and the spawn used to enter it. In a boss
arena with a living boss, `Game.pos` is `Game.respawn` instead. When the boss falls (`boss:dead`,
after the defeat cutscene; in a room with two, when the last one falls) the save wiring
sets `Game.pos` to the arena and the spawn the hero entered by, so the autosave that follows
and every later save load in the arena, where the boss stays dead.

---

## 6. Build, test and tools

`package.json`: `"type": "module"`, `"private": true`, `"license": "UNLICENSED"` (all
rights reserved; the terms are in `LICENSE`), no `dependencies`, and the development
tools as dev dependencies, each pinned exactly, with no `^` or `~`: the bundler
`"esbuild": "0.28.2"`, the headless browser `"playwright": "1.63.0"`, and the checks of
`docs/STANDARDS.md` 1 (ESLint with its presets, Prettier, TypeScript for the type check,
knip, jscpd, stylelint, html-validate, markdownlint-cli2). `tools/check-deps.mjs` holds
the list. TypeScript stays at 6.0.3 on purpose: the pinned linting tools do not support
7.x yet (`docs/STANDARDS.md` 5). None of them is bundled or shipped. `engines.node` records the Node line the code supports
(`>=22`); `.nvmrc` pins the exact version the gate is measured on (22.23.5), and the
workflow reads it from there.

Install with `npm ci --ignore-scripts`, never `npm install`. A project `.npmrc` holds
`ignore-scripts=true` and `save-exact=true`, those two lines and nothing else, and
`package.json` has exactly the scripts `build`, `release`, `test`, `test:kernel`, `lint`,
`lint:docs`, `format`, `format:check`, `typecheck`, `deps` (knip) and `dup` (jscpd), each
with its fixed command (the `deps` stage checks all of it). esbuild builds with its install
script off, through the `@esbuild/<platform>` package.

Tools call `esbuild.build()` only. esbuild's `serve` (API) and `--serve` and `--servedir`
(command line) are never used, in `tools/`, `tests/` or `package.json` scripts. **Why:**
esbuild 0.24.2 and older have a published advisory, GHSA-67mh-4wv8-2f99: the development
server answers any website. It is fixed in 0.25.0. The pin was moved from 0.24.2 to
0.28.2; `npm audit` reported no advisory for it at that point.

Playwright is a dev dependency, pinned to 1.63.0, the version whose Chromium is
installed on the machine (tools never run `playwright install`). Tools load it with
`createRequire(import.meta.url)('playwright')`, which finds the project's own copy first.
The gate prints its version and the Chromium version it drove. It never ships.

**The lint stage.** `tools/lint.mjs` has eight checks over the tree that ships and prints one
count for each: `format` (Prettier), `eslint`, `types`, `deps` (knip), `members`
(`tools/check-members.mjs`), `dup` (jscpd), `docs` (markdownlint, stylelint,
html-validate) and `audit`. The gate enforces seven (`LINT_ENFORCED` in `tools/test.mjs`):
each check fails the stage when its own count is above zero, as set out below. The `audit`
check asks the npm registry, whose answer for the same commit changes as advisories are
published, so it runs only when it is named (`--enforce audit` or `--only audit` for the tool,
`--audit` for `npm test`). The other checks read the tree alone and give the same result for
the same commit. That is not the same as "the tree has no findings": ESLint's
warnings are counted and listed, and pass while they stay within their baseline. A check that
cannot run is "not run" and fails the stage too.

- `format`: any file that Prettier would change fails.
- `eslint`: an ESLint error fails. Warnings (size, complexity, depth, parameters, loose JSDoc types)
  do not fail while each file's count for each rule is at or under the committed baseline
  `tools/eslint-warnings.json`: a count above its baseline fails, a count under it is only
  reported, and the baseline only goes down (`node tools/lint.mjs
--update-baseline` lowers it and never raises a count). A disable comment must give a
  reason after `--`, and one that switches nothing off is an error. The disable-comment
  count is read from ESLint's own output.
- `types`: three programs, `tsconfig.json` over `src/` (ES2020 and the DOM, as the bundle runs
  in a browser), `tools/tsconfig.json` over `tools/` (Node 22) and `tests/tsconfig.json`
  over `tests/` (Node 22, extending the tools one). All three run in TypeScript's `strict`
  mode, `npm run typecheck` runs all three, and every one reads 0 errors.
- `members`: a namespace member (a member of an exported object written capitals first, such as `Rng` or
  `Time`) that no code in `src/` reads is reported, so a dead member cannot sit in the
  code. A name in constant case, such as `ECONOMY`, is data and is not checked. A member that only tests call carries the JSDoc tag `@testSeam`, which marks it
  as a test seam. The check is `tools/check-members.mjs`.
- `deps`, `members`, `docs`, `types`: any finding or error fails.
- `dup`: jscpd over `src/`, `tools/` and `tests/` (`.jscpd.json`), with a ceiling of 3% of
  lines; the clones under the ceiling are counted, not failed.
- `audit`: `npm audit` over the whole installed tree, development tools included, since the
  game has no runtime packages. It lists every advisory and fails only at high or critical
  severity (`FAIL_AT` in `tools/lint.mjs`), or when the game has a runtime package. Low and
  moderate advisories pass. It needs the npm registry; without it, and when it is named, the
  check is "not run" and fails. It is not part of the gate: `npm test -- --only lint --audit`
  runs it by hand, and `.github/workflows/audit.yml` runs `node tools/lint.mjs --only audit
--enforce audit` on every push and pull request and every Monday.
  `npm test -- --only lint` prints the current warning counts.

No Python or shell file ships, so the gate has no Python or shell check and needs no Python.

**The gate on GitHub.** `.github/workflows/gate.yml` runs `npm test -- --strict` on every push
and pull request, on Ubuntu 24.04 with the Node version of `.nvmrc` and the Chromium that
`npx playwright install --with-deps chromium` installs. The rules of the workflow are in
`docs/STANDARDS.md` 8, and how it runs is in `docs/TESTING.md` 1.

**Command lines.** Every tool that takes flags reads them with one strict parser,
`tools/lib/cli.mjs`, which wraps Node's `util.parseArgs`. An unknown flag, a string flag
without its value or a value given to a boolean flag is an error that names the flag and
prints the tool's usage line. (`tools/build-guide.mjs` takes no flags, and refuses any flag with
its usage line before it builds anything.)

**The game's name in the tools.** `tools/lib/product.mjs` holds the game's title (`TITLE`) and reads the
file stem from `package.json`'s `"name"` (`STEM`). The page names (`RELEASE_PAGE`, `DEBUG_PAGE`),
the guide's title and file names, and the first line of `BUILD.txt` come from it, so no tool writes
the name itself. The game draws its title from the string `ui.title.name`, and a unit test holds
the two texts equal.

**The old name.** The game was renamed on 2026-12-20. `tools/check-name.mjs` (run by the `forbidden`
stage, over every text file of the project and, with `--build <folder>`, over the two built pages)
fails on the old name, the old short names of the debug interface, the modules, the log, the
variables and the temporary folders, and the old storage prefixes. It allows only the four legacy
constants that read what 1.0.0 wrote (`LEGACY_FORMAT` and `LEGACY_WARDENS_CODEX` in
`src/game/save.js`, `LEGACY_PREFIX` and `LEGACY_DEBUG_PREFIX` in
`src/core/platform/storage-local.js`), and lines of `CHANGELOG.md` and `docs/HISTORY.md` that say
the game was renamed. `tools/name-skip.txt` (optional, never ships) lists paths of a private
checkout that keep the old name and are not read; the public tree has none of them. Its test is
`tests/unit/kernel.name.test.mjs`.

**Solver proofs.** `tests/solutions/<room>.json`, and `tests/solutions/secrets/<room>.json`
for the secret crystals, are keyed on the room's `shapeHash` only: the first 16 hex digits
of a SHA-256 over the room data as the game loads it, with object keys sorted and without
the player-visible text (`name`, `text`, `requiresText`, `hints`). Rewording a hint or
reformatting a room file leaves its proofs current; a change to tiles, objects or rules
data makes them stale, and `--check` fails them. There is no room hash, no field measured
on the machine that ran the solver (the `time` in a proof's `stats` is game time) and no
text-edit bridge file. The solver is deterministic, so a stored file is exactly what a new
run writes, and `--verify` holds it to that.

| Command                                                                                                                             | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run build`                                                                                                                     | Builds both HTML files into `dist/` with all content.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `npm run build -- --out out/<name>`                                                                                                 | Same, into another directory. **Content areas always use this** so they never overwrite each other or `dist/`. `out/` is in `.gitignore`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `npm run build -- --content kernel,gameplay`                                                                                        | Builds with the named content sets only (1.5). A content area builds with `kernel` plus its own set, so another area's unfinished file cannot break its build.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `npm run build -- --only debug` (or `release`)                                                                                      | One build only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `npm run release`                                                                                                                   | Runs the whole gate, builds the release, scans the built folder, and only then copies it into `releases/<BUILD>/`. Refuses if that folder exists. See "Releases" below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `npm test`                                                                                                                          | The whole gate, below, with all content. Builds into a fresh temporary directory. Never touches `dist/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `npm test -- --content kernel,gameplay`                                                                                             | The gate for those sets only: only their content is built, only unit and e2e files with those prefixes run, and the `rooms` and `story` stages run only if `levels` or `story` is named.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `npm run test:kernel`                                                                                                               | Short for `npm test -- --content kernel`. Uses only `zz_kernel_*` content.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `npm test -- --only unit,forbidden`                                                                                                 | Chosen stages. Names: `deps lint unit forbidden rooms story build size package smoke e2e golden`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `npm test -- --strict`                                                                                                              | The gate with the `rooms` stage also running `solve --all --verify`, so the stored proofs must equal a fresh derivation. Used for the final gate, and by the GitHub workflow.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `node tools/shot.mjs --build out/<name> --room <roomId> [--spawn s] [--steps 120] [--script file.mjs] --png out/<name>/shots/x.png` | Opens the debug build headless on `file://`, starts a game, warps, steps the manual clock, saves a screenshot. Use it to look at your own work. `--script` gets `(page)` after the warp.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `node tools/play.mjs --build out/<name> [--cls emberwright] [--slice 4] [--out out/<folder>] [--keep-saves]`                        | Plays the debug build headless with the playthrough bot of `tests/e2e/integration.play.mjs`, slice by slice (all four: first room to the credits), with pictures and `<out>/play-<cls>.json`. `--keep-saves`: after each slice that plays through, saves and exports from the pause menu as a player does, and copies the exported file unchanged to `<out>/saves/<cls>-after-slice<N>.wick.json`, listed under `kept` in the record with its SHA-256. How the release saves of 5.2 (Migration) are made. Without it the tool writes no save file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `node tools/size-report.mjs --build out/<name>`                                                                                     | Bytes per directory in the release bundle.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `node tools/trace.mjs --build out/<name> [--only name,name] [--write]`                                                              | The golden trace (stage `golden`): runs the scenarios of `tests/golden/scenarios.mjs` in the debug build and compares each with `tests/golden/<name>.trace.json`. `--write` records them anew; see "The golden trace" below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `node tools/lint.mjs [--enforce format,eslint,types,deps,members,dup,docs,audit] [--update-baseline]`                               | Every check of `docs/STANDARDS.md` 1 and 7, one count each (stage `lint`): format, eslint, types, deps, dup, docs and audit. Only the checks named with `--enforce` fail the run. `--update-baseline` lowers `tools/eslint-warnings.json` to today's warning counts and never raises one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `node tools/verify-manifest.mjs <folder>`                                                                                           | Checks a folder against its `release.sha256` or `MANIFEST.sha256` and prints counts (expected, found, matching). Used by every restore test.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `node tools/solve.mjs --room <id>` / `--all [--check [--free-aim] \| --verify]`                                                     | levels: prove rooms solvable and write `tests/solutions/<id>.json`. `--check` replays the stored proofs and writes nothing (stage `rooms`). `--verify` proves every room again and compares the result with the stored files byte for byte, writing nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `node tools/validate-rooms.mjs`                                                                                                     | levels: every rule of 4.1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `node tools/validate-story.mjs`                                                                                                     | story: ids, line lengths, conditions parse, cutscene rules, every string key used exists, and every `cx_` codex entry has an `unlock` that parses, names only declared flags and can come true: no negated term (`!flag:...` holds before anything happens), no declared story flag that no dialogue line, choice or cutscene sets, and no `visited` or room flag of a room that does not exist. A `defineStrings` table may hold any `{word}` token (the caller of `translate(key, values)` fills it); inline story text keeps `{name}` and `{class}` only. `cs_arrival` (the new-game flow, in `START_ROOM`) and `cs_credits` (the runner, after `cs_ending`) are known to be played by code. Pan centers are checked against the runner's rule (`panMargin`, 4.3) as a warning, because the runner clamps and the game is safe either way. Sound ids a scene may call come from the 3.10 table (`documentSfxIds()`) on top of a hand list, so a sound added to the table can be called from a scene at once (test: "a scene may call any sound of the 3.10 table, and no other", `tests/unit/story.validate.test.mjs`) |

Build steps (`tools/build.mjs`):

1. Preflight of the chosen content (1.5). Then esbuild bundles `src/main.js` with the
   content plugin: `format: 'iife'`, `target: 'es2020'`, the default `charset` (`ascii`),
   `legalComments: 'none'`, `define` for `DEBUG` and `BUILD`, `metafile: true`. Release:
   `minify: true`. Debug: not minified, no source map file. With `strict` on, esbuild writes `"use strict";` at the top of both bundles (the format is `iife`, so the bundled game runs under the same strict rules its module sources already follow); that line is part of the script text, so the release page's script hash covers it. A non-ASCII character that esbuild leaves in a kept comment of the unminified debug bundle is replaced by `?`, so a source file may use any character in a comment. The release build fails if
   its metafile lists an input whose path ends in `debug.js`, contains `/zz_`, or lies
   outside `src/` (the plugin's in-memory modules excepted; `checkReleaseInputs`).
2. The bundle text goes into `tools/template.html` as one classic inline `<script>`.
   First `</script` and `<!--` are escaped. Then the build checks the text and fails if
   it still matches `/<\/script/i`, `/<!--/` or `/<script/i`. The style text must not
   match `/<\/style/i`. Insertion uses a function replacer or split and join, never a
   replacement string. Each placeholder occurs exactly once in the template.

   Order inside `<head>`: `<meta charset="utf-8">`, then the policy meta tag, then
   everything else. Nothing that loads or runs comes before the policy tag.

   The build fails if the finished HTML holds any byte other than tab, LF and 0x20 to
   0x7E.

3. The hashes are taken from the finished file. The build reads back the HTML it wrote,
   cuts the exact text between `<script>` and `</script>` and between `<style>` and
   `</style>`, hashes those bytes with SHA-256, and compares the result with the hashes
   in the policy tag. A mismatch fails the build.

   The finished HTML is checked for shape: exactly one `<script`, one `<style` and one
   policy meta tag. In the markup outside the script and style text: no attribute whose
   name starts with `on`; no `style=`, `src=` or `srcdoc=`; one `href=`, on the favicon
   link, starting `data:image/`.

4. Output: `<out>/release/lampfarer.html` and `<out>/debug/lampfarer-debug.html`, and
   `<out>/release.meta.json` and `<out>/debug.meta.json`: the bundle's contents from esbuild's
   metafile, which `tools/size-report.mjs` reads for the size report.
5. `assets/music/<id>.mp3` and `assets/voice/<id>.mp3` are copied into `release/` and
   `debug/` only if all of these hold: the id is in its list; the path is a regular file,
   not a link; the size is at most 12 MB for a music file and 2 MB for a voice file; the
   file starts with an MPEG audio frame; and it carries no ID3v1, ID3v2, Lyrics3 or APE
   tag anywhere in the file, not only at either end (`findTag` in `tools/lib/mp3.mjs`).
   Otherwise the build fails and names the file. Whoever adds a track strips its tags
   first. A voice file is copied only when the chosen content registers its id (a partial build, such as `npm run test:kernel`, copies none), and `BUILD.txt` says how many were left out. If `assets/music/MANIFEST.sha256` exists, the build warns about any file there
   that does not match it. `--no-music` leaves out the music only; the voice files are
   copied all the same.
6. The build fails on any esbuild warning and on the size budget. Duplicate registry ids
   are caught by the preflight.
7. The build writes `<out>/release.sha256`: one line per file under `release/`, sorted
   by path, as `<sha256>  release/<path>` (the form `shasum -a 256 -c` reads). It writes
   `<out>/BUILD.txt`: version, Node and esbuild versions, the content sets, the track and
   voice ids present, and the size in bytes and SHA-256 of each file under `release/`.

The build is repeatable. No time, host name, user name or absolute path enters the
output. `BUILD` comes from `package.json` `version` only. The content index is sorted by
path with plain code-unit comparison and `/` separators. The `build` stage builds twice
into two folders and compares the bytes.

**Releases.** `npm run release` does these in order and stops at the first that fails,
with nothing written to `releases/`: (1) refuses if `releases/<BUILD>/` exists, so a
released build is never overwritten; (1a) asks git, read-only (`rev-parse HEAD`,
`status --porcelain -z --untracked-files=all`), and refuses outside a git checkout or when
any file git tracks is changed or any file it would track is new, wherever it is: every
entry `git status` lists blocks, so a changed lint config or document counts as much as a
changed source file (ignored files such as `out/` and `node_modules/` are not listed). It
asks again just before the copy, and refuses if `HEAD` moved while the release was built; (2) the pinned-takes test below, for the music and for the voice; (3) the whole
gate with all content, `tools/test.mjs --strict`; (4) the build with all content into a
fresh folder `out/release-<BUILD>-XXXXXX` (a new one for every attempt, so nothing an
earlier attempt left can ride along; the debug file is built there too, only for the scan
in step 6, and is never copied); (5) `tools/check-package.mjs --build` on that folder;
(6) `tools/check-forbidden.mjs --build <folder> --content all` on that folder, which scans
the built files and the bytes of every sound file (S12, S13). Then it copies what
`release.sha256` lists into `releases/<BUILD>/`. So the scans run on the very bytes that
are published, not only on the gate's own build. `BUILD` (the `version` in `package.json`) changes for every release. The
folder holds `release/` (the only thing that is shipped, S14), `release.sha256`,
`BUILD.txt` with the date and the line `commit <sha>` added, and `MANIFEST.sha256` covering every other file in the
folder.

`releases/<BUILD>/` is committed, except `release/music/` and `release/voice/`, which
`.gitignore` leaves out with `assets/music/*.mp3` and `assets/voice/*.mp3`. The committed
`release.sha256` names the exact bytes of every track a release shipped with; the MP3s
themselves are kept outside git (the music job folder and the uncommitted
`releases/<BUILD>/release/music/`) and are never deleted while any committed
`release.sha256` names them. Each sound folder that has a manifest
(`assets/music/MANIFEST.sha256`, `assets/voice/MANIFEST.sha256`) is pinned by it, and
`npm run release` refuses unless the folder holds exactly the takes the manifest lists:
a listed take that is missing or differs, or an MP3 the manifest does not list, stops the
release, so it ships exactly the pinned set. The check (`checkPinnedSounds` in
`tools/lib/manifest.mjs`, one helper for both folders) runs on `assets/` before the gate
and again on the build's own copy, because the takes are not in git. `--no-music` skips the
music set only, and the release still checks and ships the voice set, as the page credits
its narration. `BUILD.txt` records each set: the number of takes and the SHA-256 of
the manifest itself (or that a set is not pinned, or was left out by `--no-music`).
`tools/verify-manifest.mjs` reports music files as their own count. The file kept for each
track is the tag-free file the build accepts.

The release HTML does not depend on which tracks are present: the `build` stage of the
gate builds the release a third time with a stub track (`tools/build.mjs --assets
<folder>`) and compares the HTML bytes.

**Tool safety.** Tools never delete a folder recursively when its path came from an
argument, a variable or the environment. `npm test` makes its folder with `fs.mkdtemp`
and removes only that folder. `--out` must resolve inside the project's `out/` or
`dist/`, or be the temporary folder `npm test` made; otherwise the build stops. The test
is made on real paths (links resolved, a dangling link refused), so a link under `out/`
cannot lead a write outside; and the temporary folder counts only when its name starts
`lf-test-` and it sits directly in the system's temporary folder. The build, the stub
maker, `shot` and `smoke` refuse a folder in one line, with no stack trace.
`npm run release` writes only inside `releases/`. The build overwrites the files it
writes and leaves the rest; the `package` stage is what catches strays.
`tools/shot.mjs --script` accepts only a file under `tests/` or `out/`.

Size budget (release HTML): warn above 1,400,000 bytes, fail above 1,800,000. Debug HTML:
fail above 6,000,000. The numbers live in `tools/lib/size-budget.mjs` (`SIZE_BUDGET`). Guide shares of the minified bundle, in KB: kernel 260, gameplay
200, bosses 200, ui 200, gfx 260, audio 150, world-objects 130, levels 130, story 170.

`npm test` stages, in order. Each prints one line: `PASS`, `FAIL` or `SKIP` with the
reason.

| Stage       | What runs                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Passes when                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deps`      | `tools/check-deps.mjs` over `package.json`, `package-lock.json` and `.npmrc` (`--root <folder>` reads them from another folder, for its own test)                                                                                                                                                                                                                                                                                                            | `package.json` has exactly the listed dev dependencies, each pinned exactly, no others, `"license": "UNLICENSED"`, and exactly the listed scripts with their commands. `.npmrc` is exactly the two lines `ignore-scripts=true` and `save-exact=true`. Every lockfile entry is a development package that a pinned dev dependency reaches through the dependencies the entries declare (a package nothing asks for fails), has a `sha512` `integrity` and a `resolved` URL on `registry.npmjs.org`; the lockfile and the installed copies are at the pinned versions  |
| `lint`      | `tools/lint.mjs`                                                                                                                                                                                                                                                                                                                                                                                                                                             | Seven checks of `docs/STANDARDS.md` 1 and 7 are enforced (the list is `LINT_ENFORCED` in `tools/test.mjs`): format, eslint, types, deps, members, dup and docs. Each fails on its own count (see "The lint stage" above): errors, warnings above the baseline, a duplicated share above 3%. None is report-only. A check that cannot run fails the stage. The eighth check, `audit`, asks the npm registry, so the gate leaves it out and `tools/lint.mjs` prints `skip audit`; `npm test -- --only lint --audit` runs it, and so does `.github/workflows/audit.yml` |
| `unit`      | `node --test --test-reporter=tap` over `tests/unit/` (the chosen prefixes), with `tools/lib/test-globals.mjs` preloaded to define `DEBUG` and `BUILD`. The reporter is named because Node's default differs (TAP up to Node 22, the spec reporter from Node 23.0.0 on, <https://nodejs.org/api/test.html#test-reporters>); the gate reads the report's `# pass` and `# fail` lines (`tools/lib/gate-lines.mjs`), and a report it cannot read fails the stage | All tests pass. Kernel tests cover puzzle-core, stats, the condition parser, RNG, events, the checker's own fixtures, save parse, sanitize and migrate over the hostile corpus, write-path fault injection, damaged-slot cases, the newer-version lock, quota failure, migration fixtures, the size cap, cutscene skip equality                                                                                                                                                                                                                                      |
| `forbidden` | `node tools/check-forbidden.mjs`, then `node tools/check-name.mjs --build <tmp>`                                                                                                                                                                                                                                                                                                                                                                             | No banned API or URL in `src/`, `tools/template.html` or the built HTML (7.1, 7.2); and the old name of the game (renamed on 2026-12-20) appears only where `tools/check-name.mjs` allows (the legacy constants of the saves, and lines of `CHANGELOG.md` and `docs/HISTORY.md` that say the game was renamed)                                                                                                                                                                                                                                                       |
| `rooms`     | `validate-rooms.mjs`, then `solve.mjs --all --check`; under `--strict`, also `solve.mjs --all --verify`                                                                                                                                                                                                                                                                                                                                                      | Every room valid, every puzzle proven, stored solutions still valid; under `--strict`, every stored solution also equals what a fresh run of the solver writes                                                                                                                                                                                                                                                                                                                                                                                                       |
| `story`     | `validate-story.mjs`                                                                                                                                                                                                                                                                                                                                                                                                                                         | All story data valid, and every `cx_` codex entry can be found: its unlock has no negated term, names no flag that nothing sets and no room that does not exist                                                                                                                                                                                                                                                                                                                                                                                                      |
| `build`     | `tools/build.mjs` twice, into two folders under the temporary directory, and a third release build with a stub track                                                                                                                                                                                                                                                                                                                                         | Builds with no warnings; the two outputs are byte for byte equal; the release HTML is the same with a track present                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `size`      | `size-report.mjs`                                                                                                                                                                                                                                                                                                                                                                                                                                            | Inside the budget                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `package`   | `tools/check-package.mjs` over `<tmp>/release/`                                                                                                                                                                                                                                                                                                                                                                                                              | It holds only `lampfarer.html`, `music/<id>.mp3` with an id in `TRACK_IDS`, and `voice/<id>.mp3` with a registered voice id. Any other file or folder fails, hidden files included. No symbolic links. `release.sha256` matches                                                                                                                                                                                                                                                                                                                                      |
| `smoke`     | `tools/smoke.mjs --build <tmp>` (Playwright, Chromium, `file://`); with all content, then `tools/sweep.mjs --build <tmp>`                                                                                                                                                                                                                                                                                                                                    | See below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `e2e`       | Every `tests/e2e/*.mjs` (the chosen prefixes). A scenario may export `needs`, the content sets it cannot run without; in a build that lacks one it is skipped with the reason                                                                                                                                                                                                                                                                                | Each scenario returns without throwing. The summary reads `N scenario(s), P passed, S skipped (Q parts), F failed`; a skip is counted, never shown as a pass, and in a build of all content a skipped scenario, or a scenario with a skipped part, fails                                                                                                                                                                                                                                                                                                             |
| `golden`    | `tools/trace.mjs --build <tmp>`, with all content only (skipped for a partial gate)                                                                                                                                                                                                                                                                                                                                                                          | Every scenario traces exactly as recorded in `tests/golden/`; the first difference is printed with its step and the part of the state                                                                                                                                                                                                                                                                                                                                                                                                                                |

Smoke test, for **both** HTML files, opened with `file://`:

- The page loads with zero console messages of type error or warning, zero page errors,
  zero failed requests and zero policy violations. It is run twice: once with silent
  stub MP3s for every track (made by `tools/make-silent-mp3.mjs`, proving the file
  path), once with no music files (proving the fallback). In the second run, and only
  there, Chromium's own line `Failed to load resource: net::ERR_FILE_NOT_FOUND` is
  accepted for URLs that end in `/music/<trackId>.mp3`, one per track asked for. In both
  runs, and in every e2e scenario, the same is accepted for `/voice/<voiceId>.mp3` with an
  id in `src/story/voice.js` (`voiceIds()` in `tools/lib/content-list.mjs`): narration files
  are never staged by the gate. A missing file of any other name is still a failure.
  The page tool's `allowMissingVoice` option (`tools/lib/browser.mjs`) takes that list (`voiceIds()`), and
  `tests/e2e/kernel.play.mjs` proves both sides: an unlisted name (`zz_kernel_nothing`) is still a
  problem, a listed one is not.
- The browser context is offline. The test records every request the page makes. It
  passes only if each one is a `file://` URL inside the build folder, and is either the
  HTML file or `music/<id>.mp3` or `voice/<id>.mp3` for a listed id. A request for
  anything else fails the stage, even if the browser blocked it. Every e2e scenario runs
  with the same recorder. Playwright's offline mode still loads `file://`.
- The whole policy string in each file equals the expected one (7.1).
- Recorded, not gated: whether a second local page in another folder can read the first
  page's `localStorage`. In this project's Chromium it can,
  so the `lf1.` and `lf1d.` prefixes (3.22) are what keeps the debug and release builds apart.
- The canvas is not blank after boot.
- After the run, the keys in storage are exactly the list in 3.22, with the `lf1d.`
  prefix in the debug build and `lf1.` in the release build, and neither build has
  touched the other's keys.
- Release: the file contains none of `__LF`, `defineDebug`, `zz_`. `window.__LF` is
  undefined. The list of `window`'s own property names after boot equals the list from
  the same template built with an empty script.
- Debug: `__LF.ready` turns true; `newGame` → 600 manual steps with scripted input →
  `__LF.errors` and `__LF.missing` are empty; running it twice with the same seed gives
  the same `__LF.state()` (determinism). Save → reload page → load
  gives the same state; export → import into an empty slot in a fresh profile → load
  gives the same state; a full or refused store leaves both old copies intact.
  The determinism comparison leaves `state.frame` out: it counts real frames before the
  manual clock starts, and nothing in play reads it.
- Every file of the hostile corpus (5.2) loads as a repaired save or is
  rejected, with no error.
- With all content, the stage ends with the **room sweep** (`tools/sweep.mjs`, about 75
  seconds): every room that is not a test room is opened once in the debug build, with all
  three relics and an unkillable hero, and played for 5 seconds of game time. A room with a
  logged error, a missing object or a page problem fails the stage. The gate still has
  twelve stages. Missing narration or music files are accepted only where the page tool is
  told so (`allowMissing` for tracks and `allowMissingVoice` for narration lines, in
  `tools/lib/browser.mjs`); a missing file of any other name is a failure.

An `e2e` scenario file exports `async function run(page, evaluate)`, where `evaluate` evaluates
expressions against `__LF`. The shared checks of `tests/e2e/lib/scenario.mjs` fail with "no game in play" when called with no game running. The playthrough bot (`tools/play.mjs`) uses the same API. Tests never use
Playwright's `bypassCSP`.

**The golden trace.** The behavior baseline for refactoring (stage `golden`). Each
scenario of `tests/golden/scenarios.mjs` runs on a fresh page whose clocks (`Date`,
`performance.now`, timers, animation frames) are stopped at one fixed time before it loads
(`openPage(..., { pausedClockAt })` in `tools/lib/browser.mjs`), so the game boots without
running a frame of its own, and every step is a manual step the scenario asks for. It
drives the game through the debug API only: no real key or click, so the sound never
unlocks and no media event can land between two steps. `__LF.trace` (3.23) takes a
checkpoint after every 60th step: a hash of each part of the whole state (each field of
`Game`, the two random streams, the hero, enemy and neutral entities, the camera, each field
of `__LF.state()`, the cutscene runner, and the music track and ambience the game asked
for; the rest of the sound runs on the wall clock and is left out). At the end it takes
the whole state. `tests/golden/<name>.trace.json` holds, per checkpoint, the parts that
changed, and the final state in full. The scenarios: New Game from the title for each of
the three classes; the first room of each region; the Briarmother fight, won by the
bosses bot; a save, more play, and a load; the opening scene played to its end and the
arrival scene skipped; two stored proofs from `tests/solutions` replayed. Reading the
state changes nothing (a run with a checkpoint every step ends in the same state as a run
with none). A change that does not change what the game does leaves every trace equal.
A trace's `about` is the text of the scenario at the time it was recorded; the compare does not read it, so rewording a scenario's description leaves its trace current. Recording the traces anew (`--write`) is its own commit, with the reason in the message.

---

## 7. Rules

### 7.1 Security rules (hard; `tools/check-forbidden.mjs` enforces the checkable ones)

| #   | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | How it is checked                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1  | No `eval`, `new Function`, `Function(`, `.constructor` used as a property, `WebAssembly`, `setTimeout` or `setInterval` with a string.                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Banned names in `src/`. `setTimeout` and `setInterval` are banned outright outside `src/core/platform/`                                                                                                                                                                                                                                                                                                                  |
| S2  | No `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `insertAdjacentElement`, `insertAdjacentText`, `document.write`, `writeln`, `DOMParser`, `createContextualFragment`, `createRange`, `srcdoc`, `setAttribute`, `setAttributeNS`, `createElementNS`, `execCommand`, `cssText`, and the text `javascript:`.                                                                                                                                                                                                                                                                             | Banned names everywhere                                                                                                                                                                                                                                                                                                                                                                                                  |
| S3  | No `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, dynamic `import(`, `importScripts`, `Worker`, `SharedWorker`, `serviceWorker`, `RTCPeerConnection`, `window.open`, `postMessage`, `document.cookie`, `indexedDB`, `sessionStorage`, `caches`, `BroadcastChannel`, `MessageChannel`, `WebTransport`, `Notification`, `geolocation`, `mediaDevices`, `getUserMedia`, `clipboard`, `showOpenFilePicker`, `showSaveFilePicker`, `showDirectoryPicker`, `openDatabase`, the `Image` constructor, `toDataURL`, `toBlob`, `captureStream`.                             | Banned names everywhere in `src/`                                                                                                                                                                                                                                                                                                                                                                                        |
| S4  | No external URL of any kind: no `http:`, `https:`, `ws:`, `wss:`, `ftp:`, `blob:`, `file://`, `mailto:`, `www.`, protocol-relative `//host`, and no `data:<type>/` except once, in the template's favicon. The word `file:` may appear in the policy tag only, under the exception below.                                                                                                                                                                                                                                                                                               | These are matched as URL shapes in `src/`, the template and both built files, so a line such as "Save file: slot 1" passes. `blob:` is refused only where a URL can start (after a quote, a bracket, `=` or a space), so an object key named `blob` (`Paint.blob`) passes                                                                                                                                                |
| S5  | DOM and global-object access only in `src/core/platform/**`, `src/main.js`, `src/core/debug.js`, `src/core/errors.js`, `src/audio/engine.js` (the AudioContext constructor only) and `makeCanvas` in `src/gfx/sprites.js`. Everywhere else `document`, `window`, `globalThis`, `navigator`, `self`, `frames` and `opener` are banned words. `location`, `pushState` and `replaceState` are banned in every file, the allowed files included. The string `'beforeunload'` appears only in `src/core/platform/window-web.js`. `'unload'`, `onunload` and `onbeforeunload` appear nowhere. | Path-scoped name ban                                                                                                                                                                                                                                                                                                                                                                                                     |
| S6  | The hero's name and all save-derived or typed text is drawn only with `fillText` through `TextDraw`. It never reaches a DOM property, a file name, a storage key or a URL. Export file names are built from fixed words, the slot digit and clock digits only, and must match the pattern in 3.22.                                                                                                                                                                                                                                                                                      | S5 makes DOM text impossible outside the platform files; those are reviewed by hand. Unit test on the name builder                                                                                                                                                                                                                                                                                                       |
| S7  | Audio file paths are built in exactly two places (`src/audio/music.js`, `src/audio/voice.js`) as `'music/' + id + '.mp3'` and `'voice/' + id + '.mp3'`, after `id` is found in `TRACK_IDS` or the registered voice id list. Never from save data or input. `new Audio` and `createElement('audio')` are banned elsewhere.                                                                                                                                                                                                                                                               | Path-scoped name ban, unit test on the path builder                                                                                                                                                                                                                                                                                                                                                                      |
| S8  | `localStorage` only in `src/core/platform/storage-local.js`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Path-scoped name ban                                                                                                                                                                                                                                                                                                                                                                                                     |
| S9  | All loaded or imported data goes through `Save.parse` (5.2). No other code reads storage or files. `JSON.parse` and `JSON.stringify` appear only in `src/game/save.js` and `src/core/debug.js` (options parse through `save.js`). `FileReader`, `Blob`, `createObjectURL` and `revokeObjectURL` appear only in `src/core/platform/files-web.js`. Inside `save.js`: no `Object.assign`, `...`, `for...in`, `Object.keys`, `Object.entries`, `Object.values` or `getOwnPropertyNames`.                                                                                                    | Path-scoped name bans                                                                                                                                                                                                                                                                                                                                                                                                    |
| S10 | The condition mini-language and all story data are interpreted by fixed parsers. Data never selects a function to call except through the registry by a whitelisted id.                                                                                                                                                                                                                                                                                                                                                                                                                 | Review, unit tests                                                                                                                                                                                                                                                                                                                                                                                                       |
| S11 | The built HTML carries the policy below, with the two hashes filled in by the build.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | The build compares hashes with the bytes in the file; the smoke test compares the whole policy string                                                                                                                                                                                                                                                                                                                    |
| S12 | No secrets, keys, tokens, personal data, e-mail addresses or machine paths anywhere in the repo or the build. `BUILD` holds a version only.                                                                                                                                                                                                                                                                                                                                                                                                                                             | Pattern scan for key-like strings and `@` addresses. Also scans the built files for `/Users/`, `/home/`, `/tmp/`, `/var/folders/`, `C:\` and `file:///`. The scan covers the bytes of every file under `release/`, sound files included                                                                                                                                                                                  |
| S13 | The game names none of the tools used to make it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Word list scan (the optional list `tools/s13-words.txt`, which never ships; in a tree without it S13 checks nothing and its summary line says so) of `src/` and of the bytes of every file under `release/`, sound files included. In a release file every word of the list, of any length and in any case, is looked for inside each run of 8 or more printable characters, with no letter, digit or `_` on either side |
| S14 | Only the `release/` folder is given to a player or placed inside a store wrapper. The debug build, `out/`, source, tests and tools are never shipped. The release review names the SHA-256 of `lampfarer.html`; the file a player receives must match it.                                                                                                                                                                                                                                                                                                                               | Stage `package`; the release review                                                                                                                                                                                                                                                                                                                                                                                      |
| S15 | The game collects nothing and contacts nothing. It stores only the keys of 3.22. It reads no detail of the player or the device beyond the window size: not the user agent, platform, language or time zone. A gamepad's `id` string is never stored, drawn or logged. Errors are counted, not kept: no message, stack or URL is written to storage, a save or an export. The export file holds the fields of 5.2 and `check`, nothing else.                                                                                                                                            | The request recorder; the storage-keys check; review of the platform files                                                                                                                                                                                                                                                                                                                                               |
| S16 | `__LF`, `defineDebug`, an import of `core/debug.js`, an import of a `*.debug.js` file, or an import of a file whose name starts `zz_` appears only in `src/core/debug.js` and `*.debug.js` files. `lf:debug` appears only in `src/main.js`.                                                                                                                                                                                                                                                                                                                                             | Path-scoped name ban                                                                                                                                                                                                                                                                                                                                                                                                     |

**How `check-forbidden.mjs` works.**

1. It reads each file's tokens from the TypeScript parser (`typescript`, a pinned
   development dependency; `tools/lib/lexer.mjs` flattens the tokens into one list), which
   tells comments, string and template literals, regex literals and code apart from the
   grammar itself. A banned name is matched as a whole identifier in code, or as the whole
   content of a string literal (so `x['innerHTML']` is caught), and a name written with an
   escape (`\u0065val`) is the name. A template with `${...}` parts gives its text where it
   starts. A file the parser cannot read is a `[lexer]` problem. Words inside longer
   strings are not matched, so a dialogue line may say "fetch".
2. It scans three things: every file under `src/` with the path-scoped rules;
   `tools/template.html`; and both built HTML files with the global rules and the URL
   scan. Under `tools/` and `tests/` it bans `bypassCSP` and esbuild's `serve`.
3. There is no inline exemption comment. Exceptions exist only as path entries in one
   table at the top of the checker. A change to that table is listed in the area's
   report and reviewed as a security change.
4. It prints the number of files scanned, and fails if that number is zero or lower than
   the content index's count.
5. `tests/unit/kernel.forbidden.test.mjs` runs it over fixture files: every banned name
   must fail, and a set of allowed look-alikes must pass.
6. Its limits: it catches mistakes, not intent. It does not see a name put together at
   run time, or the global object reached under another name. For `eval` and for network
   calls the policy is the control. For the rest the control is S5 and review of the few
   files S5 allows.

The policy:

```text
Content-Security-Policy:
  default-src 'none'; script-src 'sha256-<script>'; style-src 'sha256-<style>';
  img-src data:; media-src 'self'; connect-src 'none'; font-src 'none'; object-src 'none';
  worker-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'
```

Checked in Chromium on `file://`: under `media-src 'self'` a local `music/x.mp3` beside
the HTML loads, and `localStorage` reads back. The hash-based `script-src` and
`style-src` are proved by the smoke test. For Safari on the Mac this is not recorded (section 10).

On a page opened from disk, Chromium treats every local file as the same origin, so `media-src 'self'`
allows any local file, not only `music/` and `voice/`. That gives an attacker nothing: only `voicePath`
(`src/audio/voice.js`) and `musicPath` (`src/audio/music.js`) choose what the page loads, the page cannot read a
sound's samples back, and `connect-src 'none'` stops anything leaving the page.

Both builds carry the same policy; only the script hash differs. The smoke test compares
the whole policy string with the expected one in both files, and fails on any policy
violation.

The policy never gains `'unsafe-inline'`, `'unsafe-eval'`, `'unsafe-hashes'`,
`'wasm-unsafe-eval'`, `*`, a host name, or a scheme (`blob:`, `data:`, `filesystem:`,
`http:`, `https:`) in any directive, beyond the `img-src data:` already there. Tests
never use Playwright's `bypassCSP`. Any other change to the policy needs a security review
before it is built.

One exception is agreed. If the Mac check (section 10, 1b) shows Safari refuses
`music/<id>.mp3` under `'self'`, `media-src` becomes `'self' file:`. No other directive
may name `file:`. S7 does not change.

A policy set by a meta tag does not stop the page navigating. So in every file, the
platform files included: no write to `location`, no `location.assign` or
`location.replace`, no `window.open`, no `pushState` or `replaceState`.

`createElement` is called only with the literal `'canvas'` (in `makeCanvas`) and with
`'input'` and `'a'` (in `files-web.js`). No `iframe`, `script`, `link`, `img`, `object`,
`embed`, `form`, `meta` or `base` element is created.

Code never sets a `style` attribute; the policy blocks it. Use property writes such as
`canvas.style.width`, or a class in the hashed `<style>`. The file input is hidden with
its `hidden` property.

If Safari cannot download a Blob (section 10, 1c), the agreed fallback is one read-only
`<textarea>` made in `files-web.js`, filled through `.value` and removed when closed.
`'textarea'` then joins the `createElement` list. A `data:` navigation, `window.open` and
`innerHTML` are not options.

### 7.2 Browser rules (Chrome and Safari on a Mac, opened by double-click)

Only Chromium can be tested here, so nothing below is optional.

| Do not use                                                                                                              | Use instead                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `ctx.filter`, `ctx.letterSpacing`, `ctx.fontKerning`, `ctx.roundRect`, `ctx.reset`, `createConicGradient`               | Cached sprites, `Paint.roundedRect`, plain gradients                                                                     |
| `OffscreenCanvas`, `createImageBitmap`, `ImageData` constructors in hot paths                                           | `makeCanvas`                                                                                                             |
| `fetch` or XHR of local files, `<script src>`, `<link href>` to files, module scripts, import maps                      | Everything inlined in the one HTML file                                                                                  |
| `AudioWorklet`, `MediaRecorder`, `decodeAudioData` of files, `createMediaElementSource`, `cancelAndHoldAtTime`          | Oscillators, buffers, gains, filters; `cancelScheduledValues` then `setValueAtTime`; `HTMLAudioElement.volume` for music |
| Regex lookbehind, `Array.prototype.toSorted` / `findLast` / `at`, `structuredClone`, `Object.hasOwn`, top-level `await` | Older equivalents                                                                                                        |
| Pointer lock, `navigator.keyboard`, clipboard API, Web Share, File System Access API                                    | Mouse position; a hidden file input and a Blob download through `Platform.files`                                         |
| Anything behind a flag or origin trial                                                                                  | -                                                                                                                        |

Must do:

- Audio starts only after a user gesture: `AudioSystem.unlock()` runs inside the first raw
  key or pointer event. Every `play()` promise is caught.
- `webkitAudioContext` and `webkitRequestFullscreen` are used when the plain names are
  missing. Fullscreen is requested inside the raw key event.
- The file picker and fullscreen go through `Platform.gesture(fn)` so they run inside a
  real input event.
- Gamepad: feature-detected and polled each step; absent or throwing means no gamepad.
- Keys are read by `event.code` (physical position), text by `event.key`.
- Storage can fail or vanish on `file://` in Safari. Every write is verified (3.22), the
  title screen always offers Import, and the pause menu always offers Export.
- Esc leaves fullscreen in every browser before the page sees it; `P` also pauses.
- Fonts: only the system stack in `TextDraw`'s font constant. No web fonts.

### 7.3 Performance rules (target: steady 60 fps at 1080p on a recent Mac)

| #   | Rule                                                                                                                                                                                                                                                                                                                                           |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | No allocation in per-step or per-frame code paths: no object or array literals, closures, `map` / `filter` / `forEach` with a new function, string building or spread inside `update`, `draw`, AI, collision, particles or projectiles. Use pools, module-level scratch objects and `out` parameters. Menus are exempt.                        |
| P2  | Everything static is drawn once to a cached canvas: tiles (chunks), sprites, glow, panels, static text.                                                                                                                                                                                                                                        |
| P3  | No `shadowBlur`, no gradient creation, no `measureText` per frame. `TextDraw` caches measurement and wrapping.                                                                                                                                                                                                                                 |
| P4  | Pool sizes are fixed: 3000 particles, 256 projectiles, 128 enemies, 64 lights per frame, 96 floating texts, 64 pickups. A full pool drops the request. No unbounded list anywhere.                                                                                                                                                             |
| P5  | Cull by `Camera.inView` before drawing or emitting effects.                                                                                                                                                                                                                                                                                    |
| P6  | The light mask is drawn at one quarter of the logical size and scaled up.                                                                                                                                                                                                                                                                      |
| P7  | The sprite cache has a budget of 48 million pixels at render scale, least recently used first out. `__LF.timings().spritePixels` reports it.                                                                                                                                                                                                   |
| P8  | Budget per step on the target machine: update under 2 ms, render under 6 ms, at 40 enemies, 150 projectiles and 1500 particles. The smoke test runs a stress room on the manual clock, fails if the update alone averages above 4 ms in this container, and reports render time without gating on it (headless rendering here is not the Mac). |
| P9  | No work at import time. Art generation happens in `boot` behind the progress ring, or lazily on first use.                                                                                                                                                                                                                                     |
| P10 | At most about 60 `fillText` calls per frame during play.                                                                                                                                                                                                                                                                                       |

### 7.4 Art rules (so nine content areas look like one game)

- Light comes from the upper left. Use `Paint.blob` / `Paint.poly`; they shade and outline
  correctly.
- Outline: `Paint.outlineOf(hex)`, 2 px, never black.
- Colors come from `Palette.region(room.region)` and `Palette.ui`. The hero's shots, Kindle
  flames and lit braziers use `Palette.hero` and nothing else may use those golds.
- Every solid thing sets `shadow`.
- Anything that glows sets `light` and draws its bright core in `drawGlow`.
- Enemy and boss tells are readable in silhouette: a pose change plus a `Telegraph`.
- Puzzle links show the group glyph and color (3.7).

### 7.5 Options and accessibility (`Options`, stored in `lf1.options`)

| Key                               | Type and range                         | Default            | Effect                                                               |
| --------------------------------- | -------------------------------------- | ------------------ | -------------------------------------------------------------------- |
| `master`, `music`, `sfx`, `voice` | number 0..1, step 0.05                 | 0.8, 0.6, 0.8, 0.8 | Bus volumes. `M` toggles `muted`                                     |
| `muted`                           | bool                                   | false              |                                                                      |
| `musicSource`                     | `auto` / `synth`                       | `auto`             | `synth` never touches music files                                    |
| `shake`                           | number 0..1.5, step 0.1                | 1                  | Scales all camera shake. 0 = none                                    |
| `flashes`                         | `full` / `reduced`                     | `full`             | Reduced: flash alpha at most 0.25, at most 3 per second, no strobing |
| `aimLine`                         | bool                                   | true               | Faint line from the hero toward the aim point                        |
| `holdToFire`                      | bool                                   | true               | False: `shoot` toggles firing on and off                             |
| `textSpeed`                       | `slow` / `normal` / `fast` / `instant` | `normal`           | Dialogue typewriter                                                  |
| `keyHints`                        | `auto` / `kbm` / `pad`                 | `auto`             | Which button names are shown                                         |
| `quality`                         | `auto` / `low` / `medium` / `high`     | `auto`             | Render scale cap (3.6)                                               |
| `backupReminders`                 | bool                                   | true               | The "good moment to export a backup" toasts (3.22)                   |
| `difficulty`                      | in `DIFFICULTIES`                      | `adventure`        | Stored in the save, not here; shown on the same screen               |

Fullscreen is not stored; browsers only allow it from a key press. Other access points
built into the design: every puzzle link has a glyph as well as a color; every danger
has a shape on the ground as well as a sound; every puzzle room has hints and a reset;
all text is drawn at 16 px or larger at 1× scale; menus work with keyboard, mouse or
gamepad alone.

**The page.** `tools/template.html` has a `<noscript>` message ("Lampfarer needs
JavaScript. Turn it on for this page, then reload the page to play."). The canvas has
`role="application"`, the label "Lampfarer, the game" (`aria-label`), `tabindex="0"` so
the keyboard can reach it, and fallback text inside it. When the focus came from the
keyboard, `canvas:focus-visible` in `tools/style.css` draws a ring of 2 CSS pixels in
light amber just inside the edge (WCAG 2.2, 2.4.7, Focus Visible); a mouse click shows
none. `tests/e2e/kernel.focus.mjs` checks the focus and the ring.

**Known limit: no live region.** Rule S6 (7.1) keeps save-derived and typed text out of
the page, so the page has no live region, and a screen reader hears only the canvas's
label. The game itself is drawn on the canvas. No screen reader or other assistive
technology has been tried.

### 7.6 One way to do one job

Each job below has one shared helper. Code imports it; a second copy is a defect
(`docs/STANDARDS.md` 9).

| Job                                               | The one way                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep a number within a range                      | `clamp(value, min, max)` and, for a value that may not be a number, `clampedNumber(value, fallback, min, max)`, in `src/core/mathx.js`                                                                                                                                                                      |
| Keep the view inside a room on one axis           | `clampAxis(center, room, view)` in `src/core/mathx.js`, with `VIEW_SLACK`                                                                                                                                                                                                                                   |
| Read a tool's command line                        | `readCommandLine(spec)` (or `parseCommandLine(argv, spec)`) in `tools/lib/cli.mjs`: Node's `util.parseArgs`, strict, with the tool's usage line on an error                                                                                                                                                 |
| The size budget of the built files                | `SIZE_BUDGET` in `tools/lib/size-budget.mjs`                                                                                                                                                                                                                                                                |
| A full turn in radians                            | `TAU` from `src/core/mathx.js`; never `Math.PI * 2`                                                                                                                                                                                                                                                         |
| How light a color reads                           | `Paint.luma(hex)` in `src/gfx/paint.js`                                                                                                                                                                                                                                                                     |
| Colors and rounded rectangles in widgets and text | `Paint` (`Paint.mix`, `Paint.rgba`, `Paint.roundedRect`), not local color arithmetic                                                                                                                                                                                                                        |
| The width of a key hint                           | `Widgets.keyHintWidth(action, label)` in `src/ui/widgets.js`, which `Widgets.keyHint` and the screens' footer both use                                                                                                                                                                                      |
| The width of a cost                               | `Widgets.costWidth(cost, measure?)` in `src/ui/widgets.js`: the width `Widgets.cost` draws, from the same per-entry helper, without drawing. `Widgets.cost` returns the same number, and the journal's Gear tab (`gearCostRow` in `src/ui/screens/journal.js`) uses it to lay out the line under the cost   |
| Whether an id is a registered sample track or bed | `isSample(type, id)` in `src/audio/engine.js`, for the music and ambience players                                                                                                                                                                                                                           |
| A level that moves in straight lines (a duck)     | `makeRamp(params)` in `src/audio/engine.js`: the music's, the ambience's and the effects' ducks all use it                                                                                                                                                                                                  |
| A rest at a Waystone                              | `restAt(room)` in `src/world/objects.js`                                                                                                                                                                                                                                                                    |
| Random numbers                                    | `Rng.game`, `Rng.fx`, `Rng.generator(key)` (section 0); `Math.random` is banned                                                                                                                                                                                                                             |
| Game time                                         | `Clock` and the fixed step (section 2); wall time only through `Platform.wallTime()`                                                                                                                                                                                                                        |
| Read saved or imported text                       | `Save.parse` (5.2, rule S9)                                                                                                                                                                                                                                                                                 |
| Check that data from outside is a record          | `isRecord(value)` in `src/core/const.js` (an object, not null, not an array), before any field of a save, the options or other outside data is read; `src/world/puzzle-core.js` keeps a copy of the same name and meaning because it imports nothing (1.4)                                                  |
| Read a condition                                  | `Condition.parse` in `src/game/flags.js`; the story checker uses it too                                                                                                                                                                                                                                     |
| Where a tool may write                            | `safeOut(folder, extraRoots?)` in `tools/lib/util.mjs` (section 6, "Tool safety")                                                                                                                                                                                                                           |
| A file path made from a file URL                  | `fileURLToPath()` from `node:url`; never a URL's `pathname` or `import.meta.url` cut by a string method, which keep `%20` for a space (the lint refuses both, `docs/STANDARDS.md` 2)                                                                                                                        |
| Every file under a folder, in a fixed order       | `walk(dir)` in `tools/lib/util.mjs`                                                                                                                                                                                                                                                                         |
| A SHA-256 in a tool                               | `sha256` and `sha256hex` in `tools/lib/util.mjs`                                                                                                                                                                                                                                                            |
| Read or check a SHA-256 manifest                  | `readManifest(file)` in `tools/lib/manifest.mjs`, the one reader of the `<sha256>  <path>` format; `verifyManifest(folder, manifestFile)` checks a folder against a manifest, and `checkPinnedSounds(folder, manifestFile)` checks a folder of music or narration takes against the manifest that pins them |
| Open the built game in a browser                  | `loadPlaywright()` and `openPage()` in `tools/lib/browser.mjs`                                                                                                                                                                                                                                              |

---

## 8. How to add

Every recipe: add **one new file** in your directory, call `defineX`, build with
`--out out/<name>`, look at it with `tools/shot.mjs`, add a unit or e2e test if it has
logic. Never edit an index.

**An enemy** (gameplay). `src/game/enemies/<kind>.js`: `defineEnemy(kind, {...})` (3.17). Use
`Behavior.*` for movement and shots, `Telegraph.*` before anything that hurts. Add
`enemy.<kind>.name` to your strings file. Ask levels to add its `xp` and `drops` rows. Place
it in a `zz_gp_*.js` test room.

**A world object** (objects). `src/world/objects/<type>.js`: `defineObject(type, {...})`
(3.16). Puzzle types draw from `room.puzzle` and call `room.act`; they hold no logic. Other
types use `room.save(o)` for their one saved boolean. A new _type_ (not in DESIGN 6.3)
also needs a row in puzzle-core's solidity table: change `puzzle-core.js` and re-run the solver.

**A room** (levels). `src/world/rooms/<roomId>.js`: `export default {...}` (4.1). Run
`node tools/validate-rooms.mjs` and `node tools/solve.mjs --room <roomId>`. Add the
written solution to `docs/LEVELS.md`.

**A boss** (bosses). `src/game/bosses/<kind>/<kind>.js`: `defineBoss(kind, {...})` (3.18).
Helpers go in `_*.js` files beside it. Use `Boss.part` for hands and weak points and
`Boss.stagger` for damage windows. The arena room is levels's, with `{ type: 'boss', kind }`.
The intro and defeat cutscenes are story's.

**A panel painting** (gfx). `src/gfx/panels/<panelId>.js`: `definePanel(id, { layers })`
(3.7). The id must be in `PANEL_IDS`. Paint with `Paint.*` and `Rng.generator(key)`.

**A sound effect** (audio). `src/audio/sfx/<group>.js` (several per file is fine):
`defineSfx(id, { build })` (3.10). The id must be in the table of 3.10. Layer a click, a
body and a tail.

**A music track** (audio for the fallback; the recording for the file). Fallback:
`src/audio/tracks/<trackId>.js` with `defineTrack`. File: put `<trackId>.mp3` in
`assets/music/`; the build copies it. The id must be in `TRACK_IDS`.

**A UI screen** (ui). `src/ui/screens/<id>.js`: `defineScreen(id, {...})` (3.19). Declare
widgets in `layout`, draw in `draw`. Strings go in `src/story/strings/ui.js`. The id must
be in the table of 3.19, or ask for a new row.

**A cutscene** (story). `src/story/cutscenes/<id>.js`: `defineCutscene({...})` (4.3). The id
must be in `CUTSCENE_IDS`. Run `node tools/validate-story.mjs`. Remember the skip rule:
state changes only through `flag`, `say`, `music` and `actor` steps.

**A string**: add the key to your area's file in `src/story/strings/`. **A flag**:
`defineFlags([...])` in `src/story/flags.js` (story) or `src/world/data/flags.js` (levels).
**An effect preset**: `src/gfx/fx/<group>.js` with `defineFx` (gfx), or a prefixed one in
your own directory.

---

## 9. Design clarifications

Where DESIGN.md contradicts itself (1 to 5) or leaves a rule open (6 onward), this is
what the code does.

### Contradictions

1. **View height against room height.** The view is 13.5 tiles tall but a standard room
   is 14. Settled: a room at most one tile larger than the view on an axis does not
   scroll; it is centered and cropped by 10 px at top and bottom (3.5). Puzzle rooms stay
   on one still screen.
2. **Blink distance.** 6.1 says Windstep crosses up to 3 tiles; 6.5 says the landing is
   within 3.2 tiles, which cannot clear a 3-tile gap from a standing start. Settled for
   the player: the rule is counted in **gap tiles**. A blink crosses 1 to 3 gap tiles
   (`pit`, `water`, `lava`) in a straight line if the tile after them is walkable, and
   lands on that tile, however far the hero stood from the edge. `Puzzle.blinkDest` is
   the grid rule; `room.blinkTarget` applies it to any angle. A normal dash stays about
   3 tiles.
3. **Where text lives.** Section 12 puts all player text in `src/story/`; section 6.2
   puts room names, hints and sign text in room files. Settled: inline English stays
   where 6.2 shows it and every such text has a derived key a translation can override
   (3.20). The keyed table is still the single source for translation.
4. **Death and Waystones.** 4.4 says death returns the hero to the room entrance; 6.3
   says a Waystone sets the respawn point. Settled: death returns to the entrance of the
   current room. The Waystone point is used for boss arenas (as 4.4 says), for
   "Return to Waystone" in the pause menu, and for fast travel.
5. **Slots and autosave.** DESIGN 11 says autosaves share the slot, which can be read as
   "3 slots plus autosave". Settled as DESIGN says: three slots, autosave writes the
   active slot. Added for recovery: each slot keeps one backup of its previous good
   contents, restored automatically if the main copy is damaged (3.22).

### Rules DESIGN leaves open

**6. Reset.** Reset restores all puzzle state of the room to how it was on entry:
blocks, changed tiles (bridges, filled pits), mirrors, runes, switches, braziers,
timers and non-permanent brambles. It also returns the hero to the spawn they entered
by, so the state after a reset is exactly the state of a fresh entry by that spawn
(solved or not, with the latches opened so far), which the solver has checked. Because a player
can trap themselves away from the rune, reset is also available by holding `R` (0.8 s) and
from the pause menu, in any puzzle room, solved or not (`Play.resetPuzzle()`).

**7. No soft-lock outside puzzles.** The pause menu always has "Return to Waystone".

**8. Solved rooms.** Once solved, the goal groups read ON forever. On a later visit the
pieces are back at their start positions but the goal's gates and doors are open and
its inputs glow steadily.

**9. What stops a beam.** DESIGN's list omits brambles, torches and other solids. Every
solid object stops a beam, except mirrors (turn it) and receptors and switches
(absorb it). Burning a bramble can therefore open a beam's path.

**10. Pots, nodes and permanent brambles in puzzle rooms** are not allowed (4.1). A
broken pot would remove a stopper that reset cannot restore.

**11. Enemies in puzzle rooms** never press plates. The solver treats enemies as absent
(they can always be killed first); reset makes that safe.

**12. Doors** with a `group:X` lock and no `latch` follow the signal. All others stay
open once opened.

**13. Switches and beams.** A beam flips a toggle switch once on arrival; it holds a
timed switch on while it hits.

**14. Timed braziers** stop counting once their whole group is lit.

**15. Signals** are settled by repeating the evaluation up to 8 times; a room that cannot
settle is a design error the validator rejects.

**16. `heart` loot** is not defined in DESIGN. Decided: a heart gives +10 max health for
good and a full heal; at most 6 exist.

**17. Gear "per level"** means per upgrade: level 1 gear gives no bonus, level 5 gives
four steps.

**18. Stacking.** Bonuses to the same stat add, then multiply the base once (3.14).

**19. Numbers DESIGN does not give**: base move speed 180 px/s, hero radius 12 px, hurt
invulnerability 0.8 s, base crit chance 0 (Luck and Deadeye add to it), the
difficulty table in 3.13, interact range 56 px, pickup pull 70 px.

**20. Nodes** come back after the hero's next return to Hearthglade. A cleared room stays
cleared for the same span. Finished waves never repeat.

**21. `enemy.group` and `waves.lock`** mean what 4.1 says.

**22. Region ids and codes**: data uses the full id (`thornwood`), room ids use the code.

**23. Missing music files and the console.** The game shows no error. Chrome itself
prints one "Failed to load resource" line per missing file, which game code cannot
prevent (tested). See question 2.

**24. Bounties** pay at once when completed; the notice board lists them and their state.

---

## 10. Questions and answers

The questions the design raised, and how each was settled. What is not yet checked is
said so.

1. **Safari and Chrome on the Mac**: no automated test has run in either, and the safe fallbacks stay in.
   The project owner played the game through in Chrome on a Mac and tried it in Safari and Firefox, where it
   works correctly; none of the points below was recorded for that play. From a double-clicked file, in Safari
   and in Chrome, these are not recorded:
   (a) does `localStorage` survive quitting and reopening the browser;
   (b) does Safari load `music/<id>.mp3` under `media-src 'self'`;
   (c) do the file picker for Import and the download for Export work from the canvas UI
   in Safari;
   (d) does Safari report a gamepad on a `file://` page;
   (e) after moving or renaming the game folder, are the saves still there;
   (f) do the debug and release builds see the same storage? (This decides how much the
   separate `lf1d.` prefix matters, not whether it is done.)
2. **Missing music and the console.** Probing stays at run time, one track at a time, when
   the track is first asked for (3.10). The browser tests use silent stub MP3s, plus one
   fallback run that accepts exactly Chrome's own missing-file lines.
3. **Hold-R reset and "Return to Waystone".** Both stay.
4. **Hearts.** As defined in section 9, item 16. The item is named "Heartwax"; the loot
   key stays `heart`.
5. **Difficulty and base numbers.** Starting values, kept in one table (`TUNING`, 3.13)
   for tuning after playtests.
6. **Who draws creatures.** The area that owns the behavior draws it. The gfx area may
   repaint any enemy or boss (1.3).
7. **Content areas.** The code is built as independent content areas (1.1), each its own
   content set (1.5).
8. **Credits.** The credits list (`src/story/_credits.js`) is the one place names appear.
9. **Voice.** 42 narration ids, one narrator. The recordings are in
   `assets/voice/<id>.mp3`, pinned by `assets/voice/MANIFEST.sha256`, and are not kept in
   git, like the music. The release ships exactly the pinned set (6). The browser tests
   accept a missing file for an id in `src/story/voice.js` only (6, the request recorder),
   so the gate also passes on a checkout with no recordings.
10. **Size budget.** As in section 6.
11. **Sound-file caps.** 12 MB per music file, 2 MB per voice file (section 6).
12. **esbuild.** Pinned at 0.28.2 (section 6).

Security and recovery review points, settled:

- The `beforeunload` listener of 3.22 is allowed for the close warning only. The save on
  hide uses `visibilitychange` and `pagehide` (3.22, 5.3, S5).
- The `.pre` storage key is allowed under the conditions in the "Pre-update copy" row of
  5.2, and so are the dated export file names, with the pattern and the clock rules in
  the file rules of 3.22.
- `releases/<BUILD>/` is committed without its MP3s (section 6, "Releases").
