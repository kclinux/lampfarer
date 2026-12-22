# Lampfarer

**Carry the flame. Come home.**

Lampfarer is a free, original top-down fantasy action-adventure. Its source code is public to read, but it is not open source: see [License](#license). You are the last apprentice Warden of the valley of Hearthmere. You move, aim and shoot, dash, solve puzzles, grow your Warden, and face three lost Wardens and a giant guardian to bring back the flame.

The whole game is one HTML file. It runs offline in your browser and makes no network requests.

Lampfarer was made by Kyle and his team of AI assistants. It is a demonstration of what that team can do. See [How it was made](#how-it-was-made).

## Not checked yet

Please read this first.

- The game was made for a desktop browser. The automated tests ran in Chromium, the open-source browser Chrome is built on, without a window, once on Linux and once on a Mac. The project owner has played it by hand in Chrome on a Mac, with a keyboard and a gamepad. Safari, Firefox, Edge and a Windows PC were not tested, and no test has run with a real gamepad. The game may work in them, or parts of it may not.
- It has been run by test programs and automatic checks. One person has played it through by hand, from the first room to the credits: the project owner. Nobody else has.
- No screen reader or other assistive technology has been tried. The page gives the game screen a name for a screen reader, but the game is drawn on a canvas, and a screen reader hears only that name.
- Controls cannot be remapped. The keys and buttons are fixed, and no option changes them.
- The design aims for about 60 to 90 minutes on a first play-through. That is a design aim, not a measured time.

## Play it

1. Open the **Releases** page of this repository and download `lampfarer-<version>.zip` from the newest release, where `<version>` is the version number. The release also lists `SHA256SUMS` and the release notes.
2. Unzip it. The folder holds `lampfarer.html`, a `voice/` folder, the player's guide, and `SHA256SUMS`. Keep the `voice/` folder next to `lampfarer.html`: it holds the narration for the cutscenes. The game still plays without it: the cutscenes show their captions without a narrator. The game makes its own music, and the release has no music files.
3. Open `lampfarer.html` in a desktop browser. Chrome is a good first choice, because the automated tests ran in the engine it is built on (Chromium). Drag the file onto the browser window, or right-click it, choose Open With, then choose the browser.
4. Pick **New Game**, make your Warden, and press Begin. Press F for full screen.

Nothing to install. No account. No internet needed.

### Check the download (optional)

The release lists `SHA256SUMS`, the SHA-256 checksum of the ZIP. To check the ZIP, put `SHA256SUMS` in the same folder and run `shasum -a 256 -c SHA256SUMS` on a Mac, or `sha256sum -c SHA256SUMS` on Linux, from a terminal in that folder. On Windows, run `Get-FileHash -Algorithm SHA256 lampfarer-<version>.zip` in PowerShell and compare the result with the list; PowerShell prints capital letters, and the case does not matter. The unzipped folder holds its own `SHA256SUMS`, with a checksum for each file in it, and it is checked the same way from a terminal in that folder.

### Controls

| Action                        | Keyboard and mouse        | Gamepad                        |
| ----------------------------- | ------------------------- | ------------------------------ |
| Move                          | W A S D or the arrow keys | Left stick                     |
| Aim                           | Mouse                     | Right stick                    |
| Shoot                         | Left mouse button (hold)  | Right trigger                  |
| Class skill                   | Right mouse button or Q   | Left trigger or right bumper   |
| Dash                          | Space or Shift            | A or left bumper               |
| Interact, talk, turn a mirror | E                         | X                              |
| Hint for this room            | H                         | Y                              |
| Reset the puzzle in this room | Hold R                    | none (use Pause, Reset puzzle) |
| Journal                       | Tab or I                  | View                           |
| Pause                         | Esc or P                  | Menu                           |
| Full screen                   | F                         | none                           |
| Mute                          | M                         | none                           |

Menus work with the keyboard, the mouse and a gamepad. In menus, Q and E (or the shoulder buttons) turn the pages. Gamepad buttons are for a pad with the standard layout. The project owner used a real pad when playing the game through; no test has run on a real pad.

While you play freely, the game pauses by itself when the window loses focus or the page is hidden. A dialogue or a cutscene goes on.

## The player's guide

A full guide is in the download, as a PDF and as one offline web page:

- `Lampfarer-Players-Guide.pdf`
- `Lampfarer-Players-Guide.html`

It covers making your Warden, fighting, growing stronger, puzzles, saving, options and troubleshooting. Boss details are kept behind spoiler headings.

## Saving

- There are three save slots. The game saves on entering a room, at a Waystone, after a boss, after a gear upgrade, after a quest reward, after an Ember Ring win, and when you quit or close the page. Pause, Save saves by hand. If the browser's storage is full, the saves already in it can still be read and loaded, and a new save shows "Not saved".
- Saves live in your browser, for the page you opened. They are not in the game file. Clearing the browser's site data can remove them, and a private window may not keep them.
- **A file opened from disk shares its saves with other files.** In Chromium, the browser Chrome is built on, every local file you open gets one shared storage area. Any other HTML file you open from your disk can read, change or erase the game's saves, and all of those files share one storage quota. The automated checks confirmed this in Chromium; other browsers were not checked and may differ. Keep other files you do not trust out of the same browser, and use Export as your backup.
- **Export a save file now and then.** Pause, Export writes a file such as `lampfarer-slot1-20261217-1430.wick.json` to your downloads folder. On the title screen, **Import** puts such a file into a slot. Export is the lasting backup, and the way to move a game to another computer.

### Updating to a new version

A new version is a new file, and your saves carry over only when the browser gives the new file the same storage as the old one (see above). To be safe:

1. In the old version, export each slot you want to keep: Pause, Export, or **Load Game** and then **Export to a file** for a slot.
2. Replace the old `lampfarer.html` with the new one, and keep the `voice/` folder beside it.
3. Open the new file and look at **Load Game**. If your slots are there, you are done.
4. If the slots are empty, use **Import** on the title screen for each file you exported.

## Credits

Made by Kyle and his team of AI assistants.

- Larry, coordination
- Cade, code and music
- Mazie, levels and puzzles
- Loren, story
- Vera, QA
- Knox, security
- Noah, recovery
- Paige, documentation

Thank you for carrying the flame.

## How it was made

Lampfarer was made by Kyle and his team of AI assistants. The code, graphics, levels, story and sound were all made by AI assistants under Kyle's direction. The narrator's voice is AI-generated; it is not a recording of a real person.

The team worked from a design written first, then built, checked and fixed the game in rounds. One automatic check, the test gate, runs before every release, and the release is refused if any part of it fails. At the last full run it held:

- 723 unit tests in 63 files, all passing (`npm test -- --only unit` prints the count);
- 39 browser test scenarios that play the real game, all passing (`npm test -- --only e2e` runs them);
- a puzzle solver that proved all 14 puzzle rooms in the game can be solved (17 with three test rooms) and checked its 154 stored solutions (`npm test -- --only rooms` prints both counts) against the puzzle rules, and a browser test that replays one solution per entrance of each puzzle room in the running game (35 replays);
- checks that the story data is sound (43 dialogues, 17 cutscenes, 28 codex entries; `npm test -- --only story` prints them);
- a check that two builds of the game come out byte for byte the same;
- a scan for forbidden content in the files.

The reviews of the game (security, QA and recovery) were done by AI assistants as well; no human expert has reviewed it. The gate does not replace a person playing it. See [Not checked yet](#not-checked-yet).

The game page also carries a strict content policy that refuses network access, and the release file holds no web addresses and no calls that reach the network.

## License

Lampfarer is free to play. Copyright (c) 2026 Agentic Plumb Line, LLC. All rights reserved.

You may download it and play it, free of charge, for your own personal, non-commercial use, and keep copies of the download for that use. Everything else is reserved: without written permission you may not copy, change, publish, share, sell, rent or otherwise distribute Lampfarer or any part of it, and you may not use any part of it in other works.

The source code is published so people can see how the game was made. As the one exception, you may copy the source code to your own computer, build the game from it and run its tests, only to review how it was made. That gives you no other permission to use it. The full text is in [LICENSE](LICENSE).

To ask for permission, use the contact form at agenticplumbline.com.

## Bugs, security and contributing

This repository is here to read and review. Report a bug as a GitHub issue; [CONTRIBUTING.md](CONTRIBUTING.md) says what to include. Report a security problem through the contact form at agenticplumbline.com, never as a public issue; see [SECURITY.md](SECURITY.md). Pull requests are not accepted.

## For developers

The license lets you review how the game was made: copy the source to your own computer, build it and run its tests. It does not let you change the game, share it or reuse any part of it. The steps below are for that review only.

You need Node 22 or newer. The game has no third-party code. Every tool used to build and check it is a development dependency, pinned exactly in `package.json`.

```sh
npm ci                        # once; installs the pinned tools
npx playwright install chromium   # once; the browser the browser tests drive
npm run build                 # writes dist/release/lampfarer.html and a debug build
npm test -- --strict          # the full test gate; runs every stage and exits non-zero if any fails
node tools/build-guide.mjs    # rebuilds the player's guide (PDF and HTML) into out/guide/
```

The browser tests and the guide build drive a headless Chromium browser through Playwright, which `npm ci` installs with the other tools (it is pinned in `package.json`; the browser itself is the separate step above).

The test gate has twelve stages and stays offline. Its lint stage runs seven checks (format, eslint, types, deps, members, dup and docs) and fails on an ESLint error, on ESLint warnings above the recorded baseline, and on any formatting, type, unused-code, unused-member or document finding, and on duplicated code above 3%. An eighth check, the npm audit, asks the npm registry, so the gate does not run it; `npm test -- --only lint --audit` runs it, and it fails on an advisory rated high or above (low and moderate advisories pass). GitHub runs `npm test -- --strict` on every push and pull request (`.github/workflows/gate.yml`): on Ubuntu 24.04 with the Node version `.nvmrc` pins and Chromium, with a token that can only read the repository, and with each action pinned to a full commit id. A second workflow (`.github/workflows/audit.yml`) runs the audit on every push and pull request and every Monday. The gate has also run on a Mac. When it was written, the workflow was checked once with actionlint and zizmor; those two tools are not part of the gate. The steps and the rules are in [`docs/TESTING.md`](docs/TESTING.md) and [`docs/STANDARDS.md`](docs/STANDARDS.md).

What this repository builds, and what it does not: from a copy of it you can build the game page (`npm run build` writes `dist/release/lampfarer.html`), build the player's guide (`node tools/build-guide.mjs`, into `out/guide/`), check a build folder against the checksum list the build writes (`node tools/verify-manifest.mjs <folder>`, which reads the folder's `release.sha256`, not the `SHA256SUMS` of the download) and run the test gate. The download ZIP on the Releases page is not made by a command in this repository. The maintainers assemble it in a step they run themselves, from the page, the 42 narration recordings, the guide and a checksum list, and they publish it with the ZIP's own checksum and the release notes. The narration recordings are not kept in git (`assets/voice/MANIFEST.sha256` pins them), so `npm run release` refuses to finish in a copy of this repository, because the pinned recordings are missing; it is the maintainers' command. The release notes give the SHA-256 of the game page, to compare with the SHA-256 of the page you build.

Where to read next:

- [`CHANGELOG.md`](CHANGELOG.md): what changed in each release.
- [`docs/QUALITY.md`](docs/QUALITY.md): what quality means here and how each practice is enforced.
- [`docs/TESTING.md`](docs/TESTING.md) and [`docs/GATE-RUNS.md`](docs/GATE-RUNS.md): every test and check, the counts of the last runs, and the gate's own stage lines from GitHub and from a Mac.
- [`src/README.md`](src/README.md): a tour of the game code and how one frame flows through it.
- [`tools/README.md`](tools/README.md): how to run each build, test and check tool.
- [`tests/README.md`](tests/README.md): how the unit, browser, golden and puzzle-proof tests fit together.
