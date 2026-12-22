// Sound effects (ARCHITECTURE 3.10), measured in headless Chromium. Nobody can listen here: every effect is rendered
// offline through the real chain (LF.extensions.sfxlab, LF.extensions.audio) and the samples are measured against the
// design table tests/unit/audio.sfx-design.mjs. Levels are dBFS at the output (0 = full scale) with the
// option volumes at their defaults (master 0.8, sfx 0.8). Measured, not heard.
// LF_SFX_REPORT=<file under out/> writes every number as JSON, for a table of the measurements.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DESIGN, TIERS, CLASSES, FREQUENT, FAMILIES } from '../unit/audio.sfx-design.mjs';
import { groupCaller, loggedErrors, read } from './lib/scenario.mjs';

/** @typedef {import('./lib/scenario.mjs').AudioRender} AudioRender */
/** @typedef {import('./lib/scenario.mjs').SfxMeasure} SfxMeasure */
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['audio'];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const toDecibels = (/** @type {number} */ x) => (x > 0 ? Math.round(200 * Math.log10(x)) / 10 : -200);
// A steady sine as a music track (the kernel's sample instrument), to see how much the effects push the music down.
const drone = (/** @type {number} */ midi) => ({
  bpm: 60,
  bars: 16,
  stepsPerBar: 16,
  voices: [{ instrument: 'zz_kernel_sine', volume: 0.4, reverb: 0, notes: [[0, 0, midi, 256, 1]] }],
});
// Family rates for the stress test: plays per second, as busy as play gets.
/** @type {Record<string, number>} */
const RATE = {
  ui: 8,
  steps: 8,
  shots: 6,
  move: 3,
  life: 1,
  impacts: 10,
  enemies: 5,
  rewards: 8,
  puzzle: 4,
  world: 4,
  bosses: 2,
  story: 0.6,
};

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const audio = groupCaller(evaluate, 'audio');
  const lab = groupCaller(evaluate, 'sfxlab');
  /**
   * Renders the audio chain offline in the page.
   * @param {Record<string, unknown>} options what to render (LF.extensions.audio.render)
   * @returns {Promise<AudioRender>} the render
   */
  const render = (options) => audio((LF, renderOptions) => LF.extensions.audio.render(renderOptions), options);
  await evaluate('LF.manual(true)');
  /**
   * @type {{ rows: (SfxMeasure & { family?: string, tier?: string, soundClass?: string })[],
   *   stress: Record<string, string | number | boolean>[], notes: string[] }}
   */
  const report = { rows: [], stress: [], notes: [] };
  /** @type {string[]} */
  const fail = [];
  /**
   * Records a failed check, so that every effect is measured before the test fails.
   * @param {boolean} ok whether the check holds
   * @param {string} msg what failed
   */
  const check = (ok, msg) => {
    if (!ok) fail.push(msg);
  };

  // 1. Every id of ARCHITECTURE 3.10 is in the build with sound fields in range; nothing else of ours is.
  /** @type {Record<string, string[]>} */
  const problems = await read(evaluate, 'LF.extensions.audio.check()');
  assert.deepEqual(
    Object.keys(problems).filter((key) => key.startsWith('sfx:')),
    [],
    'field problems: ' + JSON.stringify(problems),
  );
  /** @type {import('./lib/scenario.mjs').Registry} */
  const registry = await read(evaluate, 'LF.registry()');
  const realSfx = registry.sfx.filter((id) => !id.startsWith('zz_'));
  const ids = Object.keys(DESIGN);
  assert.deepEqual(realSfx.slice().sort(), ids.slice().sort(), 'the registered effects are exactly the designed ones');
  /** @type {import('./lib/scenario.mjs').SfxDefinitions} */
  const definitions = await read(evaluate, 'LF.extensions.sfxlab.definitions()');

  // 2. Each effect alone.
  for (const id of ids) {
    const [family, tier, band] = DESIGN[id],
      tierSpec = TIERS[tier],
      classSpec = CLASSES[band];
    /** @type {SfxMeasure & { family?: string, tier?: string, soundClass?: string }} */
    const measure = await lab((LF, sfx) => LF.extensions.sfxlab.measure(sfx), id);
    measure.family = family;
    measure.tier = tier;
    measure.soundClass = band;
    report.rows.push(measure);
    const prefix = id + ': ';
    check(!measure.error, prefix + 'error ' + measure.error);
    check(measure.peakDb > -40, prefix + 'silent (' + measure.peakDb + ')');
    check(measure.over === 0, prefix + measure.over + ' samples at full scale');
    check(
      measure.peakDb >= tierSpec.peak[0] && measure.peakDb <= tierSpec.peak[1],
      prefix + 'peak ' + measure.peakDb + ' dB outside ' + tier + ' ' + tierSpec.peak.join('..'),
    );
    check(
      measure.duration <= tierSpec.maxDuration,
      prefix + 'length ' + measure.duration + ' s over ' + tier + ' ' + tierSpec.maxDuration,
    );
    check(
      measure.ring <= measure.duration + 0.1,
      prefix + 'still ringing at ' + measure.ring + ' s, length ' + measure.duration,
    );
    check(
      measure.centroid >= classSpec[0] && measure.centroid <= classSpec[1],
      prefix + 'centroid ' + measure.centroid + ' Hz is not ' + band + ' (' + classSpec.join('..') + ')',
    );
    check(Math.abs(measure.dcOffset) < 0.02, prefix + 'DC offset ' + measure.dcOffset);
    check(measure.firstMagnitude < 1e-4, prefix + 'does not start from silence (' + measure.firstMagnitude + ')');
    check(
      measure.endDb < -60 && measure.cutDb < -60,
      prefix + 'does not end in silence (last 5 ms ' + measure.endDb + ' dB, after the cut ' + measure.cutDb + ' dB)',
    );
    check(
      measure.smallDb >= -12,
      prefix + 'only ' + measure.smallDb + ' dB above 150 Hz: little left on a laptop speaker',
    );
    if (FREQUENT.includes(id)) {
      check(measure.duration <= 0.2, prefix + 'frequent but ' + measure.duration + ' s long');
      check(
        measure.voice <= 0.4,
        prefix + 'frequent but ' + Math.round(measure.voice * 100) + '% of its energy is in the speech band',
      );
      check(
        definitions[id].pitchVariation >= 0.05,
        prefix + 'frequent but pitchVariation ' + definitions[id].pitchVariation,
      );
    }
  }

  // 3. Stress. (a) Each frequent effect 10 times a second for 3 s, pitch varied, over a steady 1 kHz music tone:
  //    no sample at full scale, peak under the soft clip's ceiling, and the music pushed down by less than 3 dB.
  const TONE = 84,
    TONE_HZ = 1047;
  for (const id of FREQUENT) {
    /** @type {Record<string, unknown>[]} */
    const events = [{ at: 0, music: drone(TONE), fade: 0 }];
    for (let i = 0; i < 30; i++) events.push({ at: 1 + i * 0.1, sfx: id, vary: true });
    const rendered = await render({ seconds: 4.6, envelopeWindow: 0.05, tones: [TONE_HZ], events, seed: 3 });
    const tone = rendered.envelope.tonesOut[String(TONE_HZ)],
      base = tone[Math.round(0.8 / rendered.envelope.dt)];
    let dip = 0;
    for (let i = Math.round(1 / rendered.envelope.dt); i < Math.round(4.1 / rendered.envelope.dt); i++) {
      dip = Math.min(dip, toDecibels(tone[i] / base));
    }
    const row = {
      what: id + ' x10/s',
      peakDb: rendered.out.peakDb,
      over: rendered.out.over,
      limited: rendered.limited,
      musicDipDb: dip,
    };
    report.stress.push(row);
    check(
      rendered.out.over === 0 && rendered.out.peakDb < -1,
      row.what + ': output peak ' + rendered.out.peakDb + ', ' + rendered.out.over + ' at full scale',
    );
    check(dip > -3, row.what + ': the music is pushed down ' + dip + ' dB');
  }
  // (b) A busy fight: 5 shots, 5 hits and 4 steps a second, an enemy death a second, burns, a glim shower, for 5 s,
  //     over music: the music may dip under it by less than 3 dB. Then the same with the big moments on top
  //     (a crit, a hurt, a nova, an elite death): no clipping, and the dip is reported.
  for (const big of [false, true]) {
    /** @type {Record<string, unknown>[]} */
    const events = [{ at: 0, music: drone(TONE), fade: 0 }];
    for (let i = 0; i < 25; i++) {
      events.push({ at: 0.5 + i * 0.2, sfx: 'shot_ember', vary: true });
      events.push({ at: 0.58 + i * 0.2, sfx: 'hit_soft', vary: true });
    }
    for (let i = 0; i < 20; i++) {
      events.push({ at: 0.5 + i * 0.25, sfx: i % 2 ? 'step_soft' : 'step_hard', vary: true });
    }
    for (let i = 0; i < 4; i++) {
      events.push({ at: 0.9 + i, sfx: 'enemy_death', vary: true });
      events.push({ at: 1.1 + i, sfx: 'burn_tick', vary: true });
    }
    for (let i = 0; i < 12; i++) events.push({ at: 3 + i * 0.04, sfx: 'pickup_glim', vary: true });
    if (big) {
      events.push(
        { at: 2.5, sfx: 'hit_crit', vary: true },
        { at: 3.5, sfx: 'hero_hurt', vary: true },
        { at: 4, sfx: 'skill_nova', vary: true },
        { at: 4.9, sfx: 'elite_death', vary: true },
      );
    }
    const rendered = await render({ seconds: 6.5, envelopeWindow: 0.05, tones: [TONE_HZ], events, seed: 5 });
    const tone = rendered.envelope.tonesOut[String(TONE_HZ)],
      base = tone[Math.round(0.4 / rendered.envelope.dt)];
    let dip = 0;
    for (let i = Math.round(0.5 / rendered.envelope.dt); i < Math.round(5.5 / rendered.envelope.dt); i++) {
      dip = Math.min(dip, toDecibels(tone[i] / base));
    }
    const row = {
      what: big ? 'busy fight with big moments, 5 s' : 'busy fight, 5 s',
      peakDb: rendered.out.peakDb,
      over: rendered.out.over,
      limited: rendered.limited,
      musicDipDb: dip,
      preMasterDb: rendered.preMaster.peakDb,
    };
    report.stress.push(row);
    check(
      rendered.out.over === 0 && rendered.out.peakDb < -0.7,
      row.what + ': output peak ' + rendered.out.peakDb + ', ' + rendered.out.over + ' at full scale',
    );
    if (!big) check(dip > -3, row.what + ': the music is pushed down ' + dip + ' dB');
  }
  // (c) Every family at its busiest rate for 6 s, its ids in turn, pitch varied.
  for (const family of FAMILIES) {
    const list = ids.filter((id) => DESIGN[id][0] === family),
      events = [],
      count = Math.max(3, Math.round(RATE[family] * 6));
    for (let i = 0; i < count; i++) events.push({ at: 0.1 + i / RATE[family], sfx: list[i % list.length], vary: true });
    const rendered = await render({ seconds: 0.1 + count / RATE[family] + 1.5, events, seed: 7 });
    const row = {
      what: family + ' at ' + RATE[family] + '/s',
      peakDb: rendered.out.peakDb,
      over: rendered.out.over,
      limited: rendered.limited,
      preMasterDb: rendered.preMaster.peakDb,
    };
    report.stress.push(row);
    check(
      rendered.out.over === 0 && rendered.out.peakDb < -0.7,
      row.what + ': output peak ' + rendered.out.peakDb + ', ' + rendered.out.over + ' at full scale',
    );
  }
  // (d) The worst case: 24 of the loudest boss effect in the same instant (the voice cap). The soft clip holds it.
  {
    const events = [];
    for (let i = 0; i < 24; i++) events.push({ at: 0.1, sfx: 'co_hand_slam', vary: true });
    const rendered = await render({ seconds: 2, events, seed: 9 });
    const row = {
      what: '24 x co_hand_slam at once',
      peakDb: rendered.out.peakDb,
      over: rendered.out.over,
      limited: rendered.limited,
      preMasterDb: rendered.preMaster.peakDb,
    };
    report.stress.push(row);
    check(rendered.out.over === 0, row.what + ': ' + rendered.out.over + ' samples at full scale');
  }

  if (process.env.LF_SFX_REPORT) {
    const file = path.resolve(ROOT, process.env.LF_SFX_REPORT);
    if (!file.startsWith(path.join(ROOT, 'out') + path.sep)) {
      throw new Error('LF_SFX_REPORT must name a file under out/');
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(report, null, 1));
  }
  const errors = await loggedErrors(evaluate);
  assert.deepEqual(errors, []);
  assert.deepEqual(fail, [], fail.length + ' check(s) failed:\n  ' + fail.join('\n  '));
}
