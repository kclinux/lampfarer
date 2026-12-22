#!/usr/bin/env node
// Checks a release folder against its checksum lists. Usage: node tools/verify-manifest.mjs <folder> [--allow-missing-sound]
// Checks a folder against its release.sha256 and, when present, MANIFEST.sha256. Prints counts
// (expected, found, matching), sound files as their own count. Reads only; changes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { fail } from './lib/util.mjs';
import { readCommandLine } from './lib/cli.mjs';
import { verifyManifest } from './lib/manifest.mjs';

const USAGE = 'node tools/verify-manifest.mjs <folder> [--allow-missing-sound]';
const { values: args, positionals } = readCommandLine({
  usage: USAGE,
  options: { 'allow-missing-sound': { type: 'boolean', default: false } },
  allowPositionals: true,
});
if (positionals.length !== 1) fail('Usage: ' + USAGE);
const folder = path.resolve(positionals[0]);
let bad = false,
  any = false;
for (const name of ['release.sha256', 'MANIFEST.sha256']) {
  const manifestFile = path.join(folder, name);
  if (!fs.existsSync(manifestFile)) continue;
  any = true;
  const result = verifyManifest(folder, manifestFile);
  console.log(
    name +
      ': files expected ' +
      result.files.expected +
      ', found ' +
      result.files.found +
      ', matching ' +
      result.files.matching +
      '; sound expected ' +
      result.sound.expected +
      ', found ' +
      result.sound.found +
      ', matching ' +
      result.sound.matching,
  );
  for (const file of result.missing) console.log('  missing: ' + file);
  for (const file of result.changed) console.log('  CHANGED: ' + file);
  if (result.changed.length) bad = true;
  if (result.files.found !== result.files.expected) bad = true;
  if (result.sound.found !== result.sound.expected && !args['allow-missing-sound']) bad = true;
}
if (!any) fail('No release.sha256 or MANIFEST.sha256 in ' + folder);
console.log(bad ? 'verify-manifest: FAIL' : 'verify-manifest: OK');
process.exit(bad ? 1 : 0);
