// Hints. ARCHITECTURE 3.19, DESIGN 6.4. The hints of this room revealed so far, and the next one on
// request. Revealing goes through the room (Play.room.nextHint), which keeps the count in the save.
import { defineScreen } from '../../core/registry.js';
import { translate, Strings } from '../../core/strings.js';
import { TextDraw } from '../../gfx/text.js';
import { Sfx } from '../../audio/sfx.js';
import { State } from '../../game/state.js';
import { Play } from '../../game/play.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';
import { styles, footer, keyLine, hintLine, VIEW_WIDTH, VIEW_HEIGHT } from './_lib.js';

const PANEL_X = VIEW_WIDTH / 2 - 300,
  PANEL_Y = 40,
  PANEL_WIDTH = 600,
  PANEL_HEIGHT = 420;
const FOOT = ['confirm', 'ui.key.select', 'cancel', 'ui.key.back'];

function hints() {
  const room = Play.room;
  return room && Array.isArray(room.definition.hints) ? room.definition.hints : [];
}
function shown() {
  const room = Play.room;
  return room && State.active ? Math.min(hints().length, State.room(room.id).h) : 0;
}

defineScreen(
  'hint',
  /** @satisfies {import('../ui.js').ScreenDefinition} */ ({
    modal: true,
    pause: true,
    dim: 0.6,
    layout(ui) {
      const all = hints().length,
        count = shown();
      ui.button(
        'next',
        PANEL_X + 40,
        PANEL_Y + PANEL_HEIGHT - 60,
        250,
        42,
        translate(count === 0 ? 'ui.hint.first' : 'ui.hint.next'),
        function () {
          const hint = Play.room ? Play.room.nextHint() : null;
          if (hint) Sfx.play('ui_hint');
        },
        count >= all
          ? { disabled: true, hint: translate('ui.hint.all') }
          : { hint: translate('ui.hint.next.hint', { hints: all - count }) },
      );
      ui.button(
        'back',
        PANEL_X + PANEL_WIDTH - 200,
        PANEL_Y + PANEL_HEIGHT - 60,
        160,
        42,
        translate('ui.back'),
        function () {
          UI.close('hint');
        },
      );
    },
    draw(ctx, ui) {
      const textStyles = styles(),
        room = Play.room,
        list = hints(),
        count = shown();
      Widgets.panel(ctx, PANEL_X, PANEL_Y, PANEL_WIDTH, PANEL_HEIGHT, 'parchment');
      Widgets.title(ctx, translate('ui.hint.title'), PANEL_X, PANEL_Y + 8, PANEL_WIDTH);
      if (room) TextDraw.draw(ctx, room.name, VIEW_WIDTH / 2, PANEL_Y + 66, textStyles.h3Centered);
      let y = PANEL_Y + 90;
      if (!list.length) {
        TextDraw.rich(ctx, translate('ui.hint.none'), PANEL_X + 40, y, textStyles.rich, PANEL_WIDTH - 80);
      } else if (count === 0) {
        TextDraw.rich(ctx, translate('ui.hint.ask'), PANEL_X + 40, y, textStyles.rich, PANEL_WIDTH - 80);
      }
      for (let i = 0; i < count; i++) {
        TextDraw.draw(ctx, String(i + 1), PANEL_X + 46, y + 11, textStyles.h3);
        y +=
          TextDraw.rich(
            ctx,
            Strings.resolve('room.' + (room ? room.id : '') + '.hint.' + i, list[i]),
            PANEL_X + 70,
            y,
            textStyles.rich,
            PANEL_WIDTH - 110,
          ) + 12;
      }
      ui.drawWidgets(ctx);
      hintLine(
        ctx,
        ui.hintText,
        VIEW_WIDTH / 2,
        PANEL_Y + PANEL_HEIGHT - 76,
        textStyles.smallCentered,
        PANEL_WIDTH - 40,
        1,
      );
      footer(ctx, VIEW_HEIGHT - 26, keyLine(ui, FOOT));
    },
    back() {
      UI.close('hint');
    },
  }),
);
