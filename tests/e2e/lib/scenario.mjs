// Shared helpers for the end-to-end scenarios in tests/e2e/*.mjs (run by tools/e2e.mjs).
// They cover four jobs: reporting a scenario or a part of one that could not run (docs/STANDARDS.md 6, "No silent
// passes"), calling browser-side code written as a real function rather than a string, and waiting on something
// outside the game's manual clock with a deadline and a message that names what was awaited; and failing a test, with
// a message, on a missing value it cannot go on without (need, inPlay, and the page-side checks of playReader,
// playUntil, groupCaller, gameCaller and importAnsweredOrAsks).
// This folder is not a scenario: the runner only picks up .mjs files at the top of tests/e2e/.

import assert from 'node:assert/strict';

/**
 * The evaluator the runner hands each scenario's `run(page, evaluate)`: it evaluates a JavaScript expression in the
 * page, where `LF` is the debug API, and resolves to its result as JSON. The result's shape is whatever the
 * expression makes, so it is unknown here; a scenario that uses the shape reads through {@link read}, which states it.
 * @typedef {(expression: string) => Promise<unknown>} Evaluator
 */
/** @typedef {Awaited<ReturnType<Evaluator>>} PageValue what the page hands back: the expression's value as JSON */
/**
 * The debug API as a function sent to the page sees it (`window.__LF`, src/core/debug.js DebugApi). The runner binds
 * it only once the debug page has it.
 * @typedef {import('../../../src/core/debug.js').DebugApi} PageApi
 */
/** @typedef {import('../../../src/game/state.js').GameState} GameState */
/** @typedef {import('../../../src/game/save.js').GameSummary} GameSummary a slot that holds a game */
/** @typedef {ReturnType<typeof import('../../../src/ui/ui.js').UI.snapshot>} UiSnapshot what `LF.ui.snapshot()` shows */
/**
 * What `LF.state()` hands back (DebugState, src/core/debug.js). The game's fields are there only in a build with the
 * game layer, the hero, the resources and the rest only with a game in play, and pz only in a room, so each of them is
 * optional here; a test that needs one checks that it is there (in the page, inline; on the Node side, with
 * {@link need} or {@link inPlay}).
 * @typedef {ReturnType<PageApi['state']>} PageState
 */
/** @typedef {import('../../../src/game/play.debug.js').GameView} GameView the game's fields of `LF.state()` */
/**
 * What `LF.state()` hands back with a game in play in a room: every field of the game's view is there, and the room is
 * not null. {@link isPlaying} tells such a state apart.
 * @typedef {PageState & Required<GameView> & { room: NonNullable<GameView['room']> }} PlayState
 */
/**
 * The debug API with the game's commands (newGame, warp, grant, bot and the rest), which come with the game layer.
 * {@link hasGame} tells it apart.
 * @typedef {PageApi & import('../../../src/game/play.debug.js').GameDebugApi} GameApi
 */
/**
 * @typedef {import('../../../src/core/debug.js').DebugGroups} DebugGroups the helper groups
 *   of `LF.extensions`, by name
 */
/**
 * The debug API with some of its helper groups there ({@link missingGroup} tells which are not).
 * @template {keyof DebugGroups} K the names of the groups
 * @typedef {PageApi & { extensions: Pick<DebugGroups, K> }} GroupApi
 */
/** @typedef {import('../../../src/game/play.debug.js').HeroView} PageHero the hero in `LF.state()` */
/** @typedef {import('../../../src/game/play.debug.js').BossView} PageBoss the boss fight in `LF.state()` */
/** @typedef {import('../../../src/game/play.debug.js').PuzzleView} PagePuzzle the room's puzzle in `LF.state()` */
/**
 * One of the room's objects as `LF.extensions.wo.objects(type)` shows it (src/world/objects/wo.debug.js).
 * @typedef {{ type: string, tileX: number, tileY: number, state: string, hidden: boolean, inside: boolean,
 *   solid: boolean, hits: number | null, phase: string | null }} PageObject
 */
/**
 * What a boss fight played by the boss helper's bot came to (`LF.extensions.bo.fight`,
 * src/game/bosses/bosses.debug.js): won, steps and seconds of play, hits taken, whether the hero fell, and whether the
 * boss's defeat flag is set.
 * @typedef {{ won: boolean, steps: number, seconds: number, hurts: number, fell: boolean, flag: boolean }} BossFight
 */
/**
 * What the boss helper saw since it began to watch (`LF.extensions.bo.report`, src/game/bosses/bosses.debug.js): hits,
 * fair and unfair ones (up to 20, each "<kind> (<why>)"), the hurts by kind, the events, the strikes and volleys and
 * their shortest warnings in seconds (null, JSON's Infinity, before the first), the attacks warned too briefly, and the
 * adds.
 * @typedef {{ hurts: number, fair: number, unfair: string[], kinds: Record<string, number>,
 *   events: Record<string, number>, strikes: number, volleys: number, minWarn: number | null,
 *   minVolleyWarn: number | null, short: number, adds: number, addKinds: Record<string, number>,
 *   minAddAge: number | null, minSpawnIn: number | null }} BossReport
 */
/**
 * The level of a stretch of rendered sound (`stats` in src/audio/sfx/zz_kernel_audio.debug.js): the peak and RMS, each
 * also in dB (-200 for silence), the samples at full scale, the DC offset and where the peak is, in seconds.
 * @typedef {{ peak: number, peakDb: number, rms: number, rmsDb: number, over: number, dcOffset: number,
 *   peakAt: number }} AudioLevel
 */
/**
 * One event of an offline render, as the render logged it: its time, and the effect (with its length, the error that
 * stopped it, and the level where the kernel cuts it), track (with the problems of its score), duck or ambience bed.
 * @typedef {{ at: number, sfx?: string, duration?: number, error?: string, cutDb?: number, music?: string | null,
 *   problems?: string[], duck?: number, ambience?: string | null }} AudioEvent
 */
/**
 * An offline render of the audio chain (`LF.extensions.audio.render` and `ambience`,
 * src/audio/sfx/zz_kernel_audio.debug.js): its length and rate, the level at the output, before the master chain, after
 * the compressor and on the dry sfx bus, whether it is silent and whether the compressor limited it, the events and the
 * level over time. `error` is there only when the browser has no offline context.
 * @typedef {{ seconds: number, rate: number, out: AudioLevel, preMaster: AudioLevel, compressor: AudioLevel, dry:
 *   AudioLevel, silent: boolean, limited: boolean, events: AudioEvent[],
 *   envelope: import('../../../src/audio/sfx/zz_kernel_audio.debug.js').EnvelopeTrace, error?: string }} AudioRender
 */
/**
 * A track's render (`LF.extensions.audio.track`): the render, the track's id, its loop (length in seconds, notes, and
 * the level of the first and the second time round; null when the render is shorter than two loops) and the problems
 * of its score.
 * @typedef {AudioRender & { id: string, loop: { seconds: number, notes: number, firstDb: number,
 *   secondDb: number | null }, problems: string[] }} TrackRender
 */
/**
 * One effect rendered alone (`LF.extensions.audio.sfx`, and each row of `all('sfx')`): its length, its peak and RMS at
 * the output, its peak before the compressor and on the dry bus, the level where the kernel cuts it, whether it is
 * silent or limited, and the error that stopped it ('' for none).
 * @typedef {{ id: string, duration: number, peakDb: number, rmsDb: number, preMasterPeakDb: number, dryPeakDb: number,
 *   cutDb: number, silent: boolean, limited: boolean, error: string }} SfxRow
 */
/** @typedef {ReturnType<typeof import('../../../src/audio/music.js').Music.info>} MusicInfo what `Music.info()` shows */
/**
 * The live audio as `LF.extensions.audio.state()` shows it (src/audio/sfx/zz_kernel_audio.debug.js): unlocked and
 * hidden, the context's state (null before there is one), time and rate, the effect voices, the music, the ambience id
 * and its beds, the ambience's and the effects' duck levels, whether the narration stopped, and the bus volumes (null
 * before there are buses).
 * @typedef {{ unlocked: boolean, hidden: boolean, contextState: string | null, time: number, rate: number,
 *   voices: number, music: MusicInfo, ambience: string, beds: number, bedLevel: number, fxLevel: number,
 *   voiceOff: boolean, gain: { master: number, sfx: number, music: number, ambience: number } | null }} AudioState
 */
/** @typedef {Record<string, string[]>} Registry the ids of every registered kind, by kind (`LF.registry()`) */
/**
 * One effect measured alone by the sound lab (`LF.extensions.sfxlab.measure`, src/audio/sfx/au_lab.debug.js): its
 * length and how long it rings, its peak, loudness and RMS at the output (dB) and samples at full scale, its dry peak,
 * its spectral centroid (Hz) and its energy shares (speech band, low, high), its level above 150 Hz (dB), its DC
 * offset, its first sample, its edges and the level after the kernel's cut (dB), and its error ('' for none).
 * @typedef {{ id: string, duration: number, ring: number, peakDb: number, over: number, loudDb: number, rmsDb: number,
 *   dryPeakDb: number, centroid: number, voice: number, low: number, high: number, smallDb: number, dcOffset: number,
 *   firstMagnitude: number, edgeStartDb: number, endDb: number, cutDb: number, error: string }} SfxMeasure
 */
/**
 * The sound fields of each registered effect (`LF.extensions.sfxlab.definitions`), by id.
 * @typedef {Record<string, { volume: number, pitchVariation: number, cooldown: number, maxVoices: number, reverb:
 *   number }>} SfxDefinitions
 */
/**
 * The hero as the UI's debug helper shows it (`LF.extensions.ui.hero()`, src/ui/screens/zz_ui_tools.debug.js).
 * @typedef {{ name: string, heroClass: string, boon: string, look: Record<string, unknown>, attributes: Record<string,
 *   number>, points: number, talents: string[], difficulty: string, slot: number }} UiHero
 */
/**
 * A function that runs inside the page: the debug API first, then the JSON values it was given.
 * @template {unknown[]} A
 * @typedef {(LF: PageApi, ...args: A) => unknown} PageFunction
 */

/**
 * Reads a value from the page: evaluates `expression`, where `LF` is the debug API, and resolves to its result as JSON.
 * The page hands back JSON of whatever the expression makes, so the caller states the shape it expects: the JSDoc
 * type of the name it gives the result, or of the parameter it passes the result to. A read whose shape is not stated
 * is unknown. The shape is not checked at run time; the assertions that use the value are the check.
 * @template [T=unknown]
 * @param {Evaluator} evaluate the scenario's evaluator, as the runner passes it to `run`
 * @param {string} expression the expression to evaluate in the page
 * @returns {Promise<T>} the expression's value, in the shape the caller states
 */
export function read(evaluate, expression) {
  return /** @type {Promise<T>} */ (evaluate(expression));
}

/**
 * The page as the runner (tools/e2e.mjs) opened it, its third argument to `run`: the browser context, the page, the
 * request recorder (rec), the page's folder URL (base) and its own URL (self).
 * @typedef {Awaited<ReturnType<typeof import('../../../tools/lib/browser.mjs').openPage>>} OpenedPage
 */

/**
 * What a scenario's `run(page, evaluate)` returns when it did not run in full. A scenario that ran every part
 * returns nothing.
 * @typedef {object} ScenarioOutcome
 * @property {string | null} skipped why the whole scenario did not run, or null when it ran
 * @property {string[]} skippedParts the parts that did not run, each with its reason
 */

/**
 * Reports that a whole scenario could not run, for example because the build lacks the content it needs. The
 * scenario returns the value; it is never a pass.
 * @param {string} reason what is missing, and the build that has it
 * @returns {ScenarioOutcome} the outcome for the runner
 */
export function notRun(reason) {
  console.log('e2e: SKIP (scenario not run) ' + reason);
  return { skipped: reason, skippedParts: [] };
}

/**
 * Reports the parts of a scenario that could not run in this build while the rest of it ran. With an empty list it
 * reports nothing. The scenario returns the value.
 * @param {string[]} skippedParts one line per part that did not run, each naming the part and the reason
 * @returns {ScenarioOutcome} the outcome for the runner
 */
export function ran(skippedParts) {
  for (const part of skippedParts) console.log('e2e: SKIP (part not run) ' + part);
  return { skipped: null, skippedParts: [...skippedParts] };
}

/**
 * Makes a caller that runs a browser-side function inside the page, with the debug API (`window.__LF`) as its first
 * argument and the given values after it. The function is a real function, so the linter checks it; it is sent to
 * the page as its source text, the way Playwright's own `page.evaluate` sends one, so it must not use names from the
 * Node side. It goes through the scenario's `evaluate`, so the runner's checks after every call still run. Like
 * {@link read}, the caller states the shape of the result it expects; left unstated, the result is unknown.
 * @param {Evaluator} evaluate the scenario's evaluator, as the runner passes it to `run`
 * @returns {<T = unknown, A extends unknown[] = unknown[]>(fn: PageFunction<A>, ...args: A) => Promise<T>} the
 *   caller: `call(fn, ...args)` resolves to fn's JSON-serializable result
 */
export function pageCaller(evaluate) {
  return (fn, ...args) => read(evaluate, callSource(fn, 'LF', args));
}

/**
 * Makes a caller like {@link pageCaller} for a function that uses some of the helper groups of `LF.extensions`: in the
 * page it first checks that each is in the build ({@link missingGroup}), and fails with "debug group <name> is not in
 * this build" when one is not; then it runs the function with the debug API as a {@link GroupApi} of those groups.
 * @template {keyof DebugGroups} K
 * @param {Evaluator} evaluate the scenario's evaluator, as the runner passes it to `run`
 * @param {...K} groups the names of the groups the function uses
 * @returns {<T = unknown, A extends unknown[] = unknown[]>(fn: (LF: GroupApi<K>, ...args: A) => unknown, ...args: A) =>
 *   Promise<T>} the caller: `call(fn, ...args)` resolves to fn's JSON-serializable result
 */
export function groupCaller(evaluate, ...groups) {
  return (fn, ...args) => read(evaluate, checkedSource(fn, args, false, groups));
}

/**
 * Makes a caller like {@link groupCaller} for a function that uses the game's commands as well: in the page it also
 * checks that the debug API has them ({@link hasGame}), and fails with "the game commands are not in this build" when
 * it has not.
 * @template {keyof DebugGroups} [K=never]
 * @param {Evaluator} evaluate the scenario's evaluator, as the runner passes it to `run`
 * @param {...K} groups the names of the helper groups the function uses, if any
 * @returns {<T = unknown, A extends unknown[] = unknown[]>(fn: (LF: GameApi & GroupApi<K>, ...args: A) => unknown,
 *   ...args: A) => Promise<T>} the caller: `call(fn, ...args)` resolves to fn's JSON-serializable result
 */
export function gameCaller(evaluate, ...groups) {
  return (fn, ...args) => read(evaluate, checkedSource(fn, args, true, groups));
}

/**
 * Makes a reader of the game state: `read(pick)` runs `pick(LF.state())` inside the page and resolves to its result.
 * Like {@link pageCaller}, `pick` is sent as source text and must not use names from the Node side, and the caller
 * states the shape of the result it expects.
 * @param {Evaluator} evaluate the scenario's evaluator, as the runner passes it to `run`
 * @returns {<T = unknown>(pick: (state: PageState) => unknown) => Promise<T>} the reader
 */
export function stateReader(evaluate) {
  return (pick) => read(evaluate, callSource(pick, 'LF.state()', []));
}

/**
 * Makes a reader of the game state in play, like {@link stateReader}: in the page it first checks that the state shows
 * a game in play in a room ({@link isPlaying}), and fails with "no game in play" when it does not; then
 * `read(pick, ...args)` runs `pick(state, ...args)` with the state as a {@link PlayState}. The arguments travel as JSON.
 * @param {Evaluator} evaluate the scenario's evaluator, as the runner passes it to `run`
 * @returns {<T = unknown, A extends unknown[] = []>(pick: (state: PlayState, ...args: A) => unknown, ...args: A) =>
 *   Promise<T>} the reader
 */
export function playReader(evaluate) {
  return (pick, ...args) =>
    read(
      evaluate,
      '(function (state) { ' + PLAY_CHECK + 'return ' + callSource(pick, 'state', args) + '; })(LF.state())',
    );
}

/**
 * Makes a stepper for a game in play: `until(predicate, maxSteps, ...args)` runs `LF.stepUntil` in the page with
 * `predicate(state, ...args)`, and fails with "no game in play" at a step whose state shows no game in play in a room
 * ({@link isPlaying}). Like {@link playReader}, `predicate` is sent as source text and its arguments travel as JSON.
 * @param {Evaluator} evaluate the scenario's evaluator, as the runner passes it to `run`
 * @returns {<A extends unknown[] = []>(predicate: (state: PlayState, ...args: A) => unknown, maxSteps: number,
 *   ...args: A) => Promise<number>} the stepper: it resolves to the steps taken, or -1 when predicate did not
 *   hold in time
 */
export function playUntil(evaluate) {
  return (predicate, maxSteps, ...args) =>
    read(
      evaluate,
      'LF.stepUntil(function (state) { ' +
        PLAY_CHECK +
        'return ' +
        callSource(predicate, 'state', args) +
        '; }, ' +
        toSource(maxSteps) +
        ')',
    );
}

/**
 * The source text, for the page, of the check that `state` shows a game in play in a room ({@link isPlaying}): it
 * throws "no game in play" when it does not. {@link playReader} and {@link playUntil} put it before their call.
 */
const PLAY_CHECK = 'if (!(' + isPlaying.toString() + ')(state)) throw new Error("no game in play"); ';

/**
 * Whether a state shows a game in play in a room. The game's view adds the hero together with the rest of a game's
 * fields, and pz together with the room (src/game/play.debug.js, gameDebug's `state`), so these stand for all of them.
 * {@link playReader} sends it to the page as source text, so it uses no name from the Node side.
 * @param {PageState} state what `LF.state()` handed back
 * @returns {state is PlayState} true with a game in play in a room
 */
function isPlaying(state) {
  return state.hero !== undefined && state.room !== undefined && state.room !== null && state.pz !== undefined;
}

/**
 * Whether the debug API has the game's commands. Debug.install copies them onto it together, from the game layer's
 * one object (src/core/debug.js), so one stands for all. {@link gameCaller} sends it to the page as source text, so it
 * uses no name from the Node side.
 * @param {PageApi} LF the debug API
 * @returns {LF is GameApi} true when the game's commands are there
 */
function hasGame(LF) {
  return LF.newGame !== undefined;
}

/**
 * The first of some helper groups of `LF.extensions` that the build does not have. {@link groupCaller} sends it to the
 * page as source text, so it uses no name from the Node side.
 * @param {PageApi} LF the debug API
 * @param {string[]} names the names of the groups
 * @returns {string} the first name that `LF.extensions` lacks; '' when it has them all
 */
function missingGroup(LF, names) {
  for (const name of names) if (!(name in LF.extensions)) return name;
  return '';
}

/**
 * A state read on the Node side with a game in play in a room ({@link isPlaying}), or a failed test that says there is
 * none.
 * @param {PageState} state what `LF.state()` handed back
 * @returns {PlayState} the state
 */
export function inPlay(state) {
  assert.ok(isPlaying(state), 'no game in play');
  return state;
}

/**
 * The source text of a call to a browser-side function that first checks, in the page, that the debug API has the
 * game's commands (when asked) and the helper groups named, and throws an error that names what is missing.
 * @param {(...args: never[]) => unknown} fn the function, sent as its source text; its first argument is the debug API
 * @param {unknown[]} args the JSON values that follow it
 * @param {boolean} game true: the function uses the game's commands
 * @param {string[]} groups the names of the helper groups it uses
 * @returns {string} JavaScript source that checks and calls fn in the page
 */
function checkedSource(fn, args, game, groups) {
  const gameCheck = game
    ? 'if (!(' + hasGame.toString() + ')(LF)) throw new Error("the game commands are not in this build"); '
    : '';
  return (
    '(function (LF) { ' +
    gameCheck +
    'const missing = (' +
    missingGroup.toString() +
    ')(LF, ' +
    toSource(groups) +
    '); if (missing) throw new Error("debug group " + missing + " is not in this build"); return ' +
    callSource(fn, 'LF', args) +
    '; })(LF)'
  );
}

/**
 * The source text of a call to a browser-side function, for the page.
 * @param {(...args: never[]) => unknown} fn the function, sent as its source text
 * @param {string} first the source of its first argument, a name the page has
 * @param {unknown[]} args the JSON values that follow it
 * @returns {string} JavaScript source that calls fn in the page
 */
function callSource(fn, first, args) {
  return '(' + fn.toString() + ')(' + first + args.map((argument) => ', ' + toSource(argument)).join('') + ')';
}

/**
 * The errors the game logged so far, one line each, "<type>: <message>". A scenario that ends cleanly expects [].
 * @param {Evaluator} evaluate the scenario's evaluator, as the runner passes it to `run`
 * @returns {Promise<string[]>} the logged errors
 */
export function loggedErrors(evaluate) {
  return pageCaller(evaluate)((LF) =>
    LF.errors.map((/** @type {{ type: string, msg: string }} */ error) => error.type + ': ' + error.msg),
  );
}

/**
 * The source text of one argument for {@link pageCaller}.
 * @param {unknown} value a JSON value, or undefined
 * @returns {string} JavaScript source that evaluates to the same value in the page
 * @throws {TypeError} when the value has no JSON form (a function, a symbol)
 */
function toSource(value) {
  if (value === undefined) return 'undefined';
  const text = JSON.stringify(value);
  if (text === undefined) throw new TypeError('a page call takes JSON values only, not ' + typeof value);
  return text;
}

/**
 * In the page: whether Import has answered (`LF.save.lastImport` is set) or asks first (the confirm question is up).
 * For `page.waitForFunction`, which sends it to the page as its source text, so it uses no name from the Node side.
 * The test sets `LF.save.lastImport` to null before it starts the import.
 * @returns {boolean} true once Import answered or asks
 * @throws {Error} when the page lacks the debug interface or the game layer
 */
export function importAnsweredOrAsks() {
  const api = window.__LF;
  if (!api) throw new Error('no debug interface on this page');
  if (!api.save) throw new Error('the game commands are not in this build');
  if (api.save.lastImport !== null) return true;
  const shown = api.state().ui;
  if (!shown) throw new Error('LF.state() has no ui (it comes with the game layer)');
  return shown.open.indexOf('confirm') >= 0;
}

/**
 * Waits for a promise for at most `ms` milliseconds of wall time. Used only for things the game's manual clock does
 * not drive (a browser page closing, a file read by the browser).
 * @template T
 * @param {Promise<T>} promise what is awaited
 * @param {number} ms the deadline in milliseconds
 * @param {string} what a phrase naming what is awaited, for the failure message
 * @returns {Promise<T>} the promise's value
 * @throws {Error} when the deadline passes first
 */
export async function withDeadline(promise, ms, what) {
  let timer;
  const late = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('timed out after ' + ms + ' ms waiting for ' + what)), ms);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks a condition again and again, `intervalMs` apart, until it holds or the deadline passes. Used only for
 * things that happen on the browser's own time (a request event reaching the recorder, a file the browser reads),
 * never to wait for the game, which runs on its manual clock.
 * @param {() => boolean | Promise<boolean>} check returns true once the awaited thing has happened
 * @param {{ timeoutMs: number, intervalMs: number, what: string }} opts the deadline, the pause between checks, and
 *   a phrase naming what is awaited, for the failure message
 * @returns {Promise<void>} resolves as soon as the check holds
 * @throws {Error} when the deadline passes first
 */
export async function pollUntil(check, { timeoutMs, intervalMs, what }) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    if (await check()) return;
    if (Date.now() >= end) throw new Error('timed out after ' + timeoutMs + ' ms waiting for ' + what);
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/**
 * A value a test cannot go on without: the value, or a failed test that names what is missing.
 * @template T
 * @param {T | null | undefined} value the value
 * @param {string} what what it is, for the message
 * @returns {T} the value
 */
export function need(value, what) {
  assert.ok(value !== null && value !== undefined, what + ' is missing');
  return value;
}

/**
 * A room object a test cannot go on without, with its tile: the object, or a failed test that names what is missing.
 * @template {{ x?: number, y?: number }} T
 * @param {T | null | undefined} object the object found
 * @param {string} what what it is, for the message
 * @returns {T & { x: number, y: number }} the object
 */
export function placed(object, what) {
  const found = need(object, what);
  hasTile(found, what);
  return found;
}
/**
 * Fails the test when an object has no tile.
 * @template {{ x?: number, y?: number }} T
 * @param {T} object the object
 * @param {string} what what it is, for the message
 * @returns {asserts object is T & { x: number, y: number }} nothing; the object has a tile
 */
function hasTile(object, what) {
  assert.ok(object.x !== undefined && object.y !== undefined, what + ' has no tile');
}
