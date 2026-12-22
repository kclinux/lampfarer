// The raw input seam (ARCHITECTURE 3.3 and 3.22): keyboard, mouse and gamepad state for Input to sample once per step.
// Keys by event.code, text by event.key.
// Codes: keyboard event.code, 'Mouse0' 'Mouse1' 'Mouse2', 'Pad0'..'Pad16' (standard mapping).
import { VIEW_WIDTH, VIEW_HEIGHT } from '../const.js';

/** @type {Record<string, boolean>} */
const down = Object.create(null);
/** @type {{ code: string, down: boolean }[]} */
const edges = []; // { code, down } since the last sample
/** @type {string[]} */
const text = [];
let mouseX = VIEW_WIDTH / 2,
  mouseY = VIEW_HEIGHT / 2,
  wheel = 0;
let last = 'kbm';
/** @type {HTMLElement | null} */
let canvasElement = null;
/** The standard mapping's 17 buttons (W3C Gamepad, "Remapping"): Pad0 to Pad16. */
const PAD_BUTTONS = 17;
/** @type {boolean[]} each pad button as the last sample read it */
const padDown = new Array(PAD_BUTTONS).fill(false);
/** The index (Gamepad.index) of the pad the last sample read, or -1 when it read none. */
let padIndex = -1;
/** @type {(() => void)[]} */
const gestures = [];
/** @type {((code: string) => void) | null} */
let keyHook = null;
/** @type {((code: string) => boolean) | null} whether the game reads a key code now; null: as if it reads them all */
let keyUsed = null;
/**
 * The keys whose browser action (scrolling, going back, moving the focus) the page stops. Tab is stopped only while
 * the game reads it (keyUsed), so a keyboard user can always move the focus off the page with it where the game does
 * not use it (WCAG 2.1, 2.1.2 No Keyboard Trap).
 * @type {Record<string, number>}
 */
const BLOCK = { Tab: 1, Space: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Backspace: 1 };
/**
 * Whether the page stops a key's browser action.
 * @param {string} code the key's event.code
 * @returns {boolean} true for a key of BLOCK, but Tab while the game does not read it
 */
function blocked(code) {
  if (!BLOCK[code]) return false;
  return code !== 'Tab' || !keyUsed || keyUsed(code);
}

/**
 * Records a code going down or up, as an edge for the next sample.
 * @param {string} code the code
 * @param {boolean} on true: down
 */
function set(code, on) {
  if (!!down[code] === on) return;
  if (on) down[code] = true;
  else delete down[code];
  if (edges.length < 256) edges.push({ code, down: on });
}
/**
 * Lets go of every pad button the last sample held, as edges for the next sample. Called when the pad that was read
 * is gone (disconnected, or no longer listed) and when the window loses focus: a pad that stops reporting must not
 * leave its buttons held.
 */
function releasePad() {
  for (let i = 0; i < PAD_BUTTONS; i++) {
    if (padDown[i]) {
      padDown[i] = false;
      set('Pad' + i, false);
    }
  }
}
/**
 * The first connected pad with the standard mapping (W3C Gamepad, "Remapping"), or null.
 * @returns {Gamepad | null} the pad; null when there is none, or the browser cannot list them
 */
function findPad() {
  try {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : null;
    for (let i = 0; pads && i < pads.length; i++) {
      const gamepad = pads[i];
      if (gamepad && gamepad.connected && gamepad.mapping === 'standard') return gamepad;
    }
  } catch {
    // A gamepad that cannot be read counts as no gamepad for this sample.
  }
  return null;
}
/**
 * Reads the pad: its sticks into axes, and its buttons as edges for the next sample. A pad that is gone, or a different
 * one from the last sample, lets go of every button the last sample held.
 * @param {number[]} axes the sample's four stick axes, set to 0 by the caller; filled from the pad
 */
function samplePad(axes) {
  const pad = findPad();
  if (!pad || pad.index !== padIndex) releasePad();
  padIndex = pad ? pad.index : -1;
  if (!pad) return;
  for (let i = 0; i < 4 && i < pad.axes.length; i++) axes[i] = pad.axes[i] || 0;
  for (let i = 0; i < PAD_BUTTONS; i++) {
    const button = i < pad.buttons.length ? pad.buttons[i] : null;
    const on = !!button && (button.pressed || button.value > 0.5);
    if (on === padDown[i]) continue;
    padDown[i] = on;
    set('Pad' + i, on);
    if (on) last = 'pad';
  }
  for (let i = 0; i < 4; i++) if (Math.abs(axes[i]) > 0.5) last = 'pad';
}
function runGestures() {
  while (gestures.length) {
    const queued = gestures.shift();
    if (!queued) break;
    try {
      queued();
    } catch {
      // One queued job that throws must not stop the others queued for the same user gesture.
    }
  }
}
/**
 * Moves the pointer to the event's position, in view pixels.
 * @param {MouseEvent} event the pointer event
 */
function point(event) {
  if (!canvasElement) return;
  const rect = canvasElement.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    mouseX = ((event.clientX - rect.left) / rect.width) * VIEW_WIDTH;
    mouseY = ((event.clientY - rect.top) / rect.height) * VIEW_HEIGHT;
  }
}

/**
 * The test API's injected device (Debug.install makes it): held actions, one-step taps, a move and an aim that
 * stand in for the devices, typed text, and the frame at which each held action lets go.
 * @typedef {{ actions: Record<string, boolean>, taps: Record<string, boolean>, move: { x: number, y: number } | null,
 *   aim: { mode: string, viewX: number, viewY: number, dx: number, dy: number } | null, text: string[],
 *   releaseAt: Record<string, number> }} VirtualInput
 */
/** The browser's devices. */
export const RawInput = {
  /** @type {VirtualInput | null} Debug.install creates the injected device */
  virtual: null,
  /**
   * Starts listening: keys and focus on the window, pointer and wheel on the canvas.
   * @param {HTMLElement} canvas the game's canvas, for pointer positions in view pixels
   */
  attach(canvas) {
    canvasElement = canvas;
    window.addEventListener('keydown', function (event) {
      if (blocked(event.code)) event.preventDefault();
      if (!event.repeat) {
        set(event.code, true);
        last = 'kbm';
        if (keyHook) keyHook(event.code);
        runGestures();
      }
      if (!event.isComposing && !event.ctrlKey && !event.metaKey) {
        if (typeof event.key === 'string' && event.key.length === 1) {
          if (text.length < 64) text.push(event.key);
        } else if (event.key === 'Backspace') {
          if (text.length < 64) text.push('Backspace');
        }
      }
    });
    window.addEventListener('keyup', function (event) {
      set(event.code, false);
    });
    // Losing the focus lets go of everything held. The pad's own record is cleared with it, so a button still held
    // when the focus comes back reads as a new press at the next sample, as the pad reports it.
    window.addEventListener('blur', function () {
      releasePad();
      for (const code in down) set(code, false);
    });
    // The W3C Gamepad API's event for a pad that goes away (unplugged, a flat battery, a wireless pad asleep). The
    // sample also lets go when the pad is no longer listed; this lets go at once, for the pad that was being read.
    window.addEventListener('gamepaddisconnected', function (event) {
      if (event.gamepad && event.gamepad.index === padIndex) {
        releasePad();
        padIndex = -1;
      }
    });
    canvas.addEventListener('mousemove', function (event) {
      point(event);
      last = 'kbm';
    });
    canvas.addEventListener('mousedown', function (event) {
      point(event);
      set('Mouse' + event.button, true);
      last = 'kbm';
      runGestures();
      event.preventDefault();
    });
    window.addEventListener('mouseup', function (event) {
      set('Mouse' + event.button, false);
    });
    canvas.addEventListener(
      'wheel',
      function (event) {
        wheel += event.deltaY > 0 ? 1 : event.deltaY < 0 ? -1 : 0;
        event.preventDefault();
      },
      { passive: false },
    );
    canvas.addEventListener('contextmenu', function (event) {
      event.preventDefault();
    });
  },
  /**
   * Sets a function called with each key's code as it goes down, inside the event (for full screen, which needs the
   * user gesture).
   * @param {((code: string) => void) | null} fn the hook, or null
   */
  setKeyHook(fn) {
    keyHook = fn;
  },
  /**
   * Sets the function that says whether the game reads a key code now (Input.uses). Tab keeps its browser action, moving
   * the focus, whenever it says no.
   * @param {((code: string) => boolean) | null} fn the test, or null to stop Tab always
   */
  setKeyUsed(fn) {
    keyUsed = fn;
  },
  /**
   * Queues a job to run inside the next key or mouse press. At most 8 wait; more are dropped.
   * @param {() => void} fn the job
   */
  gesture(fn) {
    if (gestures.length < 8) gestures.push(fn);
  },
  /**
   * Copies the devices' state since the last sample into out, then starts a new sample.
   * @param {{ down: Record<string, boolean>, pressed: string[], released: string[], mouseX: number, mouseY: number, wheel: number,
   *   axes: number[], text: string[], device: string }} out filled in place; down is the live map (read only)
   */
  sample(out) {
    out.axes[0] = 0;
    out.axes[1] = 0;
    out.axes[2] = 0;
    out.axes[3] = 0;
    samplePad(out.axes);
    out.down = down;
    out.pressed.length = 0;
    out.released.length = 0;
    for (let i = 0; i < edges.length; i++) (edges[i].down ? out.pressed : out.released).push(edges[i].code);
    edges.length = 0;
    out.text.length = 0;
    for (let i = 0; i < text.length; i++) out.text.push(text[i]);
    text.length = 0;
    out.mouseX = mouseX;
    out.mouseY = mouseY;
    out.wheel = wheel;
    wheel = 0;
    out.device = last;
  },
};
