// The story kernel in a real browser (ARCHITECTURE 3.21): the dialogue runner and the cutscene runner inside the play
// scene, with real input, and the skip rule: a skipped cutscene leaves what a watched one leaves.
// Uses only zz_kernel_* content, through the sample hook LF.extensions.kernel_ui.
import assert from 'node:assert/strict';
import { pageCaller, loggedErrors, read, need } from './lib/scenario.mjs';

/** @typedef {import('./lib/scenario.mjs').PageState} PageState */
/** @typedef {ReturnType<typeof import('../../src/game/cutscene.js').Cutscene.snapshot>} CutsceneView */

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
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
  const fresh = async () => {
    assert.equal(
      await evaluate(
        '(LF.manual(true), LF.extensions.kernel_ui.wire(), LF.newGame({ seed: 7, room: "zz_kernel_court" }))',
      ),
      true,
    );
    await evaluate('LF.step(5)');
  };
  const mode = () => evaluate('LF.play.mode()');
  /** @type {() => Promise<string[]>} */
  const stateFlags = () => read(evaluate, 'LF.state().flags');
  const flags = async () =>
    (await stateFlags()).filter((flag) => flag.startsWith('zz_kernel_') && !flag.startsWith('zz_kernel_court'));
  /** @type {() => Promise<NonNullable<PageState['dialogue']>>} */
  const dialogue = async () => {
    /** @type {PageState['dialogue']} */
    const shown = await read(evaluate, 'LF.state().dialogue');
    return need(shown, 'the dialogue in LF.state() (it comes with the game layer)');
  };
  /** @type {() => Promise<CutsceneView>} */
  const cutscene = () => read(evaluate, 'LF.extensions.kernel_ui.cutscene()');
  /** @type {() => Promise<string[]>} */
  const uiLog = () => read(evaluate, 'LF.extensions.kernel_ui.log()');
  /**
   * What the sample cutscene leaves (src/ui/screens/zz_kernel_ui.debug.js, `after`): its two flags, the kept actors,
   * the neutral entities, the zoom and the camera.
   * @type {() => Promise<{ flags: string, actors: CutsceneView['actors'], neutrals: number, zoom: number,
   *   camera: number[] }>}
   */
  const after = () => read(evaluate, 'LF.extensions.kernel_ui.after()');

  // ---- dialogue: mode, typewriter, flags when a line shows, choices, a chained dialogue, the end
  await fresh();
  assert.equal(await evaluate('LF.extensions.kernel_ui.say("zz_kernel_talk")'), true);
  let dialogueState = await dialogue();
  assert.deepEqual(
    [
      await mode(),
      await evaluate('LF.state().input.context'),
      dialogueState.id,
      dialogueState.index,
      dialogueState.speaker,
      dialogueState.shown,
      dialogueState.done,
    ],
    ['dialogue', 'dialogue', 'zz_kernel_talk', 0, 'Sample Speaker', 0, false],
  );
  assert.deepEqual(await flags(), ['zz_kernel_met'], 'a line sets its flags when it is first shown');
  /** @type {number} */
  const hero0 = await read(evaluate, 'LF.state().hero.x');
  await evaluate('(LF.input.move(1, 0), LF.step(20), LF.input.move(0, 0))');
  dialogueState = await dialogue();
  assert.equal(dialogueState.shown, 15, '45 characters per second: 15 after 20 steps');
  assert.equal(await evaluate('LF.state().hero.x'), hero0, 'the world is frozen while a dialogue runs');
  await press('confirm');
  dialogueState = await dialogue();
  assert.deepEqual(
    [dialogueState.index, dialogueState.done, dialogueState.shown],
    [0, true, dialogueState.text.replace(/\*/g, '').length],
    'the first confirm finishes the line',
  );
  await press('confirm');
  dialogueState = await dialogue();
  assert.deepEqual(
    [dialogueState.index, dialogueState.speaker, dialogueState.text],
    [1, '', 'And a line without a name plate, for Warden.'],
    'tokens are filled in; the narrator has no name plate',
  );
  await press('confirm', 2);
  dialogueState = await dialogue();
  assert.deepEqual(
    [dialogueState.index, dialogueState.done, dialogueState.choices],
    [2, false, null],
    'choices wait for the line',
  );
  await press('cancel');
  dialogueState = await dialogue();
  assert.deepEqual(
    [dialogueState.done, dialogueState.choices, dialogueState.choiceIndex],
    [true, ['Tell me more.', 'That is all.'], 0],
    'cancel only finishes the typing',
  );
  await press('down');
  assert.equal((await dialogue()).choiceIndex, 1);
  await press('down');
  assert.equal((await dialogue()).choiceIndex, 0, 'the highlight wraps');
  await press('confirm');
  dialogueState = await dialogue();
  assert.deepEqual(
    [dialogueState.id, dialogueState.index, await mode()],
    ['zz_kernel_more', 0, 'dialogue'],
    'a choice goes on to its dialogue',
  );
  assert.deepEqual(await flags(), ['zz_kernel_met', 'zz_kernel_more']);
  await press('confirm', 2);
  assert.deepEqual(
    [(await dialogue()).active, await mode(), await evaluate('LF.state().input.context')],
    [false, 'playing', 'game'],
  );
  assert.ok((await uiLog()).includes('said zz_kernel_talk'), 'onEnd runs once, at the very end');

  // ---- cutscene, watched to the end
  const watch = async () => {
    /**
     * What the cutscene showed, and (with LF_SHOTS) which kinds of frame were already shot.
     * @type {{ titles: Set<string>, captions: Set<string>, panels: Set<string>, modes: Set<unknown>, steps: number,
     *   title?: boolean, panel?: boolean, caption?: boolean }}
     */
    const seen = { titles: new Set(), captions: new Set(), panels: new Set(), modes: new Set(), steps: 0 };
    assert.equal(await evaluate('LF.extensions.kernel_ui.play("zz_kernel_cs")'), true);
    for (let i = 0; i < 400; i++) {
      const scene = await cutscene();
      if (scene.active === null) break;
      if (process.env.LF_SHOTS) {
        const tag = scene.title ? 'title' : scene.panel ? 'panel' : scene.caption ? 'caption' : null;
        if (tag && !seen[tag]) {
          seen[tag] = true;
          await evaluate('LF.step(8, true)');
          await page.screenshot({ path: process.env.LF_SHOTS + '/cs-' + tag + '.png' });
        }
      }
      if (scene.title) seen.titles.add(scene.title + ' / ' + scene.sub);
      if (scene.caption) seen.captions.add(scene.caption);
      if (scene.panel) seen.panels.add(scene.panel);
      seen.modes.add(await mode());
      if ((await dialogue()).active) await press('confirm');
      else await evaluate('LF.step(4, true)');
      seen.steps = i;
    }
    return seen;
  };
  await fresh();
  const seen = await watch();
  assert.deepEqual([...seen.titles], ['Kernel Scene / Every kind of step']);
  assert.deepEqual([...seen.captions].sort(), ['A caption, with *emphasis*.', 'A painting inside a scene.']);
  assert.deepEqual([...seen.panels], ['zz_kernel_panel']);
  assert.deepEqual(
    [...seen.modes].sort(),
    ['cutscene', 'dialogue'],
    'cutscene mode, and dialogue mode on top of it for the say step',
  );
  const watched = { after: await after(), flags: await flags(), mode: await mode() };
  assert.deepEqual(
    watched.after,
    {
      flags: 'true true',
      actors: [
        { id: 'guide', sprite: 'zz_kernel_orb', x: 620, y: 340, facing: watched.after.actors[0].facing, keep: true },
      ],
      neutrals: 1,
      zoom: 1,
      camera: [480, 280],
    },
    'the kept actor stands where its walk ended; the other is gone; the camera is back',
  );
  assert.equal(watched.mode, 'playing');
  assert.ok((await uiLog()).includes('cutscene:end zz_kernel_cs') && (await uiLog()).includes('played zz_kernel_cs'));

  // ---- the same cutscene skipped by holding the key: at once, in the middle of the say step, near the end
  for (const when of [0, 150, 260]) {
    await fresh();
    assert.equal(await evaluate('LF.extensions.kernel_ui.play("zz_kernel_cs")'), true);
    await call((LF, steps) => LF.step(steps), when);
    const scene = await cutscene();
    assert.equal(scene.active, 'zz_kernel_cs', 'still running after ' + when + ' steps');
    const key = (await dialogue()).active ? 'confirm' : 'skip';
    await call((LF, action) => {
      LF.input.hold(action);
      return LF.step(30);
    }, key);
    assert.equal(await evaluate('LF.state().cutscene'), 'zz_kernel_cs', 'a short hold does not skip');
    await call((LF, action) => {
      LF.step(25);
      LF.input.release(action);
      return LF.step(2);
    }, key);
    assert.equal(await evaluate('LF.state().cutscene'), null, 'holding for 0.8 s skips (step ' + scene.step + ')');
    assert.deepEqual(
      { after: await after(), flags: await flags(), mode: await mode() },
      watched,
      'skipped at step ' + scene.step + ' of ' + scene.steps + ': the same state as watched',
    );
    assert.ok((await uiLog()).includes('cutscene:end zz_kernel_cs skipped'));
  }

  // The kept actor goes with the room.
  await evaluate('(LF.warp("zz_kernel_hall", "w"), LF.step(3))');
  assert.deepEqual((await after()).actors, []);

  // Only the story and UI sounds, which this build does not carry, were missed. No errors.
  /** @type {string[]} */
  const missing = await read(evaluate, 'LF.missing.slice().sort()');
  if (process.env.LF_SHOTS) console.log('missing: ' + missing.join(', '));
  assert.deepEqual(
    missing.filter(
      (key) => !/^sfx:(ui_|text_blip$|cs_title$|page_turn$)/.test(key) && !/^(object|track|ambience):/.test(key),
    ),
    [],
    "the room's plain objects and its music aside",
  );
  assert.deepEqual(await loggedErrors(evaluate), []);
}
