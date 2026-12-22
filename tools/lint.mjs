#!/usr/bin/env node
// The gate's `lint` stage (ARCHITECTURE 6): runs every check of docs/STANDARDS.md 1 and 7 over the tree that ships and
// prints one count per check. Only the checks named with --enforce fail the run; the others are reported only, and
// say so. A check that cannot run is "not run" and fails the run: it is never a pass.
// The audit asks the npm registry, whose answer for the same commit changes as advisories are published, so it runs
// only when it is named (--enforce audit or --only audit). Every other check reads the tree alone, offline, and gives
// the same result for the same commit. CI runs the audit as a job of its own (.github/workflows/audit.yml).
// Usage: node tools/lint.mjs [--enforce format,eslint,types,deps,members,dup,docs,audit] [--only <checks>]
//   [--update-baseline]
//
// ESLint's warnings (size, complexity, depth, parameters, loose JSDoc types) are held to a ratchet: the count per file
// and rule may not rise above tools/eslint-warnings.json. When a count falls, --update-baseline lowers the file to the
// new counts; it never raises one, so a rise is a change to that file by hand, seen in review.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, fail } from './lib/util.mjs';
import { readCommandLine } from './lib/cli.mjs';
import {
  nodeTool,
  npmTool,
  runCommand,
  readPrettier,
  eslintResults,
  readKnip,
  markdownIssues,
  runChecks,
  chooseChecks,
} from './lib/checks.mjs';

const BASELINE = path.join(ROOT, 'tools', 'eslint-warnings.json');
const BASELINE_RELATIVE_PATH = 'tools/eslint-warnings.json';
// npm audit's severities, lowest first (https://docs.npmjs.com/cli/v10/commands/npm-audit#audit-level). The gate
// fails at this one and above.
const SEVERITIES = ['info', 'low', 'moderate', 'high', 'critical'];
const FAIL_AT = 'high';
/**
 * One package of npm audit's `vulnerabilities` (report version 2): its name, severity, affected range, install paths,
 * and what it is affected through: an advisory, or the name of another affected package.
 * @typedef {{ name: string, severity: string, range: string, nodes: string[],
 *   via: (string | { title: string, url: string, range: string })[] }} AuditEntry
 */

/**
 * The warning counts allowed per file and rule.
 * @returns {Record<string, Record<string, number>>} the counts by file (relative to the root) and rule
 * @throws {Error} when the file is missing or is not that shape
 */
function readBaseline() {
  if (!fs.existsSync(BASELINE)) {
    throw new Error(
      BASELINE_RELATIVE_PATH + ' is missing (record the counts with: node tools/lint.mjs --update-baseline)',
    );
  }
  const data = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  for (const [file, rules] of Object.entries(data)) {
    for (const [rule, count] of Object.entries(rules)) {
      if (!Number.isInteger(count) || count < 1) {
        throw new Error(BASELINE_RELATIVE_PATH + ': ' + file + ' ' + rule + ' is not a count');
      }
    }
  }
  return data;
}

/**
 * Writes the counts, sorted by file and rule, in the layout Prettier keeps.
 * @param {Record<string, Record<string, number>>} counts the counts by file and rule; zeros are left out
 * @returns {void}
 */
function writeBaseline(counts) {
  /** @type {Record<string, Record<string, number>>} */
  const sorted = {};
  for (const file of Object.keys(counts).sort()) {
    const rules = Object.keys(counts[file])
      .sort()
      .filter((rule) => counts[file][rule] > 0);
    if (rules.length) sorted[file] = Object.fromEntries(rules.map((rule) => [rule, counts[file][rule]]));
  }
  fs.writeFileSync(BASELINE, JSON.stringify(sorted, null, 2) + '\n');
}

/**
 * Compares the warnings with the baseline.
 * @param {Record<string, Record<string, number>>} now the counts ESLint found
 * @param {Record<string, Record<string, number>>} base the counts allowed
 * @returns {{ over: string[], under: string[] }} one line per file and rule above the baseline, and one per file and
 *   rule below it
 */
function ratchet(now, base) {
  const over = [],
    under = [];
  const files = new Set([...Object.keys(now), ...Object.keys(base)]);
  for (const file of [...files].sort()) {
    const rules = new Set([...Object.keys(now[file] || {}), ...Object.keys(base[file] || {})]);
    for (const rule of [...rules].sort()) {
      const count = (now[file] || {})[rule] || 0,
        allowed = (base[file] || {})[rule] || 0;
      if (count > allowed) over.push(file + ' ' + rule + ': ' + count + ', the baseline allows ' + allowed);
      else if (count < allowed) under.push(file + ' ' + rule + ': ' + count + ', the baseline says ' + allowed);
    }
  }
  return { over, under };
}

/**
 * Every package npm audit reports for the whole tree, development tools included, one line each: its severity, its
 * name, where it is installed, and the advisory itself or the package it is affected through.
 * @param {Record<string, AuditEntry>} vulnerabilities the report's `vulnerabilities` (npm audit --json, report version
 *   2)
 * @returns {string[]} the lines, worst first
 */
function advisoryLines(vulnerabilities) {
  return Object.values(vulnerabilities)
    .sort(
      (left, right) =>
        SEVERITIES.indexOf(right.severity) - SEVERITIES.indexOf(left.severity) || (left.name < right.name ? -1 : 1),
    )
    .map((advisory) => {
      const why = advisory.via
        .map((via) =>
          typeof via === 'string' ? 'through ' + via : via.title + ' (' + via.url + ', ' + via.range + ')',
        )
        .join('; ');
      return (
        advisory.severity + ' ' + advisory.name + ' ' + advisory.range + ' at ' + advisory.nodes.join(', ') + ': ' + why
      );
    });
}

/** @type {import('./lib/checks.mjs').Check[]} */
const CHECKS = [
  {
    name: 'format',
    run: () => [nodeTool('prettier', ['--list-different', '.'])],
    read: ([result]) => readPrettier(result),
  },
  {
    // Errors fail. Warnings are held to the baseline. A disable comment must say why (docs/STANDARDS.md 1); one that
    // switches nothing off is an error by the config (reportUnusedDisableDirectives).
    name: 'eslint',
    run: () => [nodeTool('eslint', ['.', '--format', 'json'])],
    read: ([result]) => {
      const results = eslintResults(result);
      const { over, under } = ratchet(results.warnings, readBaseline());
      const details = results.errors.concat(
        over.map((line) => 'over the baseline: ' + line),
        results.unexplained.map((line) => 'disable comment without a reason (-- why): ' + line),
        under.length ? ['under the baseline, lower it with: node tools/lint.mjs --update-baseline'] : [],
        under.map((line) => 'under the baseline: ' + line),
      );
      return {
        count: results.errors.length + over.length + results.unexplained.length,
        text:
          results.errors.length +
          ' error(s), ' +
          results.warningCount +
          ' warning(s) (' +
          over.length +
          ' count(s) over ' +
          BASELINE_RELATIVE_PATH +
          ', ' +
          under.length +
          ' under), ' +
          results.suppressed +
          ' message(s) switched off by disable comments (' +
          results.unexplained.length +
          ' without a reason)',
        details,
      };
    },
  },
  {
    // Three programs: the game at the bundle's ES2020 in a browser (tsconfig.json), the tools at Node's level
    // (tools/tsconfig.json), and the tests at the same level (tests/tsconfig.json).
    name: 'types',
    run: () => [
      nodeTool('tsc', ['-p', 'tsconfig.json', '--pretty', 'false']),
      nodeTool('tsc', ['-p', 'tools/tsconfig.json', '--pretty', 'false']),
      nodeTool('tsc', ['-p', 'tests/tsconfig.json', '--pretty', 'false']),
    ],
    read: (outs) => {
      const counts = outs.map((result) => {
        const errorCount = (result.out.match(/error TS\d+/g) || []).length;
        if (result.status !== 0 && errorCount === 0) {
          throw new Error('tsc stopped with code ' + result.status + ': ' + result.out.slice(0, 300));
        }
        return errorCount;
      });
      return {
        count: counts[0] + counts[1] + counts[2],
        text:
          counts[0] +
          ' type error(s) in src/ (ES2020, browser), ' +
          counts[1] +
          ' in tools/ (Node 22), ' +
          counts[2] +
          ' in tests/ (Node 22)',
      };
    },
  },
  {
    name: 'deps',
    run: () => [nodeTool('knip', ['--no-progress', '--reporter', 'json'])],
    read: ([result]) => readKnip(result),
  },
  {
    // Members of the game's namespaces that nothing in src/ reads (tools/check-members.mjs, which says how a read and
    // a test seam are told apart). knip, above, finds unused exports, not unused members.
    name: 'members',
    run: () => [{ exe: process.execPath, args: [path.join(ROOT, 'tools', 'check-members.mjs'), '--json'] }],
    read: ([result]) => {
      /** @type {import('./check-members.mjs').MemberReport} */
      let report;
      try {
        report = JSON.parse(result.out);
      } catch {
        throw new Error('check-members printed no report (code ' + result.status + '): ' + result.out.slice(0, 300));
      }
      return {
        count: report.unused.length,
        text:
          report.unused.length +
          ' unused of ' +
          report.members +
          ' member(s) in ' +
          report.namespaces +
          ' namespaces, ' +
          report.seams +
          ' test seam(s), ' +
          report.computed.length +
          ' namespace(s) read by computed keys',
        details: report.unused
          .map((member) => member.name + ' is read by nothing in src/ (' + member.file + ':' + member.line + ')')
          .concat(
            report.computed.map((member) => member.name + ' is read by computed keys (' + member.at.join(', ') + ')'),
          ),
      };
    },
  },
  {
    name: 'dup',
    run: () => [nodeTool('jscpd', ['--silent'])],
    read: ([result]) => {
      const match = /Found (\d+) exact clones with (\d+)\(([\d.]+)%\) duplicated lines/.exec(result.out);
      if (!match) throw new Error('jscpd printed no summary: ' + result.out.slice(0, 300));
      // jscpd itself fails (exit code 1) when the share is over the ceiling in .jscpd.json.
      return {
        count: result.status === 0 ? 0 : 1,
        short: match[3] + '%',
        text:
          match[1] +
          ' clone(s), ' +
          match[2] +
          ' lines (' +
          match[3] +
          '%) duplicated in src/, tools/ and tests/; the ceiling is 3%',
      };
    },
  },
  {
    name: 'docs',
    run: () => [
      nodeTool('markdownlint-cli2', []),
      nodeTool('stylelint', ['{src,tools,tests,docs}/**/*.css', '--formatter', 'json']),
      nodeTool('html-validate', ['--formatter', 'json', 'tools/template.html']),
    ],
    read: ([markdown, css, html]) => {
      const markdownFindings = markdownIssues(markdown);
      const cssReport = /** @type {{ warnings: unknown[], parseErrors: unknown[] }[]} */ (
        JSON.parse(css.out.slice(css.out.indexOf('[')))
      );
      const cssFindings = cssReport.reduce((sum, file) => sum + file.warnings.length + file.parseErrors.length, 0);
      const htmlFindings = html.out.trim()
        ? /** @type {{ messages: unknown[] }[]} */ (JSON.parse(html.out)).reduce(
            (sum, file) => sum + file.messages.length,
            0,
          )
        : 0;
      if (html.status !== 0 && htmlFindings === 0) {
        throw new Error('html-validate stopped with code ' + html.status + ': ' + html.out.slice(0, 300));
      }
      return {
        count: markdownFindings + cssFindings + htmlFindings,
        text: markdownFindings + ' Markdown, ' + cssFindings + ' CSS and ' + htmlFindings + ' HTML finding(s)',
      };
    },
  },
  {
    // Known vulnerabilities (docs/STANDARDS.md 8) in the whole installed tree, development tools included: the game
    // has no runtime packages (tools/check-deps.mjs holds it to that), so every package here is a tool. Every
    // advisory is listed; one at FAIL_AT or above fails. Asks the npm registry, so it needs the network: without it
    // npm reports an error and the check is "not run". It runs only when named (see the top of the file).
    name: 'audit',
    network: true,
    run: () => [npmTool(['audit', '--json'])],
    read: ([result]) => {
      let report;
      try {
        report = JSON.parse(result.out.slice(result.out.indexOf('{')));
      } catch {
        throw new Error('npm audit printed no report (code ' + result.status + '): ' + result.out.slice(0, 300));
      }
      const severityCounts = report.metadata && report.metadata.vulnerabilities;
      if (report.error || !severityCounts || typeof severityCounts.total !== 'number' || !report.vulnerabilities) {
        throw new Error('npm audit gave no counts: ' + JSON.stringify(report.error || report).slice(0, 300));
      }
      const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
      const runtime = Object.keys(packageJson.dependencies || {}).length;
      const bad = SEVERITIES.slice(SEVERITIES.indexOf(FAIL_AT)).reduce(
        (sum, severity) => sum + (severityCounts[severity] || 0),
        0,
      );
      const bySeverity = SEVERITIES.filter((severity) => severityCounts[severity]).map(
        (severity) => severityCounts[severity] + ' ' + severity,
      );
      return {
        count: bad + runtime,
        text:
          severityCounts.total +
          ' package(s) with advisories in the development tools' +
          (bySeverity.length ? ' (' + bySeverity.join(', ') + ')' : '') +
          ', ' +
          bad +
          ' at ' +
          FAIL_AT +
          ' or above; the runtime has ' +
          (runtime ? runtime + ' package(s), and must have none' : 'no packages'),
        short: String(bad),
        details: advisoryLines(report.vulnerabilities),
      };
    },
  },
];

const { values: args } = readCommandLine({
  usage:
    'node tools/lint.mjs [--enforce ' +
    CHECKS.map((check) => check.name).join(',') +
    '] [--only <checks>] [--update-baseline]',
  options: {
    enforce: { type: 'string', default: '' },
    only: { type: 'string', default: '' },
    'update-baseline': { type: 'boolean', default: false },
  },
});

if (args['update-baseline']) {
  // Lowers the baseline to today's counts; never raises one. With no baseline yet, records today's counts.
  const now = eslintResults(runCommand(nodeTool('eslint', ['.', '--format', 'json']))).warnings;
  const base = fs.existsSync(BASELINE) ? readBaseline() : now;
  /** @type {Record<string, Record<string, number>>} */
  const lowered = {};
  for (const [file, rules] of Object.entries(base)) {
    lowered[file] = {};
    for (const [rule, allowed] of Object.entries(rules)) {
      lowered[file][rule] = Math.min(allowed, (now[file] || {})[rule] || 0);
    }
  }
  writeBaseline(lowered);
  console.log('lint: wrote ' + BASELINE_RELATIVE_PATH);
  process.exit(0);
}

const enforce = args.enforce ? args.enforce.split(',') : [];
const only = args.only ? args.only.split(',') : [];
for (const checkName of enforce.concat(only)) {
  if (!CHECKS.some((check) => check.name === checkName)) {
    fail('lint: no check "' + checkName + '". Checks: ' + CHECKS.map((check) => check.name).join(' '));
  }
}
const { chosen, skipped } = chooseChecks(CHECKS, { only, enforce });
for (const check of skipped) {
  console.log(
    'lint: skip ' + check.name + ': asks the network, so it runs only when named (--enforce ' + check.name + ')',
  );
}
process.exit(runChecks(chosen, { prefix: 'lint', enforce }) ? 1 : 0);
