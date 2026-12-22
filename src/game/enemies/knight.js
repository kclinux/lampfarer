// Gloam Knight (Hollow): a hollow suit of armor full of Gloam. Its shield blocks everything from the
// front. Tell: it draws its blade back for 0.5 s (eye-sparks flare red, a line shows the lunge), lunges,
// then stands low for 0.9 s with the shield down: the opening.
// Look (the Gloam creature rule in _art.js): the body is soft dark Gloam; what it wears is hard and bone-pale:
// a horned helm with a dark visor and two eye-sparks, pauldrons, sabatons, a long blade. The shield is its
// own sprite, carried on the side it faces, with a pale rim. A thin lit edge on the upper left; no glow.
// Frames: 0 stand, 1 and 2 stride, 3 blade drawn back (the tell), 4 lunge, 5 low (the opening), 6 hurt.
import { defineEnemy } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Telegraph } from '../../gfx/telegraph.js';
import { Camera } from '../../gfx/camera.js';
import { angleDifference } from '../../core/mathx.js';
import { Behavior } from '../ai.js';
import { Rng } from '../../core/rng.js';
import { HOLLOW, FRAME_ARGS, sfx, fx, eliteTick } from './_kit.js';
import {
  creature,
  gloamMass,
  gloamFray,
  sparkDot,
  spike,
  bar,
  line,
  BODY,
  PART,
  DETAIL,
  GLOSS,
  DANGER,
  BONE,
  BONE_SHADOW,
  GLOAM,
  drawBody,
  drawPart,
  drawWindup,
  drawStun,
  drawMotes,
  drawSparks,
  drawEliteMark,
  drawEliteRing,
  reel,
  beat,
  moving,
} from './_art.js';
/** @typedef {import('./_kit.js').FrameArgs} FrameArgs */

const PLATE = Paint.mix(GLOAM, HOLLOW.midtone, 0.32),
  RIM = HOLLOW.accent;
const DRAW = 0.5,
  LUNGE = 0.25,
  LUNGE_SPEED = 520,
  LOW = 0.9,
  FRONT = (70 * Math.PI) / 180;
//          torso x, y   helm x, y   sword hand x, y, angle   legs: back x, lift, front x, lift   eyes (0 on, 1 red, 2 shut)   blade in front
const POSE = [
  [0, -12, 1.5, -36, -13, -9, -1.75, -5, 0, 6, 0, 0, 0],
  [0, -13, 1.5, -37, -13, -10, -1.8, -7, 0, 8, 2, 0, 0],
  [0, -13, 1.5, -37, -13, -10, -1.7, -3, 2, 4, 0, 0, 0],
  [-3, -12, -1, -36, -14, -21, -2.8, -7, 0, 7, 0, 1, 0],
  [4, -11, 7, -34, 15, -15, -0.04, -11, 0, 10, 0, 1, 1],
  [2, -7, 6, -25, 11, -5, 0.55, -8, 0, 9, 0, 0, 1],
  [-2, -12, -2, -36, -15, -7, -2.05, -5, 0, 7, 0, 2, 0],
];
const EYES = [8, -37.5, 8, -38.5, 8, -38.5, 5.5, -37.5, 13.5, -35.5, 12.5, -26.5, 0, 0]; // the sparks' mid-point per frame
/**
 * Paints the sword: grip, blade and guard.
 * @param {CanvasRenderingContext2D} ctx the context, at the collision center
 * @param {number} handX the hand, x
 * @param {number} handY the hand, y
 * @param {number} angle where the blade points, radians
 */
function sword(ctx, handX, handY, angle) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle),
    guardX = handX + cos * 4,
    guardY = handY + sin * 4,
    bladeLen = 31;
  bar(ctx, handX - cos * 3, handY - sin * 3, guardX, guardY, 2.4, PLATE); // the grip
  Paint.poly(
    ctx,
    [
      guardX - sin * 2.8,
      guardY + cos * 2.8,
      guardX + cos * bladeLen * 0.8 - sin * 2.4,
      guardY + sin * bladeLen * 0.8 + cos * 2.4,
      guardX + cos * bladeLen,
      guardY + sin * bladeLen,
      guardX + cos * bladeLen * 0.8 + sin * 2.4,
      guardY + sin * bladeLen * 0.8 - cos * 2.4,
      guardX + sin * 2.8,
      guardY - cos * 2.8,
    ],
    BONE,
    GLOSS,
  );
  line(ctx, Paint.rgba(Paint.outlineOf(BONE), 0.6), 1, [
    guardX + cos * 2,
    guardY + sin * 2,
    guardX + cos * bladeLen * 0.82,
    guardY + sin * bladeLen * 0.82,
  ]); // the fuller
  bar(ctx, guardX - sin * 5, guardY + cos * 5, guardX + sin * 5, guardY - cos * 5, 2.2, BONE_SHADOW); // the guard
}
/**
 * Paints one leg with its sabaton.
 * @param {CanvasRenderingContext2D} ctx the context, at the collision center
 * @param {number} x the leg's x
 * @param {number} lift how far the foot is off the ground
 */
function leg(ctx, x, lift) {
  Paint.blob(ctx, x, 7 - lift, 5, 8, PLATE, { outline: false, shade: 0.22, highlight: 0.05 });
  Paint.blob(ctx, x + 1.5, 13 - lift, 6, 3.2, BONE_SHADOW, DETAIL); // sabaton
}
creature('enemy:knight', 104, 84, 52, 62, 0.5, function (ctx, /** @type {FrameArgs} */ args, rng) {
  const pose = POSE[args.frame] || POSE[0],
    torsoX = pose[0],
    torsoY = pose[1],
    helmX = pose[2],
    helmY = pose[3];
  gloamFray(ctx, torsoX - 9, 8, 15, 10, 3, rng, -4); // the trailing cloak of Gloam
  gloamMass(ctx, [torsoX - 9, torsoY + 4, 9, 19]);
  if (!pose[12]) {
    bar(ctx, torsoX - 9, torsoY - 9, pose[4], pose[5], 4, PLATE);
    sword(ctx, pose[4], pose[5], pose[6]);
  } // sword arm behind the body
  leg(ctx, pose[7], pose[8]);
  leg(ctx, pose[9], pose[10]);
  gloamMass(ctx, [torsoX, torsoY, 14.5, 17.5, torsoX + 1, torsoY + 12, 12, 8]); // the body: no plate, only Gloam
  line(ctx, Paint.rgba(BONE_SHADOW, 0.9), 1.6, [
    torsoX - 8,
    torsoY + 9,
    torsoX + 1,
    torsoY + 12,
    torsoX + 10,
    torsoY + 8,
  ]); // a belt of pale links
  Paint.blob(ctx, torsoX + 1, torsoY - 13.5, 9.5, 4.2, BONE_SHADOW, DETAIL); // gorget
  Paint.blob(ctx, torsoX - 10, torsoY - 11, 7.5, 6, BONE, PART); // pauldrons
  Paint.blob(ctx, torsoX + 9.5, torsoY - 10, 7, 5.6, BONE, PART);
  spike(ctx, helmX - 7, helmY - 7, -2.35, 11, 6.5, BONE_SHADOW, PART, null, 2); // horns
  spike(ctx, helmX + 5, helmY - 10, -1.15, 10, 5.5, BONE_SHADOW, PART, null, -2);
  Paint.blob(ctx, helmX, helmY, 11.5, 12, BONE, BODY); // the helm
  ctx.fillStyle = Paint.darken(GLOAM, 0.15); // the visor: a dark slit, open to the front
  ctx.beginPath();
  ctx.moveTo(helmX - 3, helmY - 4.2);
  ctx.lineTo(helmX + 11.2, helmY - 4.2);
  ctx.lineTo(helmX + 11.4, helmY + 1.4);
  ctx.lineTo(helmX - 3, helmY + 1.4);
  ctx.closePath();
  ctx.fill();
  line(ctx, Paint.outlineOf(BONE), 1.2, [helmX - 3.4, helmY - 4.8, helmX + 10.6, helmY - 4.8]);
  line(ctx, Paint.outlineOf(BONE), 1.1, [helmX + 3.5, helmY + 3.5, helmX + 3.5, helmY + 8.5]);
  line(ctx, Paint.outlineOf(BONE), 1.1, [helmX + 7, helmY + 3.5, helmX + 7, helmY + 7.5]); // breath slits
  if (pose[11] !== 2) {
    const color = pose[11] === 1 ? DANGER : RIM;
    sparkDot(ctx, helmX + 3.3, helmY - 1.4, 1.5, color);
    sparkDot(ctx, helmX + 9.7, helmY - 1.4, 1.4, color);
  }
  if (pose[12]) {
    bar(ctx, torsoX + 6, torsoY - 7, pose[4], pose[5], 4, PLATE);
    sword(ctx, pose[4], pose[5], pose[6]);
  } // sword arm in front
  Paint.blob(ctx, pose[4], pose[5], 3.4, 3.2, BONE_SHADOW, DETAIL); // gauntlet
});
// The shield: a tall kite of dark plate with a bone rim and an accent boss. Symmetric, so it is never flipped.
creature('enemy:knight_shield', 32, 44, 16, 22, 0.5, function (ctx) {
  Paint.poly(ctx, [-10, -14, 0, -17.5, 10, -14, 10, 3, 0, 17, -10, 3], BONE, BODY);
  Paint.poly(ctx, [-6.6, -11.5, 0, -14, 6.6, -11.5, 6.6, 1.8, 0, 12, -6.6, 1.8], PLATE, {
    lineWidth: 1.2,
    shade: 0.25,
    highlight: 0.1,
  });
  line(ctx, Paint.rgba(BONE_SHADOW, 0.9), 1.4, [0, -13, 0, 10]);
  sparkDot(ctx, 0, -3.5, 2.6, RIM);
});

const SPEED = 70;
/** @typedef {{ aim: number, cd: number, sway: number, _aura?: number }} KnightData a knight's own state, in enemy.data */
defineEnemy(
  'knight',
  /** @satisfies {import('../entities.js').EntityDefinition<KnightData>} */ ({
    hp: 110,
    dmg: 20,
    speed: SPEED,
    r: 16,
    mass: 4,
    move: 'walk',
    contact: true,
    shadow: 20,
    light: null,
    init(enemy) {
      enemy.data = { aim: 0, cd: 1 + Rng.game.next() * 0.6, sway: Rng.game.next() * 6.28 };
      Behavior.setState(enemy, 'idle');
    },
    update(enemy, room, dt) {
      const data = enemy.data;
      eliteTick(enemy, dt);
      if (enemy.state === 'idle') {
        Behavior.wander(enemy, 18, dt);
        if (Behavior.sees(enemy, 380)) Behavior.setState(enemy, 'guard');
      } else if (enemy.state === 'guard') {
        const want = Behavior.heroAngle(enemy);
        Behavior.face(enemy, want, enemy.elite ? 3 : 2.2, dt);
        const keep = enemy.facing;
        Behavior.chase(enemy, SPEED, dt);
        enemy.facing = keep;
        data.cd -= dt;
        if (
          data.cd <= 0 &&
          Behavior.heroDistance(enemy) < 170 &&
          Math.abs(angleDifference(enemy.facing, want)) < 0.3 &&
          Behavior.sees(enemy)
        ) {
          data.aim = enemy.facing;
          Telegraph.line(
            enemy.x,
            enemy.y,
            enemy.x + Math.cos(data.aim) * 150,
            enemy.y + Math.sin(data.aim) * 150,
            40,
            DRAW,
          );
          Behavior.setState(enemy, 'draw');
        }
      } else if (enemy.state === 'draw') {
        enemy.vx = 0;
        enemy.vy = 0;
        enemy.facing = data.aim;
        if (enemy.t >= DRAW) {
          sfx('knight_lunge', enemy.x, enemy.y);
          Behavior.setState(enemy, 'lunge');
        }
      } else if (enemy.state === 'lunge') {
        const wall = Behavior.dashTo(enemy, data.aim, LUNGE_SPEED, dt);
        if (wall || enemy.t >= LUNGE) {
          Camera.shake(0.12);
          sfx('knight_brace', enemy.x, enemy.y);
          Behavior.setState(enemy, 'low');
        }
      } else if (enemy.state === 'low') {
        if (enemy.t >= LOW) {
          data.cd = (enemy.elite ? 1.2 : 1.8) + Rng.game.next() * 0.6;
          Behavior.setState(enemy, 'guard');
        }
      }
    },
    onHit(enemy, info) {
      if (enemy.state === 'low' || info.kind === 'burn') return 1;
      const hitX = (info.x ?? enemy.x) - enemy.x,
        hitY = (info.y ?? enemy.y) - enemy.y;
      const from =
        hitX * hitX + hitY * hitY > 1 ? Math.atan2(hitY, hitX) : Math.atan2(-(info.dy || 0), -(info.dx || 0));
      if (Math.abs(angleDifference(enemy.facing, from)) <= FRONT) {
        if (!info.silent) sfx('knight_block', enemy.x, enemy.y);
        return 0;
      }
      return 1;
    },
    draw(ctx, enemy) {
      const state = enemy.state,
        scale = enemy.scale,
        faceCos = Math.cos(enemy.facing),
        faceSin = Math.sin(enemy.facing);
      const scaleY = 1 + Math.sin(swayTime(enemy) * 2 + enemy.data.sway) * 0.02;
      let frame = FRAME_ARGS[0],
        scaleX = 1,
        offsetX = 0,
        offsetY = 0;
      // where the shield is: out in front on the facing side; pushed forward for the draw, swept aside in the lunge, dropped when low
      let dx = faceCos * 15,
        dy = -13 + faceSin * 9,
        shieldScaleX = 0.62 + 0.38 * Math.abs(faceSin),
        rotation = 0;
      if (state === 'low') {
        frame = FRAME_ARGS[5];
        dx = faceCos * 4 - faceSin * 14;
        dy = 3;
        rotation = (faceCos >= 0 ? 1 : -1) * 1.15;
        shieldScaleX = 0.9;
      } else if (reel(enemy) > 0.3) frame = FRAME_ARGS[6];
      else if (state === 'draw') {
        frame = FRAME_ARGS[3];
        offsetX = -faceCos * 3 * Math.min(1, enemy.t / DRAW);
        dx = faceCos * 18;
      } else if (state === 'lunge') {
        frame = FRAME_ARGS[4];
        scaleX = 1.05;
        dx = faceCos * 5 - faceSin * 12;
        dy = -11;
        shieldScaleX = 0.7;
      } else if (moving(enemy)) {
        const onBeat = beat(enemy, 4);
        frame = onBeat ? FRAME_ARGS[1] : FRAME_ARGS[2];
        offsetY = -onBeat;
      }
      const behind = faceSin < -0.35 && state !== 'low';
      if (behind) {
        drawPart(
          ctx,
          enemy,
          'enemy:knight_shield',
          undefined,
          enemy.rx + dx * scale,
          enemy.ry + dy * scale,
          rotation,
          shieldScaleX,
          1,
        );
      }
      drawBody(ctx, enemy, 'enemy:knight', frame, scaleX, scaleY, 0, false, offsetX * scale, offsetY);
      drawMotes(ctx, enemy, 13, 50);
      if (!behind) {
        drawPart(
          ctx,
          enemy,
          'enemy:knight_shield',
          undefined,
          enemy.rx + dx * scale,
          enemy.ry + dy * scale,
          rotation,
          shieldScaleX,
          1,
        );
      }
    },
    drawDecal(ctx, enemy) {
      drawEliteRing(ctx, enemy, HOLLOW.accent);
    },
    drawOver(ctx, enemy) {
      drawStun(ctx, enemy, 50);
      drawEliteMark(ctx, enemy, 'hollow', 56);
      const state = enemy.state,
        frame = state === 'low' ? 5 : reel(enemy) > 0.3 ? 6 : state === 'draw' ? 3 : state === 'lunge' ? 4 : 0;
      if (frame !== 6) {
        drawSparks(
          ctx,
          enemy,
          EYES[frame * 2] + (frame === 3 ? -3 * Math.min(1, enemy.t / DRAW) : 0),
          EYES[frame * 2 + 1],
          3.2,
          frame === 3 || frame === 4,
          1,
          0.9,
        );
      }
      if (state === 'draw') drawWindup(ctx, enemy, enemy.t / DRAW);
    },
    onDeath(enemy) {
      fx('en_gloam_fade', enemy.x, enemy.y);
      fx('en_wisp_burst', enemy.x, enemy.y, 0, 0.7);
      fx('en_bone', enemy.x, enemy.y - 20);
      fx('en_bone', enemy.x, enemy.y - 6);
    },
  }),
);
/**
 * A knight's own clock for its idle sway, offset by its id so that a group does not sway as one.
 * @param {import('../entities.js').Entity} enemy the knight
 * @returns {number} seconds
 */
function swayTime(enemy) {
  return enemy.t + enemy.id * 0.37;
}
