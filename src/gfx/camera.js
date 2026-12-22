// The camera (ARCHITECTURE 3.5): where the view looks in the room. It follows a target with a little look-ahead,
// runs scripted pans and zooms for cutscenes, and adds trauma shake and short kicks. A room no more than VIEW_SLACK
// larger than the view does not scroll on that axis. It holds no canvas and draws nothing; the renderer reads it.
import { VIEW_WIDTH, VIEW_HEIGHT } from '../core/const.js';
import { clampAxis } from '../core/mathx.js';
import { Options } from '../core/options.js';

// Contract values of ARCHITECTURE 3.5.
const FOLLOW_LERP = 8; // default follow stiffness, per second
const LOOK_AHEAD = 0.12; // default look-ahead, seconds of the target's velocity
const IN_VIEW_MARGIN = 40; // default margin of inView, px
const TRAUMA_DECAY = 1.6; // trauma lost per second of unscaled time
const SHAKE_PX = 14; // offset at full trauma, px (times trauma squared)
const SHAKE_RADIANS = 0.02; // rotation at full trauma, radians (times trauma squared)
const SHAKE_RATE = 28; // noise samples per second: how fast the shake jitters
const KICK_TAU = 0.04; // a kick decays as exp(-t / KICK_TAU): about 0.12 s to five per cent
const KICK_REST = 0.05; // px: a kick smaller than this is dropped
const VELOCITY_SMOOTH = 6; // per second: how fast the follow's velocity estimate catches up

let roomWidth = VIEW_WIDTH,
  roomHeight = VIEW_HEIGHT;
/** @type {{ x: number, y: number } | null} */
let target = null,
  lerpK = FOLLOW_LERP,
  look = LOOK_AHEAD,
  locked = false;
let trauma = 0,
  kickX = 0,
  kickY = 0,
  shakeTimer = 0;
/** @type {{ x0: number, y0: number, x1: number, y1: number, elapsed: number, duration: number, ease: ((progress: number) => number) | null } | null} */
let pan = null;
let zoomFrom = 1,
  zoomTo = 1,
  zoomTimer = 0,
  zoomDuration = 0;
let lastTargetX = 0,
  lastTargetY = 0,
  vx = 0,
  vy = 0;

/**
 * Smooth value noise for the shake: a hash per whole step of time, blended with smoothstep.
 * @param {number} time the noise time
 * @param {number} seed offsets the hash, so x, y and rotation shake independently
 * @returns {number} a value in [-1, 1]
 */
function noise(time, seed) {
  const cell = Math.floor(time),
    fraction = time - cell,
    smooth = fraction * fraction * (3 - 2 * fraction);
  const here = Math.sin((cell + seed) * 127.1) * 43758.5453,
    next = Math.sin((cell + 1 + seed) * 127.1) * 43758.5453;
  return ((here - Math.floor(here)) * (1 - smooth) + (next - Math.floor(next)) * smooth) * 2 - 1;
}

/**
 * The one camera. x and y are the center of the view in world pixels; sx and sy are the same after shake and kicks,
 * and are what the renderer uses. rot is the shake rotation in radians, zoom the scale (1 = normal), and busy is true
 * while a scripted pan runs.
 */
export const Camera = {
  x: VIEW_WIDTH / 2,
  y: VIEW_HEIGHT / 2,
  sx: VIEW_WIDTH / 2,
  sy: VIEW_HEIGHT / 2,
  rot: 0,
  zoom: 1,
  /** @testSeam */
  busy: false,
  /**
   * Sets the size of the room the camera is kept inside, and brings the center inside it.
   * @param {number} widthPx the room's width in pixels
   * @param {number} heightPx the room's height in pixels
   */
  setRoom(widthPx, heightPx) {
    roomWidth = widthPx;
    roomHeight = heightPx;
    Camera.x = clampAxis(Camera.x, roomWidth, VIEW_WIDTH);
    Camera.y = clampAxis(Camera.y, roomHeight, VIEW_HEIGHT);
  },
  /**
   * Follows a target from the next update on. The target's velocity is re-learned from rest.
   * @param {{ x: number, y: number } | null} newTarget the target (read every step), or null to stop following
   * @param {{ lerp?: number, lookAhead?: number }} [options] follow stiffness per second, and look-ahead in seconds of
   *   the target's velocity
   */
  follow(newTarget, options) {
    target = newTarget;
    lerpK = options && options.lerp !== undefined ? options.lerp : FOLLOW_LERP;
    look = options && options.lookAhead !== undefined ? options.lookAhead : LOOK_AHEAD;
    if (newTarget) {
      lastTargetX = newTarget.x;
      lastTargetY = newTarget.y;
      vx = 0;
      vy = 0;
    }
  },
  /** Jumps to the follow target now (kept inside the room), with no shake offset. */
  snap() {
    if (target) {
      Camera.x = clampAxis(target.x, roomWidth, VIEW_WIDTH);
      Camera.y = clampAxis(target.y, roomHeight, VIEW_HEIGHT);
      lastTargetX = target.x;
      lastTargetY = target.y;
      vx = 0;
      vy = 0;
    }
    Camera.sx = Camera.x;
    Camera.sy = Camera.y;
  },
  /**
   * Starts a scripted move of the center. busy stays true until it ends. The pan is not kept inside the room: a
   * cutscene may look where it likes.
   * @param {number} x the end center x, in world pixels
   * @param {number} y the end center y, in world pixels
   * @param {number} duration the duration in seconds (a zero or negative value ends at the next update)
   * @param {(progress: number) => number} [easeFn] maps progress 0..1 to 0..1; smoothstep when absent
   */
  panTo(x, y, duration, easeFn) {
    pan = {
      x0: Camera.x,
      y0: Camera.y,
      x1: x,
      y1: y,
      elapsed: 0,
      duration: Math.max(duration, 1e-3),
      ease: easeFn || null,
    };
    Camera.busy = true;
  },
  /**
   * Zooms linearly from the present zoom to `zoom`.
   * @param {number} zoom the end zoom (1 = normal)
   * @param {number} [duration] the duration in seconds; zero or absent sets it at once
   */
  zoomTo(zoom, duration) {
    zoomFrom = Camera.zoom;
    zoomTo = zoom;
    zoomTimer = 0;
    zoomDuration = duration || 0;
    if (zoomDuration <= 0) Camera.zoom = zoom;
  },
  /**
   * Suspends or resumes following, for cutscene control. A pan still runs while locked.
   * @param {boolean} on true to lock
   */
  lock(on) {
    locked = !!on;
  },
  /**
   * Adds trauma, capped at 1. ARCHITECTURE 3.5 gives the scale: small hit 0.2, big hit 0.45, boss slam 0.8.
   * @param {number} added the trauma to add, 0 to 1
   */
  shake(added) {
    trauma = Math.min(1, trauma + added);
  },
  /**
   * Adds one directional impulse, for recoil and slams. It decays in about 0.12 s.
   * @param {number} dx the push in x, px
   * @param {number} dy the push in y, px
   */
  kick(dx, dy) {
    kickX += dx;
    kickY += dy;
  },
  /**
   * Converts a world point to view pixels, using the shaken center and the zoom.
   * @param {number} x world x, px
   * @param {number} y world y, px
   * @param {{ x: number, y: number }} out receives the result (no allocation)
   * @returns {{ x: number, y: number }} out
   */
  worldToView(x, y, out) {
    out.x = (x - Camera.sx) * Camera.zoom + VIEW_WIDTH / 2;
    out.y = (y - Camera.sy) * Camera.zoom + VIEW_HEIGHT / 2;
    return out;
  },
  /**
   * Converts view pixels to a world point; the inverse of worldToView.
   * @param {number} viewX view x, px
   * @param {number} viewY view y, px
   * @param {{ x: number, y: number }} out receives the result (no allocation)
   * @returns {{ x: number, y: number }} out
   */
  viewToWorld(viewX, viewY, out) {
    out.x = (viewX - VIEW_WIDTH / 2) / Camera.zoom + Camera.sx;
    out.y = (viewY - VIEW_HEIGHT / 2) / Camera.zoom + Camera.sy;
    return out;
  },
  /**
   * Whether a world point is inside the view widened by a margin. Used to skip drawing and far-away effects.
   * @param {number} x world x, px
   * @param {number} y world y, px
   * @param {number} [margin] extra px on every side (default 40)
   * @returns {boolean} true when the point is inside
   */
  inView(x, y, margin) {
    const pad = margin === undefined ? IN_VIEW_MARGIN : margin,
      halfWidth = VIEW_WIDTH / 2 / Camera.zoom + pad,
      halfHeight = VIEW_HEIGHT / 2 / Camera.zoom + pad;
    return (
      x > Camera.sx - halfWidth && x < Camera.sx + halfWidth && y > Camera.sy - halfHeight && y < Camera.sy + halfHeight
    );
  },
  /**
   * Advances pan, follow, zoom, shake and kicks. The play loop calls it once per play step with unscaled time, so
   * hit-stop and slow motion do not stop the shake.
   * @param {number} unscaledDt unscaled seconds since the last step
   */
  update(unscaledDt) {
    if (pan) {
      pan.elapsed += unscaledDt;
      const progress = pan.elapsed >= pan.duration ? 1 : pan.elapsed / pan.duration,
        eased = pan.ease ? pan.ease(progress) : progress * progress * (3 - 2 * progress);
      Camera.x = pan.x0 + (pan.x1 - pan.x0) * eased;
      Camera.y = pan.y0 + (pan.y1 - pan.y0) * eased;
      if (progress >= 1) {
        pan = null;
        Camera.busy = false;
      }
    } else if (target && !locked) {
      const targetVelocityX = (target.x - lastTargetX) / unscaledDt,
        targetVelocityY = (target.y - lastTargetY) / unscaledDt;
      lastTargetX = target.x;
      lastTargetY = target.y;
      vx += (targetVelocityX - vx) * Math.min(1, unscaledDt * VELOCITY_SMOOTH);
      vy += (targetVelocityY - vy) * Math.min(1, unscaledDt * VELOCITY_SMOOTH);
      const goalX = clampAxis(target.x + vx * look, roomWidth, VIEW_WIDTH),
        goalY = clampAxis(target.y + vy * look, roomHeight, VIEW_HEIGHT);
      const blend = Math.min(1, lerpK * unscaledDt);
      Camera.x += (goalX - Camera.x) * blend;
      Camera.y += (goalY - Camera.y) * blend;
    }
    if (zoomDuration > 0 && zoomTimer < zoomDuration) {
      zoomTimer += unscaledDt;
      const progress = zoomTimer >= zoomDuration ? 1 : zoomTimer / zoomDuration;
      Camera.zoom = zoomFrom + (zoomTo - zoomFrom) * progress;
    }
    // Shake is squared trauma, so small hits barely move the view and big ones do. Options.shake scales it, and at 0
    // turns kicks off as well.
    trauma = Math.max(0, trauma - TRAUMA_DECAY * unscaledDt);
    shakeTimer += unscaledDt * SHAKE_RATE;
    const amount = trauma * trauma * Options.get('shake');
    const decay = Math.exp(-unscaledDt / KICK_TAU);
    kickX *= decay;
    kickY *= decay;
    if (Math.abs(kickX) < KICK_REST) kickX = 0;
    if (Math.abs(kickY) < KICK_REST) kickY = 0;
    const kickScale = Options.get('shake') > 0 ? 1 : 0;
    Camera.sx = Camera.x + SHAKE_PX * amount * noise(shakeTimer, 1) + kickX * kickScale;
    Camera.sy = Camera.y + SHAKE_PX * amount * noise(shakeTimer, 57) + kickY * kickScale;
    Camera.rot = amount > 0 ? SHAKE_RADIANS * amount * noise(shakeTimer, 113) : 0;
  },
  /** Clears shake, kicks, pan, zoom and lock, for a new room or scene. The follow target and the room stay. */
  reset() {
    trauma = 0;
    kickX = 0;
    kickY = 0;
    pan = null;
    Camera.busy = false;
    Camera.zoom = 1;
    zoomDuration = 0;
    locked = false;
    Camera.rot = 0;
  },
  /**
   * The present trauma, 0 to 1.
   * @returns {number} the trauma
   * @testSeam
   */
  get trauma() {
    return trauma;
  },
};
