// The secret crystal shots in the running game (docs/LEVELS.md).
// For every stored secret proof (tests/solutions/secrets/<room>.json, written by tools/solve.mjs), per class:
//   1. replay it with real controls (__LF.bot.act): the crystal must end on and its gate or door open;
//   2. walk to the designed stand tile, read where the bot stopped, and ask the solver's model
//      (tools/lib/solver/shots.mjs aimMargin) for the aim offsets that work from that exact point; aim
//      0.5 degrees inside each edge, and MIN_MARGIN to each side (the claim the solver prints for the
//      whole stand tile): every one must turn the crystal on, for every class;
//   3. for a Prism secret, from the stand tile without Prism, sweep the aim from -40 to +40 degrees (one
//      class, the longest range): the crystal must stay off.
// The free-aim proofs over every tile and angle are geometry (shots.mjs); this checks the model against
// the real projectile code at the stand tile.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { decode } from '../../tools/lib/solver/search.mjs';
import { SECRETS, aimMargin, MIN_MARGIN } from '../../tools/lib/solver/shots.mjs';
import { notRun, pageCaller, gameCaller, ran, loggedErrors, read } from './lib/scenario.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = path.join(ROOT, 'tests/solutions/secrets');
/** @type {Record<string, number[]>} */
const DIR_STEP = { 'n': [0, -1], 'e': [1, 0], 's': [0, 1], 'w': [-1, 0] };
const CLASSES = ['emberwright', 'gladewatch', 'stonewarden'];
const TILE = 40;

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @returns {Promise<import('./lib/scenario.mjs').ScenarioOutcome | undefined>} the parts that did not run, when some did not
 */
export async function run(page, evaluate) {
  if (!fs.existsSync(DIR)) return notRun('levels.secrets: there are no stored secret proofs in ' + DIR);
  const call = pageCaller(evaluate);
  const game = gameCaller(evaluate);
  /** @type {import('./lib/scenario.mjs').Registry} */
  const registry = await read(evaluate, 'LF.registry()');
  const have = new Set(registry.room || []);
  // The classes' real shots (the Stonewarden's fan with puzzle-blind side shards) come with the gameplay
  // set; a build without it fires stand-ins, so only the default class is tried there.
  const classes = (registry.projectile || []).includes('gp_shard') ? CLASSES : ['emberwright'];
  await evaluate('LF.manual(true)');
  let replayed = 0,
    aimed = 0,
    sealedShots = 0;
  const absent = [],
    notes = [];
  const crystal = (/** @type {number[]} */ at) =>
    call((LF, [x, y]) => {
      const puzzle = LF.state().pz;
      if (!puzzle) throw new Error('no game in play');
      const switchRecord = puzzle.switches.find(
        (/** @type {{ x: number, y: number }} */ object) => object.x === x && object.y === y,
      );
      return !!(switchRecord && switchRecord.on);
    }, at);
  const signal = (/** @type {string} */ groupName) =>
    call((LF, group) => {
      const puzzle = LF.state().pz;
      if (!puzzle) throw new Error('no game in play');
      return !!puzzle.signals[group];
    }, groupName);
  /** @type {(classId: string, room: string, spawn: string, relics: string[]) => Promise<void>} */
  const start = async (classId, room, spawn, relics) => {
    await game(
      (LF, options, relicSet) => {
        LF.newGame(options);
        LF.grant({ relics: relicSet, god: true });
        LF.killAll();
        return LF.step(4);
      },
      { seed: 5, cls: classId, room, spawn },
      relics,
    );
  };
  // one shot `degrees` off the cardinal aim, from where the hero stands (after the fire cooldown)
  /** @type {(dir: string, degrees: number) => Promise<void>} */
  const shoot = async (dir, degrees) => {
    const angle = Math.atan2(DIR_STEP[dir][1], DIR_STEP[dir][0]) + (degrees * Math.PI) / 180;
    await call(
      (LF, x, y) => {
        LF.input.aimDir(x, y);
        LF.step(40);
        LF.input.press('shoot', 2);
        return LF.step(3);
      },
      Math.cos(angle),
      Math.sin(angle),
    );
    for (let i = 0; i < 40 && /** @type {number} */ (await read(evaluate, 'LF.state().projectiles')) > 0; i++) {
      await evaluate('LF.step(5)');
    }
    await evaluate('LF.step(4)');
  };
  for (const file of fs
    .readdirSync(DIR)
    .filter((name) => name.endsWith('.json'))
    .sort()) {
    const stored = /** @type {import('../../tools/solve.mjs').SecretProofs} */ (
      JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'))
    );
    const secretSpec = SECRETS.find((secret) => secret.room === stored.room);
    if (!have.has(stored.room)) {
      absent.push('levels.secrets: the secret of ' + stored.room + ' (the room is not in this build)');
      continue;
    }
    if (!secretSpec) {
      absent.push('levels.secrets: the proof ' + file + ' (no secret of the solver is in ' + stored.room + ')');
      continue;
    }
    const definition = (await import(pathToFileURL(path.join(ROOT, 'src/world/rooms', stored.room + '.js')).href))
      .default;
    const proof = stored.proofs.find((candidate) => candidate.relics.length <= 1) || stored.proofs[0];
    const acts = decode(proof.actions);
    const walk = acts.slice(0, -1);
    /**
     * Starts the room again and walks the bot to the stand tile.
     * @param {string} classId the hero's class
     * @param {string[]} relics the relics held
     * @returns {Promise<[number, number]>} where the hero stands, in pixels
     */
    const toStand = async (classId, relics) => {
      await start(classId, stored.room, proof.spawn, relics);
      for (const action of walk) await game((LF, act) => LF.bot.act(act), action);
      assert.equal(
        await game((LF, [x, y]) => LF.bot.walkTo(x, y, 3000), secretSpec.from),
        true,
        stored.room + ': the bot reaches the stand tile ' + secretSpec.from,
      );
      return read(evaluate, '[LF.state().hero.x, LF.state().hero.y]');
    };
    for (const classId of classes) {
      const label = stored.room + ' ' + classId + ' with [' + proof.relics.join(',') + ']';
      // 1. the stored proof with real controls
      await start(classId, stored.room, proof.spawn, proof.relics);
      for (const action of acts) await game((LF, act) => LF.bot.act(act), action);
      await evaluate('LF.step(30)');
      assert.equal(await crystal(secretSpec.at), true, label + ': the stored proof turns the crystal on');
      assert.equal(await signal(secretSpec.group), true, label + ': group ' + secretSpec.group + ' is on');
      replayed++;
      // 2. off the straight line, from where the bot stopped in the stand tile
      const at = await toStand(classId, proof.relics);
      const margin = aimMargin(definition, secretSpec, at[0] / TILE, at[1] / TILE);
      const offsets = [margin.low + 0.5, margin.high - 0.5, -MIN_MARGIN, MIN_MARGIN];
      notes.push(
        stored.room +
          ' ' +
          classId[0] +
          ' at ' +
          at.map((pixel) => (pixel / TILE).toFixed(2)).join(',') +
          ' ' +
          margin.low +
          '..' +
          margin.high,
      );
      for (const degrees of offsets) {
        await toStand(classId, proof.relics);
        await shoot(secretSpec.dir, degrees);
        assert.equal(
          await crystal(secretSpec.at),
          true,
          label +
            ': aimed ' +
            degrees +
            ' deg off from ' +
            at.map((pixel) => (pixel / TILE).toFixed(3)) +
            ' (model ' +
            margin.low +
            '..' +
            margin.high +
            ')',
        );
        aimed++;
      }
    }
    // 3. without the relic the crystal stays off, whatever the aim from the stand tile
    if (secretSpec.needs) {
      const relics = proof.relics.filter((relic) => relic !== secretSpec.needs);
      for (let degrees = -40; degrees <= 40; degrees += 5) {
        await toStand(classes[classes.length > 1 ? 1 : 0], relics);
        await shoot(secretSpec.dir, degrees);
        assert.equal(
          await crystal(secretSpec.at),
          false,
          stored.room +
            ': aimed ' +
            degrees +
            ' deg from ' +
            secretSpec.from +
            ', no shot reaches it without ' +
            secretSpec.needs,
        );
        sealedShots++;
      }
    }
  }
  const errors = await loggedErrors(evaluate);
  assert.deepEqual(errors, [], 'errors');
  console.log(
    'e2e: levels.secrets: ' +
      replayed +
      ' secret proofs replayed (' +
      classes.join(', ') +
      '), ' +
      aimed +
      ' off-line shots hit (model edges and ±' +
      MIN_MARGIN +
      ' deg), ' +
      sealedShots +
      ' shots without the relic missed' +
      ' [' +
      notes.join('; ') +
      ']',
  );
  return ran(absent);
}
