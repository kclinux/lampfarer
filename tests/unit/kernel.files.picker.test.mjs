// The import file picker of the file seam (src/core/platform/files-web.js, ARCHITECTURE 3.22): `done` is called
// exactly once, and only by the input's own events. In a browser that never sends the input's `cancel` event nothing
// guesses that the picker closed, so a file chosen late is still read (the screen's Back is the way out there:
// tests/e2e/ui.flow.mjs). A fake page stands in for the browser: an input element, the window's focus event, and a
// list of the timers asked for (none should be).
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/kernel.files.picker.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeFiles } from '../../src/core/platform/files-web.js';

// A minimal event target: listeners by event name.
function target() {
  /** @type {Map<string, Set<() => void>>} */
  const byEvent = new Map();
  return {
    /**
     * @param {string} name the event
     * @param {() => void} fn the listener
     */
    addEventListener(name, fn) {
      let listeners = byEvent.get(name);
      if (!listeners) byEvent.set(name, (listeners = new Set()));
      listeners.add(fn);
    },
    /**
     * @param {string} name the event
     * @param {() => void} fn the listener
     */
    removeEventListener(name, fn) {
      byEvent.get(name)?.delete(fn);
    },
    /** @param {string} name the event to fire */
    fire(name) {
      for (const listener of [...(byEvent.get(name) || [])]) listener();
    },
    /**
     * @param {string} name the event
     * @returns {number} how many listeners it has
     */
    count(name) {
      return byEvent.get(name)?.size ?? 0;
    },
  };
}
/** @typedef {ReturnType<typeof target> & { files: unknown[], clicked: number, click: () => void }} FakeInput */

// The fake page: the one input the picker makes, the window, and the timers `later` was asked for.
function page() {
  const fakeWindow = target();
  /** @type {{ fn: () => void, seconds: number }[]} */
  const timers = [];
  /** @type {FakeInput | null} */
  let input = null;
  globalThis.window = /** @type {Window & typeof globalThis} */ (/** @type {unknown} */ (fakeWindow)); // events only
  // A stand-in with only what the code under test calls.
  globalThis.document = /** @type {Document} */ (
    /** @type {unknown} */ ({
      createElement(/** @type {string} */ tag) {
        assert.equal(tag, 'input');
        input = /** @type {FakeInput} click is added next */ (
          Object.assign(target(), { files: /** @type {unknown[]} */ ([]), clicked: 0 })
        );
        input.click = function () {
          /** @type {FakeInput} */ (input).clicked++;
        };
        return input;
      },
    })
  );
  const files = makeFiles(
    () => 0,
    (fn, seconds) => timers.push({ fn, seconds }),
  );
  return {
    files,
    fakeWindow,
    timers,
    get input() {
      assert.ok(input, 'the picker made its input');
      return input;
    },
  };
}
/**
 * Starts a pick and records every answer.
 * @param {ReturnType<typeof page>} fakePage the page
 * @returns {[string | null, string][]} each answer: the text and the reason
 */
function pick(fakePage) {
  /** @type {[string | null, string][]} */
  const answers = [];
  fakePage.files.pickText(1000, (text, reason) => answers.push([text, reason]));
  assert.equal(fakePage.input.clicked, 1, 'the picker is opened');
  return answers;
}

test('the cancel event answers none at once, once only', () => {
  const fakePage = page();
  const answers = pick(fakePage);
  fakePage.input.fire('cancel');
  assert.deepEqual(answers, [[null, 'none']]);
  fakePage.fakeWindow.fire('focus');
  fakePage.input.fire('cancel');
  fakePage.input.fire('change');
  assert.deepEqual(answers, [[null, 'none']], 'done is called once only');
});

test('a browser with no cancel event: the focus coming back answers nothing, and a file chosen late is still read', () => {
  const fakePage = page();
  const answers = pick(fakePage);
  assert.equal(fakePage.fakeWindow.count('focus'), 0, 'the picker does not watch the window');
  // The window gets its focus back while the picker is still open, and time passes.
  fakePage.fakeWindow.fire('blur');
  fakePage.fakeWindow.fire('focus');
  assert.equal(fakePage.timers.length, 0, 'no timer guesses that the picker closed');
  assert.deepEqual(answers, [], 'no answer: the pick is still open');
  // Then the player chooses a file. It is read and answered.
  const savedReader = globalThis.FileReader;
  /** A reader that gives the stand-in file's text at once. */
  class FakeReader {
    /** @type {string | null} */
    result = null;
    /** @type {(() => void) | null} */
    onload = null;
    /** @type {(() => void) | null} */
    onerror = null;
    /** @param {{ text: string }} file the stand-in file */
    readAsText(file) {
      this.result = file.text;
      if (this.onload) this.onload();
    }
  }
  globalThis.FileReader = /** @type {typeof FileReader} */ (/** @type {unknown} */ (FakeReader));
  try {
    fakePage.input.files = [{ size: 9, text: '{"a":"b"}' }];
    fakePage.input.fire('change');
  } finally {
    globalThis.FileReader = savedReader;
  }
  assert.deepEqual(answers, [['{"a":"b"}', 'ok']]);
});

test('a picker closed without a file in a browser that sends change with no file answers none', () => {
  const fakePage = page();
  const answers = pick(fakePage);
  fakePage.input.fire('change');
  assert.deepEqual(answers, [[null, 'none']]);
});

test('a file chosen: the change event answers for it (here: too big, refused before any read)', () => {
  const fakePage = page();
  const answers = pick(fakePage);
  fakePage.input.files = [{ size: 2000 }];
  fakePage.fakeWindow.fire('focus');
  assert.deepEqual(answers, [], 'a chosen file is not a cancel');
  fakePage.input.fire('change');
  assert.deepEqual(answers, [[null, 'size']]);
});
