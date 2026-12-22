// Boss test helpers (debug build only): __LF.extensions.bo. The fairness watch checks every hero:hurt event of a fight
// against the attack record of _common.js; jumps between phases; reads boss internals for the scripted bots.
import { defineDebug } from '../../core/debug.js';
import { Events } from '../../core/events.js';
import { Clock } from '../../core/clock.js';
import { Boss } from '../boss.js';
import { Flags } from '../flags.js';
import { Combat } from '../combat.js';
import { Entities } from '../entities.js';
import { Play } from '../play.js';
import { Hero } from '../hero/hero.js';
import { TILE } from '../../core/const.js';
import { angleDifference, TAU } from '../../core/mathx.js';
import { Collide } from '../../world/collide.js';
import { Fair, Attack, SHAPE } from './_common.js';

// ---- the scripted bot (in the page, one call per fight: no round trip per step)
// A point is threatened when an attack slot that is warning (or live) would hit a hero standing there.
const probe = { x: 0, y: 0, r: 14 };
/** @typedef {import('../entities.js').Entity<import('./_common.js').BossData | null>} FightBoss the active boss */
/**
 * The part of __LF.input the bot uses.
 * @typedef {{ move(x: number, y: number): void, press(action: string, steps?: number): void,
 *   aimAt(worldX: number, worldY: number): void }} BotInput
 */
/**
 * How many of the boss's warning or live attacks would hit a hero standing at a point.
 * @param {FightBoss} boss the boss
 * @param {number} x world x
 * @param {number} y world y
 * @returns {number} the count
 */
function threat(boss, x, y) {
  const list = boss.data && boss.data.atk;
  if (!list) return 0;
  probe.x = x;
  probe.y = y;
  let count = 0;
  for (let i = 0; i < list.length; i++) {
    const slot = list[i];
    if (!slot.on) continue;
    if (!slot.fired && slot.kind === SHAPE.SWEEP) {
      const dx = x - slot.x,
        dy = y - slot.y,
        distance = Math.sqrt(dx * dx + dy * dy);
      const middle = slot.p1 + angleDifference(slot.p1, slot.p2) / 2;
      if (
        distance < slot.p3 + 20 &&
        Math.abs(angleDifference(middle, Math.atan2(dy, dx))) <
          Math.abs(angleDifference(slot.p1, slot.p2)) / 2 + slot.p4 + 0.15
      ) {
        count++;
      }
      continue;
    }
    if (!slot.fired && slot.kind === SHAPE.WAVE) {
      const dx = x - slot.x,
        dy = y - slot.y,
        distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > slot.p1 - 20 && distance < slot.p2 + 20) count++;
      continue;
    }
    if (slot.kind === SHAPE.VOLLEY) continue;
    const progress = slot.fired && slot.live > 0 ? (slot.t - slot.warn) / slot.live : 1;
    probe.r = 20;
    if (Attack.inside(slot, probe, progress)) count++;
  }
  return count;
}
/**
 * Whether the hero could walk to a point: no wall, pit, water or lava.
 * @param {number} x world x
 * @param {number} y world y
 * @returns {boolean} true when it is open floor
 */
function walkable(x, y) {
  const tileX = Math.floor(x / TILE),
    tileY = Math.floor(y / TILE),
    room = Play.room;
  if (Collide.blocked(tileX, tileY, 'walk')) return false;
  const tile = room ? room.tileAt(tileX, tileY) : 2;
  return tile !== 4 && tile !== 5 && tile !== 6; // pit, water, lava: the hero stops at the edge (Windstep blinks over)
}
let blinkWait = 0;
const aim = { x: 0, y: 0, standX: 0, standY: 0, dodge: true, blink: false };
/**
 * One step of the bot: where to stand (the boss's botAim may say), moving there, dodging and aiming.
 * @param {FightBoss} boss the boss
 * @param {import('../entities.js').Entity} heroEntity the hero
 * @param {BotInput} input the debug input
 */
function botStep(boss, heroEntity, input) {
  aim.x = boss.x;
  aim.y = boss.y;
  aim.dodge = true;
  aim.blink = false;
  const angle = Math.atan2(heroEntity.y - boss.y, heroEntity.x - boss.x);
  aim.standX = boss.x + Math.cos(angle) * (boss.r + 170);
  aim.standY = boss.y + Math.sin(angle) * (boss.r + 170);
  const definition = boss.def; // set by Entities.add for every boss
  if (definition && definition.botAim) definition.botAim(boss, heroEntity, aim);
  // pick where to stand: the home point unless something is warned there; then the nearest safe point
  let standX = aim.standX,
    standY = aim.standY;
  if (aim.dodge && threat(boss, heroEntity.x, heroEntity.y) > 0) {
    let best = 1e9;
    for (let ring = 1; ring <= 4; ring++) {
      for (let i = 0; i < 16; i++) {
        const ringAngle = (i / 16) * TAU,
          x = heroEntity.x + Math.cos(ringAngle) * ring * 45,
          y = heroEntity.y + Math.sin(ringAngle) * ring * 45;
        if (!walkable(x, y) || threat(boss, x, y) > 0) continue;
        const score =
          (x - heroEntity.x) * (x - heroEntity.x) +
          (y - heroEntity.y) * (y - heroEntity.y) +
          0.2 * ((x - aim.standX) * (x - aim.standX) + (y - aim.standY) * (y - aim.standY));
        if (score < best) {
          best = score;
          standX = x;
          standY = y;
        }
      }
    }
  }
  const dx = standX - heroEntity.x,
    dy = standY - heroEntity.y,
    distance = Math.sqrt(dx * dx + dy * dy);
  if (distance > 6) {
    input.move(dx / distance, dy / distance);
    // a gap ahead (the Colossus's islands): blink over it (Windstep)
    // (a press, then let go for a few steps: a key held down is not pressed again)
    if (blinkWait > 0) blinkWait--;
    else if (aim.blink && !walkable(heroEntity.x + (dx / distance) * 34, heroEntity.y + (dy / distance) * 34)) {
      input.press('dash', 2);
      blinkWait = 12;
    }
  } else input.move(0, 0);
  input.aimAt(aim.x, aim.y);
}

// The fairness watch, for DESIGN 8's rule that every attack is telegraphed for at least 0.5 s. The boss's own attacks
// are judged strictly (a telegraph of >= 0.5 s with the hero inside the shape shown, or a shown lane or landing circle
// for shots). An add's hurt (its touch or its own attack) is fair when the hero could see that add for >= 0.5 s first:
// it fails only inside the add's first 0.5 s. The kernel's spawn-in time (`spawning`, no touch while it runs) must
// cover that for every add a boss spawns; the smallest seen is reported. Anything else is unfair.
const watch = {
  on: false,
  hurts: 0,
  fair: 0,
  /** @type {string[]} */
  unfair: [],
  /** @type {Record<string, number>} */
  kinds: {},
  /** @type {(() => void) | null} */
  off: null,
  /** @type {Record<string, number>} */
  events: {},
  adds: 0,
  /** @type {Record<string, number>} */
  addKinds: {},
  minAddAge: Infinity,
  minSpawnIn: Infinity,
};
const EVENTS = /** @type {const} */ (['boss:intro', 'boss:phase', 'boss:stagger', 'boss:dead']);
const born = new Map(); // add id -> frame it was spawned (debug only)
/**
 * The watch's `enemy:spawn` listener: notes when each add was born.
 * @param {{ entity: import('../entities.js').Entity | null }} payload the event's payload
 */
function onSpawn(payload) {
  if (!watch.on || !payload.entity) return;
  born.set(payload.entity.id, Clock.frame);
  if (Boss.active && payload.entity.spawning < watch.minSpawnIn) watch.minSpawnIn = payload.entity.spawning; // a boss fight's spawns are its adds (owner is set just after)
}
/**
 * The watch's `hero:hurt` listener: judges whether the hit was fair.
 * @param {{ kind: string, src: import('../entities.js').Entity | null }} payload the event's payload
 */
function onHurt(payload) {
  if (!watch.on) return;
  watch.hurts++;
  const fight = Boss.active,
    src = payload.src,
    boss = fight ? fight.entity : null;
  const fromBoss = !!src && !!boss && (src === boss || (src.owner === boss && !!src.part));
  const fromAdd = !!src && !!boss && src !== boss && src.owner === boss && !src.part;
  let ok, why, tag;
  if (fromAdd) {
    const bornFrame = born.get(src.id),
      age = bornFrame === undefined ? -1 : (Clock.frame - bornFrame) / 60;
    watch.adds++;
    watch.addKinds[src.kind + ' ' + payload.kind] = (watch.addKinds[src.kind + ' ' + payload.kind] || 0) + 1;
    if (age >= 0 && age < watch.minAddAge) watch.minAddAge = age;
    ok = age >= 0.5;
    why = 'add ' + src.kind + ' (' + payload.kind + ') at ' + (age < 0 ? 'unknown age' : age.toFixed(2) + ' s old');
    tag = 'add:' + src.kind;
  } else if (payload.kind === 'shot') {
    ok = fromBoss && Fair.volleys > 0 && Fair.minVolleyWarn >= 0.5;
    why = 'shot, volley warn ' + Fair.minVolleyWarn;
    tag = 'shot';
  } else {
    ok = fromBoss && !!Fair.pending && Fair.pending.warn >= 0.5;
    why =
      (Fair.pending ? Fair.pending.tag + ' warn ' + Fair.pending.warn : 'no attack pending') +
      (fromBoss ? '' : ', source is not the boss');
    tag = Fair.pending ? Fair.pending.tag : payload.kind;
  }
  watch.kinds[tag] = (watch.kinds[tag] || 0) + 1;
  if (ok) watch.fair++;
  else if (watch.unfair.length < 20) watch.unfair.push(payload.kind + ' (' + why + ')');
}

/** The helpers under __LF.extensions.bo. */
const helpers = {
  // Start (or restart) recording hero:hurt events.
  watch() {
    if (!watch.off) {
      watch.off = Events.on('hero:hurt', onHurt);
      Events.on('enemy:spawn', onSpawn);
      for (const eventName of EVENTS) {
        Events.on(eventName, function () {
          if (watch.on) watch.events[eventName] = (watch.events[eventName] || 0) + 1;
        });
      }
    }
    watch.on = true;
    watch.hurts = 0;
    watch.fair = 0;
    watch.unfair.length = 0;
    watch.kinds = {};
    watch.events = {};
    watch.adds = 0;
    watch.addKinds = {};
    watch.minAddAge = Infinity;
    watch.minSpawnIn = Infinity;
    born.clear();
    return true;
  },
  report() {
    return {
      hurts: watch.hurts,
      fair: watch.fair,
      unfair: watch.unfair.slice(),
      kinds: Object.assign({}, watch.kinds),
      events: Object.assign({}, watch.events),
      strikes: Fair.strikes,
      volleys: Fair.volleys,
      minWarn: Fair.minWarn,
      minVolleyWarn: Fair.minVolleyWarn,
      short: Fair.short,
      adds: watch.adds,
      addKinds: Object.assign({}, watch.addKinds),
      minAddAge: watch.minAddAge,
      minSpawnIn: watch.minSpawnIn,
    };
  },
  // Boss internals for bots: state, phase, parts and the points a bot needs.
  info() {
    const fight = Boss.active;
    if (!fight) return null;
    const boss = fight.entity;
    const parts = Entities.enemies
      .filter(function (enemy) {
        return enemy.part && enemy.owner === boss && !enemy.dead;
      })
      .map(function (part) {
        return {
          kind: part.kind,
          x: Math.round(part.x),
          y: Math.round(part.y),
          hp: Math.round(part.hp),
          radius: part.r,
          // Every boss part keeps its role ('hand', 'anchor', 'vent', 'twin', 'heart') in its data.
          role: (part.data && /** @type {{ role?: string }} */ (part.data).role) || '',
        };
      });
    const out = {
      kind: fight.kind,
      x: Math.round(boss.x),
      y: Math.round(boss.y),
      radius: boss.r,
      hp: Math.round(boss.hp),
      maxHp: boss.maxHp,
      bar: fight.bar,
      phase: fight.phase,
      staggered: fight.staggered > 0,
      stun: boss.stun,
      invulnerable: boss.invuln > 0,
      facing: boss.facing,
      state: boss.state,
      parts,
    };
    const definition = boss.def;
    if (definition && definition.botInfo) definition.botInfo(boss, out);
    return out;
  },
  /**
   * Jumps to the start of a phase the way damage would get there.
   * @param {number} phase the phase, from 1, counted across bars
   * @returns {boolean} false when no boss is active, or the fight ended on the way
   */
  toPhase(phase) {
    const fight = Boss.active;
    if (!fight) return false;
    const per = fight.phaseAt.length + 1,
      bar = Math.floor((phase - 1) / per),
      inBar = (phase - 1) % per;
    for (let guard = 0; guard < 8 && fight.bar < bar && Boss.active === fight; guard++) {
      Combat.kill(fight.entity, { kind: 'skill' });
    }
    if (Boss.active !== fight) return false;
    if (inBar > 0) fight.entity.hp = Math.max(1, Math.floor(fight.entity.maxHp * fight.phaseAt[inBar - 1]) - 1);
    return true;
  },
  /**
   * Fights the active boss with the scripted bot until it is down (or max steps). With options.heal the hero is healed
   * whenever below 60% (the bot's dodging is simple; it proves the fight can be won, not that a bot plays well).
   * won means what it says: the last bar was emptied and the runner finished the death in the arena, and the hero is
   * alive and never fell. A fall ends the fight too (the room is left and no boss is active), so "no boss active"
   * alone is never a win. flag: the runner's boss.<kind>.dead is already set. It is set when the defeat scene ends,
   * and fight() leaves that scene to the caller (stepping through it here would play the ending before a playthrough
   * watches it); a caller that needs the flag steps until it is set, as tests/e2e/bosses.fights.mjs does.
   * @param {number} [max] the most steps; 20000 when left out or 0
   * @param {{ heal?: boolean }} [options] heal: keep the hero above 60% health
   * @returns {{ won: boolean, steps: number, seconds: number, hurts: number, fell: boolean, flag: boolean }} the
   *   outcome; seconds counts the fight's seconds in play
   * @throws {Error} when the hero is to be healed and the game commands are not in this build
   */
  fight(max, options) {
    const settings = options || {},
      world = __LF,
      input = world.input;
    const hurt0 = watch.hurts;
    let count = 0,
      play = 0,
      fell = false,
      downed = false;
    const kind = Boss.active ? Boss.active.kind : '';
    const flag = 'boss.' + kind + '.dead';
    for (; count < (max || 20000); count++) {
      const fight = Boss.active,
        hero = Hero.e;
      if (hero && (hero.dead || hero.hp <= 0)) fell = true;
      if (!fight) break;
      if (fight.kind === kind && fight.bar >= fight.bars.length - 1 && fight.entity.hp <= 0) downed = true; // the death has started (1.5 s, then finish)
      if (world.ui && count % 30 === 0) world.ui.close('talent'); // a level-up's talent choice (ui set) would pause the fight; the bot says later
      if (Play.mode !== 'playing' || !hero || hero.dead) {
        input.clear();
        world.step(1);
        continue;
      }
      play++;
      botStep(fight.entity, hero, input);
      input.hold('shoot');
      if (settings.heal && hero.hp < hero.maxHp * 0.6) {
        // The game commands come with the game layer (DebugApi), which this file's own imports need too.
        if (!world.grant) throw new Error('bo.fight: the game commands are not in this build');
        world.grant({ heal: true });
      }
      world.step(1);
    }
    input.clear();
    const heroEntity = Hero.e;
    const alive = !!heroEntity && !heroEntity.dead && heroEntity.hp > 0 && !fell;
    const won = !!kind && downed && !Boss.active && alive;
    return {
      won,
      steps: count,
      seconds: Math.round(play / 60),
      hurts: watch.hurts - hurt0,
      fell,
      flag: Flags.get(flag) === true,
    };
  },
  kill() {
    const fight = Boss.active;
    if (!fight) return false;
    fight.bar = fight.bars.length - 1;
    Combat.kill(fight.entity, { kind: 'skill' });
    return true;
  },
};
/** @typedef {typeof helpers} BossDebug The boss fights' test helpers, __LF.extensions.bo (DebugGroups) */

defineDebug('bo', helpers);
