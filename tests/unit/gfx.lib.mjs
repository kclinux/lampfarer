// Color science for the gfx unit tests. Independent of src/gfx/paint.js on purpose: the
// tests measure the palette and the paint math with code that does not share their bugs. Only the clamp is shared:
// the one clamp of the code (src/core/mathx.js), tested on its own.
import { clamp } from '../../src/core/mathx.js';
/**
 * @param {string} hex a color as '#rrggbb'
 * @returns {number[]} its red, green and blue, 0 to 255
 */
export function rgb(hex) {
  return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
}
/**
 * @param {unknown} value any value
 * @returns {boolean} whether it is a color written as '#rrggbb' in lower case
 */
export const isHex = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/.test(value);
/** @type {(channel: number) => number} an sRGB channel, 0 to 255, as linear light, 0 to 1 */
const toLinear = (channel) => {
  channel /= 255;
  return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
};
/** @type {(channel: number) => number} linear light, 0 to 1, as an sRGB channel, 0 to 255 */
const toSrgb = (channel) => {
  channel = clamp(channel, 0, 1);
  return 255 * (channel <= 0.0031308 ? channel * 12.92 : 1.055 * Math.pow(channel, 1 / 2.4) - 0.055);
};
/**
 * WCAG 2 relative luminance.
 * @param {string} hex a color as '#rrggbb'
 * @returns {number} 0 (black) to 1 (white)
 */
export function luminance(hex) {
  const linear = rgb(hex).map(toLinear);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}
/**
 * WCAG 2 contrast ratio of two colors.
 * @param {string} first a color as '#rrggbb'
 * @param {string} second another
 * @returns {number} 1 (the same) to 21 (black on white)
 */
export function contrast(first, second) {
  const firstLuminance = luminance(first),
    secondLuminance = luminance(second);
  return (Math.max(firstLuminance, secondLuminance) + 0.05) / (Math.min(firstLuminance, secondLuminance) + 0.05);
}
/**
 * @param {string} hex a color as '#rrggbb'
 * @returns {number} its hue in degrees, 0 to 360, or -1 for a gray
 */
export function hue(hex) {
  const [red, green, blue] = rgb(hex).map((channel) => channel / 255),
    highest = Math.max(red, green, blue),
    chroma = highest - Math.min(red, green, blue);
  if (!chroma) return -1;
  let degrees =
    highest === red
      ? ((green - blue) / chroma) % 6
      : highest === green
        ? (blue - red) / chroma + 2
        : (red - green) / chroma + 4;
  degrees *= 60;
  return degrees < 0 ? degrees + 360 : degrees;
}
// Dichromat simulation, Machado, Oliveira and Fernandes 2009, severity 1.0, in linear RGB.
const COLOR_VISION = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};
/** The three dichromacies `simulate` knows: 'protan', 'deutan', 'tritan'. */
export const COLOR_VISION_MODES = Object.keys(COLOR_VISION);
/**
 * A color as a dichromat sees it (Machado, Oliveira and Fernandes 2009, severity 1.0).
 * @param {string} hex a color as '#rrggbb'
 * @param {string} mode one of CVD_MODES
 * @returns {string} the simulated color as '#rrggbb'
 */
export function simulate(hex, mode) {
  const linear = rgb(hex).map(toLinear),
    matrix = COLOR_VISION[/** @type {keyof typeof COLOR_VISION} */ (mode)];
  return (
    '#' +
    matrix
      .map((row) =>
        Math.round(toSrgb(row[0] * linear[0] + row[1] * linear[1] + row[2] * linear[2]))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
/**
 * @param {string} hex a color as '#rrggbb'
 * @returns {number[]} the color in CIE L*a*b* (D65)
 */
function lab(hex) {
  const [red, green, blue] = rgb(hex).map(toLinear);
  const compand = (/** @type {number} */ ratio) => (ratio > 0.008856 ? Math.cbrt(ratio) : 7.787 * ratio + 16 / 116);
  const fromX = compand((0.4124564 * red + 0.3575761 * green + 0.1804375 * blue) / 0.95047),
    fromY = compand(0.2126729 * red + 0.7151522 * green + 0.072175 * blue),
    fromZ = compand((0.0193339 * red + 0.119192 * green + 0.9503041 * blue) / 1.08883);
  return [116 * fromY - 16, 500 * (fromX - fromY), 200 * (fromY - fromZ)];
}
/**
 * CIEDE2000 color difference. About 2 is a just-noticeable step; above 10 two colors are plainly different.
 * @param {string} firstHex a color as '#rrggbb'
 * @param {string} secondHex another
 * @returns {number} the difference
 */
export function deltaE(firstHex, secondHex) {
  const [lightness1, greenRed1, blueYellow1] = lab(firstHex),
    [lightness2, greenRed2, blueYellow2] = lab(secondHex),
    degree = Math.PI / 180;
  const meanRawChroma = (Math.hypot(greenRed1, blueYellow1) + Math.hypot(greenRed2, blueYellow2)) / 2,
    aScale = 0.5 * (1 - Math.sqrt(meanRawChroma ** 7 / (meanRawChroma ** 7 + 25 ** 7)));
  const greenRed1Scaled = greenRed1 * (1 + aScale),
    greenRed2Scaled = greenRed2 * (1 + aScale),
    chroma1 = Math.hypot(greenRed1Scaled, blueYellow1),
    chroma2 = Math.hypot(greenRed2Scaled, blueYellow2);
  let hue1 = Math.atan2(blueYellow1, greenRed1Scaled) / degree;
  if (hue1 < 0) hue1 += 360;
  let hue2 = Math.atan2(blueYellow2, greenRed2Scaled) / degree;
  if (hue2 < 0) hue2 += 360;
  const lightnessDifference = lightness2 - lightness1,
    chromaDifference = chroma2 - chroma1;
  let hueAngleDifference = hue2 - hue1;
  if (chroma1 * chroma2 === 0) hueAngleDifference = 0;
  else if (hueAngleDifference > 180) hueAngleDifference -= 360;
  else if (hueAngleDifference < -180) hueAngleDifference += 360;
  const hueDifference = 2 * Math.sqrt(chroma1 * chroma2) * Math.sin((hueAngleDifference * degree) / 2),
    meanLightness = (lightness1 + lightness2) / 2,
    meanChroma = (chroma1 + chroma2) / 2;
  let meanHue = hue1 + hue2;
  if (chroma1 * chroma2 !== 0) {
    if (Math.abs(hue1 - hue2) <= 180) meanHue /= 2;
    else meanHue = (meanHue + (meanHue < 360 ? 360 : -360)) / 2;
  }
  const hueWeight =
    1 -
    0.17 * Math.cos((meanHue - 30) * degree) +
    0.24 * Math.cos(2 * meanHue * degree) +
    0.32 * Math.cos((3 * meanHue + 6) * degree) -
    0.2 * Math.cos((4 * meanHue - 63) * degree);
  const chromaRotation = 2 * Math.sqrt(meanChroma ** 7 / (meanChroma ** 7 + 25 ** 7)),
    rotation = -Math.sin(2 * 30 * Math.exp(-(((meanHue - 275) / 25) ** 2)) * degree) * chromaRotation;
  const lightnessScale = 1 + (0.015 * (meanLightness - 50) ** 2) / Math.sqrt(20 + (meanLightness - 50) ** 2),
    chromaScale = 1 + 0.045 * meanChroma,
    hueScale = 1 + 0.015 * meanChroma * hueWeight;
  return Math.sqrt(
    (lightnessDifference / lightnessScale) ** 2 +
      (chromaDifference / chromaScale) ** 2 +
      (hueDifference / hueScale) ** 2 +
      rotation * (chromaDifference / chromaScale) * (hueDifference / hueScale),
  );
}
/**
 * The smallest value of `fn` over every pair of the list.
 * @template T
 * @param {ReadonlyArray<T>} list the items
 * @param {(first: T, second: T) => number} fn a measure of two items
 * @returns {number} the smallest measure, or Infinity for fewer than two items
 */
export function minPairwise(list, fn) {
  let smallest = Infinity;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) smallest = Math.min(smallest, fn(list[i], list[j]));
  }
  return smallest;
}
/**
 * A 2D context that only records what was asked of it, with no DOM. `calls` holds every call as
 * [name, ...arguments] (a fill or stroke also records its style), `count(name)` counts one kind, and `depth()` is
 * the number of saves not yet restored.
 * @typedef {CanvasRenderingContext2D & { calls: unknown[][], count: (name: string) => number, depth: () => number }}
 *   FakeContext
 */
/**
 * Makes a recording 2D context (see FakeContext).
 * @returns {FakeContext} the context; of the canvas members, only those listed here are there
 */
export function fakeContext() {
  /** @type {unknown[][]} */
  const calls = [];
  const count = (/** @type {string} */ name) => calls.filter((call) => call[0] === name).length;
  /**
   * The members are added below, by name.
   * @type {Record<string, unknown> & { globalAlpha: number, globalCompositeOperation: string, fillStyle: unknown,
   *   strokeStyle: unknown }}
   */
  const ctx = {
    calls,
    count,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
  };
  /** @type {[number, string][]} the alpha and the compositing of each save not yet restored */
  const stack = [];
  for (const name of [
    'beginPath',
    'closePath',
    'moveTo',
    'lineTo',
    'arc',
    'ellipse',
    'rect',
    'fill',
    'stroke',
    'translate',
    'scale',
    'rotate',
    'drawImage',
    'fillRect',
    'clip',
  ]) {
    ctx[name] = (/** @type {unknown[]} */ ...args) => {
      calls.push([name, ...args, name === 'fill' ? ctx.fillStyle : name === 'stroke' ? ctx.strokeStyle : undefined]);
    };
  }
  ctx.save = () => {
    calls.push(['save']);
    stack.push([ctx.globalAlpha, ctx.globalCompositeOperation]);
  };
  ctx.restore = () => {
    calls.push(['restore']);
    const saved = stack.pop();
    if (saved) {
      ctx.globalAlpha = saved[0];
      ctx.globalCompositeOperation = saved[1];
    }
  };
  ctx.depth = () => stack.length;
  const gradient =
    (/** @type {string} */ kind) =>
    (/** @type {unknown[]} */ ...args) => {
      calls.push([kind, ...args]);
      return {
        kind,
        stops: /** @type {[number, string][]} */ ([]),
        /**
         * @param {number} offset where, 0 to 1
         * @param {string} color the color there
         */
        addColorStop(offset, color) {
          this.stops.push([offset, color]);
        },
      };
    };
  ctx.createRadialGradient = gradient('createRadialGradient');
  ctx.createLinearGradient = gradient('createLinearGradient');
  return /** @type {FakeContext} */ (/** @type {unknown} */ (ctx));
}
