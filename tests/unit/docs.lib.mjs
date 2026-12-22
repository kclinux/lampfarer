// Shared helpers of the document tests (docs.references.test.mjs and docs.placeholders.test.mjs). Not a test file.
//
// Both tests read the comments of the shipped code: JavaScript and TypeScript through the lexer of
// tools/lib/lexer.mjs, so a string is never taken for a comment, and CSS and HTML by their comment marks.
import { tokenize } from '../../tools/lib/lexer.mjs';

/**
 * The comments of one file, as texts with the line each starts on. Line comments that stand on lines of their own,
 * one under the other, are one text, so a reference broken over two lines is still read.
 * @param {string} relativePath the file's path from the project folder; its extension says how to read it
 * @param {string} src the file's text
 * @returns {{ line: number, text: string }[]} the comments; the text keeps its line breaks
 */
export function commentsOf(relativePath, src) {
  if (!/\.(m?js|ts)$/.test(relativePath)) {
    const pattern = relativePath.endsWith('.html') ? /<!--([\s\S]*?)-->|\/\*([\s\S]*?)\*\//g : /\/\*([\s\S]*?)\*\//g;
    return [...src.matchAll(pattern)].map((match) => ({
      line: src.slice(0, match.index).split('\n').length,
      text: match[1] ?? match[2],
    }));
  }
  const lines = src.split('\n');
  const out = [];
  let end = -1; // the last line of the text being joined, while it may go on
  for (const token of tokenize(src, { typescript: relativePath.endsWith('.ts') })) {
    if (token.type !== 'comment') continue;
    const own = /^\s*(\/\/|\/\*)/.test(lines[token.line - 1]);
    const text = token.value.replace(/^[ \t]*\*(?!\/)/gm, '');
    if (own && token.line === end + 1) out[out.length - 1].text += '\n' + text;
    else out.push({ line: token.line, text });
    end = own ? token.line + (token.value.match(/\n/g) || []).length : -1;
  }
  return out;
}
