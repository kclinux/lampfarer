// Gloam-wisp (Thornwood): drifts toward the hero and bursts. Tell: when close it stops, swells and
// flickers for 0.7 s over a circle telegraph; then it bursts (16) and is gone. Shot first, it only
// pops. It flies over gaps.
// Look (the Gloam creature rule in _art.js): a soft dark curl of Gloam that carries one hard pale thing, a
// cracked bone mask with two eye-sparks; a thin lit edge on its upper left; dark motes drift off it. No glow.
// Frames: 0 drift, 1 armed (swollen, the mask split, the sparks red), 2 hurt.
import { defineEnemy } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Telegraph } from '../../gfx/telegraph.js';
import { Camera } from '../../gfx/camera.js';
import { Renderer } from '../../gfx/renderer.js';
import { Behavior } from '../ai.js';
import { Combat } from '../combat.js';
import { Rng } from '../../core/rng.js';
import { HOLLOW, FRAME_ARGS, sfx, fx, eliteTick } from './_kit.js';
import {
  creature,
  gloamMass,
  gloamFray,
  sparkDot,
  line,
  PART,
  INK,
  DANGER,
  BONE,
  GLOAM,
  drawBody,
  drawStun,
  drawMotes,
  drawSparks,
  drawEliteMark,
  drawEliteRing,
  reel,
} from './_art.js';
import { TAU } from '../../core/mathx.js';

creature('enemy:wisp', 60, 72, 30, 40, 0.5, function (ctx, args, rng) {
  const big = args.frame === 1 ? 1.5 : 0,
    hurt = args.frame === 2;
  gloamFray(ctx, -1, 6, 17, 15, 4, rng, -3); // the tail, trailing back
  gloamMass(ctx, [-7, -15, 6, 7.5, 4, -17, 5, 6, 0, -4, 13.5 + big, 13.5 + big, -3, 6, 9, 6]); // the curl
  // the mask: a pale shield with a pointed chin
  Paint.poly(ctx, [-6, -13, 3.5, -16, 12, -12, 12.5, -3, 8, 4.5, 3, 7, -4, 1.5], BONE, PART);
  line(ctx, Paint.outlineOf(BONE), 1.2, args.frame === 1 ? [4, -15, 2.5, -9, 5, -4, 3, 6] : [4, -15, 3, -11, 4.5, -9]); // its crack
  if (hurt) {
    line(ctx, INK, 1.6, [-1, -7, 2, -5.5, -1, -4]);
    line(ctx, INK, 1.6, [9.5, -7, 6.5, -5.5, 9.5, -4]);
  } else {
    ctx.fillStyle = Paint.darken(GLOAM, 0.2);
    ctx.beginPath();
    ctx.ellipse(0.8, -5.5, 2.5, 3.2, 0.25, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(7.4, -5.5, 2.2, 3, -0.25, 0, TAU);
    ctx.fill();
    sparkDot(ctx, 0.8, -5.2, 1.3, args.frame === 1 ? DANGER : HOLLOW.accent);
    sparkDot(ctx, 7.4, -5.2, 1.2, args.frame === 1 ? DANGER : HOLLOW.accent);
  }
});

const BURST_RADIUS = 62,
  ARM = 0.7;
/** @type {import('../combat.js').HitInfo} */
const BURST = { kind: 'melee', src: null, knockback: 280, critical: false, status: null, silent: false };
/** @type {import('../combat.js').HitInfo} */
const QUIET = { kind: 'burst', src: null, silent: true, force: true };
const DAMAGE = 16;
const SPEED = 58;
/** @typedef {{ phase: number, burst?: boolean, _aura?: number }} WispData a wisp's own state, in enemy.data */
defineEnemy(
  'wisp',
  /** @satisfies {import('../entities.js').EntityDefinition<WispData>} */ ({
    hp: 18,
    dmg: DAMAGE,
    speed: SPEED,
    r: 11,
    mass: 0.6,
    move: 'fly',
    contact: false,
    shadow: 10,
    light: null,
    init(enemy) {
      enemy.data = { phase: Rng.game.next() * 6.28 };
      Behavior.setState(enemy, 'idle');
    },
    update(enemy, room, dt) {
      eliteTick(enemy, dt);
      enemy.z = 8 + Math.sin(enemy.data.phase + enemy.t * 3) * 3;
      if (enemy.state === 'idle') {
        Behavior.wander(enemy, 20, dt);
        if (Behavior.sees(enemy, 360)) Behavior.setState(enemy, 'drift');
      } else if (enemy.state === 'drift') {
        const angle = Behavior.heroAngle(enemy) + Math.sin(enemy.t * 2.2 + enemy.data.phase) * 0.7;
        Behavior.dashTo(enemy, angle, SPEED * (enemy.elite ? 1.25 : 1), dt);
        if (Behavior.heroDistance(enemy) < BURST_RADIUS - 6) {
          Telegraph.circle(enemy.x, enemy.y, BURST_RADIUS, ARM);
          Behavior.setState(enemy, 'arm');
        }
      } else if (enemy.state === 'arm' && enemy.t >= ARM) {
        BURST.src = enemy;
        Combat.hitArea(enemy.x, enemy.y, BURST_RADIUS, DAMAGE, BURST, 'hero');
        fx('en_wisp_burst', enemy.x, enemy.y);
        sfx('wisp_burst', enemy.x, enemy.y);
        Camera.shake(0.2);
        enemy.data.burst = true;
        Combat.kill(enemy, QUIET);
      }
    },
    draw(ctx, enemy) {
      let frame = FRAME_ARGS[0],
        scale = 1 + Math.sin(enemy.t * 2.2 + enemy.data.phase) * 0.03,
        rotation = Math.sin(enemy.t * 2.2 + enemy.data.phase) * 0.07;
      if (enemy.state === 'arm') {
        frame = FRAME_ARGS[1];
        scale = 1 + 0.3 * Math.min(1, enemy.t / ARM) + Math.sin(Renderer.time * 40) * 0.05;
        rotation = Math.sin(Renderer.time * 34) * 0.05;
      } else if (reel(enemy) > 0.3) frame = FRAME_ARGS[2];
      drawBody(ctx, enemy, 'enemy:wisp', frame, scale, scale, rotation);
      drawMotes(ctx, enemy, 9, 28);
    },
    drawDecal(ctx, enemy) {
      drawEliteRing(ctx, enemy, HOLLOW.accent);
    },
    drawOver(ctx, enemy) {
      drawStun(ctx, enemy, 26);
      drawEliteMark(ctx, enemy, 'hollow', 30);
      const arm = enemy.state === 'arm';
      if (!(reel(enemy) > 0.3)) {
        drawSparks(ctx, enemy, 4.1, -5.2, 3.3, arm, arm ? 1 + 0.3 * Math.min(1, enemy.t / ARM) : 1, 0.9);
      }
    },
    onDeath(enemy) {
      if (!enemy.data.burst) fx('en_gloam_fade', enemy.x, enemy.y);
      fx('en_bone', enemy.x, enemy.y - 6);
    },
  }),
);
