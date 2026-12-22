#!/usr/bin/env node
// Frame time in busy scenes, measured in the debug build. Not part of the gate.
// Usage: node tools/frametime.mjs --build out/integration-play [--out out/integration] [--steps 600] [--scenes a,b]
// Opens the debug build headless on file://, one fresh page a scene. Each scene is a fight in full swing, set up by
// the debug hooks (a start in the room, a hero of the level a player has there, all relics, a hero who cannot die so
// the scene lasts) and then played for 600 fixed steps by a bot (the boss fight bot for a Warden, the playthrough bot
// for waves). Every step and every draw is timed on its own; one pixel is read back after each draw so Chromium paints
// that frame then and not in a later burst. Writes <out>/frametime.md and <out>/frametime.json and a picture a scene.
// Times are from headless Chromium with a software canvas on a shared machine: numbers, not a verdict.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, fail } from './lib/util.mjs';
import { readCommandLine, outputFolder, debugPageOf } from './lib/cli.mjs';
import { loadPlaywright, openPage, makeLF } from './lib/browser.mjs';
import { voiceIds } from './lib/content-list.mjs';
import { TRACK_IDS } from '../src/core/const.js';
import { makeBot } from '../tests/e2e/integration/bot.mjs';
import { gameCaller, groupCaller } from '../tests/e2e/lib/scenario.mjs';

const USAGE = 'node tools/frametime.mjs --build out/<folder> [--out out/integration] [--steps 600] [--scenes a,b]';
const { values: args } = readCommandLine({
  usage: USAGE,
  options: {
    build: { type: 'string' },
    out: { type: 'string', default: 'out/integration' },
    steps: { type: 'string' },
    scenes: { type: 'string' },
  },
});
if (!args.build) fail('Usage: ' + USAGE);
// The output folder is checked first, so a refused folder is reported before anything else is looked at.
const outDir = outputFolder(args.out);
const html = debugPageOf(args.build);
const STEPS = args.steps ? Math.max(60, parseInt(args.steps, 10) || 600) : 600;
const only = args.scenes ? args.scenes.split(',') : null;
fs.mkdirSync(path.join(outDir, 'frametime'), { recursive: true });

/**
 * What wrapStep keeps in the page between calls: the time of each timed step and draw, the peak counts, the steps
 * not timed, and the real step function.
 * @typedef {{ step: number[], draw: number[], peak: Record<string, number>, skipped: number, original: (steps?: number, render?: boolean) => unknown }} FrameLog
 */
/**
 * The page's window as this tool sees it: wrapStep's log, and the in-page half of the playthrough bot.
 * @typedef {Window & { __FT?: FrameLog, __IB?: { fight: (max: number, options: { calm?: number, keep?: number,
 *   ring?: boolean }) => unknown } }} ToolWindow
 */

/**
 * Runs in the page: wraps LF.step so that each single step the bots ask for is timed, then drawn and timed, with the
 * peak counts kept. The numbers and the real step function are kept on window.__FT until unwrapStep.
 * Chromium records canvas calls and paints them later, in bursts, when a script draws many frames without giving the
 * page back. One pixel read after each draw makes it paint that frame now, so a frame's time is its own.
 * @returns {boolean} true
 * @throws {Error} when the game canvas has no 2D context, or the page lacks the debug interface or the game layer
 */
function wrapStep() {
  const LF = window.__LF;
  if (!LF) throw new Error('no debug interface on this page');
  const play = LF.play;
  if (!play) throw new Error('the game commands are not in this build');
  const ctx = /** @type {HTMLCanvasElement} */ (document.getElementById('game')).getContext('2d');
  if (!ctx) throw new Error('the game canvas has no 2D context');
  const original = LF.step;
  /** @type {FrameLog} */
  const frameLog = {
    step: [],
    draw: [],
    peak: { particles: 0, lights: 0, projectiles: 0, enemies: 0 },
    skipped: 0,
    original,
  };
  /** @type {ToolWindow} */ (window).__FT = frameLog;
  LF.step = function (/** @type {number | undefined} */ steps, /** @type {boolean | undefined} */ render) {
    if (steps !== 1 && steps !== undefined) return original.call(LF, steps, render);
    if (play.mode() !== 'playing') {
      frameLog.skipped++;
      return original.call(LF, 1, false);
    }
    const t0 = performance.now();
    original.call(LF, 1, false);
    const t1 = performance.now();
    original.call(LF, 0, true);
    ctx.getImageData(0, 0, 1, 1);
    frameLog.step.push(t1 - t0);
    frameLog.draw.push(performance.now() - t1);
    const { particles, lights, projectiles, entities } = LF.timings();
    if (particles === undefined || lights === undefined || projectiles === undefined || entities === undefined) {
      throw new Error('LF.timings() has no game counts (they come with the game layer)');
    }
    if (particles > frameLog.peak.particles) frameLog.peak.particles = particles;
    if (lights > frameLog.peak.lights) frameLog.peak.lights = lights;
    if (projectiles > frameLog.peak.projectiles) frameLog.peak.projectiles = projectiles;
    if (entities - 1 > frameLog.peak.enemies) frameLog.peak.enemies = entities - 1;
    return undefined;
  };
  return true;
}

/**
 * Runs in the page: puts the real LF.step back and hands over what wrapStep measured.
 * @returns {{ step: number[], draw: number[], peak: Record<string, number>, skipped: number }} the times of each step and draw, the
 *   peak counts, and the steps skipped because the game was not in play
 * @throws {Error} when wrapStep has not run, or the page has no debug interface
 */
function unwrapStep() {
  const frameLog = /** @type {ToolWindow} */ (window).__FT;
  if (!frameLog) throw new Error('wrapStep has not run');
  const LF = window.__LF;
  if (!LF) throw new Error('no debug interface on this page');
  LF.step = frameLog.original;
  return { step: frameLog.step, draw: frameLog.draw, peak: frameLog.peak, skipped: frameLog.skipped };
}

/**
 * Runs in the page: steps the game 30 at a time, skipping each cutscene met, until it is in play (with a boss up when
 * `boss` is true), at most `rounds` times.
 * @param {{ rounds: number, boss: boolean }} limits how many rounds at most, and whether a boss must be up too
 * @returns {void}
 * @throws {Error} when the page lacks the debug interface or the game commands
 */
function stepToPlay({ rounds, boss }) {
  const LF = window.__LF;
  if (!LF) throw new Error('no debug interface on this page');
  if (!LF.skipCutscene) throw new Error('the game commands are not in this build');
  for (let i = 0; i < rounds && !(LF.state().mode === 'playing' && (!boss || !!LF.state().boss)); i++) {
    if (LF.state().cutscene) LF.skipCutscene();
    LF.step(30);
  }
}

/**
 * Runs in the page between two drives that left steps to time: skips a cutscene, plays 30 steps untimed when the game
 * is not in play, and says whether the fight is over (no enemy and no boss left).
 * @returns {boolean} true when there is nothing left to fight
 * @throws {Error} when wrapStep has not run, or the page lacks the debug interface, the game commands or a game
 */
function unstick() {
  const LF = window.__LF;
  if (!LF) throw new Error('no debug interface on this page');
  if (!LF.skipCutscene || !LF.play) throw new Error('the game commands are not in this build');
  if (LF.state().cutscene) LF.skipCutscene();
  const frameLog = /** @type {ToolWindow} */ (window).__FT;
  if (!frameLog) throw new Error('wrapStep has not run');
  if (LF.play.mode() !== 'playing') frameLog.original.call(LF, 30, false);
  const enemies = LF.state().enemies;
  if (!enemies) throw new Error('no game in play');
  return !enemies.length && !LF.state().boss;
}

/**
 * Runs in the page: how many steps wrapStep has timed so far.
 * @returns {number} the count
 * @throws {Error} when wrapStep has not run
 */
function timedSteps() {
  const frameLog = /** @type {ToolWindow} */ (window).__FT;
  if (!frameLog) throw new Error('wrapStep has not run');
  return frameLog.step.length;
}

/**
 * The playthrough bot's fight in the page (the in-page half of tests/e2e/integration/bot.mjs, window.__IB) for `steps`
 * steps, with no wait for calm.
 * @param {import('playwright').Page} page the page
 * @param {number} steps the steps
 * @returns {Promise<unknown>} what the bot's fight returns
 */
const botFight = (page, steps) =>
  page.evaluate((max) => {
    const botApi = /** @type {ToolWindow} */ (window).__IB;
    if (!botApi) throw new Error('the bot is not loaded');
    return botApi.fight(max, { calm: 100000 });
  }, steps);

/**
 * Steps the game 30 times, then counts the enemies.
 * @param {import('playwright').Page} page the page
 * @returns {Promise<string>} the count, as the scene's start note
 */
async function enemiesAfterStep(page) {
  const count = await page.evaluate(() => {
    const LF = window.__LF;
    if (!LF) throw new Error('no debug interface on this page');
    LF.step(30);
    const enemies = LF.state().enemies;
    if (!enemies) throw new Error('no game in play');
    return enemies.length;
  });
  return count + ' enemies at the start';
}

/** @typedef {import('../tests/e2e/integration/bot.mjs').Bot} Bot */
/** @typedef {ReturnType<import('../src/core/debug.js').DebugGroups['bo']['info']>} BossInfo the boss fight's parts (bo.info) */
/** @typedef {import('../tests/e2e/integration/bot.mjs').RoomInfo} BotRoom */
/**
 * One busy scene: the room, the hero's class and level, what it is, how to bring the fight to its busy part, and how
 * to play a number of steps of it.
 * @typedef {{ room: string, heroClass: string, level: number, what: string,
 *   start: (bot: Bot, page: import('playwright').Page) => Promise<unknown>,
 *   drive: (page: import('playwright').Page, steps: number) => Promise<unknown> }} Scene
 */
/**
 * The spread of a set of times: average, percentiles and maximum.
 * @typedef {{ average: number, p50: number, p95: number, p99: number, max: number }} FrameStat
 */
/**
 * One scene of the report. A row with `failed` set stopped before it was measured and is read only for its id,
 * what, class, level and failure; the others carry every measurement.
 * @typedef {{ id: string, room: string, heroClass: string, level: number, what: string, problems: string[],
 *   start: unknown, frames: number, skipped: number, step: FrameStat, draw: FrameStat, both: FrameStat,
 *   over16: number, over33: number, peak: Record<string, number>,
 *   end: { mode: string, enemies: number, boss: string | null, info: unknown }, errors: string[], missing: string[],
 *   failed?: string }} FrameRow
 */

// Each scene: start(bot, page) brings the fight to its busy part; drive(page, steps) plays that many steps.
/** @type {(room: string, kind: string, classId: string, level: number, phase: boolean) => Scene} */
const wardenScene = (room, kind, classId, level, phase) => ({
  room,
  heroClass: classId,
  level,
  what: 'the ' + kind + (phase ? ', third health bar' : '') + ", fought by the bosses desk's bot",
  async start(bot, page) {
    const evaluate = makeLF(page),
      boss = groupCaller(evaluate, 'bo');
    await page.evaluate(stepToPlay, { rounds: 40, boss: true });
    if (phase) {
      // one phase on at a time, the way damage would get there, until the third health bar is up
      for (let phaseIndex = 2; phaseIndex <= 12; phaseIndex++) {
        if (!(await boss((LF, target) => LF.extensions.bo.toPhase(target), phaseIndex))) break;
        await evaluate((LF) => LF.step(2));
        await page.evaluate(stepToPlay, { rounds: 40, boss: false });
        /** @type {BossInfo} */
        const info = await boss((LF) => LF.extensions.bo.info());
        if (!info) throw new Error('the Warden was gone after toPhase(' + phaseIndex + ')');
        if (info.bar >= 2) break;
      }
      await boss((LF) => LF.extensions.bo.fight(240, { heal: true }));
    } else await boss((LF) => LF.extensions.bo.fight(600, { heal: true }));
    return boss((LF) => LF.extensions.bo.info());
  },
  drive: (page, steps) =>
    groupCaller(makeLF(page), 'bo')((LF, count) => LF.extensions.bo.fight(count, { heal: true }), steps),
});
/** @type {Record<string, Scene>} */
const SCENES = {
  colossus3: wardenScene('ho_03', 'colossus', 'emberwright', 14, true),
  bellowsking: wardenScene('cf_08', 'bellowsking', 'emberwright', 11, false),
  briarmother: wardenScene('tw_08', 'briarmother', 'emberwright', 3, false),
  glasswarden: wardenScene('gd_08', 'glasswarden', 'emberwright', 7, false),
  cf07waves: {
    room: 'cf_07',
    heroClass: 'stonewarden',
    level: 11,
    what: 'the Bellows Gallery waves, from the first wave on, fought by the playthrough bot (a Stonewarden: three shards a shot)',
    async start(bot, page) {
      const room = /** @type {BotRoom} */ (await bot.sync());
      const trigger = /** @type {{ trigger: number[] }} */ (room.objects.find((object) => object.type === 'waves'))
        .trigger;
      await bot.pageBotCall('walkTo', trigger[0] + 2, trigger[1] + 1, 2400);
      return enemiesAfterStep(page);
    },
    drive: botFight,
  },
  ho02waves: {
    room: 'ho_02',
    heroClass: 'stonewarden',
    level: 14,
    what: 'the Gloam Stair gauntlet, from the first wave on, fought by the playthrough bot (a Stonewarden)',
    async start(bot, page) {
      const room = /** @type {BotRoom} */ (await bot.sync());
      const trigger = /** @type {{ trigger: number[] }} */ (room.objects.find((object) => object.type === 'waves'))
        .trigger;
      await bot.reach(trigger[0] + 6, trigger[1] + 4);
      await bot.pageBotCall('walkTo', trigger[0] + 6, trigger[1] + 1, 2400);
      return enemiesAfterStep(page);
    },
    drive: botFight,
  },
};

const { pw: playwright, version } = loadPlaywright();
// No MP3s beside a test build: the music falls back and the narration is silent; Chromium's own lines for a missing
// track or a missing narration file of a registered id are expected (as in e2e). Any other missing file is a problem.
const PAGE = { width: 960, height: 540, allowMissing: TRACK_IDS, allowMissingVoice: await voiceIds() };
const browser = await playwright.chromium.launch();
/** @type {FrameRow[]} */
const rows = [];
let code = 0;
const twoPlaces = (/** @type {number} */ value) => (Math.round(value * 100) / 100).toFixed(2);
/** @type {(samples: number[]) => FrameStat} */
const stat = (samples) => {
  const sorted = samples.slice().sort((left, right) => left - right),
    count = sorted.length || 1;
  return {
    average: samples.reduce((sum, sample) => sum + sample, 0) / count,
    p50: sorted[Math.floor(count * 0.5)] || 0,
    p95: sorted[Math.floor(count * 0.95)] || 0,
    p99: sorted[Math.floor(count * 0.99)] || 0,
    max: sorted[sorted.length - 1] || 0,
  };
};
try {
  for (const id of Object.keys(SCENES)) {
    if (only && !only.includes(id)) continue;
    const scene = SCENES[id];
    const opened = await openPage(browser, html, PAGE);
    // The measurements are filled in below (see FrameRow).
    const row = /** @type {FrameRow} */ ({
      id,
      room: scene.room,
      heroClass: scene.heroClass,
      level: scene.level,
      what: scene.what,
      problems: /** @type {string[]} */ ([]),
    });
    try {
      await opened.page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 15000 });
      const page = opened.page;
      const evaluate = makeLF(page),
        game = gameCaller(evaluate);
      const bot = await makeBot(page, evaluate, { heroClass: scene.heroClass, log: () => {} });
      await game(
        (LF, { heroClass: classId, room, level }) => {
          LF.manual(true);
          LF.newGame({ cls: classId, seed: 11, room });
          LF.grant({ relics: 'all', level, god: true, heal: true });
          LF.step(10);
        },
        { heroClass: scene.heroClass, room: scene.room, level: scene.level },
      );
      await bot.sync();
      // a hero raised to this level by the debug hook is offered his talent picks when the room is calm: take them
      const picks = async () => {
        for (let i = 0; i < 8 && (await game((LF) => LF.play.mode())) === 'menu'; i++) {
          if (!(await bot.menu())) break;
          await evaluate((LF) => LF.step(20));
        }
      };
      await evaluate((LF) => LF.step(40));
      await picks();
      row.start = await scene.start(bot, page);
      await picks();
      await page.evaluate(wrapStep);
      let left = STEPS,
        guard = 0;
      while (left > 0 && guard++ < 40) {
        await scene.drive(page, left);
        left = STEPS - (await page.evaluate(timedSteps));
        if (left > 0 && (await page.evaluate(unstick))) break;
      }
      const frameLog = await page.evaluate(unwrapStep);
      const both = frameLog.step.map((x, i) => x + frameLog.draw[i]);
      row.frames = both.length;
      row.skipped = frameLog.skipped;
      row.step = stat(frameLog.step);
      row.draw = stat(frameLog.draw);
      row.both = stat(both);
      row.over16 = both.filter((time) => time > 16.7).length;
      row.over33 = both.filter((time) => time > 33.4).length;
      row.peak = frameLog.peak;
      Object.assign(
        row,
        await page.evaluate(() => {
          const LF = window.__LF;
          if (!LF) throw new Error('no debug interface on this page');
          const state = LF.state();
          if (!state.enemies) throw new Error('no game in play');
          LF.step(0, true);
          let info = null;
          if (state.boss) {
            if (!LF.extensions.bo) throw new Error('debug group bo is not in this build');
            info = LF.extensions.bo.info();
          }
          return {
            end: {
              mode: state.mode,
              enemies: state.enemies.length,
              boss: state.boss ? state.boss.kind : null,
              info,
            },
            errors: LF.errors.map((/** @type {{ msg: string }} */ error) => error.msg),
            missing: LF.missing.slice(),
          };
        }),
      );
      await opened.page.locator('#game').screenshot({ path: path.join(outDir, 'frametime', id + '.png') });
      for (const problem of opened.rec.problems) {
        if (!/Multiple readback operations using getImageData/.test(problem)) row.problems.push(problem);
      }
      console.log(
        'frametime: ' +
          id +
          ' (' +
          scene.room +
          '): ' +
          row.frames +
          ' frames; step+draw avg ' +
          twoPlaces(row.both.average) +
          ', p95 ' +
          twoPlaces(row.both.p95) +
          ', max ' +
          twoPlaces(row.both.max) +
          ' ms; step avg ' +
          twoPlaces(row.step.average) +
          ', draw avg ' +
          twoPlaces(row.draw.average) +
          '; over 16.7 ms: ' +
          row.over16 +
          '; peak ' +
          JSON.stringify(row.peak) +
          (row.errors.length ? '; errors ' + row.errors.length : '') +
          (row.missing.length ? '; missing ' + row.missing.join(',') : ''),
      );
    } catch (error) {
      row.failed = String((error && /** @type {Error} */ (error).message) || error).slice(0, 600);
      code = 1;
      console.log('frametime: ' + id + ' FAILED: ' + row.failed.split('\n')[0]);
    }
    rows.push(row);
    await opened.context.close();
  }
} finally {
  await browser.close();
}

const done = rows.filter((row) => !row.failed).sort((left, right) => right.both.average - left.both.average);
const lines = [];
lines.push('# Frame time in busy scenes');
lines.push('');
lines.push(
  'Made by `tools/frametime.mjs` from `' +
    path.relative(ROOT, html) +
    '` (Playwright ' +
    version +
    ', headless Chromium, 960 by 540).',
);
lines.push(
  'Each scene: a new page, a game started in the room by the debug hooks, a hero of the level a player has there with all relics who cannot die, the fight brought to its busy part, then ' +
    STEPS +
    " fixed steps played by a bot. Every step and every draw is timed on its own; one pixel is read back after each draw. Numbers from a shared machine with a software canvas: for comparing scenes, not a verdict on a player's machine.",
);
lines.push('');
lines.push(
  '| Scene | Room | Frames | Step + draw avg | p50 | p95 | p99 | max | Step avg | Step max | Draw avg | Draw max | Over 16.7 ms | Over 33.4 ms | Peak enemies | Peak particles | Peak lights | Peak shots |',
);
lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const row of done) {
  lines.push(
    '| ' +
      [
        row.id,
        row.room,
        row.frames,
        twoPlaces(row.both.average),
        twoPlaces(row.both.p50),
        twoPlaces(row.both.p95),
        twoPlaces(row.both.p99),
        twoPlaces(row.both.max),
        twoPlaces(row.step.average),
        twoPlaces(row.step.max),
        twoPlaces(row.draw.average),
        twoPlaces(row.draw.max),
        row.over16,
        row.over33,
        row.peak.enemies,
        row.peak.particles,
        row.peak.lights,
        row.peak.projectiles,
      ].join(' | ') +
      ' |',
  );
}
lines.push('');
lines.push(
  'All times in ms. The three heaviest by average: ' +
    done
      .slice(0, 3)
      .map((row) => row.id + ' ' + twoPlaces(row.both.average))
      .join(', ') +
    '.',
);
lines.push('');
for (const row of rows) {
  lines.push(
    '- `' +
      row.id +
      '`: ' +
      row.what +
      ' (' +
      row.heroClass +
      ', level ' +
      row.level +
      ').' +
      (row.failed
        ? ' NOT RUN: ' + row.failed.split('\n')[0]
        : ' Picture: `' +
          path.relative(ROOT, path.join(outDir, 'frametime', row.id + '.png')) +
          '`.' +
          (row.errors.length ? ' Errors: ' + row.errors.join(' / ') + '.' : '') +
          (row.missing.length ? ' Missing ids: ' + row.missing.join(', ') + '.' : '') +
          (row.problems.length ? ' Page problems: ' + row.problems.join(' / ') + '.' : '')),
  );
}
lines.push('');
fs.writeFileSync(path.join(outDir, 'frametime.md'), lines.join('\n'));
fs.writeFileSync(
  path.join(outDir, 'frametime.json'),
  JSON.stringify({ html: path.relative(ROOT, html), steps: STEPS, rows }, null, 1),
);
console.log(
  'frametime: ' +
    rows.length +
    ' scene(s), ' +
    rows.filter((row) => row.failed).length +
    ' failed; table in ' +
    path.relative(ROOT, path.join(outDir, 'frametime.md')),
);
process.exit(code);
