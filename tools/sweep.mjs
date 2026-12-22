#!/usr/bin/env node
// The room sweep: every room of the game opened once, with its errors, counts, step times and a picture. The gate's
// smoke stage runs it on a build of all content; an error, a missing object or a page problem in any room exits 1.
// Usage: node tools/sweep.mjs --build out/integration-play [--out out/integration] [--rooms hg_01,tw_03] [--steps 300]
// Opens the debug build headless on file://, one fresh page per room, and for every room that is not a test room
// (zz_*): starts a game in it with all three relics and an unkillable hero, runs 5 seconds of game time (300 fixed
// steps in play; a cutscene or a dialogue that the room starts is skipped or advanced and named), timing every step
// and every draw on its own, and records __LF.errors, __LF.missing, the counts of objects, enemies, particles,
// lights and shots, and a picture to <out>/rooms/<id>.png. Writes <out>/sweep.md and <out>/sweep.json.
// Times are from headless Chromium on a shared machine with a software canvas: numbers, not a verdict.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, fail } from './lib/util.mjs';
import { readCommandLine, outputFolder, debugPageOf } from './lib/cli.mjs';
import { loadPlaywright, openPage } from './lib/browser.mjs';
import { voiceIds } from './lib/content-list.mjs';
import { TITLE } from './lib/product.mjs';
import { TRACK_IDS } from '../src/core/const.js';
import { parseRoom } from '../src/world/puzzle-core.js';

const USAGE = 'node tools/sweep.mjs --build out/<folder> [--out out/integration] [--rooms a,b] [--steps 300]';
const { values: args } = readCommandLine({
  usage: USAGE,
  options: {
    build: { type: 'string' },
    out: { type: 'string', default: 'out/integration' },
    rooms: { type: 'string' },
    steps: { type: 'string' },
  },
});
if (!args.build) fail('Usage: ' + USAGE);
// The output folder is checked first, so a refused folder is reported before anything else is looked at.
const outDir = outputFolder(args.out);
const html = debugPageOf(args.build);
const STEPS = args.steps ? Math.max(1, parseInt(args.steps, 10) || 300) : 300;
const only = args.rooms ? args.rooms.split(',') : null;
const idOk = (/** @type {unknown} */ id) => /^[a-z0-9_]{1,40}$/.test(String(id));
fs.mkdirSync(path.join(outDir, 'rooms'), { recursive: true });

/** @typedef {ReturnType<import('../src/core/debug.js').DebugApi['state']>} PageState what LF.state() shows */
/**
 * The state at the end of a room's run, as playRoom reads it from the page.
 * @typedef {{ mode: PageState['mode'], room: PageState['room'], enemies: number, kinds: string[],
 *   boss: string | null, hero: number[] | null, ui: unknown, timings: unknown, telegraphs: unknown }} RoomEnd
 */
/**
 * What playRoom measures: the step and draw times (sum, max and where), the peak counts, the cutscenes and talks met
 * and the state at the end.
 * @typedef {{ play: number, total: number, scenes: string[], talks: number, modes: Record<string, number>,
 *   step: { max: number, sum: number, maxAt: number }, draw: { max: number, sum: number, maxAt: number, max30: number },
 *   both: { max: number, max30: number, over16: number }, peak: Record<string, number>, end: RoomEnd }} RoomPlay
 */
/**
 * One room of the report: its file's facts and the page's errors, then what playRoom measured if the run got that far.
 * @typedef {{ id: string, errors: string[], missing: string[], problems: string[], objects?: number | null,
 *   size?: string, region?: string, name?: string, started?: unknown }} RoomInfo
 */
/** @typedef {(RoomInfo & { play?: undefined }) | (RoomInfo & RoomPlay)} SweepRow */

/**
 * Runs in the page (Playwright sends the function's own text and the argument): `steps` steps of play, each step and
 * each draw timed apart. A cutscene the room starts is skipped and a dialogue advanced; neither counts as play.
 * Chromium records canvas calls and paints them later, in bursts, when a script draws many frames without giving the
 * page back. One pixel read after each draw makes it paint that frame now, so a frame's time is its own.
 * @param {number} steps the steps of play to time
 * @returns {Omit<RoomPlay, 'end'>} the step and draw times (sum, max and where), the peak counts, and the cutscenes and
 *   talks met (roomEnd reads the state at the end)
 * @throws {Error} when the game canvas has no 2D context, or the page lacks the debug interface or the game layer
 */
function playRoom(steps) {
  const LF = window.__LF;
  if (!LF) throw new Error('no debug interface on this page');
  if (!LF.play || !LF.skipCutscene || !LF.dialogue) throw new Error('the game commands are not in this build');
  /** @type {Omit<RoomPlay, 'end'>} */
  const out = {
    play: 0,
    total: 0,
    /** @type {string[]} */
    scenes: [],
    talks: 0,
    /** @type {Record<string, number>} */
    modes: {},
    step: { max: 0, sum: 0, maxAt: 0 },
    draw: { max: 0, sum: 0, maxAt: 0, max30: 0 },
    both: { max: 0, max30: 0, over16: 0 },
    peak: { particles: 0, lights: 0, projectiles: 0, enemies: 0, telegraphs: 0 },
  };
  const ctx = /** @type {HTMLCanvasElement} */ (document.getElementById('game')).getContext('2d');
  if (!ctx) throw new Error('the game canvas has no 2D context');
  // One step of play took `stepMs` ms and its draw `drawMs` ms: the sums, the maxima, and the peak counts after it.
  const note = (/** @type {number} */ stepMs, /** @type {number} */ drawMs) => {
    out.step.sum += stepMs;
    if (stepMs > out.step.max) {
      out.step.max = stepMs;
      out.step.maxAt = out.play;
    }
    out.draw.sum += drawMs;
    if (drawMs > out.draw.max) {
      out.draw.max = drawMs;
      out.draw.maxAt = out.play;
    }
    if (stepMs + drawMs > out.both.max) out.both.max = stepMs + drawMs;
    if (out.play >= 30) {
      if (drawMs > out.draw.max30) out.draw.max30 = drawMs;
      if (stepMs + drawMs > out.both.max30) out.both.max30 = stepMs + drawMs;
    }
    if (stepMs + drawMs > 16.7) out.both.over16++;
    const { particles, lights, projectiles, entities } = LF.timings();
    if (particles === undefined || lights === undefined || projectiles === undefined || entities === undefined) {
      throw new Error('LF.timings() has no game counts (they come with the game layer)');
    }
    if (particles > out.peak.particles) out.peak.particles = particles;
    if (lights > out.peak.lights) out.peak.lights = lights;
    if (projectiles > out.peak.projectiles) out.peak.projectiles = projectiles;
    if (entities - 1 > out.peak.enemies) out.peak.enemies = entities - 1;
  };
  while (out.play < steps && out.total < steps * 12) {
    const mode = LF.play.mode();
    if (mode !== 'playing') {
      out.modes[mode] = (out.modes[mode] || 0) + 1;
      const state = LF.state();
      if (state.cutscene) {
        if (out.scenes.indexOf(state.cutscene) < 0) out.scenes.push(state.cutscene);
        LF.skipCutscene();
      } else if (state.dialogue && state.dialogue.active !== false && mode === 'dialogue') {
        out.talks++;
        LF.dialogue.advance();
      }
      LF.step(1, false);
      out.total++;
      continue;
    }
    const t0 = performance.now();
    LF.step(1, false);
    const t1 = performance.now();
    LF.step(0, true);
    ctx.getImageData(0, 0, 1, 1);
    note(t1 - t0, performance.now() - t1);
    out.play++;
    out.total++;
  }
  return out;
}

/**
 * Runs in the page right after playRoom: the state at the end of the room's run.
 * @returns {RoomEnd} the mode, the room, the enemies and their kinds, the boss, the hero's tile and health, the open
 *   screens, the counts and the telegraphs
 * @throws {Error} when the page has no debug interface
 */
function roomEnd() {
  const LF = window.__LF;
  if (!LF) throw new Error('no debug interface on this page');
  const state = LF.state();
  return {
    mode: state.mode,
    room: state.room,
    enemies: (state.enemies || []).length,
    kinds: (state.enemies || []).map((/** @type {{ kind: string }} */ enemy) => enemy.kind),
    boss: state.boss ? state.boss.kind : null,
    hero: state.hero ? [state.hero.tx, state.hero.ty, state.hero.hp, state.hero.maxHp] : null,
    ui: state.ui ? state.ui.open : null,
    timings: LF.timings(),
    telegraphs: state.telegraphs,
  };
}

const { pw: playwright, version } = loadPlaywright();
// No MP3s beside a test build: the music falls back and the narration is silent; Chromium's own lines for a missing
// track or a missing narration file of a registered id are expected (as in e2e). Any other missing file is a problem.
const PAGE = { width: 960, height: 540, allowMissing: TRACK_IDS, allowMissingVoice: await voiceIds() };
const browser = await playwright.chromium.launch();
/** @type {SweepRow[]} */
const rows = [];
let code = 0;
const twoPlaces = (/** @type {number} */ value) => (Math.round(value * 100) / 100).toFixed(2);
try {
  // the room list comes from the build itself
  const first = await openPage(browser, html, PAGE);
  await first.page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 15000 });
  const { registry, build } = await first.page.evaluate(() => {
    const LF = window.__LF;
    if (!LF) throw new Error('no debug interface on this page');
    return { registry: LF.registry(), build: LF.build };
  });
  await first.context.close();
  let rooms = (registry.room || []).filter((/** @type {string} */ id) => !id.startsWith('zz_')).sort();
  if (only) rooms = rooms.filter((/** @type {string} */ id) => only.includes(id));
  if (!rooms.length) fail('no rooms to sweep');
  for (const id of rooms) {
    if (!idOk(id)) fail('bad room id ' + id);
    const row = /** @type {SweepRow} */ ({
      id,
      errors: /** @type {string[]} */ ([]),
      missing: /** @type {string[]} */ ([]),
      problems: /** @type {string[]} */ ([]),
    });
    const file = path.join(ROOT, 'src/world/rooms', id + '.js');
    try {
      const definition = (await import(pathToFileURL(file).href + '?t=' + Date.now())).default;
      row.objects = parseRoom(definition).objects.length;
      row.size = definition.w + 'x' + definition.h;
      row.region = definition.region;
      row.name = definition.name;
    } catch {
      row.objects = null;
    }
    const opened = await openPage(browser, html, PAGE);
    try {
      await opened.page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 15000 });
      row.started = await opened.page.evaluate((room) => {
        const LF = window.__LF;
        if (!LF) throw new Error('no debug interface on this page');
        if (!LF.newGame || !LF.grant) throw new Error('the game commands are not in this build');
        LF.manual(true);
        const started = LF.newGame({ seed: 11, room });
        LF.grant({ relics: 'all', god: true, heal: true });
        return started;
      }, id);
      const result = await opened.page.evaluate(playRoom, STEPS);
      Object.assign(row, result, { end: await opened.page.evaluate(roomEnd) });
      await opened.page.locator('#game').screenshot({ path: path.join(outDir, 'rooms', id + '.png') });
      Object.assign(
        row,
        await opened.page.evaluate(() => {
          const LF = window.__LF;
          if (!LF) throw new Error('no debug interface on this page');
          return {
            errors: LF.errors.map(
              (/** @type {{ type: string, msg: string }} */ error) => error.type + ': ' + error.msg,
            ),
            missing: LF.missing.slice(),
          };
        }),
      );
    } catch (error) {
      row.problems.push('sweep failed: ' + ((error && /** @type {Error} */ (error).message) || error));
    }
    // Chromium's own advice about the pixel read-back of this tool's timing is not the game's problem.
    for (const problem of opened.rec.problems) {
      if (!/Multiple readback operations using getImageData/.test(problem)) row.problems.push(problem);
    }
    await opened.context.close();
    rows.push(row);
    const bad = row.errors.length + row.missing.length + row.problems.length;
    if (bad) code = 1;
    console.log(
      'sweep: ' +
        id +
        (row.play !== undefined
          ? ' play ' +
            row.play +
            ' steps, step avg ' +
            twoPlaces(row.step.sum / Math.max(1, row.play)) +
            ' max ' +
            twoPlaces(row.step.max) +
            ', draw avg ' +
            twoPlaces(row.draw.sum / Math.max(1, row.play)) +
            ' max ' +
            twoPlaces(row.draw.max) +
            ' ms'
          : '') +
        (bad
          ? '  errors ' + row.errors.length + ' missing ' + row.missing.length + ' problems ' + row.problems.length
          : ''),
    );
  }
  // ---- the table
  const lines = [];
  lines.push('# ' + TITLE + ': room sweep');
  lines.push('');
  lines.push(
    'Written by `tools/sweep.mjs` on ' +
      new Date().toISOString().slice(0, 16).replace('T', ' ') +
      ' UTC. Build `' +
      build +
      '` in `' +
      path.relative(ROOT, path.dirname(path.dirname(html))) +
      '`, Playwright ' +
      version +
      ', headless Chromium.',
  );
  lines.push('');
  lines.push(
    'Each room: a new page, a new game started in the room (seed 11, default spawn), all three relics, the hero cannot die, ' +
      STEPS +
      ' steps of play (' +
      STEPS / 60 +
      ' s of game time). A cutscene the room starts is skipped and named; it does not count as play. Every step and every draw is timed on its own with `performance.now()`; one pixel is read back after each draw so that Chromium paints the frame then and there (without it the browser paints in bursts and every 20th to 40th frame takes 150 to 900 ms, which is the measuring loop and not the game). "Max after 30" leaves out the first half second, when sprites are painted for the first time. The machine is shared and the canvas is drawn in software, so these are numbers, not a verdict on a Mac.',
  );
  lines.push('');
  lines.push(
    'Counts: objects is the number in the room file (its `objects` list and the layout characters that stand for an object, as `parseRoom` reads them); enemies is alive at the end (peak in brackets); particles, lights and shots are the peak over the run.',
  );
  lines.push('');
  lines.push(
    '| Room | Size | Objects | Enemies | Particles | Lights | Shots | Step avg ms | Step max ms | Draw avg ms | Draw max ms | Draw max after 30 | Step+draw avg | Step+draw max after 30 | Frames over 16.7 ms | Errors | Missing | Notes |',
  );
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  const total = { errors: 0, missing: 0, problems: 0 };
  for (const row of rows) {
    if (row.play === undefined) {
      lines.push('| ' + row.id + ' | | | | | | | | | | | | | | | | | not run: ' + row.problems.join('; ') + ' |');
      total.problems++;
      continue;
    }
    const played = Math.max(1, row.play),
      notes = [];
    if (row.play < STEPS) {
      notes.push('only ' + row.play + ' steps of play in ' + row.total + ' (ended in mode ' + row.end.mode + ')');
    }
    if (row.scenes.length) notes.push('cutscene skipped: ' + row.scenes.join(', '));
    if (row.talks) notes.push('dialogue advanced ' + row.talks + ' times');
    if (row.end.boss) notes.push('boss: ' + row.end.boss);
    if (row.end.room && row.end.room.id !== row.id) {
      notes.push('the hero left for ' + row.end.room.id + ' during the run (the picture is of that room)');
    }
    if (row.problems.length) notes.push('page: ' + row.problems.join('; '));
    total.errors += row.errors.length;
    total.missing += row.missing.length;
    total.problems += row.problems.length;
    lines.push(
      '| ' +
        [
          row.id,
          row.size,
          row.objects,
          row.end.enemies + ' (' + row.peak.enemies + ')',
          row.peak.particles,
          row.peak.lights,
          row.peak.projectiles,
          twoPlaces(row.step.sum / played),
          twoPlaces(row.step.max),
          twoPlaces(row.draw.sum / played),
          twoPlaces(row.draw.max),
          twoPlaces(row.draw.max30),
          twoPlaces((row.step.sum + row.draw.sum) / played),
          twoPlaces(row.both.max30),
          row.both.over16,
          row.errors.length,
          row.missing.length,
          notes.join('; '),
        ].join(' | ') +
        ' |',
    );
  }
  const ran = rows.filter((row) => row.play !== undefined);
  const averageAll =
    ran.reduce((sum, row) => sum + (row.step.sum + row.draw.sum) / Math.max(1, row.play), 0) / Math.max(1, ran.length);
  const worst = ran
    .slice()
    .sort(
      (left, right) =>
        (right.step.sum + right.draw.sum) / Math.max(1, right.play) -
        (left.step.sum + left.draw.sum) / Math.max(1, left.play),
    )
    .slice(0, 3);
  const worstMax = ran
    .slice()
    .sort((left, right) => right.both.max30 - left.both.max30)
    .slice(0, 3);
  lines.push('');
  lines.push('## Headline');
  lines.push('');
  lines.push(
    '- Rooms swept: ' +
      ran.length +
      ' of ' +
      rows.length +
      '. Errors: ' +
      total.errors +
      '. Missing ids: ' +
      total.missing +
      '. Page problems: ' +
      total.problems +
      '.',
  );
  lines.push(
    '- Step plus draw, average over all rooms: ' +
      twoPlaces(averageAll) +
      ' ms. Slowest on average: ' +
      worst.map((row) => row.id + ' ' + twoPlaces((row.step.sum + row.draw.sum) / Math.max(1, row.play))).join(', ') +
      ' ms.',
  );
  lines.push(
    '- Slowest single frame after the first half second: ' +
      worstMax.map((row) => row.id + ' ' + twoPlaces(row.both.max30)).join(', ') +
      ' ms.',
  );
  lines.push('');
  for (const row of rows) {
    if (!row.errors.length && !row.missing.length) continue;
    lines.push('### ' + row.id);
    lines.push('');
    for (const error of row.errors) lines.push('- error: ' + error.replace(/\|/g, '/').slice(0, 400));
    if (row.missing.length) lines.push('- missing: ' + row.missing.join(', '));
    lines.push('');
  }
  fs.writeFileSync(path.join(outDir, 'sweep.md'), lines.join('\n') + '\n');
  fs.writeFileSync(path.join(outDir, 'sweep.json'), JSON.stringify(rows, null, 1) + '\n');
  console.log(
    'sweep: ' +
      ran.length +
      ' room(s), ' +
      total.errors +
      ' error(s), ' +
      total.missing +
      ' missing, ' +
      total.problems +
      ' page problem(s) -> ' +
      path.relative(ROOT, path.join(outDir, 'sweep.md')),
  );
} finally {
  await browser.close();
}
process.exit(code);
