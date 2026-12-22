// The shared helpers of the "one way" list (ARCHITECTURE 3.4 and 6, docs/STANDARDS.md 9): the clamps in the core
// math module (clamp, clampedNumber, clampAxis), the command-line reader of the tools, and the size budget; and the
// helpers that were written out more than once (easeToward and smoothstep for the bosses' art, isRecord and
// isObjectLike for checking values).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ESLint } from 'eslint';
import { ROOT } from '../../tools/lib/util.mjs';
import { clamp, clampedNumber, clampAxis, easeToward, smoothstep, VIEW_SLACK } from '../../src/core/mathx.js';
import { isRecord, isObjectLike } from '../../src/core/const.js';
import { parseCommandLine } from '../../tools/lib/cli.mjs';
import { SIZE_BUDGET } from '../../tools/lib/size-budget.mjs';

test('clamp keeps a value inside its range and leaves one inside it alone', () => {
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(13, 0, 10), 10);
  assert.equal(clamp(4.5, 0, 10), 4.5);
  assert.equal(clamp(0, 0, 10), 0);
  assert.equal(clamp(10, 0, 10), 10);
  assert.equal(clamp(-0.25, -1, -0.5), -0.5, 'negative ranges');
});

test('easeToward closes rate * dt of the gap each frame and lands on the target once that reaches 1', () => {
  assert.equal(easeToward(0, 10, 2, 0.25), 5, 'half the gap');
  assert.equal(easeToward(10, 0, 2, 0.25), 5, 'downward too');
  assert.equal(easeToward(3, 10, 4, 0.25), 10, 'a step of 1 lands on the target');
  assert.equal(easeToward(3, 10, 30, 0.5), 10, 'a larger step does not overshoot');
  assert.equal(easeToward(3, 10, 5, 0), 3, 'no time, no change');
});

test('smoothstep is 3t^2 - 2t^3 on 0..1 and held at 0 and 1 outside it', () => {
  assert.equal(smoothstep(-2), 0);
  assert.equal(smoothstep(0), 0);
  assert.equal(smoothstep(0.5), 0.5);
  assert.equal(smoothstep(0.25), 0.15625);
  assert.equal(smoothstep(1), 1);
  assert.equal(smoothstep(7), 1);
});

test('isRecord takes an object whose fields can be read by name; isObjectLike takes any object', () => {
  for (const value of [{}, { name: 'x' }, Object.create(null), new Map()]) {
    assert.equal(isRecord(value), true);
    assert.equal(isObjectLike(value), true);
  }
  assert.equal(isRecord([]), false, 'an array is not a record');
  assert.equal(isObjectLike([]), true, 'but it is an object');
  for (const value of [null, undefined, 0, 'text', true, () => 1]) {
    assert.equal(isRecord(value), false);
    assert.equal(isObjectLike(value), false);
  }
});

test('clampedNumber clamps a number and gives the fallback for anything that is not one, NaN included', () => {
  assert.equal(clampedNumber(-3, 7, 0, 10), 0, 'below the range');
  assert.equal(clampedNumber(4.5, 7, 0, 10), 4.5, 'inside it');
  assert.equal(clampedNumber(0, 7, 0, 10), 0, 'on its low edge');
  assert.equal(clampedNumber(10, 7, 0, 10), 10, 'on its high edge');
  assert.equal(clampedNumber(13, 7, 0, 10), 10, 'above it');
  assert.equal(clampedNumber(Infinity, 7, 0, 10), 10, 'Infinity is a number: the top');
  assert.equal(clampedNumber(-Infinity, 7, 0, 10), 0, '-Infinity is a number: the bottom');
  assert.equal(clampedNumber(NaN, 7, 0, 10), 7, 'NaN is not');
  assert.equal(clampedNumber('5', 7, 0, 10), 7, 'nor is a string');
  assert.equal(clampedNumber(undefined, 7, 0, 10), 7, 'nor is undefined');
  assert.equal(clampedNumber(null, 7, 0, 10), 7, 'nor is null');
  assert.equal(clampedNumber(NaN, 20, 0, 10), 20, 'the fallback is given as it is, not clamped');
});

test('the lint refuses a hand-written clamp, in either order and either argument, and nothing else', async () => {
  const eslint = new ESLint({ cwd: ROOT });
  const refused = async (/** @type {string} */ code) => {
    const [result] = await eslint.lintText(code + '\n', { filePath: path.join(ROOT, 'src/core/clamp-probe.js') });
    return result.messages.filter((message) => message.ruleId === 'no-restricted-syntax').length;
  };
  assert.equal(await refused('export const a = (v) => Math.min(Math.max(v, 0), 1);'), 1, 'min over max');
  assert.equal(await refused('export const a = (v) => Math.max(0, Math.min(1, v));'), 1, 'max over min');
  assert.equal(await refused('export const a = (w, h) => Math.max(0, Math.min(w, h) / 2);'), 0, 'not a clamp');
  assert.equal(await refused('export const a = (v, w) => Math.min(Math.min(v, w), 1);'), 0, 'two of a kind');
});

test('clampAxis keeps the view inside a large room and centers it in a room no larger than the view and the slack', () => {
  const view = 960;
  assert.equal(VIEW_SLACK, 40);
  // A room that just fits (view + slack) is centered, wherever the camera wants to go.
  for (const want of [-500, 0, 300, 2000]) {
    assert.equal(clampAxis(want, view + VIEW_SLACK, view), (view + VIEW_SLACK) / 2);
  }
  assert.equal(clampAxis(100, 600, view), 300, 'a room smaller than the view is centered too');
  // One pixel more and it scrolls, never past an edge.
  const room = view + VIEW_SLACK + 1;
  assert.equal(clampAxis(0, room, view), view / 2, 'left edge');
  assert.equal(clampAxis(room, room, view), room - view / 2, 'right edge');
  assert.equal(clampAxis(500, 2000, view), 500, 'inside: unchanged');
});

test('parseCommandLine reads string and boolean flags with their defaults', () => {
  const spec = /** @type {const} */ ({
    options: {
      build: { type: 'string' },
      write: { type: 'boolean', default: false },
      only: { type: 'string', default: '' },
    },
  });
  assert.deepEqual(parseCommandLine(['--build', 'out/x', '--write'], spec), {
    values: { build: 'out/x', write: true, only: '' },
    positionals: [],
  });
  assert.deepEqual(parseCommandLine(['--build=out/y'], spec).values, { build: 'out/y', write: false, only: '' });
  assert.deepEqual(
    parseCommandLine([], spec).values,
    { write: false, only: '' },
    'a string flag without a default is simply absent',
  );
});

test('parseCommandLine refuses what the tool does not take, naming the flag', () => {
  const spec = /** @type {const} */ ({ options: { build: { type: 'string' }, write: { type: 'boolean' } } });
  assert.throws(() => parseCommandLine(['--bogus'], spec), /--bogus/);
  assert.throws(() => parseCommandLine(['--build'], spec), /--build/, 'a string flag needs its value');
  assert.throws(() => parseCommandLine(['--write=yes'], spec), /--write/, 'a boolean flag takes no value');
  assert.throws(() => parseCommandLine(['loose'], spec), /loose/, 'bare arguments only when the tool says so');
  assert.deepEqual(parseCommandLine(['loose'], { ...spec, allowPositionals: true }).positionals, ['loose']);
});

test('readCommandLine ends a tool with the reason and its usage line, exit code 1, and no stack trace', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-unit-'));
  try {
    const script = path.join(dir, 'tool.mjs');
    const cli = pathToFileURL(path.join(ROOT, 'tools/lib/cli.mjs')).href;
    fs.writeFileSync(
      script,
      "import { readCommandLine } from '" +
        cli +
        "';\nreadCommandLine({ usage: 'tool --build <folder>', options: { build: { type: 'string' } } });\nconsole.log('read');\n",
    );
    const bad = spawnSync(process.execPath, [script, '--bogus'], { encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /--bogus/);
    assert.match(bad.stderr, /Usage: tool --build <folder>/);
    assert.ok(!/\n\s+at /.test(bad.stderr), 'no stack trace: ' + bad.stderr);
    const good = spawnSync(process.execPath, [script, '--build', 'out/x'], { encoding: 'utf8' });
    assert.equal(good.status, 0, good.stderr);
    assert.equal(good.stdout, 'read\n');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the size budget is one frozen set of byte limits, in a sensible order', () => {
  assert.ok(Object.isFrozen(SIZE_BUDGET));
  assert.deepEqual(Object.keys(SIZE_BUDGET).sort(), ['debugFail', 'releaseFail', 'releaseWarn']);
  for (const budget of Object.values(SIZE_BUDGET)) assert.ok(Number.isInteger(budget) && budget > 0);
  assert.ok(SIZE_BUDGET.releaseWarn < SIZE_BUDGET.releaseFail && SIZE_BUDGET.releaseFail < SIZE_BUDGET.debugFail);
});

// Until the build and the size report read SIZE_BUDGET, their own copies must not drift from it.
test('the size limits still written in the build and the size report are the same numbers', () => {
  for (const file of ['tools/build.mjs', 'tools/size-report.mjs']) {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    if (text.includes('SIZE_BUDGET')) continue; // moved over: nothing to compare
    for (const [name, budget] of Object.entries(SIZE_BUDGET)) {
      assert.match(text, new RegExp('\\b' + name + ': ' + budget + '\\b'), file + ' ' + name);
    }
  }
});
