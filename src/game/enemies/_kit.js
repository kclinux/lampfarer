// Shared helpers for the twelve enemies. Not a content file (leading _): its siblings import it.
// What is here: region palettes, the constant frame args, sound and effect shorthands, the elite glow and
// aura, and the enemies' own effect presets. The painting and posing helpers are in _art.js.
import { defineFx } from '../../core/registry.js';
import { Rng } from '../../core/rng.js';
import { Sfx } from '../../audio/sfx.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Particles } from '../../gfx/particles.js';
import { Renderer } from '../../gfx/renderer.js';
import { TAU } from '../../core/mathx.js';

/** Region palettes the enemies paint with: Thornwood, Glimmerdeep, Cinderforge and the Hollow. */
export const THORNWOOD = Palette.region('thornwood'),
  GLIMMERDEEP = Palette.region('glimmerdeep'),
  CINDERFORGE = Palette.region('cinderforge'),
  HOLLOW = Palette.region('hollow');
const GLOAM = Paint.darken(HOLLOW.alternate, 0.7);
/** A full turn in radians, passed on from core/mathx.js for the enemy files that take their kit from here. */
export { TAU };

/** @typedef {Readonly<{ frame: number }>} FrameArgs a creature sprite's args: which frame */
/** Constant frame args { f } for frames 0 to 9: Sprites.get caches by object, so a frame costs nothing per draw. */
export const FRAME_ARGS = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((frame) => Object.freeze({ frame })));

const scratch = { x: 0, y: 0 }; // sfx()'s reused position
/**
 * Plays a sound at a world point.
 * @param {string} id the sound
 * @param {number} x world x
 * @param {number} y world y
 */
export function sfx(id, x, y) {
  scratch.x = x;
  scratch.y = y;
  Sfx.play(id, scratch);
}
const FX_OPTIONS = { dir: 0, scale: 1 }; // fx()'s reused options
/**
 * Emits a particle preset at a world point.
 * @param {string} id the preset
 * @param {number} x world x
 * @param {number} y world y
 * @param {number} [dir] direction, radians; 0 when left out
 * @param {number} [scale] size multiplier; 1 when left out
 */
export function fx(id, x, y, dir, scale) {
  FX_OPTIONS.dir = dir === undefined ? 0 : dir;
  FX_OPTIONS.scale = scale === undefined ? 1 : scale;
  Particles.emit(id, x, y, FX_OPTIONS);
}

// Elites: a glow in the region's accent behind them (layer 9), and drifting motes.
/**
 * Draws an elite's glow, breathing slightly; nothing for a plain enemy. Called from a drawGlow hook.
 * @param {CanvasRenderingContext2D} ctx the glow layer's context
 * @param {import('../entities.js').Entity} enemy the enemy
 * @param {string} color the glow color
 */
export function drawEliteGlow(ctx, enemy, color) {
  if (!enemy.elite) return;
  const radius = enemy.r * 3.2 * (1 + Math.sin(Renderer.time * 3 + enemy.id) * 0.06);
  Paint.glow(ctx, enemy.rx, enemy.ry - enemy.z, radius, color, 0.55);
}
/**
 * Drifts aura motes off an elite, one every 0.18 s; nothing for a plain enemy. Call it from the update.
 * @param {import('../entities.js').Entity<{ _aura?: number }>} enemy the enemy; keeps its timer in enemy.data._aura
 * @param {number} dt step length in seconds
 */
export function eliteTick(enemy, dt) {
  if (!enemy.elite) return;
  if (!enemy.data._aura) enemy.data._aura = 0;
  enemy.data._aura -= dt;
  if (enemy.data._aura <= 0) {
    enemy.data._aura = 0.18;
    Particles.emit('elite_aura', enemy.x + (Rng.fx.next() - 0.5) * enemy.r, enemy.y - enemy.r * 0.5);
  }
}

// The enemies' own effect presets (ARCHITECTURE 3.8: prefixed `en_`). Region colors only.
defineFx('en_seed_pop', {
  count: [5, 7],
  speed: [40, 120],
  life: [0.2, 0.4],
  size: [2, 3.5],
  sizeEnd: 0,
  color: [THORNWOOD.detail, THORNWOOD.light],
  drag: 4,
  shape: 'dot',
});
defineFx('en_crash', {
  count: [8, 12],
  speed: [60, 180],
  life: [0.3, 0.55],
  size: [2.5, 4.5],
  sizeEnd: 0,
  color: [THORNWOOD.light, THORNWOOD.midtone, Palette.ui.parchment],
  spin: 6,
  gravity: 220,
  shape: 'leaf',
});
defineFx('en_wisp_burst', {
  count: [18, 24],
  speed: [60, 220],
  life: [0.35, 0.7],
  size: [5, 10],
  sizeEnd: 0,
  color: [GLOAM, HOLLOW.alternate, Paint.mix(HOLLOW.alternate, HOLLOW.accent, 0.4)],
  alpha: 0.85,
  drag: 3,
  shape: 'smoke',
});
defineFx('en_shard_chip', {
  count: [5, 8],
  speed: [80, 200],
  life: [0.2, 0.4],
  size: [2, 4],
  sizeEnd: 0,
  color: [GLIMMERDEEP.detail, GLIMMERDEEP.light],
  spin: 8,
  shape: 'shard',
  add: true,
});
defineFx('en_slag', {
  count: [10, 14],
  speed: [60, 200],
  life: [0.3, 0.6],
  size: [2.5, 5],
  sizeEnd: 0.2,
  color: [CINDERFORGE.accent, CINDERFORGE.light, CINDERFORGE.midtone],
  gravity: 300,
  shape: 'dot',
  add: true,
});
defineFx('en_gloam_fade', {
  count: [10, 14],
  speed: [20, 80],
  life: [0.3, 0.6],
  size: [6, 11],
  sizeEnd: 1.4,
  color: [GLOAM, HOLLOW.alternate],
  alpha: 0.75,
  drag: 3,
  shape: 'smoke',
});
defineFx('en_gloam_trail', {
  count: [1, 1],
  speed: [5, 20],
  life: [0.3, 0.5],
  size: [3, 6],
  sizeEnd: 1.3,
  color: [GLOAM, HOLLOW.alternate],
  alpha: 0.6,
  drag: 3,
  shape: 'smoke',
});
defineFx('en_frost_patch', {
  count: [3, 5],
  speed: [10, 40],
  life: [0.4, 0.8],
  size: [2, 4],
  sizeEnd: 0,
  color: [GLIMMERDEEP.detail, GLIMMERDEEP.light],
  alpha: 0.8,
  drag: 3,
  shape: 'shard',
});
// Deaths that fit the kind. The kernel adds death_dissolve to every one.
defineFx('en_husk', {
  count: [7, 9],
  speed: [70, 190],
  life: [0.35, 0.6],
  size: [3, 5.5],
  sizeEnd: 0.4,
  color: [
    Paint.mix(THORNWOOD.light, Palette.ui.parchment, 0.6),
    Paint.mix(THORNWOOD.detail, THORNWOOD.light, 0.55),
    THORNWOOD.light,
  ],
  spin: 9,
  gravity: 260,
  drag: 1.5,
  shape: 'shard',
});
defineFx('en_petal', {
  count: [7, 9],
  speed: [30, 110],
  life: [0.6, 1.1],
  size: [4, 6.5],
  sizeEnd: 0.6,
  color: [
    Paint.mix(THORNWOOD.light, Palette.ui.parchment, 0.62),
    Paint.mix(THORNWOOD.light, Palette.ui.parchment, 0.3),
  ],
  spin: 5,
  gravity: 70,
  drag: 2.5,
  shape: 'leaf',
});
defineFx('en_bone', {
  count: [5, 7],
  speed: [60, 170],
  angle: -Math.PI / 2,
  spread: 2.6,
  life: [0.45, 0.8],
  size: [3, 5.5],
  sizeEnd: 0.5,
  color: [Paint.mix(HOLLOW.light, Palette.ui.parchment, 0.62), Paint.mix(HOLLOW.light, HOLLOW.alternate, 0.3)],
  spin: 10,
  gravity: 420,
  drag: 0.8,
  shape: 'shard',
});
defineFx('en_fur', {
  count: [8, 11],
  speed: [30, 120],
  life: [0.4, 0.8],
  size: [4.5, 8],
  sizeEnd: 0.6,
  color: [
    Paint.mix(GLIMMERDEEP.light, GLIMMERDEEP.alternate, 0.42),
    Paint.mix(GLIMMERDEEP.detail, GLIMMERDEEP.light, 0.45),
  ],
  alpha: 0.9,
  gravity: 60,
  drag: 3,
  shape: 'mote',
});
defineFx('en_cloth', {
  count: [6, 8],
  speed: [30, 110],
  life: [0.6, 1.1],
  size: [4, 7],
  sizeEnd: 0.6,
  color: [
    Paint.mix(GLIMMERDEEP.light, GLIMMERDEEP.midtone, 0.25),
    Paint.mix(GLIMMERDEEP.alternate, GLIMMERDEEP.light, 0.3),
  ],
  spin: 5,
  gravity: 80,
  drag: 2.5,
  shape: 'leaf',
});
defineFx('en_ash', {
  count: [9, 12],
  speed: [20, 90],
  life: [0.5, 0.9],
  size: [6, 11],
  sizeEnd: 1.5,
  color: [
    Paint.mix(Paint.mix(CINDERFORGE.light, Palette.ui.parchment, 0.6), CINDERFORGE.dark, 0.2),
    Paint.darken(CINDERFORGE.base, 0.3),
  ],
  alpha: 0.7,
  gravity: -30,
  drag: 3,
  shape: 'smoke',
});
defineFx('en_rubble', {
  count: [9, 12],
  speed: [80, 220],
  angle: -Math.PI / 2,
  spread: 2.8,
  life: [0.5, 0.9],
  size: [5, 9],
  sizeEnd: 0.6,
  color: [
    Paint.mix(Paint.mix(CINDERFORGE.alternate, CINDERFORGE.light, 0.6), Palette.ui.parchment, 0.3),
    Paint.darken(CINDERFORGE.base, 0.1),
  ],
  spin: 7,
  gravity: 520,
  drag: 0.6,
  shape: 'shard',
});
