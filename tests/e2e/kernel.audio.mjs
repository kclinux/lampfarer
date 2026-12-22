// Audio in a real browser (ARCHITECTURE 3.10). Uses only zz_kernel_* content and one silent stub file.
// Nobody can listen in the test container. Sound is proved by MEASUREMENT: the real chain and the real
// players are rendered on an offline context (LF.extensions.audio.render) and the samples are measured; the
// live context is checked for what can be read from it (state, gains, an analyser peak, element volumes).
// Levels are dBFS: 0 dB is full scale. Set LF_AUDIO_REPORT=1 to print the measured numbers.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { silentMp3 } from '../../tools/lib/mp3.mjs';
import { pageCaller, groupCaller, pollUntil, loggedErrors, read, need } from './lib/scenario.mjs';

/** @typedef {import('./lib/scenario.mjs').AudioRender} AudioRender */
/** @typedef {import('./lib/scenario.mjs').AudioState} AudioState */
/** @typedef {import('./lib/scenario.mjs').MusicInfo} MusicInfo */

// The live parts read the audio thread, which runs on real time: the audio module is updated and read again every
// POLL_MS until what is awaited has happened or the wait's own deadline passes.
const POLL_MS = 16;
const wait = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** @type {(actual: number, expected: number, tolerance: number, what: string) => void} */
const near = (actual, expected, tolerance, what) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    what + ': ' + actual + ' is not within ' + tolerance + ' of ' + expected,
  );
const toDecibels = (/** @type {number} */ x) => (x > 0 ? Math.round(200 * Math.log10(x)) / 10 : -200);
// A steady tone as a track: one sine note held for the whole loop, no reverb. 0.5 (instrument) x 0.4 (voice).
const drone = (/** @type {number} */ midi) => ({
  bpm: 60,
  bars: 16,
  stepsPerBar: 16,
  voices: [{ instrument: 'zz_kernel_sine', volume: 0.4, reverb: 0, notes: [[0, 0, midi, 256, 1]] }],
});

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  // The game stands still: the click below is only there to be the first raw input event, it must not start a game.
  const call = pageCaller(evaluate);
  const audio = groupCaller(evaluate, 'audio');
  await evaluate('LF.manual(true)');
  /** @type {Record<string, unknown>} */
  const report = {}; // the numbers, for LF_AUDIO_REPORT
  /**
   * Renders the audio chain offline in the page.
   * @param {Record<string, unknown>} spec what to render (LF.extensions.audio.render)
   * @returns {Promise<AudioRender>} the render
   */
  const render = (spec) => audio((LF, soundSpec) => LF.extensions.audio.render(soundSpec), spec);
  // Lets the audio clock run for ms of real time, updating the audio module as play would (fades and ducks are
  // scheduled on the audio thread, which the game's manual clock does not move).
  const pump = async (/** @type {number} */ ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      await evaluate('LF.extensions.audio.update()');
      await wait(POLL_MS);
    }
  };
  /**
   * Waits until fn(LF, ...args) gives a truthy value, updating the audio module before each read; resolves to it.
   * @template [T=unknown]
   * @param {(LF: import('./lib/scenario.mjs').GroupApi<'audio'>, ...args: unknown[]) => unknown} fn what is read in
   *   the page, where the audio helpers are there
   * @param {number} ms the deadline in milliseconds
   * @param {string} what a phrase naming what is awaited, for the failure message
   * @param {...unknown} args the JSON values fn is given after the debug API
   * @returns {Promise<T>} fn's first truthy value, in the shape the caller states
   */
  const until = async (fn, ms, what, ...args) => {
    /** @type {T | undefined} */
    let value;
    await pollUntil(
      async () => {
        await evaluate('LF.extensions.audio.update()');
        value = await audio(fn, ...args);
        return !!value;
      },
      { timeoutMs: ms, intervalMs: POLL_MS, what },
    );
    return /** @type {T} */ (value); // set by the check that held
  };
  // The fallbacks of sound: the page may be running other things of its own meanwhile, which are not this test's.
  /** @type {() => Promise<string[]>} */
  const soundMissing = () =>
    call((LF) =>
      LF.missing.filter((/** @type {string} */ key) => /^(sfx|instrument|track|ambience|voice):/.test(key)).sort(),
    );
  const missingBefore = await soundMissing();
  /** @type {string[]} */
  const musicRequests = [];
  page.on('request', (request) => {
    if (/\/(music|voice)\/[^/]*$/.test(request.url())) musicRequests.push(request.url().split('/').slice(-2).join('/'));
  });

  // ---- 1. Before the first input event there is no context, and playing is safe and silent.
  await evaluate('LF.extensions.audio.init()');
  /** @type {AudioState} */
  let audioState = await read(evaluate, 'LF.extensions.audio.state()');
  assert.equal(audioState.contextState, null, 'no context before the first input event');
  assert.equal(audioState.unlocked, false);
  await evaluate('LF.extensions.audio.Sfx.play("zz_kernel_hit")');
  assert.equal(await evaluate('LF.extensions.audio.Sfx.count'), 0, 'a sound before the first input event is dropped');
  assert.deepEqual(
    await evaluate('LF.extensions.audio.check()'),
    {},
    'every sound definition in the build passes its field checks',
  );

  // ---- 2. Measured offline: 48 kHz, option volumes at their defaults (master 0.8, sfx 0.8, music 0.6).
  /** @type {typeof import('../../src/audio/engine.js').MASTER} */
  const master = await read(evaluate, 'LF.extensions.audio.MASTER');
  // 2a. Nothing playing is exactly silent: the chain adds no noise, hum or offset.
  let rendered = await render({ seconds: 1 });
  assert.equal(rendered.rate, 48000);
  assert.equal(rendered.out.peak, 0);
  assert.equal(rendered.preMaster.peak, 0);
  assert.equal(rendered.silent, true);
  report.silence = rendered.out.peak;
  // 2b. Every effect in the build: heard, not clipped, over when build() says it is.
  /** @type {import('./lib/scenario.mjs').SfxRow[]} */
  const rows = await read(evaluate, 'LF.extensions.audio.all("sfx")');
  assert.ok(rows.length >= 2, 'the two sample effects are in the build');
  for (const row of rows) {
    assert.equal(row.error, '', row.id);
    assert.equal(row.silent, false, row.id + ' is silent');
    assert.ok(row.duration > 0 && row.duration <= 12, row.id + ' length ' + row.duration);
    assert.ok(row.peakDb > -30 && row.peakDb < toDecibels(master.clipMax), row.id + ' peaks at ' + row.peakDb + ' dB');
    assert.ok(row.cutDb < -50, row.id + ' still sounds (' + row.cutDb + ' dB) where the kernel cuts it');
  }
  report.sfx = rows.map(
    (row) =>
      row.id +
      ': ' +
      row.duration +
      ' s, out peak ' +
      row.peakDb +
      ' dB, rms ' +
      row.rmsDb +
      ' dB, before the compressor ' +
      row.preMasterPeakDb +
      ' dB',
  );
  // 2c. The worst case does not clip: 24 loud hits in the same instant.
  /** @type {Record<string, unknown>[]} */
  const pile = [];
  for (let i = 0; i < 24; i++) pile.push({ at: 0.1, sfx: 'zz_kernel_hit', volume: 1.1 });
  rendered = await render({ seconds: 1.5, events: pile });
  assert.ok(
    rendered.preMaster.peak > 4,
    'the pile is far over full scale before the chain (' + rendered.preMaster.peakDb + ' dB)',
  );
  assert.ok(
    rendered.compressor.peak > 1,
    'the compressor alone would clip here (' + rendered.compressor.peakDb + ' dB)',
  );
  assert.ok(
    rendered.out.peak <= master.clipMax + 0.001,
    'the output never passes the soft clip ceiling: ' + rendered.out.peak,
  );
  assert.equal(rendered.out.over, 0, 'no output sample at or above 0.999');
  assert.equal(rendered.limited, true);
  report.clip =
    'before the chain ' +
    rendered.preMaster.peakDb +
    ' dB, after the compressor ' +
    rendered.compressor.peakDb +
    ' dB (' +
    rendered.compressor.over +
    ' samples at full scale), output ' +
    rendered.out.peakDb +
    ' dB (' +
    rendered.out.peak +
    '), ' +
    rendered.out.over +
    ' samples at full scale';
  // 2d. The option volumes reach the buses: half the sfx volume is half the level; master 0 is silence.
  /**
   * Renders one hit at the given option volumes.
   * @param {Record<string, number>} levels the option volumes
   * @returns {Promise<import('./lib/scenario.mjs').AudioRender>} the render
   */
  const one = (levels) => render({ seconds: 0.6, events: [{ at: 0.05, sfx: 'zz_kernel_hit' }], levels });
  const full = await one({ master: 0.8, sfx: 0.8, music: 0.6 }),
    half = await one({ master: 0.8, sfx: 0.4, music: 0.6 }),
    off = await one({ master: 0, sfx: 0.8, music: 0.6 });
  near(half.preMaster.peak / full.preMaster.peak, 0.5, 0.01, 'sfx volume 0.4 against 0.8, before the compressor');
  assert.equal(off.out.peak, 0, 'master 0 (mute) is silence');
  report.volume =
    'sfx 0.8 -> 0.4: level x ' +
    (half.preMaster.peak / full.preMaster.peak).toFixed(3) +
    '; master 0: peak ' +
    off.out.peak;
  // 2e. The sample track: heard, not clipped, and the second time round is as loud as the first.
  /** @type {import('./lib/scenario.mjs').TrackRender} */
  const track = await read(evaluate, 'LF.extensions.audio.track("zz_kernel_track", 21)');
  assert.equal(track.silent, false);
  assert.equal(track.out.over, 0);
  assert.deepEqual(track.problems, []);
  assert.ok(
    track.out.peakDb < -1 && track.out.rmsDb > -40,
    'track level: peak ' + track.out.peakDb + ', rms ' + track.out.rmsDb,
  );
  near(
    track.loop.firstDb,
    need(track.loop.secondDb, 'the level of the second time round'),
    0.5,
    'the loop keeps its level',
  );
  report.track =
    'out peak ' +
    track.out.peakDb +
    ' dB, rms ' +
    track.out.rmsDb +
    ' dB; loop ' +
    track.loop.seconds +
    ' s, ' +
    track.loop.notes +
    ' notes, first time ' +
    track.loop.firstDb +
    ' dB, second time ' +
    track.loop.secondDb +
    ' dB';
  // 2f. The sample ambience bed: heard, quiet, not clipped.
  /** @type {AudioRender} */
  const ambience = await read(evaluate, 'LF.extensions.audio.ambience("zz_kernel_amb", 12)');
  assert.equal(ambience.silent, false);
  assert.equal(ambience.out.over, 0);
  assert.ok(
    ambience.out.rmsDb > -50 && ambience.out.rmsDb < -15 && ambience.out.peakDb < -6,
    'bed level: peak ' + ambience.out.peakDb + ', rms ' + ambience.out.rmsDb,
  );
  report.ambience = 'out peak ' + ambience.out.peakDb + ' dB, rms ' + ambience.out.rmsDb + ' dB';
  // 2f'. Several ambience events in one render: each bed is heard over its own span. An
  //      offline render schedules everything before it makes a sample, so a bed must not be disconnected when
  //      its fade ends; it would be silent for its whole life.
  rendered = await render({
    seconds: 8,
    envelopeWindow: 0.1,
    events: [
      { at: 0, ambience: 'zz_kernel_amb', fade: 0 },
      { at: 3, ambience: null, fade: 1 },
      { at: 5, ambience: 'zz_kernel_amb', fade: 0.5 },
    ],
  });
  /** @type {(t0: number, t1: number) => number} */
  const span = (t0, t1) => {
    let peak = 0;
    for (let frame = Math.round(t0 / rendered.envelope.dt); frame < Math.round(t1 / rendered.envelope.dt); frame++) {
      peak = Math.max(peak, rendered.envelope.preMaster[frame]);
    }
    return peak;
  };
  assert.ok(span(0.5, 2.9) > 1e-3, 'the first bed is heard before it is faded out: ' + span(0.5, 2.9));
  assert.ok(span(4.3, 4.9) < 1e-4, 'silence between the two beds: ' + span(4.3, 4.9));
  assert.ok(span(6, 7.9) > 1e-3, 'the second bed is heard: ' + span(6, 7.9));
  report.ambienceSequence =
    'two beds in one render: ' +
    span(0.5, 2.9).toFixed(4) +
    ', silence ' +
    span(4.3, 4.9).toFixed(6) +
    ', ' +
    span(6, 7.9).toFixed(4);
  // 2g. Cross-fade, duck and stop. Two steady tones (220 Hz, then 330 Hz) are followed one by one, before the
  //     compressor, in windows of 0.1 s. Steady level: 0.5 x 0.4 x music 0.6 x master 0.8 = 0.096.
  rendered = await render({
    seconds: 14,
    envelopeWindow: 0.1,
    tones: [220, 330],
    events: [
      { at: 0, music: drone(57), fade: 0 },
      { at: 3, music: drone(64), fade: 1.2 },
      { at: 6, duck: 0.45, duration: 0.3 },
      { at: 9, duck: 1, duration: 0.3 },
      { at: 11, music: null, fade: 1.2 },
    ],
  });
  const tone220 = rendered.envelope.tones['220'],
    tone330 = rendered.envelope.tones['330'],
    preMasterRoll = rendered.envelope.preMaster;
  const windowAt = (/** @type {number} */ seconds) => Math.round(seconds / rendered.envelope.dt); // the window that starts at t
  const steady = tone220[windowAt(2.5)];
  near(steady, 0.096, 0.003, 'the old track, steady');
  assert.ok(tone330[windowAt(2.5)] < 0.001, 'the new track is not heard yet');
  // Half-way (t = 3.6, the edge between two windows) both are at 0.707 of full: equal power.
  const middleA = (tone220[windowAt(3.5)] + tone220[windowAt(3.6)]) / 2,
    middleB = (tone330[windowAt(3.5)] + tone330[windowAt(3.6)]) / 2;
  near(middleA / steady, Math.SQRT1_2, 0.03, 'the old track half-way through the cross-fade');
  near(middleB / steady, Math.SQRT1_2, 0.03, 'the new track half-way through the cross-fade');
  let dip = 0;
  for (let i = windowAt(3); i <= windowAt(4.2); i++) {
    dip = Math.min(dip, toDecibels(preMasterRoll[i] / preMasterRoll[windowAt(2.5)]));
  }
  assert.ok(dip > -1, 'the total level does not sag during the cross-fade (' + dip + ' dB)');
  assert.ok(tone220[windowAt(4.3)] < 0.001, 'the old track is gone after 1.2 s');
  near(tone330[windowAt(4.3)], steady, 0.003, 'the new track, steady');
  report.crossfade =
    'steady ' +
    steady +
    '; half-way old x ' +
    (middleA / steady).toFixed(3) +
    ', new x ' +
    (middleB / steady).toFixed(3) +
    '; largest dip of the sum ' +
    dip +
    ' dB; old after 1.2 s: ' +
    tone220[windowAt(4.3)];
  // Duck to 0.45 over 0.3 s, as under dialogue; then back.
  near(tone330[windowAt(5.8)], steady, 0.003, 'before the duck');
  near(tone330[windowAt(6.3)] / steady, 0.45, 0.01, 'ducked 0.3 s after the call');
  near(tone330[windowAt(8.5)] / steady, 0.45, 0.01, 'still ducked');
  near(tone330[windowAt(9.3)] / steady, 1, 0.02, 'restored 0.3 s after Music.duck(1)');
  report.duck =
    'x ' +
    (tone330[windowAt(6.3)] / steady).toFixed(3) +
    ' (' +
    toDecibels(tone330[windowAt(6.3)] / steady) +
    ' dB) 0.3 s after duck(0.45); x ' +
    (tone330[windowAt(9.3)] / steady).toFixed(3) +
    ' 0.3 s after duck(1)';
  // Stop: silence 1.2 s later.
  assert.ok(tone330[windowAt(12.3)] < 0.0005 && preMasterRoll[windowAt(12.5)] < 0.0005, 'stopped');
  // 2h. One full-volume hit over steady music: the compressor may dip the music, but only a little and briefly.
  rendered = await render({
    seconds: 4,
    envelopeWindow: 0.05,
    tones: [220],
    events: [
      { at: 0, music: drone(57), fade: 0 },
      { at: 2, sfx: 'zz_kernel_hit' },
    ],
  });
  const out220 = rendered.envelope.tonesOut['220'],
    base = out220[Math.round(1.5 / rendered.envelope.dt)];
  let pumpDb = 0;
  for (let i = Math.round(2 / rendered.envelope.dt); i < Math.round(3 / rendered.envelope.dt); i++) {
    pumpDb = Math.min(pumpDb, toDecibels(out220[i] / base));
  }
  assert.ok(pumpDb > -3, 'a hit dips the music by ' + pumpDb + ' dB');
  near(
    toDecibels(out220[Math.round(2.5 / rendered.envelope.dt)] / base),
    0,
    0.5,
    'the music is back 0.5 s after the hit',
  );
  report.pump = 'one full-volume hit dips a steady music tone by ' + pumpDb + ' dB at most';
  // 2i. The narrator's ducks through the real chain (narration events: narrationDucks in src/audio/voice.js, VOICE).
  //     One cutscene's lines at 1-3 s and 5-6 s (a 2 s gap, inside the 4.5 s hold) and 13-14 s, its last. The music
  //     goes to 0.2 over 0.1 s, holds through the gap and 4.5 s after a line with another after it, and comes back
  //     over 1 s in a straight ramp; after the last line it comes back over 1 s at once, unless a dialogue follows it
  //     (dialogueAfter, in a render of its own: then it holds). The ambience goes to 0.4 with it; the effects go to
  //     0.15 with each line and are back 0.3 s after it. The ambience and the effects are measured against the same
  //     render without the lines (a render is repeatable).
  const narration = [
    { at: 1, narration: 2 },
    { at: 5, narration: 1 },
    { at: 13, narration: 1 },
  ];
  rendered = await render({
    seconds: 21,
    envelopeWindow: 0.1,
    tones: [220],
    events: [{ at: 0, music: drone(57), fade: 0 }, ...narration],
  });
  const toneUnder = rendered.envelope.tones['220'],
    toneFull = toneUnder[windowAt(0.5)],
    heard = (/** @type {number} */ seconds) => toneUnder[windowAt(seconds)] / toneFull;
  near(heard(1.2), 0.2, 0.01, 'the music 0.2 s into a line');
  near(heard(4), 0.2, 0.01, 'the music in a 2 s gap between lines');
  near(heard(10.3), 0.2, 0.01, 'the music just under 4.5 s after a line with another after it');
  near((heard(10.9) + heard(11)) / 2, 0.6, 0.03, 'the music half-way back');
  let rising = true;
  for (let i = windowAt(10.5); i < windowAt(11.5); i++) rising = rising && toneUnder[i + 1] >= toneUnder[i] - 0.002;
  assert.ok(rising, 'the music comes back in one rise');
  near(heard(11.6), 1, 0.02, 'the music back 1 s after the hold');
  near(heard(13.2), 0.2, 0.01, 'the music under the last line');
  near(heard(13.9), 0.2, 0.01, 'the music at the end of the last line');
  near((heard(14.4) + heard(14.5)) / 2, 0.6, 0.03, 'the music half-way back 0.5 s after the last line: no hold');
  near(heard(15.1), 1, 0.02, 'the music back 1 s after the last line');
  near(heard(19.6), 1, 0.02, 'the music still back');
  // A dialogue follows the last line (dialogueAfter): the hold bridges into it, as it would into a line.
  const bridged = await render({
      seconds: 9,
      envelopeWindow: 0.1,
      tones: [220],
      events: [
        { at: 0, music: drone(57), fade: 0 },
        { at: 1, narration: 1, dialogueAfter: true },
      ],
    }),
    bridgedTone = bridged.envelope.tones['220'],
    bridgedHeard = (/** @type {number} */ seconds) => bridgedTone[windowAt(seconds)] / bridgedTone[windowAt(0.5)];
  near(bridgedHeard(2.6), 0.2, 0.01, 'the music 0.6 s after a last line that a dialogue follows');
  near(bridgedHeard(6.3), 0.2, 0.01, 'the music just under 4.5 s after it');
  near(bridgedHeard(7.6), 1, 0.02, 'the music back after the hold and the release');
  /**
   * The mean ratio, window by window from `from` to `to` s, of the level before the master with the lines to the
   * level without them, over the first 13 s.
   * @param {Record<string, unknown>[]} events what is heard, the same in both renders
   * @param {number} from the start, s
   * @param {number} to the end, s
   * @returns {Promise<number>} the ratio
   */
  const underLines = async (events, from, to) => {
    const roll = async (/** @type {Record<string, unknown>[]} */ lines) =>
      (await render({ seconds: 13, envelopeWindow: 0.1, events: [...events, ...lines] })).envelope.preMaster;
    const withLines = await roll(narration),
      alone = await roll([]);
    let sum = 0;
    for (let i = windowAt(from); i < windowAt(to); i++) sum += withLines[i] / alone[i];
    return sum / (windowAt(to) - windowAt(from));
  };
  const bed = [{ at: 0, ambience: 'zz_kernel_amb', fade: 0 }];
  const bedUnder = await underLines(bed, 1.5, 10.3),
    bedBack = await underLines(bed, 11.7, 12.8);
  near(bedUnder, 0.4, 0.02, 'the ambience under the lines and the hold');
  near(bedBack, 1, 0.02, 'the ambience back after the hold');
  const hitUnder = await underLines([{ at: 1.2, sfx: 'zz_kernel_hit' }], 1.2, 1.4),
    hitBack = await underLines([{ at: 3.5, sfx: 'zz_kernel_hit' }], 3.5, 3.7);
  near(hitUnder, 0.15, 0.01, 'an effect under a line');
  near(hitBack, 1, 0.01, 'an effect 0.5 s after the line');
  report.narration =
    'music x ' +
    heard(1.2).toFixed(3) +
    ' under a line, x ' +
    heard(11.6).toFixed(3) +
    ' 1 s after the hold, x ' +
    heard(15.1).toFixed(3) +
    ' 1 s after the last line; ambience x ' +
    bedUnder.toFixed(3) +
    ', then x ' +
    bedBack.toFixed(3) +
    '; an effect x ' +
    hitUnder.toFixed(3) +
    ' under a line, x ' +
    hitBack.toFixed(3) +
    ' after it';

  // ---- 3. Live: the first input event makes the context.
  await page.mouse.click(480, 300);
  audioState = await until(
    (LF) => {
      const live = LF.extensions.audio.state();
      return live.contextState === 'running' ? live : null;
    },
    5000,
    'a running context after the click',
  );
  assert.equal(audioState.unlocked, true);
  // The bus volumes are the option values (a gain reads back its scheduled value once the audio thread has run a block).
  audioState = await until(
    (LF) => {
      const live = LF.extensions.audio.state();
      if (!live.gain) throw new Error('the audio buses are not made');
      return Math.abs(live.gain.master - 0.8) < 1e-6 ? live : null;
    },
    3000,
    'the master bus at 0.8',
  );
  const gain = need(audioState.gain, 'the bus volumes');
  near(gain.sfx, 0.8, 1e-6, 'sfx');
  near(gain.music, 0.6, 1e-6, 'music');
  near(gain.ambience, 0.8 * master.ambience, 1e-6, 'ambience');
  report.live = 'context ' + audioState.contextState + ' at ' + audioState.rate + ' Hz';
  // Options reach the live buses; mute is master 0.
  const option0 = {
    music: await evaluate('LF.extensions.audio.option("music")'),
    musicSource: await evaluate('LF.extensions.audio.option("musicSource")'),
    muted: await evaluate('LF.extensions.audio.option("muted")'),
  };
  /** @type {string | null} */
  let stub = null,
    madeDir = null;
  try {
    await evaluate('LF.extensions.audio.option("music", 0.3)');
    await until(
      (LF) => {
        const buses = LF.extensions.audio.state().gain;
        if (!buses) throw new Error('the audio buses are not made');
        return Math.abs(buses.music - 0.3) < 0.005;
      },
      3000,
      'the music bus at 0.3',
    );
    await evaluate('LF.extensions.audio.option("music", 0.6)');
    await evaluate('LF.extensions.audio.AudioSystem.mute(true)');
    await until(
      (LF) => {
        const buses = LF.extensions.audio.state().gain;
        if (!buses) throw new Error('the audio buses are not made');
        return buses.master < 0.005;
      },
      3000,
      'the master bus at 0 when muted',
    );
    assert.equal(await evaluate('LF.extensions.audio.option("muted")'), true);
    await evaluate('LF.extensions.audio.AudioSystem.mute(false)');
    await until(
      (LF) => {
        const buses = LF.extensions.audio.state().gain;
        if (!buses) throw new Error('the audio buses are not made');
        return Math.abs(buses.master - 0.8) < 0.005 && Math.abs(buses.music - 0.6) < 0.005;
      },
      3000,
      'the buses back at their volumes',
    );
    // A hit reaches the live output (read with an analyser at the end of the chain).
    await evaluate('LF.extensions.audio.livePeak()');
    await evaluate('LF.extensions.audio.Sfx.play("zz_kernel_hit")');
    assert.equal(await evaluate('LF.extensions.audio.Sfx.count'), 1);
    let peak = 0;
    for (let i = 0; i < 30 && peak < 0.05; i++) {
      await wait(10);
      peak = Math.max(peak, await read(evaluate, 'LF.extensions.audio.livePeak()'));
    }
    assert.ok(peak >= 0.05 && peak <= master.clipMax + 0.001, 'live output peak after a hit: ' + peak);
    report.live += '; analyser peak after one hit ' + peak.toFixed(3);
    // Voice limits: 60 plays in a row leave no more than each effect's own limit.
    /** @type {number[]} */
    const counts = await audio((LF) => {
      const extension = LF.extensions.audio;
      for (let i = 0; i < 60; i++) {
        extension.Sfx.play(i % 2 ? 'zz_kernel_hit' : 'zz_kernel_chime', { delay: i * 0.031 });
      }
      return [extension.Sfx.count, extension.Sfx.countOf('zz_kernel_hit'), extension.Sfx.countOf('zz_kernel_chime')];
    });
    assert.ok(
      counts[0] <= 24 && counts[1] <= 4 && counts[2] <= 2 && counts[1] >= 1 && counts[2] >= 1,
      'voices after 60 plays: ' + counts.join(', '),
    );
    report.live +=
      '; voices after 60 plays: ' + counts[0] + ' (hit ' + counts[1] + ' of 4, chime ' + counts[2] + ' of 2)';
    await evaluate('LF.extensions.audio.Sfx.stopAll()');
    assert.equal(await evaluate('LF.extensions.audio.Sfx.count'), 0);

    // ---- 4. Live music from the synthesized track (the source option keeps every file out of it).
    await evaluate('LF.extensions.audio.option("musicSource", "synth")');
    assert.equal(await evaluate('LF.extensions.audio.Music.source("zz_kernel_track")'), 'synth');
    await evaluate('LF.extensions.audio.Music.play("zz_kernel_track", { fade: 0.2 })');
    await pump(500);
    /** @type {MusicInfo} */
    let info = await read(evaluate, 'LF.extensions.audio.Music.info()');
    assert.equal(info.current, 'zz_kernel_track');
    assert.equal(info.kind, 'synth');
    assert.equal(info.synthActive, 1);
    assert.deepEqual(info.files, []);
    peak = 0;
    for (let i = 0; i < 40 && peak < 0.01; i++) {
      await pump(30);
      peak = Math.max(peak, await read(evaluate, 'LF.extensions.audio.livePeak()'));
    }
    assert.ok(peak >= 0.01, 'the synthesized track reaches the live output: ' + peak);
    report.live += '; analyser peak with the synthesized track ' + peak.toFixed(3);
    await evaluate('LF.extensions.audio.Music.duck(0.45, 0.1)');
    await pump(250);
    /** @type {MusicInfo} */
    const ducked = await read(evaluate, 'LF.extensions.audio.Music.info()');
    near(ducked.duck, 0.45, 1e-6, 'ducked');
    await evaluate('LF.extensions.audio.Music.duck(1, 0)');
    // The ambience bed starts, and fades out again.
    await evaluate('LF.extensions.audio.Ambience.set("zz_kernel_amb", 0.2)');
    await pump(100);
    assert.equal(await evaluate('LF.extensions.audio.state().beds'), 1);
    await evaluate('LF.extensions.audio.Ambience.set("none", 0.2)');
    await until((LF) => LF.extensions.audio.state().beds === 0, 3000, 'the bed to be released after its fade');

    // ---- 5. Live music from a file: a silent stub beside the page, where the recorded score's files go.
    const dir = path.dirname(fileURLToPath(page.url()));
    const file = path.join(dir, 'music', 'ending.mp3');
    if (!fs.existsSync(file)) {
      if (!fs.existsSync(path.dirname(file))) {
        fs.mkdirSync(path.dirname(file));
        madeDir = path.dirname(file);
      }
      fs.writeFileSync(file, silentMp3());
      stub = file;
    }
    await evaluate('LF.extensions.audio.option("musicSource", "auto")');
    assert.equal(await evaluate('LF.extensions.audio.Music.source("ending")'), 'file');
    assert.equal(
      await evaluate('LF.extensions.audio.Music.source("zz_kernel_track")'),
      'synth',
      'a sample track never has a file',
    );
    assert.deepEqual(musicRequests, [], 'no file was asked for so far');
    await evaluate('LF.extensions.audio.Music.play("ending", { fade: 0.3 })');
    await until(
      (LF) => {
        const musicInfo = LF.extensions.audio.Music.info();
        return musicInfo.files.length === 1 && musicInfo.files[0].state === 'play' && musicInfo.synthActive === 0;
      },
      6000,
      'the file to play and the synthesized track to fade out',
    );
    assert.ok(
      musicRequests.length >= 1 && musicRequests.every((url) => url === 'music/ending.mp3'),
      'requests: ' + musicRequests.join(', '),
    );
    await pump(400);
    info = await read(evaluate, 'LF.extensions.audio.Music.info()');
    assert.equal(info.kind, 'file');
    assert.deepEqual(info.failed, []);
    near(
      Math.hypot(info.files[0].volume[0], info.files[0].volume[1]),
      0.8 * 0.6,
      0.01,
      'element volume = master x music',
    );
    // The loop: the stub is 1.57 s long, so the hand-over to the second element comes round quickly.
    const current0 = info.files[0].current;
    await until(
      (LF, current) => LF.extensions.audio.Music.info().files[0].current !== current,
      6000,
      'the loop hand-over to the other element',
      current0,
    );
    await until(
      (LF, current) => LF.extensions.audio.Music.info().files[0].current === current,
      6000,
      'the hand-over back',
      current0,
    );
    await evaluate('LF.extensions.audio.Music.duck(0.45, 0.1)');
    await pump(300);
    info = await read(evaluate, 'LF.extensions.audio.Music.info()');
    near(
      Math.hypot(info.files[0].volume[0], info.files[0].volume[1]),
      0.8 * 0.6 * 0.45,
      0.01,
      'element volume under a duck',
    );
    report.file =
      'file ' +
      musicRequests[0] +
      ' asked for ' +
      musicRequests.length +
      ' time(s); element volume 0.48, ' +
      Math.hypot(info.files[0].volume[0], info.files[0].volume[1]).toFixed(3) +
      ' ducked; loop hand-over seen both ways';
    await evaluate('LF.extensions.audio.Music.duck(1, 0)');
    // Cross to the synthesized track: the file's elements are let go.
    await evaluate('LF.extensions.audio.Music.play("zz_kernel_track", { fade: 0.3 })');
    await until(
      (LF) => {
        const musicInfo = LF.extensions.audio.Music.info();
        return musicInfo.files.length === 0 && musicInfo.kind === 'synth' && musicInfo.synthActive === 1;
      },
      4000,
      'the file deck to be released',
    );
    await evaluate('LF.extensions.audio.Music.stop(0.1)');
    await until((LF) => LF.extensions.audio.Music.info().synthActive === 0, 4000, 'the music to stop');
    assert.equal(await evaluate('LF.extensions.audio.Music.current'), null);
  } finally {
    // Leave nothing playing and the options as they were, for the next scenario; a failure here must not hide the
    // failure that brought the test to this point.
    await audio((LF) => {
      const extension = LF.extensions.audio;
      extension.Music.stop(0);
      extension.Ambience.set('none', 0);
      extension.Sfx.stopAll();
      extension.Music.duck(1, 0);
    }).catch(() => {});
    await audio((LF, before) => {
      const extension = LF.extensions.audio;
      extension.option('music', before.music);
      extension.option('musicSource', before.musicSource);
      return extension.option('muted', before.muted);
    }, option0).catch(() => {});
    if (stub) fs.unlinkSync(stub); // exactly the one file this test wrote
    if (madeDir) {
      try {
        fs.rmdirSync(madeDir);
      } catch {
        // not empty: someone else's files, left alone
      }
    }
  }

  // ---- 6. Nothing was logged and no fallback was used.
  const errors = await loggedErrors(evaluate);
  assert.deepEqual(errors, []);
  assert.deepEqual(await soundMissing(), missingBefore, 'no sound fallback was used');
  if (process.env.LF_AUDIO_REPORT) {
    for (const key of Object.keys(report)) {
      console.log(
        'audio measured, not heard: ' +
          key +
          ': ' +
          (Array.isArray(report[key]) ? '\n  ' + report[key].join('\n  ') : report[key]),
      );
    }
  }
}
