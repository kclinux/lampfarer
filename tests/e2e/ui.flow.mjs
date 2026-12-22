// The whole save life of a player, through the game's screens, in a real browser:
// title -> New Game -> character creation (typed name, class, points) -> play -> Save from the pause menu ->
// reload the page -> Load from the slot picker -> Export (a real download) -> quit -> Import that file into
// another slot through the real file picker, opened by a real key press, with the import question answered.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pageCaller, pollUntil, read, need, gameCaller } from './lib/scenario.mjs';

/** @typedef {import('./lib/scenario.mjs').GameSummary} GameSummary */
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['ui'];

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  const game = gameCaller(evaluate);
  /** @type {() => Promise<import('./lib/scenario.mjs').UiSnapshot>} */
  const ui = () => read(evaluate, 'LF.state().ui');
  const widget = async (/** @type {string} */ id) => (await ui()).widgets.find((item) => item.id === id);
  const open = async () => (await ui()).open;
  /** @type {(viewX: number, viewY: number) => Promise<number[]>} */
  const pagePoint = async (viewX, viewY) =>
    page.evaluate(
      ([x, y]) => {
        const rect = /** @type {HTMLElement} */ (document.getElementById('game')).getBoundingClientRect(); // the game page has it
        return [rect.left + (x * rect.width) / 960, rect.top + (y * rect.height) / 540];
      },
      [viewX, viewY],
    );
  const click = async (/** @type {string} */ id) => {
    const found = await widget(id);
    assert.ok(found, 'widget ' + id + ' is there');
    const [x, y] = await pagePoint(found.x + found.w / 2, found.y + found.h / 2);
    await page.mouse.move(x, y);
    await evaluate('LF.step(2)');
    await page.mouse.down();
    await evaluate('LF.step(1)');
    await page.mouse.up();
    await evaluate('LF.step(2)');
  };
  /** @type {(id: string, value?: string | number | boolean) => Promise<void>} */
  const act = async (id, value) => {
    const activated =
      value === undefined
        ? await game((LF, widgetId) => LF.ui.activate(widgetId), id)
        : await game((LF, widgetId, widgetArgument) => LF.ui.activate(widgetId, widgetArgument), id, value);
    assert.equal(activated, true, 'activate ' + id);
    await evaluate('LF.step(3)');
  };
  const play = async () => {
    for (
      let i = 0;
      i < 8 && (await evaluate('LF.state().scene')) === 'play' && (await evaluate('LF.play.mode()')) === 'cutscene';
      i++
    ) {
      await evaluate('(LF.skipCutscene(), LF.step(30))');
    }
  };
  /** @type {() => Promise<import('./lib/scenario.mjs').UiHero>} */
  const hero = () => read(evaluate, 'LF.extensions.ui.hero()');

  await evaluate('LF.manual(true)');
  await evaluate('LF.step(2, true)');
  assert.ok((await open()).includes('title'), 'the title is up');
  assert.deepEqual(
    [(await ui()).focused, need(await widget('continue'), 'the continue widget').disabled],
    ['new', true],
    'no game yet: New Game has the focus, Continue is off',
  );

  // ---- New Game opens character creation (a real key)
  await page.keyboard.down('Enter');
  await evaluate('LF.step(2)');
  await page.keyboard.up('Enter');
  await evaluate('LF.step(4, true)');
  assert.equal((await ui()).top, 'create', 'New Game opens character creation');
  // the name: click the field, clear it, type, Enter
  await click('name');
  assert.equal((await ui()).editing, 'name', 'a click on the name starts typing');
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Backspace');
    await evaluate('LF.step(1)');
  }
  await page.keyboard.type(' Ash  Vale! ');
  await evaluate('LF.step(2)');
  assert.equal(
    need(await widget('name'), 'the name widget').value,
    ' Ash  Vale ',
    'the field takes only what the save keeps (the ! is dropped)',
  );
  await page.keyboard.press('Enter');
  await evaluate('LF.step(2)');
  // class with the keyboard: focus the class row and press right twice
  await act('class', 2);
  assert.equal(need(await widget('class'), 'the class widget').index, 2);
  assert.equal(
    need(await widget('name'), 'the name widget').value,
    'Ash Vale',
    'out of the field it shows the name that will be saved (trimmed, single spaces)',
  );
  // two points into Vigor, one into Might: the sliders stop at the four points
  // the attribute widgets are sliders: their value is a number
  const vigorBefore = /** @type {number} */ (need(await widget('attr_vigor'), 'the attr_vigor widget').value),
    mightBefore = /** @type {number} */ (need(await widget('attr_might'), 'the attr_might widget').value);
  await act('attr_vigor', vigorBefore + 2);
  await act('attr_might', mightBefore + 9);
  assert.deepEqual(
    [
      need(await widget('attr_vigor'), 'the attr_vigor widget').value,
      need(await widget('attr_might'), 'the attr_might widget').value,
    ],
    [vigorBefore + 2, mightBefore + 2],
    'four points, no more',
  );
  await act('begin');
  await evaluate('LF.step(10, true)');
  await play();
  /** @type {import('./lib/scenario.mjs').PageState} */
  const state = await read(evaluate, 'LF.state()');
  assert.deepEqual([state.scene, state.mode, (await open()).includes('hud')], ['play', 'playing', true], 'play began');
  const uiHero = await hero();
  assert.deepEqual(
    [uiHero.name, uiHero.heroClass, uiHero.attributes.vigor, uiHero.attributes.might],
    ['Ash Vale', 'stonewarden', vigorBefore + 2, mightBefore + 2],
    'the hero is the one made: ' + JSON.stringify(uiHero),
  );

  // ---- Save from the pause menu
  await evaluate('(LF.input.press("pause", 1), LF.step(3))');
  assert.equal((await ui()).top, 'pause', 'the pause menu opens');
  await act('save');
  /** @type {(GameSummary | null)[]} */
  const sums = await read(evaluate, 'LF.save.summaries()');
  assert.ok(sums[0] && sums[0].name === 'Ash Vale', 'slot 1 holds the hero: ' + JSON.stringify(sums[0]));
  assert.equal(await evaluate('LF.save.health()'), 'ok');
  assert.ok((await ui()).toasts.length >= 1, 'saving says so');

  // ---- a new page: Continue is offered; Load from the slot picker
  await page.reload();
  await page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 10000 });
  await evaluate('(LF.manual(true), LF.step(2, true))');
  assert.equal(
    need(await widget('continue'), 'the continue widget').disabled,
    false,
    'Continue is offered after a reload',
  );
  await act('load');
  assert.equal((await ui()).top, 'slots');
  await act('slot0');
  await act('a_load');
  await evaluate('LF.step(6, true)');
  assert.deepEqual([await evaluate('LF.state().scene'), (await hero()).name], ['play', 'Ash Vale'], 'the game is back');

  // ---- Export: a real download of the save
  await evaluate('(LF.input.press("pause", 1), LF.step(3))');
  const downloadWait = page.waitForEvent('download', { timeout: 5000 });
  await act('export');
  const download = await downloadWait;
  const file = await download.path();
  const text = fs.readFileSync(file, 'utf8');
  assert.ok(text.includes('Ash Vale') && text.length < 200000, 'the file holds the game');
  assert.ok(
    /^lampfarer-/.test(download.suggestedFilename()),
    'a file name the player can read: ' + download.suggestedFilename(),
  );

  // ---- quit, then Import the file into slot 2 through the real picker
  await act('quit');
  await evaluate('LF.step(4, true)');
  assert.equal(await evaluate('LF.state().scene'), 'title');
  await act('import');
  assert.equal((await ui()).top, 'slots');
  // Listen for the picker before anything can open it: the browser only hands it to the test once the
  // listener is in place, and a picker nobody takes is closed at once (the game then hears "canceled").
  const fileChooserWait = page.waitForEvent('filechooser', { timeout: 5000 });
  await act('a_import');
  assert.ok(
    (await ui()).widgets.some((item) => item.id === 'w_cancel'),
    'the picker waits for a key or a click: ' +
      JSON.stringify((await ui()).widgets.map((item) => item.id)) +
      JSON.stringify(await evaluate('LF.save.summaries()')),
  );
  await page.keyboard.press('Space');
  await evaluate('LF.step(2)');
  const chooser = await fileChooserWait;
  // The picker is open and the screen waits for it. Back leaves the wait (the way out in a browser that never says
  // the picker closed), and does not end the pick: the file chosen after it still comes to the import's question.
  assert.ok(
    (await ui()).widgets.some((item) => item.id === 'p_text'),
    'the screen waits for the picker: ' + JSON.stringify((await ui()).widgets.map((item) => item.id)),
  );
  await page.keyboard.press('Escape');
  await evaluate('LF.step(2)');
  const left = await ui();
  assert.ok(
    left.top === 'slots' && !left.widgets.some((item) => item.id === 'p_text'),
    'Back left the wait: ' + JSON.stringify([left.top, left.widgets.map((item) => item.id)]),
  );
  await chooser.setFiles(file);
  // The browser reads the chosen file on its own time, not on the game's clock: step the game one frame at a time,
  // 30 ms of real time apart, until the import's question is up (at most 1.8 s).
  await pollUntil(
    async () => {
      await evaluate('LF.step(1)');
      return (await ui()).top === 'confirm';
    },
    { timeoutMs: 1800, intervalMs: 30, what: 'the import to ask its question once the file was read' },
  );
  const question = need(await widget('text'), 'the text widget').text;
  assert.ok(
    question.includes('slot 2') && question.includes('Ash Vale'),
    'the question names the slot and the hero: ' + question,
  );
  await act('yes');
  await evaluate('LF.step(4)');
  /** @type {(GameSummary | null)[]} */
  const after = await read(evaluate, 'LF.save.summaries()');
  assert.ok(after[1] && after[1].name === 'Ash Vale', 'slot 2 holds the imported game: ' + JSON.stringify(after[1]));
  assert.ok(
    (await ui()).toasts.some((toast) => toast.includes('slot 2')),
    'the import says where it went',
  );

  assert.deepEqual(
    await call((LF) => LF.errors.map((/** @type {{ msg: string }} */ error) => error.msg)),
    [],
    'no errors',
  );
  const mine = [
    'title',
    'slots',
    'create',
    'options',
    'hud',
    'pause',
    'journal',
    'talent',
    'smith',
    'board',
    'waystone',
    'ring',
    'dialogue',
    'hint',
    'death',
    'saveinfo',
    'credits',
  ];
  /** @type {string[] | undefined} */
  const missing = await read(evaluate, 'LF.missing');
  assert.deepEqual(
    (missing || []).filter((key) => mine.some((id) => key === 'screen:' + id)),
    [],
    'no screen of the ui set is missing',
  );
}
