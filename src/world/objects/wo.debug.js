// World-objects debug helpers (debug builds only): __LF.extensions.wo. Read-only views of the room's objects
// for the e2e scenarios.
import { defineDebug } from '../../core/debug.js';
import { Play } from '../../game/play.js';
import { Objects } from '../objects.js';
import { Game } from '../../game/state.js';

/**
 * A world object as plain data for a scenario.
 * @param {import('../objects.js').WorldObject} worldObject the object
 * @returns {{ type: string, tileX: number, tileY: number, state: string, hidden: boolean, inside: boolean,
 *   solid: boolean, hits: number | null, phase: string | null }} what the scenarios read
 */
function view(worldObject) {
  const data = worldObject.data !== null && typeof worldObject.data === 'object' ? worldObject.data : null;
  return {
    type: worldObject.type,
    tileX: worldObject.tileX,
    tileY: worldObject.tileY,
    state: worldObject.state,
    hidden: !!worldObject.hidden,
    inside: !!worldObject.inside,
    solid: !!(worldObject.record && worldObject.record.type === 'static' && worldObject.record.solid),
    hits: data && 'hits' in data && typeof data.hits === 'number' ? data.hits : null,
    phase: data && 'phase' in data && typeof data.phase === 'string' ? data.phase : null,
  };
}

/** The helpers under __LF.extensions.wo. */
const helpers = {
  /**
   * The room's objects of a type, as plain data.
   * @param {string} [type] the type; every object when left out
   * @returns {ReturnType<typeof view>[]} the objects
   */
  objects(type) {
    const room = Play.room;
    if (!room) return [];
    const out = [];
    for (let i = 0; i < room.objects.length; i++) {
      if (!type || room.objects[i].type === type) out.push(view(room.objects[i]));
    }
    return out;
  },
  // The object E would use now -> its view, or null.
  focus() {
    return Objects.focus ? view(Objects.focus) : null;
  },
  // The Waystones woken and the moths caught.
  progress() {
    return { waystones: Array.from(Game.waystones), moths: Array.from(Game.moths), respawn: Game.respawn.room };
  },
};
/** @typedef {typeof helpers} ObjectsDebug The world objects' views, __LF.extensions.wo (DebugGroups) */

defineDebug('wo', helpers);
