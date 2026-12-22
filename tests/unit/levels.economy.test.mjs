// Levels: economy tables, XP pacing, quests and the Ember Ring.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ECONOMY } from '../../src/world/economy.js';
import { Registry } from '../../src/core/registry.js';
import '../../src/world/data/quests.js';
import * as puzzleCore from '../../src/world/puzzle-core.js';
import { pacing, meetsTargets, loadRoomDefinitions, xpFor, levelAt, xpToNext } from '../../tools/lib/solver/pacing.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rooms = await loadRoomDefinitions();

test('the pacing curve matches DESIGN (40 + 30L + 6L^2, cap 15)', () => {
  assert.equal(xpToNext(1), 76);
  assert.equal(xpFor(12), 5456);
  assert.equal(levelAt(5455), 11);
  assert.equal(levelAt(5456), 12);
  assert.equal(levelAt(1e9), 15);
});

test('the main path alone (no Ring, no bounties) reaches L3 in Thornwood, L6 in Glimmerdeep, L9 in Cinderforge, L12 entering the Hollow', () => {
  const { checkpoints } = pacing(ECONOMY, rooms, { ring: false, bounties: false });
  assert.deepEqual(
    meetsTargets(checkpoints),
    { 'tw': true, 'gd': true, 'cf': true, 'hollow': true },
    JSON.stringify(checkpoints),
  );
});

test('the Ring and the bounties stay worth doing, and the full pass stays under the cap before the Colossus', () => {
  const main = pacing(ECONOMY, rooms, { ring: false, bounties: false }).checkpoints;
  const full = pacing(ECONOMY, rooms).checkpoints;
  assert.ok(levelAt(full.hollow.enter) >= levelAt(main.hollow.enter) + 1, 'at least one level ahead');
  assert.ok(full.hollow.colossus);
  assert.ok(full.hollow.colossus < xpFor(15), JSON.stringify(full.hollow));
});

test('every enemy kind and boss has XP; the Colossus gives none', () => {
  for (const kind of /** @type {const} */ ([
    'thornling',
    'spitter',
    'boar',
    'wisp',
    'bat',
    'shardback',
    'frostcaster',
    'imp',
    'hound',
    'golem',
    'knight',
    'shade',
  ])) {
    assert.ok(Number.isInteger(ECONOMY.xp[kind]) && ECONOMY.xp[kind] > 0, kind);
    assert.ok(ECONOMY.drops[kind], kind + ' drops');
  }
  const bosses = /** @type {const} */ (['briarmother', 'glasswarden', 'bellowsking']);
  for (const boss of bosses) assert.ok(ECONOMY.xp[boss] > 0, boss);
  assert.equal(ECONOMY.xp.colossus, 0);
});

test('firstTemperBonus is the same loot as q_first_temper pays', () => {
  const quest = Registry.get('quest', 'q_first_temper');
  assert.ok(quest, 'q_first_temper is defined');
  assert.deepEqual(ECONOMY.firstTemperBonus, quest.reward);
});

test('upgrade costs rise with level and the Ember core is only asked for at level 5', () => {
  let last = 0;
  for (const level of /** @type {const} */ ([2, 3, 4, 5])) {
    const cost = ECONOMY.upgrade[level];
    assert.ok(cost.glim > last, `glim rises at ${level}`);
    last = cost.glim;
    assert.equal(!!(/** @type {{ core?: number }} only level 5 names a core */ (cost).core), level === 5);
  }
});

test('Ring tiers: one per boss, only tier 3 pays a core, every spawn on free floor', () => {
  const tiers = ECONOMY.ring.tiers;
  assert.deepEqual(
    tiers.map((tier) => tier.requires),
    ['flag:boss.briarmother.dead', 'flag:boss.glasswarden.dead', 'flag:boss.bellowsking.dead'],
  );
  assert.deepEqual(
    tiers.map((tier) => !!tier.reward.core),
    [false, false, true],
  );
  const state = puzzleCore.createState(rooms.hg_ring, {});
  for (const tier of tiers) {
    for (const wave of tier.waves) {
      for (const spawn of wave) {
        assert.ok(puzzleCore.walkable(state, spawn.x, spawn.y), `${spawn.kind} at ${spawn.x},${spawn.y}`);
        assert.ok(ECONOMY.xp[spawn.kind] > 0, spawn.kind);
      }
    }
  }
});

test('bounties and quests: the kill bounties ask for kinds that exist in their region', () => {
  const want = { b_tw_1: 'thornling', b_gd_1: 'shardback', b_cf_1: 'hound' };
  for (const [id, kind] of Object.entries(want)) {
    const quest = Registry.get('quest', id);
    assert.ok(quest, id);
    assert.equal(quest.kind, 'bounty');
    assert.ok(quest.count && quest.count.match, id + ' counts a match');
    assert.equal(quest.count.match.kind, kind);
    const region = id.slice(2, 4);
    const placed = Object.values(rooms)
      .filter((room) => room.id.startsWith(region + '_'))
      .some((room) =>
        (room.objects || []).some(
          (/** @type {{ kind?: string, waves?: { kind: string }[][] }} */ object) =>
            object.kind === kind || (object.waves || []).flat().some((spawn) => spawn.kind === kind),
        ),
      );
    assert.ok(placed, `${kind} in ${region}`);
  }
  assert.ok(ROOT);
});
