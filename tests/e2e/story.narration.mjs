// Narration with real files, in a real browser (ARCHITECTURE 3.10 and 4.3). The gate's own build has no narration
// files (they are not in git), so this scenario copies the debug page into a scratch folder under out/ and puts
// silent stub MP3s beside it for two lines: nar_intro_01 (4 s, longer than its painting line's own time) and
// nar_arrival_01. Every other narration file is missing there, as on a checkout. Through the real title screen
// and the real intro, it checks:
//   - the stub is asked for as voice/<id>.mp3, plays in the browser's own audio element, and while it sounds
//     lowers the music to 0.2, the ambience to 0.4 and the effects to 0.15 (VOICE in src/audio/voice.js); the
//     music is back to 1 after the hold that follows the line (4.5 s of real time, then a 1 s release);
//   - the pause menu pauses the narrator and closing it resumes it;
//   - the painting's next line waits for the voice (the game run far past the line's time in no real time), and
//     comes as soon as the file has ended;
//   - a skip stops the narrator at once;
//   - each stub was read to its end (a finished request, proved, not inferred from the absence of a failure);
//   - every failed request is a file that is really missing (net::ERR_FILE_NOT_FOUND) for a registered narration id
//     or a music track; no page error. A failure message names each request and the browser's error text.
// Order matters: the scenario waits for a stub's read to finish before it pauses or skips the line, so its own
// pause or skip cannot cancel a read still in flight (on a busy machine that once showed up as a failed request).
// The scratch folder and the files are removed at the end (only what this scenario wrote).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { silentMp3 } from '../../tools/lib/mp3.mjs';
import { makeLF } from '../../tools/lib/browser.mjs';
import { voiceIds } from '../../tools/lib/content-list.mjs';
import { ROOT } from '../../tools/lib/util.mjs';
import { DEBUG_PAGE } from '../../tools/lib/product.mjs';
import { pageCaller, groupCaller, pollUntil, loggedErrors } from './lib/scenario.mjs';
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['story', 'ui'];

// The browser's own audio element plays the files on real time, so the waits below poll real time, each with a
// deadline and a message that names what was awaited.
const STEPS_PER_SECOND = 60; // the game's fixed step (FIXED_STEP = 1 / 60)
const MP3_FRAME_SECONDS = 1152 / 44100; // one frame of the silent stub (MPEG-1 Layer III, 44.1 kHz)
const STUB_SECONDS = 4; // still playing after the game is stepped 6 s on in a moment
const STUB_FRAMES = Math.ceil(STUB_SECONDS / MP3_FRAME_SECONDS);
const POLL_MS = 25;
const NOT_FOUND = 'net::ERR_FILE_NOT_FOUND';
const LINE_ONE = 'Listen. This is how we tell it in Hearthglade.';

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @param {import('./lib/scenario.mjs').OpenedPage} options the page as the runner opened it, with its request recorder
 */
export async function run(page, evaluate, options) {
  const ids = await voiceIds();
  assert.ok(
    ids.includes('nar_intro_01') && ids.includes('nar_intro_02') && ids.includes('nar_arrival_01'),
    'the narration ids are registered',
  );
  // ---- the scratch copy
  const out = path.join(ROOT, 'out');
  fs.mkdirSync(out, { recursive: true });
  const dir = fs.mkdtempSync(path.join(out, 'narration-e2e-'));
  /** @type {string[]} */
  const written = [];
  /** @type {(relativePath: string, buf: Buffer) => string} */
  const put = (relativePath, buf) => {
    const filePath = path.join(dir, relativePath);
    fs.writeFileSync(filePath, buf);
    written.push(filePath);
    return filePath;
  };
  const html = put(path.basename(DEBUG_PAGE), fs.readFileSync(fileURLToPath(page.url())));
  fs.mkdirSync(path.join(dir, 'voice'));
  put('voice/nar_intro_01.mp3', silentMp3(STUB_FRAMES));
  put('voice/nar_arrival_01.mp3', silentMp3(STUB_FRAMES));
  const tab = await options.context.newPage();
  // The recorder: every request, every finished one, every failed one with the browser's own reason.
  /** @type {{ requests: string[], finished: string[], failed: { url: string, error: string }[], errors: string[] }} */
  const seen = { requests: [], finished: [], failed: [], errors: [] };
  tab.on('request', (request) => seen.requests.push(request.url()));
  tab.on('requestfinished', (request) => seen.finished.push(request.url()));
  tab.on('requestfailed', (request) => {
    const failure = request.failure();
    seen.failed.push({ url: request.url(), error: failure ? failure.errorText : 'unknown' });
  });
  tab.on('pageerror', (error) => seen.errors.push(String(error && error.message)));
  const base = pathToFileURL(dir).href + '/';
  const INTRO = base + 'voice/nar_intro_01.mp3',
    ARRIVAL = base + 'voice/nar_arrival_01.mp3';
  const short = (/** @type {string} */ url) => url.slice(base.length);
  const failures = () =>
    seen.failed.map((failure) => short(failure.url) + ' (' + failure.error + ')').join(', ') || 'none';
  // Waits until the browser has read the whole file: a finished request for that URL.
  /** @type {(url: string, ms: number) => Promise<void>} */
  const readToEnd = (url, ms) =>
    pollUntil(() => seen.finished.includes(url), {
      timeoutMs: ms,
      intervalMs: POLL_MS,
      what: 'a finished request for ' + short(url),
    }).catch((error) => {
      throw new Error(error.message + '; failed requests: ' + failures());
    });
  try {
    await tab.goto(pathToFileURL(html).href);
    await tab.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 10000 });
    const tabLf = makeLF(tab);
    const call = pageCaller(tabLf);
    const audioCall = groupCaller(tabLf, 'audio');
    // Polls `fn(LF)` in the page until it is true, letting the audio engine update between two reads.
    /** @type {(fn: (LF: import('./lib/scenario.mjs').GroupApi<'audio'>) => unknown, ms: number, what: string) => Promise<void>} */
    const until = (fn, ms, what) =>
      pollUntil(
        async () => {
          if (await audioCall(fn)) return true;
          await tabLf('LF.extensions.audio.update()');
          return false;
        },
        { timeoutMs: ms, intervalMs: POLL_MS, what },
      );
    await tabLf('LF.manual(true)');
    await tabLf('LF.step(2, true)');
    // New Game with a real key: the first raw input event, which lets sound start. Then Begin: the intro runs.
    await tab.keyboard.down('Enter');
    await tabLf('LF.step(2)');
    await tab.keyboard.up('Enter');
    await tabLf('LF.step(4, true)');
    assert.equal(await tabLf('LF.state().ui.top'), 'create', 'New Game opens character creation');
    assert.equal(await tabLf('LF.ui.activate("begin")'), true);
    await tabLf('LF.step(3)');
    assert.equal(await tabLf('LF.state().cutscene'), 'cs_intro');
    assert.equal(await tabLf('LF.extensions.audio.state().unlocked'), true, 'sound is unlocked');
    // ---- line one: its file plays, and the music is lowered while it sounds
    await call((LF, steps) => LF.step(steps), STEPS_PER_SECOND); // 1 s: past the line's `at` (0.5 s)
    await until((LF) => LF.extensions.audio.Voice.playing, 5000, 'the narration file to play');
    assert.ok(seen.requests.includes(INTRO), 'asked for as voice/<id>.mp3');
    await readToEnd(INTRO, 5000);
    await until(
      (LF) => {
        const audio = LF.extensions.audio;
        const live = audio.state();
        return (
          Math.abs(audio.Music.info().duck - 0.2) < 0.01 &&
          Math.abs(live.bedLevel - 0.4) < 0.01 &&
          Math.abs(live.fxLevel - 0.15) < 0.01
        );
      },
      2000,
      'the music, the ambience and the effects to be lowered to 0.2, 0.4 and 0.15',
    );
    // ---- the pause menu pauses it; closing the menu resumes it
    await tabLf('(LF.input.press("pause", 1), LF.step(3))');
    assert.equal(await tabLf('LF.state().ui.top'), 'pause');
    await until(
      (LF) => !LF.extensions.audio.Voice.playing && LF.extensions.audio.Voice.busy('nar_intro_01'),
      2000,
      'the narrator to pause and still be waited for',
    );
    assert.equal(await tabLf('LF.ui.activate("resume")'), true);
    await tabLf('LF.step(3)');
    await until((LF) => LF.extensions.audio.Voice.playing, 3000, 'the narrator to go on');
    // ---- the next line waits for the voice: 6 s of game time pass in a moment of real time
    await call((LF, steps) => LF.step(steps), 6 * STEPS_PER_SECOND);
    assert.equal(await tabLf('LF.extensions.audio.Voice.busy("nar_intro_01")'), true, 'the 4 s file is still playing');
    const snap = () => /** @type {Promise<{ caption: string }>} */ (tabLf('LF.cutscene()'));
    const firstSnap = await snap();
    assert.equal(firstSnap.caption, LINE_ONE, 'line two (due at 4.8 s) has not come: ' + firstSnap.caption);
    await until((LF) => !LF.extensions.audio.Voice.busy('nar_intro_01'), 8000, 'the file to end');
    await tabLf('LF.step(2)');
    const secondSnap = await snap();
    assert.ok(/^For an age/.test(secondSnap.caption), 'line two comes once the file has ended: ' + secondSnap.caption);
    await until(
      (LF) => Math.abs(LF.extensions.audio.Music.info().duck - 1) < 0.01,
      10000,
      'the music to come back up after the hold',
    );
    // ---- the arrival caption: its file plays; a skip stops it at once
    await tabLf('LF.skipCutscene()');
    await tabLf('LF.step(2)');
    assert.equal(await tabLf('LF.state().cutscene'), 'cs_arrival');
    // The caption comes after the letterbox and a 2.4 s camera move: step until its voice is loaded (10 s at most).
    for (let i = 0; i < STEPS_PER_SECOND && !(await tabLf('LF.extensions.audio.Voice.busy("nar_arrival_01")')); i++) {
      await tabLf('LF.step(10)');
    }
    await until((LF) => LF.extensions.audio.Voice.playing, 5000, 'the arrival narration to play');
    await readToEnd(ARRIVAL, 5000);
    await tabLf('LF.skipCutscene()');
    assert.deepEqual(
      [
        await tabLf('LF.extensions.audio.Voice.playing'),
        await tabLf('LF.extensions.audio.Voice.busy("nar_arrival_01")'),
      ],
      [false, false],
      'a skip stops the narrator',
    );
    // ---- what the page asked for and missed
    const listed = new Set(ids.map((id) => base + 'voice/' + id + '.mp3'));
    const missingOk = (/** @type {{ url: string, error: string }} */ failure) =>
      failure.error === NOT_FOUND &&
      failure.url !== INTRO &&
      failure.url !== ARRIVAL &&
      (listed.has(failure.url) || /^music\/[a-z0-9_]+\.mp3$/.test(short(failure.url)));
    assert.deepEqual(
      seen.failed.filter((failure) => !missingOk(failure)),
      [],
      'every failed request is a missing narration file of a registered id or a missing track; failed: ' + failures(),
    );
    assert.ok(seen.finished.includes(INTRO) && seen.finished.includes(ARRIVAL), 'both stubs were read to their end');
    assert.ok(
      seen.failed.some((failure) => failure.url === base + 'voice/nar_intro_02.mp3' && failure.error === NOT_FOUND),
      "the next line's file, which is not there, was asked for and missed",
    );
    console.log(
      'e2e: story.narration: ' +
        seen.finished.filter((url) => url === INTRO || url === ARRIVAL).length +
        ' stub reads finished; failed requests: ' +
        failures(),
    );
    assert.deepEqual(seen.errors, [], 'no page error');
    assert.deepEqual(await loggedErrors(tabLf), []);
  } finally {
    await tab.close().catch(() => {});
    for (const file of written.reverse()) {
      try {
        fs.unlinkSync(file);
      } catch {
        // already gone: nothing to remove
      }
    }
    try {
      fs.rmdirSync(path.join(dir, 'voice'));
      fs.rmdirSync(dir);
    } catch {
      // not empty: something else was written there, so it is left for a person to look at
    }
  }
}
