#!/usr/bin/env node
// The gate's `deps` stage (ARCHITECTURE 6): the supply-chain rules of docs/STANDARDS.md for the development tools.
// The game ships with no third-party code, so every package is a development tool, pinned exactly, reached from
// the pinned list, fetched from the public registry with a sha512 checksum, and installed at the pinned version.
// The project's own scripts and .npmrc are pinned too, since each is a way to run something at npm install or
// npm test.
//
// Usage: node tools/check-deps.mjs [--root <folder>]
// --root reads package.json, package-lock.json and .npmrc from another folder (the unit test gives it changed
// copies); the installed packages are always this project's own.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT, readJson, fail } from './lib/util.mjs';
import { readCommandLine } from './lib/cli.mjs';

const { values: args } = readCommandLine({
  usage: 'node tools/check-deps.mjs [--root <folder>]',
  options: { root: { type: 'string' } },
});
const BASE = args.root ? path.resolve(args.root) : ROOT;
/** @type {string[]} */
const problems = [];
/**
 * package.json as this check reads it: any field may be missing or of another type, so each is checked where read.
 * @typedef {{ devDependencies?: Record<string, unknown>, dependencies?: object, scripts?: Record<string, unknown>,
 *   [field: string]: unknown }} PackageFile
 */
/**
 * One entry of package-lock.json's `packages`, as this check reads it.
 * @typedef {{ version?: unknown, dev?: unknown, integrity?: unknown, resolved?: unknown,
 *   [field: string]: unknown }} LockEntry
 */
/** @type {PackageFile} */
let packageJson;
/** @type {{ packages?: Record<string, LockEntry> }} */
let lock;
try {
  packageJson = /** @type {PackageFile} */ (readJson(path.join(BASE, 'package.json')));
  lock = /** @type {{ packages?: Record<string, LockEntry> }} */ (readJson(path.join(BASE, 'package-lock.json')));
} catch (error) {
  fail('deps: package.json or package-lock.json cannot be read: ' + (error && /** @type {Error} */ (error).message));
}
const dev = packageJson.devDependencies || {};
if (packageJson.dependencies && Object.keys(packageJson.dependencies).length) {
  problems.push('package.json has dependencies; none are allowed');
}
for (const field of ['optionalDependencies', 'peerDependencies', 'bundledDependencies', 'bundleDependencies']) {
  if (packageJson[field] && Object.keys(packageJson[field]).length) problems.push('package.json has ' + field);
}
// The development tools, by name: the bundler, the headless browser, the checks of docs/STANDARDS.md 1 and the Node
// type definitions the type check reads. A package that is not on this list is one more thing that runs at npm
// test, so adding one is a change to this file.
const DEV = [
  '@eslint/js',
  '@types/node',
  'esbuild',
  'eslint',
  'eslint-plugin-jsdoc',
  'eslint-plugin-n',
  'globals',
  'html-validate',
  'jscpd',
  'knip',
  'markdownlint-cli2',
  'playwright',
  'prettier',
  'stylelint',
  'stylelint-config-standard',
  'typescript',
];
const names = Object.keys(dev).sort();
if (names.join(' ') !== DEV.join(' ')) {
  problems.push(
    'package.json dev dependencies must be exactly ' +
      DEV.join(', ') +
      ' (found: ' +
      (names.join(', ') || 'none') +
      ')',
  );
}
for (const name of names) {
  if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(String(dev[name]))) {
    problems.push(name + ' must be pinned exactly, with no ^ or ~ (found "' + dev[name] + '")');
  }
}
const pin = dev.esbuild || '';
if (packageJson.private !== true) problems.push('package.json must be private');
if (packageJson.type !== 'module') problems.push('package.json must have "type": "module"');
if (packageJson.license !== 'UNLICENSED') {
  problems.push('package.json must have "license": "UNLICENSED" (all rights reserved; see LICENSE)');
}
for (const [name, cmd] of Object.entries(packageJson.scripts || {})) {
  if (/\bserve/.test(String(cmd))) problems.push('script "' + name + '" uses a serve command');
}
// Exactly these scripts: an install-time script of our own (postinstall and the like) would be one more name. And
// each runs exactly its own command: a changed command is another way to run something at npm test.
/** @type {Record<string, string>} each script's one allowed command */
const COMMANDS = {
  build: 'node tools/build.mjs',
  deps: 'knip',
  dup: 'jscpd',
  format: 'prettier --write .',
  'format:check': 'prettier --check .',
  lint: 'eslint .',
  'lint:docs': 'markdownlint-cli2 && stylelint "{src,tools,tests,docs}/**/*.css" && html-validate tools/template.html',
  release: 'node tools/release.mjs',
  test: 'node tools/test.mjs',
  'test:kernel': 'node tools/test.mjs --content kernel',
  typecheck: 'tsc -p tsconfig.json && tsc -p tools/tsconfig.json && tsc -p tests/tsconfig.json',
};
const SCRIPTS = Object.keys(COMMANDS).sort();
const scriptNames = Object.keys(packageJson.scripts || {}).sort();
if (scriptNames.join(' ') !== SCRIPTS.join(' ')) {
  problems.push(
    'package.json scripts must be exactly ' +
      SCRIPTS.join(', ') +
      ' (found: ' +
      (scriptNames.join(', ') || 'none') +
      ')',
  );
}
for (const name of SCRIPTS) {
  const cmd = (packageJson.scripts || {})[name];
  if (cmd !== undefined && cmd !== COMMANDS[name]) {
    problems.push('script "' + name + '" must be exactly "' + COMMANDS[name] + '" (found "' + String(cmd) + '")');
  }
}
// Fields that swap or add packages behind the lockfile's back: none may be present, even empty.
for (const field of ['overrides', 'resolutions', 'workspaces']) {
  if (Object.prototype.hasOwnProperty.call(packageJson, field)) {
    problems.push('package.json has "' + field + '"; it is not allowed');
  }
}
// .npmrc is exactly two settings and nothing else, so no other registry and no token line can sit in it.
const npmrc = fs.existsSync(path.join(BASE, '.npmrc')) ? fs.readFileSync(path.join(BASE, '.npmrc'), 'utf8') : '';
const npmrcLines = npmrc.split(/\r?\n/).filter((line) => line !== '');
if (!/^ignore-scripts=true$/m.test(npmrc)) problems.push('.npmrc must hold ignore-scripts=true');
if (!/^save-exact=true$/m.test(npmrc)) problems.push('.npmrc must hold save-exact=true');
if (npmrcLines.length !== 2 || npmrcLines[0] !== 'ignore-scripts=true' || npmrcLines[1] !== 'save-exact=true') {
  problems.push(
    '.npmrc must be exactly the two lines ignore-scripts=true and save-exact=true (found ' +
      npmrcLines.length +
      ' line(s))',
  );
}

const packages = lock.packages || {};
/**
 * The lockfile entry a package at `from` gets for `name`, found the way Node finds it: in the nearest node_modules
 * folder at or above `from`.
 * @param {string} from a lockfile key ('' for the project itself)
 * @param {string} name a package name
 * @returns {string | null} the key of the entry, or null when there is none
 */
function resolveIn(from, name) {
  for (let dir = from; ; dir = dir.slice(0, Math.max(0, dir.lastIndexOf('/node_modules/')))) {
    const key = (dir ? dir + '/' : '') + 'node_modules/' + name;
    if (Object.prototype.hasOwnProperty.call(packages, key)) return key;
    if (!dir) return null;
  }
}
// Every entry must be reached from the pinned dev dependencies through the dependencies the entries themselves
// declare: a package nothing asks for is one that was slipped in.
const reached = new Set();
const todo = Object.keys(dev)
  .map((name) => resolveIn('', name))
  .filter((resolved) => resolved !== null);
for (let key = todo.pop(); key !== undefined; key = todo.pop()) {
  if (reached.has(key)) continue;
  reached.add(key);
  const entry = packages[key] || {};
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const dependency of Object.keys(entry[field] || {})) {
      const resolved = resolveIn(key, dependency);
      if (resolved !== null) todo.push(resolved);
    }
  }
}
let entries = 0;
for (const [entryPath, entry] of Object.entries(packages)) {
  if (entryPath === '') continue;
  entries++;
  const name = entryPath.replace(/^.*node_modules\//, '');
  if (!reached.has(entryPath)) {
    problems.push('lockfile holds an unexpected package: ' + name + ' (nothing pinned asks for it)');
  }
  if (entry.dev !== true) problems.push('lockfile entry ' + name + ' is not a development package');
  if (typeof entry.integrity !== 'string' || !entry.integrity.startsWith('sha512-')) {
    problems.push('lockfile entry ' + name + ' has no sha512 integrity');
  }
  if (typeof entry.resolved !== 'string' || !entry.resolved.startsWith('https://registry.npmjs.org/')) {
    problems.push('lockfile entry ' + name + ' is not resolved from registry.npmjs.org');
  }
}
for (const name of names) {
  const entry = packages['node_modules/' + name];
  if (!entry) problems.push('lockfile has no entry for ' + name);
  else if (entry.version !== dev[name]) {
    problems.push('lockfile ' + name + ' is ' + entry.version + ', package.json pins ' + dev[name]);
  }
}
if (entries === 0) problems.push('lockfile holds no packages');
// The installed copies are the ones the tools load (always this project's node_modules, also with --root).
for (const name of names) {
  let installed = '';
  try {
    installed = /** @type {{ version: string }} */ (readJson(path.join(ROOT, 'node_modules', name, 'package.json')))
      .version;
  } catch {
    problems.push(name + ' is not installed (run: npm ci)');
  }
  if (installed && installed !== dev[name]) {
    problems.push('installed ' + name + ' reports ' + installed + ', pinned ' + dev[name]);
  }
}
let bundler = '';
try {
  bundler = createRequire(import.meta.url)('esbuild').version;
} catch {
  /* reported above as not installed */
}
if (bundler && bundler !== pin) problems.push('the esbuild the build loads reports ' + bundler + ', pinned ' + pin);
for (const problem of problems) console.error('deps: ' + problem);
console.log(
  'check-deps: ' +
    names.length +
    ' pinned dev dependencies (esbuild ' +
    pin +
    '), ' +
    entries +
    ' lockfile entries, ' +
    problems.length +
    ' problem(s)',
);
process.exit(problems.length ? 1 : 0);
