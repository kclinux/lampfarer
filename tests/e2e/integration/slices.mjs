// The playthrough, in slices. Each slice plays on from where the one before
// stopped, with the bot of bot.mjs. Slice one: the title, character creation, Hearthglade and the Thornwood, up to the
// first region gate.
import assert from 'node:assert/strict';
import { pageCaller, groupCaller, need, placed, read } from '../lib/scenario.mjs';

/** @typedef {import('./bot.mjs').Bot} Bot */
/** @typedef {import('../lib/scenario.mjs').BossFight} BossFight */
/** @typedef {import('../lib/scenario.mjs').BossReport} BossReport */
/** @typedef {import('./bot.mjs').FightTotal} FightTotal */
/** @typedef {import('../lib/scenario.mjs').PageState} PageState */
/** @typedef {keyof import('../lib/scenario.mjs').PageState['gear']} GearSlot */
/**
 * The options of a fight room: those of bot.fight, and what to do when a fight stalls.
 * @typedef {{ waves?: boolean, max?: number, calm?: number, keep?: number, ring?: boolean,
 *   stall?: (fight: FightTotal) => Promise<void> }} RoomFightOptions
 */

/** @type {Record<string, string>} */
const NAMES = { emberwright: 'Ash Vale', gladewatch: 'Wren Holt', stonewarden: 'Bram Tor' };

/**
 * Steps the game until a boss fight is under way (or `steps` have passed).
 * @param {Bot} bot the bot
 * @param {number} steps the most steps to take
 * @returns {Promise<number>} the steps taken, -1 when none started
 */
const bossUp = (bot, steps) =>
  pageCaller(bot.evaluate)(
    (LF, stepLimit) =>
      LF.stepUntil((/** @type {PageState} */ state) => state.mode === 'playing' && !!state.boss, stepLimit),
    steps,
  );

// Fight until the room is won. If the hero falls, the fall is counted and the room is tried again from where the game
// puts the hero back (the last Waystone or the village): the bot walks back by the same road.
/** @type {(bot: Bot, label: string, road: () => Promise<void>, options?: RoomFightOptions) => Promise<FightTotal>} */
async function fightRoom(bot, label, road, options) {
  for (let tries = 0; tries < 4; tries++) {
    const fight = await bot.fight(label + (tries ? ' (try ' + (tries + 1) + ')' : ''), options);
    if (fight.won) return fight;
    if (fight.left) {
      bot.log(label + ': ' + fight.why + ' in the middle of the fight; walking back in');
      bot.leftRooms = (bot.leftRooms || 0) + 1;
      await bot.settle('after leaving');
      await bot.sync();
      await road();
      continue;
    }
    if (!fight.dead && options && options.stall && tries < 2) {
      await options.stall(fight);
      continue;
    }
    assert.ok(fight.dead, label + ': the fight ended neither won nor lost: ' + fight.why);
    bot.deaths = (bot.deaths || 0) + 1;
    // the death screen: carry on
    await bot.evaluate('LF.step(120)');
    const uiState = await bot.ui();
    bot.log(
      'the hero fell in ' +
        label +
        ' (fall ' +
        bot.deaths +
        '); screens ' +
        JSON.stringify(uiState.open) +
        ' widgets ' +
        JSON.stringify(uiState.widgets.map((widget) => widget.id)),
    );
    const onward = uiState.widgets.find((widget) => /^(again|retry|rise|continue|respawn|ok)$/.test(widget.id));
    if (onward) await bot.act(onward.id);
    else await bot.evaluate('(LF.input.press("confirm", 1), LF.step(10))');
    await bot.settle('after a fall');
    await bot.sync();
    await road();
  }
  // assert.fail, written as a throw so that the function visibly ends here
  throw new assert.AssertionError({ message: label + ': the hero fell four times', operator: 'fail' });
}

/**
 * Slice one: the title, character creation, Hearthglade and the Thornwood, up to the first region gate.
 * @param {Bot} bot a bot from makeBot on a fresh page
 * @returns {Promise<Bot>} the same bot
 */
export async function sliceOne(bot) {
  const { evaluate, log } = bot;
  const walk = async (/** @type {string[]} */ to) => {
    for (const roomId of to) await bot.go(roomId);
  };

  // ---- the title and character creation, then the arrival scene, watched
  await bot.newGame(NAMES[bot.heroClass]);
  let state = await bot.play();
  assert.equal(state.room.id, 'hg_01', 'the game starts on Lantern Green');
  await bot.shot('02-arrival');

  // ---- Hearthglade: Maren, Fenn, the board, the Waystone; Smithy Lane: Brannoch, Tindra, the two closed roads
  await bot.talk('maren');
  await bot.talk('fenn');
  const startRoom = need(await bot.sync(), 'the room the hero is in');
  const stone = placed(
    startRoom.objects.find((object) => object.type === 'waystone'),
    'a waystone in the room',
  );
  assert.ok(await bot.use(stone.x, stone.y, 'waystone'), 'the Waystone on Lantern Green can be used');
  await bot.settle('after the Waystone');
  const board = placed(
    startRoom.objects.find((object) => object.type === 'sign' && object.opens === 'board'),
    'a sign in the room',
  );
  assert.ok(await bot.use(board.x, board.y, 'sign'), 'the notice board can be read');
  assert.equal((await bot.ui()).top, 'board', 'the board opens');
  await bot.shot('03-board');
  await bot.act('back');
  await bot.go('hg_02');
  await bot.talk('brannoch');
  await bot.talk('tindra');
  assert.ok(await bot.pageBotCall('walkTo', 8, 5, 2400), 'walk up the Glimmerdeep road');
  assert.ok(await bot.pageBotCall('walkTo', 21, 8, 2400), 'walk to the broken bridge');
  await bot.harvest(['pot']);
  state = await bot.play();
  for (const flag of [
    'met_maren',
    'fenn_met',
    'brannoch_met',
    'tindra_met',
    'seen.bramble_road',
    'seen.broken_bridge',
  ]) {
    assert.ok(
      state.flags.includes(flag),
      'flag ' + flag + ' is set in Hearthglade (flags: ' + state.flags.join(' ') + ')',
    );
  }
  await bot.go('hg_01');

  // ---- the Thornwood, room by room on the main path
  const back = {
    tw_01: () => walk(['tw_01']),
    tw_03: () => walk(['tw_01', 'tw_02', 'tw_03']),
    tw_07: async () => {
      if ((await bot.play()).room.id !== 'tw_07') {
        await walk(['tw_01', 'tw_02', 'tw_03', 'tw_04', 'tw_05', 'tw_06', 'tw_07']);
      }
    },
  };
  await bot.go('tw_01');
  await fightRoom(bot, 'tw_01', back.tw_01);
  await bot.harvest();
  await bot.loot();
  await bot.go('tw_02');
  await bot.solve();
  await bot.go('tw_03');
  await fightRoom(bot, 'tw_03', back.tw_03);
  await bot.harvest();
  await bot.loot();
  await bot.go('tw_04');
  await bot.solve();
  await bot.go('tw_05');
  // the Kindle chest, and the scene that follows it
  const chestRoom = need(await bot.sync(), 'the room the hero is in');
  const chest = placed(
    chestRoom.objects.find((object) => object.type === 'chest' && object.loot && object.loot.relic === 'kindle'),
    'a chest in the room',
  );
  const spawn = [(await bot.play()).hero.tx, (await bot.play()).hero.ty];
  assert.ok(await bot.use(chest.x, chest.y, 'chest'), 'the Kindle chest opens');
  await evaluate('LF.step(60)');
  await bot.settle('the Kindle scene');
  state = await bot.play();
  assert.equal(state.relics.kindle, true, 'the hero holds Kindle');
  assert.ok(state.flags.includes('cs.cs_relic_kindle'), 'the Kindle scene played');
  await bot.loot();
  await bot.solve({ at: spawn });
  await bot.go('tw_06');
  await bot.solve();
  await bot.go('tw_07');
  // the Waystone first (it stands before the waves), so a fall comes back here
  const stoneRoom = need(await bot.sync(), 'the room the hero is in');
  const waystone = placed(
    stoneRoom.objects.find((object) => object.type === 'waystone'),
    'a waystone in the room',
  );
  await fightRoom(bot, 'tw_07 waves', back.tw_07);
  assert.ok(await bot.use(waystone.x, waystone.y, 'waystone'), 'the Waystone at Briarwatch can be used');
  await bot.settle('after the Waystone');
  await bot.harvest();
  await bot.loot();
  await bot.spend('vigor');
  await bot.gate('tw_07, before the Briarmother');

  // ---- the Briarmother: the scripted boss bot, no help
  await bot.go('tw_08');
  state = await bot.play();
  assert.ok(
    state.boss && state.boss.kind === 'briarmother',
    'the Briarmother is here (boss: ' + JSON.stringify(state.boss) + ')',
  );
  await evaluate('LF.extensions.bo.watch()');
  /** @type {BossFight} */
  let fight = await read(evaluate, 'LF.extensions.bo.fight(60 * 60 * 6, {})');
  /** @type {BossReport} */
  let report = await read(evaluate, 'LF.extensions.bo.report()');
  log(
    'briarmother, no healing: ' +
      JSON.stringify(fight) +
      ' hurts ' +
      JSON.stringify(report.kinds) +
      ' hero ' +
      JSON.stringify((await bot.numbers()).hp),
  );
  bot.boss = bot.boss || {};
  bot.boss.briarmother = { honest: fight };
  if (!fight.won) {
    // the hero fell or time ran out: tests/e2e/bosses.fights.mjs heals the hero below 60%; do as it does, and say so
    const uiState = await bot.ui();
    log(
      'briarmother: not won without healing (mode ' +
        (await evaluate('LF.play.mode()')) +
        ', screens ' +
        JSON.stringify(uiState.open) +
        ')',
    );
    bot.eased.push(
      'Briarmother: the scripted bot did not win without help (' +
        JSON.stringify(fight) +
        '); the fight was replayed with the hero healed whenever below 60%, as tests/e2e/bosses.fights.mjs does',
    );
    bot.deaths = (bot.deaths || 0) + 1;
    await evaluate('LF.step(120)');
    const onward = (await bot.ui()).widgets.find((widget) =>
      /^(again|retry|rise|continue|respawn|ok)$/.test(widget.id),
    );
    if (onward) await bot.act(onward.id);
    else await evaluate('(LF.input.press("confirm", 1), LF.step(10))');
    await bot.settle('after the fall to the Briarmother');
    await bot.sync();
    if ((await bot.play()).room.id !== 'tw_07') await back.tw_07();
    await bot.go('tw_08');
    await evaluate('LF.extensions.bo.watch()');
    assert.ok((await bossUp(bot, 1800)) >= 0, 'the Briarmother fight starts again');
    fight = await read(evaluate, 'LF.extensions.bo.fight(60 * 60 * 8, { heal: true })');
    report = await read(evaluate, 'LF.extensions.bo.report()');
    log('briarmother, healed below 60%: ' + JSON.stringify(fight));
    bot.boss.briarmother.healed = fight;
  }
  assert.ok(fight.won, 'the Briarmother is beaten: ' + JSON.stringify(fight));
  // Hurts the bosses' own record calls unwarned are reported, not failed here: whether a touch of the boss's body
  // needs a warning is an open design question, not a test failure.
  bot.boss.briarmother.unwarned = report.unfair;
  if (report.unfair.length || report.short) {
    log(
      'briarmother: hurts the fairness record calls unwarned: ' +
        JSON.stringify(report.unfair) +
        ', short warnings ' +
        report.short,
    );
  }
  await bot.settle('the Briarmother defeat scene');
  state = await bot.play();
  assert.ok(state.flags.includes('boss.briarmother.dead'), 'boss.briarmother.dead is set');
  assert.ok(state.flags.includes('cs.cs_briarmother_defeat'), 'the defeat scene played');
  assert.equal(state.kindlings.root, true, 'the Root Kindling is held: ' + JSON.stringify(state.kindlings));
  assert.equal(state.quests.q_root.state, 'done', 'q_root is done');
  await bot.spend('vigor');

  // ---- back to the village: the short way through the burnt bramble, the chest behind it, then home on foot
  await bot.go('tw_07');
  await bot.harvest();
  const stoneRoomAgain = need(await bot.sync(), 'the room the hero is in');
  const waystoneAgain = placed(
    stoneRoomAgain.objects.find((object) => object.type === 'waystone'),
    'a waystone in the room',
  );
  assert.ok(await bot.use(waystoneAgain.x, waystoneAgain.y, 'waystone'), 'the Waystone at Briarwatch, again');
  assert.equal((await bot.ui()).top, 'waystone', 'the Waystone screen offers travel');
  await bot.shot('04-waystone');
  const list = (await bot.ui()).widgets.find((widget) => widget.id === 'travel');
  assert.ok(list, 'the Waystone lists the other Waystone (Lantern Green)');
  await bot.act('travel', 0);
  await bot.settle('fast travel');
  state = await bot.play();
  assert.equal(state.room.id, 'hg_01', 'fast travel leads to Lantern Green');
  await bot.sync();

  // ---- the smith: one temper; the board: one bounty done
  await bot.go('hg_02');
  const before = await bot.numbers();
  const said = await bot.talk('brannoch', true);
  let uiState = await bot.ui();
  if (uiState.top !== 'smith') {
    const smithyRoom = need(await bot.sync(), 'the room the hero is in');
    const sign = placed(
      smithyRoom.objects.find((object) => object.type === 'sign' && object.opens === 'smith'),
      'a sign in the room',
    );
    assert.ok(await bot.use(sign.x, sign.y, 'sign'), 'the forge sign opens the smith');
    uiState = await bot.ui();
  }
  assert.equal(uiState.top, 'smith', 'the smith screen is open (after ' + said + ')');
  await bot.shot('05-smith');
  const slot = /** @type {GearSlot[]} */ (['focus', 'mantle', 'greaves', 'lantern']).find((slotName) => {
    const widget = uiState.widgets.find((item) => item.id === 'up_' + slotName);
    return widget && !widget.disabled;
  });
  assert.ok(
    slot,
    'a piece of gear can be tempered with Glim ' +
      before.res.glim +
      ' and resin ' +
      before.res.resin +
      ': ' +
      JSON.stringify(uiState.widgets.map((widget) => widget.id + (widget.disabled ? ' (off)' : ''))),
  );
  await bot.saveWatch('before the first temper');
  await bot.act('up_' + slot);
  await bot.evaluate('LF.step(30)');
  await bot.saveWatch('temper ' + slot + ' (the first)');
  await bot.act('back');
  const after = await bot.numbers();
  assert.equal(after.gear[slot], before.gear[slot] + 1, slot + ' went up a level');
  assert.ok(after.flags.includes('gear.upgraded'), 'gear.upgraded is set');
  assert.equal(after.quests.q_first_temper.state, 'done', 'q_first_temper is done');
  log(
    'tempered ' +
      slot +
      ' to level ' +
      after.gear[slot] +
      ': Glim ' +
      before.res.glim +
      ' -> ' +
      after.res.glim +
      ', resin ' +
      before.res.resin +
      ' -> ' +
      after.res.resin,
  );
  await bot.talk('tindra');
  await bot.go('hg_01');
  await bot.talk('maren');
  const bounties = Object.entries(after.quests)
    .filter(([id, quest]) => /^b_/.test(id) && quest.state === 'done')
    .map(([id]) => id);
  assert.ok(
    bounties.length >= 1,
    'at least one bounty is done: ' +
      JSON.stringify(Object.fromEntries(Object.entries(after.quests).filter(([id]) => /^b_/.test(id)))),
  );
  log('bounties done: ' + bounties.join(', '));
  assert.ok(
    (after.level >= 2 && (bot.talents || 0) + after.hero.talents.length >= 1) || after.level < 3,
    'a level-up and a talent',
  );
  assert.ok(
    after.hero.talents.length >= 1,
    'a talent was taken (level ' + after.level + ', talents ' + JSON.stringify(after.hero.talents) + ')',
  );

  // ---- save, reload the page, load: the same place and the same numbers
  await bot.reloadAndCompare('Lantern Green after the Thornwood');
  await bot.gate('end of the Thornwood (the Glimmerdeep road)');
  await bot.noErrors('at the end of slice one');
  /** @type {string[]} */
  const missing = await read(evaluate, 'LF.missing.slice()');
  assert.deepEqual(missing, [], 'nothing fell back to a placeholder in slice one');
  return bot;
}

// The death screen, after a fall: carry on from where the game puts the hero.
/** @type {(bot: Bot, what: string) => Promise<void>} */
async function rise(bot, what) {
  bot.deaths = (bot.deaths || 0) + 1;
  await bot.evaluate('LF.step(120)');
  const uiState = await bot.ui();
  const onward = uiState.widgets.find((widget) => /^(again|retry|rise|continue|respawn|ok)$/.test(widget.id));
  bot.log(
    'the hero fell (' +
      what +
      ', fall ' +
      bot.deaths +
      '); screens ' +
      JSON.stringify(uiState.open) +
      ' widgets ' +
      JSON.stringify(uiState.widgets.map((widget) => widget.id)),
  );
  if (onward) await bot.act(onward.id);
  else await bot.evaluate('(LF.input.press("confirm", 1), LF.step(10))');
  await bot.settle('after a fall');
  await bot.sync();
}

/**
 * One tier of the Ember Ring, from its sign in hg_ring; a fall is risen from and the tier tried again, three times
 * at most. The hero must be in hg_ring.
 * @param {Bot} bot the bot
 * @param {number} tier the tier, 1 to 3
 * @returns {Promise<import('./bot.mjs').FightTotal>} the winning fight's record
 */
async function ringTier(bot, tier) {
  const info = need(await bot.sync(), 'the room the hero is in');
  const sign = placed(
    info.objects.find((object) => object.type === 'sign' && object.opens === 'ring'),
    'a sign in the room',
  );
  for (let tries = 0; tries < 3; tries++) {
    assert.ok(await bot.use(sign.x, sign.y, 'sign'), 'the Ember Ring sign can be read');
    const uiState = await bot.ui();
    assert.equal(uiState.top, 'ring', 'the Ring screen opens');
    if (tries === 0) await bot.shot('ring-' + tier);
    const card = uiState.widgets.find((widget) => widget.id === 'tier' + tier);
    assert.ok(
      card && !card.disabled,
      'tier ' +
        tier +
        ' is open: ' +
        JSON.stringify(uiState.widgets.map((widget) => widget.id + (widget.disabled ? ' (off)' : ''))),
    );
    const before = await bot.numbers();
    await bot.act('tier' + tier);
    await bot.evaluate('LF.step(30)');
    assert.ok((await bot.play()).ring.active, 'tier ' + tier + ' runs');
    const fight = await bot.fight('Ember Ring tier ' + tier + (tries ? ' (try ' + (tries + 1) + ')' : ''), {
      waves: false,
      ring: true,
      max: 60 * 300,
    });
    if (fight.won) {
      await bot.settle('after the Ring');
      const after = await bot.numbers();
      assert.ok(after.flags.includes('ring.tier' + tier), 'ring.tier' + tier + ' is set');
      bot.ring = bot.ring || {};
      bot.ring[tier] = {
        glim: after.res.glim - before.res.glim,
        seconds: Math.round(fight.steps / 60),
        hurts: fight.hurts,
      };
      bot.log(
        'Ember Ring tier ' +
          tier +
          ' won: Glim ' +
          before.res.glim +
          ' -> ' +
          after.res.glim +
          ', wins ' +
          JSON.stringify(after.ring.wins),
      );
      return fight;
    }
    assert.ok(fight.dead, 'Ember Ring tier ' + tier + ': neither won nor lost: ' + fight.why);
    await rise(bot, 'Ember Ring tier ' + tier);
    if ((await bot.play()).room.id !== 'hg_ring') {
      if ((await bot.play()).room.id !== 'hg_01') {
        assert.fail('after a fall in the Ring the hero is in ' + (await bot.play()).room.id);
      }
      await bot.go('hg_ring');
    }
  }
  // assert.fail, written as a throw so that the function visibly ends here
  throw new assert.AssertionError({
    message: 'Ember Ring tier ' + tier + ': the hero fell three times',
    operator: 'fail',
  });
}

/**
 * A Warden fought by the scripted boss bot, first with no help. If the bot does not win, the fight is played again
 * with the hero healed whenever below 60% (what tests/e2e/bosses.fights.mjs does), and the easing is written down.
 * @param {Bot} bot the bot, with the hero in the Warden's arena
 * @param {string} kind the boss kind
 * @param {() => Promise<void>} backToArena walks the hero back into the arena after a fall
 * @param {{ noSettle?: boolean, debugKill?: boolean }} [options] options of the fight; `noSettle` returns as soon as the
 *   Warden is down; `debugKill` ends a fight the bot cannot win with the debug kill, and writes it down
 * @returns {Promise<import('../lib/scenario.mjs').PageValue>} the fight's record, as the page's boss bot made it
 */
async function warden(bot, kind, backToArena, options = {}) {
  const { evaluate, log } = bot;
  let state = await bot.play();
  assert.ok(state.boss && state.boss.kind === kind, kind + ' is here (boss: ' + JSON.stringify(state.boss) + ')');
  // The fight is won when the game says so (boss.<kind>.dead). The scripted bot's own "won" is true whenever no
  // Warden is active, and that is also so after the hero fell and was sent back to the Waystone.
  // (The flag is set a little after the last blow, so "the hero is alive in the arena and no Warden is active" is the test here.)
  const down = async () => {
    const playState = await bot.play();
    return (
      playState.flags.includes('boss.' + kind + '.dead') ||
      (playState.room.id === state.room.id && !playState.hero.dead && playState.mode !== 'death' && !playState.boss)
    );
  };
  const fell = async (/** @type {BossFight} */ fight) => {
    if (fight.won) {
      bot.botWonWrong = (bot.botWonWrong || []).concat(kind);
      log(
        kind +
          ': LF.extensions.bo.fight answered won:true, but the Warden lives and the hero is in ' +
          (await bot.play()).room.id +
          ': the hero fell and was sent back',
      );
    }
    if ((await evaluate('LF.play.mode()')) === 'death' || (await bot.play()).hero.dead) await rise(bot, kind);
    else if ((await bot.play()).room.id !== state.room.id) {
      bot.deaths = (bot.deaths || 0) + 1;
      await bot.settle('after a fall');
      await bot.sync();
    } else {
      /** @type {unknown} the boss's internals, only logged */
      const bossInfo = await read(evaluate, 'LF.extensions.bo.info()');
      log(
        kind +
          ': the fight ran out of steps with both alive: ' +
          JSON.stringify(fight) +
          '; the Warden: ' +
          JSON.stringify(bossInfo).slice(0, 400),
      );
      const bossRecords = (bot.boss = bot.boss || /** @type {Record<string, Record<string, unknown>>} */ ({}));
      bossRecords[kind] = Object.assign(bossRecords[kind] || {}, { stuck: bossInfo });
      if (options.debugKill) {
        await evaluate('LF.extensions.bo.watch()');
        return;
      }
      assert.fail(kind + ': the fight stopped with the hero alive and the Warden alive: ' + JSON.stringify(fight));
    }
    await backToArena();
    assert.ok((await bossUp(bot, 2400)) >= 0, kind + ': the fight starts again');
    await evaluate('LF.extensions.bo.watch()');
  };
  await evaluate('LF.extensions.bo.watch()');
  /** @type {BossFight} */
  let fight = await read(evaluate, 'LF.extensions.bo.fight(60 * 60 * 8, {})');
  /** @type {BossReport} */
  let report = await read(evaluate, 'LF.extensions.bo.report()');
  let won = fight.won && (await down());
  bot.boss = bot.boss || {};
  bot.boss[kind] = { honest: Object.assign({}, fight, { won }), level: state.hero.level, kinds: report.kinds };
  log(
    kind +
      ', level ' +
      state.hero.level +
      ', no healing: ' +
      JSON.stringify(Object.assign({}, fight, { won })) +
      ' hurts ' +
      JSON.stringify(report.kinds) +
      ', hero left with ' +
      Math.round((await bot.numbers()).hp || 0),
  );
  if (!won) {
    await fell(fight);
    fight = await read(evaluate, 'LF.extensions.bo.fight(60 * 60 * 10, { heal: true })');
    report = await read(evaluate, 'LF.extensions.bo.report()');
    won = fight.won && (await down());
    log(kind + ', healed below 60%: ' + JSON.stringify(Object.assign({}, fight, { won })));
    bot.boss[kind].healed = Object.assign({}, fight, { won });
    if (won) {
      bot.eased.push(
        kind +
          ': the scripted bot did not win without help at level ' +
          state.hero.level +
          ' (' +
          JSON.stringify(bot.boss[kind].honest) +
          '); the fight was replayed with the hero healed whenever below 60%, as tests/e2e/bosses.fights.mjs does',
      );
    } else if (options.debugKill) {
      await fell(fight);
      bot.eased.push(
        kind +
          ': the scripted bot did not win, with or without healing (' +
          JSON.stringify(bot.boss[kind].honest) +
          ' / ' +
          JSON.stringify(bot.boss[kind].healed) +
          '); DEBUG JUMP: the Warden was put down with LF.extensions.bo.kill() so the rest could be checked',
      );
      assert.ok(await evaluate('LF.extensions.bo.kill()'), kind + ': the debug kill finds the Warden');
      bot.boss[kind].debugKill = true;
      log(kind + ': DEBUG JUMP, LF.extensions.bo.kill()');
      await evaluate('LF.step(30)');
      won = true; // the callers check boss.<kind>.dead after the scene
    }
  }
  assert.ok(won, kind + ' is beaten: ' + JSON.stringify(fight));
  bot.boss[kind].unwarned = report.unfair;
  if (report.unfair.length || report.short) {
    log(
      kind +
        ': hurts the fairness record calls unwarned: ' +
        JSON.stringify(report.unfair.slice(0, 8)) +
        ', short warnings ' +
        report.short,
    );
  }
  if (options.noSettle) return fight;
  await bot.settle('the ' + kind + ' defeat scene');
  state = await bot.play();
  assert.ok(state.flags.includes('boss.' + kind + '.dead'), 'boss.' + kind + '.dead is set');
  return fight;
}

/**
 * Slice two: the Ember Ring's first tier, then the Glimmerdeep, up to the second region gate. Starts on Lantern
 * Green.
 * @param {Bot} bot the bot after slice one
 * @returns {Promise<Bot>} the same bot
 */
export async function sliceTwo(bot) {
  const { evaluate, log } = bot;
  const walk = async (/** @type {string[]} */ to) => {
    for (const roomId of to) await bot.go(roomId);
  };
  let state = await bot.play();
  assert.equal(state.room.id, 'hg_01', 'slice two starts on Lantern Green');

  // ---- the Ember Ring, tier 1
  await bot.go('hg_ring');
  await ringTier(bot, 1);
  await bot.go('hg_01');

  // ---- the Glimmerdeep road: burn the bramble with Kindle
  await bot.go('hg_02');
  assert.ok(
    await bot.pageBotCall('shootFrom', 8, 5, 0, -1, 150),
    'stand below the bramble on the north road and shoot',
  );
  assert.ok(await bot.pageBotCall('walkTo', 8, 1, 2400), 'the bramble on the Glimmerdeep road is burnt through');
  const road = ['hg_02', 'gd_01', 'gd_02', 'gd_03', 'gd_04', 'gd_05', 'gd_06', 'gd_07'];
  const backTo = (/** @type {string} */ room) => async () => {
    let here = (await bot.play()).room.id;
    if (here === room) return;
    if (here === 'hg_01') {
      await bot.go('hg_02');
      here = 'hg_02';
    }
    const start = road.indexOf(here),
      end = road.indexOf(room);
    assert.ok(start >= 0 && end >= start, 'a way back from ' + here + ' to ' + room);
    await walk(road.slice(start + 1, end + 1));
  };
  await bot.go('gd_01');
  state = await bot.play();
  assert.equal(state.quests.q_glass.step >= 1, true, 'q_glass moved on at the Glimmer Gate');
  await fightRoom(bot, 'gd_01', backTo('gd_01'));
  await bot.harvest();
  await bot.loot();
  await bot.go('gd_02');
  await bot.solve();
  await bot.go('gd_03');
  await fightRoom(bot, 'gd_03', backTo('gd_03'));
  await bot.harvest();
  await bot.loot();
  await bot.go('gd_04');
  await bot.solve();
  await bot.go('gd_05');
  const chestRoom = need(await bot.sync(), 'the room the hero is in');
  const chest = placed(
    chestRoom.objects.find((object) => object.type === 'chest' && object.loot && object.loot.relic === 'windstep'),
    'a chest in the room',
  );
  const spawn = [(await bot.play()).hero.tx, (await bot.play()).hero.ty];
  assert.ok(await bot.use(chest.x, chest.y, 'chest'), 'the Windstep chest opens');
  await evaluate('LF.step(60)');
  await bot.settle('the Windstep scene');
  state = await bot.play();
  assert.equal(state.relics.windstep, true, 'the hero holds Windstep');
  assert.ok(state.flags.includes('cs.cs_relic_windstep'), 'the Windstep scene played');
  await bot.loot();
  await bot.solve({ at: spawn });
  await bot.go('gd_06');
  await bot.solve();
  await bot.go('gd_07');
  const stoneRoom = need(await bot.sync(), 'the room the hero is in');
  const waystone = placed(
    stoneRoom.objects.find((object) => object.type === 'waystone'),
    'a waystone in the room',
  );
  await fightRoom(bot, 'gd_07 waves', backTo('gd_07'));
  assert.ok(await bot.use(waystone.x, waystone.y, 'waystone'), 'the Waystone at the Frozen Choir can be used');
  await bot.settle('after the Waystone');
  await bot.harvest();
  await bot.loot();
  await bot.spend('vigor');
  await bot.gate('gd_07, before the Glass Warden');

  await bot.go('gd_08');
  await warden(bot, 'glasswarden', async () => {
    await backTo('gd_07')();
    await bot.go('gd_08');
  });
  state = await bot.play();
  assert.ok(state.flags.includes('cs.cs_glasswarden_defeat'), 'the defeat scene played');
  assert.equal(state.kindlings.glass, true, 'the Glass Kindling is held: ' + JSON.stringify(state.kindlings));
  assert.equal(state.quests.q_glass.state, 'done', 'q_glass is done');
  await bot.spend('vigor');
  // a save in the arena after the Warden fell: where does a load put the hero
  await bot.saveWatch('the Glass Warden falls');
  await bot.reloadAndCompare('gd_08, after the Glass Warden', { soft: true });

  // ---- home by the Waystone; the smith; the Ring's second tier; save and load
  await bot.go('gd_07');
  await bot.harvest();
  assert.ok(await bot.use(waystone.x, waystone.y, 'waystone'), 'the Waystone at the Frozen Choir, again');
  const uiState = await bot.ui();
  assert.equal(uiState.top, 'waystone', 'the Waystone screen offers travel');
  /** @type {string[]} */
  const rows = await read(evaluate, 'LF.extensions.wo.progress().waystones');
  await bot.act('travel', 0);
  await bot.settle('fast travel');
  state = await bot.play();
  if (state.room.id !== 'hg_01') {
    log('fast travel row 0 led to ' + state.room.id + ' (woken: ' + rows.join(' ') + ')');
  }
  assert.ok(['hg_01', 'tw_07'].includes(state.room.id), 'fast travel leads to a woken Waystone: ' + state.room.id);
  if (state.room.id === 'tw_07') {
    const info = need(await bot.sync(), 'the room the hero is in');
    const homeStone = placed(
      info.objects.find((object) => object.type === 'waystone'),
      'a waystone in the room',
    );
    assert.ok(await bot.use(homeStone.x, homeStone.y, 'waystone'));
    await bot.act('travel', 0);
    await bot.settle('fast travel');
    state = await bot.play();
    assert.equal(state.room.id, 'hg_01', 'second hop home');
  }
  await bot.sync();
  await temperAll(bot);
  await bot.go('hg_01');
  await bot.talk('maren');
  await bot.talk('fenn');
  await bot.go('hg_ring');
  await ringTier(bot, 2);
  await bot.go('hg_01');
  await bot.reloadAndCompare('Lantern Green after the Glimmerdeep');
  await bot.gate('end of the Glimmerdeep (the Cinderforge bridge)');
  await bot.noErrors('at the end of slice two');
  assert.deepEqual(await evaluate('LF.missing.slice()'), [], 'nothing fell back to a placeholder in slice two');
  return bot;
}

/**
 * At the smith: temper whatever the purse allows, cheapest first, as LEVELS 9.3 models it. The hero must be in
 * hg_01 or hg_02.
 * @param {Bot} bot the bot
 * @returns {Promise<string[]>} what was tempered
 */
async function temperAll(bot) {
  if ((await bot.play()).room.id !== 'hg_02') await bot.go('hg_02');
  await bot.talk('brannoch', true);
  let uiState = await bot.ui();
  if (uiState.top !== 'smith') {
    const smithyRoom = need(await bot.sync(), 'the room the hero is in');
    const sign = placed(
      smithyRoom.objects.find((object) => object.type === 'sign' && object.opens === 'smith'),
      'a sign in the room',
    );
    assert.ok(await bot.use(sign.x, sign.y, 'sign'), 'the forge sign opens the smith');
    uiState = await bot.ui();
  }
  assert.equal(uiState.top, 'smith', 'the smith screen is open');
  const done = [];
  for (let i = 0; i < 16; i++) {
    uiState = await bot.ui();
    const gear = (await bot.numbers()).gear;
    const can = /** @type {GearSlot[]} */ (['focus', 'mantle', 'greaves', 'lantern'])
      .filter((slotName) => {
        const widget = uiState.widgets.find((item) => item.id === 'up_' + slotName);
        return widget && !widget.disabled;
      })
      .sort((left, right) => gear[left] - gear[right]);
    if (!can.length) break;
    await bot.saveWatch('before a temper');
    await bot.act('up_' + can[0]);
    await bot.evaluate('LF.step(30)');
    await bot.saveWatch('temper ' + can[0]);
    const gearNow = (await bot.numbers()).gear;
    if (gearNow[can[0]] === gear[can[0]]) break;
    done.push(can[0] + ' ' + gearNow[can[0]]);
  }
  await bot.act('back');
  bot.tempers = (bot.tempers || 0) + done.length;
  bot.log('tempered: ' + (done.join(', ') || 'nothing (purse ' + JSON.stringify((await bot.numbers()).res) + ')'));
  await bot.talk('tindra');
  return done;
}

// Home from a Waystone: the first row, and a second hop if the first row is not Lantern Green.
/**
 * @type {(bot: Bot, waystone: import('../../../src/world/puzzle-core.js').ObjectSpec & { x: number, y: number }, where: string) =>
 *   Promise<void>}
 */
async function homeByWaystone(bot, waystone, where) {
  assert.ok(await bot.use(waystone.x, waystone.y, 'waystone'), 'the Waystone ' + where + ' can be used');
  for (let hop = 0; hop < 4; hop++) {
    const uiState = await bot.ui();
    assert.equal(uiState.top, 'waystone', 'the Waystone screen offers travel');
    await bot.act('travel', 0);
    await bot.settle('fast travel');
    const state = await bot.play();
    if (state.room.id === 'hg_01') {
      await bot.sync();
      return;
    }
    bot.log('fast travel row 0 led to ' + state.room.id);
    const info = need(await bot.sync(), 'the room the hero is in');
    const homeStone = placed(
      info.objects.find((object) => object.type === 'waystone'),
      'a waystone in the room',
    );
    assert.ok(
      homeStone && (await bot.use(homeStone.x, homeStone.y, 'waystone')),
      'a Waystone in ' + state.room.id + ' for the next hop',
    );
  }
  assert.fail('fast travel did not lead home from ' + where);
}

/**
 * Slice three: the Cinderforge, the Bellows King, the Ember Ring's third tier. Starts on Lantern Green.
 * @param {Bot} bot the bot after slice two
 * @returns {Promise<Bot>} the same bot
 */
export async function sliceThree(bot) {
  const { evaluate, log } = bot;
  const walk = async (/** @type {string[]} */ to) => {
    for (const roomId of to) await bot.go(roomId);
  };
  let state = await bot.play();
  assert.equal(state.room.id, 'hg_01', 'slice three starts on Lantern Green');
  const road = ['hg_02', 'cf_01', 'cf_02', 'cf_03', 'cf_04', 'cf_05', 'cf_06', 'cf_07'];
  const backTo = (/** @type {string} */ room) => async () => {
    let here = (await bot.play()).room.id;
    if (here === room) return;
    if (here === 'hg_01') {
      await bot.go('hg_02');
      here = 'hg_02';
    }
    const start = road.indexOf(here),
      end = road.indexOf(room);
    assert.ok(start >= 0 && end >= start, 'a way back from ' + here + ' to ' + room);
    await walk(road.slice(start + 1, end + 1));
  };

  // ---- the old bridge: the gap is three tiles, a Windstep blink
  await bot.go('hg_02');
  const blinksBefore = bot.blinks || 0;
  await bot.go('cf_01');
  log('the old bridge on Smithy Lane crossed with ' + ((bot.blinks || 0) - blinksBefore) + ' blink(s)');
  state = await bot.play();
  assert.equal(
    state.quests.q_cinder.state !== 'locked',
    true,
    'q_cinder is known at the Cinder Steps: ' + JSON.stringify(state.quests.q_cinder),
  );
  await fightRoom(bot, 'cf_01', backTo('cf_01'));
  await bot.harvest();
  await bot.loot();
  await bot.go('cf_02');
  await bot.solve();
  await bot.go('cf_03');
  await fightRoom(bot, 'cf_03', backTo('cf_03'));
  await bot.harvest();
  await bot.loot();
  await bot.go('cf_04');
  await bot.solve();
  await bot.go('cf_05');
  const chestRoom = need(await bot.sync(), 'the room the hero is in');
  const chest = placed(
    chestRoom.objects.find((object) => object.type === 'chest' && object.loot && object.loot.relic === 'prism'),
    'a chest in the room',
  );
  const spawn = [(await bot.play()).hero.tx, (await bot.play()).hero.ty];
  assert.ok(await bot.use(chest.x, chest.y, 'chest'), 'the Prism chest opens');
  await evaluate('LF.step(60)');
  await bot.settle('the Prism scene');
  state = await bot.play();
  assert.equal(state.relics.prism, true, 'the hero holds the Prism');
  if (!state.flags.includes('cs.cs_relic_prism')) {
    await bot.pageBotCall('walkTo', 11, 6, 1200);
    await evaluate('LF.step(30)');
    await bot.settle('the Prism scene');
    state = await bot.play();
  }
  assert.ok(state.flags.includes('cs.cs_relic_prism'), 'the Prism scene played');
  await bot.loot();
  await bot.solve({ at: spawn });
  await bot.go('cf_06');
  await bot.solve();
  await bot.go('cf_07');
  const stoneRoom = need(await bot.sync(), 'the room the hero is in');
  const waystone = placed(
    stoneRoom.objects.find((object) => object.type === 'waystone'),
    'a waystone in the room',
  );
  await fightRoom(bot, 'cf_07 waves', backTo('cf_07'));
  assert.ok(await bot.use(waystone.x, waystone.y, 'waystone'), 'the Waystone in the Bellows Gallery can be used');
  await bot.settle('after the Waystone');
  await bot.harvest();
  await bot.loot();
  await bot.spend('vigor');
  await bot.gate('cf_07, before the Bellows King');

  await bot.go('cf_08');
  await warden(bot, 'bellowsking', async () => {
    await backTo('cf_07')();
    await bot.go('cf_08');
  });
  state = await bot.play();
  assert.ok(state.flags.includes('cs.cs_bellowsking_defeat'), 'the defeat scene played');
  assert.equal(state.kindlings.cinder, true, 'the Cinder Kindling is held: ' + JSON.stringify(state.kindlings));
  assert.equal(state.quests.q_cinder.state, 'done', 'q_cinder is done');
  await bot.spend('vigor');

  // ---- home by the Waystone; the smith; the Ring's third tier; save and load
  await bot.go('cf_07');
  await bot.harvest();
  await homeByWaystone(bot, waystone, 'in the Bellows Gallery');
  await temperAll(bot);
  await bot.go('hg_01');
  await bot.talk('maren');
  await bot.talk('fenn');
  await bot.go('hg_ring');
  await ringTier(bot, 3);
  await bot.go('hg_01');
  await bot.reloadAndCompare('Lantern Green after the Cinderforge');
  await bot.gate('end of the Cinderforge (the Hollow door)');
  await bot.noErrors('at the end of slice three');
  assert.deepEqual(await evaluate('LF.missing.slice()'), [], 'nothing fell back to a placeholder in slice three');
  return bot;
}

/**
 * Slice four: the Hollow door, the Glyph Stair, the Gloam Stair (each relic once), the Colossus, the ending and the
 * credits.
 * @param {Bot} bot the bot after slice three
 * @returns {Promise<Bot>} the same bot
 */
export async function sliceFour(bot) {
  const { evaluate, log } = bot;
  let state = await bot.play();
  assert.equal(state.room.id, 'hg_01', 'slice four starts on Lantern Green');
  assert.deepEqual(state.kindlings, { root: true, glass: true, cinder: true }, 'three Kindlings are held');

  // ---- the door under the Lantern
  const startRoom = need(await bot.sync(), 'the room the hero is in');
  const trigger = placed(
    startRoom.objects.find((object) => object.type === 'trigger' && object.cutscene === 'cs_hollow_open'),
    'a trigger in the room',
  );
  if (!state.flags.includes('cs.cs_hollow_open')) {
    // the scene starts on the way in, so the walk ends early
    await bot.pageBotCall('walkTo', trigger.x + 2, trigger.y + 2, 2400);
    await evaluate('LF.step(30)');
    await bot.settle('the Hollow door opens');
    state = await bot.play();
    assert.ok(state.flags.includes('cs.cs_hollow_open'), 'cs_hollow_open played');
  }
  const road = ['ho_01', 'ho_02'];
  const backTo = (/** @type {string} */ room) => async () => {
    const here = (await bot.play()).room.id;
    if (here === room) return;
    const start = here === 'hg_01' ? -1 : road.indexOf(here),
      end = road.indexOf(room);
    assert.ok(end >= start && (here === 'hg_01' || start >= 0), 'a way back from ' + here + ' to ' + room);
    for (const roomId of road.slice(start + 1, end + 1)) await bot.go(roomId);
  };
  await bot.go('ho_01');
  await bot.solve();
  await bot.go('ho_02');

  // ---- the Gloam Stair: Windstep over the chasm, the gauntlet, Kindle on the bramble, the Prism for the stair door
  const stairRoom = need(await bot.sync(), 'the room the hero is in');
  const blinksBefore = bot.blinks || 0;
  assert.ok(await bot.reach(14, 13), 'the chasm on the Gloam Stair can be crossed');
  assert.ok((bot.blinks || 0) > blinksBefore, 'the chasm took a blink');
  const brambles = stairRoom.objects
    .filter((object) => object.type === 'bramble')
    .map((object) => placed(object, 'a bramble of the wall'));
  // A shade blinks to any floor 140 to 260 px from the hero, and that can be the upper hall, beyond the bramble wall,
  // while the waves keep the room sealed. A player burns the wall and goes after it; so does the bot.
  /** @type {RoomFightOptions} */
  const fightOptions = { max: 60 * 100 };
  fightOptions.stall = async () => {
    const enemies = (await bot.play()).enemies,
      at = (await bot.numbers()).tile;
    fightOptions.waves = false;
    // The bot's own fault, not the game's: its dash out of a crowd is a Windstep blink, and one of them carried it
    // back over the chasm, where its fight routine (which walks, and does not blink) cannot return from.
    if (at[1] >= 14) {
      log(
        'ho_02 waves: the bot blinked back over the chasm in the fight and stood there (hero at ' +
          at +
          '); blinking back in',
      );
      bot.botStalls = (bot.botStalls || 0) + 1;
      await bot.reach(14, 12);
      return;
    }
    log(
      'ho_02 waves: no kill for 100 s with ' +
        JSON.stringify(enemies) +
        ' left and the hero at ' +
        at +
        ': burning the bramble wall to go after it',
    );
    bot.stalls = (bot.stalls || []).concat('ho_02: ' + JSON.stringify(enemies));
    await bot.pageBotCall('shootFrom', brambles[0].x, brambles[0].y + 3, 0, -1, 150);
    await bot.pageBotCall('walkTo', brambles[0].x, brambles[0].y - 2, 1800);
  };
  await fightRoom(
    bot,
    'ho_02 waves',
    async () => {
      await backTo('ho_02')();
      await bot.reach(14, 13);
    },
    fightOptions,
  );
  await bot.loot();
  assert.ok(
    await bot.pageBotCall('shootFrom', brambles[0].x, brambles[0].y + 3, 0, -1, 150),
    'stand below the bramble wall and shoot',
  );
  if (!(await bot.pageBotCall('walkTo', brambles[0].x, brambles[0].y - 2, 1800))) {
    await bot.pageBotCall('shootFrom', brambles[1].x, brambles[1].y + 3, 0, -1, 150);
  }
  assert.ok(await bot.reach(brambles[0].x, brambles[0].y - 2), 'the bramble wall is burnt through');
  const waystone = placed(
    stairRoom.objects.find((object) => object.type === 'waystone'),
    'a waystone in the room',
  );
  assert.ok(await bot.use(waystone.x, waystone.y, 'waystone'), 'the Waystone on the Gloam Stair can be used');
  await bot.settle('after the Waystone');
  const mirror = placed(
    stairRoom.objects.find((object) => object.type === 'mirror'),
    'a mirror in the room',
  );
  const doors = stairRoom.objects.filter((object) => object.type === 'door');
  for (let tries = 0; tries < 3; tries++) {
    assert.ok(
      await bot.pageBotCall('shootFrom', mirror.x, mirror.y + 2, 0, -1, 24),
      'stand two tiles below the stair mirror and shoot north',
    );
    await evaluate('LF.step(60)');
    if (await bot.pageBotCall('walkTo', doors[0].x, doors[0].y, 1800)) break;
  }
  state = await bot.play();
  log(
    'the stair door: switch ' +
      JSON.stringify(
        await groupCaller(
          evaluate,
          'wo',
        )((LF) =>
          LF.extensions.wo
            .objects('switch')
            .map((/** @type {{ state?: string, on?: boolean }} */ object) => object.state || object.on),
        ),
      ) +
      ', doors ' +
      JSON.stringify(
        await groupCaller(
          evaluate,
          'wo',
        )((LF) => LF.extensions.wo.objects('door').map((/** @type {{ state?: string }} */ object) => object.state)),
      ),
  );
  await bot.spend('vigor');
  await bot.save('the Gloam Stair');
  await bot.gate('ho_02, before the Colossus');
  await bot.go('ho_03');

  // ---- the Colossus
  state = await bot.play();
  const flags0 = state.flags.slice();
  await warden(
    bot,
    'colossus',
    async () => {
      await backTo('ho_02')();
      await bot.go('ho_03');
    },
    { noSettle: true },
  );

  // ---- the ending and the credits, watched
  /** @type {string[]} */
  const seenBefore = await read(evaluate, '__IB.seen.cutscenes.slice()');
  const seen0 = seenBefore.length;
  let result;
  for (let i = 0; i < 12; i++) {
    result = await bot.pageBotCall('settle', 5400);
    state = await bot.play();
    if (result === 'playing' && state.flags.includes('cs.cs_credits')) break;
    if (result === 'menu') {
      const uiState = await bot.ui();
      log('a screen during the ending: ' + JSON.stringify(uiState.open));
      if (uiState.top === 'credits') {
        await evaluate('LF.step(600)');
        continue;
      }
      await bot.menu();
    }
    if (result === 'playing') await evaluate('LF.step(120)');
  }
  state = await bot.play();
  /** @type {string[]} */
  const seenAll = await read(evaluate, '__IB.seen.cutscenes.slice()');
  const seen = seenAll.slice(seen0);
  const news = state.flags.filter((flag) => !flags0.includes(flag));
  log(
    'after the Colossus: watched ' +
      JSON.stringify(seen) +
      '; new flags ' +
      JSON.stringify(news) +
      '; q_hollow ' +
      JSON.stringify(state.quests.q_hollow) +
      '; room ' +
      state.room.id +
      ', mode ' +
      state.mode,
  );
  bot.ending = { watched: seen, flags: news, quest: state.quests.q_hollow, room: state.room.id };
  assert.ok(state.flags.includes('boss.colossus.dead'), 'boss.colossus.dead is set');
  assert.ok(state.flags.includes('cs.cs_ending'), 'cs_ending played to its end');
  assert.ok(state.flags.includes('cs.cs_credits'), 'cs_credits played to its end');
  assert.ok(
    seen.includes('cs_ending') && seen.includes('cs_credits'),
    'the ending and the credits were on screen: ' + JSON.stringify(seen),
  );
  assert.equal(state.quests.q_hollow.state, 'done', 'q_hollow is done');
  assert.equal(state.mode, 'playing', 'the game goes on in the room after the credits');
  await bot.save('after the credits');
  await bot.gate('the credits');
  await bot.exportImport('after the credits');
  // ---- end checks: the last two can fail without hiding the rest
  /** @type {string[]} */
  const missing = await read(evaluate, 'LF.missing.slice()');
  bot.endChecks = {
    credits: true,
    endingFlags: ['boss.colossus.dead', 'cs.cs_ending', 'cs.cs_credits'].every((flag) => state.flags.includes(flag)),
    questDone: state.quests.q_hollow.state === 'done',
    exportImport: !!(bot.exported && bot.exported.same),
    errors: (await bot.errors()).length,
    missing,
  };
  log('end checks: ' + JSON.stringify(bot.endChecks));
  await bot.noErrors('at the end of slice four');
  assert.deepEqual(missing, [], 'nothing fell back to a placeholder in the whole run');
  return bot;
}
