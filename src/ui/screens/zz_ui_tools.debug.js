// UI debug helper: __LF.extensions.ui. Debug build only. Used by tests/e2e/ui.*.mjs and the screenshot run:
// what the hero is (state() leaves the name and the looks out), and a game set up to show every screen.
import { defineDebug } from '../../core/debug.js';
import { Registry } from '../../core/registry.js';
import { Events } from '../../core/events.js';
import { Options } from '../../core/options.js';
import * as Puzzle from '../../world/puzzle-core.js';
import { Game, State } from '../../game/state.js';
import { Play } from '../../game/play.js';
import { Flags } from '../../game/flags.js';
import { Hero } from '../../game/hero/hero.js';
import { Combat } from '../../game/combat.js';

let shots = 0,
  counting = false;

/** The helpers under __LF.extensions.ui. */
const helpers = {
  /**
   * Trigger pulls since the last reset (hero:shoot), for the hold-to-fire check.
   * @param {boolean} [reset] true to start the count again after reading it
   * @returns {number} the pulls counted
   */
  shots(reset) {
    if (!counting) {
      counting = true;
      Events.on('hero:shoot', function () {
        shots++;
      });
    }
    const count = shots;
    if (reset) shots = 0;
    return count;
  },
  /**
   * An option's value.
   * @param {string} key the option name
   * @returns {unknown} its value
   */
  option(key) {
    return Options.get(key);
  },
  hero() {
    if (!State.active) return null;
    const hero = Game.hero;
    return {
      name: hero.name,
      heroClass: hero.cls,
      boon: hero.boon,
      look: Object.assign({}, hero.look),
      attributes: Object.assign({}, hero.attrs),
      points: hero.points,
      talents: hero.talents.slice(),
      difficulty: Game.difficulty,
      slot: Game.slot,
    };
  },
  /**
   * Marks rooms as seen and Waystones as lit, codex entries as found, for the journal's map and codex pages. Ids that
   * are not registered are skipped.
   * @param {unknown[] | null} [rooms] room ids to mark visited
   * @param {unknown[] | null} [waystones] room ids whose Waystone is lit
   * @param {unknown[] | null} [codex] codex entry ids to unlock
   * @returns {boolean} true
   */
  seen(rooms, waystones, codex) {
    /**
     * Whether an id names a registered room.
     * @param {unknown} id the id
     * @returns {id is string} true for a room id
     */
    const isRoom = function (id) {
      return typeof id === 'string' && Registry.has('room', id);
    };
    for (const id of rooms || []) {
      if (isRoom(id)) {
        Flags.set('visited.' + id);
        State.room(id);
      }
    }
    /**
     * Whether a room holds a Waystone.
     * @param {string} id the room id
     * @returns {boolean} true when it does; false when the room does not parse
     */
    const stone = function (id) {
      let objects;
      try {
        objects = Puzzle.parseRoom(Registry.get('room', id)).objects;
      } catch {
        return false;
      }
      return objects.some(function (spec) {
        return spec && spec.type === 'waystone';
      });
    };
    for (const id of waystones || []) if (isRoom(id) && stone(id)) Game.waystones.add(id); // only rooms that hold one, or the save is refused (5.2)
    for (const id of codex || []) if (typeof id === 'string' && Registry.has('codex', id)) Game.codex.add(id);
    State.touch();
    return true;
  },
  room() {
    return Play.room ? Play.room.id : null;
  },
  // The hero falls (for the death overlay).
  die() {
    if (!Hero.e) return false;
    Hero.god = false;
    Combat.kill(Hero.e, { kind: 'debug', force: true });
    return true;
  },
};
/** @typedef {typeof helpers} UiDebug The UI's helpers, __LF.extensions.ui (DebugGroups) */

defineDebug('ui', helpers);
