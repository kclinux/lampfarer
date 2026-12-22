// The checker's own test. ARCHITECTURE 7.1, "How check-forbidden.mjs works", item 5.
// Every banned name must fail. A set of allowed look-alikes must pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSource, checkTool, checkBuilt, readToolWords, BANNED, SCOPED } from '../../tools/check-forbidden.mjs';
import { tokenize } from '../../tools/lib/lexer.mjs';
import { RELEASE_PAGE, DEBUG_PAGE } from '../../tools/lib/product.mjs';

const FIXTURE = 'src/game/zz_fixture.js';
const fails = (/** @type {string} */ code, relativePath = FIXTURE) => checkSource(relativePath, code).length > 0;

test('lexer: comments, strings, templates and regex literals are told apart', () => {
  const token = tokenize('a = `x${b.c + "q"}y`; // fetch\nr = /ev\\/al/g; x["k"]; a / b / c; "\\x65val"').filter(
    (item) => item.type !== 'comment',
  );
  assert.deepEqual(
    token.map((item) => item.type + ':' + item.value),
    [
      'id:a',
      'punct:=',
      'tpl:xy',
      'id:b',
      'punct:.',
      'id:c',
      'punct:+',
      'str:q',
      'punct:;',
      'id:r',
      'punct:=',
      'regex:ev\\/al',
      'punct:;',
      'id:x',
      'punct:[',
      'str:k',
      'punct:]',
      'punct:;',
      'id:a',
      'punct:/',
      'id:b',
      'punct:/',
      'id:c',
      'punct:;',
      'str:eval',
    ],
  );
});

test('lexer: the parser reads the grammar; escapes in names, a template first argument and bad syntax are caught', () => {
  // A name written with an escape is the same name.
  assert.ok(fails('const x = \\u0065val;'), 'eval written with a unicode escape');
  // A template with ${...} parts gives its token where it starts, so a string timer built from one is seen.
  assert.ok(fails('setTimeout(`${code}`, 10);'), 'setTimeout with a template that has a ${...} part');
  // A regex holding // is not a comment, and a division is not a regex.
  assert.deepEqual(
    tokenize('x = /a\\/\\/b/.test(y) / 2; // c').map((item) => item.type + ':' + item.value),
    [
      'id:x',
      'punct:=',
      'regex:a\\/\\/b',
      'punct:.',
      'id:test',
      'punct:(',
      'id:y',
      'punct:)',
      'punct:/',
      'num:2',
      'punct:;',
      'comment: c',
    ],
  );
  // A file the parser cannot read is a problem, never a pass.
  assert.match(checkSource(FIXTURE, 'const = ;').join('\n'), /\[lexer\] could not read the file: line 1:/);
  // TypeScript files (types/) are read as TypeScript.
  assert.deepEqual(
    tokenize('declare var DEBUG: boolean; // set by the build', { typescript: true }).map((item) => item.value),
    ['declare', 'var', 'DEBUG', ':', 'boolean', ';', ' set by the build'],
  );
});

test('every globally banned name fails as an identifier, as a property and as a whole string', () => {
  let checked = 0;
  for (const rule of Object.keys(BANNED)) {
    for (const name of BANNED[rule]) {
      assert.ok(fails('const x = ' + name + ';'), name + ' as an identifier');
      assert.ok(fails('a.' + name + ' = 1;'), name + ' as a property');
      assert.ok(fails("a['" + name + "'] = 1;"), name + ' as a string key');
      assert.ok(fails('a = `${b.' + name + '}`;'), name + ' inside a template expression');
      checked++;
    }
  }
  assert.ok(checked > 75);
});

test('every path-scoped name fails outside its files and passes inside them', () => {
  for (const scope of SCOPED) {
    for (const name of scope.names) {
      const code = name.includes(':') ? "import { x } from '" + name + "';" : 'const x = ' + name + ';';
      assert.ok(fails(code), name + ' outside its files');
      const home =
        scope.allow.find((allowed) => !allowed.startsWith('*') && !allowed.endsWith('/')) ||
        (scope.allow[0].endsWith('/') ? scope.allow[0] + 'x.js' : 'src/game/enemies/x.debug.js');
      const left = checkSource(home, code).filter((problem) => problem.includes('"' + name + '"'));
      assert.deepEqual(left, [], name + ' inside ' + home);
    }
  }
});

test('Math.random, constructor access, dynamic import and debug or zz_ imports outside their files fail', () => {
  assert.ok(fails('const v = Math.random();'));
  assert.ok(fails('x = a.constructor;'));
  assert.ok(fails("x = a['constructor'];"));
  assert.ok(fails("const m = await import('./x.js');"));
  assert.ok(fails("import { Debug } from '../core/debug.js';"), 'import of the debug file');
  assert.ok(fails("import './thing.debug.js';"));
  assert.ok(!fails("import './thing.debug.js';", 'src/game/enemies/other.debug.js'));
  assert.ok(
    fails("import { SAMPLE } from './zz_kernel_samples.js';", 'src/ui/screens/title.js'),
    'import of a zz_ file',
  );
  assert.ok(
    fails("import '../rooms/zz_x.js';", 'src/main.js') &&
      fails("import 'zz_x.js';", 'src/main.js') &&
      fails("import './zz_a.js';"),
  );
  assert.ok(
    !fails("import { SAMPLE } from './zz_kernel_samples.js';", 'src/ui/screens/zz_kernel_ui.debug.js'),
    'a debug file may import a fixture',
  );
  assert.ok(
    !fails("import './fizz_a.js';") && !fails("import '../zz_parts/a.js';"),
    'only a file name that starts zz_',
  );
  assert.ok(
    fails("setTimeout('x()', 5);", 'src/core/platform/window-web.js'),
    'a string timer is banned even in the platform files',
  );
  assert.ok(fails("document.createElement('script');", 'src/core/platform/files-web.js'));
  assert.ok(fails('document.createElement(tag);', 'src/gfx/sprites.js'));
  assert.ok(!fails("const c = document.createElement('canvas');", 'src/gfx/sprites.js'));
  assert.ok(
    fails("window.addEventListener('unload', f);", 'src/core/platform/window-web.js'),
    "'unload' appears nowhere",
  );
  assert.ok(!fails("window.addEventListener('beforeunload', f);", 'src/core/platform/window-web.js'));
  assert.ok(fails("window.addEventListener('beforeunload', f);", 'src/main.js'));
  assert.ok(fails('document.write(x);', 'src/main.js'));
  assert.ok(fails('window.open(u);', 'src/main.js'));
  assert.ok(fails('x = location.href;', 'src/main.js'), 'location is banned in the allowed files too');
});

test('URL shapes, addresses and keys', () => {
  for (const bad of [
    "x = 'https://example.org/a';",
    "x = 'http://a.b';",
    "x = 'wss://a';",
    "x = 'file:///x';",
    "x = 'www.example.org';",
    "x = 'mailto:a';",
    "x = 'javascript:void 0';",
    "x = 'data:image/png;base64,AA';",
    "x = 'blob:abc';",
    '// see ftp://host/x',
    "x = 'someone@example.org';",
    // Built from parts, so that this file holds no key-shaped text of its own.
    "x = 'sk-" + "live-abcdefghijklmnopqrstuvwx';",
  ]) {
    assert.ok(fails(bad), bad);
  }
});

test('allowed look-alikes pass', () => {
  for (const allowed of [
    'const Paint = { blob: f, roundedRect: g };',
    'var P={darken:a,blob:jd,poly:Dd};',
    "const line = 'Go and fetch the lantern, then evaluate the door.';",
    "const s = 'Save file: slot 1';",
    "const t = 'The window is open; the document is on the table.';",
    'const profile = a.imagery + evaluate(b); function evaluate(v) { return v; }',
    'Platform.window.animationFrame(f); const s = Platform.window.size();',
    'Save.write(0, kind); UI.open(id); Camera.follow(target); const ratio = a / b / c;',
    "const re = /fetch|eval/; const k = 'location of the gate';",
    "const frame = 3, workers = [], imageKey = 'x', cookies = 2, dateText = 'today', selfish = 1;",
    'const d = data.items; const ws = { rows: 1 }; x = { ws: 1 };',
    '// fetch eval innerHTML window document are fine in a comment',
    "const hint = 'An esbuilder idea.'; const n = 'Esbuild2';",
  ]) {
    assert.deepEqual(checkSource(FIXTURE, allowed), [], allowed);
  }
});

// Made-up tool names, so that the tests name no real tool: checkSource takes them in place of the project's list.
const MADE_UP_TOOLS = ['quillfrost', 'qova'];

test('tool names: whole words in any case, each once per line, in the order of the list', () => {
  const s13 = (/** @type {string} */ word, line = 1) => `${FIXTURE}:${line}: [S13] names a tool ("${word}")`;
  assert.deepEqual(checkSource(FIXTURE, '// built with QuillFrost', MADE_UP_TOOLS), [s13('quillfrost')]);
  assert.deepEqual(checkSource(FIXTURE, "x = 'QOVA export';", MADE_UP_TOOLS), [s13('qova')]);
  assert.deepEqual(checkSource(FIXTURE, "const a = 1;\nx = 'qova, quillfrost, qova';", MADE_UP_TOOLS), [
    s13('quillfrost', 2),
    s13('qova', 2),
  ]);
  for (const allowed of [
    "const hint = 'A quillfrosty idea.'; const n = 'Qovako';",
    'const qova_x = 1, quillfrost2 = 2;',
    "x = 'made with Esbuild';",
  ]) {
    assert.deepEqual(checkSource(FIXTURE, allowed, MADE_UP_TOOLS), [], allowed);
  }
});

// A tree may hold no list (the file is optional), so this reads whatever is there and names none of it here.
test("checkSource finds every name of the project's S13 list, when the tree has one", () => {
  const file = fileURLToPath(new URL('../../tools/s13-words.txt', import.meta.url));
  const words = readToolWords(file);
  assert.equal(words.length > 0, fs.existsSync(file), 'a list file holds at least one name');
  for (const word of words) {
    const upper = word.charAt(0).toUpperCase() + word.slice(1);
    assert.deepEqual(checkSource(FIXTURE, `x = 'made with ${upper}';`), [
      `${FIXTURE}:1: [S13] names a tool ("${word}")`,
    ]);
  }
});

test('the S13 word list: names in order, comments and blank lines skipped, none without the file, bad lines named', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-s13-'));
  try {
    const file = path.join(dir, 'words.txt');
    assert.deepEqual(readToolWords(file), [], 'a tree without the list has none');
    fs.writeFileSync(file, '# Made-up names.\nquillfrost\n\n  qova  \n');
    assert.deepEqual(readToolWords(file), ['quillfrost', 'qova']);
    fs.writeFileSync(file, '# Made-up names.\nquillfrost\nQuill Frost\n');
    assert.throws(() => readToolWords(file), /words\.txt:3: a name is lower-case letters and digits only/);
    fs.writeFileSync(file, 'qova\nqova\n');
    assert.throws(() => readToolWords(file), /words\.txt:2: listed twice/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('save.js: no Object.assign, spread, for...in or key listing', () => {
  const SAVE_FILE = 'src/game/save.js';
  for (const bad of [
    'Object.assign(a, b);',
    'const c = { ...a };',
    'f(...args);',
    'for (const k in o) {}',
    'Object.keys(o);',
    'Object.entries(o);',
    'Object.values(o);',
    'Object.getOwnPropertyNames(o);',
  ]) {
    assert.ok(fails(bad, SAVE_FILE), bad);
  }
  assert.deepEqual(
    checkSource(SAVE_FILE, 'const o = JSON.parse(t); for (let i = 0; i < n; i++) {} if ("a" in o) {}'),
    [],
  );
  assert.deepEqual(
    checkSource(FIXTURE, 'for (const k in o) {} Object.keys(o);'),
    [],
    'those bans apply to save.js only',
  );
});

test('tools and tests: bypassCSP and the esbuild serve API are banned', () => {
  assert.ok(checkTool('tools/x.mjs', 'ctx = await b.newContext({ bypassCSP: true });').length > 0);
  assert.ok(checkTool('tests/e2e/x.mjs', 'await esbuild.serve({});').length > 0);
  assert.ok(checkTool('tools/x.mjs', "spawn('esbuild', ['--servedir=.']);").length > 0);
  assert.deepEqual(checkTool('tools/x.mjs', "const observe = 1; // serve\nconst s = 'we never serve files';"), []);
});

test('built files: banned names, machine paths and debug names in the release', () => {
  const wrap = (/** @type {string} */ script) => '<script>' + script + '</script>';
  assert.ok(checkBuilt(RELEASE_PAGE, wrap('a.innerHTML=1'), true).length > 0);
  assert.ok(checkBuilt(RELEASE_PAGE, wrap('x="/home/someone/game"'), true).length > 0);
  assert.ok(checkBuilt(RELEASE_PAGE, wrap('window.__LF={}'), true).length > 0);
  assert.ok(checkBuilt(RELEASE_PAGE, wrap('eval("1")'), true).length > 0);
  assert.deepEqual(checkBuilt(DEBUG_PAGE, wrap('window.__LF={};var a="zz_kernel_01"'), false), []);
  assert.deepEqual(checkBuilt(RELEASE_PAGE, wrap('var a={rows:1};a.x="Save file: slot 1"'), true), []);
});
