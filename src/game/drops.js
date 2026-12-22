// Drops (ARCHITECTURE 3.14, 4.7): the experience an enemy gives and the roll of its ECONOMY.drops table, with the
// game's seeded random stream (Rng.game), so a run can be repeated.
import { Rng } from '../core/rng.js';
import { Log } from '../core/errors.js';
import { ECONOMY } from '../world/economy.js';
import { Pickups } from './pickups.js';
import { Progress } from './progress.js';
import { Hero } from './hero/hero.js';

const has = Object.prototype.hasOwnProperty;
/**
 * A drop table (ARCHITECTURE 4.7): a Glim range, a health mote's chance, and a material with its chance and count.
 * @typedef {{ glim?: number[], health?: number }
 *   & ({ material: string, materialChance: number, materialCount: number[] } | { material?: undefined })} DropTable
 */
/** @type {Readonly<Record<string, number>>} the experience of each kind, by kind */
const EXPERIENCE = ECONOMY.xp;
/** @type {Readonly<Record<string, DropTable>>} the drop tables, by enemy kind or table id */
const TABLES = ECONOMY.drops;
/**
 * A whole number in a range, from the game's random stream.
 * @param {number[]} pair the least and the most, both included
 * @returns {number} the number
 */
function between(pair) {
  return pair[0] + Rng.game.integer(pair[1] - pair[0] + 1);
}

/** Experience and loot from kills, pots and resource nodes. */
export const Drops = {
  /**
   * Pays for a dead enemy: its experience, then a roll of its drop table. Bosses give experience only (their reward
   * is in the boss definition).
   * @param {{ kind: string, elite: boolean, boss?: boolean, x: number, y: number }} enemy the enemy that died
   */
  enemy(enemy) {
    const experience = has.call(EXPERIENCE, enemy.kind) ? EXPERIENCE[enemy.kind] : 0;
    if (experience > 0) Progress.addXp(Math.round(experience * (enemy.elite ? ECONOMY.xp.eliteMultiplier : 1)));
    if (!enemy.boss && has.call(ECONOMY.drops, enemy.kind)) {
      Drops.roll(enemy.kind, enemy.x, enemy.y, enemy.elite ? ECONOMY.eliteDropMultiplier : 1, enemy.elite);
    }
  },
  /**
   * Rolls a drop table and scatters what it gives as pickups at a point. Glim comes in coins of 5, 2 and 1.
   * @param {string} tableId an enemy kind, 'pot', 'node_resin', 'node_glass', 'node_ore', ...
   * @param {number} x world x of the drop
   * @param {number} y world y of the drop
   * @param {number} [multiplier] multiplies the amounts (an elite's drop multiplier); 1 when missing
   * @param {boolean} [always] the material drops without its chance roll (elites)
   */
  roll(tableId, x, y, multiplier, always) {
    if (!has.call(ECONOMY.drops, tableId)) {
      Log.error('no drop table "' + tableId + '"');
      return;
    }
    const table = TABLES[tableId],
      scale = multiplier === undefined ? 1 : multiplier,
      stats = Hero.stats;
    if (table.glim) {
      let count = Math.round(between(table.glim) * (stats ? stats.glimMult : 1) * scale);
      while (count > 0) {
        const part = count > 12 ? 5 : count > 4 ? 2 : 1;
        Pickups.spawn('glim', x, y, part);
        count -= part;
      }
    }
    if (
      table.material &&
      (always || Rng.game.next() < Math.min(1, table.materialChance * (stats ? stats.dropMult : 1)))
    ) {
      const count = Math.round(between(table.materialCount) * scale);
      for (let i = 0; i < count; i++) Pickups.spawn(table.material, x, y, 1);
    }
    if (table.health && Rng.game.next() < table.health) Pickups.spawn('health', x, y, 1);
  },
};
