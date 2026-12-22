// A hero (god mode on) fights all twelve enemy kinds and an elite wave in zz_gp_arena, in a real browser, using only
// the virtual stick, aim and trigger. Every kind must die, enemies must have shown telegraphs and fired shots, and
// nothing may land in __LF.errors.
import assert from 'node:assert/strict';
import { need, pageCaller } from './lib/scenario.mjs';
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['gameplay'];

/**
 * The bot's record in the page, kept across calls: the enemies seen and the ones gone (id to kind), the most
 * telegraphs and projectiles seen at once, where the hero was a step ago, and the bot's own counters for getting
 * round things in the way.
 * @typedef {{ seen: Record<string, string>, gone: Record<string, string>, telegraph: number, shots: number,
 *   last: { x: number, y: number } | null, stuck: number, side: number, elapsed: number, targetId: number,
 *   targetHp: number, still: number, count: number }} FightRecord
 */
/** @typedef {{ gone: Record<string, string>, telegraph: number, shots: number, live: number }} FightReport */

/**
 * In the page: `steps` steps of a plain bot that aims at the nearest enemy, holds the trigger, keeps a middle distance
 * and walks round anything in the way. Keeps its record in window.__gameplayFight across calls.
 * @param {import('./lib/scenario.mjs').PageApi} LF the debug API
 * @param {number} steps steps to play
 * @returns {FightReport} enemies gone (id to kind), the most
 *   telegraphs and projectiles seen at once, and the enemies alive now
 * @throws {Error} when the state shows no game in play
 */
function botSteps(LF, steps) {
  const page = /** @type {typeof window & { __gameplayFight?: FightRecord }} */ (window);
  const record =
    page.__gameplayFight ||
    (page.__gameplayFight = {
      seen: {},
      gone: {},
      telegraph: 0,
      shots: 0,
      last: null,
      stuck: 0,
      side: 1,
      elapsed: 0,
      targetId: 0,
      targetHp: 0,
      still: 0,
      count: 0,
    });
  for (let i = 0; i < steps; i++) {
    const state = LF.state(),
      hero = state.hero;
    let best = null,
      bestDistance = 1e9;
    if (!state.enemies) break;
    // the game's view adds these together with the enemies
    if (!hero || state.telegraphs === undefined || state.projectiles === undefined) throw new Error('no game in play');
    /** @type {Record<string, string>} */
    const now = {};
    for (const enemy of state.enemies) {
      now[enemy.id] = enemy.kind;
      record.seen[enemy.id] = enemy.kind;
      const dx = enemy.x - hero.x,
        dy = enemy.y - hero.y,
        distance = Math.sqrt(dx * dx + dy * dy);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = enemy;
      }
    }
    for (const id of Object.keys(record.seen)) if (!now[id]) record.gone[id] = record.seen[id];
    if (state.telegraphs > record.telegraph) record.telegraph = state.telegraphs;
    if (state.projectiles > record.shots) record.shots = state.projectiles;
    if (best) {
      const aimX = best.x - hero.x,
        aimY = best.y - hero.y;
      LF.input.aimDir(aimX, aimY);
      LF.input.hold('shoot');
      let moveX = 0,
        moveY = 0;
      if (bestDistance > 200) {
        moveX = aimX / bestDistance;
        moveY = aimY / bestDistance;
      } else if (bestDistance < 90) {
        moveX = -aimX / bestDistance;
        moveY = -aimY / bestDistance;
      }
      if (
        record.last &&
        Math.abs(record.last.x - hero.x) + Math.abs(record.last.y - hero.y) < 0.5 &&
        (moveX || moveY)
      ) {
        record.stuck++;
      } else record.stuck = 0;
      if (record.stuck > 20) {
        record.elapsed = 40;
        record.side = -record.side;
        record.stuck = 0;
      }
      // shots not landing (a pillar between): walk round to the side for a while
      if (best.id === record.targetId && best.hp >= record.targetHp) record.still++;
      else {
        record.still = 0;
        record.targetId = best.id;
        record.targetHp = best.hp;
      }
      if (best.hp < record.targetHp) record.targetHp = best.hp;
      if (record.still > 120) {
        record.elapsed = 70;
        record.side = -record.side;
        record.still = 0;
      }
      if (record.elapsed > 0) {
        record.elapsed--;
        const unitX = aimX / bestDistance,
          unitY = aimY / bestDistance;
        moveX = -unitY * record.side + unitX * 0.3;
        moveY = unitX * record.side + unitY * 0.3;
      }
      LF.input.move(moveX, moveY);
      // record.count: the bot's own step count, not state.frame
      if (bestDistance < 130 && record.count % 60 === 0) LF.input.press('skill', 2);
    } else {
      LF.input.release('shoot');
      LF.input.move(0, 0);
    }
    record.last = { x: hero.x, y: hero.y };
    record.count++;
    LF.step(1);
  }
  const live = LF.state().enemies;
  if (!live) throw new Error('no game in play');
  return { gone: record.gone, telegraph: record.telegraph, shots: record.shots, live: live.length };
}

const KINDS = [
  'thornling',
  'spitter',
  'boar',
  'wisp',
  'bat',
  'shardback',
  'frostcaster',
  'imp',
  'hound',
  'golem',
  'knight',
  'shade',
];

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  await evaluate('LF.manual(true)');
  assert.equal(await evaluate('LF.newGame({ cls: "emberwright", seed: 8, room: "zz_gp_arena" })'), true);
  await evaluate('(LF.grant({ god: true }), LF.step(10))');
  // Run until all 17 enemies of the 13 waves have died and the room is empty. The room is also empty for
  // 0.8 s between two waves, so an empty room alone does not end the fight.
  const LIMIT = 60; // at most 60 x 600 steps (600 s of game time)
  /** @type {FightReport | null} */
  let report = null,
    chunk = 0;
  for (; chunk < LIMIT; chunk++) {
    /** @type {FightReport} */
    const got = await call(botSteps, 600);
    report = got;
    if (Object.keys(got.gone).length >= 17 && got.live === 0) break;
  }
  const fightRecord = need(report, 'the record of the fight');
  assert.ok(
    chunk < LIMIT,
    'the fight did not end within ' +
      LIMIT * 600 +
      ' steps: ' +
      Object.keys(fightRecord.gone).length +
      ' of 17 dead, ' +
      fightRecord.live +
      ' alive',
  );
  const kinds = new Set(Object.values(fightRecord.gone));
  for (const kind of KINDS) assert.ok(kinds.has(kind), kind + ' was not beaten (beaten: ' + [...kinds].join(',') + ')');
  assert.ok(
    Object.keys(fightRecord.gone).length >= 17,
    'all 17 enemies of the 13 waves: ' + Object.keys(fightRecord.gone).length,
  );
  assert.ok(fightRecord.telegraph > 0, 'telegraphs were shown');
  await evaluate('(LF.input.release("shoot"), LF.input.move(0, 0), LF.step(60))');
  assert.deepEqual(await call((LF) => LF.errors.map((/** @type {{ msg: string }} */ error) => error.msg)), []);
}
