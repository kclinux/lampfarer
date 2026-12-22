// The content listing (ARCHITECTURE 1.5): which files under src/ are content, and which content set owns each. The
// one source for the build plugin, the preflight and the Node tools.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, walk, posix } from './util.mjs';

// directory (posix, under src/) -> content set
const CONTENT_DIRS = [
  ['src/story', 'story'],
  ['src/world/objects', 'objects'],
  ['src/world/data', 'levels'],
  ['src/world/rooms', 'levels'],
  ['src/gfx/art', 'gfx'],
  ['src/gfx/fx', 'gfx'],
  ['src/gfx/weather', 'gfx'],
  ['src/gfx/panels', 'gfx'],
  ['src/audio/sfx', 'audio'],
  ['src/audio/instruments', 'audio'],
  ['src/audio/tracks', 'audio'],
  ['src/audio/ambience', 'audio'],
  ['src/game/hero', 'gameplay'],
  ['src/game/enemies', 'gameplay'],
  ['src/game/projectiles', 'gameplay'],
  ['src/game/bosses', 'bosses'],
  ['src/ui/screens', 'ui'],
];
/** The content sets, in the order the tools print them; kernel is always built. */
export const SET_NAMES = ['kernel', 'story', 'levels', 'gfx', 'audio', 'gameplay', 'objects', 'ui', 'bosses'];
/** @type {Record<string, string>} a debug file's short code to its content set */
const SHORT = {
  'st': 'story',
  'lv': 'levels',
  'gx': 'gfx',
  'au': 'audio',
  'gp': 'gameplay',
  'wo': 'objects',
  'ui': 'ui',
  'bo': 'bosses',
  'kernel': 'kernel',
};
// Fixed-path files imported by the kernel itself (1.4). Never listed as content.
const FIXED = new Set(['src/game/hero/hero.js', 'src/world/economy.js']);

/**
 * Which set owns a file under src/ (helpers with a leading underscore included). A debug file named
 * `zz_<short code>_...` belongs to the set of its code, and a strings file (`src/story/strings/<set>.js`, 3.20) to
 * the set it names.
 * @param {string} relativePath the file's path from the root, with forward slashes
 * @returns {string} a name from SET_NAMES; 'kernel' for every file outside the content folders
 */
export function setOfPath(relativePath) {
  if (FIXED.has(relativePath)) return 'kernel';
  const base = path.basename(relativePath);
  for (const [dir, dirSet] of CONTENT_DIRS) {
    if (!relativePath.startsWith(dir + '/')) continue;
    const prefixMatch = base.match(/^zz_([a-z]+)_/);
    if (prefixMatch && SHORT[prefixMatch[1]]) return SHORT[prefixMatch[1]];
    if (relativePath.startsWith('src/story/strings/')) {
      const owner = base.slice(0, -3);
      if (SET_NAMES.includes(owner)) return owner;
      if (SHORT[owner]) return SHORT[owner];
    }
    return dirSet;
  }
  return 'kernel';
}
/**
 * Which set is expected to define an id of a registry type (used to read the list of fallbacks in a partial build).
 * @type {Record<string, string>}
 */
export const TYPE_SET = {
  object: 'objects',
  fx: 'gfx',
  weather: 'gfx',
  panel: 'gfx',
  tile: 'gfx',
  art: 'gfx',
  sfx: 'audio',
  track: 'audio',
  ambience: 'audio',
  instrument: 'audio',
  enemy: 'gameplay',
  projectile: 'gameplay',
  class: 'gameplay',
  boss: 'bosses',
  screen: 'ui',
  room: 'levels',
  talk: 'story',
  cutscene: 'story',
  codex: 'story',
  voice: 'story',
};

/**
 * Reads a `--content` value: a comma list of set names, or `all`. The kernel is always included.
 * @param {string | boolean | undefined} value the value as given; empty, true or 'all' mean every set
 * @returns {Set<string>} the chosen sets
 * @throws {Error} when a name is not a set
 */
export function parseSets(value) {
  if (!value || value === true || value === 'all') return new Set(SET_NAMES);
  const sets = new Set(['kernel']);
  for (const part of String(value).split(',')) {
    const name = part.trim();
    if (!name) continue;
    if (name === 'all') return new Set(SET_NAMES);
    if (!SET_NAMES.includes(name)) {
      throw new Error('Unknown content set "' + name + '". Sets: ' + SET_NAMES.join(', ') + ', all');
    }
    sets.add(name);
  }
  return sets;
}

/**
 * The paths a content file may have. A content file's path goes into a generated import line as it is
 * (content-plugin.mjs), so only plain paths are content.
 */
export const CONTENT_PATH_OK = /^[A-Za-z0-9_./-]+\.js$/;

/**
 * Lists the content files of the chosen sets. A chosen file whose path does not match CONTENT_PATH_OK is left out
 * and reported: one line through options.report (standard error when not given), and its path is added to
 * options.skipped when that is an array. The build stops when anything was skipped.
 * @param {{ sets?: Set<string>, debug?: boolean, root?: string, report?: (line: string) => void,
 *   skipped?: string[] }} [options] sets: the sets to list (all by default); debug: false leaves out debug-only files
 *   (`zz_*` and `*.debug.js`); root: another project folder (unit tests only)
 * @returns {{ absolutePath: string, relativePath: string, set: string, room: boolean, debugOnly: boolean }[]} the
 *   files, sorted by relativePath
 * @throws {Error} when a content folder cannot be read
 */
export function listContent(options = {}) {
  const sets = options.sets || new Set(SET_NAMES);
  const debug = options.debug !== false;
  const root = options.root || ROOT;
  const report = options.report || ((line) => console.error(line));
  const out = [];
  const seen = new Set();
  for (const [dir] of CONTENT_DIRS) {
    // A content folder that is not there holds no content: a checkout without that set yet, or a unit test's
    // made-up project. Any other read error stops the listing.
    for (const absolutePath of walk(path.join(root, dir), { missingOk: true })) {
      const relativePath = posix(path.relative(root, absolutePath));
      const base = path.basename(absolutePath);
      if (!base.endsWith('.js') || base.startsWith('_') || FIXED.has(relativePath) || seen.has(relativePath)) continue;
      seen.add(relativePath);
      const set = setOfPath(relativePath);
      const debugOnly = base.startsWith('zz_') || base.endsWith('.debug.js');
      if (debugOnly && !debug) continue;
      if (!sets.has(set)) continue;
      if (!CONTENT_PATH_OK.test(relativePath)) {
        if (Array.isArray(options.skipped)) options.skipped.push(relativePath);
        report(
          'content-list: left out ' +
            JSON.stringify(relativePath) +
            ': a content file path may hold only letters, digits, _ . - and /',
        );
        continue;
      }
      out.push({ absolutePath, relativePath, set, room: dir === 'src/world/rooms', debugOnly });
    }
  }
  out.sort((left, right) =>
    left.relativePath < right.relativePath ? -1 : left.relativePath > right.relativePath ? 1 : 0,
  );
  return out;
}

/**
 * Every narration id the game registers in src/story/voice.js, whichever content sets a build chooses. The sound files
 * are not kept in git, so a checkout has none of them: the browser harness accepts a missing file for these ids only,
 * and the build refuses a take whose name is not one of them.
 * @returns {Promise<string[]>} the ids, sorted; [] when the file is not there
 */
export async function voiceIds() {
  const file = path.join(ROOT, 'src/story/voice.js');
  if (!fs.existsSync(file)) return [];
  await import('./test-globals.mjs'); // the two names the build replaces, as the game's modules read them
  const { Registry } = await import(pathToFileURL(path.join(ROOT, 'src/core/registry.js')).href);
  await import(pathToFileURL(file).href);
  return Registry.ids('voice');
}
