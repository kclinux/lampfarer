// Entities (ARCHITECTURE 3.11, 3.13): the hero, the enemies and the neutral things, as plain objects from one pool.
// Removals happen only in flush() (ARCHITECTURE 2.5 step g), so no list changes while it is being iterated.
import { TILE, MAX_ENEMIES } from '../core/const.js';
import { Registry } from '../core/registry.js';
import { Events } from '../core/events.js';
import { Log, messageOf } from '../core/errors.js';
import { Collide } from '../world/collide.js';
import { Pathfinding } from '../world/nav.js';
import { TUNING } from './stats.js';
import { Game } from './state.js';
import { Combat } from './combat.js';

/** @typedef {import('../world/room.js').Room} Room */
/** @typedef {import('./combat.js').HitInfo} HitInfo */
/** @typedef {{ r: number, color?: string, i?: number, flicker?: number }} EntityLight a light an entity carries */
/** @typedef {{ x: number, y: number, standX: number, standY: number, dodge: boolean, blink: boolean }} BotAim */

/**
 * The fields a definition gives an entity (ARCHITECTURE 3.11, 3.17, 3.18). Every field is optional; the kernel
 * reads the ones listed here, a kind's own hooks the rest.
 * @typedef {object} EntityFields
 * @property {number} [r] radius in px; 12 when left out
 * @property {number} [mass] the knockback divisor; 1 when left out
 * @property {string} [move] 'walk', 'fly', 'ghost' or 'fixed'; 'walk' when left out
 * @property {number} [shadow] shadow radius in px
 * @property {EntityLight | null} [light] the light it carries
 * @property {number} [hp] health before elite and difficulty scaling
 * @property {number} [speed] move speed in px/s, read by the kind's own update
 * @property {boolean} [contact] true: touching the hero hurts it
 * @property {number} [dmg] contact damage; 10 when left out
 */
/**
 * The hooks of a definition, every one optional. init runs once, after spawning; update runs each step the entity is
 * awake and not stunned; onHit scales a hit (0 blocks it); onDeath runs when its health reaches 0; draw, drawDecal,
 * drawGlow and drawOver paint the sorted layer, the floor layer, the glow layer and the layer over everything. fire
 * is a boss's: an attack slot's warning ended. botAim (where the test bot should stand) and botInfo (extra fields
 * for the boss report) are for debug. They are method signatures, so a kind's hooks may take its own Entity<D>:
 * TypeScript checks a method's parameters both ways, and each hook is only ever called with an entity of its own
 * definition.
 * @template [D=unknown] the type of its entities' data
 * @typedef {{ init?(entity: Entity<D>, room: Room | null): void,
 *   update?(entity: Entity<D>, room: Room, dt: number): void, onHit?(entity: Entity<D>, info: HitInfo): number,
 *   onDeath?(entity: Entity<D>, room: Room | null, info: HitInfo): void,
 *   draw?(ctx: CanvasRenderingContext2D, entity: Entity<D>, alpha: number): void,
 *   drawDecal?(ctx: CanvasRenderingContext2D, entity: Entity<D>, alpha: number): void,
 *   drawGlow?(ctx: CanvasRenderingContext2D, entity: Entity<D>, alpha: number): void,
 *   drawOver?(ctx: CanvasRenderingContext2D, entity: Entity<D>, alpha: number): void,
 *   fire?(boss: Entity<D>, slot: import('./bosses/_common.js').AttackSlot): void,
 *   botAim?(boss: Entity<D>, hero: Entity, out: BotAim): void,
 *   botInfo?(boss: Entity<D>, out: Record<string, unknown>): void }} EntityHooks
 */
/**
 * What a definition gives an entity (ARCHITECTURE 3.11, 3.17, 3.18): enemies, bosses and their parts, the hero and
 * cutscene actors.
 * @template [D=unknown] the type of its entities' data
 * @typedef {EntityFields & EntityHooks<D>} EntityDefinition
 */
/**
 * An entity (ARCHITECTURE 3.11): the hero, an enemy, a boss or one of its parts, or a neutral actor. One pooled
 * object shape; reset() below gives every field its start value.
 * @template [D=unknown] the type of `data`, which belongs to the kind's definition
 * @typedef {object} Entity
 * @property {number} id 1 for the hero, then counting up from 2 in each room
 * @property {string} kind the registry id of its kind ('hero' for the hero)
 * @property {string} team 'hero', 'enemy' or 'neutral'
 * @property {EntityDefinition | null} def the registered definition
 * @property {number} x world x, px
 * @property {number} y world y, px
 * @property {number} px x at the start of the step
 * @property {number} py y at the start of the step
 * @property {number} rx x drawn this frame
 * @property {number} ry y drawn this frame
 * @property {number} vx own velocity x, px/s
 * @property {number} vy own velocity y, px/s
 * @property {number} kbx knockback velocity x, px/s
 * @property {number} kby knockback velocity y, px/s
 * @property {number} r radius, px
 * @property {number} mass the knockback divisor
 * @property {number} facing radians
 * @property {string} move 'walk', 'fly', 'ghost' or 'fixed'
 * @property {number} hp health
 * @property {number} maxHp full health
 * @property {boolean} dead true once killed or removed
 * @property {number} invuln seconds left of invulnerability
 * @property {number} flash seconds left of the hit flash
 * @property {number} stun seconds left of stun
 * @property {number} slowK speed multiplier while slowed
 * @property {number} slowT seconds left of slow
 * @property {number} burnDps burn damage per second
 * @property {number} burnT seconds left of burn
 * @property {number} burnTick seconds since the last burn tick
 * @property {number} spawning seconds left of the spawn-in
 * @property {boolean} elite true for an elite
 * @property {number} scale 1, or TUNING.eliteScale for an elite
 * @property {string} state free for the definition: a state name
 * @property {number} t free for the definition: seconds in the state
 * @property {D} data free for the definition (created in init)
 * @property {number} z hop height, px (cosmetic)
 * @property {number} shadow shadow radius, px
 * @property {EntityLight | null} light the light it carries
 * @property {number} sortBias added to y when the layer is sorted
 * @property {boolean} hidden true: not drawn
 * @property {number} cullR drawn while this close to the view, px
 * @property {string | null} group the wave it belongs to
 * @property {boolean} asleep true until the hero comes near or into sight
 * @property {number} contactT seconds until its contact can hurt again
 * @property {number} homeX where it spawned, x
 * @property {number} homeY where it spawned, y
 * @property {Record<string, number> | null} cd named timers of the AI helpers
 * @property {boolean} boss true for a boss
 * @property {boolean} part true for a boss part
 * @property {Entity | null} owner a part's boss
 * @property {boolean} share true: a part passes its hits on to its owner
 * @property {number} mult the share of a passed-on hit
 * @property {boolean} removed true until flush() takes it out of its list
 * @property {((entity: Entity, info: HitInfo) => boolean | void) | null} onZero at zero health; true keeps it alive
 * @property {number} [wave] the id of the wave run that spawned it (room.js)
 * @property {number} [aether] the hero only: aether
 * @property {number} [dashCharges] the hero only: dash charges left
 * @property {number} [dashCd] the hero only: seconds until a dash charge comes back
 * @property {number} [hurtT] the hero only: seconds since it was last hurt
 */

let nextId = 1; // the hero is always 1
/** @type {Entity[]} */
const free = []; // entities removed by flush() or clear(), ready to be reused
// Reused hit objects for contact damage and burn ticks, so a step allocates nothing.
/** @type {import('./combat.js').HitInfo} */
const info = {
  kind: 'contact',
  src: null,
  x: 0,
  y: 0,
  dx: 0,
  dy: 0,
  knockback: 220,
  critical: false,
  status: null,
  silent: false,
};
const burn = {
  kind: 'burn',
  src: null,
  x: 0,
  y: 0,
  dx: 0,
  dy: 0,
  knockback: 0,
  critical: false,
  status: null,
  silent: false,
};
/** @type {{ entity: Entity | null }} */
const spawnPayload = { entity: null };

/**
 * Gives an entity every field it can have, at its starting value, so pooled objects keep one shape.
 * @param {Partial<Entity>} entity a pooled entity, or a new empty object
 * @returns {Entity} the same object, every field set
 */
function reset(entity) {
  entity.id = 0;
  entity.kind = '';
  entity.team = 'enemy';
  entity.def = null;
  entity.x = 0;
  entity.y = 0;
  entity.px = 0;
  entity.py = 0;
  entity.rx = 0;
  entity.ry = 0;
  entity.vx = 0;
  entity.vy = 0;
  entity.kbx = 0;
  entity.kby = 0;
  entity.r = 12;
  entity.mass = 1;
  entity.facing = 0;
  entity.move = 'walk';
  entity.hp = 1;
  entity.maxHp = 1;
  entity.dead = false;
  entity.invuln = 0;
  entity.flash = 0;
  entity.stun = 0;
  entity.slowK = 1;
  entity.slowT = 0;
  entity.burnDps = 0;
  entity.burnT = 0;
  entity.burnTick = 0;
  entity.spawning = 0;
  entity.elite = false;
  entity.scale = 1;
  entity.state = '';
  entity.t = 0;
  entity.data = null;
  entity.z = 0;
  entity.shadow = 0;
  entity.light = null;
  entity.sortBias = 0;
  entity.hidden = false;
  entity.cullR = 0;
  entity.group = null;
  entity.asleep = false;
  entity.contactT = 0;
  entity.homeX = 0;
  entity.homeY = 0;
  entity.cd = null;
  entity.boss = false;
  entity.part = false;
  entity.owner = null;
  entity.share = false;
  entity.mult = 1;
  entity.removed = false;
  entity.onZero = null;
  // Every field of Entity is set above, so the object is a whole entity now.
  return /** @type {Entity} */ (entity);
}
/**
 * A clean entity from the pool, or a new one when the pool is empty.
 * @returns {Entity} the entity
 */
function take() {
  const old = free.pop();
  return reset(old || {});
}

/** Every entity in the room, and the kernel's rules that run for all enemies. */
export const Entities = {
  /** @type {Entity | null} the hero entity, made once and reused */
  hero: null,
  /** @type {Entity[]} enemies, boss parts included */
  enemies: [],
  /** @type {Entity[]} entities on no side, such as the actors of a cutscene */
  neutrals: [],
  /**
   * Makes the hero entity, reusing the one object for the whole run, and tells Pathfinding where the hero is.
   * @param {EntityDefinition} definition the hero's definition (its hooks)
   * @returns {Entity} the hero entity, id 1
   */
  makeHero(definition) {
    const entity = reset(Entities.hero || {});
    entity.id = 1;
    entity.kind = 'hero';
    entity.team = 'hero';
    entity.def = definition;
    entity.r = TUNING.heroRadius;
    entity.shadow = 11;
    Entities.hero = entity;
    Pathfinding.setHero(entity);
    return entity;
  },
  /**
   * Adds an entity from a definition object. Used by spawn(), by bosses and their parts, and by cutscene actors.
   * @param {EntityDefinition} definition the definition: r, mass, move, shadow and light are read here, the hooks later
   * @param {string} kind the kind id, kept on the entity
   * @param {number} x world x
   * @param {number} y world y
   * @param {'enemy' | 'neutral'} [team] 'enemy' when left out
   * @returns {Entity | null} the entity, or null (with a warning) when the list holds MAX_ENEMIES
   */
  add(definition, kind, x, y, team) {
    const list = team === 'neutral' ? Entities.neutrals : Entities.enemies;
    if (list.length >= MAX_ENEMIES) {
      Log.warn('entity limit reached, "' + kind + '" not spawned');
      return null;
    }
    const entity = take();
    entity.id = ++nextId;
    entity.kind = kind;
    entity.team = team || 'enemy';
    entity.def = definition;
    entity.x = x;
    entity.y = y;
    entity.px = x;
    entity.py = y;
    entity.rx = x;
    entity.ry = y;
    entity.homeX = x;
    entity.homeY = y;
    entity.r = definition.r === undefined ? 12 : definition.r;
    entity.mass = definition.mass || 1;
    entity.move = definition.move || 'walk';
    entity.shadow = definition.shadow || 0;
    entity.light = definition.light || null;
    list.push(entity);
    return entity;
  },
  /**
   * Spawns a registered enemy: scales it for elite and difficulty, runs its init and emits `enemy:spawn`.
   * @param {string} kind the enemy's registry id
   * @param {number} x world x
   * @param {number} y world y
   * @param {{ elite?: boolean, group?: string, data?: unknown, warn?: boolean, asleep?: boolean }} [options] elite makes it
   *   bigger and tougher; group names a wave; data is handed to its hooks; warn false skips the spawn-in warning;
   *   asleep keeps it still until the hero comes near or into sight
   * @returns {Entity | null} the enemy, or null when the kind is not registered or the list is full
   */
  spawn(kind, x, y, options) {
    const definition = Registry.get('enemy', kind);
    if (!definition) {
      Log.missing('enemy', kind);
      return null;
    }
    const entity = Entities.add(definition, kind, x, y, 'enemy');
    if (!entity) return null;
    const settings = options || {};
    entity.elite = settings.elite === true;
    entity.scale = entity.elite ? TUNING.eliteScale : 1;
    entity.r *= entity.scale;
    entity.maxHp = Math.max(
      1,
      Math.round(
        (definition.hp || 1) * (entity.elite ? TUNING.eliteHp : 1) * TUNING.difficulty[Game.difficulty].enemyHp,
      ),
    );
    entity.hp = entity.maxHp;
    entity.group = typeof settings.group === 'string' ? settings.group : null;
    entity.spawning = settings.warn === false ? 0 : TUNING.spawnIn;
    entity.asleep = settings.asleep === true;
    if (settings.data !== undefined) entity.data = settings.data;
    if (definition.init) {
      try {
        definition.init(entity, Collide.room);
      } catch (err) {
        Log.error('init of enemy "' + kind + '" failed: ' + messageOf(err), err);
      }
    }
    spawnPayload.entity = entity;
    Events.emit('enemy:spawn', spawnPayload);
    return entity;
  },
  /**
   * Marks an entity for removal. It leaves its list at the next flush(); until then it is dead and skipped.
   * @param {Entity | null} entity the entity
   */
  remove(entity) {
    if (entity) {
      entity.removed = true;
      entity.dead = true;
    }
  },
  /** Takes every removed entity out of its list and back into the pool (ARCHITECTURE 2.5 step g). */
  flush() {
    for (let k = 0; k < 2; k++) {
      const list = k ? Entities.neutrals : Entities.enemies;
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].removed) {
          free.push(list[i]);
          list.splice(i, 1);
        }
      }
    }
  },
  /**
   * Empties the enemy and neutral lists into the pool, for a new room. Ids start again with the room (the hero is
   * 1), so nothing an entity does by its id depends on the rooms before.
   */
  clear() {
    for (let k = 0; k < 2; k++) {
      const list = k ? Entities.neutrals : Entities.enemies;
      for (let i = 0; i < list.length; i++) free.push(list[i]);
      list.length = 0;
    }
    nextId = 1;
  },
  /**
   * The list that holds a team.
   * @param {string} team 'enemy' or 'neutral'
   * @returns {Entity[] | null} the list, or null for any other team (the hero has no list)
   */
  listOf(team) {
    return team === 'enemy' ? Entities.enemies : team === 'neutral' ? Entities.neutrals : null;
  },
  /**
   * Fills `out` with the living entities of a team that touch a circle; an entity counts when its own radius
   * reaches it.
   * @param {number} x center x
   * @param {number} y center y
   * @param {number} radius radius
   * @param {string} team 'hero', 'enemy' or 'neutral'
   * @param {Entity[]} out filled and cut to length, so a caller can reuse one array
   * @returns {number} how many were found
   */
  near(x, y, radius, team, out) {
    let count = 0;
    if (team === 'hero') {
      const hero = Entities.hero;
      if (hero && !hero.dead) {
        const dx = hero.x - x,
          dy = hero.y - y,
          reach = radius + hero.r;
        if (dx * dx + dy * dy <= reach * reach) out[count++] = hero;
      }
      out.length = count;
      return count;
    }
    const list = Entities.listOf(team);
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const entity = list[i];
        if (entity.dead) continue;
        const dx = entity.x - x,
          dy = entity.y - y,
          reach = radius + entity.r;
        if (dx * dx + dy * dy <= reach * reach) out[count++] = entity;
      }
    }
    out.length = count;
    return count;
  },
  /**
   * The nearest living entity of a team, skipping ones still spawning in.
   * @param {number} x from x
   * @param {number} y from y
   * @param {string} team 'hero', 'enemy' or 'neutral'; for 'hero' the hero is returned at any distance
   * @param {number} [maxRadius] how far to look; no limit when left out
   * @returns {Entity | null} the entity, or null when there is none in range
   */
  nearest(x, y, team, maxRadius) {
    if (team === 'hero') return Entities.hero && !Entities.hero.dead ? Entities.hero : null;
    const list = Entities.listOf(team);
    /** @type {Entity | null} */
    let best = null;
    let bestDistance = maxRadius === undefined ? Infinity : maxRadius * maxRadius;
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const entity = list[i];
        if (entity.dead || entity.spawning > 0) continue;
        const dx = entity.x - x,
          dy = entity.y - y,
          distanceSquared = dx * dx + dy * dy;
        if (distanceSquared < bestDistance) {
          bestDistance = distanceSquared;
          best = entity;
        }
      }
    }
    return best;
  },
  /**
   * The kernel's rules for every enemy (ARCHITECTURE 2.5 steps c and e): timers, burn, waking, the enemy's own
   * update, knockback, contact damage and separation. An update that throws is logged and its enemy removed, so one
   * broken enemy cannot stop the room.
   * @param {number} dt step length in seconds
   * @param {Room} room the current room, handed to each enemy's update
   */
  update(dt, room) {
    const list = Entities.enemies,
      hero = Entities.hero;
    const count = list.length;
    for (let i = 0; i < count; i++) {
      const entity = list[i];
      if (entity.dead) continue;
      entity.px = entity.x;
      entity.py = entity.y;
      if (entity.flash > 0) entity.flash -= dt;
      if (entity.spawning > 0) {
        entity.spawning -= dt;
        continue;
      }
      if (entity.invuln > 0) entity.invuln -= dt;
      if (entity.contactT > 0) entity.contactT -= dt;
      if (entity.slowT > 0) {
        entity.slowT -= dt;
        if (entity.slowT <= 0) entity.slowK = 1;
      }
      if (entity.burnT > 0) {
        entity.burnT -= dt;
        entity.burnTick += dt;
        if (entity.burnTick >= TUNING.burnEvery) {
          entity.burnTick -= TUNING.burnEvery;
          burn.x = entity.x;
          burn.y = entity.y;
          Combat.damage(entity, entity.burnDps * TUNING.burnEvery, burn);
          if (entity.dead) continue;
        }
      }
      if (entity.asleep && hero) {
        const dx = hero.x - entity.x,
          dy = hero.y - entity.y,
          wake = TUNING.wakeTiles * TILE;
        if (dx * dx + dy * dy < wake * wake || Pathfinding.lineOfSight(entity.x, entity.y, hero.x, hero.y, 'shot')) {
          entity.asleep = false;
        }
      }
      if (entity.stun > 0) entity.stun -= dt;
      else if (!entity.asleep && entity.def && entity.def.update) {
        entity.t += dt;
        try {
          entity.def.update(entity, room, dt);
        } catch (err) {
          Log.error('update of "' + entity.kind + '" failed, it was removed: ' + messageOf(err), err);
          Entities.remove(entity);
          continue;
        }
      }
      if (entity.kbx !== 0 || entity.kby !== 0) {
        if (entity.move !== 'fixed') Collide.move(entity, entity.kbx * dt, entity.kby * dt);
        const decay = Math.exp(-8 * dt);
        entity.kbx *= decay;
        entity.kby *= decay;
        if (entity.kbx * entity.kbx + entity.kby * entity.kby < 16) {
          entity.kbx = 0;
          entity.kby = 0;
        }
      }
    }
    // contact damage, once per 0.5 s per enemy
    if (hero && !hero.dead) {
      for (let i = 0; i < count; i++) {
        const entity = list[i];
        const definition = entity.def;
        if (
          entity.dead ||
          entity.spawning > 0 ||
          entity.contactT > 0 ||
          !definition ||
          !definition.contact ||
          entity.stun > 0
        ) {
          continue;
        }
        if (!Collide.overlap(entity, hero)) continue;
        const dx = hero.x - entity.x,
          dy = hero.y - entity.y,
          len = Math.sqrt(dx * dx + dy * dy) || 1;
        info.src = entity;
        info.x = hero.x;
        info.y = hero.y;
        info.dx = dx / len;
        info.dy = dy / len;
        entity.contactT = TUNING.contactEvery;
        Combat.damage(hero, definition.dmg || 10, info);
      }
    }
    // soft separation between enemies that move
    for (let i = 0; i < count; i++) {
      const entity = list[i];
      if (entity.dead || entity.move === 'fixed' || entity.move === 'ghost' || entity.part || entity.spawning > 0) {
        continue;
      }
      for (let j = i + 1; j < count; j++) {
        const other = list[j];
        if (other.dead || other.move === 'fixed' || other.move === 'ghost' || other.part || other.spawning > 0) {
          continue;
        }
        const dx = other.x - entity.x,
          dy = other.y - entity.y,
          reach = entity.r + other.r,
          distanceSquared = dx * dx + dy * dy;
        if (distanceSquared >= reach * reach || distanceSquared < 1e-6) continue;
        const distance = Math.sqrt(distanceSquared),
          push = (reach - distance) * 0.5 * Math.min(1, dt * 10);
        Collide.move(entity, (-dx / distance) * push, (-dy / distance) * push);
        Collide.move(other, (dx / distance) * push, (dy / distance) * push);
      }
    }
  },
};
