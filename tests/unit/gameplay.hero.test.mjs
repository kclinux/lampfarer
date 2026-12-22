// Gameplay: the hero side. Class numbers against DESIGN 4.2 (attributes at zero, gear 1, no boon),
// what one trigger pull makes, the passives, the three skills, the talents, and the shot geometry the
// puzzle solver relies on (start at the hero's center, wall bounce flips one axis, range keeps counting).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from '../../src/core/const.js';
import { Registry } from '../../src/core/registry.js';
import { Game } from '../../src/game/state.js';
import { Entities } from '../../src/game/entities.js';
import { Projectiles } from '../../src/game/projectiles.js';
import { Hero } from '../../src/game/hero/hero.js';
import { Play } from '../../src/game/play.js';
import { Behavior } from '../../src/game/ai.js';
import { fresh, simulate, placeAt, gameErrors } from './gameplay.lib.mjs';

const DESIGN = {
  // DESIGN 4.2: shots/s, damage, speed px/s, range tiles, shots per pull, health, skill cost
  emberwright: { rate: 5.0, damage: 9, speed: 520, range: 9, shots: 1, hp: 90, cost: 40, skill: 'nova' },
  gladewatch: { rate: 2.2, damage: 22, speed: 760, range: 12, shots: 1, hp: 100, cost: 35, skill: 'volley' },
  stonewarden: { rate: 3.0, damage: 7, speed: 480, range: 8, shots: 3, hp: 130, cost: 45, skill: 'bulwark' },
};
const ZERO = { might: 0, vigor: 0, swift: 0, focus: 0, luck: 0 };
/**
 * A hero of a class with no attributes, boon or talents, at tile 12, 8, with no shots about.
 * @param {string} classId the class
 * @param {(keyof typeof Game.relics)[]} [relics] the relics it holds
 * @param {string} [room] the room, zz_gp_t_open when left out
 * @returns {typeof Hero.stats} its stats
 */
function plain(classId, relics, room) {
  fresh(room || 'zz_gp_t_open', { cls: classId, seed: 3 });
  Game.hero.attrs = Object.assign({}, ZERO);
  Game.hero.boon = /** @type {string} */ (/** @type {unknown} */ (null)); // no boon at all
  Game.hero.talents = [];
  if (relics) for (const relic of relics) Game.relics[relic] = true;
  Hero.recalculate();
  Projectiles.clear();
  placeAt(12, 8);
  return Hero.stats;
}
/** @typedef {import('../../src/game/projectiles.js').Projectile} Projectile */
/**
 * A registered class's skill; the test fails when the class is not registered or has no skill.
 * @param {string} classId the class id
 * @returns {NonNullable<import('../../src/game/hero/hero.js').ClassDefinition['skill']>} its skill
 */
function skillOf(classId) {
  const definition = Registry.get('class', classId);
  assert.ok(definition && definition.skill, classId + ' is registered with a skill');
  return definition.skill;
}
/**
 * The live shots of a team, as plain records.
 * @param {string} [team] the team, 'hero' when left out
 * @returns {Pick<Projectile, 'type' | 'x' | 'y' | 'angle' | 'speed' | 'damage' | 'left' | 'pierce' | 'bounce' |
 *   'kindle' | 'mirrors' | 'vx' | 'vy'>[]} each shot's fields
 */
function live(team) {
  /** @type {ReturnType<typeof live>} */
  const out = [];
  Projectiles.each(team || 'hero', (shot) =>
    out.push({
      type: shot.type,
      x: shot.x,
      y: shot.y,
      angle: shot.angle,
      speed: shot.speed,
      damage: shot.damage,
      left: shot.left,
      pierce: shot.pierce,
      bounce: shot.bounce,
      kindle: shot.kindle,
      mirrors: shot.mirrors,
      vx: shot.vx,
      vy: shot.vy,
    }),
  );
  return out;
}
/** @type {(actual: number, expected: number, epsilon?: number, msg?: string) => void} */
const close = (actual, expected, epsilon, msg) =>
  assert.ok(Math.abs(actual - expected) <= (epsilon || 1e-6), (msg || '') + ': ' + actual + ' vs ' + expected);

test('class numbers match DESIGN 4.2', () => {
  for (const [classId, design] of Object.entries(DESIGN)) {
    const stats = plain(classId);
    assert.ok(Registry.has('class', classId), classId + ' registered');
    assert.ok(stats);
    close(stats.shotRate, design.rate, 1e-9, classId + ' rate');
    close(stats.shotDmg, design.damage, 1e-9, classId + ' damage');
    close(stats.shotSpeed, design.speed, 1e-9, classId + ' speed');
    close(stats.shotRange, design.range * TILE, 1e-9, classId + ' range');
    assert.equal(stats.maxHp, design.hp, classId + ' health');
    close(stats.skillCost, design.cost, 1e-9, classId + ' skill cost');
    assert.equal(skillOf(classId).id, design.skill);
    assert.equal(stats.dashCharges, classId === 'gladewatch' ? 2 : 1, classId + ' dash charges');
    // one trigger pull
    Hero.fire(0);
    const shots = live();
    assert.equal(shots.length, design.shots, classId + ' shots per pull');
    for (const shot of shots) {
      assert.ok(Hero.e);
      close(shot.x, Hero.e.x, 1e-9, classId + ' starts at the hero center x');
      close(shot.y, Hero.e.y, 1e-9, classId + ' y');
      close(shot.speed, design.speed, 1e-9, classId + ' shot speed');
      close(shot.damage, design.damage, 1e-9, classId + ' shot damage');
      close(shot.left, design.range * TILE, 1e-9, classId + ' shot range');
    }
    if (classId === 'stonewarden') {
      const angles = shots.map((shot) => Math.round((shot.angle * 180) / Math.PI)).sort((left, right) => left - right);
      assert.deepEqual(angles, [-7, 0, 7], 'Stonewarden fan: 14 degrees in all');
    }
  }
  assert.deepEqual(gameErrors(), []);
});

test('Emberwright: every 5th pull blazes and pierces once more', () => {
  plain('emberwright');
  const types = [];
  for (let i = 0; i < 10; i++) {
    Projectiles.clear();
    Hero.fire(0);
    const shot = live()[0];
    types.push(shot.type + ':' + shot.pierce);
  }
  assert.deepEqual(
    types.map((type) => type.split(':')[0]),
    [
      'gp_ember',
      'gp_ember',
      'gp_ember',
      'gp_ember',
      'gp_blaze',
      'gp_ember',
      'gp_ember',
      'gp_ember',
      'gp_ember',
      'gp_blaze',
    ],
  );
  assert.equal(types[4].split(':')[1], '1');
});

test('relics on hero shots; the Stonewarden side shards carry none of them', () => {
  for (const classId of Object.keys(DESIGN)) {
    plain(classId, ['kindle', 'prism']);
    Hero.fire(0);
    const shots = live();
    const straight = shots.filter((shot) => Math.abs(shot.angle) < 1e-9);
    assert.equal(straight.length, 1, classId);
    assert.equal(straight[0].kindle, true);
    assert.equal(straight[0].mirrors, true);
    assert.equal(straight[0].bounce, 1);
    for (const shot of shots) {
      if (shot !== straight[0]) {
        assert.equal(shot.kindle, false);
        assert.equal(shot.mirrors, false);
        assert.equal(shot.bounce, 0);
      }
    }
  }
});

test('a Prism shot bounces once off a wall: one axis flips, the range keeps counting', () => {
  plain('gladewatch', ['prism']);
  Hero.place(12.5 * TILE + 13, 13.5 * TILE); // the south wall is row 15; off a tile corner (a corner flips both axes)
  const angle = Math.atan2(1, 1); // down and right, 45 degrees
  Hero.shot(angle, null);
  const firstShot = live()[0];
  let shot = firstShot;
  let flipped = null;
  for (let i = 0; i < 30 && shot; i++) {
    simulate(1);
    const now = live()[0];
    if (now && Math.sign(now.vy) !== Math.sign(shot.vy)) flipped = { before: shot, after: now };
    shot = now;
  }
  assert.ok(flipped, 'the shot turned');
  close(flipped.after.vx, flipped.before.vx, 1e-9, 'vx unchanged');
  close(flipped.after.vy, -flipped.before.vy, 1e-9, 'vy flipped');
  assert.equal(flipped.after.bounce, 0);
  assert.ok(flipped.after.left < firstShot.left, 'range used, not refilled');
});

test('Gladewatch Volley: 5 piercing arrows (7 with its talent)', () => {
  for (const [talents, count] of /** @type {[string[], number][]} */ ([
    [[], 5],
    [['gw_6a'], 7],
  ])) {
    plain('gladewatch');
    Game.hero.talents = talents;
    Hero.recalculate();
    assert.ok(Hero.e);
    Hero.e.aether = 100;
    assert.ok(Hero.stats);
    assert.equal(skillOf('gladewatch').use(Hero, Hero.stats), true);
    const shots = live().filter((shot) => shot.type === 'gp_volley');
    assert.equal(shots.length, count);
    for (const shot of shots) assert.ok(shot.pierce >= 50);
  }
});

test('Emberwright Nova hurts and pushes enemies around the hero', () => {
  plain('emberwright');
  assert.ok(Hero.e);
  const enemy = Entities.spawn('golem', Hero.e.x + 80, Hero.e.y, {});
  assert.ok(enemy);
  enemy.spawning = 0;
  const hp = enemy.hp;
  assert.ok(Hero.stats);
  skillOf('emberwright').use(Hero, Hero.stats);
  assert.ok(enemy.hp < hp, 'nova damage');
  assert.ok(enemy.kbx > 0, 'pushed away');
});

test('Stonewarden Bulwark turns an enemy shot back into a hero shot', () => {
  plain('stonewarden');
  assert.ok(Hero.e);
  const enemy = Entities.spawn('spitter', Hero.e.x + 200, Hero.e.y, {});
  assert.ok(enemy);
  enemy.spawning = 0;
  Behavior.fire(enemy, Math.PI, { type: 'gp_seed', speed: 230, range: 400, damage: 12 });
  assert.ok(Hero.stats);
  skillOf('stonewarden').use(Hero, Hero.stats);
  let turned = false;
  for (let i = 0; i < 60 && !turned; i++) {
    simulate(1);
    turned = live('hero').some((shot) => shot.type === 'gp_seed');
  }
  assert.ok(turned, 'the seed came back as a hero shot');
  assert.equal(Hero.e.hp, Hero.e.maxHp, 'and the hero was not hit');
});

test('talents: 8 per class, two choices at 3, 6, 9 and 12, all named', () => {
  for (const tree of ['ew', 'gw', 'sw']) {
    for (const level of [3, 6, 9, 12]) {
      for (const choice of ['a', 'b']) {
        const id = tree + '_' + level + choice;
        const talent = Registry.get('talent', id);
        assert.ok(talent, id);
        assert.ok(
          (talent.mods && Object.keys(talent.mods).length) || (talent.flags && talent.flags.length),
          id + ' does something',
        );
        assert.ok(
          Registry.has('str', 'en:talent.' + id + '.name') && Registry.has('str', 'en:talent.' + id + '.desc'),
          id + ' strings',
        );
      }
    }
  }
  assert.equal(Registry.ids('talent').filter((id) => /^(ew|gw|sw)_/.test(id)).length, 24);
});

test('a Shardback turns shots from its front back as glints, and takes them from behind', () => {
  plain('emberwright');
  assert.ok(Hero.e);
  const enemy = Entities.spawn('shardback', Hero.e.x + 160, Hero.e.y, {});
  assert.ok(enemy);
  enemy.spawning = 0;
  enemy.facing = Math.PI;
  enemy.state = 'stalk';
  enemy.stun = 5; // stunned: it keeps facing the hero
  const hp = enemy.hp;
  Hero.shot(0, null);
  let glint = false;
  for (let i = 0; i < 30; i++) {
    simulate(1);
    if (live('enemy').some((shot) => shot.type === 'gp_glint')) glint = true;
  }
  assert.ok(glint, 'shot turned back');
  assert.equal(enemy.hp, hp, 'no damage from the front');
  enemy.facing = 0; // now its back is to the hero
  Hero.shot(0, null);
  simulate(30);
  assert.ok(enemy.hp < hp, 'damage from behind');
});

// Mirrors: the way in is the face of the tile the shot crossed, as the wall
// bounce picks its normal; the shot then snaps to the tile center and leaves in an exact cardinal direction.
/**
 * @param {number} x where the hero stands
 * @param {number} y where the hero stands
 * @param {number} dx the aim
 * @param {number} dy the aim
 * @returns {ReturnType<typeof live>[number] | null} the shot on the first step after it turned, or null
 */
function mirrorShot(x, y, dx, dy) {
  plain('gladewatch', ['prism'], 'zz_gp_t_mirror');
  Hero.place(x, y);
  Hero.shot(Math.atan2(dy, dx), null);
  const startAngle = live()[0].angle;
  for (let i = 0; i < 40; i++) {
    simulate(1);
    const shot = live()[0];
    if (!shot) return null;
    if (Math.abs(shot.angle - startAngle) > 1e-6) return shot; // the first step after it turned
  }
  return null;
}
test('a shot straight into a mirror turns at the tile center, exactly cardinal', () => {
  const shot = mirrorShot(6.5 * TILE, 7.5 * TILE, 1, 0); // east into '/': leaves north
  assert.ok(shot, 'reached the mirror');
  close(shot.vx, 0, 1e-6, 'vx');
  assert.ok(shot.vy < 0, 'north');
  close(shot.x, 12.5 * TILE, 1e-6, 'leaves along the tile center line');
});
test('a steep shot into the side of a mirror turns by the face it entered', () => {
  // From below and left, mostly north (dy three times dx), it crosses the mirror tile's west face.
  const shot = mirrorShot(11.75 * TILE, 8.5 * TILE, 1, -3);
  assert.ok(shot, 'reached the mirror');
  close(shot.vx, 0, 1e-6, 'vx');
  close(shot.x, 12.5 * TILE, 1e-6, 'leaves along the tile center line');
  assert.ok(
    shot.vy < 0,
    'entered moving east through the west face, so "/" sends it north (the old rule sent it east)',
  );
});

// The Stonewarden's side shards stop at a puzzle piece without acting on it (puzzle: false), so one fan flips a
// toggle crystal once. Aimed 4 degrees off, from 140 px: the middle shard and the -3 degree side shard both reach it.
test('one Stonewarden fan flips a toggle crystal once', () => {
  plain('stonewarden', [], 'zz_gp_t_crystal');
  assert.ok(Play.room);
  const crystal =
    Registry.get('room', 'zz_gp_t_crystal') && Play.room.puzzle.objects.find((object) => object.type === 'switch');
  assert.ok(crystal, 'the crystal');
  assert.equal(crystal.on, false, 'off at the start');
  Hero.place(8.5 * TILE, 7.5 * TILE);
  Hero.fire((4 * Math.PI) / 180);
  simulate(60);
  assert.equal(crystal.on, true, 'on after one fan (two shards reached it; only the middle one flips it)');
});
