// Bosses: the four fights without a page. The boss definitions match DESIGN 8 and STORY 11.4; the attack slots
// of _common.js warn before they hurt (and refuse a warning under 0.5 s); and each boss, run headless in its arena
// copy for 40 s against a hero who stands still, hurts only through warned attacks, raises no error, and keeps its
// lasting hazards and parts tidy when it falls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from '../../src/core/const.js';
import { Registry, defineRoom } from '../../src/core/registry.js';
import { Log } from '../../src/core/errors.js';
import { Events } from '../../src/core/events.js';
import { Game, State } from '../../src/game/state.js';
import { Progress } from '../../src/game/progress.js';
import { Entities } from '../../src/game/entities.js';
import { Combat } from '../../src/game/combat.js';
import { Boss } from '../../src/game/boss.js';
import { Play } from '../../src/game/play.js';
import { Hero } from '../../src/game/hero/hero.js';
import { Attack, Fair, kindled, WARN_MIN } from '../../src/game/bosses/_common.js';
import { TextDraw } from '../../src/gfx/text.js';
import { fakeContext } from './gfx.lib.mjs';
import '../../src/game/bosses/zz_bo_proof.js';
import '../../src/game/bosses/briarmother/briarmother.js';
import '../../src/game/bosses/glasswarden/glasswarden.js';
import '../../src/game/bosses/bellowsking/bellowsking.js';
import '../../src/game/bosses/colossus/colossus.js';
import thornwoodArena from '../../src/world/rooms/zz_bo_tw.js';
import glimmerdeepArena from '../../src/world/rooms/zz_bo_gd.js';
import cinderforgeArena from '../../src/world/rooms/zz_bo_cf.js';
import hollowArena from '../../src/world/rooms/zz_bo_ho.js';

Log.quiet = true;
Play.headless = true;
for (const roomDefinition of [thornwoodArena, glimmerdeepArena, cinderforgeArena, hollowArena]) {
  if (!Registry.has('room', roomDefinition.id)) defineRoom(roomDefinition);
}

/** @typedef {import('../../src/game/bosses/_common.js').BossData} BossData */
/**
 * The boss in a fight, as the attack helpers see it: its data made, and with it the proof boss's attack timer.
 * @param {import('../../src/game/boss.js').BossFight} fight the fight
 * @returns {import('../../src/game/entities.js').Entity<BossData & { cd?: number }>} the boss entity
 */
function bossOf(fight) {
  assert.ok(fight.entity.data, fight.kind + ' has made its data');
  return /** @type {import('../../src/game/entities.js').Entity<BossData & { cd?: number }>} */ (fight.entity); // as just asserted
}

/**
 * A new game, seed 5, started in a room.
 * @param {string} roomId the room
 * @returns {import('../../src/world/room.js').Room | null} the room in play
 */
function fresh(roomId) {
  State.newGame({ seed: 5 });
  Game.pos.room = roomId;
  Game.pos.spawn = 'default';
  Game.respawn.room = roomId;
  Game.respawn.spawn = 'default';
  assert.equal(Play.start(), true);
  return Play.room;
}
/** @param {number} seconds seconds of play to simulate */
function simulate(seconds) {
  for (let i = 0; i < Math.round(seconds * 60); i++) Play.simulate();
}
/**
 * @param {number} from an index into Log.errors
 * @returns {typeof Log.errors} the errors logged since, of type 'error'
 */
function errorsSince(from) {
  return Log.errors.slice(from).filter((error) => error.type === 'error');
}

test('the four bosses are defined as DESIGN 8, STORY 11.4 and LEVELS 5.2 say', () => {
  const want = {
    briarmother: {
      bars: [1300],
      phaseAt: [0.5],
      intro: 'cs_briarmother_intro',
      defeat: 'cs_briarmother_defeat',
      kindling: 'root',
    },
    glasswarden: {
      bars: [1100],
      phaseAt: [0.5],
      intro: 'cs_glasswarden_intro',
      defeat: 'cs_glasswarden_defeat',
      kindling: 'glass',
    },
    bellowsking: {
      bars: [1700],
      phaseAt: [0.5],
      intro: 'cs_bellowsking_intro',
      defeat: 'cs_bellowsking_defeat',
      kindling: 'cinder',
    },
    colossus: {
      bars: [1200, 1400, 1600],
      phaseAt: [],
      intro: 'cs_colossus_intro',
      defeat: 'cs_ending',
      kindling: undefined,
    },
  };
  for (const [kind, wanted] of Object.entries(want)) {
    const definition = Registry.get('boss', kind);
    assert.ok(definition, kind);
    assert.deepEqual(definition.bars, wanted.bars, kind + ' health');
    assert.deepEqual(definition.phaseAt, wanted.phaseAt, kind + ' phases');
    assert.equal(definition.intro, wanted.intro);
    assert.equal(definition.defeat, wanted.defeat);
    assert.ok(definition.reward, kind + ' has a reward');
    assert.equal(definition.reward.kindling, wanted.kindling);
    assert.equal(definition.nameKey, 'boss.' + kind + '.name');
    for (const method of /** @type {const} */ ([
      'init',
      'update',
      'fire',
      'onHit',
      'onPhase',
      'onDeath',
      'draw',
      'botAim',
    ])) {
      assert.equal(typeof definition[method], 'function', kind + '.' + method);
    }
    assert.ok(!definition.contact, kind + ': no contact damage (a touch is not a telegraphed attack)');
  }
  const colossus = Registry.get('boss', 'colossus');
  assert.ok(colossus, 'colossus');
  assert.deepEqual(colossus.barCutscenes, [null, 'cs_colossus_phase2', 'cs_colossus_phase3']);
});

test('each test arena is a copy of its real arena: only the id, where its exit leads and the map position differ', async () => {
  for (const [copy, real] of /** @type {[typeof thornwoodArena, string][]} */ ([
    [thornwoodArena, 'tw_08'],
    [glimmerdeepArena, 'gd_08'],
    [cinderforgeArena, 'cf_08'],
    [hollowArena, 'ho_03'],
  ])) {
    const realRoom = (await import('../../src/world/rooms/' + real + '.js')).default;
    const same = (/** @type {{ objects: { type: string }[] }} */ room) => ({
      ...room,
      id: undefined,
      map: undefined,
      objects: room.objects.map((object) =>
        object.type === 'exit' ? { ...object, to: undefined, spawn: undefined } : object,
      ),
    });
    assert.deepEqual(same(copy), same(realRoom), copy.id + ' against ' + real);
    // A copy has no map field to read: the type says so, and the test checks it.
    assert.equal(/** @type {{ map?: unknown }} */ (copy).map, undefined, copy.id + ' is on no map');
  }
});

test("the proof boss's cutscenes give each wait its seconds in `t`, the field the runner reads", () => {
  for (const id of ['zz_bo_proof_intro', 'zz_bo_proof_defeat']) {
    const definition = Registry.get('cutscene', id);
    assert.ok(definition && definition.steps, id + ' is a scene');
    for (const step of definition.steps) {
      if (step.do === 'wait') {
        assert.equal(typeof step.duration, 'number', id + ': a wait without `duration` waits 0 s');
      }
    }
  }
});

test('an attack slot warns first, hurts only inside its shape, and refuses a warning under 0.5 s', () => {
  fresh('zz_bo_proof');
  // past the kernel's entry grace: nothing harms the hero in the first second in a room (ARCHITECTURE 3.13)
  simulate(1.1);
  const fight = Boss.active;
  assert.ok(fight && fight.kind === 'zz_bo_proof');
  const boss = bossOf(fight),
    hero = Entities.hero;
  Attack.cancelAll(boss, true);
  boss.data.cd = 99;
  Hero.place(7.5 * TILE, 8.5 * TILE);
  assert.ok(hero);
  const hp0 = hero.hp,
    short0 = Fair.short;
  const slot = Attack.circle(boss, 'test', hero.x, hero.y, 50, 0.6, 7);
  assert.ok(slot);
  assert.equal(slot.warn, 0.6);
  simulate(0.55);
  assert.equal(hero.hp, hp0, 'no harm while it warns');
  simulate(0.1);
  assert.ok(hero.hp < hp0, 'harm when the warning ends');
  hero.invuln = 0;
  const hp1 = hero.hp;
  Attack.circle(boss, 'miss', hero.x + 200, hero.y, 50, 0.6, 7);
  simulate(0.8);
  assert.equal(hero.hp, hp1, 'outside the shape: no harm');
  const quickSlot = Attack.circle(boss, 'quick', hero.x + 200, hero.y, 50, 0.2, 7);
  assert.ok(quickSlot);
  assert.equal(quickSlot.warn, WARN_MIN, 'raised to 0.5 s');
  assert.equal(Fair.short, short0 + 1, 'and recorded');
  Attack.cancelAll(boss, true);
  assert.equal(Attack.busy(boss), 0);
});

test('kindled: Kindle shots and their burn only', () => {
  assert.equal(kindled({ kind: 'burn' }), true);
  assert.equal(kindled({ kind: 'shot', status: { burn: [2, 3] } }), true);
  assert.equal(kindled({ kind: 'shot', status: null }), false);
  assert.equal(kindled({ kind: 'melee' }), false);
  assert.equal(kindled(null), false);
});

test('a boss draws no name card of its own, on a first meeting or a return: the kernel card cue is the one owner', () => {
  /** @type {unknown[]} */
  const drawn = [];
  const draw = TextDraw.draw;
  TextDraw.draw = (ctx, text) => {
    drawn.push(String(text));
  };
  const arenas = [
    ['briarmother', 'zz_bo_tw'],
    ['glasswarden', 'zz_bo_gd'],
    ['bellowsking', 'zz_bo_cf'],
    ['colossus', 'zz_bo_ho'],
  ];
  // Each arena twice: a first meeting, and a return (the boss seen before).
  const cases = arenas.flatMap(([kind, room]) =>
    [false, true].map((met) => /** @type {[string, string, boolean]} */ ([kind, room, met])),
  );
  try {
    for (const [kind, room, met] of cases) {
      State.newGame({ seed: 5 });
      if (met) Game.flags.add('boss.' + kind + '.seen');
      Game.pos.room = room;
      Game.pos.spawn = 'default';
      assert.equal(Play.start(), true);
      assert.ok(Boss.active);
      const boss = Boss.active.entity,
        ctx = fakeContext();
      // The overlay layer (11), where a card over the fight would be drawn, for the card's second and more.
      for (let i = 0; i < 120; i++) {
        Play.simulate();
        assert.ok(boss.def);
        if (boss.def.drawOver) boss.def.drawOver(ctx, boss, 1); // as the renderer calls it, at a whole step
      }
      assert.deepEqual(drawn, [], kind + (met ? ' met again' : ' first met') + ': text drawn by the boss');
    }
  } finally {
    TextDraw.draw = draw;
  }
});

for (const [kind, room] of [
  ['briarmother', 'zz_bo_tw'],
  ['glasswarden', 'zz_bo_gd'],
  ['bellowsking', 'zz_bo_cf'],
  ['colossus', 'zz_bo_ho'],
]) {
  test(kind + ': standing still, every hurt was warned; phases advance; it falls cleanly', () => {
    fresh(room);
    Progress.grantRelic('kindle');
    Progress.grantRelic('windstep');
    Progress.grantRelic('prism');
    const log0 = Log.errors.length;
    let hurts = 0;
    /** @type {unknown[]} */
    const bad = [];
    const off = Events.on('hero:hurt', (payload) => {
      hurts++;
      if (payload.kind === 'shot') {
        if (!(Fair.minVolleyWarn >= 0.5)) bad.push('shot');
      } else if (!Fair.pending || Fair.pending.warn < 0.5) bad.push(payload.kind);
    });
    try {
      simulate(0.5);
      const fight = Boss.active;
      assert.ok(fight && fight.kind === kind, kind + ' is active');
      const phases = fight.phases;
      for (let phase = 1; phase <= phases; phase++) {
        if (phase > 1) {
          const per = fight.phaseAt.length + 1,
            bar = Math.floor((phase - 1) / per);
          while (fight.bar < bar) Combat.kill(fight.entity, { kind: 'skill' });
          if ((phase - 1) % per > 0) fight.entity.hp = Math.floor(fight.entity.maxHp * fight.phaseAt[0]) - 1;
          simulate(1);
          assert.equal(fight.phase, phase, kind + ' phase ' + phase);
        }
        for (let i = 0; i < 40 / phases; i++) {
          simulate(1);
          Progress.heal('full');
        }
      }
      assert.ok(hurts > 0, kind + ' attacks');
      assert.deepEqual(bad, [], kind + ': unwarned hurts');
      // fall: every part and every lasting hazard goes with it
      const boss = fight.entity;
      fight.bar = fight.bars.length - 1;
      Combat.kill(boss, { kind: 'skill' });
      simulate(4);
      assert.equal(Boss.active, null, kind + ' gone');
      assert.equal(Entities.enemies.filter((enemy) => !enemy.dead && enemy.owner === boss).length, 0, 'no parts left');
      assert.ok(boss.data);
      assert.equal(boss.data.atk.filter((slot) => slot.on).length, 0, 'no attack left running');
      assert.ok(Game.flags.has('boss.' + kind + '.dead'));
      assert.deepEqual(
        errorsSince(log0).map((error) => error.msg),
        [],
        kind + ' errors',
      );
    } finally {
      off();
    }
  });
}

test('the blow that empties the last bar clears every warned attack and its telegraph at once (not 1.5 s later)', async () => {
  const { Telegraph } = await import('../../src/gfx/telegraph.js');
  fresh('zz_bo_proof');
  simulate(0.2);
  const fight = Boss.active;
  assert.ok(fight);
  const boss = bossOf(fight),
    hero = Entities.hero;
  fight.bar = fight.bars.length - 1;
  assert.ok(hero);
  Attack.circle(boss, 'late', hero.x + 200, hero.y, 50, 1.5, 7);
  assert.ok(Attack.busy(boss) > 0 && Telegraph.count > 0);
  boss.hp = 1;
  Combat.damage(boss, 50, { kind: 'shot', src: hero, x: boss.x, y: boss.y, dx: 0, dy: -1 });
  assert.equal(Attack.busy(boss), 0, 'no slot left');
  assert.equal(Telegraph.count, 0, 'no telegraph left on screen');
  simulate(3);
  assert.equal(Boss.active, null);
});
