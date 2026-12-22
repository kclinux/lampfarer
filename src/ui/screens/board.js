// The notice board. ARCHITECTURE 3.19, DESIGN 5.3. Fenn's bounties: each region posts its own once the
// hero has been there. A bounty is taken just by being posted; this board shows what each asks, how far
// along it is, and what it pays.
import { regionOfRoom } from '../../core/const.js';
import { defineScreen, Registry } from '../../core/registry.js';
import { translate, Strings } from '../../core/strings.js';
import { TextDraw } from '../../gfx/text.js';
import { Palette } from '../../gfx/palette.js';
import { Sprites } from '../../gfx/sprites.js';
import { Quests } from '../../game/quests.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';
import { styles, footer, regionName, roomName, VIEW_WIDTH, VIEW_HEIGHT } from './_lib.js';

const PANEL_X = 60,
  PANEL_Y = 18,
  PANEL_WIDTH = VIEW_WIDTH - 120,
  PANEL_HEIGHT = 468,
  LIST_X = PANEL_X + 26,
  LIST_Y = PANEL_Y + 82,
  LIST_WIDTH = 340,
  LIST_HEIGHT = PANEL_HEIGHT - 150;
const FOOT = ['up', 'ui.key.choose', 'cancel', 'ui.key.back'];

/**
 * The region a bounty belongs to: the room its posting waits for ('flag:visited.tw_01').
 * @param {{ start?: unknown }} definition the bounty's quest definition
 * @returns {string} the region id, or '' when its start names no room of a region
 */
function regionOf(definition) {
  const match = /^flag:visited\.([a-z]{2}_[a-z0-9_]+)$/.exec(
    typeof definition.start === 'string' ? definition.start : '',
  );
  return match ? regionOfRoom(match[1]) || '' : '';
}
/**
 * The bounties posted: those not locked that have a title, open ones first, each part in the board's order.
 * @returns {string[]} their quest ids
 */
function posted() {
  /** @type {string[]} */
  const out = [];
  for (const id of Registry.ids('quest')) {
    const definition = Registry.get('quest', id);
    if (
      !definition ||
      definition.kind !== 'bounty' ||
      Quests.state(id) === 'locked' ||
      !Strings.has('bounty.' + id + '.title')
    ) {
      continue;
    }
    out.push(id);
  }
  out.sort(function (left, right) {
    const leftDone = Quests.state(left) === 'done' ? 1 : 0,
      rightDone = Quests.state(right) === 'done' ? 1 : 0;
    return leftDone - rightDone || Quests.order(left) - Quests.order(right);
  });
  return out;
}
/**
 * Draws one row of the bounty list: a bounty or a check icon, and the title.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {{ text: string, done: boolean }} rowData the row
 * @param {number} x the row's left edge
 * @param {number} y the row's top edge
 * @param {number} width the row's width
 * @param {number} height the row's height
 * @param {boolean} focused whether it has the focus
 */
function row(ctx, rowData, x, y, width, height, focused) {
  const textStyles = styles(),
    palette = Palette.ui;
  if (focused) {
    ctx.fillStyle = Widgets.rgba(palette.brassLight, 0.55);
    Widgets.roundedRect(ctx, x + 2, y + 1, width - 4, height - 2, 4);
    ctx.fill();
  }
  const icon = rowData.done ? 'check' : 'bounty';
  if (Sprites.has('icon:' + icon)) Widgets.icon(ctx, icon, x + 16, y + height / 2, 20);
  TextDraw.draw(ctx, rowData.text, x + 34, y + height / 2 + 1, rowData.done ? textStyles.small : textStyles.smallInk);
}

defineScreen(
  'board',
  /** @satisfies {import('../ui.js').ScreenDefinition<{ selectedIndex: number }>} */ ({
    modal: true,
    pause: true,
    dim: 0.6,
    enter(ui) {
      ui.data.selectedIndex = 0;
    },
    layout(ui) {
      const data = ui.data,
        ids = posted();
      if (ids.length) {
        if (data.selectedIndex >= ids.length) data.selectedIndex = ids.length - 1;
        ui.list(
          'bounties',
          LIST_X,
          LIST_Y,
          LIST_WIDTH,
          LIST_HEIGHT,
          ids.map(function (id) {
            return { id, text: translate('bounty.' + id + '.title'), done: Quests.state(id) === 'done' };
          }),
          data.selectedIndex,
          function (index) {
            data.selectedIndex = index;
          },
          { rowHeight: 36, drawRow: row },
        );
      }
      ui.button('back', LIST_X, PANEL_Y + PANEL_HEIGHT - 56, 160, 40, translate('ui.back'), function () {
        UI.close('board');
      });
    },
    draw(ctx, ui) {
      const textStyles = styles(),
        ids = posted();
      Widgets.panel(ctx, PANEL_X, PANEL_Y, PANEL_WIDTH, PANEL_HEIGHT, 'parchment');
      Widgets.title(ctx, translate('ui.board.title'), PANEL_X, PANEL_Y + 8, PANEL_WIDTH);
      ui.drawWidgets(ctx);
      const x = LIST_X + LIST_WIDTH + 30,
        width = PANEL_X + PANEL_WIDTH - 26 - x;
      if (!ids.length) {
        TextDraw.rich(ctx, translate('ui.board.none'), x, LIST_Y, textStyles.rich, width);
        footer(ctx, VIEW_HEIGHT - 24, FOOT);
        return;
      }
      const id = ids[Math.min(ui.data.selectedIndex, ids.length - 1)],
        definition = Registry.get('quest', id),
        done = Quests.state(id) === 'done';
      if (!definition) return; // never: posted() lists registered bounties only
      const region = regionOf(definition);
      if (region) TextDraw.draw(ctx, regionName(region), x, LIST_Y + 10, textStyles.h3);
      TextDraw.draw(ctx, translate('bounty.' + id + '.title'), x, LIST_Y + 38, textStyles.h2);
      let y = LIST_Y + 58;
      if (Strings.has('bounty.' + id + '.desc')) {
        y += TextDraw.rich(ctx, translate('bounty.' + id + '.desc'), x, y, textStyles.rich, width) + 12;
      }
      if (definition.count && definition.count.target > 0) {
        TextDraw.draw(
          ctx,
          translate('ui.count', {
            count: done ? definition.count.target : Quests.count(id),
            of: definition.count.target,
          }),
          x,
          y + 10,
          textStyles.body,
        );
        y += 28;
      }
      if (definition.clean) {
        TextDraw.draw(
          ctx,
          translate('ui.quest.clean', { room: roomName(definition.clean.room) }),
          x,
          y + 10,
          textStyles.body,
        );
        y += 28;
      }
      if (done) {
        TextDraw.draw(ctx, translate('ui.board.done'), x, y + 10, textStyles.good);
        y += 28;
      }
      if (definition.reward) {
        TextDraw.draw(ctx, translate('ui.quest.reward'), x, y + 14, textStyles.small);
        Widgets.cost(ctx, definition.reward, x + 100, y + 14);
      }
      footer(ctx, VIEW_HEIGHT - 24, FOOT);
    },
    back() {
      UI.close('board');
    },
  }),
);
