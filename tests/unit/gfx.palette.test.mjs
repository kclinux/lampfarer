// The values of src/gfx/palette.js measured against DESIGN 2 and 9 and ARCHITECTURE 3.7.
//   node --test --import ./tools/lib/test-globals.mjs tests/unit/gfx.palette.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Palette } from '../../src/gfx/palette.js';
import { hashText } from '../../src/core/rng.js';
import { isHex, luminance, contrast, hue, simulate, deltaE, minPairwise, COLOR_VISION_MODES } from './gfx.lib.mjs';

/** @typedef {import('../../src/gfx/palette.js').RegionColors} RegionColors */

const REGIONS = ['hearthglade', 'thornwood', 'glimmerdeep', 'cinderforge', 'hollow'];
/** @type {ReadonlyArray<keyof RegionColors>} */
const KEYS = ['base', 'dark', 'midtone', 'light', 'alternate', 'detail', 'accent'];
const RESOURCES = ['glim', 'resin', 'glass', 'ore', 'core'];
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const GROUP_COLORS = LETTERS.map((letter) => Palette.group(letter).color);
const sorted = (/** @type {readonly string[]} */ list) => list.slice().sort();

test('palette: the key names of 3.7, every value a lower-case hex, nothing writable', () => {
  assert.deepEqual(sorted(Object.keys(Palette)), sorted(['region', 'hero', 'ui', 'group', 'resource', 'look']));
  assert.deepEqual(sorted(Object.keys(Palette.hero)), sorted(['gold', 'ember', 'flame']));
  assert.deepEqual(
    sorted(Object.keys(Palette.ui)),
    sorted(['parchment', 'parchmentDark', 'ink', 'brass', 'brassLight', 'gold', 'danger', 'good', 'dim']),
  );
  assert.deepEqual(sorted(Object.keys(Palette.look)), sorted(['cloak', 'skin', 'hair']));
  assert.equal(Palette.look.cloak.length, 8);
  assert.equal(Palette.look.skin.length, 6);
  assert.equal(Palette.look.hair.length, 8);
  const all = [
    ...Object.values(Palette.hero),
    ...Object.values(Palette.ui),
    ...Palette.look.cloak,
    ...Palette.look.skin,
    ...Palette.look.hair,
    ...GROUP_COLORS,
    ...RESOURCES.map((resource) => Palette.resource(resource)),
  ];
  for (const region of REGIONS) {
    assert.deepEqual(sorted(Object.keys(Palette.region(region))), sorted(KEYS), region);
    all.push(...Object.values(Palette.region(region)));
  }
  for (const color of all) {
    assert.ok(isHex(color), String(color));
    assert.notEqual(color, '#000000');
    assert.notEqual(color, '#ffffff');
  }
  // Each write below is refused by its type (readonly, or no such key) and is made anyway, to check that the object
  // is frozen at run time too.
  assert.throws(() => {
    /** @type {{ gold: string }} */ (Palette.hero).gold = '#000000';
  });
  assert.throws(() => {
    /** @type {{ base: string }} */ (Palette.region('hollow')).base = '#000000';
  });
  assert.throws(() => {
    /** @type {string[]} */ (Palette.look.cloak).push('#123456');
  });
  assert.throws(() => {
    /** @type {{ color: string }} */ (Palette.group('A')).color = '#123456';
  });
  assert.throws(() => {
    /** @type {Record<string, unknown>} */ (Palette.ui).extra = 1;
  });
});

test('palette.region: one frozen object per region, an unknown id falls back without throwing', () => {
  for (const region of REGIONS) assert.equal(Palette.region(region), Palette.region(region), 'no allocation per call');
  assert.equal(new Set(REGIONS.map((region) => Palette.region(region))).size, 5);
  for (const bad of ['zz_kernel', '', undefined, null, 'toString', '__proto__', 'hasOwnProperty', 7]) {
    const id = /** @type {string} */ (/** @type {unknown} */ (bad)); // not always a string, as an untyped caller could pass
    assert.equal(Palette.region(id), Palette.region('hearthglade'), String(bad));
  }
});

test('palette.region: tones are ordered and each region is its own place (DESIGN 2, 9)', () => {
  for (const region of REGIONS) {
    const palette = Palette.region(region);
    assert.ok(
      luminance(palette.dark) < luminance(palette.base) &&
        luminance(palette.base) < luminance(palette.midtone) &&
        luminance(palette.midtone) < luminance(palette.light),
      region + ': dark < base < mid < light',
    );
    assert.ok(contrast(palette.light, palette.base) >= 4, region + ': lit edges stand off the ground');
    assert.ok(contrast(palette.accent, palette.base) >= 3, region + ': the accent glow reads on the ground');
    assert.ok(
      minPairwise(
        KEYS.map((tone) => palette[tone]),
        deltaE,
      ) >= 8,
      region + ': seven different colors',
    );
  }
  const bases = REGIONS.map((region) => Palette.region(region).base),
    accents = REGIONS.map((region) => Palette.region(region).accent);
  assert.ok(minPairwise(bases, deltaE) >= 10, 'no two grounds alike: ' + minPairwise(bases, deltaE).toFixed(1));
  assert.ok(minPairwise(accents, deltaE) >= 18, 'no two glows alike: ' + minPairwise(accents, deltaE).toFixed(1));
  // Glimmerdeep is properly dark, and blue to violet. Cinderforge is red. Thornwood is green.
  const glimmerdeep = Palette.region('glimmerdeep');
  assert.ok(
    luminance(glimmerdeep.base) < 0.03 && luminance(glimmerdeep.base) === Math.min(...bases.map(luminance)),
    'Glimmerdeep has the darkest ground',
  );
  for (const tone of /** @type {const} */ (['base', 'midtone', 'alternate'])) {
    assert.ok(
      hue(glimmerdeep[tone]) >= 210 && hue(glimmerdeep[tone]) <= 285,
      'glimmerdeep.' + tone + ' hue ' + hue(glimmerdeep[tone]).toFixed(0),
    );
  }
  const cinderforge = Palette.region('cinderforge'),
    thornwood = Palette.region('thornwood'),
    hearthglade = Palette.region('hearthglade');
  for (const tone of /** @type {const} */ (['base', 'midtone'])) {
    assert.ok(hue(cinderforge[tone]) <= 15 || hue(cinderforge[tone]) >= 345, 'cinderforge.' + tone + ' is red');
    assert.ok(hue(thornwood[tone]) >= 85 && hue(thornwood[tone]) <= 140, 'thornwood.' + tone + ' is green');
    assert.ok(hue(hearthglade[tone]) >= 18 && hue(hearthglade[tone]) <= 40, 'hearthglade.' + tone + ' is warm brown');
  }
});

test('palette.hero: gold reads on every region floor, and nothing else wears it', () => {
  const gold = Palette.hero.gold;
  assert.ok(
    hue(gold) >= 30 && hue(gold) <= 48 && hue(Palette.hero.ember) >= 18 && hue(Palette.hero.ember) <= 34,
    'warm gold-orange',
  );
  assert.ok(
    luminance(Palette.hero.flame) > luminance(gold) && luminance(gold) > luminance(Palette.hero.ember),
    'core, body, foot',
  );
  for (const region of REGIONS) {
    const palette = Palette.region(region);
    assert.ok(contrast(gold, palette.base) >= 4.5, region + ' gold:base ' + contrast(gold, palette.base).toFixed(2));
    assert.ok(contrast(gold, palette.midtone) >= 3, region + ' gold:mid ' + contrast(gold, palette.midtone).toFixed(2));
    assert.ok(
      contrast(Palette.hero.ember, palette.base) >= 3,
      region + ' ember:base ' + contrast(Palette.hero.ember, palette.base).toFixed(2),
    );
    assert.ok(contrast(Palette.hero.flame, palette.base) >= 6, region + ' flame:base');
    for (const tone of KEYS) {
      assert.ok(
        deltaE(gold, palette[tone]) >= 10,
        region + '.' + tone + ' is too near hero gold: ' + deltaE(gold, palette[tone]).toFixed(1),
      );
      assert.ok(
        deltaE(Palette.hero.ember, palette[tone]) >= 10,
        region + '.' + tone + ' is too near hero ember: ' + deltaE(Palette.hero.ember, palette[tone]).toFixed(1),
      );
    }
  }
  for (const color of [
    ...GROUP_COLORS,
    ...RESOURCES.map((resource) => Palette.resource(resource)),
    ...Palette.look.cloak,
  ]) {
    assert.ok(
      deltaE(gold, color) >= 12 && deltaE(Palette.hero.ember, color) >= 12,
      color + ' is too near the hero golds',
    );
  }
});

test('palette.group: A to F fixed, glyph and color both differ, other names reuse the six by hash', () => {
  assert.deepEqual(
    LETTERS.map((letter) => Palette.group(letter).glyph),
    ['circle', 'diamond', 'triangle', 'square', 'star', 'cross'],
  );
  assert.equal(new Set(GROUP_COLORS).size, 6);
  for (const letter of LETTERS) assert.equal(Palette.group(letter), Palette.group(letter));
  const six = LETTERS.map((letter) => Palette.group(letter));
  for (const name of ['G', 'door', 'north', 'a', 'AA', '', 'toString', '__proto__']) {
    const group = Palette.group(name);
    assert.ok(six.includes(group), name);
    assert.equal(group, six[hashText(name) % 6], name + ' by hash');
    assert.equal(group, Palette.group(name), 'stable');
  }
  assert.ok(six.includes(Palette.group(/** @type {string} */ (/** @type {unknown} */ (undefined))))); // as an untyped caller could
  assert.ok(six.includes(Palette.group(3)));
});

test('palette.group: the six colors stay apart with and without color vision', () => {
  const normal = minPairwise(GROUP_COLORS, deltaE);
  assert.ok(normal >= 20, 'full color vision: ' + normal.toFixed(1));
  for (const mode of COLOR_VISION_MODES) {
    const seen = GROUP_COLORS.map((color) => simulate(color, mode));
    const nearest = minPairwise(seen, deltaE);
    assert.ok(nearest >= 17, mode + ': worst pair ' + nearest.toFixed(1));
    const gold = simulate(Palette.hero.gold, mode);
    for (const color of seen) assert.ok(deltaE(color, gold) >= 15, mode + ': a group color reads as the hero gold');
  }
  // The four groups rooms use most are the best separated.
  for (const mode of COLOR_VISION_MODES) {
    assert.ok(
      minPairwise(
        GROUP_COLORS.slice(0, 4).map((color) => simulate(color, mode)),
        deltaE,
      ) >= 20,
      mode + ' A-D',
    );
  }
});

test('palette.res: five resources, told apart, readable on every floor', () => {
  const columns = RESOURCES.map((resource) => Palette.resource(resource));
  assert.equal(new Set(columns).size, 5);
  assert.ok(minPairwise(columns, deltaE) >= 15, 'resources differ: ' + minPairwise(columns, deltaE).toFixed(1));
  for (const region of REGIONS) {
    for (const id of RESOURCES) {
      assert.ok(
        contrast(Palette.resource(id), Palette.region(region).base) >= 3,
        id + ' on ' + region + ': ' + contrast(Palette.resource(id), Palette.region(region).base).toFixed(2),
      );
    }
  }
  assert.ok(deltaE(Palette.resource('glim'), Palette.hero.flame) >= 12, 'glim is not the flame core');
  for (const bad of ['gold', '', undefined, 'toString']) {
    // as an untyped caller could
    assert.ok(isHex(Palette.resource(/** @type {string} */ (/** @type {unknown} */ (bad)))));
  }
  assert.equal(Palette.resource('nope'), Palette.resource('other'));
});

test('palette.ui: text and marks hold their contrast on parchment and on ink', () => {
  const uiPalette = Palette.ui;
  assert.ok(contrast(uiPalette.ink, uiPalette.parchment) >= 7);
  assert.ok(contrast(uiPalette.ink, uiPalette.parchmentDark) >= 7);
  assert.ok(contrast(uiPalette.parchment, uiPalette.ink) >= 7);
  assert.ok(contrast(uiPalette.brass, uiPalette.parchment) >= 4, 'brass is the colored text on parchment');
  assert.ok(contrast(uiPalette.dim, uiPalette.parchment) >= 3.5);
  assert.ok(
    contrast(uiPalette.gold, uiPalette.ink) >= 7 && contrast(uiPalette.brassLight, uiPalette.ink) >= 7,
    'gold and light brass belong on dark panels',
  );
  for (const tone of /** @type {const} */ (['danger', 'good'])) {
    assert.ok(
      contrast(uiPalette[tone], uiPalette.parchment) >= 3,
      tone + ' on parchment ' + contrast(uiPalette[tone], uiPalette.parchment).toFixed(2),
    );
    assert.ok(
      contrast(uiPalette[tone], uiPalette.ink) >= 3,
      tone + ' on ink ' + contrast(uiPalette[tone], uiPalette.ink).toFixed(2),
    );
  }
  assert.ok(
    luminance(uiPalette.parchmentDark) < luminance(uiPalette.parchment) &&
      luminance(uiPalette.brass) < luminance(uiPalette.brassLight),
  );
  assert.ok(
    deltaE(simulate(uiPalette.danger, 'deutan'), simulate(uiPalette.good, 'deutan')) >= 10,
    'danger and good differ without red-green vision',
  );
});

test('palette.look: every choice is distinct and none is a hero gold', () => {
  for (const part of /** @type {const} */ (['cloak', 'skin', 'hair'])) {
    const looks = Palette.look[part];
    assert.equal(new Set(looks).size, looks.length);
    assert.ok(minPairwise(looks, deltaE) >= 6, part + ' choices differ: ' + minPairwise(looks, deltaE).toFixed(1));
    for (const color of looks) assert.ok(deltaE(color, Palette.hero.gold) >= 10, part + ' ' + color);
  }
  for (let i = 1; i < 6; i++) {
    assert.ok(luminance(Palette.look.skin[i]) < luminance(Palette.look.skin[i - 1]), 'skin runs light to dark');
  }
});
