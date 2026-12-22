// The text cache caps and the 600-character cut. ARCHITECTURE 3.7.
// A save-derived string of any length reaches the canvas as at most 600 characters, and no text cache
// can grow past 512 entries however many different strings a save or a screen sends.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// A counting canvas stub: every string that reaches measureText, fillText or strokeText is kept.
/** @type {{ measured: string[], filled: string[], stroked: string[], canvases: number }} */
/** @type {{ measured: string[], filled: string[], stroked: string[], canvases: number }} */
const seen = { measured: [], filled: [], stroked: [], canvases: 0 };
/**
 * A 2D context stand-in that keeps the strings it is given in `seen`.
 * @returns {CanvasRenderingContext2D} the stand-in, with only the members text drawing calls
 */
function ctx2d() {
  /** @type {Record<string, unknown>} the members are added below */
  const ctx = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    lineJoin: '',
  };
  ctx.measureText = (/** @type {string} */ text) => {
    seen.measured.push(text);
    return { width: String(text).length * 7 };
  };
  ctx.fillText = (/** @type {string} */ text) => {
    seen.filled.push(text);
  };
  ctx.strokeText = (/** @type {string} */ text) => {
    seen.stroked.push(text);
  };
  ctx.scale = () => {};
  return /** @type {CanvasRenderingContext2D} */ (/** @type {unknown} */ (ctx));
}
// A stand-in with only what the code under test calls.
globalThis.document = /** @type {Document} */ (
  /** @type {unknown} */ ({
    createElement(/** @type {string} */ tag) {
      assert.equal(tag, 'canvas');
      seen.canvases++;
      const ctx = ctx2d();
      return {
        width: 0,
        height: 0,
        getContext() {
          return ctx;
        },
      };
    },
  })
);
const { TextDraw } = await import('../../src/gfx/text.js');
const CAP = 512,
  MAX_LENGTH = 600;

test('measure cache: 513 texts, the first is measured again; a text used in between is kept', () => {
  const style = { size: 31 };
  for (let i = 0; i <= CAP; i++) TextDraw.measure('m' + i, style);
  assert.equal(seen.measured.length, CAP + 1, 'each text is measured once');
  TextDraw.measure('m' + CAP, style);
  TextDraw.measure('m5', style);
  assert.equal(seen.measured.length, CAP + 1, 'a text still in the cache is not measured again');
  TextDraw.measure('m0', style);
  assert.equal(seen.measured.length, CAP + 2, 'the first text had been dropped, so it is measured again');
  assert.equal(seen.measured[CAP + 1], 'm0');
  // m0 took the place of the oldest entry, m1. m5 was used a moment ago, so it is among the newest.
  TextDraw.measure('m1', style);
  assert.equal(seen.measured.length, CAP + 3, 'the oldest entry is the one that goes');
  for (let i = 0; i < CAP - 3; i++) TextDraw.measure('n' + i, style);
  const measured = seen.measured.length;
  TextDraw.measure('m5', style);
  TextDraw.measure('m0', style);
  TextDraw.measure('m1', style);
  assert.equal(seen.measured.length, measured, 'a text that was used again outlives 509 newer ones');
  TextDraw.measure('m6', style);
  assert.equal(seen.measured.length, measured + 1);
});

test('wrap cache and label cache: 513 entries, the first is made again', () => {
  const style = { size: 32 };
  const first = TextDraw.wrap('w0', style, 300);
  assert.equal(TextDraw.wrap('w0', style, 300), first, 'the same lines come back from the cache');
  for (let i = 1; i < CAP; i++) TextDraw.wrap('w' + i, style, 300);
  assert.equal(TextDraw.wrap('w0', style, 300), first, '512 entries fit');
  for (let i = 0; i < CAP; i++) TextDraw.wrap('v' + i, style, 300);
  const again = TextDraw.wrap('w0', style, 300);
  assert.notEqual(again, first, 'after 512 newer entries the first was dropped and is made again');
  assert.deepEqual(again, first);

  const canvasesBefore = seen.canvases;
  const label = TextDraw.sprite('s0', style);
  assert.equal(TextDraw.sprite('s0', style), label);
  for (let i = 1; i <= CAP; i++) TextDraw.sprite('s' + i, style);
  assert.equal(seen.canvases - canvasesBefore, CAP + 1, 'one canvas per label');
  assert.notEqual(TextDraw.sprite('s0', style), label, 'the first label was dropped and is painted again');
  assert.equal(seen.canvases - canvasesBefore, CAP + 2);
});

test('a 5,000-character text reaches the canvas as 600 characters, by every way in', () => {
  const style = { size: 33, outline: '#000000', shadow: true };
  const long = 'x'.repeat(5000),
    ctx = ctx2d();
  const reset = () => {
    seen.measured.length = 0;
    seen.filled.length = 0;
    seen.stroked.length = 0;
  };
  const longest = (/** @type {string[]} */ list) =>
    list.reduce((/** @type {number} */ longestSoFar, item) => Math.max(longestSoFar, String(item).length), 0);
  const total = (/** @type {string[]} */ list) =>
    list.reduce((/** @type {number} */ sum, item) => sum + String(item).length, 0);

  reset();
  assert.equal(TextDraw.measure(long, style), MAX_LENGTH * 7);
  assert.deepEqual(
    seen.measured.map((text) => text.length),
    [MAX_LENGTH],
  );
  // The cut comes before the cache key: two long texts that differ only past the cut are one entry.
  TextDraw.measure(long + 'a', style);
  TextDraw.measure('x'.repeat(MAX_LENGTH), style);
  assert.equal(seen.measured.length, 1);

  reset();
  TextDraw.draw(ctx, long, 0, 0, style);
  assert.deepEqual(
    seen.filled.map((text) => text.length),
    [MAX_LENGTH, MAX_LENGTH],
    'shadow and body',
  );
  assert.deepEqual(
    seen.stroked.map((text) => text.length),
    [MAX_LENGTH],
    'outline',
  );

  reset();
  assert.equal(TextDraw.wrap(long, style, 200).join('').length, MAX_LENGTH, 'one long word is one line of 600');
  const words = 'word '.repeat(1000);
  const lines = TextDraw.wrap(words, style, 200);
  assert.equal(lines.join(' ').length, MAX_LENGTH);
  assert.ok(longest(seen.measured) <= MAX_LENGTH);

  reset();
  TextDraw.rich(ctx, long, 0, 0, { size: 33 }, 200);
  assert.equal(total(seen.filled), MAX_LENGTH);
  reset();
  TextDraw.rich(ctx, '*em* plain '.repeat(500), 0, 0, { size: 33, align: 'center' }, 200);
  assert.ok(total(seen.filled) <= MAX_LENGTH && total(seen.filled) > 300, 'drawn ' + total(seen.filled));
  assert.ok(longest(seen.measured) <= MAX_LENGTH);

  reset();
  const label = TextDraw.sprite(long, { size: 33 });
  assert.deepEqual(
    seen.filled.map((text) => text.length),
    [MAX_LENGTH],
  );
  assert.equal(label.width, MAX_LENGTH * 7 + 8, 'the label is as wide as the cut text, not the whole text');

  // A value that is not a string is turned into one before the cut; an empty text draws nothing.
  reset();
  assert.equal(TextDraw.measure(12345, style), 35);
  assert.equal(
    TextDraw.measure(
      {
        toString() {
          return 'y'.repeat(9000);
        },
      },
      style,
    ),
    MAX_LENGTH * 7,
  );
  TextDraw.draw(ctx, '', 0, 0, style);
  assert.deepEqual(seen.filled, []);
});
