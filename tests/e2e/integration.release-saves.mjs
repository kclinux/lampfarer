// The real 1.0.0 saves in the built game. Each file of tests/unit/fixtures/save-1.0.0-*.wick.json
// (exports from full playthroughs of 1.0.0; never edited, see tests/unit/kernel.save.release.test.mjs, which also
// pins their SHA-256) goes in through the real file chooser, in Chromium, offline: Import into slot 1, the question
// answered Yes, then Load, and play. The game must hold what the file holds (hero, purse, gear, relics, flags,
// quests), open in the room the file was saved in, and log no error.
// Needs all content (the real rooms): a build without them reports a skip. Reloads the page between files.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { notRun, ran, inPlay, importAnsweredOrAsks, loggedErrors, read } from './lib/scenario.mjs';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), '../unit/fixtures');

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @returns {Promise<import('./lib/scenario.mjs').ScenarioOutcome | undefined>} the parts that did not run, when some did not
 */
export async function run(page, evaluate) {
  const files = fs
    .readdirSync(FIX)
    .filter((file) => /^save-1\.0\.0-.*\.wick\.json$/.test(file))
    .sort();
  assert.equal(files.length, 6, 'six 1.0.0 saves: ' + files.join(', '));
  /** @type {import('./lib/scenario.mjs').Registry} */
  const registry = await read(evaluate, 'LF.registry()');
  const lacks = ['hg_01', 'ho_03']
    .filter((id) => !(registry.room || []).includes(id))
    .concat(['title', 'slots'].filter((id) => !(registry.screen || []).includes(id)).map((id) => 'screen:' + id));
  if (lacks.length) {
    return notRun('integration.release-saves: this build lacks ' + lacks.join(' ') + ' (it needs all content)');
  }
  const json = JSON.stringify;
  for (const name of files) {
    const text = fs.readFileSync(path.join(FIX, name), 'utf8');
    /** @type {import('../../src/game/save.js').SaveData} a save the release wrote */
    const want = JSON.parse(text);
    await page.reload();
    await page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 15000 });
    await evaluate('(LF.manual(true), LF.save.erase(0), LF.save.erase(0), LF.step(2, true))');
    assert.equal(await evaluate('LF.save.summaries()[0]'), null, name + ': slot 1 is empty');
    // Import: the file chooser opens on the next click, as it does for a player.
    await evaluate('(LF.save.lastImport = null, LF.save.importSlot(0))');
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 10000 }),
      page.click('canvas', { position: { x: 6, y: 6 } }),
    ]);
    await fileChooser.setFiles(path.join(FIX, name));
    await page.waitForFunction(importAnsweredOrAsks, null, { timeout: 10000 });
    assert.equal(await evaluate('LF.save.lastImport'), null, name + ': nothing is written before the question');
    await evaluate('LF.step(2)');
    assert.equal(await evaluate('LF.ui.activate("yes")'), true, name + ': Yes');
    await evaluate('LF.step(3)');
    assert.deepEqual(await evaluate('LF.save.lastImport'), { ok: true, fixes: 0 }, name + ': the import');
    /** @type {import('../../src/game/save.js').GameSummary} */
    const sum = await read(evaluate, 'LF.save.summaries()[0]');
    assert.deepEqual(
      [sum.name, sum.heroClass, sum.level],
      [want.hero.name, want.hero.cls, want.hero.level],
      name + ': the slot shows the hero',
    );
    // Load and play.
    /** @type {ReturnType<typeof import('../../src/game/save.js').Save.load>} */
    const loaded = await read(evaluate, 'LF.save.load(0)');
    assert.deepEqual([loaded.ok, loaded.fixes, loaded.restored], [true, 0, false], name + ': the load ' + json(loaded));
    await evaluate('LF.step(30, true)');
    /** @type {import('./lib/scenario.mjs').PageState} */
    const seen = await read(evaluate, 'LF.state()');
    assert.equal(seen.scene, 'play', name + ': in play');
    assert.equal(seen.room && seen.room.id, want.pos.room, name + ': opens in the room it was saved in');
    const state = inPlay(seen);
    assert.deepEqual(
      [state.hero.level, state.hero.xp, state.hero.dead],
      [want.hero.level, want.hero.xp, false],
      name + ': the hero',
    );
    assert.deepEqual(
      state.res,
      {
        glim: want.res.glim,
        resin: want.res.resin,
        glass: want.res.glass,
        ore: want.res.ore,
        core: want.res.core,
        keys: want.res.keys,
      },
      name + ': the purse',
    );
    assert.deepEqual(state.gear, want.gear, name + ': gear');
    assert.deepEqual(state.relics, want.relics, name + ': relics');
    assert.deepEqual(state.flags, want.flags, name + ': flags');
    assert.deepEqual(Object.keys(state.quests).sort(), want.quests.map((quest) => quest.id).sort(), name + ': quests');
    assert.deepEqual(await loggedErrors(evaluate), [], name + ': no game error');
    console.log(
      'e2e: integration.release-saves: ' +
        name +
        ': imported, loaded, in ' +
        state.room.id +
        ' (mode ' +
        state.mode +
        '), level ' +
        state.hero.level +
        ', ' +
        state.flags.length +
        ' flags',
    );
  }
  return ran([]);
}
