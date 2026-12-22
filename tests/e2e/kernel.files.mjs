// The file seam in a real browser (src/core/platform/files-web.js), which the unit stage can only run behind a
// stand-in. Here Export is a real download and Import a real file chooser, in Chromium, offline, under the
// page policy: the name the browser is given, the text in the file, the release of the object URL, the size test
// before any read, every reason Import can answer with, the confirm question with No in front and nothing written
// before the answer, and files of the hostile corpus through the door a hostile file really comes in by.
// Uses only zz_kernel_* content and slots 2 and 3 of the debug keys; both are erased at the end.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXPORT_NAME } from '../../src/core/platform/files-web.js';
import { need, pageCaller, gameCaller, importAnsweredOrAsks, read } from './lib/scenario.mjs';

/** @typedef {{ ok: boolean, reason?: string, fixes?: number }} ImportAnswer what Import answered (`LF.save.lastImport`) */
/**
 * The counters the scenario keeps on the file seam in the page: object URLs made and released, files read, and the
 * URLs still live.
 * @typedef {{ made: number, revoked: number, reads: number, live: Set<string> }} SeamCount
 */
/** @typedef {typeof window & { zzSeam: SeamCount }} WatchedWindow the page's window with the counters on it */

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), '../unit/fixtures');
const CAP = 262144;
// How long to wait for an answer after the chooser closes with no file. A browser need not tell the page at all, so
// the end of this window with no answer is an accepted outcome, not a failure.
const NO_FILE_WAIT_MS = 1500;

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @param {import('./lib/scenario.mjs').OpenedPage} options the page as the runner opened it, with its request recorder
 */
export async function run(page, evaluate, options) {
  const recorded = options.rec;
  const call = pageCaller(evaluate);
  const game = gameCaller(evaluate);
  const requests = recorded.requests.length;
  const keys = () =>
    page.evaluate(() => {
      /** @type {Record<string, string>} */
      const out = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = /** @type {string} */ (localStorage.key(i)); // i is below the length
        if (/^lf1d\.slot/.test(key)) out[key.slice(5)] = /** @type {string} */ (localStorage.getItem(key)); // the key is there
      }
      return out;
    });
  // Counters on the three calls of the seam that leave a trace nowhere else. The page's own code is not changed.
  await page.evaluate(() => {
    /** @type {SeamCount} */
    const seam = { made: 0, revoked: 0, reads: 0, live: new Set() };
    /** @type {WatchedWindow} */ (window).zzSeam = seam;
    const make = URL.createObjectURL.bind(URL),
      drop = URL.revokeObjectURL.bind(URL),
      readText = FileReader.prototype.readAsText;
    URL.createObjectURL = function (blob) {
      const url = make(blob);
      seam.made++;
      seam.live.add(url);
      return url;
    };
    URL.revokeObjectURL = function (url) {
      seam.revoked++;
      seam.live.delete(url);
      drop(url);
    };
    FileReader.prototype.readAsText = function (/** @type {Blob} */ file) {
      seam.reads++;
      return readText.call(this, file);
    };
  });
  const seam = () =>
    page.evaluate(() => {
      const watched = /** @type {WatchedWindow} */ (window).zzSeam;
      return { made: watched.made, revoked: watched.revoked, reads: watched.reads, live: watched.live.size };
    });

  assert.equal(await evaluate('LF.save.health()'), 'ok', 'storage works in this browser');
  await evaluate('(LF.save.erase(1), LF.save.erase(1), LF.save.erase(2), LF.save.erase(2))');
  assert.equal(
    await evaluate('(LF.manual(true), LF.newGame({ seed: 11, room: "zz_kernel_court", slot: 1, name: "Filer" }))'),
    true,
  );
  await evaluate('(LF.step(10), LF.grant({ res: { glim: 123 } }))');
  assert.equal(await evaluate('LF.save.write("manual")'), true);
  const stored = (await keys()).slot1;
  assert.ok(typeof stored === 'string' && stored.length > 200);

  // ---------------------------------------------------------------- Export: a real download
  /**
   * Runs an export in the page and takes the download it starts.
   * @param {string} expression the expression that exports, true when it did
   * @returns {Promise<{ name: string, text: string, url: string }>} the file's suggested name, its text and its URL
   */
  async function download(expression) {
    const [got, ok] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), evaluate(expression)]);
    assert.equal(ok, true, expression);
    const file = await got.path();
    return { name: got.suggestedFilename(), text: fs.readFileSync(file, 'utf8'), url: got.url() };
  }
  const exported = await download('LF.save.exportSlot(1)');
  assert.match(exported.name, EXPORT_NAME, 'the browser is given a name of the accepted shape');
  assert.match(
    exported.name,
    /^lampfarer-slot2-20[0-9]{6}-[0-9]{4}\.wick\.json$/,
    'slot 2, with the date and time: ' + exported.name,
  );
  assert.ok(!/Filer/i.test(exported.name), 'nothing of the save is in the name');
  assert.match(exported.url, /^blob:/, 'the file comes from an object URL of the page itself');
  assert.equal(
    exported.text.replace(/,"check":"[0-9a-f]{8}"\}$/, '}'),
    stored,
    'the file is the stored text plus the check line',
  );
  assert.notEqual(exported.text, stored);
  assert.equal(JSON.parse(exported.text).hero.name, 'Filer');
  // The game in play, when it has moved on from the stored copy.
  await evaluate('LF.grant({ res: { glim: 5 } })');
  const live = await download('LF.save.exportSlot(1, "live")');
  assert.match(live.name, EXPORT_NAME);
  assert.match(live.text, /,"check":"[0-9a-f]{8}"\}$/);
  assert.deepEqual([JSON.parse(exported.text).res.glim, JSON.parse(live.text).res.glim], [123, 128]);
  // A damaged slot goes out as plain text, both raw copies untouched.
  await page.evaluate(() => {
    localStorage.setItem('lf1d.slot2', 'not a save <b>at all</b>');
    localStorage.setItem('lf1d.slot2.bak', '{"half":');
  });
  const damaged = await download('LF.save.exportSlot(2, "damaged")');
  assert.match(damaged.name, EXPORT_NAME);
  assert.match(damaged.name, /^lampfarer-slot3-damaged-20[0-9]{6}-[0-9]{4}\.txt$/);
  assert.ok(damaged.text.includes('not a save <b>at all</b>') && damaged.text.includes('{"half":'));
  // What cannot be exported asks the browser for nothing.
  const before = await seam();
  for (const expression of [
    'LF.save.exportSlot(2)',
    'LF.save.exportSlot(2, "pre")',
    'LF.save.exportSlot(1, "pre")',
    'LF.save.exportSlot(1, "nonsense")',
    'LF.save.exportSlot(7)',
    'LF.save.exportSlot(-1, "live")',
  ]) {
    assert.equal(await evaluate(expression), false, expression);
  }
  assert.equal((await seam()).made, before.made, 'no object URL was made for a refused export');
  assert.equal(before.made, 3);
  assert.equal(
    await page.evaluate(() => document.querySelectorAll('a, input').length),
    0,
    'no link or input element is left in the page',
  );
  await evaluate('(LF.save.erase(2), LF.save.erase(2))');
  assert.deepEqual(Object.keys(await keys()).sort(), ['slot1']);

  // ---------------------------------------------------------------- Import: a real file chooser
  // The hook queues the picker for the next key or click (a browser opens a chooser only for a person's action).
  /** @type {string | null} */
  let accept = null,
    /** @type {boolean | null} */
    multiple = null;
  /**
   * Starts Import on a slot and picks a file in the real chooser, or none.
   * @param {number} slot the slot index
   * @param {{ name: string, mimeType: string, buffer: Buffer } | null} file the file to pick, or null to pick none
   */
  async function choose(slot, file) {
    await game((LF, slotIndex) => {
      LF.save.lastImport = null;
      return LF.save.importSlot(slotIndex);
    }, slot);
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 10000 }),
      page.click('canvas', { position: { x: 6, y: 6 } }),
    ]);
    if (accept === null) {
      accept = await fileChooser.element().getAttribute('accept');
      multiple = fileChooser.isMultiple();
    }
    await fileChooser.setFiles(file === null ? [] : file);
  }
  /**
   * Waits for Import to answer or to ask.
   * @returns {Promise<ImportAnswer | 'asks'>} the answer Import gave, or 'asks' when the confirm question is up
   *   (nothing answered yet)
   */
  async function outcome() {
    await page.waitForFunction(importAnsweredOrAsks, null, { timeout: 10000 });
    /** @type {ImportAnswer | null} */
    const answer = await read(evaluate, 'LF.save.lastImport');
    return answer === null ? 'asks' : answer;
  }
  /**
   * Answers the confirm question.
   * @param {string} id the button: yes or no
   * @returns {Promise<ImportAnswer>} what Import answered then
   */
  const answer = async (id) => {
    await evaluate('LF.step(2)');
    assert.equal(await game((LF, choice) => LF.ui.activate(choice), id), true);
    await evaluate('LF.step(3)');
    return read(evaluate, 'LF.save.lastImport');
  };
  const buf = (/** @type {string} */ text) => ({
    name: 'picked.json',
    mimeType: 'application/json',
    buffer: Buffer.from(text, 'utf8'),
  });
  /** @type {(text: string, width: number) => string} */
  const pad = (text, width) => text + ' '.repeat(width - Buffer.byteLength(text, 'utf8'));

  // Sizes: the test comes before the read. An empty file and one byte over the cap are never read. The empty
  // one is "not a save" (as an empty text is everywhere else), the large one "too big".
  const reads = (await seam()).reads;
  await choose(2, buf(''));
  assert.deepEqual(await outcome(), { ok: false, reason: 'not_json' }, '0 bytes');
  await choose(2, buf(pad(exported.text, CAP + 1)));
  assert.deepEqual(await outcome(), { ok: false, reason: 'too_big' }, '262,145 bytes');
  assert.equal((await seam()).reads, reads, 'neither file was read');
  assert.equal(accept, '.json,application/json');
  assert.equal(multiple, false, 'one file at a time');
  // Exactly the cap: read whole, and it is a save, so the question comes up.
  await choose(2, buf(pad(exported.text, CAP)));
  assert.equal(await outcome(), 'asks', '262,144 bytes are read');
  assert.equal((await seam()).reads, reads + 1);
  assert.equal((await answer('no')).reason, 'canceled');
  // A file of the cap in bytes that is not a save at all.
  await choose(2, buf('x'.repeat(CAP)));
  assert.deepEqual(await outcome(), { ok: false, reason: 'not_json' });
  await choose(2, buf('this is not JSON'));
  assert.deepEqual(await outcome(), { ok: false, reason: 'not_json' });
  await choose(2, buf('{"a":1}'));
  assert.deepEqual(await outcome(), { ok: false, reason: 'not_save' });
  await choose(2, {
    name: 'picture.png',
    mimeType: 'image/png',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0xff, 0xfe]),
  });
  const picture = await outcome();
  assert.ok(picture !== 'asks', 'a file that is not text is not asked about');
  assert.equal(picture.ok, false, 'a file that is not text is refused');
  assert.deepEqual(Object.keys(await keys()).sort(), ['slot1'], 'nothing was written for any refused file');
  assert.equal(await evaluate('LF.state().ui.open.indexOf("confirm")'), -1, 'and nothing was asked');

  // The exported file, back in: the question first, the focus on No, nothing written until Yes.
  await choose(2, buf(exported.text));
  assert.equal(await outcome(), 'asks');
  await evaluate('LF.step(2)');
  /** @type {import('./lib/scenario.mjs').UiSnapshot} */
  const ui = await read(evaluate, 'LF.state().ui');
  assert.deepEqual(
    [ui.top, ui.modal, ui.focused],
    ['confirm', true, 'no'],
    'the confirm question is up with the focus on No',
  );
  assert.deepEqual(Object.keys(await keys()).sort(), ['slot1'], 'nothing is written before the answer');
  assert.deepEqual(await answer('no'), { ok: false, reason: 'canceled' });
  assert.deepEqual(Object.keys(await keys()).sort(), ['slot1'], 'No writes nothing');
  await choose(2, buf(exported.text));
  assert.equal(await outcome(), 'asks');
  assert.deepEqual(await answer('yes'), { ok: true, fixes: 0 });
  let kept = await keys();
  assert.equal(kept.slot2, stored, 'Yes writes the save the file held, and only that');
  /** @type {(import('../../src/game/save.js').SlotSummary | null)[]} */
  const sums = await read(evaluate, 'LF.save.summaries()');
  assert.equal(need(sums[2], 'the summary of slot 3').name, 'Filer');
  // The live export imports as cleanly, over the game just imported (the question names a replacement).
  await choose(2, buf(live.text));
  assert.equal(await outcome(), 'asks');
  assert.deepEqual(await answer('yes'), { ok: true, fixes: 0 });
  kept = await keys();
  assert.equal(JSON.parse(kept.slot2).res.glim, 128);
  assert.equal(kept['slot2.bak'], stored, 'the save it replaced is the backup');
  // A file changed by hand still loads if it is a save; the repair is counted for the question.
  await choose(2, buf(exported.text.replace('"glim":123', '"glim":-9')));
  assert.equal(await outcome(), 'asks');
  assert.deepEqual(await answer('yes'), { ok: true, fixes: 1 });
  assert.equal(JSON.parse((await keys()).slot2).res.glim, 0);
  // Closing the chooser without a file: Import answers "canceled" (where the browser tells the page at all).
  await choose(2, null);
  let quiet;
  const canceled = await Promise.race([
    outcome(),
    new Promise((done) => {
      quiet = setTimeout(() => done('no event'), NO_FILE_WAIT_MS);
    }),
  ]);
  clearTimeout(quiet);
  assert.ok(
    canceled === 'no event' || (canceled.ok === false && canceled.reason === 'canceled'),
    JSON.stringify(canceled),
  );

  // ---------------------------------------------------------------- the hostile corpus, through the picker
  /** @type {Record<string, [string, string]>} each file's two recorded results */
  const expected = JSON.parse(fs.readFileSync(path.join(FIX, 'hostile-expected.json'), 'utf8'));
  await evaluate('(LF.save.erase(2), LF.save.erase(2))');
  let refused = 0,
    asked = 0,
    big = 0;
  const names = Object.keys(expected).sort(),
    bytesOf = (/** @type {string} */ name) => fs.readFileSync(path.join(FIX, 'hostile', name));
  /**
   * The browser's reader drops one byte-order mark before the page sees the text. So a file that starts with one
   * is, to the save module, the file without it: the recorded result of that twin is the one to expect.
   * @param {string} name the file's name
   * @param {Buffer} bytes the file's bytes
   * @returns {string} the result to expect when the file is picked
   */
  function wanted(name, bytes) {
    if (!(bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)) return expected[name][1];
    const rest = bytes.subarray(3);
    if (rest.length === 0) return 'not_json';
    const twin = names.find((other) => bytesOf(other).equals(rest));
    return expected[twin === undefined ? name : twin][1];
  }
  // Through the picker go the files the seam itself can treat differently (a byte-order mark, bytes that are not
  // plain ASCII, a size over the cap) and two files of every recorded result. What the save module makes of each
  // text is proved for all 163 by the unit stage, and through real storage by kernel.save.mjs.
  const perResult = new Map();
  const picked = names.filter((name) => {
    const bytes = bytesOf(name);
    let odd = bytes.length > CAP || bytes.length === 0;
    for (let i = 0; i < bytes.length && !odd; i++) if (bytes[i] === 0 || bytes[i] > 126) odd = true;
    const count = perResult.get(expected[name][1]) || 0;
    perResult.set(expected[name][1], count + 1);
    return odd || count < 2;
  });
  for (const name of picked) {
    const bytes = bytesOf(name);
    const want = wanted(name, bytes).split(' ')[0];
    if (bytes.length > CAP) {
      // over the cap in bytes: the seam refuses it unread, whatever it holds
      const readsNow = (await seam()).reads;
      await choose(2, { name, mimeType: 'application/json', buffer: bytes });
      assert.deepEqual(await outcome(), { ok: false, reason: 'too_big' }, name);
      assert.equal((await seam()).reads, readsNow, name + ' was not read');
      refused++;
      big++;
      continue;
    }
    await choose(2, { name, mimeType: 'application/json', buffer: bytes });
    const got = await outcome();
    if (want === 'ok') {
      assert.equal(
        got,
        'asks',
        name + ': a file that loads is asked about, never written unasked (' + JSON.stringify(got) + ')',
      );
      assert.deepEqual(Object.keys(await keys()).sort(), ['slot1'], name);
      assert.equal((await answer('no')).reason, 'canceled', name);
      asked++;
    } else {
      assert.ok(got !== 'asks', name + ' is not asked about');
      assert.equal(got.ok, false, name);
      assert.equal(got.reason, want, name + ': ' + JSON.stringify(got));
      refused++;
    }
  }
  assert.equal(asked + refused, picked.length);
  assert.ok(asked >= 10 && refused >= 10 && big > 0, [asked, refused, big].join(' '));
  assert.deepEqual(Object.keys(await keys()).sort(), ['slot1'], 'the corpus left nothing in storage');
  assert.equal(
    await page.evaluate(() => Object.keys(Object.prototype).length + Object.keys(Array.prototype).length),
    0,
    'the built-in prototypes are untouched',
  );
  assert.equal(await page.evaluate(() => /** @type {Record<string, unknown>} */ ({}).polluted), undefined);

  // ---------------------------------------------------------------- what is left behind
  await page.waitForFunction(() => /** @type {WatchedWindow} */ (window).zzSeam.live.size === 0, null, {
    timeout: 10000,
  });
  const end = await seam();
  assert.deepEqual([end.made, end.revoked, end.live], [3, 3, 0], 'every object URL made for a download was released');
  assert.equal(
    await page.evaluate(() => document.querySelectorAll('a, input').length),
    0,
    'no link or input element is left in the page',
  );
  // The recorder: nothing was asked for but the room's own music file, next to the page. A download from an
  // object URL is not a request to anywhere.
  const extra = recorded.requests.slice(requests);
  assert.deepEqual(
    extra.filter((url) => !(url.startsWith(options.base + 'music/') && url.endsWith('.mp3'))),
    [],
    'the request recorder saw no request the file seam made',
  );
  assert.deepEqual(recorded.problems, [], 'and no problem');
  assert.deepEqual(
    await call((LF) =>
      LF.errors
        .filter((/** @type {{ type: string, msg: string }} */ error) => error.type !== 'log.warn')
        .map((/** @type {{ type: string, msg: string }} */ error) => error.type + ': ' + error.msg),
    ),
    [],
  );
  assert.equal(await evaluate('LF.state().mode'), 'playing', 'the running game was not disturbed');
  await evaluate('(LF.save.erase(1), LF.save.erase(1), LF.save.erase(2), LF.save.erase(2))');
  console.log(
    '      files e2e: 3 downloads; through the picker ' +
      picked.length +
      ' corpus files (' +
      asked +
      ' asked about, ' +
      refused +
      ' refused, ' +
      big +
      ' over the cap unread)',
  );
}
