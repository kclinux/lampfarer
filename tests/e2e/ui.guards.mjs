// Two guards against losing a game, in a real browser, with real keys:
//   - every slot in use: New Game on the title, with Enter pressed and held, opens the slot picker; New on a used
//     slot asks with the hero and level named and Cancel in front; Enter held on that question cancels it once and
//     takes nothing.
//   - a save refused for a reason other than storage (a newer version's text in the slot's backup): the pause menu's
//     Save says it did not work and puts Export in front; Export writes the game as it is now.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { need, pageCaller, read, gameCaller } from './lib/scenario.mjs';
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['ui'];

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  const gameCall = gameCaller(evaluate);
  /** @type {() => Promise<import('./lib/scenario.mjs').UiSnapshot>} */
  const ui = () => read(evaluate, 'LF.state().ui');
  const widget = async (/** @type {string} */ id) => (await ui()).widgets.find((item) => item.id === id);
  /** @type {() => Promise<string>} */
  const sums = () =>
    gameCall((LF) =>
      JSON.stringify(
        LF.save
          .summaries()
          .map(
            (/** @type {import('../../src/game/save.js').SlotSummary | null} */ summary) =>
              summary && [summary.name, summary.level, summary.savedAt],
          ),
      ),
    );
  /** @type {(keyName: string, steps?: number) => Promise<void>} */
  const key = async (keyName, steps) => {
    await page.keyboard.press(keyName);
    await call((LF, count) => LF.step(count), steps || 3);
  };
  /** @type {(keyName: string, steps: number) => Promise<void>} */
  const hold = async (keyName, steps) => {
    await page.keyboard.down(keyName);
    await call((LF, count) => LF.step(count), steps);
    await page.keyboard.up(keyName);
    await evaluate('LF.step(3)');
  };

  // ---- three games, one per slot, then a fresh page
  await evaluate('LF.manual(true)');
  for (let i = 0; i < 3; i++) {
    await gameCall((LF, slot) => {
      LF.newGame({ slot, name: 'Hero ' + (slot + 1) });
      return LF.step(10);
    }, i);
    await gameCall((LF, level) => {
      LF.grant({ level });
      return LF.step(2);
    }, i + 2);
    assert.equal(await evaluate('LF.save.write("manual")'), true, 'slot ' + (i + 1) + ' saved');
  }
  await page.reload();
  await page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 10000 });
  await evaluate('LF.manual(true)');
  await evaluate('LF.step(3, true)');
  const before = await sums();
  assert.equal((await ui()).top, 'title');

  // ---- New Game with Enter held: the slot picker, and nothing taken
  await key('ArrowDown');
  assert.equal((await ui()).focused, 'new');
  await hold('Enter', 40);
  assert.deepEqual(
    [(await ui()).top, await evaluate('LF.state().scene')],
    ['slots', 'title'],
    'every slot in use: New Game opens the slot picker',
  );
  // a card, then New: the question
  await key('Enter');
  assert.equal((await ui()).focused, 'a_new');
  await key('Enter');
  const question = need(await widget('g_text'), 'the question').text;
  /** @type {[string, number, number][]} every slot holds a game here: name, level, saved at */
  const games = JSON.parse(await sums());
  const asked = games.find((game) => question.includes(game[0]));
  assert.ok(asked && question.includes('level ' + asked[1]), 'the question names the hero and the level: ' + question);
  assert.equal((await ui()).focused, 'g_cancel', 'Cancel is in front');
  await hold('Enter', 40);
  assert.ok(
    (await ui()).widgets.some((item) => item.id === 'slot0'),
    'held Enter canceled once, back at the cards',
  );
  assert.deepEqual(
    [(await ui()).top, await evaluate('LF.state().scene'), await sums()],
    ['slots', 'title', before],
    'nothing was taken',
  );
  // Enter pressed again and again: card, New, Cancel, card... never a game
  for (let i = 0; i < 12; i++) await key('Enter', 2);
  assert.deepEqual([await evaluate('LF.state().scene'), await sums()], ['title', before]);
  for (let i = 0; i < 4 && (await ui()).top !== 'title'; i++) await key('Escape');
  assert.equal((await ui()).top, 'title');

  // ---- a refused save (not a storage failure): pause Save says so, Export in front
  await evaluate('LF.ui.activate("continue")');
  await evaluate('LF.step(10)');
  assert.equal(await evaluate('LF.state().scene'), 'play');
  /** @type {import('./lib/scenario.mjs').UiHero} */
  const shown = await read(evaluate, 'LF.extensions.ui.hero()');
  const slot = shown.slot;
  await page.evaluate(
    (saveKey) => localStorage.setItem(saveKey, '{"format":"lampfarer-save","v":99}'),
    'lf1d.slot' + slot + '.bak',
  );
  await evaluate('(LF.grant({ res: { glim: 7 } }), LF.step(2))');
  await evaluate('LF.ui.open("pause")');
  await evaluate('LF.step(3)');
  await evaluate('LF.ui.activate("save")');
  await evaluate('LF.step(3)');
  const field = await widget('f_text');
  assert.ok(
    field && /did not work/.test(field.text) && /Export/.test(field.text),
    'Save says it did not work and what to do: ' + JSON.stringify(field),
  );
  assert.equal((await ui()).focused, 'f_export');
  const downloadWait = page.waitForEvent('download', { timeout: 5000 });
  await key('Enter');
  const download = await downloadWait;
  const text = fs.readFileSync(await download.path(), 'utf8');
  assert.ok(text.includes('"format":"lampfarer-save"'), 'a save file, with the current format id');
  assert.equal(await evaluate('LF.save.health()'), 'ok', 'storage works; the save was refused for another reason');
  assert.deepEqual(
    await call((LF) =>
      LF.errors
        .filter((/** @type {{ msg: string }} */ error) => !/pre-write|refused|newer/.test(error.msg))
        .map((/** @type {{ msg: string }} */ error) => error.msg),
    ),
    [],
  );
}
