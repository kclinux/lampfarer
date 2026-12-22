// The build and test tooling: tools/build.mjs, the gate's checks and the tools' shared safety rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeHtml, checkHtml, policy, checkReleaseInputs, clearOwnOutput } from '../../tools/build.mjs';
import { listContent, parseSets, SET_NAMES } from '../../tools/lib/content-list.mjs';
import { preflight } from '../../tools/lib/preflight.mjs';
import { checkMp3, findTag, id3v1Near, silentMp3, MUSIC_MAX, VOICE_MAX } from '../../tools/lib/mp3.mjs';
import { checkReleaseBytes } from '../../tools/check-forbidden.mjs';
import { verifyManifest } from '../../tools/lib/manifest.mjs';
import { safeOut, sha256hex, ROOT } from '../../tools/lib/util.mjs';
import { contentPlugin, KERNEL_FILES } from '../../tools/content-plugin.mjs';
import { TITLE, STEM, RELEASE_PAGE, DEBUG_PAGE, GUIDE_TITLE, GUIDE_BASE } from '../../tools/lib/product.mjs';
import { Registry } from '../../src/core/registry.js';
import { build as esbuild } from 'esbuild';

const TEMPLATE = fs.readFileSync(path.join(ROOT, 'tools/template.html'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'tools/style.css'), 'utf8').trim();
function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'lf-unit-'));
}
/**
 * The reason a sound file is refused: a failed test when it is taken instead.
 * @param {string | null} why what checkMp3 answered: null for a file it takes
 * @returns {string} the reason
 */
function reason(why) {
  assert.ok(why !== null, 'the file is refused');
  return why;
}

test('makeHtml: the policy carries the hashes of the exact bytes, and checkHtml proves it from the file', () => {
  const { html, csp } = makeHtml(TEMPLATE, CSS, 'var a="</script><!--x";');
  assert.ok(!/<\/script><!--/.test(html));
  assert.ok(html.includes('var a="<\\/script><\\!--x";'));
  assert.ok(csp.startsWith("default-src 'none'; script-src 'sha256-"));
  assert.ok(csp.includes("connect-src 'none'") && csp.includes("media-src 'self'") && !csp.includes('unsafe'));
  assert.deepEqual(checkHtml(Buffer.from(html, 'latin1')), []);
  const script = csp.match(/script-src 'sha256-([^']+)'/),
    style = csp.match(/style-src 'sha256-([^']+)'/);
  assert.ok(script && style, 'the policy names both hashes');
  assert.equal(csp, policy(script[1], style[1]));
});

test('checkHtml: a changed script, a second script, an on* attribute, a stray byte all fail', () => {
  const { html } = makeHtml(TEMPLATE, CSS, 'var a=1;');
  const bad = (/** @type {string} */ text) => checkHtml(Buffer.from(text, 'latin1')).length > 0;
  assert.ok(bad(html.replace('var a=1;', 'var a=2;')), 'script changed after hashing');
  assert.ok(bad(html.replace('</body>', '<script>x</script></body>')));
  assert.ok(bad(html.replace('<canvas ', '<canvas onclick="x" ')));
  assert.ok(bad(html.replace('<canvas ', '<canvas style="x" ')));
  assert.ok(bad(html.replace('<title>', '<link rel="x" href="y"><title>')));
  assert.ok(bad(html.replace(TITLE + '</title>', TITLE + '\u00e9</title>')));
  assert.ok(bad(html.replace(/<meta charset="utf-8"\s*\/?>\s*/, '')), 'charset must come first, then the policy');
  assert.ok(bad(html.replace('<html', '<!-- a second comment --><html')), 'one comment only before the html tag');
  assert.ok(bad(html.replace('<head>', '<head><!-- x -->')), 'and none between the head tag and the charset tag');
});

test('the page opens with the doctype and then the copyright notice, which the page check accepts', () => {
  const { html } = makeHtml(TEMPLATE, CSS, 'var a=1;');
  const notice =
    '<!-- ' +
    TITLE +
    '. Copyright (c) 2026 Agentic Plumb Line, LLC. All rights reserved. Free to play; see LICENSE. -->';
  assert.ok(html.startsWith('<!doctype html>\n' + notice + '\n<html lang="en">'), html.slice(0, 200));
  assert.deepEqual(checkHtml(Buffer.from(html, 'latin1')), []);
  assert.deepEqual(checkHtml(Buffer.from(html.replace(notice + '\n', ''), 'latin1')), [], 'a page without it passes');
});

test("tools/lib/product.mjs: the stem is the name in package.json and its lock, and the title is the game's ui.title.name", async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  assert.equal(STEM, pkg.name);
  assert.equal(lock.name, STEM, 'package-lock.json names the package as package.json does');
  assert.equal(lock.packages[''].name, STEM);
  await import('../../src/story/strings/ui.js');
  assert.equal(Registry.get('str', 'en:ui.title.name'), TITLE, 'the tools and the title screen show one name');
  assert.deepEqual(
    [RELEASE_PAGE, DEBUG_PAGE, GUIDE_BASE, GUIDE_TITLE],
    ['release/' + STEM + '.html', 'debug/' + STEM + '-debug.html', TITLE + '-Players-Guide', TITLE + " Player's Guide"],
  );
});

test('makeHtml: the page names the game by the title in tools/lib/product.mjs, wherever the template says %%TITLE%%', () => {
  const { html } = makeHtml(TEMPLATE, CSS, 'var a=1;');
  assert.ok(!html.includes('%%TITLE%%'), 'no placeholder is left');
  assert.ok(html.includes('<title>' + TITLE + '</title>'));
  assert.ok(html.includes('aria-label="' + TITLE + ', the game"'));
  assert.equal(html.split(TITLE).length - 1, TEMPLATE.split('%%TITLE%%').length - 1, 'once for each placeholder');
});

test('makeHtml: refuses a bundle that would open a tag, and a template with a repeated placeholder', () => {
  assert.throws(() => makeHtml(TEMPLATE, CSS, 'var a="<script>";'), /script tag/);
  assert.throws(() => makeHtml(TEMPLATE, CSS + '</style>', 'var a=1;'), /style/);
  assert.throws(() => makeHtml(TEMPLATE + '%%SCRIPT%%', CSS, 'var a=1;'), /exactly once/);
  const { html } = makeHtml(TEMPLATE, CSS, 'var a="$&$1$`";');
  assert.ok(html.includes('var a="$&$1$`";'), 'insertion never treats the text as a replacement pattern');
});

test('content sets: kernel is always included, names are checked, the list is sorted', () => {
  assert.deepEqual([...parseSets('gameplay')].sort(), ['gameplay', 'kernel']);
  assert.equal(parseSets('all').size, SET_NAMES.length);
  assert.equal(parseSets(undefined).size, SET_NAMES.length);
  assert.throws(() => parseSets('gameplay,nope'), /Unknown content set "nope"/);
  const files = listContent({ sets: parseSets('kernel'), debug: true });
  for (const file of files) {
    assert.ok(
      path.basename(file.relativePath).startsWith('zz_kernel_') || file.relativePath === 'src/story/strings/kernel.js',
      file.relativePath,
    );
  }
  assert.ok(
    files.some((file) => file.relativePath === 'src/story/strings/kernel.js'),
    'a strings file belongs to the set its name says',
  );
  const releaseFiles = listContent({ sets: parseSets('all'), debug: false });
  for (const file of releaseFiles) {
    assert.ok(
      !path.basename(file.relativePath).startsWith('zz_') &&
        !file.relativePath.endsWith('.debug.js') &&
        !path.basename(file.relativePath).startsWith('_'),
      file.relativePath,
    );
  }
  const all = listContent({ sets: parseSets('all'), debug: true }).map((file) => file.relativePath);
  assert.deepEqual(all, all.slice().sort());
  assert.ok(
    !all.includes('src/game/hero/hero.js') && !all.includes('src/world/economy.js'),
    'fixed-path kernel files are not content',
  );
});

test('preflight: a broken content file is named', async () => {
  const dir = tmpdir();
  try {
    fs.writeFileSync(path.join(dir, 'throws.js'), 'throw new Error("half written");\n');
    fs.writeFileSync(path.join(dir, 'syntax.js'), 'export default {{\n');
    fs.writeFileSync(path.join(dir, 'noexport.js'), 'export const x = 1;\n');
    fs.writeFileSync(path.join(dir, 'fine.js'), 'export const y = 2;\n');
    const files = ['throws', 'syntax', 'noexport', 'fine'].map((name) => ({
      absolutePath: path.join(dir, name + '.js'),
      relativePath: 'src/x/' + name + '.js',
      room: name === 'noexport',
    }));
    const result = await preflight(files);
    assert.equal(result.ok, false);
    assert.deepEqual(
      result.errors.map((error) => error.file),
      ['src/x/throws.js', 'src/x/syntax.js', 'src/x/noexport.js'],
    );
    assert.match(result.errors[0].message, /half written/);
    assert.match(result.errors[2].message, /export default/);
    assert.equal(result.count, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('mp3 checks: caps, MPEG frame, no tags', () => {
  const dir = tmpdir();
  try {
    /** @type {(name: string, buf: Buffer) => string} writes a file into the folder; its path */
    const write = (name, buf) => {
      const filePath = path.join(dir, name);
      fs.writeFileSync(filePath, buf);
      return filePath;
    };
    const goodMp3 = silentMp3();
    assert.equal(checkMp3(write('ok.mp3', goodMp3), MUSIC_MAX), null);
    assert.match(
      reason(
        checkMp3(write('id3.mp3', Buffer.concat([Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00'), goodMp3])), MUSIC_MAX),
      ),
      /ID3v2/,
    );
    const tag = Buffer.alloc(128);
    tag.write('TAG');
    assert.match(reason(checkMp3(write('v1.mp3', Buffer.concat([goodMp3, tag])), MUSIC_MAX)), /ID3v1/);
    assert.match(
      reason(checkMp3(write('ape.mp3', Buffer.concat([goodMp3, Buffer.from('APETAGEX' + ' '.repeat(24))])), MUSIC_MAX)),
      /APE/,
    );
    assert.match(reason(checkMp3(write('txt.mp3', Buffer.from('not audio at all')), MUSIC_MAX)), /MPEG audio frame/);
    assert.match(reason(checkMp3(write('big.mp3', goodMp3), 1000)), /over the cap/);
    fs.symlinkSync(path.join(dir, 'ok.mp3'), path.join(dir, 'link.mp3'));
    assert.match(reason(checkMp3(path.join(dir, 'link.mp3'), MUSIC_MAX)), /regular file/);
    assert.equal(MUSIC_MAX, 12 * 1024 * 1024);
    assert.equal(VOICE_MAX, 2 * 1024 * 1024);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('verifyManifest: counts files and sound separately; a missing track is a counted gap', () => {
  const dir = tmpdir();
  try {
    fs.mkdirSync(path.join(dir, 'release/music'), { recursive: true });
    fs.writeFileSync(path.join(dir, RELEASE_PAGE), 'x');
    fs.writeFileSync(path.join(dir, 'release/music/title.mp3'), 'm');
    const hash = (/** @type {string} */ text) => sha256hex(Buffer.from(text));
    fs.writeFileSync(
      path.join(dir, 'release.sha256'),
      hash('x') +
        '  ' +
        RELEASE_PAGE +
        '\n' +
        hash('m') +
        '  release/music/title.mp3\n' +
        hash('n') +
        '  release/music/ending.mp3\n',
    );
    const result = verifyManifest(dir, path.join(dir, 'release.sha256'));
    assert.deepEqual(result.files, { expected: 1, found: 1, matching: 1 });
    assert.deepEqual(result.sound, { expected: 2, found: 1, matching: 1 });
    assert.deepEqual(result.missing, ['release/music/ending.mp3']);
    fs.writeFileSync(path.join(dir, RELEASE_PAGE), 'y');
    assert.deepEqual(verifyManifest(dir, path.join(dir, 'release.sha256')).changed, [RELEASE_PAGE]);
    fs.writeFileSync(path.join(dir, 'bad.sha256'), hash('x') + '  ../outside\n');
    assert.throws(() => verifyManifest(dir, path.join(dir, 'bad.sha256')), /leaves the folder/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('tool safety: an output folder must be inside out/ or dist/', () => {
  assert.equal(safeOut('out/kernel'), path.join(ROOT, 'out/kernel'));
  assert.equal(safeOut('dist'), path.join(ROOT, 'dist'));
  for (const bad of ['src', '.', '..', 'out/../src', '/', os.tmpdir(), 'outside', 'releases/1.0.0']) {
    assert.throws(() => safeOut(bad), /Refusing/, bad);
  }
});

// ---------------------------------------------------------------- tags and tool names inside sound files
// Made-up sound files, built here from the silent stub: no real audio is kept in the repo.
const latin1 = (/** @type {string} */ text) => Buffer.from(text, 'latin1');
// Made-up tool names, so that the tests name no real tool: checkReleaseBytes takes them in place of the project's list.
// Two are four letters long, like the shortest real name.
const MADE_UP_TOOLS = ['qova', 'zyth', 'quillfrost', 'tamberlune', 'orvantis', 'skeldrin'];
/** @returns {Record<string, Buffer>} made-up sound files by name */
function soundCases() {
  const stub = silentMp3(),
    frame = stub.subarray(0, 417);
  return {
    clean: stub,
    footer: Buffer.concat([
      stub,
      latin1(
        'ID3\x04\x00\x10\x00\x00\x00\x28TPE1\x00\x00\x00\x12\x00\x00\x00Made-up Artist Name' +
          '\x00'.repeat(8) +
          '3DI\x04\x00\x10\x00\x00\x00\x28',
      ),
    ]),
    footerOnly: Buffer.concat([stub, latin1('TIT2 a title' + '3DI\x04\x00\x10\x00\x00\x00\x28')]),
    afterFrame: Buffer.concat([
      frame,
      latin1('ID3\x03\x00\x00\x00\x00\x00\x28TENC\x00\x00\x00\x12\x00\x00\x00Made-up Encoder 1.0'),
      stub,
    ]),
    v22: Buffer.concat([frame, latin1('ID3\x02\x00\x00\x00\x00\x00\x10TT2\x00\x00\x08\x00A title'), stub]),
    lyrics: Buffer.concat([stub, latin1('LYRICSBEGININD0000200LYR00011made-up line000039LYRICS200')]),
    lyricsOld: Buffer.concat([stub, latin1('LYRICSBEGINmade-up line' + 'LYRICSEND')]),
    lyricsTail: Buffer.concat([frame, latin1('000039LYRICS200'), stub]),
    apeMiddle: Buffer.concat([frame, frame, latin1('APETAGEX\xd0\x07\x00\x00' + '\x00'.repeat(20)), stub]),
    shortTool: Buffer.concat([frame, latin1(' made with Qova v9 '), stub]),
    mixedTool: Buffer.concat([frame, latin1(' QuillFrost export '), stub]),
    // Near misses: the three letters with bytes after them that no tag header has.
    notTagVersion: Buffer.concat([frame, latin1('ID3\x05\x00\x00\x00\x00\x00\x28'), stub]),
    notTagSize: Buffer.concat([
      frame,
      latin1('ID3\x03\x00\x00\x80\x00\x00\x28'),
      latin1('3DI\x04\xff\x00\x00\x00\x00\x28'),
      stub,
    ]),
    notTagShort: Buffer.concat([stub, latin1('ID3\x03\x00')]),
  };
}

test('mp3 checks: a tag anywhere in the file is refused, not only one at either end', () => {
  const dir = tmpdir();
  try {
    const cases = soundCases();
    const why = (/** @type {string} */ name) => {
      const filePath = path.join(dir, name + '.mp3');
      fs.writeFileSync(filePath, cases[name]);
      return checkMp3(filePath, MUSIC_MAX);
    };
    assert.equal(why('clean'), null);
    for (const name of [
      'footer',
      'footerOnly',
      'afterFrame',
      'v22',
      'lyrics',
      'lyricsOld',
      'lyricsTail',
      'apeMiddle',
    ]) {
      assert.match(String(why(name)), /carries a tag inside the file \(strip tags first\)|carries an APE tag/, name);
      assert.notEqual(findTag(cases[name]), null, name);
    }
    assert.equal(findTag(cases.footer), 'ID3');
    assert.equal(findTag(cases.footerOnly), '3DI');
    assert.equal(findTag(cases.lyricsTail), 'LYRICS200');
    assert.equal(findTag(cases.lyricsOld), 'LYRICSBEGIN');
    // A tool's name between frames is not a tag: the build takes the file and the release scan must catch it (below).
    for (const name of ['shortTool', 'mixedTool', 'notTagVersion', 'notTagSize', 'notTagShort']) {
      assert.equal(why(name), null, name);
      assert.equal(findTag(cases[name]), null, name);
    }
    // The same marks in a file as large as the cap allows, at its very end and in its middle.
    const big = Buffer.alloc(MUSIC_MAX);
    cases.clean.copy(big, 0);
    assert.equal(findTag(big), null);
    latin1('LYRICSEND').copy(big, big.length - 9);
    assert.equal(findTag(big), 'LYRICSEND');
    big.fill(0, big.length - 9);
    latin1('3DI\x04\x00\x00\x00\x00\x01\x00').copy(big, 6000000);
    assert.equal(findTag(big), '3DI');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('release scan: tool names of any length and case inside readable text in a sound file; addresses, paths and keys', () => {
  const dir = tmpdir();
  try {
    const cases = soundCases(),
      frame = cases.clean.subarray(0, 417);
    const releaseDir = path.join(dir, 'release');
    fs.mkdirSync(path.join(releaseDir, 'music'), { recursive: true });
    fs.mkdirSync(path.join(releaseDir, 'voice'), { recursive: true });
    /** @type {(name: string, parts: (string | Buffer)[]) => void} writes the parts into the release folder */
    const put = (name, parts) =>
      fs.writeFileSync(
        path.join(releaseDir, name),
        Buffer.concat(parts.map((part) => (typeof part === 'string' ? latin1(part) : part))),
      );
    put('music/clean.mp3', [cases.clean]);
    put('music/short_tool.mp3', [cases.shortTool]);
    put('music/mixed_tool.mp3', [cases.mixedTool]);
    put('music/upper_tool.mp3', [frame, 'ENCODED BY ZYTH, 2026', cases.clean]);
    put('music/odd_case.mp3', [frame, 'file from tAmBeRlUnE.', cases.clean]);
    put('music/two_tools.mp3', [frame, 'Skeldrin page; Orvantis draft', cases.clean]);
    put('voice/voice_tool.mp3', [frame, '\x00\x01source=quillfrost\xff\xfe', cases.clean]);
    // Not names of tools: the letters inside a longer word, and a word too short to sit in readable text.
    put('music/inside_words.mp3', [frame, 'the zythos of a rezyth, qovanic, quillfrosty', cases.clean]);
    put('music/bare_short.mp3', [frame, '\x00\x01qova\xff\xfe\x00zyth\x01', cases.clean]);
    put('music/address.mp3', [frame, 'contact: made-up.person' + '@' + 'example.invalid', cases.clean]);
    put('music/path.mp3', [frame, '/Users/', cases.clean]);
    put('music/key.mp3', [frame, ' sk-' + 'live-' + 'abcdefghijklmnopqrstuvwx ', cases.clean]);
    // The HTML is checked by checkBuilt, not here.
    put(path.posix.basename(RELEASE_PAGE), ['made with Qova']);
    const s12 = [
      'release/music/address.mp3: [S12] an e-mail address',
      'release/music/key.mp3: [S12] a key-like string',
      'release/music/path.mp3: [S12] a machine path (/Users/)',
    ];
    assert.deepEqual(
      checkReleaseBytes(releaseDir, MADE_UP_TOOLS).sort(),
      [
        ...s12,
        'release/music/mixed_tool.mp3: [S13] names a tool ("quillfrost")',
        'release/music/odd_case.mp3: [S13] names a tool ("tamberlune")',
        'release/music/short_tool.mp3: [S13] names a tool ("qova")',
        'release/music/two_tools.mp3: [S13] names a tool ("orvantis")',
        'release/music/two_tools.mp3: [S13] names a tool ("skeldrin")',
        'release/music/upper_tool.mp3: [S13] names a tool ("zyth")',
        'release/voice/voice_tool.mp3: [S13] names a tool ("quillfrost")',
      ].sort(),
    );
    // The project's own list does not hold the made-up names, so only the S12 problems are left.
    assert.deepEqual(checkReleaseBytes(releaseDir).sort(), s12);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- a --build folder with no build

test('shot and e2e given a --build folder with no build refuse in one line, with no stack trace', () => {
  for (const cmd of [
    ['tools/shot.mjs', '--build', 'out/no-such-build-i10', '--png', 'out/no-such-build-i10/x.png'],
    ['tools/e2e.mjs', '--build', 'out/no-such-build-i10'],
  ]) {
    const result = spawnSync(process.execPath, cmd, { cwd: ROOT, encoding: 'utf8' });
    assert.equal(result.status, 1, cmd.join(' '));
    const lines = result.stderr.trim().split('\n');
    assert.equal(lines.length, 1, cmd[0] + ' must print one line, printed:\n' + result.stderr);
    assert.match(lines[0], /^no debug build at /, cmd[0]);
    assert.ok(!/\n\s+at /.test(result.stderr), cmd[0] + ': no stack trace');
  }
  assert.ok(!fs.existsSync(path.join(ROOT, 'out', 'no-such-build-i10')), 'nothing was made');
});

// ---------------------------------------------------------------- ID3v1 tags and 16-bit text in sound files

test('mp3 checks: an ID3v1 tag with more bytes after it is refused; a stray TAG in sound data is not', () => {
  const dir = tmpdir();
  try {
    const stub = silentMp3();
    const id3Tag = latin1(
      'TAG' +
        'A made-up title'.padEnd(30, '\x00') +
        'A made-up artist'.padEnd(30, '\x00') +
        'An album'.padEnd(30, '\x00') +
        '2026' +
        'comment'.padEnd(30, '\x00') +
        '\x0c',
    );
    assert.equal(id3Tag.length, 128);
    /** @type {(name: string, bytes: Buffer) => string | null} what checkMp3 says of the bytes as a file */
    const why = (name, bytes) => {
      const filePath = path.join(dir, name + '.mp3');
      fs.writeFileSync(filePath, bytes);
      return checkMp3(filePath, MUSIC_MAX);
    };
    assert.match(reason(why('v1', Buffer.concat([stub, id3Tag]))), /ID3v1/, 'at the end, as before');
    for (const extra of [1, 16, 400, 800]) {
      const bytes = Buffer.concat([stub, id3Tag, Buffer.alloc(extra)]);
      assert.equal(id3v1Near(bytes), true, extra + ' bytes after');
      assert.match(reason(why('v1plus' + extra, bytes)), /ID3v1 tag near its end/, extra + ' bytes after');
    }
    // Short tag fields: 27 readable characters, then 16 bytes after the tag.
    const shortFields = Buffer.concat([
      stub,
      latin1('TAG' + 'Made-up Title'.padEnd(30, '\x00') + 'Made-up Artist'.padEnd(30, '\x00') + '\x00'.repeat(65)),
      Buffer.alloc(16),
    ]);
    assert.equal(id3v1Near(shortFields), true);
    assert.match(reason(why('short_fields', shortFields)), /ID3v1 tag near its end/, 'an ID3v1 tag with short fields');
    // The smallest tag text that still counts: three readable bytes, the rest zeros; and a genre and track byte.
    assert.equal(id3v1Near(Buffer.concat([stub, latin1('TAGabc'), Buffer.alloc(122), Buffer.alloc(5)])), true);
    assert.equal(
      id3v1Near(
        Buffer.concat([
          stub,
          latin1('TAG' + 'T'.padEnd(30, '\x00') + 'Ar'.padEnd(90, '\x00') + '\x00\x07\x0c\xff\x80'),
          Buffer.alloc(9),
        ]),
      ),
      true,
    );
    // Not a tag: TAG with fewer than 3 readable bytes, TAG followed by sound-like bytes, TAG with under 125 bytes
    // after it, TAG further back than 1,024 bytes, no TAG at all.
    assert.equal(why('stray', Buffer.concat([stub, latin1('TAG\x01\x02ab'), Buffer.alloc(200)])), null);
    const noisy = Buffer.alloc(125);
    for (let i = 0; i < 125; i++) noisy[i] = (i * 97 + 13) & 0xff;
    assert.equal(
      id3v1Near(Buffer.concat([stub, latin1('TAG'), noisy, Buffer.alloc(40)])),
      false,
      'sound-like bytes after TAG',
    );
    assert.equal(
      id3v1Near(Buffer.concat([stub, latin1('TAG' + 'Title'.padEnd(60, '\x00'))])),
      false,
      'too few bytes after TAG',
    );
    assert.equal(id3v1Near(Buffer.concat([stub, id3Tag, Buffer.alloc(1100)])), false);
    assert.equal(why('clean', stub), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('release scan: 16-bit text in a sound file is read too, in both byte orders', () => {
  const dir = tmpdir();
  try {
    const stub = silentMp3(),
      frame = stub.subarray(0, 417);
    const releaseDir = path.join(dir, 'release');
    fs.mkdirSync(path.join(releaseDir, 'music'), { recursive: true });
    const put = (/** @type {string} */ name, /** @type {Buffer[]} */ ...parts) =>
      fs.writeFileSync(path.join(releaseDir, 'music', name), Buffer.concat(parts));
    const littleEndian = (/** @type {string} */ text) => Buffer.from(text, 'utf16le'),
      bigEndian = (/** @type {string} */ text) => {
        const bytes = Buffer.from(text, 'utf16le');
        for (let i = 0; i + 1 < bytes.length; i += 2) {
          const byte = bytes[i];
          bytes[i] = bytes[i + 1];
          bytes[i + 1] = byte;
        }
        return bytes;
      };
    put('clean.mp3', stub);
    put('tool_le.mp3', frame, latin1('\xff\xfe'), littleEndian('Encoded by Qova v9'), stub);
    // one byte first: the odd alignment
    put('tool_be.mp3', frame, latin1('\x01\xfe\xff'), bigEndian('Made in QuillFrost'), stub);
    put('address_le.mp3', frame, littleEndian('contact: made-up.person' + '@' + 'example.invalid'), stub);
    put('path_be.mp3', frame, bigEndian('/Users/'), stub);
    assert.deepEqual(checkReleaseBytes(releaseDir, MADE_UP_TOOLS).sort(), [
      'release/music/address_le.mp3: [S12] an e-mail address',
      'release/music/path_be.mp3: [S12] a machine path (/Users/)',
      'release/music/tool_be.mp3: [S13] names a tool ("quillfrost")',
      'release/music/tool_le.mp3: [S13] names a tool ("qova")',
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- where the tools may write

test('tool safety: a link under out/ cannot lead a write outside, and the test folder must sit in the system temp folder', () => {
  const outside = tmpdir(); // stands for any folder that is not ours to write in
  fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
  const holder = fs.mkdtempSync(path.join(ROOT, 'out', 'lf-unit-'));
  const gateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-test-')); // what tools/test.mjs makes
  const had = Object.prototype.hasOwnProperty.call(process.env, 'LF_TMP_OUT'),
    was = process.env.LF_TMP_OUT;
  const relativePathOf = (/** @type {string} */ absolutePath) => path.relative(ROOT, absolutePath);
  try {
    delete process.env.LF_TMP_OUT;
    // Plain folders under out/, there or not yet there, are fine.
    assert.equal(safeOut(relativePathOf(path.join(holder, 'a/b/c'))), path.join(holder, 'a/b/c'));
    fs.mkdirSync(path.join(holder, 'real/deep'), { recursive: true });
    assert.equal(safeOut(relativePathOf(path.join(holder, 'real/deep/x.png'))), path.join(holder, 'real/deep/x.png'));
    // A link to a folder outside: by its text the path is under out/, in fact it is not.
    fs.mkdirSync(path.join(outside, 'linked'));
    fs.symlinkSync(path.join(outside, 'linked'), path.join(holder, 'kx-link'));
    for (const bad of ['kx-link', 'kx-link/x', 'kx-link/x/y/z']) {
      assert.throws(() => safeOut(relativePathOf(path.join(holder, bad))), /Refusing/, bad);
    }
    assert.deepEqual(fs.readdirSync(path.join(outside, 'linked')), []);
    // A link back into out/ is still inside.
    fs.symlinkSync(path.join(holder, 'real'), path.join(holder, 'inner-link'));
    assert.equal(
      safeOut(relativePathOf(path.join(holder, 'inner-link/deep/y'))),
      path.join(holder, 'inner-link/deep/y'),
    );
    // A link that leads nowhere: a write through it would make its target, outside.
    fs.symlinkSync(path.join(outside, 'not-there'), path.join(holder, 'dead-link'));
    for (const bad of ['dead-link', 'dead-link/x']) {
      assert.throws(() => safeOut(relativePathOf(path.join(holder, bad))), /Refusing/, bad);
    }
    // A link chain, and a link one level down in a real folder.
    fs.symlinkSync(path.join(holder, 'kx-link'), path.join(holder, 'real/deep/hop'));
    assert.throws(() => safeOut(relativePathOf(path.join(holder, 'real/deep/hop/x'))), /Refusing/);

    // LF_TMP_OUT, set by hand to a folder named like the gate's but somewhere else: not accepted.
    const evil = path.join(outside, 'lf-test-evil');
    fs.mkdirSync(evil);
    process.env.LF_TMP_OUT = evil;
    for (const bad of [evil, path.join(evil, 'x')]) assert.throws(() => safeOut(bad), /Refusing/, bad);
    process.env.LF_TMP_OUT = path.join(ROOT, 'src', 'lf-test-x');
    assert.throws(() => safeOut(path.join(ROOT, 'src', 'lf-test-x', 'a')), /Refusing/);
    process.env.LF_TMP_OUT = path.join(os.tmpdir(), 'lf-test-not-made', 'deeper', 'lf-test-y');
    assert.throws(() => safeOut(path.join(os.tmpdir(), 'lf-test-not-made', 'deeper', 'lf-test-y', 'a')), /Refusing/);
    process.env.LF_TMP_OUT = os.tmpdir();
    assert.throws(
      () => safeOut(path.join(os.tmpdir(), 'a')),
      /Refusing/,
      'the temp folder itself is not a test folder',
    );
    // The gate's own folder, directly inside the system temp folder, is accepted; a link out of it is not.
    process.env.LF_TMP_OUT = gateDir;
    assert.equal(safeOut(path.join(gateDir, 'a')), path.join(gateDir, 'a'));
    assert.equal(safeOut(path.join(gateDir, 'assets/music')), path.join(gateDir, 'assets/music'));
    assert.throws(() => safeOut(path.join(gateDir, '..', 'elsewhere')), /Refusing/);
    assert.throws(() => safeOut(evil), /Refusing/);
    fs.symlinkSync(path.join(outside, 'linked'), path.join(gateDir, 'out-link'));
    assert.throws(() => safeOut(path.join(gateDir, 'out-link/x')), /Refusing/);
    assert.deepEqual(fs.readdirSync(path.join(outside, 'linked')), [], 'nothing was written outside by any of this');
    // LF_TMP_OUT named like the gate's folder and directly in the temp folder, but itself a link to a folder
    // outside: refused, and nothing lands where it points.
    const linkDir = path.join(os.tmpdir(), path.basename(gateDir) + '-link');
    fs.symlinkSync(path.join(outside, 'linked'), linkDir);
    try {
      process.env.LF_TMP_OUT = linkDir;
      for (const bad of [linkDir, path.join(linkDir, 'x'), path.join(linkDir, 'release/a.html')]) {
        assert.throws(() => safeOut(bad), /Refusing/, bad);
      }
      assert.deepEqual(fs.readdirSync(path.join(outside, 'linked')), []);
    } finally {
      fs.unlinkSync(linkDir);
    }
  } finally {
    if (had) process.env.LF_TMP_OUT = was;
    else delete process.env.LF_TMP_OUT;
    // Each of the three was made above by mkdtemp. Links inside them are removed as links, never followed.
    for (const dir of [holder, gateDir, outside]) fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('release inputs: a debug-only file, a fixture, a tool file or a file outside the tree stops the release build', () => {
  const meta = (/** @type {string[]} */ list) => ({
    inputs: Object.fromEntries(list.map((input) => [input, { bytes: 1 }])),
  });
  const good = ['src/main.js', 'src/game/save.js', 'src/core/platform/files-web.js', 'lf:content', 'lf:debug'];
  assert.deepEqual(checkReleaseInputs(meta(good)), [], 'source files and the two made-up modules pass');
  const bad = ['src/x/zz_a.js', 'src/x/a.debug.js', 'tools/x.js', '../x.js'];
  for (const input of bad) assert.deepEqual(checkReleaseInputs(meta(good.concat([input]))), [input], input);
  assert.deepEqual(checkReleaseInputs(meta(bad.concat(good))), bad, 'every bad input is listed, not only the first');
  for (const input of [
    'src/core/debug.js',
    'src/a/../../tools/x.js',
    'node_modules/x/index.js',
    '/abs/src/x.js',
    'tests/unit/x.js',
    'srcx/a.js',
    'src/zz_dir/zz_b.js',
  ]) {
    assert.deepEqual(checkReleaseInputs(meta([input])), [input], input);
  }
  assert.deepEqual(checkReleaseInputs(meta([])), []);
});

// The later kernels are a fixed list. Each is imported for its `install` by name, so a kernel that stops exporting
// it stops the build; it used to be found by a text pattern and left out without a word.
test('kernels: every listed kernel exports install, and a listed module without one stops the build', async (context) => {
  for (const relativePath of KERNEL_FILES) {
    const kernelModule = await import(new URL('../../' + relativePath, import.meta.url).href);
    assert.equal(typeof kernelModule.install, 'function', relativePath + ' exports install');
  }
  const out = path.join(ROOT, 'out');
  fs.mkdirSync(out, { recursive: true });
  const dir = fs.mkdtempSync(path.join(out, 'kernel-test-'));
  context.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'k.js'), 'export const install = () => 1;\n');
  fs.writeFileSync(path.join(dir, 'no-install.js'), 'export const start = () => 1;\n');
  const bundle = (/** @type {string[]} */ kernels) =>
    esbuild({
      stdin: {
        contents: "import { KERNELS } from 'lf:kernels';\nKERNELS.forEach((k) => k.install());\n",
        resolveDir: ROOT,
      },
      bundle: true,
      write: false,
      logLevel: 'silent',
      plugins: [contentPlugin({ files: [], debug: false, kernels })],
    });
  const pathFromRoot = (/** @type {string} */ file) =>
    path.relative(ROOT, path.join(dir, file)).split(path.sep).join('/');
  const built = await bundle([pathFromRoot('k.js')]);
  assert.equal(built.errors.length, 0);
  await assert.rejects(
    bundle([pathFromRoot('k.js'), pathFromRoot('no-install.js')]),
    /No matching export .* for import "install"/,
  );
});

// The guide builder takes no flags. It used to ignore an unknown one and run a whole build.
test('the guide builder refuses any flag, with its usage line, before it builds anything', () => {
  const result = spawnSync(process.execPath, ['tools/build-guide.mjs', '--bogus'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unknown option '--bogus'/);
  assert.match(result.stderr, /Usage: node tools\/build-guide\.mjs/);
  assert.doesNotMatch(result.stdout, /guide/i, 'nothing was built');
});

// --no-music leaves out the music only. The narration is copied either way: the page credits it, and the public
// release, which holds no music, is built with --no-music.
test('the build with --no-music copies the voice files and leaves out the music files', (context) => {
  const out = path.join(ROOT, 'out');
  fs.mkdirSync(out, { recursive: true });
  const dir = fs.mkdtempSync(path.join(out, 'no-music-test-'));
  context.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [folder, id] of [
    ['music', 'title'],
    ['voice', 'nar_intro_01'],
  ]) {
    fs.mkdirSync(path.join(dir, 'assets', folder), { recursive: true });
    fs.writeFileSync(path.join(dir, 'assets', folder, id + '.mp3'), silentMp3());
  }
  for (const [name, extra, music, note] of /** @type {[string, string[], boolean, boolean][]} */ ([
    ['all', [], true, false],
    ['nomusic', ['--no-music'], false, true],
  ])) {
    const relativePath = path.relative(ROOT, path.join(dir, name));
    const argv = ['tools/build.mjs', '--out', relativePath, '--only', 'release', '--assets', path.join(dir, 'assets')];
    const result = spawnSync(process.execPath, argv.concat(extra, ['--quiet']), { cwd: ROOT, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const release = path.join(dir, name, 'release');
    assert.equal(fs.existsSync(path.join(release, 'music/title.mp3')), music, name + ': the music file');
    assert.ok(fs.existsSync(path.join(release, 'voice/nar_intro_01.mp3')), name + ': the voice file');
    const notes = fs.readFileSync(path.join(dir, name, 'BUILD.txt'), 'utf8');
    assert.match(notes, music ? /^music: title$/m : /^music: none$/m, name);
    assert.match(notes, /^voice: nar_intro_01$/m, name);
    assert.equal(notes.includes('built with --no-music: the music files were left out on purpose'), note, name);
  }
});

// A build clears its own output before it writes, so a file an earlier build left (here a music track, then built
// with --no-music) reaches neither release/ nor release.sha256 nor BUILD.txt. Files that are not the build's stay.
test("a rebuild into the same folder leaves no stale file; what is not the build's own is kept", (context) => {
  const out = path.join(ROOT, 'out');
  fs.mkdirSync(out, { recursive: true });
  const dir = fs.mkdtempSync(path.join(out, 'stale-test-'));
  context.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'assets', 'music'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'assets', 'music', 'title.mp3'), silentMp3());
  const build = path.join(dir, 'build');
  /** @param {string[]} extra more flags */
  const run = (extra) => {
    const argv = ['tools/build.mjs', '--out', path.relative(ROOT, build), '--assets', path.join(dir, 'assets')];
    const result = spawnSync(process.execPath, argv.concat(extra, ['--quiet']), { cwd: ROOT, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  run(['--only', 'release']);
  assert.ok(fs.existsSync(path.join(build, 'release/music/title.mp3')));
  fs.writeFileSync(path.join(build, 'release', 'stale.txt'), 'left by hand');
  fs.writeFileSync(path.join(build, 'notes.txt'), "not the build's");
  run(['--only', 'release', '--no-music']);
  assert.ok(!fs.existsSync(path.join(build, 'release/music')), 'the music folder of the first build is gone');
  assert.ok(!fs.existsSync(path.join(build, 'release/stale.txt')), 'a stray file in release/ is gone');
  const sums = fs.readFileSync(path.join(build, 'release.sha256'), 'utf8');
  assert.deepEqual(
    sums
      .trim()
      .split('\n')
      .map((line) => line.slice(66)),
    [RELEASE_PAGE],
    'release.sha256 lists what this build wrote',
  );
  const notes = fs.readFileSync(path.join(build, 'BUILD.txt'), 'utf8');
  assert.match(notes, /^music: none$/m);
  assert.doesNotMatch(notes, /title\.mp3/, 'BUILD.txt agrees with itself');
  assert.equal(fs.readFileSync(path.join(build, 'notes.txt'), 'utf8'), "not the build's", "not the build's own: kept");
  // --only debug clears and writes the debug output only.
  run(['--only', 'debug']);
  assert.ok(fs.existsSync(path.join(build, DEBUG_PAGE)));
  assert.equal(fs.readFileSync(path.join(build, 'release.sha256'), 'utf8'), sums, 'the release output is left alone');
});

test('clearing the output refuses a folder outside out/, dist/ and the test folder, and removes nothing there', (context) => {
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-unit-outside-'));
  context.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  fs.mkdirSync(path.join(outside, 'release'));
  fs.writeFileSync(path.join(outside, RELEASE_PAGE), 'kept');
  fs.writeFileSync(path.join(outside, 'BUILD.txt'), 'kept');
  assert.throws(() => clearOwnOutput(outside, ['release']), /Refusing output folder/);
  assert.equal(fs.readFileSync(path.join(outside, RELEASE_PAGE), 'utf8'), 'kept');
  assert.equal(fs.readFileSync(path.join(outside, 'BUILD.txt'), 'utf8'), 'kept');
  const result = spawnSync(process.execPath, ['tools/build.mjs', '--out', outside, '--quiet'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Refusing output folder/);
  assert.equal(fs.readFileSync(path.join(outside, 'BUILD.txt'), 'utf8'), 'kept', 'the build wrote nothing there');
});

test('clearing the output unlinks a link in release/ and never follows it', (context) => {
  const out = path.join(ROOT, 'out');
  fs.mkdirSync(out, { recursive: true });
  const dir = fs.mkdtempSync(path.join(out, 'link-test-'));
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-unit-target-'));
  context.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(target, { recursive: true, force: true });
  });
  fs.writeFileSync(path.join(target, 'precious.txt'), 'kept');
  fs.mkdirSync(path.join(dir, 'release'));
  fs.symlinkSync(target, path.join(dir, 'release', 'music'), 'dir');
  clearOwnOutput(dir, ['release']);
  assert.ok(!fs.existsSync(path.join(dir, 'release')));
  assert.equal(
    fs.readFileSync(path.join(target, 'precious.txt'), 'utf8'),
    'kept',
    'the folder the link named is untouched',
  );
});

// A partial build checks every take against the game's narration ids, as a full build does, but copies only the
// takes of ids the chosen content registers: without the story set, none.
test('a partial build without the story leaves the narration takes out; an unknown take still fails', (context) => {
  const out = path.join(ROOT, 'out');
  fs.mkdirSync(out, { recursive: true });
  const dir = fs.mkdtempSync(path.join(out, 'partial-voice-test-'));
  context.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const voice = path.join(dir, 'assets', 'voice');
  fs.mkdirSync(voice, { recursive: true });
  fs.writeFileSync(path.join(voice, 'nar_intro_01.mp3'), silentMp3());
  /**
   * Builds the release page into a folder of dir.
   * @param {string} name the folder
   * @param {string} content the --content value
   * @returns {import('node:child_process').SpawnSyncReturns<string>} the run
   */
  const run = (name, content) =>
    spawnSync(
      process.execPath,
      [
        'tools/build.mjs',
        '--out',
        path.relative(ROOT, path.join(dir, name)),
        '--only',
        'release',
        '--content',
        content,
        '--assets',
        path.join(dir, 'assets'),
        '--quiet',
      ],
      { cwd: ROOT, encoding: 'utf8' },
    );
  const kernel = run('kernel', 'kernel');
  assert.equal(kernel.status, 0, kernel.stderr);
  assert.ok(!fs.existsSync(path.join(dir, 'kernel', 'release', 'voice')), 'no take is copied');
  const notes = fs.readFileSync(path.join(dir, 'kernel', 'BUILD.txt'), 'utf8');
  assert.match(notes, /^voice: none$/m);
  assert.match(notes, /^voice left out: 1 take\(s\) whose ids the chosen content sets do not register$/m);
  const story = run('story', 'kernel,story');
  assert.equal(story.status, 0, story.stderr);
  assert.ok(fs.existsSync(path.join(dir, 'story', 'release', 'voice', 'nar_intro_01.mp3')), 'with the story: copied');
  fs.writeFileSync(path.join(voice, 'nar_bogus_99.mp3'), silentMp3());
  const unknown = run('unknown', 'kernel');
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /"nar_bogus_99" is not a listed voice id/);
});

// The build warns, and goes on, when a take differs from its folder's pin or is not in it, for the narration as for
// the music; the release is the step that refuses. A folder with none of the pinned takes, as in a checkout, is quiet.
test('the build warns when a narration take differs from assets/voice/MANIFEST.sha256 or is not pinned', (context) => {
  const out = path.join(ROOT, 'out');
  fs.mkdirSync(out, { recursive: true });
  const dir = fs.mkdtempSync(path.join(out, 'voice-pin-test-'));
  context.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const voice = path.join(dir, 'assets', 'voice');
  fs.mkdirSync(voice, { recursive: true });
  const take = silentMp3();
  const manifest = path.join(voice, 'MANIFEST.sha256');
  fs.writeFileSync(manifest, sha256hex(take) + '  nar_intro_01.mp3\n' + sha256hex(take) + '  nar_intro_02.mp3\n');
  /** @returns {string} what the build printed as warnings; the build must pass */
  const warnings = () => {
    const argv = ['tools/build.mjs', '--out', path.relative(ROOT, path.join(dir, 'build')), '--only', 'release'];
    const result = spawnSync(process.execPath, argv.concat(['--assets', path.join(dir, 'assets'), '--quiet']), {
      cwd: ROOT,
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stderr;
  };
  assert.equal(warnings(), '', 'no take at all: quiet');
  fs.writeFileSync(path.join(voice, 'nar_intro_01.mp3'), take);
  fs.writeFileSync(path.join(voice, 'nar_intro_02.mp3'), take);
  assert.equal(warnings(), '', 'the pinned set: quiet');
  const changed = Buffer.from(take);
  changed[changed.length - 1] ^= 1;
  fs.writeFileSync(path.join(voice, 'nar_intro_02.mp3'), changed);
  fs.writeFileSync(path.join(voice, 'nar_intro_03.mp3'), take);
  const text = warnings();
  assert.match(text, /^WARNING assets\/voice\/MANIFEST\.sha256: nar_intro_02\.mp3 does not match$/m);
  assert.match(text, /^WARNING assets\/voice\/MANIFEST\.sha256: nar_intro_03\.mp3 is not listed$/m);
  fs.unlinkSync(path.join(voice, 'nar_intro_02.mp3'));
  assert.match(warnings(), /^WARNING assets\/voice\/MANIFEST\.sha256: nar_intro_02\.mp3 is missing$/m, 'part of a set');
});
