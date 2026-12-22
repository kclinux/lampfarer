// The backup reminder toasts (ARCHITECTURE 3.22 "Export reminders"):
//   - one toast each for: the first save, each sub-boss, the Hollow door, two hours of play since the slot's last export;
//   - never during combat (a sealed room) or a cutscene: the toast waits for a calm moment;
//   - none at all with the backupReminders option off;
//   - the two hours are play time (Game.tally.time): clock time with the game paused does not count.
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/ui.remind.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Scenes, Options, Platform, Game, Play, Save, UI, step, ids, errors } from './ui.lib.mjs';
/** @type {(id: string, value?: string | number | boolean) => void} activates a widget, then two steps */
const act = (id, value) => {
  assert.equal(UI.activate(id, value), true, 'widget ' + id + ' is live: ' + ids().join(' '));
  step();
  step();
};

const { Events } = await import('../../src/core/events.js');
const { translate } = await import('../../src/core/strings.js');
const { Cutscene } = await import('../../src/game/cutscene.js');

// Every toast the HUD asks for, by text.
/** @type {string[]} */
const shown = [];
const realToast = UI.toast;
UI.toast = function (text, options) {
  shown.push(text);
  return realToast.call(UI, text, options);
};
const REMIND = translate('ui.remind.export');
const reminders = () => shown.filter((text) => text === REMIND).length;
const calmSteps = (steps = 40) => {
  for (let i = 0; i < steps; i++) step();
};
const saved = (/** @type {number} */ slot) => Events.emit('save:done', { slot, kind: 'auto' });
let wall = 1797500000000;
Platform.wallTime = () => wall;
const files = [];
Platform.files.saveText = (kind, slot, text) => {
  files.push({ kind, slot, text });
  return true;
};

function startGame() {
  Scenes.go('title');
  step();
  step();
  UI.activate('new');
  step();
  step();
  act('begin');
  assert.equal(Scenes.current, 'play');
  calmSteps();
  assert.equal(UI.top, 'hud', 'the HUD is up: ' + JSON.stringify(UI.snapshot().open));
}

test('backup reminders: none at all with the option off, whatever happens', () => {
  Options.set('backupReminders', false);
  startGame();
  const before = reminders();
  saved(Game.slot);
  calmSteps();
  Events.emit('boss:dead', { kind: 'glasswarden' });
  calmSteps();
  Events.emit('flag:set', { name: 'hollow_open' });
  calmSteps();
  Game.tally.time += 3 * 3600;
  saved(Game.slot);
  calmSteps();
  assert.equal(reminders(), before, 'no reminder toast with backupReminders off');
  assert.deepEqual(errors(), []);
});

test('backup reminders: each toast once, never during combat or a cutscene, two hours of play (not clock time)', () => {
  Options.set('backupReminders', true);
  assert.equal(Save.lastExport(Game.slot), 0, 'slot 0 has never been exported');
  Game.tally.time = 100;
  // The first save in a browser that has never exported the slot.
  let count = reminders();
  saved(Game.slot);
  calmSteps();
  assert.equal(reminders(), count + 1, 'first save: one toast');
  saved(Game.slot);
  calmSteps();
  assert.equal(reminders(), count + 1, 'the next save: no second first-save toast');
  // Each sub-boss: one toast each; the same one again: none. In a fight (a sealed room) the toast waits.
  count = reminders();
  assert.ok(Play.room);
  Play.room.sealed = true;
  Events.emit('boss:dead', { kind: 'glasswarden' });
  calmSteps();
  assert.equal(reminders(), count, 'never during combat');
  Play.room.sealed = false;
  calmSteps();
  assert.equal(reminders(), count + 1, 'after the fight: the sub-boss toast');
  Events.emit('boss:dead', { kind: 'glasswarden' });
  calmSteps();
  assert.equal(reminders(), count + 1, 'the same sub-boss again: none');
  Events.emit('boss:dead', { kind: 'bellowsking' });
  calmSteps();
  assert.equal(reminders(), count + 2, 'another sub-boss: one more');
  // The Hollow door, during a cutscene: it waits until the cutscene ends.
  count = reminders();
  Cutscene.active = 'zz_test_scene';
  Events.emit('flag:set', { name: 'hollow_open' });
  calmSteps();
  assert.equal(reminders(), count, 'never during a cutscene');
  Cutscene.active = null;
  calmSteps();
  assert.equal(reminders(), count + 1, 'after the cutscene: the Hollow door toast');
  Events.emit('flag:set', { name: 'hollow_open' });
  calmSteps();
  assert.equal(reminders(), count + 1, 'the Hollow door once');
  // Two hours of play since the last export.
  assert.equal(Save.write(Game.slot, 'manual'), true);
  assert.equal(Save.exportSlot(Game.slot), true, 'export slot 0');
  const at = Save.lastExportPlay(Game.slot);
  assert.equal(at, Math.floor(Game.tally.time), 'the export keeps the play time of the game it holds');
  count = reminders();
  // The game left open and paused for ten hours: the play-time counter does not move, and no toast.
  UI.open('pause');
  step();
  assert.equal(UI.top, 'pause');
  const t0 = Game.tally.time;
  for (let i = 0; i < 600; i++) step();
  assert.equal(Game.tally.time, t0, 'paused: play time does not run');
  wall += 10 * 3600 * 1000;
  step('cancel');
  calmSteps();
  saved(Game.slot);
  calmSteps();
  assert.equal(reminders(), count, 'ten hours of clock time, no play: no toast');
  Game.tally.time = at + 2 * 3600 - 1;
  saved(Game.slot);
  calmSteps();
  assert.equal(reminders(), count, 'just under two hours of play: no toast');
  Game.tally.time = at + 2 * 3600 + 1;
  saved(Game.slot);
  calmSteps();
  assert.equal(reminders(), count + 1, 'more than two hours of play since the export: one toast');
  Game.tally.time += 3 * 3600;
  saved(Game.slot);
  calmSteps();
  assert.equal(reminders(), count + 1, 'once');
  assert.deepEqual(errors(), []);
});
