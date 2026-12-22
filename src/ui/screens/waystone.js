// Waystone. ARCHITECTURE 3.19, DESIGN 6.3. The Waystone object has already rested the hero, set the
// respawn point and saved (src/world/objects/waystone.js) before it opens this screen with { roomId }.
// Here: what that did, and fast travel to any other Waystone found.
import { REGION_IDS, indexIn } from '../../core/const.js';
import { defineScreen, Registry } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { TextDraw } from '../../gfx/text.js';
import { Palette } from '../../gfx/palette.js';
import { Sprites } from '../../gfx/sprites.js';
import { Game } from '../../game/state.js';
import { Play } from '../../game/play.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';
import { styles, footer, keyLine, roomName, regionName, notSaved, VIEW_WIDTH, VIEW_HEIGHT } from './_lib.js';

const PANEL_X = VIEW_WIDTH / 2 - 280,
  PANEL_Y = 40,
  PANEL_WIDTH = 560,
  PANEL_HEIGHT = 430,
  LIST_X = PANEL_X + 30,
  LIST_Y = PANEL_Y + 150,
  LIST_WIDTH = PANEL_WIDTH - 60,
  LIST_HEIGHT = 200;
const FOOT = ['up', 'ui.key.choose', 'confirm', 'ui.waystone.go', 'cancel', 'ui.key.back'];

/**
 * What Enter does on the focused widget: travel from the list, else press the button (Stay).
 * @param {string} id the focused widget's id
 * @returns {string} the strings key of the footer's Enter label
 */
export function enterKey(id) {
  return id === 'travel' ? 'ui.waystone.go' : 'ui.key.select';
}
/**
 * Where a room's region comes in the story.
 * @param {string} id a registered room id
 * @returns {number} the region's index in REGION_IDS
 */
function regionRank(id) {
  const definition = Registry.get('room', id);
  return definition ? indexIn(REGION_IDS, definition.region) : -1;
}
/**
 * The other Waystones found, to travel to: by region in story order, then by room id.
 * @param {string} here the room id of this Waystone
 * @returns {string[]} their room ids
 */
function others(here) {
  /** @type {string[]} */
  const out = [];
  for (const id of Game.waystones) if (id !== here && Registry.has('room', id)) out.push(id);
  out.sort(function (left, right) {
    return regionRank(left) - regionRank(right) || (left < right ? -1 : 1);
  });
  return out;
}
/**
 * Draws one row of the travel list: the Waystone's icon, its room and its region.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {{ text: string, region: string }} rowData the row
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
  if (Sprites.has('icon:waystone')) Widgets.icon(ctx, 'waystone', x + 16, y + height / 2, 22);
  TextDraw.draw(ctx, rowData.text, x + 36, y + height / 2 + 1, textStyles.smallInk);
  TextDraw.draw(ctx, rowData.region, x + width - 12, y + height / 2 + 1, textStyles.smallRight);
}

defineScreen(
  'waystone',
  /** @satisfies {import('../ui.js').ScreenDefinition<{ here: string, selectedIndex: number }, { roomId?: string }>} */ ({
    modal: true,
    pause: true,
    dim: 0.5,
    enter(ui, params) {
      ui.data.here = params && typeof params.roomId === 'string' ? params.roomId : Play.room ? Play.room.id : '';
      ui.data.selectedIndex = 0;
    },
    layout(ui) {
      const data = ui.data,
        ids = others(data.here);
      if (ids.length) {
        ui.list(
          'travel',
          LIST_X,
          LIST_Y,
          LIST_WIDTH,
          LIST_HEIGHT,
          ids.map(function (id) {
            const definition = Registry.get('room', id);
            return { id, text: roomName(id), region: regionName(definition ? definition.region : null) };
          }),
          data.selectedIndex,
          function (index, go) {
            data.selectedIndex = index;
            if (go) {
              UI.close('waystone');
              Play.fastTravel(ids[index]);
            }
          },
          { rowHeight: 36, drawRow: row },
        );
      }
      ui.button(
        'stay',
        PANEL_X + PANEL_WIDTH / 2 - 100,
        PANEL_Y + PANEL_HEIGHT - 60,
        200,
        42,
        translate('ui.waystone.stay'),
        function () {
          UI.close('waystone');
        },
      );
    },
    draw(ctx, ui) {
      const textStyles = styles(),
        data = ui.data;
      Widgets.panel(ctx, PANEL_X, PANEL_Y, PANEL_WIDTH, PANEL_HEIGHT, 'parchment');
      Widgets.title(ctx, roomName(data.here) || translate('ui.waystone.title'), PANEL_X, PANEL_Y + 8, PANEL_WIDTH);
      TextDraw.draw(ctx, translate('ui.waystone.rested'), VIEW_WIDTH / 2, PANEL_Y + 70, textStyles.bodyCentered);
      TextDraw.draw(
        ctx,
        notSaved() ? translate('ui.hud.notsaved') : translate('ui.waystone.saved'),
        VIEW_WIDTH / 2,
        PANEL_Y + 96,
        notSaved() ? textStyles.badCentered : textStyles.smallCentered,
      );
      TextDraw.draw(ctx, translate('ui.waystone.travel'), LIST_X, LIST_Y - 18, textStyles.h3);
      if (!others(data.here).length) {
        TextDraw.rich(ctx, translate('ui.waystone.none'), LIST_X, LIST_Y + 4, textStyles.rich, LIST_WIDTH);
      }
      ui.drawWidgets(ctx);
      footer(ctx, VIEW_HEIGHT - 24, keyLine(ui, FOOT, enterKey));
    },
    back() {
      UI.close('waystone');
    },
  }),
);
