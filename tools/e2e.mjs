#!/usr/bin/env node
// The gate's `e2e` stage (ARCHITECTURE 6): the browser scenarios.
// Usage: node tools/e2e.mjs --build <folder> [--prefix kernel,gameplay] [--partial]
//
// Runs every tests/e2e/<prefix>.*.mjs. A scenario exports `async function run(page, evaluate)`; evaluate(expr)
// evaluates an expression with LF bound to __LF. Every scenario runs offline with the request recorder.
//
// Content: a scenario may export `needs`, the content sets it cannot run without (kernel is always built). The
// build's BUILD.txt (written by tools/build.mjs) says which sets the build holds; a scenario whose sets are missing
// is skipped with the reason, never run to a false failure. No BUILD.txt: all content is assumed.
// --partial: the build holds some content sets only. Without the flag, BUILD.txt decides.
//
// Skips are counted, never shown as passes (docs/STANDARDS.md 6). A scenario reports what did not run by returning
// the value of notRun() or ran() from tests/e2e/lib/scenario.mjs: `{ skipped }` for the whole scenario, or
// `{ skippedParts }` for parts of it. In a build of all content any skip, of a whole scenario or of one part, is a
// failure, since nothing should be missing there.
//
// In a build of all content a scenario also fails if it ends with a `target:` entry in __LF.missing (a cutscene
// pointed at a room object that does not exist; in a partial build that is expected, the object's set may simply be
// absent). The list is read after every evaluate() call as well, because a scenario may reload the page, which
// empties it.
//
// Time: each scenario has a limit, from opening its page to its last check: SCENARIO_LIMIT_S, or its own `limit`
// export (seconds) when it is slow by design. One that runs out of time fails with its name; its page is closed, the
// scenarios after it are counted as not run, and the run stops there, since a hung page can mean a hung browser. Each
// line gives the scenario's time.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, fail } from './lib/util.mjs';
import { readCommandLine, debugPageOf } from './lib/cli.mjs';
import { loadPlaywright, openPage, makeLF, withTimeLimit, TimeLimitError } from './lib/browser.mjs';
import { TRACK_IDS } from '../src/core/const.js';
import { SET_NAMES, voiceIds } from './lib/content-list.mjs';

const USAGE = 'node tools/e2e.mjs --build <folder> [--prefix a,b] [--partial]';
const { values: args } = readCommandLine({
  usage: USAGE,
  options: {
    build: { type: 'string' },
    prefix: { type: 'string' },
    partial: { type: 'boolean', default: false },
  },
});
const BUILD = args.build || fail('Usage: ' + USAGE);
// The most seconds one scenario may take unless it exports its own limit. Measured on the gate's machine on
// 2026-12-20 (a full e2e run of 39 scenarios, 6 min 8 s): the slowest without a limit of its own took 42.9 s
// (audio.sfx.mjs), the next 30.7 s; most take under 10 s. The audio scenarios run on the audio clock, real time, so a
// slower machine adds less than it would to a scenario bound by the processor. 120 s leaves room for that and ends a
// hang long before the CI job's 30 minutes.
const SCENARIO_LIMIT_S = 120;
const html = debugPageOf(BUILD);
/**
 * The content sets the build holds, from the "content sets:" line of its BUILD.txt.
 * @returns {Set<string> | null} the set names, or null when the file or the line is missing (all content assumed)
 */
function buildSets() {
  let text;
  try {
    text = fs.readFileSync(path.join(path.resolve(ROOT, BUILD), 'BUILD.txt'), 'utf8');
  } catch {
    return null;
  }
  const match = /^content sets: (.*)$/m.exec(text);
  return match ? new Set(match[1].split(',').map((name) => name.trim())) : null;
}
const have = buildSets();
const partial = args.partial || (have !== null && SET_NAMES.some((setName) => !have.has(setName)));

/**
 * Why a scenario cannot run in this build, from its `needs` export.
 * @param {unknown} needs the scenario's `needs` export: content set names, or undefined for none
 * @returns {string} the reason to skip, or '' when the build holds every set the scenario needs
 * @throws {Error} when `needs` is not a list of known content set names
 */
function missingContent(needs) {
  if (needs === undefined) return '';
  if (!Array.isArray(needs) || needs.some((setName) => !SET_NAMES.includes(setName))) {
    throw new Error(`its needs export must list content sets (${SET_NAMES.join(', ')})`);
  }
  const lacking = have ? needs.filter((setName) => !have.has(setName)) : [];
  return lacking.length ? `this build lacks the ${lacking.join(', ')} content set(s)` : '';
}

/**
 * A scenario's time limit, from its `limit` export.
 * @param {unknown} limit the scenario's `limit` export: seconds, or undefined for SCENARIO_LIMIT_S
 * @returns {number} the limit in seconds
 * @throws {Error} when `limit` is not a number of seconds above 0
 */
function limitOf(limit) {
  if (limit === undefined) return SCENARIO_LIMIT_S;
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) {
    throw new Error('its limit export must be a number of seconds above 0');
  }
  return limit;
}

const prefixes = args.prefix ? args.prefix.split(',') : null;
const dir = path.join(ROOT, 'tests/e2e');
const files = (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
  .filter((file) => file.endsWith('.mjs') && (!prefixes || prefixes.some((prefix) => file.startsWith(prefix + '.'))))
  .sort();
if (!files.length) {
  console.log('e2e: no scenario files');
  process.exit(0);
}
/**
 * Runs one scenario on its opened page and checks what it left: the request recorder's problems and, in a build of
 * all content, the lost cutscene targets and any skip.
 * @param {{ run?: unknown }} module the scenario's module
 * @param {Awaited<ReturnType<typeof openPage>>} opened its page, context and request recorder
 * @returns {Promise<{ whole: string, parts: number }>} whole: why the whole scenario did not run ('' when it ran);
 *   parts: how many of its parts did not run
 * @throws {Error} when the scenario fails or leaves a problem
 */
async function runScenario(module, opened) {
  await opened.page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 10000 });
  if (typeof module.run !== 'function') throw new Error('the file does not export run(page, evaluate)');
  const evaluate = makeLF(opened.page);
  /** @type {Set<string>} the cutscene targets that were not in their room */
  const lost = new Set();
  const look = async () => {
    const now = await opened.page
      .evaluate(() =>
        window.__LF && Array.isArray(window.__LF.missing)
          ? window.__LF.missing.filter(
              (/** @type {unknown} */ entry) => typeof entry === 'string' && entry.startsWith('target:'),
            )
          : [],
      )
      .catch(() => []);
    for (const entry of now) lost.add(entry);
  };
  /**
   * The evaluator with the check for lost cutscene targets after each call.
   * @param {Parameters<typeof evaluate>[0]} code what evaluate evaluates
   * @param {unknown[]} rest the arguments evaluate passes on
   * @returns {Promise<unknown>} what evaluate gave
   */
  const checked = async (code, ...rest) => {
    const result = await evaluate(code, ...rest);
    await look();
    return result;
  };
  // The third argument: { context, page, rec (the request recorder), base, self }.
  const outcome = await module.run(opened.page, partial ? evaluate : checked, opened);
  if (opened.rec.problems.length) throw new Error(opened.rec.problems.join(' | '));
  if (!partial) {
    await look();
    if (lost.size) {
      throw new Error(`a cutscene pointed at an object that is not in its room: ${[...lost].slice(0, 6).join(', ')}`);
    }
  }
  const whole = outcome && typeof outcome.skipped === 'string' && outcome.skipped ? outcome.skipped : '';
  const parts = outcome && Array.isArray(outcome.skippedParts) ? outcome.skippedParts.length : 0;
  const notRun = whole || (parts ? `${parts} part(s) not run: ${outcome.skippedParts.join(' | ')}` : '');
  if (notRun && !partial) throw new Error(`skipped in a build of all content: ${notRun}`);
  return { whole, parts };
}

const { pw: playwright } = loadPlaywright();
const VOICE_IDS = await voiceIds();
const browser = await playwright.chromium.launch();
let passed = 0;
let skipped = 0;
let skippedParts = 0;
let failed = 0;
let notRunCount = 0;
let stoppedAt = '';
const seconds = (/** @type {number} */ since) => ((performance.now() - since) / 1000).toFixed(1) + ' s';
try {
  for (let index = 0; index < files.length; index++) {
    const file = files[index];
    let module;
    let lacking;
    let limitS;
    try {
      module = await import(pathToFileURL(path.join(dir, file)).href);
      lacking = missingContent(module.needs);
      limitS = limitOf(module.limit);
    } catch (error) {
      failed++;
      console.error(`e2e: FAIL ${file}: ${(error && /** @type {Error} */ (error).message) || error}`);
      continue;
    }
    if (lacking) {
      skipped++;
      console.log(`e2e: skip ${file}: ${lacking}`);
      continue;
    }
    // No MP3s here: the music falls back and the narration is silent; Chromium's own lines for a missing track or a
    // missing narration file of a registered id are expected. Any other missing file is still a failure.
    const opened = await openPage(browser, html, { allowMissing: TRACK_IDS, allowMissingVoice: VOICE_IDS });
    const started = performance.now();
    try {
      const { whole, parts } = await withTimeLimit(runScenario(module, opened), limitS * 1000, file);
      if (whole) {
        skipped++;
        console.log(`e2e: skip ${file}: ${whole}`);
      } else {
        passed++;
        skippedParts += parts;
        console.log(`e2e: ok   ${file} (${seconds(started)}${parts ? `, ${parts} part(s) not run` : ''})`);
      }
    } catch (error) {
      failed++;
      if (error instanceof TimeLimitError) stoppedAt = file;
      console.error(
        `e2e: FAIL ${file} (${seconds(started)}): ${(error && /** @type {Error} */ (error).message) || error}`,
      );
    }
    // Closing the context ends whatever the scenario still runs in its page; a close that hangs stops the run too.
    try {
      await withTimeLimit(opened.context.close(), 10000, 'closing the page of ' + file);
    } catch (error) {
      console.error(`e2e: ${/** @type {Error} */ (error).message}`);
      stoppedAt = stoppedAt || file;
    }
    if (stoppedAt) {
      notRunCount = files.length - index - 1;
      console.error(`e2e: stopped after ${stoppedAt}; ${notRunCount} scenario(s) after it not run`);
      break;
    }
  }
} finally {
  await withTimeLimit(browser.close(), 10000, 'closing the browser').catch((error) =>
    console.error(`e2e: ${/** @type {Error} */ (error).message}`),
  );
}
const stopNote = stoppedAt ? `, ${notRunCount} not run (stopped at ${stoppedAt}: out of time)` : '';
console.log(
  `e2e: ${files.length} scenario(s), ${passed} passed, ${skipped} skipped (${skippedParts} parts), ${failed} failed` +
    stopNote,
);
process.exit(failed ? 1 : 0);
