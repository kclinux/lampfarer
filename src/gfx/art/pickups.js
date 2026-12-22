// Pickup sprites. ARCHITECTURE 3.7: `pickup:<kind>` for every kind Pickups.spawn takes
// (glim, resin, glass, ore, core, health, key), and the two a chest can hold besides (heart, moth).
// No args. 24 x 24, anchor in the middle. They are the icons' own painters at world size, so a
// thing on the floor and its count in the HUD are plainly the same thing.
import { defineSprite } from '../../core/registry.js';
import { Paint } from '../paint.js';
import { Bits } from './_bits.js';

/**
 * Every pickup kind this file defines a sprite for (sprite ids are `pickup:<kind>`).
 */
export const PICKUP_KINDS = Object.freeze(['glim', 'resin', 'glass', 'ore', 'core', 'health', 'key', 'heart', 'moth']);
/** @type {Record<string, number>} a kind's size, where it is not 0.66 */
const SIZE = { glim: 0.56, health: 0.62, heart: 0.7, moth: 0.7 };

for (const kind of PICKUP_KINDS) {
  defineSprite('pickup:' + kind, {
    width: 24,
    height: 24,
    anchorX: 12,
    anchorY: 12,
    paint(ctx, width, height, args, rng) {
      Bits[kind](ctx, 12, 12, SIZE[kind] || 0.66);
      Paint.grain(ctx, 0, 0, width, height, rng, 0.5);
    },
  });
}
