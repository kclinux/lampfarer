#!/usr/bin/env node
// The gate's `golden` stage (ARCHITECTURE 6). The behavior baseline for refactoring: the scripted scenarios
// of tests/golden/scenarios.mjs run in the debug build, with a hash of the whole game state every EVERY steps and the
// whole state at the end, compared with tests/golden/<scenario>.trace.json. A change that does not change what the
// game does leaves every trace equal. The first difference is printed with its step and the part of the state.
// Usage: node tools/trace.mjs --build <folder> [--only name,name] [--write]
// --write records the traces anew. Re-baselining is a deliberate act: its own commit, with the reason in the message.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, safeOut, fail, readJson, sha256hex } from './lib/util.mjs';
import { readCommandLine } from './lib/cli.mjs';
import { loadPlaywright, openPage } from './lib/browser.mjs';
import { decode } from './lib/solver/search.mjs';
import { SET_NAMES, voiceIds } from './lib/content-list.mjs';
import { DEBUG_PAGE } from './lib/product.mjs';
import { TRACK_IDS } from '../src/core/const.js';
import { EVERY, CLOCK_AT, SCENARIOS } from '../tests/golden/scenarios.mjs';

const GOLDEN = path.join(ROOT, 'tests/golden');
const SOLUTIONS = path.join(ROOT, 'tests/solutions');
const READY_MS = 15000; // the page must report ready within this time
const SHOW = 160; // characters of a differing value printed

const { values: args } = readCommandLine({
  usage: 'node tools/trace.mjs --build <folder> [--only name,name] [--write]',
  options: { build: { type: 'string' }, only: { type: 'string' }, write: { type: 'boolean', default: false } },
});
if (!args.build) fail('Usage: node tools/trace.mjs --build <folder> [--only name,name] [--write]');
const buildDir = path.resolve(ROOT, args.build);
const html = path.join(buildDir, DEBUG_PAGE);
if (!fs.existsSync(html)) fail('trace: no debug build at ' + html);
assertFullBuild(buildDir);
const names = args.only ? args.only.split(',') : SCENARIOS.map((scenario) => scenario.name);
for (const name of names) {
  if (!SCENARIOS.some((scenario) => scenario.name === name)) {
    fail('trace: no scenario "' + name + '". Scenarios: ' + SCENARIOS.map((scenario) => scenario.name).join(' '));
  }
}

/**
 * The traces are of the whole game: a build of some content sets only would trace another game.
 * @param {string} dir the build folder
 */
function assertFullBuild(dir) {
  let text = '';
  try {
    text = fs.readFileSync(path.join(dir, 'BUILD.txt'), 'utf8');
  } catch (err) {
    fail('trace: ' + dir + ' has no BUILD.txt: ' + /** @type {Error} */ (err).message);
  }
  const match = /^content sets: (.*)$/m.exec(text);
  const have = new Set(match ? match[1].split(',').map((name) => name.trim()) : []);
  const lacking = SET_NAMES.filter((setName) => !have.has(setName));
  if (lacking.length) {
    fail('trace: the build lacks the content sets ' + lacking.join(', ') + '; the golden traces need all content');
  }
}

/**
 * The first stored proof for a room that needs no saved latch, with its actions decoded.
 * @param {string} roomId the room
 * @returns {{ spawn: string, relics: string[], actions: { type: string, dir?: string, x?: number, y?: number }[] }}
 *   where the proof starts, the relics it needs and
 *   its actions as the debug bot takes them
 * @throws {Error} when the room's file holds no such proof
 */
function solution(roomId) {
  const roomProofs = /** @type {import('./solve.mjs').RoomProofs} */ (readJson(path.join(SOLUTIONS, roomId + '.json')));
  const proof = roomProofs.proofs.find((candidate) => candidate.flags.length === 0);
  if (!proof) throw new Error('tests/solutions/' + roomId + '.json has no proof without saved latches');
  return { spawn: proof.spawn, relics: proof.relics, actions: decode(proof.actions) };
}

/** @typedef {import('../tests/golden/scenarios.mjs').GoldenScenario} GoldenScenario */
/**
 * A trace as runScenario makes it: the checkpoints with a hash per part of the state, the whole state at the end, and
 * the errors the game logged.
 * @typedef {{ scenario: string, about: string, every: number,
 *   checkpoints: { frame: number, label: string, fields: Record<string, string> }[], final: unknown,
 *   errors: string[] }} Trace
 */
/**
 * A trace file as it is read back: each checkpoint holds the fields that changed since the one before.
 * @typedef {{ scenario: string, about: string, every: number,
 *   checkpoints: { frame: number, label: string, changed: Record<string, string | null> }[], final: unknown,
 *   errors: string[] }} TraceFile
 */

/**
 * Runs one scenario on a fresh page and returns its trace.
 * @param {import('playwright').Browser} browser a Playwright browser
 * @param {GoldenScenario} scenario one of SCENARIOS
 * @param {string[]} voices the registered narration ids (their files are not in a checkout)
 * @returns {Promise<Trace>} the checkpoints, the whole state at the end and the errors the game logged
 */
async function runScenario(browser, scenario, voices) {
  const opened = await openPage(browser, html, {
    allowMissing: TRACK_IDS,
    allowMissingVoice: voices,
    pausedClockAt: CLOCK_AT,
  });
  try {
    await opened.page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: READY_MS });
    // Chromium may send the page a mousemove of its own at the virtual pointer's place, (0, 0), while the page lays
    // out, at a moment that depends on the machine's load; the game then aims at that point. The recordings were made
    // with that move. Sending the same move here, before the first step, gives the game that pointer every time, and a
    // move of Chromium's own that comes later carries the same place, so it changes nothing.
    await opened.page.mouse.move(0, 0);
    await opened.page.evaluate((every) => {
      const LF = window.__LF;
      if (!LF) throw new Error('no debug interface on this page');
      if (!LF.trace) throw new Error('the game commands are not in this build');
      LF.manual(true);
      return LF.trace.start(every);
    }, EVERY);
    /** @type {import('../tests/golden/scenarios.mjs').GoldenTools} */
    const driver = {
      // The argument reaches the page as JSON, so fn sees it as it was given (Playwright's Unboxed<A> is A here).
      call: (fn, argument) =>
        /** @type {Promise<Awaited<ReturnType<typeof fn>>>} */ (
          opened.page.evaluate(/** @type {(argument: unknown) => unknown} */ (fn), argument)
        ),
      mark: (label) =>
        opened.page.evaluate((markText) => {
          const LF = window.__LF;
          if (!LF) throw new Error('no debug interface on this page');
          if (!LF.trace) throw new Error('the game commands are not in this build');
          return LF.trace.mark(markText);
        }, label),
      solution,
    };
    await scenario.run(driver);
    await driver.mark('end');
    const out = await opened.page.evaluate(() => {
      const LF = window.__LF;
      if (!LF) throw new Error('no debug interface on this page');
      if (!LF.trace) throw new Error('the game commands are not in this build');
      return {
        checkpoints: LF.trace.take(),
        final: LF.trace.state(),
        errors: LF.errors.map((/** @type {{ type: string, msg: string }} */ error) => error.type + ': ' + error.msg),
      };
    });
    if (opened.rec.problems.length) throw new Error('page problems: ' + opened.rec.problems.slice(0, 4).join(' | '));
    return { scenario: scenario.name, about: scenario.about, every: EVERY, ...out };
  } finally {
    await opened.context.close();
  }
}

/**
 * The text of a trace file: a header, one line per checkpoint holding only the fields that changed since the one
 * before (the first holds all), the errors, and the final state with sorted keys.
 * @param {Trace} trace a trace made by runScenario
 * @returns {string} the file's text
 */
function traceText(trace) {
  /** @type {Record<string, string>} */
  let previous = {};
  const lines = trace.checkpoints.map((checkpoint) => {
    /** @type {Record<string, string | null>} */
    const changed = {};
    for (const key of Object.keys(checkpoint.fields).sort()) {
      if (previous[key] !== checkpoint.fields[key]) changed[key] = checkpoint.fields[key];
    }
    for (const key of Object.keys(previous)) if (!(key in checkpoint.fields)) changed[key] = null;
    previous = checkpoint.fields;
    return '  ' + JSON.stringify({ frame: checkpoint.frame, label: checkpoint.label, changed });
  });
  return (
    '{\n "scenario": ' +
    JSON.stringify(trace.scenario) +
    ',\n "about": ' +
    JSON.stringify(trace.about) +
    ',\n "every": ' +
    trace.every +
    ',\n "checkpoints": [\n' +
    lines.join(',\n') +
    '\n ],\n "errors": ' +
    JSON.stringify(trace.errors) +
    ',\n "final": ' +
    JSON.stringify(sorted(trace.final), null, 1).replace(/\n/g, '\n ') +
    '\n}\n'
  );
}

/**
 * A copy of a JSON value with the keys of every object in sorted order.
 * @param {unknown} value a value read from JSON
 * @returns {unknown} the copy
 */
function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, sorted(/** @type {Record<string, unknown>} */ (value)[key])]),
  );
}

/**
 * The checkpoints of a trace file with every field filled in again from the lines before.
 * @param {{ checkpoints: { frame: number, label: string, changed: Record<string, string | null> }[] }} file a trace file
 * @returns {{ frame: number, label: string, fields: Record<string, string> }[]} every checkpoint with all its fields
 */
function expand(file) {
  /** @type {Record<string, string>} */
  let fields = {};
  return file.checkpoints.map((checkpoint) => {
    fields = { ...fields };
    for (const [key, value] of Object.entries(checkpoint.changed)) {
      if (value === null) delete fields[key];
      else fields[key] = value;
    }
    return { frame: checkpoint.frame, label: checkpoint.label, fields };
  });
}

/**
 * The path and both values of the first place two JSON values differ, or null when they are equal.
 * @param {unknown} recorded the recorded value
 * @param {unknown} current the value now
 * @param {string} at the path so far
 * @returns {{ at: string, was: unknown, now: unknown } | null} the first difference
 */
function firstDifference(recorded, current, at) {
  if (recorded === current) return null;
  if (
    recorded === null ||
    current === null ||
    typeof recorded !== 'object' ||
    typeof current !== 'object' ||
    Array.isArray(recorded) !== Array.isArray(current)
  ) {
    return { at, was: recorded, now: current };
  }
  const keys = Array.isArray(recorded)
    ? [...Array(Math.max(recorded.length, /** @type {unknown[]} */ (current).length)).keys()]
    : [...new Set([...Object.keys(recorded), ...Object.keys(current)])].sort();
  for (const key of keys) {
    const difference = firstDifference(
      /** @type {Record<string, unknown>} */ (recorded)[key],
      /** @type {Record<string, unknown>} */ (current)[key],
      at + (Array.isArray(recorded) ? '[' + key + ']' : '.' + key),
    );
    if (difference) return difference;
  }
  return null;
}

/**
 * Compares a trace with its recorded file. Answers the first difference in words, or null.
 * @param {TraceFile} file the recorded trace (parsed)
 * @param {Trace} now the trace just made
 * @returns {string | null} what differs first, or null when nothing does
 */
function compare(file, now) {
  if (file.every !== now.every) {
    return 'the checkpoint spacing changed from ' + file.every + ' to ' + now.every + ' steps';
  }
  const was = expand(file);
  const count = Math.min(was.length, now.checkpoints.length);
  for (let i = 0; i < count; i++) {
    const recordedPoint = was[i],
      currentPoint = now.checkpoints[i];
    const where =
      'checkpoint ' +
      (i + 1) +
      ' (step ' +
      currentPoint.frame +
      (currentPoint.label ? ', "' + currentPoint.label + '"' : '') +
      ')';
    if (recordedPoint.frame !== currentPoint.frame || recordedPoint.label !== currentPoint.label) {
      return (
        where +
        ': recorded at step ' +
        recordedPoint.frame +
        (recordedPoint.label ? ', "' + recordedPoint.label + '"' : '') +
        ' instead'
      );
    }
    const keys = [...new Set([...Object.keys(recordedPoint.fields), ...Object.keys(currentPoint.fields)])].sort();
    const differ = keys.filter((key) => recordedPoint.fields[key] !== currentPoint.fields[key]);
    if (differ.length) return where + ': the state differs in ' + differ.join(', ');
  }
  if (was.length !== now.checkpoints.length) {
    return (
      'the scenario took ' +
      now.checkpoints.length +
      ' checkpoints, the recording ' +
      was.length +
      ' (the first ' +
      count +
      ' are equal)'
    );
  }
  const errors = firstDifference(file.errors, now.errors, 'errors');
  if (errors) return 'the logged errors differ: ' + JSON.stringify(now.errors).slice(0, SHOW);
  const difference = firstDifference(file.final, sorted(now.final), 'final');
  if (difference) {
    return (
      'the final state differs at ' +
      difference.at +
      ': recorded ' +
      JSON.stringify(difference.was).slice(0, SHOW) +
      ', now ' +
      JSON.stringify(difference.now).slice(0, SHOW)
    );
  }
  return null;
}

const { pw: playwright, version } = loadPlaywright();
const voices = await voiceIds();
const browser = await playwright.chromium.launch();
let failed = 0,
  checkpoints = 0;
try {
  for (const scenario of SCENARIOS.filter((entry) => names.includes(entry.name))) {
    const file = path.join(GOLDEN, scenario.name + '.trace.json');
    let trace;
    try {
      trace = await runScenario(browser, scenario, voices);
    } catch (err) {
      failed++;
      console.error(
        'trace: FAIL ' +
          scenario.name +
          ': the scenario did not run through: ' +
          (err && /** @type {Error} */ (err).message),
      );
      continue;
    }
    checkpoints += trace.checkpoints.length;
    if (args.write) {
      const text = traceText(trace);
      fs.writeFileSync(safeOut(file, [GOLDEN]), text);
      console.log(
        'trace: wrote ' +
          path.relative(ROOT, file) +
          ' (' +
          trace.checkpoints.length +
          ' checkpoints, ' +
          text.length +
          ' bytes, sha256 ' +
          sha256hex(Buffer.from(text)).slice(0, 12) +
          ')',
      );
      continue;
    }
    if (!fs.existsSync(file)) {
      failed++;
      console.error('trace: FAIL ' + scenario.name + ': no recorded trace ' + path.relative(ROOT, file));
      continue;
    }
    const difference = compare(/** @type {TraceFile} */ (readJson(file)), trace);
    if (difference) {
      failed++;
      console.error('trace: FAIL ' + scenario.name + ': ' + difference);
    } else console.log('trace: ok   ' + scenario.name + ' (' + trace.checkpoints.length + ' checkpoints)');
  }
} finally {
  await browser.close();
}
console.log(
  'trace: ' +
    names.length +
    ' scenario(s), ' +
    checkpoints +
    ' checkpoints, every ' +
    EVERY +
    ' steps, playwright ' +
    version +
    ', ' +
    failed +
    ' failed',
);
process.exit(failed ? 1 : 0);
