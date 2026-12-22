// Boss art helpers (debug build only): __LF.extensions.boart. Read-only views of a fight for screenshot scripts, and a
// way to stand the hero beside a boss for a size check. Nothing here is used by a test.
import { defineDebug } from '../../core/debug.js';
import { Boss } from '../boss.js';
import { Hero } from '../hero/hero.js';
import { Entities } from '../entities.js';

/**
 * @typedef {(ctx: CanvasRenderingContext2D, entity: import('../entities.js').Entity, alpha: number) => void} DrawHook
 */
/**
 * An attack slot as slots() reports it.
 * @typedef {{ tag: string, elapsed: number, warn: number, fired: boolean, live: number, angle: number, x: number,
 *   y: number, shapeFirst: number, shapeSecond: number }} SlotView
 */

/** The helpers under __LF.extensions.boart. */
const helpers = {
  /**
   * The attack slots that are warning or live.
   * @returns {SlotView[]} one record per slot
   */
  slots() {
    const fight = Boss.active;
    /** @type {SlotView[]} */
    const out = [];
    if (!fight || !fight.entity.data || !fight.entity.data.atk) return out;
    const list = fight.entity.data.atk;
    for (let i = 0; i < list.length; i++) {
      const slot = list[i];
      if (slot.on) {
        out.push({
          tag: slot.tag,
          elapsed: +slot.t.toFixed(3),
          warn: slot.warn,
          fired: slot.fired,
          live: slot.live,
          angle: slot.a,
          x: Math.round(slot.x),
          y: Math.round(slot.y),
          shapeFirst: Math.round(slot.p1),
          shapeSecond: Math.round(slot.p2),
        });
      }
    }
    return out;
  },
  /**
   * Stands the boss at a point. For composing a shot only.
   * @param {number} x world x
   * @param {number} y world y
   * @returns {boolean} false when no boss is active
   */
  place(x, y) {
    const fight = Boss.active;
    if (!fight) return false;
    const boss = fight.entity;
    boss.x = x;
    boss.y = y;
    boss.px = x;
    boss.py = y;
    return true;
  },
  /**
   * Stands the hero at a point. For composing a shot only.
   * @param {number} x world x
   * @param {number} y world y
   * @returns {boolean} false before the hero is made
   */
  hero(x, y) {
    const hero = Hero.e;
    if (!hero) return false;
    hero.x = x;
    hero.y = y;
    hero.px = x;
    hero.py = y;
    hero.vx = 0;
    hero.vy = 0;
    return true;
  },
  /**
   * The art's own eased pose values (numbers only).
   * @returns {Record<string, number>} each by name, to 3 places
   */
  art() {
    const fight = Boss.active;
    /** @type {Record<string, number>} */
    const out = {};
    // The art keeps its own state on the boss's data: a record of numbers and a few arrays.
    const art =
      fight && fight.entity.data
        ? /** @type {Record<string, unknown> | undefined} */ (fight.entity.data.art)
        : undefined;
    if (!art) return out;
    for (const key of Object.keys(art)) if (typeof art[key] === 'number') out[key] = +art[key].toFixed(3);
    return out;
  },
  /**
   * A few drawing-related fields of the boss's own data, by name, with its stun, flash and position.
   * @param {string[]} names the fields
   * @returns {Record<string, unknown>} each field ('[object]' for an object), then stun, flash, x and y
   */
  data(names) {
    const fight = Boss.active;
    /** @type {Record<string, unknown>} */
    const out = {};
    if (!fight || !fight.entity.data) return out;
    // Read by name, as a record: each boss's data has its own fields (its typedef beside the boss).
    const data = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (fight.entity.data));
    for (const name of names) {
      const value = data[name];
      out[name] = value === null || typeof value !== 'object' ? value : '[object]';
    }
    out.stun = fight.entity.stun;
    out.flash = fight.entity.flash;
    out.x = fight.entity.x;
    out.y = fight.entity.y;
    return out;
  },
  /**
   * For a measuring script: puts a wrapper round each draw hook of the boss in the room and of its parts. The boss's
   * own definition is not touched: the entities get copies.
   * @param {(name: string, fn: DrawHook) => DrawHook} make given a hook's name ('part' for a part's draw) and the
   *   hook, returns the function to call instead
   * @returns {number} how many hooks were wrapped
   */
  wrap(make) {
    const fight = Boss.active;
    if (!fight || !fight.entity.def) return 0;
    let count = 0;
    const definition = Object.assign({}, fight.entity.def),
      names = /** @type {const} */ (['drawDecal', 'draw', 'drawGlow', 'drawOver']);
    for (const hook of names) {
      if (typeof definition[hook] === 'function') {
        definition[hook] = make(hook, definition[hook]);
        count++;
      }
    }
    fight.entity.def = definition;
    for (const enemy of Entities.enemies) {
      if (enemy.owner === fight.entity && enemy.def && typeof enemy.def.draw === 'function') {
        enemy.def = Object.assign({}, enemy.def, { draw: make('part', enemy.def.draw) });
        count++;
      }
    }
    return count;
  },
};
/** @typedef {typeof helpers} BossArtDebug The boss art's screenshot helpers, __LF.extensions.boart (DebugGroups) */

defineDebug('boart', helpers);
