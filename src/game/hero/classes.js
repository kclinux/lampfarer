// The three classes. DESIGN 4.2, ARCHITECTURE 3.12. Weapon numbers come from CLASS_BASE through
// Hero.stats (computeStats); this file decides how one trigger pull, the skill and the passive play.
//
//   Emberwright  Cinderwand: one ember bolt. Every 5th bolt blazes (x1.6 damage, pierces one more).
//                Nova (40 aether): radial burst, knockback.
//   Gladewatch   Thornbow: one arrow, hard knockback. Volley (35): 5 piercing arrows in a fan.
//                Passive: two dash charges (computeStats).
//   Stonewarden  Rune Gauntlet: three shards across 14 degrees (-7, 0, +7). Bulwark (45): a 1.5 s
//                barrier that reflects enemy shots, then a shockwave. Passive: dashing through enemies
//                damages and staggers them.
//
// Relics on the Stonewarden's two side shards: they burn enemies with Kindle (as a status) but carry no
// Kindle, Prism mirrors or wall bounce, and they stop at a puzzle piece without acting on it (puzzle: false,
// so a crystal is not flipped twice by one fan), so only the center shard acts on puzzle pieces like a single
// puzzle shot. The level proofs model the same rule (LEVELS 6): only the middle shard acts on puzzle pieces.
import { defineClass } from '../../core/registry.js';
import { Time } from '../../core/clock.js';
import { Sfx } from '../../audio/sfx.js';
import { Camera } from '../../gfx/camera.js';
import { Particles } from '../../gfx/particles.js';
import { Lights } from '../../gfx/lights.js';
import { Sprites } from '../../gfx/sprites.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
import { TUNING } from '../stats.js';
import { Entities } from '../entities.js';
import { Combat } from '../combat.js';
import { Projectiles } from '../projectiles.js';
import { TAU } from '../../core/mathx.js';

/** @typedef {import('../entities.js').Entity} Entity */
/** @typedef {import('../stats.js').HeroStats} HeroStats */
/** @typedef {import('../combat.js').HitInfo} HitInfo */
/** @typedef {import('../projectiles.js').ProjectileSpec} ProjectileSpec */
/** @typedef {import('../projectiles.js').Projectile} Projectile */
/** @typedef {import('./hero.js').ClassDefinition} ClassDefinition */
// Class hooks run only while the hero is in play: Hero calls them from its step, its shot and its dash, after
// fromState() has made Hero.e and recalculate() has set Hero.stats. So the checks below that the hero entity or its
// stats are there never return early; they let the code read them as set.

const heroPalette = Palette.hero;
const DEGREES = Math.PI / 180;
const scratch = { x: 0, y: 0 };
/**
 * A sound at a world point.
 * @param {string} id the sound
 * @param {number} x world x
 * @param {number} y world y
 */
function sfx(id, x, y) {
  scratch.x = x;
  scratch.y = y;
  Sfx.play(id, scratch);
}
/** @type {Entity[]} the enemies the Stonewarden dashes through, reused */
const near = [];
const BURN = Object.freeze({ burn: TUNING.kindleBurn });
const NOVA_BURN = Object.freeze({ burn: Object.freeze([3, 3]) });
const STUN = Object.freeze({ stun: 0.6 });
const SLOW = Object.freeze({ slow: Object.freeze([2, 0.6]) });

// Constant data objects on each projectile (p.data), so a target can tell what hit it.
const DATA_EMBERWRIGHT = Object.freeze({ heroClass: 'emberwright', blaze: false, skill: false });
const DATA_BLAZE = Object.freeze({ heroClass: 'emberwright', blaze: true, skill: false });
const DATA_GLADEWATCH = Object.freeze({ heroClass: 'gladewatch', blaze: false, skill: false });
const DATA_VOLLEY = Object.freeze({ heroClass: 'gladewatch', blaze: false, skill: true });
const DATA_STONEWARDEN = Object.freeze({ heroClass: 'stonewarden', blaze: false, skill: false });

// Projectile hooks: a little shake and kick on every hit, more on big ones. Hit-stop on crits and kills is the kernel's.
/**
 * A bolt's or a shard's hit: a little shake and kick.
 * @param {Projectile} projectile the shot that hit
 */
function onHitSmall(projectile) {
  Camera.shake(0.07);
  Camera.kick(Math.cos(projectile.angle) * 1.2, Math.sin(projectile.angle) * 1.2);
}
/**
 * An arrow's hit: a harder shake and kick.
 * @param {Projectile} projectile the shot that hit
 */
function onHitArrow(projectile) {
  Camera.shake(0.16);
  Camera.kick(Math.cos(projectile.angle) * 2.4, Math.sin(projectile.angle) * 2.4);
}
let blazeBurst = false;
/** @type {HitInfo} */
const BURST = { kind: 'skill', src: null, knockback: 160, critical: false, status: null, silent: false };
/**
 * A blaze's hit: a shake and a flame burst, and with the blaze burst talent a burst of damage round it.
 * @param {Projectile} projectile the shot that hit
 */
function onHitBlaze(projectile) {
  Camera.shake(0.2);
  Particles.emit('flame_burst', projectile.x, projectile.y);
  if (blazeBurst) {
    BURST.src = projectile.src;
    BURST.status = projectile.kindle ? BURN : null;
    Combat.hitArea(projectile.x, projectile.y, 44, projectile.damage * 0.6, BURST, 'enemy');
  }
}

// Spec overrides handed to Hero.shot (copied there, so these objects are reused).
const OVERRIDES_EMBER = { type: 'gp_ember', damage: 0, knockback: 110, data: DATA_EMBERWRIGHT, onHit: onHitSmall };
const OVERRIDES_BLAZE = { type: 'gp_blaze', damage: 0, pierce: 0, knockback: 260, data: DATA_BLAZE, onHit: onHitBlaze };
/** @type {Partial<ProjectileSpec>} */
const OVERRIDES_ARROW = {
  type: 'gp_arrow',
  damage: 0,
  knockback: 200,
  critical: undefined,
  data: DATA_GLADEWATCH,
  onHit: onHitArrow,
};
/** @type {Partial<ProjectileSpec>} */
const OVERRIDES_VOLLEY = {
  type: 'gp_volley',
  damage: 0,
  pierce: 99,
  knockback: 160,
  status: undefined,
  speed: 0,
  range: 0,
  data: DATA_VOLLEY,
  onHit: onHitArrow,
};
const OVERRIDES_SHARD = { type: 'gp_shard', damage: 0, knockback: 90, data: DATA_STONEWARDEN, onHit: onHitSmall };
/** @type {Partial<ProjectileSpec>} */
const OVERRIDES_SIDE = {
  type: 'gp_shard',
  damage: 0,
  knockback: 90,
  data: DATA_STONEWARDEN,
  onHit: onHitSmall,
  kindle: false,
  mirrors: false,
  bounce: 0,
  status: undefined,
  puzzle: false,
};

// ---------------------------------------------------------------- Emberwright
let novaEcho = 0;
/** @type {HitInfo} */
const NOVA = { kind: 'skill', src: null, knockback: 420, critical: false, status: null, silent: false };
/**
 * The Emberwright's nova: damage, knockback and maybe a burn to every enemy in a ring, with its effects.
 * @param {Entity} entity the hero entity
 * @param {HeroStats} stats the hero's stats
 * @param {number} radius the ring's radius, px
 * @param {number} multiplier the shot damage multiplier
 * @returns {number} how many enemies it hit
 */
function nova(entity, stats, radius, multiplier) {
  NOVA.src = entity;
  NOVA.status = stats.t.nova_burns ? NOVA_BURN : null;
  const hits = Combat.hitArea(entity.x, entity.y, radius, stats.shotDmg * multiplier, NOVA, 'enemy');
  Particles.emit('nova', entity.x, entity.y);
  Particles.ring(entity.x, entity.y, 14, radius, 0.32, heroPalette.gold, 6);
  Particles.ring(entity.x, entity.y, 6, radius * 0.7, 0.24, heroPalette.flame, 3);
  Lights.flash(entity.x, entity.y, radius * 2, heroPalette.gold, 1, 0.25);
  Camera.shake(0.32);
  if (hits > 0) Time.hitStop(0.05);
  return hits;
}
defineClass(
  'emberwright',
  /** @satisfies {ClassDefinition} */ ({
    reset() {
      novaEcho = 0;
    },
    fire(hero, stats, angle) {
      const entity = hero.e;
      if (!entity) return false;
      const every = stats.t.blaze_4 ? 4 : 5;
      blazeBurst = !!stats.t.blaze_burst;
      if (hero.pulls % every === 0) {
        // passive: every 5th bolt blazes and pierces
        OVERRIDES_BLAZE.damage = stats.shotDmg * 1.6;
        OVERRIDES_BLAZE.pierce = stats.pierce + 1;
        hero.shot(angle, OVERRIDES_BLAZE);
        sfx('shot_ember_blaze', entity.x, entity.y);
        Camera.shake(0.1);
        return true;
      }
      OVERRIDES_EMBER.damage = stats.shotDmg;
      hero.shot(angle, OVERRIDES_EMBER);
      sfx('shot_ember', entity.x, entity.y);
      return false;
    },
    skill: {
      id: 'nova',
      use(hero, stats) {
        const entity = hero.e;
        if (!entity) return false;
        nova(entity, stats, 120, 2.4);
        sfx('skill_nova', entity.x, entity.y);
        if (stats.t.nova_twice) novaEcho = 0.35;
        return true;
      },
      update(hero, dt) {
        if (novaEcho > 0) {
          novaEcho -= dt;
          const entity = hero.e,
            stats = hero.stats;
          if (novaEcho <= 0 && entity && stats) {
            nova(entity, stats, 160, 1.2);
            sfx('skill_nova', entity.x, entity.y);
          }
        }
      },
    },
  }),
);

// ---------------------------------------------------------------- Gladewatch
let nextCritical = false;
defineClass(
  'gladewatch',
  /** @satisfies {ClassDefinition} */ ({
    reset() {
      nextCritical = false;
    },
    fire(hero, stats, angle) {
      const entity = hero.e;
      if (!entity) return false;
      OVERRIDES_ARROW.damage = stats.shotDmg;
      OVERRIDES_ARROW.critical = nextCritical ? true : undefined;
      nextCritical = false;
      hero.shot(angle, OVERRIDES_ARROW);
      sfx('shot_arrow', entity.x, entity.y);
      return false;
    },
    skill: {
      id: 'volley',
      use(hero, stats) {
        const entity = hero.e;
        if (!entity) return false;
        const count = stats.t.volley_7 ? 7 : 5,
          spread = (stats.t.volley_7 ? 48 : 36) * DEGREES,
          aimAngle = hero.aimAngle;
        OVERRIDES_VOLLEY.damage = stats.shotDmg * 0.85;
        OVERRIDES_VOLLEY.status = stats.t.volley_slow ? SLOW : undefined;
        OVERRIDES_VOLLEY.speed = stats.shotSpeed * 1.1;
        OVERRIDES_VOLLEY.range = stats.shotRange;
        for (let i = 0; i < count; i++) hero.shot(aimAngle + (i / (count - 1) - 0.5) * spread, OVERRIDES_VOLLEY);
        sfx('skill_volley', entity.x, entity.y);
        Particles.emit('muzzle', entity.x + Math.cos(aimAngle) * 16, entity.y + Math.sin(aimAngle) * 16);
        Camera.kick(-Math.cos(aimAngle) * 6, -Math.sin(aimAngle) * 6);
        Camera.shake(0.18);
        return true;
      },
    },
    onDash(hero, phase) {
      const stats = hero.stats;
      if (phase === 'start' && stats && stats.t.dash_reload) nextCritical = true;
    },
  }),
);

// ---------------------------------------------------------------- Stonewarden
const SPREAD = 7 * DEGREES; // DESIGN 4.2 "14 degree spread": the fan is 14 degrees wide
let barrierTimer = 0,
  barrierMax = 1;
const dashHit = new Int32Array(24);
let dashHitCount = 0;
/** @type {HitInfo} */
const RAM = {
  kind: 'skill',
  src: null,
  x: 0,
  y: 0,
  dx: 0,
  dy: 0,
  knockback: 220,
  critical: false,
  status: STUN,
  silent: false,
};
/** @type {HitInfo} */
const BURST_WAVE = { kind: 'skill', src: null, knockback: 460, critical: false, status: null, silent: false };
const BARRIER_RADIUS = 44;
/** @type {Entity | null} the hero behind the barrier, for reflectOne */
let barrierEntity = null;
/** @type {HeroStats | null} its stats */
let barrierStats = null;
/**
 * Turns an enemy shot back from the Bulwark barrier when it is inside the ring, made stronger.
 * @param {Projectile} projectile an enemy shot
 */
function reflectOne(projectile) {
  const barrier = barrierEntity,
    stats = barrierStats;
  if (!barrier || !stats || projectile.arc) return;
  const dx = projectile.x - barrier.x,
    dy = projectile.y - barrier.y;
  if (dx * dx + dy * dy > BARRIER_RADIUS * BARRIER_RADIUS) return;
  // send it back where it came from, or straight out from the barrier
  const src = projectile.src;
  const angle = src && !src.dead ? Math.atan2(src.y - projectile.y, src.x - projectile.x) : Math.atan2(dy, dx);
  projectile.speed = Math.max(projectile.speed, 360);
  Projectiles.reflect(projectile, 'hero', angle);
  projectile.damage = Math.max(projectile.damage, stats.shotDmg * 1.5);
  Particles.emit('shield_block', projectile.x, projectile.y);
  sfx('skill_bulwark_reflect', projectile.x, projectile.y);
  if (stats.t.bulwark_heal) Combat.heal(barrier, 3);
}
defineClass(
  'stonewarden',
  /** @satisfies {ClassDefinition} */ ({
    reset() {
      barrierTimer = 0;
      dashHitCount = 0;
    },
    fire(hero, stats, angle) {
      const entity = hero.e;
      if (!entity) return false;
      OVERRIDES_SHARD.damage = stats.shotDmg;
      hero.shot(angle, OVERRIDES_SHARD);
      OVERRIDES_SIDE.damage = stats.shotDmg;
      OVERRIDES_SIDE.status = stats.kindle ? BURN : undefined;
      hero.shot(angle - SPREAD, OVERRIDES_SIDE);
      hero.shot(angle + SPREAD, OVERRIDES_SIDE);
      sfx('shot_shard', entity.x, entity.y);
      return false;
    },
    skill: {
      id: 'bulwark',
      use(hero, stats) {
        const entity = hero.e;
        if (!entity) return false;
        barrierMax = barrierTimer = stats.t.bulwark_long ? 2.2 : 1.5;
        sfx('skill_bulwark_up', entity.x, entity.y);
        Particles.emit('shield_block', entity.x, entity.y);
        Camera.shake(0.12);
        return true;
      },
      update(hero, dt) {
        const entity = hero.e,
          stats = hero.stats;
        if (!entity || !stats) return;
        if (barrierTimer > 0) {
          barrierEntity = entity;
          barrierStats = stats;
          Projectiles.each('enemy', reflectOne);
          barrierTimer -= dt;
          if (barrierTimer <= 0) {
            // then a shockwave
            BURST_WAVE.src = entity;
            const hits = Combat.hitArea(entity.x, entity.y, 130, stats.shotDmg * 3, BURST_WAVE, 'enemy');
            Particles.ring(entity.x, entity.y, BARRIER_RADIUS, 150, 0.35, heroPalette.gold, 7);
            Particles.emit('nova', entity.x, entity.y);
            Lights.flash(entity.x, entity.y, 260, heroPalette.gold, 1, 0.25);
            Camera.shake(0.4);
            if (hits > 0) Time.hitStop(0.06);
            sfx('skill_bulwark_burst', entity.x, entity.y);
          }
        }
        // passive: dashing through enemies damages and staggers them, once per enemy per dash
        if (hero.dashing) {
          const count = Entities.near(entity.x, entity.y, entity.r + 8, 'enemy', near);
          for (let i = 0; i < count; i++) {
            const target = near[i];
            let seen = false;
            for (let k = 0; k < dashHitCount; k++) {
              if (dashHit[k] === target.id) {
                seen = true;
                break;
              }
            }
            if (seen || target.spawning > 0) continue;
            if (dashHitCount < dashHit.length) dashHit[dashHitCount++] = target.id;
            const dx = target.x - entity.x,
              dy = target.y - entity.y,
              len = Math.sqrt(dx * dx + dy * dy) || 1;
            RAM.src = entity;
            RAM.x = target.x;
            RAM.y = target.y;
            RAM.dx = dx / len;
            RAM.dy = dy / len;
            RAM.knockback = stats.t.ram ? 380 : 220;
            Combat.damage(target, stats.shotDmg * (stats.t.ram ? 3 : 1.6), RAM);
            Particles.emit('hit_crit', target.x, target.y);
            Camera.shake(0.22);
            Time.hitStop(0.035);
          }
        }
      },
      // layer 9: the barrier, a ring of gold that thins as it runs out
      draw(ctx, hero) {
        const entity = hero.e;
        if (barrierTimer <= 0 || !entity) return;
        const left = barrierTimer / barrierMax,
          pulse = 1 + Math.sin(Renderer.time * 18) * 0.04;
        const glow = Sprites.glow(heroPalette.gold);
        ctx.globalAlpha = 0.35 + 0.25 * left;
        ctx.drawImage(
          glow.canvas,
          entity.rx - BARRIER_RADIUS * 1.5 * pulse,
          entity.ry - BARRIER_RADIUS * 1.5 * pulse,
          BARRIER_RADIUS * 3 * pulse,
          BARRIER_RADIUS * 3 * pulse,
        );
        ctx.globalAlpha = 0.5 + 0.4 * left;
        ctx.strokeStyle = heroPalette.flame;
        ctx.lineWidth = 2 + 2 * left;
        ctx.beginPath();
        ctx.arc(entity.rx, entity.ry, BARRIER_RADIUS * pulse, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      },
    },
    onDash(hero, phase) {
      if (phase === 'start') dashHitCount = 0;
    },
  }),
);
