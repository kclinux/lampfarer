// Slag Golem (Cinderforge): slow and heavy. Every step shakes the floor a little. Tell: when the hero
// is close it raises both fists over its head for 0.8 s (the lava in its cracks brightens) over a circle
// telegraph, then slams (22, big knockback). Elites send a second ring outward 0.6 s later. After a slam it
// stays bent over its fists for 1 s: the opening.
// Look: a boulder two tiles tall. One great round body of pale slag with darker crust plates, lava in the
// cracks between them, two boulder shoulders, long arms that end in fists as big as its head, short legs,
// and a small capstone head with two lava eyes. Frames: 0 stand, 1 and 2 step, 3 fists raised (the tell),
// 4 slam (bent over its fists), 5 hurt.
import { defineEnemy } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Telegraph } from '../../gfx/telegraph.js';
import { Camera } from '../../gfx/camera.js';
import { Renderer } from '../../gfx/renderer.js';
import { Particles } from '../../gfx/particles.js';
import { Time } from '../../core/clock.js';
import { Combat } from '../combat.js';
import { Behavior } from '../ai.js';
import { CINDERFORGE, FRAME_ARGS, sfx, fx, drawEliteGlow, eliteTick } from './_kit.js';
import {
  creature,
  eye,
  line,
  BODY,
  PART,
  PALE,
  DANGER,
  drawBody,
  drawWindup,
  drawStun,
  drawEliteMark,
  drawEliteRing,
  reel,
  moving,
} from './_art.js';
/** @typedef {import('./_kit.js').FrameArgs} FrameArgs */

const ROCK = Paint.mix(Paint.mix(CINDERFORGE.alternate, CINDERFORGE.light, 0.6), PALE, 0.3),
  CRUST = Paint.darken(ROCK, 0.2),
  DEEP = Paint.darken(CINDERFORGE.base, 0.35);
const LAVA = CINDERFORGE.accent,
  HOT = Paint.lighten(CINDERFORGE.accent, 0.6);
const RAISE = 0.8,
  SLAM_RADIUS = 100,
  RING2 = 0.6,
  RING_RADIUS0 = 100,
  RING_RADIUS1 = 170;
/** @type {import('../combat.js').HitInfo} */
const SLAM = { kind: 'melee', src: null, knockback: 320, critical: false, status: null, silent: false };
//          body x, y   head x, y   fists: back x, y, front x, y   feet: back x, lift, front x, lift   eyes
const POSE = [
  [0, -16, 3, -40, -28, -3, 28, -2, -11, 0, 12, 0, 0],
  [0, -17, 3, -41, -27, -5, 29, -1, -13, 0, 14, 3, 0],
  [0, -17, 3, -41, -29, -1, 27, -5, -9, 3, 10, 0, 0],
  [0, -18, 2, -41, -23, -50, 25, -51, -12, 0, 13, 0, 1],
  [5, -10, 13, -27, -8, 9, 30, 9, -12, 0, 11, 0, 1],
  [-3, -16, -2, -41, -30, -8, 24, -8, -11, 0, 12, 0, 2],
];
/**
 * Paints a crack with lava in it.
 * @param {CanvasRenderingContext2D} ctx the context, at the collision center
 * @param {number[]} points its line, as x, y pairs
 */
function crack(ctx, points) {
  line(ctx, DEEP, 4.6, points);
  line(ctx, LAVA, 2.6, points);
  line(ctx, HOT, 1, points);
}
/**
 * Paints an arm: the forearm and the fist with its knuckles.
 * @param {CanvasRenderingContext2D} ctx the context, at the collision center
 * @param {number} shoulderX the shoulder, x
 * @param {number} shoulderY the shoulder, y
 * @param {number} fistX the fist, x
 * @param {number} fistY the fist, y
 * @param {string} color the fist's color
 */
function arm(ctx, shoulderX, shoulderY, fistX, fistY, color) {
  Paint.blob(ctx, (shoulderX + fistX) / 2, (shoulderY + fistY) / 2, 6.5, 7.5, CRUST, PART); // forearm
  Paint.blob(ctx, fistX, fistY, 10.5, 10, color, BODY); // the fist
  line(ctx, Paint.darken(color, 0.3), 1.4, [fistX - 4, fistY + 2, fistX - 3.5, fistY + 6]);
  line(ctx, Paint.darken(color, 0.3), 1.4, [fistX + 1, fistY + 3, fistX + 1.5, fistY + 7]); // knuckles
}
creature('enemy:golem', 104, 124, 52, 86, 1.5, function (ctx, /** @type {FrameArgs} */ args) {
  const pose = POSE[args.frame] || POSE[0],
    bodyX = pose[0],
    bodyY = pose[1],
    headX = pose[2],
    headY = pose[3];
  Paint.blob(ctx, pose[8], 12 - pose[9], 10, 8, CRUST, BODY); // feet
  Paint.blob(ctx, pose[10], 12 - pose[11], 10, 8, CRUST, BODY);
  arm(ctx, bodyX - 21, bodyY - 12, pose[4], pose[5], CRUST); // the far arm
  Paint.blob(ctx, bodyX, bodyY, 26, 24, ROCK, BODY); // the boulder
  Paint.poly(
    ctx,
    [bodyX - 20, bodyY - 9, bodyX - 9, bodyY - 19, bodyX + 2, bodyY - 15, bodyX - 2, bodyY - 3, bodyX - 14, bodyY + 1],
    CRUST,
    PART,
  ); // crust plates
  Paint.poly(
    ctx,
    [bodyX + 7, bodyY - 17, bodyX + 18, bodyY - 12, bodyX + 22, bodyY + 1, bodyX + 10, bodyY + 3, bodyX + 4, bodyY - 6],
    CRUST,
    PART,
  );
  Paint.poly(
    ctx,
    [bodyX - 12, bodyY + 6, bodyX + 1, bodyY + 2, bodyX + 12, bodyY + 8, bodyX + 6, bodyY + 19, bodyX - 8, bodyY + 18],
    CRUST,
    PART,
  );
  crack(ctx, [bodyX - 16, bodyY + 3, bodyX - 3, bodyY - 1, bodyX + 2, bodyY - 13]); // lava in the cracks between them
  crack(ctx, [bodyX - 3, bodyY - 1, bodyX + 3, bodyY + 1, bodyX + 12, bodyY + 5, bodyX + 22, bodyY + 3]);
  crack(ctx, [bodyX + 3, bodyY + 1, bodyX - 1, bodyY + 10, bodyX - 10, bodyY + 20]);
  Paint.blob(ctx, bodyX - 21, bodyY - 12, 11.5, 10.5, CRUST, BODY); // shoulders: two boulders, not a pair
  Paint.blob(ctx, bodyX + 20, bodyY - 11, 10, 9, CRUST, BODY);
  Paint.blob(ctx, headX, headY, 11.5, 9.5, Paint.lighten(ROCK, 0.08), BODY); // the capstone head
  ctx.fillStyle = DEEP;
  ctx.beginPath();
  ctx.moveTo(headX - 4, headY - 3.5);
  ctx.lineTo(headX + 11, headY - 3.5);
  ctx.lineTo(headX + 10.5, headY + 3);
  ctx.lineTo(headX - 3.5, headY + 3);
  ctx.closePath();
  ctx.fill(); // the brow's shadow
  const iris = pose[12] === 1 ? DANGER : HOT;
  eye(ctx, headX + 0.5, headY - 0.2, 2.8, iris, pose[12] === 2 ? 2 : 1);
  eye(ctx, headX + 7, headY - 0.2, 2.5, iris, pose[12] === 2 ? 2 : 1);
  arm(ctx, bodyX + 20, bodyY - 11, pose[6], pose[7], ROCK); // the near arm
  if (args.frame === 3) {
    crack(ctx, [pose[4] - 4, pose[5] - 2, pose[4] + 3, pose[5] + 1]);
    crack(ctx, [pose[6] - 4, pose[7] - 2, pose[6] + 3, pose[7] + 1]);
  } // the fists split and glow
});

const DAMAGE = 22;
const SPEED = 42;
/** @typedef {{ step: number, ring: number, _aura?: number }} GolemData a golem's own state, in enemy.data */
defineEnemy(
  'golem',
  /** @satisfies {import('../entities.js').EntityDefinition<GolemData>} */ ({
    hp: 160,
    dmg: DAMAGE,
    speed: SPEED,
    r: 22,
    mass: 6,
    move: 'walk',
    contact: true,
    shadow: 28,
    light: { r: 90, color: CINDERFORGE.accent, i: 0.45 },
    init(enemy) {
      enemy.data = { step: 0.7, ring: -1 };
      Behavior.setState(enemy, 'idle');
    },
    update(enemy, room, dt) {
      const data = enemy.data;
      eliteTick(enemy, dt);
      if (data.ring >= 0) {
        data.ring -= dt;
        if (data.ring < 0) {
          // the elite's outer ring lands
          sfx('golem_ring', enemy.x, enemy.y);
          SLAM.src = enemy;
          Combat.hitArea(enemy.x, enemy.y, RING_RADIUS1, DAMAGE * 0.7, SLAM, 'hero');
          Particles.ring(enemy.x, enemy.y, RING_RADIUS0, RING_RADIUS1, 0.3, CINDERFORGE.accent, 4);
          Camera.shake(0.25);
        }
      }
      if (enemy.state === 'idle') {
        Behavior.wander(enemy, 18, dt);
        if (Behavior.sees(enemy, 360)) Behavior.setState(enemy, 'walk');
      } else if (enemy.state === 'walk') {
        Behavior.chase(enemy, SPEED * (enemy.elite ? 1.15 : 1), dt);
        data.step -= dt;
        if (data.step <= 0) {
          data.step = 0.7;
          sfx('golem_step', enemy.x, enemy.y);
          fx('dust_step', enemy.x, enemy.y + 18);
          Camera.shake(0.06);
        }
        if (Behavior.heroDistance(enemy) < 110) {
          Telegraph.circle(enemy.x, enemy.y, SLAM_RADIUS, RAISE);
          sfx('golem_raise', enemy.x, enemy.y);
          Behavior.setState(enemy, 'raise');
        }
      } else if (enemy.state === 'raise') {
        enemy.vx = 0;
        enemy.vy = 0;
        if (enemy.t >= RAISE) {
          SLAM.src = enemy;
          Combat.hitArea(enemy.x, enemy.y, SLAM_RADIUS, DAMAGE, SLAM, 'hero');
          Particles.ring(enemy.x, enemy.y, 20, SLAM_RADIUS, 0.28, CINDERFORGE.light, 5);
          fx('boss_slam', enemy.x, enemy.y + 6);
          fx('en_slag', enemy.x, enemy.y);
          sfx('golem_slam', enemy.x, enemy.y);
          Camera.shake(0.45);
          Time.hitStop(0.05);
          if (enemy.elite) {
            data.ring = RING2;
            Telegraph.ring(enemy.x, enemy.y, RING_RADIUS0, RING_RADIUS1, RING2);
          }
          Behavior.setState(enemy, 'recover');
        }
      } else if (enemy.state === 'recover' && enemy.t >= 1.0) Behavior.setState(enemy, 'walk');
    },
    draw(ctx, enemy) {
      const state = enemy.state;
      let frame = FRAME_ARGS[0],
        scaleY = 1,
        scaleX = 1,
        offsetY = 0;
      if (state === 'raise') {
        const progress = Math.min(1, enemy.t / RAISE);
        frame = FRAME_ARGS[3];
        scaleY = 1 + 0.05 * progress;
        scaleX = 1 - 0.02 * progress;
      } else if (state === 'recover' && enemy.t < 0.55) {
        frame = FRAME_ARGS[4];
        const squash = Math.max(0, 1 - enemy.t / 0.12);
        scaleY = 1 - 0.08 * squash;
        scaleX = 1 + 0.06 * squash;
      } else if (reel(enemy) > 0.5) frame = FRAME_ARGS[5];
      else if (state === 'walk' || moving(enemy)) {
        const onBeat = Math.floor(enemy.t * 2.86 + enemy.id * 0.37) & 1;
        frame = onBeat ? FRAME_ARGS[1] : FRAME_ARGS[2];
        offsetY = Math.abs(Math.sin(enemy.t * 4.5)) * -2;
      } else scaleY = 1 + Math.sin(enemy.t * 2 + enemy.id) * 0.015;
      drawBody(ctx, enemy, 'enemy:golem', frame, scaleX, scaleY, 0, false, 0, offsetY);
    },
    drawDecal(ctx, enemy) {
      drawEliteRing(ctx, enemy, CINDERFORGE.accent);
    },
    drawGlow(ctx, enemy) {
      drawEliteGlow(ctx, enemy, CINDERFORGE.accent);
      if (enemy.spawning > 0) return;
      const scale = enemy.scale,
        raise = enemy.state === 'raise' ? Math.min(1, enemy.t / RAISE) : 0; // the lava's own light, brighter through the wind-up
      Paint.glow(
        ctx,
        enemy.rx,
        enemy.ry - enemy.z - 15 * scale,
        (34 + 16 * raise) * scale,
        CINDERFORGE.accent,
        0.28 + 0.32 * raise + Math.sin(Renderer.time * 3 + enemy.id) * 0.05,
      );
      if (raise > 0) {
        Paint.glow(ctx, enemy.rx - 23 * scale, enemy.ry - 50 * scale, 22 * scale * raise, CINDERFORGE.accent, 0.7);
        Paint.glow(ctx, enemy.rx + 25 * scale, enemy.ry - 51 * scale, 22 * scale * raise, CINDERFORGE.accent, 0.7);
      }
    },
    drawOver(ctx, enemy) {
      drawStun(ctx, enemy, 52);
      drawEliteMark(ctx, enemy, 'cinderforge', 56);
      if (enemy.state === 'raise') drawWindup(ctx, enemy, enemy.t / RAISE);
    },
    onDeath(enemy) {
      fx('en_slag', enemy.x, enemy.y - 14);
      fx('en_rubble', enemy.x, enemy.y - 14);
      fx('boss_slam', enemy.x, enemy.y);
      Camera.shake(0.3);
    },
  }),
);
