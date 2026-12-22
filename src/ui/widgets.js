// Widgets. ARCHITECTURE 3.19. The drawing helpers Widgets.* that any screen may use, and the flat
// default skin the kernel ships. The art replaces the look with defineSkin({...}) (src/gfx/art/skin.js): any
// painter it leaves out falls back to the one here. Nothing in this file runs at import time, and nothing
// here is called from UI.step(), so menus can be driven headless.
import { RESOURCE_IDS } from '../core/const.js';
import { Registry } from '../core/registry.js';
import { Input } from '../core/input.js';
import { clamp, TAU } from '../core/mathx.js';
import { TextDraw } from '../gfx/text.js';
import { Paint } from '../gfx/paint.js';
import { Palette } from '../gfx/palette.js';
import { Sprites } from '../gfx/sprites.js';
import { Game } from '../game/state.js';

/** @typedef {import('../gfx/text.js').TextStyle} TextStyle */
/**
 * Draws one row of a list in place of the skin. Written as a method, so that a screen's drawer for its own rows
 * fits (methods are compared bivariantly, even under strictFunctionTypes).
 * @typedef {{ draw(ctx: CanvasRenderingContext2D, row: unknown, x: number, y: number, width: number, height: number,
 *   selected: boolean): void }['draw']} RowDraw
 */
/**
 * Draws a custom widget. Written as a method, so that a screen's drawer that reads its own data in the widget's
 * screenOptions fits (as RowDraw).
 * @typedef {{ draw(ctx: CanvasRenderingContext2D, item: WidgetRecord, focused: boolean): void }['draw']} CustomDraw
 */
/**
 * The options a screen gives a button, a list or a custom widget (ARCHITECTURE 3.19). Each kind reads its own; a
 * custom widget's may also carry data its draw reads.
 * @typedef {object} WidgetOptions
 * @property {string} [hint] button, custom: the hint line shown while it has the focus
 * @property {boolean} [disabled] button: shown dimmed, and pressing it does nothing
 * @property {string | null} [icon] button: an icon name drawn at its left
 * @property {string} [subtitle] button: a second, smaller line under the text
 * @property {number} [rowHeight] list: the row height in px, 34 by default
 * @property {RowDraw} [drawRow] list: draws one row in place of the skin
 * @property {CustomDraw} [draw] custom: draws it
 * @property {boolean} [focusable] custom: it can take the focus
 * @property {boolean} [noRing] button, custom: no focus ring
 * @property {(() => void) | null} [onPress] custom: called when it is pressed
 */
/**
 * A widget's change handler, given the kind's new value: a toggle's boolean; a slider's number, a choice's or tabs'
 * index; a text input's text. Written as a method, so that a screen's handler for its own kind's value fits the
 * field (methods are compared bivariantly, even under strictFunctionTypes).
 * @typedef {{ handle(value: boolean | number | string): void }['handle']} ChangeFn
 */
/** @typedef {{ lastIndex: number, test(character: string): boolean }} CharacterFilter a text input's test of a typed character */
/**
 * How the widgets look (ARCHITECTURE 3.19): the kernel's flat default, or the art's, which defineSkin registers and
 * which may leave any painter out.
 * @typedef {object} SkinDefinition
 * @property {(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number,
 *   kind?: string) => void} panel a panel: 'parchment' (the default), 'dark', 'brass' or 'tooltip'
 * @property {(ctx: CanvasRenderingContext2D, item: WidgetRecord, focused: boolean, pressed: boolean) => void} button a button
 * @property {(ctx: CanvasRenderingContext2D, item: WidgetRecord, focused: boolean, pressed: boolean) => void} toggle a toggle
 * @property {(ctx: CanvasRenderingContext2D, item: WidgetRecord, focused: boolean, pressed: boolean) => void} slider a slider
 * @property {(ctx: CanvasRenderingContext2D, item: WidgetRecord, focused: boolean, pressed: boolean) => void} choice a choice
 * @property {(ctx: CanvasRenderingContext2D, item: WidgetRecord, focused: boolean, pressed: boolean) => void} tabs tabs
 * @property {(ctx: CanvasRenderingContext2D, row: unknown, x: number, y: number, width: number, height: number,
 *   focused: boolean, selected: boolean) => void} listRow one row of a list: a string, or an object with a `text`
 *   field (and `disabled`)
 * @property {(ctx: CanvasRenderingContext2D, item: WidgetRecord, focused: boolean, editing: boolean, time: number) => void}
 *   textInput a text input; time pulses the caret
 * @property {(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number,
 *   time: number) => void} focusRing the focus ring round a box; time pulses it
 */
/**
 * One widget a screen declared this step (ui.js OpenScreen._add sets every field, then the kind's own).
 * @typedef {object} WidgetRecord
 * @property {string} id the widget's id, unique on its screen
 * @property {string} kind 'label', 'button', 'toggle', 'slider', 'choice', 'tabs', 'list', 'textInput' or 'custom'
 * @property {number} x the left edge
 * @property {number} y the top edge
 * @property {number} w the width
 * @property {number} h the height
 * @property {string} text the label
 * @property {boolean | number | string | null} value toggle: on; slider: the number; textInput: the text
 * @property {number} min slider: the low end
 * @property {number} max slider: the high end
 * @property {number} step slider: the step
 * @property {string} shown slider: the value as shown
 * @property {string[] | null} options choice: the options
 * @property {number} index choice, tabs, list: the selected one
 * @property {string[] | null} labels tabs: the tab labels
 * @property {unknown[] | null} rows list: the rows, each a string or an object with a `text` field
 * @property {number} rowHeight list: the row height in px
 * @property {number} scroll list: the scroll offset in px
 * @property {number} maxLen textInput: the longest text
 * @property {CharacterFilter | null} pattern textInput: the characters it accepts
 * @property {(TextStyle & { maxWidth?: number }) | null} style label: its style; maxWidth wraps it as rich text
 * @property {WidgetOptions | null} screenOptions the screen's options
 * @property {(() => void) | null} onPress button, custom: called when it is pressed
 * @property {ChangeFn | null} onChange toggle, slider, choice, tabs, textInput: called on a change
 * @property {((index: number, chosen: boolean) => void) | null} onSelect list: called when the selection moves
 *   (chosen false) or a row is pressed (chosen true)
 * @property {boolean} focusable it can take the focus
 * @property {boolean} disabled pressing it does nothing
 */

// ---- the kernel skin's path helper. Colors come from src/gfx/paint.js.
/**
 * Begins a closed rounded-rectangle path. The caller fills or strokes it.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {number} x the left edge
 * @param {number} y the top edge
 * @param {number} width the width
 * @param {number} height the height
 * @param {number} radius the corner radius; cut to fit
 * @returns {void}
 */
function roundedRect(ctx, x, y, width, height, radius) {
  const corner = clamp(radius, 0, Math.max(0, Math.min(width, height) / 2));
  ctx.beginPath();
  ctx.moveTo(x + corner, y);
  ctx.arcTo(x + width, y, x + width, y + height, corner);
  ctx.arcTo(x + width, y + height, x, y + height, corner);
  ctx.arcTo(x, y + height, x, y, corner);
  ctx.arcTo(x, y, x + width, y, corner);
  ctx.closePath();
}
// The kernel skin shades toward black and lights toward white; Paint.darken and Paint.lighten lean toward the art's
// ink and cream instead.
/**
 * A color shaded toward black.
 * @param {string} hex the color
 * @param {number} amount how far, 0 to 1
 * @returns {string} the shade
 */
function toBlack(hex, amount) {
  return Paint.mix(hex, '#000000', amount);
}
/**
 * A color lit toward white.
 * @param {string} hex the color
 * @param {number} amount how far, 0 to 1
 * @returns {string} the tint
 */
function toWhite(hex, amount) {
  return Paint.mix(hex, '#ffffff', amount);
}

/**
 * The key's part of a key hint: a round button for a one-character pad label, else a box around the label.
 * @param {{ kind: 'key' | 'mouse' | 'pad', label: string }} hint the control, as Input.hint gives it
 * @param {ReturnType<typeof styles>} textStyles the text styles
 * @returns {number} its width, px
 */
function keyCapWidth(hint, textStyles) {
  return hint.kind === 'pad' && hint.label.length === 1
    ? 22
    : Math.max(22, Math.ceil(TextDraw.measure(hint.label, textStyles.key)) + 12);
}
/**
 * A whole key hint: the key, then the words beside it after a 6 px gap.
 * @param {number} keyWidth the key's width
 * @param {string | undefined} label the words, if any
 * @param {ReturnType<typeof styles>} textStyles the text styles
 * @returns {number} its width, px
 */
function hintWidth(keyWidth, label, textStyles) {
  return label ? keyWidth + 6 + Math.ceil(TextDraw.measure(label, textStyles.hint)) : keyWidth;
}
/** @typedef {(text: string, style: TextStyle) => number} Measure a text measure in px: TextDraw.measure, or a test's stand-in */
/**
 * The amount of a cost's resource that Widgets.cost draws.
 * @param {Readonly<Record<string, number | string | undefined>>} cost an amount per resource id
 * @param {string} id a resource id
 * @returns {number} the amount, or 0 when there is none to draw
 */
function costAmount(cost, id) {
  const count = cost[id];
  return typeof count === 'number' && count > 0 ? count : 0;
}
/**
 * One entry of a cost: the icon, the amount, and the space before the next.
 * @param {string} countText the amount as drawn
 * @param {Measure} measure the text measure
 * @param {ReturnType<typeof styles>} textStyles the text styles
 * @returns {number} its width, px
 */
function costEntryWidth(countText, measure, textStyles) {
  return 20 + Math.ceil(measure(countText, textStyles.cost)) + 12;
}

// ---- colors and text styles, made once on first use (ARCHITECTURE 7.3, P3: no color strings built per frame)
/** @type {Record<string, string> | null} */
let colorCache = null;
/**
 * The widget colors, made on first use.
 * @returns {Record<string, string>} the colors by name
 */
function widgetColors() {
  if (colorCache) return colorCache;
  const palette = Palette.ui;
  colorCache = {
    shadow: Paint.rgba(palette.ink, 0.35),
    parchmentEdge: toBlack(palette.parchmentDark, 0.18),
    parchmentLine: Paint.rgba(palette.brass, 0.45),
    dark: Paint.rgba(palette.ink, 0.93),
    darkLine: Paint.rgba(palette.brassLight, 0.35),
    brassEdge: toBlack(palette.brass, 0.4),
    tip: Paint.rgba(palette.ink, 0.96),
    button: Paint.mix(palette.parchment, palette.parchmentDark, 0.55),
    buttonHot: toWhite(palette.brassLight, 0.25),
    buttonDown: palette.brassLight,
    buttonOff: Paint.rgba(palette.parchmentDark, 0.55),
    track: Paint.rgba(palette.ink, 0.28),
    barBack: Paint.rgba(palette.ink, 0.72),
    ghost: Paint.rgba(palette.parchment, 0.75),
    rowHot: Paint.rgba(palette.brassLight, 0.55),
    rowSelected: Paint.rgba(palette.brass, 0.22),
    field: toWhite(palette.parchment, 0.5),
    pip: Paint.rgba(palette.ink, 0.6),
  };
  return colorCache;
}
// The styles whose color comes from the palette get it in styles(), on first use.
/** @type {Record<string, TextStyle>} */
const STYLES = {
  label: { size: 18, baseline: 'top' },
  button: { size: 18, weight: 600, align: 'center', baseline: 'middle' },
  buttonOff: { size: 18, weight: 600, align: 'center', baseline: 'middle' },
  buttonSubtitle: { size: 16, align: 'center', baseline: 'middle' },
  left: { size: 18, baseline: 'middle' },
  leftOff: { size: 18, baseline: 'middle' },
  right: { size: 18, align: 'right', baseline: 'middle', weight: 600 },
  middle: { size: 18, align: 'center', baseline: 'middle', weight: 600 },
  tab: { size: 18, align: 'center', baseline: 'middle' },
  tabOn: { size: 18, align: 'center', baseline: 'middle', weight: 700 },
  title: { size: 26, weight: 700, align: 'center', baseline: 'middle' },
  key: { size: 16, weight: 700, align: 'center', baseline: 'middle' },
  hint: { size: 16, baseline: 'middle' },
  cost: { size: 16, weight: 600, baseline: 'middle' },
  costBad: { size: 16, weight: 600, baseline: 'middle' },
  field: { size: 20, baseline: 'middle' },
};
let stylesReady = false;
/**
 * The widget text styles, with their palette colors set on first use.
 * @returns {Record<string, TextStyle>} the styles by name
 */
function styles() {
  if (stylesReady) return STYLES;
  const palette = Palette.ui;
  STYLES.buttonOff.color = palette.dim;
  STYLES.buttonSubtitle.color = palette.dim;
  STYLES.leftOff.color = palette.dim;
  STYLES.tab.color = palette.dim;
  STYLES.key.color = palette.parchment;
  STYLES.hint.color = palette.parchment;
  STYLES.costBad.color = palette.danger;
  stylesReady = true;
  return STYLES;
}

// ---- the flat default skin. item = the widget record (x, y, w, h, text, value, ..., screenOptions).
/** @type {SkinDefinition} */
const DefaultSkin = {
  panel(ctx, x, y, width, height, kind) {
    const colors = widgetColors(),
      palette = Palette.ui;
    if (kind === 'dark') {
      ctx.fillStyle = colors.shadow;
      roundedRect(ctx, x + 2, y + 4, width, height, 8);
      ctx.fill();
      ctx.fillStyle = colors.dark;
      roundedRect(ctx, x, y, width, height, 8);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = palette.brass;
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = colors.darkLine;
      roundedRect(ctx, x + 4.5, y + 4.5, width - 9, height - 9, 5);
      ctx.stroke();
    } else if (kind === 'brass') {
      ctx.fillStyle = palette.brass;
      roundedRect(ctx, x, y, width, height, 6);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = colors.brassEdge;
      ctx.stroke();
      ctx.fillStyle = palette.brassLight;
      ctx.fillRect(x + 6, y + 3, width - 12, 2);
    } else if (kind === 'tooltip') {
      ctx.fillStyle = colors.tip;
      roundedRect(ctx, x, y, width, height, 4);
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = palette.brassLight;
      ctx.stroke();
    } else {
      ctx.fillStyle = colors.shadow;
      roundedRect(ctx, x + 2, y + 4, width, height, 8);
      ctx.fill();
      ctx.fillStyle = palette.parchment;
      roundedRect(ctx, x, y, width, height, 8);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = palette.brass;
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = colors.parchmentEdge;
      ctx.stroke();
      ctx.strokeStyle = colors.parchmentLine;
      roundedRect(ctx, x + 6.5, y + 6.5, width - 13, height - 13, 4);
      ctx.stroke();
    }
  },
  button(ctx, item, focused, pressed) {
    const colors = widgetColors(),
      palette = Palette.ui,
      textStyles = styles(),
      off = !!(item.screenOptions && item.screenOptions.disabled);
    const dy = pressed ? 1 : 0;
    ctx.fillStyle = off ? colors.buttonOff : pressed ? colors.buttonDown : focused ? colors.buttonHot : colors.button;
    roundedRect(ctx, item.x, item.y + dy, item.w, item.h, 6);
    ctx.fill();
    ctx.lineWidth = focused && !off ? 2 : 1.5;
    ctx.strokeStyle = off ? palette.dim : palette.brass;
    ctx.stroke();
    const icon = item.screenOptions && item.screenOptions.icon,
      subtitleLabel = item.screenOptions && item.screenOptions.subtitle;
    let cx = item.x + item.w / 2;
    if (icon) {
      Widgets.icon(ctx, icon, item.x + 8 + item.h * 0.3, item.y + item.h / 2 + dy, Math.min(28, item.h - 10));
      cx += item.h * 0.3;
    }
    if (subtitleLabel) {
      TextDraw.draw(ctx, item.text, cx, item.y + item.h * 0.36 + dy, off ? textStyles.buttonOff : textStyles.button);
      TextDraw.draw(ctx, subtitleLabel, cx, item.y + item.h * 0.72 + dy, textStyles.buttonSubtitle);
    } else {
      TextDraw.draw(ctx, item.text, cx, item.y + item.h / 2 + 1 + dy, off ? textStyles.buttonOff : textStyles.button);
    }
  },
  toggle(ctx, item, focused) {
    const colors = widgetColors(),
      palette = Palette.ui,
      textStyles = styles();
    row(ctx, item, focused);
    TextDraw.draw(ctx, item.text, item.x + 12, item.y + item.h / 2 + 1, textStyles.left);
    const pillWidth = 44,
      pillHeight = 22,
      pillX = item.x + item.w - pillWidth - 12,
      pillY = item.y + (item.h - pillHeight) / 2;
    ctx.fillStyle = item.value ? palette.good : colors.track;
    roundedRect(ctx, pillX, pillY, pillWidth, pillHeight, pillHeight / 2);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = palette.brass;
    ctx.stroke();
    ctx.fillStyle = palette.parchment;
    ctx.beginPath();
    ctx.arc(
      item.value ? pillX + pillWidth - pillHeight / 2 : pillX + pillHeight / 2,
      pillY + pillHeight / 2,
      pillHeight / 2 - 3,
      0,
      TAU,
    );
    ctx.fill();
    ctx.strokeStyle = palette.brass;
    ctx.stroke();
  },
  slider(ctx, item, focused) {
    const colors = widgetColors(),
      palette = Palette.ui,
      textStyles = styles();
    row(ctx, item, focused);
    TextDraw.draw(ctx, item.text, item.x + 12, item.y + item.h / 2 + 1, textStyles.left);
    const trackX = sliderX(item),
      trackWidth = sliderWidth(item),
      trackY = item.y + item.h / 2;
    const value = typeof item.value === 'number' ? item.value : item.min,
      fraction = item.max > item.min ? (value - item.min) / (item.max - item.min) : 0;
    ctx.fillStyle = colors.track;
    roundedRect(ctx, trackX, trackY - 4, trackWidth, 8, 4);
    ctx.fill();
    ctx.fillStyle = palette.brass;
    roundedRect(ctx, trackX, trackY - 4, trackWidth * fraction, 8, 4);
    ctx.fill();
    ctx.fillStyle = focused ? palette.gold : palette.brassLight;
    ctx.beginPath();
    ctx.arc(trackX + trackWidth * fraction, trackY, 9, 0, TAU);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = palette.brass;
    ctx.stroke();
    TextDraw.draw(ctx, item.shown, item.x + item.w - 12, trackY + 1, textStyles.right);
  },
  choice(ctx, item, focused) {
    const palette = Palette.ui,
      textStyles = styles();
    row(ctx, item, focused);
    TextDraw.draw(ctx, item.text, item.x + 12, item.y + item.h / 2 + 1, textStyles.left);
    const cx = item.x + item.w * 0.72,
      cy = item.y + item.h / 2,
      half = item.w * 0.2;
    ctx.fillStyle = focused ? palette.brass : palette.dim;
    arrow(ctx, cx - half, cy, -1);
    arrow(ctx, cx + half, cy, 1);
    TextDraw.draw(
      ctx,
      item.options && item.options.length
        ? String(item.options[item.index] === undefined ? '' : item.options[item.index])
        : '',
      cx,
      cy + 1,
      textStyles.middle,
    );
  },
  tabs(ctx, item, focused) {
    const colors = widgetColors(),
      palette = Palette.ui,
      textStyles = styles(),
      labels = item.labels || [],
      count = labels.length || 1,
      tabWidth = item.w / count;
    ctx.fillStyle = colors.track;
    roundedRect(ctx, item.x, item.y, item.w, item.h, 6);
    ctx.fill();
    for (let i = 0; i < labels.length; i++) {
      const x = item.x + tabWidth * i,
        on = i === item.index;
      if (on) {
        ctx.fillStyle = focused ? colors.buttonHot : palette.parchment;
        roundedRect(ctx, x + 2, item.y + 2, tabWidth - 4, item.h - 4, 5);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = palette.brass;
        ctx.stroke();
      }
      TextDraw.draw(ctx, labels[i], x + tabWidth / 2, item.y + item.h / 2 + 1, on ? textStyles.tabOn : textStyles.tab);
    }
  },
  // One row of a list. `row` is a string, or an object with a `text` field. A screen that wants more
  // passes options.drawRow to ui.list and draws the row itself.
  listRow(ctx, rowData, x, y, width, height, focused, selected) {
    const colors = widgetColors(),
      textStyles = styles();
    if (selected) {
      ctx.fillStyle = focused ? colors.rowHot : colors.rowSelected;
      roundedRect(ctx, x + 2, y + 1, width - 4, height - 2, 4);
      ctx.fill();
    }
    const fields = rowData && typeof rowData === 'object' ? rowData : null,
      text =
        typeof rowData === 'string'
          ? rowData
          : fields && 'text' in fields && typeof fields.text === 'string'
            ? fields.text
            : '';
    TextDraw.draw(
      ctx,
      text,
      x + 12,
      y + height / 2 + 1,
      fields && 'disabled' in fields && fields.disabled ? textStyles.leftOff : textStyles.left,
    );
  },
  textInput(ctx, item, focused, editing, time) {
    const colors = widgetColors(),
      palette = Palette.ui,
      textStyles = styles();
    ctx.fillStyle = colors.field;
    roundedRect(ctx, item.x, item.y, item.w, item.h, 5);
    ctx.fill();
    ctx.lineWidth = editing ? 2.5 : 1.5;
    ctx.strokeStyle = editing ? palette.gold : palette.brass;
    ctx.stroke();
    const text = typeof item.value === 'string' ? item.value : '';
    TextDraw.draw(ctx, text, item.x + 12, item.y + item.h / 2 + 1, textStyles.field);
    if (editing && ((time * 2) | 0) % 2 === 0) {
      ctx.fillStyle = palette.ink;
      ctx.fillRect(item.x + 14 + TextDraw.measure(text, textStyles.field), item.y + 8, 2, item.h - 16);
    }
  },
  focusRing(ctx, x, y, width, height, time) {
    ctx.globalAlpha = 0.65 + 0.35 * Math.sin(time * 5);
    ctx.lineWidth = 2;
    ctx.strokeStyle = Palette.ui.gold;
    roundedRect(ctx, x - 3, y - 3, width + 6, height + 6, 8);
    ctx.stroke();
    ctx.globalAlpha = 1;
  },
};
/**
 * The plain row behind a toggle, a slider or a choice.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {WidgetRecord} item the widget
 * @param {boolean} focused whether it has the focus
 */
function row(ctx, item, focused) {
  const colors = widgetColors();
  ctx.fillStyle = focused ? colors.buttonHot : colors.button;
  roundedRect(ctx, item.x, item.y, item.w, item.h, 6);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = Palette.ui.brass;
  ctx.stroke();
}
/**
 * A small filled arrow pointing left or right.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {number} x its middle
 * @param {number} y its middle
 * @param {number} dir -1 left, 1 right
 */
function arrow(ctx, x, y, dir) {
  ctx.beginPath();
  ctx.moveTo(x + 6 * dir, y);
  ctx.lineTo(x - 4 * dir, y - 7);
  ctx.lineTo(x - 4 * dir, y + 7);
  ctx.closePath();
  ctx.fill();
}
// The slider track sits in the right part of the row, between the label and the value.
/**
 * Where a slider's track starts.
 * @param {{ x: number, w: number }} item the slider's widget record
 * @returns {number} the track's left edge in px
 */
export function sliderX(item) {
  return item.x + item.w * 0.46;
}
/**
 * How wide a slider's track is.
 * @param {{ w: number }} item the slider's widget record
 * @returns {number} the track's width in px
 */
export function sliderWidth(item) {
  return item.w * 0.38;
}

/**
 * One painter of the skin: the art's, or the kernel's where the art leaves it out.
 * @template {keyof SkinDefinition} K
 * @param {K} name the painter
 * @returns {SkinDefinition[K]} the painter
 */
function skin(name) {
  /** @type {Partial<SkinDefinition> | undefined} */
  const registered = Registry.get('skin', 'skin');
  /** @type {SkinDefinition[K] | undefined} */
  const own = registered ? registered[name] : undefined;
  return typeof own === 'function' ? own : DefaultSkin[name];
}

/**
 * Draws one declared widget with the skin, then its focus ring. Called by ui.drawWidgets for every record, in the
 * order they were declared.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {WidgetRecord} item the widget record
 * @param {boolean} focused whether it has the focus
 * @param {boolean} pressed whether it is held down
 * @param {boolean} editing whether its text is being edited (textInput)
 * @param {number} time the screen's time in seconds (the ring's pulse, the caret)
 * @returns {void}
 */
export function drawWidget(ctx, item, focused, pressed, editing, time) {
  const textStyles = styles();
  switch (item.kind) {
    case 'label':
      if (item.style && item.style.maxWidth) {
        TextDraw.rich(ctx, item.text, item.x, item.y, item.style, item.style.maxWidth);
      } else {
        TextDraw.draw(ctx, item.text, item.x, item.y, item.style || textStyles.label);
      }
      return;
    case 'button':
      skin('button')(ctx, item, focused, pressed);
      break;
    case 'toggle':
      skin('toggle')(ctx, item, focused, pressed);
      break;
    case 'slider':
      skin('slider')(ctx, item, focused, pressed);
      break;
    case 'choice':
      skin('choice')(ctx, item, focused, pressed);
      break;
    case 'tabs':
      skin('tabs')(ctx, item, focused, pressed);
      return; // tabs show focus by color, no ring
    case 'textInput':
      skin('textInput')(ctx, item, focused, editing, time);
      if (editing) return;
      break;
    case 'list': {
      const rowHeight = item.rowHeight,
        first = Math.floor(item.scroll / rowHeight),
        drawRow = item.screenOptions && item.screenOptions.drawRow,
        rowSkin = skin('listRow'),
        rows = item.rows || [];
      ctx.save();
      ctx.beginPath();
      ctx.rect(item.x, item.y, item.w, item.h);
      ctx.clip();
      for (let i = first; i < rows.length; i++) {
        const y = item.y + i * rowHeight - item.scroll;
        if (y >= item.y + item.h) break;
        if (drawRow) drawRow(ctx, rows[i], item.x, y, item.w, rowHeight, focused && i === item.index);
        else rowSkin(ctx, rows[i], item.x, y, item.w, rowHeight, focused, i === item.index);
      }
      ctx.restore();
      if (rows.length * rowHeight > item.h) {
        // a thin scroll mark
        const shown = item.h / (rows.length * rowHeight),
          colors = widgetColors();
        ctx.fillStyle = colors.track;
        ctx.fillRect(item.x + item.w - 5, item.y + item.scroll * shown, 3, item.h * shown);
      }
      return;
    }
    case 'custom':
      if (item.screenOptions && item.screenOptions.draw) item.screenOptions.draw(ctx, item, focused);
      if (!(item.screenOptions && item.screenOptions.focusable)) return;
      break;
    default:
      return;
  }
  if (focused && !(item.screenOptions && item.screenOptions.noRing)) {
    skin('focusRing')(ctx, item.x, item.y, item.w, item.h, time);
  }
}

/** The drawing helpers any screen may use. */
export const Widgets = {
  // Path and color helpers for screens that draw their own shapes.
  roundedRect,
  rgba: Paint.rgba,
  /**
   * Draws a panel with the skin.
   * @param {CanvasRenderingContext2D} ctx the canvas
   * @param {number} x the left edge
   * @param {number} y the top edge
   * @param {number} width the width
   * @param {number} height the height
   * @param {'parchment'|'dark'|'brass'|'tooltip'} [kind] 'parchment' by default
   * @returns {void}
   */
  panel(ctx, x, y, width, height, kind) {
    skin('panel')(ctx, x, y, width, height, kind || 'parchment');
  },
  // The top of the highest title drawn this frame (Infinity: none). UI.draw resets it and reads it to keep
  // toasts off the titles of modal screens. A screen that paints a title of its own may lower it itself.
  titleTop: Infinity,
  /**
   * A heading centered in the band x..x+width, with a rule under it. Takes 44 px of height. Lowers Widgets.titleTop.
   * @param {CanvasRenderingContext2D} ctx the canvas
   * @param {string} text the heading
   * @param {number} x the band's left edge
   * @param {number} y the top
   * @param {number} width the band's width
   * @returns {void}
   */
  title(ctx, text, x, y, width) {
    if (y < Widgets.titleTop) Widgets.titleTop = y;
    TextDraw.draw(ctx, text, x + width / 2, y + 16, styles().title);
    Widgets.divider(ctx, x + width * 0.18, y + 38, width * 0.64);
  },
  /**
   * A brass rule with a diamond in the middle.
   * @param {CanvasRenderingContext2D} ctx the canvas
   * @param {number} x the left end
   * @param {number} y the line
   * @param {number} width the length
   * @returns {void}
   */
  divider(ctx, x, y, width) {
    const palette = Palette.ui,
      middle = x + width / 2;
    ctx.fillStyle = palette.brass;
    ctx.fillRect(x, y, width / 2 - 9, 1.5);
    ctx.fillRect(middle + 9, y, width / 2 - 9, 1.5);
    ctx.beginPath();
    ctx.moveTo(middle, y - 4.25);
    ctx.lineTo(middle + 5, y + 0.75);
    ctx.lineTo(middle, y + 5.75);
    ctx.lineTo(middle - 5, y + 0.75);
    ctx.closePath();
    ctx.fill();
  },
  /**
   * A filled bar (health, aether, experience).
   * @param {CanvasRenderingContext2D} ctx the canvas
   * @param {number} x the left edge
   * @param {number} y the top edge
   * @param {number} width the width
   * @param {number} height the height
   * @param {number} fraction how full, 0..1 (clamped)
   * @param {string} color the fill
   * @param {{ back?: string | null, pips?: number[] | null, ghost?: number }} [options] back: the empty color; pips: marks at these
  fractions; ghost: the delayed-damage fraction, shown behind the fill
   * @returns {void}
   */
  bar(ctx, x, y, width, height, fraction, color, options) {
    const colors = widgetColors(),
      palette = Palette.ui,
      fill = fraction > 0 ? (fraction < 1 ? fraction : 1) : 0,
      radius = Math.min(5, height / 2);
    ctx.fillStyle = options && options.back ? options.back : colors.barBack;
    roundedRect(ctx, x, y, width, height, radius);
    ctx.fill();
    if (options && options.ghost !== undefined && options.ghost > fill) {
      ctx.fillStyle = colors.ghost;
      roundedRect(ctx, x + 2, y + 2, (width - 4) * Math.min(1, options.ghost), height - 4, radius - 1);
      ctx.fill();
    }
    if (fill > 0) {
      ctx.fillStyle = color;
      roundedRect(ctx, x + 2, y + 2, Math.max(2, (width - 4) * fill), height - 4, radius - 1);
      ctx.fill();
    }
    if (options && options.pips) {
      ctx.fillStyle = colors.pip;
      for (let i = 0; i < options.pips.length; i++) {
        ctx.fillRect(x + 2 + (width - 4) * options.pips[i] - 1, y + 2, 2, height - 4);
      }
    }
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = palette.brass;
    roundedRect(ctx, x, y, width, height, radius);
    ctx.stroke();
  },
  /**
   * The sprite 'icon:<name>', centered on x, y and scaled to `size` px.
   * @param {CanvasRenderingContext2D} ctx the canvas
   * @param {string} name the icon name
   * @param {number} x the center
   * @param {number} y the center
   * @param {number} [size] the width in px; the sprite's own by default
   * @returns {void}
   */
  icon(ctx, name, x, y, size) {
    const sprite = Sprites.get('icon:' + name),
      scale = (size || sprite.width) / sprite.width;
    Sprites.drawTransformed(ctx, sprite, x, y, 0, scale, scale, 1);
  },
  /**
   * "[E] Open": the key or button for an action, following Input.device and Options.keyHints.
   * @param {CanvasRenderingContext2D} ctx the canvas
   * @param {string} action an input action
   * @param {number} x the left edge
   * @param {number} y the vertical center
   * @param {string} [label] the words beside the key
   * @returns {number} the width drawn, so hints can sit in a row
   */
  keyHint(ctx, action, x, y, label) {
    const textStyles = styles(),
      palette = Palette.ui,
      hint = Input.hint(action),
      keyWidth = keyCapWidth(hint, textStyles);
    ctx.fillStyle = widgetColors().tip;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = palette.brassLight;
    if (hint.kind === 'pad' && hint.label.length === 1) {
      ctx.beginPath();
      ctx.arc(x + 11, y, 11, 0, TAU);
    } else roundedRect(ctx, x, y - 11, keyWidth, 22, hint.kind === 'mouse' ? 9 : 4);
    ctx.fill();
    ctx.stroke();
    TextDraw.draw(ctx, hint.label, x + keyWidth / 2, y + 1, textStyles.key);
    if (label) TextDraw.draw(ctx, label, x + keyWidth + 6, y + 1, textStyles.hint);
    return hintWidth(keyWidth, label, textStyles);
  },
  /**
   * The width Widgets.keyHint draws for an action and its words, without drawing, so a row of hints can be laid out first.
   * @param {string} action an input action
   * @param {string} [label] the words beside the key
   * @returns {number} the width in px
   */
  keyHintWidth(action, label) {
    const textStyles = styles();
    return hintWidth(keyCapWidth(Input.hint(action), textStyles), label, textStyles);
  },
  /**
   * Resource icons with the amounts of a cost. An amount the player cannot pay is drawn in the danger color.
   * @param {CanvasRenderingContext2D} ctx the canvas
   * @param {Readonly<Record<string, number | string | undefined>> | null} cost an amount per resource id (any subset
   *   of RESOURCE_IDS); a loot object's other fields, such as a relic, are not drawn
   * @param {number} x the left edge
   * @param {number} y the vertical center
   * @returns {number} the width drawn
   */
  cost(ctx, cost, x, y) {
    if (!cost) return 0;
    const textStyles = styles();
    /** @type {Readonly<Record<string, unknown>>} the resources carried, by id */
    const have = Game.res;
    let penX = x;
    for (let i = 0; i < RESOURCE_IDS.length; i++) {
      const id = RESOURCE_IDS[i],
        count = costAmount(cost, id);
      if (count === 0) continue;
      ctx.fillStyle = Palette.resource(id);
      ctx.beginPath();
      ctx.arc(penX + 8, y, 7, 0, TAU);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = Palette.ui.ink;
      ctx.stroke();
      if (Sprites.has('icon:' + id)) Widgets.icon(ctx, id, penX + 8, y, 18);
      const countText = String(count),
        held = have[id];
      TextDraw.draw(
        ctx,
        countText,
        penX + 20,
        y + 1,
        typeof held === 'number' && held < count ? textStyles.costBad : textStyles.cost,
      );
      penX += costEntryWidth(countText, TextDraw.measure, textStyles);
    }
    return penX - x;
  },
  /**
   * The width Widgets.cost draws for a cost, without drawing, so a line can be laid out around it first.
   * @param {Readonly<Record<string, number | string | undefined>> | null} cost as Widgets.cost takes it
   * @param {Measure} [measure] the text measure; TextDraw.measure by default (a test passes a stand-in)
   * @returns {number} the width in px, the space after the last amount included
   */
  costWidth(cost, measure = TextDraw.measure) {
    if (!cost) return 0;
    const textStyles = styles();
    let width = 0;
    for (let i = 0; i < RESOURCE_IDS.length; i++) {
      const count = costAmount(cost, RESOURCE_IDS[i]);
      if (count > 0) width += costEntryWidth(String(count), measure, textStyles);
    }
    return width;
  },
  /**
   * Wrapped rich text of which only the first `shown` visible characters are drawn (the typewriter).
   * The text is wrapped whole, so words do not jump between lines while it types. `*` marks do not count as
   * characters.
   * @param {CanvasRenderingContext2D} ctx the canvas
   * @param {string} text the rich text
   * @param {number} shown how many characters to draw
   * @param {number} x the left edge
   * @param {number} y the top
   * @param {TextStyle} style a TextDraw style
   * @param {number} maxWidth the wrap width in px
   * @returns {number} the height of the whole text
   */
  typed(ctx, text, shown, x, y, style, maxWidth) {
    const lines = TextDraw.wrap(text, style, maxWidth),
      lineHeight = Math.round(((style && style.size) || 18) * 1.35);
    let left = shown,
      stars = 0;
    for (let i = 0; i < lines.length && left > 0; i++) {
      const line = lines[i];
      let count = 0,
        cut = line.length,
        starCount = 0;
      for (let j = 0; j < line.length; j++) {
        if (line.charCodeAt(j) === 42) {
          starCount++;
          continue;
        }
        if (count >= left) {
          cut = j;
          break;
        }
        count++;
      }
      const part = cut < line.length ? line.slice(0, cut) : line;
      TextDraw.rich(ctx, stars % 2 ? '*' + part : part, x, y + i * lineHeight, style, 9999); // an emphasis may run over a line break
      stars += starCount;
      left -= count + 1; // the space the wrap took counts as one
    }
    return lines.length * lineHeight;
  },
};
