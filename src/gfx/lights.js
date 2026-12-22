// Lights (ARCHITECTURE 3.9). Room darkness is a mask at one quarter of the logical size (ARCHITECTURE 7.3, P6) with
// light holes. At most MAX_LIGHTS (64) lights per frame; when there are more, the ones nearest the camera win. No
// shadows are cast. Every record is pooled: nothing here allocates per frame.
import { VIEW_WIDTH, VIEW_HEIGHT, MAX_LIGHTS } from '../core/const.js';
import { ctx2d, makeCanvas, Sprites } from './sprites.js';
import { Camera } from './camera.js';

const persistent = new Map(); // id -> { x, y, r, color, i }
let nextId = 1;
const FLASH_POOL = 32; // short flashes alive at once; a flash beyond it is dropped
const DEFAULT_COLOR = '#ffd9a0'; // warm lamplight
/** @type {{ x: number, y: number, r: number, color: string, i: number, elapsed: number, duration: number, on: boolean }[]} */
const flashes = []; // pooled
for (let idx = 0; idx < FLASH_POOL; idx++) {
  flashes.push({ x: 0, y: 0, r: 0, color: '#fff', i: 1, elapsed: 0, duration: 1, on: false });
}
/** @type {{ x: number, y: number, r: number, color: string, i: number, distance: number }[]} */
const frame = []; // this frame's lights: reused records
for (let idx = 0; idx < MAX_LIGHTS; idx++) frame.push({ x: 0, y: 0, r: 0, color: '#fff', i: 1, distance: 0 });
let count = 0,
  time = 0;
/** @type {HTMLCanvasElement | null} */
let mask = null;
/** @type {CanvasRenderingContext2D | null} */
let maskCtx = null;
/** @type {{ canvas: HTMLCanvasElement } | null} */
let hole = null;
const viewPos = { x: 0, y: 0 };

/**
 * Adds one light to this frame's list. When the list is full the light replaces the one farthest from the camera, if
 * that one is farther than it; a light outside the view (widened by its reach) is skipped.
 * @param {number} x world x, px
 * @param {number} y world y, px
 * @param {number} reach reach, px
 * @param {string | undefined} color CSS color of the bloom; warm lamplight when absent
 * @param {number} intensity intensity, 0 to 1 (more is allowed and saturates the hole)
 */
function push(x, y, reach, color, intensity) {
  if (!(reach > 0) || !(intensity > 0)) return;
  if (!Camera.inView(x, y, reach)) return;
  const dx = x - Camera.sx,
    dy = y - Camera.sy,
    distance = dx * dx + dy * dy;
  let slot;
  if (count < MAX_LIGHTS) slot = count++;
  else {
    let far = -1,
      farDistance = distance;
    for (let idx = 0; idx < MAX_LIGHTS; idx++) {
      if (frame[idx].distance > farDistance) {
        farDistance = frame[idx].distance;
        far = idx;
      }
    }
    slot = far;
  }
  if (slot < 0) return;
  const light = frame[slot];
  light.x = x;
  light.y = y;
  light.r = reach;
  light.color = color || DEFAULT_COLOR;
  light.i = intensity;
  light.distance = distance;
}

// The hole a light cuts in the darkness. A light's r is its reach: the dark is fully lifted out to 0.45 r, half lifted at
// 0.75 r and back at r. (The glow sprite falls off much faster and is kept for bloom; see ARCHITECTURE 3.7.)
/**
 * Paints the hole stamp once (64 x 64 px, scaled when drawn).
 * @returns {{ canvas: HTMLCanvasElement }} the stamp
 */
function makeHole() {
  const canvas = makeCanvas(64, 64),
    ctx = ctx2d(canvas);
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.75, 'rgba(255,255,255,0.5)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return { canvas };
}

/**
 * Room lighting: persistent lights, short pooled flashes, the per-frame list built from them and from the `light`
 * fields of entities and objects, and the two draw passes (darkness mask, layer 8; additive bloom, layer 9).
 */
export const Lights = {
  /**
   * Adds a persistent light. Prefer the `light` field of an entity or object, which follows it for free.
   * @param {number} x world x, px
   * @param {number} y world y, px
   * @param {number} reach reach, px: the dark is fully lifted out to 0.45 r, half at 0.75 r, back at r
   * @param {string} [color] CSS color of the bloom (warm lamplight by default)
   * @param {number} [intensity] intensity, default 1
   * @returns {number} the light's id, for set and remove
   */
  add(x, y, reach, color, intensity) {
    const id = nextId++;
    persistent.set(id, { x, y, r: reach, color: color || DEFAULT_COLOR, i: intensity === undefined ? 1 : intensity });
    return id;
  },
  /**
   * Moves a persistent light and optionally changes its reach and intensity. An unknown id is ignored.
   * @param {number} id from add
   * @param {number} x world x, px
   * @param {number} y world y, px
   * @param {number} [reach] new reach, px; unchanged when absent
   * @param {number} [intensity] new intensity; unchanged when absent
   * @testSeam
   */
  set(id, x, y, reach, intensity) {
    const light = persistent.get(id);
    if (light) {
      light.x = x;
      light.y = y;
      if (reach !== undefined) light.r = reach;
      if (intensity !== undefined) light.i = intensity;
    }
  },
  /**
   * Removes a persistent light. An unknown id is ignored.
   * @param {number} id from add
   */
  remove(id) {
    persistent.delete(id);
  },
  /**
   * A short light that fades out linearly: a muzzle, an impact, an explosion. Pooled; dropped when the pool is full.
   * @param {number} x world x, px
   * @param {number} y world y, px
   * @param {number} reach reach, px
   * @param {string} [color] CSS color (white by default)
   * @param {number} [intensity] starting intensity, default 1
   * @param {number} [duration] seconds, default 0.15
   */
  flash(x, y, reach, color, intensity, duration) {
    for (let idx = 0; idx < flashes.length; idx++) {
      const flash = flashes[idx];
      if (!flash.on) {
        flash.x = x;
        flash.y = y;
        flash.r = reach;
        flash.color = color || '#fff';
        flash.i = intensity === undefined ? 1 : intensity;
        flash.elapsed = 0;
        flash.duration = duration || 0.15;
        flash.on = true;
        return;
      }
    }
  },
  /**
   * Advances the flicker clock and the flashes. Called once per step by the play loop.
   * @param {number} unscaledDt unscaled seconds since the last step
   */
  update(unscaledDt) {
    time += unscaledDt;
    for (let idx = 0; idx < flashes.length; idx++) {
      const flash = flashes[idx];
      if (flash.on) {
        flash.elapsed += unscaledDt;
        if (flash.elapsed >= flash.duration) flash.on = false;
      }
    }
  },
  /** Removes every light and flash, for a room change. */
  clear() {
    persistent.clear();
    for (let idx = 0; idx < flashes.length; idx++) flashes[idx].on = false;
    count = 0;
  },
  /** Starts a new frame's list of lights. The renderer calls it before item and collect. */
  begin() {
    count = 0;
  },
  /**
   * Adds the light of an entity or object for this frame. flicker makes the reach waver by up to that fraction.
   * @param {number} x world x, px
   * @param {number} y world y, px
   * @param {{ r: number, color?: string, i?: number, flicker?: number }} light the `light` field
   */
  item(x, y, light) {
    const flicker = light.flicker
      ? 1 + light.flicker * 0.5 * (Math.sin(time * 13 + x * 0.37) + Math.sin(time * 7.3 + y * 0.21)) * 0.5
      : 1;
    push(x, y, light.r * flicker, light.color, light.i === undefined ? 1 : light.i);
  },
  /** Adds this frame's persistent lights and live flashes to the list, after the items. */
  collect() {
    for (const light of persistent.values()) push(light.x, light.y, light.r, light.color, light.i);
    for (let idx = 0; idx < flashes.length; idx++) {
      const flash = flashes[idx];
      if (flash.on) push(flash.x, flash.y, flash.r, flash.color, flash.i * (1 - flash.elapsed / flash.duration));
    }
  },
  /**
   * The number of lights in this frame's list.
   * @returns {number} 0 to MAX_LIGHTS
   */
  get count() {
    return count;
  },
  /**
   * Draws layer 8, the darkness mask with a hole for each light, in view space.
   * @param {CanvasRenderingContext2D} ctx the game context, with the view transform set
   * @param {number} dark the room's darkness, 0 (none) to 0.95 (capped)
   */
  drawMask(ctx, dark) {
    if (!(dark > 0.01)) return;
    if (!mask || !maskCtx || !hole) {
      mask = makeCanvas(VIEW_WIDTH / 4, VIEW_HEIGHT / 4);
      maskCtx = ctx2d(mask);
      hole = makeHole();
    }
    maskCtx.globalCompositeOperation = 'source-over';
    maskCtx.clearRect(0, 0, mask.width, mask.height);
    maskCtx.globalAlpha = Math.min(0.95, dark);
    maskCtx.fillStyle = '#05060c';
    maskCtx.fillRect(0, 0, mask.width, mask.height);
    maskCtx.globalCompositeOperation = 'destination-out';
    for (let idx = 0; idx < count; idx++) {
      const light = frame[idx];
      Camera.worldToView(light.x, light.y, viewPos);
      const radius = (light.r * Camera.zoom) / 4;
      maskCtx.globalAlpha = Math.min(1, light.i);
      maskCtx.drawImage(hole.canvas, viewPos.x / 4 - radius, viewPos.y / 4 - radius, radius * 2, radius * 2);
    }
    maskCtx.globalAlpha = 1;
    ctx.drawImage(mask, 0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  },
  /**
   * Draws layer 9, a faint colored bloom for each light (additive, world space). Darker rooms bloom more.
   * @param {CanvasRenderingContext2D} ctx the game context, with the world transform and additive blending set
   * @param {number} [dark] the room's darkness, 0 to 1
   */
  drawGlow(ctx, dark) {
    const strength = 0.1 + 0.25 * (dark || 0);
    for (let idx = 0; idx < count; idx++) {
      const light = frame[idx],
        sprite = Sprites.glow(light.color),
        radius = light.r * 0.9;
      ctx.globalAlpha = Math.min(1, strength * light.i);
      ctx.drawImage(sprite.canvas, light.x - radius, light.y - radius, radius * 2, radius * 2);
    }
    ctx.globalAlpha = 1;
  },
};
