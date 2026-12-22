// Kernel sample enemy (debug builds only): the shape of a defineEnemy file. It wanders, then walks at
// the hero, and every 2.5 s shows a line telegraph and fires one slow zz_kernel_bolt.
import { defineEnemy } from '../../core/registry.js';
import { Telegraph } from '../../gfx/telegraph.js';
import { Behavior } from '../ai.js';
import { TAU } from '../../core/mathx.js';

const SPEED = 60;
/** @typedef {{ aim: number }} DummyData the sample enemy's own state, in enemy.data */
defineEnemy(
  'zz_kernel_dummy',
  /** @satisfies {import('../entities.js').EntityDefinition<DummyData>} */ ({
    hp: 30,
    dmg: 10,
    speed: SPEED,
    r: 13,
    mass: 1,
    move: 'walk',
    contact: true,
    shadow: 12,
    light: null,
    init(enemy) {
      Behavior.setState(enemy, 'idle');
      enemy.data = { aim: 0 };
    },
    update(enemy, room, dt) {
      if (enemy.state === 'idle') {
        Behavior.wander(enemy, 30, dt);
        if (Behavior.sees(enemy, 320)) Behavior.setState(enemy, 'chase');
      } else if (enemy.state === 'chase') {
        if (Behavior.heroDistance(enemy) > 90) Behavior.chase(enemy, SPEED, dt);
        if (Behavior.cooldown(enemy, 'shot', 2.5) && Behavior.sees(enemy, 400)) {
          enemy.data.aim = Behavior.heroAngle(enemy);
          Telegraph.line(
            enemy.x,
            enemy.y,
            enemy.x + Math.cos(enemy.data.aim) * 240,
            enemy.y + Math.sin(enemy.data.aim) * 240,
            10,
            0.5,
          );
          Behavior.setState(enemy, 'windup');
        }
      } else if (enemy.state === 'windup' && enemy.t >= 0.5) {
        Behavior.fire(enemy, enemy.data.aim, { type: 'zz_kernel_bolt', speed: 220, range: 360, damage: 10 });
        Behavior.setState(enemy, 'chase');
      }
    },
    draw(ctx, enemy) {
      if (enemy.spawning > 0) ctx.globalAlpha = 0.4;
      ctx.fillStyle = enemy.flash > 0 ? '#ffffff' : enemy.state === 'windup' ? '#d98a5a' : '#8a9a6a';
      ctx.beginPath();
      ctx.arc(enemy.rx, enemy.ry, enemy.r, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    },
  }),
);
