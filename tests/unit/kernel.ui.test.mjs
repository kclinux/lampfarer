// The UI kernel without a browser. The stack, which screens are live, focus and
// navigation from input actions, every widget's activation, text input, the confirm dialog, toasts,
// the play mode 'menu', and the default skin's fallbacks. tests/e2e/kernel.ui.mjs proves the same with
// a real mouse and keyboard.
import { test } from 'node:test';
import assert from 'node:assert/strict';

/** @typedef {import('./ui.lib.mjs').ScreenUi} ScreenUi */
/** @typedef {import('../../src/ui/widgets.js').WidgetRecord} WidgetRecord */

// A stand-in canvas for Node: every call is accepted, text is 9 px per character, fillText is recorded.
/** @type {unknown[]} the texts fillText was given */
const drawn = [];
/** @type {{ globalAlpha: number, lineWidth: number, [key: string | symbol]: unknown }} */
const properties = { globalAlpha: 1, lineWidth: 1 };
// Not a context, on purpose: the stand-in is handed to the code under test as one.
const ctx = /** @type {CanvasRenderingContext2D} */ (
  /** @type {unknown} */ (
    new Proxy(function () {}, {
      get(target, key) {
        if (key in properties) return properties[key];
        if (key === 'measureText') return (/** @type {unknown} */ text) => ({ width: String(text).length * 9 });
        if (key === 'fillText') {
          return (/** @type {unknown} */ text) => {
            drawn.push(text);
          };
        }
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

const { Registry: Registry, defineScreen, defineSkin, defineStrings } = await import('../../src/core/registry.js');
const { Log } = await import('../../src/core/errors.js');
const { Events } = await import('../../src/core/events.js');
const { Input } = await import('../../src/core/input.js');
const { Scenes } = await import('../../src/core/scenes.js');
const { Platform } = await import('../../src/core/platform/platform.js');
const { State } = await import('../../src/game/state.js');
const { Play } = await import('../../src/game/play.js');
const { UI, install } = await import('../../src/ui/ui.js');
const { Widgets } = await import('../../src/ui/widgets.js');

Log.quiet = true;
/** @type {import('../../src/core/platform/input-web.js').VirtualInput} */
const input = {
  actions: Object.create(null),
  taps: Object.create(null),
  move: null,
  aim: null,
  text: [],
  releaseAt: Object.create(null),
};
Platform.input.virtual = input;
/**
 * One fixed step of a scene: poll, the UI, end.
 * @param {string | null} [tap] an action pressed for this step
 * @param {[number, number, boolean?]} [click] a view point; false third: the pointer moves there without a press
 * @returns {{ shot: boolean, confirm: boolean }} whether shoot and confirm were pressed this step
 */
function step(tap, click) {
  if (tap) input.taps[tap] = true;
  if (click) input.aim = { mode: 'mouse', viewX: click[0], viewY: click[1], dx: 1, dy: 0 };
  Input.poll();
  if (click && click[2] !== false) Input.pointer.pressed = true; // the stand-in for a mouse button going down
  UI.step();
  const shot = Input.pressed('shoot'),
    confirm = Input.pressed('confirm');
  Input.endStep();
  return { shot, confirm };
}
const focused = () => UI.snapshot().focused;
/** @type {(screen?: string) => string[]} the ids of the widgets declared this step, on one screen or on all */
const ids = (screen) =>
  UI.snapshot()
    .widgets.filter((widget) => !screen || widget.screen === screen)
    .map((widget) => widget.id);

const screenLog = {
  pressesA: 0,
  pressesB: 0,
  on: false,
  volume: 0.5,
  pick: 0,
  tab: 0,
  row: 0,
  got: -1,
  name: '',
  hud: 0,
  layouts: { menu: 0, hud: 0 },
  log: /** @type {string[]} */ ([]),
};
defineStrings('en', { 'sys.yes': 'Yes', 'sys.no': 'No' });
defineScreen('title', {
  modal: true,
  layout(/** @type {ScreenUi} */ ui) {
    ui.button('start', 100, 100, 200, 40, 'Start', () => {});
  },
});
defineScreen('t_hud', {
  modal: false,
  layout(/** @type {ScreenUi} */ ui) {
    screenLog.layouts.hud++;
    ui.label('lbl', 10, 10, 'HP');
    ui.button('use', 800, 20, 120, 40, 'Use', () => {
      screenLog.hud++;
    });
  },
});
defineScreen('hud', { modal: false, layout() {} });
defineScreen('t_menu', {
  modal: true,
  pause: true,
  dim: 0.5,
  enter(/** @type {ScreenUi} */ ui, /** @type {unknown} */ params) {
    screenLog.log.push('enter ' + JSON.stringify(params));
  },
  exit() {
    screenLog.log.push('exit');
  },
  layout(/** @type {ScreenUi} */ ui) {
    screenLog.layouts.menu++;
    ui.tabs('tabs', 200, 40, 400, 36, ['One', 'Two'], screenLog.tab, (index) => {
      screenLog.tab = index;
    });
    ui.button(
      'a',
      200,
      100,
      190,
      40,
      'A',
      () => {
        screenLog.pressesA++;
      },
      { hint: 'the A button' },
    );
    ui.button(
      'b',
      410,
      100,
      190,
      40,
      'B',
      () => {
        screenLog.pressesB++;
      },
      { disabled: true },
    );
    ui.toggle('on', 200, 150, 400, 38, 'On', screenLog.on, (value) => {
      screenLog.on = value;
    });
    ui.slider('vol', 200, 196, 400, 38, 'Vol', screenLog.volume, 0, 1, 0.05, (value) => {
      screenLog.volume = value;
    });
    ui.choice('pick', 200, 242, 400, 38, 'Pick', ['x', 'y', 'z'], screenLog.pick, (index) => {
      screenLog.pick = index;
    });
    ui.textInput('name', 200, 288, 400, 38, screenLog.name, 6, /[A-Za-z]/, (value) => {
      screenLog.name = value;
    });
    ui.list('list', 200, 334, 400, 68, ['r0', 'r1', 'r2', 'r3', 'r4'], screenLog.row, (index, picked) => {
      screenLog.row = index;
      if (picked) screenLog.got = index;
    });
  },
});
defineScreen('t_bad', {
  modal: true,
  layout() {
    throw new Error('boom');
  },
  draw() {
    throw new Error('bang');
  },
});
defineScreen('t_back', {
  modal: true,
  layout(/** @type {ScreenUi} */ ui) {
    ui.button('x', 0, 0, 10, 10, 'x', () => {});
  },
  back() {
    screenLog.log.push('back');
  },
});

test('stack: open, close, top, isOpen; a modal screen owns the input context and gives it back', () => {
  Input.setContext('game');
  assert.equal(UI.top, null);
  assert.equal(UI.open('t_hud'), true);
  assert.deepEqual(
    [UI.top, UI.isOpen('t_hud'), UI.modal, UI.pausing, Input.context],
    ['t_hud', true, false, false, 'game'],
    'a screen that is not modal leaves the input alone',
  );
  assert.equal(UI.open('t_menu', { tab: 1 }), true);
  assert.deepEqual([UI.top, UI.modal, UI.pausing, Input.context, focused()], ['t_menu', true, true, 'menu', 'tabs']);
  assert.deepEqual(screenLog.log, ['enter {"tab":1}']);
  assert.ok(ids('t_menu').length === 8, 'widgets exist right after open, before any step');
  assert.equal(UI.close(), true);
  assert.deepEqual([UI.top, UI.modal, Input.context, screenLog.log[1]], ['t_hud', false, 'game', 'exit']);
  assert.equal(UI.close('nope'), false);
  Log.clear();
  assert.equal(UI.open('nope'), false);
  assert.deepEqual(Log.missingList, ['screen:nope'], 'a screen that is not in the build is recorded');
  UI.close('t_hud');
  Log.clear();
});

test('live screens: from the top down to the first modal one. Screens under it rest', () => {
  UI.open('t_hud');
  screenLog.layouts.hud = 0;
  screenLog.layouts.menu = 0;
  step();
  step();
  assert.equal(screenLog.layouts.hud, 2, 'layout runs every step');
  UI.open('t_menu');
  screenLog.layouts.hud = 0;
  screenLog.layouts.menu = 0;
  step();
  step();
  step();
  assert.deepEqual([screenLog.layouts.hud, screenLog.layouts.menu], [0, 3]);
  assert.deepEqual(
    ids().filter((id) => id === 'use'),
    [],
    'and its widgets are not offered to tests',
  );
  step(null, [860, 40]);
  assert.equal(screenLog.hud, 0, 'a click does not reach a screen under a modal one');
  UI.close('t_menu');
  const result = step('shoot', [860, 40]);
  assert.deepEqual(
    [screenLog.hud, result.shot],
    [1, false],
    'a click on a HUD widget presses it and is taken from the game',
  );
  assert.equal(step('shoot', [400, 300]).shot, true, "a click beside it is the game's");
  UI.close('t_hud');
});

test('keys and pad: spatial moves, wrap, the hint of the focused button, disabled widgets', () => {
  Object.assign(screenLog, {
    pressesA: 0,
    pressesB: 0,
    on: false,
    volume: 0.5,
    pick: 0,
    tab: 0,
    row: 0,
    got: -1,
    name: '',
  });
  UI.open('t_menu');
  step('down');
  assert.equal(focused(), 'a');
  step('right');
  assert.equal(focused(), 'b', 'right: the neighbor on the same row');
  step('right');
  assert.equal(focused(), 'b', 'nothing further right: the focus stays');
  step('confirm');
  assert.equal(screenLog.pressesB, 0, 'a disabled button does not fire');
  step('left');
  step('confirm');
  step('confirm');
  assert.equal(screenLog.pressesA, 2);
  step('down');
  assert.equal(focused(), 'on');
  step('confirm');
  assert.equal(screenLog.on, true);
  step('down');
  step('right');
  step('right');
  assert.equal(screenLog.volume, 0.6);
  for (let i = 0; i < 30; i++) step('right');
  assert.equal(screenLog.volume, 1, 'a slider stops at its maximum');
  step('down');
  step('left');
  assert.equal(screenLog.pick, 2, 'a choice wraps');
  step('right');
  assert.equal(screenLog.pick, 0);
  step('up');
  step('up');
  step('up');
  step('up');
  assert.equal(focused(), 'tabs');
  step('right');
  assert.equal(screenLog.tab, 1, 'left and right change a focused tab bar');
  step('tabPrev');
  assert.equal(screenLog.tab, 0, 'tabPrev and tabNext change it from anywhere');
  step('up');
  assert.equal(focused(), 'list', 'up from the top wraps to the bottom');
  step('down');
  step('down');
  assert.equal(screenLog.row, 2, 'down moves inside a list first');
  step('confirm');
  assert.equal(screenLog.got, 2);
  step('down');
  step('down');
  step('down');
  assert.deepEqual([screenLog.row, focused()], [4, 'tabs'], 'past its end the focus leaves the list (and wraps)');
  UI.close('t_menu');
});

test('text input: confirm starts typing in the text context; the pattern and length hold; Enter moves on, Escape stays', () => {
  screenLog.name = '';
  UI.open('t_menu');
  UI.activate('name');
  step();
  assert.equal(focused(), 'name');
  step('confirm');
  assert.deepEqual([UI.snapshot().editing, Input.context], ['name', 'text']);
  input.text.push('A', '7', 'b', '!', 'c', 'Backspace', 'd');
  step();
  assert.equal(screenLog.name, 'Abd');
  input.text.push(...'efghijk');
  step();
  assert.equal(screenLog.name, 'Abdefg', 'six characters at most');
  step('cancel');
  assert.deepEqual(
    [UI.snapshot().editing, focused(), Input.context, UI.isOpen('t_menu')],
    [null, 'name', 'menu', true],
    'Escape ends the typing, not the screen',
  );
  step('confirm');
  step('confirm');
  assert.deepEqual([UI.snapshot().editing, focused()], [null, 'list'], 'Enter ends the typing and moves down');
  UI.close('t_menu');
});

test('UI.activate drives any widget by id in the next step; the mouse presses, drags and picks', () => {
  Object.assign(screenLog, { pressesA: 0, on: false, volume: 0.5, pick: 0, tab: 0, row: 0, got: -1, name: '' });
  UI.open('t_menu');
  assert.equal(UI.activate('a'), true);
  assert.equal(screenLog.pressesA, 0, 'nothing happens outside the step');
  step();
  assert.equal(screenLog.pressesA, 1);
  UI.activate('on', true);
  UI.activate('vol', 0.33);
  UI.activate('pick', 2);
  UI.activate('tabs', 1);
  UI.activate('list', 3);
  UI.activate('name', 'Wren99');
  step();
  assert.deepEqual(
    [screenLog.on, screenLog.volume, screenLog.pick, screenLog.tab, screenLog.row, screenLog.got, screenLog.name],
    [true, 0.35, 2, 1, 3, 3, 'Wren'],
  );
  assert.equal(UI.activate('nope'), false);
  step(null, [300, 120]);
  assert.equal(screenLog.pressesA, 2, 'a click presses');
  assert.equal(step('confirm', [300, 120]).confirm, false, 'and it is not also read as the confirm key');
  assert.equal(screenLog.pressesA, 3);
  step(null, [300, 169, false]);
  assert.equal(focused(), 'on', 'hover moves the focus');
  step(null, [200 + 400 * 0.46 + 400 * 0.38, 215]);
  assert.equal(screenLog.volume, 1, 'a click on a slider track sets it');
  step(null, [200 + 400 * 0.72 + 30, 261]);
  assert.equal(screenLog.pick, 0, 'the right half of a choice goes forward');
  step(null, [250, 58]);
  assert.equal(screenLog.tab, 0);
  // Row 3 is selected, so the list has scrolled by 68: the row at its top edge is row 2.
  step(null, [300, 334 + 10]);
  assert.deepEqual([screenLog.row, screenLog.got], [2, 2], 'a click picks the list row under it, scroll and all');
  UI.close('t_menu');
});

test("cancel: the default closes the screen; a screen's own back() replaces it", () => {
  UI.open('t_menu');
  step('cancel');
  assert.equal(UI.isOpen('t_menu'), false);
  screenLog.log.length = 0;
  UI.open('t_back');
  step('cancel');
  assert.deepEqual([UI.isOpen('t_back'), screenLog.log], [true, ['back']]);
  UI.close('t_back');
});

test('UI.confirm: starts on No, cancel answers No, each answer closes it once', () => {
  /** @type {string[]} */
  const got = [];
  UI.confirm(
    'Sure?',
    () => got.push('yes'),
    () => got.push('no'),
  );
  assert.deepEqual([UI.top, focused(), UI.pausing], ['confirm', 'no', true]);
  step('cancel');
  assert.deepEqual([got, UI.top], [['no'], null]);
  UI.confirm(
    'Sure?',
    () => got.push('yes'),
    () => got.push('no'),
  );
  step('left');
  step('confirm');
  assert.deepEqual([got, UI.top], [['no', 'yes'], null]);
  UI.confirm('Sure?', () => got.push('yes'));
  step('confirm');
  assert.deepEqual([got, UI.top], [['no', 'yes'], null], 'No without a handler just closes');
  // Closed some other way, the answer is No: whoever asked is never left waiting.
  UI.confirm(
    'One?',
    () => got.push('yes 1'),
    () => got.push('no 1'),
  );
  UI.confirm(
    'Two?',
    () => got.push('yes 2'),
    () => got.push('no 2'),
  );
  assert.deepEqual(got.slice(2), ['no 1'], 'a second question takes the place of the first');
  UI.closeAll();
  assert.deepEqual(
    [got.slice(2), UI.top],
    [['no 1', 'no 2'], null],
    'and a scene change answers the one that was open',
  );
});

test('toasts: four at most, the same text is not stacked, each goes after its time; the banner stays', () => {
  for (let i = 0; i < 6; i++) UI.toast('t' + i);
  UI.toast('t5');
  UI.toast('');
  UI.toast(/** @type {string} */ (/** @type {unknown} */ (null))); // not a string: shows nothing
  assert.deepEqual(UI.snapshot().toasts, ['t2', 't3', 't4', 't5']);
  UI.toast('long', { duration: 4 });
  UI.banner('Saving is off', 'warn');
  for (let i = 0; i < 160; i++) step();
  assert.deepEqual([UI.snapshot().toasts, UI.snapshot().banner], [['long'], 'Saving is off']);
  for (let i = 0; i < 90; i++) step();
  assert.deepEqual(UI.snapshot().toasts, []);
  UI.draw(ctx);
  UI.banner(null);
  assert.equal(UI.snapshot().banner, null);
});

test('a screen that throws is logged and does not stop the others', () => {
  Log.clear();
  UI.open('t_hud');
  UI.open('t_bad');
  step();
  UI.draw(ctx);
  assert.ok(
    Log.errors.some((error) => /screen "t_bad" layout: boom/.test(error.msg)) &&
      Log.errors.some((error) => /screen "t_bad" draw: bang/.test(error.msg)),
  );
  UI.close('t_bad');
  screenLog.layouts.hud = 0;
  step();
  assert.equal(screenLog.layouts.hud, 1);
  UI.close('t_hud');
  Log.clear();
});

test("play mode: a `pause` screen puts 'menu' on while a game is in play, and takes it off (2.4)", () => {
  State.active = true;
  Play.pushMode('dialogue');
  assert.deepEqual([Play.mode, Input.context], ['dialogue', 'dialogue']);
  UI.open('t_menu');
  assert.deepEqual([Play.mode, Input.context], ['menu', 'menu']);
  UI.confirm('Sure?');
  UI.close('confirm');
  assert.equal(Play.mode, 'menu', 'two pause screens, one still open');
  UI.close('t_menu');
  assert.deepEqual(
    [Play.mode, Input.context],
    ['dialogue', 'dialogue'],
    'the mode underneath and its context are back',
  );
  Play.popMode('dialogue');
  State.active = false;
  UI.open('t_menu');
  assert.equal(Play.mode, 'playing', 'no game in play: no mode');
  UI.close('t_menu');
});

test('install: the Cue seam, and the scene changes (menus go when play begins, the HUD comes)', async () => {
  const { Cue } = await import('../../src/core/cue.js');
  install();
  assert.ok(Cue.bound('ui.step') && Cue.bound('ui.draw') && Cue.bound('screen') && Cue.bound('toast'));
  Scenes.define('title', {
    enter() {
      Cue.screen('title');
    },
  });
  Scenes.define('play', {});
  Scenes.go('title');
  assert.deepEqual(UI.snapshot().open, ['title']);
  UI.open('t_menu');
  Scenes.go('play');
  assert.deepEqual(UI.snapshot().open, ['hud']);
  Cue.toast('A line', 'info');
  assert.deepEqual(UI.snapshot().toasts, ['A line']);
  // The save module asks about an import this way (src/game/savewire.js).
  /** @type {boolean[]} */
  const answers = [];
  Cue.screen('confirm', {
    text: 'Put the imported game in slot 2?',
    onYes() {
      answers.push(true);
    },
    onNo() {
      answers.push(false);
    },
  });
  assert.deepEqual([UI.top, focused()], ['confirm', 'no']);
  step('left');
  step('confirm');
  assert.deepEqual([answers, UI.top], [[true], 'hud']);
  UI.open('t_menu');
  Scenes.go('title');
  assert.deepEqual(UI.snapshot().open, ['title'], 'back at the title only the title is open');
  UI.closeAll();
  Events._testReset();
});

test('Widgets.typed draws only the first `shown` visible characters; emphasis marks do not count', () => {
  const style = { size: 20 };
  const all = () => drawn.join('');
  drawn.length = 0;
  Widgets.typed(ctx, 'One *two* three', 0, 0, 0, style, 900);
  assert.equal(all(), '');
  drawn.length = 0;
  Widgets.typed(ctx, 'One *two* three', 5, 0, 0, style, 900);
  assert.equal(all(), 'One t');
  drawn.length = 0;
  Widgets.typed(ctx, 'One *two* three', 99, 0, 0, style, 900);
  assert.equal(all(), 'One two three');
  // wrapped: 9 px per character, 90 px wide -> 'One two' / 'three four'. The line break counts as the space it replaced.
  drawn.length = 0;
  const height = Widgets.typed(ctx, 'One two three four', 10, 0, 0, style, 90);
  assert.deepEqual([all(), height], ['One twoth', 54]);
});

test('skin: a registered painter replaces the default one; the rest fall back', () => {
  /** @type {[string, boolean, boolean][]} */
  const calls = [];
  defineSkin({
    /**
     * @param {CanvasRenderingContext2D} drawCtx the context
     * @param {WidgetRecord} widget the button
     * @param {boolean} isFocused whether it has the focus
     * @param {boolean} isPressed whether it is held down
     */
    button(drawCtx, widget, isFocused, isPressed) {
      calls.push([widget.id, isFocused, isPressed]);
    },
  });
  UI.open('t_menu');
  step('down');
  UI.draw(ctx);
  assert.deepEqual(
    calls.map((call) => call[0]),
    ['a', 'b'],
  );
  assert.deepEqual(calls[0], ['a', true, false]);
  UI.close('t_menu');
  assert.equal(Registry.has('skin', 'skin'), true);
});
