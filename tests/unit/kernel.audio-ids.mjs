// Helper, not a test file: the sound-effect ids of ARCHITECTURE 3.10, read from the document so that there is
// one list only. Used by tests/unit/kernel.audio.test.mjs and tests/unit/audio.sfx.test.mjs:
//   import { sfxIds } from './kernel.audio-ids.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCUMENT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/ARCHITECTURE.md');

// A row of the sound table: `| Group | \`id id ...\` |`. Spaces around the cells may vary (a Markdown formatter
// pads table cells to line them up), so the pattern allows any run of them. tools/validate-story.mjs uses the same.
const SFX_ROW = /^\|\s*([A-Za-z]+)\s*\|\s*`([a-z0-9_ ]+)`\s*\|\s*$/;

/**
 * Reads the sound-effect table of ARCHITECTURE 3.10.
 * @returns {{ ids: string[], groups: Record<string, string[]> }} every id in table order, and the ids of each group
 *   (UI, Hero, Combat and so on) by the group's name
 * @throws {Error} when the table is not found in the document
 */
export function sfxIds() {
  const text = fs.readFileSync(DOCUMENT, 'utf8');
  const start = text.indexOf('Sound-effect ids.'),
    end = text.indexOf('A stream that needs a sound not listed');
  if (start < 0 || end < start) throw new Error('the sound-effect table of ARCHITECTURE 3.10 was not found');
  /** @type {Record<string, string[]>} */
  const groups = {},
    ids = [];
  for (const line of text.slice(start, end).split('\n')) {
    const match = line.match(SFX_ROW);
    if (!match) continue;
    groups[match[1]] = match[2].split(' ').filter(Boolean);
    for (const id of groups[match[1]]) ids.push(id);
  }
  return { ids, groups };
}
