#!/usr/bin/env node
// The lint stage's `members` check (docs/STANDARDS.md 9): no member of a namespace object in src/ goes unread. knip
// finds unused exports; this finds unused members of the exported namespaces (ARCHITECTURE 0: an exported const,
// written capitals first, whose value is an object literal; a name in constant case, such as ECONOMY, is data).
// Usage: node tools/check-members.mjs [--json]
//
// A member counts as read when code in src/ reads it: `Name.member` or `Name['member']` (through any import of
// Name), `this.member` inside the object's own methods, a destructuring of Name, or any read whose type the
// TypeScript checker traces back to the member (a namespace handed on as a value, such as Platform.storage).
// Assigning to a member is not reading it. A namespace that src/ reads by a computed key (`Bits[kind]`) cannot be
// checked member by member; it is listed as such and its members count as read.
//
// Test seams: a member that only tests or tools read is unused, unless its JSDoc carries the tag @testSeam. That
// tag is the one way to mark a seam.
import path from 'node:path';
import typescript from 'typescript';
import { ROOT, posix } from './lib/util.mjs';
import { readCommandLine } from './lib/cli.mjs';

/** The JSDoc tag that marks a member kept for tests and tools. */
export const SEAM_TAG = 'testSeam';

/**
 * A member nobody reads.
 * @typedef {{ name: string, file: string, line: number }} Unused
 */

/**
 * What the check found.
 * @typedef {{ namespaces: number, members: number, seams: number, unused: Unused[],
 *   computed: { name: string, at: string[] }[] }} MemberReport
 */

/**
 * Whether a name is written in constant case (all capitals, digits and underscores, three characters or more).
 * @param {string} name an exported name
 * @returns {boolean} true for data such as ECONOMY, false for a namespace such as Renderer or UI
 */
const isConstantCase = (name) => /^[A-Z][A-Z0-9_]{2,}$/.test(name);

/**
 * The object literal an exported const holds, through brackets and a call that wraps one literal (`freeze({...})`).
 * @param {typescript.Expression | undefined} expression the initializer
 * @returns {typescript.ObjectLiteralExpression | null} the literal, or null when the value is not one
 */
function literalOf(expression) {
  let inner = expression;
  while (
    inner &&
    (typescript.isParenthesizedExpression(inner) ||
      (typescript.isCallExpression(inner) && inner.arguments.length === 1))
  ) {
    inner = typescript.isParenthesizedExpression(inner) ? inner.expression : inner.arguments[0];
  }
  return inner && typescript.isObjectLiteralExpression(inner) ? inner : null;
}

/**
 * One namespace: its name, its object literal, its members (with where each is declared), the members read and the
 * seams, and where src/ reads it by a computed key.
 * @typedef {{ name: string, literal: typescript.ObjectLiteralExpression, members: Map<string, Unused>,
 *   read: Set<string>, seams: Set<string>, computed: string[] }} Space
 */

/**
 * What one run knows: the checker, the namespaces by symbol, and each declaration of a member (in the literal, or in
 * the JSDoc type of a namespace typed by one) with its namespace and name.
 * @typedef {{ checker: typescript.TypeChecker, root: string, spaces: Map<typescript.Symbol, Space>,
 *   declared: Map<typescript.Node, [Space, string]> }} Run
 */

/**
 * Where a node is, for the report.
 * @param {typescript.Node} node the node
 * @param {string} root the folder the path is relative to
 * @returns {{ file: string, line: number }} the file, and the 1-based line
 */
function where(node, root) {
  const sourceFile = node.getSourceFile();
  return {
    file: posix(path.relative(root, sourceFile.fileName)),
    line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
  };
}

/**
 * Records a namespace declared by an exported const, with its members and seams.
 * @param {Run} run what the run knows
 * @param {typescript.VariableDeclaration} declaration the declaration
 */
function addSpace(run, declaration) {
  if (
    !typescript.isIdentifier(declaration.name) ||
    !/^[A-Z]/.test(declaration.name.text) ||
    isConstantCase(declaration.name.text)
  ) {
    return;
  }
  const literal = literalOf(declaration.initializer);
  const symbol = run.checker.getSymbolAtLocation(declaration.name);
  if (!literal || !symbol) return;
  /** @type {Space} */
  const space = {
    name: declaration.name.text,
    literal,
    members: new Map(),
    read: new Set(),
    seams: new Set(),
    computed: [],
  };
  run.spaces.set(symbol, space);
  for (const property of literal.properties) {
    if (typescript.isSpreadAssignment(property) || !property.name) continue;
    const member = property.name.getText();
    space.members.set(member, { name: space.name + '.' + member, ...where(property.name, run.root) });
    run.declared.set(property, [space, member]);
    if (typescript.getJSDocTags(property).some((tag) => tag.tagName.text === SEAM_TAG)) space.seams.add(member);
  }
  // A namespace typed by JSDoc (@type {{ ... }}): reads resolve to the type's declarations.
  for (const property of run.checker.getTypeOfSymbolAtLocation(symbol, declaration.name).getProperties()) {
    if (!space.members.has(property.name)) continue;
    for (const propertyDeclaration of property.declarations || []) {
      if (!run.declared.has(propertyDeclaration)) run.declared.set(propertyDeclaration, [space, property.name]);
    }
  }
}

/**
 * The namespace an expression names: an import or the declaration itself, or `this` inside the literal's methods.
 * @param {Run} run what the run knows
 * @param {typescript.Expression} expression the receiver of a member read
 * @returns {Space | null} the namespace, or null
 */
function spaceOf(run, expression) {
  if (expression.kind === typescript.SyntaxKind.ThisKeyword) {
    /** @type {typescript.Node | undefined} */
    let up = expression.parent;
    while (up && !typescript.isObjectLiteralExpression(up)) {
      if (typescript.isFunctionDeclaration(up) || typescript.isClassLike(up)) return null;
      up = up.parent;
    }
    for (const space of run.spaces.values()) if (space.literal === up) return space;
    return null;
  }
  let symbol = run.checker.getSymbolAtLocation(expression);
  if (symbol && symbol.flags & typescript.SymbolFlags.Alias) symbol = run.checker.getAliasedSymbol(symbol);
  return (symbol && run.spaces.get(symbol)) || null;
}

/**
 * Marks the member a property symbol stands for as read, through the checker's root symbols.
 * @param {Run} run what the run knows
 * @param {typescript.Symbol | undefined} symbol a property symbol
 */
function markSymbol(run, symbol) {
  const declarations = symbol
    ? run.checker.getRootSymbols(symbol).flatMap((rootSymbol) => rootSymbol.declarations || [])
    : [];
  for (const declaration of declarations) {
    const hit = run.declared.get(declaration);
    if (hit) hit[0].read.add(hit[1]);
  }
}

/**
 * Whether a member access is only written to (`Name.member = value`).
 * @param {typescript.Node} access the property or element access
 * @returns {boolean} true for the target of a plain assignment
 */
const writtenOnly = (access) =>
  typescript.isBinaryExpression(access.parent) &&
  access.parent.left === access &&
  access.parent.operatorToken.kind === typescript.SyntaxKind.EqualsToken;

/**
 * Records the member reads in one node (not its children).
 * @param {Run} run what the run knows
 * @param {typescript.Node} node a node of a game file
 */
function readsIn(run, node) {
  if (typescript.isPropertyAccessExpression(node) && !writtenOnly(node)) {
    const space = spaceOf(run, node.expression);
    if (space && space.members.has(node.name.text)) space.read.add(node.name.text);
    else markSymbol(run, run.checker.getSymbolAtLocation(node.name));
  } else if (typescript.isElementAccessExpression(node) && !writtenOnly(node)) {
    const space = spaceOf(run, node.expression);
    if (space && typescript.isStringLiteralLike(node.argumentExpression)) space.read.add(node.argumentExpression.text);
    else if (space) space.computed.push(Object.values(where(node, run.root)).join(':'));
  } else if (typescript.isObjectBindingPattern(node)) {
    const type = run.checker.getTypeAtLocation(node);
    for (const element of node.elements) {
      const key = element.propertyName || element.name;
      if (typescript.isIdentifier(key) || typescript.isStringLiteral(key)) markSymbol(run, type.getProperty(key.text));
    }
  }
}

/**
 * Finds the members of the namespaces in the given files that nothing in those files reads.
 * @param {typescript.Program} program a program that holds the files
 * @param {typescript.SourceFile[]} files the game's files: where namespaces are declared and where reads count
 * @param {string} root the folder paths in the report are relative to
 * @returns {MemberReport} the namespaces and members seen, the seams, the unused members and the namespaces read by
 *   computed keys
 */
export function unusedMembers(program, files, root) {
  /** @type {Run} */
  const run = { checker: program.getTypeChecker(), root, spaces: new Map(), declared: new Map() };
  for (const sourceFile of files) {
    for (const statement of sourceFile.statements) {
      const exported =
        typescript.isVariableStatement(statement) &&
        !!statement.modifiers &&
        statement.modifiers.some((modifier) => modifier.kind === typescript.SyntaxKind.ExportKeyword);
      if (exported) for (const declaration of statement.declarationList.declarations) addSpace(run, declaration);
    }
  }
  for (const sourceFile of files) {
    /** @param {typescript.Node} node a node of the tree */
    const visit = (node) => {
      readsIn(run, node);
      typescript.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  /** @type {MemberReport} */
  const report = { namespaces: run.spaces.size, members: 0, seams: 0, unused: [], computed: [] };
  for (const space of run.spaces.values()) {
    report.members += space.members.size;
    report.seams += space.seams.size;
    if (space.computed.length) report.computed.push({ name: space.name, at: space.computed });
    else {
      report.unused.push(
        ...[...space.members]
          .filter(([member]) => !space.read.has(member) && !space.seams.has(member))
          .map(([, at]) => at),
      );
    }
  }
  return report;
}

/**
 * The game's program (tsconfig.json) and its files under src/.
 * @returns {{ program: typescript.Program, files: typescript.SourceFile[] }} the program and the game's files in it
 * @throws {Error} when tsconfig.json cannot be read
 */
export function gameProgram() {
  const read = typescript.readConfigFile(path.join(ROOT, 'tsconfig.json'), typescript.sys.readFile);
  if (read.error) {
    throw new Error('tsconfig.json: ' + typescript.flattenDiagnosticMessageText(read.error.messageText, ' '));
  }
  const parsed = typescript.parseJsonConfigFileContent(read.config, typescript.sys, ROOT);
  const program = typescript.createProgram(parsed.fileNames, parsed.options);
  const src = path.join(ROOT, 'src') + path.sep;
  const files = program.getSourceFiles().filter((sourceFile) => path.resolve(sourceFile.fileName).startsWith(src));
  return { program, files };
}

/** Prints the report: one line per unused member, or the JSON the lint stage reads. */
function main() {
  const { values: args } = readCommandLine({
    usage: 'node tools/check-members.mjs [--json]',
    options: { json: { type: 'boolean', default: false } },
  });
  const { program, files } = gameProgram();
  const report = unusedMembers(program, files, ROOT);
  if (args.json) {
    console.log(JSON.stringify(report));
    return;
  }
  for (const member of report.unused) {
    console.log('members: ' + member.name + ' is read by nothing in src/ (' + member.file + ':' + member.line + ')');
  }
  for (const member of report.computed) {
    console.log('members: ' + member.name + ' is read by computed keys (' + member.at.join(', ') + ')');
  }
  console.log(
    'members: ' +
      report.unused.length +
      ' unused of ' +
      report.members +
      ' in ' +
      report.namespaces +
      ' namespaces, ' +
      report.seams +
      ' test seam(s)',
  );
  process.exitCode = report.unused.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(ROOT, 'tools/check-members.mjs')) main();
