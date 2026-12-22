// The 14 cutscene panels in a real browser, through __LF.extensions.gx_panels
// (src/gfx/panels/panels.debug.js). Every panel paints; no pan the cutscene runner allows shows a gap;
// only two panels stay in memory; the place where captions sit is calm.
import assert from 'node:assert/strict';
import { groupCaller, loggedErrors, read } from './lib/scenario.mjs';
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['gfx'];

const IDS = [
  'everwick_dawn',
  'lampwrights',
  'gloam_rising',
  'oathstone_hollowed',
  'flame_swallowed',
  'three_wardens',
  'dark_lantern',
  'kindling_root',
  'kindling_glass',
  'kindling_cinder',
  'hollow_gate',
  'everwick_freed',
  'hearthmere_dawn',
  'credits_bg',
];
/**
 * The four corners of the margin at zoom 1, the same asked for too far out (the runner holds those back),
 * and the tightest zoom any script uses: each as the center x and y and the zoom.
 * @type {[number, number, number][]}
 */
const PANS = [
  [0.4, 0.4, 1],
  [0.6, 0.6, 1],
  [0.4, 0.6, 1],
  [0.6, 0.4, 1],
  [0.3, 0.3, 1],
  [0.7, 0.7, 1.18],
  [0.3, 0.7, 1.18],
  [0.5, 0.5, 1.18],
];

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = groupCaller(evaluate, 'gx_panels');
  await evaluate('LF.manual(true)');
  /** @type {string[]} */
  const ids = await read(evaluate, 'LF.extensions.gx_panels.ids()');
  assert.deepEqual(ids.slice().sort(), IDS.slice().sort());
  /** @type {Record<string, number>} */
  const times = {},
    /** @type {Record<string, number>} */ busy = {};
  for (const id of IDS) {
    const depths = await call((LF, panel) => LF.extensions.gx_panels.layers(panel), id);
    assert.ok(
      Array.isArray(depths) && depths.length >= 3 && depths.length <= 4,
      id + ' is registered with 3 or 4 layers',
    );
    times[id] = await call((LF, panel) => LF.extensions.gx_panels.time(panel), id);
    assert.ok(times[id] > 0 && times[id] < 4000, id + ' painted in ' + times[id].toFixed(0) + ' ms');
    for (const panSpec of PANS) {
      const gaps = await call((LF, panel, pan) => LF.extensions.gx_panels.gaps(panel, ...pan), id, panSpec);
      assert.equal(gaps, 0, id + ' shows ' + gaps + ' uncovered pixels at pan ' + panSpec.join(', '));
    }
    // Where captions sit (the bottom 80 px of the view; src/game/cutscene.js puts a half-dark plate under
    // the text as well) the painting stays quiet: about 1 is flat color, 12 and over is a crowd of detail.
    /**
     * Measures how busy the painting is about a point.
     * @param {number} y the point's height in the view, 0 to 1
     * @returns {Promise<number>} about 1 for flat color, 12 and over for a crowd of detail
     */
    const busyAt = (y) => call((LF, panel, at) => LF.extensions.gx_panels.busy(panel, 0.5, at, 1), id, y);
    busy[id] = Math.max(await busyAt(0.42), await busyAt(0.5), await busyAt(0.58));
    assert.ok(busy[id] < 10, id + ': the caption place is busy (' + busy[id].toFixed(1) + ')');
    assert.ok(
      /** @type {number} */ (await read(evaluate, 'LF.extensions.gx_panels.count()')) <= 2,
      'at most 2 panels stay in memory',
    );
  }
  // A shown panel is a painting, not a flat fill.
  await evaluate('LF.extensions.gx_panels.show("everwick_dawn", 0.5, 0.5, 1, true, "")');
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
  assert.ok(colors > 200, 'expected a painting, saw ' + colors + ' colors');
  assert.equal(
    await evaluate('LF.extensions.gx_panels.held(0.5, 0.36, 1)'),
    true,
    'a pan past the margin is held back, as the runner does',
  );
  assert.equal(await evaluate('LF.extensions.gx_panels.held(0.5, 0.6, 1)'), false);
  /** @type {string[]} */
  const missing = await read(evaluate, 'LF.missing.slice()');
  assert.deepEqual(
    missing.filter((key) => IDS.some((id) => key === 'panel:' + id)),
    [],
    'no panel fell back',
  );
  const errors = await loggedErrors(evaluate);
  assert.deepEqual(errors, []);
  await evaluate('LF.extensions.gx_panels.clear()');
  console.log('  gfx.panels paint ms: ' + IDS.map((id) => id + ' ' + times[id].toFixed(0)).join(', '));
  console.log(
    '  gfx.panels caption place (1 flat .. 12 crowded): ' + IDS.map((id) => id + ' ' + busy[id].toFixed(1)).join(', '),
  );
}
