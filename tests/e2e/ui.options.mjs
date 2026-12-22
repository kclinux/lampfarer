// Options in a real browser: reached from the title and from the pause menu with real keys; a change
// takes effect at once and is still there after a reload; hold-to-fire on (hold the button) and off (one
// click starts firing, the next stops it), with the real mouse.
import assert from 'node:assert/strict';
import { pageCaller, read } from './lib/scenario.mjs';
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['ui'];

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  /** @type {() => Promise<import('./lib/scenario.mjs').UiSnapshot>} */
  const ui = () => read(evaluate, 'LF.state().ui');
  /** @type {(keyName: string, times?: number) => Promise<void>} */
  const key = async (keyName, times = 1) => {
    for (let i = 0; i < times; i++) {
      await page.keyboard.down(keyName);
      await evaluate('LF.step(2)');
      await page.keyboard.up(keyName);
      await evaluate('LF.step(2)');
    }
  };
  /**
   * Counts the shots fired since the last reset.
   * @param {boolean} [reset] start a new count
   * @returns {Promise<number>} the shots
   */
  const shots = (reset) =>
    reset ? read(evaluate, 'LF.extensions.ui.shots(true)') : read(evaluate, 'LF.extensions.ui.shots()');
  const click = async (/** @type {boolean} */ down) => {
    if (down) await page.mouse.down();
    else await page.mouse.up();
    await evaluate('LF.step(2)');
  };

  await evaluate('(LF.manual(true), LF.step(2, true))');
  // ---- from the title, with keys only
  await key('ArrowDown', 3);
  assert.equal((await ui()).focused, 'options');
  await key('Enter');
  assert.equal((await ui()).top, 'options');
  await key('ArrowDown'); // tabs -> All sound
  /** @type {number} */
  const before = await read(evaluate, 'LF.extensions.ui.option("master")');
  await key('ArrowLeft', 2);
  assert.equal(
    await evaluate('LF.extensions.ui.option("master")'),
    Math.round((before - 0.1) * 100) / 100,
    'left turns the volume down at once',
  );
  await key('Escape');
  assert.equal((await ui()).top, 'title', 'Back goes back');

  // ---- play: hold-to-fire on (the default): firing lasts while the button is held
  assert.equal(await evaluate('LF.extensions.ui.option("holdToFire")'), true);
  await evaluate('(LF.newGame({}), LF.step(10))');
  await page.mouse.move(900, 300);
  await evaluate('LF.step(2)');
  await shots(true);
  await click(true);
  await evaluate('LF.step(60)');
  const held = await shots(true);
  await click(false);
  await evaluate('LF.step(60)');
  const after = await shots(true);
  assert.ok(held >= 3, 'held: it fires (' + held + ')');
  assert.equal(after, 0, 'let go: it stops');

  // ---- switch it off from the pause menu
  await key('Escape');
  assert.equal((await ui()).top, 'pause');
  assert.equal(await evaluate('LF.ui.activate("options")'), true);
  await evaluate('LF.step(3)');
  assert.equal(await evaluate('LF.ui.activate("tabs", 1)'), true);
  await evaluate('LF.step(3)');
  assert.equal(await evaluate('LF.ui.activate("holdToFire", false)'), true);
  await evaluate('LF.step(3)');
  assert.equal(await evaluate('LF.extensions.ui.option("holdToFire")'), false);
  await key('Escape');
  await key('Escape');
  assert.deepEqual(
    [(await ui()).top, await evaluate('LF.play.mode()')],
    ['hud', 'playing'],
    'both menus closed, play goes on',
  );
  // one click starts firing, it goes on with the button up, the next click stops it
  await shots(true);
  await click(true);
  await click(false);
  await evaluate('LF.step(60)');
  const shotsOn = await shots(true);
  await click(true);
  await click(false);
  await evaluate('LF.step(60)');
  const off = await shots(true);
  assert.ok(shotsOn >= 3, 'toggled on: it fires with the button up (' + shotsOn + ')');
  assert.ok(off <= 1, 'toggled off: it stops (' + off + ')');

  // ---- still off after a reload (stored through the save module)
  await page.reload();
  await page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 10000 });
  assert.equal(await evaluate('LF.extensions.ui.option("holdToFire")'), false, 'the choice is kept');
  assert.equal(await evaluate('LF.extensions.ui.option("master")'), Math.round((before - 0.1) * 100) / 100);
  assert.deepEqual(await call((LF) => LF.errors.map((/** @type {{ msg: string }} */ error) => error.msg)), []);
}
