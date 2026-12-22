// The Great Lantern's plaque (hg_01, sign `great_lantern`): it reads "Dark for twenty-four years." while the
// lantern is dark, and its `textLit` line once the Colossus falls and the lantern is drawn lit. Both lines are
// room text: they resolve through Strings (room.hg_01.sign.18.11.text / .textLit), so a strings file can reword them.
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/objects.plaque.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Registry, defineStrings } from '../../src/core/registry.js';
import { TILE } from '../../src/core/const.js';
import { Game } from '../../src/game/state.js';
import { UI } from '../../src/ui/ui.js';
import { Room } from '../../src/world/room.js';
import hg01 from '../../src/world/rooms/hg_01.js';

const { lanternLit } = await import('../../src/world/objects/sign.js');

/** @typedef {import('../../src/world/objects.js').WorldObject} WorldObject */
/** @typedef {import('../../src/world/puzzle-core.js').ObjectSpec} ObjectSpec */

/**
 * A sign built by hand where a room would build it.
 * @param {ObjectSpec} spec the sign's params from the room data
 * @param {number} x center x, px
 * @param {number} y center y, px
 * @returns {WorldObject} the sign
 */
function handSign(spec, x, y) {
  // A deliberate stand-in: it has only the fields the sign's init and interact read; the room adds the rest.
  return /** @type {WorldObject} */ (
    /** @type {unknown} */ ({ type: 'sign', params: spec, tileX: spec.x, tileY: spec.y, x, y, data: null })
  );
}

test('the Great Lantern plaque reads the lit line once the lantern is lit', () => {
  const plaque = hg01.objects.find((object) => object.type === 'sign' && object.id === 'great_lantern');
  assert.ok(plaque, 'hg_01 has the plaque');
  assert.equal(plaque.textLit, 'The Great Lantern. Lit again, after twenty-four years.');
  /** @type {string[]} */
  const shown = [];
  const real = UI.toast;
  UI.toast = (text) => {
    shown.push(text);
  };
  try {
    const definition = Registry.get('object', 'sign');
    assert.ok(
      definition && definition.init && definition.interact,
      'the sign object is registered with init and interact',
    );
    const sign = handSign(plaque, (plaque.x + 0.5) * TILE, (plaque.y + 0.5) * TILE);
    // A deliberate stand-in: a room with only its id and the real text lookup, which is all a sign reads.
    const room = /** @type {Room} */ (/** @type {unknown} */ ({ id: 'hg_01', text: Room.prototype.text }));
    definition.init(sign, room);
    Game.flags.delete('boss.colossus.dead');
    assert.equal(lanternLit(), false);
    definition.interact(sign, room);
    Game.flags.add('boss.colossus.dead');
    assert.equal(lanternLit(), true);
    definition.interact(sign, room);
    // Room text: a strings table can reword the lit line, like any sign's text.
    defineStrings('en', { 'room.hg_01.sign.18.11.textLit': 'Reworded lit line.' });
    definition.interact(sign, room);
    Game.flags.delete('boss.colossus.dead');
    definition.interact(sign, room);
    assert.deepEqual(shown, [
      'The Great Lantern. Dark for twenty-four years.',
      'The Great Lantern. Lit again, after twenty-four years.',
      'Reworded lit line.',
      'The Great Lantern. Dark for twenty-four years.',
    ]);
    // Any other sign keeps its one line.
    const post = hg01.objects.find(
      (candidate) => candidate.type === 'sign' && candidate.text === 'West: the Thornwood.',
    );
    assert.ok(post);
    const postSign = handSign(post, 0, 0);
    definition.init(postSign, room);
    Game.flags.add('boss.colossus.dead');
    definition.interact(postSign, room);
    assert.equal(shown[shown.length - 1], 'West: the Thornwood.');
  } finally {
    UI.toast = real;
    Game.flags.delete('boss.colossus.dead');
  }
});
