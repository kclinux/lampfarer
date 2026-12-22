// The platform seams (ARCHITECTURE 3.22): time, storage, files, window and raw input, the only places the game meets
// the browser, so a native wrapper replaces this folder and nothing else. Import-safe in Node: nothing
// here touches the page until a function is called.
import { SaveStore } from './storage-local.js';
import { makeFiles } from './files-web.js';
import { HostWindow } from './window-web.js';
import { RawInput } from './input-web.js';

/**
 * The monotonic clock.
 * @returns {number} seconds since the page opened
 */
function now() {
  return performance.now() / 1000;
}
/**
 * The wall clock: for savedAt and export times only, never for game time.
 * @returns {number} epoch milliseconds
 */
function wallTime() {
  return Date.now();
}

/** The browser platform. */
export const Platform = {
  now, // seconds, monotonic
  wallTime, // epoch ms. For savedAt and export times only
  storage: SaveStore,
  files: makeFiles(wallTime, HostWindow.later),
  input: RawInput,
  window: HostWindow,
  /**
   * Runs fn inside the next user gesture (key or mouse press), for browser calls that need one (audio unlock, file
   * picker).
   * @param {() => void} fn the job
   */
  gesture(fn) {
    RawInput.gesture(fn);
  },
};
