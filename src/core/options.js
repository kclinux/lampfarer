// The player's options (ARCHITECTURE 3.4 and 7.5): each value is checked and clamped here. Storing them is the save
// module's job: it sets Options.persist and calls Options.apply with what it parsed, because only save.js parses
// stored text (ARCHITECTURE 7.1, S9).
import { Events } from './events.js';
import { clamp } from './mathx.js';
import { isRecord } from './const.js';

/**
 * A table with no prototype, holding the given fields. The three tables are made with it, so a key such as
 * 'constructor' or 'toString' finds nothing in them.
 * @template V
 * @param {Record<string, V>} fields the fields
 * @returns {Record<string, V>} the table
 */
const bare = (fields) => Object.assign(Object.create(null), fields);
// Number options: [lowest, highest, step, default].
const NUMBERS = bare({
  master: [0, 1, 0.05, 0.8],
  music: [0, 1, 0.05, 0.6],
  sfx: [0, 1, 0.05, 0.8],
  voice: [0, 1, 0.05, 0.8],
  shake: [0, 1.5, 0.1, 1],
});
// Switches: the default.
const SWITCHES = bare({ muted: false, aimLine: true, holdToFire: true, backupReminders: true });
// Choices: the allowed values, the first being the default.
const ENUM = bare({
  musicSource: ['auto', 'synth'],
  flashes: ['full', 'reduced'],
  textSpeed: ['normal', 'slow', 'fast', 'instant'],
  keyHints: ['auto', 'kbm', 'pad'],
  quality: ['auto', 'low', 'medium', 'high'],
});
const KEYS = [
  'master',
  'music',
  'sfx',
  'voice',
  'muted',
  'musicSource',
  'shake',
  'flashes',
  'aimLine',
  'holdToFire',
  'textSpeed',
  'keyHints',
  'quality',
  'backupReminders',
];
/**
 * The value of each option, by name: a number option holds a number, a switch a boolean, a choice one of its words.
 * @typedef {{ master: number, music: number, sfx: number, voice: number, shake: number, muted: boolean,
 *   aimLine: boolean, holdToFire: boolean, backupReminders: boolean, musicSource: string, flashes: string,
 *   textSpeed: string, keyHints: string, quality: string }} OptionValues
 */
const values = Object.create(null);

/**
 * The value an option would take, or undefined when the key is not an option or the value is of the wrong kind. A
 * number is clamped to its range and snapped to its step.
 * @param {string} key the option name
 * @param {unknown} value the value to clean
 * @returns {number | boolean | string | undefined} the cleaned value, or undefined
 */
function clean(key, value) {
  if (NUMBERS[key]) {
    const range = NUMBERS[key];
    if (typeof value !== 'number' || Number.isNaN(value)) return undefined;
    const clamped = clamp(value, range[0], range[1]);
    return Math.round(clamped / range[2]) * range[2] > range[1]
      ? range[1]
      : Math.round(Math.round(clamped / range[2]) * range[2] * 100) / 100;
  }
  if (key in SWITCHES) return typeof value === 'boolean' ? value : undefined;
  if (ENUM[key]) return typeof value === 'string' && ENUM[key].indexOf(value) >= 0 ? value : undefined;
  return undefined;
}
function defaults() {
  for (const key in NUMBERS) values[key] = NUMBERS[key][3];
  for (const key in SWITCHES) values[key] = SWITCHES[key];
  for (const key in ENUM) values[key] = ENUM[key][0];
}
defaults();

/** The option values. */
export const Options = {
  KEYS,
  /** @type {(() => void) | null} Set by the save module: called after every change. */
  persist: null,
  /**
   * An option's value, typed by its name.
   * @template {keyof OptionValues} K
   * @overload
   * @param {K} key the option name, one of KEYS
   * @returns {OptionValues[K]} its value
   */
  /**
   * An option's value, for a name read at run time.
   * @overload
   * @param {string} key the option name
   * @returns {number | boolean | string | undefined} its value, or undefined for an unknown name
   */
  /**
   * An option's value.
   * @param {string} key the option name, one of KEYS
   * @returns {number | boolean | string | undefined} its value (number, boolean or string by option), or undefined
   *   for an unknown name
   */
  get(key) {
    return values[key];
  },
  /**
   * Changes an option: the value is cleaned, then stored, announced with 'options:change' and persisted. An unknown
   * key, a value of the wrong kind or an unchanged value does nothing.
   * @param {string} key the option name
   * @param {unknown} value the new value
   */
  set(key, value) {
    const cleaned = clean(key, value);
    if (cleaned === undefined || values[key] === cleaned) return;
    values[key] = cleaned;
    Events.emit('options:change', { key, value: cleaned });
    if (Options.persist) Options.persist();
  },
  /**
   * Takes the options the save module parsed from storage, without announcing or persisting them. Unknown keys and
   * bad values are ignored.
   * @param {unknown} parsed the parsed options object
   */
  apply(parsed) {
    if (!isRecord(parsed)) return;
    for (let i = 0; i < KEYS.length; i++) {
      const key = KEYS[i];
      if (Object.prototype.hasOwnProperty.call(parsed, key)) {
        const cleaned = clean(key, parsed[key]);
        if (cleaned !== undefined) values[key] = cleaned;
      }
    }
  },
  /**
   * A copy of every option, for saving.
   * @returns {Record<string, number | boolean | string>} option name to value, in KEYS order
   */
  snapshot() {
    /** @type {Record<string, number | boolean | string>} */
    const out = {};
    for (let i = 0; i < KEYS.length; i++) out[KEYS[i]] = values[KEYS[i]];
    return out;
  },
  /**
   * Puts every option back to its default, without announcing or persisting it.
   * @testSeam
   */
  reset() {
    defaults();
  },
};
