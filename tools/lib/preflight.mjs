// Preflight (ARCHITECTURE 1.5): imports each chosen content file on its own before the build bundles them, so a
// broken file is named, not lost in a bundler error.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import './test-globals.mjs';
import { ROOT } from './util.mjs';

/**
 * Imports each content file in this process, and defines each room in the registry (which checks it).
 * @param {{ absolutePath: string, relativePath: string, room: boolean }[]} files the files, as listContent gives them
 * @returns {Promise<{ ok: boolean, errors: { file: string, message: string }[], count: number }>} ok when nothing
 *   failed; one error per file that failed, with the first line of its message; how many imported cleanly
 */
export async function preflight(files) {
  const errors = [];
  let registry;
  try {
    registry = await import(pathToFileURL(path.join(ROOT, 'src/core/registry.js')).href);
  } catch (error) {
    return {
      ok: false,
      errors: [
        { file: 'src/core/registry.js', message: String((error && /** @type {Error} */ (error).message) || error) },
      ],
      count: 0,
    };
  }
  let count = 0;
  for (const file of files) {
    try {
      const module = await import(pathToFileURL(file.absolutePath).href);
      if (file.room) {
        if (!module.default || typeof module.default !== 'object') {
          throw new Error('a room file must `export default { ... }`');
        }
        registry.defineRoom(module.default);
      }
      count++;
    } catch (error) {
      const thrown = /** @type {Error | null | undefined} */ (error);
      let msg = String((thrown && thrown.message) || error).split('\n')[0];
      if (thrown && thrown.name === 'SyntaxError' && thrown.stack) msg = 'SyntaxError: ' + msg;
      errors.push({ file: file.relativePath, message: msg });
    }
  }
  return { ok: errors.length === 0, errors, count };
}
