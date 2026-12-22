#!/usr/bin/env node
// Writes silent stand-in MP3s for tests and local builds. Usage: node tools/make-silent-mp3.mjs --out <folder under out/ or the test folder> --ids a,b,c
import fs from 'node:fs';
import path from 'node:path';
import { fail } from './lib/util.mjs';
import { readCommandLine, outputFolder } from './lib/cli.mjs';
import { silentMp3 } from './lib/mp3.mjs';

const USAGE = 'node tools/make-silent-mp3.mjs --out <folder> --ids a,b,c';
const { values: args } = readCommandLine({
  usage: USAGE,
  options: { out: { type: 'string' }, ids: { type: 'string' } },
});
if (!args.out || !args.ids) fail('Usage: ' + USAGE);
const out = outputFolder(args.out);
fs.mkdirSync(out, { recursive: true });
let count = 0;
for (const id of args.ids.split(',')) {
  if (!/^[a-z0-9_]{1,40}$/.test(id)) fail('Bad id: ' + id);
  fs.writeFileSync(path.join(out, id + '.mp3'), silentMp3());
  count++;
}
console.log('wrote ' + count + ' silent MP3 file(s)');
