// The setup the UI unit tests share: the game's modules loaded as a `--content kernel,ui` build loads them, plus
// the strings, with no browser. The drawing context records nothing and measures every character 9 px wide; storage
// is a Map; input is the virtual pad of the debug API. One sample room, zz_ui_first, and the title and play scenes
// are defined. Each test file imports what it uses from here; node --test runs every file in its own process, so
// each file gets this setup fresh.
import assert from 'node:assert/strict';

/** @typedef {import('../../src/ui/widgets.js').WidgetRecord} WidgetRecord */
/** @typedef {import('../../src/ui/widgets.js').WidgetOptions} WidgetOptions */
/**
 * What a screen's enter, layout, back and exit are given: the open screen (src/ui/ui.js, ARCHITECTURE 3.19), with
 * the members the test screens use. Each widget call declares one widget this step and returns its record.
 * @typedef {object} ScreenUi
 * @property {string} id the screen's id
 * @property {unknown} params what UI.open was given
 * @property {Record<string, unknown>} data the screen's own state, emptied on every open
 * @property {(id: string) => void} focus moves the focus to a widget
 * @property {(id: string) => void} edit starts typing into a text input
 * @property {(id: string) => WidgetRecord | null} item the record of a widget declared this step
 * @property {(id: string, x: number, y: number, text: string, style?: WidgetRecord['style']) => WidgetRecord} label a
 *   label
 * @property {(id: string, x: number, y: number, width: number, height: number, text: string, onPress: () => void,
 *   options?: WidgetOptions) => WidgetRecord} button a button
 * @property {(id: string, x: number, y: number, width: number, height: number, text: string, value: boolean,
 *   onChange: (value: boolean) => void) => WidgetRecord} toggle an on and off switch
 * @property {(id: string, x: number, y: number, width: number, height: number, text: string, value: number,
 *   min: number, max: number, step: number, onChange: (value: number) => void) => WidgetRecord} slider a slider
 * @property {(id: string, x: number, y: number, width: number, height: number, text: string, options: string[],
 *   index: number, onChange: (index: number) => void) => WidgetRecord} choice one of a few options
 * @property {(id: string, x: number, y: number, width: number, height: number, labels: string[], index: number,
 *   onChange: (index: number) => void) => WidgetRecord} tabs a row of tabs
 * @property {(id: string, x: number, y: number, width: number, height: number, rows: unknown[], index: number,
 *   onSelect: (index: number, chosen: boolean) => void, options?: WidgetOptions) => WidgetRecord} list a scrolling list
 * @property {(id: string, x: number, y: number, width: number, height: number, value: string, maxLen: number,
 *   characterPattern: RegExp | null, onChange: (value: string) => void) => WidgetRecord} textInput a text field
 * @property {(id: string, x: number, y: number, width: number, height: number, options?: WidgetOptions) => WidgetRecord} custom a widget the screen draws
 * @property {(ctx: CanvasRenderingContext2D) => void} drawWidgets draws this step's widgets with the skin
 */

/**
 * The drawing state the stand-in context keeps: what the code under test last set, read back as it was set.
 * @type {{ globalAlpha: number, lineWidth: number, [key: string | symbol]: unknown }}
 */
export const properties = { globalAlpha: 1, lineWidth: 1 };
/**
 * The stand-in 2D context: every property not in properties and every call gives the context back, so any chain of
 * calls works and draws nothing; measureText counts 9 px a character. It is not a context, on purpose: it is handed to
 * the code under test as one.
 * @type {CanvasRenderingContext2D}
 */
export const ctx = /** @type {CanvasRenderingContext2D} */ (
  /** @type {unknown} */ (
    new Proxy(function () {}, {
      get(target, key) {
        if (key in properties) return properties[key];
        if (key === 'measureText') return (/** @type {unknown} */ text) => ({ width: String(text).length * 9 });
        if (key === 'canvas') return null;
        return ctx;
      },
      set(target, key, value) {
        properties[key] = value;
        return true;
      },
      apply() {
        return ctx;
      },
    })
  )
);
// A stand-in with only what the code under test calls.
globalThis.document = /** @type {Document} */ (
  /** @type {unknown} */ ({
    createElement() {
      return {
        width: 0,
        height: 0,
        getContext() {
          return ctx;
        },
      };
    },
  })
);
/** What the stand-in localStorage holds, by key. */
export const stored = new Map();
globalThis.localStorage = /** @type {Storage} */ ({
  getItem: (key) => (stored.has(key) ? stored.get(key) : null),
  setItem: (key, value) => {
    stored.set(key, String(value));
  },
  removeItem: (key) => {
    stored.delete(key);
  },
  key: (index) => [...stored.keys()][index] ?? null,
  get length() {
    return stored.size;
  },
});

const { Registry: Registry, defineRoom } = await import('../../src/core/registry.js');
const { Log } = await import('../../src/core/errors.js');
const { Input } = await import('../../src/core/input.js');
const { Scenes } = await import('../../src/core/scenes.js');
const { Cue } = await import('../../src/core/cue.js');
const { Options } = await import('../../src/core/options.js');
const { Platform } = await import('../../src/core/platform/platform.js');
const { Game, State } = await import('../../src/game/state.js');
const { Play } = await import('../../src/game/play.js');
const { Save } = await import('../../src/game/save.js');
const { Hero } = await import('../../src/game/hero/hero.js');
const { Combat } = await import('../../src/game/combat.js');
const { CLASS_BASE } = await import('../../src/game/stats.js');
const { installSave } = await import('../../src/game/savewire.js');
const ui = await import('../../src/ui/ui.js');
const dialogue = await import('../../src/game/dialogue.js');
const cutsceneModule = await import('../../src/game/cutscene.js');
for (const file of ['kernel', 'gameplay', 'story', 'ui']) await import('../../src/story/strings/' + file + '.js');
/** The ids of the UI screens, each loaded from src/ui/screens/. */
export const SCREENS = [
  'title',
  'slots',
  'create',
  'options',
  'hud',
  'pause',
  'journal',
  'talent',
  'smith',
  'board',
  'waystone',
  'ring',
  'dialogue',
  'hint',
  'death',
  'saveinfo',
  'credits',
];
for (const id of SCREENS) await import('../../src/ui/screens/' + id + '.js');
const { UI } = ui;

Log.quiet = true;
Play.headless = true;
/** The virtual pad of the debug API, given to the platform as its input: tests press and tap through it. */
export const input = {
  actions: Object.create(null),
  taps: Object.create(null),
  move: null,
  aim: null,
  text: [],
  releaseAt: Object.create(null),
};
Platform.input.virtual = input;
const WALL = '#'.repeat(24);
const layout = [WALL];
for (let y = 1; y <= 12; y++) layout.push('#' + '.'.repeat(22) + '#');
layout.push(WALL);
defineRoom({
  id: 'zz_ui_first',
  name: 'First',
  region: 'hearthglade',
  w: 24,
  h: 14,
  layout,
  objects: [],
  spawns: { default: [4, 6] },
  props: {},
  hints: ['Look up.', 'Look down.'],
  map: [0, 0],
  onEnter: null,
});
Platform.window.onHidden = () => {};
Platform.window.warnOnClose = () => {};
installSave();
ui.install();
dialogue.install();
cutsceneModule.install();
Scenes.define('title', {
  enter() {
    Input.setContext('menu');
    Cue.screen('title');
  },
});
Scenes.define('play', {});
/**
 * One step of the game: a play step in the play scene, else one step of the screens.
 * @param {string} [tap] a virtual action tapped for this step
 */
export function step(tap) {
  if (tap) input.taps[tap] = true;
  if (Scenes.current === 'play') Play.step();
  else {
    Input.poll();
    Cue.run('ui.step');
    Input.endStep();
  }
}
/**
 * A widget of the screens as they stand: its snapshot, or a failed test when no such widget is up.
 * @param {string} id the widget's id
 * @returns {ReturnType<typeof UI.snapshot>['widgets'][number]} its snapshot
 */
export const widget = (id) => {
  const found = UI.snapshot().widgets.find((item) => item.id === id);
  assert.ok(found, 'the widget ' + id + ' is up');
  return found;
};
/**
 * The ids of the widgets that are up.
 * @returns {string[]} the ids, in the screens' order
 */
export const ids = () => UI.snapshot().widgets.map((item) => item.id);
/**
 * The errors logged so far, warnings left out.
 * @returns {string[]} their messages
 */
export const errors = () => Log.errors.filter((error) => error.type !== 'log.warn').map((error) => error.msg);

export { Registry, Log, Scenes, Options, Platform, Game, State, Play, Save, Hero, Combat, CLASS_BASE, UI };
