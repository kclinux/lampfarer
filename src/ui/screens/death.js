// Death. ARCHITECTURE 3.19 and 2.4. There is no game over: the flame gutters, and after a moment (play mode 'death',
// TUNING.deathTime) the kernel wakes the hero at the entrance of the room they fell in, or at the approach Waystone
// when that room is a boss arena whose boss still stands. The HUD opens this overlay when the mode turns to 'death';
// it closes itself when the mode moves on. Not modal: no keys.
import { defineScreen } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { TextDraw } from '../../gfx/text.js';
import { Palette } from '../../gfx/palette.js';
import { Play } from '../../game/play.js';
import { UI } from '../ui.js';
import { VIEW_WIDTH, VIEW_HEIGHT } from './_lib.js';

/** @type {Record<string, import('../../gfx/text.js').TextStyle> | null} */
let styleCache = null;
/**
 * The death screen's text styles, made on first use.
 * @returns {Record<string, import('../../gfx/text.js').TextStyle>} the styles by name
 */
function style() {
  if (styleCache) return styleCache;
  const palette = Palette.ui;
  styleCache = {
    big: {
      size: 34,
      weight: 700,
      italic: true,
      align: 'center',
      baseline: 'middle',
      color: palette.parchment,
      outline: '#17121c',
      shadow: true,
    },
    subtitle: { size: 18, align: 'center', baseline: 'middle', color: palette.brassLight, outline: '#17121c' },
  };
  return styleCache;
}

defineScreen(
  'death',
  /** @satisfies {import('../ui.js').ScreenDefinition} */ ({
    modal: false,
    pause: false,
    update() {
      if (Play.mode !== 'death' && Play.mode !== 'transition') UI.close('death');
    },
    draw(ctx, ui) {
      const alpha = Math.min(1, ui.time / 0.5),
        styles = style();
      const gradient = ctx.createRadialGradient(
        VIEW_WIDTH / 2,
        VIEW_HEIGHT / 2,
        80,
        VIEW_WIDTH / 2,
        VIEW_HEIGHT / 2,
        VIEW_WIDTH * 0.7,
      );
      gradient.addColorStop(0, 'rgba(23,18,28,0)');
      gradient.addColorStop(1, 'rgba(23,18,28,0.85)');
      ctx.globalAlpha = alpha;
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
      TextDraw.draw(ctx, translate('ui.death.title'), VIEW_WIDTH / 2, VIEW_HEIGHT / 2 - 20, styles.big);
      TextDraw.draw(ctx, translate('ui.death.sub'), VIEW_WIDTH / 2, VIEW_HEIGHT / 2 + 22, styles.subtitle);
      ctx.globalAlpha = 1;
    },
  }),
);
