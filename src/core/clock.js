// Game time (ARCHITECTURE 2.2). Clock counts fixed steps and gives the time the game runs on (real, or step count times
// FIXED_STEP when the clock is manual for tests); Time is world time with its scale and hit-stop.
import { FIXED_STEP } from './const.js';
import { Platform } from './platform/platform.js';
import { Log } from './errors.js';

let manual = false;
/** The step counter and the clock the game reads. */
export const Clock = {
  frame: 0, // fixed steps since boot
  /**
   * The game's time now.
   * @returns {number} seconds: from the platform clock, or Clock.frame * FIXED_STEP while the clock is manual
   * @testSeam
   */
  now() {
    return manual ? Clock.frame * FIXED_STEP : Platform.now();
  },
  /**
   * Switches the manual clock on or off. With it on, time moves only by the steps a test asks for.
   * @param {boolean} on true for the manual clock
   */
  setManual(on) {
    manual = !!on;
  },
  /**
   * Whether the clock is manual.
   * @returns {boolean} true while time moves only by requested steps
   */
  get manual() {
    return manual;
  },
};
Log.setFrameSource(function () {
  return Clock.frame;
});

let scaleFrom = 1,
  scaleTo = 1,
  scaleDuration = 0,
  scaleTimer = 0;
let stop = 0;
/** World time: scaled for slow motion, frozen during hit-stop, restarted on each room entry. */
export const Time = {
  scale: 1,
  stopped: false,
  dt: FIXED_STEP, // world dt this step
  unscaledDt: FIXED_STEP, // always FIXED_STEP
  elapsed: 0, // world seconds since the room was entered
  /**
   * Eases the world time scale to a new value.
   * @param {number} scale the new scale; 1 is normal speed
   * @param {number} [duration] seconds of unscaled time the change takes; 0 or absent applies it at once
   */
  setScale(scale, duration) {
    scaleFrom = Time.scale;
    scaleTo = scale;
    scaleDuration = duration || 0;
    scaleTimer = 0;
    if (scaleDuration <= 0) Time.scale = scale;
  },
  /**
   * Freezes the world for a moment, so a hit feels heavy. The longer of the running and the new freeze wins.
   * @param {number} seconds seconds to freeze, capped at 0.25 unless force is set
   * @param {boolean} [force] true to allow a freeze longer than 0.25 s (set pieces)
   */
  hitStop(seconds, force) {
    const cap = force ? seconds : Math.min(seconds, 0.25);
    if (cap > stop) stop = cap;
  },
  /** Moves world time on by one step: called once per play step, before the world updates. */
  advance() {
    if (scaleDuration > 0 && scaleTimer < scaleDuration) {
      scaleTimer += FIXED_STEP;
      const progress = scaleTimer >= scaleDuration ? 1 : scaleTimer / scaleDuration;
      Time.scale = scaleFrom + (scaleTo - scaleFrom) * progress;
    }
    if (stop > 0) {
      stop -= FIXED_STEP;
      Time.stopped = true;
      Time.dt = 0;
      if (stop < 1e-9) stop = 0;
      return;
    }
    Time.stopped = false;
    Time.dt = FIXED_STEP * Time.scale;
    Time.elapsed += Time.dt;
  },
  /** Restarts world time for a new room: time 0, normal scale, no hit-stop. */
  resetRoom() {
    Time.elapsed = 0;
    stop = 0;
    Time.stopped = false;
    Time.scale = 1;
    scaleDuration = 0;
    Time.dt = FIXED_STEP;
  },
};
