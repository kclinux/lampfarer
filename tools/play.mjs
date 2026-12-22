#!/usr/bin/env node
// Runs the playthrough bot outside the gate, with pictures and a record.
// Usage: node tools/play.mjs --build out/integration-play [--cls emberwright] [--slice 1] [--out out/integration] [--keep-saves]
// The same bot is the gate scenario tests/e2e/integration.play.mjs. This runner adds: a picture at each screen the bot
// opens, a picture where it stops, and <out>/play-<cls>.json with the rooms, fights, puzzles, saves and gate numbers.
// --keep-saves: after each slice that plays through, the game is saved and exported the way a player does
// it (pause menu, Save, then Export), and the file the game hands to the browser is copied unchanged to
// <out>/saves/<cls>-after-slice<N>.wick.json. Each kept file is listed under `kept` in play-<cls>.json (its name from
// the game, bytes, SHA-256, room, level, xp, play time) and on one line of the output. A slice that stops keeps nothing.
// That save and export are extra steps between slices, so they show in `saves` too. Without the flag nothing changes.
import fs from 'node:fs';
import path from 'node:path';
import { fail, sha256hex, repoPath } from './lib/util.mjs';
import { readCommandLine, outputFolder, debugPageOf } from './lib/cli.mjs';
import { loadPlaywright, openPage, makeLF } from './lib/browser.mjs';
import { voiceIds } from './lib/content-list.mjs';
import { TRACK_IDS } from '../src/core/const.js';
import { makeBot, CLASSES } from '../tests/e2e/integration/bot.mjs';
import * as Slices from '../tests/e2e/integration/slices.mjs';

const USAGE =
  'node tools/play.mjs --build out/<folder> [--cls emberwright] [--slice 1] [--out out/integration] [--keep-saves]';
const { values: args } = readCommandLine({
  usage: USAGE,
  options: {
    build: { type: 'string' },
    cls: { type: 'string', default: 'emberwright' },
    slice: { type: 'string' },
    out: { type: 'string', default: 'out/integration' },
    'keep-saves': { type: 'boolean', default: false },
  },
});
if (!args.build) fail('Usage: ' + USAGE);
// The output folder is checked first, so a refused folder is reported before anything else is looked at.
const outDir = outputFolder(args.out);
const html = debugPageOf(args.build);
const classId = args.cls;
if (!CLASSES.includes(classId)) fail('--cls is one of ' + CLASSES.join(', '));
const shots = path.join(outDir, 'play');
fs.mkdirSync(shots, { recursive: true });
const keepOn = !!args['keep-saves'];
const keepDir = path.join(outDir, 'saves');
if (keepOn) fs.mkdirSync(keepDir, { recursive: true });

/**
 * A kept save: the slice it follows, where it was copied, the name the game gave it, its size and SHA-256, and the
 * room, level, xp and play time it holds.
 * @typedef {{ slice: number, file: string, name: string, bytes: number, sha256: string, room: string, level: number,
 *   xp: number, playTime: number | null }} KeptSave
 */
/**
 * --keep-saves: save, then Export from the pause menu; the download is caught and copied byte for byte.
 * @param {import('../tests/e2e/integration/bot.mjs').Bot} bot the playthrough bot
 * @param {import('playwright').Page} page the game's page
 * @param {number} sliceNumber the slice just played, from 1
 * @returns {Promise<KeptSave>} the kept file's record
 * @throws {Error} when the pause menu, the save or the export does not do what a player sees it do
 */
async function keepSave(bot, page, sliceNumber) {
  const label = 'kept save after slice ' + sliceNumber;
  const { numbers: count, sum } = await bot.save(label);
  await bot.evaluate('(LF.input.press("pause", 1), LF.step(4))');
  if ((await bot.ui()).top !== 'pause') throw new Error(label + ': the pause menu did not open');
  const downloadWait = page.waitForEvent('download', { timeout: 8000 });
  await bot.act('export');
  const download = await downloadWait;
  const file = path.join(keepDir, classId + '-after-slice' + sliceNumber + '.wick.json');
  fs.copyFileSync(await download.path(), file);
  await bot.act('resume');
  await bot.evaluate('LF.step(4)');
  const buf = fs.readFileSync(file);
  JSON.parse(buf.toString('utf8'));
  return {
    slice: sliceNumber,
    file: repoPath(file),
    name: download.suggestedFilename(),
    bytes: buf.length,
    sha256: sha256hex(buf),
    room: count.room,
    level: count.level,
    xp: count.xp,
    playTime: sum ? sum.playTime : null,
  };
}

const { pw: playwright } = loadPlaywright();
// No MP3s beside a test build: the music falls back and the narration is silent; Chromium's own lines for a missing
// track or a missing narration file of a registered id are expected (as in e2e). Any other missing file is a problem.
const PAGE = { width: 960, height: 540, allowMissing: TRACK_IDS, allowMissingVoice: await voiceIds() };
const browser = await playwright.chromium.launch();
let code = 0;
const t0 = Date.now();
try {
  const opened = await openPage(browser, html, PAGE);
  await opened.page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 15000 });
  const evaluate = makeLF(opened.page);
  const bot = await makeBot(opened.page, evaluate, { heroClass: classId, shots });
  /** @type {unknown} */
  let err = null;
  const upto = args.slice ? parseInt(args.slice, 10) || 1 : 9;
  const slices = [Slices.sliceOne, Slices.sliceTwo, Slices.sliceThree, Slices.sliceFour]
    .filter((slice) => typeof slice === 'function')
    .slice(0, upto);
  let played = 0,
    keeping = false;
  /** @type {KeptSave[]} */
  const kept = [];
  try {
    for (const slice of slices) {
      await slice(bot);
      played++;
      if (keepOn) {
        keeping = true;
        kept.push(await keepSave(bot, opened.page, played));
        keeping = false;
      }
    }
  } catch (error) {
    err = error;
    code = 1;
  }
  /** @type {unknown} */
  let end = null;
  try {
    await evaluate('LF.step(0, true)');
    await opened.page.locator('#game').screenshot({ path: path.join(shots, classId + '-end.png') });
    end = await evaluate(
      '(function (s) { return { scene: s.scene, mode: s.mode, room: s.room, hero: s.hero ? { tx: s.hero.tx, ty: s.hero.ty, hp: s.hero.hp, maxHp: s.hero.maxHp, level: s.hero.level, xp: s.hero.xp, dead: s.hero.dead } : null, res: s.res, gear: s.gear, relics: s.relics, enemies: (s.enemies || []).map(function (e) { return e.kind + "@" + Math.floor(e.x / 40) + "," + Math.floor(e.y / 40); }), boss: s.boss, ui: s.ui ? s.ui.open : null, cutscene: s.cutscene, quests: s.quests, flags: s.flags }; })(LF.state())',
    );
  } catch (error) {
    end = { failed: String((error && /** @type {Error} */ (error).message) || error) };
  }
  const errors = /** @type {string[]} */ (
    await evaluate('LF.errors.map(function (e) { return e.type + ": " + e.msg; })').catch(() => ['(page gone)'])
  );
  const missing = /** @type {string[]} */ (await evaluate('LF.missing.slice()').catch(() => ['(page gone)']));
  const seen = await evaluate('window.__IB ? window.__IB.seen : null').catch(() => null);
  /** @type {Record<string, unknown>} the record written to play-<cls>.json */
  const record = {
    heroClass: classId,
    ok: !err,
    stopped: err ? String((err instanceof Error && err.message) || err).slice(0, 2000) : null,
    wallSeconds: Math.round((Date.now() - t0) / 1000),
    rooms: bot.rooms,
    fights: bot.fights,
    puzzles: bot.solved,
    saves: bot.saves,
    gates: bot.gates,
    deaths: bot.deaths || 0,
    talents: bot.talents || 0,
    tempers: bot.tempers || 0,
    ring: bot.ring || {},
    boss: bot.boss || {},
    ending: bot.ending || null,
    exported: bot.exported || null,
    endChecks: bot.endChecks || null,
    talentOrder: bot.talentOrder || null,
    loadPlace: bot.loadPlace || null,
    stalls: bot.stalls || [],
    botStalls: bot.botStalls || 0,
    loadPlaces: bot.loadPlaces || [],
    importOver: bot.importOver || null,
    saveLog: bot.saveLog || [],
    botWonWrong: bot.botWonWrong || [],
    blinks: bot.blinks || 0,
    slices: played,
    eased: bot.eased,
    seen,
    errors,
    missing,
    page: opened.rec.problems,
    end,
  };
  if (keepOn) record.kept = kept;
  fs.writeFileSync(path.join(outDir, 'play-' + classId + '.json'), JSON.stringify(record, null, 1) + '\n');
  console.log(
    'play: ' +
      classId +
      ' ' +
      (err
        ? (keeping ? 'STOPPED keeping the save after slice ' + played : 'STOPPED in slice ' + (played + 1)) +
          ': ' +
          String(record.stopped).split('\n')[0]
        : played + ' slice(s) played through') +
      ' in ' +
      record.wallSeconds +
      ' s; rooms ' +
      bot.rooms.join(' ') +
      '; falls ' +
      record.deaths +
      '; errors ' +
      errors.length +
      '; missing ' +
      missing.length +
      (opened.rec.problems.length ? '; page problems ' + opened.rec.problems.length : ''),
  );
  if (errors.length) console.log('  errors: ' + errors.slice(0, 6).join(' | '));
  if (missing.length) console.log('  missing: ' + missing.join(', '));
  if (opened.rec.problems.length) {
    console.log('  page: ' + opened.rec.problems.slice(0, 4).join(' | '));
    code = 1;
  }
  for (const eased of bot.eased) console.log('  eased: ' + eased);
  for (const keptSave of kept) {
    console.log(
      '  kept: ' +
        keptSave.file +
        ' (' +
        keptSave.name +
        ', ' +
        keptSave.bytes +
        ' bytes, sha256 ' +
        keptSave.sha256 +
        '; ' +
        keptSave.room +
        ', level ' +
        keptSave.level +
        ', xp ' +
        keptSave.xp +
        ')',
    );
  }
  if (err) console.log('  end: ' + JSON.stringify(end).slice(0, 700));
  await opened.context.close();
} finally {
  await browser.close();
}
process.exit(code);
