// The storage seam (ARCHITECTURE 3.22), over localStorage; the only file that may name it (ARCHITECTURE 7.1, S8).
// Keys: <p>slot0..2, <p>slot0..2.bak, <p>slot0..2.pre, <p>options, <p>meta, and the marker <p>copied. Nothing else is
// ever stored. Release prefix 'lf1.', debug prefix 'lf1d.', so a debug session never touches a player's saves.
// Builds before the rename stored under LEGACY_PREFIX and LEGACY_DEBUG_PREFIX: check() copies their keys once.

// What the game wrote while writes do not last: a text, or null for a key it removed. Reads look here first, so the
// game sees its own changes for the rest of the tab, and the stored texts stay as they were.
const memory = new Map();
/** @type {null | 'ok' | 'session'} null until check() has run. 'session': writes go to `memory` and do not last */
let mode = null;
// Whether the persistent store answered the last check's read. A store that is full or refuses writes can still be
// read, so the saves in it stay visible while writes go to `memory`.
let readable = false;
// The only keys the game stores, without the prefix.
const NAMES = [
  'slot0',
  'slot1',
  'slot2',
  'slot0.bak',
  'slot1.bak',
  'slot2.bak',
  'slot0.pre',
  'slot1.pre',
  'slot2.pre',
  'options',
  'meta',
];

// The marker check() writes under the prefix once the keys of older builds have been copied, or found absent. Its
// text is the number of keys copied, or PENDING while the copy is being made. It is not one of NAMES: the game never
// reads, writes or lists it.
const COPIED = 'copied',
  PENDING = 'pending';
// The text check() writes as its probe of the meta record when there is none. It is never a meta record the game
// wrote (the save module's always holds its fields), so where it is found it is a probe that was not taken back: the
// tab that wrote it was closed between the write and the removal, two tabs probed at once and one put back what the
// other had written, or the store refused the removal.
const BARE_PROBE = '{}';
/** The key prefix of the release build. */
const PREFIX = 'lf1.';
/** The key prefix of the debug build. */
const DEBUG_PREFIX = 'lf1d.';
/**
 * The key prefix the release build of 1.0.0, and of every build before the game was renamed Lampfarer (2026-12-20),
 * stored under. Read once by copyOnce; nothing writes under it.
 */
const LEGACY_PREFIX = 'ww1.';
/**
 * The key prefix the debug build of 1.0.0, and of every build before the game was renamed Lampfarer (2026-12-20),
 * stored under. Read once by copyOnce; nothing writes under it.
 */
const LEGACY_DEBUG_PREFIX = 'ww1d.';

/**
 * The key prefix.
 * @returns {string} DEBUG_PREFIX in the debug build, so a debug session never touches a player's saves, else PREFIX
 */
function prefix() {
  if (DEBUG) {
    return DEBUG_PREFIX;
  }
  return PREFIX;
}
/**
 * The key prefix older builds of the same kind (release or debug) stored under.
 * @returns {string} LEGACY_DEBUG_PREFIX in the debug build, else LEGACY_PREFIX
 */
function legacyPrefix() {
  if (DEBUG) {
    return LEGACY_DEBUG_PREFIX;
  }
  return LEGACY_PREFIX;
}
// The browser's localStorage, or null when there is none or it may not be read.
function store() {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
  } catch {
    // Reading `localStorage` throws when the browser blocks storage: then there is no store, and check() falls back
    // to the in-memory session store.
  }
  return null;
}
/**
 * Whether a key is one of NAMES.
 * @param {unknown} key the key, without the prefix
 * @returns {boolean} true when it is one of NAMES
 */
function known(key) {
  return typeof key === 'string' && NAMES.indexOf(key) >= 0;
}
/**
 * Whether a key under the prefix holds something this build stored. A meta record that is only a probe check() left
 * behind (BARE_PROBE, or that probe with check()'s space after it) does not count.
 * @param {Storage} storage the browser's store
 * @param {string} name one of NAMES
 * @returns {boolean} true when the key holds a text the game wrote
 * @throws {Error} when the store's read throws (legacyTexts catches it)
 */
function storedNow(storage, name) {
  const text = storage.getItem(prefix() + name);
  if (text === null) return false;
  return !(name === 'meta' && text.trim() === BARE_PROBE);
}
/**
 * The texts the one-time copy brings over. It is due while there is no marker and none of NAMES under the prefix, so a
 * copy never mixes with what this build stored and never brings back a save the player erased later; or while the
 * marker says PENDING, so a copy cut short is made again. A probe check() left in the meta record is not something
 * this build stored (storedNow).
 * @param {Storage} storage the browser's store
 * @returns {[string, string][] | null} [name, text] for each of NAMES stored under the old prefix (maybe none), or null
 *   when the copy is not due or the store cannot be read
 */
function legacyTexts(storage) {
  try {
    const now = prefix(),
      old = legacyPrefix();
    const mark = storage.getItem(now + COPIED);
    if (mark !== null && mark !== PENDING) return null;
    /** @type {[string, string][]} */
    const texts = [];
    for (const name of NAMES) {
      if (mark === null && storedNow(storage, name)) return null;
      const text = storage.getItem(old + name);
      if (typeof text === 'string') texts.push([name, text]);
    }
    return texts;
  } catch {
    return null;
  }
}
/**
 * Writes a text and reads it back.
 * @param {Storage} storage the browser's store
 * @param {string} key the key, with the prefix
 * @param {string} text the text
 * @returns {boolean} true when it reads back equal
 */
function put(storage, key, text) {
  try {
    storage.setItem(key, text);
    return storage.getItem(key) === text;
  } catch {
    return false;
  }
}
/**
 * The one-time copy from the old prefix, while writes last: each of NAMES stored under the old prefix is copied to the
 * same name under the prefix, the old key is left in place, and the marker is written, so it never happens again.
 * When the copy is not due, only a missing marker is written. All or nothing: when a write fails, the copied keys and
 * the marker are removed, and the next check tries again.
 * @param {Storage} storage the browser's store
 * @returns {boolean} true when the marker is stored with its final text (written now or before)
 */
function copyOnce(storage) {
  const now = prefix();
  const texts = legacyTexts(storage);
  if (texts === null) {
    try {
      if (storage.getItem(now + COPIED) !== null) return true;
    } catch {
      return false;
    }
    return put(storage, now + COPIED, '0');
  }
  let done = put(storage, now + COPIED, PENDING);
  for (const [name, text] of texts) done = done && put(storage, now + name, text);
  if (done && put(storage, now + COPIED, String(texts.length))) return true;
  for (const key of [...texts.map(([name]) => name), COPIED]) {
    try {
      storage.removeItem(now + key);
    } catch {
      // Nothing more can be done here: the copy did not take, and the next check tries again.
    }
  }
  return false;
}
/**
 * While writes do not last and the copy is still due, holds the old texts in `memory`, so the saves of an older build
 * stay visible for this tab. A text the game already holds is kept.
 * @param {Storage} storage the browser's store
 */
function holdLegacy(storage) {
  for (const [name, text] of legacyTexts(storage) ?? []) {
    if (!memory.has(name)) memory.set(name, text);
  }
}
/**
 * Puts the meta record back as the boot check found it, after its probe write.
 * @param {Storage} storage the browser's store
 * @param {string} key the meta record's key, with the prefix
 * @param {string | null} had its text before the probe, or null when there was none
 * @returns {boolean} true when the record reads back as it was
 */
function putBack(storage, key, had) {
  try {
    if (storage.getItem(key) !== had) {
      if (had === null) storage.removeItem(key);
      else storage.setItem(key, had);
    }
    return storage.getItem(key) === had;
  } catch {
    return false;
  }
}

/** The key-value store for saves and options. Every function answers false or null on any failure; none throws. */
export const SaveStore = {
  /** @testSeam */
  NAMES,
  /** @testSeam */
  prefix,
  /** @testSeam */
  legacyPrefix,
  /** @testSeam */
  PREFIX,
  /** @testSeam */
  DEBUG_PREFIX,
  /** @testSeam */
  COPIED,
  /**
   * Tests the store at boot, then keeps the answer. A read decides whether the stored texts can be seen; a write
   * decides whether new texts last. 'session' means writes are kept in memory for this tab only; the stored texts are
   * still read when the store can be read (a full store, or one that refuses writes).
   * The write is a probe of the meta record that needs one more character than the record holds, so a store with no
   * room left refuses it (rewriting a text with itself needs no room, and a full store would pass). The record is put
   * back at once and read back; only then is the mode 'ok'. The probe is the record with a space after it, which
   * leaves a JSON text's meaning as it was, so the record reads the same even if it were never put back.
   * Then the keys older builds stored under the old prefix are copied once (copyOnce). If that copy cannot be made,
   * the mode is 'session', and, as whenever writes do not last and the copy is still due, the old texts are held for
   * this tab (holdLegacy).
   * @returns {'ok'|'session'} the storage mode
   */
  check() {
    const storage = store();
    mode = 'session';
    readable = false;
    if (!storage) return mode;
    const metaKey = prefix() + 'meta';
    let had;
    try {
      had = storage.getItem(metaKey);
      readable = true;
    } catch {
      return mode;
    }
    const probe = had === null ? BARE_PROBE : had + ' ';
    let held = false;
    try {
      storage.setItem(metaKey, probe);
      held = storage.getItem(metaKey) === probe;
    } catch {
      // The write was refused (full, or not allowed): writes fail, and what is stored can still be read.
    }
    if (putBack(storage, metaKey, had) && held) {
      mode = 'ok';
      memory.clear(); // texts held during an outage are not read again in a later one
      if (copyOnce(storage)) return mode;
      mode = 'session';
    }
    holdLegacy(storage);
    return mode;
  },
  /**
   * Reads a stored text.
   * @param {string} key one of NAMES
   * @returns {string|null} the text, or null when absent, unreadable or not one of NAMES
   */
  get(key) {
    if (!known(key)) return null;
    if (mode === null) SaveStore.check();
    if (mode === 'session' && memory.has(key)) return memory.get(key);
    if (mode === 'session' && !readable) return null;
    try {
      const storage = store();
      if (!storage) return null;
      const value = storage.getItem(prefix() + key);
      return typeof value === 'string' ? value : null;
    } catch {
      return null;
    }
  },
  /**
   * Stores a text. In session mode it is kept in memory, the stored text is left as it was, and the answer is false,
   * since it will not last.
   * @param {string} key one of NAMES
   * @param {string} text the text
   * @returns {boolean} true only when the text reached persistent storage and read back equal
   */
  set(key, text) {
    if (!known(key) || typeof text !== 'string') return false;
    if (mode === null) SaveStore.check();
    if (mode === 'session') {
      memory.set(key, text);
      return false;
    }
    try {
      const storage = store();
      if (!storage) return false;
      storage.setItem(prefix() + key, text);
      return storage.getItem(prefix() + key) === text;
    } catch {
      return false;
    }
  },
  /**
   * Removes a stored text. In session mode the key reads as absent for the rest of the tab, and the stored text is
   * left as it was.
   * @param {string} key one of NAMES
   * @returns {boolean} true when the key is gone afterwards (persistent) or was there (session); false on failure
   */
  remove(key) {
    if (!known(key)) return false;
    if (mode === null) SaveStore.check();
    if (mode === 'session') {
      const was = SaveStore.get(key) !== null;
      memory.set(key, null);
      return was;
    }
    try {
      const storage = store();
      if (!storage) return false;
      storage.removeItem(prefix() + key);
      return storage.getItem(prefix() + key) === null;
    } catch {
      return false;
    }
  },
  /**
   * Every stored key under the game's prefix but the marker, without the prefix.
   * @returns {string[]} the keys, sorted
   */
  keys() {
    if (mode === null) SaveStore.check();
    const out = [];
    if (mode !== 'session' || readable) {
      try {
        const storage = store(),
          keyPrefix = prefix();
        for (let i = 0; storage && i < storage.length; i++) {
          const key = storage.key(i);
          if (typeof key === 'string' && key.startsWith(keyPrefix) && key !== keyPrefix + COPIED) {
            out.push(key.slice(keyPrefix.length));
          }
        }
      } catch {
        // Storage that cannot be read lists what was found before the failure (usually nothing).
      }
    }
    if (mode === 'session') {
      for (const [key, value] of memory) {
        const index = out.indexOf(key);
        if (value === null && index >= 0) out.splice(index, 1);
        else if (value !== null && index < 0) out.push(key);
      }
    }
    return out.sort();
  },
};
