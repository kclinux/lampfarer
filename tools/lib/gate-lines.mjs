// What the gate (tools/test.mjs) asks of the tools it runs and how it reads the lines they print: the unit stage's
// command, its TAP report and its verdict, the build stage's line, and a tool's own summary line. Kept apart from the
// gate, which runs on import, so a test can read made-up output with the same code.

import { createHash } from 'node:crypto';

/**
 * The arguments of the unit stage's run of Node, before the test files: the test runner, with the TAP reporter that
 * readTapRun() reads, and the build constants preloaded. The reporter is named because the default differs between
 * the Node versions the project supports: on output that is not a terminal it is TAP up to Node 22 and the spec
 * reporter from Node 23.0.0 on (https://nodejs.org/api/test.html#test-reporters).
 */
export const UNIT_TEST_ARGUMENTS = Object.freeze([
  '--test',
  '--test-reporter=tap',
  '--import',
  './tools/lib/test-globals.mjs',
]);

/**
 * What a TAP report of the test runner says: the counts of its closing `# pass`, `# fail`, `# skipped` and `# todo`
 * lines, and for each failed test its `not ok` line with the lines under it (up to 27, without the duration and the
 * YAML markers).
 * @param {string} out the report
 * @returns {{ passed: number | null, failed: number | null, skipped: number | null, todo: number | null,
 *   failing: string[] }} the counts, null where the report has no such line; the lines that tell the failures
 */
export function readTapRun(out) {
  const lines = out.split('\n');
  /** @type {string[]} */
  const failing = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*not ok /.test(lines[i])) continue;
    failing.push(lines[i]);
    for (let j = i + 1; j < lines.length && j < i + 28 && !/^\s*(ok|not ok|# Subtest)/.test(lines[j]); j++) {
      if (!/duration_ms|^\s*---|^\s*\.\.\./.test(lines[j])) failing.push(lines[j]);
    }
  }
  return {
    passed: closingCount(out, 'pass'),
    failed: closingCount(out, 'fail'),
    skipped: closingCount(out, 'skipped'),
    todo: closingCount(out, 'todo'),
    failing,
  };
}

/**
 * The unit stage's verdict and line. It passes when the run exited with 0, its report could be read, and nothing
 * failed; a gate over all content also fails when a test was skipped or left to do, since then a check did not run
 * (docs/STANDARDS.md 1). A gate over some content sets prints the skips and to-dos and does not fail on them.
 * @param {ReturnType<typeof readTapRun>} report the run's report
 * @param {boolean} exited whether the run exited with 0
 * @param {number} files how many test files ran
 * @param {boolean} all whether the gate covers all content
 * @returns {[boolean, string]} the verdict and the line printed after the stage's name
 */
export function unitResult(report, exited, files, all) {
  const { passed, failed, skipped, todo } = report;
  const read = passed !== null && failed !== null && skipped !== null && todo !== null;
  const notRun = read && all && skipped + todo > 0;
  const line =
    files +
    ' file(s), ' +
    (passed ?? '?') +
    ' passed, ' +
    (failed ?? '?') +
    ' failed, ' +
    (skipped ?? '?') +
    ' skipped, ' +
    (todo ?? '?') +
    ' to-do' +
    (read ? '' : '; the test report could not be read') +
    (notRun ? '; a gate over all content runs every test' : '');
  return [exited && read && failed === 0 && !notRun, line];
}

/**
 * The build stage's line: the sizes of the release page and the debug page, and the release page's SHA-256, so the
 * page a reader downloads can be matched with the one the gate built.
 * @param {Buffer} releasePage the release page's bytes
 * @param {number} debugBytes the debug page's size in bytes
 * @returns {string} the line printed after the stage's name
 */
export function buildLine(releasePage, debugBytes) {
  return (
    'two builds, byte for byte equal; the same HTML with a track present (' +
    releasePage.length +
    ' and ' +
    debugBytes +
    ' bytes; release page SHA-256 ' +
    createHash('sha256').update(releasePage).digest('hex') +
    ')'
  );
}

/**
 * The count of one of a TAP report's closing lines (`# pass 12`): the last such line, as the runner prints them at the
 * end, after any diagnostic of a test.
 * @param {string} out the report
 * @param {'pass' | 'fail' | 'skipped' | 'todo'} word which line
 * @returns {number | null} the count, or null when the report has no such line
 */
function closingCount(out, word) {
  const matches = [...out.matchAll(new RegExp('^# ' + word + ' (\\d+)$', 'gm'))];
  return matches.length ? Number(matches[matches.length - 1][1]) : null;
}

/**
 * A tool's own summary: the last line of its output that starts with its prefix, so a warning Node prints after it
 * (on stderr, which the gate reads after stdout) does not stand in its place. When no line starts with the prefix (a
 * tool that stopped early), the last line of all, which then tells why.
 * @param {string} out the tool's output, stdout then stderr
 * @param {string} prefix the start of the tool's summary line, such as 'validate-story:'
 * @returns {string} the line, without the line ends around it; '' for no output
 */
export function summaryLine(out, prefix) {
  const lines = out.trim().split('\n');
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i].startsWith(prefix)) return lines[i];
  return lines[lines.length - 1] || '';
}
