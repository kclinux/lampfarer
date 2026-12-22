# src: the game code

Everything that runs in the player's browser is here. `tools/build.mjs` bundles `src/main.js` with esbuild into one HTML file (`dist/release/lampfarer.html`). The code is plain ES2020 modules, with no third-party code and no network access. The full design is in [ARCHITECTURE](../docs/ARCHITECTURE.md); this page is the map.

## What lives where

| Folder or file   | What is in it                                                                                                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main.js`        | The entry point. `boot()` starts the platform, installs the save module and the other kernels, locks the registry and starts the loop. It also pauses the game when the window loses focus or the page is hidden. |
| `core/`          | Small engine modules: registry, events, scenes, loop, clock, input, seeded random numbers, strings, options, the `Cue` seam.                                                                                      |
| `core/platform/` | The only places the game touches the browser: storage, files, window and raw input. A native wrapper would replace this folder.                                                                                   |
| `game/`          | The game rules: state `Game`, the play scene, hero and classes, enemies, bosses, combat, projectiles, pickups, quests, save and load.                                                                             |
| `world/`         | Rooms and what is in them: one file per room, the room runtime, the pure puzzle rules, world objects, collision, paths, economy numbers.                                                                          |
| `gfx/`           | Drawing: renderer, camera, palette, particles, lights and post effects, tile cache, plus the art (tilesets, sprites, effects, weather, panels).                                                                   |
| `audio/`         | Sound made at run time: engine and buses, synth helpers, sound effects, instruments, built-in music tracks, ambience beds, narration player.                                                                      |
| `ui/`            | The screen stack and widgets (`ui.js`, `widgets.js`) and every screen (`screens/`).                                                                                                                               |
| `story/`         | All player text and story data: strings, dialogue, cutscene scripts, codex, flags, the narration id list.                                                                                                         |

Three naming rules help when you browse:

- A file whose name starts with `_` is shared by its neighbors and is not content (for example `world/objects/_common.js`).
- A file ending `.debug.js`, and every file whose name starts with `zz_`, is in the debug build only (`tools/build.mjs` leaves them out of the release). That covers the `zz_kernel_*` files, which are the copyable sample of each content type, and the test rooms.
- Content registers itself. A content file calls `defineObject`, `defineEnemy`, `defineRoom` and the like when it is imported, and the build imports every content file it finds (ARCHITECTURE 1.5). There is no hand-written list.

## Where to start reading

1. `main.js`, which is short and shows the order things start in.
2. `core/loop.js` and `core/scenes.js`: the loop and the scene table. The two scenes, `title` and `play`, are defined in `main.js`.
3. `game/play.js`: the play scene. Its `step()` and `render()` are the frame.
4. `world/room.js` and `world/puzzle-core.js`: a room as it runs, and the puzzle rules under it.
5. One sample of each content type in a `zz_kernel_*` file, then a real one beside it.

ARCHITECTURE section 1 has the module map and the rules about which folder may import which (1.4). Section 3 has the interface of every module.

## How a frame flows

1. The browser calls the loop (`core/loop.js`) once per display frame. The loop adds the elapsed time to an accumulator and runs as many fixed 60 Hz steps as fit, at most five, so a slow frame never spirals (ARCHITECTURE 2.1).
2. Each step calls `Scenes.step()`. In the play scene that is `Play.step()` in `game/play.js`, which runs these in order (2.5):
   - read input (`Input.poll()`), then the top screen of the UI;
   - while the game is in the `playing` mode: the hero, the room (puzzle rules, objects, zones, waves), enemies and bosses, projectiles, contact damage, pickups, then the removals queued during the step, then quests;
   - the dialogue and cutscene runners, the camera, particles, lights, post effects and telegraphs;
   - the audio update, then the end of the input step.
3. After the steps, the loop calls `Scenes.render(alpha)`. `alpha` says how far the frame falls between the last two steps, so motion stays smooth on faster displays.
4. `Play.render()` collects the room's objects, the enemies, neutrals, hero, projectiles and pickups, and hands them to the renderer (`gfx/renderer.js`).
5. The renderer draws back to front: baked floor tiles from the tile cache, animated tiles, decals, shadows, the y-sorted things, overhangs, particles, the darkness mask with its lights, glowing particles, overlays, post effects, then the UI (3.6).

The core imports one module outside itself: `core/loop.js` hands each frame's timings to the renderer (`gfx/renderer.js`, `Renderer.frameTime`). The modules that sit in the middle of this talk through three seams, so the core never imports them: the registry (content looks itself up by type and id), the events bus (modules announce what happened by name), and `Cue` (audio, UI, save, dialogue and cutscenes bind their functions to it at boot; an unbound cue does nothing).

## Rules of thumb

- A step depends only on the seed, the save and the input. Time comes from `core/clock.js`, randomness from `core/rng.js`, never from the page.
- Content areas do not import each other. They meet through the registry, events and the kernel interfaces.
- The save format, the registry ids, the event names and `window.__LF` (the debug interface of the debug build) are contracts. Change them only with their documentation (ARCHITECTURE 3.1, 3.2, 3.23, 5).
- Every file starts with a header comment that says what it is for. Read it first.

Next: [`tools/README.md`](../tools/README.md) says how the game is built and checked, and [`tests/README.md`](../tests/README.md) how it is tested. The engineering rules are in [STANDARDS](../docs/STANDARDS.md).
