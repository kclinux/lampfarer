// Ambience. ARCHITECTURE 3.10. One looping synthesized bed at a time, cross-faded on change. Like the music, the beds
// can be ducked as a whole (Ambience.duck): the narrator lowers them while a line is heard (voice.js).
// A bed is defineAmbience(id, { build(audioCtx, out) -> { stop(t), tick(t)? } }).
//   stop(t): stop every source of the bed at context time t (the kernel has faded it out by then).
//   tick(t): optional. Called every step with the context time while the bed plays, so the bed can
//            schedule a sparse one-shot (a bird, a drip) a little ahead. It must not allocate when it has nothing to do.
import { AMBIENCE_IDS, isOneOf } from '../core/const.js';
import { Registry } from '../core/registry.js';
import { Log, messageOf } from '../core/errors.js';
import { Platform } from '../core/platform/platform.js';
import { AudioSystem, hook, isSample, makeRamp } from './engine.js';

// Ambience timing: FADE is the default cross-fade in seconds.
const AMBIENCE = Object.freeze({ FADE: 1.5 });

/**
 * An ambience bed (ARCHITECTURE 3.10, defineAmbience). build starts it on the context and returns its handle.
 * @typedef {{ build: (audioCtx: BaseAudioContext, out: AudioNode) => AmbienceHandle }} AmbienceDefinition
 */
/**
 * What a bed's build returns: stop(time) ends it at that time; tick(time), when present, runs every step while it
 * plays.
 * @typedef {{ stop: (time: number) => void, tick?: (time: number) => void }} AmbienceHandle
 */
/**
 * One bed of the player: its fade gain, its handle, when it ends (0 while it plays on), when its fade-in began and
 * how long it lasts, and whether its tick still runs.
 * @typedef {{ gain: GainNode, handle: AmbienceHandle, endAt: number, t0: number, fadeSeconds: number, tick: boolean }}
 *   Bed
 */
/**
 * The bed player on one context: set cross-fades to a bed (or silence for null) and returns it, or null when none
 * started; tick runs the beds' ticks and drops the ended ones; stop ends every bed; active counts the beds playing;
 * duck(amount, duration, time) moves the level of all the beds (0..1) the way the music's duck does.
 * @typedef {{ beds: Bed[], set: (definition: AmbienceDefinition | null, fade: number, time: number) => Bed | null,
 *   tick: (time: number) => void, stop: () => void, readonly active: number,
 *   duck: (amount: number, duration: number, time: number) => void }} AmbiencePlayer
 */
/**
 * The bed player on one context. Every call takes the context time it applies at (live or offline).
 * In an offline render every event is scheduled before a single sample is made. A disconnect would take effect at
 * once and silence a bed for its whole life, so there a bed is ended by its fade and its stop(t) alone.
 *   bed gain (fade) -> duck gain -> out
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the beds go
 * @param {{ offline?: boolean }} [options] offline: true for an offline render
 * @returns {AmbiencePlayer} the player
 */
export function makeAmbiencePlayer(audioCtx, out, options) {
  /** @type {Bed[]} */
  const beds = [];
  const bad = new Set();
  const offline = !!(options && options.offline === true);
  const duckGain = audioCtx.createGain();
  duckGain.connect(out);
  const duck = makeRamp([duckGain.gain]);
  /**
   * Disconnects a bed, except in an offline render.
   * @param {{ gain: GainNode }} bed the bed, or the gain of one that failed to build
   */
  function end(bed) {
    if (offline) return;
    bed.gain.disconnect();
  }
  /** @type {AmbiencePlayer} */
  const player = {
    beds,
    // Cross-fades to `definition` (a defineAmbience definition, or null for silence) over `fade` seconds from `time`.
    set(definition, fade, time) {
      const fadeFor = fade > 0 ? fade : 0;
      for (let i = 0; i < beds.length; i++) {
        const bed = beds[i];
        if (bed.endAt) continue;
        const param = bed.gain.gain;
        const level =
          !(bed.fadeSeconds > 0) || time >= bed.t0 + bed.fadeSeconds
            ? 1
            : time <= bed.t0
              ? 0
              : (time - bed.t0) / bed.fadeSeconds; // cut short while it fades in
        param.cancelScheduledValues(time);
        param.setValueAtTime(level, time);
        param.linearRampToValueAtTime(0, time + fadeFor + 0.01);
        bed.endAt = time + fadeFor + 0.02;
        if (bed.handle && typeof bed.handle.stop === 'function') {
          // The bed's stop() is content code, guarded like build() and tick(): it throws InvalidStateError for a
          // source the bed never started, and RangeError for a negative time. The game passes the context clock
          // plus the fade, so only a debug render could pass a negative one.
          try {
            bed.handle.stop(bed.endAt);
          } catch (error) {
            Log.error('ambience stop() threw: ' + messageOf(error), error);
          }
        }
      }
      while (beds.length > 3) {
        const old = beds.shift();
        if (old) end(old);
      }
      if (!definition || typeof definition.build !== 'function') return null;
      const gain = audioCtx.createGain();
      gain.gain.value = 0;
      gain.gain.setValueAtTime(0, time);
      if (fadeFor > 0) gain.gain.linearRampToValueAtTime(1, time + fadeFor);
      else gain.gain.setValueAtTime(1, time);
      gain.connect(duckGain);
      /** @type {AmbienceHandle | null} */
      let handle = null;
      try {
        handle = definition.build(audioCtx, gain);
      } catch (error) {
        if (!bad.has(definition)) {
          bad.add(definition);
          Log.error('ambience build() threw: ' + messageOf(error), error);
        }
      }
      if (!handle || typeof handle.stop !== 'function') {
        if (handle && !bad.has(definition)) {
          bad.add(definition);
          Log.error('ambience build() must return { stop(t) }');
        }
        end({ gain });
        return null;
      }
      const newBed = {
        gain,
        handle,
        endAt: 0,
        t0: time,
        fadeSeconds: fadeFor,
        tick: typeof handle.tick === 'function',
      };
      beds.push(newBed);
      return newBed;
    },
    // Lets the playing bed schedule its sparse sounds, and drops the beds whose fade-out has ended.
    tick(time) {
      for (let i = beds.length - 1; i >= 0; i--) {
        const bed = beds[i];
        if (bed.endAt) {
          if (bed.endAt <= time) {
            end(bed);
            beds.splice(i, 1);
          }
          continue;
        }
        if (bed.tick && bed.handle.tick) {
          try {
            bed.handle.tick(time);
          } catch (error) {
            bed.tick = false;
            Log.error('ambience tick() threw: ' + messageOf(error), error);
          }
        }
      }
    },
    stop() {
      for (let old = beds.pop(); old; old = beds.pop()) end(old);
    },
    get active() {
      let count = 0;
      for (let i = 0; i < beds.length; i++) if (!beds[i].endAt) count++;
      return count;
    },
    duck: duck.move,
  };
  return player;
}

/** @type {AmbiencePlayer | null} */
let player = null;
let playing = false; // a bed for Ambience.current is running
const duckJs = makeRamp([]); // the duck asked for, on the platform clock, so a player made later starts at it

/**
 * Starts the current ambience on the live player.
 * @param {number} fade the fade-in in seconds
 */
function begin(fade) {
  const audioCtx = AudioSystem.audioContext;
  if (!player || !audioCtx) {
    playing = false;
    return;
  } // starts in the 'unlock' hook
  const id = Ambience.current;
  const definition = id === 'none' ? null : Registry.get('ambience', id);
  if (id !== 'none' && !definition) Log.missing('ambience', id);
  playing = !!player.set(definition || null, fade, audioCtx.currentTime + 0.005);
}

/** The live ambience: one bed at a time on the ambience bus, cross-faded on change. */
export const Ambience = {
  current: 'none', // an id of AMBIENCE_IDS
  /**
   * Cross-fades to a bed. The kernel calls it from room.properties.ambience. The same id as the current one does
   * nothing. 'none' or null fades to silence. An unknown id is logged and ignored.
   * @param {string|null} id an id of AMBIENCE_IDS, or 'none'
   * @param {number} [fade] the cross-fade in seconds, at most 30; AMBIENCE.FADE by default
   * @returns {void}
   */
  set(id, fade = AMBIENCE.FADE) {
    const want = id === null || id === undefined ? 'none' : id;
    if (!isOneOf(AMBIENCE_IDS, want) && !isSample('ambience', want)) {
      Log.error('Ambience.set: not an ambience id: ' + String(want).slice(0, 40));
      return;
    }
    if (want === Ambience.current) return;
    Ambience.current = want;
    begin(typeof fade === 'number' && fade >= 0 ? Math.min(fade, 30) : AMBIENCE.FADE);
  },
  /**
   * Moves the level of the beds towards `amount`, as Music.duck does for the music; Ambience.duck(1) restores. The
   * narrator lowers the beds while a line is heard (voice.js).
   * @param {number} amount the level, 0..1
   * @param {number} duration the seconds it takes
   * @returns {void}
   */
  duck(amount, duration) {
    duckJs.move(amount, duration, Platform.now());
    const audioCtx = AudioSystem.audioContext;
    if (player && audioCtx) player.duck(duckJs.to, duration, audioCtx.currentTime);
  },
  /**
   * The level of the beds right now: 1, or less while they are ducked.
   * @returns {number} the level, 0..1
   */
  get level() {
    return duckJs.at(Platform.now());
  },
  /**
   * Lets the playing bed schedule its sparse sounds. The kernel calls it every step (ARCHITECTURE 2.5, step 6).
   * Nothing happens while the page is hidden.
   * @returns {void}
   */
  update() {
    const audioCtx = AudioSystem.audioContext;
    if (player && audioCtx && !AudioSystem.hidden) player.tick(audioCtx.currentTime);
  },
  /**
   * How many beds the player holds, fading ones included (for the debug overlay and tests).
   * @returns {number} the count
   */
  get beds() {
    return player ? player.beds.length : 0;
  },
};

hook(function (what) {
  if (what === 'unlock') {
    const audioCtx = AudioSystem.audioContext;
    if (audioCtx && AudioSystem.bus) {
      player = makeAmbiencePlayer(audioCtx, AudioSystem.bus.ambience);
      player.duck(duckJs.to, 0, audioCtx.currentTime);
      if (Ambience.current !== 'none' && !playing) begin(AMBIENCE.FADE);
    }
  } else if (what === 'reset') {
    if (player) player.stop();
    player = null;
    playing = false;
    duckJs.move(1, 0, 0);
    Ambience.current = 'none';
  }
});
