// The playthrough tools (tools/play.mjs, tools/sweep.mjs, tools/frametime.mjs) and the scenario runner
// (tools/e2e.mjs).
// A tool given an output folder it may not write to says so in one line, with no stack trace, and makes nothing;
// the folder is checked before the build is looked for, so those tests need no build. The last two tests build the
// debug page into a folder of their own under out/ and run a tool on it in the headless browser. The runner's test
// adds one scenario file of its own to tests/e2e/, under a prefix no other file has, and removes that exact file; the
// time limit's test adds two the same way.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from '../../tools/lib/util.mjs';
import { withTimeLimit, TimeLimitError } from '../../tools/lib/browser.mjs';

test('the playthrough tools refuse an output folder outside out/ and dist/ in one line, with no stack trace', () => {
  const bad = path.join(os.tmpdir(), 'lf-nope-ib-' + process.pid);
  const environment = Object.assign({}, process.env);
  delete environment.LF_TMP_OUT;
  const runs = [
    ['tools/play.mjs', '--build', 'out/no-such-build', '--out', bad],
    ['tools/sweep.mjs', '--build', 'out/no-such-build', '--out', bad],
    ['tools/frametime.mjs', '--build', 'out/no-such-build', '--out', bad],
    ['tools/play.mjs', '--build', 'out/no-such-build', '--out', '../' + path.basename(bad)],
    ['tools/sweep.mjs', '--build', 'out/no-such-build', '--out', 'src'],
  ];
  for (const cmd of runs) {
    const result = spawnSync(process.execPath, cmd, { cwd: ROOT, env: environment, encoding: 'utf8' });
    assert.equal(result.status, 1, cmd.join(' '));
    const lines = result.stderr.trim().split('\n');
    assert.equal(lines.length, 1, cmd[0] + ' must print one line, printed:\n' + result.stderr);
    assert.match(lines[0], /Refusing output folder outside out\/, dist\/ or the test folder: /, cmd[0]);
    assert.ok(!/\n\s+at /.test(result.stderr) && !result.stderr.includes('file://'), cmd[0] + ': no stack trace');
  }
  assert.ok(!fs.existsSync(bad), 'nothing was made');
  assert.ok(!fs.existsSync(path.resolve(ROOT, '..', path.basename(bad))), 'nothing was made beside the project');
});

test('the integration tools say what they need when no build is named, in one line', () => {
  for (const tool of ['tools/play.mjs', 'tools/sweep.mjs', 'tools/frametime.mjs']) {
    const result = spawnSync(process.execPath, [tool], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(result.status, 1, tool);
    assert.equal(result.stderr.trim().split('\n').length, 1, tool + ' printed:\n' + result.stderr);
    assert.match(result.stderr, /Usage: node tools\//, tool);
  }
});

// A checkout has no sound files (they are not kept in git), so a build has none beside it; the build here reads an
// empty assets folder, so it has none either where the recordings are in assets/. The page asks for the narration of
// the first relic and the first Warden in slice 1; the browser's own lines for those missing files of registered ids
// are expected, as in e2e, and are not page problems.
/**
 * Builds the debug page, with all content and no sound files, into a new folder under out/ that is removed when the
 * test ends.
 * @param {import('node:test').TestContext} context the test
 * @param {string} name a word for the folder's name
 * @returns {string} the folder, relative to the root
 */
function debugBuild(context, name) {
  const out = path.join(ROOT, 'out');
  fs.mkdirSync(out, { recursive: true });
  const dir = fs.mkdtempSync(path.join(out, name + '-'));
  context.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const relativePath = path.relative(ROOT, dir);
  fs.mkdirSync(path.join(dir, 'no-sound'));
  const argv = ['tools/build.mjs', '--out', relativePath, '--only', 'debug', '--assets', path.join(dir, 'no-sound')];
  const build = spawnSync(process.execPath, argv.concat('--quiet'), { cwd: ROOT, encoding: 'utf8' });
  assert.equal(build.status, 0, build.stderr);
  return relativePath;
}

test('the playthrough runner plays slice 1 of a build with no sound files beside it and reports no page problem', (context) => {
  const buildDir = debugBuild(context, 'play-test');
  assert.ok(!fs.existsSync(path.join(ROOT, buildDir, 'debug', 'voice')), 'no narration files beside the page');
  const result = spawnSync(
    process.execPath,
    ['tools/play.mjs', '--build', buildDir, '--slice', '1', '--out', path.join(buildDir, 'play')],
    { cwd: ROOT, encoding: 'utf8', timeout: 240000 },
  );
  assert.equal(result.status, 0, result.stdout.slice(-2000) + result.stderr);
  assert.match(result.stdout, /1 slice\(s\) played through/);
  assert.doesNotMatch(result.stdout, /page problems|failed request/);
});

test('the scenario runner fails a scenario that skips a part in a build of all content, and counts it with --partial', (context) => {
  const buildDir = debugBuild(context, 'e2e-test');
  const prefix = 'zz-unit-' + process.pid;
  const scenario = path.join(ROOT, 'tests', 'e2e', prefix + '.parts.mjs');
  fs.writeFileSync(
    scenario,
    "export async function run() {\n  return { skipped: null, skippedParts: ['the far room: not in this build'] };\n}\n",
    { flag: 'wx' },
  );
  context.after(() => fs.rmSync(scenario, { force: true }));
  const e2e = (/** @type {string[]} */ ...extra) =>
    spawnSync(process.execPath, ['tools/e2e.mjs', '--build', buildDir, '--prefix', prefix, ...extra], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 120000,
    });
  const full = e2e();
  assert.equal(full.status, 1, full.stdout + full.stderr);
  assert.match(full.stderr, /skipped in a build of all content: 1 part\(s\) not run: the far room: not in this build/);
  const partial = e2e('--partial');
  assert.equal(partial.status, 0, partial.stdout + partial.stderr);
  assert.match(partial.stdout, /1 passed, 0 skipped \(1 parts\), 0 failed/);
});

test('withTimeLimit gives the work, passes its failure on, and names what ran out of time', async () => {
  assert.equal(await withTimeLimit(Promise.resolve(7), 1000, 'quick'), 7);
  await assert.rejects(withTimeLimit(Promise.reject(new Error('broke')), 1000, 'broken'), /^Error: broke$/);
  await assert.rejects(withTimeLimit(new Promise(() => {}), 20, 'kernel.hang.mjs'), (error) => {
    assert.ok(error instanceof TimeLimitError);
    assert.equal(/** @type {Error} */ (error).message, 'kernel.hang.mjs did not finish within 0.02 s');
    return true;
  });
});

test('the scenario runner fails a scenario that runs out of time, names it, and stops the run cleanly', (context) => {
  const buildDir = debugBuild(context, 'e2e-limit');
  const prefix = 'zz-unit-limit-' + process.pid;
  /**
   * Writes one scenario file of this test (a new file, never one that exists) and removes it after the test.
   * @param {string} name the file name after the prefix
   * @param {string} code the file's code
   */
  const scenario = (name, code) => {
    const file = path.join(ROOT, 'tests', 'e2e', `${prefix}.${name}`);
    fs.writeFileSync(file, code, { flag: 'wx' });
    context.after(() => fs.rmSync(file, { force: true }));
  };
  // A limit that is not a number, a page wait that never ends with a limit of its own, and a scenario that would pass.
  scenario('a-bad.mjs', "export const limit = 'soon';\nexport async function run() {}\n");
  scenario(
    'b-hang.mjs',
    'export const limit = 3;\nexport async function run(page) {\n  await page.waitForFunction(() => false, null, { timeout: 0 });\n}\n',
  );
  scenario('c-after.mjs', 'export async function run() {\n  return {};\n}\n');
  const started = Date.now();
  const result = spawnSync(process.execPath, ['tools/e2e.mjs', '--build', buildDir, '--prefix', prefix], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 120000,
  });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.ok(Date.now() - started < 60000, 'the run ends soon after the limit');
  assert.match(
    result.stderr,
    new RegExp(`FAIL ${prefix}.a-bad.mjs: its limit export must be a number of seconds above 0`),
  );
  const hang = `${prefix}.b-hang.mjs`;
  assert.match(result.stderr, new RegExp(`FAIL ${hang} \\(\\d+\\.\\d s\\): ${hang} did not finish within 3 s`));
  assert.match(result.stderr, new RegExp(`stopped after ${hang}; 1 scenario\\(s\\) after it not run`));
  assert.doesNotMatch(result.stdout, /c-after/, 'the scenario after it did not run');
  assert.match(
    result.stdout,
    new RegExp(
      `3 scenario\\(s\\), 0 passed, 0 skipped \\(0 parts\\), 2 failed, 1 not run \\(stopped at ${hang}: out of time\\)`,
    ),
  );
});
