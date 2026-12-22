// Debug helper for the cutscene panels: __LF.extensions.gx_panels. Shows a cutscene panel on the game canvas the way a
// panel cutscene frames it, times its painting and probes its layers. Debug build only.
// Used by tests/e2e/gfx.panels.mjs.
import { defineDebug } from '../../core/debug.js';
import { VIEW_WIDTH, VIEW_HEIGHT, PANEL_IDS } from '../../core/const.js';
import { clamp } from '../../core/mathx.js';
import { Registry } from '../../core/registry.js';
import { Platform } from '../../core/platform/platform.js';
import { Renderer } from '../renderer.js';
import { Panels } from '../panels.js';
import { TextDraw } from '../text.js';
import { ctx2d, makeCanvas } from '../sprites.js';

const CAPTION = { size: 22, color: '#f3e6c8', align: 'center', shadow: true };
const BAR = 60;

// A cutscene pan is [center x, center y, zoom] with x and y in 0..1 of the painting (ARCHITECTURE
// 4.3). Read for the nearest layer (depth 1): that point sits at the center of the view. The cutscene
// runner (src/game/cutscene.js, panPos) holds the pan inside the painting's spare margin; so does this.
/**
 * A value held to -limit..limit.
 * @param {number} value the value
 * @param {number} limit the limit, 0 or more
 * @returns {number} the held value
 */
function holdWithin(value, limit) {
  return clamp(value, -limit, limit);
}
/**
 * The panX that Panels.draw takes for a pan's center x, held to the painting's spare margin.
 * @param {number} cx center x, 0..1 of the painting
 * @param {number} zoom the zoom, 1 or more
 * @returns {number} -1..1
 */
function panX(cx, zoom) {
  return holdWithin(
    (cx - 0.5) * 10,
    Math.max(0, (Panels.width * zoom - VIEW_WIDTH) / ((Panels.width - VIEW_WIDTH) * zoom)),
  );
}
/**
 * The panY that Panels.draw takes for a pan's center y, held to the painting's spare margin.
 * @param {number} cy center y, 0..1 of the painting
 * @param {number} zoom the zoom, 1 or more
 * @returns {number} -1..1
 */
function panY(cy, zoom) {
  return holdWithin(
    (cy - 0.5) * 10,
    Math.max(0, (Panels.height * zoom - VIEW_HEIGHT) / ((Panels.height - VIEW_HEIGHT) * zoom)),
  );
}

// Probes read pixels back, so they draw into a canvas of their own at view size (set up for reading),
// not into the game canvas.
/** @type {CanvasRenderingContext2D | null} */
let probe = null;
/**
 * Draws a panel at a pan into the probe canvas, over the marker color.
 * @param {string} id the panel id
 * @param {number} cx center x, 0..1 of the painting
 * @param {number} cy center y, 0..1 of the painting
 * @param {number} [zoom] the zoom (default 1)
 * @returns {CanvasRenderingContext2D} the probe's context
 */
function probed(id, cx, cy, zoom) {
  const ctx = probe || (probe = ctx2d(makeCanvas(VIEW_WIDTH, VIEW_HEIGHT), { willReadFrequently: true }));
  const scale = zoom || 1;
  ctx.fillStyle = '#ff00ff';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  Panels.draw(ctx, id, panX(cx, scale), panY(cy, scale), scale, 1);
  return ctx;
}

/** The helpers under __LF.extensions.gx_panels. */
const helpers = {
  ids() {
    return PANEL_IDS.slice();
  },
  /**
   * The depth of each layer of a panel.
   * @param {string} id the panel id
   * @returns {number[] | null} the depths, far to near, or null for an unknown panel
   */
  layers(id) {
    const definition = Registry.get('panel', id);
    return definition && Array.isArray(definition.layers)
      ? definition.layers.map(function (/** @type {import('../panels.js').PanelLayer} */ layer) {
          return layer.depth;
        })
      : null;
  },
  /**
   * Draw one frame. bars: letterbox as in a cutscene. caption: a sample line where captions sit.
   * @param {string} id the panel id
   * @param {number} cx center x, 0..1 of the painting
   * @param {number} cy center y, 0..1 of the painting
   * @param {number} [zoom] the zoom (default 1)
   * @param {boolean} [bars] letterbox bars, as in a cutscene
   * @param {string} [caption] a sample caption line
   * @returns {number} the panels in memory
   */
  show(id, cx, cy, zoom, bars, caption) {
    Renderer.clear('#ff00ff');
    const ctx = Renderer.context;
    Panels.draw(ctx, id, panX(cx, zoom || 1), panY(cy, zoom || 1), zoom, 1);
    if (bars) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, VIEW_WIDTH, BAR);
      ctx.fillRect(0, VIEW_HEIGHT - BAR, VIEW_WIDTH, BAR);
    }
    if (caption) {
      // as src/game/cutscene.js line() lays it out
      const count = TextDraw.wrap(caption, CAPTION, 780).length,
        sheetHeight = count * 28,
        y = VIEW_HEIGHT - 16 - sheetHeight;
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#000';
      ctx.fillRect(VIEW_WIDTH / 2 - 410, y - 8, 820, sheetHeight + 14);
      ctx.globalAlpha = 1;
      TextDraw.rich(ctx, caption, VIEW_WIDTH / 2, y, CAPTION, 780);
    }
    return Panels.count;
  },
  /**
   * Pixels of the view that no layer covered at this pan (the frame is cleared to a marker color first).
   * @param {string} id the panel id
   * @param {number} cx center x, 0..1 of the painting
   * @param {number} cy center y, 0..1 of the painting
   * @param {number} [zoom] the zoom (default 1)
   * @returns {number} the count
   */
  gaps(id, cx, cy, zoom) {
    const pixels = probed(id, cx, cy, zoom).getImageData(0, 0, VIEW_WIDTH, VIEW_HEIGHT).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] === 255 && pixels[i + 1] === 0 && pixels[i + 2] === 255) count++;
    }
    return count;
  },
  /**
   * Paint time in ms: the panel is dropped from memory first, so this is a full repaint of every layer.
   * @param {string} id the panel id
   * @returns {number} ms
   */
  time(id) {
    Panels.clear();
    const t0 = Platform.now();
    Panels.prepare([id]);
    return (Platform.now() - t0) * 1000;
  },
  /**
   * True when the runner would hold this pan back (it asks for more than the painting has).
   * @param {number} cx center x, 0..1 of the painting
   * @param {number} cy center y, 0..1 of the painting
   * @param {number} [zoom] the zoom (default 1)
   * @returns {boolean} true when held back
   */
  held(cx, cy, zoom) {
    const scale = zoom || 1;
    return panX(cx, scale) !== (cx - 0.5) * 10 || panY(cy, scale) !== (cy - 0.5) * 10;
  },
  /**
   * How busy the place is where up to two caption lines sit (the bottom 80 px, 820 px wide): mean absolute step in brightness between neighboring pixels there, 0..255.
   * @param {string} id the panel id
   * @param {number} cx center x, 0..1 of the painting
   * @param {number} cy center y, 0..1 of the painting
   * @param {number} [zoom] the zoom (default 1)
   * @returns {number} 0..255
   */
  busy(id, cx, cy, zoom) {
    const width = 820,
      height = 70,
      pixels = probed(id, cx, cy, zoom).getImageData(70, VIEW_HEIGHT - 80, width, height).data;
    let sum = 0,
      count = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 2; x < width; x++) {
        const pixel = (y * width + x) * 4,
          previous = pixel - 8;
        sum +=
          Math.abs(
            pixels[pixel] * 3 +
              pixels[pixel + 1] * 6 +
              pixels[pixel + 2] -
              (pixels[previous] * 3 + pixels[previous + 1] * 6 + pixels[previous + 2]),
          ) / 10;
        count++;
      }
    }
    return count ? sum / count : 0;
  },
  count() {
    return Panels.count;
  },
  clear() {
    Panels.clear();
  },
};
/** @typedef {typeof helpers} PanelsDebug The cutscene panels' helpers, __LF.extensions.gx_panels (DebugGroups) */

defineDebug('gx_panels', helpers);
