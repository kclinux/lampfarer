// Play (ARCHITECTURE 2.4, 2.5): the play scene. It owns the play modes, the room life cycle, the order of one step
// and the frame's list of things to draw. Other modules call its high-level functions; nothing sets the mode directly.
import { TILE, FIXED_STEP, START_ROOM, VIEW_WIDTH, VIEW_HEIGHT } from '../core/const.js';
import { Registry } from '../core/registry.js';
import { Events } from '../core/events.js';
import { Log, messageOf } from '../core/errors.js';
import { Input } from '../core/input.js';
import { Time } from '../core/clock.js';
import { Rng } from '../core/rng.js';
import { Scenes } from '../core/scenes.js';
import { Cue } from '../core/cue.js';
import { translate } from '../core/strings.js';
import { Renderer } from '../gfx/renderer.js';
import { Camera } from '../gfx/camera.js';
import { TileCache } from '../gfx/tilecache.js';
import { Particles } from '../gfx/particles.js';
import { Lights } from '../gfx/lights.js';
import { Post } from '../gfx/post.js';
import { Telegraph } from '../gfx/telegraph.js';
import { TextDraw } from '../gfx/text.js';
import { Palette } from '../gfx/palette.js';
import { ECONOMY } from '../world/economy.js';
import { Room } from '../world/room.js';
import { Collide } from '../world/collide.js';
import { Pathfinding } from '../world/nav.js';
import { Objects, Hooks } from '../world/objects.js';
import { TUNING } from './stats.js';
import { Game, State } from './state.js';
import { Flags } from './flags.js';
import { Quests } from './quests.js';
import { Progress } from './progress.js';
import { Entities } from './entities.js';
import { Combat } from './combat.js';
import { Projectiles } from './projectiles.js';
import { Pickups } from './pickups.js';
import { Boss } from './boss.js';
import { Ring } from './ring.js';
import { Hero } from './hero/hero.js';

const OVERLAYS = ['dialogue', 'cutscene', 'menu']; // modes that stack on top of the base mode
/** @type {Readonly<Record<string, string>>} the input context each mode reads its keys in */
const CONTEXT = {
  playing: 'game',
  transition: 'game',
  death: 'game',
  dialogue: 'dialogue',
  cutscene: 'cutscene',
  menu: 'menu',
};
const visits = new Map(); // entries per room in this session; seeds the room's random numbers
/** @type {string[]} the overlay modes in force, newest last */
const overlays = [];
/** @type {import('../gfx/renderer.js').DrawItem[]} the frame's list of things to draw, reused every frame */
const items = [];
const modeEvent = { mode: '', previous: '' }; // the reused `play:mode` payload
// Text styles for the interact prompt, the plain HUD shown before the UI is bound, and a hint.
const PROMPT = { size: 15, color: '#fff4d6', align: 'center', baseline: 'bottom', outline: '#1a1410' };
const HUD = { size: 14, color: '#f4ead2', align: 'left', baseline: 'top', outline: '#1a1410' };
const HINT = { size: 16, color: '#ffe9a8', align: 'center', baseline: 'bottom', outline: '#1a1410' };
let base = 'playing', // 'playing', 'transition' or 'death', under any overlays
  lastMode = 'playing'; // the mode last announced, so play:mode fires only on a change
/**
 * The room change under way: its half, the seconds into it, and the room, spawn point and options it goes to.
 * @type {{ phase: 'out' | 'in', elapsed: number, to: string, spawn: string | undefined,
 *   options: { instant?: boolean, noSave?: boolean } | null } | null}
 */
let transition = null;
let deathTimer = 0, // seconds since the hero died
  holdUsed = false, // the held reset has fired; it waits for the key to be let go
  hint = '', // a hint drawn by the plain HUD when no toast is bound, for hintTimer seconds
  hintTimer = 0;

/**
 * The mode in force: the newest overlay, or the base mode.
 * @returns {string} the mode
 */
function mode() {
  return overlays.length ? overlays[overlays.length - 1] : base;
}
// After a mode change: sets the input context, locks or frees the hero and emits `play:mode`.
function tellMode() {
  const current = mode();
  if (current === lastMode) return;
  modeEvent.mode = current;
  modeEvent.previous = lastMode;
  lastMode = current;
  Input.setContext(CONTEXT[current] || 'game');
  Hero.lock(current !== 'playing');
  Events.emit('play:mode', modeEvent);
}
/**
 * Sets the base mode and announces the change.
 * @param {'playing' | 'transition' | 'death'} baseMode the base mode
 */
function setBase(baseMode) {
  base = baseMode;
  tellMode();
}
/**
 * Whether the room holds a boss that is in this build and not yet beaten.
 * @param {import('../world/room.js').Room} room the room
 * @returns {boolean} true when such a boss is there
 */
function bossAlive(room) {
  const bosses = room.byType('boss');
  for (let i = 0; i < bosses.length; i++) {
    const kind = bosses[i].params.kind;
    if (kind !== undefined && !Flags.get('boss.' + kind + '.dead') && Registry.has('boss', kind)) return true;
  }
  return false;
}
/**
 * Tears the room down: emits `room:leave` and clears everything that lives in a room.
 * @param {string} to the room the hero goes to; '' when play ends or starts again
 */
function leaveRoom(to) {
  const room = Play.room;
  if (!room) return;
  Events.emit('room:leave', { roomId: room.id, to: to || '' });
  Ring.abort();
  Boss.leave();
  Pickups.leaveRoom();
  Projectiles.clear();
  Entities.clear();
  Objects.clear();
  Telegraph.clear();
  Particles.clear();
  Lights.clear();
  Play.room = null;
  Play.dark = null;
  Collide.setRoom(null);
}
/**
 * Builds a room and puts the hero in it. Everything that changes room reaches this one function. An unknown room is
 * logged and replaced by the start room.
 * Emits `room:enter` and autosaves unless options.noSave.
 * @param {string} roomId the room's registry id
 * @param {string} [spawn] the spawn point's name; 'default' when it is not a string
 * @param {{ noSave?: boolean } | null} [options] noSave: do not autosave on arrival
 * @returns {boolean} false when not even the start room exists
 */
function enterRoom(roomId, spawn, options) {
  const settings = options || {};
  let id = roomId,
    spawnName = typeof spawn === 'string' ? spawn : 'default',
    definition = Registry.get('room', id);
  if (!definition) {
    Log.error('unknown room "' + String(id) + '"');
    id = START_ROOM;
    spawnName = 'default';
    definition = Registry.get('room', id);
    if (!definition) return false;
  }
  const previous = Play.room,
    from = previous ? previous.id : '';
  const previousRegion = previous ? previous.region : null;
  leaveRoom(id);
  const room = new Room(definition, { spawn: spawnName });
  room.visit = (visits.get(id) || 0) + 1;
  visits.set(id, room.visit);
  if (room.region === 'hearthglade' && previousRegion && previousRegion !== 'hearthglade') Game.hubVisits++;
  Play.room = room;
  Collide.setRoom(room);
  Pathfinding.invalidate();
  if (!Play.headless) TileCache.build(room);
  Rng.reseedGame(Game.rngSeed, id, room.visit);
  Time.resetRoom();
  Combat.resetRoom();
  Hero.init();
  Hero.place(room.entry.x, room.entry.y);
  Camera.reset();
  Camera.setRoom(room.width * TILE, room.height * TILE);
  Camera.follow(Hero.e);
  Camera.snap();
  room.start();
  const bosses = room.byType('boss');
  for (let i = 0; i < bosses.length; i++) Boss.enter(room, bosses[i]);
  Particles.setWeather(room.properties.weather);
  if (!Boss.active) Cue.run('music', room.properties.music);
  Cue.run('ambience', room.properties.ambience);
  Flags.set('visited.' + id);
  // A load puts the hero at the entrance used. In a boss arena with a living boss that is the approach Waystone.
  const pos = bossAlive(room) ? Game.respawn : { room: id, spawn: room.entry.spawn };
  Game.pos.room = pos.room;
  Game.pos.spawn = pos.spawn;
  State.touch();
  hint = '';
  hintTimer = 0;
  holdUsed = false;
  deathTimer = 0;
  Events.emit('room:enter', { roomId: id, from, spawn: room.entry.spawn, first: room.first });
  Quests.update();
  Progress.unlockStoryCodex(false); // before the autosave, so an entry the arrival earned is in it
  if (!settings.noSave) Play.save('auto');
  return true;
}
/**
 * Starts the fade-out half of a room change; step() builds the room when it is black.
 * @param {string} to the room's registry id
 * @param {string | undefined} spawn the spawn point's name; 'default' when it is not a string
 * @param {{ instant?: boolean, noSave?: boolean } | undefined} options noSave: no autosave on arrival
 */
function startFade(to, spawn, options) {
  transition = { phase: 'out', elapsed: 0, to, spawn, options: options || null };
  setBase('transition');
  Post.fade(1, TUNING.fade);
}
/**
 * Builds a room with enterRoom and logs it once when the build throws.
 * @param {string} roomId the room's registry id
 * @param {string | undefined} spawn the spawn point's name
 * @param {{ noSave?: boolean } | null} options as enterRoom takes them
 * @returns {boolean} false when the build threw, or when not even the start room exists
 */
function tryEnter(roomId, spawn, options) {
  try {
    return enterRoom(roomId, spawn, options);
  } catch (error) {
    Log.error('room "' + roomId + '" could not be built: ' + messageOf(error), error);
    return false;
  }
}
/**
 * Builds the room a room change or a respawn goes to. When that room throws while it is built, the hero goes to the
 * respawn point instead (Game.respawn, a Waystone or the start room), or to the start room when that is the room that
 * failed or fails too, and the toast says the way is shut. Each failed build is logged once and never tried again in
 * this change, so a broken room cannot leave the game calling it on every step. When no room can be built, play ends
 * at the title.
 * @param {string} roomId the room's registry id
 * @param {string | undefined} spawn the spawn point's name
 * @param {{ noSave?: boolean } | null} options as enterRoom takes them
 * @returns {boolean} false when play went back to the title
 */
function enterRoomOrRespawn(roomId, spawn, options) {
  if (tryEnter(roomId, spawn, options)) return true;
  const respawnRoom = Game.respawn.room;
  const arrived =
    (respawnRoom !== roomId && tryEnter(respawnRoom, Game.respawn.spawn, null)) ||
    (START_ROOM !== roomId && START_ROOM !== respawnRoom && tryEnter(START_ROOM, 'default', null));
  if (!arrived) {
    Play.quitToTitle();
    return false;
  }
  Cue.toast(translate('sys.exit.locked'), 'info');
  return true;
}
/**
 * The keys play itself answers: interact, hint, held reset, pause and journal.
 * @param {import('../world/room.js').Room} room the room in play
 */
function kernelInput(room) {
  if (Input.pressed('interact')) Objects.interact(room);
  if (Input.pressed('hint')) {
    const nextHint = room.nextHint();
    if (nextHint) {
      Cue.sfx('ui_hint');
      if (Cue.bound('toast')) Cue.toast(nextHint, 'hint');
      else {
        hint = nextHint;
        hintTimer = 6;
      }
    }
  }
  // Hold R to reset, in every puzzle room, solved or not.
  if (Input.held('reset') >= 0.8) {
    if (!holdUsed) {
      holdUsed = true;
      Play.resetPuzzle();
    }
  } else if (!Input.down('reset')) holdUsed = false;
  if (Input.pressed('pause')) Cue.screen('pause');
  if (Input.pressed('journal')) Cue.screen('journal');
}
/**
 * Drawn over the world: health bars of hurt enemies, and the interact prompt.
 * @param {CanvasRenderingContext2D} ctx the canvas
 */
function over(ctx) {
  const enemies = Entities.enemies;
  for (let i = 0; i < enemies.length; i++) {
    const entity = enemies[i];
    if (entity.dead || entity.boss || entity.part || entity.hp >= entity.maxHp || entity.spawning > 0) continue;
    const width = Math.max(20, entity.r * 2),
      x = entity.rx - width / 2,
      y = entity.ry - entity.r - 10;
    ctx.fillStyle = Palette.ui.ink;
    ctx.fillRect(x - 1, y - 1, width + 2, 5);
    ctx.fillStyle = entity.elite ? Palette.ui.gold : Palette.ui.danger;
    ctx.fillRect(x, y, width * Math.max(0, entity.hp / entity.maxHp), 3);
  }
  const focused = Objects.focus;
  if (focused && Objects.promptKey && mode() === 'playing') {
    TextDraw.draw(
      ctx,
      translate(Objects.promptKey, { key: Input.hint('interact').label }),
      focused.x,
      focused.y - TILE * 0.6,
      PROMPT,
    );
  }
}
/**
 * Render layer 13 (ARCHITECTURE 3.6). The UI draws here once it is bound; until then a plain readout.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {number} alpha how far between the last two steps the frame falls, 0 to 1
 */
function ui(ctx, alpha) {
  if (Cue.bound('ui.draw')) {
    Cue.run('ui.draw', ctx, alpha);
    return;
  }
  const hero = Hero.e,
    room = Play.room;
  if (!hero || !room) return;
  TextDraw.draw(
    ctx,
    room.name +
      '   ' +
      Math.ceil(hero.hp) +
      ' / ' +
      hero.maxHp +
      '   ' +
      Math.floor(hero.aether) +
      '   ' +
      Game.res.glim,
    12,
    10,
    HUD,
  );
  if (hintTimer > 0) TextDraw.draw(ctx, hint, VIEW_WIDTH / 2, VIEW_HEIGHT - 24, HINT);
}
/** @type {Parameters<typeof Renderer.world>[0]} */
const scene = { room: null, items, count: 0, dark: 0, over, ui, debug: null }; // what Renderer.world draws, reused

/** The play scene. */
export const Play = {
  /** @type {import('../world/room.js').Room | null} the room the hero is in */
  room: null,
  /** @type {boolean} true in unit tests under Node, where there is no tile cache to build */
  headless: false,
  /**
   * null: the room's own darkness (properties.dark). A number overrides it until the room is left (tests, ARCHITECTURE
   * 3.23).
   * @type {number | null}
   */
  dark: null,
  /**
   * The mode in force: 'playing', 'transition', 'death', or an overlay: 'dialogue', 'cutscene' or 'menu'.
   * @returns {string} the mode
   */
  get mode() {
    return mode();
  },
  /**
   * Enters an overlay mode. The dialogue runner, the cutscene runner and the UI enter and leave their modes here.
   * @param {'dialogue' | 'cutscene' | 'menu'} pushed the mode; anything else is ignored
   */
  pushMode(pushed) {
    if (OVERLAYS.indexOf(pushed) >= 0) {
      overlays.push(pushed);
      tellMode();
    }
  },
  /**
   * Leaves an overlay mode: removes its newest entry, wherever it is in the stack.
   * @param {'dialogue' | 'cutscene' | 'menu'} popped the mode
   */
  popMode(popped) {
    const index = overlays.lastIndexOf(popped);
    if (index >= 0) {
      overlays.splice(index, 1);
      tellMode();
    }
  },
  /**
   * Starts play from the game in Game, new or loaded: builds the hero and enters Game.pos without autosaving.
   * @returns {boolean} false when no room could be built
   */
  start() {
    // Nothing crosses from the game before: what lay on its floor is dropped, not granted to this one, and its room
    // is torn down.
    Pickups.clear();
    if (Play.room) leaveRoom('');
    overlays.length = 0;
    base = 'playing';
    transition = null;
    lastMode = '';
    visits.clear();
    Post.reset();
    Time.resetRoom();
    Hero.fromState();
    Quests.init();
    // A loaded game gets the codex entries its flags have earned, quietly, before its first room: a save can hold the
    // flags without the entries (every 1.0.0 save does).
    Progress.unlockStoryCodex(true);
    State.active = true;
    tellMode();
    const ok = enterRoom(Game.pos.room, Game.pos.spawn, { noSave: true });
    if (ok && Scenes.current !== 'play') Scenes.go('play');
    // The title's menus close on the scene change and hand back the context they found; the game's is set after that.
    Input.setContext(CONTEXT[mode()] || 'game');
    return ok;
  },
  /** @testSeam */
  enterRoom,
  /**
   * Changes room: fades out for TUNING.fade, builds the room, autosaves, fades in.
   * @param {string} roomId the room's registry id
   * @param {string} [spawn] the spawn point's name
   * @param {{ instant?: boolean, noSave?: boolean }} [options] instant: no fade; noSave: no autosave
   * @returns {boolean} false while a room change is already under way, or when an instant change fails
   */
  gotoRoom(roomId, spawn, options) {
    if (transition) return false;
    if (options && options.instant) return enterRoom(roomId, spawn, options);
    startFade(roomId, spawn, options);
    return true;
  },
  /**
   * Brings the hero back after death at the room's entry, or at Game.respawn in an unbeaten boss arena, with full
   * health and aether. ECONOMY.deathGlimLoss of the carried Glim is lost. Emits `hero:respawn`.
   */
  respawn() {
    const room = Play.room,
      // A respawn follows a death in a game in play, so the hero and the stats exist.
      hero = /** @type {import('./hero/hero.js').HeroEntity} */ (Hero.e),
      stats = /** @type {import('./stats.js').HeroStats} */ (Hero.stats);
    Game.res.glim -= Math.floor(Game.res.glim * ECONOMY.deathGlimLoss);
    // The same test as the load place on entry (enterRoom): an arena whose boss stands sends the hero to the Waystone.
    const arena = !!room && bossAlive(room);
    const to = arena || !room ? Game.respawn.room : room.id,
      spawnName = arena || !room ? Game.respawn.spawn : room.entry.spawn;
    hero.hp = hero.maxHp;
    hero.dead = false;
    hero.aether = stats.maxAether;
    Time.setScale(1, 0);
    transition = null;
    if (!enterRoomOrRespawn(to, spawnName, null)) return;
    setBase('playing');
    Post.fade(1, 0);
    Post.fade(0, TUNING.fade);
    Cue.sfx('hero_respawn');
    Events.emit('hero:respawn', { roomId: Play.room ? Play.room.id : '' });
  },
  /**
   * Resets the room's puzzle as the reset rune does (ARCHITECTURE 9, item 6) and puts the hero back at the entry.
   * Offered in every puzzle room, solved or not.
   * @returns {boolean} true when something was reset
   */
  resetPuzzle() {
    const room = Play.room;
    if (!room || !room.definition.puzzle || mode() !== 'playing') return false;
    const events = room.act({ type: 'reset' });
    if (events.length === 0) return false;
    Projectiles.clear();
    Hero.place(room.entry.x, room.entry.y);
    Camera.snap();
    return true;
  },
  /**
   * Goes back to the last Waystone, Game.respawn.
   * @returns {boolean} false while a room change is already under way
   */
  returnToWaystone() {
    return Play.gotoRoom(Game.respawn.room, Game.respawn.spawn);
  },
  /**
   * Travels to a Waystone the hero has lit.
   * @param {string} roomId the Waystone's room
   * @returns {boolean} false when it is not lit or a room change is under way
   */
  fastTravel(roomId) {
    return Game.waystones.has(roomId) ? Play.gotoRoom(roomId, 'default') : false;
  },
  /**
   * Saves the game: runs the 'save' cue, which the save module binds. Its state reader copies the hero into Game first
   * (src/game/savewire.js), for this save and for every other.
   * @param {'auto' | 'manual' | 'waystone'} [kind] 'auto' when left out
   * @returns {boolean} true when the save was written
   */
  save(kind) {
    return Cue.run('save', kind || 'auto') === true;
  },
  /**
   * Whether a best-effort autosave may run as the page is hidden (ARCHITECTURE 3.22): a game is in play, in a room,
   * in the playing mode, with no overlay but a menu.
   * @returns {boolean} true when it may
   */
  canAutosave() {
    return State.active && !!Play.room && base === 'playing' && (overlays.length === 0 || mode() === 'menu');
  },
  /** Leaves the game for the title screen: tears the room down and plays the title music. */
  quitToTitle() {
    leaveRoom('');
    overlays.length = 0;
    base = 'playing';
    transition = null;
    State.active = false;
    Post.reset();
    Time.resetRoom();
    Cue.run('music', 'title');
    Scenes.go('title');
  },
  /**
   * The world part of one step (ARCHITECTURE 2.5 step 3), in its fixed order. The play scene calls it; unit tests
   * call it without a page. A hit-stop freezes the world, not the player: on a frozen step the hero's dash and skill
   * presses still go into their buffers and the keys play answers are still read. Switches to the death mode when the
   * hero has died; a death outranks a room change begun in the same step.
   */
  simulate() {
    const room = Play.room,
      current = mode();
    if (!room || (current !== 'playing' && current !== 'death')) return;
    Time.advance();
    if (!Time.stopped) {
      const dt = Time.dt;
      if (current === 'playing') Hero.update(dt);
      room.update(dt);
      Entities.update(dt, room);
      Boss.update(dt);
      Projectiles.update(dt, room);
      Pickups.update(dt);
      Entities.flush();
      Quests.update();
      Progress.unlockStoryCodex(false);
      if (current === 'playing') Game.tally.time += FIXED_STEP;
    } else {
      if (current === 'playing') Hero.bufferInput();
      if (Boss.active) Boss.update(0);
    }
    if (current === 'playing') kernelInput(room);
    if (hintTimer > 0) hintTimer -= FIXED_STEP;
    if (current === 'playing' && Hero.e && Hero.e.dead) {
      // The hero fell in the step that took an exit (a blow that landed after the hero stepped into the door): the
      // room change is called off and the death runs in full, with its respawn and its Glim.
      if (transition) {
        transition = null;
        Post.fade(0, TUNING.fade);
      }
      setBase('death');
      deathTimer = 0;
      Time.setScale(TUNING.deathSlow, 0);
      if (Ring.active) Ring.abort();
    }
  },
  /** One fixed step of the play scene, in the order of ARCHITECTURE 2.5. */
  step() {
    Input.poll();
    Cue.run('ui.step');
    Play.simulate();
    if (base === 'death' && overlays.length === 0) {
      deathTimer += FIXED_STEP;
      if (deathTimer >= TUNING.deathTime) Play.respawn();
    }
    if (transition && overlays.length === 0) {
      transition.elapsed += FIXED_STEP;
      if (transition.phase === 'out' && transition.elapsed >= TUNING.fade) {
        const going = transition;
        if (enterRoomOrRespawn(going.to, going.spawn, going.options)) {
          going.phase = 'in';
          going.elapsed = 0;
          Post.fade(0, TUNING.fade);
        }
      } else if (transition.phase === 'in' && transition.elapsed >= TUNING.fade) {
        transition = null;
        setBase('playing');
      }
    }
    Cue.run('dialogue.update', FIXED_STEP);
    Cue.run('cutscene.update', FIXED_STEP);
    Camera.update(FIXED_STEP);
    if (mode() !== 'menu') {
      Particles.update();
      Renderer.tick(FIXED_STEP);
    }
    Lights.update(FIXED_STEP);
    Post.update(FIXED_STEP);
    Telegraph.update(Time.stopped ? 0 : Time.dt);
    Cue.run('audio.update');
    Input.endStep();
  },
  /**
   * Draws the frame: collects the room's objects, the living enemies, the neutrals, the hero, the projectiles and the
   * pickups, and hands them to the renderer.
   * @param {number} alpha how far between the last two steps the frame falls, 0 to 1, for smooth motion
   */
  render(alpha) {
    const room = Play.room;
    if (!room) {
      Renderer.clear('#000');
      return;
    }
    let count = 0;
    const objects = room.objects;
    for (let i = 0; i < objects.length; i++) items[count++] = objects[i];
    const enemies = Entities.enemies;
    for (let i = 0; i < enemies.length; i++) if (!enemies[i].dead) items[count++] = enemies[i];
    const neutrals = Entities.neutrals;
    for (let i = 0; i < neutrals.length; i++) items[count++] = neutrals[i];
    if (Hero.e && !Hero.e.hidden) items[count++] = Hero.e;
    count = Projectiles.collect(items, count);
    count = Pickups.collect(items, count);
    scene.room = room;
    scene.count = count;
    scene.dark = Play.dark === null ? room.properties.dark : Play.dark;
    Renderer.world(scene, alpha);
  },
};
// The room objects reach play through these hooks: an exit, a reset rune, a Waystone's save.
Hooks.exit = function (to, spawn) {
  Play.gotoRoom(to, spawn);
};
Hooks.reset = function () {
  Play.resetPuzzle();
};
Hooks.save = function (kind) {
  Play.save(kind);
};
