// Kernel debug helper: __LF.extensions.kernel_ui. Used by tests/e2e/kernel.ui.mjs and kernel.story.mjs.
// Debug build only.
import { defineDebug } from '../../core/debug.js';
import { Scenes } from '../../core/scenes.js';
import { Events } from '../../core/events.js';
import { Input } from '../../core/input.js';
import { Renderer } from '../../gfx/renderer.js';
import { Camera } from '../../gfx/camera.js';
import { Entities } from '../../game/entities.js';
import { Dialogue } from '../../game/dialogue.js';
import { Cutscene } from '../../game/cutscene.js';
import { Flags } from '../../game/flags.js';
import { UI } from '../ui.js';
import { SAMPLE } from './zz_kernel_samples.js';

/** @type {string[]} what happened, in order: the events below, and each dialogue or cutscene that ended */
const log = [];
let wired = false;
/** Defines this helper's scene and starts the log, once. */
function wire() {
  if (wired) return;
  wired = true;
  // A scene of its own for the UI alone: the same two calls every scene makes.
  Scenes.define('zz_kernel_ui', {
    step() {
      Input.poll();
      UI.step();
      Input.endStep();
    },
    render() {
      Renderer.clear('#241c2e');
      UI.draw(Renderer.context);
    },
  });
  for (const name of /** @type {const} */ ([
    'ui:open',
    'ui:close',
    'dialogue:start',
    'dialogue:line',
    'dialogue:end',
    'cutscene:start',
    'cutscene:end',
  ])) {
    Events.on(name, function (/** @type {{ id: string, index?: number, skipped?: boolean }} */ payload) {
      log.push(
        name +
          ' ' +
          payload.id +
          (payload.index !== undefined ? ' ' + payload.index : '') +
          (payload.skipped ? ' skipped' : ''),
      );
    });
  }
}

/** The helpers under __LF.extensions.kernel_ui. */
const helpers = {
  /**
   * The sample menu on a scene with nothing else, its values as at the start.
   * @param {Record<string, unknown>} [params] the menu's params
   * @returns {boolean} what UI.open returns
   */
  menu(params) {
    wire();
    Scenes.go('zz_kernel_ui');
    Object.assign(SAMPLE, RESET);
    return UI.open('zz_kernel_menu', params);
  },
  wire() {
    wire();
    return true;
  },
  sample() {
    return Object.assign({}, SAMPLE);
  },
  ui() {
    return UI.snapshot();
  },
  /**
   * Opens a screen.
   * @param {string} id the screen id
   * @param {Record<string, unknown>} [params] its params
   * @returns {boolean} what UI.open returns
   */
  open(id, params) {
    return UI.open(id, params);
  },
  /**
   * Closes a screen.
   * @param {string | null} [id] the screen id; the top one when absent
   * @returns {boolean} what UI.close returns
   */
  close(id) {
    return UI.close(id);
  },
  /**
   * Acts on a widget of the top screen as the player would.
   * @param {string} id the widget id
   * @param {boolean | number | string} [value] the new value or index, as UI.activate takes it
   * @returns {boolean} what UI.activate returns
   */
  activate(id, value) {
    return UI.activate(id, value);
  },
  /**
   * Shows a toast.
   * @param {string} text the line
   * @param {Parameters<typeof UI.toast>[1]} [options] as UI.toast takes them
   */
  toast(text, options) {
    UI.toast(text, options);
  },
  /**
   * Shows or clears the banner.
   * @param {string | null} text the line, or null to clear it
   * @param {'warn' | 'info'} [kind] 'info' by default
   */
  banner(text, kind) {
    UI.banner(text, kind);
  },
  /**
   * Starts a dialogue; the log notes when it ends.
   * @param {string} id the dialogue id
   * @returns {boolean} what Dialogue.start returns
   */
  say(id) {
    return Dialogue.start(id, {
      onEnd() {
        log.push('said ' + id);
      },
    });
  },
  dialogue() {
    return Dialogue.snapshot();
  },
  advance() {
    Dialogue.advance();
  },
  /**
   * Picks a choice of the dialogue.
   * @param {number} index the choice's index
   */
  choose(index) {
    Dialogue.choose(index);
  },
  /**
   * Plays a cutscene; the log notes when it ends.
   * @param {string} id the cutscene id
   * @param {{ once?: boolean }} [options] once: as Cutscene.play takes it
   * @returns {boolean} what Cutscene.play returns
   */
  play(id, options) {
    return Cutscene.play(id, {
      onEnd() {
        log.push('played ' + id);
      },
      once: !!(options && options.once),
    });
  },
  skip() {
    Cutscene.skip();
  },
  cutscene() {
    return Cutscene.snapshot();
  },
  // What must be equal after watching and after skipping: flags, the actors left behind, the camera.
  after() {
    return {
      flags: Flags.get('zz_kernel_flag') + ' ' + Flags.get('zz_kernel_said'),
      actors: Cutscene.snapshot().actors,
      neutrals: Entities.neutrals.filter(function (neutral) {
        return !neutral.removed;
      }).length,
      zoom: Camera.zoom,
      camera: [Math.round(Camera.x), Math.round(Camera.y)],
    };
  },
  log() {
    return log.slice();
  },
};
/** @typedef {typeof helpers} KernelUiDebug The UI kernel's helpers, __LF.extensions.kernel_ui (DebugGroups) */

defineDebug('kernel_ui', helpers);
const RESET = Object.assign({}, SAMPLE);
