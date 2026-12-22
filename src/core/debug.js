// The debug and test API, window.__LF (ARCHITECTURE 3.23). In the debug build only: src/main.js imports it through
// `lf:debug`, which the release build resolves to an empty module. Besides main.js only `*.debug.js` files import
// it (ARCHITECTURE 7.1, S16). Game-side parts (newGame, warp, state, bot) arrive through Debug.install(gameParts), so
// this file imports no game module.
import { Registry } from './registry.js';
import { Log } from './errors.js';
import { Clock } from './clock.js';
import { Loop } from './loop.js';
import { Events } from './events.js';
import { Scenes } from './scenes.js';
import { Input } from './input.js';
import { Platform } from './platform/platform.js';

/**
 * Each group of debug helpers by its name under __LF.extensions, typed by its own `*.debug.js` file, as
 * RegistryDefinitions types Registry.get. A group is there only when its content is in the build (`tools/build.mjs
 * --content`), so __LF.extensions is a Partial of this.
 * @typedef {object} DebugGroups
 * @property {import('../audio/sfx/zz_kernel_audio.debug.js').AudioDebug} audio the audio kernel's measuring tools
 * @property {import('../audio/tracks/zz_au_music.debug.js').MusicDebug} aumusic the fallback score's measuring tools
 * @property {import('../audio/sfx/au_lab.debug.js').SfxLabDebug} sfxlab the sound effects' measuring tools
 * @property {import('../game/bosses/bosses.debug.js').BossDebug} bo the boss fights' test helpers
 * @property {import('../game/bosses/art.debug.js').BossArtDebug} boart the boss art's screenshot helpers
 * @property {import('../game/enemies/art.debug.js').EnemyArtDebug} enart the enemy art's screenshot helpers
 * @property {import('../gfx/art/gx.debug.js').ArtDebug} gx the game art's drawing helpers
 * @property {import('../gfx/art/zz_kernel_gfx.debug.js').KernelGfxDebug} kernel_gfx the gfx kernel's self-test
 * @property {import('../gfx/panels/panels.debug.js').PanelsDebug} gx_panels the cutscene panels' helpers
 * @property {import('../ui/screens/zz_kernel_ui.debug.js').KernelUiDebug} kernel_ui the UI kernel's helpers
 * @property {import('../ui/screens/zz_ui_tools.debug.js').UiDebug} ui the UI's helpers
 * @property {import('../world/objects/wo.debug.js').ObjectsDebug} wo the world objects' views
 */

/** @type {Partial<DebugGroups>} */
const extensions = {};
/** @type {string[]} */
const debugDefinitions = [];

/**
 * Adds a group of debug helpers under __LF.extensions.<name>, from a `<name>.debug.js` file. The name is one of
 * DebugGroups, and the helpers have that group's type.
 * @template {keyof DebugGroups} K
 * @param {K} name the group name: 1 to 24 characters of a-z, 0-9 and _
 * @param {DebugGroups[K]} extension the helpers
 * @throws {Error} when the name is malformed or already used
 */
export function defineDebug(name, extension) {
  if (typeof name !== 'string' || !/^[a-z0-9_]{1,24}$/.test(name)) throw new Error('bad debug name: ' + String(name));
  if (Object.prototype.hasOwnProperty.call(extensions, name)) throw new Error('duplicate debug name "' + name + '"');
  extensions[name] = extension;
  debugDefinitions.push(name);
}

/**
 * A new injected device, with nothing held.
 * @returns {import('./platform/input-web.js').VirtualInput} the device
 */
function makeVirtual() {
  return {
    actions: Object.create(null),
    taps: Object.create(null),
    move: null,
    aim: null,
    text: [],
    releaseAt: Object.create(null),
  };
}

/** @typedef {import('../game/play.debug.js').GameDebugApi} GameDebugApi the game's commands (play.debug.js) */

/**
 * The game-side parts main.js passes to Debug.install (play.debug.js gameDebug). Each is optional: a build without
 * the game layer passes none.
 * @typedef {object} DebugGameParts
 * @property {GameDebugApi} [api] the game commands, copied onto __LF
 * @property {(state: DebugState) => void} [state] adds the game's fields to LF.state()
 * @property {() => void} [afterStep] checks after each manual step
 * @property {(timings: DebugTimings) => void} [timings] adds the game's counts to LF.timings()
 * @property {(worldX: number, worldY: number) => { x: number, y: number }} [worldToView] the camera's conversion, for aiming
 *   at a world point
 */

/**
 * What LF.state() shows: the scene, the clock and the input; then the game's fields (play.debug.js, GameView), which
 * only a build with the game layer adds, so each is optional.
 * @typedef {{ scene: string, frame: number, manual: boolean, input: { context: string, device: string } } &
 *   Partial<import('../game/play.debug.js').GameView>} DebugState
 */
/**
 * What LF.timings() shows: the loop's smoothed timings (milliseconds and frames a second); then the game's counts
 * (play.debug.js, GameTimings), which only a build with the game layer adds, so each is optional.
 * @typedef {{ fps: number, stepMs: number, renderMs: number } & Partial<import('../game/play.debug.js').GameTimings>}
 *   DebugTimings
 */
/**
 * The injected input device of the debug API (LF.input): actions pressed and held, the move axes, the aim, typed text.
 * @typedef {object} DebugInput
 * @property {(action: string, steps?: number) => void} press taps an action: held for a number of steps (2 when left
 *   out), then let go
 * @property {(action: string) => void} hold holds an action down until release()
 * @property {(action: string) => void} release lets go of an action
 * @property {(x: number, y: number) => void} move sets the move axes, -1 to 1; 0, 0 lets go of them
 * @property {(worldX: number, worldY: number) => void} aimAt aims at a world point, as the mouse would
 * @property {(dx: number, dy: number) => void} aimDir aims in a direction, as the stick would
 * @property {(text: string) => void} type types text, one character per entry
 * @property {() => void} clear lets go of everything
 */
/**
 * The part of the debug API that Debug.install builds itself, in every debug build.
 * @typedef {object} DebugCore
 * @property {string} build the build's version text (BUILD)
 * @property {boolean} ready true once the game has booted (boot:ready)
 * @property {{ type: string, msg: string, stack: string, frame: number }[]} errors everything that went wrong, in
 *   order (Log.errors)
 * @property {string[]} missing the fallbacks used, each '<type>:<id>' (Log.missingList)
 * @property {Partial<DebugGroups>} extensions the helper groups whose content is in the build
 * @property {(on: boolean) => void} manual turns manual stepping on or off
 * @property {(steps?: number, render?: boolean) => void} step runs steps by hand (1 when left out), and draws a frame
 *   after them when render is true
 * @property {(fn: (state: DebugState) => unknown, maxSteps?: number) => number} stepUntil steps until fn(state())
 *   passes (3600 steps at most when left out): the steps run, or -1 when it never did
 * @property {() => DebugState} state what the game shows now
 * @property {DebugInput} input the injected input device
 * @property {() => DebugTimings} timings the timings and the counts
 * @property {() => Record<string, string[]>} registry the ids of every registered type, by type
 * @property {() => string[]} storageKeys the keys in storage, sorted
 * @property {{ count: (name: string) => number, emitted: (name: string) => number }} events an event's listeners now,
 *   and its emits since the page opened
 */
/**
 * The debug and test API, window.__LF (ARCHITECTURE 3.23): what Debug.install builds, and the game commands it copies
 * in from gameParts.api, which only a build with the game layer has, so each of those is optional.
 * @typedef {DebugCore & Partial<GameDebugApi>} DebugApi
 */

/** Installs window.__LF. */
export const Debug = {
  /**
   * Builds the debug API, routes page errors and console warnings and errors into the log, and sets window.__LF.
   * The object it builds is typed DebugApi, so the written type is checked against the code.
   * @param {DebugGameParts} [gameParts] the game-side parts (api, afterStep and the like) that main.js passes in
   * @returns {DebugApi} the API object, also set as window.__LF
   */
  install(gameParts) {
    /** @type {DebugGameParts} */
    const game = gameParts || {};
    const virtual = makeVirtual();
    Platform.input.virtual = virtual;
    /** @type {DebugApi} */
    const LF = {
      build: BUILD,
      ready: false,
      errors: Log.errors,
      missing: Log.missingList,
      extensions,
      /**
       * Turns manual stepping on or off: while on, the game moves only through step().
       * @param {boolean} on true for manual stepping
       */
      manual(on) {
        Clock.setManual(!!on);
      },
      /**
       * Runs steps of the game by hand, letting go of each pressed action when its time is up.
       * @param {number} [steps] how many steps; 1 when left out
       * @param {boolean} [render] true: draws one frame after the steps
       */
      step(steps, render) {
        const count = steps === undefined ? 1 : steps | 0;
        for (let i = 0; i < count; i++) {
          for (const action in virtual.releaseAt) {
            if (virtual.releaseAt[action] <= Clock.frame) {
              delete virtual.actions[action];
              delete virtual.releaseAt[action];
            }
          }
          Loop.stepManual(1, false);
          if (game.afterStep) game.afterStep();
        }
        if (render) Loop.stepManual(0, true);
      },
      /**
       * Steps the game until a test on the state passes.
       * @param {(state: DebugState) => unknown} fn the test, given state() before each step
       * @param {number} [maxSteps] the most steps to run; 3600 when left out
       * @returns {number} the steps run before the test passed, or -1 when it never did
       */
      stepUntil(fn, maxSteps) {
        const max = maxSteps === undefined ? 3600 : maxSteps | 0;
        for (let i = 0; i < max; i++) {
          if (fn(LF.state())) return i;
          LF.step(1, false);
        }
        return fn(LF.state()) ? max : -1;
      },
      state() {
        /** @type {DebugState} */
        const snapshot = {
          scene: Scenes.current,
          frame: Clock.frame,
          manual: Clock.manual,
          input: { context: Input.context, device: Input.device },
        };
        if (game.state) game.state(snapshot);
        return snapshot;
      },
      input: {
        /**
         * Taps an action: held from now for a number of steps, then let go.
         * @param {string} action the action name
         * @param {number} [steps] how long it is held, in steps; 2 when left out
         */
        press(action, steps) {
          virtual.taps[action] = true;
          virtual.actions[action] = true;
          virtual.releaseAt[action] = Clock.frame + (steps === undefined ? 2 : steps | 0);
        },
        /**
         * Holds an action down until release().
         * @param {string} action the action name
         */
        hold(action) {
          virtual.actions[action] = true;
          delete virtual.releaseAt[action];
        },
        /**
         * Lets go of an action.
         * @param {string} action the action name
         */
        release(action) {
          delete virtual.actions[action];
          delete virtual.releaseAt[action];
        },
        /**
         * Sets the move axes; 0, 0 lets go of them.
         * @param {number} x the horizontal axis, -1 to 1
         * @param {number} y the vertical axis, -1 to 1
         */
        move(x, y) {
          virtual.move = x === 0 && y === 0 ? { x: 0, y: 0 } : { x: +x || 0, y: +y || 0 };
        },
        /**
         * Aims at a point of the world, as the mouse would.
         * @param {number} worldX the point's world x, px
         * @param {number} worldY the point's world y, px
         */
        aimAt(worldX, worldY) {
          const view = game.worldToView ? game.worldToView(worldX, worldY) : { x: worldX, y: worldY };
          virtual.aim = { mode: 'mouse', viewX: view.x, viewY: view.y, dx: 1, dy: 0 };
        },
        /**
         * Aims in a direction, as the stick would.
         * @param {number} dx the direction's x
         * @param {number} dy the direction's y
         */
        aimDir(dx, dy) {
          const len = Math.sqrt(dx * dx + dy * dy) || 1;
          virtual.aim = { mode: 'stick', viewX: 0, viewY: 0, dx: dx / len, dy: dy / len };
        },
        /**
         * Types text, one character per entry.
         * @param {string} text the text
         */
        type(text) {
          for (const character of String(text)) virtual.text.push(character);
        },
        clear() {
          virtual.actions = Object.create(null);
          virtual.taps = Object.create(null);
          virtual.releaseAt = Object.create(null);
          virtual.move = null;
          virtual.aim = null;
          virtual.text.length = 0;
        },
      },
      timings() {
        /** @type {DebugTimings} */
        const timings = {
          fps: Math.round(Loop.timings.fps),
          stepMs: Loop.timings.stepMs,
          renderMs: Loop.timings.renderMs,
        };
        if (game.timings) game.timings(timings);
        return timings;
      },
      registry() {
        /** @type {Record<string, string[]>} */
        const out = {};
        for (const type of Registry.types()) out[type] = Registry.ids(type);
        return out;
      },
      storageKeys() {
        return Platform.storage.keys();
      },
      events: {
        /**
         * The number of listeners an event has now.
         * @param {string} name the event name
         * @returns {number} the count
         */
        count(name) {
          return Events.count(name);
        },
        /**
         * How many times an event was emitted since the page opened.
         * @param {string} name the event name
         * @returns {number} the count
         */
        emitted(name) {
          return Events.emitted(name);
        },
      }, // listeners now; emits since the page opened
    };
    // Game-side API (present once the game layer is in the build): seed, newGame, warp, grant, bot, killAll, ...
    if (game.api) {
      /** @type {Record<string, unknown>} */
      const open = LF;
      /** @type {Readonly<Record<string, unknown>>} the game commands by name */
      const commands = game.api;
      for (const name of Object.keys(commands)) open[name] = commands[name];
    }

    // Everything that goes wrong lands in __LF.errors.
    window.addEventListener('error', function (event) {
      Log.push('error', event.message || 'error', event.error && event.error.stack);
    });
    window.addEventListener('unhandledrejection', function (event) {
      Log.push('rejection', String((event.reason && event.reason.message) || event.reason));
    });
    const consoleError = console.error,
      consoleWarn = console.warn;
    console.error = function (...args) {
      Log.push('console.error', args.join(' '));
      consoleError.apply(console, args);
    };
    console.warn = function (...args) {
      Log.push('console.warn', args.join(' '));
      consoleWarn.apply(console, args);
    };
    Log.quiet = true; // Log records; the wrapped console would record it twice

    Events.on('boot:ready', function () {
      LF.ready = true;
    });
    window.__LF = LF;
    return LF;
  },
  /**
   * The names of the helper groups, in the order they were defined.
   * @returns {string[]} a copy of the list
   * @testSeam
   */
  names() {
    return debugDefinitions.slice();
  },
};
