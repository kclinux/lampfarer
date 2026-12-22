#!/usr/bin/env node
// The gate's `package` stage (ARCHITECTURE 6): what a release folder may hold. Usage: node tools/check-package.mjs --build <folder>
// <folder>/release/ may hold only the game page (RELEASE_PAGE, tools/lib/product.mjs), music/<trackId>.mp3 and
// voice/<voiceId>.mp3.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, posix, fail } from './lib/util.mjs';
import { readCommandLine } from './lib/cli.mjs';
import { verifyManifest, readManifest } from './lib/manifest.mjs';
import { RELEASE_PAGE } from './lib/product.mjs';
import './lib/test-globals.mjs';

const USAGE = 'node tools/check-package.mjs --build <folder>';
// The game page's name inside release/.
const PAGE = path.posix.basename(RELEASE_PAGE);
const { values: args } = readCommandLine({ usage: USAGE, options: { build: { type: 'string' } } });
if (!args.build) fail('Usage: ' + USAGE);
const base = path.resolve(ROOT, args.build),
  releaseFolder = path.join(base, 'release');
const constants = await import(pathToFileURL(path.join(ROOT, 'src/core/const.js')).href);
/** @type {string[]} */
const problems = [];
/** @type {string[]} the files found, relative to release/ */
const seen = [];
/**
 * Walks the release folder: notes each file, and each thing that may not be there.
 * @param {string} dir the folder walked
 * @param {string} relativePath its path from release/ ('' for release/ itself)
 * @returns {void}
 */
function walkRelease(dir, relativePath) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const entryRelativePath = relativePath ? relativePath + '/' + entry.name : entry.name;
    if (entry.isSymbolicLink()) {
      problems.push('symbolic link: ' + entryRelativePath);
      continue;
    }
    if (entry.isDirectory()) {
      if (relativePath === '' && (entry.name === 'music' || entry.name === 'voice')) {
        walkRelease(path.join(dir, entry.name), entryRelativePath);
      } else problems.push('unexpected folder: ' + entryRelativePath);
      continue;
    }
    if (!entry.isFile()) {
      problems.push('not a regular file: ' + entryRelativePath);
      continue;
    }
    seen.push(entryRelativePath);
    if (entryRelativePath === PAGE) continue;
    const match = entryRelativePath.match(/^(music|voice)\/([a-z0-9_]{1,40})\.mp3$/);
    if (!match) {
      problems.push('unexpected file: ' + entryRelativePath);
      continue;
    }
    if (match[1] === 'music' && !constants.TRACK_IDS.includes(match[2])) {
      problems.push('music file with an unlisted id: ' + entryRelativePath);
    }
    // voice ids are checked by the build (it copies only registered ids); here the name shape is checked
  }
}
if (!fs.existsSync(releaseFolder)) {
  fail('check-package: ' + posix(path.relative(ROOT, releaseFolder)) + ' does not exist');
}
walkRelease(releaseFolder, '');
if (!seen.includes(PAGE)) problems.push(PAGE + ' is missing');
const hashListFile = path.join(base, 'release.sha256');
if (!fs.existsSync(hashListFile)) problems.push('release.sha256 is missing');
else {
  const result = verifyManifest(base, hashListFile);
  for (const file of result.missing) problems.push('listed in release.sha256 but missing: ' + file);
  for (const file of result.changed) problems.push('does not match release.sha256: ' + file);
  const listed = new Set(readManifest(hashListFile).map((entry) => entry.relativePath));
  for (const file of seen) {
    if (!listed.has('release/' + file)) problems.push('not listed in release.sha256: release/' + file);
  }
}
for (const problem of problems) console.error('package: ' + problem);
console.log('check-package: ' + seen.length + ' file(s) under release/, ' + problems.length + ' problem(s)');
process.exit(problems.length ? 1 : 0);
