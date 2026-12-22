// The graphics kernel in a real browser (ARCHITECTURE 3.5 to 3.9): the camera, the sprite cache, effects and their pool, and
// the light. Uses only zz_kernel_* content and its debug hook LF.extensions.kernel_gfx.
import assert from 'node:assert/strict';
import { gameCaller, need, loggedErrors, read } from './lib/scenario.mjs';

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const game = gameCaller(evaluate);
  await evaluate('LF.manual(true)');
  /**
   * What the graphics kernel's self test found (src/gfx/art/zz_kernel_gfx.debug.js, `selfTest`).
   * @type {{ cameraSmallRoom: number[], spriteCached: boolean, spriteArgsDiffer: boolean, flashCached: boolean,
   *   spritePixels: number, measure: boolean, wrapLines: number, wrapCached: boolean, particlesCapped: boolean,
   *   particles: number, drawn: number, lights: number, telegraphs: number, telegraphDone: boolean,
   *   telegraphDoneAfter: boolean, panels: number, canvas: number[], scale: number, makeCanvas: number }}
   */
  const selfTest = await read(evaluate, 'LF.extensions.kernel_gfx.selfTest()');
  assert.deepEqual(
    selfTest.cameraSmallRoom,
    [480, 280],
    'a standard 24 x 14 room never scrolls: the camera is centered',
  );
  assert.equal(selfTest.spriteCached, true);
  assert.equal(selfTest.spriteArgsDiffer, true);
  assert.equal(selfTest.flashCached, true);
  assert.ok(selfTest.spritePixels > 0 && selfTest.spritePixels < 48e6);
  assert.equal(selfTest.measure, true);
  assert.ok(selfTest.wrapLines >= 3);
  assert.equal(selfTest.wrapCached, true);
  assert.equal(selfTest.particlesCapped, true, 'the particle pool is fixed at 3000');
  assert.ok(selfTest.particles > 0);
  assert.equal(selfTest.drawn, 3);
  assert.ok(selfTest.lights >= 2);
  assert.equal(selfTest.telegraphs, 2);
  assert.equal(selfTest.telegraphDone, false);
  assert.equal(selfTest.telegraphDoneAfter, true);
  assert.equal(selfTest.panels, 2, 'at most 2 panels stay in memory');
  assert.deepEqual(selfTest.canvas, [960 * selfTest.scale, 540 * selfTest.scale]);
  assert.equal(selfTest.makeCanvas, 4);
  // The frame it drew is not blank and not one flat color.
  const colors = await page.evaluate(() => {
    const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('game')), // the game page has it
      pixels = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).getImageData(
        0,
        0,
        canvas.width,
        canvas.height,
      ).data,
      seen = new Set();
    for (let i = 0; i < pixels.length; i += 4 * 53) seen.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
    return seen.size;
  });
  assert.ok(colors > 20, 'expected a painted frame, saw ' + colors + ' colors');
  // The three fallbacks used on purpose are recorded, and nothing else is.
  /** @type {string[]} */
  const missing = await read(evaluate, 'LF.missing.slice().sort()');
  // only the ids this scenario asks for: other content in the build may add fallbacks of its own to the list
  assert.deepEqual(
    missing.filter((key) => key.includes('zz_kernel_absent')),
    ['panel:zz_kernel_absent_a', 'panel:zz_kernel_absent_b', 'sprite:zz_kernel_absent'],
  );
  // Effects in the dark. A painted body is drawn under the darkness and dims with it; a preset
  // that names a core with `also` gets additive particles above the darkness from the same emit. In a dark room,
  // far from the hero's light, the effect with a core is clearly brighter than the floor round it and than the body alone.
  assert.equal(await evaluate('LF.newGame({ seed: 2, room: "zz_kernel_court" })'), true);
  await evaluate('(LF.dark(0.9), LF.step(20, true))');
  /** @type {import('./lib/scenario.mjs').PageHero} */
  const hero = await read(evaluate, 'LF.state().hero');
  const at = { x: 740, y: 140 };
  assert.ok(
    Math.hypot(at.x - hero.x, at.y - hero.y) > 2 * need(hero.stats, "the hero's stats").lightRadius,
    "the spot is well outside the hero's light",
  );
  const luminanceOf = async (/** @type {string | null} */ id) => {
    await evaluate('LF.fx.clear()');
    if (id) await game((LF, fx, x, y) => LF.fx.emit(fx, x, y), id, at.x, at.y);
    await evaluate('LF.step(6, true)');
    const view = { x: at.x, y: at.y - 10 }; // a 24 x 14 room: the camera stands at 480, 280 (checked above), the view is 540 high
    return page.evaluate((point) => {
      // read from a copy made for reading, so the game's own canvas is not turned into a slow one
      const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('game')), // the game page has it
        scale = canvas.width / 960,
        copy = document.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      const ctx = /** @type {CanvasRenderingContext2D} */ (copy.getContext('2d', { willReadFrequently: true }));
      ctx.drawImage(canvas, 0, 0);
      /** @type {(x: number, y: number, radius: number) => number} */
      const mean = (x, y, radius) => {
        const pixels = ctx.getImageData(
          Math.round((x - radius) * scale),
          Math.round((y - radius) * scale),
          Math.round(2 * radius * scale),
          Math.round(2 * radius * scale),
        ).data;
        let sum = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          sum += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
        }
        return sum / (pixels.length / 4);
      };
      return {
        spot: mean(point.x, point.y, 8),
        floor: (mean(point.x - 70, point.y, 8) + mean(point.x + 70, point.y, 8) + mean(point.x, point.y + 70, 8)) / 3,
      };
    }, view);
  };
  const none = await luminanceOf(null),
    plain = await luminanceOf('zz_kernel_plain'),
    cored = await luminanceOf('zz_kernel_body');
  /** @type {number} */
  const effects = await read(evaluate, 'LF.fx.count()');
  assert.ok(effects > 8, 'one emit spawned the body and its core');
  assert.ok(none.spot < 40, 'the room is dark there: ' + none.spot.toFixed(1));
  assert.ok(
    cored.spot > cored.floor * 3 && cored.spot > cored.floor + 40,
    'with a core the effect stands out of the dark: ' +
      cored.spot.toFixed(1) +
      ' against a floor of ' +
      cored.floor.toFixed(1),
  );
  assert.ok(
    cored.spot > plain.spot * 2,
    'and is far brighter than the painted body alone: ' + cored.spot.toFixed(1) + ' against ' + plain.spot.toFixed(1),
  );
  console.log(
    'e2e: kernel.gfx: in the dark, floor ' +
      cored.floor.toFixed(1) +
      ', painted body ' +
      plain.spot.toFixed(1) +
      ', body with a core ' +
      cored.spot.toFixed(1) +
      ' (luminance 0 to 255)',
  );
  await evaluate('LF.dark(null)');
  // The draw budget. Every particle is drawn while the pool costs no more than the budget;
  // with the pool full (3000) a frame draws a steady share near the budget, and the same number the next frame.
  const drawn = () =>
    page.evaluate(() => {
      const api = window.__LF;
      if (!api) throw new Error('no debug interface on this page');
      /** @type {(CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D)[]} */
      const kinds = [CanvasRenderingContext2D.prototype];
      const prototypes = kinds.concat(
        typeof OffscreenCanvasRenderingContext2D === 'undefined' ? [] : [OffscreenCanvasRenderingContext2D.prototype],
      );
      /** @typedef {Parameters<CanvasRenderingContext2D['drawImage']>[0]} DrawnImage any image a context draws */
      /** @typedef {CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D} Context2D */
      /**
       * The real drawImage of each prototype, called with whichever of its three forms the game used.
       * @type {((this: Context2D, img: DrawnImage, ...rest: number[]) => void)[]}
       */
      const real = prototypes.map((prototype) => prototype.drawImage);
      let atlasDraws = 0;
      prototypes.forEach((prototype, i) => {
        // Counts the nine-argument form (a source rectangle) drawn from the 1024 x 512 particle atlas.
        /**
         * @this {Context2D}
         * @param {DrawnImage & { width?: unknown, height?: unknown }} img the image (a video frame has no width or
         *   height)
         * @param {...number} rest the rectangles
         * @returns {void}
         */
        prototype.drawImage = function (img, ...rest) {
          if (rest.length === 8 && img && img.width === 1024 && img.height === 512) atlasDraws++;
          return real[i].call(this, img, ...rest);
        };
      });
      try {
        api.step(0, true);
      } finally {
        prototypes.forEach((prototype, i) => {
          prototype.drawImage = real[i];
        });
      }
      return atlasDraws;
    });
  const fill = (/** @type {number} */ times) =>
    game((LF, count) => {
      for (let i = 0; i < count; i++) LF.fx.emit('zz_kernel_plain', 480, 280);
      return LF.fx.count();
    }, times);
  await evaluate('LF.fx.clear()');
  assert.equal(await fill(100), 800);
  const few = await drawn();
  assert.equal(few, 800, 'under the budget every particle is drawn');
  assert.equal(await fill(400), 3000, 'the pool is still 3000');
  const full = await drawn(),
    again = await drawn();
  assert.ok(full >= 800 && full <= 1000, 'a full pool draws a share near the budget of 1000: ' + full);
  assert.equal(again, full, 'and the same share the next frame (no flicker)');
  console.log('e2e: kernel.gfx: 800 particles, 800 drawn; 3000 particles, ' + full + ' drawn a frame');
  await evaluate('LF.fx.clear()');
  const errors = await loggedErrors(evaluate);
  assert.deepEqual(errors, []);
  await evaluate('LF.extensions.kernel_gfx.cleanup()');
}
