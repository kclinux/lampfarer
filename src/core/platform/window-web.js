// The window seam (ARCHITECTURE 3.22): size, visibility, focus, full screen, the close warning, frames and timers.
// The only file that may hold the string 'beforeunload'; 'unload', onunload and onbeforeunload are used nowhere
// (ARCHITECTURE 7.1, S5).

let warnOn = false;
/**
 * Asks the browser to confirm leaving and does nothing else: no storage write, no game code, no text of ours
 * (ARCHITECTURE 3.22). The save on hide uses visibilitychange and pagehide instead.
 * @param {BeforeUnloadEvent} event the event
 */
function onBeforeUnload(event) {
  event.preventDefault();
  event.returnValue = true;
}

/** The browser window. */
export const HostWindow = {
  /**
   * The window's size.
   * @returns {{ width: number, height: number, devicePixelRatio: number }} CSS pixels and the device pixel ratio
   *   (960 x 540 x 1 when unknown)
   */
  size() {
    const root = document.documentElement;
    return {
      width: root.clientWidth || window.innerWidth || 960,
      height: root.clientHeight || window.innerHeight || 540,
      devicePixelRatio: window.devicePixelRatio || 1,
    };
  },
  /**
   * Calls fn after each resize.
   * @param {() => void} fn the listener
   */
  onResize(fn) {
    window.addEventListener('resize', function () {
      fn();
    });
  },
  /**
   * Calls fn when the page is hidden (visibilitychange) and on pagehide, and on no other event.
   * @param {() => void} fn the listener
   */
  onHidden(fn) {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') fn();
    });
    window.addEventListener('pagehide', function () {
      fn();
    });
  },
  /**
   * Calls fn when the page becomes visible again.
   * @param {() => void} fn the listener
   */
  onVisible(fn) {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') fn();
    });
  },
  /**
   * Calls fn when the window loses focus. Boot pauses the game then (ARCHITECTURE 2.1); nothing is saved.
   * @param {() => void} fn the listener
   */
  onBlur(fn) {
    window.addEventListener('blur', function () {
      fn();
    });
  },
  /**
   * Asks the browser to enter or leave full screen. A refusal is ignored.
   * @param {boolean} on true to enter, false to leave
   */
  fullscreen(on) {
    try {
      const root = document.documentElement;
      if (on) {
        const requestFullscreen = root.requestFullscreen || root.webkitRequestFullscreen;
        if (requestFullscreen) {
          const request = requestFullscreen.call(root);
          if (request && request.catch) request.catch(function () {}); // a refused request leaves the window as it is
        }
      } else {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit && HostWindow.isFullscreen()) {
          const request = exit.call(document);
          if (request && request.catch) request.catch(function () {});
        }
      }
    } catch {
      // Full screen is a request the browser may refuse; the game plays the same in a window.
    }
  },
  /**
   * Whether the page is full screen.
   * @returns {boolean} true when full screen
   */
  isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  },
  /**
   * Turns the browser's confirm-before-closing on or off. Used only while progress is unsaved (ARCHITECTURE 3.22).
   * @param {boolean} on true to ask before the tab closes
   */
  warnOnClose(on) {
    const want = !!on;
    if (want === warnOn) return;
    warnOn = want;
    if (want) window.addEventListener('beforeunload', onBeforeUnload);
    else window.removeEventListener('beforeunload', onBeforeUnload);
  },
  /**
   * Calls fn before the next display frame.
   * @param {(time: number) => void} fn the callback, given the frame's timestamp
   * @returns {number} the request id
   */
  animationFrame(fn) {
    return window.requestAnimationFrame(fn);
  },
  /** Stops a file dropped on the page from replacing it. A dropped file is not imported either. */
  blockDrops() {
    window.addEventListener('dragover', function (event) {
      event.preventDefault();
    });
    window.addEventListener('drop', function (event) {
      event.preventDefault();
    });
  },
  /**
   * Calls fn once after a delay of wall time; the one timer outside game time (ARCHITECTURE 0).
   * @param {() => void} fn the callback
   * @param {number} seconds seconds to wait
   */
  later(fn, seconds) {
    window.setTimeout(fn, seconds * 1000);
  },
};
