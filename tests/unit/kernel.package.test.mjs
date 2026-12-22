// The package check's own test. ARCHITECTURE 6, stage `package`.
// A staged release folder is made by hand in the system temp folder. As made it passes; each change
// below must fail, with a line that names the file. Sound bytes come from the stub maker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { silentMp3 } from '../../tools/lib/mp3.mjs';
import { sha256hex, ROOT } from '../../tools/lib/util.mjs';
import { RELEASE_PAGE } from '../../tools/lib/product.mjs';

const TOOL = path.join(ROOT, 'tools/check-package.mjs');
const FILES = [RELEASE_PAGE, 'release/music/title.mp3', 'release/music/hollow.mp3', 'release/voice/zz_line_01.mp3'];

/** @param {string} dir a folder to put a made-up release in */
function stage(dir) {
  fs.mkdirSync(path.join(dir, 'release/music'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'release/voice'));
  fs.writeFileSync(path.join(dir, FILES[0]), '<!doctype html><title>made-up page</title>\n');
  fs.writeFileSync(path.join(dir, FILES[1]), silentMp3(1));
  fs.writeFileSync(path.join(dir, FILES[2]), silentMp3(2));
  fs.writeFileSync(path.join(dir, FILES[3]), silentMp3(1));
  fs.writeFileSync(
    path.join(dir, 'release.sha256'),
    FILES.map((file) => sha256hex(fs.readFileSync(path.join(dir, file))) + '  ' + file).join('\n') + '\n',
  );
  fs.writeFileSync(path.join(dir, 'BUILD.txt'), 'made-up build\n'); // the build writes this beside release/, not in it
}
/**
 * @param {string} dir the build folder
 * @returns {{ code: number | null, out: string, err: string }} the check's exit code and output
 */
function check(dir) {
  const result = spawnSync(process.execPath, [TOOL, '--build', dir], { encoding: 'utf8' });
  return { code: result.status, out: result.stdout, err: result.stderr };
}
const add1 = (/** @type {string} */ file) => fs.appendFileSync(file, Buffer.from([0]));
/**
 * What a staged folder holds: each entry's path, as the disk reports its name, with the SHA-256 of a file's bytes.
 * @param {string} dir the build folder
 * @returns {string[]} one line per entry, sorted
 */
function holdings(dir) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .map((entry) => {
      const full = path.join(entry.parentPath, entry.name);
      const name = path.relative(dir, full).split(path.sep).join('/');
      return entry.isFile() ? name + ' ' + sha256hex(fs.readFileSync(full)) : name + '/';
    })
    .sort();
}

// [what, change(dir), a line the check must print]
/** @type {[string, (dir: string) => void, string][]} */
const CHANGES = [
  ['an extra file', (dir) => fs.writeFileSync(path.join(dir, 'release/notes.txt'), 'x'), 'unexpected file: notes.txt'],
  [
    'an extra folder',
    (dir) => {
      fs.mkdirSync(path.join(dir, 'release/extra'));
      fs.writeFileSync(path.join(dir, 'release/extra/a.mp3'), silentMp3(1));
    },
    'unexpected folder: extra',
  ],
  [
    'a folder inside music/',
    (dir) => fs.mkdirSync(path.join(dir, 'release/music/more')),
    'unexpected folder: music/more',
  ],
  [
    'a track with an id that is not on the list',
    (dir) => fs.writeFileSync(path.join(dir, 'release/music/zz_other.mp3'), silentMp3(1)),
    'music file with an unlisted id: music/zz_other.mp3',
  ],
  [
    'a link',
    (dir) => fs.symlinkSync(path.join(dir, FILES[1]), path.join(dir, 'release/music/ending.mp3')),
    'symbolic link: music/ending.mp3',
  ],
  [
    'a link in place of a listed track',
    (dir) => {
      fs.copyFileSync(path.join(dir, FILES[2]), path.join(dir, 'kept.mp3'));
      fs.rmSync(path.join(dir, FILES[2]));
      fs.symlinkSync(path.join(dir, 'kept.mp3'), path.join(dir, FILES[2]));
    },
    'symbolic link: music/hollow.mp3',
  ],
  ['.DS_Store', (dir) => fs.writeFileSync(path.join(dir, 'release/.DS_Store'), 'x'), 'unexpected file: .DS_Store'],
  [
    '.DS_Store inside music/',
    (dir) => fs.writeFileSync(path.join(dir, 'release/music/.DS_Store'), 'x'),
    'unexpected file: music/.DS_Store',
  ],
  [
    'one byte added to the page',
    (dir) => add1(path.join(dir, FILES[0])),
    'does not match release.sha256: ' + RELEASE_PAGE,
  ],
  [
    'one byte added to a track',
    (dir) => add1(path.join(dir, FILES[1])),
    'does not match release.sha256: release/music/title.mp3',
  ],
  [
    'one byte added to a voice line',
    (dir) => add1(path.join(dir, FILES[3])),
    'does not match release.sha256: release/voice/zz_line_01.mp3',
  ],
  [
    'a listed track removed',
    (dir) => fs.rmSync(path.join(dir, FILES[2])),
    'listed in release.sha256 but missing: release/music/hollow.mp3',
  ],
  [
    'a real track id that the hash list does not hold',
    (dir) => fs.writeFileSync(path.join(dir, 'release/music/ending.mp3'), silentMp3(1)),
    'not listed in release.sha256: release/music/ending.mp3',
  ],
  // A real track id that the staged folder does not hold in small letters: on a disk that does not tell capitals from
  // small letters (macOS's default), writing Title.mp3 beside title.mp3 would only write into title.mp3.
  [
    'a name in capitals',
    (dir) => fs.writeFileSync(path.join(dir, 'release/music/Ending.mp3'), silentMp3(1)),
    'unexpected file: music/Ending.mp3',
  ],
  [
    'a second page',
    (dir) => fs.writeFileSync(path.join(dir, 'release/index.html'), 'x'),
    'unexpected file: index.html',
  ],
  [
    'a voice name with a space',
    (dir) => fs.writeFileSync(path.join(dir, 'release/voice/a b.mp3'), silentMp3(1)),
    'unexpected file: voice/a b.mp3',
  ],
  ['the page removed', (dir) => fs.rmSync(path.join(dir, FILES[0])), path.posix.basename(RELEASE_PAGE) + ' is missing'],
  ['the hash list removed', (dir) => fs.rmSync(path.join(dir, 'release.sha256')), 'release.sha256 is missing'],
];

test('package check: a clean staged folder passes, and each of 18 changes fails with a line that names it', (context) => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-test-'));
  context.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const clean = path.join(temporary, 'clean');
  stage(clean);
  const passed = check(clean);
  assert.equal(passed.code, 0, passed.err);
  assert.match(passed.out, /check-package: 4 file\(s\) under release\/, 0 problem\(s\)/);
  assert.equal(passed.err, '');
  let count = 0;
  for (const [what, change, line] of CHANGES) {
    const dir = path.join(temporary, 'c' + count++);
    stage(dir);
    assert.equal(check(dir).code, 0, what + ': the fresh copy must pass first');
    const before = holdings(dir);
    change(dir);
    // A change the disk turns into no change (a name that differs only in capitals, on a disk that does not tell them
    // apart) would test nothing: each change must change what the folder holds, on every system.
    assert.notDeepEqual(holdings(dir), before, what + ': the change must change the folder');
    const result = check(dir);
    assert.equal(result.code, 1, what + ' must fail');
    assert.ok(
      result.err.split('\n').includes('package: ' + line),
      what + ': expected "' + line + '" in:\n' + result.err,
    );
  }
  assert.equal(count, 18);
  // Run from another working folder, and with no release/ folder at all.
  assert.equal(spawnSync(process.execPath, [TOOL, '--build', clean], { encoding: 'utf8', cwd: temporary }).status, 0);
  const none = path.join(temporary, 'none');
  fs.mkdirSync(none);
  const result = check(none);
  assert.notEqual(result.code, 0);
  assert.match(result.err, /does not exist/);
  assert.notEqual(spawnSync(process.execPath, [TOOL], { encoding: 'utf8' }).status, 0, 'no folder given');
});
