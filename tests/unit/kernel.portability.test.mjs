// The gate runs the same on every system and Node version the README supports (Linux and macOS, Node 22 or newer):
// no file path is made from a URL's text, the unit stage asks for the test report it reads, and the story stage
// shows the story checker's own line and puts its module hooks in place without a deprecated call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { ESLint } from 'eslint';
import { ROOT } from '../../tools/lib/util.mjs';
import { UNIT_TEST_ARGUMENTS, readTapRun, unitResult, buildLine, summaryLine } from '../../tools/lib/gate-lines.mjs';

test("the lint refuses a file path made from a URL's text, in every code folder, and nothing else", async () => {
  const eslint = new ESLint({ cwd: ROOT });
  /** @type {(code: string, file: string) => Promise<number>} */
  const refused = async (code, file) => {
    const [result] = await eslint.lintText(code + '\n', { filePath: path.join(ROOT, file) });
    return result.messages.filter(
      (message) => message.ruleId === 'no-restricted-syntax' && message.message.includes('fileURLToPath'),
    ).length;
  };
  const wrong = [
    "import path from 'node:path';\nexport const folder = path.dirname(new URL(import.meta.url).pathname);",
    "export const folder = new URL('../..', import.meta.url).pathname;",
    'export const file = decodeURIComponent(new URL(import.meta.url).pathname);',
    "export const file = import.meta.url.replace('file://', '');",
    'export const file = import.meta.url.slice(7);',
  ];
  const right = [
    "import { fileURLToPath } from 'node:url';\nexport const file = fileURLToPath(import.meta.url);",
    "import { fileURLToPath } from 'node:url';\nexport const root = fileURLToPath(new URL('../..', import.meta.url));",
    "export const address = new URL('data.json', import.meta.url).href;",
    'export const here = import.meta.url;',
  ];
  // A unit test, an end-to-end scenario, a tool, a data folder of the game (its own block), the game, and a config
  // file at the root.
  const files = [
    'tests/unit/url-probe.test.mjs',
    'tests/e2e/url-probe.mjs',
    'tools/url-probe.mjs',
    'src/world/rooms/url-probe.js',
    'src/core/url-probe.js',
    'url-probe.config.js',
  ];
  for (const file of files) {
    for (const code of wrong) assert.equal(await refused(code, file), 1, file + ': ' + code);
    for (const code of right) assert.equal(await refused(code, file), 0, file + ': ' + code);
  }
});

test('the unit stage asks for the TAP report it reads, and reads its counts and failures on this Node', (context) => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-test-'));
  context.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const header = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n";
  fs.writeFileSync(path.join(temporary, 'a.test.mjs'), header + "test('made-up passing test', () => {});\n");
  fs.writeFileSync(
    path.join(temporary, 'b.test.mjs'),
    header + "test('made-up failing test', () => assert.equal(1, 2, 'made-up message'));\n",
  );
  // A test run inside this one would report to it, not as text, if it saw the runner's own variable.
  const environment = Object.assign({}, process.env);
  delete environment.NODE_TEST_CONTEXT;
  const result = spawnSync(
    process.execPath,
    [...UNIT_TEST_ARGUMENTS, path.join(temporary, 'a.test.mjs'), path.join(temporary, 'b.test.mjs')],
    { cwd: ROOT, env: environment, encoding: 'utf8' },
  );
  assert.equal(result.status, 1, 'one test failed');
  const report = readTapRun(result.stdout + result.stderr);
  assert.equal(report.passed, 1);
  assert.equal(report.failed, 1);
  assert.match(report.failing[0], /^not ok \d+ - made-up failing test$/);
  assert.ok(
    report.failing.some((line) => line.includes('made-up message')),
    'the failure is told: ' + report.failing.join('\n'),
  );
  assert.ok(!report.failing.some((line) => /duration_ms|^\s*---|^\s*\.\.\.$/.test(line)), 'without the YAML markers');
  // The gate runs the unit tests with these arguments.
  const gate = fs.readFileSync(path.join(ROOT, 'tools/test.mjs'), 'utf8');
  assert.match(gate, /run\(\[\.\.\.UNIT_TEST_ARGUMENTS, \.\.\.files\]/);
  // A skipped test and a test left to do are read from the closing lines of this Node's report too.
  fs.writeFileSync(
    path.join(temporary, 'c.test.mjs'),
    header +
      "test('made-up skipped test', { skip: 'made up' }, () => {});\n" +
      "test('made-up test left to do', { todo: 'made up' }, () => {});\n",
  );
  const marked = spawnSync(process.execPath, [...UNIT_TEST_ARGUMENTS, path.join(temporary, 'c.test.mjs')], {
    cwd: ROOT,
    env: environment,
    encoding: 'utf8',
  });
  const markedReport = readTapRun(marked.stdout + marked.stderr);
  assert.deepEqual([markedReport.skipped, markedReport.todo], [1, 1], 'one skipped, one to-do');
});

test('readTapRun gives no count for a report that is not TAP, so the gate cannot show a pass it did not read', () => {
  const spec = '✔ made-up passing test (0.5ms)\nℹ tests 1\nℹ pass 1\nℹ fail 0\n';
  assert.deepEqual(readTapRun(spec), { passed: null, failed: null, skipped: null, todo: null, failing: [] });
  const tap =
    '# made-up diagnostic\n# pass 7\n# skipped 3\nok 1 - x\n1..1\n# tests 1\n# pass 1\n# fail 0\n# skipped 0\n# todo 0\n';
  assert.deepEqual(
    readTapRun(tap),
    { passed: 1, failed: 0, skipped: 0, todo: 0, failing: [] },
    'the closing lines, not a diagnostic',
  );
});

test('the unit stage prints its skips and to-dos, and a gate over all content fails on either', () => {
  const report = (/** @type {number} */ skipped, /** @type {number} */ todo) => ({
    passed: 10,
    failed: 0,
    skipped,
    todo,
    failing: [],
  });
  assert.deepEqual(unitResult(report(0, 0), true, 3, true), [
    true,
    '3 file(s), 10 passed, 0 failed, 0 skipped, 0 to-do',
  ]);
  for (const [skipped, todo] of [
    [1, 0],
    [0, 1],
  ]) {
    const [pass, line] = unitResult(report(skipped, todo), true, 3, true);
    assert.equal(pass, false, skipped + ' skipped and ' + todo + ' to-do fail a gate over all content');
    assert.match(line, new RegExp(skipped + ' skipped, ' + todo + ' to-do; a gate over all content runs every test$'));
    assert.deepEqual(
      unitResult(report(skipped, todo), true, 3, false),
      [true, '3 file(s), 10 passed, 0 failed, ' + skipped + ' skipped, ' + todo + ' to-do'],
      'a gate over some content sets prints them and passes',
    );
  }
  assert.equal(unitResult({ ...report(0, 0), todo: null }, true, 3, false)[0], false, 'an unread count is not a pass');
  assert.equal(unitResult({ ...report(0, 0), failed: 1 }, false, 3, false)[0], false, 'a failure fails');
  const gate = fs.readFileSync(path.join(ROOT, 'tools/test.mjs'), 'utf8');
  assert.match(gate, /return unitResult\(report, result\.ok, files\.length, all\);/);
});

test("the build stage's line gives the two page sizes and the release page's SHA-256", () => {
  const page = Buffer.from('<!doctype html><title>made up</title>\n');
  assert.equal(
    buildLine(page, 1234),
    'two builds, byte for byte equal; the same HTML with a track present (' +
      page.length +
      ' and 1234 bytes; release page SHA-256 ' +
      createHash('sha256').update(page).digest('hex') +
      ')',
  );
  assert.match(buildLine(page, 1), /SHA-256 [0-9a-f]{64}\)$/);
  const gate = fs.readFileSync(path.join(ROOT, 'tools/test.mjs'), 'utf8');
  assert.match(gate, /buildLine\(fs\.readFileSync\(path\.join\(buildA, names\[0\]\)\)/);
});

test("the story stage shows the checker's own line, not a warning Node printed after it", () => {
  const warned =
    'validate-story: 1 dialogues. 0 error(s), 0 warning(s).\n' +
    '(node:1) [DEP0000] DeprecationWarning: made-up warning\n' +
    '(Use `node --trace-deprecation ...` to show where the warning was created)\n';
  assert.equal(summaryLine(warned, 'validate-story:'), 'validate-story: 1 dialogues. 0 error(s), 0 warning(s).');
  assert.equal(summaryLine('Error: made-up crash\n', 'validate-story:'), 'Error: made-up crash', 'a crash is shown');
  assert.equal(summaryLine('', 'validate-story:'), '');
  const gate = fs.readFileSync(path.join(ROOT, 'tools/test.mjs'), 'utf8');
  assert.match(gate, /summaryLine\(result\.out, 'validate-story:'\)/);
});

test('the story checker puts its hooks in place with no warning, and the same through the older module.register', () => {
  const run = (/** @type {string[]} */ preload) =>
    spawnSync(process.execPath, [...preload, 'tools/validate-story.mjs', '--quiet'], { cwd: ROOT, encoding: 'utf8' });
  const current = run([]);
  assert.equal(current.status, 0, current.stdout + current.stderr);
  assert.equal(current.stderr, '', 'nothing on stderr: no deprecation or other warning');
  const line = current.stdout.trim().split('\n').pop() || '';
  assert.match(line, /^validate-story: \d+ dialogues, .* 0 error\(s\), \d+ warning\(s\)\.$/);
  // A Node 22 before 22.15.0 has no module.registerHooks: the checker falls back to module.register (deprecated in
  // Node 26, hence --no-deprecation here) and reads the same story data.
  const older = run([
    '--no-deprecation',
    '--import',
    'data:text/javascript,' + encodeURIComponent("import m from 'node:module'; delete m.registerHooks;"),
  ]);
  assert.equal(older.status, 0, older.stdout + older.stderr);
  assert.equal(older.stdout.trim().split('\n').pop(), line, 'the same summary through module.register');
});
