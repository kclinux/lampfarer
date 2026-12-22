// hazard. Spikes and fire jets (DESIGN 6.3). Active for `on` seconds every `period` seconds,
// shifted by `offset`, timed on the room's world clock. Hurts 15 while active (dash invulnerability
// passes through, as Combat.damage already respects). A ground telegraph covers every tile it will
// hit 0.5 s before it activates (ARCHITECTURE 3.9: hazards need at least 0.5 s), with `hazard_warn`.
// Spikes: a plate of holes; the points rise when it fires. Jet: a vent; its flame covers the vent and
// the 2 tiles in `dir`. Not solid. Hazards are not in puzzle-core and change no puzzle state.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Telegraph } from '../../gfx/telegraph.js';
import { Combat } from '../../game/combat.js';
import { Entities } from '../../game/entities.js';
import { TAU } from '../../core/mathx.js';
import { TILE, DIR_VEC, sfx, fx, frozenArgs, drawSprite, regionId, makeLight } from './_common.js';

/**
 * Seconds of warning before a hazard fires.
 */
export const WARN = 0.5;
/**
 * Damage a hazard deals to the hero.
 */
export const DAMAGE = 15;
const info = {
  kind: 'hazard',
  src: null,
  x: 0,
  y: 0,
  dx: 0,
  dy: 0,
  knockback: 0,
  critical: false,
  status: null,
  silent: false,
};
const telegraphOptions = { sfx: 'hazard_warn' };

/**
 * Phase of a hazard at room time t: 'warn' in the WARN seconds before it fires, 'on' while it is active.
 * @param {{ period?: number, on?: number, offset?: number }} params the hazard's params: period (default 2 s), on time
 *   (default 1 s) and offset
 * @param {number} time room time, seconds
 * @returns {string} 'on', 'warn' or 'off'
 */
export function phase(params, time) {
  const period = params.period !== undefined && params.period > 0 ? params.period : 2,
    onTime = params.on !== undefined && params.on > 0 ? Math.min(params.on, period) : 1,
    off = typeof params.offset === 'number' ? params.offset : 0;
  let phaseTime = (time - off) % period;
  if (phaseTime < 0) phaseTime += period;
  if (phaseTime < onTime) return 'on';
  if (phaseTime >= period - WARN) return 'warn';
  return 'off';
}

defineSprite(
  'obj:hazard',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, kind: string, dir: string }>} */ ({
    width: 40,
    height: 40,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        metal = Paint.mix(palette.alternate, palette.dark, 0.35);
      Paint.roundedRect(ctx, 3, 3, 34, 34, 4);
      ctx.fillStyle = metal;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = Paint.outlineOf(metal);
      ctx.stroke();
      if (args.kind === 'jet') {
        Paint.blob(ctx, 20, 20, 11, 11, Paint.darken(metal, 0.5), { shade: 0.1, highlight: 0 });
        for (let k = 0; k < 6; k++) {
          const angle = (k * TAU) / 6;
          ctx.fillStyle = Paint.lighten(metal, 0.2);
          ctx.fillRect(20 + Math.cos(angle) * 14 - 1.5, 20 + Math.sin(angle) * 14 - 1.5, 3, 3);
        }
        const vec = args.dir === 'n' ? [0, -1] : args.dir === 's' ? [0, 1] : args.dir === 'w' ? [-1, 0] : [1, 0];
        ctx.beginPath();
        ctx.moveTo(20 + vec[0] * 16, 20 + vec[1] * 16);
        ctx.lineTo(20 + vec[0] * 9 - vec[1] * 5, 20 + vec[1] * 9 + vec[0] * 5);
        ctx.lineTo(20 + vec[0] * 9 + vec[1] * 5, 20 + vec[1] * 9 - vec[0] * 5);
        ctx.closePath();
        ctx.fillStyle = Palette.ui.danger;
        ctx.fill();
      } else {
        for (let y = 0; y < 3; y++) {
          for (let x = 0; x < 3; x++) {
            ctx.beginPath();
            ctx.arc(10 + x * 10, 10 + y * 10, 2.6, 0, TAU);
            ctx.fillStyle = Paint.darken(metal, 0.6);
            ctx.fill();
          }
        }
      }
      Paint.grain(ctx, 3, 3, 34, 34, rng, 0.8);
    },
  }),
);

/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ kind: string, dir: string, tiles: number[], sprite: Readonly<{ region: string, kind: string, dir: string }>, phase: string, rise: number, telegraph: number, armed: boolean, jetColor: string, fire: Light }} HazardData a hazard's own state, in hazard.data */
defineObject(
  'hazard',
  /** @satisfies {import('../objects.js').ObjectDefinition<HazardData>} */ ({
    zone: false,
    init(hazard) {
      const kind = hazard.params.kind === 'jet' ? 'jet' : 'spikes',
        dir = typeof hazard.params.dir === 'string' && DIR_VEC[hazard.params.dir] ? hazard.params.dir : 'e';
      const tiles = [hazard.tileX, hazard.tileY];
      if (kind === 'jet') {
        const vec = DIR_VEC[dir];
        for (let k = 1; k <= 2; k++) tiles.push(hazard.tileX + vec[0] * k, hazard.tileY + vec[1] * k);
      }
      const palette = Palette.region(regionId(hazard)),
        jetColor = Paint.mix(Palette.ui.danger, palette.accent, 0.35);
      // armed: a hazard never fires before its first warning has been shown (a room entered mid-cycle)
      hazard.data = {
        kind,
        dir,
        tiles,
        sprite: frozenArgs('hz|' + regionId(hazard) + '|' + kind + '|' + dir, {
          region: regionId(hazard),
          kind,
          dir,
        }),
        phase: 'off',
        rise: 0,
        telegraph: 0,
        armed: false,
        jetColor,
        fire: makeLight(kind === 'jet' ? 120 : 50, kind === 'jet' ? jetColor : palette.light, 0.8, 0.2),
      };
      if (kind === 'jet') hazard.cullR = 3 * TILE;
    },
    update(hazard, room, dt) {
      const data = hazard.data;
      let current = phase(hazard.params, room.time);
      if (current === 'warn') data.armed = true;
      if (!data.armed && current === 'on') current = 'off';
      if (current !== data.phase) {
        if (current === 'warn') data.telegraph = Telegraph.tiles(data.tiles, WARN, telegraphOptions);
        else if (current === 'on') {
          sfx(data.kind === 'jet' ? 'jet_fire' : 'spikes_up', hazard);
          if (data.kind === 'jet') fx('flame_burst', hazard.x, hazard.y);
        }
        data.phase = current;
      }
      data.rise = current === 'on' ? Math.min(1, data.rise + dt * 14) : Math.max(0, data.rise - dt * 5);
      hazard.light = data.rise > 0.3 ? data.fire : null;
      if (current !== 'on') return;
      const hero = Entities.hero;
      if (!hero || hero.dead) return;
      const tileX = Math.floor(hero.x / TILE),
        tileY = Math.floor(hero.y / TILE);
      for (let i = 0; i < data.tiles.length; i += 2) {
        if (data.tiles[i] !== tileX || data.tiles[i + 1] !== tileY) continue;
        info.x = hero.x;
        info.y = hero.y;
        info.src = null;
        Combat.damage(hero, DAMAGE, info);
        break;
      }
    },
    drawDecal(ctx, hazard) {
      drawSprite(ctx, hazard.data.sprite, 'obj:hazard', hazard.rx, hazard.ry);
    },
    draw(ctx, hazard) {
      const data = hazard.data;
      if (data.kind !== 'spikes' || data.rise <= 0) return;
      const palette = Palette.region(hazard.room.region),
        spikeHeight = 10 * data.rise;
      ctx.fillStyle = palette.light;
      for (let y = 0; y < 3; y++) {
        for (let x = 0; x < 3; x++) {
          const spikeX = hazard.rx - 10 + x * 10,
            spikeY = hazard.ry - 10 + y * 10;
          ctx.beginPath();
          ctx.moveTo(spikeX - 3, spikeY);
          ctx.lineTo(spikeX, spikeY - spikeHeight);
          ctx.lineTo(spikeX + 3, spikeY);
          ctx.closePath();
          ctx.fill();
        }
      }
    },
    drawGlow(ctx, hazard) {
      const data = hazard.data;
      if (data.kind !== 'jet' || data.rise <= 0) return;
      const vec = DIR_VEC[data.dir];
      for (let k = 0; k <= 2; k++) {
        Paint.glow(
          ctx,
          hazard.rx + vec[0] * k * TILE,
          hazard.ry + vec[1] * k * TILE,
          34 * data.rise,
          data.jetColor,
          0.95 - k * 0.2,
        );
      }
    },
  }),
);
