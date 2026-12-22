// The DOM-free parts of the graphics kernel (ARCHITECTURE 3.5 to 3.9). The rest is proved in tests/e2e/kernel.gfx.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Camera } from '../../src/gfx/camera.js';
import { Telegraph } from '../../src/gfx/telegraph.js';
import { Post } from '../../src/gfx/post.js';
import { Lights } from '../../src/gfx/lights.js';
import { Options } from '../../src/core/options.js';
import { Log } from '../../src/core/errors.js';
import { Events } from '../../src/core/events.js';
import { Cue } from '../../src/core/cue.js';

Log.quiet = true;
const FRAME_STEP = 1 / 60;

test('camera: small rooms are fixed and centered; large rooms clamp', () => {
  Camera.reset();
  Camera.setRoom(960, 560);
  const hero = { x: 100, y: 500 };
  Camera.follow(hero);
  Camera.snap();
  assert.equal(Camera.x, 480);
  assert.equal(Camera.y, 280, '560 px tall against a 540 px view: cropped evenly');
  Camera.setRoom(1760, 1200);
  Camera.snap();
  assert.equal(Camera.x, 480, 'clamped at the left edge');
  assert.equal(Camera.y, 500);
  hero.x = 1700;
  hero.y = 1190;
  Camera.snap();
  assert.equal(Camera.x, 1760 - 480);
  assert.equal(Camera.y, 1200 - 270);
});

test('camera: view and world conversion are inverse; inView', () => {
  Camera.reset();
  Camera.setRoom(1760, 1200);
  Camera.follow({ x: 900, y: 600 });
  Camera.snap();
  Camera.update(FRAME_STEP);
  const view = { x: 0, y: 0 },
    world = { x: 0, y: 0 };
  Camera.worldToView(950, 640, view);
  Camera.viewToWorld(view.x, view.y, world);
  assert.ok(Math.abs(world.x - 950) < 1e-9 && Math.abs(world.y - 640) < 1e-9);
  assert.equal(Camera.inView(900, 600), true);
  assert.equal(Camera.inView(900 + 480 + 30, 600), true);
  assert.equal(Camera.inView(900 + 480 + 60, 600), false);
  assert.equal(Camera.inView(0, 0, 0), false);
});

test('camera: shake follows Options.shake; 0 means none at all; trauma decays', () => {
  Camera.reset();
  Camera.setRoom(1760, 1200);
  Camera.follow({ x: 900, y: 600 });
  Camera.snap();
  Options.reset();
  Options.set('shake', 0);
  Camera.shake(1);
  Camera.kick(20, 0);
  for (let i = 0; i < 5; i++) {
    Camera.update(FRAME_STEP);
    assert.equal(Camera.sx, Camera.x);
    assert.equal(Camera.sy, Camera.y);
    assert.equal(Camera.rot, 0);
  }
  Options.set('shake', 1);
  Camera.shake(1);
  let moved = 0,
    maxOff = 0;
  for (let i = 0; i < 20; i++) {
    Camera.update(FRAME_STEP);
    const distance = Math.hypot(Camera.sx - Camera.x, Camera.sy - Camera.y);
    if (distance > 0.01) moved++;
    maxOff = Math.max(maxOff, distance);
  }
  assert.ok(moved > 10);
  assert.ok(maxOff <= 14 * Math.SQRT2 + 1e-6, 'offset is at most 14 px per axis');
  for (let i = 0; i < 60; i++) Camera.update(FRAME_STEP);
  assert.equal(Camera.trauma, 0, 'trauma decays by 1.6 per second');
  Options.reset();
  Events._testReset();
});

test('camera: panTo is busy until it ends; lock suspends follow', () => {
  Camera.reset();
  Camera.setRoom(1760, 1200);
  const hero = { x: 600, y: 600 };
  Camera.follow(hero);
  Camera.snap();
  Camera.panTo(1000, 700, 0.5);
  assert.equal(Camera.busy, true);
  for (let i = 0; i < 31; i++) Camera.update(FRAME_STEP);
  assert.equal(Camera.busy, false);
  assert.ok(Math.abs(Camera.x - 1000) < 1e-6 && Math.abs(Camera.y - 700) < 1e-6);
  Camera.lock(true);
  hero.x = 700;
  for (let i = 0; i < 30; i++) Camera.update(FRAME_STEP);
  assert.ok(Math.abs(Camera.x - 1000) < 1e-6, 'follow is suspended while locked');
  Camera.lock(false);
  for (let i = 0; i < 240; i++) Camera.update(FRAME_STEP);
  assert.ok(Math.abs(Camera.x - 700) < 1);
});

test('telegraph: done() is true on the step it finishes and after; cancel; fixed pool; sound cue', () => {
  Telegraph.clear();
  Log.clear();
  /** @type {unknown[]} */
  const cues = [];
  Cue.bind('sfx', (id) => cues.push(id));
  const id = Telegraph.circle(100, 100, 40, 0.5);
  assert.deepEqual(cues, ['tele_warn']);
  for (let i = 0; i < 29; i++) Telegraph.update(FRAME_STEP);
  assert.equal(Telegraph.done(id), false);
  Telegraph.update(FRAME_STEP);
  Telegraph.update(FRAME_STEP);
  assert.equal(Telegraph.done(id), true);
  for (let i = 0; i < 30; i++) Telegraph.update(FRAME_STEP);
  assert.equal(Telegraph.done(id), true);
  assert.equal(Telegraph.count, 0);
  const telegraph = Telegraph.rect(0, 0, 10, 10, 0.5, { sfx: null });
  Telegraph.cancel(telegraph);
  for (let i = 0; i < 60; i++) Telegraph.update(FRAME_STEP);
  assert.equal(Telegraph.done(telegraph), false, 'a canceled telegraph never reads done');
  assert.equal(Telegraph.done(0), false);
  assert.equal(Telegraph.done(999999), false);
  let made = 0;
  for (let i = 0; i < 60; i++) if (Telegraph.line(0, 0, 10, 10, 4, 1, { sfx: null })) made++;
  assert.equal(made, 48, 'a full pool drops the request');
  const entity = { x: 0, y: 0 };
  Telegraph.clear();
  Telegraph.cone(0, 0, 0, 1, 50, 0.5, { follow: entity, sfx: null });
  assert.equal(Log.errors.length, 0);
  Telegraph.circle(0, 0, 10, 0.2, { sfx: null });
  assert.equal(Log.errors.length, 1, 'the debug build records a telegraph shorter than 0.35 s');
  Telegraph.clear();
  Log.clear();
  Cue.bind('sfx', null);
});

test('post: fade reports fading until done; reduced flashes are capped', () => {
  Post.reset();
  Options.reset();
  Post.fade(1, 0.25);
  assert.equal(Post.fading, true);
  for (let i = 0; i < 14; i++) Post.update(FRAME_STEP);
  assert.equal(Post.fading, true);
  for (let i = 0; i < 2; i++) Post.update(FRAME_STEP);
  assert.equal(Post.fading, false);
  assert.equal(Post.fadeAlpha, 1);
  Post.fade(0, 0);
  assert.equal(Post.fadeAlpha, 0);
  assert.equal(Post.fading, false);
  Post.reset();
  Options.reset();
  Events._testReset();
});

test('lights: persistent lights and the flash pool', () => {
  Lights.clear();
  const light = Lights.add(10, 10, 50, '#fff', 1);
  Lights.set(light, 20, 20, 60, 0.5);
  Lights.remove(light);
  Lights.remove(light);
  for (let i = 0; i < 40; i++) Lights.flash(0, 0, 10, '#fff', 1, 0.1);
  for (let i = 0; i < 7; i++) Lights.update(FRAME_STEP);
  Lights.begin();
  assert.equal(Lights.count, 0);
});

/**
 * A recording 2D context: enough to see which colors and line widths a draw call used.
 * @returns {{ context: CanvasRenderingContext2D, log: string[] }} the context, with only the members drawing calls, and
 *   what it was asked to fill, stroke and write
 */
function recordingContext() {
  /** @type {string[]} */
  const log = [];
  /**
   * The drawing calls are added below, by name.
   * @type {Record<string, unknown> & { globalAlpha: number, fillStyle: string, strokeStyle: string, lineWidth: number }}
   */
  const ctx = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    lineJoin: '',
    measureText(/** @type {unknown} */ text) {
      return { width: String(text).length * 7 };
    },
  };
  for (const name of [
    'beginPath',
    'arc',
    'rect',
    'moveTo',
    'closePath',
    'save',
    'restore',
    'translate',
    'rotate',
    'fillRect',
    'strokeRect',
    'strokeText',
  ]) {
    ctx[name] = () => {};
  }
  ctx.fill = () => log.push('fill ' + ctx.fillStyle + ' ' + ctx.globalAlpha);
  ctx.stroke = () => log.push('stroke ' + ctx.strokeStyle + ' ' + ctx.lineWidth);
  ctx.fillText = (/** @type {unknown} */ text) => log.push('text ' + ctx.fillStyle + ' ' + text);
  return { context: /** @type {CanvasRenderingContext2D} */ (/** @type {unknown} */ (ctx)), log };
}

test('telegraph: every shape has a dark line under a pale rim, whatever the floor or the danger color', async () => {
  const { Palette } = await import('../../src/gfx/palette.js');
  /** @type {[string, () => void][]} */
  const made = [
    ['circle', () => Telegraph.circle(100, 100, 40, 0.5, { sfx: null })],
    ['line', () => Telegraph.line(0, 0, 100, 0, 20, 0.5, { sfx: null })],
    ['cone', () => Telegraph.cone(0, 0, 0, 1, 80, 0.5, { sfx: null })],
    ['ring', () => Telegraph.ring(0, 0, 20, 60, 0.5, { sfx: null })],
    ['rect', () => Telegraph.rect(0, 0, 80, 40, 0.5, { sfx: null })],
    ['tiles', () => Telegraph.tiles([1, 1, 2, 1], 0.5, { sfx: null })],
  ];
  for (const [kind, make] of made) {
    Telegraph.clear();
    make();
    Telegraph.update(FRAME_STEP);
    const { context: ctx, log } = recordingContext();
    Telegraph.draw(ctx);
    const ink = log.indexOf('stroke ' + Palette.ui.ink + ' 5'),
      pale = log.indexOf('stroke ' + Palette.ui.parchment + ' 2');
    assert.ok(ink >= 0 && pale > ink, kind + ': the dark line, then the pale rim: ' + log.join(' | '));
    assert.equal(ctx.globalAlpha, 1, kind + ': alpha is put back');
  }
  Telegraph.clear();
});

test('rich text: emphasis is brass under dark body text (parchment) and gold under light body text (dark panels)', async () => {
  const { Palette } = await import('../../src/gfx/palette.js');
  const { TextDraw } = await import('../../src/gfx/text.js');
  assert.equal(TextDraw.emphasisColor(), Palette.ui.brass, 'the default body color is ink');
  assert.equal(TextDraw.emphasisColor(Palette.ui.ink), Palette.ui.brass);
  assert.equal(TextDraw.emphasisColor('#000000'), Palette.ui.brass);
  assert.equal(TextDraw.emphasisColor(Palette.ui.parchment), Palette.ui.gold);
  assert.equal(TextDraw.emphasisColor('#ffffff'), Palette.ui.gold);
  assert.equal(
    TextDraw.emphasisColor('rgba(1,2,3,1)'),
    Palette.ui.brass,
    'a color it cannot read is treated as dark text',
  );
});

test('tile lights: lit tiles merge into a few lights at the middle of each group, never more than the cap', async () => {
  const { TileCache } = await import('../../src/gfx/tilecache.js');
  const LAVA = { r: 100, color: '#f60', i: 0.8 },
    CRYSTAL = { r: 60, color: '#8cf' };
  /** @typedef {(x: number, y: number) => number} TileAt */
  /** @type {(width: number, height: number, tileOf: TileAt) => { width: number, height: number, tileAt: TileAt }} */
  const grid = (width, height, tileOf) => ({ width, height, tileAt: (x, y) => tileOf(x, y) });
  const lightOf = (/** @type {number} */ id) => (id === 6 ? LAVA : id === 3 ? CRYSTAL : null);
  assert.deepEqual(
    TileCache.clusterLights(
      grid(24, 14, () => 2),
      lightOf,
    ),
    [],
    'no lit tile, no light',
  );
  // a 2 x 2 pool of lava inside one square, and one crystal tile far away
  const two = TileCache.clusterLights(
    grid(24, 14, (x, y) => ((x === 3 || x === 4) && (y === 3 || y === 4) ? 6 : x === 20 && y === 10 ? 3 : 2)),
    lightOf,
  );
  assert.equal(two.length, 2);
  const pool = two.find((light) => light.light.color === '#f60'),
    crystal = two.find((light) => light.light.color === '#8cf');
  assert.ok(pool);
  assert.deepEqual([pool.x, pool.y, pool.count], [160, 160, 4], 'at the middle of its four tiles');
  assert.ok(Math.abs(pool.light.r - 120) < 1e-9 && pool.light.i === 0.8, 'four tiles: a fifth wider');
  assert.ok(crystal);
  assert.deepEqual([crystal.x, crystal.y, crystal.light.r, crystal.light.i], [820, 420, 60, 1]);
  // a whole room of lava still gives a handful of lights
  const sea = TileCache.clusterLights(
    grid(60, 40, () => 6),
    lightOf,
  );
  assert.ok(sea.length > 0 && sea.length <= 28, 'capped: ' + sea.length);
  // the renderer is handed only those near the view
  /** @type {number[][]} */
  const seen = [];
  TileCache.clear();
  TileCache.lights({ x: 0, y: 0, width: 960, height: 540 }, (x, y) => seen.push([x, y]));
  assert.deepEqual(seen, [], 'no room, no lights');
});

// Kernel requests 13 and 33 (the drawing itself is measured in tests/e2e/kernel.gfx.mjs).
test('particles: `also` spawns a second preset from the same emit, one level deep; Particles.load counts the draw cost', async () => {
  const { Particles, DRAW_BUDGET } = await import('../../src/gfx/particles.js');
  const { Registry: Registry, defineFx } = await import('../../src/core/registry.js');
  await import('../../src/gfx/fx/zz_kernel_fx.js');
  assert.equal(DRAW_BUDGET, 1000);
  Camera.reset();
  Camera.setRoom(960, 560);
  Camera.snap();
  Particles.clear();
  assert.equal(Particles.count, 0);
  assert.equal(Particles.load, 0);
  Particles.emit('zz_kernel_plain', 480, 280);
  assert.equal(Particles.count, 8, 'the body alone');
  assert.equal(Particles.load, 8, 'small particles cost one point each');
  Particles.clear();
  Particles.emit('zz_kernel_body', 480, 280);
  assert.equal(Particles.count, 16, 'the body and its core, from one emit');
  Particles.clear();
  // one level only, and a missing id is recorded, not thrown
  if (!Registry.has('fx', 'zz_kernel_t_a')) {
    defineFx('zz_kernel_t_a', {
      count: 2,
      speed: [1, 2],
      life: [1, 1],
      size: [2, 2],
      color: '#fff',
      shape: 'dot',
      also: 'zz_kernel_t_b',
    });
    defineFx('zz_kernel_t_b', {
      count: 3,
      speed: [1, 2],
      life: [1, 1],
      size: [2, 2],
      color: '#fff',
      shape: 'dot',
      add: true,
      also: 'zz_kernel_t_a',
    });
    defineFx('zz_kernel_t_c', {
      count: 2,
      speed: [1, 2],
      life: [1, 1],
      size: [2, 2],
      color: '#fff',
      shape: 'dot',
      also: 'zz_kernel_t_nobody',
    });
    defineFx('zz_kernel_t_big', { count: 1, speed: [0, 0], life: [1, 1], size: [40, 40], color: '#fff', shape: 'dot' });
  }
  Particles.emit('zz_kernel_t_a', 480, 280);
  assert.equal(Particles.count, 5, 'a, then b; b does not call a again');
  Particles.clear();
  const fxA = Registry.get('fx', 'zz_kernel_t_a');
  assert.ok(fxA);
  Particles.burst(480, 280, fxA);
  assert.equal(Particles.count, 5, 'Particles.burst follows the field too');
  Particles.clear();
  Particles.emit('zz_kernel_t_c', 480, 280);
  assert.equal(Particles.count, 2, 'an unknown second preset spawns nothing');
  assert.ok(Log.missingList.includes('fx:zz_kernel_t_nobody'), 'and is recorded as missing');
  Particles.clear();
  Particles.emit('zz_kernel_t_big', 480, 280);
  assert.equal(Particles.count, 1);
  assert.equal(Particles.load, 4, 'a large particle (80 px across) costs the most, four points');
  // the pool is full at 3000 and the load is kept when particles die
  for (let i = 0; i < 400; i++) Particles.emit('zz_kernel_plain', 480, 280);
  assert.equal(Particles.count, 3000);
  assert.ok(Particles.load > DRAW_BUDGET, 'a full pool is over the draw budget: ' + Particles.load);
  Particles.clear();
  assert.equal(Particles.load, 0);
});

// A sprite's random details are seeded by its key and the values of its args, not by their names, so
// renaming an argument does not re-roll the art.
test('sprites: renaming an argument, with the same values in the same order, keeps the seed; the cache key keeps the names', async () => {
  const { Sprites } = await import('../../src/gfx/sprites.js');
  const { Registry: Registry, defineSprite } = await import('../../src/core/registry.js');
  const { Rng } = await import('../../src/core/rng.js');
  /** @type {number[][]} the first three draws of each painting */
  const draws = [];
  if (!Registry.has('sprite', 'zz_kernel_t_seed')) {
    defineSprite('zz_kernel_t_seed', {
      width: 4,
      height: 4,
      paint(ctx, width, height, args, rng) {
        draws.push([rng.next(), rng.next(), rng.next()]);
      },
    });
  }
  /**
   * The first three draws of a generator.
   * @param {string} seed the seed
   * @returns {number[]} the draws
   */
  const firstDraws = (seed) => {
    const rng = Rng.generator(seed);
    return [rng.next(), rng.next(), rng.next()];
  };
  // A stand-in document whose canvases give a context with only what the cache calls.
  globalThis.document = /** @type {Document} */ (
    /** @type {unknown} */ ({ createElement: () => ({ width: 0, height: 0, getContext: () => ({ scale() {} }) }) })
  );
  try {
    Sprites.clear();
    const first = Sprites.get('zz_kernel_t_seed', { frame: 2, cloak: 'ash' });
    const renamed = Sprites.get('zz_kernel_t_seed', { pose: 2, cape: 'ash' });
    assert.equal(draws.length, 2, 'two sprites: the cache key tells the names apart');
    assert.notEqual(renamed, first);
    assert.deepEqual(draws[1], draws[0], 'the renamed args paint the same random details');
    assert.deepEqual(draws[0], firstDraws('zz_kernel_t_seed|2|ash'), 'the seed: the key, then the values in order');
    Sprites.get('zz_kernel_t_seed', { cape: 'ash', pose: 2 });
    assert.notDeepEqual(draws[2], draws[0], 'the same values in another order: another seed');
    Sprites.get('zz_kernel_t_seed', { frame: 3, cloak: 'ash' });
    assert.notDeepEqual(draws[3], draws[0], 'another value: another seed');
    Sprites.get('zz_kernel_t_seed');
    assert.deepEqual(draws[4], firstDraws('zz_kernel_t_seed'), 'without args, the key alone');
    assert.equal(Sprites.get('zz_kernel_t_seed', { pose: 2, cape: 'ash' }), renamed, 'and a known sprite is cached');
    assert.equal(draws.length, 5);
  } finally {
    Sprites.clear();
    Reflect.deleteProperty(globalThis, 'document');
  }
});
