// The shared headless-browser harness for smoke, e2e, shot, trace and the other page tools. Playwright is a pinned
// development package whose Chromium is installed on the machine; it is loaded with createRequire, which finds the
// project's own copy first. Pages are opened offline, and the tests never switch the page's policy off.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
/** @typedef {import('../../src/core/debug.js').DebugApi} DebugApi the debug interface of the debug page, window.__LF */

/**
 * Loads Playwright.
 * @returns {{ pw: typeof import('playwright'), version: string }} the playwright module, and its version ('unknown' when its package file
 *   cannot be read)
 * @throws {Error} when Playwright is not installed
 */
export function loadPlaywright() {
  const playwright = require('playwright');
  let version = 'unknown';
  try {
    version = require('playwright/package.json').version;
  } catch {
    /* keep unknown */
  }
  return { pw: playwright, version };
}

/**
 * Opens one HTML file on file:// in an offline context and records everything that could be a problem: a request
 * for anything but the page and its music and narration files, a failed request, a page error, and every console
 * error or warning.
 * @param {import('playwright').Browser} browser a launched Playwright browser
 * @param {string} htmlFile the page's absolute path
 * @param {{ allowMissing?: ReadonlyArray<string>, allowMissingVoice?: ReadonlyArray<string>, pausedClockAt?: number, width?: number,
 *   height?: number }} [options] allowMissing and allowMissingVoice: track and narration ids whose missing
 *   music/<id>.mp3 or voice/<id>.mp3 is accepted, with Chromium's own "Failed to load resource" line (a missing
 *   file of any other name is still a problem); pausedClockAt (epoch ms): the page's clocks (Date,
 *   performance.now, timers, animation frames) stand still at that time from before the page loads, so the game
 *   boots without running a frame of its own and every step is one the caller asks for (the golden trace uses
 *   it); width and height: the viewport, 1280 by 720 by default
 * @returns {Promise<{ context: import('playwright').BrowserContext, page: import('playwright').Page, rec: { problems: string[], requests: string[], accepted: string[] },
 *   base: string, self: string }>} the browser context and page, the record (filled as the page runs), the page's
 *   folder URL and its own URL
 */
export async function openPage(browser, htmlFile, options = {}) {
  const dir = path.dirname(htmlFile);
  const base = pathToFileURL(dir).href + '/';
  const self = pathToFileURL(htmlFile).href;
  const context = await browser.newContext({
    offline: true,
    viewport: { width: options.width || 1280, height: options.height || 720 },
  });
  if (options.pausedClockAt !== undefined) {
    await context.clock.install({ time: options.pausedClockAt });
    await context.clock.pauseAt(options.pausedClockAt);
  }
  const page = await context.newPage();
  /** @type {{ problems: string[], requests: string[], accepted: string[] }} */
  const record = { problems: [], requests: [], accepted: [] };
  const allow = new Set(
    (options.allowMissing || [])
      .map((id) => base + 'music/' + id + '.mp3')
      .concat((options.allowMissingVoice || []).map((id) => base + 'voice/' + id + '.mp3')),
  );
  /**
   * Whether the page may ask for an address: its own file, or a music or narration file beside it.
   * @param {string} url a request's address
   * @returns {boolean} true when allowed
   */
  const okUrl = (url) =>
    url === self || (url.startsWith(base) && /^(music|voice)\/[a-z0-9_]{1,40}\.mp3$/.test(url.slice(base.length)));
  page.on('request', (request) => {
    record.requests.push(request.url());
    if (!okUrl(request.url())) record.problems.push('request outside the allowed list: ' + request.url());
  });
  page.on('requestfailed', (request) => {
    if (allow.has(request.url())) {
      record.accepted.push('requestfailed ' + request.url());
      return;
    }
    record.problems.push('failed request: ' + request.url());
  });
  page.on('pageerror', (error) => record.problems.push('page error: ' + (error && error.message)));
  page.on('console', (message) => {
    const type = message.type();
    if (type !== 'error' && type !== 'warning') return;
    const text = message.text(),
      url = (message.location() || { url: '' }).url || '';
    if (type === 'error' && /^Failed to load resource: net::ERR_FILE_NOT_FOUND/.test(text) && allow.has(url)) {
      record.accepted.push('console ' + url);
      return;
    }
    record.problems.push('console ' + type + ': ' + text);
  });
  await page.goto(self);
  return { context, page, rec: record, base, self };
}

/**
 * The source text of one argument passed into the page.
 * @param {unknown} value a JSON value, or undefined
 * @returns {string} JavaScript source that evaluates to the same value in the page
 * @throws {TypeError} when the value has no JSON form (a function, a symbol)
 */
function toSource(value) {
  if (value === undefined) return 'undefined';
  const text = JSON.stringify(value);
  if (text === undefined) throw new TypeError('a page call takes JSON values only, not ' + typeof value);
  return text;
}

/**
 * Makes the evaluator the page tools use, with `LF` bound to the game's debug interface (window.__LF). It takes
 * either an expression, `lf('LF.build')`, or a function and its arguments, `lf((LF, id) => LF.goto(id), 'hg_01')`.
 * A function is sent as source text, so it must not use names from the Node side; its arguments must be JSON
 * values.
 * @param {import('playwright').Page} page a Playwright page
 * @returns {<A extends unknown[]>(code: string | ((LF: DebugApi, ...args: A) => unknown), ...args: A) =>
 *   Promise<unknown>} the evaluator; it resolves to the JSON value of the result, which the caller narrows or states
 *   the shape of
 */
export function makeLF(page) {
  return (code, ...args) => {
    const expression =
      typeof code === 'function'
        ? '(' + code.toString() + ')(LF' + args.map((argument) => ', ' + toSource(argument)).join('') + ')'
        : code;
    return page.evaluate('(function (LF) { return (' + expression + '); })(window.__LF)');
  };
}

/** The error withTimeLimit rejects with when the time runs out, so a caller can tell it from a failure of the work. */
export class TimeLimitError extends Error {}

/**
 * Waits for some work, but no longer than a limit: a scenario that hangs then fails, named, instead of holding the
 * whole run until the job is killed. The work is not stopped; the caller closes what it runs in (its page).
 * @template T
 * @param {Promise<T>} work the work
 * @param {number} limitMs the most milliseconds to wait
 * @param {string} what what the work is, for the message
 * @returns {Promise<T>} what the work gives, when it settles in time
 * @throws {TimeLimitError} when the limit passes first; or whatever the work rejects with
 */
export async function withTimeLimit(work, limitMs, what) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** @type {Promise<never>} */
  const limit = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new TimeLimitError(`${what} did not finish within ${limitMs / 1000} s`)), limitMs);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}
