// The scripted scenarios of the golden trace (tools/trace.mjs, stage `golden`). Each one drives the debug build
// through the debug API only (ARCHITECTURE 3.23): no real key or click, so the sound never unlocks and no media
// event can land between two steps. Each starts on a fresh page whose clocks stand still, so every step is one a
// scenario asks for. A scenario checks that it got where it meant to go; a trace of the wrong screen proves nothing.
//
// A scenario is { name, about, run(tools) }. tools.call(fn, argument) runs fn(argument) in the page (fn must not use
// anything from this file: Playwright sends its source text), tools.mark(label) takes a checkpoint now, and
// tools.solution(roomId) reads the first stored proof for a room from tests/solutions that needs no saved latch.
import assert from 'node:assert/strict';

/** Steps between two checkpoints: one second of play. */
export const EVERY = 60;
/** The time the page's stopped clocks show (2026-01-01T00:00:00Z): it goes into saves as their date. */
export const CLOCK_AT = 1767225600000;

// ---- In-page helpers. Each is sent to the page on its own, so each one is complete, and checks the parts of the
// debug API it needs itself.

/**
 * The title screen's New Game, then character creation with the class at `classId`, then Begin.
 * @param {number} classId the class's index in the class row
 * @returns {(string | null)[]} what the screen stack showed at each point (its top; null for none), then the scene
 * @throws {Error} when the page lacks the debug interface or the game layer
 */
function newGameFromTitle(classId) {
  const api = window.__LF;
  if (!api) throw new Error('no debug interface on this page');
  if (!api.ui) throw new Error('the game commands are not in this build');
  const seen = [];
  const top = () => {
    const shown = api.state().ui;
    if (!shown) throw new Error('LF.state() has no ui (it comes with the game layer)');
    return shown.top;
  };
  api.step(2);
  seen.push(top());
  api.ui.activate('new');
  api.step(3);
  seen.push(top());
  api.ui.activate('class', classId);
  api.step(3);
  api.ui.activate('begin');
  api.step(10);
  seen.push(api.state().scene);
  return seen;
}

/**
 * Lets the scene play for `steps`, then skips every cutscene and closes every dialogue until play goes on.
 * @param {number} steps the steps to play first
 * @returns {string | null | undefined} the play mode at the end, as LF.state() shows it
 * @throws {Error} when the page lacks the debug interface or the game commands
 */
function playThenSkip(steps) {
  const api = window.__LF;
  if (!api) throw new Error('no debug interface on this page');
  if (!api.dialogue || !api.skipCutscene) throw new Error('the game commands are not in this build');
  api.step(steps);
  for (let i = 0; i < 12; i++) {
    const state = api.state();
    if (state.scene === 'play' && state.mode === 'playing' && !(state.dialogue && state.dialogue.active)) break;
    if (state.dialogue && state.dialogue.active) api.dialogue.advance();
    else api.skipCutscene();
    api.step(30);
  }
  return api.state().mode;
}

/**
 * A fixed walk: at the end of each leg the hero shoots along it and dashes back.
 * @param {number[][]} legs each leg as [dx, dy, steps]
 * @returns {string} the room the walk ends in
 * @throws {Error} when the page has no debug interface or no game in play
 */
function wander(legs) {
  const api = window.__LF;
  if (!api) throw new Error('no debug interface on this page');
  for (const [dx, dy, steps] of legs) {
    api.input.move(dx, dy);
    api.step(steps);
    api.input.move(0, 0);
    api.input.aimDir(dx || 1, dy);
    api.input.press('shoot', 2);
    api.step(12);
    api.input.move(-dx, -dy);
    api.input.press('dash', 2);
    api.step(20);
    api.input.move(0, 0);
    api.step(8);
  }
  api.input.clear();
  const room = api.state().room;
  if (!room) throw new Error('no game in play');
  return room.id;
}

/**
 * A new game in a room, with relics and a level, the talent choice put away, then `steps` of nothing.
 * @param {{ heroClass: string, seed: number, room: string, spawn?: string, relics: string[] | 'all', level: number,
 *   flags?: string[], steps: number }} options the class, seed, room and entry, the relics, the level, the flags and
 *   the steps
 * @returns {string | null} the room it started in, or null when the new game failed
 * @throws {Error} when the page lacks the debug interface or the game commands
 */
function startIn(options) {
  const api = window.__LF;
  if (!api) throw new Error('no debug interface on this page');
  if (!api.newGame || !api.grant) throw new Error('the game commands are not in this build');
  const ok = api.newGame({ cls: options.heroClass, seed: options.seed, room: options.room, spawn: options.spawn });
  api.grant({ relics: options.relics, level: options.level, flags: options.flags || [], heal: true });
  if (api.ui) api.ui.close('talent');
  api.step(options.steps);
  const room = ok && api.state().room;
  return room ? room.id : null;
}

const LEGS = [
  [1, 0, 70],
  [0, 1, 50],
  [-1, 0, 90],
  [0, -1, 60],
  [1, 1, 40],
];

// ---- Scenarios

/**
 * What a scenario's run(tools) is handed (tools/trace.mjs): call runs a function in the page with one argument, mark
 * takes a checkpoint, and solution reads a room's stored proof.
 * @typedef {{ call: <R, A>(fn: (argument: A) => R | Promise<R>, argument?: A) => Promise<R>,
 *   mark: (label: string) => Promise<unknown>,
 *   solution: (roomId: string) => { spawn: string, relics: string[],
 *     actions: { type: string, dir?: string, x?: number, y?: number }[] } }} GoldenTools
 */
/** @typedef {{ name: string, about: string, run: (tools: GoldenTools) => Promise<void> }} GoldenScenario */
/** @type {GoldenScenario[]} */
export const SCENARIOS = [];

for (const [i, classId] of ['emberwright', 'gladewatch', 'stonewarden'].entries()) {
  SCENARIOS.push({
    name: 'new-game-' + classId,
    about:
      'title, New Game, character creation with the ' +
      classId +
      ', the opening scenes skipped, a walk in the first room',
    async run(tools) {
      assert.deepEqual(await tools.call(newGameFromTitle, i), ['title', 'create', 'play'], 'title, creation, play');
      await tools.mark('begun');
      assert.equal(await tools.call(playThenSkip, 120), 'playing', 'play goes on after the opening scenes');
      await tools.mark('playing');
      assert.equal(await tools.call(wander, LEGS), 'hg_01', 'the walk stays in the first room');
    },
  });
}

SCENARIOS.push({
  name: 'regions',
  about: 'the first room of each of the five regions, with all relics, and a walk in each',
  async run(tools) {
    for (const room of ['hg_01', 'tw_01', 'gd_01', 'cf_01', 'ho_01']) {
      const startedIn = await tools.call(startIn, {
        heroClass: 'gladewatch',
        seed: 5,
        room,
        relics: 'all',
        level: 6,
        steps: 90,
      });
      assert.equal(startedIn, room, 'started in ' + room);
      await tools.mark(room);
      await tools.call(playThenSkip, 0);
      await tools.call(wander, LEGS);
      await tools.mark(room + ' walked');
    }
  },
});

SCENARIOS.push({
  name: 'boss-briarmother',
  about:
    'the Briarmother fight in its arena, won by the boss bot of the debug build (__LF.extensions.bo.fight), then its defeat scene',
  async run(tools) {
    assert.equal(
      await tools.call(startIn, {
        heroClass: 'emberwright',
        seed: 7,
        room: 'tw_08',
        relics: ['kindle'],
        level: 3,
        steps: 0,
      }),
      'tw_08',
    );
    const started = await tools.call(() => {
      const api = window.__LF;
      if (!api) throw new Error('no debug interface on this page');
      return api.stepUntil(
        (/** @type {import('../e2e/lib/scenario.mjs').PageState} */ state) => state.mode === 'playing' && !!state.boss,
        1800,
      );
    });
    assert.ok(started >= 0, 'the fight starts');
    await tools.mark('fight');
    const result = await tools.call(() => {
      const api = window.__LF;
      if (!api) throw new Error('no debug interface on this page');
      if (!api.extensions.bo) throw new Error('debug group bo is not in this build');
      return api.extensions.bo.fight(60 * 60 * 3, { heal: true });
    });
    assert.ok(result && result.won, 'the bot wins: ' + JSON.stringify(result));
    await tools.mark('won');
    const back = await tools.call(() => {
      const api = window.__LF;
      if (!api) throw new Error('no debug interface on this page');
      return api.stepUntil(
        (/** @type {import('../e2e/lib/scenario.mjs').PageState} */ state) => {
          if (!state.flags) throw new Error('no game in play');
          return state.mode === 'playing' && state.flags.includes('boss.briarmother.dead');
        },
        60 * 60 * 3,
      );
    });
    assert.ok(back >= 0, 'play goes on after the defeat scene');
  },
});

SCENARIOS.push({
  name: 'save-load',
  about: 'a game played, saved, played on, then loaded back from its slot',
  async run(tools) {
    assert.equal(
      await tools.call(startIn, { heroClass: 'stonewarden', seed: 9, room: 'hg_01', relics: [], level: 2, steps: 30 }),
      'hg_01',
    );
    await tools.call(playThenSkip, 0);
    await tools.call(wander, LEGS.slice(0, 2));
    assert.equal(
      await tools.call(() => {
        const api = window.__LF;
        if (!api) throw new Error('no debug interface on this page');
        if (!api.save) throw new Error('the game commands are not in this build');
        return api.save.write('manual');
      }),
      true,
      'saved',
    );
    await tools.mark('saved');
    await tools.call(wander, LEGS.slice(2));
    await tools.call(() => {
      const api = window.__LF;
      if (!api) throw new Error('no debug interface on this page');
      if (!api.grant) throw new Error('the game commands are not in this build');
      return api.grant({ res: { glim: 50 } });
    });
    await tools.mark('played on');
    const loaded = await tools.call(() => {
      const api = window.__LF;
      if (!api) throw new Error('no debug interface on this page');
      if (!api.save) throw new Error('the game commands are not in this build');
      return api.save.load(0);
    });
    assert.ok(loaded && loaded.ok, 'loaded: ' + JSON.stringify(loaded));
    await tools.call(() => {
      const api = window.__LF;
      if (!api) throw new Error('no debug interface on this page');
      return api.stepUntil(
        (/** @type {import('../e2e/lib/scenario.mjs').PageState} */ state) => state.mode === 'playing',
        600,
      );
    });
    await tools.mark('loaded');
    await tools.call(() => {
      const api = window.__LF;
      if (!api) throw new Error('no debug interface on this page');
      return api.step(120);
    });
  },
});

SCENARIOS.push({
  name: 'cutscene',
  about: 'the opening scene played to its end without a skip, then the arrival scene skipped part way',
  async run(tools) {
    assert.deepEqual(await tools.call(newGameFromTitle, 0), ['title', 'create', 'play'], 'title, creation, play');
    const intro = await tools.call(() => {
      const api = window.__LF;
      if (!api) throw new Error('no debug interface on this page');
      const cutscene = api.cutscene;
      if (!cutscene) throw new Error('the game commands are not in this build');
      return api.stepUntil(() => cutscene().active === 'cs_arrival', 60 * 60 * 4);
    });
    assert.ok(intro >= 0, 'the opening scene ends by itself and the arrival begins');
    await tools.mark('arrival');
    await tools.call(() => {
      const api = window.__LF;
      if (!api) throw new Error('no debug interface on this page');
      return api.step(300);
    });
    assert.equal(
      await tools.call(() => {
        const api = window.__LF;
        if (!api) throw new Error('no debug interface on this page');
        if (!api.cutscene) throw new Error('the game commands are not in this build');
        return api.cutscene().active;
      }),
      'cs_arrival',
      'still in the arrival scene before the skip',
    );
    await tools.call(() => {
      const api = window.__LF;
      if (!api) throw new Error('no debug interface on this page');
      if (!api.skipCutscene) throw new Error('the game commands are not in this build');
      return api.skipCutscene();
    });
    await tools.mark('skipped');
    assert.equal(await tools.call(playThenSkip, 30), 'playing', 'play goes on after the skip');
  },
});

SCENARIOS.push({
  name: 'puzzles',
  about:
    'two stored proofs from tests/solutions replayed with real controls: hg_03, and tw_02 with its eleven block pushes',
  async run(tools) {
    for (const room of ['hg_03', 'tw_02']) {
      const proof = tools.solution(room);
      assert.equal(
        await tools.call(startIn, {
          heroClass: 'emberwright',
          seed: 3,
          room,
          spawn: proof.spawn,
          relics: proof.relics,
          level: 1,
          steps: 4,
        }),
        room,
      );
      await tools.mark(room);
      const solved = await tools.call(
        ({ id, actions }) => {
          const api = window.__LF;
          if (!api) throw new Error('no debug interface on this page');
          if (!api.bot) throw new Error('the game commands are not in this build');
          return api.bot.solve(id, actions);
        },
        {
          id: room,
          actions: proof.actions,
        },
      );
      assert.equal(solved, true, room + ' ends solved');
      await tools.mark(room + ' solved');
    }
  },
});
