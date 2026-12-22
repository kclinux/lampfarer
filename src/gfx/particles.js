// Particles and weather (ARCHITECTURE 3.8): one pool of MAX_PARTICLES (3000) particles, MAX_FLOAT_TEXT (96)
// floating texts, 32 rings and 32 afterimages. When a pool is full the call is dropped silently. Nothing here
// allocates per call. Weather is ordinary pool particles, emitted across the view at the weather's rate.
// Drawing has a budget of its own (DRAW_BUDGET below): a full pool is not a full frame of drawing.
import { MAX_PARTICLES, MAX_FLOAT_TEXT, VIEW_WIDTH, VIEW_HEIGHT } from '../core/const.js';
import { Registry } from '../core/registry.js';
import { Rng } from '../core/rng.js';
import { Log } from '../core/errors.js';
import { Time } from '../core/clock.js';
import { ctx2d, makeCanvas, Sprites } from './sprites.js';
import { Camera } from './camera.js';
import { Lights } from './lights.js';
import { TextDraw } from './text.js';
import { Palette } from './palette.js';
import { TAU } from '../core/mathx.js';

/**
 * A particle preset or a one-off burst (ARCHITECTURE 3.8). A number field may be a [min, max] range, picked per
 * particle.
 * @typedef {object} FxSpec
 * @property {number | number[]} [count] count per emit
 * @property {number | number[]} [speed] px/s
 * @property {number} [angle] the emission direction, radians; an emit's dir replaces it
 * @property {number} [spread] the emission cone, radians; a whole turn by default
 * @property {number | number[]} [life] seconds
 * @property {number | number[]} [size] px
 * @property {number} [sizeEnd] the size at the end, as a multiple of the start size
 * @property {string | string[]} [color] CSS color; one of a list is picked per particle
 * @property {number} [alpha] alpha at the start
 * @property {number} [alphaEnd] alpha at the end
 * @property {number} [gravity] px/s²
 * @property {number} [drag] 1/s
 * @property {number} [spin] rad/s, random sign
 * @property {string} [shape] 'dot', 'spark', 'ring', 'leaf', 'shard', 'smoke', 'mote', 'flame' or 'star'
 * @property {boolean} [add] drawn additively, in the glow layer
 * @property {boolean} [unscaled] keeps moving during hit-stop
 * @property {{ r: number, color: string, i: number } | null} [light] a short light flash at the emit point
 * @property {string | null} [also] a second preset spawned by the same emit
 */
/** @typedef {import('./text.js').TextStyle} TextStyle */
/** @typedef {import('./sprites.js').Sprite} Sprite */

/**
 * A particle of the pool.
 * @typedef {{ x: number, y: number, vx: number, vy: number, age: number, life: number, size: number, sizeEnd: number,
 *   rotation: number, spin: number, alphaStart: number, alphaEnd: number, gravity: number, drag: number, sprite: number, generation: number,
 *   shape: string, color: string, add: boolean, unscaled: boolean, turn: boolean, weight: number, sequence: number }}
 *   Particle
 */
/** @type {Particle[]} */
const pool = []; // particles, live ones first
for (let i = 0; i < MAX_PARTICLES; i++) {
  pool.push({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    age: 0,
    life: 1,
    size: 2,
    sizeEnd: 0,
    rotation: 0,
    spin: 0,
    alphaStart: 1,
    alphaEnd: 0,
    gravity: 0,
    drag: 0,
    sprite: -1,
    generation: 0,
    shape: '',
    color: '',
    add: false,
    unscaled: false,
    turn: false,
    weight: 1,
    sequence: 0,
  });
}
let liveCount = 0,
  load = 0,
  sequence = 0; // load: the draw cost of the live particles, in points (see DRAW_BUDGET)
/** @type {{ on: boolean, x: number, y: number, vy: number, age: number, text: string, style: TextStyle | null }[]} */
const floats = [];
for (let i = 0; i < MAX_FLOAT_TEXT; i++) floats.push({ on: false, x: 0, y: 0, vy: 0, age: 0, text: '', style: null });
const RINGS = 32,
  AFTERIMAGES = 32;
const EMIT_MARGIN = 120; // px outside the view within which an emit still spawns (further away it is skipped)
const WEATHER_MARGIN = 80; // px: weather particles spawn over the view widened by this
/** @type {{ on: boolean, x: number, y: number, radiusStart: number, radiusEnd: number, age: number, duration: number, color: string, width: number }[]} */
const RING_POOL = [];
for (let i = 0; i < RINGS; i++) {
  RING_POOL.push({ on: false, x: 0, y: 0, radiusStart: 0, radiusEnd: 0, age: 0, duration: 1, color: '#fff', width: 3 });
}
/**
 * @type {{ on: boolean, sprite: Sprite | null, x: number, y: number, rotation: number, age: number, life: number }[]}
 */
const AFTERIMAGE_POOL = [];
for (let i = 0; i < AFTERIMAGES; i++) {
  AFTERIMAGE_POOL.push({ on: false, sprite: null, x: 0, y: 0, rotation: 0, age: 0, life: 0.25 });
}
// Every particle sprite lives on one sheet of 32 px cells, so a layer of particles is drawn from one image.
const CELL = 32,
  SHEET_COLUMNS = 32,
  SHEET_ROWS = 16,
  SHEET_CELLS = SHEET_COLUMNS * SHEET_ROWS;
const shapes = new Map(); // 'shape|color' -> cell index on the sheet
/** @type {HTMLCanvasElement | null} */
let sheet = null;
/** @type {CanvasRenderingContext2D | null} */
let sheetContext = null;
let sheetGeneration = 1;
// The draw budget (ARCHITECTURE 7.3 P4, 3.8). A particle costs 1 point, and up to 4 when it is large: 1 + (largest diameter / 32)^2,
// rounded down. When the live particles cost more than DRAW_BUDGET, each layer draws a steady share of them
// (the same particles from frame to frame), so the cost of drawing stays near the budget however full the pool is.
/** The most points of particles drawn in one frame (ARCHITECTURE 3.8). */
export const DRAW_BUDGET = 1000;
/** @type {Record<string, boolean>} the shapes that turn as they fly */
const TURNING = {
  spark: true,
  leaf: true,
  shard: true,
  star: true,
  flame: false,
  dot: false,
  ring: false,
  smoke: false,
  mote: false,
};
const FALLBACK = Object.freeze({
  count: [4, 6],
  speed: [30, 90],
  life: [0.2, 0.4],
  size: [2, 4],
  color: '#d8d8d8',
  shape: 'dot',
});
/** @type {Record<string, TextStyle>} */
const STYLES = {};
/**
 * A weather (ARCHITECTURE 3.8), as defineWeather registers it: one particle of the fx preset `fx`, emitted `rate` times
 * a second somewhere across the view.
 * @typedef {{ fx: string, rate: number }} WeatherDefinition
 */
/** @type {WeatherDefinition | null} the room's weather (WEATHER_IDS) */
let weather = null;
let weatherCarry = 0;

/**
 * The sheet cell holding a shape in a color, painted on first use. When the sheet is full it is wiped and its
 * generation goes up, so live particles look their cells up again.
 * @param {string} shape a particle shape ('dot', 'spark', 'ring', 'leaf', 'shard', 'star', 'flame', 'smoke', 'mote')
 * @param {string} color CSS color
 * @returns {number} the cell index
 */
function shapeCell(shape, color) {
  const key = shape + '|' + color;
  let cell = shapes.get(key);
  if (cell !== undefined) return cell;
  if (!sheet) {
    sheet = makeCanvas(CELL * SHEET_COLUMNS, CELL * SHEET_ROWS);
    sheetContext = ctx2d(sheet);
  }
  // A new canvas always gives a 2D context, and the sheet's is made with it just above.
  const ctx = /** @type {CanvasRenderingContext2D} */ (sheetContext);
  if (shapes.size >= SHEET_CELLS) {
    shapes.clear();
    sheetGeneration++;
    ctx.clearRect(0, 0, sheet.width, sheet.height);
  }
  cell = shapes.size;
  ctx.save();
  ctx.translate((cell % SHEET_COLUMNS) * CELL, ((cell / SHEET_COLUMNS) | 0) * CELL);
  ctx.beginPath();
  ctx.rect(0, 0, CELL, CELL);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  if (shape === 'spark') {
    ctx.beginPath();
    ctx.moveTo(2, 16);
    ctx.lineTo(16, 13);
    ctx.lineTo(30, 16);
    ctx.lineTo(16, 19);
    ctx.closePath();
    ctx.fill();
  } else if (shape === 'ring') {
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(16, 16, 12, 0, TAU);
    ctx.stroke();
  } else if (shape === 'leaf') {
    ctx.beginPath();
    ctx.ellipse(16, 16, 13, 6, 0, 0, TAU);
    ctx.fill();
  } else if (shape === 'shard') {
    ctx.beginPath();
    ctx.moveTo(4, 26);
    ctx.lineTo(16, 3);
    ctx.lineTo(27, 22);
    ctx.closePath();
    ctx.fill();
  } else if (shape === 'star') {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const radius = i % 2 ? 5 : 14,
        angle = (i * Math.PI) / 4;
      ctx.lineTo(16 + Math.cos(angle) * radius, 16 + Math.sin(angle) * radius);
    }
    ctx.closePath();
    ctx.fill();
  } else if (shape === 'flame') {
    ctx.beginPath();
    ctx.moveTo(16, 2);
    ctx.quadraticCurveTo(28, 18, 16, 30);
    ctx.quadraticCurveTo(4, 18, 16, 2);
    ctx.fill();
  } else if (shape === 'smoke' || shape === 'mote') {
    const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 15);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.globalAlpha = shape === 'smoke' ? 0.7 : 1;
    ctx.fillRect(0, 0, 32, 32);
    ctx.globalCompositeOperation = 'destination-in';
    const alphaGradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 15);
    alphaGradient.addColorStop(0, 'rgba(0,0,0,1)');
    alphaGradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = alphaGradient;
    ctx.fillRect(0, 0, 32, 32);
  } else {
    ctx.beginPath();
    ctx.arc(16, 16, 13, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  shapes.set(key, cell);
  return cell;
}
/**
 * A spec value: a number as it is, or a uniform pick from a [min, max] range (Rng.fx).
 * @param {number | number[]} value the value or range
 * @returns {number} the value
 */
function pick(value) {
  return typeof value === 'number' ? value : value[0] + (value[1] - value[0]) * Rng.fx.next();
}
/**
 * The text color of a floating-text kind.
 * @param {string} kind the kind
 * @returns {string} CSS color
 */
function textColor(kind) {
  const uiPalette = Palette.ui;
  switch (kind) {
    case 'crit':
      return uiPalette.gold;
    case 'heal':
      return uiPalette.good;
    case 'hurt':
      return uiPalette.danger;
    case 'glim':
      return uiPalette.brassLight;
    case 'xp':
      return '#a9d4ff';
    default:
      return uiPalette.parchment;
  }
}
/**
 * The text style of a floating-text kind, made once per kind. Each style object is shared by every text of its kind;
 * drawTexts sets its alpha just before drawing.
 * @param {string} kind 'dmg', 'crit', 'heal', 'xp', 'glim', 'res', 'hurt' or 'info'
 * @returns {TextStyle} the style
 */
function styleOf(kind) {
  let style = STYLES[kind];
  if (style) return style;
  const color = textColor(kind);
  style = STYLES[kind] = {
    size: kind === 'crit' ? 22 : 16,
    color,
    align: 'center',
    baseline: 'middle',
    weight: kind === 'crit' ? 700 : 600,
    outline: 'rgba(20,14,10,0.85)',
    alpha: 1,
  };
  return style;
}
/**
 * Spawns the particles of one spec into the pool, stopping when the pool is full. The sprite of each is made when it
 * is first drawn, so a step never touches a canvas.
 * @param {FxSpec} spec the preset (ARCHITECTURE 3.8)
 * @param {number} x world x, px
 * @param {number} y world y, px
 * @param {number | undefined} dir emission direction, radians; spec.angle when undefined
 * @param {number} scale multiplies speed and size
 * @param {string | string[] | undefined} color overrides spec.color
 * @param {number | undefined} count overrides spec.count
 */
function spawn(spec, x, y, dir, scale, color, count) {
  const spread = spec.spread === undefined ? TAU : spec.spread;
  const baseAngle = dir === undefined ? spec.angle || 0 : dir;
  const total = count === undefined ? Math.round(pick(spec.count || 1)) : count;
  const shape = spec.shape || 'dot';
  for (let i = 0; i < total; i++) {
    if (liveCount >= MAX_PARTICLES) return;
    const part = pool[liveCount++];
    const angle = baseAngle + (Rng.fx.next() - 0.5) * spread,
      speed = pick(spec.speed || 0) * scale;
    part.x = x;
    part.y = y;
    part.vx = Math.cos(angle) * speed;
    part.vy = Math.sin(angle) * speed;
    part.age = 0;
    part.life = Math.max(0.01, pick(spec.life || 0.4));
    part.size = pick(spec.size || 3) * scale;
    part.sizeEnd = spec.sizeEnd === undefined ? 0 : spec.sizeEnd;
    part.rotation = TURNING[shape] ? (spec.spin ? Rng.fx.angle() : angle) : 0;
    part.spin = spec.spin ? spec.spin * Rng.fx.sign() : 0;
    part.alphaStart = spec.alpha === undefined ? 1 : spec.alpha;
    part.alphaEnd = spec.alphaEnd === undefined ? 0 : spec.alphaEnd;
    part.gravity = spec.gravity || 0;
    part.drag = spec.drag || 0;
    const tint = color || spec.color || '#ffffff';
    part.sprite = -1;
    part.shape = shape;
    part.color = typeof tint === 'string' ? tint : tint[Rng.fx.integer(tint.length)];
    // Draw cost in points: 1, and up to 4 when large: 1 + (largest diameter / 32)^2, rounded down.
    const diameter = (part.size * (part.sizeEnd > 1 ? part.sizeEnd : 1)) / 16;
    part.weight = diameter < 1 ? 1 : diameter * diameter >= 3 ? 4 : 1 + ((diameter * diameter) | 0);
    part.sequence = sequence = (sequence + 1) & 15;
    load += part.weight;
    part.add = !!spec.add;
    part.unscaled = !!spec.unscaled;
    part.turn = !!TURNING[shape];
  }
}

/**
 * The spec's short light flash at the emit point, lasting the spec's longest life; none for a spec without `light`.
 * @param {FxSpec} spec the preset
 * @param {number} x world x, px
 * @param {number} y world y, px
 */
function flashOf(spec, x, y) {
  const light = spec.light;
  if (!light) return;
  Lights.flash(
    x,
    y,
    light.r,
    light.color,
    light.i,
    typeof spec.life === 'number' ? spec.life : spec.life ? spec.life[1] : 0.3,
  );
}
// `also: '<preset id>'` (ARCHITECTURE 3.8): the same emit spawns a second preset at the same place, with the same direction and
// scale and with its own count and colors. The use: a painted body (drawn in layer 7, under the darkness, so it
// dims away from a light) names an additive core (`add: true`, layer 9, above the darkness, so the dark does not dim
// it). One level only: the second preset's own `also` is not followed. It costs nothing when drawing.
/**
 * Spawns the preset a spec names in `also`, if any.
 * @param {FxSpec} spec the first preset
 * @param {number} x world x, px
 * @param {number} y world y, px
 * @param {number | undefined} dir emission direction, radians
 * @param {number} scale multiplies speed and size
 */
function also(spec, x, y, dir, scale) {
  if (typeof spec.also !== 'string') return;
  const more = Registry.get('fx', spec.also);
  if (!more) {
    Log.missing('fx', spec.also);
    return;
  }
  spawn(more, x, y, dir, scale, undefined, undefined);
  flashOf(more, x, y);
}
/**
 * Makes sure a particle's sheet cell is painted and current (the sheet may have been wiped since).
 * @param {{ sprite: number, generation: number, shape: string, color: string }} part the particle
 */
function cellOf(part) {
  if (part.sprite < 0 || part.generation !== sheetGeneration) {
    part.sprite = shapeCell(part.shape, part.color);
    part.generation = sheetGeneration;
  }
}
/** The particle system. Positions are world pixels. */
export const Particles = {
  /**
   * Emits a preset. Skipped when the point is more than 120 px outside the view. An unknown id logs once and emits a
   * plain gray puff instead.
   * @param {string} id the preset id
   * @param {number} x world x
   * @param {number} y world y
   * @param {{ dir?: number, scale?: number, color?: string | string[], count?: number }} [options] direction (radians),
   *   scale of speed and size, color override and count override
   */
  emit(id, x, y, options) {
    if (!Camera.inView(x, y, EMIT_MARGIN)) return;
    let spec = Registry.get('fx', id);
    if (!spec) {
      Log.missing('fx', id);
      spec = FALLBACK;
    }
    const dir = options ? options.dir : undefined,
      scale = options && options.scale !== undefined ? options.scale : 1;
    spawn(spec, x, y, dir, scale, options ? options.color : undefined, options ? options.count : undefined);
    flashOf(spec, x, y);
    also(spec, x, y, dir, scale);
  },
  /**
   * Emits a one-off spec that is not a registered preset. The spec must be a module-level constant (no allocation per
   * call). Its `light` is not flashed.
   * @param {number} x world x
   * @param {number} y world y
   * @param {FxSpec} spec the spec (ARCHITECTURE 3.8)
   * @testSeam
   */
  burst(x, y, spec) {
    if (Camera.inView(x, y, EMIT_MARGIN)) {
      spawn(spec, x, y, undefined, 1, undefined, undefined);
      also(spec, x, y, undefined, 1);
    }
  },
  /**
   * A floating text that rises and fades over 0.9 s, jittered a little sideways.
   * @param {number} x world x
   * @param {number} y world y
   * @param {unknown} text the text (converted with String)
   * @param {string} [kind] 'dmg', 'crit', 'heal', 'xp', 'glim', 'res', 'hurt' or 'info' (default): sets color and size
   */
  text(x, y, text, kind) {
    for (let i = 0; i < floats.length; i++) {
      const label = floats[i];
      if (!label.on) {
        label.on = true;
        label.x = x + (Rng.fx.next() - 0.5) * 14;
        label.y = y;
        label.vy = -46;
        label.age = 0;
        label.text = String(text);
        label.style = styleOf(kind || 'info');
        return;
      }
    }
  },
  /**
   * An expanding ring, for shockwaves. Drawn additively.
   * @param {number} x world x
   * @param {number} y world y
   * @param {number} startRadius start radius
   * @param {number} endRadius end radius
   * @param {number} duration seconds
   * @param {string} [color] CSS color, white by default
   * @param {number} [width] line width at the start, px, default 3; it thins to half
   */
  ring(x, y, startRadius, endRadius, duration, color, width) {
    for (let i = 0; i < RING_POOL.length; i++) {
      const ring = RING_POOL[i];
      if (!ring.on) {
        ring.on = true;
        ring.x = x;
        ring.y = y;
        ring.radiusStart = startRadius;
        ring.radiusEnd = endRadius;
        ring.age = 0;
        ring.duration = Math.max(duration, 0.01);
        ring.color = color || '#fff';
        ring.width = width === undefined ? 3 : width;
        return;
      }
    }
  },
  /**
   * A fading copy of a sprite, for the dash trail.
   * @param {Sprite} sprite the sprite (Sprites.get)
   * @param {number} x world x
   * @param {number} y world y
   * @param {number} [rotation] rotation, radians
   * @param {unknown} [color] when truthy, the copy is the sprite's white silhouette (Sprites.flash)
   * @param {number} [life] seconds, default 0.25
   */
  afterimage(sprite, x, y, rotation, color, life) {
    for (let i = 0; i < AFTERIMAGE_POOL.length; i++) {
      const ghost = AFTERIMAGE_POOL[i];
      if (!ghost.on) {
        ghost.on = true;
        ghost.sprite = color ? Sprites.flash(sprite) : sprite;
        ghost.x = x;
        ghost.y = y;
        ghost.rotation = rotation || 0;
        ghost.age = 0;
        ghost.life = life === undefined ? 0.25 : life;
        return;
      }
    }
  },
  /**
   * Sets the room's weather. An unknown id logs once and leaves no weather.
   * @param {string | null} [id] a weather id (WEATHER_IDS), or 'none' or nothing for none
   */
  setWeather(id) {
    weather = null;
    weatherCarry = 0;
    if (!id || id === 'none') return;
    const definition = Registry.get('weather', id);
    if (!definition) {
      Log.missing('weather', id);
      return;
    }
    weather = definition;
  },
  /** Empties every pool, for a room change. The weather stays. */
  clear() {
    liveCount = 0;
    load = 0;
    for (let i = 0; i < floats.length; i++) floats[i].on = false;
    for (let i = 0; i < RING_POOL.length; i++) RING_POOL[i].on = false;
    for (let i = 0; i < AFTERIMAGE_POOL.length; i++) AFTERIMAGE_POOL[i].on = false;
  },
  /**
   * The number of live particles.
   * @returns {number} 0 to MAX_PARTICLES
   */
  get count() {
    return liveCount;
  },
  /**
   * The draw cost of the live particles, in points; above DRAW_BUDGET only a share is drawn.
   * @returns {number} the cost
   */
  get load() {
    return load;
  },
  /**
   * Advances every pool and emits weather, once per play step. World particles use Time.dt (0 during hit-stop);
   * `unscaled` ones, texts, rings and afterimages use Time.unscaledDt.
   */
  update() {
    const dt = Time.stopped ? 0 : Time.dt,
      unscaledDt = Time.unscaledDt;
    if (weather && weather.fx) {
      weatherCarry += (weather.rate || 0) * unscaledDt;
      const spec = Registry.get('fx', weather.fx);
      while (weatherCarry >= 1) {
        weatherCarry -= 1;
        if (spec) {
          spawn(
            spec,
            Camera.x + (Rng.fx.next() - 0.5) * (VIEW_WIDTH + WEATHER_MARGIN),
            Camera.y + (Rng.fx.next() - 0.5) * (VIEW_HEIGHT + WEATHER_MARGIN),
            undefined,
            1,
            undefined,
            1,
          );
        }
      }
    }
    let slot = 0;
    while (slot < liveCount) {
      const part = pool[slot],
        step = part.unscaled ? unscaledDt : dt;
      part.age += step;
      if (part.age >= part.life) {
        load -= part.weight;
        liveCount--;
        pool[slot] = pool[liveCount];
        pool[liveCount] = part;
        continue;
      }
      if (step > 0) {
        if (part.drag) {
          const damping = Math.max(0, 1 - part.drag * step);
          part.vx *= damping;
          part.vy *= damping;
        }
        part.vy += part.gravity * step;
        part.x += part.vx * step;
        part.y += part.vy * step;
        part.rotation += part.spin * step;
      }
      slot++;
    }
    for (let idx = 0; idx < floats.length; idx++) {
      const label = floats[idx];
      if (label.on) {
        label.age += unscaledDt;
        label.y += label.vy * unscaledDt;
        label.vy *= 0.94;
        if (label.age > 0.9) label.on = false;
      }
    }
    for (let idx = 0; idx < RING_POOL.length; idx++) {
      const ring = RING_POOL[idx];
      if (ring.on) {
        ring.age += unscaledDt;
        if (ring.age >= ring.duration) ring.on = false;
      }
    }
    for (let idx = 0; idx < AFTERIMAGE_POOL.length; idx++) {
      const ghost = AFTERIMAGE_POOL[idx];
      if (ghost.on) {
        ghost.age += unscaledDt;
        if (ghost.age >= ghost.life) ghost.on = false;
      }
    }
  },
  // Cheap per particle (ARCHITECTURE 3.8): no save or restore; every sprite comes from one sheet; particles that do not turn are
  // drawn first, with nothing set but the alpha when it changes; those that turn follow, each with one setTransform
  // built from the layer's transform, which is read once and put back once. Draw order inside a layer carries no
  // meaning (the pool reorders itself). Over the draw budget, a steady sixteenth-step share is drawn.
  /**
   * Draws the particles of one layer, and the rings (layer 9) or the afterimages (layer 7).
   * @param {CanvasRenderingContext2D} ctx the context, with the world transform and the layer's blend mode set
   * @param {boolean} add true for layer 9 (additive), false for layer 7
   */
  draw(ctx, add) {
    const keep = load <= DRAW_BUDGET ? 16 : Math.max(1, ((16 * DRAW_BUDGET) / load) | 0);
    let turning = 0,
      alpha = -1;
    for (let i = 0; i < liveCount; i++) {
      const part = pool[i];
      if (part.add !== add || part.sequence >= keep) continue;
      if (part.turn) {
        turning++;
        continue;
      }
      const progress = part.age / part.life,
        radius = part.size * (1 + (part.sizeEnd - 1) * progress);
      if (radius <= 0.05) continue;
      const partAlpha = part.alphaStart + (part.alphaEnd - part.alphaStart) * progress;
      if (partAlpha <= 0.004) continue;
      if (partAlpha !== alpha) ctx.globalAlpha = alpha = partAlpha;
      cellOf(part);
      ctx.drawImage(
        /** @type {HTMLCanvasElement} */ (sheet), // cellOf() made it
        (part.sprite % SHEET_COLUMNS) * CELL,
        ((part.sprite / SHEET_COLUMNS) | 0) * CELL,
        CELL,
        CELL,
        part.x - radius,
        part.y - radius,
        radius * 2,
        radius * 2,
      );
    }
    if (turning > 0) {
      const base = ctx.getTransform(),
        matrixA = base.a,
        matrixB = base.b,
        matrixC = base.c,
        matrixD = base.d,
        matrixE = base.e,
        matrixF = base.f;
      for (let i = 0; i < liveCount; i++) {
        const part = pool[i];
        if (!part.turn || part.add !== add || part.sequence >= keep) continue;
        const progress = part.age / part.life,
          radius = part.size * (1 + (part.sizeEnd - 1) * progress);
        if (radius <= 0.05) continue;
        const partAlpha = part.alphaStart + (part.alphaEnd - part.alphaStart) * progress;
        if (partAlpha <= 0.004) continue;
        if (partAlpha !== alpha) ctx.globalAlpha = alpha = partAlpha;
        cellOf(part);
        const cos = Math.cos(part.rotation),
          sin = Math.sin(part.rotation);
        ctx.setTransform(
          matrixA * cos + matrixC * sin,
          matrixB * cos + matrixD * sin,
          matrixC * cos - matrixA * sin,
          matrixD * cos - matrixB * sin,
          matrixA * part.x + matrixC * part.y + matrixE,
          matrixB * part.x + matrixD * part.y + matrixF,
        );
        ctx.drawImage(
          /** @type {HTMLCanvasElement} */ (sheet), // cellOf() made it
          (part.sprite % SHEET_COLUMNS) * CELL,
          ((part.sprite / SHEET_COLUMNS) | 0) * CELL,
          CELL,
          CELL,
          -radius,
          -radius,
          radius * 2,
          radius * 2,
        );
      }
      ctx.setTransform(matrixA, matrixB, matrixC, matrixD, matrixE, matrixF);
    }
    if (add) {
      for (let idx = 0; idx < RING_POOL.length; idx++) {
        const ring = RING_POOL[idx];
        if (!ring.on) continue;
        const progress = ring.age / ring.duration;
        ctx.globalAlpha = 1 - progress;
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = ring.width * (1 - progress * 0.5);
        ctx.beginPath();
        ctx.arc(
          ring.x,
          ring.y,
          ring.radiusStart + (ring.radiusEnd - ring.radiusStart) * (1 - (1 - progress) * (1 - progress)),
          0,
          TAU,
        );
        ctx.stroke();
      }
    } else {
      for (let idx = 0; idx < AFTERIMAGE_POOL.length; idx++) {
        const ghost = AFTERIMAGE_POOL[idx];
        if (ghost.on && ghost.sprite) {
          Sprites.drawTransformed(
            ctx,
            ghost.sprite,
            ghost.x,
            ghost.y,
            ghost.rotation,
            1,
            1,
            0.45 * (1 - ghost.age / ghost.life),
          );
        }
      }
    }
    ctx.globalAlpha = 1;
  },
  /**
   * Draws the floating texts, in layer 11.
   * @param {CanvasRenderingContext2D} ctx the context, with the world transform set
   */
  drawTexts(ctx) {
    for (let idx = 0; idx < floats.length; idx++) {
      const label = floats[idx];
      if (!label.on || !label.style) continue;
      label.style.alpha = label.age > 0.6 ? Math.max(0, 1 - (label.age - 0.6) / 0.3) : 1;
      TextDraw.draw(ctx, label.text, label.x, label.y, label.style);
    }
  },
};
