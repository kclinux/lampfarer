// The tokens of a JavaScript or TypeScript file, read with the TypeScript parser, for tools/check-forbidden.mjs and
// the document tests. The parser tells a regex from a division, a template's text from its ${...} code, and a comment
// from a string, from the grammar itself, so this file decides nothing about the language: it turns the parser's
// tokens into a flat list. TypeScript is a pinned development dependency already (the lint stage's type check).
// Tokens: { type: 'id' | 'str' | 'tpl' | 'regex' | 'num' | 'punct' | 'comment', value, line }
// - id: a name or a keyword, with escapes resolved (`\u0065val` is "eval");
// - str and tpl: a string's and a template's text, escapes resolved; a template with ${...} parts is one tpl token,
//   its literal parts joined, followed by the tokens of its code;
// - regex: the pattern, without the slashes and the flags; num: a number as written;
// - punct: a punctuator as written, except that `?.` is "." (a property read either way);
// - comment: the text after `//`, or between `/*` and `*/`.
import typescript from 'typescript';

const Kind = typescript.SyntaxKind;

/**
 * One token of the list.
 * @typedef {{ type: 'id' | 'str' | 'tpl' | 'regex' | 'num' | 'punct' | 'comment', value: string, line: number }} Token
 */

/**
 * The kind of token a parser leaf is, or null for one that is not a token of the list (the end of the file).
 * @param {typescript.Node} node a leaf: a node without children
 * @returns {Token['type'] | null} its kind
 */
function kindOf(node) {
  const kind = node.kind;
  if (kind === Kind.Identifier || kind === Kind.PrivateIdentifier) return 'id';
  if (kind >= Kind.FirstKeyword && kind <= Kind.LastKeyword) return 'id';
  if (kind === Kind.StringLiteral) return 'str';
  if (kind === Kind.NoSubstitutionTemplateLiteral) return 'tpl';
  if (kind === Kind.RegularExpressionLiteral) return 'regex';
  if (kind === Kind.NumericLiteral || kind === Kind.BigIntLiteral) return 'num';
  if (kind === Kind.EndOfFileToken) return null;
  return 'punct';
}

/**
 * The value of a leaf, as the token list gives it.
 * @param {typescript.Node} node the leaf
 * @param {Token['type']} type its kind
 * @param {typescript.SourceFile} file the file
 * @returns {string} the value
 */
function valueOf(node, type, file) {
  if (type === 'id') {
    return typescript.isIdentifier(node) || typescript.isPrivateIdentifier(node) ? node.text : node.getText(file);
  }
  if (type === 'str' || type === 'tpl') return /** @type {typescript.StringLiteral} */ (node).text ?? '';
  const text = node.getText(file);
  if (type === 'regex') return text.slice(1, text.lastIndexOf('/'));
  return node.kind === Kind.QuestionDotToken ? '.' : text;
}

/**
 * Splits JavaScript or TypeScript source into tokens.
 * @param {string} src the source text
 * @param {{ typescript?: boolean }} [options] typescript: read it as TypeScript (a .ts file)
 * @returns {Token[]} the tokens in order
 * @throws {Error} when the parser finds a syntax error, named with its line
 */
export function tokenize(src, options = {}) {
  const file = typescript.createSourceFile(
    options.typescript ? 'file.ts' : 'file.js',
    src,
    { languageVersion: typescript.ScriptTarget.Latest, jsDocParsingMode: typescript.JSDocParsingMode.ParseNone },
    false,
    options.typescript ? typescript.ScriptKind.TS : typescript.ScriptKind.JS,
  );
  // parseDiagnostics is not in TypeScript's public typings, though tools built on the parser read it.
  const errors = /** @type {{ parseDiagnostics?: readonly typescript.Diagnostic[] }} */ (/** @type {unknown} */ (file))
    .parseDiagnostics;
  if (errors && errors.length) {
    const first = errors[0];
    const line = file.getLineAndCharacterOfPosition(first.start ?? 0).line + 1;
    throw new Error(`line ${line}: ${typescript.flattenDiagnosticMessageText(first.messageText, ' ')}`);
  }
  /** @type {Token[]} */
  const out = [];
  const lineOf = (/** @type {number} */ position) => file.getLineAndCharacterOfPosition(position).line + 1;
  const scanner = typescript.createScanner(typescript.ScriptTarget.Latest, false, typescript.LanguageVariant.Standard);
  let end = 0; // where the last token ended: what lies between it and the next one is space and comments
  /**
   * Adds the comments between the last token and a position.
   * @param {number} to the position
   */
  const comments = (to) => {
    scanner.setText(src, end, to - end);
    for (let kind = scanner.scan(); kind !== Kind.EndOfFileToken; kind = scanner.scan()) {
      const text = scanner.getTokenText();
      if (kind === Kind.SingleLineCommentTrivia) {
        out.push({ type: 'comment', value: text.slice(2), line: lineOf(scanner.getTokenStart()) });
      } else if (kind === Kind.MultiLineCommentTrivia) {
        out.push({ type: 'comment', value: text.slice(2, -2), line: lineOf(scanner.getTokenStart()) });
      }
    }
  };
  /**
   * Adds a node's tokens, in the order of the text.
   * @param {typescript.Node} node the node
   */
  const walk = (node) => {
    if (typescript.isTemplateExpression(node)) {
      comments(node.getStart(file));
      const text = (node.head.text ?? '') + node.templateSpans.map((span) => span.literal.text ?? '').join('');
      out.push({ type: 'tpl', value: text, line: lineOf(node.getStart(file)) });
      end = node.head.end;
      for (const span of node.templateSpans) {
        walk(span.expression);
        comments(span.literal.getStart(file));
        end = span.literal.end;
      }
      return;
    }
    const children = node.getChildren(file);
    if (children.length) {
      for (const child of children) walk(child);
      return;
    }
    // A node without children that is not a token (an empty list, the hole in `[, a]`) has no text.
    if (node.kind > Kind.LastToken) return;
    const start = node.getStart(file);
    comments(start);
    const type = kindOf(node);
    if (type) out.push({ type, value: valueOf(node, type, file), line: lineOf(start) });
    end = node.end;
  };
  walk(file);
  return out;
}
