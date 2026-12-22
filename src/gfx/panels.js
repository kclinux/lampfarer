// Panels (ARCHITECTURE 3.7): the full-screen paintings of the panel cutscenes. Each layer is painted once into a
// 1200 x 675 canvas (25% larger than the view, room to pan). At most KEEP (2) panels stay in memory, least recently
// used out. Layers move at different speeds as the view pans, for a little depth.
import { VIEW_WIDTH, VIEW_HEIGHT } from '../core/const.js';
import { Registry } from '../core/registry.js';
import { Rng } from '../core/rng.js';
import { Log, messageOf } from '../core/errors.js';
import { ctx2d, makeCanvas } from './sprites.js';

const PANEL_WIDTH = 1200,
  PANEL_HEIGHT = 675,
  KEEP = 2,
  MAX_LAYERS = 4; // layers painted per panel; more are ignored
const ready = new Map(); // id -> { layers: [{ depth, c }] }, most recent last

/**
 * One layer of a panel: painted once into a PANEL_WIDTH x PANEL_HEIGHT canvas.
 * @typedef {object} PanelLayer
 * @property {number} depth 0 far (moves least) to 1 near
 * @property {(ctx: CanvasRenderingContext2D, width: number, height: number,
 *   rng: ReturnType<typeof import('../core/rng.js').makeRng>) => void} paint paints the layer; transparent where it is
 *   empty
 */
/**
 * A cutscene painting (ARCHITECTURE 3.7), as definePanel registers it.
 * @typedef {{ layers: PanelLayer[] }} PanelDefinition 1 to 4 layers, far to near
 */

/**
 * Paints every layer of a panel. A missing panel is logged and gets a plain dark stand-in; a layer whose paint throws
 * is logged and kept as far as it was painted.
 * @param {string} id the panel id
 * @returns {{ layers: { depth: number, canvas: HTMLCanvasElement }[] }} the painted layers, far to near
 */
function build(id) {
  const definition = Registry.get('panel', id);
  /** @type {{ layers: { depth: number, canvas: HTMLCanvasElement }[] }} */
  const out = { layers: [] };
  if (!definition || !Array.isArray(definition.layers)) {
    Log.missing('panel', id);
    const canvas = makeCanvas(PANEL_WIDTH, PANEL_HEIGHT),
      ctx = ctx2d(canvas);
    ctx.fillStyle = '#1b1722';
    ctx.fillRect(0, 0, PANEL_WIDTH, PANEL_HEIGHT);
    ctx.fillStyle = '#2a2433';
    for (let i = 0; i < 9; i++) ctx.fillRect(60 + i * 130, 200 + (i % 3) * 60, 90, 260);
    out.layers.push({ depth: 0, canvas });
    return out;
  }
  const count = Math.min(MAX_LAYERS, definition.layers.length);
  for (let i = 0; i < count; i++) {
    const layer = definition.layers[i],
      canvas = makeCanvas(PANEL_WIDTH, PANEL_HEIGHT),
      ctx = ctx2d(canvas);
    try {
      layer.paint(ctx, PANEL_WIDTH, PANEL_HEIGHT, Rng.generator('panel:' + id + ':' + i));
    } catch (error) {
      Log.error('panel "' + id + '" layer ' + i + ' failed: ' + messageOf(error), error);
    }
    out.layers.push({ depth: typeof layer.depth === 'number' ? layer.depth : 0, canvas });
  }
  return out;
}
/**
 * A painted panel, from memory or painted now, marked most recently used.
 * @param {string} id the panel id
 * @returns {{ layers: { depth: number, canvas: HTMLCanvasElement }[] }} the painted layers
 */
function get(id) {
  let panel = ready.get(id);
  if (panel) {
    ready.delete(id);
    ready.set(id, panel);
    return panel;
  }
  panel = build(id);
  ready.set(id, panel);
  while (ready.size > KEEP) ready.delete(ready.keys().next().value);
  return panel;
}

/** Cutscene panels. W and H are the painting size in px. */
export const Panels = {
  width: PANEL_WIDTH,
  height: PANEL_HEIGHT,
  /**
   * Paints panels ahead of a cutscene, so the first frame does not stall. Only the last KEEP stay in memory.
   * @param {string[]} [ids] the panel ids
   */
  prepare(ids) {
    for (const id of ids || []) get(id);
  },
  /**
   * Draws a panel over the whole view, painting it first if needed. A layer of depth d pans by 0.4 + 0.6 d of the
   * full pan, so far layers move least.
   * @param {CanvasRenderingContext2D} ctx the context, in view coordinates
   * @param {string} id the panel id
   * @param {number} [panX] -1 to 1: how far the view has panned across the spare width
   * @param {number} [panY] -1 to 1: how far across the spare height
   * @param {number} [zoom] 1 or more, default 1
   * @param {number} [alpha] 0 to 1, default 1
   */
  draw(ctx, id, panX, panY, zoom, alpha) {
    const panel = get(id),
      scale = zoom || 1,
      opacity = alpha === undefined ? 1 : alpha;
    if (opacity <= 0) return;
    const baseAlpha = ctx.globalAlpha;
    ctx.globalAlpha = baseAlpha * opacity;
    for (let i = 0; i < panel.layers.length; i++) {
      const layer = panel.layers[i],
        parallax = 0.4 + 0.6 * layer.depth;
      const width = PANEL_WIDTH * scale,
        height = PANEL_HEIGHT * scale;
      const x = (VIEW_WIDTH - width) / 2 - (((panX || 0) * (PANEL_WIDTH - VIEW_WIDTH)) / 2) * parallax * scale;
      const y = (VIEW_HEIGHT - height) / 2 - (((panY || 0) * (PANEL_HEIGHT - VIEW_HEIGHT)) / 2) * parallax * scale;
      ctx.drawImage(layer.canvas, x, y, width, height);
    }
    ctx.globalAlpha = baseAlpha;
  },
  /** Drops every painted panel. */
  clear() {
    ready.clear();
  },
  /**
   * The number of panels in memory.
   * @returns {number} 0 to KEEP
   */
  get count() {
    return ready.size;
  },
};
