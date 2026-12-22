// Spitbloom (Thornwood): a rooted bloom that spits aimed seeds. Tell: the petals open and swell, the eye
// turns red and a line shows the aim for 0.5 s; then one seed (an elite spits three in a fan). DESIGN 7.
// Look: a pale flower on a thick stalk in a rosette of ground leaves; the flower's heart is one large eye
// that follows the hero. Three sprites: the rooted base, the head (0 calm, 1 flared: the tell, 2 spitting,
// 3 hurt), and the pupil, which slides the way it looks.
import { defineEnemy, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Telegraph } from '../../gfx/telegraph.js';
import { Renderer } from '../../gfx/renderer.js';
import { Behavior } from '../ai.js';
import { Rng } from '../../core/rng.js';
import { THORNWOOD, FRAME_ARGS, sfx, fx, drawEliteGlow, eliteTick } from './_kit.js';
import {
  creature,
  leaf,
  spike,
  bar,
  line,
  BODY,
  PART,
  DETAIL,
  PALE,
  INK,
  DANGER,
  drawBody,
  drawPart,
  drawWindup,
  drawStun,
  drawEliteMark,
  drawEliteRing,
  reel,
} from './_art.js';
import { TAU } from '../../core/mathx.js';
/** @typedef {import('./_kit.js').FrameArgs} FrameArgs */

const PETAL = Paint.mix(THORNWOOD.light, PALE, 0.62),
  PETAL2 = Paint.mix(THORNWOOD.light, PALE, 0.3),
  STEM = Paint.mix(THORNWOOD.light, THORNWOOD.midtone, 0.4);
const LEAF_COLOR = Paint.mix(THORNWOOD.light, THORNWOOD.midtone, 0.25),
  SEPAL = Paint.darken(THORNWOOD.midtone, 0.4),
  THORN = Paint.mix(THORNWOOD.light, PALE, 0.6),
  TIP = Paint.mix(DANGER, THORNWOOD.detail, 0.2),
  BULB = Paint.mix(THORNWOOD.detail, THORNWOOD.alternate, 0.35),
  THROAT = Paint.darken(THORNWOOD.dark, 0.1);
const SEED = { type: 'gp_seed', speed: 230, range: 400, damage: 12 };
const HEAD_Y = -22;
creature('enemy:spitter', 76, 52, 38, 34, 1, function (ctx) {
  leaf(ctx, -3, 5, Math.PI - 0.2, 20, 10, Paint.darken(LEAF_COLOR, 0.12), PART); // the rosette
  leaf(ctx, 3, 5, 0.2, 20, 10, Paint.darken(LEAF_COLOR, 0.12), PART);
  leaf(ctx, -2, 6, Math.PI - 0.95, 15, 9, LEAF_COLOR, PART);
  leaf(ctx, 2, 6, 0.95, 15, 9, LEAF_COLOR, PART);
  Paint.blob(ctx, 0, 6, 7, 4, Paint.darken(THORNWOOD.alternate, 0.3), DETAIL); // the root
  spike(ctx, -2, -3, Math.PI + 0.3, 6, 4, THORN, DETAIL, TIP); // thorns on the stalk
  spike(ctx, 2, -9, -0.3, 6, 4, THORN, DETAIL, TIP);
  bar(ctx, 0, 5, 0, -15, 6, STEM); // the stalk
});
//             petal len, wid, spread, droop   eye r   what the heart shows: 0 eye, 1 red eye, 2 open mouth, 3 shut
const HEAD = [
  [16, 11, 1, 0, 6.6, 0],
  [20, 12.5, 1.08, 0, 7.6, 1],
  [12.5, 10, 0.9, 0, 6.2, 2],
  [15, 10.5, 1, 0.35, 6.4, 3],
];
creature('enemy:spitter_head', 60, 60, 30, 30, 1, function (ctx, /** @type {FrameArgs} */ args) {
  const pose = HEAD[args.frame] || HEAD[0],
    count = 7;
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + ((i + 0.5) / count) * TAU;
    spike(ctx, Math.cos(angle) * 6, Math.sin(angle) * 6, angle, pose[0] * 0.78, 7, SEPAL, DETAIL, TIP);
  } // thorny sepals between the petals
  for (let i = 0; i < count; i++) {
    // petals, the lower ones first
    const petal = (i * 3) % count,
      angle = -Math.PI / 2 + (petal / count) * TAU * pose[2];
    const droop = pose[3] * Math.cos(angle);
    leaf(
      ctx,
      Math.cos(angle) * 5,
      Math.sin(angle) * 5,
      angle + (Math.cos(angle) > 0 ? droop : -droop),
      pose[0],
      pose[1],
      petal % 2 ? PETAL2 : PETAL,
      PART,
    );
  }
  Paint.blob(ctx, 0, 0, 10, 9.5, BULB, BODY); // the heart
  const throatRadius = pose[4];
  if (pose[5] === 2) {
    Paint.blob(ctx, 0, 0, throatRadius, throatRadius, THROAT, DETAIL);
    ctx.strokeStyle = Paint.lighten(BULB, 0.3);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, throatRadius - 2, 0, TAU);
    ctx.stroke();
  } else if (pose[5] === 3) line(ctx, INK, 2, [-5.5, -2.5, 1.5, 0.5, -5.5, 3.5]);
  else {
    const iris = pose[5] === 1 ? DANGER : THORNWOOD.accent;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(0, 0, throatRadius + 1.1, 0, TAU);
    ctx.fill();
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.arc(0, 0, throatRadius, 0, TAU);
    ctx.fill();
    ctx.fillStyle = Paint.darken(iris, 0.25);
    ctx.beginPath();
    ctx.arc(0.8, 1, throatRadius * 0.7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.arc(-0.4, -0.5, throatRadius * 0.62, 0, TAU);
    ctx.fill();
  }
});
defineSprite('enemy:spitter_pupil', {
  width: 12,
  height: 12,
  paint(ctx) {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(6, 6, 2.6, 3.6, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = Paint.lighten(THORNWOOD.accent, 0.85);
    ctx.beginPath();
    ctx.arc(4.9, 4.4, 1.1, 0, TAU);
    ctx.fill();
  },
});

/** @typedef {{ cd: number, aim: number, tele: number, _aura?: number }} SpitterData a spitter's own state, in enemy.data */
defineEnemy(
  'spitter',
  /** @satisfies {import('../entities.js').EntityDefinition<SpitterData>} */ ({
    hp: 34,
    dmg: 12,
    speed: 0,
    r: 15,
    mass: 99,
    move: 'fixed',
    contact: true,
    shadow: 16,
    light: null,
    init(enemy) {
      enemy.data = { cd: 0.9 + Rng.game.next() * 0.6, aim: 0, tele: 0 };
      Behavior.setState(enemy, 'idle');
    },
    update(enemy, room, dt) {
      const data = enemy.data;
      eliteTick(enemy, dt);
      if (enemy.state === 'idle') {
        Behavior.face(enemy, Behavior.heroAngle(enemy), 5, dt);
        data.cd -= dt;
        if (data.cd <= 0 && Behavior.sees(enemy, 400)) {
          data.aim = Behavior.lead(enemy, SEED.speed * 0.6);
          Telegraph.line(
            enemy.x,
            enemy.y,
            enemy.x + Math.cos(data.aim) * 300,
            enemy.y + Math.sin(data.aim) * 300,
            12,
            0.5,
          );
          Behavior.setState(enemy, 'windup');
        }
      } else if (enemy.state === 'windup') {
        enemy.facing = data.aim;
        if (enemy.t >= 0.5) {
          if (enemy.elite) Behavior.fan(enemy, data.aim, 3, 0.42, SEED);
          else Behavior.fire(enemy, data.aim, SEED);
          sfx('spitter_spit', enemy.x, enemy.y);
          fx('en_seed_pop', enemy.x + Math.cos(data.aim) * 14, enemy.y + Math.sin(data.aim) * 14, data.aim);
          data.cd = (enemy.elite ? 1.6 : 2.2) + Rng.game.next() * 0.6;
          Behavior.setState(enemy, 'recoil');
        }
      } else if (enemy.state === 'recoil' && enemy.t >= 0.3) Behavior.setState(enemy, 'idle');
    },
    draw(ctx, enemy) {
      const state = enemy.state,
        size = enemy.scale,
        faceX = Math.cos(enemy.facing),
        faceY = Math.sin(enemy.facing);
      drawBody(ctx, enemy, 'enemy:spitter', FRAME_ARGS[0], 1, 1, 0, true);
      let frame = FRAME_ARGS[0],
        scale = 1 + Math.sin(enemy.t * 2.4 + enemy.id) * 0.025,
        lean = 3,
        lookX = Math.sin(enemy.t * 1.7 + enemy.id) * 1.2,
        pupil = 1;
      if (reel(enemy) > 0.3) {
        frame = FRAME_ARGS[3];
        pupil = 0;
        lean = -2;
      } else if (state === 'windup') {
        const grow = Math.min(1, enemy.t / 0.5);
        frame = FRAME_ARGS[1];
        scale = 1 + 0.14 * grow;
        lean = 3 - 5 * grow;
        lookX = Math.sin(Renderer.time * 46) * 1.1 * grow;
        pupil = 1 - 0.35 * grow;
      } // it rears back
      else if (state === 'recoil') {
        const fade = Math.max(0, 1 - enemy.t / 0.3);
        frame = FRAME_ARGS[2];
        lean = 3 + 5 * fade;
        scale = 1 - 0.06 * fade;
        pupil = 0;
      } // and snaps forward
      const x = enemy.rx + (faceX * lean + lookX) * size,
        y = enemy.ry + (HEAD_Y + faceY * lean * 0.6) * size;
      drawPart(ctx, enemy, 'enemy:spitter_head', frame, x, y, faceX * 0.12, scale, scale);
      if (pupil > 0 && !(enemy.flash > 0)) {
        drawPart(
          ctx,
          enemy,
          'enemy:spitter_pupil',
          undefined,
          x + faceX * 3.2 * size * scale,
          y + faceY * 2.8 * size * scale,
          0,
          pupil,
          1,
        );
      }
    },
    drawDecal(ctx, enemy) {
      drawEliteRing(ctx, enemy, THORNWOOD.accent);
    },
    drawGlow(ctx, enemy) {
      drawEliteGlow(ctx, enemy, THORNWOOD.accent);
    },
    drawOver(ctx, enemy) {
      drawStun(ctx, enemy, 44);
      drawEliteMark(ctx, enemy, 'thornwood', 46);
      if (enemy.state === 'windup') drawWindup(ctx, enemy, enemy.t / 0.5);
    },
    onDeath(enemy) {
      fx('en_seed_pop', enemy.x, enemy.y - 20);
      fx('en_petal', enemy.x, enemy.y - 22);
      fx('en_crash', enemy.x, enemy.y);
    },
  }),
);
