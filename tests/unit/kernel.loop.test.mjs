// The frame loop's accumulator (ARCHITECTURE 2.1): at most MAX_STEPS_PER_FRAME fixed steps per display frame, the
// whole steps beyond that dropped, and the part-step that is left kept for the render's interpolation. The loop runs
// in real mode on a hand-driven clock and display frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Loop } from '../../src/core/loop.js';
import { Scenes } from '../../src/core/scenes.js';
import { Platform } from '../../src/core/platform/platform.js';
import { Log } from '../../src/core/errors.js';
import { FIXED_STEP, MAX_STEPS_PER_FRAME } from '../../src/core/const.js';

Log.quiet = true;

let now = 0,
  steps = 0,
  alpha = -1,
  stepFault = '', // when set, every step throws an error with this message
  renderFault = ''; // when set, every render does
/** @type {((time: number) => void) | null} */
let pending = null;
Platform.now = () => now;
Platform.window.animationFrame = (fn) => {
  pending = fn;
  return 1;
};
Scenes.define('loop-test', {
  step() {
    steps++;
    if (stepFault) throw new Error(stepFault);
  },
  /**
   * @param {number} value the interpolation alpha
   * @throws {Error} while renderFault is set
   */
  render(value) {
    alpha = value;
    if (renderFault) throw new Error(renderFault);
  },
});
Scenes.go('loop-test');
Loop.start();

/**
 * Runs one display frame that comes a given number of fixed steps after the last one.
 * @param {number} stepsOfTime the frame's time, in fixed steps
 * @returns {{ steps: number, alpha: number }} the steps the frame ran and the alpha its render got
 * @throws {Error} when the loop asked for no display frame
 */
function frameOf(stepsOfTime) {
  const callback = pending;
  if (!callback) throw new Error('the loop asked for no display frame');
  pending = null;
  steps = 0;
  now += stepsOfTime * FIXED_STEP;
  callback(now * 1000);
  return { steps, alpha };
}

/**
 * Whether two numbers agree to well within a step's rounding.
 * @param {number} actual the value
 * @param {number} expected the value it should be
 * @param {string} what what it is
 */
function near(actual, expected, what) {
  assert.ok(Math.abs(actual - expected) < 1e-6, what + ': ' + actual + ', expected ' + expected);
}

// The carry runs on from test to test. Each frame's time is chosen so that no step count lands on a whole-step
// boundary, where rounding could go either way.
test('an ordinary frame runs its whole steps and renders the part-step that is left', () => {
  const first = frameOf(1);
  assert.equal(first.steps, 1);
  near(first.alpha, 0, 'alpha');
  const result = frameOf(2.5);
  assert.equal(result.steps, 2);
  near(result.alpha, 0.5, 'alpha');
});

test('a frame worth between five and six steps runs five and keeps the part-step', () => {
  const full = frameOf(MAX_STEPS_PER_FRAME); // half a step carried in: 5.5 steps of time
  assert.equal(full.steps, MAX_STEPS_PER_FRAME);
  near(full.alpha, 0.5, 'alpha after five steps');
  const next = frameOf(0.75);
  assert.equal(next.steps, 1, 'the kept half step and three quarters make one step');
  near(next.alpha, 0.25, 'alpha on the next frame');
});

test('a slow frame drops the whole steps past five and still keeps the part-step', () => {
  const slow = frameOf(8); // a quarter step carried in: 8.25 steps of time
  assert.equal(slow.steps, MAX_STEPS_PER_FRAME, 'never more than five steps in one frame');
  near(slow.alpha, 0.25, 'alpha after the drop');
  const next = frameOf(1);
  assert.equal(next.steps, 1, 'the dropped steps do not come back');
  near(next.alpha, 0.25, 'alpha on the next frame');
});

// A step or a render that throws on every frame must not log on every frame (60 lines a second, and the debug log's
// 500 entries gone in eight seconds): the first of a run is logged, and its length when it ends.
test('a step or render that throws on every frame is logged once, then the length of the run when it ends', () => {
  const before = Log.errors.length;
  const logged = () => Log.errors.slice(before).map((entry) => entry.msg);
  try {
    stepFault = 'made-up step fault';
    Loop.stepManual(60);
    assert.deepEqual(logged(), ['step failed: made-up step fault'], 'one line for 60 failed steps');
    stepFault = 'another fault';
    Loop.stepManual(1);
    stepFault = '';
    Loop.stepManual(2);
    assert.deepEqual(logged(), [
      'step failed: made-up step fault',
      'step failed: made-up step fault (59 more time(s) in a row)',
      'step failed: another fault',
    ]);
    renderFault = 'made-up render fault';
    for (let i = 0; i < 30; i++) Loop.stepManual(0, true);
    renderFault = '';
    Loop.stepManual(0, true);
    assert.deepEqual(logged().slice(3), [
      'render failed: made-up render fault',
      'render failed: made-up render fault (29 more time(s) in a row)',
    ]);
  } finally {
    stepFault = '';
    renderFault = '';
  }
});
