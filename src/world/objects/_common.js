// World objects: shared helpers for the object files beside this one. A private helper (the `_`
// prefix): the content index does not import it, its siblings do. Nothing here runs at import time.
//
// How the puzzle pieces read (DESIGN 6.6 and ARCHITECTURE 3.7):
//   - Every input and output of a group carries the group's color AND its glyph (circle, diamond,
//     triangle, square, star, cross), so a link reads without color vision.
//   - Off is carved and dim; on is filled and glowing in the group color. The glyph is drawn again
//     in the glow layer, which the room's darkness does not cover, so it reads in Glimmerdeep too.
//   - Every solid piece stands on a contact shadow; every piece that matters to a puzzle carries a
//     small light or a glow, so no piece disappears in a dark room.
import { TILE } from '../../core/const.js';
import { approach, TAU } from '../../core/mathx.js';
import { defineSprite } from '../../core/registry.js';
import { Sprites } from '../../gfx/sprites.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Sfx } from '../../audio/sfx.js';
import { Particles } from '../../gfx/particles.js';
import { Registry } from '../../core/registry.js';
import { UI } from '../../ui/ui.js';

/** @typedef {import('../../gfx/sprites.js').SpriteArgs} SpriteArgs */
/** @typedef {Readonly<{ glyph: string, color: string, state: string, radius: number, background: string }>} GlyphArgs a glyph sprite's args */
/** @typedef {{ r: number, color: string, i: number, flicker: number }} Light a light an object carries */

export { TILE };
/**
 * Half a tile in px.
 */
export const HALF = TILE / 2;
/**
 * Tile step of each direction: [dx, dy].
 * @type {Readonly<Record<string, number[]>>}
 */
export const DIR_VEC = { 'n': [0, -1], 'e': [1, 0], 's': [0, 1], 'w': [-1, 0] };

// ---------------------------------------------------------------- sound and effects without allocation
const sfxOptions = { x: 0, y: 0, volume: 1, pitch: 1, delay: 0 };
/**
 * Positional sound at the object, without allocating.
 * @param {string} id sound id
 * @param {{ x: number, y: number }} worldObject the object
 * @param {number} [delay] seconds before it plays (a block that stops after its slide)
 * @param {number} [volume] volume (default 1)
 */
export function sfx(id, worldObject, delay, volume) {
  sfxOptions.x = worldObject.x;
  sfxOptions.y = worldObject.y;
  sfxOptions.delay = delay !== undefined && delay > 0 ? delay : 0;
  sfxOptions.volume = volume !== undefined && volume > 0 ? volume : 1;
  Sfx.play(id, sfxOptions);
}
const fxOptions = { dir: 0, scale: 1, color: undefined, count: undefined };
/**
 * A particle effect at x, y, without allocating.
 * @param {string} id effect id
 * @param {number} x world x
 * @param {number} y world y
 * @param {number} [dir] direction, radians
 * @param {number} [scale] size (default 1)
 */
export function fx(id, x, y, dir, scale) {
  fxOptions.dir = dir === undefined ? 0 : dir;
  const sized = scale !== undefined && scale > 0;
  fxOptions.scale = sized ? scale : 1;
  Particles.emit(id, x, y, dir === undefined && !sized ? undefined : fxOptions);
}

// ---------------------------------------------------------------- text and screens
/** @type {NonNullable<Parameters<typeof UI.toast>[1]>} */
const toastOptions = { kind: 'info', sfx: null, duration: 3 };
/**
 * A translated line at the top of the screen.
 * @param {string} text the text, already translated
 * @param {string} [kind] toast kind (default 'info')
 * @param {boolean} [silent] no toast sound (the object plays its own)
 */
export function toast(text, kind, silent) {
  toastOptions.kind = kind || 'info';
  toastOptions.sfx = silent ? null : undefined;
  UI.toast(text, toastOptions);
}
/**
 * Opens a UI screen only when one is registered under that id (screens are content and may be absent from a build).
 * @param {string} id screen id
 * @param {Record<string, unknown>} [params] passed to the screen
 * @returns {boolean} true when the screen opened
 */
export function openScreen(id, params) {
  if (!Registry.has('screen', id)) return false;
  return UI.open(id, params) !== false;
}

// ---------------------------------------------------------------- stable sprite arguments
// Sprites cache by the identity of the args object, so each distinct look gets one frozen object,
// made the first time it is asked for (at init or on a state change, never per frame).
const argumentCache = new Map();
/**
 * The one frozen args object for a look, made the first time its key is asked for.
 * @template T
 * @param {string} key one key per distinct look
 * @param {T} newArgs the args, used only the first time the key is seen
 * @returns {Readonly<T>} the frozen args for the key
 */
export function frozenArgs(key, newArgs) {
  let args = argumentCache.get(key);
  if (!args) {
    args = Object.freeze(newArgs);
    argumentCache.set(key, args);
  }
  return args;
}

// ---------------------------------------------------------------- groups
const GLYPH_BACKGROUND = Paint.mix(Palette.ui.ink, Palette.ui.parchmentDark, 0.25);
const NO_GROUP = Object.freeze({ color: Palette.ui.parchmentDark, glyph: 'circle' });
/**
 * A group's color and glyph, or a plain parchment circle for no group.
 * @param {string | null | undefined} name group name
 * @returns {Readonly<{ color: string, glyph: string }>} color and glyph
 */
export function groupStyle(name) {
  return typeof name === 'string' && name.length ? Palette.group(name) : NO_GROUP;
}
/**
 * The group a door's or chest's lock names ('group:X'), or null.
 * @param {unknown} lock the lock param
 * @returns {string | null} the group name
 */
export function lockGroup(lock) {
  return typeof lock === 'string' && lock.startsWith('group:') ? lock.slice(6) : null;
}

/**
 * A glyph's path, centered at x, y. Closed paths; the caller fills or strokes.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {string} glyph 'circle', 'diamond', 'triangle', 'square', 'star' or 'cross'
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} radius radius
 */
function glyphPath(ctx, glyph, x, y, radius) {
  ctx.beginPath();
  if (glyph === 'diamond') {
    ctx.moveTo(x, y - radius);
    ctx.lineTo(x + radius * 0.8, y);
    ctx.lineTo(x, y + radius);
    ctx.lineTo(x - radius * 0.8, y);
    ctx.closePath();
  } else if (glyph === 'triangle') {
    ctx.moveTo(x, y - radius);
    ctx.lineTo(x + radius * 0.95, y + radius * 0.72);
    ctx.lineTo(x - radius * 0.95, y + radius * 0.72);
    ctx.closePath();
  } else if (glyph === 'square') {
    const side = radius * 0.78;
    ctx.rect(x - side, y - side, side * 2, side * 2);
  } else if (glyph === 'star') {
    for (let k = 0; k < 10; k++) {
      const angle = -Math.PI / 2 + (k * Math.PI) / 5,
        pointRadius = k % 2 ? radius * 0.45 : radius;
      if (k === 0) ctx.moveTo(x + Math.cos(angle) * pointRadius, y + Math.sin(angle) * pointRadius);
      else ctx.lineTo(x + Math.cos(angle) * pointRadius, y + Math.sin(angle) * pointRadius);
    }
    ctx.closePath();
  } else if (glyph === 'cross') {
    const arm = radius * 0.34;
    ctx.moveTo(x - arm, y - radius);
    ctx.lineTo(x + arm, y - radius);
    ctx.lineTo(x + arm, y - arm);
    ctx.lineTo(x + radius, y - arm);
    ctx.lineTo(x + radius, y + arm);
    ctx.lineTo(x + arm, y + arm);
    ctx.lineTo(x + arm, y + radius);
    ctx.lineTo(x - arm, y + radius);
    ctx.lineTo(x - arm, y + arm);
    ctx.lineTo(x - radius, y + arm);
    ctx.lineTo(x - radius, y - arm);
    ctx.lineTo(x - arm, y - arm);
    ctx.closePath();
  } else ctx.arc(x, y, radius, 0, TAU);
}

// A glyph as a cached sprite. style 'carved' (dark inlay with a group-colored rim: off),
// 'lit' (filled with the group color, pale core: on), 'glow' (for the additive layer: color only).
defineSprite(
  'obj:glyph',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ glyph: string, state: string, color: string, background: string, radius: number }>} */ ({
    width: 40,
    height: 40,
    paint(ctx, width, height, args) {
      const color = args.color,
        radius = args.radius,
        cx = width / 2,
        cy = height / 2;
      if (args.state === 'glow') {
        Paint.glow(ctx, cx, cy, radius * 2.2, color, 0.55);
        glyphPath(ctx, args.glyph, cx, cy, radius);
        ctx.fillStyle = Paint.rgba(color, 0.9);
        ctx.fill();
        return;
      }
      if (args.state === 'lit') {
        glyphPath(ctx, args.glyph, cx, cy, radius + 1.5);
        ctx.fillStyle = Paint.outlineOf(color);
        ctx.fill();
        glyphPath(ctx, args.glyph, cx, cy, radius);
        ctx.fillStyle = color;
        ctx.fill();
        glyphPath(ctx, args.glyph, cx - 0.6, cy - 0.8, radius * 0.5);
        ctx.fillStyle = Paint.lighten(color, 0.55);
        ctx.fill();
        return;
      }
      glyphPath(ctx, args.glyph, cx, cy, radius + 1.5);
      ctx.fillStyle = Paint.rgba(Paint.darken(args.background, 0.55), 0.95);
      ctx.fill();
      glyphPath(ctx, args.glyph, cx, cy, radius);
      ctx.lineWidth = 2;
      ctx.strokeStyle = Paint.mix(color, args.background, 0.25);
      ctx.stroke();
    },
  }),
);
/**
 * The frozen args for a glyph sprite (`obj:glyph`).
 * @param {string | null | undefined} group group name
 * @param {string} state state: 'glow', 'lit', or anything else for a carved, unlit glyph
 * @param {number} radius radius
 * @param {string} [background] the color of the stone it is carved into
 * @returns {GlyphArgs} the args
 */
export function glyphArgs(group, state, radius, background) {
  const style = groupStyle(group);
  return frozenArgs('gl|' + style.glyph + '|' + style.color + '|' + state + '|' + radius + '|' + (background || ''), {
    glyph: style.glyph,
    color: style.color,
    state,
    radius,
    background: background || GLYPH_BACKGROUND,
  });
}
/**
 * Draws a cached sprite, faded when alpha is below 1.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {SpriteArgs} args the sprite's args
 * @param {string} key sprite id
 * @param {number} x anchor x
 * @param {number} y anchor y
 * @param {number} [alpha] opacity (default 1)
 */
export function drawSprite(ctx, args, key, x, y, alpha) {
  const sprite = Sprites.get(key, args);
  if (alpha === undefined || alpha >= 1) Sprites.draw(ctx, sprite, x, y);
  else Sprites.drawTransformed(ctx, sprite, x, y, 0, 1, 1, alpha);
}
/**
 * Draws a glyph sprite made with glyphArgs.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {SpriteArgs} args the glyph's args
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} [alpha] opacity (default 1)
 */
export function drawGlyph(ctx, args, x, y, alpha) {
  drawSprite(ctx, args, 'obj:glyph', x, y, alpha);
}

// ---------------------------------------------------------------- small numerals for ordered braziers
/**
 * Px between the centers of two pips.
 */
export const PIP_GAP = 7;
/**
 * Pips, not numerals: count dots in a row, readable at 1x and without reading a digit.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x middle of the row, x
 * @param {number} y row y
 * @param {number} count number of pips
 * @param {boolean} on lit or dim
 * @param {string} color pip color
 * @param {string} ink color of the rim round each pip
 */
export function pips(ctx, x, y, count, on, color, ink) {
  const x0 = x - ((count - 1) * PIP_GAP) / 2;
  for (let k = 0; k < count; k++) {
    ctx.beginPath();
    ctx.arc(x0 + k * PIP_GAP, y, 3.1, 0, TAU);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x0 + k * PIP_GAP, y, 2.2, 0, TAU);
    ctx.fillStyle = on ? color : Paint.mix(color, ink, 0.15);
    ctx.fill();
  }
}

/**
 * A countdown ring: fraction of the circle still to run, drawn clockwise from the top.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} radius radius
 * @param {number} fraction fraction still to run, 0 to 1
 * @param {string} color color of the part still to run
 * @param {string} back color of the full circle under it
 */
export function ring(ctx, x, y, radius, fraction, color, back) {
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.strokeStyle = back;
  ctx.stroke();
  if (fraction <= 0) return;
  ctx.beginPath();
  ctx.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, fraction));
  ctx.strokeStyle = color;
  ctx.stroke();
}

// ---------------------------------------------------------------- the Everwick's flame (docs/LOOK.md)
// A teardrop, point up, widest a quarter of the way up, a little over half as wide as tall. Body
// hero.gold running to hero.ember at the foot (an ember teardrop under a gold one, no gradient), a
// hero.flame core 0.62 as tall standing on the foot. It may lean; it never forks. For lit braziers,
// torches and Waystones: lamps lit from the Everwick.
/**
 * One teardrop of the flame, filled with the current fill style.
 * @param {CanvasRenderingContext2D} ctx the drawing context
 * @param {number} x the middle of the foot, px
 * @param {number} y the foot, px
 * @param {number} height its height, px
 * @param {number} width its width, px
 * @param {number} lean px the tip leans to the right
 */
function tear(ctx, x, y, height, width, lean) {
  const top = y - height,
    bulgeY = y - height * 0.25;
  ctx.beginPath();
  ctx.moveTo(x + lean, top);
  ctx.bezierCurveTo(
    x + lean * 0.5 + width * 0.35,
    y - height * 0.62,
    x + width,
    bulgeY - height * 0.05,
    x + width * 0.55,
    y - height * 0.04,
  );
  ctx.quadraticCurveTo(x, y + height * 0.06, x - width * 0.55, y - height * 0.04);
  ctx.bezierCurveTo(x - width, bulgeY - height * 0.05, x + lean * 0.5 - width * 0.35, y - height * 0.62, x + lean, top);
  ctx.closePath();
}
/**
 * The Everwick's flame, as described above tear: for lit braziers, torches and Waystones.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x middle of the foot, x
 * @param {number} y middle of the foot, y
 * @param {number} height height
 * @param {number} lean px at the tip
 */
export function flame(ctx, x, y, height, lean) {
  flameIn(ctx, x, y, height, lean, Palette.hero.gold, Palette.hero.ember);
}
/**
 * The same flame in another body color (a Kindling: body its own color, foot halfway to ember; the core stays
 * hero.flame, so it still reads as the Everwick's).
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x middle of the foot, x
 * @param {number} y middle of the foot, y
 * @param {number} height height
 * @param {number} lean px at the tip
 * @param {string} body body color
 * @param {string} foot foot color
 */
export function flameIn(ctx, x, y, height, lean, body, foot) {
  const width = height * 0.29;
  tear(ctx, x, y, height, width, lean);
  ctx.fillStyle = foot;
  ctx.fill();
  tear(ctx, x, y - height * 0.08, height * 0.9, width * 0.88, lean * 0.95);
  ctx.fillStyle = body;
  ctx.fill();
  tear(ctx, x, y - height * 0.02, height * 0.62, width * 0.55, lean * 0.6);
  ctx.fillStyle = Palette.hero.flame;
  ctx.fill();
}
/**
 * The Kindlings' colors (docs/LOOK.md, "The three Wardens").
 * @type {Readonly<Record<string, string>>}
 */
export const KINDLING_COLOR = Object.freeze({
  root: Paint.mix(Palette.hero.gold, Palette.region('thornwood').accent, 0.55),
  glass: Paint.mix(Palette.hero.flame, Palette.region('glimmerdeep').accent, 0.5),
  cinder: Paint.mix(Palette.hero.ember, Palette.region('cinderforge').accent, 0.5),
});
/**
 * The Kindlings' flame feet: each color halfway to ember.
 * @type {Readonly<Record<string, string>>}
 */
export const KINDLING_FOOT = Object.freeze({
  root: Paint.mix(KINDLING_COLOR.root, Palette.hero.ember, 0.5),
  glass: Paint.mix(KINDLING_COLOR.glass, Palette.hero.ember, 0.5),
  cinder: Paint.mix(KINDLING_COLOR.cinder, Palette.hero.ember, 0.5),
});
/**
 * The glow round a flame: the body color, and a fainter, wider one in ember.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x middle of the foot, x
 * @param {number} y middle of the foot, y
 * @param {number} height flame height
 * @param {number} strength strength, 0 to 1
 */
export function flameGlow(ctx, x, y, height, strength) {
  Paint.glow(ctx, x, y - height * 0.45, height * 1.6, Palette.hero.ember, 0.35 * strength);
  Paint.glow(ctx, x, y - height * 0.4, height * 0.95, Palette.hero.gold, 0.6 * strength);
}

// ---------------------------------------------------------------- region
/**
 * The id of the object's region (Hearthglade when it has no room).
 * @param {{ room?: { region: string } }} worldObject the object
 * @returns {string} region id
 */
export function regionId(worldObject) {
  return worldObject.room ? worldObject.room.region : 'hearthglade';
}

/**
 * A light for an object. Each object owns its own; the kernel reads o.light every frame.
 * @param {number} radius radius in px
 * @param {string} color color
 * @param {number} [intensity] intensity (default 1)
 * @param {number} [flicker] flicker amount (default 0)
 * @returns {Light} the light
 */
export function makeLight(radius, color, intensity, flicker) {
  return { r: radius, color, i: intensity === undefined ? 1 : intensity, flicker: flicker || 0 };
}

/**
 * Eases value toward a target at rate per second (open/close animations).
 * @param {number} value current value
 * @param {number} target target value
 * @param {number} rate units per second
 * @param {number} dt seconds
 * @returns {number} the new value, never past the target
 */
export function toward(value, target, rate, dt) {
  return approach(value, target, rate * dt);
}
