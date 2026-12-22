// The gate enforces the members check of the lint stage: tools/test.mjs names it among the checks that fail the run,
// and an enforced check that counts one unused member fails where a report-only one passes. Which members count as
// unused is tested in kernel.members.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from '../../tools/lib/util.mjs';
import { runChecks, chooseChecks } from '../../tools/lib/checks.mjs';

/**
 * Runs the checks with console.log caught.
 * @param {import('../../tools/lib/checks.mjs').Check[]} checks the checks
 * @param {string[]} enforce the names that fail the run
 * @returns {{ failed: number, lines: string[] }} how many failed, and what was printed
 */
function quietly(checks, enforce) {
  /** @type {string[]} */
  const lines = [];
  const log = console.log;
  console.log = (line) => lines.push(String(line));
  try {
    return { failed: runChecks(checks, { prefix: 'lint', enforce }), lines };
  } finally {
    console.log = log;
  }
}

test('members gate: the gate enforces members, and names only checks the lint stage has', () => {
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'test.mjs'), 'utf8');
  const list = /const LINT_ENFORCED = \[([^\]]*)\];/.exec(src);
  assert.ok(list, 'tools/test.mjs lists the enforced lint checks');
  const enforced = [...list[1].matchAll(/'([a-z]+)'/g)].map((match) => match[1]);
  const result = spawnSync(process.execPath, ['tools/lint.mjs', '--enforce', 'no-such-check'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const named = /Checks: (.+)/.exec(result.stdout + result.stderr);
  assert.ok(named, 'the lint stage lists its checks when asked for one it has not');
  const checks = named[1].trim().split(' ');
  assert.ok(checks.includes('members'));
  assert.ok(enforced.includes('members'));
  for (const name of enforced) assert.ok(checks.includes(name), name + ' is a lint check');
});

test('members gate: one unused member fails the enforced check and not the report-only one', () => {
  const report = { namespaces: 1, members: 2, seams: 0, unused: [{ name: 'Alpha.dead', file: 'a.js', line: 3 }] };
  /** @type {import('../../tools/lib/checks.mjs').Check} */
  const members = {
    name: 'members',
    run: () => [{ exe: process.execPath, args: ['-e', 'console.log(process.argv[1])', JSON.stringify(report)] }],
    read: ([output]) => {
      const found = JSON.parse(output.out);
      return { count: found.unused.length, text: found.unused.length + ' unused' };
    },
  };
  const enforced = quietly([members], ['members']);
  assert.equal(enforced.failed, 1);
  assert.match(enforced.lines[0], /^lint: FAIL members/);
  const reported = quietly([members], []);
  assert.equal(reported.failed, 0);
  assert.match(reported.lines[0], /\(report only\)$/);
});

test('lint: a check that asks the network runs only when named, so the gate stays offline', () => {
  /** @type {import('../../tools/lib/checks.mjs').Check[]} */
  const checks = ['format', 'types', 'audit'].map((name) => ({
    name,
    network: name === 'audit',
    run: () => [],
    read: () => ({ count: 0, text: '' }),
  }));
  const names = (/** @type {{ name: string }[]} */ list) => list.map((check) => check.name);
  const plain = chooseChecks(checks, { only: [], enforce: ['format', 'types'] });
  assert.deepEqual(names(plain.chosen), ['format', 'types'], "the gate's run: no audit");
  assert.deepEqual(names(plain.skipped), ['audit'], 'and it says so');
  const asked = chooseChecks(checks, { only: [], enforce: ['format', 'types', 'audit'] });
  assert.deepEqual(names(asked.chosen), ['format', 'types', 'audit'], 'npm test -- --audit');
  assert.deepEqual(asked.skipped, []);
  assert.deepEqual(names(chooseChecks(checks, { only: ['audit'], enforce: ['audit'] }).chosen), ['audit'], 'CI');
  assert.deepEqual(names(chooseChecks(checks, { only: ['types'], enforce: [] }).chosen), ['types']);
  // The gate enforces no network check.
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'test.mjs'), 'utf8');
  const list = /const LINT_ENFORCED = \[([^\]]*)\];/.exec(src);
  assert.ok(list);
  assert.ok(!list[1].includes("'audit'"), 'the audit is not in LINT_ENFORCED');
});
