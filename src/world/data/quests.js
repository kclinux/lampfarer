// Quest and bounty logic. The text is in src/story/strings/story.js ( quest.<id>.s<n>,
// bounty.<id>.*): the step counts here match those strings, so change them together.
// Rewards are tuned in docs/LEVELS.md section 9 (economy).
import { defineQuests } from '../../core/registry.js';

defineQuests({
  // ---------------------------------------------------------------- main
  q_dark_lantern: {
    kind: 'main',
    order: 10,
    start: '',
    steps: [
      { done: 'flag:met_maren' }, // cs_arrival (or Maren's fallback talk)
      { done: 'flag:visited.tw_01' },
    ], // west out of Lantern Green
    reward: { glim: 20 },
  },
  q_root: {
    kind: 'main',
    order: 20,
    start: 'flag:met_maren',
    steps: [
      { done: 'flag:visited.tw_01' },
      { done: 'relic:kindle' }, // tw_05 chest
      { done: 'flag:boss.briarmother.dead' },
    ], // tw_08
    reward: { glim: 60, resin: 3 },
  },
  q_glass: {
    kind: 'main',
    order: 30,
    start: 'flag:boss.briarmother.dead',
    steps: [
      { done: 'flag:visited.gd_01' }, // through the bramble on hg_02's north road
      { done: 'relic:windstep' }, // gd_05 chest
      { done: 'flag:boss.glasswarden.dead' },
    ], // gd_08
    reward: { glim: 100, glass: 4 },
  },
  q_cinder: {
    kind: 'main',
    order: 40,
    start: 'flag:boss.glasswarden.dead',
    steps: [
      { done: 'flag:visited.cf_01' }, // blink the broken bridge on hg_02's east road
      { done: 'relic:prism' }, // cf_05 chest
      { done: 'flag:boss.bellowsking.dead' },
    ], // cf_08
    reward: { glim: 150, ore: 4 },
  },
  q_hollow: {
    kind: 'main',
    order: 50,
    start: 'kindlings>=3',
    steps: [
      { done: 'flag:hollow_open' }, // cs_hollow_open at hg_01's door
      { done: 'flag:visited.ho_01' },
      { done: 'flag:boss.colossus.dead' },
    ],
  },

  // ---------------------------------------------------------------- side
  q_first_temper: {
    kind: 'side',
    order: 60,
    start: 'flag:brannoch_met',
    steps: [{ done: 'flag:gear.upgraded' }],
    reward: { glim: 30 }, // = ECONOMY.firstTemperBonus; see LEVELS.md 9.6
  },
  q_moths: {
    kind: 'side',
    order: 70,
    start: 'flag:tindra_met',
    steps: [
      { done: 'flag:tindra_three', reward: { heart: 1, glim: 25 } },
      { done: 'flag:tindra_six', reward: { heart: 1, glim: 40 } },
      { done: 'flag:tindra_nine', reward: { heart: 1, glim: 60 } },
    ],
  },
  q_ring: {
    kind: 'side',
    order: 80,
    start: 'flag:fenn_met',
    steps: [
      { done: 'flag:ring.tier1' }, // the tiers pay their own rewards (ECONOMY.ring)
      { done: 'flag:ring.tier2' },
      { done: 'flag:ring.tier3' },
    ],
  },

  // ---------------------------------------------------------------- bounties (Fenn's board)
  // _1 defeat a kind, _2 break the region's nodes, _3 clear a marked room without being hit.
  // Each appears once its region is reached. Clean rooms keep their placed enemies on re-entry
  // (until cleared), so a failed try can be retried by leaving and coming back.
  b_tw_1: {
    kind: 'bounty',
    order: 110,
    start: 'flag:visited.tw_01',
    count: { event: 'enemy:dead', match: { kind: 'thornling' }, target: 12 },
    reward: { glim: 20, resin: 3 },
  },
  b_tw_2: {
    kind: 'bounty',
    order: 111,
    start: 'flag:visited.tw_01',
    count: { event: 'node:break', match: { kind: 'resin' }, target: 6 },
    reward: { glim: 15, resin: 4 },
  },
  b_tw_3: {
    kind: 'bounty',
    order: 112,
    start: 'flag:visited.tw_03',
    clean: { room: 'tw_03' },
    reward: { glim: 30, resin: 4 },
  },

  b_gd_1: {
    kind: 'bounty',
    order: 120,
    start: 'flag:visited.gd_01',
    count: { event: 'enemy:dead', match: { kind: 'shardback' }, target: 4 },
    reward: { glim: 30, glass: 3 },
  },
  b_gd_2: {
    kind: 'bounty',
    order: 121,
    start: 'flag:visited.gd_01',
    count: { event: 'node:break', match: { kind: 'glass' }, target: 6 },
    reward: { glim: 25, glass: 4 },
  },
  b_gd_3: {
    kind: 'bounty',
    order: 122,
    start: 'flag:visited.gd_03',
    clean: { room: 'gd_03' },
    reward: { glim: 45, glass: 5 },
  },

  b_cf_1: {
    kind: 'bounty',
    order: 130,
    start: 'flag:visited.cf_01',
    count: { event: 'enemy:dead', match: { kind: 'hound' }, target: 8 },
    reward: { glim: 40, ore: 3 },
  },
  b_cf_2: {
    kind: 'bounty',
    order: 131,
    start: 'flag:visited.cf_01',
    count: { event: 'node:break', match: { kind: 'ore' }, target: 6 },
    reward: { glim: 35, ore: 4 },
  },
  b_cf_3: {
    kind: 'bounty',
    order: 132,
    start: 'flag:visited.cf_03',
    clean: { room: 'cf_03' },
    reward: { glim: 60, ore: 5 },
  },
});
