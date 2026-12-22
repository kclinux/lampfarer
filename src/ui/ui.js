// UI kernel. ARCHITECTURE 3.19. The screen stack, focus, and navigation by keyboard, mouse,
// gamepad and from tests. Screens are content: defineScreen(id, {...}) in src/ui/screens/.
//
// Everything that changes state happens in UI.step(), in the fixed step, so menus can be driven
// headless. UI.draw(g) only paints. The scene that owns the frame calls both (see the end of this file).
//
// Which screens are live: from the top of the stack down to the first modal screen, inclusive. Those
// run layout() and update() every step and take the pointer. Keys and the gamepad go to that modal
// screen only. Screens underneath keep their last widgets and are still drawn.
import { VIEW_WIDTH, VIEW_HEIGHT, FIXED_STEP } from '../core/const.js';
import { Registry } from '../core/registry.js';
import { Events } from '../core/events.js';
import { Input } from '../core/input.js';
import { Log, messageOf } from '../core/errors.js';
import { Cue } from '../core/cue.js';
import { translate } from '../core/strings.js';
import { clamp } from '../core/mathx.js';
import { TextDraw } from '../gfx/text.js';
import { Palette } from '../gfx/palette.js';
import { Sfx } from '../audio/sfx.js';
import { State } from '../game/state.js';
import { Play } from '../game/play.js';
import { Widgets, drawWidget, sliderX, sliderWidth } from './widgets.js';

/** @typedef {import('./widgets.js').WidgetRecord} WidgetRecord */
/** @typedef {import('./widgets.js').WidgetOptions} WidgetOptions */
/** @typedef {import('../gfx/text.js').TextStyle} TextStyle */
/**
 * A screen (ARCHITECTURE 3.19), as defineScreen registers it. D is what the screen keeps in ui.data (its enter() and
 * layout() fill it; UI.open empties it), and P the params UI.open hands it. modal: input does not reach the screens
 * below it or the game; pause: the play mode is 'menu' while it is open; dim: how much to darken what is underneath,
 * 0 to 1. The hooks: enter when it opens, exit when it closes, layout every step while it is live (it declares the
 * widgets), update after the input in that step, draw to paint it (the widgets by default), back for the cancel
 * action (UI.close() by default). The hooks are methods, so a screen with its own D and P still is a ScreenDefinition
 * (methods are compared bivariantly, even under strictFunctionTypes); the kernel hands each screen its own ui.
 * @template {Record<string, unknown>} [D=Record<string, unknown>]
 * @template {Record<string, unknown>} [P=Record<string, unknown>]
 * @typedef {{ modal?: boolean, pause?: boolean, dim?: number, enter?(ui: ScreenUI<D, P>, params: P | null): void,
 *   exit?(ui: ScreenUI<D, P>): void, layout?(ui: ScreenUI<D, P>): void, update?(ui: ScreenUI<D, P>, dt: number): void,
 *   draw?(ctx: CanvasRenderingContext2D, ui: ScreenUI<D, P>): void, back?(ui: ScreenUI<D, P>): void }} ScreenDefinition
 */
/**
 * The `ui` a screen's hooks receive: its open screen, with its own data and params.
 * @template {Record<string, unknown>} [D=Record<string, unknown>]
 * @template {Record<string, unknown>} [P=Record<string, unknown>]
 * @typedef {OpenScreen & { data: D, params: P | null }} ScreenUI
 */
/**
 * A hook or a widget handler as the kernel calls it, with up to two arguments. Written as a method, so that each
 * hook and handler fits whatever its own arguments are (methods are compared bivariantly, even under
 * strictFunctionTypes); the kernel hands each its own arguments.
 * @typedef {{ hook(first?: unknown, second?: unknown): void }['hook']} Hook
 */
/** @typedef {{ scroll: number, index: number, value: number | null, max: number | null, text: string }} Keep */

/** @type {Record<string, boolean>} the widget kinds that can take the focus */
const FOCUSABLE = { button: true, toggle: true, slider: true, choice: true, tabs: true, list: true, textInput: true };
const TOAST_MAX = 4,
  TOAST_GAP = 40;
const payload = { id: '' };

/** @type {Record<string, ScreenDefinition>} */
const builtin = Object.create(null); // screens the kernel itself owns: 'confirm', and the cutscene runner's overlay
/** @type {OpenScreen[]} */
const stack = []; // open screens, bottom first
/** @type {OpenScreen[]} */
const live = []; // scratch: the live screens of this step, top first
/** @type {Map<string, OpenScreen>} */
const cache = new Map(); // id -> OpenScreen, reused across opens
/** @type {{ id: string, argument: boolean | number | string | undefined }[]} */
const pending = []; // UI.activate requests, handled in the next step
/**
 * A toast, shown or waiting.
 * @typedef {{ text: string, icon: string | null, elapsed: number, duration: number, kind: string | null, own: boolean,
 *   now: boolean, y: number }} Toast
 */
/** @type {Toast[]} */
const toasts = [];
/** @type {{ text: string, kind: string } | null} */
let banner = null;
let bannerHeight = 28; // the banner's height as last drawn
/** @type {string | null} */
let baseContext = null; // the input context to give back when the last modal screen closes
let lastPointerX = NaN,
  lastPointerY = NaN,
  tick = 0; // NaN: no mouse position seen yet
/** @type {{ screen: (typeof stack)[number], id: string } | null} */
let drag = null; // the slider the pointer holds

/**
 * Calls one of a screen's hooks, if it has it. A hook that throws is logged.
 * @param {OpenScreen} openScreen the screen
 * @param {'enter' | 'exit' | 'layout' | 'update' | 'back'} name the hook
 * @param {OpenScreen} first the screen again: the hook's `ui`
 * @param {unknown} [second] enter: the params; update: the step
 */
function guard(openScreen, name, first, second) {
  /** @type {Hook | undefined} */
  const hook = openScreen.definition[name];
  if (typeof hook !== 'function') return;
  try {
    hook(first, second);
  } catch (error) {
    Log.error('screen "' + openScreen.id + '" ' + name + ': ' + messageOf(error));
  }
}
/**
 * Calls a widget's handler, if it has one. A handler that throws is logged.
 * @param {OpenScreen} openScreen the widget's screen, for the log
 * @param {Hook | null | undefined} fn the handler
 * @param {unknown} [first] its first argument
 * @param {unknown} [second] its second
 */
function call(openScreen, fn, first, second) {
  if (typeof fn !== 'function') return;
  try {
    fn(first, second);
  } catch (error) {
    Log.error('screen "' + openScreen.id + '" widget: ' + messageOf(error));
  }
}

// ---- one open screen. This object is the `ui` every screen callback receives.
class OpenScreen {
  /**
   * An open screen, not yet on the stack.
   * @param {string} id the screen id
   * @param {ScreenDefinition} definition its definition
   */
  constructor(id, definition) {
    this.id = id;
    this.definition = definition;
    /** @type {Record<string, unknown> | null} */
    this.params = null; // what UI.open was given
    this.time = 0; // seconds since it opened
    /** @type {Record<string, unknown>} */
    this.data = {}; // the screen's own scratch state, emptied on every open
    this.hintText = ''; // screenOptions.hint of the focused button, or ''
    /** @type {string | null} */
    this.editing = null; // id of the text input being typed into, or null
    /** @type {WidgetRecord[]} */
    this.items = [];
    this.itemCount = 0; // pooled widget records; the first itemCount are this step's
    /** @type {Record<string, Keep>} */
    this.keep = Object.create(null); // per widget id: what outlives one layout (list scroll, slider label)
    /** @type {string | null} */
    this.focusId = null;
    /** @type {string | null} */
    this.wantFocus = null;
    /** @type {string | null} */
    this.wantEdit = null;
    /** @type {string | null} */
    this.pressId = null;
    this.pressTimer = 0;
    this.isOpen = false;
    this.inLayout = false;
    this.pushed = false; // this screen put the play mode 'menu' on (2.4)
  }
  /**
   * The id of the widget that has the focus.
   * @returns {string | null} the id, or null
   */
  get focused() {
    return this.focusId;
  }
  /**
   * Moves the focus to a widget. One that is declared now takes it at once; an id that is not declared yet
   * (asked in enter(), or for a widget the next layout adds) is kept until the end of the next layout pass,
   * which applies it or drops it.
   * @param {string} id the widget id
   */
  focus(id) {
    this.wantFocus = id;
    this.wantEdit = null;
    if (!this.inLayout) settleFocus(this, false);
  }
  /**
   * Starts typing into a text input (keyboard and mouse only; a gamepad cannot type).
   * @param {string} id the text input's id
   */
  edit(id) {
    this.wantFocus = id;
    this.wantEdit = id;
    if (!this.inLayout) settleFocus(this, false);
  }
  /**
   * The record of a widget declared this step: { id, kind, x, y, w, h, text, value, index, ... }.
   * @param {string} id the widget id
   * @returns {WidgetRecord | null} the record, or null
   */
  item(id) {
    for (let i = 0; i < this.itemCount; i++) if (this.items[i].id === id) return this.items[i];
    return null;
  }

  /**
   * Takes the next pooled widget record and sets every field to its kind's start.
   * @param {string} kind the widget kind
   * @param {string} id the widget id, unique on the screen
   * @param {number} x the left edge
   * @param {number} y the top edge
   * @param {number} width the width
   * @param {number} height the height
   * @param {unknown} text the label; null or undefined for none
   * @returns {WidgetRecord} the record
   */
  _add(kind, id, x, y, width, height, text) {
    let item = this.items[this.itemCount];
    if (!item) {
      item = /** @type {WidgetRecord} */ ({}); // a new pooled record: every field is set below
      this.items.push(item);
    }
    if (DEBUG) {
      for (let i = 0; i < this.itemCount; i++) {
        if (this.items[i].id === id) {
          Log.error('screen "' + this.id + '": widget id "' + id + '" declared twice');
          break;
        }
      }
    }
    this.itemCount++;
    item.id = id;
    item.kind = kind;
    item.x = x;
    item.y = y;
    item.w = width;
    item.h = height;
    item.text = text === undefined || text === null ? '' : String(text);
    item.value = null;
    item.min = 0;
    item.max = 1;
    item.step = 1;
    item.shown = '';
    item.options = null;
    item.index = 0;
    item.labels = null;
    item.rows = null;
    item.rowHeight = 34;
    item.scroll = 0;
    item.maxLen = 0;
    item.pattern = null;
    item.style = null;
    item.screenOptions = null;
    item.onPress = null;
    item.onChange = null;
    item.onSelect = null;
    item.focusable = !!FOCUSABLE[kind];
    item.disabled = false;
    return item;
  }
  /**
   * Declares a label.
   * @param {string} id the widget id, unique on the screen
   * @param {number} x its anchor x (style.align says which)
   * @param {number} y its baseline
   * @param {unknown} text the text
   * @param {(TextStyle & { maxWidth?: number }) | null} [style] its style; maxWidth wraps it as rich text
   * @returns {WidgetRecord} its record
   */
  label(id, x, y, text, style) {
    const item = this._add('label', id, x, y, 0, 0, text);
    item.style = style || null;
    return item;
  }
  /**
   * Declares a button.
   * @param {string} id the widget id, unique on the screen
   * @param {number} x the left edge
   * @param {number} y the top edge
   * @param {number} width the width
   * @param {number} height the height
   * @param {string} text the label
   * @param {(() => void) | null} onPress called when it is pressed
   * @param {WidgetOptions | null} [options] { disabled, icon, subtitle, hint }
   * @returns {WidgetRecord} its record
   */
  button(id, x, y, width, height, text, onPress, options) {
    const item = this._add('button', id, x, y, width, height, text);
    item.onPress = onPress;
    item.screenOptions = options || null;
    item.disabled = !!(options && options.disabled);
    return item;
  }
  /**
   * Declares a toggle.
   * @param {string} id the widget id, unique on the screen
   * @param {number} x the left edge
   * @param {number} y the top edge
   * @param {number} width the width
   * @param {number} height the height
   * @param {string} text the label
   * @param {boolean} value on or off
   * @param {(value: boolean) => void} onChange given the new value
   * @returns {WidgetRecord} its record
   */
  toggle(id, x, y, width, height, text, value, onChange) {
    const item = this._add('toggle', id, x, y, width, height, text);
    item.value = !!value;
    item.onChange = onChange;
    return item;
  }
  /**
   * Declares a slider. Its value shows as a percentage when max is 1 or less.
   * @param {string} id the widget id, unique on the screen
   * @param {number} x the left edge
   * @param {number} y the top edge
   * @param {number} width the width
   * @param {number} height the height
   * @param {string} text the label
   * @param {number} value the value
   * @param {number} min the low end
   * @param {number} max the high end
   * @param {number} step the step; 1 when not above 0
   * @param {(value: number) => void} onChange given the new value
   * @returns {WidgetRecord} its record
   */
  slider(id, x, y, width, height, text, value, min, max, step, onChange) {
    const item = this._add('slider', id, x, y, width, height, text);
    item.value = value;
    item.min = min;
    item.max = max;
    item.step = step > 0 ? step : 1;
    item.onChange = onChange;
    const kept = this._keep(id);
    if (kept.value !== value || kept.max !== max) {
      kept.value = value;
      kept.max = max;
      kept.text = max <= 1 ? Math.round(value * 100) + '%' : String(Math.round(value * 100) / 100);
    }
    item.shown = kept.text;
    return item;
  }
  /**
   * Declares a choice: left and right cycle through the options.
   * @param {string} id the widget id, unique on the screen
   * @param {number} x the left edge
   * @param {number} y the top edge
   * @param {number} width the width
   * @param {number} height the height
   * @param {string} text the label
   * @param {string[] | null} options the options
   * @param {number} index the chosen one
   * @param {(index: number) => void} onChange given the new index
   * @returns {WidgetRecord} its record
   */
  choice(id, x, y, width, height, text, options, index, onChange) {
    const item = this._add('choice', id, x, y, width, height, text);
    item.options = options || [];
    item.index = index | 0;
    item.onChange = onChange;
    return item;
  }
  /**
   * Declares a row of tabs, also bound to tabPrev and tabNext.
   * @param {string} id the widget id, unique on the screen
   * @param {number} x the left edge
   * @param {number} y the top edge
   * @param {number} width the width
   * @param {number} height the height
   * @param {string[] | null} labels the tab labels
   * @param {number} index the open tab
   * @param {(index: number) => void} onChange given the new index
   * @returns {WidgetRecord} its record
   */
  tabs(id, x, y, width, height, labels, index, onChange) {
    const item = this._add('tabs', id, x, y, width, height, '');
    item.labels = labels || [];
    item.index = index | 0;
    item.onChange = onChange;
    return item;
  }
  /**
   * Declares a scrolling list; it keeps the selected row in sight.
   * @param {string} id the widget id, unique on the screen
   * @param {number} x the left edge
   * @param {number} y the top edge
   * @param {number} width the width
   * @param {number} height the height
   * @param {unknown[] | null} rows the rows, each a string or an object with a `text` field
   * @param {number} index the selected row
   * @param {(index: number, chosen: boolean) => void} onSelect given a row: chosen false when the selection moved,
   *   true when it was pressed
   * @param {WidgetOptions | null} [options] { rowHeight, drawRow }
   * @returns {WidgetRecord} its record
   */
  list(id, x, y, width, height, rows, index, onSelect, options) {
    const item = this._add('list', id, x, y, width, height, '');
    item.rows = rows || [];
    item.index = index | 0;
    item.onSelect = onSelect;
    item.screenOptions = options || null;
    item.rowHeight = options && options.rowHeight && options.rowHeight > 0 ? options.rowHeight : 34;
    const kept = this._keep(id),
      max = Math.max(0, item.rows.length * item.rowHeight - height);
    if (kept.index !== item.index) {
      // the selection moved: keep it in sight
      kept.index = item.index;
      const top = item.index * item.rowHeight;
      if (top < kept.scroll) kept.scroll = top;
      else if (top + item.rowHeight > kept.scroll + height) kept.scroll = top + item.rowHeight - height;
    }
    if (!(kept.scroll >= 0)) kept.scroll = 0;
    if (kept.scroll > max) kept.scroll = max;
    item.scroll = kept.scroll;
    return item;
  }
  /**
   * Declares a text input, drawn on the canvas. It sets the 'text' input context while it is being typed into.
   * @param {string} id the widget id, unique on the screen
   * @param {number} x the left edge
   * @param {number} y the top edge
   * @param {number} width the width
   * @param {number} height the height
   * @param {unknown} value the text
   * @param {number} maxLen the longest text; 0 for no limit
   * @param {import('./widgets.js').CharacterFilter | null} characterPattern the characters it accepts (a RegExp, or any
   *   object with lastIndex and test); null for any
   * @param {(value: string) => void} onChange given the new text
   * @returns {WidgetRecord} its record
   */
  textInput(id, x, y, width, height, value, maxLen, characterPattern, onChange) {
    const item = this._add('textInput', id, x, y, width, height, '');
    item.value = value === undefined || value === null ? '' : String(value);
    item.maxLen = maxLen | 0;
    item.pattern = characterPattern || null;
    item.onChange = onChange;
    return item;
  }
  /**
   * Declares a widget the screen draws itself. Its screenOptions may carry data its draw reads.
   * @param {string} id the widget id, unique on the screen
   * @param {number} x the left edge
   * @param {number} y the top edge
   * @param {number} width the width
   * @param {number} height the height
   * @param {(WidgetOptions & Record<string, unknown>) | null} [options] { focusable, onPress, draw, disabled, hint },
   *   and the draw's data
   * @returns {WidgetRecord} its record
   */
  custom(id, x, y, width, height, options) {
    const item = this._add('custom', id, x, y, width, height, '');
    item.screenOptions = options || null;
    item.focusable = !!(options && options.focusable);
    item.onPress = options && options.onPress ? options.onPress : null;
    item.disabled = !!(options && options.disabled);
    return item;
  }
  /**
   * Draws every widget declared this step, with the skin.
   * @param {CanvasRenderingContext2D} ctx the canvas
   */
  drawWidgets(ctx) {
    const hasKeys = keyScreen() === this;
    for (let i = 0; i < this.itemCount; i++) {
      const item = this.items[i],
        focused = item.id === this.focusId && (hasKeys || !this.definition.modal);
      drawWidget(
        ctx,
        item,
        focused,
        item.id === this.pressId && this.pressTimer > 0,
        item.id === this.editing,
        this.time,
      );
    }
  }
  /**
   * What outlives one layout for a widget, made on first use.
   * @param {string} id the widget id
   * @returns {Keep} its record
   */
  _keep(id) {
    let kept = this.keep[id];
    if (!kept) {
      kept = this.keep[id] = { scroll: 0, index: -1, value: null, max: null, text: '' };
    }
    return kept;
  }
}

/**
 * `laidOut`: a layout pass has just ended, so a wanted id that is still not there is dropped.
 * Applies a wanted focus and a wanted edit, keeps the focus on a widget that can take it (a modal screen
 * always has one), and reads the focused widget's hint.
 * @param {OpenScreen} openScreen the screen
 * @param {boolean} laidOut a layout pass has just ended
 */
function settleFocus(openScreen, laidOut) {
  if (openScreen.wantFocus !== null) {
    const item = openScreen.item(openScreen.wantFocus);
    if (item && item.focusable) {
      openScreen.focusId = item.id;
      openScreen.wantFocus = null;
    } else if (laidOut) {
      openScreen.wantFocus = null;
      openScreen.wantEdit = null;
    }
  }
  let focused = openScreen.focusId === null ? null : openScreen.item(openScreen.focusId);
  if (focused && !focused.focusable) focused = null;
  if (!focused) {
    openScreen.focusId = null;
    if (openScreen.definition.modal) {
      for (let i = 0; i < openScreen.itemCount; i++) {
        if (openScreen.items[i].focusable && !openScreen.items[i].disabled) {
          openScreen.focusId = openScreen.items[i].id;
          focused = openScreen.items[i];
          break;
        }
      }
    }
    if (openScreen.definition.modal && !focused) {
      for (let i = 0; i < openScreen.itemCount; i++) {
        if (openScreen.items[i].focusable) {
          openScreen.focusId = openScreen.items[i].id;
          focused = openScreen.items[i];
          break;
        }
      }
    }
  }
  if (openScreen.wantEdit !== null && openScreen.wantFocus === null) {
    if (focused && focused.id === openScreen.wantEdit && focused.kind === 'textInput' && Input.device !== 'pad') {
      openScreen.editing = focused.id;
    }
    openScreen.wantEdit = null;
  }
  if (openScreen.editing !== null && openScreen.editing !== openScreen.focusId) openScreen.editing = null;
  openScreen.hintText =
    focused && focused.screenOptions && typeof focused.screenOptions.hint === 'string'
      ? focused.screenOptions.hint
      : '';
}
/**
 * Runs a screen's layout, then settles its focus.
 * @param {OpenScreen} openScreen the screen
 */
function layout(openScreen) {
  openScreen.itemCount = 0;
  openScreen.inLayout = true;
  guard(openScreen, 'layout', openScreen);
  openScreen.inLayout = false;
  settleFocus(openScreen, true);
}

/**
 * A screen's definition: the kernel's own, or the registered one.
 * @param {string} id the screen id
 * @returns {ScreenDefinition | null} the definition, or null
 */
function definitionOf(id) {
  return builtin[id] || Registry.get('screen', id) || null;
}
/**
 * A build without the ui content set has no title screen (the kernel gate builds one). There a
 * request for a screen that is not in the build is quietly ignored. In any other build it is recorded.
 * @returns {boolean} true when the build has no title screen
 */
function noScreens() {
  return !Registry.has('screen', 'title');
}
/**
 * An open screen by id.
 * @param {string} id the screen id
 * @returns {OpenScreen | null} the screen, or null
 */
function find(id) {
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i].id === id) return stack[i];
  return null;
}
/**
 * Whether any open screen is modal.
 * @returns {boolean} true when one is
 */
function anyModal() {
  for (let i = 0; i < stack.length; i++) if (stack[i].definition.modal) return true;
  return false;
}
/**
 * The screen that takes keys and the gamepad: the top-most modal one.
 * @returns {OpenScreen | null} the screen, or null
 */
function keyScreen() {
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i].definition.modal) return stack[i];
  return null;
}
// While a modal screen is open the UI owns the input context ('menu', or 'text' while typing). The
// context it found is put back when the last modal screen closes; Play then sets its own on a mode change.
function syncContext() {
  const top = keyScreen();
  if (top) {
    if (baseContext === null) baseContext = Input.context === 'text' ? 'menu' : Input.context;
    Input.setContext(top.editing !== null ? 'text' : 'menu');
  } else if (baseContext !== null) {
    Input.setContext(baseContext);
    baseContext = null;
  }
}
/**
 * Puts the play mode 'menu' on for a pausing screen, once.
 * @param {OpenScreen} openScreen the screen
 */
function pushMode(openScreen) {
  if (openScreen.definition.pause && State.active && !openScreen.pushed) {
    openScreen.pushed = true;
    Play.pushMode('menu');
  }
}
/**
 * Takes off the play mode 'menu' a screen put on.
 * @param {OpenScreen} openScreen the screen
 */
function popMode(openScreen) {
  if (openScreen.pushed) {
    openScreen.pushed = false;
    Play.popMode('menu');
  }
}

/**
 * The top-most widget under a point that the pointer can use.
 * @param {OpenScreen} openScreen the screen
 * @param {number} pointX view x
 * @param {number} pointY view y
 * @returns {WidgetRecord | null} the widget, or null
 */
function hit(openScreen, pointX, pointY) {
  for (let i = openScreen.itemCount - 1; i >= 0; i--) {
    const item = openScreen.items[i];
    if (
      (item.focusable || (item.kind === 'custom' && item.onPress)) &&
      pointX >= item.x &&
      pointX < item.x + item.w &&
      pointY >= item.y &&
      pointY < item.y + item.h
    ) {
      return item;
    }
  }
  return null;
}
/**
 * The row of a list under a y.
 * @param {WidgetRecord} item the list
 * @param {number} pointY view y
 * @returns {number} the row, or -1
 */
function rowAt(item, pointY) {
  const row = Math.floor((pointY - item.y + item.scroll) / item.rowHeight);
  return row >= 0 && item.rows && row < item.rows.length ? row : -1;
}
/**
 * A slider's value at an x along its track, snapped.
 * @param {WidgetRecord} item the slider
 * @param {number} pointX view x
 * @returns {number} the value
 */
function sliderAt(item, pointX) {
  const fraction = clamp((pointX - sliderX(item)) / sliderWidth(item), 0, 1);
  return snap(item, item.min + fraction * (item.max - item.min));
}
/**
 * A value snapped to a slider's step and held to its range.
 * @param {WidgetRecord} item the slider
 * @param {number} value the value
 * @returns {number} the snapped value
 */
function snap(item, value) {
  const steps = Math.round((value - item.min) / item.step);
  const out = item.min + steps * item.step;
  return Math.round(clamp(out, item.min, item.max) * 1e6) / 1e6;
}
/**
 * An index wrapped into 0..count-1.
 * @param {number} index the index
 * @param {number} count how many there are
 * @returns {number} the index; 0 when count is 0 or less
 */
function wrap(index, count) {
  return count <= 0 ? 0 : ((index % count) + count) % count;
}

/**
 * What confirm, a click, or UI.activate does to a widget. `input`: the click position (how = 'click'),
 * or the new value for UI.activate (how = 'test').
 * @param {OpenScreen} openScreen the widget's screen
 * @param {WidgetRecord} item the widget
 * @param {'key' | 'click' | 'test'} how what activated it
 * @param {boolean | number | string} [input] the click's x, or the value UI.activate was given
 * @param {number} [clickY] the click's y
 */
function activate(openScreen, item, how, input, clickY) {
  if (item.disabled) {
    Sfx.play('ui_error');
    return;
  }
  openScreen.pressId = item.id;
  openScreen.pressTimer = 0.12;
  switch (item.kind) {
    case 'button':
    case 'custom':
      Sfx.play('ui_select');
      call(openScreen, item.onPress);
      break;
    case 'toggle':
      Sfx.play('ui_select');
      call(openScreen, item.onChange, how === 'test' && typeof input === 'boolean' ? input : !item.value);
      break;
    case 'choice': {
      const count = item.options ? item.options.length : 0;
      let option = item.index + 1;
      if (how === 'click' && typeof input === 'number') {
        option = input < item.x + item.w * 0.72 ? item.index - 1 : item.index + 1;
      } else if (how === 'test' && typeof input === 'number') option = input;
      Sfx.play('ui_select');
      call(openScreen, item.onChange, wrap(option, count));
      break;
    }
    case 'tabs': {
      const count = item.labels ? item.labels.length : 0;
      let tab;
      if (how === 'click' && typeof input === 'number') tab = Math.floor((input - item.x) / (item.w / (count || 1)));
      else if (how === 'test' && typeof input === 'number') tab = input;
      else tab = item.index + 1;
      tab = wrap(tab, count);
      if (tab !== item.index) {
        Sfx.play('ui_tab');
        call(openScreen, item.onChange, tab);
      }
      break;
    }
    case 'slider': {
      let value = item.value;
      if (how === 'click' && typeof input === 'number') {
        value = sliderAt(item, input);
        drag = { screen: openScreen, id: item.id };
      } else if (how === 'test' && typeof input === 'number') value = snap(item, input);
      if (value !== item.value) {
        Sfx.play('ui_slider');
        call(openScreen, item.onChange, value);
      }
      break;
    }
    case 'list': {
      let rowIndex = item.index;
      if (how === 'click' && clickY !== undefined) rowIndex = rowAt(item, clickY);
      else if (how === 'test' && typeof input === 'number') rowIndex = input;
      if (rowIndex < 0 || !item.rows || rowIndex >= item.rows.length) return;
      const row = item.rows[rowIndex];
      if (row && typeof row === 'object' && 'disabled' in row && row.disabled) {
        Sfx.play('ui_error');
        return;
      }
      Sfx.play('ui_select');
      call(openScreen, item.onSelect, rowIndex, true);
      break;
    }
    case 'textInput':
      if (how === 'test') {
        if (typeof input === 'string') call(openScreen, item.onChange, clean(item, '', input));
      } else if (Input.device !== 'pad') {
        openScreen.editing = item.id;
        Sfx.play('ui_select');
      }
      break;
    default:
      break;
  }
}
/**
 * Appends the allowed characters of `add` to `base`, up to maxLen.
 * @param {WidgetRecord} item the text input
 * @param {string} base the text so far
 * @param {string} add the characters typed
 * @returns {string} the new text
 */
function clean(item, base, add) {
  let value = base;
  for (const character of add) {
    if (item.maxLen > 0 && value.length >= item.maxLen) break;
    if (character.length !== 1) continue;
    if (item.pattern) {
      item.pattern.lastIndex = 0;
      if (!item.pattern.test(character)) continue;
    }
    value += character;
  }
  return value;
}

// ---- keys and gamepad, for the one screen that has them
/**
 * Whether an action was pressed this step, or has been held long enough to repeat.
 * @param {string} action the action
 * @returns {boolean} true to act on it
 */
function held(action) {
  return Input.pressed(action) || (Input.held(action) > 0.4 && tick % 5 === 0);
}
/**
 * Moves the focus to the nearest widget in a direction, wrapping round up and down.
 * @param {OpenScreen} openScreen the screen
 * @param {WidgetRecord} focused the focused widget
 * @param {number} dx -1, 0 or 1
 * @param {number} dy -1, 0 or 1
 * @returns {boolean} true when the focus moved
 */
function move(openScreen, focused, dx, dy) {
  /** @type {typeof focused | null} */
  let best = null;
  /** @type {typeof focused | null} */
  let far = null;
  let bestScore = 1e9,
    farScore = 1e9;
  const cx = focused.x + focused.w / 2,
    cy = focused.y + focused.h / 2;
  for (let i = 0; i < openScreen.itemCount; i++) {
    const item = openScreen.items[i];
    if (item === focused || !item.focusable) continue;
    const middleX = item.x + item.w / 2,
      middleY = item.y + item.h / 2;
    const along = dx ? (middleX - cx) * dx : (middleY - cy) * dy;
    // sideways distance between the two boxes: nothing when they overlap on that axis
    const gap = dx
      ? Math.max(0, item.y - (focused.y + focused.h), focused.y - (item.y + item.h))
      : Math.max(0, item.x - (focused.x + focused.w), focused.x - (item.x + item.w));
    if (dx && gap > 0) continue; // sideways: only to a widget on the same row
    const side = (gap > 0 ? 2000 + gap * 3 : 0) + Math.abs(dx ? middleY - cy : middleX - cx) * 0.2; // up and down: one straight above or below first
    if (along > 4) {
      const score = along + side;
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    } else if (dy && along < -4) {
      const score = along + side;
      if (score < farScore) {
        farScore = score;
        far = item;
      }
    } // for the wrap: the farthest the other way
  }
  const to = best || far;
  if (!to) return false;
  openScreen.focusId = to.id;
  openScreen.editing = null;
  Sfx.play('ui_move');
  return true;
}
/**
 * The keys and the gamepad for the screen that has them: typing, tabs, cancel, moving the focus and changing values.
 * @param {OpenScreen} openScreen the screen
 */
function keys(openScreen) {
  const focused = openScreen.focusId === null ? null : openScreen.item(openScreen.focusId);
  // Typing.
  if (openScreen.editing !== null) {
    if (!focused || focused.kind !== 'textInput' || Input.device === 'pad') {
      openScreen.editing = null;
      return;
    }
    let value = typeof focused.value === 'string' ? focused.value : '',
      changed = false;
    for (let i = 0; i < Input.text.length; i++) {
      const character = Input.text[i];
      if (character === 'Backspace') {
        if (value.length) {
          value = value.slice(0, -1);
          changed = true;
        }
      } else {
        const newValue = clean(focused, value, character);
        if (newValue !== value) {
          value = newValue;
          changed = true;
        }
      }
    }
    if (changed) {
      Sfx.play('ui_type');
      call(openScreen, focused.onChange, value);
    }
    if (Input.pressed('confirm')) {
      openScreen.editing = null;
      Sfx.play('ui_select');
      move(openScreen, focused, 0, 1);
    } else if (Input.pressed('cancel')) {
      openScreen.editing = null;
      Sfx.play('ui_back');
    }
    return;
  }
  // Tabs answer to their own two actions wherever the focus is.
  const previous = Input.pressed('tabPrev'),
    next = Input.pressed('tabNext');
  if (previous || next) {
    for (let i = 0; i < openScreen.itemCount; i++) {
      const item = openScreen.items[i];
      if (item.kind === 'tabs' && item.labels && item.labels.length > 1) {
        Sfx.play('ui_tab');
        call(openScreen, item.onChange, wrap(item.index + (next ? 1 : -1), item.labels.length));
        break;
      }
    }
  }
  if (Input.pressed('cancel')) {
    Sfx.play('ui_back');
    if (typeof openScreen.definition.back === 'function') guard(openScreen, 'back', openScreen);
    else UI.close(openScreen.id);
    return;
  }
  if (!focused) return;
  const left = held('left'),
    right = held('right'),
    up = held('up'),
    down = held('down');
  if (left || right) {
    const dir = right ? 1 : -1;
    if (focused.kind === 'slider') {
      const current = typeof focused.value === 'number' ? focused.value : focused.min,
        value = snap(focused, current + dir * focused.step);
      if (value !== focused.value) {
        Sfx.play('ui_slider');
        call(openScreen, focused.onChange, value);
      }
    } else if (focused.kind === 'choice') {
      if (focused.options && focused.options.length > 1) {
        Sfx.play('ui_select');
        call(openScreen, focused.onChange, wrap(focused.index + dir, focused.options.length));
      }
    } else if (focused.kind === 'tabs') {
      if (focused.labels && focused.labels.length > 1) {
        Sfx.play('ui_tab');
        call(openScreen, focused.onChange, wrap(focused.index + dir, focused.labels.length));
      }
    } else move(openScreen, focused, dir, 0);
  } else if (up || down) {
    const dir = down ? 1 : -1;
    if (
      focused.kind === 'list' &&
      focused.rows &&
      focused.index + dir >= 0 &&
      focused.index + dir < focused.rows.length
    ) {
      Sfx.play('ui_move');
      call(openScreen, focused.onSelect, focused.index + dir, false);
    } else move(openScreen, focused, 0, dir);
  }
  if (Input.pressed('confirm') && !Input.pointer.pressed) activate(openScreen, focused, 'key');
}

// ---- pointer, for every live screen, top first
/**
 * The pointer for every live screen, top first: hover, clicks, the wheel and dragging a slider.
 */
function pointer() {
  const pointerState = Input.pointer;
  const moved = !Number.isNaN(lastPointerX) && (pointerState.x !== lastPointerX || pointerState.y !== lastPointerY); // the first position seen is where the mouse rests, not a move
  lastPointerX = pointerState.x;
  lastPointerY = pointerState.y;
  if (drag) {
    const item = drag.screen.isOpen ? drag.screen.item(drag.id) : null;
    if (!pointerState.down || !item || item.kind !== 'slider') drag = null;
    else {
      const value = sliderAt(item, pointerState.x);
      if (value !== item.value) call(drag.screen, item.onChange, value);
      return;
    }
  }
  if (Input.device === 'pad' && !pointerState.pressed) return;
  for (let i = 0; i < live.length; i++) {
    const openScreen = live[i];
    if (!openScreen.isOpen) continue;
    const item = hit(openScreen, pointerState.x, pointerState.y);
    if (item) {
      if (moved || pointerState.pressed) {
        if (openScreen.focusId !== item.id) {
          if (openScreen.editing !== null) openScreen.editing = null;
          openScreen.focusId = item.id;
          if (openScreen.definition.modal && moved && !pointerState.pressed) Sfx.play('ui_move');
        }
        if (item.kind === 'list' && moved) {
          const row = rowAt(item, pointerState.y);
          if (row >= 0 && row !== item.index) call(openScreen, item.onSelect, row, false);
        }
      }
      if (pointerState.wheel && item.kind === 'list') {
        const kept = openScreen._keep(item.id);
        const count = item.rows ? item.rows.length : 0;
        kept.scroll = clamp(
          kept.scroll + pointerState.wheel * item.rowHeight,
          0,
          Math.max(0, count * item.rowHeight - item.h),
        );
      }
      if (pointerState.pressed) {
        if (openScreen.editing !== null && openScreen.editing !== item.id) openScreen.editing = null;
        activate(openScreen, item, 'click', pointerState.x, pointerState.y);
        Input.consume('confirm');
        Input.consume('shoot'); // the click was for the widget, not the game or the dialogue
      }
      return;
    }
    if (pointerState.pressed && openScreen.editing !== null) openScreen.editing = null; // a click away from the field ends typing
    if (!openScreen.definition.modal && moved && openScreen.focusId !== null) openScreen.focusId = null;
    if (openScreen.definition.modal) return;
  }
}

/**
 * Carries out the UI.activate requests made since the last step.
 */
function runPending() {
  for (let pendingIndex = 0; pendingIndex < pending.length; pendingIndex++) {
    const request = pending[pendingIndex];
    for (let i = 0; i < live.length; i++) {
      const openScreen = live[i],
        item = openScreen.isOpen ? openScreen.item(request.id) : null;
      if (item) {
        if (item.focusable) openScreen.focusId = item.id;
        activate(openScreen, item, 'test', request.argument);
        break;
      }
    }
  }
  pending.length = 0;
}

// ---- the standard yes / no dialog
const CONFIRM_TEXT = { size: 20, align: 'center', maxWidth: 400 };
/**
 * @type {ScreenDefinition<{ y: number, height: number, first: boolean, answered: boolean },
 *   { text?: string, onYes?: (() => void) | null, onNo?: (() => void) | null }>}
 */
const CONFIRM = {
  modal: true,
  pause: true,
  dim: 0.5,
  enter(ui) {
    ui.data.height = 0;
    ui.focus('no');
    ui.data.first = true;
    ui.data.answered = false;
  },
  layout(ui) {
    const params = ui.params || {},
      text = typeof params.text === 'string' ? params.text : '',
      lines = TextDraw.wrap(text, CONFIRM_TEXT, CONFIRM_TEXT.maxWidth).length;
    const height = 44 + lines * 27 + 78,
      y = Math.round((VIEW_HEIGHT - height) / 2),
      x = VIEW_WIDTH / 2 - 230;
    ui.data.y = y;
    ui.data.height = height;
    ui.label('text', VIEW_WIDTH / 2, y + 30, text, CONFIRM_TEXT);
    ui.button('yes', x + 50, y + height - 66, 160, 42, translate('sys.yes'), function () {
      ui.data.answered = true;
      UI.close('confirm');
      if (params.onYes) params.onYes();
    });
    ui.button('no', x + 250, y + height - 66, 160, 42, translate('sys.no'), function () {
      ui.data.answered = true;
      UI.close('confirm');
      if (params.onNo) params.onNo();
    });
    if (ui.data.first) {
      ui.focus('no');
      ui.data.first = false;
    }
  },
  draw(ctx, ui) {
    Widgets.panel(ctx, VIEW_WIDTH / 2 - 230, ui.data.y, 460, ui.data.height, 'parchment');
    ui.drawWidgets(ctx);
  },
  back(ui) {
    const params = ui.params || {};
    ui.data.answered = true;
    UI.close('confirm');
    if (params.onNo) params.onNo();
  },
  // Closed some other way (the scene changed, or another question took its place): that is a No, so
  // whoever asked is never left waiting.
  exit(ui) {
    const params = ui.params;
    if (!ui.data.answered && params && typeof params.onNo === 'function') {
      ui.data.answered = true;
      params.onNo();
    }
  },
};

// The colors come from the palette when the notices are drawn.
/** @type {import('../gfx/text.js').TextStyle} */
const TOAST_STYLE = { size: 17, baseline: 'middle' };
/** @type {import('../gfx/text.js').TextStyle} */
const BANNER_STYLE = { size: 16, align: 'center', baseline: 'middle', weight: 600 };
/** @type {Record<string, string> | null} */
let dimColors = null;

/** The screen stack, the toasts and the banner (ARCHITECTURE 3.19). */
export const UI = {
  /**
   * Opens a screen on top. Opening one that is already open moves it to the top and enters it again.
   * @param {string} id the screen id
   * @param {Record<string, unknown>} [params] handed to the screen's enter() and kept as ui.params
   * @returns {boolean} false when there is no such screen or its enter() closed it
   */
  open(id, params) {
    const definition = definitionOf(id);
    if (!definition) {
      if (!noScreens()) Log.missing('screen', String(id));
      return false;
    }
    let openScreen = find(id);
    if (openScreen) {
      stack.splice(stack.indexOf(openScreen), 1);
      guard(openScreen, 'exit', openScreen);
    } // its first opening ends: exit, then enter again
    else {
      openScreen = cache.get(id) || null;
      if (!openScreen || openScreen.definition !== definition) {
        openScreen = new OpenScreen(id, definition);
        cache.set(id, openScreen);
      }
    }
    openScreen.params = params === undefined ? null : params;
    openScreen.time = 0;
    openScreen.data = {};
    openScreen.itemCount = 0;
    openScreen.focusId = null;
    openScreen.wantFocus = null;
    openScreen.wantEdit = null;
    openScreen.editing = null;
    openScreen.pressId = null;
    openScreen.hintText = '';
    openScreen.keep = Object.create(null);
    openScreen.isOpen = true;
    stack.push(openScreen);
    guard(openScreen, 'enter', openScreen, openScreen.params);
    if (!openScreen.isOpen) return false; // enter() closed it again
    layout(openScreen); // so the first frame, and a test that looks at once, have widgets
    if (definition.modal) Sfx.play('ui_open');
    syncContext(); // before the mode: the context to give back is the one found now
    pushMode(openScreen);
    payload.id = id;
    Events.emit('ui:open', payload);
    return true;
  },
  /**
   * Closes the named screen, or the top one.
   * @param {string|null} [id] the screen id; the top one when absent
   * @returns {boolean} false when no such screen is open
   */
  close(id) {
    const openScreen = id === undefined || id === null ? stack[stack.length - 1] : find(id);
    if (!openScreen) return false;
    stack.splice(stack.indexOf(openScreen), 1);
    openScreen.isOpen = false;
    openScreen.editing = null;
    if (drag && drag.screen === openScreen) drag = null;
    guard(openScreen, 'exit', openScreen);
    if (openScreen.definition.modal) Sfx.play('ui_close');
    syncContext();
    popMode(openScreen);
    payload.id = openScreen.id;
    Events.emit('ui:close', payload);
    return true;
  },
  /**
   * The kernel calls it when the scene changes. Closes every screen but `keep`, without sounds, and drops pending
   * activations. The input context is left to the new scene.
   * @param {string} [keep] a screen id to leave open
   * @returns {void}
   */
  closeAll(keep) {
    for (let i = stack.length - 1; i >= 0; i--) {
      const openScreen = stack[i];
      if (openScreen.id === keep) continue;
      stack.splice(i, 1);
      openScreen.isOpen = false;
      openScreen.editing = null;
      guard(openScreen, 'exit', openScreen);
      popMode(openScreen);
      payload.id = openScreen.id;
      Events.emit('ui:close', payload);
    }
    drag = null;
    pending.length = 0;
    if (!anyModal()) baseContext = null;
  },
  /**
   * Kernel code only: a screen the kernel owns, outside the registry (which content fills and boot locks).
   * @template {Record<string, unknown>} D
   * @template {Record<string, unknown>} P
   * @param {string} id the screen id
   * @param {ScreenDefinition<D, P>} definition the screen definition (ARCHITECTURE 3.19)
   * @returns {void}
   */
  define(id, definition) {
    builtin[id] = definition;
  },
  /**
   * Whether a screen is open.
   * @param {string} id the screen id
   * @returns {boolean} true when it is on the stack
   */
  isOpen(id) {
    return find(id) !== null;
  },
  /**
   * The id of the top screen.
   * @returns {string|null} the id, or null with no screen open
   */
  get top() {
    return stack.length ? stack[stack.length - 1].id : null;
  },
  /**
   * Whether a modal screen holds the input: the game and the runners read nothing.
   * @returns {boolean} true while one is open
   */
  get modal() {
    return anyModal();
  },
  /**
   * Whether an open screen pauses play (play mode is then 'menu').
   * @returns {boolean} true while one is open
   */
  get pausing() {
    for (let i = 0; i < stack.length; i++) if (stack[i].definition.pause) return true;
    return false;
  },

  // Toasts and modal screens. News that is up when a modal screen opens waits, out of sight and with its
  // clock stopped, and comes back with its full time when no modal screen is open. A toast raised while a
  // modal screen is open is that screen's answer to the player (the game stands still under every modal
  // screen) and shows at once; `hold: true` makes it wait like news. A warning (`kind: 'warn'`, the
  // "not saved" line) or `now: true` always shows at once. Under a modal screen the toasts keep clear of
  // the title Widgets.title drew: above it when they fit, else at the bottom of the view (drawNotices).
  /**
   * Shows a toast. The same text again only shows longer.
   * @param {string} text the line, already translated
   * @param {{ icon?: string | null, duration?: number, sfx?: string|null, kind?: string, now?: boolean, hold?: boolean } | null}
  [options] duration 2.5 s by default; sfx 'ui_toast' by default, null for silence
   * @returns {void}
   */
  toast(text, options) {
    if (typeof text !== 'string' || !text) return;
    const settings = options || {},
      now = settings.now === true || settings.kind === 'warn',
      own = settings.hold !== true && anyModal();
    /** @type {Toast | null} */
    let toast = null;
    let count = 0,
      first = -1;
    for (let i = 0; i < toasts.length; i++) {
      const other = toasts[i];
      if (other.text === text) toast = other; // the same again: just show it longer
      if ((other.own || other.now) === (own || now)) {
        count++;
        if (first < 0) first = i;
      }
    }
    // Four at most of those that show under a modal screen, and four of those that wait.
    if (!toast) {
      if (count >= TOAST_MAX) toasts.splice(first, 1);
      toast = { text: '', icon: null, elapsed: 0, duration: 2.5, kind: null, own: false, now: false, y: -1 };
      toasts.push(toast);
    }
    toast.text = text;
    toast.icon = settings.icon || null;
    toast.elapsed = 0;
    toast.duration = settings.duration !== undefined && settings.duration > 0 ? settings.duration : 2.5;
    toast.kind = settings.kind || null;
    toast.own = own;
    toast.now = now;
    if (settings.sfx !== null) Sfx.play(typeof settings.sfx === 'string' ? settings.sfx : 'ui_toast');
  },
  /**
   * The standard yes / no dialog. The focus starts on No. Cancel answers No.
   * @param {string} text the question, already translated
   * @param {() => void} [onYes] called on Yes
   * @param {() => void} [onNo] called on No and on Cancel
   * @returns {boolean} what UI.open returns
   */
  confirm(text, onYes, onNo) {
    return UI.open('confirm', { text: String(text), onYes: onYes || null, onNo: onNo || null });
  },
  /**
   * A notice that stays at the top of the view. UI.banner(null) takes it away.
   * @param {string|null} text the line, already translated
   * @param {'warn'|'info'} [kind] 'info' by default
   * @returns {void}
   */
  banner(text, kind) {
    banner = typeof text === 'string' && text ? { text, kind: kind === 'warn' ? 'warn' : 'info' } : null;
  },

  /**
   * The kernel calls it every step of every scene, right after Input.poll(): toasts, layout, pointer, keys, and
   * each live screen's update().
   * @returns {void}
   */
  step() {
    tick++;
    const modalOpen = anyModal();
    for (let i = toasts.length - 1; i >= 0; i--) {
      const toast = toasts[i];
      if (modalOpen && !toast.own && !toast.now) {
        toast.elapsed = 0;
        toast.y = -1;
        continue;
      } // news waits for the modal screen to close
      toast.elapsed += FIXED_STEP;
      if (toast.elapsed >= toast.duration) toasts.splice(i, 1);
    }
    live.length = 0;
    for (let i = stack.length - 1; i >= 0; i--) {
      live.push(stack[i]);
      if (stack[i].definition.modal) break;
    }
    for (let i = live.length - 1; i >= 0; i--) {
      const openScreen = live[i];
      if (!openScreen.isOpen) continue;
      openScreen.time += FIXED_STEP;
      if (openScreen.pressTimer > 0) openScreen.pressTimer -= FIXED_STEP;
      layout(openScreen);
    }
    syncContext();
    if (pending.length) runPending();
    pointer();
    const top = keyScreen();
    if (top && top.isOpen && live.indexOf(top) >= 0) keys(top);
    for (let i = live.length - 1; i >= 0; i--) {
      const openScreen = live[i];
      if (openScreen.isOpen) {
        guard(openScreen, 'update', openScreen, FIXED_STEP);
        if (openScreen.isOpen) settleFocus(openScreen, false);
      }
    }
    syncContext();
  },
  /**
   * The kernel calls it every render, after the world. Paints only.
   * @param {CanvasRenderingContext2D} ctx the canvas
   * @returns {void}
   */
  draw(ctx) {
    Widgets.titleTop = Infinity; // Widgets.title notes where this frame's titles are
    for (let i = 0; i < stack.length; i++) {
      const openScreen = stack[i];
      const dim = openScreen.definition.dim || 0;
      if (dim > 0) {
        ctx.globalAlpha = dim;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
        ctx.globalAlpha = 1;
      }
      if (typeof openScreen.definition.draw === 'function') {
        try {
          openScreen.definition.draw(ctx, openScreen);
        } catch (error) {
          Log.error('screen "' + openScreen.id + '" draw: ' + messageOf(error));
        }
      } else openScreen.drawWidgets(ctx);
    }
    if (banner || toasts.length) drawNotices(ctx);
  },

  /**
   * For tests and the debug API (ARCHITECTURE 3.23). Acts in the next step, as if the widget had been confirmed.
   * @param {string} id the widget id
   * @param {boolean|number|string} [value] the new value for a toggle, slider or text input, the index for a choice,
   *   tabs or list
   * @returns {boolean} true when a live screen has that widget now
   */
  activate(id, value) {
    pending.push({ id: String(id), argument: value });
    for (let i = stack.length - 1; i >= 0; i--) {
      if (stack[i].item(id)) return true;
      if (stack[i].definition.modal) break;
    }
    return false;
  },
  /**
   * What the UI shows, for tests and the debug API.
   * @returns {{ open: string[], top: string | null, modal: boolean, pausing: boolean, focused: string | null,
   *   editing: string | null, widgets: { screen: string, id: string, kind: string, text: string, x: number, y: number,
   *   w: number, h: number, disabled: boolean, value: unknown, index: number | null }[], toasts: string[],
   *   toastY: number[], held: string[], banner: string | null, bannerH: number }} open: the screen ids, bottom first;
   *   toasts: the ones that show; toastY: the top of each as last drawn, 34 high, -1 not drawn yet; held: toasts
   *   waiting for a modal screen to close; bannerH: the banner's height as last drawn, 0 without one
   */
  snapshot() {
    const top = keyScreen(),
      modal = anyModal();
    /** @type {ReturnType<typeof UI.snapshot>} */
    const out = {
      open: [],
      top: UI.top,
      modal,
      pausing: UI.pausing,
      focused: top ? top.focusId : null,
      editing: top ? top.editing : null,
      widgets: [],
      toasts: [],
      toastY: [],
      held: [],
      banner: banner ? banner.text : null,
      bannerH: banner ? bannerHeight : 0,
    };
    for (let i = 0; i < stack.length; i++) out.open.push(stack[i].id);
    for (let i = stack.length - 1; i >= 0; i--) {
      const openScreen = stack[i];
      for (let j = 0; j < openScreen.itemCount; j++) {
        const item = openScreen.items[j];
        out.widgets.push({
          screen: openScreen.id,
          id: item.id,
          kind: item.kind,
          text: item.text,
          x: item.x,
          y: item.y,
          w: item.w,
          h: item.h,
          disabled: item.disabled,
          value: item.kind === 'toggle' || item.kind === 'slider' || item.kind === 'textInput' ? item.value : null,
          index: item.kind === 'choice' || item.kind === 'tabs' || item.kind === 'list' ? item.index : null,
        });
      }
      if (openScreen.definition.modal) break;
    }
    for (let i = 0; i < toasts.length; i++) {
      const toast = toasts[i];
      if (modal && !toast.own && !toast.now) out.held.push(toast.text);
      else {
        out.toasts.push(toast.text);
        out.toastY.push(toast.y);
      }
    }
    return out;
  },
};

/**
 * Draws the banner and the toasts that show.
 * @param {CanvasRenderingContext2D} ctx the canvas
 */
function drawNotices(ctx) {
  const palette = Palette.ui;
  if (!dimColors) dimColors = { warn: Widgets.rgba(palette.danger, 0.92), info: Widgets.rgba(palette.ink, 0.9) };
  TOAST_STYLE.color = palette.parchment;
  BANNER_STYLE.color = palette.parchment;
  let y = 8;
  const modal = anyModal();
  if (banner) {
    // 28 px high. A modal screen's title that starts under it (the journal's at 16, the create screen's at 18) would
    // lose the top of its letters, so there the strip ends 4 px under the title's top, never thinner than 20
    // (ARCHITECTURE 3.19: the banner gives way to a modal title). The letters of a title start 7 px under its top.
    const height = (bannerHeight =
      modal && Widgets.titleTop < 28 ? clamp(Math.floor(Widgets.titleTop) + 4, 20, 28) : 28);
    ctx.fillStyle = dimColors[banner.kind];
    ctx.fillRect(0, 0, VIEW_WIDTH, height);
    ctx.fillStyle = palette.brassLight;
    ctx.fillRect(0, height, VIEW_WIDTH, 1.5);
    TextDraw.draw(ctx, banner.text, VIEW_WIDTH / 2, height / 2 + 1, BANNER_STYLE);
    y = height + 10;
  }
  let count = 0;
  for (let i = 0; i < toasts.length; i++) if (!modal || toasts[i].own || toasts[i].now) count++;
  // Under a modal screen: above its title when they all fit there, else at the bottom of the view, over the key line.
  if (modal && y + count * TOAST_GAP - 6 > Widgets.titleTop) y = VIEW_HEIGHT - 2 - count * TOAST_GAP;
  for (let i = 0; i < toasts.length; i++) {
    const toast = toasts[i];
    if (modal && !toast.own && !toast.now) continue;
    const width = Math.min(560, Math.ceil(TextDraw.measure(toast.text, TOAST_STYLE)) + (toast.icon ? 62 : 32));
    const alpha =
      toast.elapsed < 0.15
        ? toast.elapsed / 0.15
        : toast.duration - toast.elapsed < 0.3
          ? Math.max(0, (toast.duration - toast.elapsed) / 0.3)
          : 1;
    const x = Math.round((VIEW_WIDTH - width) / 2);
    ctx.globalAlpha = alpha;
    Widgets.panel(ctx, x, y, width, 34, 'tooltip');
    if (toast.icon) Widgets.icon(ctx, toast.icon, x + 22, y + 17, 24);
    TextDraw.draw(ctx, toast.text, x + (toast.icon ? 44 : 16), y + 18, TOAST_STYLE);
    ctx.globalAlpha = 1;
    toast.y = y;
    y += TOAST_GAP;
  }
}

UI.define('confirm', CONFIRM);

// The spine reaches the UI through the Cue seam (src/core/cue.js): the title and play scenes run 'ui.step' after
// Input.poll() and 'ui.draw' as the last layer; 'screen' and 'toast' are how spine code opens a screen or shows a
// line.
let installed = false;
/**
 * Binds the UI to the Cue seam. Boot calls it once, before the registry is locked (src/main.js); later calls do
 * nothing.
 * @returns {void}
 */
export function install() {
  if (installed) return;
  installed = true;
  /**
   * The 'screen' cue: opens a screen.
   * @param {string} id the screen id
   * @param {Record<string, unknown>} [params] its params
   */
  const open = function (id, params) {
    UI.open(id, params);
  };
  /**
   * The 'ui.draw' cue: draws the screens.
   * @param {CanvasRenderingContext2D} ctx the canvas
   */
  const draw = function (ctx) {
    UI.draw(ctx);
  };
  const bare = noScreens();
  Cue.bind('toast', function (text, kind) {
    UI.toast(text, kind ? { kind } : null);
  });
  Cue.bind('ui.step', function () {
    UI.step();
  });
  // In a build without screens the title scene keeps its own plain title and its Enter key: the UI
  // takes the last layer and the screen requests only while the play scene runs.
  if (!bare) {
    Cue.bind('screen', open);
    Cue.bind('ui.draw', draw);
  }
  // Play begins: the menus go, the HUD comes. Back at the title: only the title stays.
  // The game is left for good (quit to the title, or another save loaded over it): the news that was waiting
  // behind a menu goes with it. What a menu said itself, and a warning, stay.
  Events.on('room:leave', function (pos) {
    if (pos && pos.to === '') {
      for (let i = toasts.length - 1; i >= 0; i--) if (!toasts[i].own && !toasts[i].now) toasts.splice(i, 1);
    }
  });
  Events.on('scene:change', function (pos) {
    const play = pos.to === 'play';
    if (bare) {
      Cue.bind('screen', play ? open : null);
      Cue.bind('ui.draw', play ? draw : null);
    }
    if (play) {
      // What the kernel itself put up while the first room was built (a boss intro's overlay) stays, above the HUD.
      for (let i = stack.length - 1; i >= 0; i--) {
        if (!builtin[stack[i].id] || stack[i].definition.modal) UI.close(stack[i].id);
      }
      baseContext = null;
      if (definitionOf('hud') && UI.open('hud')) {
        const hud = stack.pop(); // the screen it just opened, on top
        if (hud) stack.unshift(hud);
      }
    } else UI.closeAll(pos.to);
  });
}
