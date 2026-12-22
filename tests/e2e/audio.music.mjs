// The fallback score in a real browser (ARCHITECTURE 3.10): each of the nine tracks is rendered through the real
// chain (buses, compressor, soft clip, reverb) on an offline context at the default option volumes, and
// the samples are measured. Nobody can listen in the test container: this proves the numbers, not the music.
//
// By default (the gate) each track is rendered for 22 s around its loop point, which is enough for: not
// silent, not clipped, the seam no rougher than the other bar lines, a spread spectrum, and levels in the
// same region. Two environment variables turn it into the full measurement (about five minutes):
//   LF_MUSIC_FULL=1              render each whole loop plus twelve seconds; the loudness of the nine loops
//                                must then sit within 2 dB of each other
//   LF_MUSIC_WAV=out/<folder>    with LF_MUSIC_FULL: also write <trackId>.wav there (48 kHz, 16 bit), one
//                                loop and the first bars again, for a person to listen to. Under out/ only.
//   LF_MUSIC_REPORT=1            print the measured numbers
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRACK_IDS } from '../../src/core/const.js';
import { groupCaller, pollUntil, loggedErrors, read } from './lib/scenario.mjs';

// The reports of the score's measuring tools, LF.extensions.aumusic (src/audio/tracks/zz_au_music.debug.js, which lists
// each field).
/**
 * The energy of a render by band, in per cent (below 60 Hz, to 250, to 500, to 2000, to 6000, above), and above 2 kHz.
 * @typedef {{ sub: number, low: number, lowmid: number, mid: number, high: number, air: number, above2k: number }}
 *   LabBands
 */
/** @typedef {{ jump: number, bend: number, step: number }} LabEdge the roughness at a bar line or the loop seam */
/**
 * One note of one instrument, bare (`note`): the error that stopped it, the samples that are not numbers, its peak,
 * where it stops ringing (s) and its last sample.
 * @typedef {{ error: string, nan: number, peak: number, ends: number, endLevel: number }} LabNote
 */
/**
 * A track through the real chain (`render`): the error that stopped it, the problems of the score, the rate and the
 * loop length, the levels (dB), samples at full scale, each time round the loop, the loop seam and the worst other
 * bar line, the bands, and the quietest and loudest 0.4 s.
 * @typedef {{ error?: string, problems: string[], rate: number, loopLen: number, peakDb: number, preMasterPeakDb:
 *   number, over: number, loops: { rmsDb: number, lufs: number, peakDb: number }[], seam: (LabEdge & { at: number }) |
 *   null, bars2: LabEdge, bands: LabBands, quiet: number, loud: number }} LabRender
 */
/** @typedef {{ rmsDb: number, peakDb: number, lufs: number, over: number }} LabLevel a stretch of the last render */
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['audio'];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FULL = process.env.LF_MUSIC_FULL === '1',
  REPORT = process.env.LF_MUSIC_REPORT === '1';
const BAND = ['harp', 'pizz', 'flute', 'reed', 'fiddle', 'strings', 'cello', 'horn', 'choir', 'glass', 'drum'];
// The live part reads the audio thread, which runs on real time: a poll every 16 ms for a state, and up to
// PEAK_TRIES reads PEAK_GAP_MS apart (about 3 s) for sound at the analyser.
const POLL_MS = 16,
  PEAK_TRIES = 100,
  PEAK_GAP_MS = 30;
const BEFORE = 14,
  AFTER = 8,
  TAIL = 12; // seconds: the gate's window around the seam; the full render's second pass

function wavFolder() {
  const wavSetting = process.env.LF_MUSIC_WAV;
  if (!wavSetting || !FULL) return null;
  const dir = path.resolve(ROOT, wavSetting),
    out = path.join(ROOT, 'out') + path.sep;
  assert.ok(dir.startsWith(out), 'LF_MUSIC_WAV must be a folder under out/ (never assets/): ' + dir);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
/**
 * The 44-byte header of a WAV file of 16-bit stereo PCM at 48 kHz.
 * @param {number} bytes the length of the sample data in bytes
 * @returns {Buffer} the header
 */
function wavHeader(bytes) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + bytes, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(48000, 24);
  header.writeUInt32LE(48000 * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(bytes, 40);
  return header;
}

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  // The offline measurements of the score, by name: LF.extensions.aumusic.<name>(...args).
  /** @typedef {import('./lib/scenario.mjs').DebugGroups['aumusic']} MusicLab the measuring tools of the score */
  /**
   * The names of the measurements (the tools that are functions).
   * @typedef {{ [P in keyof MusicLab]: MusicLab[P] extends (...args: never[]) => unknown ? P : never }[keyof MusicLab]}
   *   LabName
   */
  /** @typedef {{ [P in LabName]: MusicLab[P] extends (...args: infer A) => unknown ? A : never }} LabArgs their arguments */
  /** @typedef {{ [P in LabName]: (...args: LabArgs[P]) => unknown }} LabTools each, by name */
  /** @type {<T = unknown, K extends LabName = LabName>(name: K, ...args: LabArgs[K]) => Promise<T>} */
  const lab = (name, ...args) =>
    groupCaller(evaluate, 'aumusic')(
      (LF, labName, labArgs) => {
        /** @type {LabTools} */
        const tools = LF.extensions.aumusic;
        return tools[labName](...labArgs);
      },
      name,
      args,
    );
  await evaluate('LF.manual(true)');
  assert.ok(
    await evaluate('!!(LF.extensions.aumusic && LF.extensions.audio)'),
    'the measuring tools are in the debug build',
  );
  assert.deepEqual(await lab('errors'), {}, 'no track has a notation error');
  /** @type {Record<string, string[]>} */
  const check = await read(evaluate, 'LF.extensions.audio.check()');
  for (const id of TRACK_IDS) assert.equal(check['track:' + id], undefined, id + ' passes the kernel field checks');
  /** @type {import('./lib/scenario.mjs').Registry} */
  const registry = await read(evaluate, 'LF.registry()');
  for (const id of TRACK_IDS) assert.ok(registry.track.includes(id), 'track ' + id + ' is defined');
  for (const id of BAND) assert.ok(registry.instrument.includes(id), 'instrument ' + id + ' is defined');

  // ---- One note of each instrument, bare: it sounds, it is finite, it is not hot, and it ends at exactly zero.
  for (const instrument of BAND) {
    for (const midi of instrument === 'drum' ? [35, 36, 38, 42, 49, 51] : [45, 62, 79]) {
      /** @type {LabNote} */
      const note = await lab('note', instrument, midi, 0.5, 1);
      const what = instrument + ' ' + midi;
      assert.equal(note.error, '', what);
      assert.equal(note.nan, 0, what + ': not a number');
      assert.ok(note.peak > 0.02 && note.peak < 0.8, what + ': peak ' + note.peak);
      assert.equal(note.endLevel, 0, what + ': still sounding 4.5 s after the note');
      assert.ok(note.ends < 4.6, what + ': rings for ' + note.ends + ' s');
    }
  }

  // ---- Each track through the real chain.
  /** @type {Record<string, { loop: number, lufs: number } & Record<string, unknown>>} */
  const rows = {};
  const dir = wavFolder();
  for (const id of TRACK_IDS) {
    /** @type {number} */
    const loopLen = await lab('loop', id);
    const from = FULL ? 0 : Math.max(0, loopLen - BEFORE);
    const seconds = FULL ? loopLen + TAIL : loopLen - from + AFTER;
    /** @type {LabRender} */
    const rendered = await lab('render', id, seconds, { from });
    assert.ok(!rendered.error, id + ': ' + rendered.error);
    assert.deepEqual(rendered.problems, [], id + ': the track compiles with problems');
    assert.equal(rendered.rate, 48000);
    assert.ok(Math.abs(rendered.loopLen - loopLen) < 0.01, id + ': loop length');
    // Not silent, and no hole: the quietest 0.4 s is still music.
    /** @type {LabLevel} */
    const body = await lab('level', 2, seconds - 0.5);
    assert.ok(body.rmsDb > -30 && body.rmsDb < -16, id + ': level ' + body.rmsDb + ' dB');
    assert.ok(rendered.quiet > -45, id + ': a hole in the music (' + rendered.quiet + ' dB)');
    // Not clipped: no sample at full scale, the peak clear of the soft clip, and the compressor not leaned on.
    assert.equal(rendered.over, 0, id + ': samples at full scale');
    assert.ok(rendered.peakDb <= -3, id + ': peak ' + rendered.peakDb + ' dB');
    assert.ok(
      rendered.preMasterPeakDb <= -6,
      id + ': the mix reaches the compressor at ' + rendered.preMasterPeakDb + ' dB',
    );
    // The seam: samples either side of the loop point move no more roughly than at the other bar lines.
    assert.ok(rendered.seam, id + ': the render reaches the loop point');
    assert.ok(
      rendered.seam.jump <= Math.max(rendered.bars2.jump * 2, 0.06) && rendered.seam.jump < 0.15,
      id + ': seam jump ' + rendered.seam.jump + ', other bar lines ' + rendered.bars2.jump,
    );
    assert.ok(
      rendered.seam.bend <= Math.max(rendered.bars2.bend * 2, 0.06) && rendered.seam.bend < 0.15,
      id + ': seam bend ' + rendered.seam.bend + ', other bar lines ' + rendered.bars2.bend,
    );
    assert.ok(
      Math.abs(rendered.seam.step) <= Math.max(Math.abs(rendered.bars2.step) + 3, 9),
      id + ': the level steps ' + rendered.seam.step + ' dB at the seam',
    );
    // The music goes on after the loop point (the first bars again), at the level it had before it.
    /** @type {LabLevel} */
    const beforeSeam = await lab('level', rendered.seam.at - 6, rendered.seam.at),
      /** @type {LabLevel} */
      post = await lab('level', rendered.seam.at, rendered.seam.at + 6);
    assert.ok(
      post.rmsDb > -34 && Math.abs(post.rmsDb - beforeSeam.rmsDb) < 12,
      id + ': ' + beforeSeam.rmsDb + ' dB before the seam, ' + post.rmsDb + ' dB after',
    );
    // The spectrum is not all in one band, and the top is not empty.
    const bands = rendered.bands;
    for (const band of /** @type {const} */ (['sub', 'low', 'lowmid', 'mid', 'high', 'air'])) {
      assert.ok(bands[band] <= 62, id + ': ' + bands[band] + ' % of the energy is in the ' + band + ' band');
    }
    assert.ok(bands.sub <= 12, id + ': ' + bands.sub + ' % below 60 Hz');
    assert.ok(
      bands.mid + bands.high + bands.air >= 15,
      id + ': only ' + (bands.mid + bands.high + bands.air) + ' % above 500 Hz',
    );
    assert.ok(
      bands.high + bands.air >= 0.4 && bands.high + bands.air <= 15,
      id + ': ' + (bands.high + bands.air) + ' % above 2 kHz',
    );
    rows[id] = {
      loop: rendered.loopLen,
      peakDb: rendered.peakDb,
      rmsDb: FULL ? rendered.loops[0].rmsDb : body.rmsDb,
      lufs: FULL ? rendered.loops[0].lufs : body.lufs,
      seam: rendered.seam,
      bars: rendered.bars2,
      bands,
      above2k: bands.above2k,
      quiet: rendered.quiet,
      loud: rendered.loud,
    };
    if (FULL) assert.equal(rendered.loops.length, 1, id + ': one whole loop was measured');
    if (dir) {
      // One loop and the first bars again, with the last 1.5 s faded so the file does not end on a cut.
      const parts = [];
      for (let second = 0; second < seconds; second += 10) {
        /** @type {string} */
        const pcm64 = await lab('pcm', second, Math.min(seconds, second + 10));
        parts.push(Buffer.from(pcm64, 'base64'));
      }
      const pcm = Buffer.concat(parts),
        frames = pcm.length / 4,
        fade = Math.round(1.5 * 48000);
      for (let i = Math.max(0, frames - fade); i < frames; i++) {
        const gain = (frames - i) / fade;
        pcm.writeInt16LE(Math.round(pcm.readInt16LE(i * 4) * gain), i * 4);
        pcm.writeInt16LE(Math.round(pcm.readInt16LE(i * 4 + 2) * gain), i * 4 + 2);
      }
      fs.writeFileSync(path.join(dir, id + '.wav'), Buffer.concat([wavHeader(pcm.length), pcm]));
    }
    if (REPORT) console.log('music: ' + id.padEnd(12) + JSON.stringify(rows[id]));
  }

  // ---- Beside each other. The whole loops within 2 dB (full run); the windows of the gate within 5 dB.
  const loudness = TRACK_IDS.map((id) => rows[id].lufs),
    spread = Math.round((Math.max(...loudness) - Math.min(...loudness)) * 10) / 10;
  if (REPORT) {
    console.log(
      'music: loudness ' +
        Math.min(...loudness) +
        ' to ' +
        Math.max(...loudness) +
        ' LUFS, spread ' +
        spread +
        ' dB (' +
        (FULL ? 'whole loops' : 'the 22 s around each seam') +
        ')',
    );
  }
  assert.ok(
    spread <= (FULL ? 2 : 5),
    'the tracks differ by ' + spread + ' dB in loudness: ' + JSON.stringify(loudness),
  );
  for (const id of TRACK_IDS) {
    assert.ok(rows[id].lufs >= -24 && rows[id].lufs <= -17, id + ': ' + rows[id].lufs + ' LUFS');
  }

  // ---- Under speech: the engine's duck takes the music down by about 7 dB (x0.45) and brings it back.
  {
    const id = 'hearthglade',
      loopLen = rows[id].loop,
      from = loopLen - BEFORE;
    await lab('render', id, 16, { from });
    /** @type {LabLevel} */
    const plain = await lab('level', 6, 9),
      /** @type {LabLevel} */
      late = await lab('level', 12, 15);
    await lab('render', id, 16, { from, duckAt: 5 });
    /** @type {LabLevel} */
    const ducked = await lab('level', 6, 9),
      /** @type {LabLevel} */
      back = await lab('level', 12, 15);
    const drop = Math.round((ducked.rmsDb - plain.rmsDb) * 10) / 10;
    if (REPORT) console.log('music: duck ' + drop + ' dB, back to ' + back.rmsDb + ' (was ' + late.rmsDb + ')');
    assert.ok(drop <= -5.5 && drop >= -8.5, 'the duck lowers the music by ' + drop + ' dB');
    assert.ok(
      Math.abs(back.rmsDb - late.rmsDb) < 0.6,
      'after the duck the music is back at its level: ' + back.rmsDb + ' against ' + late.rmsDb,
    );
  }

  // ---- Live, the way a player gets it: there is no music file beside this page, so asking for a track by
  //      its id finds no file and the score takes over. (Read from the context; nobody hears it here.)
  {
    const update = () => evaluate('LF.extensions.audio.update()');
    const audioCall = groupCaller(evaluate, 'audio');
    /**
     * Waits until fn(LF) gives a truthy value, updating the audio module before each read; resolves to that value.
     * @template [T=unknown]
     * @param {(LF: import('./lib/scenario.mjs').GroupApi<'audio'>) => unknown} fn what is read in the page
     * @param {number} ms the deadline in milliseconds
     * @param {string} what a phrase naming what is awaited, for the failure message
     * @returns {Promise<T>} fn's first truthy value, in the shape the caller states
     */
    const until = async (fn, ms, what) => {
      /** @type {T | undefined} */
      let value;
      await pollUntil(
        async () => {
          await update();
          value = await audioCall(fn);
          return !!value;
        },
        { timeoutMs: ms, intervalMs: POLL_MS, what },
      );
      return /** @type {T} */ (value); // set by the check that held
    };
    // The highest analyser peak seen before one reaches 0.01, or after PEAK_TRIES reads.
    const livePeak = async () => {
      let peak = 0;
      for (let i = 0; i < PEAK_TRIES && peak < 0.01; i++) {
        await update();
        await new Promise((resolve) => setTimeout(resolve, PEAK_GAP_MS));
        peak = Math.max(peak, await read(evaluate, 'LF.extensions.audio.livePeak()'));
      }
      return peak;
    };
    await evaluate('LF.extensions.audio.init()');
    await page.mouse.click(480, 300);
    await until(
      (LF) => LF.extensions.audio.state().contextState === 'running',
      5000,
      'a running context after the click',
    );
    try {
      await evaluate('LF.extensions.audio.option("musicSource", "auto")');
      await evaluate('LF.extensions.audio.Music.play("hearthglade", { fade: 0.2 })');
      /** @type {import('./lib/scenario.mjs').MusicInfo} */
      const info = await until(
        (LF) => {
          const musicInfo = LF.extensions.audio.Music.info();
          return musicInfo.kind === 'synth' && musicInfo.synthActive === 1 ? musicInfo : null;
        },
        8000,
        'the score to take over from the missing file',
      );
      assert.equal(info.current, 'hearthglade');
      let peak = await livePeak();
      assert.ok(peak >= 0.01 && peak < 0.9, 'hearthglade reaches the live output: analyser peak ' + peak);
      // A switch of track (village to boss): one playing, the old one fading and then released.
      await evaluate('LF.extensions.audio.option("musicSource", "synth")');
      await evaluate('LF.extensions.audio.Music.play("colossus", { fade: 0.3 })');
      await until(
        (LF) => {
          const musicInfo = LF.extensions.audio.Music.info();
          return (
            musicInfo.current === 'colossus' &&
            musicInfo.kind === 'synth' &&
            musicInfo.synthActive === 1 &&
            musicInfo.synth === 1
          );
        },
        6000,
        'the old track to be released after the cross-fade',
      );
      peak = await livePeak();
      assert.ok(peak >= 0.01 && peak < 0.9, 'colossus reaches the live output: analyser peak ' + peak);
      if (REPORT) console.log('music: live analyser peak ' + peak.toFixed(3));
      await evaluate('LF.extensions.audio.Music.stop(0.1)');
      await until((LF) => LF.extensions.audio.Music.info().synthActive === 0, 4000, 'the music to stop');
    } finally {
      // Leave the music stopped and the option at its default for the next scenario; a failure here must not hide
      // the failure that brought the test to this point.
      await audioCall((LF) => {
        const audio = LF.extensions.audio;
        audio.Music.stop(0);
        audio.Music.duck(1, 0);
        audio.option('musicSource', 'auto');
      }).catch(() => {});
    }
  }

  // ---- Nothing went wrong on the way, and no track or instrument of the score fell back to a placeholder.
  assert.deepEqual(await loggedErrors(evaluate), [], 'no error was logged');
  const mine = TRACK_IDS.map((id) => 'track:' + id).concat(BAND.map((id) => 'instrument:' + id));
  /** @type {string[]} */
  const logged = await read(evaluate, 'LF.missing');
  const missing = logged.filter((key) => mine.includes(key));
  assert.deepEqual(missing, [], 'a track or an instrument of the score is missing');
}
