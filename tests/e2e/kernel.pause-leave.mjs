// The game pauses when the page loses focus or is hidden (ARCHITECTURE 2.1): in play, either event opens the pause
// screen, as the pause key does. At the title, in a menu, in a dialogue and in a cutscene nothing is opened, and each
// goes on as before once the page is back. Uses only zz_kernel_* content, through the sample hook
// LF.extensions.kernel_ui.
import assert from 'node:assert/strict';
import { pageCaller, loggedErrors, read, gameCaller } from './lib/scenario.mjs';

/** @typedef {ReturnType<typeof import('../../src/game/dialogue.js').Dialogue.snapshot>} DialogueView */
/** @typedef {ReturnType<typeof import('../../src/game/cutscene.js').Cutscene.snapshot>} CutsceneView */
/** @typedef {{ scene: string, mode: string, open: string[] }} Shown the scene, the mode of play and the open screens */

/**
 * The two ways a player leaves the page: another window takes the focus, or the tab is hidden (and later shown).
 * @param {import('playwright').Page} page the page with the debug build
 * @returns {{ blur: () => Promise<boolean>, hide: () => Promise<void>, show: () => Promise<void> }} each event, sent
 *   to the page
 */
function leaving(page) {
  return {
    blur: () => page.evaluate(() => window.dispatchEvent(new Event('blur'))),
    hide: () =>
      page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        document.dispatchEvent(new Event('visibilitychange'));
      }),
    show: () =>
      page.evaluate(() => {
        Reflect.deleteProperty(document, 'visibilityState'); // the own property above goes; the real one answers again
        document.dispatchEvent(new Event('visibilitychange'));
      }),
  };
}

/**
 * In the page: what it shows now.
 * @param {import('./lib/scenario.mjs').GameApi} LF the debug API, with the game's commands
 * @returns {Shown} the scene, the mode and the open screens
 * @throws {Error} when the state has no ui (it comes with the game layer)
 */
function shownInPage(LF) {
  const state = LF.state();
  if (!state.ui) throw new Error('LF.state() has no ui (it comes with the game layer)');
  return { scene: state.scene, mode: LF.play.mode(), open: state.ui.open };
}

/**
 * Whether the pause screen is open.
 * @param {Shown} shown what the page shows
 * @returns {boolean} true when it is
 */
const paused = (shown) => shown.open.includes('pause');

/**
 * Moves a running dialogue on to its end.
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
async function endDialogue(evaluate) {
  for (let i = 0; i < 12 && (await evaluate('LF.state().dialogue.active')); i++) {
    await evaluate('(LF.dialogue.advance(), LF.step(4))');
  }
}

/**
 * A cutscene: leaving the page does not pause it, and it runs on once the page is back. Ends with the cutscene skipped
 * and any dialogue it led to closed.
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @param {() => Promise<Shown[]>} leaveBoth sends both events, a step after each, and gives what the page shows after
 *   each
 */
async function cutsceneRunsOn(evaluate, leaveBoth) {
  assert.equal(await evaluate('LF.extensions.kernel_ui.play("zz_kernel_cs")'), true);
  /** @type {CutsceneView} */
  const cutscene0 = await read(evaluate, 'LF.extensions.kernel_ui.cutscene()');
  const step0 = cutscene0.step;
  for (const after of await leaveBoth()) {
    assert.deepEqual([after.mode, paused(after)], ['cutscene', false], 'the cutscene is left');
  }
  await evaluate('LF.step(120, true)');
  /** @type {CutsceneView} */
  const cutscene1 = await read(evaluate, 'LF.extensions.kernel_ui.cutscene()');
  assert.ok(
    cutscene1.active === null || cutscene1.step > step0,
    'the cutscene goes on: step ' + step0 + ' -> ' + cutscene1.step,
  );
  await evaluate('(LF.skipCutscene(), LF.step(4))');
  await endDialogue(evaluate);
}

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  const away = leaving(page);
  /**
   * Reads what the page shows now.
   * @returns {Promise<Shown>} the scene, the mode and the open screens
   */
  const now = () => gameCaller(evaluate)(shownInPage);
  // Both events, one after the other, with a step after each; the state after each one.
  /** @returns {Promise<Shown[]>} what the page shows after the blur and after the hide */
  const leaveBoth = async () => {
    await away.blur();
    await evaluate('LF.step(2)');
    const afterBlur = await now();
    await away.hide();
    await evaluate('LF.step(2)');
    const afterHide = await now();
    await away.show();
    return [afterBlur, afterHide];
  };

  // ---- the title: a menu scene, nothing is opened
  await evaluate('LF.manual(true)');
  const title = await now();
  assert.equal(title.scene, 'title');
  for (const shown of await leaveBoth()) assert.deepEqual(shown.open, title.open, 'the title is left as it is');

  // ---- play: each event opens the pause screen, and it stays open once the page is back
  assert.equal(
    await evaluate(
      '(LF.extensions.kernel_ui.wire(), LF.newGame({ seed: 7, room: "zz_kernel_court", slot: 2, name: "Leaver" }))',
    ),
    true,
  );
  await evaluate('LF.step(5)');
  assert.deepEqual([(await now()).mode, paused(await now())], ['playing', false]);
  await away.blur();
  let shown = await now();
  assert.deepEqual([shown.mode, paused(shown)], ['menu', true], 'focus lost: the pause screen opens');
  /** @type {number} */
  const x0 = await read(evaluate, 'LF.state().hero.x');
  await evaluate('(LF.input.move(1, 0), LF.step(20), LF.input.move(0, 0))');
  assert.equal(await evaluate('LF.state().hero.x'), x0, 'the world stands still under the pause screen');
  assert.equal(await evaluate('(LF.ui.close("pause"), LF.step(2), LF.play.mode())'), 'playing');
  await away.hide();
  shown = await now();
  assert.deepEqual([shown.mode, paused(shown)], ['menu', true], 'page hidden: the pause screen opens');
  await away.show();
  await evaluate('LF.step(2)');
  shown = await now();
  assert.deepEqual(
    [shown.mode, paused(shown)],
    ['menu', true],
    'the page is back: still paused until the player resumes',
  );
  assert.equal(shown.open.filter((id) => id === 'pause').length, 1, 'one pause screen, however many events came');
  assert.equal(await evaluate('(LF.ui.close("pause"), LF.step(2), LF.play.mode())'), 'playing');

  // ---- a menu over play: nothing more is opened
  assert.equal(await evaluate('LF.ui.open("journal")'), true);
  const menu = await now();
  for (const after of await leaveBoth()) {
    assert.deepEqual([after.mode, after.open], ['menu', menu.open], 'the journal stays alone');
  }
  assert.equal(await evaluate('(LF.ui.close("journal"), LF.step(2), LF.play.mode())'), 'playing');

  // ---- a dialogue: not paused, and it still answers the confirm key
  assert.equal(await evaluate('LF.extensions.kernel_ui.say("zz_kernel_talk")'), true);
  for (const after of await leaveBoth()) {
    assert.deepEqual([after.mode, paused(after)], ['dialogue', false], 'the dialogue is left');
  }
  /** @type {DialogueView} */
  const talk0 = await read(evaluate, 'LF.state().dialogue');
  const line0 = talk0.index;
  await call((LF) => {
    for (let i = 0; i < 2; i++) {
      LF.input.press('confirm', 1);
      LF.step(2);
    }
  });
  /** @type {DialogueView} */
  const talk1 = await read(evaluate, 'LF.state().dialogue');
  assert.equal(talk1.index, line0 + 1, 'confirm finishes the line, then moves on');
  await endDialogue(evaluate);
  assert.equal(await evaluate('LF.play.mode()'), 'playing');

  // ---- a cutscene: not paused, and it runs on
  await cutsceneRunsOn(evaluate, leaveBoth);

  // Clean up the slot this scenario used: the main copy, then the backup the first erase keeps.
  await evaluate('(LF.save.erase(2), LF.save.erase(2))');
  assert.deepEqual(await loggedErrors(evaluate), []);
}
