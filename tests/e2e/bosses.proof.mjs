// The boss runner, proved end to end. One small boss through the whole of ARCHITECTURE 3.18 in a real browser:
// the sealed arena, the intro cutscene by id, a telegraphed attack that hurts only after its warning, the phase
// pip at 50%, the phase change (motes, boss:phase), the death sequence, the defeat cutscene, flags, unsealing.
import assert from 'node:assert/strict';
import { pageCaller, stateReader, playReader, playUntil, loggedErrors, read } from './lib/scenario.mjs';
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['bosses'];

/** @typedef {import('./lib/scenario.mjs').PageState} PageState */

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  const readState = stateReader(evaluate);
  const play = playReader(evaluate);
  const until = playUntil(evaluate);
  assert.equal(await evaluate('(LF.manual(true), LF.newGame({ seed: 3, room: "zz_bo_proof" }))'), true);
  await evaluate('LF.extensions.bo.watch()');
  // the intro cutscene runs first (the world is frozen under it), then the boss wakes
  assert.equal(await readState((state) => state.mode), 'cutscene');
  /** @type {number} */
  const introSteps = await call((LF) =>
    LF.stepUntil((/** @type {PageState} */ state) => state.mode === 'playing', 600),
  );
  assert.ok(introSteps > 0, 'intro ends');
  assert.deepEqual(
    await play((state) => {
      const boss = state.boss;
      if (!boss) throw new Error('no boss fight');
      return [state.room.sealed, boss.kind, boss.phase, boss.phases, state.flags.includes('boss.zz_bo_proof.seen')];
    }),
    [true, 'zz_bo_proof', 1, 2, true],
  );
  // stand still: the stomp is warned for 0.7 s before it lands, then it hurts
  /** @type {number} */
  const hpBefore = await play((state) => state.hero.hp);
  const warnAt = await until((state) => state.telegraphs > 0, 300);
  assert.ok(warnAt >= 0, 'a telegraph appears');
  await evaluate('LF.step(30)');
  assert.equal(await play((state) => state.hero.hp), hpBefore, 'no damage during the warning');
  assert.ok(
    (await until((state, hp) => state.hero.hp < hp, 60, hpBefore)) >= 0,
    'the stomp lands when the warning ends',
  );
  // phase pip at 50%
  await evaluate('LF.grant({ god: true, heal: true })');
  await evaluate('LF.boss.setHp(59)');
  await evaluate('LF.step(30)');
  assert.equal(
    await play((state) => {
      if (!state.boss) throw new Error('no boss fight');
      return state.boss.phase;
    }),
    2,
  );
  /** @type {import('./lib/scenario.mjs').BossReport} */
  const report1 = await read(evaluate, 'LF.extensions.bo.report()');
  assert.equal(report1.events['boss:phase'], 1);
  // fight it down with real shots
  /** @type {number} */
  const steps = await call((LF) => {
    LF.input.hold('shoot');
    return LF.stepUntil((/** @type {PageState} */ state) => {
      if (state.boss) LF.input.aimAt(300, 140);
      return !state.boss;
    }, 1800);
  });
  assert.ok(steps > 0, 'the boss falls to shots');
  await evaluate('LF.input.clear()');
  assert.ok(
    (await until((state) => state.mode === 'playing' && state.flags.includes('boss.zz_bo_proof.dead'), 900)) >= 0,
    'defeat cutscene, then the flag',
  );
  assert.deepEqual(await play((state) => [state.room.sealed, state.room.cleared, state.boss]), [false, true, null]);
  /** @type {import('./lib/scenario.mjs').BossReport} */
  const report = await read(evaluate, 'LF.extensions.bo.report()');
  assert.equal(report.events['boss:dead'], 1);
  assert.ok(report.hurts >= 1 && report.unfair.length === 0, JSON.stringify(report));
  const errors = await loggedErrors(evaluate);
  assert.deepEqual(errors, []);
  /** @type {string[]} */
  const missing = await read(evaluate, 'LF.missing.slice()');
  for (const key of missing) {
    assert.ok(
      /^(object|fx|sfx|str|sprite|track|ambience|tileset|cutscene|enemy|projectile|weather|screen):/.test(key) &&
        !/zz_bo|bosses|boss\./.test(key),
      'unexpected fallback ' + key,
    );
  }
}
