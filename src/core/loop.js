// The frame loop (ARCHITECTURE 2.1): a fixed 60 Hz update with an accumulator and one render per display frame. Each
// frame runs at most MAX_STEPS_PER_FRAME steps and drops the rest of the time, so a slow frame never spirals.
import { FIXED_STEP, MAX_STEPS_PER_FRAME } from './const.js';
import { Clock } from './clock.js';
import { Scenes } from './scenes.js';
import { Platform } from './platform/platform.js';
import { Log, messageOf } from './errors.js';
import { Renderer } from '../gfx/renderer.js';

let running = false,
  last = 0,
  carry = 0;
const timings = { stepMs: 0, renderMs: 0, fps: 60 };

/**
 * The log of one kind of failure (a step, a render) that may repeat on every frame: the first of a run of the same
 * failure is logged with its error, the repeats are only counted, and when the run ends (the call succeeds, or fails
 * another way) one line tells how many times more it failed. A failure that throws every frame logs once, not 60
 * times a second.
 */
class RepeatLog {
  /** @param {string} what what failed, the start of each line */
  constructor(what) {
    this.what = what;
    this.message = ''; // the failure of the run in progress; '' when there is none
    this.repeats = 0; // how many times more it failed after it was logged
  }
  /**
   * A failure: logged when it starts a run, else counted.
   * @param {unknown} error what was thrown
   */
  failed(error) {
    const message = this.what + ' failed: ' + messageOf(error);
    if (message === this.message) {
      this.repeats++;
      return;
    }
    this.ended();
    this.message = message;
    Log.error(message, error);
  }
  /** The run in progress, if any, has ended: its repeats are told in one line. */
  ended() {
    if (this.repeats > 0) Log.error(this.message + ' (' + this.repeats + ' more time(s) in a row)');
    this.message = '';
    this.repeats = 0;
  }
}
const stepFailures = new RepeatLog('step'),
  renderFailures = new RepeatLog('render');

function oneStep() {
  try {
    Scenes.step();
    if (stepFailures.message) stepFailures.ended();
  } catch (error) {
    stepFailures.failed(error);
  }
  Clock.frame++;
}
/**
 * Renders the frame, logging a failure through renderFailures.
 * @param {number} alpha how far between the last two steps the frame falls, 0 to 1
 */
function renderOnce(alpha) {
  try {
    Scenes.render(alpha);
    if (renderFailures.message) renderFailures.ended();
  } catch (error) {
    renderFailures.failed(error);
  }
}
function frame() {
  if (!running) return;
  Platform.window.animationFrame(frame);
  const now = Platform.now();
  let delta = now - last;
  last = now;
  if (delta > 0) timings.fps += (1 / delta - timings.fps) * 0.05;
  if (Clock.manual) return; // the simulation is driven by Loop.stepManual
  if (delta > 0.25) delta = 0.25;
  if (delta < 0) delta = 0;
  carry += delta;
  let steps = 0;
  const t0 = Platform.now();
  while (carry >= FIXED_STEP && steps < MAX_STEPS_PER_FRAME) {
    oneStep();
    carry -= FIXED_STEP;
    steps++;
  }
  // More steps were due than one frame may run: drop the whole steps, never spiral, and keep the part-step, so the
  // render's interpolation goes on from where it was.
  if (carry >= FIXED_STEP) carry %= FIXED_STEP;
  const t1 = Platform.now();
  renderOnce(carry / FIXED_STEP);
  const renderEnd = Platform.now();
  if (steps > 0) timings.stepMs += (((t1 - t0) * 1000) / steps - timings.stepMs) * 0.1;
  timings.renderMs += ((renderEnd - t1) * 1000 - timings.renderMs) * 0.1;
  // The `auto` quality reads the frame's own work, steps and render, not the time between frames: that follows the
  // display's refresh rate and the browser's throttling, which no render scale changes.
  Renderer.frameTime((renderEnd - t0) * 1000, delta);
}

/** Starts the loop, and runs steps by hand for the manual clock. */
export const Loop = {
  timings, // smoothed timings for the debug overlay: stepMs, renderMs (milliseconds) and fps
  /** Starts the loop on the next display frame. Does nothing while it runs. */
  start() {
    if (running) return;
    running = true;
    last = Platform.now();
    carry = 0;
    Platform.window.animationFrame(frame);
  },
  /**
   * Runs exactly count fixed steps now, then one render if asked: the manual clock of the tests, whose result depends
   * only on the seed, the save and the input.
   * @param {number} count the number of steps
   * @param {boolean} [render] true to render once afterwards
   */
  stepManual(count, render) {
    const t0 = Platform.now();
    for (let i = 0; i < count; i++) oneStep();
    const t1 = Platform.now();
    if (count > 0) timings.stepMs = ((t1 - t0) * 1000) / count;
    if (render) {
      renderOnce(0);
      timings.renderMs = (Platform.now() - t1) * 1000;
    }
  },
};
