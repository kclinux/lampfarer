// Telegraphs (ARCHITECTURE 3.9): ground warnings on the decal layer before an attack lands. Visual only: the caller
// applies the damage when it ends. A telegraph fills from the center over `duration`, then flashes for FLASH seconds.
// A fixed pool of MAX records; nothing allocates per call.
import { TILE } from '../core/const.js';
import { Log } from '../core/errors.js';
import { Cue } from '../core/cue.js';
import { Palette } from './palette.js';
import { TAU } from '../core/mathx.js';

const MAX = 48, // telegraphs alive at once; a call beyond it is dropped and returns id 0
  FLASH = 0.12; // seconds of the flash after the fill completes
const MIN_DURATION = 0.35; // ARCHITECTURE 3.9: an enemy telegraph lasts at least this long (checked in debug builds)
const DONE_RING = 64; // finished ids remembered for done(); a power of two, so the index wraps with a mask
/**
 * One telegraph in the pool. a to e are the shape's numbers, in the order its call takes them.
 * @typedef {object} TelegraphRecord
 * @property {boolean} on in use
 * @property {number} id its id; 0 while never used
 * @property {string} kind 'circle', 'line', 'cone', 'ring', 'rect' or 'tiles'
 * @property {number} first first number of the shape
 * @property {number} second second number
 * @property {number} third third number
 * @property {number} fourth fourth number
 * @property {number} fifth fifth number
 * @property {ArrayLike<number> | null} tiles a tiles telegraph's tile coordinates in pairs
 * @property {number} elapsed seconds since it started
 * @property {number} duration seconds until it completes
 * @property {string | null} color CSS color of the fill, or null for danger red
 * @property {{ x: number, y: number } | null} follow the entity the shape moves with
 * @property {number} followX the followed entity's x when last moved
 * @property {number} followY and its y
 */
/** @type {TelegraphRecord[]} */
const list = [];
for (let i = 0; i < MAX; i++) {
  list.push({
    on: false,
    id: 0,
    kind: '',
    first: 0,
    second: 0,
    third: 0,
    fourth: 0,
    fifth: 0,
    tiles: null,
    elapsed: 0,
    duration: 1,
    color: null,
    follow: null,
    followX: 0,
    followY: 0,
  });
}
let nextId = 1;
const doneIds = new Int32Array(DONE_RING);
let doneCount = 0;

/**
 * @typedef {object} TelegraphOptions
 * @property {string} [color] CSS color of the fill; danger red by default
 * @property {string | null} [sfx] sound to play at the start; 'tele_warn' by default, null or '' for none
 * @property {{ x: number, y: number }} [follow] an entity the shape moves with
 * @property {string} [team] accepted from callers that pass the shooter's team; not read here
 */

/**
 * Takes a free record from the pool and starts it. The five numbers mean what the shape needs (see the callers).
 * @param {string} kind 'circle', 'line', 'cone', 'ring', 'rect' or 'tiles'
 * @param {number} first first number of the shape
 * @param {number} second second number
 * @param {number} third third number
 * @param {number} fourth fourth number
 * @param {number} fifth fifth number
 * @param {number} duration seconds until it completes
 * @param {TelegraphOptions} [options] color, sound and follow target
 * @returns {TelegraphRecord | null} the record, or null when the pool is full
 */
function make(kind, first, second, third, fourth, fifth, duration, options) {
  if (DEBUG) {
    if (!(duration >= MIN_DURATION)) Log.error('telegraph shorter than 0.35 s (' + kind + ', ' + duration + ')');
  }
  for (let i = 0; i < MAX; i++) {
    const telegraph = list[i];
    if (telegraph.on) continue;
    telegraph.on = true;
    telegraph.id = nextId++;
    telegraph.kind = kind;
    telegraph.first = first;
    telegraph.second = second;
    telegraph.third = third;
    telegraph.fourth = fourth;
    telegraph.fifth = fifth;
    telegraph.elapsed = 0;
    telegraph.duration = duration;
    telegraph.tiles = null;
    telegraph.color = options && options.color ? options.color : null;
    telegraph.follow = options && options.follow ? options.follow : null;
    if (telegraph.follow) {
      telegraph.followX = telegraph.follow.x;
      telegraph.followY = telegraph.follow.y;
    }
    const sound = options && options.sfx !== undefined ? options.sfx : 'tele_warn';
    if (sound) Cue.sfx(sound, first, second);
    return telegraph;
  }
  return null;
}

/**
 * Ground warnings. Each shape call returns an id (0 when the pool is full) for cancel and done. Coordinates are world
 * pixels and durations seconds.
 */
export const Telegraph = {
  /**
   * A disc.
   * @param {number} x center x
   * @param {number} y center y
   * @param {number} radius radius
   * @param {number} duration seconds until it completes
   * @param {TelegraphOptions} [options] color, sound and follow target
   * @returns {number} the id, or 0
   */
  circle(x, y, radius, duration, options) {
    const telegraph = make('circle', x, y, radius, 0, 0, duration, options);
    return telegraph ? telegraph.id : 0;
  },
  /**
   * A band from one point to another, filling across its width.
   * @param {number} x1 start x
   * @param {number} y1 start y
   * @param {number} x2 end x
   * @param {number} y2 end y
   * @param {number} width the band's width
   * @param {number} duration seconds until it completes
   * @param {TelegraphOptions} [options] color, sound and follow target (moves both ends)
   * @returns {number} the id, or 0
   */
  line(x1, y1, x2, y2, width, duration, options) {
    const telegraph = make('line', x1, y1, x2, y2, width, duration, options);
    return telegraph ? telegraph.id : 0;
  },
  /**
   * A sector of a disc.
   * @param {number} x apex x
   * @param {number} y apex y
   * @param {number} angle the middle direction, radians
   * @param {number} spread the whole opening, radians
   * @param {number} radius radius
   * @param {number} duration seconds until it completes
   * @param {TelegraphOptions} [options] color, sound and follow target
   * @returns {number} the id, or 0
   */
  cone(x, y, angle, spread, radius, duration, options) {
    const telegraph = make('cone', x, y, angle, spread, radius, duration, options);
    return telegraph ? telegraph.id : 0;
  },
  /**
   * The band between two radii.
   * @param {number} x center x
   * @param {number} y center y
   * @param {number} startRadius inner radius
   * @param {number} endRadius outer radius
   * @param {number} duration seconds until it completes
   * @param {TelegraphOptions} [options] color, sound and follow target
   * @returns {number} the id, or 0
   */
  ring(x, y, startRadius, endRadius, duration, options) {
    const telegraph = make('ring', x, y, startRadius, endRadius, 0, duration, options);
    return telegraph ? telegraph.id : 0;
  },
  /**
   * An axis-aligned rectangle.
   * @param {number} x left
   * @param {number} y top
   * @param {number} width width
   * @param {number} height height
   * @param {number} duration seconds until it completes
   * @param {TelegraphOptions} [options] color, sound and follow target
   * @returns {number} the id, or 0
   */
  rect(x, y, width, height, duration, options) {
    const telegraph = make('rect', x, y, width, height, 0, duration, options);
    return telegraph ? telegraph.id : 0;
  },
  /**
   * A set of whole tiles. The sound plays at the world origin.
   * @param {ArrayLike<number>} tiles tile coordinates in pairs: [tx0, ty0, tx1, ty1, ...]; kept, not copied
   * @param {number} duration seconds until it completes
   * @param {TelegraphOptions} [options] color and sound (follow has no effect on tiles)
   * @returns {number} the id, or 0
   */
  tiles(tiles, duration, options) {
    const telegraph = make('tiles', 0, 0, 0, 0, 0, duration, options);
    if (telegraph) telegraph.tiles = tiles;
    return telegraph ? telegraph.id : 0;
  },
  /**
   * Removes a telegraph before it completes. done(id) then stays false.
   * @param {number} id from a shape call
   */
  cancel(id) {
    for (let i = 0; i < MAX; i++) if (list[i].on && list[i].id === id) list[i].on = false;
  },
  /**
   * Whether a telegraph has completed: true on the step it finishes and after, as long as it is among the last 64 to
   * finish. An id that was never made, or was canceled, reads false.
   * @param {number} id from a shape call
   * @returns {boolean} true once it has completed
   */
  done(id) {
    for (let i = 0; i < DONE_RING; i++) if (doneIds[i] === id && id !== 0) return true;
    return false;
  },
  /**
   * Advances every telegraph, moves the ones that follow an entity, and records the ones that complete.
   * @param {number} dt world seconds since the last step (0 during hit-stop)
   */
  update(dt) {
    for (let i = 0; i < MAX; i++) {
      const telegraph = list[i];
      if (!telegraph.on) continue;
      if (telegraph.follow) {
        const dx = telegraph.follow.x - telegraph.followX,
          dy = telegraph.follow.y - telegraph.followY;
        telegraph.followX = telegraph.follow.x;
        telegraph.followY = telegraph.follow.y;
        telegraph.first += dx;
        telegraph.second += dy;
        if (telegraph.kind === 'line') {
          telegraph.third += dx;
          telegraph.fourth += dy;
        }
      }
      const before = telegraph.elapsed;
      telegraph.elapsed += dt;
      if (before < telegraph.duration && telegraph.elapsed >= telegraph.duration) {
        doneIds[doneCount] = telegraph.id;
        doneCount = (doneCount + 1) & (DONE_RING - 1);
      }
      if (telegraph.elapsed >= telegraph.duration + FLASH) telegraph.on = false;
    }
  },
  /** Removes every telegraph, for a room change. */
  clear() {
    for (let i = 0; i < MAX; i++) list[i].on = false;
  },
  /**
   * The number of telegraphs alive.
   * @returns {number} 0 to MAX
   */
  get count() {
    let count = 0;
    for (let i = 0; i < MAX; i++) if (list[i].on) count++;
    return count;
  },
  /**
   * Draws layer 3. Every shape has the same three parts, so a warning reads on any floor (danger red alone measured
   * 1.6:1 on Hearthglade, ARCHITECTURE 3.9): a dark line under a pale warm rim, a faint wash of the whole area, and
   * the fill that grows from the center. The rim does not depend on hue.
   * @param {CanvasRenderingContext2D} ctx the game context, with the world transform set
   */
  draw(ctx) {
    for (let i = 0; i < MAX; i++) {
      const telegraph = list[i];
      if (!telegraph.on) continue;
      const progress = Math.min(1, telegraph.elapsed / telegraph.duration),
        flash = telegraph.elapsed >= telegraph.duration;
      const color = telegraph.color || Palette.ui.danger;
      const fillAlpha = flash ? 0.75 : 0.34,
        rimAlpha = flash ? 1 : 0.85;
      if (telegraph.kind === 'tiles') {
        if (!telegraph.tiles) continue;
        for (let idx = 0; idx + 1 < telegraph.tiles.length; idx += 2) {
          const x = telegraph.tiles[idx] * TILE,
            y = telegraph.tiles[idx + 1] * TILE;
          ctx.beginPath();
          ctx.rect(x + 2, y + 2, TILE - 4, TILE - 4);
          paint(ctx, color, 0.14, rimAlpha);
          ctx.globalAlpha = fillAlpha;
          ctx.fillStyle = color;
          ctx.fillRect(
            x + (TILE / 2) * (1 - progress),
            y + (TILE / 2) * (1 - progress),
            TILE * progress,
            TILE * progress,
          );
        }
        continue;
      }
      if (telegraph.kind === 'ring') {
        ctx.beginPath();
        ctx.arc(telegraph.first, telegraph.second, telegraph.fourth, 0, TAU);
        rim(ctx, rimAlpha);
        ctx.beginPath();
        ctx.arc(telegraph.first, telegraph.second, Math.max(0.5, telegraph.third), 0, TAU);
        rim(ctx, rimAlpha);
        ctx.globalAlpha = fillAlpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1, (telegraph.fourth - telegraph.third) * progress);
        ctx.beginPath();
        ctx.arc(telegraph.first, telegraph.second, (telegraph.third + telegraph.fourth) / 2, 0, TAU);
        ctx.stroke();
        continue;
      }
      let rotated = false;
      if (telegraph.kind === 'line') {
        rotated = true;
        ctx.save();
        ctx.translate(telegraph.first, telegraph.second);
        ctx.rotate(Math.atan2(telegraph.fourth - telegraph.second, telegraph.third - telegraph.first));
      }
      shape(ctx, telegraph, 1);
      paint(ctx, color, 0.14, rimAlpha);
      shape(ctx, telegraph, progress);
      ctx.globalAlpha = fillAlpha;
      ctx.fillStyle = color;
      ctx.fill();
      if (rotated) ctx.restore();
    }
    ctx.globalAlpha = 1;
  },
};

/**
 * Traces the outline of a telegraph at growth k (1 = the whole area). A line is traced in its own rotated space.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {TelegraphRecord} telegraph the record
 * @param {number} progress growth, 0 to 1
 */
function shape(ctx, telegraph, progress) {
  ctx.beginPath();
  if (telegraph.kind === 'circle') {
    ctx.arc(telegraph.first, telegraph.second, Math.max(0.5, telegraph.third * progress), 0, TAU);
  } else if (telegraph.kind === 'cone') {
    ctx.moveTo(telegraph.first, telegraph.second);
    ctx.arc(
      telegraph.first,
      telegraph.second,
      Math.max(0.5, telegraph.fifth * progress),
      telegraph.third - telegraph.fourth / 2,
      telegraph.third + telegraph.fourth / 2,
    );
    ctx.closePath();
  } else if (telegraph.kind === 'line') {
    const dx = telegraph.third - telegraph.first,
      dy = telegraph.fourth - telegraph.second,
      len = Math.sqrt(dx * dx + dy * dy) || 1;
    ctx.rect(0, (-telegraph.fifth / 2) * progress, len, telegraph.fifth * progress);
  } else if (telegraph.kind === 'rect') {
    ctx.rect(
      telegraph.first + (telegraph.third / 2) * (1 - progress),
      telegraph.second + (telegraph.fourth / 2) * (1 - progress),
      telegraph.third * progress,
      telegraph.fourth * progress,
    );
  }
}
/**
 * Strokes the present path with the two-tone rim: a dark line under a pale one.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} alpha alpha, 0 to 1
 */
function rim(ctx, alpha) {
  ctx.globalAlpha = alpha * 0.6;
  ctx.strokeStyle = Palette.ui.ink;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = Palette.ui.parchment;
  ctx.lineWidth = 2;
  ctx.stroke();
}
/**
 * Fills the present path with a faint wash, then strokes the rim.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {string} color CSS color of the wash
 * @param {number} washAlpha alpha of the wash
 * @param {number} rimAlpha alpha of the rim
 */
function paint(ctx, color, washAlpha, rimAlpha) {
  ctx.globalAlpha = washAlpha;
  ctx.fillStyle = color;
  ctx.fill();
  rim(ctx, rimAlpha);
}
