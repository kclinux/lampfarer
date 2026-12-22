// The raw input seam's gamepad (src/core/platform/input-web.js, ARCHITECTURE 3.3 and 3.22): a button held when the
// pad goes away, or when the window loses its focus, must not stay held. A fake window and a fake
// navigator.getGamepads stand in for the browser (W3C Gamepad API: a disconnected pad is no longer listed, and the
// window gets `gamepaddisconnected`).
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/kernel.input-web.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RawInput } from '../../src/core/platform/input-web.js';

/** @type {Map<string, ((event: unknown) => void)[]>} the window's listeners by event name */
const listeners = new Map();
const fakeWindow = {
  /**
   * @param {string} name the event
   * @param {(event: unknown) => void} fn the listener
   */
  addEventListener(name, fn) {
    listeners.set(name, [...(listeners.get(name) || []), fn]);
  },
};
/**
 * Sends an event to the window's listeners.
 * @param {string} name the event
 * @param {unknown} [event] the event object
 */
function fire(name, event = {}) {
  for (const fn of listeners.get(name) || []) fn(event);
}
const fakeCanvas = { addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) };

/** @type {(object | null)[]} what navigator.getGamepads answers */
let pads = [];
globalThis.window = /** @type {Window & typeof globalThis} */ (/** @type {unknown} */ (fakeWindow));
// Node has a navigator of its own, with no setter: the stand-in is defined over it.
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });
RawInput.attach(/** @type {HTMLElement} */ (/** @type {unknown} */ (fakeCanvas)));

/**
 * A standard-mapping pad with some buttons held.
 * @param {number} index its Gamepad.index
 * @param {number[]} held the buttons held
 * @returns {object} the pad as getGamepads lists it
 */
function pad(index, held) {
  const buttons = [];
  for (let i = 0; i < 17; i++) buttons.push({ pressed: held.includes(i), value: held.includes(i) ? 1 : 0 });
  return { index, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons };
}
/**
 * One sample of the seam.
 * @returns {{ down: Record<string, boolean>, pressed: string[], released: string[] }} what it gave
 */
function sample() {
  const out = {
    down: {},
    pressed: /** @type {string[]} */ ([]),
    released: /** @type {string[]} */ ([]),
    mouseX: 0,
    mouseY: 0,
    wheel: 0,
    axes: [0, 0, 0, 0],
    text: /** @type {string[]} */ ([]),
    device: '',
  };
  RawInput.sample(out);
  return { down: { ...out.down }, pressed: [...out.pressed], released: [...out.released] };
}

test('a pad that is no longer listed lets go of its held button', () => {
  pads = [pad(0, [7])];
  assert.deepEqual(sample().pressed, ['Pad7']);
  pads = [];
  const after = sample();
  assert.deepEqual(after.released, ['Pad7']);
  assert.equal(after.down.Pad7, undefined, 'nothing stays held');
  for (let i = 0; i < 600; i++) assert.equal(sample().down.Pad7, undefined, 'still let go after 10 s of steps');
});

test('gamepaddisconnected lets go at once, for the pad that was read', () => {
  pads = [pad(0, [0, 7])];
  sample();
  fire('gamepaddisconnected', { gamepad: { index: 3 } }); // another pad: the one read keeps its buttons
  assert.deepEqual(sample().released, []);
  fire('gamepaddisconnected', { gamepad: { index: 0 } });
  pads = [null];
  assert.deepEqual(sample().released.sort(), ['Pad0', 'Pad7']);
});

test('blur lets go of a held pad button, and a button still held when the focus is back is seen again', () => {
  pads = [pad(0, [7])];
  assert.deepEqual(sample().pressed, ['Pad7']);
  pads = []; // a page without the focus is told of no pad
  fire('blur');
  const blurred = sample();
  assert.deepEqual(blurred.released, ['Pad7']);
  assert.equal(blurred.down.Pad7, undefined);
  pads = [pad(0, [7])]; // the focus is back and the button was held all along
  const back = sample();
  assert.deepEqual(back.pressed, ['Pad7'], 'the held button is a new press');
  assert.equal(back.down.Pad7, true);
  pads = [pad(0, [])];
  assert.deepEqual(sample().released, ['Pad7']);
});

test('blur with the pad still listed: the button is let go, then read again as held', () => {
  pads = [pad(0, [5])];
  sample();
  fire('blur');
  const next = sample();
  assert.deepEqual(next.released, ['Pad5']);
  assert.deepEqual(next.pressed, ['Pad5']);
  assert.equal(next.down.Pad5, true, 'the pad record agrees with the held map, so the button is not lost');
  pads = [pad(0, [])];
  sample();
});

test('a different pad starts with nothing held from the one before', () => {
  pads = [pad(0, [1])];
  assert.deepEqual(sample().pressed, ['Pad1']);
  pads = [null, pad(1, [])];
  const switched = sample();
  assert.deepEqual(switched.released, ['Pad1']);
  assert.equal(switched.down.Pad1, undefined);
});

test('a pad that cannot be read counts as none: nothing of it stays held', () => {
  pads = [pad(0, [2])];
  sample();
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      getGamepads() {
        throw new Error('the browser refused');
      },
    },
    configurable: true,
  });
  assert.deepEqual(sample().released, ['Pad2']);
});

/**
 * Sends a key down and up to the window's listeners, as the browser does.
 * @param {string} code the key's event.code
 * @returns {boolean} whether the page stopped the key's browser action (preventDefault)
 */
function press(code) {
  let prevented = false;
  const event = {
    code,
    key: code,
    repeat: false,
    isComposing: false,
    ctrlKey: false,
    metaKey: false,
    preventDefault() {
      prevented = true;
    },
  };
  fire('keydown', event);
  fire('keyup', event);
  sample();
  return prevented;
}

// WCAG 2.1, 2.1.2 No Keyboard Trap: Tab keeps its browser action, moving the focus, wherever the game does not read it.
test('Tab is stopped only while the game reads it; the other blocked keys always are', () => {
  pads = [];
  assert.equal(press('Tab'), true, "before the game says what it reads, Tab is the game's");
  let used = true;
  RawInput.setKeyUsed((code) => code === 'Tab' && used);
  try {
    assert.equal(press('Tab'), true, 'a context that reads Tab keeps it');
    used = false;
    assert.equal(press('Tab'), false, 'a context that does not read Tab lets it move the focus');
    assert.equal(press('Space'), true, 'Space still does not scroll the page');
    assert.equal(press('ArrowDown'), true);
    assert.equal(press('KeyA'), false, 'a key that is not blocked never was');
  } finally {
    RawInput.setKeyUsed(null);
  }
  assert.equal(press('Tab'), true);
});
