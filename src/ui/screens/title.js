// Title screen. ARCHITECTURE 3.19: Continue, New Game, Load Game, Import, Options. The title scene
// opens it (src/main.js). Behind it: the painting of the first panel, slowly panning.
//
// New Game goes straight to character creation in the first free slot. With every slot in use it opens
// the slot picker, which asks before it replaces a game (3.22 guards). In a build without the slot picker
// or the creation screen (the kernel's own tests import this file alone) it behaves like the kernel seed:
// a new game in the first free slot, or a question before slot 1 is replaced.
import { defineScreen, Registry } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { TextDraw } from '../../gfx/text.js';
import { Panels } from '../../gfx/panels.js';
import { Play } from '../../game/play.js';
import { Save } from '../../game/save.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';
import {
  styles,
  footer,
  keyLine,
  hintBox,
  backdrop,
  startNewGame,
  freeSlot,
  slotWhen,
  slotState,
  replaceText,
  saveFail,
  watchSaves,
  VIEW_WIDTH,
  VIEW_HEIGHT,
} from './_lib.js';

// The menu sits in the left third, over the tree and the road, so the backdrop's two subjects (the Great
// Lantern in the middle, the Oathstone on the right) stay in view. The name and the tagline head that column.
const MENU_X = 88,
  MENU_Y = 204,
  BUTTON_WIDTH = 284,
  BUTTON_HEIGHT = 40,
  GAP = 46,
  MENU_CENTER_X = MENU_X + BUTTON_WIDTH / 2;
const FOOT = ['up', 'ui.key.choose', 'confirm', 'ui.key.select'];

/** @typedef {{ slot: number }} TitleData the slot Continue loads, or -1 */
/**
 * Opens a screen of the fixed list that this build may not have (kernel-only test builds); says so when it has not.
 * @param {string} id the screen id
 * @param {Record<string, unknown>} [params] its params
 */
function go(id, params) {
  if (Registry.has('screen', id)) UI.open(id, params);
  else UI.toast(translate('ui.title.soon'));
}

/**
 * New Game: creation in a free slot, else the slot picker, else a question about replacing slot 1.
 */
function onNew() {
  const sums = Save.summaries(),
    free = freeSlot(sums);
  if (free >= 0 && Registry.has('screen', 'create')) {
    UI.open('create', { slot: free });
    return;
  }
  if (Registry.has('screen', 'slots')) {
    UI.open('slots', { mode: 'new' });
    return;
  }
  if (free >= 0) {
    startNewGame({ slot: free });
    return;
  }
  // A build without the slot picker: ask about slot 1, naming what is in it, with No in front.
  const firstSum = sums[0],
    text = slotState(firstSum) === 'save' && firstSum ? replaceText(firstSum) : translate('ui.title.replace1');
  UI.confirm(text, function () {
    startNewGame({ slot: 0, replace: true });
  });
}
/**
 * Continue: loads the slot and starts play; a slot that fails to load is named in a toast.
 * @param {import('../ui.js').ScreenUI<TitleData>} ui the title screen
 */
function onContinue(ui) {
  const slot = Save.continueSlot();
  if (slot < 0) return;
  const loaded = Save.load(slot);
  if (!loaded.ok) {
    UI.toast(translate('ui.load.failed.' + (loaded.reason === 'newer_version' ? 'newer' : 'damaged')));
    ui.data.slot = Save.continueSlot();
    return;
  }
  Play.start();
  if (loaded.restored && Registry.has('screen', 'saveinfo')) {
    UI.open('saveinfo', { kind: 'restored', savedAt: loaded.savedAt });
  }
}

defineScreen(
  'title',
  /** @satisfies {import('../ui.js').ScreenDefinition<TitleData>} */ ({
    modal: true,
    pause: false,
    enter(ui) {
      watchSaves();
      Save.refresh();
      ui.data.slot = Save.continueSlot();
    },
    layout(ui) {
      const none = ui.data.slot < 0;
      const sum = none ? null : Save.summaries()[ui.data.slot];
      ui.button(
        'continue',
        MENU_X,
        MENU_Y,
        BUTTON_WIDTH,
        BUTTON_HEIGHT,
        translate('ui.title.continue'),
        function () {
          onContinue(ui);
        },
        {
          disabled: none,
          hint: none
            ? translate('ui.title.nothing')
            : translate(saveFail(ui.data.slot) ? 'ui.title.continue.failed' : 'ui.title.continue.hint', {
                hero: sum && sum.name ? sum.name : '',
                when: slotWhen(sum),
              }),
        },
      );
      ui.button('new', MENU_X, MENU_Y + GAP, BUTTON_WIDTH, BUTTON_HEIGHT, translate('ui.title.new'), onNew, {
        hint: translate('ui.title.new.hint'),
      });
      ui.button(
        'load',
        MENU_X,
        MENU_Y + GAP * 2,
        BUTTON_WIDTH,
        BUTTON_HEIGHT,
        translate('ui.title.load'),
        function () {
          go('slots', { mode: 'load' });
        },
        { hint: translate('ui.title.load.hint') },
      );
      ui.button(
        'import',
        MENU_X,
        MENU_Y + GAP * 3,
        BUTTON_WIDTH,
        BUTTON_HEIGHT,
        translate('ui.title.import'),
        function () {
          go('slots', { mode: 'import' });
        },
        { hint: translate('ui.title.import.hint') },
      );
      ui.button(
        'options',
        MENU_X,
        MENU_Y + GAP * 4,
        BUTTON_WIDTH,
        BUTTON_HEIGHT,
        translate('ui.title.options'),
        function () {
          go('options');
        },
        { hint: translate('ui.title.options.hint') },
      );
    },
    draw(ctx, ui) {
      const textStyles = styles();
      backdrop(ctx, ui.time, Panels);
      TextDraw.draw(ctx, translate('ui.title.name'), MENU_CENTER_X, 92, textStyles.logo);
      TextDraw.draw(ctx, translate('ui.title.tagline'), MENU_CENTER_X, 148, textStyles.tagline);
      Widgets.panel(ctx, MENU_X - 28, MENU_Y - 22, BUTTON_WIDTH + 56, GAP * 5 + 34, 'parchment');
      ui.drawWidgets(ctx);
      hintBox(ctx, ui.hintText, VIEW_WIDTH / 2, VIEW_HEIGHT - 46, textStyles.lightCentered, 600, VIEW_WIDTH - 40);
      footer(ctx, VIEW_HEIGHT - 26, keyLine(ui, FOOT));
      // The debug build keeps its own saves (3.22): say so, so a tester knows which slots these are.
      if (DEBUG) {
        TextDraw.draw(ctx, translate('ui.title.debug'), VIEW_WIDTH - 90, 20, textStyles.debug);
      }
    },
    back() {}, // cancel does nothing on the title: there is nowhere further back
  }),
);
