// The dialogue runner and the cutscene runner without a browser. ARCHITECTURE 3.21, 4.2, 4.3.
// The game layer is the real one (Play, Boss, Entities, Flags); the content is defined here: two rooms, a
// stand-in boss, dialogues and cutscenes. Every test drives Play.step, the step the play scene runs.
// The skip rule: a cutscene skipped at any point leaves exactly the state that watching it leaves.
import { test } from 'node:test';
import assert from 'node:assert/strict';

/** @typedef {import('./ui.lib.mjs').ScreenUi} ScreenUi */

// A stand-in canvas for Node: every call is accepted, text is 9 px per character.
/** @type {{ globalAlpha: number, lineWidth: number, [key: string | symbol]: unknown }} */
const properties = { globalAlpha: 1, lineWidth: 1 };
// Not a context, on purpose: the stand-in is handed to the code under test as one.
const ctx = /** @type {CanvasRenderingContext2D} */ (
  /** @type {unknown} */ (
    new Proxy(function () {}, {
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
    })
  )
);
// A stand-in with only what the code under test calls.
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

const {
  Registry: Registry,
  defineRoom,
  defineObject,
  defineBoss,
  defineScreen,
  defineStrings,
  defineFlags,
  defineDialogue,
  defineNpcTalk,
  defineCutscene,
} = await import('../../src/core/registry.js');
const { Log } = await import('../../src/core/errors.js');
const { Events } = await import('../../src/core/events.js');
const { Input } = await import('../../src/core/input.js');
const { Options } = await import('../../src/core/options.js');
const { Scenes } = await import('../../src/core/scenes.js');
const { Time } = await import('../../src/core/clock.js');
const { Rng } = await import('../../src/core/rng.js');
const { Platform } = await import('../../src/core/platform/platform.js');
const { Camera } = await import('../../src/gfx/camera.js');
const { Music } = await import('../../src/audio/music.js');
const { Game, State } = await import('../../src/game/state.js');
const { Flags } = await import('../../src/game/flags.js');
const { Entities } = await import('../../src/game/entities.js');
const { Boss } = await import('../../src/game/boss.js');
const { Play } = await import('../../src/game/play.js');
const { Hero } = await import('../../src/game/hero/hero.js');
const ui = await import('../../src/ui/ui.js');
const dialogueModule = await import('../../src/game/dialogue.js');
const cutsceneModule = await import('../../src/game/cutscene.js');
const { UI } = ui,
  { Dialogue } = dialogueModule,
  { Cutscene } = cutsceneModule;

Log.quiet = true;
Play.headless = true;
const input = {
  actions: Object.create(null),
  taps: Object.create(null),
  move: null,
  aim: null,
  text: [],
  releaseAt: Object.create(null),
};
Platform.input.virtual = input;

// ---- content
const WALL = '#'.repeat(40);
/**
 * A walled room of the test content, 40 by 20.
 * @param {string} id the room id
 * @param {Partial<import('../../src/world/puzzle-core.js').RoomDefinition>} [more] fields that take the place of the
 *   defaults
 * @returns {import('../../src/world/puzzle-core.js').RoomDefinition} the room
 */
function room(id, more) {
  const layout = [WALL];
  for (let y = 1; y <= 18; y++) layout.push('#' + '.'.repeat(38) + '#');
  layout.push(WALL);
  return Object.assign(
    {
      id,
      name: id,
      region: 'hearthglade',
      w: 40,
      h: 20,
      layout,
      objects: [],
      spawns: { default: [5, 10] },
      props: {},
      hints: [],
      onEnter: null,
    },
    more || {},
  );
}
defineObject('zz_kernel_mark', {});
defineRoom(room('hg_01', { objects: [{ type: 'zz_kernel_mark', id: 'lantern', x: 30, y: 4 }] }));
defineRoom(
  room('zz_kernel_arena', {
    props: { music: 'thornwood' },
    objects: [{ type: 'boss', kind: 'briarmother', x: 20, y: 10 }],
  }),
);
defineBoss('briarmother', {
  r: 30,
  bars: [100],
  move: 'fixed',
  music: 'boss',
  intro: 'cs_briarmother_intro',
  defeat: 'cs_briarmother_defeat',
  update() {},
  draw() {},
});

/** @type {{ credits: unknown, pause: number }} what the credits screen was opened with, and how often pause opened */
const shown = { credits: null, pause: 0 };
defineScreen('dialogue', { modal: false, layout() {} });
defineScreen('hud', { modal: false, layout() {} });
defineScreen('smith', {
  modal: true,
  pause: true,
  layout(/** @type {ScreenUi} */ builder) {
    builder.button('x', 0, 0, 10, 10, 'x', () => {});
  },
});
defineScreen('pause', {
  modal: true,
  pause: true,
  enter() {
    shown.pause++;
  },
  layout(/** @type {ScreenUi} */ builder) {
    builder.button('x', 0, 0, 10, 10, 'x', () => {});
  },
});
defineScreen('credits', {
  modal: false,
  enter(/** @type {ScreenUi} */ builder, /** @type {unknown} */ params) {
    shown.credits = params;
  },
  layout() {},
});

defineStrings('en', {
  'name.maren': 'Elder Maren',
  'name.hero': '{name}',
  'sys.cs.skip': 'Hold to skip',
  'boss.briarmother.name': 'The Stand-in',
  'dlg.zz_kernel_talk.1': 'From the strings file, {name}.',
  'dlg.zz_kernel_talk.2.c1': 'The forge (translated).',
  'cs.zz_kernel_all.4': 'A Title (translated)',
  'cs.zz_kernel_all.4.s': 'A sub (translated)',
  'cs.cs_credits.0.1': 'Second credit (translated)',
});
defineFlags([
  'zz_kernel_met',
  'zz_kernel_more',
  'zz_kernel_said',
  'zz_kernel_flag',
  'zz_kernel_relic',
  'zz_kernel_end',
]);
defineDialogue({
  zz_kernel_talk: {
    speaker: 'maren',
    lines: [
      { text: 'A *first* line: ten.', set: ['zz_kernel_met'] },
      { speaker: 'hero', text: 'Replaced by the strings file.' },
      {
        speaker: 'narrator',
        text: 'Which way?',
        choice: [
          { text: 'Tell me more.', to: 'zz_kernel_more', set: ['zz_kernel_more'] },
          { text: 'The forge.', to: '@smith' },
          { text: 'That is all.', to: null },
        ],
      },
    ],
  },
  zz_kernel_more: { speaker: 'maren', lines: [{ text: 'More, then.' }] },
  zz_kernel_lines: {
    speaker: 'maren',
    lines: [{ text: 'A line inside a cutscene.' }, { text: 'Its second line sets a flag.', set: ['zz_kernel_said'] }],
  },
});
defineNpcTalk({
  maren: [
    { when: 'flag:zz_kernel_met', say: 'zz_kernel_more' },
    { when: '', say: 'zz_kernel_talk' },
  ],
});

defineCutscene({
  id: 'zz_kernel_all',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true, duration: 0.2 }, // 0
    { do: 'camera', to: [30, 10], duration: 0.5, zoom: 1.5 }, // 1
    { do: 'actor', id: 'guide', action: 'spawn', sprite: 'npc:maren', at: [20, 10] }, // 2
    { do: 'actor', id: 'ghost', action: 'spawn', at: 'hero' }, // 3
    { do: 'title', text: 'A Title', subtitle: 'A sub', duration: 0.4 }, // 4
    { do: 'caption', text: 'A caption for {name}.', duration: 0.6, wait: false }, // 5
    { do: 'actor', id: 'guide', action: 'move', to: [24, 12], duration: 0.5, keep: true }, // 6
    { do: 'actor', id: 'guide', action: 'face', to: 'hero' }, // 7
    { do: 'say', dialogue: 'zz_kernel_lines' }, // 8
    { do: 'music', id: 'ending', fade: 0.5 }, // 9
    { do: 'shake', amount: 0.3 },
    { do: 'flash', alpha: 0.3, duration: 0.2 },
    { do: 'sfx', id: 'zz_kernel_sfx' }, // 10 11 12
    { do: 'fx', id: 'zz_kernel_fx', at: 'obj:lantern' }, // 13
    {
      do: 'panel',
      art: 'zz_kernel_art',
      duration: 0.3,
      pan: { from: [0.4, 0.5, 1], to: [0.6, 0.5, 1.2] },
      lines: [{ text: 'In the painting.', at: 0.1 }],
    }, // 14
    { do: 'fade', alpha: 1, duration: 0.2 }, // 15
    { do: 'actor', id: 'ghost', action: 'remove' }, // 16
    { do: 'flag', set: 'zz_kernel_flag' }, // 17
    { do: 'wait', duration: 0.2 }, // 18
    { do: 'actor', id: 'late', action: 'spawn', at: 'actor:guide', keep: true }, // 19
    { do: 'fade', alpha: 0, duration: 0.2 }, // 20
    { do: 'camera', to: 'hero', duration: 0.2 }, // 21
    { do: 'letterbox', on: false, duration: 0.2 }, // 22
  ],
});
defineCutscene({
  id: 'zz_kernel_short',
  kind: 'scene',
  steps: [
    { do: 'wait', duration: 0.1 },
    { do: 'flag', set: 'zz_kernel_flag' },
  ],
});
defineCutscene({
  id: 'cs_relic_kindle',
  kind: 'scene',
  steps: [
    { do: 'title', text: 'Kindle', duration: 0.2 },
    { do: 'flag', set: 'zz_kernel_relic' },
  ],
});
defineCutscene({
  id: 'cs_ending',
  kind: 'panels',
  music: 'ending',
  panels: [
    { art: 'zz_kernel_a', duration: 0.3, lines: [{ text: 'One.', at: 0.1 }] },
    {
      art: 'zz_kernel_b',
      duration: 0.3,
      pan: { from: [0, 0, 1], to: [1, 1, 1] },
      lines: [
        { text: 'Two.', at: 0.1 },
        { text: 'Three, {name}.', at: 0.6 },
      ],
    },
  ],
});
defineCutscene({
  id: 'cs_credits',
  kind: 'panels',
  music: 'title',
  panels: [
    {
      art: 'credits_bg',
      duration: 0.6,
      lines: [
        { text: 'First credit', at: 0.1 },
        { text: 'Second credit', at: 0.3 },
      ],
    },
  ],
});
defineCutscene({
  id: 'zz_kernel_lost',
  kind: 'scene',
  steps: [
    { do: 'camera', to: 'obj:zz_kernel_nobody', duration: 0.2 },
    { do: 'fx', id: 'zz_kernel_fx', at: 'obj:zz_kernel_nobody' },
    { do: 'wait', duration: 0.1 },
  ],
});
defineCutscene({
  id: 'cs_briarmother_intro',
  kind: 'scene',
  steps: [
    { do: 'camera', to: 'boss', duration: 0.3 },
    { do: 'wait', duration: 0.2 },
  ],
});
defineCutscene({
  id: 'cs_briarmother_defeat',
  kind: 'scene',
  steps: [
    { do: 'camera', to: 'boss', duration: 0.3 },
    { do: 'fx', id: 'zz_kernel_fx', at: 'boss' },
    { do: 'wait', duration: 0.2 },
    { do: 'flag', set: 'zz_kernel_end' },
  ],
});

Scenes.define('title', {});
Scenes.define('play', {});
ui.install();
dialogueModule.install();
cutsceneModule.install();
/** @type {string[]} */
const seen = [];
for (const name of /** @type {const} */ ([
  'cutscene:start',
  'cutscene:end',
  'dialogue:start',
  'dialogue:line',
  'dialogue:end',
])) {
  Events.on(name, (/** @type {{ id: string, index?: number, skipped?: boolean }} */ payload) => {
    seen.push(
      name +
        ' ' +
        payload.id +
        (payload.skipped ? ' skipped' : '') +
        (payload.index !== undefined ? ' ' + payload.index : ''),
    );
  });
}

// ---- the harness
/**
 * A new game in `roomId`, from the title: the same start for every run that is compared.
 * @param {string} [roomId] the room, hg_01 when left out
 */
function fresh(roomId) {
  for (const action of Object.keys(input.actions)) input.actions[action] = false;
  for (const tap of Object.keys(input.taps)) input.taps[tap] = false;
  Scenes.go('title');
  Music.play(null, { fade: 0 });
  Options.reset();
  State.newGame({ name: 'Wren' });
  Game.pos.room = roomId || 'hg_01';
  Play.start();
  Log.clear();
  seen.length = 0;
  shown.credits = null;
  shown.pause = 0;
}
/**
 * @param {number} count how many play steps
 * @param {string} [tap] an action pressed in the first
 */
function steps(count, tap) {
  for (let i = 0; i < count; i++) {
    if (tap && i === 0) input.taps[tap] = true;
    Play.step();
  }
}
/**
 * Everything that is saved, and everything a player could tell apart, as plain data.
 * @typedef {{ game: { flags: string[], [key: string]: unknown }, mode: string, context: string, music: string | null,
 *   cutscene: unknown,
 *   dialogue: unknown, open: string[], camera: unknown[], time: number, rng: number, hero: number[],
 *   neutrals: number, enemies: number, boss: string | null }} Snapshot
 */
/** @returns {Snapshot} the state now */
function state() {
  /** @type {Record<string, unknown>} */
  const snapshot = {};
  for (const [key, value] of Object.entries(Game)) {
    snapshot[key] =
      value instanceof Set ? [...value].sort() : value instanceof Map ? [...value.entries()].sort() : value;
  }
  const hero = Hero.e;
  assert.ok(hero);
  return JSON.parse(
    JSON.stringify({
      game: snapshot,
      mode: Play.mode,
      context: Input.context,
      music: Music.current,
      cutscene: Cutscene.snapshot(),
      dialogue: Dialogue.active,
      open: UI.snapshot().open,
      camera: [Camera.x, Camera.y, Camera.zoom, Camera.busy],
      time: Time.scale,
      rng: Rng.game.state,
      hero: [hero.x, hero.y, hero.hp],
      neutrals: Entities.neutrals.filter((entity) => !entity.removed).length,
      enemies: Entities.enemies.filter((entity) => !entity.removed).length,
      boss: Boss.active ? Boss.active.kind : null,
    }),
  );
}
/**
 * Steps until no cutscene runs: the watcher presses confirm when a line has finished typing.
 * @param {number} skipAt the cutscene is skipped after that many steps; -1: watched to its end
 * @returns {{ steps: number, marks: number[], end: Snapshot, later: Snapshot }} the steps it took, the step counts at
 *   which a new step or a new dialogue line began, the state at its end and 90 steps later
 */
function through(skipAt) {
  /** @type {number[]} */
  const marks = [];
  let stepCount = 0,
    last = '';
  while (Cutscene.active && stepCount < 20000) {
    if (stepCount === skipAt) {
      Cutscene.skip();
      break;
    }
    if (Dialogue.active && Dialogue.view.done) input.taps.confirm = true;
    Play.step();
    stepCount++;
    const key =
      Cutscene.active + ':' + Cutscene.snapshot().step + ':' + (Dialogue.active ? Dialogue.snapshot().index : -1);
    if (key !== last) {
      last = key;
      marks.push(stepCount);
    }
  }
  assert.ok(stepCount < 20000, 'the cutscene ends');
  const end = state();
  steps(90);
  return { steps: stepCount, marks, end, later: state() };
}
// What must be equal the moment a cutscene ends, however it ended. (The rest is compared 90 steps later.)
/**
 * @param {Snapshot} snapshot a state()
 * @returns {Partial<Snapshot>} the fields that must be equal the moment a cutscene ends
 */
function core(snapshot) {
  return {
    game: snapshot.game,
    mode: snapshot.mode,
    context: snapshot.context,
    music: snapshot.music,
    cutscene: snapshot.cutscene,
    dialogue: snapshot.dialogue,
    open: snapshot.open,
    rng: snapshot.rng,
    neutrals: snapshot.neutrals,
    enemies: snapshot.enemies,
    boss: snapshot.boss,
  };
}
const errors = () => Log.errors.filter((error) => error.type !== 'log.warn').map((error) => error.msg);

// ---- the dialogue runner
test('dialogue: mode, context, the typewriter, flags when a line is shown, the strings file, the name plate', () => {
  fresh();
  let ended = 0;
  assert.equal(
    Dialogue.start('zz_kernel_talk', {
      onEnd() {
        ended++;
      },
    }),
    true,
  );
  assert.deepEqual(
    [Play.mode, Input.context, UI.isOpen('dialogue'), Dialogue.active],
    ['dialogue', 'dialogue', true, true],
  );
  let dialogue = Dialogue.snapshot();
  assert.deepEqual(
    [
      dialogue.id,
      dialogue.index,
      dialogue.speakerId,
      dialogue.speaker,
      dialogue.text,
      dialogue.shown,
      dialogue.done,
      dialogue.choices,
    ],
    ['zz_kernel_talk', 0, 'maren', 'Elder Maren', 'A *first* line: ten.', 0, false, null],
  );
  assert.equal(Flags.get('zz_kernel_met'), true, "a line's flags are set when it is first shown");
  steps(20);
  assert.equal(Dialogue.view.shown, 15, '45 characters a second: 15 after 20 steps');
  steps(1, 'cancel');
  assert.deepEqual(
    [Dialogue.view.done, Dialogue.view.shown, Dialogue.snapshot().index],
    [true, 18, 0],
    'cancel finishes the typing; the marks of emphasis are not counted',
  );
  steps(1, 'cancel');
  assert.equal(Dialogue.snapshot().index, 0, 'and does nothing more');
  steps(1, 'confirm');
  dialogue = Dialogue.snapshot();
  assert.deepEqual(
    [dialogue.index, dialogue.speakerId, dialogue.speaker, dialogue.text],
    [1, 'hero', 'Wren', 'From the strings file, Wren.'],
    'dlg.<id>.<line> wins over the text in the data; {name} is the hero',
  );
  steps(3);
  steps(1, 'confirm');
  assert.deepEqual([Dialogue.snapshot().index, Dialogue.view.done], [1, true], 'confirm first finishes the typing');
  steps(1, 'confirm');
  dialogue = Dialogue.snapshot();
  assert.deepEqual(
    [dialogue.index, dialogue.speakerId, dialogue.speaker, dialogue.choices],
    [2, 'narrator', '', null],
    'the narrator has no name plate; the choices wait for the line',
  );
  steps(40);
  dialogue = Dialogue.snapshot();
  assert.deepEqual(
    [dialogue.done, dialogue.choices, dialogue.choiceIndex],
    [true, ['Tell me more.', 'The forge (translated).', 'That is all.'], 0],
  );
  steps(1, 'up');
  assert.equal(Dialogue.view.choiceIndex, 2, 'up wraps');
  steps(1, 'down');
  steps(1, 'down');
  assert.equal(Dialogue.view.choiceIndex, 1);
  steps(1, 'up');
  steps(1, 'confirm');
  dialogue = Dialogue.snapshot();
  assert.deepEqual(
    [dialogue.id, dialogue.index, Flags.get('zz_kernel_more'), ended, Play.mode],
    ['zz_kernel_more', 0, true, 0, 'dialogue'],
    'a choice sets its flags and goes on to its dialogue; onEnd waits',
  );
  steps(30, 'confirm');
  steps(1, 'confirm');
  assert.deepEqual(
    [Dialogue.active, ended, Play.mode, Input.context, UI.isOpen('dialogue')],
    [false, 1, 'playing', 'game', false],
  );
  assert.deepEqual(seen, [
    'dialogue:start zz_kernel_talk',
    'dialogue:line zz_kernel_talk 0',
    'dialogue:line zz_kernel_talk 1',
    'dialogue:line zz_kernel_talk 2',
    'dialogue:end zz_kernel_talk',
    'dialogue:start zz_kernel_more',
    'dialogue:line zz_kernel_more 0',
    'dialogue:end zz_kernel_more',
  ]);
  assert.deepEqual(errors(), []);
});

test('dialogue: a choice may end the talk or open a screen; advance and choose work from tests; instant text', () => {
  fresh();
  Options.set('textSpeed', 'instant');
  let ended = 0;
  Dialogue.start('zz_kernel_talk', {
    onEnd() {
      ended++;
    },
  });
  assert.equal(Dialogue.view.done, true, 'instant: the whole line at once');
  Dialogue.advance();
  Dialogue.advance();
  assert.ok(Dialogue.view.choices);
  assert.equal(Dialogue.view.choices.length, 3);
  Dialogue.choose(7);
  assert.equal(Dialogue.active, true, 'a choice that is not there is ignored');
  Dialogue.choose(1);
  assert.deepEqual(
    [Dialogue.active, ended, UI.top, Play.mode],
    [false, 1, 'smith', 'menu'],
    '@smith ends the talk, then opens the screen',
  );
  UI.close('smith');
  Dialogue.start('zz_kernel_talk', {
    onEnd() {
      ended++;
    },
  });
  Dialogue.advance();
  Dialogue.advance();
  Dialogue.choose(2);
  assert.deepEqual([Dialogue.active, ended, Play.mode], [false, 2, 'playing'], '`to: null` ends it');
  Options.reset();
  assert.deepEqual(errors(), []);
});

test('dialogue: talk() takes the first rule that holds and sets talk.<npc>; unknown ids end at once', () => {
  fresh();
  assert.equal(Dialogue.talk('maren'), true);
  assert.deepEqual(
    [Dialogue.snapshot().id, Dialogue.snapshot().npc, Flags.get('talk.maren')],
    ['zz_kernel_talk', 'maren', true],
  );
  Dialogue.abort();
  assert.deepEqual([Dialogue.active, Play.mode], [false, 'playing']);
  assert.equal(Dialogue.talk('maren'), true);
  assert.equal(
    Dialogue.snapshot().id,
    'zz_kernel_more',
    'the first line set zz_kernel_met, so the first rule holds now',
  );
  Dialogue.abort();
  let ended = 0;
  assert.equal(
    Dialogue.start('zz_kernel_nope', {
      onEnd() {
        ended++;
      },
    }),
    false,
  );
  assert.equal(Dialogue.talk('fenn'), false);
  assert.deepEqual(
    [ended, Dialogue.active, Log.missingList.filter((key) => /^(dialogue|talk):/.test(key))],
    [1, false, ['dialogue:zz_kernel_nope', 'talk:fenn']],
  );
});

test('dialogue: a pause screen freezes it; leaving the room or the play scene drops it without onEnd', () => {
  fresh();
  let ended = 0;
  Dialogue.start('zz_kernel_more', {
    onEnd() {
      ended++;
    },
  });
  steps(5);
  const shownBefore = Dialogue.view.shown;
  UI.open('pause');
  steps(30, 'confirm');
  assert.deepEqual(
    [Dialogue.view.shown, Dialogue.active, Play.mode],
    [shownBefore, true, 'menu'],
    'nothing types and no key reaches it',
  );
  UI.close('pause');
  assert.deepEqual([Play.mode, Input.context], ['dialogue', 'dialogue']);
  steps(5);
  assert.ok(Dialogue.view.shown > shownBefore);
  Play.gotoRoom('hg_01', 'default', { instant: true });
  assert.deepEqual([Dialogue.active, ended, Play.mode], [false, 0, 'playing']);
  Dialogue.start('zz_kernel_more', {
    onEnd() {
      ended++;
    },
  });
  Play.quitToTitle();
  assert.deepEqual([Dialogue.active, ended, UI.isOpen('dialogue')], [false, 0, false]);
});

// ---- the cutscene runner
test('cutscene, watched: every kind of step, in order', () => {
  fresh();
  let ended = 0;
  assert.equal(
    Cutscene.play('zz_kernel_all', {
      onEnd() {
        ended++;
      },
    }),
    true,
  );
  assert.deepEqual(
    [Cutscene.active, Play.mode, Input.context, UI.isOpen('cutscene'), Cutscene.snapshot().step],
    ['zz_kernel_all', 'cutscene', 'cutscene', true, 0],
    'it begins in the step that asked',
  );
  steps(12);
  assert.equal(Cutscene.snapshot().step, 1, 'letterbox 0.2 s holds the scene for 12 steps');
  steps(30);
  let cutscene = Cutscene.snapshot();
  assert.deepEqual(
    [
      cutscene.step,
      cutscene.title,
      cutscene.sub,
      cutscene.actors.map((actor) => actor.id + ' ' + actor.sprite + ' ' + actor.x + ',' + actor.y),
    ],
    [4, 'A Title (translated)', 'A sub (translated)', ['ghost hero 220,420', 'guide npc:maren 820,420']],
    'the camera took 0.5 s; two actors spawned in no time; the title card reads cs.<id>.<step> and .s',
  );
  assert.deepEqual([Camera.x, Camera.y, Camera.zoom], [1220, 420, 1.5], 'the camera is on tile 30,10');
  assert.equal(
    Cutscene.actor('guide'),
    Entities.neutrals.find((entity) => entity.data === 'npc:maren'),
    'an actor is a neutral entity of the room',
  );
  steps(24);
  cutscene = Cutscene.snapshot();
  assert.deepEqual(
    [cutscene.step, cutscene.caption, cutscene.title],
    [6, 'A caption for Wren.', null],
    '`wait: false`: the caption stays up while the next step runs',
  );
  steps(15);
  const guide = Cutscene.actor('guide');
  assert.ok(guide);
  assert.ok(guide.x > 820 && guide.x < 980 && guide.y > 420 && guide.y < 500, 'the actor is walking');
  steps(15);
  assert.deepEqual(
    [Cutscene.snapshot().step, guide.x, guide.y, Dialogue.snapshot().id, Play.mode, Input.context],
    [8, 980, 500, 'zz_kernel_lines', 'dialogue', 'dialogue'],
    'it arrived; `say` hands the scene to the dialogue',
  );
  assert.ok(Math.abs(guide.facing - Math.atan2(420 - 500, 220 - 980)) < 1e-9, 'and faces the hero');
  steps(200);
  assert.equal(Cutscene.snapshot().step, 8, 'a `say` waits for the player');
  steps(1, 'confirm');
  steps(60);
  steps(1, 'confirm');
  assert.deepEqual([Dialogue.active, Flags.get('zz_kernel_said'), Play.mode], [false, true, 'cutscene']);
  steps(1);
  cutscene = Cutscene.snapshot();
  assert.deepEqual(
    [cutscene.step, cutscene.panel, Music.current],
    [14, 'zz_kernel_art', 'ending'],
    'music, shake, flash, sfx and fx take no time',
  );
  steps(8);
  assert.equal(Cutscene.snapshot().caption, 'In the painting.', 'a panel line shows from its `at`');
  steps(58);
  assert.deepEqual(
    [Cutscene.snapshot().step, Cutscene.snapshot().panel],
    [15, null],
    'a panel holds for its duration + 0.8 s',
  );
  steps(12 + 12);
  cutscene = Cutscene.snapshot();
  assert.deepEqual(
    [cutscene.step, Flags.get('zz_kernel_flag'), cutscene.actors.map((actor) => actor.id)],
    [20, true, ['guide', 'late']],
    'the ghost was removed, the flag set, the wait done, and one more actor stands on the guide',
  );
  assert.equal(ended, 0);
  steps(12 + 12 + 12);
  assert.deepEqual(
    [Cutscene.active, ended, Play.mode, Input.context, UI.isOpen('cutscene')],
    [null, 1, 'playing', 'game', false],
  );
  assert.deepEqual(
    [Camera.x, Camera.y, Camera.zoom, Camera.busy],
    [480, 420, 1, false],
    'the camera is back on the hero',
  );
  assert.deepEqual(
    Cutscene.snapshot().actors.map((actor) => [actor.id, actor.x, actor.y, actor.keep]),
    [
      ['guide', 980, 500, true],
      ['late', 980, 500, true],
    ],
    'actors with `keep` stay in the room',
  );
  assert.equal(Flags.get('cs.zz_kernel_all'), false, 'cs.<id> exists only for the ids in CUTSCENE_IDS');
  assert.deepEqual(
    seen.filter((event) => event.startsWith('cutscene')),
    ['cutscene:start zz_kernel_all', 'cutscene:end zz_kernel_all'],
  );
  assert.deepEqual(errors(), []);
  Play.gotoRoom('hg_01', 'default', { instant: true });
  assert.deepEqual([Cutscene.snapshot().actors, Cutscene.actor('guide')], [[], null], 'and go when the room is left');
});

test('skip equality: skipped at the start of every step and line, and inside each, the state is the watched one', (context) => {
  fresh();
  Cutscene.play('zz_kernel_all');
  const watched = through(-1);
  assert.ok(
    watched.end.game.flags.includes('zz_kernel_said') &&
      watched.end.game.flags.includes('zz_kernel_flag') &&
      watched.end.music === 'ending',
  );
  const skipPoints = new Set([0]);
  for (const mark of watched.marks) {
    for (const offset of [0, 1, 5]) if (mark + offset < watched.steps) skipPoints.add(mark + offset);
  }
  let runs = 0;
  for (const skipAfter of [...skipPoints].sort((left, right) => left - right)) {
    fresh();
    Cutscene.play('zz_kernel_all');
    const run = through(skipAfter);
    assert.deepEqual(core(run.end), core(watched.end), 'skipped after ' + skipAfter + ' steps: the state at the end');
    assert.deepEqual(run.later, watched.later, 'skipped after ' + skipAfter + ' steps: the state 90 steps later');
    assert.deepEqual(errors(), [], 'skipped after ' + skipAfter + ' steps');
    runs++;
  }
  assert.ok(watched.marks.length >= 12 && runs >= 30);
  context.diagnostic('watched: ' + watched.steps + ' steps; skipped at ' + runs + ' points');
});

test('skip by key: holding skip for 0.8 s, or confirm while a line is up; a tap does not skip', () => {
  fresh();
  Cutscene.play('zz_kernel_all');
  const watched = through(-1);
  const hold = (/** @type {string} */ action) => {
    input.actions[action] = true;
    let count = 0;
    while (Cutscene.active && count < 100) {
      steps(1);
      count++;
    }
    input.actions[action] = false;
    return count;
  };
  fresh();
  Cutscene.play('zz_kernel_all');
  steps(3, 'skip');
  steps(20);
  assert.equal(Cutscene.active, 'zz_kernel_all', 'a tap is not a skip');
  input.actions.skip = true;
  steps(40);
  assert.ok(Cutscene.active && Cutscene.snapshot().hold > 0.6, 'the hold is counted (and drawn as a filling ring)');
  assert.ok(hold('skip') <= 10, '0.8 s in all');
  assert.equal(Cutscene.active, null);
  const end = state();
  steps(90);
  assert.deepEqual(core(end), core(watched.end));
  assert.deepEqual(state(), watched.later);
  // inside a `say` the dialogue has the keys: confirm, held on
  fresh();
  Cutscene.play('zz_kernel_all');
  while (!Dialogue.active) steps(1);
  steps(10);
  input.actions.confirm = true;
  steps(1);
  assert.deepEqual([Dialogue.view.done, Dialogue.snapshot().index], [true, 0], 'the press itself finishes the line');
  const heldSteps = hold('confirm');
  assert.ok(heldSteps >= 45 && heldSteps <= 50, 'and skips the scene after 0.8 s: ' + heldSteps);
  assert.deepEqual([Cutscene.active, Dialogue.active, Play.mode], [null, false, 'playing']);
  assert.deepEqual(
    seen.filter((event) => event.startsWith('cutscene:end')),
    ['cutscene:end zz_kernel_all skipped'],
  );
  const end2 = state();
  steps(90);
  assert.deepEqual(core(end2), core(watched.end));
  assert.deepEqual(state(), watched.later);
  assert.deepEqual(errors(), []);
});

test('requests: a queue of four while one runs; unknown ids and `once` end at once; onEnd always runs', () => {
  fresh();
  const order = [];
  Events.on('cutscene:start', (payload) => {
    order.push(payload.id);
  });
  /** @type {string[]} */
  const done = [];
  assert.equal(
    Cutscene.play('zz_kernel_nope', {
      onEnd() {
        done.push('nope');
      },
    }),
    false,
  );
  assert.deepEqual(
    [done, Cutscene.active, Log.missingList.includes('cutscene:zz_kernel_nope')],
    [['nope'], null, true],
  );
  order.length = 0;
  assert.equal(
    Cutscene.play('zz_kernel_short', {
      onEnd() {
        done.push('a');
      },
    }),
    true,
  );
  for (const name of ['b', 'c', 'd', 'e']) {
    assert.equal(
      Cutscene.play('zz_kernel_short', {
        onEnd() {
          done.push(name);
        },
      }),
      true,
    );
  }
  assert.equal(
    Cutscene.play('zz_kernel_short', {
      onEnd() {
        done.push('f');
      },
    }),
    false,
    'the sixth is not taken',
  );
  assert.deepEqual([done, Cutscene.snapshot().queued], [['nope', 'f'], 4]);
  through(-1);
  assert.deepEqual([done, order.length, Play.mode], [['nope', 'f', 'a', 'b', 'c', 'd', 'e'], 5, 'playing']);
  // once
  Flags.set('cs.cs_credits');
  assert.equal(
    Cutscene.play('cs_credits', {
      once: true,
      onEnd() {
        done.push('once');
      },
    }),
    false,
  );
  assert.deepEqual([done[done.length - 1], Cutscene.active], ['once', null]);
});

test('relics: the room trigger plays cs_relic_<id> through the cue; the runner starts none on its own', async () => {
  const { Cue } = await import('../../src/core/cue.js');
  fresh();
  Events.emit('item:relic', { id: 'kindle' });
  steps(3);
  assert.equal(Cutscene.active, null, 'taking a relic plays nothing by itself');
  let ended = 0;
  Cue.run('cutscene', 'cs_relic_kindle', () => {
    ended++;
  });
  assert.deepEqual([Cutscene.active, Play.mode], ['cs_relic_kindle', 'cutscene']);
  assert.equal(
    Cutscene.play('cs_relic_kindle', {
      once: true,
      onEnd() {
        ended += 10;
      },
    }),
    false,
    '`once` while it runs: answered at once, nothing queued',
  );
  assert.deepEqual([ended, Cutscene.snapshot().queued], [10, 0]);
  through(-1);
  assert.deepEqual([ended, Flags.get('cs.cs_relic_kindle'), Flags.get('zz_kernel_relic')], [11, true, true]);
  assert.equal(
    Cutscene.play('cs_relic_kindle', {
      once: true,
      onEnd() {
        ended += 100;
      },
    }),
    false,
    '`once` after it was seen in this save',
  );
  assert.deepEqual([ended, Cutscene.active], [111, null]);
  assert.equal(Cutscene.play('cs_relic_kindle'), true, 'without `once` it plays again');
  Cutscene.skip();
  assert.deepEqual(errors(), []);
});

test('panels, the ending and the credits: cs_credits follows cs_ending; the credits screen gets the lines', () => {
  fresh();
  /** @type {string[]} */
  const order = [];
  assert.equal(Music.current, null);
  Cutscene.play('cs_ending', {
    onEnd() {
      order.push('ending onEnd, credits active: ' + Cutscene.active);
    },
  });
  const cutscene = Cutscene.snapshot();
  assert.deepEqual(
    [cutscene.steps, cutscene.step, cutscene.panel, Music.current, Play.mode],
    [2, 0, 'zz_kernel_a', 'ending', 'cutscene'],
    'a panel cutscene runs as panel steps, with its own music',
  );
  steps(7);
  assert.equal(Cutscene.snapshot().caption, 'One.');
  steps(60);
  assert.deepEqual(
    [Cutscene.snapshot().step, Cutscene.snapshot().panel],
    [1, 'zz_kernel_b'],
    'each panel: its duration + 0.8 s',
  );
  steps(40);
  assert.equal(Cutscene.snapshot().caption, 'Three, Wren.');
  steps(3, 'skip');
  assert.deepEqual(
    [Cutscene.active, order, Flags.get('cs.cs_ending')],
    ['cs_credits', ['ending onEnd, credits active: null'], true],
    "a tap leaves a panel early; the credits start after the ending's own onEnd",
  );
  assert.deepEqual(
    [UI.isOpen('credits'), shown.credits, Music.current],
    [
      true,
      {
        lines: [
          { text: 'First credit', at: 0.1 },
          { text: 'Second credit (translated)', at: 0.3 },
        ],
        duration: 1.4,
      },
      'title',
    ],
  );
  steps(20, 'skip');
  assert.equal(Cutscene.active, 'cs_credits', 'a tap does not move the credits on');
  through(-1);
  assert.deepEqual(
    [Cutscene.active, UI.isOpen('credits'), Flags.get('cs.cs_credits'), Play.mode, Music.current],
    [null, false, true, 'playing', 'hearthglade'],
    "then the game goes on, with the room's music",
  );
  assert.deepEqual(
    seen.filter((event) => event.startsWith('cutscene')),
    ['cutscene:start cs_ending', 'cutscene:end cs_ending', 'cutscene:start cs_credits', 'cutscene:end cs_credits'],
  );
  assert.deepEqual(errors(), []);
  // skipped: the same state, credits and all
  fresh();
  Cutscene.play('cs_ending');
  const watched = through(-1);
  for (const skipAfter of [0, 1, 30, 70]) {
    fresh();
    Cutscene.play('cs_ending');
    steps(skipAfter);
    Cutscene.skip();
    assert.equal(Cutscene.active, 'cs_credits', 'skipping the ending leads to the credits too');
    const run = through(skipAfter === 30 ? 5 : -1);
    assert.deepEqual(core(run.end), core(watched.end));
    assert.deepEqual(run.later, watched.later);
  }
});

test('boss scenes: the intro starts as the arena is entered; `boss` points at the boss, and in the defeat scene at where it fell', () => {
  fresh('zz_kernel_arena');
  assert.ok(Boss.active);
  const boss = Boss.active.entity;
  assert.deepEqual(
    [Cutscene.active, Play.mode, Input.context, boss.asleep, UI.isOpen('cutscene'), UI.isOpen('hud')],
    ['cs_briarmother_intro', 'cutscene', 'cutscene', true, true, true],
  );
  steps(20);
  assert.deepEqual([Camera.x, Camera.y], [boss.x, boss.y], 'the camera went to the boss');
  through(-1);
  assert.deepEqual([boss.asleep, Flags.get('boss.briarmother.seen'), Play.mode], [false, true, 'playing']);
  // the defeat: Boss removes the entity and clears Boss.active before it asks for the scene
  boss.x = 1100;
  boss.y = 300; // it moved in the fight
  steps(2);
  boss.hp = 0;
  /** @type {(entity: typeof boss) => unknown} */ (boss.onZero)(boss); // Boss's barDown, which takes the entity only
  let count = 0;
  while (!Cutscene.active && count++ < 400) steps(1);
  assert.deepEqual(
    [Cutscene.active, Boss.active, Flags.get('boss.briarmother.dead')],
    ['cs_briarmother_defeat', null, false],
  );
  steps(20);
  assert.deepEqual([Camera.x, Camera.y], [1100, 300], 'the camera is where the boss was last seen');
  const watched = through(-1);
  assert.deepEqual(
    [Flags.get('zz_kernel_end'), Flags.get('boss.briarmother.dead'), Flags.get('cs.cs_briarmother_defeat'), Play.mode],
    [true, true, true, 'playing'],
    "the boss's rewards come after the scene",
  );
  assert.deepEqual(errors(), [], 'nothing was logged about a missing target');
  // skipped at once: the same
  fresh('zz_kernel_arena');
  Cutscene.skip();
  const bossEntity = Boss.active.entity;
  assert.deepEqual(
    [Cutscene.active, bossEntity.asleep, Flags.get('boss.briarmother.seen')],
    [null, false, true],
    'a skipped intro wakes the boss too',
  );
  bossEntity.x = 1100;
  bossEntity.y = 300;
  steps(2);
  bossEntity.hp = 0;
  // Boss's barDown, which takes the entity only
  /** @type {(entity: typeof bossEntity) => unknown} */ (bossEntity.onZero)(bossEntity);
  count = 0;
  while (!Cutscene.active && count++ < 400) steps(1);
  const run = through(0);
  assert.deepEqual(run.end.game.flags, watched.end.game.flags);
  assert.deepEqual(
    [run.end.mode, run.end.boss, run.end.enemies],
    [watched.end.mode, watched.end.boss, watched.end.enemies],
  );
  // with no boss in the room at all the hero is used, and that is logged
  fresh();
  Cutscene.play('cs_briarmother_defeat');
  through(-1);
  assert.deepEqual(errors().length, 2);
  assert.match(errors()[0], /nothing to point at for boss; the hero is used/);
});

test('a boss met again: no intro, the name card for one second over play, and it goes with the room', () => {
  fresh('zz_kernel_arena');
  Cutscene.skip();
  assert.equal(Flags.get('boss.briarmother.seen'), true);
  assert.equal(Cutscene.snapshot().title, null, 'no card on the first meeting: the intro has its own');
  Play.enterRoom('hg_01', 'default', { noSave: true });
  Play.enterRoom('zz_kernel_arena', 'default', { noSave: true });
  assert.ok(Boss.active);
  assert.deepEqual(
    [Cutscene.active, Play.mode, Boss.active.entity.asleep, UI.isOpen('cutscene')],
    [null, 'playing', false, true],
    'no cutscene, the fight is on',
  );
  assert.deepEqual(
    [Cutscene.snapshot().title, Cutscene.snapshot().sub],
    ['The Stand-in', ''],
    'a boss without a title line shows the name alone',
  );
  Cutscene.draw(ctx);
  steps(30);
  assert.equal(Cutscene.snapshot().title, 'The Stand-in', 'still up at half a second');
  steps(31);
  assert.deepEqual(
    [Cutscene.snapshot().title, UI.isOpen('cutscene'), Play.mode],
    [null, false, 'playing'],
    'gone after a second',
  );
  // a card is not shown over a cutscene, and leaving the room takes it away
  assert.equal(Cutscene.card('X', '', 1), true);
  Play.enterRoom('hg_01', 'default', { noSave: true });
  assert.deepEqual([Cutscene.snapshot().title, UI.isOpen('cutscene')], [null, false]);
  Cutscene.play('zz_kernel_all');
  assert.equal(Cutscene.card('X', '', 1), false, 'the cutscene owns the card while it plays');
  through(-1);
  assert.deepEqual(errors(), []);
});

test('pause, and leaving: the pause screen freezes a cutscene; a load or a quit drops it with nothing applied', () => {
  fresh();
  Cutscene.play('zz_kernel_all');
  steps(5);
  steps(1, 'pause');
  assert.deepEqual([shown.pause, UI.top, Play.mode, Input.context], [1, 'pause', 'menu', 'menu']);
  const at = Cutscene.snapshot().step;
  input.actions.skip = true;
  steps(120);
  input.actions.skip = false;
  assert.deepEqual(
    [Cutscene.active, Cutscene.snapshot().step],
    ['zz_kernel_all', at],
    'no time passes and no key reaches it',
  );
  UI.close('pause');
  assert.deepEqual([Play.mode, Input.context], ['cutscene', 'cutscene']);
  steps(60);
  assert.ok(Cutscene.snapshot().step > at);
  while (!Dialogue.active) steps(1);
  // a load from the pause menu: the same play scene, a new game in Game, the room built again
  State.newGame({ name: 'Wren' });
  Play.start();
  assert.deepEqual(
    [
      Cutscene.active,
      Dialogue.active,
      Play.mode,
      Input.context,
      UI.snapshot().open,
      Cutscene.snapshot().actors,
      Camera.zoom,
    ],
    [null, false, 'playing', 'game', ['hud'], [], 1],
  );
  assert.deepEqual([Flags.get('zz_kernel_said'), Flags.get('zz_kernel_flag')], [false, false]);
  steps(30);
  assert.equal(Cutscene.active, null);
  Cutscene.play('zz_kernel_all');
  Cutscene.play('zz_kernel_short');
  steps(40);
  Play.quitToTitle();
  assert.deepEqual(
    [
      Cutscene.active,
      Cutscene.snapshot().queued,
      UI.isOpen('cutscene'),
      seen.filter((event) => event.startsWith('cutscene:end')),
    ],
    [null, 0, false, []],
  );
});

test('a cutscene with no game in play (the title) leaves the play mode alone', () => {
  Scenes.go('title');
  State.active = false;
  Log.clear();
  const before = Play.mode;
  let ended = 0;
  Cutscene.play('zz_kernel_short', {
    onEnd() {
      ended++;
    },
  });
  assert.deepEqual([Cutscene.active, Play.mode], ['zz_kernel_short', before]);
  for (let i = 0; i < 20; i++) {
    Input.poll();
    Cutscene.update(1 / 60);
    Input.endStep();
  }
  assert.deepEqual([Cutscene.active, ended, Play.mode], [null, 1, before]);
  assert.equal(Registry.has('cutscene', 'zz_kernel_short'), true);
});

// A room object a cutscene points at may belong to a content set that is
// not in the build. That is a fallback, recorded once on the missing list; it is not an error.
test('a cutscene that points at a room object that is not there uses the hero and records a fallback, not an error', () => {
  fresh();
  assert.equal(Cutscene.play('zz_kernel_lost'), true);
  through(-1);
  assert.equal(Cutscene.active, null);
  assert.deepEqual(errors(), [], 'no error');
  assert.deepEqual(
    Log.missingList.filter((key) => key.startsWith('target:')),
    ['target:zz_kernel_lost:obj:zz_kernel_nobody'],
    'one entry, however many steps pointed there',
  );
  // an object that is in the room is found, and nothing is recorded
  fresh();
  Cutscene.play('zz_kernel_all');
  through(-1);
  assert.deepEqual(
    Log.missingList.filter((key) => key.startsWith('target:')),
    [],
  );
});
