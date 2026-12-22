// World objects: every type is defined, hazards warn before they fire, triggers follow
// the `when` / `once` rules, the strings and colors rules hold, and the zz_wo test rooms' stored
// proofs replay in puzzle-core.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Registry } from '../../src/core/registry.js';
import { Game } from '../../src/game/state.js';
import * as puzzleCore from '../../src/world/puzzle-core.js';
import { decode, makeState, replay } from '../../tools/lib/solver/search.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = path.join(ROOT, 'src/world/objects');
const FILES = fs
  .readdirSync(DIR)
  .filter((file) => file.endsWith('.js') && !file.startsWith('zz_') && !file.endsWith('.debug.js'));
for (const file of FILES) await import(pathToFileURL(path.join(DIR, file)).href);
const { phase, WARN } = await import('../../src/world/objects/hazard.js');
const { NODE_HITS } = await import('../../src/world/objects/node.js');
const { IDLE, IDLE_ARGS, IDLE_RATE, idleFrame, idleStart } = await import('../../src/world/objects/npc.js');

const TYPES =
  'exit door gate block plate switch brazier bramble emitter mirror receptor rune reset hazard chest pot node npc tablet sign waystone torch waves trigger moth'.split(
    ' ',
  );

test('every object type of ARCHITECTURE 3.16 has a definition', () => {
  for (const type of TYPES) assert.ok(Registry.has('object', type), type);
});

test('every type the rooms use is defined or a kernel marker', async () => {
  const dir = path.join(ROOT, 'src/world/rooms');
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.js'))) {
    const definition = (await import(pathToFileURL(path.join(dir, file)).href)).default;
    for (const object of puzzleCore.parseRoom(definition).objects) {
      assert.ok(
        Registry.has('object', object.type) || object.type === 'enemy' || object.type === 'boss',
        file + ': ' + object.type,
      );
    }
  }
});

test('a hazard always warns 0.5 s before it fires', () => {
  const cases = [
    { period: 2, on: 0.8 },
    { period: 3, on: 1, offset: 1 },
    { period: 1.2, on: 0.4, offset: -0.3 },
  ];
  for (const pattern of cases) {
    let previous = phase(pattern, 0),
      warnFor = 0;
    for (let k = 1; k < 60 * 12; k++) {
      const time = k / 60,
        current = phase(pattern, time);
      if (current === 'warn') warnFor = previous === 'warn' ? warnFor + 1 / 60 : 1 / 60;
      if (current === 'on' && previous !== 'on') {
        assert.ok(
          previous === 'warn' && warnFor >= WARN - 1 / 60 - 1e-9,
          JSON.stringify(pattern) + ' at ' + time.toFixed(2),
        );
      }
      previous = current;
    }
  }
  assert.equal(WARN, 0.5);
});

test('ore nodes take three hits', () => {
  assert.equal(NODE_HITS, 3);
});

// A trigger driven by hand: a fake room that stores saved keys.
/**
 * The room a trigger is given here: it saves keys and has no text.
 * @typedef {{ saved: (object: { key: string }) => boolean, save: (object: { key: string }) => Set<string>,
 *   text: () => string }} FakeRoom
 */
/**
 * A trigger object, as the trigger definition keeps it.
 * @typedef {{ type: string, key: string, params: Readonly<Record<string, unknown>>, state: string, inside: boolean,
 *   data: unknown }} TriggerObject
 */
/**
 * The trigger definition's hooks these tests call.
 * @typedef {ObjectDefinition & Required<Pick<ObjectDefinition, 'init' | 'update'>>} TriggerDefinition
 */
/** @typedef {import('../../src/world/objects.js').ObjectDefinition} ObjectDefinition */
/** @typedef {import('../../src/world/objects.js').WorldObject} WorldObject */
/** @typedef {import('../../src/world/room.js').Room} Room */
/**
 * Fails the test unless the trigger object is registered with the two hooks these tests call.
 * @param {ObjectDefinition | undefined} definition the registered definition
 * @returns {asserts definition is TriggerDefinition} it has init and update
 */
function assertTriggerDefinition(definition) {
  assert.ok(
    definition && definition.init && definition.update,
    'the trigger object is registered with init and update',
  );
}
/**
 * @param {Record<string, unknown>} params the trigger's parameters
 * @returns {{ definition: TriggerDefinition, room: Room, object: WorldObject, saved: Set<string> }} the definition, the
 *   room, the trigger and the keys the room saved
 */
function fakeTrigger(params) {
  const definition = Registry.get('object', 'trigger');
  assertTriggerDefinition(definition);
  /** @type {Set<string>} */
  const saved = new Set();
  /** @type {FakeRoom} */
  const fakeRoom = {
    saved: (object) => saved.has(object.key),
    save: (object) => saved.add(object.key),
    text: () => '',
  };
  /** @type {TriggerObject} */
  const fakeObject = {
    type: 'trigger',
    key: 'zz.trigger.1.1',
    params: Object.freeze(params),
    state: '',
    inside: false,
    data: null,
  };
  // Deliberate stand-ins: the room and the trigger have only what the trigger definition reads and writes.
  const room = /** @type {Room} */ (/** @type {unknown} */ (fakeRoom));
  const trigger = /** @type {WorldObject} */ (/** @type {unknown} */ (fakeObject));
  definition.init(trigger, room);
  return { definition, room, object: trigger, saved };
}

test('a `when` trigger fires while the hero is inside and the condition turns true; `once` is once', () => {
  Game.relics.kindle = false;
  const { definition, room, object: trigger, saved } = fakeTrigger({ once: true, when: 'relic:kindle' });
  trigger.inside = true;
  definition.update(trigger, room, 1 / 60);
  assert.equal(trigger.state, '', 'not while the condition is false');
  Game.relics.kindle = true;
  definition.update(trigger, room, 1 / 60);
  assert.equal(trigger.state, 'done', 'fires inside, the step it turns true');
  assert.ok(saved.has(trigger.key), 'a once trigger saves its key');
  const again = fakeTrigger({ once: true, when: 'relic:kindle' });
  again.saved.add(again.object.key);
  again.definition.init(again.object, again.room);
  assert.equal(again.object.state, 'done', 'a saved once trigger starts done');
  Game.relics.kindle = false;
});

test('a trigger outside its zone does nothing', () => {
  const { definition, room, object: trigger } = fakeTrigger({ once: true });
  definition.update(trigger, room, 1 / 60);
  assert.equal(trigger.state, '');
  trigger.inside = true;
  definition.update(trigger, room, 1 / 60);
  assert.equal(trigger.state, 'done');
});

test('a once trigger with a scene counts as fired by its own flag, not a shared key (hg_01)', () => {
  const twin = fakeTrigger({ once: true, when: 'kindlings>=3', cutscene: 'cs_hollow_open' });
  twin.saved.add(twin.object.key); // its twin on the same tile saved the shared key
  twin.definition.init(twin.object, twin.room);
  assert.equal(twin.object.state, '', 'not done: cs.cs_hollow_open is not set');
});

test('object strings: every obj. key used is defined, and every defined key is used', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/story/strings/objects.js'), 'utf8');
  const defined = new Set([...src.matchAll(/'(obj\.[a-z_.]+)'\s*:/g)].map((match) => match[1]));
  const used = new Set(['obj.prompt.board', 'obj.prompt.ring', 'obj.prompt.smith']); // sign.js builds these
  for (const file of FILES) {
    for (const match of fs.readFileSync(path.join(DIR, file), 'utf8').matchAll(/'(obj\.[a-z_]+\.[a-z_.]+)'/g)) {
      used.add(match[1]);
    }
  }
  for (const key of used) assert.ok(defined.has(key), 'missing string ' + key);
  for (const key of defined) assert.ok(used.has(key), 'unused string ' + key);
});

test('object colors come from Palette: no color literals in the object files', () => {
  for (const file of FILES) {
    const code = fs.readFileSync(path.join(DIR, file), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /['"]#[0-9a-fA-F]{3,8}['"]|['"`]rgba?\(/, file);
  }
});

test('the zz_wo test rooms: every stored proof replays to solved in puzzle-core', async () => {
  for (const id of ['zz_wo_lab', 'zz_wo_fire']) {
    const definition = (await import(pathToFileURL(path.join(ROOT, 'src/world/rooms', id + '.js')).href)).default;
    const solution = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/solutions', id + '.json'), 'utf8'));
    for (const proof of solution.proofs) {
      const state = makeState(definition, { spawn: proof.spawn, relics: proof.relics, flags: proof.flags });
      const end = replay(state, decode(proof.actions));
      assert.ok(end.ok, id + ' from ' + proof.spawn);
    }
  }
});

test('villager idle: the same loop as the art, one frozen args object per frame', async () => {
  const { NPC_IDLE } = await import('../../src/gfx/art/villagers.js');
  assert.deepEqual([...IDLE], [...NPC_IDLE]);
  assert.equal(IDLE_ARGS.length, 4);
  for (let i = 0; i < 4; i++) {
    assert.ok(Object.isFrozen(IDLE_ARGS[i]));
    assert.deepEqual({ ...IDLE_ARGS[i] }, { frame: 0, idle: i });
  }
});

test('villager idle: the frame follows the loop at 5 steps a second', () => {
  for (let k = 0; k < 96; k++) {
    const time = (k + 0.5) / IDLE_RATE;
    assert.equal(idleFrame(time, 0, 0), IDLE[k % IDLE.length], 'step ' + k);
    assert.equal(idleFrame(time, 3, 2), IDLE[(k + idleStart(3, 2)) % IDLE.length], 'step ' + k + ' at 3,2');
  }
});

test('villager idle: every villager of a room starts at its own step, so they are out of step', async () => {
  const dir = path.join(ROOT, 'src/world/rooms');
  let pairs = 0;
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.js'))) {
    const definition = (await import(pathToFileURL(path.join(dir, file)).href)).default;
    const npcs = (definition.objects || []).filter((/** @type {{ type: string }} */ object) => object.type === 'npc');
    for (let first = 0; first < npcs.length; first++) {
      for (let second = first + 1; second < npcs.length; second++) {
        pairs++;
        assert.notEqual(
          idleStart(npcs[first].x, npcs[first].y),
          idleStart(npcs[second].x, npcs[second].y),
          file + ': ' + npcs[first].id + ' and ' + npcs[second].id,
        );
        let differ = 0;
        for (let k = 0; k < IDLE.length; k++) {
          if (
            idleFrame(k / IDLE_RATE, npcs[first].x, npcs[first].y) !==
            idleFrame(k / IDLE_RATE, npcs[second].x, npcs[second].y)
          ) {
            differ++;
          }
        }
        assert.ok(differ > 0, file + ': the two never differ');
      }
    }
  }
  assert.ok(pairs > 0, 'no room has two villagers');
});

test('villager idle: a draw allocates nothing (the args object comes from the frozen table)', () => {
  const seen = new Set();
  for (let k = 0; k < 200; k++) {
    const frame = idleFrame(k / 7, 17, 12);
    seen.add(IDLE_ARGS[frame]);
  }
  assert.ok(seen.size <= 4);
  for (const spriteArgs of seen) assert.ok(IDLE_ARGS.includes(spriteArgs));
});
