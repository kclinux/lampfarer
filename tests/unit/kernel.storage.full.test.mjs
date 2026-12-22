// The storage seam (src/core/platform/storage-local.js) over a store that can be read but refuses every new write, as
// a full browser store does (ARCHITECTURE 3.22, "When storage does not work"). The saves already in it stay readable,
// saving reports that it fails, and nothing stored is changed. A store whose reads throw uses memory only.
// Then the one-time copy of the keys that builds before the rename stored under the old prefixes, in each such store.
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/kernel.storage.full.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

// A stand-in for the browser's store. `full` refuses every write, as a store that does not allow writes does;
// `quota` caps the characters of keys and texts together and refuses a write that would need more, as a store that
// has filled up does (rewriting a text with one of the same length needs no more); `blocked` makes every read throw,
// as a store the browser forbids does; `noRemove` refuses every removal.
/** @type {Map<string, string>} */
const stored = new Map();
const store = { full: false, blocked: false, quota: Infinity, noRemove: false };
/**
 * The characters the stand-in holds, keys and texts together.
 * @returns {number} the total length
 */
function used() {
  let total = 0;
  for (const [key, value] of stored) total += key.length + value.length;
  return total;
}
/**
 * Throws the error a browser throws, by its name.
 * @param {string} name the error's name
 * @returns {never} it always throws
 * @throws {Error} always, named `name`
 */
function refuse(name) {
  const error = new Error('refused');
  error.name = name;
  throw error;
}
globalThis.localStorage = /** @type {Storage} */ ({
  getItem: (key) => {
    if (store.blocked) refuse('SecurityError');
    return stored.has(key) ? stored.get(key) : null;
  },
  setItem: (key, value) => {
    if (store.blocked) refuse('SecurityError');
    if (store.full) refuse('QuotaExceededError');
    const text = String(value),
      was = stored.get(key);
    const grows = key.length + text.length - (was === undefined ? 0 : key.length + was.length);
    if (grows > 0 && used() + grows > store.quota) refuse('QuotaExceededError');
    stored.set(key, text);
  },
  removeItem: (key) => {
    if (store.blocked || store.noRemove) refuse('SecurityError');
    stored.delete(key);
  },
  key: (index) => {
    if (store.blocked) refuse('SecurityError');
    return [...stored.keys()][index] ?? null;
  },
  get length() {
    if (store.blocked) refuse('SecurityError');
    return stored.size;
  },
});

const { Log } = await import('../../src/core/errors.js');
const { Events } = await import('../../src/core/events.js');
const { Platform } = await import('../../src/core/platform/platform.js');
const { Save } = await import('../../src/game/save.js');
const { setupContent, baseSave, otherSave, stateOf } = await import('./save.lib.mjs');

Log.quiet = true;
setupContent();
const storage = Platform.storage;
const PREFIX = storage.prefix();

// A store that holds one save in slot 0 (and no meta record, as after a game that only ever used slot 0), then fills.
function fullStoreWithOneSave() {
  stored.clear();
  Object.assign(store, { full: false, blocked: false, quota: Infinity });
  assert.equal(storage.check(), 'ok');
  assert.equal(Save.writeWith(storage, 0, stateOf(baseSave()), 'manual').ok, true);
  assert.equal(stored.has(PREFIX + 'meta'), false, 'no meta record: the probe at boot must write a new key');
  store.full = true;
  return new Map(stored);
}

test('a full store: the saves in it stay readable, and writes are reported as failing', () => {
  const before = fullStoreWithOneSave();
  assert.equal(storage.check(), 'session', 'new texts will not last');
  assert.equal(storage.get('slot0'), before.get(PREFIX + 'slot0'), 'the stored save is read from the store');
  assert.deepEqual(storage.keys(), ['slot0']);
  assert.equal(storage.set('slot1', 'x'), false, 'a write that does not last says so');
  assert.equal(storage.get('slot1'), 'x', 'the game reads its own write back for the rest of the tab');
  assert.deepEqual(storage.keys(), ['slot0', 'slot1']);
  assert.equal(storage.remove('slot0'), true);
  assert.equal(storage.get('slot0'), null, 'the game sees its own removal');
  assert.deepEqual(storage.keys(), ['slot1']);
  assert.deepEqual(stored, before, 'nothing stored was changed or removed');
  // The store frees up: the held texts are dropped and the stored ones are read again.
  store.full = false;
  assert.equal(storage.check(), 'ok');
  assert.equal(storage.get('slot0'), before.get(PREFIX + 'slot0'));
  assert.equal(storage.get('slot1'), null);
});

test('a full store at boot: the slots screen shows the save, and saving reports a storage failure', () => {
  const before = fullStoreWithOneSave();
  assert.equal(Save.init(), 'session');
  assert.equal(Save.health, 'session', 'the banner and "Not saved" follow health (ARCHITECTURE 3.22)');
  const slots = Save.summaries();
  assert.ok(slots[0], 'slot 0 shows a save');
  assert.equal(slots[0].name, baseSave().hero.name, 'the stored game is listed');
  assert.deepEqual([slots[1], slots[2]], [null, null]);
  assert.equal(Save.continueSlot(), 0);
  const loaded = Save.loadWith(storage, 0);
  assert.equal(loaded.ok, true, 'the stored game loads');
  assert.equal(loaded.save.hero.name, baseSave().hero.name);
  const written = Save.writeWith(storage, 1, stateOf(otherSave()), 'manual');
  assert.deepEqual(written.ok, false, 'a save into the full store is refused');
  assert.equal(written.reason, 'storage');
  assert.deepEqual(stored, before, 'nothing stored was changed');
});

test('a store whose reads throw: the in-memory map is all there is', () => {
  fullStoreWithOneSave();
  store.blocked = true;
  assert.equal(storage.check(), 'session');
  assert.equal(storage.get('slot0'), null, 'an unreadable store gives nothing');
  assert.deepEqual(storage.keys(), []);
  assert.equal(storage.set('slot0', 'x'), false);
  assert.equal(storage.get('slot0'), 'x');
  store.blocked = false;
  store.full = false;
  assert.equal(storage.check(), 'ok');
  assert.notEqual(storage.get('slot0'), 'x', 'the text held in memory is not read again once the store works');
});

test('an erase while writes do not last is refused as a save is, with the same notice, and nothing comes back later', () => {
  stored.clear();
  Object.assign(store, { full: false, blocked: false, quota: Infinity });
  Save._test.reset();
  assert.equal(storage.check(), 'ok');
  assert.equal(Save.writeWith(storage, 0, stateOf(baseSave()), 'manual').ok, true);
  assert.equal(Save.writeWith(storage, 1, stateOf(otherSave()), 'manual').ok, true);
  const before = new Map(stored);
  store.full = true;
  assert.equal(Save.init(), 'session');
  /** @type {unknown[]} */
  const fails = [];
  const off = Events.on('save:fail', (payload) => fails.push(payload));
  try {
    assert.equal(Save.erase(1), false, 'the erase would be undone when storage works again, so it is refused');
    assert.deepEqual(fails, [{ slot: 1, reason: 'storage' }], 'save:fail, as a refused save gives: "Not saved"');
  } finally {
    off();
  }
  assert.equal(Save.health, 'session');
  assert.equal(Save.summaries()[1]?.name, otherSave().hero.name, 'the game still shows in its slot');
  assert.deepEqual(stored, before, 'nothing stored was changed');
  // The store works again: the same erase is made, and it lasts.
  store.full = false;
  assert.equal(Save.erase(1), true);
  assert.deepEqual(Save.summaries()[1], { erased: true });
  assert.equal(stored.has(PREFIX + 'slot1'), false, 'the main copy is gone from the store itself');
  assert.equal(stored.get(PREFIX + 'slot1.bak'), before.get(PREFIX + 'slot1'), 'kept as the backup, for Recover');
});

// A meta record as the game writes it (save.js, metaText).
const META = JSON.stringify({ v: 1, last: 0, canary: 'wick-meta', exported: [0, 0, 0], played: [0, 0, 0] });

test('a store filled to its quota, with a meta record: writes do not last, and the in-memory keep holds', () => {
  stored.clear();
  Object.assign(store, { full: false, blocked: false, quota: Infinity });
  assert.equal(storage.check(), 'ok');
  assert.equal(Save.writeWith(storage, 0, stateOf(baseSave()), 'manual').ok, true);
  assert.equal(storage.set('meta', META), true);
  const before = new Map(stored);
  store.quota = used();
  try {
    assert.equal(storage.check(), 'session', 'no room is left, though rewriting the meta record with itself fits');
    assert.deepEqual(stored, before, 'the probe left every stored text as it was');
    assert.equal(storage.get('slot0'), before.get(PREFIX + 'slot0'), 'the stored save is still read');
    assert.equal(storage.set('slot1', 'x'), false, 'a write that does not last says so');
    assert.equal(storage.get('slot1'), 'x', 'and is kept for the rest of the tab');
    assert.equal(storage.check(), 'session', 'Save.write checks again before each save');
    assert.equal(storage.get('slot1'), 'x', 'which keeps what is held while the store stays full');
    assert.deepEqual(stored, before);
  } finally {
    store.quota = Infinity;
  }
  assert.equal(storage.check(), 'ok', 'room again: writes last');
  assert.deepEqual(stored, before, 'the probe left every stored text as it was');
  assert.equal(storage.get('slot1'), null, 'the held text is dropped');
});

test('the boot check leaves every stored text as it was, in every kind of store', () => {
  /** @type {Array<[string, Partial<typeof store>, boolean]>} name, the store's state, whether it holds a meta record */
  const cases = [
    ['working, with a meta record', {}, true],
    ['working, without one', {}, false],
    ['full to its quota, with a meta record', { quota: -1 }, true],
    ['full to its quota, without one', { quota: -1 }, false],
    ['refusing every write, with a meta record', { full: true }, true],
  ];
  for (const [name, state, withMeta] of cases) {
    stored.clear();
    Object.assign(store, { full: false, blocked: false, quota: Infinity });
    assert.equal(storage.check(), 'ok', name);
    assert.equal(Save.writeWith(storage, 0, stateOf(baseSave()), 'manual').ok, true, name);
    if (withMeta) assert.equal(storage.set('meta', META), true, name);
    const before = new Map(stored);
    Object.assign(store, state);
    if (store.quota < 0) store.quota = used();
    storage.check();
    assert.deepEqual(stored, before, name);
  }
  Object.assign(store, { full: false, blocked: false, quota: Infinity });
  // The probe is the record with a space after it. Were the page stopped before the record is put back, the space
  // after the JSON text leaves its meaning as it was.
  assert.deepEqual(Save.parseMeta(META + ' '), Save.parseMeta(META));
  assert.equal(Save.parseMeta(META).ok, true);
});

// ---------------------------------------------------------------- the old prefixes

/**
 * What the seam answers in the other kind of build.
 * @template T
 * @param {boolean} debug what DEBUG is while `read` runs
 * @param {() => T} read the question
 * @returns {T} its answer
 */
function asBuild(debug, read) {
  const keep = globalThis.DEBUG;
  globalThis.DEBUG = debug;
  try {
    return read();
  } finally {
    globalThis.DEBUG = keep;
  }
}
// The old prefixes, from the seam's own constants (one place holds each; this test does not spell them).
const OLD = storage.legacyPrefix(),
  OLD_RELEASE = asBuild(false, () => storage.legacyPrefix());
/**
 * An empty, working store, with what the seam holds for the tab dropped, then the given texts stored.
 * @param {Record<string, string>} texts key (with its prefix) to text
 */
function storeHolding(texts) {
  stored.clear();
  Object.assign(store, { full: false, blocked: false, quota: Infinity, noRemove: false });
  assert.equal(storage.check(), 'ok'); // a working check drops what was held for the tab
  stored.clear();
  for (const [key, text] of Object.entries(texts)) stored.set(key, text);
}
// A slot as 1.0.0 stored it: the old format id, under the old prefix.
const OLD_SLOT = JSON.stringify(Object.assign(baseSave(), { format: Save.LEGACY_FORMAT }));
const OLD_KEYS = {
  [OLD + 'slot0']: OLD_SLOT,
  [OLD + 'slot0.bak']: OLD_SLOT,
  [OLD + 'options']: '{"v":1}',
  [OLD + 'meta']: META,
  [OLD + 'junk']: 'not one of the names',
};

test('the old prefixes: each key 1.0.0 stored is copied once to the new prefix, and the old key is kept', () => {
  assert.deepEqual(
    [storage.PREFIX, storage.DEBUG_PREFIX, PREFIX],
    ['lf1.', 'lf1d.', 'lf1d.'],
    'this is the debug build',
  );
  assert.equal(OLD, OLD_RELEASE.slice(0, -1) + 'd.', 'the old debug prefix pairs with the old release one, as now');
  assert.notEqual(OLD_RELEASE, storage.PREFIX);
  assert.notEqual(OLD, storage.DEBUG_PREFIX);
  storeHolding({ ...OLD_KEYS, [OLD_RELEASE + 'slot1']: OLD_SLOT });
  assert.equal(storage.check(), 'ok');
  for (const name of ['slot0', 'slot0.bak', 'options', 'meta']) {
    assert.equal(stored.get(PREFIX + name), OLD_KEYS[OLD + name], name + ' is copied as it was');
    assert.equal(storage.get(name), OLD_KEYS[OLD + name], name + ' is what the game reads');
  }
  for (const [key, text] of Object.entries(OLD_KEYS)) assert.equal(stored.get(key), text, key + ' is kept');
  assert.equal(stored.has(PREFIX + 'junk'), false, 'a key that is not one of the names is not copied');
  assert.equal(stored.has(PREFIX + 'slot1'), false, "the release build's old keys are not the debug build's");
  assert.equal(stored.get(PREFIX + storage.COPIED), '4', 'the marker: four keys copied');
  assert.deepEqual(storage.keys(), ['meta', 'options', 'slot0', 'slot0.bak'], 'the marker is not listed');
  assert.equal(storage.get(storage.COPIED), null, 'nor read');
  assert.equal(storage.set(storage.COPIED, 'x'), false, 'nor written');
  assert.equal(stored.size, 6 + 4 + 1);
  // Once only: a later old text, or a later erase of the copies, brings nothing over again.
  stored.set(OLD + 'slot0', 'a later text');
  stored.set(OLD + 'slot2', OLD_SLOT);
  assert.equal(storage.check(), 'ok');
  assert.equal(stored.get(PREFIX + 'slot0'), OLD_SLOT);
  assert.equal(stored.has(PREFIX + 'slot2'), false);
  for (const name of storage.keys()) assert.equal(storage.remove(name), true);
  assert.equal(storage.check(), 'ok');
  assert.deepEqual(storage.keys(), [], 'an erased save does not come back from the old keys');
  assert.equal(stored.get(OLD + 'slot0'), 'a later text', 'and the old keys are still kept');
});

test('the old prefixes: the release build copies from the old release prefix only', () => {
  asBuild(false, () => {
    assert.deepEqual([storage.prefix(), storage.legacyPrefix()], [storage.PREFIX, OLD_RELEASE]);
    storeHolding({ [OLD_RELEASE + 'slot2']: OLD_SLOT, [OLD + 'slot0']: OLD_SLOT });
    assert.equal(storage.check(), 'ok');
    assert.equal(stored.get(storage.PREFIX + 'slot2'), OLD_SLOT);
    assert.equal(stored.get(storage.PREFIX + storage.COPIED), '1');
    assert.equal(stored.has(storage.PREFIX + 'slot0'), false);
    assert.equal(stored.has(storage.DEBUG_PREFIX + 'slot0'), false, 'the debug keys wait for the debug build');
  });
});

test('the old prefixes: a 1.0.0 save shows in its slot after the update, and loads', () => {
  storeHolding(OLD_KEYS);
  Save._test.reset();
  assert.equal(Save.init(), 'ok');
  const slots = Save.summaries();
  assert.equal(slots[0] && slots[0].name, baseSave().hero.name);
  const loaded = Save.loadWith(storage, 0);
  assert.deepEqual([loaded.ok, loaded.ok && loaded.fixes], [true, 0]);
  assert.equal(loaded.ok && loaded.save.format, Save.FORMAT);
  assert.equal(Save.writeWith(storage, 0, stateOf(baseSave()), 'manual').ok, true);
  assert.equal(JSON.parse(String(stored.get(PREFIX + 'slot0'))).format, Save.FORMAT, 'the next write has the new id');
  assert.equal(stored.get(OLD + 'slot0'), OLD_SLOT, 'the old key is kept as it was');
});

test('the old prefixes: a new install, or one this build already stored in, copies nothing', () => {
  storeHolding({});
  assert.equal(storage.check(), 'ok');
  assert.deepEqual([...stored], [[PREFIX + storage.COPIED, '0']], 'only the marker');
  stored.set(OLD + 'slot0', OLD_SLOT); // 1.0.0 opened again later
  assert.equal(storage.check(), 'ok');
  assert.equal(stored.has(PREFIX + 'slot0'), false);
  // Keys of this build with no marker: they are not mixed with old ones.
  storeHolding({ ...OLD_KEYS, [PREFIX + 'slot1']: 'this build' });
  assert.equal(storage.check(), 'ok');
  assert.deepEqual(storage.keys(), ['slot1']);
  assert.equal(stored.get(PREFIX + storage.COPIED), '0');
});

test('the old prefixes: a copy that does not fit leaves no part of it, and the old saves are held for the tab', () => {
  storeHolding(OLD_KEYS);
  store.quota = used() + 2 * PREFIX.length + 30 + OLD_SLOT.length; // room for the marker and one slot, not two
  const before = new Map(stored);
  assert.equal(storage.check(), 'session', 'writes are not known to last');
  assert.deepEqual(stored, before, 'no copied key and no marker are left');
  assert.equal(storage.get('slot0'), OLD_SLOT, 'the old save is read, from what is held for the tab');
  assert.deepEqual(storage.keys(), ['meta', 'options', 'slot0', 'slot0.bak']);
  assert.equal(storage.set('slot1', 'x'), false);
  assert.deepEqual(stored, before);
  // Room again: the copy is made at the next check.
  store.quota = Infinity;
  assert.equal(storage.check(), 'ok');
  assert.equal(stored.get(PREFIX + 'slot0'), OLD_SLOT);
  assert.equal(stored.get(PREFIX + storage.COPIED), '4');
  assert.equal(storage.get('slot1'), null, 'the text held while writes did not last is dropped');
});

test('the old prefixes: a full store, or one that refuses writes, shows the old saves and changes nothing', () => {
  for (const state of [{ full: true }, { quota: -1 }]) {
    storeHolding(OLD_KEYS);
    Object.assign(store, state);
    if (store.quota < 0) store.quota = used();
    const before = new Map(stored);
    Save._test.reset();
    assert.equal(Save.init(), 'session', JSON.stringify(state));
    assert.equal(Save.summaries()[0]?.name, baseSave().hero.name, 'the old save is listed');
    assert.deepEqual(stored, before, 'nothing stored was changed');
  }
  Object.assign(store, { full: false, blocked: false, quota: Infinity });
  // A store whose reads throw holds nothing.
  storeHolding(OLD_KEYS);
  store.blocked = true;
  assert.equal(storage.check(), 'session');
  assert.equal(storage.get('slot0'), null);
  store.blocked = false;
});

test('the old prefixes: a copy cut short (the marker still says pending) is made again', () => {
  storeHolding({ ...OLD_KEYS, [PREFIX + 'slot0']: OLD_SLOT, [PREFIX + storage.COPIED]: 'pending' });
  assert.equal(storage.check(), 'ok');
  assert.deepEqual(storage.keys(), ['meta', 'options', 'slot0', 'slot0.bak']);
  assert.equal(stored.get(PREFIX + storage.COPIED), '4');
});

// The boot probe writes '{}' to a meta record that is not there and removes it at once. A tab closed in between, two
// tabs probing at once (one puts back the '{}' the other wrote), or a store that refuses the removal leaves it behind;
// it is not something this build stored, so it does not stop the copy.
test('the old prefixes: a probe the boot check left in the meta record does not block the copy', () => {
  for (const left of ['{}', '{} ']) {
    storeHolding({ ...OLD_KEYS, [PREFIX + 'meta']: left });
    assert.equal(storage.check(), 'ok');
    for (const name of ['slot0', 'slot0.bak', 'options', 'meta']) {
      assert.equal(stored.get(PREFIX + name), OLD_KEYS[OLD + name], JSON.stringify(left) + ': ' + name + ' is copied');
    }
    assert.equal(stored.get(PREFIX + storage.COPIED), '4', 'the marker: four keys copied');
  }
  // A real meta record of this build still means this build has stored: nothing is copied.
  storeHolding({ ...OLD_KEYS, [PREFIX + 'meta']: '{"canary":"x"}' });
  assert.equal(storage.check(), 'ok');
  assert.equal(stored.has(PREFIX + 'slot0'), false);
  assert.equal(stored.get(PREFIX + storage.COPIED), '0');
});

test('the old prefixes: a store that refuses removals keeps the probe, and the copy is still made', () => {
  storeHolding(OLD_KEYS);
  store.noRemove = true;
  try {
    assert.equal(storage.check(), 'session', 'the probe could not be taken back');
    assert.equal(stored.get(PREFIX + 'meta'), '{}', 'the probe is left in the store');
    assert.equal(stored.has(PREFIX + storage.COPIED), false, 'no copy yet');
    // The next boot: the probe of the probe is put back by a write, so writes last, and the copy is made.
    assert.equal(storage.check(), 'ok');
    for (const name of ['slot0', 'slot0.bak', 'options', 'meta']) {
      assert.equal(stored.get(PREFIX + name), OLD_KEYS[OLD + name], name + ' is copied');
    }
    assert.equal(stored.get(PREFIX + storage.COPIED), '4');
  } finally {
    store.noRemove = false;
  }
});
