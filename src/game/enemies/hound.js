// Ash Hound (Cinderforge): fast pack hunter. It howls when it first sees the hero, runs in from the
// side, and leaps. Tell: it crouches (chest down, rump up, teeth bared, eyes red) for 0.45 s while a line
// shows the leap; the leap goes along that line and it lands, skids and pants for 0.5 s. Packs come at
// angles (flank offset per hound).
// Look: lean and fast. A long ash-pale body on thin legs, a deep chest, a long wedge of a head with
// swept-back ears, a ragged charcoal mane with ember tips, an ember eye, a whip of a tail.
// Frames: 0 stand, 1 run gathered, 2 run stretched, 3 crouch (the tell), 4 leap, 5 pant, 6 hurt.
import { defineEnemy } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Telegraph } from '../../gfx/telegraph.js';
import { Entities } from '../entities.js';
import { Behavior } from '../ai.js';
import { Rng } from '../../core/rng.js';
import { CINDERFORGE, FRAME_ARGS, sfx, fx, drawEliteGlow, eliteTick } from './_kit.js';
import {
  creature,
  spike,
  eye,
  bar,
  line,
  BODY,
  DETAIL,
  FLAT,
  PALE,
  INK,
  DANGER,
  drawBody,
  drawWindup,
  drawStun,
  drawEliteMark,
  drawEliteRing,
  tilt,
  reel,
  beat,
  moving,
} from './_art.js';
import { TAU } from '../../core/mathx.js';
/** @typedef {import('./_kit.js').FrameArgs} FrameArgs */

const COAT = Paint.mix(Paint.mix(CINDERFORGE.light, PALE, 0.6), CINDERFORGE.dark, 0.2),
  COAT_SHADOW = Paint.darken(COAT, 0.32),
  BELLY = Paint.lighten(COAT, 0.25);
const MANE = Paint.darken(CINDERFORGE.base, 0.3),
  EMBER = Paint.lighten(CINDERFORGE.accent, 0.25),
  PAW = Paint.darken(CINDERFORGE.base, 0.2);
const CROUCH = 0.45,
  LEAP = 0.38,
  LUNGE_SPEED = 460;
//          body rx, x, y, chest y   head x, y   paws: far hind, far fore, near hind, near fore (x, y)   tail tip x, y   eyes  mouth
const POSE = [
  [14, -3, -5, -4, 15, -11, -12, 10, 8, 10, -15, 10, 5, 10, -27, -12, 0, 0],
  [14, -3, -6, -5, 15, -12, -7, 9, 2, 9, -9, 10, 4, 7, -27, -9, 0, 0],
  [16, -3, -6, -5, 17, -11, -19, 8, 15, 7, -22, 9, 12, 9, -30, -6, 0, 0],
  [14, -4, -3, 1, 14, -3, -13, 10, 9, 10, -16, 10, 6, 10, -24, -19, 1, 1],
  [17, -3, -6, -6, 19, -10, -22, 3, 19, 1, -24, 5, 17, 4, -32, -3, 1, 1],
  [14, -3, -4, -3, 15, -5, -12, 10, 8, 10, -15, 10, 5, 10, -26, -3, 0, 2],
  [14, -4, -5, -4, 13, -13, -12, 10, 7, 9, -15, 10, 4, 10, -25, -1, 2, 0],
];
/**
 * Paints one leg in two bones, with its paw.
 * @param {CanvasRenderingContext2D} ctx the context, at the collision center
 * @param {number} hipX the hip or shoulder, x
 * @param {number} hipY the hip or shoulder, y
 * @param {number} pawX the paw, x
 * @param {number} pawY the paw, y
 * @param {string} color the leg's color
 */
function leg(ctx, hipX, hipY, pawX, pawY, color) {
  bar(ctx, hipX, hipY, (hipX + pawX) / 2 - 1.5, (hipY + pawY) / 2, 3, color);
  bar(ctx, (hipX + pawX) / 2 - 1.5, (hipY + pawY) / 2, pawX, pawY, 2.4, color);
  Paint.blob(ctx, pawX + 1.2, pawY + 1, 3.2, 2.2, PAW, DETAIL);
}
/**
 * The hound's head, from the ears to the eye: a long wedge, its nose, its mouth as the pose holds it, and the eye.
 * @param {CanvasRenderingContext2D} ctx the sprite's context
 * @param {number[]} pose the frame's pose (see POSE)
 * @param {number} headX the head's x
 * @param {number} headY the head's y
 */
function drawHead(ctx, pose, headX, headY) {
  spike(ctx, headX - 4, headY - 4, -2.5, 10, 5.5, MANE, DETAIL, null, 1.5); // ears, laid back
  spike(ctx, headX - 1, headY - 5, -2.2, 9, 5, COAT_SHADOW, DETAIL, null, 1.5);
  Paint.poly(
    ctx,
    [
      headX - 7,
      headY - 5,
      headX + 2,
      headY - 6.5,
      headX + 13,
      headY - 1.5,
      headX + 13.5,
      headY + 1.5,
      headX + 4,
      headY + 4.5,
      headX - 6,
      headY + 4,
    ],
    COAT,
    BODY,
  ); // the head: a long wedge
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(headX + 12.6, headY - 0.4, 1.7, 1.5, 0, 0, TAU);
  ctx.fill(); // nose
  if (pose[17] === 1) {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.moveTo(headX + 1, headY + 2);
    ctx.lineTo(headX + 12, headY + 1.5);
    ctx.lineTo(headX + 9, headY + 7);
    ctx.lineTo(headX + 2, headY + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALE;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(headX + 3 + i * 3, headY + 2);
      ctx.lineTo(headX + 4.2 + i * 3, headY + 4.6);
      ctx.lineTo(headX + 5.4 + i * 3, headY + 2);
      ctx.fill();
    }
  } else if (pose[17] === 2) {
    line(ctx, INK, 1.4, [headX + 2, headY + 2.5, headX + 11, headY + 2]);
    Paint.blob(ctx, headX + 8, headY + 5.5, 2, 3.4, Paint.mix(COAT, DANGER, 0.55), DETAIL);
  } else line(ctx, INK, 1.3, [headX + 3, headY + 2.5, headX + 11.5, headY + 1.8]);
  eye(ctx, headX + 0.5, headY - 1.5, 2.7, pose[16] === 1 ? DANGER : EMBER, pose[16] === 2 ? 2 : 1);
}
creature('enemy:hound', 92, 64, 46, 42, 0.5, function (ctx, /** @type {FrameArgs} */ args) {
  const pose = POSE[args.frame] || POSE[0],
    radiusX = pose[0],
    bodyX = pose[1],
    bodyY = pose[2],
    chestY = pose[3],
    headX = pose[4],
    headY = pose[5];
  line(ctx, Paint.outlineOf(COAT), 4, [
    bodyX - radiusX + 2,
    bodyY - 1,
    bodyX - radiusX - 5,
    bodyY - 2,
    pose[14],
    pose[15],
  ]);
  line(ctx, COAT_SHADOW, 2, [bodyX - radiusX + 2, bodyY - 1, bodyX - radiusX - 5, bodyY - 2, pose[14], pose[15]]); // the tail
  Paint.blob(ctx, pose[14], pose[15], 2.6, 2.6, EMBER, { lineWidth: 1.2, shade: 0.1, highlight: 0.4 });
  leg(ctx, bodyX - radiusX + 5, bodyY + 2, pose[6], pose[7], COAT_SHADOW);
  leg(ctx, bodyX + radiusX - 7, chestY + 4, pose[8], pose[9], COAT_SHADOW); // far legs
  Paint.blob(ctx, bodyX - 4, bodyY, radiusX - 3, 7, COAT, BODY); // the loins: narrow
  Paint.blob(ctx, bodyX + radiusX - 9, chestY, 9.5, 9, COAT, BODY); // the chest: deep
  Paint.blob(ctx, bodyX + radiusX - 9, chestY + 4, 6, 3.6, BELLY, FLAT);
  for (let i = 0; i < 5; i++) {
    spike(
      ctx,
      bodyX - 7 + i * 5,
      (i > 2 ? chestY : bodyY) - 6 + (i > 2 ? -1 : 0),
      -2.05 + i * 0.06,
      8 + (i % 2) * 2.5,
      5.5,
      MANE,
      DETAIL,
      i % 2 ? EMBER : null,
    );
  } // the mane
  leg(ctx, bodyX - radiusX + 2, bodyY + 2, pose[10], pose[11], COAT);
  leg(ctx, bodyX + radiusX - 10, chestY + 4, pose[12], pose[13], COAT); // near legs
  bar(ctx, bodyX + radiusX - 6, chestY - 4, headX - 3, headY + 2, 6, COAT); // the neck
  drawHead(ctx, pose, headX, headY);
});

const SPEED = 165;
/** @typedef {{ howled: boolean, flank: number, aim: number, len: number, cd: number, stepT: number, _aura?: number }} HoundData a hound's own state, in enemy.data */
defineEnemy(
  'hound',
  /** @satisfies {import('../entities.js').EntityDefinition<HoundData>} */ ({
    hp: 36,
    dmg: 13,
    speed: SPEED,
    r: 13,
    mass: 1.2,
    move: 'walk',
    contact: true,
    shadow: 16,
    light: null,
    init(enemy) {
      enemy.data = {
        howled: false,
        flank: (Rng.game.integer(3) - 1) * 0.9,
        aim: 0,
        len: 0,
        cd: 0.6 + Rng.game.next() * 0.6,
        stepT: 0,
      };
      Behavior.setState(enemy, 'idle');
    },
    update(enemy, room, dt) {
      const data = enemy.data,
        hero = Entities.hero;
      eliteTick(enemy, dt);
      enemy.z = 0;
      if (enemy.state === 'idle') {
        Behavior.wander(enemy, 35, dt);
        if (Behavior.sees(enemy, 420)) {
          if (!data.howled) {
            data.howled = true;
            sfx('hound_howl', enemy.x, enemy.y);
          }
          Behavior.setState(enemy, 'hunt');
        }
      } else if (enemy.state === 'hunt') {
        const distance = Behavior.heroDistance(enemy);
        if (hero && distance > 120 && data.flank !== 0 && Behavior.sees(enemy)) {
          // come in from the side
          const angle = Behavior.heroAngle(enemy) + Math.PI + data.flank;
          Behavior.seek(enemy, hero.x + Math.cos(angle) * 140, hero.y + Math.sin(angle) * 140, SPEED, dt);
        } else Behavior.chase(enemy, SPEED, dt);
        data.stepT -= dt;
        if (data.stepT <= 0) {
          data.stepT = 0.22;
          fx('dust_step', enemy.x, enemy.y + 8);
        }
        data.cd -= dt;
        if (data.cd <= 0 && distance < 190 && Behavior.sees(enemy)) {
          data.aim = Behavior.lead(enemy, LUNGE_SPEED);
          data.len = Math.min(distance + 50, LUNGE_SPEED * LEAP);
          Telegraph.line(
            enemy.x,
            enemy.y,
            enemy.x + Math.cos(data.aim) * data.len,
            enemy.y + Math.sin(data.aim) * data.len,
            26,
            CROUCH,
          );
          Behavior.setState(enemy, 'crouch');
        }
      } else if (enemy.state === 'crouch') {
        enemy.vx = 0;
        enemy.vy = 0;
        enemy.facing = data.aim;
        if (enemy.t >= CROUCH) {
          sfx('hound_leap', enemy.x, enemy.y);
          Behavior.setState(enemy, 'leap');
        }
      } else if (enemy.state === 'leap') {
        const progress = Math.min(1, enemy.t / LEAP);
        enemy.z = Math.sin(progress * Math.PI) * 18;
        const wall = Behavior.dashTo(enemy, data.aim, data.len / LEAP, dt);
        if (wall || enemy.t >= LEAP) {
          enemy.z = 0;
          fx('dust_land', enemy.x, enemy.y);
          sfx('hound_land', enemy.x, enemy.y);
          Behavior.setState(enemy, 'pant');
        }
      } else if (enemy.state === 'pant') {
        Behavior.dashTo(enemy, data.aim, 120 * Math.max(0, 1 - enemy.t / 0.2), dt);
        if (enemy.t >= 0.5) {
          data.cd = (enemy.elite ? 0.9 : 1.4) + Rng.game.next() * 0.8;
          Behavior.setState(enemy, 'hunt');
        }
      }
    },
    draw(ctx, enemy) {
      const state = enemy.state;
      let frame = FRAME_ARGS[0],
        scaleX = 1,
        scaleY = 1,
        rotation = 0,
        offsetY = 0;
      if (reel(enemy) > 0.3) frame = FRAME_ARGS[6];
      else if (state === 'crouch') {
        const progress = Math.min(1, enemy.t / CROUCH);
        frame = FRAME_ARGS[3];
        rotation = tilt(enemy, 0.3);
        scaleX = 1 - 0.04 * progress;
      } else if (state === 'leap') {
        frame = FRAME_ARGS[4];
        rotation = tilt(enemy, 0.3) + (Math.cos(enemy.facing) >= 0 ? 1 : -1) * (enemy.t / LEAP - 0.5) * 0.5;
      } // nose up, then down
      else if (state === 'pant') {
        frame = FRAME_ARGS[5];
        scaleY = 1 + Math.sin(enemy.t * 26) * 0.03;
      } else if (moving(enemy)) {
        const onBeat = beat(enemy, state === 'hunt' ? 9 : 4);
        frame = onBeat ? FRAME_ARGS[1] : FRAME_ARGS[2];
        offsetY = onBeat ? -1.5 : 0;
        rotation = tilt(enemy, 0.2);
      } else scaleY = 1 + Math.sin(enemy.t * 3 + enemy.id) * 0.025;
      drawBody(ctx, enemy, 'enemy:hound', frame, scaleX, scaleY, rotation, false, 0, offsetY);
    },
    drawDecal(ctx, enemy) {
      drawEliteRing(ctx, enemy, CINDERFORGE.accent);
    },
    drawGlow(ctx, enemy) {
      drawEliteGlow(ctx, enemy, CINDERFORGE.accent);
    },
    drawOver(ctx, enemy) {
      drawStun(ctx, enemy, 24);
      drawEliteMark(ctx, enemy, 'cinderforge', 28);
      if (enemy.state === 'crouch') drawWindup(ctx, enemy, enemy.t / CROUCH);
    },
    onDeath(enemy) {
      fx('en_slag', enemy.x, enemy.y, 0, 0.6);
      fx('en_ash', enemy.x, enemy.y - 6);
    },
  }),
);
