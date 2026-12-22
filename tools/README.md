# tools: build, check and look at the game

Everything here is Node (version 22 or newer) and runs from the project folder. None of it ships. The rules the tools follow are in [ARCHITECTURE section 6](../docs/ARCHITECTURE.md), and the checks they run are in [STANDARDS](../docs/STANDARDS.md) and [QUALITY](../docs/QUALITY.md). Run `npm ci` first.

## Where to start reading

- `build.mjs` shows how the game becomes one HTML file.
- `test.mjs` shows the gate: the twelve stages and which tool each one calls.
- `lib/` holds what the tools share. `lib/cli.mjs` reads every command line, `lib/util.mjs` holds the path and output-folder safety rules, and `lib/browser.mjs` opens a page in headless Chromium.

## Command lines

Every tool that takes flags reads them with one strict parser (`lib/cli.mjs`). An unknown flag, a flag without its value or a value given to a yes/no flag is an error that names the flag and prints the tool's usage line. `build-guide.mjs` takes no flags, and refuses any flag with its usage line before it builds anything.

A tool that writes files accepts an output folder only inside `out/` or `dist/` (or the temporary folder the gate makes). Tools that read a build take `--build <folder>`, the folder that `build.mjs --out <folder>` wrote.

## Build and release

| Tool                         | What it does                                                                                                                                                                                                                                                                                                                                                                                          | How to run it                                                                           |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `build.mjs`                  | Builds `release/lampfarer.html` and `debug/lampfarer-debug.html`, each one page with a hashed policy                                                                                                                                                                                                                                                                                                  | `npm run build`, or `node tools/build.mjs --out out/<name> [--content kernel,gameplay]` |
| `content-plugin.mjs`         | The esbuild plugin `build.mjs` uses. It builds the virtual modules `lf:content`, `lf:debug` and `lf:kernels`                                                                                                                                                                                                                                                                                          | Not run on its own                                                                      |
| `template.html`, `style.css` | The page the game is put into, and its style                                                                                                                                                                                                                                                                                                                                                          | Read by `build.mjs`                                                                     |
| `release.mjs`                | Runs the strict gate, builds, scans, and copies the result into `releases/<version>/`; refuses when git lists any change, or when a sound folder with a `MANIFEST.sha256` (music, voice) does not hold exactly the takes it lists. It makes no ZIP and does not build the guide. The narration takes are not in git, so it refuses in a copy of the public repository; it is the maintainers' command | `npm run release` (`-- --no-music` to release without the soundtrack files)             |
| `build-guide.mjs`            | Builds the player's guide from `docs/guide/guide.md` into `out/guide/` (HTML and PDF)                                                                                                                                                                                                                                                                                                                 | `node tools/build-guide.mjs`                                                            |
| `make-silent-mp3.mjs`        | Writes silent stand-in sound files for tests and local builds                                                                                                                                                                                                                                                                                                                                         | `node tools/make-silent-mp3.mjs --out out/<name>/music --ids title,ending`              |
| `verify-manifest.mjs`        | Checks a folder against its `release.sha256` or `MANIFEST.sha256` and prints counts                                                                                                                                                                                                                                                                                                                   | `node tools/verify-manifest.mjs <folder>`                                               |

## The gate

`npm test` runs these in order (`test.mjs`), each a stage. Most can also be run alone.

| Tool                  | Stage       | What it checks                                                                                                                   | How to run it                                                       |
| --------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `test.mjs`            | all         | The whole gate                                                                                                                   | `npm test`, `npm test -- --strict`, `npm test -- --only unit,lint`  |
| `check-deps.mjs`      | `deps`      | The dependency set, scripts and `.npmrc` are exactly what is allowed                                                             | `node tools/check-deps.mjs`                                         |
| `lint.mjs`            | `lint`      | Format, eslint, types, deps, members, dup, docs; audit only when named (`--enforce audit`)                                       | `node tools/lint.mjs [--enforce format,eslint] [--update-baseline]` |
| `check-members.mjs`   | `lint`      | A member of a shared object (`Rng`, `Time`, ...) that no code in `src/` reads, unless it carries `@testSeam`                     | `node tools/check-members.mjs [--json]`                             |
| (Node's test runner)  | `unit`      | The unit tests                                                                                                                   | see [`tests/README.md`](../tests/README.md)                         |
| `check-forbidden.mjs` | `forbidden` | No banned API, URL, secret-like text or machine path                                                                             | `node tools/check-forbidden.mjs --build out/<name>`                 |
| `check-name.mjs`      | `forbidden` | The old name of the game, its old prefixes and its old global names, only in the legacy constants and the rename's history lines | `node tools/check-name.mjs --build out/<name>`                      |
| `validate-rooms.mjs`  | `rooms`     | Every room, the room graph and the fixed id lists                                                                                | `node tools/validate-rooms.mjs [--room <id>] [--report]`            |
| `solve.mjs`           | `rooms`     | Proves every puzzle room can be solved; replays the stored proofs                                                                | `node tools/solve.mjs --all --check`                                |
| `validate-story.mjs`  | `story`     | Story data is complete and consistent                                                                                            | `node tools/validate-story.mjs`                                     |
| `build.mjs`           | `build`     | Two builds are byte for byte equal                                                                                               | as above                                                            |
| `size-report.mjs`     | `size`      | The two files are inside the size budget                                                                                         | `node tools/size-report.mjs --build out/<name>`                     |
| `check-package.mjs`   | `package`   | `release/` holds only what may ship                                                                                              | `node tools/check-package.mjs --build out/<name>`                   |
| `smoke.mjs`           | `smoke`     | Both pages open, run and make no outside request; with all content, `sweep.mjs` then opens every room once                       | `node tools/smoke.mjs --build out/<name>`                           |
| `e2e.mjs`             | `e2e`       | The browser scenarios of `tests/e2e/`                                                                                            | `node tools/e2e.mjs --build out/<name> [--prefix kernel,ui]`        |
| `trace.mjs`           | `golden`    | The scripted scenarios still trace exactly as recorded                                                                           | `node tools/trace.mjs --build out/<name> [--only name]`             |

`lint.mjs` holds ESLint's warnings to a committed baseline, `eslint-warnings.json` (a count per file and rule that may not rise; `node tools/lint.mjs --update-baseline` lowers it and never raises a count), and `tsconfig.json` in this folder is the type check of the tools (the game's is `tsconfig.json` at the root). Its audit check needs the npm registry.

`solve.mjs` has two more modes: `--room <id>` proves one room and writes `tests/solutions/<id>.json`, and `--all --verify` proves everything again and compares with the stored files without writing (the strict gate does this). `trace.mjs --write` records the golden traces anew; do that only on purpose, as its own commit with the reason in the message.

To run a browser tool by hand, build first, then point it at that folder:

```sh
npm ci
npx playwright install chromium            # once
npm run build -- --out out/mine
node tools/smoke.mjs --build out/mine
node tools/e2e.mjs --build out/mine --prefix kernel
```

## Looking at the game

`sweep.mjs` also runs in the gate, at the end of the `smoke` stage in a build of all content; the other tools below are not part of the gate.

| Tool            | What it does                                                                           | How to run it                                                                              |
| --------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `shot.mjs`      | A screenshot of the debug build in a chosen room, after a number of steps              | `node tools/shot.mjs --build out/mine --room hg_01 --steps 120 --png out/mine/shots/a.png` |
| `play.mjs`      | The playthrough bot plays the debug build, slice by slice, with pictures and a record  | `node tools/play.mjs --build out/mine --cls emberwright --slice 4`                         |
| `sweep.mjs`     | Opens every room for five seconds of game time; timings, errors and a picture per room | `node tools/sweep.mjs --build out/mine --out out/sweep`                                    |
| `frametime.mjs` | Times every step and draw of six busy fights, in a software canvas                     | `node tools/frametime.mjs --build out/mine --out out/frametime`                            |

The debug page has a test interface, `window.__LF` ([ARCHITECTURE 3.23](../docs/ARCHITECTURE.md)), that these tools use. The release page has none.

## Other files

| File                      | What it is for                                                                                                                                                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `eslint-warnings.json`    | The baseline of ESLint's warnings, a count per file and rule                                                                                                                                                                                                        |
| `tsconfig.json`           | The type check of `tools/` (Node 22); `src/` and `tests/` have their own `tsconfig.json`                                                                                                                                                                            |
| `guide.htmlvalidate.json` | The HTML check of the player's guide, which `build-guide.mjs` runs                                                                                                                                                                                                  |
| `s13-words.txt`           | An optional word list, absent from the public tree for the forbidden-names check (rule S13). It never ships; in a tree without it the check has nothing to look for, and its summary line says so                                                                   |
| `name-skip.txt`           | An optional list, absent from the public tree, of the paths of a private checkout that never ship and keep the game's old name, which `check-name.mjs` does not read. It never ships; in a tree without it the check reads every file, and its summary line says so |

## What is in `lib/`

| File                                                | What it is for                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli.mjs`, `util.mjs`                               | Command lines, paths, output-folder rules, hashing                                                                                                                                                                                                                                                                                                                                      |
| `product.mjs`                                       | The game's name for every tool: the title, the file stem (`package.json`'s name), the page and guide file names                                                                                                                                                                                                                                                                         |
| `browser.mjs`                                       | Playwright: open a page offline, record every request, read `__LF`                                                                                                                                                                                                                                                                                                                      |
| `checks.mjs`                                        | How the lint stage runs its checks and reads what each tool printed                                                                                                                                                                                                                                                                                                                     |
| `content-list.mjs`, `preflight.mjs`, `manifest.mjs` | Which files are content, the checks before a build, checksum lists                                                                                                                                                                                                                                                                                                                      |
| `lexer.mjs`, `mp3.mjs`, `size-budget.mjs`           | The code lexer for the scan (tokens from the TypeScript parser), sound-file checks, the size numbers                                                                                                                                                                                                                                                                                    |
| `gate-lines.mjs`                                    | What the gate asks of the tools it runs and how it reads their lines: the unit stage's command and TAP report (passed, failed, skipped and to-do counts) and verdict, the build stage's line (the two page sizes and the release page's SHA-256), and a tool's own summary line. Kept apart from `test.mjs`, which runs on import, so a test can read made-up output with the same code |
| `story-hooks.mjs`                                   | The module hooks of the story checker (`validate-story.mjs`): they load a capturing stand-in for `core/registry.js`, so the checker reads what each story file registers. It uses the globals `__lfStoryCapture` and `__lfStoryHooks`                                                                                                                                                   |
| `solver/`                                           | For the room tools: the puzzle search, room parsing, reachability, shot geometry, the pacing model and the fixed id lists                                                                                                                                                                                                                                                               |
| `test-globals.mjs`                                  | Defines `DEBUG` and `BUILD` for Node, as the build does for the page                                                                                                                                                                                                                                                                                                                    |
