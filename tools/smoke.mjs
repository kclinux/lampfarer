#!/usr/bin/env node
// The gate's `smoke` stage (ARCHITECTURE 6). Usage: node tools/smoke.mjs --build <folder>
// Opens both HTML files on file:// in Chromium, offline, and checks the list in section 6.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, fail } from './lib/util.mjs';
import { readCommandLine, outputFolder } from './lib/cli.mjs';
import { loadPlaywright, openPage, makeLF } from './lib/browser.mjs';
import { checkHtml, makeHtml } from './build.mjs';
import { silentMp3 } from './lib/mp3.mjs';
import { parseSets, TYPE_SET, voiceIds } from './lib/content-list.mjs';
import './lib/test-globals.mjs';
import { RELEASE_PAGE, DEBUG_PAGE } from './lib/product.mjs';

const USAGE = 'node tools/smoke.mjs --build <folder> [--partial [--content kernel,gfx]]';
const { values: args } = readCommandLine({
  usage: USAGE,
  options: { build: { type: 'string' }, partial: { type: 'boolean', default: false }, content: { type: 'string' } },
});
if (!args.build) fail('Usage: ' + USAGE);
/** @type {Set<string>} */
let named;
try {
  named = args.content ? parseSets(args.content) : new Set();
} catch (err) {
  fail(/** @type {Error} */ (err).message);
}
named.delete('kernel');
// smoke writes its staged copies under the build folder, so the build folder must be one a tool may write into.
const base = outputFolder(args.build);
const constants = await import(pathToFileURL(path.join(ROOT, 'src/core/const.js')).href);
const { SaveStore } = await import(pathToFileURL(path.join(ROOT, 'src/core/platform/storage-local.js')).href);
const { pw: playwright, version } = loadPlaywright();
const VOICE_IDS = await voiceIds(); // never staged: smoke checks a build with no narration files, as a checkout has
/** @type {string[]} */
const problems = [];
/** @type {string[]} */
const notes = [];
const bad = (/** @type {string} */ where, /** @type {string} */ msg) => problems.push(where + ': ' + msg);
const wait = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

const FILES = [
  { name: 'release', file: path.posix.basename(RELEASE_PAGE), prefix: SaveStore.PREFIX, other: SaveStore.DEBUG_PREFIX },
  { name: 'debug', file: path.posix.basename(DEBUG_PAGE), prefix: SaveStore.DEBUG_PREFIX, other: SaveStore.PREFIX },
];
// Two copies of each build: one with a silent stub for every track, one with no music files.
const work = path.join(base, 'smoke');
/**
 * Stages a copy of one build, with a silent stub for every track or with no music files.
 * @param {{ name: string, file: string, prefix: string, other: string }} target the build, from FILES
 * @param {boolean} withStubs true: a silent stub for every track; false: no music files
 * @returns {string} the path of the staged HTML file
 */
function stage(target, withStubs) {
  const dir = path.join(work, target.name + (withStubs ? '-stubs' : '-bare'));
  fs.mkdirSync(path.join(dir, 'music'), { recursive: true });
  fs.copyFileSync(path.join(base, target.name, target.file), path.join(dir, target.file));
  for (const id of constants.TRACK_IDS) {
    const mp3 = path.join(dir, 'music', id + '.mp3');
    if (withStubs) fs.writeFileSync(mp3, silentMp3());
    else if (fs.existsSync(mp3)) fs.unlinkSync(mp3);
  }
  return path.join(dir, target.file);
}

/**
 * Reads the game canvas: whether it shows more than one color, and its size.
 * @param {import('playwright').Page} page the page
 * @returns {Promise<{ ok: boolean, why?: string, colors?: number, width?: number, height?: number }>} what the canvas shows
 */
async function canvasInfo(page) {
  return page.evaluate(() => {
    const canvas = /** @type {HTMLCanvasElement | null} */ (document.getElementById('game'));
    if (!canvas) return { ok: false, why: 'no canvas' };
    const canvasContext = canvas.getContext('2d');
    if (!canvasContext) return { ok: false, why: 'no 2D context' };
    const pixels = canvasContext.getImageData(0, 0, canvas.width, canvas.height).data;
    const seen = new Set();
    for (let i = 0; i < pixels.length; i += 4 * 97) seen.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
    return { ok: seen.size > 1, colors: seen.size, width: canvas.width, height: canvas.height };
  });
}

/**
 * Plays 600 steps of a new game through the debug interface and reports page errors and missing assets.
 * @param {import('playwright').Page} page the page
 * @param {string} where the build and staging, for the messages
 * @returns {Promise<unknown>} the game state after the steps, as JSON text; null when the game layer is missing
 */
async function playCheck(page, where) {
  const evaluate = makeLF(page);
  const has = await evaluate('typeof LF.newGame === "function"');
  if (!has) {
    if (fs.existsSync(path.join(ROOT, 'src/game/play.js'))) {
      bad(where, '__LF.newGame is missing although the game layer exists');
    } else notes.push('play checks skipped: the game layer is not in the tree yet');
    return null;
  }
  const script =
    'LF.manual(true), LF.newGame({ seed: 12345 }), LF.step(30), LF.input.move(1, 0), LF.step(120), LF.input.move(0, 1), LF.input.hold("shoot"), ' +
    'LF.step(150), LF.input.move(-1, -0.5), LF.input.press("dash"), LF.step(150), LF.input.clear(), LF.step(150, true), (function (s) { delete s.frame; return JSON.stringify(s); })(LF.state())'; // frame counts steps since boot, which differ before the manual clock is on
  const state = await evaluate(script);
  const errors = /** @type {string[]} */ (
    await evaluate('LF.errors.map(function (e) { return e.type + ": " + e.msg; })')
  );
  const miss = /** @type {string[]} */ (await evaluate('LF.missing.slice()'));
  if (errors.length) bad(where, '__LF.errors after 600 steps: ' + errors.slice(0, 5).join(' | '));
  // A build of some content sets only has no art, sound or strings of the others: their fallbacks are
  // expected there and are reported as a note. In a build of all content any fallback fails the stage.
  if (miss.length) {
    if (args.partial) {
      // Not a failure in a partial build: the ids of the sets left out are simply not there. The ones a named set should
      // define are called out.
      const own = miss.filter((entry) => {
        const set = TYPE_SET[entry.split(':')[0]];
        return set && named.has(set);
      });
      notes.push(
        'partial build, ' +
          miss.length +
          ' fallback(s) used: ' +
          miss.slice(0, 6).join(', ') +
          (miss.length > 6 ? ', ...' : '') +
          (own.length
            ? '; of these, ' +
              own.length +
              ' belong to a set you named: ' +
              own.slice(0, 8).join(', ') +
              (own.length > 8 ? ', ...' : '')
            : ''),
      );
    } else bad(where, '__LF.missing after 600 steps: ' + miss.slice(0, 10).join(', '));
  }
  return state;
}

const browser = await playwright.chromium.launch();
try {
  notes.push('playwright ' + version + ', chromium ' + browser.version());
  // The list of window's own property names with an empty script, for the release comparison.
  fs.mkdirSync(work, { recursive: true });
  const emptyFile = path.join(work, 'empty.html');
  const template = fs.readFileSync(path.join(ROOT, 'tools/template.html'), 'utf8'),
    css = fs.readFileSync(path.join(ROOT, 'tools/style.css'), 'utf8').trim();
  fs.writeFileSync(emptyFile, makeHtml(template, css, '').html, 'latin1');
  const emptyPage = await openPage(browser, emptyFile);
  await wait(150);
  const emptyNames = await emptyPage.page.evaluate(() => Object.getOwnPropertyNames(window).sort());
  if (emptyPage.rec.problems.length) bad('empty template', emptyPage.rec.problems.join(' | '));
  // Recorded, not gated: can one local page read what another local page stored? (3.22)
  const otherDir = path.join(work, 'other');
  fs.mkdirSync(otherDir, { recursive: true });
  fs.copyFileSync(emptyFile, path.join(otherDir, 'empty.html'));
  await emptyPage.page.evaluate(() => {
    try {
      localStorage.setItem('probe', '1');
    } catch {
      /* refused */
    }
  });
  await emptyPage.page.goto(pathToFileURL(path.join(otherDir, 'empty.html')).href);
  const shared = await emptyPage.page.evaluate(() => {
    try {
      return localStorage.getItem('probe') === '1';
    } catch {
      return null;
    }
  });
  notes.push(
    'a second local page in another folder ' +
      (shared ? 'CAN' : 'cannot') +
      " read the first page's localStorage in this Chromium",
  );
  await emptyPage.context.close();

  for (const target of FILES) {
    // Policy string and file shape.
    const buf = fs.readFileSync(path.join(base, target.name, target.file));
    for (const problem of checkHtml(buf)) bad(target.name, problem);
    const text = buf.toString('latin1');
    if (target.name === 'release') {
      for (const marker of ['__LF', 'defineDebug', 'zz_']) {
        if (text.includes(marker)) bad(target.name, 'the file contains "' + marker + '"');
      }
    }

    for (const withStubs of [true, false]) {
      const where = target.name + (withStubs ? ' (stub music)' : ' (no music)');
      const opened = await openPage(browser, stage(target, withStubs), {
        allowMissing: withStubs ? [] : constants.TRACK_IDS,
        allowMissingVoice: VOICE_IDS,
      });
      const page = opened.page;
      await wait(400);
      if (target.name === 'debug') {
        const ready = await page.evaluate(() => !!(window.__LF && window.__LF.ready));
        if (!ready) bad(where, '__LF.ready is not true');
      } else {
        const lfType = await page.evaluate(() => typeof window.__LF);
        if (lfType !== 'undefined') bad(where, 'window.__LF exists in the release build');
        const names = await page.evaluate(() => Object.getOwnPropertyNames(window).sort());
        const extra = names.filter((name) => !emptyNames.includes(name)),
          gone = emptyNames.filter((name) => !names.includes(name));
        if (extra.length || gone.length) {
          bad(
            where,
            'window property names differ from the empty template: +' + extra.join(',') + ' -' + gone.join(','),
          );
        }
      }
      const canvasCheck = await canvasInfo(page);
      if (!canvasCheck.ok) {
        bad(where, 'the canvas is blank after boot (' + (canvasCheck.why || canvasCheck.colors + ' color') + ')');
      }
      if (target.name === 'debug') {
        const firstRun = await playCheck(page, where);
        if (firstRun !== null) {
          await page.reload();
          await wait(300);
          const secondRun = await playCheck(page, where + ' second run');
          if (firstRun !== secondRun) bad(where, 'two runs with the same seed and input gave different __LF.state()');
        }
      }
      // Storage keys: only the game's own names and the copy marker, only this build's prefix.
      const keys = await page.evaluate(() => {
        const out = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key !== null) out.push(key); // null only past the end, which the loop never reaches
        }
        return out;
      });
      for (const key of keys) {
        if (key.startsWith(target.other)) {
          notes.push(where + ": sees the other build's key " + key + ' (file:// pages share storage here)');
          continue;
        }
        const name = key.slice(target.prefix.length);
        if (!key.startsWith(target.prefix) || !(SaveStore.NAMES.includes(name) || name === SaveStore.COPIED)) {
          bad(where, 'unexpected storage key "' + key + '"');
        }
      }
      for (const problem of opened.rec.problems) bad(where, problem);
      // One missing file can give a failed request, a console line or both, as the timing falls: count the files.
      const missing = [
        ...new Set(opened.rec.accepted.map((entry) => entry.slice(entry.indexOf(' ') + 1).slice(opened.base.length))),
      ].sort();
      if (missing.length) {
        notes.push(
          where + ': accepted ' + missing.length + ' missing music or narration file(s): ' + missing.join(', '),
        );
      }
      await opened.context.close();
    }
  }
} finally {
  await browser.close();
}

for (const note of notes) console.log('smoke: ' + note);
for (const problem of problems) console.error('smoke: FAIL ' + problem);
console.log('smoke: ' + problems.length + ' problem(s)');
process.exit(problems.length ? 1 : 0);
