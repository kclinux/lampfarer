// Hollow Shade (Hollow): a drifting Gloam sheet that blinks about and casts spirals. Tell for the blink:
// it thins out for 0.45 s (cannot be hurt) while a circle shows where it will appear. Tell for the
// spiral: it lifts both claws, the eye-sparks flare red and it gathers in for 0.5 s; then a slow spiral of
// Gloam shots for 1.2 s (two arms for an elite).
// Look (the Gloam creature rule in _art.js): a tall hooded sheet of soft dark Gloam, frayed at the hem, that
// carries hard pale parts: a long bone mask with two eye-sparks and two bone-clawed hands. A thin lit edge
// on the upper left; dark motes drift off it. No glow.
// Frames: 0 drift, 1 claws raised (the tell), 2 arms wide (casting), 3 hurt.
import { defineEnemy } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Telegraph } from '../../gfx/telegraph.js';
import { Renderer } from '../../gfx/renderer.js';
import { TILE } from '../../core/const.js';
import { Pathfinding } from '../../world/nav.js';
import { Collide } from '../../world/collide.js';
import { Entities } from '../entities.js';
import { Behavior } from '../ai.js';
import { Rng } from '../../core/rng.js';
import { HOLLOW, FRAME_ARGS, sfx, fx, eliteTick } from './_kit.js';
import {
  creature,
  gloamMass,
  gloamFray,
  sparkDot,
  spike,
  line,
  PART,
  DETAIL,
  INK,
  DANGER,
  BONE,
  BONE_SHADOW,
  GLOAM,
  drawBody,
  drawWindup,
  drawStun,
  drawMotes,
  drawSparks,
  drawEliteMark,
  drawEliteRing,
  reel,
} from './_art.js';
import { TAU } from '../../core/mathx.js';
/** @typedef {import('./_kit.js').FrameArgs} FrameArgs */

//          body half-width   hood x, y   near hand x, y, claw angle   far hand x, y, claw angle   eyes
const POSE = [
  [12.5, 1, -27, 14, -6, 0.5, -10, -4, 2.3, 0],
  [10.5, 1, -29, 16, -27, -1.0, -13, -25, -2.2, 1],
  [11.5, 0, -28, 21, -15, -0.1, -19, -13, 3.2, 1],
  [12.5, -2, -27, 12, -3, 0.9, -12, -2, 2.1, 2],
];
/**
 * Paints an arm: a thin sleeve of Gloam and a hand of three bone claws.
 * @param {CanvasRenderingContext2D} ctx the context, at the collision center
 * @param {number} shoulderX the shoulder, x
 * @param {number} shoulderY the shoulder, y
 * @param {number} handX the hand, x
 * @param {number} handY the hand, y
 * @param {number} angle where the claws point, radians
 */
function hand(ctx, shoulderX, shoulderY, handX, handY, angle) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = GLOAM;
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.lineTo(handX, handY);
  ctx.stroke();
  ctx.lineCap = 'butt'; // a thin sleeve of Gloam
  for (let i = -1; i <= 1; i++) {
    spike(
      ctx,
      handX + Math.cos(angle) * 2,
      handY + Math.sin(angle) * 2,
      angle + i * 0.55,
      11 - Math.abs(i) * 1.5,
      4.6,
      BONE,
      DETAIL,
    );
  } // three bone claws
  Paint.blob(ctx, handX, handY, 4, 3.8, BONE_SHADOW, DETAIL);
}
creature('enemy:shade', 76, 92, 38, 58, 0.5, function (ctx, /** @type {FrameArgs} */ args, rng) {
  const pose = POSE[args.frame] || POSE[0],
    width = pose[0],
    handX = pose[1],
    handY = pose[2];
  gloamFray(ctx, -1, 9, width * 1.9, 17, 5, rng, -3); // the frayed hem
  hand(ctx, -4, -14, pose[6], pose[7], pose[8]); // the far hand
  gloamMass(ctx, [
    0,
    -8,
    width,
    19,
    -1,
    5,
    width + 2,
    8.5,
    handX - 1,
    handY + 1,
    11.5,
    11.5,
    handX - 5,
    handY - 8,
    6,
    6,
  ]); // robe, flare, hood, its peak
  line(ctx, BONE_SHADOW, 1.8, [-7, -13, -1, -9.5, 6, -12]);
  line(ctx, BONE_SHADOW, 1.6, [-7, -8, -1, -4.5, 6, -7]);
  line(ctx, BONE_SHADOW, 1.4, [-6, -3, -1, 0.5, 5, -2]); // three pale ribs across the robe
  Paint.blob(ctx, handX, handY + 12, 8.5, 3.4, BONE_SHADOW, DETAIL); // a bone collar
  // the mask: long and narrow, a pointed chin
  Paint.poly(
    ctx,
    [
      handX - 4,
      handY - 8.5,
      handX + 5,
      handY - 10.5,
      handX + 10.5,
      handY - 5,
      handX + 10,
      handY + 4,
      handX + 6,
      handY + 12.5,
      handX + 2.5,
      handY + 13,
      handX - 2,
      handY + 5,
      handX - 4.5,
      handY - 2,
    ],
    BONE,
    PART,
  );
  line(ctx, Paint.outlineOf(BONE), 1.1, [handX + 3.5, handY + 6, handX + 4, handY + 11]);
  if (pose[9] === 2) {
    line(ctx, INK, 1.5, [handX - 0.5, handY - 2.5, handX + 2, handY - 1, handX - 0.5, handY + 0.5]);
    line(ctx, INK, 1.5, [handX + 8, handY - 2.5, handX + 5.5, handY - 1, handX + 8, handY + 0.5]);
  } else {
    ctx.fillStyle = Paint.darken(GLOAM, 0.2);
    ctx.beginPath();
    ctx.ellipse(handX + 0.8, handY - 1, 2.2, 3.4, 0.35, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(handX + 6.6, handY - 1, 2, 3.2, -0.35, 0, TAU);
    ctx.fill();
    sparkDot(ctx, handX + 0.8, handY - 0.6, 1.25, pose[9] === 1 ? DANGER : HOLLOW.accent);
    sparkDot(ctx, handX + 6.6, handY - 0.6, 1.15, pose[9] === 1 ? DANGER : HOLLOW.accent);
  }
  hand(ctx, 5, -13, pose[3], pose[4], pose[5]); // the near hand
});
const EYES = [4.7, -27.6, 4.7, -29.6, 3.7, -28.6, 0, 0];

const FADE = 0.45,
  CAST = 0.5,
  SPIRAL = 1.2,
  EVERY = 0.1;
const SHOT = { type: 'gp_gloam', speed: 160, range: 420, damage: 12, knockback: 100 };
const dest = { x: 0, y: 0 };
const BLINK_MIN = 140,
  BLINK_MAX = 260,
  BLINK_TRIES = 8;

/**
 * Finds where a blink may land: a free floor tile center 140 to 260 px from the hero with a clear line to the hero (no
 * solid tile, no closed barrier such as a bramble, gate or block between: the shot raycast), so the player always
 * sees where the shade comes back. Eight tries; if none fits, the shade does not blink this time.
 * @param {{ next: () => number }} rng the random stream to draw from (the game stream in play)
 * @param {number} heroX the hero's x
 * @param {number} heroY the hero's y
 * @param {{ x: number, y: number }} out receives the spot when one is found
 * @returns {boolean} whether a spot was found
 */
export function shadeBlinkSpot(rng, heroX, heroY, out) {
  for (let i = 0; i < BLINK_TRIES; i++) {
    const angle = rng.next() * TAU,
      reach = BLINK_MIN + rng.next() * (BLINK_MAX - BLINK_MIN);
    const tileX = Math.floor((heroX + Math.cos(angle) * reach) / TILE),
      tileY = Math.floor((heroY + Math.sin(angle) * reach) / TILE);
    if (Collide.blocked(tileX, tileY, 'walk')) continue;
    const x = (tileX + 0.5) * TILE,
      y = (tileY + 0.5) * TILE,
      dx = x - heroX,
      dy = y - heroY,
      distanceSquared = dx * dx + dy * dy;
    if (distanceSquared < BLINK_MIN * BLINK_MIN || distanceSquared > BLINK_MAX * BLINK_MAX) continue; // the tile center, not the drawn point
    if (!Pathfinding.lineOfSight(heroX, heroY, x, y, 'shot')) continue;
    out.x = x;
    out.y = y;
    return true;
  }
  return false;
}

const SPEED = 80;
/** @typedef {{ cd: number, targetX: number, targetY: number, shotTimer: number, spin: number, phase: number, blinks: number, turn: number, _aura?: number }} ShadeData a shade's own state, in enemy.data */
defineEnemy(
  'shade',
  /** @satisfies {import('../entities.js').EntityDefinition<ShadeData>} */ ({
    hp: 60,
    dmg: 12,
    speed: SPEED,
    r: 13,
    mass: 1,
    move: 'fly',
    contact: false,
    shadow: 13,
    light: null,
    init(enemy) {
      enemy.data = {
        cd: 2 + Rng.game.next(),
        targetX: 0,
        targetY: 0,
        shotTimer: 0,
        spin: 0,
        phase: Rng.game.next() * 6.28,
        blinks: 0,
        turn: Rng.game.next() < 0.5 ? 1 : -1,
      };
      Behavior.setState(enemy, 'idle');
    },
    update(enemy, room, dt) {
      const data = enemy.data,
        hero = Entities.hero;
      eliteTick(enemy, dt);
      enemy.z = 10 + Math.sin(enemy.t * 1.7 + data.phase) * 4;
      if (enemy.state === 'idle') {
        Behavior.wander(enemy, 22, dt);
        if (Behavior.sees(enemy, 400)) Behavior.setState(enemy, 'drift');
      } else if (enemy.state === 'drift') {
        Behavior.keepRange(enemy, 180, 300, SPEED, dt);
        enemy.facing = Behavior.heroAngle(enemy); // backs off still facing the hero
        data.cd -= dt;
        if (data.cd <= 0 && hero) {
          if (data.blinks < 1 && shadeBlinkSpot(Rng.game, hero.x, hero.y, dest)) {
            data.targetX = dest.x;
            data.targetY = dest.y;
            data.blinks++;
            Telegraph.circle(data.targetX, data.targetY, enemy.r * 2, FADE);
            enemy.invuln = FADE;
            sfx('shade_blink', enemy.x, enemy.y);
            fx('en_gloam_fade', enemy.x, enemy.y);
            Behavior.setState(enemy, 'fade');
          } else if (Behavior.sees(enemy, 360)) {
            data.blinks = 0;
            sfx('shade_cast', enemy.x, enemy.y);
            Telegraph.ring(enemy.x, enemy.y, enemy.r * 1.5, enemy.r * 4, CAST); // the spiral is coming from here
            Behavior.setState(enemy, 'cast');
          } else data.cd = 0.5;
        }
      } else if (enemy.state === 'fade') {
        enemy.vx = 0;
        enemy.vy = 0;
        if (enemy.t >= FADE) {
          enemy.x = data.targetX;
          enemy.y = data.targetY;
          enemy.rx = enemy.x;
          enemy.ry = enemy.y;
          fx('en_gloam_fade', enemy.x, enemy.y);
          data.cd = 0.6;
          Behavior.setState(enemy, 'drift');
        }
      } else if (enemy.state === 'cast') {
        enemy.vx = 0;
        enemy.vy = 0;
        enemy.facing = Behavior.heroAngle(enemy);
        if (enemy.t >= CAST) {
          data.shotTimer = 0;
          data.spin = enemy.facing;
          sfx('shade_spiral', enemy.x, enemy.y);
          Behavior.setState(enemy, 'spiral');
        }
      } else if (enemy.state === 'spiral') {
        enemy.vx = 0;
        enemy.vy = 0;
        data.shotTimer -= dt;
        if (data.shotTimer <= 0) {
          data.shotTimer += EVERY;
          Behavior.fire(enemy, data.spin, SHOT); // the first one goes straight at the hero
          if (enemy.elite) Behavior.fire(enemy, data.spin + Math.PI, SHOT);
          data.spin += 0.42 * data.turn;
        }
        if (enemy.t >= SPIRAL) {
          data.turn = -data.turn;
          data.cd = (enemy.elite ? 1.8 : 2.6) + Rng.game.next() * 0.8;
          Behavior.setState(enemy, 'drift');
        }
      }
    },
    draw(ctx, enemy) {
      const state = enemy.state;
      let alpha = 1,
        frame = FRAME_ARGS[0],
        scaleX = 1,
        scaleY = 1 + Math.sin(enemy.t * 2.4) * 0.03,
        rotation = Math.sin(enemy.t * 1.7 + enemy.data.phase) * 0.05;
      if (state === 'fade') {
        const progress = Math.min(1, enemy.t / FADE);
        alpha = Math.max(0.12, 1 - progress);
        scaleX = 1 - 0.45 * progress;
        scaleY = 1 + 0.25 * progress;
      } // it thins out upward
      else if (reel(enemy) > 0.3) frame = FRAME_ARGS[3];
      else if (state === 'cast') {
        const progress = Math.min(1, enemy.t / CAST);
        frame = FRAME_ARGS[1];
        scaleX = 1 - 0.08 * progress;
        scaleY = 1 + 0.05 * progress;
        rotation = Math.sin(Renderer.time * 40) * 0.03 * progress;
      } else if (state === 'spiral') {
        frame = FRAME_ARGS[2];
        rotation = Math.sin(enemy.t * 9) * 0.07;
      }
      if (alpha < 1) ctx.globalAlpha = alpha;
      drawBody(ctx, enemy, 'enemy:shade', frame, scaleX, scaleY, rotation);
      if (state !== 'fade') drawMotes(ctx, enemy, 11, 44);
      ctx.globalAlpha = 1;
    },
    drawDecal(ctx, enemy) {
      drawEliteRing(ctx, enemy, HOLLOW.accent);
    },
    drawOver(ctx, enemy) {
      drawStun(ctx, enemy, 42);
      drawEliteMark(ctx, enemy, 'hollow', 46);
      const state = enemy.state,
        frame = reel(enemy) > 0.3 ? 3 : state === 'cast' ? 1 : state === 'spiral' ? 2 : 0;
      if (frame !== 3) {
        drawSparks(
          ctx,
          enemy,
          EYES[frame * 2],
          EYES[frame * 2 + 1],
          2.9,
          frame > 0,
          1,
          state === 'fade' ? Math.max(0, 1 - enemy.t / FADE) * 0.9 : 0.9,
        );
      }
      if (state === 'cast') drawWindup(ctx, enemy, enemy.t / CAST);
    },
    onDeath(enemy) {
      fx('en_gloam_fade', enemy.x, enemy.y);
      fx('en_wisp_burst', enemy.x, enemy.y);
      fx('en_bone', enemy.x, enemy.y - 18);
    },
  }),
);
