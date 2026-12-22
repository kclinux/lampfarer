// Input actions (ARCHITECTURE 3.3): game code reads actions such as 'shoot' or 'confirm', never keys, so keyboard,
// mouse, gamepad and the test API's virtual input all work the same. The device layer is Platform.input.
import { VIEW_WIDTH, VIEW_HEIGHT, FIXED_STEP } from './const.js';
import { Platform } from './platform/platform.js';
import { Options } from './options.js';

// The bindings: context -> action -> raw codes. 'any' applies in every context.
/** @type {Record<string, Record<string, string[]>>} */
const BINDINGS = {
  game: {
    shoot: ['Mouse0', 'Pad7'],
    skill: ['Mouse2', 'KeyQ', 'Pad6', 'Pad5'],
    dash: ['Space', 'ShiftLeft', 'ShiftRight', 'Pad0', 'Pad4'],
    interact: ['KeyE', 'Pad2'],
    hint: ['KeyH', 'Pad3'],
    reset: ['KeyR'],
    journal: ['Tab', 'KeyI', 'Pad8'],
    pause: ['Escape', 'KeyP', 'Pad9'],
  },
  menu: {
    up: ['ArrowUp', 'KeyW', 'Pad12'],
    down: ['ArrowDown', 'KeyS', 'Pad13'],
    left: ['ArrowLeft', 'KeyA', 'Pad14'],
    right: ['ArrowRight', 'KeyD', 'Pad15'],
    confirm: ['Enter', 'NumpadEnter', 'Space', 'Mouse0', 'Pad0'],
    cancel: ['Escape', 'Backspace', 'Pad1'],
    tabPrev: ['KeyQ', 'Pad4'],
    tabNext: ['KeyE', 'Pad5'],
    journal: ['Tab', 'KeyI', 'Pad8'],
    pause: ['KeyP', 'Pad9'],
  },
  dialogue: {
    confirm: ['Enter', 'NumpadEnter', 'Space', 'Mouse0', 'KeyE', 'Pad0'],
    cancel: ['Escape', 'Backspace', 'Pad1'],
    up: ['ArrowUp', 'KeyW', 'Pad12'],
    down: ['ArrowDown', 'KeyS', 'Pad13'],
  },
  cutscene: { pause: ['Escape', 'KeyP', 'Pad9'], skip: ['Enter', 'NumpadEnter', 'Space', 'Pad0'] },
  text: { confirm: ['Enter', 'NumpadEnter'], cancel: ['Escape'] },
  any: { mute: ['KeyM'] },
};
// The short label of a code in key hints; a code not listed shows its own name ('KeyQ' shows 'Q').
/** @type {Record<string, string>} */
const LABEL = {
  Mouse0: 'LMB',
  Mouse2: 'RMB',
  Space: 'Space',
  ShiftLeft: 'Shift',
  Enter: 'Enter',
  Escape: 'Esc',
  Tab: 'Tab',
  Backspace: 'Bksp',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Pad0: 'A',
  Pad1: 'B',
  Pad2: 'X',
  Pad3: 'Y',
  Pad4: 'LB',
  Pad5: 'RB',
  Pad6: 'LT',
  Pad7: 'RT',
  Pad8: 'View',
  Pad9: 'Menu',
  Pad12: 'D-up',
  Pad13: 'D-down',
  Pad14: 'D-left',
  Pad15: 'D-right',
};
const ACTIONS = [
  'shoot',
  'skill',
  'dash',
  'interact',
  'hint',
  'reset',
  'journal',
  'pause',
  'mute',
  'up',
  'down',
  'left',
  'right',
  'confirm',
  'cancel',
  'tabPrev',
  'tabNext',
  'skip',
];

const raw = {
  down: Object.create(null),
  pressed: /** @type {string[]} */ ([]),
  released: /** @type {string[]} */ ([]),
  mouseX: VIEW_WIDTH / 2,
  mouseY: VIEW_HEIGHT / 2,
  wheel: 0,
  axes: [0, 0, 0, 0],
  text: /** @type {string[]} */ ([]),
  device: 'kbm',
};
const states = Object.create(null); // action -> { down, pressed, released, held, consumed }
for (const action of ACTIONS) {
  states[action] = {
    raw: false,
    down: false,
    pressed: false,
    released: false,
    held: 0,
    consumed: false,
    blocked: false,
  };
}
/** The binding context in force: a key of BINDINGS other than 'any'. */
let bindingContext = 'game';
let stickDir = 0; // menu navigation from the stick: last direction index
/** @type {{ kind: 'key'|'mouse'|'pad', label: string }} */
const hintOut = { kind: 'key', label: '' };

/**
 * The codes bound to an action in the current context, or null when it has none here.
 * @param {string} action the action name
 * @returns {string[] | null} the codes, or null
 */
function codesOf(action) {
  return (BINDINGS[bindingContext] && BINDINGS[bindingContext][action]) || BINDINGS.any[action] || null;
}
/**
 * Whether any of the codes is in a list.
 * @param {string[]} list the codes pressed or released this step
 * @param {string[]} codes the action's codes
 * @returns {boolean} true when one is in the list
 */
function anyIn(list, codes) {
  for (let i = 0; i < codes.length; i++) if (list.indexOf(codes[i]) >= 0) return true;
  return false;
}
/**
 * Whether any of the codes is held down.
 * @param {string[]} codes the action's codes
 * @returns {boolean} true when one is down
 */
function anyDown(codes) {
  for (let i = 0; i < codes.length; i++) if (raw.down[codes[i]]) return true;
  return false;
}

/**
 * Updates every action's state from this step's sample: down, pressed, released and how long it has been held. A key
 * held across a context change stays blocked until it is let go or pressed again (setContext).
 * @param {import('./platform/input-web.js').VirtualInput | null} virtual the test API's injected device, if any
 */
function updateActions(virtual) {
  for (let i = 0; i < ACTIONS.length; i++) {
    const action = ACTIONS[i],
      state = states[action],
      codes = codesOf(action);
    const was = state.raw;
    let down = false,
      pressed = false;
    if (codes) {
      down = anyDown(codes);
      pressed = anyIn(raw.pressed, codes);
    }
    if (virtual && virtual.actions[action]) down = true;
    if (virtual && virtual.taps[action]) {
      pressed = true;
      virtual.taps[action] = false;
    }
    state.raw = down || pressed;
    state.consumed = false;
    if (state.blocked) {
      if (pressed || !down) state.blocked = false;
      if (!pressed) {
        state.down = false;
        state.pressed = false;
        state.released = false;
        state.held = 0;
        continue;
      }
    }
    state.pressed = pressed || (down && !was);
    state.released = was && !down && !pressed;
    state.down = down || pressed;
    state.held = state.down ? (was ? state.held + FIXED_STEP : 0) : 0;
  }
}
/**
 * The move axis, in the game context only: the keys and the left stick (past a small dead zone) add up, the virtual
 * device replaces both, and the result is at most 1 long. Elsewhere it is 0.
 * @param {import('./platform/input-web.js').VirtualInput | null} virtual the test API's injected device, if any
 */
function updateMove(virtual) {
  let x = 0,
    y = 0;
  if (bindingContext === 'game') {
    if (raw.down.KeyA || raw.down.ArrowLeft) x -= 1;
    if (raw.down.KeyD || raw.down.ArrowRight) x += 1;
    if (raw.down.KeyW || raw.down.ArrowUp) y -= 1;
    if (raw.down.KeyS || raw.down.ArrowDown) y += 1;
    const leftX = raw.axes[0],
      leftY = raw.axes[1];
    if (leftX * leftX + leftY * leftY > 0.04) {
      x += leftX;
      y += leftY;
    }
    if (virtual && virtual.move) {
      x = virtual.move.x;
      y = virtual.move.y;
    }
    const len = Math.sqrt(x * x + y * y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
  }
  Input.move.x = x;
  Input.move.y = y;
}
/**
 * The aim: the right stick past its dead zone aims by direction; otherwise a mouse user aims at the pointer. The
 * virtual device replaces both.
 * @param {import('./platform/input-web.js').VirtualInput | null} virtual the test API's injected device, if any
 */
function updateAim(virtual) {
  const rightX = raw.axes[2],
    rightY = raw.axes[3],
    rightLength = Math.sqrt(rightX * rightX + rightY * rightY);
  if (rightLength > 0.25) {
    Input.aim.mode = 'stick';
    Input.aim.dx = rightX / rightLength;
    Input.aim.dy = rightY / rightLength;
  } else if (raw.device === 'kbm') Input.aim.mode = 'mouse';
  Input.aim.viewX = raw.mouseX;
  Input.aim.viewY = raw.mouseY;
  if (virtual && virtual.aim) {
    Input.aim.mode = virtual.aim.mode;
    if (virtual.aim.mode === 'mouse') {
      Input.aim.viewX = virtual.aim.viewX;
      Input.aim.viewY = virtual.aim.viewY;
    } else {
      Input.aim.dx = virtual.aim.dx;
      Input.aim.dy = virtual.aim.dy;
    }
  }
}
/** The pointer: the left mouse button and the wheel, at the aim's view point. */
function updatePointer() {
  const pointer = Input.pointer;
  const pointerDown = !!raw.down.Mouse0;
  pointer.pressed = raw.pressed.indexOf('Mouse0') >= 0;
  pointer.released = raw.released.indexOf('Mouse0') >= 0;
  pointer.down = pointerDown;
  pointer.x = Input.aim.viewX;
  pointer.y = Input.aim.viewY;
  pointer.wheel = raw.wheel;
}
/** Menu navigation from the left stick in menus and dialogue: one press of up, down, left or right per push. */
function updateMenuStick() {
  if (bindingContext === 'menu' || bindingContext === 'dialogue') {
    const leftX = raw.axes[0],
      leftY = raw.axes[1];
    let dir = 0;
    if (leftY < -0.6) dir = 1;
    else if (leftY > 0.6) dir = 2;
    else if (leftX < -0.6) dir = 3;
    else if (leftX > 0.6) dir = 4;
    if (dir !== stickDir) {
      stickDir = dir;
      if (dir) {
        const state = states[dir === 1 ? 'up' : dir === 2 ? 'down' : dir === 3 ? 'left' : 'right'];
        state.pressed = true;
        state.down = true;
      }
    }
  } else stickDir = 0;
}
/**
 * The text typed this step, in the text context only, the virtual device's after the keyboard's.
 * @param {import('./platform/input-web.js').VirtualInput | null} virtual the test API's injected device, if any
 */
function updateText(virtual) {
  Input.text.length = 0;
  if (bindingContext === 'text') {
    for (let i = 0; i < raw.text.length; i++) Input.text.push(raw.text[i]);
    if (virtual) {
      for (let i = 0; i < virtual.text.length; i++) Input.text.push(virtual.text[i]);
      virtual.text.length = 0;
    }
  }
}

/** The actions, the move and aim axes, the pointer and typed text, sampled once per step. */
export const Input = {
  move: { x: 0, y: 0 },
  aim: { mode: 'mouse', viewX: VIEW_WIDTH / 2, viewY: VIEW_HEIGHT / 2, dx: 1, dy: 0 },
  pointer: { x: VIEW_WIDTH / 2, y: VIEW_HEIGHT / 2, down: false, pressed: false, released: false, wheel: 0 },
  device: 'kbm',
  text: /** @type {string[]} */ ([]),
  /**
   * The binding context in force.
   * @returns {string} 'game', 'menu', 'dialogue', 'cutscene' or 'text'
   */
  get context() {
    return bindingContext;
  },
  /**
   * Changes the binding context. The play mode sets it.
   * @param {string} context 'game', 'menu', 'dialogue', 'cutscene' or 'text'
   */
  setContext(context) {
    if (context === bindingContext) return;
    bindingContext = context;
    // A key held across a context change does not fire in the new context until it is pressed again.
    for (let i = 0; i < ACTIONS.length; i++) {
      const state = states[ACTIONS[i]],
        codes = codesOf(ACTIONS[i]);
      const held = !!codes && anyDown(codes);
      state.blocked = held;
      state.raw = held;
      state.down = false;
      state.pressed = false;
      state.released = false;
      state.held = 0;
      state.consumed = false;
    }
  },
  /**
   * Whether an action is held now and not consumed.
   * @param {string} action the action name
   * @returns {boolean} true while held
   */
  down(action) {
    const state = states[action];
    return !!state && state.down && !state.consumed;
  },
  /**
   * Whether an action went down this step and was not consumed. A tap between two steps is never lost: it is reported
   * on the next step, and play reads its presses on every step, a step frozen by a hit-stop too (ARCHITECTURE 2.5).
   * @param {string} action the action name
   * @returns {boolean} true on the step of the press
   */
  pressed(action) {
    const state = states[action];
    return !!state && state.pressed && !state.consumed;
  },
  /**
   * Whether an action was let go this step.
   * @param {string} action the action name
   * @returns {boolean} true on the step of the release
   * @testSeam
   */
  released(action) {
    const state = states[action];
    return !!state && state.released;
  },
  /**
   * Hides this step's press of an action from everyone who reads it afterwards.
   * @param {string} action the action name
   */
  consume(action) {
    const state = states[action];
    if (state) state.consumed = true;
  },
  /**
   * How long an action has been held.
   * @param {string} action the action name
   * @returns {number} seconds since the press, or 0 when not held or consumed
   */
  held(action) {
    const state = states[action];
    return state && state.down && !state.consumed ? state.held : 0;
  },
  /**
   * What to draw for an action's key hint, following the keyHints option. The returned object is reused by the next
   * call, so copy what you keep.
   * @param {string} action the action name
   * @returns {{ kind: 'key'|'mouse'|'pad', label: string }} the kind of control and its short label
   */
  hint(action) {
    const codes =
      BINDINGS.game[action] ||
      BINDINGS.menu[action] ||
      BINDINGS.dialogue[action] ||
      BINDINGS.cutscene[action] ||
      BINDINGS.any[action] ||
      [];
    const want = Options.get('keyHints') === 'auto' ? Input.device : Options.get('keyHints');
    let code = '';
    for (let i = 0; i < codes.length; i++) {
      const pad = codes[i].startsWith('Pad');
      if (pad === (want === 'pad')) {
        code = codes[i];
        break;
      }
    }
    if (!code && codes.length) code = codes[0];
    hintOut.kind = code.startsWith('Pad') ? 'pad' : code.startsWith('Mouse') ? 'mouse' : 'key';
    hintOut.label = LABEL[code] || (code.startsWith('Key') ? code.slice(3) : code);
    return hintOut;
  },
  /**
   * Whether the binding context in force reads a key or button code: one of its own bindings, or of those of every
   * context. The page lets Tab move the focus off the game where this says no (src/core/platform/input-web.js).
   * @param {string} code the code, such as 'Tab'
   * @returns {boolean} true when an action of this context is bound to it
   */
  uses(code) {
    const own = BINDINGS[bindingContext] || {};
    for (const action in own) if (own[action].indexOf(code) >= 0) return true;
    for (const action in BINDINGS.any) if (BINDINGS.any[action].indexOf(code) >= 0) return true;
    return false;
  },
  /** Samples the devices and the virtual input and updates every action: the first thing in every step. */
  poll() {
    Platform.input.sample(raw);
    const virtual = Platform.input.virtual;
    Input.device = raw.device;
    updateActions(virtual);
    updateMove(virtual);
    updateAim(virtual);
    updatePointer();
    updateMenuStick();
    updateText(virtual);
  },
  /** Clears this step's presses and releases: the last thing in every step. */
  endStep() {
    for (let i = 0; i < ACTIONS.length; i++) {
      const state = states[ACTIONS[i]];
      state.pressed = false;
      state.released = false;
    }
    Input.pointer.pressed = false;
    Input.pointer.released = false;
    Input.pointer.wheel = 0;
  },
};
