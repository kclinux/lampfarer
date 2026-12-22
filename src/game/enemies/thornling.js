// Thornling (Thornwood): a hopping chaser. Tell: it crouches (squashes, thorns bristle, eyes flare) for
// 0.4 s, then hops about three tiles at the hero. Contact hurts. DESIGN 7, STORY 11.3.
// Look: a spiky seed about as tall as the hero. A pale husk, cream thorns with red tips over its back, a big
// face on the front, a two-leaf sprout, two root feet. Frames: 0 stand, 1 and 2 step, 3 crouch (the tell),
// 4 hop, 5 hurt.
import { defineEnemy } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Telegraph } from '../../gfx/telegraph.js';
import { Renderer } from '../../gfx/renderer.js';
import { Collide } from '../../world/collide.js';
import { Behavior } from '../ai.js';
import { Rng } from '../../core/rng.js';
import { THORNWOOD, FRAME_ARGS, sfx, fx, drawEliteGlow, eliteTick } from './_kit.js';
import {
  creature,
  spike,
  leaf,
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
  drawEliteMark,
  drawEliteRing,
  tilt,
  reel,
  beat,
  moving,
} from './_art.js';
import { TAU } from '../../core/mathx.js';
/** @typedef {import('./_kit.js').FrameArgs} FrameArgs */

const HUSK = Paint.mix(THORNWOOD.detail, THORNWOOD.light, 0.55),
  FACE = Paint.lighten(HUSK, 0.32),
  THORN = Paint.mix(THORNWOOD.light, PALE, 0.6);
const TIP = Paint.mix(DANGER, THORNWOOD.detail, 0.2),
  SPROUT = Paint.mix(THORNWOOD.accent, THORNWOOD.midtone, 0.3),
  FOOT = Paint.darken(THORNWOOD.alternate, 0.25);
const THORNS = [-0.95, -1.62, -2.3, -2.97, 2.62, 1.95]; // over the back, from the brow round to the tail
//          body rx, ry, y    thorn len, sweep    feet: back x, y, front x, y    eyes  mouth
const POSE = [
  [15, 13.5, -5, 10, 0, -6, 9.5, 6, 9.5, 0, 0],
  [15, 13.5, -6, 10, 0, -7, 9.5, 7.5, 8, 0, 0],
  [15, 13.5, -6, 10, 0, -5, 8, 5, 9.5, 0, 0],
  [17, 11, -2.5, 13.5, -0.1, -10, 9.5, 10, 9.5, 1, 1],
  [13.5, 15.5, -8, 9.5, 0.38, -9, 6.5, -2.5, 9, 0, 2],
  [15, 13, -5, 8, 0.2, -5, 9.5, 7.5, 8.5, 2, 3],
];
creature('enemy:thornling', 68, 68, 34, 40, 1, function (ctx, /** @type {FrameArgs} */ args) {
  const pose = POSE[args.frame] || POSE[0],
    radiusX = pose[0],
    radiusY = pose[1],
    bodyY = pose[2];
  Paint.blob(ctx, pose[5], pose[6], 4.4, 3, FOOT, DETAIL); // root feet
  Paint.blob(ctx, pose[7], pose[8], 4.4, 3, FOOT, DETAIL);
  for (let i = 0; i < THORNS.length; i++) {
    // thorns, red at the tip
    const angle = THORNS[i] - pose[4] * (i < 3 ? 1 : -0.4),
      len = pose[3] + (i % 2) * 2;
    spike(
      ctx,
      Math.cos(angle) * (radiusX - 3),
      bodyY + Math.sin(angle) * (radiusY - 3),
      angle,
      len + 3,
      9,
      THORN,
      PART,
      TIP,
    );
  }
  Paint.blob(ctx, 0, bodyY, radiusX, radiusY, HUSK, BODY); // the husk
  Paint.blob(ctx, 4.5, bodyY + 2, radiusX * 0.62, radiusY * 0.66, FACE, FLAT); // the face, paler
  line(ctx, Paint.darken(HUSK, 0.3), 1.2, [
    -radiusX * 0.55,
    bodyY - radiusY * 0.55,
    -radiusX * 0.75,
    bodyY + 1,
    -radiusX * 0.5,
    bodyY + radiusY * 0.6,
  ]); // a seam down the back
  const sproutX = -3,
    sproutY = bodyY - radiusY + 1.5; // the sprout
  line(ctx, Paint.outlineOf(SPROUT), 2.4, [sproutX, sproutY + 1, sproutX, sproutY - 3]);
  leaf(ctx, sproutX, sproutY - 2.5, -2.25 - pose[4], 10, 6.5, SPROUT, PART);
  leaf(ctx, sproutX, sproutY - 2.5, -0.85 - pose[4], 9, 6, Paint.lighten(SPROUT, 0.15), PART);
  const iris = pose[9] === 1 ? DANGER : THORNWOOD.accent; // the face
  eye(ctx, 2.2, bodyY - 1.5, 2.9, iris, pose[9]);
  eye(ctx, 10.2, bodyY - 1.5, 2.4, iris, pose[9]);
  const mouthX = 7,
    mouthY = bodyY + 5.5;
  if (pose[10] === 1) {
    ctx.fillStyle = INK;
    ctx.fillRect(mouthX - 4.2, mouthY - 1.8, 8.4, 4.2);
    ctx.fillStyle = PALE;
    ctx.fillRect(mouthX - 3.2, mouthY - 0.8, 2.6, 2.2);
    ctx.fillRect(mouthX + 0.4, mouthY - 0.8, 2.6, 2.2);
  } else if (pose[10] === 2) {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY, 3, 2.6, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = PALE;
    ctx.fillRect(mouthX - 1.8, mouthY - 2.4, 1.8, 2);
  } else if (pose[10] === 3) {
    line(ctx, INK, 1.4, [
      mouthX - 3,
      mouthY + 1,
      mouthX - 1,
      mouthY - 0.6,
      mouthX + 1,
      mouthY + 1,
      mouthX + 3,
      mouthY - 0.6,
    ]);
  } else line(ctx, INK, 1.4, [mouthX - 2.6, mouthY, mouthX, mouthY + 1.2, mouthX + 2.6, mouthY]);
});

const SPEED = 70;
/** @typedef {{ vx: number, vy: number, wait: number, _aura?: number }} ThornlingData a thornling's own state, in enemy.data */
defineEnemy(
  'thornling',
  /** @satisfies {import('../entities.js').EntityDefinition<ThornlingData>} */ ({
    hp: 26,
    dmg: 10,
    speed: SPEED,
    r: 12,
    mass: 1,
    move: 'walk',
    contact: true,
    shadow: 13,
    light: null,
    init(enemy) {
      enemy.data = { vx: 0, vy: 0, wait: 0.4 + Rng.game.next() * 0.5 };
      Behavior.setState(enemy, 'idle');
    },
    update(enemy, room, dt) {
      const data = enemy.data;
      eliteTick(enemy, dt);
      if (enemy.state === 'idle') {
        Behavior.wander(enemy, 30, dt);
        if (Behavior.sees(enemy, 380)) Behavior.setState(enemy, 'chase');
      } else if (enemy.state === 'chase') {
        Behavior.chase(enemy, SPEED, dt);
        if (enemy.t >= data.wait && Behavior.heroDistance(enemy) < 320) {
          const angle = Behavior.heroAngle(enemy),
            distance = Math.min(120, Behavior.heroDistance(enemy) + 24); // the hop is fixed when the crouch starts
          data.vx = (Math.cos(angle) * distance) / 0.32;
          data.vy = (Math.sin(angle) * distance) / 0.32;
          Telegraph.line(
            enemy.x,
            enemy.y,
            enemy.x + Math.cos(angle) * (distance + enemy.r),
            enemy.y + Math.sin(angle) * (distance + enemy.r),
            enemy.r * 2,
            0.4,
          );
          enemy.facing = angle;
          Behavior.setState(enemy, 'crouch');
        }
      } else if (enemy.state === 'crouch') {
        enemy.vx = 0;
        enemy.vy = 0;
        if (enemy.t >= 0.4) {
          sfx('thornling_hop', enemy.x, enemy.y);
          Behavior.setState(enemy, 'hop');
        }
      } else if (enemy.state === 'hop') {
        Collide.move(enemy, data.vx * dt, data.vy * dt);
        enemy.z = Math.sin(Math.PI * Math.min(1, enemy.t / 0.32)) * 16;
        if (enemy.t >= 0.32) {
          enemy.z = 0;
          fx('dust_land', enemy.x, enemy.y + 8, 0, 0.6);
          Behavior.setState(enemy, 'rest');
        }
      } else if (enemy.state === 'rest' && enemy.t >= (enemy.elite ? 0.15 : 0.3)) {
        data.wait = 0.3 + Rng.game.next() * 0.4;
        Behavior.setState(enemy, 'chase');
      }
    },
    draw(ctx, enemy) {
      const state = enemy.state;
      let frame = FRAME_ARGS[0],
        scaleX = 1,
        scaleY = 1,
        rotation = 0,
        offsetY = 0;
      if (reel(enemy) > 0.3) frame = FRAME_ARGS[5];
      else if (state === 'crouch') {
        const progress = Math.min(1, enemy.t / 0.4);
        frame = FRAME_ARGS[3];
        scaleX = 1 + 0.08 * progress;
        scaleY = 1 - 0.06 * progress;
        rotation = Math.sin(Renderer.time * 44) * 0.035 * progress;
      } else if (state === 'hop') {
        frame = FRAME_ARGS[4];
        rotation = tilt(enemy, 0.3);
      } else if (state === 'rest') {
        const squash = Math.max(0, 1 - enemy.t / 0.14);
        scaleX = 1 + 0.16 * squash;
        scaleY = 1 - 0.16 * squash;
      } // the landing squash
      else if (moving(enemy)) {
        const onBeat = beat(enemy, state === 'chase' ? 8 : 4);
        frame = onBeat ? FRAME_ARGS[1] : FRAME_ARGS[2];
        offsetY = -onBeat;
      } else scaleY = 1 + Math.sin(enemy.t * 3 + enemy.id) * 0.03; // a breath
      drawBody(ctx, enemy, 'enemy:thornling', frame, scaleX, scaleY, rotation, false, 0, offsetY);
    },
    drawDecal(ctx, enemy) {
      drawEliteRing(ctx, enemy, THORNWOOD.accent);
    },
    drawGlow(ctx, enemy) {
      drawEliteGlow(ctx, enemy, THORNWOOD.accent);
    },
    drawOver(ctx, enemy) {
      drawStun(ctx, enemy, 26);
      drawEliteMark(ctx, enemy, 'thornwood', 30);
      if (enemy.state === 'crouch') drawWindup(ctx, enemy, enemy.t / 0.4);
    },
    onDeath(enemy) {
      fx('en_seed_pop', enemy.x, enemy.y);
      fx('en_husk', enemy.x, enemy.y - 4);
    },
  }),
);
