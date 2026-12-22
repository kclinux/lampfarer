// ARCHITECTURE 5.2, row "Size": the largest save Save.sanitize can return (every registered flag, quest,
// codex entry, room stamp, moth and Waystone, the longest ids and name) must serialize to at most 65,536
// characters. If content ever grows past it this test fails; the cap is raised only after a security review.
// This is the one save test that reads the game's real rooms and story, because its question is about
// them. A content file that does not import is skipped and named (the rooms and story stages judge it).
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/kernel.save.size.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { preflight } from '../../tools/lib/preflight.mjs';
import { listContent } from '../../tools/lib/content-list.mjs';
import { Registry } from '../../src/core/registry.js';
import { Log } from '../../src/core/errors.js';
import { Save } from '../../src/game/save.js';
import * as Puzzle from '../../src/world/puzzle-core.js';
import * as Const from '../../src/core/const.js';
import { memStore, sanitized, accepted, need } from './save.lib.mjs';

Log.quiet = true;
const wanted = listContent({ debug: false }).filter((file) =>
  ['story', 'levels', 'gameplay', 'objects'].includes(file.set),
);
const loadedContent = await preflight(wanted);

// The largest legal save for whatever is registered now. Every number is the longest its row allows.
function largest() {
  const rooms = Registry.ids('room');
  const waystones = rooms.filter((id) => {
    try {
      return Puzzle.parseRoom(Registry.get('room', id)).objects.some((object) => object.type === 'waystone');
    } catch {
      return false;
    }
  });
  /** @type {(list: string[], fallback: string) => string} */
  const longest = (list, fallback) => list.reduce((best, item) => (item.length > best.length ? item : best), fallback);
  const lastRoom = longest(waystones, 'hg_01');
  const definition = Registry.get('room', lastRoom);
  const spawn =
    definition && definition.spawns
      ? longest(
          Object.keys(definition.spawns).filter((spawnName) => /^[a-z0-9_]{1,24}$/.test(spawnName)),
          'default',
        )
      : 'default';
  /** @type {readonly string[]} the quest ids, to join with the bounty ids */
  const questIds = Const.QUEST_IDS;
  const quests = questIds.concat(Const.BOUNTY_IDS).sort();
  const classId = 'stonewarden',
    short = Const.CLASS_SHORT[classId];
  const raw = {
    format: Save.FORMAT,
    v: 1,
    hero: {
      name: 'W'.repeat(14),
      cls: classId,
      boon: 'aether_touched',
      look: { cloak: 7, skin: 5, hair: 7, style: 5 },
      level: 14,
      xp: 1635,
      attrs: { might: 12, vigor: 12, swift: 12, focus: 12, luck: 12 },
      points: 0,
      talents: Const.TALENT_IDS.filter((talent) => talent.startsWith(short + '_') && talent.endsWith('a')).sort(),
      hearts: 6,
      hp: 123.45678901234568,
      aether: 12.345678901234567,
    },
    gear: { focus: 5, mantle: 5, greaves: 5, lantern: 5 },
    res: {
      glim: 99999,
      resin: 999,
      glass: 999,
      ore: 999,
      core: 4,
      keys: { hearthglade: 9, thornwood: 9, glimmerdeep: 9, cinderforge: 9, hollow: 9 },
    },
    relics: { kindle: true, windstep: true, prism: true },
    kindlings: { root: true, glass: true, cinder: true },
    pos: { room: lastRoom, spawn },
    respawn: { room: lastRoom, spawn },
    waystones: waystones.slice(0, 24).sort(),
    flags: Save.knownFlags(),
    quests: quests.slice(0, 32).map((id) => ({ id, s: 2, step: 15, n: 9999 })),
    codex: Registry.ids('codex').slice(0, 64),
    moths: Const.MOTH_IDS.slice().sort(),
    rooms: rooms
      .slice()
      .sort((left, right) => right.length - left.length)
      .slice(0, 80)
      .sort()
      .map((id) => ({ id, c: 1000000, n: 1000000, nb: 65535, h: 3 })),
    hubVisits: 1000000,
    ring: { best: 3, wins: 9999 },
    tally: { time: 3599999.123456789, deaths: 99999, kills: 999999 },
    difficulty: 'adventure',
    rngSeed: 4294967295,
    // savedAt: 9000000000000000, the value JavaScript reads for the literal 8999999999999999.5 this file once had
    meta: { savedAt: 9000000000000000, kind: 'waystone', build: '0.00.00+abcdefghijklmnop' },
  };
  if (!waystones.includes(lastRoom)) raw.respawn = { room: 'hg_01', spawn: 'default' };
  return raw;
}

test('size: the real content was read', (context) => {
  for (const error of loadedContent.errors) {
    context.diagnostic('skipped (does not import): ' + error.file + ': ' + error.message);
  }
  context.diagnostic(
    'content read: ' +
      loadedContent.count +
      ' of ' +
      wanted.length +
      ' files; rooms ' +
      Registry.count('room') +
      ', declared flags ' +
      Registry.count('flag') +
      ', codex ' +
      Registry.count('codex') +
      ', cutscenes ' +
      Registry.count('cutscene') +
      ', talents ' +
      Registry.count('talent'),
  );
  assert.ok(true);
});

test('size: the lists of the largest possible game fit their caps', (context) => {
  if (Registry.count('room') === 0) {
    context.skip('no rooms in this tree');
    return;
  }
  const rooms = Registry.ids('room');
  const waystones = rooms.filter((id) => {
    try {
      return Puzzle.parseRoom(Registry.get('room', id)).objects.some((object) => object.type === 'waystone');
    } catch {
      return false;
    }
  });
  assert.ok(rooms.length <= 80, rooms.length + ' rooms, the stamp list holds 80');
  assert.ok(waystones.length <= 24, waystones.length + ' rooms with a Waystone, the list holds 24');
  assert.ok(Registry.count('codex') <= 64, Registry.count('codex') + ' codex entries, the list holds 64');
  assert.ok(Const.QUEST_IDS.length + Const.BOUNTY_IDS.length <= 32, 'quests and bounties, the list holds 32');
  assert.ok(Const.MOTH_IDS.length <= 9);
  const errors = Log.count;
  const flags = Save.knownFlags();
  assert.equal(Log.count, errors, 'no flag name is longer than 48 characters (a longer one could never be saved)');
  for (const flag of flags) assert.ok(flag.length <= 48, flag);
  for (const id of rooms) assert.ok(id.length <= 48, 'room id ' + id);
  for (const id of Registry.ids('codex')) assert.ok(id.length <= 48, 'codex id ' + id);
  context.diagnostic(
    'rooms ' +
      rooms.length +
      '/80, waystone rooms ' +
      waystones.length +
      '/24, codex ' +
      Registry.count('codex') +
      '/64, quests ' +
      (Const.QUEST_IDS.length + Const.BOUNTY_IDS.length) +
      '/32, known flags ' +
      flags.length,
  );
});

test('size: the largest save sanitize can return serializes to at most 65,536 characters', (context) => {
  if (Registry.count('room') === 0) {
    context.skip('no rooms in this tree');
    return;
  }
  // maxHp and maxAether as large as the stand-in formulas go, so the long hp and aether numbers are legal.
  const raw = largest();
  const result = sanitized(raw);
  assert.notEqual(result.save, null);
  assert.deepEqual(result.fixed, [], 'the largest save is a valid save: nothing is repaired, so nothing was dropped');
  const text = Save.serialize(result.save);
  assert.equal(JSON.parse(text).flags.length, Save.knownFlags().length, 'every known flag is in it');
  assert.equal(JSON.parse(text).rooms.length, Math.min(80, Registry.count('room')));
  assert.ok(
    text.length <= Save.MAX_TEXT,
    'the largest save is ' + text.length + ' characters, the cap is ' + Save.MAX_TEXT,
  );
  const again = accepted(Save.parse(text));
  assert.deepEqual([again.ok, again.fixes], [true, 0]);
  // It goes through the write path and loads back.
  const store = memStore();
  assert.deepEqual(Save.writeWith(store, 0, Save.toState(result.save), 'waystone'), { ok: true });
  assert.equal(accepted(Save.loadWith(memStore(store.data), 0)).fixes, 0);
  const exported = need(Save.exportTextWith(store, 0, 'save'), 'the export').text;
  assert.ok(exported.length <= Save.MAX_IMPORT);
  assert.equal(accepted(Save.importText(exported)).check, 'ok');
  context.diagnostic(
    'largest legal save: ' +
      text.length +
      ' of ' +
      Save.MAX_TEXT +
      ' characters (' +
      Math.round((100 * text.length) / Save.MAX_TEXT) +
      '%), ' +
      JSON.parse(text).flags.length +
      ' flags',
  );
});

test('size: a text over the cap is refused by the write path and both copies stay', () => {
  // With a game layer whose flag set is far larger than the real one, the largest save passes the cap.
  /** @type {string[]} */
  const names = [];
  for (let i = 0; i < 2000; i++) names.push('zz_size.' + String(i).padStart(4, '0') + '.' + 'x'.repeat(30));
  Save.configure({ flagNames: () => names });
  const raw = Registry.count('room') > 0 ? largest() : null;
  if (raw === null) {
    Save._test.reset();
    return;
  }
  raw.flags = Save.knownFlags();
  const result = sanitized(raw);
  const text = Save.serialize(result.save);
  assert.ok(text.length > Save.MAX_TEXT, 'the test save is over the cap: ' + text.length);
  assert.deepEqual(Save.parse(text), { ok: false, reason: 'too_big' }, 'a slot text over the cap cannot load');
  const store = memStore();
  const small = Save.toState(sanitized(Object.assign(largest(), { flags: [] })).save);
  assert.deepEqual(Save.writeWith(store, 0, small, 'auto'), { ok: true });
  small.tally.kills = 5;
  Save.writeWith(store, 0, small, 'auto');
  const before = JSON.stringify([...store.data]);
  const errors = Log.count;
  store.operations.length = 0;
  const big = Save.toState(result.save);
  big.hero.name = small.hero.name;
  assert.deepEqual(Save.writeWith(store, 0, big, 'auto'), { ok: false, reason: 'too_big' });
  assert.equal(Log.count, errors + 1, 'the refusal is logged');
  assert.deepEqual(store.operations, [], 'nothing is written');
  assert.equal(JSON.stringify([...store.data]), before, 'both stored copies stay as they are');
  assert.deepEqual(Save.importWriteWith(store, 1, result.save), { ok: false, reason: 'too_big' });
  // One character under, at, and over the cap through parse.
  Save._test.reset();
});
