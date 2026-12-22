// src/game/save.js against ARCHITECTURE 3.22 and 5.2: each row of the schema table, serialize and the
// state shape, migrations and their fixtures, options and meta, export and import with the check field,
// the export file names, and the rule that keys a save does not define are dropped and never stored.
// The hostile corpus is in kernel.save.hostile.test.mjs; the write path under faults, damaged slots and
// the pre-update copy are in kernel.save.store.test.mjs; the size cap is in kernel.save.size.test.mjs.
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/kernel.save.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Save } from '../../src/game/save.js';
import { Platform } from '../../src/core/platform/platform.js';
import { Options } from '../../src/core/options.js';
import { Events } from '../../src/core/events.js';
import { Log } from '../../src/core/errors.js';
import { hashText } from '../../src/core/rng.js';
import { exportName, EXPORT_NAME } from '../../src/core/platform/files-web.js';
import { Game, State } from '../../src/game/state.js';
import { computeStats, xpToNext, CLASS_BASE } from '../../src/game/stats.js';
import * as Const from '../../src/core/const.js';
import {
  setupContent,
  baseSave,
  otherSave,
  clone,
  stateOf,
  memStore,
  corpusFiles,
  assertValidSave,
  assertResult,
  assertPrototypeClean,
  prototypeSnap,
  FIXTURES,
  PARSE_REASONS,
  lcg,
  sanitized,
  accepted,
  refused,
  need,
  asIf,
} from './save.lib.mjs';

/** @typedef {import('../../src/game/save.js').SaveData} SaveData */
/** @typedef {import('../../src/game/state.js').GameState} GameState */
/** @typedef {Record<string, unknown>} JsonObject an object of a raw save, at any depth */

setupContent();
Log.quiet = true;
const clock = { now: 1797500000000 };
function fresh() {
  Save._test.reset();
  Save.configure({ now: () => clock.now });
  Options.reset();
  Options.persist = null;
}
fresh();
const GOOD = JSON.stringify(baseSave());
/** A stored text from a newer build: the current format id with a version above this build's. */
const NEWER_TEXT = JSON.stringify({ format: Save.FORMAT, v: 99 });
/**
 * A valid raw save with one field set to a value, or removed when the value is undefined.
 * @param {string} pathText the field, as dotted keys (`hero.look.cloak`)
 * @param {unknown} value the value
 * @returns {SaveData} the save, which may no longer be valid
 */
const withField = (pathText, value) => {
  const raw = baseSave(),
    keys = pathText.split('.');
  /** @type {JsonObject} */
  let node = raw;
  for (let i = 0; i < keys.length - 1; i++) node = /** @type {JsonObject} */ (node[keys[i]]); // the path is the test's
  if (value === undefined) delete node[keys[keys.length - 1]];
  else node[keys[keys.length - 1]] = value;
  return raw;
};
/** @type {(document: unknown, pathText: string) => unknown} */
const read = (document, pathText) =>
  pathText.split('.').reduce((node, key) => /** @type {JsonObject} */ (node)[key], document); // the path is the test's
/**
 * A migration step to a sample version: the fields of a version-1 save, the new v, then the test's change.
 * @param {number} toVersion the version it makes
 * @param {(out: JsonObject, raw: SaveData) => void} [change] the change; raw is the save it was given
 * @returns {(raw: JsonObject) => JsonObject} the step
 */
const sampleStep = (toVersion, change) => (raw) => {
  /** @type {JsonObject} */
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
  if (change) change(out, /** @type {SaveData} */ (raw)); // the steps run over saves of version 1
  return out;
};

// ---------------------------------------------------------------- the API of 3.22

test('API: the names and constants of ARCHITECTURE 3.22', () => {
  for (const method of [
    'summaries',
    'write',
    'load',
    'erase',
    'recover',
    'exportSlot',
    'importSlot',
    'lastExport',
    'serialize',
    'parse',
    'migrate',
    'sanitize',
    'writeWith',
    'loadWith',
  ]) {
    assert.equal(typeof Save[/** @type {keyof typeof Save} */ (method)], 'function', 'Save.' + method);
  }
  assert.equal(Save.FORMAT, 'lampfarer-save');
  assert.notEqual(Save.LEGACY_FORMAT, Save.FORMAT);
  assert.equal(Save.MAX_TEXT, 65536);
  assert.equal(Save.MAX_IMPORT, 262144);
  assert.equal(Save.version, 1);
  assert.deepEqual(Const.CLASS_IDS.length, 3);
  const result = accepted(Save.parse(GOOD));
  assert.deepEqual(Object.keys(result).sort(), ['fixed', 'fixes', 'ok', 'save', 'v']);
  assert.deepEqual([result.ok, result.fixes, result.v, result.fixed], [true, 0, 1, []]);
  assert.deepEqual(result.save, baseSave(), 'a valid save comes back as the same data');
  assert.deepEqual(Object.keys(Save.sanitize(baseSave())).sort(), ['fixed', 'fixes', 'save']);
});

test('the independent check used by these tests does refuse a broken save', () => {
  assertValidSave(accepted(Save.parse(GOOD)).save);
  /** @type {((raw: SaveData) => void)[]} */
  const breakers = [
    (raw) => {
      /** @type {JsonObject} */ (raw).extra = 1; // a field the schema does not have, on purpose
    },
    (raw) => {
      delete (/** @type {Partial<SaveData>} */ (raw).ring); // a save with no ring, on purpose
    },
    (raw) => {
      raw.hero.name = 'Pip*';
    },
    (raw) => {
      raw.hero.level = 0;
    },
    (raw) => {
      raw.hero.xp = 256;
    },
    (raw) => {
      raw.hero.attrs.might = 2;
    },
    (raw) => {
      raw.hero.points = 5;
    },
    (raw) => {
      raw.hero.talents = ['gw_3a', 'gw_3b'];
    },
    (raw) => {
      raw.hero.talents = ['ew_3a'];
    },
    (raw) => {
      raw.hero.hp = 181;
    },
    (raw) => {
      raw.hero.hp = 0;
    },
    (raw) => {
      raw.hero.aether = 101;
    },
    (raw) => {
      raw.gear.focus = 0;
    },
    (raw) => {
      raw.res.glim = 1.5;
    },
    (raw) => {
      raw.res.core = 5;
    },
    (raw) => {
      raw.res.keys.atlantis = 1;
    },
    (raw) => {
      raw.relics.kindle = asIf(1);
    },
    (raw) => {
      raw.pos.room = 'zz_lab';
    },
    (raw) => {
      raw.pos.spawn = 'n';
    },
    (raw) => {
      raw.respawn.room = 'gd_01';
    },
    (raw) => {
      raw.waystones = ['tw_02'];
    },
    (raw) => {
      raw.waystones = ['tw_01', 'hg_01'];
    },
    (raw) => {
      raw.flags.push('zz.unknown');
    },
    (raw) => {
      raw.flags = raw.flags.filter((flag) => flag !== 'has.kindle');
    },
    (raw) => {
      raw.flags = ['moths.3'].concat(raw.flags).sort();
    },
    (raw) => {
      raw.quests[0].s = 3;
    },
    (raw) => {
      raw.quests.reverse();
    },
    (raw) => {
      raw.codex = ['tab_none'];
    },
    (raw) => {
      raw.moths = ['moth_tw_1', 'moth_tw_1'];
    },
    (raw) => {
      raw.rooms[0].nb = 65536;
    },
    (raw) => {
      raw.rooms[0].id = 'xx';
    },
    (raw) => {
      raw.hubVisits = -1;
    },
    (raw) => {
      raw.ring.best = 4;
    },
    (raw) => {
      raw.tally.time = -1;
    },
    (raw) => {
      raw.difficulty = 'x';
    },
    (raw) => {
      raw.rngSeed = 4294967296;
    },
    (raw) => {
      raw.meta.kind = 'x';
    },
    (raw) => {
      raw.meta.build = 'A';
    },
    (raw) => {
      raw.res.glim = -0;
    },
    (raw) => {
      raw.v = 2;
    },
    (raw) => {
      raw.format = 'x';
    },
    (raw) => {
      raw.hero.look.cloak = 8;
    },
    (raw) => {
      raw.meta.savedAt = 1e16;
    },
  ];
  for (const breaker of breakers) {
    const raw = baseSave();
    breaker(raw);
    assert.throws(() => assertValidSave(raw), String(breaker));
  }
});

// ---------------------------------------------------------------- the schema table, row by row

test('schema: format and v are checked before anything else is read', () => {
  const parse = (/** @type {unknown} */ document) => Save.parse(JSON.stringify(document));
  // Either id exactly as written: another case or a space is not a save.
  for (const id of [Save.FORMAT, Save.LEGACY_FORMAT]) {
    for (const near of [id.toUpperCase(), id[0].toUpperCase() + id.slice(1), id + ' ', ' ' + id]) {
      assert.deepEqual(parse(Object.assign(baseSave(), { format: near })), { ok: false, reason: 'not_save' }, near);
    }
  }
  assert.deepEqual(parse(Object.assign(baseSave(), { format: undefined })), { ok: false, reason: 'not_save' });
  for (const value of [0, -1, 1.5, '1', null, true, [1], {}]) {
    assert.deepEqual(
      parse(Object.assign(baseSave(), { v: value })),
      { ok: false, reason: 'not_save' },
      'v ' + JSON.stringify(value),
    );
  }
  for (const value of [2, 3, 1000, 2 ** 53]) {
    assert.deepEqual(
      parse(Object.assign(baseSave(), { v: value })),
      { ok: false, reason: 'newer_version', build: '0.1.0+test' },
      'v ' + value,
    );
  }
  // The format wins over the version, and both win over a missing hero.
  assert.equal(refused(parse({ format: 'x', v: 99 })).reason, 'not_save');
  for (const format of [Save.FORMAT, Save.LEGACY_FORMAT]) {
    assert.equal(refused(parse({ format, v: 99 })).reason, 'newer_version');
    assert.equal(refused(parse({ format, v: 1 })).reason, 'corrupt');
    assert.equal(refused(parse({ format, v: 1, hero: {} })).reason, 'corrupt');
    assert.equal(
      parse({ format, v: 1, hero: { cls: 'gladewatch' } }).ok,
      true,
      'only format, v, hero and hero.cls can reject',
    );
  }
  // Size: the cap is on characters, checked before JSON.parse.
  assert.equal(Save.parse(GOOD + ' '.repeat(Save.MAX_TEXT - GOOD.length)).ok, true);
  assert.deepEqual(Save.parse(GOOD + ' '.repeat(Save.MAX_TEXT - GOOD.length + 1)), { ok: false, reason: 'too_big' });
  assert.deepEqual(
    Save.parse('x'.repeat(Save.MAX_TEXT + 1)),
    { ok: false, reason: 'too_big' },
    'too big wins over not JSON',
  );
});

test('the old format id: a save or an exported file that carries it loads, and is written back with the new id', () => {
  fresh();
  const legacy = Object.assign(baseSave(), { format: Save.LEGACY_FORMAT });
  const text = JSON.stringify(legacy);
  // A stored slot: it loads with no repair, and the save it gives carries the new id.
  const parsed = accepted(Save.parse(text));
  assert.equal(parsed.fixes, 0, 'the old id is not a repair');
  assert.equal(parsed.save.format, Save.FORMAT);
  const store = memStore(new Map([['slot1', text]]));
  const loaded = accepted(Save.loadWith(store, 1));
  assert.deepEqual(loaded.save, parsed.save);
  assert.equal(store.data.get('slot1'), text, 'loading writes nothing');
  // Its next write carries the new id, and the old text becomes the backup as it is.
  Save.writeWith(store, 1, stateOf(loaded.save), 'auto');
  assert.equal(JSON.parse(need(store.data.get('slot1'), 'slot 2')).format, Save.FORMAT);
  assert.equal(store.data.get('slot1.bak'), text);
  assert.ok(!need(store.data.get('slot1'), 'slot 2').includes(Save.LEGACY_FORMAT), 'nothing writes the old id');
  // An exported file: the import accepts it, and what it writes carries the new id.
  const imported = accepted(Save.importText(text));
  assert.deepEqual(imported.save, parsed.save);
  const target = memStore();
  assert.deepEqual(Save.importWriteWith(target, 0, imported.save), { ok: true });
  assert.equal(JSON.parse(need(target.data.get('slot0'), 'slot 1')).format, Save.FORMAT);
});

test('schema: every row accepts its edges with no repair, and repairs a bad value as the table says', () => {
  // [path, values accepted as they are, [bad value, what it becomes] ...]
  /** @type {[string, unknown[], [unknown, unknown][]][]} each row: the path, good values, and bad ones with what they become */
  const rows = [
    [
      'hero.name',
      ['A', 'Abcdefghijklmn', 'a-b c 9', '0'],
      [
        ['', 'Warden'],
        ['Abcdefghijklmno', 'Warden'],
        [' Pip ', 'Pip'],
        ['Pip_1', 'Warden'],
        [7, 'Warden'],
        [null, 'Warden'],
        [undefined, 'Warden'],
        [['Pip'], 'Warden'],
      ],
    ],
    [
      'hero.boon',
      ['fleetfoot', 'deadeye', 'scavenger', 'aether_touched', 'second_wind'],
      [
        ['luck', 'kindled_heart'],
        ['', 'kindled_heart'],
        [0, 'kindled_heart'],
        [undefined, 'kindled_heart'],
      ],
    ],
    [
      'hero.look.cloak',
      [0, 7],
      [
        [8, 0],
        [-1, 0],
        [2.5, 2],
        ['2', 0],
        [null, 0],
        [undefined, 0],
      ],
    ],
    [
      'hero.look.skin',
      [0, 5],
      [
        [6, 0],
        [-1, 0],
      ],
    ],
    ['hero.look.hair', [0, 7], [[8, 0]]],
    [
      'hero.look.style',
      [0, 5],
      [
        [6, 0],
        [1e9, 0],
      ],
    ],
    [
      'hero.level',
      [4, 3, 5],
      [
        [0, 1],
        [-3, 1],
        [16, 15],
        [1e9, 15],
        [4.9, 4],
        ['4', 1],
        [null, 1],
        [undefined, 1],
      ],
    ],
    [
      'hero.xp',
      [0, 255],
      [
        [256, 255],
        [-1, 0],
        [1e9, 255],
        [10.5, 10],
        ['10', 0],
      ],
    ],
    [
      'hero.attrs.might',
      [3, 4],
      [
        [2, 3],
        [0, 3],
        [-5, 3],
        [13, 12],
        [4.5, 4],
        ['4', 3],
      ],
    ],
    [
      'hero.attrs.focus',
      [1],
      [
        [0, 1],
        [99, 12],
      ],
    ],
    [
      'hero.points',
      [0, 4],
      [
        [5, 4],
        [18, 4],
        [-1, 0],
        [1.5, 1],
        ['1', 0],
      ],
    ],
    [
      'hero.hearts',
      [0, 6],
      [
        [7, 6],
        [-1, 0],
        [2.5, 2],
      ],
    ],
    [
      'hero.hp',
      [1, 180, 77.5, 179.999],
      [
        [0, 180],
        [0.99, 180],
        [180.01, 180],
        [-5, 180],
        ['77', 180],
        [null, 180],
        [undefined, 180],
      ],
    ],
    [
      'hero.aether',
      [0, 100, 0.5],
      [
        [-0.1, 100],
        [100.5, 100],
        ['40', 100],
        [undefined, 100],
      ],
    ],
    [
      'gear.focus',
      [1, 5],
      [
        [0, 1],
        [6, 5],
        [2.5, 2],
        ['2', 1],
        [undefined, 1],
      ],
    ],
    ['gear.lantern', [1], [[9, 5]]],
    [
      'res.glim',
      [0, 99999],
      [
        [100000, 99999],
        [-1, 0],
        [1.5, 1],
        ['340', 0],
        [undefined, 0],
      ],
    ],
    [
      'res.resin',
      [0, 999],
      [
        [1000, 999],
        [-1, 0],
      ],
    ],
    ['res.glass', [0, 999], [[1000, 999]]],
    ['res.ore', [0, 999], [[1000, 999]]],
    [
      'res.core',
      [0, 4],
      [
        [5, 4],
        [-1, 0],
      ],
    ],
    [
      'res.keys.thornwood',
      [0, 9],
      [
        [10, 0],
        [-1, 0],
        [2.5, 2],
        ['2', 0],
        [undefined, 0],
      ],
    ],
    ['res.keys.hollow', [0, 9], [[99, 0]]],
    [
      'relics.windstep',
      [false],
      [
        [1, false],
        ['true', false],
        [null, false],
        [undefined, false],
      ],
    ],
    [
      'kindlings.root',
      [false],
      [
        [1, false],
        ['yes', false],
        [undefined, false],
      ],
    ],
    [
      'hubVisits',
      [0, 1000000],
      [
        [1000001, 1000000],
        [-1, 0],
        [2.5, 2],
        ['2', 0],
      ],
    ],
    [
      'ring.best',
      [0, 3],
      [
        [4, 3],
        [-1, 0],
      ],
    ],
    ['ring.wins', [0, 9999], [[10000, 9999]]],
    [
      'tally.time',
      [0, 3600000, 1234.5],
      [
        [3600001, 3600000],
        [-1, 0],
        ['12', 0],
      ],
    ],
    [
      'tally.deaths',
      [0, 99999],
      [
        [100000, 99999],
        [1.5, 1],
      ],
    ],
    ['tally.kills', [0, 999999], [[1000000, 999999]]],
    [
      'difficulty',
      ['story', 'adventure', 'heroic'],
      [
        ['Heroic', 'adventure'],
        ['', 'adventure'],
        [1, 'adventure'],
        [undefined, 'adventure'],
      ],
    ],
    ['rngSeed', [0, 1, 4294967295], []],
    [
      'meta.savedAt',
      [0, 9e15, 1797500000000.5],
      [
        [9.1e15, 0],
        [-1, 0],
        ['1797500000000', 0],
        [undefined, 0],
      ],
    ],
    [
      'meta.kind',
      ['auto', 'manual', 'waystone'],
      [
        ['Auto', 'auto'],
        ['cloud', 'auto'],
        [undefined, 'auto'],
      ],
    ],
    [
      'meta.build',
      ['', '0.1.0+test', '1'.repeat(24), 'a-b.c+d'],
      [
        ['1'.repeat(25), ''],
        ['A', ''],
        ['1 2', ''],
        ['<b>', ''],
        [7, ''],
        [undefined, ''],
      ],
    ],
  ];
  let count = 0;
  for (const [field, good, bad] of rows) {
    for (const value of good) {
      const result = Save.sanitize(withField(field, value));
      assert.equal(
        result.fixes,
        0,
        field + ' = ' + JSON.stringify(value) + ' is valid, got fixes: ' + result.fixed.join(','),
      );
      assert.equal(read(result.save, field), value, field);
      count++;
    }
    for (const [value, want] of bad) {
      const result = Save.sanitize(withField(field, value));
      assert.ok(result.fixes >= 1, field + ' = ' + JSON.stringify(value) + ' needs a repair');
      assert.ok(
        result.fixed.some((fixed) => fixed === field || field.startsWith(fixed)),
        field + ': the repair is named, got ' + result.fixed.join(','),
      );
      assert.equal(read(result.save, field), want, field + ' = ' + JSON.stringify(value));
      assertResult({ ok: true, save: result.save, fixes: result.fixes }, field + ' = ' + JSON.stringify(value));
      count++;
    }
  }
  assert.ok(count > 200);
  // rngSeed: a bad one becomes a fresh seed, which is a valid one.
  for (const value of [-1, 4294967296, 1.5, '7', null, undefined, NaN]) {
    const result = sanitized(withField('rngSeed', value));
    assert.equal(result.fixes, 1);
    assert.ok(Number.isInteger(result.save.rngSeed) && result.save.rngSeed >= 0 && result.save.rngSeed <= 4294967295);
  }
  Save.configure({ seed: () => 777 });
  assert.equal(
    sanitized(withField('rngSeed', -1)).save.rngSeed,
    777,
    'the fresh seed comes from the game layer when it is wired',
  );
  Save.configure({ seed: () => -5 });
  assert.equal(sanitized(withField('rngSeed', -1)).save.rngSeed, 4294967291, 'and is forced into uint32');
  fresh();
});

test('schema: xp, points, talents, hp and aether depend on other fields', () => {
  // xp: 0 .. xpToNext(level) - 1, and 0 at level 15.
  for (let level = 1; level <= 15; level++) {
    const raw = baseSave();
    raw.hero.level = level;
    raw.hero.xp = 1e9;
    raw.hero.talents = [];
    raw.hero.hp = 1;
    const toNext = level >= 15 ? 0 : 40 + 30 * level + 6 * level * level;
    assert.equal(sanitized(raw).save.hero.xp, level >= 15 ? 0 : toNext - 1, 'level ' + level);
  }
  // points: spent + unspent <= 4 + level - 1.
  const pointsSave = baseSave();
  pointsSave.hero.level = 15;
  pointsSave.hero.xp = 0;
  pointsSave.hero.points = 18; // spent 3, allowed 18
  assert.equal(sanitized(pointsSave).save.hero.points, 15);
  const attributesSave = baseSave();
  attributesSave.hero.attrs = { might: 12, vigor: 12, swift: 12, focus: 12, luck: 12 };
  attributesSave.hero.points = 3; // spent far more than a level 4 hero has
  const attributesFixed = sanitized(attributesSave).save;
  assert.equal(
    attributesFixed.hero.points,
    0,
    'attributes above what the level allows are kept (the row clamps to 12), unspent points go to 0',
  );
  assert.deepEqual(attributesFixed.hero.attrs, { might: 12, vigor: 12, swift: 12, focus: 12, luck: 12 });
  // talents: of the class, one per tier, tier <= level.
  const talentsSave = baseSave();
  talentsSave.hero.level = 12;
  talentsSave.hero.xp = 0;
  talentsSave.hero.talents = ['gw_12b', 'gw_3a', 'gw_6a', 'gw_9a'];
  assert.equal(Save.sanitize(talentsSave).fixes, 0);
  talentsSave.hero.level = 11;
  assert.deepEqual(sanitized(talentsSave).save.hero.talents, ['gw_3a', 'gw_6a', 'gw_9a']);
  talentsSave.hero.talents = ['gw_3a', 'gw_3b', 'gw_6a'];
  assert.deepEqual(
    sanitized(talentsSave).save.hero.talents,
    ['gw_3a', 'gw_6a'],
    'one per tier: the first of a tier in the list stays',
  );
  // hp and aether are checked last, against stats computed from the repaired fields.
  const hpSave = baseSave();
  hpSave.hero.attrs.vigor = 99;
  hpSave.hero.hp = 9999;
  hpSave.gear.mantle = 99;
  hpSave.hero.hearts = 99;
  hpSave.hero.boon = 'kindled_heart';
  hpSave.hero.level = 15;
  hpSave.hero.xp = 0;
  hpSave.hero.talents = ['gw_3a', 'gw_6a'];
  hpSave.gear.lantern = 5;
  hpSave.hero.aether = 9999;
  const hpFixed = sanitized(hpSave).save;
  assert.equal(hpFixed.hero.hp, 100 + 12 * 12 + 14 * 4 + 10 * 6 + 15 + 20);
  assert.equal(hpFixed.hero.aether, 100 + 12 * 4 + 15);
  // The stat formulas come from the game layer when it is wired.
  Save.configure({
    maxima: () => ({ maxHp: 50, maxAether: 10 }),
    xpToNext: () => 10,
    startAttributes: () => ({ might: 5, vigor: 5, swift: 5, focus: 5, luck: 5 }),
  });
  const cleaned = sanitized(baseSave()).save;
  assert.deepEqual(
    [cleaned.hero.hp, cleaned.hero.aether, cleaned.hero.xp, cleaned.hero.attrs.might, cleaned.hero.attrs.focus],
    [50, 10, 9, 5, 5],
  );
  // A game layer that answers nonsense cannot make sanitize throw or return a bad number.
  for (const bad of [
    () => null,
    () => ({}),
    () => ({ maxHp: NaN, maxAether: -1 }),
    () => ({ maxHp: '9', maxAether: Infinity }),
  ]) {
    Save.configure({ maxima: asIf(bad) });
    const floored = sanitized(baseSave()).save;
    assert.deepEqual([floored.hero.hp, floored.hero.aether], [1, 0]);
  }
  fresh();
});

test('schema: places, waystones and the flag set', () => {
  const clean = (/** @type {unknown} */ raw) => sanitized(raw).save;
  // pos: any registered room and one of its spawns.
  for (const [room, spawn] of [
    ['hg_01', 'default'],
    ['hg_01', 'n'],
    ['tw_01', 'e'],
    ['tw_02', 'default'],
    ['gd_01', 'w'],
  ]) {
    const raw = baseSave();
    raw.pos = { room, spawn };
    assert.equal(Save.sanitize(raw).fixes, 0, room + '/' + spawn);
  }
  for (const [room, spawn, want] of [
    ['tw_01', 'w', { room: 'tw_01', spawn: 'default' }],
    ['tw_09', 'e', { room: 'hg_01', spawn: 'default' }],
    ['', '', { room: 'hg_01', spawn: 'default' }],
    [7, 7, { room: 'hg_01', spawn: 'default' }],
    ['tw_01', 'E', { room: 'tw_01', spawn: 'default' }],
    ['tw_01', 'e ', { room: 'tw_01', spawn: 'default' }],
    ['tw_01', 'toString', { room: 'tw_01', spawn: 'default' }],
    ['tw_01', 'x'.repeat(25), { room: 'tw_01', spawn: 'default' }],
  ]) {
    const raw = withField('pos', { room, spawn });

    assert.deepEqual(clean(raw).pos, want, JSON.stringify([room, spawn]));
  }
  // respawn: the same, and its room must be a found waystone or the start room.
  const respawnSave = baseSave();
  respawnSave.respawn = { room: 'gd_01', spawn: 'w' };
  assert.deepEqual(
    clean(respawnSave).respawn,
    { room: 'hg_01', spawn: 'default' },
    'gd_01 has a waystone but this hero has not found it',
  );
  respawnSave.waystones = ['gd_01', 'hg_01', 'tw_01'];
  assert.equal(Save.sanitize(respawnSave).fixes, 0);
  const startSave = baseSave();
  startSave.waystones = [];
  startSave.respawn = { room: 'hg_01', spawn: 'n' };
  assert.equal(Save.sanitize(startSave).fixes, 0, 'the start room is always allowed');
  // waystones: only rooms that contain one.
  const waystonesSave = baseSave();
  waystonesSave.waystones = ['gd_01', 'hg_01', 'tw_01', 'tw_02', 'zz_lab'];
  assert.deepEqual(clean(waystonesSave).waystones, ['gd_01', 'hg_01', 'tw_01']);
  // The closed flag set: declared flags and the automatic ones listed out from the registered content.
  const known = Save.knownFlags();
  for (const flag of [
    'met_maren',
    'hollow_open',
    'visited.tw_02',
    'tw_01.solved',
    'tw_01.cleared',
    'tw_01.chest.3.2',
    'tw_01.gate_a',
    'gd_01.chest.7.2',
    'cs.cs_intro',
    'cs.cs_credits',
    'talk.maren',
    'boss.colossus.seen',
    'boss.colossus.dead',
    'ring.tier3',
    'gear.upgraded',
    'has.kindle',
    'kindling.root',
    'kindlings.3',
    'moths.9',
  ]) {
    assert.ok(known.includes(flag), flag);
  }
  for (const flag of [
    'tw_01.pot.6.2',
    'tw_01.waystone.2.2',
    'tw_01.chest.9.9',
    'tw_01.anything',
    'visited.zz_lab',
    'cs.cs_none',
    'talk.nobody',
    'boss.colossus.alive',
    'ring.tier4',
    'moths.1',
    '__proto__',
    'constructor',
    'toString',
    '',
  ]) {
    assert.ok(!known.includes(flag), flag);
  }
  assert.deepEqual(known, known.slice().sort());
  for (const flag of known) assert.ok(flag.length <= 48);
  const all = baseSave();
  all.flags = known.slice();
  all.relics = { kindle: true, windstep: true, prism: true };
  all.kindlings = { root: true, glass: true, cinder: true };
  all.moths = Const.MOTH_IDS.slice().sort();
  const allResult = sanitized(all);
  assert.equal(allResult.fixes, 0, 'every known flag at once is a valid save');
  assert.deepEqual(allResult.save.flags, known);
  // When the game layer supplies its own set, that set is the closed set.
  Save.configure({
    flagNames: () => ['met_maren', 'my.own.flag', 'x'.repeat(49)],
    flagKnown: (name) => name !== 'met_maren',
  });
  assert.deepEqual(
    Save.knownFlags().filter((flag) => !/^(has|kindling|kindlings|moths)\./.test(flag)),
    ['met_maren', 'my.own.flag'],
    'a name over 48 characters cannot be a flag',
  );
  const own = baseSave();
  own.flags = ['has.kindle', 'met_maren', 'my.own.flag', 'visited.hg_01'];
  assert.deepEqual(clean(own).flags, ['has.kindle', 'my.own.flag'], 'flagKnown can only narrow the set');
  fresh();
});

test('schema: derived flags are recomputed from relics, kindlings and moths', () => {
  const flagsAfter = (/** @type {(raw: SaveData) => void} */ edit) => {
    const raw = baseSave();
    raw.flags = [];
    edit(raw);
    return sanitized(raw).save.flags;
  };
  assert.deepEqual(
    flagsAfter(() => {}),
    ['has.kindle'],
  );
  assert.deepEqual(
    flagsAfter((raw) => {
      raw.relics = { kindle: false, windstep: false, prism: false };
    }),
    [],
  );
  assert.deepEqual(
    flagsAfter((raw) => {
      raw.relics = { kindle: true, windstep: true, prism: true };
    }),
    ['has.kindle', 'has.prism', 'has.windstep'],
  );
  assert.deepEqual(
    flagsAfter((raw) => {
      raw.kindlings.glass = true;
    }),
    ['has.kindle', 'kindling.glass', 'kindlings.1'],
  );
  assert.deepEqual(
    flagsAfter((raw) => {
      raw.kindlings = { root: true, glass: true, cinder: true };
    }),
    ['has.kindle', 'kindling.cinder', 'kindling.glass', 'kindling.root', 'kindlings.1', 'kindlings.2', 'kindlings.3'],
  );
  const moths = Const.MOTH_IDS.slice().sort();
  assert.deepEqual(
    flagsAfter((raw) => {
      raw.moths = moths.slice(0, 2);
    }),
    ['has.kindle'],
  );
  assert.deepEqual(
    flagsAfter((raw) => {
      raw.moths = moths.slice(0, 3);
    }),
    ['has.kindle', 'moths.3'],
  );
  assert.deepEqual(
    flagsAfter((raw) => {
      raw.moths = moths.slice(0, 8);
    }),
    ['has.kindle', 'moths.3', 'moths.6'],
  );
  assert.deepEqual(
    flagsAfter((raw) => {
      raw.moths = moths;
    }),
    ['has.kindle', 'moths.3', 'moths.6', 'moths.9'],
  );
  // Claimed in the file but not earned: dropped. Earned but missing: added. Either way one repair.
  const lie = baseSave();
  lie.flags = ['has.prism', 'kindling.root', 'kindlings.3', 'met_maren', 'moths.9'];
  const result = sanitized(lie);
  assert.deepEqual(result.save.flags, ['has.kindle', 'met_maren']);
  assert.deepEqual(result.fixed, ['flags.derived']);
  // Bad moth entries do not count towards moths.N.
  assert.deepEqual(
    flagsAfter((save) => {
      save.moths = ['moth_tw_1', 'moth_tw_1', 'moth_tw_1', 'moth_xx', 'moth_tw_2'];
    }),
    ['has.kindle'],
  );
});

test('schema: lists are capped, deduplicated and sorted; rows are clamped', () => {
  /** @type {readonly string[]} the quest ids, to join with the bounty ids */
  const questIds = Const.QUEST_IDS;
  const quests = questIds.concat(Const.BOUNTY_IDS);
  assert.equal(quests.length, 17);
  const raw = baseSave();
  raw.quests = quests
    .slice()
    .reverse()
    .map((id, i) => ({ id, s: 5, step: 99, n: 1e9, extra: i }));
  raw.rooms = ['tw_02', 'tw_01', 'hg_01', 'gd_01', 'gd_01', 'zz_lab'].map((id) => ({
    id,
    c: -1,
    n: 2.5,
    nb: 70000,
    h: 9,
    extra: 1,
  }));
  raw.codex = ['tab_tw_2', 'tab_tw_1', 'tab_gd_1', 'tab_tw_1', 'tab_none'];
  const cleaned = sanitized(raw).save;
  assert.deepEqual(
    cleaned.quests.map((quest) => quest.id),
    quests.slice().sort(),
  );
  for (const quest of cleaned.quests) {
    assert.deepEqual([quest.s, quest.step, quest.n, Object.keys(quest).length], [2, 15, 9999, 4]);
  }
  assert.deepEqual(
    cleaned.rooms,
    ['gd_01', 'hg_01', 'tw_01', 'tw_02'].map((id) => ({ id, c: 0, n: 2, nb: 65535, h: 3 })),
  );
  assert.deepEqual(cleaned.codex, ['tab_gd_1', 'tab_tw_1', 'tab_tw_2']);
  // Only the first `cap` entries of a list are looked at.
  const many = baseSave();
  many.quests = asIf(
    new Array(40).fill(0).map((_entry, i) => (i < 32 ? { id: 'nope' } : { id: 'q_root', s: 1, step: 1, n: 1 })),
  );
  assert.deepEqual(sanitized(many).save.quests, [], 'a good entry after the cap is not read');
  many.quests[31] = { id: 'q_root', s: 1, step: 1, n: 1 };
  assert.equal(sanitized(many).save.quests.length, 1);
  const moths = baseSave();
  moths.moths = new Array(9).fill('x').concat(['moth_tw_1']);
  assert.deepEqual(sanitized(moths).save.moths, []);
  const talentSave = baseSave();
  talentSave.hero.talents = ['x', 'x', 'x', 'x', 'gw_3a'];
  assert.deepEqual(sanitized(talentSave).save.hero.talents, []);
});

// ---------------------------------------------------------------- serialize and the state shape

test('serialize: exact key order, sorted lists, and a round trip through the state shape', () => {
  const result = accepted(Save.parse(GOOD));
  const text = Save.serialize(result.save);
  assert.equal(text, GOOD, 'a save serializes to the text it came from');
  assert.deepEqual(Object.keys(JSON.parse(text)), [
    'format',
    'v',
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
  ]);
  const state = Save.toState(result.save);
  assert.equal(state.v, 1);
  const sets = [state.waystones, state.flags, state.codex, state.moths];
  assert.ok(sets.every((set) => set instanceof Set));
  assert.ok(state.quests instanceof Map && state.rooms instanceof Map);
  assert.ok(Array.isArray(state.hero.talents));
  assert.deepEqual(state.quests.get('b_tw_1'), { s: 1, step: 0, n: 3 });
  assert.deepEqual(state.rooms.get('tw_01'), { c: 1, n: 1, nb: 5, h: 2 });
  assert.equal(Save.serialize(state), GOOD, 'state -> text is the same text');
  // The state is made of fresh objects: changing it does not change the save it came from.
  state.hero.look.cloak = 7;
  state.res.keys.thornwood = 9;
  state.flags.add('hollow_open');
  need(state.quests.get('b_tw_1'), 'the quest b_tw_1').n = 9;
  state.hero.talents.push('gw_6a');
  assert.equal(Save.serialize(result.save), GOOD);
  // Sets and Maps are written in sorted order whatever order they were filled in.
  const first = stateOf(baseSave());
  first.flags = new Set([...first.flags].reverse());
  first.waystones = new Set(['tw_01', 'hg_01']);
  first.quests = new Map([...first.quests].reverse());
  first.hero.talents = ['gw_3a'];
  assert.equal(Save.serialize(first), GOOD);
  // Only the schema's keys are written: nothing else in the state reaches the text.
  /** @type {Omit<GameState, 'slot'> & { slot?: number }} a state, given a slot below */
  const second = stateOf(baseSave());
  second.slot = 2;
  Object.assign(second, { session: { secondWindUsed: true, roomVisits: new Map() } });
  Object.assign(second, { entitled: true });
  Object.assign(second.hero, { secret: 'x' });
  Object.assign(second, { debug: { god: true } });
  assert.equal(Save.serialize(second), GOOD);
  // serialize never throws; a state it cannot write gives a text the pre-write check refuses.
  for (const bad of [
    null,
    undefined,
    7,
    'x',
    [],
    {},
    { hero: null },
    { hero: { talents: 5 }, flags: 7, quests: 'x', rooms: [null, 1] },
  ]) {
    let out;
    assert.doesNotThrow(() => {
      out = Save.serialize(asIf(bad));
    });
    assert.equal(typeof out, 'string');
    const back = Save.parse(String(out)); // a string, as just asserted
    assert.notEqual(back.ok ? back.fixes : undefined, 0); // a refusal has no fixes
  }
  const loop = stateOf(baseSave());
  Object.assign(loop.hero, { look: loop });
  assert.doesNotThrow(() => Save.serialize(loop));
});

// ---------------------------------------------------------------- migrations

test('migrate: at version 1 there is nothing to do', () => {
  const raw = baseSave();
  assert.equal(Save.migrate(raw), raw);
  for (const value of [null, 7, 'x', [], {}, { v: '1' }, { v: 0 }, { v: 99 }]) {
    assert.doesNotThrow(() => Save.migrate(value));
  }
});

test('migrate: steps run in order, each once, and sanitize runs last', () => {
  fresh();
  /** @type {string[]} */
  const calls = [];
  Save._test.setVersion(3, [
    sampleStep(2, (out, raw) => {
      calls.push('1>2');
      out.hubVisits = raw.hubVisits + 100;
    }),
    sampleStep(3, (out, raw) => {
      calls.push('2>3');
      out.hubVisits = raw.hubVisits * 2;
      out.res = { glim: 1e9 };
    }),
  ]);
  assert.equal(Save.version, 3);
  const result = Save.parse(GOOD);
  assert.deepEqual(calls, ['1>2', '2>3']);
  assert.equal(result.ok, true);
  assert.equal(result.v, 1, 'v is the version the text was stored at');
  assert.equal(result.save.v, 3);
  assert.equal(result.save.hubVisits, 204);
  assert.equal(result.save.res.glim, 99999, 'what a step produced is still sanitized');
  assert.ok(result.fixes >= 1);
  assertValidSave(result.save);
  // A v2 text runs only the second step. A v3 text runs none.
  calls.length = 0;
  assert.equal(accepted(Save.parse(JSON.stringify(Object.assign(baseSave(), { v: 2 })))).save.hubVisits, 4);
  assert.deepEqual(calls, ['2>3']);
  calls.length = 0;
  assert.equal(accepted(Save.parse(JSON.stringify(Object.assign(baseSave(), { v: 3 })))).fixes, 0);
  assert.deepEqual(calls, []);
  assert.deepEqual(Save.parse(JSON.stringify(Object.assign(baseSave(), { v: 4 }))), {
    ok: false,
    reason: 'newer_version',
    build: '0.1.0+test',
  });
  // What is written is the current version.
  assert.equal(JSON.parse(Save.serialize(result.save)).v, 3);
  fresh();
  assert.equal(Save.version, 1);
});

test('migrate: a step that throws, is missing, or gives the wrong thing makes the load corrupt', () => {
  const badCases = [
    [
      () => {
        throw new Error('boom');
      },
    ],
    [() => null],
    [() => 7],
    [() => []],
    [() => ({})],
    [() => ({ v: 1 })],
    [() => ({ v: 3 })],
    [(/** @type {unknown} */ raw) => raw],
    [],
    [undefined],
    ['not a function'],
  ];
  for (const steps of badCases) {
    fresh();
    Save._test.setVersion(2, asIf(steps));
    assert.deepEqual(Save.parse(GOOD), { ok: false, reason: 'corrupt' }, String(steps[0]));
    const store = memStore(new Map([['slot0', GOOD]]));
    assert.deepEqual(Save.loadWith(store, 0), { ok: false, reason: 'corrupt' });
    assert.deepEqual(Save.summariesWith(store)[0], { damaged: 'corrupt' });
    assert.deepEqual(store.operations, [], 'a save that cannot be migrated is not touched');
  }
  fresh();
});

test('migrate: the version-1 sample files load at version 1 and through a sample step', () => {
  for (const [name, hero, rooms] of /** @type {[string, string, number][]} */ ([
    ['save-v1-new-game.json', 'Nell Tarn', 0],
    ['save-v1-midgame.json', 'Orrin Vale', 2],
  ])) {
    const text = fs.readFileSync(path.join(FIXTURES, name), 'utf8');
    fresh();
    const parsedOne = accepted(Save.parse(text), name);
    assert.deepEqual([parsedOne.ok, parsedOne.fixes, parsedOne.v], [true, 0, 1], name);
    assert.equal(parsedOne.save.hero.name, hero);
    assert.equal(parsedOne.save.rooms.length, rooms);
    // The sample files were written before the rename, with the old format id; a write carries the new one.
    const oldId = '{"format":' + JSON.stringify(Save.LEGACY_FORMAT) + ',';
    assert.ok(text.startsWith(oldId), name + ': the file carries the old format id');
    assert.equal(
      Save.serialize(parsedOne.save),
      '{"format":' + JSON.stringify(Save.FORMAT) + ',' + text.slice(oldId.length),
      name + ': written back unchanged but for the format id',
    );
    assertValidSave(parsedOne.save);
    // The sample step: version 2 counts room visits from 10 (an invented change, to exercise the chain).
    Save._test.setVersion(2, [
      sampleStep(2, (out, raw) => {
        out.hubVisits = (typeof raw.hubVisits === 'number' ? raw.hubVisits : 0) + 10;
      }),
    ]);
    const parsedTwo = accepted(Save.parse(text), name);
    assert.deepEqual([parsedTwo.ok, parsedTwo.fixes, parsedTwo.v, parsedTwo.save.v], [true, 0, 1, 2], name);
    assert.equal(parsedTwo.save.hubVisits, parsedOne.save.hubVisits + 10);
    const expected = clone(parsedOne.save);
    expected.v = 2;
    expected.hubVisits += 10;
    assert.deepEqual(parsedTwo.save, expected, name + ': everything else is carried over');
    assertValidSave(parsedTwo.save);
  }
  fresh();
});

test('migrate: the sample step over the whole hostile corpus', () => {
  fresh();
  const before = prototypeSnap();
  const versionOneParses = new Map();
  for (const file of corpusFiles()) versionOneParses.set(file.name, Save.parse(file.text));
  // A step written the way 5.2 asks: fixed keys, own-property reads, a new object, no throw for any JSON value.
  Save._test.setVersion(2, [sampleStep(2)]);
  let loaded = 0;
  for (const file of corpusFiles()) {
    /** @type {import('../../src/game/save.js').ParseResult | undefined} */
    let parsed;
    assert.doesNotThrow(() => {
      parsed = Save.parse(file.text);
    }, file.name);
    assert.ok(parsed, file.name + ': a result');
    assertResult(parsed, file.name + ' at version 2');
    assertPrototypeClean(before, file.name);
    const was = need(versionOneParses.get(file.name), file.name + ' at version 1');
    if (file.name === 'v-current-plus-1.json') {
      assert.equal(parsed.ok, true, 'a v2 file is the current version now');
      continue;
    }
    assert.equal(parsed.ok, was.ok, file.name + ': the same verdict as at version 1');
    if (parsed.ok) {
      loaded++;
      assert.equal(parsed.fixes, was.fixes, file.name);
      assert.equal(parsed.v, 1);
      assert.equal(parsed.save.v, 2);
    } else assert.equal(parsed.reason, was.reason, file.name);
  }
  assert.ok(loaded > 80);
  // A careless step (it reads without checking) may throw on hostile input: the load is corrupt, never a throw.
  Save._test.setVersion(2, [
    asIf(
      (/** @type {{ format: string, hero: { cls: string, name: string, level: number }, flags: string[] }} */ raw) => ({
        format: raw.format,
        v: 2,
        hero: { cls: raw.hero.cls, name: raw.hero.name.trim(), level: raw.hero.level },
        flags: raw.flags.slice(),
      }),
    ),
  ]);
  for (const file of corpusFiles()) {
    /** @type {import('../../src/game/save.js').ParseResult | undefined} */
    let parsed;
    assert.doesNotThrow(() => {
      parsed = Save.parse(file.text);
    }, file.name);
    assert.ok(parsed, file.name + ': a result');
    assertResult(parsed, file.name + ' through a careless step');
    assertPrototypeClean(before, file.name);
  }
  fresh();
});

// ---------------------------------------------------------------- options and meta

test('options: only known keys, plain values, capped size; a damaged text gives defaults', () => {
  const parsed = Save.parseOptions(
    '{"v":1,"master":0.5,"muted":true,"quality":"low","evil":1,"__proto__":{"master":0},"shake":"1","music":null,"textSpeed":{"a":1},"keyHints":"x".repeat}'.replace(
      '"x".repeat',
      '"pad"',
    ),
  );
  assert.deepEqual(parsed, {
    ok: true,
    values: { master: 0.5, muted: true, quality: 'low', shake: '1', keyHints: 'pad' },
    newer: false,
  });
  assert.deepEqual(
    Object.keys(parsed.values).filter((key) => !Options.KEYS.includes(key)),
    [],
  );
  assert.equal(Save.parseOptions('{"v":3,"master":0.2}').newer, true);
  for (const bad of [
    '',
    'x',
    '[]',
    'null',
    '7',
    '{}',
    '{"v":0}',
    '{"v":"1"}',
    '{"v":1.5}',
    '{"master":1}',
    '{"v":1' + ' '.repeat(5000) + '}',
    null,
    undefined,
    7,
    {},
  ]) {
    assert.deepEqual(Save.parseOptions(bad), { ok: false, values: {}, newer: false }, String(bad).slice(0, 20));
  }
  assert.equal(
    Save.parseOptions('{"v":1,"textSpeed":"' + 'a'.repeat(17) + '"}').values.textSpeed,
    undefined,
    'a long string is not passed on',
  );
  assert.deepEqual(Save.parseOptions('{"v":1,"master":1e999,"music":-1e999}').values, {});
});

test('meta: exactly { v, last 0..2, canary, exported: [3 numbers], played?: [3 numbers] }, at most 256 characters', () => {
  const good = { v: 1, last: 2, canary: 'wick-meta', exported: [0, 1797500000000, 5.9] };
  assert.deepEqual(
    Save.parseMeta(JSON.stringify(good)),
    {
      ok: true,
      meta: { v: 1, last: 2, canary: 'wick-meta', exported: [0, 1797500000000, 5], played: [0, 0, 0] },
      newer: false,
    },
    'a meta text from before `played` reads as played [0, 0, 0]',
  );
  assert.deepEqual(
    Save.parseMeta(JSON.stringify(Object.assign({}, good, { played: [0, 7200.5, 3600000] }))).meta.played,
    [0, 7200, 3600000],
  );
  assert.equal(Save.parseMeta(JSON.stringify(Object.assign({}, good, { v: 2, extra: 'x' }))).newer, true);
  const fallback = {
    ok: false,
    meta: { v: 1, last: 0, canary: 'wick-meta', exported: [0, 0, 0], played: [0, 0, 0] },
    newer: false,
  };
  // The longest meta text the module can write fits the 256-character cap.
  const longest = JSON.stringify({
    v: 1,
    last: 2,
    canary: 'wick-meta',
    exported: [9e15, 9e15, 9e15],
    played: [3600000, 3600000, 3600000],
  });
  assert.ok(longest.length <= 256, longest.length + ' characters');
  const badCases = [
    '',
    'x',
    'null',
    '[]',
    '{}',
    JSON.stringify(Object.assign({}, good, { last: 3 })),
    JSON.stringify(Object.assign({}, good, { last: '1' })),
    JSON.stringify(Object.assign({}, good, { last: 1.5 })),
    JSON.stringify(Object.assign({}, good, { canary: 'x' })),
    JSON.stringify(Object.assign({}, good, { canary: undefined })),
    JSON.stringify(Object.assign({}, good, { exported: [0, 0] })),
    JSON.stringify(Object.assign({}, good, { exported: [0, 0, 0, 0] })),
    JSON.stringify(Object.assign({}, good, { exported: [0, '0', 0] })),
    JSON.stringify(Object.assign({}, good, { exported: [0, -1, 0] })),
    JSON.stringify(Object.assign({}, good, { exported: [0, 1e16, 0] })),
    JSON.stringify(Object.assign({}, good, { exported: { 0: 0, 1: 0, 2: 0, length: 3 } })),
    JSON.stringify(Object.assign({}, good, { v: 0 })),
    JSON.stringify(good) + ' '.repeat(257),
    '{"v":1,"last":0,"canary":"wick-meta","exported":[1e999,0,0]}',
    null,
    7,
    JSON.stringify(Object.assign({}, good, { played: [0, 0] })),
    JSON.stringify(Object.assign({}, good, { played: [0, '1', 0] })),
    JSON.stringify(Object.assign({}, good, { played: [0, -1, 0] })),
    JSON.stringify(Object.assign({}, good, { played: [0, 3600001, 0] })),
    JSON.stringify(Object.assign({}, good, { played: null })),
    JSON.stringify(Object.assign({}, good, { played: { 0: 0, 1: 0, 2: 0, length: 3 } })),
  ];
  for (const text of badCases) assert.deepEqual(Save.parseMeta(text), fallback, String(text).slice(0, 60));
});

/**
 * The answer Import gives (Save.importSlot): ok with the repairs made, or the reason it did not import.
 * @typedef {Parameters<Parameters<typeof Save.importSlot>[1]>[0]} ImportAnswer
 */
/**
 * The question the confirm step is asked before an import writes (the `confirmImport` of Save.configure).
 * @typedef {Parameters<NonNullable<Parameters<typeof Save.configure>[0]['confirmImport']>>[0]} ImportQuestion
 */
/**
 * A platform for the save module with storage over a Map, a file seam that records what it was given, a fixed clock
 * restore() puts the real one back.
 * @typedef {{ downloads: { kind: string, slot: number, text: string }[], picked: { max: number,
 *   done: (text: string | null, reason: string) => void } | null, saveOk: boolean,
 *   data: Map<string, string>, operations: string[], restore: () => void }} FakePlatform
 */
/**
 * Puts a fake platform in place for the save module.
 * @param {Map<string, string>} [data] what storage holds
 * @returns {FakePlatform} what it saw, and restore()
 */
function fakePlatform(data = new Map()) {
  const real = {
    storage: Platform.storage,
    files: Platform.files,
    wallTime: Platform.wallTime,
  };
  const inner = memStore(data);
  /**
   * @type {{ downloads: { kind: string, slot: number, text: string }[], picked: { max: number,
   *   done: (text: string | null, reason: string) => void } | null, saveOk: boolean,
   *   data: Map<string, string>, operations: string[] }}
   */
  const control = { downloads: [], picked: null, saveOk: true, data, operations: inner.operations };
  Platform.storage = asIf({
    check: () => 'ok',
    get: (/** @type {string} */ key) => inner.get(key),
    set: (/** @type {string} */ key, /** @type {string} */ text) => inner.set(key, text),
    remove: (/** @type {string} */ key) => inner.remove(key),
  }); // the members the save module uses
  Platform.files = {
    saveText(kind, slot, text) {
      control.downloads.push({ kind, slot, text });
      return control.saveOk;
    },
    pickText(max, done) {
      control.picked = { max, done };
    },
  };
  Platform.wallTime = () => clock.now;
  return Object.assign(control, {
    restore: () => {
      Platform.storage = real.storage;
      Platform.files = real.files;
      Platform.wallTime = real.wallTime;
      Events._testReset();
    },
  });
}

test('Save.init: options and meta are read at boot; damaged ones fall back and are rewritten; newer ones are left', () => {
  // Good ones are applied and not rewritten.
  fresh();
  let platform = fakePlatform(
    new Map([
      ['options', '{"v":1,"master":0.25,"quality":"high","muted":true,"evil":9}'],
      ['meta', '{"v":1,"last":2,"canary":"wick-meta","exported":[0,0,77]}'],
    ]),
  );
  try {
    assert.equal(Save.init(), 'ok');
    assert.deepEqual([Options.get('master'), Options.get('quality'), Options.get('muted')], [0.25, 'high', true]);
    assert.equal(Save.lastExport(2), 77);
    assert.deepEqual(platform.operations, [], 'nothing is written at a healthy boot');
    // A change to an option is stored, with only the known keys.
    Options.set('music', 0.3);
    assert.deepEqual(platform.operations, ['set options']);
    const stored = JSON.parse(need(platform.data.get('options'), 'the stored options'));
    assert.deepEqual(Object.keys(stored).sort(), ['v'].concat(Options.KEYS).sort());
    assert.equal(stored.music, 0.3);
    assert.ok(need(platform.data.get('options'), 'the stored options').length <= 4096);
  } finally {
    platform.restore();
  }
  // Damaged ones: defaults, rewritten, and boot goes on.
  for (const [storedOptions, meta] of [
    ['{"v":1,"master":', 'garbage'],
    ['[]', '{"v":1,"last":9,"canary":"wick-meta","exported":[0,0,0]}'],
    ['x'.repeat(5000), 'y'.repeat(300)],
  ]) {
    fresh();
    platform = fakePlatform(
      new Map([
        ['options', storedOptions],
        ['meta', meta],
      ]),
    );
    try {
      assert.doesNotThrow(() => Save.init());
      assert.equal(Options.get('master'), 0.8, 'defaults');
      assert.deepEqual(platform.operations.slice().sort(), ['set meta', 'set options']);
      assert.equal(Save.parseOptions(platform.data.get('options')).ok, true);
      assert.equal(Save.parseMeta(platform.data.get('meta')).ok, true);
    } finally {
      platform.restore();
    }
  }
  // Written by a newer build: read, never rewritten.
  fresh();
  const newerOption = '{"v":2,"master":0.1,"futureKey":true}',
    newerMeta = '{"v":2,"last":1,"canary":"wick-meta","exported":[5,6,7],"future":1}';
  platform = fakePlatform(
    new Map([
      ['options', newerOption],
      ['meta', newerMeta],
    ]),
  );
  try {
    Save.init();
    assert.equal(Options.get('master'), 0.1);
    Options.set('music', 0.9);
    // A test stand-in: its game has no slot (Save.toState gives none), where the real game layer's always has one,
    // so it passes as a GameState through unknown; Save takes it as the game of no slot.
    Save.configure({ getState: () => /** @type {GameState} */ (/** @type {unknown} */ (stateOf(baseSave()))) });
    assert.equal(Save.write(0, 'auto'), true);
    assert.equal(Save.exportSlot(0), true);
    assert.equal(platform.data.get('options'), newerOption);
    assert.equal(platform.data.get('meta'), newerMeta);
  } finally {
    platform.restore();
    fresh();
  }
});

// ---------------------------------------------------------------- export and import

test('export text: the stored text plus a check field, FNV-1a of the text without it', () => {
  fresh();
  const store = memStore();
  Save.writeWith(store, 1, stateOf(baseSave()), 'manual');
  const stored = need(store.data.get('slot1'), 'the text of slot 1');
  const exported = need(Save.exportTextWith(store, 1, 'save'), 'the export');
  const hex = ('00000000' + hashText(stored).toString(16)).slice(-8);
  assert.equal(exported.text, stored.slice(0, -1) + ',"check":"' + hex + '"}');
  assert.equal(JSON.parse(exported.text).check, hex, 'still one JSON object');
  assert.deepEqual(Object.keys(exported), ['kind', 'text']);
  assert.equal(Save.exportTextWith(store, 0, 'save'), null, 'an empty slot has nothing to export');
  assert.equal(Save.exportTextWith(store, 1, asIf('bogus')), null);
  assert.equal(Save.exportTextWith(store, 1, 'pre'), null);
  // The exported file imports with check ok, zero repairs, and the same save.
  const result = accepted(Save.importText(exported.text));
  assert.deepEqual([result.ok, result.fixes, result.check], [true, 0, 'ok']);
  assert.equal(Save.serialize(result.save), stored);
  // An edited file: the check is bad, the data is sanitized all the same. A warning, not a rejection.
  const edited = accepted(Save.importText(exported.text.replace('"glim":340', '"glim":999999')));
  assert.deepEqual([edited.ok, edited.check, edited.save.res.glim, edited.fixes], [true, 'bad', 99999, 1]);
  // No check field (a slot text copied by hand, or the field removed): 'none'.
  assert.equal(accepted(Save.importText(stored)).check, 'none');
  // A check field that is not 8 hex digits at the very end is just an unknown key.
  for (const tail of [
    ',"check":"XYZ"}',
    ',"check":12345678}',
    ',"check":"0123456"}',
    ',"check":"012345678"}',
    ',"check":"ABCDEF01"}',
  ]) {
    const imported = accepted(Save.importText(stored.slice(0, -1) + tail), tail);
    assert.deepEqual([imported.ok, imported.check, imported.fixes], [true, 'none', 0], tail);
  }
  // The check proves nothing about who wrote the file: a forged file with a right check is still only data.
  const forged = JSON.stringify(Object.assign(baseSave(), { hero: Object.assign(baseSave().hero, { level: 99 }) }));
  const forgedHex = ('00000000' + hashText(forged).toString(16)).slice(-8);
  const forgedImport = accepted(Save.importText(forged.slice(0, -1) + ',"check":"' + forgedHex + '"}'));
  assert.deepEqual([forgedImport.check, forgedImport.save.hero.level], ['ok', 15]);
});

test('import: the 262,144 cap, every reason, and what gets written is serialize(result.save)', () => {
  fresh();
  const good = GOOD;
  assert.equal(Save.importText(good + ' '.repeat(262144 - good.length)).ok, true, 'exactly at the cap');
  assert.deepEqual(Save.importText(good + ' '.repeat(262145 - good.length)), { ok: false, reason: 'too_big' });
  assert.deepEqual(Save.importText('{"a":' + '"x"'.repeat(1) + '}'), { ok: false, reason: 'not_save' });
  assert.deepEqual(Save.importText('nope'), { ok: false, reason: 'not_json' });
  assert.deepEqual(Save.importText(JSON.stringify(Object.assign(baseSave(), { v: 2 }))), {
    ok: false,
    reason: 'newer_version',
    build: '0.1.0+test',
  });
  assert.deepEqual(Save.importText(JSON.stringify(Object.assign(baseSave(), { hero: 1 }))), {
    ok: false,
    reason: 'corrupt',
  });
  // A file between the slot cap and the import cap may load if what it holds is small once sanitized.
  const padded = Save.importText(good + ' '.repeat(100000));
  assert.equal(padded.ok, true);
  // The write: never the file's own text.
  const messy = JSON.stringify(
    Object.assign(baseSave(), { junk: 'x'.repeat(1000), flags: ['zz.bad', 'met_maren'] }),
    null,
    3,
  );
  const result = accepted(Save.importText(messy));
  const store = memStore();
  assert.deepEqual(Save.importWriteWith(store, 2, result.save), { ok: true });
  assert.equal(store.data.get('slot2'), Save.serialize(result.save));
  assert.ok(
    !need(store.data.get('slot2'), 'slot 3').includes('junk') &&
      !need(store.data.get('slot2'), 'slot 3').includes('zz.bad') &&
      !need(store.data.get('slot2'), 'slot 3').includes('check'),
  );
  assert.equal(
    accepted(Save.parse(need(store.data.get('slot2'), 'slot 3'))).fixes,
    0,
    'what import stores needs no repair',
  );
  // Import over a used slot keeps the replaced game as the backup, like any write.
  const usedStore = memStore();
  Save.writeWith(usedStore, 0, stateOf(otherSave()), 'auto');
  const old = usedStore.data.get('slot0');
  assert.deepEqual(Save.importWriteWith(usedStore, 0, result.save), { ok: true });
  assert.equal(usedStore.data.get('slot0.bak'), old);
  // Import of something that is not a sanitized save is refused by the pre-write check.
  for (const bad of [null, 7, {}, { hero: {} }, Object.assign(baseSave(), { hubVisits: -1 })]) {
    assert.equal(Save.importWriteWith(memStore(), 0, asIf(bad)).ok, false);
  }
  assert.deepEqual(Save.importWriteWith(memStore(), 3, result.save), { ok: false, reason: 'corrupt' });
});

test('Save.exportSlot and Save.importSlot through the platform seam', () => {
  fresh();
  const platform = fakePlatform();
  try {
    const live = { game: stateOf(baseSave()) };
    /** @type {ImportQuestion[]} */
    const asks = [];
    let answer = true;
    Save.configure({
      // A test stand-in until the first load: its game has no slot (Save.toState gives none), where the real game
      // layer's always has one, so it passes as a GameState through unknown; Save takes it as the game of no slot.
      getState: () => /** @type {GameState} */ (/** @type {unknown} */ (live.game)),
      setState: (state) => {
        live.game = state;
      },
      confirmImport: (info, reply) => {
        asks.push(info);
        reply(answer);
      },
    });
    Save.init();
    assert.equal(Save.exportSlot(0), false, 'nothing to export from an empty slot');
    assert.deepEqual(platform.downloads, /** @type {FakePlatform['downloads']} */ ([]));
    Save.write(0, 'manual');
    assert.equal(Save.lastExport(0), 0);
    clock.now += 5000;
    assert.equal(Save.exportSlot(0), true);
    assert.equal(platform.downloads.length, 1);
    assert.deepEqual(
      [platform.downloads[0].kind, platform.downloads[0].slot],
      ['save', 0],
      'the platform is given a kind and a slot, never a file name',
    );
    assert.equal(accepted(Save.importText(platform.downloads[0].text)).check, 'ok');
    assert.equal(Save.lastExport(0), clock.now);
    assert.deepEqual(
      JSON.parse(need(platform.data.get('meta'), 'the stored meta')).exported,
      [clock.now, 0, 0],
      'export times are numbers in the meta record',
    );
    assert.deepEqual(
      JSON.parse(need(platform.data.get('meta'), 'the stored meta')).played,
      [Math.floor(Number(need(Save.summaries()[0], 'slot 1').playTime)), 0, 0],
      'and the play time of the exported game',
    );
    assert.equal(Save.lastExportPlay(0), Math.floor(Number(need(Save.summaries()[0], 'slot 1').playTime)));
    assert.equal(Save.lastExportPlay(1), 0, 'no export: 0');
    assert.equal(Save.lastExport(3), 0);
    // A download the browser refused is not recorded as an export.
    platform.saveOk = false;
    clock.now += 5000;
    assert.equal(Save.exportSlot(0), false);
    assert.equal(Save.lastExport(0), clock.now - 5000);
    platform.saveOk = true;
    // A damaged slot exports both raw texts as kind 'damaged', and that is not counted as a backup.
    platform.data.set('slot1', 'garbage one');
    platform.data.set('slot1.bak', 'garbage two');
    assert.equal(Save.exportSlot(1), false);
    assert.equal(Save.exportSlot(1, 'damaged'), true);
    const damaged = platform.downloads[platform.downloads.length - 1];
    assert.deepEqual([damaged.kind, damaged.slot], ['damaged', 1]);
    assert.ok(damaged.text.includes('garbage one') && damaged.text.includes('garbage two'));
    assert.equal(Save.lastExport(1), 0);
    for (const bad of [3, -1, '0', null]) assert.equal(Save.exportSlot(asIf(bad)), false);

    // Import: picker -> parse -> confirm -> write.
    const exported = platform.downloads[0].text;
    /** @type {(slot: number, pickedText: string | null, why: string) => ImportAnswer | string} */
    const run = (slot, pickedText, why) => {
      /** @type {ImportAnswer | string} */
      let out = 'no answer';
      Save.importSlot(slot, (result) => {
        out = result;
      });
      if (platform.picked) {
        const done = platform.picked.done;
        platform.picked = null;
        done(pickedText, why);
      }
      return out;
    };
    assert.deepEqual(run(3, exported, 'ok'), { ok: false, reason: 'corrupt' });
    Save.importSlot(2, () => {});
    assert.equal(need(platform.picked, 'the picker').max, 262144, 'the picker is given the import cap');
    platform.picked = null;
    assert.deepEqual(run(2, null, 'none'), { ok: false, reason: 'canceled' });
    assert.deepEqual(run(2, null, 'size'), { ok: false, reason: 'too_big' });
    assert.deepEqual(run(2, null, 'read'), { ok: false, reason: 'not_json' });
    assert.deepEqual(run(2, 'nope', 'ok'), { ok: false, reason: 'not_json' });
    assert.deepEqual(run(2, '{}', 'ok'), { ok: false, reason: 'not_save' });
    assert.deepEqual(run(2, JSON.stringify(Object.assign(baseSave(), { v: 4 })), 'ok'), {
      ok: false,
      reason: 'newer_version',
      build: '0.1.0+test',
    });
    assert.deepEqual(asks, /** @type {ImportQuestion[]} */ ([]), 'no confirm for a file that does not load');
    assert.equal(platform.data.has('slot2'), false);
    // The confirm step sees what will be written and what it replaces, before anything is written.
    answer = false;
    const before = platform.operations.length;
    assert.deepEqual(run(0, exported.replace('"glim":340', '"glim":-5'), 'ok'), { ok: false, reason: 'canceled' });
    assert.equal(platform.operations.length, before, 'Cancel writes nothing');
    assert.equal(asks.length, 1);
    assert.deepEqual(
      [
        asks[0].slot,
        asks[0].fixes,
        asks[0].check,
        asks[0].incoming.name,
        need(asks[0].replaces, 'what it replaces').name,
      ],
      [0, 1, 'bad', 'Pip Ashdown', 'Pip Ashdown'],
    );
    answer = true;
    assert.deepEqual(run(2, exported, 'ok'), { ok: true, fixes: 0 });
    assert.equal(asks[1].replaces, null, 'an empty slot replaces nothing');
    assert.equal(need(Save.summaries()[2], 'slot 3').name, 'Pip Ashdown');
    assert.equal(platform.data.get('slot2'), Save.serialize(accepted(Save.importText(exported)).save));
    // A locked slot refuses the import with its own reason.
    platform.data.set('slot1', JSON.stringify(Object.assign(baseSave(), { v: 9 })));
    platform.data.delete('slot1.bak');
    Save.refresh();
    assert.deepEqual(run(1, exported, 'ok'), { ok: false, reason: 'locked' });
    // With no confirm step wired, nothing is imported.
    fresh();
    Save.init();
    const errors = Log.count;
    assert.deepEqual(run(2, exported, 'ok'), { ok: false, reason: 'canceled' });
    assert.equal(Log.count, errors + 1);
    // A second answer from the picker or the confirm step does not write twice.
    fresh();
    Save.init();
    /** @type {((yes: boolean) => void) | null} */
    let reply = null,
      answers = 0;
    Save.configure({
      confirmImport: (info, respond) => {
        reply = respond;
      },
    });
    Save.importSlot(1, () => {
      answers++;
    });
    platform.data.delete('slot1');
    need(/** @type {FakePlatform['picked']} */ (platform.picked), 'the picker') // importSlot set it
      .done(exported, 'ok');
    const operationsBefore = platform.operations.length;
    need(/** @type {((yes: boolean) => void) | null} */ (reply), 'the confirm answer')(false); // the confirm step set it
    need(/** @type {((yes: boolean) => void) | null} */ (reply), 'the confirm answer')(false);
    assert.equal(platform.operations.length, operationsBefore);
    assert.equal(answers, 2, 'the caller is told each time; nothing was written');
  } finally {
    platform.restore();
    fresh();
  }
});

// ---------------------------------------------------------------- export file names

test('export file names: the accepted pattern, six names that pass and fifteen that fail', () => {
  assert.equal(
    String(EXPORT_NAME),
    String(
      /^lampfarer-slot[1-3](?:(?:-preupdate)?(?:-[0-9]{8}-[0-9]{4})?\.wick\.json|-damaged(?:-[0-9]{8}-[0-9]{4})?\.txt)$/,
    ),
  );
  const pass = [
    'lampfarer-slot1-20261217-0905.wick.json',
    'lampfarer-slot3-preupdate-20261217-0905.wick.json',
    'lampfarer-slot2-damaged-20261217-0905.txt',
    'lampfarer-slot1.wick.json',
    'lampfarer-slot2-preupdate.wick.json',
    'lampfarer-slot3-damaged.txt',
  ];
  const fail = [
    'lampfarer-slot0.wick.json',
    'lampfarer-slot4.wick.json',
    'lampfarer-slot1-damaged.wick.json',
    'lampfarer-slot1-20261217-0905.txt',
    'lampfarer-slot1-preupdate.txt',
    'lampfarer-slot1-2026121-0905.wick.json',
    'lampfarer-slot1-20261217-090.wick.json',
    'lampfarer-slot1-20261217.wick.json',
    'lampfarer-slot1.wick.json.exe',
    '../lampfarer-slot1.wick.json',
    'lampfarer-slot1-Pip Ashdown.wick.json',
    'Lampfarer-slot1.wick.json',
    'lampfarer-slot1-\u0662\u0660\u0662\u0666\u0661\u0662\u0661\u0667-0905.wick.json',
    'lampfarer-slot1.wick.json\n',
    'lampfarer-slot1-damaged-preupdate.txt',
  ];
  assert.equal(pass.length, 6);
  assert.equal(fail.length, 15);
  for (const name of pass) assert.ok(EXPORT_NAME.test(name), name);
  for (const name of fail) assert.ok(!EXPORT_NAME.test(name), JSON.stringify(name));
});

test('export file names: the builder with a broken clock, a bad slot, a bad kind, and 10,000 random times', () => {
  const time = new Date(2026, 11, 17, 9, 5).getTime();
  assert.equal(exportName('save', 0, time), 'lampfarer-slot1-20261217-0905.wick.json');
  assert.equal(exportName('pre', 1, time), 'lampfarer-slot2-preupdate-20261217-0905.wick.json');
  assert.equal(exportName('damaged', 2, time), 'lampfarer-slot3-damaged-20261217-0905.txt');
  // Hostile inputs: NaN, a negative time, year 10000, slot 3, an unknown kind.
  assert.equal(exportName('save', 0, NaN), 'lampfarer-slot1.wick.json');
  assert.equal(exportName('pre', 0, NaN), 'lampfarer-slot1-preupdate.wick.json');
  assert.equal(exportName('damaged', 0, NaN), 'lampfarer-slot1-damaged.txt');
  assert.equal(exportName('save', 1, -1), 'lampfarer-slot2.wick.json', 'a time before 2000 has no date part');
  assert.equal(exportName('save', 1, -8.64e15), 'lampfarer-slot2.wick.json');
  assert.equal(exportName('save', 2, new Date(10000, 0, 1).getTime()), 'lampfarer-slot3.wick.json');
  assert.equal(
    exportName('save', 2, new Date(9999, 11, 31, 23, 59).getTime()),
    'lampfarer-slot3-99991231-2359.wick.json',
  );
  assert.equal(exportName('save', 2, new Date(2000, 0, 1, 0, 0).getTime()), 'lampfarer-slot3-20000101-0000.wick.json');
  assert.equal(exportName('save', 2, new Date(1999, 11, 31, 23, 59).getTime()), 'lampfarer-slot3.wick.json');
  for (const badTime of [Infinity, -Infinity, 8.64e15 + 1, undefined, null, '1797500000000', {}, [time]]) {
    assert.equal(exportName('save', 0, badTime), 'lampfarer-slot1.wick.json', String(badTime));
  }
  assert.equal(exportName('save', 3, time), null);
  for (const slot of [-1, 0.5, '0', null, undefined, NaN, [0], true]) {
    assert.equal(exportName('save', slot, time), null, 'slot ' + String(slot));
  }
  for (const kind of [
    '',
    'Save',
    'save ',
    'slot',
    '../x',
    'damaged.txt',
    null,
    undefined,
    0,
    ['save'],
    { toString: () => 'save' },
  ]) {
    assert.equal(exportName(kind, 0, time), null, 'kind ' + String(kind));
  }
  const random = lcg(31337);
  let dated = 0;
  for (let i = 0; i < 10000; i++) {
    // Across far more than the valid range: before 1970, after 9999, and fractions of a millisecond.
    const ms = (random() - 0.2) * 4e14 + random();
    const kind = ['save', 'pre', 'damaged'][i % 3];
    const name = exportName(kind, i % 3, ms);
    assert.ok(name !== null && EXPORT_NAME.test(name), name + ' for ' + ms);
    assert.ok(/^[a-z0-9.-]+$/.test(name) && name.length <= 51, name);
    if (/[0-9]{8}-[0-9]{4}/.test(name)) dated++;
  }
  assert.ok(dated > 5000 && dated < 10000, 'both dated and dateless names were made: ' + dated);
});

test('export file names: nothing from a save reaches the platform call', () => {
  fresh();
  const platform = fakePlatform();
  try {
    const raw = baseSave();
    raw.hero.name = 'Robert-Tables';
    // A test stand-in: its game has no slot (Save.toState gives none), where the real game layer's always has one,
    // so it passes as a GameState through unknown; Save takes it as the game of no slot.
    Save.configure({ getState: () => /** @type {GameState} */ (/** @type {unknown} */ (stateOf(raw))) });
    Save.init();
    Save.write(0, 'manual');
    /** @type {Parameters<typeof Platform.files.saveText>[]} */
    const seen = [];
    Platform.files.saveText = function (...args) {
      seen.push(args);
      return true;
    };
    Save.exportSlot(0);
    Save.exportSlot(0, 'save');
    Save.exportSlot(0, 'damaged');
    Save.exportSlot(0, 'pre');
    Save.exportSlot(0, asIf('../../etc'));
    Save.exportSlot(0, asIf('Robert-Tables'));
    assert.equal(seen.length, 3);
    for (const args of seen) {
      assert.equal(args.length, 3, 'kind, slot, text: there is no name argument');
      assert.ok(['save', 'damaged'].includes(args[0]) && args[1] === 0 && typeof args[2] === 'string');
    }
  } finally {
    platform.restore();
    fresh();
  }
});

// ---------------------------------------------------------------- keys a save does not define

test('unknown keys: dropped on import and load, never stored or exported; only the keys of 3.22 are stored', () => {
  fresh();
  const platform = fakePlatform();
  try {
    /** @type {{ game: import('../../src/game/state.js').GameState | null }} */
    const live = { game: null };
    Save.configure({
      getState: () => live.game,
      setState: (state) => {
        live.game = state;
      },
      confirmImport: (info, reply) => reply(true),
    });
    Save.init();
    // A save with keys the format does not define, at the top, in the hero and in meta, placed in a room of a later
    // region (any registered room is a place).
    const raw = baseSave();
    raw.pos = { room: 'gd_01', spawn: 'w' };
    raw.respawn = { room: 'gd_01', spawn: 'default' };
    raw.waystones = ['gd_01', 'hg_01', 'tw_01'];
    Object.assign(raw, { entitled: true });
    Object.assign(raw, { fullGame: true });
    Object.assign(raw.hero, { entitled: true });
    Object.assign(raw.meta, { fullGame: true });
    Object.assign(raw, { entitlement: { fullGame: true } });
    const result = accepted(Save.importText(JSON.stringify(raw)));
    assert.deepEqual([result.ok, result.fixes], [true, 0], 'unknown keys are ignored; the place is a registered room');
    assert.deepEqual(result.save.pos, { room: 'gd_01', spawn: 'w' }, 'the place is kept');
    platform.data.set('slot0', JSON.stringify(raw));
    assert.equal(Save.load(0).ok, true);
    Object.assign(need(live.game, 'the game in play'), { entitled: true });
    Object.assign(need(live.game, 'the game in play'), { fullGame: true });
    Object.assign(need(live.game, 'the game in play').hero, { fullGame: true });
    Save.write(0, 'manual');
    Save.write(0, 'auto');
    Save.exportSlot(0);
    Save.exportSlot(0, 'damaged');
    Options.set('music', 0.4);
    Save.importSlot(1, () => {});
    need(platform.picked, 'the picker').done(platform.downloads[0].text, 'ok');
    Save.erase(1);
    Save.recover(1);
    Save.summaries();
    Save.continueSlot();
    const everything = [...platform.data.entries()]
      .map(([key, value]) => key + '=' + value)
      .concat(platform.downloads.map((download) => download.text))
      .join('\n');
    for (const key of ['entitled', 'fullGame', 'entitlement']) {
      assert.ok(!everything.includes('"' + key + '"'), 'the unknown key "' + key + '" is in a stored or exported text');
    }
    assert.deepEqual(
      [...platform.data.keys()].sort(),
      ['meta', 'options', 'slot0', 'slot0.bak', 'slot1', 'slot1.bak'].filter((key) => platform.data.has(key)),
      'only the keys of 3.22 are ever stored',
    );
    for (const key of platform.data.keys()) assert.match(key, /^(slot[0-2](\.bak|\.pre)?|options|meta)$/);
    // The state the game gets back has no such field either.
    const state = Save.toState(result.save);
    assert.deepEqual(Object.keys(state).sort(), [
      'codex',
      'difficulty',
      'flags',
      'gear',
      'hero',
      'hubVisits',
      'kindlings',
      'meta',
      'moths',
      'pos',
      'quests',
      'relics',
      'res',
      'respawn',
      'ring',
      'rngSeed',
      'rooms',
      'tally',
      'v',
      'waystones',
    ]);
  } finally {
    platform.restore();
    fresh();
  }
  // The save module reaches storage only through Platform, and parses JSON in three places only.
  const src = fs
    .readFileSync(path.join(FIXTURES, '../../../src/game/save.js'), 'utf8')
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n');
  assert.ok(
    !/localStorage|sessionStorage|indexedDB|document\.|window\./.test(src),
    'src/game/save.js reaches storage only through Platform',
  );
  assert.equal(
    (src.match(/JSON\.parse\(/g) || []).length,
    3,
    'JSON.parse is called in three places (slot or import text, options, meta), each inside try',
  );
  assert.ok(PARSE_REASONS.length === 5);
});

// ---------------------------------------------------------------- names are trimmed before New Game takes them

test('State.newGame trims a name before it accepts it, so the save never has to repair hero.name', () => {
  const cases = [
    ['Bob ', 'Bob'],
    [' Bob', 'Bob'],
    [' ', Save.DEFAULT_NAME],
    ['A  B', 'A  B'],
    ['-', '-'],
    ['Abcdefghijklmn', 'Abcdefghijklmn'],
    [' Abcdefghijklmn ', 'Abcdefghijklmn'],
    ['Abcdefghijklmno', Save.DEFAULT_NAME],
    ['\tBob\n', 'Bob'],
    ['', Save.DEFAULT_NAME],
    [' '.repeat(65), Save.DEFAULT_NAME],
  ];
  try {
    for (const [name, want] of cases) {
      State.newGame({ name });
      assert.equal(Game.hero.name, want, JSON.stringify(name));
      const result = Save.parse(Save.serialize(Game));
      assert.equal(result.ok, true, JSON.stringify(name));
      assert.ok(
        result.fixed.indexOf('hero.name') < 0,
        JSON.stringify(name) + ' needs no repair of hero.name: ' + result.fixed.join(', '),
      );
      assert.equal(result.save.hero.name, want);
    }
    // What the fault was: a name with a space at an end, put straight into the state, is one the pre-write check refuses.
    Game.hero.name = 'Bob ';
    assert.ok(accepted(Save.parse(Save.serialize(Game))).fixed.indexOf('hero.name') >= 0);
  } finally {
    State.active = false;
  }
});

// ---------------------------------------------------------------- the game in play as an export

test("Save.exportSlot(slot, 'live'): the game in play with its check line, for when the last save was refused", () => {
  fresh();
  const platform = fakePlatform();
  try {
    let live = Object.assign(stateOf(baseSave()), { slot: 0 }); // the game in play, in slot 0 (Game.slot)
    /** @type {ImportQuestion[]} */
    const asks = [];
    Save.configure({
      getState: () => live,
      setState: (state) => {
        live = state;
      },
      confirmImport: (info, reply) => {
        asks.push(info);
        reply(true);
      },
    });
    Save.init();
    const last = () => platform.downloads[platform.downloads.length - 1];
    /** @type {(slot: number, text: string) => ImportAnswer | string} */
    const run = (slot, text) => {
      /** @type {ImportAnswer | string} */
      let out = 'no answer';
      Save.importSlot(slot, (result) => {
        out = result;
      });
      const done = need(platform.picked, 'the picker').done;
      platform.picked = null;
      done(text, 'ok');
      return out;
    };
    assert.equal(Save.write(0, 'manual'), true);
    const storedGlim = live.res.glim;
    // The game goes on, and then a save is refused: the slot's backup key holds a newer-version text.
    live.res.glim += 77;
    live.tally.time += 60;
    live.tally.kills += 3;
    platform.data.set('slot0.bak', NEWER_TEXT);
    Save.refresh();
    assert.equal(Save.write(0, 'auto'), false);
    assert.equal(Save.unsaved, true);
    clock.now += 5000;
    // 'save' still gives the stored copy, which is the older game.
    assert.equal(Save.exportSlot(0, 'save'), true);
    assert.equal(accepted(Save.importText(last().text)).save.res.glim, storedGlim);
    // 'live' gives the game as it is now.
    clock.now += 5000;
    const before = platform.operations.length;
    assert.equal(Save.exportSlot(0, 'live'), true);
    assert.deepEqual(
      [last().kind, last().slot],
      ['save', 0],
      'the platform is given a kind and a slot, never a file name',
    );
    const text = last().text;
    assert.match(text, /,"check":"[0-9a-f]{8}"\}$/, 'the check line is there');
    const result = accepted(Save.importText(text));
    assert.deepEqual(
      [result.ok, result.check, result.fixes, result.v],
      [true, 'ok', 0, 1],
      'it reads as a whole, unchanged, current save',
    );
    assert.deepEqual(
      [result.save.res.glim, result.save.tally.kills, result.save.hero.name],
      [storedGlim + 77, live.tally.kills, live.hero.name],
    );
    assert.deepEqual(result.save.meta, { savedAt: clock.now, kind: 'manual', build: result.save.meta.build });
    assert.equal(
      text.replace(/,"check":"[0-9a-f]{8}"\}$/, '}'),
      Save.serialize(result.save),
      'apart from the check line it is the text the write path would store',
    );
    assert.equal(Save.lastExport(0), clock.now, 'it counts as an export of the slot');
    assert.equal(Save.lastExportPlay(0), Math.floor(live.tally.time), 'with the play time of the game in play');
    assert.deepEqual(
      platform.operations.slice(before).filter((operation) => !/meta/.test(operation)),
      [],
      'nothing but the export time is written to storage',
    );
    assert.equal(platform.data.get('slot0.bak'), NEWER_TEXT, 'the slot is as it was');
    assert.equal(Save.unsaved, true, 'an export is not a save');
    // The file imports cleanly into another slot, and its check is seen as good before anything is written.
    assert.deepEqual(run(2, text), { ok: true, fixes: 0 });
    assert.deepEqual([asks[0].check, asks[0].fixes, asks[0].incoming.name], ['ok', 0, live.hero.name]);
    assert.equal(platform.data.get('slot2'), Save.serialize(result.save));
    assert.equal(accepted(Save.loadWith(Platform.storage, 2)).save.res.glim, storedGlim + 77);
    // A changed copy of the file is told apart by the same check line.
    assert.equal(accepted(Save.importText(text.replace('"glim":' + (storedGlim + 77), '"glim":99999'))).check, 'bad');

    // A game the pre-write check refuses (an untrimmed name) still exports, repaired, so the file imports with no repair.
    const name = live.hero.name;
    live.hero.name = ' ' + name + ' ';
    live.tally.kills = 5e6;
    live.hero.hp = 1e9;
    assert.equal(Save.write(0, 'auto'), false);
    assert.equal(Save.exportSlot(0, 'live'), true);
    const fixedUp = accepted(Save.importText(last().text));
    assert.deepEqual([fixedUp.ok, fixedUp.check, fixedUp.fixes], [true, 'ok', 0]);
    assert.deepEqual([fixedUp.save.hero.name, fixedUp.save.tally.kills], [name, Save.LIMITS.kills]);
    assert.equal(live.hero.name, ' ' + name + ' ', 'the state itself is not touched by an export');
    live.hero.name = name;
    live.tally.kills = 9;
    live.hero.hp = 1;

    // It works for a slot that holds nothing yet (a new game whose first save was refused).
    assert.equal(platform.data.has('slot1'), false);
    assert.equal(Save.exportSlot(1, 'live'), true);
    assert.equal(last().slot, 1);
    assert.equal(platform.data.has('slot1'), false);
    // What it refuses: a bad slot, a download the browser refused, no game, a state that is no save, a text over the import cap.
    const downloads = platform.downloads.length;
    for (const bad of [3, -1, '0', null, undefined, 1.5]) {
      assert.equal(Save.exportSlot(asIf(bad), 'live'), false, String(bad));
    }
    assert.equal(platform.downloads.length, downloads);
    platform.saveOk = false;
    clock.now += 5000;
    assert.equal(Save.exportSlot(0, 'live'), false);
    assert.equal(Save.lastExport(0), clock.now - 5000, 'a refused download is not recorded as an export');
    platform.saveOk = true;
    const keep = live;
    for (const none of [null, undefined, 'state', 7, [], {}, { hero: { cls: 'nobody' } }]) {
      live = asIf(none);
      assert.equal(Save.exportSlot(0, 'live'), false, JSON.stringify(none));
    }
    live = keep;
    /** @type {string[]} */
    const many = [],
      known = Save.knownFlags();
    for (let i = 0; i < 9000; i++) many.push('zz_kernel_big_flag_number_' + String(i).padStart(5, '0'));
    Save.configure({ flagNames: () => known.concat(many) });
    for (const flag of many) live.flags.add(flag);
    assert.ok(Save.serialize(live).length > Save.MAX_IMPORT);
    assert.equal(Save.exportSlot(0, 'live'), false, 'a text Import could never take is not handed out');
    for (const flag of many.slice(3000)) live.flags.delete(flag);
    assert.ok(Save.serialize(live).length > Save.MAX_TEXT && Save.serialize(live).length < Save.MAX_IMPORT);
    assert.equal(
      Save.exportSlot(0, 'live'),
      true,
      'a game too big for a slot (the save was refused as too_big) can still be exported',
    );
    assert.equal(accepted(Save.importText(last().text)).check, 'ok');
    // With no game layer wired there is no game in play.
    fresh();
    Save.init();
    assert.equal(Save.exportSlot(0, 'live'), false);
    assert.equal(need(Save.liveTextWith(stateOf(baseSave())), 'the live text').kind, 'save');
    assert.equal(Save.liveTextWith(null), null);
  } finally {
    platform.restore();
    fresh();
  }
});

// save.js may not import the game layer (ARCHITECTURE: it imports nothing from src/game), so until Save.configure wires
// src/game/stats.js in it uses stand-ins of the XP curve, the class start attributes and the maxima. They must say what
// stats.js says, for every class and level, or a save repaired before the wiring would differ from one repaired after.
test('the stand-ins in save.js agree with src/game/stats.js over every class, level, gear, heart, boon and talent', () => {
  fresh();
  /** @type {Record<string, { mods: Record<string, number> }>} the talents setupContent registers, as stats.js reads them */
  const talents = { gw_3a: { mods: { maxHp: 20 } }, gw_6a: { mods: { maxAether: 15 } } };
  let compared = 0;
  for (const heroClass of Const.CLASS_IDS) {
    const start = CLASS_BASE[heroClass].attributes;
    for (let level = 1; level <= 15; level++) {
      for (const [mantle, lantern, hearts, boon] of /** @type {const} */ ([
        [1, 1, 0, 'fleetfoot'],
        [3, 2, 2, 'kindled_heart'],
        [5, 5, 6, 'deadeye'],
      ])) {
        const raw = baseSave();
        raw.hero.cls = heroClass;
        raw.hero.level = level;
        raw.hero.xp = 1e9; // clamped to the curve's need - 1
        raw.hero.attrs = { might: 0, vigor: 0, swift: 0, focus: 0, luck: 0 }; // below the start: each takes its start
        raw.hero.points = 0;
        raw.hero.talents = ['gw_3a', 'gw_6a']; // kept for the Gladewatch at levels 3 and 6 and up
        raw.hero.hearts = hearts;
        raw.hero.boon = boon;
        raw.hero.hp = 1e9; // above the maximum: set to it
        raw.hero.aether = 1e9;
        raw.gear.mantle = mantle;
        raw.gear.lantern = lantern;
        const { save } = sanitized(raw);
        const what = heroClass + ' level ' + level + ' mantle ' + mantle + ' lantern ' + lantern + ' ' + boon;
        const toNext = xpToNext(level);
        assert.equal(save.hero.xp, toNext > 0 ? toNext - 1 : 0, what + ': xp');
        assert.deepEqual(save.hero.attrs, { ...start }, what + ': start attributes');
        const stats = computeStats(save.hero, save.gear, save.relics, talents);
        assert.equal(save.hero.hp, stats.maxHp, what + ': maxHp');
        assert.equal(save.hero.aether, stats.maxAether, what + ': maxAether');
        compared++;
      }
    }
  }
  assert.equal(compared, 3 * 15 * 3);
});
