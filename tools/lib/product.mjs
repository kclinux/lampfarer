// The game's name for every tool, in one place: the page and guide file names, the page title, the guide's title and
// BUILD.txt's first line. The file stem is package.json's "name", npm's name for the project, which the export reads
// too; the title is written here. The game shows its title from its strings (`ui.title.name`), and a unit test holds
// the two to the same text. Node only; nothing here is bundled into the game.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './util.mjs';

/** The game's title as players see it: plain letters, digits and spaces, so it is safe in HTML text and attributes. */
export const TITLE = 'Lampfarer';
if (!/^[A-Za-z0-9]+(?: [A-Za-z0-9]+)*$/.test(TITLE)) throw new Error('product: the title must be plain words');

/**
 * The file stem: package.json's "name". It must be a name without a scope, in lower-case letters, digits, dots,
 * dashes and underscores (npm's rule), so it is safe in a file name on every system.
 */
export const STEM = String(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).name ?? '');
if (!/^[a-z0-9][a-z0-9._-]*$/.test(STEM)) throw new Error('product: package.json has no plain "name"');

/** The release page, from a build folder (tools/build.mjs writes it). */
export const RELEASE_PAGE = 'release/' + STEM + '.html';
/** The debug page, from a build folder. */
export const DEBUG_PAGE = 'debug/' + STEM + '-debug.html';
/** The player's guide's title, on its cover, its pages and its PDF's footer. */
export const GUIDE_TITLE = TITLE + " Player's Guide";
/** The guide's file name without .html or .pdf (tools/build-guide.mjs writes both under out/guide/). */
export const GUIDE_BASE = TITLE.replace(/ /g, '-') + '-Players-Guide';
