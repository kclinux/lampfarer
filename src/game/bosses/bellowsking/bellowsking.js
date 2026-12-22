// The Bellows King. DESIGN 8, STORY 6.3: Ewart Coalby's furnace automaton in cf_08 (the one machine of the
// four: brass, rivets, a glowing vent). Flame-breath sweeps, hammer slams with shockwave rings, slag mortars with
// ground markers. Every attack adds heat; overheated, it stamps to a station whose back lies on one of the arena's
// mirror lanes and the vent on its back opens (the weak point). Prism shots off the fixed mirrors reach the vent
// from the front of the arena. The brass body takes only a scratch. Phase 2 at 50%: lava creeps in from the four
// corners, ring by ring, each ring warned before it runs, never over the mirror firing spots.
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
import { Attack, hero, sfx, heroAngle, heroDistance, slam, watchDeath, bossEnd } from '../_common.js';
import { CINDERFORGE, UI_PALETTE, CINDER, TAU, bossDrawHooks } from '../_draw.js';
import { FIRE, FIRE_LIGHT, SLAG, drawDecal, drawBody, drawGlow, drawVent } from './_art.js';

/** @typedef {import('../_common.js').AttackSlot} AttackSlot */
/** @typedef {import('../../projectiles.js').Projectile} Projectile */
/**
 * The Bellows King's data (b.data), made in init. The art adds its own state as `art` on the first frame it is drawn.
 * @typedef {object} BellowsData
 * @property {AttackSlot[]} atk the attack slots
 * @property {number} phase the phase
 * @property {string} state the move it is in
 * @property {number} t seconds in the move
 * @property {number} face where it faces, radians
 * @property {number} heat how hot it is, 0 to 1
 * @property {number} stampTimer seconds to the next stamp
 * @property {number} qi where it is in the move order
 * @property {number} step a step counter of the move
 * @property {string} vent 'shut', 'open' and the states between
 * @property {import('../../entities.js').Entity<{ role: string }> | null} ventPart the vent, a part
 * @property {string} pose the art's pose
 * @property {number} poseTimer seconds in the pose
 * @property {AttackSlot | null} breath the fire breath in progress
 * @property {number} aimX where it aims, x
 * @property {number} aimY where it aims, y
 * @property {Int16Array[] | null} rings the floor rings round each corner, as tile pairs; made on first use
 * @property {Int8Array} ring which ring each corner is at
 * @property {number} corner the corner it is at
 * @property {number} creepTimer seconds to the next creep of the lava
 * @property {number} dieAt when the death began; -1 before
 * @property {(() => void) | null} [offDeath] lets go of the death watch
 * @property {import('./_art.js').BellowsArt} [art] the art's own state
 */

const DAMAGE = { breath: 16, hammer: 18, shock: 12, mortar: 15, lava: 10 };
const ORDER = ['breath', 'hammer', 'mortar', 'hammer', 'breath', 'mortar'];
const HEAT_MAX = 6,
  VENT_TIME = 4.0; // tuned for pace (LEVELS 5.2): 5 -> 6, 4.5 -> 4.0
const WALK = 60,
  STAMP = 130,
  TURN = 2.4;
const VENT_OFF = 58,
  VENT_RADIUS = 24;
// Overheat stations: [x, y (tile centers), facing, firing spot x, y, aim x, y]. The vent is on the back, on a mirror lane:
// A: row 13 from mirror_sw (shoot north from below it), B: row 13 from mirror_se, C: column 22 from mirror_se (shoot
// west from beside it), D: column 5 from mirror_sw (shoot east from beside it).
const STATIONS = [
  13.5,
  13.5,
  0,
  5.5,
  14.5,
  5.5,
  13.5,
  13.5,
  13.5,
  Math.PI,
  22.5,
  14.5,
  22.5,
  13.5,
  22.5,
  8.5,
  -Math.PI / 2,
  23.5,
  13.5,
  22.5,
  13.5,
  5.5,
  8.5,
  -Math.PI / 2,
  3.5,
  13.5,
  5.5,
  13.5,
];
// Lava: the four corner pools and the tiles it must never cover (mirror firing spots and the mirrors).
const CORNERS = [2, 2, 25, 2, 2, 15, 25, 15];
const KEEP_CLEAR = [
  5, 14, 5, 15, 22, 14, 22, 15, 3, 13, 4, 13, 23, 13, 24, 13, 5, 13, 22, 13, 5, 4, 22, 4, 13, 16, 14, 16, 13, 15, 14,
  15,
];
const RINGS = 3;
const LIGHT = { r: 210, color: CINDERFORGE.accent, i: 0.6, flicker: 0.15 };

/**
 * Whether a tile may take lava: not one of the tiles kept clear.
 * @param {number} tileX tile x
 * @param {number} tileY tile y
 * @returns {boolean} true when lava may creep onto it
 */
function clear(tileX, tileY) {
  for (let i = 0; i < KEEP_CLEAR.length; i += 2) {
    if (KEEP_CLEAR[i] === tileX && KEEP_CLEAR[i + 1] === tileY) return false;
  }
  return true;
}
/**
 * The lava rings: ring k of corner c holds the floor tiles whose distance from the corner pool is in [k + 1, k + 2).
 * Made once, on first use.
 * @param {import('../../../world/room.js').Room | null} room the room, whose objects' tiles stay clear
 * @returns {Int16Array[]} RINGS rings per corner, corner by corner, each as tile pairs
 */
function buildRings(room) {
  const out = [];
  for (let corner = 0; corner < 4; corner++) {
    for (let k = 0; k < RINGS; k++) {
      const cx = CORNERS[corner * 2],
        cy = CORNERS[corner * 2 + 1],
        list = [];
      for (let tileY = 1; tileY < 17; tileY++) {
        for (let tileX = 1; tileX < 27; tileX++) {
          const distance = Math.sqrt((tileX - cx) * (tileX - cx) + (tileY - cy) * (tileY - cy));
          if (distance < k + 1 || distance >= k + 2) continue;
          if (
            Collide.blocked(tileX, tileY, 'walk') ||
            !clear(tileX, tileY) ||
            (room && room.objectAt && room.objectAt(tileX, tileY))
          ) {
            continue;
          }
          list.push(tileX, tileY);
        }
      }
      out.push(new Int16Array(list));
    }
  }
  return out;
}

/**
 * How long its warnings last, as a share of phase 1's: shorter in phase 2.
 * @param {import('../../entities.js').Entity<BellowsData>} boss the boss
 * @returns {number} the multiplier
 */
function warnK(boss) {
  return boss.data.phase > 1 ? 0.85 : 1;
}
/**
 * Where its mouth is, the way it faces.
 * @param {import('../../entities.js').Entity<BellowsData>} boss the boss
 * @param {{ x: number, y: number }} out filled with the point
 * @returns {{ x: number, y: number }} out
 */
function mouth(boss, out) {
  out.x = boss.x + Math.cos(boss.data.face) * 34;
  out.y = boss.y - 20 + Math.sin(boss.data.face) * 24;
  return out;
}
const mouthPoint = { x: 0, y: 0 };

/**
 * Starts one move.
 * @param {import('../../entities.js').Entity<BellowsData>} boss the boss
 * @param {string} name the move
 * @returns {number} seconds until the next move may start; 0 for an unknown name
 */
function startAttack(boss, name) {
  const data = boss.data,
    heroEntity = hero(),
    warn = warnK(boss);
  if (!heroEntity) return 0;
  data.face = heroAngle(boss);
  data.pose = name;
  data.poseTimer = 0;
  if (name === 'breath') {
    mouth(boss, mouthPoint);
    const dir = Rng.game.sign(),
      slot = Attack.sweep(
        boss,
        'breath',
        mouthPoint.x,
        mouthPoint.y,
        data.face - 1.0 * dir,
        data.face + 1.0 * dir,
        290,
        0.24,
        0.9 * warn,
        1.1,
        DAMAGE.breath,
      );
    if (slot) {
      slot.kb = 180;
      data.breath = slot;
    }
    sfx('boss_charge', boss.x, boss.y);
    return 0.9 * warn + 1.1;
  }
  if (name === 'hammer') {
    const x = boss.x + Math.cos(data.face) * 92,
      y = boss.y + Math.sin(data.face) * 92;
    Attack.circle(boss, 'hammer', x, y, 80, 0.8 * warn, DAMAGE.hammer);
    const slot = Attack.wave(boss, 'shock', x, y, 80, 300, 34, 0.8 * warn, 0.9, DAMAGE.shock);
    if (slot) slot.kb = 160;
    data.aimX = x;
    data.aimY = y;
    return 0.8 * warn + 0.6;
  }
  if (name === 'mortar') {
    const count = data.phase > 1 ? 5 : 4,
      gap = Math.max(0.9, 1.15 * warn);
    for (let i = 0; i < count; i++) {
      const offsetX = i === 0 ? 0 : Rng.game.range(-140, 140),
        offsetY = i === 0 ? 0 : Rng.game.range(-110, 110);
      Attack.arc(
        boss,
        boss.x,
        boss.y - 60,
        heroEntity.x + offsetX,
        heroEntity.y + offsetY,
        gap + i * 0.12,
        46,
        DAMAGE.mortar,
        'bk_mortar',
        mortarLand,
      );
    }
    sfx('bk_mortar', boss.x, boss.y);
    return gap + 0.4;
  }
  return 0;
}
/**
 * A mortar lands: slag and a little shake.
 * @param {Projectile} projectile the mortar
 * @param {number} x where it landed, x
 * @param {number} y where it landed, y
 */
function mortarLand(projectile, x, y) {
  sfx('bk_mortar_land', x, y);
  Particles.emit('bk_slag', x, y);
  Camera.shake(0.15);
}

/**
 * Lava creep: the next ring of one corner. Warned 1.2 s, then a lasting hazard (10 every 0.6 s while stood in).
 * @param {import('../../entities.js').Entity<BellowsData>} boss the boss
 */
function creep(boss) {
  const data = boss.data;
  if (!data.rings) data.rings = buildRings(Boss.room);
  for (let tries = 0; tries < 4; tries++) {
    const corner = data.corner;
    data.corner = (data.corner + 1) % 4;
    const fired = data.ring[corner];
    if (fired >= RINGS) continue;
    data.ring[corner] = fired + 1;
    const list = data.rings[corner * RINGS + fired];
    const slot = Attack.tiles(boss, 'lava', list, list.length / 2, 1.2, DAMAGE.lava);
    if (slot) {
      slot.keep = true;
      slot.live = 9999;
      slot.every = 0.6;
      slot.kb = 0;
      sfx('lava_hiss', (CORNERS[corner * 2] + 0.5) * TILE, (CORNERS[corner * 2 + 1] + 0.5) * TILE);
    }
    return;
  }
}

/**
 * Overheats: it picks the station whose firing spot the hero can reach soonest, and stamps there.
 * @param {import('../../entities.js').Entity<BellowsData>} boss the boss
 */
function overheat(boss) {
  const data = boss.data,
    heroEntity = hero();
  // the station farthest from the hero's side is not needed: pick the one whose firing spot the hero can reach soonest
  let best = 0,
    bestDistance = 1e12;
  for (let i = 0; i < 4; i++) {
    const spotX = STATIONS[i * 7 + 3] * TILE,
      spotY = STATIONS[i * 7 + 4] * TILE,
      distanceSquared = heroEntity
        ? (spotX - heroEntity.x) * (spotX - heroEntity.x) + (spotY - heroEntity.y) * (spotY - heroEntity.y)
        : 0;
    const jitter = Rng.game.range(0, 60000);
    if (distanceSquared + jitter < bestDistance) {
      bestDistance = distanceSquared + jitter;
      best = i;
    }
  }
  data.step = best;
  data.state = 'stamp';
  data.pose = 'stamp';
  sfx('bk_overheat', boss.x, boss.y);
  Particles.emit('smoke', boss.x, boss.y - 60);
}
/**
 * Opens the vent on its back, staggering it for the window.
 * @param {import('../../entities.js').Entity<BellowsData>} boss the boss
 */
function openVent(boss) {
  const data = boss.data;
  Attack.cancelAll(boss);
  data.state = 'vent';
  data.vent = 'open';
  data.face = STATIONS[data.step * 7 + 2];
  placeVent(boss);
  sfx('bk_vent', boss.x, boss.y);
  Particles.emit('bk_steam', data.ventPart ? data.ventPart.x : boss.x, data.ventPart ? data.ventPart.y : boss.y);
  Boss.stagger(boss, VENT_TIME);
}
/**
 * Keeps the vent on its back, behind the way it faces.
 * @param {import('../../entities.js').Entity<BellowsData>} boss the boss
 */
function placeVent(boss) {
  const data = boss.data,
    vent = data.ventPart;
  if (!vent || vent.dead) return;
  vent.x = boss.x - Math.cos(data.face) * VENT_OFF;
  vent.y = boss.y - Math.sin(data.face) * VENT_OFF;
}
/**
 * Whether an entity is the Bellows King, so its data is the King's.
 * @param {import('../../entities.js').Entity | null} entity the entity, or null
 * @returns {entity is import('../../entities.js').Entity<BellowsData>} true for the Bellows King
 */
function isKing(entity) {
  return entity !== null && entity.kind === 'bellowsking';
}
/**
 * The vent's onHit: only an open vent can be hurt.
 * @param {import('../../entities.js').Entity<{ role: string }>} part the vent
 * @returns {number} 1 while the vent is open, else 0
 */
function ventHit(part) {
  const owner = part.owner;
  // The vent's owner is always the Bellows King (Boss.part sets it; its init makes the vent).
  if (!isKing(owner) || !owner.data) return 0;
  if (owner.data.vent !== 'open') return 0;
  Particles.emit('bk_steam', part.x, part.y);
  return 1;
}

defineBoss(
  'bellowsking',
  /** @satisfies {import('../../boss.js').BossDefinition<BellowsData>} */ ({
    nameKey: 'boss.bellowsking.name',
    titleKey: 'boss.bellowsking.title',
    bars: [1700],
    phaseAt: [0.5],
    r: 46,
    move: 'walk',
    mass: 99,
    music: 'subboss',
    shadow: 44,
    intro: 'cs_bellowsking_intro',
    defeat: 'cs_bellowsking_defeat',
    barCutscenes: [],
    reward: { kindling: 'cinder', core: 1 },
    init(boss) {
      boss.data = {
        atk: Attack.init(),
        phase: 1,
        state: 'wake',
        t: 1.4,
        face: Math.PI / 2,
        heat: 0,
        stampTimer: 0,
        qi: 0,
        step: 0,
        vent: 'shut',
        ventPart: null,
        pose: '',
        poseTimer: 0,
        breath: null,
        aimX: 0,
        aimY: 0,
        rings: null,
        ring: new Int8Array(4),
        corner: 0,
        creepTimer: 0,
        dieAt: -1,
      };
      boss.light = LIGHT;
      watchDeath(boss);
      boss.cullR = 1200; // its hooks also draw the lava and the flame
      const vent = Boss.part(boss, boss.x, boss.y - VENT_OFF, VENT_RADIUS, {
        data: { role: 'vent' },
        share: true,
        multiplier: 1.3,
        onHit: ventHit,
        draw: drawVent,
      });
      if (vent) boss.data.ventPart = vent;
    },
    update(boss, room, dt) {
      const data = boss.data,
        heroEntity = hero();
      Attack.update(boss, dt);
      data.poseTimer += dt;
      if (data.state === 'vent') {
        data.state = 'idle';
        data.vent = 'shut';
        data.heat = 0;
        data.t = 1.0;
        data.pose = '';
        sfx('bk_vent_shut', boss.x, boss.y);
      }
      if (data.phase > 1) {
        data.creepTimer -= dt;
        if (data.creepTimer <= 0) {
          data.creepTimer = 6;
          creep(boss);
        }
      }
      placeVent(boss);
      data.t -= dt;
      if (data.state === 'stamp') {
        const stationX = STATIONS[data.step * 7] * TILE,
          stationY = STATIONS[data.step * 7 + 1] * TILE,
          dx = stationX - boss.x,
          dy = stationY - boss.y,
          distance = Math.sqrt(dx * dx + dy * dy);
        data.face = Math.atan2(dy, dx);
        data.stampTimer -= dt;
        if (data.stampTimer <= 0) {
          data.stampTimer = 0.4;
          sfx('bk_stamp', boss.x, boss.y);
        }
        if (distance < 6) {
          boss.x = stationX;
          boss.y = stationY;
          openVent(boss);
          return;
        }
        const step = Math.min(distance, STAMP * dt);
        Collide.move(boss, (dx / distance) * step, (dy / distance) * step);
        if (data.poseTimer > 6) {
          boss.x = stationX;
          boss.y = stationY;
          openVent(boss);
        } // never stuck on the way
        return;
      }
      if (data.state === 'idle' || data.state === 'wake') {
        if (heroEntity) {
          const want = heroAngle(boss),
            difference = angleDifference(data.face, want),
            turnStep = TURN * dt;
          data.face += Math.abs(difference) < turnStep ? difference : Math.sign(difference) * turnStep;
          const distance = heroDistance(boss);
          if (distance > 170) Collide.move(boss, Math.cos(want) * WALK * dt, Math.sin(want) * WALK * dt);
        }
        if (data.t > 0) return;
        if (data.heat >= HEAT_MAX) {
          data.poseTimer = 0;
          overheat(boss);
          return;
        }
        const name = ORDER[data.qi];
        data.qi = (data.qi + 1) % ORDER.length;
        data.heat++;
        data.state = 'attack';
        data.t = startAttack(boss, name);
        return;
      }
      if (data.state === 'attack' && data.t <= 0) {
        data.state = 'idle';
        data.t = data.phase > 1 ? 0.8 : 1.2;
        data.pose = '';
      }
    },
    fire(boss, slot) {
      if (slot.tag === 'breath') {
        sfx('bk_breath', slot.x, slot.y);
      } else if (slot.tag === 'hammer') {
        sfx('bk_hammer', slot.x, slot.y);
        slam(slot.x, slot.y, 0.5, 0.06);
      } else if (slot.tag === 'shock') sfx('bk_shockwave', slot.x, slot.y);
      else if (slot.tag === 'lava') {
        sfx('lava_hiss', boss.x, boss.y, 0.6);
        // Attack.tiles made the 'lava' slot, so it holds its tiles.
        const tiles = slot.tiles;
        for (let i = 0; tiles && i < slot.n; i += 3) {
          Particles.emit('splash_lava', (tiles[i * 2] + 0.5) * TILE, (tiles[i * 2 + 1] + 0.5) * TILE);
        }
      }
    },
    onHit(boss) {
      return boss.data.vent === 'open' ? 0.2 : 0.12;
    }, // brass: a scratch
    onPhase(boss, room, phase) {
      const data = boss.data;
      data.phase = phase;
      Attack.cancelAll(boss);
      data.state = 'idle';
      data.t = 1.2;
      data.qi = 0;
      data.heat = Math.min(data.heat, HEAT_MAX - 1);
      sfx('bk_voice', boss.x, boss.y);
      if (phase > 1) {
        data.creepTimer = 1.5;
        Particles.emit('splash_lava', boss.x, boss.y);
      }
    },
    onDeath(boss) {
      bossEnd(boss);
      sfx('bk_cool', boss.x, boss.y);
      Particles.emit('bk_steam', boss.x, boss.y - 40);
      Particles.emit('bk_slag', boss.x, boss.y);
      Lights.flash(boss.x, boss.y, 300, CINDER, 1, 1.2);
    },
    botAim(boss, heroEntity, out) {
      const data = boss.data;
      if (data.state !== 'stamp' && data.vent !== 'open') return;
      const row = data.step * 7;
      out.standX = STATIONS[row + 3] * TILE;
      out.standY = STATIONS[row + 4] * TILE;
      out.x = STATIONS[row + 5] * TILE;
      out.y = STATIONS[row + 6] * TILE;
      // close enough to the firing spot: aim at the mirror (Prism turns the shot onto the vent)
      const dx = heroEntity.x - out.standX,
        dy = heroEntity.y - out.standY;
      if (dx * dx + dy * dy > 30 * 30) {
        out.x = boss.x;
        out.y = boss.y;
      }
    },
    botInfo(boss, out) {
      const data = boss.data;
      out.mode = data.state;
      out.vent = data.vent;
      out.heat = data.heat;
      out.station = data.step;
    },
    ...bossDrawHooks(drawDecal, drawBody, drawGlow),
  }),
);

// His picture (body, hammer, pack and vent, flame, lava) is in _art.js.
defineProjectile(
  'bk_mortar',
  /** @satisfies {import('../../projectiles.js').ProjectileDefinition} */ ({
    radius: 10,
    hitFx: 'bk_slag',
    wallFx: 'bk_slag',
    wallSfx: '',
    draw(ctx, projectile) {
      const x = projectile.rx,
        y = projectile.ry - projectile.height;
      ctx.fillStyle = SLAG;
      ctx.strokeStyle = SLAG_LINE;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = FIRE;
      ctx.beginPath();
      ctx.arc(x - 2, y - 2, 6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = FIRE_LIGHT;
      ctx.beginPath();
      ctx.arc(x - 3, y - 3, 3, 0, TAU);
      ctx.fill();
    },
  }),
);
const SLAG_LINE = Paint.outlineOf(CINDERFORGE.base);
defineFx('bk_slag', {
  count: [10, 16],
  speed: [60, 200],
  angle: -Math.PI / 2,
  spread: 2.2,
  life: [0.4, 0.9],
  size: [2, 5],
  sizeEnd: 0.2,
  color: [CINDERFORGE.accent, CINDERFORGE.light, CINDERFORGE.base],
  gravity: 500,
  drag: 0.6,
  shape: 'spark',
  add: true,
});
defineFx('bk_steam', {
  count: [8, 12],
  speed: [30, 90],
  angle: -Math.PI / 2,
  spread: 0.8,
  life: [0.7, 1.3],
  size: [5, 10],
  sizeEnd: 1.8,
  color: [UI_PALETTE.parchment, CINDERFORGE.light],
  gravity: -60,
  drag: 1.2,
  shape: 'smoke',
});
