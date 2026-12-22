// Sound effects in real play, in headless Chromium with the live audio engine running. Measured, not heard.
// Needs a build with the game: --content kernel,story,levels,gfx,audio,objects,gameplay,bosses. A build without the
// fight room, the enemies or the boss (the gate's kernel,audio build, for one) reports a skip.
//
// The game is stepped one step per 1/60 s of the audio clock (so every sound starts when it would in play, not
// all at the same instant as a fast scripted run would make them), while:
//   - every Sfx.play call is counted by id (a wrapper in the page; the engine keeps no such counter);
//   - an id the game emits that has no definition is a fallback: it lands in __LF.missing as sfx:<id>;
//   - a play while the context is not running is dropped (counted);
//   - a play made while 24 voices already sound takes a voice from another sound (counted: the cap);
//   - the live output is read every step through the kernel's analyser (livePeak: the last 2048 samples).
// 1. A fight in cf_07 (golems, hounds, imps) with a simple bot: aim at the nearest enemy, shoot, keep moving.
// 2. The Bellows King in cf_08 with the boss bot of src/game/bosses/bosses.debug.js, through its intro, both phases
//    and its death.
// LF_SFX_REPORT=<file under out/> adds the numbers to that JSON file.
//
// Wall-clock time: the audio context runs on real time, so the game is stepped in time with it, not on its own
// manual clock alone. Every wait is bounded (150 s for the fight, 240 s for the boss, 5 s for the context to start).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { notRun, pageCaller, gameCaller, groupCaller, pollUntil, ran, read } from './lib/scenario.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * The record of the sound effects played (setupRecorder, playInTime): plays by id, plays while the context was not
 * running and at the 24-voice cap, the most voices at once, the highest peak and the reads at full scale out of all
 * reads; then the seconds and steps the run took, whether it ran out of time, and what was left when it did (the last
 * four are not there until setupRecorder or playInTime sets them).
 * @typedef {{ emitted: Record<string, number>, notReady: number, cap: number, maxVoices: number, peak: number,
 *   full: number, frames: number, timeout?: boolean, left?: unknown, seconds?: number, steps?: number }} SfxRecord
 */
/**
 * The debug API as the in-page functions below see it: with its audio helpers, and the record they keep on it.
 * @typedef {import('./lib/scenario.mjs').GroupApi<'audio'> & { __sfxRecord?: SfxRecord }} RecorderApi
 */

// ---- In-page functions. Each is sent to the page as its source text, so each is complete on its own.

/**
 * In the page: wrap Sfx.play once (counting plays by id, plays while the context is not running and plays at the
 * 24-voice cap), and empty the record that playInTime fills.
 * @param {RecorderApi} LF the debug API
 * @returns {boolean} true
 */
function setupRecorder(LF) {
  const audio = LF.extensions.audio,
    sfx = audio.Sfx;
  if (!LF.__sfxRecord) {
    const original = sfx.play;
    LF.__sfxRecord = { emitted: {}, notReady: 0, cap: 0, maxVoices: 0, peak: 0, full: 0, frames: 0 };
    sfx.play = function (/** @type {string} */ id, /** @type {Parameters<typeof original>[1]} */ options) {
      const recorder = LF.__sfxRecord;
      if (!recorder) throw new Error('setupRecorder: the record is gone');
      recorder.emitted[id] = (recorder.emitted[id] || 0) + 1;
      if (!audio.AudioSystem.ready()) recorder.notReady++;
      if (sfx.count >= 24) recorder.cap++;
      return original.call(sfx, id, options);
    };
  }
  Object.assign(LF.__sfxRecord, {
    emitted: {},
    notReady: 0,
    cap: 0,
    maxVoices: 0,
    peak: 0,
    full: 0,
    frames: 0,
    timeout: false,
    left: null,
  });
  return true;
}

/**
 * In the page: runs the game in time with the audio clock for up to `seconds` seconds, one step per 1/60 s, with the
 * bot named by `kind` ('fight' or 'boss') playing each step, until that bot's goal is met. Reads the live output every
 * step into the record of setupRecorder.
 * @param {RecorderApi & import('./lib/scenario.mjs').GameApi} LF the debug API, with the game's commands
 * @param {'fight' | 'boss'} kind which bot plays, and which goal ends the run
 * @param {number} seconds the most seconds of audio time to run
 * @returns {Promise<SfxRecord>} the record
 */
async function playInTime(LF, kind, seconds) {
  const audio = LF.extensions.audio,
    sfx = audio.Sfx,
    recorder = LF.__sfxRecord,
    audioContext = audio.AudioSystem.audioContext;
  if (!recorder) throw new Error('playInTime: setupRecorder has not run');
  if (!audioContext) throw new Error('playInTime: there is no audio context');
  // The hero of both fights is given level 9 and so has a talent to pick. The HUD offers the pick as soon as the room
  // is calm, which pauses play: both bots put it off with its "Later" button, as a player in a hurry would (it is
  // offered once per room). Without this the fight never starts.
  const later = (/** @type {import('./lib/scenario.mjs').PageState} */ state) => {
    if (!state.ui) throw new Error('playInTime: LF.state() has no ui (it comes with the game layer)');
    if (state.ui.open.indexOf('talent') < 0) return false;
    LF.ui.activate('later');
    return true;
  };
  // A plain fighter: aim at the nearest enemy, hold shoot, circle it at a middle distance; healed below 60%.
  const aim = () => {
    const input = LF.input,
      state = LF.state();
    input.clear();
    if (later(state)) return;
    if (state.mode !== 'playing' || !state.hero || state.hero.dead) return;
    if (!state.enemies) throw new Error('playInTime: LF.state() has a hero and no enemies');
    if (state.hero.hp < state.hero.maxHp * 0.6) LF.grant({ heal: true });
    let best = null,
      bestDistance = 1e12;
    for (const enemy of state.enemies) {
      const distanceSquared = (enemy.x - state.hero.x) ** 2 + (enemy.y - state.hero.y) ** 2;
      if (distanceSquared < bestDistance) {
        bestDistance = distanceSquared;
        best = enemy;
      }
    }
    if (!best) {
      // into the waves' trigger
      if (state.room && !state.room.cleared) input.move(Math.sign(15 - state.hero.tx), Math.sign(9 - state.hero.ty));
      return;
    }
    input.aimAt(best.x, best.y);
    input.hold('shoot');
    const dx = best.x - state.hero.x,
      dy = best.y - state.hero.y,
      distance = Math.sqrt(bestDistance) || 1,
      pull = distance > 110 ? 1 : distance < 70 ? -1 : 0;
    // The circle changes direction every 4 s. Always the same way round, the fighter could come to rest against a
    // pillar with the pillar between its shots and a golem that already stood in reach (cf_07, tile 13,5, the pillar
    // at 14,5): neither moved again and the waves were never cleared. A player would step round it.
    const turn = Math.floor(state.frame / 240) % 2 ? -0.6 : 0.6;
    input.move((dx / distance) * pull - (dy / distance) * turn, (dy / distance) * pull + (dx / distance) * turn);
  };
  const bots = {
    fight() {
      aim();
      LF.step(1);
    },
    // The boss bot plays one step with fight(1); before the fight and after it, plain steps.
    boss() {
      const state = LF.state();
      later(state);
      if (state.boss) {
        if (!LF.extensions.bo) throw new Error('debug group bo is not in this build');
        LF.extensions.bo.fight(1, { heal: true });
      } else {
        LF.input.clear();
        LF.step(1);
      }
    },
  };
  const goals = {
    fight() {
      const state = LF.state();
      return !!state.room && state.room.cleared;
    },
    boss() {
      const state = LF.state();
      if (!state.flags) throw new Error('no game in play');
      return !state.boss && state.flags.indexOf('boss.bellowsking.dead') >= 0;
    },
  };
  const bot = bots[kind],
    done = goals[kind];
  const t0 = audioContext.currentTime;
  let steps = 0;
  while (audioContext.currentTime - t0 < seconds) {
    while (steps < (audioContext.currentTime - t0) * 60) {
      if (done()) {
        recorder.steps = steps;
        recorder.seconds = Math.round((audioContext.currentTime - t0) * 10) / 10;
        return recorder;
      }
      bot();
      steps++;
      const peak = audio.livePeak();
      recorder.frames++;
      if (peak > recorder.peak) recorder.peak = peak;
      if (peak >= 0.999) recorder.full++;
      if (sfx.count > recorder.maxVoices) recorder.maxVoices = sfx.count;
    }
    // Give the audio thread real time; the loop above catches up on the steps it is owed.
    await new Promise((resolve) => setTimeout(resolve, 4));
  }
  recorder.steps = steps;
  recorder.seconds = Math.round((audioContext.currentTime - t0) * 10) / 10;
  recorder.timeout = true;
  const state = LF.state();
  if (!state.enemies) throw new Error('no game in play');
  recorder.left = {
    enemies: state.enemies.map((enemy) => enemy.kind + '@' + Math.floor(enemy.x / 40) + ',' + Math.floor(enemy.y / 40)),
    hero: state.hero ? [state.hero.tx, state.hero.ty, state.hero.hp] : null,
    room: state.room,
  };
  return recorder;
}

const toDecibels = (/** @type {number} */ gain) => (gain > 0 ? Math.round(200 * Math.log10(gain)) / 10 : -200);

/**
 * The runner's time limit for this scenario, in seconds (tools/e2e.mjs). The fight and the boss play on real time: on
 * the gate's machine they took 19 s and 99 s, the whole scenario 118 s. Its own waits are bounded at 150 + 240 + 5 s;
 * 420 s lets one of them run out and report what was left, rather than the runner cutting the scenario off first.
 */
export const limit = 420;

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @returns {Promise<import('./lib/scenario.mjs').ScenarioOutcome | undefined>} the parts that did not run, when some did not
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  const recorder = groupCaller(evaluate, 'audio');
  const play = gameCaller(evaluate, 'audio');
  /** @type {import('./lib/scenario.mjs').Registry} */
  const registry = await read(evaluate, 'LF.registry()');
  const has = (/** @type {string} */ type, /** @type {string} */ id) => !!registry[type] && registry[type].includes(id);
  if (!has('room', 'cf_07') || !has('room', 'cf_08') || !has('boss', 'bellowsking') || !has('enemy', 'golem')) {
    return notRun(
      'audio.sfx-play: this build has no fight room, enemies or boss (it needs --content kernel,story,levels,gfx,audio,objects,gameplay,bosses)',
    );
  }
  await evaluate('LF.manual(true)');
  await page.mouse.click(480, 300); // the first raw input event: the audio context starts
  await pollUntil(async () => (await evaluate('LF.extensions.audio.state().contextState')) === 'running', {
    timeoutMs: 5000,
    intervalMs: 20,
    what: 'the audio context to run after the click',
  });
  const sfxIds = new Set(registry.sfx || []);
  /** @type {number} */
  const errors0 = (await read(evaluate, 'LF.errors.length')) || 0;
  /** @type {Record<string, unknown>} */
  const report = {};
  const fail = [];
  /**
   * Adds a run's row to the report, logs it, and notes what fails.
   * @param {string} name the run
   * @param {SfxRecord} record its record
   */
  const judge = (name, record) => {
    const ids = Object.keys(record.emitted).sort(),
      plays = ids.reduce((total, id) => total + record.emitted[id], 0);
    const unknown = ids.filter((id) => !sfxIds.has(id));
    const row = {
      plays,
      ids: ids.length,
      emitted: record.emitted,
      unknown,
      notReady: record.notReady,
      capSteals: record.cap,
      maxVoices: record.maxVoices,
      peakDb: toDecibels(record.peak),
      fullScaleFrames: record.full,
      frames: record.frames,
      seconds: record.seconds,
      steps: record.steps,
      timeout: !!record.timeout,
    };
    report[name] = row;
    console.log(
      '  ' +
        name +
        ': ' +
        plays +
        ' plays of ' +
        ids.length +
        ' ids in ' +
        record.seconds +
        ' s; peak ' +
        row.peakDb +
        ' dBFS; at most ' +
        record.maxVoices +
        ' voices; ' +
        record.cap +
        ' plays at the cap; ' +
        record.notReady +
        ' dropped (context not running)',
    );
    if (plays === 0) fail.push(name + ': no sound was played');
    if (unknown.length) fail.push(name + ': ids with no definition: ' + unknown.join(' '));
    if (record.notReady) fail.push(name + ': ' + record.notReady + ' plays dropped while the context was not running');
    if (record.cap) fail.push(name + ': ' + record.cap + ' plays took a voice at the 24-voice cap');
    if (record.full) fail.push(name + ': the output reached full scale in ' + record.full + ' reads');
    if (record.peak >= 0.999) fail.push(name + ': peak ' + row.peakDb + ' dBFS');
  };

  // 1. A fight in a real room.
  assert.equal(await evaluate('(LF.newGame({ seed: 11, room: "cf_07" }), true)'), true);
  await evaluate('LF.grant({ relics: "all", level: 9, heal: true })');
  assert.ok(
    /** @type {number} */ (await call((LF) => LF.stepUntil((state) => state.mode === 'playing', 600))) >= 0,
    'cf_07: play starts',
  );
  await recorder(setupRecorder);
  /** @type {SfxRecord} */
  const fightRecord = await play(playInTime, 'fight', 150);
  judge('fight cf_07', fightRecord);
  if (fightRecord.timeout) {
    fail.push('fight cf_07: the three waves were not cleared within 150 s ' + JSON.stringify(fightRecord.left));
  }

  // 2. A boss: the Bellows King, from its intro to its death and the start of the defeat scene.
  assert.equal(await evaluate('(LF.newGame({ seed: 7, room: "cf_08" }), true)'), true);
  await evaluate('LF.grant({ relics: "all", level: 9, heal: true })');
  await evaluate('LF.extensions.bo.watch()');
  await recorder(setupRecorder);
  /** @type {SfxRecord} */
  const bossRecord = await play(playInTime, 'boss', 240);
  judge('boss bellowsking', bossRecord);
  if (bossRecord.timeout) fail.push('boss bellowsking: not over within 240 s');
  const got = Object.keys(bossRecord.emitted);
  for (const id of ['bk_breath', 'bk_hammer', 'bk_mortar', 'bk_vent', 'boss_phase', 'boss_death']) {
    if (!got.includes(id)) fail.push('boss bellowsking: never played ' + id);
  }

  // Nothing fell back, nothing failed to build.
  /** @type {string[]} */
  const missing = await call((LF) => LF.missing.filter((/** @type {string} */ key) => /^sfx:/.test(key)));
  if (missing.length) fail.push('sfx fallbacks in __LF.missing: ' + missing.join(' '));
  /** @type {string[]} */
  const errors = await call(
    (LF, from) =>
      LF.errors
        .slice(from)
        .map((/** @type {{ msg?: string, message?: string }} */ error) => String(error.msg || error.message || error))
        .filter((/** @type {string} */ message) => /sfx|audio|sound/i.test(message)),
    errors0,
  );
  if (errors.length) fail.push('audio errors: ' + errors.join(' | '));
  report.missing = missing;
  report.errors = errors;

  const out = process.env.LF_SFX_REPORT;
  if (out) {
    const file = path.resolve(ROOT, out);
    assert.ok(file.startsWith(path.join(ROOT, 'out') + path.sep), 'the report goes under out/');
    const stored = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    stored.play = report;
    fs.writeFileSync(file, JSON.stringify(stored, null, 1));
  }
  assert.deepEqual(fail, []);
  return ran([]);
}
