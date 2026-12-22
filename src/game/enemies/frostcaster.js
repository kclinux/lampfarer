// Frostcaster (Glimmerdeep): keeps its distance and lobs frost. Tell: it lifts its staff for 0.5 s
// (crystal brightens, eyes turn red), then lobs a frost orb at where the hero is; the landing circle shows
// for the whole flight (0.85 s). Where it lands, a frost patch stays for 3.5 s and slows the hero.
// Look: a small robed caster, a little taller than the hero: a pale blue bell of a robe, a violet pointed
// hood with two cyan eyes in its dark, and a staff taller than itself with an ice crystal on top.
// Frames: 0 stand, 1 and 2 glide (the hem sways), 3 staff raised (the tell), 4 staff swung down (the cast), 5 hurt.
import { defineEnemy } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Combat } from '../combat.js';
import { Entities } from '../entities.js';
import { Behavior } from '../ai.js';
import { Rng } from '../../core/rng.js';
import { GLIMMERDEEP, FRAME_ARGS, TAU, sfx, fx, drawEliteGlow, eliteTick } from './_kit.js';
import {
  creature,
  spike,
  crystal,
  bar,
  eye,
  line,
  BODY,
  PART,
  DETAIL,
  DANGER,
  drawBody,
  drawWindup,
  drawStun,
  drawEliteMark,
  drawEliteRing,
  reel,
  beat,
  moving,
  after,
} from './_art.js';
/** @typedef {import('./_kit.js').FrameArgs} FrameArgs */

const ROBE = Paint.mix(GLIMMERDEEP.light, GLIMMERDEEP.midtone, 0.25),
  ROBE_SHADOW = Paint.darken(ROBE, 0.25),
  HOOD = Paint.mix(GLIMMERDEEP.alternate, GLIMMERDEEP.light, 0.3),
  TRIM = GLIMMERDEEP.detail;
const STAFF = Paint.mix(GLIMMERDEEP.alternate, GLIMMERDEEP.detail, 0.45),
  FACE = Paint.darken(GLIMMERDEEP.dark, 0.05),
  HAND = Paint.lighten(ROBE, 0.3);
const CAST = 0.5,
  FLIGHT = 0.85,
  RADIUS = 46,
  PATCH_RADIUS = 42,
  PATCH_TIME = 3.5;
const ARC = { targetX: 0, targetY: 0, time: FLIGHT, radius: RADIUS };
const SLOW = Object.freeze({ slow: Object.freeze([1.2, 0.6]) });
/**
 * Whether an entity is a frostcaster, so its data is a frostcaster's.
 * @param {import('../entities.js').Entity | null} entity the entity, or null
 * @returns {entity is import('../entities.js').Entity<FrostcasterData>} true for a frostcaster
 */
function isFrostcaster(entity) {
  return entity !== null && entity.kind === 'frostcaster';
}
/**
 * A frost lob lands: it leaves a frost patch, in the place of its shooter's oldest.
 * @param {import('../projectiles.js').Projectile} projectile the lob
 * @param {number} x where it landed, x
 * @param {number} y where it landed, y
 */
function landed(projectile, x, y) {
  const shooter = projectile.src;
  sfx('frost_land', x, y);
  // A lob's shooter is always a frostcaster: only its update fires LOB, and Behavior.fire makes it the shot's src.
  if (!isFrostcaster(shooter) || shooter.dead || !shooter.data || !shooter.data.patches) return;
  const patches = shooter.data.patches;
  let slot = patches[0];
  for (let i = 0; i < patches.length; i++) if (patches[i].t < slot.t) slot = patches[i];
  slot.x = x;
  slot.y = y;
  slot.t = PATCH_TIME;
  fx('en_frost_patch', x, y);
}
const LOB = {
  type: 'gp_frost',
  speed: 0,
  range: 600,
  damage: 12,
  knockback: 90,
  status: SLOW,
  arc: ARC,
  onEnd: landed,
};

//          hem sway   staff foot x, top x, top y   hand y   eyes   free arm up
const POSE = [
  [0, 13, 13, -30, -8, 0, 0],
  [-1.5, 13, 13.5, -31, -9, 0, 0],
  [1.5, 13, 12.5, -31, -9, 0, 0],
  [0, 12, 14, -40, -18, 1, 1],
  [1, 14, 25, -14, -6, 1, 0],
  [2, 11, 9, -29, -8, 2, 0],
];
const TOP = [13, -30, 13.5, -31, 12.5, -31, 14, -40, 25, -14, 9, -29]; // where the crystal is, per frame (for its glow)
creature('enemy:frostcaster', 72, 84, 30, 58, 1, function (ctx, /** @type {FrameArgs} */ args) {
  const pose = POSE[args.frame] || POSE[0],
    sway = pose[0],
    footX = pose[1],
    topX = pose[2],
    topY = pose[3];
  Paint.poly(
    ctx,
    [
      -9,
      -10,
      -4,
      -15,
      5,
      -15,
      9,
      -10,
      13 - sway,
      12,
      7 - sway,
      14.5,
      1 - sway * 0.6,
      12.5,
      -5 - sway,
      14.5,
      -12 - sway,
      12,
    ],
    ROBE,
    BODY,
  ); // the robe: a bell
  line(ctx, TRIM, 1.6, [-11 - sway, 9.5, -5 - sway, 11.5, 1 - sway * 0.6, 9.8, 7 - sway, 11.5, 12 - sway, 9.5]); // its hem
  line(ctx, ROBE_SHADOW, 1.3, [-3, -8, -4.5 - sway * 0.5, 8]);
  line(ctx, ROBE_SHADOW, 1.3, [4, -8, 5 - sway * 0.5, 8]); // folds
  spike(ctx, -5, -25, -2.5, 13, 10, HOOD, PART, null, 2); // the hood's point, trailing
  Paint.blob(ctx, 0.5, -21, 11.5, 11.5, HOOD, BODY); // the hood
  Paint.blob(ctx, 3.2, -20, 7.2, 7.8, FACE, { lineWidth: 1.2, shade: 0.1, highlight: 0 }); // the dark inside it
  const iris = pose[5] === 1 ? DANGER : GLIMMERDEEP.accent;
  eye(ctx, 1.3, -20, 2.4, iris, pose[5] === 2 ? 2 : 0);
  eye(ctx, 7, -20, 2.1, iris, pose[5] === 2 ? 2 : 0);
  Paint.blob(ctx, 0.5, -10.5, 9.5, 3.6, TRIM, DETAIL); // a pale collar
  if (pose[6]) {
    bar(ctx, -6, -9, -11, -19, 3.4, ROBE);
    Paint.blob(ctx, -11.5, -20.5, 2.8, 2.8, HAND, DETAIL);
  } // the free hand, lifted
  bar(ctx, footX, args.frame === 4 ? 2 : 14, topX, topY + 6, 2.4, STAFF); // the staff
  const handY = pose[4],
    handX = footX + (topX - footX) * ((14 - handY) / (14 - topY - 6));
  bar(ctx, 6, -8, handX - 1, handY, 3.4, ROBE);
  Paint.blob(ctx, handX, handY, 2.9, 2.9, HAND, DETAIL); // the staff hand and its sleeve
  const staffAngle = Math.atan2(topY + 6 - 14, topX - footX) + Math.PI / 2;
  ctx.save();
  ctx.translate(topX, topY + 6);
  ctx.rotate(staffAngle);
  line(ctx, Paint.outlineOf(STAFF), 3.4, [-4.5, -3, 0, 1, 4.5, -3]);
  line(ctx, STAFF, 1.6, [-4.5, -3, 0, 1, 4.5, -3]); // the cradle
  ctx.restore();
  crystal(
    ctx,
    topX + Math.sin(staffAngle) * 0,
    topY + 5,
    args.frame === 3 || args.frame === 4 ? 15 : 13,
    args.frame === 3 || args.frame === 4 ? 9.5 : 8.5,
    GLIMMERDEEP.detail,
    (topX - footX) * 0.35,
  );
});

const SPEED = 75;
/** @typedef {{ cd: number, patches: { x: number, y: number, t: number }[], tx: number, ty: number, _f?: number, _in?: number, _out?: number, _aura?: number }} FrostcasterData a frostcaster's own state, in enemy.data */
defineEnemy(
  'frostcaster',
  /** @satisfies {import('../entities.js').EntityDefinition<FrostcasterData>} */ ({
    hp: 40,
    dmg: 12,
    speed: SPEED,
    r: 13,
    mass: 1,
    move: 'walk',
    contact: false,
    shadow: 13,
    light: { r: 70, color: GLIMMERDEEP.accent, i: 0.4 },
    init(enemy) {
      enemy.data = { cd: 1.2 + Rng.game.next(), patches: [], tx: 0, ty: 0 };
      for (let i = 0; i < 3; i++) enemy.data.patches.push({ x: 0, y: 0, t: 0 });
      Behavior.setState(enemy, 'idle');
    },
    update(enemy, room, dt) {
      const data = enemy.data,
        hero = Entities.hero;
      eliteTick(enemy, dt);
      for (let i = 0; i < 3; i++) {
        const patch = data.patches[i];
        if (patch.t <= 0) continue;
        patch.t -= dt;
        if (hero && !hero.dead) {
          const dx = hero.x - patch.x,
            dy = hero.y - patch.y;
          if (dx * dx + dy * dy < PATCH_RADIUS * PATCH_RADIUS) Combat.status(hero, 'slow', 0.15, 0.55);
        }
      }
      if (enemy.state === 'idle') {
        Behavior.wander(enemy, 22, dt);
        if (Behavior.sees(enemy, 400)) Behavior.setState(enemy, 'keep');
      } else if (enemy.state === 'keep') {
        Behavior.keepRange(enemy, 150, 260, SPEED, dt);
        enemy.facing = Behavior.heroAngle(enemy); // backs off still facing the hero
        data.cd -= dt;
        if (data.cd <= 0 && hero && Behavior.sees(enemy, 360)) {
          sfx('frost_cast', enemy.x, enemy.y);
          Behavior.setState(enemy, 'cast');
        }
      } else if (enemy.state === 'cast') {
        enemy.vx = 0;
        enemy.vy = 0;
        enemy.facing = Behavior.heroAngle(enemy);
        if (enemy.t >= CAST) {
          const count = enemy.elite ? 2 : 1;
          for (let i = 0; i < count; i++) {
            ARC.targetX = hero ? hero.x + hero.vx * 0.35 * i : enemy.x;
            ARC.targetY = hero ? hero.y + hero.vy * 0.35 * i : enemy.y;
            Behavior.fire(enemy, enemy.facing, LOB);
          }
          data.cd = (enemy.elite ? 1.8 : 2.4) + Rng.game.next() * 0.6;
          Behavior.setState(enemy, 'keep');
        }
      }
    },
    draw(ctx, enemy) {
      const state = enemy.state,
        thrown = after(enemy, 'cast');
      let frame = FRAME_ARGS[0],
        scaleY = 1 + Math.sin(enemy.t * 3 + enemy.id) * 0.02;
      const offsetY = Math.sin(enemy.t * 2.2 + enemy.id) * 1;
      if (reel(enemy) > 0.3) frame = FRAME_ARGS[5];
      else if (state === 'cast') {
        frame = FRAME_ARGS[3];
        scaleY = 1 + 0.04 * Math.min(1, enemy.t / CAST);
      } else if (thrown >= 0 && thrown < 0.22) {
        frame = FRAME_ARGS[4];
      } // the staff comes down: the cast
      else if (moving(enemy)) frame = beat(enemy, 3) ? FRAME_ARGS[1] : FRAME_ARGS[2];
      enemy.data._f = frame.frame;
      drawBody(ctx, enemy, 'enemy:frostcaster', frame, 1, scaleY, 0, false, 0, offsetY);
    },
    drawDecal(ctx, enemy) {
      drawEliteRing(ctx, enemy, GLIMMERDEEP.accent);
      const patches = enemy.data.patches;
      for (let i = 0; i < 3; i++) {
        const patch = patches[i];
        if (patch.t <= 0) continue;
        const alpha = Math.min(1, patch.t / 0.5, (PATCH_TIME - patch.t) / 0.15 + 0.2);
        ctx.globalAlpha = 0.45 * alpha;
        ctx.fillStyle = GLIMMERDEEP.light;
        ctx.beginPath();
        ctx.ellipse(patch.x, patch.y, PATCH_RADIUS, PATCH_RADIUS * 0.8, 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 0.7 * alpha;
        ctx.strokeStyle = GLIMMERDEEP.detail;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(patch.x, patch.y, PATCH_RADIUS - 2, PATCH_RADIUS * 0.8 - 2, 0, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    },
    drawGlow(ctx, enemy) {
      drawEliteGlow(ctx, enemy, GLIMMERDEEP.accent);
      if (enemy.spawning > 0) return;
      const offset = ((enemy.data._f || 0) | 0) * 2,
        flip = Math.cos(enemy.facing) >= 0 ? 1 : -1,
        scale = enemy.scale; // the crystal's own light, brighter as it lifts
      const cast = enemy.state === 'cast' ? Math.min(1, enemy.t / CAST) : 0;
      Paint.glow(
        ctx,
        enemy.rx + flip * TOP[offset] * scale,
        enemy.ry - enemy.z + (TOP[offset + 1] - 2) * scale,
        (14 + 16 * cast) * scale,
        GLIMMERDEEP.accent,
        0.45 + 0.4 * cast,
      );
    },
    drawOver(ctx, enemy) {
      drawStun(ctx, enemy, 34);
      drawEliteMark(ctx, enemy, 'glimmerdeep', 46);
      if (enemy.state === 'cast') drawWindup(ctx, enemy, enemy.t / CAST);
    },
    onDeath(enemy) {
      fx('en_shard_chip', enemy.x, enemy.y - 30);
      fx('frost_puff', enemy.x, enemy.y);
      fx('en_cloth', enemy.x, enemy.y - 8);
    },
  }),
);
