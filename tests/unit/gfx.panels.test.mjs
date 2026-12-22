// The 14 cutscene panels, without a browser. Every panel is painted into a context that only
// records what was asked of it, so this proves the shape of the paintings (layers, depths, cover,
// repeatability, no bad numbers), not their looks. The looks are proved in tests/e2e/gfx.panels.mjs
// and by eye in out/gfx-panels/shots/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PANEL_IDS, VIEW_WIDTH, VIEW_HEIGHT } from '../../src/core/const.js';
import { Registry } from '../../src/core/registry.js';
import { Rng } from '../../src/core/rng.js';
import { Log } from '../../src/core/errors.js';

Log.quiet = true;
const WIDTH = 1200,
  HEIGHT = 675;
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/gfx/panels');

/**
 * A 2D context that records every call and accepts any method a canvas has. Gradients and patterns are plain
 * objects. `calls` holds every call as [name, ...arguments] (numbers rounded, objects as 'obj'), `bad` the calls that
 * were handed a number that is not finite, and `depth` the saves not yet restored.
 * @typedef {CanvasRenderingContext2D & { calls: unknown[][], bad: string[], depth: number }} Recorder
 */
/** @returns {Recorder} a new one */
function recorder() {
  /** @type {unknown[][]} */
  const calls = [],
    /** @type {string[]} */
    bad = [],
    /** @type {[number, string][]} */
    stack = [];
  /** @type {Record<string | symbol, unknown> & { globalAlpha: number, globalCompositeOperation: string }} */
  const state = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
  };
  const ctx = new Proxy(state, {
    get(target, key) {
      if (key === 'calls') return calls;
      if (key === 'bad') return bad;
      if (key === 'depth') return stack.length;
      if (key === 'canvas') return { width: WIDTH, height: HEIGHT };
      if (key in target) return target[key];
      if (typeof key !== 'string') return undefined;
      return (/** @type {unknown[]} */ ...args) => {
        for (const argument of args) {
          if (typeof argument === 'number' && !Number.isFinite(argument)) bad.push(key + '(' + args.join(', ') + ')');
        }
        if (key === 'save') stack.push([target.globalAlpha, target.globalCompositeOperation]);
        else if (key === 'restore') {
          const saved = stack.pop();
          if (saved) {
            target.globalAlpha = saved[0];
            target.globalCompositeOperation = saved[1];
          }
        }
        calls.push(
          key === 'fill'
            ? [key, String(target.fillStyle)]
            : key === 'stroke'
              ? [key, String(target.strokeStyle), target.lineWidth]
              : [
                  key,
                  ...args.map((argument) =>
                    typeof argument === 'number'
                      ? Math.round(argument * 1000) / 1000
                      : typeof argument === 'object'
                        ? 'obj'
                        : argument,
                  ),
                ],
        );
        if (key === 'createLinearGradient' || key === 'createRadialGradient') {
          return {
            stops: /** @type {string[]} */ ([]),
            /**
             * @param {number} offset where, 0 to 1
             * @param {string} color the color there
             */
            addColorStop(offset, color) {
              if (!(offset >= 0 && offset <= 1)) bad.push('addColorStop(' + offset + ')');
              if (typeof color !== 'string' || color.includes('NaN')) bad.push('addColorStop color ' + color);
              this.stops.push(offset + color);
            },
            toString() {
              return key + this.stops.join('|');
            },
          };
        }
        if (key === 'createPattern') {
          return {
            toString() {
              return 'pattern';
            },
          };
        }
        if (key === 'measureText') return { width: 0 };
        return undefined;
      };
    },
    set(target, key, value) {
      if ((key === 'lineWidth' || key === 'globalAlpha') && !(typeof value === 'number' && Number.isFinite(value))) {
        bad.push(key + ' = ' + value);
      }
      if (
        (key === 'fillStyle' || key === 'strokeStyle') &&
        typeof value === 'string' &&
        (value.includes('NaN') || value.includes('undefined'))
      ) {
        bad.push(key + ' = ' + value);
      }
      target[key] = value;
      return true;
    },
  });
  // Not a context, on purpose: the stand-in is handed to the painters as one.
  return /** @type {Recorder} */ (/** @type {unknown} */ (ctx));
}
// Paint's cached stamps (grain, shadow) ask for a canvas; hand them one that records and forgets.
globalThis.document = /** @type {Document} */ (
  /** @type {unknown} */ ({
    createElement() {
      return {
        width: 1,
        height: 1,
        getContext() {
          return recorder();
        },
      };
    },
  })
);

const files = fs
  .readdirSync(DIR)
  .filter(
    (file) => file.endsWith('.js') && !file.startsWith('_') && !file.startsWith('zz_') && !file.endsWith('.debug.js'),
  );
for (const file of files) await import(pathToFileURL(path.join(DIR, file)).href);

/**
 * A registered panel's layers; the test fails when the panel is not registered.
 * @param {string} id the panel
 * @returns {import('../../src/gfx/panels.js').PanelDefinition['layers']} its layers, back to front
 */
function layersOf(id) {
  const definition = Registry.get('panel', id);
  assert.ok(definition, id + ' is registered');
  return definition.layers;
}
/**
 * Paints one layer of a panel on a recorder.
 * @param {string} id the panel
 * @param {number} layer the layer
 * @returns {Recorder} what was drawn
 */
function paint(id, layer) {
  const ctx = recorder();
  layersOf(id)[layer].paint(ctx, WIDTH, HEIGHT, Rng.generator('panel:' + id + ':' + layer));
  return ctx;
}

test('panels: one file for each of the 14 ids, and nothing else', () => {
  assert.equal(PANEL_IDS.length, 14);
  assert.deepEqual(files.map((file) => file.slice(0, -3)).sort(), PANEL_IDS.slice().sort());
  for (const id of PANEL_IDS) assert.ok(Registry.has('panel', id), id + ' is registered');
});

test('panels: 3 or 4 layers, back to front, the back one at depth 0 and the front one at depth 1', () => {
  for (const id of PANEL_IDS) {
    const layers = layersOf(id);
    assert.ok(
      Array.isArray(layers) && layers.length >= 3 && layers.length <= 4,
      id + ' has ' + (layers && layers.length) + ' layers; the kernel paints at most 4',
    );
    assert.equal(layers[0].depth, 0, id);
    assert.equal(layers[layers.length - 1].depth, 1, id);
    for (let i = 0; i < layers.length; i++) {
      assert.equal(typeof layers[i].paint, 'function', id + ' layer ' + i);
      if (i > 0) {
        assert.ok(layers[i].depth > layers[i - 1].depth, id + ': layer ' + i + ' is nearer than layer ' + (i - 1));
      }
    }
  }
});

test('panels: every layer paints with finite numbers and leaves the context as it found it', () => {
  for (const id of PANEL_IDS) {
    const layerCount = layersOf(id).length;
    for (let i = 0; i < layerCount; i++) {
      const ctx = paint(id, i);
      assert.deepEqual(ctx.bad.slice(0, 3), [], id + ' layer ' + i);
      assert.equal(ctx.depth, 0, id + ' layer ' + i + ': save and restore are balanced');
      assert.equal(ctx.globalAlpha, 1, id + ' layer ' + i + ': globalAlpha is back to 1');
      assert.equal(
        ctx.globalCompositeOperation,
        'source-over',
        id + ' layer ' + i + ': composite mode is back to source-over',
      );
      assert.ok(ctx.calls.length > 20, id + ' layer ' + i + ' draws something');
      assert.ok(
        ctx.calls.length < 60000,
        id + ' layer ' + i + ' makes ' + ctx.calls.length + ' calls: too many for one paint',
      );
    }
  }
});

test('panels: the back layer covers the whole canvas first, so no pan can show a gap', () => {
  for (const id of PANEL_IDS) {
    const call = /** @type {[string, number, number, number, number] | undefined} a fillRect: x, y, w, h */ (
      paint(id, 0).calls.find((entry) => entry[0] === 'fillRect')
    );
    assert.ok(
      call && call[1] <= 0 && call[2] <= 0 && call[1] + call[3] >= WIDTH && call[2] + call[4] >= HEIGHT,
      id + ': first fillRect is ' + (call && call.slice(1).join(', ')),
    );
  }
});

test('panels: a panel paints the same way every time, and never asks Math.random', () => {
  const real = Math.random;
  Math.random = () => {
    throw new Error('Math.random called');
  };
  try {
    for (const id of PANEL_IDS) {
      const layerCount = layersOf(id).length;
      for (let i = 0; i < layerCount; i++) {
        const first = paint(id, i).calls,
          again = paint(id, i).calls;
        assert.equal(first.length, again.length, id + ' layer ' + i);
        assert.deepEqual(first, again, id + ' layer ' + i + ' differs between two paints');
      }
    }
  } finally {
    Math.random = real;
  }
});

test('panels: the painting has the margin the pans count on', () => {
  // 25% larger than the view on each axis: a pan of 0.40..0.60 at zoom 1 reaches the edge exactly.
  assert.equal(WIDTH - VIEW_WIDTH, 240);
  assert.equal(HEIGHT - VIEW_HEIGHT, 135);
});
