// Enemy art helpers (debug build only): __LF.extensions.enart. For screenshot scripts:
// stand an enemy of any kind anywhere, put it in a pose, stand the hero beside it for a size check, and hang
// shots of any kind in the air side by side.
// Nothing here is used by a test, and nothing here runs unless a script calls it.
import { isObjectLike } from '../../core/const.js';
import { defineDebug } from '../../core/debug.js';
import { Entities } from '../entities.js';
import { Behavior } from '../ai.js';
import { Hero } from '../hero/hero.js';
import { Projectiles } from '../projectiles.js';

/**
 * An enemy of the room by its id.
 * @param {number} id the entity id
 * @returns {import('../entities.js').Entity | null} the enemy, or null when there is none
 */
function byId(id) {
  const enemies = Entities.enemies;
  for (let i = 0; i < enemies.length; i++) if (enemies[i].id === id) return enemies[i];
  return null;
}

/** The helpers under __LF.extensions.enart. */
const helpers = {
  /**
   * An enemy at a world point, already faded in.
   * @param {string} kind the enemy kind
   * @param {number} x world x
   * @param {number} y world y
   * @param {unknown} [elite] true for an elite
   * @returns {number} its id, or 0 if it could not be made
   */
  spawn(kind, x, y, elite) {
    const enemy = Entities.spawn(kind, x, y, { elite: elite === true, warn: false });
    return enemy ? enemy.id : 0;
  },
  // Remove every enemy in the room (takes effect at the next step).
  clear() {
    const enemies = Entities.enemies;
    for (let i = 0; i < enemies.length; i++) if (!enemies[i].boss && !enemies[i].part) Entities.remove(enemies[i]);
    return true;
  },
  /**
   * Puts an enemy in a state. For composing a shot only.
   * @param {number} id the enemy's id
   * @param {{ state?: unknown, t?: unknown, facing?: unknown, z?: unknown, flash?: unknown, stun?: unknown,
   *   knockback?: unknown, data?: Record<string, unknown> }} [options] what to set: knockback as [x, y], data as
   *   { name: value }; anything of the wrong type is left as it is
   * @returns {boolean} false when there is no such enemy or no options
   */
  pose(id, options) {
    const enemy = byId(id);
    if (!enemy || !options) return false;
    if (typeof options.state === 'string') Behavior.setState(enemy, options.state);
    if (typeof options.t === 'number') enemy.t = options.t;
    if (typeof options.facing === 'number') enemy.facing = options.facing;
    if (typeof options.z === 'number') enemy.z = options.z;
    if (typeof options.flash === 'number') enemy.flash = options.flash;
    if (typeof options.stun === 'number') enemy.stun = options.stun;
    if (Array.isArray(options.knockback)) {
      enemy.kbx = +options.knockback[0] || 0;
      enemy.kby = +options.knockback[1] || 0;
    }
    // An enemy's data is null until its init, then an object (each kind's typedef in src/game/enemies/).
    if (options.data && isObjectLike(enemy.data)) {
      const fields = enemy.data;
      for (const key of Object.keys(options.data)) fields[key] = options.data[key];
    }
    enemy.px = enemy.x;
    enemy.py = enemy.y;
    enemy.vx = 0;
    enemy.vy = 0;
    return true;
  },
  /**
   * Stands the hero at a world point.
   * @param {number} x world x
   * @param {number} y world y
   * @param {unknown} [facing] radians; 0 when not a number
   * @returns {boolean} false before the hero is made
   */
  hero(x, y, facing) {
    if (!Hero.e) return false;
    Hero.place(x, y);
    Hero.face(typeof facing === 'number' ? facing : 0);
    return true;
  },
  /**
   * A shot of any kind hanging at a world point (it barely moves and does no damage), turned to an angle. For a look
   * at shots side by side.
   * @param {string} type the projectile kind
   * @param {number} x world x
   * @param {number} y world y
   * @param {number} [angle] radians; 0 when left out
   * @param {unknown} [team] 'hero', else it is the enemy's
   * @returns {boolean} true when it was made
   */
  shot(type, x, y, angle, team) {
    return !!Projectiles.fire({
      type,
      team: team === 'hero' ? 'hero' : 'enemy',
      x,
      y,
      angle: angle || 0,
      speed: 0.5,
      range: 99999,
      damage: 0,
      knockback: 0,
    });
  },
  // What is in the room: [{ id, kind, x, y, state, elite }].
  list() {
    return Entities.enemies
      .filter(function (enemy) {
        return !enemy.dead;
      })
      .map(function (entity) {
        return {
          id: entity.id,
          kind: entity.kind,
          x: Math.round(entity.x),
          y: Math.round(entity.y),
          state: entity.state,
          elite: entity.elite,
        };
      });
  },
};
/** @typedef {typeof helpers} EnemyArtDebug The enemy art's screenshot helpers, __LF.extensions.enart (DebugGroups) */

defineDebug('enart', helpers);
