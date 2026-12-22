// Shared boss helpers. Every harmful thing a boss does goes through an attack slot here: the Telegraph is shown first,
// for at least 0.5 s (DESIGN 8, ARCHITECTURE 3.9), and the damage is applied only when it ends and only to a hero
// inside the shape that was shown. One place, so no boss file can skip the rule. Projectile volleys show their lanes
// first; lobbed shots get the kernel's landing circle (ARCHITECTURE 3.13). No allocation in the step: slots and scratch
// objects are made once per boss in `Attack.init`.
import { TILE } from '../../core/const.js';
import { Registry } from '../../core/registry.js';
import { Log } from '../../core/errors.js';
import { Time } from '../../core/clock.js';
import { angleDifference, clamp } from '../../core/mathx.js';
import { Telegraph } from '../../gfx/telegraph.js';
import { Camera } from '../../gfx/camera.js';
import { Particles } from '../../gfx/particles.js';
import { Sfx } from '../../audio/sfx.js';
import { Collide } from '../../world/collide.js';
import * as Puzzle from '../../world/puzzle-core.js';
import { Entities } from '../entities.js';
import { Combat } from '../combat.js';
import { Projectiles } from '../projectiles.js';
import { Events } from '../../core/events.js';
import { Boss } from '../boss.js';

/** @typedef {import('../entities.js').Entity} Entity */
/** @typedef {import('../projectiles.js').Projectile} Projectile */
/** @typedef {import('../combat.js').HitInfo} HitInfo */
/** @typedef {import('../combat.js').HitStatus} HitStatus */
/** @typedef {import('../../world/room.js').Room} Room */
/**
 * An attack slot: one harmful thing a boss has under way. makeSlot gives every field.
 * @typedef {object} AttackSlot
 * @property {boolean} on true while the attack is under way
 * @property {number} kind the shape, one of SHAPE
 * @property {string} tag the attack's name
 * @property {number} x origin x
 * @property {number} y origin y
 * @property {number} p1 the shape's first number (radius, end x, angle ...; see the shape methods)
 * @property {number} p2 the shape's second number
 * @property {number} p3 the shape's third number
 * @property {number} p4 the shape's fourth number
 * @property {number} warn telegraph seconds
 * @property {number} t seconds since it began
 * @property {number} live seconds of its live part after the warning
 * @property {number} every seconds between hits while live; 0 hits once
 * @property {number} hitT seconds until it can hit again
 * @property {number} dmg damage to the hero
 * @property {string} dkind the hit's kind
 * @property {number} kb knockback speed
 * @property {HitStatus | null} status the status a hit applies
 * @property {number} tid the telegraph's id
 * @property {boolean} fired true once its damage or shots have gone out
 * @property {boolean} keep true: kept past cancelAll(b) without `all`
 * @property {number} hits how many times it hit
 * @property {number} n lanes of a volley, or tiles of a tile attack
 * @property {Float32Array} lanes a volley's lane angles
 * @property {number} speed a volley's shot speed
 * @property {number} range a volley's shot range
 * @property {string} ptype a volley's projectile kind
 * @property {ArrayLike<number> | null} tiles a tile attack's tileX, tileY pairs
 * @property {number} a free for the boss: an angle
 * @property {Entity | null} src who strikes; the boss when null
 */
/**
 * The data every boss keeps: its attack slots (Attack.init), its death watch, and the art's own state.
 * @typedef {{ atk: AttackSlot[], offDeath?: (() => void) | null, art?: unknown }} BossData
 */
/** @typedef {import('../entities.js').Entity<BossData>} BossEntity a boss, as these helpers see it */

/** The shortest telegraph, in seconds: every boss attack is warned for at least this long (DESIGN 8). */
export const WARN_MIN = 0.5;
const HERO_RADIUS = 12;
/** The attack shapes, as a slot's `kind`. */
export const SHAPE = Object.freeze({
  CIRCLE: 1,
  LINE: 2,
  RECT: 5,
  TILES: 6,
  WAVE: 7,
  SWEEP: 8,
  VOLLEY: 9,
});
const SLOTS = 24, // attacks a boss can have under way at once
  LANES = 16; // shots in one volley

/**
 * The fairness record. Counters only, no allocation. The debug helper (bosses.debug.js) reads them and checks every
 * hero:hurt event of a fight against them; `pending` is the attack whose damage is being applied.
 */
/**
 * @type {{ pending: AttackSlot | null, strikes: number, minWarn: number, volleys: number, minVolleyWarn: number,
 *   short: number }}
 */
export const Fair = { pending: null, strikes: 0, minWarn: Infinity, volleys: 0, minVolleyWarn: Infinity, short: 0 };

// Reused sound options, hit info, projectile spec and raycast answer, so an attack allocates nothing.
const sfxOption = { x: 0, y: 0, volume: 1, pitch: 1 };
/** @type {HitInfo} */
const info = {
  kind: 'melee',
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
/** @type {import('../projectiles.js').ProjectileSpec} */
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
  knockback: 140,
  arc: null,
  onEnd: null,
  onHit: null,
  data: null,
  status: null,
};
const arcSpec = { targetX: 0, targetY: 0, time: 1, radius: 40 };
const BIG = Object.freeze({ scale: 2 });
/** @type {{ x: number, y: number, tileX: number, tileY: number, normalX: number, normalY: number, object: import('../../world/objects.js').WorldObject | null }} */
const ray = { x: 0, y: 0, tileX: 0, tileY: 0, normalX: 0, normalY: 0, object: null };

/**
 * Plays a sound at a world point.
 * @param {string} id the sound
 * @param {number} x world x
 * @param {number} y world y
 * @param {number} [volume] volume; 1 when left out
 */
export function sfx(id, x, y, volume) {
  sfxOption.x = x;
  sfxOption.y = y;
  sfxOption.volume = volume === undefined ? 1 : volume;
  Sfx.play(id, sfxOption);
}
/**
 * The living hero.
 * @returns {Entity | null} the hero entity, or null when there is none or it is dead
 */
export function hero() {
  const heroEntity = Entities.hero;
  return heroEntity && !heroEntity.dead ? heroEntity : null;
}

/**
 * An attack slot with every field it can have, so slots keep one shape.
 * @returns {AttackSlot} a free slot
 */
function makeSlot() {
  return {
    on: false,
    kind: 0,
    tag: '',
    x: 0,
    y: 0,
    p1: 0,
    p2: 0,
    p3: 0,
    p4: 0,
    warn: 0.5,
    t: 0,
    live: 0,
    every: 0,
    hitT: 0,
    dmg: 0,
    dkind: 'melee',
    kb: 200,
    status: null,
    tid: 0,
    fired: false,
    keep: false,
    hits: 0,
    n: 0,
    lanes: new Float32Array(LANES),
    speed: 200,
    range: 400,
    ptype: '',
    tiles: null,
    a: 0,
    src: null,
  };
}

/**
 * Attack slots: every harmful thing a boss does. Each shape method takes a slot, shows the telegraph, and lets
 * update() apply the damage when the warning ends, only to a hero inside the shape that was shown.
 */
export const Attack = {
  /**
   * Makes a boss's attack slots. Call it once, in the boss's init, and keep the list in b.data.atk.
   * @returns {AttackSlot[]} SLOTS free slots
   */
  init() {
    const list = [];
    for (let i = 0; i < SLOTS; i++) list.push(makeSlot());
    return list;
  },
  /**
   * Takes a free slot and fills the common fields. The shape methods call it.
   * @param {BossEntity} boss the boss
   * @param {number} kind the shape, one of SHAPE
   * @param {string} tag names the attack in the fairness record and to the boss's fire hook
   * @param {number} x origin x
   * @param {number} y origin y
   * @param {number} warn telegraph seconds; raised to WARN_MIN (and logged) when shorter
   * @param {number} damage damage to the hero
   * @returns {AttackSlot | null} the slot, or null when all are busy (the attack is simply not made)
   */
  take(boss, kind, tag, x, y, warn, damage) {
    const list = boss.data.atk;
    for (let i = 0; i < list.length; i++) {
      const slot = list[i];
      if (slot.on) continue;
      if (!(warn >= WARN_MIN)) {
        Fair.short++;
        Log.error(
          'boss "' + boss.kind + '" attack "' + tag + '" telegraphed for ' + warn + ' s (needs ' + WARN_MIN + ')',
        );
        warn = WARN_MIN;
      }
      slot.on = true;
      slot.kind = kind;
      slot.tag = tag;
      slot.x = x;
      slot.y = y;
      slot.warn = warn;
      slot.t = 0;
      slot.live = 0;
      slot.every = 0;
      slot.hitT = 0;
      slot.dmg = damage;
      slot.dkind = 'melee';
      slot.kb = 200;
      slot.status = null;
      slot.tid = 0;
      slot.fired = false;
      slot.keep = false;
      slot.hits = 0;
      slot.n = 0;
      slot.tiles = null;
      slot.a = 0;
      slot.src = boss;
      return slot;
    }
    return null;
  },
  /**
   * A disc attack.
   * @param {BossEntity} boss the boss
   * @param {string} tag names the attack in the fairness record and to the boss's fire hook
   * @param {number} x center x
   * @param {number} y center y
   * @param {number} radius radius
   * @param {number} warn telegraph seconds; raised to WARN_MIN (and logged) when shorter
   * @param {number} damage damage to the hero
   * @returns {AttackSlot | null} the slot, or null when all are busy (the attack is simply not made)
   */
  circle(boss, tag, x, y, radius, warn, damage) {
    const slot = Attack.take(boss, SHAPE.CIRCLE, tag, x, y, warn, damage);
    if (slot) {
      slot.p1 = radius;
      slot.tid = Telegraph.circle(x, y, radius, slot.warn);
    }
    return slot;
  },
  /**
   * A straight strip attack.
   * @param {BossEntity} boss the boss
   * @param {string} tag names the attack in the fairness record and to the boss's fire hook
   * @param {number} x1 start x
   * @param {number} y1 start y
   * @param {number} x2 end x
   * @param {number} y2 end y
   * @param {number} width the strip's width
   * @param {number} warn telegraph seconds; raised to WARN_MIN (and logged) when shorter
   * @param {number} damage damage to the hero
   * @returns {AttackSlot | null} the slot, or null when all are busy (the attack is simply not made)
   */
  line(boss, tag, x1, y1, x2, y2, width, warn, damage) {
    const slot = Attack.take(boss, SHAPE.LINE, tag, x1, y1, warn, damage);
    if (slot) {
      slot.p1 = x2;
      slot.p2 = y2;
      slot.p3 = width;
      slot.tid = Telegraph.line(x1, y1, x2, y2, width, slot.warn);
    }
    return slot;
  },
  /**
   * A rectangle attack.
   * @param {BossEntity} boss the boss
   * @param {string} tag names the attack in the fairness record and to the boss's fire hook
   * @param {number} x left
   * @param {number} y top
   * @param {number} width width
   * @param {number} height height
   * @param {number} warn telegraph seconds; raised to WARN_MIN (and logged) when shorter
   * @param {number} damage damage to the hero
   * @returns {AttackSlot | null} the slot, or null when all are busy (the attack is simply not made)
   */
  rect(boss, tag, x, y, width, height, warn, damage) {
    const slot = Attack.take(boss, SHAPE.RECT, tag, x, y, warn, damage);
    if (slot) {
      slot.p1 = width;
      slot.p2 = height;
      slot.tid = Telegraph.rect(x, y, width, height, slot.warn);
    }
    return slot;
  },
  /**
   * An attack on a set of tiles.
   * @param {BossEntity} boss the boss
   * @param {string} tag names the attack in the fairness record and to the boss's fire hook
   * @param {ArrayLike<number>} list tile coordinates as tileX, tileY pairs; kept by reference, so pass an array the boss owns
   * @param {number} count how many tiles of the list
   * @param {number} warn telegraph seconds; raised to WARN_MIN (and logged) when shorter
   * @param {number} damage damage to the hero
   * @returns {AttackSlot | null} the slot, or null when all are busy (the attack is simply not made)
   */
  tiles(boss, tag, list, count, warn, damage) {
    const slot = Attack.take(boss, SHAPE.TILES, tag, 0, 0, warn, damage);
    if (slot) {
      slot.tiles = list;
      slot.n = count;
      slot.tid = Telegraph.tiles(list, slot.warn);
    }
    return slot;
  },
  /**
   * A ring of fire that runs out from startRadius to endRadius over `live` seconds once the warning ends. The whole band is warned.
   * @param {BossEntity} boss the boss
   * @param {string} tag names the attack in the fairness record and to the boss's fire hook
   * @param {number} x center x
   * @param {number} y center y
   * @param {number} startRadius starting radius
   * @param {number} endRadius final radius
   * @param {number} width the ring's width
   * @param {number} warn telegraph seconds; raised to WARN_MIN (and logged) when shorter
   * @param {number} live seconds the ring takes to run out
   * @param {number} damage damage to the hero
   * @returns {AttackSlot | null} the slot, or null when all are busy (the attack is simply not made)
   */
  wave(boss, tag, x, y, startRadius, endRadius, width, warn, live, damage) {
    const slot = Attack.take(boss, SHAPE.WAVE, tag, x, y, warn, damage);
    if (slot) {
      slot.p1 = startRadius;
      slot.p2 = endRadius;
      slot.p3 = width;
      slot.live = live;
      slot.tid = Telegraph.ring(x, y, startRadius, endRadius, slot.warn);
    }
    return slot;
  },
  /**
   * A beam that sweeps from one angle to another over `live` seconds. The whole arc is warned.
   * @param {BossEntity} boss the boss
   * @param {string} tag names the attack in the fairness record and to the boss's fire hook
   * @param {number} x pivot x
   * @param {number} y pivot y
   * @param {number} startAngle starting angle, radians
   * @param {number} endAngle final angle, radians
   * @param {number} reach reach
   * @param {number} halfWidth the beam's half-width, radians
   * @param {number} warn telegraph seconds; raised to WARN_MIN (and logged) when shorter
   * @param {number} live seconds the sweep takes
   * @param {number} damage damage to the hero
   * @returns {AttackSlot | null} the slot, or null when all are busy (the attack is simply not made)
   */
  sweep(boss, tag, x, y, startAngle, endAngle, reach, halfWidth, warn, live, damage) {
    const slot = Attack.take(boss, SHAPE.SWEEP, tag, x, y, warn, damage);
    if (slot) {
      slot.p1 = startAngle;
      slot.p2 = endAngle;
      slot.p3 = reach;
      slot.p4 = halfWidth;
      slot.live = live;
      slot.tid = Telegraph.cone(
        x,
        y,
        startAngle + angleDifference(startAngle, endAngle) / 2,
        Math.abs(angleDifference(startAngle, endAngle)) + halfWidth * 2,
        reach,
        slot.warn,
      );
    }
    return slot;
  },
  /**
   * A volley of projectiles along lanes. Call lane(slot, angle) for each; each lane is warned as a line of the shot's
   * range, and the shots leave when the warning ends.
   * @param {BossEntity} boss the boss
   * @param {string} tag names the attack in the fairness record and to the boss's fire hook
   * @param {number} x origin x
   * @param {number} y origin y
   * @param {number} warn telegraph seconds; raised to WARN_MIN (and logged) when shorter
   * @param {number} damage damage of each shot
   * @param {number} speed shot speed, px per second
   * @param {number} range shot range, px
   * @param {string} [projectileKind] projectile kind; the plain shot when left out
   * @returns {AttackSlot | null} the slot, or null when all are busy (the attack is simply not made)
   */
  volley(boss, tag, x, y, warn, damage, speed, range, projectileKind) {
    const slot = Attack.take(boss, SHAPE.VOLLEY, tag, x, y, warn, damage);
    if (slot) {
      slot.speed = speed;
      slot.range = range;
      slot.ptype = projectileKind || '';
    }
    return slot;
  },
  /**
   * Adds a lane to a volley and shows its warning line. Only the first lane's warning plays the sound.
   * @param {AttackSlot | null} slot the volley's slot; ignored when null or full (LANES)
   * @param {number} angle the lane's direction, radians
   */
  lane(slot, angle) {
    if (!slot || slot.n >= LANES) return;
    slot.lanes[slot.n++] = angle;
    Telegraph.line(
      slot.x,
      slot.y,
      slot.x + Math.cos(angle) * slot.range,
      slot.y + Math.sin(angle) * slot.range,
      18,
      slot.warn,
      slot.n > 1 ? NOSFX : undefined,
    );
  },
  /**
   * A lobbed shot: the kernel shows its landing circle for `time` (ARCHITECTURE 3.13).
   * @param {BossEntity} boss the boss
   * @param {number} x launch x
   * @param {number} y launch y
   * @param {number} targetX landing x
   * @param {number} targetY landing y
   * @param {number} time flight and warning time, seconds; raised to WARN_MIN (and logged) when shorter
   * @param {number} landingRadius landing radius
   * @param {number} damage damage to the hero
   * @param {string} [projectileKind] projectile kind
   * @param {(projectile: Projectile, x: number, y: number) => void} [onEnd] called on landing, with shot.data the boss
   * @returns {Projectile | null} the projectile, or null when the pool is full
   */
  arc(boss, x, y, targetX, targetY, time, landingRadius, damage, projectileKind, onEnd) {
    if (!(time >= WARN_MIN)) {
      Fair.short++;
      Log.error('boss "' + boss.kind + '" lobbed shot telegraphed for ' + time + ' s');
      time = WARN_MIN;
    }
    spec.type = projectileKind || '';
    spec.team = 'enemy';
    spec.src = boss;
    spec.x = x;
    spec.y = y;
    spec.angle = 0;
    spec.speed = 100;
    spec.range = 9999;
    spec.damage = damage;
    spec.knockback = 160;
    arcSpec.targetX = targetX;
    arcSpec.targetY = targetY;
    arcSpec.time = time;
    arcSpec.radius = landingRadius;
    spec.arc = arcSpec;
    spec.onEnd = onEnd || null;
    spec.data = boss;
    spec.status = null;
    const shot = Projectiles.fire(spec);
    spec.arc = null;
    spec.onEnd = null;
    spec.data = null;
    if (shot) {
      Fair.volleys++;
      if (time < Fair.minVolleyWarn) Fair.minVolleyWarn = time;
    }
    return shot;
  },
  /**
   * Cancels an attack and its telegraph.
   * @param {BossEntity} boss the boss
   * @param {AttackSlot | null} slot the slot
   */
  cancel(boss, slot) {
    if (slot && slot.on) {
      slot.on = false;
      if (slot.tid) Telegraph.cancel(slot.tid);
    }
  },
  /**
   * Cancels the boss's attacks on a stagger, a phase change or death, so nothing that was warned lands afterwards.
   * Slots marked `keep` that have fired (a lasting hazard already on the floor, such as creeping lava) survive.
   * @param {BossEntity} boss the boss
   * @param {boolean} [all] true clears the kept ones too (death)
   */
  cancelAll(boss, all) {
    const list = boss.data.atk;
    for (let i = 0; i < list.length; i++) if (all || !list[i].keep || !list[i].fired) Attack.cancel(boss, list[i]);
  },
  /**
   * How many of the boss's attacks are under way.
   * @param {BossEntity} boss the boss
   * @returns {number} the count
   * @testSeam
   */
  busy(boss) {
    const list = boss.data.atk;
    let count = 0;
    for (let i = 0; i < list.length; i++) if (list[i].on) count++;
    return count;
  },
  /**
   * Runs the boss's attacks for one step; call it first thing in the boss's update. When a warning ends it fires the
   * attack (volleys leave, then the boss definition's fire(boss, slot) runs) and strikes a hero inside the shape. A
   * moving shape (wave, sweep) strikes while it lives: once, or every `s.every` seconds.
   * @param {BossEntity} boss the boss
   * @param {number} dt step length in seconds
   */
  update(boss, dt) {
    const list = boss.data.atk,
      heroEntity = hero();
    for (let i = 0; i < list.length; i++) {
      const slot = list[i];
      if (!slot.on) continue;
      slot.t += dt;
      if (slot.t < slot.warn) continue;
      if (!slot.fired) {
        slot.fired = true;
        if (slot.kind === SHAPE.VOLLEY) fireVolley(boss, slot);
        const definition = boss.def;
        if (definition && definition.fire) definition.fire(boss, slot);
        if (slot.live <= 0) {
          if (heroEntity && slot.kind !== SHAPE.VOLLEY && inside(slot, heroEntity, 1)) strike(boss, slot, heroEntity);
          slot.on = false;
          continue;
        }
      }
      const progress = (slot.t - slot.warn) / slot.live;
      if (progress >= 1) {
        slot.on = false;
        continue;
      }
      slot.hitT -= dt;
      if (heroEntity && slot.hitT <= 0 && (slot.every > 0 || slot.hits === 0) && inside(slot, heroEntity, progress)) {
        strike(boss, slot, heroEntity);
        slot.hitT = slot.every;
      }
    }
  },
  /**
   * Whether the hero is inside an attack's shape.
   * @param {AttackSlot} slot the slot
   * @param {{ x: number, y: number, r: number }} heroEntity the hero, or a probe circle the same size
   * @param {number} progress how far through its live part a moving shape is, 0 to 1
   * @returns {boolean} true when inside
   */
  inside(slot, heroEntity, progress) {
    return inside(slot, heroEntity, progress);
  },
};
const NOSFX = Object.freeze({ sfx: '' }); // telegraph options: no warning sound

/**
 * Fires a volley's shots, one along each lane, and records them for the fairness watch.
 * @param {BossEntity} boss the boss
 * @param {AttackSlot} slot the volley's slot
 */
function fireVolley(boss, slot) {
  spec.type = slot.ptype;
  spec.team = 'enemy';
  spec.src = boss;
  spec.x = slot.x;
  spec.y = slot.y;
  spec.speed = slot.speed;
  spec.range = slot.range;
  spec.damage = slot.dmg;
  spec.knockback = 140;
  spec.arc = null;
  spec.onEnd = null;
  spec.data = boss;
  spec.status = slot.status;
  for (let i = 0; i < slot.n; i++) {
    spec.angle = slot.lanes[i];
    if (Projectiles.fire(spec)) Fair.volleys++;
  }
  if (slot.warn < Fair.minVolleyWarn) Fair.minVolleyWarn = slot.warn;
  spec.data = null;
  spec.status = null;
}

/**
 * Whether the hero (a circle) is inside an attack's shape.
 * @param {AttackSlot} slot the slot
 * @param {{ x: number, y: number, r: number }} heroEntity the hero, or a probe circle
 * @param {number} progress how far through its live part a moving shape is, 0 to 1
 * @returns {boolean} true when inside
 */
function inside(slot, heroEntity, progress) {
  const radius = heroEntity.r || HERO_RADIUS,
    dx = heroEntity.x - slot.x,
    dy = heroEntity.y - slot.y;
  switch (slot.kind) {
    case SHAPE.CIRCLE: {
      const reach = slot.p1 + radius;
      return dx * dx + dy * dy < reach * reach;
    }
    case SHAPE.LINE:
      return segmentDistance(heroEntity.x, heroEntity.y, slot.x, slot.y, slot.p1, slot.p2) < slot.p3 / 2 + radius;
    case SHAPE.RECT:
      return (
        heroEntity.x + radius > slot.x &&
        heroEntity.x - radius < slot.x + slot.p1 &&
        heroEntity.y + radius > slot.y &&
        heroEntity.y - radius < slot.y + slot.p2
      );
    case SHAPE.TILES: {
      const tileX = Math.floor(heroEntity.x / TILE),
        tileY = Math.floor(heroEntity.y / TILE),
        tiles = slot.tiles;
      if (!tiles) return false;
      for (let i = 0; i + 1 < slot.n * 2; i += 2) if (tiles[i] === tileX && tiles[i + 1] === tileY) return true;
      return false;
    }
    case SHAPE.WAVE: {
      const distance = Math.sqrt(dx * dx + dy * dy),
        current = slot.p1 + (slot.p2 - slot.p1) * progress;
      return Math.abs(distance - current) < slot.p3 / 2 + radius;
    }
    case SHAPE.SWEEP: {
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > slot.p3 + radius) return false;
      if (distance < radius) return true;
      const current = slot.p1 + angleDifference(slot.p1, slot.p2) * progress;
      return (
        Math.abs(angleDifference(current, Math.atan2(dy, dx))) < slot.p4 + Math.asin(Math.min(1, radius / distance))
      );
    }
    default:
      return false;
  }
}
/**
 * How far a point is from a segment.
 * @param {number} pointX the point, x
 * @param {number} pointY the point, y
 * @param {number} startX the segment's start, x
 * @param {number} startY the segment's start, y
 * @param {number} endX the segment's end, x
 * @param {number} endY the segment's end, y
 * @returns {number} the distance to the nearest point of the segment
 */
function segmentDistance(pointX, pointY, startX, startY, endX, endY) {
  const spanX = endX - startX,
    spanY = endY - startY,
    lengthSquared = spanX * spanX + spanY * spanY;
  const fraction =
    lengthSquared > 0 ? clamp(((pointX - startX) * spanX + (pointY - startY) * spanY) / lengthSquared, 0, 1) : 0;
  const offsetX = startX + spanX * fraction - pointX,
    offsetY = startY + spanY * fraction - pointY;
  return Math.sqrt(offsetX * offsetX + offsetY * offsetY);
}

/**
 * Applies an attack's damage to the hero and records it for the fairness watch.
 * @param {BossEntity} boss the boss
 * @param {AttackSlot} slot the slot
 * @param {Entity} heroEntity the hero
 */
function strike(boss, slot, heroEntity) {
  let dx = heroEntity.x - slot.x,
    dy = heroEntity.y - slot.y;
  if (slot.kind === SHAPE.LINE) {
    dx = -(slot.p2 - slot.y);
    dy = slot.p1 - slot.x;
    const side = (heroEntity.x - slot.x) * dx + (heroEntity.y - slot.y) * dy;
    if (side < 0) {
      dx = -dx;
      dy = -dy;
    }
  }
  const distance = Math.sqrt(dx * dx + dy * dy) || 1;
  info.kind = slot.dkind;
  info.src = slot.src || boss;
  info.x = heroEntity.x;
  info.y = heroEntity.y;
  info.dx = dx / distance;
  info.dy = dy / distance;
  info.knockback = slot.kb;
  info.status = slot.status;
  info.critical = false;
  info.silent = false;
  Fair.pending = slot;
  Fair.strikes++;
  if (slot.warn < Fair.minWarn) Fair.minWarn = slot.warn;
  slot.hits++;
  Combat.damage(heroEntity, slot.dmg, info);
  Fair.pending = null;
}

// ---- adds: enemy kinds are defined in src/game/enemies. A kind not in this build is skipped and noted (Log.missing).
/**
 * Spawns an add with the usual spawn-in warning. It is the boss's: removed with the boss.
 * @param {BossEntity} boss the boss
 * @param {Room | null} room the room
 * @param {string} kind the enemy kind
 * @param {number} x world x
 * @param {number} y world y
 * @param {number} maxAlive the most of this boss's adds alive at once; 0 for no limit
 * @returns {Entity | null} the add, or null when the kind is missing, the limit is reached or the tile is blocked
 */
export function spawnAdd(boss, room, kind, x, y, maxAlive) {
  if (!room) return null;
  if (!Registry.has('enemy', kind)) {
    Log.missing('enemy', kind);
    return null;
  }
  if (maxAlive > 0 && addsAlive(boss) >= maxAlive) return null;
  const tileX = Math.floor(x / TILE),
    tileY = Math.floor(y / TILE);
  if (Collide.blocked(tileX, tileY, 'walk')) return null;
  const entity = room.spawnEnemy(kind, tileX, tileY, { warn: true });
  if (entity) entity.owner = boss; // removed with the boss (boss.js finish)
  return entity;
}
/**
 * How many of the boss's adds are alive.
 * @param {Entity} boss the boss
 * @returns {number} the count
 */
function addsAlive(boss) {
  const enemies = Entities.enemies;
  let count = 0;
  for (let i = 0; i < enemies.length; i++) {
    if (!enemies[i].dead && !enemies[i].part && enemies[i].owner === boss) count++;
  }
  return count;
}

// To place an add, a blink or a pickup on free floor, use the kernel's Pathfinding.seenFloor(Rng.game, hero.x, hero.y,
// minD, maxD, out): floor with a clear line from the hero, so the player sees whatever appears there.

// ---- tiles: the kernel's room.setTile (ARCHITECTURE 3.15; never saved, a reset or a fresh entry restores).
/** The tile ids, for room.setTile. */
export const Tile = Puzzle.Tile;

// ---- feel
/**
 * The feel of a heavy blow: a camera shake, a hit pause, the slam and a big dust puff.
 * @param {number} x world x
 * @param {number} y world y
 * @param {number} trauma shake strength
 * @param {number} [stop] hit pause, seconds; none at 0
 */
export function slam(x, y, trauma, stop) {
  Camera.shake(trauma);
  if (stop !== undefined && stop > 0) Time.hitStop(stop);
  Particles.emit('boss_slam', x, y);
  Particles.emit('dust_land', x, y, BIG);
}
/**
 * The angle from the boss to the living hero.
 * @param {BossEntity} boss the boss
 * @returns {number} radians; straight down when there is no living hero
 */
export function heroAngle(boss) {
  const heroEntity = hero();
  return heroEntity ? Math.atan2(heroEntity.y - boss.y, heroEntity.x - boss.x) : Math.PI / 2;
}
/**
 * The distance from the boss to the living hero.
 * @param {BossEntity} boss the boss
 * @returns {number} px; 1e9 when there is no living hero
 */
export function heroDistance(boss) {
  const heroEntity = hero();
  if (!heroEntity) return 1e9;
  const dx = heroEntity.x - boss.x,
    dy = heroEntity.y - boss.y;
  return Math.sqrt(dx * dx + dy * dy);
}
/**
 * Where a beam from (x, y) toward (targetX, targetY) ends: stopped by walls, pillars and solid objects.
 * @param {number} x start x
 * @param {number} y start y
 * @param {number} targetX aim x
 * @param {number} targetY aim y
 * @param {{ x: number, y: number, object: import('../../world/objects.js').WorldObject | null, tileX: number, tileY: number }} out
 *   filled with the end point, the object hit (or null) and the end tile
 * @returns {boolean} true when something stopped it
 */
export function beamEnd(x, y, targetX, targetY, out) {
  if (Collide.raycast(x, y, targetX, targetY, 'beam', ray)) {
    out.x = ray.x;
    out.y = ray.y;
    out.object = ray.object;
    out.tileX = ray.tileX;
    out.tileY = ray.tileY;
    return true;
  }
  out.x = targetX;
  out.y = targetY;
  out.object = null;
  out.tileX = Math.floor(targetX / TILE);
  out.tileY = Math.floor(targetY / TILE);
  return false;
}
/**
 * Whether a hit came from Kindle: a Kindle shot or its burn (ARCHITECTURE 3.13: a hero shot with kindle carries
 * status.burn; the burn ticks arrive with kind 'burn').
 * @param {HitInfo | null} infoIn the hit info a boss's onHit receives
 * @returns {boolean} true for a Kindle hit
 */
export function kindled(infoIn) {
  return !!infoIn && (infoIn.kind === 'burn' || (infoIn.kind === 'shot' && !!infoIn.status && !!infoIn.status.burn));
}
/**
 * Clears the boss's attacks the moment its last bar empties. The death begins inside that blow; the runner then
 * freezes the boss for its 1.5 s death sequence and calls no hook of the boss until onDeath. So every boss watches
 * its own last hurt (from init) and clears its attacks and their telegraphs then: nothing warned stays on screen
 * through the death.
 * @param {BossEntity} boss the boss
 */
export function watchDeath(boss) {
  const data = boss.data;
  if (data.offDeath) data.offDeath();
  data.offDeath = Events.on('enemy:hurt', function (payload) {
    const fight = Boss.active;
    if (
      payload.entity === boss &&
      boss.hp <= 0 &&
      fight &&
      fight.entity === boss &&
      fight.bar >= fight.bars.length - 1
    ) {
      Attack.cancelAll(boss, true);
    }
  });
}
/**
 * Every boss's onDeath: nothing of its attacks is left, and the death watch is let go.
 * @param {BossEntity} boss the boss
 */
export function bossEnd(boss) {
  Attack.cancelAll(boss, true);
  if (boss.data.offDeath) {
    boss.data.offDeath();
    boss.data.offDeath = null;
  }
}
