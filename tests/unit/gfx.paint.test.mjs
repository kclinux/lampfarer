// The color math and the fixed contract of src/gfx/paint.js (ARCHITECTURE 3.7).
// Imports without a DOM. Run by `npm test` with tools/lib/test-globals.mjs preloaded, or alone:
//   node --test --import ./tools/lib/test-globals.mjs tests/unit/gfx.paint.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Paint } from '../../src/gfx/paint.js';
import { Palette } from '../../src/gfx/palette.js';
import { makeRng } from '../../src/core/rng.js';
import { rgb, isHex, luminance, contrast, hue, fakeContext } from './gfx.lib.mjs';

/** @typedef {import('./gfx.lib.mjs').FakeContext} FakeContext */

const INK = '#1d1526',
  CREAM = '#fff4dc';
const REGIONS = ['hearthglade', 'thornwood', 'glimmerdeep', 'cinderforge', 'hollow'];
/** @type {string[]} */
const SAMPLE = [];
for (const region of REGIONS) {
  for (const tone of /** @type {const} */ (['base', 'dark', 'midtone', 'light', 'alternate', 'detail', 'accent'])) {
    SAMPLE.push(Palette.region(region)[tone]);
  }
}
SAMPLE.push(Palette.hero.gold, Palette.hero.ember, Palette.hero.flame);
const PALETTE_COUNT = SAMPLE.length; // the game's own colors come first; the extremes follow
SAMPLE.push('#000000', '#ffffff', '#808080', '#ff0000', '#00ff00', '#0000ff');

test('paint: the contract of 3.7, names and argument counts', () => {
  const want = {
    darken: 2,
    lighten: 2,
    mix: 3,
    rgba: 2,
    luma: 1,
    outlineOf: 1,
    roundedRect: 6,
    blob: 7,
    poly: 4,
    shadow: 6,
    glow: 6,
    grain: 7,
  };
  assert.deepEqual(Object.keys(Paint).sort(), Object.keys(want).sort());
  for (const name of /** @type {(keyof typeof want)[]} */ (Object.keys(want))) {
    assert.equal(typeof Paint[name], 'function', name);
    assert.equal(Paint[name].length, want[name], name + ' argument count');
  }
  assert.ok(Object.isFrozen(Paint));
});

test('paint.luma: black, white, the Rec. 709 weights, both forms of hex, junk', () => {
  assert.equal(Paint.luma('#000000'), 0);
  assert.ok(Math.abs(Paint.luma('#ffffff') - 1) < 1e-9, 'white');
  assert.ok(Math.abs(Paint.luma('#ff0000') - 0.2126) < 1e-9, 'red');
  assert.ok(Math.abs(Paint.luma('#00ff00') - 0.7152) < 1e-9, 'green');
  assert.ok(Math.abs(Paint.luma('#0000ff') - 0.0722) < 1e-9, 'blue');
  assert.equal(Paint.luma('#abc'), Paint.luma('#aabbcc'), 'three-digit form');
  // Not all strings: the junk luma must answer 0 for.
  const junks = /** @type {string[]} */ (
    /** @type {unknown} */ (['', 'red', '#12345', '#gggggg', null, undefined, 42])
  );
  for (const junk of junks) assert.equal(Paint.luma(junk), 0);
});

test('paint.mix: endpoints, midpoint, clamping, forms of hex', () => {
  assert.equal(Paint.mix('#000000', '#ffffff', 0), '#000000');
  assert.equal(Paint.mix('#000000', '#ffffff', 1), '#ffffff');
  assert.equal(Paint.mix('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(Paint.mix('#102030', '#506070', 0.25), '#203040');
  assert.equal(Paint.mix('#abc', '#abc', 0.3), '#aabbcc', 'three-digit form');
  assert.equal(Paint.mix('#AABBCC', '#000000', 0), '#aabbcc', 'upper case in, lower case out');
  assert.equal(Paint.mix('#123456', '#fedcba', -3), '#123456');
  assert.equal(Paint.mix('#123456', '#fedcba', 7), '#fedcba');
  assert.equal(Paint.mix('#123456', '#fedcba', NaN), '#123456');
  for (const color of SAMPLE) {
    for (const amount of [0, 0.2, 0.5, 0.9, 1]) {
      const other = SAMPLE[(SAMPLE.indexOf(color) * 7 + 3) % SAMPLE.length];
      const mixed = rgb(Paint.mix(color, other, amount)),
        back = rgb(Paint.mix(other, color, 1 - amount)),
        colorRgb = rgb(color),
        otherRgb = rgb(other);
      for (let i = 0; i < 3; i++) {
        assert.ok(
          Math.abs(mixed[i] - back[i]) <= 1,
          'symmetric to within rounding: ' + color + ' ' + other + ' ' + amount,
        );
        assert.ok(
          mixed[i] >= Math.min(colorRgb[i], otherRgb[i]) && mixed[i] <= Math.max(colorRgb[i], otherRgb[i]),
          'between the two',
        );
        assert.ok(
          Math.abs(mixed[i] - (colorRgb[i] + (otherRgb[i] - colorRgb[i]) * amount)) <= 0.5 + 1e-9,
          'a straight line in sRGB',
        );
      }
    }
  }
});

test('paint.darken: toward the plum ink, monotone, never black', () => {
  for (const color of SAMPLE) {
    assert.equal(Paint.darken(color, 0), color);
    assert.equal(Paint.darken(color, 1), INK);
    assert.equal(Paint.darken(color, 5), INK, 'k is clamped');
    assert.equal(Paint.darken(color, -1), color);
    let previous = luminance(color),
      last = rgb(color);
    const ink = rgb(INK),
      real = SAMPLE.indexOf(color) < PALETTE_COUNT;
    for (let k = 0.1; k <= 1.0001; k += 0.1) {
      const darker = Paint.darken(color, k),
        darkerRgb = rgb(darker);
      assert.ok(isHex(darker), darker);
      assert.notEqual(darker, '#000000');
      for (let i = 0; i < 3; i++) {
        assert.ok(
          Math.abs(darkerRgb[i] - ink[i]) <= Math.abs(last[i] - ink[i]),
          color + ': every channel closes on the ink',
        );
      }
      last = darkerRgb;
      if (real && luminance(color) > luminance(INK)) {
        assert.ok(luminance(darker) <= previous + 1e-9, color + ' gets darker at k=' + k.toFixed(1));
        previous = luminance(darker);
      }
    }
  }
  assert.equal(Paint.darken('#ffffff', 0.5), Paint.mix('#ffffff', INK, 0.5));
  assert.ok(
    rgb(Paint.darken('#808080', 0.5))[2] > rgb(Paint.darken('#808080', 0.5))[1],
    'shade leans cool: blue above green',
  );
});

test('paint.lighten: toward the warm cream, monotone, never white', () => {
  for (const color of SAMPLE) {
    assert.equal(Paint.lighten(color, 0), color);
    assert.equal(Paint.lighten(color, 1), CREAM);
    assert.equal(Paint.lighten(color, 9), CREAM);
    let previous = luminance(color),
      last = rgb(color);
    const cream = rgb(CREAM),
      real = SAMPLE.indexOf(color) < PALETTE_COUNT;
    for (let k = 0.1; k <= 1.0001; k += 0.1) {
      const lighter = Paint.lighten(color, k),
        lighterRgb = rgb(lighter);
      assert.ok(isHex(lighter), lighter);
      if (color !== '#ffffff') assert.notEqual(lighter, '#ffffff');
      for (let i = 0; i < 3; i++) {
        assert.ok(
          Math.abs(lighterRgb[i] - cream[i]) <= Math.abs(last[i] - cream[i]),
          color + ': every channel closes on the cream',
        );
      }
      last = lighterRgb;
      if (real) {
        assert.ok(luminance(lighter) >= previous - 1e-9, color + ' gets lighter at k=' + k.toFixed(1));
        previous = luminance(lighter);
      }
    }
  }
  const lighter = rgb(Paint.lighten('#808080', 0.5));
  assert.ok(lighter[0] > lighter[2], 'light leans warm: red above blue');
});

test('paint.rgba: exact strings, alpha clamped and rounded', () => {
  assert.equal(Paint.rgba('#ffc247', 0.5), 'rgba(255,194,71,0.5)');
  assert.equal(Paint.rgba('#abc', 1), 'rgba(170,187,204,1)');
  assert.equal(Paint.rgba('#000000', 0), 'rgba(0,0,0,0)');
  assert.equal(Paint.rgba('#102030', 2), 'rgba(16,32,48,1)');
  assert.equal(Paint.rgba('#102030', -1), 'rgba(16,32,48,0)');
  assert.equal(Paint.rgba('#102030', 1 / 3), 'rgba(16,32,48,0.333)');
  assert.equal(Paint.rgba('#102030', /** @type {number} */ (/** @type {unknown} */ (undefined))), 'rgba(16,32,48,0)');
});

test('paint.outlineOf: 70% of the way to ink, hue kept, never black (DESIGN 9)', () => {
  assert.equal(Paint.outlineOf('#000000'), '#140f1b', 'the floor');
  // A neutral gray has no hue to lift, so it is exactly 30% color + 70% ink.
  for (const level of [0, 64, 128, 200, 255]) {
    const gray = '#' + [level, level, level].map((channel) => channel.toString(16).padStart(2, '0')).join('');
    const want = [29, 21, 38].map((ink) => Math.round(level * 0.3 + ink * 0.7));
    const got = rgb(Paint.outlineOf(gray));
    for (let i = 0; i < 3; i++) {
      assert.ok(Math.abs(got[i] - want[i]) <= 1, gray + ' channel ' + i + ': ' + got[i] + ' vs ' + want[i]);
    }
  }
  for (const color of SAMPLE) {
    const outline = Paint.outlineOf(color),
      outlineRgb = rgb(outline);
    assert.ok(isHex(outline));
    assert.ok(
      outlineRgb[0] >= 20 && outlineRgb[1] >= 15 && outlineRgb[2] >= 27,
      color + ' outline ' + outline + ' is never below the ink floor',
    );
    assert.ok(
      outlineRgb[0] <= 97 && outlineRgb[1] <= 92 && outlineRgb[2] <= 104,
      color + ' outline ' + outline + ' is always dark',
    );
    if (luminance(color) > 0.1) {
      assert.ok(
        contrast(color, outline) >= 2,
        color + ' against its outline ' + outline + ': ' + contrast(color, outline).toFixed(2),
      );
    }
    if (luminance(color) > 0.3) {
      assert.ok(
        contrast(color, outline) >= 3.5,
        color + ' against its outline ' + outline + ': ' + contrast(color, outline).toFixed(2),
      );
    }
    if (luminance(color) > 0.03) {
      assert.ok(luminance(outline) < luminance(color), color + ' outline is darker than the color');
    }
  }
  // Hue survives for the colors that have one, so the line is a deep version of the color.
  for (const color of [
    Palette.hero.gold,
    Palette.hero.ember,
    '#ff0000',
    '#00ff00',
    '#0000ff',
    Palette.region('thornwood').midtone,
    Palette.region('cinderforge').accent,
    Palette.region('glimmerdeep').accent,
  ]) {
    const hueGap = Math.abs(hue(color) - hue(Paint.outlineOf(color)));
    assert.ok(
      Math.min(hueGap, 360 - hueGap) <= 40,
      color + ' hue ' + hue(color).toFixed(0) + ' outline hue ' + hue(Paint.outlineOf(color)).toFixed(0),
    );
  }
});

test('paint: bad input never throws and always gives a usable color', () => {
  // Not all strings: the bad input every color function must survive.
  const badCases = /** @type {string[]} */ (
    /** @type {unknown} */ ([undefined, null, 42, '', 'nope', '#12', '#gggggg', '#12345', 'rgb(1,2,3)', {}, []])
  );
  for (const bad of badCases) {
    assert.ok(isHex(Paint.darken(bad, 0.3)));
    assert.ok(isHex(Paint.lighten(bad, 0.3)));
    assert.ok(isHex(Paint.mix(bad, '#ffffff', 0.5)));
    assert.ok(isHex(Paint.mix('#ffffff', bad, 0.5)));
    assert.ok(isHex(Paint.outlineOf(bad)));
    assert.match(Paint.rgba(bad, 0.5), /^rgba\(\d+,\d+,\d+,0\.5\)$/);
  }
  assert.equal(
    Paint.darken('nope', 0),
    Paint.darken(/** @type {string} */ (/** @type {unknown} */ (undefined)), 0),
    'one fallback color',
  );
});

test('paint: the color functions are pure (same answer every time, no shared state)', () => {
  const mixed = Paint.mix('#336699', '#cc3300', 0.4);
  Paint.darken('#ffffff', 0.9);
  Paint.outlineOf('#123456');
  Paint.rgba('#abcdef', 0.2);
  assert.equal(Paint.mix('#336699', '#cc3300', 0.4), mixed);
  assert.equal(Paint.outlineOf(Palette.hero.gold), Paint.outlineOf(Palette.hero.gold));
});

// ---- The drawing helpers, against a context that only records calls. Still no DOM.

test('paint.roundedRect: begins and closes one path, clamps the radius, takes negative sizes', () => {
  let ctx = fakeContext();
  Paint.roundedRect(ctx, 10, 20, 100, 40, 8);
  assert.equal(ctx.count('beginPath'), 1);
  assert.equal(ctx.count('closePath'), 1);
  assert.equal(ctx.count('arc'), 4);
  assert.equal(ctx.count('fill') + ctx.count('stroke'), 0, 'path only');
  for (const call of ctx.calls.filter((entry) => entry[0] === 'arc')) assert.equal(call[3], 8);
  ctx = fakeContext();
  Paint.roundedRect(ctx, 0, 0, 100, 40, 999);
  for (const call of ctx.calls.filter((entry) => entry[0] === 'arc')) {
    assert.equal(call[3], 20, 'radius is at most half the short side');
  }
  ctx = fakeContext();
  Paint.roundedRect(ctx, 0, 0, 100, 40, 0);
  assert.equal(ctx.count('rect'), 1);
  assert.equal(ctx.count('arc'), 0);
  ctx = fakeContext();
  Paint.roundedRect(ctx, 100, 40, -100, -40, 5);
  const xValues = ctx.calls.filter((entry) => entry[0] === 'lineTo').map((entry) => /** @type {number} */ (entry[1]));
  assert.ok(Math.min(...xValues) >= 0 && Math.max(...xValues) <= 100, 'a negative width draws the same box');
});

test('paint.blob: flat costs no gradient, shaded reuses one per color, outline is outlineOf', () => {
  let ctx = fakeContext();
  Paint.blob(ctx, 0, 0, 0, 10, '#336699');
  Paint.blob(ctx, 0, 0, 10, -1, '#336699');
  Paint.blob(ctx, 0, 0, NaN, 5, '#336699');
  assert.equal(ctx.calls.length, 0, 'an empty ellipse draws nothing');

  ctx = fakeContext();
  Paint.blob(ctx, 50, 50, 20, 12, '#4a7a55', { shade: 0, highlight: 0 });
  assert.equal(ctx.count('createRadialGradient'), 0);
  assert.equal(ctx.count('fill'), 1);
  assert.equal(ctx.count('stroke'), 1);
  assert.equal(ctx.calls.find((call) => call[0] === 'fill')?.pop(), '#4a7a55');
  assert.equal(ctx.calls.find((call) => call[0] === 'stroke')?.pop(), Paint.outlineOf('#4a7a55'));

  ctx = fakeContext();
  Paint.blob(ctx, 50, 50, 20, 12, '#4a7a56');
  assert.equal(ctx.count('createRadialGradient'), 1);
  for (let i = 0; i < 50; i++) Paint.blob(ctx, 50 + i, 50, 20, 12, '#4a7a56');
  assert.equal(ctx.count('createRadialGradient'), 1, 'fifty more of the same color make no new gradient');
  assert.equal(ctx.depth(), 0, 'save and restore are balanced');
  Paint.blob(ctx, 50, 50, 20, 12, '#4a7a56', { shade: 0.5 });
  assert.equal(ctx.count('createRadialGradient'), 2, 'a different shade is a different tone set');

  ctx = fakeContext();
  Paint.blob(ctx, 50, 50, 20, 12, '#4a7a57', { outline: false });
  assert.equal(ctx.count('stroke'), 0);
  ctx = fakeContext();
  Paint.blob(ctx, 50, 50, 20, 12, '#4a7a58', { lineWidth: 0 });
  assert.equal(ctx.count('stroke'), 0);
  // A fill that is not a hex color is drawn flat, as given.
  ctx = fakeContext();
  Paint.blob(ctx, 50, 50, 20, 12, 'rgba(1,2,3,0.5)');
  assert.equal(ctx.count('createRadialGradient'), 0);
  assert.equal(ctx.calls.find((call) => call[0] === 'fill')?.pop(), 'rgba(1,2,3,0.5)');
});

test('paint.blob: the gradient runs lit, local, shade and never reaches black or white', () => {
  const ctx = fakeContext();
  let made = /** @type {(CanvasGradient & { stops: [number, string][] }) | null} */ (null);
  const real = ctx.createRadialGradient;
  ctx.createRadialGradient = (...args) => {
    made = /** @type {CanvasGradient & { stops: [number, string][] }} */ (real(...args)); // the recording gradient
    return made;
  };
  Paint.blob(ctx, 0, 0, 30, 30, '#7a5a3c', { shade: 0.3, highlight: 0.3 });
  assert.ok(made && made.stops.length >= 5);
  const first = made.stops[0][1],
    last = made.stops[made.stops.length - 2][1];
  assert.equal(first, Paint.lighten('#7a5a3c', 0.3));
  assert.ok(luminance(first) > luminance('#7a5a3c') && luminance(last) < luminance('#7a5a3c'));
  assert.ok(
    made.stops.some((stop) => stop[1] === '#7a5a3c'),
    'the local color is in the middle band',
  );
  for (const stop of made.stops) {
    assert.ok(isHex(stop[1]));
    assert.notEqual(stop[1], '#000000');
    assert.notEqual(stop[1], '#ffffff');
  }
  for (let i = 1; i < made.stops.length; i++) assert.ok(made.stops[i][0] >= made.stops[i - 1][0], 'stops in order');
  // The light is up and to the left: the gradient's center is in the upper-left quarter of the unit circle.
  const call = ctx.calls.find((entry) => entry[0] === 'createRadialGradient');
  assert.ok(call && /** @type {number} */ (call[1]) < 0 && /** @type {number} */ (call[2]) < 0);
});

test('paint.poly: needs three points, either winding, one cached gradient, round outline', () => {
  let paintCtx = fakeContext();
  Paint.poly(paintCtx, [0, 0, 10, 10], '#808890');
  assert.equal(paintCtx.calls.length, 0);
  const square = [0, 0, 40, 0, 40, 40, 0, 40],
    reversed = [0, 0, 0, 40, 40, 40, 40, 0];
  paintCtx = fakeContext();
  Paint.poly(paintCtx, square, '#808891');
  const bevels = (/** @type {FakeContext} */ ctx) =>
    ctx.calls.filter((call) => call[0] === 'stroke').map((call) => call[call.length - 1]);
  const strokes = bevels(paintCtx);
  assert.equal(paintCtx.count('createLinearGradient'), 1);
  assert.equal(strokes.length, 3, 'lit bevel, shade bevel, outline');
  assert.equal(strokes[2], Paint.outlineOf('#808891'));
  const secondContext = fakeContext();
  Paint.poly(secondContext, reversed, '#808891');
  assert.equal(secondContext.count('createLinearGradient'), 0, 'same color, cached');
  assert.deepEqual(bevels(secondContext), strokes, 'the other winding is lit the same way');
  // On a square the lit bevel lies along the top and left edges, the dark one along the bottom and right.
  const segmentsOf = (/** @type {FakeContext} */ ctx) => {
    /** @type {number[][][]} */
    const out = [];
    /** @type {number[][] | null} */
    let current = null;
    for (const call of ctx.calls) {
      if (call[0] === 'beginPath') current = [];
      else if (call[0] === 'moveTo' && current) {
        current.push(/** @type {number[]} the point moved to */ ([call[1], call[2]]));
      } else if (call[0] === 'stroke' && current) {
        out.push(current);
        current = null;
      }
    }
    return out;
  };
  const segments = segmentsOf(paintCtx);
  assert.equal(segments[0].length, 2);
  assert.equal(segments[1].length, 2);
  for (const point of segments[0]) assert.ok(point[0] < 6 || point[1] < 6, 'lit bevel starts on the top or left edge');
  for (const point of segments[1]) {
    assert.ok(point[0] > 34 || point[1] > 34, 'dark bevel starts on the bottom or right edge');
  }
  paintCtx = fakeContext();
  Paint.poly(paintCtx, square, '#808892', { shade: 0, highlight: 0, outline: false });
  assert.equal(paintCtx.count('createLinearGradient'), 0);
  assert.equal(paintCtx.count('stroke'), 0);
  assert.equal(paintCtx.count('fill'), 1);
  assert.equal(paintCtx.depth(), 0);
});

test('paint.shadow and paint.glow: nothing to draw means nothing is touched', () => {
  const ctx = fakeContext();
  Paint.shadow(ctx, 0, 0, 0, 10);
  Paint.shadow(ctx, 0, 0, 10, 10, 0);
  Paint.shadow(ctx, 0, 0, -4, 3, 0.5);
  Paint.glow(ctx, 0, 0, 0, '#ffc247', 1);
  Paint.glow(ctx, 0, 0, -5, '#ffc247', 1);
  assert.equal(ctx.calls.length, 0);
  assert.equal(ctx.globalAlpha, 1);
});

test('paint.grain: same seed same grain, stays in its box, leaves the context as it found it', () => {
  // grain keeps its marks on two stamp canvases, made through makeCanvas on first use.
  /** @typedef {{ width: number, height: number, context: FakeContext, getContext: () => FakeContext }} Stamp */
  /** @type {Stamp[]} */
  const stamps = [];
  // A stand-in with only what the code under test calls.
  globalThis.document = /** @type {Document} */ (
    /** @type {unknown} */ ({
      createElement: () => {
        const canvas = {
          width: 0,
          height: 0,
          context: fakeContext(),
          getContext() {
            return this.context;
          },
        };
        stamps.push(canvas);
        return canvas;
      },
    })
  );
  try {
    const run = (/** @type {number} */ seed, /** @type {number} */ amount, x = 10, y = 20, width = 40, height = 40) => {
      const ctx = fakeContext();
      Paint.grain(ctx, x, y, width, height, makeRng(seed), amount);
      return ctx;
    };
    const first = run(7, 1),
      again = run(7, 1),
      other = run(8, 1);
    assert.deepEqual(first.calls, again.calls);
    assert.notDeepEqual(first.calls, other.calls);
    assert.equal(first.globalCompositeOperation, 'source-over', 'blend mode put back');
    assert.equal(first.globalAlpha, 1, 'alpha put back');
    assert.equal(first.depth(), 0);
    assert.equal(stamps.length, 2, 'two stamps, painted once, whatever the number of calls');
    for (const stamp of stamps) assert.ok(stamp.width >= 320 && stamp.height >= 320);

    // Every tone on the stamps is faint: flat fills and gradient stops alike.
    const tone = /^rgba\(\d+,\d+,\d+,([\d.]+)\)$/;
    let tones = 0;
    for (const stamp of stamps) {
      assert.equal(stamp.context.depth(), 0);
      for (const fill of stamp.context.calls.filter((call) => call[0] === 'fill')) {
        const style = fill[fill.length - 1];
        const list =
          typeof style === 'string'
            ? [style]
            : /** @type {{ stops: [number, string][] }} a gradient of the fake */ (style).stops.map((stop) => stop[1]);
        for (const color of list) {
          const match = tone.exec(color);
          assert.ok(match && Number(match[1]) <= 0.15, 'faint: ' + color);
          tones++;
        }
      }
    }
    assert.ok(tones > 100);
    assert.ok(
      stamps[0].context.count('createRadialGradient') + stamps[1].context.count('createRadialGradient') <= 2,
      'two gradients in all, at build',
    );

    // The call itself is nothing but windows of the stamps, all inside the box.
    /** @type {(ctx: FakeContext, x: number, y: number, width: number, height: number) => void} */
    const inBox = (ctx, x, y, width, height) => {
      const epsilon = 1e-6;
      assert.equal(ctx.count('drawImage'), ctx.calls.length, 'only drawImage');
      // Each call is a drawImage, as just checked: the stamp, its window, the window on the box.
      const draws = /** @type {[string, Stamp, number, number, number, number, number, number, number, number][]} */ (
        ctx.calls
      );
      for (const call of draws) {
        const stamp = call[1];
        assert.ok(stamps.includes(stamp));
        assert.ok(
          call[2] >= 0 &&
            call[3] >= 0 &&
            call[2] + call[4] <= stamp.width + epsilon &&
            call[3] + call[5] <= stamp.height + epsilon,
          'window lies on the stamp',
        );
        assert.ok(call[4] > 0 && call[5] > 0 && call[8] > 0 && call[9] > 0);
        assert.ok(
          call[6] >= x - epsilon &&
            call[7] >= y - epsilon &&
            call[6] + call[8] <= x + width + epsilon &&
            call[7] + call[9] <= y + height + epsilon,
          'window inside the box',
        );
      }
    };
    inBox(first, 10, 20, 40, 40);
    assert.equal(first.calls.length, 2, 'a tile is two draws');

    assert.equal(run(7, 0).calls.length, 0, 'amount 0 does nothing');
    assert.equal(run(7, 1, 0, 0, 0, 40).calls.length, 0, 'an empty box does nothing');
    assert.equal(run(7, 2).calls.length, 4, 'past 1, a second layer');
    assert.equal(run(7, 0.5).calls.length, 2);
    assert.deepEqual(run(7, 2).calls, run(7, 9).calls, 'above 2 changes nothing more');
    // Odd sizes stay in their box too, and a whole 1200 x 675 panel stays a handful of draws.
    for (const [x, y, width, height] of [
      [3.5, -2, 5, 90],
      [0, 0, 331, 7],
      [-40, 12, 200.5, 163.25],
      [0, 0, 16, 16],
      [0, 0, 320, 320],
      [0, 0, 640.5, 321],
    ]) {
      inBox(run(11, 1.5, x, y, width, height), x, y, width, height);
    }
    const big = run(1, 4, 0, 0, 1200, 675);
    inBox(big, 0, 0, 1200, 675);
    assert.ok(big.calls.length <= 2 * (5 * 4 + 8 * 5), 'bounded: ' + big.calls.length);
    // The wash windows cover the whole box edge to edge, with no gap and no overlap.
    const one = run(3, 1, 0, 0, 700, 400).calls.filter(
      (call) => call[1] === stamps.find((stamp) => stamp.width === 320),
    );
    assert.equal(
      Math.round(one.reduce((sum, call) => sum + /** @type {number} */ (call[8]) * /** @type {number} */ (call[9]), 0)),
      700 * 400,
    );
  } finally {
    Reflect.deleteProperty(globalThis, 'document');
  }
});
