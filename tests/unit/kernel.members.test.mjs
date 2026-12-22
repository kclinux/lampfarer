// The members check of the lint stage (tools/check-members.mjs): which namespace members count as read, which are
// test seams, and which namespaces it cannot check member by member, on a small program written to a temporary folder.
// The check itself runs on the game in the lint stage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import typescript from 'typescript';
import { unusedMembers } from '../../tools/check-members.mjs';

const FILES = {
  'a.js': [
    'export const Alpha = {',
    '  used() { return this.helper(); },',
    '  helper() { return 1; },',
    '  picked: 1,',
    '  dead() {},',
    '  /** @testSeam */',
    '  seam() {},',
    '  written: 0,',
    '};',
    'export const TABLE = { nobody: 1 };',
    'function freeze(o) { return Object.freeze(o); }',
    'export const Beta = freeze({ x: 1, y: 2 });',
    '/** @type {{ p: number, q: number }} */',
    'export const Delta = { p: 1, q: 2 };',
  ],
  'b.js': [
    "import { Alpha, Beta, Delta } from './a.js';",
    'Alpha.used();',
    'Alpha.written = 2;',
    'const { picked } = Alpha;',
    'export const sum = picked + Beta.x + Delta.p;',
    'export const Gamma = { k: 1, j: 2 };',
    'export const read = (key) => Gamma[key];',
  ],
};

test('the members check finds unread members, takes reads through this, imports and destructuring, and skips seams', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-members-'));
  try {
    const names = Object.keys(FILES).map((file) => path.join(dir, file));
    for (const [file, lines] of Object.entries(FILES)) fs.writeFileSync(path.join(dir, file), lines.join('\n') + '\n');
    const program = typescript.createProgram(names, {
      allowJs: true,
      checkJs: true,
      noEmit: true,
      target: typescript.ScriptTarget.ES2020,
    });
    const files = names.map((file) => program.getSourceFile(file)).filter((sourceFile) => sourceFile !== undefined);
    const report = unusedMembers(program, files, dir);
    assert.deepEqual(
      report.unused.map((unused) => unused.name + ' ' + unused.file + ':' + unused.line),
      ['Alpha.dead a.js:5', 'Alpha.written a.js:8', 'Beta.y a.js:12', 'Delta.q a.js:14'],
    );
    assert.equal(report.seams, 1, 'the member tagged @testSeam');
    assert.deepEqual(report.computed, [{ name: 'Gamma', at: ['b.js:7'] }], 'a namespace read by a computed key');
    assert.equal(report.namespaces, 4, 'TABLE is data, not a namespace');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
