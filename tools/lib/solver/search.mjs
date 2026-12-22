// Puzzle search for tools/solve.mjs and the puzzle tests. Runs only on src/world/puzzle-core.js: every
// transition is Puzzle.apply, so a solution found here is a solution in the game.
//
// Macro search. A node is a puzzle state; the hero's "region" is every tile reachable from
// his tile by free steps (a step that moves one tile, changes nothing and starts no slide).
// The search expands every non-free action from every tile of the region. Free-step
// detection is a static shortcut, never trusted: each solution is replayed afterwards,
// free steps included, through Puzzle.apply (replay()).
import * as puzzleCore from '../../../src/world/puzzle-core.js';

/** @typedef {ReturnType<typeof puzzleCore.createState>} PuzzleState a puzzle state of src/world/puzzle-core.js */
/** @typedef {import('../../../src/world/puzzle-core.js').RoomDefinition} RoomDefinition */
/** @typedef {import('../../../src/world/puzzle-core.js').PuzzleEvent} PuzzleEvent */
/**
 * A step, blink, shoot, flip, wait or reset.
 * @typedef {{ type: string, dir?: string, x?: number, y?: number }} Action
 */

const DIRS = ['n', 'e', 's', 'w'];
const STEP_X = [0, 1, 0, -1],
  STEP_Y = [-1, 0, 1, 0];
/** The three relics, in the order proofs list them. */
export const RELIC_IDS = ['kindle', 'windstep', 'prism'];

/**
 * The relics held, as createState takes them.
 * @param {string[]} [list] the relic ids
 * @returns {Record<string, boolean>} true for each relic held
 */
function relicObject(list) {
  /** @type {Record<string, boolean>} */
  const owned = {};
  for (const relic of list || []) owned[relic] = true;
  return owned;
}

/**
 * The puzzle state a room starts in.
 * @param {RoomDefinition} definition the room definition
 * @param {{ spawn?: string, relics?: string[], solved?: boolean, flags?: string[] }} [opts] spawn: the entry spawn's
 *   name; relics: the relics held; solved: start in the solved state; flags: saved latches already set
 * @returns {PuzzleState} the state
 */
export function makeState(definition, { spawn = 'default', relics = [], solved = false, flags = [] } = {}) {
  /** @type {Record<string, boolean>} */
  const flagsOn = {};
  for (const flag of flags) flagsOn[flag] = true;
  return puzzleCore.createState(definition, { spawn, relics: relicObject(relics), solved, flags: flagsOn });
}

/**
 * The saved-latch keys of a room: doors with `latch` or a `key` lock (ARCHITECTURE 3.15, createState flags).
 * @param {RoomDefinition} definition the room definition
 * @returns {string[]} the keys
 */
export function latchKeys(definition) {
  const state = puzzleCore.createState(definition, {});
  return state.objects
    .filter((object) => object.type === 'door' && (object.latch || object.lock === 'key'))
    .map((object) => object.key);
}

/**
 * Replays an action list with every action taking `factor` times its time (ARCHITECTURE 4.1 rule 6: a solution
 * must survive a slower player).
 * @param {PuzzleState} start the start state (not changed)
 * @param {Action[]} actions the actions
 * @param {number} [factor] how much longer each action takes
 * @returns {{ ok: boolean, at?: number, state: PuzzleState }} ok when every action applied and the room ends
 *   solved; at: the index of the first action that could not be applied
 */
export function replaySlow(start, actions, factor = 1.5) {
  const state = puzzleCore.cloneState(start);
  for (let k = 0; k < actions.length; k++) {
    const action = actions[k];
    const events = puzzleCore.apply(state, action);
    if (!events) return { ok: false, at: k, state };
    // ACTION_TIME is read by an action's `type`; a kind it does not list takes no time.
    const time =
      /** @type {Record<string, number>} */ (puzzleCore.ACTION_TIME)[
        events.some((event) => event.type === 'block_move') ? 'push' : action.type
      ] || 0;
    puzzleCore.tick(state, (factor - 1) * time);
  }
  return { ok: state.solved, state };
}

/**
 * Static facts about a room used by the free-step test.
 * @param {PuzzleState} state the state
 * @returns {{ w: number, held: Uint8Array, react: Uint8Array }} the width, and per tile: held, a hero standing there
 *   holds something open or pressed; react, entering or leaving it changes something
 */
function roomInfo(state) {
  const width = state.width,
    held = new Uint8Array(width * state.height),
    react = new Uint8Array(width * state.height);
  for (const object of state.objects) {
    if (object.x === undefined || object.y === undefined) continue;
    const cell = object.y * width + object.x;
    if (object.type === 'gate' || object.type === 'door') held[cell] = 1; // a hero standing there holds it open
    if (object.type === 'plate') {
      held[cell] = 1;
      react[cell] = 1;
    } // leaving or entering changes it
    if (object.type === 'rune') react[cell] = 1; // entering flips it
  }
  return { w: width, held, react };
}

/**
 * Whether a timer runs: the only time `wait` is among the actions.
 * @param {PuzzleState} state the state
 * @returns {boolean} true while a timer runs
 */
function timerRunning(state) {
  const actions = puzzleCore.actions(state);
  for (let i = 0; i < actions.length; i++) if (actions[i].type === 'wait') return true;
  return false;
}

/**
 * The tiles the hero reaches from where he stands by free steps (each moves one tile, changes nothing and starts no
 * slide). While a timer runs no step is free.
 * @param {PuzzleState} state the state
 * @param {{ w: number, held: Uint8Array, react: Uint8Array }} info the room's static facts (roomInfo)
 * @returns {{ idx: number[], from: Map<number, [number, string] | null> }} the tile indexes reached, and for each
 *   the tile it was reached from and the direction
 */
export function region(state, info) {
  const width = state.width,
    start = state.player.y * width + state.player.x;
  const out = [start];
  /** @type {Map<number, [number, string] | null>} */
  const from = new Map([[start, null]]);
  if (timerRunning(state)) return { idx: out, from };
  const ICE = puzzleCore.Tile.ICE;
  for (let head = 0; head < out.length; head++) {
    const cell = out[head],
      x = cell % width,
      y = (cell / width) | 0;
    if (state.tiles[cell] === ICE || info.held[cell]) continue;
    for (let dirIndex = 0; dirIndex < 4; dirIndex++) {
      const nextX = x + STEP_X[dirIndex],
        nextY = y + STEP_Y[dirIndex];
      if (!puzzleCore.walkable(state, nextX, nextY)) continue;
      const next = nextY * width + nextX;
      if (from.has(next) || state.tiles[next] === ICE || info.held[next] || info.react[next]) continue;
      from.set(next, [cell, DIRS[dirIndex]]);
      out.push(next);
    }
  }
  return { idx: out, from };
}

/**
 * The steps from where the hero stands to a tile of his region.
 * @param {Map<number, [number, string] | null>} from the region's links (region)
 * @param {number} tile the tile index
 * @returns {Action[]} the step actions, in order
 */
function pathTo(from, tile) {
  const steps = [];
  for (let link = from.get(tile); link; link = from.get(link[0])) steps.push(link[1]);
  return steps.reverse().map((dir) => ({ type: 'step', dir }));
}

/**
 * A step inside the region that changes nothing: the search would only find a state it has.
 * @param {Action} action the action
 * @param {PuzzleState} state the state, with the hero on the tile the action starts from
 * @param {{ held: Uint8Array, react: Uint8Array }} info the room's static facts (roomInfo)
 * @param {ReturnType<typeof region>} reachable the node's region
 * @param {number} startIdx the region's first tile, where the node's hero stands
 * @returns {boolean} true for a free step
 */
function isFree(action, state, info, reachable, startIdx) {
  if (action.type !== 'step') return false;
  const playerIndex = state.player.y * state.width + state.player.x;
  if (state.tiles[playerIndex] === puzzleCore.Tile.ICE || info.held[playerIndex]) return false;
  const dirIndex = DIRS.indexOf(/** @type {string} */ (action.dir)), // a step names its direction
    x = state.player.x + STEP_X[dirIndex],
    y = state.player.y + STEP_Y[dirIndex];
  if (x < 0 || y < 0 || x >= state.width || y >= state.height) return false;
  const cell = y * state.width + x;
  return (
    reachable.from.has(cell) &&
    (cell !== startIdx || !(info.held[cell] || info.react[cell] || state.tiles[cell] === puzzleCore.Tile.ICE))
  );
}

/**
 * Lower bound-ish guide for best-first search: unmet goal inputs, and for each unpressed
 * goal plate the distance to the nearest stone (the hero covers the farthest one himself).
 * @param {PuzzleState} state the state
 * @returns {number} the guess
 */
function guide(state) {
  const goal = state.goal;
  if (!goal || !goal.length) return 0;
  const blocks = [];
  for (const object of state.objects) if (object.type === 'block' && !object.gone) blocks.push(object);
  let estimate = 0;
  const plateDistances = [];
  for (const object of state.objects) {
    if (!('group' in object) || object.group === null || goal.indexOf(object.group) < 0) continue;
    switch (object.type) {
      case 'plate':
        if (!object.on) {
          let nearest = 99;
          for (const block of blocks) {
            nearest = Math.min(nearest, Math.abs(block.x - object.x) + Math.abs(block.y - object.y));
          }
          plateDistances.push(nearest);
        }
        break;
      case 'rune':
      case 'brazier':
        if (!object.lit) estimate += 1;
        break;
      case 'receptor':
      case 'switch':
        if (!object.on) estimate += 1;
        break;
      default:
        break;
    }
  }
  plateDistances.sort((left, right) => left - right);
  if (plateDistances.length) plateDistances.pop();
  for (const distance of plateDistances) estimate += distance === 99 ? 20 : distance;
  return estimate;
}

/** A binary min-heap of node indexes by priority, for the best-first search. */
class Heap {
  constructor() {
    /** @type {[number, number][]} the priority and node index of each entry, in heap order */
    this.items = [];
  }
  /** @returns {number} the number of entries */
  get size() {
    return this.items.length;
  }
  /**
   * Adds an entry.
   * @param {number} priority lower comes out first
   * @param {number} value the node index
   * @returns {void}
   */
  push(priority, value) {
    const items = this.items;
    items.push([priority, value]);
    let current = items.length - 1;
    while (current > 0) {
      const parent = (current - 1) >> 1;
      if (items[parent][0] <= items[current][0]) break;
      [items[current], items[parent]] = [items[parent], items[current]];
      current = parent;
    }
  }
  /**
   * Takes out the entry with the lowest priority. Called only while the heap has entries.
   * @returns {number} its node index
   */
  pop() {
    const items = this.items,
      top = items[0],
      last = items.pop();
    if (items.length) {
      items[0] = /** @type {[number, number]} */ (last); // the heap held more than this one entry
      let current = 0;
      for (;;) {
        const leftChild = 2 * current + 1,
          rightChild = leftChild + 1;
        let smallest = current;
        if (leftChild < items.length && items[leftChild][0] < items[smallest][0]) smallest = leftChild;
        if (rightChild < items.length && items[rightChild][0] < items[smallest][0]) smallest = rightChild;
        if (smallest === current) break;
        [items[current], items[smallest]] = [items[smallest], items[current]];
        current = smallest;
      }
    }
    return top[1];
  }
}

/**
 * The macro search: breadth-first, or best-first with options.best. A node's key is its puzzle state with the hero put
 * on the lowest tile of his region, so two nodes that differ only by free walking are one node.
 * @template {Action} [X=Action] the kind of the extra actions (options.extra)
 * @param {PuzzleState} start the start state (not changed)
 * @param {(state: PuzzleState, heroRegion: { idx: number[] }) => boolean} goal true when done; checked on each node as
 *   it is expanded
 * @param {{ maxNodes?: number, exhaustive?: boolean, best?: boolean, weight?: number, reset?: boolean,
 *   dropStates?: boolean, onEvents?: (events: object[], state: PuzzleState, action: Action) => void,
 *   extra?: (state: PuzzleState, heroRegion: ReturnType<typeof region>) => { from: number, action: X }[],
 *   applyExtra?: (state: PuzzleState, action: X) => object[] | null }} [options] maxNodes: stop there and report
 *   'limit' (3e5 by default); exhaustive: do not stop at the goal, explore every reachable state; best and weight:
 *   best-first with that weight on the distance guess; reset: also try the reset action; dropStates: free the
 *   states of expanded nodes (less memory); onEvents: sees every event list (unstable detection); extra and
 *   applyExtra: more actions to try from each node and how to apply them (the free-aim analysis)
 * @returns {{ ok: true, actions: Action[], states: number, expanded: number, final: PuzzleState, finalRegion: object }
 *   | { ok: false, reason: string, states: number, expanded: number }} ok with the full action list (free steps
 *   included) and the state it ends in, or the reason it stopped ('limit' or 'exhausted')
 */
export function search(start, goal, options = {}) {
  const info = roomInfo(start);
  const maxNodes = options.maxNodes || 3e5;
  const width = start.width;
  /** @type {Set<string>} */
  const seen = new Set();
  /**
   * A node's key: its state with the hero on the lowest tile of his region.
   * @param {PuzzleState} state the state
   * @param {{ idx: number[] }} heroRegion its region
   * @returns {string} the key
   */
  const keyOf = (state, heroRegion) => {
    let lowest = heroRegion.idx[0];
    for (let k = 1; k < heroRegion.idx.length; k++) if (heroRegion.idx[k] < lowest) lowest = heroRegion.idx[k];
    return puzzleCore.hashState(state).slice(2) + '@' + lowest;
  };
  const region0 = region(start, info);
  /** @typedef {ReturnType<typeof region>} Region */
  // A node's state and region are dropped (dropStates) only once it has been expanded, and only the queue reads them.
  /**
   * @type {{ state: PuzzleState | null, region: Region | null, parent: number, via: { from: number, action: Action } | null,
   *   cost?: number }[]}
   */
  const nodes = [{ state: start, region: region0, parent: -1, via: null }];
  seen.add(keyOf(start, region0));
  let found = -1,
    expanded = 0;
  /** @type {Region | null} */
  let foundRegion = null;
  const weight = options.best ? options.weight || 3 : 0;
  const heap = weight ? new Heap() : null;
  if (heap) {
    nodes[0].cost = 0;
    heap.push(0, 0);
  }
  /**
   * A state reached from node `parent` by action `action` (events `events`): shown to onEvents, then kept as a new node
   * unless a node with its key is already there.
   * @param {PuzzleState} child the new state
   * @param {object[]} events the events of the action
   * @param {Action} action the action
   * @param {number} parent the node it was reached from
   * @param {{ from: number, action: Action }} via the tile the action started from, and the action
   * @returns {void}
   */
  const addChild = (child, events, action, parent, via) => {
    if (options.onEvents) options.onEvents(events, child, action);
    const childRegion = region(child, info);
    const key = keyOf(child, childRegion);
    if (seen.has(key)) return;
    seen.add(key);
    const cost = (nodes[parent].cost || 0) + 1;
    nodes.push({ state: child, region: childRegion, parent, via, cost });
    if (heap) heap.push(cost + weight * guide(child), nodes.length - 1);
  };
  for (let queueIndex = 0; heap ? heap.size > 0 : queueIndex < nodes.length; queueIndex++) {
    const nodeIndex = heap ? heap.pop() : queueIndex;
    const node = nodes[nodeIndex],
      state = /** @type {PuzzleState} */ (node.state), // not expanded yet, so not dropped
      reachable = /** @type {Region} */ (node.region);
    expanded++;
    if (found < 0 && goal(state, reachable)) {
      found = nodeIndex;
      foundRegion = reachable;
      if (!options.exhaustive) break;
    }
    if (nodes.length > maxNodes) return { ok: false, reason: 'limit', states: nodes.length, expanded };
    const playerX = state.player.x,
      playerY = state.player.y;
    for (const cell of reachable.idx) {
      state.player.x = cell % width;
      state.player.y = (cell / width) | 0;
      const acts = puzzleCore.actions(state);
      for (const action of acts) {
        if (action.type === 'reset' && !options.reset) continue;
        if (isFree(action, state, info, reachable, reachable.idx[0])) continue;
        const child = puzzleCore.cloneState(state);
        const events = puzzleCore.apply(child, action);
        if (events) addChild(child, events, action, nodeIndex, { from: cell, action });
      }
    }
    state.player.x = playerX;
    state.player.y = playerY;
    // extra actions (free-aim analysis): { from: tile index, a } applied with options.applyExtra
    if (options.extra) {
      const applyExtra = /** @type {NonNullable<typeof options.applyExtra>} */ (options.applyExtra); // given with extra
      for (const { from, action } of options.extra(state, reachable)) {
        const child = puzzleCore.cloneState(state);
        child.player.x = from % width;
        child.player.y = (from / width) | 0;
        const events = applyExtra(child, action);
        if (events) addChild(child, events, action, nodeIndex, { from, action });
      }
    }
    if (options.dropStates && nodeIndex > 0 && nodeIndex !== found) {
      node.state = null;
      node.region = null;
    }
  }
  if (found < 0) return { ok: false, reason: 'exhausted', states: nodes.length, expanded };
  // Rebuild the micro action list: for each macro edge, the free steps inside the parent's
  // region from where the parent stood, then the action.
  const chain = [];
  for (let nodeIndex = found; nodeIndex > 0; nodeIndex = nodes[nodeIndex].parent) chain.push(nodeIndex);
  chain.reverse();
  const actions = [];
  const current = puzzleCore.cloneState(start);
  for (const nodeIndex of chain) {
    const { from, action } = /** @type {{ from: number, action: Action }} */ (nodes[nodeIndex].via); // every node but the first has one
    const reachable = region(current, info);
    const walk = pathTo(reachable.from, from);
    for (const step of walk) puzzleCore.apply(current, step);
    // An action of a kind that takes no time is one options.extra made.
    if (options.applyExtra && !(/** @type {Record<string, number>} */ (puzzleCore.ACTION_TIME)[action.type])) {
      options.applyExtra(current, /** @type {X} */ (action));
    } else puzzleCore.apply(current, action);
    actions.push(...walk, action);
  }
  return {
    ok: true,
    actions,
    states: nodes.length,
    expanded,
    final: current,
    finalRegion: foundRegion || region(current, info),
  };
}

/**
 * Replays an action list through Puzzle.apply from a copy of `start`.
 * @param {PuzzleState} start the start state (not changed)
 * @param {Action[]} actions the actions
 * @returns {{ ok: boolean, at?: number, state: PuzzleState, events: PuzzleEvent[] }} ok when every action applied and the
 *   room ends solved; at: the first action that could not be applied; every event in order
 */
export function replay(start, actions) {
  const state = puzzleCore.cloneState(start);
  const events = [];
  for (let k = 0; k < actions.length; k++) {
    const applied = puzzleCore.apply(state, actions[k]);
    if (!applied) return { ok: false, at: k, state, events };
    for (const event of applied) events.push(event);
  }
  return { ok: state.solved, state, events };
}

/**
 * Measures an action list from a start state.
 * @param {PuzzleState} start the start state (not changed)
 * @param {Action[]} actions the actions
 * @returns {{ actions: number, pushes: number, shots: number, longestShot: number, time: number }} the counts, the
 *   longest shot path in tiles, and the play time in seconds
 */
export function stats(start, actions) {
  const state = puzzleCore.cloneState(start);
  let pushes = 0,
    shots = 0,
    longestShot = 0,
    time = 0;
  for (const action of actions) {
    if (action.type === 'shoot') {
      const dir = /** @type {string} */ (action.dir); // a shoot action names its direction
      const trace = puzzleCore.traceShot(state, state.player.x, state.player.y, dir, puzzleCore.MAX_PUZZLE_SHOT);
      longestShot = Math.max(longestShot, trace.path.length / 2); // path is x, y pairs
      shots++;
    }
    const events = puzzleCore.apply(state, action) || [];
    if (events.some((event) => event.type === 'block_move')) pushes++;
    time +=
      /** @type {Record<string, number>} */ (puzzleCore.ACTION_TIME)[
        events.some((event) => event.type === 'block_move') ? 'push' : action.type
      ] || 0;
  }
  return { actions: actions.length, pushes, shots, longestShot, time: Math.round(time * 100) / 100 };
}

/**
 * The exits of a room definition, each with its zone tiles.
 * @param {RoomDefinition} definition the room definition
 * @param {number} width the room's width in tiles
 * @returns {{ to: string, x: number, y: number, tiles: number[] }[]} one entry per exit, its tiles as indexes
 *   (y * width + x)
 */
export function exitTiles(definition, width) {
  const out = [];
  for (const object of definition.objects || []) {
    // never short of these in a valid room: validate-rooms checks each exit's room and tile
    if (object.type !== 'exit' || object.to === undefined || object.x === undefined || object.y === undefined) continue;
    const tiles = [];
    for (let y = object.y; y < object.y + (object.h || 1); y++) {
      for (let x = object.x; x < object.x + (object.w || 1); x++) tiles.push(y * width + x);
    }
    out.push({ to: object.to, x: object.x, y: object.y, tiles });
  }
  return out;
}

/**
 * Writes actions as the text stored in tests/solutions: n e s w (step or push), Bd (blink), Sd (shoot), Fx,y
 * (flip), W (wait), R (reset), separated by spaces.
 * @param {Action[]} actions the actions
 * @returns {string} the text
 */
export function encode(actions) {
  return actions
    .map((action) =>
      action.type === 'step'
        ? action.dir
        : action.type === 'blink'
          ? 'B' + action.dir
          : action.type === 'shoot'
            ? 'S' + action.dir
            : action.type === 'flip'
              ? `F${action.x},${action.y}`
              : action.type === 'wait'
                ? 'W'
                : 'R',
    )
    .join(' ');
}
/**
 * Reads the action text that encode writes.
 * @param {string} text the text; empty for no actions
 * @returns {Action[]} the actions
 * @throws {Error} on a token that is not an action
 */
export function decode(text) {
  if (!text) return [];
  return text.split(/\s+/).map((token) => {
    if (/^[nesw]$/.test(token)) return { type: 'step', dir: token };
    if (/^B[nesw]$/.test(token)) return { type: 'blink', dir: token[1] };
    if (/^S[nesw]$/.test(token)) return { type: 'shoot', dir: token[1] };
    if (token === 'W') return { type: 'wait' };
    if (token === 'R') return { type: 'reset' };
    const match = /^F(\d+),(\d+)$/.exec(token);
    if (match) return { type: 'flip', x: +match[1], y: +match[2] };
    throw new Error('bad action token ' + token);
  });
}
