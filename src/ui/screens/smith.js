// The smith. ARCHITECTURE 3.19, DESIGN 5.3. Brannoch tempers the four pieces of gear, levels 1 to 5.
// Costs come from the economy table through Progress.upgradeCost; what is missing is named ("2 more Deepglass").
import { GEAR_SLOTS, RESOURCE_IDS } from '../../core/const.js';
import { defineScreen } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { TextDraw } from '../../gfx/text.js';
import { Palette } from '../../gfx/palette.js';
import { Sprites } from '../../gfx/sprites.js';
import { Game } from '../../game/state.js';
import { Progress } from '../../game/progress.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';
import { styles, footer, keyLine, hintLine, gearName, missingText, VIEW_WIDTH, VIEW_HEIGHT } from './_lib.js';
import { TAU } from '../../core/mathx.js';

const PANEL_X = 70,
  PANEL_Y = 18,
  PANEL_WIDTH = VIEW_WIDTH - 140,
  PANEL_HEIGHT = 468,
  ROW_Y = PANEL_Y + 92,
  ROW_HEIGHT = 78;
// A row's three lines, from its top: the name and the cost; the level dots and what the next level brings; and what
// the player still lacks. The last has a line of its own because it does not fit beside the cost or the next-level
// text: at level 5 it is "300 more Glim, 5 more Cinder Ore, 1 more Warden Core".
const LINE1 = 22,
  LINE2 = 44,
  LINE3 = 64;
const FOOT = ['up', 'ui.key.choose', 'confirm', 'ui.smith.temper', 'cancel', 'ui.key.back'];
/** @type {Record<string, number>} the resources held, drawn as a cost line */
const have = { glim: 0, resin: 0, glass: 0, ore: 0, core: 0 };

/**
 * A gear piece's level.
 * @param {string} slot a gear slot (GEAR_SLOTS)
 * @returns {number} its level, 1 to 5
 */
function levelOf(slot) {
  /** @type {Readonly<Record<string, number>>} */
  const gear = Game.gear;
  return gear[slot];
}

/**
 * The perk a gear piece gains at a level: levels 3 and 5 bring one.
 * @param {string} slot a gear slot (GEAR_SLOTS)
 * @param {number} level the level
 * @returns {string} the perk's text, or '' for a level without one
 */
function perkAt(slot, level) {
  return level === 3 || level === 5 ? translate('gear.' + slot + '.perk' + level) : '';
}

defineScreen(
  'smith',
  /** @satisfies {import('../ui.js').ScreenDefinition} */ ({
    modal: true,
    pause: true,
    dim: 0.6,
    layout(ui) {
      for (let i = 0; i < GEAR_SLOTS.length; i++) {
        const slot = GEAR_SLOTS[i],
          cost = Progress.upgradeCost(slot),
          y = ROW_Y + i * ROW_HEIGHT + 18;
        if (!cost) {
          ui.button('up_' + slot, PANEL_X + PANEL_WIDTH - 190, y, 160, 40, translate('ui.smith.done'), null, {
            disabled: true,
            hint: translate('ui.gear.max'),
          });
          continue;
        }
        const ok = Progress.canAfford(cost);
        ui.button(
          'up_' + slot,
          PANEL_X + PANEL_WIDTH - 190,
          y,
          160,
          40,
          translate('ui.smith.temper'),
          function () {
            const name = gearName(slot, Game.hero.cls);
            if (Progress.upgradeGear(slot)) {
              UI.toast(translate('ui.smith.tempered', { name, level: levelOf(slot) }), { sfx: null });
            }
          },
          ok
            ? { hint: translate('ui.smith.hint', { name: gearName(slot, Game.hero.cls), level: levelOf(slot) + 1 }) }
            : { disabled: true, hint: translate('ui.smith.short', { what: missingText(Progress.missing(cost)) }) },
        );
      }
      ui.button('back', PANEL_X + 30, PANEL_Y + PANEL_HEIGHT - 52, 160, 40, translate('ui.back'), function () {
        UI.close('smith');
      });
    },
    draw(ctx, ui) {
      const textStyles = styles(),
        palette = Palette.ui,
        classId = Game.hero.cls;
      Widgets.panel(ctx, PANEL_X, PANEL_Y, PANEL_WIDTH, PANEL_HEIGHT, 'parchment');
      Widgets.title(ctx, translate('ui.smith.title'), PANEL_X, PANEL_Y + 8, PANEL_WIDTH);
      TextDraw.draw(ctx, translate('ui.smith.sub'), VIEW_WIDTH / 2, PANEL_Y + 66, textStyles.smallCentered);
      for (let i = 0; i < GEAR_SLOTS.length; i++) {
        const slot = GEAR_SLOTS[i],
          level = levelOf(slot),
          y = ROW_Y + i * ROW_HEIGHT,
          cost = Progress.upgradeCost(slot);
        if (i % 2 === 0) {
          ctx.fillStyle = Widgets.rgba(palette.parchmentDark, 0.35);
          Widgets.roundedRect(ctx, PANEL_X + 20, y + 2, PANEL_WIDTH - 40, ROW_HEIGHT - 4, 6);
          ctx.fill();
        }
        if (Sprites.has('icon:gear_' + slot)) Widgets.icon(ctx, 'gear_' + slot, PANEL_X + 52, y + ROW_HEIGHT / 2, 40);
        TextDraw.draw(ctx, gearName(slot, classId), PANEL_X + 84, y + LINE1, textStyles.h2);
        for (let k = 0; k < 5; k++) {
          ctx.fillStyle = k < level ? palette.gold : Widgets.rgba(palette.ink, 0.2);
          ctx.beginPath();
          ctx.arc(PANEL_X + 90 + k * 16, y + LINE2, 6, 0, TAU);
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = palette.brass;
          ctx.stroke();
        }
        if (cost) {
          const perk = perkAt(slot, level + 1);
          TextDraw.draw(
            ctx,
            perk ? translate('ui.smith.perk', { perk }) : translate('ui.smith.more'),
            PANEL_X + 180,
            y + LINE2,
            textStyles.smallInk,
          );
          Widgets.cost(ctx, cost, PANEL_X + 330, y + LINE1);
          const miss = missingText(Progress.missing(cost));
          if (miss) {
            TextDraw.draw(ctx, miss, PANEL_X + 180, y + LINE3, { size: 16, baseline: 'middle', color: palette.danger });
          }
        } else TextDraw.draw(ctx, translate('ui.gear.max'), PANEL_X + 180, y + LINE2, textStyles.good);
      }
      ui.drawWidgets(ctx);
      /** @type {Readonly<Record<string, unknown>>} */
      const resources = Game.res;
      for (let i = 0; i < RESOURCE_IDS.length; i++) {
        const held = resources[RESOURCE_IDS[i]];
        have[RESOURCE_IDS[i]] = typeof held === 'number' && held > 0 ? held : 0;
      }
      TextDraw.draw(ctx, translate('ui.smith.have'), PANEL_X + 230, PANEL_Y + PANEL_HEIGHT - 32, textStyles.small);
      Widgets.cost(
        ctx,
        have,
        PANEL_X + 230 + Math.ceil(TextDraw.measure(translate('ui.smith.have'), textStyles.small)) + 12,
        PANEL_Y + PANEL_HEIGHT - 32,
      );
      hintLine(
        ctx,
        ui.hintText,
        VIEW_WIDTH / 2,
        ROW_Y + 4 * ROW_HEIGHT + 10,
        textStyles.smallCentered,
        PANEL_WIDTH - 40,
        1,
      );
      footer(
        ctx,
        VIEW_HEIGHT - 24,
        keyLine(ui, FOOT, function (id) {
          return id.slice(0, 3) === 'up_' ? 'ui.smith.temper' : 'ui.key.select';
        }),
      );
    },
    back() {
      UI.close('smith');
    },
  }),
);
