// npc. A villager. Drawn with the `npc:<id>` sprite of src/gfx/art/villagers.js, cycling its standing
// idle (`{ frame: 0, idle }`: 0 rest, 1 breath, 2 sway, 3 blink) at 5 steps a second, each villager starting at
// its own step. A plain cloaked figure with a small bob if that sprite is not in the build. E talks:
// Dialogue.talk(id) picks the first of the villager's talk rules (src/story/dialogue/<id>.js, ARCHITECTURE
// 4.2) whose condition holds. Solid (puzzle-core's static record).
import { defineObject } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Sprites } from '../../gfx/sprites.js';
import { Renderer } from '../../gfx/renderer.js';
import { Dialogue } from '../../game/dialogue.js';
import { TAU } from '../../core/mathx.js';
import { frozenArgs } from './_common.js';

/**
 * The idle loop, the same list as NPC_IDLE in src/gfx/art/villagers.js (a unit test holds the two together). Written
 * here, not imported: that file is gfx content, and a build without gfx must not pull it in (the npc then draws its
 * plain figure).
 */
export const IDLE = Object.freeze([
  0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 3, 0, 0, 2, 2, 2, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 2, 2, 0, 0, 3, 0,
]);
/**
 * Idle steps a second.
 */
export const IDLE_RATE = 5;
/**
 * One frozen args object per idle frame, shared by every villager: the sprite cache hits by identity.
 */
export const IDLE_ARGS = Object.freeze([0, 1, 2, 3].map((idle) => frozenArgs('npc|' + idle, { frame: 0, idle })));
/**
 * The idle step a villager starts on. It is tileX * 7 + tileY * 13 rather than a smaller multiplier for tileY: with
 * tileX * 7 + tileY * 3, Maren (17,12) and Fenn (12,13) in hg_01 land on the same step (155 and 123, both 27 of 32) and
 * would breathe and blink together.
 * @param {number} tileX the villager's tile column
 * @param {number} tileY the villager's tile row
 * @returns {number} a step of IDLE
 */
export function idleStart(tileX, tileY) {
  return (tileX * 7 + tileY * 13) % IDLE.length;
}
/**
 * The idle frame a villager shows at a room time.
 * @param {number} time room time, seconds
 * @param {number} tileX the villager's tile column
 * @param {number} tileY the villager's tile row
 * @returns {number} 0 rest, 1 breath, 2 sway, 3 blink
 */
export function idleFrame(time, tileX, tileY) {
  return IDLE[(Math.floor(time * IDLE_RATE) + idleStart(tileX, tileY)) % IDLE.length];
}

/** @typedef {{ id: string, key: string, has: boolean, cloak: string, skin: string, line: string }} NpcData an npc's own state, in npc.data */
defineObject(
  'npc',
  /** @satisfies {import('../objects.js').ObjectDefinition<NpcData, import('../puzzle-core.js').StaticRecord>} */ ({
    init(npc) {
      const id = typeof npc.params.id === 'string' ? npc.params.id : '',
        cloak = Palette.region(npc.room.region).detail;
      npc.shadow = 11;
      npc.shadowY = 10;
      npc.data = {
        id,
        key: 'npc:' + id,
        has: Sprites.has('npc:' + id),
        cloak,
        skin: Palette.look.skin[1],
        line: Paint.outlineOf(cloak),
      };
    },
    draw(ctx, npc) {
      const data = npc.data;
      if (data.has) {
        Sprites.draw(
          ctx,
          Sprites.get(data.key, IDLE_ARGS[idleFrame(Renderer.time, npc.tileX, npc.tileY)]),
          npc.rx,
          npc.ry,
        );
        return;
      }
      const bob = Math.sin(Renderer.time * 2 + npc.tileX) > 0.6 ? -1 : 0;
      // plain figure: a bell of cloak and a round head
      ctx.beginPath();
      ctx.moveTo(npc.rx - 10, npc.ry + 10);
      ctx.quadraticCurveTo(npc.rx, npc.ry - 16, npc.rx + 10, npc.ry + 10);
      ctx.closePath();
      ctx.fillStyle = data.cloak;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = data.line;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(npc.rx, npc.ry - 10 + bob, 8, 0, TAU);
      ctx.fillStyle = data.skin;
      ctx.fill();
      ctx.stroke();
    },
    prompt(npc) {
      return npc.data.id ? 'obj.prompt.talk' : null;
    },
    interact(npc) {
      if (npc.data.id) Dialogue.talk(npc.data.id);
    },
  }),
);
