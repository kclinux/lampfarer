// Ambience beds (ARCHITECTURE 3.10), measured in headless Chromium: each bed rendered offline for 40 s through the real chain
// with its tick run 60 times a second, as in play. Measured, not heard.
// A bed has no fixed-length loop (its noise layers read the shared 2 s buffer at odd speeds and its LFOs run at
// unrelated rates), so "no seam" is checked as: no jump between 0.1 s windows of the continuous layers, the
// level of every 2 s block within a few dB of the others, and the two halves equally loud.
// LF_SFX_REPORT=<file under out/> adds the numbers to that JSON file (written by audio.sfx.mjs first).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupCaller, loggedErrors } from './lib/scenario.mjs';
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['audio'];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BEDS = ['village', 'forest', 'cave', 'forge', 'hollow'];
/**
 * An ambience bed measured alone by the sound lab (`LF.extensions.sfxlab.bed`, src/audio/sfx/au_lab.debug.js): the
 * error that stopped it, its levels (dB) and samples at full scale, its spectral centroid and energy shares, its RMS
 * per 0.1 s window (dB), the largest step between windows and the level of each half (dB), and its DC offset.
 * @typedef {{ error?: string, peakDb: number, rmsDb: number, over: number, centroid: number, voice: number,
 *   low: number, high: number, windowLevels: number[], stepDb: number, halvesDb: number[], dcOffset: number }}
 *   BedMeasure
 */

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = groupCaller(evaluate, 'sfxlab');
  await evaluate('LF.manual(true)');
  /** @type {string[]} */
  const fail = [],
    /** @type {Record<string, unknown>[]} */
    rows = [];
  /**
   * Records a failed check, so that every bed is measured before the test fails.
   * @param {boolean} ok whether the check holds
   * @param {string} msg what failed
   */
  const check = (ok, msg) => {
    if (!ok) fail.push(msg);
  };
  for (const id of BEDS) {
    /** @type {BedMeasure} */
    const all = await call((LF, bed) => LF.extensions.sfxlab.bed(bed, 40), id);
    /** @type {BedMeasure} */
    const continuous = await call((LF, bed) => LF.extensions.sfxlab.bed(bed, 40, false, 48000, true), id);
    const prefix = id + ': ';
    check(!all.error && !continuous.error, prefix + (all.error || continuous.error));
    const blocks = [];
    for (let i = 20; i + 20 <= all.windowLevels.length; i += 20) {
      let powerSum = 0;
      for (let k = i; k < i + 20; k++) powerSum += Math.pow(10, all.windowLevels[k] / 10);
      blocks.push(10 * Math.log10(powerSum / 20));
    }
    const spread = Math.round((Math.max(...blocks) - Math.min(...blocks)) * 10) / 10;
    const row = {
      id,
      peakDb: all.peakDb,
      rmsDb: all.rmsDb,
      over: all.over,
      centroid: all.centroid,
      voice: all.voice,
      low: all.low,
      dcOffset: all.dcOffset,
      stepDb: continuous.stepDb,
      blockSpreadDb: spread,
      halvesDb: all.halvesDb,
    };
    rows.push(row);
    check(all.rmsDb >= -35 && all.rmsDb <= -26, prefix + 'RMS ' + all.rmsDb + ' dB: a bed sits between -35 and -26');
    check(all.peakDb < -12, prefix + 'peak ' + all.peakDb + ' dB');
    check(all.over === 0, prefix + all.over + ' samples at full scale');
    check(Math.abs(all.dcOffset) < 0.001, prefix + 'DC ' + all.dcOffset);
    check(continuous.stepDb < 5, `${prefix}the continuous layers jump ${continuous.stepDb} dB between 0.1 s windows`);
    check(spread < 8, prefix + '2 s blocks differ by ' + spread + ' dB (slow gusts are meant; a jump is not)');
    check(Math.abs(all.halvesDb[0] - all.halvesDb[1]) < 1.5, prefix + 'halves ' + all.halvesDb.join(' / '));
    check(all.voice < 0.6, prefix + Math.round(all.voice * 100) + '% of its energy in the speech band');
  }
  // Cross-fades through the kernel's bed player: village > forest > cave > none. No jump, no clipping, silence at
  // the end. (LF.extensions.sfxlab.ambienceSequence: offline every event is planned before rendering, and the kernel's
  // render() lets a bed go as soon as its fade is planned to end, which would silence the whole sequence.)
  /** @type {{ peakDb: number, over: number, envelope: number[] }} */
  const measure = await call(
    (LF, sequence) => LF.extensions.sfxlab.ambienceSequence(sequence, 13),
    [
      { at: 0, ambience: 'village', fade: 0 },
      { at: 3, ambience: 'forest', fade: 1.5 },
      { at: 6.5, ambience: 'cave', fade: 1.5 },
      { at: 10, ambience: null, fade: 1.5 },
    ],
  );
  let jump = 0;
  for (let i = 2; i < 200; i++) jump = Math.max(jump, Math.abs(measure.envelope[i] - measure.envelope[i - 1]));
  const middle = measure.envelope[Math.round(4.5 / 0.05)],
    tail = measure.envelope[measure.envelope.length - 2];
  rows.push({
    id: 'cross-fade village > forest > cave > none',
    peakDb: measure.peakDb,
    over: measure.over,
    maxJumpDb: Math.round(jump * 10) / 10,
    forestDb: middle,
    endDb: tail,
  });
  check(measure.over === 0, 'cross-fade: ' + measure.over + ' samples at full scale');
  check(middle > -45, 'cross-fade: silent after the change to forest (' + middle + ' dB)');
  check(jump < 8, 'cross-fade: the level jumps ' + jump + ' dB between 50 ms windows');
  check(tail < -80, 'cross-fade: not silent after fading to none (' + tail + ' dB)');

  if (process.env.LF_SFX_REPORT) {
    const file = path.resolve(ROOT, process.env.LF_SFX_REPORT);
    if (!file.startsWith(path.join(ROOT, 'out') + path.sep)) {
      throw new Error('LF_SFX_REPORT must name a file under out/');
    }
    const report = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    report.beds = rows;
    fs.writeFileSync(file, JSON.stringify(report, null, 1));
  }
  assert.deepEqual(await loggedErrors(evaluate), []);
  assert.deepEqual(fail, [], fail.length + ' check(s) failed:\n  ' + fail.join('\n  '));
}
