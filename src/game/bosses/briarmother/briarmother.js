// The Briarmother. DESIGN 8, STORY 6.1: Orla Mossbeck's wall of briars with Orla in it, rooted at the center of
// tw_08. Vine-whip sweeps, seed volleys that sprout thornlings, roots that erupt in lines. Her bud is armored (it
// takes 15% of a hit) until it opens after a combo. Four bramble anchors (Boss.part) burn only with Kindle; all four
// burned stuns her open. Phase 2 at 50%: quicker, and radial thorn bursts. Freed, the briars flower and Orla goes as a
// shape of light.
import { TILE } from '../../../core/const.js';
import { defineBoss, defineFx, defineProjectile } from '../../../core/registry.js';
import { Rng } from '../../../core/rng.js';
import { Paint } from '../../../gfx/paint.js';
import { Particles } from '../../../gfx/particles.js';
import { Lights } from '../../../gfx/lights.js';
import { Camera } from '../../../gfx/camera.js';
import { Boss } from '../../boss.js';
import { Attack, hero, sfx, heroAngle, heroDistance, spawnAdd, kindled, watchDeath, bossEnd } from '../_common.js';
import { THORNWOOD, HEARTHGLADE, UI_PALETTE, ROOT, TAU, bossDrawHooks } from '../_draw.js';
import { ROSE, ROSE_LIGHT, WINE, THORN, BARK, BARK_LIGHT, drawDecal, drawBody, drawGlow, drawAnchor } from './_art.js';

/** @typedef {import('../_common.js').AttackSlot} AttackSlot */
/** @typedef {import('../../combat.js').HitInfo} HitInfo */
/** @typedef {import('../../projectiles.js').Projectile} Projectile */
/** @typedef {{ role: string, i: number, grow: number }} AnchorData an anchor's data (a part of the Briarmother) */
/**
 * The Briarmother's data (b.data), made in init. The art adds its own state as `art` on the first frame it is drawn.
 * @typedef {object} BriarData
 * @property {AttackSlot[]} atk the attack slots
 * @property {number} phase the phase
 * @property {string} state the move it is in
 * @property {number} t seconds in the move
 * @property {string} bud 'closed', 'open' and the states between
 * @property {string[] | null} queue the combo being played
 * @property {number} qi where it is in the combo
 * @property {number} [n] moves left in the combo; set when a combo starts
 * @property {(import('../../entities.js').Entity<AnchorData> | null)[]} anchors the four anchors; null once burned
 * @property {number} burned anchors burned
 * @property {number} regrow seconds until the anchors grow back
 * @property {string} pose the art's pose
 * @property {number} poseT seconds in the pose
 * @property {AttackSlot | null} whip the whip in progress
 * @property {number} close how far the bud has closed, 0 to 1
 * @property {number} dieAt when the death began; -1 before
 * @property {(() => void) | null} [offDeath] lets go of the death watch
 * @property {import('./_art.js').BriarArt} [art] the art's own state
 */

const ANCHORS = [6, 4, 21, 4, 6, 12, 21, 12]; // tile coords, LEVELS 5 / tw_08's header comment
const BAR_HP = 1300; // her one health bar, before the difficulty's scale
const ANCHOR_HP = 100; // an anchor's health against that bar; it scales with the bar
/** @type {Readonly<Record<string, number>>} */
const MULTIPLIER = { closed: 0.15, open: 1, stunned: 1 }; // damage taken by bud state (DESIGN 8, LEVELS 5.2)
const TIMES = { open: 1.8, stun: 4.5, regrow: 4, gap: 0.45, idle1: 1.6, idle2: 1.1 };
const DAMAGE = { whip: 14, seed: 12, roots: 16, thorn: 10, bristle: 12 };
const LIGHT = { r: 230, color: THORNWOOD.accent, i: 0.7, flicker: 0.1 };
const COMBO1 = ['whip', 'seeds', 'roots', 'whip', 'roots', 'seeds'];
const COMBO2 = ['burst', 'whip', 'roots', 'seeds', 'burst', 'roots', 'whip', 'seeds'];

/**
 * How long her warnings last, as a share of phase 1's: shorter in phase 2.
 * @param {import('../../entities.js').Entity<BriarData>} boss the boss
 * @returns {number} the multiplier
 */
function warnK(boss) {
  return boss.data.phase > 1 ? 0.82 : 1;
}

/**
 * Makes one of the four anchors, a part with its own health, and keeps it in boss.data.anchors.
 * @param {import('../../entities.js').Entity<BriarData>} boss the boss
 * @param {number} index which anchor, 0 to 3
 * @returns {import('../../entities.js').Entity<AnchorData> | null} the anchor, or null when the entity list is full
 */
function makeAnchor(boss, index) {
  const x = (ANCHORS[index * 2] + 0.5) * TILE,
    y = (ANCHORS[index * 2 + 1] + 0.5) * TILE;
  const hp = Math.round(ANCHOR_HP * (Boss.active ? Boss.active.bars[0] / BAR_HP : 1));
  /** @type {AnchorData} */
  const data = { role: 'anchor', i: index, grow: 0 };
  const anchor = Boss.part(boss, x, y, 20, { data, hp, onHit: anchorHit, onBreak: anchorBurned, draw: drawAnchor });
  if (anchor) {
    anchor.shadow = 16;
    anchor.sortBias = 4;
  }
  boss.data.anchors[index] = anchor;
  return anchor;
}
/**
 * An anchor's onHit: only fire burns a bramble anchor (Kindle shots and their burn). Anything else glances off.
 * @param {import('../../entities.js').Entity<AnchorData>} anchor the anchor
 * @param {HitInfo} info the hit
 * @returns {number} 1 for fire, else 0
 */
function anchorHit(anchor, info) {
  return kindled(info) ? 1 : 0;
}
/**
 * Whether a value is the Briarmother, so its data is hers.
 * @param {unknown} value an entity, or anything else
 * @returns {value is import('../../entities.js').Entity<BriarData>} true for the Briarmother
 */
function isBriar(value) {
  return typeof value === 'object' && value !== null && 'kind' in value && value.kind === 'briarmother';
}
/**
 * An anchor's onBreak: it burned. All four burned stuns her open.
 * @param {import('../../entities.js').Entity<AnchorData>} anchor the anchor
 */
function anchorBurned(anchor) {
  const owner = anchor.owner;
  // An anchor's owner is always the Briarmother (Boss.part sets it; makeAnchor is only called with her).
  if (!isBriar(owner) || !owner.data) return;
  owner.data.anchors[anchor.data.i] = null;
  owner.data.burned++;
  Particles.emit('bramble_burn', anchor.x, anchor.y);
  Particles.emit('bm_ash', anchor.x, anchor.y);
  sfx('bramble_burn', anchor.x, anchor.y);
  if (owner.data.burned >= 4) stunOpen(owner);
}
/**
 * Stuns her with the bud open, for the stagger window; the anchors grow back after it.
 * @param {import('../../entities.js').Entity<BriarData>} boss the boss
 */
function stunOpen(boss) {
  const data = boss.data;
  Attack.cancelAll(boss);
  data.state = 'stunned';
  data.bud = 'stunned';
  data.regrow = TIMES.regrow;
  data.queue = null;
  sfx('bm_open', boss.x, boss.y);
  sfx('boss_stagger', boss.x, boss.y);
  Camera.shake(0.5);
  Particles.emit('bm_petals', boss.x, boss.y);
  Boss.stagger(boss, TIMES.stun);
}

/**
 * Starts one move of a combo.
 * @param {import('../../entities.js').Entity<BriarData>} boss the boss
 * @param {string} name the move: 'whip', 'seeds', 'roots' or 'burst'
 * @returns {number} seconds until the next move may start; 0 for an unknown name or no hero
 */
function startAttack(boss, name) {
  const data = boss.data,
    heroEntity = hero(),
    warn = warnK(boss);
  if (!heroEntity) return 0;
  const angle = heroAngle(boss);
  data.pose = name;
  data.poseT = 0;
  if (name === 'whip') {
    const dir = Rng.game.chance(0.5) ? 1 : -1;
    const slot = Attack.sweep(
      boss,
      'whip',
      boss.x,
      boss.y,
      angle - 0.8 * dir,
      angle + 0.8 * dir,
      300,
      0.22,
      0.9 * warn,
      0.45,
      DAMAGE.whip,
    );
    if (slot) {
      slot.kb = 260;
      data.whip = slot;
    }
    return 0.9 * warn + 0.45;
  }
  if (name === 'seeds') {
    const time = Math.max(0.75, 1.0 * warn);
    for (let i = -1; i <= 1; i++) {
      const offsetX = i === 0 ? 0 : Math.cos(angle + Math.PI / 2) * 95 * i,
        offsetY = i === 0 ? 0 : Math.sin(angle + Math.PI / 2) * 95 * i;
      Attack.arc(
        boss,
        boss.x,
        boss.y - 40,
        heroEntity.x + offsetX,
        heroEntity.y + offsetY,
        time,
        40,
        DAMAGE.seed,
        'bm_seed',
        seedLand,
      );
    }
    sfx('bm_seed', boss.x, boss.y);
    return time;
  }
  if (name === 'roots') {
    for (let i = -1; i <= 1; i++) {
      const spokeAngle = angle + i * 0.5,
        x1 = boss.x + Math.cos(spokeAngle) * (boss.r - 8),
        y1 = boss.y + Math.sin(spokeAngle) * (boss.r - 8);
      Attack.line(
        boss,
        'roots',
        x1,
        y1,
        boss.x + Math.cos(spokeAngle) * 600,
        boss.y + Math.sin(spokeAngle) * 600,
        46,
        0.95 * warn,
        DAMAGE.roots,
      );
    }
    return 0.95 * warn;
  }
  if (name === 'burst') {
    const slot = Attack.volley(boss, 'burst', boss.x, boss.y, 0.8, DAMAGE.thorn, 220, 600, 'bm_thorn');
    const off = (Rng.game.next() * TAU) / 12;
    for (let i = 0; i < 12; i++) Attack.lane(slot, off + (i * TAU) / 12);
    sfx('boss_charge', boss.x, boss.y);
    return 0.8;
  }
  return 0;
}
/**
 * The combo in progress: its next move or, once it is done, the bud opens.
 * @param {import('../../entities.js').Entity<BriarData>} boss the boss, in the state 'combo'
 */
function comboStep(boss) {
  const data = boss.data;
  // update sets 'combo' only together with queue and n, so both are there whenever it holds.
  if (!data.queue || data.n === undefined) return;
  if (data.n <= 0) {
    data.state = 'open';
    data.bud = 'open';
    data.t = TIMES.open;
    data.pose = 'open';
    sfx('bm_open', boss.x, boss.y);
    Particles.emit('bm_petals', boss.x, boss.y);
    return;
  }
  const name = data.queue[data.qi];
  data.qi = (data.qi + 1) % data.queue.length;
  data.n--;
  data.t = startAttack(boss, name) + TIMES.gap * warnK(boss);
}
/**
 * A seed lands: a thornling sprouts (an enemy kind of the gameplay content set; skipped and noted if it is not in
 * this build).
 * @param {Projectile} projectile the seed; its data is the Briarmother (Attack.arc sets it)
 * @param {number} x where it landed, x
 * @param {number} y where it landed, y
 */
function seedLand(projectile, x, y) {
  const data = isBriar(projectile.data) ? projectile.data : null;
  sfx('bm_sprout', x, y);
  Particles.emit('bm_seedpop', x, y);
  if (data && !data.dead && data.data && data.data.state !== 'dead') spawnAdd(data, Boss.room, 'thornling', x, y, 4);
}

defineBoss(
  'briarmother',
  /** @satisfies {import('../../boss.js').BossDefinition<BriarData>} */ ({
    nameKey: 'boss.briarmother.name',
    titleKey: 'boss.briarmother.title',
    bars: [BAR_HP],
    phaseAt: [0.5],
    r: 64,
    move: 'fixed',
    music: 'subboss',
    shadow: 70,
    intro: 'cs_briarmother_intro',
    defeat: 'cs_briarmother_defeat',
    barCutscenes: [],
    reward: { kindling: 'root', core: 1 },
    init(boss) {
      boss.data = {
        atk: Attack.init(),
        phase: 1,
        state: 'wake',
        t: 1.2,
        bud: 'closed',
        queue: null,
        qi: 0,
        anchors: [null, null, null, null],
        burned: 0,
        regrow: 0,
        pose: '',
        poseT: 0,
        whip: null,
        close: 0,
        dieAt: -1,
      };
      boss.light = LIGHT;
      watchDeath(boss);
      boss.cullR = 440;
      boss.sortBias = -10;
      for (let i = 0; i < 4; i++) makeAnchor(boss, i);
    },
    update(boss, room, dt) {
      const data = boss.data;
      Attack.update(boss, dt);
      data.poseT += dt;
      // the stagger has ended (the kernel skipped our updates while it ran): close up and regrow the anchors
      if (data.state === 'stunned') {
        data.state = 'idle';
        data.t = 0.8;
        data.bud = 'closed';
        sfx('bm_close', boss.x, boss.y);
      }
      if (data.burned >= 4) {
        data.regrow -= dt;
        if (data.regrow <= 0) {
          data.burned = 0;
          for (let i = 0; i < 4; i++) {
            if (!data.anchors[i]) {
              const anchor = makeAnchor(boss, i);
              if (anchor) {
                anchor.data.grow = 1;
                Particles.emit('bm_roots', anchor.x, anchor.y);
              }
            }
          }
          sfx('bm_roots', boss.x, boss.y);
        }
      }
      data.t -= dt;
      if (data.state === 'open') {
        if (data.t <= 0) {
          data.state = 'idle';
          data.bud = 'closed';
          data.t = data.phase > 1 ? TIMES.idle2 : TIMES.idle1;
          sfx('bm_close', boss.x, boss.y);
        }
        return;
      }
      // too close for comfort: a bristle of thorns, warned
      if (heroDistance(boss) < boss.r + 60) {
        data.close += dt;
        if (data.close > 0.9) {
          data.close = 0;
          Attack.circle(boss, 'bristle', boss.x, boss.y, boss.r + 70, 0.7, DAMAGE.bristle);
        }
      } else data.close = 0;
      if (data.t > 0) return;
      if (data.state === 'wake' || data.state === 'idle') {
        data.state = 'combo';
        data.queue = data.phase > 1 ? COMBO2 : COMBO1;
        data.n = data.phase > 1 ? 3 : 2;
        data.qi = data.qi % data.queue.length;
      }
      if (data.state === 'combo') comboStep(boss);
    },
    fire(boss, slot) {
      if (slot.tag === 'whip') {
        sfx('bm_whip', boss.x, boss.y);
        Camera.shake(0.25);
      } else if (slot.tag === 'roots') {
        sfx('bm_roots', slot.x, slot.y);
        Camera.shake(0.3);
        for (let i = 1; i <= 6; i++) {
          Particles.emit('bm_roots', slot.x + ((slot.p1 - slot.x) * i) / 6, slot.y + ((slot.p2 - slot.y) * i) / 6);
        }
      } else if (slot.tag === 'burst') {
        sfx('bm_thorns', boss.x, boss.y);
        Particles.emit('bm_petals', boss.x, boss.y);
      } else if (slot.tag === 'bristle') {
        sfx('bm_bristle', boss.x, boss.y);
        Particles.emit('bm_roots', boss.x, boss.y + 30);
      }
    },
    onHit(boss) {
      return MULTIPLIER[boss.data.bud];
    },
    onPhase(boss, room, phase) {
      const data = boss.data;
      data.phase = phase;
      Attack.cancelAll(boss);
      data.state = 'idle';
      data.bud = 'closed';
      data.t = 1.4;
      data.qi = 0;
      sfx('bm_voice', boss.x, boss.y);
      Particles.emit('bm_petals', boss.x, boss.y);
    },
    onDeath(boss) {
      bossEnd(boss);
      sfx('bm_bloom', boss.x, boss.y);
      Particles.emit('bm_bloom', boss.x, boss.y);
      Particles.emit('bm_petals', boss.x, boss.y);
      Lights.flash(boss.x, boss.y, 320, ROOT, 1, 1.2);
    },
    // Scripted bot (debug): burn the nearest anchor while the bud is shut, else shoot the bud.
    botAim(boss, heroEntity, out) {
      const data = boss.data;
      if (data.bud !== 'closed') return;
      /** @type {BriarData['anchors'][number]} */
      let best = null;
      let bestDistance = 1e9;
      for (let i = 0; i < 4; i++) {
        const anchor = data.anchors[i];
        if (!anchor || anchor.dead) continue;
        const distanceSquared =
          (anchor.x - heroEntity.x) * (anchor.x - heroEntity.x) + (anchor.y - heroEntity.y) * (anchor.y - heroEntity.y);
        if (distanceSquared < bestDistance) {
          bestDistance = distanceSquared;
          best = anchor;
        }
      }
      if (!best) return;
      out.x = best.x;
      out.y = best.y;
      const angle =
        Math.atan2(best.y - boss.y, best.x - boss.x) + (best.y < boss.y ? 1.2 : -1.2) * (best.x < boss.x ? -1 : 1);
      out.standX = best.x + Math.cos(angle) * 120;
      out.standY = best.y + Math.sin(angle) * 120;
    },
    botInfo(boss, out) {
      const data = boss.data;
      out.bud = data.bud;
      out.mode = data.state;
      out.burned = data.burned;
    },
    ...bossDrawHooks(drawDecal, drawBody, drawGlow),
  }),
);

// ---- projectiles and effects (prefixed ids, ARCHITECTURE 3.8). Her picture is in _art.js.
const THORN_LINE = Paint.outlineOf(WINE),
  THORN_ROOT = Paint.mix(THORN, UI_PALETTE.danger, 0.55),
  SEED_LINE = Paint.outlineOf(ROSE);
defineProjectile(
  'bm_thorn',
  /** @satisfies {import('../../projectiles.js').ProjectileDefinition} */ ({
    radius: 6,
    hitFx: 'hit_spark',
    wallFx: 'wall_puff',
    wallSfx: 'hit_wall',
    draw(ctx, projectile) {
      ctx.save();
      ctx.translate(projectile.rx, projectile.ry);
      ctx.rotate(projectile.angle);
      ctx.fillStyle = THORN;
      ctx.strokeStyle = THORN_LINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(13, 0);
      ctx.lineTo(-9, 5);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-9, -5);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
      ctx.fillStyle = THORN_ROOT;
      ctx.beginPath();
      ctx.moveTo(-1, 3.2);
      ctx.lineTo(-9, 5);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-9, -5);
      ctx.lineTo(-1, -3.2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },
  }),
);
defineProjectile(
  'bm_seed',
  /** @satisfies {import('../../projectiles.js').ProjectileDefinition} */ ({
    radius: 8,
    hitFx: 'hit_spark',
    wallFx: 'wall_puff',
    wallSfx: '',
    draw(ctx, projectile) {
      ctx.save();
      ctx.translate(projectile.rx, projectile.ry - projectile.height);
      ctx.rotate(projectile.age * 6);
      ctx.fillStyle = ROSE;
      ctx.strokeStyle = SEED_LINE;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 8.5, 11, 0, 0, TAU);
      ctx.stroke();
      ctx.fill();
      ctx.fillStyle = ROSE_LIGHT;
      ctx.beginPath();
      ctx.ellipse(-2.5, -3, 3.4, 5.5, 0.3, 0, TAU);
      ctx.fill();
      ctx.fillStyle = THORN;
      ctx.beginPath();
      ctx.moveTo(-3.5, -9);
      ctx.lineTo(0, -16);
      ctx.lineTo(3.5, -9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },
  }),
);
defineFx('bm_roots', {
  count: [5, 8],
  speed: [60, 180],
  angle: -Math.PI / 2,
  spread: 1.6,
  life: [0.35, 0.7],
  size: [3, 7],
  sizeEnd: 0.3,
  color: [BARK, BARK_LIGHT, THORNWOOD.dark],
  gravity: 500,
  drag: 1,
  spin: 6,
  shape: 'shard',
});
defineFx('bm_petals', {
  count: [14, 20],
  speed: [40, 160],
  life: [0.8, 1.6],
  size: [3, 6],
  sizeEnd: 0.5,
  color: [ROSE, ROSE_LIGHT, WINE],
  gravity: 40,
  drag: 1.5,
  spin: 4,
  shape: 'leaf',
});
defineFx('bm_ash', {
  count: [10, 14],
  speed: [20, 70],
  angle: -Math.PI / 2,
  spread: 1.2,
  life: [0.8, 1.4],
  size: [2, 4],
  sizeEnd: 0.2,
  color: [THORNWOOD.dark, THORNWOOD.alternate],
  gravity: -30,
  drag: 1,
  shape: 'smoke',
});
defineFx('bm_seedpop', {
  count: [6, 9],
  speed: [50, 140],
  life: [0.3, 0.6],
  size: [2, 4],
  sizeEnd: 0,
  color: [ROSE, ROSE_LIGHT, THORNWOOD.detail],
  gravity: 300,
  shape: 'leaf',
  spin: 5,
});
defineFx('bm_bloom', {
  count: [30, 40],
  speed: [30, 200],
  life: [1.0, 2.0],
  size: [2, 5],
  sizeEnd: 0,
  color: [ROOT, THORNWOOD.light, HEARTHGLADE.light],
  gravity: -40,
  drag: 1.4,
  shape: 'mote',
  add: true,
  unscaled: true,
  light: { r: 260, color: ROOT, i: 0.9 },
});
