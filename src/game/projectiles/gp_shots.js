// Projectile kinds of the hero and the enemies. ARCHITECTURE 3.13. Hero shots are warm gold-orange
// (Palette.hero, ARCHITECTURE 7.4); enemy shots take their region's color inside a dark outline and a band of warning red,
// so they read on any floor and are never taken for the hero's.
// Sprites are painted once per kind and drawn rotated along the flight direction.
import { defineProjectile, defineSprite } from '../../core/registry.js';
import { Sprites } from '../../gfx/sprites.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { TAU } from '../../core/mathx.js';

/** @typedef {import('../projectiles.js').Projectile} Projectile */
/** @typedef {(ctx: CanvasRenderingContext2D, projectile: Projectile) => void} ShotHook a projectile kind's draw hook */

const heroPalette = Palette.hero;
const THORNWOOD = Palette.region('thornwood'),
  GLIMMERDEEP = Palette.region('glimmerdeep'),
  CINDERFORGE = Palette.region('cinderforge'),
  HOLLOW = Palette.region('hollow');

// ---- sprites (painted once, cached at render scale) ----
/**
 * A streak: a bright head and a tail that thins out behind it. Pointing east; drawn rotated.
 * @param {CanvasRenderingContext2D} ctx the sprite's canvas
 * @param {number} width its length, px
 * @param {number} height its thickness, px
 * @param {string} head the head's color
 * @param {string} body the body's color
 * @param {string} tail the tail's color
 */
function streak(ctx, width, height, head, body, tail) {
  const cy = height / 2;
  ctx.fillStyle = Paint.rgba(tail, 0.55);
  ctx.beginPath();
  ctx.moveTo(0, cy);
  ctx.quadraticCurveTo(width * 0.5, cy - height * 0.3, width - height * 0.5, cy - height * 0.34);
  ctx.lineTo(width - height * 0.5, cy + height * 0.34);
  ctx.quadraticCurveTo(width * 0.5, cy + height * 0.3, 0, cy);
  ctx.fill();
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(width - height * 0.5, cy, height * 0.48, height * 0.4, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = head;
  ctx.beginPath();
  ctx.ellipse(width - height * 0.45, cy, height * 0.26, height * 0.22, 0, 0, TAU);
  ctx.fill();
}
defineSprite('gp:ember', {
  width: 26,
  height: 12,
  anchorX: 21,
  anchorY: 6,
  paint(ctx, width, height) {
    streak(ctx, width, height, heroPalette.flame, heroPalette.gold, heroPalette.ember);
  },
});
defineSprite('gp:blaze', {
  width: 38,
  height: 18,
  anchorX: 29,
  anchorY: 9,
  paint(ctx, width, height) {
    streak(ctx, width, height, heroPalette.flame, heroPalette.gold, heroPalette.ember);
  },
});
defineSprite('gp:arrow', {
  width: 34,
  height: 10,
  anchorX: 28,
  anchorY: 5,
  paint(ctx, width, height) {
    const cy = height / 2;
    ctx.strokeStyle = Paint.rgba(heroPalette.ember, 0.5);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(1, cy);
    ctx.lineTo(width - 9, cy);
    ctx.stroke();
    ctx.strokeStyle = heroPalette.flame;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(8, cy);
    ctx.lineTo(width - 7, cy);
    ctx.stroke();
    ctx.fillStyle = heroPalette.gold; // fletching
    ctx.beginPath();
    ctx.moveTo(2, cy);
    ctx.lineTo(7, cy - 3.5);
    ctx.lineTo(10, cy);
    ctx.lineTo(7, cy + 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = heroPalette.flame; // head
    ctx.beginPath();
    ctx.moveTo(width - 1, cy);
    ctx.lineTo(width - 9, cy - 4);
    ctx.lineTo(width - 7, cy);
    ctx.lineTo(width - 9, cy + 4);
    ctx.closePath();
    ctx.fill();
  },
});
defineSprite('gp:shard', {
  width: 20,
  height: 12,
  anchorX: 13,
  anchorY: 6,
  paint(ctx, width, height) {
    const cy = height / 2;
    ctx.fillStyle = Paint.rgba(heroPalette.ember, 0.45);
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(9, cy - 3);
    ctx.lineTo(9, cy + 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = heroPalette.gold;
    ctx.beginPath();
    ctx.moveTo(width - 1, cy);
    ctx.lineTo(12, cy - 5);
    ctx.lineTo(6, cy);
    ctx.lineTo(12, cy + 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = heroPalette.flame;
    ctx.beginPath();
    ctx.moveTo(width - 3, cy);
    ctx.lineTo(12, cy - 2.4);
    ctx.lineTo(9, cy);
    ctx.lineTo(12, cy + 2.4);
    ctx.closePath();
    ctx.fill();
  },
});
// Enemy shots. One family, so no enemy shot is ever taken for the hero's: every one has a dark outline, a
// thin band of the warning red (Palette.ui.danger) inside it, a body in its region's color and a pale core.
// The hero's shots have no outline and are gold; none of these is. Each kind has its own shape.
const INK = Paint.darken(Palette.ui.ink, 0.1),
  DANGER = Palette.ui.danger,
  PALE = Palette.ui.parchment;
/**
 * Traces a closed polygon, without filling or stroking it.
 * @param {CanvasRenderingContext2D} ctx the sprite's canvas
 * @param {number[]} points its corners, x, y, ... in px
 */
function trace(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
}
/**
 * The shared edge: ink outside, warning red inside it, then the body color.
 * @param {CanvasRenderingContext2D} ctx the sprite's canvas
 * @param {number[]} points the shape's corners, x, y, ... in px
 * @param {string} color the body color
 */
function rimmed(ctx, points, color) {
  ctx.lineJoin = 'round';
  trace(ctx, points);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5.2;
  ctx.stroke();
  trace(ctx, points);
  ctx.strokeStyle = DANGER;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  trace(ctx, points);
  ctx.fillStyle = color;
  ctx.fill();
}
// Spitbloom seed: a pale green pod, point first, three thorns swept back.
const SEED = Paint.mix(THORNWOOD.accent, THORNWOOD.midtone, 0.3);
defineSprite('gp:seed', {
  width: 26,
  height: 20,
  anchorX: 15,
  anchorY: 10,
  paint(ctx) {
    ctx.translate(15, 10);
    rimmed(ctx, [-12, -6.5, -5, -3, -12, 0, -5, 3, -12, 6.5, -3, 5.5, 4, 5, 8.5, 0, 4, -5, -3, -5.5], SEED);
    ctx.fillStyle = Paint.darken(SEED, 0.3);
    trace(ctx, [-11, -5.8, -4, -3, -4, 3, -11, 5.8, -6, 0]);
    ctx.fill(); // the thorns, darker
    ctx.fillStyle = Paint.lighten(SEED, 0.5);
    ctx.beginPath();
    ctx.ellipse(1.5, -1.4, 3.2, 1.8, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = Paint.darken(SEED, 0.45);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-3, 2);
    ctx.quadraticCurveTo(2, 3, 6.5, 0.5);
    ctx.stroke(); // the seam
  },
});
// Frostcaster orb: a six-point ice star.
defineSprite('gp:frost', {
  width: 32,
  height: 32,
  anchorX: 16,
  anchorY: 16,
  paint(ctx) {
    ctx.translate(16, 16);
    const points = [];
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6,
        radius = i % 2 ? 5 : 11;
      points.push(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    rimmed(ctx, points, GLIMMERDEEP.accent);
    ctx.strokeStyle = Paint.darken(GLIMMERDEEP.accent, 0.3);
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * 9, Math.sin(angle) * 9);
      ctx.lineTo(-Math.cos(angle) * 9, -Math.sin(angle) * 9);
      ctx.stroke();
    }
    ctx.fillStyle = GLIMMERDEEP.detail;
    ctx.beginPath();
    ctx.arc(0, 0, 4.6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = Paint.lighten(GLIMMERDEEP.detail, 0.6);
    ctx.beginPath();
    ctx.arc(-1, -1, 2.3, 0, TAU);
    ctx.fill();
  },
});
// Cinder Imp slag: a dark lump of slag, split by hot cracks. Dark where the hero's fire is bright.
const SLAG = Paint.darken(CINDERFORGE.base, 0.25);
defineSprite('gp:cinder', {
  width: 28,
  height: 28,
  anchorX: 14,
  anchorY: 14,
  paint(ctx) {
    ctx.translate(14, 14);
    rimmed(ctx, [-8, -3, -4, -8, 3, -8.5, 8, -4, 8.5, 3, 4, 8, -3, 8.5, -8, 4], SLAG);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = CINDERFORGE.accent;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-6, -2);
    ctx.lineTo(-1, 0);
    ctx.lineTo(1, -6);
    ctx.moveTo(-1, 0);
    ctx.lineTo(2, 3);
    ctx.lineTo(7, 1);
    ctx.moveTo(2, 3);
    ctx.lineTo(-1, 7);
    ctx.stroke();
    ctx.strokeStyle = Paint.lighten(CINDERFORGE.accent, 0.6);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-5, -1.7);
    ctx.lineTo(-1, 0);
    ctx.lineTo(0.8, -5);
    ctx.moveTo(-1, 0);
    ctx.lineTo(2, 3);
    ctx.lineTo(6, 1.2);
    ctx.stroke();
    ctx.fillStyle = Paint.lighten(CINDERFORGE.accent, 0.7);
    ctx.beginPath();
    ctx.arc(-0.5, 0.5, 2, 0, TAU);
    ctx.fill();
  },
});
// Hollow Shade bolt. The Gloam has no core, no edge and no glow (LOOK), and a Gloam thing carries hard
// pale parts so it can be seen: a soft dark ball inside a thin bone ring, one spark of the Hollow's violet
// at its heart. No red band (the ring is its edge) and no glow of its own.
const GLOAM = Paint.darken(HOLLOW.alternate, 0.7),
  BONE = Paint.mix(HOLLOW.light, PALE, 0.8);
defineSprite('gp:gloam', {
  width: 28,
  height: 28,
  anchorX: 14,
  anchorY: 14,
  paint(ctx) {
    ctx.translate(14, 14);
    ctx.fillStyle = Paint.rgba(GLOAM, 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(0, 0, 8.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = BONE;
    ctx.beginPath();
    ctx.arc(0, 0, 7.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = GLOAM;
    ctx.beginPath();
    ctx.arc(0, 0, 5.7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = BONE;
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + 0.5;
      ctx.beginPath();
      ctx.arc(Math.cos(angle) * 6.5, Math.sin(angle) * 6.5, 1.6, 0, TAU);
      ctx.fill();
    } // four knuckles on the ring, so its turning shows
    paintGloamSpark(ctx);
  },
});
/**
 * The bolt's four-pointed spark with its pale core, at the origin: in the bolt's ring and on its own above the dark.
 * @param {CanvasRenderingContext2D} ctx the sprite's canvas
 */
function paintGloamSpark(ctx) {
  ctx.fillStyle = HOLLOW.accent;
  trace(ctx, [0, -4, 1.3, -1.3, 4, 0, 1.3, 1.3, 0, 4, -1.3, 1.3, -4, 0, -1.3, -1.3]);
  ctx.fill();
  ctx.fillStyle = Paint.lighten(HOLLOW.accent, 0.6);
  ctx.beginPath();
  ctx.arc(0, 0, 1.3, 0, TAU);
  ctx.fill();
}
// The spark alone, drawn again above the room's darkness so the bolt can be seen coming in a dark room.
defineSprite('gp:gloam_spark', {
  width: 12,
  height: 12,
  anchorX: 6,
  anchorY: 6,
  paint(ctx) {
    ctx.translate(6, 6);
    paintGloamSpark(ctx);
  },
});
// A hero shot turned back by a Shardback's shell: a long pale crystal splinter, no hero color left.
defineSprite('gp:glint', {
  width: 30,
  height: 16,
  anchorX: 18,
  anchorY: 8,
  paint(ctx) {
    ctx.translate(18, 8);
    rimmed(ctx, [9, 0, 2, -4.2, -6, -2.6, -12, -4.4, -9, 0, -12, 4.4, -6, 2.6, 2, 4.2], GLIMMERDEEP.detail);
    ctx.fillStyle = Paint.mix(GLIMMERDEEP.detail, GLIMMERDEEP.alternate, 0.45);
    trace(ctx, [-6, -2.6, -12, -4.4, -9, 0, -12, 4.4, -6, 2.6, -4, 0]);
    ctx.fill(); // the broken end
    ctx.fillStyle = Paint.lighten(GLIMMERDEEP.detail, 0.7);
    trace(ctx, [7, 0, 1.5, -2.2, -4, -1, 1.5, 0.4]);
    ctx.fill();
  },
});

// ---- draw hooks (no allocation; sprites are cached) ----
/**
 * A draw hook that draws a sprite turned along the flight.
 * @param {string} key the sprite key
 * @returns {ShotHook} the hook
 */
function drawRotated(key) {
  return function (ctx, projectile) {
    Sprites.drawTransformed(
      ctx,
      Sprites.get(key),
      projectile.rx,
      projectile.ry - (projectile.height || 0),
      projectile.angle,
      1,
      1,
      1,
    );
  };
}
/**
 * The draw hook of an enemy shot that turns as it flies, with a shadow while it is lobbed.
 * @param {string} key the sprite key
 * @param {number} rate its turning speed, rad/s; 0: it points along its flight
 * @returns {ShotHook} the hook
 */
function drawFoe(key, rate) {
  return function (ctx, projectile) {
    if (projectile.height > 0) Paint.shadow(ctx, projectile.rx, projectile.ry + 4, 7, 3.5, 0.32);
    Sprites.drawTransformed(
      ctx,
      Sprites.get(key),
      projectile.rx,
      projectile.ry - (projectile.height || 0),
      rate ? projectile.age * rate : projectile.angle,
      1,
      1,
      1,
    );
  };
}
/**
 * The Gloam bolt's spark, drawn again above the room's darkness.
 * @type {ShotHook}
 */
function gloamSpark(ctx, projectile) {
  Sprites.drawTransformed(
    ctx,
    Sprites.get('gp:gloam_spark'),
    projectile.rx,
    projectile.ry - (projectile.height || 0),
    projectile.age * 3,
    1,
    1,
    0.9,
  );
}
/**
 * A glow-layer hook: a soft glow round the shot.
 * @param {string} color the glow's color
 * @param {number} size its radius, px
 * @returns {ShotHook} the hook
 */
function glow(color, size) {
  return function (ctx, projectile) {
    const sprite = Sprites.glow(color);
    ctx.globalAlpha = 0.85;
    ctx.drawImage(
      sprite.canvas,
      projectile.rx - size,
      projectile.ry - (projectile.height || 0) - size,
      size * 2,
      size * 2,
    );
    ctx.globalAlpha = 1;
  };
}

// ---- hero shots (fired through Hero.shot, which fills the relic fields of ARCHITECTURE 3.12) ----
defineProjectile('gp_ember', {
  radius: 5,
  trail: 'shot_trail_ember',
  light: { r: 70, color: heroPalette.gold, i: 0.7 },
  hitFx: 'hit_spark',
  wallFx: 'wall_puff',
  wallSfx: 'hit_wall',
  draw: drawRotated('gp:ember'),
  drawGlow: glow(heroPalette.gold, 15),
});
defineProjectile('gp_blaze', {
  radius: 7,
  trail: 'ember_trail',
  light: { r: 110, color: heroPalette.gold, i: 1 },
  hitFx: 'hit_crit',
  wallFx: 'flame_burst',
  wallSfx: 'hit_wall',
  draw: drawRotated('gp:blaze'),
  drawGlow: glow(heroPalette.ember, 26),
});
defineProjectile('gp_arrow', {
  radius: 4,
  trail: 'shot_trail_arrow',
  light: { r: 56, color: heroPalette.gold, i: 0.55 },
  hitFx: 'hit_spark',
  wallFx: 'wall_puff',
  wallSfx: 'hit_wall',
  draw: drawRotated('gp:arrow'),
  drawGlow: glow(heroPalette.gold, 11),
});
defineProjectile('gp_volley', {
  radius: 4,
  trail: 'shot_trail_arrow',
  light: { r: 60, color: heroPalette.ember, i: 0.6 },
  hitFx: 'hit_spark',
  wallFx: 'wall_puff',
  wallSfx: 'hit_wall',
  draw: drawRotated('gp:arrow'),
  drawGlow: glow(heroPalette.ember, 14),
});
defineProjectile('gp_shard', {
  radius: 5,
  trail: 'shot_trail_shard',
  light: { r: 56, color: heroPalette.gold, i: 0.55 },
  hitFx: 'hit_spark',
  wallFx: 'wall_puff',
  wallSfx: 'hit_wall',
  draw: drawRotated('gp:shard'),
  drawGlow: glow(heroPalette.gold, 12),
});

// ---- enemy shots (fired with Behavior.fire; speed is capped at 320 px/s by the kernel) ----
defineProjectile('gp_seed', {
  radius: 6,
  trail: null,
  light: { r: 44, color: THORNWOOD.accent, i: 0.45 },
  hitFx: 'hit_spark',
  wallFx: 'wall_puff',
  wallSfx: 'hit_wall',
  draw: drawFoe('gp:seed', 0),
  drawGlow: glow(THORNWOOD.accent, 13),
});
defineProjectile('gp_frost', {
  radius: 9,
  trail: 'frost_puff',
  light: { r: 70, color: GLIMMERDEEP.accent, i: 0.7 },
  hitFx: 'frost_puff',
  wallFx: 'frost_puff',
  wallSfx: 'frost_land',
  draw: drawFoe('gp:frost', 4),
  drawGlow: glow(GLIMMERDEEP.accent, 21),
});
defineProjectile('gp_cinder', {
  radius: 7,
  trail: null,
  light: { r: 70, color: CINDERFORGE.accent, i: 0.8 },
  hitFx: 'splash_lava',
  wallFx: 'splash_lava',
  wallSfx: 'cinder_land',
  draw: drawFoe('gp:cinder', 7),
  drawGlow: glow(CINDERFORGE.accent, 9),
});
defineProjectile('gp_gloam', {
  radius: 6,
  trail: 'en_gloam_trail',
  light: null,
  hitFx: 'en_gloam_fade',
  wallFx: 'en_gloam_fade',
  wallSfx: 'hit_wall',
  draw: drawFoe('gp:gloam', 3),
  drawOver: gloamSpark,
});
defineProjectile('gp_glint', {
  radius: 5,
  trail: null,
  light: { r: 44, color: GLIMMERDEEP.accent, i: 0.5 },
  hitFx: 'en_shard_chip',
  wallFx: 'en_shard_chip',
  wallSfx: 'hit_wall',
  draw: drawFoe('gp:glint', 0),
  drawGlow: glow(GLIMMERDEEP.accent, 12),
});
