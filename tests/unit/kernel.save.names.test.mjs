// One rule for a hero's name, in one place: Save.NAME_MAX and
// Save.nameOk (src/game/save.js). This file holds the three users of the rule together: State.newGame, the save
// module's own sanitize, and the name field of the creation screen (src/ui/screens/_lib.js, read here as the
// field's code and nothing else of the screens). Every name nameOk accepts is taken, saved and loaded unchanged;
// every name it refuses is either cleaned or refused, by New Game and by the field, and repaired by sanitize.
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/kernel.save.names.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// The screens draw on a canvas; nothing here draws, so a stand-in that accepts every call is enough.
/** @type {{ globalAlpha: number, lineWidth: number, [key: string | symbol]: unknown }} */
const properties = { globalAlpha: 1, lineWidth: 1 };
/** @type {unknown} the stand-in; whatever the code asks of it */
const ctx = new Proxy(function () {}, {
  get(target, key) {
    if (key in properties) return properties[key];
    if (key === 'measureText') return (/** @type {unknown} */ text) => ({ width: String(text).length * 9 });
    if (key === 'canvas') return null;
    return ctx;
  },
  set(target, key, value) {
    properties[key] = value;
    return true;
  },
  apply() {
    return ctx;
  },
});
// A stand-in with only what the code under test calls.
globalThis.document = /** @type {Document} */ (
  /** @type {unknown} */ ({
    createElement() {
      return {
        width: 0,
        height: 0,
        getContext() {
          return ctx;
        },
      };
    },
  })
);
const stored = new Map();
globalThis.localStorage = /** @type {Storage} */ ({
  getItem: (key) => (stored.has(key) ? stored.get(key) : null),
  setItem: (key, value) => {
    stored.set(key, String(value));
  },
  removeItem: (key) => {
    stored.delete(key);
  },
  key: (index) => [...stored.keys()][index] ?? null,
  get length() {
    return stored.size;
  },
});

const { defineRoom } = await import('../../src/core/registry.js');
const { Log } = await import('../../src/core/errors.js');
const { Platform } = await import('../../src/core/platform/platform.js');
const { Scenes } = await import('../../src/core/scenes.js');
const { Game, State } = await import('../../src/game/state.js');
const { Play } = await import('../../src/game/play.js');
const { Save } = await import('../../src/game/save.js');
const { installSave } = await import('../../src/game/savewire.js');
const field = await import('../../src/ui/screens/_lib.js');

Log.quiet = true;
Play.headless = true;
Platform.window.onHidden = () => {};
Platform.window.warnOnClose = () => {};
const WALL = '#'.repeat(24);
const layout = [WALL];
for (let y = 1; y <= 12; y++) layout.push('#' + '.'.repeat(22) + '#');
layout.push(WALL);
defineRoom({
  id: 'hg_01',
  name: 'hg_01',
  region: 'hearthglade',
  w: 24,
  h: 14,
  layout,
  objects: [],
  spawns: { default: [4, 6] },
  props: {},
  hints: [],
  onEnter: null,
});
installSave();
Scenes.define('title', {});
Scenes.define('play', {});

// Every text of up to three characters over an alphabet that holds each kind of character the rule tells apart,
// then the lengths around the limit and the lengths around the 64 that is read before any trimming.
function corpus() {
  const alpha = ['A', 'z', '7', ' ', '-', '_', '\u00e9', '\t', '\u00a0', '<'];
  const out = [''];
  for (const first of alpha) {
    out.push(first);
    for (const second of alpha) {
      out.push(first + second);
      for (const third of alpha) out.push(first + second + third);
    }
  }
  const max = Save.NAME_MAX;
  for (const length of [max - 1, max, max + 1, max + 2, 63, 64, 65, 200]) {
    const name = 'Ab-9 '.repeat(50).slice(0, length - 1) + 'x';
    out.push(
      name,
      ' ' + name,
      name + ' ',
      ' ' + name + ' ',
      '  ' + name.slice(2),
      name.slice(0, length - 2) + '  ',
      name.replace('-', '_'),
      'x'.repeat(length),
      ' '.repeat(length),
    );
  }
  out.push(
    'Pip  Ashdown',
    'Bob ',
    ' Bob',
    'A  B',
    'constructor',
    '__proto__',
    'Zo\u00eb',
    'a\nb',
    'a\u200bb',
    '\ufeffBob',
    'Bob\u0000',
    '\ud83d\ude00',
    'null',
    'undefined',
  );
  return out;
}
const withName = (/** @type {string} */ name) => {
  const state = State.blank();
  state.hero.name = name;
  state.hero.hp = 1;
  state.hero.aether = 0;
  return state;
};

test('name rule: NAME_MAX and nameOk say what the rule is', () => {
  assert.equal(Save.NAME_MAX, 14);
  assert.equal(Save.nameOk('A'.repeat(Save.NAME_MAX)), true);
  assert.equal(Save.nameOk('A'.repeat(Save.NAME_MAX + 1)), false);
  assert.equal(Save.nameOk(Save.DEFAULT_NAME), true, 'the fallback name is itself a legal name');
  for (const good of ['A', 'z', '7', '-', 'A B', 'A  B', 'Pip Ashdown', 'a-b-c', '- -']) {
    assert.equal(Save.nameOk(good), true, JSON.stringify(good));
  }
  for (const bad of [
    '',
    ' ',
    'Bob ',
    ' Bob',
    '\tBob',
    'Bob\n',
    'B_b',
    'B\u00f6b',
    'Bob!',
    '\u00a0',
    null,
    undefined,
    3,
    true,
    ['Bob'],
    { length: 3 },
    new String('Bob'),
  ]) {
    assert.equal(Save.nameOk(bad), false, JSON.stringify(bad));
  }
  // Character by character, for every code up to U+017F and a few beyond: exactly the letters A to Z in both cases, the digits, the space and the hyphen.
  const allowed = new Set('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 -');
  const codes = [];
  for (let code = 0; code < 0x180; code++) codes.push(code);
  codes.push(0x2000, 0x2028, 0x202e, 0x3000, 0xfeff, 0xd83d, 0xff21);
  for (const code of codes) {
    const character = String.fromCharCode(code);
    assert.equal(Save.nameOk('A' + character + 'A'), allowed.has(character), 'U+' + code.toString(16));
    assert.equal(
      field.NAME_CHARACTER_FILTER.test(character),
      allowed.has(character),
      'the field takes the same characters: U+' + code.toString(16),
    );
  }
  assert.equal(field.nameMax(), Save.NAME_MAX, 'the field takes names as long as the rule allows and no longer');
});

test('name rule: State.newGame, Save.sanitize and the name field agree with nameOk on every name', () => {
  const names = corpus();
  let kept = 0,
    cleaned = 0,
    refused = 0;
  for (const name of names) {
    const label = JSON.stringify(name);
    const ok = Save.nameOk(name);
    // --- State.newGame
    State.newGame({ name });
    const got = Game.hero.name;
    assert.equal(Save.nameOk(got), true, label + ': New Game never leaves a name the rule refuses');
    // --- Save.sanitize, on a stored text that holds the name as it is
    const result = Save.parse(Save.serialize(withName(name)));
    assert.equal(result.ok, true, label);
    assert.equal(Save.nameOk(result.save.hero.name), true, label + ': a loaded name is one the rule accepts');
    const repaired = result.fixed.indexOf('hero.name') >= 0;
    // --- the field
    const typed = field.heroName(name);
    assert.ok(typed === null || Save.nameOk(typed), label + ': the field never submits a name the rule refuses');
    if (ok) {
      kept++;
      assert.equal(got, name, label + ': New Game takes it unchanged');
      assert.equal(repaired, false, label + ': the save does not repair it');
      assert.equal(result.save.hero.name, name, label + ': it loads unchanged');
      // The field may tidy a legal name (it folds a run of spaces into one); it never refuses one.
      assert.notEqual(typed, null, label + ': the field does not refuse a legal name');
      assert.equal(typed, field.cleanName(name), label);
    } else {
      assert.equal(repaired, true, label + ': the save has to repair it, so it must never get into a game');
      const trimmed = typeof name === 'string' && name.length <= 64 ? name.trim() : '';
      if (Save.nameOk(trimmed)) {
        cleaned++;
        assert.equal(got, trimmed, label + ': New Game cleans it');
        assert.equal(result.save.hero.name, trimmed, label + ': so does a load');
      } else {
        refused++;
        assert.equal(got, Save.DEFAULT_NAME, label + ': New Game refuses it and keeps the default');
        assert.equal(result.save.hero.name, Save.DEFAULT_NAME, label);
      }
      // The field: cleaned or refused, never passed on as typed.
      assert.notEqual(typed, name, label + ': the field does not pass it on as typed');
    }
  }
  assert.ok(kept > 100 && cleaned > 100 && refused > 100, [names.length, kept, cleaned, refused].join(' '));
});

test('name rule: every name nameOk accepts is saved and loaded unchanged through the real wiring', (context) => {
  let count = 0;
  for (const name of corpus()) {
    if (!Save.nameOk(name)) continue;
    State.newGame({ name, slot: count % 3 });
    assert.equal(Play.start(), true);
    assert.equal(Play.save('manual'), true, JSON.stringify(name));
    const sum = Save.summaries()[count % 3];
    assert.ok(sum, JSON.stringify(name) + ': the slot shows a save');
    assert.equal(sum.name, name);
    Play.quitToTitle();
    const result = Save.load(count % 3);
    assert.deepEqual([result.ok, result.fixes], [true, 0], JSON.stringify(name));
    assert.equal(Game.hero.name, name);
    State.active = false;
    count++;
  }
  // And what the field submits for anything typed is such a name too.
  for (const typed of ['Bob ', ' Bob', '  Pip   Ashdown  ', 'x'.repeat(Save.NAME_MAX) + ' ']) {
    const name = field.heroName(typed);
    assert.equal(Save.nameOk(name), true, JSON.stringify(typed));
    assert.ok(name !== null, JSON.stringify(typed));
    State.newGame({ name, slot: 0 });
    assert.equal(Game.hero.name, name);
    assert.equal(Play.start(), true);
    assert.equal(Play.save('manual'), true, JSON.stringify(typed));
    Play.quitToTitle();
  }
  context.diagnostic(count + ' legal names saved and loaded');
});
