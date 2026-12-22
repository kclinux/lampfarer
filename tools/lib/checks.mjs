// How a lint stage runs its checks and reads what each tool printed: the public gate's tools/lint.mjs and any other
// runner of the same tools. Node only. Never bundled.
// A check that cannot run is "not run" and fails the run: it is never a pass (docs/STANDARDS.md 1).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './util.mjs';

const BIN = path.join(ROOT, 'node_modules', '.bin');
const OUTPUT_MAX = 256 * 1024 * 1024; // bytes a check may print (ESLint's JSON for the whole tree is large)

/**
 * A command to run: the program and its arguments.
 * @typedef {{ exe: string, args: string[] }} Command
 */

/**
 * What one command printed (standard output, then standard error) and its exit code.
 * @typedef {{ out: string, status: number | null }} Output
 */

/**
 * What a check found: count is the number of findings (0 is clean), text says what they are, short, when given,
 * stands for count in the one-line summary, and details are printed one per line under the check's line.
 * @typedef {{ count: number, text: string, short?: string, details?: string[] }} Finding
 */

/**
 * One check. name: the word used in --enforce and in the report. files, when given, lists what the check looks at;
 * with none the check is not run and reports "none present". run(files): the commands. read(outs): what they found.
 * network: true for a check that asks a server, whose answer can change from one day to the next; the caller decides
 * whether to run it.
 * @typedef {{ name: string, files?: () => string[], run: (files: string[]) => Command[],
 *   read: (outs: Output[]) => Finding, network?: boolean }} Check
 */

/**
 * A package's command from node_modules/.bin, run with this Node.
 * @param {string} name the command's name
 * @param {string[]} args its arguments
 * @returns {Command} the command
 * @throws {Error} when the package is not installed
 */
export function nodeTool(name, args) {
  const file = path.join(BIN, name);
  if (!fs.existsSync(file)) throw new Error(name + ' is not installed (run: npm ci)');
  return { exe: process.execPath, args: [file, ...args] };
}

/**
 * npm itself: the copy that started this run (npm test sets npm_execpath), else the one installed beside this Node.
 * @param {string[]} args npm's arguments
 * @returns {Command} the command
 * @throws {Error} when npm is not found
 */
export function npmTool(args) {
  const beside = path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const cli = [process.env.npm_execpath, beside].find((file) => file && /\.c?js$/.test(file) && fs.existsSync(file));
  if (!cli) throw new Error('npm is not found beside ' + process.execPath);
  return { exe: process.execPath, args: [cli, ...args] };
}

/**
 * Runs one command from the root and keeps what it printed.
 * @param {Command} command the command
 * @returns {Output} its output and exit code
 * @throws {Error} when the program cannot be started
 */
export function runCommand({ exe: executable, args }) {
  const result = spawnSync(executable, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: OUTPUT_MAX });
  if (result.error) throw result.error;
  return { out: (result.stdout || '') + (result.stderr || ''), status: result.status };
}

/**
 * The files Prettier would change, from `prettier --list-different`.
 * @param {Output} result what Prettier printed
 * @returns {Finding} one finding per file
 * @throws {Error} when Prettier stopped with an error rather than a list
 */
export function readPrettier(result) {
  const files = result.out.split('\n').filter((line) => line.trim() !== '' && !line.startsWith('['));
  if (result.status !== 0 && result.status !== 1) {
    throw new Error('prettier stopped with code ' + result.status + ': ' + result.out.slice(0, 300));
  }
  return { count: files.length, text: files.length + ' file(s) differ from Prettier', details: files };
}

/**
 * ESLint's results, from its JSON formatter (https://eslint.org/docs/latest/use/formatters/#json): the errors, the
 * warnings counted by file (relative to the root) and rule, and the messages that disable comments switched off
 * (`suppressedMessages`), with those whose comment gives no reason after `--`
 * (https://eslint.org/docs/latest/use/configure/rules#comment-descriptions).
 * @param {Output} result what ESLint printed with --format json
 * @returns {{ errors: string[], warnings: Record<string, Record<string, number>>, warningCount: number,
 *   suppressed: number, unexplained: string[] }} each error and each unexplained suppression as `file:line rule`
 * @throws {Error} when the output is not ESLint's JSON, or a file could not be parsed
 */
export function eslintResults(result) {
  /** @type {import('eslint').ESLint.LintResult[]} */
  let files;
  try {
    files = JSON.parse(result.out);
  } catch {
    throw new Error('eslint printed no report (code ' + result.status + '): ' + result.out.slice(0, 300));
  }
  /** @type {string[]} */
  const errors = [],
    unexplained = [];
  /** @type {Record<string, Record<string, number>>} */
  const warnings = {};
  let warningCount = 0,
    suppressed = 0;
  for (const file of files) {
    const relativePath = path.relative(ROOT, file.filePath).split(path.sep).join('/');
    for (const message of file.messages) {
      if (message.fatal) throw new Error(relativePath + ': ' + message.message);
      // A message with no rule is about a directive itself, such as an unused disable comment.
      const rule = message.ruleId || 'eslint-comments';
      if (message.severity === 2) errors.push(relativePath + ':' + message.line + ' ' + rule + ' ' + message.message);
      else {
        warningCount++;
        warnings[relativePath] = warnings[relativePath] || {};
        warnings[relativePath][rule] = (warnings[relativePath][rule] || 0) + 1;
      }
    }
    for (const message of file.suppressedMessages || []) {
      suppressed++;
      if (
        !message.suppressions.every(
          (suppression) => suppression.kind !== 'directive' || suppression.justification.trim() !== '',
        )
      ) {
        unexplained.push(relativePath + ':' + message.line + ' ' + message.ruleId);
      }
    }
  }
  return { errors, warnings, warningCount, suppressed, unexplained };
}

/**
 * knip's findings, from its JSON reporter, counted by kind.
 * @param {Output} result what knip printed with --reporter json
 * @returns {Finding} the count, and the kinds in the text
 * @throws {Error} when the output holds no JSON report
 */
export function readKnip(result) {
  const at = result.out.indexOf('{');
  if (at < 0) throw new Error('knip printed no report (code ' + result.status + '): ' + result.out.slice(0, 300));
  const report = JSON.parse(result.out.slice(at));
  /** @type {Record<string, number>} findings by kind */
  const counts = {};
  /** @type {string[]} */
  const details = [];
  for (const issue of report.issues) {
    for (const [kind, list] of Object.entries(issue)) {
      if (!Array.isArray(list) || !list.length) continue;
      counts[kind] = (counts[kind] || 0) + list.length;
      for (const item of list) details.push(issue.file + ': ' + kind + ' ' + (item.name || ''));
    }
  }
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const kinds = Object.entries(counts).map(([kind, count]) => count + ' ' + kind);
  return { count: total, text: total + ' finding(s)' + (total ? ' (' + kinds.join(', ') + ')' : ''), details };
}

/**
 * The issue count markdownlint-cli2 prints in its summary line.
 * @param {Output} result what markdownlint-cli2 printed
 * @returns {number} the issues
 * @throws {Error} when there is no summary line
 */
export function markdownIssues(result) {
  const match = /Summary: (\d+) issue/.exec(result.out);
  if (!match) throw new Error('markdownlint-cli2 printed no summary: ' + result.out.slice(0, 300));
  return Number(match[1]);
}

/**
 * The checks a run makes. With `only`, the checks it names. Otherwise every check but one that asks the network and is
 * not named in `only` or `enforce`: such a check's answer can change from one day to the next, so a run that names
 * none stays offline and gives the same result for the same tree.
 * @param {Check[]} checks every check
 * @param {{ only: string[], enforce: string[] }} names the checks named with --only and with --enforce
 * @returns {{ chosen: Check[], skipped: Check[] }} the checks to run, and the network checks left out
 */
export function chooseChecks(checks, { only, enforce }) {
  if (only.length) return { chosen: checks.filter((check) => only.includes(check.name)), skipped: [] };
  const leftOut = (/** @type {Check} */ check) => Boolean(check.network) && !enforce.includes(check.name);
  return { chosen: checks.filter((check) => !leftOut(check)), skipped: checks.filter(leftOut) };
}
/**
 * Runs the checks in order and prints one line per check, its details, and a summary line, each starting with
 * `prefix: `. Only an enforced check with findings fails; the others are reported only, and say so. A check that
 * throws is "not run" and fails.
 * @param {Check[]} checks the checks
 * @param {{ prefix: string, enforce: string[] }} opts the word each line starts with, and the names of the checks that
 *   fail the run
 * @returns {number} how many checks failed
 */
export function runChecks(checks, { prefix, enforce }) {
  const width = Math.max(...checks.map((check) => check.name.length)) + 1;
  let failed = 0;
  const summary = [];
  for (const check of checks) {
    const enforced = enforce.includes(check.name);
    /** @type {string} */
    let line;
    /** @type {string[]} */
    let details = [];
    try {
      const files = check.files ? check.files() : [];
      if (check.files && files.length === 0) {
        line = (enforced ? 'ok   ' : 'note ') + check.name.padEnd(width) + 'none present';
        summary.push(check.name + ' none');
      } else {
        const found = check.read(check.run(files).map(runCommand));
        const bad = enforced && found.count > 0;
        if (bad) failed++;
        details = found.details || [];
        line =
          (bad ? 'FAIL ' : enforced ? 'ok   ' : 'note ') +
          check.name.padEnd(width) +
          found.text +
          (enforced ? '' : ' (report only)');
        summary.push(check.name + ' ' + (found.short || found.count) + (enforced ? '' : '*'));
      }
    } catch (err) {
      failed++;
      line = 'FAIL ' + check.name.padEnd(width) + 'not run: ' + (err && /** @type {Error} */ (err).message);
      summary.push(check.name + ' not run');
    }
    console.log(prefix + ': ' + line);
    for (const detail of details) console.log(prefix + ':      ' + detail);
  }
  const reportOnly = checks.some((check) => !enforce.includes(check.name));
  console.log(prefix + ': ' + summary.join(', ') + (reportOnly ? ' (* report only)' : '') + '; ' + failed + ' failed');
  return failed;
}
