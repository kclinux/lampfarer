// The `auto` quality option (ARCHITECTURE 3.6) as the running loop drives it: the render scale starts at 2 and steps
// down when the average frame is slow for long enough. The loop runs in real mode on a hand-driven clock and display
// frame, and the renderer draws to a stand-in canvas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Loop } from '../../src/core/loop.js';
import { Scenes } from '../../src/core/scenes.js';
import { Options } from '../../src/core/options.js';
import { Platform } from '../../src/core/platform/platform.js';
import { Log } from '../../src/core/errors.js';
import { Renderer } from '../../src/gfx/renderer.js';

Log.quiet = true;

let now = 0;
/** @type {((time: number) => void) | null} */
let pending = null;
let workMs = 5; // how long a frame's render takes on the hand-driven clock
Platform.now = () => now;
Platform.window.animationFrame = (fn) => {
  pending = fn;
  return 1;
};
Platform.window.size = () => ({ width: 1920, height: 1080, devicePixelRatio: 1 });
Platform.window.onResize = () => {};
const style = { width: '', height: '', left: '', top: '' };
const canvas = { width: 0, height: 0, style, getContext: () => ({}) };
Renderer.init(/** @type {HTMLElement} */ (/** @type {unknown} */ (canvas)));
Scenes.define('quality-test', {
  render() {
    now += workMs / 1000;
  },
});
Scenes.go('quality-test');
Loop.start();

/**
 * Runs the loop for a span of display time.
 * @param {number} seconds how long to run
 * @param {number} hertz the display's refresh rate
 * @param {number} ms how long each frame's render takes
 * @throws {Error} when the loop stopped asking for display frames, so the test cannot drive it
 */
function run(seconds, hertz, ms) {
  workMs = ms;
  for (let i = 0; i < seconds * hertz; i++) {
    const callback = pending;
    if (!callback) throw new Error('the loop asked for no display frame');
    pending = null;
    now += 1 / hertz - ms / 1000;
    callback(now * 1000);
  }
}

test('auto quality: a slow display with fast frames keeps the render scale', () => {
  assert.equal(Options.get('quality'), 'auto');
  assert.equal(Renderer.scale, 2);
  run(10, 30, 5);
  assert.equal(Renderer.scale, 2, 'the time between frames is the display, not the work');
});

test('auto quality: a fixed quality ignores slow frames', () => {
  Options.set('quality', 'high');
  run(10, 30, 30);
  assert.equal(Renderer.scale, 2);
  Options.set('quality', 'auto');
});

test('auto quality: sustained slow frames step the render scale down to 1, one notch at a time', () => {
  run(10, 60, 5);
  assert.equal(Renderer.scale, 2);
  run(2, 30, 30);
  assert.equal(Renderer.scale, 2, 'not yet: the average has been slow for less than three seconds');
  run(4, 30, 30);
  assert.equal(Renderer.scale, 1.5);
  run(5, 30, 30);
  assert.equal(Renderer.scale, 1);
  assert.equal(canvas.width, 960);
  run(10, 30, 30);
  assert.equal(Renderer.scale, 1, 'never below 1');
});
