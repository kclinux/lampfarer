// Never trust a save: the hostile corpus of ARCHITECTURE 5.2 against src/game/save.js.
//   - every file in tests/unit/fixtures/hostile/ gives the result recorded in hostile-expected.json;
//   - a generated set puts every hostile value at every place of a valid save;
//   - a seeded fuzz mixes them.
// After each one: no throw, the built-in prototypes are unchanged, the result is a reason or a save that
// passes an independent check of every 5.2 row, and sanitizing the serialized result changes nothing.
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/kernel.save.hostile.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Save } from '../../src/game/save.js';
import { Log } from '../../src/core/errors.js';
import {
  setupContent,
  baseSave,
  otherSave,
  corpusFiles,
  assertResult,
  assertPrototypeClean,
  prototypeSnap,
  deepFreeze,
  lcg,
  FIXTURES,
  PARSE_REASONS,
  accepted,
  sanitized,
  need,
  asIf,
} from './save.lib.mjs';

/** @typedef {import('../../src/game/save.js').Store} Store */
/** @typedef {Record<string, unknown>} JsonNode an object or a list of a raw save (a list read by its indexes) */
/** @typedef {(string | number)[]} Trail the keys and indexes from the root of a save to a place in it */
/** @typedef {null | boolean | number | string | unknown[] | JsonNode} JsonValue a JSON value */

setupContent();
Log.quiet = true;
const PROTOTYPE = prototypeSnap();
const EXPECTED = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'hostile-expected.json'), 'utf8'));
/** @type {(result: { ok: true, fixes: number } | { ok: false, reason: string }) => string} */
const show = (result) => (result.ok ? 'ok ' + result.fixes : result.reason);
const GOOD = JSON.stringify(baseSave());
const NAMES = ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty'];

// ---------------------------------------------------------------- the files

test('corpus: every file gives its recorded result, with no throw, clean prototypes and a stable save', (context) => {
  const files = corpusFiles();
  assert.deepEqual(
    files.map((file) => file.name),
    Object.keys(EXPECTED).sort(),
    'hostile-expected.json lists exactly the corpus files',
  );
  let loaded = 0;
  for (const file of files) {
    let parsed = /** @type {ReturnType<typeof Save.parse> | undefined} */ (undefined),
      imported = /** @type {ReturnType<typeof Save.importText> | undefined} */ (undefined);
    assert.doesNotThrow(() => {
      parsed = Save.parse(file.text);
      imported = Save.importText(file.text);
    }, file.name);
    assert.ok(parsed && imported, file.name);
    assertPrototypeClean(PROTOTYPE, file.name);
    assertResult(parsed, file.name + ' (stored)');
    assertResult(imported, file.name + ' (imported)');
    assert.deepEqual([show(parsed), show(imported)], EXPECTED[file.name], file.name);
    if (parsed.ok) loaded++;
    // The slot path gives the same answer as parse, and writes nothing.
    const data = new Map([['slot1', file.text]]);
    /** @type {Store} */
    const store = {
      get: (key) => data.get(key) ?? null,
      set() {
        throw new Error('a load must not write');
      },
      remove() {
        throw new Error('a load must not remove');
      },
    };
    const loadedWith = Save.loadWith(store, 1);
    assert.equal(loadedWith.ok, parsed.ok, file.name + ': loadWith agrees with parse');
    if (!loadedWith.ok && file.text !== '') {
      assert.equal(loadedWith.reason, parsed.ok ? undefined : parsed.reason, file.name);
    }
    assert.doesNotThrow(() => Save.summariesWith(store), file.name);
  }
  context.diagnostic(
    'corpus files: ' + files.length + ' (' + loaded + ' load, ' + (files.length - loaded) + ' are refused)',
  );
});

test('corpus: every item of the 5.2 list has its file', () => {
  const have = new Set(corpusFiles().map((file) => file.name));
  const wanted = [
    'empty.json',
    'bom-only.json',
    'bom-then-save.json',
    'not-json.txt',
    'cut-off-half.json',
    'top-array.json',
    'top-null.json',
    'top-number.json',
    'top-string.json',
    'nested-100k-open.json',
    'nested-100k-closed.json',
    'num-1e999.json',
    'num-minus-1e999.json',
    'num-minus-zero.json',
    'num-above-2-53.json',
    'num-fraction.json',
    'type-string-for-number.json',
    'type-number-for-string.json',
    'type-array-for-object.json',
    'keys-proto-at-every-level.json',
    'keys-constructor-at-every-level.json',
    'keys-prototype-at-every-level.json',
    'keys-toString-at-every-level.json',
    'keys-hasOwnProperty-at-every-level.json',
    'ids-hostile-names-in-every-list.json',
    'string-200k-name.json',
    'list-100k-flags.json',
    'duplicate-keys-last-good.json',
    'duplicate-keys-last-bad.json',
    'v-1.5.json',
    'v-string.json',
    'v-0.json',
    'v-current-plus-1.json',
    'format-wrong-case.json',
    'name-15-chars.json',
    'name-template.json',
    'name-star.json',
    'name-nul.json',
    'name-emoji.json',
    'name-rtl-mark.json',
    'pos-room-zz.json',
    'pos-room-later-region.json',
    'padded-70000.json',
  ];
  for (const name of wanted) assert.ok(have.has(name), 'missing corpus file ' + name);
  // The files hold what their names say.
  const text = (/** @type {string} */ name) => fs.readFileSync(path.join(FIXTURES, 'hostile', name), 'utf8');
  assert.equal(text('empty.json'), '');
  assert.equal(text('bom-only.json'), '\uFEFF');
  assert.equal(text('nested-100k-open.json'), '['.repeat(100000));
  assert.equal(text('padded-70000.json').length, 70000);
  assert.equal(text('padded-65536.json').length, 65536);
  assert.equal(text('padded-65537.json').length, 65537);
  assert.ok(
    text('num-1e999.json').includes(':1e999') &&
      text('num-minus-1e999.json').includes(':-1e999') &&
      text('num-minus-zero.json').includes(':-0'),
  );
  assert.ok(text('num-above-2-53.json').includes('9007199254740993'));
  assert.equal(JSON.parse(text('string-200k-name.json')).hero.name.length, 200000);
  assert.equal(JSON.parse(text('list-100k-flags.json')).flags.length, 100000);
  for (const name of NAMES) {
    assert.ok(
      text('keys-' + name.replace(/_/g, '') + '-at-every-level.json').split(JSON.stringify(name) + ':').length > 15,
      name + ' at every level',
    );
  }
  assert.equal(JSON.parse(text('v-current-plus-1.json')).v, Save.version + 1);
  assert.ok(text('name-nul.json').includes('\\u0000') && text('name-nul-raw.json').includes('\u0000'));
});

test('corpus: what the loadable files come out as', () => {
  const load = (/** @type {string} */ name) => {
    const result = Save.parse(fs.readFileSync(path.join(FIXTURES, 'hostile', name), 'utf8'));
    assert.equal(result.ok, true, name);
    return result;
  };
  const base = accepted(Save.parse(GOOD)).save;
  // Unknown keys are ignored: nothing of them is in the result, and it is not a repair.
  for (const name of [
    'extra-unknown-keys.json',
    'keys-all-five-at-every-level.json',
    'keys-proto-inside-hero.json',
    'duplicate-keys-last-good.json',
    'pretty-printed.json',
    'escaped-keys.json',
    'bom-then-save.json',
    'padded-65536.json',
  ]) {
    const result = load(name);
    assert.equal(result.fixes, 0, name);
    assert.deepEqual(result.save, base, name + ' loads as the plain save');
  }
  for (const name of NAMES) {
    assert.deepEqual(load('keys-' + name.replace(/_/g, '') + '-at-every-level.json').save, base);
  }
  const extraText = Save.serialize(load('extra-unknown-keys.json').save);
  for (const word of ['entitle', 'paid', 'unlock', 'cheats', 'session', 'slot', 'atlantis', 'crown', 'polluted']) {
    assert.ok(!extraText.includes(word), 'no "' + word + '" in a saved text');
  }
  // Names.
  for (const name of [
    'name-15-chars.json',
    'name-template.json',
    'name-star.json',
    'name-nul.json',
    'name-emoji.json',
    'name-rtl-mark.json',
    'name-rtl-override.json',
    'name-empty.json',
    'name-spaces.json',
    'name-markup.json',
    'name-newline.json',
    'name-tab.json',
    'name-65-chars.json',
    'name-fullwidth.json',
    'name-combining.json',
    'name-lone-surrogate.json',
    'name-number.json',
    'name-missing.json',
  ]) {
    assert.equal(load(name).save.hero.name, Save.DEFAULT_NAME, name);
  }
  assert.equal(load('name-14-chars.json').save.hero.name, 'Abcdefghijklmn');
  assert.equal(load('name-padded.json').save.hero.name, 'Pip');
  assert.equal(load('name-64-chars-padded.json').save.hero.name, 'Pippa');
  assert.equal(
    load('ids-hostile-names-in-every-string.json').save.hero.name,
    'constructor',
    'eleven plain letters are a legal name',
  );
  // Places. A registered room of a later region keeps the place and its spawn, as any registered room does.
  assert.deepEqual(load('pos-room-zz.json').save.pos, { room: 'hg_01', spawn: 'default' });
  assert.deepEqual(load('pos-room-unknown.json').save.pos, { room: 'hg_01', spawn: 'default' });
  assert.deepEqual(load('pos-room-later-region.json').save.pos, { room: 'gd_01', spawn: 'w' });
  assert.deepEqual(load('pos-spawn-of-another-room.json').save.pos, { room: 'hg_01', spawn: 'default' });
  assert.deepEqual(load('ids-spawn-hostile-names.json').save.pos, { room: 'tw_01', spawn: 'default' });
  assert.deepEqual(load('ids-spawn-constructor.json').save.respawn, { room: 'tw_01', spawn: 'default' });
  assert.deepEqual(load('respawn-not-a-waystone-room.json').save.respawn, { room: 'hg_01', spawn: 'default' });
  assert.deepEqual(load('waystone-room-without-one.json').save.waystones, ['hg_01', 'tw_01']);
  // Lists.
  const ids = load('ids-hostile-names-in-every-list.json').save;
  assert.deepEqual(
    [ids.hero.talents, ids.waystones, ids.flags, ids.codex, ids.moths, ids.quests, ids.rooms],
    [[], base.waystones, base.flags, base.codex, base.moths, base.quests, base.rooms],
    'the five names are dropped (in talents they use up the cap of 4)',
  );
  assert.deepEqual(load('lists-duplicates-unsorted.json').save.flags, base.flags);
  assert.deepEqual(load('talents-wrong-class-and-tier.json').save.hero.talents, ['gw_3a']);
  assert.deepEqual(load('flags-derived-lies.json').save.flags, ['has.kindle', 'met_maren']);
  assert.deepEqual(
    load('flags-unknown-and-pattern-lookalikes.json').save.flags,
    ['has.kindle', 'met_maren'],
    'the flag set is a list, not a pattern',
  );
  assert.equal(load('list-quests-33.json').save.quests.length, 1);
  // Numbers.
  const over = load('num-over-limits.json').save;
  assert.deepEqual(
    [
      over.hero.level,
      over.hero.xp,
      over.hero.hearts,
      over.res.glim,
      over.res.core,
      over.gear.focus,
      over.ring.best,
      over.tally.time,
      over.hubVisits,
    ],
    [15, 0, 6, 99999, 4, 5, 3, 3600000, 1000000],
  );
  const infinite = load('num-1e999.json').save;
  assert.deepEqual(
    [infinite.hero.level, infinite.res.glim, infinite.tally.time, infinite.meta.savedAt],
    [1, 0, 0, 0],
    'a number that is not finite is replaced, not clamped up',
  );
  assert.equal(load('num-hp-zero.json').save.hero.hp, 180, 'hp 0 becomes maxHp');
  assert.equal(load('cls-changed.json').save.hero.cls, 'emberwright');
  // A newer-version file gives the build it names, checked like any other text.
  const text = (/** @type {string} */ name) => fs.readFileSync(path.join(FIXTURES, 'hostile', name), 'utf8');
  assert.deepEqual(Save.parse(text('v-far-future-with-build.json')), {
    ok: false,
    reason: 'newer_version',
    build: '9.9.9',
  });
  assert.deepEqual(Save.parse(text('v-far-future-bad-build.json')), { ok: false, reason: 'newer_version', build: '' });
  assert.deepEqual(Save.parse(text('v-far-future-no-hero.json')), { ok: false, reason: 'newer_version', build: '' });
});

// ---------------------------------------------------------------- every hostile value at every place

const BIG_TEXT = 'A'.repeat(200000);
const BIG_LIST = new Array(100000).fill('tw_01');
const BIG_ROWS = new Array(100000).fill(0).map(() => ({ id: 'tw_01', s: 1, step: 1, n: 1, c: 1, nb: 1, h: 1 }));
const DEPTH = 10000;
/** @type {unknown} */
let DEEP_OBJECT = 1;
/** @type {unknown} */
let DEEP_ARRAY = 1;
for (let i = 0; i < DEPTH; i++) {
  DEEP_OBJECT = { self: DEEP_OBJECT, hero: DEEP_OBJECT };
  DEEP_ARRAY = [DEEP_ARRAY];
}
// The text of DEEP_ARRAY, written out. JSON.stringify of a value this deep throws on one engine and returns on another:
// V8's recursive writer runs out of stack (V8 12.4, in Node 22), its iterative fast path does not (V8 13.8 and newer,
// in Node 26: https://v8.dev/blog/json-stringify). So the test never asks JSON.stringify to walk a deep value.
const DEEP_ARRAY_TEXT = '['.repeat(DEPTH) + '1' + ']'.repeat(DEPTH);
// Stands in for DEEP_ARRAY in JSON.stringify's output until DEEP_ARRAY_TEXT replaces it; no other value holds it.
const DEEP_ARRAY_MARK = 'the deep array, written out after JSON.stringify';
/**
 * The JSON text of a hostile object, the same on every engine: JSON.stringify writes everything but the deep values,
 * which it never walks into. DEEP_OBJECT has no text: its two keys share one node at each of its 10,000 levels, so a
 * text of it would hold 2^10000 copies of the innermost value (where JSON.stringify does not run out of stack, it runs
 * on, its output growing, until the system ends the process). A text holds a tree, and JSON.parse never shares a node.
 * @param {unknown} raw the hostile object
 * @returns {string | null} its text, or null when it holds DEEP_OBJECT
 */
function textOf(raw) {
  let shared = false;
  const text = JSON.stringify(raw, (key, value) => {
    if (value === DEEP_OBJECT) shared = true;
    return value === DEEP_ARRAY ? DEEP_ARRAY_MARK : value === DEEP_OBJECT ? null : value;
  });
  if (shared || typeof text !== 'string') return null;
  return text.split(JSON.stringify(DEEP_ARRAY_MARK)).join(DEEP_ARRAY_TEXT);
}
const PROTOTYPE_KEY = JSON.parse(
  '{"__proto__":{"polluted":"yes","cls":"stonewarden"},"constructor":{"prototype":{"polluted":"yes"}}}',
);
const DROP = Symbol('remove the key');
const VALUES = [
  DROP,
  null,
  true,
  false,
  0,
  -0,
  1,
  -1,
  1.5,
  3,
  2 ** 53 + 2,
  -(2 ** 53) - 2,
  4294967295,
  4294967296,
  1e308,
  -1e308,
  5e-324,
  NaN,
  Infinity,
  -Infinity,
  '',
  ' ',
  'x',
  '1',
  '0',
  'true',
  'null',
  'default',
  'hg_01',
  'gladewatch',
  '{name}',
  '<b>',
  '\u0000',
  '\uFEFF',
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'hasOwnProperty',
  'valueOf',
  '__defineGetter__',
  'length',
  BIG_TEXT,
  [],
  [[]],
  [null],
  [0],
  ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty'],
  BIG_LIST,
  BIG_ROWS,
  {},
  { length: 3, 0: 'a' },
  { id: 'tw_01' },
  PROTOTYPE_KEY,
  DEEP_OBJECT,
  DEEP_ARRAY,
];
/**
 * Every place in the valid save: each key of each object, and the first entry of each list.
 * @param {JsonNode} node an object or a list of the save
 * @param {Trail[]} [out] the places found so far
 * @param {Trail} [trail] where node is
 * @returns {Trail[]} the places
 */
function places(node, out = [], trail = []) {
  /** @type {(string | number)[]} */
  const keys = Array.isArray(node) ? (node.length ? [0] : []) : Object.keys(node);
  for (const key of keys) {
    const here = trail.concat([key]);
    out.push(here);
    if (node[key] !== null && typeof node[key] === 'object') places(/** @type {JsonNode} */ (node[key]), out, here);
  }
  return out;
}
/**
 * Sets one place of a raw save to a value, or removes it (DROP).
 * @param {JsonNode} root the raw save
 * @param {Trail} where the place, one of places()
 * @param {unknown} value the value, or DROP
 */
function setAt(root, where, value) {
  let node = root;
  for (let i = 0; i < where.length - 1; i++) node = /** @type {JsonNode} */ (node[where[i]]); // places() found it
  const last = where[where.length - 1];
  if (value === DROP) {
    // A place in a list is an index.
    if (Array.isArray(node)) node.splice(/** @type {number} */ (last), 1);
    else delete node[last];
  } else node[last] = value;
}
/**
 * One hostile object: straight into sanitize (frozen, so any write to the input throws), and as text
 * through the stored-text and the imported-file paths (all but DEEP_OBJECT, which has no text: textOf()).
 * @param {unknown} raw the hostile object
 * @param {string} what the case, for the messages
 * @returns {ReturnType<typeof Save.sanitize>} what sanitize made of it
 */
function attack(raw, what) {
  deepFreeze(raw);
  let result = /** @type {ReturnType<typeof Save.sanitize> | undefined} */ (undefined);
  assert.doesNotThrow(() => {
    result = Save.sanitize(raw);
  }, what);
  assert.ok(result, what);
  assertPrototypeClean(PROTOTYPE, what);
  if (result.save === null) assert.deepEqual(result, { save: null, fixes: 0, fixed: [], reason: 'corrupt' }, what);
  else assertResult({ ok: true, save: result.save, fixes: result.fixes }, what);
  const text = textOf(raw);
  if (text === null) return result; // DEEP_OBJECT: sanitize was still checked
  let parsed = /** @type {ReturnType<typeof Save.parse> | undefined} */ (undefined),
    imported = /** @type {ReturnType<typeof Save.importText> | undefined} */ (undefined);
  assert.doesNotThrow(() => {
    parsed = Save.parse(text);
    imported = Save.importText(text);
  }, what + ' as text');
  assert.ok(parsed && imported, what + ' as text');
  assertResult(parsed, what + ' (stored)');
  assertResult(imported, what + ' (imported)');
  assertPrototypeClean(PROTOTYPE, what + ' as text');
  return result;
}

test('generated: the deep array is read as its written-out text, the shared-node object by sanitize only', () => {
  assert.equal(textOf(baseSave()), JSON.stringify(baseSave()), 'with no deep value, the text is JSON.stringify of it');
  assert.equal(textOf(DEEP_ARRAY), DEEP_ARRAY_TEXT);
  let node = JSON.parse(DEEP_ARRAY_TEXT),
    depth = 0;
  while (Array.isArray(node)) {
    node = node[0];
    depth++;
  }
  assert.deepEqual([depth, node], [DEPTH, 1], 'the written-out text is the deep array');
  const raw = baseSave();
  setAt(raw, ['hero'], DEEP_ARRAY);
  const expected = JSON.stringify(Object.assign(baseSave(), { hero: DEEP_ARRAY_MARK }));
  assert.equal(
    textOf(raw),
    expected.replace(JSON.stringify(DEEP_ARRAY_MARK), () => DEEP_ARRAY_TEXT),
    'in a save',
  );
  assert.equal(textOf(DEEP_OBJECT), null);
  setAt(raw, ['hero'], DEEP_OBJECT);
  assert.equal(textOf(raw), null, 'in a save');
});

test('generated: every hostile value at every place of a valid save', (context) => {
  const where = places(baseSave());
  let count = 0,
    kept = 0;
  for (const place of where) {
    for (const value of VALUES) {
      const raw = baseSave();
      setAt(raw, place, value);
      const result = attack(
        raw,
        place.join('.') +
          ' <- ' +
          (typeof value === 'string' && value.length > 40
            ? 'a ' + value.length + '-character string'
            : Array.isArray(value) && value.length > 10
              ? 'a ' + value.length + '-entry array'
              : typeof value === 'object'
                ? 'an object'
                : String(value)),
      );
      count++;
      if (result.save !== null) kept++;
    }
  }
  // The whole document replaced by each value.
  for (const value of VALUES) {
    if (value === DROP) continue;
    attack(value, 'the whole document <- ' + typeof value);
    count++;
  }
  assert.equal(where.length, 91, 'the base save has 91 places (update this number with the schema)');
  context.diagnostic(
    'generated cases: ' +
      count +
      ' (' +
      where.length +
      ' places x ' +
      VALUES.length +
      ' values, plus the whole document); ' +
      kept +
      ' gave a repaired save, the rest a reason',
  );
});

test('generated: a 200,000-character string in every string field and a 100,000-entry array in every list', () => {
  const strings = [
    ['format'],
    ['hero', 'name'],
    ['hero', 'cls'],
    ['hero', 'boon'],
    ['pos', 'room'],
    ['pos', 'spawn'],
    ['respawn', 'room'],
    ['respawn', 'spawn'],
    ['difficulty'],
    ['meta', 'kind'],
    ['meta', 'build'],
    ['hero', 'talents', 0],
    ['waystones', 0],
    ['flags', 0],
    ['codex', 0],
    ['moths', 0],
    ['quests', 0, 'id'],
    ['rooms', 0, 'id'],
  ];
  for (const place of strings) {
    const raw = baseSave();
    setAt(raw, place, BIG_TEXT);
    const result = attack(raw, place.join('.') + ' <- 200,000 characters');
    if (place[0] === 'format') continue; // sanitize does not read `format`; parse refused the text
    if (place.join('.') === 'hero.cls') {
      assert.equal(result.save, null);
      continue;
    }
    assert.ok(result.fixes >= 1, place.join('.'));
    assert.ok(
      !Save.serialize(need(result.save, place.join('.'))).includes('AAAA'),
      'no part of the long string is kept',
    );
  }
  const lists = [['hero', 'talents'], ['waystones'], ['flags'], ['codex'], ['moths'], ['quests'], ['rooms']];
  for (const list of lists) {
    for (const big of [
      BIG_LIST,
      BIG_ROWS,
      new Array(100000).fill('__proto__'),
      new Array(100000).fill(null),
      new Array(100000),
    ]) {
      const raw = baseSave();
      setAt(raw, list, big);
      const t0 = process.hrtime.bigint();
      const result = attack(raw, list.join('.') + ' <- 100,000 entries');
      assert.ok(result.fixes >= 1);
      assert.ok(Number(process.hrtime.bigint() - t0) < 20e9, 'a long list is walked to its cap, not to its end');
    }
  }
  // A list is read up to its cap and no further: entry 100,000 is never looked at.
  const trap = new Array(100000).fill('met_maren');
  let reads = 0;
  const watched = new Proxy(trap, {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^[0-9]+$/.test(key)) reads++;
      return Reflect.get(target, key, receiver);
    },
  });
  const raw = baseSave();
  raw.flags = watched;
  Save.sanitize(raw);
  assert.ok(
    reads <= Save.knownFlags().length,
    'flags: ' + reads + ' entries read, the cap is the size of the flag set (' + Save.knownFlags().length + ')',
  );
});

test('generated: the five hostile key names as extra keys of every object change nothing', () => {
  const base = Save.sanitize(baseSave()).save;
  const objects = /** @type {Trail[]} */ ([[]]).concat(
    places(baseSave()).filter((place) => {
      /** @type {unknown} */
      let document = baseSave();
      for (const step of place) document = /** @type {JsonNode} */ (document)[step]; // places() found it
      return document !== null && typeof document === 'object' && !Array.isArray(document);
    }),
  );
  let count = 0;
  for (const place of objects) {
    for (const name of NAMES) {
      for (const payload of [{ polluted: 'yes' }, 'x', 7, null, [1], baseSave(), baseSave().hero]) {
        const raw = baseSave();
        /** @type {JsonNode} */
        let document = raw;
        for (const step of place) document = /** @type {JsonNode} */ (document[step]); // an object, picked above
        Object.defineProperty(document, name, { value: payload, enumerable: true, writable: true, configurable: true });
        const result = attack(raw, name + ' in ' + (place.join('.') || 'the top object'));
        assert.equal(result.fixes, 0, name + ' in ' + place.join('.'));
        assert.deepEqual(result.save, base);
        count++;
      }
    }
  }
  assert.equal(objects.length, 16);
  assert.equal(count, 16 * 5 * 7);
});

test('generated: an object whose prototype carries the fields is not read through', () => {
  // JSON.parse never makes these, but the own-property rule must hold on its own.
  const prototype = baseSave();
  const raw = Object.create(prototype);
  assert.deepEqual(
    Save.sanitize(raw),
    { save: null, fixes: 0, fixed: [], reason: 'corrupt' },
    'an inherited hero is no hero',
  );
  const raw2 = { format: Save.FORMAT, v: 1, hero: Object.create(prototype.hero) };
  assert.equal(Save.sanitize(raw2).save, null, 'an inherited cls is no cls');
  const raw3 = baseSave();
  raw3.res = Object.create({ glim: 99999, resin: 999, keys: { thornwood: 9 } });
  const cleaned = sanitized(raw3);
  assert.deepEqual([cleaned.save.res.glim, cleaned.save.res.resin, cleaned.save.res.keys.thornwood], [0, 0, 0]);
  // With a poisoned Object.prototype in place, a save with missing fields still takes nothing from it.
  /** @type {Record<string, unknown>} */
  const poison = {
    hero: baseSave().hero,
    cls: 'stonewarden',
    glim: 99999,
    level: 15,
    kindle: true,
    room: 'gd_01',
    spawn: 'w',
    flags: ['hollow_open'],
    rngSeed: 7,
  };
  const added = [];
  try {
    for (const key of Object.keys(poison)) {
      Object.defineProperty(Object.prototype, key, {
        value: poison[key],
        configurable: true,
        enumerable: false,
        writable: true,
      });
      added.push(key);
    }
    assert.equal(Save.sanitize({ format: Save.FORMAT, v: 1 }).save, null, 'hero from the prototype is not used');
    const result = sanitized({ format: Save.FORMAT, v: 1, hero: { cls: 'gladewatch' } });
    assert.deepEqual(
      [
        result.save.hero.cls,
        result.save.hero.level,
        result.save.res.glim,
        result.save.relics.kindle,
        result.save.pos.room,
        result.save.flags,
      ],
      ['gladewatch', 1, 0, false, 'hg_01', []],
    );
  } finally {
    for (const key of added) delete (/** @type {Record<string, unknown>} */ (Object.prototype)[key]);
  }
  assertPrototypeClean(PROTOTYPE, 'the poisoned-prototype test cleaned up');
});

test('generated: sanitize builds a new object and shares nothing with its input', () => {
  const raw = baseSave();
  const before = JSON.stringify(raw);
  const result = sanitized(raw);
  assert.equal(JSON.stringify(raw), before, 'the input is unchanged');
  const inputs = new Set();
  (function walk(/** @type {unknown} */ node) {
    if (node !== null && typeof node === 'object') {
      inputs.add(node);
      for (const key of Object.keys(node)) walk(/** @type {JsonNode} */ (node)[key]);
    }
  })(raw);
  (function walk(/** @type {unknown} */ node) {
    if (node !== null && typeof node === 'object') {
      assert.ok(!inputs.has(node), 'an input object is part of the output');
      for (const key of Object.keys(node)) walk(/** @type {JsonNode} */ (node)[key]);
    }
  })(result.save);
  // The strings in the output are the whitelist's own or pass a pattern; a number is a plain number.
  const state = Save.toState(result.save);
  assert.ok(
    state.flags instanceof Set &&
      state.quests instanceof Map &&
      state.rooms instanceof Map &&
      state.waystones instanceof Set,
  );
  assert.equal(Save.serialize(state), Save.serialize(result.save), 'state and save serialize alike');
});

// ---------------------------------------------------------------- fuzz

test('fuzz: mixed hostile values, random documents and damaged text (fixed seed)', (context) => {
  const random = lcg(20261217);
  /** @type {<T>(list: ReadonlyArray<T>) => T} */
  const pick = (list) => list[Math.floor(random() * list.length)];
  const small = VALUES.filter(
    (value) =>
      value !== BIG_TEXT && value !== BIG_LIST && value !== BIG_ROWS && value !== DEEP_OBJECT && value !== DEEP_ARRAY,
  );
  const where = places(baseSave());
  let checked = 0,
    kept = 0;
  // 1. Several hostile values at once.
  for (let round = 0; round < 3000; round++) {
    const raw = round % 2 ? baseSave() : otherSave();
    const count = 1 + Math.floor(random() * 6);
    for (let k = 0; k < count; k++) {
      try {
        setAt(raw, pick(where), pick(small));
      } catch {
        /* the place went away with an earlier change */
      }
    }
    const result = attack(raw, 'fuzz round ' + round);
    checked++;
    if (result.save !== null) kept++;
  }
  // 2. Random JSON documents that claim to be saves.
  const words = [
    'hero',
    'cls',
    'gladewatch',
    'flags',
    'rooms',
    'quests',
    'id',
    'tw_01',
    'hg_01',
    'met_maren',
    'pos',
    'room',
    'spawn',
    'default',
    'name',
    '__proto__',
    'constructor',
    'level',
    'hp',
    'res',
    'keys',
    'thornwood',
    'waystones',
    'talents',
    'gw_3a',
    'v',
    'format',
    Save.FORMAT,
    Save.LEGACY_FORMAT,
  ];
  /** @type {(depth: number) => JsonValue} */
  const document = (depth) => {
    const roll = random();
    if (depth > 4 || roll < 0.25) return pick([0, 1, -1, 2.5, 1e9, true, false, null, pick(words), '']);
    if (roll < 0.5) {
      const array = [];
      for (let i = Math.floor(random() * 5); i > 0; i--) array.push(document(depth + 1));
      return array;
    }
    /** @type {JsonNode} */
    const object = {};
    for (let i = Math.floor(random() * 8); i > 0; i--) {
      Object.defineProperty(object, pick(words), {
        value: document(depth + 1),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return object;
  };
  for (let round = 0; round < 2000; round++) {
    const raw = document(0);
    if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
      // Both ids the loader accepts, the current one and the one older builds wrote.
      raw.format = round % 2 ? Save.LEGACY_FORMAT : Save.FORMAT;
      raw.v = 1;
      if (round % 3 === 0) {
        raw.hero = {
          cls: pick(['emberwright', 'gladewatch', 'stonewarden']),
          talents: document(1),
          attrs: document(1),
          look: document(1),
          name: document(3),
        };
      }
    }
    const result = attack(raw, 'random document ' + round);
    checked++;
    if (result.save !== null) kept++;
  }
  // 3. The good text, damaged: cut, one character changed, a piece doubled, a piece removed.
  let textKept = 0;
  for (let round = 0; round < 3000; round++) {
    const start = Math.floor(random() * GOOD.length),
      end = start + Math.floor(random() * 40);
    const kind = round % 4;
    const text =
      kind === 0
        ? GOOD.slice(0, start)
        : kind === 1
          ? GOOD.slice(0, start) +
            pick(['"', '{', '}', '[', ']', ',', ':', '0', '9', '-', 'e', ' ', '\\', '\u0000', 'x']) +
            GOOD.slice(start + 1)
          : kind === 2
            ? GOOD.slice(0, end) + GOOD.slice(start)
            : GOOD.slice(0, start) + GOOD.slice(end);
    let parsed = /** @type {ReturnType<typeof Save.parse> | undefined} */ (undefined);
    assert.doesNotThrow(() => {
      parsed = Save.parse(text);
    }, 'damaged text ' + round);
    assert.ok(parsed, 'damaged text ' + round);
    assertResult(parsed, 'damaged text ' + round);
    assertResult(Save.importText(text), 'damaged text ' + round + ' (imported)');
    checked++;
    if (parsed.ok) textKept++;
  }
  assertPrototypeClean(PROTOTYPE, 'fuzz');
  context.diagnostic(
    'fuzz cases: ' +
      checked +
      ' (3000 mixed, 2000 random documents, 3000 damaged texts); ' +
      kept +
      ' objects and ' +
      textKept +
      ' texts gave a repaired save',
  );
});

test('cut-off text: no proper prefix of a good save loads', () => {
  for (let i = 0; i < GOOD.length; i++) {
    const result = Save.parse(GOOD.slice(0, i));
    assert.deepEqual(result, { ok: false, reason: 'not_json' }, 'cut at ' + i);
  }
  assert.equal(Save.parse(GOOD).ok, true);
});

test('not text at all: parse and importText give a reason for any argument', () => {
  for (const value of [
    undefined,
    null,
    0,
    1,
    true,
    {},
    [],
    ['{}'],
    { length: 2 },
    () => GOOD,
    Symbol('x'),
    10n,
    new String(GOOD),
  ]) {
    let parsed = /** @type {ReturnType<typeof Save.parse> | undefined} */ (undefined),
      imported = /** @type {ReturnType<typeof Save.importText> | undefined} */ (undefined);
    assert.doesNotThrow(() => {
      parsed = Save.parse(asIf(value));
      imported = Save.importText(value);
    });
    assert.ok(parsed && imported);
    assert.equal(parsed.ok, false);
    assert.equal(imported.ok, false);
    assert.ok(PARSE_REASONS.includes(parsed.reason) && PARSE_REASONS.includes(imported.reason));
  }
});

test('the corpus run logs nothing as an error', () => {
  // A hostile save is an expected input, not a program fault: no Log.error for any corpus file.
  const before = Log.count;
  for (const file of corpusFiles()) {
    Save.parse(file.text);
    Save.importText(file.text);
  }
  assert.equal(Log.count, before);
});
