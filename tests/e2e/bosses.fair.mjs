// Boss fairness (DESIGN 8): every attack telegraphed for at least 0.5 s, no unavoidable damage. The hero
// stands still at the arena's spawn through every phase of every boss (healed each second, never moving, never
// shooting) while src/game/bosses/bosses.debug.js matches each hero:hurt event to the attack that caused it: a hit counts as fair
// only when the attack's telegraph ran for >= 0.5 s and the hero was inside the shape shown (melee and area), or the
// projectile's lane or landing circle was shown for >= 0.5 s (shots). An add the boss spawned may hurt by touch or by
// its own attack once it has been seen for 0.5 s: its spawn-in is its warning. Nothing else may hurt.
import assert from 'node:assert/strict';
import { pageCaller, gameCaller, groupCaller, loggedErrors, read } from './lib/scenario.mjs';

/** @typedef {import('./lib/scenario.mjs').PageState} PageState */
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['bosses'];

/**
 * Each boss: its kind, its arena and the arena's copy, the relics it is fought with.
 * @type {{ kind: string, room: string, copy: string, relics: string[] | 'all' }[]}
 */
const BOSSES = [
  { kind: 'briarmother', room: 'tw_08', copy: 'zz_bo_tw', relics: ['kindle'] },
  { kind: 'glasswarden', room: 'gd_08', copy: 'zz_bo_gd', relics: ['kindle', 'windstep'] },
  { kind: 'bellowsking', room: 'cf_08', copy: 'zz_bo_cf', relics: 'all' },
  { kind: 'colossus', room: 'ho_03', copy: 'zz_bo_ho', relics: 'all' },
];
const SECONDS = 24; // per phase

/**
 * The line the log gives a fight: its phases, the hits taken, by attack, and the shortest warnings.
 * @param {string} kind the boss kind
 * @param {number} phases the boss's phases
 * @param {number} hurts the hits taken in all phases
 * @param {import('./lib/scenario.mjs').BossReport} report the fight's report
 * @returns {string} the line
 */
function summary(kind, phases, hurts, report) {
  return (
    '  ' +
    kind +
    ': ' +
    phases +
    ' phase(s), ' +
    hurts +
    ' hits, by attack ' +
    JSON.stringify(report.kinds) +
    ', shortest warning ' +
    report.minWarn +
    ' s (shots ' +
    report.minVolleyWarn +
    ' s)'
  );
}

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  const game = gameCaller(evaluate);
  /** @type {import('./lib/scenario.mjs').Registry} */
  const registry = await read(evaluate, 'LF.registry()');
  for (const boss of BOSSES) {
    const room = registry.room && registry.room.includes(boss.room) ? boss.room : boss.copy;
    assert.equal(
      await game((LF, id) => {
        LF.manual(true);
        return LF.newGame({ seed: 11, room: id });
      }, room),
      true,
    );
    await game((LF, relics) => LF.grant({ relics, level: 8, heal: true }), boss.relics);
    await evaluate('LF.extensions.bo.watch()');
    await evaluate('(LF.ui && LF.ui.close("talent"), true)');
    assert.ok(
      /** @type {number} */ (
        await call((LF) =>
          LF.stepUntil((/** @type {PageState} */ state) => state.mode === 'playing' && !!state.boss, 1800),
        )
      ) >= 0,
      boss.kind + ': the fight starts',
    );
    /** @type {number} */
    const phases = await read(evaluate, 'LF.state().boss.phases');
    let hurts = 0;
    for (let phase = 1; phase <= phases; phase++) {
      if (phase > 1) {
        assert.ok(
          await groupCaller(evaluate, 'bo')((LF, targetPhase) => LF.extensions.bo.toPhase(targetPhase), phase),
          boss.kind + ': to phase ' + phase,
        );
        await evaluate('LF.input.clear()');
        assert.ok(
          /** @type {number} */ (
            await call(
              (LF, targetPhase) =>
                LF.stepUntil(
                  (/** @type {PageState} */ state) =>
                    state.mode === 'playing' && state.boss && state.boss.phase === targetPhase,
                  60 * 60,
                ),
              phase,
            )
          ) >= 0,
          boss.kind + ': phase ' + phase + ' begins',
        );
      }
      /** @type {import('./lib/scenario.mjs').BossReport} */
      const reportBefore = await read(evaluate, 'LF.extensions.bo.report()');
      const before = reportBefore.hurts;
      await game((LF, seconds) => {
        for (let i = 0; i < seconds; i++) {
          LF.step(60);
          LF.grant({ heal: true });
          if (!LF.state().boss) break;
        }
        return true;
      }, SECONDS);
      /** @type {import('./lib/scenario.mjs').BossReport} */
      const report = await read(evaluate, 'LF.extensions.bo.report()');
      hurts += report.hurts - before;
      assert.ok(report.hurts > before, boss.kind + ' phase ' + phase + ': standing still gets hit (the boss attacks)');
    }
    /** @type {import('./lib/scenario.mjs').BossReport} */
    const report = await read(evaluate, 'LF.extensions.bo.report()');
    console.log(summary(boss.kind, phases, hurts, report));
    assert.deepEqual(report.unfair, [], boss.kind + ': every hit warned');
    assert.equal(report.short, 0, boss.kind + ': no telegraph shorter than 0.5 s');
    // adds: their touch is fair once seen for 0.5 s; the kernel's spawn-in must cover it
    if (report.minSpawnIn !== null) {
      assert.ok(report.minSpawnIn >= 0.5, boss.kind + ': an add spawned with ' + report.minSpawnIn + ' s of spawn-in');
    }
    if (report.adds) {
      console.log(
        '    adds: ' + JSON.stringify(report.addKinds) + ', youngest add to hurt: ' + report.minAddAge + ' s',
      );
    }
    assert.ok(report.minWarn !== null && report.minWarn >= 0.5, boss.kind + ': shortest warning ' + report.minWarn);
    const errors = await loggedErrors(evaluate);
    assert.deepEqual(errors, [], boss.kind + ' errors');
  }
}
