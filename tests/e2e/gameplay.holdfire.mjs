// The "Hold to fire" option, in a real browser (Options.holdToFire, ARCHITECTURE 7.5) for
// the Emberwright in zz_gp_range. On (the default): shots come while the trigger is held and stop when
// it is let go; a tap fires one pull. Off: one press starts firing with nothing held, the next press stops
// it. The option is set as the game stores it (the save module reads it at boot), then the page reloads.
import assert from 'node:assert/strict';
import { pageCaller, read } from './lib/scenario.mjs';
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['gameplay'];

const KEY = 'lf1d.options'; // debug builds store under the lf1d. prefix (storage-local.js)

/**
 * In the page: new projectiles over `steps` steps (the sum of the rises of the live count; a shot lives about 0.7 s).
 * @param {import('./lib/scenario.mjs').PageApi} LF the debug API
 * @param {number} steps steps
 * @returns {number} projectiles that appeared
 */
function countShots(LF, steps) {
  /** @type {() => number} the live projectiles now */
  const live = () => {
    const count = LF.state().projectiles;
    if (count === undefined) throw new Error('no game in play');
    return count;
  };
  let seen = 0,
    last = live();
  for (let i = 0; i < steps; i++) {
    LF.step(1);
    const projectiles = live();
    if (projectiles > last) seen += projectiles - last;
    last = projectiles;
  }
  return seen;
}

/**
 * Stores the option as the game does, reloads the page and starts a new game in the range.
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @param {boolean} hold the option: hold to fire
 */
async function boot(page, evaluate, hold) {
  await page.evaluate(([storageKey, holdToFire]) => {
    localStorage.setItem(storageKey, JSON.stringify({ v: 1, holdToFire }));
  }, /** @type {[string, boolean]} */ ([KEY, hold]));
  await page.reload();
  await page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 10000 });
  await evaluate('LF.manual(true)');
  assert.equal(await evaluate('LF.newGame({ cls: "emberwright", seed: 4, room: "zz_gp_range" })'), true);
  await evaluate('(LF.input.aimDir(1, 0), LF.step(20))');
}

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  // On: hold, let go, tap.
  await boot(page, evaluate, true);
  /** @type {number} */
  const rate = await read(evaluate, 'LF.state().hero.stats.shotRate'); // 5 x (1 + 0.06 x Focus 4) = 6.2 pulls a second
  const lo = Math.floor(rate),
    hi = Math.ceil(rate) + 1; // one second from a ready trigger: the first pull leaves at once
  await evaluate('LF.input.hold("shoot")');
  /** @type {number} */
  const held = await call(countShots, 60);
  await evaluate('LF.input.release("shoot")');
  const after = await call(countShots, 60);
  assert.ok(held >= lo && held <= hi, 'hold on: one second held fires ' + lo + ' to ' + hi + ' times, fired ' + held);
  assert.equal(after, 0, 'hold on: nothing after the trigger is let go');
  await evaluate('LF.input.press("shoot", 1)');
  assert.equal(await call(countShots, 60), 1, 'hold on: a tap fires one pull');

  // Off: a press starts firing, nothing held; the next press stops it.
  await boot(page, evaluate, false);
  await evaluate('LF.input.press("shoot", 1)');
  /** @type {number} */
  const toggled = await call(countShots, 60);
  assert.ok(
    toggled >= lo && toggled <= hi,
    'hold off: one press keeps firing ' + lo + ' to ' + hi + ' times in a second without holding, fired ' + toggled,
  );
  await evaluate('LF.input.press("shoot", 1)');
  await evaluate('LF.step(2)');
  assert.equal(await call(countShots, 60), 0, 'hold off: the next press stops it');

  assert.deepEqual(await call((LF) => LF.errors.map((/** @type {{ msg: string }} */ error) => error.msg)), []);
  await page.evaluate((key) => localStorage.removeItem(key), KEY); // leave the option as it was
  console.log(
    'e2e: gameplay.holdfire: Emberwright (' +
      rate.toFixed(1) +
      ' a second), hold on: ' +
      held +
      ' pulls held for 1 s, 0 after, 1 per tap; hold off: ' +
      toggled +
      ' pulls from one press, 0 after the next',
  );
}
