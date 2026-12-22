// AI helpers (ARCHITECTURE 3.17): movement, aiming, shooting and timers that enemy and boss definitions call from
// their update(). They allocate nothing per call; the scratch objects below are reused.
import { angleDifference, TAU } from '../core/mathx.js';
import { Rng } from '../core/rng.js';
import { Time } from '../core/clock.js';
import { Collide } from '../world/collide.js';
import { Pathfinding } from '../world/nav.js';
import { Entities } from './entities.js';
import { Projectiles } from './projectiles.js';

/** @typedef {import('./entities.js').Entity} Entity */
/** @typedef {import('./projectiles.js').ProjectileSpec} ProjectileSpec */

const dir = { x: 0, y: 0 }; // the flood-field step chase() reads
// The one projectile spec fire() fills; KEYS lets it clear every field before each shot.
/** @type {ProjectileSpec} */
const spec = {
  type: '',
  team: 'enemy',
  src: null,
  x: 0,
  y: 0,
  angle: 0,
  speed: 200,
  range: 400,
  damage: 10,
  pierce: 0,
  bounce: 0,
  mirrors: false,
  kindle: false,
  critical: false,
  knockback: 120,
  status: null,
  arc: null,
  homing: 0,
  onHit: null,
  onEnd: null,
  data: null,
};
const KEYS = Object.keys(spec);
/**
 * A speed as slowed by the entity's slow status.
 * @param {Entity} entity the entity
 * @param {number} speed px/s
 * @returns {number} the slowed speed
 */
function speedOf(entity, speed) {
  return speed * (entity.slowT > 0 ? entity.slowK : 1);
}
/**
 * Moves along a unit direction at a (slowed) speed for one step.
 * @param {Entity} entity the entity
 * @param {number} dx direction x
 * @param {number} dy direction y
 * @param {number} speed px/step before the slow
 * @param {number} dt step length, seconds
 * @returns {number} Collide.move's wall flags
 */
function go(entity, dx, dy, speed, dt) {
  const step = speedOf(entity, speed);
  entity.vx = dx * step;
  entity.vy = dy * step;
  return Collide.move(entity, entity.vx * dt, entity.vy * dt);
}

/** The AI helpers. `e` is always the enemy entity, `dt` the step length in seconds. */
export const Behavior = {
  /**
   * Moves an entity into a named state and restarts its state clock `e.t`.
   * @param {Entity} entity the entity
   * @param {string} name the state, chosen by the definition
   */
  setState(entity, name) {
    entity.state = name;
    entity.t = 0;
  },
  /**
   * Distance from an entity to the hero.
   * @param {Entity} entity the entity
   * @returns {number} the distance in px, or Infinity when there is no hero
   */
  heroDistance(entity) {
    const hero = Entities.hero;
    if (!hero) return Infinity;
    const dx = hero.x - entity.x,
      dy = hero.y - entity.y;
    return Math.sqrt(dx * dx + dy * dy);
  },
  /**
   * Angle from an entity to the hero.
   * @param {Entity} entity the entity
   * @returns {number} radians; the entity's facing when there is no hero
   */
  heroAngle(entity) {
    const hero = Entities.hero;
    return hero ? Math.atan2(hero.y - entity.y, hero.x - entity.x) : entity.facing;
  },
  /**
   * Whether an entity can see the living hero: within range and with a clear line for shots.
   * @param {Entity} entity the entity
   * @param {number} [maxDistance] how far it can see; no limit when left out
   * @returns {boolean} true when it sees the hero
   */
  sees(entity, maxDistance) {
    const hero = Entities.hero;
    if (!hero || hero.dead) return false;
    if (maxDistance !== undefined && Behavior.heroDistance(entity) > maxDistance) return false;
    return Pathfinding.lineOfSight(entity.x, entity.y, hero.x, hero.y, 'shot');
  },
  /**
   * Turns an entity toward an angle, by the short way round.
   * @param {Entity} entity the entity
   * @param {number} angle the angle to face, radians
   * @param {number} [turnRate] radians per second; Infinity or left out turns at once
   * @param {number} [dt] step length; with a turn rate and no step length it does not turn
   */
  face(entity, angle, turnRate, dt) {
    if (turnRate === Infinity || turnRate === undefined) {
      entity.facing = angle;
      return;
    }
    const difference = angleDifference(entity.facing, angle),
      maxTurn = turnRate * (dt || 0);
    entity.facing += difference > maxTurn ? maxTurn : difference < -maxTurn ? -maxTurn : difference;
  },
  /**
   * Moves straight toward a point, sliding along walls, and faces the way it moves.
   * @param {Entity} entity the entity
   * @param {number} x target x
   * @param {number} y target y
   * @param {number} speed px per second, before slowing
   * @param {number} dt step length
   * @returns {boolean} true once within 4 px, or when this step reaches the point
   */
  seek(entity, x, y, speed, dt) {
    const dx = x - entity.x,
      dy = y - entity.y,
      len = Math.sqrt(dx * dx + dy * dy);
    if (len < 4) {
      entity.vx = 0;
      entity.vy = 0;
      return true;
    }
    const step = speedOf(entity, speed) * dt;
    if (step >= len) {
      Collide.move(entity, dx, dy);
      return true;
    }
    go(entity, dx / len, dy / len, speed, dt);
    entity.facing = Math.atan2(dy, dx);
    return false;
  },
  /**
   * Moves toward the hero: straight when the way is clear (or the entity is a ghost), otherwise along the shared
   * flood field around walls, for walking or flying.
   * @param {Entity} entity the entity
   * @param {number} speed px per second, before slowing
   * @param {number} dt step length
   * @returns {boolean} false when the hero is dead, missing or cannot be reached
   */
  chase(entity, speed, dt) {
    const hero = Entities.hero;
    if (!hero || hero.dead) return false;
    if (
      entity.move === 'ghost' ||
      Pathfinding.lineOfSight(entity.x, entity.y, hero.x, hero.y, entity.move === 'fly' ? 'fly' : 'walk')
    ) {
      Behavior.seek(entity, hero.x, hero.y, speed, dt);
      return true;
    }
    if (!Pathfinding.fieldDir(Pathfinding.heroField(entity.move === 'fly' ? 'fly' : 'walk'), entity.x, entity.y, dir)) {
      return false;
    }
    go(entity, dir.x, dir.y, speed, dt);
    entity.facing = Math.atan2(dir.y, dir.x);
    return true;
  },
  /**
   * Moves straight away from the hero and faces that way.
   * @param {Entity} entity the entity
   * @param {number} speed px per second, before slowing
   * @param {number} dt step length
   */
  flee(entity, speed, dt) {
    const angle = Behavior.heroAngle(entity) + Math.PI;
    go(entity, Math.cos(angle), Math.sin(angle), speed, dt);
    entity.facing = angle;
  },
  /**
   * Keeps the hero at a distance between min and max: closes in when too far, backs off when too near, and inside
   * the band strafes sideways at 0.4 of the speed while facing the hero. Odd and even ids strafe opposite ways, so a
   * group spreads out.
   * @param {Entity} entity the entity
   * @param {number} min nearest distance, px
   * @param {number} max farthest distance, px
   * @param {number} speed px per second, before slowing
   * @param {number} dt step length
   */
  keepRange(entity, min, max, speed, dt) {
    const distance = Behavior.heroDistance(entity),
      angle = Behavior.heroAngle(entity);
    if (distance > max) {
      if (!Behavior.chase(entity, speed, dt)) go(entity, Math.cos(angle), Math.sin(angle), speed, dt);
    } else if (distance < min) Behavior.flee(entity, speed, dt);
    else {
      const side = angle + (Math.PI / 2) * (entity.id & 1 ? 1 : -1);
      go(entity, Math.cos(side), Math.sin(side), speed * 0.4, dt);
      entity.facing = angle;
    }
  },
  /**
   * Idle drift: every 1 to 3 seconds picks a point within 60 px of the spawn point and walks to it. Draws from the
   * game random stream, so it replays the same.
   * @param {Entity} entity the entity; keeps its drift state in `e.cd`
   * @param {number} speed px per second, before slowing
   * @param {number} dt step length
   */
  wander(entity, speed, dt) {
    if (!entity.cd) entity.cd = {};
    if (entity.cd._wt === undefined || entity.cd._wt <= 0) {
      entity.cd._wt = 1 + Rng.game.next() * 2;
      const angle = Rng.game.next() * TAU,
        reach = Rng.game.next() * 60;
      entity.cd._wx = entity.homeX + Math.cos(angle) * reach;
      entity.cd._wy = entity.homeY + Math.sin(angle) * reach;
    }
    entity.cd._wt -= dt;
    Behavior.seek(entity, entity.cd._wx, entity.cd._wy, speed, dt);
  },
  /**
   * One step of a committed charge in a fixed direction.
   * @param {Entity} entity the entity
   * @param {number} angle direction, radians
   * @param {number} speed px per second, before slowing
   * @param {number} dt step length
   * @returns {boolean} true when it hit a wall this step
   */
  dashTo(entity, angle, speed, dt) {
    entity.facing = angle;
    return go(entity, Math.cos(angle), Math.sin(angle), speed, dt) !== 0;
  },
  /**
   * An aim angle that leads the hero's movement by the shot's flight time, capped at one second.
   * @param {Entity} shooter the shooter
   * @param {number} shotSpeed the shot's speed, px per second; 0 or less aims straight at the hero
   * @returns {number} radians; the shooter's facing when there is no hero
   */
  lead(shooter, shotSpeed) {
    const hero = Entities.hero;
    if (!hero) return shooter.facing;
    const distance = Behavior.heroDistance(shooter),
      lead = shotSpeed > 0 ? Math.min(1, distance / shotSpeed) : 0;
    return Math.atan2(hero.y + hero.vy * lead - shooter.y, hero.x + hero.vx * lead - shooter.x);
  },
  /**
   * Fires an enemy projectile from the entity: Projectiles.fire with team, source and position filled in, speed 200,
   * range 400 and the definition's damage (10 when it has none) unless `s` says otherwise.
   * @param {Entity} shooter the shooter
   * @param {number} angle direction, radians
   * @param {Partial<ProjectileSpec>} [shotSpec] spec fields to set, as Projectiles.fire takes them
   * @returns {import('./projectiles.js').Projectile | null} the projectile, or null when the pool is full
   */
  fire(shooter, angle, shotSpec) {
    /** @type {Record<string, unknown>} the spec, by field name, for the two copies below */
    const fields = spec;
    for (let i = 0; i < KEYS.length; i++) fields[KEYS[i]] = undefined;
    spec.type = '';
    spec.team = 'enemy';
    spec.src = shooter;
    spec.x = shooter.x;
    spec.y = shooter.y;
    spec.angle = angle;
    spec.speed = 200;
    spec.range = 400;
    spec.damage = (shooter.def && shooter.def.dmg) || 10;
    if (shotSpec) {
      /** @type {Readonly<Record<string, unknown>>} */
      const given = shotSpec;
      for (const key in given) if (Object.prototype.hasOwnProperty.call(given, key)) fields[key] = given[key];
    }
    return Projectiles.fire(spec);
  },
  /**
   * Fires count shots spread evenly across an arc centered on an angle.
   * @param {Entity} shooter the shooter
   * @param {number} angle center direction, radians
   * @param {number} count how many shots
   * @param {number} spread the whole arc, radians
   * @param {Partial<ProjectileSpec>} [shotSpec] spec fields for every shot, as fire() takes them
   */
  fan(shooter, angle, count, spread, shotSpec) {
    for (let i = 0; i < count; i++) {
      Behavior.fire(shooter, angle + (count > 1 ? (i / (count - 1) - 0.5) * spread : 0), shotSpec);
    }
  },
  /**
   * A repeating timer per entity and key: true once every `seconds` seconds, the first time `seconds` after the first
   * call. Call it on every update, because it counts down by the step length.
   * @param {Entity} entity the entity; keeps its timers in `e.cd`
   * @param {string} key the timer's name
   * @param {number} seconds the period, seconds
   * @returns {boolean} true on the step the period runs out
   */
  cooldown(entity, key, seconds) {
    if (!entity.cd) entity.cd = {};
    const left = entity.cd[key] === undefined ? seconds : entity.cd[key];
    if (left <= 0) {
      entity.cd[key] = seconds;
      return true;
    }
    entity.cd[key] = left - Time.dt;
    return false;
  },
};
