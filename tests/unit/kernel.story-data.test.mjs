// The runners over the story's own data. ARCHITECTURE 3.21: "A unit test in the kernel
// plays every registered cutscene twice (watched and skipped) from the same state and compares".
// Every cutscene in src/story/cutscenes is reached the way the game reaches it (the new-game flow, a room
// trigger's cue, a boss's intro, bar and defeat), watched to its end, then skipped at the start of every
// step, dialogue line and caption and just after; every dialogue in src/story/dialogue is played down every choice.
// The rooms and bosses are stand-ins defined here: the test reads the story set and nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
/** @typedef {import('./ui.lib.mjs').ScreenUi} ScreenUi */
/** @typedef {import('../../src/game/cutscene.js').CutsceneStep} CutsceneStep */
/** @typedef {import('../../src/world/puzzle-core.js').ObjectSpec} ObjectSpec */
/** @typedef {import('../../src/world/puzzle-core.js').RoomDefinition} RoomDefinition */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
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

const { BOSS_KINDS, CUTSCENE_IDS, RELIC_IDS, isOneOf } = await import('../../src/core/const.js');
const {
  Registry: Registry,
  defineRoom,
  defineObject,
  defineBoss,
  defineScreen,
} = await import('../../src/core/registry.js');
const { Log } = await import('../../src/core/errors.js');
const { Events } = await import('../../src/core/events.js');
const { Input } = await import('../../src/core/input.js');
const { Options } = await import('../../src/core/options.js');
const { Scenes } = await import('../../src/core/scenes.js');
const { Time } = await import('../../src/core/clock.js');
const { Rng } = await import('../../src/core/rng.js');
const { Cue } = await import('../../src/core/cue.js');
const { Strings } = await import('../../src/core/strings.js');
const { Platform } = await import('../../src/core/platform/platform.js');
const { Camera } = await import('../../src/gfx/camera.js');
const { Music } = await import('../../src/audio/music.js');
const { Game, State } = await import('../../src/game/state.js');
const { Flags, Condition } = await import('../../src/game/flags.js');
const { Entities } = await import('../../src/game/entities.js');
const { Pickups } = await import('../../src/game/pickups.js');
const { Progress } = await import('../../src/game/progress.js');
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

// ---- the story set, and the two data files of the world that declare flags and quests
const DIRS = ['src/story', 'src/story/cutscenes', 'src/story/dialogue', 'src/story/strings', 'src/world/data'];
const have =
  fs.existsSync(path.join(ROOT, 'src/story/cutscenes')) && fs.existsSync(path.join(ROOT, 'src/story/dialogue'));
if (have) {
  for (const dir of DIRS) {
    if (!fs.existsSync(path.join(ROOT, dir))) continue;
    for (const file of fs.readdirSync(path.join(ROOT, dir)).sort()) {
      if (!file.endsWith('.js') || file.startsWith('_') || file.startsWith('zz_') || file.endsWith('.debug.js')) {
        continue;
      }
      await import(pathToFileURL(path.join(ROOT, dir, file)).href);
    }
  }
}
const CUTSCENES = Registry.ids('cutscene').slice().sort(),
  DIALOGUES = Registry.ids('dialogue').slice().sort(),
  NPCS = Registry.ids('talk').slice().sort();
/**
 * A registered cutscene's steps; the test fails when it is not registered.
 * @param {string} id the cutscene id
 * @returns {CutsceneStep[]} its steps; none for a cutscene of paintings
 */
function stepsOf(id) {
  const definition = Registry.get('cutscene', id);
  assert.ok(definition, id + ' is registered');
  return definition.steps || [];
}
/**
 * A registered dialogue; the test fails when it is not registered.
 * @param {string} id the dialogue id
 * @returns {import('../../src/core/registry.js').DialogueDefinition} it
 */
function dialogueOf(id) {
  const definition = Registry.get('dialogue', id);
  assert.ok(definition, id + ' is registered');
  return definition;
}
/**
 * An NPC's registered talk rules; the test fails when it has none registered.
 * @param {string} npc the NPC id
 * @returns {import('../../src/core/registry.js').TalkRule[]} its rules
 */
function rulesOf(npc) {
  const rules = Registry.get('talk', npc);
  assert.ok(rules, npc + ' has talk rules');
  return rules;
}

// ---- stand-ins: one hub room that holds every object a cutscene points at, one arena for each boss
const objectIds = new Set();
for (const id of CUTSCENES) {
  for (const step of stepsOf(id)) {
    /** @type {Readonly<Record<string, unknown>>} the step's fields, of whichever kind it is */
    const fields = step;
    for (const target of [fields.to, fields.at]) {
      if (typeof target === 'string' && target.startsWith('obj:')) objectIds.add(target.slice(4));
    }
  }
}
const WALL = '#'.repeat(40);
/**
 * A walled room of the test content, 40 by 20.
 * @param {string} id the room id
 * @param {ObjectSpec[]} objects the objects in it
 * @returns {RoomDefinition} the room
 */
function room(id, objects) {
  const layout = [WALL];
  for (let y = 1; y <= 18; y++) layout.push('#' + '.'.repeat(38) + '#');
  layout.push(WALL);
  return {
    id,
    name: id,
    region: 'hearthglade',
    w: 40,
    h: 20,
    layout,
    objects,
    spawns: { default: [5, 10] },
    props: {},
    hints: [],
    onEnter: null,
  };
}
const marks = [...objectIds]
  .sort()
  .map((id, i) => ({ type: 'zz_kernel_mark', id, x: 12 + ((i * 7) % 24), y: 4 + ((i * 5) % 12) }));
defineObject('zz_kernel_mark', {});
defineRoom(room('hg_01', marks));
const has = (/** @type {string} */ id) => Registry.has('cutscene', id);
/** @type {(id: string) => string | undefined} */
const ifScene = (id) => (has(id) ? id : undefined);
for (const kind of BOSS_KINDS) {
  // As ARCHITECTURE 3.18 wires them: an intro, a defeat scene, and for the Colossus a scene before bars 2 and 3
  // and the ending as its defeat.
  const last = kind === 'colossus';
  defineBoss(kind, {
    r: 30,
    move: 'fixed',
    music: 'boss',
    bars: last ? [100, 100, 100] : [100],
    intro: ifScene('cs_' + kind + '_intro'),
    defeat: last ? ifScene('cs_ending') : ifScene('cs_' + kind + '_defeat'),
    barCutscenes: last
      ? [
          null,
          has('cs_colossus_phase2') ? 'cs_colossus_phase2' : null,
          has('cs_colossus_phase3') ? 'cs_colossus_phase3' : null,
        ]
      : [],
    update() {},
    draw() {},
  });
  defineRoom(room('zz_kernel_arena_' + kind, [...marks, { type: 'boss', kind, x: 22, y: 9 }]));
}
for (const id of ['dialogue', 'hud']) defineScreen(id, { modal: false, layout() {} });
for (const id of ['smith', 'board', 'ring']) {
  defineScreen(id, {
    modal: true,
    pause: true,
    layout(/** @type {ScreenUi} */ builder) {
      builder.button('x', 0, 0, 10, 10, 'x', () => {});
    },
  });
}
Scenes.define('title', {});
Scenes.define('play', {});
ui.install();
dialogueModule.install();
cutsceneModule.install();

// ---- the harness (the same as in kernel.story.test.mjs)
/** @param {string} [roomId] the room, hg_01 when left out */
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
}
/** @param {number} count how many play steps */
function steps(count) {
  for (let i = 0; i < count; i++) Play.step();
}
/**
 * Everything that is saved, and everything a player could tell apart, as plain data.
 * @typedef {{ game: { flags: string[], [key: string]: unknown }, mode: string, context: string, music: string | null,
 *   cutscene: unknown, dialogue: unknown, open: string[], camera: unknown[], time: number, rng: number,
 *   hero: number[], neutrals: number, enemies: number, pickups: number, boss: unknown[] | null }} Snapshot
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
      pickups: Pickups.count,
      boss: Boss.active ? [Boss.active.kind, Boss.active.bar, Boss.active.entity.asleep] : null,
    }),
  );
}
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
    pickups: snapshot.pickups,
    boss: snapshot.boss,
  };
}
const errors = () => Log.errors.filter((error) => error.type !== 'log.warn').map((error) => error.msg);
/**
 * Skips whatever plays until `id` has begun.
 * @param {string} id the cutscene
 */
function reach(id) {
  let count = 0;
  while (Cutscene.active !== id && count++ < 3000) {
    if (Cutscene.active) Cutscene.skip();
    else Play.step();
  }
  assert.equal(Cutscene.active, id, 'the game reaches ' + id);
}
/**
 * Watches cutscene `id` (already begun), or skips it after `skipAt` steps. What follows it (a queued cutscene, the
 * credits) is skipped at once in both cases: each has its own turn.
 * @param {string} id the cutscene
 * @param {number} skipAt the step to skip at; -1: watched to its end
 * @returns {{ steps: number, marks: number[], end: Snapshot, later: Snapshot }} the steps it took, the step counts at
 *   which a new step, line or caption began, the state at its end and 90 steps later
 */
function through(id, skipAt) {
  /** @type {number[]} */
  const markSteps = [];
  let count = 0,
    last = '';
  while (Cutscene.active === id && count < 30000) {
    if (count === skipAt) {
      Cutscene.skip();
      break;
    }
    if (Dialogue.active && Dialogue.view.done) input.taps.confirm = true;
    Play.step();
    count++;
    const cutscene = Cutscene.snapshot(),
      key = cutscene.step + ':' + (Dialogue.active ? Dialogue.snapshot().index : -1) + ':' + cutscene.caption;
    if (Cutscene.active === id && key !== last) {
      last = key;
      markSteps.push(count);
    }
  }
  assert.ok(count < 30000, id + ' ends');
  const end = state();
  for (let i = 0; i < 90; i++) {
    if (Cutscene.active) Cutscene.skip();
    Play.step();
  }
  return { steps: count, marks: markSteps, end, later: state() };
}
function fell() {
  assert.ok(Boss.active);
  const boss = Boss.active.entity;
  steps(2);
  boss.hp = 0;
  /** @type {(entity: typeof boss) => unknown} */ (boss.onZero)(boss); // Boss's barDown, which takes the entity only
}
/**
 * How the game comes to each cutscene (ARCHITECTURE 2.3, 3.18, 3.21). A cutscene that is not listed is asked for
 * directly.
 * @param {string} id the cutscene
 */
function begin(id) {
  let watched;
  if (id === 'cs_intro' || id === 'cs_arrival') {
    fresh();
    Cutscene.play('cs_intro', {
      onEnd() {
        Cutscene.play('cs_arrival');
      },
    });
    reach(id);
    return;
  }
  if ((watched = /^cs_relic_(.+)$/.exec(id)) && isOneOf(RELIC_IDS, watched[1])) {
    fresh();
    Progress.grantRelic(watched[1]);
    Cue.run('cutscene', id, () => {}); // nothing waits for its end
    reach(id);
    return;
  } // the room trigger's call
  if ((watched = /^cs_(.+)_intro$/.exec(id)) && isOneOf(BOSS_KINDS, watched[1])) {
    fresh('zz_kernel_arena_' + watched[1]);
    reach(id);
    return;
  }
  if ((watched = /^cs_(.+)_defeat$/.exec(id)) && isOneOf(BOSS_KINDS, watched[1])) {
    fresh('zz_kernel_arena_' + watched[1]);
    if (Cutscene.active) Cutscene.skip();
    fell();
    reach(id);
    return;
  }
  if (id === 'cs_colossus_phase2' || id === 'cs_colossus_phase3' || id === 'cs_ending' || id === 'cs_credits') {
    fresh('zz_kernel_arena_colossus');
    if (Cutscene.active) Cutscene.skip();
    fell();
    if (id === 'cs_colossus_phase2') {
      reach(id);
      return;
    }
    if (Cutscene.active) Cutscene.skip();
    fell();
    if (id === 'cs_colossus_phase3') {
      reach(id);
      return;
    }
    if (Cutscene.active) Cutscene.skip();
    fell();
    reach(id);
    return;
  }
  fresh();
  Cutscene.play(id);
  assert.equal(Cutscene.active, id);
}

// src/story is in every tree the gate runs on, partial gates included, so nothing here is skipped: without it these
// tests fail, as a check that cannot run must.
test('the story set is loaded: every id in CUTSCENE_IDS has a cutscene, and no other', (context) => {
  assert.ok(have, 'src/story/cutscenes and src/story/dialogue are here');
  assert.deepEqual(CUTSCENES, CUTSCENE_IDS.slice().sort());
  assert.ok(DIALOGUES.length > 0 && NPCS.length > 0);
  context.diagnostic(
    CUTSCENES.length +
      ' cutscenes, ' +
      DIALOGUES.length +
      ' dialogues, ' +
      NPCS.length +
      ' NPCs with talk rules; objects pointed at: ' +
      ([...objectIds].sort().join(' ') || 'none'),
  );
});

for (const id of CUTSCENES) {
  test('cutscene ' + id + ': plays to its end, and skipped at any point leaves the watched state', (context) => {
    /** @type {string[]} */
    const seen = [];
    const off = Events.on('cutscene:end', (payload) => {
      seen.push(payload.id + (payload.skipped ? ' skipped' : ''));
    });
    try {
      begin(id);
      const before = errors();
      const watched = through(id, -1);
      assert.deepEqual(before.concat(errors()), [], 'nothing is logged while it is reached and watched');
      assert.ok(seen.includes(id), 'it ended as watched, not skipped');
      assert.equal(watched.end.game.flags.includes('cs.' + id), true, 'flag cs.' + id + ' is set');
      assert.equal(watched.later.mode, 'playing', 'and the game goes on');
      const skipPoints = new Set([0]);
      for (const mark of watched.marks) {
        for (const offset of [0, 1, 7]) if (mark + offset < watched.steps) skipPoints.add(mark + offset);
      }
      for (const skipAfter of [...skipPoints].sort((left, right) => left - right)) {
        begin(id);
        const run = through(id, skipAfter);
        assert.deepEqual(
          core(run.end),
          core(watched.end),
          'skipped after ' + skipAfter + ' steps: the state at the end',
        );
        assert.deepEqual(run.later, watched.later, 'skipped after ' + skipAfter + ' steps: the state 90 steps later');
        assert.deepEqual(errors(), [], 'skipped after ' + skipAfter + ' steps: nothing is logged');
      }
      context.diagnostic(
        id +
          ': ' +
          (watched.steps / 60).toFixed(1) +
          ' s watched without reading time; skipped at ' +
          skipPoints.size +
          ' points',
      );
    } finally {
      if (typeof off === 'function') off();
    }
  });
}

test('every dialogue plays: each line types out, each choice leads where it says, nothing is logged', (context) => {
  fresh();
  let lines = 0,
    choices = 0;
  const reached = new Set();
  for (const id of CUTSCENES) {
    for (const step of stepsOf(id)) if (step.do === 'say') reached.add(step.dialogue);
  }
  for (const npc of NPCS) for (const rule of rulesOf(npc)) reached.add(rule.say);
  /**
   * Plays dialogue `id` up to line `stop`, typing every line out.
   * @param {string} id the dialogue
   * @param {number} stop the line to stop at; -1: to its end
   * @returns {{ snapshot: ReturnType<typeof Dialogue.snapshot>, ended: () => number } | null} the snapshot at that line,
   *   typed, and how often the dialogue has ended; null when it ran to its end
   */
  function playTo(id, stop) {
    let ended = 0;
    assert.equal(
      Dialogue.start(id, {
        onEnd() {
          ended++;
        },
      }),
      true,
      id + ' starts',
    );
    const definition = dialogueOf(id);
    for (let i = 0; ; i++) {
      let dialogue = Dialogue.snapshot(),
        stepCount = 0;
      const where = id + ' line ' + i;
      assert.deepEqual([dialogue.id, dialogue.index, Play.mode], [id, i, 'dialogue'], where);
      assert.ok(
        dialogue.text.length > 0 && !/[{}[\]]/.test(dialogue.text),
        where + ': text with every token filled in: ' + dialogue.text,
      );
      assert.ok(
        dialogue.speakerId === '' ||
          dialogue.speakerId === 'narrator' ||
          (Strings.has('name.' + dialogue.speakerId) &&
            dialogue.speaker.length > 0 &&
            !/[{}[\]]/.test(dialogue.speaker)),
        where + ': the speaker "' + dialogue.speakerId + '" has a name',
      );
      while (!Dialogue.view.done && stepCount++ < 600) Play.step();
      dialogue = Dialogue.snapshot();
      assert.ok(
        dialogue.done && dialogue.shown === dialogue.text.replace(/\*/g, '').length,
        where + ' types to its end',
      );
      const options = definition.lines[i].choice;
      assert.equal(
        dialogue.choices === null ? 0 : dialogue.choices.length,
        Array.isArray(options) ? options.length : 0,
        where + ': its choices are offered',
      );
      if (i === stop) return { snapshot: dialogue, ended: () => ended };
      assert.ok(!options, where + ': a choice is on the last line only');
      input.taps.confirm = true;
      Play.step();
      if (i === definition.lines.length - 1) {
        assert.deepEqual([Dialogue.active, ended, Play.mode], [false, 1, 'playing'], id + ' ends after its last line');
        return null;
      }
    }
  }
  for (const id of DIALOGUES) {
    const definition = dialogueOf(id),
      last = definition.lines.length - 1;
    lines += definition.lines.length;
    const options = definition.lines[last].choice;
    if (!Array.isArray(options)) {
      playTo(id, -1);
      continue;
    }
    for (let choice = 0; choice < options.length; choice++) {
      const atChoice = playTo(id, last),
        where = id + ' choice ' + choice;
      /** @type {string | null} */
      const to = options[choice].to;
      assert.ok(atChoice);
      assert.ok(atChoice.snapshot.choices);
      assert.ok(atChoice);
      assert.ok(
        atChoice.snapshot.choices[choice].length > 0 && !/[{}[\]]/.test(atChoice.snapshot.choices[choice]),
        where + ': text',
      );
      Dialogue.choose(choice);
      choices++;
      if (typeof to === 'string' && to[0] === '@') {
        assert.deepEqual(
          [Dialogue.active, atChoice.ended(), UI.top, Play.mode],
          [false, 1, to.slice(1), 'menu'],
          where + ' ends the talk and opens the screen',
        );
        UI.close(to.slice(1));
      } else if (typeof to === 'string') {
        reached.add(to);
        assert.deepEqual(
          [Dialogue.snapshot().id, Dialogue.snapshot().index, atChoice.ended()],
          [to, 0, 0],
          where + ' goes on to ' + to,
        );
        Dialogue.abort();
      } else assert.deepEqual([Dialogue.active, atChoice.ended()], [false, 1], where + ' ends the talk');
      assert.equal(Play.mode, 'playing', where);
    }
  }
  assert.deepEqual(errors(), []);
  assert.deepEqual(
    DIALOGUES.filter((id) => !reached.has(id)),
    [],
    'every dialogue is reached by a talk rule, a cutscene or a choice',
  );
  context.diagnostic(DIALOGUES.length + ' dialogues, ' + lines + ' lines, ' + choices + ' choices taken');
});

test('every NPC always has something to say; each rule names a dialogue and a condition that parses', () => {
  for (const npc of NPCS) {
    for (const rule of rulesOf(npc)) {
      assert.ok(Registry.has('dialogue', rule.say), npc + ': ' + rule.say);
      assert.doesNotThrow(() => Condition.parse(rule.when), npc + ': ' + rule.when);
    }
    fresh();
    assert.equal(Dialogue.talk(npc), true, npc + ' talks in a new game');
    assert.equal(Flags.get('talk.' + npc), true);
    Dialogue.abort();
    assert.deepEqual(errors(), []);
  }
});
