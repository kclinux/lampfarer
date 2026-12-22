// Sprites (ARCHITECTURE 3.7). A sprite is painted once per distinct args into a canvas at render scale and cached,
// under a pixel budget, least recently used out. makeCanvas here is the only way the game creates a canvas.
import { Registry } from '../core/registry.js';
import { Rng } from '../core/rng.js';
import { Log, messageOf } from '../core/errors.js';

/**
 * @typedef {object} Sprite A painted sprite.
 * @property {HTMLCanvasElement} canvas the bitmap, at render scale
 * @property {number} width logical width, px
 * @property {number} height logical height, px
 * @property {number} anchorX anchor x inside the sprite, logical px
 * @property {number} anchorY anchor y inside the sprite, logical px
 * @property {number} used the frame it was last asked for (for eviction)
 * @property {boolean} dead true once evicted or cleared; holders must ask again
 * @property {string} key the sprite's registry key
 */
/** @typedef {Readonly<Record<string, number | string>>} SpriteArgs a sprite's args: a small flat object of numbers and strings */
/**
 * @typedef {ReturnType<typeof import('../core/rng.js').makeRng>} RandomGenerator the random generator a painter is
 *   handed
 */
/**
 * A sprite's painter (ARCHITECTURE 3.7).
 * @template {SpriteArgs} [A=SpriteArgs] the args the painter reads
 * @typedef {{ width: number, height: number, anchorX?: number, anchorY?: number,
 *   paint: (ctx: CanvasRenderingContext2D, width: number, height: number, args: A, rng: RandomGenerator) => void }}
 *   SpriteDefinition
 */

/**
 * Creates a canvas. The only way to create one (ARCHITECTURE 3.7), so every canvas is a plain DOM canvas.
 * @param {number} width width, rounded up to a whole pixel, at least 1
 * @param {number} height height, rounded up to a whole pixel, at least 1
 * @returns {HTMLCanvasElement} the canvas
 */
export function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}

/**
 * The 2D context of a canvas from makeCanvas. A canvas gives a 2D context unless it has already given another kind,
 * and the game asks its canvases for no other kind.
 * @param {HTMLCanvasElement} canvas the canvas
 * @param {{ alpha?: boolean, willReadFrequently?: boolean }} [options] context options
 * @returns {CanvasRenderingContext2D} the context
 */
export function ctx2d(canvas, options) {
  return /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', options));
}

const BUDGET = 48e6; // pixels at render scale (ARCHITECTURE 7.3, P7)
let scale = 1,
  pixelCount = 0,
  tick = 0;
/** @type {Map<string, Sprite>} */
const cache = new Map(); // 'key|args' -> sprite
/** @type {WeakMap<SpriteArgs, Map<string, Sprite>>} */
const byObject = new WeakMap(); // args object -> Map(key -> sprite), so a constant args object costs no string
const flashes = new WeakMap();
const glows = new Map();
const NO_ARGUMENTS = Object.freeze({});
const EVICT_TO = 0.8; // eviction stops once the cache is under this share of BUDGET
const GLOW = 64; // glow stamp size, px
const GLOW_CAP = 64; // glow colors kept before that cache is emptied
/** @type {Sprite | null} */
let fallback = null;

/**
 * The cache key of a sprite for an args object: its key, then each arg's name and value, in the args' own order. Two
 * args objects with the same names in another order are two sprites, each painted from its own seed (seedOf), so a
 * sprite never depends on which of them was asked for first.
 * @param {string} key the sprite key
 * @param {SpriteArgs} args flat args (numbers and strings)
 * @returns {string} the cache key
 */
function argsKey(key, args) {
  let joined = key;
  for (const name of Object.keys(args)) joined += '|' + name + '=' + args[name];
  return joined;
}
/**
 * The seed of a sprite's random details: its key, then the values of its args in the args' own order. The names are
 * left out, so renaming an argument, with the same values in the same order, keeps the art. A sprite painted without
 * args is seeded by its key alone.
 * @param {string} key the sprite key
 * @param {SpriteArgs} args flat args (numbers and strings)
 * @returns {string} the seed, read by Rng.generator
 */
function seedOf(key, args) {
  let joined = key;
  for (const name of Object.keys(args)) joined += '|' + args[name];
  return joined;
}
/** Over budget: drops the least recently used sprites until the cache is under EVICT_TO of the budget. */
function evict() {
  if (pixelCount <= BUDGET) return;
  const all = [...cache.entries()].sort((left, right) => left[1].used - right[1].used);
  for (const [key, sprite] of all) {
    if (pixelCount <= BUDGET * EVICT_TO) break;
    cache.delete(key);
    pixelCount -= sprite.canvas.width * sprite.canvas.height;
    sprite.dead = true;
  }
}
/**
 * Paints one sprite at render scale. A paint that throws is logged; the sprite stays as far as it was painted.
 * @param {string} key the sprite key
 * @param {SpriteDefinition} definition the sprite definition
 * @param {SpriteArgs} args the args handed to paint, with an rng seeded from their values (seedOf)
 * @returns {Sprite} the sprite
 */
function build(key, definition, args) {
  const width = definition.width,
    height = definition.height;
  const canvas = makeCanvas(width * scale, height * scale);
  const ctx = ctx2d(canvas);
  ctx.scale(scale, scale);
  try {
    definition.paint(ctx, width, height, args, Rng.generator(seedOf(key, args)));
  } catch (error) {
    Log.error('sprite "' + key + '" paint failed: ' + messageOf(error), error);
  }
  pixelCount += canvas.width * canvas.height;
  return {
    canvas,
    width,
    height,
    anchorX: definition.anchorX === undefined ? width / 2 : definition.anchorX,
    anchorY: definition.anchorY === undefined ? height / 2 : definition.anchorY,
    used: tick,
    dead: false,
    key,
  };
}
/**
 * The magenta square drawn for a sprite key that is not registered, so a missing sprite is obvious but harmless.
 * @returns {Sprite} the stand-in sprite
 */
function plain() {
  if (fallback && !fallback.dead) return fallback;
  fallback = build(
    '(missing)',
    {
      width: 24,
      height: 24,
      paint(ctx) {
        ctx.fillStyle = '#b0408f';
        ctx.fillRect(2, 2, 20, 20);
        ctx.strokeStyle = '#3a1630';
        ctx.lineWidth = 2;
        ctx.strokeRect(2, 2, 20, 20);
      },
    },
    NO_ARGUMENTS,
  );
  return fallback;
}

/** The sprite cache. */
export const Sprites = {
  /**
   * Whether a sprite key is registered in this build.
   * @param {string} key the sprite key
   * @returns {boolean} true when registered
   */
  has(key) {
    return Registry.has('sprite', key);
  },
  /**
   * The sprite for a key and args, painted on first use. Pass the same args object each time where possible: a known
   * object is found without building a string key. An unregistered key logs once and returns a stand-in.
   * @param {string} key the sprite key
   * @param {SpriteArgs} [args] a small flat object of numbers and strings, e.g. { frame: 2, cloak: 3 }
   * @returns {Sprite} the sprite
   */
  get(key, args) {
    const given = args || NO_ARGUMENTS;
    let byKey = byObject.get(given);
    if (byKey) {
      const cached = byKey.get(key);
      if (cached && !cached.dead) {
        cached.used = tick;
        return cached;
      }
    }
    const definition = Registry.get('sprite', key);
    if (!definition) {
      Log.missing('sprite', key);
      return plain();
    }
    const cacheKey = argsKey(key, given);
    let sprite = cache.get(cacheKey);
    if (!sprite) {
      sprite = build(key, definition, given);
      cache.set(cacheKey, sprite);
      evict();
    }
    sprite.used = tick;
    if (!byKey) {
      byKey = new Map();
      byObject.set(given, byKey);
    }
    byKey.set(key, sprite);
    return sprite;
  },
  /**
   * Draws a sprite with its anchor at x, y.
   * @param {CanvasRenderingContext2D} ctx the context
   * @param {Sprite} sprite the sprite
   * @param {number} x anchor x, px
   * @param {number} y anchor y, px
   */
  draw(ctx, sprite, x, y) {
    ctx.drawImage(sprite.canvas, x - sprite.anchorX, y - sprite.anchorY, sprite.width, sprite.height);
  },
  /**
   * Draws a sprite rotated, scaled about its anchor and faded.
   * @param {CanvasRenderingContext2D} ctx the context
   * @param {Sprite} sprite the sprite
   * @param {number} x anchor x, px
   * @param {number} y anchor y, px
   * @param {number} [rotation] rotation, radians
   * @param {number} [scaleX] x scale, default 1
   * @param {number} [scaleY] y scale, default scaleX
   * @param {number} [alpha] multiplies the context's alpha, default 1
   */
  drawTransformed(ctx, sprite, x, y, rotation, scaleX, scaleY, alpha) {
    const opacity = alpha === undefined ? 1 : alpha;
    if (opacity <= 0) return;
    const factorX = scaleX === undefined ? 1 : scaleX,
      factorY = scaleY === undefined ? factorX : scaleY;
    const baseAlpha = ctx.globalAlpha;
    ctx.globalAlpha = baseAlpha * opacity;
    if (!rotation && factorX === 1 && factorY === 1) {
      ctx.drawImage(sprite.canvas, x - sprite.anchorX, y - sprite.anchorY, sprite.width, sprite.height);
    } else {
      ctx.save();
      ctx.translate(x, y);
      if (rotation) ctx.rotate(rotation);
      ctx.scale(factorX, factorY);
      ctx.drawImage(sprite.canvas, -sprite.anchorX, -sprite.anchorY, sprite.width, sprite.height);
      ctx.restore();
    }
    ctx.globalAlpha = baseAlpha;
  },
  /**
   * A white silhouette of a sprite, for hit flashes. Cached per sprite.
   * @param {Sprite} sprite the sprite
   * @returns {Sprite} the silhouette
   */
  flash(sprite) {
    let white = flashes.get(sprite);
    if (white) return white;
    const canvas = makeCanvas(sprite.canvas.width, sprite.canvas.height),
      ctx = ctx2d(canvas);
    ctx.drawImage(sprite.canvas, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    white = {
      canvas,
      width: sprite.width,
      height: sprite.height,
      anchorX: sprite.anchorX,
      anchorY: sprite.anchorY,
      used: tick,
      dead: false,
      key: sprite.key,
    };
    flashes.set(sprite, white);
    return white;
  },
  /**
   * A soft radial glow of one color, 64 px, for bloom: its strength is half at a quarter of its radius and about a
   * tenth at 60%, so the radius is the outer edge of the halo (ARCHITECTURE 3.9). Scale it with drawTransformed.
   * Cached.
   * @param {string} color CSS color
   * @returns {Sprite} the glow stamp
   */
  glow(color) {
    let stamp = glows.get(color);
    if (stamp) return stamp;
    if (glows.size > GLOW_CAP) glows.clear();
    const canvas = makeCanvas(GLOW, GLOW),
      ctx = ctx2d(canvas);
    const gradient = ctx.createRadialGradient(GLOW / 2, GLOW / 2, 0, GLOW / 2, GLOW / 2, GLOW / 2);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, GLOW, GLOW);
    // fade the color itself toward the edge
    ctx.globalCompositeOperation = 'destination-in';
    const alphaGradient = ctx.createRadialGradient(GLOW / 2, GLOW / 2, 0, GLOW / 2, GLOW / 2, GLOW / 2);
    alphaGradient.addColorStop(0, 'rgba(0,0,0,1)');
    alphaGradient.addColorStop(0.4, 'rgba(0,0,0,0.5)');
    alphaGradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = alphaGradient;
    ctx.fillRect(0, 0, GLOW, GLOW);
    stamp = {
      canvas,
      width: GLOW,
      height: GLOW,
      anchorX: GLOW / 2,
      anchorY: GLOW / 2,
      used: tick,
      dead: false,
      key: 'glow',
    };
    glows.set(color, stamp);
    return stamp;
  },
  /**
   * The render scale sprites are painted at.
   * @returns {number} 1, 1.5 or 2
   */
  get scale() {
    return scale;
  },
  /**
   * Sets the render scale. A change empties the cache, so every sprite is painted again at the new scale.
   * @param {number} newScale the render scale
   */
  setScale(newScale) {
    if (newScale === scale) return;
    scale = newScale;
    Sprites.clear();
  },
  /** Empties the cache; every sprite handed out so far is marked dead. */
  clear() {
    for (const sprite of cache.values()) sprite.dead = true;
    cache.clear();
    pixelCount = 0;
    fallback = null;
  },
  /** Marks the start of a frame, for least-recently-used eviction. */
  frame() {
    tick++;
  },
  /**
   * The cache's size in pixels at render scale (`__LF.timings().spritePixels`).
   * @returns {number} the pixel count
   */
  get pixels() {
    return pixelCount;
  },
};
