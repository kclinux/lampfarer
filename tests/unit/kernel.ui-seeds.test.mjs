// The three seed screens (title, hud, dialogue) without a browser, in a build like the
// kernel's own: sample rooms only, no `hg_01`. The title starts a new game that can be saved (a respawn
// point must be a Waystone room or the start room, 5.2), continues it, and asks before it replaces a slot.
// The seeds stand in for the UI content's own screens: when those replace them, this file goes with the seeds
// (it reads the widget ids `continue` and `new`).
import { test } from 'node:test';
import assert from 'node:assert/strict';

/** @type {{ globalAlpha: number, lineWidth: number, [key: string | symbol]: unknown }} */
const properties = { globalAlpha: 1, lineWidth: 1 };
// Not a context, on purpose: the stand-in is handed to the code under test as one.
const ctx = /** @type {CanvasRenderingContext2D} */ (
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
// A stand-in for the browser's store, so a write counts as a real one (Save.write is true only for a verified persistent write).
const stored = new Map();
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

const { START_ROOM } = await import('../../src/core/const.js');
const { Registry: Registry, defineRoom, defineDialogue, defineStrings } = await import('../../src/core/registry.js');
const { Log } = await import('../../src/core/errors.js');
const { Input } = await import('../../src/core/input.js');
const { Scenes } = await import('../../src/core/scenes.js');
const { Cue } = await import('../../src/core/cue.js');
const { Platform } = await import('../../src/core/platform/platform.js');
const { Game, State } = await import('../../src/game/state.js');
const { Play } = await import('../../src/game/play.js');
const { Save } = await import('../../src/game/save.js');
const { installSave } = await import('../../src/game/savewire.js');
const ui = await import('../../src/ui/ui.js');
const dialogue = await import('../../src/game/dialogue.js');
const cutsceneModule = await import('../../src/game/cutscene.js');
await import('../../src/story/strings/kernel.js');
await import('../../src/ui/screens/title.js');
await import('../../src/ui/screens/hud.js');
await import('../../src/ui/screens/dialogue.js');
const { UI } = ui,
  { Dialogue } = dialogue;

Log.quiet = true;
Play.headless = true;
const input = {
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
  id: 'zz_kernel_first',
  name: 'First',
  region: 'hearthglade',
  w: 24,
  h: 14,
  layout,
  objects: [],
  spawns: { default: [4, 6] },
  props: {},
  hints: [],
  onEnter: null,
});
defineStrings('en', { 'name.zz_kernel_npc': 'Sample Speaker' });
defineDialogue({
  zz_kernel_pick: {
    speaker: 'zz_kernel_npc',
    lines: [
      {
        text: 'Which?',
        choice: [
          { text: 'One.', to: null },
          { text: 'Two.', to: null },
        ],
      },
    ],
  },
});

// The window seam, stood in for Node (the real one listens on the page).
/** @type {(() => void) | null} */
let pageHidden = null;
Platform.window.onHidden = (/** @type {() => void} */ fn) => {
  pageHidden = fn;
};
Platform.window.warnOnClose = () => {};
installSave();
ui.install();
dialogue.install();
cutsceneModule.install();
// The two scenes as src/main.js defines them.
Scenes.define('title', {
  enter() {
    Input.setContext('menu');
    Cue.screen('title');
  },
});
Scenes.define('play', {});
/** @param {string} [tap] an action pressed for this step */
function step(tap) {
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
const widget = (id) => {
  const found = UI.snapshot().widgets.find((item) => item.id === id);
  assert.ok(found, 'the widget ' + id + ' is up');
  return found;
};
const errors = () => Log.errors.filter((error) => error.type !== 'log.warn').map((error) => error.msg);

test('title seed: New Game starts in the first room of a build without the start room, and the game can be saved', () => {
  assert.equal(Registry.has('room', START_ROOM), false, 'this build has no start room');
  Scenes.go('title');
  assert.deepEqual(
    [UI.top, Input.context, widget('continue').disabled, UI.snapshot().focused],
    ['title', 'menu', true, 'new'],
    'nothing to continue: the focus starts on New Game',
  );
  step('cancel');
  assert.equal(UI.top, 'title', 'cancel does not close the title');
  step('confirm');
  assert.ok(Play.room);
  assert.deepEqual(
    [Scenes.current, State.active, Play.room.id, Game.slot, UI.snapshot().open, Play.mode, Input.context],
    ['play', true, 'zz_kernel_first', 0, ['hud'], 'playing', 'game'],
  );
  assert.deepEqual(
    [Game.pos.room, Game.respawn.room],
    ['zz_kernel_first', START_ROOM],
    'the respawn point is left at the start room',
  );
  for (let i = 0; i < 30; i++) step();
  Game.res.glim = 123;
  State.touch();
  assert.equal(Play.save('auto'), true, 'the autosave is written');
  assert.deepEqual(
    [Save.health, Save.summaries().map((summary) => summary !== null)],
    ['ok', [true, false, false]],
    'slot 1 holds the game',
  );
  assert.equal(Save.dirty(), false);
  Game.res.glim = 124;
  State.touch();
  assert.ok(pageHidden, 'the save listens for the page being hidden');
  pageHidden();
  assert.equal(Save.dirty(), false, 'and the page being hidden writes what changed since');
  Game.res.glim = 123;
  State.touch();
  Play.save('auto');
  UI.draw(ctx);
  assert.deepEqual(errors(), []);
});

test('title seed: Continue loads the newest game and play goes on', () => {
  Game.res.glim = 5;
  Play.quitToTitle();
  assert.deepEqual([Scenes.current, UI.top, State.active], ['title', 'title', false]);
  assert.deepEqual([widget('continue').disabled, UI.snapshot().focused], [false, 'continue']);
  UI.draw(ctx);
  step('confirm');
  assert.ok(Play.room);
  assert.deepEqual(
    [Scenes.current, Play.room.id, Game.res.glim, Game.slot, UI.snapshot().open],
    ['play', 'zz_kernel_first', 123, 0, ['hud']],
  );
  assert.deepEqual(errors(), []);
});

test('title seed: the first free slot is used; with none free it asks before slot 1 is replaced', () => {
  for (const slot of [1, 2]) {
    Play.quitToTitle();
    UI.activate('new');
    step();
    assert.deepEqual([Scenes.current, Game.slot], ['play', slot]);
    assert.equal(Play.save('auto'), true);
  }
  Play.quitToTitle();
  UI.activate('new');
  step();
  assert.deepEqual([UI.top, Scenes.current, UI.snapshot().focused], ['confirm', 'title', 'no']);
  step('confirm');
  assert.deepEqual([UI.top, Scenes.current], ['title', 'title'], 'No: nothing happens');
  UI.activate('new');
  step();
  step('left');
  step('confirm');
  assert.deepEqual([Scenes.current, Game.slot, Game.res.glim], ['play', 0, 0], 'Yes: a new game in slot 1');
  // the screens of the fixed list that this build does not have yet
  Play.quitToTitle();
  for (const id of ['load', 'import', 'options']) {
    UI.activate(id);
    step();
  }
  assert.deepEqual([UI.top, UI.snapshot().toasts.length], ['title', 1], 'a short note, once');
  assert.deepEqual(errors(), []);
});

test('hud and dialogue seeds: they lay out and draw in play; the choice buttons follow the runner', () => {
  UI.activate('new');
  step();
  step();
  step('left');
  step('confirm');
  assert.equal(Scenes.current, 'play');
  for (let i = 0; i < 5; i++) step();
  UI.draw(ctx);
  Dialogue.start('zz_kernel_pick');
  assert.deepEqual(UI.snapshot().open, ['hud', 'dialogue']);
  for (let i = 0; i < 30; i++) step();
  UI.draw(ctx);
  const ids = UI.snapshot()
    .widgets.filter((item) => item.screen === 'dialogue')
    .map((item) => item.id);
  assert.equal(ids.length, 2, 'one button for each choice: ' + ids.join(' '));
  step('down');
  assert.equal(Dialogue.view.choiceIndex, 1);
  UI.activate(ids[0]);
  step();
  assert.deepEqual(
    [Dialogue.active, Play.mode, UI.snapshot().open],
    [false, 'playing', ['hud']],
    'a click on a choice takes it',
  );
  UI.draw(ctx);
  assert.deepEqual(errors(), []);
  Play.quitToTitle();
});
