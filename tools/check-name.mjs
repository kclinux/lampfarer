#!/usr/bin/env node
// The old-name check, run in the gate's `forbidden` stage. The game was renamed Lampfarer on 2026-12-20. Since then
// the old name, in any case, and the old short prefixes (the storage prefixes, the debug interface, the module, log,
// variable and temporary-folder prefixes) may appear in a shipped or exported file only where this file allows:
//   - the one line of each legacy constant (LEGACY below), which reads what 1.0.0 wrote; in a built page, only the
//     string those constants hold;
//   - a line of CHANGELOG.md or docs/HISTORY.md that says the game was renamed;
//   - tests/unit/fixtures/, old saves kept byte for byte, and this check and its test, which name what they look for.
// Every other use fails, in the documents as in the code.
// Scope: every text file under the project folder but releases/ (released builds, kept as they were), what is never
// kept (.git, node_modules, out, dist, .venv) and the paths listed in SKIP_FILE; with --build, the two pages.
// SKIP_FILE is optional and never ships: it names the paths of a private checkout that never ship and keep the old
// name. The public tree has neither the list nor those paths, so there the check reads every file.
// Usage: node tools/check-name.mjs [--build <folder with release/ and debug/>]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, posix, walk } from './lib/util.mjs';
import { readCommandLine } from './lib/cli.mjs';
import { RELEASE_PAGE, DEBUG_PAGE } from './lib/product.mjs';

/** The old name, lower case; it matches in any case. */
export const OLD_WORD = 'wickwarden';
/**
 * What the check looks for in a source or text file, each with what it is called in a problem.
 * @type {{ what: string, pattern: RegExp }[]}
 */
export const PATTERNS = [
  { what: 'the old name', pattern: new RegExp(OLD_WORD, 'i') },
  { what: 'an old storage prefix', pattern: /\bww1d?\./i },
  { what: 'the old debug interface', pattern: /__WW\b/ },
  { what: 'an old global name', pattern: /__ww[\w$]/i },
  { what: 'an old module or log prefix', pattern: /\bww:|\[ww\]/i },
  { what: 'an old variable or temporary-folder prefix', pattern: /\bWW_[A-Z]|\bww-[a-z]/ },
  { what: 'the old short name', pattern: /\bww\b/i },
];
/**
 * What the check looks for in a built page, where a short identifier may be anything the minifier chose: the old name,
 * the debug interface, and the prefixes as whole strings.
 * @type {{ what: string, pattern: RegExp }[]}
 */
export const PAGE_PATTERNS = [
  { what: 'the old name', pattern: new RegExp(OLD_WORD, 'i') },
  { what: 'the old debug interface', pattern: /__WW\b/ },
  { what: 'an old global name', pattern: /__ww[\w$]/i },
  { what: 'an old prefix as a string', pattern: /(["'`])(?:ww1d?\.|ww:|\[ww\])/i },
];
/**
 * The legacy constants: each holds one id that 1.0.0 wrote, on one line `const NAME = '<id>';` of its file, with a
 * comment that says so. Their lines are allowed, and in a built page the ids they hold.
 */
export const LEGACY = [
  { file: 'src/game/save.js', name: 'LEGACY_FORMAT' },
  { file: 'src/game/save.js', name: 'LEGACY_WARDENS_CODEX' },
  { file: 'src/core/platform/storage-local.js', name: 'LEGACY_PREFIX' },
  { file: 'src/core/platform/storage-local.js', name: 'LEGACY_DEBUG_PREFIX' },
];
/** The files whose lines that say the game was renamed are allowed. */
export const HISTORY = ['CHANGELOG.md', 'docs/HISTORY.md'];
/** Left out whole: old saves kept byte for byte, and the check and its test, which name what they look for. */
export const LEFT_OUT = ['tests/unit/fixtures/', 'tools/check-name.mjs', 'tests/unit/kernel.name.test.mjs'];
/** The optional list of paths that are not read: one per line, from the project folder; a trailing / is a folder. */
export const SKIP_FILE = 'tools/name-skip.txt';
/** Folders at the top of the project that are not read: released builds, and what is never kept. */
const NOT_READ = new Set(['.git', 'node_modules', 'out', 'dist', '.venv', 'releases']);
/** A path in SKIP_FILE: names of letters, digits, `.`, `_` and `-`, joined by /, with an optional / at the end. */
const SKIP_PATH = /^[\w.-]+(?:\/[\w.-]+)*\/?$/;

/**
 * Whether a path is one of the given files, or under one of the given folders (an entry ending in /).
 * @param {string} file the path, from the project folder, with / separators
 * @param {string[]} list the files and folders
 * @returns {boolean} true when it is
 */
function listed(file, list) {
  return list.some((entry) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry));
}

/**
 * The paths of SKIP_FILE. A line is a path, a # comment or blank; a path is relative, with / separators, and has no
 * `.` or `..` part.
 * @param {string | null} text the list's text, or null when the project has none
 * @returns {{ skip: string[], problems: string[] }} the paths, and a problem for each line that is not one
 */
export function readSkip(text) {
  /** @type {string[]} */
  const skip = [],
    problems = [];
  const lines = text === null ? [] : text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const entry = lines[i].trim();
    if (entry === '' || entry.startsWith('#')) continue;
    const parts = entry.replace(/\/$/, '').split('/');
    if (SKIP_PATH.test(entry) && !parts.includes('.') && !parts.includes('..')) skip.push(entry);
    else problems.push(SKIP_FILE + ':' + (i + 1) + ': not a path from the project folder: ' + entry.slice(0, 160));
  }
  return { skip, problems };
}

/**
 * The legacy constants' lines and ids, read from their files.
 * @param {(file: string) => string | null} read the text of a file, or null when it is missing
 * @returns {{ lines: Map<string, Set<string>>, ids: string[], problems: string[] }} the allowed lines by file, the ids
 *   they hold, and a problem for each constant not found on exactly one line of its own
 */
export function readLegacy(read) {
  /** @type {Map<string, Set<string>>} */
  const lines = new Map();
  /** @type {string[]} */
  const ids = [],
    problems = [];
  for (const { file, name } of LEGACY) {
    const text = read(file);
    const shape = new RegExp('^const ' + name + " = '([^'\\\\]+)';$");
    const found = text === null ? [] : text.split('\n').filter((line) => shape.test(line));
    if (found.length !== 1) {
      problems.push(
        file + ': the legacy constant ' + name + ' is not on one line of its own, `const ' + name + " = '...';`",
      );
      continue;
    }
    if (!lines.has(file)) lines.set(file, new Set());
    lines.get(file)?.add(found[0]);
    ids.push(/** @type {RegExpExecArray} */ (shape.exec(found[0]))[1]);
  }
  return { lines, ids, problems };
}

/**
 * The uses of the old name in one source or text file that nothing allows.
 * @param {string} file the path, from the project folder, with / separators
 * @param {string} text the file's text
 * @param {Map<string, Set<string>>} allowedLines the legacy constants' lines by file (readLegacy)
 * @returns {string[]} one entry per line, `<file>:<line>: <what>: <the line>`
 */
export function scanText(file, text, allowedLines) {
  /** @type {string[]} */
  const out = [];
  const allowed = allowedLines.get(file);
  const history = HISTORY.includes(file);
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (allowed && allowed.has(line)) continue;
    if (history && /\brenamed\b/i.test(line)) continue;
    const found = PATTERNS.filter(({ pattern }) => pattern.test(line)).map(({ what }) => what);
    if (found.length) out.push(file + ':' + (i + 1) + ': ' + found.join(', ') + ': ' + line.trim().slice(0, 160));
  }
  return out;
}

/**
 * The uses of the old name in a built page that are not the ids of the legacy constants.
 * @param {string} file the page's path, for the problems
 * @param {string} text the page
 * @param {string[]} ids the legacy constants' ids (readLegacy)
 * @returns {string[]} one entry per use, `<file>: <what>: ...<the text around it>...`
 */
export function scanPage(file, text, ids) {
  let rest = text;
  for (const id of ids) {
    for (const quote of ['"', "'", '`']) rest = rest.split(quote + id + quote).join(quote + quote);
  }
  /** @type {string[]} */
  const out = [];
  for (const { what, pattern } of PAGE_PATTERNS) {
    const all = new RegExp(pattern.source, pattern.flags + 'g');
    for (const match of rest.matchAll(all)) {
      const at = match.index ?? 0;
      out.push(file + ': ' + what + ': ...' + rest.slice(Math.max(0, at - 40), at + 40).replace(/\s+/g, ' ') + '...');
    }
  }
  return out;
}

/**
 * Whether a file is text: no NUL byte in its first 8000 bytes (git's own test for a binary file).
 * @param {string} file the file's full path
 * @returns {boolean} true for text
 */
export function isText(file) {
  const head = Buffer.alloc(8000);
  const handle = fs.openSync(file, 'r');
  try {
    return !head.subarray(0, fs.readSync(handle, head, 0, head.length, 0)).includes(0);
  } finally {
    fs.closeSync(handle);
  }
}

/**
 * The files the check reads, from the project folder, sorted.
 * @param {string} root the project folder
 * @param {string[]} [skip] the paths of SKIP_FILE (readSkip), which are not read
 * @returns {string[]} the paths, with / separators
 */
export function filesToRead(root, skip = []) {
  /** @type {string[]} */
  const out = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (NOT_READ.has(entry.name) || entry.isSymbolicLink()) continue;
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      if (!skip.includes(entry.name + '/')) out.push(...walk(full).map((file) => posix(path.relative(root, file))));
    } else if (entry.isFile()) out.push(entry.name);
  }
  return out.filter((file) => !listed(file, skip)).sort();
}

/**
 * Checks the project folder, and the two pages of a build when one is given.
 * @param {string} root the project folder
 * @param {string | null} build the build folder, or null
 * @returns {{ problems: string[], scanned: number, leftOut: number, skip: string[] | null }} the uses that fail, the
 *   files read, the files left out whole, and the paths of SKIP_FILE (null when the project has no such list)
 */
export function checkProject(root, build) {
  const read = (/** @type {string} */ file) => {
    const full = path.join(root, file);
    return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null;
  };
  const legacy = readLegacy(read);
  const skipText = read(SKIP_FILE);
  const { skip, problems: skipProblems } = readSkip(skipText);
  const problems = [...legacy.problems, ...skipProblems];
  for (const entry of skip) {
    const stat = fs.statSync(path.join(root, entry), { throwIfNoEntry: false });
    if (!stat || (entry.endsWith('/') ? !stat.isDirectory() : !stat.isFile())) {
      problems.push(SKIP_FILE + ': ' + entry + ' names no ' + (entry.endsWith('/') ? 'folder' : 'file') + ' here');
    }
  }
  let scanned = 0,
    leftOut = 0;
  for (const file of filesToRead(root, skip)) {
    if (listed(file, LEFT_OUT)) {
      leftOut++;
      continue;
    }
    const full = path.join(root, file);
    if (!isText(full)) continue;
    scanned++;
    problems.push(...scanText(file, fs.readFileSync(full, 'utf8'), legacy.lines));
  }
  if (build !== null) {
    for (const page of [RELEASE_PAGE, DEBUG_PAGE]) {
      const full = path.join(build, page);
      if (!fs.existsSync(full)) {
        problems.push(page + ': not found in ' + build);
        continue;
      }
      problems.push(...scanPage(page, fs.readFileSync(full, 'latin1'), legacy.ids));
      scanned++;
    }
  }
  return { problems, scanned, leftOut, skip: skipText === null ? null : skip };
}

/** Runs the check on the project folder, and on the pages of --build. Exit code 1 when anything fails. */
function main() {
  const { values: args } = readCommandLine({
    usage: 'node tools/check-name.mjs [--build <folder with release/ and debug/>]',
    options: { build: { type: 'string' } },
  });
  const build = args.build ? path.resolve(ROOT, args.build) : null;
  const { problems, scanned, leftOut, skip } = checkProject(ROOT, build);
  for (const problem of problems) console.error(problem);
  console.log(
    'check-name: ' +
      scanned +
      ' file(s) scanned, ' +
      problems.length +
      ' problem(s); ' +
      leftOut +
      ' file(s) left out (old saves, this check and its test); ' +
      (skip === null ? 'no ' + SKIP_FILE + ' in this tree' : skip.length + ' path(s) of ' + SKIP_FILE + ' not read'),
  );
  if (problems.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(ROOT, 'tools/check-name.mjs')) main();
