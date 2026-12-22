// The renderer (ARCHITECTURE 3.6). The canvas backing store is 960 x 540 x S, S the render scale. All drawing uses
// logical units; the renderer sets the transform. It draws a world frame in the order of the 14 layers of
// ARCHITECTURE 3.6, calling the draw hooks of entities and objects; a hook draws only inside its own layer.
import { VIEW_WIDTH, VIEW_HEIGHT } from '../core/const.js';
import { Options } from '../core/options.js';
import { Platform } from '../core/platform/platform.js';
import { Log, messageOf } from '../core/errors.js';
import { Sprites } from './sprites.js';
import { Camera } from './camera.js';
import { TileCache } from './tilecache.js';
import { Particles } from './particles.js';
import { Lights } from './lights.js';
import { Post } from './post.js';
import { Telegraph } from './telegraph.js';

/** @type {HTMLCanvasElement | null} */
let canvas = null;
// The 2D context: init() sets it, and the boot calls init() before anything draws.
/** @type {CanvasRenderingContext2D} */
let ctx;
let autoCap = 2, // the `auto` quality's present cap on the render scale
  slowTimer = 0, // seconds the average frame has been slow
  averageMs = 16; // moving average of the frame time
const SLOW_MS = 20; // ARCHITECTURE 3.6: `auto` steps down when the average frame is slower than this ...
const SLOW_FOR = 3; // ... for this many seconds
const CULL_MARGIN = 80; // px outside the view before an item is skipped (ARCHITECTURE 3.6); items add cullR
/**
 * @typedef {DrawItem & { def: DrawDefinition, _sk: number }} SortedItem an item in view, with its definition and sort
 *   key
 */
/** @type {SortedItem[]} */
const sorted = [];
/** @type {import('./sprites.js').Sprite | null} */
let shadowSprite = null;
const SHADOW_DX = 0.25,
  SHADOW_DY = 1 / 6;
/** @type {Record<string, number>} the quality option to its largest render scale */
const QUALITY = { low: 1, medium: 1.5, high: 2 };

/**
 * The render scale for the window: the largest of 1, 1.5 and 2 the window and device pixel ratio can use, capped by
 * the quality option.
 * @returns {number} 1, 1.5 or 2
 */
function pickScale() {
  const windowSize = Platform.window.size();
  const scale = Math.min(windowSize.width / VIEW_WIDTH, windowSize.height / VIEW_HEIGHT) * windowSize.devicePixelRatio;
  const quality = Options.get('quality');
  const cap = quality === 'auto' ? autoCap : QUALITY[quality] || 2;
  let want = scale >= 1.99 ? 2 : scale >= 1.49 ? 1.5 : 1;
  if (want > cap) want = cap;
  return want;
}
/** @typedef {(ctx: CanvasRenderingContext2D, item: DrawItem, alpha: number) => void} DrawHook */
/**
 * The draw hooks of an item's definition, one per layer it draws in (ARCHITECTURE 3.6). They are method signatures,
 * so a kind's hooks may take its own item type (an entity, a projectile, a pickup): TypeScript checks a method's
 * parameters both ways, and each hook is only ever called with an item of its own definition.
 * @typedef {{ draw?(ctx: CanvasRenderingContext2D, item: DrawItem, alpha: number): void,
 *   drawDecal?(ctx: CanvasRenderingContext2D, item: DrawItem, alpha: number): void,
 *   drawGlow?(ctx: CanvasRenderingContext2D, item: DrawItem, alpha: number): void,
 *   drawOver?(ctx: CanvasRenderingContext2D, item: DrawItem, alpha: number): void }} DrawDefinition
 */
/**
 * What the renderer draws (ARCHITECTURE 3.6): an entity, a world object, a projectile or a pickup.
 * @typedef {object} DrawItem
 * @property {number} x world x
 * @property {number} y world y
 * @property {number} [px] x at the start of the step, for interpolation
 * @property {number} [py] y at the start of the step
 * @property {number} rx x drawn this frame, set here
 * @property {number} ry y drawn this frame, set here
 * @property {DrawDefinition | null} def the definition with the draw hooks
 * @property {boolean} [hidden] true: not drawn
 * @property {number} [cullR] drawn while this close to the view, px
 * @property {{ r: number, color?: string, i?: number, flicker?: number } | null} [light] the light it carries
 * @property {number} [sortBias] added to y when the layer is sorted
 * @property {number} [shadow] shadow radius
 * @property {number} [shadowY] the shadow's drop below the item, px; 0.55 of the radius when left out
 * @property {number} [_sk] the sort key, set here
 * @property {string} [kind] its kind, for the log
 * @property {string} [type] its type, for the log
 */

/**
 * Calls one draw hook. A hook that throws is logged and skipped, so one broken item does not blank the frame.
 * @param {DrawHook} fn the hook
 * @param {DrawDefinition} definition the item's definition (`this` inside the hook)
 * @param {DrawItem} item the item
 * @param {number} alpha interpolation, 0 to 1
 * @param {string} name the hook's name, for the log
 */
function call(fn, definition, item, alpha, name) {
  try {
    fn.call(definition, ctx, item, alpha);
  } catch (error) {
    Log.error(name + ' failed for ' + (item.kind || item.type || 'item') + ': ' + messageOf(error), error);
  }
}

/** @typedef {(ctx: CanvasRenderingContext2D, alpha: number) => void} DrawFn */

/**
 * The renderer. context is the 2D context (draw with it only inside hooks), scale the render scale S, time the
 * cosmetic time in seconds (it does not advance in 'menu' mode), and viewRect the world rectangle in view, for culling.
 */
export const Renderer = {
  // init() sets it before the first frame, and nothing draws before then.
  context: /** @type {CanvasRenderingContext2D} */ (/** @type {unknown} */ (null)),
  scale: 1,
  time: 0,
  viewRect: { x: 0, y: 0, width: VIEW_WIDTH, height: VIEW_HEIGHT },
  /**
   * Takes the game canvas, sizes it and follows window resizes.
   * @param {HTMLElement} element the game's canvas element (the page looks it up by id, so the DOM types it loosely)
   */
  init(element) {
    const canvasElement = /** @type {HTMLCanvasElement} */ (element);
    canvas = canvasElement;
    // A canvas gives a 2D context unless it has given another kind first; this one is asked for nothing else.
    ctx = /** @type {CanvasRenderingContext2D} */ (canvasElement.getContext('2d', { alpha: false }));
    Renderer.context = ctx;
    Renderer.resize();
    Platform.window.onResize(Renderer.resize);
  },
  /**
   * Letterboxes the canvas to 16:9 and sizes the backing store for the render scale. The size is set by property
   * writes because the page's content security policy blocks a style attribute. A change of scale rebuilds the
   * sprite cache and the room's tile cache.
   */
  resize() {
    if (!canvas) return;
    const windowSize = Platform.window.size();
    const scale = Math.min(windowSize.width / VIEW_WIDTH, windowSize.height / VIEW_HEIGHT);
    const width = Math.max(1, Math.floor(VIEW_WIDTH * scale)),
      height = Math.max(1, Math.floor(VIEW_HEIGHT * scale));
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    canvas.style.left = Math.floor((windowSize.width - width) / 2) + 'px';
    canvas.style.top = Math.floor((windowSize.height - height) / 2) + 'px';
    const pickedScale = pickScale();
    if (pickedScale !== Renderer.scale || canvas.width !== VIEW_WIDTH * pickedScale) {
      Renderer.scale = pickedScale;
      canvas.width = VIEW_WIDTH * pickedScale;
      canvas.height = VIEW_HEIGHT * pickedScale;
      Sprites.setScale(pickedScale);
      const room = TileCache.room;
      if (room) TileCache.build(room);
    }
  },
  /**
   * Advances the cosmetic time Renderer.time. The play scene does not call this in 'menu' mode.
   * @param {number} unscaledDt unscaled seconds since the last step
   */
  tick(unscaledDt) {
    Renderer.time += unscaledDt;
  },
  /**
   * Feeds the `auto` quality option: when the average frame takes more than SLOW_MS for SLOW_FOR seconds, the render
   * scale cap steps down one notch (2 to 1.5 to 1).
   * @param {number} ms how long the last frame took, in milliseconds
   * @param {number} dt seconds since the last frame
   */
  frameTime(ms, dt) {
    averageMs += (ms - averageMs) * 0.05;
    if (Options.get('quality') !== 'auto' || autoCap <= 1) return;
    if (averageMs > SLOW_MS) {
      slowTimer += dt;
      if (slowTimer > SLOW_FOR) {
        autoCap = autoCap === 2 ? 1.5 : 1;
        slowTimer = 0;
        averageMs = 16;
        Renderer.resize();
      }
    } else slowTimer = 0;
  },
  /** Sets the view transform (logical units, no camera) with normal blending and full alpha. */
  view() {
    ctx.setTransform(Renderer.scale, 0, 0, Renderer.scale, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  },
  /**
   * Fills the whole view with one color.
   * @param {string} [color] CSS color, black by default
   */
  clear(color) {
    Renderer.view();
    ctx.fillStyle = color || '#000';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  },
  /**
   * Draws one world frame, layers 1 to 14.
   * @param {{ room?: unknown, items: DrawItem[], count: number, dark?: number, over?: DrawFn, ui?: DrawFn,
   *   debug?: ((ctx: CanvasRenderingContext2D) => void) | null }} scene
   *   items[0..count) are the entities and objects; an item has x, y (and px, py for interpolation), `def` with the
   *   draw hooks, and the fields of ARCHITECTURE 3.6. over(ctx, alpha) draws in layer 11, ui(ctx, alpha) in layer 13
   *   and debug(ctx) in layer 14 (debug build only). room is the caller's; the tiles come from TileCache, not from it.
   * @param {number} alpha interpolation between the last two steps, 0 to 1
   */
  world(scene, alpha) {
    const scale = Renderer.scale,
      zoom = Camera.zoom;
    Sprites.frame();
    const cx = Math.round(Camera.sx * scale * zoom) / (scale * zoom),
      cy = Math.round(Camera.sy * scale * zoom) / (scale * zoom);
    const viewRect = Renderer.viewRect;
    viewRect.width = VIEW_WIDTH / zoom;
    viewRect.height = VIEW_HEIGHT / zoom;
    viewRect.x = cx - viewRect.width / 2;
    viewRect.y = cy - viewRect.height / 2;
    Renderer.clear('#000');
    const world = function () {
      ctx.setTransform(
        scale * zoom,
        0,
        0,
        scale * zoom,
        scale * (VIEW_WIDTH / 2 - cx * zoom),
        scale * (VIEW_HEIGHT / 2 - cy * zoom),
      );
      if (Camera.rot) {
        ctx.translate(cx, cy);
        ctx.rotate(Camera.rot);
        ctx.translate(-cx, -cy);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    };
    world();
    // 1 floor, 2 animated tiles
    TileCache.draw(ctx, viewRect, 'floor');
    TileCache.drawAnimated(ctx, viewRect, Renderer.time);
    // interpolate, cull, collect lights
    const items = scene.items,
      count = scene.count;
    sorted.length = 0;
    Lights.begin();
    for (let i = 0; i < count; i++) {
      const item = items[i];
      if (item.hidden || !item.def) continue;
      if (item.px !== undefined && item.py !== undefined) {
        item.rx = item.px + (item.x - item.px) * alpha;
        item.ry = item.py + (item.y - item.py) * alpha;
      } else {
        item.rx = item.x;
        item.ry = item.y;
      }
      const margin = CULL_MARGIN + (item.cullR || 0);
      const outside =
        item.rx < viewRect.x - margin ||
        item.rx > viewRect.x + viewRect.width + margin ||
        item.ry < viewRect.y - margin ||
        item.ry > viewRect.y + viewRect.height + margin;
      if (outside) continue;
      if (item.light) Lights.item(item.rx, item.ry, item.light);
      // insertion sort by y + sortBias: the list is nearly sorted from frame to frame
      const key = item.ry + (item.sortBias || 0);
      const sortedItem = /** @type {SortedItem} */ (item); // def is checked above, and _sk is set on the next line
      sortedItem._sk = key;
      let place = sorted.length;
      sorted.push(sortedItem);
      while (place > 0 && sorted[place - 1]._sk > key) {
        sorted[place] = sorted[place - 1];
        place--;
      }
      sorted[place] = sortedItem;
    }
    TileCache.lights(viewRect, Lights.item); // lava and crystal tiles, merged into a few lights (ARCHITECTURE 3.7)
    Lights.collect();
    const total = sorted.length;
    // 3 decals
    for (let i = 0; i < total; i++) {
      const item = sorted[i];
      if (item.def.drawDecal) call(item.def.drawDecal, item.def, item, alpha, 'drawDecal');
    }
    Telegraph.draw(ctx);
    // 4 shadows
    const shade = shadowSprite || (shadowSprite = Sprites.glow('#000000'));
    ctx.globalAlpha = 0.55;
    // The light is at the upper left (DESIGN 9): a shadow falls to the lower right by a quarter and a sixth of its radius,
    // the same lean the baked art uses (3 px and 2 px at radius 12).
    for (let i = 0; i < total; i++) {
      const item = sorted[i],
        radius = item.shadow || 0;
      if (radius > 0) {
        ctx.drawImage(
          shade.canvas,
          item.rx + radius * SHADOW_DX - radius * 1.25,
          item.ry + radius * SHADOW_DY + (item.shadowY === undefined ? radius * 0.55 : item.shadowY) - radius * 0.6,
          radius * 2.5,
          radius * 1.2,
        );
      }
    }
    ctx.globalAlpha = 1;
    // 5 sorted
    for (let i = 0; i < total; i++) {
      const item = sorted[i];
      if (item.def.draw) call(item.def.draw, item.def, item, alpha, 'draw');
    }
    ctx.globalAlpha = 1;
    // 6 overhang, 7 particles
    TileCache.draw(ctx, viewRect, 'over');
    Particles.draw(ctx, false);
    // 8 darkness
    Renderer.view();
    Lights.drawMask(ctx, scene.dark || 0);
    // 9 glow (additive)
    world();
    ctx.globalCompositeOperation = 'lighter';
    Lights.drawGlow(ctx, scene.dark || 0);
    for (let i = 0; i < total; i++) {
      const item = sorted[i];
      if (item.def.drawGlow) call(item.def.drawGlow, item.def, item, alpha, 'drawGlow');
    }
    Particles.draw(ctx, true);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    // 11 overlay
    for (let i = 0; i < total; i++) {
      const item = sorted[i];
      if (item.def.drawOver) call(item.def.drawOver, item.def, item, alpha, 'drawOver');
    }
    if (scene.over) scene.over(ctx, alpha);
    Particles.drawTexts(ctx);
    // 12 post, 13 ui, 14 debug
    Renderer.view();
    Post.draw(ctx);
    if (scene.ui) scene.ui(ctx, alpha);
    if (DEBUG) {
      if (scene.debug) {
        Renderer.view();
        scene.debug(ctx);
      }
    }
  },
  /**
   * How many items the last world frame drew (after culling).
   * @returns {number} the count
   */
  get drawn() {
    return sorted.length;
  },
};
