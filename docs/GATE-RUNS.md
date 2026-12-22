# Lampfarer: gate runs on record

This page keeps the stage lines of two runs of the strict gate (`npm test -- --strict`), so the counts on
[TESTING.md](TESTING.md) can be read against what the gate itself printed. The lines are copied as the gate printed them.
For the GitHub run, only what the job's log time stamps and step names put in front of each line is removed. Nothing
else is changed. `docs/TESTING.md` section 2 says what each stage checks.

The two commits are those of the private repository where the game was built. The public repository's history starts
fresh, so they name no commit there. Commit `fc03720` differs from `76e1ab2` by one picture in the player's guide
(`docs/guide/img/journal-gear.png`) and nothing else.

## GitHub, commit `fc03720`

The job of `.github/workflows/gate.yml`, step "Run the strict test gate": Ubuntu 24.04 (runner image `ubuntu-24.04`,
version 20261129.29.1), Node v22.23.5, started 2026-12-22 at 00:01 UTC and ended at 00:13 UTC by the log's own time
stamps. The narration recordings are not in git, so its package line counts 1 file.

```text
gate: content all, node v22.23.5
PASS deps      check-deps: 16 pinned dev dependencies (esbuild 0.28.2), 347 lockfile entries, 0 problem(s)
lint: skip audit: asks the network, so it runs only when named (--enforce audit)
lint: ok   format  0 file(s) differ from Prettier
lint: ok   eslint  0 error(s), 453 warning(s) (0 count(s) over tools/eslint-warnings.json, 0 under), 2 message(s) switched off by disable comments (0 without a reason)
lint: ok   types   0 type error(s) in src/ (ES2020, browser), 0 in tools/ (Node 22), 0 in tests/ (Node 22)
lint: ok   deps    0 finding(s)
lint: ok   members 0 unused of 623 member(s) in 63 namespaces, 63 test seam(s), 1 namespace(s) read by computed keys
lint:      Bits is read by computed keys (src/gfx/art/icons.js:190, src/gfx/art/pickups.js:23)
lint: ok   dup     221 clone(s), 2570 lines (1.82%) duplicated in src/, tools/ and tests/; the ceiling is 3%
lint: ok   docs    0 Markdown, 0 CSS and 0 HTML finding(s)
lint: format 0, eslint 0, types 0, deps 0, members 0, dup 1.82%, docs 0; 0 failed
PASS lint      format 0, eslint 0, types 0, deps 0, members 0, dup 1.82%, docs 0; 0 failed
PASS unit      63 file(s), 723 passed, 0 failed, 0 skipped, 0 to-do
PASS forbidden check-forbidden: 467 file(s) scanned, 0 problem(s); S13 looked for 14 tool name(s); check-name: 541 file(s) scanned, 0 problem(s); 174 file(s) left out (old saves, this check and its test); 3 path(s) of tools/name-skip.txt not read
PASS rooms     solve: 17 puzzle rooms checked, 154 proofs (1.5x timing, exits after solve, no unstable), 3/3 sealed secrets (14 secret-shot proofs), 0.5 s; stored proofs equal a new derivation
PASS story     validate-story: 43 dialogues, 4 NPCs, 17 cutscenes, 28 codex entries, 627 strings, 17 story flags. 0 error(s), 0 warning(s).
PASS build     two builds, byte for byte equal; the same HTML with a track present (960939 and 2357628 bytes; release page SHA-256 c6b565afa7d7c8d8b6a6e51e6440fa4282619ea7e789808c2b8cc90ef1dac91b)
PASS size      release/lampfarer.html: 960939 bytes, ok; debug/lampfarer-debug.html: 2357628 bytes, ok
PASS package   check-package: 1 file(s) under release/, 0 problem(s)
PASS smoke     0 problem(s) [playwright 1.63.0, chromium 153.0.8010.12; a second local page in another folder CAN read the first page's localStorage in this Chromium; debug (no music): accepted 1 missing music or narration file(s): music/hearthglade.mp3]; 31 room(s), 0 error(s), 0 missing, 0 page problem(s)
PASS e2e       39 scenario(s), 39 passed, 0 skipped (0 parts), 0 failed
PASS golden    8 scenario(s), 363 checkpoints, every 60 steps, playwright 1.63.0, 0 failed
gate: PASS
```

## A Mac, commit `76e1ab2`

Kyle's run on 2026-12-21, 17:46 to 17:53, Node v26.13.0. The narration recordings are in place on the Mac, so its package
line counts 43 files.

```text
gate: content all, node v26.13.0
PASS deps      check-deps: 16 pinned dev dependencies (esbuild 0.28.2), 347 lockfile entries, 0 problem(s)
lint: skip audit: asks the network, so it runs only when named (--enforce audit)
lint: ok   format  0 file(s) differ from Prettier
lint: ok   eslint  0 error(s), 453 warning(s) (0 count(s) over tools/eslint-warnings.json, 0 under), 2 message(s) switched off by disable comments (0 without a reason)
lint: ok   types   0 type error(s) in src/ (ES2020, browser), 0 in tools/ (Node 22), 0 in tests/ (Node 22)
lint: ok   deps    0 finding(s)
lint: ok   members 0 unused of 623 member(s) in 63 namespaces, 63 test seam(s), 1 namespace(s) read by computed keys
lint:      Bits is read by computed keys (src/gfx/art/icons.js:190, src/gfx/art/pickups.js:23)
lint: ok   dup     221 clone(s), 2570 lines (1.82%) duplicated in src/, tools/ and tests/; the ceiling is 3%
lint: ok   docs    0 Markdown, 0 CSS and 0 HTML finding(s)
lint: format 0, eslint 0, types 0, deps 0, members 0, dup 1.82%, docs 0; 0 failed
PASS lint      format 0, eslint 0, types 0, deps 0, members 0, dup 1.82%, docs 0; 0 failed
PASS unit      63 file(s), 723 passed, 0 failed, 0 skipped, 0 to-do
PASS forbidden check-forbidden: 467 file(s) scanned, 0 problem(s); S13 looked for 14 tool name(s); check-name: 541 file(s) scanned, 0 problem(s); 174 file(s) left out (old saves, this check and its test); 3 path(s) of tools/name-skip.txt not read
PASS rooms     solve: 17 puzzle rooms checked, 154 proofs (1.5x timing, exits after solve, no unstable), 3/3 sealed secrets (14 secret-shot proofs), 0.2 s; stored proofs equal a new derivation
PASS story     validate-story: 43 dialogues, 4 NPCs, 17 cutscenes, 28 codex entries, 627 strings, 17 story flags. 0 error(s), 0 warning(s).
PASS build     two builds, byte for byte equal; the same HTML with a track present (960939 and 2357628 bytes; release page SHA-256 c6b565afa7d7c8d8b6a6e51e6440fa4282619ea7e789808c2b8cc90ef1dac91b)
PASS size      release/lampfarer.html: 960939 bytes, ok; debug/lampfarer-debug.html: 2357628 bytes, ok
PASS package   check-package: 43 file(s) under release/, 0 problem(s)
PASS smoke     0 problem(s) [playwright 1.63.0, chromium 153.0.8010.12; a second local page in another folder CAN read the first page's localStorage in this Chromium; debug (no music): accepted 1 missing music or narration file(s): music/hearthglade.mp3]; 31 room(s), 0 error(s), 0 missing, 0 page problem(s)
PASS e2e       39 scenario(s), 39 passed, 0 skipped (0 parts), 0 failed
PASS golden    8 scenario(s), 363 checkpoints, every 60 steps, playwright 1.63.0, 0 failed
gate: PASS
```

## What the two runs show

- Every stage passes in both, and both end `gate: PASS`.
- The stages give the same counts except the package check: 1 file on GitHub, 43 on the Mac, because the narration
  recordings are not kept in git.
- The build line gives the release page's SHA-256 in both: `c6b565afa7d7c8d8b6a6e51e6440fa4282619ea7e789808c2b8cc90ef1dac91b`,
  960,939 bytes. The two values are equal, so the page the gate builds is byte for byte the same on Node v22.23.5 on
  Ubuntu and on Node v26.13.0 on a Mac. They show nothing about the narration files, the guide or the release ZIP, and
  nothing about any other Node version.
