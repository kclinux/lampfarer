// Talent order: a save stores the talents sorted by name, a running game in pick order; no screen may depend on
// either. The journal lists them in the talent tree's order, the same before and after a load.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ctx, properties, Scenes, Game, State, Play, Save, UI, step, ids, errors } from './ui.lib.mjs';
const { Progress } = await import('../../src/game/progress.js');
const { translate } = await import('../../src/core/strings.js');
/** @type {(id: string, value?: string | number | boolean) => void} activates a widget, then two steps */
const act = (id, value) => {
  assert.equal(UI.activate(id, value), true, 'widget ' + id + ' is live: ' + ids().join(' '));
  step();
  step();
};

// A drawing context that keeps every text drawn, in order.
/** @returns {string[]} every text UI.draw drew, in order */
function drawn() {
  /** @type {string[]} */
  const out = [];
  const recorder = new Proxy(function () {}, {
    get(target, key) {
      if (key === 'fillText') {
        return (/** @type {unknown} */ text) => {
          out.push(String(text));
        };
      }
      if (key in properties) return properties[key];
      if (key === 'measureText') return (/** @type {unknown} */ text) => ({ width: String(text).length * 9 });
      if (key === 'canvas') return null;
      return ctx;
    },
    set(target, key, value) {
      properties[key] = value;
      return true;
    },
  });
  UI.draw(/** @type {CanvasRenderingContext2D} */ (/** @type {unknown} */ (recorder))); // records the text it is given
  return out;
}
function journalTalents() {
  UI.open('journal', { tab: 0 });
  step();
  step();
  const names = new Map(Game.hero.talents.map((id) => [translate('talent.' + id + '.name'), id]));
  const order = drawn()
    .filter((name) => names.has(name))
    .map((name) => names.get(name));
  UI.close('journal');
  step();
  return order;
}

test('the journal lists talents in the order of the tree, the same before and after a save and a load', () => {
  Scenes.go('title');
  step();
  step();
  UI.activate('new');
  step();
  step();
  act('begin');
  assert.equal(Scenes.current, 'play');
  assert.equal(Game.hero.cls, 'emberwright');
  Game.hero.level = 12;
  State.touch();
  // Picks whose pick order is not their name order (by name, ew_12a comes first).
  for (const id of ['ew_3b', 'ew_6a', 'ew_9a', 'ew_12a']) assert.equal(Progress.pickTalent(id), true, id);
  for (let i = 0; i < 3; i++) step();
  if (UI.isOpen('talent')) UI.close('talent');
  const before = journalTalents();
  assert.deepEqual(before, ['ew_3b', 'ew_6a', 'ew_9a', 'ew_12a'], 'tier by tier');
  assert.equal(Play.save('manual'), true);
  const result = Save.load(Game.slot);
  assert.ok(result.ok, JSON.stringify(result));
  Play.start();
  step();
  step();
  assert.notDeepEqual(
    Game.hero.talents,
    ['ew_3b', 'ew_6a', 'ew_9a', 'ew_12a'],
    'the save stored another order (by name): ' + Game.hero.talents.join(' '),
  );
  assert.deepEqual(journalTalents(), before, 'the same order after the load');
  assert.deepEqual(errors(), []);
});
