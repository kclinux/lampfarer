// Kernel requests 37 and 36 (UI kernel, K), without a browser.
// 37: news toasts wait while a modal screen is open and come back, with their full time, when it closes; a
//     warning shows at once; nothing that shows under a modal screen is drawn over its title.
// 36: ui.focus(id) keeps an id that is not declared yet until the next layout pass, then applies or drops it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
/** @typedef {import('./ui.lib.mjs').ScreenUi} ScreenUi */

/** @type {{ globalAlpha: number, lineWidth: number, [key: string | symbol]: unknown }} */
const properties = { globalAlpha: 1, lineWidth: 1 };
// Not a context, on purpose: the stand-in is handed to the code under test as one.
const ctx = /** @type {CanvasRenderingContext2D} */ (
  /** @type {unknown} */ (
    new Proxy(function () {}, {
      get(target, key) {
        if (key in properties) return properties[key];
        if (key === 'measureText') return (/** @type {unknown} */ text) => ({ width: String(text).length * 9 });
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

const { defineScreen, defineStrings } = await import('../../src/core/registry.js');
const { Log } = await import('../../src/core/errors.js');
const { Input } = await import('../../src/core/input.js');
const { Events } = await import('../../src/core/events.js');
const { Platform } = await import('../../src/core/platform/platform.js');
const { UI, install } = await import('../../src/ui/ui.js');
const { Widgets } = await import('../../src/ui/widgets.js');

Log.quiet = true;
const input = {
  actions: Object.create(null),
  taps: Object.create(null),
  move: null,
  aim: null,
  text: [],
  releaseAt: Object.create(null),
};
Platform.input.virtual = input;
/** @param {string} [tap] an action pressed for this step */
function step(tap) {
  if (tap) input.taps[tap] = true;
  Input.poll();
  UI.step();
  Input.endStep();
}
/** @param {number} count how many steps */
function steps(count) {
  for (let i = 0; i < count; i++) step();
}
const snap = () => UI.snapshot();
const TITLE_HEIGHT = 44,
  TOAST_HEIGHT = 34,
  VIEW_HEIGHT = 540;
/**
 * No toast box may share a row of pixels with the title band titleTop .. titleTop + 44.
 * @param {number} titleTop the title band's top
 * @returns {boolean} whether every toast is clear of it, and on the view
 */
function clear(titleTop) {
  return snap().toastY.every(
    (y) =>
      y >= 0 &&
      (y + TOAST_HEIGHT <= titleTop || y >= titleTop + TITLE_HEIGHT) &&
      y >= 0 &&
      y + TOAST_HEIGHT <= VIEW_HEIGHT,
  );
}

/** @type {{ want: string | null, late: boolean, pressed: string[] }} */
const focusProbe = { want: null, late: false, pressed: [] };
defineStrings('en', { 'sys.yes': 'Yes', 'sys.no': 'No' });
defineScreen('hud', { modal: false, layout() {} });
// Titles at the three heights the real screens use: high (the journal, the smith), middle (the slots), low.
defineScreen('m_high', {
  modal: true,
  pause: true,
  layout(/** @type {ScreenUi} */ ui) {
    ui.button('ok', 100, 200, 200, 40, 'OK', () => {
      UI.toast('Answer');
    });
  },
  draw(/** @type {CanvasRenderingContext2D} */ drawCtx, /** @type {ScreenUi} */ ui) {
    Widgets.title(drawCtx, 'High', 100, 16, 760);
    ui.drawWidgets(drawCtx);
  },
});
defineScreen('m_mid', {
  modal: true,
  pause: true,
  layout(/** @type {ScreenUi} */ ui) {
    ui.button('ok', 100, 200, 200, 40, 'OK', () => {});
  },
  draw(/** @type {CanvasRenderingContext2D} */ drawCtx, /** @type {ScreenUi} */ ui) {
    Widgets.title(drawCtx, 'Mid', 100, 52, 760);
    ui.drawWidgets(drawCtx);
  },
});
defineScreen('m_plain', {
  modal: true,
  layout(/** @type {ScreenUi} */ ui) {
    ui.button('ok', 100, 200, 200, 40, 'OK', () => {});
  },
});
// A screen that asks for the focus on a widget it declares only in the next layout.
defineScreen('m_focus', {
  modal: true,
  enter(/** @type {ScreenUi} */ ui) {
    if (focusProbe.want) ui.focus(focusProbe.want);
  },
  layout(/** @type {ScreenUi} */ ui) {
    ui.button('first', 100, 100, 200, 40, 'First', () => {
      focusProbe.pressed.push('first');
      focusProbe.late = true;
      ui.focus('late');
    });
    ui.button('second', 100, 150, 200, 40, 'Second', () => {
      focusProbe.pressed.push('second');
      ui.focus('never');
    });
    if (focusProbe.late) {
      ui.button('late', 100, 200, 200, 40, 'Late', () => {
        focusProbe.pressed.push('late');
      });
    }
  },
});
install();

test('37: news that is up when a modal screen opens waits, and comes back with its full time', () => {
  UI.toast('News one');
  UI.toast('News two', { duration: 3 });
  steps(60);
  UI.draw(ctx);
  assert.deepEqual(
    [snap().toasts, snap().toastY, snap().held],
    [['News one', 'News two'], [8, 48], []],
    'no modal screen: at the top, as before',
  );
  UI.open('m_high');
  step();
  UI.draw(ctx);
  assert.deepEqual(
    [snap().toasts, snap().toastY, snap().held],
    [[], [], ['News one', 'News two']],
    'held, and not drawn',
  );
  steps(600); // ten seconds in the menu: nothing runs out
  assert.deepEqual(snap().held, ['News one', 'News two']);
  UI.close('m_high');
  step();
  UI.draw(ctx);
  assert.deepEqual(
    [snap().toasts, snap().toastY, snap().held],
    [['News one', 'News two'], [8, 48], []],
    'back when it closes',
  );
  steps(140); // 2.35 s: the first one had 1.5 s left when the screen opened
  assert.deepEqual(snap().toasts, ['News one', 'News two'], 'each has its full time again');
  steps(12);
  assert.deepEqual(snap().toasts, ['News two']);
  steps(30);
  assert.deepEqual(snap().toasts, []);
});

test('37: a warning shows at once under a modal screen, and never over its title', () => {
  UI.toast('News');
  UI.open('m_high');
  step();
  UI.toast('Not saved', { kind: 'warn', duration: 5 });
  UI.draw(ctx);
  const uiState = snap();
  assert.deepEqual([uiState.toasts, uiState.held], [['Not saved'], ['News']], 'the warning shows; the news waits');
  assert.ok(clear(16), 'clear of a title at the top: ' + uiState.toastY);
  assert.equal(uiState.toastY[0], VIEW_HEIGHT - 2 - 40, 'at the bottom of the view');
  // A lower title leaves room above it for one line; two go to the bottom.
  UI.close('m_high');
  UI.open('m_mid');
  step();
  UI.draw(ctx);
  assert.deepEqual([snap().toasts, snap().toastY], [['Not saved'], [8]]);
  assert.ok(clear(52));
  UI.toast('Not saved either', { now: true });
  UI.draw(ctx);
  assert.deepEqual(snap().toasts, ['Not saved', 'Not saved either']);
  assert.ok(clear(52), 'two lines: ' + snap().toastY);
  // With the banner up, one line no longer fits above the middle title.
  UI.banner('Saving is off', 'warn');
  steps(170);
  UI.draw(ctx);
  assert.deepEqual(snap().toasts, ['Not saved']);
  assert.ok(clear(52), 'under the banner: ' + snap().toastY);
  UI.banner(null);
  // A modal screen without a title: the top, as in the game.
  UI.close('m_mid');
  UI.open('m_plain');
  step();
  UI.draw(ctx);
  assert.deepEqual([snap().toasts, snap().toastY, snap().held], [['Not saved'], [8], ['News']]);
  // A warning that was up before the screen opened stays up too.
  UI.close('m_plain');
  steps(400);
  assert.deepEqual(snap().toasts, []);
  UI.toast('Early warning', { kind: 'warn', duration: 5 });
  step();
  UI.open('m_high');
  step();
  UI.draw(ctx);
  assert.deepEqual(snap().toasts, ['Early warning']);
  assert.ok(clear(16));
  UI.close('m_high');
  steps(400);
});

test('37: what a modal screen says itself shows at once, off the title; `hold` makes it wait', () => {
  UI.open('m_high');
  step();
  UI.activate('ok');
  step();
  UI.draw(ctx);
  assert.deepEqual([snap().toasts, snap().held], [['Answer'], []], "the screen's own answer is not held");
  assert.ok(clear(16), 'and is off the title: ' + snap().toastY);
  UI.toast('Later', { hold: true });
  UI.draw(ctx);
  assert.deepEqual([snap().toasts, snap().held], [['Answer'], ['Later']]);
  // A second modal screen on top (a question) does not hide the answer of the first.
  UI.confirm('Sure?');
  step();
  UI.draw(ctx);
  assert.deepEqual([snap().toasts, snap().held], [['Answer'], ['Later']]);
  UI.close('confirm');
  UI.close('m_high');
  step();
  UI.draw(ctx);
  assert.deepEqual([snap().toasts.slice().sort(), snap().held], [['Answer', 'Later'], []]);
  steps(200);
  assert.deepEqual(snap().toasts, []);
  // Four at most of each sort.
  for (let i = 0; i < 6; i++) UI.toast('n' + i);
  UI.open('m_high');
  for (let i = 0; i < 6; i++) UI.toast('a' + i);
  assert.deepEqual(
    [snap().held, snap().toasts],
    [
      ['n2', 'n3', 'n4', 'n5'],
      ['a2', 'a3', 'a4', 'a5'],
    ],
  );
  UI.draw(ctx);
  assert.ok(clear(16), 'four lines: ' + snap().toastY);
  UI.close('m_high');
  steps(200);
});

test('37: news of a game that is left (quit, or another save loaded) does not turn up in the next one', () => {
  UI.toast('Old news');
  UI.toast('Old warning', { kind: 'warn', duration: 9 });
  step();
  UI.open('m_high');
  step();
  UI.toast('Exported'); // the menu's own answer
  assert.deepEqual([snap().toasts, snap().held], [['Old warning', 'Exported'], ['Old news']]);
  Events.emit('room:leave', { roomId: 'a', to: 'b' }); // a door: nothing is lost
  assert.deepEqual(snap().held, ['Old news']);
  Events.emit('room:leave', { roomId: 'a', to: '' }); // Play.quitToTitle and Play.start leave the room this way
  assert.deepEqual([snap().toasts, snap().held], [['Old warning', 'Exported'], []]);
  UI.close('m_high');
  step();
  assert.deepEqual(snap().toasts, ['Old warning', 'Exported']);
  steps(600);
  assert.deepEqual(snap().toasts, []);
});

test('36: ui.focus keeps an id that is not declared yet until the next layout, then applies it or drops it', () => {
  // Asked in enter(), before any widget exists.
  focusProbe.want = 'second';
  UI.open('m_focus');
  assert.equal(snap().focused, 'second', 'asked in enter(): the first layout applies it');
  UI.close('m_focus');
  // Asked from a button for a widget that the next layout declares.
  focusProbe.want = null;
  focusProbe.late = false;
  UI.open('m_focus');
  step();
  assert.equal(snap().focused, 'first');
  step('confirm'); // First: asks for 'late', which this step's layout did not declare
  assert.deepEqual([focusProbe.pressed, snap().focused], [['first'], 'first'], 'not there yet: the focus stays');
  step();
  assert.equal(snap().focused, 'late', 'the next layout declares it: applied');
  step();
  step('confirm');
  assert.deepEqual(focusProbe.pressed, ['first', 'late'], 'and it takes the key');
  // An id that never comes is dropped after one layout: it does not jump in later.
  UI.close('m_focus');
  focusProbe.late = false;
  focusProbe.pressed.length = 0;
  UI.open('m_focus');
  step();
  step('down');
  assert.equal(snap().focused, 'second');
  step('confirm');
  assert.deepEqual(focusProbe.pressed, ['second']); // asks for 'never'
  step();
  step();
  assert.equal(snap().focused, 'second', 'dropped');
  // ... so a widget of that name declared later does not pull the focus.
  UI.close('m_focus');
  focusProbe.late = false;
  UI.open('m_focus');
  step();
  const ui = snap();
  assert.equal(ui.focused, 'first');
  UI.close('m_focus');
  assert.deepEqual(
    Log.errors.filter((error) => error.type === 'log.error'),
    [],
  );
});

// The banner (28 px) once crossed the top of the letters of a title that starts at 16 or 18 (the
// journal, the create screen). Under a modal screen with such a title the strip ends 4 px under the title's top.
test("the banner never reaches the letters of a modal screen's title", () => {
  const LETTERS = 7; // a title's letters start 7 px under its top (size 26, centered at +16)
  UI.banner('Saving is off', 'warn');
  UI.draw(ctx);
  assert.equal(snap().bannerH, 28, 'no modal screen: the full 28 px');
  UI.open('m_high');
  step();
  UI.draw(ctx); // title top 16
  assert.equal(snap().bannerH, 20);
  assert.ok(snap().bannerH + 1.5 <= 16 + LETTERS, 'the strip and its line end above the letters');
  UI.close('m_high');
  UI.open('m_mid');
  step();
  UI.draw(ctx); // title top 52: nothing to avoid
  assert.equal(snap().bannerH, 28);
  UI.close('m_mid');
  UI.open('m_plain');
  step();
  UI.draw(ctx); // no title
  assert.equal(snap().bannerH, 28);
  UI.close('m_plain');
  step();
  UI.draw(ctx);
  assert.equal(snap().bannerH, 28);
  UI.banner(null);
  UI.draw(ctx);
  assert.equal(snap().bannerH, 0, 'no banner');
});
