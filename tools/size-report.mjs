#!/usr/bin/env node
// Bytes per source folder in the release bundle, against the size budget. Usage: node tools/size-report.mjs --build <folder>
// Bytes per directory in the release bundle, and the size budget (ARCHITECTURE 6).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, fail } from './lib/util.mjs';
import { readCommandLine } from './lib/cli.mjs';
import { SIZE_BUDGET } from './lib/size-budget.mjs';
import { RELEASE_PAGE, DEBUG_PAGE } from './lib/product.mjs';

const USAGE = 'node tools/size-report.mjs --build <folder>';
const { values: args } = readCommandLine({ usage: USAGE, options: { build: { type: 'string' } } });
if (!args.build) fail('Usage: ' + USAGE);
const base = path.resolve(ROOT, args.build);
const meta = path.join(base, 'release.meta.json');
let bad = false;
if (fs.existsSync(meta)) {
  const metafile = JSON.parse(fs.readFileSync(meta, 'utf8'));
  const out = Object.values(metafile.outputs)[0] || { inputs: {} };
  const byFolder = new Map();
  for (const [input, entry] of Object.entries(out.inputs)) {
    const parts = input.split('/');
    const key = input.startsWith('lf:') ? '(index)' : parts.slice(0, Math.min(parts.length - 1, 3)).join('/');
    byFolder.set(key, (byFolder.get(key) || 0) + entry.bytesInOutput);
  }
  const rows = [...byFolder.entries()].sort((left, right) => right[1] - left[1]);
  for (const [name, bytes] of rows) console.log(String(bytes).padStart(9) + '  ' + name);
}
// Each page with its warning line (0 for none) and its limit, in bytes.
/** @type {Array<[string, number, number]>} */
const PAGES = [
  [RELEASE_PAGE, SIZE_BUDGET.releaseWarn, SIZE_BUDGET.releaseFail],
  [DEBUG_PAGE, 0, SIZE_BUDGET.debugFail],
];
for (const [relativePath, warn, max] of PAGES) {
  const file = path.join(base, relativePath);
  if (!fs.existsSync(file)) {
    console.log(relativePath + ': not built');
    continue;
  }
  const size = fs.statSync(file).size;
  let note = 'ok';
  if (size > max) {
    note = 'OVER the limit of ' + max;
    bad = true;
  } else if (warn && size > warn) note = 'over the warning line of ' + warn;
  console.log(relativePath + ': ' + size + ' bytes, ' + note);
}
process.exit(bad ? 1 : 0);
