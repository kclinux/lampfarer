// Each class against DESIGN 4.2, in a real browser. Start attributes, health, the shot
// numbers (base x the attribute factors of ARCHITECTURE 3.14), shots per trigger pull, the fire rate
// with the trigger held, the dash, and the skill's aether cost. Room: zz_gp_range (empty hall).
import assert from 'node:assert/strict';
import { pageCaller, gameCaller, read, need } from './lib/scenario.mjs';
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['gameplay'];

const DESIGN = {
  // DESIGN 4.2
  emberwright: {
    attributes: [2, 1, 2, 4, 1],
    hp: 90,
    rate: 5.0,
    damage: 9,
    speed: 520,
    range: 9,
    shots: 1,
    cost: 40,
    charges: 1,
  },
  gladewatch: {
    attributes: [3, 2, 3, 1, 3],
    hp: 100,
    rate: 2.2,
    damage: 22,
    speed: 760,
    range: 12,
    shots: 1,
    cost: 35,
    charges: 2,
  },
  stonewarden: {
    attributes: [3, 4, 1, 2, 1],
    hp: 130,
    rate: 3.0,
    damage: 7,
    speed: 480,
    range: 8,
    shots: 3,
    cost: 45,
    charges: 1,
  },
};
// Asserts that actual is within epsilon of expected.
/** @type {(actual: number, expected: number, epsilon: number, msg: string) => void} */
const near = (actual, expected, epsilon, msg) =>
  assert.ok(Math.abs(actual - expected) <= epsilon, msg + ': ' + actual + ' vs ' + expected);

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  const play = gameCaller(evaluate);
  await evaluate('LF.manual(true)');
  for (const [classId, design] of Object.entries(DESIGN)) {
    assert.equal(
      await play(
        (LF, heroClass) => LF.newGame({ cls: heroClass, boon: 'scavenger', seed: 4, room: 'zz_gp_range' }),
        classId,
      ),
      true,
      classId + ' new game',
    );
    await evaluate('LF.step(10)');
    /** @type {import('./lib/scenario.mjs').PageHero} */
    const hero = await read(evaluate, 'LF.state().hero');
    const [might, vigor, , focus] = design.attributes; // Swift (the third) has no shot number of its own
    const stats = need(hero.stats, classId + ' hero stats');
    assert.equal(stats.maxHp, design.hp + 12 * vigor, classId + ' health');
    near(stats.shotRate / (1 + 0.06 * focus), design.rate, 1e-9, classId + ' shots per second');
    near(stats.shotDmg / (1 + 0.08 * might), design.damage, 1e-9, classId + ' damage');
    near(stats.shotSpeed, design.speed, 1e-9, classId + ' shot speed');
    near(stats.shotRange, design.range * 40, 1e-9, classId + ' range');
    near(stats.skillCost, design.cost, 1e-9, classId + ' skill cost');
    assert.equal(stats.dashCharges, design.charges, classId + ' dash charges');
    assert.equal(stats.shots, design.shots, classId + ' shots in the stats');

    // one tap of the trigger: the number of projectiles of one pull
    await evaluate('(LF.input.aimDir(1, 0), LF.input.press("shoot", 1), LF.step(2))');
    assert.equal(await evaluate('LF.state().projectiles'), design.shots, classId + ' projectiles per pull');
    await evaluate('LF.step(90)');
    assert.equal(await evaluate('LF.state().projectiles'), 0, classId + ' shots gone');

    // trigger held for one second: pulls = 1 + floor(rate) (the first fires at once), each pull design.shots
    /** @type {number} */
    const shots = await call((LF) => {
      LF.input.hold('shoot');
      let seen = 0,
        last = 0;
      for (let i = 0; i < 60; i++) {
        LF.step(1);
        const projectiles = LF.state().projectiles;
        if (projectiles === undefined) throw new Error('no game in play');
        if (projectiles > last) seen += projectiles - last;
        last = projectiles;
      }
      LF.input.release('shoot');
      return seen;
    });
    const pulls = shots / design.shots;
    assert.ok(
      Math.abs(pulls - stats.shotRate) <= 1.01,
      classId + ' pulls in a second ' + pulls + ' at rate ' + stats.shotRate,
    );
    await evaluate('LF.step(90)');

    // dash: about 3 tiles
    /** @type {number} */
    const dashed = await call((LF) => {
      const heroX = () => {
        const heroNow = LF.state().hero;
        if (!heroNow) throw new Error('no game in play');
        return heroNow.x;
      };
      const x0 = heroX();
      LF.input.move(1, 0);
      LF.input.press('dash', 2);
      LF.step(12);
      LF.input.move(0, 0);
      return heroX() - x0;
    });
    assert.ok(dashed > 100 && dashed < 180, classId + ' dash ' + dashed);

    // skill: costs its aether
    await evaluate('LF.step(120)');
    /** @type {number} */
    const aetherBefore = await read(evaluate, 'LF.state().hero.aether');
    await evaluate('(LF.input.press("skill", 2), LF.step(3))');
    /** @type {number} */
    const aetherAfter = await read(evaluate, 'LF.state().hero.aether');
    near(aetherBefore - aetherAfter, design.cost, 1.5, classId + ' aether spent on the skill');
    await evaluate('LF.step(150)');
  }
  const errors = await call((LF) => LF.errors.map((/** @type {{ msg: string }} */ error) => error.msg));
  assert.deepEqual(errors, []);
}
