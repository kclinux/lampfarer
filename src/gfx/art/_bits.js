// Small painted things shared by the pickups and the icons. A helper module, not content (leading _).
// Every painter draws around a center in a 32 px box and scales with `scale` (1 = icon size).
// Light from the upper left; colors come from the palette through the callers.
import { Palette } from '../palette.js';
import { Paint } from '../paint.js';
import { TAU } from '../../core/mathx.js';

/**
 * Fills and outlines the path the caller has just built, with the fill's own outline color.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {string} fill fill color
 * @param {number} [lineWidth] outline width (default 2)
 */
export function ink(ctx, fill, lineWidth) {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lineWidth || 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = Paint.outlineOf(fill);
  ctx.stroke();
}
/**
 * Strokes a round-capped polyline.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {string} color color
 * @param {number} lineWidth line width
 * @param {number[]} points [x, y, x, y, ...]
 */
export function stroke(ctx, color, lineWidth, points) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.stroke();
}
/**
 * A line with its own dark edge: a staff, a shaft, a stem.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {string} color color
 * @param {number} lineWidth width of the line inside the edge
 * @param {number[]} points [x, y, x, y, ...]
 */
export function rod(ctx, color, lineWidth, points) {
  stroke(ctx, Paint.outlineOf(color), lineWidth + 2.6, points);
  stroke(ctx, color, lineWidth, points);
}
/**
 * A tilted soft ellipse: a highlight or a shadow laid on a shape.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} x center x
 * @param {number} y center y
 * @param {number} radiusX x radius
 * @param {number} radiusY y radius
 * @param {string} color color
 * @param {number} [alpha] opacity, 0 to 1 (default 1)
 */
export function dab(ctx, x, y, radiusX, radiusY, color, alpha) {
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, radiusX, radiusY, -0.6, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/**
 * A teardrop standing on its round end, tip up.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} cx center of the round part, x
 * @param {number} cy center of the round part, y
 * @param {number} radius radius of the round part
 * @param {number} height height from the center to the tip
 * @param {string} fill fill color
 */
export function drop(ctx, cx, cy, radius, height, fill) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - height);
  ctx.bezierCurveTo(cx + radius * 0.35, cy - height * 0.45, cx + radius, cy - radius * 0.55, cx + radius, cy);
  ctx.arc(cx, cy, radius, 0, Math.PI);
  ctx.bezierCurveTo(cx - radius, cy - radius * 0.55, cx - radius * 0.35, cy - height * 0.45, cx, cy - height);
  ctx.closePath();
  ink(ctx, fill);
  ctx.save();
  ctx.clip();
  dab(ctx, cx + radius * 0.45, cy + radius * 0.45, radius * 0.9, radius * 0.6, Paint.darken(fill, 0.28), 0.6);
  dab(ctx, cx - radius * 0.38, cy - radius * 0.25, radius * 0.3, radius * 0.5, Paint.lighten(fill, 0.75), 0.9);
  ctx.restore();
}

/**
 * A flame (docs/LOOK.md, "Flame and ember"): a teardrop, point up, widest a quarter of the way up, that may lean and
 * never forks. The body runs to `foot` at its base when a foot color is given, and a second teardrop 0.62 as tall
 * stands inside on the foot.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} cx middle of its foot, x
 * @param {number} cy middle of its foot, y
 * @param {number} width width
 * @param {number} height height
 * @param {string} fill body color
 * @param {string} core color of the inner teardrop
 * @param {string} [foot] color the body runs to at its base
 */
export function flame(ctx, cx, cy, width, height, fill, core, foot) {
  const lean = width * 0.14;
  /**
   * Begins the flame's teardrop path at a scale of its full size.
   * @param {number} scale the scale, 0 to 1
   */
  function tear(scale) {
    const halfWidth = width * 0.5 * scale,
      scaledHeight = height * scale;
    ctx.beginPath();
    ctx.moveTo(cx + lean * scale, cy - scaledHeight);
    ctx.bezierCurveTo(
      cx + lean * scale * 0.6 + halfWidth * 0.5,
      cy - scaledHeight * 0.62,
      cx + halfWidth * 1.05,
      cy - scaledHeight * 0.36,
      cx + halfWidth,
      cy - scaledHeight * 0.2,
    );
    ctx.bezierCurveTo(
      cx + halfWidth * 0.92,
      cy + scaledHeight * 0.06,
      cx - halfWidth * 0.92,
      cy + scaledHeight * 0.06,
      cx - halfWidth,
      cy - scaledHeight * 0.2,
    );
    ctx.bezierCurveTo(
      cx - halfWidth * 1.05,
      cy - scaledHeight * 0.4,
      cx + lean * scale * 0.6 - halfWidth * 0.5,
      cy - scaledHeight * 0.62,
      cx + lean * scale,
      cy - scaledHeight,
    );
    ctx.closePath();
  }
  tear(1);
  ink(ctx, fill);
  if (foot) {
    ctx.save();
    ctx.clip();
    dab(ctx, cx, cy, width * 0.75, height * 0.2, foot, 0.5);
    dab(ctx, cx, cy + height * 0.03, width * 0.6, height * 0.11, foot, 0.9);
    ctx.restore();
  }
  tear(0.62);
  ctx.fillStyle = core;
  ctx.fill();
}

/**
 * A cut crystal: a tall six-sided shard with a lit face and a dark one.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} cx center x
 * @param {number} cy center y
 * @param {number} width width
 * @param {number} height height
 * @param {string} fill color
 * @param {number} [lean] lean of the long axis (default 0)
 */
export function shard(ctx, cx, cy, width, height, fill, lean) {
  const tilt = lean || 0,
    halfHeight = height / 2,
    halfWidth = width / 2;
  const points = [
    cx + tilt * halfHeight,
    cy - halfHeight,
    cx + halfWidth + tilt * halfHeight * 0.4,
    cy - halfHeight * 0.35,
    cx + halfWidth * 0.8 - tilt * halfHeight * 0.5,
    cy + halfHeight * 0.6,
    cx - tilt * halfHeight,
    cy + halfHeight,
    cx - halfWidth * 0.9 - tilt * halfHeight * 0.5,
    cy + halfHeight * 0.45,
    cx - halfWidth + tilt * halfHeight * 0.4,
    cy - halfHeight * 0.45,
  ];
  Paint.poly(ctx, points, fill, { shade: 0.3, highlight: 0.3 });
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  ctx.lineTo(cx - halfWidth * 0.1, cy - halfHeight * 0.1);
  ctx.lineTo(points[6], points[7]);
  ctx.moveTo(cx - halfWidth * 0.1, cy - halfHeight * 0.1);
  ctx.lineTo(points[10], points[11]);
  ctx.lineWidth = 1;
  ctx.strokeStyle = Paint.rgba(Paint.lighten(fill, 0.8), 0.75);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  ctx.lineTo(cx - halfWidth * 0.1, cy - halfHeight * 0.1);
  ctx.lineTo(points[6], points[7]);
  ctx.lineTo(points[4], points[5]);
  ctx.lineTo(points[2], points[3]);
  ctx.closePath();
  ctx.fillStyle = Paint.rgba(Paint.darken(fill, 0.35), 0.35);
  ctx.fill();
}

/**
 * A star of `count` points. Used small, as a sparkle, and big, as a badge.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} cx center x
 * @param {number} cy center y
 * @param {number} radius radius of the points
 * @param {number} innerRadius radius between the points
 * @param {number} count number of points
 * @param {string} fill color
 * @param {number} [rotation] rotation, radians (default 0: a point straight up)
 * @param {number} [lineWidth] outline width; 0 for a plain fill with no outline
 */
export function star(ctx, cx, cy, radius, innerRadius, count, fill, rotation, lineWidth) {
  ctx.beginPath();
  for (let i = 0; i < count * 2; i++) {
    const angle = (rotation || 0) - Math.PI / 2 + (i * Math.PI) / count,
      reach = i % 2 ? innerRadius : radius;
    if (i) ctx.lineTo(cx + Math.cos(angle) * reach, cy + Math.sin(angle) * reach);
    else ctx.moveTo(cx + Math.cos(angle) * reach, cy + Math.sin(angle) * reach);
  }
  ctx.closePath();
  if (lineWidth === 0) {
    ctx.fillStyle = fill;
    ctx.fill();
  } else ink(ctx, fill, lineWidth);
}

/**
 * A heart, with a shadow and a highlight.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {number} cx middle x
 * @param {number} cy middle y
 * @param {number} size size
 * @param {string} fill color
 */
export function heart(ctx, cx, cy, size, fill) {
  ctx.beginPath();
  ctx.moveTo(cx, cy + size);
  ctx.bezierCurveTo(
    cx - size * 1.5,
    cy + size * 0.05,
    cx - size * 1.15,
    cy - size * 1.05,
    cx - size * 0.5,
    cy - size * 0.95,
  );
  ctx.bezierCurveTo(cx - size * 0.2, cy - size * 0.92, cx, cy - size * 0.7, cx, cy - size * 0.45);
  ctx.bezierCurveTo(cx, cy - size * 0.7, cx + size * 0.2, cy - size * 0.92, cx + size * 0.5, cy - size * 0.95);
  ctx.bezierCurveTo(cx + size * 1.15, cy - size * 1.05, cx + size * 1.5, cy + size * 0.05, cx, cy + size);
  ctx.closePath();
  ink(ctx, fill);
  ctx.save();
  ctx.clip();
  dab(ctx, cx + size * 0.5, cy + size * 0.35, size * 1.0, size * 0.6, Paint.darken(fill, 0.3), 0.55);
  dab(ctx, cx - size * 0.48, cy - size * 0.45, size * 0.22, size * 0.34, Paint.lighten(fill, 0.8), 0.9);
  ctx.restore();
}

// ---------------------------------------------------------------- the things the hero picks up
/**
 * The things the hero picks up. Each is painted around (cx, cy) at `scale`; the same painters make the pickups
 * and their icons.
 * @type {Readonly<Record<string, (ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number) => void>>}
 */
export const Bits = {
  /**
   * Glim: a four-pointed spark round a small lit bead.
   * @param {CanvasRenderingContext2D} ctx the context
   * @param {number} cx center x
   * @param {number} cy center y
   * @param {number} scale scale (1 = icon size, a 32 px box)
   */
  glim(ctx, cx, cy, scale) {
    const color = Palette.resource('glim');
    Paint.glow(ctx, cx, cy, 13 * scale, color, 0.55);
    star(ctx, cx, cy, 9.5 * scale, 2.6 * scale, 4, Paint.lighten(color, 0.3), 0, 1.5);
    Paint.blob(ctx, cx, cy, 4.6 * scale, 4.6 * scale, color, { highlight: 0.4, shade: 0.18, lineWidth: 1.5 });
  },
  /**
   * Resin: an amber drop.
   * @param {CanvasRenderingContext2D} ctx the context
   * @param {number} cx center x
   * @param {number} cy center y
   * @param {number} scale scale (1 = icon size, a 32 px box)
   */
  resin(ctx, cx, cy, scale) {
    drop(ctx, cx, cy + 3 * scale, 7 * scale, 13 * scale, Palette.resource('resin'));
    dab(
      ctx,
      cx + 1.5 * scale,
      cy + 5.5 * scale,
      1.4 * scale,
      1 * scale,
      Paint.darken(Palette.resource('resin'), 0.45),
      0.7,
    );
  },
  /**
   * Glass: two crystal shards and a glint.
   * @param {CanvasRenderingContext2D} ctx the context
   * @param {number} cx center x
   * @param {number} cy center y
   * @param {number} scale scale (1 = icon size, a 32 px box)
   */
  glass(ctx, cx, cy, scale) {
    const color = Palette.resource('glass');
    shard(ctx, cx + 5 * scale, cy + 3.5 * scale, 7 * scale, 13 * scale, Paint.darken(color, 0.15), 0.25);
    shard(ctx, cx - 2 * scale, cy, 10 * scale, 21 * scale, color, -0.12);
    star(ctx, cx - 5 * scale, cy - 6 * scale, 3 * scale, 0.8 * scale, 4, Paint.lighten(color, 0.85), 0, 0);
  },
  /**
   * Ore: a lump of rock with bright metal showing through.
   * @param {CanvasRenderingContext2D} ctx the context
   * @param {number} cx center x
   * @param {number} cy center y
   * @param {number} scale scale (1 = icon size, a 32 px box)
   */
  ore(ctx, cx, cy, scale) {
    const color = Palette.resource('ore'),
      rock = Paint.mix(color, Palette.region('cinderforge').midtone, 0.62);
    Paint.poly(
      ctx,
      [
        cx - 9 * scale,
        cy + 3 * scale,
        cx - 6 * scale,
        cy - 6 * scale,
        cx + 1 * scale,
        cy - 9 * scale,
        cx + 8 * scale,
        cy - 4 * scale,
        cx + 10 * scale,
        cy + 4 * scale,
        cx + 3 * scale,
        cy + 9 * scale,
        cx - 5 * scale,
        cy + 8 * scale,
      ],
      rock,
      { shade: 0.3 },
    );
    Paint.poly(
      ctx,
      [
        cx - 4 * scale,
        cy - 3 * scale,
        cx + 1 * scale,
        cy - 5.5 * scale,
        cx + 3 * scale,
        cy - 1 * scale,
        cx - 1.5 * scale,
        cy + 1.5 * scale,
      ],
      color,
      { lineWidth: 1.2, highlight: 0.35 },
    );
    Paint.poly(
      ctx,
      [
        cx + 2.5 * scale,
        cy + 2 * scale,
        cx + 6.5 * scale,
        cy + 0.5 * scale,
        cx + 6 * scale,
        cy + 4.5 * scale,
        cx + 2.5 * scale,
        cy + 5.5 * scale,
      ],
      color,
      { lineWidth: 1.2, highlight: 0.35 },
    );
    Paint.poly(
      ctx,
      [cx - 6 * scale, cy + 3 * scale, cx - 3 * scale, cy + 2.5 * scale, cx - 3.5 * scale, cy + 5.5 * scale],
      Paint.lighten(color, 0.2),
      { lineWidth: 1 },
    );
  },
  /**
   * A core: a lit bead in a brass ring with four studs.
   * @param {CanvasRenderingContext2D} ctx the context
   * @param {number} cx center x
   * @param {number} cy center y
   * @param {number} scale scale (1 = icon size, a 32 px box)
   */
  core(ctx, cx, cy, scale) {
    const color = Palette.resource('core'),
      brassLight = Palette.ui.brassLight;
    Paint.glow(ctx, cx, cy, 14 * scale, color, 0.5);
    Paint.blob(ctx, cx, cy, 10 * scale, 10 * scale, brassLight, { shade: 0.3 });
    Paint.blob(ctx, cx, cy, 7 * scale, 7 * scale, Paint.darken(Palette.ui.brass, 0.45), {
      lineWidth: 1.2,
      highlight: 0,
      shade: 0.1,
    });
    Paint.blob(ctx, cx, cy, 5.6 * scale, 5.6 * scale, color, { highlight: 0.45, lineWidth: 1.2 });
    for (let i = 0; i < 4; i++) {
      const angle = Math.PI / 4 + (i * Math.PI) / 2;
      Paint.blob(
        ctx,
        cx + Math.cos(angle) * 8.6 * scale,
        cy + Math.sin(angle) * 8.6 * scale,
        1.5 * scale,
        1.5 * scale,
        Paint.lighten(brassLight, 0.3),
        {
          lineWidth: 0.8,
        },
      );
    }
  },
  /**
   * Health: a red heart with a soft glow.
   * @param {CanvasRenderingContext2D} ctx the context
   * @param {number} cx center x
   * @param {number} cy center y
   * @param {number} scale scale (1 = icon size, a 32 px box)
   */
  health(ctx, cx, cy, scale) {
    Paint.glow(ctx, cx, cy, 13 * scale, Palette.ui.danger, 0.3);
    heart(ctx, cx, cy + 0.5 * scale, 8 * scale, Paint.lighten(Palette.ui.danger, 0.12));
  },
  /**
   * A brass key, tilted.
   * @param {CanvasRenderingContext2D} ctx the context
   * @param {number} cx center x
   * @param {number} cy center y
   * @param {number} scale scale (1 = icon size, a 32 px box)
   */
  key(ctx, cx, cy, scale) {
    const brassLight = Palette.ui.brassLight;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.6);
    ctx.scale(scale, scale);
    rod(ctx, brassLight, 2.6, [0, -2, 0, 11]);
    rod(ctx, brassLight, 2.2, [0, 6, 4, 6]);
    rod(ctx, brassLight, 2.2, [0, 10.5, 5, 10.5]);
    Paint.blob(ctx, 0, -6.5, 5.6, 5.6, brassLight, { shade: 0.3 });
    Paint.blob(ctx, 0, -6.5, 2.3, 2.3, Paint.darken(Palette.ui.brass, 0.5), { lineWidth: 1, highlight: 0, shade: 0 });
    ctx.restore();
  },
  /**
   * Heartwax: a heart of red wax with a wick. Its flame is a hearth flame, not the hero's gold.
   * @param {CanvasRenderingContext2D} ctx the context
   * @param {number} cx center x
   * @param {number} cy center y
   * @param {number} scale scale (1 = icon size, a 32 px box)
   */
  heart(ctx, cx, cy, scale) {
    const wax = Paint.mix(Palette.ui.danger, Palette.region('hearthglade').detail, 0.45),
      flameColor = Palette.region('hearthglade').accent;
    Paint.glow(ctx, cx, cy - 9 * scale, 9 * scale, flameColor, 0.5);
    heart(ctx, cx, cy + 3.5 * scale, 9 * scale, wax);
    dab(ctx, cx - 6.5 * scale, cy + 6 * scale, 1.5 * scale, 2.6 * scale, Paint.lighten(wax, 0.25), 0.9);
    stroke(ctx, Palette.ui.ink, 1.3 * scale, [cx, cy - 2 * scale, cx + 0.5 * scale, cy - 6 * scale]);
    flame(ctx, cx + 0.5 * scale, cy - 5.5 * scale, 5.5 * scale, 8 * scale, flameColor, Paint.lighten(flameColor, 0.75));
  },
  /**
   * A lantern-moth: pale wings and a body that glows like Glim.
   * @param {CanvasRenderingContext2D} ctx the context
   * @param {number} cx center x
   * @param {number} cy center y
   * @param {number} scale scale (1 = icon size, a 32 px box)
   */
  moth(ctx, cx, cy, scale) {
    const pale = Paint.mix(Palette.ui.parchment, Palette.resource('glim'), 0.35),
      color = Palette.resource('glim');
    Paint.glow(ctx, cx, cy + 2 * scale, 12 * scale, color, 0.5);
    for (let k = -1; k <= 1; k += 2) {
      Paint.poly(
        ctx,
        [
          cx + k * 1 * scale,
          cy - 2 * scale,
          cx + k * 9 * scale,
          cy - 9 * scale,
          cx + k * 12 * scale,
          cy - 3 * scale,
          cx + k * 6 * scale,
          cy + 1 * scale,
        ],
        k < 0 ? pale : Paint.darken(pale, 0.12),
        { lineWidth: 1.5 },
      );
      Paint.poly(
        ctx,
        [
          cx + k * 1 * scale,
          cy + 1 * scale,
          cx + k * 8 * scale,
          cy + 2 * scale,
          cx + k * 7 * scale,
          cy + 8 * scale,
          cx + k * 2 * scale,
          cy + 6 * scale,
        ],
        k < 0 ? Paint.darken(pale, 0.08) : Paint.darken(pale, 0.2),
        { lineWidth: 1.5 },
      );
      dab(ctx, cx + k * 8 * scale, cy - 5 * scale, 1.6 * scale, 1.6 * scale, Palette.ui.brass, 0.8);
    }
    Paint.blob(ctx, cx, cy + 2 * scale, 2.4 * scale, 6.5 * scale, color, { highlight: 0.4, lineWidth: 1.4 });
    Paint.blob(ctx, cx, cy - 4.5 * scale, 2.2 * scale, 2.2 * scale, Palette.ui.brass, { lineWidth: 1.2 });
  },
};
