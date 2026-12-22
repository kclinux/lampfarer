// The world and game layers without a page. All content is defined here, with
// zz_kernel_ ids where the id is free. Every test drives the same world step the play scene runs (Play.simulate).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TILE, FIXED_STEP, MAX_PICKUPS } from '../../src/core/const.js';
import {
  Registry,
  defineRoom,
  defineEnemy,
  defineQuests,
  defineFlags,
  defineTalent,
  defineObject,
  defineCodex,
} from '../../src/core/registry.js';
import { Log } from '../../src/core/errors.js';
import { Events } from '../../src/core/events.js';
import { Time } from '../../src/core/clock.js';
import { Cue } from '../../src/core/cue.js';
import { Input } from '../../src/core/input.js';
import { Platform } from '../../src/core/platform/platform.js';
import { translate } from '../../src/core/strings.js';
import { ECONOMY } from '../../src/world/economy.js';
import { Collide } from '../../src/world/collide.js';
import { Pathfinding } from '../../src/world/nav.js';
import { Objects } from '../../src/world/objects.js';
import { BLOCKS, Tile } from '../../src/world/tiles.js';
import { computeStats, xpToNext, CLASS_BASE, TUNING, upgradeCost } from '../../src/game/stats.js';
import { Game, State } from '../../src/game/state.js';
import { Flags, Condition } from '../../src/game/flags.js';
import { Quests } from '../../src/game/quests.js';
import { Progress } from '../../src/game/progress.js';
import { Entities } from '../../src/game/entities.js';
import { Combat } from '../../src/game/combat.js';
import { Projectiles } from '../../src/game/projectiles.js';
import { Ring } from '../../src/game/ring.js';
import { Pickups } from '../../src/game/pickups.js';
import { Sprites } from '../../src/gfx/sprites.js';
import { Telegraph } from '../../src/gfx/telegraph.js';
import { Particles } from '../../src/gfx/particles.js';
import { Behavior } from '../../src/game/ai.js';
import { Play } from '../../src/game/play.js';
import { Hero } from '../../src/game/hero/hero.js';

Log.quiet = true;
Play.headless = true;
const WALL = '#'.repeat(24);
/** @typedef {Record<number, Record<number, string>>} RowEdit by row, then by column: the character put there */
/**
 * The layout of a 24 by 14 room walled all round, with some tiles changed.
 * @param {RowEdit | null} [edit] the tiles to change
 * @returns {string[]} the rows
 */
function rows(edit) {
  const out = [WALL];
  for (let y = 1; y <= 12; y++) {
    const row = ('#' + '.'.repeat(22) + '#').split('');
    const rowEdit = edit && edit[y];
    if (rowEdit) for (const index of Object.keys(rowEdit)) row[+index] = rowEdit[+index];
    out.push(row.join(''));
  }
  out.push(WALL);
  return out;
}
/**
 * A room of the test content.
 * @param {string} id the room id
 * @param {RowEdit | null} [edit] the tiles to change from a bare walled room; null: none
 * @param {Partial<import('../../src/world/puzzle-core.js').RoomDefinition>} [more] fields that take the place of the
 *   defaults
 * @returns {import('../../src/world/puzzle-core.js').RoomDefinition} the room
 */
function room(id, edit, more) {
  return Object.assign(
    {
      id,
      name: id,
      region: 'thornwood',
      w: 24,
      h: 14,
      layout: rows(edit),
      objects: [],
      spawns: { default: [2, 6] },
      props: {},
      hints: [],
      onEnter: null,
    },
    more || {},
  );
}
/** @type {string[]} */
const zoneLog = [];
defineObject('trigger', {
  zone: true,
  update(/** @type {{ inside: boolean }} */ zone) {
    if (zone.inside) zoneLog.push('in');
  },
  onEnter() {
    zoneLog.push('enter');
  },
  onLeave() {
    zoneLog.push('leave');
  },
});
defineRoom(
  room(
    'zz_kernel_t1',
    { 6: { 4: 'B', 6: 'P', 22: 'G', 23: '.' }, 7: { 22: 'G', 23: '.' }, 10: { 2: 'R' } },
    {
      objects: [
        { type: 'exit', x: 23, y: 6, w: 1, h: 2, to: 'zz_kernel_t2', spawn: 'default' },
        { type: 'trigger', x: 8, y: 9, w: 2, h: 2 },
      ],
      puzzle: { kind: 'blocks', goal: 'group:A', solvedFlag: 'zz_kernel_t1.solved', relics: [] },
      hints: ['one', 'two', 'three'],
    },
  ),
);
defineRoom(
  room(
    'zz_kernel_t2',
    { 3: { 10: 'o', 11: 'o' }, 4: { 15: 'T' } },
    {
      objects: [
        { type: 'enemy', kind: 'zz_kernel_foe', x: 12, y: 6 },
        { type: 'enemy', kind: 'zz_kernel_foe', x: 14, y: 8, group: 'K' },
        { type: 'gate', x: 20, y: 2, group: 'K' },
        { type: 'door', x: 20, y: 10, lock: 'enemies' },
      ],
    },
  ),
);
defineRoom(
  room(
    'zz_kernel_t3',
    { 6: { 0: '.' } },
    {
      objects: [
        {
          type: 'waves',
          trigger: [8, 3, 4, 6],
          group: 'W',
          waves: [
            [{ kind: 'zz_kernel_foe', x: 15, y: 5 }],
            [
              { kind: 'zz_kernel_foe', x: 16, y: 6 },
              { kind: 'zz_kernel_foe', x: 16, y: 8 },
            ],
          ],
        },
        { type: 'exit', x: 0, y: 6, w: 1, h: 1, to: 'zz_kernel_t1', spawn: 'default' },
      ],
    },
  ),
);
for (const id of ['hg_01', 'hg_ring']) defineRoom(room(id, null, { region: 'hearthglade' }));
// A room that throws while it is built: reading its props fails, as a broken definition would.
const brokenRoom = room('zz_kernel_broken');
Object.defineProperty(brokenRoom, 'props', {
  get() {
    throw new Error('a broken room');
  },
});
defineRoom(brokenRoom);
// An arena whose boss is not in this build (a partial build): bossAlive() says no fight stands here.
if (!Registry.has('object', 'boss')) defineObject('boss', {});
defineRoom(room('zz_kernel_arena', null, { objects: [{ type: 'boss', kind: 'glasswarden', x: 16, y: 6 }] }));
defineRoom(room('gd_01', null, { region: 'glimmerdeep' }));
const stub = { hp: 30, damage: 12, speed: 0, r: 13, mass: 1, move: 'walk', contact: true, update() {}, draw() {} };
defineEnemy('zz_kernel_foe', stub);
defineEnemy(
  'zz_kernel_ranger',
  Object.assign({}, stub, {
    contact: false,
    /**
     * @param {import('../../src/game/entities.js').Entity} enemy the enemy
     * @param {unknown} enemyRoom the room
     * @param {number} dt the step
     */
    update(enemy, enemyRoom, dt) {
      Behavior.keepRange(enemy, 80, 600, 70, dt);
    },
  }),
);
defineRoom(
  room('zz_kernel_t4', null, {
    objects: [
      { type: 'enemy', kind: 'zz_kernel_ranger', x: 12, y: 5 },
      { type: 'enemy', kind: 'zz_kernel_ranger', x: 14, y: 8 },
      { type: 'enemy', kind: 'zz_kernel_ranger', x: 16, y: 6 },
    ],
  }),
);
for (const tier of ECONOMY.ring.tiers) {
  for (const wave of tier.waves) {
    for (const spawn of wave) {
      if (!Registry.has('enemy', spawn.kind)) defineEnemy(spawn.kind, Object.assign({}, stub, { contact: false }));
    }
  }
}
defineFlags(['zz_kernel_met']);
// Two entries story progress unlocks, and a tablet's entry that carries a condition all the same (the story checker
// warns of one): a tablet's entry is its tablet's to unlock, never its condition's.
defineCodex({
  tab_tw_1: { group: 'thornwood', title: 'Tablet', body: 'Copied when read.', unlock: 'flag:zz_kernel_met' },
  cx_zz_kernel_met: { group: 'people', title: 'Met', body: 'Written on meeting.', unlock: 'flag:zz_kernel_met' },
  cx_zz_kernel_t1: {
    group: 'foes',
    title: 'Arrived',
    body: 'Written on arriving.',
    unlock: 'flag:visited.zz_kernel_t1',
  },
});
defineTalent('ew_3a', { mods: { damage: 0.1, maxHp: 20 }, flags: ['nova_burns'] });
defineTalent('ew_3b', { mods: { rate: 0.1 } });
defineQuests({
  q_root: {
    kind: 'main',
    order: 20,
    start: 'flag:zz_kernel_met',
    steps: [{ done: 'flag:visited.zz_kernel_t1' }, { done: 'relic:kindle', reward: { glim: 5 } }],
    reward: { glim: 60 },
  },
  b_tw_1: {
    kind: 'bounty',
    order: 110,
    start: 'flag:zz_kernel_met',
    count: { event: 'enemy:dead', match: { kind: 'zz_kernel_foe' }, target: 2 },
    reward: { glim: 40, resin: 2 },
  },
});

/**
 * Starts a new game in a room, headless, with seed 5 unless `options` says otherwise.
 * @param {string} roomId the room to start in (its default spawn)
 * @param {Parameters<typeof State.newGame>[0]} [options] options for State.newGame
 * @returns {import('../../src/world/room.js').Room} the room in play
 */
function fresh(roomId, options) {
  State.newGame(Object.assign({ seed: 5 }, options || {}));
  Game.pos.room = roomId;
  Game.pos.spawn = 'default';
  Game.respawn.room = roomId;
  Game.respawn.spawn = 'default';
  assert.equal(Play.start(), true);
  assert.ok(Play.room, 'a room is in play');
  return Play.room;
}
/** @param {number} steps how many fixed steps to simulate */
function simulate(steps) {
  for (let i = 0; i < steps; i++) Play.simulate();
}
// The entry grace (section 13: nothing harms the hero in the first second in a room) is over: the room's clock is moved past it.
const pastGrace = () => {
  Time.elapsed = TUNING.entryGrace + FIXED_STEP;
};
const placeAt = (/** @type {number} */ tileX, /** @type {number} */ tileY) =>
  Hero.place((tileX + 0.5) * TILE, (tileY + 0.5) * TILE);
/** @type {(actual: number, expected: number, msg?: string) => void} */
const near = (actual, expected, msg) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, (msg || '') + ' ' + actual + ' vs ' + expected);

test('stats: the formulas of 3.14, the class table and the XP curve', () => {
  assert.equal(xpToNext(1), 76);
  assert.equal(xpToNext(14), 40 + 30 * 14 + 6 * 196);
  assert.equal(xpToNext(15), 0);
  assert.deepEqual([CLASS_BASE.emberwright.hp, CLASS_BASE.gladewatch.hp, CLASS_BASE.stonewarden.hp], [90, 100, 130]);
  const hero = {
    cls: 'gladewatch',
    boon: 'deadeye',
    attrs: { might: 3, vigor: 2, swift: 3, focus: 1, luck: 3 },
    talents: [],
    hearts: 2,
  };
  const stats = computeStats(hero, { focus: 5, mantle: 3, greaves: 5, lantern: 3 }, { kindle: true }, null);
  assert.equal(stats.maxHp, 100 + 24 + 28 + 20);
  near(stats.moveSpeed, 180 * (1 + 0.09 + 0.08));
  near(stats.dashCd, 0.75 * (1 - 0.12 - 0.24));
  assert.equal(stats.dashCharges, 3, 'gladewatch passive and greaves 5');
  near(stats.shotDmg, 22 * (1 + 0.24 + 0.56), 'bonuses add, then multiply the base once');
  near(stats.critChance, 0.12);
  assert.equal(stats.critMult, 2);
  assert.equal(stats.kindle, true);
  const starter = computeStats(
    {
      cls: 'emberwright',
      boon: 'kindled_heart',
      attrs: CLASS_BASE.emberwright.attributes,
      talents: ['ew_3a'],
      hearts: 0,
    },
    { focus: 1, mantle: 1, greaves: 1, lantern: 1 },
    {},
    { get: (id) => Registry.get('talent', id) },
  );
  assert.equal(starter.t.nova_burns, true);
  assert.ok(starter.maxHp >= 90 + 20);
  assert.deepEqual(Object.keys(TUNING.difficulty), ['story', 'adventure', 'heroic']);
  assert.equal(upgradeCost(6), null);
  assert.deepEqual(upgradeCost(2), ECONOMY.upgrade[2]);
});

test('conditions: the grammar is parsed by hand and nothing else is accepted', () => {
  for (const valid of [
    'flag:a.b_1',
    '!flag:x',
    'relic:kindle',
    'kindlings>=2',
    'level>=12',
    'quest:q_root:done',
    'quest:b_tw_1:active',
    'flag:a & !flag:b&level>=3',
  ]) {
    assert.doesNotThrow(() => Condition.parse(valid), valid);
  }
  for (const bad of [
    'flag:',
    'flag:A',
    'relic:sword',
    'level>=',
    'level>=abc',
    'level>3',
    'quest:q_root:maybe',
    'flag:a | flag:b',
    'flag:a &',
    'x'.repeat(201),
    'constructor',
    '__proto__',
  ]) {
    assert.throws(() => Condition.parse(bad), Error, bad);
  }
  State.newGame({});
  assert.equal(Condition.test(undefined), true);
  assert.equal(Condition.test(''), true);
  assert.equal(Condition.test('flag:zz_kernel_met'), false);
  assert.equal(Condition.test('!flag:zz_kernel_met & level>=1'), true);
  assert.equal(
    Condition.test('this is not a condition'),
    false,
    'a bad condition is false, never thrown at the caller',
  );
});

test('a bad condition is logged once however often it is tested, and Condition.parse still refuses it', () => {
  State.newGame({});
  Log.clear();
  const long = 'flag:' + 'x'.repeat(200),
    bad = 'flag:zz_kernel_met | flag:zz_kernel_met',
    other = 'level>=many';
  for (let i = 0; i < 5; i++) {
    // The last three are not text, which the type forbids, as a broken data file could hold them.
    for (const condition of /** @type {string[]} */ ([long, bad, other, 7, 8, { when: 'flag:x' }])) {
      assert.equal(Condition.test(condition), false, 'a bad condition is false: ' + String(condition).slice(0, 20));
    }
  }
  const logged = (/** @type {string} */ text) => Log.errors.filter((error) => error.msg.includes(text)).length;
  assert.deepEqual(
    [logged('longer than 200'), logged('"' + bad + '"'), logged('"' + other + '"'), logged('must be text')],
    [1, 1, 1, 2],
    'once for each bad text, and once for each type of value that is not text (a number, an object)',
  );
  assert.equal(Log.errors.length, 5, 'nothing else was logged');
  for (const condition of [long, bad, other]) {
    assert.throws(() => Condition.parse(condition), Error, 'still refused: ' + condition);
  }
});

test('flags: only declared and automatic names are known; an unknown one is a logged error', () => {
  State.newGame({});
  for (const name of [
    'zz_kernel_met',
    'visited.zz_kernel_t1',
    'zz_kernel_t1.solved',
    'zz_kernel_t1.cleared',
    'zz_kernel_t2.gate.20.2',
    'zz_kernel_t3.waves.0.0',
    'has.kindle',
    'kindlings.2',
    'boss.colossus.dead',
    'ring.tier3',
    'gear.upgraded',
    'moths.9',
  ]) {
    assert.equal(Flags.known(name), true, name);
  }
  for (const name of [
    'nope',
    'zz_kernel_t1.chest.3.4',
    'zz_kernel_t1.block.4.6',
    'zz_kernel_t1.anything',
    'visited.nowhere',
    'boss.colossus.gone',
    'cs.cs_nope',
    'Bad.Name',
    'a'.repeat(49),
    '__proto__',
  ]) {
    assert.equal(Flags.known(name), false, name);
  }
  const before = Log.count;
  assert.equal(Flags.set('nope'), false);
  assert.equal(Flags.get('nope'), false);
  assert.ok(Log.count > before);
  // the set is listed out (5.2), and it is the list the save module is given
  const names = Flags.names();
  assert.equal(new Set(names).size, names.length);
  for (const name of names) assert.equal(Flags.known(name), true, name);
  assert.ok(names.includes('zz_kernel_t2.door.20.10') && !names.includes('zz_kernel_t2.enemy.12.6'));
  const liveRoom = fresh('zz_kernel_t2');
  assert.ok(liveRoom);
  for (const object of liveRoom.objects) {
    assert.equal(
      Flags.objectKey(liveRoom.id, object.params),
      object.key,
      'flags.js and room.js give an object the same key',
    );
  }
  State.newGame({});
  let told = 0;
  const off = Events.on('flag:set', () => told++);
  assert.equal(Flags.set('zz_kernel_met'), true);
  assert.equal(Flags.set('zz_kernel_met'), false);
  off();
  assert.equal(told, 1);
});

test('room: collision by movement mode, wall slide, ray, sight and paths', () => {
  const liveRoom = fresh('zz_kernel_t2');
  assert.ok(liveRoom);
  assert.equal(liveRoom.tileAt(-1, 0), Tile.VOID);
  assert.equal(liveRoom.tileAt(10, 3), Tile.PIT);
  assert.equal(Collide.blocked(10, 3, 'walk'), true);
  assert.equal(Collide.blocked(10, 3, 'fly'), false);
  assert.equal(Collide.blocked(10, 3, 'shot'), false);
  assert.equal(Collide.blocked(15, 4, 'fly'), true, 'a pillar stops flyers');
  assert.equal(Collide.blocked(15, 4, 'shot'), true);
  assert.equal(Collide.blocked(0, 0, 'ghost'), false);
  assert.equal(Collide.blocked(-1, 0, 'ghost'), true, 'ghosts stop at the room edge only');
  assert.equal(Collide.blocked(20, 2, 'walk'), true, 'a closed gate is solid');
  assert.equal(liveRoom.objectAt(20, 2)?.type, 'gate');
  assert.equal(BLOCKS.walk[Tile.ICE], 0);
  const mover = { x: 60, y: 60, r: 12, move: 'walk' };
  const hit = Collide.move(mover, -100, 30);
  assert.ok(hit !== 0, 'the wall was reported');
  assert.ok(mover.x >= 40 + 12 - 0.5 && mover.x < 40 + 14, 'stopped at the wall: ' + mover.x);
  near(mover.y, 90, 'kept moving along it');
  assert.equal(Collide.circleFree(mover.x, mover.y, mover.r, 'walk'), true);
  /** @type {Record<string, unknown>} */
  const out = {};
  assert.equal(Collide.raycast(100, 100, 100, -200, 'shot', out), true);
  assert.equal(out.tileY, 0);
  assert.equal(Pathfinding.lineOfSight(100, 100, 300, 100), true);
  assert.equal(Pathfinding.lineOfSight(500, 180, 780, 180), false, 'the pillar blocks sight');
  const path = new Int16Array(400);
  const pathLength = Pathfinding.path(100, 260, 20.5 * TILE, 6.5 * TILE, 'walk', path);
  assert.equal(pathLength, 18, 'a straight run of 18 tiles');
  assert.deepEqual([path[(pathLength - 1) * 2], path[(pathLength - 1) * 2 + 1]], [20, 6]);
  assert.equal(Pathfinding.path(100, 260, 10.5 * TILE, 3.5 * TILE, 'walk', path), 0, 'no path into a pit');
  assert.equal(Pathfinding.reachable(21, 11), true);
  assert.equal(Pathfinding.reachable(10, 3), false);
});

test('push: 0.3 s of walking into a block, the gate opens when it arrives, solved is saved; reset keeps solved', () => {
  const liveRoom = fresh('zz_kernel_t1');
  /** @type {string[]} */
  const seen = [];
  const offsets = /** @type {const} */ (['pz:gate', 'room:solved', 'room:reset']).map((type) =>
    Events.on(type, () => seen.push(type)),
  );
  assert.ok(liveRoom);
  const block = liveRoom.byType('block')[0];
  placeAt(3, 6);
  assert.ok(Hero.e);
  Hero.e.x = 4 * TILE - Hero.e.r - 1;
  simulate(1); // pressed against the block's west side
  let pushed = 0;
  for (let i = 0; i < 17; i++) pushed += liveRoom.pushCheck(Hero.e, 1, 0, FIXED_STEP) ? 1 : 0;
  assert.equal(pushed, 0, 'not before 0.3 s');
  for (let i = 0; i < 3; i++) pushed += liveRoom.pushCheck(Hero.e, 1, 0, FIXED_STEP) ? 1 : 0;
  assert.equal(pushed, 1);
  assert.ok(block.record);
  assert.deepEqual([block.record.x, block.tileX], [5, 5]);
  assert.equal(Collide.blocked(4, 6, 'walk'), true, 'the tile it is still drawn on stays solid');
  simulate(20);
  assert.equal(Collide.blocked(4, 6, 'walk'), false);
  near(block.x, 5.5 * TILE, 'the view arrived');
  assert.equal(Collide.blocked(22, 6, 'walk'), true);
  const events = liveRoom.act({ type: 'push', x: 5, y: 6, dir: 'e' });
  assert.ok(
    events && events.some((event) => event.type === 'gate' && event.delay > 0),
    'the gate event carries the arrival delay: ' + JSON.stringify(events),
  );
  assert.equal(Collide.blocked(22, 6, 'walk'), false, 'solidity changes at once');
  assert.equal(seen.includes('pz:gate'), false, 'the event is held back until the block arrives');
  simulate(20);
  assert.ok(seen.includes('pz:gate') && seen.includes('room:solved'));
  assert.equal(liveRoom.solved, true);
  assert.equal(Flags.get('zz_kernel_t1.solved'), true);
  assert.equal(liveRoom.signal('A'), true);
  // Reset works in a solved room. Pieces and hero go back; the room stays solved.
  placeAt(10, 10);
  assert.equal(Play.resetPuzzle(), true);
  assert.deepEqual([block.record.x, block.tileX, Hero.tileX, Hero.tileY], [4, 4, 2, 6]);
  assert.equal(liveRoom.solved, true);
  assert.ok(seen.includes('room:reset'));
  assert.equal(Collide.blocked(22, 6, 'walk'), false, 'the goal group reads ON for good');
  // a later entry: solved, gates open, pieces at their start
  Play.enterRoom('zz_kernel_t1', 'default', { noSave: true });
  assert.ok(Play.room);
  assert.equal(Play.room.solved, true);
  assert.equal(Play.room.objectAt(22, 6), null);
  assert.equal(Play.room.byType('block')[0].record?.x, 4);
  assert.equal(fresh('zz_kernel_t1').solved, false, 'a new game forgets');
  offsets.forEach((off) => off());
});

test('hints are revealed one at a time and stored per room', () => {
  const liveRoom = fresh('zz_kernel_t1');
  assert.ok(liveRoom);
  assert.deepEqual(
    [liveRoom.nextHint(), liveRoom.nextHint(), liveRoom.nextHint(), liveRoom.nextHint()],
    ['one', 'two', 'three', 'three'],
  );
  assert.equal(fresh('zz_kernel_t2').nextHint(), null);
});

test('zones: enter and leave are told once, and update sees o.inside on every step the hero stands in it', () => {
  const liveRoom = fresh('zz_kernel_t1');
  zoneLog.length = 0;
  simulate(2);
  assert.deepEqual(zoneLog, []);
  placeAt(8, 9);
  simulate(3);
  assert.deepEqual(zoneLog, ['enter', 'in', 'in', 'in']);
  placeAt(2, 2);
  simulate(2);
  assert.deepEqual(zoneLog.slice(4), ['leave']);
  assert.ok(liveRoom);
  assert.equal(liveRoom.byType('trigger')[0].inside, false);
});

test('combat: difficulty, invulnerability after a hit, Second Wind once per room, crit, burn', () => {
  fresh('zz_kernel_t2', { difficulty: 'story', boon: 'second_wind' });
  pastGrace();
  const hero = Hero.e,
    foes = Entities.enemies;
  assert.equal(foes.length, 2);
  assert.equal(foes[0].maxHp, Math.round(30 * TUNING.difficulty.story.enemyHp), 'story scales enemy health');
  placeAt(2, 2);
  let hurt = 0;
  const off = Events.on('hero:hurt', () => hurt++);
  assert.ok(hero);
  const hpBefore = hero.hp;
  const took = Combat.damage(hero, 20, { kind: 'hazard' });
  near(took, 20 * TUNING.difficulty.story.taken, 'story scales damage taken');
  near(hero.hp, hpBefore - took);
  assert.equal(hero.invuln, TUNING.hurtInvulnerable);
  assert.equal(Combat.damage(hero, 20, { kind: 'hazard' }), 0, 'invulnerable after a hit');
  hero.invuln = 0;
  Combat.damage(hero, 5000, { kind: 'hazard' });
  assert.equal(hero.hp, 1, 'Second Wind leaves 1 health');
  assert.equal(hero.dead, false);
  hero.invuln = 0;
  Combat.damage(hero, 5000, { kind: 'hazard' });
  assert.equal(hero.dead, true, 'once per room');
  assert.equal(hurt, 3);
  off();
  const foe = foes[0];
  foe.spawning = 0;
  foe.asleep = false;
  assert.ok(Hero.stats);
  assert.equal(Combat.damage(foe, 5, { kind: 'shot', critical: true, src: hero }), 5 * Hero.stats.critMult);
  foe.invuln = 1;
  assert.equal(Combat.damage(foe, 3, { kind: 'shot' }), 0);
  assert.equal(Combat.damage(foe, 3, { kind: 'burn' }), 3, 'burn ignores invulnerability');
  foe.invuln = 0;
  let dead = 0;
  const off2 = Events.on('enemy:dead', () => dead++);
  Combat.damage(foe, 999, { kind: 'shot' });
  off2();
  assert.equal(foe.dead, true);
  assert.equal(dead, 1);
  assert.equal(Game.tally.kills, 1);
});

test('death: slow motion, then the room again from its entrance, full health, 10% of the Glim gone', () => {
  fresh('zz_kernel_t2');
  Game.res.glim = 200;
  placeAt(10, 10);
  Combat.kill(Hero.e, { kind: 'hazard' });
  Play.simulate();
  assert.equal(Play.mode, 'death');
  Play.respawn();
  assert.equal(Play.mode, 'playing');
  assert.ok(Hero.e);
  assert.equal(Hero.e.dead, false);
  assert.equal(Hero.e.hp, Hero.e.maxHp);
  assert.equal(Game.res.glim, 200 - Math.floor(200 * ECONOMY.deathGlimLoss));
  assert.deepEqual([Hero.tileX, Hero.tileY], [2, 6]);
  assert.equal(Entities.enemies.length, 2, 'the room refilled');
  assert.equal(Game.tally.deaths, 1);
});

test('enemies: contact damage once per 0.5 s; a group feeds its signal; clearing opens enemy doors and lasts until Hearthglade', () => {
  const liveRoom = fresh('zz_kernel_t2');
  pastGrace();
  const [first, second] = Entities.enemies;
  first.spawning = 0;
  second.spawning = 0;
  placeAt(12, 6);
  assert.ok(Hero.e);
  Hero.e.y += 20;
  let hits = 0;
  const off = Events.on('hero:hurt', () => hits++);
  simulate(3);
  assert.equal(hits, 1);
  Hero.e.invuln = 0;
  simulate(10);
  assert.equal(hits, 1, 'not again within 0.5 s');
  placeAt(12, 6);
  Hero.e.y += 20;
  Hero.e.invuln = 0;
  simulate(30);
  assert.equal(hits, 2); // (the first hit knocked the hero away)
  off();
  placeAt(2, 2);
  assert.ok(liveRoom);
  assert.equal(liveRoom.objectAt(20, 2)?.type, 'gate');
  assert.equal(liveRoom.objectAt(20, 10)?.type, 'door');
  Combat.kill(second, { kind: 'skill' });
  simulate(10); // (a kill holds the world for a few steps: hit-stop)
  assert.equal(liveRoom.objectAt(20, 2), null, 'the gate of the enemy group opened');
  assert.notEqual(liveRoom.objectAt(20, 10), null);
  let cleared = 0;
  const off2 = Events.on('room:cleared', () => cleared++);
  Combat.kill(first, { kind: 'skill' });
  simulate(10);
  off2();
  assert.equal(cleared, 1);
  assert.equal(liveRoom.cleared, true);
  assert.equal(liveRoom.objectAt(20, 10), null, 'the enemies door opened');
  Play.enterRoom('zz_kernel_t2', 'default', { noSave: true });
  assert.equal(Entities.enemies.length, 0, 'still cleared on the next entry');
  Play.enterRoom('hg_01', 'default', { noSave: true });
  assert.equal(Game.hubVisits, 1);
  Play.enterRoom('zz_kernel_t2', 'default', { noSave: true });
  assert.equal(Entities.enemies.length, 2, 'refilled after a return to Hearthglade');
});

test('projectiles: a hero shot hits once; a fast shot stops in the first wall tile; an enemy shot is capped and hurts', () => {
  fresh('zz_kernel_t2');
  pastGrace();
  placeAt(8, 6);
  const foe = Entities.enemies[0];
  foe.spawning = 0;
  simulate(1);
  assert.ok(Hero.shot(0, { critical: false }));
  assert.equal(Projectiles.count, 1);
  simulate(40);
  assert.equal(Projectiles.count, 0);
  assert.ok(foe.hp < foe.maxHp && foe.hp > 0, 'one hit: ' + foe.hp + ' of ' + foe.maxHp);
  placeAt(3, 2);
  Hero.shot(Math.PI, { speed: 4000, range: 2000, critical: false }); // 67 px a step at a wall under 3 tiles away
  let wall = /** @type {{ x: number, y: number } | null} */ (null);
  const off = Events.on('proj:wall', (payload) => {
    wall = { x: payload.x, y: payload.y };
  });
  simulate(3);
  off();
  assert.equal(Projectiles.count, 0);
  assert.ok(wall && wall.x <= 41 && wall.x >= 0, 'it ended at the first wall, not past it: ' + JSON.stringify(wall));
  placeAt(8, 10);
  assert.ok(Hero.e);
  const shot = Projectiles.fire({
    team: 'enemy',
    x: Hero.e.x + 100,
    y: Hero.e.y,
    angle: Math.PI,
    speed: 900,
    range: 400,
    damage: 10,
  });
  assert.ok(shot);
  assert.equal(shot.speed, TUNING.enemyShotMax);
  const hp = Hero.e.hp;
  simulate(40);
  assert.ok(Hero.e.hp < hp);
});

test('waves: sealed, wave after wave, then unsealed, saved and never again', () => {
  const liveRoom = fresh('zz_kernel_t3');
  /** @type {string[]} */
  const seen = [];
  const offsets = /** @type {const} */ (['waves:start', 'waves:wave', 'waves:clear']).map((type) =>
    Events.on(type, (/** @type {{ roomId: string, wave?: number }} */ payload) =>
      seen.push(type + (payload && payload.wave ? ':' + payload.wave : '')),
    ),
  );
  simulate(2);
  assert.ok(liveRoom);
  assert.equal(liveRoom.sealed, false);
  assert.equal(Entities.enemies.length, 0);
  assert.equal(Collide.blocked(0, 6, 'walk'), false);
  placeAt(9, 5);
  simulate(2);
  assert.equal(liveRoom.sealed, true);
  assert.equal(Collide.blocked(0, 6, 'walk'), true, 'the exit is shut');
  assert.equal(Entities.enemies.length, 1);
  assert.ok(Entities.enemies[0].spawning > 0, 'a spawn-in marker');
  assert.equal(Combat.damage(Entities.enemies[0], 99, {}), 0, 'cannot be hit while spawning');
  simulate(40);
  Combat.kill(Entities.enemies[0], {});
  simulate(10);
  assert.equal(Entities.enemies.length, 0, 'the next wave waits');
  simulate(50);
  assert.equal(Entities.enemies.length, 2);
  Entities.enemies.slice().forEach((enemy) => Combat.kill(enemy, {}));
  simulate(60);
  assert.deepEqual(seen, ['waves:start', 'waves:wave:1', 'waves:wave:2', 'waves:clear']);
  assert.equal(liveRoom.sealed, false);
  assert.equal(Collide.blocked(0, 6, 'walk'), false);
  assert.equal(liveRoom.cleared, true);
  Play.enterRoom('zz_kernel_t3', 'default', { noSave: true });
  placeAt(9, 5);
  simulate(5);
  assert.equal(Entities.enemies.length, 0);
  assert.ok(Play.room);
  assert.equal(Play.room.sealed, false);
  offsets.forEach((off) => off());
});

test('progress: XP and levels, points, talents, capped resources, gear, loot; the kernel pays no temper bonus', () => {
  fresh('zz_kernel_t1');
  /** @type {number[]} */
  const levels = [];
  const off = Events.on('hero:levelup', (payload) => levels.push(payload.level));
  assert.ok(Hero.e);
  Hero.e.hp = 5;
  Progress.addXp(xpToNext(1) + xpToNext(2) + 10);
  off();
  assert.deepEqual(levels, [2, 3]);
  assert.deepEqual([Game.hero.level, Game.hero.xp], [3, 10]);
  assert.equal(Hero.e.hp, Hero.e.maxHp, 'a level heals fully');
  assert.ok(Hero.stats);
  const hp = Hero.stats.maxHp,
    points = Game.hero.points;
  assert.equal(Progress.spendPoint('vigor'), true);
  assert.equal(Hero.stats.maxHp, hp + 12);
  assert.equal(Game.hero.points, points - 1);
  assert.equal(Progress.spendPoint('charm'), false);
  assert.deepEqual(Progress.talentChoice(), ['ew_3a', 'ew_3b']);
  assert.equal(Progress.pickTalent('gw_3a'), false);
  assert.equal(Progress.pickTalent('ew_3a'), true);
  assert.equal(Progress.talentChoice(), null);
  assert.equal(Hero.stats.t.nova_burns, true);
  assert.equal(Hero.stats.maxHp, hp + 12 + 20);
  Progress.addResource('glim', 1e9, 'test');
  assert.equal(Game.res.glim, TUNING.resourceCap.glim);
  const cost = Progress.upgradeCost('focus');
  assert.deepEqual(cost, ECONOMY.upgrade[2]);
  assert.equal(Progress.canAfford(cost), false);
  assert.deepEqual(Object.keys(Progress.missing(cost)), ['resin']);
  Progress.addResource('resin', 50);
  const damage = Hero.stats.shotDmg;
  assert.equal(Progress.upgradeGear('focus'), true);
  assert.equal(Game.gear.focus, 2);
  assert.ok(Hero.stats.shotDmg > damage);
  assert.equal(Flags.get('gear.upgraded'), true);
  assert.equal(
    Game.res.glim,
    TUNING.resourceCap.glim - cost.glim,
    "only the cost is taken; the first-temper bonus is the quest's to pay",
  );
  Progress.grantLoot({ glim: 5, heart: 1, relic: 'kindle', key: 1 });
  assert.equal(Game.hero.hearts, 1);
  assert.equal(Game.relics.kindle, true);
  assert.equal(Flags.get('has.kindle'), true);
  assert.equal(Game.res.keys.thornwood, 1);
  assert.ok(Play.room);
  assert.equal(Play.room.puzzle.relics.kindle, true, 'the live room learns of a new relic');
});

test('quests: start on a condition, steps in order with their own rewards, bounties count events, rewards paid once', () => {
  fresh('zz_kernel_t2');
  simulate(1);
  assert.equal(Quests.state('q_root'), 'locked');
  /** @type {string[]} */
  const seen = [];
  const offsets = /** @type {const} */ (['quest:start', 'quest:step', 'quest:done']).map((type) =>
    Events.on(type, (payload) => seen.push(type + ':' + payload.id)),
  );
  Flags.set('zz_kernel_met');
  Quests.update();
  assert.equal(Quests.state('q_root'), 'active');
  assert.equal(Quests.step('q_root'), 0);
  assert.deepEqual(Quests.active(), ['q_root', 'b_tw_1']);
  Play.enterRoom('zz_kernel_t1', 'default', { noSave: true });
  assert.equal(Quests.step('q_root'), 1);
  const glim = Game.res.glim;
  Progress.grantRelic('kindle');
  Quests.update();
  Quests.update();
  assert.equal(Quests.state('q_root'), 'done');
  assert.equal(Game.res.glim, glim + 5 + 60, 'the step reward and the quest reward, once each');
  Play.enterRoom('zz_kernel_t2', 'default', { noSave: true });
  Entities.enemies.slice().forEach((enemy) => Combat.kill(enemy, {}));
  simulate(1);
  assert.equal(Quests.state('b_tw_1'), 'done');
  assert.equal(Quests.count('b_tw_1'), 2);
  assert.equal(Game.res.resin, 2);
  assert.deepEqual(seen.slice(0, 2).sort(), ['quest:start:b_tw_1', 'quest:start:q_root']);
  assert.deepEqual(seen.slice(2), ['quest:step:q_root', 'quest:done:q_root', 'quest:done:b_tw_1']);
  offsets.forEach((off) => off());
});

test("codex: an entry is written once its unlock comes true, when play goes on, through unlockCodex; a tablet's entry is left to its tablet", () => {
  fresh('zz_kernel_t2');
  simulate(1);
  /** @type {string[]} */
  const told = [];
  const off = Events.on('codex:unlock', (payload) => told.push(payload.id));
  try {
    assert.deepEqual([...Game.codex], [], 'a new game has no entries');
    Flags.set('zz_kernel_met');
    assert.deepEqual(told, [], 'not in the middle of what set the flag (a dialogue line, a cutscene step)');
    simulate(1);
    assert.deepEqual(told, ['cx_zz_kernel_met'], 'on the next world step');
    Play.enterRoom('zz_kernel_t1', 'default', { noSave: true });
    assert.deepEqual(told, ['cx_zz_kernel_met', 'cx_zz_kernel_t1'], 'on entering the room that earns it, at once');
    simulate(3);
    Play.enterRoom('zz_kernel_t2', 'default', { noSave: true });
    Play.enterRoom('zz_kernel_t1', 'default', { noSave: true });
    simulate(3);
    assert.deepEqual(told, ['cx_zz_kernel_met', 'cx_zz_kernel_t1'], 'each entry once');
    assert.deepEqual([...Game.codex].sort(), ['cx_zz_kernel_met', 'cx_zz_kernel_t1']);
    assert.equal(
      Game.codex.has('tab_tw_1'),
      false,
      "a tablet's entry is not written by a condition, even one that holds",
    );
    assert.equal(Progress.unlockStoryCodex(false), 0, 'nothing is left to unlock');
  } finally {
    off();
  }
});

test('codex: a game started with its flags already set gets the entries they earned at once and quietly, and keeps every entry it held', () => {
  // A game as a save from before entries were unlocked (1.0.0) loads: the flags of its progress, and the entry of the
  // one tablet it read.
  State.newGame({ seed: 5 });
  Game.pos.room = 'zz_kernel_t2';
  Game.pos.spawn = 'default';
  Game.respawn.room = 'zz_kernel_t2';
  Game.respawn.spawn = 'default';
  Game.flags.add('zz_kernel_met');
  Game.flags.add('visited.zz_kernel_t1');
  Game.codex.add('tab_tw_1');
  /** @type {string[]} */
  const told = [];
  const off = Events.on('codex:unlock', (payload) => told.push(payload.id));
  try {
    assert.equal(Play.start(), true);
    assert.deepEqual([...Game.codex].sort(), ['cx_zz_kernel_met', 'cx_zz_kernel_t1', 'tab_tw_1']);
    assert.deepEqual(told, [], 'no codex:unlock, so no toast for each');
    simulate(5);
    assert.deepEqual(told, [], 'and none once play goes on');
    assert.equal(Game.codex.size, 3, 'nothing taken away');
  } finally {
    off();
  }
});

test('Ember Ring: every win pays again; the Warden Core is paid on the first win only', () => {
  fresh('hg_ring');
  const tiers = ECONOMY.ring.tiers,
    count = tiers.length,
    last = tiers[count - 1];
  assert.ok(last.reward.core > 0, 'the top tier pays a core');
  assert.equal(Ring.unlocked(count), false);
  for (const term of last.requires.split('&').map((part) => part.trim())) {
    assert.ok(term.startsWith('flag:'), term);
    assert.equal(Flags.set(term.slice(5)), true, term);
  }
  const win = () => {
    assert.equal(Ring.start(count), true);
    assert.ok(Play.room);
    assert.equal(Play.room.sealed, true);
    for (let i = 0; i < 4000 && Ring.active; i++) {
      Entities.enemies.slice().forEach((enemy) => {
        enemy.spawning = 0;
        Combat.kill(enemy, {});
      });
      Play.simulate();
    }
    assert.equal(Ring.active, null);
    assert.equal(Play.room.sealed, false);
  };
  /** @type {unknown[]} */
  const paid = [];
  const grant = Progress.grantLoot;
  Progress.grantLoot = function (loot) {
    paid.push(Object.assign({}, loot));
    return grant.call(Progress, loot);
  };
  try {
    win();
    win();
  } finally {
    Progress.grantLoot = grant;
  }
  assert.deepEqual(paid[0], last.reward, 'the first win pays the whole reward');
  const again = Object.assign({}, last.reward);
  delete again.core;
  assert.deepEqual(paid[1], again, 'a replay pays the Glim and materials again, without the core');
  assert.equal(paid.length, 2);
  assert.equal(Game.res.core, last.reward.core);
  assert.equal(Game.ring.wins, 2);
  assert.equal(Game.ring.best, count);
});

test("objects: a type nobody defined gets the kernel's plain view and is recorded; exits obey a seal", () => {
  const liveRoom = fresh('zz_kernel_t1');
  assert.ok(
    Log.missingList.includes('object:block') && Log.missingList.includes('object:exit'),
    Log.missingList.join(','),
  );
  assert.ok(liveRoom);
  const exit = liveRoom.byType('exit')[0];
  liveRoom.seal(true);
  assert.equal(Objects.useExit(exit, liveRoom), false, 'a sealed room holds');
  liveRoom.seal(false);
  assert.equal(Objects.useExit(exit, liveRoom), true);
  assert.equal(Play.mode, 'transition');
});

test('pickups: the sprite pickup:<kind> is drawn when it is registered, the plain circle when it is not', () => {
  fresh('zz_kernel_t1');
  Pickups.clear();
  Pickups.spawn('resin', 300, 300, 1);
  /** @type {import('../../src/gfx/renderer.js').DrawItem[]} */
  const items = [];
  assert.equal(Pickups.collect(items, 0), 1);
  // collect lists the pickups themselves
  const pickup = /** @type {import('../../src/game/pickups.js').Pickup} */ (items[0]),
    /** @type {string[]} */
    calls = [];
  // Not a context, on purpose: only what the plain circle calls.
  const ctx = /** @type {CanvasRenderingContext2D} */ (
    /** @type {unknown} */ ({
      fillStyle: '',
      beginPath() {},
      arc() {
        calls.push('arc');
      },
      fill() {
        calls.push('fill');
      },
    })
  );
  pickup.def.draw(ctx, pickup);
  assert.deepEqual(calls, ['arc', 'fill'], 'no sprite in this build: the circle');
  const keep = { has: Sprites.has, get: Sprites.get, draw: Sprites.draw };
  try {
    Sprites.has = (key) => key === 'pickup:resin';
    Sprites.get = (key) => /** @type {import('../../src/gfx/sprites.js').Sprite} */ (/** @type {unknown} */ ({ key })); // the draw stub reads the key only
    Sprites.draw = (drawCtx, sprite, x, y) => calls.push(sprite.key + '@' + x + ',' + y);
    calls.length = 0;
    pickup.rx = 310;
    pickup.ry = 320;
    pickup.height = 5;
    pickup.def.draw(ctx, pickup);
    assert.deepEqual(calls, ['pickup:resin@310,315'], 'the sprite, lifted by its hop height, and no circle');
  } finally {
    Object.assign(Sprites, keep);
  }
  Pickups.clear();
});

test('pickups: a full pool reuses its oldest pickup, whichever slot that is, and grants it unless it is a health mote', () => {
  fresh('zz_kernel_t2');
  simulate(5);
  const hero = Hero.e;
  for (const [kind, count] of /** @type {[string, number][]} */ ([
    ['glim', 50],
    ['health', 1],
  ])) {
    Pickups.clear();
    // The first pickup lands under the hero and is picked up, so the first slot is free again and the oldest pickup
    // on the floor sits in the second slot.
    assert.ok(hero);
    Pickups.spawn('resin', hero.x, hero.y, 1);
    const oldest = Pickups.spawn(kind, hero.x + 300, hero.y, count);
    simulate(60);
    assert.equal(Pickups.count, 1, 'the pickup under the hero was picked up');
    for (let i = 0; i < MAX_PICKUPS - 1; i++) Pickups.spawn('ore', hero.x + 300, hero.y + 40, 1);
    assert.equal(Pickups.count, MAX_PICKUPS, 'the pool is full');
    hero.hp = 10;
    const before = [Game.res.glim, Game.res.ore, hero.hp];
    const pickup = Pickups.spawn('core', hero.x + 300, hero.y, 1);
    assert.equal(pickup, oldest, kind + ': the oldest pickup gives up its slot');
    assert.deepEqual(
      [Game.res.glim - before[0], Game.res.ore - before[1], hero.hp - before[2], Pickups.count, pickup.kind],
      kind === 'health' ? [0, 0, 0, MAX_PICKUPS, 'core'] : [50, 0, 0, MAX_PICKUPS, 'core'],
      kind === 'health' ? 'a health mote is dropped, not granted' : 'the oldest pickup is granted',
    );
  }
  Pickups.clear();
});

test('a new or loaded game takes nothing from the game before: an empty purse, no pickups, shots, enemies, particles or telegraphs', () => {
  for (const quit of [true, false]) {
    fresh('zz_kernel_t2');
    simulate(5);
    assert.ok(Hero.e);
    Pickups.spawn('glim', Hero.e.x + 300, Hero.e.y, 7);
    Pickups.spawn('resin', Hero.e.x + 320, Hero.e.y + 40, 2);
    Projectiles.fire({ team: 'enemy', x: Hero.e.x + 300, y: Hero.e.y - 80, angle: 0, speed: 5, range: 400, damage: 1 });
    Telegraph.circle(Hero.e.x + 200, Hero.e.y, 30, 5);
    simulate(2);
    assert.ok(
      Pickups.count === 2 && Projectiles.count === 1 && Entities.enemies.length === 2 && Telegraph.count === 1,
      'the old game has things lying about',
    );
    if (quit) Play.quitToTitle();
    State.newGame({ seed: 6 });
    Game.pos.room = 'zz_kernel_t1';
    Game.pos.spawn = 'default';
    Game.respawn.room = 'zz_kernel_t1';
    assert.equal(Play.start(), true);
    assert.deepEqual(
      [
        Game.res.glim,
        Game.res.resin,
        Pickups.count,
        Projectiles.count,
        Entities.enemies.length,
        Telegraph.count,
        Particles.count,
      ],
      [0, 0, 0, 0, 0, 0, 0],
      quit ? 'after quitting to the title' : 'started straight over the old game',
    );
  }
});

test('determinism: a room plays the same whichever rooms came before it (entity ids start again with the room)', () => {
  const play = (/** @type {boolean} */ before) => {
    fresh(before ? 'zz_kernel_t1' : 'zz_kernel_t4');
    if (before) {
      for (let i = 0; i < 3; i++) Entities.spawn('zz_kernel_foe', (10 + i) * TILE, 4 * TILE);
      simulate(20);
      assert.equal(Play.enterRoom('zz_kernel_t4', 'default', { noSave: true }), true);
    }
    assert.ok(Play.room);
    assert.equal(Play.room.visit, 1);
    simulate(180);
    return Entities.enemies.map((enemy) => [
      enemy.id,
      enemy.kind,
      Math.round(enemy.x * 100) / 100,
      Math.round(enemy.y * 100) / 100,
    ]);
  };
  const first = play(false),
    second = play(true);
  assert.equal(first.length, 3);
  assert.deepEqual(second, first, 'the same ids and the same places after 3 s');
  assert.deepEqual(
    first.map((row) => row[0]),
    [2, 3, 4],
    "the hero is 1, the room's entities count on from there",
  );
});

test('room.setTile and the douse action: collision, paths and the puzzle state follow; a reset puts the tile back', () => {
  const testRoom = fresh('zz_kernel_t1');
  const pit = Tile.PIT;
  assert.ok(testRoom);
  assert.equal(testRoom.tileAt(10, 3), Tile.FLOOR);
  const version = testRoom.version;
  /** @type {string[]} */
  const told = [];
  const view = testRoom.deliver;
  testRoom.deliver = function (event) {
    told.push(event.type);
    return view.call(testRoom, event);
  };
  assert.equal(testRoom.setTile(10, 3, pit), true);
  assert.equal(testRoom.setTile(10, 3, pit), false, 'the same tile again changes nothing');
  assert.equal(testRoom.setTile(99, 3, pit), false);
  assert.deepEqual([testRoom.tileAt(10, 3), testRoom.version > version, told], [pit, true, ['tile']]);
  // the hero cannot walk onto it
  placeAt(9, 3);
  simulate(1);
  assert.ok(Hero.e);
  const mover = { x: Hero.e.x, y: Hero.e.y, r: Hero.e.r, move: 'walk' };
  Collide.move(mover, 60, 0);
  assert.ok(mover.x < 10 * TILE, 'a walker stops at the pit: ' + mover.x);
  testRoom.act({ type: 'reset' });
  assert.equal(testRoom.tileAt(10, 3), Tile.FLOOR, 'a reset gives the room its own layout back');
  assert.deepEqual(
    testRoom.act({ type: 'douse', group: 'A' }),
    [],
    'no brazier in this room: nothing happens, nothing is logged',
  );
  testRoom.deliver = view;
});

// Kernel requests 29 and 30.
test('stats: the light starts at 220 and grows 20 a Lantern level; spread is the whole fan, and the plain shot fans across it', () => {
  const gear = (/** @type {number} */ lantern) => ({ focus: 1, mantle: 1, greaves: 1, lantern });
  const hero = (/** @type {keyof typeof CLASS_BASE} */ classId) => ({
    cls: classId,
    boon: '',
    attrs: CLASS_BASE[classId].attributes,
    talents: [],
    hearts: 0,
  });
  assert.equal(computeStats(hero('emberwright'), gear(1), {}, null).lightRadius, 220);
  assert.equal(computeStats(hero('emberwright'), gear(4), {}, null).lightRadius, 280);
  const stonewarden = computeStats(hero('stonewarden'), gear(1), {}, null);
  assert.equal(stonewarden.shots, 3);
  near(stonewarden.spread, (14 * Math.PI) / 180, 'the whole fan is 14 degrees');
  // the hero's own light is the stat, with nothing added
  fresh('zz_kernel_t1', { cls: 'stonewarden' });
  assert.ok(Hero.stats);
  assert.equal(Hero.stats.lightRadius, 220);
  // the plain shot (no class definition in a kernel build): three shards, 7 degrees either side of the aim
  const heroClass = Hero.heroClass();
  if (!(heroClass && heroClass.fire)) {
    Projectiles.clear();
    Hero.fire(0.3);
    /** @type {number[]} */
    const angles = [];
    Projectiles.each('hero', (shot) => angles.push(Math.atan2(shot.vy, shot.vx)));
    angles.sort((left, right) => left - right);
    assert.equal(angles.length, 3);
    near(angles[0], 0.3 - (7 * Math.PI) / 180);
    near(angles[1], 0.3);
    near(angles[2], 0.3 + (7 * Math.PI) / 180);
    Projectiles.clear();
  }
});

// One second of entry grace (ARCHITECTURE 3.13).
test('entry grace: for the first 60 steps in a room, and after a respawn, nothing damages the hero or knocks the hero back', () => {
  fresh('zz_kernel_t2');
  const hero = Hero.e;
  let hurt = 0;
  const off = Events.on('hero:hurt', () => hurt++);
  try {
    assert.equal(TUNING.entryGrace, 1);
    assert.equal(Combat.grace, true, 'the grace holds on arrival');
    assert.ok(hero);
    const hp0 = hero.hp;
    for (let i = 1; i <= 60; i++) {
      Play.simulate();
      assert.equal(
        Combat.damage(hero, 20, { kind: 'contact', knockback: 300, dx: 0, dy: 1 }),
        0,
        'step ' + i + ': no damage',
      );
      Combat.knockback(hero, 0, 1, 300);
      assert.deepEqual(
        [hero.hp, hero.kbx, hero.kby, hero.invuln],
        [hp0, 0, 0, 0],
        'step ' + i + ': untouched, not pushed, not made to blink',
      );
    }
    assert.equal(hurt, 0, 'hero:hurt was never emitted');
    Play.simulate(); // step 61
    assert.equal(Combat.grace, false, 'the grace is over after 60 steps');
    assert.ok(Combat.damage(hero, 20, { kind: 'contact', knockback: 300, dx: 0, dy: 1 }) > 0, 'step 61: the hit lands');
    assert.ok(hero.hp < hp0 && hero.kby > 0 && /** @type {number} */ (hurt) === 1, 'and pushes'); // hurt is counted by the listener
    // an enemy is not graced: the hero can strike at once on arrival
    fresh('zz_kernel_t2');
    const foe = Entities.enemies[0];
    foe.spawning = 0;
    assert.ok(Combat.damage(foe, 5, { kind: 'shot' }) > 0, 'an enemy can be hit in the first second');
    // a respawn starts the grace again
    pastGrace();
    Combat.kill(Hero.e, {});
    Play.simulate();
    Play.respawn();
    assert.equal(Combat.grace, true, 'a respawn starts the grace again');
    assert.equal(Combat.damage(Hero.e, 20, { kind: 'hazard' }), 0);
  } finally {
    off();
  }
});

// A knockback never carries the hero out of a room. Only his own walking
// or dash takes him through a door. zz_kernel_t3 has an exit in its west wall at tile 0,6.
test("a knockback aimed at an exit stops at the door line; the hero's own walking still goes through", () => {
  const liveRoom = fresh('zz_kernel_t3');
  pastGrace();
  const hero = Hero.e,
    LINE = 1 * TILE; // the exit zone is x < 40 in row 6
  const errorsBefore = Log.errors.length;
  assert.ok(liveRoom);
  assert.equal(liveRoom.inExit(0.5 * TILE, 6.5 * TILE), true);
  assert.equal(liveRoom.inExit(1.5 * TILE, 6.5 * TILE), false);
  assert.equal(liveRoom.inExit(0.5 * TILE, 5.5 * TILE), false);
  Input.move.x = 0;
  Input.move.y = 0;
  try {
    // straight at the door, hard, five times; then slanted into it from both sides
    for (const [dx, dy] of [
      [-1, 0],
      [-1, 0],
      [-1, 0],
      [-1, 0],
      [-1, 0],
      [-0.8, 0.6],
      [-0.8, -0.6],
    ]) {
      placeAt(1, 6);
      Combat.knockback(hero, dx, dy, 900);
      assert.ok(hero);
      assert.ok(hero.kbx < -100, 'the push is on');
      for (let i = 0; i < 45; i++) {
        Play.simulate();
        assert.ok(Play.room);
        assert.equal(Play.room.id, 'zz_kernel_t3', 'still in the room');
        assert.equal(Play.mode, 'playing', 'no room change began');
        assert.ok(!liveRoom.inExit(hero.x, hero.y), 'never in the exit zone: ' + hero.x + ',' + hero.y);
      }
      assert.ok(hero.x >= LINE && hero.x < LINE + 16, 'carried up to the door line and stopped there: ' + hero.x);
      assert.deepEqual([hero.kbx, hero.kby], [0, 0], 'the push is over');
    }
    // away from a door a knockback is what it was: the same push east carries the hero on
    placeAt(4, 6);
    Combat.knockback(hero, 1, 0, 900);
    simulate(45);
    assert.ok(hero);
    assert.ok(hero.x > 4.5 * TILE + 60, 'a push with no door in the way carries the hero: ' + hero.x);
    // his own walking takes him through the same door, also while a push toward it is still on
    placeAt(1, 6);
    Combat.knockback(hero, -1, 0, 900);
    Input.move.x = -1;
    for (let i = 0; i < 60 && Play.mode === 'playing'; i++) Play.simulate();
    assert.equal(Play.mode, 'transition', 'walking west leaves through the door');
  } finally {
    Input.move.x = 0;
    Input.move.y = 0;
  }
  assert.deepEqual(
    Log.errors.slice(errorsBefore).map((error) => error.msg),
    [],
    'nothing was logged on the way',
  );
});

/**
 * The play mode now. Read through a call, so the type checker does not keep a mode an earlier assertion narrowed.
 * @returns {string} Play.mode
 */
const playMode = () => Play.mode;
/**
 * A stand-in for the test API's injected device (Platform.input.virtual), so Play.step() reads presses as the page does.
 * @returns {import('../../src/core/platform/input-web.js').VirtualInput} a device with nothing held
 */
function virtualDevice() {
  return {
    actions: Object.create(null),
    taps: Object.create(null),
    move: null,
    aim: null,
    text: [],
    releaseAt: Object.create(null),
  };
}

// The hero walks into zz_kernel_t3's west exit and a blow that kills lands in the same step. The death outranks the
// room change: the hero never wakes in the next room with no health, and the respawn runs as for any death.
test('death: a lethal blow in the step the hero takes an exit calls the room change off; the death runs in full', () => {
  const device = virtualDevice();
  fresh('zz_kernel_t3');
  pastGrace();
  Game.res.glim = 200;
  const deaths = Game.tally.deaths;
  placeAt(1, 6);
  let struck = false;
  const off = Events.on('play:mode', (/** @type {{ mode: string }} */ event) => {
    if (event.mode !== 'transition' || struck || !Hero.e) return;
    struck = true; // inside the step that took the exit, after the hero moved and before the death check
    Combat.damage(Hero.e, 1e6, { kind: 'shot' });
  });
  Platform.input.virtual = device;
  device.move = { x: -1, y: 0 };
  try {
    for (let i = 0; i < 60 && !struck; i++) Play.step();
    assert.equal(struck, true, 'the hero took the exit');
    device.move = null;
    assert.equal(Play.mode, 'death', 'the death mode, not the room change');
    assert.equal(Game.tally.deaths, deaths + 1, 'the death is counted');
    let respawned = false;
    for (let i = 0; i < 120 && !respawned; i++) {
      Play.step();
      const hero = Hero.e;
      assert.ok(hero && Play.room);
      assert.ok(hero.dead || hero.hp > 0, 'step ' + i + ': never alive with no health');
      assert.equal(Play.room.id, 'zz_kernel_t3', 'step ' + i + ': still in the room the hero fell in');
      respawned = playMode() === 'playing';
    }
    assert.equal(respawned, true, 'the respawn came');
    assert.ok(Hero.e);
    assert.equal(Hero.e.dead, false);
    assert.equal(Hero.e.hp, Hero.e.maxHp, 'full health');
    assert.equal(Game.res.glim, 200 - Math.floor(200 * ECONOMY.deathGlimLoss), 'the Glim is lost as for any death');
    assert.deepEqual([Hero.tileX, Hero.tileY], [2, 6], 'at the entrance of the room');
    assert.equal(Game.tally.deaths, deaths + 1, 'one death');
  } finally {
    off();
    Platform.input.virtual = null;
  }
});

test('a hero with no health is not brought back by a new room: only a respawn, which fills the health, does that', () => {
  fresh('zz_kernel_t1');
  assert.ok(Hero.e);
  Hero.e.hp = 0;
  Hero.init();
  assert.equal(Hero.e.dead, true, 'still dead at 0 health');
  Hero.e.hp = 1;
  Hero.init();
  assert.equal(Hero.e.dead, false);
});

// A hit-stop freezes the world, not the player (ARCHITECTURE 2.5): a dash pressed while the hit after a hurt holds the
// world still fires on the first step after it.
test('a dash pressed inside the freeze after a hit fires when the freeze ends; nothing moves before', () => {
  const device = virtualDevice();
  fresh('hg_01');
  pastGrace();
  const hero = Hero.e;
  assert.ok(hero);
  placeAt(10, 6);
  let dashes = 0;
  const off = Events.on('hero:dash', () => dashes++);
  Platform.input.virtual = device;
  try {
    assert.ok(Combat.damage(hero, 1, { kind: 'shot' }) > 0, 'the hit lands');
    Play.step();
    assert.equal(Time.stopped, true, 'the hurt freezes the world');
    const x = hero.x;
    device.taps.dash = true;
    Play.step();
    assert.equal(Time.stopped, true, 'the press came inside the freeze');
    assert.equal(dashes, 0, 'no dash while frozen');
    assert.equal(hero.x, x, 'nothing moved');
    let frozenSteps = 0;
    while (dashes === 0 && frozenSteps < 30) {
      Play.step();
      if (Time.stopped) frozenSteps++;
      else break;
    }
    assert.equal(Time.stopped, false, 'the freeze is over');
    assert.equal(dashes, 1, 'the dash fired on the first step after the freeze');
  } finally {
    off();
    Platform.input.virtual = null;
  }
});

test('the keys play answers are read on a frozen step: interact, the hint, pause and the journal', () => {
  const device = virtualDevice();
  const liveRoom = fresh('zz_kernel_t1');
  pastGrace();
  /** @type {string[]} */
  const screens = [];
  Cue.bind('screen', (id) => screens.push(id));
  Platform.input.virtual = device;
  try {
    Time.hitStop(0.25);
    Play.step();
    assert.equal(Time.stopped, true);
    assert.equal(State.room(liveRoom.id).h, 0, 'no hint yet');
    device.taps.hint = true;
    Play.step();
    assert.equal(Time.stopped, true, 'still frozen');
    assert.equal(State.room(liveRoom.id).h, 1, 'the hint pressed in the freeze is given');
    device.taps.journal = true;
    Play.step();
    device.taps.pause = true;
    Play.step();
    assert.equal(Time.stopped, true, 'still frozen');
    assert.deepEqual(screens, ['journal', 'pause'], 'both screens were asked for in the freeze');
  } finally {
    Cue.bind('screen', null);
    Platform.input.virtual = null;
  }
});

test('a room that throws while it is built: logged once, and the hero is brought to the respawn point', () => {
  fresh('zz_kernel_t1');
  /** @type {string[]} */
  const toasts = [];
  Cue.bind('toast', (text) => toasts.push(text));
  const errorsBefore = Log.errors.length;
  const logged = () =>
    Log.errors
      .slice(errorsBefore)
      .filter((error) => error.type === 'log.error')
      .map((error) => error.msg);
  try {
    assert.equal(Play.gotoRoom('zz_kernel_broken', 'default'), true);
    for (let i = 0; i < 120 && Play.mode !== 'playing'; i++) Play.step();
    for (let i = 0; i < 30; i++) Play.step();
    assert.equal(Play.mode, 'playing', 'play goes on');
    assert.ok(Play.room);
    assert.equal(Play.room.id, 'zz_kernel_t1', 'at the respawn point');
    assert.equal(logged().length, 1, 'one line: ' + logged().join(' | '));
    assert.match(logged()[0], /zz_kernel_broken.*a broken room/);
    assert.deepEqual(toasts, [translate('sys.exit.locked')], 'the player is told, with a string the game has');
    // the respawn point itself throws: the start room
    Game.respawn.room = 'zz_kernel_broken';
    assert.equal(Play.gotoRoom('zz_kernel_broken', 'default'), true);
    for (let i = 0; i < 120 && Play.mode !== 'playing'; i++) Play.step();
    assert.ok(Play.room);
    assert.equal(Play.room.id, 'hg_01', 'at the start room');
    assert.equal(logged().length, 2, 'the second failure logged once too: ' + logged().join(' | '));
  } finally {
    Cue.bind('toast', null);
  }
});

test('a respawn in an arena goes where a load would: the entrance when no boss of this build stands there', () => {
  fresh('zz_kernel_arena');
  Game.respawn.room = 'hg_01';
  Game.respawn.spawn = 'default';
  assert.deepEqual([Game.pos.room, Game.pos.spawn], ['zz_kernel_arena', 'default'], 'a load comes back here');
  pastGrace();
  Combat.kill(Hero.e, { kind: 'hazard' });
  Play.simulate();
  assert.equal(Play.mode, 'death');
  Play.respawn();
  assert.ok(Play.room);
  assert.equal(Play.room.id, 'zz_kernel_arena', 'the respawn agrees with the load');
});
