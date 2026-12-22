// Shardback (Glimmerdeep): a crystal-shelled crawler. Its shell turns shots from the front and sends
// them back (skills still bite, at a third). It turns slowly, so walk round it. Tell: it rears up for
// 0.55 s over a short line, then lunges; after a lunge it lies open for 1.4 s (takes +25%, no shell).
// Look: a low beast whose whole front is crystal: a crest of pale ice shards over head and shoulders and a
// horn on the brow. Behind the crest it is bare amethyst hide with a soft glowing patch on the rump: the
// place to hit. Frames: 0 stand, 1 and 2 walk, 3 rear (the tell), 4 lunge, 5 open (shards splayed), 6 hurt.
import { defineEnemy } from '../../core/registry.js';
import { Registry } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Telegraph } from '../../gfx/telegraph.js';
import { Camera } from '../../gfx/camera.js';
import { angleDifference } from '../../core/mathx.js';
import { Behavior } from '../ai.js';
import { Projectiles } from '../projectiles.js';
import { Rng } from '../../core/rng.js';
import { GLIMMERDEEP, FRAME_ARGS, sfx, fx, drawEliteGlow, eliteTick } from './_kit.js';
import {
  creature,
  spike,
  crystal,
  eye,
  line,
  BODY,
  PART,
  DETAIL,
  FLAT,
  GLOSS,
  PALE,
  INK,
  DANGER,
  drawBody,
  drawWindup,
  drawStun,
  dizzy,
  drawEliteMark,
  drawEliteRing,
  tilt,
  reel,
  beat,
  moving,
} from './_art.js';
/** @typedef {import('./_kit.js').FrameArgs} FrameArgs */

const HIDE = Paint.mix(GLIMMERDEEP.alternate, GLIMMERDEEP.light, 0.42),
  HIDE_SHADOW = Paint.darken(HIDE, 0.3),
  BELLY = Paint.lighten(HIDE, 0.25);
const SHELL = Paint.mix(GLIMMERDEEP.detail, GLIMMERDEEP.light, 0.35),
  CRYSTAL = GLIMMERDEEP.detail,
  SOFTSPOT = Paint.lighten(GLIMMERDEEP.accent, 0.35),
  CLAW = Paint.mix(GLIMMERDEEP.detail, GLIMMERDEEP.alternate, 0.4);
const REAR = 0.55,
  LUNGE = 0.3,
  OPEN = 1.4,
  LUNGE_SPEED = 420,
  FRONT = Math.PI / 3;
//          body rx, ry, y   head x, y   crest: height, lean, base y   legs: far hind, far fore, near hind, near fore (x, lift)   eyes   mouth
const POSE = [
  [19, 12.5, -3, 16, 1, 1, 4, 0, -11, 0, 8, 0, -15, 0, 4, 0, 0, 0],
  [19, 12.5, -4, 16, 0, 1, 4, 0, -8, 0, 5, 2, -17, 2, 6, 0, 0, 0],
  [19, 12.5, -4, 16, 0, 1, 4, 0, -13, 2, 10, 0, -13, 0, 2, 2, 0, 0],
  [19, 12.5, -4, 16, -1, 1.25, 2, 0, -11, 0, 9, 3, -15, 0, 6, 4, 1, 1],
  [21, 11, -2, 19, 3, 1.1, 9, 0, -19, 2, 14, 2, -22, 0, 11, 1, 1, 1],
  [20, 10, 0, 16, 5, 0.55, 13, 4, -14, 0, 9, 0, -19, -1, 5, -1, 2, 2],
  [19, 12.5, -3, 14, 0, 0.9, 1, 0, -11, 0, 8, 0, -15, 0, 4, 0, 2, 0],
];
/**
 * Paints one leg with its foot.
 * @param {CanvasRenderingContext2D} ctx the context, at the collision center
 * @param {number} x the leg's x
 * @param {number} lift how far the foot is off the ground
 * @param {string} color the leg's color
 */
function leg(ctx, x, lift, color) {
  Paint.blob(ctx, x, 8 - lift, 4.4, 5.5, color, PART);
  for (let i = -1; i <= 1; i++) {
    spike(ctx, x + 1 + i * 2.4, 12 - lift, Math.PI / 2 - 0.3 + i * 0.1, 3.4, 2.6, CLAW, {
      lineWidth: 1,
      shade: 0.1,
      highlight: 0.1,
    });
  }
}
creature('enemy:shardback', 92, 76, 46, 50, 1, function (ctx, /** @type {FrameArgs} */ args) {
  const pose = POSE[args.frame] || POSE[0],
    radiusX = pose[0],
    radiusY = pose[1],
    bodyY = pose[2],
    headX = pose[3],
    headY = pose[4],
    crestHeight = pose[5],
    crestLean = pose[6],
    crestBaseY = pose[7];
  spike(ctx, -radiusX + 1, bodyY + 1, 2.95, 10, 8, HIDE_SHADOW, PART, null, 1.5); // the tail
  leg(ctx, pose[8], pose[9], HIDE_SHADOW);
  leg(ctx, pose[10], pose[11], HIDE_SHADOW); // far legs
  Paint.blob(ctx, -3, bodyY, radiusX, radiusY, HIDE, BODY); // the body
  Paint.blob(ctx, -1, bodyY + 6, radiusX * 0.72, radiusY * 0.4, BELLY, FLAT);
  Paint.blob(ctx, -15, bodyY - 3, 5.5, 6, SOFTSPOT, GLOSS); // the soft patch on the rump: the place to hit
  line(ctx, HIDE_SHADOW, 1.2, [-9, bodyY - 9, -8, bodyY - 2]);
  line(ctx, HIDE_SHADOW, 1.2, [-4, bodyY + 1, -3, bodyY + 6]);
  leg(ctx, pose[12], pose[13], HIDE);
  leg(ctx, pose[14], pose[15], HIDE); // near legs
  Paint.blob(ctx, headX, headY, 10.5, 9.5, Paint.lighten(HIDE, 0.06), BODY); // the head
  if (pose[17] === 1) {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.moveTo(headX + 2, headY + 3);
    ctx.lineTo(headX + 10.5, headY + 1.5);
    ctx.lineTo(headX + 8, headY + 7.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALE;
    ctx.fillRect(headX + 5, headY + 2.4, 1.8, 2.2);
    ctx.fillRect(headX + 7.8, headY + 2, 1.6, 2);
  } else if (pose[17] === 2) Paint.blob(ctx, headX + 8, headY + 7, 2, 3, Paint.mix(HIDE, DANGER, 0.45), DETAIL);
  else line(ctx, INK, 1.3, [headX + 3, headY + 4.5, headX + 9.5, headY + 3]);
  eye(ctx, headX + 3, headY - 2, 3, pose[16] === 1 ? DANGER : GLIMMERDEEP.accent, pose[16] === 2 ? 2 : 1);
  // the shell: a plate over the shoulders and a crest of shards leaning forward over the head
  Paint.blob(ctx, 5, bodyY - radiusY + 4 + crestBaseY * 0.5, 13, 6.5, SHELL, PART);
  const heights = [15, 21, 24, 19],
    offsets = [-6, 1, 8, 15];
  for (let i = 0; i < 4; i++) {
    crystal(
      ctx,
      offsets[i],
      bodyY - radiusY + 4 + crestBaseY + (i === 3 ? 3 : 0),
      heights[i] * crestHeight,
      10,
      i % 2 ? CRYSTAL : Paint.mix(CRYSTAL, GLIMMERDEEP.accent, 0.25),
      crestLean + i * 1.6,
    );
  }
  crystal(ctx, headX + 5, headY - 5 + crestBaseY * 0.4, 12 * crestHeight, 7, CRYSTAL, 7 + crestLean * 0.5); // the brow horn
});

// The front turns shots back. onHit sees only the hit's info; the projectile is the hero shot at the
// hit point that has just marked this shardback in its hit list.
let fx0 = 0,
  fy0 = 0,
  foundId = 0;
/** @type {import('../projectiles.js').Projectile | null} */
/** @typedef {import('../projectiles.js').Projectile} Projectile */
/** @type {Projectile | null} */
let found = null;
/**
 * Projectiles.each's visitor: keeps the hero's shot that made the hit being turned back (at fx0, fy0, having hit
 * foundId), the first one found.
 * @param {Projectile} projectile a hero projectile
 */
function pick(projectile) {
  if (
    !found &&
    !projectile.arc &&
    projectile.x === fx0 &&
    projectile.y === fy0 &&
    projectile.hit.indexOf(foundId) >= 0
  ) {
    found = projectile;
  }
}
/**
 * Takes what pick() found during the last each(), leaving nothing behind.
 * @returns {Projectile | null} the hero's shot that made the hit, or null
 */
function takeFound() {
  const shot = found;
  found = null;
  return shot;
}
/**
 * Turns the hero's shot that made a hit back off the shell, as a glint shot of its own.
 * @param {import('../entities.js').Entity<ShardbackData>} enemy the shardback
 * @param {import('../combat.js').HitInfo} hitInfo the hit; a shot's hit, with its place
 */
function turnBack(enemy, hitInfo) {
  const x = hitInfo.x,
    y = hitInfo.y;
  // A shot's hit always has its place: projectiles.js (hitEntity) and Combat.hitArea set x and y.
  if (typeof x !== 'number' || typeof y !== 'number') return;
  fx0 = x;
  fy0 = y;
  foundId = enemy.id;
  found = null;
  Projectiles.each('hero', pick);
  const shot = takeFound();
  if (!shot) return;
  const back = Math.atan2(-(hitInfo.dy || 0), -(hitInfo.dx || 0));
  const out = enemy.facing + angleDifference(enemy.facing, back) * 0.6; // off the shell's face
  const glint = Registry.get('projectile', 'gp_glint');
  if (glint) {
    shot.def = glint;
    shot.type = 'gp_glint';
    // a projectile's radius when it gives none, as Projectiles.fire
    shot.radius = glint.radius === undefined ? 5 : glint.radius;
  }
  shot.speed = Math.min(shot.speed, 300);
  shot.damage = 10;
  shot.knockback = 140;
  shot.mirrors = false;
  shot.kindle = false;
  shot.bounce = 0;
  shot.status = null;
  shot.critical = false;
  shot.onHit = null;
  shot.onEnd = null;
  shot.data = null;
  shot.pierce += 1; // the kernel takes one off for this hit
  shot.src = enemy;
  Projectiles.reflect(shot, 'enemy', out);
  shot.left = 360;
  fx('en_shard_chip', x, y, out);
  sfx('shardback_deflect', x, y);
}

const SPEED = 55;
/** @typedef {{ aim: number, cd: number, _aura?: number }} ShardbackData a shardback's own state, in enemy.data */
defineEnemy(
  'shardback',
  /** @satisfies {import('../entities.js').EntityDefinition<ShardbackData>} */ ({
    hp: 80,
    dmg: 16,
    speed: SPEED,
    r: 16,
    mass: 3,
    move: 'walk',
    contact: true,
    shadow: 20,
    light: null,
    init(enemy) {
      enemy.data = { aim: 0, cd: 1 + Rng.game.next() };
      Behavior.setState(enemy, 'idle');
    },
    update(enemy, room, dt) {
      const data = enemy.data;
      eliteTick(enemy, dt);
      if (enemy.state === 'idle') {
        Behavior.wander(enemy, 20, dt);
        if (Behavior.sees(enemy, 380)) Behavior.setState(enemy, 'stalk');
      } else if (enemy.state === 'stalk') {
        const turn = enemy.elite ? 2.1 : 1.6,
          want = Behavior.heroAngle(enemy);
        Behavior.face(enemy, want, turn, dt);
        const keep = enemy.facing;
        if (Math.abs(angleDifference(enemy.facing, want)) < 0.6) Behavior.chase(enemy, SPEED, dt);
        else {
          enemy.vx = 0;
          enemy.vy = 0;
        }
        enemy.facing = keep; // chase sets facing; the shell turns slowly
        data.cd -= dt;
        if (
          data.cd <= 0 &&
          Behavior.heroDistance(enemy) < 150 &&
          Math.abs(angleDifference(enemy.facing, want)) < 0.35
        ) {
          data.aim = enemy.facing;
          Telegraph.line(
            enemy.x,
            enemy.y,
            enemy.x + Math.cos(data.aim) * 140,
            enemy.y + Math.sin(data.aim) * 140,
            34,
            REAR,
          );
          sfx('shardback_rear', enemy.x, enemy.y);
          Behavior.setState(enemy, 'rear');
        }
      } else if (enemy.state === 'rear') {
        enemy.facing = data.aim;
        if (enemy.t >= REAR) {
          sfx('shardback_lunge', enemy.x, enemy.y);
          Behavior.setState(enemy, 'lunge');
        }
      } else if (enemy.state === 'lunge') {
        const wall = Behavior.dashTo(enemy, data.aim, LUNGE_SPEED, dt);
        if (wall || enemy.t >= LUNGE) {
          Camera.shake(0.15);
          fx('dust_land', enemy.x, enemy.y);
          sfx('shardback_land', enemy.x, enemy.y);
          Behavior.setState(enemy, 'open');
        }
      } else if (enemy.state === 'open') {
        if (enemy.t >= OPEN) {
          data.cd = 1.8 + Rng.game.next();
          Behavior.setState(enemy, 'stalk');
        }
      }
    },
    onHit(enemy, info) {
      if (enemy.state === 'open') return 1.25;
      if (info.kind === 'burn') return 1;
      const hitX = (info.x ?? enemy.x) - enemy.x,
        hitY = (info.y ?? enemy.y) - enemy.y;
      const from =
        hitX * hitX + hitY * hitY > 1 ? Math.atan2(hitY, hitX) : Math.atan2(-(info.dy || 0), -(info.dx || 0));
      if (Math.abs(angleDifference(enemy.facing, from)) > FRONT) return 1;
      if (info.kind === 'shot') {
        turnBack(enemy, info);
        return 0;
      }
      return 0.35;
    },
    draw(ctx, enemy) {
      const state = enemy.state,
        flip = Math.cos(enemy.facing) >= 0 ? 1 : -1;
      let frame = FRAME_ARGS[0],
        scaleX = 1,
        scaleY = 1,
        rotation = tilt(enemy, 0.25),
        offsetY = 0;
      if (state === 'open') {
        frame = FRAME_ARGS[5];
        rotation += Math.sin(enemy.t * 4) * 0.03;
      } else if (reel(enemy) > 0.3) frame = FRAME_ARGS[6];
      else if (state === 'rear') {
        const progress = Math.min(1, enemy.t / REAR);
        frame = FRAME_ARGS[3];
        rotation -= flip * 0.3 * progress;
        offsetY = -4 * progress;
      } // the front comes up
      else if (state === 'lunge') {
        frame = FRAME_ARGS[4];
        scaleX = 1.06;
        scaleY = 0.95;
      } else if (moving(enemy)) frame = beat(enemy, 5) ? FRAME_ARGS[1] : FRAME_ARGS[2];
      else scaleY = 1 + Math.sin(enemy.t * 2.4 + enemy.id) * 0.025;
      drawBody(ctx, enemy, 'enemy:shardback', frame, scaleX, scaleY, rotation, false, 0, offsetY);
    },
    drawDecal(ctx, enemy) {
      drawEliteRing(ctx, enemy, GLIMMERDEEP.accent);
      if (enemy.state !== 'open' && enemy.spawning <= 0) {
        // the shell's face on the ground: where shots turn back
        const radius = enemy.r * 1.35 + 5,
          y = enemy.ry + enemy.r * 0.3;
        ctx.strokeStyle = Paint.rgba(INK, 0.45);
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.ellipse(enemy.rx, y, radius, radius * 0.6, 0, enemy.facing - FRONT, enemy.facing + FRONT);
        ctx.stroke();
        ctx.strokeStyle = Paint.rgba(GLIMMERDEEP.detail, 0.85);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(enemy.rx, y, radius, radius * 0.6, 0, enemy.facing - FRONT, enemy.facing + FRONT);
        ctx.stroke();
      }
    },
    drawGlow(ctx, enemy) {
      drawEliteGlow(ctx, enemy, GLIMMERDEEP.accent);
      if (enemy.state === 'open' && enemy.spawning <= 0) {
        Paint.glow(
          ctx,
          enemy.rx - (Math.cos(enemy.facing) >= 0 ? 15 : -15) * enemy.scale,
          enemy.ry - 4 * enemy.scale,
          26 + Math.sin(enemy.t * 9) * 4,
          GLIMMERDEEP.accent,
          0.5,
        );
      } // the soft patch shows while it lies open
    },
    drawOver(ctx, enemy) {
      drawStun(ctx, enemy, 30);
      drawEliteMark(ctx, enemy, 'glimmerdeep', 36);
      if (enemy.state === 'open' && !(enemy.stun > 0)) {
        dizzy(ctx, enemy.rx + (Math.cos(enemy.facing) >= 0 ? 14 : -14) * enemy.scale, enemy.ry - 16 * enemy.scale, 9);
      }
      if (enemy.state === 'rear') drawWindup(ctx, enemy, enemy.t / REAR);
    },
    onDeath(enemy) {
      fx('en_shard_chip', enemy.x, enemy.y - 8);
      fx('en_shard_chip', enemy.x, enemy.y - 8, 3.1);
      fx('en_fur', enemy.x, enemy.y - 4);
    },
  }),
);
