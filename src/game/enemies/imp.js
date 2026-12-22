// Cinder Imp (Cinderforge): hops about at range and lobs slag. Tell: it hunches over a cinder that glows in
// its hands for 0.45 s (eyes red), then lobs it; the landing circle shows for the whole 0.9 s flight.
// Elites lob two.
// Look: quick and bright. A small coral-red body under a head as big as the rest of it, long ears, two dark
// horns, a wide grin, and a thin tail with a live coal at its tip. Frames: 0 stand, 1 hop (in the air),
// 2 hunched over the cinder (the tell), 3 the throw, 4 hurt.
import { defineEnemy } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Camera } from '../../gfx/camera.js';
import { Renderer } from '../../gfx/renderer.js';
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
  after,
} from './_art.js';
import { TAU } from '../../core/mathx.js';
/** @typedef {import('./_kit.js').FrameArgs} FrameArgs */

const SKIN = Paint.mix(CINDERFORGE.accent, CINDERFORGE.light, 0.5),
  SKIN_SHADOW = Paint.darken(SKIN, 0.3),
  BELLY = Paint.mix(CINDERFORGE.light, PALE, 0.35);
const HORN = Paint.darken(CINDERFORGE.base, 0.25),
  COAL = Paint.lighten(CINDERFORGE.accent, 0.45);
const WIND = 0.45,
  FLIGHT = 0.9;
const ARC = { targetX: 0, targetY: 0, time: FLIGHT, radius: 36 };
/**
 * A cinder lands: slag and a little shake.
 * @param {import('../projectiles.js').Projectile} projectile the cinder
 * @param {number} x where it landed, x
 * @param {number} y where it landed, y
 */
function landed(projectile, x, y) {
  sfx('cinder_land', x, y);
  fx('en_slag', x, y);
  Camera.shake(0.08);
}
const LOB = { type: 'gp_cinder', speed: 0, range: 600, damage: 14, knockback: 140, arc: ARC, onEnd: landed };

//          body y   head x, y   feet: back x, y, front x, y   near hand x, y   far hand x, y   tail tip x, y   eyes  mouth  coal in hand
const POSE = [
  [1, 2, -13, -5, 10, 5, 10, 9, 1, -8, 2, -19, -6, 0, 0, 0],
  [-1, 2, -15, -7, 7, 3, 8, 11, -8, -10, -6, -17, -14, 0, 1, 0],
  [3, 5, -9, -6, 10, 6, 10, 10, 0, 6, 0, -18, -2, 1, 2, 1],
  [0, 4, -13, -7, 10, 7, 10, 15, -6, -7, 4, -19, -10, 1, 1, 0],
  [1, -1, -13, -4, 10, 6, 9, 10, -2, -10, -1, -17, 2, 2, 3, 0],
];
const HANDS = [9, 1, 11, -8, 8, 3, 15, -6, 9, 1]; // the near hand per frame (for the cinder's glow)
creature('enemy:imp', 64, 68, 32, 42, 0.5, function (ctx, /** @type {FrameArgs} */ args) {
  const pose = POSE[args.frame] || POSE[0],
    bodyY = pose[0],
    headX = pose[1],
    headY = pose[2];
  line(ctx, Paint.outlineOf(SKIN), 3.6, [-6, bodyY + 4, -13, bodyY + 5, pose[11], pose[12]]);
  line(ctx, SKIN_SHADOW, 1.8, [-6, bodyY + 4, -13, bodyY + 5, pose[11], pose[12]]); // the tail
  Paint.blob(ctx, pose[11], pose[12], 3, 3, COAL, { lineWidth: 1.3, shade: 0.15, highlight: 0.4 }); // the coal at its tip
  bar(ctx, -3, bodyY + 5, pose[3], pose[4], 2.6, SKIN_SHADOW);
  bar(ctx, 3, bodyY + 5, pose[5], pose[6], 2.6, SKIN_SHADOW); // legs
  Paint.blob(ctx, pose[3] + 1, pose[4] + 1, 3.6, 2.4, HORN, DETAIL);
  Paint.blob(ctx, pose[5] + 1, pose[6] + 1, 3.6, 2.4, HORN, DETAIL); // hooves
  bar(ctx, -4, bodyY - 2, pose[9], pose[10], 2.4, SKIN_SHADOW);
  Paint.blob(ctx, pose[9], pose[10], 2.6, 2.6, SKIN_SHADOW, DETAIL); // the far arm
  Paint.blob(ctx, 0, bodyY, 7.5, 8, SKIN, BODY); // the body
  Paint.blob(ctx, 1.5, bodyY + 1.5, 4.4, 5, BELLY, FLAT);
  spike(ctx, headX - 7, headY - 1, -2.75, 13, 7.5, SKIN, PART, null, 2); // ears, long and swept back
  spike(ctx, headX - 5, headY - 6, -2.2, 10, 5.5, HORN, PART, null, 2); // horns
  spike(ctx, headX + 4, headY - 8, -1.25, 9, 5, HORN, PART, null, -1.5);
  Paint.blob(ctx, headX, headY, 10.5, 9.5, SKIN, BODY); // the head
  const iris = pose[13] === 1 ? DANGER : PALE;
  eye(ctx, headX + 0.5, headY - 1.5, 2.8, iris, pose[13] === 2 ? 2 : pose[13]);
  eye(ctx, headX + 7.8, headY - 1.5, 2.3, iris, pose[13] === 2 ? 2 : pose[13]);
  const mouthX = headX + 5,
    mouthY = headY + 5;
  if (pose[14] === 1) {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY, 3.6, 2.8, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = PALE;
    ctx.fillRect(mouthX - 2.6, mouthY - 2.4, 5.2, 1.5);
  } else if (pose[14] === 2) {
    ctx.fillStyle = INK;
    ctx.fillRect(mouthX - 4.5, mouthY - 1.6, 9, 3.6);
    ctx.fillStyle = PALE;
    ctx.fillRect(mouthX - 3.6, mouthY - 0.8, 2, 2);
    ctx.fillRect(mouthX - 1, mouthY - 0.8, 2, 2);
    ctx.fillRect(mouthX + 1.6, mouthY - 0.8, 2, 2);
  } else if (pose[14] === 3) {
    line(ctx, INK, 1.4, [
      mouthX - 3,
      mouthY + 1,
      mouthX - 1,
      mouthY - 0.5,
      mouthX + 1,
      mouthY + 1,
      mouthX + 3,
      mouthY - 0.5,
    ]);
  } else {
    line(ctx, INK, 1.5, [mouthX - 4, mouthY - 0.6, mouthX, mouthY + 1.4, mouthX + 4, mouthY - 1]);
    ctx.fillStyle = PALE;
    ctx.fillRect(mouthX + 1.6, mouthY - 0.6, 1.5, 1.8);
  }
  bar(ctx, 4, bodyY - 2, pose[7], pose[8], 2.4, SKIN); // the near arm
  if (pose[15]) {
    Paint.blob(ctx, pose[7] + 0.5, pose[8] - 0.5, 4.2, 4.2, COAL, { lineWidth: 1.4, shade: 0.15, highlight: 0.45 }); // the cinder it is charging
  }
  Paint.blob(ctx, pose[7], pose[8] + (pose[15] ? 2.5 : 0), 2.8, 2.8, SKIN, DETAIL);
});

const SPEED = 90;
/** @typedef {{ cd: number, hop: number, _f?: number, _in?: number, _out?: number, _aura?: number }} ImpData an imp's own state, in enemy.data */
defineEnemy(
  'imp',
  /** @satisfies {import('../entities.js').EntityDefinition<ImpData>} */ ({
    hp: 30,
    dmg: 14,
    speed: SPEED,
    r: 11,
    mass: 0.8,
    move: 'walk',
    contact: false,
    shadow: 11,
    light: { r: 56, color: CINDERFORGE.accent, i: 0.4 },
    init(enemy) {
      enemy.data = { cd: 1 + Rng.game.next(), hop: 0 };
      Behavior.setState(enemy, 'idle');
    },
    update(enemy, room, dt) {
      const data = enemy.data,
        hero = Entities.hero;
      eliteTick(enemy, dt);
      data.hop += dt * 7;
      enemy.z = enemy.state === 'keep' ? Math.abs(Math.sin(data.hop)) * 6 : 0;
      if (enemy.state === 'idle') {
        Behavior.wander(enemy, 30, dt);
        if (Behavior.sees(enemy, 400)) Behavior.setState(enemy, 'keep');
      } else if (enemy.state === 'keep') {
        Behavior.keepRange(enemy, 140, 280, SPEED, dt);
        enemy.facing = Behavior.heroAngle(enemy); // backs off still facing the hero
        data.cd -= dt;
        if (data.cd <= 0 && hero && Behavior.sees(enemy, 340)) Behavior.setState(enemy, 'wind');
      } else if (enemy.state === 'wind') {
        enemy.vx = 0;
        enemy.vy = 0;
        enemy.facing = Behavior.heroAngle(enemy);
        if (enemy.t >= WIND) {
          sfx('imp_lob', enemy.x, enemy.y);
          const count = enemy.elite ? 2 : 1;
          for (let i = 0; i < count; i++) {
            const side = count > 1 ? (i ? 30 : -30) : 0,
              angle = enemy.facing + Math.PI / 2;
            ARC.targetX = hero ? hero.x + hero.vx * 0.3 + Math.cos(angle) * side : enemy.x;
            ARC.targetY = hero ? hero.y + hero.vy * 0.3 + Math.sin(angle) * side : enemy.y;
            Behavior.fire(enemy, enemy.facing, LOB);
          }
          data.cd = (enemy.elite ? 1.6 : 2.1) + Rng.game.next() * 0.7;
          Behavior.setState(enemy, 'keep');
        }
      }
    },
    draw(ctx, enemy) {
      const state = enemy.state,
        thrown = after(enemy, 'wind');
      let frame = FRAME_ARGS[0],
        scaleX = 1,
        scaleY = 1 + Math.sin(enemy.t * 4 + enemy.id) * 0.03,
        rotation = 0;
      if (reel(enemy) > 0.3) frame = FRAME_ARGS[4];
      else if (state === 'wind') {
        const progress = Math.min(1, enemy.t / WIND);
        frame = FRAME_ARGS[2];
        scaleX = 1 + 0.05 * progress;
        scaleY = 1 - 0.05 * progress;
        rotation = Math.sin(Renderer.time * 44) * 0.03 * progress;
      } else if (thrown >= 0 && thrown < 0.2) frame = FRAME_ARGS[3];
      else if (enemy.z > 1.5) {
        frame = FRAME_ARGS[1];
        scaleX = 0.96;
        scaleY = 1.05;
      } else if (state === 'keep') {
        scaleX = 1.08;
        scaleY = 0.92;
      } // the squash between hops
      enemy.data._f = frame.frame;
      drawBody(ctx, enemy, 'enemy:imp', frame, scaleX, scaleY, rotation);
    },
    drawDecal(ctx, enemy) {
      drawEliteRing(ctx, enemy, CINDERFORGE.accent);
    },
    drawGlow(ctx, enemy) {
      drawEliteGlow(ctx, enemy, CINDERFORGE.accent);
      if (enemy.spawning > 0) return;
      const flip = Math.cos(enemy.facing) >= 0 ? 1 : -1,
        scale = enemy.scale,
        offset = ((enemy.data._f || 0) | 0) * 2;
      if (enemy.state === 'wind') {
        Paint.glow(
          ctx,
          enemy.rx + flip * HANDS[offset] * scale,
          enemy.ry - enemy.z + HANDS[offset + 1] * scale,
          (12 + 12 * Math.min(1, enemy.t / WIND)) * scale,
          CINDERFORGE.accent,
          0.85,
        );
      }
    },
    drawOver(ctx, enemy) {
      drawStun(ctx, enemy, 26);
      drawEliteMark(ctx, enemy, 'cinderforge', 32);
      if (enemy.state === 'wind') drawWindup(ctx, enemy, enemy.t / WIND);
    },
    onDeath(enemy) {
      fx('en_slag', enemy.x, enemy.y - 6);
      fx('en_ash', enemy.x, enemy.y - 6, 0, 0.7);
    },
  }),
);
