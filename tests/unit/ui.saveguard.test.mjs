// The UI screens' guards around the save:
//   - the name field takes and sends exactly what the save keeps (the save module's rule, not a copy);
//   - no way into New Game takes a slot that holds anything without a question that names the hero and
//     level, with No in front, whatever key is held down;
//   - a save that did not work shows on the HUD, in the slot picker and on the title, and the pause
//     menu's Save says so in words, with what to do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ctx,
  stored,
  Scenes,
  Platform,
  Game,
  State,
  Play,
  Save,
  UI,
  input,
  step,
  widget,
  ids,
  errors,
} from './ui.lib.mjs';
import { accepted } from './save.lib.mjs';
const lib = await import('../../src/ui/screens/_lib.js');
const { translate } = await import('../../src/core/strings.js');
/** @type {(id: string, value?: string | number | boolean) => void} activates a widget, then two steps */
const act = (id, value) => {
  assert.equal(UI.activate(id, value), true, 'widget ' + id + ' is live: ' + ids().join(' '));
  step();
  step();
};

/** @type {{ kind: string, slot: number, text: string }[]} every file the export wrote */
const exported = [];
Platform.files.saveText = (kind, slot, text) => {
  exported.push({ kind, slot, text });
  return true;
};
// A fresh browser: nothing stored.
function wipe() {
  stored.clear();
  Save.init();
  Save.refresh();
  if (Scenes.current !== 'title') Play.quitToTitle();
  UI.closeAll();
  Scenes.go('title');
  step();
  step();
}
/**
 * Opens the create screen for a slot, types the name (when there is one) and begins.
 * @param {number} slot the slot
 * @param {string} [name] the name to type
 * @param {Record<string, unknown>} [extra] more for the screen's params
 */
function create(slot, name, extra) {
  UI.open('create', Object.assign({ slot }, extra || {}));
  step();
  step();
  if (name !== undefined) act('name', name);
  act('begin');
}
function full() {
  wipe();
  const names = ['Ash', 'Bryn', 'Cole'];
  for (let i = 0; i < 3; i++) {
    create(i, names[i]);
    assert.equal(Scenes.current, 'play');
    Game.hero.level = i + 2;
    State.touch();
    assert.equal(Play.save('manual'), true);
    Play.quitToTitle();
    step();
  }
  Save.refresh();
  assert.deepEqual(
    Save.summaries().map((summary) => summary && summary.name),
    names,
  );
}

test('the name rule is the one the save module keeps: the longest name, the characters and the trim', () => {
  // The longest name the field allows is the longest the save keeps, found from the save module.
  const max = lib.nameMax();
  const keeps = (/** @type {string} */ name) => {
    const state = State.blank();
    state.hero.name = name;
    const result = Save.parse(Save.serialize(state));
    return result.ok && result.save.hero.name === name && !result.fixed.includes('hero.name');
  };
  assert.equal(keeps('A'.repeat(max)), true);
  assert.equal(keeps('A'.repeat(max + 1)), false);
  for (const character of ['a', 'Z', '7', ' ', '-']) {
    assert.equal(lib.NAME_CHARACTER_FILTER.test(character), keeps('A' + character + 'A'), character);
  }
  for (const character of ['_', '!', '<', '\u00e9', '\u0000', '"', '\u202e']) {
    assert.equal(lib.NAME_CHARACTER_FILTER.test(character), false, JSON.stringify(character));
  }
  assert.deepEqual(['Bob ', ' Bob', '  Bob  Vale ', ' ', '', '-'].map(lib.heroName), [
    'Bob',
    'Bob',
    'Bob Vale',
    null,
    null,
    '-',
  ]);
});

test('in the creation screen, names with spaces at the ends, only spaces, the longest, and bad characters', () => {
  wipe();
  // A sensible default, which the save keeps.
  UI.open('create', { slot: 0 });
  step();
  step();
  assert.equal(widget('name').value, 'Warden');
  UI.close('create');
  const cases = [
    { typed: '  Bob ', saved: 'Bob', slot: 0 },
    { typed: ' Ash  Vale', saved: 'Ash Vale', slot: 1 },
    { typed: 'Abcdefghijklmnopqrstuvwxyz', saved: 'Abcdefghijklmnopqrstuvwxyz'.slice(0, lib.nameMax()), slot: 2 },
  ];
  for (const testCase of cases) {
    UI.open('create', { slot: testCase.slot });
    step();
    step();
    act('name', testCase.typed);
    assert.equal(
      /** @type {string} */ (widget('name').value).length <= lib.nameMax(),
      true,
      'never longer than the save keeps',
    );
    act('class', 1); // the focus leaves the field: it shows what will be saved
    assert.equal(
      widget('name').value,
      testCase.saved,
      'the field shows the saved name: ' + JSON.stringify(testCase.typed),
    );
    act('begin');
    assert.equal(Scenes.current, 'play', 'Begin starts the game');
    assert.equal(Game.hero.name, testCase.saved);
    assert.equal(Play.save('manual'), true, 'and the game saves: ' + JSON.stringify(testCase.typed));
    const sum = Save.summaries()[testCase.slot];
    assert.ok(sum, 'the slot shows a save: ' + JSON.stringify(testCase.typed));
    assert.equal(sum.name, testCase.saved);
    Play.quitToTitle();
    step();
  }
  // Characters outside the rule never get in; only spaces are refused in words.
  wipe();
  UI.open('create', { slot: 0 });
  step();
  step();
  act('name', 'Ab_c!<d>\u00e9"');
  assert.equal(widget('name').value, 'Abcd');
  for (const bad of ['   ', '']) {
    act('name', bad);
    act('begin');
    assert.deepEqual([UI.top, Scenes.current], ['create', 'title'], 'refused: ' + JSON.stringify(bad));
    assert.ok(
      UI.snapshot().toasts.some(
        (text) =>
          text === translate('ui.create.badname') || JSON.stringify(text).includes(translate('ui.create.badname')),
      ),
      'a plain message',
    );
    assert.equal(UI.snapshot().focused, 'name', 'the focus goes back to the name');
  }
  UI.draw(ctx);
  UI.close('create');
  assert.deepEqual(errors(), []);
});

test('with every slot in use, no way into New Game takes a slot without a yes that names the game', () => {
  full();
  const before = JSON.stringify(Save.summaries());
  const same = () => assert.equal(JSON.stringify(Save.summaries()), before, 'no slot changed');
  // 1. The title's New Game opens the slot picker, not a game.
  UI.activate('new');
  step();
  step();
  assert.deepEqual([UI.top, Scenes.current], ['slots', 'title']);
  // 2. New on a used slot asks, naming the hero and the level, with Cancel in front.
  act('slot0');
  act('a_new');
  const question = widget('g_text').text;
  assert.ok(question.includes('Ash') && question.includes('level 2'), question);
  assert.equal(UI.snapshot().focused, 'g_cancel');
  // 3. The confirm button held down (the gamepad's A, Enter): it presses Cancel once, nothing more.
  input.actions.confirm = true;
  for (let i = 0; i < 40; i++) step();
  input.actions.confirm = false;
  step();
  assert.deepEqual([UI.top, Scenes.current], ['slots', 'title']);
  assert.ok(ids().includes('slot0'), 'back at the cards');
  same();
  // 4. Enter pressed again and again from the title: never past a question.
  UI.close('slots');
  step();
  for (let i = 0; i < 30; i++) step('confirm');
  assert.equal(Scenes.current, 'title');
  same();
  for (let i = 0; i < 4; i++) {
    if (UI.top === 'title') break;
    step('cancel');
  }
  // 5. Creation opened straight on a used slot, or with no slot and none free: Begin asks first.
  for (const params of [{ slot: 1 }, {}]) {
    UI.open('create', params);
    step();
    step();
    act('begin');
    assert.equal(Scenes.current, 'title');
    const prompt = widget('g_text').text,
      sum = Save.summaries()[params.slot === 1 ? 1 : 0];
    assert.ok(sum && sum.name !== undefined, 'the slot shows a named game');
    assert.ok(prompt.includes(sum.name) && prompt.includes('level ' + sum.level), prompt);
    assert.equal(UI.snapshot().focused, 'g_cancel');
    act('g_cancel');
    assert.ok(ids().includes('begin'), 'Cancel goes back to creation');
    step('cancel');
    step();
  }
  same();
  // 6. The new-game helper itself refuses a used slot when nobody said yes.
  assert.equal(lib.startNewGame({ slot: 2 }), false);
  assert.equal(Scenes.current, 'title');
  same();
  // 7. With a yes: through the slot picker, then Begin, and no second question.
  UI.open('slots', { mode: 'new' });
  step();
  act('slot2');
  act('a_new');
  act('g_yes');
  assert.equal(UI.top, 'create');
  act('name', 'Dara');
  act('begin');
  assert.equal(Scenes.current, 'play');
  assert.equal(Game.slot, 2);
  Play.save('manual');
  const sum = Save.summaries()[2];
  assert.ok(sum, 'slot 2 shows a save');
  assert.equal(sum.name, 'Dara');
  Play.quitToTitle();
  step();
  // 8. And through creation's own question.
  UI.open('create', { slot: 1 });
  step();
  step();
  act('name', 'Eli');
  act('begin');
  act('g_yes');
  assert.deepEqual([Scenes.current, Game.slot, Game.hero.name], ['play', 1, 'Eli']);
  Play.quitToTitle();
  step();
  assert.deepEqual(errors(), []);
});

test('a refused save shows on the HUD, the slot cards and the title; pause Save says so and offers Export', () => {
  wipe();
  create(0, 'Fen');
  assert.equal(Play.save('manual'), true);
  assert.equal(lib.notSaved(), false);
  // A newer version's text in the backup: the slot is locked and every save is refused (not a storage failure).
  stored.set('lf1d.slot0.bak', JSON.stringify({ format: Save.FORMAT, v: 99 }));
  Save.refresh();
  Game.res.glim += 5;
  State.touch();
  UI.open('pause');
  step();
  step();
  act('save');
  assert.equal(Save.health, 'ok', 'storage itself works');
  assert.equal(lib.saveFail(0), 'locked');
  assert.equal(lib.notSaved(), true, 'the HUD shows Not saved');
  assert.ok(ids().includes('f_text'), 'Save said it did not work: ' + ids().join(' '));
  assert.equal(widget('f_text').text, translate('ui.save.failed.locked'));
  assert.equal(UI.snapshot().focused, 'f_export', 'with Export in front');
  UI.draw(ctx);
  act('f_export');
  const last = exported[exported.length - 1];
  const result = Save.parse(last.text);
  assert.ok(
    result.ok && result.save.res.glim === Game.res.glim,
    'the file holds the game as it is now, not the older slot',
  );
  // Quit asks first while the game is not saved.
  act('quit');
  assert.ok(ids().includes('g_export') && ids().includes('g_yes'), 'Quit asks: ' + ids().join(' '));
  act('g_yes');
  assert.equal(Scenes.current, 'title');
  // The title and the slot cards still know.
  assert.equal(lib.saveFail(0), 'locked');
  UI.draw(ctx);
  UI.open('slots', { mode: 'load' });
  step();
  UI.draw(ctx);
  UI.close('slots');
  // A storage failure: the pause Save says what to do there too.
  UI.activate('continue');
  step();
  const real = Platform.storage.check;
  Platform.storage.check = () => 'session';
  Save.init();
  UI.open('pause');
  step();
  step();
  act('save');
  assert.equal(widget('f_text').text, translate('ui.save.failed.storage'));
  act('f_back');
  assert.ok(ids().includes('save'));
  UI.close('pause');
  Platform.storage.check = real;
  Save.init();
  Play.quitToTitle();
  step();
  assert.deepEqual(errors(), []);
});

// When saving stops working, every Export of the slot in play sends the game in play, not the
// last save that reached storage; and only an export of the game in play moves its reminder clock.
test('with storage failing, the notice, the slot picker and "Export first" all export the game in play', () => {
  wipe();
  create(0, 'Gale');
  assert.equal(Play.save('manual'), true);
  const stored0 = accepted(Save.parse(stored.get('lf1d.slot0'))).save.res.glim;
  // Another page fills the shared store: every write is refused from now on.
  const realSet = localStorage.setItem;
  localStorage.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  try {
    Game.res.glim += 777;
    Game.tally.time += 600;
    State.touch();
    assert.equal(Play.save('auto'), false, 'the save is refused: storage');
    assert.notEqual(Save.health, 'ok');
    assert.equal(lib.notSaved(), true);
    assert.equal(
      accepted(Save.parse(stored.get('lf1d.slot0'))).save.res.glim,
      stored0,
      'the slot still holds the older game',
    );
    const fileGlim = () => {
      const result = Save.parse(exported[exported.length - 1].text);
      assert.equal(result.ok, true);
      return result.save.res.glim;
    };
    // The notice the HUD opens by itself at the first calm moment, with Export in front.
    for (let i = 0; i < 60 && UI.top !== 'saveinfo'; i++) step();
    assert.equal(UI.top, 'saveinfo', 'the storage notice opens: ' + JSON.stringify(UI.snapshot().open));
    assert.equal(UI.snapshot().focused, 'export');
    let count = exported.length;
    act('export');
    assert.equal(exported.length, count + 1);
    assert.equal(fileGlim(), Game.res.glim, 'the notice exports the game in play');
    assert.notEqual(fileGlim(), stored0);
    assert.equal(Save.lastExportPlay(0), Math.floor(Game.tally.time), 'the reminder clock is the game in play');
    // The slot picker's Export on the slot in play.
    UI.open('slots', { mode: 'load' });
    step();
    step();
    act('slot0');
    count = exported.length;
    act('a_export');
    assert.equal(exported.length, count + 1);
    assert.equal(fileGlim(), Game.res.glim, 'the slot picker exports the game in play');
    // "Export first" in the question before a New Game over the slot in play.
    UI.close('slots');
    UI.open('slots', { mode: 'new' });
    step();
    step();
    act('slot0');
    act('a_new');
    assert.ok(ids().includes('g_export'), 'New Game over the slot in play asks, with Export first: ' + ids().join(' '));
    count = exported.length;
    act('g_export');
    assert.equal(exported.length, count + 1);
    assert.equal(fileGlim(), Game.res.glim, '"Export first" exports the game in play');
    UI.closeAll();
  } finally {
    localStorage.setItem = realSet;
    Save.init();
  }
  Play.quitToTitle();
  step();
  assert.deepEqual(errors(), []);
});

test("an export moves the slot's reminder clock only when the file holds the game in play", () => {
  /** @type {Map<string, string>} */
  const data = new Map();
  /** @type {Parameters<typeof Save.writeWith>[0]} */
  const store = {
    get: (key) => data.get(key) ?? null,
    set: (key, text) => {
      data.set(key, String(text));
      return true;
    },
    remove: (key) => {
      data.delete(key);
      return true;
    },
  };
  const raw = accepted(Save.parse(exported[exported.length - 1].text)).save;
  const game = Save.toState(raw);
  game.tally.time = 1000;
  assert.deepEqual(Save.writeWith(store, 0, game, 'manual'), { ok: true });
  /** @type {(slot: number, over?: object) => import('../../src/game/state.js').GameState} */
  const live = (slot, over) => Object.assign(Save.toState(raw), { slot }, over || {});
  /** @type {(time: number, extra?: object) => import('../../src/game/state.js').GameState} */
  const stateAt = (time, extra) => {
    const state = live(0, extra);
    state.tally.time = time;
    return state;
  };
  assert.deepEqual(
    Save.exportRecord(store, 0, 'save', stateAt(1500)),
    { played: 1000 },
    "the same game, saved earlier: the copy's play time",
  );
  assert.deepEqual(Save.exportRecord(store, 0, 'live', stateAt(1500)), { played: 1500 }, 'the game in play');
  assert.equal(
    Save.exportRecord(store, 0, 'save', stateAt(1500, { hero: Object.assign({}, raw.hero, { name: 'Other' }) })),
    null,
    'another game in the slot: nothing recorded',
  );
  assert.equal(
    Save.exportRecord(store, 0, 'save', stateAt(10)),
    null,
    'a stored copy ahead of the game in play is another game',
  );
  assert.equal(
    Save.exportRecord(store, 0, 'live', stateAt(1500, { slot: 1 })),
    null,
    "the game in play is not this slot's",
  );
  assert.deepEqual(Save.exportRecord(store, 0, 'save', null), { played: 1000 }, "no game in play: the slot's own game");
  assert.deepEqual(
    Save.exportRecord(store, 0, 'save', live(2)),
    { played: 1000 },
    "another slot in play: the slot's own game",
  );
  assert.equal(Save.exportRecord(store, 1, 'save', live(1)), null, 'the slot in play holds nothing: nothing recorded');
});
