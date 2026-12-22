# Changelog

All notable changes to Lampfarer are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the version numbers follow
[Semantic Versioning](https://semver.org/).

## [1.1.1] - 2026-12-22

A documentation release. No game code, level, story text, sound or picture changed; the game page
carries the new version number and is otherwise built from the same source as 1.1.0.

### Documentation

- **What has been tested, said correctly.** The README, the player's guide and the quality,
  testing, playing and architecture pages said that other browsers were untested and that nobody
  but the project owner had played the game. The project owner has played it through by hand in
  Chrome on a Mac, with a keyboard and a gamepad, and has tried it in Safari and Firefox on a Mac,
  where it works correctly. The pages now say so. What the automated tests cover is unchanged: they
  run in Chromium without a window, with a stand-in for the gamepad. The play-through was of the
  1.1.0 page.

## [1.1.0] - 2026-12-22

The first public release. It follows 1.0.0, which was a private build.

### Added

- **Spoken narration.** The opening, the ending and the story captions have a narrator, with 42
  recorded lines that ship with the release in a `voice` folder next to `lampfarer.html`. The
  voice is AI-generated; it is not a recording of a real person, and the end credits say so
  ("Narration: an AI-generated voice"). A caption waits for its line to finish, and the pause
  menu holds the line where it is. While the narrator speaks, the other sound is lowered: the
  music, the ambience and the effects each drop to a set level so the voice stays clear. The music
  and the ambience come back a few seconds after the line, so they do not swell in the gap before
  the next spoken part, or at once after the last spoken part of a cutscene; the effects come back
  as soon as the line stops. If a file is missing the game plays as before, with captions only.
  The Voices volume in Options sets the loudness. The release tool pins the 42 files with
  `assets/voice/MANIFEST.sha256`. The loudness of the narration against the music was set by
  measurement. Kyle listened to all 42 recordings, heard both voices and chose the narrator. He has
  since played the game through with the sound on and kept no note of the mix of narration with
  music and effects, so how the mix sounds is not checked.
- **The player's guide.** Fourteen chapters and sixteen screenshots, from the first minutes to
  troubleshooting. It is written in `docs/guide/guide.md` and built into one HTML page and a
  PDF with `node tools/build-guide.mjs`.
- **The license.** `LICENSE` says Lampfarer is free to play and that all other rights are
  reserved. The source is published so people can see how the game was made. As the one
  exception, you may copy the source to your own computer, build the game from it and run its
  tests, only to review how it was made; that gives no other permission to use it. A matching
  notice sits at the top of the game page.
- **CONTRIBUTING and SECURITY.** `CONTRIBUTING.md` says the repository is here to be read and
  reviewed, what to put in a bug report, and that pull requests are not accepted. `SECURITY.md`
  says what counts as a security problem, how to report one, and that only the latest release
  is supported.
- **The test gate on GitHub.** `.github/workflows/gate.yml` runs `npm test -- --strict` on every
  push and pull request, on Ubuntu 24.04 with the Node version `.nvmrc` pins and Chromium. The workflow's token can
  only read the repository and holds no secret, the checkout keeps no token, and each action is
  pinned to a full commit id.
- **The game pauses when you leave it.** While you play freely, the pause screen opens by
  itself when the window loses focus or the page is hidden. A dialogue, a cutscene, a menu and
  the title are left as they are.
- **Documents for developers.** `docs/QUALITY.md` says what quality means here and how each
  practice is checked. A short tour of the code sits in `src/README.md`, `tools/README.md` and
  `tests/README.md`. `docs/TESTING.md` is a record of the full test run.
- **A test for document references.** Every reference in a code comment to a shipped document
  must name a file that exists, and the section or heading it gives must exist in that file.
- **A test that keeps placeholder text out of what ships.** No shipped document and no comment in
  shipped code may hold a `TODO`, `FIXME`, `XXX`, `lorem` or `[NEED: ...]` marker. The test
  fails the gate when one is left.
- **A more accessible page.** The canvas has a role, a text label and a tab stop, and shows a
  visible ring when the keyboard gave it the focus. The page shows a message when JavaScript is
  off. A known limit: the page has no live region, because text from a save may not enter the
  page, so a screen reader hears only the label. No screen reader has been tried.
- **New tests.** A full browser store keeps the saves in it readable
  (`kernel.storage.full.test.mjs`). The pause on leaving the window (`kernel.pause-leave.mjs`),
  the import file picker (`kernel.files.picker.test.mjs`) and the focus ring
  (`kernel.focus.mjs`) each have one. The scenario runner fails a build of all content when a
  scenario skips even one part. The release tool, the list of later kernels and the guide
  builder's refusal of a flag are tested. The story checker's test reads conditions with the
  game's own parser.

### Changed

- **The game was renamed Lampfarer.** The game was renamed on 2026-12-20 because its first name
  was already taken, and saves made before the rename still load.
- **The download is a GitHub release.** The game is a ZIP, `lampfarer-<version>.zip`, on the
  repository's Releases page, with a `SHA256SUMS` file for the ZIP and the release notes. The ZIP holds
  the game page, the `voice` folder, the player's guide as a PDF and as a page, and a checksum list
  of its own files. It holds no music files.
  The ZIP is not built by a command in this repository: the maintainers assemble it in their
  own release step. What a reader can build here is the game page (`npm run build`) and the
  guide (`node tools/build-guide.mjs`), and the release notes give the page's SHA-256 to compare
  with. `npm run release` needs the narration recordings, which are not kept in git, so it runs
  only where the maintainers keep them.
- **The checks are enforced.** The test run's lint
  stage now fails on any of seven checks: format, eslint, types, deps, members, dup and docs. An
  eighth, the npm audit, asks the network, so it is run apart from the gate.
  The type check covers the game, the tools and the tests in three programs, all in
  TypeScript's strict mode, and reads 0 errors in each. The members check reports a member of a
  shared object that no code reads. Unused
  code is removed and the unused-code check reads 0; among what went are an object pool module
  and a few helper functions that nothing called. Every exported function has a documentation
  comment, and the comments are true to the code. ESLint reads 0 errors and 453 warnings (size,
  complexity, depth, parameters), which the baseline below holds and may only lower. Some
  files are long: `src/game/save.js` has over 3,000 lines. Splitting the long files is work for
  after 1.1.0, with no date set.
- **The lint stage checks the tree that ships and holds warnings to a baseline.** ESLint's
  warnings (size, complexity, depth, parameters, loose types) may not rise above the counts
  recorded in `tools/eslint-warnings.json`, which only go down. A disable comment must give a
  reason. The duplication check also covers `tests/`. The audit covers every package, the
  development tools included, and fails at high or above. The gate does not run it, since its answer
  changes with the registry; `npm test -- --only lint --audit` does, and so does
  `.github/workflows/audit.yml`, on every push and pull request and every Monday. The audit run
  on 2026-12-21, the evening before the release, listed 5 packages of the development tools with
  low advisories and none at high or above; the game itself has no runtime package.
- **The gate opens every room.** The smoke stage ends with a sweep that opens each room of the
  game once, and fails on a room with an error, a missing object or a page problem. The gate
  still has twelve stages.
- **The release tool is stricter.** It refuses to cut a release when git lists any change,
  a changed file or a new one, wherever it is, and not only a change in the source folders.
- **The release pins the narration.** `npm run release` refuses unless `assets/voice/` holds
  exactly the files `assets/voice/MANIFEST.sha256` lists, and records their count and the
  manifest's SHA-256 in `BUILD.txt`. The same check serves the music folder when it has a
  manifest. `--no-music` leaves out the music only; the narration still ships.
- **Three cutscenes give a sound time to land before the narrator speaks.** `cs_colossus_phase2`
  waits 1.5 s after its flash, `cs_colossus_phase3` waits 0.8 s after its camera move, and the
  first line of `cs_hollow_open` starts at 2.0 s instead of 0.5 s. No words change.
- **No Python or shell tooling.** The gate has no Python or shell check, and Python is not
  needed to build or test the game.
- **Seed 0 is an ordinary seed.** The random number generator no longer swaps it for another.
- **Shared helpers.** One clamp, one clamp for a value that may not be a number (`clampedNumber`),
  one approach function and one value for a full turn (`TAU`) now serve the whole game, in place
  of local copies. Every name in the code is at least three
  characters and says what it holds, with a short list of named exceptions that lint enforces.
- **The audio boot is in `src/audio/audio.js`.** The sound engine imports no player.
- **The save's fields and version are unchanged; its format id and storage keys changed with the
  rename.** A save from 1.0.0 still loads: the game reads the 1.0.0 format id and copies the
  1.0.0 storage keys to the new ones once, leaving the old keys in place. The export file
  extension is still `.wick.json`, so exports from 1.0.0 and 1.1.0 look alike.
- **The build tools share one command-line parser,** and the guide builder, which takes no
  flags, refuses any flag with its usage line instead of ignoring it.
- **The puzzle proofs are keyed on the shape of each puzzle.** The solver checks that a fresh
  run writes the same proofs as the stored ones.
- **Whole-word names in all the code.** Names in `src/`, `tools/` and `tests/` are spelled out
  (`Registry`, `Condition`, `translate`, `duration`), and lint refuses a one- or two-letter name
  outside its list and fifteen abbreviations such as `obj`, `dur` and `cls`.
- **The code is type-checked in TypeScript's strict mode.** The game, the tools and the tests
  read 0 errors with `strict` on.
- **The version is 1.1.0.**

### Fixed

- **The Automatic detail setting.** Its detail level never changed, because the loop did not feed
  it the time each frame took. It now steps the detail down from the highest (2, then 1.5, then 1)
  when the game runs slowly for a few seconds, as its description says.
- **The kindling root story panel.** Its briars carry fewer blossoms, spaced unevenly, instead of
  one at every second step.
- **A thrown value that is not an error.** The log now shows the value, where it showed
  "undefined".
- **The slot picker.** If its question is gone when its button is pressed, the button now does
  nothing instead of failing.
- **Two boss name cards.** A boss met again showed two name cards at once. It now shows one,
  the kernel's card.
- **A hit at x = 0 or y = 0.** A hit that landed exactly on the zero line of a room counted as
  having no place. Its damage number appeared at the target, and the knight and the shardback
  did not read it as a blow they could block. It now counts where it landed.
- **The pickup pool.** With 64 pickups on the floor, another drop took the first slot, which
  could hold a new pickup. It now takes the oldest pickup's slot.
- **The smith screen.** The "N more Glim, N more Thornresin" line overlapped the second cost
  amount.
- **The room title banner.** On a return visit to a boss room, the banner overlapped the boss's
  name card.
- **A full browser store.** When the browser's storage was full or refused new writes, the game
  could not see the saves already in it. It now lists and loads them, shows "Not saved" for a
  new save, and changes nothing that is stored. Erase is refused while writes do not last, so a
  slot is never lost to a store that cannot keep the change.
- **The import file picker.** In a browser that does not report a picker closed without a file,
  the import could wait for ever, and then a guess ended it when the window got its focus back,
  which could drop a file that was chosen afterwards. Now only the picker's own events answer; the
  screen shows Back while it waits, and a file chosen after Back is still read.
- **The focus ring.** The game page took the outline away from the canvas, so a keyboard player
  could not see that it had the focus.
- **The journal's entries can now all be found.** Fourteen of the 28 entries, the people, places and
  foes the story tells you about, never came: only the tablets you read were written into the
  journal, so it stopped at 14 of 28. Each of the others now arrives when its moment in the story
  does, for example on meeting Maren or on defeating a Warden. When several come at once, the game
  tells them one after another, 1.5 seconds apart, so none is pushed off the screen. A saved game
  from an older build gets the entries it has earned when it loads, with no message for each, and
  loses nothing it held. Its save format is unchanged. The journal page that holds them is now called
  Notes, not Tablets, since it holds more than tablets.
- **A death in the step a door is taken.** A blow that killed you in the same moment you stepped
  through a door was lost: you walked on into the next room with no health, and the respawn never
  ran. The death now runs in full, in the room you fell in.
- **Presses during a hit's freeze.** The game freezes for a moment when you are hurt and when a foe
  or a boss falls, and a press made then was lost. A dash or skill press is now kept and takes
  effect when the freeze ends. Talking, the hint, the journal, pause and the reset hold work at
  once. The world stays frozen.
- **A room that fails to load.** If a room cannot be built, the game logs it once and takes you to
  the last respawn point, or the start room, or the title, with "The way is shut." Before, it tried
  again on every step. No room of the game fails; this is for a broken one.
- **The Tab key.** In a dialogue, a cutscene or the name field, Tab now moves the focus off the
  game, as on any web page. Before, the game stopped Tab everywhere, so a keyboard player could not
  leave the page with it. In play and in menus Tab is still the game's: it opens the journal.
- **Saves from 1.0.0 that a leftover entry could hide.** The game's start-up check writes a small
  test entry into the browser's storage and takes it out again. If that entry was left behind (a
  tab closed in between, two tabs starting at once, or a store that refuses removals), the one-time
  copy of the 1.0.0 saves to the new storage keys did not run, and the old saves did not show. It
  now runs.
- **The boss's journal entry is in the autosave.** The entry a boss's defeat earns was written one
  step after the autosave made at the defeat, so that save lacked it until the next save. It is
  now written first.
- **The Gear page's cost line.** On the journal's Gear page, what a piece still lacks (for example
  "57 more Glim, 3 more Thornresin") was drawn over the last cost amount in some fonts. It now has a
  line of its own under the cost, as on the smith's screen, laid out from the measured text so it
  fits whatever font the browser uses.
- **Enemy health bars.** They take their colors from the game's palette, a slight change of shade.
