// Levels: the puzzle solver and its stored proofs.
// Run with: node --test --import ./tools/lib/test-globals.mjs tests/unit/levels.solver.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as puzzleCore from '../../src/world/puzzle-core.js';
import {
  makeState,
  search,
  replay,
  replaySlow,
  stats,
  encode,
  decode,
  latchKeys,
  region,
} from '../../tools/lib/solver/search.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ROOMS = path.join(ROOT, 'src/world/rooms');
const room = async (/** @type {string} */ id) =>
  (await import(pathToFileURL(path.join(ROOMS, id + '.js')).href)).default;
/** @type {string[]} */
const puzzleIds = [];
for (const file of readdirSync(ROOMS)
  .filter((name) => name.endsWith('.js'))
  .sort()) {
  const definition = (await import(pathToFileURL(path.join(ROOMS, file)).href)).default;
  if (definition.puzzle) puzzleIds.push(definition.id);
}

// A tiny block room: two plates, one stone. The hero is one weight, the stone the other.
const tiny = {
  id: 'zz_t',
  name: 't',
  region: 'thornwood',
  w: 7,
  h: 5,
  layout: ['#######', '#....P#', '#.B.P.#', '#.....#', '###R###'],
  legend: {
    'B': { tile: 'floor', obj: { type: 'block' } },
    'P': { tile: 'floor', obj: { type: 'plate', group: 'A' } },
    'R': { tile: 'floor', obj: { type: 'reset' } },
  },
  objects: [],
  spawns: { default: [1, 1] },
  puzzle: { kind: 'blocks', goal: 'group:A', solvedFlag: 'zz_t.solved', relics: [] },
};

test('action text round-trips', () => {
  const acts = [
    { type: 'step', dir: 'n' },
    { type: 'blink', dir: 'e' },
    { type: 'shoot', dir: 's' },
    { type: 'flip', x: 12, y: 7 },
    { type: 'wait' },
    { type: 'reset' },
  ];
  assert.equal(encode(acts), 'n Be Ss F12,7 W R');
  assert.deepEqual(decode(encode(acts)), acts);
  assert.throws(() => decode('x'), /bad action/);
});

test('search solves a tiny block room, and the answer replays on puzzle-core', () => {
  const startState = makeState(tiny, {});
  assert.equal(puzzleCore.parseRoom(tiny).errors.length, 0);
  for (const options of [{}, { best: true, weight: 6 }]) {
    const result = search(startState, (state) => state.solved, options);
    assert.ok(result.ok, 'solved');
    const replayed = replay(startState, result.actions);
    assert.ok(replayed.ok, 'replays');
    assert.equal(stats(startState, result.actions).pushes, 2);
    assert.ok(replaySlow(startState, result.actions).ok, 'still solves at 1.5x time');
  }
});

test('search reports an unsolvable room as exhausted, not solved', () => {
  const stuck = structuredClone(tiny);
  stuck.layout = ['#######', '#B...P#', '#...P.#', '#.....#', '###R###']; // stone in a corner
  stuck.spawns = { default: [3, 3] };
  const result = search(makeState(stuck, {}), (state) => state.solved, {});
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'exhausted');
});

test('the free-step region never crosses a plate or an ice tile', () => {
  const startState = makeState(tiny, {});
  const plate = 2 * 7 + 4,
    mark = (/** @type {number} */ cell) => (cell === plate ? 1 : 0);
  const reached = region(startState, {
    w: startState.width,
    held: new Uint8Array(startState.width * startState.height).map((_cell, i) => mark(i)),
    react: new Uint8Array(startState.width * startState.height).map((_cell, i) => mark(i)),
  });
  assert.ok(!reached.idx.includes(plate));
  assert.ok(reached.idx.length > 5);
});

test('latchKeys lists doors with latch or a key lock', async () => {
  const definition = await room('hg_01');
  assert.ok(latchKeys(definition).length >= 1);
  assert.deepEqual(latchKeys(tiny), []);
});

test('every puzzle room has a stored proof file', () => {
  assert.ok(puzzleIds.length >= 14, `${puzzleIds.length} puzzle rooms`);
  for (const id of puzzleIds) assert.ok(existsSync(path.join(ROOT, 'tests/solutions', id + '.json')), id);
});

test('every stored proof replays on puzzle-core, also at 1.5x action time', async () => {
  for (const id of puzzleIds) {
    const definition = await room(id);
    const stored = JSON.parse(readFileSync(path.join(ROOT, 'tests/solutions', id + '.json'), 'utf8'));
    assert.ok(stored.proofs.length >= 2, `${id}: listed relics and all three`);
    for (const proof of stored.proofs) {
      const startState = makeState(definition, { spawn: proof.spawn, relics: proof.relics, flags: proof.flags });
      const acts = decode(proof.actions);
      assert.ok(replay(startState, acts).ok, `${id} ${proof.spawn} [${proof.relics}]`);
      assert.ok(replaySlow(startState, acts).ok, `${id} ${proof.spawn} 1.5x`);
      assert.ok(stats(startState, acts).longestShot <= puzzleCore.MAX_PUZZLE_SHOT);
    }
    assert.equal(stored.unstable.found, 0, `${id}: no unstable state`);
    assert.ok(stored.quality.blocks <= 4, `${id}: blocks`);
  }
});

test('solve.mjs --all --check passes (the gate line)', () => {
  const result = spawnSync(process.execPath, ['tools/solve.mjs', '--all', '--check', '--quiet'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const lines = (result.stdout || '').trim().split('\n');
  const last = lines[lines.length - 1];
  assert.equal(result.status, 0, last);
  assert.match(last, /^solve: \d+ puzzle rooms checked/);
});
