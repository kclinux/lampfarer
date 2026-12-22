// Art helpers for the twelve enemies. Not a content file (leading _).
// Painting follows the paint rules of docs/LOOK.md ("Paint style") and src/gfx/paint.js: few big
// shapes from Paint.blob and Paint.poly, a big head and large eyes, light from the upper left, colors from
// Palette only (never the hero's golds). Every painter works in coordinates around the collision center: the
// sprite's anchor is that center, the feet are a little below it, the figure faces right.
// Draw-time helpers allocate nothing: a body is one cached sprite per frame, drawn with a transform.
import { defineSprite } from '../../core/registry.js';
import { Sprites } from '../../gfx/sprites.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
import { TUNING } from '../stats.js';
import { TAU } from '../../core/mathx.js';

/** @typedef {import('../entities.js').Entity} Entity */

const HOLLOW = Palette.region('hollow');
/** Eye darks and dark lines: never black (LOOK paint rule 2). */
export const INK = Paint.darken(Palette.ui.ink, 0.1);
/** The pale of highlights and stars. */
export const PALE = Palette.ui.parchment;
/** The danger red of wind-ups and hot sparks. */
export const DANGER = Palette.ui.danger;
// Gloam creatures: a dark soft body that carries hard pale parts. Gloam as a substance has no core, edge or glow
// (LOOK, "Flame and ember"); a creature made of it keeps the thin lit edge every solid thing has (see gloamMass).
/** The Gloam body color, darken(ho.alternate, 0.7) as LOOK gives it. */
export const GLOAM = Paint.darken(HOLLOW.alternate, 0.7);
/** The hard pale parts of a Gloam creature: mask, helm, claws, blade. */
export const BONE = Paint.mix(HOLLOW.light, PALE, 0.8);
/** The shaded side of BONE. */
export const BONE_SHADOW = Paint.mix(BONE, HOLLOW.alternate, 0.4);
const EDGE = Paint.mix(HOLLOW.light, HOLLOW.accent, 0.3); // the thin lit edge on the upper left

// Paint.blob and Paint.poly options, from the body down to the smallest detail.
/** A main body: the thickest outline and the deepest shade. */
export const BODY = Object.freeze({ shade: 0.25, highlight: 0.2, lineWidth: 2 });
/** A limb, a horn, a shell plate. */
export const PART = Object.freeze({ lineWidth: 1.5, shade: 0.2, highlight: 0.15 });
/** A small detail on a part. */
export const DETAIL = Object.freeze({ lineWidth: 1.1, shade: 0.15, highlight: 0.1 });
/** Glass and crystal: a bright highlight. */
export const GLOSS = Object.freeze({ lineWidth: 1.2, shade: 0.2, highlight: 0.42 });
/** A marking painted on a body: no outline, barely shaded. */
export const FLAT = Object.freeze({ outline: false, shade: 0.08, highlight: 0.06 });
const SOFT = Object.freeze({ outline: false, shade: 0.22, highlight: 0 });

// ---------------------------------------------------------------- painting (sprite paint time only)

/**
 * Paints a pointed thing (thorn, horn, tooth, claw, ear): a triangle on a base centered on x, y.
 * @param {CanvasRenderingContext2D} ctx the sprite's paint context
 * @param {number} x base center x
 * @param {number} y base center y
 * @param {number} angle direction it points, radians
 * @param {number} len length, px
 * @param {number} width base width, px
 * @param {string} color fill color
 * @param {import('../../gfx/paint.js').ShapeOptions} [options] Paint.poly options; PART when left out
 * @param {string | null} [tip] color of the last third, toward the tip; null: the body color
 * @param {number} [bend] sideways bend at the tip, px
 */
export function spike(ctx, x, y, angle, len, width, color, options, tip, bend) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle),
    halfWidth = width / 2,
    bendBy = bend || 0;
  const tipX = x + cos * len - sin * bendBy,
    tipY = y + sin * len + cos * bendBy;
  Paint.poly(
    ctx,
    [
      x - sin * halfWidth,
      y + cos * halfWidth,
      x + cos * len * 0.55 - sin * (halfWidth * 0.5 + bendBy * 0.4),
      y + sin * len * 0.55 + cos * (halfWidth * 0.5 + bendBy * 0.4),
      tipX,
      tipY,
      x + cos * len * 0.5 + sin * (halfWidth * 0.45 - bendBy * 0.3),
      y + sin * len * 0.5 - cos * (halfWidth * 0.45 - bendBy * 0.3),
      x + sin * halfWidth,
      y - cos * halfWidth,
    ],
    color,
    options || PART,
  );
  if (tip) {
    const tipAt = 0.62,
      bendX = x + cos * len * tipAt - sin * bendBy * 0.6,
      bendY = y + sin * len * tipAt + cos * bendBy * 0.6,
      tipHalfWidth = halfWidth * 0.42;
    ctx.fillStyle = tip;
    ctx.beginPath();
    ctx.moveTo(bendX - sin * tipHalfWidth, bendY + cos * tipHalfWidth);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(bendX + sin * tipHalfWidth, bendY - cos * tipHalfWidth);
    ctx.closePath();
    ctx.fill();
  }
}
/**
 * Paints a leaf or petal: a pointed oval from its stalk.
 * @param {CanvasRenderingContext2D} ctx the sprite's paint context
 * @param {number} x stalk x
 * @param {number} y stalk y
 * @param {number} angle direction it grows, radians
 * @param {number} len length, px
 * @param {number} width width, px
 * @param {string} color fill color
 * @param {import('../../gfx/paint.js').ShapeOptions} [options] Paint.poly options; PART when left out
 */
export function leaf(ctx, x, y, angle, len, width, color, options) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle),
    halfWidth = width / 2;
  /**
   * A point of the leaf.
   * @param {number} along how far along it, 0 at the stem to 1 at the tip
   * @param {number} across how far across it, -1 to 1 of half its width
   * @returns {number[]} the point, [x, y]
   */
  const point = function (along, across) {
    return [x + cos * len * along - sin * halfWidth * across, y + sin * len * along + cos * halfWidth * across];
  };
  const points = /** @type {number[]} */ ([]).concat(
    point(0, 0),
    point(0.22, 0.8),
    point(0.5, 1),
    point(0.8, 0.62),
    point(1, 0),
    point(0.8, -0.62),
    point(0.5, -1),
    point(0.22, -0.8),
  );
  Paint.poly(ctx, points, color, options || PART);
}
/**
 * Paints a round-ended bar (a limb, a staff, a blade's grip) with its own deepened outline and a lit top edge.
 * @param {CanvasRenderingContext2D} ctx the sprite's paint context
 * @param {number} x0 start x
 * @param {number} y0 start y
 * @param {number} x1 end x
 * @param {number} y1 end y
 * @param {number} lineWidth thickness, px
 * @param {string} color color
 */
export function bar(ctx, x0, y0, x1, y1, lineWidth, color) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = Paint.outlineOf(color);
  ctx.lineWidth = lineWidth + 2.4;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = Paint.lighten(color, 0.25);
  ctx.lineWidth = Math.max(0.8, lineWidth * 0.3);
  ctx.beginPath();
  ctx.moveTo(x0 - 0.5, y0 - lineWidth * 0.22);
  ctx.lineTo(x1 - 0.5, y1 - lineWidth * 0.22);
  ctx.stroke();
  ctx.lineCap = 'butt';
}
/**
 * Paints a plain line in a color: a seam, a mouth, a crack. Callers keep it at 1 px or more.
 * @param {CanvasRenderingContext2D} ctx the sprite's paint context
 * @param {string} color color
 * @param {number} lineWidth width, px
 * @param {number[]} points the points, as x, y pairs
 */
export function line(ctx, color, lineWidth, points) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
}
/**
 * Paints a large eye, a little taller than wide: a dark rim, the iris, a dark pupil when there is room, and one
 * light speck at the upper left, where the light comes from (LOOK paint rule 1).
 * @param {CanvasRenderingContext2D} ctx the sprite's paint context
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} radius radius, px
 * @param {string} iris iris color
 * @param {number} [mood] 0 calm, 1 angry (a slanted dark lid cuts the top: the wind-up face), 2 shut (a hurt
 *   squint)
 * @param {number} [look] shifts the pupil, px
 */
export function eye(ctx, x, y, radius, iris, mood, look) {
  if (mood === 2) {
    line(ctx, INK, Math.max(1.3, radius * 0.55), [
      x - radius,
      y - radius * 0.6,
      x + radius * 0.3,
      y + radius * 0.1,
      x - radius,
      y + radius * 0.8,
    ]);
    return;
  }
  const radiusX = radius * 0.88,
    radiusY = radius * 1.16;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(x, y, radiusX + 0.9, radiusY + 0.9, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = iris;
  ctx.beginPath();
  ctx.ellipse(x, y, radiusX, radiusY, 0, 0, TAU);
  ctx.fill();
  if (radius >= 3.4) {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(
      x + (look === undefined ? radius * 0.2 : look),
      y + radius * 0.1,
      radius * 0.4,
      radius * 0.55,
      0,
      0,
      TAU,
    );
    ctx.fill();
  }
  ctx.fillStyle = Paint.lighten(iris, 0.85);
  ctx.beginPath();
  ctx.arc(x - radiusX * 0.4, y - radiusY * 0.42, Math.max(0.75, radius * 0.3), 0, TAU);
  ctx.fill();
  if (mood === 1) {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.moveTo(x - radiusX - 1.6, y - radiusY - 1.6);
    ctx.lineTo(x + radiusX + 1.6, y - radiusY * 0.25);
    ctx.lineTo(x + radiusX + 1.6, y - radiusY - 1.8);
    ctx.closePath();
    ctx.fill();
  }
}
/**
 * Paints a Gloam eye-spark: a crisp bright point with a darker ring. No haze: Gloam has no glow of its own.
 * @param {CanvasRenderingContext2D} ctx the sprite's paint context
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} radius radius, px
 * @param {string} color color
 */
export function sparkDot(ctx, x, y, radius, color) {
  ctx.fillStyle = Paint.darken(color, 0.45);
  ctx.beginPath();
  ctx.arc(x, y, radius + 0.9, 0, TAU);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
  ctx.fillStyle = Paint.lighten(color, 0.7);
  ctx.beginPath();
  ctx.arc(x - radius * 0.25, y - radius * 0.25, radius * 0.5, 0, TAU);
  ctx.fill();
}
/**
 * Paints a soft Gloam mass: unoutlined dark blobs that melt into one shape, with the thin lit edge every solid
 * thing has on the upper left of its silhouette. Edges first, then the fills a pixel smaller, so an edge that falls
 * inside the mass is covered and only the outer rim stays lit.
 * @param {CanvasRenderingContext2D} ctx the sprite's paint context
 * @param {number[]} list the blobs, as x, y, rx, ry quadruples
 * @param {string} [color] fill color; GLOAM when left out
 */
export function gloamMass(ctx, list, color) {
  ctx.lineCap = 'round';
  for (let k = 0; k < 2; k++) {
    // a dim rim over the whole top, then the bright upper left
    ctx.strokeStyle = k ? EDGE : Paint.rgba(EDGE, 0.5);
    ctx.lineWidth = k ? 2 : 1.6;
    for (let i = 0; i < list.length; i += 4) {
      ctx.beginPath();
      ctx.ellipse(
        list[i],
        list[i + 1],
        list[i + 2] - 0.2,
        list[i + 3] - 0.2,
        0,
        Math.PI * (k ? 0.98 : 1.0),
        Math.PI * (k ? 1.62 : 2.0),
      );
      ctx.stroke();
    }
  }
  ctx.lineCap = 'butt';
  for (let i = 0; i < list.length; i += 4) {
    Paint.blob(ctx, list[i], list[i + 1], list[i + 2] - 1.1, list[i + 3] - 1.1, color || GLOAM, SOFT);
  }
}
/**
 * Paints frayed Gloam hanging from a line: tendrils that thin out downward, darker than the body.
 * @param {CanvasRenderingContext2D} ctx the sprite's paint context
 * @param {number} x center x of the line
 * @param {number} y the line's y
 * @param {number} width the line's width, px
 * @param {number} len longest tendril, px
 * @param {number} count how many tendrils
 * @param {{ next: () => number }} rng the sprite's paint-time random stream
 * @param {number} [sway] sideways lean of the tips, px
 */
export function gloamFray(ctx, x, y, width, len, count, rng, sway) {
  const deepGloam = Paint.darken(GLOAM, 0.2);
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const fraction = count === 1 ? 0.5 : i / (count - 1),
      strandX = x - width / 2 + fraction * width,
      strandLen = len * (0.6 + 0.4 * Math.sin((fraction + 0.15) * Math.PI)) * (0.85 + rng.next() * 0.3);
    const bend = (sway || 0) + (rng.next() - 0.5) * 5;
    for (let k = 0; k < 2; k++) {
      ctx.strokeStyle = k ? Paint.rgba(deepGloam, 0.9) : Paint.rgba(GLOAM, 0.55);
      ctx.lineWidth = k ? Math.max(2, (width / count) * 0.55) : Math.max(2, (width / count) * 0.55) + 2.5;
      ctx.beginPath();
      ctx.moveTo(strandX, y);
      ctx.quadraticCurveTo(strandX + bend * 0.3, y + strandLen * 0.6, strandX + bend, y + strandLen * (k ? 1 : 0.92));
      ctx.stroke();
    }
  }
  ctx.lineCap = 'butt';
}
/**
 * Paints a crystal: a tall faceted shard standing on a point, with a lit facet line.
 * @param {CanvasRenderingContext2D} ctx the sprite's paint context
 * @param {number} x foot center x
 * @param {number} y foot y
 * @param {number} height height, px
 * @param {number} width width, px
 * @param {string} color color
 * @param {number} [lean] lean at the tip, px
 */
export function crystal(ctx, x, y, height, width, color, lean) {
  const leanBy = lean || 0,
    halfWidth = width / 2;
  Paint.poly(
    ctx,
    [
      x - halfWidth,
      y,
      x - halfWidth * 0.75 + leanBy * 0.6,
      y - height * 0.68,
      x + leanBy,
      y - height,
      x + halfWidth * 0.8 + leanBy * 0.6,
      y - height * 0.6,
      x + halfWidth,
      y,
    ],
    color,
    GLOSS,
  );
  ctx.strokeStyle = Paint.rgba(Paint.lighten(color, 0.6), 0.8);
  ctx.lineWidth = 1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - halfWidth * 0.2 + leanBy * 0.2, y - height * 0.15);
  ctx.lineTo(x - halfWidth * 0.15 + leanBy * 0.8, y - height * 0.78);
  ctx.stroke();
  ctx.lineCap = 'butt';
}
/**
 * Defines a creature sprite, painted around the collision center and finished with one grain pass (LOOK paint
 * rule 5).
 * @template {import('../../gfx/sprites.js').SpriteArgs} [A=import('../../gfx/sprites.js').SpriteArgs] the args the
 *   painter reads
 * @param {string} key the sprite's registry key
 * @param {number} width box width, px
 * @param {number} height box height, px
 * @param {number} anchorX x of the collision center in the box
 * @param {number} anchorY y of the collision center in the box
 * @param {number} grain grain amount; 0 for none
 * @param {(ctx: CanvasRenderingContext2D, args: A, rng: import('../../gfx/sprites.js').RandomGenerator) => void} paint
 *   draws around (0, 0), facing right
 */
export function creature(key, width, height, anchorX, anchorY, grain, paint) {
  defineSprite(key, {
    width,
    height,
    anchorX,
    anchorY,
    paint(ctx, boxWidth, boxHeight, /** @type {A} */ args, rng) {
      ctx.save();
      ctx.translate(anchorX, anchorY);
      paint(ctx, args, rng);
      ctx.restore();
      if (grain > 0) Paint.grain(ctx, 0, 0, boxWidth, boxHeight, rng, grain);
    },
  });
}

// ---------------------------------------------------------------- drawing (per frame, no allocation)

// The elite mark: three small points over the head, like a crest, in the region's accent on a dark base.
// One sprite per accent color. Shown with the ground ring and the elite_aura motes, so an elite is told
// apart by size, mark and ring, not by color alone.
/** @type {Readonly<Record<string, Readonly<{ color: string }>>>} the elite mark's args by region */
const MARK = {
  thornwood: Object.freeze({ color: Palette.region('thornwood').accent }),
  glimmerdeep: Object.freeze({ color: Palette.region('glimmerdeep').accent }),
  cinderforge: Object.freeze({ color: Palette.region('cinderforge').accent }),
  hollow: Object.freeze({ color: HOLLOW.accent }),
};
defineSprite(
  'enemy:mark',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ color: string }>} */ ({
    width: 26,
    height: 18,
    anchorX: 13,
    anchorY: 14,
    paint(ctx, width, height, args) {
      const color = args.color || HOLLOW.accent;
      ctx.translate(13, 14);
      Paint.poly(ctx, [-9, 0, -10, -8, -5, -4, 0, -12, 5, -4, 10, -8, 9, 0], color, {
        lineWidth: 1.6,
        shade: 0.2,
        highlight: 0.3,
      });
      ctx.fillStyle = Paint.lighten(color, 0.7);
      ctx.beginPath();
      ctx.arc(0, -4.4, 1.5, 0, TAU);
      ctx.fill();
    },
  }),
);
/**
 * Draws an elite's mark over its head, bobbing slightly; nothing for a plain enemy or one spawning in.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {Entity} enemy the enemy
 * @param {string} region the region whose accent colors the mark; the Hollow's for any other
 * @param {number} top head height above the center at scale 1, px
 */
export function drawEliteMark(ctx, enemy, region, top) {
  if (!enemy.elite || enemy.spawning > 0) return;
  const sprite = Sprites.get('enemy:mark', MARK[region] || MARK.hollow);
  Sprites.drawTransformed(
    ctx,
    sprite,
    enemy.rx,
    enemy.ry - enemy.z - top * enemy.scale - 5 + Math.sin(Renderer.time * 3 + enemy.id) * 1.5,
    0,
    1,
    1,
    1,
  );
}
/**
 * Draws an elite's ground ring on the decal layer: a dark line under an accent one, slowly breathing.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {Entity} enemy the enemy
 * @param {string} color the accent color
 */
export function drawEliteRing(ctx, enemy, color) {
  if (!enemy.elite || enemy.spawning > 0) return;
  const breathe = 1 + Math.sin(Renderer.time * 3 + enemy.id) * 0.05,
    radiusX = enemy.r * 1.45 * breathe,
    radiusY = enemy.r * 0.72 * breathe,
    y = enemy.ry + enemy.r * 0.45;
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.ellipse(enemy.rx, y, radiusX, radiusY, 0, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(enemy.rx, y, radiusX, radiusY, 0, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/**
 * Which way the picture faces.
 * @param {Entity} enemy the enemy
 * @returns {number} 1 right, -1 left
 */
function side(enemy) {
  return Math.cos(enemy.facing) >= 0 ? 1 : -1;
}
/**
 * How far a picture that faces left or right tips to point along enemy.facing.
 * @param {Entity} enemy the enemy
 * @param {number} share the share of the angle to the horizon to tip by
 * @returns {number} the rotation, radians
 */
export function tilt(enemy, share) {
  return side(enemy) * Math.asin(Math.sin(enemy.facing)) * share;
}
/**
 * How hard the enemy is knocked back, from the kernel's knockback velocity: the stagger a pose shows.
 * @param {Entity} enemy the enemy
 * @returns {number} 0 to 1; 1 at 150 px/s and above
 */
export function reel(enemy) {
  const knock = Math.abs(enemy.kbx) + Math.abs(enemy.kby);
  return knock > 150 ? 1 : knock / 150;
}
/**
 * A two-beat step for walk cycles, offset per entity so a group does not march in step.
 * @param {Entity} enemy the enemy
 * @param {number} rate beats a second
 * @returns {number} 0 or 1
 */
export function beat(enemy, rate) {
  return Math.floor(enemy.t * rate + enemy.id * 0.37) & 1;
}
/**
 * Whether the enemy is moving faster than 5 px/s, the speed below which a walk cycle would look like shuffling.
 * @param {Entity} enemy the enemy
 * @returns {boolean} true when it moves
 */
export function moving(enemy) {
  return enemy.vx * enemy.vx + enemy.vy * enemy.vy > 25;
}
/**
 * Seconds since the body left a state, as the draw hook saw it. Lets a throw or a swing be shown for a moment after
 * the wind-up ends. Keeps two cosmetic fields on enemy.data.
 * @param {import('../entities.js').Entity<{ _in?: number, _out?: number }>} enemy the enemy
 * @param {string} state the state
 * @returns {number} -1 while it is in the state, 99 if it never was
 */
export function after(enemy, state) {
  const data = enemy.data;
  if (enemy.state === state) {
    data._in = 1;
    return -1;
  }
  if (data._in === 1) {
    data._in = 0;
    data._out = Renderer.time;
  }
  return data._out === undefined ? 99 : Renderer.time - data._out;
}

/**
 * The common body draw: spawn-in fade, hit flash (a pale silhouette that pops 8% larger), elite scale, height off
 * the ground, facing flip, squash and turn, and the stagger: a knocked-back body tips the way it was hit.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {Entity} enemy the enemy
 * @param {string} key the body sprite's key
 * @param {import('../../gfx/sprites.js').SpriteArgs} args the sprite args (a constant object, so the cache is hit)
 * @param {number} [scaleX] horizontal squash; 1 when left out
 * @param {number} [scaleY] vertical squash; 1 when left out
 * @param {number} [rotation] turn, radians
 * @param {boolean} [noFlip] true keeps the picture facing right
 * @param {number} [offsetX] x offset, px
 * @param {number} [offsetY] y offset, px
 */
export function drawBody(ctx, enemy, key, args, scaleX, scaleY, rotation, noFlip, offsetX, offsetY) {
  const sprite = Sprites.get(key, args);
  const alpha = enemy.spawning > 0 ? Math.max(0.15, 1 - enemy.spawning / TUNING.spawnIn) : 1;
  const flip = noFlip || Math.cos(enemy.facing) >= 0 ? 1 : -1;
  const hit = enemy.flash > 0,
    scale = enemy.scale * (hit ? 1.08 : 1);
  let angle = rotation || 0;
  if (enemy.kbx !== 0) angle += (enemy.kbx > 150 ? 1 : enemy.kbx < -150 ? -1 : enemy.kbx / 150) * 0.2;
  Sprites.drawTransformed(
    ctx,
    hit ? Sprites.flash(sprite) : sprite,
    enemy.rx + (offsetX || 0),
    enemy.ry - enemy.z + (offsetY || 0),
    angle,
    flip * scale * (scaleX === undefined ? 1 : scaleX),
    scale * (scaleY === undefined ? 1 : scaleY),
    alpha,
  );
}
/**
 * Draws a second sprite that belongs to the same body (a head on a stalk, a shield, a pupil), with the body's fade,
 * flash and scale.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {Entity} enemy the enemy
 * @param {string} key the part sprite's key
 * @param {import('../../gfx/sprites.js').SpriteArgs | undefined} args the sprite args; undefined for the defaults
 * @param {number} x world x
 * @param {number} y world y
 * @param {number} [rotation] turn, radians
 * @param {number} [scaleX] horizontal scale; 1 when left out
 * @param {number} [scaleY] vertical scale; 1 when left out
 */
export function drawPart(ctx, enemy, key, args, x, y, rotation, scaleX, scaleY) {
  const sprite = Sprites.get(key, args);
  const alpha = enemy.spawning > 0 ? Math.max(0.15, 1 - enemy.spawning / TUNING.spawnIn) : 1;
  const scale = enemy.scale * (enemy.flash > 0 ? 1.08 : 1);
  Sprites.drawTransformed(
    ctx,
    enemy.flash > 0 ? Sprites.flash(sprite) : sprite,
    x,
    y,
    rotation || 0,
    scale * (scaleX === undefined ? 1 : scaleX),
    scale * (scaleY === undefined ? 1 : scaleY),
    alpha,
  );
}

/**
 * Draws the wind-up warning round the body: a dark line under a danger-red one that closes in as the attack nears,
 * so it reads on any floor. The kernel's telegraph shows where; this shows who.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {Entity} enemy the enemy
 * @param {number} progress how near the attack is, 0 to 1; nothing is drawn at 0 or below
 */
export function drawWindup(ctx, enemy, progress) {
  if (!(progress > 0)) return;
  const grown = progress > 1 ? 1 : progress,
    radius = enemy.r * (2.5 - 0.7 * grown) + Math.sin(Renderer.time * 30) * 1.2,
    y = enemy.ry - enemy.z - enemy.r * 0.3;
  ctx.globalAlpha = 0.3 + 0.25 * grown;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(enemy.rx, y, radius, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = 0.45 + 0.5 * grown;
  ctx.strokeStyle = DANGER;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(enemy.rx, y, radius, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = 1;
}
/**
 * Draws three pale stars circling over the head while the kernel's enemy.stun lasts.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {Entity} enemy the enemy
 * @param {number} [top] head height above the center at scale 1, px; 1.4 radii when left out
 */
export function drawStun(ctx, enemy, top) {
  if (!(enemy.stun > 0)) return;
  dizzy(ctx, enemy.rx, enemy.ry - enemy.z - (top === undefined ? enemy.r * 1.4 : top * enemy.scale) - 3, enemy.r * 0.8);
}
// Three small pale stars circling a point: the kernel's stun, and the daze after a charge into a wall.
defineSprite('enemy:star', {
  width: 14,
  height: 14,
  anchorX: 7,
  anchorY: 7,
  paint(ctx) {
    ctx.translate(7, 7);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const radius = i % 2 ? 2 : 5,
        angle = (i * Math.PI) / 4 - Math.PI / 2;
      ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    ctx.closePath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = PALE;
    ctx.fill();
  },
});
/**
 * Draws three small pale stars circling a point: the kernel's stun, and the daze after a charge into a wall.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} radius circling radius, px
 */
export function dizzy(ctx, x, y, radius) {
  const sprite = Sprites.get('enemy:star');
  for (let i = 0; i < 3; i++) {
    const angle = Renderer.time * 6 + (i * TAU) / 3,
      scale = Math.sin(angle) > 0 ? 1 : 0.75;
    Sprites.drawTransformed(
      ctx,
      sprite,
      x + Math.cos(angle) * radius,
      y + Math.sin(angle) * 3.5,
      angle,
      scale,
      scale,
      1,
    );
  }
}

// Gloam motes: three small dark flecks with a pale edge that drift up off a Gloam body and thin out.
// Drawn from the clock alone, so they cost three small blits and no particles.
defineSprite('enemy:mote', {
  width: 12,
  height: 12,
  paint(ctx) {
    ctx.fillStyle = Paint.rgba(GLOAM, 0.85);
    ctx.beginPath();
    ctx.arc(6, 6, 4.2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = Paint.rgba(EDGE, 0.8);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(6, 6, 3.6, Math.PI * 1.0, Math.PI * 1.6);
    ctx.stroke();
  },
});
/**
 * Draws the Gloam motes drifting up off a body.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {Entity} enemy the enemy
 * @param {number} spread the spread across the body, px at scale 1
 * @param {number} top the body's height above the center, px at scale 1
 */
export function drawMotes(ctx, enemy, spread, top) {
  if (enemy.spawning > 0) return;
  const sprite = Sprites.get('enemy:mote'),
    scale = enemy.scale;
  for (let i = 0; i < 3; i++) {
    const phase = (Renderer.time * 0.45 + i * 0.37 + enemy.id * 0.618) % 1,
      sway = Math.sin(Renderer.time * 1.3 + i * 2.1 + enemy.id) * 4;
    const x = enemy.rx + ((i - 1) * spread * 0.7 + sway) * scale,
      y = enemy.ry - enemy.z - (top * 0.35 + phase * top * 0.95) * scale;
    Sprites.drawTransformed(
      ctx,
      sprite,
      x,
      y,
      0,
      (1 - phase * 0.55) * scale,
      (1 - phase * 0.55) * scale,
      phase < 0.15 ? (phase / 0.15) * 0.9 : (1 - phase) * 1.05,
    );
  }
}
// Gloam eye-sparks drawn over the room's darkness (overlay layer): two crisp points, not lights. They are
// what a player sees first of a Gloam creature across a dark hall. x, y = offset of the mid-point from the
// center in the body's own space (facing right); gap = half the distance between the two.
const SPARK = { normal: Object.freeze({ color: HOLLOW.accent }), danger: Object.freeze({ color: DANGER }) };
defineSprite(
  'enemy:spark',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ color: string }>} */ ({
    width: 10,
    height: 10,
    paint(ctx, width, height, args) {
      sparkDot(ctx, 5, 5, 2.3, args.color || HOLLOW.accent);
    },
  }),
);
/**
 * Draws a Gloam creature's two eye-sparks; none while it spawns in or flashes.
 * @param {CanvasRenderingContext2D} ctx the layer's context
 * @param {Entity} enemy the enemy
 * @param {number} x offset of the mid-point from the center, in the body's own space (facing right)
 * @param {number} y offset of the mid-point from the center
 * @param {number} gap half the distance between the two
 * @param {boolean} hot true for danger red and larger (an attack), else the Hollow's accent
 * @param {number} [scale] extra scale; 1 when left out
 * @param {number} [alpha] opacity; 1 when left out
 */
export function drawSparks(ctx, enemy, x, y, gap, hot, scale, alpha) {
  if (enemy.spawning > 0 || enemy.flash > 0) return;
  const sprite = Sprites.get('enemy:spark', hot ? SPARK.danger : SPARK.normal),
    facing = side(enemy),
    spread = enemy.scale * (scale === undefined ? 1 : scale);
  const cx = enemy.rx + facing * x * spread,
    cy = enemy.ry - enemy.z + y * spread,
    size = (hot ? 0.9 : 0.68) * enemy.scale,
    opacity = alpha === undefined ? 1 : alpha;
  Sprites.drawTransformed(ctx, sprite, cx - gap * spread, cy, 0, size, size, opacity);
  Sprites.drawTransformed(ctx, sprite, cx + gap * spread, cy, 0, size, size, opacity);
}
