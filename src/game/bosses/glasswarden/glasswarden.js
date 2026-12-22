// The Glass Warden. DESIGN 8, STORY 6.2: Neve Hollin's frozen guard, a crystal knight in gd_08. Its mirror
// shield turns frontal shots aside (harmlessly: a glance, never a shot sent back at the hero untelegraphed). It is
// hurt from behind, and from any side while it charges a beam. It shatters and reforms elsewhere (a warned burst
// where it reforms); the pit lanes make the hero blink (Windstep) to reach its back. Prismatic beams, ice spikes,
// shard fans. Phase 2 at 50%: a mirrored twin made of colder glass copies its attacks; the real one glows warmer.
import { TILE } from '../../../core/const.js';
import { defineBoss, defineFx, defineProjectile } from '../../../core/registry.js';
import { Rng } from '../../../core/rng.js';
import { angleDifference } from '../../../core/mathx.js';
import { Paint } from '../../../gfx/paint.js';
import { Particles } from '../../../gfx/particles.js';
import { Lights } from '../../../gfx/lights.js';
import { Camera } from '../../../gfx/camera.js';
import { Collide } from '../../../world/collide.js';
import { Boss } from '../../boss.js';
import { Attack, hero, sfx, heroAngle, heroDistance, beamEnd, watchDeath, bossEnd } from '../_common.js';
import { GLIMMERDEEP, GLASS, bossDrawHooks } from '../_draw.js';
import { CRYSTAL_HIGHLIGHT, CRYSTAL_LIGHT, CRYSTAL_DARK, drawDecal, drawBody, drawGlow, drawTwin } from './_art.js';

/** @typedef {import('../_common.js').AttackSlot} AttackSlot */
/** @typedef {import('../../combat.js').HitInfo} HitInfo */
/** @typedef {{ role: string, face: number, form: number }} TwinData the twin's data (a part of the Glass Warden) */
/**
 * The Glass Warden's data (b.data), made in init. The art adds its own state as `art` on the first frame it is drawn.
 * @typedef {object} WardenData
 * @property {AttackSlot[]} atk the attack slots
 * @property {number} phase the phase
 * @property {string} state the move it is in
 * @property {number} t seconds in the move
 * @property {number} face where it faces, radians
 * @property {boolean} charging true during a charge
 * @property {number} count charges in the run
 * @property {number} qi where it is in the move order
 * @property {number} hits hits taken in the run
 * @property {string} pose the art's pose
 * @property {number} poseTimer seconds in the pose
 * @property {import('../../entities.js').Entity<TwinData> | null} twin the twin, a part
 * @property {number} twinBack seconds until the twin comes back
 * @property {Int16Array} ice the frozen tiles, as tile pairs
 * @property {number} chargeX where it charges to, x
 * @property {number} chargeY where it charges to, y
 * @property {number} dieAt when the death began; -1 before
 * @property {(() => void) | null} [offDeath] lets go of the death watch
 * @property {import('./_art.js').WardenArt} [art] the art's own state
 */

const ARENA_WIDTH = 28 * TILE;
// Where it reforms (tile centers): the four quarters beyond the pit lanes, the middle, the top and the bottom.
// The top three sit a tile lower than they did (art request R1): the camera stops at the room's top edge, so a
// knight about 190 px tall needs its feet at row 4.5 or lower to keep its helm on screen. RETREAT_Y: backing away
// from the hero, it stops there too.
const SPOTS = [5.5, 5.5, 22.5, 5.5, 5.5, 13.5, 22.5, 13.5, 13.5, 9.5, 13.5, 4.5, 13.5, 14.5];
const RETREAT_Y = 4.5 * TILE;
const DAMAGE = { beam: 18, ice: 12, shard: 10, reform: 12 };
const ORDER1 = ['beam', 'shards', 'ice', 'beam', 'ice', 'shards'];
const ORDER2 = ['beam', 'ice', 'shards', 'beam', 'shards', 'ice'];
const TURN = 2.0,
  WALK = 55;
const ICE_SLOW = Object.freeze({ slow: [1.4, 0.6] });
const LIGHT = { r: 200, color: GLASS, i: 0.6, flicker: 0.05 };
const end = { x: 0, y: 0, object: null, tileX: 0, tileY: 0 };

/**
 * How long its warnings last, as a share of phase 1's: shorter in phase 2.
 * @param {import('../../entities.js').Entity<WardenData>} boss the boss
 * @returns {number} the multiplier
 */
function warnK(boss) {
  return boss.data.phase > 1 ? 0.85 : 1;
}
/**
 * Whether the twin is in the fight.
 * @param {WardenData} data the boss's data
 * @returns {data is WardenData & { twin: import('../../entities.js').Entity<TwinData> }} true while the twin stands
 */
function twinAlive(data) {
  return !!data.twin && !data.twin.dead;
}

/**
 * Which side a hit came from: the shot's direction against the way the Warden faces. Behind = traveling the same way.
 * @param {number} face where the Warden (or the twin) faces, radians
 * @param {HitInfo} info the hit
 * @returns {number} the damage multiplier: 1 from behind, 0.5 from the side, 0 from the front; 0.35 with no direction
 */
function sideMultiplier(face, info) {
  // A hit without a direction comes from no side. Every hit that reaches the Warden or the twin has one: a shot, a
  // Combat.hitArea hit, the ember trail and the dash ram set dx and dy, and a burn tick's are 0. (Thorns, the one hit
  // that leaves them out, answers a `contact` hit, and neither the Warden nor the twin has `contact`.)
  if (!info || info.dx === undefined || info.dy === undefined || (info.dx === 0 && info.dy === 0)) return 0.35;
  const difference = Math.abs(angleDifference(face, Math.atan2(info.dy, info.dx)));
  return difference < 1.3 ? 1 : difference > 2.1 ? 0 : 0.5;
}

/**
 * Makes the twin, a part with its own health, across the arena from the Warden, and keeps it in boss.data.twin.
 * @param {import('../../entities.js').Entity<WardenData>} boss the boss
 */
function makeTwin(boss) {
  const data = boss.data;
  const hp = Math.round(150 * (Boss.active ? Boss.active.bars[0] / 1100 : 1));
  const twin = Boss.part(
    boss,
    Math.abs(ARENA_WIDTH - 2 * boss.x) < 240 ? boss.x + (boss.x < ARENA_WIDTH / 2 ? 260 : -260) : ARENA_WIDTH - boss.x,
    boss.y,
    30,
    {
      data: { role: 'twin', face: Math.PI - data.face, form: 0.8 },
      hp,
      onHit: twinHit,
      onBreak: twinBroken,
      draw: drawTwin,
    },
  );
  if (twin) {
    twin.shadow = 26;
    twin.light = TWIN_LIGHT;
  }
  data.twin = twin;
  if (twin) {
    Particles.emit('gw_shards', twin.x, twin.y);
    sfx('gw_reform', twin.x, twin.y);
  }
}
/**
 * The twin's onHit: like the Warden, only a hit from behind or the side gets through; the front deflects it.
 * @param {import('../../entities.js').Entity<TwinData>} twin the twin
 * @param {HitInfo} info the hit
 * @returns {number} 1 when the hit gets through, else 0
 */
function twinHit(twin, info) {
  if (twin.data.form > 0) return 0;
  const multiplier = sideMultiplier(twin.data.face, info);
  if (multiplier <= 0) deflect(info);
  return multiplier > 0 ? 1 : 0;
}
/**
 * Whether a value is the Glass Warden, so its data is the Warden's.
 * @param {unknown} value an entity, or anything else
 * @returns {value is import('../../entities.js').Entity<WardenData>} true for the Glass Warden
 */
function isWarden(value) {
  return typeof value === 'object' && value !== null && 'kind' in value && value.kind === 'glasswarden';
}
/**
 * The twin's onBreak: it shatters, and breaking the copy staggers the Warden.
 * @param {import('../../entities.js').Entity<TwinData>} twin the twin
 */
function twinBroken(twin) {
  const owner = twin.owner;
  Particles.emit('gw_shards', twin.x, twin.y);
  Particles.emit('gw_shards', twin.x, twin.y - 30);
  sfx('gw_shatter', twin.x, twin.y);
  // The twin's owner is always the Glass Warden (Boss.part sets it; makeTwin is only called with it).
  if (!isWarden(owner) || !owner.data) return;
  owner.data.twin = null;
  owner.data.twinBack = 10;
  // breaking the copy jars the real one: a short stagger
  Attack.cancelAll(owner);
  owner.data.charging = false;
  owner.data.state = 'idle';
  owner.data.t = 0.6;
  Boss.stagger(owner, 2.5);
}
/**
 * Shows a shot glancing off the glass.
 * @param {HitInfo} info the hit; only a shot shows
 */
function deflect(info) {
  // A shot's hit always has its place: projectiles.js (hitEntity) and Combat.hitArea set x and y.
  if (!info || info.kind !== 'shot' || typeof info.x !== 'number' || typeof info.y !== 'number') return;
  Particles.emit('reflect', info.x, info.y);
  sfx('gw_deflect', info.x, info.y, 0.7);
}

/**
 * Starts one move of the order.
 * @param {import('../../entities.js').Entity<WardenData>} boss the boss
 * @param {string} name the move: 'beam', 'ice' or 'shards'
 * @returns {number} seconds until the next move may start; 0 for an unknown name or no hero
 */
function startAttack(boss, name) {
  const data = boss.data,
    heroEntity = hero(),
    warned = warnK(boss);
  if (!heroEntity) return 0;
  data.face = heroAngle(boss); // it turns square to the hero, then holds still while it attacks
  data.pose = name;
  data.poseTimer = 0;
  const twin = twinAlive(data) && data.twin.data.form <= 0 ? data.twin : null;
  if (name === 'beam') {
    data.charging = true;
    const warn = 1.0 * warned,
      count = data.phase > 1 ? 3 : 1;
    for (let src = 0; src < (twin ? 2 : 1); src++) {
      // src 1 is reached only when there is a twin: the loop runs to 2 then.
      const fromX = src && twin ? twin.x : boss.x,
        fromY = src && twin ? twin.y : boss.y,
        aimAngle = Math.atan2(heroEntity.y - fromY, heroEntity.x - fromX);
      for (let i = 0; i < count; i++) {
        const angle = aimAngle + (i - (count - 1) / 2) * 0.42;
        beamEnd(
          fromX + Math.cos(angle) * 30,
          fromY + Math.sin(angle) * 30,
          fromX + Math.cos(angle) * 900,
          fromY + Math.sin(angle) * 900,
          end,
        );
        const slot = Attack.line(
          boss,
          'beam',
          fromX + Math.cos(angle) * 30,
          fromY + Math.sin(angle) * 30,
          end.x,
          end.y,
          30,
          warn,
          DAMAGE.beam,
        );
        if (slot) {
          slot.live = 0.3;
          slot.kb = 220;
        }
      }
      if (src && twin) twin.data.face = aimAngle;
    }
    sfx('boss_charge', boss.x, boss.y);
    Particles.emit('boss_charge', boss.x, boss.y - 30);
    return warn + 0.3;
  }
  if (name === 'ice') {
    const tileX = Math.floor(heroEntity.x / TILE),
      tileY = Math.floor(heroEntity.y / TILE);
    let count = 0;
    for (let y = -1; y <= 1; y++) {
      for (let x = -1; x <= 1; x++) {
        if (Collide.blocked(tileX + x, tileY + y, 'walk')) continue;
        data.ice[count * 2] = tileX + x;
        data.ice[count * 2 + 1] = tileY + y;
        count++;
      }
    }
    const slot = Attack.tiles(boss, 'ice', data.ice, count, 0.85 * warned, DAMAGE.ice);
    if (slot) {
      slot.status = ICE_SLOW;
      slot.kb = 120;
    }
    return 0.85 * warned;
  }
  if (name === 'shards') {
    for (let src = 0; src < (twin ? 2 : 1); src++) {
      const fromX = src && twin ? twin.x : boss.x,
        fromY = src && twin ? twin.y : boss.y,
        aimAngle = Math.atan2(heroEntity.y - fromY, heroEntity.x - fromX);
      const slot = Attack.volley(boss, 'shards', fromX, fromY, 0.65 * warned, DAMAGE.shard, 260, 560, 'gw_shard');
      for (let i = -2; i <= 2; i++) Attack.lane(slot, aimAngle + i * 0.24);
      if (src && twin) twin.data.face = aimAngle;
    }
    return 0.65 * warned;
  }
  return 0;
}

/**
 * Shatters now, to reform at a spot away from the hero; the spot is warned (shards burst out as it forms).
 * @param {import('../../entities.js').Entity<WardenData>} boss the boss
 */
function shatter(boss) {
  const data = boss.data,
    heroEntity = hero();
  Attack.cancelAll(boss);
  data.charging = false;
  data.state = 'gone';
  data.hits = 0;
  data.count = 0;
  boss.invuln = 9;
  Particles.emit('gw_shards', boss.x, boss.y - 20);
  sfx('gw_shatter', boss.x, boss.y);
  Camera.shake(0.25);
  // three farthest spots from the hero, pick one
  let first = -1,
    second = -1,
    third = -1,
    firstDistance = -1,
    secondDistance = -1,
    thirdDistance = -1;
  for (let i = 0; i < SPOTS.length / 2; i++) {
    const x = SPOTS[i * 2] * TILE,
      y = SPOTS[i * 2 + 1] * TILE;
    const distanceSquared = heroEntity
      ? (x - heroEntity.x) * (x - heroEntity.x) + (y - heroEntity.y) * (y - heroEntity.y)
      : Rng.game.next();
    if (Math.abs(x - boss.x) < 40 && Math.abs(y - boss.y) < 40) continue;
    if (distanceSquared > firstDistance) {
      third = second;
      thirdDistance = secondDistance;
      second = first;
      secondDistance = firstDistance;
      first = i;
      firstDistance = distanceSquared;
    } else if (distanceSquared > secondDistance) {
      third = second;
      thirdDistance = secondDistance;
      second = i;
      secondDistance = distanceSquared;
    } else if (distanceSquared > thirdDistance) {
      third = i;
      thirdDistance = distanceSquared;
    }
  }
  const roll = Rng.game.integer(third >= 0 ? 3 : 1),
    pick = roll === 0 ? first : roll === 1 ? second : third;
  const x = SPOTS[pick * 2] * TILE,
    y = SPOTS[pick * 2 + 1] * TILE;
  Attack.circle(boss, 'reform', x, y, 72, 0.9, DAMAGE.reform);
  data.chargeX = x;
  data.chargeY = y;
  data.t = 0.9 + 0.6;
}

defineBoss(
  'glasswarden',
  /** @satisfies {import('../../boss.js').BossDefinition<WardenData>} */ ({
    nameKey: 'boss.glasswarden.name',
    titleKey: 'boss.glasswarden.title',
    bars: [1100],
    phaseAt: [0.5],
    r: 30,
    move: 'walk',
    music: 'subboss',
    shadow: 30,
    mass: 99,
    intro: 'cs_glasswarden_intro',
    defeat: 'cs_glasswarden_defeat',
    barCutscenes: [],
    reward: { kindling: 'glass', core: 1 },
    init(boss) {
      boss.data = {
        atk: Attack.init(),
        phase: 1,
        state: 'wake',
        t: 1.4,
        face: Math.PI / 2,
        charging: false,
        count: 0,
        qi: 0,
        hits: 0,
        pose: '',
        poseTimer: 0,
        twin: null,
        twinBack: 0,
        ice: new Int16Array(18),
        chargeX: 0,
        chargeY: 0,
        dieAt: -1,
      };
      boss.light = LIGHT;
      watchDeath(boss);
      boss.cullR = 1200; // its beams and its ice are drawn by its hooks, far from where it stands
    },
    update(boss, room, dt) {
      const data = boss.data,
        heroEntity = hero();
      Attack.update(boss, dt);
      data.poseTimer += dt;
      if (data.state === 'stagger') data.state = 'idle';
      // the twin: reforms some seconds after it was broken; mirrors the real one across the arena
      if (data.phase > 1 && !twinAlive(data) && data.state !== 'gone') {
        data.twinBack -= dt;
        if (data.twinBack <= 0) makeTwin(boss);
      }
      if (twinAlive(data)) {
        const twin = data.twin;
        if (twin.data.form > 0) twin.data.form -= dt;
        twin.x = ARENA_WIDTH - boss.x;
        twin.y = boss.y;
        if (Math.abs(twin.x - boss.x) < 240) twin.x = boss.x + (boss.x < ARENA_WIDTH / 2 ? 260 : -260);
        if (!data.pose || data.poseTimer > 1.2) twin.data.face = Math.PI - data.face;
      }
      data.t -= dt;
      if (data.state === 'gone') {
        if (data.t <= 0.6 && boss.invuln > 0 && data.chargeX > 0) {
          boss.x = data.chargeX;
          boss.y = data.chargeY;
          boss.px = boss.x;
          boss.py = boss.y;
          boss.invuln = 0;
          data.chargeX = 0;
          Particles.emit('gw_shards', boss.x, boss.y);
        }
        if (data.t <= 0) {
          data.state = 'idle';
          data.t = 0.5;
        }
        return;
      }
      if (data.charging && data.t <= 0.3) data.charging = false;
      // idle: turn toward the hero and keep a middle distance
      if (data.state === 'idle' || data.state === 'wake') {
        if (heroEntity) {
          const want = heroAngle(boss),
            difference = angleDifference(data.face, want),
            step = TURN * dt;
          data.face += Math.abs(difference) < step ? difference : Math.sign(difference) * step;
          const distance = heroDistance(boss),
            dir = distance > 320 ? 1 : distance < 190 ? -1 : 0;
          if (dir) {
            const y0 = boss.y;
            Collide.move(boss, Math.cos(want) * WALK * dir * dt, Math.sin(want) * WALK * dir * dt);
            if (dir < 0 && boss.y < y0 && boss.y < RETREAT_Y) boss.y = Math.min(y0, RETREAT_Y);
          }
        }
        if (data.t > 0) return;
        if (data.count >= 3 || data.hits >= 3) {
          shatter(boss);
          return;
        }
        const list = data.phase > 1 ? ORDER2 : ORDER1;
        const name = list[data.qi];
        data.qi = (data.qi + 1) % list.length;
        data.count++;
        data.state = 'attack';
        data.t = startAttack(boss, name) + 0.2;
        return;
      }
      if (data.state === 'attack' && data.t <= 0) {
        data.state = 'idle';
        data.charging = false;
        data.t = data.phase > 1 ? 0.9 : 1.3;
        data.pose = '';
      }
    },
    fire(boss, slot) {
      if (slot.tag === 'beam') {
        sfx('gw_beam', slot.x, slot.y);
        Camera.shake(0.2);
        Particles.emit('beam_hit', slot.p1, slot.p2);
      } else if (slot.tag === 'ice') {
        sfx('gw_ice', boss.x, boss.y);
        // Attack.tiles made the 'ice' slot, so it holds its tiles.
        const tiles = slot.tiles;
        for (let i = 0; tiles && i < slot.n; i++) {
          Particles.emit('gw_spike', (tiles[i * 2] + 0.5) * TILE, (tiles[i * 2 + 1] + 0.5) * TILE);
        }
      } else if (slot.tag === 'shards') sfx('gw_shards', slot.x, slot.y);
      else if (slot.tag === 'reform') {
        sfx('gw_reform', slot.x, slot.y);
        Particles.emit('gw_shards', slot.x, slot.y);
      }
    },
    onHit(boss, info) {
      const data = boss.data;
      if (data.state === 'gone') return 0;
      if (data.charging) return 1;
      const multiplier = sideMultiplier(data.face, info);
      if (multiplier <= 0) {
        deflect(info);
        return 0;
      }
      if (multiplier >= 1 && info && info.kind === 'shot') data.hits++;
      return multiplier;
    },
    onPhase(boss, room, phase) {
      const data = boss.data;
      data.phase = phase;
      Attack.cancelAll(boss);
      data.charging = false;
      data.state = 'idle';
      data.t = 1.2;
      data.count = 0;
      data.qi = 0;
      sfx('gw_voice', boss.x, boss.y);
      if (phase > 1) data.twinBack = 0.8;
    },
    onDeath(boss) {
      bossEnd(boss);
      sfx('gw_release', boss.x, boss.y);
      Particles.emit('gw_shards', boss.x, boss.y - 20);
      Lights.flash(boss.x, boss.y, 300, GLASS, 1, 1.2);
    },
    botAim(boss, heroEntity, out) {
      const data = boss.data;
      if (twinAlive(data) && data.twin.data.form <= 0 && data.state !== 'gone' && !data.charging) {
        out.x = data.twin.x;
        out.y = data.twin.y;
      }
      if (data.charging) return;
      const behindX = boss.x - Math.cos(data.face) * 150,
        behindY = boss.y - Math.sin(data.face) * 150;
      if (!Collide.blocked(Math.floor(behindX / TILE), Math.floor(behindY / TILE), 'walk')) {
        out.standX = behindX;
        out.standY = behindY;
      }
    },
    botInfo(boss, out) {
      const data = boss.data;
      out.mode = data.state;
      out.face = data.face;
      out.charging = data.charging;
      out.twin = twinAlive(data);
    },
    ...bossDrawHooks(drawDecal, drawBody, drawGlow),
  }),
);

const TWIN_LIGHT = { r: 160, color: GLIMMERDEEP.accent, i: 0.45, flicker: 0 };

// ---- projectiles and effects. The knight's picture is in _art.js.
const SHARD_LINE = Paint.outlineOf(GLIMMERDEEP.alternate);
defineProjectile(
  'gw_shard',
  /** @satisfies {import('../../projectiles.js').ProjectileDefinition} */ ({
    radius: 6,
    hitFx: 'hit_spark',
    wallFx: 'gw_shards',
    wallSfx: 'hit_wall',
    draw(ctx, projectile) {
      ctx.save();
      ctx.translate(projectile.rx, projectile.ry);
      ctx.rotate(projectile.angle);
      ctx.strokeStyle = SHARD_LINE;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(0, 5.5);
      ctx.lineTo(-11, 0);
      ctx.lineTo(0, -5.5);
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = CRYSTAL_LIGHT;
      ctx.fill();
      ctx.fillStyle = CRYSTAL_DARK;
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(0, 5.5);
      ctx.lineTo(-11, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = CRYSTAL_HIGHLIGHT;
      ctx.beginPath();
      ctx.moveTo(10, -0.8);
      ctx.lineTo(0, -3.6);
      ctx.lineTo(-6, -0.8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },
  }),
);
defineFx('gw_shards', {
  count: [12, 18],
  speed: [60, 220],
  life: [0.4, 0.9],
  size: [2, 6],
  sizeEnd: 0.2,
  color: [GLIMMERDEEP.light, GLIMMERDEEP.accent, CRYSTAL_LIGHT, CRYSTAL_HIGHLIGHT],
  gravity: 260,
  drag: 1,
  spin: 8,
  shape: 'shard',
});
defineFx('gw_spike', {
  count: [5, 8],
  speed: [30, 120],
  angle: -Math.PI / 2,
  spread: 0.9,
  life: [0.4, 0.8],
  size: [3, 6],
  sizeEnd: 0.3,
  color: [GLIMMERDEEP.light, GLIMMERDEEP.alternate, CRYSTAL_LIGHT],
  gravity: 300,
  shape: 'shard',
  spin: 3,
});
