// Slot picker. ARCHITECTURE 3.19 and 3.22. Three slot summaries; load, new game, import, export,
// erase, recover. The guards of ARCHITECTURE 3.19 and 3.22, so no game is lost without the player saying so:
//   - a slot saved by a newer build is locked: it shows "Saved by a newer version (build X)", and only
//     Export (its text, untouched) and Erase (asked first) are offered;
//   - a damaged slot shows the reason, offers Export of both raw texts and Erase (asked first);
//   - New Game, Import and Erase over a slot that holds a game ask first, naming it, with
//     Export first / Replace / Cancel;
//   - after Erase the slot offers "Recover erased save" while its backup still parses;
//   - "Export pre-update save" while a pre-update copy exists;
//   - Import offers empty slots first, then shows the hero, the repairs and the check warning before
//     anything is written (the confirm step below).
// params: { mode: 'new' | 'load' | 'import' }. From the pause menu it opens in 'load' (the game in play
// is protected: its own slot cannot be erased or imported over while it runs).
import { defineScreen, Registry } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { Platform } from '../../core/platform/platform.js';
import { TextDraw } from '../../gfx/text.js';
import { Palette } from '../../gfx/palette.js';
import { Sprites } from '../../gfx/sprites.js';
import { Game, State } from '../../game/state.js';
import { Play } from '../../game/play.js';
import { Save } from '../../game/save.js';
import { Sfx } from '../../audio/sfx.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';
import {
  styles,
  footer,
  keyLine,
  hintLine,
  slotState,
  slotTitle,
  slotLine,
  slotWhen,
  replaceText,
  className,
  freeSlot,
  ago,
  saveFail,
  clearFail,
  notSaved,
  VIEW_WIDTH,
  VIEW_HEIGHT,
} from './_lib.js';

/** @typedef {import('../../game/save.js').SlotSummary} SlotSummary */
/**
 * The question in front of the slots: its text, the key of its yes, what yes does, and the slot Export first
 * offers (-1: none).
 * @typedef {{ text: string, yesKey: string, onYes: () => void, exportSlot: number }} Guard
 */
/**
 * What the slot picker keeps while open: its mode, the chosen slot, the question if one is up, the slot an import
 * waits for a key press for (-1: none), the slot to focus after an import (-1: none), and whether the file picker is
 * open.
 * @typedef {{ mode: 'load' | 'new' | 'import', selected: number, guard: Guard | null, waiting: number, after: number,
 *   picking: boolean }} SlotsData
 */
/** @typedef {import('../ui.js').ScreenUI<SlotsData>} SlotsUI */
/** @typedef {Parameters<NonNullable<import('../../game/save.js').SaveEnvironment['confirmImport']>>} ImportAsk */

/**
 * Focus wanted from enter() or a button: the widgets of the next layout are not declared yet, so it waits for them.
 * @param {SlotsUI} ui the slot picker
 * @param {string} id the widget to focus
 */
function want(ui, id) {
  ui.focus(id);
} // the kernel keeps an id asked for outside layout until the next one
const PANEL_X = 90,
  PANEL_Y = 42,
  PANEL_WIDTH = 780,
  PANEL_HEIGHT = 440;
const CARD_X = PANEL_X + 26,
  CARD_Y = PANEL_Y + 74,
  CARD_WIDTH = 460,
  CARD_HEIGHT = 92,
  CARD_GAP = 104;
const ACTION_X = CARD_X + CARD_WIDTH + 24,
  ACTION_WIDTH = PANEL_WIDTH - (CARD_X - PANEL_X) - CARD_WIDTH - 24 - 26,
  ACTION_HEIGHT = 40,
  ACTION_GAP = 46;
const FOOT = ['up', 'ui.key.choose', 'confirm', 'ui.key.select', 'cancel', 'ui.key.back'];
// While the file picker is open: Back, the way out where the browser never says the picker closed (files-web.js).
const PICK_FOOT = ['cancel', 'ui.key.back'];
let armed = -1; // the slot a file pick is armed for, -1: none (see waitFile)
/** @type {Record<string, string> | null} */
let colorCache = null;
/** @returns {Record<string, string>} the card colors, made on first use (the palette is ready by then) */
function color() {
  if (colorCache) return colorCache;
  const palette = Palette.ui;
  colorCache = {
    card: Widgets.rgba(palette.parchmentDark, 0.55),
    cardSelected: Widgets.rgba(palette.brassLight, 0.5),
    edge: palette.brass,
    empty: Widgets.rgba(palette.parchmentDark, 0.25),
    mark: palette.brass,
  };
  return colorCache;
}

/**
 * Whether a slot holds the game in play.
 * @param {number} slot the slot index, 0..2
 * @returns {boolean} true while a game runs from that slot
 */
function inPlay(slot) {
  return State.active && Game.slot === slot;
}
/**
 * The three slots' summaries.
 * @returns {(SlotSummary | null)[]} as Save.summaries
 */
function sums() {
  return Save.summaries();
}

// ---------------------------------------------------------------- what each action does
/**
 * Puts a question in front of the slots, with No focused.
 * @param {SlotsUI} ui the slot picker
 * @param {string} text the question
 * @param {string} yesKey the string key of its yes
 * @param {() => void} onYes what yes does
 * @param {number} [exportSlot] the slot Export first offers; -1 or none for no Export
 */
function guard(ui, text, yesKey, onYes, exportSlot) {
  ui.data.guard = { text, yesKey, onYes, exportSlot: exportSlot === undefined ? -1 : exportSlot };
  want(ui, 'g_cancel');
}
/**
 * Takes the question away and focuses the chosen slot.
 * @param {SlotsUI} ui the slot picker
 */
function closeGuard(ui) {
  ui.data.guard = null;
  want(ui, 'slot' + ui.data.selected);
}

/**
 * Export: downloads a slot; a toast says how it went.
 * @param {SlotsUI} ui the slot picker
 * @param {number} slot the slot index, 0..2
 * @param {'save' | 'damaged' | 'pre' | 'live'} which what to export, as Save.exportSlot takes it
 * @returns {boolean} true when the download was asked for
 */
function doExport(ui, slot, which) {
  const ok = Save.exportSlot(slot, which);
  if (ok) {
    Sfx.play('ui_save');
    UI.toast(
      translate(
        which === 'damaged' ? 'ui.export.damaged.done' : which === 'pre' ? 'ui.export.pre.done' : 'ui.export.done',
        {
          slot: slot + 1,
        },
      ),
    );
  } else UI.toast(translate('ui.export.failed'));
  Save.refresh();
  return ok;
}
/**
 * Load: starts play from a slot; asks first when unsaved progress of the game in play would go.
 * @param {SlotsUI} ui the slot picker
 * @param {number} slot the slot index, 0..2
 */
function doLoad(ui, slot) {
  const go = function () {
    const loaded = Save.load(slot);
    if (!loaded.ok) {
      UI.toast(translate('ui.load.failed.' + (loaded.reason === 'newer_version' ? 'newer' : 'damaged')));
      Save.refresh();
      return;
    }
    UI.close('slots');
    if (UI.isOpen('pause')) UI.close('pause');
    Play.start();
    if (loaded.restored && Registry.has('screen', 'saveinfo')) {
      UI.open('saveinfo', { kind: 'restored', savedAt: loaded.savedAt });
    }
  };
  // A game is running and something changed since its last save: that progress would go.
  if (State.active && Save.dirty()) UI.confirm(translate('ui.load.unsaved'), go);
  else go();
}
/**
 * New game in a slot: on to character creation; a slot that holds something asks first.
 * @param {SlotsUI} ui the slot picker
 * @param {number} slot the slot index, 0..2
 */
function doNew(ui, slot) {
  const summary = sums()[slot],
    state = slotState(summary);
  // `replace` goes to the creation screen only from the guard's yes: it is what lets Begin take the slot.
  const go = function () {
    if (Registry.has('screen', 'create')) UI.open('create', { slot, replace: state !== 'empty' });
  };
  if (state === 'save' && summary) guard(ui, replaceText(summary), 'ui.guard.replace.yes', go, slot);
  else if (state === 'erased') guard(ui, translate('ui.guard.erased'), 'ui.guard.replace.yes', go, -1);
  else if (state === 'empty') go();
}
/**
 * Erase (or forget an erased game): asks first, naming what goes.
 * @param {SlotsUI} ui the slot picker
 * @param {number} slot the slot index, 0..2
 */
function doErase(ui, slot) {
  const summary = sums()[slot],
    state = slotState(summary);
  const go = function () {
    if (Save.erase(slot)) {
      clearFail(slot);
      Sfx.play('ui_back');
      UI.toast(translate('ui.erase.done', { slot: slot + 1 }));
    } else UI.toast(translate('ui.erase.failed'));
    Save.refresh();
    closeGuard(ui);
  };
  if (state === 'save' && summary) {
    guard(
      ui,
      translate('ui.guard.erase', { hero: summary.name, level: summary.level, ago: ago(summary.savedAt) }),
      'ui.guard.erase.yes',
      go,
      slot,
    );
  } else {
    guard(
      ui,
      translate(state === 'erased' ? 'ui.guard.forget' : 'ui.guard.erase.raw', { slot: slot + 1 }),
      'ui.guard.erase.yes',
      go,
      -1,
    );
  }
}
/**
 * Recover: brings an erased game back.
 * @param {SlotsUI} ui the slot picker
 * @param {number} slot the slot index, 0..2
 */
function doRecover(ui, slot) {
  if (Save.recover(slot)) {
    clearFail(slot);
    Sfx.play('ui_save');
    UI.toast(translate('ui.recover.done', { slot: slot + 1 }));
  } else UI.toast(translate('ui.recover.failed'));
  Save.refresh();
}
/**
 * Import: the confirm step. The kernel's strings (sys.import.*) say where it goes; the lines after them say whose
 * game it is, how many values were repaired, and whether the file's check matched (3.22).
 * @param {ImportAsk[0]} info the import: the slot, the game coming in, the repairs, the check, what it replaces
 * @param {ImportAsk[1]} answer called with the player's answer
 */
function askImport(info, answer) {
  const parts = [translate(info.replaces ? 'sys.import.replace' : 'sys.import.confirm', { slot: info.slot + 1 })];
  const incoming = info.incoming;
  if (incoming && typeof incoming.name === 'string') {
    parts.push(
      translate('ui.import.incoming', {
        hero: incoming.name,
        cls: className(incoming.heroClass),
        level: incoming.level,
      }),
    );
  }
  if (info.fixes !== undefined && info.fixes > 0) {
    parts.push(translate(info.fixes === 1 ? 'ui.import.fix1' : 'ui.import.fixes', { fixes: info.fixes }));
  }
  if (info.check === 'bad') parts.push(translate('ui.import.check.bad'));
  else if (info.check !== 'ok') parts.push(translate('ui.import.check.none'));
  UI.confirm(
    parts.join(' '),
    function () {
      answer(true);
    },
    function () {
      answer(false);
    },
  );
}
/**
 * Import into a slot: a slot that holds something asks first; then the screen waits for a key press.
 * @param {SlotsUI} ui the slot picker
 * @param {number} slot the slot index, 0..2
 */
function doImport(ui, slot) {
  const summary = sums()[slot],
    state = slotState(summary);
  if (state === 'save' && summary) {
    guard(
      ui,
      replaceText(summary),
      'ui.guard.replace.yes',
      function () {
        waitFile(ui, slot);
      },
      slot,
    );
  } else if (state === 'erased') {
    guard(
      ui,
      translate('ui.guard.erased'),
      'ui.guard.replace.yes',
      function () {
        waitFile(ui, slot);
      },
      -1,
    );
  } else waitFile(ui, slot);
}
/**
 * A browser opens its file picker only inside a real key press or click (7.2). So the screen waits for the next one,
 * and says so. A gamepad cannot open it; Back cancels and disarms the pick.
 * @param {SlotsUI} ui the slot picker
 * @param {number} slot the slot index, 0..2
 */
function waitFile(ui, slot) {
  ui.data.guard = null;
  ui.data.waiting = slot;
  armed = slot;
  want(ui, 'w_cancel');
  Platform.gesture(function () {
    if (armed !== slot || !UI.isOpen('slots')) return;
    armed = -1;
    // The picker is open now. The key that opened it must not also press a button here: no widgets until it closes.
    ui.data.waiting = -1;
    ui.data.picking = true;
    Save.configure({ confirmImport: askImport });
    Save.importSlot(slot, function (result) {
      ui.data.waiting = -1;
      ui.data.picking = false;
      Save.refresh();
      if (result && result.ok) {
        clearFail(slot);
        Sfx.play('ui_save');
        UI.toast(
          translate((result.fixes || 0) > 0 ? 'ui.import.done.fixed' : 'ui.import.done', {
            slot: slot + 1,
            fixes: result.fixes,
          }),
        );
        ui.data.selected = slot;
        ui.data.after = slot;
      } else {
        UI.toast(
          translate(
            'ui.import.fail.' +
              (result &&
              (result.reason === 'too_big' ||
                result.reason === 'not_json' ||
                result.reason === 'not_save' ||
                result.reason === 'newer_version' ||
                result.reason === 'canceled' ||
                result.reason === 'storage' ||
                result.reason === 'locked')
                ? result.reason
                : 'corrupt'),
          ),
        );
      }
    });
  });
}

// ---------------------------------------------------------------- the action buttons for the chosen slot
/** @typedef {{ id: string, key: string, fn: () => void, options: import('../widgets.js').WidgetOptions | null }} Act */
/** @type {Act[]} the buttons for the chosen slot, made again each step */
const acts = [];
/**
 * The action buttons for a slot, by its state, the screen's mode and whether it holds the game in play.
 * @param {SlotsUI} ui the slot picker
 * @param {number} slot the slot index, 0..2
 * @returns {Act[]} the buttons, in order (the same array each call)
 */
function actions(ui, slot) {
  const summary = sums()[slot],
    state = slotState(summary),
    mode = ui.data.mode,
    playing = inPlay(slot);
  acts.length = 0;
  /**
   * Adds a button.
   * @param {string} id the widget id
   * @param {string} key the string key of its text
   * @param {() => void} fn what it does
   * @param {import('../widgets.js').WidgetOptions} [options] its hint, and whether it is disabled
   */
  const add = function (id, key, fn, options) {
    acts.push({ id, key, fn, options: options || null });
  };
  if (mode === 'new') {
    add(
      'a_new',
      'ui.slots.act.new',
      function () {
        doNew(ui, slot);
      },
      state === 'locked' || state === 'damaged'
        ? { disabled: true, hint: translate('ui.slots.hint.erasefirst') }
        : { hint: translate('ui.slots.hint.new') },
    );
  }
  if (state === 'save' && mode !== 'new') {
    add(
      'a_load',
      playing ? 'ui.slots.act.reload' : 'ui.slots.act.load',
      function () {
        doLoad(ui, slot);
      },
      { hint: translate(playing ? 'ui.slots.hint.reload' : 'ui.slots.hint.load') },
    );
  }
  if (state === 'erased') {
    add(
      'a_recover',
      'ui.slots.act.recover',
      function () {
        doRecover(ui, slot);
      },
      { hint: translate('ui.slots.hint.recover') },
    );
  }
  // The slot in play whose last save did not work holds an older game: Export sends the game in play
  // (ARCHITECTURE 3.22, Export reminders).
  if (state === 'save' || state === 'locked') {
    add(
      'a_export',
      'ui.slots.act.export',
      function () {
        doExport(ui, slot, playing && notSaved() ? 'live' : 'save');
      },
      { hint: translate('ui.slots.hint.export', { ago: ago(Save.lastExport(slot)) }) },
    );
  }
  if (state === 'save' && summary && summary.pre) {
    add(
      'a_pre',
      'ui.slots.act.pre',
      function () {
        doExport(ui, slot, 'pre');
      },
      { hint: translate('ui.slots.hint.pre') },
    );
  }
  if (state === 'damaged') {
    add(
      'a_raw',
      'ui.slots.act.raw',
      function () {
        doExport(ui, slot, 'damaged');
      },
      { hint: translate('ui.slots.hint.raw') },
    );
  }
  if (state !== 'locked' && state !== 'damaged') {
    const off = playing
      ? { disabled: true, hint: translate('ui.slots.hint.inplay') }
      : { hint: translate('ui.slots.hint.import') };
    add(
      'a_import',
      'ui.slots.act.import',
      function () {
        doImport(ui, slot);
      },
      off,
    );
  }
  if (state !== 'empty') {
    const off = playing
      ? { disabled: true, hint: translate('ui.slots.hint.inplay') }
      : { hint: translate(state === 'erased' ? 'ui.slots.hint.forget' : 'ui.slots.hint.erase') };
    add(
      'a_erase',
      state === 'erased' ? 'ui.slots.act.forget' : 'ui.slots.act.erase',
      function () {
        doErase(ui, slot);
      },
      off,
    );
  }
  return acts;
}

/**
 * The slot chosen when the picker opens: a free one for a new game or an import, else the slot in play, else the
 * slot Continue loads, else the first.
 * @param {string} mode the picker's mode
 * @returns {number} the slot index, 0..2
 */
function firstFor(mode) {
  const summaries = sums();
  if (mode === 'new' || mode === 'import') {
    const free = freeSlot(summaries);
    if (free >= 0) return free;
  }
  if (State.active) return Game.slot;
  const continueSlot = Save.continueSlot();
  return continueSlot >= 0 ? continueSlot : 0;
}

defineScreen(
  'slots',
  /** @satisfies {import('../ui.js').ScreenDefinition<SlotsData, { mode?: string }>} */ ({
    modal: true,
    pause: true,
    dim: 0.6,
    enter(ui, params) {
      Save.refresh();
      const mode = params && (params.mode === 'new' || params.mode === 'import') ? params.mode : 'load';
      ui.data.mode = mode;
      ui.data.selected = firstFor(mode);
      ui.data.guard = null;
      ui.data.waiting = -1;
      ui.data.after = -1;
      ui.data.picking = false;
      want(ui, 'slot' + ui.data.selected);
    },
    exit() {
      armed = -1;
    },
    layout(ui) {
      const data = ui.data;
      if (data.guard) {
        // the question, and nothing else, takes the keys
        const y = VIEW_HEIGHT / 2 + 24,
          x = VIEW_WIDTH / 2 - 300;
        ui.label('g_text', VIEW_WIDTH / 2, VIEW_HEIGHT / 2 - 66, data.guard.text, {
          size: 20,
          align: 'center',
          color: Palette.ui.ink,
          maxWidth: 520,
        });
        if (data.guard.exportSlot >= 0) {
          ui.button(
            'g_export',
            x,
            y,
            190,
            44,
            translate('ui.guard.exportfirst'),
            function () {
              if (!data.guard) return; // the button is only declared while the question is up
              const slot = data.guard.exportSlot;
              doExport(ui, slot, State.active && slot === Game.slot && notSaved() ? 'live' : 'save');
            },
            { hint: translate('ui.guard.exportfirst.hint') },
          );
        }
        ui.button('g_yes', x + 205, y, 190, 44, translate(data.guard.yesKey), function () {
          if (!data.guard) return; // the button is only declared while the question is up
          const onYes = data.guard.onYes;
          data.guard = null;
          onYes();
        });
        ui.button('g_cancel', x + 410, y, 190, 44, translate('ui.guard.cancel'), function () {
          closeGuard(ui);
        });
        return;
      }
      if (data.picking) {
        ui.label('p_text', VIEW_WIDTH / 2, VIEW_HEIGHT / 2 - 30, translate('ui.import.picking'), {
          size: 20,
          align: 'center',
          color: Palette.ui.ink,
          maxWidth: 560,
        });
        return;
      }
      if (data.waiting >= 0) {
        ui.label(
          'w_text',
          VIEW_WIDTH / 2,
          VIEW_HEIGHT / 2 - 60,
          translate('ui.import.wait', { slot: data.waiting + 1 }),
          {
            size: 20,
            align: 'center',
            color: Palette.ui.ink,
            maxWidth: 560,
          },
        );
        ui.button(
          'w_cancel',
          VIEW_WIDTH / 2 - 100,
          VIEW_HEIGHT / 2 + 40,
          200,
          44,
          translate('ui.guard.cancel'),
          function () {
            armed = -1;
            data.waiting = -1;
            want(ui, 'slot' + data.selected);
          },
        );
        return;
      }
      const summaries = sums();
      for (let i = 0; i < 3; i++) {
        const idx = i;
        ui.custom('slot' + i, CARD_X, CARD_Y + i * CARD_GAP, CARD_WIDTH, CARD_HEIGHT, {
          focusable: true,
          onPress() {
            data.selected = idx;
            const actionList = actions(ui, idx);
            if (actionList.length) want(ui, actionList[0].id);
          },
          draw: drawCard,
          slot: i,
          sum: summaries[i],
        });
      }
      const selectedActions = actions(ui, data.selected);
      for (let j = 0; j < selectedActions.length; j++) {
        ui.button(
          selectedActions[j].id,
          ACTION_X,
          CARD_Y + j * ACTION_GAP,
          ACTION_WIDTH,
          ACTION_HEIGHT,
          translate(selectedActions[j].key),
          selectedActions[j].fn,
          selectedActions[j].options,
        );
      }
      ui.button(
        'back',
        ACTION_X,
        CARD_Y + 2 * CARD_GAP + CARD_HEIGHT - ACTION_HEIGHT,
        ACTION_WIDTH,
        ACTION_HEIGHT,
        translate('ui.back'),
        function () {
          UI.close('slots');
        },
      );
      if (data.after >= 0) {
        want(ui, 'slot' + data.after);
        data.after = -1;
      }
    },
    // The chosen slot follows the focus, so the buttons on the right are always for the slot in front of you.
    update(ui) {
      const focused = ui.focused;
      if (focused && focused.length === 5 && focused.startsWith('slot') && focused[4] >= '0' && focused[4] <= '2') {
        ui.data.selected = Number(focused[4]);
      }
    },
    draw(ctx, ui) {
      const textStyles = styles(),
        data = ui.data;
      if (data.guard || data.waiting >= 0 || data.picking) {
        Widgets.panel(ctx, VIEW_WIDTH / 2 - 330, VIEW_HEIGHT / 2 - 120, 660, 220, 'parchment');
        ui.drawWidgets(ctx);
        if (data.guard) {
          hintLine(ctx, ui.hintText, VIEW_WIDTH / 2, VIEW_HEIGHT / 2 + 86, textStyles.smallCentered, 620, 1);
        }
        if (data.waiting >= 0) {
          TextDraw.draw(
            ctx,
            translate('ui.import.wait.pad'),
            VIEW_WIDTH / 2,
            VIEW_HEIGHT / 2 + 2,
            textStyles.smallCentered,
          );
        }
        if (data.picking) footer(ctx, VIEW_HEIGHT - 26, PICK_FOOT);
        return;
      }
      Widgets.panel(ctx, PANEL_X, PANEL_Y, PANEL_WIDTH, PANEL_HEIGHT, 'parchment');
      Widgets.title(ctx, translate('ui.slots.title.' + data.mode), PANEL_X, PANEL_Y + 10, PANEL_WIDTH);
      ui.drawWidgets(ctx);
      hintLine(
        ctx,
        ui.hintText,
        PANEL_X + PANEL_WIDTH / 2,
        PANEL_Y + PANEL_HEIGHT - 26,
        textStyles.smallCentered,
        PANEL_WIDTH - 40,
        1,
      );
      footer(ctx, VIEW_HEIGHT - 26, keyLine(ui, FOOT));
      if (DEBUG) {
        TextDraw.draw(ctx, translate('ui.title.debug'), VIEW_WIDTH - 90, 20, textStyles.debug);
      }
    },
    back(ui) {
      const data = ui.data;
      if (data.guard) {
        closeGuard(ui);
        return;
      }
      // A browser that never says the picker closed. Leaving the wait does not end the pick: a file chosen later
      // still comes to the import's question.
      if (data.picking) {
        data.picking = false;
        want(ui, 'slot' + data.selected);
        return;
      }
      if (data.waiting >= 0) {
        armed = -1;
        data.waiting = -1;
        want(ui, 'slot' + data.selected);
        return;
      }
      UI.close('slots');
    },
  }),
);

/**
 * The class of a slot's hero, for its card's icon.
 * @param {SlotSummary | null} sum the slot's summary
 * @returns {string} the class id, or '' when the slot names none
 */
function classOf(sum) {
  return sum && sum.heroClass ? sum.heroClass : '';
}
/**
 * Draws one slot card. item.screenOptions carries the slot number and its summary.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {import('../widgets.js').WidgetRecord & { screenOptions: { slot: number, sum: SlotSummary | null } }} item the
 *   card
 * @param {boolean} focused whether it has the focus
 */
function drawCard(ctx, item, focused) {
  const textStyles = styles(),
    colors = color(),
    slot = item.screenOptions.slot,
    sum = item.screenOptions.sum,
    state = slotState(sum);
  ctx.fillStyle = state === 'empty' ? colors.empty : focused ? colors.cardSelected : colors.card;
  Widgets.roundedRect(ctx, item.x, item.y, item.w, item.h, 8);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = colors.edge;
  ctx.stroke();
  const iconX = item.x + 44,
    iconY = item.y + item.h / 2;
  if (state === 'save' && Sprites.has('icon:' + classOf(sum))) Widgets.icon(ctx, classOf(sum), iconX, iconY, 46);
  else if ((state === 'locked' || state === 'damaged') && Sprites.has('icon:lock')) {
    Widgets.icon(ctx, state === 'locked' ? 'lock' : 'warn', iconX, iconY, 40);
  } else if (Sprites.has('icon:save')) {
    ctx.globalAlpha = 0.45;
    Widgets.icon(ctx, 'save', iconX, iconY, 36);
    ctx.globalAlpha = 1;
  }
  TextDraw.draw(ctx, slotTitle(sum, slot), item.x + 84, item.y + 24, state === 'save' ? textStyles.h2 : textStyles.h3);
  TextDraw.draw(
    ctx,
    slotLine(sum),
    item.x + 84,
    item.y + 52,
    state === 'locked' || state === 'damaged' ? textStyles.bad : textStyles.smallInk,
  );
  const when = slotWhen(sum),
    fail = state === 'save' || state === 'empty' ? saveFail(slot) : null;
  // The last save of this slot did not work: what the card shows is older than the game that was played.
  if (fail) TextDraw.draw(ctx, translate('ui.slots.failed'), item.x + 84, item.y + 74, textStyles.bad);
  else if (when) TextDraw.draw(ctx, when, item.x + 84, item.y + 74, textStyles.small);
  if (state === 'save') {
    TextDraw.draw(
      ctx,
      translate('ui.slots.slot', { slot: slot + 1 }),
      item.x + item.w - 14,
      item.y + 24,
      textStyles.smallRight,
    );
  }
  if (inPlay(slot)) {
    TextDraw.draw(ctx, translate('ui.slots.playing'), item.x + item.w - 14, item.y + 74, textStyles.smallRight);
  }
}
