// A knockback never carries the hero out of a room (ARCHITECTURE 3.12). The case that showed it: the south door of
// tw_03, where the hero arrives at tile 13,14 and the door is row 15. A wisp that starts two tiles off reaches a hero
// who stands still and bursts at about step 84, after the one-second entry grace; without the rule the push slid him
// through the door and back to tw_02 by step 110.
// Here he stands still for 200 steps, is hit, and is still in tw_03 and in play; then he walks out through the same
// door on his own feet, which must still work.
// It needs the real room and the real wisp (the levels and gameplay sets); a build without them reports a skip.
import assert from 'node:assert/strict';
import { notRun, gameCaller, playReader, ran, read } from './lib/scenario.mjs';

/** The door row of tw_03 starts at this y, in pixels (row 15 of 40-pixel tiles). */
const DOOR_ROW_Y = 15 * 40;

/**
 * Where the hero is and how he is: the room, the mode, his tile and y, his health, whether he fell, and the wisps in
 * the room.
 * @typedef {{ room: string, mode: string, tx: number, ty: number, y: number, hp: number, dead: boolean,
 *   wisps: number }} DoorHero
 */

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @returns {Promise<import('./lib/scenario.mjs').ScenarioOutcome | undefined>} the parts that did not run, when some did not
 */
export async function run(page, evaluate) {
  const game = gameCaller(evaluate);
  const play = playReader(evaluate);
  await evaluate('LF.manual(true)');
  /** @type {import('./lib/scenario.mjs').Registry} */
  const registry = await read(evaluate, 'LF.registry()');
  if (
    !registry.room.includes('tw_03') ||
    !registry.room.includes('tw_02') ||
    !(registry.enemy || []).includes('wisp')
  ) {
    return notRun('kernel.door: this build lacks tw_03, tw_02 or the wisp (it needs all content)');
  }
  for (let slot = 0; slot < 3; slot++) await game((LF, index) => LF.save.erase(index), slot);
  assert.equal(await evaluate('LF.newGame({ seed: 7, room: "tw_03", spawn: "s" })'), true);
  /**
   * Reads where the hero is and how he is.
   * @returns {Promise<DoorHero>} the hero now
   */
  const heroState = () =>
    play((state) => {
      return {
        room: state.room.id,
        mode: state.mode,
        tx: state.hero.tx,
        ty: state.hero.ty,
        y: state.hero.y,
        hp: state.hero.hp,
        dead: state.hero.dead,
        wisps: state.enemies.filter((enemy) => enemy.kind === 'wisp').length,
      };
    });
  const arrival = await heroState();
  assert.deepEqual([arrival.room, arrival.tx, arrival.ty], ['tw_03', 13, 14], 'the hero arrives at the south entry');
  assert.ok(arrival.wisps >= 1, 'the wisp is there');
  /** @type {number} */
  const hurt0 = await read(evaluate, 'LF.events.emitted("hero:hurt")');
  let hitAt = -1,
    lowest = arrival.y,
    hero = arrival;
  for (let step = 2; step <= 200; step += 2) {
    await evaluate('LF.step(2)');
    hero = await heroState();
    assert.equal(
      hero.room,
      'tw_03',
      'step ' + step + ': still in tw_03 (hero at ' + hero.tx + ',' + hero.ty + ', y ' + hero.y + ')',
    );
    assert.equal(hero.mode, 'playing', 'step ' + step + ': no room change began');
    assert.ok(hero.y < DOOR_ROW_Y, 'step ' + step + ': never in the door row: y ' + hero.y);
    if (hero.y > lowest) lowest = hero.y;
    if (hitAt < 0 && /** @type {number} */ (await read(evaluate, 'LF.events.emitted("hero:hurt")')) > hurt0) {
      hitAt = step;
    }
    if (hero.dead) break;
  }
  assert.ok(hitAt > 60, 'the hero was hit while he stood there, and after the entry grace: step ' + hitAt);
  assert.ok(hitAt <= 120, 'by the wisp that starts beside the door: step ' + hitAt);
  assert.ok(lowest > arrival.y, 'and the hit pushed him toward the door: from y ' + arrival.y + ' to ' + lowest);
  assert.equal(hero.dead, false, 'he lives');
  // On his own feet the door works as before.
  await evaluate('(LF.grant({ god: true, heal: true }), 0)');
  let out = null;
  for (let i = 0; i < 120 && !out; i++) {
    await evaluate('(LF.input.move(0, 1), LF.step(2))');
    const current = await heroState();
    if (current.room === 'tw_02') out = current;
  }
  await evaluate('(LF.input.move(0, 0), LF.step(30))');
  assert.ok(out, 'walking south leaves through the door to tw_02');
  assert.equal((await heroState()).room, 'tw_02');
  assert.deepEqual(await evaluate('LF.errors'), [], 'no errors');
  console.log(
    'e2e: kernel.door: hit at step ' +
      hitAt +
      ', pushed from y ' +
      arrival.y +
      ' to ' +
      lowest +
      ' (the door row starts at ' +
      DOOR_ROW_Y +
      '), still in tw_03 after 200 steps; then walked out to tw_02',
  );
  return ran([]);
}
