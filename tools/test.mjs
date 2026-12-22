#!/usr/bin/env node
// The test gate (ARCHITECTURE 6): every check the project has, in one run.
// Usage: npm test [-- --content kernel,gameplay] [--only unit,forbidden] [--strict] [--audit] [--keep]
// Stages: deps lint unit forbidden rooms story build size package smoke e2e golden. Each prints PASS, FAIL or SKIP.
// --strict is the release gate: the rooms stage also proves every puzzle again and compares the result with the stored
// proofs.
// Builds into a fresh temporary folder made with fs.mkdtemp and removes only that folder. Never touches dist/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, fail } from './lib/util.mjs';
import { readCommandLine } from './lib/cli.mjs';
import { parseSets, SET_NAMES } from './lib/content-list.mjs';
import { RELEASE_PAGE, DEBUG_PAGE } from './lib/product.mjs';
import { UNIT_TEST_ARGUMENTS, readTapRun, unitResult, buildLine, summaryLine } from './lib/gate-lines.mjs';

const STAGES = [
  'deps',
  'lint',
  'unit',
  'forbidden',
  'rooms',
  'story',
  'build',
  'size',
  'package',
  'smoke',
  'e2e',
  'golden',
];
// The checks of tools/lint.mjs that fail the gate (docs/STANDARDS.md 1): every one that reads 0 (dup: under its
// ceiling in .jscpd.json). ESLint fails on errors, and on a warning count (complexity, size, depth, parameters, `any`)
// above its recorded baseline. The gate reads the tree alone and needs no network, so the same commit always gives
// the same result. The dependency audit asks the npm registry, whose answer changes as advisories are published: it
// runs with --audit (nothing at high or above), and CI runs it on every push and every week
// (.github/workflows/audit.yml).
const LINT_ENFORCED = ['format', 'eslint', 'types', 'deps', 'members', 'dup', 'docs'];
const { values: args } = readCommandLine({
  usage: 'npm test [-- --content kernel,gameplay] [--only unit,forbidden] [--strict] [--audit] [--keep]',
  options: {
    content: { type: 'string' },
    only: { type: 'string' },
    strict: { type: 'boolean', default: false },
    audit: { type: 'boolean', default: false },
    keep: { type: 'boolean', default: false },
  },
});
let sets;
try {
  sets = parseSets(args.content);
} catch (error) {
  fail(/** @type {Error} */ (error).message);
}
const all = SET_NAMES.every((setName) => sets.has(setName));
const contentArgument = all ? 'all' : [...sets].join(',');
const only = args.only ? args.only.split(',') : STAGES;
for (const stageName of only) {
  if (!STAGES.includes(stageName)) fail('Unknown stage "' + stageName + '". Stages: ' + STAGES.join(' '));
}
const prefixes = all ? null : [...sets];
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-test-'));
const environment = Object.assign({}, process.env, { LF_TMP_OUT: temporary });
const buildA = path.join(temporary, 'a'),
  buildB = path.join(temporary, 'b');
let built = false;

/**
 * Runs a tool with this Node, in the root folder, and prints its output when it fails or when asked.
 * @param {string[]} cmd the script and its arguments
 * @param {{ quiet?: boolean, show?: boolean }} [options] quiet: print nothing on a failure; show: print the output
 *   always
 * @returns {{ ok: boolean, out: string }} ok when it exited with 0; its output and its errors, as one text
 */
function run(cmd, options = {}) {
  const result = spawnSync(process.execPath, cmd, {
    cwd: ROOT,
    env: environment,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const out = (result.stdout || '') + (result.stderr || '');
  if ((result.status !== 0 && !options.quiet) || options.show) {
    process.stdout.write(out.endsWith('\n') || !out ? out : out + '\n');
  }
  return { ok: result.status === 0, out };
}
/**
 * The last line of a tool's output, without the line ends around it.
 * @param {string} out the output
 * @returns {string} its last line, or '' when there is none
 */
function lastLine(out) {
  const lines = out.trim().split('\n');
  return lines[lines.length - 1] || '';
}
/**
 * The test files of a folder that belong to the chosen content sets, sorted.
 * @param {string} dir the folder, from the root
 * @param {string} suffix the end of a test file's name
 * @returns {string[]} their paths from the root
 */
function testFiles(dir, suffix) {
  const folder = path.join(ROOT, dir);
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder)
    .filter((file) => file.endsWith(suffix) && (!prefixes || prefixes.some((prefix) => file.startsWith(prefix + '.'))))
    .sort()
    .map((file) => dir + '/' + file);
}
/**
 * Builds once into the first build folder; later calls give the first result.
 * @returns {boolean} true when the build passed
 */
function ensureBuild() {
  if (built) return true;
  const result = run(['tools/build.mjs', '--out', buildA, '--content', contentArgument, '--quiet']);
  built = result.ok;
  return result.ok;
}

/**
 * What a stage gives: PASS, FAIL or SKIP, and the line printed after its name.
 * @typedef {[boolean | 'skip', string]} StageResult
 */
/** @type {Record<string, () => StageResult>} the stages by name */
const stage = {
  deps() {
    const result = run(['tools/check-deps.mjs']);
    return [result.ok, lastLine(result.out)];
  },
  lint() {
    const enforce = args.audit ? LINT_ENFORCED.concat('audit') : LINT_ENFORCED;
    const result = run(['tools/lint.mjs', '--enforce', enforce.join(',')], { show: true });
    return [result.ok, lastLine(result.out).replace(/^lint: /, '')];
  },
  unit() {
    const files = testFiles('tests/unit', '.test.mjs');
    if (!files.length) return ['skip', 'no unit test files for ' + contentArgument];
    const result = run([...UNIT_TEST_ARGUMENTS, ...files], { quiet: true });
    const report = readTapRun(result.out);
    // print the failing subtests only, not the whole TAP stream
    if (!result.ok) for (const line of report.failing) console.log(line);
    // A report the gate cannot read is not a pass, and neither is a skip or a to-do in a gate over all content
    // (docs/STANDARDS.md 1: a check that cannot run never counts as one).
    return unitResult(report, result.ok, files.length, all);
  },
  forbidden() {
    if (!ensureBuild()) return [false, 'the build failed'];
    const result = run(['tools/check-forbidden.mjs', '--build', buildA, '--content', contentArgument]);
    // The old-name check (the rename to Lampfarer): what ships and is exported holds the old name only where allowed.
    const named = run(['tools/check-name.mjs', '--build', buildA]);
    return [result.ok && named.ok, lastLine(result.out) + '; ' + lastLine(named.out)];
  },
  rooms() {
    if (!sets.has('levels')) return ['skip', 'levels is not in --content'];
    const result = run(['tools/validate-rooms.mjs', '--quiet']);
    if (!result.ok) return [false, 'validate-rooms failed'];
    const solved = run(['tools/solve.mjs', '--all', '--check']);
    if (!solved.ok || !args.strict) return [solved.ok, lastLine(solved.out)];
    // The release gate also proves every room again and holds the stored proof files to that, byte for byte:
    // a stored proof is then known to be what the solver derives, not only one that still replays (about 4 min).
    const verified = run(['tools/solve.mjs', '--all', '--verify', '--quiet']);
    return [
      verified.ok,
      lastLine(solved.out) + (verified.ok ? '; stored proofs equal a new derivation' : '; ' + lastLine(verified.out)),
    ];
  },
  story() {
    if (!sets.has('story')) return ['skip', 'story is not in --content'];
    const result = run(['tools/validate-story.mjs', '--quiet']);
    return [result.ok, summaryLine(result.out, 'validate-story:')];
  },
  build() {
    if (!ensureBuild()) return [false, 'the build failed'];
    const result = run(['tools/build.mjs', '--out', buildB, '--content', contentArgument, '--quiet']);
    if (!result.ok) return [false, 'the second build failed'];
    const names = [RELEASE_PAGE, DEBUG_PAGE, 'release.sha256', 'BUILD.txt'];
    for (const name of names) {
      if (!fs.readFileSync(path.join(buildA, name)).equals(fs.readFileSync(path.join(buildB, name)))) {
        return [false, 'two builds differ in ' + name];
      }
    }
    // A third release build with one stub track present: the HTML must not change with the tracks that are there.
    const buildC = path.join(temporary, 'c'),
      stubAssets = path.join(temporary, 'assets');
    const silentTrack = run(['tools/make-silent-mp3.mjs', '--out', path.join(stubAssets, 'music'), '--ids', 'title']);
    const thirdBuild = silentTrack.ok
      ? run([
          'tools/build.mjs',
          '--out',
          buildC,
          '--only',
          'release',
          '--content',
          contentArgument,
          '--assets',
          stubAssets,
          '--quiet',
        ])
      : silentTrack;
    if (!thirdBuild.ok) return [false, 'the build with a stub track failed'];
    if (!fs.existsSync(path.join(buildC, 'release/music/title.mp3'))) {
      return [false, 'the stub track was not copied into release/music/'];
    }
    if (!fs.readFileSync(path.join(buildA, names[0])).equals(fs.readFileSync(path.join(buildC, names[0])))) {
      return [false, 'the release HTML changed when a track was present'];
    }
    if (!/release\/music\/title\.mp3/.test(fs.readFileSync(path.join(buildC, 'release.sha256'), 'utf8'))) {
      return [false, 'release.sha256 does not list the track'];
    }
    return [
      true,
      buildLine(fs.readFileSync(path.join(buildA, names[0])), fs.statSync(path.join(buildA, names[1])).size),
    ];
  },
  size() {
    if (!ensureBuild()) return [false, 'the build failed'];
    const result = run(['tools/size-report.mjs', '--build', buildA]);
    return [result.ok, result.out.trim().split('\n').slice(-2).join('; ')];
  },
  package() {
    if (!ensureBuild()) return [false, 'the build failed'];
    const result = run(['tools/check-package.mjs', '--build', buildA]);
    return [result.ok, lastLine(result.out)];
  },
  // The page opens and plays; with all content, every room of the game also opens once (tools/sweep.mjs, about 75
  // seconds), and a room with an error, a missing object or a page problem fails the stage.
  smoke() {
    if (!ensureBuild()) return [false, 'the build failed'];
    const result = run(
      ['tools/smoke.mjs', '--build', buildA].concat(all ? [] : ['--partial', '--content', contentArgument]),
    );
    const notes = result.out
      .split('\n')
      .filter((line) => /playwright|localStorage|skipped|accepted|partial build/.test(line))
      .map((line) => line.replace(/^smoke: /, ''));
    const line =
      lastLine(result.out).replace(/^smoke: /, '') + (notes.length ? ' [' + [...new Set(notes)].join('; ') + ']' : '');
    if (!all || !result.ok) return [result.ok, line];
    const sweep = run(['tools/sweep.mjs', '--build', buildA, '--out', path.join(temporary, 'sweep')]);
    return [
      sweep.ok,
      line +
        '; ' +
        lastLine(sweep.out)
          .replace(/^sweep: /, '')
          .replace(/ -> .*$/, ''),
    ];
  },
  e2e() {
    if (!ensureBuild()) return [false, 'the build failed'];
    const files = testFiles('tests/e2e', '.mjs');
    if (!files.length) return ['skip', 'no e2e scenario files for ' + contentArgument];
    const result = run(
      ['tools/e2e.mjs', '--build', buildA].concat(
        prefixes ? ['--prefix', prefixes.join(',')] : [],
        all ? [] : ['--partial'],
      ),
    );
    return [result.ok, lastLine(result.out).replace(/^e2e: /, '')];
  },
  // The behavior baseline (tools/trace.mjs): the scripted scenarios must trace exactly as recorded in tests/golden/.
  golden() {
    if (!all) return ['skip', 'the golden traces are of the whole game; this gate builds ' + contentArgument + ' only'];
    if (!ensureBuild()) return [false, 'the build failed'];
    const result = run(['tools/trace.mjs', '--build', buildA]);
    return [result.ok, lastLine(result.out).replace(/^trace: /, '')];
  },
};

let failed = 0;
console.log('gate: content ' + contentArgument + ', node ' + process.version);
for (const name of STAGES) {
  if (!only.includes(name)) continue;
  let result;
  try {
    result = stage[name]();
  } catch (error) {
    result = [false, 'the stage threw: ' + (error && /** @type {Error} */ (error).message)];
  }
  const [outcome, msg] = result;
  const word = outcome === 'skip' ? 'SKIP' : outcome ? 'PASS' : 'FAIL';
  if (word === 'FAIL') failed++;
  console.log(word.padEnd(5) + name.padEnd(10) + (msg || ''));
}
if (args.keep) console.log('gate: kept ' + temporary);
else if (path.basename(temporary).startsWith('lf-test-') && path.dirname(temporary) === path.resolve(os.tmpdir())) {
  fs.rmSync(temporary, { recursive: true, force: true });
}
console.log('gate: ' + (failed ? 'FAIL (' + failed + ' stage(s))' : 'PASS'));
process.exit(failed ? 1 : 0);
