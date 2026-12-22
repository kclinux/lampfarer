// The UI kernel in a real browser: the screen stack, focus and navigation by keyboard, mouse and from tests, every
// widget, the confirm dialog, toasts and the banner. Uses only zz_kernel_* content, through the sample screen's debug
// hook LF.extensions.kernel_ui. In a build with a title screen it first starts a new game from it; a build without one
// reports that part as not run.
import assert from 'node:assert/strict';
import { pageCaller, ran, loggedErrors, read, need, groupCaller } from './lib/scenario.mjs';

/** @typedef {import('./lib/scenario.mjs').UiSnapshot} UiSnapshot */

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @returns {Promise<import('./lib/scenario.mjs').ScenarioOutcome | undefined>} the parts that did not run, when some did not
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  // The sample screen's own state and its event log (the kernel's debug API covers the rest).
  /** @type {() => Promise<typeof import('../../src/ui/screens/zz_kernel_samples.js').SAMPLE>} */
  const sample = () => read(evaluate, 'LF.extensions.kernel_ui.sample()');
  /** @type {(action: string, count?: number) => Promise<unknown>} */
  const press = (action, count = 1) =>
    call(
      (LF, actionName, times) => {
        for (let i = 0; i < times; i++) {
          LF.input.press(actionName, 1);
          LF.step(2);
        }
      },
      action,
      count,
    );
  /** @type {() => Promise<UiSnapshot>} */
  const ui = () => read(evaluate, 'LF.state().ui');
  const widget = async (/** @type {string} */ id) => (await ui()).widgets.find((item) => item.id === id);
  // A point of the 960 x 540 view, in page pixels.
  /** @type {(viewX: number, viewY: number) => Promise<number[]>} */
  const pagePoint = async (viewX, viewY) =>
    page.evaluate(
      ([x, y]) => {
        const rect = /** @type {HTMLElement} */ (document.getElementById('game')).getBoundingClientRect(); // the game page has it
        return [rect.left + (x * rect.width) / 960, rect.top + (y * rect.height) / 540];
      },
      [viewX, viewY],
    );
  /** @type {(viewX: number, viewY: number, click?: boolean) => Promise<void>} */
  const mouse = async (viewX, viewY, click) => {
    const [x, y] = await pagePoint(viewX, viewY);
    await page.mouse.move(x, y);
    await evaluate('LF.step(2)');
    if (click) {
      await page.mouse.down();
      await evaluate('LF.step(1)');
      await page.mouse.up();
      await evaluate('LF.step(2)');
    }
  };
  /**
   * The middle of a widget, in view pixels.
   * @param {UiSnapshot['widgets'][number]} item the widget
   * @returns {[number, number]} its middle
   */
  const centerOf = (item) => [item.x + item.w / 2, item.y + item.h / 2];

  await evaluate('LF.manual(true)');
  // In a build that has a title screen (the ui set: `--content kernel,ui`), New Game on it leads to play with
  // a real key, and the new game can be saved: its respawn point is a legal one (ARCHITECTURE 5.2). With the `create`
  // screen in the build New Game opens it and Begin starts play; without it New Game starts play itself.
  // The kernel's own build has no title screen, and this part does not run there.
  const skippedParts = [];
  let via = '';
  if (!(await ui()).open.includes('title')) {
    skippedParts.push('kernel.ui: the new game from the title (this build has no title screen)');
  } else {
    via = 'New Game started play from the title';
    await evaluate('(LF.save.erase(0), LF.save.erase(1), LF.save.erase(2))'); // a free slot, so New Game never has to ask which
    await evaluate('LF.step(2, true)');
    assert.deepEqual(
      [(await ui()).focused, need(await widget('continue'), 'the Continue button').disabled],
      ['new', true],
      'no game yet: the focus starts on New Game',
    );
    await page.keyboard.down('Enter');
    await evaluate('LF.step(2)');
    await page.keyboard.up('Enter');
    await evaluate('LF.step(10, true)');
    if ((await ui()).open.includes('create')) {
      via = 'New Game opened the create screen and Begin started play';
      assert.ok(await widget('begin'), 'the create screen has a Begin button');
      await evaluate('LF.ui.activate("begin")');
      await evaluate('LF.step(10, true)');
      assert.ok(
        !(await ui()).open.includes('create'),
        'Begin with the offered hero starts the game: ' + JSON.stringify((await ui()).open),
      );
    }
    // With the story in the build the opening plays, then the arrival: each is skipped by holding the key.
    for (let i = 0; i < 4 && (await evaluate('LF.play.mode()')) !== 'playing'; i++) {
      await page.keyboard.down('Enter');
      await evaluate('LF.step(56)');
      await page.keyboard.up('Enter');
      await evaluate('LF.step(6, true)');
    }
    /** @type {import('./lib/scenario.mjs').PageState} */
    const state = await read(evaluate, 'LF.state()');
    assert.deepEqual([state.scene, state.mode, (await ui()).open.includes('hud')], ['play', 'playing', true]);
    assert.equal(await evaluate('LF.save.health()'), 'ok', 'storage works in this browser');
    assert.equal(
      await evaluate('(LF.grant({ res: { glim: 7 } }), LF.save.write("auto"))'),
      true,
      'the new game is saved',
    );
    /** @type {unknown[]} */
    const sums = await read(evaluate, 'LF.save.summaries()');
    assert.ok(sums[0], 'slot 1 holds it');
    assert.deepEqual(await call((LF) => LF.errors.map((/** @type {{ msg: string }} */ error) => error.msg)), []);
    await evaluate('LF.save.erase(0)');
    await page.reload();
    await page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 10000 });
    await evaluate('LF.manual(true)');
  }
  if (via) console.log('e2e: kernel.ui: ' + via);
  assert.equal(await evaluate('LF.extensions.kernel_ui.menu()'), true);
  await evaluate('LF.step(2, true)');
  let uiState = await ui();
  assert.deepEqual(
    [uiState.open, uiState.top, uiState.modal, uiState.focused],
    [['zz_kernel_menu'], 'zz_kernel_menu', true, 'tabs'],
    'a modal screen opens with its first widget focused',
  );
  assert.equal(await evaluate('LF.state().input.context'), 'menu', 'a modal screen owns the input context');
  assert.deepEqual(
    uiState.widgets.map((item) => item.id),
    ['tabs', 'press', 'locked', 'toggle', 'slider', 'choice', 'name', 'ask', 'close'],
  );

  // ---- keyboard: move, press, the disabled button, toggle, slider, choice
  await press('down');
  assert.equal((await ui()).focused, 'press');
  await press('confirm', 2);
  assert.equal((await sample()).presses, 2);
  assert.equal(need(await widget('press'), 'the press button').text, 'Press me');
  await press('right');
  assert.equal((await ui()).focused, 'locked', 'right goes to the neighbor');
  await press('confirm');
  assert.equal((await sample()).presses, 2, 'a disabled button does nothing');
  await press('left');
  await press('down');
  assert.equal((await ui()).focused, 'toggle');
  await press('confirm');
  assert.equal((await sample()).on, true);
  await press('down');
  await press('right', 3);
  assert.equal((await sample()).volume, 0.65, 'right moves a slider by its step');
  await press('left', 20);
  assert.equal((await sample()).volume, 0, 'and it stops at the minimum');
  await press('down');
  await press('left');
  assert.equal((await sample()).pick, 2, 'a choice wraps around');
  await press('confirm');
  assert.equal((await sample()).pick, 0);

  // ---- text input: confirm starts typing, the pattern and the length hold, Enter ends it and moves on
  await press('down');
  assert.equal((await ui()).focused, 'name');
  await press('confirm');
  uiState = await ui();
  assert.equal(uiState.editing, 'name');
  assert.equal(await evaluate('LF.state().input.context'), 'text');
  await evaluate('(LF.input.type("Wren_7!"), LF.step(2))');
  assert.equal((await sample()).name, 'Wren7', 'characters outside the pattern are dropped');
  await evaluate('(LF.input.type("abcdefghijklmnop"), LF.step(2))');
  assert.equal((await sample()).name.length, 14, 'the length limit holds');
  await page.keyboard.press('Backspace');
  await evaluate('LF.step(2)');
  assert.equal((await sample()).name.length, 13, 'a real Backspace removes one character');
  await page.keyboard.type('Q');
  await evaluate('LF.step(2)');
  assert.equal((await sample()).name.slice(-1), 'Q', 'real keys type');
  await press('confirm');
  uiState = await ui();
  assert.deepEqual(
    [uiState.editing, uiState.focused, await evaluate('LF.state().input.context')],
    [null, 'ask', 'menu'],
    'Enter ends typing and moves down',
  );

  // ---- wrap, tabs by their own keys, the list
  await press('down');
  assert.equal((await ui()).focused, 'tabs', 'down from the last row wraps to the top');
  await press('up');
  assert.ok(
    /** @type {(string | null)[]} */ (['ask', 'close']).includes((await ui()).focused),
    'up from the top wraps to the bottom',
  );
  await press('tabNext');
  assert.equal((await sample()).tab, 1);
  uiState = await ui();
  assert.deepEqual(
    uiState.widgets.map((item) => item.id),
    ['tabs', 'list', 'custom', 'ask', 'close'],
    'the other tab has other widgets',
  );
  await evaluate('(LF.ui.activate("list", 0), LF.step(2))');
  assert.equal((await ui()).focused, 'list');
  await press('down', 2);
  assert.equal((await sample()).row, 2, 'down moves the selection inside a list');
  await press('confirm');
  assert.equal((await sample()).chosen, 2, 'confirm picks the row');
  await press('down');
  await press('confirm');
  assert.deepEqual([(await sample()).row, (await sample()).chosen], [3, 2], 'a disabled row is not picked');
  await press('down', 9);
  assert.deepEqual(
    [(await sample()).row, (await ui()).focused],
    [11, 'ask'],
    'past the last row the focus leaves the list',
  );
  await evaluate('LF.step(1, true)');
  if (process.env.LF_SHOTS) await page.screenshot({ path: process.env.LF_SHOTS + '/ui-list.png' });

  // ---- mouse: hover focuses, a click presses, a click on a slider sets it, tabs by click
  await press('tabPrev');
  assert.equal((await sample()).tab, 0);
  let pressButton = need(await widget('press'), 'the press button');
  await mouse(...centerOf(pressButton), false);
  assert.equal((await ui()).focused, 'press', 'hover moves the focus');
  await mouse(...centerOf(pressButton), true);
  assert.equal((await sample()).presses, 3, 'one click is one press');
  pressButton = need(await widget('slider'), 'the slider');
  await mouse(
    pressButton.x + pressButton.w * 0.46 + pressButton.w * 0.38 * 0.5,
    pressButton.y + pressButton.h / 2,
    true,
  );
  assert.equal((await sample()).volume, 0.5, 'a click on the track sets the slider');
  pressButton = need(await widget('toggle'), 'the toggle');
  await mouse(...centerOf(pressButton), true);
  assert.equal((await sample()).on, false);
  pressButton = need(await widget('name'), 'the name field');
  await mouse(...centerOf(pressButton), true);
  assert.equal((await ui()).editing, 'name', 'a click starts typing');
  pressButton = need(await widget('tabs'), 'the tabs');
  await mouse(pressButton.x + pressButton.w * 0.75, pressButton.y + pressButton.h / 2, true);
  assert.deepEqual(
    [(await sample()).tab, (await ui()).editing],
    [1, null],
    'a click on a tab changes it, and ends typing',
  );
  pressButton = need(await widget('list'), 'the list');
  await mouse(pressButton.x + 40, pressButton.y + 34 * 4 + 10, true);
  assert.deepEqual(
    [(await sample()).row, (await sample()).chosen],
    [10, 10],
    'a click picks the row under it (the list had scrolled to its end)',
  );
  await page.mouse.wheel(0, -300);
  await evaluate('LF.step(2)');
  await mouse(pressButton.x + 40, pressButton.y + 34 * 4 + 12, true);
  assert.deepEqual([(await sample()).row, (await sample()).chosen], [9, 9], 'the wheel scrolls a list by one row');
  pressButton = need(await widget('custom'), 'the custom widget');
  await mouse(...centerOf(pressButton), true);
  assert.equal((await sample()).custom, 1, 'a custom widget takes clicks');

  // ---- the confirm dialog: starts on No; cancel answers No; Yes by test activation
  await evaluate('(LF.ui.activate("ask"), LF.step(2))');
  uiState = await ui();
  assert.deepEqual([uiState.open, uiState.top, uiState.focused], [['zz_kernel_menu', 'confirm'], 'confirm', 'no']);
  assert.deepEqual(
    uiState.widgets.filter((item) => item.screen === 'zz_kernel_menu'),
    [],
    'the screen under a modal one is not live',
  );
  await evaluate('LF.step(1, true)');
  if (process.env.LF_SHOTS) await page.screenshot({ path: process.env.LF_SHOTS + '/ui-confirm.png' });
  await press('cancel');
  assert.deepEqual([(await ui()).top, (await sample()).chosen], ['zz_kernel_menu', 200]);
  await evaluate('(LF.ui.activate("ask"), LF.step(2), LF.ui.activate("yes"), LF.step(2))');
  assert.deepEqual([(await ui()).top, (await sample()).chosen], ['zz_kernel_menu', 100]);

  // ---- toasts (four at most, the same text is not stacked) and the banner
  await groupCaller(
    evaluate,
    'kernel_ui',
  )((LF) => {
    for (let i = 0; i < 6; i++) LF.extensions.kernel_ui.toast('Toast ' + i);
    LF.extensions.kernel_ui.toast('Toast 5');
    LF.extensions.kernel_ui.banner('A banner', 'warn');
    LF.step(2, true);
  });
  uiState = await ui();
  assert.deepEqual([uiState.toasts, uiState.banner], [['Toast 2', 'Toast 3', 'Toast 4', 'Toast 5'], 'A banner']);
  await evaluate('LF.step(1, true)');
  if (process.env.LF_SHOTS) await page.screenshot({ path: process.env.LF_SHOTS + '/ui-widgets.png' });
  await evaluate('(LF.step(170), LF.extensions.kernel_ui.banner(null))');
  uiState = await ui();
  assert.deepEqual([uiState.toasts, uiState.banner], [[], null], 'toasts go after 2.5 s');

  // ---- cancel closes the screen (the default back), and the context it found comes back
  await press('tabPrev');
  await press('cancel');
  uiState = await ui();
  assert.deepEqual([uiState.open, uiState.modal], [[], false]);
  assert.notEqual(await evaluate('LF.state().input.context'), 'text');
  /** @type {string[]} */
  const log = await read(evaluate, 'LF.extensions.kernel_ui.log()');
  // (In a build that has a title screen, leaving the title scene closes it first.)
  assert.deepEqual(log.filter((line) => line.startsWith('ui:') && !/ (title|hud)$/.test(line)).slice(0, 2), [
    'ui:open zz_kernel_menu',
    'ui:open confirm',
  ]);

  // Only the UI sounds, which this build does not carry, were missed. No errors.
  /** @type {string[]} */
  const missing = await read(evaluate, 'LF.missing.slice().sort()');
  // The UI's sounds come with the audio content, so they may be missing here. Nothing of the UI's own may be missing,
  // in any build.
  assert.deepEqual(
    missing.filter((key) => /^(screen|skin):|^str:(sys|zz)\.|zz_kernel/.test(key)),
    [],
  );
  if (!missing.some((key) => /^(object|room|enemy):/.test(key))) {
    assert.deepEqual(
      missing.filter((key) => !/^sfx:ui_/.test(key)),
      [],
      "and in the kernel's own build nothing else at all",
    );
  }
  assert.deepEqual(await loggedErrors(evaluate), []);
  return ran(skippedParts);
}
