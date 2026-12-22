// World objects: the game and the solver agree. Every stored proof in tests/solutions/*.json is
// replayed in the running debug build through __LF.bot.solve(roomId, actions), with real controls
// (walk, push, blink, shoot, turn, reset) and the world-object views in place. Each must end solved
// with no logged error. In a build without the levels set only the kernel's sample room is there;
// the rooms that are not in the build are reported as parts not run (run the gate with
// --content kernel,levels,objects for the full replay).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { decode } from '../../tools/lib/solver/search.mjs';
import { ran, loggedErrors, read, gameCaller } from './lib/scenario.mjs';
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['objects'];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = path.join(ROOT, 'tests/solutions');

/**
 * cs.<id> for every scene a trigger of the room starts that is in the build.
 * @param {string} roomId the room
 * @param {Set<string>} scenes the scenes in the build
 * @returns {Promise<string[]>} the flags
 */
async function sceneFlags(roomId, scenes) {
  const file = path.join(ROOT, 'src/world/rooms', roomId + '.js');
  if (!fs.existsSync(file)) return [];
  const definition = (await import(pathToFileURL(file).href)).default;
  return (definition.objects || [])
    .filter(
      (/** @type {{ type: string, cutscene?: unknown }} */ object) =>
        object.type === 'trigger' && typeof object.cutscene === 'string' && scenes.has(object.cutscene),
    )
    .map((/** @type {{ cutscene: string }} */ object) => 'cs.' + object.cutscene);
}

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @returns {Promise<import('./lib/scenario.mjs').ScenarioOutcome | undefined>} the parts that did not run, when some did not
 */
export async function run(page, evaluate) {
  const game = gameCaller(evaluate);
  const files = fs
    .readdirSync(DIR)
    .filter((file) => file.endsWith('.json'))
    .sort();
  /** @type {Set<string>} */
  const have = new Set(await read(evaluate, 'LF.registry().room || []'));
  /** @type {Set<string>} */
  const scenes = new Set(await read(evaluate, 'LF.registry().cutscene || []'));
  let replayed = 0;
  const absent = [];
  await evaluate('LF.manual(true)');
  for (const file of files) {
    const stored = JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'));
    const roomId = stored.room;
    if (!have.has(roomId)) {
      absent.push(roomId);
      continue;
    }
    // One proof per entry spawn: the one with only the room's own relics and no saved latches.
    const seen = new Set();
    for (const proof of stored.proofs) {
      if (proof.flags.length || seen.has(proof.spawn)) continue;
      seen.add(proof.spawn);
      // The debug bot's blink waits out the dash cooldown itself, so the proof is replayed as written.
      const acts = decode(proof.actions);
      const cutsceneFlags = await sceneFlags(roomId, scenes);
      const label = roomId + ' from ' + proof.spawn + ' with [' + proof.relics.join(',') + ']';
      // Scenes the room's triggers would start are marked seen (objects.triggers proves them): a scene
      // takes the controls, and the bot's steps would do nothing.
      await game(
        (LF, room, spawn, relics, flags) => {
          LF.newGame({ seed: 3, room, spawn });
          LF.grant({ relics, flags, god: true });
          return LF.step(4);
        },
        roomId,
        proof.spawn,
        proof.relics,
        cutsceneFlags,
      );
      assert.deepEqual(
        await evaluate('[LF.state().room.id, LF.state().hero.tx, LF.state().hero.ty]'),
        [roomId, proof.at[0], proof.at[1]],
        label + ': start',
      );
      const solved = await game((LF, room, actions) => LF.bot.solve(room, actions), roomId, acts);
      const errors = await loggedErrors(evaluate);
      assert.deepEqual(errors, [], label + ': errors');
      assert.equal(solved, true, label + ': ends solved');
      // The rune still works in the solved room: the pieces go back, the room stays solved.
      /** @type {[boolean, number, number]} */
      const after = await read(
        evaluate,
        '(LF.play.reset(), LF.step(30), [LF.state().room.solved, LF.state().hero.tx, LF.state().hero.ty])',
      );
      assert.deepEqual(after, [true, proof.at[0], proof.at[1]], label + ': reset after solving');
      replayed++;
    }
  }
  assert.ok(replayed > 0, 'no proof was replayed');
  /** @type {string[]} */
  const missing = await read(evaluate, 'LF.missing.slice()');
  for (const key of missing) assert.ok(!/^object:/.test(key), 'a world object fell back to the plain view: ' + key);
  // Sound and effect ids come with the audio and gfx sets; listed so a missing one is seen in a full build.
  const other = missing.filter((key) => /^(sfx|fx):/.test(key));
  if (other.length) console.log('e2e: objects.replay: sound/effect ids not in this build: ' + other.join(' '));
  console.log('e2e: objects.replay: ' + replayed + ' proofs replayed in the running game');
  return ran(absent.map((room) => 'objects.replay: the proofs of ' + room + ' (the room is not in this build)'));
}
