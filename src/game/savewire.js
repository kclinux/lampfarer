// Save wiring (ARCHITECTURE 3.22, 5.3). The save module imports nothing from the game layer; this file hands it the
// state, the formulas and the closed flag set, and connects the autosave points.
import { Registry } from '../core/registry.js';
import { Events } from '../core/events.js';
import { Cue } from '../core/cue.js';
import { translate } from '../core/strings.js';
import { Platform } from '../core/platform/platform.js';
import { Save } from './save.js';
import { Game, State } from './state.js';
import { Flags } from './flags.js';
import { computeStats, xpToNext, CLASS_BASE } from './stats.js';
import { Play } from './play.js';
import { Hero, talentDefinitions } from './hero/hero.js';

let done = false; // installSave() has run

// The close warning: on only while a game is in play and nothing counts as saved. That is storage
// that does not keep what is written (health), or a last save that was refused for any reason (unsaved).
function warn() {
  Platform.window.warnOnClose(State.active && (Save.health !== 'ok' || Save.unsaved));
}

// Before every write. The save module refuses a state it would have to repair (ARCHITECTURE 3.22, step 2), so a
// value play can push past a range of ARCHITECTURE 5.2 would make the game one that can never be saved again. Two
// kinds of value can get there by playing, and both stop at their limit here: the counters play only ever raises,
// and the hero's health and aether, which the hero module owns and copies in.
/**
 * Holds one counter of an object at its upper limit.
 * @template {string} K
 * @param {Record<K, number>} table the object
 * @param {K} key the counter's field
 * @param {number} limit the limit
 */
function top(table, key, limit) {
  if (table[key] > limit) table[key] = limit;
}
function settle() {
  const LIMITS = Save.LIMITS,
    heroState = Game.hero;
  top(Game.tally, 'time', LIMITS.time);
  top(Game.tally, 'deaths', LIMITS.deaths);
  top(Game.tally, 'kills', LIMITS.kills);
  top(Game, 'hubVisits', LIMITS.hubVisits);
  top(Game.ring, 'wins', LIMITS.ringWins);
  Game.rooms.forEach(function (room) {
    top(room, 'c', LIMITS.roomCount);
    top(room, 'n', LIMITS.roomCount);
  });
  Game.quests.forEach(function (quest) {
    top(quest, 'n', LIMITS.questCount);
  });
  const stats = computeStats(heroState, Game.gear, Game.relics, talentDefinitions);
  if (!(heroState.hp <= stats.maxHp)) heroState.hp = Math.floor(stats.maxHp); // above the maximum, or not a number at all
  if (!(heroState.hp >= 1)) heroState.hp = 1;
  if (!(heroState.aether <= stats.maxAether)) heroState.aether = Math.floor(stats.maxAether);
  if (!(heroState.aether >= 0)) heroState.aether = 0;
}

// The save owed after a gear upgrade or a quest reward (ARCHITECTURE 5.3). It is paid at once in mode `playing`, and in
// `menu` when what lies under the menus is `playing` (the smith's screen), with the hero alive. Otherwise it waits for
// the first change of mode that allows it, so it is never made in `transition`, `death` or `cutscene`, nor in the
// middle of a dialogue, nor in a menu opened over one of those. A save made meanwhile for another reason (arrival in a
// room, a Waystone) pays it: nothing has changed since, so nothing is written twice.
let owed = false;
let under = 'playing'; // the mode beneath any menus, as `play:mode` last announced it
// Makes the owed save if the mode allows it now.
function pay() {
  if (!owed || !State.active || under !== 'playing' || !Play.canAutosave() || (Hero.e && Hero.e.dead)) return;
  owed = false;
  if (Save.dirty()) Play.save('auto');
}
// Records that a save is owed and pays it at once if it can.
function owe() {
  owed = true;
  pay();
}

/**
 * Connects the save module to the game: configures it with the state, the formulas and the flag set, binds the
 * 'save' and 'save.begin' cues, the save on page hide, the close warning and the autosave points. Boot calls it once;
 * a second call does nothing.
 */
export function installSave() {
  if (done) return;
  done = true;
  Save.configure({
    // The game in play as it stands now, for a write and for the 'live' export. No game in play: nothing to hand over.
    getState() {
      if (!State.active) return null;
      Hero.toState();
      settle();
      return Game;
    },
    setState(state, slot) {
      State.install(state);
      Game.slot = slot;
      State.active = true;
      owed = false;
      warn();
    },
    rev() {
      return State.rev;
    },
    xpToNext,
    startAttributes(classId) {
      return CLASS_BASE[classId].attributes;
    },
    maxima(save) {
      return computeStats(save.hero, save.gear, save.relics, talentDefinitions);
    },
    flagKnown: Flags.known,
    flagNames: Flags.names,
    // The UI's confirm screen asks. In a build without it an import is refused rather than written unasked.
    confirmImport(info, answer) {
      if (!Cue.bound('screen')) {
        answer(false);
        return;
      }
      Cue.screen('confirm', {
        text: translate(info.replaces ? 'sys.import.replace' : 'sys.import.confirm', { slot: info.slot + 1 }),
        onYes() {
          answer(true);
        },
        onNo() {
          answer(false);
        },
      });
    },
  });
  Save.init();
  // Every save goes through here, whoever asks (Play.save, the boss runner, the Ember Ring, a screen). Save.write
  // takes the state from getState above, which first copies the hero's live health and aether into Game: without
  // that a save holds what the last save held.
  Cue.bind('save', function (kind) {
    if (!State.active) return false;
    return Save.write(Game.slot, kind);
  });
  Cue.bind('save.begin', function (slot) {
    Save.begin(slot);
    owed = false;
    warn();
  });
  // The page is being hidden or closed (ARCHITECTURE 5.3): one synchronous write, only if something changed. Best
  // effort. `playing`, or a menu over `playing`; not a menu opened over a cutscene or a dialogue (`under` says which).
  Platform.window.onHidden(function () {
    try {
      if (under === 'playing' && Play.canAutosave() && Save.dirty()) Play.save('auto');
    } catch {
      /* nothing can be shown now */
    }
  });
  for (const name of /** @type {const} */ (['save:done', 'save:fail', 'save:ok', 'scene:change'])) {
    Events.on(name, warn);
  }
  // Autosave after a gear upgrade, after a quest step that pays a reward and after a quest is completed
  // (ARCHITECTURE 5.3).
  Events.on('gear:upgrade', owe);
  Events.on('quest:step', function (payload) {
    const definition = payload ? Registry.get('quest', payload.id) : null,
      step = definition && Array.isArray(definition.steps) ? definition.steps[payload.step - 1] : null;
    if (step && step.reward) owe();
  });
  Events.on('quest:done', owe);
  Events.on('play:mode', function (payload) {
    if (payload && payload.mode !== 'menu') under = payload.mode;
    pay();
  });
  // The load place after a boss falls. The play scene sets it on entry, and an arena entered with its boss alive
  // loads at the approach Waystone (ARCHITECTURE 5.3). With the boss dead the arena is safe, so from this
  // event on the load place is the arena, at the entry the hero used. The boss runner emits this after the defeat
  // scene and asks for its autosave straight after, so that save already holds the arena.
  Events.on('boss:dead', function (payload) {
    const room = Play.room;
    if (!State.active || !room || !payload) return;
    const bosses = room.byType('boss');
    let here = false;
    for (let i = 0; i < bosses.length; i++) {
      const kind = bosses[i].params.kind;
      if (kind === payload.kind) here = true;
      // Another boss of this room still stands, so the arena is not safe yet.
      else if (kind !== undefined && Registry.has('boss', kind) && !Flags.get('boss.' + kind + '.dead')) return;
    }
    if (!here || !Flags.get('boss.' + payload.kind + '.dead')) return;
    Game.pos.room = room.id;
    Game.pos.spawn = room.entry.spawn;
    State.touch();
  });
}
