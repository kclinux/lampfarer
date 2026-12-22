// Text drawing (ARCHITECTURE 3.7). The hero's name and every save-derived string reach the screen only through
// TextDraw.draw and TextDraw.rich, which use fillText: text is never parsed as markup. Strings are cut to MAX_LENGTH characters.
// Measuring, wrapping and label bitmaps are cached, CAP (512) entries each, least recently used out.
import { ctx2d, makeCanvas } from './sprites.js';
import { Palette } from './palette.js';
import { Paint } from './paint.js';

/** The system font stack, the only font the game uses (ARCHITECTURE 7.2: no web fonts). */
const FONT = "Palatino, 'Palatino Linotype', 'Book Antiqua', Georgia, serif";
const MAX_LENGTH = 600, // characters drawn of any one string
  CAP = 512; // entries per cache
const EMPHASIS_CAP = 64; // body colors remembered by emphasisOn before its cache is emptied
const LINE_HEIGHT = 1.35; // line height of rich text, in font sizes
const SHADOW = 'rgba(0,0,0,0.55)';
/** @typedef {'left' | 'right' | 'center' | 'start' | 'end'} Align */
/** @typedef {'top' | 'hanging' | 'middle' | 'alphabetic' | 'ideographic' | 'bottom'} Baseline */
/**
 * @typedef {object} TextStyle
 * @property {number} [size] font size in px, default 18
 * @property {string} [color] CSS color, Palette.ui.ink by default
 * @property {string} [align] 'left' (default), 'center' or 'right'
 * @property {string} [baseline] a canvas textBaseline, default 'alphabetic' (draw only; rich uses 'top')
 * @property {number} [weight] font weight, default 400
 * @property {boolean} [italic] default false
 * @property {string | null} [outline] CSS color of a 3 px outline, none by default
 * @property {boolean} [shadow] a soft drop shadow, default false
 * @property {number} [alpha] multiplies the context's alpha, default 1
 * @property {string} [em] color of *emphasis* in rich text; picked from the body color by default
 */
/** @type {TextStyle & { size: number, weight: number }} */
const DEFINITION = {
  size: 18,
  align: 'left',
  baseline: 'alphabetic',
  weight: 400,
  italic: false,
  outline: null,
  shadow: false,
  alpha: 1,
};
/** @type {CanvasRenderingContext2D | null} */
let measurer = null;
const measureCache = new Map(),
  wrapCache = new Map(),
  spriteCache = new Map(),
  fonts = new Map();

/**
 * The CSS font string for a style, cached by size, weight and slant.
 * @param {TextStyle} style the style
 * @param {boolean} italic true to force italic (emphasis)
 * @returns {string} the font string
 */
function fontOf(style, italic) {
  const size = style.size || DEFINITION.size,
    weight = style.weight || DEFINITION.weight,
    italicFlag = italic || style.italic ? 1 : 0;
  const key = size * 10000 + weight * 2 + italicFlag;
  let font = fonts.get(key);
  if (!font) {
    font = (italicFlag ? 'italic ' : '') + weight + ' ' + size + 'px ' + FONT;
    fonts.set(key, font);
  }
  return font;
}
/**
 * Stores a value in a cache, evicting the least recently used entry when the cache is full. A Map keeps insertion
 * order, so its first key is the oldest.
 * @template T
 * @param {Map<string, T>} map the cache
 * @param {string} key the key
 * @param {T} value the value
 * @returns {T} value
 */
function leastRecentlyUsed(map, key, value) {
  if (map.size >= CAP) {
    const oldest = map.keys().next();
    if (!oldest.done) map.delete(oldest.value);
  }
  map.set(key, value);
  return value;
}
/**
 * Looks a key up and, on a hit, marks it most recently used by moving it to the end.
 * @template T
 * @param {Map<string, T>} map the cache
 * @param {string} key the key
 * @returns {T | undefined} the value, or undefined on a miss
 */
function hit(map, key) {
  const value = map.get(key);
  if (value !== undefined) {
    map.delete(key);
    map.set(key, value);
  }
  return value;
}
/**
 * Turns any value into a string of at most MAX_LENGTH characters, so a hostile save cannot make text work unbounded.
 * @param {unknown} value the value to draw
 * @returns {string} the string to draw
 */
function cut(value) {
  const text = typeof value === 'string' ? value : String(value);
  return text.length > MAX_LENGTH ? text.slice(0, MAX_LENGTH) : text;
}
/**
 * A small private context for measuring, made on first use.
 * @returns {CanvasRenderingContext2D} the context
 */
function measureCtx() {
  if (!measurer) measurer = ctx2d(makeCanvas(4, 4));
  return measurer;
}

const emphasisCache = new Map();
/**
 * The emphasis color for a body color. Dark body text sits on a light panel (parchment), where gold measures 1.31:1
 * and brass 4.18:1, so dark text gets brass; light text sits on a dark panel and gets gold. A color that is not
 * '#rgb' or '#rrggbb' counts as dark.
 * @param {string} color the body color
 * @returns {string} Palette.ui.brass or Palette.ui.gold
 */
function emphasisOn(color) {
  let emphasisColor = emphasisCache.get(color);
  if (emphasisColor !== undefined) return emphasisColor;
  emphasisColor = Paint.luma(color) < 0.5 ? Palette.ui.brass : Palette.ui.gold;
  if (emphasisCache.size > EMPHASIS_CAP) emphasisCache.clear();
  emphasisCache.set(color, emphasisColor);
  return emphasisColor;
}

/** Text drawing, measuring and wrapping. */
export const TextDraw = {
  /**
   * The width of a string in a style, with the * marks of emphasis left out. Cached.
   * @param {unknown} value the text
   * @param {TextStyle} [style] the style
   * @returns {number} the width in px
   */
  measure(value, style) {
    const textStyle = style || DEFINITION,
      text = cut(value),
      key = fontOf(textStyle, false) + '|' + text;
    const cached = hit(measureCache, key);
    if (cached !== undefined) return cached;
    const ctx = measureCtx();
    ctx.font = fontOf(textStyle, false);
    return leastRecentlyUsed(measureCache, key, ctx.measureText(text.split('*').join('')).width);
  },
  /**
   * Breaks a string into lines no wider than maxWidth, at spaces and at newlines. A single word wider than maxWidth
   * gets a line of its own. Cached; the returned array is shared, so do not change it.
   * @param {unknown} value the text
   * @param {TextStyle | undefined} style the style; the default style when undefined
   * @param {number} maxWidth the widest line, px
   * @returns {string[]} the lines
   */
  wrap(value, style, maxWidth) {
    const textStyle = style || DEFINITION,
      text = cut(value),
      key = fontOf(textStyle, false) + '|' + maxWidth + '|' + text;
    const cached = hit(wrapCache, key);
    if (cached !== undefined) return cached;
    const lines = [];
    for (const paragraph of text.split('\n')) {
      const words = paragraph.split(' ');
      let line = '';
      for (const word of words) {
        const joined = line ? line + ' ' + word : word;
        if (line && TextDraw.measure(joined, textStyle) > maxWidth) {
          lines.push(line);
          line = word;
        } else line = joined;
      }
      lines.push(line);
    }
    return leastRecentlyUsed(wrapCache, key, lines);
  },
  /**
   * Draws one line, as it is: no markup, no wrapping.
   * @param {CanvasRenderingContext2D} ctx the context
   * @param {unknown} value the text
   * @param {number} x anchor x, px (meaning set by style.align)
   * @param {number} y anchor y, px (meaning set by style.baseline)
   * @param {TextStyle} [style] the style
   */
  draw(ctx, value, x, y, style) {
    const textStyle = style || DEFINITION,
      text = cut(value);
    const opacity = textStyle.alpha === undefined ? 1 : textStyle.alpha;
    if (opacity <= 0 || !text) return;
    const baseAlpha = ctx.globalAlpha;
    ctx.globalAlpha = baseAlpha * opacity;
    ctx.font = fontOf(textStyle, false);
    ctx.textAlign = /** @type {Align} */ (textStyle.align || 'left');
    ctx.textBaseline = /** @type {Baseline} */ (textStyle.baseline || 'alphabetic');
    if (textStyle.shadow) {
      ctx.fillStyle = SHADOW;
      ctx.fillText(text, x + 1, y + 2);
    }
    if (textStyle.outline) {
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = textStyle.outline;
      ctx.strokeText(text, x, y);
    }
    ctx.fillStyle = textStyle.color || Palette.ui.ink;
    ctx.fillText(text, x, y);
    ctx.globalAlpha = baseAlpha;
  },
  /**
   * Wraps a string and draws it, with *emphasis* in italic: gold where the body text is light (a dark panel), brass
   * where it is dark (parchment), or style.em when given. An emphasis may run over a line break.
   * @param {CanvasRenderingContext2D} ctx the context
   * @param {unknown} value the text, with * marks around emphasis
   * @param {number} x left of the block (its center with align 'center', its right with 'right'), px
   * @param {number} y top of the block, px
   * @param {TextStyle} [style] the style
   * @param {number} [maxWidth] the widest line, px; no wrapping when absent
   * @returns {number} the height used, px
   */
  rich(ctx, value, x, y, style, maxWidth) {
    const textStyle = style || DEFINITION,
      size = textStyle.size || DEFINITION.size,
      lineHeight = Math.round(size * LINE_HEIGHT);
    const lines = TextDraw.wrap(value, textStyle, maxWidth || 9999);
    const opacity = textStyle.alpha === undefined ? 1 : textStyle.alpha;
    const baseAlpha = ctx.globalAlpha;
    ctx.globalAlpha = baseAlpha * opacity;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    let emphasis = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let penX = x;
      if (textStyle.align === 'center') penX = x - TextDraw.measure(line, textStyle) / 2;
      else if (textStyle.align === 'right') penX = x - TextDraw.measure(line, textStyle);
      const parts = line.split('*');
      for (let j = 0; j < parts.length; j++) {
        const part = parts[j];
        if (part) {
          ctx.font = fontOf(textStyle, emphasis);
          if (textStyle.shadow) {
            ctx.fillStyle = SHADOW;
            ctx.fillText(part, penX + 1, y + i * lineHeight + 2);
          }
          if (textStyle.outline) {
            ctx.lineWidth = 3;
            ctx.lineJoin = 'round';
            ctx.strokeStyle = textStyle.outline;
            ctx.strokeText(part, penX, y + i * lineHeight);
          }
          ctx.fillStyle = emphasis
            ? textStyle.em || emphasisOn(textStyle.color || Palette.ui.ink)
            : textStyle.color || Palette.ui.ink;
          ctx.fillText(part, penX, y + i * lineHeight);
          penX += ctx.measureText(part).width;
        }
        if (j < parts.length - 1) emphasis = !emphasis; // an emphasis may run over a line break
      }
    }
    ctx.globalAlpha = baseAlpha;
    return lines.length * lineHeight;
  },
  /**
   * The emphasis color rich() uses for a body color: brass under dark text (parchment), gold under light text.
   * @param {string} [bodyColor] the body color, Palette.ui.ink by default
   * @returns {string} the emphasis color
   * @testSeam
   */
  emphasisColor(bodyColor) {
    return emphasisOn(bodyColor || Palette.ui.ink);
  },
  /**
   * A cached bitmap of one line, for static labels: drawn once at twice the logical size, then blitted.
   * @param {unknown} value the text
   * @param {TextStyle} [style] the style (size, color, weight, italic, outline and shadow are used)
   * @returns {{ canvas: HTMLCanvasElement, width: number, height: number, anchorX: number, anchorY: number }} a sprite
   *   record, anchored at its center, for Sprites.draw
   * @testSeam
   */
  sprite(value, style) {
    const textStyle = style || DEFINITION,
      text = cut(value),
      key = fontOf(textStyle, false) + '|' + (textStyle.color || '') + '|' + (textStyle.outline || '') + '|' + text;
    const cached = hit(spriteCache, key);
    if (cached !== undefined) return cached;
    const size = textStyle.size || DEFINITION.size,
      width = Math.ceil(TextDraw.measure(text, textStyle)) + 8,
      height = Math.ceil(size * 1.5) + 4;
    const canvas = makeCanvas(width * 2, height * 2),
      ctx = ctx2d(canvas);
    ctx.scale(2, 2);
    TextDraw.draw(ctx, text, 4, height / 2, {
      size,
      color: textStyle.color,
      weight: textStyle.weight,
      italic: textStyle.italic,
      outline: textStyle.outline,
      shadow: textStyle.shadow,
      baseline: 'middle',
      align: 'left',
    });
    return leastRecentlyUsed(spriteCache, key, {
      canvas,
      width,
      height,
      anchorX: width / 2,
      anchorY: height / 2,
      used: 0,
      dead: false,
      key: 'text',
    });
  },
};
