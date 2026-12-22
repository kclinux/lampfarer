// Stats (ARCHITECTURE 3.14): the class table, every tuning number, and the pure formulas that turn a hero, gear and
// talents into the numbers play uses. No DOM and no Game; under the dependency rules (ARCHITECTURE 1.4) it imports only
// the economy table and constants.
import { TILE, CLASS_IDS } from '../core/const.js';
import { ECONOMY } from '../world/economy.js';

/**
 * The three classes of DESIGN 4.2 as data: start attributes, health, and the weapon. rate is shots per second, speed
 * px/s, range in tiles. spread is the WHOLE fan in radians (the Stonewarden's 14 degrees are 7 either side of the
 * aim), not the angle between two shots.
 * @type {Readonly<Record<string, Readonly<{ attributes: Readonly<Record<string, number>>, hp: number, rate: number,
 *   damage: number, speed: number, range: number, shots: number, spread: number, skill: string, skillCost: number }>>>}
 */
export const CLASS_BASE = Object.freeze({
  emberwright: Object.freeze({
    attributes: Object.freeze({ might: 2, vigor: 1, swift: 2, focus: 4, luck: 1 }),
    hp: 90,
    rate: 5.0,
    damage: 9,
    speed: 520,
    range: 9,
    shots: 1,
    spread: 0,
    skill: 'nova',
    skillCost: 40,
  }),
  gladewatch: Object.freeze({
    attributes: Object.freeze({ might: 3, vigor: 2, swift: 3, focus: 1, luck: 3 }),
    hp: 100,
    rate: 2.2,
    damage: 22,
    speed: 760,
    range: 12,
    shots: 1,
    spread: 0,
    skill: 'volley',
    skillCost: 35,
  }),
  stonewarden: Object.freeze({
    attributes: Object.freeze({ might: 3, vigor: 4, swift: 1, focus: 2, luck: 1 }),
    hp: 130,
    rate: 3.0,
    damage: 7,
    speed: 480,
    range: 8,
    shots: 3,
    spread: (14 * Math.PI) / 180,
    skill: 'bulwark',
    skillCost: 45,
  }),
});

/** Every tunable number of ARCHITECTURE 3.12 to 3.14, in seconds, pixels and multipliers. Change them here only. */
export const TUNING = Object.freeze({
  heroRadius: 12,
  moveSpeed: 180,
  dashDistance: 120,
  dashTime: 0.16,
  dashCooldown: 0.75,
  buffer: 0.12,
  hurtInvulnerable: 0.8,
  secondWindInvulnerable: 1.5,
  entryGrace: 1, // seconds after the hero enters a room or respawns in which nothing damages or knocks the hero back
  aetherMax: 100,
  aetherRegeneration: 9,
  slideSpeed: 300,
  pushTime: 0.3,
  pushAlign: 0.4,
  interactRadius: 56,
  pickupPull: 70,
  attributeCap: 12,
  levelCap: 15,
  talentLevels: Object.freeze([3, 6, 9, 12]),
  hitStopCritical: 0.04,
  hitStopKill: 0.03,
  hitStopEliteKill: 0.09,
  hitStopHurt: 0.07,
  hardHit: 15,
  contactEvery: 0.5,
  burnEvery: 0.5,
  kindleBurn: Object.freeze([2, 3]),
  eliteHp: 2.5,
  eliteScale: 1.3,
  spawnIn: 0.6,
  waveGap: 0.8,
  wakeTiles: 8,
  enemyShotMax: 320,
  deathSlow: 0.3,
  deathTime: 1.2,
  fade: 0.25,
  resourceCap: Object.freeze({ glim: 99999, resin: 999, glass: 999, ore: 999, core: 4 }),
  keyCap: 9,
  heartCap: 6,
  heartHp: 10,
  /** @type {Readonly<Record<string, Readonly<{ taken: number, enemyHp: number }>>>} by difficulty id */
  difficulty: Object.freeze({
    story: Object.freeze({ taken: 0.5, enemyHp: 0.8 }),
    adventure: Object.freeze({ taken: 1, enemyHp: 1 }),
    heroic: Object.freeze({ taken: 1.15, enemyHp: 1.3 }),
  }),
});

/**
 * The experience a hero needs to go from `level` to the next.
 * @param {number} level the hero's level, 1 to TUNING.levelCap
 * @returns {number} the experience needed; 0 at the level cap
 */
export function xpToNext(level) {
  return level >= TUNING.levelCap ? 0 : 40 + 30 * level + 6 * level * level;
}

/**
 * What a gear upgrade costs at the smith: the economy table's row for the level, the same for every gear piece
 * (DESIGN 5.2).
 * @param {number} toLevel the level the upgrade reaches, 2 to 5
 * @returns {Record<string, number> | null} the cost (resource id -> amount), or null for a level that cannot be bought
 */
export function upgradeCost(toLevel) {
  if (toLevel < 2 || toLevel > 5) return null;
  /** @type {Readonly<Record<number, Record<string, number>>>} the economy's rows, by the level they reach */
  const rows = ECONOMY.upgrade;
  return rows[toLevel] || null;
}

/** @typedef {{ mods?: Record<string, number>, flags?: string[] }} TalentMods what a talent changes (ARCHITECTURE 3.14) */
/** @typedef {{ get: (id: string) => TalentMods | undefined }} TalentLookup a talent table with a get method: a Map */
/**
 * Whether a talent table finds its talents with a get method rather than by key.
 * @param {TalentLookup | Record<string, TalentMods>} definitions the table
 * @returns {definitions is TalentLookup} true when it has a get method
 */
function hasGet(definitions) {
  return typeof definitions.get === 'function';
}
/**
 * The hero's derived stats (DESIGN 4), as computeStats returns them.
 * @typedef {object} HeroStats
 * @property {number} maxHp full health
 * @property {number} resist the share of damage taken away, at most 0.6
 * @property {number} moveSpeed px/s
 * @property {number} dashCd seconds for a dash charge to come back
 * @property {number} dashCharges dash charges
 * @property {number} shotDmg damage of one shot
 * @property {number} shotRate shots per second
 * @property {number} shotSpeed px/s
 * @property {number} shotRange px
 * @property {number} shots shots per trigger pull
 * @property {number} spread radians between shots
 * @property {number} pierce extra targets a shot passes through
 * @property {number} critChance 0 to 0.6
 * @property {number} critMult damage multiplier of a crit
 * @property {number} maxAether full aether
 * @property {number} aetherRegen aether per second
 * @property {number} skillCost aether a skill costs
 * @property {number} skillHeal health a skill heals
 * @property {number} lightRadius px
 * @property {number} dropMult drop multiplier
 * @property {number} glimMult glim multiplier
 * @property {number} thorns damage returned to an enemy that touches the hero
 * @property {boolean} hurtBoost true: the Mantle's hurt boost
 * @property {boolean} emberTrail true: the Greaves' ember trail
 * @property {boolean} secondWind true: the Second Wind boon
 * @property {boolean} kindle true: Kindle found
 * @property {boolean} windstep true: Windstep found
 * @property {boolean} prism true: Prism found
 * @property {Record<string, boolean>} t the talent flags held
 */

/**
 * The hero's derived stats from class, attributes, boon, gear, relics and talents (the formulas of DESIGN 4).
 * @param {{ cls: string, boon: string, attrs: Record<string, number>, talents?: string[], hearts?: number }} hero
 *   the hero part of Game
 * @param {{ focus: number, mantle: number, greaves: number, lantern: number }} gear each slot's level, 1 to 5
 * @param {{ kindle?: boolean, windstep?: boolean, prism?: boolean } | null} relics the relics found
 * @param {TalentLookup | Record<string, TalentMods> | null} talentDefinitions talent id -> { mods, flags }: a Map, an
 *   object with a get method, or a plain record
 * @returns {HeroStats} the stats: maxHp, moveSpeed, shotDmg, shotRate and the rest, plus `t`, the talent flags held
 */
export function computeStats(hero, gear, relics, talentDefinitions) {
  const classBase = CLASS_BASE[hero.cls] || CLASS_BASE[CLASS_IDS[0]];
  const attributes = hero.attrs,
    boon = hero.boon;
  const gearLevel = {
    focus: gear.focus - 1,
    mantle: gear.mantle - 1,
    greaves: gear.greaves - 1,
    lantern: gear.lantern - 1,
  };
  /** @type {Record<string, number>} each modifier a talent can add to, by name */
  const mods = {
    maxHp: 0,
    resist: 0,
    move: 0,
    dashCd: 0,
    dashCharges: 0,
    damage: 0,
    rate: 0,
    shotSpeed: 0,
    range: 0,
    pierce: 0,
    critical: 0,
    criticalMultiplier: 0,
    maxAether: 0,
    regeneration: 0,
    skillCost: 0,
    drops: 0,
    glim: 0,
  };
  /** @type {Record<string, boolean>} */
  const flags = {};
  const picked = hero.talents || [];
  for (let i = 0; i < picked.length; i++) {
    const definition = talentDefinitions
      ? hasGet(talentDefinitions)
        ? talentDefinitions.get(picked[i])
        : talentDefinitions[picked[i]]
      : null;
    if (!definition) continue;
    if (definition.mods) {
      for (const stat of Object.keys(definition.mods)) {
        if (Object.prototype.hasOwnProperty.call(mods, stat) && typeof definition.mods[stat] === 'number') {
          mods[stat] += definition.mods[stat];
        }
      }
    }
    if (Array.isArray(definition.flags)) {
      for (let j = 0; j < definition.flags.length; j++) flags[definition.flags[j]] = true;
    }
  }
  /**
   * A condition as a number, for the formulas below.
   * @param {boolean} condition the condition
   * @returns {number} 1 when it holds, else 0
   */
  const bit = (condition) => (condition ? 1 : 0);
  const far = bit(gear.focus >= 5);
  return {
    maxHp:
      classBase.hp +
      12 * attributes.vigor +
      14 * gearLevel.mantle +
      15 * bit(boon === 'kindled_heart') +
      TUNING.heartHp * (hero.hearts || 0) +
      mods.maxHp,
    resist: Math.min(0.6, 0.03 * gearLevel.mantle + mods.resist),
    moveSpeed:
      TUNING.moveSpeed *
      (1 + 0.03 * attributes.swift + 0.02 * gearLevel.greaves + 0.08 * bit(boon === 'fleetfoot') + mods.move),
    dashCd: TUNING.dashCooldown * Math.max(0.4, 1 - 0.04 * attributes.swift - 0.06 * gearLevel.greaves - mods.dashCd),
    dashCharges: 1 + bit(hero.cls === 'gladewatch') + bit(gear.greaves >= 5) + mods.dashCharges,
    shotDmg: classBase.damage * (1 + 0.08 * attributes.might + 0.14 * gearLevel.focus + mods.damage),
    shotRate: classBase.rate * (1 + 0.06 * attributes.focus + mods.rate),
    shotSpeed: classBase.speed * (1 + 0.15 * far + mods.shotSpeed),
    shotRange: classBase.range * TILE * (1 + 0.15 * far + mods.range),
    shots: classBase.shots,
    spread: classBase.spread,
    pierce: bit(gear.focus >= 3) + mods.pierce,
    critChance: Math.min(0.6, 0.02 * attributes.luck + 0.06 * bit(boon === 'deadeye') + mods.critical),
    critMult: 2 + mods.criticalMultiplier,
    maxAether: TUNING.aetherMax + 12 * gearLevel.lantern + mods.maxAether,
    aetherRegen:
      TUNING.aetherRegeneration *
      (1 +
        0.08 * attributes.focus +
        0.08 * gearLevel.lantern +
        0.25 * bit(boon === 'aether_touched') +
        mods.regeneration),
    skillCost: classBase.skillCost * (1 - 0.15 * bit(gear.lantern >= 3) - mods.skillCost),
    skillHeal: 10 * bit(gear.lantern >= 5),
    lightRadius: 220 + 20 * gearLevel.lantern,
    dropMult: 1 + 0.05 * attributes.luck + mods.drops,
    glimMult: 1 + 0.2 * bit(boon === 'scavenger') + mods.glim,
    thorns: 10 * bit(gear.mantle >= 5),
    hurtBoost: gear.mantle >= 3,
    emberTrail: gear.greaves >= 3,
    secondWind: boon === 'second_wind',
    kindle: !!(relics && relics.kindle),
    windstep: !!(relics && relics.windstep),
    prism: !!(relics && relics.prism),
    t: flags,
  };
}
