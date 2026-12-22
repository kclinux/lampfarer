// Credits. ARCHITECTURE 3.19. The cutscene runner opens this after the ending with
// { lines: [{ text, at }], duration }: the lines, in the order of `at`, rise as one column over the painting
// the runner shows, and the last comes to rest in the middle as the music ends.
// Not modal and no pause: the runner keeps the skip key.
import { defineScreen } from '../../core/registry.js';
import { TextDraw } from '../../gfx/text.js';
import { Palette } from '../../gfx/palette.js';
import { VIEW_WIDTH, VIEW_HEIGHT } from './_lib.js';

const GAP = 56; // px between lines
/** @type {Record<string, import('../../gfx/text.js').TextStyle> | null} */
let styleCache = null;
/**
 * The credits' text styles, made on first use.
 * @returns {Record<string, import('../../gfx/text.js').TextStyle>} the styles by name
 */
function style() {
  if (styleCache) return styleCache;
  const palette = Palette.ui;
  styleCache = {
    line: { size: 22, align: 'center', baseline: 'middle', color: palette.parchment, outline: '#17121c', shadow: true },
    head: {
      size: 26,
      weight: 700,
      align: 'center',
      baseline: 'middle',
      color: palette.gold,
      outline: '#17121c',
      shadow: true,
    },
  };
  return styleCache;
}
/** @typedef {{ text: string, at: number }} CreditLine a line and the time it is due, seconds */
/**
 * Orders credit lines by their time.
 * @param {CreditLine} left one line
 * @param {CreditLine} right the other
 * @returns {number} below 0 when left comes first
 */
function byTime(left, right) {
  return left.at - right.at;
}

/** @typedef {{ lines: CreditLine[], duration: number }} CreditsData */
/** @typedef {import('../ui.js').ScreenDefinition<CreditsData, Partial<CreditsData>>} CreditsDefinition */
defineScreen(
  'credits',
  /** @satisfies {CreditsDefinition} */ ({
    modal: false,
    pause: false,
    enter(ui, params) {
      const src = params && Array.isArray(params.lines) ? params.lines : [];
      /** @type {CreditLine[]} */
      const lines = [];
      for (let i = 0; i < src.length; i++) {
        const line = src[i];
        if (line && typeof line.text === 'string' && line.text && typeof line.at === 'number') lines.push(line);
      }
      lines.sort(byTime);
      ui.data.lines = lines;
      ui.data.duration =
        params && params.duration !== undefined && params.duration > 1 ? params.duration : 1 + lines.length * 2;
    },
    // The column rises so that the last line comes to rest in the middle just before the end.
    draw(ctx, ui) {
      const styles = style(),
        lines = ui.data.lines || [],
        count = lines.length;
      if (!count) return;
      const travel = VIEW_HEIGHT / 2 + 40 + (count - 1) * GAP,
        progress = Math.min(1, ui.time / Math.max(1, ui.data.duration - 0.8));
      const top = VIEW_HEIGHT + 40 - travel * progress;
      for (let i = 0; i < count; i++) {
        const y = top + i * GAP;
        if (y < -30 || y > VIEW_HEIGHT + 30) continue;
        ctx.globalAlpha =
          y < 70 ? Math.max(0, (y + 20) / 90) : y > VIEW_HEIGHT - 50 ? Math.max(0, (VIEW_HEIGHT + 30 - y) / 80) : 1;
        TextDraw.draw(ctx, lines[i].text, VIEW_WIDTH / 2, y, i === 0 || i === count - 1 ? styles.head : styles.line);
      }
      ctx.globalAlpha = 1;
    },
  }),
);
