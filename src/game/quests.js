// Quests and bounties (ARCHITECTURE 3.14, 4.4). A quest is declarative data (src/world/data/quests.js); this file
// starts it when its condition holds, advances its steps, counts bounty events and pays the rewards. A quest record
// in Game.quests is { s, step, n }: s is 0 locked, 1 active, 2 done; n counts a bounty's events.
import { GEAR_SLOTS } from '../core/const.js';
import { Registry } from '../core/registry.js';
import { Events } from '../core/events.js';
import { Cue } from '../core/cue.js';
import { Game, State } from './state.js';
import { Condition } from './flags.js';
import { Progress } from './progress.js';

let dirty = true, // something a quest condition reads may have changed: update() looks again
  wired = false;
let cleanRoom = '', // the room a "clean" bounty is judged in, and whether the hero was hit there
  cleanHit = false;
/** The names Quests.state gives, by the value of a quest record's s field: 0 locked, 1 active, 2 done. */
const NAMES = ['locked', 'active', 'done'];

/**
 * A quest's record, made (locked) on first use.
 * @param {string} id the quest or bounty id
 * @returns {import('./state.js').QuestRecord} its record in Game.quests
 */
function record(id) {
  let quest = Game.quests.get(id);
  if (!quest) {
    quest = { s: 0, step: 0, n: 0 };
    Game.quests.set(id, quest);
  }
  return quest;
}
/**
 * Completes a quest: pays its reward and emits quest:done.
 * @param {string} id the quest or bounty id
 * @param {{ reward?: import('./progress.js').Loot | null }} definition its definition (ARCHITECTURE 4.4)
 * @param {import('./state.js').QuestRecord} quest its record
 */
function finish(id, definition, quest) {
  quest.s = 2;
  State.touch();
  dirty = true;
  if (definition.reward) Progress.grantLoot(definition.reward);
  Cue.sfx('ui_quest_done');
  Events.emit('quest:done', { id });
}
// Subscribes once to the events that can change a quest: the ones its conditions read, the bounty counters'
// events, and the room events of the "clean" bounties.
function wire() {
  if (wired) return;
  wired = true;
  const mark = function () {
    dirty = true;
  };
  for (const name of /** @type {const} */ ([
    'flag:set',
    'item:relic',
    'item:kindling',
    'hero:levelup',
    'gear:upgrade',
    'moth:found',
  ])) {
    Events.on(name, mark);
  }
  // bounty counters: { event, match, target }
  /** @type {Set<NonNullable<import('../core/registry.js').QuestDefinition['count']>['event']>} */
  const counted = new Set();
  for (const id of Registry.ids('quest')) {
    const definition = Registry.get('quest', id);
    if (definition && definition.count && typeof definition.count.event === 'string') {
      counted.add(definition.count.event);
    }
  }
  for (const name of counted) {
    Events.on(name, function (payload) {
      /** @type {Readonly<Record<string, unknown>>} the payload's fields, which a bounty's `match` names */
      const fields = payload;
      for (const id of Registry.ids('quest')) {
        const definition = Registry.get('quest', id),
          quest = Game.quests.get(id);
        if (!definition || !quest || quest.s !== 1 || !definition.count || definition.count.event !== name) continue;
        let ok = true;
        if (definition.count.match) {
          for (const field of Object.keys(definition.count.match)) {
            if (!fields || fields[field] !== definition.count.match[field]) ok = false;
          }
        }
        if (!ok) continue;
        quest.n++;
        State.touch();
        if (quest.n >= definition.count.target) finish(id, definition, quest);
      }
    });
  }
  // "clean" bounties: clear that room without being hit
  Events.on('room:enter', function (payload) {
    cleanRoom = payload.roomId;
    cleanHit = false;
  });
  Events.on('hero:hurt', function () {
    cleanHit = true;
  });
  Events.on('room:cleared', function (payload) {
    if (cleanHit || payload.roomId !== cleanRoom) return;
    for (const id of Registry.ids('quest')) {
      const definition = Registry.get('quest', id),
        quest = Game.quests.get(id);
      if (definition && quest && quest.s === 1 && definition.clean && definition.clean.room === payload.roomId) {
        finish(id, definition, quest);
      }
    }
  });
}

/** The quest runner and its read-only views for the journal and the HUD. */
export const Quests = {
  /** Wires the event listeners (once) and asks for a full check on the next update. */
  init() {
    wire();
    dirty = true;
  },
  /**
   * A quest's state.
   * @param {string} id the quest or bounty id
   * @returns {string} 'locked', 'active' or 'done'
   */
  state(id) {
    const quest = Game.quests.get(id);
    return NAMES[quest ? quest.s : 0];
  },
  /**
   * A quest's place in the display order of the journal, the board and the HUD.
   * @param {string} id a registered quest or bounty id
   * @returns {number} its `order`, or 0 without one
   */
  order(id) {
    const definition = Registry.get('quest', id);
    return (definition && definition.order) || 0;
  },
  /**
   * How many of a quest's steps are done.
   * @param {string} id the quest id
   * @returns {number} the index of the current step; 0 for a quest not started
   */
  step(id) {
    const quest = Game.quests.get(id);
    return quest ? quest.step : 0;
  },
  /**
   * A bounty's counter.
   * @param {string} id the bounty id
   * @returns {number} the events counted so far; 0 for a bounty not started
   */
  count(id) {
    const quest = Game.quests.get(id);
    return quest ? quest.n : 0;
  },
  /**
   * Starts a locked quest: it becomes active at step 0 and `quest:start` is emitted. Anything else does nothing.
   * @param {string} id the quest id
   */
  start(id) {
    if (!Registry.has('quest', id)) return;
    const quest = record(id);
    if (quest.s !== 0) return;
    quest.s = 1;
    quest.step = 0;
    quest.n = 0;
    State.touch();
    dirty = true;
    Cue.sfx('ui_quest_new');
    Events.emit('quest:start', { id });
  },
  /**
   * The active quests in display order: their `order` field, then their id.
   * @returns {string[]} quest ids
   */
  active() {
    const out = [];
    for (const [id, quest] of Game.quests) if (quest.s === 1 && Registry.has('quest', id)) out.push(id);
    out.sort(function (left, right) {
      return Quests.order(left) - Quests.order(right) || (left < right ? -1 : 1);
    });
    return out;
  },
  /**
   * The next upgrade of each gear piece as an objective (DESIGN 5.3). Derived from Game, never stored.
   * @returns {{ slot: string, toLevel: number, cost: Record<string, number>, missing: Record<string, number> }[]} one
   *   row per piece that can still
   *   be upgraded
   */
  gearObjectives() {
    const out = [];
    /** @type {Readonly<Record<string, number>>} each gear piece's level */
    const gear = Game.gear;
    for (let i = 0; i < GEAR_SLOTS.length; i++) {
      const slot = GEAR_SLOTS[i],
        cost = Progress.upgradeCost(slot);
      if (cost) out.push({ slot, toLevel: gear[slot] + 1, cost, missing: Progress.missing(cost) });
    }
    return out;
  },
  /**
   * Once per play step (ARCHITECTURE 2.5), and only after something changed: starts quests whose condition turned
   * true and completes steps in order. Four passes at most, so a quest started by another's reward is seen at once.
   */
  update() {
    if (!dirty) return;
    dirty = false;
    const ids = Registry.ids('quest');
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i],
          definition = Registry.get('quest', id),
          quest = Game.quests.get(id);
        if (!definition) continue; // never: every id Registry.ids lists is registered
        if (!quest || quest.s === 0) {
          if (Condition.test(definition.start)) {
            Quests.start(id);
            changed = true;
          }
          continue;
        }
        if (quest.s !== 1 || !Array.isArray(definition.steps)) continue;
        while (
          quest.s === 1 &&
          quest.step < definition.steps.length &&
          Condition.test(definition.steps[quest.step].done)
        ) {
          const step = definition.steps[quest.step];
          quest.step++;
          State.touch();
          changed = true;
          if (step.reward) Progress.grantLoot(step.reward);
          if (quest.step >= definition.steps.length) finish(id, definition, quest);
          else Events.emit('quest:step', { id, step: quest.step });
        }
      }
      if (!changed) break;
    }
  },
};
