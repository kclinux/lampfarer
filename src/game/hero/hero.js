// The hero (ARCHITECTURE 3.12). Moves, pushes, slides on ice, dashes, blinks and shoots. A class registered with
// defineClass (the files beside this one) does the trigger pull, the skill and the passives; without one the plain shot
// of CLASS_BASE is fired. Feel: input is read and answered on the same step; shots kick the camera back; dashes leave
// afterimages; footsteps puff dust and make a sound by floor.
//
// Shot geometry (for the level proofs, LEVELS 6): every hero shot starts at the hero's center.
// Against tiles and puzzle objects the kernel tests the shot's center point; against entities a
// circle of the projectile's radius.
import { TILE } from '../../core/const.js';
import { Registry } from '../../core/registry.js';
import { Events } from '../../core/events.js';
import { Input } from '../../core/input.js';
import { Options } from '../../core/options.js';
import { Cue } from '../../core/cue.js';
import { Log, messageOf } from '../../core/errors.js';
import { Camera } from '../../gfx/camera.js';
import { Particles } from '../../gfx/particles.js';
import { Sprites } from '../../gfx/sprites.js';
import { Renderer } from '../../gfx/renderer.js';
import { Palette } from '../../gfx/palette.js';
import * as Puzzle from '../../world/puzzle-core.js';
import { Collide } from '../../world/collide.js';
import { TUNING, computeStats } from '../stats.js';
import { Game } from '../state.js';
import { Entities } from '../entities.js';
import { Combat } from '../combat.js';
import { Projectiles } from '../projectiles.js';
import { TAU } from '../../core/mathx.js';

/** @typedef {import('../entities.js').Entity} Entity */
/** @typedef {import('../stats.js').HeroStats} HeroStats */
/**
 * The hero entity, with the four fields only the hero has always set: fromState() and recalculate() set aether and the
 * dash charges, fromState() and init() the timers.
 * @typedef {Entity & { aether: number, dashCharges: number, dashCd: number, hurtT: number }} HeroEntity
 */
/** @typedef {import('../projectiles.js').ProjectileSpec} ProjectileSpec */
/** @typedef {import('../projectiles.js').Projectile} Projectile */
/**
 * A class's behavior (ARCHITECTURE 3.12), as defineClass registers it. Each hook is handed the Hero module.
 * @typedef {object} ClassDefinition
 * @property {(hero: typeof Hero, stats: HeroStats, angle: number) => boolean | void} fire one trigger pull; true
 *   when the pull was a blaze
 * @property {{ id: string, use: (hero: typeof Hero, stats: HeroStats) => boolean,
 *   update?: (hero: typeof Hero, dt: number) => void,
 *   draw?: (ctx: CanvasRenderingContext2D, hero: typeof Hero, alpha: number) => void }} [skill] the class skill
 * @property {(hero: typeof Hero, phase: 'start' | 'end') => void} [onDash] at the start and end of a dash
 * @property {(hero: typeof Hero, pulls: number) => void} [onShot] after a pull; pulls counts the pulls in the room
 * @property {(hero: typeof Hero) => void} [reset] a new room or a respawn: clears the class's own state
 */

const heroPalette = Palette.hero;
const world = { x: 0, y: 0 }; // the mouse aim point in world space, reused
const blink = { x: 0, y: 0 }; // a blink's landing point, reused
/** The talent definitions, in the shape computeStats takes them. The save wiring uses this table too. */
export const talentDefinitions = Object.freeze({
  /**
   * A talent's definition.
   * @param {string} id the talent id
   * @returns {import('../stats.js').TalentMods | undefined} its mods and flags, or undefined when not registered
   */
  get(id) {
    return Registry.get('talent', id);
  },
});
// Reused event payloads and projectile spec, so a shot or a dash allocates nothing.
const shootEvent = { x: 0, y: 0, angle: 0, heroClass: '', blaze: false };
const dashEvent = { x: 0, y: 0, dx: 0, dy: 0, blink: false };
// The player's own light (LOOK: hero gold belongs to it alone). r is the reach: 220 lifts the dark fully
// out to ~100 px and leaves a warm pool about 4 tiles round.
const LIGHT_BASE = 220;
/** The light's intensity (its `i`, the lights' key for it): 1.8 doubles the warm bloom (the mask caps at 1). */
const HERO_LIGHT_INTENSITY = 1.8;
const light = { r: LIGHT_BASE, color: Palette.hero.gold, i: HERO_LIGHT_INTENSITY, flicker: 0.05 };
/** @type {readonly (keyof ProjectileSpec)[]} the spec fields a class may set through shot(angle, over) */
const SPEC_KEYS = [
  'type',
  'team',
  'src',
  'x',
  'y',
  'angle',
  'speed',
  'range',
  'damage',
  'pierce',
  'bounce',
  'mirrors',
  'kindle',
  'critical',
  'knockback',
  'status',
  'arc',
  'homing',
  'onHit',
  'onEnd',
  'data',
  'puzzle',
];
/** @type {ProjectileSpec} */
const spec = {
  type: '',
  team: 'hero',
  src: null,
  x: 0,
  y: 0,
  angle: 0,
  speed: 0,
  range: 0,
  damage: 0,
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
  // puzzle false: the shot stops at a puzzle piece without acting on it (ARCHITECTURE 3.13)
  puzzle: true,
};
const MUZZLE = { dir: 0 }; // particle options for the muzzle flash, reused
const FXDIR = { dir: 0 }; // particle options for dash and blink dust, reused
const PLAIN_DATA = Object.freeze({ heroClass: '', blaze: false, skill: false }); // `data` of a plain shot
// The hit info of the ember trail.
/** @type {import('../combat.js').HitInfo} */
const TRAIL_INFO = {
  kind: 'trail',
  src: null,
  x: 0,
  y: 0,
  dx: 0,
  dy: 0,
  knockback: 40,
  critical: false,
  status: null,
  silent: false,
};
/** @type {Entity[]} enemies standing in a trail point, reused */
const near = [];
// Ember trail of the Greaves at Lv3 (DESIGN 5.2): points dropped along a dash that hurt what walks in them.
const TRAIL_COUNT = 24,
  TRAIL_LIFE = 1.4,
  TRAIL_RADIUS = 20,
  TRAIL_EVERY = 0.35;
/** @type {{ on: boolean, x: number, y: number, age: number, hitTimer: number, fxTimer: number }[]} the trail points */
const trail = [];
for (let i = 0; i < TRAIL_COUNT; i++) trail.push({ on: false, x: 0, y: 0, age: 0, hitTimer: 0, fxTimer: 0 });
let trailNext = 0,
  trailDrop = 0;

// The hero's timers and movement state between steps. Buffers hold a press for TUNING.buffer seconds, so a press
// just before the action is possible is not lost.
let fireTimer = 0,
  dashTimer = 0,
  dashVx = 0,
  dashVy = 0,
  dashBuf = 0,
  skillBuf = 0,
  boostTimer = 0,
  toggleFire = false;
let slideX = 0,
  slideY = 0,
  lastTileX = -1,
  lastTileY = -1;
let stepCarry = 0,
  walkPhase = 0,
  shootPose = 0,
  castPose = 0,
  ghostTimer = 0,
  deadAt = -1,
  moving = false;

// Sprite args (constant objects, so the sprite cache costs nothing per frame). Rebuilt when the look changes.
/** @type {Readonly<Record<string, string | number>>[][] | null} */
let ARGS = null,
  argsSignature = '';
/**
 * Which hero view a facing shows.
 * @param {number} angle the facing, radians
 * @returns {number} 1 when facing up the screen, 2 down the screen, else 0 (side)
 */
function view(angle) {
  const sin = Math.sin(angle);
  return sin < -0.6 ? 1 : sin > 0.6 ? 2 : 0;
}
// Builds the frozen sprite args for every view and frame, unless the class and look are unchanged.
function buildArgs() {
  const look = /** @type {{ cloak?: number, skin?: number, hair?: number, style?: number }} */ (Game.hero.look || {}),
    signature = Game.hero.cls + '|' + look.cloak + '|' + look.skin + '|' + look.hair + '|' + look.style;
  if (signature === argsSignature && ARGS) return;
  argsSignature = signature;
  const args = /** @type {Readonly<Record<string, string | number>>[][]} */ ([[], [], []]); // viewNumber: 0 side, 1 from behind, 2 from the front
  ARGS = args;
  for (let viewNumber = 0; viewNumber < 3; viewNumber++) {
    for (let frame = 0; frame < 9; frame++) {
      args[viewNumber].push(
        Object.freeze({
          heroClass: Game.hero.cls,
          cloak: Number(look.cloak) | 0,
          skin: Number(look.skin) | 0,
          hair: Number(look.hair) | 0,
          style: Number(look.style) | 0,
          frame,
          view: viewNumber,
        }),
      );
    }
  }
}

/**
 * The hero entity, for the hooks and steps that run only once fromState() has made it: the play scene and the
 * renderer call them, and nothing does before a game is started or loaded.
 * @returns {HeroEntity} Hero.e
 */
function currentHero() {
  return /** @type {HeroEntity} */ (Hero.e);
}
/**
 * The hero's stats, for the same callers as me(): fromState() runs recalculate(), which sets them.
 * @returns {HeroStats} Hero.stats
 */
function myStats() {
  return /** @type {HeroStats} */ (Hero.stats);
}
/**
 * Takes this step's dash and skill presses into their buffers (TUNING.buffer seconds), and counts the buffers down by
 * dt when there is no new press. A locked hero keeps no buffered press.
 * @param {number} dt the seconds to count down: the step's length, or 0 on a frozen step
 */
function bufferPresses(dt) {
  if (Hero.locked) {
    dashBuf = 0;
    skillBuf = 0;
    return;
  }
  if (Input.pressed('dash')) dashBuf = TUNING.buffer;
  else if (dashBuf > 0) dashBuf -= dt;
  if (Input.pressed('skill')) skillBuf = TUNING.buffer;
  else if (skillBuf > 0) skillBuf -= dt;
}

// The hero entity's draw hooks, called by the renderer.
const DEFINITION = {
  /**
   * The hero's sprite.
   * @param {CanvasRenderingContext2D} ctx the canvas
   */
  draw(ctx) {
    Hero.draw(ctx);
  },
  /**
   * The ember trail's glow and the class skill's own.
   * @param {CanvasRenderingContext2D} ctx the canvas
   * @param {Entity} entity the hero entity
   * @param {number} alpha interpolation, 0 to 1
   */
  drawGlow(ctx, entity, alpha) {
    for (let i = 0; i < TRAIL_COUNT; i++) {
      const point = trail[i];
      if (!point.on) continue;
      const fade = 1 - point.age / TRAIL_LIFE,
        glow = Sprites.glow(heroPalette.ember);
      ctx.globalAlpha = 0.6 * fade;
      ctx.drawImage(glow.canvas, point.x - 22, point.y - 22, 44, 44);
    }
    ctx.globalAlpha = 1;
    const heroClass = Hero.heroClass();
    if (heroClass && heroClass.skill && heroClass.skill.draw) heroClass.skill.draw(ctx, Hero, alpha);
  },
  /**
   * The aim line.
   * @param {CanvasRenderingContext2D} ctx the canvas
   * @param {Entity} entity the hero entity
   */
  drawOver(ctx, entity) {
    // A faint line from the hero toward the aim point: the aim line option (DESIGN 9, ARCHITECTURE 7.5).
    if (Hero.locked || entity.dead || !Options.get('aimLine')) return;
    const aimCos = Math.cos(Hero.aimAngle),
      aimSin = Math.sin(Hero.aimAngle);
    ctx.fillStyle = heroPalette.flame;
    for (let i = 0; i < 7; i++) {
      const distance = 30 + i * 17;
      ctx.globalAlpha = 0.34 - i * 0.04;
      ctx.fillRect(entity.rx + aimCos * distance - 1.5, entity.ry + aimSin * distance - 1.5, 3, 3);
    }
    ctx.globalAlpha = 1;
  },
};

/**
 * A sound at a world point.
 * @param {string} id the sound
 * @param {number} x world x
 * @param {number} y world y
 */
function sfx(id, x, y) {
  Cue.sfx(id, x, y);
}
/**
 * The footstep sound for the floor: ice, soft (Thornwood or the second floor tile) or hard.
 * @param {import('../../world/room.js').Room} room the room
 * @param {number} tile the tile under the hero
 * @returns {string} the sound's id
 */
function stepSound(room, tile) {
  if (tile === Puzzle.Tile.ICE) return 'step_ice';
  return room.region === 'thornwood' || tile === Puzzle.Tile.FLOOR2 ? 'step_soft' : 'step_hard';
}
/**
 * Drops an ember trail point, reusing the oldest when all TRAIL_COUNT are burning.
 * @param {number} x world x
 * @param {number} y world y
 */
function dropTrail(x, y) {
  const point = trail[trailNext];
  trailNext = (trailNext + 1) % TRAIL_COUNT;
  point.on = true;
  point.x = x;
  point.y = y;
  point.age = 0;
  point.hitTimer = 0.05;
  point.fxTimer = 0;
}
/**
 * Ages the trail points; each live one burns the enemies in it for half the shot damage, every TRAIL_EVERY seconds.
 * @param {number} dt step length in seconds
 */
function updateTrail(dt) {
  const heroEntity = currentHero(),
    stats = myStats();
  for (let i = 0; i < TRAIL_COUNT; i++) {
    const point = trail[i];
    if (!point.on) continue;
    point.age += dt;
    if (point.age >= TRAIL_LIFE) {
      point.on = false;
      continue;
    }
    point.fxTimer -= dt;
    if (point.fxTimer <= 0) {
      point.fxTimer = 0.12;
      Particles.emit('ember_trail', point.x, point.y);
    }
    point.hitTimer -= dt;
    if (point.hitTimer > 0) continue;
    const count = Entities.near(point.x, point.y, TRAIL_RADIUS, 'enemy', near);
    if (count === 0) continue;
    point.hitTimer = TRAIL_EVERY;
    for (let k = 0; k < count; k++) {
      const target = near[k];
      TRAIL_INFO.src = heroEntity;
      TRAIL_INFO.x = target.x;
      TRAIL_INFO.y = target.y;
      TRAIL_INFO.dx = 0;
      TRAIL_INFO.dy = -1;
      Combat.damage(target, Math.max(1, stats.shotDmg * 0.5), TRAIL_INFO);
    }
  }
}

/** The hero: one entity, made once and reused, driven by input every play step. */
export const Hero = {
  /** @type {HeroEntity | null} the hero entity */
  e: null,
  /** @type {HeroStats | null} the derived stats (computeStats), rebuilt by recalculate() */
  stats: null,
  /** @type {number} the tile the hero stands on, x */
  tileX: 0,
  /** @type {number} the tile the hero stands on, y */
  tileY: 0,
  /** @type {number} where the hero aims, radians */
  aimAngle: 0,
  /** @type {boolean} true while input is ignored (any mode but playing) */
  locked: false,
  /** @type {boolean} true while sliding on ice */
  sliding: false,
  /** @type {boolean} true during a dash */
  dashing: false,
  /** @type {boolean} debug only: takes no damage */
  god: false,
  /** @type {number} trigger pulls since the room was entered (Emberwright's every-5th blaze counts these) */
  pulls: 0,
  /**
   * The hero's class definition.
   * @returns {ClassDefinition | null} the class registered for Game.hero.cls, or null in a build without it
   */
  heroClass() {
    return Registry.get('class', Game.hero.cls) || null;
  },
  /**
   * Seconds until the next shot can leave. Read only; the debug bot waits on it before it shoots.
   * @returns {number} 0 when ready
   */
  get fireWait() {
    return fireTimer > 0 ? fireTimer : 0;
  },
  /**
   * Rebuilds the stats from Game and clamps health, aether and dash charges to the new maxima. Call it after anything
   * that changes stats; level, gear, talent and relic changes do.
   * @returns {HeroStats} the new stats
   */
  recalculate() {
    const heroEntity = Hero.e || Entities.makeHero(DEFINITION);
    // aether and dashCharges are set below, the timers by fromState() or init().
    Hero.e = /** @type {HeroEntity} */ (heroEntity);
    const stats = computeStats(Game.hero, Game.gear, Game.relics, talentDefinitions);
    Hero.stats = stats;
    heroEntity.maxHp = stats.maxHp;
    if (heroEntity.hp > heroEntity.maxHp) heroEntity.hp = heroEntity.maxHp;
    if (heroEntity.aether === undefined || heroEntity.aether > stats.maxAether) heroEntity.aether = stats.maxAether;
    if (heroEntity.dashCharges === undefined || heroEntity.dashCharges > stats.dashCharges) {
      heroEntity.dashCharges = stats.dashCharges;
    }
    light.r = stats.lightRadius; // 220 px and 20 more per Lantern level (stats.js)
    buildArgs();
    return stats;
  },
  /**
   * Builds the hero entity from Game, for a new game or a loaded one. A saved health of 0 or less becomes full health.
   * @returns {Entity} the hero entity
   */
  fromState() {
    const heroEntity = Entities.makeHero(DEFINITION);
    // The hero fields are set below; recalculate() sets dashCharges.
    Hero.e = /** @type {HeroEntity} */ (heroEntity);
    heroEntity.hp = Game.hero.hp;
    heroEntity.aether = Game.hero.aether;
    heroEntity.dashCharges = undefined;
    heroEntity.dashCd = 0;
    heroEntity.hurtT = 0;
    heroEntity.light = light;
    Hero.recalculate();
    if (!(heroEntity.hp > 0)) heroEntity.hp = heroEntity.maxHp;
    Hero.god = false;
    toggleFire = false;
    return heroEntity;
  },
  /** Copies the live health (at least 1) and aether back into Game, before a save. */
  toState() {
    const heroEntity = Hero.e;
    if (heroEntity) {
      Game.hero.hp = Math.max(1, Math.round(heroEntity.hp));
      Game.hero.aether = Math.round(heroEntity.aether);
    }
  },
  /**
   * Locks or frees the hero's input; play locks it in every mode but playing.
   * @param {boolean} on true to lock
   */
  lock(on) {
    Hero.locked = on === true;
  },
  /**
   * Moves the hero to a point at once, stopping any motion, slide or dash. The tile is taken as already entered, so
   * landing on ice does not start a slide.
   * @param {number} x world x
   * @param {number} y world y
   */
  place(x, y) {
    const heroEntity = currentHero();
    heroEntity.x = x;
    heroEntity.y = y;
    heroEntity.px = x;
    heroEntity.py = y;
    heroEntity.rx = x;
    heroEntity.ry = y;
    heroEntity.vx = 0;
    heroEntity.vy = 0;
    heroEntity.kbx = 0;
    heroEntity.kby = 0;
    Hero.sliding = false;
    Hero.dashing = false;
    Hero.tileX = Math.floor(x / TILE);
    Hero.tileY = Math.floor(y / TILE);
    lastTileX = Hero.tileX;
    lastTileY = Hero.tileY;
  },
  /**
   * Turns the hero and the aim to an angle.
   * @param {number} angle radians
   */
  face(angle) {
    currentHero().facing = angle;
    Hero.aimAngle = angle;
  },
  /**
   * Adds aether, up to the maximum.
   * @param {number} amount the amount
   */
  addAether(amount) {
    const heroEntity = currentHero();
    heroEntity.aether = Math.min(myStats().maxAether, heroEntity.aether + amount);
  },
  /**
   * Clears the hero's passing combat state for a new room or a respawn, and resets the class's own state. A hero with
   * no health left stays dead: only a respawn, which fills the health first, brings the hero back.
   */
  init() {
    const heroEntity = currentHero();
    heroEntity.dead = !(heroEntity.hp > 0);
    heroEntity.invuln = 0;
    heroEntity.flash = 0;
    heroEntity.stun = 0;
    heroEntity.slowT = 0;
    heroEntity.slowK = 1;
    heroEntity.burnT = 0;
    heroEntity.kbx = 0;
    heroEntity.kby = 0;
    heroEntity.hurtT = 0;
    heroEntity.dashCd = 0;
    heroEntity.dashCharges = myStats().dashCharges;
    heroEntity.hidden = false;
    Hero.sliding = false;
    Hero.dashing = false;
    Hero.locked = false;
    Hero.pulls = 0;
    fireTimer = 0;
    dashTimer = 0;
    dashBuf = 0;
    skillBuf = 0;
    boostTimer = 0;
    stepCarry = 0;
    walkPhase = 0;
    shootPose = 0;
    castPose = 0;
    ghostTimer = 0;
    deadAt = -1;
    trailDrop = 0;
    for (let i = 0; i < TRAIL_COUNT; i++) trail[i].on = false;
    const heroClass = Hero.heroClass();
    if (heroClass && heroClass.reset) heroClass.reset(Hero);
  },
  /**
   * Combat calls it when the hero took damage: the hurt pose, and the burst of speed once the Mantle is level 3
   * (DESIGN 5.2).
   */
  hurt() {
    const heroEntity = currentHero();
    heroEntity.hurtT = 0.3;
    if (myStats().hurtBoost) boostTimer = 1;
  },
  /**
   * The hero's part of a step frozen by a hit-stop (ARCHITECTURE 2.5): a dash or skill press made now goes into its
   * buffer, so it fires on the first step after the freeze, and a shoot press with hold-to-fire off turns the firing
   * on or off as it would on any step. Nothing moves, nothing fires and no buffer counts down.
   */
  bufferInput() {
    const heroEntity = Hero.e;
    if (!heroEntity || heroEntity.dead) return;
    bufferPresses(0);
    if (!Hero.locked && Options.get('holdToFire') === false && Input.pressed('shoot')) toggleFire = !toggleFire;
  },
  /**
   * One play step for the hero (ARCHITECTURE 2.5 step a): timers, aim, move, push check, knockback, ice, shoot, dash
   * and skill.
   * @param {number} dt step length in seconds
   */
  update(dt) {
    const heroEntity = Hero.e,
      stats = myStats(),
      room = Collide.room;
    if (!heroEntity || !room || heroEntity.dead) return;
    heroEntity.px = heroEntity.x;
    heroEntity.py = heroEntity.y;
    if (heroEntity.invuln > 0) heroEntity.invuln -= dt;
    if (heroEntity.flash > 0) heroEntity.flash -= dt;
    if (heroEntity.hurtT > 0) heroEntity.hurtT -= dt;
    if (boostTimer > 0) boostTimer -= dt;
    if (fireTimer > 0) fireTimer -= dt;
    if (shootPose > 0) shootPose -= dt;
    if (castPose > 0) castPose -= dt;
    if (heroEntity.dashCharges < stats.dashCharges) {
      heroEntity.dashCd -= dt;
      if (heroEntity.dashCd <= 0) {
        heroEntity.dashCharges++;
        heroEntity.dashCd = stats.dashCd;
      }
    }
    Hero.addAether(stats.aetherRegen * dt);
    const heroClass = Hero.heroClass();
    if (heroClass && heroClass.skill && heroClass.skill.update) heroClass.skill.update(Hero, dt);
    updateTrail(dt);

    // aim: the mouse in world space, or the stick's last direction
    if (!Hero.locked) {
      if (Input.aim.mode === 'mouse') {
        Camera.viewToWorld(Input.aim.viewX, Input.aim.viewY, world);
        Hero.aimAngle = Math.atan2(world.y - heroEntity.y, world.x - heroEntity.x);
      } else Hero.aimAngle = Math.atan2(Input.aim.dy, Input.aim.dx);
      heroEntity.facing = Hero.aimAngle;
    }
    const moveX = Hero.locked ? 0 : Input.move.x,
      moveY = Hero.locked ? 0 : Input.move.y;
    bufferPresses(dt);

    moving = false;
    if (Hero.sliding) {
      // DESIGN 6.4: to the resting tile's center at slide speed, input ignored, dash disabled.
      const dx = slideX - heroEntity.x,
        dy = slideY - heroEntity.y,
        len = Math.sqrt(dx * dx + dy * dy),
        step = TUNING.slideSpeed * dt;
      if (len <= step) {
        heroEntity.x = slideX;
        heroEntity.y = slideY;
        Hero.sliding = false;
        heroEntity.vx = 0;
        heroEntity.vy = 0;
      } else {
        heroEntity.x += (dx / len) * step;
        heroEntity.y += (dy / len) * step;
        heroEntity.vx = (dx / len) * TUNING.slideSpeed;
        heroEntity.vy = (dy / len) * TUNING.slideSpeed;
      }
      ghostTimer -= dt;
      if (ghostTimer <= 0) {
        ghostTimer = 0.07;
        Particles.emit('ice_slide', heroEntity.x, heroEntity.y + 8);
      }
    } else if (Hero.dashing) {
      Collide.move(heroEntity, dashVx * dt, dashVy * dt);
      dashTimer -= dt;
      ghostTimer -= dt;
      if (ghostTimer <= 0) {
        ghostTimer = 0.035;
        Hero.afterimage();
      }
      if (stats.emberTrail) {
        trailDrop -= dt;
        if (trailDrop <= 0) {
          trailDrop = 0.03;
          dropTrail(heroEntity.x, heroEntity.y + 6);
        }
      }
      if (dashTimer <= 0) {
        Hero.dashing = false;
        Particles.emit('dust_land', heroEntity.x, heroEntity.y + 10, FXDIR);
        if (heroClass && heroClass.onDash) heroClass.onDash(Hero, 'end');
      } else Particles.emit('dash_trail', heroEntity.x, heroEntity.y);
    } else {
      const speed = stats.moveSpeed * (boostTimer > 0 ? 1.25 : 1) * (heroEntity.slowT > 0 ? heroEntity.slowK : 1);
      heroEntity.vx = moveX * speed;
      heroEntity.vy = moveY * speed;
      if (moveX !== 0 || moveY !== 0) {
        Collide.move(heroEntity, heroEntity.vx * dt, heroEntity.vy * dt);
        room.pushCheck(heroEntity, moveX, moveY, dt);
        moving = true;
      }
      if (dashBuf > 0 && heroEntity.dashCharges > 0) Hero.dash(moveX, moveY);
    }
    if (heroEntity.kbx !== 0 || heroEntity.kby !== 0) {
      if (!Hero.sliding) {
        // A knockback never carries the hero out of a room (ARCHITECTURE 3.12): only the hero's own walking or dash
        // goes through a door, so a hit cannot change the room under the player. A knockback step that would put
        // the hero into an exit zone is stopped at the door line, and the push ends there.
        const fromX = heroEntity.x,
          fromY = heroEntity.y;
        Collide.move(heroEntity, heroEntity.kbx * dt, heroEntity.kby * dt);
        if (room.inExit(heroEntity.x, heroEntity.y) && !room.inExit(fromX, fromY)) {
          const toX = heroEntity.x,
            toY = heroEntity.y;
          if (!room.inExit(toX, fromY)) heroEntity.y = fromY;
          else if (!room.inExit(fromX, toY)) heroEntity.x = fromX;
          else {
            heroEntity.x = fromX;
            heroEntity.y = fromY;
          }
          heroEntity.kbx = 0;
          heroEntity.kby = 0;
        }
      }
      const decay = Math.exp(-10 * dt);
      heroEntity.kbx *= decay;
      heroEntity.kby *= decay;
      if (heroEntity.kbx * heroEntity.kbx + heroEntity.kby * heroEntity.kby < 16) {
        heroEntity.kbx = 0;
        heroEntity.kby = 0;
      }
    }
    if (heroEntity.slowT > 0) {
      heroEntity.slowT -= dt;
      if (heroEntity.slowT <= 0) heroEntity.slowK = 1;
    }

    // footsteps: a puff and a sound every 36 px walked
    if (moving) {
      const movedX = heroEntity.x - heroEntity.px,
        movedY = heroEntity.y - heroEntity.py,
        distance = Math.sqrt(movedX * movedX + movedY * movedY);
      walkPhase += distance / 12;
      stepCarry += distance;
      if (stepCarry >= 36) {
        stepCarry -= 36;
        const tile = room.tileAt(Math.floor(heroEntity.x / TILE), Math.floor(heroEntity.y / TILE));
        sfx(stepSound(room, tile), heroEntity.x, heroEntity.y);
        Particles.emit('dust_step', heroEntity.x, heroEntity.y + 10);
      }
    } else walkPhase = 0;

    // tile, and ice: entering an ice tile slides in the cardinal direction of the dominant movement (DESIGN 6.4)
    const tileX = Math.floor(heroEntity.x / TILE),
      tileY = Math.floor(heroEntity.y / TILE);
    if (tileX !== lastTileX || tileY !== lastTileY) {
      const tileStepX = tileX - lastTileX,
        tileStepY = tileY - lastTileY;
      lastTileX = tileX;
      lastTileY = tileY;
      if (!Hero.sliding && room.tileAt(tileX, tileY) === Puzzle.Tile.ICE) {
        let dir;
        if (Math.abs(tileStepX) + Math.abs(tileStepY) === 1) {
          dir = tileStepX > 0 ? 'e' : tileStepX < 0 ? 'w' : tileStepY > 0 ? 's' : 'n';
        } else {
          const vx = heroEntity.x - heroEntity.px,
            vy = heroEntity.y - heroEntity.py;
          dir = Math.abs(vx) >= Math.abs(vy) ? (vx > 0 ? 'e' : 'w') : vy > 0 ? 's' : 'n';
        }
        const dest = Puzzle.slideDest(room.puzzle, tileX, tileY, dir);
        if (dest.x !== tileX || dest.y !== tileY) {
          Hero.sliding = true;
          if (Hero.dashing) {
            Hero.dashing = false;
            if (heroClass && heroClass.onDash) heroClass.onDash(Hero, 'end');
          }
          slideX = (dest.x + 0.5) * TILE;
          slideY = (dest.y + 0.5) * TILE;
          ghostTimer = 0;
          sfx('ice_slide', heroEntity.x, heroEntity.y);
        }
      }
    }
    Hero.tileX = tileX;
    Hero.tileY = tileY;

    // shoot (allowed while sliding, DESIGN 6.4) and skill
    if (!Hero.locked) {
      let firing;
      if (Options.get('holdToFire') !== false) firing = Input.down('shoot');
      else {
        if (Input.pressed('shoot')) toggleFire = !toggleFire;
        firing = toggleFire;
      }
      if (firing && fireTimer <= 0) {
        const period = 1 / stats.shotRate;
        // carry the remainder: the rate is exact over time
        fireTimer = fireTimer + period > 0 ? fireTimer + period : period;
        Hero.fire(Hero.aimAngle);
      }
      if (fireTimer < 0 && !firing) fireTimer = 0;
      if (skillBuf > 0 && heroClass && heroClass.skill) {
        skillBuf = 0;
        if (heroEntity.aether >= stats.skillCost && heroClass.skill.use(Hero, stats)) {
          heroEntity.aether -= stats.skillCost;
          castPose = 0.3;
          if (stats.skillHeal > 0) {
            Combat.heal(heroEntity, stats.skillHeal);
            Particles.emit('heal', heroEntity.x, heroEntity.y);
          }
          Events.emit('hero:skill', { id: heroClass.skill.id });
        } else sfx('skill_fail', heroEntity.x, heroEntity.y);
      }
    } else toggleFire = false;
  },
  /**
   * One trigger pull: the class's fire() if it is registered, else the plain shot of its numbers. Then the muzzle
   * flash, the camera kick and `hero:shoot`.
   * @param {number} angle aim, radians
   */
  fire(angle) {
    const heroEntity = currentHero(),
      stats = myStats(),
      heroClass = Hero.heroClass();
    Hero.pulls++;
    let blaze = false;
    if (heroClass && heroClass.fire) {
      try {
        blaze = heroClass.fire(Hero, stats, angle) === true;
        if (heroClass.onShot) heroClass.onShot(Hero, Hero.pulls);
      } catch (err) {
        Log.error('class fire failed: ' + messageOf(err), err);
      }
    } else {
      for (let i = 0; i < stats.shots; i++) {
        // spread is the whole fan (stats.js)
        const shotAngle = angle + (stats.shots > 1 ? (i / (stats.shots - 1) - 0.5) * stats.spread : 0);
        Hero.shot(shotAngle, null);
      }
      sfx(
        Game.hero.cls === 'gladewatch' ? 'shot_arrow' : Game.hero.cls === 'stonewarden' ? 'shot_shard' : 'shot_ember',
        heroEntity.x,
        heroEntity.y,
      );
    }
    const angleCos = Math.cos(angle),
      angleSin = Math.sin(angle);
    MUZZLE.dir = angle;
    Particles.emit('muzzle', heroEntity.x + angleCos * 16, heroEntity.y + angleSin * 16, MUZZLE);
    const kick = Game.hero.cls === 'gladewatch' ? 3.2 : Game.hero.cls === 'stonewarden' ? 2.6 : 1.6;
    Camera.kick(-angleCos * kick * (blaze ? 2 : 1), -angleSin * kick * (blaze ? 2 : 1));
    shootPose = 0.1;
    shootEvent.x = heroEntity.x;
    shootEvent.y = heroEntity.y;
    shootEvent.angle = angle;
    shootEvent.heroClass = Game.hero.cls;
    shootEvent.blaze = blaze;
    Events.emit('hero:shoot', shootEvent);
  },
  /**
   * Fires one hero projectile with the stats and the relic rules of ARCHITECTURE 3.12 filled in. It starts at the
   * hero's center (see the note at the top of this file).
   * @param {number} angle direction, radians
   * @param {Partial<ProjectileSpec> | null} over spec fields to set over the defaults (those in SPEC_KEYS), or null
   * @returns {Projectile | null} the projectile, or null when the pool is full
   */
  shot(angle, over) {
    const heroEntity = currentHero(),
      stats = myStats();
    spec.type = '';
    spec.team = 'hero';
    spec.src = heroEntity;
    spec.x = heroEntity.x;
    spec.y = heroEntity.y;
    spec.angle = angle;
    spec.speed = stats.shotSpeed;
    spec.range = stats.shotRange;
    spec.damage = stats.shotDmg;
    spec.pierce = stats.pierce;
    spec.kindle = stats.kindle;
    spec.mirrors = stats.prism;
    spec.bounce = stats.prism ? 1 : 0;
    spec.critical = Combat.rollCritical(stats.critChance);
    spec.knockback = 120;
    spec.status = null;
    spec.arc = null;
    spec.homing = 0;
    spec.onHit = null;
    spec.onEnd = null;
    spec.data = PLAIN_DATA;
    spec.puzzle = true;
    if (over) {
      // The spec and the fields over it, by field name, for a copy that treats every field alike.
      /** @type {Record<string, unknown>} */
      const fields = spec;
      /** @type {Readonly<Record<string, unknown>>} */
      const given = over;
      for (let i = 0; i < SPEC_KEYS.length; i++) {
        const key = SPEC_KEYS[i];
        if (given[key] !== undefined) fields[key] = given[key];
      }
    }
    return Projectiles.fire(spec);
  },
  /**
   * Dashes, or with Windstep blinks when a gap lies ahead within dash reach (ARCHITECTURE 9, item 2). Spends a dash
   * charge and emits `hero:dash`.
   * @param {number} moveX move input x; with no move input the dash follows the aim
   * @param {number} moveY move input y
   */
  dash(moveX, moveY) {
    const heroEntity = currentHero(),
      stats = myStats(),
      room = /** @type {import('../../world/room.js').Room} */ (Collide.room); // update() dashes only in a room
    let dx = moveX,
      dy = moveY;
    if (dx === 0 && dy === 0) {
      dx = Math.cos(Hero.aimAngle);
      dy = Math.sin(Hero.aimAngle);
    }
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= len;
    dy /= len;
    dashBuf = 0;
    if (heroEntity.dashCharges === stats.dashCharges) heroEntity.dashCd = stats.dashCd;
    heroEntity.dashCharges--;
    dashEvent.x = heroEntity.x;
    dashEvent.y = heroEntity.y;
    dashEvent.dx = dx;
    dashEvent.dy = dy;
    dashEvent.blink = false;
    const heroClass = Hero.heroClass();
    if (stats.windstep) {
      const horizontal = Math.abs(dx) >= Math.abs(dy),
        stepX = horizontal ? (dx > 0 ? 1 : -1) : 0,
        stepY = horizontal ? 0 : dy > 0 ? 1 : -1;
      for (let k = 0; k < 3; k++) {
        const stepTileX = Hero.tileX + stepX * k,
          stepTileY = Hero.tileY + stepY * k;
        if (k > 0 && !Puzzle.walkable(room.puzzle, stepTileX, stepTileY)) break;
        if (room.blinkTarget((stepTileX + 0.5) * TILE, (stepTileY + 0.5) * TILE, dx, dy, blink)) {
          Hero.afterimage();
          FXDIR.dir = Math.atan2(dy, dx);
          Particles.emit('blink_out', heroEntity.x, heroEntity.y, FXDIR);
          const keepX = heroEntity.px,
            keepY = heroEntity.py;
          Hero.place(blink.x, blink.y);
          heroEntity.px = keepX;
          heroEntity.py = keepY;
          lastTileX = Hero.tileX - stepX;
          lastTileY = Hero.tileY - stepY; // the landing tile counts as entered (ice slides on)
          heroEntity.invuln = Math.max(heroEntity.invuln, TUNING.dashTime);
          Particles.emit('blink_in', heroEntity.x, heroEntity.y);
          Camera.kick(dx * 3, dy * 3);
          sfx('blink', heroEntity.x, heroEntity.y);
          dashEvent.blink = true;
          if (heroClass && heroClass.onDash) {
            heroClass.onDash(Hero, 'start');
            heroClass.onDash(Hero, 'end');
          }
          Events.emit('hero:dash', dashEvent);
          return;
        }
      }
    }
    Hero.dashing = true;
    dashTimer = TUNING.dashTime;
    ghostTimer = 0;
    trailDrop = 0;
    const dashSpeed = TUNING.dashDistance / TUNING.dashTime;
    dashVx = dx * dashSpeed;
    dashVy = dy * dashSpeed;
    heroEntity.invuln = Math.max(heroEntity.invuln, TUNING.dashTime);
    Camera.kick(dx * 2.5, dy * 2.5);
    FXDIR.dir = Math.atan2(-dy, -dx);
    Particles.emit('dust_land', heroEntity.x, heroEntity.y + 10, FXDIR);
    sfx('dash', heroEntity.x, heroEntity.y);
    if (heroClass && heroClass.onDash) heroClass.onDash(Hero, 'start');
    Events.emit('hero:dash', dashEvent);
  },
  /** Leaves a fading copy of the hero where it stands, for a dash or a blink. Cosmetic. */
  afterimage() {
    const heroEntity = currentHero();
    if (!Sprites.has('hero') || !ARGS) return;
    const facingView = view(heroEntity.facing);
    Particles.afterimage(
      Sprites.get('hero', ARGS[facingView][6]),
      heroEntity.x,
      heroEntity.y,
      0,
      heroPalette.gold,
      0.22,
    );
  },
  /**
   * The sprite frame for this moment.
   * @returns {number} 0 idle, 1-4 walk, 5 shoot, 6 dash, 7 hurt or dead, 8 cast
   */
  frame() {
    const heroEntity = currentHero();
    if (heroEntity.dead || heroEntity.hurtT > 0) return 7;
    if (Hero.dashing) return 6;
    if (castPose > 0) return 8;
    if (shootPose > 0) return 5;
    if (moving) return 1 + (Math.floor(walkPhase) & 3);
    return 0;
  },
  /**
   * Draws the hero in the sorted layer, with squash and stretch, the hurt blink and the death fade. Uses the `hero`
   * sprite when it is registered, else a plain stand-in figure.
   * @param {CanvasRenderingContext2D} ctx the world context
   */
  draw(ctx) {
    const heroEntity = currentHero();
    let alpha = 1;
    if (heroEntity.dead) {
      if (deadAt < 0) deadAt = Renderer.time;
      alpha = Math.max(0, 1 - (Renderer.time - deadAt) / 0.9);
    } else if (heroEntity.invuln > 0 && !Hero.dashing && Math.floor(heroEntity.invuln * 20) % 2 === 0) alpha = 0.45;
    const frame = Hero.frame();
    // squash and stretch: a lean into the dash, a bob while walking, a breath while idle
    let scaleX = 1,
      scaleY = 1,
      offsetY = 0;
    if (Hero.dashing) {
      scaleX = 1.14;
      scaleY = 0.9;
    } else if (moving) offsetY = -Math.abs(Math.sin((walkPhase * Math.PI) / 2)) * 2;
    else scaleY = 1 + Math.sin(Renderer.time * 2.6) * 0.018;
    if (heroEntity.dead) {
      scaleY = Math.max(0.3, alpha);
      scaleX = 1 + (1 - alpha) * 0.3;
    }
    const flip = Math.cos(heroEntity.facing) < 0 ? -1 : 1;
    if (Sprites.has('hero') && ARGS) {
      const sprite = Sprites.get('hero', ARGS[view(heroEntity.facing)][frame]);
      Sprites.drawTransformed(
        ctx,
        heroEntity.flash > 0 ? Sprites.flash(sprite) : sprite,
        heroEntity.rx,
        heroEntity.ry + offsetY,
        0,
        flip * scaleX,
        scaleY,
        alpha,
      );
    } else {
      // plain stand-in until the gfx hero is in the build: a cloaked figure with a lantern glint
      ctx.globalAlpha = alpha;
      ctx.fillStyle = heroEntity.flash > 0 ? '#ffffff' : '#7a4a2e';
      ctx.beginPath();
      ctx.ellipse(
        heroEntity.rx,
        heroEntity.ry + offsetY,
        heroEntity.r * scaleX,
        heroEntity.r * scaleY * 1.1,
        0,
        0,
        TAU,
      );
      ctx.fill();
      ctx.fillStyle = heroEntity.flash > 0 ? '#ffffff' : '#e8c79a';
      ctx.beginPath();
      ctx.arc(heroEntity.rx, heroEntity.ry + offsetY - 7, 6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = heroPalette.gold;
      ctx.beginPath();
      ctx.arc(
        heroEntity.rx + Math.cos(heroEntity.facing) * 10,
        heroEntity.ry + offsetY + Math.sin(heroEntity.facing) * 10,
        3.2,
        0,
        TAU,
      );
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  },
};
