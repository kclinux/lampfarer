#!/usr/bin/env node
/**
 * Builds the game's Player's Guide from `docs/guide/guide.md`, under the names in `tools/lib/product.mjs`.
 *
 * Usage: `node tools/build-guide.mjs`. It takes no flags; any flag is refused with the usage line. It is not an npm
 * script, because the package test pins the script list. Set `SOURCE_DATE_EPOCH` (whole seconds since 1970, UTC) to write that time into the
 * PDF's dates, so that two builds of one commit give the same bytes.
 *
 * Writes `out/guide/<GUIDE_BASE>.html` (one file, images embedded, no scripts, no
 * network requests) and `out/guide/<GUIDE_BASE>.pdf` (US Letter). The PDF is made with
 * the headless browser that the test tools already use. Prints every `[NEED: ...]` gap left in the
 * source. The page is checked with html-validate's recommended rules (`tools/guide.htmlvalidate.json`;
 * the root config is for the hand-formatted page frame of the game) and the build fails on a finding.
 *
 * It depends on two pinned development packages: html-validate for the page check and Playwright's headless
 * Chromium for the PDF. The Markdown is parsed here, with no Markdown package, because the guide is written in a
 * small dialect of its own: headings, paragraphs, bullet and numbered lists, pipe tables, inline code, bold,
 * italic, `[[Key]]` key caps, `{{pagebreak}}`, `![alt](path){w=72}` figures, and `:::kind` blocks
 * (`row`, `pins`, `spoiler`, `tip`, `warn`, `note`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, repoPath } from './lib/util.mjs';
import { TITLE as GAME, GUIDE_TITLE, GUIDE_BASE } from './lib/product.mjs';
import { HtmlValidate, StaticConfigLoader } from 'html-validate';
import { loadPlaywright } from './lib/browser.mjs';
import { readCommandLine } from './lib/cli.mjs';

readCommandLine({ usage: 'node tools/build-guide.mjs', options: {} });

const SRC = path.join(ROOT, 'docs/guide/guide.md');
const OUT_DIR = path.join(ROOT, 'out/guide');
const HTML_RULES = path.join(ROOT, 'tools/guide.htmlvalidate.json');

// ------------------------------------------------------------------ palette (src/gfx/palette.js: UI and hero)
const PALETTE = {
  parchment: '#ecdcb6',
  parchmentDark: '#cbb284',
  page: '#f5ecd3',
  ink: '#2d2230',
  brass: '#86601f',
  brassLight: '#d6b267',
  gold: '#eebb48',
  flame: '#fff2c2',
  ember: '#ff8626',
  danger: '#d63a2b',
  good: '#2e8a4e',
  dim: '#77664f',
  night: '#17121c',
  gloam: '#4b3862',
};

// ------------------------------------------------------------------ markdown (the small dialect of guide.md)

/**
 * Escapes text for use in HTML content or a double-quoted attribute.
 * @param {string} text Plain text.
 * @returns {string} The text with `& < > "` replaced by entities.
 */
const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Makes a heading id: lower case, tags and entities dropped, other runs of characters as `-`.
 * @param {string} text Heading text as written in the Markdown.
 * @returns {string} An id usable in `href="#id"`.
 */
const slug = (text) =>
  text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * Every `[NEED: ...]` gap met while converting, in order; reported at the end of the build.
 * @type {string[]}
 */
const needs = [];

/**
 * Converts the inline Markdown of one line: backtick code, `[[Key]]` key caps, bold, italic, and
 * `[NEED: ...]` gaps (highlighted and recorded in `needs`). Everything else is escaped.
 * @param {string} text One line or paragraph of Markdown.
 * @returns {string} HTML.
 */
function inline(text) {
  // Odd-numbered parts of a split on backticks are code; they are escaped and never reformatted.
  const parts = text.split('`');
  let out = '';
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) {
      out += '<code>' + esc(parts[i]) + '</code>';
      continue;
    }
    let html = esc(parts[i]);
    html = html.replace(/\[\[([^\]]+)\]\]/g, '<kbd>$1</kbd>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(^|[^*\w])\*([^*]+)\*(?![*\w])/g, '$1<em>$2</em>');
    html = html.replace(/\[NEED: ([^\]]*)\]/g, (_match, need) => {
      needs.push(need);
      return '<mark class="need">[NEED: ' + need + ']</mark>';
    });
    out += html;
  }
  return out;
}

/** Image paths met while converting. The value is the data URI, filled in by `embed()`. */
const images = new Map();

/**
 * Makes an `<img>` whose source is a `%%IMG:path%%` placeholder that `fill()` replaces later, so
 * the conversion does not need the browser.
 * @param {string} imagePath Path relative to `docs/guide/`.
 * @param {string} alternativeText Alternative text.
 * @param {string} [extra] Extra attributes, including the leading space.
 * @returns {string} HTML.
 */
function img(imagePath, alternativeText, extra) {
  const key = imagePath.trim();
  if (!images.has(key)) {
    images.set(key, null);
  }
  return '<img src="%%IMG:' + key + '%%" alt="' + esc(alternativeText) + '"' + (extra || '') + '>';
}

/**
 * Converts a pipe table. The second line (the `---` row) is skipped; an all-empty header row
 * produces a table without a header. A table of more than 11 body rows may break across pages.
 * @param {string[]} lines The table's lines, each starting with `|`.
 * @returns {string} HTML.
 */
function parseTable(lines) {
  const cells = (/** @type {string} */ line) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());
  const head = cells(lines[0]);
  const rows = lines.slice(2).map(cells);
  const emptyHead = head.every((cell) => cell === '');
  let html = '<table>';
  if (!emptyHead) {
    html += '<thead><tr>' + head.map((cell) => '<th>' + inline(cell) + '</th>').join('') + '</tr></thead>';
  }
  html +=
    '<tbody>' +
    rows.map((row) => '<tr>' + row.map((cell) => '<td>' + inline(cell) + '</td>').join('') + '</tr>').join('') +
    '</tbody></table>';
  return '<div class="tablewrap' + (rows.length > 11 ? ' long' : '') + '">' + html + '</div>';
}

// Layout that depends on numbers in the text (figure widths, pin positions) is given as classes with generated rules,
// not style attributes, so the page keeps all its styling in its one style sheet. Class name to declarations.
const layoutRules = new Map();

/**
 * Returns a class whose generated rule holds the given declarations, making the rule on first use.
 * @param {string} name The class name.
 * @param {string} declarations The CSS declarations, such as `width:72%`.
 * @returns {string} The class name.
 */
function layoutClass(name, declarations) {
  layoutRules.set(name, declarations);
  return name;
}

/**
 * Reads a percentage written in a `:::pins` line.
 * @param {string} text The number as written, such as `12.5`.
 * @param {string} line The whole line, for the error message.
 * @returns {string} The same number.
 * @throws {Error} When the text is not a plain number.
 */
function percent(text, line) {
  if (!/^\d+(\.\d+)?$/.test(text || '')) throw new Error('a :::pins line needs numbers for left% and top%: ' + line);
  return text;
}

/**
 * Makes a captioned figure.
 * @param {string} alternativeText Alternative text, also used as the caption.
 * @param {string} src Image path relative to `docs/guide/`.
 * @param {string} [width] Width in percent, from `{w=72}`.
 * @returns {string} HTML.
 */
function figure(alternativeText, src, width) {
  const classAttribute = width ? ' class="' + layoutClass('w' + width, 'width:' + width + '%') + '"' : '';
  return (
    '<figure' +
    classAttribute +
    '>' +
    img(src, alternativeText) +
    '<figcaption>' +
    inline(alternativeText) +
    '</figcaption></figure>'
  );
}

/**
 * Collects consecutive lines that match a pattern, starting at `start`.
 * @param {string[]} lines All lines.
 * @param {number} start First line to take (it must match).
 * @param {RegExp} pattern The pattern each taken line must match.
 * @returns {{taken: string[], next: number}} The lines taken and the index after them.
 */
function takeWhile(lines, start, pattern) {
  const taken = [];
  let next = start;
  while (next < lines.length && pattern.test(lines[next])) {
    taken.push(lines[next++]);
  }
  return { taken, next };
}

/**
 * Converts a `:::row` block: figures side by side. Lines that are not images are dropped.
 * @param {string[]} body The block's lines.
 * @returns {string} HTML.
 */
function rowHtml(body) {
  return (
    '<div class="row">' +
    body
      .filter((line) => line.trim())
      .map((line) => {
        const match = /^!\[([^\]]*)\]\(([^)]+)\)/.exec(line.trim());
        return match
          ? '<figure>' + img(match[2], match[1]) + '<figcaption>' + inline(match[1]) + '</figcaption></figure>'
          : '';
      })
      .join('') +
    '</div>'
  );
}

/**
 * Converts a `:::pins <image>` block: a screenshot with numbered labels and a legend. Each body
 * line is `number | left% | top% | description`.
 * @param {string} imagePath Screenshot path relative to `docs/guide/`.
 * @param {string[]} body The block's lines.
 * @returns {string} HTML.
 */
function pinsHtml(imagePath, body) {
  const pins = body.filter((line) => line.trim()).map((line) => line.split('|').map((cell) => cell.trim()));
  const pinClass = (/** @type {string[]} */ pin) => {
    const left = percent(pin[1], pin.join(' | ')),
      top = percent(pin[2], pin.join(' | '));
    return layoutClass('at-' + (left + '-' + top).replace(/\./g, '_'), 'left:' + left + '%;top:' + top + '%');
  };
  return (
    '<div class="pinfig"><div class="pinimg">' +
    img(imagePath, 'Screenshot with numbered labels') +
    pins.map((pin) => '<span class="pin ' + pinClass(pin) + '">' + pin[0] + '</span>').join('') +
    '</div>' +
    '<ol class="pinlist">' +
    pins.map((pin) => '<li value="' + pin[0] + '">' + inline(pin.slice(3).join('|')) + '</li>').join('') +
    '</ol></div>'
  );
}

/**
 * Converts a `:::kind` block (`row`, `pins`, `spoiler`, or a box: `tip`, `warn`, anything else is
 * a note) into HTML. Spoilers carry a `%%OPEN%%` marker that the caller fills in: empty for the
 * web page, ` open` for the PDF.
 * @param {string} kind The word after `:::`.
 * @param {string} restOfLine The rest of the opening line.
 * @param {string[]} body The lines up to the closing `:::`.
 * @returns {string} HTML.
 */
function containerHtml(kind, restOfLine, body) {
  if (kind === 'row') {
    return rowHtml(body);
  }
  if (kind === 'pins') {
    return pinsHtml(restOfLine, body);
  }
  if (kind === 'spoiler') {
    const text = restOfLine.replace(/^SPOILER:\s*/, '');
    return (
      '<details class="spoiler"%%OPEN%%><summary><span class="tag">Spoiler</span> ' +
      inline(text) +
      '</summary><div class="inner">' +
      blocks(body, null) +
      '</div></details>'
    );
  }
  const label = kind === 'tip' ? 'Tip' : kind === 'warn' ? 'Careful' : 'Note';
  // A box is an aside to the text around it, which is ARIA's `note` role. It is not a landmark (<aside>): a page
  // with many tips would have many landmarks of one kind and no way to tell them apart.
  return (
    '<div class="box ' +
    kind +
    '" role="note"><div class="boxtitle">' +
    inline(restOfLine || label) +
    '</div>' +
    blocks(body, null) +
    '</div>'
  );
}

/**
 * Tries to read one non-paragraph block (heading, page break, figure, table, `:::` block, list)
 * that starts at line `start`.
 * @param {string[]} lines All lines.
 * @param {number} start The line to read.
 * @param {{title: string, id: string}[]|null} headings Receives each `##` heading, for the contents page;
 *   null inside boxes and spoilers.
 * @returns {{html: string, next: number}|null} The HTML and the next line, or null when the line
 *   is ordinary paragraph text.
 */
function readBlock(lines, start, headings) {
  const line = lines[start];
  let match;
  // Level-1 headings never reach here: convert() splits the file into chapters on them first.
  if ((match = /^(#{2,3}) (.*)$/.exec(line))) {
    const level = match[1].length;
    const text = match[2];
    const id = slug(text);
    if (level === 2 && headings) {
      headings.push({ title: text, id });
    }
    return { html: '<h' + level + ' id="' + id + '">' + inline(text) + '</h' + level + '>', next: start + 1 };
  }
  if (/^\{\{pagebreak\}\}\s*$/.test(line)) {
    return { html: '<div class="pagebreak"></div>', next: start + 1 };
  }
  if ((match = /^!\[([^\]]*)\]\(([^)]+)\)(?:\{w=(\d+)\})?\s*$/.exec(line))) {
    return { html: figure(match[1], match[2], match[3]), next: start + 1 };
  }
  if (/^\|/.test(line)) {
    const { taken, next } = takeWhile(lines, start, /^\|/);
    return { html: parseTable(taken), next };
  }
  if ((match = /^:::(\w+)\s*(.*)$/.exec(line))) {
    const body = [];
    let next = start + 1;
    while (next < lines.length && !/^:::\s*$/.test(lines[next])) {
      body.push(lines[next++]);
    }
    return { html: containerHtml(match[1], match[2].trim(), body), next: next + 1 };
  }
  if (/^\s*- /.test(line)) {
    const { taken, next } = takeWhile(lines, start, /^\s*- /);
    const items = taken.map((listLine) => listLine.replace(/^\s*- /, ''));
    return { html: '<ul>' + items.map((item) => '<li>' + inline(item) + '</li>').join('') + '</ul>', next };
  }
  if (/^\s*\d+\. /.test(line)) {
    const { taken, next } = takeWhile(lines, start, /^\s*\d+\. /);
    const items = taken.map((listLine) => listLine.replace(/^\s*\d+\. /, ''));
    return { html: '<ol>' + items.map((item) => '<li>' + inline(item) + '</li>').join('') + '</ol>', next };
  }
  return null;
}

/**
 * Converts a run of Markdown lines into HTML blocks. Consecutive text lines join into one
 * paragraph; a blank line ends it.
 * @param {string[]} lines The lines to convert.
 * @param {{title: string, id: string}[]|null} headings Receives each `##` heading (see `readBlock`).
 * @returns {string} HTML.
 */
function blocks(lines, headings) {
  let html = '';
  let cursor = 0;
  /** @type {string[]} */
  const paragraph = [];
  const flush = () => {
    if (paragraph.length) {
      html += '<p>' + inline(paragraph.join(' ')) + '</p>';
      paragraph.length = 0;
    }
  };
  while (cursor < lines.length) {
    if (/^\s*$/.test(lines[cursor])) {
      flush();
      cursor++;
      continue;
    }
    const block = readBlock(lines, cursor, headings);
    if (block) {
      flush();
      html += block.html;
      cursor = block.next;
    } else {
      paragraph.push(lines[cursor].trim());
      cursor++;
    }
  }
  flush();
  return html;
}

/**
 * Converts the whole guide. Each `# ` heading starts a chapter; lines before the first one are
 * ignored. HTML comments are removed first.
 * @param {string} markdown The guide's Markdown source.
 * @returns {{number: number, title: string, id: string, body: string, h2: {title: string, id: string}[]}[]}
 *   One entry per chapter, numbered from 1.
 */
function convert(markdown) {
  const lines = markdown.replace(/<!--[\s\S]*?-->/g, '').split('\n');
  /** @type {{ title: string, lines: string[] }[]} */
  const chunks = [];
  /** @type {{ title: string, lines: string[] } | null} */
  let section = null;
  for (const line of lines) {
    const match = /^# (.*)$/.exec(line);
    if (match) {
      section = { title: match[1], lines: [] };
      chunks.push(section);
    } else if (section) {
      section.lines.push(line);
    }
  }
  return chunks.map((chunk, index) => {
    /** @type {{ title: string, id: string }[]} */
    const headings = [];
    const body = blocks(chunk.lines, headings);
    return { number: index + 1, title: chunk.title, id: slug(chunk.title), body, h2: headings };
  });
}

// ------------------------------------------------------------------ styles
/**
 * The guide's one style sheet, for the screen and for print. Colors come from `PALETTE`. The `@page`
 * rules set US Letter, the page numbers, and no numbers on the cover and contents pages.
 */
const CSS = `
:root { --page:${PALETTE.page}; --ink:${PALETTE.ink}; --brass:${PALETTE.brass}; --brassL:${PALETTE.brassLight}; --gold:${PALETTE.gold}; --parch:${PALETTE.parchment}; --parchD:${PALETTE.parchmentDark}; --night:${PALETTE.night}; --dim:${PALETTE.dim}; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; background: var(--page); }
body { margin: 0; color: var(--ink); background: var(--page);
  font-family: Palatino, 'Palatino Linotype', 'Book Antiqua', Charter, 'Bitstream Charter', Georgia, 'Liberation Serif', serif;
  font-size: 11pt; line-height: 1.5; font-variant-numeric: oldstyle-nums; hyphens: manual; }
.wrap { max-width: 7.1in; margin: 0 auto; }
@media screen { .wrap { padding: 0 20px 60px; max-width: 800px; } body { font-size: 17px; } }
h1, h2, h3 { font-family: inherit; color: var(--ink); line-height: 1.2; }
h2 { font-size: 17pt; margin: 1.5em 0 .5em; color: var(--brass); border-bottom: 1.5px solid var(--parchD); padding-bottom: .15em; break-after: avoid; }
h3 { font-size: 12.5pt; margin: 1.2em 0 .4em; color: var(--ink); letter-spacing: .02em; break-after: avoid; }
p { margin: 0 0 .8em; orphans: 3; widows: 3; }
ul, ol { margin: 0 0 .9em; padding-left: 1.4em; }
li { margin: 0 0 .3em; }
li::marker { color: var(--brass); }
strong { color: #1c1420; }
code { font-family: 'JetBrains Mono', Menlo, Consolas, 'Liberation Mono', monospace; font-size: .86em; background: rgba(134,96,31,.12); padding: .05em .3em; border-radius: 3px; }
kbd { display: inline-block; font-family: inherit; font-weight: 700; font-size: .82em; line-height: 1; padding: .22em .5em .26em; margin: 0 .05em;
  background: var(--parch); color: var(--ink); border: 1.2px solid var(--brass); border-bottom-width: 2.5px; border-radius: 5px; white-space: nowrap; font-variant-numeric: lining-nums; }
mark.need { background: #ffe14d; color: #5a0000; font-weight: 700; padding: 0 .25em; border-radius: 3px; }
a { color: var(--brass); }

/* chapters */
.chapter { break-before: page; }
.chapter > h1 { margin: 0 0 .8em; padding: 1.6em 0 .55em; font-size: 28pt; font-weight: 700; color: var(--ink); position: relative; }
.chapter > h1 .num { display: block; font-size: 10pt; letter-spacing: .28em; text-transform: uppercase; color: var(--brass); font-weight: 700; margin-bottom: .35em; }
.chapter > h1::after { content: ''; display: block; height: 14px; margin-top: .45em;
  background: linear-gradient(var(--brass), var(--brass)) left 50% / calc(50% - 14px) 2px no-repeat,
              linear-gradient(var(--brass), var(--brass)) right 50% / calc(50% - 14px) 2px no-repeat; }
.chapter > h1::before { content: ''; position: absolute; left: calc(50% - 6px); bottom: 3px; width: 12px; height: 12px; background: var(--gold); border: 1.5px solid var(--brass); transform: rotate(45deg); }
.chapter > h1 { break-after: avoid; }
.chapter > h1 + p strong:first-child { font-size: 1.3em; }

/* tables */
.tablewrap { margin: .6em 0 1.1em; overflow-x: auto; break-inside: avoid; }
.tablewrap.long { break-inside: auto; }
table { width: 100%; border-collapse: collapse; font-size: .92em; line-height: 1.38; }
th, th strong { color: var(--parch); }
th { background: var(--night); text-align: left; padding: .45em .65em; font-weight: 700; }
td { padding: .42em .65em; vertical-align: top; border-bottom: 1px solid rgba(134,96,31,.28); }
tbody tr:nth-child(odd) td { background: rgba(236,220,182,.55); }
tr { break-inside: avoid; }
td:first-child { font-weight: 700; }

/* figures */
figure { margin: 1em auto 1.2em; text-align: center; break-inside: avoid; }
figure img { display: block; width: 100%; height: auto; border: 2px solid var(--brass); border-radius: 5px; box-shadow: 0 3px 10px rgba(45,34,48,.35); background: var(--night); }
figcaption { font-size: .85em; font-style: italic; color: var(--dim); margin-top: .5em; }
.row { display: flex; gap: .9em; justify-content: center; align-items: flex-start; margin: 1em 0 1.2em; break-inside: avoid; }
.row figure { flex: 1 1 0; margin: 0; min-width: 0; }
.pinfig { margin: 1em 0 1.3em; break-inside: avoid; }
.pinimg { position: relative; width: 76%; margin: 0 auto; }
.pinimg img { display: block; width: 100%; border: 2px solid var(--brass); border-radius: 5px; box-shadow: 0 3px 10px rgba(45,34,48,.35); }
.pin { position: absolute; width: 1.7em; height: 1.7em; margin: -.85em 0 0 -.85em; border-radius: 50%; background: var(--gold); color: var(--ink);
  border: 2px solid var(--night); font-weight: 700; font-size: .78em; line-height: 1.45em; text-align: center; box-shadow: 0 1px 4px rgba(0,0,0,.6); font-variant-numeric: lining-nums; }
.pinlist { list-style: none; counter-reset: none; padding: 0; margin: .9em 0 0; display: grid; grid-template-columns: 1fr 1fr; gap: .25em 1.4em; font-size: .9em; }
.pinlist li { position: relative; padding-left: 2em; margin: 0; }
.pinlist li::before { content: attr(value); position: absolute; left: 0; top: .1em; width: 1.5em; height: 1.5em; border-radius: 50%; background: var(--gold); border: 1.5px solid var(--night);
  text-align: center; font-weight: 700; font-size: .85em; line-height: 1.4em; font-variant-numeric: lining-nums; }

/* boxes */
.box { margin: 1em 0 1.2em; padding: .65em 1em .5em; border-radius: 6px; border: 1.5px solid var(--brass); background: var(--parch); break-inside: avoid; }
.box p:last-child, .box ul:last-child { margin-bottom: .3em; }
.boxtitle { font-weight: 700; font-size: .78em; letter-spacing: .16em; text-transform: uppercase; color: var(--brass); margin-bottom: .3em; }
.box.tip { border-left: 7px solid var(--gold); }
.box.warn { border-color: ${PALETTE.danger}; border-left: 7px solid ${PALETTE.danger}; background: #f4dcc6; }
.box.warn .boxtitle { color: ${PALETTE.danger}; }
.box.note { border-left: 7px solid var(--brass); }
details.spoiler { margin: 1em 0; border: 1.5px solid ${PALETTE.gloam}; border-radius: 6px; background: #e9e0ee; break-inside: avoid; overflow: hidden; }
details.spoiler summary { cursor: pointer; padding: .5em .9em; font-weight: 700; background: ${PALETTE.gloam}; color: #f3eaf8; list-style-position: inside; }
details.spoiler summary .tag { display: inline-block; background: ${PALETTE.danger}; color: #fff; font-size: .68em; letter-spacing: .16em; text-transform: uppercase; padding: .15em .6em; border-radius: 3px; margin-right: .5em; vertical-align: .1em; }
details.spoiler .inner { padding: .7em 1em .3em; }
.pagebreak { break-after: page; }

/* cover */
.cover { background: var(--night); color: var(--parch); text-align: center; position: relative; overflow: hidden; }
.cover .glow { position: absolute; inset: 0; background: radial-gradient(circle at 50% 38%, rgba(255,194,71,.26), rgba(255,134,38,.08) 40%, rgba(23,18,28,0) 70%); }
.cover .inner { position: relative; padding: .75in .7in .6in; height: 100%; display: flex; flex-direction: column; align-items: center; }
.cover .kicker { font-size: 10pt; letter-spacing: .42em; text-transform: uppercase; color: var(--brassL); margin-top: .25in; }
.cover h1 { font-size: 66pt; line-height: 1; margin: .12em 0 .08em; color: var(--gold); font-weight: 700; text-shadow: 0 3px 0 rgba(0,0,0,.45), 0 0 34px rgba(255,194,71,.35); }
.cover .tag { font-style: italic; font-size: 16pt; color: var(--flame, #fff2c2); margin-bottom: .35in; }
.cover .shot { width: 100%; border: 3px solid var(--brass); border-radius: 6px; box-shadow: 0 0 0 1px #000, 0 10px 30px rgba(0,0,0,.6); }
.cover .guide { margin-top: .4in; font-size: 26pt; letter-spacing: .12em; text-transform: uppercase; color: var(--parch); font-weight: 700; }
.cover .rule { width: 2.2in; height: 14px; margin: .22in auto; background: linear-gradient(var(--brass), var(--brass)) left 50% / 42% 2px no-repeat, linear-gradient(var(--brass), var(--brass)) right 50% / 42% 2px no-repeat; position: relative; }
.cover .rule::after { content: ''; position: absolute; left: calc(50% - 6px); top: 1px; width: 12px; height: 12px; background: var(--gold); border: 1.5px solid var(--brass); transform: rotate(45deg); }
.cover .made { margin-top: auto; font-size: 11pt; color: var(--brassL); }
.cover .ver { font-size: 10.5pt; margin-top: .1in; color: var(--parchD); letter-spacing: .08em; }

/* contents */
.toc { break-before: page; break-after: avoid; }
.toc h1 { font-size: 28pt; margin: 0 0 .6em; padding-top: 1.1em; }
.toc ol { list-style: none; padding: 0; margin: 0; }
.toc > ol > li { margin: 0 0 .85em; }
.toc a { color: var(--ink); text-decoration: none; }
.toc .top { display: flex; align-items: baseline; font-size: 13pt; font-weight: 700; }
.toc .top .num { width: 2em; color: var(--brass); }
.toc .top .dots { flex: 1; border-bottom: 1.5px dotted var(--parchD); margin: 0 .5em; transform: translateY(-.25em); }
.toc .top .pg { color: var(--brass); font-variant-numeric: lining-nums; }
.toc .subs { margin: .15em 0 0 2em; font-size: 9.5pt; color: var(--dim); line-height: 1.45; }
.toc .subs a { color: var(--dim); }
.toc .subs span.sep { color: var(--brassL); padding: 0 .35em; }

@media screen {
  .cover { min-height: 100vh; }
  .cover .inner { min-height: 100vh; }
  .cover h1 { font-size: 58px; }
  .chapter > h1 { font-size: 34px; }
  .pagebreak { display: none; }
  .toc { padding-top: 10px; }
}
@media print {
  details.spoiler > summary { list-style: none; }
}

@page { size: 8.5in 11in; margin: 0.8in 0.85in 0.85in; background: ${PALETTE.page};
  @bottom-center { content: counter(page); font-family: Palatino, 'Palatino Linotype', 'Book Antiqua', Charter, 'Bitstream Charter', Georgia, serif; font-size: 9pt; color: ${PALETTE.brass}; }
  @bottom-left { content: "${GUIDE_TITLE}"; font-family: Palatino, 'Palatino Linotype', 'Book Antiqua', Charter, 'Bitstream Charter', Georgia, serif; font-size: 8pt; color: ${PALETTE.dim}; letter-spacing: .08em; }
}
@page cover { margin: 0; background: ${PALETTE.night}; @bottom-center { content: none; } @bottom-left { content: none; } }
@page toc { @bottom-center { content: none; } @bottom-left { content: none; } }
.cover { page: cover; }
.toc { page: toc; }
@media print { .cover { width: 8.5in; height: 11in; break-after: page; } .cover .inner { min-height: 0; height: 11in; } }
`;

// ------------------------------------------------------------------ assembling
/**
 * Makes the cover page.
 * @param {string} version The game version shown on the cover, or a `[NEED: version]` gap.
 * @returns {string} HTML.
 */
function coverHtml(version) {
  return (
    '<section class="cover"><div class="glow"></div><div class="inner">' +
    '<div class="kicker">A top-down fantasy adventure</div><h1>' +
    esc(GAME) +
    '</h1><div class="tag">Carry the flame. Come home.</div>' +
    img('img/title.png', 'The ' + GAME + ' title screen', ' class="shot"') +
    '<div class="rule"></div><div class="guide">Player\u2019s Guide</div><div class="ver">' +
    inline('Version ' + version) +
    '</div>' +
    '<div class="made">Made by Kyle and his team of AI assistants</div></div></section>'
  );
}

/**
 * Makes the contents page.
 * @param {{number: number, id: string, title: string, h2: {id: string, title: string}[]}[]} chapters
 *   The converted chapters.
 * @param {(string | number)[] | null} pages The start page of each chapter (or a placeholder of the same width),
 *   or null for the web page, which has no page numbers.
 * @returns {string} HTML.
 */
function contentsHtml(chapters, pages) {
  return (
    '<nav class="toc"><h1>Contents</h1><ol>' +
    chapters
      .map((chapter) => {
        const subsections = chapter.h2
          .map((heading) => '<a href="#' + heading.id + '">' + inline(heading.title) + '</a>')
          .join('<span class="sep">\u00b7</span>');
        return (
          '<li><a class="top" href="#' +
          chapter.id +
          '"><span class="num">' +
          chapter.number +
          '</span><span>' +
          inline(chapter.title) +
          '</span>' +
          (pages ? '<span class="dots"></span><span class="pg">' + pages[chapter.number - 1] + '</span>' : '') +
          '</a>' +
          (subsections ? '<div class="subs">' + subsections + '</div>' : '') +
          '</li>'
        );
      })
      .join('') +
    '</ol></nav>'
  );
}

/**
 * Wraps one converted chapter in its section and heading.
 * @param {{number: number, id: string, title: string, body: string}} chapter The chapter.
 * @returns {string} HTML.
 */
function chapterHtml(chapter) {
  return (
    '<section class="chapter" id="' +
    chapter.id +
    '"><h1><span class="num">Chapter ' +
    chapter.number +
    '</span>' +
    inline(chapter.title) +
    '</h1>' +
    chapter.body +
    '</section>'
  );
}

/**
 * Wraps the cover and the body in a complete HTML document with the style sheet inlined.
 * @param {string} cover The cover section.
 * @param {string} inner The contents and chapters.
 * @returns {string} The document.
 */
function page(cover, inner) {
  return (
    '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' +
    esc(GUIDE_TITLE) +
    '</title><style>' +
    CSS +
    [...layoutRules].map(([name, declarations]) => '.' + name + '{' + declarations + '}').join('') +
    '</style></head><body>' +
    cover +
    '<div class="wrap">' +
    inner +
    '</div></body></html>\n'
  );
}

// ------------------------------------------------------------------ images
/**
 * Reads every image the text used and stores it in `images` as a data URI. A PNG over 250 kB
 * is re-encoded as a JPEG at quality 0.92 when that is smaller; the browser does the re-encoding.
 * @param {import('playwright').Browser} browser A running browser.
 * @returns {Promise<void>}
 * @throws {Error} When an image file does not exist.
 */
async function embed(browser) {
  const ctx = await browser.newContext();
  const browserPage = await ctx.newPage();
  await browserPage.setContent('<canvas id="c"></canvas>');
  for (const key of [...images.keys()]) {
    const file = path.join(ROOT, 'docs/guide', key);
    if (!fs.existsSync(file)) throw new Error('missing image ' + repoPath(file));
    const buf = fs.readFileSync(file);
    let uri = 'data:image/png;base64,' + buf.toString('base64');
    if (buf.length > 250000) {
      // big scene shots: a high-quality JPEG at the same size keeps the file small
      const jpg = await browserPage.evaluate(async (pngUri) => {
        const image = new Image();
        image.src = pngUri;
        await image.decode();
        const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('c'));
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const canvasContext = canvas.getContext('2d');
        if (!canvasContext) throw new Error('the page canvas has no 2D context');
        canvasContext.drawImage(image, 0, 0);
        return canvas.toDataURL('image/jpeg', 0.92);
      }, uri);
      if (jpg.length < uri.length) uri = jpg;
    }
    images.set(key, uri);
  }
  await ctx.close();
}
/**
 * Replaces the `%%IMG:path%%` placeholders with the data URIs held in `images`.
 * @param {string} html HTML with placeholders.
 * @returns {string} HTML with the images embedded.
 */
const fill = (html) => html.replace(/%%IMG:([^%]+)%%/g, (_match, name) => images.get(name));

// ------------------------------------------------------------------ PDF
/**
 * Blanks the Creator and Producer fields of a PDF with spaces of the same length, and, when
 * `SOURCE_DATE_EPOCH` is set, writes that time into the CreationDate and ModDate fields, so that two
 * builds of one commit give the same bytes. Every change keeps its field's length, so no offset in
 * the file moves.
 * @param {Buffer} buf The PDF bytes.
 * @returns {Buffer} The PDF bytes without the browser's name, and with fixed dates when asked.
 */
function scrubInfo(buf) {
  let text = buf.toString('latin1');
  text = text.replace(
    /\/(Creator|Producer) \(([^)]*)\)/g,
    (_match, key, value) => '/' + key + ' (' + ' '.repeat(value.length) + ')',
  );
  // SOURCE_DATE_EPOCH is the usual way to pin a build's time: whole seconds since 1970, UTC
  // (https://reproducible-builds.org/specs/source-date-epoch/). A date of another length is left as
  // it is, because replacing it would move every offset after it.
  const epoch = process.env.SOURCE_DATE_EPOCH;
  if (epoch && /^\d+$/.test(epoch)) {
    const date = 'D:' + new Date(Number(epoch) * 1000).toISOString().slice(0, 19).replace(/[-T:]/g, '') + "+00'00'";
    text = text.replace(/\/(CreationDate|ModDate) \((D:[^)]*)\)/g, (match, key, value) =>
      value.length === date.length ? '/' + key + ' (' + date + ')' : match,
    );
  }
  return Buffer.from(text, 'latin1');
}

/**
 * Counts the pages of a PDF by its `/Type /Page` objects.
 * @param {Buffer} buf The PDF bytes.
 * @returns {number} The page count.
 */
function pageCount(buf) {
  return (buf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
}

/**
 * Checks the web page with the guide's html-validate rules.
 * @param {string} htmlText The page.
 * @returns {Promise<void>}
 * @throws {Error} When the page has a finding; each one is printed first.
 */
async function validate(htmlText) {
  const config = JSON.parse(fs.readFileSync(HTML_RULES, 'utf8'));
  const report = await new HtmlValidate(new StaticConfigLoader(config)).validateString(htmlText, GUIDE_BASE + '.html');
  const messages = report.results.flatMap((result) => result.messages);
  for (const message of messages) {
    console.log('guide: html ' + message.line + ':' + message.column + ' ' + message.ruleId + ' ' + message.message);
  }
  if (messages.length) {
    throw new Error(messages.length + ' html-validate finding(s) in the page (' + repoPath(HTML_RULES) + ')');
  }
}

/**
 * Builds the web page and the PDF, and prints their sizes and any `[NEED]` gaps.
 * @returns {Promise<void>}
 * @throws {Error} When an image is missing, the page would make a network request, or the page does not validate.
 */
async function main() {
  const markdown = fs.readFileSync(SRC, 'utf8');
  const chapters = convert(markdown);
  // The guide states its version in a sentence of its own ("<title> version 1.2.3."); the cover shows it.
  const versionMatch = new RegExp(GAME + ' version (\\[NEED: version\\]|\\d+(?:\\.\\d+)*)').exec(markdown);
  const version = versionMatch ? versionMatch[1] : '[NEED: version]';
  const { pw: playwright } = loadPlaywright();
  const browser = await playwright.chromium.launch();
  try {
    await embed(browser);
    fs.mkdirSync(OUT_DIR, { recursive: true });

    // 1. The web page: spoilers closed, no page numbers in the contents.
    const uniqueNeeds = [...new Set(needs)];
    const cover = coverHtml(version);
    const htmlText = fill(
      page(cover, contentsHtml(chapters, null) + chapters.map(chapterHtml).join('')).replace(/%%OPEN%%/g, ''),
    );
    if (/https?:|src="(?!data:)/i.test(htmlText.replace(/<style>[\s\S]*?<\/style>/, ''))) {
      throw new Error('the page would make a network request');
    }
    fs.writeFileSync(path.join(OUT_DIR, GUIDE_BASE + '.html'), htmlText);
    await validate(htmlText);

    // 2. The PDF: spoilers open. Every chapter starts on a new page, so the page where chapter k starts is one more
    //    than the page count of the book cut off after chapter k-1. Page 1 is the cover and page 2 the contents.
    const pdfOptions = {
      format: 'Letter',
      printBackground: true,
      preferCSSPageSize: true,
      outline: true,
      tagged: true,
    };
    const ctx = await browser.newContext();
    const browserPage = await ctx.newPage();
    /** @type {(upto: number, pages: (string | number)[]) => Promise<Buffer>} */
    const render = async (upto, pages) => {
      const body = contentsHtml(chapters, pages) + chapters.slice(0, upto).map(chapterHtml).join('');
      await browserPage.setContent(fill(page(cover, body).replace(/%%OPEN%%/g, ' open')), { waitUntil: 'load' });
      return browserPage.pdf(pdfOptions);
    };
    const blank = chapters.map(() => '00');
    const first = [3];
    for (let k = 1; k < chapters.length; k++) first.push(pageCount(await render(k, blank)) + 1);
    const pdfRaw = await render(chapters.length, first);
    const pdf = scrubInfo(pdfRaw);
    fs.writeFileSync(path.join(OUT_DIR, GUIDE_BASE + '.pdf'), pdf);
    await ctx.close();
    const total = pageCount(pdf);
    console.log(
      'guide: ' +
        repoPath(path.join(OUT_DIR, GUIDE_BASE + '.html')) +
        '  ' +
        (htmlText.length / 1048576).toFixed(2) +
        ' MB',
    );
    console.log(
      'guide: ' +
        repoPath(path.join(OUT_DIR, GUIDE_BASE + '.pdf')) +
        '  ' +
        total +
        ' pages, ' +
        (pdf.length / 1048576).toFixed(2) +
        ' MB',
    );
    console.log('guide: chapters start on pages ' + first.join(' '));
    if (uniqueNeeds.length) {
      console.log('guide: ' + uniqueNeeds.length + ' [NEED] gap(s) left in the text:');
      for (const need of uniqueNeeds) console.log('  - ' + need);
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error('build-guide: ' + error.message);
  process.exit(1);
});
