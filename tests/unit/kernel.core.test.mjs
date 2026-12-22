// The core layer (src/core). Run by `npm test` with tools/lib/test-globals.mjs preloaded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as Const from '../../src/core/const.js';
import {
  Registry,
  defineEnemy,
  defineRoom,
  defineStrings,
  defineFlags,
  defineVoiceIds,
  defineDialogue,
} from '../../src/core/registry.js';
import { Events, EVENT_NAMES } from '../../src/core/events.js';
import { Log } from '../../src/core/errors.js';
import { makeRng, Rng, hashText } from '../../src/core/rng.js';
import * as MathX from '../../src/core/mathx.js';
import { translate, format, Strings } from '../../src/core/strings.js';
import { Options } from '../../src/core/options.js';
import { Clock, Time } from '../../src/core/clock.js';
import { Input } from '../../src/core/input.js';
import { Platform } from '../../src/core/platform/platform.js';
import { exportName, EXPORT_NAME } from '../../src/core/platform/files-web.js';
import { STEM } from '../../tools/lib/product.mjs';
import { Loop } from '../../src/core/loop.js';
import { Scenes } from '../../src/core/scenes.js';

Log.quiet = true;

test('const: the fixed lists have their designed sizes, rooms map to their regions, and the lists cannot change', () => {
  assert.equal(Const.TILE, 40);
  assert.equal(Const.VIEW_WIDTH, 960);
  assert.equal(Const.VIEW_HEIGHT, 540);
  assert.equal(Const.TRACK_IDS.length, 9);
  assert.equal(Const.CUTSCENE_IDS.length, 17);
  assert.equal(Const.TALENT_IDS.length, 24);
  assert.equal(Const.TABLET_IDS.length, 14);
  assert.equal(Const.MOTH_IDS.length, 9);
  assert.equal(Const.ENEMY_KINDS.length, 12);
  assert.equal(new Set(Const.TALENT_IDS).size, 24);
  assert.equal(Const.regionOfRoom('tw_02'), 'thornwood');
  assert.equal(Const.regionOfRoom('hg_ring'), 'hearthglade');
  assert.equal(Const.regionOfRoom('zz_kernel_01'), null);
  assert.equal(Const.regionOfRoom('twx'), null);
  assert.throws(() => {
    // A deliberate stand-in: the list is readonly in its type and frozen at run time too, as checked here.
    /** @type {string[]} */ (/** @type {unknown} */ (Const.TRACK_IDS)).push('x');
  });
});

test('registry: an id is defined once; a duplicate or a bad id throws, and a locked registry takes nothing new', () => {
  Registry._testReset();
  defineEnemy('zz_a', { hp: 1 });
  const zzA = Registry.get('enemy', 'zz_a');
  assert.ok(zzA);
  assert.equal(zzA.hp, 1);
  assert.equal(Registry.has('enemy', 'nope'), false);
  assert.equal(Registry.get('enemy', 'nope'), undefined);
  assert.throws(() => defineEnemy('zz_a', { hp: 2 }), /duplicate enemy id "zz_a"/);
  assert.throws(() => defineEnemy('bad id', {}), /bad enemy id/);
  assert.throws(() => defineEnemy('__proto__ x', {}), /bad enemy id/);
  /** @type {(id: string) => import('../../src/world/puzzle-core.js').RoomDefinition} a one-tile room */
  const bare = (id) => ({
    id,
    name: id,
    region: 'hearthglade',
    w: 1,
    h: 1,
    layout: ['.'],
    spawns: { default: [0, 0] },
  });
  defineRoom(bare('zz_r1'));
  defineRoom(bare('zz_r0'));
  assert.deepEqual(Registry.ids('room'), ['zz_r0', 'zz_r1']);
  defineFlags(['a.b', 'c']);
  assert.throws(() => defineFlags(['A']), /bad flag name/);
  assert.throws(() => defineVoiceIds(['../x']), /bad voice id/);
  defineDialogue({ 'd1': { speaker: 'maren', lines: [] } });
  assert.throws(() => defineDialogue({ 'd1': { speaker: 'tindra', lines: [] } }), /duplicate dialogue/);
  Registry.lock();
  assert.throws(() => defineEnemy('zz_b', {}), /locked/);
  Registry._testReset();
});

test('events: count is the listeners a name has now, emitted is how often it was emitted, heard or not', () => {
  Events._testReset();
  const enter = { roomId: 'zz_a', from: '', spawn: 'default', first: true };
  assert.deepEqual([Events.count('room:enter'), Events.emitted('room:enter')], [0, 0]);
  Events.emit('room:enter', enter);
  Events.emit('room:enter', enter);
  assert.deepEqual(
    [Events.count('room:enter'), Events.emitted('room:enter')],
    [0, 2],
    'emits with nobody listening are counted',
  );
  const off = Events.on('room:enter', () => {});
  Events.on('room:enter', () => {});
  Events.emit('room:enter', enter);
  assert.deepEqual([Events.count('room:enter'), Events.emitted('room:enter'), Events.emitted('room:leave')], [2, 3, 0]);
  off();
  assert.equal(Events.count('room:enter'), 1);
  Events._testReset();
  assert.deepEqual([Events.count('room:enter'), Events.emitted('room:enter')], [0, 0]);
});

test('events: order, once, a throwing listener, unknown names', () => {
  Events._testReset();
  Log.clear();
  /** @type {string[]} */
  const seen = [];
  const off = Events.on('waves:wave', (payload) => seen.push('a' + payload.wave));
  Events.on('waves:wave', () => {
    throw new Error('boom');
  });
  Events.once('waves:wave', (payload) => seen.push('c' + payload.wave));
  Events.emit('waves:wave', { roomId: 'zz_a', wave: 1, total: 3 });
  Events.emit('waves:wave', { roomId: 'zz_a', wave: 2, total: 3 });
  off();
  Events.emit('waves:wave', { roomId: 'zz_a', wave: 3, total: 3 });
  assert.deepEqual(seen, ['a1', 'c1', 'a2']);
  assert.equal(Log.errors.length, 3, 'each throw is logged, the others still ran');
  Log.clear();
  Events.emit('pz:gate', { type: 'gate', index: 1, open: true, delay: 0 });
  assert.equal(Log.errors.length, 0);
  // A name outside EVENT_NAMES, as an untyped caller could emit it: its type refuses it, the bus logs it.
  Events.emit(/** @type {import('../../src/core/events.js').EventName} */ (/** @type {unknown} */ ('not:listed')), {});
  assert.equal(Log.errors.length, 1);
  assert.ok(EVENT_NAMES.includes('save:ok'));
  Log.clear();
  Events._testReset();
});

test('rng: the same seed gives the same numbers, all in range, and a saved state replays them', () => {
  const first = makeRng(42),
    second = makeRng(42);
  const values = [];
  for (let i = 0; i < 1000; i++) {
    const value = first.next();
    assert.equal(value, second.next());
    assert.ok(value >= 0 && value < 1);
    values.push(value);
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  assert.ok(mean > 0.45 && mean < 0.55);
  for (let i = 0; i < 200; i++) {
    const value = first.integer(7);
    assert.ok(Number.isInteger(value) && value >= 0 && value < 7);
  }
  const savedState = first.state;
  const nextValue = first.next();
  first.state = savedState;
  assert.equal(first.next(), nextValue);
  assert.equal(hashText('abc'), 0x1a47e90b);
  assert.equal(Rng.generator('k').next(), Rng.generator('k').next());
  Rng.reseedGame(5, 'tw_02', 1);
  const gameValue = Rng.game.next();
  Rng.reseedGame(5, 'tw_02', 1);
  assert.equal(Rng.game.next(), gameValue);
  Rng.reseedGame(5, 'tw_02', 2);
  assert.notEqual(Rng.game.next(), gameValue);
  // Seed 0 is an ordinary seed: mulberry32 adds a constant before it mixes, so its numbers spread like any other's.
  const zeroSeeded = makeRng(0),
    seen = new Set();
  for (let i = 0; i < 1000; i++) seen.add(zeroSeeded.next());
  assert.equal(seen.size, 1000, 'no number repeats');
  assert.equal(zeroSeeded.state, Math.imul(1000, 0x6d2b79f5) >>> 0, 'the state is the step count times the constant');
});

test('mathx: clamp, lerp, approach, tiles, angles, norm and easing give the expected values', () => {
  assert.equal(MathX.clamp(5, 0, 3), 3);
  assert.equal(MathX.lerp(0, 10, 0.5), 5);
  assert.equal(MathX.approach(0, 10, 3), 3);
  assert.equal(MathX.approach(10, 0, 30), 0);
  assert.equal(MathX.tileOf(79.9), 1);
  assert.equal(MathX.tileOf(-1), -1);
  assert.equal(MathX.tileCenter(2), 100);
  assert.ok(Math.abs(MathX.angleDifference(0.1, MathX.TAU - 0.1) + 0.2) < 1e-9);
  const origin = { x: 0, y: 0 };
  assert.equal(MathX.normalize(3, 4, origin), 5);
  assert.ok(Math.abs(origin.x - 0.6) < 1e-12);
  assert.equal(MathX.ease.inOut(0), 0);
  assert.equal(MathX.ease.inOut(1), 1);
  assert.equal(MathX.ease.outElastic(1), 1);
});

test('strings: tokens are filled once, a missing key shows its id and is recorded, and a key is defined once', () => {
  Registry._testReset();
  Log.clear();
  defineStrings('en', {
    'sys.hello': 'Hello, {name} the {class}.',
    'class.emberwright.name': 'Emberwright',
    'sys.plain': 'Plain',
    'sys.n': '{count} of {total}',
  });
  Strings.setHeroSource(() => ({ name: '{class}*x*', heroClass: 'emberwright' }));
  assert.equal(translate('sys.plain'), 'Plain');
  assert.equal(translate('sys.hello'), 'Hello, {class}*x* the Emberwright.', 'inserted text is never scanned again');
  assert.equal(translate('sys.n', { count: 2, total: 5 }), '2 of 5');
  assert.equal(format('{unknown} {count}', { count: 1 }), '{unknown} 1');
  assert.equal(format('{toString}', {}), '{toString}', 'a token is an own property of vars');
  assert.equal(translate('sys.absent'), '[sys.absent]');
  assert.deepEqual(Log.missingList, ['str:sys.absent']);
  assert.equal(Strings.resolve('room.x.name', 'Inline'), 'Inline');
  assert.throws(() => defineStrings('en', { 'sys.plain': 'again' }), /duplicate/);
  Strings.setHeroSource(null);
  Registry._testReset();
  Log.clear();
});

test('strings: every kernel string (sys.) is looked up by its name somewhere in the game code', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const keys = [
    ...fs.readFileSync(root + 'src/story/strings/kernel.js', 'utf8').matchAll(/^\s*'(sys\.[a-z0-9_.]+)':/gm),
  ].map((match) => match[1]);
  assert.ok(keys.length > 0, 'the kernel strings file lists its keys');
  const code = fs
    .readdirSync(root + 'src', { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.js') && !file.startsWith('story' + path.sep + 'strings' + path.sep))
    .map((file) => fs.readFileSync(path.join(root, 'src', file), 'utf8'))
    .join('\n');
  assert.deepEqual(
    keys.filter((key) => !code.includes("'" + key + "'")),
    [],
    'kernel strings no code looks up',
  );
});

test('options: each starts at its default, a bad value is clamped or refused, and each real change is announced', () => {
  Options.reset();
  Events._testReset();
  assert.equal(Options.get('master'), 0.8);
  assert.equal(Options.get('textSpeed'), 'normal');
  assert.equal(Options.get('shake'), 1);
  /** @type {string[]} */
  const seen = [];
  Events.on('options:change', (payload) => seen.push(payload.key + '=' + payload.value));
  Options.set('shake', 9);
  assert.equal(Options.get('shake'), 1.5);
  Options.set('shake', NaN);
  assert.equal(Options.get('shake'), 1.5);
  Options.set('musicSource', 'files');
  assert.equal(Options.get('musicSource'), 'auto');
  Options.set('muted', 'yes');
  assert.equal(Options.get('muted'), false);
  Options.set('master', 0.33);
  assert.equal(Options.get('master'), 0.35);
  Options.set('nope', 1);
  assert.deepEqual(seen, ['shake=1.5', 'master=0.35']);
  Options.apply({ master: 2, quality: 'low', evil: 1, muted: true });
  assert.equal(Options.get('master'), 1);
  assert.equal(Options.get('quality'), 'low');
  assert.equal(Options.get('muted'), true);
  assert.equal(Options.get('evil'), undefined);
  assert.deepEqual(Object.keys(Options.snapshot()), Options.KEYS);
  Options.reset();
  Events._testReset();
});

test('clock: manual time, hit-stop, time scale', () => {
  Clock.setManual(true);
  Clock.frame = 0;
  assert.equal(Clock.now(), 0);
  Clock.frame = 60;
  assert.ok(Math.abs(Clock.now() - 1) < 1e-9);
  Time.resetRoom();
  Time.advance();
  assert.ok(Math.abs(Time.dt - Const.FIXED_STEP) < 1e-12);
  assert.equal(Time.stopped, false);
  Time.hitStop(1);
  let stopped = 0;
  for (let i = 0; i < 60; i++) {
    Time.advance();
    if (Time.stopped) {
      stopped++;
      assert.equal(Time.dt, 0);
    }
  }
  assert.equal(stopped, 15, 'hit-stop is capped at 0.25 s unless forced');
  Time.setScale(0.5, 0);
  Time.advance();
  assert.ok(Math.abs(Time.dt - Const.FIXED_STEP / 2) < 1e-12);
  Time.resetRoom();
  Clock.setManual(false);
});

test('loop: manual steps run exactly n fixed steps', () => {
  let steps = 0,
    renders = 0;
  Scenes.define('zz_test', {
    step() {
      steps++;
    },
    render() {
      renders++;
    },
  });
  Events._testReset();
  Scenes.go('zz_test');
  const frameBefore = Clock.frame;
  Loop.stepManual(7, false);
  assert.equal(steps, 7);
  assert.equal(renders, 0);
  assert.equal(Clock.frame, frameBefore + 7);
  Loop.stepManual(0, true);
  assert.equal(renders, 1);
});

test('input: actions through the injected device, contexts, consume', () => {
  /** @type {import('../../src/core/platform/input-web.js').VirtualInput} */
  const input = {
    actions: Object.create(null),
    taps: Object.create(null),
    move: null,
    aim: null,
    text: [],
    releaseAt: Object.create(null),
  };
  Platform.input.virtual = input;
  Input.setContext('menu');
  Input.setContext('game');
  input.taps.dash = true;
  Input.poll();
  assert.equal(Input.pressed('dash'), true, 'a tap between two steps is never lost');
  Input.consume('dash');
  assert.equal(Input.pressed('dash'), false);
  Input.endStep();
  Input.poll();
  assert.equal(Input.pressed('dash'), false);
  assert.equal(Input.down('dash'), false);
  input.actions.shoot = true;
  Input.poll();
  assert.equal(Input.pressed('shoot'), true);
  Input.endStep();
  Input.poll();
  assert.equal(Input.pressed('shoot'), false);
  assert.equal(Input.down('shoot'), true);
  assert.ok(Input.held('shoot') > 0);
  Input.endStep();
  delete input.actions.shoot;
  Input.poll();
  assert.equal(Input.released('shoot'), true);
  Input.endStep();
  input.move = { x: 3, y: 4 };
  Input.poll();
  assert.ok(Math.abs(Math.hypot(Input.move.x, Input.move.y) - 1) < 1e-9, 'move length is at most 1');
  Input.endStep();
  Input.setContext('menu');
  Input.poll();
  assert.equal(Input.move.x, 0, 'no hero movement in a menu');
  Input.endStep();
  Input.setContext('text');
  input.text.push('a', 'Backspace');
  Input.poll();
  assert.deepEqual(Input.text, ['a', 'Backspace']);
  Input.endStep();
  Input.setContext('game');
  Input.poll();
  assert.equal(Input.text.length, 0);
  assert.equal(Input.hint('interact').label, 'E');
  Platform.input.virtual = null;
  Input.endStep();
});

// The page lets Tab move the focus off the game where no binding of the context in force reads it (WCAG 2.1, 2.1.2).
test('input: Input.uses says which contexts read a key; Tab is read in play and menus only', () => {
  const contexts = ['game', 'menu', 'dialogue', 'cutscene', 'text'];
  /** @type {Record<string, boolean>} */
  const tab = {};
  try {
    for (const context of contexts) {
      Input.setContext(context);
      tab[context] = Input.uses('Tab');
      assert.equal(Input.uses('KeyM'), true, context + ': mute is bound in every context');
      assert.equal(Input.uses('KeyZ'), false, context + ': a key nothing reads');
    }
  } finally {
    Input.setContext('game');
  }
  assert.deepEqual(tab, { game: true, menu: true, dialogue: false, cutscene: false, text: false });
});

test('storage: only the listed keys, in-memory fallback reports not persistent', () => {
  const storage = Platform.storage;
  assert.equal(storage.check(), 'session', 'Node has no persistent storage');
  assert.equal(storage.set('slot0', 'x'), false, 'set is true only when the text reached persistent storage');
  assert.equal(storage.get('slot0'), 'x');
  assert.equal(storage.set('evil', 'x'), false);
  assert.equal(storage.get('evil'), null);
  assert.equal(storage.get('__proto__'), null);
  assert.deepEqual(storage.keys(), ['slot0']);
  storage.remove('slot0');
  assert.deepEqual(storage.keys(), []);
  assert.equal(storage.prefix(), 'lf1d.', 'the debug prefix when DEBUG is true');
  assert.equal(storage.NAMES.length, 11);
});

test('export file names: fixed words, slot digit and clock digits only', () => {
  const time = new Date(2026, 11, 17, 9, 5).getTime();
  assert.equal(exportName('save', 0, time), 'lampfarer-slot1-20261217-0905.wick.json');
  assert.equal(exportName('save', 0, NaN), STEM + '-slot1.wick.json', 'the first word is the package name');
  assert.equal(exportName('pre', 2, time), 'lampfarer-slot3-preupdate-20261217-0905.wick.json');
  assert.equal(exportName('damaged', 1, time), 'lampfarer-slot2-damaged-20261217-0905.txt');
  // A broken clock must not block Export: the date part is left out.
  assert.equal(exportName('save', 0, NaN), 'lampfarer-slot1.wick.json');
  assert.equal(exportName('save', 0, -1e15), 'lampfarer-slot1.wick.json');
  assert.equal(exportName('damaged', 0, new Date(10000, 0, 1).getTime()), 'lampfarer-slot1-damaged.txt');
  assert.equal(exportName('pre', 1, undefined), 'lampfarer-slot2-preupdate.wick.json');
  assert.equal(exportName('save', 0, '20261217'), 'lampfarer-slot1.wick.json');
  // kind and slot must be exactly one of the allowed values, or nothing is downloaded.
  for (const bad of [3, -1, 1.5, '1', null, undefined, NaN]) assert.equal(exportName('save', bad, time), null);
  for (const bad of ['', 'SAVE', 'save ', '../x', null, undefined, 0, {}]) assert.equal(exportName(bad, 0, time), null);
  const rng = makeRng(7);
  for (let i = 0; i < 10000; i++) {
    const ms = Math.floor(rng.range(-3e14, 3e14));
    for (const kind of ['save', 'pre', 'damaged']) {
      const name = exportName(kind, i % 3, ms);
      assert.ok(name !== null && EXPORT_NAME.test(name), name + ' for ' + ms);
    }
  }
  for (const badName of [
    'lampfarer-slot4.wick.json',
    'lampfarer-slot1-damaged.wick.json',
    'lampfarer-slot1-20261217-0905.txt',
    'lampfarer-slot1-2026121-0905.wick.json',
    'lampfarer-slot1.wick.json.exe',
    'x-lampfarer-slot1.wick.json',
    'lampfarer-slot1-preupdate-damaged.txt',
    'lampfarer-slot1-.wick.json',
  ]) {
    assert.equal(EXPORT_NAME.test(badName), false, badName);
  }
});
