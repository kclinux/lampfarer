// Post effects (ARCHITECTURE 3.9): full-screen flash, vignette, the red hurt edge, fade and letterbox
// bars. They are drawn in view space as layer 12, over the world and under the UI. Each effect is one set of numbers;
// a new call replaces the running one.
import { VIEW_WIDTH, VIEW_HEIGHT } from '../core/const.js';
import { Options } from '../core/options.js';
import { ctx2d, makeCanvas } from './sprites.js';

let flashColor = '#fff',
  flashAlpha = 0,
  flashTimer = 0,
  flashDuration = 0,
  flashClock = 0,
  flashCount = 0;
let vignetteAlpha = 0,
  vignetteFrom = 0,
  vignetteTo = 0,
  vignetteTimer = 0,
  vignetteDuration = 0;
let hurtTimer = 0;
const HURT_DURATION = 0.45; // seconds of the red edge pulse
const HURT_MAX = 0.6; // its strongest alpha
const FLASH_DURATION = 0.12; // default flash length, seconds
const REDUCED_FLASHES = 3; // with reduced flashes: at most this many a second ...
const REDUCED_ALPHA = 0.25; // ... each at most this strong (ARCHITECTURE 3.9)
const BOX_HEIGHT = 60; // letterbox bar height, px
const VISIBLE = 0.003; // an alpha below this draws nothing
let fadeColor = '#000',
  fadeAlpha = 0,
  fadeFrom = 0,
  fadeTo = 0,
  fadeTimer = 0,
  fadeDuration = 0;
let boxAlpha = 0,
  boxTo = 0,
  boxDuration = 0.5;
/** @type {HTMLCanvasElement | null} */
let vignette = null;
/** @type {HTMLCanvasElement | null} */
let edge = null;

/**
 * Paints a radial edge darkening at half the view size, clear in the middle and `color` at the corners.
 * @param {string} color the CSS color at the edge
 * @returns {HTMLCanvasElement} the stamp, drawn stretched over the view
 */
function edgeSprite(color) {
  const canvas = makeCanvas(VIEW_WIDTH / 2, VIEW_HEIGHT / 2),
    ctx = ctx2d(canvas);
  const gradient = ctx.createRadialGradient(
    canvas.width / 2,
    canvas.height / 2,
    canvas.height * 0.35,
    canvas.width / 2,
    canvas.height / 2,
    canvas.width * 0.62,
  );
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(1, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Post effects. `fading` is true while a timed fade runs. */
export const Post = {
  /** @testSeam */
  fading: false,
  /**
   * A full-screen flash that fades out linearly. With the reduced-flashes option it is capped at 0.25 alpha and three
   * a second; a flash past that is dropped.
   * @param {string} color CSS color
   * @param {number} start starting alpha, 0 to 1
   * @param {number} [duration] seconds, default 0.12
   */
  flash(color, start, duration) {
    let alpha = start;
    if (Options.get('flashes') === 'reduced') {
      if (flashCount >= REDUCED_FLASHES) return;
      alpha = Math.min(start, REDUCED_ALPHA);
    }
    flashCount++;
    flashColor = color;
    flashAlpha = alpha;
    flashTimer = 0;
    flashDuration = duration || FLASH_DURATION;
  },
  /**
   * Eases the dark vignette from its present strength to a.
   * @param {number} target target alpha, 0 to 1
   * @param {number} [duration] seconds; zero or absent sets it at once
   */
  vignette(target, duration) {
    vignetteFrom = vignetteAlpha;
    vignetteTo = target;
    vignetteTimer = 0;
    vignetteDuration = duration || 0;
    if (vignetteDuration <= 0) vignetteAlpha = target;
  },
  /** The red edge pulse when the hero is hit. */
  hurt() {
    hurtTimer = HURT_DURATION;
  },
  /**
   * Fades a cover color from its present alpha to a. Post.fading stays true until a timed fade is done.
   * @param {number} target target alpha: 1 = covered, 0 = clear
   * @param {number} [duration] seconds; zero or absent sets it at once
   * @param {string} [color] CSS color, black by default
   */
  fade(target, duration, color) {
    fadeColor = color || '#000';
    fadeFrom = fadeAlpha;
    fadeTo = target;
    fadeTimer = 0;
    fadeDuration = duration || 0;
    if (fadeDuration <= 0) {
      fadeAlpha = target;
      Post.fading = false;
    } else Post.fading = true;
  },
  /**
   * Slides the cinematic bars (60 px each, top and bottom) in or out.
   * @param {boolean} on true to show them
   * @param {number} [duration] seconds for a full slide, default 0.5
   */
  letterbox(on, duration) {
    boxTo = on ? 1 : 0;
    boxDuration = duration === undefined ? 0.5 : Math.max(duration, 1e-3);
  },
  /** Clears every effect at once, for a room change or the end of a cutscene. */
  reset() {
    flashAlpha = 0;
    flashDuration = 0;
    vignetteAlpha = 0;
    vignetteDuration = 0;
    hurtTimer = 0;
    fadeAlpha = 0;
    fadeDuration = 0;
    Post.fading = false;
    boxAlpha = 0;
    boxTo = 0;
  },
  /**
   * The fade's present alpha.
   * @returns {number} 0 (clear) to 1 (covered)
   * @testSeam
   */
  get fadeAlpha() {
    return fadeAlpha;
  },
  /**
   * Advances every effect and the reduced-flash counter. Called once per step.
   * @param {number} unscaledDt unscaled seconds since the last step
   */
  update(unscaledDt) {
    flashClock += unscaledDt;
    if (flashClock >= 1) {
      flashClock = 0;
      flashCount = 0;
    }
    if (flashDuration > 0) {
      flashTimer += unscaledDt;
      if (flashTimer >= flashDuration) flashDuration = 0;
    }
    if (vignetteDuration > 0) {
      vignetteTimer += unscaledDt;
      const progress = Math.min(1, vignetteTimer / vignetteDuration);
      vignetteAlpha = vignetteFrom + (vignetteTo - vignetteFrom) * progress;
      if (progress >= 1) vignetteDuration = 0;
    }
    if (hurtTimer > 0) hurtTimer = Math.max(0, hurtTimer - unscaledDt);
    if (fadeDuration > 0) {
      fadeTimer += unscaledDt;
      const progress = Math.min(1, fadeTimer / fadeDuration);
      fadeAlpha = fadeFrom + (fadeTo - fadeFrom) * progress;
      if (progress >= 1) {
        fadeDuration = 0;
        Post.fading = false;
      }
    }
    if (boxAlpha !== boxTo) {
      const step = unscaledDt / boxDuration;
      boxAlpha = boxAlpha < boxTo ? Math.min(boxTo, boxAlpha + step) : Math.max(boxTo, boxAlpha - step);
    }
  },
  /**
   * Draws layer 12: vignette, hurt edge, flash, letterbox, then the fade over everything.
   * @param {CanvasRenderingContext2D} ctx the game context, with the view transform set
   */
  draw(ctx) {
    if (vignetteAlpha > VISIBLE) {
      if (!vignette) vignette = edgeSprite('rgba(0,0,0,1)');
      ctx.globalAlpha = vignetteAlpha;
      ctx.drawImage(vignette, 0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    }
    if (hurtTimer > 0) {
      if (!edge) edge = edgeSprite('rgba(200,30,20,1)');
      ctx.globalAlpha = Math.min(HURT_MAX, (hurtTimer / HURT_DURATION) * HURT_MAX);
      ctx.drawImage(edge, 0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    }
    if (flashDuration > 0) {
      ctx.globalAlpha = flashAlpha * (1 - flashTimer / flashDuration);
      ctx.fillStyle = flashColor;
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    }
    if (boxAlpha > VISIBLE) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, VIEW_WIDTH, BOX_HEIGHT * boxAlpha);
      ctx.fillRect(0, VIEW_HEIGHT - BOX_HEIGHT * boxAlpha, VIEW_WIDTH, BOX_HEIGHT * boxAlpha);
    }
    if (fadeAlpha > VISIBLE) {
      ctx.globalAlpha = fadeAlpha;
      ctx.fillStyle = fadeColor;
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    }
    ctx.globalAlpha = 1;
  },
};
