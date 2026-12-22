// Object runtime. ARCHITECTURE 3.16. Builds the instances of a room, runs zones and the interact
// focus, and holds the kernel's plain fallbacks: a type with no registered definition still works and is
// drawn as a plain shape, so a build without the `objects` content set can be walked and solved.
import { TILE } from '../core/const.js';
import { Registry } from '../core/registry.js';
import { Log, messageOf } from '../core/errors.js';
import { Cue } from '../core/cue.js';
import { Events } from '../core/events.js';
import { translate } from '../core/strings.js';
import { TUNING } from '../game/stats.js';
import { Game, State } from '../game/state.js';
import { Flags } from '../game/flags.js';
import { Progress } from '../game/progress.js';
import { Entities } from '../game/entities.js';
import { TAU } from '../core/mathx.js';

/** @typedef {import('./room.js').Room} Room */
/** @typedef {import('./puzzle-core.js').PuzzleRecord} PuzzleRecord */
/** @typedef {import('./puzzle-core.js').ObjectSpec} ObjectSpec */
/** @typedef {import('../game/projectiles.js').Projectile} Projectile */
/** @typedef {import('./puzzle-core.js').PuzzleEvent} PuzzleEvent */
/**
 * @template [D=unknown]
 * @template {PuzzleRecord} [R=PuzzleRecord]
 * @typedef {(ctx: CanvasRenderingContext2D, worldObject: WorldObject<D, R>, alpha: number) => void} ObjectDraw
 */
/**
 * A world object type's behavior and drawing (ARCHITECTURE 3.16), as defineObject registers it. Every hook is
 * optional. D is the type of the objects' data; R is the kind of puzzle-core record its objects hold, for a type that
 * has one (createState makes each type's record of one kind).
 * @template [D=unknown]
 * @template {PuzzleRecord} [R=PuzzleRecord]
 * @typedef {object} ObjectDefinition
 * @property {boolean} [zone] true for an area object: it gets onEnter and onLeave
 * @property {boolean} [plain] true for the kernel's plain fallbacks
 * @property {(worldObject: WorldObject<D, R>, room: Room) => void} [init] once, when the room is built
 * @property {(worldObject: WorldObject<D, R>, room: Room, dt: number) => void} [update] every play step
 * @property {ObjectDraw<D, R>} [draw] the sorted layer
 * @property {ObjectDraw<D, R>} [drawDecal] the floor layer
 * @property {ObjectDraw<D, R>} [drawGlow] the glow layer
 * @property {ObjectDraw<D, R>} [drawOver] the layer over everything
 * @property {(worldObject: WorldObject<D, R>, room: Room) => string | null} [prompt] the interact prompt's string key,
 *   or null
 * @property {(worldObject: WorldObject<D, R>, room: Room) => void} [interact] E was pressed and this object is the
 *   focus
 * @property {(worldObject: WorldObject<D, R>, room: Room, projectile: Projectile) => string | void} [onShot] 'stop',
 *   'pass' or 'reflect'
 * @property {(worldObject: WorldObject<D, R>, room: Room, group: string, on: boolean) => void} [onSignal] a group it
 *   listens to changed
 * @property {(worldObject: WorldObject<D, R>, room: Room, event: PuzzleEvent) => void} [onPuzzle] a puzzle-core event
 *   for its record
 * @property {(worldObject: WorldObject<D, R>, room: Room) => void} [onEnter] a zone: the hero's center came in
 * @property {(worldObject: WorldObject<D, R>, room: Room) => void} [onLeave] a zone: the hero's center went out
 * @property {(worldObject: WorldObject<D, R>, room: Room, name: string) => void} [onRoomEvent] 'cleared', 'solved',
 *   'reset', 'sealed' or 'unsealed'
 */
/** @typedef {Exclude<keyof ObjectDefinition, 'zone' | 'plain'>} ObjectHook the name of an ObjectDefinition hook */
/**
 * A world object instance (ARCHITECTURE 3.16), as Objects.build makes it. D is the type of its data; R is the kind of
 * its puzzle-core record.
 * @template [D=unknown]
 * @template {PuzzleRecord} [R=PuzzleRecord]
 * @typedef {object} WorldObject
 * @property {string} type the type id
 * @property {ObjectDefinition} def its type's definition, or a plain fallback
 * @property {Room} room the room it stands in
 * @property {number} tileX tile x
 * @property {number} tileY tile y
 * @property {number} width width in tiles
 * @property {number} height height in tiles
 * @property {number} x center x, px
 * @property {number} y center y, px
 * @property {Readonly<ObjectSpec>} params its params from the room data, frozen
 * @property {string} key its persistence key
 * @property {R | null} record its puzzle-core record, or null
 * @property {string} state free for the definition: a state name
 * @property {number} elapsed seconds since the room was built
 * @property {D} data free for the definition
 * @property {number} shadow shadow radius
 * @property {number} [shadowY] the shadow's drop below the center, px; the renderer's default when left out
 * @property {{ r: number, color?: string, i?: number, flicker?: number } | null} light the light it carries
 * @property {number} sortBias added to y when the layer is sorted
 * @property {boolean} hidden true: not drawn
 * @property {number} cullR drawn while this close to the view, px
 * @property {boolean} zone true for an area object
 * @property {boolean} inside a zone: true while the hero's center is inside
 * @property {number} rx x drawn this frame
 * @property {number} ry y drawn this frame
 * @property {null} tween always null: a block's slide is kept in room.tweens
 * @property {string} kind the type id again, for the renderer's log
 */

/** @type {Record<string, number>} */
const MARKERS = { enemy: 1, boss: 1 };
/** @type {Record<string, number>} */
const ZONES = { exit: 1, trigger: 1, waves: 1, hazard: 1 };
/** @type {Record<string, string>} */
const COLOR = {
  block: '#8d8676',
  plate: '#6f6a58',
  switch: '#b9a15a',
  brazier: '#7a4a2a',
  bramble: '#3f6b35',
  emitter: '#5d7fa8',
  mirror: '#b8d4e6',
  receptor: '#6a5d8a',
  rune: '#4a6f7a',
  gate: '#55504a',
  door: '#6b4f33',
  reset: '#7a6aa8',
  chest: '#a8782e',
  pot: '#9a6a4a',
  node: '#6f8a8a',
  npc: '#c9b58a',
  tablet: '#8a8f99',
  sign: '#8a6a3a',
  waystone: '#9fd0c0',
  torch: '#d98a3a',
  moth: '#f4e7a0',
  hazard: '#a84a3a',
};

/**
 * Set by the play scene: the things an object may ask of the game (exit, reset, save). Null until set.
 * @type {{ exit: ((to: string, spawn: string) => void) | null, reset: (() => void) | null,
 *   save: ((kind: 'auto' | 'manual' | 'waystone') => void) | null }}
 */
export const Hooks = { exit: null, reset: null, save: null };

/**
 * A rest at a Waystone, the one path for it: the kernel's plain Waystone below and the drawn one in
 * src/world/objects/waystone.js both call it. Full health, the room marked for fast travel and made the respawn point,
 * `waystone:use` on the bus, then the save of kind 'waystone'. Sound, effects and screens are the caller's.
 * @param {Room} room the room the Waystone stands in
 * @returns {void}
 */
export function restAt(room) {
  Progress.heal('full');
  Game.waystones.add(room.id);
  Game.respawn.room = room.id;
  Game.respawn.spawn = room.entry.spawn;
  State.touch();
  Events.emit('waystone:use', { roomId: room.id });
  if (Hooks.save) Hooks.save('waystone');
}

/**
 * A filled square on an object's tile.
 * @param {CanvasRenderingContext2D} ctx the drawing context
 * @param {WorldObject} worldObject the object
 * @param {number} pad px left free inside the tile's edge
 * @param {string} color the color
 */
function rect(ctx, worldObject, pad, color) {
  ctx.fillStyle = color;
  ctx.fillRect(worldObject.x - TILE / 2 + pad, worldObject.y - TILE / 2 + pad, TILE - pad * 2, TILE - pad * 2);
}
// The plain view of any type. A content set replaces it by registering the type with defineObject.
/** @type {ObjectDefinition} */
const PLAIN = {
  plain: true,
  drawDecal(ctx, worldObject) {
    const record = worldObject.record,
      type = worldObject.type;
    if (type === 'plate') {
      rect(ctx, worldObject, 6, record && 'on' in record && record.on ? '#d8c46a' : COLOR.plate);
    } else if (type === 'rune') {
      rect(ctx, worldObject, 8, record && 'lit' in record && record.lit ? '#8fe0f0' : COLOR.rune);
    } else if (type === 'reset') {
      ctx.strokeStyle = COLOR.reset;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(worldObject.x, worldObject.y, 12, 0, TAU);
      ctx.stroke();
    } else if (type === 'hazard') {
      rect(ctx, worldObject, 4, 'rgba(168,74,58,0.5)');
    }
  },
  draw(ctx, worldObject) {
    const record = worldObject.record,
      type = worldObject.type;
    if (ZONES[type] || type === 'plate' || type === 'rune' || type === 'reset') return;
    if (
      record &&
      (('gone' in record && record.gone) || ('open' in record && record.open) || ('burned' in record && record.burned))
    ) {
      return;
    }
    let color = COLOR[type] || '#b05ac0';
    if (
      record &&
      ((type === 'switch' && 'on' in record && record.on) ||
        (type === 'brazier' && 'lit' in record && record.lit) ||
        (type === 'receptor' && 'on' in record && record.on) ||
        (type === 'emitter' && 'on' in record && record.on))
    ) {
      color = '#ffcf6a';
    }
    if (type === 'chest' && worldObject.state === 'open') color = '#5f4a2a';
    rect(ctx, worldObject, type === 'block' ? 2 : type === 'gate' || type === 'door' ? 0 : 7, color);
    if (type === 'mirror' && record) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const slant = 'orientation' in record && record.orientation === '/' ? 1 : -1;
      ctx.moveTo(worldObject.x - 12, worldObject.y + 12 * slant);
      ctx.lineTo(worldObject.x + 12, worldObject.y - 12 * slant);
      ctx.stroke();
    }
  },
  drawGlow(ctx, worldObject) {
    if (worldObject.type !== 'emitter' || !worldObject.room || !worldObject.record) return;
    const beams = worldObject.room.puzzle.beams; // segments: { emitter, x0, y0, x1, y1 } (puzzle-core)
    ctx.strokeStyle = '#9fe8ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i < beams.length; i++) {
      const segment = beams[i];
      if (segment && typeof segment === 'object' && segment.emitter === worldObject.record.index) {
        ctx.moveTo((segment.x0 + 0.5) * TILE, (segment.y0 + 0.5) * TILE);
        ctx.lineTo((segment.x1 + 0.5) * TILE, (segment.y1 + 0.5) * TILE);
      }
    }
    ctx.stroke();
  },
  prompt(worldObject) {
    const type = worldObject.type,
      record = worldObject.record;
    if (type === 'mirror') return record && !('fixed' in record && record.fixed) ? 'sys.prompt.turn' : null;
    if (type === 'reset') return 'sys.prompt.reset'; // offered in solved rooms too (DESIGN 6.3)
    if (type === 'door') {
      return record && 'lock' in record && !record.open && record.lock === 'key' ? 'sys.prompt.unlock' : null;
    }
    if (type === 'chest') return worldObject.state === 'open' ? null : 'sys.prompt.open';
    if (type === 'waystone') return 'sys.prompt.rest';
    if (type === 'sign' || type === 'tablet') return 'sys.prompt.read';
    return null;
  },
  interact(worldObject, room) {
    const type = worldObject.type;
    if (type === 'mirror') room.act({ type: 'flip', x: worldObject.tileX, y: worldObject.tileY });
    else if (type === 'reset') {
      if (Hooks.reset) Hooks.reset();
    } else if (type === 'door') {
      if (Progress.useKey(room.region)) {
        Cue.sfx('key_use', worldObject.x, worldObject.y);
        room.act({ type: 'ext', key: 'key:' + worldObject.key, on: true });
      } else Cue.sfx('door_locked', worldObject.x, worldObject.y);
    } else if (type === 'chest') {
      worldObject.state = 'open';
      room.save(worldObject);
      Progress.grantLoot(worldObject.params.loot, worldObject.x, worldObject.y - 20);
      Cue.sfx('chest_open', worldObject.x, worldObject.y);
    } else if (type === 'waystone') {
      Cue.sfx('waystone', worldObject.x, worldObject.y);
      restAt(room);
    } else if (type === 'sign' || type === 'tablet') {
      if (typeof worldObject.params.text === 'string') Cue.toast(room.text(worldObject, 'text'), 'info');
    }
  },
  init(worldObject, room) {
    if (worldObject.type === 'chest' && room.saved(worldObject)) worldObject.state = 'open';
    if (worldObject.type === 'torch') worldObject.light = { r: 130, color: '#ffb060', i: 0.9, flicker: 0.2 };
  },
};
// Kernel defaults that are more than a view.
/** @type {ObjectDefinition} */
const WAVES = {
  plain: true,
  zone: true,
  init(worldObject, room) {
    if (room.saved(worldObject)) worldObject.state = 'done';
  },
  onEnter(worldObject, room) {
    if (worldObject.state !== '') return;
    worldObject.state = 'running';
    room.runWaves(worldObject.params.waves || [], {
      lock: worldObject.params.lock !== false,
      group: worldObject.params.group,
      onDone() {
        worldObject.state = 'done';
        room.save(worldObject);
      },
    });
  },
};
/** @type {ObjectDefinition} */
const EXIT = { plain: true, zone: true };
/** @type {ObjectDefinition} */
const NONE = { plain: true };

/**
 * A type's definition: the registered one, or the kernel's plain fallback.
 * @param {string} type the type id
 * @returns {ObjectDefinition} the definition
 */
function definitionOf(type) {
  const definition = Registry.get('object', type);
  if (definition) return definition;
  if (MARKERS[type]) return NONE;
  Log.missing('object', type);
  return type === 'waves' ? WAVES : type === 'exit' ? EXIT : PLAIN;
}
/**
 * Calls one hook of an object's definition, if it has it, as worldObject.def[name](worldObject, worldObject.room,
 * first, second). A hook that throws is logged, not passed on.
 * @param {WorldObject} worldObject the object instance
 * @param {ObjectHook} name hook name, e.g. 'init' or 'interact'
 * @param {unknown} [first] first extra argument
 * @param {unknown} [second] second extra argument
 * @returns {unknown} what the hook returned, or undefined
 */
function call(worldObject, name, first, second) {
  /** @type {Record<string, unknown>} the hooks by name: each takes the arguments its name says */
  const hooks = worldObject.def;
  const hook = hooks[name];
  if (!hook) return undefined;
  try {
    if (typeof hook !== 'function') throw new TypeError(name + ' is not a function');
    return hook.call(worldObject.def, worldObject, worldObject.room, first, second);
  } catch (error) {
    Log.error(name + ' of object "' + worldObject.type + '" failed: ' + messageOf(error), error);
    return undefined;
  }
}

/**
 * The object runtime (ARCHITECTURE 3.16): builds a room's instances, runs zones and the interact focus.
 */
export const Objects = {
  /** @type {WorldObject | null} the object E would use now, or null */
  focus: null,
  /** @type {string | null} its prompt string key */
  promptKey: null,
  /** Calls one hook of an object's definition (see call above). */
  call,
  /**
   * Builds the object instances of a room.
   * @param {Room} room the live room
   * @param {ObjectSpec[]} src the merged object list of Puzzle.parseRoom
   * @param {(key: string, type: string) => PuzzleRecord | null} recordOf the puzzle-core record for an object key, or
   *   null
   * @returns {WorldObject[]} the instances, in the order of src
   */
  build(room, src, recordOf) {
    /** @type {WorldObject[]} */
    const out = [];
    for (let k = 0; k < src.length; k++) {
      const spec = src[k],
        type = spec.type;
      const zone = type === 'waves' && Array.isArray(spec.trigger) ? spec.trigger : null;
      const tileX = zone ? zone[0] : (spec.x ?? 0) | 0,
        tileY = zone ? zone[1] : (spec.y ?? 0) | 0;
      const width = zone ? zone[2] : spec.w !== undefined && spec.w > 0 ? spec.w : 1,
        height = zone ? zone[3] : spec.h !== undefined && spec.h > 0 ? spec.h : 1;
      const key =
        typeof spec.id === 'string' && spec.id.length > 0
          ? room.id + '.' + spec.id
          : room.id + '.' + type + '.' + ((spec.x ?? 0) | 0) + '.' + ((spec.y ?? 0) | 0);
      const definition = definitionOf(type);
      /** @type {WorldObject} */
      const worldObject = {
        type,
        def: definition,
        room,
        tileX,
        tileY,
        width,
        height,
        x: (tileX + width / 2) * TILE,
        y: (tileY + height / 2) * TILE,
        params: Object.freeze(spec),
        key,
        record: recordOf(key, type),
        state: '',
        elapsed: 0,
        data: null,
        shadow: 0,
        light: null,
        sortBias: 0,
        hidden: false,
        cullR: Math.max(width, height) * TILE,
        zone: definition.zone === true || !!ZONES[type],
        inside: false,
        rx: 0,
        ry: 0,
        tween: null,
        kind: type,
      };
      out.push(worldObject);
    }
    return out;
  },
  /**
   * Calls every object's init hook.
   * @param {Room} room the live room
   */
  init(room) {
    for (let i = 0; i < room.objects.length; i++) call(room.objects[i], 'init');
  },
  /**
   * Kernel: every play step. Zones (onEnter, onLeave, exits), object updates, then the interact focus.
   * @param {Room} room the live room
   * @param {number} dt seconds
   */
  update(room, dt) {
    const objects = room.objects,
      hero = Entities.hero;
    /** @type {WorldObject | null} */
    let best = null;
    /** @type {string | null} */
    let bestKey = null;
    let bestDistance = TUNING.interactRadius * TUNING.interactRadius;
    for (let i = 0; i < objects.length; i++) {
      const worldObject = objects[i];
      worldObject.elapsed += dt;
      // Zones first, so that update() sees this step's worldObject.inside (a trigger with `when` reads it every step).
      if (worldObject.zone) {
        const inside =
          !!hero &&
          !hero.dead &&
          hero.x >= worldObject.tileX * TILE &&
          hero.x < (worldObject.tileX + worldObject.width) * TILE &&
          hero.y >= worldObject.tileY * TILE &&
          hero.y < (worldObject.tileY + worldObject.height) * TILE;
        if (inside !== worldObject.inside) {
          worldObject.inside = inside;
          call(worldObject, inside ? 'onEnter' : 'onLeave');
          if (inside && worldObject.type === 'exit') Objects.useExit(worldObject, room);
        }
      }
      if (worldObject.def.update) call(worldObject, 'update', dt);
      if (!hero || hero.dead || worldObject.zone) continue;
      if (worldObject.def.prompt) {
        const dx = worldObject.x - hero.x,
          dy = worldObject.y - hero.y,
          distanceSquared = dx * dx + dy * dy;
        if (distanceSquared < bestDistance) {
          const key = call(worldObject, 'prompt');
          if (typeof key === 'string' && key) {
            bestDistance = distanceSquared;
            best = worldObject;
            bestKey = key;
          }
        }
      }
    }
    Objects.focus = best;
    Objects.promptKey = bestKey;
  },
  /**
   * Uses the focused object (the E key), if it belongs to this room.
   * @param {Room} room the live room
   * @returns {boolean} true when an object was used
   */
  interact(room) {
    if (Objects.focus && Objects.focus.room === room) {
      call(Objects.focus, 'interact');
      return true;
    }
    return false;
  },
  /**
   * The exit rule is the kernel's, whoever draws the exit: sealed rooms hold, `requires` shows its line.
   * @param {WorldObject} worldObject the exit
   * @param {Room} room the live room
   * @returns {boolean} true when the exit was taken
   */
  useExit(worldObject, room) {
    if (room.sealed) return false;
    const params = worldObject.params;
    if (typeof params.requires === 'string' && params.requires.length > 0 && !Flags.get(params.requires)) {
      Cue.toast(
        typeof params.requiresText === 'string' ? room.text(worldObject, 'requiresText') : translate('sys.exit.locked'),
        'info',
      );
      return false;
    }
    // An exit always names its room in a valid room (validate-rooms checks every exit's `to`).
    if (Hooks.exit && params.to !== undefined) {
      Hooks.exit(params.to, typeof params.spawn === 'string' ? params.spawn : 'default');
    }
    return true;
  },
  /**
   * Forgets the focus and its prompt.
   */
  clear() {
    Objects.focus = null;
    Objects.promptKey = null;
  },
};
