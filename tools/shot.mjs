#!/usr/bin/env node
// A screenshot of the debug build at a chosen room and step, to look at your own work.
// Usage: node tools/shot.mjs --build out/<name> [--room <roomId>] [--spawn s] [--steps 120] [--script file.mjs] --png out/<name>/shots/x.png
// Opens the debug build headless on file://, starts a game, warps, steps the manual clock, saves a screenshot.
// --script (a file under tests/ or out/ only) exports `async function run(page, evaluate)`, called after the warp.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, fail } from './lib/util.mjs';
import { readCommandLine, outputFolder, debugPageOf } from './lib/cli.mjs';
import { loadPlaywright, openPage, makeLF } from './lib/browser.mjs';
import { voiceIds } from './lib/content-list.mjs';
import { TRACK_IDS } from '../src/core/const.js';

const USAGE =
  'node tools/shot.mjs --build out/<name> [--room id] [--spawn s] [--steps n] [--script file.mjs] --png out/<name>/shots/x.png';
const { values: args } = readCommandLine({
  usage: USAGE,
  options: {
    build: { type: 'string' },
    png: { type: 'string' },
    room: { type: 'string' },
    spawn: { type: 'string' },
    steps: { type: 'string' },
    script: { type: 'string' },
  },
});
if (!args.build || !args.png) fail('Usage: ' + USAGE);
const png = outputFolder(args.png);
/**
 * Room and spawn ids are plain ids; anything else is refused before a page opens.
 * @param {string} id the id as given
 * @returns {boolean} true for 1 to 40 lower-case letters, digits and underscores
 */
const idOk = (id) => /^[a-z0-9_]{1,40}$/.test(id);
if (args.room && !idOk(args.room)) fail('bad --room');
if (args.spawn && !idOk(args.spawn)) fail('bad --spawn');
const html = debugPageOf(args.build);
/** @type {string | null} */
let script = null;
if (args.script) {
  const absolutePath = path.resolve(ROOT, args.script);
  const ok = [path.join(ROOT, 'tests') + path.sep, path.join(ROOT, 'out') + path.sep].some((root) =>
    absolutePath.startsWith(root),
  );
  if (!ok) fail('--script accepts only a file under tests/ or out/');
  script = absolutePath;
}
const steps = args.steps ? Math.max(0, parseInt(args.steps, 10) || 0) : 120;
const { pw: playwright } = loadPlaywright();
// No MP3s beside a test build: the music falls back and the narration is silent; Chromium's own lines for a missing
// track or a missing narration file of a registered id are expected (as in e2e). Any other missing file is a problem.
const PAGE = { width: 960, height: 540, allowMissing: TRACK_IDS, allowMissingVoice: await voiceIds() };
const browser = await playwright.chromium.launch();
let code = 0;
try {
  const opened = await openPage(browser, html, PAGE);
  await opened.page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 10000 });
  // Playwright sends each function's own text and its argument to the page (page.evaluate).
  await opened.page.evaluate(
    ({ room, spawn }) => {
      const LF = window.__LF;
      if (!LF) throw new Error('no debug interface on this page');
      LF.manual(true);
      if (typeof LF.newGame !== 'function') return;
      LF.newGame({});
      if (room) {
        if (!LF.warp) throw new Error('the game commands are not in this build');
        LF.warp(room, spawn);
      }
    },
    { room: args.room || null, spawn: args.spawn || 'default' },
  );
  if (script) {
    const module = await import(pathToFileURL(script).href);
    await module.run(opened.page, makeLF(opened.page));
  }
  // --steps 0 keeps the frame the script drew
  if (steps > 0) {
    await opened.page.evaluate((stepCount) => {
      const LF = window.__LF;
      if (!LF) throw new Error('no debug interface on this page');
      return LF.step(stepCount, true);
    }, steps);
  }
  fs.mkdirSync(path.dirname(png), { recursive: true });
  await opened.page.locator('#game').screenshot({ path: png });
  const { errors, miss } = await opened.page.evaluate(() => {
    const LF = window.__LF;
    if (!LF) throw new Error('no debug interface on this page');
    return {
      errors: LF.errors.map((/** @type {{ type: string, msg: string }} */ error) => error.type + ': ' + error.msg),
      miss: LF.missing.slice(),
    };
  });
  console.log(
    'shot: ' +
      path.relative(ROOT, png) +
      (errors.length ? '\n  errors: ' + errors.join(' | ') : '') +
      (miss.length ? '\n  missing: ' + miss.join(', ') : ''),
  );
  for (const problem of opened.rec.problems) {
    console.error('shot: ' + problem);
    code = 1;
  }
  await opened.context.close();
} finally {
  await browser.close();
}
process.exit(code);
