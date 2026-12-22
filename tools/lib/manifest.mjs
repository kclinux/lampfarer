// Reading and checking a sha256 manifest: lines of "<sha256>  <path>" (the sha256sum format), each path relative to
// the manifest's folder. Used for release.sha256 and the manifests that pin the music and voice takes.
import fs from 'node:fs';
import path from 'node:path';
import { sha256hex } from './util.mjs';

/**
 * Parses a manifest's text. This is the project's one reader of the format: the build, the release, the package check
 * and the export all read their manifests through it.
 * @param {string} text the manifest's text
 * @returns {{ hash: string, relativePath: string }[]} one entry per line, in file order; blank lines are skipped
 * @throws {Error} when a line is not "<64 hex>  <path>" (two spaces, as sha256sum writes it), or a path leaves the
 *   folder
 */
function parseManifest(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const match = line.match(/^([0-9a-f]{64}) {2}(.+)$/);
    if (!match) throw new Error('bad manifest line: ' + line);
    if (match[2].includes('..') || path.isAbsolute(match[2])) {
      throw new Error('manifest path leaves the folder: ' + match[2]);
    }
    out.push({ hash: match[1], relativePath: match[2] });
  }
  return out;
}

/**
 * Reads a manifest.
 * @param {string} file the manifest's path
 * @returns {{ hash: string, relativePath: string }[]} one entry per line, in file order
 * @throws {Error} when the file cannot be read, or as parseManifest
 */
export function readManifest(file) {
  return parseManifest(fs.readFileSync(file, 'utf8'));
}
/**
 * Whether a manifest path is a music or narration file.
 * @param {string} relativePath the path, relative to the manifest's folder
 * @returns {boolean} true for an .mp3 in a music/ or voice/ folder
 */
const isSound = (relativePath) => /(^|\/)(music|voice)\/[^/]+\.mp3$/.test(relativePath);

/**
 * Checks a folder against a manifest. Music and narration files are counted apart from the rest, because a release
 * may leave them out on purpose; a missing file is reported either way.
 * @param {string} folder the folder the manifest's paths are relative to
 * @param {string} manifestFile the manifest's path
 * @returns {{ files: { expected: number, found: number, matching: number },
 *   sound: { expected: number, found: number, matching: number }, missing: string[], changed: string[] }} the counts,
 *   the paths with no regular file, and the paths whose bytes differ
 * @throws {Error} when the manifest cannot be read (see readManifest) or a listed file cannot be read
 */
export function verifyManifest(folder, manifestFile) {
  return verifyEntries(folder, readManifest(manifestFile));
}

/**
 * Checks a folder against the entries of a manifest, as verifyManifest does.
 * @param {string} folder the folder the paths are relative to
 * @param {{ hash: string, relativePath: string }[]} entries the manifest's entries
 * @returns {ReturnType<typeof verifyManifest>} the counts, the missing paths and the changed ones
 * @throws {Error} when a listed file cannot be read
 */
function verifyEntries(folder, entries) {
  const result = {
    files: { expected: 0, found: 0, matching: 0 },
    sound: { expected: 0, found: 0, matching: 0 },
    /** @type {string[]} */
    missing: [],
    /** @type {string[]} */
    changed: [],
  };
  for (const entry of entries) {
    const tally = isSound(entry.relativePath) ? result.sound : result.files;
    tally.expected++;
    const file = path.join(folder, entry.relativePath);
    /** @type {fs.Stats | null} */
    let stats = null;
    try {
      stats = fs.lstatSync(file);
    } catch {
      /* not there: counted as missing below */
    }
    if (!stats || !stats.isFile()) {
      result.missing.push(entry.relativePath);
      continue;
    }
    tally.found++;
    if (sha256hex(fs.readFileSync(file)) === entry.hash) tally.matching++;
    else result.changed.push(entry.relativePath);
  }
  return result;
}

/**
 * Checks a folder of sound takes against the manifest that pins them (`assets/music/MANIFEST.sha256`,
 * `assets/voice/MANIFEST.sha256`): the folder must hold exactly the set the manifest lists, as the build copies every
 * `.mp3` in it. Each line names a take directly in the folder (`<sha256>  <id>.mp3`); each listed take must be there
 * with the same bytes, and each `.mp3` there must be listed.
 * @param {string} folder the folder that holds the takes: the assets folder, or the build's copy of it
 * @param {string} manifestFile the manifest that pins them
 * @returns {{ count: number, sha256: string, problems: string[] }} how many takes the manifest lists, the SHA-256 of
 *   the manifest's own bytes, and one line for each take that is missing, differs or is not listed, or for a manifest
 *   line that cannot be read; no problems when the folder holds exactly the pinned set
 * @throws {Error} when the manifest or a listed file cannot be read
 */
export function checkPinnedSounds(folder, manifestFile) {
  return checkPinnedSoundBytes(folder, fs.readFileSync(manifestFile));
}

/**
 * Checks a folder of sound takes against a pinning manifest given as bytes, as checkPinnedSounds does: for a manifest
 * read from somewhere other than a file, such as a commit. Tooling outside the shipped tree uses it to check a release
 * against the manifest of the commit it exports, so it is marked public for the unused-export check.
 * @param {string} folder the folder that holds the takes
 * @param {Buffer} manifestBytes the manifest's bytes
 * @returns {ReturnType<typeof checkPinnedSounds>} the count, the manifest's SHA-256 and the problems
 * @throws {Error} when a listed file cannot be read
 * @public
 */
export function checkPinnedSoundBytes(folder, manifestBytes) {
  const sha256 = sha256hex(manifestBytes);
  /** @type {{ hash: string, relativePath: string }[]} */
  let entries;
  try {
    entries = parseManifest(manifestBytes.toString('utf8'));
  } catch (error) {
    return { count: 0, sha256, problems: [/** @type {Error} */ (error).message] };
  }
  /** @type {string[]} */
  const problems = [];
  /** @type {Set<string>} */
  const listed = new Set();
  for (const entry of entries) {
    if (!/^[^/]+\.mp3$/.test(entry.relativePath)) problems.push(entry.relativePath + ' is not a take of this folder');
    else if (listed.has(entry.relativePath)) problems.push(entry.relativePath + ' is listed twice');
    listed.add(entry.relativePath);
  }
  const result = verifyEntries(folder, entries);
  for (const name of result.missing) problems.push(name + ' is missing');
  for (const name of result.changed) problems.push(name + ' does not match');
  const present = fs.existsSync(folder) ? fs.readdirSync(folder).sort() : [];
  for (const name of present) if (name.endsWith('.mp3') && !listed.has(name)) problems.push(name + ' is not listed');
  return { count: listed.size, sha256, problems };
}
