// ESLint 10 flat config for the game (docs/STANDARDS.md 2 and 4).
// Yardstick: @eslint/js "recommended" (https://eslint.org/docs/latest/use/configure/configuration-files)
// plus the small, widely accepted extras listed in docs/STANDARDS.md, each with its reason.
import js from '@eslint/js';
import globals from 'globals';
import n from 'eslint-plugin-n';
import jsdoc from 'eslint-plugin-jsdoc';
import { STEM } from './tools/lib/product.mjs';

// Pages driven by Playwright carry browser code inside Node files (page.evaluate callbacks).
const BROWSER_IN_NODE = [
  'tests/e2e/**/*.mjs',
  'tools/smoke.mjs',
  'tools/e2e.mjs',
  'tools/shot.mjs',
  'tools/play.mjs',
  'tools/sweep.mjs',
  'tools/frametime.mjs',
  'tools/build-guide.mjs',
  'tools/trace.mjs',
  'tests/golden/**/*.mjs',
];

/** The name of the block that limits the checks to the tree that ships. */
export const SHIPPED_TREE = STEM + '/shipped-tree';

/**
 * The selectors that refuse a hand-written clamp, Math.min over Math.max or the other way round, in either argument.
 * @type {{ selector: string, message: string }[]}
 */
const HAND_WRITTEN_CLAMP = ['min', 'max'].map((outer) => ({
  selector:
    `CallExpression[callee.object.name='Math'][callee.property.name='${outer}'] > ` +
    `CallExpression.arguments[callee.object.name='Math'][callee.property.name='${outer === 'min' ? 'max' : 'min'}']`,
  message: 'Use clamp(v, lo, hi) from src/core/mathx.js, the one clamp of the code.',
}));

const URL_AS_PATH_MESSAGE =
  "A URL's text is not a file path: its pathname is percent-encoded (a space is %20) and, on Windows, has a slash " +
  "before the drive letter. Use fileURLToPath() from node:url (Node's url.fileURLToPath: " +
  'https://nodejs.org/api/url.html#urlfileurltopathurl-options).';
/**
 * The selectors that refuse a file path made from a URL's text: the pathname of a `new URL(...)`, and import.meta.url
 * cut or rewritten by a string method. A folder whose path holds a space is not found through either.
 * @type {{ selector: string, message: string }[]}
 */
const URL_AS_PATH = [
  "MemberExpression[property.name='pathname'][object.type='NewExpression'][object.callee.name='URL']",
  "CallExpression > MemberExpression.callee[object.object.type='MetaProperty'][object.property.name='url']",
].map((selector) => ({ selector, message: URL_AS_PATH_MESSAGE }));

/**
 * Where a name is declared, as selectors of the identifier: a variable, a function and its parameters, a class, a
 * catch parameter, an import's local name, and a local name taken by destructuring (a key's binding, an element, a
 * rest, a binding with a default). Never a property name or an object literal's key.
 */
const DECLARED_NAME = [
  'VariableDeclarator > Identifier.id',
  ':function > Identifier.id',
  ':function > Identifier.params',
  ':matches(ClassDeclaration, ClassExpression) > Identifier.id',
  'CatchClause > Identifier.param',
  ':matches(ImportSpecifier, ImportDefaultSpecifier, ImportNamespaceSpecifier) > Identifier.local',
  'ObjectPattern > Property > Identifier.value',
  'ArrayPattern > Identifier',
  'RestElement > Identifier',
  'AssignmentPattern > Identifier.left',
];
/** Three-letter names a declared name may not be. The first five name a type and say nothing of the value. */
const ABBREVIATIONS = ['obj', 'arr', 'str', 'num', 'int'].concat(
  // Shorthand a reader outside the project may not know, or may read two ways.
  ['def', 'dur', 'vel', 'cls', 'dmg', 'aoe', 'arg', 'opt', 'amp', 'rel'],
);
/** The fifteen-name lock: a declared name may not be one of ABBREVIATIONS. */
const FIFTEEN_NAMES = {
  selector: `:matches(${DECLARED_NAME.join(', ')})[name=/^(${ABBREVIATIONS.join('|')})$/]`,
  message:
    'Name what the value holds (a record, a list, a definition, a duration), not its type or a shorthand (Code ' +
    'Complete, 2nd edition, 11.6; Google JavaScript Style Guide 6.1).',
};

/**
 * The names shorter than three characters that a name may be, by group, each for the meaning its line gives only; a
 * rule cannot tell a meaning, and none holds anything else. id-length takes them for declared names, and the property
 * selectors below for keys and member names.
 */
const SHORT_NAMES = [
  // Loop indices: a `for` loop's counter or the index a callback is handed (Code Complete 11.2).
  ...['i', 'j', 'k'],
  // Coordinates (ARCHITECTURE 0): a point, the points of a segment or a curve, deltas, a center, a velocity.
  ...['x', 'y', 'x0', 'y0', 'x1', 'y1', 'x2', 'y2', 'dx', 'dy', 'cx', 'cy', 'vx', 'vy'],
  // Time: a frame's step (ARCHITECTURE 0), a start and an end time, milliseconds.
  ...['dt', 't0', 't1', 'ms'],
  // Whole English words, not abbreviations.
  ...['at', 'by', 'go', 'ok', 'on', 'to', 'up'],
  // Widely known: an id, a function argument, the user interface (UI, its namespace), effects, hit points.
  ...['id', 'fn', 'ui', 'UI', 'fx', 'hp'],
  // Widely known: a search's low and high bounds, and Node's modules as Node's documentation names them.
  ...['lo', 'hi', 'fs', 'os'],
  // The debug interface's documented name, `window.__LF` (ARCHITECTURE 3.23).
  'LF',
];

/**
 * The two places a property is named (docs/STANDARDS.md, the paragraph "Keys and member names"): an object literal's
 * key, and the member an assignment writes. A shorthand
 * key is a declared name, which id-length checks; a quoted key is a data value, not a name; a member that is only read
 * was named where it was written.
 */
const PROPERTY_PLACES = [
  ['key', 'ObjectExpression > Property[computed=false][shorthand=false] > Identifier.key'],
  ['member name', 'AssignmentExpression > MemberExpression.left[computed=false] > Identifier.property'],
];
/**
 * The selectors that refuse a key or a member name shorter than three characters, or one of the fifteen
 * abbreviations, unless it is one of the short names above or a name its area keeps.
 * @param {string[]} kept the names an area keeps, each for the format or contract its comment names
 * @returns {{ selector: string, message: string }[]} the two selectors, a key's and a member name's
 */
function propertyNames(kept) {
  const allowed = [...SHORT_NAMES, ...kept].join('|');
  return PROPERTY_PLACES.map(([place, selector]) => ({
    selector: `${selector}[name=/^(.{1,2}|${ABBREVIATIONS.join('|')})$/]:not([name=/^(${allowed})$/])`,
    message:
      `Name the ${place} in words of three letters or more, not one of the fifteen abbreviations (Code Complete, 2nd ` +
      'edition, 11.6; Google JavaScript Style Guide 6.1). A data value used as a key, such as a layout character or ' +
      'a direction letter, is written as a quoted string.',
  }));
}

/**
 * British spellings, which no name may use (docs/STANDARDS.md, the paragraph "Spelling": the web platform's names
 * are American, `fillStyle`, `shadowColor`, `textAlign = 'center'`, `normalize()`, and one code base uses one
 * spelling). Each entry is a list of word stems and the ending that makes them British; the lock finds a stem in lower
 * case, with a capital (`textCentre`) and in capitals (`CENTRE_X`). Words spelled the same in both stay allowed
 * (`meter` that measures, `diameter`, `analyses`, `emphasis`, `cancellation`, `dialogue`), and so does `analyser`: the
 * Web Audio API's own spelling (`AnalyserNode`, `createAnalyser()`), which a name keeps beside the API it calls. The
 * lock sees names only, not comments or strings.
 * @type {[string[], string][]}
 */
const BRITISH_SPELLINGS = [
  // -our (American -or).
  [
    ['col', 'arm', 'behavi', 'neighb', 'fav', 'flav', 'hon', 'hum', 'lab', 'rum', 'vap', 'harb', 'od', 'sav', 'val'],
    'our',
  ],
  [['vig', 'splend', 'endeav', 'rig', 'tum', 'clam'], 'our'],
  // -re (American -er).
  [
    ['centr', 'metr', 'fibr', 'litr', 'theatr', 'lustr', 'spectr', 'sombr', 'sabr', 'louvr', 'manoeuvr', 'calibr'],
    '(e|es|ed|ing)(?![a-z])',
  ],
  // -ise and -isation (American -ize, -ization).
  [
    ['normal', 'initial', 'serial', 'recogn', 'summar', 'organ', 'real', 'optim', 'minim', 'maxim', 'visual', 'random'],
    'is(e|ed|es|er|ers|ing|ation|ations|able)(?![a-z])',
  ],
  [
    ['synchron', 'custom', 'final', 'priorit', 'categor', 'emphas', 'standard', 'util', 'material', 'quant', 'token'],
    'is(e|ed|es|er|ers|ing|ation|ations|able)(?![a-z])',
  ],
  [
    ['sanit', 'stabil', 'parameter', 'parenthes', 'capital', 'local', 'memo', 'special', 'general', 'author', 'critic'],
    'is(e|ed|es|er|ers|ing|ation|ations|able)(?![a-z])',
  ],
  [
    ['apolog', 'central', 'equal', 'harmon', 'neutral', 'digit', 'symbol', 'polar', 'item', 'modern', 'theor', 'vocal'],
    'is(e|ed|es|er|ers|ing|ation|ations|able)(?![a-z])',
  ],
  // -yse (American -yze). `analyser` stays, as above.
  [['analys'], '(e(?!r)|ed|ing)(?![a-z])'],
  [['paralys', 'catalys'], '(e|ed|es|ing)(?![a-z])'],
  // A doubled l before -ed, -ing and -er (American: one l).
  [
    ['cancel', 'travel', 'label', 'model', 'level', 'signal', 'fuel', 'total', 'channel', 'tunnel', 'marshal'],
    'l(ed|ing|er|ers)(?![a-z])',
  ],
  [
    ['bevel', 'petal', 'quarrel', 'dial', 'equal', 'rival', 'stencil', 'pencil', 'shovel', 'counsel'],
    'l(ed|ing|er|ers)(?![a-z])',
  ],
  // -ence (American -ense).
  [['licen', 'defen', 'offen', 'preten'], 'ce'],
  // Other British forms found in the code when the rule was set.
  [['grey', 'mould', 'learnt', 'anticlockwise'], ''],
  [['maths'], '(?![a-z])'],
];
/** The spelling lock: no identifier, declared or read, key or member, uses a British spelling. */
const AMERICAN_SPELLING = {
  selector: `:matches(Identifier, PrivateIdentifier)[name=/${BRITISH_SPELLINGS.flatMap(([stems, ending]) => [
    `(${stems.map((stem) => `[${stem[0]}${stem[0].toUpperCase()}]${stem.slice(1)}`).join('|')})${ending}`,
    `(${stems.join('|')})${ending}`.toUpperCase(),
  ]).join('|')}/]`,
  message:
    'Spell the name the American way: color, center, behavior, gray, normalize, analyze, canceled. The web ' +
    "platform's names are American, and one code base uses one spelling (the Google developer documentation style " +
    'guide: "use standard American spelling").',
};

/**
 * The rule's whole list for a block of the three code folders: the clamp, the URL-as-path lock, the fifteen-name
 * lock, the spelling lock, and the property selectors with an area's names.
 * @param {string[]} kept the names the area keeps as keys and member names
 * @returns {(string | { selector: string, message: string })[]} the options of no-restricted-syntax
 */
function namingSelectors(kept) {
  return ['error', ...HAND_WRITTEN_CLAMP, ...URL_AS_PATH, FIFTEEN_NAMES, AMERICAN_SPELLING, ...propertyNames(kept)];
}

export default [
  // The gate checks the tree that ships: the three code folders and the config files at the root. Every other folder
  // of a checkout (installed packages, build output, released builds) is not part of the code base. A global ignore
  // of every folder, then the three taken back out of it
  // (https://eslint.org/docs/latest/use/configure/ignore#unignoring-files-and-directories).
  { name: SHIPPED_TREE, ignores: ['*/', '!src/', '!tools/', '!tests/'] },
  js.configs.recommended,
  // A disable comment that switches nothing off is an error, so none outlives its reason
  // (https://eslint.org/docs/latest/use/configure/configuration-files#reporting-unused-disable-directives).
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },

  // Shared correctness and clarity rules (all code).
  {
    files: ['**/*.{js,mjs}'],
    rules: {
      eqeqeq: ['error', 'always'], // https://eslint.org/docs/latest/rules/eqeqeq
      'no-var': 'error',
      'prefer-const': 'error',
      'no-shadow': 'error',
      curly: ['error', 'multi-line'], // see STANDARDS.md: 'all' is the stricter option, 'multi-line' matches the code
      'consistent-return': 'error',
      'no-implicit-globals': 'error',
      // An unused catch binding is an error too, as in ESLint's default (caughtErrors: 'all',
      // https://eslint.org/docs/latest/rules/no-unused-vars#caughterrors); `catch {` is written where it is not read.
      'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'all' }],
      'prefer-rest-params': 'error',
      // One way to do one job (docs/STANDARDS.md 9): the hand-written clamp, Math.min over Math.max or the other way
      // round, is refused in favor of the shared one, in either argument
      // (https://eslint.org/docs/latest/rules/no-restricted-syntax, selectors:
      // https://eslint.org/docs/latest/extend/selectors). The shared clamp is written with comparisons, so its file
      // needs no exception. A file path is made from a file URL with fileURLToPath(), never from the URL's text
      // (URL_AS_PATH). The naming selectors are set for the three code folders below (namingSelectors()), not
      // here: this block also reaches the config files at the root and, through a configuration that extends this one,
      // older scripts kept outside this repository, which keep the names they were written with.
      'no-restricted-syntax': ['error', ...HAND_WRITTEN_CLAMP, ...URL_AS_PATH],
      // Metrics, reported as warnings only. They are signals for review, not gates.
      complexity: ['warn', 20],
      'max-depth': ['warn', 4],
      'max-lines-per-function': ['warn', { max: 80, skipBlankLines: true, skipComments: true }],
      'max-params': ['warn', 6],
    },
  },

  // Browser game (bundled by esbuild, target es2020). DEBUG and BUILD are build-time defines.
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: 'module',
      globals: { ...globals.browser, DEBUG: 'readonly', BUILD: 'readonly', __LF: 'writable' },
    },
    rules: {
      'no-console': 'error',
      // A name of the game's that hides a browser global (a namespace called Storage or Text) is an error
      // (https://eslint.org/docs/latest/rules/no-shadow#builtinglobals). Allowed: plain words that are also old
      // properties of `window` (window.name, window.top, window.open, ...). A local of that name means the word, and
      // the game never reads those properties (https://eslint.org/docs/latest/rules/no-shadow#allow).
      'no-shadow': [
        'error',
        {
          builtinGlobals: true,
          allow: ['name', 'top', 'open', 'origin', 'parent', 'closed', 'event', 'stop', 'find', 'scroll', 'when'],
        },
      ],
    },
  },
  // Unfinished work is tracked outside the shipped code.
  {
    files: ['src/**/*.js', 'tools/**/*.mjs'],
    rules: { 'no-warning-comments': ['error', { terms: ['todo', 'fixme', 'xxx'], location: 'start' }] },
  },
  // The two kernel files that may name console (src/core/errors.js, src/core/debug.js).
  { files: ['src/core/errors.js', 'src/core/debug.js'], rules: { 'no-console': 'off' } },

  // Node 22 tooling and tests (ES modules).
  {
    files: ['tools/**/*.mjs', 'tests/**/*.{js,mjs}'],
    ...n.configs['flat/recommended-module'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: globals.node },
  },
  {
    files: BROWSER_IN_NODE,
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    // localStorage etc. inside page.evaluate callbacks run in the browser, not in Node.
    rules: { 'n/no-unsupported-features/node-builtins': 'off' },
  },
  // Unit tests install their own in-memory localStorage stand-in; it is not Node's experimental one.
  {
    files: ['tests/unit/**/*.mjs'],
    rules: { 'n/no-unsupported-features/node-builtins': ['error', { ignores: ['localStorage'] }] },
  },
  // Command-line scripts end the process on a failed gate; that is their contract.
  { files: ['tools/**/*.mjs'], rules: { 'n/no-process-exit': 'off', 'n/hashbang': 'off' } },

  // Names in the game, the tools and the tests say what they hold, in words a reader new to the project can read (Code
  // Complete, 2nd edition, 11.6, "Creating Short Names That Are Readable"; Google JavaScript Style Guide, 6.1, "Rules
  // common to all identifiers": no abbreviation that is ambiguous or unfamiliar to readers outside the project, none
  // made by deleting letters within a word). One block for the three folders, so the rules cannot drift between them.
  {
    files: ['src/**/*.js', 'tools/**/*.mjs', 'tests/**/*.{js,mjs}'],
    rules: {
      // Three characters at least (https://eslint.org/docs/latest/rules/id-length), but for SHORT_NAMES. Property
      // names are not checked here (`properties: 'never'`): the property selectors below check them, area by area.
      'id-length': ['error', { min: 3, properties: 'never', exceptions: SHORT_NAMES }],
      // Three-letter abbreviations, which id-length cannot see, are refused as declared names (FIFTEEN_NAMES); British
      // spellings in every name (AMERICAN_SPELLING); and short or abbreviated keys and member names
      // (propertyNames()), which no area below keeps for its formats and contracts. id-denylist does not fit: it
      // reports object literal keys too (https://eslint.org/docs/latest/rules/id-denylist), which are data where a
      // format records them. A rule's options in a later block replace the earlier ones for the same files
      // (https://eslint.org/docs/latest/use/configure/rules), so every block that sets the rule sets the whole list
      // (namingSelectors()).
      'no-restricted-syntax': namingSelectors([]),
      // A key that repeats its value's name is written once, and a function in an object literal is a method
      // (https://eslint.org/docs/latest/rules/object-shorthand).
      'object-shorthand': ['error', 'always'],
    },
  },
  // The names each area keeps as keys and member names, each for the format or contract its comment names
  // (docs/STANDARDS.md, the paragraph "Keys and member names", lists them with the reasons). A list shrinks when a format or a contract changes. "Recorded": the golden
  // traces hash it (the entity's own fields, the data of the kinds the scenarios meet, LF.state(), the camera).
  // "Stored": the save writes it (ARCHITECTURE 3.22, 5.1, 5.2).
  ...Object.entries({
    // A platform name: Web Audio's BiquadFilterNode.Q, which Synth's note options name too (ARCHITECTURE 3.10).
    'src/audio': ['Q'],
    // A whole word: Ease.in, the ease-in curve beside out and inOut, as CSS names them.
    'src/core': ['in'],
    'src/game': [
      // Stored: Game.v, hero.xp, hero.cls, a quest's s and n, a room's c, n, nb and h.
      ...['v', 'xp', 'cls', 's', 'n', 'c', 'nb', 'h'],
      // Recorded: the entity's fields (px, py, rx, ry, r, z, t, cd, def), its definition with them (dmg).
      ...['px', 'py', 'rx', 'ry', 'r', 'z', 't', 'cd', 'def', 'dmg'],
      // Recorded: the data of the kinds the scenarios meet (attack slots, the Briarmother's state and art state).
      ...['kb', 'p1', 'p2', 'p3', 'p4', 'qi', 'a', 'wA', 'wT', '_f', 'sq', 'ax', 'ay', 'tx', 'ty'],
      // Recorded: LF.state()'s pz (ARCHITECTURE 3.23), and the trace's own part name g.
      ...['pz', 'g'],
      // Contracts: Hero.e (ARCHITECTURE 3.12) and Save.parse's v (3.22), which dated team scripts read; a cutscene
      // step's do (4.3); the width w beside the h of every format.
      ...['e', 'do', 'w'],
    ],
    'src/gfx': [
      // Recorded: a light's radius r ({ r, color, i }, ARCHITECTURE 3.7, 3.8), the rx and ry the renderer writes on
      // every drawn record, Camera.sx and Camera.sy, and DrawItem.def, the entity's def on every drawn record.
      ...['r', 'rx', 'ry', 'sx', 'sy', 'def'],
    ],
    'src/ui': [
      // A cutscene step's do (ARCHITECTURE 4.3); the parameters of string templates, {of}, {xp} and {cls} (3.20, 4.6).
      ...['do', 'of', 'xp', 'cls'],
      // The HTML heading levels the text styles are named after; a widget's w and h, which LF.state() records.
      ...['h1', 'h2', 'h3', 'w', 'h'],
    ],
    'src/world': [
      // Stored: a room's c, n and nb. Recorded: the drawn record's r, rx, ry and def. Room data: a legend entry's obj
      // (ARCHITECTURE 4.1), which the stored proofs hash.
      ...['c', 'n', 'nb', 'r', 'rx', 'ry', 'def', 'obj'],
    ],
    // The option cls of LF.newGame and State.newGame, which a dated team script passes.
    'tests/golden': ['cls'],
    'tests/e2e': [
      // Stored: Game.v. The game's own w, h, xp, tx and ty, as LF.state() and the bot read them; LF.newGame's cls.
      ...['v', 'w', 'h', 'xp', 'tx', 'ty', 'cls'],
    ],
    'tests/unit': [
      // Stored: the save's fields, as the tests write saves.
      ...['c', 'n', 'nb', 's', 'v', 'xp', 'h', 'cls'],
      // Recorded: the entity's r, rx, ry and cd, the camera's sx and sy. Room data: w, h and a legend entry's obj.
      ...['r', 'rx', 'ry', 'cd', 'sx', 'sy', 'w', 'obj'],
      // A cutscene step's do (ARCHITECTURE 4.3); Web Audio's Q, on the fakes that stand in for its nodes.
      ...['do', 'Q'],
    ],
    // The search's region w, the save's xp, a heading level h2, and play.mjs's --cls (LF.newGame's option); and
    // loadPlaywright()'s pw, which older scripts kept outside this repository read.
    tools: ['w', 'xp', 'h2', 'cls', 'pw'],
  }).map(([area, kept]) => ({
    files: [area === 'tools' ? 'tools/**/*.mjs' : `${area}/**/*.{js,mjs}`],
    rules: { 'no-restricted-syntax': namingSelectors(kept) },
  })),
  // The data folders hold formats only (room files, the story, the music, the world data, the economy table): every
  // key there is a format, so their keys and member names are not checked. Their declared names are.
  {
    files: ['src/world/rooms/**', 'src/story/**', 'src/audio/tracks/**', 'src/world/data/**', 'src/world/economy.js'],
    rules: {
      'no-restricted-syntax': ['error', ...HAND_WRITTEN_CLAMP, ...URL_AS_PATH, FIFTEEN_NAMES, AMERICAN_SPELLING],
    },
  },

  // The in-page half of the playthrough bot is a classic script, not a module.
  {
    files: ['tests/e2e/integration/inpage.js'],
    languageOptions: { sourceType: 'script', globals: globals.browser },
  },

  // Documentation: JSDoc on every exported function, class and constant (rules listed in STANDARDS.md).
  {
    files: ['src/**/*.js', 'tools/**/*.mjs', 'tests/**/*.{js,mjs}'],
    plugins: { jsdoc },
    rules: {
      ...jsdoc.configs['flat/recommended'].rules,
      'jsdoc/require-jsdoc': [
        'error',
        {
          publicOnly: { esm: true },
          require: {
            FunctionDeclaration: true,
            ClassDeclaration: true,
            ArrowFunctionExpression: true,
            FunctionExpression: true,
          },
          contexts: ['ExportNamedDeclaration > VariableDeclaration'],
        },
      ],
      'jsdoc/check-param-names': 'error',
      'jsdoc/check-types': 'error',
      'jsdoc/no-undefined-types': 'error',
      'jsdoc/require-param': 'error',
      'jsdoc/require-returns': 'error',
      'jsdoc/require-throws': 'warn',
      // @testSeam marks a namespace member kept for tests and tools; tools/check-members.mjs reads it
      // (https://github.com/gajus/eslint-plugin-jsdoc/blob/main/docs/rules/check-tag-names.md#definedtags).
      'jsdoc/check-tag-names': ['warn', { definedTags: ['testSeam'] }],
    },
  },
  // The unit tests stand in for the browser with fakes, and their JSDoc names the browser types the fakes stand for
  // (Document, CanvasRenderingContext2D, AudioParam). tsc checks those names against the DOM library
  // (tests/tsconfig.json); here they are declared as types only, not as globals the code may read
  // (https://github.com/gajus/eslint-plugin-jsdoc/blob/main/docs/rules/no-undefined-types.md#definedtypes).
  {
    files: ['tests/unit/**/*.mjs'],
    rules: { 'jsdoc/no-undefined-types': ['error', { definedTypes: Object.keys(globals.browser) }] },
  },
];
