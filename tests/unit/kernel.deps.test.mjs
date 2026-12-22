// The dependency check (tools/check-deps.mjs, gate stage
// `deps`) must fail when it should. It is run here, as the gate runs it, over changed copies of package.json,
// package-lock.json and .npmrc in a temporary folder. The names and the token below are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from '../../tools/lib/util.mjs';

const FILES = ['package.json', 'package-lock.json', '.npmrc'];
const read = (/** @type {string} */ name) => fs.readFileSync(path.join(ROOT, name), 'utf8');

/**
 * The three files a change works on: package.json and the lockfile as JSON.parse gives them, .npmrc as text. A
 * change may set lock or rc to null to leave that file out.
 * @typedef {{ packageJson: ReturnType<typeof JSON.parse>, lock: ReturnType<typeof JSON.parse>, npmrc: string | null }}
 *   Files
 */
/**
 * Runs the dependency check over a copy of the three files with `change(files)` applied.
 * @param {((files: Files) => void) | null} [change] edits the files before the check reads them; null leaves them be
 * @returns {{ status: number | null, out: string }} the check's exit status and its output
 */
function check(change) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-unit-'));
  try {
    const files = {
      packageJson: JSON.parse(read('package.json')),
      lock: JSON.parse(read('package-lock.json')),
      npmrc: read('.npmrc'),
    };
    if (change) change(files);
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(files.packageJson, null, 2) + '\n');
    if (files.lock !== null) {
      fs.writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify(files.lock, null, 2) + '\n');
    }
    if (files.npmrc !== null) fs.writeFileSync(path.join(dir, '.npmrc'), files.npmrc);
    const result = spawnSync(process.execPath, ['tools/check-deps.mjs', '--root', dir], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    return { status: result.status, out: (result.stdout || '') + (result.stderr || '') };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const entry = (/** @type {Files['lock']} */ lock, /** @type {string} */ name) => lock.packages['node_modules/' + name];
/**
 * The lockfile key of esbuild's first platform package.
 * @param {{ packages: object }} lock the lockfile
 * @returns {string} the key
 */
function firstPlatform(lock) {
  const key = Object.keys(lock.packages).find((name) => name.startsWith('node_modules/@esbuild/'));
  assert.ok(key, 'the lockfile lists a platform package of esbuild');
  return key;
}

test('deps check: the three files as they are in the repo pass, read from another folder', () => {
  for (const file of FILES) assert.ok(fs.existsSync(path.join(ROOT, file)), file);
  const result = check(null);
  assert.equal(result.status, 0, result.out);
  assert.match(
    result.out,
    /check-deps: [0-9]+ pinned dev dependencies \(esbuild [0-9.]+\), [0-9]+ lockfile entries, 0 problem\(s\)/,
  );
  assert.equal(read('.npmrc'), 'ignore-scripts=true\nsave-exact=true\n', '.npmrc is exactly the two settings');
  assert.deepEqual(Object.keys(JSON.parse(read('package.json')).scripts).sort(), [
    'build',
    'deps',
    'dup',
    'format',
    'format:check',
    'lint',
    'lint:docs',
    'release',
    'test',
    'test:kernel',
    'typecheck',
  ]);
});

// Each change alone must fail the check, with a line that says what is wrong.
/** @type {[string, (files: Files) => void, RegExp][]} */
const FAILS = [
  [
    'a caret range',
    (files) => {
      files.packageJson.devDependencies.esbuild = '^' + files.packageJson.devDependencies.esbuild;
    },
    /pinned exactly/,
  ],
  [
    'a tilde range',
    (files) => {
      files.packageJson.devDependencies.esbuild = '~' + files.packageJson.devDependencies.esbuild;
    },
    /pinned exactly/,
  ],
  [
    'a dev dependency that is not on the list',
    (files) => {
      files.packageJson.devDependencies['zz-made-up'] = '1.0.0';
    },
    /dev dependencies must be exactly/,
  ],
  [
    'a listed dev dependency taken away',
    (files) => {
      delete files.packageJson.devDependencies.prettier;
    },
    /dev dependencies must be exactly/,
  ],
  [
    'a caret range on another tool',
    (files) => {
      files.packageJson.devDependencies.eslint = '^' + files.packageJson.devDependencies.eslint;
    },
    /eslint must be pinned exactly/,
  ],
  [
    'another tool at another version than the lockfile',
    (files) => {
      entry(files.lock, 'prettier').version = '3.0.0';
    },
    /lockfile prettier is 3\.0\.0/,
  ],
  [
    'a lockfile entry that reaches the running game',
    (files) => {
      delete entry(files.lock, 'esbuild').dev;
    },
    /esbuild is not a development package/,
  ],
  [
    'no license field',
    (files) => {
      delete files.packageJson.license;
    },
    /"license": "UNLICENSED"/,
  ],
  [
    'a runtime dependency',
    (files) => {
      files.packageJson.dependencies = { 'zz-made-up': '1.0.0' };
    },
    /has dependencies/,
  ],
  [
    'an optional dependency',
    (files) => {
      files.packageJson.optionalDependencies = { 'zz-made-up': '1.0.0' };
    },
    /optionalDependencies/,
  ],
  [
    'a package from another host',
    (files) => {
      const esbuild = entry(files.lock, 'esbuild');
      esbuild.resolved = esbuild.resolved.replace('registry.npmjs.org', 'registry.example.invalid');
    },
    /not resolved from registry\.npmjs\.org/,
  ],
  [
    'a package from a plain http address',
    (files) => {
      const esbuild = entry(files.lock, 'esbuild');
      esbuild.resolved = esbuild.resolved.replace('https:', 'http:');
    },
    /not resolved from registry\.npmjs\.org/,
  ],
  [
    'an entry with no integrity',
    (files) => {
      delete files.lock.packages[firstPlatform(files.lock)].integrity;
    },
    /no sha512 integrity/,
  ],
  [
    'an entry with a sha1 integrity',
    (files) => {
      files.lock.packages[firstPlatform(files.lock)].integrity = 'sha1-2jmj7l5rSw0yVb/vlWAYkK/YBwk=';
    },
    /no sha512 integrity/,
  ],
  [
    'an extra package in the lockfile',
    (files) => {
      files.lock.packages['node_modules/zz-made-up'] = Object.assign({}, entry(files.lock, 'esbuild'));
    },
    /unexpected package: zz-made-up/,
  ],
  [
    'an extra package nested under a real one',
    (files) => {
      files.lock.packages['node_modules/eslint/node_modules/zz-made-up'] = Object.assign(
        {},
        entry(files.lock, 'esbuild'),
      );
    },
    /unexpected package: zz-made-up/,
  ],
  [
    'a look-alike scope in the lockfile',
    (files) => {
      files.lock.packages['node_modules/@esbuild-extra/linux-x64'] = Object.assign({}, entry(files.lock, 'esbuild'));
    },
    /unexpected package/,
  ],
  [
    'an older esbuild, in both files',
    (files) => {
      files.packageJson.devDependencies.esbuild = '0.20.0';
      entry(files.lock, 'esbuild').version = '0.20.0';
    },
    /installed esbuild reports/,
  ],
  [
    'an older playwright, in both files',
    (files) => {
      files.packageJson.devDependencies.playwright = '1.0.0';
      entry(files.lock, 'playwright').version = '1.0.0';
    },
    /installed playwright reports 1\.63\.0, pinned 1\.0\.0/,
  ],
  [
    'the lockfile at another version than the pin',
    (files) => {
      entry(files.lock, 'esbuild').version = '0.20.0';
    },
    /lockfile esbuild is 0\.20\.0/,
  ],
  [
    'an empty lockfile',
    (files) => {
      files.lock.packages = { '': files.lock.packages[''] };
    },
    /holds no packages/,
  ],
  [
    '.npmrc without ignore-scripts',
    (files) => {
      files.npmrc = 'save-exact=true\n';
    },
    /must hold ignore-scripts=true/,
  ],
  [
    '.npmrc with ignore-scripts off',
    (files) => {
      files.npmrc = 'ignore-scripts=false\nsave-exact=true\n';
    },
    /must hold ignore-scripts=true/,
  ],
  [
    'no .npmrc at all',
    (files) => {
      files.npmrc = null;
    },
    /must hold ignore-scripts=true/,
  ],
  [
    'a registry line in .npmrc',
    (files) => {
      files.npmrc += 'registry=https://registry.example.invalid/\n';
    },
    /exactly the two lines/,
  ],
  [
    'a token line in .npmrc',
    (files) => {
      files.npmrc += '//registry.example.invalid/:_authToken=made-up-not-a-token\n';
    },
    /exactly the two lines/,
  ],
  [
    'a comment line in .npmrc',
    (files) => {
      files.npmrc = '# settings\n' + files.npmrc;
    },
    /exactly the two lines/,
  ],
  [
    'a setting turned back on lower down in .npmrc',
    (files) => {
      files.npmrc += 'ignore-scripts=false\n';
    },
    /exactly the two lines/,
  ],
  [
    'a line of spaces in .npmrc',
    (files) => {
      files.npmrc += '   \n';
    },
    /exactly the two lines/,
  ],
  [
    'a postinstall script of our own',
    (files) => {
      files.packageJson.scripts.postinstall = 'node tools/build.mjs';
    },
    /scripts must be exactly/,
  ],
  [
    'a prepare script',
    (files) => {
      files.packageJson.scripts.prepare = 'node tools/build.mjs';
    },
    /scripts must be exactly/,
  ],
  [
    'any other script',
    (files) => {
      files.packageJson.scripts['zz-made-up'] = 'node tools/check-forbidden.mjs';
    },
    /scripts must be exactly/,
  ],
  [
    'a changed lint command',
    (files) => {
      files.packageJson.scripts.lint = 'eslint . && node made-up.mjs';
    },
    /script "lint" must be exactly "eslint \."/,
  ],
  [
    'a script taken away',
    (files) => {
      delete files.packageJson.scripts['test:kernel'];
    },
    /scripts must be exactly/,
  ],
  [
    'a script that starts a web server',
    (files) => {
      files.packageJson.scripts.build = 'esbuild src/main.js --ser' + 've';
    },
    /uses a serve command/,
  ],
  [
    'not private',
    (files) => {
      files.packageJson.private = false;
    },
    /must be private/,
  ],
  // A field that swaps a dependency for another.
  [
    'an overrides field',
    (files) => {
      files.packageJson.overrides = { esbuild: '0.20.0' };
    },
    /has "overrides"/,
  ],
  [
    'an empty overrides field',
    (files) => {
      files.packageJson.overrides = {};
    },
    /has "overrides"/,
  ],
  [
    'a resolutions field',
    (files) => {
      files.packageJson.resolutions = { esbuild: '0.20.0' };
    },
    /has "resolutions"/,
  ],
  [
    'a workspaces field',
    (files) => {
      files.packageJson.workspaces = ['packages/*'];
    },
    /has "workspaces"/,
  ],
  [
    'a changed test command',
    (files) => {
      files.packageJson.scripts.test = 'node tools/test.mjs && node made-up.mjs';
    },
    /script "test" must be exactly "node tools\/test\.mjs"/,
  ],
  [
    'a changed build command',
    (files) => {
      files.packageJson.scripts.build = 'node tools/build.mjs --out ../elsewhere';
    },
    /script "build" must be exactly/,
  ],
  [
    'a changed release command',
    (files) => {
      files.packageJson.scripts.release = 'node made-up.mjs';
    },
    /script "release" must be exactly/,
  ],
  [
    'a changed test:kernel command',
    (files) => {
      files.packageJson.scripts['test:kernel'] = 'node tools/test.mjs';
    },
    /script "test:kernel" must be exactly/,
  ],
  [
    'not an ES module package',
    (files) => {
      delete files.packageJson.type;
    },
    /"type": "module"/,
  ],
];

test('deps check: ' + FAILS.length + ' changes to package.json, the lockfile and .npmrc each fail it', () => {
  for (const [label, change, message] of FAILS) {
    const result = check(change);
    assert.equal(result.status, 1, label + ' must fail the check:\n' + result.out);
    assert.match(result.out, message, label);
    assert.match(result.out, /[1-9][0-9]* problem\(s\)/, label);
  }
});

test('deps check: blank lines in .npmrc are allowed, a missing or broken file is a failure, not a crash', () => {
  assert.equal(
    check((files) => {
      files.npmrc = '\nignore-scripts=true\r\n\nsave-exact=true\n\n';
    }).status,
    0,
    'blank lines and CRLF do not matter',
  );
  const gone = check((files) => {
    files.lock = null;
  });
  assert.equal(gone.status, 1);
  assert.match(gone.out, /cannot be read/);
  assert.ok(!/\n\s+at /.test(gone.out), 'no stack trace: ' + gone.out);
  const result = spawnSync(process.execPath, ['tools/check-deps.mjs', '--root'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Usage/);
});
