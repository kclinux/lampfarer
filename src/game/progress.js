// Progress (ARCHITECTURE 3.14): everything the hero earns and spends. Experience and levels, attribute points,
// talents, resources and keys, gear upgrades, relics, kindlings, moths, codex entries, loot and healing. Each change
// marks the state changed (State.touch) and emits its event (ARCHITECTURE 3.2).
import {
  RESOURCE_IDS,
  GEAR_SLOTS,
  RELIC_IDS,
  KINDLING_IDS,
  MOTH_IDS,
  ATTRIBUTE_IDS,
  CLASS_SHORT,
  REGION_IDS,
  TABLET_IDS,
  isOneOf,
} from '../core/const.js';
import { Registry } from '../core/registry.js';
import { Events } from '../core/events.js';
import { Log } from '../core/errors.js';
import { Cue } from '../core/cue.js';
import { Particles } from '../gfx/particles.js';
import { Collide } from '../world/collide.js';
import { ECONOMY } from '../world/economy.js';
import { TUNING, xpToNext, upgradeCost } from './stats.js';
import { Game, State } from './state.js';
import { Flags, Condition } from './flags.js';
import { Entities } from './entities.js';
import { Combat } from './combat.js';
import { Hero } from './hero/hero.js';

const has = Object.prototype.hasOwnProperty;
/**
 * A loot object (DESIGN 6.3): amounts of resources, keys and heart pieces, and relic, kindling or moth ids.
 * @typedef {{ glim?: number, resin?: number, glass?: number, ore?: number, core?: number, key?: number,
 *   heart?: number, relic?: string, kindling?: string, moth?: string }} Loot
 */
/**
 * @typedef {keyof typeof TUNING.resourceCap} ResourceId a resource the hero holds: one of RESOURCE_IDS, each with a
 *   save cap
 */
/**
 * Whether an id names a resource the hero holds.
 * @param {string} id the id
 * @returns {id is ResourceId} true for one of RESOURCE_IDS
 */
function isResource(id) {
  return isOneOf(RESOURCE_IDS, id);
}
/** RESOURCE_IDS typed as resource ids: the same ids in the same order, since every one passes isResource. */
const RESOURCES = RESOURCE_IDS.filter(isResource);
/**
 * The hero's position, for effects drawn on the hero.
 * @param {{ x: number, y: number }} out where to write it
 * @returns {{ x: number, y: number }} out, at the hero, or at 0, 0 with no hero
 */
function heroXY(out) {
  const hero = Entities.hero;
  out.x = hero ? hero.x : 0;
  out.y = hero ? hero.y : 0;
  return out;
}
const at = { x: 0, y: 0 }; // heroXY's reused point

/** @type {{ id: string, unlock: string }[]} */
let storyEntries = []; // the codex entries story progress unlocks: each id and its condition, in id order
let storyCount = -1; // the count of codex entries storyEntries was made from
/**
 * The codex entries that unlock by story progress (ARCHITECTURE 4.5): every registered entry with an `unlock`
 * condition, except a tablet's, which its tablet unlocks. Made again only when the count of codex entries changes, so
 * the step that tests them allocates nothing.
 * @returns {{ id: string, unlock: string }[]} each entry's id and condition, in id order
 */
function storyCodex() {
  const count = Registry.count('codex');
  if (count === storyCount) return storyEntries;
  storyCount = count;
  storyEntries = [];
  for (const id of Registry.ids('codex')) {
    const definition = Registry.get('codex', id);
    if (!definition || isOneOf(TABLET_IDS, id)) continue;
    if (typeof definition.unlock === 'string' && definition.unlock !== '') {
      storyEntries.push({ id, unlock: definition.unlock });
    }
  }
  return storyEntries;
}

/** The hero's progression: every gain and spend goes through here. */
export const Progress = {
  /**
   * Adds experience; each level reached gives a point, a full heal and `hero:levelup`. Nothing at the level cap.
   * @param {number} amount the experience, rounded; nothing for 0 or less
   */
  addXp(amount) {
    const heroState = Game.hero;
    if (!(amount > 0) || heroState.level >= TUNING.levelCap) return;
    heroState.xp += Math.round(amount);
    Events.emit('hero:xp', { amount: Math.round(amount), total: heroState.xp });
    while (heroState.level < TUNING.levelCap && heroState.xp >= xpToNext(heroState.level)) {
      heroState.xp -= xpToNext(heroState.level);
      heroState.level++;
      heroState.points++;
      Hero.recalculate();
      Progress.heal('full');
      heroXY(at);
      Particles.emit('levelup', at.x, at.y);
      Cue.sfx('ui_levelup');
      Events.emit('hero:levelup', { level: heroState.level });
    }
    if (heroState.level >= TUNING.levelCap) heroState.xp = 0;
    State.touch();
  },
  /**
   * Spends one unspent point on an attribute, up to the attribute cap.
   * @param {string} attribute one of ATTRIBUTE_IDS
   * @returns {boolean} true when the point was spent
   */
  spendPoint(attribute) {
    const heroState = Game.hero;
    /** @type {Record<string, number>} the attributes by id */
    const attributes = heroState.attrs;
    if (!isOneOf(ATTRIBUTE_IDS, attribute) || heroState.points < 1 || attributes[attribute] >= TUNING.attributeCap) {
      return false;
    }
    heroState.points--;
    attributes[attribute]++;
    Hero.recalculate();
    State.touch();
    Events.emit('hero:attr', { attribute, value: attributes[attribute] });
    return true;
  },
  /**
   * The talent pick that is waiting: the first talent level reached where neither of its two talents is picked.
   * @returns {[string, string] | null} the two talent ids to choose from, or null when nothing waits
   */
  talentChoice() {
    /** @type {Readonly<Record<string, string>>} each class's short id */
    const shorts = CLASS_SHORT;
    const heroState = Game.hero,
      short = shorts[heroState.cls];
    for (let i = 0; i < TUNING.talentLevels.length; i++) {
      const level = TUNING.talentLevels[i];
      if (heroState.level < level) break;
      const choiceA = short + '_' + level + 'a',
        choiceB = short + '_' + level + 'b';
      if (heroState.talents.indexOf(choiceA) < 0 && heroState.talents.indexOf(choiceB) < 0) return [choiceA, choiceB];
    }
    return null;
  },
  /**
   * Picks one of the two talents talentChoice offers.
   * @param {string} id a talent id
   * @returns {boolean} true when it was one of the offered pair and is now picked
   */
  pickTalent(id) {
    const choice = Progress.talentChoice();
    if (!choice || (choice[0] !== id && choice[1] !== id)) return false;
    Game.hero.talents.push(id);
    Hero.recalculate();
    State.touch();
    Cue.sfx('ui_talent');
    Events.emit('hero:talent', { id });
    return true;
  },
  /**
   * Adds a resource, held at its save cap, and emits `res:gain` with what was really added.
   * @param {string} id one of RESOURCE_IDS
   * @param {number} amount the amount, rounded; nothing for 0 or less
   * @param {string} [src] where it came from, for listeners ('loot', 'pickup', 'debug', ...)
   * @returns {number} the amount added after the cap
   */
  addResource(id, amount, src) {
    if (!isResource(id) || !(amount > 0)) return 0;
    const before = Game.res[id];
    Game.res[id] = Math.min(TUNING.resourceCap[id], before + Math.round(amount));
    State.touch();
    Events.emit('res:gain', { id, amount: Game.res[id] - before, total: Game.res[id], src: src || '' });
    return Game.res[id] - before;
  },
  /**
   * Adds keys of a region, held at the key cap.
   * @param {number} [count] how many; 1 when missing
   * @param {string} [regionId] the region; the current room's when missing
   */
  addKey(count, regionId) {
    const room = Collide.room,
      region = regionId || (room && room.region);
    if (region === null || !isOneOf(REGION_IDS, region)) return;
    Game.res.keys[region] = Math.min(TUNING.keyCap, Game.res.keys[region] + (count || 1));
    State.touch();
  },
  /**
   * Uses one key of a region.
   * @param {string} [regionId] the region; the current room's when missing
   * @returns {boolean} true when a key was there and is now used
   */
  useKey(regionId) {
    const room = Collide.room,
      region = regionId || (room && room.region);
    if (region === null || !isOneOf(REGION_IDS, region) || Game.res.keys[region] < 1) return false;
    Game.res.keys[region]--;
    State.touch();
    return true;
  },
  /**
   * Whether the hero holds enough of every resource a cost names.
   * @param {Record<string, number> | null} cost resource id -> amount
   * @returns {boolean} true when affordable; false for no cost
   */
  canAfford(cost) {
    if (!cost) return false;
    for (let i = 0; i < RESOURCES.length; i++) {
      const id = RESOURCES[i];
      if (has.call(cost, id) && Game.res[id] < cost[id]) return false;
    }
    return true;
  },
  /**
   * What the hero still lacks for a cost.
   * @param {Record<string, number> | null} cost resource id -> amount
   * @returns {Record<string, number>} resource id -> the amount short; empty when affordable
   */
  missing(cost) {
    /** @type {Record<string, number>} */
    const out = {};
    if (cost) {
      for (let i = 0; i < RESOURCES.length; i++) {
        const id = RESOURCES[i];
        if (has.call(cost, id) && Game.res[id] < cost[id]) out[id] = cost[id] - Game.res[id];
      }
    }
    return out;
  },
  /**
   * Spends a cost, all or nothing, and emits `res:spend` for each resource taken.
   * @param {Record<string, number>} cost resource id -> amount
   * @returns {boolean} true when it was affordable and is now spent
   */
  spend(cost) {
    if (!Progress.canAfford(cost)) return false;
    for (let i = 0; i < RESOURCES.length; i++) {
      const id = RESOURCES[i];
      if (has.call(cost, id) && cost[id] > 0) {
        Game.res[id] -= cost[id];
        Events.emit('res:spend', { id, amount: cost[id], total: Game.res[id] });
      }
    }
    State.touch();
    return true;
  },
  /**
   * The cost of the next upgrade of a gear piece.
   * @param {string} slot one of GEAR_SLOTS
   * @returns {Record<string, number> | null} the cost, or null for an unknown slot or a piece at its last level
   */
  upgradeCost(slot) {
    /** @type {Readonly<Record<string, number>>} each gear piece's level */
    const gear = Game.gear;
    return isOneOf(GEAR_SLOTS, slot) ? upgradeCost(gear[slot] + 1) : null;
  },
  /**
   * Buys the next upgrade of a gear piece and emits `gear:upgrade`. The first upgrade sets `gear.upgraded`.
   * @param {string} slot one of GEAR_SLOTS
   * @returns {boolean} true when the upgrade was bought
   */
  upgradeGear(slot) {
    const cost = Progress.upgradeCost(slot);
    if (!cost || !Progress.spend(cost)) return false;
    /** @type {Record<string, number>} each gear piece's level */
    const gear = Game.gear;
    gear[slot]++;
    Hero.recalculate();
    Cue.sfx('ui_upgrade');
    if (!Flags.get('gear.upgraded')) {
      Flags.set('gear.upgraded');
    }
    Events.emit('gear:upgrade', { slot, level: gear[slot] });
    return true;
  },
  /**
   * Gives a relic (once), sets `has.<id>`, tells the room (its puzzles may change) and emits `item:relic`.
   * @param {string} id one of RELIC_IDS; an unknown id is logged
   */
  grantRelic(id) {
    if (!isOneOf(RELIC_IDS, id)) {
      Log.error('unknown relic "' + id + '"');
      return;
    }
    /** @type {Record<string, boolean>} each relic, true once found */
    const relics = Game.relics;
    if (relics[id]) return;
    relics[id] = true;
    Flags.set('has.' + id);
    Hero.recalculate();
    const room = Collide.room;
    if (room) room.relicsChanged();
    Cue.sfx('relic_get');
    Events.emit('item:relic', { id });
  },
  /**
   * Gives a kindling (once), sets `kindling.<id>` and the `kindlings.<n>` count flags, and emits `item:kindling`.
   * @param {string} id one of KINDLING_IDS; an unknown id is logged
   */
  grantKindling(id) {
    if (!isOneOf(KINDLING_IDS, id)) {
      Log.error('unknown kindling "' + id + '"');
      return;
    }
    /** @type {Record<string, boolean>} each kindling, true once lit */
    const kindlings = Game.kindlings;
    if (kindlings[id]) return;
    kindlings[id] = true;
    let count = 0;
    for (let i = 0; i < KINDLING_IDS.length; i++) if (kindlings[KINDLING_IDS[i]]) count++;
    Flags.set('kindling.' + id);
    for (let k = 1; k <= count; k++) Flags.set('kindlings.' + k);
    Cue.sfx('kindling_get');
    Events.emit('item:kindling', { id });
  },
  /**
   * Gives a loot object (DESIGN 6.3): amounts of resources, keys and heart pieces, and relic, kindling or moth ids.
   * With a point, each resource gained is shown there as floating text.
   * @param {Loot | null | undefined} loot any subset of these; nothing for null or undefined
   * @param {number} [x] world x of the floating text
   * @param {number} [y] world y of the floating text
   */
  grantLoot(loot, x, y) {
    if (!loot) return;
    for (let i = 0; i < RESOURCES.length; i++) {
      const id = RESOURCES[i],
        amount = loot[id];
      if (has.call(loot, id) && amount !== undefined && amount > 0) {
        const got = Progress.addResource(id, amount, 'loot');
        if (x !== undefined && y !== undefined) Particles.text(x, y - 14 * i, '+' + got + ' ' + id, 'info');
      }
    }
    const keys = loot.key || 0,
      hearts = loot.heart || 0;
    if (keys > 0) Progress.addKey(keys);
    if (hearts > 0) {
      Game.hero.hearts = Math.min(TUNING.heartCap, Game.hero.hearts + hearts);
      Hero.recalculate();
      Progress.heal('full');
      Cue.sfx('pickup_heart');
      Events.emit('item:heart', { hearts: Game.hero.hearts });
    }
    if (typeof loot.relic === 'string') Progress.grantRelic(loot.relic);
    if (typeof loot.kindling === 'string') Progress.grantKindling(loot.kindling);
    if (typeof loot.moth === 'string') Progress.foundMoth(loot.moth);
    State.touch();
  },
  /**
   * Records a moth (once), sets the `moths.3`, `.6` and `.9` flags as the count reaches them, and emits `moth:found`.
   * @param {string} id one of MOTH_IDS; an unknown id is logged
   */
  foundMoth(id) {
    if (!isOneOf(MOTH_IDS, id)) {
      Log.error('unknown moth "' + id + '"');
      return;
    }
    if (Game.moths.has(id)) return;
    Game.moths.add(id);
    const count = Game.moths.size;
    if (count >= 3) Flags.set('moths.3');
    if (count >= 6) Flags.set('moths.6');
    if (count >= 9) Flags.set('moths.9');
    State.touch();
    Cue.sfx('pickup_moth');
    Events.emit('moth:found', { id, count });
  },
  /**
   * Unlocks a codex entry (once) and emits `codex:unlock`.
   * @param {string} id a registered codex id; an unknown id is logged
   */
  unlockCodex(id) {
    if (!Registry.has('codex', id)) {
      Log.error('unknown codex entry "' + id + '"');
      return;
    }
    if (Game.codex.has(id)) return;
    Game.codex.add(id);
    State.touch();
    Events.emit('codex:unlock', { id });
  },
  /**
   * Unlocks every codex entry whose `unlock` condition holds now (ARCHITECTURE 4.5), each through unlockCodex. These
   * are the cx_ entries story progress writes into the journal; a tablet's entry is left to its tablet. Play runs it
   * after the quests on every world step and on entering a room, so an entry comes when play goes on after whatever
   * set its flag (a dialogue line, a cutscene). It only ever adds to Game.codex.
   * Quiet, it adds the entries without `codex:unlock` and without State.touch: Play.start runs it so, so that a game
   * saved before its entries were unlocked (every 1.0.0 save) gets what its flags have earned the moment it loads,
   * without a toast for each. The entries can always be worked out again from the flags, so a load with nothing else
   * new does not count as unsaved progress; the next save writes them.
   * @param {boolean} [quiet] true: no event, and the state is not marked changed
   * @returns {number} how many entries were unlocked
   */
  unlockStoryCodex(quiet) {
    const entries = storyCodex();
    let count = 0;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (Game.codex.has(entry.id) || !Condition.test(entry.unlock)) continue;
      count++;
      if (quiet) Game.codex.add(entry.id);
      else Progress.unlockCodex(entry.id);
    }
    return count;
  },
  /**
   * Heals the hero. A partial heal shows its effect and sound; a full heal (level up, heart) is silent here.
   * @param {number | 'full'} amount the health to add, or 'full'
   * @returns {number} the health added
   */
  heal(amount) {
    const hero = Entities.hero;
    if (!hero || hero.dead) return 0;
    const got = Combat.heal(hero, amount === 'full' ? hero.maxHp : amount);
    if (got > 0 && amount !== 'full') {
      Particles.emit('heal', hero.x, hero.y);
      Cue.sfx('heal', hero.x, hero.y);
    }
    return got;
  },
  economy: ECONOMY, // the economy table (ARCHITECTURE 4.7), for screens
};
