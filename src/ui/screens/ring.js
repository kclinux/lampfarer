// The Ember Ring. ARCHITECTURE 3.18 and 3.19, DESIGN 2, LEVELS 10. Three trials, each opened by a region's
// guardian. Choosing one closes this screen and starts it (Ring.start); the result comes back as a toast
// (the HUD) and shows here the next time: best trial and wins. Waves and rewards come from the economy table.
import { defineScreen } from '../../core/registry.js';
import { translate, Strings } from '../../core/strings.js';
import { TextDraw } from '../../gfx/text.js';
import { Palette } from '../../gfx/palette.js';
import { ECONOMY } from '../../world/economy.js';
import { Game } from '../../game/state.js';
import { Flags } from '../../game/flags.js';
import { Ring } from '../../game/ring.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';
import { styles, footer, keyLine, VIEW_WIDTH, VIEW_HEIGHT } from './_lib.js';

const CARD_WIDTH = 250,
  CARD_HEIGHT = 250,
  GAP = 20,
  CARD_X = VIEW_WIDTH / 2 - (CARD_WIDTH * 3 + GAP * 2) / 2,
  CARD_Y = 110;
const FOOT = ['left', 'ui.key.choose', 'confirm', 'ui.ring.start', 'cancel', 'ui.key.back'];

/**
 * The Ember Ring's trials, from the economy table.
 * @returns {ReadonlyArray<(typeof ECONOMY.ring.tiers)[number]>} the trials, first to third; none without a table
 */
function tiers() {
  return ECONOMY.ring && Array.isArray(ECONOMY.ring.tiers) ? ECONOMY.ring.tiers : [];
}
/**
 * "Opens when the Briarmother is at rest", from the tier's condition ('flag:boss.<kind>.dead').
 * @param {ReturnType<typeof tiers>[number]} tier the trial
 * @returns {string} the line
 */
function lockedText(tier) {
  const match = /^flag:boss\.([a-z0-9_]+)\.dead$/.exec(typeof tier.requires === 'string' ? tier.requires : '');
  return match && Strings.has('boss.' + match[1] + '.name')
    ? translate('ui.ring.locked', { boss: translate('boss.' + match[1] + '.name').replace(/^The /, 'the ') })
    : translate('ui.ring.locked.other');
}
/**
 * Draws a trial's card: whether it is open, won, and its best.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {import('../widgets.js').WidgetRecord & { screenOptions: { tier: number } }} item the card's widget;
 *   screenOptions.tier is the trial, 1 to 3
 * @param {boolean} focused whether it has the focus
 */
function card(ctx, item, focused) {
  const textStyles = styles(),
    palette = Palette.ui,
    tierNumber = item.screenOptions.tier,
    tier = tiers()[tierNumber - 1],
    open = Ring.unlocked(tierNumber),
    won = Flags.get('ring.tier' + tierNumber);
  ctx.fillStyle = !open
    ? Widgets.rgba(palette.ink, 0.15)
    : focused
      ? Widgets.rgba(palette.brassLight, 0.55)
      : Widgets.rgba(palette.parchmentDark, 0.5);
  Widgets.roundedRect(ctx, item.x, item.y, item.w, item.h, 10);
  ctx.fill();
  ctx.lineWidth = focused ? 2.5 : 1.5;
  ctx.strokeStyle = open ? palette.brass : palette.dim;
  ctx.stroke();
  TextDraw.draw(
    ctx,
    translate('ui.ring.tier', { tier: tierNumber }),
    item.x + item.w / 2,
    item.y + 30,
    textStyles.h2Centered,
  );
  TextDraw.draw(
    ctx,
    translate('ui.ring.waves', { waves: tier.waves.length }),
    item.x + item.w / 2,
    item.y + 62,
    textStyles.smallCentered,
  );
  if (!open) {
    TextDraw.rich(ctx, lockedText(tier), item.x + item.w / 2, item.y + 100, textStyles.richCentered, item.w - 30);
    return;
  }
  TextDraw.draw(ctx, translate('ui.quest.reward'), item.x + item.w / 2, item.y + 104, textStyles.smallCentered);
  const pay = Object.assign({}, tier.reward);
  if (won) delete pay.core; // a Warden Core is paid on the first win only
  Widgets.cost(ctx, pay, item.x + 26, item.y + 134);
  if (tier.reward.core > 0 && !won) {
    TextDraw.draw(
      ctx,
      translate('ui.ring.core', { core: translate('res.core.name') }),
      item.x + item.w / 2,
      item.y + 166,
      textStyles.smallCentered,
    );
  }
  if (won) {
    TextDraw.draw(ctx, translate('ui.ring.won'), item.x + item.w / 2, item.y + 210, {
      size: 18,
      weight: 700,
      align: 'center',
      baseline: 'middle',
      color: palette.good,
    });
  }
}

defineScreen(
  'ring',
  /** @satisfies {import('../ui.js').ScreenDefinition} */ ({
    modal: true,
    pause: true,
    dim: 0.6,
    layout(ui) {
      const tierList = tiers();
      for (let i = 0; i < tierList.length && i < 3; i++) {
        const tierNumber = i + 1,
          open = Ring.unlocked(tierNumber);
        ui.custom('tier' + tierNumber, CARD_X + i * (CARD_WIDTH + GAP), CARD_Y, CARD_WIDTH, CARD_HEIGHT, {
          focusable: true,
          tier: tierNumber,
          draw: card,
          disabled: !open || !!Ring.active,
          onPress() {
            UI.close('ring');
            if (!Ring.start(tierNumber)) UI.toast(translate('ui.ring.cannot'));
          },
        });
      }
      ui.button('back', VIEW_WIDTH / 2 - 90, CARD_Y + CARD_HEIGHT + 36, 180, 40, translate('ui.back'), function () {
        UI.close('ring');
      });
    },
    draw(ctx, ui) {
      const textStyles = styles();
      Widgets.panel(ctx, CARD_X - 30, CARD_Y - 86, CARD_WIDTH * 3 + GAP * 2 + 60, CARD_HEIGHT + 190, 'parchment');
      Widgets.title(ctx, translate('ui.ring.title'), CARD_X - 30, CARD_Y - 78, CARD_WIDTH * 3 + GAP * 2 + 60);
      TextDraw.draw(
        ctx,
        Ring.active
          ? translate('ui.ring.busy')
          : Game.ring.wins > 0
            ? translate('ui.ring.record', { best: Game.ring.best, wins: Game.ring.wins })
            : translate('ui.ring.sub'),
        VIEW_WIDTH / 2,
        CARD_Y - 18,
        textStyles.smallCentered,
      );
      ui.drawWidgets(ctx);
      footer(
        ctx,
        VIEW_HEIGHT - 24,
        keyLine(ui, FOOT, function (id) {
          return id.slice(0, 4) === 'tier' ? 'ui.ring.start' : 'ui.key.select';
        }),
      );
    },
    back() {
      UI.close('ring');
    },
  }),
);
