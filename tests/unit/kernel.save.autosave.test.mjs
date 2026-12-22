// ARCHITECTURE 5.3: the autosave after a gear upgrade and after a
// quest reward. The real wiring (src/game/savewire.js) over a stand-in store. The save is made at once in `playing`
// and in `menu` over it; in `transition`, `death`, `cutscene` and `dialogue` it waits for the first allowed moment.
// When the write fails there, the game says "Not saved" (read here through the screens' own notSaved()).
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/kernel.save.autosave.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
/** @typedef {import('../../src/game/save.js').SaveData} SaveData */

// The screens draw on a canvas; nothing here draws, so a stand-in that accepts every call is enough.
/** @type {{ globalAlpha: number, lineWidth: number, [key: string | symbol]: unknown }} */
const properties = { globalAlpha: 1, lineWidth: 1 };
/** @type {unknown} the stand-in; whatever the code asks of it */
const ctx = new Proxy(function () {}, {
  get(target, key) {
    if (key in properties) return properties[key];
    if (key === 'measureText') return (/** @type {unknown} */ text) => ({ width: String(text).length * 9 });
    if (key === 'canvas') return null;
    return ctx;
  },
  set(target, key, value) {
    properties[key] = value;
    return true;
  },
  apply() {
    return ctx;
  },
});
// Only createElement is called; the rest of the DOM is not used.
globalThis.document = /** @type {Document} */ (
  /** @type {unknown} */ ({
    createElement() {
      return {
        width: 0,
        height: 0,
        getContext() {
          return ctx;
        },
      };
    },
  })
);
// A stand-in for the browser's store. `writes` counts writes of the slot itself; `full` makes every write fail.
const stored = new Map();
let writes = 0,
  full = false;
globalThis.localStorage = /** @type {Storage} */ ({
  getItem: (key) => (stored.has(key) ? stored.get(key) : null),
  setItem: (key, value) => {
    if (full) throw new Error('QuotaExceededError');
    if (/slot0$/.test(key)) writes++;
    stored.set(key, String(value));
  },
  removeItem: (key) => {
    stored.delete(key);
  },
  key: (index) => [...stored.keys()][index] ?? null,
  get length() {
    return stored.size;
  },
});

const Const = await import('../../src/core/const.js');
const {
  Registry: Registry,
  defineRoom,
  defineTalent,
  defineQuests,
  defineFlags,
  defineBoss,
  defineObject,
} = await import('../../src/core/registry.js');
const { Log } = await import('../../src/core/errors.js');
const { Events } = await import('../../src/core/events.js');
const { Platform } = await import('../../src/core/platform/platform.js');
const { Scenes } = await import('../../src/core/scenes.js');
const { Game, State } = await import('../../src/game/state.js');
const { Flags } = await import('../../src/game/flags.js');
const { Progress } = await import('../../src/game/progress.js');
const { Quests } = await import('../../src/game/quests.js');
const { Boss } = await import('../../src/game/boss.js');
const { Combat } = await import('../../src/game/combat.js');
const { Cue } = await import('../../src/core/cue.js');
const { Play } = await import('../../src/game/play.js');
const { Hero } = await import('../../src/game/hero/hero.js');
const { Save } = await import('../../src/game/save.js');
const { installSave } = await import('../../src/game/savewire.js');
const screens = await import('../../src/ui/screens/_lib.js');

Log.quiet = true;
Play.headless = true;
/** @type {(() => void) | null} */
let pageHidden = null; // the handler the wiring gives the platform
Platform.window.onHidden = (/** @type {() => void} */ fn) => {
  pageHidden = fn;
};
/** @type {boolean | null} */
let warned = null;
Platform.window.warnOnClose = (/** @type {boolean} */ on) => {
  warned = on;
};
// An enemy:dead payload for the bounty below, which counts the kind; the combat module emits one like it.
const FOE_DEAD = { entity: null, kind: 'zz_kernel_foe', elite: false, x: 0, y: 0, roomId: 'hg_01', by: null };
const WALL = '#'.repeat(24);
const layout = [WALL];
for (let y = 1; y <= 12; y++) layout.push('#' + '.'.repeat(22) + '#');
layout.push(WALL);
for (const id of ['hg_01', 'hg_02']) {
  defineRoom({
    id,
    name: id,
    region: 'hearthglade',
    w: 24,
    h: 14,
    layout,
    objects: [],
    spawns: { default: [4, 6] },
    props: {},
    hints: [],
    onEnter: null,
  });
}
for (const id of Const.TALENT_IDS) defineTalent(id, { mods: {} });
// One stand-in arena for each listed boss kind, and a room with two bosses.
if (!Registry.has('object', 'boss')) defineObject('boss', {});
/** @type {(id: string, kinds: string[]) => void} */
const arena = (id, kinds) =>
  defineRoom({
    id,
    name: id,
    region: 'hearthglade',
    w: 24,
    h: 14,
    layout,
    objects: kinds.map((kind, i) => ({ type: 'boss', kind, x: 14 + 4 * i, y: 6 })),
    spawns: { default: [4, 6], south: [12, 11] },
    props: {},
    hints: [],
    onEnter: null,
  });
for (const kind of Const.BOSS_KINDS) {
  defineBoss(kind, { bars: [60], r: 30, move: 'fixed', contact: false, update() {}, draw() {} });
  arena('zz_kernel_arena_' + kind, [kind]);
}
arena('zz_kernel_arena_two', ['briarmother', 'glasswarden']);
defineFlags(['zz_kernel_a', 'zz_kernel_b', 'zz_kernel_c', 'zz_kernel_d', 'zz_kernel_e', 'zz_kernel_f']);
// Quest ids are a closed list (the save knows no other), so the stand-in quests borrow three real ids.
defineQuests({
  q_root: {
    kind: 'main',
    order: 10,
    start: 'flag:zz_kernel_a',
    steps: [{ done: 'flag:zz_kernel_b', reward: { glim: 5 } }, { done: 'flag:zz_kernel_c' }],
    reward: { glim: 60 },
  },
  q_glass: {
    kind: 'side',
    order: 20,
    start: 'flag:zz_kernel_d',
    steps: [{ done: 'flag:zz_kernel_e' }, { done: 'flag:zz_kernel_f' }],
  },
  b_tw_1: {
    kind: 'bounty',
    order: 30,
    start: 'flag:zz_kernel_a',
    count: { event: 'enemy:dead', match: { kind: 'zz_kernel_foe' }, target: 2 },
    reward: { resin: 2 },
  },
});
installSave();
Scenes.define('title', {});
Scenes.define('play', {});
/** @type {string[]} */
const fails = [];
Events.on('save:fail', (payload) => fails.push(payload && payload.reason));

// What the slot holds now, read the way a load reads it.
function inSlot() {
  const parsed = Save.loadWith(Platform.storage, 0);
  assert.equal(parsed.ok, true, 'the slot loads');
  assert.equal(parsed.fixes, 0, 'with no repair');
  return parsed.save;
}
/** @type {(save: SaveData, id: string) => Partial<SaveData['quests'][number]>} */
const questIn = (save, id) => save.quests.find((quest) => quest.id === id) || {};
const BAG = { glim: 5000, resin: 100, glass: 100, ore: 100, core: 4 };
/** The resource ids, as the bag and the state key them. */
const RESOURCE_IDS = Const.RESOURCE_IDS;
const fill = () => {
  for (const id of RESOURCE_IDS) Game.res[id] = BAG[id];
};
// A new game in slot 0, started, saved once, with the materials for every upgrade in the bag.
function begin() {
  full = false;
  State.newGame({ name: 'Pip', slot: 0 });
  assert.equal(Play.start(), true);
  fill();
  State.touch();
  assert.equal(Play.save('manual'), true);
  writes = 0;
  fails.length = 0;
  assert.equal(Save.dirty(), false);
  assert.equal(Play.mode, 'playing');
}
const upgrade = (/** @type {Parameters<typeof Progress.upgradeGear>[0]} */ slot) => {
  assert.equal(Progress.upgradeGear(slot), true, 'the upgrade itself works');
};

test('a gear upgrade is saved at once while playing, and from a menu over play (the smith)', () => {
  begin();
  upgrade('focus');
  assert.equal(writes, 1, 'one write');
  assert.equal(Save.dirty(), false);
  assert.equal(inSlot().gear.focus, 2, 'the slot holds the upgrade');
  assert.ok(
    RESOURCE_IDS.some((id) => inSlot().res[id] < BAG[id]),
    'and what it cost',
  );
  const sum = Save.summaries()[0];
  assert.ok(sum, 'the slot holds a save');
  assert.equal(sum.kind !== 'manual', true, 'it is an autosave');

  Play.pushMode('menu');
  upgrade('mantle');
  upgrade('focus');
  assert.equal(writes, 3, 'each upgrade in the smith screen is saved as it is made');
  assert.deepEqual([inSlot().gear.mantle, inSlot().gear.focus], [2, 3]);
  Play.popMode('menu');
  assert.equal(writes, 3, 'closing the screen writes nothing more');
  assert.equal(Progress.upgradeGear('nope'), false);
  assert.equal(writes, 3, 'an upgrade that did not happen saves nothing');
  Play.quitToTitle();
});

test('a quest step that pays a reward, a completed quest and a finished bounty are each saved; a start or a step with no reward is not', () => {
  begin();
  Flags.set('zz_kernel_a');
  Quests.update();
  assert.equal(Quests.state('q_root'), 'active');
  assert.equal(writes, 0, 'a quest that only started is not a reward');
  const glim = Game.res.glim;
  Flags.set('zz_kernel_b');
  Quests.update();
  assert.equal(Game.res.glim, glim + 5);
  assert.equal(writes, 1, 'the step reward is saved');
  assert.equal(inSlot().res.glim, glim + 5);
  assert.equal(questIn(inSlot(), 'q_root').step, 1);
  Flags.set('zz_kernel_c');
  Quests.update();
  assert.equal(Quests.state('q_root'), 'done');
  assert.equal(writes, 2, 'the quest reward is saved');
  assert.equal(inSlot().res.glim, glim + 65);
  assert.equal(questIn(inSlot(), 'q_root').s, 2);

  Flags.set('zz_kernel_d');
  Quests.update();
  Flags.set('zz_kernel_e');
  Quests.update();
  assert.equal(Quests.step('q_glass'), 1);
  assert.equal(writes, 2, 'a step that pays nothing is not saved for');
  Flags.set('zz_kernel_f');
  Quests.update();
  assert.equal(Quests.state('q_glass'), 'done');
  assert.equal(writes, 3, 'a completed quest is saved even when it pays nothing');

  Events.emit('enemy:dead', FOE_DEAD);
  assert.equal(writes, 3, 'one of two: no reward yet');
  Events.emit('enemy:dead', FOE_DEAD);
  assert.equal(Quests.state('b_tw_1'), 'done');
  assert.equal(writes, 4, 'the bounty reward is saved');
  assert.equal(inSlot().res.resin, BAG.resin + 2);
  assert.equal(Save.dirty(), false);
  Play.quitToTitle();
});

test('never in cutscene, dialogue, transition or death: the save waits for the first allowed moment', () => {
  begin();
  for (const mode of /** @type {const} */ (['cutscene', 'dialogue'])) {
    const before = writes,
      level = Game.gear.lantern;
    Play.pushMode(mode);
    upgrade('lantern');
    Flags.set(mode === 'cutscene' ? 'zz_kernel_a' : 'zz_kernel_b');
    Quests.update();
    assert.equal(writes, before, 'nothing is written in ' + mode);
    assert.equal(inSlot().gear.lantern, level, 'the slot still holds the game from before');
    assert.equal(Save.dirty(), true);
    Play.popMode(mode);
    assert.equal(Play.mode, 'playing');
    assert.equal(writes, before + 1, 'one write when ' + mode + ' ends');
    assert.equal(inSlot().gear.lantern, level + 1);
    assert.equal(Save.dirty(), false);
  }
  // A menu opened over a cutscene or a dialogue is not "menu over playing": the save waits there too.
  for (const mode of /** @type {const} */ (['cutscene', 'dialogue'])) {
    const before = writes;
    Play.pushMode(mode);
    Play.pushMode('menu');
    assert.equal(Play.mode, 'menu');
    upgrade(mode === 'cutscene' ? 'greaves' : 'mantle');
    assert.equal(writes, before, 'nothing is written in a menu over ' + mode);
    Play.popMode('menu');
    assert.equal(writes, before, 'nor back in ' + mode);
    Play.popMode(mode);
    assert.equal(writes, before + 1, 'one write when both are closed');
    // The other order: what lies under the menu ends first, and the save comes when the menu closes.
    Play.pushMode(mode);
    Play.pushMode('menu');
    if (mode === 'cutscene') {
      Flags.set('zz_kernel_d');
      Flags.set('zz_kernel_c');
    } else {
      Flags.set('zz_kernel_e');
      Flags.set('zz_kernel_f');
    }
    Quests.update(); // a quest is completed under the menu
    Play.popMode(mode);
    assert.equal(Play.mode, 'menu');
    assert.equal(Save.dirty(), true, 'still waiting while the menu is open');
    Play.popMode('menu');
    assert.equal(Play.mode, 'playing');
    assert.equal(Save.dirty(), false, 'saved when the menu closes');
  }
  assert.deepEqual([inSlot().gear.greaves, inSlot().gear.mantle], [2, 2]);
  let before = writes;

  // transition: the debt is paid by the arrival save, and not a second time when the fade ends.
  assert.equal(Play.gotoRoom('hg_02', 'default'), true);
  assert.equal(Play.mode, 'transition');
  upgrade('greaves');
  assert.equal(writes, before, 'nothing is written while the room fades out');
  for (let i = 0; i < 200 && /** @type {string} */ (Play.mode) !== 'playing'; i++) Play.step(); // stepping moves the mode on
  assert.equal(Play.mode, 'playing');
  assert.ok(Play.room);
  assert.equal(Play.room.id, 'hg_02');
  assert.equal(writes, before + 1, 'the arrival save holds the upgrade; no second write for the same state');
  assert.equal(inSlot().gear.greaves, 3);
  assert.equal(inSlot().pos.room, 'hg_02');

  // A room change that starts while a menu is open (the mode still reads menu): nothing is written under it either.
  before = writes;
  Play.pushMode('menu');
  assert.equal(Play.gotoRoom('hg_01', 'default'), true);
  assert.equal(Play.mode, 'menu');
  upgrade('lantern');
  assert.equal(writes, before, 'nothing is written in a menu while the room under it is changing');
  Play.popMode('menu');
  assert.equal(Play.mode, 'transition');
  assert.equal(writes, before);
  for (let i = 0; i < 200 && Play.mode !== 'playing'; i++) Play.step();
  assert.equal(Play.room.id, 'hg_01');
  assert.equal(writes, before + 1, 'the arrival save holds it');
  assert.equal(inSlot().gear.lantern, Game.gear.lantern);

  // death: the hero falls, a bounty pays out while the hero is down, the save comes with the respawn.
  before = writes;
  Flags.set('zz_kernel_a');
  Quests.update();
  assert.ok(Hero.e);
  Hero.e.hp = 0;
  Hero.e.dead = true;
  Events.emit('enemy:dead', FOE_DEAD);
  Events.emit('enemy:dead', FOE_DEAD);
  assert.equal(Quests.state('b_tw_1'), 'done');
  assert.equal(writes, before, 'nothing is written in the step the hero falls (the mode still reads playing)');
  Play.simulate();
  assert.equal(Play.mode, 'death');
  upgrade('mantle');
  assert.equal(writes, before, 'nothing is written in death');
  Play.respawn();
  assert.equal(Play.mode, 'playing');
  assert.equal(writes, before + 1, 'one write on the way back');
  const saved = inSlot();
  assert.equal(saved.gear.mantle, 3);
  assert.equal(questIn(saved, 'b_tw_1').s, 2);
  assert.ok(saved.hero.hp > 1, 'saved alive and whole, not as the fallen hero');
  assert.equal(Save.dirty(), false);
  Play.quitToTitle();
});

test('a debt does not cross into another game: quit, New Game and Load start with none', () => {
  begin();
  Play.pushMode('cutscene');
  upgrade('focus');
  assert.equal(writes, 0);
  Play.quitToTitle(); // left without saving (the screens ask first; this is the kernel)
  State.newGame({ name: 'Pip', slot: 0 });
  assert.equal(Play.start(), true);
  Play.pushMode('menu');
  Play.popMode('menu');
  assert.equal(writes, 0, "a new game is not saved for the old game's upgrade");
  assert.equal(Play.save('manual'), true);
  Play.pushMode('cutscene');
  fill();
  upgrade('focus');
  Play.quitToTitle();
  writes = 0;
  assert.equal(Save.load(0).ok, true);
  assert.equal(Play.start(), true);
  assert.equal(Game.gear.focus, 1, 'the loaded game is the saved one');
  Play.pushMode('menu');
  Play.popMode('menu');
  assert.equal(writes, 0, 'and loading it writes nothing');
  Play.quitToTitle();
});

test('when the write fails at a new point the game says "Not saved", and stops saying it after the next good save', () => {
  begin();
  assert.equal(screens.notSaved(), false);
  // The save refuses a state it would have to repair. Only a bug could put this name in now.
  Game.hero.name = 'Pip ';
  upgrade('focus');
  assert.deepEqual(fails, ['corrupt'], 'the write was tried and refused');
  assert.equal(writes, 0);
  assert.equal(Save.unsaved, true);
  assert.equal(screens.notSaved(), true, '"Not saved" after a gear upgrade that could not be saved');
  assert.equal(screens.saveFail(0), 'corrupt');
  assert.equal(warned, true, 'and the close warning is on');
  assert.equal(inSlot().gear.focus, 1, 'the slot still holds the older game');
  Flags.set('zz_kernel_a');
  Flags.set('zz_kernel_b');
  Quests.update();
  assert.deepEqual(fails, ['corrupt', 'corrupt'], 'a quest reward tries again and is refused again');
  assert.equal(screens.notSaved(), true, '"Not saved" after a quest reward that could not be saved');
  Game.hero.name = 'Pip';
  Flags.set('zz_kernel_c');
  Quests.update();
  assert.equal(writes, 1, 'the next reward is saved');
  assert.equal(Save.unsaved, false);
  assert.equal(screens.notSaved(), false);
  assert.equal(warned, false);
  assert.equal(inSlot().gear.focus, 2);

  // Storage that takes no more: the same notice, by the other reason.
  full = true;
  fails.length = 0;
  upgrade('mantle');
  assert.deepEqual(fails, ['storage']);
  assert.equal(Save.health, 'session');
  assert.equal(screens.notSaved(), true);
  assert.equal(screens.saveFail(0), 'storage');
  assert.equal(warned, true);
  // A reward that comes in a cutscene while storage is full: the try waits like any other, then fails the same way.
  Play.pushMode('cutscene');
  Flags.set('zz_kernel_d');
  Flags.set('zz_kernel_e');
  Flags.set('zz_kernel_f');
  Quests.update();
  Play.popMode('cutscene');
  assert.equal(screens.notSaved(), true);
  full = false;
  upgrade('lantern');
  assert.equal(Save.health, 'ok');
  assert.equal(screens.notSaved(), false);
  assert.equal(warned, false);
  assert.deepEqual([inSlot().gear.mantle, inSlot().gear.lantern, questIn(inSlot(), 'q_glass').s], [2, 2, 2]);
  Play.quitToTitle();
});

test('the page-hide save follows the same rule: playing, or a menu over playing, and only when something changed', () => {
  begin();
  assert.equal(typeof pageHidden, 'function');
  const hide = /** @type {() => void} */ (pageHidden); // a function, checked just above
  hide();
  assert.equal(writes, 0, 'nothing changed, nothing written');
  Game.res.glim += 1;
  State.touch();
  hide();
  hide();
  assert.equal(writes, 1, 'one write for one change, however many times the page says it is hidden');
  Play.pushMode('menu');
  Game.res.glim += 1;
  State.touch();
  hide();
  assert.equal(writes, 2, 'a menu over play');
  Play.popMode('menu');
  for (const mode of /** @type {const} */ (['cutscene', 'dialogue'])) {
    Play.pushMode(mode);
    Game.res.glim += 1;
    State.touch();
    hide();
    assert.equal(writes, 2, 'not in ' + mode);
    Play.pushMode('menu');
    hide();
    assert.equal(writes, 2, 'not in a menu over ' + mode);
    Play.popMode('menu');
    Play.popMode(mode);
  }
  assert.equal(Play.gotoRoom('hg_02', 'default'), true);
  hide();
  assert.equal(writes, 2, 'not in transition');
  for (let i = 0; i < 200 && Play.mode !== 'playing'; i++) Play.step();
  assert.equal(writes, 3, 'the arrival save');
  assert.ok(Hero.e);
  Hero.e.hp = 0;
  Hero.e.dead = true;
  Play.simulate();
  assert.equal(Play.mode, 'death');
  Game.res.glim += 1;
  State.touch();
  hide();
  assert.equal(writes, 3, 'not in death');
  Play.respawn();
  Play.quitToTitle();
  hide();
  assert.equal(writes, 4, 'the respawn saved on arrival; at the title there is no game to save');
});

// A game saved in an arena after its boss fell once loaded at the approach Waystone.
const fell = (/** @type {string} */ kind) => {
  for (let i = 0; i < 600 && (Boss.active || !Flags.get('boss.' + kind + '.dead')); i++) Play.simulate();
  assert.equal(Flags.get('boss.' + kind + '.dead'), true, kind + ' is dead');
};
function loadBack() {
  Play.quitToTitle();
  State.newGame({ name: 'Other', slot: 1 }); // something else in Game, so the load is seen to fill it
  assert.equal(Save.load(0).ok, true, 'the save loads');
  assert.equal(Play.start(), true);
}
test('after a boss falls the autosave holds the arena: a load puts the hero there, at the entry used, and the boss stays dead (all four)', () => {
  for (const kind of Const.BOSS_KINDS) {
    const id = 'zz_kernel_arena_' + kind;
    begin();
    assert.deepEqual([Game.respawn.room, Game.respawn.spawn], ['hg_01', 'default'], 'the approach Waystone');
    assert.equal(Play.gotoRoom(id, 'south', { instant: true }), true);
    assert.ok(Boss.active && Boss.active.kind === kind, kind + ' is in the arena');
    assert.deepEqual(
      [inSlot().pos.room, inSlot().pos.spawn],
      ['hg_01', 'default'],
      'with the boss alive a load goes to the approach Waystone',
    );
    Combat.damage(Boss.active.entity, 1e6);
    fell(kind);
    assert.deepEqual(
      [Game.pos.room, Game.pos.spawn],
      [id, 'south'],
      'the load place is the arena, at the entry the hero used',
    );
    assert.equal(Save.dirty(), false, 'and the autosave after the fall holds it');
    assert.deepEqual([inSlot().pos.room, inSlot().pos.spawn], [id, 'south']);
    assert.ok(inSlot().flags.includes('boss.' + kind + '.dead'));
    loadBack();
    assert.ok(Play.room);
    assert.equal(Play.room.id, id, 'the hero stands in the arena');
    assert.ok(Hero.e);
    assert.deepEqual([Hero.e.x, Hero.e.y], [(12 + 0.5) * Const.TILE, (11 + 0.5) * Const.TILE], 'on the entry tile');
    assert.equal(Flags.get('boss.' + kind + '.dead'), true, 'the boss stays dead');
    assert.equal(Boss.active, null, 'and does not stand up again');
    for (let i = 0; i < 30; i++) Play.simulate();
    assert.equal(Boss.active, null);
    assert.equal(Play.mode, 'playing');
    assert.deepEqual([Game.pos.room, Game.pos.spawn], [id, 'south']);
    // A later save and load from there keeps the place.
    Game.res.glim += 1;
    State.touch();
    assert.equal(Play.save('manual'), true);
    loadBack();
    assert.equal(Play.room.id, id);
    Play.quitToTitle();
  }
});

test('the load place waits for the defeat scene to end, and for the last boss of a room with two', () => {
  // With a defeat scene: nothing moves until the scene is over.
  let after = /** @type {(() => void) | null} */ (null);
  Cue.bind('cutscene', (id, done) => {
    after = done;
  });
  const colossus = Registry.get('boss', 'colossus');
  assert.ok(colossus);
  colossus.defeat = 'zz_kernel_defeat';
  begin();
  assert.equal(Play.gotoRoom('zz_kernel_arena_colossus', 'default', { instant: true }), true);
  assert.ok(Boss.active);
  Combat.damage(Boss.active.entity, 1e6);
  for (let i = 0; i < 600 && after === null; i++) Play.simulate();
  assert.equal(typeof after, 'function', 'the defeat scene was asked for');
  assert.equal(Flags.get('boss.colossus.dead'), false);
  assert.equal(Game.pos.room, 'hg_01', 'during the scene the load place is still the approach Waystone');
  assert.equal(inSlot().pos.room, 'hg_01');
  /** @type {() => void} */ (after)(); // set by the cue above, as just asserted
  assert.equal(Flags.get('boss.colossus.dead'), true);
  assert.deepEqual(
    [inSlot().pos.room, inSlot().pos.spawn],
    ['zz_kernel_arena_colossus', 'default'],
    'the autosave after the scene holds the arena',
  );
  delete colossus.defeat;
  Play.quitToTitle();

  // The event for a boss that is not in this room, or that is not dead by its flag, changes nothing.
  begin();
  Flags.set('boss.colossus.dead');
  assert.equal(Play.save('manual'), true);
  Events.emit('boss:dead', { kind: 'colossus' });
  assert.equal(Save.dirty(), false, 'in a room that does not hold that boss the state is not touched');
  assert.equal(Play.gotoRoom('zz_kernel_arena_briarmother', 'default', { instant: true }), true);
  Events.emit('boss:dead', { kind: 'briarmother' });
  assert.equal(Game.pos.room, 'hg_01', 'the flag says she lives: the load place stays');
  Play.quitToTitle();

  // Two bosses in one room: the arena is not safe until both are dead.
  begin();
  assert.equal(Play.gotoRoom('zz_kernel_arena_two', 'default', { instant: true }), true);
  Events.emit('boss:dead', { kind: 'bellowsking' });
  assert.equal(Game.pos.room, 'hg_01', 'a boss of another room changes nothing');
  Flags.set('boss.briarmother.dead');
  Events.emit('boss:dead', { kind: 'briarmother' });
  assert.equal(Game.pos.room, 'hg_01', 'one of two: the load place stays at the approach Waystone');
  Flags.set('boss.glasswarden.dead');
  Events.emit('boss:dead', { kind: 'glasswarden' });
  assert.equal(Game.pos.room, 'zz_kernel_arena_two', 'both dead: the arena');
  Play.quitToTitle();
});
