// The game's paint helpers (ARCHITECTURE 3.7). Names and signatures are fixed; the bodies belong
// to the art. All game code draws with these, so this file is the game's hand.
//
// STYLE NOTE for everyone who paints with this file (objects, enemies, bosses, panels):
//   1. Light comes from the upper left. Shade with Paint.blob and Paint.poly, not with gradients of your own.
//   2. Never black or white: Paint.darken and Paint.lighten. Outline = Paint.outlineOf(fill), 2 px.
//   3. Colors only from Palette. Hero gold, ember and flame belong to the player's own light, nothing else.
//   4. Solid things sit on Paint.shadow. Lights get Paint.glow at about three times the visible radius.
//   5. Finish static art with one Paint.grain (0.5 smooth, 1 standard, 1.5 rough). Never per frame.
//
// The look (DESIGN 9, ARCHITECTURE 7.4):
//   - Light falls from the upper left. Shapes are shaded in three soft bands (lit, local, shade)
//     with a thin band of bounced light on the far edge, not an airbrushed ramp.
//   - Tones never run to black or white. Darks lean to a plum ink, lights to a warm cream, so shade
//     is cooler than light everywhere and five regions still look like one painting.
//   - The outline is the local color taken 70% of the way to that ink. 2 px at 1x.
//   - Solid things sit on a soft contact shadow. Static art gets a little brush grain.
//
// Cost: the color functions are pure and build strings, so call them while painting a sprite, a
// tile or a panel, not in a per-frame hook. blob and poly keep their gradients and tones in a
// small cache keyed by fill, so repeating a color costs no new gradient. shadow, glow and grain
// draw cached stamps (shadow one, grain two, made on first use). With { shade: 0, highlight: 0 } blob
// and poly fill flat and touch no gradient at all. Nothing here touches the DOM at import; the
// five color functions never do.

import { Rng } from '../core/rng.js';
import { ctx2d, makeCanvas, Sprites } from './sprites.js';
import { TAU } from '../core/mathx.js';

// The two anchors every tone is pulled toward.
const INK_RED = 29,
  INK_GREEN = 21,
  INK_BLUE = 38; // #1d1526  plum ink: the darkest dark
const CREAM_RED = 255,
  CREAM_GREEN = 244,
  CREAM_BLUE = 220; // #fff4dc  warm cream: the lightest light
const INK = '#1d1526';
const CREAM = '#fff4dc';
const SHADOW_RGB = '20,13,28'; // contact shadows: ink, a touch deeper

// Direction the light travels, upper left to lower right (unit vector).
const LIGHT_X = 0.6,
  LIGHT_Y = 0.8;
const LIGHT_ANGLE = Math.atan2(LIGHT_Y, LIGHT_X);

/** @type {string[]} a byte as two hex digits */
const HEX = [];
for (let i = 0; i < 256; i++) HEX.push((i < 16 ? '0' : '') + i.toString(16));

// ---------------------------------------------------------------- color math (pure)

let parsedRed = 0,
  parsedGreen = 0,
  parsedBlue = 0; // result of the last parse

/**
 * The value of one hex digit.
 * @param {number} code a character code
 * @returns {number} 0 to 15, or -1 when it is not a hex digit
 */
function nibble(code) {
  if (code >= 48 && code <= 57) return code - 48; // 0-9
  if (code >= 97 && code <= 102) return code - 87; // a-f
  if (code >= 65 && code <= 70) return code - 55; // A-F
  return -1;
}

/**
 * Reads '#rgb' or '#rrggbb' into parsedRed, parsedGreen, parsedBlue (module state, so no allocation). Anything else is not an error in play:
 * it reads as a neutral stone gray.
 * @param {unknown} hex the color
 * @returns {boolean} true when it parsed
 */
function parse(hex) {
  if (typeof hex === 'string' && hex.startsWith('#')) {
    if (hex.length === 7) {
      const redHigh = nibble(hex.charCodeAt(1)),
        redLow = nibble(hex.charCodeAt(2)),
        greenHigh = nibble(hex.charCodeAt(3));
      const greenLow = nibble(hex.charCodeAt(4)),
        blueHigh = nibble(hex.charCodeAt(5)),
        blueLow = nibble(hex.charCodeAt(6));
      if ((redHigh | redLow | greenHigh | greenLow | blueHigh | blueLow) >= 0) {
        parsedRed = redHigh * 16 + redLow;
        parsedGreen = greenHigh * 16 + greenLow;
        parsedBlue = blueHigh * 16 + blueLow;
        return true;
      }
    } else if (hex.length === 4) {
      const redNibble = nibble(hex.charCodeAt(1)),
        greenNibble = nibble(hex.charCodeAt(2)),
        blueNibble = nibble(hex.charCodeAt(3));
      if ((redNibble | greenNibble | blueNibble) >= 0) {
        parsedRed = redNibble * 17;
        parsedGreen = greenNibble * 17;
        parsedBlue = blueNibble * 17;
        return true;
      }
    }
  }
  parsedRed = 128;
  parsedGreen = 122;
  parsedBlue = 134;
  return false;
}

// unit and byte stay local rather than use the shared clamp: they also turn NaN into 0, which clamp passes through.
/**
 * Keeps a value in 0..1; NaN gives 0.
 * @param {number} value the value
 * @returns {number} the kept value
 */
function unit(value) {
  return value > 0 ? (value < 1 ? value : 1) : 0;
}
/**
 * Rounds a value to a color byte, 0 to 255; NaN gives 0.
 * @param {number} value the value
 * @returns {number} the byte
 */
function byte(value) {
  return value > 0 ? (value < 255 ? Math.round(value) : 255) : 0;
}
/**
 * Formats three channels as '#rrggbb'.
 * @param {number} red red, 0 to 255 (rounded and kept in range)
 * @param {number} green green
 * @param {number} blue blue
 * @returns {string} the color
 */
function toHex(red, green, blue) {
  return '#' + HEX[byte(red)] + HEX[byte(green)] + HEX[byte(blue)];
}

/**
 * Blends two colors straight in sRGB.
 * @param {string} from the color at fraction = 0
 * @param {string} to the color at fraction = 1
 * @param {number} fraction 0 to 1 (kept in range)
 * @returns {string} '#rrggbb'
 */
function mix(from, to, fraction) {
  fraction = unit(fraction);
  parse(from);
  const red = parsedRed,
    green = parsedGreen,
    blue = parsedBlue;
  parse(to);
  return toHex(
    red + (parsedRed - red) * fraction,
    green + (parsedGreen - green) * fraction,
    blue + (parsedBlue - blue) * fraction,
  );
}

/**
 * Moves a color toward the plum ink. Shade leans cool and never reaches black.
 * @param {string} hex the color
 * @param {number} amount 0 leaves it alone, 1 is the ink
 * @returns {string} '#rrggbb'
 */
function darken(hex, amount) {
  amount = unit(amount);
  parse(hex);
  return toHex(
    parsedRed + (INK_RED - parsedRed) * amount,
    parsedGreen + (INK_GREEN - parsedGreen) * amount,
    parsedBlue + (INK_BLUE - parsedBlue) * amount,
  );
}

/**
 * Moves a color toward the warm cream. Light leans warm and never reaches white.
 * @param {string} hex the color
 * @param {number} amount 0 leaves it alone, 1 is the cream
 * @returns {string} '#rrggbb'
 */
function lighten(hex, amount) {
  amount = unit(amount);
  parse(hex);
  return toHex(
    parsedRed + (CREAM_RED - parsedRed) * amount,
    parsedGreen + (CREAM_GREEN - parsedGreen) * amount,
    parsedBlue + (CREAM_BLUE - parsedBlue) * amount,
  );
}

/**
 * How light a color reads: its relative luminance with the Rec. 709 weights on the sRGB channels, no gamma step.
 * @param {string} hex the color, '#rgb' or '#rrggbb'
 * @returns {number} 0 (black) to 1 (white); 0 for a color that does not parse
 */
function luma(hex) {
  if (!parse(hex)) return 0;
  return (0.2126 * parsedRed + 0.7152 * parsedGreen + 0.0722 * parsedBlue) / 255;
}

/**
 * A color with alpha, as a CSS rgba() string.
 * @param {string} hex the color
 * @param {number} alpha alpha, 0 to 1 (kept in range, three decimals)
 * @returns {string} 'rgba(r,g,b,a)'
 */
function rgba(hex, alpha) {
  parse(hex);
  return 'rgba(' + parsedRed + ',' + parsedGreen + ',' + parsedBlue + ',' + Math.round(unit(alpha) * 1000) / 1000 + ')';
}

/**
 * The outline color for a fill (DESIGN 9): the local color at 70% darkness. The color keeps its hue (its
 * saturation is lifted a little first, so the line reads as a deep version of the color and not as gray) and goes
 * 70% of the way to the ink. It can never be black: the floor is #140f1b.
 * @param {string} hex the fill
 * @returns {string} '#rrggbb'
 */
function outlineOf(hex) {
  parse(hex);
  const bright = 0.299 * parsedRed + 0.587 * parsedGreen + 0.114 * parsedBlue;
  const red = byte(bright + (parsedRed - bright) * 1.3),
    green = byte(bright + (parsedGreen - bright) * 1.3),
    blue = byte(bright + (parsedBlue - bright) * 1.3);
  return toHex(red * 0.3 + INK_RED * 0.7, green * 0.3 + INK_GREEN * 0.7, blue * 0.3 + INK_BLUE * 0.7);
}

// ---------------------------------------------------------------- tone cache

/**
 * A fill's cached tones: whether it parsed, its outline color, and its gradient sets keyed by shade and highlight.
 * @typedef {{ ok: boolean, out: string, sets: Map<number, ToneSet> }} Tones
 */

// fill → Tones. Bounded: emptied when it reaches its cap.
const TONES = new Map();
const TONES_CAP = 384;
let toneSets = 0;

/**
 * The cached tones of a fill: whether it parsed, its outline, and its shade/highlight sets.
 * @param {string} fill the fill color
 * @returns {Tones} the tones
 */
function tonesOf(fill) {
  let tones = TONES.get(fill);
  if (tones === undefined) {
    if (TONES.size >= TONES_CAP || toneSets >= TONES_CAP * 3) {
      TONES.clear();
      toneSets = 0;
    }
    const ok = parse(fill);
    tones = { ok, out: ok ? outlineOf(fill) : INK, sets: new Map() };
    TONES.set(fill, tones);
  }
  return tones;
}

/**
 * The gradients and edge colors of one fill at one shade and highlight strength: round for round forms (in the unit
 * circle's space), flat for flat-sided forms (bands across the light, 0 nearest it), the lit and shaded edges, the
 * gloss (null below highlight 0.35) and the outline on the lit side.
 * @typedef {{ round: CanvasGradient, flat: CanvasGradient, edgeLit: string, edgeShade: string, gloss: string | null,
 *   outLit: string }} ToneSet
 */
/**
 * The cached gradient set of a fill for one shade and highlight strength.
 * @param {CanvasRenderingContext2D} ctx a context to make the gradients with
 * @param {Tones} tones the fill's tones (tonesOf)
 * @param {string} fill the fill color
 * @param {number} shade shade strength, 0 to 1
 * @param {number} highlight highlight strength, 0 to 1
 * @returns {ToneSet} the tone set
 */
function toneSet(ctx, tones, fill, shade, highlight) {
  const key = Math.round(shade * 200) * 1000 + Math.round(highlight * 200);
  let tone = tones.sets.get(key);
  if (tone === undefined) {
    const lit = lighten(fill, highlight);
    const shaded = darken(fill, shade);
    const deep = darken(fill, unit(shade * 1.45));
    const bounce = mix(shaded, fill, 0.55);

    // Round forms: rings around a point up and left of center, in the unit circle's own space.
    const radial = ctx.createRadialGradient(-0.34, -0.42, 0.04, -0.34, -0.42, 1.66);
    radial.addColorStop(0, lit);
    radial.addColorStop(0.2, lit);
    radial.addColorStop(0.36, fill);
    radial.addColorStop(0.56, fill);
    radial.addColorStop(0.7, shaded);
    radial.addColorStop(0.86, deep);
    radial.addColorStop(0.94, deep);
    radial.addColorStop(1, bounce);

    // Flat-sided forms: bands across the light's direction, 0 = nearest the light.
    const linear = ctx.createLinearGradient(0, 0, 1, 0);
    linear.addColorStop(0, lit);
    linear.addColorStop(0.16, lit);
    linear.addColorStop(0.4, fill);
    linear.addColorStop(0.62, fill);
    linear.addColorStop(0.86, shaded);
    linear.addColorStop(1, deep);

    tone = {
      round: radial,
      flat: linear,
      edgeLit: rgba(lighten(fill, unit(highlight * 2.4 + 0.08)), unit(0.35 + highlight * 1.6)),
      edgeShade: rgba(darken(fill, unit(shade * 1.9 + 0.08)), unit(0.3 + shade * 1.2)),
      gloss: highlight >= 0.35 ? rgba(CREAM, unit((highlight - 0.2) * 1.6)) : null,
      outLit: mix(tones.out, lit, 0.42),
    };
    tones.sets.set(key, tone);
    toneSets++;
  }
  return tone;
}

// ---------------------------------------------------------------- paths and shapes

/**
 * Begins a new closed rounded-rectangle path; the caller fills or strokes it. A negative width or height is flipped,
 * and the radius is kept to half the shorter side.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x left
 * @param {number} y top
 * @param {number} width width
 * @param {number} height height
 * @param {number} radius corner radius
 */
function roundedRect(ctx, x, y, width, height, radius) {
  if (width < 0) {
    x += width;
    width = -width;
  }
  if (height < 0) {
    y += height;
    height = -height;
  }
  const maxRadius = (width < height ? width : height) / 2;
  radius = radius > 0 ? (radius < maxRadius ? radius : maxRadius) : 0;
  ctx.beginPath();
  if (radius === 0) {
    ctx.rect(x, y, width, height);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.arc(x + width - radius, y + radius, radius, -Math.PI / 2, 0);
  ctx.lineTo(x + width, y + height - radius);
  ctx.arc(x + width - radius, y + height - radius, radius, 0, Math.PI / 2);
  ctx.lineTo(x + radius, y + height);
  ctx.arc(x + radius, y + height - radius, radius, Math.PI / 2, Math.PI);
  ctx.lineTo(x, y + radius);
  ctx.arc(x + radius, y + radius, radius, Math.PI, Math.PI * 1.5);
  ctx.closePath();
}

/**
 * @typedef {object} ShapeOptions Options of blob and poly.
 * @property {boolean} [outline] draw the outline (default true)
 * @property {number} [shade] shade strength, 0 to 1 (default 0.25)
 * @property {number} [highlight] highlight strength, 0 to 1 (default 0.2); 0.35 or more also lays a gloss dab on a blob
 * @property {number} [lineWidth] outline width, px (default 2)
 */

/**
 * A shaded ellipse, lit from the upper left, outlined. A highlight of 0.35 or more also lays a small gloss dab (glass,
 * glaze, wet things, eyes). Nothing is drawn unless both radii are positive.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} cx center x
 * @param {number} cy center y
 * @param {number} radiusX x radius
 * @param {number} radiusY y radius
 * @param {string} fill the local color
 * @param {ShapeOptions} [options] outline, shade, highlight and line width
 */
function blob(ctx, cx, cy, radiusX, radiusY, fill, options) {
  if (!(radiusX > 0 && radiusY > 0)) return;
  let outline = true,
    shade = 0.25,
    highlight = 0.2,
    lineWidth = 2;
  if (options) {
    if (options.outline === false) outline = false;
    if (options.shade !== undefined) shade = unit(options.shade);
    if (options.highlight !== undefined) highlight = unit(options.highlight);
    if (options.lineWidth !== undefined) lineWidth = options.lineWidth;
  }
  const tones = tonesOf(fill);
  ctx.beginPath();
  ctx.ellipse(cx, cy, radiusX, radiusY, 0, 0, TAU);
  if (tones.ok && (shade > 0 || highlight > 0)) {
    const tone = toneSet(ctx, tones, fill, shade, highlight);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(radiusX, radiusY);
    ctx.fillStyle = tone.round;
    ctx.fill();
    ctx.restore();
    const small = radiusX < radiusY ? radiusX : radiusY;
    if (tone.gloss !== null && small >= 4) {
      ctx.save();
      ctx.translate(cx - radiusX * 0.4, cy - radiusY * 0.46);
      ctx.rotate(-0.62);
      ctx.beginPath();
      ctx.ellipse(0, 0, radiusX * 0.2 + 0.4, radiusY * 0.1 + 0.3, 0, 0, TAU);
      ctx.fillStyle = tone.gloss;
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.ellipse(cx, cy, radiusX, radiusY, 0, 0, TAU);
    }
    if (outline && lineWidth > 0) {
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = tones.out;
      ctx.stroke();
      if (small >= 6) {
        // The line thins toward the light: a softer stroke over the upper-left arc.
        ctx.beginPath();
        ctx.ellipse(cx, cy, radiusX, radiusY, 0, Math.PI * 1.02, Math.PI * 1.62);
        ctx.lineCap = 'round';
        ctx.strokeStyle = tone.outLit;
        ctx.stroke();
        ctx.lineCap = 'butt';
      }
    }
    return;
  }
  ctx.fillStyle = fill;
  ctx.fill();
  if (outline && lineWidth > 0) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = tones.out;
    ctx.stroke();
  }
}

/**
 * A shaded, outlined polygon. Edges that face the light get a thin lit bevel inside the line, edges that face away a
 * thin dark one.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number[]} points the corners, [x0, y0, x1, y1, ...], either winding
 * @param {string} fill the local color
 * @param {ShapeOptions} [options] the same options as blob
 */
function poly(ctx, points, fill, options) {
  const count = points.length >> 1;
  if (count < 3) return;
  let outline = true,
    shade = 0.25,
    highlight = 0.2,
    lineWidth = 2;
  if (options) {
    if (options.outline === false) outline = false;
    if (options.shade !== undefined) shade = unit(options.shade);
    if (options.highlight !== undefined) highlight = unit(options.highlight);
    if (options.lineWidth !== undefined) lineWidth = options.lineWidth;
  }
  const tones = tonesOf(fill);

  let alongMin = Infinity,
    alongMax = -Infinity,
    area = 0;
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const x = points[i * 2],
      y = points[i * 2 + 1];
    const next = i + 1 === count ? 0 : i + 1;
    area += x * points[next * 2 + 1] - points[next * 2] * y;
    const along = x * LIGHT_X + y * LIGHT_Y;
    if (along < alongMin) alongMin = along;
    if (along > alongMax) alongMax = along;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();

  const span = alongMax - alongMin;
  if (tones.ok && (shade > 0 || highlight > 0) && span > 0.5) {
    const tone = toneSet(ctx, tones, fill, shade, highlight);
    ctx.save();
    ctx.translate(LIGHT_X * alongMin, LIGHT_Y * alongMin);
    ctx.rotate(LIGHT_ANGLE);
    ctx.scale(span, span);
    ctx.fillStyle = tone.flat;
    ctx.fill();
    ctx.restore();

    // Bevels, when the shape is big enough to carry them.
    if (maxX - minX >= 9 && maxY - minY >= 9) {
      const wind = area >= 0 ? 1 : -1; // +1: clockwise on screen (y down)
      const inset = (outline ? lineWidth * 0.5 : 0) + 0.8;
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      for (let pass = 0; pass < 2; pass++) {
        let any = false;
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          const next = i + 1 === count ? 0 : i + 1;
          const x0 = points[i * 2],
            y0 = points[i * 2 + 1],
            x1 = points[next * 2],
            y1 = points[next * 2 + 1];
          const spanX = x1 - x0,
            spanY = y1 - y0;
          const len = Math.sqrt(spanX * spanX + spanY * spanY);
          if (len < 5) continue;
          const unitX = spanX / len,
            unitY = spanY / len;
          const normalX = unitY * wind,
            normalY = -unitX * wind; // outward normal
          const facing = -(normalX * LIGHT_X + normalY * LIGHT_Y); // 1 = straight at the light
          if (pass === 0 ? facing < 0.3 : facing > -0.3) continue;
          const cut = inset + 1.2;
          ctx.moveTo(x0 + unitX * cut - normalX * inset, y0 + unitY * cut - normalY * inset);
          ctx.lineTo(x1 - unitX * cut - normalX * inset, y1 - unitY * cut - normalY * inset);
          any = true;
        }
        if (any) {
          ctx.strokeStyle = pass === 0 ? tone.edgeLit : tone.edgeShade;
          ctx.stroke();
        }
      }
      ctx.lineCap = 'butt';
      // The bevel passes replaced the path: lay it again for the outline.
      if (outline && lineWidth > 0) {
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          if (i === 0) ctx.moveTo(points[0], points[1]);
          else ctx.lineTo(points[i * 2], points[i * 2 + 1]);
        }
        ctx.closePath();
      }
    }
  } else {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (outline && lineWidth > 0) {
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = tones.out;
    ctx.stroke();
    ctx.lineJoin = 'miter';
  }
}

// ---------------------------------------------------------------- shadow, glow, grain

/** @type {HTMLCanvasElement | null} */
let shadowSprite = null;
const SHADOW_PX = 128;

/**
 * The contact-shadow stamp, painted on first use.
 * @returns {HTMLCanvasElement} the stamp
 */
function shadowCanvas() {
  if (shadowSprite === null) {
    const canvas = makeCanvas(SHADOW_PX, SHADOW_PX);
    const stampCtx = ctx2d(canvas);
    const half = SHADOW_PX / 2;
    const gradient = stampCtx.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, 'rgba(' + SHADOW_RGB + ',1)');
    gradient.addColorStop(0.3, 'rgba(' + SHADOW_RGB + ',0.94)');
    gradient.addColorStop(0.5, 'rgba(' + SHADOW_RGB + ',0.7)');
    gradient.addColorStop(0.68, 'rgba(' + SHADOW_RGB + ',0.38)');
    gradient.addColorStop(0.84, 'rgba(' + SHADOW_RGB + ',0.12)');
    gradient.addColorStop(1, 'rgba(' + SHADOW_RGB + ',0)');
    stampCtx.fillStyle = gradient;
    stampCtx.fillRect(0, 0, SHADOW_PX, SHADOW_PX);
    shadowSprite = canvas;
  }
  return shadowSprite;
}

/**
 * A soft contact shadow, wholly inside the ellipse radiusX, radiusY: dense under the thing, gone at the rim. One cached stamp,
 * so it is safe in a per-frame hook as well.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} cx center x
 * @param {number} cy center y
 * @param {number} radiusX x radius
 * @param {number} radiusY y radius
 * @param {number} [strength] strength, 0 to 1 (default 0.35)
 */
function shadow(ctx, cx, cy, radiusX, radiusY, strength) {
  if (!(radiusX > 0 && radiusY > 0)) return;
  if (strength === undefined) strength = 0.35;
  if (!(strength > 0)) return;
  const previous = ctx.globalAlpha;
  ctx.globalAlpha = previous * unit(strength);
  ctx.drawImage(shadowCanvas(), cx - radiusX, cy - radiusY, radiusX * 2, radiusY * 2);
  ctx.globalAlpha = previous;
}

/**
 * A radial glow of radius `radius`, drawn with the cached glow sprite (Sprites.glow). It uses the blend mode the
 * context already has: additive inside drawGlow, a soft haze in static art. The radius is the halo's outer edge; ask
 * for about three times the core you want to see (ARCHITECTURE 3.9).
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} cx center x
 * @param {number} cy center y
 * @param {number} radius radius
 * @param {string} color CSS color
 * @param {number} [alpha] alpha, 0 to 1 (default 1)
 */
function glow(ctx, cx, cy, radius, color, alpha) {
  if (!(radius > 0)) return;
  const sprite = Sprites.glow(color);
  const spriteWidth = sprite && sprite.width > 0 ? sprite.width : 64;
  const scale = (radius * 2) / spriteWidth;
  Sprites.drawTransformed(ctx, sprite, cx, cy, 0, scale, scale, alpha === undefined ? 1 : unit(alpha));
}

// Grain is two stamps, painted once on first use, so a tile costs two drawImage calls instead of
// a hundred marks. The fine stamp holds flecks and short loose dabs at 2 px per unit, so it stays
// crisp at render scale 2. The wash stamp holds broad soft stains and wraps at its edges, so it
// can be laid side by side without a seam.
/** @type {HTMLCanvasElement | null} */
let fineSheet = null;
/** @type {HTMLCanvasElement | null} */
let washSheet = null;
const GRAIN_SIZE = 320,
  GRAIN_RESOLUTION = 2,
  GRAIN_CELL = 160;
const LIGHT_RGBA = 'rgba(' + CREAM_RED + ',' + CREAM_GREEN + ',' + CREAM_BLUE + ',';
const DARK_RGBA = 'rgba(' + INK_RED + ',' + INK_GREEN + ',' + INK_BLUE + ',';

/**
 * The fine grain stamp (flecks and short dabs at GRAIN_RESOLUTION px per unit), painted on first use.
 * @returns {HTMLCanvasElement} the stamp
 */
function fineCanvas() {
  if (fineSheet === null) {
    const canvas = makeCanvas(GRAIN_SIZE * GRAIN_RESOLUTION, GRAIN_SIZE * GRAIN_RESOLUTION);
    const stampCtx = ctx2d(canvas);
    const rng = Rng.generator('paint:grain:fine');
    const size = GRAIN_SIZE;
    stampCtx.scale(GRAIN_RESOLUTION, GRAIN_RESOLUTION);
    // Flecks: the tooth of the paper.
    for (let pass = 0; pass < 2; pass++) {
      stampCtx.beginPath();
      for (let i = 0; i < 2100; i++) {
        const side = 0.55 + rng.next() * 0.9;
        stampCtx.rect(rng.next() * (size - 1.5), rng.next() * (size - 1.5), side, side * (0.6 + rng.next() * 0.8));
      }
      stampCtx.fillStyle = pass === 0 ? LIGHT_RGBA + '0.085)' : DARK_RGBA + '0.115)';
      stampCtx.fill();
    }
    // Dabs: short strokes of a dry brush, loosely turned so they never read as rain or scratches.
    // Filled a few at a time: one path of thousands of slanted quads is very slow to fill.
    for (let pass = 0; pass < 2; pass++) {
      stampCtx.fillStyle = pass === 0 ? LIGHT_RGBA + '0.07)' : DARK_RGBA + '0.1)';
      for (let batch = 0; batch < 24; batch++) {
        stampCtx.beginPath();
        for (let i = 0; i < 30; i++) {
          const cx = 3 + rng.next() * (size - 6),
            cy = 3 + rng.next() * (size - 6);
          const angle = -0.6 + (rng.next() - 0.5) * 2.6;
          const len = 0.7 + rng.next() * rng.next() * 2.1;
          const strokeWidth = 0.3 + rng.next() * 0.4;
          const reachX = Math.cos(angle) * len,
            reachY = Math.sin(angle) * len;
          const normalX = -Math.sin(angle) * strokeWidth,
            normalY = Math.cos(angle) * strokeWidth;
          stampCtx.moveTo(cx - reachX - normalX, cy - reachY - normalY);
          stampCtx.lineTo(cx + reachX - normalX, cy + reachY - normalY);
          stampCtx.lineTo(cx + reachX + normalX, cy + reachY + normalY);
          stampCtx.lineTo(cx - reachX + normalX, cy - reachY + normalY);
          stampCtx.closePath();
        }
        stampCtx.fill();
      }
    }
    fineSheet = canvas;
  }
  return fineSheet;
}

/**
 * The wash grain stamp (broad soft stains that wrap at the edges), painted on first use.
 * @returns {HTMLCanvasElement} the stamp
 */
function washCanvas() {
  if (washSheet === null) {
    const size = GRAIN_SIZE;
    const canvas = makeCanvas(size, size);
    const stampCtx = ctx2d(canvas);
    const rng = Rng.generator('paint:grain:wash');
    // Two soft-edged tones, each one gradient in unit space, moved into place by the transform.
    const tones = [LIGHT_RGBA, DARK_RGBA],
      peak = [0.04, 0.054];
    for (let tone = 0; tone < 2; tone++) {
      const gradient = stampCtx.createRadialGradient(0, 0, 0, 0, 0, 1);
      gradient.addColorStop(0, tones[tone] + peak[tone] + ')');
      gradient.addColorStop(0.45, tones[tone] + (peak[tone] * 0.82).toFixed(3) + ')');
      gradient.addColorStop(0.8, tones[tone] + (peak[tone] * 0.3).toFixed(3) + ')');
      gradient.addColorStop(1, tones[tone] + '0)');
      stampCtx.fillStyle = gradient;
      for (let i = 0; i < 150; i++) {
        const radius = 5 + rng.next() * 11;
        const radiusX = radius * (0.85 + rng.next() * 0.9),
          radiusY = radius * (0.5 + rng.next() * 0.5);
        const cx = rng.next() * size,
          cy = rng.next() * size,
          angle = rng.next() * Math.PI;
        const reach = radiusX > radiusY ? radiusX : radiusY;
        // A stain that crosses an edge is painted again on the far side, so the sheet wraps.
        for (let wrapY = -1; wrapY <= 1; wrapY++) {
          const copyY = cy + wrapY * size;
          if (copyY + reach < 0 || copyY - reach > size) continue;
          for (let wrapX = -1; wrapX <= 1; wrapX++) {
            const copyX = cx + wrapX * size;
            if (copyX + reach < 0 || copyX - reach > size) continue;
            stampCtx.save();
            stampCtx.translate(copyX, copyY);
            stampCtx.rotate(angle);
            stampCtx.scale(radiusX, radiusY);
            stampCtx.beginPath();
            stampCtx.arc(0, 0, 1, 0, TAU);
            stampCtx.fill();
            stampCtx.restore();
          }
        }
      }
    }
    washSheet = canvas;
  }
  return washSheet;
}

// Painterly grain over what is already painted inside x, y, width, height: broad faint stains, then fine
// flecks and short dabs, light and dark. It only lands on painted pixels, so it keeps a sprite's
// silhouette, and it never leaves the box. rng is a generator from Rng.generator(key), so the same key
// gives the same grain. amount 1 is the standard; 0.5 for smooth things (glass, metal), 1.5 for
// rough ones (bark, rock, earth); above 2 changes nothing more.
// For static art only: never call it per frame.
// It draws from rng in a fixed order, per layer: the stain window's x and y, then the fine window's
// x and y for each 160 px stretch. The tilesets rely on that order to run stains across tile borders.
/**
 * Lays painterly grain over the painted pixels inside a box (see above).
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x left
 * @param {number} y top
 * @param {number} width width
 * @param {number} height height
 * @param {{ next: () => number }} rng a generator from Rng.generator(key)
 * @param {number} [amount] 0.5 smooth, 1 standard (default), 1.5 rough; capped at 2
 */
function grain(ctx, x, y, width, height, rng, amount) {
  if (amount === undefined) amount = 1;
  if (!(amount > 0) || !(width > 0 && height > 0)) return;
  const capped = amount < 2 ? amount : 2;
  const previousOperation = ctx.globalCompositeOperation,
    previousAlpha = ctx.globalAlpha;
  const wash = washCanvas(),
    fine = fineCanvas();
  const size = GRAIN_SIZE;
  ctx.globalCompositeOperation = 'source-atop';
  // Past amount 1 a second layer, laid somewhere else, thickens the first.
  for (let layer = 0; layer < 2; layer++) {
    const alpha = layer === 0 ? (capped < 1 ? capped : 1) : capped - 1;
    if (!(alpha > 0.01)) break;
    ctx.globalAlpha = previousAlpha * alpha;
    // Stains: the wash stamp from a random corner, repeated edge to edge when the box is larger.
    const firstSourceX = Math.floor(rng.next() * (width < size ? size - width : size)),
      firstSourceY = Math.floor(rng.next() * (height < size ? size - height : size));
    for (let offsetY = 0, sourceY = firstSourceY; offsetY < height; sourceY = 0) {
      const chunkHeight = height - offsetY < size - sourceY ? height - offsetY : size - sourceY;
      for (let offsetX = 0, sourceX = firstSourceX; offsetX < width; sourceX = 0) {
        const chunkWidth = width - offsetX < size - sourceX ? width - offsetX : size - sourceX;
        ctx.drawImage(
          wash,
          sourceX,
          sourceY,
          chunkWidth,
          chunkHeight,
          x + offsetX,
          y + offsetY,
          chunkWidth,
          chunkHeight,
        );
        offsetX += chunkWidth;
      }
      offsetY += chunkHeight;
    }
    // Flecks and dabs: a random window of the fine stamp for each stretch of the box.
    for (let offsetY = 0; offsetY < height; offsetY += GRAIN_CELL) {
      const chunkHeight = height - offsetY < GRAIN_CELL ? height - offsetY : GRAIN_CELL;
      for (let offsetX = 0; offsetX < width; offsetX += GRAIN_CELL) {
        const chunkWidth = width - offsetX < GRAIN_CELL ? width - offsetX : GRAIN_CELL;
        const sourceX = Math.floor(rng.next() * (size - chunkWidth)),
          sourceY = Math.floor(rng.next() * (size - chunkHeight));
        ctx.drawImage(
          fine,
          sourceX * GRAIN_RESOLUTION,
          sourceY * GRAIN_RESOLUTION,
          chunkWidth * GRAIN_RESOLUTION,
          chunkHeight * GRAIN_RESOLUTION,
          x + offsetX,
          y + offsetY,
          chunkWidth,
          chunkHeight,
        );
      }
    }
  }
  ctx.globalAlpha = previousAlpha;
  ctx.globalCompositeOperation = previousOperation;
}

/** The paint helpers (ARCHITECTURE 3.7): color math and shaded shapes in the game's one style. */
export const Paint = Object.freeze({
  darken,
  lighten,
  mix,
  rgba,
  luma,
  outlineOf,
  roundedRect,
  blob,
  poly,
  shadow,
  glow,
  grain,
});
