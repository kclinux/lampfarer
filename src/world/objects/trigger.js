// trigger. An invisible zone (DESIGN 6.3: x,y,w,h, once?, cutscene?, flag?, toast?; ARCHITECTURE 3.16: when?).
// Fires on the first step the hero is inside AND `when` holds (Condition syntax; empty = true), even when
// the hero was already inside as it turned true (the relic cutscenes rely on this: the hero is standing on
// the relic's tile when the condition turns true).
// Firing: play `cutscene` (Cutscene.play with once), set `flag`, show `toast` (room text).
// At most once per visit; `once` = once ever, saved as flag <objectKey> (ARCHITECTURE 5.3).
// A `once` trigger counts as fired by its own effect when it has one (cs.<cutscene> set, or its flag set), and by its
// saved key only when it has neither. Two triggers on one tile without ids would share that key (Room.keyOf); the
// effect is the record that is each trigger's own. No room has such a pair today: hg_01's two triggers on one tile
// have ids.
import { defineObject } from '../../core/registry.js';
import { Flags, Condition } from '../../game/flags.js';
import { Cutscene } from '../../game/cutscene.js';
import { toast } from './_common.js';

const CUTSCENE_ONCE = Object.freeze({ once: true });

/**
 * Whether a once-only trigger has fired already.
 * @param {import('../objects.js').WorldObject} trigger the trigger
 * @param {import('../room.js').Room} room its room
 * @returns {boolean} true when it is spent
 */
function done(trigger, room) {
  const params = trigger.params;
  if (params.once !== true) return false;
  if (typeof params.cutscene === 'string' && params.cutscene) return Flags.get('cs.' + params.cutscene);
  if (typeof params.flag === 'string' && params.flag) return Flags.get(params.flag);
  return room.saved(trigger);
}

/**
 * Fires a trigger: marks it done, sets its flag, shows its toast, plays its cutscene, and saves it when `once`.
 * @param {import('../objects.js').WorldObject} trigger the trigger
 * @param {import('../room.js').Room} room the live room
 */
export function fire(trigger, room) {
  const params = trigger.params;
  trigger.state = 'done';
  if (typeof params.flag === 'string' && params.flag) Flags.set(params.flag);
  if (typeof params.toast === 'string') {
    const text = room.text(trigger, 'toast');
    if (text) toast(text, 'info', false);
  }
  if (typeof params.cutscene === 'string' && params.cutscene) {
    Cutscene.play(params.cutscene, CUTSCENE_ONCE);
  }
  if (params.once === true) room.save(trigger);
}

defineObject('trigger', {
  zone: true,
  init(trigger, room) {
    if (done(trigger, room)) trigger.state = 'done';
  },
  update(trigger, room) {
    if (!trigger.inside || trigger.state !== '') return;
    if (typeof trigger.params.when === 'string' && trigger.params.when && !Condition.test(trigger.params.when)) return;
    if (done(trigger, room)) {
      trigger.state = 'done';
      return;
    }
    fire(trigger, room);
  },
});
