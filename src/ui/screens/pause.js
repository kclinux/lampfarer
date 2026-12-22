// Pause menu. ARCHITECTURE 3.19 and 3.22. Resume, Save, Export (with when it was last done), Load,
// Options, Hint, Reset puzzle, Return to Waystone, Quit. Beside it, who is playing and where.
// While saving does not work, Quit asks first and offers Export (ARCHITECTURE 3.19, the pause row).
import { defineScreen, Registry } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { TextDraw } from '../../gfx/text.js';
import { Sprites } from '../../gfx/sprites.js';
import { Palette } from '../../gfx/palette.js';
import { Game, State } from '../../game/state.js';
import { Play } from '../../game/play.js';
import { Save } from '../../game/save.js';
import { Boss } from '../../game/boss.js';
import { Ring } from '../../game/ring.js';
import { Sfx } from '../../audio/sfx.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';
import {
  styles,
  footer,
  keyLine,
  hintBox,
  hintLine,
  ago,
  playTime,
  className,
  regionName,
  roomName,
  drawHero,
  notSaved,
  saveFail,
  failText,
  exportGame,
  VIEW_WIDTH,
  VIEW_HEIGHT,
} from './_lib.js';

/**
 * What the pause screen keeps while open: whether Quit's question is up, and why a save did not work.
 * @typedef {{ guard: boolean, failed: string | null }} PauseData
 */
/** @typedef {import('../ui.js').ScreenUI<PauseData>} PauseUI */

/**
 * Focus wanted from enter() or a button: the widgets of the next layout are not declared yet, so it waits for them.
 * @param {PauseUI} ui the pause screen
 * @param {string} id the widget to focus
 */
function want(ui, id) {
  ui.focus(id);
} // the kernel keeps an id asked for outside layout until the next one
const COLUMN_X = VIEW_WIDTH / 2 - 40,
  BUTTON_WIDTH = 300,
  BUTTON_HEIGHT = 36,
  GAP = 41,
  MENU_Y = 84;
const CARD_X = COLUMN_X - 290,
  CARD_WIDTH = 270; // the hero card, left of the menu
const FOOT = ['up', 'ui.key.choose', 'confirm', 'ui.key.select', 'cancel', 'ui.key.resume'];

/**
 * Foes about: no saving and no leaving by Waystone (the save would hold a half-fought room).
 * @returns {boolean} true while a sealed room, a boss or the Ember Ring fight is on
 */
function fighting() {
  return !!(Play.room && Play.room.sealed) || !!(Boss.active && !Boss.active.entity.dead) || !!Ring.active;
}
/**
 * When this slot was last saved.
 * @returns {number} the epoch time in ms, or 0 for never
 */
function lastSaved() {
  const summary = Save.summaries()[Game.slot];
  return summary && summary.savedAt !== undefined && summary.savedAt > 0 ? summary.savedAt : 0;
}

/** Resume: closes the pause menu. */
function resume() {
  UI.close('pause');
}
/**
 * Save. A save that did not work says so here, in words, with what to do: the pause menu makes way for the reason,
 * Export (focused) and Back.
 * @param {PauseUI} ui the pause screen
 */
function save(ui) {
  if (fighting()) {
    UI.toast(translate('ui.pause.save.fight'));
    return;
  }
  if (Play.save('manual')) return; // the HUD says "Saved"
  ui.data.failed = saveFail(Game.slot) || 'other';
  want(ui, 'f_export');
}
/**
 * Export: saves first when there is something to save and saving is possible, then exports the game in play to a
 * file; a toast says how it went.
 * @returns {boolean} true when the export worked
 */
function exportNow() {
  if (State.active && Save.dirty() && !fighting() && !notSaved()) Play.save('manual');
  const ok = exportGame();
  if (ok) {
    Sfx.play('ui_save');
    UI.toast(translate('ui.export.done', { slot: Game.slot + 1 }));
  } else UI.toast(translate('ui.export.failed'));
  return ok;
}
/**
 * Quit to the title: saves first; while saving does not work, asks and offers Export; asks when unsaved progress
 * would be lost.
 * @param {PauseUI} ui the pause screen
 */
function quit(ui) {
  if (notSaved()) {
    // nothing is kept when this window closes: ask, offer Export
    ui.data.guard = true;
    want(ui, 'g_export');
    return;
  }
  if (Save.dirty()) {
    if (!fighting() && Play.save('manual')) {
      Play.quitToTitle();
      return;
    }
    if (notSaved()) {
      ui.data.guard = true;
      want(ui, 'g_export');
      return;
    }
    UI.confirm(translate('ui.pause.quit.lose', { ago: ago(lastSaved()) }), function () {
      Play.quitToTitle();
    });
    return;
  }
  Play.quitToTitle();
}

defineScreen(
  'pause',
  /** @satisfies {import('../ui.js').ScreenDefinition<PauseData>} */ ({
    modal: true,
    pause: true,
    dim: 0.55,
    enter(ui) {
      ui.data.guard = false;
      ui.data.failed = null;
      Save.refresh();
    },
    layout(ui) {
      const data = ui.data;
      if (data.guard) {
        const y = VIEW_HEIGHT / 2 + 30,
          x = VIEW_WIDTH / 2 - 300;
        ui.label(
          'g_text',
          VIEW_WIDTH / 2,
          VIEW_HEIGHT / 2 - 80,
          translate('ui.pause.quit.session', { ago: ago(lastSaved()) }),
          {
            size: 20,
            align: 'center',
            color: Palette.ui.ink,
            maxWidth: 540,
          },
        );
        ui.button('g_export', x, y, 190, 44, translate('ui.pause.export'), function () {
          if (exportNow()) {
            data.guard = false;
            Play.quitToTitle();
          }
        });
        ui.button('g_yes', x + 205, y, 190, 44, translate('ui.pause.quit.anyway'), function () {
          data.guard = false;
          Play.quitToTitle();
        });
        ui.button('g_cancel', x + 410, y, 190, 44, translate('ui.guard.cancel'), function () {
          data.guard = false;
          want(ui, 'quit');
        });
        return;
      }
      if (data.failed) {
        const y = VIEW_HEIGHT / 2 + 30,
          x = VIEW_WIDTH / 2 - 200;
        ui.label('f_text', VIEW_WIDTH / 2, VIEW_HEIGHT / 2 - 80, failText(data.failed), {
          size: 20,
          align: 'center',
          color: Palette.ui.ink,
          maxWidth: 540,
        });
        ui.button(
          'f_export',
          x,
          y,
          190,
          44,
          translate('ui.pause.export'),
          function () {
            if (exportNow()) {
              data.failed = null;
              want(ui, 'save');
            }
          },
          { hint: translate('ui.save.failed.export') },
        );
        ui.button('f_back', x + 210, y, 190, 44, translate('ui.back'), function () {
          data.failed = null;
          want(ui, 'save');
        });
        return;
      }
      const fight = fighting(),
        room = Play.room;
      const last = Save.lastExport(Game.slot);
      let y = MENU_Y;
      /**
       * Declares the next button of the menu column.
       * @param {string} id the widget id
       * @param {string} key the string key of its text
       * @param {() => void} fn what it does
       * @param {import('../widgets.js').WidgetOptions} options its hint, and whether it is disabled
       */
      const row = function (id, key, fn, options) {
        ui.button(id, COLUMN_X, y, BUTTON_WIDTH, BUTTON_HEIGHT, translate(key), fn, options);
        y += GAP;
      };
      row('resume', 'ui.pause.resume', resume, { hint: translate('ui.pause.resume.hint') });
      row(
        'save',
        'ui.pause.save',
        function () {
          save(ui);
        },
        fight
          ? { disabled: true, hint: translate('ui.pause.save.fight') }
          : {
              hint:
                lastSaved() > 0
                  ? translate('ui.pause.save.hint', { ago: ago(lastSaved()) })
                  : translate('ui.pause.saved.none'),
            },
      );
      row('export', 'ui.pause.export', exportNow, {
        hint: last > 0 ? translate('ui.pause.export.last', { ago: ago(last) }) : translate('ui.pause.export.never'),
      });
      row(
        'load',
        'ui.pause.load',
        function () {
          if (Registry.has('screen', 'slots')) UI.open('slots', { mode: 'load' });
        },
        { hint: translate('ui.pause.load.hint') },
      );
      row(
        'options',
        'ui.pause.options',
        function () {
          if (Registry.has('screen', 'options')) UI.open('options');
        },
        { hint: translate('ui.pause.options.hint') },
      );
      const hints = room && Array.isArray(room.definition.hints) && room.definition.hints.length > 0;
      row(
        'hint',
        'ui.pause.hint',
        function () {
          if (Registry.has('screen', 'hint')) UI.open('hint');
        },
        hints ? { hint: translate('ui.pause.hint.hint') } : { disabled: true, hint: translate('ui.pause.hint.none') },
      );
      const puzzle = room && room.definition.puzzle;
      row(
        'reset',
        'ui.pause.reset',
        function () {
          UI.close('pause');
          Play.resetPuzzle();
        },
        puzzle
          ? { hint: translate('ui.pause.reset.hint') }
          : { disabled: true, hint: translate('ui.pause.reset.none') },
      );
      const home = Game.respawn && Game.respawn.room && room && Game.respawn.room !== room.id;
      row(
        'waystone',
        'ui.pause.waystone',
        function () {
          UI.close('pause');
          Play.returnToWaystone();
        },
        fight
          ? { disabled: true, hint: translate('ui.pause.waystone.fight') }
          : home
            ? { hint: translate('ui.pause.waystone.hint', { room: roomName(Game.respawn.room) }) }
            : { disabled: true, hint: translate('ui.pause.waystone.here') },
      );
      row(
        'quit',
        'ui.pause.quit',
        function () {
          quit(ui);
        },
        { hint: notSaved() ? translate('ui.pause.quit.warn') : translate('ui.pause.quit.hint') },
      );
    },
    draw(ctx, ui) {
      const textStyles = styles(),
        data = ui.data;
      if (data.guard || data.failed) {
        Widgets.panel(ctx, VIEW_WIDTH / 2 - 330, VIEW_HEIGHT / 2 - 130, 660, 236, 'parchment');
        if (data.failed) {
          Widgets.title(ctx, translate('ui.save.failed.title'), VIEW_WIDTH / 2 - 330, VIEW_HEIGHT / 2 - 124, 660);
        }
        ui.drawWidgets(ctx);
        hintLine(ctx, ui.hintText, VIEW_WIDTH / 2, VIEW_HEIGHT / 2 + 92, textStyles.smallCentered, 620, 1);
        return;
      }
      Widgets.panel(ctx, COLUMN_X - 24, MENU_Y - 60, BUTTON_WIDTH + 48, GAP * 9 + 78, 'parchment');
      Widgets.title(ctx, translate('ui.pause.title'), COLUMN_X - 24, MENU_Y - 52, BUTTON_WIDTH + 48);
      ui.drawWidgets(ctx);
      // The hero card.
      const hero = Game.hero;
      Widgets.panel(ctx, CARD_X, MENU_Y - 60, CARD_WIDTH, 300, 'parchment');
      ctx.fillStyle = Widgets.rgba('#17121c', 0.18);
      Widgets.roundedRect(ctx, CARD_X + 16, MENU_Y - 44, 80, 96, 8);
      ctx.fill();
      drawHero(ctx, hero.cls, hero.look, CARD_X + 56, MENU_Y + 46, 1.7, 0, 2, 1);
      TextDraw.draw(ctx, hero.name, CARD_X + 108, MENU_Y - 30, textStyles.h2);
      TextDraw.draw(
        ctx,
        translate('ui.pause.who', { cls: className(hero.cls), level: hero.level }),
        CARD_X + 108,
        MENU_Y - 4,
        textStyles.smallInk,
      );
      TextDraw.draw(ctx, translate('ui.diff.' + Game.difficulty), CARD_X + 108, MENU_Y + 20, textStyles.small);
      let y = MENU_Y + 70;
      const room = Play.room;
      if (room) {
        TextDraw.draw(ctx, regionName(room.definition.region), CARD_X + 16, y, textStyles.h3);
        TextDraw.draw(ctx, room.name, CARD_X + 16, y + 22, textStyles.body);
      }
      y += 56;
      TextDraw.draw(
        ctx,
        translate('ui.pause.time', { time: playTime(Game.tally.time) }),
        CARD_X + 16,
        y,
        textStyles.smallInk,
      );
      TextDraw.draw(
        ctx,
        lastSaved() > 0 ? translate('ui.pause.saved', { ago: ago(lastSaved()) }) : translate('ui.pause.saved.none'),
        CARD_X + 16,
        y + 24,
        textStyles.smallInk,
      );
      const last = Save.lastExport(Game.slot);
      TextDraw.draw(
        ctx,
        last > 0 ? translate('ui.pause.export.last', { ago: ago(last) }) : translate('ui.pause.export.never'),
        CARD_X + 16,
        y + 48,
        last > 0 ? textStyles.smallInk : textStyles.bad,
      );
      if (notSaved()) {
        if (Sprites.has('icon:warn')) Widgets.icon(ctx, 'warn', CARD_X + 26, y + 76, 20);
        TextDraw.draw(ctx, translate('ui.hud.notsaved'), CARD_X + 42, y + 76, textStyles.bad);
      }
      hintBox(ctx, ui.hintText, VIEW_WIDTH / 2, VIEW_HEIGHT - 38, textStyles.lightCentered, 660, VIEW_WIDTH - 40);
      footer(ctx, VIEW_HEIGHT - 18, keyLine(ui, FOOT));
    },
    back(ui) {
      if (ui.data.guard) {
        ui.data.guard = false;
        want(ui, 'quit');
        return;
      }
      if (ui.data.failed) {
        ui.data.failed = null;
        want(ui, 'save');
        return;
      }
      UI.close('pause');
    },
  }),
);
