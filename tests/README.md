# tests: how the game is checked

There are four kinds of check here, each answering a different question. All of them run in the gate (`npm test`, stages `unit`, `e2e`, `golden` and `rooms`). The plan, with counts and what has not been tested, is in [TESTING](../docs/TESTING.md). The rules for writing a test are in [STANDARDS section 6](../docs/STANDARDS.md).

| Folder       | The question it answers                                                  | How it runs                                                          |
| ------------ | ------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `unit/`      | Does this piece of logic follow its rule? No browser.                    | Node's test runner, `*.test.mjs` files                               |
| `e2e/`       | Does the built game work in a real browser, end to end?                  | `tools/e2e.mjs` drives headless Chromium over the debug build        |
| `golden/`    | Did a change alter what the game does, even slightly?                    | `tools/trace.mjs` replays scripted scenarios and compares every hash |
| `solutions/` | Can every puzzle room be solved, and does the stored proof still replay? | `tools/solve.mjs` replays them; `e2e` replays them in the game       |

## How the layers fit together

- **Unit tests** are the fast layer. They load game modules directly in Node, with `tools/lib/test-globals.mjs` preloaded to define the two names the build replaces (`DEBUG` and `BUILD`). They cover the rules (puzzle rules, stats, the condition parser, saves under hostile input), the tools (the build, the dependency check, the forbidden-content scan) and the data (story validation, room structure).
- **End-to-end scenarios** are the real thing. Each one opens the debug build on a `file://` page, offline, and plays it through the debug interface `window.__LF` or with real keys and mouse. A scenario passes only if the page raised no error and made no request outside the game's own files. A scenario may export `needs`, the content sets it cannot run without. In a partial build it is skipped with the reason, and the runner counts the skip and never shows it as a pass. In a build of all content any skip, of a whole scenario or of one part of it, fails the run.
- **Golden traces** guard behavior while code is restructured. Each scenario in `golden/scenarios.mjs` runs on a page whose clocks are stopped and takes a hash of the whole game state every 60 steps. A change that does not change what the game does leaves every trace equal. When a change should alter a trace, re-record with `node tools/trace.mjs --build <folder> --write` as its own commit, with the reason in the message.
- **Solver proofs** are the stored answer to "can every puzzle room be solved". `tools/solve.mjs` finds a list of actions for each room using the game's own puzzle rules and writes it to `solutions/<room>.json`. The proof file is keyed on the room's shape hash, so rewording a hint leaves it current and a change to the puzzle makes it stale. `solutions/secrets/` holds the proofs for the secret crystals. The `rooms` stage replays every proof, and under `--strict` also derives them again and requires the stored files to match byte for byte. The e2e scenarios `objects.replay` and `levels.secrets` replay the proofs in the running game with real controls, which proves the solver and the game agree.

## Where things are

| Path                   | What is in it                                                                                                                                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unit/*.test.mjs`      | The unit tests. Helper files without `.test` (`*.lib.mjs`, `kernel.audio-ids.mjs`, `audio.sfx-design.mjs`) hold shared setup and have no tests of their own                                                |
| `unit/fixtures/`       | Saved games and hostile files the tests read back as exact bytes: `hostile/` (damaged and malicious saves, with the expected result of each in `hostile-expected.json`) and the saves of the first release |
| `e2e/*.mjs`            | One scenario each. Each exports `async function run(page, evaluate)`, where `evaluate(expr)` evaluates an expression in the page                                                                           |
| `e2e/lib/scenario.mjs` | Helpers for scenarios: report a skip, run a function inside the page, wait with a deadline                                                                                                                 |
| `e2e/integration/`     | The playthrough bot: `bot.mjs` (the Node half), `inpage.js` (the half in the page) and `slices.mjs` (the route)                                                                                            |
| `golden/scenarios.mjs` | The scripted golden scenarios. `golden/*.trace.json` are the recorded traces; tools write them, a person never edits them                                                                                  |
| `solutions/`           | The stored puzzle proofs, one file per puzzle room, and `secrets/` for the secret crystals                                                                                                                 |

## Naming

A test file is named `<area>.<topic>`, and the area is one of the content sets: `kernel`, `story`, `levels`, `gfx`, `audio`, `gameplay`, `objects`, `ui` or `bosses`. That is how `npm test -- --content kernel,gameplay` picks the files for a partial gate. Files whose area is not a content set, such as `integration.*`, run only in a gate with all content.

## Running them

```sh
npm test                                   # the whole gate
npm test -- --only unit                    # one stage
npm test -- --content kernel               # only the kernel's tests, on its sample content
node --test --import ./tools/lib/test-globals.mjs tests/unit/kernel.core.test.mjs   # one unit file

npm run build -- --out out/mine            # the browser layers need a build first
node tools/e2e.mjs --build out/mine --prefix kernel    # the scenarios of one area
node tools/trace.mjs --build out/mine --only puzzles   # one golden scenario
node tools/solve.mjs --all --check         # replay every stored puzzle proof
```

The e2e and golden layers need the Chromium browser that Playwright drives: run `npx playwright install chromium` once. The audio scenarios also read a few environment variables, named at the top of each `tests/e2e/audio.*` file, to write listening packs or run the full music measurement.

Back to the code: [`src/README.md`](../src/README.md) and [`tools/README.md`](../tools/README.md).
