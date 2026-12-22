#!/usr/bin/env node
// The build (ARCHITECTURE 6): one release and one debug HTML file, each a single page with the game inlined and
// a content policy hashed over its exact script and style. One build per process.
// Usage: node tools/build.mjs [--out dist] [--only debug|release] [--content kernel,gameplay] [--no-music] [--assets <folder>] [--quiet]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { ROOT, safeOut, sha256, sha256hex, walk, posix, readJson, fail } from './lib/util.mjs';
import { checkPinnedSounds } from './lib/manifest.mjs';
import { listContent, parseSets, voiceIds } from './lib/content-list.mjs';
import { preflight } from './lib/preflight.mjs';
import { contentPlugin } from './content-plugin.mjs';
import { checkMp3, MUSIC_MAX, VOICE_MAX } from './lib/mp3.mjs';
import { SIZE_BUDGET } from './lib/size-budget.mjs';
import { readCommandLine } from './lib/cli.mjs';
import { TITLE, RELEASE_PAGE, DEBUG_PAGE } from './lib/product.mjs';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

/**
 * The page's content security policy: nothing may load or run but the one script and the one style sheet whose
 * hashes it names, images from data: URLs, and the music and narration files beside the page.
 * @param {string} scriptHash the base64 SHA-256 of the script text
 * @param {string} styleHash the base64 SHA-256 of the style text
 * @returns {string} the policy, for the page's meta tag
 */
export function policy(scriptHash, styleHash) {
  return (
    "default-src 'none'; script-src 'sha256-" +
    scriptHash +
    "'; style-src 'sha256-" +
    styleHash +
    "'; " +
    "img-src data:; media-src 'self'; connect-src 'none'; font-src 'none'; object-src 'none'; " +
    "worker-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'"
  );
}

/**
 * The text between the first `open` and the `close` after it.
 * @param {string} text the text searched
 * @param {string} open the opening mark
 * @param {string} close the closing mark
 * @returns {string | null} the text between the marks, or null when either is missing
 */
function between(text, open, close) {
  const openAt = text.indexOf(open),
    closeAt = text.indexOf(close, openAt + open.length);
  if (openAt < 0 || closeAt < 0) return null;
  return text.slice(openAt + open.length, closeAt);
}

/**
 * Makes the HTML text for one bundle (ARCHITECTURE 6, build steps 2 and 3).
 * @param {string} template the page frame (tools/template.html) with %%CSP%%, %%STYLE%% and %%SCRIPT%% once each,
 *   and %%TITLE%% wherever the page names the game (tools/lib/product.mjs gives the name)
 * @param {string} style the style sheet text
 * @param {string} script the bundled game
 * @returns {{ html: string, csp: string }} the page and its policy
 * @throws {Error} with a plain message when a placeholder is missing or repeated, or the script or style text
 *   could close or open a tag
 */
export function makeHtml(template, style, script) {
  for (const placeholder of ['%%CSP%%', '%%STYLE%%', '%%SCRIPT%%']) {
    if (template.split(placeholder).length !== 2) {
      throw new Error('template must hold ' + placeholder + ' exactly once');
    }
  }
  let scriptText = script
    .split('</script')
    .join('<\\/script')
    .split('</SCRIPT')
    .join('<\\/SCRIPT')
    .split('<!--')
    .join('<\\!--');
  if (/<\/script/i.test(scriptText) || /<!--/.test(scriptText) || /<script/i.test(scriptText)) {
    throw new Error('the bundle text holds a script tag or an HTML comment opener');
  }
  if (/<\/style/i.test(style)) throw new Error('the style text holds a closing style tag');
  scriptText = scriptText.replace(/\r\n?/g, '\n');
  const css = style.replace(/\r\n?/g, '\n');
  const scriptHash = sha256(Buffer.from(scriptText, 'utf8')).toString('base64');
  const styleHash = sha256(Buffer.from(css, 'utf8')).toString('base64');
  const csp = policy(scriptHash, styleHash);
  // The template is formatted, so a placeholder sits on its own indented line. The style and script elements are
  // rebuilt around the text with nothing else inside: the policy hashes are taken over exactly what is between the
  // tags. A function as the replacement keeps `$` in the bundle literal.
  const STYLE_ELEMENT = /<style>\s*%%STYLE%%\s*<\/style>/,
    SCRIPT_ELEMENT = /<script>\s*%%SCRIPT%%\s*<\/script>/;
  const text = template.replace(/\r\n?/g, '\n').split('%%TITLE%%').join(TITLE);
  if (!STYLE_ELEMENT.test(text) || !SCRIPT_ELEMENT.test(text)) {
    throw new Error('template must hold <style>%%STYLE%%</style> and <script>%%SCRIPT%%</script>');
  }
  const html = text
    .replace('%%CSP%%', () => csp)
    .replace(STYLE_ELEMENT, () => '<style>' + css + '</style>')
    .replace(SCRIPT_ELEMENT, () => '<script>' + scriptText + '</script>');
  return { html, csp };
}

/**
 * Checks the bytes of a finished page against the rules of build steps 2 and 3: ASCII only, one script and one
 * style, a policy that matches their exact bytes, the charset tag first, and no inline handler, style attribute or
 * outside reference in the markup.
 * @param {Buffer} buf the file's bytes
 * @returns {string[]} the problems; empty when the page is fine
 */
export function checkHtml(buf) {
  const problems = [];
  for (let i = 0; i < buf.length; i++) {
    const byte = buf[i];
    if (!(byte === 9 || byte === 10 || (byte >= 0x20 && byte <= 0x7e))) {
      problems.push(
        'byte 0x' + byte.toString(16) + ' at offset ' + i + ' (only tab, LF and printable ASCII are allowed)',
      );
      break;
    }
  }
  const text = buf.toString('latin1');
  /**
   * How often a pattern matches the page.
   * @param {RegExp} pattern a global pattern
   * @returns {number} the number of matches
   */
  const count = (pattern) => (text.match(pattern) || []).length;
  if (count(/<script/gi) !== 1) problems.push('expected exactly one <script');
  if (count(/<style/gi) !== 1) problems.push('expected exactly one <style');
  if (count(/http-equiv="Content-Security-Policy"/g) !== 1) problems.push('expected exactly one policy meta tag');
  const script = between(text, '<script>', '</script>');
  const style = between(text, '<style>', '</style>');
  if (script === null || style === null) {
    problems.push('script or style element not found');
    return problems;
  }
  const match = text.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/);
  const csp = match ? match[1] : '';
  const want = policy(
    sha256(Buffer.from(script, 'latin1')).toString('base64'),
    sha256(Buffer.from(style, 'latin1')).toString('base64'),
  );
  if (csp !== want) problems.push('the policy tag does not match the script and style bytes in the file');
  const head = text.slice(0, text.indexOf('<style>'));
  // Any case of the doctype, any spacing, and void tags with or without the closing slash, as a formatter writes them.
  // One comment of plain text may stand between the doctype and the html tag: the copyright notice of the template.
  if (
    !/^<!doctype html>\s*(?:<!--(?:(?!--)[ -~])*-->\s*)?<html lang="en">\s*<head>\s*<meta charset="utf-8"\s*\/?>\s*<meta http-equiv="Content-Security-Policy"/i.test(
      head,
    )
  ) {
    problems.push('head must start with the charset tag, then the policy tag');
  }
  const markup = text
    .split('<style>' + style + '</style>')
    .join('<style></style>')
    .split('<script>' + script + '</script>')
    .join('<script></script>');
  if (/[\s"']on[a-z]+\s*=/i.test(markup)) problems.push('markup holds an on* attribute');
  if (/\b(style|src|srcdoc)\s*=/i.test(markup)) problems.push('markup holds a style=, src= or srcdoc= attribute');
  const hrefs = markup.match(/href\s*=\s*"[^"]*"/gi) || [];
  if (hrefs.length !== 1 || !/^href="data:image\//.test(hrefs[0])) {
    problems.push('markup must hold exactly one href, the data:image favicon');
  }
  return problems;
}

/**
 * Bundles the game with the chosen content files.
 * @param {boolean} debug true for the debug bundle, false for the release one
 * @param {ReturnType<typeof listContent>} files the content files, as listContent gives them
 * @param {string} version the version from package.json
 * @returns {Promise<{ code: string, meta: import('esbuild').Metafile }>} the bundle's code and esbuild's metafile
 * @throws {Error} when esbuild fails or warns
 */
async function bundle(debug, files, version) {
  const result = await esbuild.build({
    absWorkingDir: ROOT,
    entryPoints: ['src/main.js'],
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2020',
    legalComments: 'none',
    minify: !debug,
    metafile: true,
    logLevel: 'silent',
    define: { DEBUG: debug ? 'true' : 'false', BUILD: JSON.stringify(version + (debug ? '-debug' : '')) },
    plugins: [contentPlugin({ files, debug })],
  });
  if (result.warnings.length) {
    const lines = result.warnings.map(
      (warning) => (warning.location ? warning.location.file + ':' + warning.location.line + ': ' : '') + warning.text,
    );
    throw new Error('esbuild warnings:\n  ' + lines.join('\n  '));
  }
  // With esbuild's default charset every string, template, regex and name is escaped to ASCII, so a
  // non-ASCII character left in the output can only sit in a comment that esbuild kept (it keeps some
  // in the unminified debug bundle). Those are replaced, so a source file may use any character in a comment.
  const code = result.outputFiles[0].text.replace(/[\u0080-\uffff]/g, '?');
  return { code, meta: result.metafile };
}

/**
 * The release bundle's inputs that should not be in it: anything outside src/, debug files and zz_ fixtures.
 * @param {{ inputs: Record<string, unknown> }} meta esbuild's metafile for the release bundle
 * @returns {string[]} the paths that should not be there
 */
export function checkReleaseInputs(meta) {
  const bad = [];
  for (const input of Object.keys(meta.inputs)) {
    if (input.startsWith('lf:')) continue;
    const posixPath = posix(input);
    if (
      !posixPath.startsWith('src/') ||
      posixPath.includes('..') ||
      posixPath.endsWith('debug.js') ||
      posixPath.includes('/zz_')
    ) {
      bad.push(posixPath);
    }
  }
  return bad;
}

/**
 * What each build target writes in the output folder: the folder of its page and sound files, and the files beside
 * it. A build clears exactly these before it writes, so nothing an earlier build left there can reach release.sha256
 * or BUILD.txt; anything else in the output folder is not the build's and is left alone.
 */
export const OWN_OUTPUT = Object.freeze({
  debug: Object.freeze(['debug', 'debug.meta.json']),
  release: Object.freeze(['release', 'release.meta.json', 'release.sha256', 'BUILD.txt']),
});

/**
 * Clears the build's own output for some targets (OWN_OUTPUT) from an output folder that safeOut allows. Files and
 * links are unlinked one by one (a link itself, never what it points at), then each emptied folder is removed with
 * rmdir, which fails on a folder that is not empty. Nothing outside those entries is touched.
 * @param {string} out the output folder, absolute or relative to the root
 * @param {ReadonlyArray<'debug' | 'release'>} targets the targets about to be built
 * @throws {Error} when the folder is outside the allowed roots (safeOut), or an entry cannot be removed
 */
export function clearOwnOutput(out, targets) {
  const folder = safeOut(out);
  for (const target of targets) for (const name of OWN_OUTPUT[target]) clearEntry(path.join(folder, name));
}

/**
 * Removes one entry of the build's output: a file or link is unlinked; a folder has its entries removed the same way,
 * then is removed itself. An entry that does not exist is fine.
 * @param {string} entry the entry's absolute path
 * @throws {Error} when it exists and cannot be removed
 */
function clearEntry(entry) {
  /** @type {fs.Stats} */
  let stats;
  try {
    stats = fs.lstatSync(entry);
  } catch (error) {
    if (/** @type {{ code?: string }} */ (error).code === 'ENOENT') return;
    throw error;
  }
  if (!stats.isDirectory()) {
    fs.unlinkSync(entry);
    return;
  }
  for (const child of fs.readdirSync(entry)) clearEntry(path.join(entry, child));
  fs.rmdirSync(entry);
}

async function main() {
  const { values: args } = readCommandLine({
    usage:
      'node tools/build.mjs [--out dist] [--only debug|release] [--content kernel,gameplay] [--no-music] [--assets <folder>] [--quiet]',
    options: {
      out: { type: 'string', default: 'dist' },
      only: { type: 'string' },
      content: { type: 'string' },
      'no-music': { type: 'boolean', default: false },
      assets: { type: 'string' },
      quiet: { type: 'boolean', default: false },
    },
  });
  const quiet = args.quiet;
  /** @param {string} message a line printed unless --quiet */
  const say = (message) => {
    if (!quiet) console.log(message);
  };
  const out = safeOut(args.out);
  const only = args.only ?? null;
  if (only && only !== 'debug' && only !== 'release') fail('--only takes debug or release');
  let sets;
  try {
    sets = parseSets(args.content);
  } catch (error) {
    fail(/** @type {Error} */ (error).message);
  }
  const version = String(/** @type {{ version?: unknown }} */ (readJson(path.join(ROOT, 'package.json'))).version);
  if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) fail('package.json version must be digits and dots, e.g. 1.0.0');
  // The output is a function of the inputs only: what an earlier build wrote for these targets goes first.
  clearOwnOutput(out, only === 'debug' ? ['debug'] : only === 'release' ? ['release'] : ['debug', 'release']);

  /** @type {string[]} */
  const skipped = [];
  const filesDebug = listContent({
    sets,
    debug: true,
    skipped,
    report: (line) => console.error('CONTENT ERROR ' + line),
  });
  const filesRelease = listContent({ sets, debug: false, report() {} });
  if (skipped.length) process.exit(1); // a chosen content file was left out for its name: never build without it
  const preflightResult = await preflight(filesDebug);
  if (!preflightResult.ok) {
    for (const error of preflightResult.errors) console.error('CONTENT ERROR ' + error.file + ': ' + error.message);
    process.exit(1);
  }

  const constants = await import(pathToFileURL(path.join(ROOT, 'src/core/const.js')).href);
  const registry = await import(pathToFileURL(path.join(ROOT, 'src/core/registry.js')).href);
  // The narration ids: a take must be one of the game's (src/story/voice.js) in any build, and is copied only when
  // the chosen content registers it, so a partial build without the story leaves the takes out instead of failing.
  // The chosen ids are read before voiceIds() loads the story's list into the same registry.
  const playedVoiceIds = registry.Registry.ids('voice');
  const allVoiceIds = await voiceIds();

  const template = fs.readFileSync(path.join(ROOT, 'tools/template.html'), 'utf8');
  const style = fs.readFileSync(path.join(ROOT, 'tools/style.css'), 'utf8').trim();
  const targets = [];
  if (only !== 'release') {
    targets.push({ name: 'debug', debug: true, files: filesDebug, file: DEBUG_PAGE });
  }
  if (only !== 'debug') {
    targets.push({ name: 'release', debug: false, files: filesRelease, file: RELEASE_PAGE });
  }

  // Sound files (step 5). --assets <folder under out/ or the test folder> reads them from there instead of assets/
  // (the gate uses it to prove the HTML does not change with the tracks that are present).
  const assetsRoot = args.assets ? safeOut(args.assets) : path.join(ROOT, 'assets');
  /** @type {{ absolutePath: string, subfolder: string, name: string, id: string }[]} the sound files to copy */
  const sounds = [];
  /** @type {string[]} the takes of narration ids that the chosen content does not register */
  const voiceLeftOut = [];
  for (const [dir, ids, cap, subfolder] of [
    ['assets/music', constants.TRACK_IDS, MUSIC_MAX, 'music'],
    ['assets/voice', allVoiceIds, VOICE_MAX, 'voice'],
  ]) {
    if (subfolder === 'music' && args['no-music']) continue; // --no-music leaves out the music only, never the voice
    const folder = path.join(assetsRoot, dir.slice(7));
    if (!fs.existsSync(folder)) continue;
    for (const name of fs.readdirSync(folder).sort()) {
      if (!name.endsWith('.mp3')) continue;
      const id = name.slice(0, -4),
        absolutePath = path.join(folder, name);
      if (!ids.includes(id)) {
        fail('BUILD ERROR ' + dir + '/' + name + ': "' + id + '" is not a listed ' + subfolder + ' id');
      }
      const why = checkMp3(absolutePath, cap);
      if (why) fail('BUILD ERROR ' + dir + '/' + name + ': ' + why);
      if (subfolder === 'voice' && !playedVoiceIds.includes(id)) voiceLeftOut.push(id);
      else sounds.push({ absolutePath, subfolder, name, id });
    }
  }
  // A sound folder with a manifest pins its takes (assets/music/MANIFEST.sha256, assets/voice/MANIFEST.sha256). The
  // release refuses anything else; a plain build says so and goes on: a take that differs from the pin or is not in
  // it, and a set with some pinned takes missing. A folder with none of its takes, as in a fresh checkout, is quiet.
  for (const subfolder of args['no-music'] ? ['voice'] : ['music', 'voice']) {
    const manifest = path.join(assetsRoot, subfolder, 'MANIFEST.sha256');
    if (!fs.existsSync(manifest)) continue;
    const pinned = checkPinnedSounds(path.join(assetsRoot, subfolder), manifest);
    const missing = pinned.problems.filter((problem) => problem.endsWith(' is missing'));
    for (const problem of pinned.problems) {
      if (missing.length === pinned.count && missing.includes(problem)) continue;
      console.warn('WARNING assets/' + subfolder + '/MANIFEST.sha256: ' + problem);
    }
  }

  for (const target of targets) {
    let bundled;
    try {
      bundled = await bundle(target.debug, target.files, version);
    } catch (error) {
      const errors = /** @type {Partial<import('esbuild').BuildFailure>} */ (error).errors || [];
      if (errors.length) {
        for (const message of errors) {
          console.error(
            'BUILD ERROR ' +
              (message.location ? message.location.file + ':' + message.location.line + ': ' : '') +
              message.text,
          );
        }
      } else console.error('BUILD ERROR ' + /** @type {Error} */ (error).message);
      process.exit(1);
    }
    if (!target.debug) {
      const bad = checkReleaseInputs(bundled.meta);
      if (bad.length) fail('BUILD ERROR the release bundle includes debug-only or outside files: ' + bad.join(', '));
      for (const word of ['__LF', 'defineDebug', 'zz_']) {
        if (bundled.code.includes(word)) fail('BUILD ERROR the release bundle contains "' + word + '"');
      }
    }
    let made;
    try {
      made = makeHtml(template, style, bundled.code);
    } catch (error) {
      fail('BUILD ERROR ' + target.name + ': ' + /** @type {Error} */ (error).message);
    }
    const absolutePath = path.join(out, target.file);
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, made.html, 'latin1');
    const back = fs.readFileSync(absolutePath);
    const problems = checkHtml(back);
    if (problems.length) fail('BUILD ERROR ' + target.file + ': ' + problems.join('; '));
    if (target.debug && back.length > SIZE_BUDGET.debugFail) {
      fail('BUILD ERROR the debug HTML is ' + back.length + ' bytes, over ' + SIZE_BUDGET.debugFail);
    }
    if (!target.debug && back.length > SIZE_BUDGET.releaseFail) {
      fail('BUILD ERROR the release HTML is ' + back.length + ' bytes, over ' + SIZE_BUDGET.releaseFail);
    }
    if (!target.debug && back.length > SIZE_BUDGET.releaseWarn) {
      console.warn(
        'WARNING the release HTML is ' + back.length + ' bytes, over the warning line of ' + SIZE_BUDGET.releaseWarn,
      );
    }
    fs.writeFileSync(path.join(out, target.name + '.meta.json'), JSON.stringify(bundled.meta));
    for (const sound of sounds) {
      const destination = path.join(out, target.name, sound.subfolder, sound.name);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(sound.absolutePath, destination);
    }
    say(
      target.name +
        ': ' +
        target.files.length +
        ' content file(s), ' +
        back.length +
        ' bytes -> ' +
        posix(path.relative(ROOT, absolutePath)),
    );
  }

  if (only !== 'debug') {
    const releaseFolder = path.join(out, 'release');
    const lines = [],
      info = [];
    for (const file of walk(releaseFolder)) {
      const buf = fs.readFileSync(file),
        hash = sha256hex(buf),
        releasePath = 'release/' + posix(path.relative(releaseFolder, file));
      lines.push(hash + '  ' + releasePath);
      info.push(releasePath + '  ' + buf.length + ' bytes  sha256 ' + hash);
    }
    fs.writeFileSync(path.join(out, 'release.sha256'), lines.join('\n') + '\n');
    /**
     * The ids of the sound files this build copied from one folder, for BUILD.txt.
     * @param {string} subfolder 'music' or 'voice'
     * @returns {string} the ids, or 'none'
     */
    const copied = (subfolder) =>
      sounds
        .filter((sound) => sound.subfolder === subfolder)
        .map((sound) => sound.id)
        .join(', ') || 'none';
    const notes = [
      TITLE + ' ' + version,
      'node ' + process.version.replace(/^v/, ''),
      'esbuild ' + esbuild.version,
      'content sets: ' + [...sets].sort().join(', '),
      'content files (release): ' + filesRelease.length,
      'music: ' + copied('music'),
      'voice: ' + copied('voice'),
    ];
    if (args['no-music']) notes.push('built with --no-music: the music files were left out on purpose');
    if (voiceLeftOut.length) {
      notes.push(
        'voice left out: ' + voiceLeftOut.length + ' take(s) whose ids the chosen content sets do not register',
      );
    }
    notes.push('', ...info);
    fs.writeFileSync(path.join(out, 'BUILD.txt'), notes.join('\n') + '\n');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(ROOT, 'tools/build.mjs')) {
  main().catch((error) => {
    console.error('BUILD ERROR ' + ((error && error.message) || error));
    process.exit(1);
  });
}
