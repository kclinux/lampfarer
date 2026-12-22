// World objects that are not puzzle-core, in the test room zz_wo_yard (debug builds): pots break to a shot and to a
// dash, an ore node takes three, chests open (the key chest stays shut without a key), a sign reads, the Waystone rests
// and sets the respawn, an npc talks, a trigger fires its toast once, spikes warn at least 0.5 s before they hurt; and
// tw_03's lantern-moth is caught by touch.
// A build without zz_wo_yard reports a skip; one without dialogue or without tw_03 reports those parts as not run.
import assert from 'node:assert/strict';
import { notRun, pageCaller, gameCaller, groupCaller, ran, loggedErrors, need, read } from './lib/scenario.mjs';

/** @typedef {import('./lib/scenario.mjs').PageObject} PageObject */
/**
 * The spikes watch the scenario keeps in the page: the frames of the first warning and of the hurt (-1 before), the
 * hero's health when it began, and where the hero stood when hurt.
 * @typedef {{ telegraph: number, hit: number, hp: number, at?: number[] }} SpikeWatch
 */
/** @typedef {typeof window & { __wo: SpikeWatch }} WatchedWindow the page's window with the spikes watch on it */

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @returns {Promise<import('./lib/scenario.mjs').ScenarioOutcome | undefined>} the parts that did not run, when some did not
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  const play = gameCaller(evaluate);
  const worldObjects = groupCaller(evaluate, 'wo');
  /** @type {Set<string>} */
  const rooms = new Set(await read(evaluate, 'LF.registry().room || []'));
  if (!rooms.has('zz_wo_yard') || !(await evaluate('!!(LF.extensions && LF.extensions.wo)'))) {
    return notRun('objects.yard: zz_wo_yard or the world-object debug helpers are not in this build');
  }
  /** @type {string[]} */
  const skippedParts = [];
  /**
   * The room's object of a type on a tile, as the world-object helper shows it.
   * @param {string} type the object type
   * @param {number} x the tile column
   * @param {number} y the tile row
   * @returns {Promise<PageObject>} the object (a failed test when there is none)
   */
  const objectAt = async (type, x, y) =>
    need(
      await worldObjects(
        (LF, typeName, tileX, tileY) =>
          LF.extensions.wo
            .objects(typeName)
            .find((/** @type {PageObject} */ object) => object.tileX === tileX && object.tileY === tileY) || null,
        type,
        x,
        y,
      ),
      'the ' + type + ' at ' + x + ',' + y,
    );
  /**
   * Walks the hero to a tile with the bot, and fails the test when it does not get there.
   * @param {number} x the tile column
   * @param {number} y the tile row
   * @returns {Promise<void>} when the hero is there
   */
  const walk = async (x, y) =>
    assert.ok(await play((LF, tileX, tileY) => LF.bot.walkTo(tileX, tileY), x, y), 'walk to ' + x + ',' + y);
  const use = () => evaluate('(LF.input.press("interact", 2), LF.step(6))');
  /**
   * Shoots once in a direction and lets 30 steps play.
   * @param {string} dir the direction: n, s, e or w
   * @returns {Promise<unknown>} when the steps have played
   */
  const shoot = (dir) =>
    play((LF, shotDir) => {
      LF.bot.act({ type: 'shoot', dir: shotDir });
      return LF.step(30);
    }, dir);

  await evaluate('(LF.manual(true), LF.newGame({ seed: 7, room: "zz_wo_yard" }), LF.step(4))');

  // Trigger: walking east from the spawn crosses its zone; it fires once.
  await walk(5, 6);
  assert.equal((await objectAt('trigger', 4, 5)).state, 'done', 'the trigger fired');

  // Sign: E reads it.
  await walk(5, 4);
  /** @type {PageObject | null} */
  const sign = await read(evaluate, 'LF.extensions.wo.focus()');
  assert.equal(need(sign, 'the focus').type, 'sign', 'the sign is the focus');
  await use();

  // Pot: one shot breaks it, and it stops blocking.
  await walk(5, 9);
  await shoot('s');
  const pot = await objectAt('pot', 5, 11);
  assert.equal(pot.state, 'broken', 'the pot breaks to a shot');
  assert.equal(pot.solid, false, 'a broken pot does not block');
  // The second pot: a dash into it breaks it.
  await walk(7, 10);
  await evaluate('(LF.input.move(0, 1), LF.input.press("dash", 2), LF.step(20), LF.input.move(0, 0), LF.step(4))');
  assert.equal((await objectAt('pot', 7, 11)).state, 'broken', 'the pot breaks to a dash');

  // Ore node: three shots.
  await walk(15, 9);
  await shoot('s');
  let node = await objectAt('node', 15, 11);
  assert.equal(node.state, '', 'one hit does not break a node');
  assert.equal(node.hits, 1, 'the node counts the hit');
  await shoot('s');
  await shoot('s');
  node = await objectAt('node', 15, 11);
  assert.equal(node.state, 'broken', 'three hits break it');

  // Chests: the plain one opens; the key chest stays shut without a key.
  await walk(11, 10);
  await use();
  assert.equal((await objectAt('chest', 11, 11)).state, 'open', 'the chest opens');
  await walk(3, 10);
  await use();
  assert.equal((await objectAt('chest', 3, 9)).state, '', 'the key chest stays shut without a key');

  // Waystone: rest, respawn here.
  await walk(11, 3);
  await use();
  await evaluate('LF.step(20)');
  /** @type {{ waystones: string[], moths: string[], respawn: string }} */
  const progress = await read(evaluate, 'LF.extensions.wo.progress()');
  assert.ok(progress.waystones.includes('zz_wo_yard'), 'the Waystone is woken');
  assert.equal(progress.respawn, 'zz_wo_yard', 'the respawn point is the Waystone room');
  await evaluate('(LF.input.press("cancel", 2), LF.input.press("back", 2), LF.step(10))');

  // Npc: E talks (with the story set); the talk ends with confirm.
  await walk(18, 9);
  /** @type {string[]} */
  const talks = await read(evaluate, 'LF.registry().talk || []');
  if ((await evaluate('LF.extensions.wo.focus()')) && talks.length) {
    await use();
    await call((LF) =>
      LF.stepUntil((/** @type {import('./lib/scenario.mjs').PageState} */ state) => {
        if (state.mode === 'playing') return true;
        LF.input.press('confirm', 2);
        return false;
      }, 1200),
    );
  } else {
    skippedParts.push('objects.yard: the npc talk (this build has no dialogue)');
  }
  assert.equal(await evaluate('LF.state().mode'), 'playing', 'back to play');

  // Spikes at 6,8: never a hurt without a warning at least 0.5 s (30 steps) earlier.
  await evaluate('LF.grant({ heal: true, god: false })');
  await walk(6, 7);
  await play((LF) => {
    LF.grant({ heal: true });
    LF.step(2);
    const hero = LF.state().hero;
    if (!hero) throw new Error('no game in play');
    /** @type {WatchedWindow} */ (window).__wo = { telegraph: -1, hit: -1, hp: hero.hp };
  });
  // Spikes already up hurt at once (the warning came before they rose): wait until they are down, then
  // step onto the plate inside the observed loop, so no warning or hurt happens unseen.
  assert.ok(
    /** @type {number} */ (
      await worldObjects((LF) =>
        LF.stepUntil(() => {
          const spikes = LF.extensions.wo
            .objects('hazard')
            .find((/** @type {PageObject} */ object) => object.tileX === 6 && object.tileY === 8);
          if (!spikes) throw new Error('no spikes at 6,8');
          return spikes.phase === 'off';
        }, 300),
      )
    ) >= 0,
    'the spikes go down',
  );
  /** @type {number} */
  const steps = await call((LF) =>
    LF.stepUntil((/** @type {import('./lib/scenario.mjs').PageState} */ state) => {
      const seen = /** @type {WatchedWindow} */ (window).__wo;
      const hero = state.hero;
      if (!hero || state.telegraphs === undefined) throw new Error('no game in play');
      LF.input.move(0, hero.y < 8.5 * 40 ? 1 : 0);
      if (state.telegraphs > 0 && seen.telegraph < 0) seen.telegraph = state.frame;
      if (hero.hp < seen.hp) {
        seen.hit = state.frame;
        seen.at = [hero.x, hero.y, hero.hp, hero.maxHp];
        return true;
      }
      return false;
    }, 600),
  );
  await evaluate('LF.input.move(0, 0)');
  /** @type {SpikeWatch} */
  const watch = await read(evaluate, 'window.__wo');
  assert.ok(steps >= 0, 'the spikes hurt the hero standing on them');
  assert.ok(
    watch.telegraph >= 0 && watch.hit - watch.telegraph >= 29,
    'the warning came at least 0.5 s before the hurt: ' + JSON.stringify(watch),
  );

  // A lantern-moth: caught by touch, gone after.
  if (rooms.has('tw_03')) {
    // It sits in a nook behind a bramble: burn the bramble with Kindle first.
    await evaluate('(LF.warp("tw_03", "default"), LF.grant({ relics: ["kindle"], god: true }), LF.step(4))');
    await walk(6, 4);
    await shoot('w');
    await evaluate('LF.step(60)');
    await walk(1, 3);
    await evaluate('LF.step(30)');
    /** @type {{ moths: string[] }} */
    const caught = await read(evaluate, 'LF.extensions.wo.progress()');
    assert.ok(caught.moths.includes('moth_tw_1'), 'the moth is caught');
    /** @type {PageObject[]} */
    const mothObjects = await read(evaluate, 'LF.extensions.wo.objects("moth")');
    assert.equal(mothObjects[0].hidden, true, 'and is gone');
  } else {
    skippedParts.push('objects.yard: the lantern-moth (this build has no tw_03)');
  }

  const errors = await loggedErrors(evaluate);
  assert.deepEqual(errors, [], 'errors');
  /** @type {string[]} */
  const fellBack = await read(evaluate, 'LF.missing.slice()');
  const missing = fellBack.filter((key) => /^object:/.test(key));
  assert.deepEqual(missing, [], 'no object fell back to the plain view');
  console.log(
    'e2e: objects.yard: pot, node, chests, sign, Waystone, npc, trigger, spikes' +
      (rooms.has('tw_03') ? ', moth' : '') +
      ' ok',
  );
  return ran(skippedParts);
}
