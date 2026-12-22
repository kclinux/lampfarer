// The close warning in a real browser: the page asks before it closes only while a game is in play and nothing
// counts as saved (ARCHITECTURE 3.22). Pages of the same folder, one after the other: a healthy save (no question), a
// slot whose backup key holds a newer-version text (the game loads, every save is refused, the page asks), and storage
// that is full (the page asks). Uses slot 2 of the debug keys and clears what it wrote.
import assert from 'node:assert/strict';
import { makeLF } from '../../tools/lib/browser.mjs';
import { withDeadline, loggedErrors } from './lib/scenario.mjs';

const NEWER = '{"format":"lampfarer-save","v":99}';

/**
 * Opens a second page on the same file, ready to play. Its page errors are collected, since the runner watches only
 * the first page.
 * @param {import('playwright').Page} page the page with the debug build
 * @returns {Promise<{ page: import('playwright').Page, evaluate: import('./lib/scenario.mjs').Evaluator,
 *   errors: string[] }>} the new page, its evaluator and its page errors
 */
async function open(page) {
  const tab = await page.context().newPage();
  /** @type {string[]} */
  const errors = [];
  tab.on('pageerror', (error) => errors.push(String(error && error.message)));
  await tab.goto(page.url());
  await tab.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 10000 });
  return { page: tab, evaluate: makeLF(tab), errors };
}
/**
 * Closes the page the way a person does (the browser may ask first).
 * @param {import('playwright').Page} tab the page to close
 * @returns {Promise<string | null>} the kind of dialog it showed, or null
 */
async function close(tab) {
  /** @type {string | null} */
  let asked = null;
  tab.on('dialog', (dialog) => {
    asked = dialog.type();
    dialog.accept().catch(() => {});
  });
  const gone = new Promise((done) => tab.once('close', done));
  await tab.close({ runBeforeUnload: true });
  await withDeadline(gone, 5000, 'the page to close');
  assert.equal(tab.isClosed(), true, 'the page closed');
  return asked;
}

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  assert.equal(await evaluate('LF.save.health()'), 'ok', 'storage works in this browser');
  await evaluate('LF.save.erase(2)');
  assert.equal(
    await evaluate('(LF.manual(true), LF.newGame({ seed: 7, room: "zz_kernel_court", slot: 2, name: "Closer" }))'),
    true,
  );
  await evaluate('LF.step(10)');
  assert.equal(await evaluate('LF.save.write("manual")'), true, 'slot 3 holds a good save');

  // 1. A healthy save: load, play, save. Nothing is asked. (A click first: a browser only asks on a page that was used.)
  let opened = await open(page);
  assert.equal(/** @type {{ ok: boolean }} */ (await opened.evaluate('(LF.manual(true), LF.save.load(2))')).ok, true);
  await opened.evaluate('LF.step(5)');
  await opened.page.click('canvas');
  assert.equal(await opened.evaluate('(LF.grant({ res: { glim: 5 } }), LF.save.write("manual"))'), true);
  assert.equal(await close(opened.page), null, 'a game that is saved closes without a question');
  assert.deepEqual(opened.errors, []);

  // 2. The backup key holds a newer-version text (another local page can put it there). The slot loads from its
  //    main copy, and every save is then refused as locked: storage itself is fine, and still nothing is saved.
  const prefix = await page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i++) {
      const key = /** @type {string} */ (localStorage.key(i)); // i is below the length
      if (key.endsWith('.slot2')) return key.slice(0, -5);
    }
    return null;
  });
  assert.equal(prefix, 'lf1d.', 'the debug build keeps its saves under its own prefix');
  await page.evaluate(([key, text]) => localStorage.setItem(key, text), [prefix + 'slot2.bak', NEWER]);
  opened = await open(page);
  assert.equal(
    /** @type {{ ok: boolean }} */ (await opened.evaluate('(LF.manual(true), LF.save.load(2))')).ok,
    true,
    'the game loads from the good main copy',
  );
  await opened.evaluate('LF.step(5)');
  await opened.page.click('canvas');
  assert.equal(
    await opened.evaluate('(LF.grant({ res: { glim: 5 } }), LF.save.write("manual"))'),
    false,
    'the save is refused',
  );
  assert.equal(await opened.evaluate('LF.save.health()'), 'ok', 'and it is not a storage failure');
  assert.equal(await close(opened.page), 'beforeunload', 'a refused save turns the close warning on');
  assert.deepEqual(opened.errors, []);

  // 3. The same slot once more: the refused save, then a save that lands (the slot is erased and the game saved
  //    afresh). The warning goes off again.
  opened = await open(page);
  assert.equal(/** @type {{ ok: boolean }} */ (await opened.evaluate('(LF.manual(true), LF.save.load(2))')).ok, true);
  await opened.evaluate('LF.step(5)');
  await opened.page.click('canvas');
  assert.equal(await opened.evaluate('(LF.grant({ res: { glim: 5 } }), LF.save.write("manual"))'), false);
  assert.equal(
    await opened.evaluate('(LF.save.erase(2), LF.save.erase(2), LF.save.write("manual"))'),
    true,
    'after Erase the game saves again',
  );
  assert.equal(await close(opened.page), null, 'and the page closes without a question');

  // 4. Storage is full: the write is kept in memory only, health says so, and the page asks.
  const filled = await page.evaluate(() => {
    let count = 0,
      size = 1 << 22;
    while (size >= 1) {
      try {
        localStorage.setItem('zz_kernel_fill_' + count, 'x'.repeat(size));
        count++;
      } catch {
        size = size >> 1; // full: try a smaller piece
      }
      if (count > 64) break;
    }
    return count;
  });
  assert.ok(filled > 0 && filled <= 64, 'storage was filled (' + filled + ' keys)');
  opened = await open(page);
  assert.equal(/** @type {{ ok: boolean }} */ (await opened.evaluate('(LF.manual(true), LF.save.load(2))')).ok, true);
  await opened.evaluate('LF.step(5)');
  await opened.page.click('canvas');
  assert.equal(
    await opened.evaluate('(LF.grant({ res: { glim: 50 } }), LF.save.write("manual"))'),
    false,
    'no room: the save does not land',
  );
  assert.equal(await opened.evaluate('LF.save.health()'), 'session');
  assert.equal(await close(opened.page), 'beforeunload', 'the page asks while storage does not keep the game');
  await page.evaluate((count) => {
    for (let i = 0; i < count; i++) localStorage.removeItem('zz_kernel_fill_' + i);
  }, filled);

  await evaluate('(LF.save.erase(2), LF.save.erase(2))');
  const left = await page.evaluate(() => {
    /** @type {string[]} */
    const out = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = /** @type {string} */ (localStorage.key(i)); // i is below the length
      if (/slot2|zz_kernel_fill/.test(key)) out.push(key);
    }
    return out;
  });
  assert.deepEqual(left, [], 'nothing of this scenario is left in storage');
  assert.deepEqual(await loggedErrors(evaluate), []);
}
