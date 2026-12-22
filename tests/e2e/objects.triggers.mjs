// Trigger objects that start scenes (ARCHITECTURE 3.21, "Who plays a cutscene"): a trigger with a `when` condition
// is checked for as long as the hero stands inside its zone, not only on the step he enters. For the three relic
// rooms and the Hollow door: walk into the zone with the condition false (nothing plays), make it true while standing
// inside (the scene plays once), leave and come back (nothing), save, reload, walk in again (nothing).
// Needs the story set for the scenes; a room or scene not in the build is reported as a part not run.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode } from '../../tools/lib/solver/search.mjs';
import { pageCaller, gameCaller, ran, loggedErrors, read, need } from './lib/scenario.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * Each case: the room, the scene its trigger starts, and the grant that makes the trigger's condition true.
 * @type {{ room: string, cutscene: string, grant: { relics?: string[], kindlings?: 'all' } }[]}
 */
const CASES = [
  { room: 'tw_05', cutscene: 'cs_relic_kindle', grant: { relics: ['kindle'] } },
  { room: 'gd_05', cutscene: 'cs_relic_windstep', grant: { relics: ['windstep'] } },
  { room: 'cf_05', cutscene: 'cs_relic_prism', grant: { relics: ['prism'] } },
  { room: 'hg_01', cutscene: 'cs_hollow_open', grant: { kindlings: 'all' } },
];

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @returns {Promise<import('./lib/scenario.mjs').ScenarioOutcome | undefined>} the parts that did not run, when some did not
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  const game = gameCaller(evaluate);
  /** @type {import('./lib/scenario.mjs').Registry} */
  const registry = await read(evaluate, 'LF.registry()');
  const rooms = new Set(registry.room || []),
    scenes = new Set(registry.cutscene || []);
  let proved = 0;
  const skippedParts = [];
  for (const testCase of CASES) {
    if (!rooms.has(testCase.room) || !scenes.has(testCase.cutscene)) {
      skippedParts.push(
        'objects.triggers: ' +
          testCase.room +
          '/' +
          testCase.cutscene +
          ' (the room or the scene is not in this build)',
      );
      continue;
    }
    const tag = testCase.room + ' ' + testCase.cutscene;
    await game((LF, room) => {
      LF.manual(true);
      LF.newGame({ seed: 5, room });
      LF.grant({ god: true });
      return LF.step(4);
    }, testCase.room);
    // Zone tiles come from the room file itself (the test reads the source the build was made from).
    const roomModule = await import('../../src/world/rooms/' + testCase.room + '.js');
    const trigger = roomModule.default.objects.find(
      (/** @type {{ type: string, cutscene?: string, x: number, y: number, w?: number, h?: number }} */ object) =>
        object.type === 'trigger' && object.cutscene === testCase.cutscene,
    );
    assert.ok(trigger, tag + ': the room has the trigger');
    /** @type {number[][]} */
    const tiles = [];
    for (let y = trigger.y; y < trigger.y + (trigger.h || 1); y++) {
      for (let x = trigger.x; x < trigger.x + (trigger.w || 1); x++) tiles.push([x, y]);
    }
    const walkIn = async function () {
      for (const [x, y] of tiles) {
        if (await game((LF, tileX, tileY) => LF.bot.walkTo(tileX, tileY), x, y)) return true;
      }
      return false;
    };
    // Events.count counts listeners, so a scene is seen by the play mode it puts the game in.
    /**
     * Steps until a scene plays.
     * @param {number} stepLimit the most steps to take
     * @returns {Promise<boolean>} whether a scene played
     */
    const plays = async (stepLimit) =>
      /** @type {number} */ (
        await call(
          (LF, limit) =>
            LF.stepUntil(
              (/** @type {import('./lib/scenario.mjs').PageState} */ state) => state.mode === 'cutscene',
              limit,
            ),
          stepLimit,
        )
      ) >= 0;
    /** @returns {Promise<number>} the steps until play runs again after the scene is skipped, or -1 */
    const endScene = async function () {
      await evaluate('(LF.input.hold("skip"), LF.step(70), LF.input.release("skip"), LF.step(2))');
      return call((LF) =>
        LF.stepUntil((/** @type {import('./lib/scenario.mjs').PageState} */ state) => state.mode === 'playing', 2400),
      );
    };

    // 1. Condition false: walking in plays nothing.
    let inside = await walkIn();
    if (!inside) {
      // The zone may stand behind the room's puzzle: solve it first with a stored proof.
      const file = path.join(ROOT, 'tests/solutions', testCase.room + '.json');
      assert.ok(fs.existsSync(file), tag + ': zone not reachable and no proof to open the way');
      const stored = /** @type {import('../../tools/solve.mjs').RoomProofs} */ (
        JSON.parse(fs.readFileSync(file, 'utf8'))
      );
      const proof = need(
        stored.proofs.find((candidate) => candidate.spawn === 'default' && !candidate.flags.length),
        tag + ': a proof from the default entry with no flags',
      );
      // The proof's relics, less the one whose arrival is the trigger's condition.
      const given = testCase.grant.relics || [];
      await game(
        (LF, relics) => LF.grant({ relics }),
        proof.relics.filter((relic) => !given.includes(relic)),
      );
      const acts = [];
      for (const action of decode(proof.actions)) {
        if (action.type === 'blink') acts.push({ type: 'wait' }, { type: 'wait' }, { type: 'wait' });
        acts.push(action);
      }
      await game((LF, room, actions) => LF.bot.solve(room, actions), testCase.room, acts);
      inside = await walkIn();
    }
    assert.ok(inside, tag + ': the hero reaches the zone');
    assert.equal(await plays(30), false, tag + ': nothing plays while the condition is false');

    // 2. The condition turns true while the hero stands inside: the scene plays.
    await game((LF, grant) => LF.grant(grant), testCase.grant);
    assert.equal(await plays(30), true, tag + ': the scene starts while the hero is inside');
    assert.ok((await endScene()) >= 0, tag + ': the scene ends');
    /** @type {string[]} */
    const flags = await read(evaluate, 'LF.state().flags');
    assert.ok(flags.includes('cs.' + testCase.cutscene), tag + ': flag cs.' + testCase.cutscene + ' is set');
    assert.equal(await plays(30), false, tag + ': it does not start again while the hero stays');

    // 3. Out and back in: nothing.
    await game((LF, room) => {
      LF.warp(room, 'default');
      return LF.step(4);
    }, testCase.room);
    assert.ok(await walkIn(), tag + ': back to the zone');
    assert.equal(await plays(30), false, tag + ': not again on a second visit');

    // 4. Save, reload, walk in: nothing.
    assert.equal(await evaluate('LF.save.write("manual")'), true, tag + ': saved');
    /** @type {ReturnType<typeof import('../../src/game/save.js').Save.load>} */
    const loaded = await read(evaluate, 'LF.save.load(0)');
    assert.equal(loaded.ok, true, tag + ': loaded');
    await evaluate('LF.step(10)');
    assert.ok(await walkIn(), tag + ': to the zone after the reload');
    assert.equal(await plays(30), false, tag + ': not again after a reload');
    proved++;
  }
  const errors = await loggedErrors(evaluate);
  assert.deepEqual(errors, [], 'errors');
  console.log('e2e: objects.triggers: ' + proved + ' scene triggers proved');
  return ran(skippedParts);
}
