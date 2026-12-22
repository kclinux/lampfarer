#!/usr/bin/env node
// Cuts a release (ARCHITECTURE 6, "Releases"). Usage: npm run release [-- --no-music]
// Runs the whole gate (--strict), builds the release with all content into a fresh folder under out/, runs the
// package check and the forbidden-content scan on that folder, and only then copies it into releases/<BUILD>/.
// Refuses if that folder exists, so a released build is never overwritten. Writes only inside releases/ (and
// its build folder under out/).
// A release is cut from committed work only. Before the gate, and again just before the copy, the tool
// asks git (read-only: `rev-parse HEAD`, `status --porcelain`) and refuses when any file git tracks is changed, or
// any file it would track is new: every entry `git status --porcelain` lists, wherever it is (a weakened lint config
// counts as much as a changed source file). Ignored files (out/, node_modules/) are not listed. The commit is
// written into the release's BUILD.txt.
// The sound takes are not in git, so a manifest pins them: a sound folder that holds a MANIFEST.sha256 must hold
// exactly the takes it lists, checked before the gate and again on the build's copy. BUILD.txt records each set.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, readJson, sha256hex, walk, posix, fail } from './lib/util.mjs';
import { readCommandLine } from './lib/cli.mjs';
import { checkPinnedSounds, readManifest } from './lib/manifest.mjs';
import { RELEASE_PAGE } from './lib/product.mjs';

const { values: args } = readCommandLine({
  usage: 'npm run release [-- --no-music]',
  options: { 'no-music': { type: 'boolean', default: false } },
});
const version = String(/** @type {{ version?: unknown }} */ (readJson(path.join(ROOT, 'package.json'))).version);
if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) fail('package.json version must be digits and dots');
const dest = path.join(ROOT, 'releases', version);
if (fs.existsSync(dest)) {
  fail(
    'releases/' + version + ' exists. A released build is never overwritten: change "version" in package.json first.',
  );
}

/**
 * What the release is cut from. Read-only git calls only.
 * @param {string[]} argv the git arguments
 * @returns {string} what git printed; the process ends when the call fails
 */
function git(argv) {
  const result = spawnSync('git', argv, { cwd: ROOT, encoding: 'utf8' });
  if (result.error || result.status !== 0) {
    fail(
      'release refused: "git ' +
        argv.join(' ') +
        '" did not work here (' +
        (result.error
          ? result.error.message
          : String(result.stderr || '')
              .trim()
              .split('\n')[0] || 'exit ' + result.status) +
        '). A release is cut from a git checkout.',
    );
  }
  return result.stdout;
}
/**
 * Every entry of `git status --porcelain -z` (https://git-scm.com/docs/git-status#_porcelain_format_version_1):
 * "XY path", NUL-separated; a rename or copy adds its old path as the next entry, which is shown with it.
 * @param {string} porcelainZ what git printed
 * @returns {string[]} one line per changed or untracked file
 */
function uncommitted(porcelainZ) {
  const parts = porcelainZ.split('\0'),
    hit = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.length < 4) continue;
    hit.push(part[0] === 'R' || part[0] === 'C' ? part + ' (from ' + (parts[++i] || '') + ')' : part);
  }
  return hit;
}
function committedState() {
  const commit = git(['rev-parse', 'HEAD']).trim();
  if (!/^[0-9a-f]{40}$/.test(commit)) {
    fail('release refused: git rev-parse HEAD gave "' + commit.slice(0, 60) + '", not a commit');
  }
  const dirty = uncommitted(git(['status', '--porcelain', '-z', '--untracked-files=all']));
  if (dirty.length) {
    fail('release refused: uncommitted changes (commit them first):\n  ' + dirty.join('\n  '));
  }
  return commit;
}
const commit = committedState();

// The takes the release ships. A sound folder with a manifest (assets/music/MANIFEST.sha256,
// assets/voice/MANIFEST.sha256) must hold exactly the takes it lists: each one present with the same bytes, and no
// MP3 it does not list, as the build copies every one. --no-music leaves out the music only, so the music set is not
// checked then; the voice set always is, as the page credits the narration it carries.
const noMusic = args['no-music'];
/**
 * Refuses the release unless each sound folder whose manifest exists holds exactly the takes it pins.
 * @param {(subfolder: string) => string} folderOf where the takes of `music` or `voice` are
 * @param {(subfolder: string) => string} hint what to do about a refusal
 * @returns {string[]} one BUILD.txt line per sound folder: the set it pins
 */
function checkPinned(folderOf, hint) {
  /** @type {string[]} */
  const notes = [];
  for (const subfolder of ['music', 'voice']) {
    const manifest = 'assets/' + subfolder + '/MANIFEST.sha256';
    if (noMusic && subfolder === 'music') notes.push('music set: left out by --no-music');
    else if (!fs.existsSync(path.join(ROOT, manifest))) notes.push(subfolder + ' set: not pinned, no ' + manifest);
    else {
      const folder = folderOf(subfolder),
        pinned = checkPinnedSounds(folder, path.join(ROOT, manifest));
      if (pinned.problems.length) {
        fail(
          'release refused: ' +
            posix(path.relative(ROOT, folder)) +
            '/ does not hold exactly the takes ' +
            manifest +
            ' pins:\n  ' +
            pinned.problems.join('\n  ') +
            '\n' +
            hint(subfolder),
        );
      }
      notes.push(
        subfolder +
          ' set: ' +
          pinned.count +
          (pinned.count === 1 ? ' take' : ' takes') +
          ' pinned by ' +
          manifest +
          ', sha256 ' +
          pinned.sha256,
      );
    }
  }
  return notes;
}
const pinnedSets = checkPinned(
  (subfolder) => path.join(ROOT, 'assets', subfolder),
  (subfolder) =>
    'Put the pinned takes in assets/' +
    subfolder +
    '/ and no other MP3, or change the manifest and commit it' +
    (subfolder === 'music' ? ', or release without music (--no-music, recorded in BUILD.txt).' : '.'),
);

// The gate comes first, on this tree, with all content: no release is cut from a tree that fails it.
/**
 * Runs a tool with this Node, its output shown.
 * @param {string[]} cmd the script and its arguments
 * @returns {boolean} true when it exited with 0
 */
const tool = (cmd) => spawnSync(process.execPath, cmd, { cwd: ROOT, stdio: 'inherit' }).status === 0;
if (!tool(['tools/test.mjs', '--strict'])) fail('release refused: the gate did not pass (npm test -- --strict)');

// A fresh folder for every attempt, so nothing an earlier attempt left behind can ride along. The debug file is
// built too, only because the built-file scan below reads both; nothing under debug/ is copied.
fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
const stage = fs.mkdtempSync(path.join(ROOT, 'out', 'release-' + version + '-'));
const stageRelativePath = posix(path.relative(ROOT, stage));
if (!tool(['tools/build.mjs', '--out', stageRelativePath, '--content', 'all'].concat(noMusic ? ['--no-music'] : []))) {
  fail('release refused: the build failed');
}
// The gate scanned its own build. These two scan the very bytes about to be published: the allowed-file list and
// the hash list (stage `package`), then the built files and every sound file's bytes (S12, S13).
if (!tool(['tools/check-package.mjs', '--build', stageRelativePath])) {
  fail('release refused: the package check failed on ' + stageRelativePath);
}
if (!tool(['tools/check-forbidden.mjs', '--build', stageRelativePath, '--content', 'all'])) {
  fail('release refused: the forbidden-content check failed on ' + stageRelativePath);
}
// The build's copy must be the pinned set too, as the takes are not in git: one changed while the gate ran would not
// be caught by the check above.
checkPinned(
  (subfolder) => path.join(stage, 'release', subfolder),
  (subfolder) => 'A take in assets/' + subfolder + '/ changed while the gate and the build ran.',
);

// Nothing may have changed while the gate and the build ran.
if (committedState() !== commit) {
  fail('release refused: HEAD moved while the release was being built (was ' + commit + ')');
}
fs.mkdirSync(path.join(ROOT, 'releases'), { recursive: true });
fs.mkdirSync(dest); // fails if someone made it meanwhile
/** @param {string} relativePath a file of the staged build, copied into the release folder */
const copy = (relativePath) => {
  const to = path.join(dest, relativePath);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(stage, relativePath), to);
};
// Only what release.sha256 lists is copied, so a stray file in the build folder cannot ride along.
for (const entry of readManifest(path.join(stage, 'release.sha256'))) {
  if (!entry.relativePath.startsWith('release/')) fail('release refused: release.sha256 lists ' + entry.relativePath);
  copy(entry.relativePath);
}
copy('release.sha256');
const now = new Date();
/**
 * A date part in two digits.
 * @param {number} value the number
 * @returns {string} it, with a leading zero below 10
 */
const two = (value) => String(value).padStart(2, '0');
const date = now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate());
const lines = fs.readFileSync(path.join(stage, 'BUILD.txt'), 'utf8').split('\n');
lines.splice(1, 0, 'released ' + date, 'commit ' + commit, ...pinnedSets);
fs.writeFileSync(path.join(dest, 'BUILD.txt'), lines.join('\n'));
const out = [];
for (const file of walk(dest)) {
  const relativePath = posix(path.relative(dest, file));
  if (relativePath === 'MANIFEST.sha256') continue;
  out.push(sha256hex(fs.readFileSync(file)) + '  ' + relativePath);
}
fs.writeFileSync(path.join(dest, 'MANIFEST.sha256'), out.join('\n') + '\n');
console.log(
  'release: wrote releases/' +
    version +
    '/ (' +
    out.length +
    ' files' +
    (noMusic ? ', no music (--no-music)' : '') +
    ') from commit ' +
    commit,
);
console.log(
  'release: ' +
    path.posix.basename(RELEASE_PAGE) +
    ' sha256 ' +
    sha256hex(fs.readFileSync(path.join(dest, RELEASE_PAGE))),
);
