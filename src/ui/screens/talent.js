// Talent pick. ARCHITECTURE 3.19, DESIGN 4.4. One of two, at levels 3, 6, 9 and 12. The HUD opens it
// when a pick is waiting and the room is calm; the journal opens it too. "Later" puts it off.
import { defineScreen } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { TextDraw } from '../../gfx/text.js';
import { Palette } from '../../gfx/palette.js';
import { Sprites } from '../../gfx/sprites.js';
import { Game } from '../../game/state.js';
import { Progress } from '../../game/progress.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';
import { styles, footer, keyLine, VIEW_WIDTH, VIEW_HEIGHT } from './_lib.js';

const CARD_WIDTH = 330,
  CARD_HEIGHT = 200,
  GAP = 40,
  CARD_X = VIEW_WIDTH / 2 - CARD_WIDTH - GAP / 2,
  CARD_Y = 120;
const FOOT = ['left', 'ui.key.choose', 'confirm', 'ui.key.select', 'cancel', 'ui.talent.later'];

/**
 * Draws a talent's card: its icon, name and what it does.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {import('../widgets.js').WidgetRecord & { screenOptions: { talent: string } }} item the card's widget;
 *   screenOptions.talent is the talent id
 * @param {boolean} focused whether it has the focus
 */
function card(ctx, item, focused) {
  const textStyles = styles(),
    palette = Palette.ui,
    id = item.screenOptions.talent;
  ctx.fillStyle = focused ? Widgets.rgba(palette.brassLight, 0.55) : Widgets.rgba(palette.parchmentDark, 0.5);
  Widgets.roundedRect(ctx, item.x, item.y, item.w, item.h, 10);
  ctx.fill();
  ctx.lineWidth = focused ? 2.5 : 1.5;
  ctx.strokeStyle = palette.brass;
  ctx.stroke();
  if (Sprites.has('icon:talent')) Widgets.icon(ctx, 'talent', item.x + item.w / 2, item.y + 40, 44);
  TextDraw.draw(ctx, translate('talent.' + id + '.name'), item.x + item.w / 2, item.y + 84, textStyles.h2Centered);
  TextDraw.rich(
    ctx,
    translate('talent.' + id + '.desc'),
    item.x + item.w / 2,
    item.y + 110,
    textStyles.richCentered,
    item.w - 40,
  );
}

defineScreen(
  'talent',
  /** @satisfies {import('../ui.js').ScreenDefinition} */ ({
    modal: true,
    pause: true,
    dim: 0.65,
    layout(ui) {
      const choice = Progress.talentChoice();
      if (!choice) {
        UI.close('talent');
        return;
      }
      for (let i = 0; i < 2; i++) {
        const id = choice[i];
        ui.custom('t' + i, CARD_X + i * (CARD_WIDTH + GAP), CARD_Y, CARD_WIDTH, CARD_HEIGHT, {
          focusable: true,
          talent: id,
          draw: card,
          onPress() {
            if (Progress.pickTalent(id)) {
              UI.toast(translate('ui.talent.picked', { name: translate('talent.' + id + '.name') }), { sfx: null });
              UI.close('talent');
            }
          },
        });
      }
      ui.button(
        'later',
        VIEW_WIDTH / 2 - 90,
        CARD_Y + CARD_HEIGHT + 40,
        180,
        40,
        translate('ui.talent.later'),
        function () {
          UI.close('talent');
        },
        { hint: translate('ui.talent.later.hint') },
      );
    },
    draw(ctx, ui) {
      const textStyles = styles();
      Widgets.panel(ctx, CARD_X - 30, CARD_Y - 80, CARD_WIDTH * 2 + GAP + 60, CARD_HEIGHT + 190, 'parchment');
      Widgets.title(
        ctx,
        translate('ui.talent.title', { level: Game.hero.level }),
        CARD_X - 30,
        CARD_Y - 72,
        CARD_WIDTH * 2 + GAP + 60,
      );
      TextDraw.draw(ctx, translate('ui.talent.sub'), VIEW_WIDTH / 2, CARD_Y - 14, textStyles.smallCentered);
      ui.drawWidgets(ctx);
      footer(ctx, VIEW_HEIGHT - 26, keyLine(ui, FOOT));
    },
    back() {
      UI.close('talent');
    },
  }),
);
