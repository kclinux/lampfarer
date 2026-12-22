// Every game New Game can make can be saved.
// The real wiring (src/game/savewire.js) over a stand-in store: whatever State.newGame accepts, and whatever play
// can then put into the state, must pass the save module's pre-write check. A game that cannot be saved is
// the fault this file exists to catch. The rooms are stand-ins defined here; no content file is loaded.
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/kernel.save.newgame.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// A stand-in for the browser's store, so a write counts as a real one (Save.write is true only for a verified persistent write).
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

const Const = await import('../../src/core/const.js');
const { defineRoom, defineTalent } = await import('../../src/core/registry.js');
const { Log } = await import('../../src/core/errors.js');
const { Events } = await import('../../src/core/events.js');
const { Platform } = await import('../../src/core/platform/platform.js');
const { Scenes } = await import('../../src/core/scenes.js');
const { Game, State } = await import('../../src/game/state.js');
const { TUNING, CLASS_BASE, computeStats } = await import('../../src/game/stats.js');
const { Progress } = await import('../../src/game/progress.js');
const { Play } = await import('../../src/game/play.js');
const { Hero } = await import('../../src/game/hero/hero.js');
const { Save } = await import('../../src/game/save.js');
const { installSave } = await import('../../src/game/savewire.js');
const { accepted, asIf, need } = await import('./save.lib.mjs');

Log.quiet = true;
Play.headless = true;
Platform.window.onHidden = () => {};
/** @type {boolean | null} */
let warned = null;
Platform.window.warnOnClose = (/** @type {boolean} */ on) => {
  warned = on;
};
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
  spawns: { default: [4, 6], east: [20, 6] },
  props: {},
  hints: [],
  onEnter: null,
});
for (const id of Const.TALENT_IDS) defineTalent(id, { mods: {} });
installSave();
Scenes.define('title', {});
Scenes.define('play', {});

const LOOK = { cloak: 8, skin: 6, hair: 8, style: 6 }; // ARCHITECTURE 5.2: 0..7 / 0..5 / 0..7 / 0..5
const SHORTEST = 'A',
  LONGEST = 'Abcdefghijklmn'; // 1 and 14 characters
/** @type {string[]} */
const fails = [];
Events.on('save:fail', (payload) => fails.push(payload && payload.reason));
const lastError = () => {
  const error = Log.errors[Log.errors.length - 1];
  return error ? error.msg : '';
};

/**
 * Starts the game the way the game does, saves it by hand, and reads the slot back the way a load does.
 * @param {string} label the case, for the messages
 * @returns {import('../../src/game/save.js').SaveData} the save the slot holds
 */
function saveAndRead(label) {
  assert.equal(Play.start(), true, label + ': play starts');
  fails.length = 0;
  const ok = Play.save('manual');
  assert.equal(ok, true, label + ': the save is written (' + fails.join(',') + ' ' + lastError() + ')');
  assert.equal(Save.unsaved, false, label);
  assert.equal(warned, false, label + ': no close warning after a good save');
  const result = Save.loadWith(Platform.storage, Game.slot);
  assert.equal(result.ok, true, label + ': the slot loads');
  assert.equal(result.fixes, 0, label + ': with no repair (' + result.fixed.join(',') + ')');
  return result.save;
}

test('a name is trimmed before it is accepted; every name New Game takes can be saved', () => {
  const cases = [
    ['Bob ', 'Bob'],
    [' Bob', 'Bob'],
    [' Bob ', 'Bob'],
    ['\tBob\n', 'Bob'],
    ['\u00a0Bob\u00a0', 'Bob'],
    ['   ' + LONGEST + '   ', LONGEST],
    [' ', 'Warden'],
    ['', 'Warden'],
    ['              ', 'Warden'],
    ['A  B', 'A  B'],
    ['-', '-'],
    [' - ', '-'],
    [SHORTEST, SHORTEST],
    [LONGEST, LONGEST],
    [LONGEST + 'o', 'Warden'],
    ['Bo\u00a0b', 'Warden'],
    ['Bob!', 'Warden'],
    ['B\u00f6b', 'Warden'],
    [' '.repeat(51) + LONGEST, 'Warden'],
    [' '.repeat(50) + LONGEST, LONGEST],
    [null, 'Warden'],
    [undefined, 'Warden'],
    [14, 'Warden'],
    [['Bob'], 'Warden'],
    [
      {
        trim() {
          return 'Bob';
        },
        length: 3,
      },
      'Warden',
    ],
  ];
  for (const [name, want] of cases) {
    State.newGame({ name: asIf(name), slot: 2 });
    assert.equal(Game.hero.name, want, JSON.stringify(name));
    const save = saveAndRead('name ' + JSON.stringify(name));
    assert.equal(save.hero.name, want);
    assert.equal(need(Save.summaries()[2], 'the summary of slot 2').name, want, 'the slot shows the name');
  }
});

test('each class with every legal look value, the shortest and the longest legal name', () => {
  let games = 0;
  for (const classId of Const.CLASS_IDS) {
    for (let cloak = 0; cloak < LOOK.cloak; cloak++) {
      for (let skin = 0; skin < LOOK.skin; skin++) {
        for (let hair = 0; hair < LOOK.hair; hair++) {
          for (let style = 0; style < LOOK.style; style++) {
            const name = games % 2 ? LONGEST : SHORTEST;
            State.newGame({ cls: classId, name, look: { cloak, skin, hair, style }, slot: games % 3 });
            assert.deepEqual(Game.hero.look, { cloak, skin, hair, style });
            const save = saveAndRead(classId + ' ' + [cloak, skin, hair, style].join('/') + ' ' + name);
            assert.deepEqual(
              [save.hero.cls, save.hero.name, save.hero.look],
              [classId, name, { cloak, skin, hair, style }],
            );
            games++;
          }
        }
      }
    }
  }
  assert.equal(games, 3 * 8 * 6 * 8 * 6);
});

test('every boon, difficulty, slot, spread of the four free points and seed New Game accepts', () => {
  const spreads = [];
  /** The attribute ids, as a hero's attributes key them. */
  const attributeIds = Const.ATTRIBUTE_IDS;
  for (const attribute of attributeIds) {
    spreads.push({ [attribute]: 4 });
    spreads.push({ [attribute]: 99 });
    for (const other of attributeIds) {
      if (attribute !== other) {
        spreads.push({ [attribute]: 3, [other]: 1 });
        spreads.push({ [attribute]: 2, [other]: 2 });
      }
    }
  }
  spreads.push(
    {},
    { might: 1, vigor: 1, swift: 1, focus: 1 },
    { might: 1, vigor: 1, swift: 1, focus: 1, luck: 1 },
    { might: -3, luck: 2.5, vigor: '2', focus: NaN, swift: Infinity },
  );
  const seeds = [0, 1, 4294967295, 4294967296, -1, 2147483648, 1.5, NaN, undefined, '7'];
  let count = 0;
  for (const classId of Const.CLASS_IDS) {
    for (const boon of Const.BOON_IDS) {
      for (const difficulty of Const.DIFFICULTIES) {
        for (const attributes of spreads) {
          const seed = seeds[count % seeds.length];
          State.newGame({
            cls: classId,
            boon,
            difficulty,
            attrs: asIf(attributes),
            seed: asIf(seed),
            slot: count % 3,
            name: count % 2 ? LONGEST : SHORTEST,
          });
          const base = CLASS_BASE[classId].attributes;
          let spent = 0;
          for (const attribute of attributeIds) {
            assert.ok(Game.hero.attrs[attribute] >= base[attribute] && Game.hero.attrs[attribute] <= 12);
            spent += Game.hero.attrs[attribute] - base[attribute];
          }
          assert.ok(spent + Game.hero.points <= 4, 'never more than the four free points');
          const save = saveAndRead([classId, boon, difficulty, JSON.stringify(attributes), String(seed)].join(' '));
          assert.deepEqual([save.hero.boon, save.difficulty, save.rngSeed], [boon, difficulty, Game.rngSeed]);
          count++;
        }
      }
    }
  }
  assert.ok(count > 2000, String(count));
});

test('options outside the legal sets fall back to legal values, and the game still saves', () => {
  let seed = 20261217;
  const random = (/** @type {number} */ range) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % range;
  };
  const junk = [
    undefined,
    null,
    -1,
    8,
    15,
    16,
    255,
    1.5,
    NaN,
    Infinity,
    '3',
    true,
    {},
    [],
    'x',
    '__proto__',
    'constructor',
    0,
    5,
    7,
  ];
  const names = [
    'Bob ',
    ' ',
    'x'.repeat(15),
    'x'.repeat(65),
    '<b>',
    'a\nb',
    'Zo\u00eb',
    '  Ada-9  ',
    '',
    7,
    null,
    {},
    'constructor',
    '__proto__',
  ];
  /** @type {(list: ReadonlyArray<unknown>) => unknown} */
  const pick = (list) => list[random(list.length)];
  for (let i = 0; i < 600; i++) {
    const choice = {
      name: pick(names),
      cls: pick([...Const.CLASS_IDS, 'mage', null, 3]),
      boon: pick([...Const.BOON_IDS, 'lucky', 0]),
      difficulty: pick([...Const.DIFFICULTIES, 'easy', 1]),
      look: pick([{ cloak: pick(junk), skin: pick(junk), hair: pick(junk), style: pick(junk) }, null, 'red', 4, []]),
      attrs: pick([
        { might: pick(junk), vigor: pick(junk), swift: pick(junk), focus: pick(junk), luck: pick(junk) },
        null,
        9,
        'all',
      ]),
      seed: pick(junk),
      slot: pick([0, 1, 2, 3, -1, '1', null, 1.5]),
    };
    State.newGame(asIf(choice));
    assert.ok(
      Game.hero.look.cloak < 8 && Game.hero.look.skin < 6 && Game.hero.look.hair < 8 && Game.hero.look.style < 6,
    );
    assert.ok(Game.slot === 0 || Game.slot === 1 || Game.slot === 2);
    saveAndRead('junk ' + i);
  }
  State.newGame();
  saveAndRead('no options at all');
  State.newGame(asIf(null));
  saveAndRead('null options');
});

/**
 * Play, as far as it can be taken: every cap of 3.14 reached through the calls the game itself makes.
 * @param {string} classId the class
 */
function maxOut(classId) {
  State.newGame({
    cls: classId,
    name: LONGEST,
    look: { cloak: 7, skin: 5, hair: 7, style: 5 },
    attrs: { luck: 4 },
    slot: 1,
  });
  assert.equal(Play.start(), true);
  Progress.addXp(1e9);
  assert.equal(Game.hero.level, TUNING.levelCap);
  for (let i = 0; i < 40; i++) for (const attribute of Const.ATTRIBUTE_IDS) Progress.spendPoint(attribute);
  for (let i = 0; i < 8; i++) {
    const choice = Progress.talentChoice();
    if (!choice) break;
    assert.equal(Progress.pickTalent(choice[i % 2]), true);
  }
  assert.equal(Game.hero.talents.length, 4);
  for (const slot of Const.GEAR_SLOTS) {
    for (let i = 0; i < 6; i++) {
      for (const id of Const.RESOURCE_IDS) Progress.addResource(id, 1e9, 'test');
      Progress.upgradeGear(slot);
    }
  }
  for (const slot of Const.GEAR_SLOTS) {
    assert.equal(Game.gear[slot], 5, slot);
  }
  for (const id of Const.RESOURCE_IDS) {
    Progress.addResource(id, 1e9, 'test');
    assert.equal(Game.res[id], TUNING.resourceCap[id]);
  }
  for (const region of Const.REGION_IDS) Progress.addKey(99, region);
  Progress.grantLoot({ heart: 99 });
  for (const id of Const.RELIC_IDS) Progress.grantRelic(id);
  for (const id of Const.KINDLING_IDS) Progress.grantKindling(id);
  for (const id of Const.MOTH_IDS) Progress.foundMoth(id);
  Progress.heal('full');
}

test('the same fault further on: a game played to every cap of 3.14 still saves', () => {
  for (const classId of Const.CLASS_IDS) {
    maxOut(classId);
    fails.length = 0;
    assert.equal(Play.save('manual'), true, classId + ': ' + fails.join(',') + ' ' + lastError());
    const result = accepted(Save.loadWith(Platform.storage, 1), classId);
    assert.deepEqual([result.ok, result.fixes], [true, 0], classId + ' ' + (result.fixed || []).join(','));
    assert.equal(
      result.save.hero.hp,
      computeStats(Game.hero, Game.gear, Game.relics, {
        get() {
          return { mods: {} };
        },
      }).maxHp,
    );
  }
});

test('the same fault further on: the counters that play only ever raises stop at the caps of 5.2 instead of stopping the save', () => {
  maxOut('gladewatch');
  // One step short of each cap: saved as it stands.
  Game.tally.time = 3599999.5;
  Game.tally.deaths = 99998;
  Game.tally.kills = 999998;
  Game.hubVisits = 999999;
  Game.ring.wins = 9998;
  Game.ring.best = 3;
  State.room('hg_01').c = 999999;
  State.room('hg_01').n = 999999;
  assert.equal(Play.save('manual'), true, lastError());
  let result = accepted(Save.loadWith(Platform.storage, 1));
  assert.deepEqual(
    [result.ok, result.fixes, result.save.tally, result.save.hubVisits, result.save.ring],
    [true, 0, { time: 3599999.5, deaths: 99998, kills: 999998 }, 999999, { best: 3, wins: 9998 }],
  );
  // Past every cap, as years of play (or a tab left open) would leave them.
  Game.tally.time = 3600000 + 5 / 60;
  Game.tally.deaths = 100000;
  Game.tally.kills = 1000001;
  Game.hubVisits = 1000003;
  Game.ring.wins = 10000;
  State.room('hg_01').c = Game.hubVisits + 1;
  State.room('hg_01').n = 1000001;
  fails.length = 0;
  assert.equal(
    Play.save('auto'),
    true,
    'a counter past its cap must not stop the save: ' + fails.join(',') + ' ' + lastError(),
  );
  result = accepted(Save.loadWith(Platform.storage, 1));
  assert.deepEqual([result.ok, result.fixes], [true, 0]);
  assert.deepEqual(
    [result.save.tally, result.save.hubVisits, result.save.ring.wins],
    [{ time: 3600000, deaths: 99999, kills: 999999 }, 1000000, 9999],
  );
  assert.deepEqual(
    [Game.tally.time, Game.tally.deaths, Game.tally.kills, Game.hubVisits, Game.ring.wins],
    [3600000, 99999, 999999, 1000000, 9999],
    'the live state holds the capped values too',
  );
  const room = result.save.rooms.find((entry) => entry.id === 'hg_01');
  assert.ok(room);
  assert.deepEqual([room.c, room.n], [1000000, 1000000]);
});

test("the same fault further on: health and aether above the hero's real maximum are saved at the maximum", () => {
  maxOut('stonewarden');
  assert.ok(Hero.e);
  const max = Hero.e.maxHp;
  Hero.e.hp = max + 37.4;
  Hero.e.aether = 1e6; // a buff, a debug grant, a rounding step: whatever raised them
  fails.length = 0;
  assert.equal(Play.save('manual'), true, fails.join(',') + ' ' + lastError());
  const result = accepted(Save.loadWith(Platform.storage, 1));
  assert.deepEqual([result.ok, result.fixes, result.save.hero.hp], [true, 0, max]);
  assert.ok(Hero.stats);
  assert.ok(result.save.hero.aether <= Hero.stats.maxAether);
  Hero.e.hp = 0.2; // dying: the save holds 1, never 0
  assert.equal(Play.save('manual'), true);
  assert.equal(accepted(Save.loadWith(Platform.storage, 1)).save.hero.hp, 1);
  for (const bad of [NaN, Infinity, -5]) {
    Hero.e.hp = bad;
    assert.equal(Play.save('manual'), true, String(bad) + ' ' + lastError());
    const heroHp = accepted(Save.loadWith(Platform.storage, 1)).save.hero.hp;
    assert.ok(heroHp >= 1 && heroHp <= max, String(bad) + ' -> ' + heroHp);
  }
});

test('a value no rule allows is still refused, and the refusal turns the close warning on', () => {
  State.newGame({ name: 'Pip', slot: 0 });
  assert.equal(Play.start(), true);
  assert.equal(Play.save('manual'), true);
  assert.equal(warned, false);
  Game.hero.name = 'Bob '; // only a bug could do this now: the save refuses it and says so
  fails.length = 0;
  assert.equal(Play.save('manual'), false);
  assert.deepEqual(fails, ['corrupt']);
  assert.equal(Save.health, 'ok', 'storage itself is fine');
  assert.equal(Save.unsaved, true);
  assert.equal(warned, true, 'the close warning is on while nothing is being saved');
  Game.hero.name = 'Bob';
  assert.equal(Play.save('manual'), true);
  assert.equal(Save.unsaved, false);
  assert.equal(warned, false, 'and off again after the next good save');
  Game.hero.name = ' Bob';
  assert.equal(Play.save('auto'), false);
  assert.equal(warned, true);
  Play.quitToTitle();
  assert.equal(warned, false, 'back at the title no game is in play, so there is nothing to warn about');
  assert.equal(Save.unsaved, true);
  State.newGame({ name: 'Pip', slot: 0 });
  assert.equal(Save.unsaved, false, 'New Game starts clean');
  assert.equal(warned, false);
  Play.quitToTitle();
});
