// Dialogue box. ARCHITECTURE 3.19 and 4.2. Not modal: the dialogue runner (src/game/dialogue.js) has the
// keys; this screen draws Dialogue.view and offers the choices as buttons, one per choice and nothing else,
// so the mouse works too and keys and mouse agree on the highlighted choice.
import { VIEW_WIDTH, VIEW_HEIGHT } from '../../core/const.js';
import { defineScreen } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { TextDraw } from '../../gfx/text.js';
import { Palette } from '../../gfx/palette.js';
import { Dialogue } from '../../game/dialogue.js';
import { Widgets } from '../widgets.js';

const BOX_X = 120,
  BOX_WIDTH = VIEW_WIDTH - 240,
  BOX_HEIGHT = 134,
  BOX_Y = VIEW_HEIGHT - BOX_HEIGHT - 18;
const pick = [0, 1, 2, 3].map(function (choice) {
  return function () {
    Dialogue.choose(choice);
  };
}); // made once, not per step
/** @type {Record<string, import('../../gfx/text.js').TextStyle> | null} */
let styleCache = null;
/**
 * The dialogue box's text styles, made on first use.
 * @returns {Record<string, import('../../gfx/text.js').TextStyle>} the styles by name
 */
function style() {
  if (styleCache) return styleCache;
  styleCache = {
    body: { size: 20, color: Palette.ui.ink },
    who: { size: 18, weight: 700, baseline: 'middle', color: Palette.ui.parchment, outline: Palette.ui.ink },
  };
  return styleCache;
}

defineScreen(
  'dialogue',
  /** @satisfies {import('../ui.js').ScreenDefinition} */ ({
    modal: false,
    pause: false,
    layout(ui) {
      const view = Dialogue.view;
      if (!view.choices) return;
      // Up to four choices, stacked above the box on the right. The highlight follows the runner's choiceIndex.
      const count = Math.min(4, view.choices.length);
      for (let i = 0; i < count; i++) {
        ui.button('c' + i, BOX_X + BOX_WIDTH - 380, BOX_Y - 10 - (count - i) * 46, 380, 40, view.choices[i], pick[i]);
      }
      ui.focus('c' + view.choiceIndex);
    },
    // The mouse moved onto a choice: tell the runner.
    update(ui) {
      const view = Dialogue.view,
        focused = ui.focused;
      if (view.choices && focused !== null && focused.startsWith('c')) view.choiceIndex = Number(focused[1]); // c0 to c3: a line has 2 to 4 choices
    },
    draw(ctx, ui) {
      const view = Dialogue.view,
        styles = style();
      if (!Dialogue.active) return;
      Widgets.panel(ctx, BOX_X, BOX_Y, BOX_WIDTH, BOX_HEIGHT, 'parchment');
      if (view.speakerKey) {
        const name = translate(view.speakerKey); // translate puts the player's name into 'name.hero'
        Widgets.panel(ctx, BOX_X + 18, BOX_Y - 17, Math.ceil(TextDraw.measure(name, styles.who)) + 34, 34, 'brass');
        TextDraw.draw(ctx, name, BOX_X + 35, BOX_Y + 1, styles.who);
      }
      Widgets.typed(ctx, view.text, view.shown, BOX_X + 28, BOX_Y + 34, styles.body, BOX_WIDTH - 56);
      ui.drawWidgets(ctx);
      if (view.done && !view.choices) {
        const blink = 0.6 + 0.4 * Math.sin(ui.time * 5);
        ctx.globalAlpha = blink;
        Widgets.keyHint(ctx, 'confirm', BOX_X + BOX_WIDTH - 120, BOX_Y + BOX_HEIGHT - 20, translate('ui.dlg.next'));
        ctx.globalAlpha = 1;
      }
    },
  }),
);
