// Tiles. ARCHITECTURE 3.11, DESIGN 6.1. The tile ids and their tables come from puzzle-core,
// so the runtime and the solver read one source. This file adds the per-mode blocking tables.
import { Tile, TILE_NAMES, TILE_WALK, TILE_SHOT, TILE_BEAM } from './puzzle-core.js';

export { Tile, TILE_NAMES };

/**
 * A move mode's table: one byte per tile id, 1 when that tile blocks that way of moving.
 * @param {(id: number) => boolean} fn whether the tile with that id blocks
 * @returns {Uint8Array} the table
 */
function table(fn) {
  const bits = new Uint8Array(TILE_NAMES.length);
  for (let i = 0; i < bits.length; i++) bits[i] = fn(i) ? 1 : 0;
  return bits;
}
/**
 * Per move mode, a table by tile id: 1 when the tile blocks that mode.
 * @type {Readonly<Record<string, Uint8Array>>}
 */
export const BLOCKS = Object.freeze({
  walk: table((id) => !TILE_WALK[id]),
  fly: table((id) => id === Tile.VOID || id === Tile.WALL || id === Tile.PILLAR),
  shot: table((id) => !TILE_SHOT[id]),
  beam: table((id) => !TILE_BEAM[id]),
  ghost: table(() => false),
  fixed: table(() => true),
});
