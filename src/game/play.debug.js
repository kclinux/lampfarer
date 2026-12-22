// The game side of the debug and test API, window.__LF (ARCHITECTURE 3.23). Debug build only: the content plugin
// puts this file behind `lf:debug`, so the release bundle never contains it. src/core/debug.js builds __LF and copies
// in what gameDebug() returns: the game commands of `api`, a bot that plays with virtual input, and the golden trace.
import { TILE, START_ROOM, DIRS, isObjectLike } from '../core/const.js'; // DIRS: a solver action's direction -> tile step
import { Registry } from '../core/registry.js';
import { Log, messageOf } from '../core/errors.js';
import { Events } from '../core/events.js';
import { Rng, hashText } from '../core/rng.js';
import { Clock } from '../core/clock.js';
import { Scenes } from '../core/scenes.js';
import { Camera } from '../gfx/camera.js';
import { Particles } from '../gfx/particles.js';
import { Telegraph } from '../gfx/telegraph.js';
import { Lights } from '../gfx/lights.js';
import { Sprites } from '../gfx/sprites.js';
import { Pathfinding } from '../world/nav.js';
import { Objects } from '../world/objects.js';
import { ECONOMY } from '../world/economy.js';
import { Game, State } from './state.js';
import { Flags } from './flags.js';
import { Quests } from './quests.js';
import { Entities } from './entities.js';
import { Combat } from './combat.js';
import { Projectiles } from './projectiles.js';
import { Progress } from './progress.js';
import { Boss } from './boss.js';
import { Play } from './play.js';
import { Hero } from './hero/hero.js';
import { Save } from './save.js';
import { Ring } from './ring.js';
import { Dialogue } from './dialogue.js';
import { Cutscene } from './cutscene.js';
import { UI } from '../ui/ui.js';
import { Platform } from '../core/platform/platform.js';
import { clamp } from '../core/mathx.js';

/** @typedef {import('../world/room.js').Room} Room */
/** @typedef {import('./entities.js').Entity} Entity */
/** @typedef {readonly number[]} Step a tile step, [dx, dy], as DIRS holds it */
/** @typedef {import('./state.js').GameState} GameState */
/** @typedef {import('../core/debug.js').DebugApi} DebugApi */

/**
 * The game's fields of LF.state(), as gameDebug's `state` adds them. Always: mode (null outside the play scene),
 * room (null outside a room), ui, dialogue and cutscene. With a game in play also the hero, the resources and the rest,
 * and pz in a room as well, so those are optional.
 * @typedef {object} GameView
 * @property {string | null} mode the play mode (Play.mode) in the play scene; null in any other scene
 * @property {{ id: string, solved: boolean, cleared: boolean, sealed: boolean, visit: number } | null} room the room
 *   in play, with its visit count; null outside a room
 * @property {ReturnType<typeof UI.snapshot>} ui what the UI shows
 * @property {ReturnType<typeof Dialogue.snapshot>} dialogue what the dialogue runner shows
 * @property {string | null} cutscene the cutscene that plays, in any scene; null for none
 * @property {HeroView} [hero] the hero
 * @property {GameState['res']} [res] the resources, and the small keys by region
 * @property {GameState['gear']} [gear] the gear levels
 * @property {GameState['relics']} [relics] the relics found
 * @property {GameState['kindlings']} [kindlings] the kindlings lit
 * @property {string[]} [flags] the story flags set, sorted
 * @property {Record<string, { state: string, step: number, n: number }>} [quests] each quest's state ('locked',
 *   'active' or 'done') and progress
 * @property {{ id: number, kind: string, x: number, y: number, hp: number, elite: boolean }[]} [enemies] the living
 *   enemies
 * @property {BossView | null} [boss] the boss fight; null for none
 * @property {{ active: { tier: number, wave: number, waves: number } | null, wins: number, best: number }} [ring] the
 *   Ember Ring: the run in progress (null for none), the wins and the best tier won
 * @property {number} [projectiles] the live projectiles
 * @property {number} [telegraphs] the live telegraphs
 * @property {PuzzleView} [pz] the room's puzzle
 */
/**
 * The hero in LF.state(). Numbers that move are rounded to one decimal.
 * @typedef {object} HeroView
 * @property {number} x the position, px
 * @property {number} y the position, px
 * @property {number} tx the tile
 * @property {number} ty the tile
 * @property {number} hp the health
 * @property {number} maxHp the most health
 * @property {number} aether the aether
 * @property {number} level the level
 * @property {number} xp the progress within the level
 * @property {number} points the unspent attribute points
 * @property {boolean} dead whether the hero fell
 * @property {boolean} sliding whether the hero slides on ice
 * @property {boolean} dashing whether the hero dashes
 * @property {import('./stats.js').HeroStats | null} stats the derived stats (Hero.stats); null before the first
 *   recalculate
 */
/**
 * The boss fight in LF.state().
 * @typedef {object} BossView
 * @property {string} kind the boss kind
 * @property {number} hp the health on the current bar
 * @property {number} maxHp the most health on the current bar
 * @property {number} bar the health bar that shows, from 0
 * @property {number} bars the number of bars
 * @property {number} phase the phase
 * @property {number} phases the number of phases in the whole fight
 * @property {boolean} staggered whether the boss is staggered
 */
/**
 * The room's puzzle in LF.state(): each signal group's signal, whether it is solved, the player's tile, the objects,
 * and the beam segments.
 * @typedef {object} PuzzleView
 * @property {Record<string, boolean>} signals each signal group, true while it is on
 * @property {boolean} solved whether the puzzle is solved
 * @property {[number, number]} player the player's tile
 * @property {{ x: number, y: number, gone: boolean }[]} blocks the blocks
 * @property {{ x: number, y: number, orient: string }[]} mirrors the mirrors
 * @property {{ x: number, y: number, lit: boolean }[]} runes the runes
 * @property {{ x: number, y: number, on: boolean }[]} switches the switches
 * @property {{ x: number, y: number, lit: boolean }[]} braziers the braziers
 * @property {{ x: number, y: number, open: boolean }[]} gates the gates, then the doors
 * @property {number} beams the beam segments
 */
/**
 * The game's counts in LF.timings(), as gameDebug's `timings` adds them.
 * @typedef {object} GameTimings
 * @property {number} particles the live particles
 * @property {number} entities the enemies and the hero
 * @property {number} projectiles the live projectiles
 * @property {number} lights the lights this frame
 * @property {number} spritePixels the sprite cache's size in pixels at render scale
 */

/** @type {Readonly<Record<string, Step>>} DIRS, read by a direction held in a string */
const STEPS = DIRS;
const path = new Int16Array(4000); // the tile path Pathfinding.path fills for the bot, as x, y pairs
const view = { x: 0, y: 0 }; // worldToView's reused answer
/**
 * A number rounded to one decimal, so LF.state() reads the same however the fractions fall.
 * @param {number} value the number
 * @returns {number} it, to one decimal
 */
const round1 = function (value) {
  return Math.round(value * 10) / 10;
};
/**
 * The debug API as src/core/debug.js built it; read when called, because this file loads before it exists.
 * @returns {DebugApi} __LF
 */
function LF() {
  return __LF;
}
// The room a test's new game starts in: the start room, else a kernel test room, else the first room registered.
function firstRoom() {
  if (Registry.has('room', START_ROOM)) return START_ROOM;
  const ids = Registry.ids('room');
  for (let i = 0; i < ids.length; i++) if (ids[i].startsWith('zz_kernel_')) return ids[i];
  return ids.length ? ids[0] : null;
}
/**
 * Steps the clock without drawing.
 * @param {number} count how many steps
 */
function steps(count) {
  LF().step(count, false);
}
/**
 * Walks in a straight line to a point with virtual input, slowing on the last step so as not to overshoot, and lets
 * any ice slide play out.
 * @param {number} x world x
 * @param {number} y world y
 * @param {number} max steps allowed
 * @returns {boolean} true when within 3 px (or the hero slid); false when it ran out of steps or play stopped
 */
function walkToPoint(x, y, max) {
  const hero = Hero.e,
    stats = Hero.stats;
  if (!hero || !stats) return false;
  for (let i = 0; i < max; i++) {
    const dx = x - hero.x,
      dy = y - hero.y,
      distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < 3) {
      LF().input.move(0, 0);
      steps(1);
      return true;
    }
    const speed = stats.moveSpeed / 60,
      share = distance < speed ? distance / speed : 1;
    LF().input.move((dx / distance) * share, (dy / distance) * share);
    steps(1);
    if (Hero.sliding) {
      LF().input.move(0, 0);
      for (let j = 0; j < 240 && Hero.sliding; j++) steps(1);
      return true;
    }
    if (hero.dead || Play.mode !== 'playing') break;
  }
  LF().input.move(0, 0);
  return false;
}

// A hero with a talent to pick is offered it by the HUD as soon as the room is calm, and play stands still under
// that screen (a test's LF.killAll() pays experience, which can be enough). The bot puts the pick off with its
// "Later" button, as a player in the middle of a puzzle would; the HUD offers it once per room (ARCHITECTURE 3.23).
function putOffTalent() {
  if (!UI.isOpen('talent')) return;
  UI.activate('later');
  steps(3);
  if (UI.isOpen('talent')) Log.warn('bot: the talent screen did not close on "Later"');
}

// ---- The solver actions of bot.act, one function each. Each steps the clock until the action has played out.

// `wait`: a quarter of a second of play.
function actWait() {
  steps(15);
  return true;
}
// `reset`: the reset key held long enough to reset the puzzle, then let go.
function actReset() {
  const input = LF().input;
  input.hold('reset');
  steps(52);
  input.release('reset');
  steps(2);
  return true;
}
/**
 * `step` one tile in a direction: a walk, or a push when a block stands there.
 * @param {Room} room the room in play
 * @param {Step} dir the direction's tile step
 * @returns {boolean} true when the hero (or the block) moved
 */
function actStep(room, dir) {
  const input = LF().input;
  const tileX = Hero.tileX + dir[0],
    tileY = Hero.tileY + dir[1];
  const worldObject = room.objectAt(tileX, tileY);
  if (worldObject && worldObject.record && worldObject.record.type === 'block') {
    const blockX = worldObject.record.x,
      blockY = worldObject.record.y;
    input.move(dir[0], dir[1]);
    for (
      let i = 0;
      i < 40 && worldObject.record.x === blockX && worldObject.record.y === blockY && !worldObject.record.gone;
      i++
    ) {
      steps(1);
    }
    input.move(0, 0);
    const moved = worldObject.record.x !== blockX || worldObject.record.y !== blockY || worldObject.record.gone;
    steps(20); // a fixed settle after the push; the loop below then waits out any tween still running
    for (let i = 0; i < 120 && room.tweens.length > 0; i++) steps(1);
    return moved;
  }
  return (
    walkToPoint((tileX + 0.5) * TILE, (tileY + 0.5) * TILE, 90) ||
    Hero.tileX !== tileX - dir[0] ||
    Hero.tileY !== tileY - dir[1]
  );
}
/**
 * `blink` in a direction: the dash.
 * @param {Step} dir the direction's tile step
 * @returns {boolean} true when it carried the hero to another tile
 */
function actBlink(dir) {
  const input = LF().input;
  // A player cannot dash while the dash recharges: the bot waits it out (4 s at most), then presses.
  for (let i = 0; i < 240 && Hero.e && Hero.e.dashCharges <= 0; i++) steps(1);
  if (!Hero.e || Hero.e.dashCharges <= 0) return false;
  const x0 = Hero.tileX,
    y0 = Hero.tileY;
  input.move(dir[0], dir[1]);
  input.press('dash', 2);
  steps(3);
  input.move(0, 0);
  for (let i = 0; i < 240 && (Hero.sliding || Hero.dashing); i++) steps(1);
  steps(2);
  return Hero.tileX !== x0 || Hero.tileY !== y0;
}
/**
 * `flip` the mirror at action.x, action.y: with the interact key when it is the focus, else through the room.
 * @param {Room} room the room in play
 * @param {{ x?: number, y?: number }} action the action, with the mirror's tile
 * @returns {boolean} true when it turned
 */
function actFlip(room, action) {
  const input = LF().input;
  steps(1);
  const x = action.x,
    y = action.y;
  // A flip without its tile finds no mirror, as objectAt finds none at an undefined tile.
  const worldObject = x === undefined || y === undefined ? null : room.objectAt(x, y);
  if (!worldObject || Objects.focus !== worldObject) {
    Log.warn('bot: the mirror at ' + x + ',' + y + ' is not the interact focus');
    if (!worldObject) return false;
  }
  const before = worldObject.record && worldObject.record.type === 'mirror' ? worldObject.record.orientation : '';
  if (Objects.focus === worldObject) {
    input.press('interact', 2);
    steps(3);
  } else if (x !== undefined && y !== undefined) {
    room.act({ type: 'flip', x, y }); // always: worldObject was found at x, y
  }
  steps(10);
  return !!worldObject.record && worldObject.record.type === 'mirror' && worldObject.record.orientation !== before;
}
/**
 * `shoot` in a direction, then wait until no shot is left in flight.
 * @param {Step} dir the direction's tile step
 * @returns {boolean} true
 */
function actShoot(dir) {
  const input = LF().input;
  // Wait for the weapon first, the way the blink waits for the dash: a slow weapon (the Thornbow, 2.2 shots a
  // second) is still on its cooldown when a second shot follows the first, and the press would be lost.
  for (let i = 0; i < 120 && Hero.fireWait > 0; i++) steps(1);
  input.aimDir(dir[0], dir[1]);
  steps(1);
  input.press('shoot', 2);
  steps(3);
  for (let i = 0; i < 180 && Projectiles.count > 0; i++) steps(1);
  steps(6);
  return true;
}

/** A bot that plays with virtual input, stepping the clock: LF.bot. */
const bot = {
  /**
   * Walks to a tile along Pathfinding's path, planning again when the hero slides or is pushed off it.
   * @param {number} tileX tile x
   * @param {number} tileY tile y
   * @param {number} [maxSteps] clock steps allowed; 1200 when left out
   * @returns {boolean} true when the hero stands on the tile
   */
  walkTo(tileX, tileY, maxSteps) {
    const max = maxSteps === undefined ? 1200 : maxSteps,
      hero = Hero.e;
    if (!Play.room || !hero) return false;
    putOffTalent();
    const startFrame = LF().state().frame;
    for (let guard = 0; guard < 40; guard++) {
      if (Hero.tileX === tileX && Hero.tileY === tileY) {
        return walkToPoint((tileX + 0.5) * TILE, (tileY + 0.5) * TILE, 60);
      }
      const count = Pathfinding.path(hero.x, hero.y, (tileX + 0.5) * TILE, (tileY + 0.5) * TILE, 'walk', path);
      if (count === 0) return false;
      for (let i = 0; i < count; i++) {
        if (!walkToPoint((path[i * 2] + 0.5) * TILE, (path[i * 2 + 1] + 0.5) * TILE, 90)) break;
        if (Hero.tileX !== path[i * 2] || Hero.tileY !== path[i * 2 + 1]) break; // slid or was pushed: plan again
      }
      if (LF().state().frame - startFrame > max) return false;
    }
    return Hero.tileX === tileX && Hero.tileY === tileY;
  },
  /**
   * Takes one solver action (ARCHITECTURE 3.15) with real controls.
   * @param {{ type: string, dir?: string, x?: number, y?: number }} action type is 'step', 'blink', 'flip', 'shoot',
   *   'wait' or 'reset'; dir is 'n', 'e', 's' or 'w'; x, y place a mirror to flip
   * @returns {boolean} true when the action did what it asks; false for an action it cannot take here
   */
  act(action) {
    const room = Play.room,
      hero = Hero.e;
    if (!room || !hero || !action) return false;
    putOffTalent();
    const dir = (action.dir !== undefined && STEPS[action.dir]) || null;
    if (action.type === 'wait') return actWait();
    if (action.type === 'reset') return actReset();
    // every other action starts from a tile center
    walkToPoint((Hero.tileX + 0.5) * TILE, (Hero.tileY + 0.5) * TILE, 60);
    if (action.type === 'step' && dir) return actStep(room, dir);
    if (action.type === 'blink' && dir) return actBlink(dir);
    if (action.type === 'flip') return actFlip(room, action);
    if (action.type === 'shoot' && dir) return actShoot(dir);
    return false;
  },
  /**
   * Plays a room's solution: warps there when the hero is elsewhere, takes each action until the room is solved, then
   * lets a second of play pass.
   * @param {string} roomId the room
   * @param {{ type: string, dir?: string, x?: number, y?: number }[]} actions the solver actions, as tests/solutions
   *   lists them
   * @returns {boolean} true when the room ends solved
   */
  solve(roomId, actions) {
    if (!Play.room || Play.room.id !== roomId) {
      api.warp(roomId, 'default');
      steps(2);
    }
    const list = Array.isArray(actions) ? actions : [];
    for (let i = 0; i < list.length; i++) {
      if (!bot.act(list[i])) Log.warn('bot.solve: action ' + i + ' (' + list[i].type + ') did nothing');
      if (Play.room && Play.room.solved) break;
    }
    steps(60);
    return !!Play.room && Play.room.solved;
  },
};

// ---- The golden trace (ARCHITECTURE 6, stage `golden`; tools/trace.mjs). The whole game state as plain data:
// everything a save holds (Game), the two random streams, the live entities, the camera, and what LF.state() shows.
// Maps and sets become sorted arrays and functions are left out, so the text depends on values only, never on the
// order fields were written in. Reading it changes nothing in the game.
const TRACE_DEPTH = 8; // deeper than any state object; a deeper value is cut, not followed
const TRACE_KEYS = ['def', 'owner', 'onZero']; // entity fields that point at shared definitions or other entities

/**
 * A JSON-safe copy of a value: Maps and Sets as sorted arrays, typed arrays as arrays, functions left out,
 * non-finite numbers as text, and a value that refers back to itself as '[cycle]'.
 * @param {unknown} value the value to copy
 * @param {number} depth levels still allowed below this one
 * @param {Set<object>} stack the objects being copied above this one
 * @returns {unknown} the copy; undefined for a value that is left out
 */
function plainOf(value, depth, stack) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (!isObjectLike(value)) return undefined; // function, undefined, symbol, bigint (null returned above)
  if (stack.has(value)) return '[cycle]';
  if (depth <= 0) return '[deep]';
  stack.add(value);
  let out;
  if (value instanceof Map) {
    out = [...value.entries()]
      .map(function (entry) {
        return [plainOf(entry[0], depth - 1, stack), plainOf(entry[1], depth - 1, stack)];
      })
      .sort(byText);
  } else if (value instanceof Set) {
    out = [...value]
      .map(function (item) {
        return plainOf(item, depth - 1, stack);
      })
      .sort(byText);
  } else if (ArrayBuffer.isView(value)) {
    // A typed array: the game state holds no DataView, so the view reads as a list of numbers.
    out = Array.from(/** @type {ArrayLike<number>} */ (/** @type {unknown} */ (value)));
  } else if (Array.isArray(value)) {
    out = value.map(function (item) {
      const plain = plainOf(item, depth - 1, stack);
      return plain === undefined ? null : plain;
    });
  } else {
    /** @type {Record<string, unknown>} */
    const fields = {};
    for (const key of Object.keys(value)) {
      const plain = plainOf(value[key], depth - 1, stack);
      if (plain !== undefined) fields[key] = plain;
    }
    out = fields;
  }
  stack.delete(value);
  return out;
}
/**
 * Sorts values by their text, so Maps and Sets come out in one order whatever order they were filled in.
 * @param {unknown} left a value made by plainOf
 * @param {unknown} right another
 * @returns {number} below 0 when left's text sorts first, above 0 when right's does, 0 when they are equal
 */
function byText(left, right) {
  const leftText = textOf(left),
    rightText = textOf(right);
  return leftText < rightText ? -1 : leftText > rightText ? 1 : 0;
}
/**
 * A string in quotes, with the quote and the backslash escaped, so that two different values never read the same.
 * @param {string} text the string
 * @returns {string} it, quoted
 */
function quoted(text) {
  return '"' + text.replace(/["\\]/g, '\\$&') + '"';
}
/**
 * One text for a value made by plainOf, with the keys of every object sorted. Equal values give equal texts.
 * (The JSON functions are kept to the save module and the kernel's debug file, ARCHITECTURE 7.1 rule S9.)
 * @param {unknown} value the value
 * @returns {string} the text
 */
function textOf(value) {
  if (Array.isArray(value)) return '[' + value.map(textOf).join(',') + ']';
  if (isObjectLike(value)) {
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map(function (key) {
          return quoted(key) + ':' + textOf(value[key]);
        })
        .join(',') +
      '}'
    );
  }
  return typeof value === 'string' ? quoted(value) : String(value === undefined ? null : value);
}
/**
 * An entity without the fields that point elsewhere: the definition is named by its kind, the owner by its id.
 * @param {Entity | null} entity the entity
 * @returns {unknown} its plain copy, as plainOf makes it; null for no entity
 */
function entityOf(entity) {
  if (!entity) return null;
  /** @type {Readonly<Record<string, unknown>>} the entity's fields by name */
  const fields = entity;
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const key of Object.keys(fields)) if (TRACE_KEYS.indexOf(key) < 0) out[key] = fields[key];
  out.owner = entity.owner && typeof entity.owner === 'object' ? entity.owner.id : null;
  return plainOf(out, TRACE_DEPTH, new Set());
}
// What the game asked the sound to do. The rest of the sound's state runs on the wall clock and on the browser's media
// events (a missing music file fails when the browser gets to it, not at a step), so it is not part of the trace.
function soundAsked() {
  const audio = LF().extensions.audio;
  if (!audio || typeof audio.state !== 'function') return null;
  const soundState = audio.state();
  return {
    music: soundState.music ? soundState.music.current : null,
    ambience: soundState.ambience,
    unlocked: soundState.unlocked,
  };
}
// The whole state the golden trace compares, as plain data.
function traceState() {
  return {
    g: plainOf(Game, TRACE_DEPTH, new Set()),
    rev: State.rev,
    rng: { game: Rng.game.state, fx: Rng.fx.state },
    camera: plainOf(Camera, 2, new Set()),
    hero: entityOf(Hero.e),
    enemies: Entities.enemies.map(entityOf),
    neutrals: Entities.neutrals.map(entityOf),
    view: plainOf(LF().state(), TRACE_DEPTH, new Set()),
    cutscene: plainOf(Cutscene.snapshot(), TRACE_DEPTH, new Set()),
    sound: plainOf(soundAsked(), 2, new Set()),
  };
}
/**
 * One checkpoint: a hash per part of the state (each key of g and view on its own), so a difference names its field.
 * @param {string} [label] what the scenario calls this point
 * @returns {{ frame: number, label: string, fields: Record<string, string> }} the step, the label and the hashes
 */
function checkpoint(label) {
  /** @type {Readonly<Record<string, unknown>>} the parts of the state by name */
  const state = traceState();
  /** @type {Record<string, string>} */
  const fields = {};
  for (const key of Object.keys(state)) {
    const value = state[key];
    if ((key === 'g' || key === 'view') && isObjectLike(value)) {
      for (const nestedKey of Object.keys(value)) {
        fields[key + '.' + nestedKey] = hashText(textOf(value[nestedKey])).toString(16).padStart(8, '0');
      }
    } else fields[key] = hashText(textOf(value)).toString(16).padStart(8, '0');
  }
  return { frame: Clock.frame, label: label || '', fields };
}
/** @type {{ every: number, list: ReturnType<typeof checkpoint>[] }} */
const trace = { every: 0, list: [] }; // a checkpoint every `every` steps (0: none), and those taken so far

/** @type {Record<string, number>[]} */
const ringPaid = []; // the reward of each Ember Ring tier won, for LF.ring.paid()
Events.on('ring:tier', function (payload) {
  if (payload.won) ringPaid.push(Object.assign({}, payload.reward));
});

/** The game's debug commands, copied onto window.__LF (ARCHITECTURE 3.23). GameDebugApi below is their type. */
const api = {
  /**
   * Sets Game.rngSeed and reseeds the game random stream for the current room.
   * @param {number} seed the seed, taken as an unsigned 32-bit integer
   */
  seed(seed) {
    Game.rngSeed = seed >>> 0;
    const room = Play.room;
    Rng.reseedGame(Game.rngSeed, room ? room.id : '', room ? room.visit : 0);
  },
  /**
   * Starts a new game without the title screens.
   * @param {{ cls?: string, name?: string, boon?: string, attrs?: Record<string, number>, slot?: number, difficulty?: string,
   *   seed?: number, room?: string, spawn?: string }} [options] as State.newGame takes them, plus the room and spawn
   *   point to start at; slot 0 and the start room when left out
   * @returns {boolean} false when no room is registered or none could be built
   */
  newGame(options) {
    const settings = options || {};
    State.newGame(settings);
    const room = typeof settings.room === 'string' ? settings.room : firstRoom();
    if (!room) {
      Log.error('newGame: no room is registered');
      return false;
    }
    Game.pos.room = room;
    Game.pos.spawn = typeof settings.spawn === 'string' ? settings.spawn : 'default';
    // Game.respawn stays the start room: a respawn point must be a Waystone or the start room, or the save is refused
    // (ARCHITECTURE 5.2).
    return Play.start();
  },
  /**
   * Moves the hero to a room at once, with no fade and no autosave.
   * @param {string} roomId the room
   * @param {string} [spawn] the spawn point; 'default' when left out
   * @returns {boolean} false when the room could not be built
   */
  warp(roomId, spawn) {
    return Play.gotoRoom(roomId, spawn || 'default', { instant: true, noSave: true });
  },
  /**
   * Gives the hero things, as play would: relics, kindlings, resources, a level (1 to 15), XP, gear levels (1 to 5),
   * flags, a full heal, and god mode (no damage taken).
   * @param {{ relics?: string[] | 'all', kindlings?: string[] | 'all', res?: Record<string, number>, level?: number,
   *   xp?: number, gear?: Record<string, number>, flags?: string[], heal?: boolean, god?: boolean }} [what] e.g.
   *   { res: { glim: 500 }, gear: { focus: 3 } }
   * @returns {boolean} true
   */
  grant(what) {
    const wanted = what || {};
    /**
     * The ids a grant names.
     * @param {string[] | 'all' | undefined} value a list of ids, or 'all'
     * @param {string[]} ids every id of the kind
     * @returns {string[]} the ids to give; none for anything else
     */
    const all = function (value, ids) {
      return value === 'all' ? ids : Array.isArray(value) ? value : [];
    };
    for (const id of all(wanted.relics, ['kindle', 'windstep', 'prism'])) Progress.grantRelic(id);
    for (const id of all(wanted.kindlings, ['root', 'glass', 'cinder'])) Progress.grantKindling(id);
    if (wanted.res) for (const id of Object.keys(wanted.res)) Progress.addResource(id, wanted.res[id], 'debug');
    if (wanted.level !== undefined && Number.isInteger(wanted.level)) {
      Game.hero.level = clamp(wanted.level, 1, 15);
      Game.hero.xp = 0;
      Hero.recalculate();
    }
    if (wanted.xp !== undefined && wanted.xp > 0) Progress.addXp(wanted.xp);
    if (wanted.gear) {
      /** @type {Record<string, number>} each gear piece's level */
      const gear = Game.gear;
      for (const slot of Object.keys(wanted.gear)) {
        if (gear[slot] !== undefined) gear[slot] = clamp(wanted.gear[slot] | 0, 1, 5);
      }
      Hero.recalculate();
    }
    if (Array.isArray(wanted.flags)) for (const flag of wanted.flags) Flags.set(flag);
    if (wanted.heal) Progress.heal('full');
    if (wanted.god !== undefined) Hero.god = wanted.god === true;
    Quests.update();
    return true;
  },
  bot,
  /**
   * The UI, for tests (ARCHITECTURE 3.23): what a key press or a click would do, without the pointer. Each method
   * hands its arguments to the UI method of the same name and returns its answer.
   */
  ui: {
    /**
     * Activates a widget of the top screen, as a click would.
     * @param {string} id the widget's id
     * @param {boolean | number | string} [value] the new value for a toggle, slider or text input; the index for a
     *   choice, tabs or a list
     * @returns {boolean} true when a live screen has that widget now; it acts in the next step
     */
    activate(id, value) {
      return UI.activate(id, value);
    },
    /**
     * Opens a screen.
     * @param {string} id the screen's id
     * @param {Record<string, unknown>} [params] the screen's parameters
     * @returns {boolean} false for an unknown screen, or one that closed itself as it opened
     */
    open(id, params) {
      return UI.open(id, params);
    },
    /**
     * Closes a screen.
     * @param {string} id the screen's id
     * @returns {boolean} false when that screen is not open
     */
    close(id) {
      return UI.close(id);
    },
  },
  /**
   * Skips the running cutscene, as holding the skip key would.
   * @returns {void}
   */
  skipCutscene() {
    return Cutscene.skip();
  },
  /**
   * What the cutscene runner shows now.
   * @returns {ReturnType<typeof Cutscene.snapshot>} Cutscene.snapshot(): caption is the caption or the painting's
   *   line
   */
  cutscene() {
    return Cutscene.snapshot();
  },
  /** The dialogue runner, for tests. */
  dialogue: {
    /**
     * Advances the dialogue, as the confirm key would.
     * @returns {void}
     */
    advance() {
      return Dialogue.advance();
    },
    /**
     * Takes a choice of the dialogue.
     * @param {number} index the choice's index
     * @returns {void}
     */
    choose(index) {
      return Dialogue.choose(index);
    },
  },
  /** Saves, for tests. */
  save: {
    /**
     * Saves the game in its slot.
     * @param {'auto' | 'manual' | 'waystone'} [kind] 'manual' when left out
     * @returns {boolean} true when the save was written
     */
    write(kind) {
      return Play.save(kind || 'manual');
    },
    /**
     * Loads a slot and, when that worked, starts play.
     * @param {number} slot 0, 1 or 2
     * @returns {ReturnType<typeof Save.load>} Save.load's result
     */
    load(slot) {
      const result = Save.load(slot);
      if (result.ok) Play.start();
      return result;
    },
    /**
     * Erases a slot.
     * @param {number} slot 0, 1 or 2
     * @returns {boolean} false for a bad slot, or when storage refused the change
     */
    erase(slot) {
      return Save.erase(slot);
    },
    /**
     * Reads the slots again and summarizes them, as the slots screen shows them.
     * @returns {ReturnType<typeof Save.summaries>} Save.summaries()
     */
    summaries() {
      Save.refresh();
      return Save.summaries();
    },
    /**
     * Whether storage keeps what is written.
     * @returns {string} Save.health: 'ok' or the reason it does not
     */
    health() {
      return Save.health;
    },
    /**
     * Whether the game has changed since the last save.
     * @returns {boolean} Save.dirty()
     */
    dirty() {
      return Save.dirty();
    },
    // The real file seam, so a test covers what a player does: a download through Platform.files, and the file picker
    // opened by the next key or click.
    /**
     * Exports a slot as a file download.
     * @param {number} slot 0, 1 or 2
     * @param {'save' | 'damaged' | 'pre' | 'live'} [which] which copy to export, as Save.exportSlot takes it
     * @returns {boolean} true when the download was asked for
     */
    exportSlot(slot, which) {
      return Save.exportSlot(slot | 0, which);
    },
    /**
     * Opens the file picker on the next key or click and imports the chosen file into a slot. The result lands in
     * LF.save.lastImport.
     * @param {number} slot 0, 1 or 2
     */
    importSlot(slot) {
      Platform.gesture(function () {
        Save.importSlot(slot | 0, function (result) {
          /** @type {GameDebugApi['save']} LF.save, which gains lastImport here */
          const saveApi = api.save;
          saveApi.lastImport = result;
        });
      });
    },
    /**
     * Stores a text as a slot's main copy, reads it the way a load does (nothing is installed or written), and clears
     * the slot again.
     * @param {number} slot 0, 1 or 2
     * @param {string} text the save text to try
     * @returns {string} 'ok', the reason the load refused it, or 'threw: ' and the message
     */
    probe(slot, text) {
      const key = 'slot' + (slot | 0);
      let out;
      Platform.storage.remove(key + '.bak');
      Platform.storage.set(key, String(text));
      try {
        const result = Save.loadWith(Platform.storage, slot | 0);
        out = result.ok ? 'ok' : String(result.reason);
      } catch (error) {
        out = 'threw: ' + messageOf(error);
      }
      Platform.storage.remove(key);
      Platform.storage.remove(key + '.bak');
      Save.refresh();
      return out;
    },
  },
  /** Kills every living enemy except bosses and their parts, paying XP and drops as play would. */
  killAll() {
    const enemies = Entities.enemies.slice();
    for (let i = 0; i < enemies.length; i++) {
      if (!enemies[i].dead && !enemies[i].boss && !enemies[i].part) {
        Combat.kill(enemies[i], { kind: 'skill', force: true });
      }
    }
  },
  /** Effects, for tests. */
  fx: {
    /**
     * Emits a particle preset at a world point.
     * @param {string} id the preset
     * @param {number} x world x
     * @param {number} y world y
     * @param {Parameters<typeof Particles.emit>[3]} [options] as Particles.emit takes them
     * @returns {number} the live particle count after it
     */
    emit(id, x, y, options) {
      Particles.emit(id, x, y, options);
      return Particles.count;
    },
    /**
     * The live particle count.
     * @returns {number} the count
     */
    count() {
      return Particles.count;
    },
    /** Removes every particle. */
    clear() {
      Particles.clear();
    },
  },
  /**
   * Darkens the room until it is left, or gives it back its own darkness.
   * @param {number} [level] 0 to 1; anything but a number restores the room's own
   * @returns {number | null} the override now in force
   */
  dark(level) {
    Play.dark = typeof level === 'number' ? clamp(level, 0, 1) : null;
    return Play.dark;
  },
  /** The Ember Ring (ARCHITECTURE 3.18). state().ring shows the run. */
  ring: {
    /**
     * Starts a tier in the room the hero stands in.
     * @param {number} tier the tier
     * @returns {boolean} true when the run started
     */
    start(tier) {
      return Ring.start(tier);
    },
    /**
     * Whether a tier is open to the hero.
     * @param {number} tier the tier
     * @returns {boolean} Ring.unlocked's answer
     */
    unlocked(tier) {
      return Ring.unlocked(tier);
    },
    /** Ends the run at once. */
    abort() {
      Ring.abort();
    },
    /**
     * What each tier asks for and pays, and the enemy kinds it sends.
     * @returns {{ requires: string[], reward: Record<string, number>, kinds: string[] }[]} requires lists flag
     *   names
     */
    tiers() {
      return ECONOMY.ring.tiers.map(function (tier) {
        const kinds = [];
        for (const wave of tier.waves) {
          for (const spawn of wave) if (kinds.indexOf(spawn.kind) < 0) kinds.push(spawn.kind);
        }
        return {
          requires: String(tier.requires || '')
            .split('&')
            .map(function (part) {
              return part.trim();
            })
            .filter(function (part) {
              return part.startsWith('flag:');
            })
            .map(function (part) {
              return part.slice(5);
            }),
          reward: Object.assign({}, tier.reward),
          kinds,
        };
      });
    },
    /**
     * The reward of every win since the page opened (or since the last call with true), as ring:tier carried it.
     * @param {boolean} [clear] true empties the list after reading it
     * @returns {Record<string, number>[]} the rewards, oldest first
     */
    paid(clear) {
      const out = ringPaid.slice();
      if (clear === true) ringPaid.length = 0;
      return out;
    },
  },
  /** The boss fight. */
  boss: {
    /**
     * Sets the active boss's health on its current bar, between 1 and the bar's maximum.
     * @param {number} health the health
     */
    setHp(health) {
      const fight = Boss.active;
      if (fight) fight.entity.hp = clamp(health, 1, Math.max(1, fight.entity.maxHp));
    },
  },
  /** The play scene. */
  play: {
    /**
     * The play mode in force.
     * @returns {string} Play.mode
     */
    mode() {
      return Play.mode;
    },
    /**
     * Resets the room's puzzle, as the reset rune does.
     * @returns {boolean} true when something was reset
     */
    reset() {
      return Play.resetPuzzle();
    },
    /**
     * The next hint the room would give.
     * @returns {string | null} the hint, or null outside a room
     */
    hint() {
      return Play.room ? Play.room.nextHint() : null;
    },
  },
  /** The golden trace that tools/trace.mjs records and compares. */
  trace: {
    /**
     * Starts taking a checkpoint after every n-th step of the clock, and empties the list.
     * @param {number} every n; 0 takes none
     * @returns {boolean} true
     */
    start(every) {
      trace.every = Math.max(0, every | 0);
      trace.list.length = 0;
      return true;
    },
    /**
     * Takes a checkpoint now.
     * @param {string} label names the checkpoint in the trace
     * @returns {boolean} true
     */
    mark(label) {
      trace.list.push(checkpoint(String(label)));
      return true;
    },
    /**
     * Hands over the checkpoints so far and empties the list.
     * @returns {ReturnType<typeof checkpoint>[]} { frame, label, fields } each, fields mapping each part of the state
     *   to its hash
     */
    take() {
      const out = trace.list.slice();
      trace.list.length = 0;
      return out;
    },
    /**
     * The whole state the trace hashes, as plain data, for reading a difference.
     * @returns {ReturnType<typeof traceState>} { g, rev, rng, camera, hero, enemies, neutrals, view, cutscene,
     *   sound }
     */
    state() {
      return traceState();
    },
  },
};
/** @typedef {Parameters<Parameters<typeof Save.importSlot>[1]>[0]} ImportOutcome what an import into a slot came to */
/**
 * The game's debug commands, which Debug.install copies onto __LF: api, and on LF.save the outcome of the last file
 * import, which save.importSlot adds once a file was chosen (a test sets it to null before it starts an import).
 * @typedef {typeof api & { save: { lastImport?: ImportOutcome | null } }} GameDebugApi
 */

/**
 * The game's part of the debug API, which src/main.js hands to Debug.install in the debug build only.
 * @returns {Required<import('../core/debug.js').DebugGameParts>} api: the commands copied onto __LF; state: adds the
 *   game's fields to LF.state(); afterStep: checks after each manual step; timings: adds the game's counts to
 *   LF.timings(); worldToView: the camera's conversion for aiming at a world point
 */
export function gameDebug() {
  return {
    api,
    /**
     * Adds the game's fields to LF.state(): mode, room, UI, dialogue and cutscene always; with a game in play also
     * the hero, resources, gear, relics, flags, quests, enemies, boss, Ember Ring and puzzle state. Numbers that
     * move are rounded to one decimal.
     * @param {import('../core/debug.js').DebugState} state the state object being built
     */
    state(state) {
      state.mode = Scenes.current === 'play' ? Play.mode : null;
      const room = Play.room,
        hero = Hero.e;
      state.room = room
        ? { id: room.id, solved: room.solved, cleared: room.cleared, sealed: room.sealed, visit: room.visit }
        : null;
      state.ui = UI.snapshot();
      state.dialogue = Dialogue.snapshot();
      state.cutscene = Cutscene.active; // in every scene
      if (!State.active || !hero) return;
      state.hero = {
        x: round1(hero.x),
        y: round1(hero.y),
        tx: Hero.tileX,
        ty: Hero.tileY,
        hp: round1(hero.hp),
        maxHp: hero.maxHp,
        aether: round1(hero.aether),
        level: Game.hero.level,
        xp: Game.hero.xp,
        points: Game.hero.points,
        dead: hero.dead,
        sliding: Hero.sliding,
        dashing: Hero.dashing,
        stats: Hero.stats,
      };
      state.res = {
        glim: Game.res.glim,
        resin: Game.res.resin,
        glass: Game.res.glass,
        ore: Game.res.ore,
        core: Game.res.core,
        keys: Object.assign({}, Game.res.keys),
      };
      state.gear = Object.assign({}, Game.gear);
      state.relics = Object.assign({}, Game.relics);
      state.kindlings = Object.assign({}, Game.kindlings);
      state.flags = [...Game.flags].sort();
      /** @type {Record<string, { state: string, step: number, n: number }>} */
      const quests = {};
      state.quests = quests;
      for (const [id, quest] of Game.quests) quests[id] = { state: Quests.state(id), step: quest.step, n: quest.n };
      state.enemies = Entities.enemies
        .filter(function (entity) {
          return !entity.dead;
        })
        .map(function (entity) {
          return {
            id: entity.id,
            kind: entity.kind,
            x: round1(entity.x),
            y: round1(entity.y),
            hp: round1(entity.hp),
            elite: entity.elite,
          };
        });
      const fight = Boss.active;
      state.boss = fight
        ? {
            kind: fight.kind,
            hp: fight.entity.hp,
            maxHp: fight.entity.maxHp,
            bar: fight.bar,
            bars: fight.bars.length,
            phase: fight.phase,
            phases: fight.phases,
            staggered: fight.staggered > 0,
          }
        : null;
      state.ring = {
        active: Ring.active ? { tier: Ring.active.tier, wave: Ring.active.wave, waves: Ring.active.waves } : null,
        wins: Game.ring.wins,
        best: Game.ring.best,
      };
      state.projectiles = Projectiles.count;
      state.telegraphs = Telegraph.count;
      if (room) {
        const puzzle = room.puzzle;
        /**
         * The room's puzzle records of one type.
         * @template {import('../world/puzzle-core.js').PuzzleRecord['type']} T
         * @param {T} type the record type
         * @returns {Extract<import('../world/puzzle-core.js').PuzzleRecord, { type: T }>[]} its records
         */
        const objectsOf = function (type) {
          return puzzle.objects.filter(
            /**
             * @param {import('../world/puzzle-core.js').PuzzleRecord} record a record
             * @returns {record is Extract<import('../world/puzzle-core.js').PuzzleRecord, { type: T }>} true for one of
             *   that type
             */
            function (record) {
              return record.type === type;
            },
          );
        };
        /** @type {Extract<import('../world/puzzle-core.js').PuzzleRecord, { type: 'gate' | 'door' }>[]} the gates; the doors follow */
        const gates = objectsOf('gate');
        /** @type {Record<string, boolean>} each signal group, true while it is on */
        const signals = {};
        for (let i = 0; i < puzzle.groups.length; i++) signals[puzzle.groups[i]] = puzzle.signals[i] === 1;
        state.pz = {
          signals,
          solved: puzzle.solved,
          player: [puzzle.player.x, puzzle.player.y],
          blocks: objectsOf('block').map(function (record) {
            return { x: record.x, y: record.y, gone: record.gone };
          }),
          mirrors: objectsOf('mirror').map(function (record) {
            return { x: record.x, y: record.y, orient: record.orientation };
          }),
          runes: objectsOf('rune').map(function (record) {
            return { x: record.x, y: record.y, lit: record.lit };
          }),
          switches: objectsOf('switch').map(function (record) {
            return { x: record.x, y: record.y, on: record.on };
          }),
          braziers: objectsOf('brazier').map(function (record) {
            return { x: record.x, y: record.y, lit: record.lit };
          }),
          gates: gates.concat(objectsOf('door')).map(function (record) {
            return { x: record.x, y: record.y, open: record.open };
          }),
          beams: puzzle.beams.length,
        };
      }
    },
    /**
     * Runs after every manual step: records a position that is not finite (and puts such an enemy back at its home),
     * then takes the golden trace's checkpoint if one is due.
     */
    afterStep() {
      const hero = Hero.e;
      if (State.active && hero && !(Number.isFinite(hero.x) && Number.isFinite(hero.y))) {
        Log.push('nan', 'the hero position is not finite');
      }
      const enemies = Entities.enemies;
      for (let i = 0; i < enemies.length; i++) {
        if (!(Number.isFinite(enemies[i].x) && Number.isFinite(enemies[i].y))) {
          Log.push('nan', 'entity "' + enemies[i].kind + '" position is not finite');
          enemies[i].x = enemies[i].homeX;
          enemies[i].y = enemies[i].homeY;
        }
      }
      if (trace.every > 0 && Clock.frame % trace.every === 0) trace.list.push(checkpoint(''));
    },
    /**
     * Adds the game's counts to LF.timings().
     * @param {import('../core/debug.js').DebugTimings} timings the timings object being built
     */
    timings(timings) {
      timings.particles = Particles.count;
      timings.entities = Entities.enemies.length + (Hero.e ? 1 : 0);
      timings.projectiles = Projectiles.count;
      timings.lights = Lights.count;
      timings.spritePixels = Sprites.pixels;
    },
    /**
     * Converts a world point to view pixels, for LF.input.aimAt.
     * @param {number} worldX world x
     * @param {number} worldY world y
     * @returns {{ x: number, y: number }} a reused object
     */
    worldToView(worldX, worldY) {
      return Camera.worldToView(worldX, worldY, view);
    },
  };
}
