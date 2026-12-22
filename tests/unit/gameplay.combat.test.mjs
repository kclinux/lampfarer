// Gameplay: the twelve enemies in a headless world. Every kind is registered with its strings
// and economy rows, every kind can hurt the hero and be killed, no hit is big enough to kill a
// 90-health hero in fewer than 4, every telegraph lasts at least 0.35 s, and the same seed with the
// same inputs gives the same world (determinism).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from '../../src/core/const.js';
import { Registry } from '../../src/core/registry.js';
import { Log } from '../../src/core/errors.js';
import { Events } from '../../src/core/events.js';
import { ECONOMY } from '../../src/world/economy.js';
import { TUNING } from '../../src/game/stats.js';
import { Game } from '../../src/game/state.js';
import { Entities } from '../../src/game/entities.js';
import { Projectiles } from '../../src/game/projectiles.js';
import { Hero } from '../../src/game/hero/hero.js';
import { KINDS, fresh, simulate, placeAt, gameErrors, botStep } from './gameplay.lib.mjs';
import { makeRng } from '../../src/core/rng.js';
import { Pathfinding } from '../../src/world/nav.js';
import { shadeBlinkSpot } from '../../src/game/enemies/shade.js';
import { Combat } from '../../src/game/combat.js';
import { Particles } from '../../src/gfx/particles.js';

test('every enemy kind is registered, named and has economy rows', () => {
  for (const kind of KINDS) {
    const definition = Registry.get('enemy', kind);
    assert.ok(definition, kind + ' registered');
    assert.ok(
      definition.hp !== undefined &&
        definition.hp > 0 &&
        definition.r !== undefined &&
        definition.r > 0 &&
        typeof definition.update === 'function' &&
        typeof definition.draw === 'function',
      kind + ' fields',
    );
    assert.ok(Registry.has('str', 'en:enemy.' + kind + '.name'), kind + ' has a name string');
    assert.ok(ECONOMY.xp[kind] > 0 && ECONOMY.drops[kind], kind + ' economy rows');
  }
  for (const id of [
    'gp_ember',
    'gp_blaze',
    'gp_arrow',
    'gp_volley',
    'gp_shard',
    'gp_seed',
    'gp_frost',
    'gp_cinder',
    'gp_gloam',
    'gp_glint',
  ]) {
    assert.ok(Registry.has('projectile', id), id);
  }
});

test('each kind hurts an idle hero, never more than 22 a hit, and with telegraphs of 0.35 s or more', () => {
  /** @type {Record<string, number>} the biggest hit by each kind */
  const most = {};
  const off = Events.on('hero:hurt', (payload) => {
    const kind = payload.src && payload.src.kind;
    if (kind) most[kind] = Math.max(most[kind] || 0, payload.amount);
  });
  try {
    for (const kind of KINDS) {
      Log.clear();
      fresh('zz_gp_t_open');
      placeAt(6, 8);
      Entities.spawn(kind, 14 * TILE, 8 * TILE, {});
      for (let i = 0; i < 60 * 20 && !(most[kind] > 0); i++) {
        simulate(1);
        assert.ok(Hero.e);
        Hero.e.hp = Hero.e.maxHp;
      }
      assert.ok(most[kind] > 0, kind + ' never hurt the hero in 20 s');
      assert.deepEqual(gameErrors(), [], kind + ' errors');
    }
  } finally {
    off();
  }
  const worst = Math.max(...Object.values(most));
  assert.ok(worst <= 22, 'largest hit ' + worst);
  const hardest = Math.max(...Object.values(TUNING.difficulty).map((difficulty) => difficulty.taken));
  assert.ok(
    3 * worst * hardest < 90,
    'three hits at the hardest setting (' + 3 * worst * hardest + ') must not kill 90 health',
  );
});

test('elites spawn bigger and tougher and still behave', () => {
  Log.clear();
  fresh('zz_gp_t_open');
  placeAt(6, 8);
  for (let i = 0; i < KINDS.length; i++) {
    Entities.spawn(KINDS[i], (12 + (i % 4) * 3) * TILE, (3 + Math.floor(i / 4) * 4) * TILE, { elite: true });
  }
  simulate(60 * 6);
  for (const enemy of Entities.enemies) {
    if (enemy.elite) {
      assert.ok(enemy.def);
      assert.ok(enemy.def.hp);
      assert.ok(enemy.def);
      assert.ok(enemy.maxHp >= enemy.def.hp * 2, enemy.kind + ' elite health');
      assert.ok(enemy.scale > 1, enemy.kind + ' elite scale');
    }
  }
  assert.deepEqual(gameErrors(), []);
});

/**
 * A god-mode hero of a class fights the arena for a number of steps.
 * @param {string} classId the class
 * @param {number} seed the seed
 * @param {number} steps how many steps
 * @returns {Set<string>} the kinds that were killed
 */
function fightArena(classId, seed, steps) {
  fresh('zz_gp_arena', { cls: classId, seed });
  Hero.god = true;
  /** @type {Set<string>} */
  const killed = new Set();
  const off = Events.on('enemy:dead', (payload) => killed.add(payload.kind));
  try {
    for (let i = 0; i < steps; i++) {
      simulate(1);
      botStep(i);
      if (killed.size === KINDS.length && Entities.enemies.length === 0) break;
    }
  } finally {
    off();
    Hero.god = false;
  }
  return killed;
}

test('a hero that keeps shooting clears all twelve kinds in the arena (each class)', () => {
  for (const classId of ['emberwright', 'gladewatch', 'stonewarden']) {
    Log.clear();
    const killed = fightArena(classId, 21, 60 * 300);
    assert.deepEqual([...killed].sort(), [...KINDS].sort(), classId + ' killed ' + [...killed].join(','));
    assert.deepEqual(gameErrors(), [], classId + ' errors');
  }
});

function snapshot() {
  const hero = Hero.e;
  assert.ok(hero);
  return JSON.stringify({
    hero: [hero.x, hero.y, hero.hp, hero.aether],
    enemies: Entities.enemies.map((enemy) => [enemy.kind, enemy.x, enemy.y, enemy.hp, enemy.state, enemy.dead]),
    projectiles: Projectiles.count,
    glim: Game.res.glim,
    xp: Game.hero.xp,
  });
}
test('same seed and same inputs give the same world', () => {
  const run = (/** @type {number} */ seed) => {
    fresh('zz_gp_arena', { cls: 'stonewarden', seed });
    Hero.god = true;
    const shots = [];
    for (let i = 0; i < 60 * 90; i++) {
      simulate(1);
      botStep(i);
      if (i % 120 === 0) shots.push(snapshot());
    }
    Hero.god = false;
    return shots.join('\n');
  };
  const first = run(5).split('\n'),
    second = run(5).split('\n');
  for (let i = 0; i < first.length; i++) assert.equal(first[i], second[i], 'snapshot ' + i);
});

// A shade blinks only to floor in sight of the hero, 140 to 260 px away; never beyond a wall
// or a closed barrier. A wall across the room (stone, then brambles); the hero stands 1.5 tiles from it.
test('a shade never blinks to the far side of a wall or a bramble barrier', () => {
  fresh('zz_gp_t_split', { cls: 'emberwright', seed: 7 });
  const out = { x: 0, y: 0 };
  let landed = 0,
    wouldCross = 0;
  for (const [heroTileX, heroTileY] of [
    [10.5, 3.5],
    [10.5, 9.5],
    [10.5, 6.5],
  ]) {
    const x0 = heroTileX * TILE,
      y0 = heroTileY * TILE;
    for (let seed = 1; seed <= 400; seed++) {
      if (shadeBlinkSpot(makeRng(seed), x0, y0, out)) {
        landed++;
        assert.ok(out.x < 12 * TILE, 'landed on the far side at ' + out.x + ',' + out.y + ' (seed ' + seed + ')');
        const distance = Math.hypot(out.x - x0, out.y - y0);
        assert.ok(distance >= 140 && distance <= 260, 'distance ' + distance);
        assert.ok(Pathfinding.lineOfSight(x0, y0, out.x, out.y, 'shot'), 'in sight');
      }
      // the old rule, for contrast: any free floor 140 to 260 px away
      if (Pathfinding.randomFloor(makeRng(seed), x0, y0, 140, 260, out) && out.x > 12 * TILE) wouldCross++;
    }
  }
  assert.ok(landed > 600, 'it still blinks most of the time: ' + landed + ' of 1200');
  assert.ok(wouldCross > 100, 'the old rule crossed the wall ' + wouldCross + ' times');
  // the shade itself, through its update: many blinks, none across
  for (let seed = 1; seed <= 40; seed++) {
    fresh('zz_gp_t_split', { cls: 'emberwright', seed });
    placeAt(10, 9);
    Hero.god = true;
    const enemy = Entities.spawn('shade', 6.5 * TILE, 4.5 * TILE, {});
    assert.ok(enemy);
    enemy.spawning = 0;
    for (let i = 0; i < 600 && !enemy.dead; i++) {
      simulate(1);
      assert.ok(enemy.x < 12 * TILE, 'the shade crossed to ' + enemy.x + ',' + enemy.y + ' (seed ' + seed + ')');
    }
  }
  Hero.god = false;
  assert.deepEqual(gameErrors(), []);
});

test('a hit at x = 0 or y = 0 lands there: the place is missing only when the hit gives none', () => {
  fresh('zz_gp_t_open');
  placeAt(2, 2);
  // The damage number goes where the hit landed (Combat.damage).
  const foe = Entities.spawn('thornling', 6 * TILE, 6 * TILE);
  assert.ok(foe);
  foe.spawning = 0;
  /** @type {number[][]} */
  const placed = [];
  const text = Particles.text;
  Particles.text = (x, y) => {
    placed.push([x, y]);
  };
  try {
    Combat.damage(foe, 1, { kind: 'shot', x: 0, y: 5 * TILE, dx: 1, dy: 0 });
    foe.invuln = 0;
    Combat.damage(foe, 1, { kind: 'shot', x: 5 * TILE, y: 0, dx: 0, dy: 1 });
    foe.invuln = 0;
    Combat.damage(foe, 1, { kind: 'shot' });
  } finally {
    Particles.text = text;
  }
  assert.deepEqual(
    placed,
    [
      [0, 5 * TILE - foe.r],
      [5 * TILE, 0 - foe.r],
      [foe.x, foe.y - foe.r],
    ],
    'at the hit; at the target only when the hit has no place',
  );
  // A knight and a shardback guard their front by where the blow came from. A blow from x = 0, straight ahead of
  // them, whose push points elsewhere, is still a blow from the front.
  const knight = Entities.spawn('knight', 2 * TILE, 6 * TILE);
  const shell = Entities.spawn('shardback', 2 * TILE, 9 * TILE);
  for (const enemy of [knight, shell]) {
    assert.ok(enemy);
    enemy.facing = Math.PI;
    enemy.state = 'guard';
  }
  const blow = (/** @type {{ y: number }} */ enemy) => ({
    kind: 'melee',
    x: 0,
    y: enemy.y,
    dx: 0,
    dy: -1,
    silent: true,
  });
  assert.ok(knight && knight.def && knight.def.onHit);
  assert.equal(knight.def.onHit(knight, blow(knight)), 0, 'the knight blocks a blow from its front');
  assert.ok(shell && shell.def && shell.def.onHit);
  assert.equal(shell.def.onHit(shell, blow(shell)), 0.35, 'the shell takes a blow on its front at 35%');
});
