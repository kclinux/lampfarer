// Glimmerbat (Glimmerdeep): circles the hero in loose loops, then dives. Tell: it stops, throws its
// wings up, opens its mouth and screeches for 0.45 s while a line shows the dive; then it swoops through
// that line and climbs away. Flies over gaps. DESIGN 7, STORY 11.3.
// Look: all wings. A small lilac body with a big-eared head, cyan eyes, and two pale ice-blue wings wider
// than a tile, seen from the front. Frames: 0 wings level, 1 wings up, 2 wings down, 3 screech (the tell),
// 4 swoop (wings swept back), 5 hurt.
import { defineEnemy } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Telegraph } from '../../gfx/telegraph.js';
import { Behavior } from '../ai.js';
import { Rng } from '../../core/rng.js';
import { GLIMMERDEEP, FRAME_ARGS, sfx, fx, drawEliteGlow, eliteTick } from './_kit.js';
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
  drawEliteMark,
  drawEliteRing,
  reel,
} from './_art.js';
import { TAU } from '../../core/mathx.js';
/** @typedef {import('./_kit.js').FrameArgs} FrameArgs */

const FUR = Paint.mix(GLIMMERDEEP.light, GLIMMERDEEP.alternate, 0.42),
  BELLY = Paint.lighten(FUR, 0.25),
  ARM = Paint.darken(FUR, 0.25);
const MEMBRANE = Paint.mix(GLIMMERDEEP.detail, GLIMMERDEEP.light, 0.45),
  MEMBRANE_SHADOW = Paint.mix(GLIMMERDEEP.light, GLIMMERDEEP.alternate, 0.2),
  EAR = Paint.mix(GLIMMERDEEP.detail, GLIMMERDEEP.alternate, 0.3);
//          wing lift at the wrist, at the tip, reach   eyes   mouth
const POSE = [
  [0, 0, 1, 0, 0],
  [-8, -13, 0.95, 0, 0],
  [6, 11, 0.92, 0, 0],
  [-11, -18, 1.05, 1, 1],
  [-12, -20, 0.6, 1, 1],
  [3, 7, 0.9, 2, 0],
];
/**
 * Paints one wing in a pose.
 * @param {CanvasRenderingContext2D} ctx the context, at the collision center
 * @param {number} side -1 for the left wing, 1 for the right
 * @param {number[]} pose the frame's row of POSE: wing lift at the wrist, at the tip, reach, eyes, mouth
 */
function wing(ctx, side, pose) {
  const lift = pose[0],
    spread = pose[1],
    reach = pose[2];
  const shoulderX = side * 5,
    shoulderY = -4,
    wristX = side * 15 * reach,
    wristY = -12 + lift,
    tipX = side * 33 * reach,
    tipY = -7 + spread;
  const wing1X = side * 26 * reach,
    wing1Y = 2 + spread * 0.75,
    wing2X = side * 17 * reach,
    wing2Y = 6 + spread * 0.45,
    wing3X = side * 9,
    wing3Y = 7 + spread * 0.12;
  Paint.poly(
    ctx,
    [
      shoulderX,
      shoulderY,
      wristX,
      wristY,
      tipX,
      tipY,
      wing1X,
      wing1Y,
      side * 21.5 * reach,
      -1.5 + spread * 0.6,
      wing2X,
      wing2Y,
      side * 13 * reach,
      1 + spread * 0.3,
      wing3X,
      wing3Y,
      side * 5,
      3,
    ],
    MEMBRANE,
    PART,
  );
  line(ctx, MEMBRANE_SHADOW, 1.2, [wristX, wristY, wing1X, wing1Y - 1.5]);
  line(ctx, MEMBRANE_SHADOW, 1.2, [wristX, wristY, wing2X, wing2Y - 1.5]);
  line(ctx, MEMBRANE_SHADOW, 1.2, [wristX, wristY, wing3X, wing3Y - 1.5]); // the fingers
  line(ctx, Paint.outlineOf(ARM), 3.6, [shoulderX, shoulderY, wristX, wristY, tipX, tipY]);
  line(ctx, ARM, 1.8, [shoulderX, shoulderY, wristX, wristY, tipX, tipY]); // the arm
}
creature('enemy:bat', 84, 64, 42, 36, 0.5, function (ctx, /** @type {FrameArgs} */ args) {
  const pose = POSE[args.frame] || POSE[0];
  wing(ctx, -1, pose);
  wing(ctx, 1, pose);
  Paint.blob(ctx, -3, 9, 2.2, 2.6, ARM, DETAIL);
  Paint.blob(ctx, 3, 9, 2.2, 2.6, ARM, DETAIL); // feet
  Paint.blob(ctx, 0, 2, 7.5, 8, FUR, BODY); // the body
  Paint.blob(ctx, 0, 4, 4.5, 4.5, BELLY, FLAT);
  spike(ctx, -6.5, -9, -1.95, 12, 8, FUR, PART);
  spike(ctx, 6.5, -9, -1.2, 12, 8, FUR, PART); // big ears
  spike(ctx, -6.2, -9.5, -1.95, 8, 4, EAR, { outline: false, shade: 0.1, highlight: 0 });
  spike(ctx, 6.2, -9.5, -1.2, 8, 4, EAR, { outline: false, shade: 0.1, highlight: 0 });
  Paint.blob(ctx, 0, -6, 9.5, 8.5, FUR, BODY); // the head
  const iris = pose[3] === 1 ? DANGER : GLIMMERDEEP.accent;
  eye(ctx, -4, -6.5, 2.9, iris, pose[3]);
  eye(ctx, 4, -6.5, 2.9, iris, pose[3] === 2 ? 2 : pose[3]);
  Paint.blob(ctx, 0, -2.6, 1.6, 1.2, ARM, { outline: false, shade: 0, highlight: 0 }); // nose
  if (pose[4] === 1) {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(0, 1, 3.6, 3, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = PALE;
    ctx.fillRect(-2.6, -1.4, 1.6, 2.6);
    ctx.fillRect(1, -1.4, 1.6, 2.6);
  } else {
    ctx.fillStyle = PALE;
    ctx.beginPath();
    ctx.moveTo(-2.4, -0.6);
    ctx.lineTo(-1.4, 2.4);
    ctx.lineTo(-0.4, -0.6);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0.4, -0.6);
    ctx.lineTo(1.4, 2.4);
    ctx.lineTo(2.4, -0.6);
    ctx.fill();
  }
});

const SCREECH = 0.45,
  SWOOP = 0.42,
  SPEED = 360;
const FLY_SPEED = 120;
/** @typedef {{ orbit: number, dirn: number, cd: number, aim: number, _aura?: number }} BatData a bat's own state, in enemy.data */
defineEnemy(
  'bat',
  /** @satisfies {import('../entities.js').EntityDefinition<BatData>} */ ({
    hp: 16,
    dmg: 11,
    speed: FLY_SPEED,
    r: 10,
    mass: 0.5,
    move: 'fly',
    contact: true,
    shadow: 10,
    light: null,
    init(enemy) {
      enemy.data = {
        orbit: Rng.game.next() * 6.28,
        dirn: Rng.game.next() < 0.5 ? 1 : -1,
        cd: 1.6 + Rng.game.next() * 1.2,
        aim: 0,
      };
      Behavior.setState(enemy, 'idle');
    },
    update(enemy, room, dt) {
      const data = enemy.data;
      eliteTick(enemy, dt);
      enemy.z = enemy.state === 'swoop' ? 2 : 12 + Math.sin(enemy.t * 9 + data.orbit) * 2;
      if (enemy.state === 'idle') {
        Behavior.wander(enemy, 40, dt);
        if (Behavior.sees(enemy, 340)) Behavior.setState(enemy, 'circle');
      } else if (enemy.state === 'circle') {
        data.orbit += dt * 1.3 * data.dirn;
        const angle = Behavior.heroAngle(enemy),
          distance = Behavior.heroDistance(enemy);
        const radius = 110 + Math.sin(enemy.t * 2.3) * 25;
        const spotX = enemy.x + Math.cos(angle) * distance,
          spotY = enemy.y + Math.sin(angle) * distance;
        Behavior.seek(
          enemy,
          spotX + Math.cos(data.orbit) * radius,
          spotY + Math.sin(data.orbit) * radius,
          FLY_SPEED * (enemy.elite ? 1.2 : 1),
          dt,
        );
        data.cd -= dt;
        if (data.cd <= 0 && distance < 260 && Behavior.sees(enemy)) {
          data.aim = angle;
          const len = Math.min(distance + 60, SPEED * SWOOP);
          Telegraph.line(
            enemy.x,
            enemy.y,
            enemy.x + Math.cos(angle) * len,
            enemy.y + Math.sin(angle) * len,
            22,
            SCREECH,
          );
          sfx('bat_screech', enemy.x, enemy.y);
          Behavior.setState(enemy, 'screech');
        }
      } else if (enemy.state === 'screech') {
        enemy.vx = 0;
        enemy.vy = 0;
        enemy.facing = data.aim;
        if (enemy.t >= SCREECH) {
          sfx('bat_swoop', enemy.x, enemy.y);
          Behavior.setState(enemy, 'swoop');
        }
      } else if (enemy.state === 'swoop') {
        Behavior.dashTo(enemy, data.aim, SPEED, dt);
        if (enemy.t >= SWOOP) Behavior.setState(enemy, 'recover');
      } else if (enemy.state === 'recover') {
        Behavior.dashTo(enemy, data.aim, SPEED * 0.35 * (1 - enemy.t / 0.35), dt);
        if (enemy.t >= 0.35) {
          data.cd = (enemy.elite ? 1.6 : 2.2) + Rng.game.next();
          data.dirn = -data.dirn;
          Behavior.setState(enemy, 'circle');
        }
      }
    },
    draw(ctx, enemy) {
      const state = enemy.state;
      let frame,
        scaleX = 1,
        scaleY = 1,
        rotation = 0;
      if (reel(enemy) > 0.3) frame = FRAME_ARGS[5];
      else if (state === 'screech') {
        frame = FRAME_ARGS[3];
        const progress = Math.min(1, enemy.t / SCREECH);
        scaleX = scaleY = 1 + 0.1 * progress;
        rotation = Math.sin(enemy.t * 50) * 0.05;
      } else if (state === 'swoop') {
        frame = FRAME_ARGS[4];
        rotation = Math.cos(enemy.facing) * 0.45;
        scaleY = 1.08;
      } // it leans into the dive
      else {
        const flap = Math.floor(enemy.t * (state === 'recover' ? 16 : 11) + enemy.id) & 3;
        frame = flap === 0 ? FRAME_ARGS[1] : flap === 2 ? FRAME_ARGS[2] : FRAME_ARGS[0];
      } // up, level, down, level
      drawBody(ctx, enemy, 'enemy:bat', frame, scaleX, scaleY, rotation, true);
    },
    drawDecal(ctx, enemy) {
      drawEliteRing(ctx, enemy, GLIMMERDEEP.accent);
    },
    drawGlow(ctx, enemy) {
      drawEliteGlow(ctx, enemy, GLIMMERDEEP.accent);
    },
    drawOver(ctx, enemy) {
      drawStun(ctx, enemy, 22);
      drawEliteMark(ctx, enemy, 'glimmerdeep', 24);
      if (enemy.state === 'screech') drawWindup(ctx, enemy, enemy.t / SCREECH);
    },
    onDeath(enemy) {
      fx('en_fur', enemy.x, enemy.y - 10);
    },
  }),
);
