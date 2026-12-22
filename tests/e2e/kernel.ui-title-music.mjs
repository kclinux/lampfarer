// The title has its music on first boot. The audio kernel's step asks for the title track on the title scene once a
// key or a click has unlocked sound (src/audio/audio.js, the 'audio.update' cue); before that change nothing asked
// for it until a game had been played and left (Play.quitToTitle).
//
// A checkout has no MP3s, so in a build with the title score the built-in score must play, and it is MEASURED at the
// live output. A build without the score (--content kernel) has nothing to play: there the scenario proves only that
// the title stays silent, asks for no file and records nothing as missing.
//
// Wall-clock waits: the audio context runs on real time, not on the game's manual clock, so the waits below let real
// time pass for it. Each is bounded, and a failure says what was awaited.
import assert from 'node:assert/strict';
import { pageCaller, pollUntil, ran, read } from './lib/scenario.mjs';

/**
 * A pause of real time, for the audio context only (see the header).
 * @param {number} ms how long
 * @returns {Promise<void>} when it has passed
 */
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** How long a build without the score is watched for a stray request for a music file. */
const QUIET_MS = 200;

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @returns {Promise<import('./lib/scenario.mjs').ScenarioOutcome | undefined>} the parts that did not run, when some did not
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  /** @type {string[]} */
  const requests = [];
  page.on('request', (request) => {
    if (/\/music\/[^/]*$/.test(request.url())) requests.push(request.url().split('/').slice(-2).join('/'));
  });
  await evaluate('LF.manual(true)');
  /** @type {string[]} */
  const tracks = await read(evaluate, 'LF.registry().track || []');
  const hasScore = tracks.includes('title');
  /** @returns {Promise<string>} the scene that runs */
  const scene = async () =>
    /** @type {import('./lib/scenario.mjs').PageState} */ (await read(evaluate, 'LF.state()')).scene;
  const missingTracks = () => call((LF) => LF.missing.filter((/** @type {string} */ key) => /^track:/.test(key)));
  const missingBefore = await missingTracks();

  // ---- before any key: no context, no track, however long the title stands
  await evaluate('LF.step(90)');
  /** @type {import('./lib/scenario.mjs').AudioState} */
  let audioState = await read(evaluate, 'LF.extensions.audio.state()');
  assert.deepEqual(
    [await scene(), audioState.unlocked, audioState.contextState, audioState.music.current, requests],
    ['title', false, null, null, []],
    'silent before the first key',
  );

  // ---- one key press. Shift does nothing on the title: it is only the first raw input event.
  await page.keyboard.press('Shift');
  audioState = await read(evaluate, 'LF.extensions.audio.state()');
  assert.equal(audioState.unlocked, true, 'the key press unlocked sound');
  assert.equal(audioState.music.current, null, 'the track is asked for by the next step, not by the key itself');
  await evaluate('LF.step(1)');
  audioState = await read(evaluate, 'LF.extensions.audio.state()');
  assert.equal(await scene(), 'title', 'still on the title');

  if (!hasScore) {
    await evaluate('LF.step(60)');
    await wait(QUIET_MS);
    await evaluate('LF.step(2)');
    audioState = await read(evaluate, 'LF.extensions.audio.state()');
    assert.deepEqual(
      [audioState.music.current, audioState.music.kind, requests, await missingTracks()],
      [null, 'none', [], missingBefore],
      'a build without the title score stays silent and asks for nothing',
    );
    return ran(['kernel.ui-title-music: the title score playing (this build has no title score)']);
  }

  assert.equal(audioState.music.current, 'title', 'one step after the key press the title track is the current one');
  // The file is tried first and is not there; then the built-in score takes over. Wait for it to be sounding.
  let info = audioState.music,
    peak = 0;
  await pollUntil(
    async () => {
      await evaluate('LF.step(1)');
      info = await read(evaluate, 'LF.extensions.audio.Music.info()');
      const fileOn =
        info.kind === 'file' &&
        info.files.length === 1 &&
        info.files[0].state === 'play' &&
        info.files[0].paused.indexOf(false) >= 0;
      const synthOn = info.kind === 'synth' && info.synthActive >= 1;
      return fileOn || synthOn;
    },
    { timeoutMs: 8000, intervalMs: 16, what: 'a track playing on the title after one key press' },
  );
  assert.equal(info.current, 'title');
  if (info.kind === 'synth') {
    assert.deepEqual(info.failed, ['title'], 'the file was tried and found absent');
    assert.deepEqual(
      requests.filter((url) => url !== 'music/title.mp3'),
      [],
      'only the title file was asked for: ' + requests.join(', '),
    );
    assert.ok(requests.length >= 1, 'the title file was asked for after the key press');
    // The score reaches the live output (an analyser at the end of the chain; the fade-in takes about a second).
    // At most 200 reads 20 ms of real time apart.
    await evaluate('LF.extensions.audio.livePeak()');
    for (let i = 0; i < 200 && peak < 0.01; i++) {
      await evaluate('LF.step(1)');
      await wait(20);
      peak = Math.max(peak, await read(evaluate, 'LF.extensions.audio.livePeak()'));
    }
    assert.ok(peak >= 0.01, 'the title score reaches the live output: peak ' + peak);
  }
  audioState = await read(evaluate, 'LF.extensions.audio.state()');
  assert.deepEqual([audioState.contextState, audioState.music.current, await scene()], ['running', 'title', 'title']);
  // It goes on: about a second of real time later (60 steps, 16 ms apart) it is still the title track, still
  // sounding, and nothing was recorded as missing.
  for (let i = 0; i < 60; i++) {
    await evaluate('LF.step(1)');
    await wait(16);
  }
  info = await read(evaluate, 'LF.extensions.audio.Music.info()');
  assert.deepEqual(
    [info.current, info.kind === 'synth' ? info.synthActive >= 1 : info.files[0].state === 'play'],
    ['title', true],
    'still playing',
  );
  assert.deepEqual(await missingTracks(), missingBefore, 'nothing new on the missing list');
  if (process.env.LF_AUDIO_REPORT) {
    console.log('title music: ' + info.kind + ', live peak ' + peak.toFixed(3) + ', requests ' + requests.join(', '));
  }
  return ran([]);
}
