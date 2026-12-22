// The file seam (ARCHITECTURE 3.22, file rules): export downloads and the import file picker. The only file that may
// name FileReader, Blob, createObjectURL and revokeObjectURL (ARCHITECTURE 7.1, S9), and the only caller of
// createElement('input') and createElement('a').

/**
 * The only shapes an export file name may take (ARCHITECTURE 3.22 and 7.1, S6): slot 1 to 3, an optional date. The first
 * word is the package name (STEM in tools/lib/product.mjs; a unit test keeps the two equal).
 */
export const EXPORT_NAME =
  /^lampfarer-slot[1-3](?:(?:-preupdate)?(?:-[0-9]{8}-[0-9]{4})?\.wick\.json|-damaged(?:-[0-9]{8}-[0-9]{4})?\.txt)$/;

/**
 * value in decimal digits, with zeros in front up to len. String() of a whole number and padStart use no locale.
 * @param {number} value a whole number, 0 or more, with at most len digits
 * @param {number} len the number of digits
 * @returns {string} the digits
 */
function pad(value, len) {
  return String(value).padStart(len, '0');
}
/**
 * Whether value is an integer in min..max.
 * @param {unknown} value the value
 * @param {number} min the lowest allowed
 * @param {number} max the highest allowed
 * @returns {boolean} true when it is in range
 */
function integerIn(value, min, max) {
  return typeof value === 'number' && value === Math.floor(value) && value >= min && value <= max;
}

/**
 * Builds an export file name from fixed words, the slot digit and clock digits only, and checks it against
 * EXPORT_NAME. A clock that gives a value out of range leaves the date out: a broken clock must not block Export.
 * @param {unknown} kind 'save', 'pre' (the copy kept before an update) or 'damaged'
 * @param {unknown} slot 0, 1 or 2
 * @param {unknown} ms the wall time in epoch milliseconds, for the date and time in the name
 * @returns {string|null} the name, or null when kind or slot is not exactly one of the allowed values
 */
export function exportName(kind, slot, ms) {
  if (kind !== 'save' && kind !== 'pre' && kind !== 'damaged') return null;
  if (slot !== 0 && slot !== 1 && slot !== 2) return null;
  let stamp = '';
  if (typeof ms === 'number' && !Number.isNaN(ms)) {
    const date = new Date(ms);
    const year = date.getFullYear(),
      month = date.getMonth() + 1,
      day = date.getDate(),
      hours = date.getHours(),
      minute = date.getMinutes();
    if (
      integerIn(year, 2000, 9999) &&
      integerIn(month, 1, 12) &&
      integerIn(day, 1, 31) &&
      integerIn(hours, 0, 23) &&
      integerIn(minute, 0, 59)
    ) {
      stamp = '-' + pad(year, 4) + pad(month, 2) + pad(day, 2) + '-' + pad(hours, 2) + pad(minute, 2);
    }
  }
  const base = 'lampfarer-slot' + (slot + 1);
  const name =
    kind === 'damaged'
      ? base + '-damaged' + stamp + '.txt'
      : kind === 'pre'
        ? base + '-preupdate' + stamp + '.wick.json'
        : base + stamp + '.wick.json';
  return EXPORT_NAME.test(name) ? name : null;
}

/**
 * The import file picker behind pickText: done(text | null, reason), exactly once. Only the input's own events answer:
 * `change` for a file, and `cancel` for a picker closed without one (HTML Living Standard, "the input element", file
 * upload state; MDN lists the browsers that send it). A browser without that event says nothing when the picker closes
 * empty, and nothing here guesses it: the window getting its focus back does not mean the picker closed (a window can
 * get its focus while the picker is still open), so the pick stays open and a file chosen however late is still read.
 * On such a browser the player leaves the wait with Back (src/ui/screens/slots.js); a file chosen after that still
 * comes to the import's question. No feature test tells the two kinds of browser apart: `oncancel` is an event handler
 * of every element (the dialog element's cancel uses it), so its presence says nothing about file inputs.
 * @param {number} maxBytes the largest file read, in bytes
 * @param {(text: string | null, reason: string) => void} done gets the text, or null and the reason
 */
function pickFile(maxBytes, done) {
  let finished = false;
  /**
   * Answers done once; later answers are dropped.
   * @param {string | null} text the file's text, or null
   * @param {string} reason why there is no text ('none', 'size', 'read'), or 'ok'
   */
  const finish = function (text, reason) {
    if (finished) return;
    finished = true;
    done(text, reason);
  };
  try {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = '.json,application/json';
    picker.hidden = true;
    picker.addEventListener('change', function () {
      const file = picker.files && picker.files[0];
      if (!file) {
        finish(null, 'none');
        return;
      }
      // The size is tested before anything is read, in bytes. An empty file is not read either: it is no save, and the
      // answer for it is 'read' (the save module's not_json), as for an empty text, not "too big". The text read
      // from at most maxBytes bytes has at most maxBytes characters (UTF-8 never gives more UTF-16 units than bytes),
      // so it is not measured again; the save module still holds the text to its own limit.
      if (file.size === 0) {
        finish(null, 'read');
        return;
      }
      if (file.size > maxBytes) {
        finish(null, 'size');
        return;
      }
      const reader = new FileReader();
      reader.onload = function () {
        const text = typeof reader.result === 'string' ? reader.result : null;
        if (text === null || text.length === 0) {
          finish(null, 'read');
        } // a file that held only a byte-order mark reads as empty
        else finish(text, 'ok');
      };
      reader.onerror = function () {
        finish(null, 'read');
      };
      reader.readAsText(file);
    });
    picker.addEventListener('cancel', function () {
      finish(null, 'none');
    });
    picker.click();
  } catch {
    finish(null, 'read');
  }
}

/**
 * Makes the file functions of the platform.
 * @param {() => number} wallTime answers epoch milliseconds, for the file names
 * @param {(fn: () => void, seconds: number) => void} later runs fn after that many seconds: it releases the download's
 *   URL
 * @returns {{ saveText: (kind: string, slot: number, text: string) => boolean,
 *   pickText: (maxBytes: number, done: (text: string | null, reason: string) => void) => void }} the file functions
 */
export function makeFiles(wallTime, later) {
  return {
    // Download. true when the browser was asked to save the file.
    saveText(kind, slot, text) {
      const name = exportName(kind, slot, wallTime());
      if (name === null || typeof text !== 'string') return false;
      try {
        const blob = new Blob([text], { type: kind === 'damaged' ? 'text/plain' : 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        link.hidden = true;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        later(function () {
          URL.revokeObjectURL(url);
        }, 2);
        return true;
      } catch {
        return false;
      }
    },
    // done(text | null, reason), exactly once. reason: 'ok' | 'none' | 'size' | 'read'. Call it inside
    // Platform.gesture.
    pickText(maxBytes, done) {
      pickFile(maxBytes, done);
    },
  };
}
