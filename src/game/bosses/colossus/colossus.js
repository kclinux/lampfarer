// The Hollow Colossus. DESIGN 8, STORY 7, docs/LOOK.md "Oathstone and the Hollow Colossus": Oathstone, the
// valley's old stone guardian, hollowed by the Gloam. Hewn, weathered rune-stone (never a machine). Its torso fills the
// top of ho_03; two great hands roam the floor; one lantern-eye in an arched niche tracks the hero.
//  Bar 1 (1200): the hands slam, sweep and grab. After a slam the three runes on the back of that hand are bare for a
//    moment: the only place it can be hurt. Break both hands.
//  Bar 2 (1400): the chest blocks part on the stolen Everwick behind a Gloam veil. Light the four braziers (Kindle) and
//    the veil drops for a window. Eye-beam sweeps, falling rubble, adds.
//  Bar 3 (1600): it tears free; the floor breaks into three islands (Windstep crosses the channels); rings of
//    gloam-fire; the eye-lance. Stand behind one of the two fixed mirrors and the lance is turned back into the eye
//    (Prism): a long stagger with the heart open.
import { TILE } from '../../../core/const.js';
import { defineBoss, defineFx } from '../../../core/registry.js';
import { Rng } from '../../../core/rng.js';
import { Time } from '../../../core/clock.js';
import { angleDifference, clamp } from '../../../core/mathx.js';
import { Paint } from '../../../gfx/paint.js';
import { Renderer } from '../../../gfx/renderer.js';
import { Particles } from '../../../gfx/particles.js';
import { Lights } from '../../../gfx/lights.js';
import { Camera } from '../../../gfx/camera.js';
import { Game } from '../../state.js';
import { Boss } from '../../boss.js';
import { Combat } from '../../combat.js';
import { Entities } from '../../entities.js';
import { Attack, hero, sfx, heroAngle, slam, spawnAdd, beamEnd, Tile, watchDeath, bossEnd } from '../_common.js';
import { HEARTHGLADE, THORNWOOD, HERO, GLOAM, GLOAM_LIP, bossDrawHooks } from '../_draw.js';
import { EYE_DY, HEART_DY, drawDecal, drawBody, drawGlow, drawHand, isColossus } from './_art.js';

/** @typedef {import('../_common.js').AttackSlot} AttackSlot */
/** @typedef {import('../../../world/room.js').Room} Room */
/**
 * A hand's data (a part of the Colossus).
 * @typedef {object} HandData
 * @property {string} role 'hand'
 * @property {number} side 0 left, 1 right
 * @property {string} mode 'hover', 'slam', 'sweep', 'grab' and the rest of its moves
 * @property {number} t seconds in the mode
 * @property {number} exposed seconds left of being open to hits
 * @property {number} targetX where it is going, x
 * @property {number} targetY where it is going, y
 * @property {number} height height above the floor, px
 * @property {AttackSlot | null} slot the attack it is making
 * @property {number} sweepX where a sweep started, x
 * @property {boolean} [artDown] the art: true once it has landed
 * @property {number} [landedAt] the art: when it landed
 */
/**
 * The Colossus's data (b.data), made in init. The art adds its own state as `art` on the first frame it is drawn.
 * @typedef {object} ColossusData
 * @property {AttackSlot[]} atk the attack slots
 * @property {number} phase the phase, 1 to 3
 * @property {number} t seconds to the next move
 * @property {number} next the next move's index
 * @property {number} qi where it is in the move order
 * @property {(import('../../entities.js').Entity<HandData> | null)[]} hands the two hands; null once broken
 * @property {Float32Array} stumps the broken hands' stumps, for the art
 * @property {boolean} handsDone true once both hands are broken
 * @property {number} advance how far it has torn free
 * @property {string[]} order1 the moves of bar 1
 * @property {string[]} order2 the moves of bar 2
 * @property {string[]} order3 the moves of bar 3
 * @property {string} veil 'up', 'down' and the states between
 * @property {import('../../entities.js').Entity<{ role: string }> | null} heart the heart, a part
 * @property {number} heartK how far the heart is open, 0 to 1
 * @property {number} bodyK how far the body is open, 0 to 1
 * @property {number} addTimer seconds to the next add
 * @property {boolean} broken true once the veil is broken
 * @property {number} reflected seconds left of the eye's beam coming back off a mirror
 * @property {number} [referenceTime] when the lance was last turned back, renderer time; written, never read
 * @property {Int16Array} channel the beam channels, for the bot and the art
 * @property {AttackSlot | null} beam the beam in progress
 * @property {AttackSlot | null} lance the lance in progress
 * @property {string} pose the art's pose
 * @property {number} poseTimer seconds in the pose
 * @property {number} face where the eye looks, radians
 * @property {number} look where the eye wants to look, radians
 * @property {number} zoomTimer seconds until the camera zoom is checked again
 * @property {boolean} camera true once the camera follows the arena
 * @property {number} dieAt when the death began; -1 before
 * @property {number} open how far the chest is open, 0 to 1
 * @property {(() => void) | null} [offDeath] lets go of the death watch
 * @property {import('./_art.js').ColossusArt} [art] the art's own state
 */

const ZOOM = 0.7; // the camera pulls back for the giant: the whole arena in view
const CAMERA = { x: 15 * TILE, y: 8.5 * TILE }; // and holds still on it (shake, kick and zoom still apply)
const DAMAGE = { slam: 22, sweep: 16, grab: 16, beam: 18, rubble: 16, ring: 14, lance: 20 };
const HAND_RADIUS = 62,
  HAND_SPEED = 170,
  EXPOSE = 2.6;
const FLOOR = { x0: 2.5 * TILE, x1: 27.5 * TILE, y0: 5.5 * TILE, y1: 17.5 * TILE };
// EYE_DY (-71) and HEART_DY (56), from the boss entity (the torso's center, tile (14, 3)), live with the picture in _art.js
const CHANNELS = [10, 11, 18, 19],
  CHANNEL_Y0 = 5,
  CHANNEL_Y1 = 17;
// Behind each mirror, seen from the eye (bot and tests): mirror tile, then a point one tile further along the line.
const MIRRORS = [8, 13, 21, 13];
const LIGHT = { r: 260, color: HERO.gold, i: 0.7, flicker: 0.05 };
/** @type {Parameters<typeof beamEnd>[4]} */
const end = { x: 0, y: 0, object: null, tileX: 0, tileY: 0 };
const STONE = Paint.mix(HEARTHGLADE.alternate, HEARTHGLADE.light, 0.45),
  MOSS = THORNWOOD.midtone;

/**
 * The eye's x.
 * @param {import('../../entities.js').Entity<ColossusData>} boss the boss
 * @returns {number} world x
 */
function eyeX(boss) {
  return boss.x;
}
/**
 * The eye's y, in its niche above the torso's center.
 * @param {import('../../entities.js').Entity<ColossusData>} boss the boss
 * @returns {number} world y
 */
function eyeY(boss) {
  return boss.y + EYE_DY;
}

// ---- bar 1: the hands
/**
 * Makes one of the two hands, a part with its own health (half the bar's).
 * @param {import('../../entities.js').Entity<ColossusData>} boss the boss
 * @param {number} side which hand: 0 left, 1 right
 * @returns {import('../../entities.js').Entity<HandData> | null} the hand, or null when the entity list is full
 */
function makeHand(boss, side) {
  const hp = Math.round(boss.maxHp / 2);
  const x = boss.x + (side ? 1 : -1) * 260,
    y = FLOOR.y0 + 60;
  /** @type {HandData} */
  const data = {
    role: 'hand',
    side,
    mode: 'hover',
    t: 0,
    exposed: 0,
    targetX: x,
    targetY: y,
    height: 0,
    slot: null,
    sweepX: 0,
  };
  const hand = Boss.part(boss, x, y, HAND_RADIUS, { data, hp, onHit: handHit, onBreak: handBroken, draw: drawHand });
  if (hand) {
    hand.shadow = 0;
    hand.sortBias = 2;
  }
  return hand;
}
/**
 * A hand's onHit: only its bare runes, after a slam, can be hurt.
 * @param {import('../../entities.js').Entity<HandData>} hand the hand
 * @returns {number} 1 while the runes are bare, else 0
 */
function handHit(hand) {
  return hand.data.exposed > 0 ? 1 : 0;
}
/**
 * A hand's onBreak: it crumbles, leaving a stump for the art.
 * @param {import('../../entities.js').Entity<HandData>} hand the hand
 */
function handBroken(hand) {
  const owner = hand.owner;
  Particles.emit('co_rubble', hand.x, hand.y);
  Particles.emit('dust_land', hand.x, hand.y, BIG);
  sfx('co_hand_break', hand.x, hand.y);
  slam(hand.x, hand.y, 0.7, 0.12);
  // A hand's owner is always the Colossus (Boss.part sets it; makeHand is only called with it).
  if (!isColossus(owner) || !owner.data) return;
  const data = owner.data;
  data.hands[hand.data.side] = null;
  data.stumps[hand.data.side * 2] = hand.x;
  data.stumps[hand.data.side * 2 + 1] = hand.y;
  if (hand.data.slot) Attack.cancel(owner, hand.data.slot);
}
const BIG = Object.freeze({ scale: 2.5 });
/**
 * A hand, while it is in the fight.
 * @param {ColossusData} data the boss's data
 * @param {number} side which hand
 * @returns {import('../../entities.js').Entity<HandData> | null} the hand, or null once it is broken
 */
function liveHand(data, side) {
  const hand = data.hands[side];
  return hand && !hand.dead ? hand : null;
}

/**
 * Starts a hand's move.
 * @param {import('../../entities.js').Entity<ColossusData>} boss the boss
 * @param {import('../../entities.js').Entity<HandData>} hand the hand
 * @param {string} name the move: 'slam', 'sweep' or 'grab'
 */
function handAttack(boss, hand, name) {
  const heroEntity = hero(),
    handData = hand.data;
  if (!heroEntity) return;
  handData.mode = name;
  handData.t = 0;
  if (name === 'slam') {
    handData.targetX = heroEntity.x;
    handData.targetY = heroEntity.y;
    handData.slot = Attack.circle(boss, 'slam', heroEntity.x, heroEntity.y, 92, 0.95, DAMAGE.slam);
    if (handData.slot) handData.slot.src = hand;
  } else if (name === 'sweep') {
    const y = clamp(heroEntity.y - 50, FLOOR.y0, FLOOR.y1 - 100);
    handData.slot = Attack.rect(boss, 'sweep', FLOOR.x0 - 20, y, FLOOR.x1 - FLOOR.x0 + 40, 100, 1.1, DAMAGE.sweep);
    if (handData.slot) {
      handData.slot.src = hand;
      handData.slot.kb = 320;
    }
    handData.sweepX = handData.side ? FLOOR.x1 : FLOOR.x0;
    handData.targetX = handData.sweepX;
    handData.targetY = y + 50;
  } else if (name === 'grab') {
    handData.targetX = heroEntity.x;
    handData.targetY = heroEntity.y;
    handData.slot = Attack.circle(boss, 'grab', heroEntity.x, heroEntity.y, 64, 0.8, DAMAGE.grab);
    if (handData.slot) handData.slot.src = hand;
  }
}
/**
 * Moves a hand one step towards a point.
 * @param {import('../../entities.js').Entity<HandData>} hand the hand
 * @param {number} x the point, x
 * @param {number} y the point, y
 * @param {number} speed px/s
 * @param {number} dt step length in seconds
 * @returns {boolean} true once it is there
 */
function moveHand(hand, x, y, speed, dt) {
  const dx = x - hand.x,
    dy = y - hand.y,
    distance = Math.sqrt(dx * dx + dy * dy);
  if (distance < 1) return true;
  const step = Math.min(distance, speed * dt);
  hand.x += (dx / distance) * step;
  hand.y += (dy / distance) * step;
  return step >= distance;
}
/**
 * Bar 1's step: the hands move, attack and land; both broken ends the bar.
 * @param {import('../../entities.js').Entity<ColossusData>} boss the boss
 * @param {number} dt step length in seconds
 */
function updateHands(boss, dt) {
  const data = boss.data,
    heroEntity = hero();
  let alive = 0;
  for (let i = 0; i < 2; i++) {
    const hand = data.hands[i];
    if (!hand || hand.dead) continue;
    alive++;
    const handData = hand.data;
    handData.t += dt;
    if (handData.exposed > 0) {
      handData.exposed -= dt;
      if (handData.exposed <= 0) {
        handData.mode = 'hover';
        handData.height = 0;
      }
      continue;
    }
    if (handData.mode === 'hover') {
      if (heroEntity) {
        handData.targetX = clamp(heroEntity.x + (i ? 175 : -175), FLOOR.x0, FLOOR.x1);
        handData.targetY = clamp(heroEntity.y - 70, FLOOR.y0, FLOOR.y1);
      }
      moveHand(hand, handData.targetX, handData.targetY, HAND_SPEED * 0.6, dt);
      handData.height = 24 + Math.sin(Renderer.time * 2 + i) * 4;
    } else if (handData.mode === 'slam' || handData.mode === 'grab') {
      // rises over the warned circle, then comes down on it (when the slot fires)
      moveHand(hand, handData.targetX, handData.targetY, HAND_SPEED * 2.5, dt);
      handData.height = Math.min(90, handData.height + 160 * dt);
      if (!handData.slot || !handData.slot.on) {
        handData.height = 0;
        if (handData.mode === 'slam') {
          handData.exposed = EXPOSE;
          sfx('co_runes_bare', hand.x, hand.y);
        } else handData.mode = 'hover';
        handData.slot = null;
      }
    } else if (handData.mode === 'sweep') {
      if (handData.slot && handData.slot.on) {
        moveHand(hand, handData.sweepX, handData.targetY, HAND_SPEED * 3, dt);
        handData.height = 10;
      } else {
        const edgeX = handData.side ? FLOOR.x0 : FLOOR.x1;
        if (moveHand(hand, edgeX, handData.targetY, 900, dt)) {
          handData.mode = 'hover';
          handData.slot = null;
        }
      }
    }
  }
  // the bar shows what is left of the hands
  if (boss.maxHp > 0) {
    let hp = 0;
    for (let i = 0; i < 2; i++) {
      const hand = liveHand(data, i);
      if (hand) hp += hand.hp;
    }
    boss.hp = Math.max(1, hp);
  }
  if (alive === 0 && !data.handsDone) {
    data.handsDone = true;
    Attack.cancelAll(boss);
    data.advance = 0.6;
  }
  if (data.advance > 0) {
    data.advance -= dt;
    if (data.advance <= 0) {
      data.advance = 0;
      boss.hp = 1;
      Combat.kill(boss, KILL);
    }
    return;
  }
  // the next hand attack
  data.t -= dt;
  if (data.t > 0) return;
  const side = data.next;
  data.next = 1 - data.next;
  const nextHand = liveHand(data, side) || liveHand(data, 1 - side);
  if (!nextHand || nextHand.data.mode !== 'hover' || nextHand.data.exposed > 0) {
    data.t = 0.3;
    return;
  }
  const name = data.order1[data.qi];
  data.qi = (data.qi + 1) % data.order1.length;
  handAttack(boss, nextHand, name);
  data.t = alive > 1 ? 1.5 : 2.0;
}
const KILL = Object.freeze({ kind: 'skill' }); // both hands broken: the first bar is spent, the next begins

// ---- bar 2: the veil and the braziers
/**
 * Bar 2's step: the veil, the braziers and the moves of bar 2.
 * @param {import('../../entities.js').Entity<ColossusData>} boss the boss
 * @param {Room} room the room
 * @param {number} dt step length in seconds
 */
function bars2(boss, room, dt) {
  const data = boss.data;
  if (data.veil === 'down') {
    data.veil = 'up';
    data.heartK = 0;
    room.act(DOUSE);
    sfx('co_veil_rise', boss.x, boss.y + HEART_DY);
    data.t = 1.2;
  } // the stagger ended: the veil closes, the braziers gutter out
  if (data.veil === 'up' && room.signal('V')) {
    data.veil = 'down';
    data.heartK = 1;
    Attack.cancelAll(boss);
    sfx('co_veil_drop', boss.x, boss.y + HEART_DY);
    Particles.emit('co_gloam', boss.x, boss.y + HEART_DY);
    Camera.shake(0.5);
    Boss.stagger(boss, 8);
    return;
  }
  data.addTimer -= dt;
  if (data.addTimer <= 0) {
    data.addTimer = 15;
    for (let i = 0; i < 2; i++) {
      spawnAdd(
        boss,
        room,
        i ? 'shade' : 'knight',
        FLOOR.x0 + 120 + Rng.game.next() * (FLOOR.x1 - FLOOR.x0 - 240),
        FLOOR.y0 + 80 + Rng.game.next() * 200,
        3,
      );
    }
  }
  data.t -= dt;
  if (data.t > 0) return;
  const name = data.order2[data.qi];
  data.qi = (data.qi + 1) % data.order2.length;
  data.t = attack(boss, name) + 1.0;
}
// ---- bar 3: islands, rings, the lance
/**
 * Bar 3's step: the floor breaks once, then the moves of bar 3.
 * @param {import('../../entities.js').Entity<ColossusData>} boss the boss
 * @param {Room} room the room
 * @param {number} dt step length in seconds
 */
function bars3(boss, room, dt) {
  const data = boss.data;
  if (data.reflected > 0 && boss.stun <= 0) {
    data.reflected = 0;
    data.heartK = 0.3;
  } // the stagger ended (not the step it began in)
  if (!data.broken) {
    data.broken = true;
    data.t = attack(boss, 'break') + 0.8;
    return;
  }
  data.t -= dt;
  if (data.t > 0) return;
  const name = data.order3[data.qi];
  data.qi = (data.qi + 1) % data.order3.length;
  data.t = attack(boss, name) + 0.9;
}

/**
 * Starts one of the torso's moves.
 * @param {import('../../entities.js').Entity<ColossusData>} boss the boss
 * @param {string} name the move
 * @returns {number} seconds until the next move may start; 1 with no hero
 */
function attack(boss, name) {
  const data = boss.data,
    heroEntity = hero();
  if (!heroEntity) return 1;
  data.pose = name;
  data.poseTimer = 0;
  if (name === 'beam') {
    const startAngle = heroAngle(boss),
      dir = Rng.game.sign(),
      originX = eyeX(boss),
      originY = eyeY(boss);
    const slot = Attack.sweep(
      boss,
      'beam',
      originX,
      originY,
      Math.atan2(heroEntity.y - originY, heroEntity.x - originX) - 0.75 * dir,
      Math.atan2(heroEntity.y - originY, heroEntity.x - originX) + 0.75 * dir,
      900,
      0.05,
      1.2,
      1.4,
      DAMAGE.beam,
    );
    if (slot) slot.kb = 160;
    data.beam = slot;
    data.face = startAngle;
    sfx('boss_charge', originX, originY);
    return 2.6;
  }
  if (name === 'rubble') {
    for (let i = 0; i < 5; i++) {
      const x = i === 0 ? heroEntity.x : clamp(heroEntity.x + Rng.game.range(-220, 220), FLOOR.x0, FLOOR.x1);
      const y = i === 0 ? heroEntity.y : clamp(heroEntity.y + Rng.game.range(-160, 160), FLOOR.y0, FLOOR.y1);
      Attack.circle(boss, 'rubble', x, y, 52, 1.0 + i * 0.12, DAMAGE.rubble);
    }
    sfx('co_rumble', boss.x, boss.y);
    Camera.shake(0.3);
    return 1.6;
  }
  if (name === 'ring') {
    const slot = Attack.wave(boss, 'ring', boss.x, boss.y + HEART_DY, 60, 470, 40, 1.0, 2.0, DAMAGE.ring);
    if (slot) slot.kb = 220;
    sfx('boss_charge', boss.x, boss.y + HEART_DY);
    return 2.4;
  }
  if (name === 'lance') {
    const originX = eyeX(boss),
      originY = eyeY(boss),
      angle = Math.atan2(heroEntity.y - originY, heroEntity.x - originX),
      farX = originX + Math.cos(angle) * 1200,
      farY = originY + 30 + Math.sin(angle) * 1200;
    const hit = beamEnd(originX, originY + 30, farX, farY, end);
    const slot = Attack.line(boss, 'lance', originX, originY + 30, end.x, end.y, 40, 1.3, DAMAGE.lance);
    if (slot) {
      slot.live = 0.4;
      slot.kb = 260;
      slot.a = hit && end.object && end.object.type === 'mirror' ? 1 : 0;
    }
    data.lance = slot;
    sfx('boss_charge', originX, originY);
    return 1.9;
  }
  if (name === 'break') {
    let count = 0;
    for (let channel = 0; channel < CHANNELS.length; channel++) {
      for (let y = CHANNEL_Y0; y <= CHANNEL_Y1; y++) {
        data.channel[count * 2] = CHANNELS[channel];
        data.channel[count * 2 + 1] = y;
        count++;
      }
    }
    Attack.tiles(boss, 'break', data.channel, count, 1.6, 12);
    sfx('co_floor_crack', boss.x, boss.y);
    Camera.shake(0.8);
    return 2.2;
  }
  return 1;
}

defineBoss(
  'colossus',
  /** @satisfies {import('../../boss.js').BossDefinition<ColossusData>} */ ({
    nameKey: 'boss.colossus.name',
    titleKey: 'boss.colossus.title',
    bars: [1200, 1400, 1600],
    phaseAt: [],
    r: 80,
    move: 'fixed',
    music: 'colossus',
    shadow: 0,
    intro: 'cs_colossus_intro',
    defeat: 'cs_ending',
    barCutscenes: [null, 'cs_colossus_phase2', 'cs_colossus_phase3'],
    reward: {},
    init(boss) {
      boss.data = {
        atk: Attack.init(),
        phase: 1,
        t: 2.0,
        next: 0,
        qi: 0,
        hands: [null, null],
        stumps: new Float32Array(4),
        handsDone: false,
        advance: 0,
        order1: ['slam', 'slam', 'sweep', 'slam', 'grab', 'slam'],
        order2: ['beam', 'rubble', 'beam', 'rubble'],
        order3: ['ring', 'lance', 'rubble', 'lance', 'ring', 'beam', 'lance'],
        veil: 'up',
        heart: null,
        heartK: 0,
        bodyK: 0,
        addTimer: 8,
        broken: false,
        reflected: 0,
        channel: new Int16Array(CHANNELS.length * (CHANNEL_Y1 - CHANNEL_Y0 + 1) * 2),
        beam: null,
        lance: null,
        pose: '',
        poseTimer: 0,
        face: Math.PI / 2,
        look: 0,
        zoomTimer: 0,
        camera: false,
        dieAt: -1,
        open: 0,
      };
      boss.light = LIGHT;
      watchDeath(boss);
      boss.cullR = 640;
      boss.sortBias = -200;
      boss.data.hands[0] = makeHand(boss, 0);
      boss.data.hands[1] = makeHand(boss, 1);
    },
    update(boss, room, dt) {
      const data = boss.data,
        heroEntity = hero();
      Attack.update(boss, dt);
      data.poseTimer += dt;
      // the camera pulls back so the giant fits; the eye follows the hero
      data.zoomTimer -= dt;
      if (Math.abs(Camera.zoom - ZOOM) > 0.02 && data.zoomTimer <= 0) {
        Camera.zoomTo(ZOOM, 1.0);
        data.zoomTimer = 1.2;
      }
      if (!data.camera) {
        Camera.follow(CAMERA, CAMERA_OPTION);
        data.camera = true;
      }
      if (heroEntity) {
        const want = Math.atan2(heroEntity.y - eyeY(boss), heroEntity.x - eyeX(boss));
        data.look += angleDifference(data.look, want) * Math.min(1, dt * 4);
      }
      if (data.phase > 1 && data.open < 1) data.open = Math.min(1, data.open + dt * 0.5);
      if (data.phase === 1) updateHands(boss, dt);
      else if (data.phase === 2) bars2(boss, room, dt);
      else bars3(boss, room, dt);
    },
    fire(boss, slot) {
      if (slot.tag === 'slam') {
        sfx('co_hand_slam', slot.x, slot.y);
        slam(slot.x, slot.y, 0.8, 0.1);
      } else if (slot.tag === 'sweep') sfx('co_sweep', slot.x + slot.p1 / 2, slot.y);
      else if (slot.tag === 'grab') sfx('co_grab', slot.x, slot.y);
      else if (slot.tag === 'beam') sfx('co_eye_beam', slot.x, slot.y);
      else if (slot.tag === 'rubble') {
        Particles.emit('co_rubble', slot.x, slot.y);
        Particles.emit('dust_land', slot.x, slot.y);
        sfx('co_rubble', slot.x, slot.y, 0.5);
        Camera.shake(0.15);
      } else if (slot.tag === 'ring') sfx('co_fire_ring', slot.x, slot.y);
      else if (slot.tag === 'lance') {
        sfx('co_lance', slot.x, slot.y);
        if (slot.a === 1 && Game.relics && Game.relics.prism) {
          // turned back off the mirror into its own eye
          Attack.cancelAll(boss);
          slot.on = false;
          Particles.emit('beam_hit', slot.x, slot.y);
          Particles.emit('co_gloam', slot.x, slot.y);
          Lights.flash(slot.x, slot.y, 200, HERO.gold, 1, 0.6);
          Time.hitStop(0.15);
          Camera.shake(0.7);
          boss.data.reflected = 1;
          boss.data.heartK = 1.3;
          boss.data.referenceTime = Renderer.time;
          sfx('co_lance_turned', slot.x, slot.y);
          Boss.stagger(boss, 6);
        }
      } else if (slot.tag === 'break') {
        const room = Boss.room,
          target = hero(),
          tiles = slot.tiles;
        // Attack.tiles made the 'break' slot, so it holds its tiles; this branch ends the hook.
        if (!tiles) return;
        // the hero is never dropped into the new pits: moved onto the nearest island edge first
        if (target) {
          const tileX = Math.floor(target.x / TILE),
            tileY = Math.floor(target.y / TILE);
          for (let i = 0; i < slot.n; i++) {
            if (tiles[i * 2] === tileX && tiles[i * 2 + 1] === tileY) {
              const left = tileX === 10 || tileX === 18;
              target.x = (left ? tileX - 1 : tileX + 1) * TILE + (left ? TILE - 14 : 14);
              break;
            }
          }
        }
        if (room) for (let i = 0; i < slot.n; i++) room.setTile(tiles[i * 2], tiles[i * 2 + 1], Tile.PIT);
        sfx('co_floor_break', boss.x, boss.y);
        Camera.shake(1);
        Time.hitStop(0.12);
        for (let i = 0; i < slot.n; i += 4) {
          Particles.emit('co_rubble', (tiles[i * 2] + 0.5) * TILE, (tiles[i * 2 + 1] + 0.5) * TILE);
        }
      }
    },
    onHit(boss) {
      return boss.data.bodyK;
    }, // stone: nothing, except the moment a bar is handed on
    onPhase(boss, room, phase) {
      const data = boss.data;
      data.phase = phase;
      data.qi = 0;
      data.t = 2.0;
      data.bodyK = 0;
      Attack.cancelAll(boss);
      // a jump past bar 1 (debug, tests) leaves no hands behind
      for (let i = 0; i < 2; i++) {
        const hand = data.hands[i];
        if (hand && !hand.dead) {
          data.stumps[i * 2] = hand.x;
          data.stumps[i * 2 + 1] = hand.y;
          Entities.remove(hand);
        }
        data.hands[i] = null;
      }
      data.handsDone = true;
      data.advance = 0;
      // one heart part for bars 2 and 3, made once (a jump straight to bar 3 runs onPhase(3) without onPhase(2))
      if (!data.heart || data.heart.dead) {
        const heart = Boss.part(boss, boss.x, boss.y + HEART_DY, 46, {
          data: { role: 'heart' },
          share: true,
          multiplier: 1,
          onHit: heartHit,
        });
        if (heart) data.heart = heart;
      }
      if (phase === 2) {
        data.veil = 'up';
        data.heartK = 0;
        sfx('co_veil_rise', boss.x, boss.y);
      } else if (phase === 3) {
        data.heartK = 0.3;
        data.veil = 'gone';
        sfx('co_tear_free', boss.x, boss.y);
        Camera.shake(1);
        if (room) room.act(DOUSE);
      }
    },
    onDeath(boss) {
      bossEnd(boss);
      sfx('co_crumble', boss.x, boss.y);
      Camera.zoomTo(1, 1.5);
      Camera.follow(Entities.hero, CAMERA_OPTION);
      boss.data.camera = false;
      Particles.emit('co_gloam', boss.x, boss.y + HEART_DY);
      Particles.emit('co_rubble', boss.x, boss.y);
      Lights.flash(boss.x, boss.y + HEART_DY, 420, HERO.flame, 1, 1.6);
    },
    botAim(boss, heroEntity, out) {
      const data = boss.data,
        room = Boss.room;
      if (data.phase === 1) {
        /** @type {ColossusData['hands'][number]} */
        let best = null;
        for (let i = 0; i < 2; i++) {
          const hand = data.hands[i];
          if (hand && !hand.dead && (!best || hand.data.exposed > best.data.exposed)) best = hand;
        }
        if (best) {
          out.x = best.x;
          out.y = best.y;
          if (best.data.exposed > 0) {
            out.standX = best.x;
            out.standY = best.y + 140;
          } else {
            out.standX = 580;
            out.standY = 560;
          }
        }
        return;
      }
      out.x = boss.x;
      out.y = boss.y + HEART_DY;
      out.standX = 580;
      out.standY = 520;
      if (data.phase === 2 && data.veil === 'up' && room) {
        const objects = room.puzzle.objects;
        /** @type {(typeof objects)[number] | null} */
        let nearest = null;
        let bestDistance = 1e12;
        for (let i = 0; i < objects.length; i++) {
          const record = objects[i];
          if (record.type !== 'brazier' || record.lit) continue;
          const x = (record.x + 0.5) * TILE,
            y = (record.y + 0.5) * TILE,
            distanceSquared = (x - heroEntity.x) * (x - heroEntity.x) + (y - heroEntity.y) * (y - heroEntity.y);
          if (distanceSquared < bestDistance) {
            bestDistance = distanceSquared;
            nearest = record;
          }
        }
        if (nearest) {
          out.x = (nearest.x + 0.5) * TILE;
          out.y = (nearest.y + 0.5) * TILE;
          out.standX = out.x + (nearest.x < 14 ? 140 : -140);
          out.standY = out.y - 30;
        }
      }
      if (data.phase === 3) {
        // Bar 3. A lance is aimed where the hero stands when it starts, so the bot goes behind a mirror (on the line
        // from the eye) before the next lance in the queue begins, far enough back that a gloam-fire ring does not
        // reach it; from there its own shots would only bounce off the mirror (Prism), so between lances it shoots the
        // heart from the middle island. While the turned lance staggers the Colossus, it shoots the open heart.
        const lance = data.lance,
          warning = !!lance && lance.on && !lance.fired;
        out.standX = 580;
        out.standY = 560;
        out.blink = true;
        if (boss.stun > 0) return;
        if (warning || data.order3[data.qi] === 'lance') {
          const mirrorIndex = heroEntity.x < 580 ? 0 : 1,
            mirrorX = (MIRRORS[mirrorIndex * 2] + 0.5) * TILE,
            mirrorY = (MIRRORS[mirrorIndex * 2 + 1] + 0.5) * TILE;
          const originX = eyeX(boss),
            originY = eyeY(boss) + 30,
            dx = mirrorX - originX,
            dy = mirrorY - originY,
            distance = Math.sqrt(dx * dx + dy * dy);
          out.standX = mirrorX + (dx / distance) * 72;
          out.standY = mirrorY + (dy / distance) * 72;
          if (warning) out.dodge = false;
        }
      }
    },
    botInfo(boss, out) {
      const data = boss.data;
      out.mode = data.phase === 1 ? 'hands' : data.phase === 2 ? 'veil ' + data.veil : 'free';
      out.reflected = data.reflected > 0;
      out.heartK = data.heartK;
    },
    // the picture is in _art.js: the floor layer (shadows, cracks), the torso, the light
    ...bossDrawHooks(drawDecal, drawBody, drawGlow),
  }),
);
/** @type {Readonly<Extract<import('../../../world/room.js').RoomAction, { type: 'douse' }>>} */
const DOUSE = Object.freeze({ type: 'douse', group: 'V' }); // the braziers go out
const CAMERA_OPTION = Object.freeze({ lerp: 3, lookAhead: 0 });
/**
 * The heart's onHit: it takes as much of a hit as it is open.
 * @param {import('../../entities.js').Entity<{ role: string }>} part the heart
 * @returns {number} the damage multiplier
 */
function heartHit(part) {
  const owner = part.owner;
  // The heart's owner is always the Colossus (Boss.part sets it; onPhase makes the heart with it).
  return isColossus(owner) && owner.data ? owner.data.heartK : 0;
}
defineFx('co_rubble', {
  count: [12, 18],
  speed: [60, 220],
  angle: -Math.PI / 2,
  spread: 2.4,
  life: [0.5, 1.1],
  size: [3, 8],
  sizeEnd: 0.4,
  color: [STONE, Paint.darken(STONE, 0.25), MOSS],
  gravity: 600,
  drag: 0.5,
  spin: 5,
  shape: 'shard',
});
defineFx('co_gloam', {
  count: [16, 24],
  speed: [20, 120],
  life: [0.8, 1.6],
  size: [4, 9],
  sizeEnd: 1.5,
  color: [GLOAM, GLOAM_LIP],
  gravity: -20,
  drag: 1.2,
  shape: 'smoke',
});
