// The Ember Ring in a real browser (ARCHITECTURE 3.14, "Rewards"): a strong hero wins tiers 1 and 3 twice each.
// Every win pays the Glim and the materials; a Warden Core is paid on the first win of its tier only, so the
// same check is made on tier 3, which pays one. The Ring needs its room (hg_ring, the levels set) and its
// enemies (the gameplay set): a build without them checks only the debug hook and reports the tiers as not run.
import assert from 'node:assert/strict';
import { gameCaller, playReader, ran, loggedErrors, read } from './lib/scenario.mjs';

/**
 * In the page: starts a tier of the Ring.
 * @param {import('./lib/scenario.mjs').GameApi} LF the debug API, with the game's commands
 * @param {number} tier the tier
 * @returns {boolean} true when it started
 */
const startTier = (LF, tier) => LF.ring.start(tier);

/**
 * In the page: whether a tier of the Ring is open to the hero.
 * @param {import('./lib/scenario.mjs').GameApi} LF the debug API, with the game's commands
 * @param {number} tier the tier
 * @returns {boolean} true when it is
 */
const tierUnlocked = (LF, tier) => LF.ring.unlocked(tier);

/**
 * In the page: what the Ring has paid so far, as the state in play shows it.
 * @param {import('./lib/scenario.mjs').PlayState} state the state, with a game in play
 * @param {number} tier the tier the hero fought
 * @returns {(number | boolean)[]} the wins, the best tier, whether the tier's flag is set, and the Warden Cores held
 */
const ringRecord = (state, tier) => [
  state.ring.wins,
  state.ring.best,
  state.flags.includes('ring.tier' + tier),
  state.res.core,
];

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @returns {Promise<import('./lib/scenario.mjs').ScenarioOutcome | undefined>} the parts that did not run, when some did not
 */
export async function run(page, evaluate) {
  const call = gameCaller(evaluate);
  await evaluate('LF.manual(true)');
  /** @type {import('./lib/scenario.mjs').Registry} */
  const registry = await read(evaluate, 'LF.registry()');
  /** @type {{ requires: string[], reward: Record<string, number>, kinds: string[] }[]} */
  const tiers = await read(evaluate, 'LF.ring.tiers()');
  assert.ok(Array.isArray(tiers) && tiers.length === 3, 'three tiers');
  const kinds = [...new Set(tiers.flatMap((spec) => spec.kinds))];
  const lacking = [
    registry.room.includes('hg_ring') ? null : 'room hg_ring',
    ...kinds.map((kind) => (registry.enemy && registry.enemy.includes(kind) ? null : 'enemy ' + kind)),
  ].filter(Boolean);
  if (lacking.length) {
    assert.equal(await evaluate('LF.newGame({ seed: 11 })'), true);
    assert.deepEqual(await evaluate('LF.state().ring'), { active: null, wins: 0, best: 0 });
    assert.equal(await evaluate('LF.ring.start(1)'), false, 'a locked tier does not start');
    return ran([
      'kernel.ring: tiers 1 and 3 (this build lacks ' +
        lacking.slice(0, 4).join(', ') +
        (lacking.length > 4 ? ' and ' + (lacking.length - 4) + ' more' : '') +
        ')',
    ]);
  }
  /**
   * Wins a tier of the Ring with a hero who cannot be hurt.
   * @param {number} tier the tier
   * @returns {Promise<{ before: import('./lib/scenario.mjs').GameState['res'], paid: unknown }>} the purse before,
   *   and what the Ring paid
   */
  const win = async (tier) => {
    /** @type {import('./lib/scenario.mjs').GameState['res']} */
    const before = await read(evaluate, 'LF.state().res');
    assert.equal(await call(startTier, tier), true, 'tier ' + tier + ' starts');
    assert.deepEqual(await evaluate('[LF.state().ring.active.tier, LF.state().room.sealed]'), [tier, true]);
    assert.equal(await call(startTier, tier), false, 'not twice at once');
    // The fight: the debug API's bot is not needed; the hero cannot be hurt and every enemy is struck down as it
    // stands up.
    let waves = 0;
    for (let i = 0; i < 400 && (await evaluate('!!LF.state().ring.active')); i++) {
      await evaluate('LF.step(30)');
      waves = Math.max(waves, await read(evaluate, 'LF.state().ring.active ? LF.state().ring.active.wave : 0'));
      await evaluate('LF.killAll()');
    }
    await evaluate('LF.step(90)'); // the last drops are pulled in or lie there; the purse is read below without them
    assert.equal(await evaluate('LF.state().ring.active'), null, 'tier ' + tier + ' ends');
    assert.equal(await evaluate('LF.state().room.sealed'), false);
    assert.ok(waves >= 2, 'the waves were counted: ' + waves);
    return { before, paid: await evaluate('LF.ring.paid()') };
  };
  for (const tier of [1, 3]) {
    const spec = tiers[tier - 1];
    assert.equal(await evaluate('LF.newGame({ seed: 11, room: "hg_ring" })'), true);
    await evaluate('LF.grant({ level: 15, relics: "all", god: true, heal: true })');
    await evaluate('LF.step(30)');
    // With the UI screens in the build, the HUD offers the talent pick to a hero who has one waiting as soon as
    // the room is calm (a level 15 hero with no talent has). That pauses play, and a Ring started under it would never
    // send a wave. Put it off as a player would, with its "Later" button, and be sure play runs before the Ring starts.
    if (/** @type {string[]} */ (await read(evaluate, 'LF.state().ui.open')).includes('talent')) {
      assert.equal(await evaluate('LF.ui.activate("later")'), true, 'the talent pick can be put off');
      await evaluate('LF.step(3)');
    }
    assert.equal(await evaluate('LF.state().mode'), 'playing', 'play runs before the Ring starts');
    assert.equal(await call(tierUnlocked, tier), false, 'tier ' + tier + ' is locked at first');
    assert.equal(await call(startTier, tier), false);
    await call((LF, flags) => LF.grant({ flags }), spec.requires);
    assert.equal(await call(tierUnlocked, tier), true);
    await evaluate('LF.ring.paid(true)');
    const first = await win(tier),
      second = await win(tier);
    const again = Object.assign({}, spec.reward);
    delete again.core;
    assert.deepEqual(
      second.paid,
      [spec.reward, again],
      'tier ' + tier + ': the whole reward on the first win, the same without the core on the second',
    );
    assert.deepEqual(await playReader(evaluate)(ringRecord, tier), [2, tier, true, spec.reward.core || 0]);
    assert.ok(
      first.before.glim === 0 &&
        /** @type {number} */ (await read(evaluate, 'LF.state().res.glim')) >= 2 * spec.reward.glim,
      'the purse holds both payments (and what the enemies dropped)',
    );
  }
  const errors = await loggedErrors(evaluate);
  assert.deepEqual(errors, []);
  console.log('e2e: kernel.ring: tiers 1 and 3 won twice each; the core was paid once');
  return ran([]);
}
