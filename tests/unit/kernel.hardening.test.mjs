// Small hardening changes from the release security review: a debug-only reset, option names every object has,
// content paths that are not plain, and tools refusing a folder they may not write to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Events } from '../../src/core/events.js';
import { Options } from '../../src/core/options.js';
import { listContent, parseSets, CONTENT_PATH_OK } from '../../tools/lib/content-list.mjs';
import { ROOT } from '../../tools/lib/util.mjs';

test('Events._testReset does nothing unless this is a debug build', () => {
  let heard = 0;
  Events.on('options:change', () => {
    heard++;
  });
  const change = { key: 'music', value: 0.5 };
  Events.emit('options:change', change);
  assert.equal(heard, 1);
  const was = globalThis.DEBUG;
  try {
    globalThis.DEBUG = false; // what the release build is made with
    Events._testReset();
    assert.equal(Events.count('options:change'), 1, 'the listener is still there');
    assert.equal(Events.emitted('options:change'), 1, 'the emit count is kept');
    Events.emit('options:change', change);
    assert.equal(heard, 2);
    // Not defined at all: the module was loaded without the build's define or the test loader, which is a mistake in
    // the loading, so it fails loudly, and still resets nothing.
    Reflect.deleteProperty(globalThis, 'DEBUG');
    assert.throws(() => Events._testReset(), ReferenceError);
    assert.equal(Events.count('options:change'), 1);
  } finally {
    globalThis.DEBUG = was;
  }
  Events._testReset();
  assert.equal(Events.count('options:change'), 0, 'in a debug build the reset works');
  assert.equal(Events.emitted('options:change'), 0);
});

test('an option name that every object has (constructor, toString, ...) is not an option', () => {
  Options.reset();
  const before = JSON.stringify(Options.snapshot());
  let changes = 0,
    stored = 0;
  const off = Events.on('options:change', () => {
    changes++;
  });
  Options.persist = () => {
    stored++;
  };
  const names = Object.getOwnPropertyNames(Object.prototype).concat([
    '__proto__',
    'prototype',
    'length',
    'name',
    '',
    'Master',
    'master ',
  ]);
  assert.ok(names.includes('constructor') && names.includes('toString') && names.includes('hasOwnProperty'));
  for (const name of names) {
    for (const value of [1, 0.5, NaN, true, false, 'auto', 'full', null, undefined, {}, []]) {
      assert.doesNotThrow(() => Options.set(name, value), name + ' = ' + String(value));
      assert.equal(Options.get(name), undefined, name + ' must not become an option');
    }
  }
  assert.equal(changes, 0, 'no change was announced');
  assert.equal(stored, 0, 'nothing was stored');
  assert.equal(JSON.stringify(Options.snapshot()), before, 'the real options are as they were');
  assert.deepEqual(Object.keys(Options.snapshot()).sort(), Options.KEYS.slice().sort());
  // apply() with the same names as own keys: still only the fixed list is read.
  const hostile = JSON.parse(
    '{"constructor":1,"toString":true,"__proto__":{"master":0},"hasOwnProperty":"auto","master":0.25}',
  );
  Options.apply(hostile);
  assert.equal(Options.get('master'), 0.25);
  assert.equal(Options.get('constructor'), undefined);
  // The real options still work as before.
  Options.set('master', 0.5);
  Options.set('muted', true);
  Options.set('quality', 'low');
  Options.set('quality', 'nope');
  Options.set('shake', 9);
  assert.deepEqual(
    [Options.get('master'), Options.get('muted'), Options.get('quality'), Options.get('shake')],
    [0.5, true, 'low', 1.5],
  );
  assert.equal(changes, 4);
  assert.equal(stored, 4);
  off();
  Options.persist = null;
  Options.reset();
});

test('a content file whose path is not plain is left out of the build list and reported', (context) => {
  for (const allowed of [
    'src/world/rooms/hg_01.js',
    'src/ui/screens/zz_kernel_ui.debug.js',
    'src/gfx/art/a-b/C_9.js',
  ]) {
    assert.ok(CONTENT_PATH_OK.test(allowed), allowed);
  }
  for (const bad of [
    "src/world/rooms/a'b.js",
    'src/world/rooms/a"b.js',
    'src/world/rooms/a b.js',
    'src/world/rooms/a\\b.js',
    'src/world/rooms/a\nb.js',
    'src/world/rooms/a`b.js',
    'src/world/rooms/a$b.js',
    'src/world/rooms/a;b.js',
    "src/world/it's/a.js",
    'src/world/rooms/\u00e9.js',
    'src/world/rooms/a.mjs',
    'src/world/rooms/a.js ',
  ]) {
    assert.ok(!CONTENT_PATH_OK.test(bad), JSON.stringify(bad));
  }

  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-test-'));
  context.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const put = (/** @type {string} */ relativePath) => {
    const filePath = path.join(temporary, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, 'export default {};\n');
  };
  put('src/world/rooms/zz_kernel_good.js');
  put("src/world/rooms/zz_kernel_a'b.js");
  put('src/world/rooms/zz_kernel_a b.js');
  put("src/world/objects/it's/zz_kernel_c.js");
  put("src/world/rooms/_helper'x.js"); // a helper is not content: not listed, not reported
  put("src/world/rooms/note's.txt");
  put("src/game/enemies/zz_gp_x'y.js"); // another set's file: not this build's business
  /** @type {string[]} */
  const lines = [],
    /** @type {string[]} */
    skipped = [];
  const list = listContent({
    root: temporary,
    sets: parseSets('kernel'),
    debug: true,
    skipped,
    report: (line) => lines.push(line),
  });
  assert.deepEqual(
    list.map((file) => file.relativePath),
    ['src/world/rooms/zz_kernel_good.js'],
  );
  assert.deepEqual(skipped.sort(), [
    "src/world/objects/it's/zz_kernel_c.js",
    'src/world/rooms/zz_kernel_a b.js',
    "src/world/rooms/zz_kernel_a'b.js",
  ]);
  assert.equal(lines.length, 3);
  for (const line of lines) {
    assert.match(line, /^content-list: left out "src\/world\/.+": a content file path may hold only/);
  }
  // With every set chosen the other set's file is reported too; in a release list the zz_ files are not looked at.
  /** @type {string[]} */
  const all = [];
  listContent({ root: temporary, debug: true, skipped: all, report() {} });
  assert.equal(all.length, 4);
  /** @type {string[]} */
  const skippedInRelease = [];
  assert.deepEqual(listContent({ root: temporary, debug: false, skipped: skippedInRelease, report() {} }), []);
  assert.deepEqual(skippedInRelease, []);
  // The real project has no such file, so nothing is left out of a real build.
  /** @type {string[]} */
  const real = [];
  listContent({ debug: true, skipped: real, report() {} });
  assert.deepEqual(real, []);
});

test('a tool given a folder it may not write to says so in one line, with no stack trace', () => {
  const bad = path.join(os.tmpdir(), 'lf-nope-' + process.pid);
  const environment = Object.assign({}, process.env);
  delete environment.LF_TMP_OUT;
  const runs = [
    ['tools/make-silent-mp3.mjs', '--out', bad, '--ids', 'title'],
    ['tools/smoke.mjs', '--build', bad],
    ['tools/shot.mjs', '--build', 'out/kernel', '--png', path.join(bad, 'x.png')],
    ['tools/build.mjs', '--out', bad, '--content', 'kernel', '--quiet'],
    ['tools/make-silent-mp3.mjs', '--out', '../' + path.basename(bad), '--ids', 'title'],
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
