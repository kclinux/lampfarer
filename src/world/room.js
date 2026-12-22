// The live room. ARCHITECTURE 3.15. Built from room data on every entry. All puzzle state is
// in puzzle-core; room.act is the only way to change it. This file adds what the running game needs
// around it: object instances, delayed events, the hero's tile, enemies, waves, seals, hints.
import { TILE, regionOfRoom } from '../core/const.js';
import { Events } from '../core/events.js';
import { Log, messageOf } from '../core/errors.js';
import { Cue } from '../core/cue.js';
import { Strings } from '../core/strings.js';
import { TileCache } from '../gfx/tilecache.js';
import * as Puzzle from './puzzle-core.js';
import { Collide } from './collide.js';
import { Pathfinding } from './nav.js';
import { Objects } from './objects.js';
import { TUNING } from '../game/stats.js';
import { Game, State } from '../game/state.js';
import { Flags } from '../game/flags.js';
import { Entities } from '../game/entities.js';

/** @typedef {import('./objects.js').WorldObject} WorldObject */
/** @typedef {import('./puzzle-core.js').PuzzleEvent} PuzzleEvent */
/** @typedef {import('./puzzle-core.js').PuzzleRecord} PuzzleRecord */
/** @typedef {import('./puzzle-core.js').ObjectSpec} ObjectSpec */
/** @typedef {import('../game/entities.js').Entity} Entity */
/**
 * An action for Room.act. douse puts out every lit brazier of the group and touches nothing else.
 * @typedef {{ type: 'push', x: number, y: number, dir: string } | { type: 'flip', x: number, y: number }
 *   | { type: 'reset' } | { type: 'shot', x: number, y: number, dir: string, kindle?: boolean, prism?: boolean }
 *   | { type: 'ext', key: string, on: boolean } | { type: 'douse', group: string }} RoomAction
 */
/**
 * A pushed block's slide, drawn while the puzzle state already has it at its new tile.
 * @typedef {{ object: WorldObject, x0: number, y0: number, x1: number, y1: number, elapsed: number, duration: number, from: number,
 *   held: boolean }} Tween
 */
/**
 * A wave run of runWaves.
 * @typedef {{ id: number, waves: { kind: string, x: number, y: number, elite?: boolean }[][], waveIndex: number, gap: number,
 *   lock: boolean, group: string | null, onDone: (() => void) | null }} WaveRun
 */

/** @type {Record<string, number>} the events that change what is solid */
const SOLID_EVENTS = { block_move: 1, block_sink: 1, block_fall: 1, tile: 1, gate: 1, door: 1, bramble: 1, reset: 1 };
const roomEvent = { roomId: '' };
/** @type {Record<string, string[]>} the plain views' sounds by event: on, off */
const SFX = {
  plate: ['plate_down', 'plate_up'],
  switch: ['switch_on', 'switch_off'],
  brazier: ['brazier_light', 'brazier_out'],
  receptor: ['receptor_on', 'receptor_off'],
  rune: ['rune_on', 'rune_off'],
  gate: ['gate_open', 'gate_close'],
  door: ['door_open', 'gate_close'],
  emitter: ['beam_on', 'beam_off'],
};
let waveIds = 1;

/**
 * The live room (ARCHITECTURE 3.15), built from room data on every entry. All puzzle state is in puzzle-core and
 * room.act is the only way to change it.
 */
export class Room {
  /**
   * Builds the room: its puzzle state, its object instances and its enemy groups.
   * @param {import('./puzzle-core.js').RoomDefinition} definition the room definition
   * @param {{ spawn?: string }} [options] spawn: the spawn the hero enters by (default 'default')
   */
  constructor(definition, options) {
    const settings = options || {};
    this.id = definition.id;
    this.definition = definition;
    this.region = definition.region || regionOfRoom(definition.id) || 'hearthglade';
    this.width = definition.w;
    this.height = definition.h;
    const properties = definition.props || {};
    this.properties = Object.freeze({
      dark: typeof properties.dark === 'number' ? properties.dark : 0,
      music: properties.music || this.region,
      ambience: properties.ambience || 'none',
      weather: properties.weather || 'none',
    });
    this.first = !Flags.get('visited.' + this.id);
    this.visit = 0; // set by the play scene: entries of this room in this session
    this.sealed = false;
    this.cleared = false;
    this.version = 0;
    this.time = 0;
    /** @type {{ result: string, dir: string | null }} what the last hero shot on a puzzle piece did */
    this.shotResult = { result: 'pass', dir: null };
    /** @type {{ at: number, event: PuzzleEvent }[]} delayed puzzle events */
    this.queue = [];
    /** @type {WaveRun[]} */
    this.waves = [];
    /** @type {Tween[]} */
    this.tweens = [];
    this.pushKey = -1;
    this.pushTimer = 0;
    this.spawned = 0;
    /** @type {Record<string, { count: number, done: boolean }>} enemy groups by name: enemies placed, and defeated */
    this.groups = Object.create(null);
    /** @type {Record<string, WorldObject[]>} the byType cache */
    this.types = Object.create(null);

    // saved object flags of this room, as the plain object createState reads
    /** @type {Record<string, boolean>} */
    const flags = {};
    const prefix = this.id + '.';
    for (const flag of Game.flags) if (flag.startsWith(prefix)) flags[flag] = true;
    const roomRecord = Game.rooms.get(this.id);
    const stillCleared = !!roomRecord && roomRecord.c === Game.hubVisits + 1;
    const parsed = Puzzle.parseRoom(definition);
    for (let i = 0; i < parsed.errors.length && i < 5; i++) Log.error('room "' + this.id + '": ' + parsed.errors[i]);
    /** @type {Record<string, boolean>} */
    const externalFlags = {};
    for (let i = 0; i < parsed.objects.length; i++) {
      const spec = parsed.objects[i];
      if (spec.type === 'door' && typeof spec.lock === 'string' && spec.lock.startsWith('flag:')) {
        externalFlags[spec.lock] = Flags.get(spec.lock.slice(5));
      }
      if (spec.type === 'waves' && typeof spec.group === 'string') {
        externalFlags['enemies:' + spec.group] = flags[Room.keyOf(this.id, spec)] === true;
      }
      if (spec.type === 'enemy' && typeof spec.group === 'string' && stillCleared) {
        externalFlags['enemies:' + spec.group] = true;
      }
    }
    this.puzzle = Puzzle.createState(definition, {
      spawn: settings.spawn || 'default',
      relics: Game.relics,
      flags,
      solved: Flags.get(this.id + '.solved'),
      external: externalFlags,
    });
    // createState returns no events: an entry state that did not settle is reported here (ARCHITECTURE 3.15).
    if (this.puzzle.unstable) Log.error('room "' + this.id + '": the puzzle does not settle on entry (a design error)');
    this.solved = this.puzzle.solved;
    this.extra = new Uint8Array(this.width * this.height);
    const byKey = new Map();
    for (let i = 0; i < this.puzzle.objects.length; i++) byKey.set(this.puzzle.objects[i].key, this.puzzle.objects[i]);
    this.objects = Objects.build(this, parsed.objects, function (key, type) {
      const record = byKey.get(key);
      return record && (record.type === type || record.type === 'static') ? record : null;
    });
    /** @type {(WorldObject | null)[]} the instance of each puzzle-core record */
    this.byRecord = new Array(this.puzzle.objects.length).fill(null);
    for (let i = 0; i < this.objects.length; i++) {
      const worldObject = this.objects[i];
      if (worldObject.record) this.byRecord[worldObject.record.index] = worldObject;
    }
    const player = this.puzzle.player;
    this.entry = {
      spawn:
        typeof settings.spawn === 'string' && definition.spawns && definition.spawns[settings.spawn]
          ? settings.spawn
          : 'default',
      x: (player.x0 + 0.5) * TILE,
      y: (player.y0 + 0.5) * TILE,
    };
    this.heroTileX = player.x0;
    this.heroTileY = player.y0;
    this.placed = stillCleared
      ? []
      : parsed.objects.filter(function (spec) {
          return spec.type === 'enemy';
        });
    this.hasFoes = parsed.objects.some(function (spec) {
      return spec.type === 'enemy' || spec.type === 'waves' || spec.type === 'boss';
    });
    if (stillCleared || !this.hasFoes) {
      this.cleared = true;
      Puzzle.setExternal(this.puzzle, 'enemies', true);
    }
  }
  /**
   * The persistence key of an object (ARCHITECTURE 3.14): roomId.id, or roomId.type.x.y when it has no id.
   * @param {string} roomId room id
   * @param {ObjectSpec} spec the object's data: id, or type, x and y
   * @returns {string} the key
   */
  static keyOf(roomId, spec) {
    return typeof spec.id === 'string' && spec.id.length > 0
      ? roomId + '.' + spec.id
      : roomId + '.' + spec.type + '.' + ((spec.x ?? 0) | 0) + '.' + ((spec.y ?? 0) | 0);
  }

  /**
   * Kernel: after Collide.setRoom(this). Object init and placed enemies.
   */
  start() {
    Objects.init(this);
    for (let i = 0; i < this.placed.length; i++) {
      const spec = this.placed[i];
      // never in a valid room: validate-rooms checks each enemy's kind, and parseRoom its tile
      if (spec.kind === undefined || spec.x === undefined || spec.y === undefined) continue;
      const enemy = this.spawnEnemy(spec.kind, spec.x, spec.y, {
        elite: spec.elite === true,
        group: spec.group,
        warn: false,
        asleep: true,
      });
      if (typeof spec.group === 'string') {
        const group = this.groups[spec.group] || (this.groups[spec.group] = { count: 0, done: false });
        if (enemy) group.count++;
      }
    }
    for (const name in this.groups) if (this.groups[name].count === 0) this.groupDone(name);
    // Every placed enemy failed to spawn (its definition is not in this build): the room counts as cleared.
    if (
      !this.cleared &&
      this.spawned === 0 &&
      !this.objects.some(function (worldObject) {
        return worldObject.type === 'waves' || worldObject.type === 'boss';
      })
    ) {
      this.setCleared(false);
    }
  }

  /**
   * The tile id at a tile; void outside the room.
   * @param {number} tileX tile column
   * @param {number} tileY tile row
   * @returns {number} tile id
   */
  tileAt(tileX, tileY) {
    return tileX < 0 || tileY < 0 || tileX >= this.width || tileY >= this.height
      ? Puzzle.Tile.VOID
      : this.puzzle.tiles[tileY * this.width + tileX];
  }
  /**
   * The solid object on that tile, or null.
   * @param {number} tileX tile column
   * @param {number} tileY tile row
   * @returns {WorldObject | null} the object instance
   */
  objectAt(tileX, tileY) {
    if (tileX < 0 || tileY < 0 || tileX >= this.width || tileY >= this.height) return null;
    const solid = this.puzzle.solidAt[tileY * this.width + tileX];
    return solid >= 0 ? this.byRecord[solid] : null;
  }
  /**
   * The room's objects of one type, cached.
   * @param {string} type object type
   * @returns {WorldObject[]} the instances
   */
  byType(type) {
    let list = this.types[type];
    if (!list) {
      list = this.objects.filter(function (worldObject) {
        return worldObject.type === type;
      });
      this.types[type] = list;
    }
    return list;
  }
  /**
   * True if the point lies in an exit zone of this room, open or not. Hero.update asks it so that a knockback never
   * carries the hero through a door (ARCHITECTURE 3.12, "A knockback never carries the hero out of a room").
   * @param {number} x world x
   * @param {number} y world y
   * @returns {boolean} true inside an exit zone
   */
  inExit(x, y) {
    const list = this.byType('exit');
    for (let i = 0; i < list.length; i++) {
      const exit = list[i];
      if (
        x >= exit.tileX * TILE &&
        x < (exit.tileX + exit.width) * TILE &&
        y >= exit.tileY * TILE &&
        y < (exit.tileY + exit.height) * TILE
      ) {
        return true;
      }
    }
    return false;
  }
  /**
   * The object with that id in this room.
   * @param {string} id the object's id param
   * @returns {WorldObject | null} the instance, or null
   */
  find(id) {
    const key = this.id + '.' + id;
    for (let i = 0; i < this.objects.length; i++) if (this.objects[i].key === key) return this.objects[i];
    return null;
  }
  /**
   * Whether a group's signal is ON.
   * @param {string} group group name
   * @returns {boolean} true when ON
   */
  signal(group) {
    return Puzzle.signal(this.puzzle, group);
  }

  /**
   * The ONLY way to change puzzle state. Actions: {type:'push', x, y, dir} {type:'flip', x, y} {type:'reset'}
   * {type:'shot', x, y, dir, kindle, prism} {type:'ext', key, on} {type:'douse', group} (every lit brazier of the group
   * goes out, nothing else is touched).
   * @param {RoomAction} action the action
   * @returns {PuzzleEvent[]} the puzzle-core events, already dispatched
   */
  act(action) {
    /** @type {PuzzleEvent[]} */
    let events = [];
    const puzzle = this.puzzle,
      type = action.type; // read before the checks narrow a, for the message about an unknown action
    if (action.type === 'push') {
      const enemies = Entities.enemies;
      events = Puzzle.tryPush(puzzle, action.x, action.y, action.dir, function (x, y) {
        for (let i = 0; i < enemies.length; i++) {
          const entity = enemies[i];
          if (!entity.dead && Math.floor(entity.x / TILE) === x && Math.floor(entity.y / TILE) === y) return true;
        }
        return false;
      });
    } else if (action.type === 'flip') events = Puzzle.flipMirror(puzzle, action.x, action.y);
    else if (action.type === 'reset') {
      events = Puzzle.reset(puzzle);
      if (events.length > 0) {
        this.queue.length = 0;
        this.heroTileX = puzzle.player.x;
        this.heroTileY = puzzle.player.y;
      }
    } else if (action.type === 'shot') {
      const hit = Puzzle.shotHit(puzzle, action.x, action.y, action);
      this.shotResult.result = hit.result;
      this.shotResult.dir = hit.dir;
      events = hit.events;
    } else if (action.type === 'ext') events = Puzzle.setExternal(puzzle, action.key, action.on === true);
    else if (action.type === 'douse') events = Puzzle.douseGroup(puzzle, action.group);
    else Log.error('room.act: unknown action "' + String(type) + '"');
    this.dispatch(events);
    return events;
  }
  /**
   * A tile changes while the room runs (a floor breaks, lava creeps in). Collision, paths (room.version), the tile
   * cache, the tile lights and the puzzle state all follow. Never saved: a reset or a fresh entry gives the room its
   * own layout back (ARCHITECTURE 5.3). What stands on the tile is the caller's affair.
   * @param {number} tileX tile column
   * @param {number} tileY tile row
   * @param {number} tile a Puzzle.Tile number
   * @returns {boolean} true when the tile changed
   */
  setTile(tileX, tileY, tile) {
    const events = Puzzle.setTileAt(this.puzzle, tileX, tileY, tile);
    if (events.length === 0) return false;
    this.dispatch(events);
    return true;
  }
  /**
   * Delivers puzzle events. Events with a delay are held back by that long, so a gate opens when the block arrives.
   * @param {PuzzleEvent[]} events the events
   */
  dispatch(events) {
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (SOLID_EVENTS[event.type]) {
        this.version++;
        if (event.type === 'block_move') this.blockMoved(event);
      }
      if (event.delay > 0) this.queue.push({ at: this.time + event.delay, event });
      else this.deliver(event);
    }
  }
  /**
   * Starts the slide of a pushed block. The tile it leaves stays solid while it is still drawn on it.
   * @param {Extract<PuzzleEvent, { type: 'block_move' }>} event the block_move event
   */
  blockMoved(event) {
    const worldObject = this.byRecord[event.index];
    if (!worldObject) return;
    const from = event.fromY * this.width + event.fromX;
    this.extra[from]++; // the tile it is still drawn on stays solid
    worldObject.tileX = event.x;
    worldObject.tileY = event.y;
    this.tweens.push({
      object: worldObject,
      x0: worldObject.x,
      y0: worldObject.y,
      x1: (event.x + 0.5) * TILE,
      y1: (event.y + 0.5) * TILE,
      elapsed: 0,
      duration: 0.25 + ((event.distance - 1) * 40) / 300,
      from,
      held: true,
    });
  }
  /**
   * Delivers one puzzle event: caches, flags, sounds for the plain views, the pz:<type> event and the object's onPuzzle
   * hook.
   * @param {PuzzleEvent} event the event
   */
  deliver(event) {
    const type = event.type,
      eventObject = 'index' in event ? this.byRecord[event.index] : null;
    if (type === 'tile') {
      if (TileCache.room === this) TileCache.rebake(event.x, event.y);
      Pathfinding.invalidate();
    } else if (type === 'reset') {
      for (let i = 0; i < this.tweens.length; i++) if (this.tweens[i].held) this.extra[this.tweens[i].from]--;
      this.tweens.length = 0;
      for (let i = 0; i < this.objects.length; i++) {
        const worldObject = this.objects[i];
        if (worldObject.record && worldObject.record.type === 'block') {
          worldObject.tileX = worldObject.record.x;
          worldObject.tileY = worldObject.record.y;
          worldObject.x = (worldObject.tileX + 0.5) * TILE;
          worldObject.y = (worldObject.tileY + 0.5) * TILE;
        }
      }
      Cue.sfx('puzzle_reset');
      roomEvent.roomId = this.id;
      Events.emit('room:reset', roomEvent);
      this.roomEvent('reset');
    } else if (type === 'solved') {
      this.solved = true;
      Flags.set(this.id + '.solved');
      Cue.sfx('puzzle_solved');
      roomEvent.roomId = this.id;
      Events.emit('room:solved', roomEvent);
      this.roomEvent('solved');
    } else if (type === 'unstable') Log.error('room "' + this.id + '": the puzzle did not settle (a design error)');
    else if (type === 'signal') {
      const lock = 'group:' + event.group;
      for (let i = 0; i < this.objects.length; i++) {
        const object = this.objects[i];
        if (object.def.onSignal && (object.params.group === event.group || object.params.lock === lock)) {
          Objects.call(object, 'onSignal', event.group, event.on);
        }
      }
    } else if (
      type === 'door' &&
      event.open &&
      eventObject &&
      eventObject.record &&
      eventObject.record.type === 'door' &&
      (eventObject.record.latch || eventObject.record.lock === 'key')
    ) {
      Flags.set(eventObject.key);
    } else if (
      type === 'bramble' &&
      eventObject &&
      eventObject.record &&
      eventObject.record.type === 'bramble' &&
      eventObject.record.permanent
    ) {
      Flags.set(eventObject.key);
    }
    if (eventObject && eventObject.def.plain) {
      // the plain views have no onPuzzle: the kernel gives them their sounds
      const sounds = SFX[type];
      const lit =
        ('on' in event && event.on === true) ||
        ('lit' in event && event.lit === true) ||
        ('open' in event && event.open === true);
      if (sounds) Cue.sfx(sounds[lit ? 0 : 1], eventObject.x, eventObject.y);
      else if (type === 'block_move') Cue.sfx(event.slide ? 'block_slide' : 'block_push', eventObject.x, eventObject.y);
      else if (type === 'block_sink') Cue.sfx('block_sink', eventObject.x, eventObject.y);
      else if (type === 'block_fall') Cue.sfx('block_fall', eventObject.x, eventObject.y);
      else if (type === 'mirror') Cue.sfx('mirror_turn', eventObject.x, eventObject.y);
      else if (type === 'bramble') Cue.sfx('bramble_burn', eventObject.x, eventObject.y);
      else if (type === 'timer') Cue.sfx('timer_tick', eventObject.x, eventObject.y);
    }
    if (type === 'brazier_wrong') Cue.sfx('brazier_wrong');
    Events.emit(`pz:${type}`, event);
    if (eventObject && eventObject.def.onPuzzle) Objects.call(eventObject, 'onPuzzle', event);
    if (type === 'gate' || type === 'door' || type === 'block_move') {
      const enemies = Entities.enemies;
      for (let i = 0; i < enemies.length; i++) {
        if (!enemies[i].dead && enemies[i].move === 'walk') Collide.pushOut(enemies[i]);
      }
    }
  }
  /**
   * Calls onRoomEvent on every object that has it.
   * @param {string} name 'reset', 'solved', 'cleared', 'sealed' or 'unsealed'
   */
  roomEvent(name) {
    for (let i = 0; i < this.objects.length; i++) {
      if (this.objects[i].def.onRoomEvent) Objects.call(this.objects[i], 'onRoomEvent', name);
    }
  }

  /**
   * Kernel: ARCHITECTURE 2.5 step b. Puzzle timers, delayed events, the hero's tile, objects, zones, waves, clearing.
   * @param {number} dt seconds
   */
  update(dt) {
    this.time += dt;
    const hero = Entities.hero;
    if (hero && !hero.dead) {
      const tileX = Math.floor(hero.x / TILE),
        tileY = Math.floor(hero.y / TILE);
      if (tileX !== this.heroTileX || tileY !== this.heroTileY) {
        this.heroTileX = tileX;
        this.heroTileY = tileY;
        this.dispatch(Puzzle.movePlayer(this.puzzle, tileX, tileY));
      }
    }
    this.dispatch(Puzzle.tick(this.puzzle, dt));
    for (let i = 0; i < this.queue.length; i++) {
      const job = this.queue[i];
      if (job.at <= this.time + 1e-9) {
        this.queue.splice(i--, 1);
        this.deliver(job.event);
      }
    }
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tween = this.tweens[i];
      tween.elapsed += dt;
      const progress = Math.min(1, tween.elapsed / tween.duration);
      tween.object.x = tween.x0 + (tween.x1 - tween.x0) * progress;
      tween.object.y = tween.y0 + (tween.y1 - tween.y0) * progress;
      if (tween.held && tween.elapsed >= 0.2) {
        tween.held = false;
        this.extra[tween.from]--;
        this.version++;
      }
      if (progress >= 1) this.tweens.splice(i, 1);
    }
    Objects.update(this, dt);
    this.updateWaves(dt);
    // enemy groups and clearing
    if (this.spawned > 0) {
      const enemies = Entities.enemies;
      for (const name in this.groups) {
        const group = this.groups[name];
        if (group.done) continue;
        let alive = 0;
        for (let i = 0; i < enemies.length; i++) if (!enemies[i].dead && enemies[i].group === name) alive++;
        if (alive === 0) this.groupDone(name);
      }
      if (!this.cleared && this.waves.length === 0 && this.enemiesAlive() === 0) this.setCleared(true);
    }
  }
  /**
   * An enemy group is defeated: its `enemies:<group>` input turns on.
   * @param {string} name group name
   */
  groupDone(name) {
    const group = this.groups[name];
    if (group) group.done = true;
    this.act({ type: 'ext', key: 'enemies:' + name, on: true });
  }
  /**
   * Marks the room cleared of enemies, saves it, and turns the `enemies` input on.
   * @param {boolean} tell emit room:cleared and the room event
   */
  setCleared(tell) {
    this.cleared = true;
    State.room(this.id).c = Game.hubVisits + 1;
    State.touch();
    Flags.set(this.id + '.cleared');
    this.act({ type: 'ext', key: 'enemies', on: true });
    if (tell) {
      roomEvent.roomId = this.id;
      Events.emit('room:cleared', roomEvent);
      this.roomEvent('cleared');
    }
  }

  /**
   * Hero push timing and alignment (ARCHITECTURE 3.12). The hero code calls it each step it walks straight into
   * something.
   * @param {{ x: number, y: number, r: number }} hero the hero
   * @param {number} dirX input x
   * @param {number} dirY input y
   * @param {number} dt seconds
   * @returns {boolean} true when a push happened
   */
  pushCheck(hero, dirX, dirY, dt) {
    const horizontal = Math.abs(dirX) > Math.abs(dirY),
      magnitude = horizontal ? Math.abs(dirX) : Math.abs(dirY),
      other = horizontal ? Math.abs(dirY) : Math.abs(dirX);
    if (magnitude < 0.5 || other > magnitude * 0.6) {
      this.pushKey = -1;
      return false;
    }
    const stepX = horizontal ? (dirX > 0 ? 1 : -1) : 0,
      stepY = horizontal ? 0 : dirY > 0 ? 1 : -1;
    const blockX = Math.floor(hero.x / TILE) + stepX,
      blockY = Math.floor(hero.y / TILE) + stepY;
    const worldObject = this.objectAt(blockX, blockY);
    if (!worldObject || !worldObject.record || worldObject.record.type !== 'block' || worldObject.record.gone) {
      this.pushKey = -1;
      return false;
    }
    const cx = (blockX + 0.5) * TILE,
      cy = (blockY + 0.5) * TILE;
    const off = horizontal ? Math.abs(hero.y - cy) : Math.abs(hero.x - cx),
      gap = horizontal ? Math.abs(cx - hero.x) : Math.abs(cy - hero.y);
    if (off > TUNING.pushAlign * TILE || gap > TILE / 2 + hero.r + 3) {
      this.pushKey = -1;
      return false;
    }
    for (let i = 0; i < this.tweens.length; i++) if (this.tweens[i].object === worldObject) return false; // still sliding
    const key = (blockY * this.width + blockX) * 4 + (horizontal ? (stepX > 0 ? 1 : 3) : stepY > 0 ? 2 : 0);
    if (key !== this.pushKey) {
      this.pushKey = key;
      this.pushTimer = 0;
    }
    this.pushTimer += dt;
    if (this.pushTimer < TUNING.pushTime) return false;
    this.pushTimer = 0;
    this.pushKey = -1;
    return (
      this.act({
        type: 'push',
        x: blockX,
        y: blockY,
        dir: horizontal ? (stepX > 0 ? 'e' : 'w') : stepY > 0 ? 's' : 'n',
      }).length > 0
    );
  }
  /**
   * Windstep at any angle: the grid rule of Puzzle.blinkDest along the dominant axis.
   * @param {number} x start x
   * @param {number} y start y
   * @param {number} dx direction x
   * @param {number} dy direction y
   * @param {{ x: number, y: number }} out receives the landing point in px
   * @returns {boolean} true when there is a landing tile
   */
  blinkTarget(x, y, dx, dy, out) {
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const dest = Puzzle.blinkDest(
      this.puzzle,
      Math.floor(x / TILE),
      Math.floor(y / TILE),
      horizontal ? (dx > 0 ? 'e' : 'w') : dy > 0 ? 's' : 'n',
    );
    if (!dest) return false;
    out.x = (dest.x + 0.5) * TILE;
    out.y = (dest.y + 0.5) * TILE;
    return true;
  }
  /**
   * Spawns an enemy at a tile center and counts it.
   * @param {string} kind enemy kind
   * @param {number} tileX tile column
   * @param {number} tileY tile row
   * @param {{ elite?: boolean, warn?: boolean, group?: string, asleep?: boolean, wave?: number }} [options] warn
   *   (default true): the 0.6 s spawn-in marker
   * @returns {Entity | null} the enemy, or null when its kind is not in this build
   */
  spawnEnemy(kind, tileX, tileY, options) {
    const entity = Entities.spawn(kind, (tileX + 0.5) * TILE, (tileY + 0.5) * TILE, options);
    if (entity) {
      this.spawned++;
      entity.wave = options && options.wave ? options.wave : 0;
      if (!options || options.warn !== false) Cue.sfx('spawn_in', entity.x, entity.y);
    }
    return entity;
  }
  /**
   * Enemies alive, not counting boss parts.
   * @returns {number} the count
   */
  enemiesAlive() {
    let count = 0;
    const enemies = Entities.enemies;
    for (let i = 0; i < enemies.length; i++) if (!enemies[i].dead && !enemies[i].part) count++;
    return count;
  }
  /**
   * Closes or opens all exits (waves, bosses). The hero's own tile is never sealed.
   * @param {boolean} on true to seal
   */
  seal(on) {
    const want = on === true;
    if (want === this.sealed) return;
    this.sealed = want;
    this.version++;
    const exits = this.byType('exit');
    for (let i = 0; i < exits.length; i++) {
      const exit = exits[i];
      for (let y = exit.tileY; y < exit.tileY + exit.height; y++) {
        for (let x = exit.tileX; x < exit.tileX + exit.width; x++) {
          if (x < 0 || y < 0 || x >= this.width || y >= this.height) continue;
          if (want) {
            if (x !== this.heroTileX || y !== this.heroTileY) this.extra[y * this.width + x] |= 128;
          } else this.extra[y * this.width + x] &= 127;
        }
      }
    }
    this.roomEvent(want ? 'sealed' : 'unsealed');
  }
  /**
   * A named spawn's center in px; 'default', then tile 1,1 when it is missing.
   * @param {string} name spawn name
   * @param {{ x: number, y: number }} out receives the point
   * @returns {{ x: number, y: number }} out
   */
  spawnPoint(name, out) {
    const spawns = this.definition.spawns || {},
      spot = Array.isArray(spawns[name]) ? spawns[name] : Array.isArray(spawns.default) ? spawns.default : [1, 1];
    out.x = (spot[0] + 0.5) * TILE;
    out.y = (spot[1] + 0.5) * TILE;
    return out;
  }
  /**
   * Whether an object's saved flag is set.
   * @param {WorldObject} worldObject an object instance of this room
   * @returns {boolean} true when saved
   */
  saved(worldObject) {
    return Flags.get(worldObject.key);
  }
  /**
   * Sets an object's saved flag.
   * @param {WorldObject} worldObject an object instance of this room
   */
  save(worldObject) {
    Flags.set(worldObject.key);
  }
  /**
   * A non-puzzle object changes solidity (a pot breaks).
   * @param {WorldObject} worldObject an object instance of this room
   * @param {boolean} solid whether it now blocks its tile
   */
  setStatic(worldObject, solid) {
    this.version++;
    this.dispatch(Puzzle.setStatic(this.puzzle, worldObject.tileX, worldObject.tileY, solid === true));
  }
  /**
   * The hero's relics changed: the puzzle state follows.
   */
  relicsChanged() {
    this.version++;
    this.dispatch(Puzzle.setRelics(this.puzzle, Game.relics));
  }
  /**
   * A flag was set: turns on the room's `flag:<name>` input when the room has one.
   * @param {string} name flag name
   */
  flagSet(name) {
    const key = 'flag:' + name;
    if (Object.prototype.hasOwnProperty.call(this.puzzle.external, key)) this.act({ type: 'ext', key, on: true });
  }
  /**
   * Reveals the next hint (stored per room). After the last one it repeats the last.
   * @returns {string | null} the hint, or null when the room has none
   */
  nextHint() {
    const hints = this.definition.hints;
    if (!Array.isArray(hints) || hints.length === 0) return null;
    const roomRecord = State.room(this.id);
    if (roomRecord.h < hints.length) {
      roomRecord.h++;
      State.touch();
    }
    const index = roomRecord.h - 1;
    return Strings.resolve('room.' + this.id + '.hint.' + index, hints[index]);
  }
  /**
   * An object's text param, with translation override (ARCHITECTURE 3.20).
   * @param {WorldObject} worldObject an object instance of this room
   * @param {'text' | 'textLit' | 'requiresText' | 'toast'} field the param's name
   * @returns {string} the text
   */
  text(worldObject, field) {
    return Strings.resolve(
      'room.' + this.id + '.' + worldObject.type + '.' + worldObject.tileX + '.' + worldObject.tileY + '.' + field,
      typeof worldObject.params[field] === 'string' ? worldObject.params[field] : '',
    );
  }
  /**
   * The room's display name, translated.
   * @returns {string} the name
   */
  get name() {
    return Strings.resolve('room.' + this.id + '.name', this.definition.name || this.id);
  }

  /**
   * The wave runner of ARCHITECTURE 4.1.
   * @param {{ kind: string, x: number, y: number, elite?: boolean }[][]} waves the waves, each a list of enemies
   * @param {{ lock?: boolean, group?: string, onDone?: () => void }} [options] lock (default true) seals the exits while it runs
   * @returns {number} the run's id
   */
  runWaves(waves, options) {
    const settings = options || {};
    const run = {
      id: waveIds++,
      waves: Array.isArray(waves) ? waves : [],
      waveIndex: -1,
      gap: 0,
      lock: settings.lock !== false,
      group: settings.group || null,
      onDone: settings.onDone || null,
    };
    this.waves.push(run);
    if (run.lock) this.seal(true);
    Events.emit('waves:start', { roomId: this.id, total: run.waves.length });
    return run.id;
  }
  /**
   * Advances the wave runs: the next wave when one is down, the end when the last is.
   * @param {number} dt seconds
   */
  updateWaves(dt) {
    for (let k = this.waves.length - 1; k >= 0; k--) {
      const run = this.waves[k];
      let alive = 0;
      const enemies = Entities.enemies;
      for (let i = 0; i < enemies.length; i++) if (!enemies[i].dead && enemies[i].wave === run.id) alive++;
      if (alive > 0) continue;
      if (run.waveIndex >= 0) {
        run.gap += dt;
        if (run.gap < TUNING.waveGap && run.waveIndex + 1 < run.waves.length) continue;
      }
      run.waveIndex++;
      run.gap = 0;
      if (run.waveIndex < run.waves.length) {
        const wave = run.waves[run.waveIndex];
        this.spawned++; // a wave counts even if none of its kinds is in this build
        for (let i = 0; i < wave.length; i++) {
          this.spawnEnemy(wave[i].kind, wave[i].x, wave[i].y, { elite: wave[i].elite === true, wave: run.id });
        }
        Events.emit('waves:wave', { roomId: this.id, wave: run.waveIndex + 1, total: run.waves.length });
        continue;
      }
      this.waves.splice(k, 1);
      if (
        run.lock &&
        !this.waves.some(function (wave) {
          return wave.lock;
        })
      ) {
        this.seal(false);
      }
      if (run.group) this.act({ type: 'ext', key: 'enemies:' + run.group, on: true });
      Events.emit('waves:clear', { roomId: this.id });
      if (run.onDone) {
        try {
          run.onDone();
        } catch (error) {
          Log.error('waves onDone failed: ' + messageOf(error), error);
        }
      }
    }
  }
}
Events.on('flag:set', function (payload) {
  const room = Collide.room;
  if (room && room.flagSet) room.flagSet(payload.name);
});
