// Boss (ARCHITECTURE 3.18): the rules every boss shares (DESIGN 8), so a boss definition gets them for free: health
// bars and phases scaled by difficulty, intro and name card, parts, stagger, health motes, the death sequence and
// the reward.
import { TILE } from '../core/const.js';
import { Registry } from '../core/registry.js';
import { Events } from '../core/events.js';
import { Log, messageOf } from '../core/errors.js';
import { Cue } from '../core/cue.js';
import { translate, Strings } from '../core/strings.js';
import { Time } from '../core/clock.js';
import { Rng } from '../core/rng.js';
import { Camera } from '../gfx/camera.js';
import { Post } from '../gfx/post.js';
import { Particles } from '../gfx/particles.js';
import { Pathfinding } from '../world/nav.js';
import { Collide } from '../world/collide.js';
import { TUNING } from './stats.js';
import { Game } from './state.js';
import { Flags } from './flags.js';
import { Entities } from './entities.js';
import { Projectiles } from './projectiles.js';
import { Pickups } from './pickups.js';
import { Progress } from './progress.js';

/** @typedef {import('./entities.js').Entity} Entity */
/** @typedef {import('./combat.js').HitInfo} HitInfo */
/** @typedef {import('../world/room.js').Room} Room */
/**
 * A boss's definition (ARCHITECTURE 3.18): an entity definition with the fight's own fields.
 * @template [D=unknown] the type of the boss entity's data
 * @typedef {import('./entities.js').EntityDefinition<D> & {
 *   nameKey?: string, titleKey?: string, bars?: number[], phaseAt?: number[], music?: string, intro?: string,
 *   defeat?: string, barCutscenes?: (string | null)[], reward?: Record<string, number | string>,
 *   onPhase?: (boss: import('./entities.js').Entity<D>, room: Room | null, phase: number) => void }} BossDefinition
 */
/**
 * The fight in progress (ARCHITECTURE 3.18), which the HUD reads.
 * @typedef {object} BossFight
 * @property {string} kind the boss kind
 * @property {import('./entities.js').Entity<import('./bosses/_common.js').BossData | null>} entity the boss entity; its
 *   data is null until its init makes it
 * @property {BossDefinition} definition its definition
 * @property {string} nameKey the string key of its name
 * @property {number} hp the bar's health, copied each step
 * @property {number} maxHp the bar's full health
 * @property {number} bar the bar in play, from 0
 * @property {number[]} bars each bar's full health, scaled by difficulty
 * @property {number} phase the phase, from 1, counted across bars
 * @property {number} phases phases in the whole fight
 * @property {number[]} pips where the bar shows its phase marks (phaseAt)
 * @property {number[]} phaseAt fractions of a bar at which the next phase starts
 * @property {number} staggered seconds left of the stagger window
 */

const motePoint = { x: 0, y: 0 }; // where motes() puts a health mote
let dying = 0; // seconds left of the death sequence's slow motion; 0 when no boss is dying
/** @type {Room | null} the boss's room, set by enter() and cleared by leave() */
let room = null;

/**
 * Calls a hook of the boss's definition, logging rather than throwing when it fails, so a broken hook cannot stop
 * the fight's shared rules.
 * @param {Entity} boss the boss
 * @param {string} name the hook's name
 * @param {unknown} [first] its first argument after the boss
 * @param {unknown} [second] its second argument after the boss
 */
function call(boss, name, first, second) {
  /** @type {Readonly<Record<string, unknown>> | null} the definition, read by hook name */
  const definition = boss.def,
    hook = definition && definition[name];
  // A hook the definition does not have is skipped; every boss definition's hooks are functions (src/game/bosses/).
  if (typeof hook !== 'function') return;
  try {
    hook.call(definition, boss, first, second);
  } catch (error) {
    Log.error(name + ' of boss "' + boss.kind + '" failed: ' + messageOf(error), error);
  }
}
/**
 * Gives a new entity its data.
 * @template D the type of the data
 * @param {Entity} entity the entity, fresh from Entities.add
 * @param {D} data its data
 * @returns {asserts entity is import('./entities.js').Entity<D>} the entity's data is now `data`
 */
function setData(entity, data) {
  entity.data = data;
}
/**
 * The phase the fight is in: each bar has phaseAt.length + 1 phases, and a phase starts as the bar's health falls
 * to each fraction in phaseAt.
 * @param {BossFight} fight the fight
 * @returns {number} the phase, from 1
 */
function phaseOf(fight) {
  const per = fight.phaseAt.length + 1;
  let phase = fight.bar * per + 1;
  const fraction = fight.entity.hp / fight.entity.maxHp;
  for (let i = 0; i < fight.phaseAt.length; i++) if (fraction <= fight.phaseAt[i]) phase++;
  return phase;
}
/**
 * Enters a phase with a flash, a shake and a pause, clears the enemy shots, drops three health motes and emits
 * `boss:phase`.
 * @param {BossFight} fight the fight
 * @param {number} phase the new phase
 */
function phaseChange(fight, phase) {
  fight.phase = phase;
  Time.hitStop(0.2);
  Post.flash('#ffffff', 0.5, 0.25);
  Camera.shake(0.6);
  Boss.clearShots();
  Boss.motes(3);
  Cue.sfx('boss_phase', fight.entity.x, fight.entity.y);
  Events.emit('boss:phase', { kind: fight.kind, phase });
  call(fight.entity, 'onPhase', room, phase);
}
/**
 * The boss's onZero: a bar's health reached 0. Starts the next bar (after its cutscene, if it has one) or the death
 * sequence.
 * @param {Entity} boss the boss
 * @returns {boolean} true when handled, so Combat does not kill the boss there and then
 */
function barDown(boss) {
  const fight = Boss.active;
  if (!fight || fight.entity !== boss) return false;
  if (fight.bar + 1 < fight.bars.length) {
    fight.bar++;
    boss.maxHp = fight.bars[fight.bar];
    boss.hp = boss.maxHp;
    const next = function () {
      phaseChange(fight, phaseOf(fight));
    };
    const cutscene = fight.definition.barCutscenes && fight.definition.barCutscenes[fight.bar];
    if (cutscene && Cue.bound('cutscene')) Cue.run('cutscene', cutscene, next);
    else next();
    return true;
  }
  if (dying > 0) return true;
  dying = 1.5;
  boss.invuln = 99;
  boss.stun = 99;
  Time.hitStop(0.5, true);
  Time.setScale(TUNING.deathSlow, 0);
  Post.flash('#ffffff', 0.8, 0.4);
  Camera.shake(1);
  Boss.clearShots();
  Cue.sfx('boss_death', boss.x, boss.y);
  Particles.emit('boss_death', boss.x, boss.y);
  return true;
}
// The end of the death sequence: removes the boss and its parts, then (after the defeat cutscene, if any) marks it
// dead, gives the reward and the XP, emits `boss:dead`, unseals the room and autosaves.
function finish() {
  const fight = Boss.active;
  if (!fight) return;
  const entity = fight.entity;
  Time.setScale(1, 0.3);
  call(entity, 'onDeath', room);
  const enemies = Entities.enemies;
  for (let i = 0; i < enemies.length; i++) {
    if (enemies[i].owner === entity || enemies[i] === entity) Entities.remove(enemies[i]);
  }
  Boss.active = null;
  const done = function () {
    Flags.set('boss.' + fight.kind + '.dead');
    if (fight.definition.reward) Progress.grantLoot(fight.definition.reward, entity.x, entity.y);
    /** @type {Readonly<Record<string, number>>} the experience of each kind, by kind */
    const xpOf = Progress.economy.xp;
    const experience = xpOf[fight.kind];
    if (experience > 0) Progress.addXp(experience);
    Events.emit('boss:dead', { kind: fight.kind });
    if (room) {
      room.seal(false);
      if (!room.cleared && room.enemiesAlive() === 0) room.setCleared(true);
    }
    Cue.run('music', room ? room.properties.music : null);
    // The codex entries the defeat earned go into the autosave with it, not into the next world step after it.
    Progress.unlockStoryCodex(false);
    Cue.run('save', 'auto');
  };
  if (fight.definition.defeat && Cue.bound('cutscene')) Cue.run('cutscene', fight.definition.defeat, done);
  else done();
}

/** The boss fight in progress and the shared boss rules. */
export const Boss = {
  /**
   * The fight in progress, which the HUD reads: { kind, entity, definition, nameKey, hp, maxHp, bar, bars, phase,
   * phases, pips, staggered }; null when there is none.
   * @type {BossFight | null}
   */
  active: null,
  /**
   * Starts a boss fight for a room's `boss` object: spawns the boss asleep, seals the room, and wakes it after its
   * intro cutscene, the first time, or at once with a name card when the hero has met it before.
   * @param {Room} bossRoom the room
   * @param {{ x: number, y: number, params: Readonly<import('../world/puzzle-core.js').ObjectSpec> }} bossObject the
   *   room's boss object; params.kind names the boss
   * @returns {Entity | null} the boss entity; null when that boss is dead already or not in this build
   */
  enter(bossRoom, bossObject) {
    const kind = bossObject.params.kind;
    if (kind === undefined) return null; // never in a valid room: validate-rooms requires each boss object's kind
    /** @type {BossDefinition | undefined} */
    const definition = Registry.get('boss', kind);
    if (Flags.get('boss.' + kind + '.dead')) return null;
    if (!definition) {
      Log.missing('boss', kind);
      return null;
    }
    room = bossRoom;
    // A new entity's data is null (entities.js reset); the boss's init makes its BossData.
    const entity = /** @type {import('./entities.js').Entity<import('./bosses/_common.js').BossData | null> | null} */ (
      Entities.add(definition, kind, bossObject.x, bossObject.y, 'enemy')
    );
    if (!entity) return null;
    const hpScale = TUNING.difficulty[Game.difficulty].enemyHp;
    const bars = (Array.isArray(definition.bars) && definition.bars.length ? definition.bars : [500]).map(
      function (bar) {
        return Math.round(bar * hpScale);
      },
    );
    entity.boss = true;
    entity.maxHp = bars[0];
    entity.hp = bars[0];
    entity.onZero = barDown;
    entity.asleep = true;
    entity.cullR = 200;
    const phaseAt = Array.isArray(definition.phaseAt) ? definition.phaseAt : [];
    Boss.active = {
      kind,
      entity,
      definition,
      nameKey: definition.nameKey || 'boss.' + kind + '.name',
      hp: entity.hp,
      maxHp: entity.maxHp,
      bar: 0,
      bars,
      phase: 1,
      phases: bars.length * (phaseAt.length + 1),
      pips: phaseAt,
      phaseAt,
      staggered: 0,
    };
    dying = 0;
    bossRoom.spawned++;
    bossRoom.seal(true);
    call(entity, 'init', bossRoom);
    const wake = function () {
      entity.asleep = false;
      Flags.set('boss.' + kind + '.seen');
      Cue.run('music', definition.music || 'subboss');
      Events.emit('boss:intro', { kind });
    };
    const seen = Flags.get('boss.' + kind + '.seen');
    if (!seen && definition.intro && Cue.bound('cutscene')) Cue.run('cutscene', definition.intro, wake);
    else {
      wake();
      // Met before: no intro, a name card for a second (ARCHITECTURE 3.18). The title line only when the boss has one.
      if (seen) {
        Cue.run(
          'card',
          translate(Boss.active.nameKey),
          typeof definition.titleKey === 'string' && Strings.has(definition.titleKey)
            ? translate(definition.titleKey)
            : '',
          1,
        );
      }
    }
    return entity;
  },
  /**
   * Adds a hittable part of a boss: a hand, an anchor, a vent, a twin. A part either has its own health and breaks
   * (calling onBreak), or shares the boss's health and passes each hit on times `multiplier`.
   * @template D the type of the part's data
   * @param {Entity} boss the boss
   * @param {number} x world x
   * @param {number} y world y
   * @param {number} radius radius
   * @param {{ data: D, hp?: number, share?: boolean, multiplier?: number,
   *   onHit?: (part: import('./entities.js').Entity<D>, info: HitInfo) => number,
   *   onBreak?: (part: import('./entities.js').Entity<D>) => void,
   *   draw?: (ctx: CanvasRenderingContext2D, part: import('./entities.js').Entity<D>, alpha: number) => void,
   *   move?: string }} options data is the part's data, set before anything reads it; multiplier defaults to 1 and move
   *   to 'fixed'; onHit returns the damage multiplier
   * @returns {import('./entities.js').Entity<D> | null} the part, or null when the entity list is full
   */
  part(boss, x, y, radius, options) {
    /** @type {import('./entities.js').EntityDefinition<D>} */
    const definition = {
      r: radius,
      move: options.move || 'fixed',
      draw: options.draw,
      onHit: options.onHit,
      contact: false,
    };
    const entity = Entities.add(definition, boss.kind + '_part', x, y, 'enemy');
    if (!entity) return null;
    setData(entity, options.data);
    entity.part = true;
    entity.owner = boss;
    entity.share = options.share === true;
    entity.mult = options.multiplier === undefined ? 1 : options.multiplier;
    entity.maxHp = options.hp !== undefined && options.hp > 0 ? options.hp : 1;
    entity.hp = entity.maxHp;
    if (entity.share) entity.hp = entity.maxHp = 1e9;
    else {
      // Combat calls onZero with the part itself (combat.js hit and kill), so the part is `entity`.
      entity.onZero = function () {
        if (options.onBreak) {
          try {
            options.onBreak(entity);
          } catch (err) {
            Log.error('boss part onBreak failed: ' + messageOf(err), err);
          }
        }
        return false;
      };
    }
    return entity;
  },
  /**
   * Staggers the boss, opening a damage window: it is stunned for the time and `boss:stagger` is emitted.
   * @param {Entity} boss the boss; anything but the active boss is ignored
   * @param {number} seconds the window, seconds
   */
  stagger(boss, seconds) {
    const fight = Boss.active;
    if (!fight || fight.entity !== boss) return;
    fight.staggered = seconds;
    boss.stun = Math.max(boss.stun, seconds);
    Cue.sfx('boss_stagger', boss.x, boss.y);
    Events.emit('boss:stagger', { kind: fight.kind, duration: seconds });
  },
  /**
   * Drops health motes on safe floor near the hero, 2 to 4 tiles away and in plain sight: never behind a pillar or
   * beyond a wall or a closed barrier, where the hero would have to leave the fight to fetch it. Eight tries each; a
   * mote that finds no such floor lands on the hero's own tile.
   * @param {number} count how many motes
   */
  motes(count) {
    const hero = Entities.hero;
    if (!hero) return;
    for (let i = 0; i < count; i++) {
      if (Pathfinding.seenFloor(Rng.game, hero.x, hero.y, 2 * TILE, 4 * TILE, motePoint, 8)) {
        Pickups.spawn('health', motePoint.x, motePoint.y, 1);
      } else {
        Pickups.spawn('health', (Math.floor(hero.x / TILE) + 0.5) * TILE, (Math.floor(hero.y / TILE) + 0.5) * TILE, 1);
      }
    }
  },
  /** Removes every enemy projectile, so a phase change or a death starts clean. */
  clearShots() {
    Projectiles.clear('enemy');
  },
  /**
   * Runs the shared rules for one play step, after the enemies: the death sequence's countdown, the HUD's health
   * numbers, the stagger timer and phase changes.
   * @param {number} dt step length in seconds
   */
  update(dt) {
    const fight = Boss.active;
    if (!fight) return;
    const entity = fight.entity;
    if (dying > 0) {
      dying -= Time.unscaledDt;
      if (dying <= 0) finish();
      return;
    }
    fight.hp = entity.hp;
    fight.maxHp = entity.maxHp;
    if (fight.staggered > 0) fight.staggered -= dt;
    const phase = phaseOf(fight);
    if (phase > fight.phase) phaseChange(fight, phase);
  },
  /** Ends the fight because the room is left or rebuilt, restoring normal time if the boss was dying. */
  leave() {
    if (dying > 0) Time.setScale(1, 0);
    Boss.active = null;
    dying = 0;
    room = null;
  },
  /**
   * The boss's room, or the current room when no fight has started one.
   * @returns {Room | null} the room
   */
  get room() {
    return room || Collide.room;
  },
};
