// Small math shared by every part of the game (ARCHITECTURE 3.4): clamping (clamp, and clampedNumber for a value that
// may not be a number), interpolation, distances, angles, easing curves and tile coordinates. Pure functions that allocate nothing and touch no DOM, so Node can import them.
import { TILE } from './const.js';

/** A full turn in radians: 2 PI. The one TAU of the code; import it rather than defining another. */
export const TAU = Math.PI * 2;

/**
 * Keeps a value within a range. The one clamp of the code (ARCHITECTURE 3.4); import it rather than writing another.
 * @param {number} value the value
 * @param {number} min the lowest value allowed
 * @param {number} max the highest value allowed (not below min)
 * @returns {number} min when value is below min, max when value is above max, else value
 */
export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}
/**
 * A value kept within a range when it is a number, or the fallback when it is not one: any other type, or NaN.
 * Infinity and -Infinity are numbers, so they come out as max and min. The one such helper of the code; import it
 * rather than writing another.
 * @param {unknown} value the value
 * @param {number} fallback the answer for a value that is not a number, or is NaN
 * @param {number} min the lowest value allowed
 * @param {number} max the highest value allowed (not below min)
 * @returns {number} the value clamped to min..max, or fallback
 */
export function clampedNumber(value, fallback, min, max) {
  return typeof value === 'number' && !Number.isNaN(value) ? clamp(value, min, max) : fallback;
}
/** Pixels: a room at most this much larger than the view on an axis does not scroll on it; the view is centered. */
export const VIEW_SLACK = 40;
/**
 * The center of the view on one axis, for a wanted center: the view never shows past the room's edge, and a room no
 * more than VIEW_SLACK larger than the view is shown centered, cropped evenly. The follow camera and the cutscene
 * camera both keep to it.
 * @param {number} center the wanted center, in world pixels
 * @param {number} room the room's size on this axis, in pixels
 * @param {number} view the view's size on this axis, in world pixels
 * @returns {number} the center to use
 */
export function clampAxis(center, room, view) {
  if (room <= view + VIEW_SLACK) return room / 2;
  const half = view / 2;
  return clamp(center, half, room - half);
}
/**
 * Linear interpolation between two numbers. fraction is not clamped, so values outside 0..1 extrapolate.
 * @param {number} from the value at fraction = 0
 * @param {number} to the value at fraction = 1
 * @param {number} fraction the position between them
 * @returns {number} from + (to - from) * fraction
 */
export function lerp(from, to, fraction) {
  return from + (to - from) * fraction;
}
/**
 * Moves a value toward a target by at most a fixed step, without overshooting it.
 * @param {number} value the current value
 * @param {number} target the value to move toward
 * @param {number} maxDelta the largest change allowed, not negative
 * @returns {number} the new value
 */
export function approach(value, target, maxDelta) {
  return value < target ? Math.min(value + maxDelta, target) : Math.max(value - maxDelta, target);
}
/**
 * One frame of an exponential ease toward a target: the value closes rate * dt of the gap, and all of it once that
 * reaches 1. The art of the bosses eases its pose values with it.
 * @param {number} value the current value
 * @param {number} target the value to ease toward
 * @param {number} rate how fast, as the share of the gap closed per second
 * @param {number} dt the frame's time, in seconds
 * @returns {number} the new value
 */
export function easeToward(value, target, rate, dt) {
  const step = rate * dt;
  return step >= 1 ? target : value + (target - value) * step;
}
/**
 * Smoothstep on 0..1, held at the ends: 3t^2 - 2t^3, 0 at or below 0 and 1 at or above 1.
 * @param {number} fraction the position
 * @returns {number} the eased position, 0 to 1
 */
export function smoothstep(fraction) {
  return fraction <= 0 ? 0 : fraction >= 1 ? 1 : fraction * fraction * (3 - 2 * fraction);
}
/**
 * The signed shortest turn from one angle to another.
 * @param {number} from the start angle, in radians
 * @param {number} to the end angle, in radians
 * @returns {number} the turn in radians, -PI..PI; positive turns toward increasing angles
 */
export function angleDifference(from, to) {
  let difference = (to - from) % TAU;
  if (difference > Math.PI) difference -= TAU;
  else if (difference < -Math.PI) difference += TAU;
  return difference;
}
/**
 * Normalizes a vector into a caller-owned object, so hot loops allocate nothing. A vector shorter than 1e-9
 * gives (0, 0).
 * @param {number} x the vector's x
 * @param {number} y the vector's y
 * @param {{ x: number, y: number }} out receives the unit vector; it is written, not read
 * @returns {number} the vector's length before normalizing
 */
export function normalize(x, y, out) {
  const len = Math.sqrt(x * x + y * y);
  if (len > 1e-9) {
    out.x = x / len;
    out.y = y / len;
  } else {
    out.x = 0;
    out.y = 0;
  }
  return len;
}
/** Easing curves over t in 0..1: each gives 0 at t = 0 and 1 at t = 1. */
export const ease = {
  /**
   * Quadratic ease-in.
   * @param {number} fraction the position, 0..1
   * @returns {number} fraction squared
   */
  in(fraction) {
    return fraction * fraction;
  },
  /**
   * Quadratic ease-out.
   * @param {number} fraction the position, 0..1
   * @returns {number} 1 - (1 - fraction)^2
   */
  out(fraction) {
    return 1 - (1 - fraction) * (1 - fraction);
  },
  /**
   * Quadratic ease-in for the first half, ease-out for the second.
   * @param {number} fraction the position, 0..1
   * @returns {number} the eased position
   */
  inOut(fraction) {
    return fraction < 0.5 ? 2 * fraction * fraction : 1 - 2 * (1 - fraction) * (1 - fraction);
  },
  /**
   * Ease-out that overshoots past 1 (by about 10%) before settling, with the usual back constant 1.70158.
   * @param {number} fraction the position, 0..1
   * @returns {number} the eased position
   */
  outBack(fraction) {
    const overshoot = 1.70158,
      back = fraction - 1;
    return 1 + (overshoot + 1) * back * back * back + overshoot * back * back;
  },
  /**
   * Ease-out that springs around 1 with a decaying oscillation.
   * @param {number} fraction the position; at or below 0 gives 0, at or above 1 gives 1
   * @returns {number} the eased position
   */
  outElastic(fraction) {
    if (fraction <= 0) return 0;
    if (fraction >= 1) return 1;
    return Math.pow(2, -10 * fraction) * Math.sin((fraction * 10 - 0.75) * (TAU / 3)) + 1;
  },
};
/**
 * The tile index that holds a world position on one axis.
 * @param {number} position the position in world pixels
 * @returns {number} the tile index, floor(position / TILE); negative positions give negative indices
 */
export function tileOf(position) {
  return Math.floor(position / TILE);
}
/**
 * The world position of a tile's center on one axis.
 * @param {number} tile the tile index
 * @returns {number} the center in world pixels
 */
export function tileCenter(tile) {
  return (tile + 0.5) * TILE;
}
