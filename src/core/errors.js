// The game's log (ARCHITECTURE 3.4). Debug build: each message is recorded (for __LF.errors) and printed. Release
// build: messages are counted, never printed or kept (ARCHITECTURE 7.1, S15). The only file besides debug.js that
// may name `console`.

/** @type {{ type: string, msg: string, stack: string, frame: number }[]} */
const errors = [];
/** @type {string[]} */
const missing = [];
const seenMissing = new Set();
let count = 0;
/** @type {(() => number) | null} */
let frameOf = null;

/**
 * Counts a message and, in the debug build, records it (at most 500) and prints it unless Log.quiet is set.
 * @param {string} type the entry's type, 'log.warn' or 'log.error'
 * @param {string} msg what happened
 * @param {unknown} data extra detail; an Error's stack is kept
 */
function record(type, msg, data) {
  count++;
  if (DEBUG) {
    if (errors.length < 500) {
      let stack = '';
      if (data && typeof data === 'object' && 'stack' in data && typeof data.stack === 'string') stack = data.stack;
      errors.push({ type, msg: String(msg), stack, frame: frameOf ? frameOf() : 0 });
    }
    if (typeof console !== 'undefined' && !Log.quiet) {
      const write = type === 'log.warn' ? console.warn : console.error;
      if (data !== undefined) write.call(console, '[lf] ' + msg, data);
      else write.call(console, '[lf] ' + msg);
    }
  }
}

// What messageOf gives for a thrown value that cannot be turned into text: an object with no prototype, or one whose
// toString, message or prototype lookup throws.
const NO_TEXT = '(a thrown value with no text)';

/**
 * The text of a thrown value for a log line: an Error's message, or the value itself as a string. It never throws.
 * @param {unknown} error what was thrown
 * @returns {string} its message, or a fixed text when the value cannot be turned into text
 */
export function messageOf(error) {
  try {
    return error instanceof Error ? error.message : String(error);
  } catch {
    return NO_TEXT;
  }
}

/** The log. Game code reports problems here, never through `console` (ARCHITECTURE 0). */
export const Log = {
  quiet: false, // unit tests set this to keep the output clean
  /**
   * Reports something odd that the game recovered from.
   * @param {string} msg what happened
   * @param {unknown} [data] extra detail; an Error's stack is kept
   */
  warn(msg, data) {
    record('log.warn', msg, data);
  },
  /**
   * Reports an error.
   * @param {string} msg what happened
   * @param {unknown} [data] extra detail; an Error's stack is kept
   */
  error(msg, data) {
    record('log.error', msg, data);
  },
  /**
   * Records that a fallback was used for an unknown id, once per kind and id. The QA gate requires the debug list
   * to stay empty (ARCHITECTURE 0, "Missing content").
   * @param {string} kind the kind of id: 'fx', 'sfx', 'str', 'sprite', 'room', ...
   * @param {string} id the id that was not found
   */
  missing(kind, id) {
    const key = kind + ':' + id;
    if (seenMissing.has(key)) return;
    seenMissing.add(key);
    if (DEBUG) {
      if (missing.length < 500) missing.push(key);
    }
  },
  /**
   * Records an entry as it is, without printing it. debug.js uses it for page errors and the wrapped console.
   * @param {string} type the entry's type, such as 'error' or 'console.warn'
   * @param {unknown} msg the message
   * @param {string} [stack] the stack, when known
   */
  push(type, msg, stack) {
    count++;
    if (DEBUG) {
      if (errors.length < 500) {
        errors.push({ type, msg: String(msg), stack: stack || '', frame: frameOf ? frameOf() : 0 });
      }
    }
  },
  /**
   * How many messages were logged since the page opened (or the last clear()), in any build.
   * @returns {number} the count
   * @testSeam
   */
  get count() {
    return count;
  },
  errors,
  missingList: missing,
  /**
   * Sets where a recorded entry's step number comes from. The clock sets it.
   * @param {() => number} fn answers the current step
   */
  setFrameSource(fn) {
    frameOf = fn;
  },
  /**
   * Forgets every recorded entry and the count.
   * @testSeam
   */
  clear() {
    errors.length = 0;
    missing.length = 0;
    seenMissing.clear();
    count = 0;
  },
};
