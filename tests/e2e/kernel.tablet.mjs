// One voice for one piece of news (ARCHITECTURE 3.19). A tablet read for the first time unlocks a journal entry: the
// HUD announces it from codex:unlock, so the tablet itself stays quiet. Read again, nothing is unlocked and the tablet
// names itself. Walked with real input at the tablet of tw_01 (13,3). Arriving in tw_01 first writes one other entry,
// which story progress earns (the Gloam-touched).
// It needs the real rooms, the story's codex and the screens; a build without them reports a skip.
import assert from 'node:assert/strict';
import { notRun, pageCaller, ran, read, gameCaller } from './lib/scenario.mjs';

const ROOM = 'tw_01',
  TAB = [13, 3],
  STAND = [13, 4],
  TABLET_ID = 'tab_tw_1';

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @returns {Promise<import('./lib/scenario.mjs').ScenarioOutcome | undefined>} the parts that did not run, when some did not
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  const game = gameCaller(evaluate);
  await evaluate('LF.manual(true)');
  /** @type {import('./lib/scenario.mjs').Registry} */
  const registry = await read(evaluate, 'LF.registry()');
  if (
    !registry.room.includes(ROOM) ||
    !(registry.codex || []).includes(TABLET_ID) ||
    !registry.screen.includes('hud')
  ) {
    return notRun('kernel.tablet: this build lacks the rooms, the codex or the HUD (it needs all content)');
  }
  for (let slot = 0; slot < 3; slot++) await game((LF, index) => LF.save.erase(index), slot);
  /** @type {number} */
  const unlocksAtStart = await read(evaluate, 'LF.events.emitted("codex:unlock")');
  assert.equal(await game((LF, room) => LF.newGame({ seed: 5, room }), ROOM), true);
  // Arriving in tw_01 earns the entry on the Gloam-touched (src/story/codex.js, unlock flag:visited.tw_01): an entry
  // that story progress writes, not a tablet. Once, on arrival.
  assert.equal(
    /** @type {number} */ (await read(evaluate, 'LF.events.emitted("codex:unlock")')) - unlocksAtStart,
    1,
    'arriving in ' + ROOM + ' writes one journal entry',
  );
  await evaluate('(LF.grant({ god: true }), LF.step(5))');
  for (
    let i = 0;
    i < 12 && ((await evaluate('LF.state().cutscene')) || (await evaluate('LF.state().dialogue.active')));
    i++
  ) {
    await evaluate('(LF.skipCutscene(), LF.dialogue.advance(), LF.step(20))');
  }
  // Let the news of arriving (the room's name, a quest line) run out, so only the tablet's news is counted.
  /**
   * Reads the toasts on screen and the ones held back, as text.
   * @returns {Promise<string[]>} the news
   */
  const news = () =>
    call((LF) => {
      const uiState = LF.state().ui;
      if (!uiState) throw new Error('LF.state() has no ui (it comes with the game layer)');
      return uiState.toasts
        .concat(uiState.held)
        .map((/** @type {string | { text: string }} */ toast) => (typeof toast === 'string' ? toast : toast.text));
    });
  const quiet = async () => {
    for (let i = 0; i < 40 && (await news()).length; i++) await evaluate('LF.step(30)');
    assert.deepEqual(await news(), [], 'the earlier toasts have run out');
  };
  /** @returns {Promise<string[]>} the news after the hero reads the tablet */
  const readTablet = async () => {
    assert.equal(
      await game((LF, [x, y]) => LF.bot.walkTo(x, y), STAND),
      true,
      'the hero reaches the tile under the tablet',
    );
    await evaluate('(LF.input.move(0, -1), LF.step(8), LF.input.move(0, 0), LF.step(2))'); // face it
    /** @type {number} */
    const readsBefore = await read(evaluate, 'LF.events.emitted("tablet:read")');
    await evaluate('(LF.input.press("interact", 2), LF.step(4))');
    assert.equal(
      /** @type {number} */ (await read(evaluate, 'LF.events.emitted("tablet:read")')) - readsBefore,
      1,
      'the interact key read the tablet at ' + TAB.join(','),
    );
    assert.equal(await evaluate('LF.state().mode'), 'playing');
    return news();
  };
  await quiet();
  /** @type {number} */
  const unlocksBefore = await read(evaluate, 'LF.events.emitted("codex:unlock")');
  /** @returns {Promise<number>} the journal entries unlocked so far */
  const unlocked = () => read(evaluate, 'LF.events.emitted("codex:unlock")');
  const first = await readTablet();
  assert.equal((await unlocked()) - unlocksBefore, 1, 'the first read unlocks the entry');
  assert.equal(first.length, 1, 'one toast on a first read, not two: ' + JSON.stringify(first));
  assert.match(first[0], /The First Lighting/, 'and it names the entry');
  assert.match(first[0], /journal/i, "in the HUD's words (the journal has a new entry)");
  await quiet();
  const second = await readTablet();
  assert.equal((await unlocked()) - unlocksBefore, 1, 'a second read unlocks nothing');
  assert.equal(second.length, 1, 'one toast on a later read: ' + JSON.stringify(second));
  assert.match(second[0], /^Tablet: The First Lighting/, "the tablet's own line");
  assert.deepEqual(await evaluate('LF.errors'), [], 'no errors');
  console.log(
    'e2e: kernel.tablet: first read, one toast (' + first[0] + '); second read, one toast (' + second[0] + ')',
  );
  return ran([]);
}
