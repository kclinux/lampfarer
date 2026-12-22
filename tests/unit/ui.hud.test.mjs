// The HUD:
//   - the talent pick opens on its own in the first room of the first game after the page opens;
//   - the boss's name and bar step back while the hero stands under them or just above;
//   - journal entries that come together are told one after another, and a game begun anew drops those still waiting.
// (The plate behind the quest lines is a matter of drawing only, so it has no test here.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Scenes, Options, Game, State, Play, UI, step, ids, errors } from './ui.lib.mjs';
const { heroUnderBossBar } = await import('../../src/ui/screens/hud.js');
const { Camera } = await import('../../src/gfx/camera.js');
const { VIEW_WIDTH, VIEW_HEIGHT } = await import('../../src/core/const.js');
const { defineCodex } = await import('../../src/core/registry.js');
const { translate } = await import('../../src/core/strings.js');
const { Progress } = await import('../../src/game/progress.js');

// Five entries with no unlock condition, so only the test unlocks them, all in one moment, as meeting Maren does.
const ENTRIES = ['cx_zz_ui_1', 'cx_zz_ui_2', 'cx_zz_ui_3', 'cx_zz_ui_4', 'cx_zz_ui_5'];
/** @type {Record<string, import('../../src/core/registry.js').CodexEntry>} */
const entryMap = {};
ENTRIES.forEach((id, i) => {
  entryMap[id] = { group: 'world', title: 'Entry ' + (i + 1), body: 'Its text.' };
});
defineCodex(entryMap);
/** @type {(id: string, value?: string | number | boolean) => void} activates a widget, then two steps */
const act = (id, value) => {
  assert.equal(UI.activate(id, value), true, 'widget ' + id + ' is live: ' + ids().join(' '));
  step();
  step();
};

test('the first room of the first game of the page offers the talent pick on its own', () => {
  Scenes.go('title');
  step();
  step();
  assert.equal(UI.top, 'title');
  UI.activate('new');
  step();
  step();
  assert.equal(UI.top, 'create');
  act('begin');
  assert.equal(Scenes.current, 'play');
  Game.hero.level = 3;
  Game.hero.talents.length = 0;
  State.touch();
  for (let i = 0; i < 30 && UI.top !== 'talent'; i++) step();
  assert.equal(UI.top, 'talent', 'the pick opens in the first room: ' + JSON.stringify(UI.snapshot().open));
  step('cancel');
  step();
  // Put off once: not again in the same room, again in the next room entered.
  for (let i = 0; i < 30; i++) step();
  assert.notEqual(UI.top, 'talent', 'put off in this room');
  assert.deepEqual(errors(), []);
});

test('the zone under the boss bar is the bottom center, from 60 px above the plate down', () => {
  Camera.sx = VIEW_WIDTH / 2;
  Camera.sy = VIEW_HEIGHT / 2;
  Camera.zoom = 1;
  const at = (/** @type {number} */ x, /** @type {number} */ y) => heroUnderBossBar({ x, y });
  assert.equal(at(VIEW_WIDTH / 2, VIEW_HEIGHT - 20), true, 'at the entry, under the bar');
  assert.equal(at(VIEW_WIDTH / 2 + 200, VIEW_HEIGHT - 110), true, 'just above it');
  assert.equal(at(VIEW_WIDTH / 2, VIEW_HEIGHT - 200), false, 'well above it');
  assert.equal(at(60, VIEW_HEIGHT - 20), false, 'beside it');
  Camera.sx += 300; // the camera moved: the test is in view space
  assert.equal(at(VIEW_WIDTH / 2 + 300, VIEW_HEIGHT - 20), true);
  assert.equal(at(VIEW_WIDTH / 2 - 200, VIEW_HEIGHT - 20), false, 'the same world point is now left of the bar');
});

test('journal entries that come together are told one after another, each in its own line, and push no other news out', () => {
  const reminders = Options.get('backupReminders');
  Options.set('backupReminders', false); // a backup reminder is news of its own, which this test does not count
  Scenes.go('title');
  step();
  State.newGame({ seed: 5 });
  Game.pos.room = 'zz_ui_first';
  assert.equal(Play.start(), true);
  step();
  step();
  assert.deepEqual([Scenes.current, Play.mode, UI.top], ['play', 'playing', 'hud']);
  for (let i = 0; i < 600 && UI.snapshot().toasts.length > 0; i++) step();
  assert.deepEqual(UI.snapshot().toasts, [], 'the news of arriving has run out');
  const lines = ENTRIES.map((id, i) => translate('ui.toast.codex', { title: 'Entry ' + (i + 1) }));
  /** @type {{ text: string, at: number }[]} every toast asked for, and the step it was asked for in */
  const told = [];
  let now = 0;
  const realToast = UI.toast;
  UI.toast = function (text, options) {
    told.push({ text, at: now });
    return realToast.call(UI, text, options);
  };
  try {
    // As meeting Maren: a new task, then five entries, in one step.
    UI.toast('A new task', { duration: 3.5 });
    for (const id of ENTRIES) Progress.unlockCodex(id);
    assert.deepEqual(
      told.map((entry) => entry.text),
      ['A new task', lines[0]],
      'the first entry is told at once, the others wait',
    );
    for (now = 1; now <= 600 && told.length < 1 + lines.length; now++) {
      step();
      if (now <= 205) assert.ok(UI.snapshot().toasts.includes('A new task'), 'the task stays up, step ' + now);
    }
    assert.deepEqual(
      told.slice(1).map((entry) => entry.text),
      lines,
      'every entry in its own line, in the order they came',
    );
    for (let i = 2; i < told.length; i++) {
      const gap = told[i].at - told[i - 1].at;
      assert.ok(gap >= 90 && gap <= 91, 'entries 1.5 s apart: ' + gap + ' steps before ' + told[i].text);
    }
    // A game begun anew (here the same game started again, as a load starts it) drops the entries still waiting.
    const before = told.length;
    Game.codex.clear();
    for (const id of ENTRIES) Progress.unlockCodex(id);
    assert.equal(told.length, before, 'the last entry was just told, so all five wait');
    assert.equal(Play.start(), true);
    for (let i = 0; i < 400; i++) step();
    assert.deepEqual(
      told.slice(before).filter((entry) => lines.includes(entry.text)),
      [],
      'none of them is told in the game begun anew',
    );
  } finally {
    UI.toast = realToast;
    Options.set('backupReminders', reminders);
  }
  assert.deepEqual(errors(), []);
});
