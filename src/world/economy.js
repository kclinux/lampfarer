// Economy and drop tables (ARCHITECTURE 4.7), first set from DESIGN's defaults and then tuned.
// Plain data, no imports. Change numbers here and nowhere else.
// How these numbers were reached and what a normal pass earns is in docs/LEVELS.md section 9;
// the Ember Ring waves are section 10 (positions are hg_ring tiles).

/**
 * The economy and drop tables: upgrade costs, xp, drops and the Ember Ring waves.
 */
export const ECONOMY = {
  upgrade: {
    // cost to reach that level, the same for every slot (DESIGN 5.2)
    2: { glim: 70, resin: 5 },
    3: { glim: 140, resin: 4, glass: 6 },
    4: { glim: 230, glass: 5, ore: 7 },
    5: { glim: 300, ore: 5, core: 1 },
  },
  // q_first_temper pays the same as its quest reward: pay one of the two (LEVELS 12, rule 4)
  firstTemperBonus: { glim: 30 },
  xp: {
    // paced so the main path alone (no Ring, no bounties) reaches L3 in Thornwood,
    // L6 in Glimmerdeep, L9 in Cinderforge and L12 on entering the Hollow
    // (LEVELS 9.4; curve 40 + 30L + 6L^2)
    thornling: 10,
    spitter: 13,
    boar: 22,
    wisp: 11,
    bat: 20,
    shardback: 44,
    frostcaster: 33,
    imp: 80,
    hound: 88,
    golem: 190,
    knight: 90,
    shade: 70,
    eliteMultiplier: 2.5,
    briarmother: 400,
    glasswarden: 1150,
    bellowsking: 1300,
    colossus: 0,
  },
  drops: {
    thornling: { glim: [1, 4], material: 'resin', materialChance: 0.25, materialCount: [1, 1], health: 0.06 },
    spitter: { glim: [2, 5], material: 'resin', materialChance: 0.25, materialCount: [1, 1], health: 0.06 },
    boar: { glim: [5, 9], material: 'resin', materialChance: 0.5, materialCount: [1, 2], health: 0.1 },
    wisp: { glim: [1, 3], material: 'resin', materialChance: 0.15, materialCount: [1, 1], health: 0.08 },
    bat: { glim: [1, 4], material: 'glass', materialChance: 0.2, materialCount: [1, 1], health: 0.06 },
    shardback: { glim: [7, 12], material: 'glass', materialChance: 0.5, materialCount: [1, 2], health: 0.1 },
    frostcaster: { glim: [5, 9], material: 'glass', materialChance: 0.35, materialCount: [1, 1], health: 0.08 },
    imp: { glim: [4, 8], material: 'ore', materialChance: 0.25, materialCount: [1, 1], health: 0.06 },
    hound: { glim: [5, 8], material: 'ore', materialChance: 0.25, materialCount: [1, 1], health: 0.08 },
    golem: { glim: [12, 20], material: 'ore', materialChance: 0.7, materialCount: [1, 2], health: 0.15 },
    knight: { glim: [10, 16], material: 'ore', materialChance: 0.4, materialCount: [1, 2], health: 0.12 },
    shade: { glim: [8, 12], material: 'glass', materialChance: 0.3, materialCount: [1, 2], health: 0.1 },
    pot: { glim: [2, 5], health: 0.1 },
    node_resin: { material: 'resin', materialChance: 1, materialCount: [1, 2] },
    node_glass: { material: 'glass', materialChance: 1, materialCount: [1, 2] },
    node_ore: { material: 'ore', materialChance: 1, materialCount: [1, 2] },
  },
  eliteDropMultiplier: 2,
  healthMote: 20, // health per mote
  deathGlimLoss: 0.1,
  /**
   * @type {{ tiers: { requires: string, reward: Record<string, number>,
   *   waves: { kind: (typeof import('../core/const.js').ENEMY_KINDS)[number], x: number, y: number,
   *     elite?: boolean }[][] }[] }}
   */
  ring: {
    tiers: [
      // core is meant for the first tier-3 win only (LEVELS 12, rule 3)
      {
        requires: 'flag:boss.briarmother.dead', // tier 1
        reward: { glim: 80, resin: 5 },
        waves: [
          [
            { kind: 'thornling', x: 6, y: 8 },
            { kind: 'thornling', x: 21, y: 8 },
            { kind: 'thornling', x: 13, y: 12 },
          ],
          [
            { kind: 'spitter', x: 4, y: 5 },
            { kind: 'spitter', x: 23, y: 5 },
            { kind: 'boar', x: 13, y: 9 },
          ],
          [
            { kind: 'thornling', x: 13, y: 13, elite: true },
            { kind: 'wisp', x: 6, y: 12 },
            { kind: 'wisp', x: 21, y: 12 },
            { kind: 'boar', x: 4, y: 10 },
          ],
        ],
      },
      {
        requires: 'flag:boss.glasswarden.dead', // tier 2
        reward: { glim: 140, glass: 6 },
        waves: [
          [
            { kind: 'bat', x: 6, y: 6 },
            { kind: 'bat', x: 21, y: 6 },
            { kind: 'bat', x: 13, y: 12 },
            { kind: 'shardback', x: 13, y: 9 },
          ],
          [
            { kind: 'frostcaster', x: 4, y: 4 },
            { kind: 'frostcaster', x: 23, y: 4 },
            { kind: 'shardback', x: 7, y: 12 },
            { kind: 'shardback', x: 20, y: 12 },
          ],
          [
            { kind: 'shardback', x: 13, y: 10, elite: true },
            { kind: 'bat', x: 5, y: 9 },
            { kind: 'bat', x: 22, y: 9 },
            { kind: 'frostcaster', x: 13, y: 14 },
            { kind: 'boar', x: 16, y: 7 },
          ],
        ],
      },
      {
        requires: 'flag:boss.bellowsking.dead', // tier 3
        reward: { glim: 220, ore: 6, core: 1 },
        waves: [
          [
            { kind: 'imp', x: 5, y: 5 },
            { kind: 'imp', x: 22, y: 5 },
            { kind: 'hound', x: 6, y: 12 },
            { kind: 'hound', x: 21, y: 12 },
          ],
          [
            { kind: 'golem', x: 13, y: 9 },
            { kind: 'imp', x: 4, y: 13 },
            { kind: 'imp', x: 23, y: 13 },
            { kind: 'frostcaster', x: 13, y: 14 },
          ],
          [
            { kind: 'hound', x: 13, y: 12, elite: true },
            { kind: 'hound', x: 5, y: 8 },
            { kind: 'hound', x: 22, y: 8 },
            { kind: 'shardback', x: 10, y: 5 },
            { kind: 'shardback', x: 17, y: 5 },
          ],
          [
            { kind: 'golem', x: 13, y: 8, elite: true },
            { kind: 'imp', x: 6, y: 13 },
            { kind: 'imp', x: 21, y: 13 },
            { kind: 'spitter', x: 4, y: 4 },
            { kind: 'spitter', x: 23, y: 4 },
          ],
        ],
      },
    ],
  },
};
