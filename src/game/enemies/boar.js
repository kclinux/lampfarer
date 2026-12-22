// Briar Boar (Thornwood): a telegraphed line charge. Tell: it lowers its head, paws and snorts for 0.65 s
// while a line shows the whole charge, up to the wall it will hit. It charges along that line; a wall stuns
// it for 1.5 s (it takes +50% damage while dazed). DESIGN 7.
// Look: low and heavy, a tile and a half long. A pale hide, a hump of dark bramble with red-tipped thorns
// along the back, a big head with a pink snout and two long cream tusks: the front is never in doubt.
// Frames: 0 stand, 1 and 2 trot, 3 snort (the tell), 4 charge, 5 dazed, 6 hurt.
import { defineEnemy } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Telegraph } from '../../gfx/telegraph.js';
import { Camera } from '../../gfx/camera.js';
import { Collide } from '../../world/collide.js';
import { Behavior } from '../ai.js';
import { Rng } from '../../core/rng.js';
import { THORNWOOD, FRAME_ARGS, sfx, fx, drawEliteGlow, eliteTick } from './_kit.js';
import {
  creature,
  spike,
  eye,
  line,
  BODY,
  PART,
  DETAIL,
  FLAT,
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
import { TAU } from '../../core/mathx.js';
/** @typedef {import('./_kit.js').FrameArgs} FrameArgs */

const HIDE = Paint.mix(Paint.mix(THORNWOOD.alternate, THORNWOOD.light, 0.6), THORNWOOD.detail, 0.28),
  HIDE_SHADOW = Paint.darken(HIDE, 0.3),
  BELLY = Paint.lighten(HIDE, 0.22);
const BRIAR = Paint.darken(THORNWOOD.midtone, 0.45),
  THORN = Paint.mix(THORNWOOD.light, PALE, 0.6),
  TIP = Paint.mix(DANGER, THORNWOOD.detail, 0.2);
const TUSK = Paint.mix(PALE, THORNWOOD.light, 0.2),
  SNOUT = Paint.mix(HIDE, DANGER, 0.35),
  HOOF = Paint.darken(THORNWOOD.alternate, 0.5);
//          body rx, ry, x, y   head x, y   tusk angle   legs: far hind, far fore, near hind, near fore (x, lift)   eye  extra
const POSE = [
  [21, 14, -6, -4, 12, -1, -0.62, -13, 0, 7, 0, -18, 0, 2, 0, 0, 0],
  [21, 14, -6, -5, 12, -2, -0.62, -10, 0, 4, 2, -20, 2, 5, 0, 0, 0],
  [21, 14, -6, -5, 12, -2, -0.62, -15, 2, 9, 0, -16, 0, 0, 2, 0, 0],
  [21, 13.5, -7, -3, 12, 3, -0.3, -13, 0, 7, 0, -19, 0, 6, 4, 1, 1],
  [23, 12.5, -6, -4, 14, 1, -0.25, -22, 3, 13, 3, -25, 1, 10, 1, 1, 0],
  [20, 14, -7, -3, 10, -5, -0.9, -12, 0, 9, 0, -15, 0, 6, 0, 2, 2],
  [21, 14, -7, -4, 10, -4, -0.85, -13, 0, 7, 0, -18, 0, 2, 0, 2, 0],
];
/**
 * Paints one leg with its hoof.
 * @param {CanvasRenderingContext2D} ctx the context, at the collision center
 * @param {number} x the leg's x
 * @param {number} lift how far the hoof is off the ground
 * @param {string} color the leg's color
 */
function leg(ctx, x, lift, color) {
  Paint.blob(ctx, x, 8 - lift, 4.6, 6, color, PART);
  Paint.blob(ctx, x + 0.6, 12.4 - lift, 4.2, 2.3, HOOF, DETAIL);
}
creature('enemy:boar', 96, 70, 45, 44, 1.5, function (ctx, /** @type {FrameArgs} */ args) {
  const pose = POSE[args.frame] || POSE[0],
    bodyX = pose[2],
    bodyY = pose[3],
    headX = pose[4],
    headY = pose[5];
  spike(ctx, bodyX - pose[0] + 2, bodyY - 3, 2.5, 8, 4, HIDE_SHADOW, DETAIL, null, -2); // the tail
  leg(ctx, pose[7], pose[8], HIDE_SHADOW);
  leg(ctx, pose[9], pose[10], HIDE_SHADOW); // far legs
  spike(ctx, headX + 12, headY + 6, pose[6] - 0.08, 13, 5.5, Paint.darken(TUSK, 0.22), DETAIL, null, -3); // the far tusk
  Paint.blob(ctx, bodyX, bodyY, pose[0], pose[1], HIDE, BODY); // the body
  Paint.blob(ctx, bodyX + 2, bodyY + 6, pose[0] * 0.7, pose[1] * 0.42, BELLY, FLAT);
  for (let i = 0; i < 4; i++) {
    Paint.blob(ctx, bodyX - 13 + i * 7.5, bodyY - pose[1] + 3 + (i === 0 || i === 3 ? 1.5 : 0), 6, 5, BRIAR, PART);
  } // the bramble hump
  for (let i = 0; i < 4; i++) {
    spike(ctx, bodyX - 14 + i * 8, bodyY - pose[1] + 1.5, -1.8 + i * 0.1, 11 + (i % 2) * 3, 7, THORN, PART, TIP);
  }
  leg(ctx, pose[11], pose[12], HIDE);
  leg(ctx, pose[13], pose[14], HIDE); // near legs
  spike(ctx, headX - 6, headY - 9, -2.05, 9, 7, HIDE_SHADOW, DETAIL); // the ear
  Paint.blob(ctx, headX, headY, 13, 12, Paint.lighten(HIDE, 0.07), BODY); // the head
  Paint.blob(ctx, headX + 12, headY + 4, 6.2, 5.4, SNOUT, PART); // the snout
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(headX + 15.4, headY + 3.4, 1.2, 1.8, 0, 0, TAU);
  ctx.fill();
  spike(ctx, headX + 8, headY + 10, pose[6] - 0.15, 17, 7, TUSK, PART, null, -4); // the near tusk, past the snout
  if (pose[15] === 2) eye(ctx, headX + 2, headY - 4, 3.4, THORNWOOD.accent, 2);
  else eye(ctx, headX + 1.5, headY - 4, 3.3, pose[15] === 1 ? DANGER : THORNWOOD.accent, 1); // a small, cross eye
  line(ctx, HIDE_SHADOW, 1.3, [bodyX - 8, bodyY + 1, bodyX - 5, bodyY + 4]);
  line(ctx, HIDE_SHADOW, 1.3, [bodyX + 1, bodyY - 1, bodyX + 4, bodyY + 2]); // bristles on the flank
  if (pose[16] === 1) {
    Paint.blob(ctx, headX + 23, headY + 9, 3.2, 2.6, PALE, { outline: false, shade: 0.1, highlight: 0 });
    Paint.blob(ctx, headX + 28, headY + 7.5, 2.2, 1.9, PALE, { outline: false, shade: 0.1, highlight: 0 });
  } // the snort
  if (pose[16] === 2) Paint.blob(ctx, headX + 9, headY + 10, 2.2, 3.4, Paint.mix(SNOUT, DANGER, 0.3), DETAIL); // the tongue
});

const CHARGE = 380,
  MAX_LENGTH = 380,
  SNORT = 0.65;
const hit = { x: 0, y: 0, tileX: 0, tileY: 0, normalX: 0, normalY: 0, object: null };
const SPEED = 60;
/** @typedef {{ aim: number, len: number, cd: number, stepTimer: number, _aura?: number }} BoarData a boar's own state, in enemy.data */
defineEnemy(
  'boar',
  /** @satisfies {import('../entities.js').EntityDefinition<BoarData>} */ ({
    hp: 70,
    dmg: 18,
    speed: SPEED,
    r: 17,
    mass: 2.5,
    move: 'walk',
    contact: true,
    shadow: 21,
    light: null,
    init(enemy) {
      enemy.data = { aim: 0, len: 0, cd: 1.2 + Rng.game.next() * 0.8, stepTimer: 0 };
      Behavior.setState(enemy, 'idle');
    },
    update(enemy, room, dt) {
      const data = enemy.data;
      eliteTick(enemy, dt);
      if (enemy.state === 'idle') {
        Behavior.wander(enemy, 25, dt);
        if (Behavior.sees(enemy, 420)) Behavior.setState(enemy, 'stalk');
      } else if (enemy.state === 'stalk') {
        Behavior.chase(enemy, SPEED, dt);
        data.cd -= dt;
        if (data.cd <= 0 && Behavior.sees(enemy, 360)) {
          data.aim = Behavior.heroAngle(enemy);
          const x2 = enemy.x + Math.cos(data.aim) * MAX_LENGTH,
            y2 = enemy.y + Math.sin(data.aim) * MAX_LENGTH;
          data.len = Collide.raycast(enemy.x, enemy.y, x2, y2, 'walk', hit)
            ? Math.max(40, Math.sqrt((hit.x - enemy.x) ** 2 + (hit.y - enemy.y) ** 2))
            : MAX_LENGTH;
          Telegraph.line(
            enemy.x,
            enemy.y,
            enemy.x + Math.cos(data.aim) * (data.len + enemy.r),
            enemy.y + Math.sin(data.aim) * (data.len + enemy.r),
            enemy.r * 2.2,
            SNORT,
          );
          sfx('boar_snort', enemy.x, enemy.y);
          enemy.facing = data.aim;
          Behavior.setState(enemy, 'snort');
        }
      } else if (enemy.state === 'snort') {
        enemy.facing = data.aim;
        data.stepTimer -= dt;
        if (data.stepTimer <= 0) {
          data.stepTimer = 0.16;
          fx('dust_step', enemy.x - Math.cos(data.aim) * 14, enemy.y + 10);
        }
        if (enemy.t >= SNORT) {
          sfx('boar_charge', enemy.x, enemy.y);
          Behavior.setState(enemy, 'charge');
        }
      } else if (enemy.state === 'charge') {
        const wall = Behavior.dashTo(enemy, data.aim, CHARGE * (enemy.elite ? 1.1 : 1), dt);
        data.stepTimer -= dt;
        if (data.stepTimer <= 0) {
          data.stepTimer = 0.05;
          fx('dust_step', enemy.x, enemy.y + 10);
        }
        if (wall) {
          sfx('boar_crash', enemy.x, enemy.y);
          fx('en_crash', enemy.x + Math.cos(data.aim) * enemy.r, enemy.y + Math.sin(data.aim) * enemy.r);
          fx('dust_land', enemy.x, enemy.y);
          Camera.shake(0.25);
          Behavior.setState(enemy, 'dazed');
        } else if (enemy.t * CHARGE >= data.len + 10) {
          sfx('boar_skid', enemy.x, enemy.y);
          Behavior.setState(enemy, 'skid');
        }
      } else if (enemy.state === 'skid') {
        Behavior.dashTo(enemy, data.aim, CHARGE * Math.max(0, 1 - enemy.t / 0.35) * 0.5, dt);
        if (enemy.t >= 0.45) {
          data.cd = 1.4 + Rng.game.next() * 0.6;
          Behavior.setState(enemy, 'stalk');
        }
      } else if (enemy.state === 'dazed' && enemy.t >= 1.5) {
        data.cd = 1.0 + Rng.game.next() * 0.6;
        Behavior.setState(enemy, 'stalk');
      }
    },
    onHit(enemy) {
      return enemy.state === 'dazed' ? 1.5 : 1;
    },
    draw(ctx, enemy) {
      const state = enemy.state;
      let frame = FRAME_ARGS[0],
        scaleX = 1,
        scaleY = 1,
        rotation = 0,
        offsetX = 0,
        offsetY = 0;
      if (state === 'dazed') {
        frame = FRAME_ARGS[5];
        rotation = Math.sin(enemy.t * 5) * 0.05;
      } else if (reel(enemy) > 0.3) frame = FRAME_ARGS[6];
      else if (state === 'snort') {
        frame = FRAME_ARGS[3];
        rotation = tilt(enemy, 0.3);
        offsetX = -Math.cos(enemy.facing) * (1.5 + Math.sin(enemy.t * 22) * 1.5);
        scaleY = 1 - 0.04 * Math.abs(Math.sin(enemy.t * 22));
      } // it rocks back and paws
      else if (state === 'charge') {
        frame = FRAME_ARGS[4];
        rotation = tilt(enemy, 0.3);
        scaleX = 1.05;
        scaleY = 0.96;
        offsetY = -Math.abs(Math.sin(enemy.t * 26)) * 2;
      } else if (state === 'skid') {
        rotation = tilt(enemy, 0.3) - (Math.cos(enemy.facing) >= 0 ? 1 : -1) * 0.1 * Math.max(0, 1 - enemy.t / 0.35);
      } else if (moving(enemy)) {
        const onBeat = beat(enemy, state === 'stalk' ? 6 : 4);
        frame = onBeat ? FRAME_ARGS[1] : FRAME_ARGS[2];
      } else scaleY = 1 + Math.sin(enemy.t * 2.6 + enemy.id) * 0.025;
      drawBody(ctx, enemy, 'enemy:boar', frame, scaleX, scaleY, rotation, false, offsetX, offsetY);
    },
    drawDecal(ctx, enemy) {
      drawEliteRing(ctx, enemy, THORNWOOD.accent);
    },
    drawGlow(ctx, enemy) {
      drawEliteGlow(ctx, enemy, THORNWOOD.accent);
    },
    drawOver(ctx, enemy) {
      drawStun(ctx, enemy, 26);
      drawEliteMark(ctx, enemy, 'thornwood', 32);
      if (enemy.state === 'dazed' && !(enemy.stun > 0)) {
        dizzy(ctx, enemy.rx + (Math.cos(enemy.facing) >= 0 ? 9 : -9) * enemy.scale, enemy.ry - 24 * enemy.scale, 10);
      }
      if (enemy.state === 'snort') drawWindup(ctx, enemy, enemy.t / SNORT);
    },
    onDeath(enemy) {
      fx('en_crash', enemy.x, enemy.y);
      fx('en_husk', enemy.x, enemy.y - 8);
      fx('dust_land', enemy.x, enemy.y + 6);
    },
  }),
);
