// The standard effect presets. ARCHITECTURE 3.8: every id of the list there, so any module can
// emit them. A spec is a module-level constant; the kernel reads it, nothing here runs per frame.
//
// Color rules (ARCHITECTURE 7.4): the hero's golds (Palette.hero) appear only on the hero's own light: shots and
// their impacts, the muzzle, Kindle fire, lit braziers, the dash, the class skills, level-up.
// Everything else takes its color from what it is made of: dust and smoke from parchment and ink,
// frost and water from Glimmerdeep, lava from Cinderforge, gloam from the Hollow. Presets that stand
// for "a thing of some color" (pickup_res, node_break, plate_click, rune_glow) have a neutral
// default: pass options.color (Palette.resource(id), Palette.group(name).color).
// A preset that is emitted every few frames (trails, flames, auras) carries no `light`: the light
// pool is small, so the thing that emits it should hold one light of its own.
import { defineFx } from '../../core/registry.js';
import { Paint } from '../paint.js';
import { Palette } from '../palette.js';

const lighten = Paint.lighten,
  darken = Paint.darken,
  mix = Paint.mix;
const hero = Palette.hero,
  uiPalette = Palette.ui;
const glimmerdeep = Palette.region('glimmerdeep'),
  cinderforge = Palette.region('cinderforge'),
  hollow = Palette.region('hollow'),
  hearthglade = Palette.region('hearthglade');
const UPWARD = -Math.PI / 2;
const FIRE = [hero.gold, hero.ember, hero.flame];
const PALE = lighten(uiPalette.parchment, 0.55);
const DUST = [
  lighten(mix(uiPalette.parchment, uiPalette.dim, 0.3), 0.15),
  mix(uiPalette.parchmentDark, uiPalette.dim, 0.3),
];
const SMOKE = [mix(uiPalette.dim, uiPalette.ink, 0.4), mix(uiPalette.dim, uiPalette.ink, 0.65)];
const ICE = [lighten(glimmerdeep.detail, 0.5), glimmerdeep.detail],
  WATER = [glimmerdeep.light, lighten(glimmerdeep.light, 0.4), glimmerdeep.detail];
const LAVA = [cinderforge.accent, lighten(mix(cinderforge.accent, cinderforge.detail, 0.6), 0.3)];
const GLOAM = [hollow.accent, lighten(hollow.accent, 0.35), hollow.alternate];
const HURT = [uiPalette.danger, lighten(uiPalette.danger, 0.35)];
const HEAL = [lighten(uiPalette.good, 0.45), lighten(uiPalette.good, 0.7)];
const GLIM = [Palette.resource('glim'), lighten(Palette.resource('glim'), 0.5)];
const BRASS = [uiPalette.brassLight, lighten(uiPalette.brassLight, 0.45)];
const WIND = [glimmerdeep.accent, lighten(glimmerdeep.detail, 0.5)];
// Bodies. Additive light burns to white on a pale floor and is lost there, so the effects of every
// second of play (shots, hits, the dash, pickups) are painted, not added: opaque shapes in three
// tones, a deep one that reads on pale ground, the saturated local color, and a bright one that
// reads in the dark. Their glow is the `light` flash of the preset (the kernel blooms it on the
// additive layer) and the glow the shot itself draws.
const CHARRED = darken(hero.ember, 0.5); // the hero's fire, burnt: the deep tone
const FIRE_BODY = [hero.ember, hero.ember, hero.gold, hero.flame, CHARRED];
const STONE = lighten(Palette.look.cloak[6], 0.35),
  STONE_SHADOW = darken(Palette.look.cloak[6], 0.3);
const GRIT = mix(uiPalette.dim, uiPalette.ink, 0.35);
const HURT_BODY = [uiPalette.danger, uiPalette.danger, lighten(uiPalette.danger, 0.4), darken(uiPalette.danger, 0.45)];
const GLOAM_BODY = [darken(hollow.alternate, 0.5), hollow.alternate, hollow.accent, lighten(hollow.accent, 0.35)];

// ---- shots and hits ----
defineFx('hit_spark', {
  count: [8, 11],
  speed: [120, 290],
  life: [0.14, 0.3],
  size: [6.5, 11],
  sizeEnd: 0,
  color: FIRE_BODY,
  drag: 5,
  shape: 'spark',
  light: { r: 72, color: hero.gold, i: 0.8 },
  also: 'hit_spark_core',
});
defineFx('hit_crit', {
  count: [13, 17],
  speed: [150, 360],
  life: [0.2, 0.42],
  size: [5.5, 9.5],
  sizeEnd: 0,
  color: FIRE_BODY,
  drag: 4,
  spin: 8,
  shape: 'star',
  light: { r: 110, color: hero.gold, i: 1 },
  also: 'hit_crit_core',
});
defineFx('hit_block', {
  count: [9, 12],
  speed: [130, 300],
  life: [0.18, 0.32],
  size: [7, 12],
  sizeEnd: 0,
  color: [PALE, PALE, uiPalette.brassLight, STONE_SHADOW, STONE_SHADOW],
  drag: 5,
  shape: 'spark',
  light: { r: 64, color: PALE, i: 0.6 },
  also: 'hit_block_core',
});
defineFx('muzzle', {
  count: [5, 7],
  speed: [40, 200],
  spread: 0.8,
  life: [0.09, 0.17],
  size: [9, 16],
  sizeEnd: 0.2,
  color: FIRE_BODY,
  spin: 12,
  shape: 'star',
  light: { r: 96, color: hero.gold, i: 1 },
  also: 'muzzle_core',
});
defineFx('shot_trail_ember', {
  count: [2, 3],
  speed: [4, 38],
  spread: 1.3,
  life: [0.26, 0.46],
  size: [4.2, 7.4],
  sizeEnd: 0,
  color: [hero.ember, hero.ember, hero.gold, CHARRED, CHARRED],
  gravity: -46,
  drag: 2,
  shape: 'dot',
  also: 'shot_trail_ember_core',
});
defineFx('shot_trail_arrow', {
  count: [1, 2],
  speed: [0, 10],
  spread: 0.06,
  life: [0.24, 0.4],
  size: [9.5, 13.5],
  sizeEnd: 0.3,
  color: [hero.gold, hero.gold, hero.flame, hero.flame, CHARRED],
  shape: 'leaf',
  also: 'shot_trail_arrow_core',
});
defineFx('shot_trail_shard', {
  count: [1, 2],
  speed: [10, 50],
  spread: 1.6,
  life: [0.22, 0.4],
  size: [5.5, 9],
  sizeEnd: 0.2,
  color: [STONE, STONE_SHADOW, STONE_SHADOW, hero.gold, hero.gold, hero.gold, hero.ember],
  spin: 9,
  gravity: 190,
  shape: 'shard',
  also: 'shot_trail_shard_core',
});
defineFx('wall_puff', {
  count: [5, 7],
  speed: [30, 90],
  spread: Math.PI,
  life: [0.2, 0.4],
  size: [7, 12.5],
  sizeEnd: 1.7,
  color: [DUST[0], DUST[1], GRIT],
  alpha: 0.8,
  drag: 4,
  shape: 'smoke',
  also: 'wall_puff_core',
});
defineFx('beam_hit', {
  count: [2, 3],
  speed: [60, 170],
  life: [0.14, 0.26],
  size: [7.5, 12],
  sizeEnd: 0,
  color: [PALE, glimmerdeep.accent, darken(glimmerdeep.accent, 0.5)],
  shape: 'spark',
  also: 'beam_hit_core',
});
defineFx('reflect', {
  count: [9, 12],
  speed: [150, 320],
  spread: 1.2,
  life: [0.18, 0.32],
  size: [7, 12],
  sizeEnd: 0,
  color: [hero.gold, hero.flame, hero.ember, CHARRED],
  shape: 'spark',
  light: { r: 72, color: hero.gold, i: 0.8 },
  also: 'reflect_core',
});
defineFx('mirror_glint', {
  count: [3, 4],
  speed: [0, 20],
  life: [0.18, 0.3],
  size: [3, 6],
  sizeEnd: 0,
  color: [PALE, glimmerdeep.detail],
  spin: 3,
  shape: 'star',
  add: true,
});
defineFx('tele_flash', {
  count: [7, 9],
  speed: [60, 160],
  life: [0.18, 0.34],
  size: [4, 6.5],
  sizeEnd: 0,
  color: HURT,
  shape: 'spark',
  add: true,
});

// ---- the hero ----
defineFx('dust_step', {
  count: [1, 2],
  speed: [8, 24],
  angle: UPWARD,
  spread: 1.6,
  life: [0.25, 0.45],
  size: [4.4, 7.7],
  sizeEnd: 1.8,
  color: DUST,
  alpha: 0.5,
  drag: 3,
  shape: 'smoke',
});
defineFx('dust_land', {
  count: [6, 9],
  speed: [40, 110],
  life: [0.3, 0.5],
  size: [6.6, 12.1],
  sizeEnd: 1.8,
  color: DUST,
  alpha: 0.65,
  drag: 5,
  shape: 'smoke',
});
defineFx('dash_trail', {
  count: [4, 5],
  speed: [12, 54],
  angle: UPWARD,
  spread: 2.4,
  life: [0.26, 0.46],
  size: [5.5, 10],
  sizeEnd: 0,
  color: FIRE_BODY,
  gravity: -70,
  shape: 'flame',
  also: 'dash_trail_core',
});
defineFx('ember_trail', {
  count: [2, 3],
  speed: [8, 30],
  angle: UPWARD,
  spread: 2.2,
  life: [0.4, 0.8],
  size: [3, 5],
  sizeEnd: 0,
  color: [hero.ember, hero.gold],
  gravity: -30,
  shape: 'flame',
  add: true,
});
defineFx('blink_out', {
  count: [12, 16],
  speed: [60, 200],
  life: [0.2, 0.4],
  size: [3, 5],
  sizeEnd: 0,
  color: WIND,
  drag: 4,
  shape: 'spark',
  add: true,
  light: { r: 70, color: glimmerdeep.accent, i: 0.7 },
});
defineFx('blink_in', {
  count: [2, 3],
  speed: [0, 6],
  life: [0.22, 0.36],
  size: [5, 8],
  sizeEnd: 3,
  color: WIND,
  shape: 'ring',
  add: true,
  light: { r: 70, color: glimmerdeep.accent, i: 0.7 },
});
defineFx('hurt', {
  count: [9, 12],
  speed: [90, 240],
  life: [0.22, 0.42],
  size: [4, 7],
  sizeEnd: 0,
  color: HURT_BODY,
  spin: 7,
  gravity: 200,
  drag: 2,
  shape: 'shard',
  also: 'hurt_core',
});
defineFx('heal', {
  count: [8, 10],
  speed: [15, 50],
  angle: UPWARD,
  spread: 2,
  life: [0.5, 0.9],
  size: [2.5, 4],
  sizeEnd: 0,
  color: HEAL,
  spin: 2,
  gravity: -70,
  shape: 'star',
  add: true,
  light: { r: 60, color: HEAL[0], i: 0.5 },
});
defineFx('levelup', {
  count: [26, 34],
  speed: [60, 260],
  life: [0.6, 1.1],
  size: [3, 6],
  sizeEnd: 0,
  color: FIRE,
  spin: 5,
  drag: 2.2,
  gravity: -40,
  shape: 'star',
  add: true,
  unscaled: true,
  light: { r: 160, color: hero.gold, i: 1 },
});
defineFx('nova', {
  count: [36, 44],
  speed: [220, 420],
  life: [0.25, 0.45],
  size: [4, 8],
  sizeEnd: 0,
  color: FIRE,
  drag: 3,
  shape: 'spark',
  add: true,
  light: { r: 200, color: hero.gold, i: 1 },
});
defineFx('shield_block', {
  count: [6, 9],
  speed: [80, 200],
  life: [0.15, 0.3],
  size: [3, 5],
  sizeEnd: 0,
  color: [hero.gold, PALE],
  spin: 6,
  shape: 'shard',
  add: true,
  light: { r: 60, color: hero.gold, i: 0.6 },
});

// ---- enemies and bosses ----
defineFx('death_dissolve', {
  count: [18, 24],
  speed: [20, 110],
  life: [0.4, 0.8],
  size: [6, 12],
  sizeEnd: 0,
  color: GLOAM_BODY,
  alpha: 0.95,
  drag: 2,
  gravity: -60,
  shape: 'mote',
  light: { r: 80, color: hollow.accent, i: 0.5 },
  also: 'death_dissolve_core',
});
defineFx('elite_aura', {
  count: [1, 2],
  speed: [10, 30],
  angle: UPWARD,
  spread: 1.2,
  life: [0.5, 0.9],
  size: [3.2, 5.6],
  sizeEnd: 0,
  color: GLOAM,
  gravity: -30,
  shape: 'mote',
  add: true,
});
defineFx('spawn_in', {
  count: [12, 16],
  speed: [30, 120],
  life: [0.3, 0.55],
  size: [4.8, 9.6],
  sizeEnd: 0,
  color: GLOAM,
  drag: 3,
  shape: 'mote',
  add: true,
  light: { r: 70, color: hollow.accent, i: 0.5 },
});
defineFx('gloam_wisp', {
  count: [1, 2],
  speed: [6, 20],
  life: [1, 1.8],
  size: [4.8, 9.6],
  sizeEnd: 0,
  color: GLOAM,
  alpha: 0.6,
  gravity: -10,
  shape: 'mote',
  add: true,
});
defineFx('boss_charge', {
  count: [3, 5],
  speed: [20, 60],
  life: [0.4, 0.7],
  size: [4.8, 9.6],
  sizeEnd: 0,
  color: [lighten(uiPalette.danger, 0.3), hollow.accent],
  shape: 'mote',
  add: true,
});
defineFx('boss_slam', {
  count: [22, 28],
  speed: [80, 260],
  life: [0.4, 0.75],
  size: [11, 22],
  sizeEnd: 2,
  color: [DUST[1], SMOKE[0]],
  alpha: 0.7,
  drag: 4,
  shape: 'smoke',
});
defineFx('boss_death', {
  count: [34, 42],
  speed: [40, 300],
  life: [0.7, 1.4],
  size: [4, 9],
  sizeEnd: 0,
  color: [hollow.accent, lighten(hollow.accent, 0.4), PALE],
  spin: 3,
  drag: 1.8,
  gravity: -30,
  shape: 'star',
  add: true,
  unscaled: true,
  light: { r: 220, color: lighten(hollow.accent, 0.3), i: 1 },
});

// ---- pickups ----
defineFx('pickup_glim', {
  count: [5, 7],
  speed: [40, 110],
  life: [0.22, 0.42],
  size: [3.6, 6.2],
  sizeEnd: 0,
  color: [GLIM[0], GLIM[1], darken(GLIM[0], 0.6)],
  spin: 6,
  shape: 'star',
  also: 'pickup_glim_core',
});
defineFx('pickup_res', {
  count: [6, 8],
  speed: [50, 120],
  life: [0.24, 0.44],
  size: [3.8, 6.2],
  sizeEnd: 0,
  color: [PALE, uiPalette.brassLight, uiPalette.brass],
  spin: 7,
  shape: 'shard',
  also: 'pickup_res_core',
});
defineFx('pickup_health', {
  count: [6, 8],
  speed: [24, 80],
  life: [0.3, 0.55],
  size: [3, 5.4],
  sizeEnd: 0,
  color: [
    uiPalette.danger,
    lighten(uiPalette.danger, 0.3),
    lighten(uiPalette.danger, 0.6),
    darken(uiPalette.danger, 0.4),
  ],
  gravity: -60,
  shape: 'dot',
  also: 'pickup_health_core',
});
defineFx('chest_open', {
  count: [14, 18],
  speed: [40, 170],
  angle: UPWARD,
  spread: 1.8,
  life: [0.5, 0.9],
  size: [2.5, 5],
  sizeEnd: 0,
  color: [GLIM[0], BRASS[0], BRASS[1]],
  spin: 4,
  gravity: 60,
  drag: 1.5,
  shape: 'star',
  add: true,
  light: { r: 90, color: uiPalette.brassLight, i: 0.7 },
});

// ---- fire ----
defineFx('flame', {
  count: [1, 2],
  speed: [14, 34],
  angle: UPWARD,
  spread: 0.5,
  life: [0.3, 0.55],
  size: [4, 7],
  sizeEnd: 0.1,
  color: FIRE,
  gravity: -50,
  shape: 'flame',
  add: true,
});
defineFx('flame_burst', {
  count: [12, 16],
  speed: [50, 160],
  angle: UPWARD,
  spread: 2.4,
  life: [0.3, 0.55],
  size: [5, 9],
  sizeEnd: 0,
  color: FIRE,
  gravity: -90,
  drag: 2,
  shape: 'flame',
  add: true,
  light: { r: 110, color: hero.gold, i: 0.9 },
});
defineFx('kindle_ignite', {
  count: [14, 18],
  speed: [60, 200],
  life: [0.3, 0.6],
  size: [3, 5.5],
  sizeEnd: 0,
  color: FIRE,
  drag: 3.5,
  gravity: -60,
  shape: 'spark',
  add: true,
  light: { r: 120, color: hero.gold, i: 1 },
});
defineFx('bramble_burn', {
  count: [6, 9],
  speed: [20, 80],
  angle: UPWARD,
  spread: 2.2,
  life: [0.4, 0.8],
  size: [3, 6],
  sizeEnd: 0,
  color: [hero.ember, hero.gold, darken(hero.ember, 0.3)],
  gravity: -80,
  shape: 'flame',
  add: true,
  light: { r: 70, color: hero.ember, i: 0.6 },
});
defineFx('smoke', {
  count: [2, 3],
  speed: [10, 30],
  angle: UPWARD,
  spread: 0.9,
  life: [0.8, 1.4],
  size: [8.8, 15.4],
  sizeEnd: 2.4,
  color: SMOKE,
  alpha: 0.45,
  gravity: -18,
  drag: 0.6,
  shape: 'smoke',
});

// ---- the world ----
defineFx('pot_break', {
  count: [8, 11],
  speed: [70, 200],
  life: [0.35, 0.6],
  size: [3, 6],
  sizeEnd: 0.6,
  color: [hearthglade.detail, darken(hearthglade.detail, 0.25), hearthglade.midtone],
  alphaEnd: 0.6,
  spin: 9,
  gravity: 420,
  drag: 1.5,
  shape: 'shard',
});
defineFx('node_break', {
  count: [9, 12],
  speed: [80, 220],
  life: [0.35, 0.65],
  size: [3, 6],
  sizeEnd: 0.5,
  color: [PALE, lighten(Palette.look.cloak[6], 0.35)],
  alphaEnd: 0.6,
  spin: 9,
  gravity: 380,
  drag: 1.5,
  shape: 'shard',
});
defineFx('frost_puff', {
  count: [8, 11],
  speed: [30, 110],
  life: [0.3, 0.6],
  size: [6.6, 13.2],
  sizeEnd: 1.5,
  color: ICE,
  alpha: 0.7,
  drag: 4,
  shape: 'smoke',
});
defineFx('ice_slide', {
  count: [1, 2],
  speed: [20, 60],
  spread: 1.2,
  life: [0.2, 0.4],
  size: [1.6, 2.8],
  sizeEnd: 0,
  color: [ICE[0], PALE],
  alpha: 0.8,
  spin: 5,
  shape: 'shard',
  add: true,
});
defineFx('splash_water', {
  count: [8, 12],
  speed: [60, 170],
  angle: UPWARD,
  spread: 2,
  life: [0.3, 0.55],
  size: [2, 4],
  sizeEnd: 0.3,
  color: WATER,
  alpha: 0.85,
  gravity: 420,
  drag: 1,
  shape: 'dot',
});
defineFx('splash_lava', {
  count: [8, 12],
  speed: [70, 190],
  angle: UPWARD,
  spread: 2,
  life: [0.35, 0.6],
  size: [2.5, 4.5],
  sizeEnd: 0.2,
  color: LAVA,
  gravity: 380,
  shape: 'dot',
  add: true,
  light: { r: 80, color: cinderforge.accent, i: 0.7 },
});
defineFx('block_dust', {
  count: [3, 5],
  speed: [20, 60],
  spread: Math.PI,
  life: [0.3, 0.5],
  size: [6.6, 11],
  sizeEnd: 1.7,
  color: DUST,
  alpha: 0.5,
  drag: 4,
  shape: 'smoke',
});
defineFx('plate_click', {
  count: [7, 9],
  speed: [40, 110],
  life: [0.24, 0.4],
  size: [4, 7.5],
  sizeEnd: 0,
  color: [PALE, uiPalette.brassLight],
  drag: 5,
  spin: 6,
  shape: 'star',
  add: true,
  light: { r: 44, color: PALE, i: 0.5 },
});
defineFx('rune_glow', {
  count: [6, 8],
  speed: [10, 40],
  angle: UPWARD,
  spread: 2.6,
  life: [0.5, 0.9],
  size: [3.2, 5.6],
  sizeEnd: 0,
  color: [hollow.detail, lighten(hollow.detail, 0.4)],
  gravity: -40,
  shape: 'mote',
  add: true,
});
defineFx('switch_spark', {
  count: [9, 12],
  speed: [90, 220],
  angle: UPWARD,
  spread: 2.4,
  life: [0.22, 0.4],
  size: [5, 9],
  sizeEnd: 0,
  color: [uiPalette.brassLight, PALE],
  gravity: 200,
  shape: 'spark',
  add: true,
  light: { r: 50, color: uiPalette.brassLight, i: 0.6 },
});
defineFx('gate_dust', {
  count: [8, 11],
  speed: [20, 70],
  life: [0.4, 0.7],
  size: [6.6, 13.2],
  sizeEnd: 1.8,
  color: DUST,
  alpha: 0.55,
  gravity: 40,
  drag: 3,
  shape: 'smoke',
});
defineFx('waystone_rise', {
  count: [12, 16],
  speed: [20, 70],
  angle: UPWARD,
  spread: 1.4,
  life: [0.7, 1.2],
  size: [3.2, 6.4],
  sizeEnd: 0,
  color: [lighten(hollow.detail, 0.35), glimmerdeep.detail],
  gravity: -60,
  shape: 'mote',
  add: true,
  light: { r: 120, color: lighten(hollow.detail, 0.35), i: 0.8 },
});
defineFx('moth_flutter', {
  count: [3, 5],
  speed: [10, 40],
  life: [0.5, 0.9],
  size: [2.6, 4.2],
  sizeEnd: 0,
  color: GLIM,
  gravity: -20,
  shape: 'mote',
  add: true,
});

// Cores (third round). A painted body sits under the darkness, so away from a light it dims. Each of
// the sixteen names a small additive core (`also:`, ARCHITECTURE 3.8): it is drawn over the darkness
// and shows in a black room. Kept few, small, short-lived, in the saturated color (never the pale
// flame tone) and under full alpha, so on ice or brick it only warms the middle of the body and
// nothing burns to white. A trail's core is one particle a tick with a shorter life than its body.
const CORE = [hero.gold, hero.ember, hero.ember];
defineFx('muzzle_core', {
  count: 2,
  speed: [30, 150],
  spread: 0.8,
  life: [0.07, 0.13],
  size: [5.5, 8.5],
  sizeEnd: 0.2,
  color: CORE,
  alpha: 0.7,
  spin: 12,
  shape: 'star',
  add: true,
});
defineFx('shot_trail_ember_core', {
  count: 1,
  speed: [2, 22],
  spread: 1.3,
  life: [0.16, 0.28],
  size: [2.6, 4],
  sizeEnd: 0,
  color: CORE,
  alpha: 0.65,
  gravity: -46,
  drag: 2,
  shape: 'dot',
  add: true,
});
defineFx('shot_trail_arrow_core', {
  count: 1,
  speed: [0, 8],
  spread: 0.06,
  life: [0.12, 0.2],
  size: [5, 7.5],
  sizeEnd: 0.3,
  color: [hero.gold, hero.gold, hero.ember],
  alpha: 0.6,
  shape: 'leaf',
  add: true,
});
defineFx('shot_trail_shard_core', {
  count: 1,
  speed: [10, 46],
  spread: 1.6,
  life: [0.17, 0.22],
  size: [4.6, 7],
  sizeEnd: 0.45,
  color: [hero.gold, hero.gold, hero.ember],
  alpha: 0.9,
  spin: 9,
  gravity: 190,
  shape: 'shard',
  add: true,
});
defineFx('hit_spark_core', {
  count: [3, 4],
  speed: [120, 280],
  life: [0.1, 0.2],
  size: [4, 6.5],
  sizeEnd: 0,
  color: CORE,
  alpha: 0.7,
  drag: 5,
  shape: 'spark',
  add: true,
});
defineFx('hit_crit_core', {
  count: [4, 5],
  speed: [150, 340],
  life: [0.14, 0.3],
  size: [3.4, 5.6],
  sizeEnd: 0,
  color: CORE,
  alpha: 0.75,
  drag: 4,
  spin: 8,
  shape: 'star',
  add: true,
});
defineFx('hit_block_core', {
  count: [3, 4],
  speed: [130, 290],
  life: [0.12, 0.22],
  size: [4, 7],
  sizeEnd: 0,
  color: [uiPalette.brassLight, uiPalette.brass, STONE],
  alpha: 0.65,
  drag: 5,
  shape: 'spark',
  add: true,
});
defineFx('hurt_core', {
  count: [3, 4],
  speed: [90, 230],
  life: [0.16, 0.3],
  size: [2.6, 4.4],
  sizeEnd: 0,
  color: [uiPalette.danger, lighten(uiPalette.danger, 0.2)],
  alpha: 0.75,
  spin: 7,
  gravity: 200,
  drag: 2,
  shape: 'shard',
  add: true,
});
defineFx('dash_trail_core', {
  count: [1, 2],
  speed: [12, 50],
  angle: UPWARD,
  spread: 2.4,
  life: [0.16, 0.3],
  size: [2.8, 4.6],
  sizeEnd: 0,
  color: CORE,
  alpha: 0.55,
  gravity: -70,
  shape: 'flame',
  add: true,
});
defineFx('beam_hit_core', {
  count: 1,
  speed: [60, 160],
  life: [0.12, 0.22],
  size: [4.5, 7.5],
  sizeEnd: 0,
  color: glimmerdeep.accent,
  alpha: 0.6,
  shape: 'spark',
  add: true,
});
defineFx('reflect_core', {
  count: [3, 4],
  speed: [150, 310],
  spread: 1.2,
  life: [0.12, 0.22],
  size: [4, 7],
  sizeEnd: 0,
  color: CORE,
  alpha: 0.7,
  shape: 'spark',
  add: true,
});
// dust has no fire in it: its core is a pale puff, the color of the dust
defineFx('wall_puff_core', {
  count: [2, 3],
  speed: [30, 80],
  spread: Math.PI,
  life: [0.18, 0.34],
  size: [5.5, 9],
  sizeEnd: 1.6,
  color: [DUST[0], DUST[1]],
  alpha: 0.42,
  drag: 4,
  shape: 'smoke',
  add: true,
});
defineFx('death_dissolve_core', {
  count: [5, 7],
  speed: [20, 100],
  life: [0.3, 0.6],
  size: [4, 7.5],
  sizeEnd: 0,
  color: [hollow.accent, hollow.accent, lighten(hollow.accent, 0.25)],
  alpha: 0.7,
  drag: 2,
  gravity: -60,
  shape: 'mote',
  add: true,
});
defineFx('pickup_glim_core', {
  count: [2, 3],
  speed: [40, 100],
  life: [0.2, 0.36],
  size: [2.8, 4.6],
  sizeEnd: 0,
  color: GLIM[0],
  alpha: 0.8,
  spin: 6,
  shape: 'star',
  add: true,
});
defineFx('pickup_res_core', {
  count: [2, 3],
  speed: [50, 110],
  life: [0.2, 0.36],
  size: [3, 4.8],
  sizeEnd: 0,
  color: [uiPalette.brassLight, uiPalette.brass],
  alpha: 0.8,
  spin: 7,
  shape: 'shard',
  add: true,
});
defineFx('pickup_health_core', {
  count: [2, 3],
  speed: [24, 74],
  life: [0.24, 0.44],
  size: [2.4, 3.8],
  sizeEnd: 0,
  color: uiPalette.danger,
  alpha: 0.7,
  gravity: -60,
  shape: 'dot',
  add: true,
});
