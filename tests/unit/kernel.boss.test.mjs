// The boss runner with the save module wired. ARCHITECTURE 3.18, 5.3. The boss is a stand-in defined here
// under a listed boss kind; no content file is loaded.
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

const { Registry, defineRoom, defineBoss, defineObject, defineCodex } = await import('../../src/core/registry.js');
const { Log } = await import('../../src/core/errors.js');
const { Events } = await import('../../src/core/events.js');
const { Platform } = await import('../../src/core/platform/platform.js');
const { Scenes } = await import('../../src/core/scenes.js');
const { Time } = await import('../../src/core/clock.js');
const { Cue } = await import('../../src/core/cue.js');
const { Game, State } = await import('../../src/game/state.js');
const { Flags } = await import('../../src/game/flags.js');
const { Boss } = await import('../../src/game/boss.js');
const { Combat } = await import('../../src/game/combat.js');
const { Play } = await import('../../src/game/play.js');
const { Hero } = await import('../../src/game/hero/hero.js');
const { Save } = await import('../../src/game/save.js');
const { installSave } = await import('../../src/game/savewire.js');

Log.quiet = true;
Play.headless = true;
Platform.window.onHidden = () => {};
Platform.window.warnOnClose = () => {};
const WALL = '#'.repeat(24);
const layout = [WALL];
for (let y = 1; y <= 12; y++) layout.push('#' + '.'.repeat(22) + '#');
layout.push(WALL);
/**
 * A room of the test content.
 * @type {(id: string, objects: import('../../src/world/puzzle-core.js').ObjectSpec[]) =>
 *   import('../../src/world/puzzle-core.js').RoomDefinition}
 */
const room = (id, objects) => ({
  id,
  name: id,
  region: 'hearthglade',
  w: 24,
  h: 14,
  layout,
  objects,
  spawns: { default: [4, 6] },
  props: {},
  hints: [],
  onEnter: null,
});
if (!Registry.has('object', 'boss')) defineObject('boss', {});
defineRoom(room('hg_01', []));
defineRoom(room('zz_kernel_arena', [{ type: 'boss', kind: 'briarmother', x: 16, y: 6 }]));
{
  // a wall across at column 12: stone in rows 1 to 6, brambles in rows 7 to 12 (the motes test)
  const rows = [WALL];
  for (let y = 1; y <= 12; y++) rows.push('#' + '.'.repeat(11) + (y <= 6 ? '#' : '%') + '.'.repeat(10) + '#');
  rows.push(WALL);
  defineRoom({
    id: 'zz_kernel_split',
    name: 'zz_kernel_split',
    region: 'hearthglade',
    w: 24,
    h: 14,
    layout: rows,
    objects: [],
    spawns: { default: [4, 6] },
    props: {},
    hints: [],
    onEnter: null,
  });
}
defineBoss('briarmother', { bars: [60], r: 30, move: 'fixed', contact: false, update() {}, draw() {} });
// An entry the boss's defeat writes into the journal, as cx_orla is for the Briarmother.
defineCodex({
  cx_zz_kernel_boss: {
    group: 'foes',
    title: 'Fallen',
    body: 'Written when the boss falls.',
    unlock: 'flag:boss.briarmother.dead',
  },
});
installSave();
Scenes.define('title', {});
Scenes.define('play', {}); // the two scenes src/main.js defines
const errors = () => Log.errors.filter((error) => error.type !== 'log.warn').map((error) => error.msg);

test('boss: the autosave after a boss dies is accepted, holds the hero as they stand, and loads', () => {
  State.newGame({ seed: 3 });
  Game.pos.room = 'zz_kernel_arena';
  Game.pos.spawn = 'default';
  assert.equal(Play.start(), true);
  const boss = Boss.active && Boss.active.entity;
  assert.ok(boss, 'the boss is in the room');
  for (let i = 0; i < 5; i++) Play.simulate();
  // The hero has been hurt during the fight; nothing has copied that into the state yet.
  assert.ok(Hero.e);
  const hurt = Math.round(Hero.e.maxHp / 2);
  Hero.e.hp = hurt;
  let live = -1; // the hero's health at the moment of the save (the boss's XP may have raised a level, which heals)
  /** @type {string[]} */
  const kinds = [];
  const off = [
    Events.on('save:done', (payload) => {
      kinds.push('done:' + (payload && payload.kind));
      assert.ok(Hero.e);
      live = Math.round(Hero.e.hp);
    }),
    Events.on('save:fail', (payload) => kinds.push('fail:' + (payload && payload.reason))),
  ];
  Combat.damage(boss, 1e6);
  for (let i = 0; i < 400 && (Boss.active || !Flags.get('boss.briarmother.dead')); i++) Play.simulate();
  off.forEach((unsubscribe) => unsubscribe());
  assert.equal(Flags.get('boss.briarmother.dead'), true, 'the boss is dead');
  assert.ok(kinds.indexOf('done:auto') >= 0, 'the autosave was written: ' + kinds.join(', '));
  assert.equal(kinds.filter((kind) => kind.startsWith('fail')).length, 0, 'and none was refused: ' + kinds.join(', '));
  assert.equal(Save.health, 'ok');
  // Load it back: the flag and the health the hero had when the boss fell.
  Play.quitToTitle();
  State.newGame({ seed: 4, slot: 1 });
  const loaded = Save.load(0);
  assert.equal(loaded && loaded.ok, true, 'the save loads');
  assert.equal(Flags.get('boss.briarmother.dead'), true);
  assert.ok(live > 0 && live < 1e8, 'a real health: ' + live);
  assert.equal(Game.hero.hp, live, 'the save holds the health the hero had when it was written');
  assert.deepEqual(errors(), []);
});

// `boss_hit` is the sound of a hit on a boss; it was once designed and never played.
test('boss: a hit on a boss plays boss_hit, a crit keeps hit_crit, and other targets keep their own hit sounds', () => {
  State.newGame({ seed: 5, slot: 2 });
  assert.equal(Flags.get('boss.briarmother.dead'), false, 'a new game: the boss lives');
  Game.pos.room = 'zz_kernel_arena';
  Game.pos.spawn = 'default';
  assert.equal(Play.start(), true);
  const boss = Boss.active && Boss.active.entity;
  assert.ok(boss && boss.boss, 'the boss is in the room');
  for (let i = 0; i < 5; i++) Play.simulate();
  boss.asleep = false;
  boss.spawning = 0;
  boss.invuln = 0;
  /** @type {unknown[]} */
  const heard = [];
  Cue.bind('sfx', (id) => {
    heard.push(id);
  });
  try {
    assert.ok(Combat.damage(boss, 2, {}) > 0, 'the boss was hit');
    assert.deepEqual(heard, ['boss_hit']);
    heard.length = 0;
    boss.invuln = 0;
    assert.ok(Combat.damage(boss, 2, { critical: true }) > 0);
    assert.deepEqual(heard, ['hit_crit']);
    heard.length = 0;
    assert.ok(Hero.e);
    Hero.e.invuln = 0;
    for (let i = 0; i < 60; i++) Play.simulate(); // past the entry grace: nothing harms the hero in the first second in a room
    Hero.e.invuln = 0;
    assert.ok(Combat.damage(Hero.e, 3, {}) > 0, 'the hero was hit');
    assert.ok(
      heard.includes('hit_soft') && !heard.includes('boss_hit'),
      'a hit on anything else sounds as before: ' + heard.join(', '),
    );
  } finally {
    Cue.bind('sfx', null);
  }
  assert.deepEqual(errors(), []);
});

// Nothing is placed where the hero has no clear line to it. A wall
// across the arena at column 12, stone in rows 1 to 6 and brambles (a closed barrier) in rows 7 to 12: the hero's
// side is x < 12. Boss.motes drops health 2 to 4 tiles from the hero, so with the hero 1.5 tiles from the wall the
// old rule (any free floor) put motes beyond it.
test('boss: health motes land in sight of the hero, never beyond a wall or a closed barrier', async () => {
  const { TILE } = await import('../../src/core/const.js');
  const { Rng, makeRng } = await import('../../src/core/rng.js');
  const { Pathfinding } = await import('../../src/world/nav.js');
  const { Pickups } = await import('../../src/game/pickups.js');
  State.newGame({ seed: 3 });
  Game.pos.room = 'zz_kernel_split';
  Game.pos.spawn = 'default';
  assert.equal(Play.start(), true);
  const out = { x: 0, y: 0 },
    WALL_X = 12 * TILE,
    spawn = Pickups.spawn,
    game = Rng.game;
  let seen = 0,
    onHero = 0,
    oldCross = 0,
    count = 0;
  /** @type {[string, number, number][]} */
  const spots = [];
  Pickups.spawn = function (kind, x, y, amount) {
    spots.push([kind, x, y]);
    return spawn.call(Pickups, kind, x, y, amount);
  };
  try {
    for (const [tileX, tileY] of [
      [10, 3],
      [10, 9],
      [10, 6],
      [4, 6],
    ]) {
      const heroX = (tileX + 0.5) * TILE,
        heroY = (tileY + 0.5) * TILE;
      Hero.place(heroX, heroY);
      for (let seed = 1; seed <= 150; seed++) {
        // the old rule, for contrast
        if (Pathfinding.randomFloor(makeRng(seed), heroX, heroY, 2 * TILE, 4 * TILE, out) && out.x > WALL_X) oldCross++;
        Rng.game = makeRng(seed);
        spots.length = 0;
        Boss.motes(3);
        assert.equal(spots.length, 3, 'every mote lands somewhere');
        for (const [kind, x, y] of spots) {
          count++;
          assert.equal(kind, 'health');
          assert.ok(
            x < WALL_X,
            'a mote beyond the wall at ' + x + ',' + y + ' (hero ' + tileX + ',' + tileY + ', seed ' + seed + ')',
          );
          const distance = Math.hypot(x - heroX, y - heroY);
          if (distance < 1) {
            onHero++;
            continue;
          } // the fallback: the hero's own tile
          seen++;
          assert.ok(Pathfinding.lineOfSight(heroX, heroY, x, y, 'shot'), 'in sight');
          assert.ok(distance >= TILE && distance <= 5 * TILE, 'two to four tiles away, by the tile: ' + distance);
        }
        Pickups.clear();
      }
    }
  } finally {
    Pickups.spawn = spawn;
    Rng.game = game;
  }
  assert.equal(count, 4 * 150 * 3);
  assert.ok(oldCross > 50, 'the old rule crossed the wall ' + oldCross + ' times');
  assert.ok(
    seen > count * 0.95,
    'nearly every mote finds floor in sight: ' + seen + ' of ' + count + ' (' + onHero + " on the hero's tile)",
  );
  // Pathfinding.seenFloor itself: boxed in (a 1-tile cell would have no floor); here, a point with nothing in range answers false.
  assert.equal(
    Pathfinding.seenFloor(makeRng(1), 10.5 * TILE, 3.5 * TILE, 40 * TILE, 41 * TILE, out),
    false,
    'no floor that far: false',
  );
  assert.deepEqual(errors(), []);
});

test("boss: the codex entry a boss's defeat earns is unlocked before the autosave after it, so that save holds it", () => {
  State.newGame({ seed: 6 });
  Game.pos.room = 'zz_kernel_arena';
  Game.pos.spawn = 'default';
  assert.equal(Play.start(), true);
  const boss = Boss.active && Boss.active.entity;
  assert.ok(boss, 'the boss is in the room');
  for (let i = 0; i < 5; i++) Play.simulate();
  /** @type {{ held: boolean, stored: boolean }[]} */
  const saves = [];
  const off = Events.on('save:done', (payload) => {
    if (!payload || payload.kind !== 'auto' || !Flags.get('boss.briarmother.dead')) return;
    saves.push({
      held: Game.codex.has('cx_zz_kernel_boss'),
      stored: [...stored.values()].some((text) => text.includes('cx_zz_kernel_boss')),
    });
  });
  try {
    Combat.damage(boss, 1e6);
    for (let i = 0; i < 400 && saves.length === 0; i++) Play.simulate();
  } finally {
    off();
  }
  assert.ok(saves.length > 0, 'the autosave after the boss died was written');
  assert.deepEqual(saves[0], { held: true, stored: true }, 'the entry is in the game and in the save written');
  assert.deepEqual(errors(), []);
});

test("boss: pause opens during a boss's death freeze", () => {
  const device = {
    actions: Object.create(null),
    taps: Object.create(null),
    move: null,
    aim: null,
    text: [],
    releaseAt: Object.create(null),
  };
  State.newGame({ seed: 8 });
  Game.pos.room = 'zz_kernel_arena';
  Game.pos.spawn = 'default';
  assert.equal(Play.start(), true);
  const boss = Boss.active && Boss.active.entity;
  assert.ok(boss, 'the boss is in the room');
  for (let i = 0; i < 5; i++) Play.simulate();
  /** @type {string[]} */
  const screens = [];
  Cue.bind('screen', (id) => screens.push(id));
  Platform.input.virtual = device;
  try {
    Combat.damage(boss, 1e6);
    Play.step();
    assert.equal(Time.stopped, true, 'the death freezes the world');
    device.taps.pause = true;
    Play.step();
    assert.equal(Time.stopped, true, 'the press came inside the freeze');
    assert.deepEqual(screens, ['pause'], 'the pause menu was asked for at once');
  } finally {
    Cue.bind('screen', null);
    Platform.input.virtual = null;
  }
  assert.deepEqual(errors(), []);
});
