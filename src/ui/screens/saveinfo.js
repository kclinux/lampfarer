// Save notice. ARCHITECTURE 3.19 and 3.22. params.kind:
//   'storage'  saving does not work in this browser (storage full, refused, or private mode): the game
//              goes on in this window only; Export keeps it. The HUD opens this at the first calm moment.
//   'restored' the slot could not be read, and its backup (params.savedAt) was loaded instead.
import { defineScreen } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { TextDraw } from '../../gfx/text.js';
import { Sprites } from '../../gfx/sprites.js';
import { Game, State } from '../../game/state.js';
import { Sfx } from '../../audio/sfx.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';
import { styles, footer, keyLine, hintLine, ago, exportGame, VIEW_WIDTH, VIEW_HEIGHT } from './_lib.js';

const PANEL_X = VIEW_WIDTH / 2 - 290,
  PANEL_Y = 90,
  PANEL_WIDTH = 580,
  PANEL_HEIGHT = 330;
const FOOT = ['left', 'ui.key.choose', 'confirm', 'ui.key.select'];

/** @typedef {{ kind: string, at: number }} SaveInfoData */
/** @typedef {import('../ui.js').ScreenDefinition<SaveInfoData, { kind?: string, savedAt?: number }>} SaveInfo */
defineScreen(
  'saveinfo',
  /** @satisfies {SaveInfo} */ ({
    modal: true,
    pause: true,
    dim: 0.6,
    enter(ui, params) {
      ui.data.kind = params && params.kind === 'restored' ? 'restored' : 'storage';
      ui.data.at = params && params.savedAt !== undefined && params.savedAt > 0 ? params.savedAt : 0;
    },
    layout(ui) {
      const storage = ui.data.kind === 'storage';
      if (storage && State.active) {
        ui.button(
          'export',
          PANEL_X + 50,
          PANEL_Y + PANEL_HEIGHT - 64,
          220,
          44,
          translate('ui.saveinfo.export'),
          function () {
            if (exportGame()) {
              Sfx.play('ui_save');
              UI.toast(translate('ui.export.done', { slot: Game.slot + 1 }));
              UI.close('saveinfo');
            } else UI.toast(translate('ui.export.failed'));
          },
          { hint: translate('ui.saveinfo.export.hint') },
        );
      }
      ui.button(
        'ok',
        PANEL_X + PANEL_WIDTH - 270,
        PANEL_Y + PANEL_HEIGHT - 64,
        220,
        44,
        translate(storage ? 'ui.saveinfo.later' : 'ui.saveinfo.ok'),
        function () {
          UI.close('saveinfo');
        },
      );
      if (storage && State.active && ui.time === 0) ui.focus('export');
    },
    draw(ctx, ui) {
      const textStyles = styles(),
        storage = ui.data.kind === 'storage';
      Widgets.panel(ctx, PANEL_X, PANEL_Y, PANEL_WIDTH, PANEL_HEIGHT, 'parchment');
      Widgets.title(
        ctx,
        translate(storage ? 'ui.saveinfo.storage.title' : 'ui.saveinfo.restored.title'),
        PANEL_X,
        PANEL_Y + 8,
        PANEL_WIDTH,
      );
      if (Sprites.has('icon:warn')) Widgets.icon(ctx, 'warn', PANEL_X + 50, PANEL_Y + 90, 40);
      TextDraw.rich(
        ctx,
        storage ? translate('ui.saveinfo.storage') : translate('ui.saveinfo.restored', { ago: ago(ui.data.at) }),
        PANEL_X + 86,
        PANEL_Y + 72,
        textStyles.rich,
        PANEL_WIDTH - 126,
      );
      ui.drawWidgets(ctx);
      hintLine(
        ctx,
        ui.hintText,
        VIEW_WIDTH / 2,
        PANEL_Y + PANEL_HEIGHT - 84,
        textStyles.smallCentered,
        PANEL_WIDTH - 40,
        1,
      );
      footer(ctx, VIEW_HEIGHT - 26, keyLine(ui, FOOT));
    },
    back() {
      UI.close('saveinfo');
    },
  }),
);
