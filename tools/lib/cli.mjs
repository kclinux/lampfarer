// The command line of every tool: one parser, Node's own util.parseArgs, in strict mode, and the two checks most tools
// make on what they were given. Node only. Never bundled.
// A tool describes its flags once. An unknown flag, a string flag without its value or a value for a boolean flag is
// an error that names the flag and prints the tool's usage line. A flag given twice keeps its last value.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { ROOT, fail, safeOut } from './util.mjs';
import { DEBUG_PAGE } from './product.mjs';

/**
 * The flags a tool was given, typed from its option list: a string flag reads as a string, a boolean flag as a
 * boolean, a `multiple` flag as an array.
 * @template {import('node:util').ParseArgsOptionsConfig} O
 * @typedef {ReturnType<typeof parseArgs<{ options: O, strict: true, allowPositionals: true }>>['values']} Flags
 */

/**
 * Reads a command line. Strict: an unknown flag, a string flag without a value, or a value for a boolean flag
 * throws.
 * @template {import('node:util').ParseArgsOptionsConfig} O
 * @param {string[]} argv the arguments after the script name (process.argv.slice(2))
 * @param {{ options: O, allowPositionals?: boolean }} spec the flags the tool takes, in util.parseArgs form:
 *   { name: { type: 'string' | 'boolean', default?, multiple?, short? } }
 * @returns {{ values: Flags<O>, positionals: string[] }} the flags given (and the defaults of those not given) and
 *   the bare arguments
 * @throws {TypeError} when the command line does not match the spec; the message names the flag
 */
export function parseCommandLine(argv, spec) {
  const { values, positionals } = parseArgs({
    args: argv,
    options: spec.options,
    allowPositionals: spec.allowPositionals === true,
    strict: true,
  });
  return { values: { ...values }, positionals }; // a plain object: parseArgs gives one with no prototype
}

/**
 * Reads this process's command line, or ends the process with the error and the usage line (exit code 1).
 * @template {import('node:util').ParseArgsOptionsConfig} O
 * @param {{ usage: string, options: O, allowPositionals?: boolean }} spec the flags as for parseCommandLine, and
 *   the usage line printed with an error
 * @returns {{ values: Flags<O>, positionals: string[] }} as parseCommandLine; it does not return when the command
 *   line is wrong
 */
export function readCommandLine(spec) {
  try {
    return parseCommandLine(process.argv.slice(2), spec);
  } catch (err) {
    return fail(/** @type {Error} */ (err).message + '\nUsage: ' + spec.usage);
  }
}

/**
 * The output folder a tool was given, checked by safeOut; a refusal ends the process with its one-line reason and no
 * stack trace (exit code 1), before anything is written.
 * @param {string} folder the folder as given on the command line, relative to the project or absolute
 * @param {string[]} [extraRoots] further folders the tool may write into
 * @returns {string} the absolute folder; it does not return when the folder is refused
 */
export function outputFolder(folder, extraRoots = []) {
  try {
    return safeOut(folder, extraRoots);
  } catch (err) {
    return fail(/** @type {Error} */ (err).message);
  }
}

/**
 * The debug HTML file of a build folder (tools/build.mjs writes it to DEBUG_PAGE, tools/lib/product.mjs). When the file is
 * not there the process ends with a one-line reason and how to make a build (exit code 1).
 * @param {string} build the build folder as given on the command line, relative to the project or absolute
 * @returns {string} the absolute path of the debug HTML file; it does not return when there is none
 */
export function debugPageOf(build) {
  const html = path.join(path.resolve(ROOT, build), DEBUG_PAGE);
  if (!fs.existsSync(html)) fail('no debug build at ' + html + ' (build one with: npm run build -- --out <folder>)');
  return html;
}
