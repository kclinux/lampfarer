// Levels: free-aim geometry of the secret crystal switches (LEVELS 6, "Sealed against free aim").
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SECRETS, sealed, window, cardinal, MIN_MARGIN, entryDirs, aimMargin } from '../../tools/lib/solver/shots.mjs';

const ROOMS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/world/rooms');
const room = async (/** @type {string} */ id) =>
  (await import(pathToFileURL(path.join(ROOMS, id + '.js')).href)).default;

/**
 * Puts characters into a copy of a room's layout.
 * @template {{ layout: string[] }} T
 * @param {T} definition the room
 * @param {[number, number, string][]} cells [x, y, character] triples
 * @returns {T} the copy
 */
function patch(definition, cells) {
  const copy = structuredClone(definition);
  copy.layout = copy.layout.slice();
  for (const [x, y, character] of cells) {
    copy.layout[y] = copy.layout[y].slice(0, x) + character + copy.layout[y].slice(x + 1);
  }
  return copy;
}

for (const secret of SECRETS) {
  test(`secret ${secret.room}: the intended shot works ${secret.needs ? 'with ' + secret.needs + ' only' : ''}, without a fine angle`, async () => {
    const definition = await room(secret.room);
    const cardinalShot = cardinal(definition, secret);
    assert.equal(cardinalShot.withRelic, true);
    assert.equal(cardinalShot.without, false);
    const shotWindow = window(definition, secret);
    // margin: how far the aim may stray either side of straight, from every hero center in the
    // stand tile, at the shortest class range, under the game's shot rule (a point; a mirror turns
    // the shot by the face it entered and it leaves the tile center cardinally)
    assert.ok(shotWindow.margin >= MIN_MARGIN, `aim ±${shotWindow.margin} deg`);
    assert.ok(shotWindow.centerMargin >= 2 * MIN_MARGIN, `aim ±${shotWindow.centerMargin} deg from the tile center`);
    const margin = aimMargin(definition, secret, secret.from[0] + 0.5, secret.from[1] + 0.5);
    assert.equal(Math.min(-margin.low, margin.high), shotWindow.centerMargin);
    if (secret.needs) {
      assert.equal(
        sealed(definition, secret.at, { group: secret.group }),
        null,
        'no free-aim shot reaches it without the relic',
      );
    }
  });
}

test('sealed() finds the corner shot the phase-1 layouts allowed (cf_03, ho_02, tw_07)', async () => {
  /** @type {Record<string, [number, number, string][]>} */
  const old = {
    cf_03: [
      [13, 3, '.'],
      [14, 3, '.'],
    ],
    ho_02: [
      [9, 4, '.'],
      [10, 4, '.'],
    ],
    tw_07: [
      [7, 4, '.'],
      [9, 4, '.'],
      [7, 5, '.'],
      [9, 5, '.'],
    ],
  };
  for (const [id, cells] of Object.entries(old)) {
    const secret = SECRETS.find((candidate) => candidate.room === id);
    assert.ok(secret);
    const leak = sealed(patch(await room(id), cells), secret.at, { group: secret.group });
    assert.ok(leak, `${id}: the old layout leaks`);
  }
});

test('sealed() treats tiles the hero cannot reach as no place to shoot from', async () => {
  // tw_07's switch corridor (8,2),(8,3) is walled in: standing there would reach the switch
  const secret = SECRETS.find((candidate) => candidate.room === 'tw_07');
  assert.ok(secret);
  assert.equal(sealed(await room('tw_07'), secret.at, { group: secret.group }), null);
});

test('freeAim() casts only rays that cross a target and loses nothing a shot can change (cf_06, tw_05)', async () => {
  const puzzleCore = await import('../../src/world/puzzle-core.js');
  const { freeAim } = await import('../../tools/lib/solver/shots.mjs');
  for (const id of ['cf_06', 'tw_05']) {
    for (const relics of [{}, { kindle: true, windstep: true, prism: true }]) {
      const state = puzzleCore.createState(await room(id), { relics });
      const tiles = [];
      for (let i = 0; i < state.width * state.height; i++) {
        if (puzzleCore.TILE_WALK[state.tiles[i]] && state.solidAt[i] < 0) tiles.push(i);
      }
      const all = freeAim(state, tiles, { allAngles: true, substeps: 3 }),
        fast = freeAim(state, tiles, { substeps: 3 });
      const changes = (/** @type {{ objectIndex: number }} */ event) => {
        const object = state.objects[event.objectIndex];
        return (
          !!object &&
          (object.type === 'switch' ||
            (relics.kindle && (object.type === 'brazier' || object.type === 'bramble')) ||
            (relics.prism && object.type === 'mirror'))
        );
      };
      for (const [key, event] of all) {
        if (!changes(event)) continue;
        const fastEvent = fast.get(key);
        assert.ok(fastEvent, `${id} ${key}: reached with every angle, missed with target rays`);
        assert.deepEqual(
          [fastEvent.rays, fastEvent.clean, fastEvent.degrees, fastEvent.from],
          [event.rays, event.clean, event.degrees, event.from],
          `${id} ${key}`,
        );
      }
    }
  }
});

test('the mirror rule: the way in is the face crossed; the larger axis only across a corner', () => {
  // steep shot (mostly north) entering a mirror from the west: by the face it goes east
  assert.deepEqual(entryDirs(4, 5, 5, 5, 0.3, -0.95, false), ['e']);
  // the tile before was crossed for less than a sub-step: the game may have crossed two faces at once
  assert.deepEqual(entryDirs(4, 5, 5, 5, 0.3, -0.95, true), ['e', 'n']);
  // no doubt when the face and the larger axis agree
  assert.deepEqual(entryDirs(5, 6, 5, 5, 0.3, -0.95, true), ['n']);
});
