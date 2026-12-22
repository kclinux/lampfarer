// A scripted win per boss on the debug API (ARCHITECTURE 3.23), then the hand-over to the story.
// Each fight is played in its real arena when the build has the levels set (tw_08, gd_08, cf_08, ho_03), else in its
// copy (zz_bo_*), with the region's relics, at a fixed level per boss (3, 6, 9, 12), by the in-page bot of
// src/game/bosses/bosses.debug.js (it aims, dodges what is warned, and uses the fight's mechanic). Its health is topped
// up below 60%; the fairness of every hit is checked here and, standing still, in bosses.fair.mjs.
// After the win: the defeat cutscene plays by id when the build has it (ARCHITECTURE 3.21; else the kernel notes it
// missing), the flags boss.<kind>.dead and cs.<id> are set, and after a save and reload the room is as ARCHITECTURE 5.3
// says: no boss, unsealed. Then the Colossus arena is rebuilt clean after a fall.
// LF_BO_ONLY=<kind> runs one boss; each boss and part it leaves out is reported as skipped. Parts that need the start
// room (hg_01) report a skip in a build without it.
import assert from 'node:assert/strict';
import { pageCaller, gameCaller, groupCaller, ran, loggedErrors, read } from './lib/scenario.mjs';

/** @typedef {import('./lib/scenario.mjs').PageState} PageState */
/**
 * A part of a boss (`LF.extensions.bo.info`).
 * @typedef {NonNullable<ReturnType<import('./lib/scenario.mjs').DebugGroups['bo']['info']>>['parts'][number]} BossPart
 */
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['bosses'];

/**
 * Each boss: its kind, its arena and the arena's copy, the level and relics it is fought with, its defeat scene, and
 * the codex entry the game holds once it is beaten (the Colossus's comes when it is first seen).
 * @type {{ kind: string, room: string, copy: string, level: number, relics: string[] | 'all', defeat: string,
 *   codex: string }[]}
 */
const FIGHTS = [
  {
    kind: 'briarmother',
    room: 'tw_08',
    copy: 'zz_bo_tw',
    level: 3,
    relics: ['kindle'],
    defeat: 'cs_briarmother_defeat',
    codex: 'cx_orla',
  },
  {
    kind: 'glasswarden',
    room: 'gd_08',
    copy: 'zz_bo_gd',
    level: 6,
    relics: ['kindle', 'windstep'],
    defeat: 'cs_glasswarden_defeat',
    codex: 'cx_neve',
  },
  {
    kind: 'bellowsking',
    room: 'cf_08',
    copy: 'zz_bo_cf',
    level: 9,
    relics: 'all',
    defeat: 'cs_bellowsking_defeat',
    codex: 'cx_ewart',
  },
  {
    kind: 'colossus',
    room: 'ho_03',
    copy: 'zz_bo_ho',
    level: 12,
    relics: 'all',
    defeat: 'cs_ending',
    codex: 'cx_colossus',
  },
];

/**
 * The boss's codex entry is unlocked before the autosave its defeat writes (src/game/boss.js), so the slot holds it as
 * soon as the dead flag is set, before any later save. Read from the debug build's slot 0, where LF.newGame put the
 * game. Nothing to check in a build without that entry.
 * @param {ReturnType<typeof pageCaller>} call runs a function in the page
 * @param {(type: string, id: string) => boolean} has whether the build has an id of a kind
 * @param {(typeof FIGHTS)[number]} fight the fight just won
 */
async function assertCodexSaved(call, has, fight) {
  if (!has('codex', fight.codex)) return;
  const held = await call((LF, id) => {
    const text = localStorage.getItem('lf1d.slot0');
    return typeof text === 'string' && text.includes(JSON.stringify(id));
  }, fight.codex);
  assert.ok(held, fight.kind + ': the autosave written at the defeat holds the codex entry ' + fight.codex);
}

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @returns {Promise<import('./lib/scenario.mjs').ScenarioOutcome | undefined>} the parts that did not run, when some did not
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  const game = gameCaller(evaluate);
  const only = process.env.LF_BO_ONLY || '';
  /** @type {import('./lib/scenario.mjs').Registry} */
  const registry = await read(evaluate, 'LF.registry()');
  /**
   * Whether the build has an id of a kind.
   * @param {string} type the kind
   * @param {string} id the id
   * @returns {boolean} true when it is registered
   */
  const has = (type, id) => !!registry[type] && registry[type].includes(id);
  /** @type {string[]} */
  const skippedParts = [];
  /**
   * Steps until the game is in play.
   * @param {number} limit the most steps to take
   * @returns {Promise<number>} the step count, or -1
   */
  const untilPlaying = (limit) =>
    call(
      (LF, stepLimit) => LF.stepUntil((/** @type {PageState} */ state) => state.mode === 'playing', stepLimit),
      limit,
    );
  /**
   * Steps until a boss fight is on.
   * @param {number} limit the most steps to take
   * @returns {Promise<number>} the step count, or -1
   */
  const untilBoss = (limit) =>
    call(
      (LF, stepLimit) =>
        LF.stepUntil((/** @type {PageState} */ state) => state.mode === 'playing' && !!state.boss, stepLimit),
      limit,
    );
  for (const fight of FIGHTS) {
    if (only && only !== fight.kind) {
      skippedParts.push('bosses.fights: ' + fight.kind + ' (LF_BO_ONLY=' + only + ' runs one boss)');
      continue;
    }
    const room = has('room', fight.room) ? fight.room : fight.copy;
    assert.equal(
      await game((LF, id) => {
        LF.manual(true);
        return LF.newGame({ seed: 7, room: id });
      }, room),
      true,
    );
    await game((LF, relics, level) => LF.grant({ relics, level, heal: true }), fight.relics, fight.level);
    await evaluate('LF.extensions.bo.watch()');
    await evaluate('(LF.ui && LF.ui.close("talent"), true)'); // the levels granted open the talent choice when the ui set is in
    const started = await untilBoss(1800);
    assert.ok(
      started >= 0,
      fight.kind +
        ': the fight starts ' +
        JSON.stringify(
          await call((LF) => {
            const state = LF.state();
            return {
              mode: state.mode,
              scene: state.scene,
              room: state.room && state.room.id,
              boss: state.boss,
              cutscene: state.cutscene,
              ui: state.ui,
              dialogue: state.dialogue && state.dialogue.active,
            };
          }),
        ),
    );
    assert.equal(await evaluate('LF.state().boss.kind'), fight.kind);
    /** @type {import('./lib/scenario.mjs').BossFight} */
    const result = await read(evaluate, 'LF.extensions.bo.fight(60 * 60 * 8, { heal: true })');
    /** @type {import('./lib/scenario.mjs').BossReport} */
    const report = await read(evaluate, 'LF.extensions.bo.report()');
    console.log(
      '  ' +
        fight.kind +
        ' in ' +
        room +
        ': ' +
        JSON.stringify(result) +
        ' hurts by attack ' +
        JSON.stringify(report.kinds),
    );
    assert.ok(result.won, fight.kind + ': the bot wins ' + JSON.stringify(result));
    assert.ok(
      report.unfair.length === 0 && report.short === 0,
      fight.kind + ': every hurt was warned ' + JSON.stringify(report.unfair),
    );
    if (report.minSpawnIn !== null) {
      assert.ok(report.minSpawnIn >= 0.5, fight.kind + ': an add spawned with ' + report.minSpawnIn + ' s of spawn-in');
    }
    // the defeat scene (and for the Colossus the credits after it), then play again
    assert.ok(
      /** @type {number} */ (
        await call(
          (LF, flag) =>
            LF.stepUntil(
              (/** @type {PageState} */ state) => {
                if (!state.flags) throw new Error('no game in play');
                return state.mode === 'playing' && state.flags.includes(flag);
              },
              60 * 60 * 6,
            ),
          'boss.' + fight.kind + '.dead',
        )
      ) >= 0,
      fight.kind + ': dead flag after the defeat',
    );
    await assertCodexSaved(call, has, fight);
    /** @type {string[]} */
    const flags = await read(evaluate, 'LF.state().flags');
    if (has('cutscene', fight.defeat)) {
      assert.ok(
        flags.includes('cs.' + fight.defeat),
        fight.kind + ': the defeat scene ' + fight.defeat + ' played (flag cs.' + fight.defeat + ')',
      );
    } else {
      /** @type {string[]} */
      const missingNow = await read(evaluate, 'LF.missing.slice()');
      assert.ok(missingNow.includes('cutscene:' + fight.defeat), fight.kind + ': the missing scene is noted');
    }
    assert.deepEqual(await evaluate('[LF.state().room.sealed, LF.state().room.cleared, LF.state().boss]'), [
      false,
      true,
      null,
    ]);
    // Save, reload, come back: the boss stays defeated, the room stays open. A load starts at the save's respawn
    // point (the start room, hg_01); a build without the levels set has none, so this part cannot run there.
    if (has('room', 'hg_01')) {
      assert.ok(await evaluate('LF.save.write("manual")'), fight.kind + ': saved');
      /** @type {ReturnType<typeof import('../../src/game/save.js').Save.load> | null} */
      const loaded = await read(evaluate, 'LF.save.load(0)');
      assert.ok(loaded && loaded.ok, fight.kind + ': loaded ' + JSON.stringify(loaded));
      await untilPlaying(600);
      // a load puts the hero where the save says (a Waystone or the start room); walk back into the arena
      if ((await evaluate('LF.state().room.id')) !== room) {
        await game((LF, id) => LF.warp(id), room);
        await untilPlaying(600);
        await evaluate('LF.step(30)');
      }
      const afterReload = await call(
        (LF, flag) => {
          const state = LF.state();
          if (!state.room || !state.flags) throw new Error('no game in play');
          return [state.room.id, state.room.sealed, state.boss, state.flags.includes(flag)];
        },
        'boss.' + fight.kind + '.dead',
      );
      assert.deepEqual(afterReload, [room, false, null, true], fight.kind + ': after reload');
    } else {
      skippedParts.push('bosses.fights: ' + fight.kind + ' save and reload (this build has no start room hg_01)');
    }
    const errors = await loggedErrors(evaluate);
    assert.deepEqual(errors, [], fight.kind + ' errors');
    /** @type {string[]} */
    const missing = await read(evaluate, 'LF.missing.slice()');
    // No id of the bosses' own content may be missing; with the audio set in the build, no sound a boss plays either.
    const audio = has('sfx', 'bm_whip');
    for (const key of missing) {
      assert.ok(
        !/^(fx|sprite|projectile|str|boss|room):(bm_|gw_|bk_|co_|bo:|boss\.|zz_bo)/.test(key),
        fight.kind + ': an id of the bosses is missing: ' + key,
      );
      // With the enemies in the build, every add a boss calls for is a registered kind.
      if (has('enemy', 'thornling')) {
        assert.ok(!/^enemy:/.test(key), fight.kind + ': an add kind is not registered: ' + key);
      }
      if (audio) {
        assert.ok(
          !/^sfx:(bm_|gw_|bk_|co_|boss_|reflect$|lava_hiss$|bramble_burn$)/.test(key),
          fight.kind + ': a boss sound is missing in a build with audio: ' + key,
        );
      }
    }
  }
  // Fall in the Colossus arena at bar 3, come back in, reach bar 3 again: the arena is rebuilt clean (one heart part,
  // the phases counted once per try). A fall sends the hero to the start room, so this needs hg_01.
  if (only && only !== 'colossus') {
    skippedParts.push('bosses.fights: the Colossus fall and return (LF_BO_ONLY=' + only + ' runs one boss)');
    return ran(skippedParts);
  }
  const colossus = FIGHTS[3],
    colossusRoom = has('room', colossus.room) ? colossus.room : colossus.copy;
  if (!has('boss', 'colossus') || !has('room', 'hg_01')) {
    skippedParts.push(
      'bosses.fights: the Colossus fall and return (this build has no Colossus or no start room hg_01)',
    );
    return ran(skippedParts);
  }
  /**
   * Counts the heart parts of the Colossus now.
   * @returns {Promise<number>} the heart parts, or -1 with no boss info
   */
  const hearts = () =>
    groupCaller(
      evaluate,
      'bo',
    )((LF) => {
      const info = LF.extensions.bo.info();
      return info ? info.parts.filter((part) => part.role === 'heart').length : -1;
    });
  /** @returns {Promise<void>} when bar 3 is reached and 30 steps have played */
  const toBar3 = async () => {
    await evaluate('LF.extensions.bo.toPhase(3)');
    assert.ok(
      /** @type {number} */ (
        await call((LF) =>
          LF.stepUntil(
            (/** @type {PageState} */ state) => state.mode === 'playing' && state.boss && state.boss.phase === 3,
            3600,
          ),
        )
      ) >= 0,
      'colossus: bar 3 reached',
    );
    await evaluate('LF.step(30)');
  };
  assert.equal(
    await game((LF, id) => {
      LF.manual(true);
      return LF.newGame({ seed: 7, cls: 'stonewarden', room: id });
    }, colossusRoom),
    true,
  );
  await evaluate(
    '(LF.grant({ relics: "all", level: 1, heal: true }), LF.extensions.bo.watch(), ' +
      'LF.ui && LF.ui.close("talent"), true)',
  );
  assert.ok((await untilBoss(3000)) >= 0, 'colossus: the first try starts');
  await toBar3();
  assert.equal(await hearts(), 1, 'colossus: one heart on the first try');
  /** @type {import('./lib/scenario.mjs').BossReport} */
  const report0 = await read(evaluate, 'LF.extensions.bo.report()');
  const phasesBefore = report0.events['boss:phase'];
  await evaluate('LF.input.clear()');
  assert.ok(
    /** @type {number} */ (
      await call((LF) =>
        LF.stepUntil(
          (/** @type {PageState} */ state) => !state.hero || state.hero.dead || state.mode !== 'playing',
          60 * 300,
        ),
      )
    ) >= 0,
    'colossus: a hero who stands still falls',
  );
  await untilPlaying(1800);
  assert.notEqual(
    await evaluate('LF.state().room.id'),
    colossusRoom,
    'colossus: the fall sent the hero out of the arena',
  );
  await game((LF, id) => {
    LF.grant({ level: 14, heal: true });
    if (LF.ui) LF.ui.close('talent');
    return LF.warp(id);
  }, colossusRoom);
  assert.ok((await untilBoss(3000)) >= 0, 'colossus: the second try starts');
  assert.deepEqual(
    [
      .../** @type {[number, boolean]} */ (
        await read(evaluate, '[LF.state().boss.bar, LF.state().boss.hp === LF.state().boss.maxHp]')
      ),
      await hearts(),
    ],
    [0, true, 0],
    'colossus: the second try starts from bar 1, full, no heart yet',
  );
  await toBar3();
  /** @type {{ parts: BossPart[] }} */
  const info = await read(evaluate, 'LF.extensions.bo.info()');
  assert.equal(
    info.parts.filter((part) => part.role === 'heart').length,
    1,
    'colossus: one heart after a fall and the walk back in ' + JSON.stringify(info.parts),
  );
  /** @type {import('./lib/scenario.mjs').BossReport} */
  const report1 = await read(evaluate, 'LF.extensions.bo.report()');
  const events = report1.events;
  assert.equal(
    events['boss:phase'],
    phasesBefore * 2,
    'colossus: the second try changes phase as often as the first ' + JSON.stringify(events),
  );
  console.log('  colossus: fall at bar 3 and come back: one heart part, ' + info.parts.length + ' part(s)');
  return ran(skippedParts);
}
