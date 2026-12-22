// The UI skin. ARCHITECTURE 3.19: defineSkin, one only. Parchment in a brass frame, dark slate
// for overlays, brass plates for name tags. Same sizes, text positions and slider geometry as the
// kernel's flat default, so every screen lays out the same with either.
// Cost: the surfaces are painted once as sprites (`skin:<name>`) and laid down in nine slices, so a
// panel or a button is nine drawImage calls at any size: no gradient, no color string and no
// allocation per frame (ARCHITECTURE 7.3, P1 and P3). Corners keep their size; edges and the middle stretch.
import { defineSkin, defineSprite } from '../../core/registry.js';
import { Sprites } from '../sprites.js';
import { TextDraw } from '../text.js';
import { Paint } from '../paint.js';
import { Palette } from '../palette.js';
import { Widgets, sliderX, sliderWidth } from '../../ui/widgets.js';
import { clamp } from '../../core/mathx.js';

const uiPalette = Palette.ui;

// ---------------------------------------------------------------- masters
// Each master holds a box of BOX px with MARGIN px of room around it (for the cast shadow).
const BOX = 96,
  MARGIN = 8,
  SIZE = BOX + MARGIN * 2;
/**
 * A brass stud.
 * @param {CanvasRenderingContext2D} ctx the master's context
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} radius radius
 */
function stud(ctx, x, y, radius) {
  Paint.blob(ctx, x, y, radius, radius, uiPalette.brassLight, { lineWidth: 1, highlight: 0.4, shade: 0.3 });
}
/**
 * A rounded plate, filled, with an edge when lineWidth is above 0.
 * @param {CanvasRenderingContext2D} ctx the master's context
 * @param {number} x left
 * @param {number} y top
 * @param {number} width width
 * @param {number} height height
 * @param {number} radius corner radius
 * @param {string} fill fill color
 * @param {string} edge edge color
 * @param {number} lineWidth edge width; 0 for none
 */
function plate(ctx, x, y, width, height, radius, fill, edge, lineWidth) {
  Paint.roundedRect(ctx, x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  if (lineWidth) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = edge;
    ctx.stroke();
  }
}
/**
 * A rounded outline at an opacity.
 * @param {CanvasRenderingContext2D} ctx the master's context
 * @param {number} x left
 * @param {number} y top
 * @param {number} width width
 * @param {number} height height
 * @param {number} radius corner radius
 * @param {string} color color
 * @param {number} alpha opacity
 * @param {number} lineWidth line width
 */
function band(ctx, x, y, width, height, radius, color, alpha, lineWidth) {
  ctx.globalAlpha = alpha;
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = color;
  Paint.roundedRect(ctx, x, y, width, height, radius);
  ctx.stroke();
  ctx.globalAlpha = 1;
}
/**
 * Defines a master sprite `skin:<name>`: a BOX px box painted with MARGIN px of room round it.
 * @param {string} name the master's name
 * @param {(ctx: CanvasRenderingContext2D, rng: ReturnType<typeof import('../../core/rng.js').makeRng>) => void} paint
 *   paints the box, with the origin at its top-left corner
 */
function master(name, paint) {
  defineSprite('skin:' + name, {
    width: SIZE,
    height: SIZE,
    anchorX: 0,
    anchorY: 0,
    paint(ctx, width, height, args, rng) {
      ctx.translate(MARGIN, MARGIN);
      paint(ctx, rng);
    },
  });
}
/**
 * The soft shadow a raised master casts below and to the right.
 * @param {CanvasRenderingContext2D} ctx the master's context
 * @param {number} radius the box's corner radius
 */
function castShadow(ctx, radius) {
  ctx.fillStyle = Paint.rgba(uiPalette.ink, 0.16);
  Paint.roundedRect(ctx, 0, 3, BOX + 3, BOX + 3, radius + 2);
  ctx.fill();
  ctx.fillStyle = Paint.rgba(uiPalette.ink, 0.22);
  Paint.roundedRect(ctx, 1, 3, BOX + 1, BOX + 1, radius + 1);
  ctx.fill();
}

master('parchment', function (ctx, rng) {
  castShadow(ctx, 9);
  plate(ctx, 0, 0, BOX, BOX, 9, uiPalette.brass, Paint.outlineOf(uiPalette.brass), 2); // the brass frame
  band(ctx, 1.6, 1.6, BOX - 3.2, BOX - 3.2, 8, uiPalette.brassLight, 0.9, 1.2); // its lit lip
  plate(ctx, 4.5, 4.5, BOX - 9, BOX - 9, 5.5, uiPalette.parchment, Paint.darken(uiPalette.brass, 0.45), 1.2);
  ctx.save();
  Paint.roundedRect(ctx, 5, 5, BOX - 10, BOX - 10, 5);
  ctx.clip();
  band(ctx, 5, 5, BOX - 10, BOX - 10, 5, uiPalette.parchmentDark, 0.5, 9); // edges darken with age
  band(ctx, 5, 5, BOX - 10, BOX - 10, 5, uiPalette.parchmentDark, 0.35, 18);
  ctx.fillStyle = Paint.rgba(Paint.lighten(uiPalette.parchment, 0.6), 0.5);
  ctx.fillRect(5, 5, BOX - 10, 2);
  Paint.grain(ctx, 5, 5, BOX - 10, BOX - 10, rng, 0.3); // faint: the middle stretches
  ctx.restore();
  band(ctx, 9.5, 9.5, BOX - 19, BOX - 19, 3, uiPalette.brass, 0.5, 1); // the ruled inner line
  stud(ctx, 7.5, 7.5, 2.4);
  stud(ctx, BOX - 7.5, 7.5, 2.4);
  stud(ctx, 7.5, BOX - 7.5, 2.4);
  stud(ctx, BOX - 7.5, BOX - 7.5, 2.4);
});
master('dark', function (ctx, rng) {
  castShadow(ctx, 9);
  const slate = Paint.mix(uiPalette.ink, Palette.region('hollow').base, 0.25);
  plate(ctx, 0, 0, BOX, BOX, 9, uiPalette.brass, Paint.outlineOf(uiPalette.brass), 2);
  band(ctx, 1.6, 1.6, BOX - 3.2, BOX - 3.2, 8, uiPalette.brassLight, 0.8, 1);
  ctx.globalAlpha = 0.95;
  plate(ctx, 3.5, 3.5, BOX - 7, BOX - 7, 6, slate, uiPalette.ink, 0);
  ctx.globalAlpha = 1;
  ctx.save();
  Paint.roundedRect(ctx, 3.5, 3.5, BOX - 7, BOX - 7, 6);
  ctx.clip();
  band(ctx, 3.5, 3.5, BOX - 7, BOX - 7, 6, uiPalette.ink, 0.55, 10);
  Paint.grain(ctx, 4, 4, BOX - 8, BOX - 8, rng, 0.3);
  ctx.restore();
  band(ctx, 7.5, 7.5, BOX - 15, BOX - 15, 4, uiPalette.brassLight, 0.32, 1);
});
master('brass', function (ctx, rng) {
  plate(ctx, 0, 0, BOX, BOX, 6, uiPalette.brass, Paint.outlineOf(uiPalette.brass), 2);
  ctx.save();
  Paint.roundedRect(ctx, 1, 1, BOX - 2, BOX - 2, 5);
  ctx.clip();
  ctx.fillStyle = Paint.rgba(uiPalette.brassLight, 0.85);
  ctx.fillRect(0, 1.5, BOX, 2.5);
  ctx.fillStyle = Paint.rgba(uiPalette.brassLight, 0.25);
  ctx.fillRect(0, 4, BOX, 7);
  ctx.fillStyle = Paint.rgba(Paint.darken(uiPalette.brass, 0.5), 0.45);
  ctx.fillRect(0, BOX - 6, BOX, 6);
  Paint.grain(ctx, 0, 0, BOX, BOX, rng, 0.3);
  ctx.restore();
});
master('tooltip', function (ctx) {
  ctx.globalAlpha = 0.96;
  plate(ctx, 0, 0, BOX, BOX, 4, Paint.mix(uiPalette.ink, Palette.region('hollow').base, 0.15), uiPalette.ink, 0);
  ctx.globalAlpha = 1;
  band(ctx, 0.5, 0.5, BOX - 1, BOX - 1, 4, uiPalette.brassLight, 1, 1);
});
/**
 * Buttons and rows: a slip of lighter parchment with a brass edge. hot = under the focus, down = pressed.
 * @param {string} name the master's name
 * @param {string} fill the slip's color
 * @param {string} edge its edge's color
 * @param {number} lineWidth its edge's width
 * @param {boolean} lift it stands off the page: a shadow under it
 */
function slip(name, fill, edge, lineWidth, lift) {
  master(name, function (ctx, rng) {
    if (lift) {
      ctx.fillStyle = Paint.rgba(uiPalette.ink, 0.25);
      Paint.roundedRect(ctx, 0.5, 2, BOX - 1, BOX, 7);
      ctx.fill();
    }
    plate(ctx, 0, 0, BOX, BOX, 6, fill, edge, lineWidth);
    ctx.save();
    Paint.roundedRect(ctx, 1, 1, BOX - 2, BOX - 2, 5);
    ctx.clip();
    ctx.fillStyle = Paint.rgba(Paint.lighten(fill, 0.6), 0.75);
    ctx.fillRect(0, 1, BOX, 2);
    ctx.fillStyle = Paint.rgba(Paint.darken(fill, 0.3), 0.3);
    ctx.fillRect(0, BOX - 5, BOX, 5);
    Paint.grain(ctx, 0, 0, BOX, BOX, rng, 0.25);
    ctx.restore();
  });
}
slip('btn', Paint.mix(uiPalette.parchment, uiPalette.parchmentDark, 0.55), uiPalette.brass, 1.5, true);
slip('hot', Paint.lighten(uiPalette.brassLight, 0.3), uiPalette.brass, 2, true);
slip('down', uiPalette.brassLight, Paint.darken(uiPalette.brass, 0.3), 2, false);
slip('off', Paint.mix(uiPalette.parchmentDark, uiPalette.dim, 0.3), uiPalette.dim, 1.5, false);
slip('field', Paint.lighten(uiPalette.parchment, 0.5), uiPalette.brass, 1.5, false);
slip('track', Paint.mix(uiPalette.parchmentDark, uiPalette.dim, 0.55), Paint.darken(uiPalette.brass, 0.3), 1.2, false);
defineSprite('skin:knob', {
  width: 24,
  height: 24,
  paint(ctx) {
    Paint.blob(ctx, 12, 12, 9, 9, uiPalette.brassLight, { highlight: 0.4, shade: 0.3 });
  },
});
defineSprite('skin:knobHot', {
  width: 24,
  height: 24,
  paint(ctx) {
    Paint.blob(ctx, 12, 12, 9.5, 9.5, uiPalette.gold, { highlight: 0.4, shade: 0.25 });
  },
});
defineSprite('skin:arrow', {
  width: 16,
  height: 20,
  paint(ctx) {
    Paint.poly(ctx, [14, 10, 3, 2, 3, 18], uiPalette.brass, { lineWidth: 1.5 });
  },
});
defineSprite('skin:arrowDim', {
  width: 16,
  height: 20,
  paint(ctx) {
    Paint.poly(ctx, [14, 10, 3, 2, 3, 18], uiPalette.dim, { lineWidth: 1.5, shade: 0.1, highlight: 0 });
  },
});

// ---------------------------------------------------------------- nine slices
/** @type {Record<string, string>} master name to its sprite key, made once */
const KEYS = {};
/**
 * A master's sprite.
 * @param {string} name the master's name
 * @returns {import('../sprites.js').Sprite} the sprite
 */
function art(name) {
  return Sprites.get(KEYS[name] || (KEYS[name] = 'skin:' + name));
}
/**
 * Lays the master `name` over the box x, y, width, height. `corner` px of each corner of the box keep their size.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {string} name the master's name
 * @param {number} x left
 * @param {number} y top
 * @param {number} width width
 * @param {number} height height
 * @param {number} corner px of each corner that keep their size
 */
function slice(ctx, name, x, y, width, height, corner) {
  const sprite = art(name),
    img = sprite.canvas,
    scale = img.width / sprite.width;
  const edge = clamp(Math.min(width, height) >> 1, 1, corner), // corner is at least 1 at every call
    cell = MARGIN + edge,
    middle = SIZE - 2 * cell;
  const x0 = x - MARGIN,
    y0 = y - MARGIN,
    middleWidth = width - 2 * edge,
    middleHeight = height - 2 * edge,
    x2 = x0 + cell + middleWidth,
    y2 = y0 + cell + middleHeight,
    far = (SIZE - cell) * scale;
  const cornerSize = cell * scale,
    middleSize = middle * scale;
  ctx.drawImage(img, 0, 0, cornerSize, cornerSize, x0, y0, cell, cell);
  ctx.drawImage(img, far, 0, cornerSize, cornerSize, x2, y0, cell, cell);
  ctx.drawImage(img, 0, far, cornerSize, cornerSize, x0, y2, cell, cell);
  ctx.drawImage(img, far, far, cornerSize, cornerSize, x2, y2, cell, cell);
  if (middleWidth > 0) {
    ctx.drawImage(img, cornerSize, 0, middleSize, cornerSize, x0 + cell, y0, middleWidth, cell);
    ctx.drawImage(img, cornerSize, far, middleSize, cornerSize, x0 + cell, y2, middleWidth, cell);
  }
  if (middleHeight > 0) {
    ctx.drawImage(img, 0, cornerSize, cornerSize, middleSize, x0, y0 + cell, cell, middleHeight);
    ctx.drawImage(img, far, cornerSize, cornerSize, middleSize, x2, y0 + cell, cell, middleHeight);
  }
  if (middleWidth > 0 && middleHeight > 0) {
    ctx.drawImage(img, cornerSize, cornerSize, middleSize, middleSize, x0 + cell, y0 + cell, middleWidth, middleHeight);
  }
}

// ---------------------------------------------------------------- text styles and colors (made once)
const styles = {
  button: { size: 18, weight: 600, align: 'center', baseline: 'middle' },
  buttonOff: { size: 18, weight: 600, align: 'center', baseline: 'middle', color: uiPalette.dim },
  buttonSubtitle: { size: 16, align: 'center', baseline: 'middle', color: uiPalette.dim },
  left: { size: 18, baseline: 'middle' },
  leftOff: { size: 18, baseline: 'middle', color: uiPalette.dim },
  right: { size: 18, align: 'right', baseline: 'middle', weight: 600 },
  middle: { size: 18, align: 'center', baseline: 'middle', weight: 600 },
  tab: { size: 18, align: 'center', baseline: 'middle', color: uiPalette.dim },
  tabOn: { size: 18, align: 'center', baseline: 'middle', weight: 700 },
  field: { size: 20, baseline: 'middle' },
};
/** @type {Record<string, string> | null} */
let colorCache = null;
/** @returns {Record<string, string>} the colors, made on first use (the palette is ready by then) */
function skinColors() {
  if (colorCache) return colorCache;
  colorCache = {
    rowHot: Paint.rgba(uiPalette.brassLight, 0.55),
    rowSelected: Paint.rgba(uiPalette.brass, 0.22),
    rowLine: Paint.rgba(uiPalette.brass, 0.6),
    ringDark: Paint.rgba(uiPalette.ink, 0.4),
    fill: Paint.mix(uiPalette.brass, uiPalette.gold, 0.35),
    pillOn: Paint.lighten(uiPalette.good, 0.12),
  };
  return colorCache;
}
/**
 * The slip behind a toggle, a slider or a choice: hot under the focus.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {import('../../ui/widgets.js').WidgetRecord} item the widget
 * @param {boolean} focused whether it has the focus
 */
function row(ctx, item, focused) {
  slice(ctx, focused ? 'hot' : 'btn', item.x, item.y, item.w, item.h, 8);
}
/**
 * A choice's arrow.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {boolean} hot under the focus: brass, else dim
 * @param {number} x its middle
 * @param {number} y its middle
 * @param {number} dir -1 left, 1 right
 */
function arrow(ctx, hot, x, y, dir) {
  const sprite = art(hot ? 'arrow' : 'arrowDim');
  Sprites.drawTransformed(ctx, sprite, x, y, 0, dir, 1, 1);
}

defineSkin({
  // kind: 'parchment' (default) | 'dark' | 'brass' | 'tooltip'
  panel(ctx, x, y, width, height, kind) {
    if (kind === 'dark') slice(ctx, 'dark', x, y, width, height, 14);
    else if (kind === 'brass') slice(ctx, 'brass', x, y, width, height, 8);
    else if (kind === 'tooltip') slice(ctx, 'tooltip', x, y, width, height, 6);
    else slice(ctx, 'parchment', x, y, width, height, 16);
  },
  button(ctx, item, focused, pressed) {
    const off = !!(item.screenOptions && item.screenOptions.disabled),
      dy = pressed && !off ? 1 : 0;
    slice(ctx, off ? 'off' : pressed ? 'down' : focused ? 'hot' : 'btn', item.x, item.y + dy, item.w, item.h, 8);
    const icon = item.screenOptions && item.screenOptions.icon,
      subtitleLabel = item.screenOptions && item.screenOptions.subtitle;
    let cx = item.x + item.w / 2;
    if (icon) {
      Widgets.icon(ctx, icon, item.x + 8 + item.h * 0.3, item.y + item.h / 2 + dy, Math.min(28, item.h - 10));
      cx += item.h * 0.3;
    }
    if (subtitleLabel) {
      TextDraw.draw(ctx, item.text, cx, item.y + item.h * 0.36 + dy, off ? styles.buttonOff : styles.button);
      TextDraw.draw(ctx, subtitleLabel, cx, item.y + item.h * 0.72 + dy, styles.buttonSubtitle);
    } else TextDraw.draw(ctx, item.text, cx, item.y + item.h / 2 + 1 + dy, off ? styles.buttonOff : styles.button);
  },
  toggle(ctx, item, focused) {
    const colors = skinColors();
    row(ctx, item, focused);
    TextDraw.draw(ctx, item.text, item.x + 12, item.y + item.h / 2 + 1, styles.left);
    const pillWidth = 44,
      pillHeight = 22,
      pillX = item.x + item.w - pillWidth - 12,
      pillY = item.y + (item.h - pillHeight) / 2;
    slice(ctx, 'track', pillX, pillY, pillWidth, pillHeight, 10);
    if (item.value) {
      ctx.fillStyle = colors.pillOn;
      Paint.roundedRect(ctx, pillX + 2, pillY + 2, pillWidth - 4, pillHeight - 4, pillHeight / 2 - 2);
      ctx.fill();
    }
    Sprites.draw(
      ctx,
      art(item.value ? 'knobHot' : 'knob'),
      item.value ? pillX + pillWidth - pillHeight / 2 : pillX + pillHeight / 2,
      pillY + pillHeight / 2,
    );
  },
  slider(ctx, item, focused) {
    const colors = skinColors();
    row(ctx, item, focused);
    TextDraw.draw(ctx, item.text, item.x + 12, item.y + item.h / 2 + 1, styles.left);
    const trackX = sliderX(item),
      trackWidth = sliderWidth(item),
      trackY = item.y + item.h / 2;
    const value = typeof item.value === 'number' ? item.value : item.min,
      fraction = item.max > item.min ? (value - item.min) / (item.max - item.min) : 0;
    slice(ctx, 'track', trackX - 2, trackY - 5, trackWidth + 4, 10, 5);
    if (fraction > 0) {
      ctx.fillStyle = colors.fill;
      Paint.roundedRect(ctx, trackX, trackY - 3, trackWidth * fraction, 6, 3);
      ctx.fill();
    }
    Sprites.draw(ctx, art(focused ? 'knobHot' : 'knob'), trackX + trackWidth * fraction, trackY);
    TextDraw.draw(ctx, item.shown, item.x + item.w - 12, trackY + 1, styles.right);
  },
  choice(ctx, item, focused) {
    row(ctx, item, focused);
    TextDraw.draw(ctx, item.text, item.x + 12, item.y + item.h / 2 + 1, styles.left);
    const cx = item.x + item.w * 0.72,
      cy = item.y + item.h / 2,
      half = item.w * 0.2;
    arrow(ctx, focused, cx - half, cy, -1);
    arrow(ctx, focused, cx + half, cy, 1);
    TextDraw.draw(
      ctx,
      item.options && item.options.length
        ? String(item.options[item.index] === undefined ? '' : item.options[item.index])
        : '',
      cx,
      cy + 1,
      styles.middle,
    );
  },
  tabs(ctx, item, focused) {
    const labels = item.labels || [],
      count = labels.length || 1,
      tabWidth = item.w / count;
    slice(ctx, 'track', item.x, item.y, item.w, item.h, 8);
    for (let i = 0; i < labels.length; i++) {
      const x = item.x + tabWidth * i,
        on = i === item.index;
      if (on) slice(ctx, focused ? 'hot' : 'field', x + 2, item.y + 2, tabWidth - 4, item.h - 4, 7);
      TextDraw.draw(ctx, labels[i], x + tabWidth / 2, item.y + item.h / 2 + 1, on ? styles.tabOn : styles.tab);
    }
  },
  listRow(ctx, rowData, x, y, width, height, focused, selected) {
    const colors = skinColors();
    if (selected) {
      ctx.fillStyle = focused ? colors.rowHot : colors.rowSelected;
      Paint.roundedRect(ctx, x + 2, y + 1, width - 4, height - 2, 4);
      ctx.fill();
      ctx.fillStyle = colors.rowLine;
      ctx.fillRect(x + 4, y + 4, 3, height - 8);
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
      x + 14,
      y + height / 2 + 1,
      fields && 'disabled' in fields && fields.disabled ? styles.leftOff : styles.left,
    );
  },
  textInput(ctx, item, focused, editing, time) {
    slice(ctx, 'field', item.x, item.y, item.w, item.h, 8);
    if (editing) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = uiPalette.gold;
      Paint.roundedRect(ctx, item.x, item.y, item.w, item.h, 6);
      ctx.stroke();
    }
    const text = typeof item.value === 'string' ? item.value : '';
    TextDraw.draw(ctx, text, item.x + 12, item.y + item.h / 2 + 1, styles.field);
    if (editing && ((time * 2) | 0) % 2 === 0) {
      ctx.fillStyle = uiPalette.ink;
      ctx.fillRect(item.x + 14 + TextDraw.measure(text, styles.field), item.y + 8, 2, item.h - 16);
    }
  },
  // A gold line that breathes, over a dark one so it shows on parchment and on the dark panel alike.
  focusRing(ctx, x, y, width, height, time) {
    const colors = skinColors();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = colors.ringDark;
    Paint.roundedRect(ctx, x - 3, y - 3, width + 6, height + 6, 8);
    ctx.stroke();
    ctx.globalAlpha = 0.7 + 0.3 * Math.sin(time * 5);
    ctx.lineWidth = 2;
    ctx.strokeStyle = uiPalette.gold;
    ctx.stroke();
    ctx.globalAlpha = 1;
  },
});
