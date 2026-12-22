#!/usr/bin/env node
// The gate's `forbidden` stage: the source and release bans of ARCHITECTURE 7.1 and 7.2. Catches mistakes, not
// intent. Rule ids in brackets (S1 to S16) are those of ARCHITECTURE 7.
// Usage: node tools/check-forbidden.mjs [--build <folder with release/ and debug/>] [--content kernel,gfx]
// There is no inline exemption comment. Exceptions exist only in the tables below, by path.
// A change to these tables is a change to the project's security rules and is reviewed as one.
// Why a stage of its own rather than ESLint's no-restricted-* rules: ESLint reads the source, and this stage also
// reads what ships, the two built pages and the bytes of every file in the release folder (sound files included);
// ESLint lets a comment switch a rule off, and these bans have no exception but the tables here; and one table, by
// path and content set, keeps the security rules in one place to review. It writes no grammar of its own: the tokens
// come from the TypeScript parser (tools/lib/lexer.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, walk, posix, fail } from './lib/util.mjs';
import { readCommandLine } from './lib/cli.mjs';
import { tokenize } from './lib/lexer.mjs';
import { listContent, parseSets, setOfPath, SET_NAMES } from './lib/content-list.mjs';
import { RELEASE_PAGE, DEBUG_PAGE } from './lib/product.mjs';

const PLATFORM = 'src/core/platform/';
/**
 * Names banned in every file under src/, keyed by rule id. A name matches as an identifier in code, or as the whole
 * content of a string literal.
 * @type {Record<string, string[]>}
 */
export const BANNED = {
  'S1': ['eval', 'Function', 'WebAssembly'],
  'S2': [
    'innerHTML',
    'outerHTML',
    'insertAdjacentHTML',
    'insertAdjacentElement',
    'insertAdjacentText',
    'writeln',
    'DOMParser',
    'createContextualFragment',
    'createRange',
    'srcdoc',
    'setAttribute',
    'setAttributeNS',
    'createElementNS',
    'execCommand',
    'cssText',
  ],
  'S3': [
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    'EventSource',
    'sendBeacon',
    'importScripts',
    'Worker',
    'SharedWorker',
    'serviceWorker',
    'RTCPeerConnection',
    'postMessage',
    'cookie',
    'indexedDB',
    'sessionStorage',
    'caches',
    'BroadcastChannel',
    'MessageChannel',
    'WebTransport',
    'Notification',
    'geolocation',
    'mediaDevices',
    'getUserMedia',
    'clipboard',
    'showOpenFilePicker',
    'showSaveFilePicker',
    'showDirectoryPicker',
    'openDatabase',
    'Image',
    'toDataURL',
    'toBlob',
    'captureStream',
  ],
  'S5': ['location', 'pushState', 'replaceState', 'unload', 'onunload', 'onbeforeunload'],
  '7.2': [
    'letterSpacing',
    'fontKerning',
    'roundRect',
    'createConicGradient',
    'OffscreenCanvas',
    'createImageBitmap',
    'AudioWorklet',
    'audioWorklet',
    'MediaRecorder',
    'decodeAudioData',
    'createMediaElementSource',
    'cancelAndHoldAtTime',
    'structuredClone',
    'toSorted',
    'findLast',
    'hasOwn',
    'requestPointerLock',
    'userAgent',
    'userAgentData',
    'language',
    'languages',
    'getTimezoneOffset',
    'Intl',
    'toLocaleString',
    'toLocaleDateString',
    'toLocaleTimeString',
    'toISOString',
  ],
};
/**
 * Names allowed only in the listed files. In `allow`, a path ending in '/' is a folder, and '*.debug.js' matches by
 * suffix.
 * @type {Array<{ rule: string, names: string[], allow: string[] }>}
 */
export const SCOPED = [
  {
    rule: 'S5',
    names: ['document', 'window', 'globalThis', 'navigator', 'self', 'frames', 'opener'],
    allow: [
      PLATFORM,
      'src/main.js',
      'src/core/debug.js',
      'src/core/errors.js',
      'src/audio/engine.js',
      'src/gfx/sprites.js',
    ],
  },
  {
    rule: 'S1',
    names: ['setTimeout', 'setInterval', 'Date', 'performance', 'requestAnimationFrame'],
    allow: [PLATFORM],
  },
  { rule: '0', names: ['console'], allow: ['src/core/errors.js', 'src/core/debug.js'] },
  { rule: 'S8', names: ['localStorage'], allow: ['src/core/platform/storage-local.js'] },
  { rule: 'S9', names: ['JSON'], allow: ['src/game/save.js', 'src/core/debug.js'] },
  {
    rule: 'S9',
    names: ['FileReader', 'Blob', 'createObjectURL', 'revokeObjectURL'],
    allow: ['src/core/platform/files-web.js'],
  },
  { rule: 'S7', names: ['Audio'], allow: ['src/audio/music.js', 'src/audio/voice.js'] },
  { rule: 'S5', names: ['AudioContext', 'webkitAudioContext'], allow: ['src/audio/engine.js'] },
  { rule: 'S5', names: ['createElement'], allow: ['src/gfx/sprites.js', 'src/core/platform/files-web.js'] },
  { rule: 'S16', names: ['__LF', 'defineDebug'], allow: ['src/core/debug.js', '*.debug.js'] },
  { rule: 'S16', names: ['lf:debug'], allow: ['src/main.js'] },
  { rule: 'S5', names: ['beforeunload'], allow: ['src/core/platform/window-web.js'] },
];
// ---- createElement may only be called with these literals.
/** @type {Record<string, string[]>} */
const CREATE = { 'src/gfx/sprites.js': ['canvas'], 'src/core/platform/files-web.js': ['input', 'a'] };
// ---- Extra bans inside one file (S9): no spread or rest, no for...in, and none of these Object methods.
const SAVE_JS = 'src/game/save.js';
const SAVE_OBJECT_WALKS = ['assign', 'keys', 'entries', 'values', 'getOwnPropertyNames'];
// ---- Under tools/ and tests/ (the checker and its own test are the two exceptions, by path).
const TOOL_BANNED = ['bypassCSP', 'serve', 'servedir'];
const TOOL_EXEMPT = ['tools/check-forbidden.mjs', 'tests/unit/kernel.forbidden.test.mjs'];
// ---- S13: the game names none of the tools used to make it. Whole words, any case.
// The names are read from an optional list, tools/s13-words.txt: one name per line, in lower-case letters and digits,
// and # comment lines. A tree without that file has no list: S13 then checks nothing, and the summary line says so.
// Each name is one run of letters and digits, so a text names a tool exactly when one of its runs of letters, digits
// and underscores is on the list. Problems are reported in the order of the list.
const TOOL_WORDS_FILE = 'tools/s13-words.txt';
// ---- S4: URL shapes.
/** @type {Array<[RegExp, string]>} */
const URL_SHAPES = [
  [/\b(?:https?|wss?|ftp|file):\/\//i, 'a URL with a scheme'],
  [/\b(?:mailto|javascript):/i, 'a mailto:, blob: or javascript: URL'],
  // blob: only where a URL can start (after a quote, a bracket, = or a space), so an object key named blob (Paint.blob, minified to blob:x) is not one.
  [/(?:^|['"`(=\s])blob:(?!\s)/i, 'a mailto:, blob: or javascript: URL'],
  [/\bwww\.[a-z0-9-]/i, 'a www. address'],
];
const DATA_URL = /data:[a-z]+\//gi;
// ---- S12: key-like strings, addresses, machine paths.
/** @type {Array<[RegExp, string]>} */
const SECRET_SHAPES = [
  [/\b(?:sk|pk|rk)[-_](?:live|test|proj)?[-_]?[A-Za-z0-9]{20,}/, 'a key-like string'],
  [/\b(?:ghp|gho|ghs|xoxb|xoxp|xoxa)[-_][A-Za-z0-9-]{16,}/, 'a token-like string'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'a key id'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
];
const ADDRESS = /[A-Za-z0-9._%+-]{3,}@[A-Za-z0-9-]{3,}\.[A-Za-z]{2,}/;
const MACHINE_PATHS = ['/Users/', '/home/', '/tmp/', '/var/folders/', 'C:\\', 'file:///'];
// ---- The two pages of a build, and whether each is the release page.
/** @type {Array<[string, boolean]>} */
const BUILT_PAGES = [
  [RELEASE_PAGE, true],
  [DEBUG_PAGE, false],
];

/** @typedef {ReturnType<typeof tokenize>} Tokens the tokens of a file, as tokenize reads them */
/** @typedef {(lineNumber: number, rule: string, msg: string) => number} AddProblem adds `path:line: [rule] message` */

/**
 * Tells whether a file is on an allow list: an exact path, a folder (ending in /), or a suffix (starting with *).
 * @param {string} relativePath the file's path from the repository root
 * @param {readonly string[]} allow the allow list
 * @returns {boolean} true when the file is on it
 */
function allowed(relativePath, allow) {
  for (const pattern of allow) {
    if (pattern.startsWith('*')) {
      if (relativePath.endsWith(pattern.slice(1))) return true;
    } else if (pattern.endsWith('/')) {
      if (relativePath.startsWith(pattern)) return true;
    } else if (relativePath === pattern) return true;
  }
  return false;
}
const GLOBAL = new Map();
for (const rule of Object.keys(BANNED)) for (const name of BANNED[rule]) GLOBAL.set(name, rule);

// The line-by-line text scan shared by source and built files: URL shapes (S4), data: URLs (S4, counted against
// options.dataUrls), secret shapes and addresses (S12), machine paths when options.paths, and tool names (S13) when
// options.words: the names in options.toolWords, or the project's list. Problems are added to the problems list.
/**
 * @type {(relativePath: string, text: string, problems: string[],
 *   options: { words: boolean, toolWords?: string[], paths: boolean, dataUrls: number }) => void}
 */
function scanText(relativePath, text, problems, options) {
  const lines = text.split('\n');
  /** @type {AddProblem} */
  const add = (lineNumber, rule, msg) => problems.push(`${relativePath}:${lineNumber}: [${rule}] ${msg}`);
  let dataUrls = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const [pattern, what] of URL_SHAPES) if (pattern.test(line)) add(i + 1, 'S4', what);
    const dataMatches = line.match(DATA_URL);
    if (dataMatches) dataUrls += dataMatches.length;
    for (const [pattern, what] of SECRET_SHAPES) if (pattern.test(line)) add(i + 1, 'S12', what);
    if (ADDRESS.test(line)) add(i + 1, 'S12', 'an e-mail address');
    if (options.paths) {
      for (const machinePath of MACHINE_PATHS) {
        if (line.includes(machinePath)) add(i + 1, 'S12', `a machine path (${machinePath})`);
      }
    }
    if (options.words) {
      const words = options.toolWords || projectToolWords();
      for (const word of toolWordsIn(line.toLowerCase(), words)) add(i + 1, 'S13', `names a tool ("${word}")`);
    }
  }
  const allowedDataUrls = options.dataUrls || 0;
  if (dataUrls > allowedDataUrls) add(1, 'S4', `a data: URL (${dataUrls} found, ${allowedDataUrls} allowed)`);
}

/**
 * Checks one source file under src/ against the bans, the scoped names and the text scan.
 * @param {string} relativePath the file's path from the repository root, with forward slashes
 * @param {string} text the file's content
 * @param {string[]} [toolWords] the tool names to look for, in lower case; the project's list when left out
 * @returns {string[]} one line per problem, in the form `path:line: [rule] message`; empty when the file is clean
 */
export function checkSource(relativePath, text, toolWords) {
  /** @type {string[]} */
  const problems = [];
  /** @type {AddProblem} */
  const add = (lineNumber, rule, msg) => problems.push(`${relativePath}:${lineNumber}: [${rule}] ${msg}`);
  /** @type {Tokens} */
  let tokens;
  try {
    tokens = tokenize(text).filter((token) => token.type !== 'comment');
  } catch (error) {
    add(1, 'lexer', `could not read the file: ${/** @type {Error} */ (error).message}`);
    return problems;
  }
  const isDebugFile = relativePath === 'src/core/debug.js' || relativePath.endsWith('.debug.js');
  // True when the token at index is a property read on the object named objectName (`objectName.name`).
  const memberOf = (/** @type {number} */ index, /** @type {string} */ objectName) =>
    tokens[index - 1]?.value === '.' && tokens[index - 2]?.value === objectName;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const previous = tokens[i - 1];
    const next = tokens[i + 1];
    if (token.type !== 'id' && token.type !== 'str' && token.type !== 'tpl') {
      if (token.type === 'punct' && token.value === '...' && relativePath === SAVE_JS) {
        add(token.line, 'S9', 'spread or rest in save.js');
      }
      continue;
    }
    const name = token.value;
    if (GLOBAL.has(name)) add(token.line, GLOBAL.get(name), `banned name "${name}"`);
    // `Platform.window` is the platform seam's own name (3.22), not the global object.
    const seam = name === 'window' && token.type === 'id' && memberOf(i, 'Platform');
    for (const scoped of SCOPED) {
      if (!seam && scoped.names.includes(name) && !allowed(relativePath, scoped.allow)) {
        add(token.line, scoped.rule, `"${name}" is not allowed in this file`);
      }
    }
    if (name === 'constructor' && (token.type !== 'id' || previous?.value === '.')) {
      add(token.line, 'S1', '.constructor used as a property');
    }
    if (token.type !== 'id') continue;
    if (name === 'import' && next?.value === '(') add(token.line, 'S3', 'dynamic import(');
    if (name === 'random' && memberOf(i, 'Math')) add(token.line, '0', 'Math.random (use Rng)');
    if (name === 'open' && memberOf(i, 'window')) add(token.line, 'S3', 'window.open');
    if (name === 'write' && memberOf(i, 'document')) add(token.line, 'S2', 'document.write');
    if (name === 'createElement' && next?.value === '(') {
      const firstArgument = tokens[i + 2];
      const allowedLiterals = CREATE[relativePath] || [];
      if (
        !firstArgument ||
        firstArgument.type !== 'str' ||
        !allowedLiterals.includes(firstArgument.value) ||
        tokens[i + 3]?.value !== ')'
      ) {
        add(token.line, 'S5', 'createElement must be called with one of the allowed literals');
      }
    }
    if ((name === 'import' || name === 'from') && next?.type === 'str' && !isDebugFile) {
      const src = next.value;
      if (src.endsWith('debug.js')) add(token.line, 'S16', 'import of a debug file');
      if (src.slice(src.lastIndexOf('/') + 1).startsWith('zz_')) {
        add(token.line, 'S16', 'import of a zz_ file (fixtures are for debug files only)');
      }
    }
    if (relativePath === SAVE_JS) {
      if (SAVE_OBJECT_WALKS.includes(name) && memberOf(i, 'Object')) add(token.line, 'S9', `Object.${name} in save.js`);
      if (name === 'for' && next?.value === '(' && forIn(tokens, i + 1)) add(token.line, 'S9', 'for...in in save.js');
    }
    if ((name === 'setTimeout' || name === 'setInterval') && next?.value === '(') {
      const firstArgument = tokens[i + 2];
      if (firstArgument && (firstArgument.type === 'str' || firstArgument.type === 'tpl')) {
        add(token.line, 'S1', `${name} with a string`);
      }
    }
  }
  scanText(relativePath, text, problems, { words: true, toolWords, paths: false, dataUrls: 0 });
  return problems;
}

// True when the parenthesized for-head that opens at tokens[open] has `in` at its top level (a for...in loop).
/** @type {(tokens: Tokens, open: number) => boolean} */
function forIn(tokens, open) {
  let depth = 0;
  for (let j = open; j < tokens.length; j++) {
    if (tokens[j].value === '(') depth++;
    else if (tokens[j].value === ')') {
      depth--;
      if (depth === 0) return false;
    } else if (depth === 1 && tokens[j].type === 'id' && tokens[j].value === 'in') return true;
  }
  return false;
}

/**
 * Checks one tool or test file for the names banned in tools and tests, and for the esbuild serve flag.
 * @param {string} relativePath the file's path from the repository root, with forward slashes
 * @param {string} text the file's content
 * @returns {string[]} one line per problem, in the form `path:line: [6] message`; empty when the file is clean
 */
export function checkTool(relativePath, text) {
  /** @type {string[]} */
  const problems = [];
  if (TOOL_EXEMPT.includes(relativePath)) return problems;
  /** @type {Tokens} */
  let tokens;
  try {
    tokens = tokenize(text).filter((token) => token.type !== 'comment');
  } catch (error) {
    return [`${relativePath}:1: [lexer] ${/** @type {Error} */ (error).message}`];
  }
  for (const token of tokens) {
    if ((token.type === 'id' || token.type === 'str') && TOOL_BANNED.includes(token.value)) {
      problems.push(`${relativePath}:${token.line}: [6] "${token.value}" is banned in tools and tests`);
    }
    if ((token.type === 'str' || token.type === 'tpl') && /--serve(dir)?\b/.test(token.value)) {
      problems.push(`${relativePath}:${token.line}: [6] the esbuild serve flag is banned`);
    }
  }
  return problems;
}

/**
 * Checks a built HTML file: the global bans in its script, the URL and data-URL scan, and (for a release build) the
 * debug names that must not ship.
 * @param {string} relativePath the name to report the file under
 * @param {string} text the file's content
 * @param {boolean} isRelease true for the release build, which also gets the word scan and the debug-name check
 * @returns {string[]} one line per problem, in the form `path: [rule] message`; empty when the file is clean
 */
export function checkBuilt(relativePath, text, isRelease) {
  /** @type {string[]} */
  const problems = [];
  /** @type {(rule: string, msg: string) => number} */
  const add = (rule, msg) => problems.push(`${relativePath}: [${rule}] ${msg}`);
  scanText(relativePath, text, problems, { words: isRelease, paths: true, dataUrls: 1 });
  const scriptStart = text.indexOf('<script>');
  const scriptEnd = text.lastIndexOf('</script>');
  const scriptText = scriptStart >= 0 && scriptEnd > scriptStart ? text.slice(scriptStart + 8, scriptEnd) : '';
  /** @type {Tokens} */
  let tokens = [];
  try {
    tokens = tokenize(scriptText).filter((token) => token.type !== 'comment');
  } catch (error) {
    add('lexer', /** @type {Error} */ (error).message);
  }
  const seen = new Set();
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type !== 'id' && token.type !== 'str') continue;
    const rule = GLOBAL.get(token.value);
    if (rule && rule !== '7.2' && !seen.has(token.value)) {
      seen.add(token.value);
      add(rule, `banned name "${token.value}"`);
    }
    if (token.type === 'id' && token.value === 'import' && tokens[i + 1]?.value === '(') add('S3', 'dynamic import(');
  }
  if (isRelease) {
    for (const marker of ['__LF', 'defineDebug', 'zz_']) {
      if (text.includes(marker)) add('S16', `the release file contains "${marker}"`);
    }
  }
  return problems;
}

/**
 * Reads an S13 word list: one name per line, in lower-case letters and digits; blank lines and lines that start
 * with # are skipped.
 * @param {string} file the list's path
 * @returns {string[]} the names, in file order; none when the file does not exist
 * @throws {Error} naming the line, when a line is not a name or a name is listed twice
 */
export function readToolWords(file) {
  if (!fs.existsSync(file)) return [];
  /** @type {string[]} */
  const words = [];
  fs.readFileSync(file, 'utf8')
    .split('\n')
    .forEach((raw, i) => {
      const line = raw.trim();
      if (line === '' || line.startsWith('#')) return;
      if (!/^[a-z0-9]+$/.test(line)) {
        throw new Error(`${path.basename(file)}:${i + 1}: a name is lower-case letters and digits only`);
      }
      if (words.includes(line)) throw new Error(`${path.basename(file)}:${i + 1}: listed twice`);
      words.push(line);
    });
  return words;
}

/** @type {string[] | null} the project's S13 list, read once */
let projectWords = null;
/**
 * The project's S13 list, from tools/s13-words.txt (see TOOL_WORDS_FILE), read the first time it is asked for.
 * @returns {string[]} the names; none in a tree without the file
 * @throws {Error} when the file holds a line that is not a name
 */
function projectToolWords() {
  if (projectWords === null) projectWords = readToolWords(path.join(ROOT, TOOL_WORDS_FILE));
  return projectWords;
}

// The tool names in a lower-case text: each run of letters, digits and underscores that is on the list, named once,
// in the order of the list. A run is a whole word, so a name inside a longer word does not count.
/** @type {(low: string, words: readonly string[]) => string[]} */
function toolWordsIn(low, words) {
  /** @type {Map<number, string>} */
  const found = new Map();
  for (const word of low.split(/[^a-z0-9_]+/)) {
    const at = word ? words.indexOf(word) : -1;
    if (at >= 0 && !found.has(at)) found.set(at, word);
  }
  // every key is in the map
  return [...found.keys()].sort((left, right) => left - right).map((at) => /** @type {string} */ (found.get(at)));
}

/**
 * Scans the bytes of every file under a release folder for machine paths, e-mail addresses, secret shapes and tool
 * names (S12, S13), sound files included. HTML files are skipped, as checkBuilt covers them.
 * @param {string} dir the release folder
 * @param {string[]} [toolWords] the tool names to look for, in lower case; the project's list when left out
 * @returns {string[]} one line per problem, in the form `release/path: [rule] message`; empty when the folder is clean
 */
export function checkReleaseBytes(dir, toolWords = projectToolWords()) {
  const problems = [];
  for (const file of walk(dir)) {
    const relativePath = `release/${posix(path.relative(dir, file))}`;
    if (relativePath.endsWith('.html')) continue; // covered by checkBuilt
    const bytes = fs.readFileSync(file);
    // The bytes as they are, and with every second byte dropped, both alignments, so 16-bit text
    // (UTF-16 in a tag, either byte order) is read too. A problem found in more than one view is named once.
    const found = new Set();
    for (const text of [bytes.toString('latin1'), everySecond(bytes, 0), everySecond(bytes, 1)]) {
      for (const machinePath of MACHINE_PATHS) {
        if (text.includes(machinePath)) found.add(`${relativePath}: [S12] a machine path (${machinePath})`);
      }
      if (ADDRESS.test(text)) found.add(`${relativePath}: [S12] an e-mail address`);
      for (const [pattern, what] of SECRET_SHAPES) if (pattern.test(text)) found.add(`${relativePath}: [S12] ${what}`);
      // Tool names: every word of the list, in any case, with the word-edge rule of scanText, looked for in
      // the runs of 8 or more printable ASCII characters. A short word turns up by chance in raw sound data, but not
      // inside a run of readable text, and a tag's text is such a run. The runs are joined with a space, which ends
      // a word, so each run is read on its own.
      const runs = (text.match(/[\x20-\x7E]{8,}/g) || []).join(' ').toLowerCase();
      for (const word of toolWordsIn(runs, toolWords)) found.add(`${relativePath}: [S13] names a tool ("${word}")`);
    }
    problems.push(...found);
  }
  return problems;
}

// Bytes start, start + 2, start + 4, ... as latin1 text.
/** @type {(bytes: Buffer, start: number) => string} */
function everySecond(bytes, start) {
  const half = Buffer.alloc(Math.max(0, Math.ceil((bytes.length - start) / 2)));
  for (let i = start, j = 0; i < bytes.length; i += 2, j++) half[j] = bytes[i];
  return half.toString('latin1');
}

/**
 * The project's S13 list for the command line: a list that cannot be read ends the run with its line named.
 * @returns {string[]} the names; none in a tree without the list
 */
function toolWordsOrFail() {
  try {
    return projectToolWords();
  } catch (error) {
    return fail(`check-forbidden: ${/** @type {Error} */ (error).message}`);
  }
}

/**
 * What the summary line says about S13, so a tree without the list says plainly that tool names were not checked.
 * @param {readonly string[]} words the S13 list
 * @returns {string} the words for the summary line
 */
function s13Line(words) {
  if (words.length) return `S13 looked for ${words.length} tool name(s)`;
  return `S13 has no word list in this tree (no ${TOOL_WORDS_FILE}), so tool names were not checked`;
}

function main() {
  const { values: args } = readCommandLine({
    usage: 'node tools/check-forbidden.mjs [--build <folder with release/ and debug/>] [--content kernel,gfx]',
    options: { build: { type: 'string' }, content: { type: 'string' } },
  });
  const problems = [];
  let scanned = 0;
  let left = 0;
  // --content kernel,gfx: files of the other content sets are left out, so a half-written file of one set cannot fail
  // the gate of a build of another.
  let sets;
  try {
    sets = parseSets(args.content);
  } catch (error) {
    fail(`check-forbidden: ${/** @type {Error} */ (error).message}`);
  }
  const partial = sets.size < SET_NAMES.length;
  const toolWords = toolWordsOrFail();
  for (const file of walk(path.join(ROOT, 'src'))) {
    if (!file.endsWith('.js')) continue;
    const relativePath = posix(path.relative(ROOT, file));
    if (!sets.has(setOfPath(relativePath))) {
      left++;
      continue;
    }
    problems.push(...checkSource(relativePath, fs.readFileSync(file, 'utf8')));
    scanned++;
  }
  // The page frame: the template and its style sheet, scanned as one text under the template's name.
  const template =
    fs.readFileSync(path.join(ROOT, 'tools/template.html'), 'utf8') +
    '\n' +
    fs.readFileSync(path.join(ROOT, 'tools/style.css'), 'utf8');
  scanText('tools/template.html', template, problems, { words: true, paths: true, dataUrls: 1 });
  scanned++;
  for (const dir of ['tools', 'tests']) {
    for (const file of walk(path.join(ROOT, dir))) {
      if (!/\.(mjs|js)$/.test(file)) continue;
      const relativePath = posix(path.relative(ROOT, file));
      if (partial && dir === 'tests') {
        const owner = path.basename(relativePath).split('.')[0];
        if (SET_NAMES.includes(owner) && !sets.has(owner)) {
          left++;
          continue;
        }
      }
      problems.push(...checkTool(relativePath, fs.readFileSync(file, 'utf8')));
      scanned++;
    }
  }
  if (args.build) {
    const buildDir = path.resolve(ROOT, args.build);
    for (const [relativePath, isRelease] of BUILT_PAGES) {
      const file = path.join(buildDir, relativePath);
      if (!fs.existsSync(file)) {
        problems.push(`${relativePath}: not found in ${args.build}`);
        continue;
      }
      problems.push(...checkBuilt(relativePath, fs.readFileSync(file, 'latin1'), isRelease));
      scanned++;
    }
    if (fs.existsSync(path.join(buildDir, 'release'))) {
      problems.push(...checkReleaseBytes(path.join(buildDir, 'release')));
    }
  }
  const index = listContent({ debug: true, sets }).length;
  for (const problem of problems) console.error(problem);
  const leftOut = left ? ` (${left} file(s) of other content sets left out)` : '';
  console.log(
    `check-forbidden: ${scanned} file(s) scanned, ${problems.length} problem(s)${leftOut}; ${s13Line(toolWords)}`,
  );
  if (scanned === 0 || scanned < index) {
    fail(`check-forbidden: scanned fewer files (${scanned}) than the content index holds (${index})`);
  }
  process.exit(problems.length ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(ROOT, 'tools/check-forbidden.mjs')) main();
