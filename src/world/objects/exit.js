// exit. The view of an exit zone; the rule stays the kernel's (Objects.useExit: sealed rooms hold,
// `requires` shows its line). Drawn on the floor: faint chevrons pointing out of the room, so a way
// on reads at a glance without a door. While the room is sealed (waves, boss) a ward of stakes and a
// red band stands across it, lit so it reads in the dark; an exit whose `requires` flag is not set
// shows a knotted cord. Both are shapes as well as colors.
import { defineObject } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
import { Flags } from '../../game/flags.js';
import { TAU } from '../../core/mathx.js';
import { TILE, HALF, DIR_VEC, makeLight, sfx } from './_common.js';

/**
 * The room edge an exit stands on.
 * @param {import('../objects.js').WorldObject} exit the exit
 * @param {import('../room.js').Room} room its room
 * @returns {string} 'n', 'e', 's' or 'w'
 */
function edge(exit, room) {
  if (exit.tileX <= 0) return 'w';
  if (exit.tileX + exit.width >= room.width) return 'e';
  if (exit.tileY <= 0) return 'n';
  if (exit.tileY + exit.height >= room.height) return 's';
  return '';
}

/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ dir: string, sealK: number, chevron: string, band: string, bandFill: string, stake: string, cord: string, stakeLine: string, light: Light }} ExitData an exit's own state, in exit.data */
defineObject(
  'exit',
  /** @satisfies {import('../objects.js').ObjectDefinition<ExitData>} */ ({
    zone: true,
    init(exit, room) {
      const palette = Palette.region(room.region),
        stake = Paint.darken(palette.alternate, 0.35);
      exit.data = {
        dir: edge(exit, room),
        sealK: room.sealed ? 1 : 0,
        chevron: Paint.rgba(Paint.lighten(palette.light, 0.2), 0.32),
        band: Palette.ui.danger,
        bandFill: Paint.rgba(Palette.ui.danger, 0.33),
        stake,
        cord: Palette.ui.brassLight,
        stakeLine: Paint.outlineOf(stake),
        light: makeLight(Math.max(exit.width, exit.height) * TILE * 0.8, Palette.ui.danger, 0.55, 0.08),
      };
      exit.sortBias = -TILE;
    },
    update(exit, room, dt) {
      const data = exit.data,
        want = room.sealed ? 1 : 0;
      if (data.sealK !== want) {
        data.sealK = want > data.sealK ? Math.min(1, data.sealK + dt * 5) : Math.max(0, data.sealK - dt * 3);
      }
      exit.light = data.sealK > 0.05 ? data.light : null;
    },
    // One sound for the room, from its first exit.
    onRoomEvent(exit, room, name) {
      if ((name !== 'sealed' && name !== 'unsealed') || room.byType('exit')[0] !== exit) return;
      sfx(name === 'sealed' ? 'gate_close' : 'gate_open', exit);
    },
    drawDecal(ctx, exit) {
      const data = exit.data;
      if (!data.dir || data.sealK > 0.5) return;
      const vec = DIR_VEC[data.dir],
        x0 = exit.tileX * TILE,
        y0 = exit.tileY * TILE,
        phase = (Renderer.time * 0.6) % 1;
      ctx.strokeStyle = data.chevron;
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let j = 0; j < exit.height; j++) {
        for (let i = 0; i < exit.width; i++) {
          const cx = x0 + i * TILE + HALF + vec[0] * (phase - 0.5) * 10,
            cy = y0 + j * TILE + HALF + vec[1] * (phase - 0.5) * 10;
          // a chevron pointing along vec
          const perpendicularX = -vec[1],
            perpendicularY = vec[0];
          ctx.moveTo(cx - vec[0] * 5 + perpendicularX * 7, cy - vec[1] * 5 + perpendicularY * 7);
          ctx.lineTo(cx + vec[0] * 3, cy + vec[1] * 3);
          ctx.lineTo(cx - vec[0] * 5 - perpendicularX * 7, cy - vec[1] * 5 - perpendicularY * 7);
        }
      }
      ctx.stroke();
    },
    draw(ctx, exit) {
      const data = exit.data,
        x0 = exit.tileX * TILE,
        y0 = exit.tileY * TILE,
        width = exit.width * TILE,
        height = exit.height * TILE;
      if (data.sealK > 0) {
        const seal = data.sealK,
          horizontal = data.dir === 'n' || data.dir === 's' || (data.dir === '' && exit.width >= exit.height);
        ctx.globalAlpha = seal * (0.85 + 0.3 * Math.sin(Renderer.time * 4));
        ctx.fillStyle = data.bandFill;
        ctx.fillRect(x0, y0, width, height);
        ctx.globalAlpha = seal;
        // stakes across the opening, rising as the seal closes
        ctx.fillStyle = data.stake;
        ctx.strokeStyle = data.stakeLine;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const count = Math.max(2, Math.round((horizontal ? width : height) / 16));
        for (let i = 0; i < count; i++) {
          const fraction = (i + 0.5) / count,
            stakeHeight = 22 * seal;
          const stakeX = horizontal ? x0 + fraction * width : x0 + width / 2,
            stakeY = horizontal ? y0 + height / 2 + 8 : y0 + fraction * height + 8;
          ctx.moveTo(stakeX - 3, stakeY);
          ctx.lineTo(stakeX - 3, stakeY - stakeHeight + 5);
          ctx.lineTo(stakeX, stakeY - stakeHeight);
          ctx.lineTo(stakeX + 3, stakeY - stakeHeight + 5);
          ctx.lineTo(stakeX + 3, stakeY);
          ctx.closePath();
        }
        ctx.fill();
        ctx.stroke();
        ctx.globalAlpha = 1;
        return;
      }
      const required = exit.params.requires;
      if (typeof required === 'string' && required && !Flags.get(required)) {
        // a cord across the way, knotted in the middle
        const horizontal = data.dir === 'n' || data.dir === 's' || (data.dir === '' && exit.width >= exit.height);
        const cx = x0 + width / 2,
          cy = y0 + height / 2;
        ctx.strokeStyle = data.cord;
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (horizontal) {
          ctx.moveTo(x0 + 4, cy - 6);
          ctx.quadraticCurveTo(cx, cy + 2, x0 + width - 4, cy - 6);
        } else {
          ctx.moveTo(cx, y0 + 4);
          ctx.quadraticCurveTo(cx + 6, cy, cx, y0 + height - 4);
        }
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, horizontal ? cy - 2 : cy, 4, 0, TAU);
        ctx.fillStyle = data.cord;
        ctx.fill();
      }
    },
    drawGlow(ctx, exit) {
      const data = exit.data;
      if (data.sealK <= 0.05) return;
      Paint.glow(ctx, exit.x, exit.y, Math.max(exit.width, exit.height) * TILE * 0.9, data.band, 0.35 * data.sealK);
    },
  }),
);
