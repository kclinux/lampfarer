// The write path and the load path of ARCHITECTURE 3.22 against stores that fail:
//   - a fault at every changing call of every write (quota, refusal, a read-back that differs, a page
//     that dies), then a load: the slot gives the old save or the new one, never neither;
//   - every pairing of main copy and backup copy (empty, good, four kinds of damaged, newer version);
//   - the newer-version lock; the pre-update copy; erase and recover; the in-memory fallback;
//   - Save.write / Save.load on a fake Platform.storage: health, events, the slot Continue picks.
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/kernel.save.store.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { Save } from '../../src/game/save.js';
import { Platform } from '../../src/core/platform/platform.js';
import { Events } from '../../src/core/events.js';
import { Log } from '../../src/core/errors.js';
import {
  setupContent,
  baseSave,
  otherSave,
  stateOf,
  memStore,
  faultStore,
  sessionStore,
  snapshot,
  FAULT_MODES,
  assertValidSave,
  accepted,
  need,
  asIf,
} from './save.lib.mjs';

/** @typedef {import('../../src/game/save.js').Store} Store */
/** @typedef {import('../../src/game/state.js').GameState} GameState */
/** @typedef {Omit<GameState, 'slot'>} SavedState a state as a save gives it back (Save.toState): all but the slot */

/** @type {('auto' | 'manual' | 'waystone')[]} the kinds of a write */
const KINDS = ['auto', 'manual', 'waystone'];

setupContent();
Log.quiet = true;
const clock = { now: 1797500000000 };
function fresh() {
  Save._test.reset();
  Save.configure({ now: () => clock.now });
  clock.now = 1797500000000;
}
fresh();

const KEYS = (/** @type {number} */ slot) => ['slot' + slot, 'slot' + slot + '.bak', 'slot' + slot + '.pre'];
const canon = (/** @type {Parameters<typeof Save.serialize>[0]} */ save) => Save.serialize(save);
const game = (/** @type {string | undefined} */ text) => {
  const result = Save.parse(need(text, 'a test text'));
  assert.equal(result.ok, true, 'a test text must parse');
  return canon(result.save);
};
/**
 * Some play: something saved changes and the clock moves.
 * @template {SavedState} S a state, with or without its slot
 * @param {S} state the state, changed in place
 * @returns {S} the same state
 */
function play(state) {
  state.res.glim += 5;
  state.tally.time += 60;
  state.tally.kills += 1;
  clock.now += 60000;
  return state;
}
/**
 * Writes a state through a working store.
 * @param {SavedState} state the state
 * @param {number} [slot] the slot
 * @returns {string} the stored main text
 */
function textOfWrite(state, slot = 0) {
  const store = memStore();
  assert.deepEqual(Save.writeWith(store, slot, state, 'auto'), { ok: true });
  return need(store.data.get('slot' + slot), 'the written text');
}
const baseState = () => stateOf(baseSave());
const GARBAGE = '{"format":"' + Save.FORMAT + '","v":1,"hero":{"cls":"gladew';
// The seven things one stored copy can be.
function copyKinds() {
  const good = textOfWrite(baseState());
  return {
    empty: null,
    ok: good,
    not_json: GARBAGE,
    not_save: '{"format":"somebody-elses-save","v":1}',
    corrupt: JSON.stringify({ format: Save.FORMAT, v: 1, hero: { cls: 'necromancer' } }),
    too_big: good + ' '.repeat(70000 - good.length),
    newer: JSON.stringify(Object.assign(baseSave(), { v: 7, meta: { savedAt: 1, kind: 'auto', build: '7.0.0' } })),
  };
}
const DAMAGED = ['not_json', 'not_save', 'corrupt', 'too_big'];
/** @type {(toVersion: number) => (raw: Record<string, unknown>) => Record<string, unknown>} */
const sampleStep = (toVersion) => (raw) => {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const field of [
    'format',
    'hero',
    'gear',
    'res',
    'relics',
    'kindlings',
    'pos',
    'respawn',
    'waystones',
    'flags',
    'quests',
    'codex',
    'moths',
    'rooms',
    'hubVisits',
    'ring',
    'tally',
    'difficulty',
    'rngSeed',
    'meta',
  ]) {
    if (Object.prototype.hasOwnProperty.call(raw, field)) out[field] = raw[field];
  }
  out.v = toVersion;
  return out;
};

// ---------------------------------------------------------------- the write path, step by step

test('write path: the calls a healthy write makes, in order', () => {
  fresh();
  const store = memStore();
  const gameState = baseState();
  assert.deepEqual(Save.writeWith(store, 0, gameState, 'manual'), { ok: true });
  assert.deepEqual(store.operations, ['set slot0'], 'first save: the main copy only');
  const firstText = need(store.data.get('slot0'), 'slot0');
  assert.deepEqual(JSON.parse(firstText).meta, { savedAt: clock.now, kind: 'manual', build: 'test' });
  assert.deepEqual(
    gameState.meta,
    { savedAt: clock.now, kind: 'manual', build: 'test' },
    'the state learns what was written',
  );
  store.operations.length = 0;
  play(gameState);
  assert.deepEqual(Save.writeWith(store, 0, gameState, 'auto'), { ok: true });
  assert.deepEqual(store.operations, ['set slot0.bak', 'set slot0'], 'then: main to backup, then main');
  assert.equal(store.data.get('slot0.bak'), firstText, 'the backup is the previous main text, unchanged');
  const secondText = need(store.data.get('slot0'), 'slot0');
  store.operations.length = 0;
  play(gameState);
  Save.writeWith(store, 0, gameState, 'waystone');
  assert.equal(store.data.get('slot0.bak'), secondText);
  assert.equal(JSON.parse(need(store.data.get('slot0'), 'slot0')).meta.kind, 'waystone');
  assert.deepEqual([...store.data.keys()].sort(), ['slot0', 'slot0.bak'], 'nothing else is ever stored');
  // A main copy equal to the backup is not copied again.
  const twinStore = memStore(
    new Map([
      ['slot1', secondText],
      ['slot1.bak', secondText],
    ]),
  );
  const loaded = accepted(Save.loadWith(twinStore, 1));
  Save.writeWith(twinStore, 1, play(Save.toState(loaded.save)), 'auto');
  assert.deepEqual(twinStore.operations, ['set slot1']);
});

test('write path: bad arguments and a state that cannot be saved write nothing', () => {
  fresh();
  const store = memStore();
  const gameState = baseState();
  for (const [slot, kind, state] of [
    [3, 'auto', gameState],
    [-1, 'auto', gameState],
    ['0', 'auto', gameState],
    [0.5, 'auto', gameState],
    [0, 'cloud', gameState],
    [0, undefined, gameState],
    [0, 'auto', null],
    [0, 'auto', 'x'],
    [0, 'auto', []],
  ]) {
    assert.deepEqual(Save.writeWith(store, asIf(slot), asIf(state), asIf(kind)), { ok: false, reason: 'corrupt' });
  }
  // The pre-write check: anything Save.parse would have to repair is refused, and both copies stay.
  Save.writeWith(store, 0, gameState, 'auto');
  play(gameState);
  Save.writeWith(store, 0, gameState, 'auto');
  const before = snapshot(store.data);
  /** @type {((saved: SavedState) => void)[]} */
  const breakers = [
    (saved) => {
      saved.hero.hp = 0;
    },
    (saved) => {
      saved.hero.hp = NaN;
    },
    (saved) => {
      saved.hero.hp = 1e9;
    },
    (saved) => {
      saved.hero.level = 16;
    },
    (saved) => {
      saved.hero.xp = 1.5;
    },
    (saved) => {
      saved.hero.name = 'Pip*';
    },
    (saved) => {
      saved.hero.name = ' Pip';
    },
    (saved) => {
      saved.hero.cls = 'necromancer';
    },
    (saved) => {
      delete (/** @type {Partial<GameState>} */ (saved).hero); // a state with no hero, on purpose
    },
    (saved) => {
      saved.res.glim = -1;
    },
    (saved) => {
      saved.res.glim = Infinity;
    },
    (saved) => {
      saved.flags.add('made.up.flag');
    },
    (saved) => {
      saved.flags.add('tw_01.anything');
    },
    (saved) => {
      saved.pos.room = 'zz_lab';
    },
    (saved) => {
      saved.respawn.room = 'tw_02';
    },
    (saved) => {
      saved.waystones.add('tw_02');
    },
    (saved) => {
      saved.rooms.set('xx_9', { c: 0, n: 0, nb: 0, h: 0 });
    },
    (saved) => {
      saved.quests.set('q_root', { s: 3, step: 0, n: 0 });
    },
    (saved) => {
      saved.hero.talents.push('ew_3a');
    },
    (saved) => {
      saved.gear.focus = 6;
    },
    (saved) => {
      saved.difficulty = 'nightmare';
    },
    (saved) => {
      saved.rngSeed = -1;
    },
    (saved) => {
      saved.tally.time = -5;
    },
    (saved) => {
      saved.moths.add('moth_xx');
    },
    (saved) => {
      saved.codex.add('tab_none');
    },
    (saved) => {
      saved.hero.points = 18;
    },
    (saved) => {
      saved.relics.kindle = asIf(1);
    },
    (saved) => {
      saved.hubVisits = 2.5;
    },
    (saved) => {
      const loop = {};
      loop.self = loop;
      saved.hero.look = asIf(loop);
    },
  ];
  for (const breaker of breakers) {
    const state = play(Save.toState(accepted(Save.loadWith(store, 0)).save));
    breaker(state);
    const count = Log.count;
    assert.deepEqual(Save.writeWith(store, 0, state, 'auto'), { ok: false, reason: 'corrupt' }, String(breaker));
    assert.equal(Log.count, count + 1, 'the refusal is logged');
    assert.equal(snapshot(store.data), before, 'both stored copies stay as they are');
  }
});

test('write path: the derived flags in a saved text are always the computed ones', () => {
  fresh();
  const gameState = baseState();
  gameState.flags.delete('has.kindle'); // the state forgot one, and claims two it has not earned
  gameState.flags.add('has.prism');
  gameState.flags.add('moths.9');
  const store = memStore();
  assert.deepEqual(Save.writeWith(store, 0, gameState, 'auto'), { ok: true });
  assert.deepEqual(
    JSON.parse(need(store.data.get('slot0'), 'slot0')).flags.filter((/** @type {string} */ flag) =>
      /^(has|moths)\./.test(flag),
    ),
    ['has.kindle'],
  );
});

// ---------------------------------------------------------------- fault injection

/**
 * A starting state of a fault run: what the store holds, and either that the session loads the slot first and
 * plays on (load true) or the state it writes instead.
 * @typedef {{ data: Map<string, string>, load: true } | { data: Map<string, string>, load: false,
 *   state: () => SavedState }} FaultScenario
 */
/**
 * The starting states of the fault runs over a slot of this version.
 * @returns {Record<string, () => FaultScenario>} each scenario by name
 */
function scenarios() {
  const firstText = textOfWrite(baseState());
  const changed = play(baseState());
  changed.res.glim = 900;
  const changedText = textOfWrite(changed);
  const other = () => stateOf(otherSave());
  return {
    'empty slot, a new game': () => ({ data: new Map(), load: false, state: baseState }),
    'main only': () => ({ data: new Map([['slot0', firstText]]), load: true }),
    'main and backup': () => ({
      data: new Map([
        ['slot0', changedText],
        ['slot0.bak', firstText],
      ]),
      load: true,
    }),
    'main equals backup': () => ({
      data: new Map([
        ['slot0', firstText],
        ['slot0.bak', firstText],
      ]),
      load: true,
    }),
    'main damaged, loaded from the backup': () => ({
      data: new Map([
        ['slot0', GARBAGE],
        ['slot0.bak', firstText],
      ]),
      load: true,
    }),
    'main and a damaged backup': () => ({
      data: new Map([
        ['slot0', changedText],
        ['slot0.bak', GARBAGE],
      ]),
      load: true,
    }),
    'a new game over a used slot': () => ({
      data: new Map([
        ['slot0', changedText],
        ['slot0.bak', firstText],
      ]),
      load: false,
      state: other,
    }),
    'a new game over a used slot with a pre-update copy': () => ({
      data: new Map([
        ['slot0', changedText],
        ['slot0.bak', firstText],
        ['slot0.pre', 'an old text'],
      ]),
      load: false,
      state: other,
    }),
  };
}
/**
 * One write with one fault, then the checks.
 * @param {() => FaultScenario} build makes the starting state
 * @param {{ at: number, mode: string }} plan the changing call that goes wrong, and how (FAULT_MODES)
 * @param {string} label the case, for the messages
 * @param {number} version the save format version in force
 * @returns {boolean} whether the fault was reached
 */
function faultRun(build, plan, label, version) {
  const scenario = build();
  const data = scenario.data;
  data.set('slot1', 'another slot');
  data.set('options', '{"v":1}');
  const oldLoad = Save.loadWith(memStore(new Map(data)), 0);
  const OLD = oldLoad.ok ? canon(oldLoad.save) : null;
  // The same write on a store that works, to learn the new text.
  const clean = memStore(new Map(data));
  const cleanState = scenario.load ? play(Save.toState(accepted(Save.loadWith(clean, 0)).save)) : scenario.state();
  assert.deepEqual(
    Save.writeWith(clean, 0, cleanState, 'auto'),
    { ok: true },
    label + ': the scenario writes on a healthy store',
  );
  const NEW = game(clean.data.get('slot0'));
  clock.now = 1797500000000;
  // Now with the fault.
  const faulty = faultStore(data, plan);
  const state = scenario.load ? play(Save.toState(accepted(Save.loadWith(faulty, 0)).save)) : scenario.state();
  let result = /** @type {ReturnType<typeof Save.writeWith> | undefined} */ (undefined);
  assert.doesNotThrow(() => {
    result = Save.writeWith(faulty, 0, state, 'auto');
  }, label);
  assert.ok(result, label);
  if (faulty.hits === 0) assert.deepEqual(result, { ok: true }, label + ': the fault was not reached');
  else if (result.ok) {
    assert.ok(
      faulty.operations.some((operation) => operation.startsWith('remove')),
      label + ': only a failed remove may leave the write good',
    );
  } else assert.deepEqual(result, { ok: false, reason: 'storage' }, label);
  for (const operation of faulty.operations) {
    assert.ok(
      KEYS(0).includes(operation.split(' ')[1]),
      label + ': only the keys of this slot are touched, saw ' + operation,
    );
  }
  assert.equal(data.get('slot1'), 'another slot', label);
  assert.equal(data.get('options'), '{"v":1}', label);
  // A new page loads the slot.
  const after = Save.loadWith(memStore(data), 0);
  if (result.ok) {
    assert.equal(after.ok, true, label);
    assert.equal(canon(after.save), NEW, label + ': a write that said yes is there');
  } else if (OLD !== null) {
    assert.equal(after.ok, true, label + ': the slot must still load, got ' + (after.ok ? undefined : after.reason));
    const got = canon(after.save);
    assert.ok(got === OLD || got === NEW, label + ': the slot gives the old save or the new one');
    assertValidSave(after.save);
  } else {
    // Nothing was there before. Either the new save is there, or the slot is empty again.
    if (after.ok) assert.equal(canon(after.save), NEW, label);
    else {
      assert.equal(data.has('slot0'), false, label + ': a failed first write leaves no broken text behind');
      assert.equal(Save.summariesWith(memStore(data))[0], null);
    }
  }
  // The pre-update copy never becomes a damaged text.
  if (data.has('slot0.pre') && version > 1) {
    const parsed = Save.parse(/** @type {string} */ (data.get('slot0.pre'))); // has() said it is there
    assert.ok(parsed.ok && parsed.v < version, label + ': the pre-update copy is a good older save');
  }
  // And the game can go on: the next save on a healthy store works and loads.
  const again = memStore(data);
  const reloaded = Save.loadWith(again, 0);
  // A slot that does not load now did not load before either (the checks above), so the scenario is a new game.
  const nextState = reloaded.ok
    ? play(play(Save.toState(reloaded.save)))
    : /** @type {Extract<FaultScenario, { load: false }>} */ (scenario).state();
  assert.deepEqual(Save.writeWith(again, 0, nextState, 'manual'), { ok: true }, label + ': the next save works');
  const lastLoad = Save.loadWith(memStore(data), 0);
  assert.equal(lastLoad.ok, true, label);
  assert.equal(lastLoad.restored, false, label);
  return faulty.hits > 0;
}

test('fault injection: a fault at every changing call of every write, then load: old save or new save', (context) => {
  fresh();
  const all = scenarios();
  let cases = 0,
    reached = 0;
  for (const name of Object.keys(all)) {
    // How many changing calls the healthy write makes.
    const scenario = all[name]();
    const probe = memStore(scenario.data);
    Save.writeWith(
      probe,
      0,
      scenario.load ? play(Save.toState(accepted(Save.loadWith(probe, 0)).save)) : scenario.state(),
      'auto',
    );
    const calls = probe.operations.length;
    assert.ok(calls >= 1 && calls <= 3, name + ': ' + probe.operations.join(', '));
    for (const mode of FAULT_MODES) {
      for (let at = 0; at <= calls; at++) {
        fresh();
        if (faultRun(all[name], { at, mode }, name + ' / ' + mode + ' at call ' + at, 1)) reached++;
        cases++;
      }
    }
  }
  context.diagnostic(
    'fault-injection cases (version 1): ' +
      cases +
      ' (' +
      Object.keys(all).length +
      ' starting states x ' +
      FAULT_MODES.length +
      ' fault kinds x every changing call); the fault was reached in ' +
      reached,
  );
});

test('fault injection: the same over a slot that holds an older-version save (write step 5)', (context) => {
  fresh();
  const olderText = textOfWrite(baseState());
  const changed = play(baseState());
  changed.res.glim = 900;
  const changedText = textOfWrite(changed);
  /** @type {Record<string, () => FaultScenario>} */
  const builds = {
    'older main only': () => ({ data: new Map([['slot0', olderText]]), load: true }),
    'older main and older backup': () => ({
      data: new Map([
        ['slot0', changedText],
        ['slot0.bak', olderText],
      ]),
      load: true,
    }),
    'older main, a pre-update copy of the same version': () => ({
      data: new Map([
        ['slot0', changedText],
        ['slot0.pre', olderText],
      ]),
      load: true,
    }),
    'older main damaged, loaded from the older backup': () => ({
      data: new Map([
        ['slot0', GARBAGE],
        ['slot0.bak', olderText],
      ]),
      load: true,
    }),
  };
  let cases = 0,
    reached = 0;
  for (const name of Object.keys(builds)) {
    for (const mode of FAULT_MODES) {
      for (let at = 0; at <= 3; at++) {
        fresh();
        Save._test.setVersion(2, [sampleStep(2)]);
        if (faultRun(builds[name], { at, mode }, name + ' / ' + mode + ' at call ' + at, 2)) reached++;
        cases++;
      }
    }
  }
  fresh();
  context.diagnostic('fault-injection cases (migration): ' + cases + '; the fault was reached in ' + reached);
});

test('fault injection: reads that fail are treated as an empty key, and never throw', () => {
  fresh();
  const savedText = textOfWrite(baseState());
  for (let at = 0; at < 12; at++) {
    const data = new Map([['slot0', savedText]]);
    let count = 0;
    /** @type {Store} */
    const store = {
      get(key) {
        if (count++ === at) throw new Error('SecurityError');
        return data.get(key) ?? null;
      },
      set(key, value) {
        data.set(key, value);
        return true;
      },
      remove(key) {
        data.delete(key);
        return true;
      },
    };
    /** @type {ReturnType<typeof Save.loadWith>} */
    let loaded;
    let result = /** @type {ReturnType<typeof Save.writeWith> | undefined} */ (undefined);
    assert.doesNotThrow(() => {
      loaded = Save.loadWith(store, 0);
    });
    assert.doesNotThrow(() => {
      result = Save.writeWith(store, 0, play(loaded.ok ? Save.toState(loaded.save) : baseState()), 'auto');
      Save.summariesWith(store);
    });
    assert.ok(result, 'at ' + at + ': the write gave an answer');
    assert.ok(
      result.ok === true || result.reason === 'storage' || result.reason === 'locked',
      'at ' + at + ': ' + JSON.stringify(result),
    );
    const after = Save.loadWith(memStore(data), 0);
    assert.equal(after.ok, true, 'read fault at ' + at + ': the slot still loads');
  }
  // A store whose every call throws.
  const dead = {
    get() {
      throw new Error('gone');
    },
    set() {
      throw new Error('gone');
    },
    remove() {
      throw new Error('gone');
    },
  };
  assert.deepEqual(Save.loadWith(dead, 0), { ok: false, reason: 'not_save' });
  assert.deepEqual(Save.writeWith(dead, 0, baseState(), 'auto'), { ok: false, reason: 'storage' });
  assert.deepEqual(Save.summariesWith(dead), [null, null, null]);
  assert.equal(Save.eraseWith(dead, 0), true, 'nothing there to erase');
  assert.deepEqual(Save.recoverWith(dead, 0), { ok: false, reason: 'not_save' });
  assert.equal(Save.exportTextWith(dead, 0, 'save'), null);
  // A store that returns things that are not text.
  for (const junk of [undefined, 0, {}, [], true, 12345]) {
    const odd = {
      get() {
        return junk;
      },
      set() {
        return 'yes';
      },
      remove() {},
    };
    assert.deepEqual(Save.loadWith(asIf(odd), 0), { ok: false, reason: 'not_save' });
    assert.deepEqual(Save.writeWith(asIf(odd), 0, baseState(), 'auto'), { ok: false, reason: 'storage' });
  }
});

test('the in-memory fallback: copies are kept for the session, nothing counts as saved', () => {
  fresh();
  const savedText = textOfWrite(baseState());
  const persistent = new Map([['slot0', savedText]]);
  const store = sessionStore(persistent);
  const state = play(Save.toState(accepted(Save.loadWith(store, 0)).save));
  assert.deepEqual(Save.writeWith(store, 0, state, 'auto'), { ok: false, reason: 'storage', held: true });
  assert.equal(snapshot(persistent), snapshot(new Map([['slot0', savedText]])), 'persistent storage is untouched');
  const inSession = Save.loadWith(store, 0);
  assert.equal(inSession.ok, true);
  assert.equal(inSession.save.res.glim, state.res.glim, 'this page still sees its own latest save');
  assert.equal(store.memory.get('slot0.bak'), savedText);
  play(state);
  assert.deepEqual(Save.writeWith(store, 0, state, 'auto'), { ok: false, reason: 'storage', held: true });
  assert.deepEqual(store.operations, ['set slot0.bak', 'set slot0', 'set slot0.bak', 'set slot0']);
  // A new game in the fallback, and a store that keeps nothing at all.
  const fallback = sessionStore();
  assert.deepEqual(Save.writeWith(fallback, 2, baseState(), 'manual'), { ok: false, reason: 'storage', held: true });
  /** @type {Store} */
  const none = {
    get() {
      return null;
    },
    set() {
      return false;
    },
    remove() {
      return true;
    },
  };
  assert.deepEqual(Save.writeWith(none, 2, baseState(), 'manual'), { ok: false, reason: 'storage' });
});

// ---------------------------------------------------------------- every pairing of main copy and backup copy

test('damaged slots: every pairing of main and backup (7 x 7), for load, summary, write, erase, recover, export', (context) => {
  fresh();
  const kinds = copyKinds();
  const names = /** @type {(keyof typeof kinds)[]} */ (Object.keys(kinds));
  const mainSave = accepted(Save.parse(kinds.ok)).save;
  // The backup's good text is an earlier save of the same hero.
  const earlier = baseState();
  earlier.res.glim = 1;
  earlier.tally.time = 100;
  const backupOk = textOfWrite(earlier);
  let pairs = 0;
  for (const mainName of names) {
    for (const backupName of names) {
      fresh();
      const label = 'main ' + mainName + ', backup ' + backupName;
      const mainText = kinds[mainName],
        backupText = backupName === 'ok' ? backupOk : kinds[backupName];
      const make = () => {
        const data = new Map();
        if (mainText !== null) data.set('slot0', mainText);
        if (backupText !== null) data.set('slot0.bak', backupText);
        data.set('slot0.pre', 'left alone');
        return data;
      };
      const mainDamaged = DAMAGED.includes(mainName),
        backupDamaged = DAMAGED.includes(backupName);
      const anyNewer = mainName === 'newer' || (mainName !== 'ok' && backupName === 'newer');
      // -- load: never writes
      const data = make();
      const readOnly = {
        get: (/** @type {string} */ key) => (data.has(key) ? data.get(key) : null),
        set() {
          throw new Error('a load wrote');
        },
        remove() {
          throw new Error('a load removed');
        },
      };
      const loaded = Save.loadWith(readOnly, 0);
      const sum = Save.summariesWith(readOnly)[0];
      if (mainName === 'ok') {
        assert.equal(loaded.ok, true, label);
        assert.equal(loaded.restored, false, label);
        assert.deepEqual(loaded.save, mainSave, label);
        assert.ok(sum, label);
        assert.equal(sum.name, 'Pip Ashdown', label);
        assert.equal(sum.fromBackup, undefined, label);
      } else if (anyNewer) {
        assert.deepEqual(
          loaded,
          { ok: false, reason: 'newer_version', build: '7.0.0' },
          label + ': locked, the backup is not tried',
        );
        assert.deepEqual(sum, { locked: 'newer_version', build: '7.0.0' }, label);
      } else if (mainDamaged && backupName === 'ok') {
        assert.equal(loaded.ok, true, label);
        assert.equal(loaded.restored, true, label);
        assert.equal(loaded.save.res.glim, 1, label);
        assert.ok(sum, label);
        assert.equal(sum.fromBackup, true, label);
        assert.equal(sum.playTime, 100, label);
      } else if (mainDamaged) {
        assert.deepEqual(loaded, { ok: false, reason: mainName }, label);
        assert.deepEqual(sum, { damaged: mainName }, label);
      } else if (backupName === 'ok') {
        assert.deepEqual(
          loaded,
          { ok: false, reason: 'not_save' },
          label + ': an erased slot is recovered, not loaded',
        );
        assert.deepEqual(sum, { erased: true }, label);
      } else if (backupDamaged) {
        assert.deepEqual(loaded, { ok: false, reason: backupName }, label);
        assert.deepEqual(sum, { damaged: backupName }, label);
      } else {
        assert.deepEqual(loaded, { ok: false, reason: 'not_save' }, label);
        assert.equal(sum, null, label);
      }
      // -- a new game written into the slot
      {
        const slotData = make(),
          store = memStore(slotData),
          before = snapshot(slotData);
        const result = Save.writeWith(store, 0, stateOf(otherSave()), 'manual');
        const locked =
          mainName === 'newer' ||
          backupName === 'newer' ||
          (mainDamaged && backupName !== 'ok') ||
          (mainName === 'empty' && backupDamaged);
        if (locked) {
          assert.deepEqual(result, { ok: false, reason: 'locked' }, label + ': a new game');
          assert.equal(snapshot(slotData), before, label + ': a refused write changes nothing');
          assert.deepEqual(store.operations, [], label);
        } else {
          assert.deepEqual(result, { ok: true }, label + ': a new game');
          assert.equal(accepted(Save.loadWith(memStore(slotData), 0)).save.hero.name, 'Juno Fell', label);
          assert.equal(
            slotData.get('slot0.bak'),
            mainName === 'ok' ? mainText : backupText === null ? undefined : backupText,
            label + ': only a good main copy becomes the backup',
          );
          assert.equal(slotData.has('slot0.pre'), false, label + ': the pre-update copy of the replaced game goes');
        }
      }
      // -- the game that was loaded saves again
      if (loaded.ok) {
        const slotData = make(),
          store = memStore(slotData),
          before = snapshot(slotData);
        const state = play(Save.toState(accepted(Save.loadWith(store, 0)).save));
        const result = Save.writeWith(store, 0, state, 'auto');
        if (backupName === 'newer') {
          assert.deepEqual(result, { ok: false, reason: 'locked' }, label);
          assert.equal(snapshot(slotData), before, label);
        } else {
          assert.deepEqual(result, { ok: true }, label + ': the loaded game saves');
          assert.equal(
            slotData.get('slot0.bak'),
            mainName === 'ok' ? mainText : backupText,
            label + ': a damaged main copy is never copied to the backup',
          );
          assert.equal(
            slotData.get('slot0.pre'),
            'left alone',
            label + ': an ordinary save leaves the pre-update copy alone',
          );
          const again = Save.loadWith(memStore(slotData), 0);
          assert.equal(
            again.ok && !again.restored && again.save.res.glim === state.res.glim,
            true,
            label + ': the next save writes the main copy normally',
          );
        }
      }
      // -- erase: the main copy (a good one is kept as the backup first, by the step-4 rule),
      // then (a second erase) the backup. Never anything else.
      {
        const slotData = make(),
          store = memStore(slotData);
        const keep = mainName === 'ok' && backupName !== 'newer';
        assert.equal(Save.eraseWith(store, 0), true, label);
        assert.deepEqual(
          store.operations,
          keep
            ? ['set slot0.bak', 'remove slot0']
            : mainText !== null
              ? ['remove slot0']
              : backupText !== null
                ? ['remove slot0.bak']
                : [],
          label + ': erase',
        );
        assert.equal(slotData.get('slot0.pre'), 'left alone', label);
        if (keep) {
          assert.equal(slotData.get('slot0.bak'), mainText, label + ': erase keeps the erased game as the backup');
        } else if (mainText !== null && backupText !== null) {
          assert.equal(slotData.get('slot0.bak'), backupText, label + ': erase keeps the backup');
        }
      }
      // -- recover: only an erased slot whose backup parses
      {
        const slotData = make(),
          store = memStore(slotData),
          before = snapshot(slotData);
        const result = Save.recoverWith(store, 0);
        if (mainName === 'empty' && backupName === 'ok') {
          assert.deepEqual(result, { ok: true }, label + ': recover');
          assert.deepEqual(store.operations, ['set slot0'], label);
          assert.equal(accepted(Save.loadWith(memStore(slotData), 0)).save.res.glim, 1, label);
          assert.equal(slotData.get('slot0.bak'), backupText, label);
        } else {
          assert.equal(result.ok, false, label + ': recover');
          assert.equal(
            result.reason,
            mainName !== 'empty'
              ? 'locked'
              : backupName === 'newer'
                ? 'locked'
                : backupName === 'empty'
                  ? 'not_save'
                  : backupName,
            label,
          );
          assert.equal(snapshot(slotData), before, label + ': a refused recover changes nothing');
        }
      }
      // -- export
      {
        const store = memStore(make());
        const exported = Save.exportTextWith(store, 0, 'save');
        const src =
          mainName === 'ok' || mainName === 'newer'
            ? mainText
            : backupName === 'ok' || backupName === 'newer'
              ? backupText
              : null;
        if (src === null) assert.equal(exported, null, label + ': nothing loadable to export');
        else {
          assert.ok(exported, label);
          assert.equal(exported.kind, 'save', label);
          assert.equal(
            exported.text.slice(0, src.length - 1),
            src.slice(0, src.length - 1),
            label + ': the stored text, untouched',
          );
          assert.match(exported.text, /,"check":"[0-9a-f]{8}"\}$/);
        }
        const damaged = Save.exportTextWith(store, 0, 'damaged');
        if (mainText === null && backupText === null) assert.equal(damaged, null, label);
        else {
          assert.ok(damaged, label);
          assert.equal(damaged.kind, 'damaged', label);
          if (mainText !== null) {
            assert.ok(
              damaged.text.includes('\n' + mainText + '\n'),
              label + ': the raw main text is in the file, untouched',
            );
          }
          if (backupText !== null) {
            assert.ok(
              damaged.text.includes('\n' + backupText + '\n'),
              label + ': the raw backup text is in the file, untouched',
            );
          }
        }
        assert.equal(
          Save.exportTextWith(store, 0, 'pre'),
          null,
          label + ': a pre-update copy that does not parse is not offered',
        );
        assert.deepEqual(store.operations, [], label + ': export writes nothing');
      }
      pairs++;
    }
  }
  assert.equal(pairs, 49);
  context.diagnostic(
    'damaged-slot cases: ' +
      pairs +
      ' pairings of main and backup (empty, good, not_json, not_save, corrupt, too_big, newer), each checked for load, summary, new-game write, continued write, erase, recover and export',
  );
});

test('damaged slots: a slot is never silently deleted, and other slots are never touched', () => {
  fresh();
  const kinds = copyKinds();
  for (const kind of /** @type {(keyof typeof kinds)[]} */ (Object.keys(kinds))) {
    if (kinds[kind] === null) continue;
    const data = new Map([
      ['slot1', kinds[kind]],
      ['slot0', 'x'],
      ['slot2.bak', 'y'],
      ['meta', 'z'],
    ]);
    const store = memStore(data);
    Save.loadWith(store, 1);
    Save.summariesWith(store);
    Save.exportTextWith(store, 1, 'save');
    Save.exportTextWith(store, 1, 'damaged');
    Save.recoverWith(store, 1);
    assert.deepEqual(store.operations, /** @type {string[]} */ ([]), kind + ': reading a slot changes nothing');
    Save.writeWith(store, 1, baseState(), 'auto');
    Save.eraseWith(store, 1);
    Save.eraseWith(store, 1);
    for (const operation of store.operations) assert.ok(KEYS(1).includes(operation.split(' ')[1]), operation);
    assert.deepEqual([data.get('slot0'), data.get('slot2.bak'), data.get('meta')], ['x', 'y', 'z']);
  }
  for (const bad of [3, -1, '0', null, undefined, 1.5, NaN]) {
    const store = memStore(new Map([['slot0', 'x']]));
    assert.deepEqual(Save.loadWith(store, asIf(bad)), { ok: false, reason: 'not_save' });
    assert.equal(Save.eraseWith(store, asIf(bad)), false);
    assert.equal(Save.recoverWith(store, asIf(bad)).ok, false);
    assert.equal(Save.exportTextWith(store, asIf(bad), 'save'), null);
    assert.deepEqual(store.operations, []);
  }
});

/**
 * Erase on a store that will not keep the backup copy: nothing is removed, and the game stays.
 * @param {string | undefined} main the text of slot 0's main copy
 * @param {string | undefined} backup the text of its backup copy
 */
function eraseWithoutBackup(main, backup) {
  const data = new Map([
    ['slot0', main],
    ['slot0.bak', backup],
  ]);
  /** @type {Store & { operations: string[] }} */
  const noBackup = {
    operations: [],
    get: (key) => data.get(key) ?? null,
    set(key, value) {
      if (key === 'slot0.bak') return false;
      data.set(key, value);
      return true;
    },
    remove(key) {
      data.delete(key);
      return true;
    },
  };
  assert.equal(Save.eraseWith(noBackup, 0), false, 'the backup copy failed: erase says no');
  assert.equal(data.get('slot0'), main, 'the main copy is not removed');
  assert.equal(data.get('slot0.bak'), backup, 'the backup is as it was');
}

test('erase then recover: the erased game itself comes back through the normal write path', () => {
  fresh();
  const store = memStore();
  const gameState = baseState();
  Save.writeWith(store, 0, gameState, 'auto');
  const first = store.data.get('slot0');
  play(gameState);
  Save.writeWith(store, 0, gameState, 'auto');
  const main = store.data.get('slot0');
  assert.equal(store.data.get('slot0.bak'), first);
  assert.equal(Save.eraseWith(store, 0), true);
  assert.equal(store.data.has('slot0'), false);
  assert.deepEqual(Save.summariesWith(store)[0], { erased: true });
  assert.equal(
    store.data.get('slot0.bak'),
    main,
    'erase keeps the erased game as the backup until the slot is next written',
  );
  assert.deepEqual(Save.recoverWith(store, 0), { ok: true });
  assert.equal(
    game(store.data.get('slot0')),
    game(main),
    'what comes back is exactly what was erased: the second save',
  );
  assert.notEqual(game(store.data.get('slot0')), game(first));
  const loaded = Save.loadWith(memStore(new Map(store.data)), 0);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.restored, false);
  assert.equal(canon(loaded.save), game(main), 'the game loads as the second save');
  assert.equal(loaded.save.res.glim, gameState.res.glim);
  assert.equal(loaded.save.tally.time, gameState.tally.time);
  assert.deepEqual(Save.recoverWith(store, 0), { ok: false, reason: 'locked' }, 'recover is only for an erased slot');
  eraseWithoutBackup(main, first);
  // A second erase of the same slot removes the backup (the final step), as before.
  {
    const data = new Map(store.data);
    const copyStore = memStore(data);
    Save.eraseWith(copyStore, 0);
    Save.eraseWith(copyStore, 0);
    assert.equal(data.has('slot0'), false);
    assert.equal(data.has('slot0.bak'), false);
  }
  // A failing store: recover says no and the backup stays.
  Save.eraseWith(store, 0);
  const erased = store.data.get('slot0.bak');
  assert.equal(game(erased), game(main));
  for (const mode of FAULT_MODES) {
    const data = new Map(store.data);
    assert.deepEqual(Save.recoverWith(faultStore(data, { at: 0, mode }), 0), { ok: false, reason: 'storage' }, mode);
    assert.equal(data.get('slot0.bak'), erased, mode);
    assert.equal(data.has('slot0'), false, mode + ': no broken main copy is left');
  }
  // Erase on a store that will not remove.
  /** @type {Store} */
  const stuck = {
    get: (key) => store.data.get(key) ?? null,
    set() {
      return false;
    },
    remove() {
      return false;
    },
  };
  assert.equal(Save.eraseWith(stuck, 0), false, 'erase reports what the read-back says');
});

// ---------------------------------------------------------------- the newer-version lock

test('newer-version lock: a slot saved by a newer build is never loaded, written, recovered or repaired', () => {
  fresh();
  const kinds = copyKinds();
  const good = kinds.ok;
  for (const [label, data] of /** @type {[string, Map<string, string>][]} */ ([
    ['main newer', new Map([['slot0', kinds.newer]])],
    [
      'main newer, backup good',
      new Map([
        ['slot0', kinds.newer],
        ['slot0.bak', good],
      ]),
    ],
    [
      'main damaged, backup newer',
      new Map([
        ['slot0', GARBAGE],
        ['slot0.bak', kinds.newer],
      ]),
    ],
    ['main empty, backup newer', new Map([['slot0.bak', kinds.newer]])],
  ])) {
    const store = memStore(data),
      before = snapshot(data);
    assert.deepEqual(Save.loadWith(store, 0), { ok: false, reason: 'newer_version', build: '7.0.0' }, label);
    assert.deepEqual(Save.summariesWith(store)[0], { locked: 'newer_version', build: '7.0.0' }, label);
    for (const kind of KINDS) {
      assert.deepEqual(Save.writeWith(store, 0, baseState(), kind), { ok: false, reason: 'locked' }, label);
    }
    assert.deepEqual(
      Save.importWriteWith(store, 0, accepted(Save.parse(good)).save),
      { ok: false, reason: 'locked' },
      label + ': import',
    );
    assert.equal(Save.recoverWith(store, 0).ok, false, label);
    assert.equal(snapshot(data), before, label + ': nothing in it is changed');
    assert.deepEqual(store.operations, [], label);
    // Export still hands out the newer text, untouched, so the player can move it to the newer build.
    const exported = Save.exportTextWith(store, 0, 'save');
    assert.ok(
      exported !== null && exported.text.startsWith(kinds.newer.slice(0, kinds.newer.length - 1)),
      label + ': export',
    );
  }
  // A good main copy with a newer backup loads (the letter of the load path) but cannot be written.
  const data = new Map([
    ['slot0', good],
    ['slot0.bak', kinds.newer],
  ]);
  const store = memStore(data);
  const loaded = Save.loadWith(store, 0);
  assert.equal(loaded.ok, true);
  assert.deepEqual(Save.writeWith(store, 0, play(Save.toState(loaded.save)), 'auto'), { ok: false, reason: 'locked' });
  assert.deepEqual(store.operations, []);
  // The lock follows the build's own version: what is "newer" at v1 loads at v7.
  Save._test.setVersion(
    7,
    [2, 3, 4, 5, 6, 7].map((step) => sampleStep(step)),
  );
  const atSeven = Save.loadWith(memStore(new Map([['slot0', kinds.newer]])), 0);
  assert.equal(atSeven.ok, true);
  assert.equal(atSeven.v, 7);
  const atEight = Save.loadWith(memStore(new Map([['slot0', JSON.stringify(Object.assign(baseSave(), { v: 8 }))]])), 0);
  assert.deepEqual(atEight, { ok: false, reason: 'newer_version', build: '0.1.0+test' });
  fresh();
  // A newer save whose build text is hostile gives an empty build, never the text.
  const evil = JSON.stringify(
    Object.assign(baseSave(), { v: 2, meta: { savedAt: 1, kind: 'auto', build: '<img src=x onerror=1>' } }),
  );
  assert.deepEqual(Save.summariesWith(memStore(new Map([['slot2', evil]])))[2], { locked: 'newer_version', build: '' });
});

// ---------------------------------------------------------------- the pre-update copy

test('pre-update copy: written once per migration, from the text that was loaded', () => {
  fresh();
  const gameState = baseState();
  const firstText = textOfWrite(gameState);
  const secondText = textOfWrite(play(gameState));
  Save._test.setVersion(2, [sampleStep(2)]);
  const data = new Map([
    ['slot0', secondText],
    ['slot0.bak', firstText],
  ]);
  const store = memStore(data);
  assert.equal(need(Save.summariesWith(store)[0], 'the summary at 0').pre, false);
  const loaded = Save.loadWith(store, 0);
  assert.equal(loaded.ok && loaded.v === 1 && loaded.save.v === 2, true, 'a v1 text loads as a v2 save');
  assert.deepEqual(store.operations, [], 'loading migrates in memory and writes nothing');
  const state = play(Save.toState(accepted(loaded).save));
  assert.deepEqual(Save.writeWith(store, 0, state, 'auto'), { ok: true });
  assert.deepEqual(
    store.operations,
    ['set slot0.pre', 'set slot0'],
    'the copy comes first; an older-version main copy is not copied to the backup',
  );
  assert.equal(data.get('slot0.pre'), secondText, 'the original stored text, unchanged');
  assert.equal(data.get('slot0.bak'), firstText);
  assert.equal(JSON.parse(need(data.get('slot0'), 'slot0')).v, 2);
  assert.equal(need(Save.summariesWith(store)[0], 'the summary at 0').pre, true);
  const exported = Save.exportTextWith(store, 0, 'pre');
  assert.ok(exported);
  assert.equal(exported.kind, 'pre');
  assert.ok(exported.text.startsWith(secondText.slice(0, secondText.length - 1)));
  // Ordinary saves after that leave it alone, in this session and the next.
  store.operations.length = 0;
  play(state);
  Save.writeWith(store, 0, state, 'auto');
  assert.deepEqual(store.operations, ['set slot0.bak', 'set slot0']);
  const nextStore = memStore(data);
  const nextState = play(Save.toState(accepted(Save.loadWith(nextStore, 0)).save));
  Save.writeWith(nextStore, 0, nextState, 'auto');
  assert.deepEqual(nextStore.operations, ['set slot0.bak', 'set slot0']);
  assert.equal(data.get('slot0.pre'), secondText);
  // Erase leaves it alone.
  Save.eraseWith(nextStore, 0);
  Save.eraseWith(nextStore, 0);
  assert.deepEqual([...data.keys()], ['slot0.pre']);
  fresh();
});

test('pre-update copy: not written twice for the same version, replaced at the next migration', () => {
  fresh();
  const gameState = baseState();
  const firstText = textOfWrite(gameState);
  const secondText = textOfWrite(play(gameState));
  Save._test.setVersion(2, [sampleStep(2)]);
  // The key already holds a text of that same older version: it stays.
  const data = new Map([
    ['slot0', secondText],
    ['slot0.pre', firstText],
  ]);
  const store = memStore(data);
  Save.writeWith(store, 0, play(Save.toState(accepted(Save.loadWith(store, 0)).save)), 'auto');
  assert.deepEqual(store.operations, ['set slot0']);
  assert.equal(data.get('slot0.pre'), firstText);
  const migratedText = data.get('slot0');
  // The next version: the copy is replaced by the v2 text that was loaded.
  Save._test.setVersion(3, [sampleStep(2), sampleStep(3)]);
  const nextStore = memStore(data);
  const loaded = accepted(Save.loadWith(nextStore, 0));
  assert.equal(loaded.v, 2);
  Save.writeWith(nextStore, 0, play(Save.toState(loaded.save)), 'auto');
  assert.deepEqual(nextStore.operations, ['set slot0.pre', 'set slot0']);
  assert.equal(data.get('slot0.pre'), migratedText);
  assert.equal(accepted(Save.parse(need(data.get('slot0.pre'), 'slot0.pre'))).v, 2);
  // A key that holds something that does not parse is replaced too.
  for (const junk of [GARBAGE, '', 'x'.repeat(70000), JSON.stringify(Object.assign(baseSave(), { v: 99 }))]) {
    fresh();
    Save._test.setVersion(2, [sampleStep(2)]);
    const junkData = new Map([
      ['slot0', secondText],
      ['slot0.pre', junk],
    ]);
    const junkStore = memStore(junkData);
    Save.writeWith(junkStore, 0, play(Save.toState(accepted(Save.loadWith(junkStore, 0)).save)), 'auto');
    assert.equal(junkData.get('slot0.pre'), secondText);
  }
  // Loaded from the backup: the copy is the backup's text, the one that was read.
  fresh();
  Save._test.setVersion(2, [sampleStep(2)]);
  const backupData = new Map([
    ['slot0', GARBAGE],
    ['slot0.bak', firstText],
  ]);
  const backupStore = memStore(backupData);
  const fromBackup = accepted(Save.loadWith(backupStore, 0));
  assert.equal(fromBackup.restored, true);
  Save.writeWith(backupStore, 0, play(Save.toState(fromBackup.save)), 'auto');
  assert.equal(backupData.get('slot0.pre'), firstText);
  assert.equal(backupData.get('slot0.bak'), firstText, 'the damaged main copy did not become the backup');
  fresh();
});

test('pre-update copy: if it cannot be written the save stops, and the old text stays', () => {
  fresh();
  const olderText = textOfWrite(baseState());
  for (const mode of FAULT_MODES) {
    fresh();
    Save._test.setVersion(2, [sampleStep(2)]);
    const data = new Map([['slot0', olderText]]);
    const store = faultStore(data, { at: 0, mode });
    const state = play(Save.toState(accepted(Save.loadWith(store, 0)).save));
    assert.deepEqual(Save.writeWith(store, 0, state, 'auto'), { ok: false, reason: 'storage' }, mode);
    assert.equal(data.get('slot0'), olderText, mode + ': the main copy still holds the old text');
    assert.equal(data.has('slot0.pre'), false, mode + ': no broken copy is left');
    // The next save tries again and makes the copy.
    if (mode.startsWith('stop')) continue;
    play(state);
    assert.deepEqual(Save.writeWith(store, 0, state, 'auto'), { ok: true }, mode);
    assert.equal(data.get('slot0.pre'), olderText, mode);
  }
  fresh();
});

test('pre-update copy: removed at the first verified write after New Game or Import replaces the slot', () => {
  fresh();
  const gameState = baseState();
  const olderText = textOfWrite(gameState);
  const setup = () => {
    fresh();
    Save._test.setVersion(2, [sampleStep(2)]);
    const data = new Map([['slot0', olderText]]);
    const store = memStore(data);
    const state = play(Save.toState(accepted(Save.loadWith(store, 0)).save));
    Save.writeWith(store, 0, state, 'auto');
    assert.equal(data.get('slot0.pre'), olderText);
    return { data, store, state };
  };
  // New Game after Save.begin, in the same session.
  {
    const { data, store } = setup();
    Save.beginWith(store, 0);
    const another = stateOf(Object.assign(otherSave(), { v: 2 }));
    assert.deepEqual(Save.writeWith(store, 0, another, 'auto'), { ok: true });
    assert.equal(data.has('slot0.pre'), false);
    assert.equal(need(Save.summariesWith(store)[0], 'the summary at 0').pre, false);
  }
  // New Game with no Save.begin call: another hero in the slot is still seen as another game.
  {
    const { data, store } = setup();
    assert.deepEqual(Save.writeWith(store, 0, stateOf(Object.assign(otherSave(), { v: 2 })), 'auto'), { ok: true });
    assert.equal(data.has('slot0.pre'), false);
  }
  // The same hero name and class started again: play time runs from zero, so it is another game too.
  {
    const { data, store } = setup();
    const again = stateOf(Object.assign(baseSave(), { v: 2 }));
    again.tally.time = 0;
    assert.deepEqual(Save.writeWith(store, 0, again, 'auto'), { ok: true });
    assert.equal(data.has('slot0.pre'), false);
  }
  // New Game in a later session.
  {
    const { data } = setup();
    const nextStore = memStore(data);
    assert.deepEqual(Save.writeWith(nextStore, 0, stateOf(Object.assign(otherSave(), { v: 2 })), 'auto'), { ok: true });
    assert.equal(data.has('slot0.pre'), false);
    assert.deepEqual(nextStore.operations, ['set slot0.bak', 'set slot0', 'remove slot0.pre']);
  }
  // Import.
  {
    const { data, store } = setup();
    assert.deepEqual(
      Save.importWriteWith(store, 0, accepted(Save.parse(JSON.stringify(Object.assign(otherSave(), { v: 2 })))).save),
      { ok: true },
    );
    assert.equal(data.has('slot0.pre'), false);
  }
  // "Verified": a replacement that did not reach storage keeps the copy; the first write that does removes it.
  {
    const { data, store } = setup();
    const another = stateOf(Object.assign(otherSave(), { v: 2 }));
    Save.beginWith(store, 0);
    const failing = faultStore(data, { at: 1, mode: 'refuse' });
    assert.deepEqual(Save.writeWith(failing, 0, another, 'auto'), { ok: false, reason: 'storage' });
    assert.equal(data.get('slot0.pre'), olderText, 'the replacement failed: the copy stays');
    assert.equal(accepted(Save.loadWith(memStore(data), 0)).save.hero.name, 'Pip Ashdown', 'and so does the old game');
  }
  {
    fresh();
    Save._test.setVersion(2, [sampleStep(2)]);
    const persistent = new Map([
      ['slot0', textOfWriteVersion(2, gameState)],
      ['slot0.pre', olderText],
    ]);
    const session = sessionStore(persistent);
    const another = stateOf(Object.assign(otherSave(), { v: 2 }));
    assert.deepEqual(Save.writeWith(session, 0, another, 'auto'), { ok: false, reason: 'storage', held: true });
    assert.equal(
      session.memory.get('slot0.pre'),
      olderText,
      'held in memory only: not a verified write, the copy stays',
    );
    // Storage comes back (the same store object now persists).
    session.set = function (key, text) {
      this.operations.push('set ' + key);
      this.memory.set(key, String(text));
      return true;
    };
    play(another);
    assert.deepEqual(Save.writeWith(session, 0, another, 'auto'), { ok: true });
    assert.equal(session.memory.has('slot0.pre'), false, 'the first verified write of the new game removes it');
  }
  // A store that would not remove the copy: it is still owed, and goes at the next write.
  {
    const { data, store } = setup();
    let stuck = true;
    const realRemove = store.remove.bind(store);
    store.remove = (key) => {
      if (stuck) return false;
      return realRemove(key);
    };
    const another = stateOf(Object.assign(otherSave(), { v: 2 }));
    assert.deepEqual(Save.writeWith(store, 0, another, 'auto'), { ok: true });
    assert.equal(data.get('slot0.pre'), olderText);
    stuck = false;
    play(another);
    assert.deepEqual(Save.writeWith(store, 0, another, 'auto'), { ok: true });
    assert.equal(data.has('slot0.pre'), false);
  }
  // The game that was migrated goes on: the copy stays.
  {
    const { data, store, state } = setup();
    for (let i = 0; i < 5; i++) {
      play(state);
      assert.deepEqual(Save.writeWith(store, 0, state, 'auto'), { ok: true });
    }
    assert.equal(data.get('slot0.pre'), olderText);
  }
  fresh();
});
/**
 * Writes a state through a working store as a save of another version.
 * @param {number} version the version the save claims
 * @param {SavedState} state the state
 * @returns {string} the stored main text
 */
function textOfWriteVersion(version, state) {
  const versioned = stateOf(Object.assign(JSON.parse(Save.serialize(state)), { v: version }));
  return textOfWrite(versioned);
}

test('pre-update copy: only ever a text that parses as an older save, never loaded', () => {
  fresh();
  const olderText = textOfWrite(baseState());
  Save._test.setVersion(2, [sampleStep(2)]);
  // What sits in the key is never loaded, whatever it is.
  const other = textOfWrite(stateOf(Object.assign(otherSave(), { v: 2 })));
  for (const copyText of [olderText, other, GARBAGE]) {
    const data = new Map([['slot0.pre', copyText]]);
    assert.deepEqual(Save.loadWith(memStore(data), 0), { ok: false, reason: 'not_save' });
    assert.equal(Save.summariesWith(memStore(data))[0], null);
    assert.equal(Save.recoverWith(memStore(data), 0).ok, false);
  }
  // Export offers it only while it parses as an older-version save.
  assert.equal(
    need(Save.exportTextWith(memStore(new Map([['slot0.pre', olderText]])), 0, 'pre'), 'the copy').kind,
    'pre',
  );
  for (const copyText of [other, GARBAGE, 'x'.repeat(70000), JSON.stringify(Object.assign(baseSave(), { v: 99 }))]) {
    assert.equal(Save.exportTextWith(memStore(new Map([['slot0.pre', copyText]])), 0, 'pre'), null);
  }
  fresh();
});

// ---------------------------------------------------------------- Save.write, Save.load and friends on a fake platform

/**
 * The storage seam of the fake platform: the save module's store calls over a test store, a mode that makes it act
 * as full or refusing storage, and the last request for the file picker.
 * @typedef {{ operations: string[], data: Map<string, string>, check: () => 'ok' | 'session',
 *   get: (key: string) => string | null | undefined, set: (key: string, text: string) => boolean,
 *   remove: (key: string) => void, setMode: (mode: 'ok' | 'session' | 'refuse') => void,
 *   picked?: { max: number, done: (text: string | null, reason: string) => void } }} FakeStore
 */
/**
 * Puts a fake storage seam, file seam and wall clock into Platform, and records the save module's events.
 * @param {Map<string, string>} [data] what the storage holds at the start
 * @returns {{ store: FakeStore, downloads: { kind: string, slot: number, text: string }[], events: string[],
 *   restore: () => void }} the fakes, what was downloaded, the events, and the undo
 */
function fakePlatform(data = new Map()) {
  const real = {
    storage: Platform.storage,
    files: Platform.files,
    wallTime: Platform.wallTime,
  };
  const inner = Object.assign(memStore(data), {
    mode: /** @type {'ok' | 'session' | 'refuse'} */ ('ok'),
    memory: /** @type {Map<string, string>} */ (new Map()),
  });
  /** @type {FakeStore} */
  const store = {
    operations: inner.operations,
    data,
    check() {
      return inner.mode === 'ok' ? 'ok' : 'session';
    },
    get(key) {
      return inner.mode === 'session' && inner.memory.has(key) ? inner.memory.get(key) : inner.get(key);
    },
    set(key, text) {
      if (inner.mode === 'refuse') {
        inner.operations.push('refused ' + key);
        return false;
      }
      if (inner.mode === 'session') {
        inner.operations.push('mem ' + key);
        inner.memory.set(key, text);
        return false;
      }
      return inner.set(key, text);
    },
    remove(key) {
      inner.remove(key);
    },
    setMode(mode) {
      inner.mode = mode;
    },
  };
  /** @type {{ kind: string, slot: number, text: string }[]} */
  const downloads = [];
  Platform.storage = asIf(store); // the fake holds only what the save module calls
  Platform.files = {
    saveText(kind, slot, text) {
      downloads.push({ kind, slot, text });
      return true;
    },
    pickText(max, done) {
      store.picked = { max, done };
    },
  };
  Platform.wallTime = () => clock.now;
  /** @type {string[]} */
  const events = [];
  const offsets = /** @type {const} */ (['save:done', 'save:fail', 'save:ok']).map((name) =>
    Events.on(name, (payload) => events.push(name + ' ' + JSON.stringify(payload))),
  );
  return {
    store,
    downloads,
    events,
    restore() {
      Platform.storage = real.storage;
      Platform.files = real.files;
      Platform.wallTime = real.wallTime;
      for (const off of offsets) if (typeof off === 'function') off();
      Events._testReset();
    },
  };
}
/**
 * The game layer as the save module sees it: one object G whose fields are replaced on load.
 * @returns {{ game: GameState, rev: number, slot: number, newGame: (raw: Parameters<typeof stateOf>[0], slot: number) => void,
 *   play: () => void }} the live state, its revision and slot, a new game in a slot, and some play
 */
function fakeGame() {
  const liveState = /** @type {GameState} */ ({}); // empty until the first install fills it
  const live = /** @type {ReturnType<typeof fakeGame>} */ ({ game: liveState, rev: 0, slot: -1 }); // the two functions are set below
  /** @type {(state: SavedState, slot: number) => void} */
  const install = (state, slot) => {
    const fields = /** @type {Record<string, unknown>} */ (liveState);
    for (const key of Object.keys(fields)) delete fields[key];
    Object.assign(liveState, state);
    live.slot = slot;
    live.rev++;
  };
  Save.configure({ getState: () => liveState, setState: install, rev: () => live.rev, now: () => clock.now });
  live.newGame = (raw, slot) => {
    install(stateOf(raw), slot);
    liveState.slot = slot;
    Save.begin(slot);
  };
  live.play = () => {
    play(liveState);
    live.rev++;
  };
  return live;
}

test('Save.write and Save.load: events, health, meta, and the state the game gets back', () => {
  fresh();
  const platform = fakePlatform();
  try {
    const fake = fakeGame();
    assert.equal(Save.init(), 'ok');
    assert.equal(Save.health, 'ok');
    assert.deepEqual(Save.summaries(), [null, null, null]);
    assert.equal(Save.continueSlot(), -1);
    assert.equal(Save.write(1, 'auto'), false, 'no game yet: the empty state does not pass the pre-write check');
    assert.deepEqual(platform.events, ['save:fail {"slot":1,"reason":"corrupt"}']);
    platform.events.length = 0;
    fake.newGame(baseSave(), 1);
    assert.equal(Save.dirty(), true);
    assert.equal(Save.write(1, 'manual'), true);
    assert.deepEqual(platform.events, ['save:done {"slot":1,"kind":"manual"}']);
    assert.equal(Save.dirty(), false, 'nothing changed since the save');
    assert.deepEqual(JSON.parse(need(platform.store.data.get('meta'), 'the meta key')), {
      v: 1,
      last: 1,
      canary: 'wick-meta',
      exported: [0, 0, 0],
      played: [0, 0, 0],
    });
    const sum = Save.summaries()[1];
    assert.deepEqual(sum, {
      name: 'Pip Ashdown',
      heroClass: 'gladewatch',
      level: 4,
      regionId: 'thornwood',
      roomName: 'Bramble Gate',
      playTime: 1234.5,
      savedAt: clock.now,
      kind: 'manual',
      pre: false,
    });
    assert.equal(Save.summaries(), Save.summaries(), 'summaries are cached until something changes');
    assert.equal(Save.continueSlot(), 1);
    fake.play();
    assert.equal(Save.dirty(), true);
    assert.equal(Save.write(1, 'auto'), true);
    assert.equal(need(Save.summaries()[1], 'the summary at 1').playTime, 1294.5);
    // Load fills G through setState and reports what the document lists.
    const before = Save.serialize(fake.game);
    fake.newGame(otherSave(), 0);
    assert.equal(Save.write(0, 'auto'), true);
    const result = Save.load(1);
    assert.deepEqual(result, { ok: true, restored: false, fixes: 0, savedAt: clock.now });
    assert.equal(fake.slot, 1);
    assert.equal(fake.game.slot, 1, 'G.slot is the active slot');
    assert.ok(fake.game.flags instanceof Set && fake.game.quests instanceof Map);
    assert.equal(Save.serialize(fake.game), before, 'what was saved is what comes back');
    assert.equal(Save.dirty(), false);
    assert.equal(JSON.parse(need(platform.store.data.get('meta'), 'the meta key')).last, 1);
    assert.deepEqual(Save.load(2), { ok: false, reason: 'not_save' });
    assert.equal(fake.slot, 1, 'a failed load leaves G alone');
    // Erase and recover.
    assert.equal(Save.erase(1), true);
    assert.deepEqual(Save.summaries()[1], { erased: true });
    assert.equal(Save.continueSlot(), 0, 'Continue skips an erased slot and picks the newest good one');
    assert.equal(Save.recover(1), true);
    assert.equal(need(Save.summaries()[1], 'the summary at 1').name, 'Pip Ashdown');
    assert.equal(Save.recover(1), false);
    // A locked slot: the write is refused with its own reason.
    platform.store.data.set('slot2', JSON.stringify(Object.assign(baseSave(), { v: 9 })));
    Save.refresh();
    platform.events.length = 0;
    assert.equal(Save.write(2, 'auto'), false);
    assert.deepEqual(platform.events, ['save:fail {"slot":2,"reason":"locked"}']);
    assert.equal(Save.health, 'ok', 'a locked slot is not a storage failure');
    assert.deepEqual(Save.load(2), { ok: false, reason: 'newer_version', build: '0.1.0+test' });
  } finally {
    platform.restore();
    fresh();
  }
});

test('Save.write when storage fails: false, G kept, save:fail once, health session, then save:ok', () => {
  fresh();
  const platform = fakePlatform();
  try {
    const fake = fakeGame();
    Save.init();
    fake.newGame(baseSave(), 0);
    assert.equal(Save.write(0, 'auto'), true);
    const stored = platform.store.data.get('slot0');
    platform.events.length = 0;
    for (const mode of /** @type {('refuse' | 'session')[]} */ (['refuse', 'session'])) {
      platform.store.setMode(mode);
      for (let i = 0; i < 3; i++) {
        fake.play();
        assert.equal(Save.write(0, 'auto'), false, mode);
        assert.equal(Save.dirty(), true, 'still not saved');
      }
      assert.equal(Save.health, 'session');
    }
    assert.deepEqual(
      platform.events,
      ['save:fail {"slot":0,"reason":"storage"}'],
      'once per session, not on every autosave',
    );
    assert.equal(platform.store.data.get('slot0'), stored, 'the stored copy is as it was');
    assert.equal(fake.game.res.glim, 340 + 30, 'G is kept in memory');
    // Every later save tries the real store again; the first success brings health back.
    platform.store.setMode('ok');
    fake.play();
    assert.equal(Save.write(0, 'auto'), true);
    assert.equal(Save.health, 'ok');
    assert.deepEqual(platform.events.slice(1), ['save:ok {"slot":0}', 'save:done {"slot":0,"kind":"auto"}']);
    assert.equal(accepted(Save.loadWith(memStore(platform.store.data), 0)).save.res.glim, 340 + 35);
    // A second outage tells again.
    platform.store.setMode('refuse');
    fake.play();
    Save.write(0, 'auto');
    fake.play();
    Save.write(0, 'auto');
    assert.equal(platform.events.filter((event) => event.startsWith('save:fail')).length, 2);
    // Boot with storage missing.
    fresh();
    fakeGame();
    assert.equal(Save.init(), 'session');
    assert.equal(Save.health, 'session');
  } finally {
    platform.restore();
    fresh();
  }
});

test('Save.dirty: the second of two page-hide events writes nothing', () => {
  fresh();
  const platform = fakePlatform();
  try {
    const fake = fakeGame();
    Save.init();
    fake.newGame(baseSave(), 0);
    Save.write(0, 'auto');
    fake.play();
    const onHidden = () => {
      try {
        if (Save.dirty()) Save.write(0, 'auto');
      } catch {
        /* 5.3: best effort */
      }
    };
    platform.store.operations.length = 0;
    onHidden();
    const first = platform.store.operations.length;
    assert.ok(first > 0);
    onHidden();
    onHidden();
    assert.equal(platform.store.operations.length, first, 'visibilitychange then pagehide: one write');
    // Without a rev source the answer is always "changed".
    fresh();
    Save.configure({ getState: () => fake.game });
    assert.equal(Save.dirty(), true);
  } finally {
    platform.restore();
    fresh();
  }
});

test('Continue: the last slot used if it is good, else the newest good one; damaged and locked slots are skipped', () => {
  fresh();
  /** @type {(raw: Parameters<typeof stateOf>[0], savedAt: number) => string} */
  const textAt = (raw, savedAt) => {
    clock.now = savedAt;
    return textOfWrite(stateOf(raw));
  };
  const older = textAt(baseSave(), 1000),
    newer = textAt(otherSave(), 2000);
  const locked = JSON.stringify(Object.assign(baseSave(), { v: 5 }));
  const meta = (/** @type {number} */ last) => JSON.stringify({ v: 1, last, canary: 'wick-meta', exported: [0, 0, 0] });
  /** @type {[Record<string, string>, number, string][]} */
  const cases = [
    [{ slot0: older, slot1: newer, meta: meta(0) }, 0, 'the last slot used'],
    [{ slot0: older, slot1: newer, meta: meta(2) }, 1, 'last slot empty: the newest good one'],
    [{ slot0: older, slot1: newer, meta: 'broken' }, 1, 'meta damaged: the newest good one'],
    [{ slot0: older, slot1: GARBAGE, meta: meta(1) }, 0, 'last slot damaged: skipped'],
    [{ slot0: older, slot1: locked, meta: meta(1) }, 0, 'last slot locked: skipped'],
    [{ 'slot1.bak': newer, slot2: older, meta: meta(1) }, 2, 'last slot erased: skipped'],
    [{ slot0: GARBAGE, 'slot0.bak': older, meta: meta(0) }, 0, 'a slot that loads from its backup counts as good'],
    [{ slot0: GARBAGE, slot1: locked }, -1, 'nothing good'],
    [{}, -1, 'nothing at all'],
  ];
  for (const [stored, want, label] of cases) {
    fresh();
    const platform = fakePlatform(new Map(Object.entries(stored)));
    try {
      Save.init();
      assert.equal(Save.continueSlot(), want, label);
    } finally {
      platform.restore();
    }
  }
  fresh();
});

// ---------------------------------------------------------------- Save.unsaved

test('Save.unsaved: true after a save refused for any reason, false after a good write, a load or New Game', () => {
  fresh();
  const platform = fakePlatform();
  try {
    const fake = fakeGame();
    Save.init();
    assert.equal(Save.unsaved, false, 'nothing refused yet');
    fake.newGame(baseSave(), 0);
    assert.equal(Save.write(0, 'auto'), true);
    assert.equal(Save.unsaved, false);
    /** @type {string[]} */
    const seen = [];
    const off = Events.on('save:fail', (payload) => seen.push(payload.reason + ':' + Save.unsaved));

    // corrupt: a state the pre-write check refuses (an untrimmed name). Storage is fine, so health says nothing.
    const name = fake.game.hero.name;
    fake.game.hero.name = name + ' ';
    fake.play();
    assert.equal(Save.write(0, 'auto'), false);
    assert.deepEqual([Save.unsaved, Save.health], [true, 'ok']);
    fake.game.hero.name = name;
    assert.equal(Save.write(0, 'auto'), true);
    assert.equal(Save.unsaved, false, 'a good write clears it');

    // locked: the backup key holds a newer-version text. The slot still loads from its main copy; no save lands.
    platform.store.data.set('slot0.bak', JSON.stringify({ format: Save.FORMAT, v: 99 }));
    Save.refresh();
    assert.equal(Save.load(0).ok, true, 'the main copy loads');
    assert.equal(Save.unsaved, false);
    for (const kind of KINDS) {
      fake.play();
      assert.equal(Save.write(0, kind), false, kind);
      assert.deepEqual([Save.unsaved, Save.health], [true, 'ok'], kind);
    }
    // Loading a slot makes the game in play the stored one again.
    platform.store.data.set('slot1', need(platform.store.data.get('slot0'), 'the slot 0 text'));
    Save.refresh();
    assert.equal(Save.load(1).ok, true);
    assert.equal(Save.unsaved, false, 'a load clears it');
    // New Game clears it too.
    fake.play();
    assert.equal(Save.write(0, 'auto'), false);
    assert.equal(Save.unsaved, true);
    fake.newGame(otherSave(), 2);
    assert.equal(Save.unsaved, false, 'New Game clears it');
    assert.equal(Save.write(2, 'auto'), true);

    // too_big: more known flags than fit in 65,536 characters.
    /** @type {string[]} */
    const names = [],
      known = Save.knownFlags();
    for (let i = 0; i < 3000; i++) names.push('zz_kernel_big_flag_number_' + String(i).padStart(5, '0'));
    Save.configure({ flagNames: () => known.concat(names) });
    for (const flag of names) fake.game.flags.add(flag);
    fake.play();
    assert.equal(Save.write(2, 'auto'), false);
    assert.equal(Save.unsaved, true);
    for (const flag of names) fake.game.flags.delete(flag);
    assert.equal(Save.write(2, 'auto'), true);
    assert.equal(Save.unsaved, false);

    // storage: unsaved and health both say so; the first write that lands clears both.
    platform.store.setMode('refuse');
    fake.play();
    assert.equal(Save.write(2, 'auto'), false);
    assert.deepEqual([Save.unsaved, Save.health], [true, 'session']);
    fake.play();
    assert.equal(Save.write(2, 'auto'), false);
    platform.store.setMode('ok');
    fake.play();
    assert.equal(Save.write(2, 'auto'), true);
    assert.deepEqual([Save.unsaved, Save.health], [false, 'ok']);

    off();
    assert.deepEqual(
      seen,
      ['corrupt:true', 'locked:true', 'locked:true', 'locked:true', 'locked:true', 'too_big:true', 'storage:true'],
      'a listener of save:fail already reads unsaved as true (the close warning is set from that event)',
    );
    // The test hook puts it back.
    fake.game.hero.name = name + ' ';
    Save.write(2, 'auto');
    assert.equal(Save.unsaved, true);
    Save._test.reset();
    assert.equal(Save.unsaved, false);
  } finally {
    platform.restore();
    fresh();
  }
});
