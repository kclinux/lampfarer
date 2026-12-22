// Shared helpers for the build and test tools: paths, hashes, the file walk and the output-folder guard. Node only;
// nothing here is bundled into the game.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

/** The project's root folder (the one that holds package.json), as an absolute path. */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * Writes a path with forward slashes, the form used in lists and messages on every system.
 * @param {string} filePath a path in this system's form
 * @returns {string} the same path with `/` between its parts
 */
export const posix = (filePath) => filePath.split(path.sep).join('/');

/**
 * A path relative to the project root, with forward slashes, for messages.
 * @param {string} absolutePath an absolute path
 * @returns {string} the path from ROOT
 */
export const repoPath = (absolutePath) => posix(path.relative(ROOT, absolutePath));

/**
 * The SHA-256 digest of some bytes.
 * @param {Buffer | string} buf the bytes (a string is read as UTF-8)
 * @returns {Buffer} the 32-byte digest
 */
export function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest();
}

/**
 * The SHA-256 digest of some bytes, as lower-case hex.
 * @param {Buffer | string} buf the bytes (a string is read as UTF-8)
 * @returns {string} 64 hex digits
 */
export function sha256hex(buf) {
  return sha256(buf).toString('hex');
}

/**
 * Every regular file under a folder, sorted by plain code-unit order of the posix path. Symbolic links are not
 * followed and not listed. A folder that cannot be read is an error, never a gap in the list: the release manifest
 * and the release hash list are built from this list, and a shorter list would still look valid.
 * @param {string} dir the folder to list
 * @param {{ links?: string[], missingOk?: boolean }} [options] links: filled with every symbolic link met; missingOk:
 *   a `dir` that does not exist lists as [] instead of throwing (the caller says why that is fine)
 * @returns {string[]} the absolute paths of the files
 * @throws {Error} when `dir` or a folder under it cannot be read, or `dir` does not exist and missingOk is not set
 */
export function walk(dir, options = {}) {
  if (options.missingOk) {
    try {
      fs.lstatSync(dir);
    } catch (err) {
      if (/** @type {{ code?: string }} */ (err).code === 'ENOENT') return [];
      throw err;
    }
  }
  /** @type {string[]} */
  const out = [];
  /** @param {string} folder a folder to list, and every folder under it */
  const walkFolder = (folder) => {
    const entries = fs.readdirSync(folder, { withFileTypes: true });
    for (const entry of entries) {
      const entryPath = path.join(folder, entry.name);
      if (entry.isSymbolicLink()) {
        if (options.links) options.links.push(entryPath);
        continue;
      }
      if (entry.isDirectory()) walkFolder(entryPath);
      else if (entry.isFile()) out.push(entryPath);
    }
  };
  walkFolder(dir);
  out.sort((left, right) => {
    const leftPath = posix(left),
      rightPath = posix(right);
    return leftPath < rightPath ? -1 : leftPath > rightPath ? 1 : 0;
  });
  return out;
}

/**
 * Where a path really is: its deepest existing parent with every link resolved, plus the part that does not exist
 * yet. A link that points at nothing is refused, because a write through it lands where it points.
 * @param {string} target an absolute path
 * @returns {string} the real path
 * @throws {Error} when a link on the way leads nowhere
 */
function realOf(target) {
  /** @type {string[]} */
  const rest = [];
  for (let current = target; ;) {
    try {
      const real = fs.realpathSync(current);
      return rest.length ? path.join(real, ...rest.reverse()) : real;
    } catch {
      /* not there, or a dead link */
    }
    let dead = false;
    try {
      dead = fs.lstatSync(current).isSymbolicLink();
    } catch {
      /* not there at all */
    }
    if (dead) throw new Error('Refusing output folder: ' + current + ' is a link that leads nowhere');
    const up = path.dirname(current);
    if (up === current) return target;
    rest.push(path.basename(current));
    current = up;
  }
}
/**
 * Tool safety (ARCHITECTURE 6): the one check every tool makes before it writes a folder. An output folder must be
 * inside out/ or dist/, inside a folder the caller names, or inside the temporary folder that tools/test.mjs made
 * (passed in LF_TMP_OUT). Paths are compared after resolving links, so a link cannot lead a write elsewhere.
 * @param {string} folder the folder, absolute or relative to ROOT
 * @param {string[]} [extraRoots] more folders the caller allows, as absolute paths
 * @returns {string} the folder as an absolute path
 * @throws {Error} when the folder is outside every allowed root, or a link on its way leads nowhere
 */
export function safeOut(folder, extraRoots = []) {
  const absolutePath = path.resolve(ROOT, folder);
  const roots = [path.join(ROOT, 'out'), path.join(ROOT, 'dist'), ...extraRoots];
  // The gate's own folder: named lf-test-*, and directly inside the system's temporary folder, nowhere else.
  const temporary = process.env.LF_TMP_OUT;
  if (temporary && path.basename(temporary).startsWith('lf-test-')) {
    let inTemporary = false;
    try {
      inTemporary = fs.realpathSync(path.dirname(path.resolve(temporary))) === fs.realpathSync(os.tmpdir());
    } catch {
      /* no such folder */
    }
    // The folder itself must be a real folder, not a link, and belong to this user.
    let own = false;
    try {
      const stats = fs.lstatSync(path.resolve(temporary));
      own =
        stats.isDirectory() &&
        !stats.isSymbolicLink() &&
        (typeof process.getuid !== 'function' || stats.uid === process.getuid());
    } catch {
      /* not there */
    }
    if (inTemporary && own) roots.push(path.resolve(temporary));
  }
  // Compared as real paths, so a link under out/ cannot lead a write outside.
  const real = realOf(absolutePath);
  for (const root of roots) {
    const realRoot = realOf(root);
    if (real === realRoot || real.startsWith(realRoot + path.sep)) return absolutePath;
  }
  throw new Error('Refusing output folder outside out/, dist/ or the test folder: ' + absolutePath);
}

/**
 * Reads a JSON file.
 * @param {string} file the file's path
 * @returns {unknown} the parsed value
 * @throws {Error} when the file cannot be read or is not JSON
 */
export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/**
 * Prints a message to standard error and ends the process with code 1. For command-line tools only.
 * @param {string} msg what went wrong
 * @returns {never} it does not return
 */
export function fail(msg) {
  console.error(msg);
  process.exit(1);
}
