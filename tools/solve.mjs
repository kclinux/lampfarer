#!/usr/bin/env node
// Puzzle solver and soft-lock proof. Runs on src/world/puzzle-core.js only: every move
// is Puzzle.apply, so a proof here is a proof in the game.
//
//   node tools/solve.mjs --room tw_04      prove one room, write tests/solutions/tw_04.json
//   node tools/solve.mjs --all             prove every puzzle room (src/world/rooms/*.js with `puzzle`)
//   node tools/solve.mjs --all --check     replay the stored proofs (the gate's `rooms` stage)
//   node tools/solve.mjs --all --verify    prove everything again and compare with the stored files,
//                                          writing nothing (the strict gate; about four minutes)
//   --quiet  only the summary line          --weight N  best-first weight (default 6)
//
// What a proof covers (ARCHITECTURE 4.1, puzzle-room rules 4 to 8; LEVELS.md section 11):
//   * solved from every entry spawn, with the relics the room lists (sure to be held there)
//     and with all three, and from every saved-latch start (3.15: createState `flags`);
//   * the same action list still solves when every action takes 1.5x its time (rule 6);
//   * no state the proof visits, nor the entry state, is unstable (rule 5); rooms with an
//     emitter are also searched exhaustively for an unstable state (no emitter, no loop);
//   * solved state: every exit reachable from every entry spawn, Reset allowed (rule 7,
//     since Reset works in a solved room), and from the state the proof leaves the room in;
//   * quality bar (DESIGN 6.6): at most 4 blocks, about 25 pushes, no shot over 7 tiles;
//   * secret crystal switches outside puzzle rooms: free-aim geometry (shots.mjs).
// --check replays everything stored: it needs no search, so it is fast. A room whose puzzle
// changed since its proof fails as stale. The solver is deterministic (no clock, no random
// number in the search), so a stored file is exactly what a new run writes; --verify holds it
// to that.
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './lib/solver/ids.mjs';
import { readCommandLine } from './lib/cli.mjs';
import * as puzzleCore from '../src/world/puzzle-core.js';
import {
  RELIC_IDS,
  makeState,
  latchKeys,
  search,
  replay,
  replaySlow,
  stats,
  exitTiles,
  encode,
  decode,
} from './lib/solver/search.mjs';
import {
  SECRETS,
  sealed,
  window as shotWindow,
  cardinal,
  MIN_MARGIN,
  SHORTEST_RANGE,
  freeAimSearch,
  hasShotTargets,
} from './lib/solver/shots.mjs';

const USAGE =
  'node tools/solve.mjs --room <id> [--room <id> ...] | --all [--check [--free-aim] | --verify] [--quiet] [--weight N]';
const { values: args } = readCommandLine({
  usage: USAGE,
  options: {
    room: { type: 'string', multiple: true, default: [] },
    all: { type: 'boolean', default: false },
    check: { type: 'boolean', default: false },
    verify: { type: 'boolean', default: false },
    'free-aim': { type: 'boolean', default: false },
    quiet: { type: 'boolean', default: false },
    weight: { type: 'string', default: '6' },
  },
});
const QUIET = args.quiet,
  CHECK = args.check,
  VERIFY = args.verify,
  ALL = args.all;
if (CHECK && VERIFY) {
  console.log('solve: --check replays the stored proofs and --verify derives them again; give one of them');
  process.exit(2);
}
const WEIGHT = Number(args.weight);
const ROOM_DIR = path.join(ROOT, 'src/world/rooms');
const OUT_DIR = path.join(ROOT, 'tests/solutions');
const PUSH_SOFT = 25,
  PUSH_HARD = 30,
  MAX_BLOCKS = 4;
const EXHAUSTIVE_CAP = 4e5;

/** @typedef {import('../src/world/puzzle-core.js').RoomDefinition} RoomDefinition */
/**
 * @typedef {RoomDefinition & { puzzle: NonNullable<RoomDefinition['puzzle']> }} PuzzleRoomDefinition a room definition
 *   with its puzzle
 */
/** @typedef {import('./lib/solver/search.mjs').PuzzleState} PuzzleState */

/** @param {...unknown} parts what to print, unless --quiet */
const log = (...parts) => {
  if (!QUIET) console.log(...parts);
};
/** @type {string[]} one line per failure, with its room */
const failures = [];
/**
 * Records a failure.
 * @param {string} room the room it is in
 * @param {string} msg what failed
 * @returns {void}
 */
const fail = (room, msg) => {
  failures.push(`${room}: ${msg}`);
  if (!QUIET) console.log(`  FAIL ${msg}`);
};
/** @type {string[]} notes printed at the end, not failures */
const notes = [];

// ---------- rooms
/**
 * Imports every room file (helpers left out), in name order.
 * @returns {Promise<{ definition: RoomDefinition }[]>} the room definitions
 */
async function loadRooms() {
  /** @type {{ definition: RoomDefinition }[]} */
  const out = [];
  for (const file of readdirSync(ROOM_DIR)
    .filter((name) => name.endsWith('.js') && !name.startsWith('_'))
    .sort()) {
    const definition = (await import(pathToFileURL(path.join(ROOM_DIR, file)).href)).default;
    out.push({ definition });
  }
  return out;
}

// A proof is stale when the room's puzzle changed, not its words: `shapeHash` is taken over the
// room data as the game loads it, without player-visible text (name, hints, sign text,
// requiresText) and with object keys in sorted order. So rewording a hint, or reformatting
// the room file, leaves its proofs current, while any change to tiles, objects or rules data
// makes them stale. Whether a proof still works is then settled by replaying it (--check).
const TEXT_KEYS = new Set(['name', 'text', 'requiresText', 'hints']);
/**
 * The shape hash of a room (see above).
 * @param {RoomDefinition} definition the room definition
 * @returns {string} 16 hex digits
 */
function shapeHash(definition) {
  /** @type {(value: unknown) => unknown} */
  const strip = (value) =>
    Array.isArray(value)
      ? value.map(strip)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.keys(value)
              .filter((key) => !TEXT_KEYS.has(key))
              .sort()
              .map((key) => [key, strip(/** @type {Record<string, unknown>} */ (value)[key])]),
          )
        : value;
  return createHash('sha256')
    .update(JSON.stringify(strip(definition)))
    .digest('hex')
    .slice(0, 16);
}
/**
 * Whether a stored proof file is of the room as it is now.
 * @param {RoomDefinition} definition the room definition
 * @param {{ shapeHash: string }} solution the stored file
 * @returns {boolean} true when its shape hash is the room's
 */
const isCurrent = (definition, solution) => solution.shapeHash === shapeHash(definition);

/**
 * Writes a proof file, or under --verify compares the file's bytes with what would be written.
 * @param {string} file the file's path
 * @param {object} data what it holds
 * @param {string} id the room, for a failure
 * @returns {boolean} false when --verify finds a difference
 */
function store(file, data, id) {
  const text = JSON.stringify(data, null, 1) + '\n';
  if (!VERIFY) {
    writeFileSync(file, text);
    return true;
  }
  const relativePath = path.relative(ROOT, file);
  if (!existsSync(file)) fail(id, `${relativePath} is missing; run node tools/solve.mjs --all`);
  else if (readFileSync(file, 'utf8') !== text) {
    fail(id, `${relativePath} differs from what the solver derives now; run node tools/solve.mjs --all`);
  } else return true;
  return false;
}

/**
 * Every subset of a list, the order of the list kept in each.
 * @param {string[]} list the list
 * @returns {string[][]} the subsets, the empty one first
 */
function subsets(list) {
  const out = [];
  for (let mask = 0; mask < 1 << list.length; mask++) out.push(list.filter((_item, i) => mask & (1 << i)));
  return out;
}

/**
 * Entry spawns, one per distinct tile (several names can share a tile).
 * @param {RoomDefinition} definition the room definition
 * @returns {{ name: string, names: string[], at: number[] }[]} for each tile: the first spawn's name, every name and
 *   the tile
 */
function spawnList(definition) {
  /** @type {Map<string, { name: string, names: string[], at: number[] }>} */
  const bySpot = new Map();
  for (const [name, at] of Object.entries(definition.spawns || { default: [0, 0] })) {
    const spot = at.join(',');
    if (!bySpot.has(spot)) bySpot.set(spot, { name, names: [name], at });
    else /** @type {{ names: string[] }} */ (bySpot.get(spot)).names.push(name); // the tile is in the map
  }
  return [...bySpot.values()];
}

/**
 * The relic sets a room is proved with: the ones it lists, and all three.
 * @param {PuzzleRoomDefinition} definition the room definition (a puzzle room)
 * @returns {string[][]} the sets, the listed one first
 */
function relicSets(definition) {
  const listed = [...new Set(definition.puzzle.relics || [])].sort();
  const sets = [listed];
  if (listed.length < RELIC_IDS.length) sets.push([...RELIC_IDS]);
  return sets;
}

/**
 * An entry a room is proved from: the spawn's name and tile, the relics held and the saved latches set.
 * @typedef {{ spawn: string, at: number[], relics: string[], flags: string[] }} Combo
 */
/**
 * Every entry a room is proved from: each spawn tile, with each relic set and each subset of the latch keys.
 * @param {PuzzleRoomDefinition} definition the room definition (a puzzle room)
 * @returns {Combo[]} the entries
 * @throws {Error} when the room has more than 4 latch keys
 */
function combos(definition) {
  /** @type {Combo[]} */
  const out = [];
  const keys = latchKeys(definition);
  if (keys.length > 4) {
    throw new Error(`${definition.id}: ${keys.length} latch keys; the solver tries every subset up to 4`);
  }
  for (const spawn of spawnList(definition)) {
    for (const relics of relicSets(definition)) {
      for (const flags of subsets(keys)) out.push({ spawn: spawn.name, at: spawn.at, relics, flags });
    }
  }
  return out;
}
/**
 * The key of an entry, as proofs are matched and named.
 * @param {{ spawn: string, relics: string[], flags: string[] }} combo the entry
 * @returns {string} spawn|relics|flags
 */
const comboKey = (combo) => `${combo.spawn}|${combo.relics.join('+')}|${combo.flags.join('+')}`;

/**
 * Whether a room has an emitter, so its signals can loop.
 * @param {RoomDefinition} definition the room definition
 * @returns {boolean} true when it has one
 */
function hasEmitter(definition) {
  const state = puzzleCore.createState(definition, {});
  return state.objects.some((object) => object.type === 'emitter');
}

/**
 * The number of blocks in a room.
 * @param {RoomDefinition} definition the room definition
 * @returns {number} the count
 */
function countBlocks(definition) {
  return puzzleCore.createState(definition, {}).objects.filter((object) => object.type === 'block').length;
}

/** @typedef {ReturnType<typeof exitTiles>[number]} ExitZone an exit and its tiles (exitTiles) */
/**
 * Exit goal: the hero's region touches one of the exit's tiles.
 * @param {ExitZone} exit the exit
 * @returns {(state: PuzzleState, region: { idx: number[] }) => boolean} the goal, for search
 */
function exitGoal(exit) {
  const set = new Set(exit.tiles);
  return (_state, region) => region.idx.some((cell) => set.has(cell));
}

/**
 * Whether the hero stands on a tile of the exit, as a --check replay must end.
 * @param {PuzzleState} state the state
 * @param {ExitZone} exit the exit
 * @returns {boolean} true when he does
 */
function standsOnExit(state, exit) {
  return exit.tiles.includes(state.player.y * state.width + state.player.x);
}

/**
 * Appends free steps to an exit tile to an exit-search result, so a replay ends on the exit.
 * @param {PuzzleState} start the state the actions start from
 * @param {Action[]} actions the exit search's actions
 * @param {ExitZone} exit the exit
 * @returns {Action[] | null} the actions with the steps added, or null when no exit tile is reached on foot
 */
function finishOnExit(start, actions, exit) {
  const result = replay(start, actions);
  const state = result.state,
    width = state.width,
    goal = new Set(exit.tiles);
  /** @type {Map<number, [number, string] | null>} */
  const from = new Map([[state.player.y * width + state.player.x, null]]),
    queue = [state.player.y * width + state.player.x];
  /** @type {Record<string, number>} */
  const STEP_X = { 'n': 0, 'e': 1, 's': 0, 'w': -1 },
    STEP_Y = /** @type {Record<string, number>} */ ({ 'n': -1, 'e': 0, 's': 1, 'w': 0 });
  for (let k = 0; k < queue.length; k++) {
    const cell = queue[k];
    if (goal.has(cell)) {
      const steps = [];
      for (let link = from.get(cell); link; link = from.get(link[0])) steps.push({ type: 'step', dir: link[1] });
      return actions.concat(steps.reverse());
    }
    for (const dir of ['n', 'e', 's', 'w']) {
      const x = (cell % width) + STEP_X[dir],
        y = ((cell / width) | 0) + STEP_Y[dir];
      if (!puzzleCore.walkable(state, x, y)) continue;
      const next = y * width + x;
      if (from.has(next)) continue;
      from.set(next, [cell, dir]);
      queue.push(next);
    }
  }
  return null;
}

/**
 * Replays exit actions and confirms every step is legal and the hero ends on the exit.
 * @param {PuzzleState} start the state they start from (not changed)
 * @param {Action[]} actions the actions
 * @param {ExitZone} exit the exit
 * @returns {boolean} true when the room ends solved with the hero on the exit
 */
function exitReplay(start, actions, exit) {
  const state = puzzleCore.cloneState(start);
  for (const action of actions) if (!puzzleCore.apply(state, action)) return false;
  return state.solved && standsOnExit(state, exit);
}

/**
 * Two states share exit paths only if they also share the entry spawn Reset returns to
 * (hashState leaves it out).
 * @param {PuzzleState} state the state
 * @returns {string} its hash and its entry tile
 */
function stateKey(state) {
  return puzzleCore.hashState(state) + '@' + state.player.x0 + ',' + state.player.y0;
}

// ---------- prove one room
/**
 * One proof in a proof file: the entry, its relics and flags, the action list (encoded) and its numbers.
 * @typedef {{ spawn: string, at: number[], relics: string[], flags: string[], actions: string,
 *   stats: ReturnType<typeof stats>, states: number, slow15?: boolean }} Proof
 */
/** @typedef {import('./lib/solver/search.mjs').Action} Action */
/** @typedef {{ spawn: string, relics: string[], flags: string[] }} ProofBase the entry a solved state came from */
/**
 * A room's proof file.
 * @typedef {{ room: string, shapeHash: string, by: string, proofs: Proof[],
 *   exits: { from: string, base: ProofBase | null, to: string, at: number[], actions: string }[],
 *   unstable: { method: string, states: number, found: number } | null,
 *   quality: { blocks: number, pushes: number, longestShot: number } | null,
 *   freeAim?: ReturnType<typeof freeAimCheck> }} RoomProofs
 */
/**
 * Proves one room. The time taken is returned apart from the proof file, so that the file is the same on every run.
 * @param {PuzzleRoomDefinition} definition the room definition (a puzzle room)
 * @returns {{ out: RoomProofs, ms: number, slowest: { ms: number, combo?: string } }} the proof file's data, the
 *   milliseconds taken and the slowest entry combination
 */
function proveRoom(definition) {
  const t0 = Date.now();
  const id = definition.id;
  /** @type {RoomProofs} */
  const out = {
    room: id,
    shapeHash: shapeHash(definition),
    by: 'tools/solve.mjs',
    proofs: [],
    exits: [],
    unstable: null,
    quality: null,
  };
  const blocks = countBlocks(definition);
  if (blocks > MAX_BLOCKS) fail(id, `${blocks} blocks (quality bar: at most ${MAX_BLOCKS})`);
  let unstableSeen = 0,
    statesSeen = 0;
  /** @type {(events: object[], state: PuzzleState) => void} */
  const onEvents = (events, state) => {
    if (state.unstable) unstableSeen++;
  };
  /** @type {{ ms: number, combo?: string }} */
  let slowest = { ms: 0 };
  for (const combo of combos(definition)) {
    const started = Date.now();
    const start = makeState(definition, { spawn: combo.spawn, relics: combo.relics, flags: combo.flags });
    if (start.unstable) fail(id, `entry state unstable (${comboKey(combo)})`);
    /** @type {{ ok: true, actions: Action[], states: number } | ReturnType<typeof search> | null} */
    let result = null;
    if (start.solved) result = { ok: true, actions: [], states: 1 };
    for (const weight of [WEIGHT, 2, 0]) {
      if (result && result.ok) break;
      result = search(start, (state) => state.solved, {
        best: weight > 0,
        weight,
        maxNodes: 6e5,
        onEvents,
        dropStates: true,
      });
      statesSeen += result.states || 0;
    }
    if (!result || !result.ok) {
      fail(
        id,
        `no solution from spawn ${combo.spawn} with [${combo.relics}] flags [${combo.flags}] (${result?.reason}, ${result?.states} states)`,
      );
      continue;
    }
    const replayed = replay(start, result.actions);
    if (!replayed.ok) {
      fail(id, `solution does not replay (${comboKey(combo)}, action ${replayed.at})`);
      continue;
    }
    if (replayed.events.some((event) => event.type === 'unstable')) {
      fail(id, `solution passes an unstable state (${comboKey(combo)})`);
    }
    const slow = replaySlow(start, result.actions, 1.5);
    if (!slow.ok) {
      fail(
        id,
        `solution fails at 1.5x action time (${comboKey(combo)}${slow.at !== undefined ? ', action ' + slow.at : ''})`,
      );
    }
    const counts = stats(start, result.actions);
    if (counts.longestShot > puzzleCore.MAX_PUZZLE_SHOT) {
      fail(id, `shot of ${counts.longestShot} tiles (max ${puzzleCore.MAX_PUZZLE_SHOT})`);
    }
    const ms = Date.now() - started;
    if (ms > slowest.ms) slowest = { ms, combo: comboKey(combo) };
    out.proofs.push({
      spawn: combo.spawn,
      at: combo.at,
      relics: combo.relics,
      flags: combo.flags,
      actions: encode(result.actions),
      stats: counts,
      states: result.states,
      slow15: slow.ok,
    });
    log(
      `  ${comboKey(combo).padEnd(40)} ${String(counts.actions).padStart(3)} actions ${String(counts.pushes).padStart(2)} pushes  ${result.states} states ${ms} ms`,
    );
  }
  // quality: the most pushes any proof needed (an upper bound on the minimal solution from that start)
  const pushes = Math.max(0, ...out.proofs.map((proof) => proof.stats.pushes));
  if (pushes > PUSH_HARD) fail(id, `${pushes} pushes (quality bar: about ${PUSH_SOFT})`);
  else if (pushes > PUSH_SOFT) {
    notes.push(
      `${id}: ${pushes} pushes in the solver's solution (bar: about ${PUSH_SOFT}; the solver's are not always minimal)`,
    );
  }
  out.quality = { blocks, pushes, longestShot: Math.max(0, ...out.proofs.map((proof) => proof.stats.longestShot)) };

  // exits in the solved state: from a fresh solved entry at every spawn, and from the state each
  // proof leaves the room in. Reset is allowed: it works in a solved room.
  const width = definition.w,
    exits = exitTiles(definition, width);
  const starts = [];
  for (const spawn of spawnList(definition)) {
    for (const relics of relicSets(definition).slice(0, 1)) {
      starts.push({
        from: 'spawn:' + spawn.name,
        state: makeState(definition, { spawn: spawn.name, relics, solved: true }),
      });
    }
  }
  for (const proof of out.proofs) {
    const startState = makeState(definition, { spawn: proof.spawn, relics: proof.relics, flags: proof.flags });
    const finalState = replay(startState, decode(proof.actions)).state;
    starts.push({
      from: `proof:${proof.spawn}|${proof.relics.join('+')}|${proof.flags.join('+')}`,
      state: finalState,
      base: { spawn: proof.spawn, relics: proof.relics, flags: proof.flags },
    });
  }
  const seen = new Set();
  for (const entry of starts) {
    const key = stateKey(entry.state);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!entry.state.solved) {
      fail(id, `${entry.from}: start for the exit check is not solved`);
      continue;
    }
    for (const exit of exits) {
      const result = search(entry.state, exitGoal(exit), { reset: true, maxNodes: 2e5, best: false, onEvents });
      if (!result.ok) {
        fail(id, `solved state from ${entry.from}: exit to ${exit.to} not reachable (${result.reason})`);
        continue;
      }
      const acts = finishOnExit(entry.state, result.actions, exit);
      if (!acts || !exitReplay(entry.state, acts, exit)) {
        fail(id, `solved state from ${entry.from}: exit path to ${exit.to} does not replay`);
        continue;
      }
      out.exits.push({
        from: entry.from,
        base: entry.base || null,
        to: exit.to,
        at: [exit.x, exit.y],
        actions: encode(acts),
      });
    }
  }

  // unstable: rooms with an emitter can loop; search them exhaustively from every start
  if (hasEmitter(definition)) {
    let total = 0,
      capped = false;
    for (const combo of combos(definition)) {
      const start = makeState(definition, { spawn: combo.spawn, relics: combo.relics, flags: combo.flags });
      const result = search(start, () => false, {
        exhaustive: true,
        maxNodes: EXHAUSTIVE_CAP,
        onEvents,
        reset: true,
        dropStates: true,
      });
      total += result.states || 0;
      if (!result.ok && result.reason === 'limit') capped = true;
    }
    out.unstable = {
      method: capped ? `exhaustive, capped at ${EXHAUSTIVE_CAP} states per start` : 'exhaustive',
      states: total,
      found: unstableSeen,
    };
    if (capped) notes.push(`${id}: unstable search capped at ${EXHAUSTIVE_CAP} states`);
  } else {
    out.unstable = {
      method: 'no emitter: no signal loop possible; entry and proof states checked',
      states: statesSeen,
      found: unstableSeen,
    };
  }
  if (unstableSeen) fail(id, `${unstableSeen} unstable states reachable`);

  const freeAimResult = freeAimCheck(definition);
  if (freeAimResult) out.freeAim = freeAimResult;
  return { out, ms: Date.now() - t0, slowest };
}

/**
 * free aim (the running game's shot): may a shot at any angle skip the puzzle?
 * Tried from the default spawn with no relic, the listed relics and all three. `--free-aim`
 * with `--check` runs it again (after a change to the shot model) without writing anything.
 * @param {PuzzleRoomDefinition} definition the room definition (a puzzle room)
 * @returns {{ relics: string[], grid: { ok: boolean, moves?: number, reason?: string },
 *   free: { ok: boolean, moves?: number, aims: object[] } }[] | null} per relic set, the grid's and free aim's
 *   results; null when nothing in the room reacts to a shot
 */
function freeAimCheck(definition) {
  const id = definition.id;
  if (!hasShotTargets(puzzleCore.createState(definition, {}))) return null;
  /**
   * @type {{ relics: string[], grid: { ok: boolean, moves?: number, reason?: string },
   *   free: { ok: boolean, moves?: number, aims: object[] } }[]}
   */
  const out = [];
  const sets = [[], ...relicSets(definition)].filter(
    (relicSet, i, allSets) => allSets.findIndex((other) => other.join() === relicSet.join()) === i,
  );
  for (const relics of sets) {
    const result = freeAimSearch(search, makeState(definition, { relics }));
    const aims = result.free.ok ? result.free.aims : [];
    out.push({
      relics,
      grid: result.grid,
      free: {
        ok: result.free.ok,
        moves: result.free.ok ? result.free.moves : undefined,
        aims: aims.map((aim) => ({
          x: aim.x,
          y: aim.y,
          dir: aim.dir,
          from: aim.from,
          degrees: aim.degrees,
          clean: aim.clean,
        })),
      },
    });
    if (result.free.ok && !result.grid.ok) {
      fail(
        id,
        `free aim solves it with [${relics}], the grid does not (aim at ${aims.map((aim) => aim.x + ',' + aim.y + ' from ' + aim.from + ' at ' + aim.degrees + ' deg').join('; ')})`,
      );
    } else if (result.free.ok && result.grid.ok && result.free.moves < result.grid.moves) {
      fail(id, `free aim solves it in ${result.free.moves} moves, the grid in ${result.grid.moves} ([${relics}])`);
    }
    log(
      `  free aim [${relics}]: grid ${result.grid.ok ? result.grid.moves + ' moves' : 'no'}, free aim ${result.free.ok ? result.free.moves + ' moves' + (aims.length ? ', ' + aims.length + ' aimed shot(s)' : '') : 'no'}`,
    );
  }
  return out;
}

// ---------- check one room from its stored file
/**
 * Checks one room against its stored proof file: replays every proof and exit path, and checks the stored free-aim
 * result.
 * @param {PuzzleRoomDefinition} definition the room definition (a puzzle room)
 * @returns {{ proofs: number, solution: RoomProofs } | null} the proofs replayed and the stored file; null when there
 *   is no current file
 */
function checkRoom(definition) {
  const id = definition.id,
    file = path.join(OUT_DIR, id + '.json');
  if (!existsSync(file)) {
    fail(id, `no stored proof; run node tools/solve.mjs --room ${id}`);
    return null;
  }
  const storedFile = /** @type {RoomProofs} */ (JSON.parse(readFileSync(file, 'utf8')));
  if (!isCurrent(definition, storedFile)) {
    fail(id, `stored proof is stale (the room's puzzle changed); run node tools/solve.mjs --room ${id}`);
    return null;
  }
  const want = new Set(combos(definition).map(comboKey));
  const have = new Map(storedFile.proofs.map((proof) => [comboKey(proof), proof]));
  for (const combo of want) if (!have.has(combo)) fail(id, `missing proof for ${combo}`);
  let count = 0;
  for (const [combo, proof] of have) {
    if (!want.has(combo)) continue;
    const start = makeState(definition, { spawn: proof.spawn, relics: proof.relics, flags: proof.flags });
    if (start.unstable) fail(id, `entry state unstable (${combo})`);
    const acts = decode(proof.actions);
    const result = replay(start, acts);
    if (!result.ok) {
      fail(id, `proof ${combo} no longer solves (action ${result.at ?? 'end'})`);
      continue;
    }
    if (result.events.some((event) => event.type === 'unstable')) fail(id, `proof ${combo} passes an unstable state`);
    if (!replaySlow(start, acts, 1.5).ok) fail(id, `proof ${combo} fails at 1.5x action time`);
    const counts = stats(start, acts);
    if (counts.longestShot > puzzleCore.MAX_PUZZLE_SHOT) {
      fail(id, `proof ${combo}: shot of ${counts.longestShot} tiles`);
    }
    count++;
  }
  // exits: every spawn's solved entry and every proof's final state must reach every exit
  const exits = exitTiles(definition, definition.w);
  const exitBy = new Map();
  for (const exit of storedFile.exits) exitBy.set(exit.from + '>' + exit.to + '@' + exit.at, exit);
  const starts = spawnList(definition).map((spawn) => ({
    from: 'spawn:' + spawn.name,
    state: makeState(definition, { spawn: spawn.name, relics: relicSets(definition)[0], solved: true }),
  }));
  for (const proof of have.values()) {
    if (!want.has(comboKey(proof))) continue;
    const startState = makeState(definition, { spawn: proof.spawn, relics: proof.relics, flags: proof.flags });
    starts.push({ from: `proof:${comboKey(proof)}`, state: replay(startState, decode(proof.actions)).state });
  }
  const covered = new Set(storedFile.exits.map((exit) => exit.from));
  for (const entry of starts) {
    // starts with the same state as one already listed share its exit paths
    let src = covered.has(entry.from) ? entry.from : null;
    if (!src) {
      const key = stateKey(entry.state);
      for (const other of starts) {
        if (covered.has(other.from) && stateKey(other.state) === key) {
          src = other.from;
          break;
        }
      }
    }
    if (!src) {
      fail(id, `no exit check stored for ${entry.from}`);
      continue;
    }
    for (const exit of exits) {
      const stored = exitBy.get(src + '>' + exit.to + '@' + [exit.x, exit.y]);
      if (!stored) {
        fail(id, `no exit path stored from ${src} to ${exit.to}`);
        continue;
      }
      if (!exitReplay(entry.state, decode(stored.actions), exit)) {
        fail(id, `exit path from ${entry.from} to ${exit.to} no longer works`);
      }
    }
  }
  if (storedFile.unstable && storedFile.unstable.found) fail(id, 'stored proof reports unstable states');
  if (hasShotTargets(puzzleCore.createState(definition, {}))) {
    if (!storedFile.freeAim) fail(id, 'no free-aim check stored; run node tools/solve.mjs --room ' + id);
    else {
      for (const entry of storedFile.freeAim) {
        // A result that is ok has its moves.
        if (
          entry.free.ok &&
          (!entry.grid.ok || /** @type {number} */ (entry.free.moves) < /** @type {number} */ (entry.grid.moves))
        ) {
          fail(id, `stored free-aim check: a shot at an angle skips the puzzle with [${entry.relics}]`);
        }
      }
    }
    if (args['free-aim']) {
      const freeAimResult = freeAimCheck(definition) || []; // null: no shot target, nothing to check
      for (const entry of freeAimResult) {
        const was = (storedFile.freeAim || []).find((storedEntry) => storedEntry.relics.join() === entry.relics.join());
        if (was && (was.grid.ok !== entry.grid.ok || was.grid.moves !== entry.grid.moves)) {
          fail(
            id,
            `free-aim run: the grid result moved with [${entry.relics}] (stored ${was.grid.moves}, now ${entry.grid.moves})`,
          );
        }
      }
    }
  }
  return { proofs: count, solution: storedFile };
}

// ---------- secret shot proofs (tests/solutions/secrets/<room>.json): from every spawn, with the
// relic the shot needs and with all three, walk to a tile and shoot until the crystal is on.
// Stored as action text the running game replays (tests/e2e/levels.secrets.mjs).
const SECRET_DIR = path.join(OUT_DIR, 'secrets');
/** @typedef {(typeof SECRETS)[number]} Secret a secret switch (SECRETS) */
/**
 * A room's secret-shot proof file.
 * @typedef {{ room: string, shapeHash: string, by: string, secret: object, proofs: Omit<Proof, 'states'>[] }}
 *   SecretProofs
 */
/**
 * The goal of a secret shot: its switch is on.
 * @param {Secret} secret the secret
 * @returns {(state: PuzzleState) => boolean} the goal, for search
 */
function switchOn(secret) {
  return (state) =>
    state.objects.some(
      (object) => object.type === 'switch' && object.x === secret.at[0] && object.y === secret.at[1] && object.on,
    );
}
/**
 * The relic sets a secret shot is proved with: the relic it needs (or none), and all three.
 * @param {Secret} secret the secret
 * @returns {string[][]} the sets
 */
function secretSets(secret) {
  const sets = secret.needs ? [[secret.needs]] : [[]];
  if (sets[0].length < 3) sets.push([...RELIC_IDS]);
  return sets;
}
/**
 * Proves a secret shot from every spawn, with each of its relic sets.
 * @param {RoomDefinition} definition the room definition
 * @param {Secret} secret the secret
 * @returns {SecretProofs} the proof file's data
 */
function proveSecret(definition, secret) {
  /** @type {SecretProofs} */
  const out = {
    room: secret.room,
    shapeHash: shapeHash(definition),
    by: 'tools/solve.mjs',
    secret: {
      at: secret.at,
      needs: secret.needs,
      group: secret.group,
      opens: secret.opens,
      from: secret.from,
      dir: secret.dir,
    },
    proofs: [],
  };
  for (const spawn of spawnList(definition)) {
    for (const relics of secretSets(secret)) {
      const start = makeState(definition, { spawn: spawn.name, relics });
      const result = search(start, switchOn(secret), { maxNodes: 2e5 });
      // Some entries cannot reach the stand tile in that state (gd_03's east door needs gd_06
      // solved; the Hollow is never entered with Prism alone). Only the main entry with every
      // relic must reach it; the rest are proved where they can be.
      if (!result.ok) {
        if (spawn.name === 'default' && relics.length === RELIC_IDS.length) {
          fail(
            secret.room,
            `secret ${secret.at}: not reached from the default spawn with every relic (${result.reason})`,
          );
        } else {
          log(
            `  secret ${secret.room} ${secret.at}: not reachable from spawn ${spawn.name} with [${relics}] (${result.reason}); no proof from there`,
          );
        }
        continue;
      }
      out.proofs.push({
        spawn: spawn.name,
        at: spawn.at,
        relics,
        flags: [],
        actions: encode(result.actions),
        stats: stats(start, result.actions),
      });
    }
  }
  return out;
}
/**
 * Replays a secret's stored proofs.
 * @param {RoomDefinition} definition the room definition
 * @param {Secret} secret the secret
 * @returns {number} the proofs that still reach the crystal
 */
function checkSecretProofs(definition, secret) {
  const file = path.join(SECRET_DIR, secret.room + '.json');
  if (!existsSync(file)) {
    fail(secret.room, `no stored secret proof; run node tools/solve.mjs --all`);
    return 0;
  }
  const storedFile = /** @type {SecretProofs} */ (JSON.parse(readFileSync(file, 'utf8')));
  if (!isCurrent(definition, storedFile)) {
    fail(secret.room, `stored secret proof is stale (the room's puzzle changed); run node tools/solve.mjs --all`);
    return 0;
  }
  let count = 0;
  if (!storedFile.proofs.some((proof) => proof.spawn === 'default' && proof.relics.length === RELIC_IDS.length)) {
    fail(secret.room, 'secret: no proof from the default spawn with every relic');
  }
  for (const proof of storedFile.proofs) {
    const spawn = { name: proof.spawn },
      relics = proof.relics;
    const state = makeState(definition, { spawn: proof.spawn, relics: proof.relics });
    let ok = true;
    for (const action of decode(proof.actions)) {
      if (!puzzleCore.apply(state, action)) {
        ok = false;
        break;
      }
    }
    if (!ok || !switchOn(secret)(state)) {
      fail(secret.room, `secret proof from ${spawn.name} with [${relics}] no longer reaches the crystal`);
    } else count++;
  }
  return count;
}

// ---------- secrets
/**
 * Proves or checks every secret shot, and its free-aim geometry.
 * @returns {Promise<{ room: string, needs: string | null, sealed: boolean | 'n/a', margin: number, band: number }[]>}
 *   one record per secret
 */
async function checkSecrets() {
  /** @type {{ room: string, needs: string | null, sealed: boolean | 'n/a', margin: number, band: number }[]} */
  const results = [];
  for (const secret of SECRETS) {
    const file = path.join(ROOM_DIR, secret.room + '.js');
    if (!existsSync(file)) {
      fail(secret.room, 'secret room missing');
      continue;
    }
    const definition = (await import(pathToFileURL(file).href)).default;
    if (CHECK) secretProofs += checkSecretProofs(definition, secret);
    else {
      if (!VERIFY && !existsSync(SECRET_DIR)) mkdirSync(SECRET_DIR, { recursive: true });
      const solution = proveSecret(definition, secret);
      secretProofs += solution.proofs.length;
      store(path.join(SECRET_DIR, secret.room + '.json'), solution, secret.room);
    }
    const card = cardinal(definition, secret);
    if (!card.withRelic) {
      fail(
        secret.room,
        `secret switch ${secret.at}: the intended shot from ${secret.from} ${secret.dir} does not reach it`,
      );
    }
    if (card.without) fail(secret.room, `secret switch ${secret.at}: the intended shot works without ${secret.needs}`);
    /** @type {ReturnType<typeof sealed>} */
    let leak = null;
    if (secret.needs) {
      leak = sealed(definition, secret.at, { group: secret.group });
      if (leak) {
        fail(
          secret.room,
          `secret switch ${secret.at} is not sealed: a free-aim shot from ${leak.from} at ${leak.degrees} deg reaches it without ${secret.needs}`,
        );
      }
    }
    const angleWindow = shotWindow(definition, secret);
    if (angleWindow.margin < MIN_MARGIN) {
      fail(
        secret.room,
        `secret switch ${secret.at}: the intended shot needs a fine angle (±${angleWindow.margin} deg at stand point ${angleWindow.worst && angleWindow.worst.at}, want ±${MIN_MARGIN})`,
      );
    }
    results.push({
      room: secret.room,
      needs: secret.needs,
      sealed: secret.needs ? !leak : 'n/a',
      margin: angleWindow.margin,
      band: angleWindow.band,
    });
    log(
      `  secret ${secret.room} ${secret.at}: needs ${secret.needs || 'nothing'}, ${secret.needs ? (leak ? 'NOT sealed' : 'sealed') : 'open'}, from ${secret.from} ${secret.dir}: aim ±${angleWindow.margin} deg from anywhere in the stand tile (±${angleWindow.centerMargin} from its center; band ${angleWindow.band}), range ${SHORTEST_RANGE}`,
    );
  }
  return results;
}

// ---------- main
const rooms = await loadRooms();
/**
 * Whether a loaded room has a puzzle.
 * @param {{ definition: RoomDefinition }} room the loaded room
 * @returns {room is { definition: PuzzleRoomDefinition }} true for a puzzle room
 */
const isPuzzleRoom = (room) => !!room.definition.puzzle;
let pick = rooms.filter(isPuzzleRoom);
const only = args.room;
if (only.length) pick = pick.filter((room) => only.includes(room.definition.id));
else if (!ALL) {
  console.log('Usage: ' + USAGE);
  process.exit(2);
}
if (only.length && !pick.length) {
  console.log('solve: no puzzle room named ' + only.join(', '));
  process.exit(2);
}

const START_TIME = Date.now();
let proofs = 0,
  secretProofs = 0;
/** @type {{ actions: number, room?: string }} the proof with the most actions */
let longest = { actions: 0 };
/** @type {{ ms: number, room?: string, combo?: string }} the slowest proof */
let slowest = { ms: 0 };
if (!CHECK && !VERIFY && !existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });
for (const { definition } of pick) {
  log(`${definition.id} (${definition.puzzle.kind || 'puzzle'})`);
  if (CHECK) {
    const result = checkRoom(definition);
    if (!result) continue;
    proofs += result.proofs;
    for (const proof of result.solution.proofs) {
      if (proof.stats.actions > longest.actions) longest = { actions: proof.stats.actions, room: definition.id };
    }
  } else {
    const { out, ms, slowest: roomSlowest } = proveRoom(definition);
    proofs += out.proofs.length;
    for (const proof of out.proofs) {
      if (proof.stats.actions > longest.actions) longest = { actions: proof.stats.actions, room: definition.id };
    }
    if (roomSlowest.ms > slowest.ms) slowest = { ms: roomSlowest.ms, room: definition.id, combo: roomSlowest.combo };
    const same = store(path.join(OUT_DIR, definition.id + '.json'), out, definition.id);
    log(
      `  ${VERIFY ? (same ? 'same as' : 'differs from') : 'wrote'} tests/solutions/${definition.id}.json (${out.proofs.length} proofs, ${out.exits.length} exit paths, ${ms} ms)`,
    );
  }
}
/** @type {Awaited<ReturnType<typeof checkSecrets>>} */
let secrets = [];
if (ALL) secrets = await checkSecrets();
for (const note of notes) log('note: ' + note);
const secretText = ALL
  ? `, ${secrets.filter((secret) => secret.sealed === true).length}/${secrets.filter((secret) => secret.needs).length} sealed secrets (${secretProofs} secret-shot proofs)`
  : '';
const tail = CHECK
  ? ''
  : `, longest ${longest.actions} actions (${longest.room}), slowest proof ${slowest.ms} ms (${slowest.room})`;
if (failures.length) {
  if (QUIET) for (const failure of failures) console.log('FAIL ' + failure);
  console.log(`solve: ${failures.length} failure(s) in ${pick.length} puzzle rooms; first: ${failures[0]}`);
  process.exit(1);
}
console.log(
  `solve: ${pick.length} puzzle rooms ${CHECK ? 'checked' : VERIFY ? 'proved again, stored files equal' : 'proved'}, ${proofs} proofs (1.5x timing, exits after solve, no unstable)${secretText}${tail}, ${((Date.now() - START_TIME) / 1000).toFixed(1)} s`,
);
