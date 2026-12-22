// The old-name check (tools/check-name.mjs): after the rename to Lampfarer, the old name and the old short prefixes
// appear in shipped and exported files only where the check allows. This file is left out of the check, since it
// names what the check looks for.
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/kernel.name.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from '../../tools/lib/util.mjs';
import {
  OLD_WORD,
  LEGACY,
  SKIP_FILE,
  readLegacy,
  readSkip,
  scanText,
  scanPage,
  filesToRead,
  checkProject,
  isText,
} from '../../tools/check-name.mjs';
import { Save } from '../../src/game/save.js';
import { SaveStore } from '../../src/core/platform/storage-local.js';

/** The legacy constants of this project. */
const legacy = readLegacy((file) => fs.readFileSync(path.join(ROOT, file), 'utf8'));

test('the project as it stands: nothing fails, and the documents are read like the code', () => {
  const { problems, scanned } = checkProject(ROOT, null);
  assert.deepEqual(problems, []);
  assert.ok(scanned > 400, scanned + ' files read');
  const skipText = fs.existsSync(path.join(ROOT, SKIP_FILE))
    ? fs.readFileSync(path.join(ROOT, SKIP_FILE), 'utf8')
    : null;
  const read = filesToRead(ROOT, readSkip(skipText).skip);
  const documents = ['LICENSE', 'CONTRIBUTING.md', 'CHANGELOG.md', 'docs/ARCHITECTURE.md', 'docs/HISTORY.md'];
  for (const file of [...documents, 'src/README.md', 'tests/README.md', 'tools/README.md']) {
    assert.ok(read.includes(file), file + ' is read');
  }
});

test('the legacy constants: one line each, holding what 1.0.0 wrote', () => {
  assert.deepEqual(legacy.problems, []);
  const debug = globalThis.DEBUG;
  globalThis.DEBUG = false;
  const releasePrefix = SaveStore.legacyPrefix();
  globalThis.DEBUG = debug;
  assert.deepEqual(legacy.ids, [
    Save.LEGACY_FORMAT,
    Save.LEGACY_WARDENS_CODEX,
    releasePrefix,
    SaveStore.legacyPrefix(),
  ]);
  assert.equal(OLD_WORD, 'wickwarden');
  // A constant that is gone, or on two lines, or written another way, is a problem: the table must be kept true.
  const missing = readLegacy((file) => (file === 'src/game/save.js' ? "const LEGACY_FORMAT = 'x';\n" : null));
  assert.equal(missing.problems.length, LEGACY.length - 1);
  const twice = readLegacy(() => "const LEGACY_FORMAT = 'x';\nconst LEGACY_FORMAT = 'x';\n");
  assert.ok(twice.problems.some((problem) => problem.includes('LEGACY_FORMAT')));
  const spaced = readLegacy(() => "const LEGACY_FORMAT  = 'x';\n");
  assert.ok(spaced.problems.some((problem) => problem.includes('LEGACY_FORMAT')));
});

test('scanText: each old form is found, in any case, and words that only look alike are not', () => {
  /** @type {[string, string][]} a line, and what the check calls the use in it */
  const found = [
    ['<title>Wickwarden</title>', 'the old name'],
    ['WICKWARDEN-save', 'the old name'],
    ["localStorage.getItem('ww1d.slot0')", 'an old storage prefix'],
    ['`ww1.options`', 'an old storage prefix'],
    ['window.__WW.ready', 'the old debug interface'],
    ['globalThis.__wwStoryHooks = true;', 'an old global name'],
    ['const capture = globalThis.__wwStoryCapture;', 'an old global name'],
    ['window.__WWX = 1;', 'an old global name'],
    ["import content from 'ww:content';", 'an old module or log prefix'],
    ["console.log('[ww] boot');", 'an old module or log prefix'],
    ['process.env.WW_TMP_OUT', 'an old variable or temporary-folder prefix'],
    ["fs.mkdtempSync('ww-test-')", 'an old variable or temporary-folder prefix'],
    ['const WW = makeWW(page);', 'the old short name'],
    ['await ww.step(2);', 'the old short name'],
  ];
  for (const [line, what] of found) {
    const out = scanText('tools/x.mjs', 'first line\n' + line + '\n', new Map());
    assert.equal(out.length, 1, line);
    assert.ok(out[0].startsWith('tools/x.mjs:2: ') && out[0].includes(what), out[0]);
  }
  for (const line of [
    'www.example',
    'Everwick',
    'Quick Wick',
    'save.wick.json',
    'lf1.slot0',
    'awwww',
    'cx_wardens',
    'globalThis.__lfStoryHooks',
  ]) {
    assert.deepEqual(scanText('tools/x.mjs', line, new Map()), [], line);
  }
});

test('scanText: what is allowed, and only where', () => {
  const line = [...(legacy.lines.get('src/game/save.js') ?? [])][0];
  assert.ok(line.includes(Save.LEGACY_FORMAT));
  assert.deepEqual(scanText('src/game/save.js', line, legacy.lines), [], 'a legacy constant in its file');
  assert.equal(scanText('src/game/other.js', line, legacy.lines).length, 1, 'the same line anywhere else');
  assert.equal(scanText('src/game/save.js', '  ' + line, legacy.lines).length, 1, 'or written another way');
  assert.equal(scanText('src/game/save.js', '// ' + Save.LEGACY_FORMAT, legacy.lines).length, 1, 'or in a comment');
  const renamed = '- The game was renamed Lampfarer; it was called Wickwarden.';
  assert.deepEqual(scanText('CHANGELOG.md', renamed, legacy.lines), [], 'a line that says the game was renamed');
  assert.deepEqual(scanText('docs/HISTORY.md', renamed, legacy.lines), []);
  assert.equal(scanText('README.md', renamed, legacy.lines).length, 1, 'only in CHANGELOG.md and docs/HISTORY.md');
  assert.equal(scanText('CHANGELOG.md', 'All changes to Wickwarden.', legacy.lines).length, 1, 'and only that line');
  assert.equal(
    scanText('tools/s.txt', 'see notes/wickwarden/plan.md', legacy.lines).length,
    1,
    'a path is no exception',
  );
});

test('scanPage: only the ids of the legacy constants, as whole strings; any short identifier passes', () => {
  const page = legacy.ids.map((id) => 'a="' + id + '";').join('') + "b='" + legacy.ids[0] + "';ww.x=1;WW(2);";
  assert.deepEqual(scanPage('release/x.html', page, legacy.ids), []);
  for (const bad of [
    '<title>Wickwarden</title>',
    'window.__WW=1',
    'globalThis.__wwStoryHooks=1',
    'k="ww1.slot0"',
    "m='ww:debug'",
    'c="[ww] x"',
  ]) {
    assert.equal(scanPage('release/x.html', page + bad, legacy.ids).length, 1, bad);
  }
  assert.equal(scanPage('release/x.html', 'x="' + Save.LEGACY_FORMAT + '-2"', legacy.ids).length, 1, 'a longer one');
});

test('readSkip: a path per line, # comments and blank lines; anything else is a problem', () => {
  assert.deepEqual(readSkip(null), { skip: [], problems: [] }, 'no list');
  const text = '# a comment\n\nprivate/\n  NOTES.md  \nnotes/old.txt\n';
  assert.deepEqual(readSkip(text), { skip: ['private/', 'NOTES.md', 'notes/old.txt'], problems: [] });
  for (const bad of ['/etc/', '../up/', 'a/../b', './a', 'a//b', 'a\\b', 'a b', 'C:/x']) {
    const { skip, problems } = readSkip('ok/\n' + bad + '\n');
    assert.deepEqual(skip, ['ok/'], bad);
    assert.equal(problems.length, 1, bad);
    assert.ok(problems[0].startsWith(SKIP_FILE + ':2: not a path from the project folder: '), problems[0]);
  }
});

/**
 * A project folder in a new temporary folder, holding the given files, removed when the test ends.
 * @param {import('node:test').TestContext} context the test
 * @param {Record<string, string | Buffer>} files the files by path, from the project folder
 * @returns {string} the project folder
 */
function scratchProject(context, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-unit-name-'));
  context.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [file, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), body);
  }
  return root;
}

test('the files read: not the skipped paths, releases/ or what is never kept; text only', (context) => {
  const root = scratchProject(context, {
    'tools/a.mjs': "const name = 'Wickwarden';\n",
    'src/b.js': 'ok\n',
    'README.md': '# Wickwarden\n',
    'docs/X.md': 'In `ww1.meta`.\n',
    'private/notes/wickwarden.md': 'Wickwarden\n',
    'NOTES.md': 'Wickwarden\n',
    'releases/1.0.0/release/wickwarden.html': 'Wickwarden\n',
    'out/x.txt': 'Wickwarden\n',
    'node_modules/m/index.js': 'Wickwarden\n',
    'tests/unit/fixtures/old.json': '{"format":"wickwarden-save"}\n',
    'assets/picture.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0x57, 0x69, 0x63, 0x6b]),
  });
  const read = [
    'README.md',
    'assets/picture.png',
    'docs/X.md',
    'src/b.js',
    'tests/unit/fixtures/old.json',
    'tools/a.mjs',
  ];
  assert.deepEqual(filesToRead(root), [
    'NOTES.md',
    ...read.slice(0, 3),
    'private/notes/wickwarden.md',
    ...read.slice(3),
  ]);
  assert.deepEqual(filesToRead(root, ['private/', 'NOTES.md']), read);
  assert.equal(isText(path.join(root, 'assets/picture.png')), false);

  // With no list, a private folder is read like any other: the public tree has no list and no such folder.
  const unlisted = checkProject(root, null);
  assert.equal(unlisted.skip, null);
  assert.deepEqual(unlisted.problems.slice(LEGACY.length), [
    'NOTES.md:1: the old name: Wickwarden',
    'README.md:1: the old name: # Wickwarden',
    'docs/X.md:1: an old storage prefix: In `ww1.meta`.',
    'private/notes/wickwarden.md:1: the old name: Wickwarden',
    "tools/a.mjs:1: the old name: const name = 'Wickwarden';",
  ]);

  fs.writeFileSync(path.join(root, SKIP_FILE), '# kept out\nprivate/\nNOTES.md\n');
  const result = checkProject(root, null);
  assert.deepEqual(result.skip, ['private/', 'NOTES.md']);
  assert.deepEqual(result.problems.slice(LEGACY.length), [
    'README.md:1: the old name: # Wickwarden',
    'docs/X.md:1: an old storage prefix: In `ww1.meta`.',
    "tools/a.mjs:1: the old name: const name = 'Wickwarden';",
  ]);
  assert.equal(result.problems.length, LEGACY.length + 3, 'and each legacy constant, which this project lacks');
  assert.deepEqual(
    [result.scanned, result.leftOut],
    [5, 1],
    'five text files read, the list too; the fixture left out',
  );

  // A listed path that is not there, or a folder listed as a file, is a problem: the list stays true.
  fs.writeFileSync(path.join(root, SKIP_FILE), 'private/\ngone/\nNOTES.md/\nprivate\n');
  assert.deepEqual(checkProject(root, null).problems.slice(LEGACY.length, LEGACY.length + 3), [
    SKIP_FILE + ': gone/ names no folder here',
    SKIP_FILE + ': NOTES.md/ names no folder here',
    SKIP_FILE + ': private names no file here',
  ]);
});

test('the documents: an old form fails in a README, LICENSE, CONTRIBUTING, CHANGELOG or docs/ file, but for a history line that says the game was renamed', (context) => {
  const renamed = 'The game was renamed Lampfarer on 2026-12-20; it was called Wickwarden.';
  /** @type {Record<string, string>} */
  const files = {
    'README.md': '# Wickwarden\n',
    LICENSE: 'Copyright the authors of Wickwarden.\n',
    'CONTRIBUTING.md': 'Run `WW_SLOW=1 npm test`.\n',
    'CHANGELOG.md': '# Changes\n\n' + renamed + '\nAll changes to Wickwarden.\n',
    'docs/HISTORY.md': renamed + '\nThe saves keep `ww1.meta`.\n',
    'docs/guide/PLAYING.md': 'Open window.__WW in the console.\n',
    'src/README.md': 'The [ww] log lines.\n',
    'tools/README.md': renamed + '\n',
  };
  const { problems, scanned } = checkProject(scratchProject(context, files), null);
  assert.equal(scanned, Object.keys(files).length, 'every document is read');
  assert.deepEqual(problems.slice(LEGACY.length), [
    'CHANGELOG.md:4: the old name: All changes to Wickwarden.',
    'CONTRIBUTING.md:1: an old variable or temporary-folder prefix: Run `WW_SLOW=1 npm test`.',
    'LICENSE:1: the old name: Copyright the authors of Wickwarden.',
    'README.md:1: the old name: # Wickwarden',
    'docs/HISTORY.md:2: an old storage prefix: The saves keep `ww1.meta`.',
    'docs/guide/PLAYING.md:1: the old debug interface: Open window.__WW in the console.',
    'src/README.md:1: an old module or log prefix, the old short name: The [ww] log lines.',
    'tools/README.md:1: the old name: ' + renamed,
  ]);
  assert.equal(problems.length, LEGACY.length + 8, 'and each legacy constant, which this project lacks');
});
