// Combat (ARCHITECTURE 3.13): damage, healing, statuses, knockback and death for the hero and every enemy.
// Combat.damage is the whole pipeline: armor and boss parts, difficulty, crits, Second Wind, feedback, events, death.
import { Events } from '../core/events.js';
import { Rng } from '../core/rng.js';
import { clamp } from '../core/mathx.js';
import { Time } from '../core/clock.js';
import { Cue } from '../core/cue.js';
import { Log, messageOf } from '../core/errors.js';
import { Camera } from '../gfx/camera.js';
import { Particles } from '../gfx/particles.js';
import { Lights } from '../gfx/lights.js';
import { Post } from '../gfx/post.js';
import { Collide } from '../world/collide.js';
import { TUNING } from './stats.js';
import { Game, State } from './state.js';
import { Entities } from './entities.js';
import { Drops } from './drops.js';
import { Hero } from './hero/hero.js';

/** @typedef {import('./entities.js').Entity} Entity */
/**
 * A status a hit applies: burn [seconds, damage per second], slow [seconds, speed multiplier], stun seconds. The
 * pairs are often frozen constants, so they are read-only here.
 * @typedef {{ burn?: ReadonlyArray<number>, slow?: ReadonlyArray<number>, stun?: number }} HitStatus
 */
/**
 * A hit (ARCHITECTURE 3.13). A caller gives any subset; a hit with no place (x or y null or left out) lands on its
 * target.
 * @typedef {object} HitInfo
 * @property {string} [kind] 'shot', 'contact', 'melee', 'skill', 'burn', 'hazard', 'thorns', 'trail' or 'beam'
 * @property {Entity | null} [src] the attacking entity
 * @property {number | null} [x] the hit point, x
 * @property {number | null} [y] the hit point, y
 * @property {number} [dx] the unit hit direction, x
 * @property {number} [dy] the unit hit direction, y
 * @property {number} [knockback] knockback speed, px/s
 * @property {boolean} [critical] true: the attacker rolled a crit
 * @property {HitStatus | null} [status] the status it applies
 * @property {boolean} [silent] true: no feedback
 * @property {boolean} [force] kill() only: skip the target's onZero
 */

// The hit info used when a caller gives none: environmental damage with no source, place, push or sound. A hit with
// no place (x or y null or left out) lands on its target.
const NO_INFO = Object.freeze({
  kind: 'hazard',
  src: null,
  x: null,
  y: null,
  dx: 0,
  dy: 0,
  knockback: 0,
  critical: false,
  status: null,
  silent: false,
});
// Reused event payloads, so a hit allocates nothing.
/** @type {{ entity: Entity | null, amount: number, critical: boolean, kind: string }} */
const hurtEvent = { entity: null, amount: 0, critical: false, kind: '' };
/** @type {{ amount: number, kind: string, src: Entity | null, hp: number }} */
const heroHurtEvent = { amount: 0, kind: '', src: null, hp: 0 };
/** @type {{ entity: Entity | null, kind: string, elite: boolean, x: number, y: number, roomId: string, by: string | null }} */
const deadEvent = { entity: null, kind: '', elite: false, x: 0, y: 0, roomId: '', by: null };
const healEvent = { amount: 0, hp: 0 };
/** @type {Entity[]} */
const scratch = []; // hitArea()'s list of entities in range
let secondWindUsed = false; // Second Wind saves the hero once per room (DESIGN 4)

/**
 * Ends an entity. The hero's death is only counted and announced; play.js starts the death sequence on seeing it.
 * An enemy runs its onDeath, dissolves (unless the hit was silent), and drops loot and is counted (unless it is a
 * boss part). Removal waits for the next flush.
 * @param {Entity} target the entity
 * @param {HitInfo} info the hit that ended it
 */
function death(target, info) {
  target.dead = true;
  const room = Collide.room;
  if (target.team === 'hero') {
    Game.tally.deaths++;
    Cue.sfx('hero_death', target.x, target.y);
    Events.emit('hero:dead', { roomId: room ? room.id : '', src: info.src || null });
    return;
  }
  if (target.def && target.def.onDeath) {
    try {
      target.def.onDeath(target, room, info);
    } catch (error) {
      Log.error('onDeath of "' + target.kind + '" failed: ' + messageOf(error), error);
    }
  }
  if (!info.silent) {
    Particles.emit('death_dissolve', target.x, target.y, { scale: target.scale });
    Cue.sfx(target.elite ? 'elite_death' : 'enemy_death', target.x, target.y);
    Time.hitStop(target.elite ? TUNING.hitStopEliteKill : TUNING.hitStopKill);
  }
  if (!target.part) {
    Game.tally.kills++;
    State.touch();
    Drops.enemy(target);
    deadEvent.entity = target;
    deadEvent.kind = target.kind;
    deadEvent.elite = target.elite;
    deadEvent.x = target.x;
    deadEvent.y = target.y;
    deadEvent.roomId = room ? room.id : '';
    deadEvent.by = info.kind || null;
    Events.emit('enemy:dead', deadEvent);
  }
  Entities.remove(target);
}

// Entry grace: for the first second after the hero enters a room or respawns (60 steps of room time, Time.elapsed),
// nothing damages the hero or knocks the hero back. A hero who stands still on arrival is not hurt, or thrown back
// through the exit behind, before the player has seen the room.

// Time.elapsed is a sum of 1/60 steps, so after 60 steps it can sit a rounding error above 1; the margin keeps step 60
// inside the grace.
const GRACE_EPSILON = 1e-9;

/**
 * Whether the entry grace still holds (room time within TUNING.entryGrace).
 * @returns {boolean} true while the grace lasts
 */
function inGrace() {
  return Time.elapsed <= TUNING.entryGrace + GRACE_EPSILON;
}

/**
 * Whether an entity is protected by the entry grace: only the hero is.
 * @param {{ team: string }} entity the entity about to be hurt or pushed
 * @returns {boolean} true when nothing may damage or knock it back now
 */
function graced(entity) {
  return entity.team === 'hero' && inGrace();
}

/** Damage and its consequences. `info` is the hit: { kind, src, x, y, dx, dy, knockback, critical, status, silent }. */
export const Combat = {
  /** Makes Second Wind available again; called on a new room or a respawn, as it works once per room. */
  resetRoom() {
    secondWindUsed = false;
  },
  /**
   * True while the entry grace holds for the hero.
   * @returns {boolean} whether nothing can hurt or push the hero yet
   * @testSeam
   */
  get grace() {
    return inGrace();
  },
  /**
   * Damages an entity. A part that shares its owner's health passes the hit on (times its multiplier); a definition's
   * onHit can scale or block it. The hero's damage is scaled by difficulty and resistance and is at least 1. Emits
   * `hero:hurt` or `enemy:hurt`, and kills at zero health unless the entity's onZero keeps it alive.
   * @param {Entity | null} target the entity hit
   * @param {number} amount damage before multipliers
   * @param {HitInfo} [info] the hit: { kind, src, x, y, dx, dy, knockback, critical, status, silent }, any subset
   * @returns {number} the health taken; 0 when the hit was blocked, graced or ignored
   */
  damage(target, amount, info) {
    const hitInfo = info || NO_INFO;
    if (!target || target.dead || target.spawning > 0) return 0;
    if (target.invuln > 0 && hitInfo.kind !== 'burn') return 0;
    if (graced(target)) return 0;
    let entity = target,
      multiplier = 1;
    if (entity.part && entity.share && entity.owner) {
      multiplier = entity.mult;
      if (entity.def && entity.def.onHit) multiplier *= entity.def.onHit(entity, hitInfo);
      entity = entity.owner;
      if (entity.dead || entity.invuln > 0) return 0;
    } else if (entity.def && entity.def.onHit) {
      const hitMultiplier = entity.def.onHit(entity, hitInfo);
      if (typeof hitMultiplier === 'number') multiplier = hitMultiplier;
    }
    const hitX = hitInfo.x ?? target.x,
      hitY = hitInfo.y ?? target.y;
    if (multiplier <= 0) {
      if (!hitInfo.silent) {
        Cue.sfx('hit_armor', hitX, hitY);
        Particles.emit('hit_block', hitX, hitY);
      }
      return 0;
    }
    let damage =
      amount *
      multiplier *
      (hitInfo.critical ? (hitInfo.src === Entities.hero && Hero.stats ? Hero.stats.critMult : 2) : 1);
    const isHero = entity.team === 'hero';
    if (isHero) {
      damage = Math.max(
        1,
        damage * TUNING.difficulty[Game.difficulty].taken * (1 - (Hero.stats ? Hero.stats.resist : 0)),
      );
      if (Hero.god) damage = 0;
      if (damage >= entity.hp && Hero.stats && Hero.stats.secondWind && !secondWindUsed) {
        secondWindUsed = true;
        damage = entity.hp - 1;
        entity.invuln = TUNING.secondWindInvulnerable;
        Cue.sfx('second_wind', entity.x, entity.y);
        Events.emit('hero:secondwind', {});
      }
    }
    if (damage > entity.hp) damage = entity.hp;
    entity.hp -= damage;
    entity.flash = 0.1;
    target.flash = 0.1;
    if (hitInfo.knockback) Combat.knockback(entity, hitInfo.dx || 0, hitInfo.dy || 0, hitInfo.knockback);
    const statusEffect = hitInfo.status;
    if (statusEffect) {
      if (statusEffect.burn) Combat.status(entity, 'burn', statusEffect.burn[0], statusEffect.burn[1]);
      if (statusEffect.slow) Combat.status(entity, 'slow', statusEffect.slow[0], statusEffect.slow[1]);
      if (statusEffect.stun) Combat.status(entity, 'stun', statusEffect.stun);
    }
    const killed = entity.hp <= 0;
    if (!hitInfo.silent && hitInfo.kind !== 'burn') {
      Particles.text(
        hitX,
        hitY - target.r,
        String(Math.max(1, Math.round(damage))),
        isHero ? 'hurt' : hitInfo.critical ? 'crit' : 'dmg',
      );
      // A hit on a boss or on one of its parts has its own sound (ARCHITECTURE 3.10 `boss_hit`: short, low, dipped
      // under the fight); a crit keeps `hit_crit`.
      Cue.sfx(
        hitInfo.critical
          ? 'hit_crit'
          : entity.boss || target.part
            ? 'boss_hit'
            : damage >= TUNING.hardHit
              ? 'hit_hard'
              : 'hit_soft',
        hitX,
        hitY,
      );
      Particles.emit(hitInfo.critical ? 'hit_crit' : 'hit_spark', hitX, hitY, {
        dir: Math.atan2(hitInfo.dy || 0, hitInfo.dx || 0),
      });
      Lights.flash(hitX, hitY, 60, '#ffe2b0', 0.6, 0.12);
      if (hitInfo.critical) Time.hitStop(TUNING.hitStopCritical);
    } else if (!hitInfo.silent) Cue.sfx('burn_tick', hitX, hitY);
    if (isHero) {
      if (damage > 0) {
        if (!hitInfo.silent) {
          Time.hitStop(TUNING.hitStopHurt);
          Camera.shake(0.35);
          Post.hurt();
          Cue.sfx('hero_hurt', entity.x, entity.y);
          Particles.emit('hurt', entity.x, entity.y);
        }
        if (entity.invuln < TUNING.hurtInvulnerable) entity.invuln = TUNING.hurtInvulnerable;
        Hero.hurt();
        heroHurtEvent.amount = damage;
        heroHurtEvent.kind = hitInfo.kind || '';
        heroHurtEvent.src = hitInfo.src || null;
        heroHurtEvent.hp = entity.hp;
        Events.emit('hero:hurt', heroHurtEvent);
        if (
          hitInfo.src &&
          hitInfo.src.team === 'enemy' &&
          Hero.stats &&
          Hero.stats.thorns > 0 &&
          hitInfo.kind === 'contact'
        ) {
          Combat.damage(hitInfo.src, Hero.stats.thorns, {
            kind: 'thorns',
            src: entity,
            x: hitInfo.src.x,
            y: hitInfo.src.y,
          });
        }
      }
    } else {
      hurtEvent.entity = entity;
      hurtEvent.amount = damage;
      hurtEvent.critical = !!hitInfo.critical;
      hurtEvent.kind = hitInfo.kind || '';
      Events.emit('enemy:hurt', hurtEvent);
    }
    if (killed) {
      if (entity.onZero && entity.onZero(entity, hitInfo)) return damage; // a boss with bars left, a part that breaks
      death(entity, hitInfo);
    }
    return damage;
  },
  /**
   * Heals an entity up to its maximum and emits `hero:heal` when the hero gained health.
   * @param {Entity | null} target the entity
   * @param {number} amount health to add
   * @returns {number} the health actually added
   */
  heal(target, amount) {
    if (!target || target.dead) return 0;
    const add = clamp(amount, 0, Math.max(0, target.maxHp - target.hp));
    target.hp += add;
    if (target.team === 'hero' && add > 0) {
      healEvent.amount = add;
      healEvent.hp = target.hp;
      Events.emit('hero:heal', healEvent);
    }
    return add;
  },
  /**
   * Applies a status. A longer or stronger status wins over the one in place; bosses cannot be stunned.
   * @param {Entity | null} target the entity
   * @param {'burn' | 'slow' | 'stun'} kind the status
   * @param {number} first its length in seconds
   * @param {number} [second] for burn, damage per second; for slow, the speed multiplier. A burn or a slow without it
   *   does nothing.
   */
  status(target, kind, first, second) {
    if (!target || target.dead || (target.boss && kind === 'stun')) return;
    if (kind === 'burn') {
      if (second === undefined) return;
      if (first > target.burnT) target.burnT = first;
      if (second > target.burnDps || target.burnT === first) target.burnDps = second;
    } else if (kind === 'slow') {
      if (second === undefined) return;
      target.slowT = Math.max(target.slowT, first);
      target.slowK = Math.min(target.slowK, second);
    } else if (kind === 'stun') {
      if (first > target.stun) target.stun = first;
    }
  },
  /**
   * Pushes an entity along a direction, less for heavier ones. Fixed entities and the hero in entry grace do not
   * move.
   * @param {Entity | null} target the entity
   * @param {number} dx direction x (a unit vector with dy)
   * @param {number} dy direction y
   * @param {number} speed push speed, px per second, divided by the entity's mass
   */
  knockback(target, dx, dy, speed) {
    if (!target || target.move === 'fixed' || graced(target)) return;
    const push = speed / (target.mass || 1);
    target.kbx += dx * push;
    target.kby += dy * push;
  },
  /**
   * Rolls a critical hit on the game random stream, so a replay rolls the same.
   * @param {number} chance 0 to 1
   * @returns {boolean} true for a crit
   */
  rollCritical(chance) {
    return chance > 0 && Rng.game.next() < chance;
  },
  /**
   * Damages every entity of a team within a circle; each hit points away from the center.
   * @param {number} x center x
   * @param {number} y center y
   * @param {number} radius radius
   * @param {number} amount damage for each entity
   * @param {HitInfo | null} info the base hit; its kind defaults to 'skill'
   * @param {string} team 'hero', 'enemy' or 'neutral'
   * @returns {number} how many entities took damage
   */
  hitArea(x, y, radius, amount, info, team) {
    const count = Entities.near(x, y, radius, team, scratch);
    const base = info || NO_INFO;
    let hits = 0;
    for (let i = 0; i < count; i++) {
      const entity = scratch[i];
      const dx = entity.x - x,
        dy = entity.y - y,
        len = Math.sqrt(dx * dx + dy * dy) || 1;
      const hitInfo = {
        kind: base.kind || 'skill',
        src: base.src || null,
        x: entity.x,
        y: entity.y,
        dx: dx / len,
        dy: dy / len,
        knockback: base.knockback || 0,
        critical: !!base.critical,
        status: base.status || null,
        silent: !!base.silent,
      };
      if (Combat.damage(entity, amount, hitInfo) > 0) hits++;
    }
    return hits;
  },
  /**
   * Kills an entity outright. Its onZero can still keep it alive (a boss with bars left) unless `info.force` is set.
   * @param {Entity | null} target the entity
   * @param {HitInfo} [info] the hit that killed it, plus `force` to skip onZero
   */
  kill(target, info) {
    if (!target || target.dead) return;
    target.hp = 0;
    if (target.onZero && !(info && info.force) && target.onZero(target, info || NO_INFO)) return;
    death(target, info || NO_INFO);
  },
};
