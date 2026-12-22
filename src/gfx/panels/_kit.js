// Panel painting kit. A private helper: the content index skips files that start with '_'.
// Every cutscene panel is painted with these, so the 14 paintings share one hand:
//   - land and sky are loose: gradient washes, noise-cut ridges, lens-shaped dry-brush dabs laid along the
//     form, mist at the foot of every depth plane, a thin rim of light on the edge that faces the light;
//   - built things (the Great Lantern, Oathstone, houses, people) are crisp: Paint.poly and Paint.blob,
//     lit from the upper left, with the game's own outline;
//   - light is layered: a wide faint halo, a body, a hot core, then thin rays. All additive;
//   - colors come from Palette only. The Everwick, its Kindlings and the lamps lit from it use Palette.hero.
// Everything random comes from the rng a layer is handed, so a panel paints the same way every time.
import { clamp, TAU } from '../../core/mathx.js';
import { Paint } from '../paint.js';
import { Palette } from '../palette.js';

/**
 * @typedef {ReturnType<typeof import('../../core/rng.js').makeRng>} RandomGenerator a layer's random generator
 *   (Rng.generator)
 */
/** @typedef {(x: number) => number} Curve a y for each x, such as a crest */
/** @typedef {[number[], string, number?]} StonePart a part of carved stone: [points, tone, lies]; lies = 1: snow or moss settles on it */
/** @typedef {{ x0: number, y0: number, x1: number, y1: number }} StoneBox the box around carved stone: its least and greatest x and y */
/**
 * flame()'s options.
 * @typedef {{ body?: string, foot?: string, core?: string, lean?: number, halo?: number }} FlameOptions
 */
/**
 * dabs()'s options.
 * @typedef {{ len?: number, width?: number, angle?: number, jitter?: number, bias?: number, crest?: Curve }} DabOptions
 */
/**
 * ridge()'s options.
 * @typedef {object} RidgeOptions
 * @property {number} y the crest's mean y
 * @property {number} amplitude how far the noise moves the crest up and down
 * @property {number} len px of one noise feature
 * @property {string} top the color at the crest
 * @property {string} bot the color toward the foot
 * @property {number} [yb] y of the bottom edge (default the layer's height)
 * @property {number} [fall] px over which top turns to bot (default 260)
 * @property {Curve} [shape] added to the crest's y at x
 * @property {number} [brush] dab count (default 0: no brushwork)
 * @property {number} [depth] how far below the crest the brushwork reaches (default 150)
 * @property {number} [strokeLength] the brush stroke's length (default 12)
 * @property {string} [lit] the lit brush color
 * @property {string} [shade] the shaded brush color
 * @property {string} [rim] the rim light's color (none when left out)
 * @property {number} [rimAlpha] the rim light's strength (default 0.5)
 * @property {number} [rimWidth] the rim light's width (default 3)
 * @property {number} [rimDir] 1: light from the left (default), -1: from the right, 0: all of the crest
 * @property {string} [mist] the color of the mist at its foot (none when left out)
 * @property {number} [mistAlpha] the mist's strength (default 0.5)
 * @property {number} [mistHeight] the mist's height (default 120)
 */
/**
 * tree()'s options.
 * @typedef {{ tall?: boolean, bare?: boolean, trunk?: string, lit?: string }} TreeOptions
 */
/**
 * house()'s options.
 * @typedef {object} HouseOptions
 * @property {string} [wall] the walls' color
 * @property {string} [roof] the roof's color
 * @property {string | null} [lamp] the window light's color, or null for dark windows
 * @property {'open' | 'shut' | null} [door] the door, or none
 * @property {boolean} [far] a house in the distance: no outline
 * @property {boolean} [flip] the gable on the right
 * @property {number} [dim] 0..1: how many windows stay dark
 */
/**
 * figure()'s options.
 * @typedef {object} FigureOptions
 * @property {string} [cloak] the cloak's color
 * @property {string} [skin] the skin's color
 * @property {string} [hair] the hair's color
 * @property {number} [dir] -1 or 1: the way it faces; 0: seen from behind, walking away
 * @property {number} [side] -1 or 1: the side the carried thing is held on (default -1)
 * @property {boolean} [hood] the hood is up
 * @property {'lantern' | 'tongs' | 'ember' | 'staff' | null} [carry] what it carries
 * @property {string} [light] the color of the light it carries
 * @property {number} [lightAlpha] that light's strength (default 1)
 * @property {boolean} [soft] no outline
 * @property {string} [lit] the color of the light falling on its front
 */
/**
 * greatLantern()'s options.
 * @typedef {{ stone?: string, brass?: string, lit?: number, glass?: string, top?: string, topAlpha?: number }}
 *   LanternOptions
 */
/**
 * stonework()'s options.
 * @typedef {{ base?: string, lineWidth?: number, shade?: number, top?: string, topAlpha?: number, veil?: string, veilAlpha?: number }}
 *   StoneOptions
 */
/**
 * oathstone()'s options.
 * @typedef {object} OathOptions
 * @property {string} [stone] the stone's color
 * @property {string} [rune] the runes' color
 * @property {number} [runeAlpha] 0..1: how bright the runes are (0: dark cuts)
 * @property {string} [eye] the lantern-eye's color
 * @property {number} [eyeAlpha] 0..1: how bright the eye is
 * @property {string | null} [crack] the color of the crack, or null for none
 * @property {number} [crackAlpha] the crack's strength
 * @property {boolean} [far] small: no runes, seams or chips
 * @property {string} [top] the color of moss or snow lying on it
 * @property {number} [topAlpha] its strength
 * @property {string} [veil] the color of a veil over it
 * @property {number} [veilAlpha] the veil's strength
 * @property {number} [shade] 0..1: extra shade on the far side (see stonework)
 * @property {string} [heart] the color of the light in the heart's crack
 * @property {number} [heartAlpha] its strength
 * @property {number} [bow] 0..1: the head and near shoulder sunk toward its left
 * @property {string} [grass] the color of tufts on its shoulders and head
 */

export { TAU }; // a full turn, from core/mathx, for the files that use this kit
/**
 * Region palettes for Hearthglade, Thornwood and Glimmerdeep.
 */
export const HEARTHGLADE = Palette.region('hearthglade'),
  THORNWOOD = Palette.region('thornwood'),
  GLIMMERDEEP = Palette.region('glimmerdeep');
/**
 * Region palettes for Cinderforge and the Hollow, and the hero palette (the Everwick and the lamps lit from it).
 */
export const CINDERFORGE = Palette.region('cinderforge'),
  HOLLOW = Palette.region('hollow'),
  HERO = Palette.hero;
/**
 * The Paint color helpers, under the kit's own names: mix, darken, lighten and rgba.
 */
export const mix = Paint.mix,
  darken = Paint.darken,
  lighten = Paint.lighten,
  rgba = Paint.rgba;

// ---------------------------------------------------------------- washes and light

/**
 * A vertical or slanted linear gradient from flat stops.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} x0 start x
 * @param {number} y0 start y
 * @param {number} x1 end x
 * @param {number} y1 end y
 * @param {(number | string)[]} stops [t, color, t, color, ...]
 * @returns {CanvasGradient} the gradient
 */
export function linearGradient(ctx, x0, y0, x1, y1, stops) {
  const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
  for (let i = 0; i < stops.length; i += 2) {
    gradient.addColorStop(/** @type {number} */ (stops[i]), /** @type {string} */ (stops[i + 1]));
  }
  return gradient;
}
/**
 * A radial gradient between two circles about one center, from flat stops.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} innerRadius inner radius
 * @param {number} outerRadius outer radius
 * @param {(number | string)[]} stops [t, color, t, color, ...]
 * @returns {CanvasGradient} the gradient
 */
export function radialGradient(ctx, x, y, innerRadius, outerRadius, stops) {
  const gradient = ctx.createRadialGradient(x, y, innerRadius, x, y, outerRadius);
  for (let i = 0; i < stops.length; i += 2) {
    gradient.addColorStop(/** @type {number} */ (stops[i]), /** @type {string} */ (stops[i + 1]));
  }
  return gradient;
}
/**
 * Vertical wash over a box.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} x left
 * @param {number} y top
 * @param {number} width width
 * @param {number} height height
 * @param {(number | string)[]} stops [t, color, t, color, ...], top to bottom
 */
export function wash(ctx, x, y, width, height, stops) {
  ctx.fillStyle = linearGradient(ctx, 0, y, 0, y + height, stops);
  ctx.fillRect(x, y, width, height);
}
/**
 * A band of mist: clear at the top and `strength` at the bottom, or the other way with up = true.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} x left
 * @param {number} y top
 * @param {number} width width
 * @param {number} height height
 * @param {string} color the mist's color
 * @param {number} strength strength at the misty edge, 0 to 1
 * @param {boolean} [up] put the mist at the top
 */
export function mist(ctx, x, y, width, height, color, strength, up) {
  wash(
    ctx,
    x,
    y,
    width,
    height,
    up ? [0, rgba(color, strength), 1, rgba(color, 0)] : [0, rgba(color, 0), 1, rgba(color, strength)],
  );
}
/**
 * Soft light with a long tail. Additive unless add === false.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} radius radius where it fades out
 * @param {string} color the light's color
 * @param {number} strength strength at the center, 0 to 1
 * @param {boolean} [add] false to paint normally instead of adding light
 */
export function glow(ctx, x, y, radius, color, strength, add) {
  const previousOperation = ctx.globalCompositeOperation;
  if (add !== false) ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = radialGradient(ctx, x, y, 0, radius, [
    0,
    rgba(color, strength),
    0.22,
    rgba(color, strength * 0.55),
    0.55,
    rgba(color, strength * 0.16),
    1,
    rgba(color, 0),
  ]);
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.globalCompositeOperation = previousOperation;
}
/**
 * Thin shafts of light from a point, between angles startAngle and endAngle (all the way round when startAngle is left out). Additive.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x source x
 * @param {number} y source y
 * @param {number} innerRadius radius where the shafts start
 * @param {number} outerRadius radius where they fade out
 * @param {number} count number of shafts
 * @param {string} color the light's color
 * @param {number} strength strength, 0 to 1
 * @param {number} [startAngle] first angle, radians
 * @param {number} [endAngle] last angle, radians
 */
export function rays(ctx, rng, x, y, innerRadius, outerRadius, count, color, strength, startAngle, endAngle) {
  const previousOperation = ctx.globalCompositeOperation;
  if (startAngle === undefined || endAngle === undefined) {
    startAngle = 0;
    endAngle = TAU;
  }
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = radialGradient(ctx, x, y, innerRadius, outerRadius, [
    0,
    rgba(color, strength),
    0.45,
    rgba(color, strength * 0.4),
    1,
    rgba(color, 0),
  ]);
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const angle = startAngle + ((endAngle - startAngle) * (i + rng.next() * 0.9)) / count,
      spread = 0.01 + rng.next() * rng.next() * 0.07;
    ctx.moveTo(x + Math.cos(angle) * innerRadius, y + Math.sin(angle) * innerRadius);
    ctx.lineTo(x + Math.cos(angle - spread) * outerRadius, y + Math.sin(angle - spread) * outerRadius);
    ctx.lineTo(x + Math.cos(angle + spread) * outerRadius, y + Math.sin(angle + spread) * outerRadius);
    ctx.closePath();
  }
  ctx.fill();
  ctx.globalCompositeOperation = previousOperation;
}
/**
 * Begins a teardrop path standing on its foot: the shape of a flame.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} x foot x
 * @param {number} y foot y
 * @param {number} width half-width at the widest
 * @param {number} height height
 * @param {number} lean how far the tip leans, as a fraction of the height
 */
function tear(ctx, x, y, width, height, lean) {
  const topX = x + lean * height;
  ctx.beginPath();
  ctx.moveTo(topX, y - height);
  ctx.bezierCurveTo(
    x + width * 0.15 + lean * height * 0.6,
    y - height * 0.62,
    x + width,
    y - height * 0.34,
    x + width * 0.6,
    y - height * 0.07,
  );
  ctx.quadraticCurveTo(x, y + height * 0.1, x - width * 0.6, y - height * 0.07);
  ctx.bezierCurveTo(
    x - width,
    y - height * 0.34,
    x - width * 0.15 + lean * height * 0.6,
    y - height * 0.62,
    topX,
    y - height,
  );
  ctx.closePath();
}
/**
 * A flame of the Everwick. A Kindling passes its own body color; the core is always the Everwick's.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} x foot x
 * @param {number} y foot y
 * @param {number} height height
 * @param {FlameOptions} [options] { body, foot, core (colors), lean, halo = 1 (0 for no halo) }
 */
export function flame(ctx, x, y, height, options) {
  const body = (options && options.body) || HERO.gold,
    foot = (options && options.foot) || HERO.ember,
    core = (options && options.core) || HERO.flame;
  const lean = (options && options.lean) || 0,
    halo = options && options.halo !== undefined ? options.halo : 1;
  if (halo > 0) {
    glow(ctx, x, y - height * 0.4, height * 6, foot, 0.16 * halo);
    glow(ctx, x, y - height * 0.45, height * 2.6, body, 0.5 * halo);
  }
  tear(ctx, x, y, height * 0.36, height, lean);
  ctx.fillStyle = linearGradient(ctx, 0, y - height, 0, y, [0, body, 0.55, body, 1, foot]);
  ctx.fill();
  tear(ctx, x, y - height * 0.04, height * 0.2, height * 0.62, lean);
  ctx.fillStyle = core;
  ctx.fill();
  if (halo > 0) glow(ctx, x, y - height * 0.4, height * 1.1, core, 0.6 * halo);
}
/**
 * A loose ember or Kindling in the air: a small flame, a soft body of light, a thread of sparks under it.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x foot x of the flame
 * @param {number} y foot y of the flame
 * @param {number} height flame height
 * @param {string} body the flame's body color
 * @param {number} trail length of the spark thread below it; 0 for none
 */
export function ember(ctx, rng, x, y, height, body, trail) {
  glow(ctx, x, y - height * 0.4, height * 9, body, 0.2);
  if (trail > 0) {
    ctx.fillStyle = rgba(lighten(body, 0.4), 0.8);
    for (let i = 0; i < 14; i++) {
      const fraction = (i + rng.next()) / 14,
        radius = (1 - fraction) * height * 0.11 + 0.5;
      ctx.beginPath();
      ctx.arc(x + Math.sin(fraction * 7 + rng.next()) * height * 0.3 * fraction, y + fraction * trail, radius, 0, TAU);
      ctx.fill();
    }
  }
  flame(ctx, x, y, height, { body, foot: mix(body, HERO.ember, 0.5) });
}

// ---------------------------------------------------------------- noise, ridges, brush

/**
 * 1-D fractal value noise.
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} [octaveCount] octaves (default 4)
 * @returns {(x: number) => number} f(x) in about -1..1; one unit of x is one feature
 */
export function noise(rng, octaveCount) {
  const octaves = octaveCount || 4,
    /** @type {number[][]} one table of 64 values for each octave */
    tabs = [];
  for (let octave = 0; octave < octaves; octave++) {
    const table = [];
    for (let i = 0; i < 64; i++) table.push(rng.next() * 2 - 1);
    tabs.push(table);
  }
  return function (x) {
    let sum = 0,
      amplitude = 1,
      frequency = 1,
      normalizer = 0;
    for (let octave = 0; octave < octaves; octave++) {
      const table = tabs[octave],
        pos = x * frequency + octave * 11.3,
        cell = Math.floor(pos),
        fraction = pos - cell,
        eased = fraction * fraction * (3 - 2 * fraction);
      const here = table[cell & 63],
        next = table[(cell + 1) & 63];
      sum += (here + (next - here) * eased) * amplitude;
      normalizer += amplitude;
      amplitude *= 0.5;
      frequency *= 2;
    }
    return sum / normalizer;
  };
}
/**
 * Path under a crest line f(x), down to bottomY, a little wider than the layer.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {(x: number) => number} crestY the crest's y at x
 * @param {number} width layer width
 * @param {number} bottomY y of the bottom edge
 */
export function crest(ctx, crestY, width, bottomY) {
  ctx.beginPath();
  ctx.moveTo(-10, bottomY);
  for (let x = -10; x <= width + 10; x += 6) ctx.lineTo(x, crestY(x));
  ctx.lineTo(width + 10, bottomY);
  ctx.closePath();
}
/**
 * Lens-shaped brush dabs in one color: one path, one fill. Inside the box x, y, width, height, or, with options.crest,
 * laid along that crest to a depth of height below it and turned to follow its slope.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} count number of dabs
 * @param {number} x box left
 * @param {number} y box top
 * @param {number} width box width
 * @param {number} height box height, or depth below the crest
 * @param {string} color the dabs' color
 * @param {DabOptions} [options] { len = 10, width = 1.6, angle = 0, jitter = 0.25, bias = 1 (above 1 crowds them to the
 *   top), f }
 */
export function dabs(ctx, rng, count, x, y, width, height, color, options) {
  const len = (options && options.len) || 10,
    strokeWidth = (options && options.width) || 1.6,
    baseAngle = (options && options.angle) || 0;
  const jitter = options && options.jitter !== undefined ? options.jitter : 0.25,
    bias = (options && options.bias) || 1,
    crestY = options && options.crest;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const cx = x + rng.next() * width,
      depth = Math.pow(rng.next(), bias) * height;
    let cy = y + depth,
      angle = baseAngle;
    if (crestY) {
      cy = crestY(cx) + depth;
      angle += Math.atan2(crestY(cx + 6) - crestY(cx - 6), 12) * (1 - (0.6 * depth) / height);
    }
    angle += (rng.next() - 0.5) * 2 * jitter;
    const strokeLen = len * (0.4 + rng.next()),
      halfWidth = strokeWidth * (0.5 + rng.next());
    const alongX = Math.cos(angle) * strokeLen,
      alongY = Math.sin(angle) * strokeLen,
      normalX = -Math.sin(angle) * halfWidth * 2,
      normalY = Math.cos(angle) * halfWidth * 2;
    ctx.moveTo(cx - alongX, cy - alongY);
    ctx.quadraticCurveTo(cx + normalX, cy + normalY, cx + alongX, cy + alongY);
    ctx.quadraticCurveTo(cx - normalX, cy - normalY, cx - alongX, cy - alongY);
  }
  ctx.fillStyle = color;
  ctx.fill();
}
/**
 * A ridge across the layer: cut from noise, washed top to bottom, mottled, brushed along its slope, rim-lit on the
 * slopes that face the light, misted at its foot.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} width layer width
 * @param {number} height layer height
 * @param {RandomGenerator} rng the layer's generator
 * @param {RidgeOptions} options { y, amplitude, len, top, bot, yb = h, fall, shape(x) -> dy, brush = 0 (dab count), depth,
 *   strokeLength, lit, shade, rim, rimAlpha = 0.5, rimWidth, rimDir = 1 (1: light from the left, -1: from the right, 0:
 *   all of the crest), mist, mistAlpha = 0.5, mistHeight = 120 }
 * @returns {(x: number) => number} f(x): the y of the crest
 */
export function ridge(ctx, width, height, rng, options) {
  const wave = noise(rng),
    bottomY = options.yb || height;
  /**
   * The crest's y.
   * @param {number} x the x
   * @returns {number} the y
   */
  const crestY = function (x) {
    return options.y + wave(x / options.len) * options.amplitude + (options.shape ? options.shape(x) : 0);
  };
  let top = 1e9;
  for (let x = 0; x <= width; x += 12) {
    const y = crestY(x);
    if (y < top) top = y;
  }
  crest(ctx, crestY, width, bottomY);
  ctx.fillStyle = linearGradient(ctx, 0, top, 0, Math.min(bottomY, top + (options.fall || 260)), [
    0,
    options.top,
    1,
    options.bot,
  ]);
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (options.brush) {
    const depth = options.depth || 150,
      bladeLength = options.strokeLength || 12,
      lit = options.lit || lighten(options.top, 0.25),
      shade = options.shade || darken(options.bot, 0.3);
    dabs(ctx, rng, options.brush / 12, 0, 0, width, depth, rgba(shade, 0.08), {
      crest: crestY,
      len: bladeLength * 7,
      width: bladeLength * 0.45,
      bias: 0.9,
      jitter: 0.08,
    });
    dabs(ctx, rng, options.brush / 12, 0, 0, width, depth, rgba(lit, 0.07), {
      crest: crestY,
      len: bladeLength * 6,
      width: bladeLength * 0.4,
      bias: 1.5,
      jitter: 0.08,
    });
    dabs(ctx, rng, options.brush, 0, 0, width, depth, rgba(shade, 0.2), {
      crest: crestY,
      len: bladeLength * 1.3,
      width: 2,
      bias: 0.8,
    });
    dabs(ctx, rng, options.brush, 0, 0, width, depth, rgba(lit, 0.18), {
      crest: crestY,
      len: bladeLength,
      width: 1.5,
      bias: 1.8,
    });
  }
  if (options.rim) {
    const dir = options.rimDir === undefined ? 1 : options.rimDir;
    ctx.beginPath();
    let pen = false;
    for (let x = -10; x <= width + 10; x += 6) {
      const y = crestY(x) + 1.5,
        on = dir === 0 || (crestY(x + 6) - crestY(x - 6)) * dir < 1.2;
      if (on && pen) ctx.lineTo(x, y);
      else if (on) ctx.moveTo(x, y);
      pen = on;
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = options.rimWidth || 3;
    ctx.strokeStyle = rgba(options.rim, options.rimAlpha === undefined ? 0.5 : options.rimAlpha);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  if (options.mist) {
    const mistHeight = options.mistHeight || 120;
    const mistAlpha = options.mistAlpha === undefined ? 0.5 : options.mistAlpha;
    mist(ctx, 0, bottomY - mistHeight, width, mistHeight, options.mist, mistAlpha);
  }
  ctx.restore();
  return crestY;
}
/**
 * Streaks of cloud: many thin overlapping ellipses in a body tone, then a lit edge shifted by (litShiftX, litShiftY) toward the
 * light. Overlaps build the body, so no single ellipse shows.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} count number of streaks
 * @param {number} x box left
 * @param {number} y box top
 * @param {number} width box width
 * @param {number} height box height
 * @param {string} body body color
 * @param {string} lit color of the lit edge
 * @param {number} strength strength, 0 to 1
 * @param {number} litShiftX x shift of the lit edge
 * @param {number} litShiftY y shift of the lit edge
 */
export function clouds(ctx, rng, count, x, y, width, height, body, lit, strength, litShiftX, litShiftY) {
  const points = [];
  for (let i = 0; i < count; i++) {
    const cx = x + rng.next() * width,
      cy = y + rng.next() * height,
      strands = 6 + rng.integer(7),
      radiusX = 50 + rng.next() * 150,
      thickness = 3 + rng.next() * 7;
    for (let j = 0; j < strands; j++) {
      const spread = (rng.next() - 0.5) * 2;
      points.push(
        cx + spread * radiusX,
        cy + (rng.next() - 0.5) * thickness * 2.2,
        radiusX * (0.25 + rng.next() * 0.5) * (1.1 - Math.abs(spread) * 0.5),
        thickness * (0.5 + rng.next() * 0.7) * (1.15 - Math.abs(spread) * 0.7),
      );
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 4) {
      const radiusX = points[i + 2] * (pass === 2 ? 0.7 : pass === 1 ? 0.8 : 1.15),
        radiusY = points[i + 3] * (pass === 2 ? 0.32 : pass === 1 ? 0.7 : 1.2);
      const cx = points[i] + (pass === 2 ? litShiftX : 0),
        cy = points[i + 1] + (pass === 2 ? (litShiftY * points[i + 3]) / 6 : 0);
      ctx.moveTo(cx + radiusX, cy);
      ctx.ellipse(cx, cy, radiusX, radiusY, 0, 0, TAU);
    }
    ctx.fillStyle = rgba(pass === 2 ? lit : body, pass === 2 ? strength * 0.5 : strength * 0.42);
    ctx.fill();
  }
}
/**
 * Stars in three passes, small and faint to larger and brighter, thicker toward the top of the box.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} count number of stars
 * @param {number} x box left
 * @param {number} y box top
 * @param {number} width box width
 * @param {number} height box height
 * @param {string} color the stars' color
 * @param {number} strength strength, 0 to 1
 */
export function stars(ctx, rng, count, x, y, width, height, color, strength) {
  for (let pass = 0; pass < 3; pass++) {
    ctx.beginPath();
    for (let i = 0; i < count / 3; i++) {
      const starX = x + rng.next() * width,
        starY = y + Math.pow(rng.next(), 1.5) * height,
        radius = 0.5 + rng.next() * (0.5 + pass * 0.35);
      ctx.moveTo(starX + radius, starY);
      ctx.arc(starX, starY, radius, 0, TAU);
    }
    ctx.fillStyle = rgba(color, strength * (0.35 + pass * 0.3));
    ctx.fill();
  }
}
/**
 * Snow or drifting motes in the air: soft dots, bigger and fainter ones first.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} count number of dots
 * @param {number} x box left
 * @param {number} y box top
 * @param {number} width box width
 * @param {number} height box height
 * @param {string} color the dots' color
 * @param {number} strength strength, 0 to 1
 * @param {number} minRadius smallest radius
 * @param {number} maxRadius largest radius
 */
export function flecks(ctx, rng, count, x, y, width, height, color, strength, minRadius, maxRadius) {
  for (let pass = 0; pass < 3; pass++) {
    ctx.beginPath();
    for (let i = 0; i < count / 3; i++) {
      const fleckX = x + rng.next() * width,
        fleckY = y + rng.next() * height,
        radius = minRadius + (maxRadius - minRadius) * rng.next() * (1 - pass * 0.3);
      ctx.moveTo(fleckX + radius, fleckY);
      ctx.arc(fleckX, fleckY, radius, 0, TAU);
    }
    ctx.fillStyle = rgba(color, strength * (0.3 + pass * 0.35));
    ctx.fill();
  }
}

/**
 * The Gloam, the same in every panel: a matte violet-ink body that keeps no detail (GLOAM), a soft lip
 * (GLOAM_LIP), and slow tendrils. It is closer to damp than to a monster, so nothing in it is sharp.
 */
export const GLOAM = darken(HOLLOW.alternate, 0.7),
  GLOAM_LIP = mix(HOLLOW.alternate, HOLLOW.accent, 0.4);
/**
 * A wisp from (x, y): a soft ribbon that drifts toward `angle` over length `len` and curls over at its tip.
 * grow = true widens it as it goes (smoke); otherwise it thins to nothing (Gloam).
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x start x
 * @param {number} y start y
 * @param {number} len length
 * @param {number} angle direction, radians
 * @param {number} halfWidth half-width at the start
 * @param {string} color the wisp's color
 * @param {number} strength strength, 0 to 1
 * @param {boolean} [grow] widen as it goes
 */
export function tendril(ctx, rng, x, y, len, angle, halfWidth, color, strength, grow) {
  const phase = rng.next() * 6,
    curl = (rng.next() - 0.5) * 1.2,
    hook = rng.sign() * (grow ? 0.6 : 1 + rng.next() * 1.6),
    steps = 22,
    leftEdge = [],
    rightEdge = [];
  let pointX = x,
    pointY = y;
  for (let i = 0; i <= steps; i++) {
    const fraction = i / steps,
      heading = angle + curl * fraction + hook * fraction * fraction * fraction + Math.sin(fraction * 7 + phase) * 0.22;
    const stepHalfWidth = grow
      ? halfWidth * (0.3 + fraction * 1.6)
      : halfWidth * Math.pow(1 - fraction, 0.75) * (0.78 + 0.22 * Math.sin(fraction * 9 + phase)) + 0.5;
    const normalX = Math.cos(heading + 1.5708) * stepHalfWidth,
      normalY = Math.sin(heading + 1.5708) * stepHalfWidth;
    leftEdge.push(pointX + normalX, pointY + normalY);
    rightEdge.push(pointX - normalX, pointY - normalY);
    pointX += (Math.cos(heading) * len) / steps;
    pointY += (Math.sin(heading) * len) / steps;
  }
  ctx.beginPath();
  ctx.moveTo(leftEdge[0], leftEdge[1]);
  for (let i = 2; i < leftEdge.length; i += 2) ctx.lineTo(leftEdge[i], leftEdge[i + 1]);
  for (let i = rightEdge.length - 2; i >= 0; i -= 2) ctx.lineTo(rightEdge[i], rightEdge[i + 1]);
  ctx.closePath();
  ctx.fillStyle = linearGradient(
    ctx,
    x,
    y,
    x + Math.cos(angle) * len,
    y + Math.sin(angle) * len,
    grow
      ? [0, rgba(color, strength), 0.5, rgba(color, strength * 0.6), 1, rgba(color, 0)]
      : [0, rgba(color, strength), 0.6, rgba(color, strength * 0.75), 1, rgba(color, strength * 0.2)],
  );
  ctx.fill();
}
/**
 * A tide of Gloam with its surface along f(x) (from ridge or any crest function): body, lip, slow swirls, tendrils
 * feeling upward.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} width layer width
 * @param {number} height layer height
 * @param {RandomGenerator} rng the layer's generator
 * @param {(x: number) => number} crestY the surface's y at x
 * @param {number} reach scales the tendrils (0 = a flat pool)
 * @param {number} [bottomY] y of the bottom edge (default h)
 */
export function gloam(ctx, width, height, rng, crestY, reach, bottomY) {
  crest(ctx, crestY, width, bottomY || height);
  let top = 1e9;
  for (let x = 0; x <= width; x += 20) top = Math.min(top, crestY(x));
  ctx.fillStyle = linearGradient(ctx, 0, top, 0, top + 200, [
    0,
    mix(GLOAM, GLOAM_LIP, 0.22),
    0.25,
    GLOAM,
    1,
    darken(GLOAM, 0.35),
  ]);
  ctx.fill();
  ctx.save();
  ctx.clip();
  dabs(ctx, rng, 70, 0, 0, width, 110, rgba(GLOAM_LIP, 0.06), {
    crest: crestY,
    len: 70,
    width: 2.5,
    jitter: 0.06,
    bias: 1.6,
  });
  dabs(ctx, rng, 90, 0, 0, width, 200, rgba(darken(GLOAM, 0.5), 0.3), {
    crest: crestY,
    len: 70,
    width: 4,
    jitter: 0.08,
  });
  ctx.beginPath();
  for (let x = -10; x <= width + 10; x += 6) {
    if (x === -10) ctx.moveTo(x, crestY(x) + 2);
    else ctx.lineTo(x, crestY(x) + 2);
  }
  ctx.lineWidth = 5;
  ctx.strokeStyle = rgba(GLOAM_LIP, 0.28);
  ctx.stroke();
  ctx.restore();
  if (reach > 0) {
    const count = Math.round(width / 52);
    for (let i = 0; i < count; i++) {
      const x = rng.next() * width,
        len = (34 + rng.next() * rng.next() * 120) * reach;
      tendril(
        ctx,
        rng,
        x,
        crestY(x) + 8,
        len,
        -Math.PI / 2 + (rng.next() - 0.5) * 0.7,
        4 + len * 0.05,
        mix(GLOAM, GLOAM_LIP, 0.12),
        0.8,
      );
    }
  }
}

// ---------------------------------------------------------------- growing things

/**
 * A bare bough and the boughs that fork from it, down to depth levels.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x start x
 * @param {number} y start y
 * @param {number} angle direction, radians
 * @param {number} len length
 * @param {number} thickness line width at the start
 * @param {number} depth levels of forks still to grow
 */
function bough(ctx, rng, x, y, angle, len, thickness, depth) {
  const bend = (rng.next() - 0.5) * 0.5,
    endX = x + Math.cos(angle + bend) * len,
    endY = y + Math.sin(angle + bend) * len;
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + Math.cos(angle) * len * 0.55, y + Math.sin(angle) * len * 0.55, endX, endY);
  ctx.stroke();
  if (depth <= 0) return;
  const count = 2 + (rng.chance(0.45) ? 1 : 0);
  for (let i = 0; i < count; i++) {
    const forkAngle = angle + bend + (i - (count - 1) / 2) * (0.75 + rng.next() * 0.3) + (rng.next() - 0.5) * 0.3,
      forkLength = len * (0.62 + rng.next() * 0.2);
    bough(ctx, rng, endX, endY, forkAngle * 0.9 - 0.157, forkLength, Math.max(0.7, thickness * 0.6), depth - 1);
  }
}
/**
 * A round-crowned tree.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x foot x
 * @param {number} y foot y
 * @param {number} height height
 * @param {string} color leaf color
 * @param {TreeOptions} [options] { tall (a poplar), bare (winter), trunk (color), lit (color of the leaves that catch
 *   the light) }
 */
export function tree(ctx, rng, x, y, height, color, options) {
  const tall = options && options.tall,
    crownWidth = height * (tall ? 0.15 : 0.33),
    crownHeight = height * (tall ? 0.42 : 0.3),
    cy = y - height * (tall ? 0.55 : 0.64);
  const bark = (options && options.trunk) || darken(mix(color, HEARTHGLADE.base, 0.5), 0.5);
  ctx.fillStyle = bark;
  ctx.beginPath();
  ctx.moveTo(x - height * 0.04, y);
  ctx.quadraticCurveTo(x - height * 0.012, y - height * 0.2, x - height * 0.016, cy);
  ctx.lineTo(x + height * 0.016, cy);
  ctx.quadraticCurveTo(x + height * 0.014, y - height * 0.2, x + height * 0.045, y);
  ctx.closePath();
  ctx.fill();
  if (options && options.bare) {
    ctx.strokeStyle = bark;
    ctx.lineCap = 'round';
    bough(
      ctx,
      rng,
      x,
      y - height * 0.3,
      -Math.PI / 2 + (rng.next() - 0.5) * 0.3,
      height * 0.24,
      Math.max(1.2, height * 0.03),
      height < 50 ? 2 : height < 160 ? 3 : 4,
    );
    ctx.lineCap = 'butt';
    return;
  }
  // leaf masses: clumps of small dabs. A dark body first, then lighter leaves stepping toward the light.
  const clumps = clamp(Math.round(height / 22), 3, 13),
    per = clamp(Math.round(height / 16), 3, 11);
  const clumpList = [];
  for (let i = 0; i < clumps; i++) {
    const angle = rng.next() * TAU,
      distance = Math.sqrt(rng.next()) * 0.78;
    clumpList.push(
      x + Math.cos(angle) * crownWidth * distance,
      cy + Math.sin(angle) * crownHeight * distance * (tall ? 1 : 0.9),
      0.75 + rng.next() * 0.5,
    );
  }
  clumpList.push(x, cy, 1.1);
  const clumpRadius = Math.min(crownWidth, crownHeight) * (clumps < 5 ? 0.5 : 0.36);
  const tones = [darken(color, 0.45), darken(color, 0.2), color, (options && options.lit) || lighten(color, 0.3)];
  for (let pass = 0; pass < 4; pass++) {
    const shift = pass * 0.2,
      passCount = pass === 0 ? per + 2 : Math.max(2, Math.round(per * (1 - pass * 0.2)));
    ctx.beginPath();
    for (let i = 0; i < clumpList.length; i += 3) {
      const clumpSize = clumpRadius * clumpList[i + 2];
      for (let j = 0; j < passCount; j++) {
        const angle = rng.next() * TAU,
          distance = Math.sqrt(rng.next()) * clumpSize * (pass === 0 ? 1.1 : 0.9);
        const blobX = clumpList[i] + Math.cos(angle) * distance - clumpSize * shift,
          blobY = clumpList[i + 1] + Math.sin(angle) * distance * 0.85 - clumpSize * shift * 1.1;
        const radius = clumpSize * (0.3 + rng.next() * 0.3) * (pass === 0 ? 1.25 : 1 - pass * 0.14);
        ctx.moveTo(blobX + radius, blobY);
        ctx.ellipse(blobX, blobY, radius * (tall ? 0.8 : 1.2), radius * (tall ? 1.4 : 0.75), -0.3, 0, TAU);
      }
    }
    ctx.fillStyle = tones[pass];
    ctx.fill();
  }
}
/**
 * A big tree near the viewer, read mostly as a shape against the light: a leaning trunk, a few boughs, and crowns
 * built from leaf-sized dabs so the edge is leafy, not round.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x foot x
 * @param {number} y foot y
 * @param {number} height height
 * @param {string} color leaf color
 * @param {string} lit color of the leaves that catch the light
 * @param {number} [lean] lean of the trunk, about -1 to 1 (default 0)
 */
export function bigTree(ctx, rng, x, y, height, color, lit, lean) {
  const tilt = lean || 0,
    bark = darken(color, 0.35),
    topX = x + tilt * height * 0.22,
    topY = y - height * 0.5;
  ctx.fillStyle = bark;
  ctx.beginPath();
  ctx.moveTo(x - height * 0.045, y);
  ctx.quadraticCurveTo(x + tilt * height * 0.04, y - height * 0.3, topX - height * 0.02, topY);
  ctx.lineTo(topX + height * 0.02, topY);
  ctx.quadraticCurveTo(x + tilt * height * 0.1, y - height * 0.3, x + height * 0.05, y);
  ctx.closePath();
  ctx.fill();
  const clumpList = [];
  for (let i = 0; i < 11; i++) {
    const angle = -Math.PI * (0.05 + 0.9 * rng.next()),
      distance = height * (0.1 + rng.next() * 0.3);
    clumpList.push(
      topX + Math.cos(angle) * distance * 1.25,
      topY + Math.sin(angle) * distance * 0.9 - height * 0.04,
      height * (0.09 + rng.next() * 0.07),
    );
  }
  ctx.strokeStyle = bark;
  ctx.lineCap = 'round';
  for (let i = 0; i < clumpList.length; i += 3) {
    ctx.lineWidth = Math.max(1.5, height * 0.012);
    ctx.beginPath();
    ctx.moveTo(topX, topY + height * 0.05);
    ctx.quadraticCurveTo((topX + clumpList[i]) / 2, topY, clumpList[i], clumpList[i + 1]);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  for (let pass = 0; pass < 3; pass++) {
    ctx.beginPath();
    for (let i = 0; i < clumpList.length; i += 3) {
      const radius = clumpList[i + 2],
        count = pass === 0 ? 70 : pass === 1 ? 26 : 12;
      if (pass === 0) {
        ctx.moveTo(clumpList[i] + radius * 0.8, clumpList[i + 1]);
        ctx.ellipse(clumpList[i], clumpList[i + 1], radius * 0.8, radius * 0.6, 0, 0, TAU);
      }
      for (let j = 0; j < count; j++) {
        const angle = rng.next() * TAU,
          distance = radius * (pass === 0 ? 0.5 + rng.next() * 0.65 : Math.sqrt(rng.next()) * 0.9);
        const leafX = clumpList[i] + Math.cos(angle) * distance * 1.15 - (pass ? radius * 0.28 * pass : 0),
          leafY = clumpList[i + 1] + Math.sin(angle) * distance * 0.85 - (pass ? radius * 0.26 * pass : 0);
        const leafAngle = rng.next() * TAU,
          leafLen = height * (0.012 + rng.next() * 0.012),
          alongX = Math.cos(leafAngle) * leafLen,
          alongY = Math.sin(leafAngle) * leafLen;
        ctx.moveTo(leafX - alongX, leafY - alongY);
        ctx.quadraticCurveTo(leafX - alongY * 0.7, leafY + alongX * 0.7, leafX + alongX, leafY + alongY);
        ctx.quadraticCurveTo(leafX + alongY * 0.7, leafY - alongX * 0.7, leafX - alongX, leafY - alongY);
      }
    }
    ctx.fillStyle = pass === 0 ? color : pass === 1 ? mix(color, lit, 0.35) : rgba(lit, 0.8);
    ctx.fill();
  }
}
/**
 * A grass edge: blades standing on the crest f between x0 and x1.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {(x: number) => number} crestY the ground's y at x
 * @param {number} x0 left end
 * @param {number} x1 right end
 * @param {number} count number of blades
 * @param {number} height typical blade height
 * @param {string} color the blades' color
 */
export function grass(ctx, rng, crestY, x0, x1, count, height, color) {
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const x = x0 + rng.next() * (x1 - x0),
      y = crestY(x) + 2,
      bladeHeight = height * (0.4 + rng.next()),
      lean = (rng.next() - 0.6) * bladeHeight * 0.7;
    ctx.moveTo(x - 1.6, y);
    ctx.quadraticCurveTo(x + lean * 0.3, y - bladeHeight * 0.6, x + lean, y - bladeHeight);
    ctx.quadraticCurveTo(x + lean * 0.5, y - bladeHeight * 0.5, x + 1.6, y);
  }
  ctx.fillStyle = color;
  ctx.fill();
}

// ---------------------------------------------------------------- built things

/** @type {import('../paint.js').ShapeOptions} */
const THIN = { lineWidth: 1.2, shade: 0.3, highlight: 0.18 };
/** @type {import('../paint.js').ShapeOptions} */
const SOFT = { outline: false, shade: 0.3, highlight: 0.18 };
/** @type {import('../paint.js').ShapeOptions} */
const STOUT = { lineWidth: 1.8, shade: 0.3, highlight: 0.18 };

/**
 * A Hearthglade house in three-quarter view: a gable end, a long wall, a slate roof, a chimney.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x middle of the ground line, x
 * @param {number} y ground line y
 * @param {number} width whole width
 * @param {HouseOptions} options { wall, roof, lamp (window light color, or null for dark windows), door: 'open' | 'shut' | null,
 *   far (no outline: a house in the distance), flip (gable on the right), dim (0..1 how many windows stay dark) }
 */
export function house(ctx, rng, x, y, width, options) {
  const wall = options.wall || HEARTHGLADE.light,
    roof = options.roof || HEARTHGLADE.alternate,
    lamp = options.lamp,
    style = options.far ? SOFT : width < 60 ? THIN : STOUT;
  const mirror = options.flip ? -1 : 1,
    wallHeight = width * (0.3 + rng.next() * 0.08),
    roofHeight = width * (0.26 + rng.next() * 0.1),
    gableWidth = width * 0.42,
    overhang = width * 0.05;
  const nearEnd = x - (mirror * width) / 2,
    gableEdge = nearEnd + mirror * gableWidth,
    farEnd = x + (mirror * width) / 2,
    gableMiddle = (nearEnd + gableEdge) / 2,
    wallTop = y - wallHeight,
    ridgeY = wallTop - roofHeight;
  const lit = mirror > 0 ? wall : darken(wall, 0.2),
    side = mirror > 0 ? darken(wall, 0.2) : wall;
  // long wall, roof plane, chimney, gable end
  Paint.poly(ctx, [gableEdge, y, gableEdge, wallTop, farEnd, wallTop, farEnd, y], side, style);
  Paint.poly(
    ctx,
    [
      gableMiddle + mirror * width * 0.5,
      ridgeY - width * 0.09,
      gableMiddle + mirror * width * 0.5,
      ridgeY + roofHeight * 0.4,
      gableMiddle + mirror * width * 0.6,
      ridgeY + roofHeight * 0.4,
      gableMiddle + mirror * width * 0.6,
      ridgeY - width * 0.09,
    ],
    darken(wall, 0.3),
    style,
  );
  Paint.poly(
    ctx,
    [
      gableMiddle,
      ridgeY,
      gableMiddle + mirror * (width - gableWidth),
      ridgeY,
      farEnd + mirror * overhang,
      wallTop + 2,
      gableEdge - mirror * overhang * 0.3,
      wallTop + 2,
    ],
    mirror > 0 ? roof : lighten(roof, 0.1),
    style,
  );
  Paint.poly(ctx, [nearEnd, y, nearEnd, wallTop, gableMiddle, ridgeY, gableEdge, wallTop, gableEdge, y], lit, style);
  ctx.strokeStyle = Paint.outlineOf(roof);
  ctx.lineWidth = style.lineWidth || 1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(nearEnd - mirror * overhang, wallTop + overhang * 0.9);
  ctx.lineTo(gableMiddle, ridgeY - 1);
  ctx.lineTo(gableEdge + mirror * overhang * 0.4, wallTop + overhang * 0.5);
  ctx.stroke();
  ctx.lineCap = 'butt';
  if (!options.far && width >= 60) {
    ctx.strokeStyle = rgba(darken(HEARTHGLADE.midtone, 0.35), 0.75);
    ctx.lineWidth = Math.max(1.2, width * 0.014);
    ctx.beginPath();
    ctx.moveTo(nearEnd, wallTop + 1);
    ctx.lineTo(gableEdge, wallTop + 1);
    ctx.moveTo(gableMiddle, ridgeY + roofHeight * 0.25);
    ctx.lineTo(gableMiddle, wallTop);
    ctx.moveTo(gableEdge + mirror, wallTop + wallHeight * 0.5);
    ctx.lineTo(farEnd - mirror, wallTop + wallHeight * 0.5);
    ctx.stroke();
  }
  const dark = darken(mix(wall, HEARTHGLADE.dark, 0.75), 0.15),
    windowWidth = width * 0.075,
    windowHeight = wallHeight * 0.36,
    dim = options.dim || 0;
  const wins = [
    gableMiddle,
    wallTop + wallHeight * 0.5,
    gableMiddle,
    wallTop - roofHeight * 0.3,
    gableEdge + mirror * (width - gableWidth) * 0.26,
    wallTop + wallHeight * 0.52,
    gableEdge + mirror * (width - gableWidth) * 0.78,
    wallTop + wallHeight * 0.52,
  ];
  for (let i = 0; i < wins.length; i += 2) {
    const windowX = wins[i],
      windowY = wins[i + 1],
      on = lamp && !rng.chance(dim),
      windowSize = i === 2 ? 0.7 : 1;
    ctx.fillStyle = on ? lamp : dark;
    ctx.fillRect(
      windowX - (windowWidth * windowSize) / 2,
      windowY - (windowHeight * windowSize) / 2,
      windowWidth * windowSize,
      windowHeight * windowSize,
    );
    if (on) {
      ctx.fillStyle = rgba(HERO.flame, 0.8);
      ctx.fillRect(
        windowX - windowWidth * windowSize * 0.22,
        windowY - windowHeight * windowSize * 0.3,
        windowWidth * windowSize * 0.44,
        windowHeight * windowSize * 0.6,
      );
      glow(ctx, windowX, windowY, width * 0.2, lamp, 0.5);
    }
    if (!options.far && width >= 60) {
      ctx.strokeStyle = Paint.outlineOf(HEARTHGLADE.midtone);
      ctx.lineWidth = 1.2;
      ctx.strokeRect(
        windowX - (windowWidth * windowSize) / 2,
        windowY - (windowHeight * windowSize) / 2,
        windowWidth * windowSize,
        windowHeight * windowSize,
      );
    }
  }
  if (options.door) {
    const doorX = gableEdge + mirror * (width - gableWidth) * 0.52,
      doorWidth = width * 0.085,
      doorHeight = wallHeight * 0.66,
      open = options.door === 'open';
    ctx.fillStyle = open ? lamp || HERO.gold : darken(HEARTHGLADE.detail, 0.4);
    Paint.roundedRect(ctx, doorX - doorWidth / 2, y - doorHeight, doorWidth, doorHeight, doorWidth * 0.3);
    ctx.fill();
    if (open) {
      ctx.fillStyle = rgba(HERO.flame, 0.75);
      Paint.roundedRect(
        ctx,
        doorX - doorWidth * 0.28,
        y - doorHeight * 0.86,
        doorWidth * 0.56,
        doorHeight * 0.86,
        doorWidth * 0.2,
      );
      ctx.fill();
      glow(ctx, doorX, y - doorHeight * 0.5, width * 0.42, lamp || HERO.gold, 0.6);
      ctx.fillStyle = rgba(lamp || HERO.gold, 0.3);
      ctx.beginPath();
      ctx.moveTo(doorX - doorWidth / 2, y);
      ctx.lineTo(doorX + doorWidth / 2, y);
      ctx.lineTo(doorX + doorWidth * 1.8, y + width * 0.16);
      ctx.lineTo(doorX - doorWidth * 1.5, y + width * 0.16);
      ctx.closePath();
      ctx.fill();
    } else if (!options.far && width >= 60) {
      ctx.strokeStyle = Paint.outlineOf(HEARTHGLADE.detail);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
}
/**
 * A wisp of chimney smoke rising from (x, y), drifting downwind as it thins.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x chimney x
 * @param {number} y chimney y
 * @param {number} height how far it rises
 * @param {string} color the smoke's color
 * @param {number} strength strength, 0 to 1
 */
export function smoke(ctx, rng, x, y, height, color, strength) {
  tendril(ctx, rng, x, y, height, -Math.PI / 2 + 0.25 + rng.next() * 0.3, 1.2 + height * 0.03, color, strength, true);
}
/**
 * A small cloaked figure, storybook plain.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} x feet x
 * @param {number} y feet y
 * @param {number} height height
 * @param {FigureOptions} options { cloak, skin, hair, dir: -1 | 0 | 1 (0 = seen from behind, walking away), side, hood,
 *   carry: 'lantern' | 'tongs' | 'ember' | 'staff' | null, light (color), lightAlpha, soft, lit (color falling on its front) }
 */
export function figure(ctx, x, y, height, options) {
  const cloak = options.cloak || HEARTHGLADE.detail,
    dir = options.dir || 0,
    facing = dir || 1,
    style = options.soft ? SOFT : THIN;
  const skin = options.skin || Palette.look.skin[2],
    hair = options.hair || Palette.look.hair[1],
    light = options.light || HERO.gold,
    lightAlpha = options.lightAlpha === undefined ? 1 : options.lightAlpha;
  Paint.shadow(ctx, x + height * 0.1, y, height * 0.34, height * 0.06, 0.42);
  // legs, mid-stride
  ctx.strokeStyle = darken(cloak, 0.6);
  ctx.lineWidth = Math.max(1.4, height * 0.07);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - height * 0.05, y - height * 0.2);
  ctx.lineTo(x - height * 0.08 - facing * height * 0.04, y - height * 0.02);
  ctx.moveTo(x + height * 0.05, y - height * 0.2);
  ctx.lineTo(x + height * 0.07 + facing * height * 0.07, y - height * 0.02);
  ctx.stroke();
  // cloak: sloped shoulders, a hem that trails behind
  const top = y - height * 0.78,
    lean = dir * height * 0.035,
    hem = y - height * 0.13;
  ctx.beginPath();
  ctx.moveTo(x - height * 0.07 + lean, top);
  ctx.quadraticCurveTo(x - height * 0.17 + lean, top + height * 0.03, x - height * 0.18, top + height * 0.16);
  ctx.quadraticCurveTo(
    x - height * 0.2 - (dir > 0 ? height * 0.08 : 0),
    hem - height * 0.2,
    x - height * 0.22 - (dir > 0 ? height * 0.1 : 0),
    hem,
  );
  ctx.quadraticCurveTo(x, hem + height * 0.05, x + height * 0.22 + (dir < 0 ? height * 0.1 : 0), hem);
  ctx.quadraticCurveTo(
    x + height * 0.2 + (dir < 0 ? height * 0.08 : 0),
    hem - height * 0.2,
    x + height * 0.18,
    top + height * 0.16,
  );
  ctx.quadraticCurveTo(x + height * 0.17 + lean, top + height * 0.03, x + height * 0.07 + lean, top);
  ctx.closePath();
  const front =
      options.carry || options.lit ? mix(cloak, options.lit || light, 0.45 * lightAlpha) : lighten(cloak, 0.14),
    back = darken(cloak, 0.36);
  const side = options.side || -1;
  ctx.fillStyle =
    dir === 0
      ? linearGradient(ctx, x - side * height * 0.24, 0, x + side * height * 0.24, 0, [
          0,
          back,
          0.5,
          cloak,
          0.86,
          lighten(cloak, 0.1),
          1,
          options.lit ? mix(cloak, options.lit, 0.7) : lighten(cloak, 0.2),
        ])
      : linearGradient(ctx, x - facing * height * 0.26, 0, x + facing * height * 0.24, 0, [
          0,
          back,
          0.55,
          cloak,
          1,
          front,
        ]);
  ctx.fill();
  if (!options.soft) {
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = Paint.outlineOf(cloak);
    ctx.stroke();
  }
  if (dir === 0) {
    // seen from behind: the cloak's long folds, and a hood or hair falling to the shoulders
    ctx.strokeStyle = rgba(back, 0.7);
    ctx.lineWidth = Math.max(1, height * 0.016);
    ctx.beginPath();
    ctx.moveTo(x - height * 0.05, top + height * 0.2);
    ctx.quadraticCurveTo(x - height * 0.09, hem - height * 0.2, x - height * 0.1, hem);
    ctx.moveTo(x + height * 0.06, top + height * 0.24);
    ctx.quadraticCurveTo(x + height * 0.07, hem - height * 0.2, x + height * 0.1, hem + height * 0.01);
    ctx.stroke();
  }
  // head: hair or hood behind, face toward dir
  const headX = x + lean * 1.5,
    headY = y - height * 0.87,
    headRadius = height * 0.095;
  if (dir === 0) {
    const hairColor = options.hood ? lighten(cloak, 0.06) : hair;
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.moveTo(headX - headRadius * 0.95, headY);
    ctx.quadraticCurveTo(
      headX - headRadius * 1.25,
      headY + headRadius * 1.5,
      headX - headRadius * (options.hood ? 1.7 : 0.9),
      headY + headRadius * (options.hood ? 2.3 : 2.1),
    );
    ctx.lineTo(headX + headRadius * (options.hood ? 1.7 : 0.9), headY + headRadius * (options.hood ? 2.3 : 2.1));
    ctx.quadraticCurveTo(headX + headRadius * 1.25, headY + headRadius * 1.5, headX + headRadius * 0.95, headY);
    ctx.closePath();
    ctx.fill();
    Paint.blob(ctx, headX, headY, headRadius, headRadius * 1.08, hairColor, style);
    if (options.lit) {
      ctx.strokeStyle = rgba(options.lit, 0.8);
      ctx.lineWidth = Math.max(1, height * 0.02);
      ctx.beginPath();
      ctx.arc(headX, headY, headRadius * 0.92, side > 0 ? -1.2 : Math.PI - 0.9, side > 0 ? 0.9 : Math.PI + 1.2);
      ctx.stroke();
    }
  } else {
    Paint.blob(ctx, headX, headY, headRadius, headRadius, skin, style);
    ctx.fillStyle = options.hood ? cloak : hair;
    ctx.beginPath();
    ctx.arc(
      headX - facing * headRadius * 0.25,
      headY - headRadius * 0.12,
      headRadius * 1.08,
      facing > 0 ? Math.PI * 0.55 : Math.PI * 1.62,
      facing > 0 ? Math.PI * 1.72 : Math.PI * 0.45,
    );
    ctx.closePath();
    ctx.fill();
  }
  if (!options.carry) return;
  // arm and what it carries
  const shoulderX = x + facing * height * 0.08,
    shoulderY = y - height * 0.66,
    handX = x + facing * height * 0.3,
    handY = y - height * 0.52;
  ctx.strokeStyle = mix(cloak, back, 0.4);
  ctx.lineWidth = Math.max(1.6, height * 0.075);
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.quadraticCurveTo(shoulderX + facing * height * 0.06, handY + height * 0.04, handX, handY);
  ctx.stroke();
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(handX, handY, Math.max(1, height * 0.035), 0, TAU);
  ctx.fill();
  const iron = darken(HEARTHGLADE.alternate, 0.5);
  if (options.carry === 'tongs') {
    const tongsX = handX + facing * height * 0.3,
      tongsY = handY - height * 0.1;
    ctx.strokeStyle = iron;
    ctx.lineWidth = Math.max(1, height * 0.022);
    ctx.beginPath();
    ctx.moveTo(handX - facing * height * 0.04, handY + height * 0.02);
    ctx.lineTo(tongsX, tongsY - height * 0.02);
    ctx.moveTo(handX - facing * height * 0.04, handY - height * 0.01);
    ctx.lineTo(tongsX, tongsY + height * 0.03);
    ctx.stroke();
    glow(ctx, tongsX, tongsY, height * 1.15, light, 0.5 * lightAlpha);
    ctx.fillStyle = HERO.ember;
    ctx.beginPath();
    ctx.arc(tongsX + facing * height * 0.02, tongsY, height * 0.055, 0, TAU);
    ctx.fill();
    ctx.fillStyle = HERO.flame;
    ctx.beginPath();
    ctx.arc(tongsX + facing * height * 0.02, tongsY - height * 0.012, height * 0.028, 0, TAU);
    ctx.fill();
    glow(ctx, tongsX, tongsY, height * 0.3, HERO.flame, 0.6 * lightAlpha);
  } else if (options.carry === 'lantern') {
    const lanternY = handY + height * 0.17;
    ctx.strokeStyle = iron;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(handX, handY);
    ctx.lineTo(handX, lanternY - height * 0.07);
    ctx.stroke();
    glow(ctx, handX, lanternY, height * 1.7, light, 0.42 * lightAlpha);
    ctx.fillStyle = iron;
    Paint.roundedRect(
      ctx,
      handX - height * 0.055,
      lanternY - height * 0.08,
      height * 0.11,
      height * 0.17,
      height * 0.02,
    );
    ctx.fill();
    ctx.fillStyle = light;
    ctx.fillRect(handX - height * 0.036, lanternY - height * 0.055, height * 0.072, height * 0.115);
    ctx.fillStyle = HERO.flame;
    ctx.fillRect(handX - height * 0.016, lanternY - height * 0.03, height * 0.032, height * 0.07);
    glow(ctx, handX, lanternY, height * 0.4, HERO.flame, 0.5 * lightAlpha);
  } else if (options.carry === 'staff') {
    ctx.strokeStyle = darken(HEARTHGLADE.midtone, 0.4);
    ctx.lineWidth = Math.max(1.2, height * 0.03);
    ctx.beginPath();
    ctx.moveTo(handX + facing * height * 0.03, y);
    ctx.lineTo(handX - facing * height * 0.02, y - height * 0.98);
    ctx.stroke();
  } else {
    glow(ctx, handX, handY - height * 0.08, height * 1.5, light, 0.42 * lightAlpha);
    flame(ctx, handX, handY - height * 0.02, height * 0.2, {
      body: light,
      foot: mix(light, HERO.ember, 0.5),
      halo: 0.6,
    });
  }
  ctx.lineCap = 'butt';
}
/**
 * A person's shape made of light: no face and no edge, fading out toward the ground. Used where a Warden is seen for
 * a moment in their Kindling's light, and for what a mirror remembers.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} x where the feet would be, x
 * @param {number} y where the feet would be, y
 * @param {number} height height
 * @param {string} color the light's color
 * @param {number} strength strength, 0 to 1
 * @param {number} [wide] shoulder factor (default 1, slight)
 */
export function spirit(ctx, x, y, height, color, strength, wide) {
  const shoulder = wide || 1,
    top = y - height,
    previousOperation = ctx.globalCompositeOperation;
  glow(ctx, x, y - height * 0.55, height * 0.9, color, 0.3 * strength);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = linearGradient(ctx, 0, top, 0, y, [
    0,
    rgba(lighten(color, 0.5), 0.8 * strength),
    0.5,
    rgba(color, 0.45 * strength),
    1,
    rgba(color, 0),
  ]);
  ctx.beginPath();
  ctx.moveTo(x - height * 0.028, top + height * 0.15);
  ctx.quadraticCurveTo(x - height * 0.04, top + height * 0.2, x - height * 0.15 * shoulder, top + height * 0.225);
  ctx.quadraticCurveTo(
    x - height * 0.2 * shoulder,
    top + height * 0.26,
    x - height * 0.17 * shoulder,
    top + height * 0.44,
  );
  ctx.quadraticCurveTo(x - height * 0.11 * shoulder, top + height * 0.56, x - height * 0.27 * shoulder, y);
  ctx.lineTo(x + height * 0.27 * shoulder, y);
  ctx.quadraticCurveTo(
    x + height * 0.11 * shoulder,
    top + height * 0.56,
    x + height * 0.17 * shoulder,
    top + height * 0.44,
  );
  ctx.quadraticCurveTo(
    x + height * 0.2 * shoulder,
    top + height * 0.26,
    x + height * 0.15 * shoulder,
    top + height * 0.225,
  );
  ctx.quadraticCurveTo(x + height * 0.04, top + height * 0.2, x + height * 0.028, top + height * 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, top + height * 0.08, height * 0.058, height * 0.076, 0, 0, TAU);
  ctx.fill();
  ctx.globalCompositeOperation = previousOperation;
}
/**
 * The three Kindlings' colors: Root green-gold, Glass blue-white, Cinder red-gold.
 */
export const ROOT = mix(HERO.gold, THORNWOOD.accent, 0.55),
  GLASS = mix(HERO.flame, GLIMMERDEEP.accent, 0.5),
  CINDER = mix(HERO.ember, CINDERFORGE.accent, 0.5);
/**
 * A wall of dressed stone blocks inside the box: courses of blocks, each a touch lighter or darker.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x box left
 * @param {number} y box top
 * @param {number} width box width
 * @param {number} height box height
 * @param {string} tone the stone's color
 * @param {number} blockHeight course height
 * @param {number} [strength] strength, 0 to 1 (default 0.5)
 */
export function blocks(ctx, rng, x, y, width, height, tone, blockHeight, strength) {
  const alpha = strength === undefined ? 0.5 : strength;
  for (let rowY = y; rowY < y + height; rowY += blockHeight) {
    let blockX = x - rng.next() * blockHeight * 2;
    while (blockX < x + width) {
      const blockWidth = blockHeight * (1.4 + rng.next() * 1.4),
        shift = rng.next() - 0.5;
      ctx.fillStyle = rgba(shift > 0 ? lighten(tone, shift * 0.3) : darken(tone, -shift * 0.5), alpha);
      ctx.fillRect(blockX + 1, rowY + 1, blockWidth - 2, blockHeight - 2);
      blockX += blockWidth;
    }
  }
}
/**
 * The Great Lantern: not a tower with a lamp on top but one great lantern, standing on the hill. A short stone stair
 * and plinth (with a door, for scale), a brass foot, a tall body of glass panes between brass ribs, flaring a little
 * toward the top, a peaked brass cap with a carrying ring. The Everwick hangs inside the glass in a cradle on a chain.
 * Lit, the whole body glows; dark, it is a cold lamp with an empty cradle.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x middle of its foot, x
 * @param {number} y foot y
 * @param {number} height full height
 * @param {LanternOptions} [options] { stone, brass, lit: 0..1, glass, top (color lying on it: snow), topAlpha }
 * @returns {[number, number]} [x, y]: the foot of the flame in its cradle
 */
export function greatLantern(ctx, rng, x, y, height, options) {
  const stone = (options && options.stone) || mix(HEARTHGLADE.light, HEARTHGLADE.alternate, 0.3),
    brass = (options && options.brass) || CINDERFORGE.alternate;
  const lit = options && options.lit !== undefined ? options.lit : 1;
  /**
   * A polygon of the lantern, from fractions (see stonePoly).
   * @param {number[]} fractions [unitX, unitY, ...] in units of the height
   * @param {number} [jitter] jitter (default 0.002)
   * @returns {number[]} [x, y, ...] in pixels
   */
  const poly = function (fractions, jitter) {
    return stonePoly(rng, x, y, height, 1, fractions, jitter === undefined ? 0.002 : jitter);
  };
  const glass = (options && options.glass) || mix(GLIMMERDEEP.base, HEARTHGLADE.alternate, 0.4),
    style = { lineWidth: Math.max(1.2, height * 0.006), shade: 0.34, highlight: 0.24 },
    line = Paint.outlineOf(brass);
  stonework(
    ctx,
    rng,
    [
      [poly([-0.37, 0, -0.36, 0.035, 0.36, 0.035, 0.37, 0]), darken(stone, 0.2), 1],
      [poly([-0.31, 0.035, -0.3, 0.07, 0.3, 0.07, 0.31, 0.035]), darken(stone, 0.12), 1],
      [poly([-0.25, 0.07, -0.24, 0.105, 0.24, 0.105, 0.25, 0.07]), darken(stone, 0.06), 1],
      [poly([-0.2, 0.105, -0.185, 0.215, 0.185, 0.215, 0.2, 0.105]), stone],
    ],
    {
      base: stone,
      lineWidth: style.lineWidth,
      shade: 0.3,
      top: options && options.top,
      topAlpha: options && options.topAlpha,
    },
  );
  ctx.fillStyle = darken(mix(stone, HEARTHGLADE.dark, 0.8), 0.1);
  Paint.roundedRect(ctx, x - height * 0.03, y - height * 0.185, height * 0.06, height * 0.08, height * 0.03);
  ctx.fill();
  if (height > 150) {
    ctx.strokeStyle = rgba(darken(stone, 0.55), 0.3);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 4; i++) {
      const bandY = y - height * (0.105 + i * 0.0275);
      ctx.moveTo(x - height * 0.19, bandY);
      ctx.lineTo(x + height * 0.19, bandY + (rng.next() - 0.5));
    }
    ctx.stroke();
  }
  Paint.poly(
    ctx,
    poly([-0.215, 0.215, -0.215, 0.245, -0.165, 0.275, 0.165, 0.275, 0.215, 0.245, 0.215, 0.215], 0),
    brass,
    style,
  );
  // the glass body
  const glassBottomY = y - height * 0.275,
    glassTopY = y - height * 0.775,
    bottomHalfWidth = height * 0.155,
    topHalfWidth = height * 0.188,
    flameY = y - height * 0.44;
  const body = function () {
    ctx.beginPath();
    ctx.moveTo(x - bottomHalfWidth, glassBottomY);
    ctx.lineTo(x - topHalfWidth, glassTopY);
    ctx.lineTo(x + topHalfWidth, glassTopY);
    ctx.lineTo(x + bottomHalfWidth, glassBottomY);
    ctx.closePath();
  };
  body();
  ctx.fillStyle =
    lit > 0
      ? linearGradient(ctx, 0, glassTopY, 0, glassBottomY, [
          0,
          mix(glass, HERO.gold, lit),
          0.5,
          mix(glass, HERO.flame, lit * 0.92),
          1,
          mix(glass, HERO.ember, lit),
        ])
      : linearGradient(ctx, x - topHalfWidth, 0, x + topHalfWidth, 0, [
          0,
          lighten(glass, 0.22),
          0.3,
          glass,
          1,
          darken(glass, 0.4),
        ]);
  ctx.fill();
  ctx.save();
  body();
  ctx.clip();
  if (lit <= 0) {
    ctx.fillStyle = rgba(lighten(glass, 0.6), 0.13);
    for (let i = 0; i < 2; i++) {
      const glintX = x - topHalfWidth + topHalfWidth * (0.25 + i * 0.75);
      ctx.beginPath();
      ctx.moveTo(glintX + height * 0.14, glassTopY);
      ctx.lineTo(glintX + height * 0.14 + topHalfWidth * (0.3 - i * 0.12), glassTopY);
      ctx.lineTo(glintX + topHalfWidth * (0.3 - i * 0.12) - height * 0.06, glassBottomY);
      ctx.lineTo(glintX - height * 0.06, glassBottomY);
      ctx.closePath();
      ctx.fill();
    }
  } else glow(ctx, x, flameY - height * 0.1, height * 0.34, HERO.flame, 0.75 * lit);
  // the cradle on its chain: where the Everwick hangs
  ctx.strokeStyle = rgba(line, lit > 0 ? 0.55 : 0.9);
  ctx.lineWidth = Math.max(1, height * 0.007);
  ctx.beginPath();
  ctx.moveTo(x, glassTopY);
  ctx.lineTo(x, flameY - height * (lit > 0 ? 0.24 : 0.03));
  ctx.stroke();
  ctx.fillStyle = lit > 0 ? mix(brass, HERO.ember, 0.4) : darken(brass, 0.35);
  ctx.beginPath();
  ctx.moveTo(x - height * 0.05, flameY - height * 0.004);
  ctx.quadraticCurveTo(x, flameY + height * 0.05, x + height * 0.05, flameY - height * 0.004);
  ctx.closePath();
  ctx.fill();
  if (lit > 0) flame(ctx, x, flameY, height * 0.25 * (0.5 + 0.5 * lit), { halo: 0 });
  ctx.restore();
  // brass ribs and glazing bars
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(1.4, height * 0.012);
  ctx.beginPath();
  for (let i = -1; i <= 1; i += 2) {
    ctx.moveTo(x + i * bottomHalfWidth * 0.42, glassBottomY);
    ctx.lineTo(x + i * topHalfWidth * 0.42, glassTopY);
  }
  for (let i = 1; i < 3; i++) {
    const fraction = i / 3,
      halfWidth = bottomHalfWidth + (topHalfWidth - bottomHalfWidth) * fraction,
      ringY = glassBottomY + (glassTopY - glassBottomY) * fraction;
    ctx.moveTo(x - halfWidth, ringY);
    ctx.lineTo(x + halfWidth, ringY);
  }
  ctx.stroke();
  ctx.strokeStyle = brass;
  ctx.lineWidth = Math.max(2.4, height * 0.026);
  body();
  ctx.stroke();
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(1, height * 0.005);
  ctx.beginPath();
  ctx.moveTo(x - bottomHalfWidth - height * 0.013, glassBottomY);
  ctx.lineTo(x - topHalfWidth - height * 0.013, glassTopY);
  ctx.moveTo(x + bottomHalfWidth + height * 0.013, glassBottomY);
  ctx.lineTo(x + topHalfWidth + height * 0.013, glassTopY);
  ctx.stroke();
  ctx.strokeStyle = rgba(lighten(brass, 0.5), 0.8);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - bottomHalfWidth - height * 0.004, glassBottomY);
  ctx.lineTo(x - topHalfWidth - height * 0.004, glassTopY);
  ctx.stroke();
  // collar, peaked cap, carrying ring
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(2, height * 0.018);
  ctx.beginPath();
  ctx.arc(x, y - height * 0.968, height * 0.03, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = lighten(brass, 0.1);
  ctx.lineWidth = Math.max(1, height * 0.009);
  ctx.beginPath();
  ctx.arc(x, y - height * 0.968, height * 0.03, 0, TAU);
  ctx.stroke();
  Paint.poly(ctx, poly([-0.205, 0.775, -0.205, 0.808, 0.205, 0.808, 0.205, 0.775], 0), brass, style);
  Paint.poly(
    ctx,
    poly(
      [-0.27, 0.806, -0.2, 0.846, -0.085, 0.895, -0.04, 0.944, 0.04, 0.944, 0.085, 0.895, 0.2, 0.846, 0.27, 0.806],
      0,
    ),
    brass,
    style,
  );
  ctx.strokeStyle = rgba(line, 0.45);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - height * 0.02, y - height * 0.94);
  ctx.lineTo(x - height * 0.1, y - height * 0.81);
  ctx.moveTo(x + height * 0.02, y - height * 0.94);
  ctx.lineTo(x + height * 0.1, y - height * 0.81);
  ctx.stroke();
  if (options && options.top) {
    ctx.fillStyle = rgba(options.top, options.topAlpha === undefined ? 0.6 : options.topAlpha);
    ctx.beginPath();
    ctx.moveTo(x - height * 0.25, y - height * 0.812);
    ctx.lineTo(x - height * 0.085, y - height * 0.895);
    ctx.lineTo(x - height * 0.04, y - height * 0.944);
    ctx.lineTo(x + height * 0.012, y - height * 0.944);
    ctx.lineTo(x - height * 0.02, y - height * 0.9);
    ctx.lineTo(x - height * 0.1, y - height * 0.845);
    ctx.closePath();
    ctx.fill();
  }
  return [x, flameY];
}
/**
 * The light the lit Lantern throws: halo, body, core and rays around the lamp room. Call it on the layer that holds
 * the tower, after the tower.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} footX foot of the flame, x (from greatLantern)
 * @param {number} footY foot of the flame, y
 * @param {number} size the Lantern's full height
 * @param {number} [amount] strength, 0 to 1 (default 1)
 */
export function lanternLight(ctx, rng, footX, footY, size, amount) {
  const strength = amount === undefined ? 1 : amount,
    cy = footY - size * 0.1;
  glow(ctx, footX, cy, size * 3.4, HERO.ember, 0.16 * strength);
  glow(ctx, footX, cy, size * 1.3, HERO.gold, 0.3 * strength);
  rays(ctx, rng, footX, cy, size * 0.1, size * 2.6, 22, HERO.gold, 0.1 * strength);
  rays(ctx, rng, footX, cy, size * 0.08, size * 1.1, 12, HERO.flame, 0.14 * strength);
  glow(ctx, footX, cy, size * 0.3, HERO.flame, 0.8 * strength);
}

/**
 * Adds one of four rune shapes to the current path.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} radius half its height
 */
function rune(ctx, rng, x, y, radius) {
  const shape = rng.integer(4);
  ctx.moveTo(x, y - radius);
  ctx.lineTo(x, y + radius);
  if (shape === 0) {
    ctx.moveTo(x - radius * 0.6, y - radius * 0.3);
    ctx.lineTo(x + radius * 0.6, y - radius * 0.3);
  } else if (shape === 1) {
    ctx.moveTo(x, y - radius);
    ctx.lineTo(x + radius * 0.7, y - radius * 0.2);
    ctx.lineTo(x, y + radius * 0.2);
  } else if (shape === 2) {
    ctx.moveTo(x - radius * 0.6, y + radius * 0.5);
    ctx.lineTo(x, y - radius * 0.2);
    ctx.lineTo(x + radius * 0.6, y + radius * 0.5);
  } else {
    ctx.moveTo(x - radius * 0.6, y - radius);
    ctx.lineTo(x + radius * 0.6, y - radius);
    ctx.moveTo(x - radius * 0.5, y + radius * 0.4);
    ctx.lineTo(x + radius * 0.5, y);
  }
}
/**
 * A column of carved runes from (x0, y0) to (x1, y1).
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x0 first rune x
 * @param {number} y0 first rune y
 * @param {number} x1 last rune x
 * @param {number} y1 last rune y
 * @param {number} count number of runes
 * @param {number} radius rune size
 * @param {string} color color of their light
 * @param {number} alpha how much of their light is left (0 = dark cuts)
 * @param {string} stone the stone's color, for the cuts
 */
export function runes(ctx, rng, x0, y0, x1, y1, count, radius, color, alpha, stone) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const points = [];
  for (let i = 0; i < count; i++) {
    const fraction = count === 1 ? 0.5 : i / (count - 1),
      pointX = x0 + (x1 - x0) * fraction,
      pointY = y0 + (y1 - y0) * fraction;
    points.push(pointX, pointY);
    rune(ctx, rng, pointX, pointY, radius);
  }
  ctx.lineWidth = Math.max(1.6, radius * 0.42);
  ctx.strokeStyle = rgba(darken(stone, 0.6), 0.85);
  ctx.stroke();
  if (alpha > 0) {
    ctx.lineWidth = Math.max(1, radius * 0.2);
    ctx.strokeStyle = rgba(lighten(color, 0.3), alpha);
    ctx.stroke();
    for (let i = 0; i < points.length; i += 2) glow(ctx, points[i], points[i + 1], radius * 3.5, color, 0.3 * alpha);
  }
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
}
/**
 * A jagged crack from (x0, y0) to (x1, y1), with side splinters.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x0 start x
 * @param {number} y0 start y
 * @param {number} x1 end x
 * @param {number} y1 end y
 * @param {number} width width
 * @param {string} color the crack's color
 * @param {number} strength strength, 0 to 1
 */
export function crack(ctx, rng, x0, y0, x1, y1, width, color, strength) {
  const steps = 9,
    dx = x1 - x0,
    dy = y1 - y0,
    len = Math.sqrt(dx * dx + dy * dy) || 1,
    normalX = -dy / len,
    normalY = dx / len;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  for (let i = 1; i <= steps; i++) {
    const fraction = i / steps,
      offset = i === steps ? 0 : (rng.next() - 0.5) * len * 0.16;
    const pointX = x0 + dx * fraction + normalX * offset,
      pointY = y0 + dy * fraction + normalY * offset;
    ctx.lineTo(pointX, pointY);
    if (i < steps && rng.chance(0.5)) {
      const spurLength = len * (0.05 + rng.next() * 0.1),
        spurSide = rng.sign();
      ctx.lineTo(
        pointX + normalX * spurLength * spurSide + (dx / len) * spurLength * 0.5,
        pointY + normalY * spurLength * spurSide + (dy / len) * spurLength * 0.5,
      );
      ctx.moveTo(pointX, pointY);
    }
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = width;
  ctx.strokeStyle = rgba(color, strength);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
}
/**
 * Polygon from fractions: fractions = [unitX, unitY, ...] in units of size, x mirrored when mirror is -1, y up from the
 * foot. The jitter moves each corner a little, so carved stone is never ruler-straight.
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x foot x
 * @param {number} y foot y
 * @param {number} size unit size
 * @param {number} mirror 1, or -1 to mirror x
 * @param {number[]} fractions [unitX, unitY, ...] in units of size
 * @param {number} [jitter] jitter as a fraction of size (default 0.004)
 * @returns {number[]} [x, y, ...] in pixels
 */
export function stonePoly(rng, x, y, size, mirror, fractions, jitter) {
  const out = [],
    jitterAmount = jitter === undefined ? 0.004 : jitter;
  for (let i = 0; i < fractions.length; i += 2) {
    out.push(
      x + mirror * fractions[i] * size + (rng.next() - 0.5) * 2 * jitterAmount * size,
      y - fractions[i + 1] * size + (rng.next() - 0.5) * 2 * jitterAmount * size,
    );
  }
  return out;
}
/**
 * Adds a closed polygon to the current path, wound clockwise whichever way its points run, so that polygons that
 * overlap add up in a clip instead of cutting holes.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number[]} points [x0, y0, x1, y1, ...]
 */
function addPoly(ctx, points) {
  const count = points.length >> 1;
  let area = 0;
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    area += points[i * 2] * points[next * 2 + 1] - points[next * 2] * points[i * 2 + 1];
  }
  if (area >= 0) {
    ctx.moveTo(points[0], points[1]);
    for (let i = 1; i < count; i++) ctx.lineTo(points[i * 2], points[i * 2 + 1]);
  } else {
    ctx.moveTo(points[count * 2 - 2], points[count * 2 - 1]);
    for (let i = count - 2; i >= 0; i--) ctx.lineTo(points[i * 2], points[i * 2 + 1]);
  }
  ctx.closePath();
}
/**
 * Draws each part of carved stone with Paint.poly and measures them.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {StonePart[]} parts the parts, back to front
 * @param {{ lineWidth: number, shade: number, highlight: number }} style Paint.poly's outline width, shade and highlight
 * @returns {StoneBox} the box around all of them
 */
function drawParts(ctx, parts, style) {
  const box = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
  for (let i = 0; i < parts.length; i++) {
    const points = parts[i][0];
    Paint.poly(ctx, points, parts[i][1], style);
    for (let j = 0; j < points.length; j += 2) {
      if (points[j] < box.x0) box.x0 = points[j];
      if (points[j] > box.x1) box.x1 = points[j];
      if (points[j + 1] < box.y0) box.y0 = points[j + 1];
      if (points[j + 1] > box.y1) box.y1 = points[j + 1];
    }
  }
  return box;
}
/**
 * Weathers carved stone, inside its clip: shade away from the light, darker toward the foot, then dry-brush dabs across
 * it.
 * @param {CanvasRenderingContext2D} ctx the layer's context, clipped to the stone
 * @param {RandomGenerator} rng the layer's generator
 * @param {StoneBox} box the box around the stone
 * @param {string} base the tone the weathering is mixed from
 * @param {number} shade 0..1 extra shade on the far side
 */
function weather(ctx, rng, box, base, shade) {
  const { x0, y0, x1, y1 } = box,
    width = x1 - x0,
    height = y1 - y0;
  ctx.fillStyle = linearGradient(ctx, x0, y0, x1, y0 + height * 0.5, [
    0,
    rgba(lighten(base, 0.5), 0.14),
    0.4,
    rgba(base, 0),
    1,
    rgba(darken(base, 0.85), shade),
  ]);
  ctx.fillRect(x0, y0, width, height);
  ctx.fillStyle = linearGradient(ctx, 0, y0, 0, y1, [
    0,
    rgba(darken(base, 0.8), 0),
    0.6,
    rgba(darken(base, 0.8), 0),
    1,
    rgba(darken(base, 0.8), shade * 0.7),
  ]);
  ctx.fillRect(x0, y0, width, height);
  const count = Math.round((width * height) / 220);
  dabs(ctx, rng, count / 6, x0, y0, width, height, rgba(darken(base, 0.6), 0.1), {
    len: 26,
    width: 7,
    angle: 1.1,
    jitter: 0.5,
  });
  dabs(ctx, rng, count, x0, y0, width, height, rgba(darken(base, 0.7), 0.2), {
    len: 7,
    width: 1.2,
    angle: 1.2,
    jitter: 0.5,
  });
  dabs(ctx, rng, count, x0, y0, width, height, rgba(lighten(base, 0.6), 0.16), {
    len: 6,
    width: 1.1,
    angle: -0.62,
    jitter: 0.4,
  });
}
/**
 * What lies on carved stone, inside its clip: a row of soft lumps along the upper edge of each part that faces up.
 * @param {CanvasRenderingContext2D} ctx the layer's context, clipped to the stone
 * @param {RandomGenerator} rng the layer's generator
 * @param {StonePart[]} parts the parts; snow or moss settles on those whose third entry is set
 * @param {string} color the snow's or moss's color, with its strength
 */
function settle(ctx, rng, parts, color) {
  ctx.fillStyle = color;
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i][2]) continue;
    const points = parts[i][0],
      half = points.length >> 1;
    let topY = 1e9,
      leftX = 1e9,
      rightX = -1e9;
    for (let j = 0; j < half; j++) {
      if (points[j * 2 + 1] < topY) topY = points[j * 2 + 1];
      if (points[j * 2] < leftX) leftX = points[j * 2];
      if (points[j * 2] > rightX) rightX = points[j * 2];
    }
    ctx.beginPath();
    for (let cell = 0; cell < 7; cell++) {
      const cx = leftX + ((rightX - leftX) * (cell + rng.next())) / 7,
        radius = (rightX - leftX) * (0.12 + rng.next() * 0.12);
      ctx.moveTo(cx + radius, topY);
      ctx.ellipse(cx, topY + 1, radius, Math.max(2.5, (rightX - leftX) * 0.05 * (0.6 + rng.next())), 0, 0, TAU);
    }
    ctx.fill();
  }
}
/**
 * Carved stone: draws each part with Paint.poly, then weathers their union: shade away from the light, dry-brush dabs
 * across it, moss or snow lying on what faces up.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {StonePart[]} parts the parts, back to front
 * @param {StoneOptions} options { base (tone the weathering is mixed from), lineWidth, shade (0..1 extra shade on the far side),
 *   top (color lying on upper faces), topAlpha, veil (color), veilAlpha }
 */
export function stonework(ctx, rng, parts, options) {
  const box = drawParts(ctx, parts, { lineWidth: (options && options.lineWidth) || 1.6, shade: 0.34, highlight: 0.2 });
  const base = (options && options.base) || parts[0][1];
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < parts.length; i++) addPoly(ctx, parts[i][0]);
  ctx.clip();
  weather(ctx, rng, box, base, options && options.shade !== undefined ? options.shade : 0.34);
  if (options && options.top) {
    settle(ctx, rng, parts, rgba(options.top, options.topAlpha === undefined ? 0.5 : options.topAlpha));
  }
  if (options && options.veil) {
    ctx.fillStyle = rgba(options.veil, options.veilAlpha === undefined ? 0.3 : options.veilAlpha);
    ctx.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
  }
  ctx.restore();
}
/**
 * The lantern-eye: one carved niche with an arched head, and one warm light standing in it. Never two eyes, never a
 * mouth.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} x middle of the niche, x
 * @param {number} y middle of the niche, y
 * @param {number} radius half its width
 * @param {string} stone the stone's color
 * @param {string} eye the light's color
 * @param {number} lightLeft how much light is left, 0 to 1
 * @param {boolean | number} [look] truthy when the light sits low in the niche (the head is bowed)
 */
export function eyeNiche(ctx, x, y, radius, stone, eye, lightLeft, look) {
  ctx.fillStyle = darken(stone, 0.8);
  ctx.beginPath();
  ctx.moveTo(x - radius, y + radius * 1.1);
  ctx.lineTo(x - radius, y - radius * 0.3);
  ctx.quadraticCurveTo(x - radius, y - radius * 1.35, x, y - radius * 1.5);
  ctx.quadraticCurveTo(x + radius, y - radius * 1.35, x + radius, y - radius * 0.3);
  ctx.lineTo(x + radius, y + radius * 1.1);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = Math.max(1, radius * 0.16);
  ctx.strokeStyle = rgba(Paint.outlineOf(stone), 0.8);
  ctx.stroke();
  ctx.strokeStyle = rgba(lighten(stone, 0.35), 0.55);
  ctx.beginPath();
  ctx.moveTo(x - radius * 1.35, y + radius * 1.2);
  ctx.lineTo(x + radius * 1.35, y + radius * 1.2);
  ctx.stroke();
  if (lightLeft > 0) {
    const glowY = y + (look ? radius * 0.35 : 0);
    glow(ctx, x, glowY, radius * 4.6, eye, 0.45 * lightLeft);
    ctx.fillStyle = rgba(eye, lightLeft);
    ctx.beginPath();
    ctx.ellipse(x, glowY + radius * 0.12, radius * 0.5, radius * 0.78, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rgba(HERO.flame, lightLeft);
    ctx.beginPath();
    ctx.ellipse(x, glowY + radius * 0.3, radius * 0.22, radius * 0.42, 0, 0, TAU);
    ctx.fill();
  }
}
/**
 * Oathstone, standing guard: a standing stone that learned to keep watch. One mass of hewn rock growing out of the
 * hill (no legs: a cleft in its foot), a broad chest of fitted blocks round a keystone heart, two shoulders like
 * boulders, the left one bigger, a leaning capstone for a head sunk between them with the lantern-eye in its niche,
 * and long arms of stacked stones that end in big hands near the ground.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} x middle of its foot, x
 * @param {number} y foot y
 * @param {number} height full height
 * @param {OathOptions} options { stone, rune (color), runeAlpha: 0..1 (0 = dark cuts), eye (color), eyeAlpha: 0..1, crack (color or
 *   null), crackAlpha, far (small: no runes, seams or chips), top (moss or snow lying on it), topAlpha, veil,
 *   veilAlpha, shade (see stonework), heart (color of the light in the heart's crack), heartAlpha, bow: 0..1 (head and
 *   near shoulder sunk, toward its left), grass (color of tufts on shoulders and head) }
 * @returns {{ cx: number, cy: number, eyeX: number, eyeY: number }} the heart (cx, cy) and the lantern-eye (ex, ey)
 */
export function oathstone(ctx, rng, x, y, height, options) {
  const stone = options.stone || mix(HEARTHGLADE.alternate, HEARTHGLADE.light, 0.45),
    bow = options.bow || 0;
  const darker = darken(stone, 0.08),
    darkest = darken(stone, 0.2),
    jitter = options.far ? 0.004 : 0.007;
  /**
   * A polygon of Oathstone, from fractions (see stonePoly).
   * @param {number} mirror 1, or -1 to mirror x
   * @param {number[]} fractions [unitX, unitY, ...] in units of the height
   * @returns {number[]} [x, y, ...] in pixels
   */
  const poly = function (mirror, fractions) {
    return stonePoly(rng, x, y, height, mirror, fractions, jitter);
  };
  /** @type {StonePart[]} */
  const parts = [];
  /**
   * Adds an arm of stacked stones to the parts.
   * @param {number} side 1, or -1 to mirror x
   * @param {string} tone the stones' tone
   * @param {number} dy how far the arm hangs lower, in units of the height
   */
  const arm = function (side, tone, dy) {
    parts.push([
      poly(side, [
        0.3,
        0.66 - dy,
        0.42,
        0.65 - dy,
        0.45,
        0.55 - dy,
        0.445,
        0.44 - dy,
        0.39,
        0.41 - dy,
        0.315,
        0.43 - dy,
      ]),
      tone,
    ]);
    parts.push([
      poly(side, [
        0.305,
        0.445 - dy,
        0.39,
        0.42 - dy,
        0.465,
        0.435 - dy,
        0.5,
        0.34 - dy,
        0.525,
        0.235 - dy,
        0.45,
        0.2 - dy,
        0.335,
        0.215 - dy,
        0.3,
        0.33 - dy,
      ]),
      darken(tone, 0.06),
    ]);
    for (let i = 0; i < 3; i++) {
      const x0 = 0.368 + i * 0.064,
        foot = i === 1 ? 0.01 : 0.024;
      parts.push([
        poly(side, [x0, 0.1 - dy, x0 + 0.058, 0.1 - dy, x0 + 0.052, foot, x0 + 0.008, foot + 0.005]),
        i % 2 ? tone : darken(tone, 0.08),
      ]);
    }
    parts.push([
      poly(side, [0.335, 0.17 - dy, 0.358, 0.1 - dy, 0.34, 0.045, 0.3, 0.052, 0.29, 0.125 - dy]),
      darken(tone, 0.1),
    ]);
    parts.push([
      poly(side, [
        0.325,
        0.23 - dy,
        0.45,
        0.215 - dy,
        0.545,
        0.21 - dy,
        0.575,
        0.13 - dy,
        0.55,
        0.086 - dy,
        0.355,
        0.082 - dy,
        0.318,
        0.13 - dy,
      ]),
      lighten(tone, 0.03),
    ]);
  };
  arm(1, darkest, 0.03 + bow * 0.01);
  arm(-1, darker, bow * 0.03);
  // the rock it grows from, and the body
  parts.push([
    poly(1, [-0.33, 0, -0.3, 0.07, -0.25, 0.14, -0.19, 0.24, 0.2, 0.25, 0.27, 0.13, 0.31, 0.06, 0.345, 0]),
    darkest,
  ]);
  parts.push([poly(1, [-0.36, 0, -0.335, 0.045, -0.27, 0.06, -0.235, 0]), darken(stone, 0.26), 1]);
  parts.push([poly(1, [0.2, 0, 0.23, 0.05, 0.3, 0.07, 0.36, 0.03, 0.37, 0]), darken(stone, 0.26), 1]);
  parts.push([poly(1, [-0.19, 0.23, -0.225, 0.34, -0.25, 0.44, 0.255, 0.44, 0.235, 0.33, 0.2, 0.24]), darker]);
  parts.push([
    poly(1, [-0.25, 0.43, -0.3, 0.56, -0.285, 0.7, -0.22, 0.81, 0.21, 0.8, 0.285, 0.7, 0.3, 0.56, 0.255, 0.43]),
    stone,
  ]);
  // head: a capstone, leaning; bowed, it leans further and sinks
  const headAngle = 0.07 + bow * 0.4,
    headCos = Math.cos(headAngle),
    headSin = Math.sin(headAngle),
    headSink = 0.03 + bow * 0.045;
  /**
   * A point of the head, turned as the head leans and sunk as it bows.
   * @param {number} unitX x in units of the height
   * @param {number} unitY y in units of the height
   * @returns {number[]} [unitX, unitY], turned
   */
  const turnHead = function (unitX, unitY) {
    const dy = unitY - 0.79;
    return [unitX * headCos - dy * headSin, 0.79 + unitX * headSin + dy * headCos - headSink];
  };
  const head = [-0.11, 0.77, -0.15, 0.85, -0.135, 0.93, -0.06, 0.995, 0.045, 0.99, 0.11, 0.935, 0.13, 0.86, 0.1, 0.77],
    headPoints = [];
  for (let i = 0; i < head.length; i += 2) {
    const point = turnHead(head[i], head[i + 1]);
    headPoints.push(point[0], point[1]);
  }
  parts.push([poly(1, headPoints), lighten(stone, 0.02), 1]);
  parts.push([
    poly(1, [0.16, 0.76, 0.24, 0.826, 0.35, 0.812, 0.415, 0.74, 0.425, 0.66, 0.37, 0.6, 0.27, 0.598, 0.18, 0.665]),
    darker,
    1,
  ]);
  const sink = bow * 0.045;
  parts.push([
    poly(-1, [
      0.13,
      0.79 - sink,
      0.19,
      0.885 - sink,
      0.31,
      0.905 - sink,
      0.43,
      0.845 - sink,
      0.485,
      0.735 - sink,
      0.45,
      0.63 - sink,
      0.33,
      0.6 - sink,
      0.2,
      0.655 - sink,
    ]),
    lighten(stone, 0.03),
    1,
  ]);
  const lineWidth = options.far ? 1.1 : Math.max(1.6, height * 0.006);
  stonework(ctx, rng, parts, {
    base: stone,
    lineWidth,
    shade: options.shade,
    top: options.top,
    topAlpha: options.topAlpha,
    veil: options.veil,
    veilAlpha: options.veilAlpha,
  });
  const line = Paint.outlineOf(stone),
    cx = x,
    cy = y - height * 0.628;
  /**
   * A fraction of the height across, in px.
   * @param {number} fraction the fraction
   * @returns {number} the x
   */
  const atX = function (fraction) {
    return x + fraction * height;
  };
  /**
   * A fraction of the height up, in px.
   * @param {number} fraction the fraction
   * @returns {number} the y
   */
  const atY = function (fraction) {
    return y - fraction * height;
  };
  if (!options.far) {
    // joints between the fitted blocks, the cleft in the foot, chips: nothing here was machined
    ctx.strokeStyle = rgba(line, 0.5);
    ctx.lineWidth = Math.max(1, height * 0.005);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    /**
     * Adds a seam to the path: a line through points given in units of the height, each a little off.
     * @param {number[]} points [unitX, unitY, ...]
     */
    const seam = function (points) {
      ctx.moveTo(atX(points[0]), atY(points[1]));
      for (let i = 2; i < points.length; i += 2) {
        ctx.lineTo(atX(points[i] + (rng.next() - 0.5) * 0.008), atY(points[i + 1] + (rng.next() - 0.5) * 0.008));
      }
    };
    seam([-0.076, 0.632, -0.17, 0.6, -0.285, 0.605]);
    seam([0.078, 0.635, 0.19, 0.615, 0.295, 0.6]);
    seam([-0.055, 0.705, -0.09, 0.75, -0.13, 0.79]);
    seam([0.055, 0.705, 0.1, 0.76, 0.12, 0.795]);
    seam([0.003, 0.545, -0.01, 0.5, 0.012, 0.44]);
    seam([-0.17, 0.6, -0.15, 0.5, -0.16, 0.435]);
    seam([0.19, 0.615, 0.17, 0.52, 0.18, 0.44]);
    seam([-0.24, 0.335, -0.1, 0.325, 0.05, 0.34, 0.24, 0.325]);
    seam([-0.1, 0.325, -0.09, 0.26, -0.11, 0.2]);
    seam([0.12, 0.33, 0.13, 0.27, 0.11, 0.205]);
    ctx.stroke();
    ctx.strokeStyle = rgba(darken(stone, 0.8), 0.8);
    ctx.lineWidth = Math.max(1.5, height * 0.012);
    ctx.beginPath();
    seam([0.0, 0.0, 0.008, 0.1, -0.006, 0.19, 0.004, 0.27]);
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    ctx.fillStyle = rgba(darken(stone, 0.7), 0.45);
    ctx.beginPath();
    for (let i = 0; i < 9; i++) {
      const pitX = atX((rng.next() - 0.5) * 0.44),
        pitY = atY(0.24 + rng.next() * 0.5),
        radius = height * (0.008 + rng.next() * 0.01),
        angle = rng.next() * TAU;
      ctx.moveTo(pitX + Math.cos(angle) * radius, pitY + Math.sin(angle) * radius);
      ctx.lineTo(pitX + Math.cos(angle + 2.2) * radius, pitY + Math.sin(angle + 2.2) * radius * 0.6);
      ctx.lineTo(pitX + Math.cos(angle + 4) * radius * 0.7, pitY + Math.sin(angle + 4) * radius);
      ctx.closePath();
    }
    ctx.fill();
    ctx.fillStyle = rgba(mix(THORNWOOD.detail, lighten(stone, 0.3), 0.5), 0.2);
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const pitX = atX((rng.next() - 0.5) * 0.5),
        pitY = atY(0.3 + rng.next() * 0.45),
        radius = height * (0.006 + rng.next() * 0.012);
      ctx.moveTo(pitX + radius, pitY);
      ctx.ellipse(pitX, pitY, radius, radius * 0.7, rng.next() * 3, 0, TAU);
    }
    ctx.fill();
  }
  // the heart: a keystone, point down, that every other block leans on; a paler stone from under Glimmerdeep
  Paint.poly(
    ctx,
    poly(1, [-0.055, 0.705, 0.055, 0.705, 0.078, 0.635, 0.003, 0.545, -0.076, 0.632]),
    mix(lighten(stone, 0.09), GLIMMERDEEP.light, 0.25),
    { lineWidth, shade: 0.3, highlight: 0.2 },
  );
  if (options.heart) {
    const heartAlpha = options.heartAlpha === undefined ? 1 : options.heartAlpha;
    glow(ctx, cx, cy, height * 0.17, options.heart, 0.5 * heartAlpha);
    crack(
      ctx,
      rng,
      atX(-0.04),
      atY(0.69),
      atX(0.03),
      atY(0.57),
      Math.max(1.4, height * 0.012),
      options.heart,
      heartAlpha,
    );
    crack(ctx, rng, atX(-0.04), atY(0.69), atX(0.03), atY(0.57), Math.max(0.8, height * 0.005), HERO.flame, heartAlpha);
  }
  // the lantern-eye
  const eye = turnHead(-0.008, 0.878),
    eyeX = atX(eye[0]),
    eyeY = atY(eye[1]);
  eyeNiche(
    ctx,
    eyeX,
    eyeY,
    height * (options.far ? 0.036 : 0.032),
    stone,
    options.eye || HERO.gold,
    options.eyeAlpha || 0,
    bow > 0.5,
  );
  // runes: every Lampwright cut one. Lines of them over the chest and the backs of the hands.
  const runeColor = options.rune || HEARTHGLADE.accent,
    runeAlpha = options.runeAlpha === undefined ? 1 : options.runeAlpha,
    runeSize = height * 0.014;
  if (!options.far) {
    runes(ctx, rng, atX(-0.15), atY(0.745), atX(-0.215), atY(0.5), 4, runeSize, runeColor, runeAlpha, stone);
    runes(ctx, rng, atX(0.15), atY(0.75), atX(0.225), atY(0.5), 4, runeSize, runeColor, runeAlpha * 0.8, stone);
    runes(ctx, rng, atX(0.0), atY(0.49), atX(0.005), atY(0.37), 3, runeSize, runeColor, runeAlpha * 0.9, stone);
    runes(ctx, rng, cx, cy, cx, cy, 1, runeSize * 1.5, runeColor, options.heart ? 0 : runeAlpha, lighten(stone, 0.09));
    runes(
      ctx,
      rng,
      atX(-0.39),
      atY(0.155 - bow * 0.03),
      atX(-0.5),
      atY(0.15 - bow * 0.03),
      3,
      runeSize,
      runeColor,
      runeAlpha * 0.9,
      stone,
    );
    runes(ctx, rng, atX(0.39), atY(0.125), atX(0.5), atY(0.12), 3, runeSize, runeColor, runeAlpha * 0.7, stone);
  } else if (runeAlpha > 0) glow(ctx, cx, cy, height * 0.13, runeColor, 0.3 * runeAlpha);
  if (options.grass) {
    ctx.strokeStyle = options.grass;
    ctx.lineWidth = Math.max(1, height * 0.005);
    ctx.lineCap = 'round';
    ctx.beginPath();
    /**
     * Adds a tuft of four blades to the path.
     * @param {number} unitX its x in units of the height
     * @param {number} unitY its y in units of the height
     */
    const tuft = function (unitX, unitY) {
      for (let i = 0; i < 4; i++) {
        const bladeX = atX(unitX + (i - 1.5) * 0.012);
        ctx.moveTo(bladeX, atY(unitY));
        ctx.quadraticCurveTo(
          bladeX + (i - 1.5) * height * 0.006,
          atY(unitY + 0.02),
          bladeX + (i - 1.5) * height * 0.014,
          atY(unitY + 0.03 + rng.next() * 0.02),
        );
      }
    };
    tuft(-0.3, 0.9);
    tuft(-0.42, 0.84);
    tuft(0.3, 0.815);
    tuft(-0.05, 0.96);
    tuft(0.39, 0.76);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  if (options.crack) {
    crack(
      ctx,
      rng,
      atX(-0.14),
      atY(0.77),
      atX(0.1),
      atY(0.5),
      Math.max(2, height * 0.012),
      options.crack,
      options.crackAlpha === undefined ? 1 : options.crackAlpha,
    );
  }
  return { cx, cy, eyeX, eyeY };
}
/**
 * Finish a layer: one pass of the game's brush grain over what is painted.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} width layer width
 * @param {number} height layer height
 * @param {RandomGenerator} rng the layer's generator
 * @param {number} [amount] grain amount (default 0.5)
 */
export function finish(ctx, width, height, rng, amount) {
  Paint.grain(ctx, 0, 0, width, height, rng, amount === undefined ? 0.5 : amount);
}
