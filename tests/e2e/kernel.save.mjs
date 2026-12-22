// The save module wired into the game, in a real browser (ARCHITECTURE 3.22): an autosave on arrival in a room, the page
// reloaded, the slot loaded and play resumed; then every file of the hostile corpus put in a slot and read
// the way a load reads it. Uses only zz_kernel_* content. Slots 1 and 2 of the debug keys; both are erased at the end.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { need, pageCaller, read, playReader, loggedErrors } from './lib/scenario.mjs';

/** @typedef {(import('../../src/game/save.js').SlotSummary | null)[]} Summaries each slot's summary, null when empty */

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), '../unit/fixtures');

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  const readPlay = playReader(evaluate);
  assert.equal(await evaluate('LF.save.health()'), 'ok', 'storage works in this browser');
  await evaluate('(LF.save.erase(1), LF.save.erase(2))');
  assert.equal(
    await evaluate('(LF.manual(true), LF.newGame({ seed: 3, room: "zz_kernel_court", slot: 1, name: "Tester" }))'),
    true,
  );
  await evaluate('LF.step(5)');
  /** @type {Summaries} */
  const sums0 = await read(evaluate, 'LF.save.summaries()');
  assert.equal(sums0[1], null, 'a new game writes nothing until its first autosave');

  // solve the room, pick up some Glim, leave by the exit: arriving in the next room autosaves
  assert.equal(await evaluate('LF.bot.walkTo(3, 6)'), true);
  for (let i = 0; i < 3; i++) assert.equal(await evaluate('LF.bot.act({ type: "step", dir: "e" })'), true);
  await evaluate('(LF.step(30), LF.grant({ res: { glim: 50 } }))');
  assert.equal(await evaluate('LF.bot.walkTo(22, 6)'), true);
  /** @type {number} */
  const out = await read(
    evaluate,
    '(LF.input.move(1, 0), LF.stepUntil((s) => s.room && s.room.id === "zz_kernel_hall" && s.mode === "playing", 300))',
  );
  assert.ok(out > 0, 'reached the hall');
  await evaluate('(LF.input.move(0, 0), LF.step(2))');
  /** @type {Summaries} */
  const sums1 = await read(evaluate, 'LF.save.summaries()');
  const sum = sums1[1];
  assert.ok(sum && sum.name === 'Tester', 'the slot holds the game: ' + JSON.stringify(sum));
  assert.equal(await evaluate('LF.save.dirty()'), false, 'nothing changed since the autosave');
  assert.deepEqual(await call((LF) => LF.errors.map((/** @type {{ msg: string }} */ error) => error.msg)), []);
  const before = await readPlay((state) => [
    state.room.id,
    state.res.glim,
    state.flags.includes('zz_kernel_court.solved'),
    state.hero.tx,
    state.hero.ty,
  ]);

  // a new page: nothing is in memory, the slot is read from storage
  await page.reload();
  await page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 10000 });
  assert.equal(await evaluate('LF.state().scene'), 'title');
  /** @type {ReturnType<typeof import('../../src/game/save.js').Save.load>} */
  const loadResult = await read(evaluate, '(LF.manual(true), LF.save.load(1))');
  assert.equal(loadResult.ok, true, JSON.stringify(loadResult));
  assert.equal(loadResult.fixes, 0, 'a save the game wrote needs no repair');
  await evaluate('LF.step(3)');
  assert.deepEqual(
    await readPlay((state) => [
      state.room.id,
      state.res.glim,
      state.flags.includes('zz_kernel_court.solved'),
      state.hero.tx,
      state.hero.ty,
    ]),
    before,
  );
  assert.equal(await readPlay((state) => state.mode), 'playing');
  // back in the solved room: still solved, the gate open
  assert.equal(await evaluate('LF.warp("zz_kernel_court", "e")'), true);
  await evaluate('LF.step(3)');
  assert.deepEqual(
    await readPlay((state) => [
      state.room.solved,
      state.pz.gates.map((/** @type {import('./lib/scenario.mjs').PagePuzzle['gates'][number]} */ gate) => gate.open),
    ]),
    [true, [true, true]],
  );

  // the hostile corpus, read through the real storage and the real load path
  const expected = JSON.parse(fs.readFileSync(path.join(FIX, 'hostile-expected.json'), 'utf8'));
  let refused = 0,
    loaded = 0;
  for (const name of Object.keys(expected).sort()) {
    const text = fs.readFileSync(path.join(FIX, 'hostile', name), 'utf8');
    const got = await page.evaluate(
      ([saveText]) => {
        const api = window.__LF;
        if (!api) throw new Error('no debug interface on this page');
        if (!api.save) throw new Error('the game commands are not in this build');
        return api.save.probe(2, saveText);
      },
      [text],
    );
    const want = expected[name][0].split(' ')[0];
    assert.ok(!got.startsWith('threw'), name + ': ' + got);
    // Stored text over the cap never reaches storage whole in some browsers; refused either way.
    if (want === 'ok') {
      assert.equal(got, 'ok', name);
      loaded++;
    } else {
      assert.notEqual(got, 'ok', name + ' must be refused');
      refused++;
    }
  }
  assert.equal(loaded + refused, Object.keys(expected).length);
  assert.equal(
    await page.evaluate(() => Object.keys(Object.prototype).length + Object.keys(Array.prototype).length),
    0,
    'the built-in prototypes are untouched',
  );
  assert.equal(await page.evaluate(() => /** @type {Record<string, unknown>} */ ({}).polluted), undefined);
  assert.deepEqual(await loggedErrors(evaluate), []);
  assert.equal(await readPlay((state) => state.mode), 'playing', 'the running game was not disturbed');
  await evaluate('(LF.save.erase(1), LF.save.erase(2))');

  // A name typed with a space at an end is trimmed by New Game, so the game can be saved.
  for (const [typed, want] of [
    ['Bob ', 'Bob'],
    [' Bob', 'Bob'],
    [' ', 'Warden'],
  ]) {
    await page.evaluate(
      ([heroName]) => {
        const api = window.__LF;
        if (!api) throw new Error('no debug interface on this page');
        if (!api.newGame) throw new Error('the game commands are not in this build');
        api.manual(true);
        api.newGame({ seed: 5, slot: 2, name: heroName, room: 'zz_kernel_court' });
        api.step(20);
      },
      [typed],
    );
    assert.equal(await evaluate('LF.save.write("manual")'), true, 'a game named ' + JSON.stringify(typed) + ' saves');
    /** @type {Summaries} */
    const sums = await read(evaluate, 'LF.save.summaries()');
    assert.equal(need(sums[2], 'the summary of slot 3').name, want, 'and the slot shows the trimmed name');
    assert.equal(await evaluate('LF.save.health()'), 'ok');
    await evaluate('LF.save.erase(2)');
  }
  assert.deepEqual(await loggedErrors(evaluate), []);
  console.log('      save e2e: ' + loaded + ' corpus files load, ' + refused + ' are refused');
}
