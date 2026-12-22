// Shared set-up for the gameplay unit tests: loads the gameplay content into the registry and
// gives a headless world to fight in. Not a test file itself.
import assert from 'node:assert/strict';
import { TILE } from '../../src/core/const.js';
import { Registry, defineRoom } from '../../src/core/registry.js';
import { Log } from '../../src/core/errors.js';
import { Game, State } from '../../src/game/state.js';
import { Play } from '../../src/game/play.js';
import { Hero } from '../../src/game/hero/hero.js';
import '../../src/game/hero/classes.js';
import '../../src/game/hero/talents.js';
import '../../src/game/projectiles/gp_shots.js';
import '../../src/story/strings/gameplay.js';
import arena from '../../src/world/rooms/zz_gp_arena.js';

/** The twelve enemy kinds of the gameplay content; each module is loaded below. */
export const KINDS = /** @type {const} */ ([
  'thornling',
  'spitter',
  'boar',
  'wisp',
  'bat',
  'shardback',
  'frostcaster',
  'imp',
  'hound',
  'golem',
  'knight',
  'shade',
]);
for (const kind of KINDS) await import('../../src/game/enemies/' + kind + '.js');

Log.quiet = true;
Play.headless = true;

// An empty copy of the arena, and a plain walled room with a free row for shot tests.
if (!Registry.has('room', 'zz_gp_t_open')) defineRoom(Object.assign({}, arena, { id: 'zz_gp_t_open', objects: [] }));
if (!Registry.has('room', 'zz_gp_arena')) defineRoom(arena);

/**
 * Starts a new game in a room, headless, with seed 11 unless `options` says otherwise.
 * @param {string} roomId the room to start in (its default spawn)
 * @param {Parameters<typeof State.newGame>[0]} [options] options for State.newGame (class, seed, ...)
 * @returns {import('../../src/world/room.js').Room} the room in play
 * @throws {Error} when Play.start refuses the room
 */
export function fresh(roomId, options) {
  State.newGame(Object.assign({ seed: 11 }, options || {}));
  Game.pos.room = roomId;
  Game.pos.spawn = 'default';
  Game.respawn.room = roomId;
  Game.respawn.spawn = 'default';
  if (!Play.start() || !Play.room) throw new Error('Play.start failed for ' + roomId);
  return Play.room;
}
/**
 * Runs the world for `steps` steps, as the play scene does.
 * @param {number} steps the number of steps
 */
export function simulate(steps) {
  for (let i = 0; i < steps; i++) Play.simulate();
}
/**
 * Puts the hero in the middle of a tile.
 * @param {number} tileX the tile column
 * @param {number} tileY the tile row
 * @returns {void}
 */
export const placeAt = (tileX, tileY) => Hero.place((tileX + 0.5) * TILE, (tileY + 0.5) * TILE);
/**
 * The errors logged so far that are about the game (the headless runner has no scenes, so those are left out).
 * @returns {string[]} their messages
 */
export function gameErrors() {
  return Log.errors.filter((error) => !/unknown scene/.test(error.msg)).map((error) => error.msg);
}

// A simple fighting bot for the arena: shoot the nearest enemy five times a second, use the skill when
// one is close, walk round pillars to see it (grid path), keep 90..220 px away. Returns nothing.
import { Entities } from '../../src/game/entities.js';
import { Collide } from '../../src/world/collide.js';
import { Pathfinding } from '../../src/world/nav.js';
const route = new Int16Array(400);
/**
 * One step of the simple fighting bot described above.
 * @param {number} step the step number; the bot shoots on every 12th step and tries the skill on every 30th
 */
export function botStep(step) {
  const hero = Hero.e;
  assert.ok(hero && Hero.stats, 'the bot needs a hero in play');
  const target = Entities.nearest(hero.x, hero.y, 'enemy', 40 * TILE);
  if (!target) return;
  const dx = target.x - hero.x,
    dy = target.y - hero.y,
    length = Math.hypot(dx, dy) || 1;
  const see = Pathfinding.lineOfSight(hero.x, hero.y, target.x, target.y, 'shot');
  if (step % 12 === 0 && see) {
    const angle = Math.atan2(dy, dx);
    Hero.face(angle);
    Hero.fire(angle);
  }
  if (step % 30 === 0 && see && length < 140 && hero.aether >= Hero.stats.skillCost) {
    const classDefinition = Hero.heroClass();
    if (classDefinition && classDefinition.skill && classDefinition.skill.use(Hero, Hero.stats)) {
      hero.aether -= Hero.stats.skillCost;
    }
  }
  let moveX = 0,
    moveY = 0;
  if (!see || length > 220) {
    const pathLength = Pathfinding.path(hero.x, hero.y, target.x, target.y, 'walk', route);
    if (pathLength > 0) {
      const toStepX = (route[0] + 0.5) * TILE - hero.x,
        toStepY = (route[1] + 0.5) * TILE - hero.y,
        stepLength = Math.hypot(toStepX, toStepY) || 1;
      moveX = toStepX / stepLength;
      moveY = toStepY / stepLength;
    } else {
      moveX = dx / length;
      moveY = dy / length;
    }
  } else if (length < 90) {
    moveX = -dx / length;
    moveY = -dy / length;
  }
  if (moveX || moveY) Collide.move(hero, moveX * 2.5, moveY * 2.5);
}

// A walled room with one mirror ('/') at 12,7 for the shot-geometry tests.
if (!Registry.has('room', 'zz_gp_t_mirror')) {
  const rows = ['#'.repeat(24)];
  for (let y = 1; y <= 12; y++) {
    rows.push('#' + (y === 7 ? '.'.repeat(11) + 'k' + '.'.repeat(10) : '.'.repeat(22)) + '#');
  }
  rows.push('#'.repeat(24));
  defineRoom({
    id: 'zz_gp_t_mirror',
    name: 'zz_gp_t_mirror',
    region: 'thornwood',
    w: 24,
    h: 14,
    layout: rows,
    legend: { k: { tile: 'floor', obj: { type: 'mirror', orient: '/', fixed: true } } },
    objects: [],
    spawns: { default: [2, 2] },
    props: {},
    hints: [],
    onEnter: null,
  });
}
// A wall across the room at column 12: stone in rows 1 to 6, brambles (a closed barrier) in rows 7 to 12. The
// hero's side is x < 12; nothing may blink onto the far side.
if (!Registry.has('room', 'zz_gp_t_split')) {
  const rows = ['#'.repeat(24)];
  for (let y = 1; y <= 12; y++) rows.push('#' + '.'.repeat(11) + (y <= 6 ? '#' : '%') + '.'.repeat(10) + '#');
  rows.push('#'.repeat(24));
  defineRoom({
    id: 'zz_gp_t_split',
    name: 'zz_gp_t_split',
    region: 'hollow',
    w: 24,
    h: 14,
    layout: rows,
    objects: [],
    spawns: { default: [2, 2] },
    props: {},
    hints: [],
    onEnter: null,
  });
}
// One toggle crystal at (12, 7): the Stonewarden's fan must flip it once, not once per shard that reaches it.
if (!Registry.has('room', 'zz_gp_t_crystal')) {
  const rows = ['#'.repeat(24)];
  for (let y = 1; y <= 12; y++) {
    rows.push('#' + (y === 7 ? '.'.repeat(11) + 'c' + '.'.repeat(10) : '.'.repeat(22)) + '#');
  }
  rows.push('#'.repeat(24));
  defineRoom({
    id: 'zz_gp_t_crystal',
    name: 'zz_gp_t_crystal',
    region: 'thornwood',
    w: 24,
    h: 14,
    layout: rows,
    legend: { c: { tile: 'floor', obj: { type: 'switch', group: 'A', mode: 'toggle' } } },
    objects: [],
    spawns: { default: [2, 2] },
    props: {},
    hints: [],
    onEnter: null,
  });
}
