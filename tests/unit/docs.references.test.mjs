// References to the design documents in code comments (docs/STANDARDS.md 4, rule 6). Every comment under src/,
// tools/ and tests/ is read: JavaScript through the lexer of tools/lib/lexer.mjs, so a string is never taken for a
// comment, and CSS and HTML by their comment marks. A reference names a document, either by its path
// (`docs/STORY.md`, `docs/guide/guide.md`) or by its name (`ARCHITECTURE`, `LOOK.md`), and may give section numbers
// (`ARCHITECTURE 3.4 and 7.1`, `docs/STORY.md, sections 7 and 8`, `DESIGN 6.3 to 6.5`) or a quoted heading
// (`docs/LOOK.md "The Great Lantern"`). The document must exist, each number must be the number of one of its
// headings, and a quoted heading must be one of its headings, with or without the words in brackets at its end.
// A numbered item inside a section is cited by its section and the item (`LEVELS 12, rule 4`); only the section
// number is checked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, walk, repoPath } from '../../tools/lib/util.mjs';
import { commentsOf } from './docs.lib.mjs';

/** The documents that code cites by name: `STORY 3.4` means docs/STORY.md, section 3.4. */
const NAMES = ['ARCHITECTURE', 'DESIGN', 'LEVELS', 'LOOK', 'PLAYING', 'QUALITY', 'STANDARDS', 'STORY', 'TESTING'];
const DOCUMENT = String.raw`(?:\b(?:\.\.\/)?(docs\/[\w./-]*\w\.md)\b|\b(${NAMES.join('|')})(?:\.md)?\b)`;
/** A section number: not part of a longer word or number (`3.15px`, `6.3.x`). */
const NUMBER = String.raw`\d+(?:\.\d+)*(?!\.?\w)`;
const SEPARATOR = String.raw`(?:\s*,\s*(?:(?:and|or)\s+)?|\s+(?:and|or|to)\s+)`;
const REFERENCE = new RegExp(
  DOCUMENT + String.raw`(?:(?:,?\s+sections?)?\s+(${NUMBER}(?:${SEPARATOR}${NUMBER})*)|,?\s*\(?"([^"]+)")?`,
  'g',
);
const NUMBERS = new RegExp(NUMBER, 'g');

/**
 * The references in one comment.
 * @param {{ line: number, text: string }} comment a comment from commentsOf
 * @returns {{ line: number, document: string, cited: string, section?: string, heading?: string }[]} one entry per
 *   section number or heading given, and one for a document named without either
 */
function referencesIn(comment) {
  const out = [];
  for (const match of comment.text.matchAll(REFERENCE)) {
    const line = comment.line + (comment.text.slice(0, match.index).match(/\n/g) || []).length;
    const document = match[1] || 'docs/' + match[2] + '.md';
    const cited = match[0].replace(/\s+/g, ' ');
    if (match[3]) for (const [section] of match[3].matchAll(NUMBERS)) out.push({ line, document, cited, section });
    else if (match[4]) out.push({ line, document, cited, heading: match[4].replace(/\s+/g, ' ') });
    else out.push({ line, document, cited });
  }
  return out;
}

/**
 * A document's headings, outside code blocks: their numbers and their words.
 * @param {string} text the Markdown text
 * @returns {{ numbers: Set<string>, titles: Set<string> }} the section numbers (`3`, `3.4`) and the heading texts,
 *   without the number, each also without the words in brackets at its end
 */
function headingsOf(text) {
  const numbers = new Set(),
    titles = new Set();
  let fenced = false;
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const heading = fenced ? null : line.match(/^#{1,6}\s+(?:(\d+(?:\.\d+)*)\.?\s+)?(.+?)\s*$/);
    if (!heading) continue;
    if (heading[1]) numbers.add(heading[1]);
    titles.add(heading[2]);
    titles.add(heading[2].replace(/\s*\([^()]*\)$/, ''));
  }
  return { numbers, titles };
}

/**
 * What is wrong with each reference.
 * @param {{ file: string, line: number, document: string, cited: string, section?: string, heading?: string }[]}
 *   references the references, each with the file it was read from
 * @param {(document: string) => string | null} read the text of a document by its path, or null when there is no such
 *   file
 * @returns {string[]} one line per reference that does not resolve
 */
function problems(references, read) {
  const cache = new Map();
  const headings = (/** @type {string} */ document) => {
    if (!cache.has(document)) {
      const text = read(document);
      cache.set(document, text === null ? null : headingsOf(text));
    }
    return cache.get(document);
  };
  const out = [];
  for (const reference of references) {
    const found = headings(reference.document);
    const where = reference.file + ':' + reference.line + ': ' + reference.cited + ' -> ';
    if (!found) out.push(where + reference.document + ' does not exist');
    else if (reference.section && !found.numbers.has(reference.section)) {
      out.push(where + reference.document + ' has no section ' + reference.section);
    } else if (reference.heading && !found.titles.has(reference.heading)) {
      out.push(where + reference.document + ' has no heading "' + reference.heading + '"');
    }
  }
  return out;
}

/**
 * A document's text.
 * @param {string} document its path from the project folder
 * @returns {string | null} the text, or null when there is no such file
 */
function readDocument(document) {
  const file = path.join(ROOT, document);
  return fs.existsSync(file) && fs.statSync(file).isFile() ? fs.readFileSync(file, 'utf8') : null;
}

/**
 * Every reference in the comments of src/, tools/ and tests/, each with its file.
 * @returns {({ file: string } & ReturnType<typeof referencesIn>[number])[]} the references, file by file
 */
function treeReferences() {
  const references = [];
  for (const dir of ['src', 'tools', 'tests']) {
    for (const absolutePath of walk(path.join(ROOT, dir))) {
      const file = repoPath(absolutePath);
      if (!/\.(m?js|css|html)$/.test(file)) continue;
      for (const comment of commentsOf(file, fs.readFileSync(absolutePath, 'utf8'))) {
        for (const reference of referencesIn(comment)) references.push({ file, ...reference });
      }
    }
  }
  return references;
}

test('the reader finds references in comments only, in each of their forms, across line breaks', () => {
  const src = [
    '// The loop (ARCHITECTURE 2.1 and 2.2; see also',
    '// DESIGN 6.3 to 6.5, docs/STORY.md, sections 7 and 8).',
    "const s = 'ARCHITECTURE 99.9'; // a string is no comment: LEVELS 12, rule 4",
    '/**',
    ' * Painted as docs/LOOK.md ("Paint style") says, and LOOK.md "Flame and',
    ' * ember". STORY 3.6, 4, 11.6. TESTING 2.',
    ' */',
    'const t = `STANDARDS 99`; /* QUALITY section 3, item 2 */',
  ].join('\n');
  const got = commentsOf('src/a.js', src)
    .flatMap(referencesIn)
    .map(
      (reference) =>
        reference.line +
        ' ' +
        reference.document +
        (reference.section ? ' ' + reference.section : '') +
        (reference.heading ? ' "' + reference.heading + '"' : ''),
    );
  assert.deepEqual(got, [
    '1 docs/ARCHITECTURE.md 2.1',
    '1 docs/ARCHITECTURE.md 2.2',
    '2 docs/DESIGN.md 6.3',
    '2 docs/DESIGN.md 6.5',
    '2 docs/STORY.md 7',
    '2 docs/STORY.md 8',
    '3 docs/LEVELS.md 12',
    '5 docs/LOOK.md "Paint style"',
    '5 docs/LOOK.md "Flame and ember"',
    '6 docs/STORY.md 3.6',
    '6 docs/STORY.md 4',
    '6 docs/STORY.md 11.6',
    '6 docs/TESTING.md 2',
    '8 docs/QUALITY.md 3',
  ]);
  assert.deepEqual(
    commentsOf('tools/a.html', '<p>ARCHITECTURE 9.9</p>\n<!-- DESIGN 2 -->')
      .flatMap(referencesIn)
      .map((reference) => reference.line),
    [2],
  );
});

test('a reference fails when its document, section number or heading does not exist', () => {
  /** @type {Record<string, string>} */
  const docs = {
    'docs/A.md': '# A\n\n## 1. One\n\n### 1.2 One, two\n\n```sh\n# 9. not a heading\n```\n',
    'docs/LOOK.md': '# Look\n\n## Paint style (the note in paint.js)\n',
  };
  const references = [
    { line: 1, document: 'docs/A.md', cited: 'A 1', section: '1' },
    { line: 2, document: 'docs/A.md', cited: 'A 1.2', section: '1.2' },
    { line: 3, document: 'docs/LOOK.md', cited: 'LOOK "Paint style"', heading: 'Paint style' },
    { line: 4, document: 'docs/LOOK.md', cited: 'LOOK', heading: 'Paint style (the note in paint.js)' },
    { line: 5, document: 'docs/A.md', cited: 'A 9', section: '9' },
    { line: 6, document: 'docs/A.md', cited: 'A 1.3', section: '1.3' },
    { line: 7, document: 'docs/LOOK.md', cited: 'LOOK 1', section: '1' },
    { line: 8, document: 'docs/LOOK.md', cited: 'LOOK "Paint"', heading: 'Paint' },
    { line: 9, document: 'docs/B.md', cited: 'docs/B.md' },
  ].map((reference) => ({ file: 'src/x.js', ...reference }));
  assert.deepEqual(
    problems(references, (document) => docs[document] ?? null),
    [
      'src/x.js:5: A 9 -> docs/A.md has no section 9',
      'src/x.js:6: A 1.3 -> docs/A.md has no section 1.3',
      'src/x.js:7: LOOK 1 -> docs/LOOK.md has no section 1',
      'src/x.js:8: LOOK "Paint" -> docs/LOOK.md has no heading "Paint"',
      'src/x.js:9: docs/B.md -> docs/B.md does not exist',
    ],
  );
});

test('every reference to a document in a comment under src/, tools/ and tests/ resolves', () => {
  const references = treeReferences();
  const cited = references.filter((reference) => reference.section || reference.heading).length;
  assert.ok(cited > 500, 'only ' + cited + ' section and heading references were found; is the reader broken?');
  const bad = problems(references, readDocument);
  assert.deepEqual(bad, [], bad.length + ' reference(s) do not resolve:\n' + bad.join('\n'));
});
