// Player-facing text (ARCHITECTURE 3.20): look-up by key in the current language with English as the fallback, and
// the {token} filling. DOM-free. The table itself is filled by defineStrings in the registry.
import { Registry } from './registry.js';
import { Log } from './errors.js';

/** @type {(() => { name: string, heroClass: string } | null) | null} set by the game state */
let heroSource = null;

/** The current language and the text look-ups that are not translate(). */
export const Strings = {
  lang: 'en',
  /**
   * The text of a key for inline text written in place (a dialogue line, a room name): the current language's text,
   * then the English, else the inline text itself. Unlike translate() a miss is not recorded, since the inline text is
   * the default.
   * @param {string} key the derived key (ARCHITECTURE 3.20)
   * @param {string} fallback the inline text
   * @returns {string} the text to show
   */
  resolve(key, fallback) {
    const text = Registry.get('str', Strings.lang + ':' + key);
    if (text !== undefined) return text;
    if (Strings.lang !== 'en') {
      const english = Registry.get('str', 'en:' + key);
      if (english !== undefined) return english;
    }
    return fallback;
  },
  /**
   * Whether a key has text in the current language or in English.
   * @param {string} key the string key
   * @returns {boolean} true when translate() would find it
   */
  has(key) {
    return Registry.has('str', Strings.lang + ':' + key) || Registry.has('str', 'en:' + key);
  },
  /**
   * Sets where {name} and {class} come from when the values do not give them. The game state sets it.
   * @param {(() => { name: string, heroClass: string } | null) | null} fn answers the hero, or null when there is none
   */
  setHeroSource(fn) {
    heroSource = fn;
  },
};

/**
 * The text of a key in the current language, then English, with its {tokens} filled in. A missing key is recorded
 * (Log.missing) and shown as '[key]', so it is seen and never breaks play.
 * @param {string} key the string key
 * @param {Record<string, unknown>} [values] values for {tokens}
 * @returns {string} the text
 */
export function translate(key, values) {
  let text = Registry.get('str', Strings.lang + ':' + key);
  if (text === undefined && Strings.lang !== 'en') text = Registry.get('str', 'en:' + key);
  if (text === undefined) {
    Log.missing('str', key);
    return '[' + key + ']';
  }
  return values || text.indexOf('{') >= 0 ? format(text, values) : text;
}

/**
 * Fills the {tokens} of a template in one pass; inserted text is never scanned again, so a value cannot inject a
 * token. A token is an own property of values; {name} and {class} fall back to the hero. Unknown tokens stay as typed.
 * @param {unknown} template the template; anything but a string gives ''
 * @param {Record<string, unknown>} [values] the values
 * @returns {string} the filled text
 */
export function format(template, values) {
  if (typeof template !== 'string') return '';
  if (template.indexOf('{') < 0) return template;
  let out = '',
    position = 0;
  const len = template.length;
  while (position < len) {
    const openAt = template.indexOf('{', position);
    if (openAt < 0) {
      out += template.slice(position);
      break;
    }
    const closeAt = template.indexOf('}', openAt + 1);
    if (closeAt < 0) {
      out += template.slice(position);
      break;
    }
    out += template.slice(position, openAt);
    const name = template.slice(openAt + 1, closeAt);
    let value;
    if (values && Object.prototype.hasOwnProperty.call(values, name)) value = values[name];
    else if (name === 'name' || name === 'class') {
      const hero = heroSource ? heroSource() : null;
      if (hero) value = name === 'name' ? hero.name : translate('class.' + hero.heroClass + '.name');
    }
    if (value === undefined || value === null) {
      out += template.slice(openAt, closeAt + 1);
    } // unknown tokens stay as typed
    else out += String(value);
    position = closeAt + 1;
  }
  return out;
}
