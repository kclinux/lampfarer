// The events bus (ARCHITECTURE 3.2): modules announce what happened by name, and listeners anywhere react, so the parts
// of the game stay independent of each other. DOM-free. Only the names in EVENT_NAMES (and 'pz:<type>') may be emitted.
import { Log, messageOf } from './errors.js';

/** @typedef {import('../game/entities.js').Entity} Entity */
/** @typedef {import('../game/projectiles.js').Projectile} Projectile */
/**
 * The payload of each event, by name (ARCHITECTURE 3.2), and of the puzzle events 'pz:<type>' (the puzzle-core event,
 * 3.15). A payload an emitter reuses has the type of that reused object: its entity or projectile is null only
 * between emits.
 * @typedef {{
 *   'boot:ready': Record<string, never>, 'scene:change': { from: string, to: string },
 *   'play:mode': { mode: string, previous: string },
 *   'room:enter': { roomId: string, from: string, spawn: string, first: boolean },
 *   'room:leave': { roomId: string, to: string }, 'room:cleared': { roomId: string },
 *   'room:solved': { roomId: string }, 'room:reset': { roomId: string },
 *   'hero:hurt': { amount: number, kind: string, src: Entity | null, hp: number },
 *   'hero:heal': { amount: number, hp: number }, 'hero:dead': { roomId: string, src: Entity | null },
 *   'hero:respawn': { roomId: string },
 *   'hero:shoot': { x: number, y: number, angle: number, heroClass: string, blaze: boolean },
 *   'hero:skill': { id: string }, 'hero:dash': { x: number, y: number, dx: number, dy: number, blink: boolean },
 *   'hero:secondwind': Record<string, never>, 'hero:xp': { amount: number, total: number },
 *   'hero:levelup': { level: number }, 'hero:attr': { attribute: string, value: number }, 'hero:talent': { id: string
 *   }, 'enemy:spawn': { entity: Entity | null },
 *   'enemy:hurt': { entity: Entity | null, amount: number, critical: boolean, kind: string },
 *   'enemy:dead': { entity: Entity | null, kind: string, elite: boolean, x: number, y: number, roomId: string,
 *     by: string | null },
 *   'proj:hit': { projectile: Projectile | null, target: Entity | null, x: number, y: number },
 *   'proj:wall': { projectile: Projectile | null, x: number, y: number, normalX: number, normalY: number },
 *   'boss:intro': { kind: string }, 'boss:phase': { kind: string, phase: number },
 *   'boss:stagger': { kind: string, duration: number }, 'boss:dead': { kind: string },
 *   'res:gain': { id: string, amount: number, total: number, src: string },
 *   'res:spend': { id: string, amount: number, total: number },
 *   'item:relic': { id: string }, 'item:kindling': { id: string }, 'item:heart': { hearts: number },
 *   'gear:upgrade': { slot: string, level: number },
 *   'chest:open': { roomId: string, key: string, loot: import('../game/progress.js').Loot | null },
 *   'pot:break': { roomId: string, x: number, y: number },
 *   'node:break': { roomId: string, kind: string, x: number, y: number },
 *   'moth:found': { id: string, count: number }, 'tablet:read': { id: string }, 'waystone:use': { roomId: string },
 *   'waves:start': { roomId: string, total: number }, 'waves:wave': { roomId: string, wave: number, total: number },
 *   'waves:clear': { roomId: string },
 *   'ring:tier': { tier: number, won: boolean, reward?: Record<string, number> },
 *   'flag:set': { name: string },
 *   'quest:start': { id: string }, 'quest:step': { id: string, step: number }, 'quest:done': { id: string },
 *   'codex:unlock': { id: string },
 *   'dialogue:start': { id: string, npc: string | null },
 *   'dialogue:line': { id: string, index: number, speaker: string }, 'dialogue:end': { id: string },
 *   'cutscene:start': { id: string }, 'cutscene:end': { id: string, skipped: boolean },
 *   'ui:open': { id: string }, 'ui:close': { id: string },
 *   'options:change': { key: string, value: number | boolean | string },
 *   'save:done': { slot: number, kind: string }, 'save:fail': { slot: number, reason: string },
 *   'save:ok': { slot: number }
 * } & { [name: `pz:${string}`]: import('../world/puzzle-core.js').PuzzleEvent }} EventPayloads
 */
/** @typedef {keyof EventPayloads} EventName an event name: one of EVENT_NAMES, or 'pz:<type>' */
/**
 * A listener as the bus keeps it, called with the payload of the event it was added for. Written as a method, so that
 * the listener of any one event fits (methods are compared bivariantly, even under strictFunctionTypes); on() and
 * once() check each listener against its own event's payload.
 * @typedef {{ listener(payload: unknown): void }['listener']} Listener
 */

/** Every event name that may be emitted, besides the puzzle names 'pz:<type>'. A name outside it is logged as an error. */
export const EVENT_NAMES = Object.freeze([
  'boot:ready',
  'scene:change',
  'play:mode',
  'room:enter',
  'room:leave',
  'room:cleared',
  'room:solved',
  'room:reset',
  'hero:hurt',
  'hero:heal',
  'hero:dead',
  'hero:respawn',
  'hero:shoot',
  'hero:skill',
  'hero:dash',
  'hero:secondwind',
  'hero:xp',
  'hero:levelup',
  'hero:attr',
  'hero:talent',
  'enemy:spawn',
  'enemy:hurt',
  'enemy:dead',
  'proj:hit',
  'proj:wall',
  'boss:intro',
  'boss:phase',
  'boss:stagger',
  'boss:dead',
  'res:gain',
  'res:spend',
  'item:relic',
  'item:kindling',
  'item:heart',
  'gear:upgrade',
  'chest:open',
  'pot:break',
  'node:break',
  'moth:found',
  'tablet:read',
  'waystone:use',
  'waves:start',
  'waves:wave',
  'waves:clear',
  'ring:tier',
  'flag:set',
  'quest:start',
  'quest:step',
  'quest:done',
  'codex:unlock',
  'dialogue:start',
  'dialogue:line',
  'dialogue:end',
  'cutscene:start',
  'cutscene:end',
  'ui:open',
  'ui:close',
  'options:change',
  'save:done',
  'save:fail',
  'save:ok',
]);
const known = new Set(EVENT_NAMES);
/** @type {Map<string, Listener[]>} */
const lists = new Map();
/** @type {Map<string, number>} */
const emits = new Map(); // name -> times emitted since the page opened (tests read it)

/**
 * The listener list of an event, made empty the first time it is asked for.
 * @param {string} name the event name
 * @returns {Listener[]} the list, live
 */
function listOf(name) {
  let list = lists.get(name);
  if (!list) {
    list = [];
    lists.set(name, list);
  }
  return list;
}

/** The bus. A listener that throws is logged and does not stop the others. */
export const Events = {
  /**
   * Adds a listener.
   * @template {EventName} K
   * @param {K} name the event name
   * @param {(payload: EventPayloads[K]) => void} fn called with the payload of each emit
   * @returns {() => void} removes this listener
   */
  on(name, fn) {
    const list = listOf(name);
    list.push(fn);
    return function off() {
      const index = list.indexOf(fn);
      if (index >= 0) list.splice(index, 1);
    };
  },
  /**
   * Adds a listener that removes itself after the first emit.
   * @template {EventName} K
   * @param {K} name the event name
   * @param {(payload: EventPayloads[K]) => void} fn called with the payload of the next emit
   * @returns {() => void} removes the listener before it is called
   * @testSeam
   */
  once(name, fn) {
    const off = Events.on(name, function (payload) {
      off();
      fn(payload);
    });
    return off;
  },
  /**
   * Calls every listener of a name, in the order they were added. Listeners added during the emit wait for the next
   * one; a listener removed during it is still called this time.
   * @template {EventName} K
   * @param {K} name the event name, one of EVENT_NAMES or 'pz:<type>'
   * @param {EventPayloads[K]} payload passed to each listener
   */
  emit(name, payload) {
    // A puzzle event is 'pz:' followed by its type.
    if (!known.has(name) && !(name.length > 3 && name.startsWith('pz:'))) {
      Log.error('unknown event "' + name + '" (add it to EVENT_NAMES in src/core/events.js and report it)');
    }
    emits.set(name, (emits.get(name) || 0) + 1);
    const list = lists.get(name);
    if (!list || list.length === 0) return;
    if (list.length === 1) {
      call(list[0], payload, name);
      return;
    }
    const copy = list.slice(); // a listener may remove itself
    for (let i = 0; i < copy.length; i++) call(copy[i], payload, name);
  },
  /**
   * How many listeners a name has now (how often it was emitted is emitted()).
   * @param {string} name the event name
   * @returns {number} the listener count
   */
  count(name) {
    const list = lists.get(name);
    return list ? list.length : 0;
  },
  /**
   * How many times a name has been emitted since the page opened, heard or not. Tests read it.
   * @param {string} name the event name
   * @returns {number} the emit count
   */
  emitted(name) {
    return emits.get(name) || 0;
  },
  /**
   * For unit tests: forgets every listener and emit count. Does nothing unless this is a debug build.
   * @testSeam
   */
  _testReset() {
    if (DEBUG) {
      lists.clear();
      emits.clear();
    }
  },
};
/**
 * Calls one listener, so that one that throws is logged and the emit goes on.
 * @param {Listener} fn the listener
 * @param {unknown} payload what was emitted
 * @param {string} name the event name, for the log
 */
function call(fn, payload, name) {
  try {
    fn(payload);
  } catch (error) {
    Log.error('a listener of "' + name + '" threw: ' + messageOf(error), error);
  }
}
