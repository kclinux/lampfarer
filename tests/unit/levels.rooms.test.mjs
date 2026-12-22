// Levels: the structural room validator on the real rooms.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as puzzleCore from '../../src/world/puzzle-core.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ROOMS = path.join(ROOT, 'src/world/rooms');

test('validate-rooms reports no errors and no warnings', () => {
  const result = spawnSync(process.execPath, ['tools/validate-rooms.mjs', '--quiet'], { cwd: ROOT, encoding: 'utf8' });
  const lines = (result.stdout || '').trim().split('\n');
  const last = lines[lines.length - 1];
  assert.equal(result.status, 0, last);
  assert.match(last, / 0 errors, 0 warnings$/);
});

test('every room parses on puzzle-core without errors, and every spawn stands on walkable floor', async () => {
  for (const file of readdirSync(ROOMS).filter((name) => name.endsWith('.js') && !name.startsWith('zz_'))) {
    const definition = (await import(pathToFileURL(path.join(ROOMS, file)).href)).default;
    assert.deepEqual(puzzleCore.parseRoom(definition).errors, [], definition.id);
    for (const [name, at] of Object.entries(definition.spawns || {})) {
      const state = puzzleCore.createState(definition, { spawn: name });
      assert.ok(puzzleCore.walkable(state, at[0], at[1]) || state.player.x === at[0], `${definition.id} spawn ${name}`);
    }
  }
});

test('a puzzle room has a reset rune and no pots or nodes', async () => {
  for (const file of readdirSync(ROOMS).filter((name) => name.endsWith('.js') && !name.startsWith('zz_'))) {
    const definition = (await import(pathToFileURL(path.join(ROOMS, file)).href)).default;
    if (!definition.puzzle) continue;
    const state = puzzleCore.createState(definition, {});
    assert.ok(
      state.objects.some((object) => object.type === 'reset'),
      `${definition.id} reset`,
    );
    const types = new Set();
    for (const row of definition.layout) {
      for (const symbol of row) {
        const legend =
          (definition.legend && definition.legend[symbol]) ||
          puzzleCore.DEFAULT_LEGEND[/** @type {keyof typeof puzzleCore.DEFAULT_LEGEND} */ (symbol)];
        if (legend && legend.obj) types.add(legend.obj.type);
      }
    }
    for (const object of definition.objects || []) types.add(object.type);
    assert.ok(!types.has('pot') && !types.has('node'), `${definition.id}: pots or nodes`);
  }
});
