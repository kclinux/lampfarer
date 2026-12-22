// The listening pack: renders for a person to hear, since a headless test cannot listen.
// The check: the pack render works (two effects, their length and level).
// LF_SFX_PACK=1 also renders the whole pack into out/audio-sfx/renders/ (never under assets/; these are not game
// files): one MP3 per family with each effect played twice, a gap after each, in the design table's order;
// one MP3 per ambience bed (45 s); and ORDER.txt, which says what plays when. WAV from the offline render,
// then ffmpeg (run with an argument list, no shell) to MP3 at 160 kbps. That render is a tool for a listener, not a
// check, so the gate does not run it and does not report it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DESIGN, FAMILIES } from '../unit/audio.sfx-design.mjs';
import { groupCaller, read } from './lib/scenario.mjs';
import { TITLE } from '../../tools/lib/product.mjs';
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['audio'];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'out/audio-sfx/renders');
const BEDS = ['village', 'forest', 'cave', 'forge', 'hollow'];

/**
 * A listening sequence as the sound lab renders it (src/audio/sfx/au_lab.debug.js, `pack`): its sample rate and
 * length, each play's effect and start in seconds, its peak, and its 16-bit stereo PCM in base64.
 * @typedef {{ rate: number, seconds: number, order: { id: string, at: number }[], peakDb: number, pcm: string }} Pack
 */

/**
 * Writes 16-bit stereo PCM as a WAV file.
 * @param {string} file the path to write
 * @param {string} b64 the PCM, in base64
 * @param {number} rate the sample rate
 * @returns {number} the file's length in seconds
 */
function wav(file, b64, rate) {
  const pcm = Buffer.from(b64, 'base64'),
    header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(file, Buffer.concat([header, pcm]));
  return pcm.length / 4 / rate;
}
/**
 * Encodes a WAV file as MP3 with ffmpeg (an argument list, no shell).
 * @param {string} wavFile the WAV file
 * @param {string} mp3File the MP3 file to write
 */
function mp3(wavFile, mp3File) {
  execFileSync(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-i', wavFile, '-codec:a', 'libmp3lame', '-b:a', '160k', mp3File],
    { stdio: 'pipe' },
  );
}

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  await evaluate('LF.manual(true)');
  // The render behind the pack: two effects, each twice, 0.5 s gaps.
  /** @type {Pack} */
  const pack = await read(evaluate, 'LF.extensions.sfxlab.pack(["hit_soft", "pickup_glim"], 0.5)');
  assert.equal(pack.order.length, 4);
  assert.ok(pack.peakDb > -30 && pack.peakDb < -0.5, 'pack level ' + pack.peakDb);
  assert.equal(
    Buffer.from(pack.pcm, 'base64').length,
    Math.round(pack.seconds * pack.rate) * 4,
    'one 16-bit stereo frame per sample',
  );
  if (process.env.LF_SFX_PACK) await renderPack(evaluate);
}

/**
 * Renders the whole listening pack (LF_SFX_PACK=1), as the header describes.
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
async function renderPack(evaluate) {
  const call = groupCaller(evaluate, 'sfxlab');
  fs.mkdirSync(path.join(OUT, 'wav'), { recursive: true });
  const lines = [
    TITLE + ' sound effects: listening pack (rendered offline, 44.1 kHz, the real master chain at the',
    'default volumes; MP3 160 kbps). Each effect plays twice (two different random pitches) with a gap after each.',
    'Measured, not heard: these files are for a person to listen to.',
    '',
  ];
  for (const family of FAMILIES) {
    const ids = Object.keys(DESIGN).filter((id) => DESIGN[id][0] === family);
    /** @type {Pack} */
    const pack = await call((LF, list) => LF.extensions.sfxlab.pack(list, 0.6, 44100), ids);
    const wavPath = path.join(OUT, 'wav', family + '.wav'),
      mp3Path = path.join(OUT, family + '.mp3');
    const seconds = wav(wavPath, pack.pcm, pack.rate);
    mp3(wavPath, mp3Path);
    lines.push(family + '.mp3  (' + seconds.toFixed(1) + ' s, peak ' + pack.peakDb + ' dBFS)');
    for (let i = 0; i < pack.order.length; i += 2) {
      lines.push(
        '  ' +
          pack.order[i].at.toFixed(2).padStart(7) +
          ' s  ' +
          pack.order[i].id.padEnd(22) +
          DESIGN[pack.order[i].id][3],
      );
    }
    lines.push('');
  }
  lines.push('Ambience beds, 45 s each, as they play under a room:');
  for (const id of BEDS) {
    /** @type {{ pcm: string, rmsDb: number, peakDb: number }} */
    const bedRender = await call((LF, bed) => LF.extensions.sfxlab.bed(bed, 45, true, 44100), id);
    const wavPath = path.join(OUT, 'wav', 'amb_' + id + '.wav'),
      mp3Path = path.join(OUT, 'amb_' + id + '.mp3');
    const seconds = wav(wavPath, bedRender.pcm, 44100);
    mp3(wavPath, mp3Path);
    lines.push(
      'amb_' +
        id +
        '.mp3  (' +
        seconds.toFixed(1) +
        ' s, RMS ' +
        bedRender.rmsDb +
        ' dBFS, peak ' +
        bedRender.peakDb +
        ' dBFS)',
    );
  }
  fs.writeFileSync(path.join(OUT, 'ORDER.txt'), lines.join('\n') + '\n');
}
