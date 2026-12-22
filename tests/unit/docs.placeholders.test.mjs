// No placeholder text in what ships (docs/STANDARDS.md 4, rule 7). A shipped Markdown document, and a comment in
// shipped code, holds no `TODO`, `FIXME` or `XXX` marker, no `lorem ipsum` filler and no `[NEED: ...]` gap. The
// documents are the root README.md and CHANGELOG.md and every Markdown file under docs/, src/, tools/, tests/ and
// types/; the code is every JavaScript, TypeScript, CSS and HTML file under those four code folders. Code is left
// out, so a document can name the markers, as the rule itself does, and the guide builder can describe its own
// `[NEED: ...]` notation: fenced code blocks and code spans in Markdown, code spans in comments, and everything in
// code files that is not a comment. One code span in a document still counts: a span that holds a whole gap with
// words of its own, such as a table cell written as `[NEED: the run time]`, is a gap, not the notation's name. An
// HTML comment in a document is read, because it ships with the file.
// ESLint's no-warning-comments rule refuses a JavaScript comment that starts with one of the three words; this test
// also reads documents, CSS and HTML, finds a marker anywhere in a comment, and knows `[NEED` and `lorem`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, walk, repoPath } from '../../tools/lib/util.mjs';
import { commentsOf } from './docs.lib.mjs';

/** The markers, each with the name a failure gives it. Upper case only for the three words, as they are written. */
const MARKERS = [
  { name: '[NEED', pattern: /\[NEED\b/g },
  { name: 'TODO', pattern: /\bTODO\b/g },
  { name: 'FIXME', pattern: /\bFIXME\b/g },
  { name: 'XXX', pattern: /\bXXX\b/g },
  { name: 'lorem', pattern: /\blorem\b/gi },
];

/** The folders whose files ship and are read, and the root documents that ship beside them. */
const FOLDERS = ['docs', 'src', 'tools', 'tests', 'types'];
const ROOT_DOCS = ['README.md', 'CHANGELOG.md'];
const CODE = /\.(m?js|ts|css|html)$/;
/** A code span holding one whole gap with words of its own, not the notation's name `[NEED: ...]`. */
const GAP_SPAN = /^(`+)\s*\[NEED:(?!\s*\.\.\.\s*\])[^\]`]*\]\s*\1$/;

/**
 * A text with its code spans blanked: each character of a span, backticks included, becomes a space, so the
 * columns and line breaks of the rest stay where they were. A span opens with a run of backticks and closes with
 * a run of the same length, as CommonMark has it, and does not reach past a blank line, where a paragraph ends.
 * @param {string} text Markdown text, or the text of a comment
 * @param {(span: string) => boolean} [keep] which spans to leave as they are; by default, none
 * @returns {string} the same text without what its code spans hold
 */
function blankCodeSpans(text, keep = () => false) {
  return text.replace(/(`+)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\1(?!`)/g, (span) =>
    keep(span) ? span : span.replace(/[^\n]/g, ' '),
  );
}

/**
 * The prose of a Markdown document: its lines, with the lines of fenced code blocks emptied and code spans blanked,
 * except a span that holds a whole gap.
 * A fence opens with three or more backticks or tildes and closes with at least as many of the same mark, alone on
 * its line. Any indent is taken, so a fence inside a list item is found too.
 * @param {string} text the document
 * @returns {string} the text to search, with the same number of lines
 */
function proseOf(text) {
  /** @type {string | null} the open fence's marks, inside a fenced block */
  let fence = null;
  const lines = text.split('\n').map((line) => {
    const match = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      if (match && match[1][0] === fence[0] && match[1].length >= fence.length && !line.slice(match[0].length).trim()) {
        fence = null;
      }
      return '';
    }
    if (match) {
      fence = match[1];
      return '';
    }
    return line;
  });
  return blankCodeSpans(lines.join('\n'), (span) => GAP_SPAN.test(span));
}

/**
 * Every marker in a text, with its line.
 * @param {string} text the text to search, code already removed
 * @param {number} first the line the text starts on
 * @returns {{ line: number, marker: string }[]} one entry per marker found, in order of line
 */
function markersIn(text, first) {
  const out = [];
  for (const { name, pattern } of MARKERS) {
    for (const match of text.matchAll(pattern)) {
      out.push({ line: first + (text.slice(0, match.index).match(/\n/g) || []).length, marker: name });
    }
  }
  return out.sort((left, right) => left.line - right.line);
}

/**
 * The markers in one shipped file.
 * @param {string} relativePath the file's path from the project folder
 * @param {string} src the file's text
 * @returns {{ line: number, marker: string }[]} the markers found; none for a file that is neither Markdown nor code
 */
function markersInFile(relativePath, src) {
  if (relativePath.endsWith('.md')) return markersIn(proseOf(src), 1);
  if (!CODE.test(relativePath)) return [];
  return commentsOf(relativePath, src).flatMap((comment) => markersIn(blankCodeSpans(comment.text), comment.line));
}

/**
 * The shipped files this test reads: the root documents that exist, then the folders' Markdown and code files.
 * @returns {string[]} their paths from the repository root
 */
function shippedFiles() {
  const files = ROOT_DOCS.filter((file) => fs.existsSync(path.join(ROOT, file)));
  for (const dir of FOLDERS) {
    for (const absolutePath of walk(path.join(ROOT, dir), { missingOk: true })) {
      const relativePath = repoPath(absolutePath);
      if (relativePath.endsWith('.md') || CODE.test(relativePath)) files.push(relativePath);
    }
  }
  return files;
}

test('code blocks and code spans are left out of a document, and an HTML comment is read', () => {
  const markdown = [
    '# Title',
    'Prose with a TODO, and `TODO` in a span, ``a `[NEED: x]` in a double span``.',
    '```sh',
    'echo "[NEED: inside a fence] FIXME"',
    '```',
    '<!-- [NEED: a gap in a comment] -->',
    '~~~~',
    'XXX in a tilde fence, which a shorter ~~~ line does not close',
    '~~~',
    'still fenced: lorem',
    '~~~~',
    'Lorem ipsum after the fence; a todo list and a to-do in lower case are words, not markers.',
    '| Run time | `[NEED: the run time]` | names the notation: `[NEED: ...]`, `[NEED:`, `` [NEED: x] in prose `` |',
  ].join('\n');
  assert.deepEqual(markersInFile('docs/A.md', markdown), [
    { line: 2, marker: 'TODO' },
    { line: 6, marker: '[NEED' },
    { line: 12, marker: 'lorem' },
    { line: 13, marker: '[NEED' },
  ]);
});

test('in code, only comments are read, without their code spans', () => {
  const script = [
    "const gap = '[NEED: in a string]'; // FIXME in a trailing comment",
    '/**',
    ' * The `[NEED: ...]` notation, in a code span.',
    ' * XXX on the third line of a block comment.',
    ' */',
    'const re = /TODO/;',
  ].join('\n');
  assert.deepEqual(markersInFile('tools/a.mjs', script), [
    { line: 1, marker: 'FIXME' },
    { line: 4, marker: 'XXX' },
  ]);
  assert.deepEqual(markersInFile('src/a.css', '.a { content: "TODO"; }\n/* lorem */'), [{ line: 2, marker: 'lorem' }]);
  assert.deepEqual(markersInFile('tools/a.html', '<p>TODO</p>\n<!-- [NEED: x] -->'), [{ line: 2, marker: '[NEED' }]);
  assert.deepEqual(markersInFile('docs/guide/img/a.png', 'TODO'), []);
});

test('no shipped document or code comment holds placeholder text', () => {
  const files = shippedFiles();
  assert.ok(files.length > 300, 'only ' + files.length + ' shipped files were found; is the walk broken?');
  assert.ok(
    files.includes('docs/STANDARDS.md') && files.includes('src/main.js'),
    'the walk missed a file that always ships',
  );
  const bad = files.flatMap((relativePath) =>
    markersInFile(relativePath, fs.readFileSync(path.join(ROOT, relativePath), 'utf8')).map(
      (marker) => relativePath + ':' + marker.line + ': ' + marker.marker,
    ),
  );
  assert.deepEqual(bad, [], bad.length + ' placeholder(s) left in shipped files:\n' + bad.join('\n'));
});
