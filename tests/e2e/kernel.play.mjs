// The play kernel in a real browser (ARCHITECTURE 3.12 to 3.17): a hero walks a sample room, shoots, dashes, pushes a block
// onto a plate that opens a gate, leaves by an exit, slides on ice, comes back to a solved room, resets it, lights the
// sample object and beats the sample enemy. Uses only zz_kernel_* content. Then the runner's request recorder is tested
// on its own.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { voiceIds } from '../../tools/lib/content-list.mjs';
import { pageCaller, gameCaller, pollUntil, playReader, loggedErrors, read } from './lib/scenario.mjs';

/** How long the recorder may take to see a request's events after the page has reported the failed load. */
const RECORDER_MS = 2000;

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @param {import('./lib/scenario.mjs').OpenedPage} options the page as the runner opened it, with its request recorder
 */
export async function run(page, evaluate, options) {
  const call = pageCaller(evaluate);
  const play = gameCaller(evaluate);
  const readPlay = playReader(evaluate);
  assert.equal(await evaluate('LF.state().scene'), 'title');
  assert.equal(await evaluate('(LF.manual(true), LF.newGame({ seed: 7, room: "zz_kernel_court" }))'), true);
  await evaluate('LF.step(5)');
  assert.deepEqual(
    await readPlay((state) => [state.scene, state.mode, state.room.id, state.hero.tx, state.hero.ty, state.hero.hp]),
    ['play', 'playing', 'zz_kernel_court', 2, 6, 117],
  );

  // walk
  assert.equal(await evaluate('LF.bot.walkTo(3, 8)'), true);
  assert.deepEqual(await readPlay((state) => [state.hero.tx, state.hero.ty]), [3, 8]);
  // shoot: one trigger pull makes one projectile, and it is gone once it has hit the wall
  assert.equal(
    await evaluate('(LF.input.aimDir(1, 0), LF.input.press("shoot", 2), LF.step(3), LF.state().projectiles)'),
    1,
  );
  assert.equal(await evaluate('(LF.step(90), LF.state().projectiles)'), 0);
  // dash: about 3 tiles in 0.16 s, far more than walking the same 12 steps (36 px)
  /** @type {number} */
  const dashed = await call((LF) => {
    const heroX = () => {
      const hero = LF.state().hero;
      if (!hero) throw new Error('no game in play');
      return hero.x;
    };
    const x0 = heroX();
    LF.input.move(1, 0);
    LF.input.press('dash', 2);
    LF.step(12);
    LF.input.move(0, 0);
    return heroX() - x0;
  });
  assert.ok(dashed > 110 && dashed < 170, 'dash distance ' + dashed);

  // push the block onto the plate: push, step into the freed tile, push
  assert.equal(await evaluate('LF.bot.walkTo(3, 6)'), true);
  assert.deepEqual(
    await readPlay((state) => [
      state.pz.signals.A,
      state.pz.gates.map((/** @type {import('./lib/scenario.mjs').PagePuzzle['gates'][number]} */ gate) => gate.open),
    ]),
    [false, [false, false]],
  );
  for (let i = 0; i < 3; i++) assert.equal(await evaluate('LF.bot.act({ type: "step", dir: "e" })'), true, 'step ' + i);
  await evaluate('LF.step(30)');
  assert.deepEqual(
    await readPlay((state) => [
      state.pz.blocks[0].x,
      state.pz.blocks[0].y,
      state.pz.signals.A,
      state.pz.gates.map((/** @type {import('./lib/scenario.mjs').PagePuzzle['gates'][number]} */ gate) => gate.open),
      state.room.solved,
    ]),
    [6, 6, true, [true, true], true],
  );
  /** @type {string[]} */
  const flags = await readPlay((state) => state.flags);
  assert.ok(flags.includes('zz_kernel_court.solved'));

  // leave by the exit
  assert.equal(await evaluate('LF.bot.walkTo(22, 6)'), true);
  /** @type {number} */
  const out = await call((LF) => {
    LF.input.move(1, 0);
    return LF.stepUntil(
      (/** @type {import('./lib/scenario.mjs').PageState} */ state) =>
        state.room && state.room.id === 'zz_kernel_hall' && state.mode === 'playing',
      300,
    );
  });
  assert.ok(out > 0 && out < 120, 'the exit took ' + out + ' steps');
  await evaluate('LF.input.move(0, 0)');
  assert.deepEqual(await readPlay((state) => [state.room.id, state.hero.tx, state.hero.ty]), ['zz_kernel_hall', 1, 6]);

  // ice: stepping onto it slides the hero across
  assert.equal(await evaluate('LF.bot.walkTo(14, 9)'), true);
  await evaluate('LF.bot.act({ type: "step", dir: "e" })');
  assert.deepEqual(await readPlay((state) => [state.hero.tx, state.hero.ty, state.hero.sliding]), [19, 9, false]);

  // back into the solved room: the pieces are at their start, the gates are open; reset still works
  assert.equal(await evaluate('LF.bot.walkTo(1, 6)'), true);
  assert.ok(
    /** @type {number} */ (
      await call((LF) => {
        LF.input.move(-1, 0);
        return LF.stepUntil(
          (/** @type {import('./lib/scenario.mjs').PageState} */ state) =>
            state.room && state.room.id === 'zz_kernel_court' && state.mode === 'playing',
          300,
        );
      })
    ) > 0,
  );
  await evaluate('LF.input.move(0, 0)');
  assert.deepEqual(
    await readPlay((state) => [
      state.room.visit,
      state.room.solved,
      state.hero.tx,
      state.pz.blocks[0].x,
      state.pz.gates[0].open,
    ]),
    [2, true, 21, 4, true],
  );

  // the sample object and the sample enemy
  await evaluate('(LF.warp("zz_kernel_yard"), LF.step(2))');
  assert.equal(await evaluate('LF.bot.walkTo(3, 3)'), true);
  await evaluate('(LF.input.press("interact"), LF.step(3))');
  assert.deepEqual(
    await readPlay((state) => [state.room.id, state.room.cleared, state.enemies.length, state.enemies[0].kind]),
    ['zz_kernel_yard', false, 1, 'zz_kernel_dummy'],
  );
  assert.equal(await evaluate('LF.bot.walkTo(12, 6)'), true);
  /** @type {number} */
  const fight = await play((LF) => {
    LF.grant({ god: true });
    LF.input.hold('shoot');
    return LF.stepUntil((state) => {
      const enemies = state.enemies;
      if (!enemies) throw new Error('no game in play');
      if (enemies.length) LF.input.aimAt(enemies[0].x, enemies[0].y);
      return enemies.length === 0;
    }, 1200);
  });
  assert.ok(fight > 0, 'the sample enemy should fall');
  await evaluate('(LF.input.clear(), LF.step(180, true))');
  // (XP and drops come from ECONOMY by enemy kind; the sample kind has no row there. Unit tests cover them.)
  assert.deepEqual(
    await readPlay((state) => [
      state.room.cleared,
      state.enemies.length,
      state.flags.includes('zz_kernel_yard.cleared'),
    ]),
    [true, 0, true],
  );

  const errors = await loggedErrors(evaluate);
  assert.deepEqual(errors, []);
  // Fallbacks used: only things that belong to content sets which are not in a kernel-only build.
  /** @type {string[]} */
  const missing = await read(evaluate, 'LF.missing.slice()');
  for (const key of missing) {
    assert.ok(/^(object|fx|sfx|str|sprite|track|ambience):/.test(key), 'unexpected fallback ' + key);
  }

  // The request recorder's own test (tools/lib/browser.mjs): a sound request whose name is outside the allowed shape
  // is reported as a problem, and one inside the shape is not. Both files are missing on purpose. The page's audio
  // element answers within 5 s of real time ('timeout' otherwise, which fails the check that it answered 'error').
  const ask = (/** @type {string} */ src) =>
    page.evaluate(
      (url) =>
        new Promise((done) => {
          const audio = new Audio();
          audio.addEventListener('error', () => done('error'));
          audio.addEventListener('canplay', () => done('canplay'));
          audio.src = url;
          setTimeout(() => done('timeout'), 5000);
        }),
      src,
    );
  assert.deepEqual(options.rec.problems, /** @type {string[]} */ ([]), 'nothing reported before the recorder test');
  const outside = 'request outside the allowed list: ';
  assert.equal(await ask('voice/zz_kernel_nothing.mp3'), 'error', 'the audio element reports the missing file');
  await pollUntil(
    () => options.rec.problems.includes('failed request: ' + options.base + 'voice/zz_kernel_nothing.mp3'),
    {
      timeoutMs: RECORDER_MS,
      intervalMs: 20,
      what: 'the recorder to log the failed request for zz_kernel_nothing.mp3',
    },
  );
  assert.ok(
    options.rec.requests.includes(options.base + 'voice/zz_kernel_nothing.mp3'),
    'the recorder saw the request',
  );
  assert.deepEqual(
    options.rec.problems.filter((problem) => problem.startsWith(outside)),
    [],
    'a name of the allowed shape is not flagged as outside the list',
  );
  assert.ok(
    options.rec.problems.includes('failed request: ' + options.base + 'voice/zz_kernel_nothing.mp3'),
    'a missing voice file is still a problem',
  );
  options.rec.problems.length = 0;
  assert.equal(await ask('voice/UPPER.mp3'), 'error', 'the audio element reports the missing file');
  await pollUntil(() => options.rec.problems.length >= 3, {
    timeoutMs: RECORDER_MS,
    intervalMs: 20,
    what: "the recorder to log UPPER.mp3's three lines (outside the list, the failed request, Chromium's own)",
  });
  assert.deepEqual(
    options.rec.problems.filter((problem) => problem.startsWith(outside)),
    [outside + options.base + 'voice/UPPER.mp3'],
    'exactly one problem for the request outside the list',
  );
  // The same missing file also gives Chromium's own two lines; nothing else may be in the list.
  assert.deepEqual(options.rec.problems.filter((problem) => !problem.startsWith(outside)).sort(), [
    'console error: Failed to load resource: net::ERR_FILE_NOT_FOUND',
    'failed request: ' + options.base + 'voice/UPPER.mp3',
  ]);
  options.rec.problems.length = 0; // cleared: the runner fails a scenario that leaves a problem behind
  // A missing narration file of an id in src/story/voice.js is accepted, as a missing music file is: the sound files
  // are not in git, so a checkout has none. Only those ids: zz_kernel_nothing above is not one, and stayed a problem.
  // Where the recordings sit beside the build (a release is cut with them), a file that is there loads like any other;
  // story.narration.mjs stages its own folder, so a missing one is checked there either way.
  const ids = await voiceIds();
  if (ids.length) {
    assert.ok(!ids.includes('zz_kernel_nothing'));
    const folder = fileURLToPath(options.base);
    const missingId = ids.find((id) => !fs.existsSync(path.join(folder, 'voice', id + '.mp3')));
    const accepted = options.rec.accepted.length;
    if (missingId === undefined) {
      assert.equal(await ask('voice/' + ids[0] + '.mp3'), 'canplay', 'a narration file beside the page loads');
      assert.deepEqual(options.rec.problems, [], 'a narration file that is there is not a problem');
      assert.equal(options.rec.accepted.length, accepted, 'nor a missing file');
    } else {
      assert.equal(await ask('voice/' + missingId + '.mp3'), 'error', 'the audio element reports the missing file');
      await pollUntil(
        () =>
          options.rec.accepted
            .slice(accepted)
            .includes('requestfailed ' + options.base + 'voice/' + missingId + '.mp3'),
        {
          timeoutMs: RECORDER_MS,
          intervalMs: 20,
          what: 'the recorder to accept the failed request for ' + missingId + '.mp3',
        },
      );
      assert.deepEqual(options.rec.problems, [], 'a missing file of a listed narration id is not a problem');
      assert.ok(
        options.rec.accepted.slice(accepted).includes('requestfailed ' + options.base + 'voice/' + missingId + '.mp3'),
        'it is counted as accepted',
      );
    }
  }
}
