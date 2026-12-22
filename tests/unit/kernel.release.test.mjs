// The release tool's own test. ARCHITECTURE 6, "Releases".
// The real tools/release.mjs is copied into a made-up project in the system temp folder, beside stand-ins for the
// gate, the build and the two scans. Each stand-in writes down how it was called and exits as the test tells it.
// So the test sees the order of the steps, and that nothing is written to releases/ unless every step passed.
// No release of the real project is made here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, sha256hex } from '../../tools/lib/util.mjs';

// The build stand-in copies every assets/music/*.mp3 and assets/voice/*.mp3 beside the page, as the real build does
// (with --no-music, the voice only), and lists what it wrote in release.sha256, all but one stray file. The gate stand-in
// changes the file named in change-during-gate, if there is one, as a take changed while the gate runs.
const STAND_IN = `import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const me = path.basename(fileURLToPath(import.meta.url)), argv = process.argv.slice(2);
fs.appendFileSync(path.join(root, 'calls.log'), me + ' ' + argv.join(' ') + '\\n');
const change = path.join(root, 'change-during-gate');
if (me === 'test.mjs' && fs.existsSync(change)) fs.writeFileSync(path.join(root, fs.readFileSync(change, 'utf8')), 'changed');
if (me === 'build.mjs') {
  const out = path.join(root, argv[argv.indexOf('--out') + 1]);
  fs.mkdirSync(path.join(out, 'release'), { recursive: true });
  fs.mkdirSync(path.join(out, 'debug'), { recursive: true });
  fs.writeFileSync(path.join(out, 'release/made-up.html'), 'made-up page');
  for (const folder of argv.includes('--no-music') ? ['voice'] : ['music', 'voice']) {
    const from = path.join(root, 'assets', folder);
    for (const name of fs.existsSync(from) ? fs.readdirSync(from) : []) {
      if (!name.endsWith('.mp3')) continue;
      fs.mkdirSync(path.join(out, 'release', folder), { recursive: true });
      fs.copyFileSync(path.join(from, name), path.join(out, 'release', folder, name));
    }
  }
  const listed = fs.readdirSync(path.join(out, 'release'), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(out, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort()
    .map((file) => crypto.createHash('sha256').update(fs.readFileSync(path.join(out, file))).digest('hex') + '  ' + file);
  fs.writeFileSync(path.join(out, 'release/unlisted.txt'), 'not in the hash list');
  fs.writeFileSync(path.join(out, 'debug/made-up-debug.html'), 'made-up debug page');
  fs.writeFileSync(path.join(out, 'release.sha256'), listed.join('\\n') + '\\n');
  fs.writeFileSync(path.join(out, 'BUILD.txt'), 'Made Up 9.9.9\\nnode x\\n');
}
process.exit(fs.existsSync(path.join(root, 'fail-' + me)) ? 1 : 0);
`;
const TOOLS = ['test.mjs', 'build.mjs', 'check-package.mjs', 'check-forbidden.mjs'];
// A stand-in for git, first on PATH: it answers from files in the project (git-head, git-status with
// entries one per line, turned into the NUL-separated form), writes down every call, and changes nothing.
// No git-head file: it answers as git does outside a repository.
const FAKE_GIT = `#!/usr/bin/env node
const fs = require('node:fs'), path = require('node:path');
const argv = process.argv.slice(2), cwd = process.cwd();
fs.appendFileSync(path.join(cwd, 'git.log'), argv.join(' ') + '\\n');
const head = path.join(cwd, 'git-head');
if (!fs.existsSync(head)) { process.stderr.write('fatal: not a git repository\\n'); process.exit(128); }
if (argv[0] === 'rev-parse' && argv[1] === 'HEAD') { process.stdout.write(fs.readFileSync(head, 'utf8')); process.exit(0); }
if (argv[0] === 'status' && argv.includes('--porcelain') && argv.includes('-z')) {
  const f = path.join(cwd, 'git-status'), lines = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\\n').filter(Boolean) : [];
  process.stdout.write(lines.map((l) => l + '\\0').join('')); process.exit(0);
}
process.stderr.write('stand-in git: not expected: ' + argv.join(' ') + '\\n'); process.exit(2);
`;
const COMMIT = '0123456789abcdef0123456789abcdef01234567';
/** @type {string | null} the folder of the stand-in git, once made */
let binDir = null;
/**
 * Makes the stand-in git, once per test folder.
 * @param {string} temporary the test folder
 * @returns {string} the folder that holds it
 */
function fakeGitBin(temporary) {
  if (binDir && binDir.startsWith(temporary + path.sep)) return binDir; // one per test folder
  binDir = path.join(temporary, 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  fs.writeFileSync(path.join(binDir, 'git'), FAKE_GIT.replace('#!/usr/bin/env node', '#!' + process.execPath), {
    mode: 0o755,
  });
  return binDir;
}

/**
 * A made-up project with the release tool and stand-ins for the tools it runs.
 * @param {string} temporary the test folder
 * @param {string} name the project's folder name
 * @returns {string} the project's folder
 */
function project(temporary, name) {
  const dir = path.join(temporary, name);
  fs.mkdirSync(path.join(dir, 'tools/lib'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'tools/release.mjs'), path.join(dir, 'tools/release.mjs'));
  for (const file of ['util.mjs', 'cli.mjs', 'manifest.mjs', 'product.mjs']) {
    fs.copyFileSync(path.join(ROOT, 'tools/lib', file), path.join(dir, 'tools/lib', file));
  }
  for (const tool of TOOLS) fs.writeFileSync(path.join(dir, 'tools', tool), STAND_IN);
  fs.mkdirSync(path.join(dir, 'assets/music'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'assets/music/title.mp3'), 'made-up sound'); // a track no manifest pins
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'made-up', version: '9.9.9', type: 'module' }),
  );
  fs.writeFileSync(path.join(dir, 'git-head'), COMMIT + '\n'); // a clean checkout at COMMIT
  fakeGitBin(temporary);
  return dir;
}
/**
 * Runs the release tool in a project, with the stand-in git first on the PATH.
 * @param {string} dir the project
 * @param {string[]} [extra] more arguments
 * @returns {{ code: number | null, out: string, err: string, calls: string[] }} its exit code, its output and the
 *   tools it ran
 */
function release(dir, extra = []) {
  const environment = Object.assign({}, process.env, { PATH: binDir + path.delimiter + process.env.PATH });
  const result = spawnSync(process.execPath, [path.join(dir, 'tools/release.mjs')].concat(extra), {
    encoding: 'utf8',
    cwd: dir,
    env: environment,
  });
  const log = path.join(dir, 'calls.log');
  return {
    code: result.status,
    out: result.stdout,
    err: result.stderr,
    calls: fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : [],
  };
}
const tree = (/** @type {string} */ dir) =>
  fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();

test('release tool: the gate, the build, the package check and the scan run in that order, on the staged folder, before anything is copied', (context) => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-test-'));
  context.after(() => fs.rmSync(temporary, { recursive: true, force: true }));

  // A space in the project's path, as a checkout's path may have: the tool and the stand-ins find their folders.
  const dir = project(temporary, 'good project');
  const result = release(dir);
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 4);
  assert.equal(result.calls[0], 'test.mjs --strict', 'the whole gate, strict, with all content');
  const match = result.calls[1].match(/^build\.mjs --out (out\/release-9\.9\.9-[A-Za-z0-9]{6}) --content all$/);
  assert.ok(match, 'the build goes to a fresh folder under out/: ' + result.calls[1]);
  assert.equal(result.calls[2], 'check-package.mjs --build ' + match[1], 'the package check reads the staged folder');
  assert.equal(
    result.calls[3],
    'check-forbidden.mjs --build ' + match[1] + ' --content all',
    'the scan reads the staged folder',
  );
  // Only what the hash list names is copied: no debug file, no file the list does not hold.
  assert.deepEqual(tree(path.join(dir, 'releases')), [
    '9.9.9/BUILD.txt',
    '9.9.9/MANIFEST.sha256',
    '9.9.9/release.sha256',
    '9.9.9/release/made-up.html',
    '9.9.9/release/music/title.mp3',
  ]);
  assert.equal(fs.readFileSync(path.join(dir, 'releases/9.9.9/release/made-up.html'), 'utf8'), 'made-up page');

  // A released build is never overwritten, and that is known before any step runs.
  const again = release(dir);
  assert.equal(again.code, 1);
  assert.match(again.err, /releases\/9\.9\.9 exists/);
  assert.equal(again.calls.length, 4, 'no tool ran a second time');

  // Each step that fails stops the release: the later steps do not run and releases/ is not made.
  /** @type {[string, number, RegExp][]} the tool that fails, the steps run by then, the message */
  const stops = [
    ['test.mjs', 1, /the gate did not pass/],
    ['build.mjs', 2, /the build failed/],
    ['check-package.mjs', 3, /the package check failed on out\/release-9\.9\.9-/],
    ['check-forbidden.mjs', 4, /the forbidden-content check failed on out\/release-9\.9\.9-/],
  ];
  for (const [tool, ran, why] of stops) {
    const projectDir = project(temporary, 'stop-' + tool);
    fs.writeFileSync(path.join(projectDir, 'fail-' + tool), '');
    const first = release(projectDir);
    assert.equal(first.code, 1, tool + ' failing must stop the release');
    assert.match(first.err, why);
    assert.equal(first.calls.length, ran, tool + ': later steps must not run: ' + first.calls.join(' | '));
    assert.ok(!fs.existsSync(path.join(projectDir, 'releases')), tool + ': nothing may be written to releases/');
    // Put right, the same project releases; the folder of the failed attempt is not used again.
    fs.rmSync(path.join(projectDir, 'fail-' + tool));
    const second = release(projectDir);
    assert.equal(second.code, 0, second.err);
    const stages = fs.existsSync(path.join(projectDir, 'out')) ? fs.readdirSync(path.join(projectDir, 'out')) : [];
    assert.equal(stages.length, ran >= 2 ? 2 : 1, 'a fresh folder for every attempt');
  }

  // --no-music reaches the build and nothing else.
  const noMusicProject = project(temporary, 'nomusic');
  const noMusic = release(noMusicProject, ['--no-music']);
  assert.equal(noMusic.code, 0, noMusic.err);
  assert.match(noMusic.calls[1], / --content all --no-music$/);
  assert.equal(noMusic.calls[0], 'test.mjs --strict');
});

// A release names its commit and is never cut from uncommitted work on what goes into it.
test('release tool: records the commit; refuses any change git status lists, wherever it is', (context) => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-test-'));
  context.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const gitCalls = (/** @type {string} */ dir) => fs.readFileSync(path.join(dir, 'git.log'), 'utf8').trim().split('\n');

  // A clean checkout (git status lists nothing; ignored folders such as out/ are never listed).
  const cleanProject = project(temporary, 'clean');
  const result = release(cleanProject);
  assert.equal(result.code, 0, result.err);
  const build = fs.readFileSync(path.join(cleanProject, 'releases/9.9.9/BUILD.txt'), 'utf8').split('\n');
  assert.equal(build[0], 'Made Up 9.9.9');
  assert.match(build[1], /^released \d{4}-\d{2}-\d{2}$/);
  assert.equal(build[2], 'commit ' + COMMIT, 'the commit is in BUILD.txt');
  assert.match(
    fs.readFileSync(path.join(cleanProject, 'releases/9.9.9/MANIFEST.sha256'), 'utf8'),
    / {2}BUILD\.txt\n/,
    'and BUILD.txt is in the manifest',
  );
  assert.match(result.out, new RegExp('from commit ' + COMMIT));
  // Read-only git only, asked before the gate and again before the copy.
  for (const call of gitCalls(cleanProject)) {
    assert.match(call, /^(rev-parse HEAD|status --porcelain -z --untracked-files=all)$/, call);
  }
  assert.equal(gitCalls(cleanProject).length, 4);

  // Each of these alone refuses the release before the gate runs, and nothing is written. The configs, the docs and
  // the notes count as much as the sources: a release cut with a weakened lint config would not be what was checked.
  const dirty = [
    ' M eslint.config.js',
    ' M tsconfig.json',
    '?? knip.jsonc',
    ' M .prettierignore',
    ' M docs/ARCHITECTURE.md',
    '?? notes/plans/x.md',
    ' M README.md',
    'R  docs/new.md\0docs/old.md',
    '?? types/extra.d.ts',
    ' M src/game/save.js',
    '?? src/game/new.js',
    ' M tools/build.mjs',
    'A  tests/unit/x.test.mjs',
    ' D assets/music/title.mp3',
    ' M package.json',
    ' M package-lock.json',
    '?? .npmrc',
    'R  src/a.js\0docs/b.js',
    'R  docs/c.md\0tools/d.mjs',
    'MM tools/lib/util.mjs',
  ];
  dirty.forEach((line, i) => {
    const dir = project(temporary, 'dirty-' + i);
    fs.writeFileSync(path.join(dir, 'git-status'), line.split('\0').join('\n') + '\n');
    const outcome = release(dir);
    assert.equal(outcome.code, 1, JSON.stringify(line) + ' must refuse the release');
    assert.match(outcome.err, /uncommitted changes \(commit them first\)/, line);
    assert.ok(outcome.err.includes(line.split('\0')[0]), line + ': the entry is named');
    assert.deepEqual(outcome.calls, [], line + ': no gate, no build');
    assert.ok(
      !fs.existsSync(path.join(dir, 'releases')) && !fs.existsSync(path.join(dir, 'out')),
      line + ': nothing written',
    );
  });

  // Not a git checkout, or HEAD not a commit: refused, nothing run.
  for (const [name, head] of /** @type {[string, string | null][]} */ ([
    ['nogit', null],
    ['badhead', 'not-a-commit\n'],
  ])) {
    const dir = project(temporary, name);
    if (head === null) fs.rmSync(path.join(dir, 'git-head'));
    else fs.writeFileSync(path.join(dir, 'git-head'), head);
    const outcome = release(dir);
    assert.equal(outcome.code, 1, name);
    assert.match(outcome.err, /release refused: .*git/, name);
    assert.deepEqual(outcome.calls, [], name);
  }
});

/**
 * Pins takes in a made-up project: each take in assets/<folder>/, and a MANIFEST.sha256 there that lists them.
 * @param {string} dir the project
 * @param {string} folder `music` or `voice`
 * @param {Record<string, string>} takes the bytes of each take, by file name
 * @returns {string} the manifest's text
 */
function pin(dir, folder, takes) {
  fs.mkdirSync(path.join(dir, 'assets', folder), { recursive: true });
  let text = '';
  for (const [name, bytes] of Object.entries(takes)) {
    fs.writeFileSync(path.join(dir, 'assets', folder, name), bytes);
    text += sha256hex(Buffer.from(bytes)) + '  ' + name + '\n';
  }
  fs.writeFileSync(path.join(dir, 'assets', folder, 'MANIFEST.sha256'), text);
  return text;
}
const VOICE = { 'v_one.mp3': 'first line', 'v_two.mp3': 'second line' };
/**
 * The lines the release adds to BUILD.txt after the date and the commit.
 * @param {string} dir the project
 * @returns {string[]} the music line and the voice line
 */
const pinnedLines = (dir) =>
  fs.readFileSync(path.join(dir, 'releases/9.9.9/BUILD.txt'), 'utf8').split('\n').slice(3, 5);

test('release tool: a sound folder with a MANIFEST.sha256 ships exactly the takes it pins; BUILD.txt records each set', (context) => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-test-'));
  context.after(() => fs.rmSync(temporary, { recursive: true, force: true }));

  // One helper pins both folders. A file that is not an MP3 is not a take: the build leaves it.
  const dir = project(temporary, 'pinned');
  const music = pin(dir, 'music', { 'title.mp3': 'made-up sound' });
  const voice = pin(dir, 'voice', VOICE);
  fs.writeFileSync(path.join(dir, 'assets/voice/notes.txt'), 'not a take');
  const result = release(dir);
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(pinnedLines(dir), [
    'music set: 1 take pinned by assets/music/MANIFEST.sha256, sha256 ' + sha256hex(Buffer.from(music)),
    'voice set: 2 takes pinned by assets/voice/MANIFEST.sha256, sha256 ' + sha256hex(Buffer.from(voice)),
  ]);
  assert.deepEqual(tree(path.join(dir, 'releases/9.9.9/release')), [
    'made-up.html',
    'music/title.mp3',
    'voice/v_one.mp3',
    'voice/v_two.mp3',
  ]);
  assert.equal(fs.readFileSync(path.join(dir, 'releases/9.9.9/release/voice/v_two.mp3'), 'utf8'), 'second line');

  // No manifest: nothing is pinned, and BUILD.txt says so.
  const noManifest = project(temporary, 'no-manifest');
  assert.equal(release(noManifest).code, 0);
  assert.deepEqual(pinnedLines(noManifest), [
    'music set: not pinned, no assets/music/MANIFEST.sha256',
    'voice set: not pinned, no assets/voice/MANIFEST.sha256',
  ]);

  // --no-music leaves out the music only: its set is not checked (a pinned track is missing here), and the pinned
  // voice set is checked and ships, as for the public release, which holds no music.
  const noMusicProject = project(temporary, 'pinned-nomusic');
  pin(noMusicProject, 'music', { 'title.mp3': 'made-up sound', 'hollow.mp3': 'another track' });
  fs.rmSync(path.join(noMusicProject, 'assets/music/hollow.mp3'));
  pin(noMusicProject, 'voice', VOICE);
  const noMusic = release(noMusicProject, ['--no-music']);
  assert.equal(noMusic.code, 0, noMusic.err);
  assert.match(noMusic.out, /, no music \(--no-music\)\)/);
  assert.deepEqual(pinnedLines(noMusicProject), ['music set: left out by --no-music', pinnedLines(dir)[1]]);
  assert.deepEqual(tree(path.join(noMusicProject, 'releases/9.9.9/release')), [
    'made-up.html',
    'voice/v_one.mp3',
    'voice/v_two.mp3',
  ]);
});

test('release tool: refuses a take that is missing, differs or is not pinned, before the gate and in the build', (context) => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-test-'));
  context.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const take = (/** @type {string} */ dir, /** @type {string} */ file) => path.join(dir, 'assets', file);

  // Each refuses the release before the gate: nothing runs and nothing is written.
  /**
   * What is wrong, how it is made, the line that names it, and the release's arguments.
   * @type {[string, (dir: string) => void, RegExp, string[]?][]}
   */
  const refused = [
    ['a pinned take is missing', (dir) => fs.rmSync(take(dir, 'voice/v_two.mp3')), /^ {2}v_two\.mp3 is missing$/m],
    [
      'a pinned take is missing, with --no-music too',
      (dir) => fs.rmSync(take(dir, 'voice/v_one.mp3')),
      /^ {2}v_one\.mp3 is missing$/m,
      ['--no-music'],
    ],
    [
      'a pinned take differs',
      (dir) => fs.writeFileSync(take(dir, 'voice/v_two.mp3'), 'another take'),
      /^ {2}v_two\.mp3 does not match$/m,
    ],
    [
      'an MP3 the manifest does not list',
      (dir) => fs.writeFileSync(take(dir, 'voice/v_three.mp3'), 'a third line'),
      /^ {2}v_three\.mp3 is not listed$/m,
    ],
    [
      'a manifest line that cannot be read',
      (dir) => fs.appendFileSync(take(dir, 'voice/MANIFEST.sha256'), 'not a hash  v_three.mp3\n'),
      /^ {2}bad manifest line: not a hash {2}v_three\.mp3$/m,
    ],
    [
      'a listed file that is not a take of the folder',
      (dir) => fs.appendFileSync(take(dir, 'voice/MANIFEST.sha256'), '0'.repeat(64) + '  more/v_one.mp3\n'),
      /^ {2}more\/v_one\.mp3 is not a take of this folder$/m,
    ],
    [
      'a pinned music track is missing (the same check)',
      (dir) => {
        pin(dir, 'music', { 'title.mp3': 'made-up sound', 'hollow.mp3': 'another track' });
        fs.rmSync(take(dir, 'music/hollow.mp3'));
      },
      /^release refused: assets\/music\/ does not hold exactly the takes assets\/music\/MANIFEST\.sha256 pins:\n {2}hollow\.mp3 is missing$/m,
    ],
  ];
  refused.forEach(([what, make, line, extra], i) => {
    const dir = project(temporary, 'refused-' + i);
    pin(dir, 'voice', VOICE);
    make(dir);
    const outcome = release(dir, extra);
    assert.equal(outcome.code, 1, what + ' must refuse the release');
    assert.match(outcome.err, /^release refused: assets\/(music|voice)\/ does not hold exactly the takes/m, what);
    assert.match(outcome.err, line, what);
    assert.deepEqual(outcome.calls, [], what + ': no gate, no build');
    assert.ok(
      !fs.existsSync(path.join(dir, 'releases')) && !fs.existsSync(path.join(dir, 'out')),
      what + ': nothing written',
    );
  });

  // A take that changes while the gate runs is caught in the build's copy, before anything is copied.
  const changed = project(temporary, 'changed-during-gate');
  pin(changed, 'voice', VOICE);
  fs.writeFileSync(path.join(changed, 'change-during-gate'), 'assets/voice/v_one.mp3');
  const outcome = release(changed);
  assert.equal(outcome.code, 1);
  assert.match(
    outcome.err,
    /^release refused: out\/release-9\.9\.9-[A-Za-z0-9]{6}\/release\/voice\/ does not hold exactly the takes assets\/voice\/MANIFEST\.sha256 pins:\n {2}v_one\.mp3 does not match\nA take in assets\/voice\/ changed while the gate and the build ran\.$/m,
  );
  assert.equal(outcome.calls.length, 4, 'the gate, the build and both scans ran');
  assert.ok(!fs.existsSync(path.join(changed, 'releases')), 'nothing written to releases/');
});
