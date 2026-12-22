// The graphics content: effect presets, weather, sprites, tilesets and the skin, checked
// without a browser. The painters run against a context that only counts calls, so a painter that
// throws on some tile, frame or argument fails here and not in play.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Registry } from '../../src/core/registry.js';
import { REGION_IDS, NPC_IDS, RESOURCE_IDS, WEATHER_IDS, CLASS_IDS } from '../../src/core/const.js';
import { Palette } from '../../src/gfx/palette.js';
import { Rng } from '../../src/core/rng.js';
import * as Kit from '../../src/gfx/art/_tilekit.js';
import { FIGURE, FIGURE_FRAMES } from '../../src/gfx/art/_figure.js';
import { NPC_IDLE } from '../../src/gfx/art/villagers.js';
import { PICKUP_KINDS } from '../../src/gfx/art/pickups.js';
import { ICON_NAMES } from '../../src/gfx/art/icons.js';
import '../../src/gfx/fx/presets.js';
import '../../src/gfx/weather/weather.js';
import '../../src/gfx/art/tilesets.js';
import '../../src/gfx/art/hero.js';
import '../../src/gfx/art/villagers.js';
import '../../src/gfx/art/skin.js';
import { isHex, luminance } from './gfx.lib.mjs';

/** @typedef {import('../../src/gfx/particles.js').FxSpec} FxSpec */
/**
 * A context that accepts anything and counts it: `calls` counts each kind of call, `seq` lists the calls a painter
 * made with their numbers (not the gradients), `images` holds every drawImage's arguments once one is made. A test
 * may put its own member in place of a call, such as `ellipse`, and keep what it saw in `sizes`. It stands in for
 * the canvas context the painters are handed.
 * @typedef {{ calls: Record<string, number>, sequence: string[], images: number[][], sizes: number[],
 *   ellipse: (...args: number[]) => void, globalAlpha: number, globalCompositeOperation: string,
 *   lineWidth: number } & CanvasRenderingContext2D} LooseContext
 */
/** @returns {LooseContext} a new one */
function looseContext() {
  /** @type {Record<string, number>} */
  const calls = {},
    /** @type {string[]} */
    sequence = [],
    /** @type {Record<string | symbol, unknown> & { images?: unknown[][] }} */
    store = { calls, sequence, globalAlpha: 1, globalCompositeOperation: 'source-over', lineWidth: 1 };
  const gradient = { addColorStop() {} };
  // The members it does not hold are made when they are first read (see `get`); the type says what the tests read.
  return /** @type {LooseContext} */ (
    /** @type {unknown} */ (
      new Proxy(store, {
        get(target, key) {
          if (key in target) return target[key];
          if (typeof key !== 'string') return undefined;
          if (key === 'createRadialGradient' || key === 'createLinearGradient' || key === 'createPattern') {
            return () => {
              calls[key] = (calls[key] || 0) + 1;
              return gradient;
            };
          }
          if (key === 'measureText') return (/** @type {unknown} */ text) => ({ width: String(text).length * 9 });
          if (key === 'drawImage') {
            return (/** @type {unknown[]} */ ...args) => {
              calls.drawImage = (calls.drawImage || 0) + 1;
              (target.images || (target.images = [])).push(args);
            };
          }
          return (/** @type {unknown[]} */ ...args) => {
            calls[key] = (calls[key] || 0) + 1;
            sequence.push(
              key +
                '(' +
                args.map((argument) => (typeof argument === 'number' ? argument.toFixed(1) : '')).join(',') +
                ')',
            );
          };
        },
        set(target, key, value) {
          target[key] = value;
          return true;
        },
      })
    )
  );
}
/**
 * Runs `fn` with a stand-in document whose canvases give loose contexts.
 * @template T
 * @param {() => T} fn what to run
 * @returns {T} what it gave
 */
function withDocument(fn) {
  // A stand-in with only what the code under test calls.
  globalThis.document = /** @type {Document} */ (
    /** @type {unknown} */ ({
      createElement() {
        const ctx = looseContext();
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
  try {
    return fn();
  } finally {
    Reflect.deleteProperty(globalThis, 'document');
  }
}
/**
 * @param {LooseContext} ctx a context a painter used
 * @param {string} what the painter, for the message
 */
function balanced(ctx, what) {
  assert.equal(ctx.calls.save || 0, ctx.calls.restore || 0, what + ': every save has its restore');
}
/**
 * A registered sprite; the test fails when there is none.
 * @param {string} key the sprite key
 * @returns {import('../../src/gfx/sprites.js').SpriteDefinition} its definition
 */
function sprite(key) {
  const definition = Registry.get('sprite', key);
  assert.ok(definition, 'sprite ' + key + ' is registered');
  return definition;
}
/**
 * Fails the test unless a region's tileset is registered with every part the tileset art gives one.
 * @param {import('../../src/gfx/tilecache.js').TilesetDefinition | undefined} tileset what the registry holds for the
 *   region
 * @param {string} region the region id, for the message
 * @returns {asserts tileset is Required<import('../../src/gfx/tilecache.js').TilesetDefinition>} nothing; tileset has
 *   every part
 */
function assertRegionTileset(tileset, region) {
  assert.ok(tileset, 'tileset ' + region);
  assert.ok(
    tileset.paintOver && tileset.animated && tileset.drawAnimated && tileset.tileLight,
    region + ': a tileset with every part',
  );
}
// What a painter drew, as a string to compare: the calls in order with their numbers (gradients, which paint.js makes once and keeps, are not in it).
const drawn = (/** @type {LooseContext} */ ctx) => ctx.sequence.join(' ');
/**
 * Paints a sprite on a loose context and checks its saves are balanced.
 * @param {string} key the sprite
 * @param {import('../../src/gfx/sprites.js').SpriteArgs} [args] what the sprite is painted with, such as the frame
 * @returns {LooseContext} the context, with what was drawn
 */
function paintSprite(key, args) {
  const definition = sprite(key),
    ctx = looseContext();
  definition.paint(ctx, definition.width, definition.height, args || {}, Rng.generator('test:' + key));
  balanced(ctx, key);
  return ctx;
}

/**
 * The hero's look with a `view` that is not a number, as an untyped caller could hand the painter.
 * @param {import('../../src/gfx/sprites.js').SpriteArgs} look the look
 * @returns {import('../../src/gfx/sprites.js').SpriteArgs} the look with `view: true`
 */
function oddView(look) {
  // A deliberate stand-in: the args are off their type on purpose.
  return /** @type {import('../../src/gfx/sprites.js').SpriteArgs} */ (
    /** @type {unknown} */ (Object.assign({}, look, { view: true }))
  );
}
// Hero args out of range and of the wrong kinds, as an untyped caller could hand the painter: deliberately off
// their type.
const BAD_HERO_ARGS = /** @type {import('../../src/gfx/sprites.js').SpriteArgs[]} */ (
  /** @type {unknown} */ ([
    {},
    { heroClass: 'nobody', cloak: -3, skin: 99, hair: 2.5, style: 'x', frame: 400 },
    { heroClass: null, frame: -1 },
    { frame: NaN },
  ])
);

const DOCUMENT = fs.readFileSync(new URL('../../docs/ARCHITECTURE.md', import.meta.url), 'utf8');
const STANDARD = (() => {
  const at = DOCUMENT.indexOf('Standard preset ids'),
    open = DOCUMENT.indexOf('`', at),
    close = DOCUMENT.indexOf('`', open + 1);
  return DOCUMENT.slice(open + 1, close)
    .split(/\s+/)
    .filter(Boolean);
})();
const SHAPES = ['dot', 'spark', 'ring', 'leaf', 'shard', 'smoke', 'mote', 'flame', 'star'];
/**
 * A spec's value as [low, high]. A value the spec leaves out fails the test, as every check of a range would.
 * @param {number | number[] | undefined} value the value
 * @returns {number[]} [low, high]
 */
function range(value) {
  assert.ok(value !== undefined, 'a value the test reads as a range is set');
  return Array.isArray(value) ? value : [value, value];
}
/** @type {(spec: FxSpec) => (string | undefined)[]} a spec's colors; [undefined] when it names none */
const colors = (spec) => (Array.isArray(spec.color) ? spec.color : [spec.color]);

test('every standard effect preset of 3.8 is defined, and each spec is one the particle system can run', () => {
  assert.equal(STANDARD.length, 52, 'the architecture lists 52 standard ids');
  for (const id of STANDARD) {
    const spec = Registry.get('fx', id);
    assert.ok(spec, 'preset ' + id + ' is defined');
    assert.ok(spec.shape !== undefined && SHAPES.includes(spec.shape), id + ': shape');
    for (const field of /** @type {const} */ (['count', 'speed', 'life', 'size'])) {
      const [low, high] = range(spec[field]);
      assert.ok(
        Number.isFinite(low) && Number.isFinite(high) && low <= high && low >= 0,
        id + ': ' + field + ' is a range',
      );
    }
    assert.ok(
      range(spec.life)[0] > 0 && range(spec.size)[0] > 0 && range(spec.count)[0] >= 1,
      id + ': it shows something',
    );
    assert.ok(range(spec.count)[1] <= 60, id + ': one emit stays a small share of the 3000 pool');
    for (const color of colors(spec)) assert.ok(isHex(color), id + ': color ' + color + ' is #rrggbb');
    if (spec.light) {
      assert.ok(spec.light.r > 0 && spec.light.i > 0 && spec.light.i <= 1 && isHex(spec.light.color), id + ': light');
    }
    for (const field of Object.keys(spec)) {
      assert.ok(
        [
          'count',
          'speed',
          'angle',
          'spread',
          'life',
          'size',
          'sizeEnd',
          'color',
          'alpha',
          'alphaEnd',
          'gravity',
          'drag',
          'spin',
          'shape',
          'add',
          'unscaled',
          'light',
          'also',
        ].includes(field),
        id + ': ' + field + ' is a field of the spec',
      );
    }
  }
});

test('presets that are emitted every frame carry no light flash, so they cannot fill the 64 lights', () => {
  for (const id of [
    'shot_trail_ember',
    'shot_trail_arrow',
    'shot_trail_shard',
    'dust_step',
    'dash_trail',
    'ember_trail',
    'elite_aura',
    'gloam_wisp',
    'flame',
    'smoke',
    'ice_slide',
    'beam_hit',
    'boss_charge',
  ]) {
    const spec = Registry.get('fx', id);
    assert.ok(spec, id);
    assert.equal(spec.light || null, null, id);
    assert.ok(range(spec.count)[1] <= 5, id + ' emits a handful at most');
  }
});

// Second pass: an additive burst burns to white on a pale floor and is gone. These presets are painted
// bodies instead (drawn under the darkness mask, not added to the frame): a deep tone that reads on the
// palest floor, a bright one that reads in the dark. The bright core is the preset's light, or the shot's.
const BODIES = [
  'muzzle',
  'shot_trail_ember',
  'shot_trail_arrow',
  'shot_trail_shard',
  'hit_spark',
  'hit_crit',
  'hit_block',
  'hurt',
  'dash_trail',
  'beam_hit',
  'reflect',
  'wall_puff',
  'death_dissolve',
  'pickup_glim',
  'pickup_res',
  'pickup_health',
];
test('combat effects have a body: not additive, a deep tone for pale floors, a bright one for the dark, big enough at 1x', () => {
  for (const id of BODIES) {
    const spec = Registry.get('fx', id);
    assert.ok(spec, id);
    const luminances = colors(spec).map((color) => {
      assert.ok(color !== undefined, id + ': a color');
      return luminance(color);
    });
    assert.ok(!spec.add, id + ' is not additive');
    assert.ok(Math.min(...luminances) <= 0.2, id + ': a deep tone (' + Math.min(...luminances).toFixed(2) + ')');
    assert.ok(Math.max(...luminances) >= 0.33, id + ': a bright tone (' + Math.max(...luminances).toFixed(2) + ')');
    assert.ok(range(spec.size)[1] >= 5, id + ': reads at 1x');
  }
  const trails = ['shot_trail_ember', 'shot_trail_arrow', 'shot_trail_shard'].map((id) => {
    const trail = Registry.get('fx', id);
    assert.ok(trail, id);
    return trail;
  });
  assert.equal(new Set(trails.map((trail) => trail.shape)).size, 3, 'each class has its own trail shape');
  // A trail is emitted every 0.03 s; three shots a class in the air must stay a small share of the pool
  for (const trail of trails) {
    assert.ok((range(trail.count)[1] * range(trail.life)[1]) / 0.03 <= 50, 'a shot trails at most 50 particles');
  }
});

// Third round: a painted body dims in the dark, so each names a small additive core (`also:`), drawn over the darkness.
test('each painted effect names an additive core: smaller and fewer than its body, never pale, and a trail does not double', () => {
  for (const id of BODIES) {
    const spec = Registry.get('fx', id),
      core = Registry.get('fx', id + '_core');
    assert.ok(spec, id);
    assert.equal(spec.also, id + '_core', id + ' names its core');
    assert.ok(core, id + '_core is defined');
    assert.equal(core.add, true, id + '_core is additive');
    assert.equal(core.also || null, null, id + '_core: one level only');
    assert.equal(core.light || null, null, id + '_core carries no light of its own');
    assert.ok(
      core.shape !== undefined && SHAPES.includes(core.shape) && range(core.life)[0] > 0 && range(core.size)[0] > 0,
      id + '_core is a spec the particle system can run',
    );
    for (const color of colors(core)) assert.ok(isHex(color), id + '_core: color');
    assert.ok(
      range(core.count)[1] <= Math.max(1, Math.ceil(range(spec.count)[1] / 2)),
      id + "_core: at most half the body's count",
    );
    assert.ok(range(core.size)[1] < range(spec.size)[1], id + '_core is smaller than its body');
    assert.ok(range(core.life)[1] <= range(spec.life)[1], id + '_core does not outlive its body');
    assert.ok(
      range(core.size)[1] * (core.sizeEnd !== undefined && core.sizeEnd > 1 ? core.sizeEnd : 1) < 16,
      id + '_core: every particle costs one draw point',
    );
    assert.ok(
      core.alpha !== undefined && core.alpha < 1,
      id + "_core is under full alpha, so a pale floor keeps the body's color",
    );
    assert.ok(
      !colors(core).includes(Palette.hero.flame),
      id + '_core is never the pale flame tone: added to a pale floor it would burn white',
    );
  }
  // every-frame presets: the core alive at any moment is less than the body alive at any moment
  for (const id of ['shot_trail_ember', 'shot_trail_arrow', 'shot_trail_shard', 'dash_trail', 'beam_hit']) {
    const spec = Registry.get('fx', id),
      core = Registry.get('fx', id + '_core');
    assert.ok(spec && core, id + ' and its core');
    assert.ok(
      range(core.count)[1] * range(core.life)[1] <= range(spec.count)[0] * range(spec.life)[0] + 1e-9,
      id + ': the core does not double the trail',
    );
  }
});

test('the hero golds stay with the hero: nothing an enemy, a pickup or the world emits uses them (7.4)', () => {
  const gold = [Palette.hero.gold, Palette.hero.ember, Palette.hero.flame];
  const notHero = [
    'death_dissolve',
    'elite_aura',
    'spawn_in',
    'gloam_wisp',
    'boss_charge',
    'boss_slam',
    'boss_death',
    'tele_flash',
    'hurt',
    'pickup_glim',
    'pickup_res',
    'pickup_health',
    'pot_break',
    'node_break',
    'frost_puff',
    'ice_slide',
    'splash_water',
    'splash_lava',
    'block_dust',
    'plate_click',
    'rune_glow',
    'gate_dust',
    'waystone_rise',
    'moth_flutter',
    'wall_puff',
    'dust_step',
    'dust_land',
    'smoke',
    'wx_mote',
    'wx_leaf',
    'wx_snow',
    'wx_ember',
    'wx_gloam',
    'death_dissolve_core',
    'hurt_core',
    'pickup_glim_core',
    'pickup_res_core',
    'pickup_health_core',
    'wall_puff_core',
  ];
  for (const id of notHero) {
    const spec = Registry.get('fx', id);
    assert.ok(spec, id);
    for (const color of colors(spec)) {
      assert.ok(color === undefined || !gold.includes(color), id + ' uses a hero gold');
    }
    if (spec.light) assert.ok(!gold.includes(spec.light.color), id + ' lights with a hero gold');
  }
});

test('the five weathers: one per id, each a defined preset, each light on the particle pool', () => {
  const want = WEATHER_IDS.filter((id) => id !== 'none');
  assert.deepEqual(
    Registry.ids('weather').filter((id) => !id.startsWith('zz_')),
    want.slice().sort(),
  );
  for (const id of want) {
    const weather = Registry.get('weather', id);
    assert.ok(weather, id);
    const spec = Registry.get('fx', weather.fx);
    assert.ok(spec, id + ': preset ' + weather.fx);
    assert.ok(weather.rate > 0);
    assert.ok(weather.rate * range(spec.life)[1] <= 150, id + ': at most 150 weather particles alive');
    assert.equal(range(spec.count)[1], 1, id + ': the kernel drops one particle per event');
  }
});

test('sprites: hero, the four villagers, every pickup kind and the icon set are registered with sane boxes', () => {
  const keys = ['hero'].concat(
    NPC_IDS.map((npc) => 'npc:' + npc),
    PICKUP_KINDS.map((kind) => 'pickup:' + kind),
    ICON_NAMES.map((icon) => 'icon:' + icon),
  );
  for (const key of keys) {
    const spriteDefinition = sprite(key);
    assert.ok(spriteDefinition && typeof spriteDefinition.paint === 'function', key);
    assert.ok(
      spriteDefinition.width > 0 &&
        spriteDefinition.height > 0 &&
        spriteDefinition.width <= 96 &&
        spriteDefinition.height <= 96,
      key + ': size',
    );
    assert.ok(
      spriteDefinition.anchorX !== undefined &&
        spriteDefinition.anchorY !== undefined &&
        spriteDefinition.anchorX >= 0 &&
        spriteDefinition.anchorX <= spriteDefinition.width &&
        spriteDefinition.anchorY >= 0 &&
        spriteDefinition.anchorY <= spriteDefinition.height,
      key + ': anchor inside the box',
    );
  }
  for (const kind of ['glim', 'resin', 'glass', 'ore', 'core', 'health', 'key']) {
    assert.ok(PICKUP_KINDS.includes(kind), 'Pickups.spawn kind ' + kind);
  }
  for (const id of RESOURCE_IDS) assert.ok(ICON_NAMES.includes(id), 'Widgets.cost draws icon:' + id);
  assert.equal(new Set(ICON_NAMES).size, ICON_NAMES.length);
  assert.deepEqual(
    [sprite('hero').width, sprite('hero').height, sprite('hero').anchorX, sprite('hero').anchorY],
    [FIGURE.width, FIGURE.height, FIGURE.anchorX, FIGURE.anchorY],
  );
});

test('the hero paints for every class, look and frame, and for arguments that make no sense', () => {
  withDocument(() => {
    for (const classId of CLASS_IDS) {
      for (let frame = 0; frame < FIGURE_FRAMES; frame++) {
        const signature = [],
          look = {
            heroClass: classId,
            cloak: frame % 8,
            skin: frame % 6,
            hair: (frame * 3) % 8,
            style: frame % 4,
            frame,
          };
        for (const view of [0, 1, 2]) {
          const ctx = paintSprite('hero', Object.assign({}, look, { view }));
          assert.ok(
            (ctx.calls.fill || 0) > (view === 1 ? 4 : 10),
            classId + ' frame ' + frame + ' view ' + view + ' draws a figure',
          );
          signature.push(drawn(ctx));
        }
        // b: 0 from the side, 1 from behind, 2 from the front: three different paintings, and 2 is never the back
        assert.equal(new Set(signature).size, 3, classId + ' frame ' + frame + ': side, back and front differ');
        assert.equal(drawn(paintSprite('hero', oddView(look))), signature[0], 'any other b is the side view');
      }
    }
    for (const bad of BAD_HERO_ARGS) paintSprite('hero', bad);
    for (const npc of NPC_IDS) for (let frame = 0; frame < FIGURE_FRAMES; frame++) paintSprite('npc:' + npc, { frame });
    // the villagers' standing idle: idle 0 rest, 1 breath, 2 sway, 3 blink (closed lids are two rects, not two ellipses)
    for (const npc of NPC_IDS) {
      const rest = paintSprite('npc:' + npc, { frame: 0 }).calls,
        blink = paintSprite('npc:' + npc, { frame: 0, idle: 3 }).calls;
      assert.equal(blink.ellipse, rest.ellipse - 2, npc + ' blinks');
      assert.equal(blink.fillRect, rest.fillRect, npc + ": lids for the eyes' lights");
      for (const idle of [1, 2, 7, -1, 'x']) {
        assert.ok((paintSprite('npc:' + npc, { frame: 0, idle }).calls.fill || 0) > 5, npc + ' idle ' + idle);
      }
      assert.notEqual(
        drawn(paintSprite('npc:' + npc, { frame: 0, idle: 1 })),
        drawn(paintSprite('npc:' + npc, { frame: 0 })),
        npc + ' breathes',
      );
      assert.notEqual(
        drawn(paintSprite('npc:' + npc, { frame: 0, idle: 2 })),
        drawn(paintSprite('npc:' + npc, { frame: 0 })),
        npc + ' sways',
      );
      assert.equal(
        drawn(paintSprite('npc:' + npc, { frame: 0, idle: 7 })),
        drawn(paintSprite('npc:' + npc, { frame: 0 })),
        npc + ': an unknown idle frame is the rest frame',
      );
    }
    assert.ok(
      NPC_IDLE.length >= 8 &&
        NPC_IDLE[0] === 0 &&
        NPC_IDLE.every((frame) => frame === 0 || frame === 1 || frame === 2 || frame === 3),
    );
    for (const frame of /** @type {const} */ ([1, 2, 3])) {
      assert.ok(NPC_IDLE.includes(frame), 'the idle loop uses frame ' + frame);
    }
    for (const kind of PICKUP_KINDS) paintSprite('pickup:' + kind);
    for (const icon of ICON_NAMES) {
      const calls = paintSprite('icon:' + icon).calls;
      assert.ok((calls.fill || 0) + (calls.stroke || 0) > 0, 'icon ' + icon + ' draws');
    }
  });
});

/**
 * A made-up room, with what the painters read of a room.
 * @typedef {import('../../src/gfx/tilecache.js').CacheRoom & { properties: Record<string, number | string> }} TestRoom
 */
/**
 * A small room holding every tile kind next to every other.
 * @param {string} region the region
 * @returns {TestRoom} the room
 */
function fakeRoom(region) {
  const rows = [
    '##########',
    '#..,,~~^^#',
    '#.o,,~=^^#',
    '#..::~~..#',
    '#..::....#',
    '#.#_ _.o.#',
    '#........#',
    '##########',
  ];
  /** @type {Record<string, number>} */
  const map = { '#': 1, '.': 2, ',': 3, ':': 4, '~': 5, '^': 6, '_': 7, '=': 8, 'o': 9, ' ': 0 };
  return {
    id: 'zz_test_' + region,
    region,
    width: 10,
    height: 8,
    properties: { dark: 0, weather: 'none' },
    tileAt(/** @type {number} */ x, /** @type {number} */ y) {
      return x < 0 || y < 0 || x >= 10 || y >= 8 ? 0 : map[rows[y][x]];
    },
  };
}

test('five tilesets: every tile kind paints in every region, with its neighbors, and leaves the context as it found it', () => {
  withDocument(() => {
    for (const region of REGION_IDS) {
      const tileset = Registry.get('tileset', region),
        room = fakeRoom(region);
      assertRegionTileset(tileset, region);
      assert.deepEqual(tileset.animated, ['water', 'lava']);
      const seen = new Set();
      for (let tileY = 0; tileY < room.height; tileY++) {
        for (let tileX = 0; tileX < room.width; tileX++) {
          const id = room.tileAt(tileX, tileY),
            ctx = looseContext();
          tileset.paintTile(ctx, room, tileX, tileY, id, Rng.generator('t:' + region + tileX + ':' + tileY));
          balanced(ctx, region + ' tile ' + id + ' at ' + tileX + ',' + tileY);
          if (id !== 0) {
            assert.ok(
              (ctx.calls.fill || 0) + (ctx.calls.fillRect || 0) > 0,
              region + ': tile ' + id + ' paints something',
            );
          }
          const overCtx = looseContext();
          if (tileset.paintOver) {
            tileset.paintOver(overCtx, room, tileX, tileY, id, Rng.generator('o:' + region + tileX + ':' + tileY));
            balanced(overCtx, region + ' over ' + id);
          }
          if (id === 5 || id === 6) {
            const animationCtx = looseContext();
            tileset.drawAnimated(animationCtx, room, tileX, tileY, id, 1.25);
            balanced(animationCtx, region + ' animated ' + id);
            assert.ok((animationCtx.calls.drawImage || 0) > 0, 'animated tiles draw cached sprites');
            assert.equal(animationCtx.calls.createRadialGradient || 0, 0, 'no gradient per frame');
          }
          seen.add(id);
        }
      }
      assert.equal(seen.size, 10, 'the test room holds all ten tile kinds');
      const lava = tileset.tileLight('lava');
      assert.ok(
        lava && lava.r > 0 && lava.i !== undefined && lava.i > 0 && lava.i <= 1 && isHex(lava.color),
        region + ': lava glows',
      );
      assert.equal(tileset.tileLight('floor') || null, null);
      assert.equal(tileset.tileLight('wall') || null, null);
    }
    // Hearthglade: a 3 x 3 (or larger) square of pillars is one stone base, all on the floor layer (the
    // Great Lantern stands on it and must not be painted over); a pillar alone, in a line or in a 2 x 2 corner is a tree.
    const hearthglade = Registry.get('tileset', 'hearthglade');
    assertRegionTileset(hearthglade, 'hearthglade');
    /** @type {(rows: string[], objects?: TestRoom['objects']) => TestRoom} */
    const yard = (rows, objects) => ({
      id: 'zz_test_yard',
      region: 'hearthglade',
      width: rows[0].length,
      height: rows.length,
      properties: { dark: 0 },
      objects: objects || [],
      tileAt(x, y) {
        return x < 0 || y < 0 || x >= rows[0].length || y >= rows.length
          ? 0
          : rows[y][x] === 'o'
            ? 9
            : rows[y][x] === '#'
              ? 1
              : 2;
      },
    });
    const base = yard(['.......oo', '.ooo.o.oo', '.ooo.....', '.ooo.....']);
    for (const [x, y, flat] of /** @type {[number, number, boolean][]} */ ([
      [1, 1, true],
      [3, 3, true],
      [2, 2, true],
      [5, 1, false],
      [7, 0, false],
      [8, 1, false],
    ])) {
      const overCtx = looseContext();
      hearthglade.paintOver(overCtx, base, x, y, 9, Rng.generator('o'));
      assert.equal(
        Object.keys(overCtx.calls).length === 0,
        flat,
        'pillar ' + x + ',' + y + (flat ? ' is a flat base' : ' is a tree with a crown'),
      );
      const ctx = looseContext();
      hearthglade.paintTile(ctx, base, x, y, 9, Rng.generator('b'));
      balanced(ctx, 'base tile');
    }
    // a tree is drawn smaller when a thing the player must see stands behind it or beside it
    const plain = yard(['...', '.o.', '...']),
      behind = yard(['...', '.o.', '...'], [{ type: 'reset', tileX: 1, tileY: 0, width: 1, height: 1 }]),
      other = yard(['...', '.o.', '...'], [{ type: 'trigger', tileX: 1, tileY: 0, width: 1, height: 1 }]);
    const crown = (/** @type {ReturnType<typeof yard>} */ testRoom) => {
      const ctx = looseContext();
      ctx.sizes = [];
      const real = ctx.ellipse;
      ctx.ellipse = (x, y, radiusX, radiusY) => {
        ctx.sizes.push(radiusY);
        real();
      };
      hearthglade.paintOver(ctx, testRoom, 1, 1, 9, Rng.generator('o'));
      return ctx.sizes.reduce((sum, size) => sum + size, 0);
    };
    assert.ok(crown(behind) < crown(plain) * 0.9, 'the crown is squat under a reset rune');
    assert.equal(crown(other), crown(plain), 'a trigger zone is not a thing to see');
    // roofs: wall tiles well inside a house paint in every position, and the ridge row differs from the pitches
    const house = yard(['#######', '#######', '#######', '#######', '#######', '.......']);
    const counts = new Set();
    for (let tileY = 0; tileY < 5; tileY++) {
      for (let tileX = 0; tileX < 7; tileX++) {
        const ctx = looseContext();
        hearthglade.paintTile(ctx, house, tileX, tileY, 1, Rng.generator('r' + tileX + ':' + tileY));
        balanced(ctx, 'roof');
        if (tileX === 3) counts.add(drawn(ctx));
      }
    }
    assert.ok(counts.size >= 3, 'ridge, pitches and eaves are not one tile repeated');
    // Fourth round: what ground shows of the pit, lava or ice beside it, and the rims of lava and ice. Drawing only.
    const glimmerdeepTileset = Registry.get('tileset', 'glimmerdeep');
    assertRegionTileset(glimmerdeepTileset, 'glimmerdeep');
    /** @type {(rows: string[]) => TestRoom} */
    const grid = (rows) => ({
      id: 'zz_test_edges',
      region: 'glimmerdeep',
      width: rows[0].length,
      height: rows.length,
      properties: { dark: 0 },
      objects: [],
      tileAt(x, y) {
        return x < 0 || y < 0 || x >= rows[0].length || y >= rows.length
          ? 0
          : /** @type {Record<string, number>} */ ({ '.': 2, 'o': 4, 'L': 6, 'i': 7 })[rows[y][x]];
      },
    });
    /** @type {(testRoom: ReturnType<typeof grid>, x: number, y: number) => LooseContext} */
    const paintAt = (testRoom, x, y) => {
      const ctx = looseContext();
      glimmerdeepTileset.paintTile(ctx, testRoom, x, y, testRoom.tileAt(x, y), Rng.generator('edge'));
      balanced(ctx, 'edge tile');
      return ctx;
    };
    const open = drawn(paintAt(grid(['...', '...', '...']), 1, 1));
    const islet = paintAt(grid(['ooo', 'o.o', 'ooo']), 1, 1),
      shore = paintAt(grid(['...', '...', 'ooo']), 1, 1);
    assert.notEqual(drawn(shore), open, 'ground beside a pit shows a lit edge');
    assert.ok(
      islet.calls.fillRect > shore.calls.fillRect,
      'an islet over the pit has its whole top lit and a rim on every side',
    );
    assert.notEqual(drawn(paintAt(grid(['...', '...', 'LLL']), 1, 1)), open, 'ground beside lava takes its glow');
    assert.notEqual(drawn(paintAt(grid(['...', '...', 'iii']), 1, 1)), open, 'ground beside ice is frosted');
    const pool = paintAt(grid(['LLL', 'LLL', 'LLL']), 1, 1),
      rim = paintAt(grid(['...', '.L.', '...']), 1, 1);
    assert.ok(
      rim.calls.ellipse > pool.calls.ellipse + 20,
      'lava has a crust where it meets ground, and none in the middle of a pool',
    );
    const sheet = paintAt(grid(['iii', 'iii', 'iii']), 1, 1),
      patch = paintAt(grid(['...', '.i.', '...']), 1, 1);
    assert.ok(patch.calls.ellipse > sheet.calls.ellipse + 20, 'ice has a rim of rime where it meets ground');
    const lavaAnimation = looseContext();
    glimmerdeepTileset.drawAnimated(lavaAnimation, grid(['LLL', 'LLL', 'LLL']), 1, 1, 6, 0.5);
    assert.equal(lavaAnimation.calls.drawImage, 3, 'lava: two shimmers and the hot middle, all cached sprites');
    const lavaLight = glimmerdeepTileset.tileLight('lava');
    assert.ok(lavaLight, 'lava gives a light');
    assert.deepEqual(
      [lavaLight.r, lavaLight.i],
      [96, 0.85],
      'the light lava casts is as it was (puzzles and the darkness rule read it)',
    );
    const crystal = glimmerdeepTileset.tileLight('pillar');
    assert.ok(crystal && crystal.color === Palette.region('glimmerdeep').accent, 'Glimmerdeep crystals light the dark');
    const thornwood = Registry.get('tileset', 'thornwood');
    assertRegionTileset(thornwood, 'thornwood');
    assert.equal(thornwood.tileLight('pillar') || null, null, 'trees do not glow');
  });
});

test('tile kit: neighbors, solid and low tiles, bridges', () => {
  const room = fakeRoom('hollow');
  assert.equal(Kit.tileOrOwn(room, -1, 0, 7), 7, 'outside the room a tile sees itself, so edges do not grow borders');
  assert.equal(Kit.tileOrOwn(room, 1, 1, 7), 2);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(Kit.solid), [
    true,
    true,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
  ]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(Kit.low), [
    false,
    false,
    false,
    false,
    true,
    true,
    true,
    false,
    false,
    false,
  ]);
  assert.equal(Kit.under(room, 6, 2), 5, 'the bridge at 6,2 crosses water (its west neighbor)');
  const overLava = {
    width: 3,
    height: 3,
    tileAt(/** @type {number} */ x, /** @type {number} */ y) {
      return x === 1 ? (y === 1 ? 8 : 6) : 2;
    },
  };
  assert.equal(Kit.under(overLava, 1, 1), 6);
  assert.equal(Kit.bridgeDir(overLava, 1, 1), 0, 'lava north and south: the planks lie across, the walk is east-west');
  const overWater = {
    width: 3,
    height: 3,
    tileAt(/** @type {number} */ x, /** @type {number} */ y) {
      return y === 1 ? (x === 1 ? 8 : 5) : 2;
    },
  };
  assert.equal(Kit.bridgeDir(overWater, 1, 1), 1);
  assert.equal(
    Kit.under(
      {
        width: 1,
        height: 1,
        tileAt() {
          return 8;
        },
      },
      0,
      0,
    ),
    5,
    'water when nothing says otherwise',
  );
});

/**
 * Fails the test unless the registered skin has all nine painters.
 * @param {Partial<import('../../src/ui/widgets.js').SkinDefinition> | undefined} skin what the registry holds
 * @returns {asserts skin is import('../../src/ui/widgets.js').SkinDefinition} nothing; the skin has every painter
 */
function assertFullSkin(skin) {
  assert.ok(skin, 'a skin is registered');
  for (const kind of /** @type {const} */ ([
    'panel',
    'button',
    'toggle',
    'slider',
    'choice',
    'tabs',
    'listRow',
    'textInput',
    'focusRing',
  ])) {
    assert.equal(typeof skin[kind], 'function', kind);
  }
}
/**
 * A widget record as a screen declares one (ui.js gives a new one these fields), with the test's own fields.
 * @param {Partial<import('../../src/ui/widgets.js').WidgetRecord>} fields the fields the painter is to read
 * @returns {import('../../src/ui/widgets.js').WidgetRecord} the record
 */
function widget(fields) {
  return Object.assign(
    {
      id: 'w',
      kind: 'button',
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      text: '',
      value: null,
      min: 0,
      max: 1,
      step: 1,
      shown: '',
      options: null,
      index: 0,
      labels: null,
      rows: null,
      rowHeight: 34,
      scroll: 0,
      maxLen: 0,
      pattern: null,
      style: null,
      screenOptions: null,
      onPress: null,
      onChange: null,
      onSelect: null,
      focusable: true,
      disabled: false,
    },
    fields,
  );
}

test('the skin: all nine painters, nine slices a panel, and sizes that never go negative', () => {
  withDocument(() => {
    const skin = Registry.get('skin', 'skin');
    assertFullSkin(skin);
    for (const kind of ['parchment', 'dark', 'brass', 'tooltip', undefined, 'no-such-kind']) {
      const ctx = looseContext();
      skin.panel(ctx, 100, 60, 460, 300, kind);
      assert.equal(ctx.calls.drawImage, 9, 'panel ' + kind + ' is nine slices');
      assert.equal(ctx.calls.createLinearGradient || 0, 0);
    }
    for (const [width, height] of [
      [20, 10],
      [3, 3],
      [400, 12],
      [12, 400],
      [1, 1],
    ]) {
      const ctx = looseContext();
      skin.panel(ctx, 0, 0, width, height, 'parchment');
      for (const image of ctx.images) {
        assert.ok(
          image[3] > 0 && image[4] > 0 && image[7] > 0 && image[8] > 0,
          'slice sizes stay positive at ' + width + ' x ' + height,
        );
      }
      let rightEdge = -Infinity;
      for (const image of ctx.images) rightEdge = Math.max(rightEdge, image[5] + image[7]);
      assert.ok(Math.abs(rightEdge - (width + 8)) < 1e-6, 'the slices end at the box edge plus the shadow margin');
    }
    const item = widget({
      x: 10,
      y: 10,
      w: 200,
      h: 40,
      text: 'Go',
      value: 0.5,
      min: 0,
      max: 1,
      shown: '50%',
      options: ['a', 'b'],
      index: 1,
      labels: ['one', 'two'],
      screenOptions: { icon: 'glim', subtitle: 'now' },
    });
    for (const kind of /** @type {const} */ (['button', 'toggle', 'slider', 'choice', 'tabs'])) {
      const ctx = looseContext();
      skin[kind](ctx, item, true, true);
      skin[kind](ctx, item, false, false);
      balanced(ctx, kind);
      assert.equal(ctx.globalAlpha === undefined || ctx.globalAlpha === 1, true, kind + ' leaves alpha at 1');
    }
    const ctx = looseContext();
    skin.button(ctx, widget({ x: 0, y: 0, w: 120, h: 36, text: 'Off', screenOptions: { disabled: true } }), true, true);
    skin.listRow(ctx, 'row', 0, 0, 200, 34, true, true);
    skin.listRow(ctx, { text: 'row', disabled: true }, 0, 0, 200, 34, false, false);
    skin.listRow(ctx, null, 0, 0, 200, 34, false, true);
    skin.textInput(ctx, widget({ kind: 'textInput', x: 0, y: 0, w: 200, h: 38, value: 'Wren' }), true, true, 0.1);
    skin.textInput(ctx, widget({ kind: 'textInput', x: 0, y: 0, w: 200, h: 38, value: '' }), false, false, 0);
    skin.focusRing(ctx, 0, 0, 100, 40, 1.3);
    assert.equal(ctx.globalAlpha, 1, 'the focus ring puts alpha back');
  });
});
