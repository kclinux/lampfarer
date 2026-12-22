// Scenes (ARCHITECTURE 2.3): the top-level states of the game; src/main.js defines two, title and play (booting is a
// function that runs before them, not a scene). One is current; the loop steps and renders it, and a change calls the
// old scene's exit and the new one's enter.
import { Events } from './events.js';
import { Log } from './errors.js';

/** @typedef {Parameters<typeof Scenes.define>[1]} Scene */
/** @type {Map<string, Scene>} */
const scenes = new Map();
/** @type {Scene | null} */
let current = null;
let currentId = '';

/** The scene table and the current scene. */
export const Scenes = {
  /**
   * Registers a scene; a second scene with the same id replaces the first.
   * @param {string} id the scene id
   * @param {{ enter?: (params: Record<string, unknown>) => void, exit?: () => void, step?: () => void,
   *   render?: (alpha: number) => void }} scene the scene's hooks, each optional
   */
  define(id, scene) {
    scenes.set(id, scene);
  },
  /**
   * Changes scene and emits 'scene:change'. An unknown id is logged and changes nothing.
   * @param {string} id the scene to go to
   * @param {Record<string, unknown>} [params] passed to its enter(); {} when absent
   */
  go(id, params) {
    const next = scenes.get(id);
    if (!next) {
      Log.error('unknown scene "' + id + '"');
      return;
    }
    const from = currentId;
    if (current && current.exit) current.exit();
    current = next;
    currentId = id;
    if (next.enter) next.enter(params || {});
    Events.emit('scene:change', { from, to: id });
  },
  /**
   * The current scene's id.
   * @returns {string} the id, or '' before the first go()
   */
  get current() {
    return currentId;
  },
  /** Steps the current scene once. */
  step() {
    if (current && current.step) current.step();
  },
  /**
   * Renders the current scene.
   * @param {number} alpha how far the time is between the last step and the next, 0..1
   */
  render(alpha) {
    if (current && current.render) current.render(alpha);
  },
};
