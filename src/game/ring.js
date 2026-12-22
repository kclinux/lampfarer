// The Ember Ring (ARCHITECTURE 3.18): the arena's three tiers of waves, their unlock conditions and their rewards.
// The waves and rewards are data in ECONOMY.ring (ARCHITECTURE 4.7); this file runs a tier and pays it.
import { Events } from '../core/events.js';
import { Cue } from '../core/cue.js';
import { ECONOMY } from '../world/economy.js';
import { Collide } from '../world/collide.js';
import { Game, State } from './state.js';
import { Flags, Condition } from './flags.js';
import { Progress } from './progress.js';

/** @typedef {{ tier: number, wave: number, waves: number, off: (() => void) | null }} RingRun */

/**
 * Tier n's row of ECONOMY.ring.tiers.
 * @param {number} tierNumber the tier, from 1
 * @returns {typeof ECONOMY.ring.tiers[number] | null} the row, or null when there is no such tier
 */
function tierOf(tierNumber) {
  const tiers = ECONOMY.ring && ECONOMY.ring.tiers;
  return Array.isArray(tiers) && tierNumber >= 1 && tierNumber <= tiers.length ? tiers[tierNumber - 1] : null;
}

/** The Ember Ring runner: one tier at a time, in the room the hero stands in. */
export const Ring = {
  /** @type {RingRun | null} the run in progress */
  active: null,
  /**
   * Whether a tier's unlock condition holds.
   * @param {number} tier 1 to 3
   * @returns {boolean} true when the tier exists and may be started
   */
  unlocked(tier) {
    const tierDefinition = tierOf(tier);
    return !!tierDefinition && Condition.test(tierDefinition.requires);
  },
  /**
   * Starts a tier: seals the room and runs its waves. A win pays the reward, sets `ring.tier<N>`, counts the win and
   * autosaves.
   * @param {number} tier 1 to 3
   * @returns {boolean} true when the run started; false with no room, a run already going, or the tier locked
   */
  start(tier) {
    const tierDefinition = tierOf(tier),
      room = Collide.room;
    if (!tierDefinition || !room || Ring.active || !Ring.unlocked(tier)) return false;
    /** @type {RingRun} */
    const run = { tier, wave: 0, waves: tierDefinition.waves.length, off: null };
    Ring.active = run;
    const off = Events.on('waves:wave', function (payload) {
      run.wave = payload.wave;
      Cue.sfx('ring_wave');
    });
    run.off = off;
    room.runWaves(tierDefinition.waves, {
      lock: true,
      onDone() {
        off();
        Ring.active = null;
        const first = !Flags.get('ring.tier' + tier);
        // Every win pays the Glim and the materials again. A Warden Core is paid on the first win only.
        const pay = Object.assign({}, tierDefinition.reward);
        if (!first) delete pay.core;
        Progress.grantLoot(pay);
        Flags.set('ring.tier' + tier);
        Game.ring.wins++;
        if (tier > Game.ring.best) Game.ring.best = tier;
        State.touch();
        Cue.sfx('ring_clear');
        Events.emit('ring:tier', { tier, won: true, reward: pay });
        Cue.run('save', 'auto');
      },
    });
    return true;
  },
  /** Ends the run with no reward: the hero died or left the room during it. Emits `ring:tier` with won false. */
  abort() {
    if (!Ring.active) return;
    const tier = Ring.active.tier;
    if (Ring.active.off) Ring.active.off();
    Ring.active = null;
    Cue.sfx('ring_fail');
    Events.emit('ring:tier', { tier, won: false });
  },
};
