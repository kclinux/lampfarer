// Text that must fit the room it is drawn in, on the UI screens:
//   the creation screen's box below the rows holds every one of its texts (measured, not guessed);
//   no button hint on any screen is longer than the room it is drawn in;
//   the key line names Enter only for a focused widget that can be pressed, by what it does there;
//   on the journal's Gear tab, what a piece still lacks (or that it is ready) never overlaps the cost, never leaves
//   its card and is never cut, for every next level and every mix lacking, at a narrow and a wide measure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ctx, properties, Registry, Scenes, Game, State, Play, UI, step, ids, errors } from './ui.lib.mjs';
const { hintTexts, hintBox } = await import('../../src/ui/screens/create.js');
const lib = await import('../../src/ui/screens/_lib.js');
const { GEAR_CARD, gearCostRow } = await import('../../src/ui/screens/journal.js');
const { Widgets } = await import('../../src/ui/widgets.js');
const { TextDraw } = await import('../../src/gfx/text.js');
const { translate } = await import('../../src/core/strings.js');
const { upgradeCost } = await import('../../src/game/stats.js');
const { GEAR_SLOTS, RESOURCE_IDS } = await import('../../src/core/const.js');
/** @type {(id: string, value?: string | number | boolean) => void} activates a widget, then two steps */
const act = (id, value) => {
  assert.equal(UI.activate(id, value), true, 'widget ' + id + ' is live: ' + ids().join(' '));
  step();
  step();
};

test('create: the text of every row and every button hint fits the box below the rows', () => {
  const box = hintBox(),
    style = lib.styles().lightRich,
    all = hintTexts();
  assert.ok(all.length >= 20, 'name, looks, Begin, classes, boons, difficulties, attributes: ' + all.length);
  for (const text of all) {
    const lineCount = TextDraw.wrap(text, style, box.textWidth).length;
    assert.ok(
      lineCount <= box.lines && lineCount * box.lineHeight + 14 <= box.height,
      'fits: ' + JSON.stringify(text) + ' needs ' + lineCount + ' lines, the box holds ' + box.lines,
    );
  }
  assert.ok(box.y >= box.top, 'the box stays below the Difficulty row (' + box.y + ' >= ' + box.top + ')');
  assert.ok(box.lines >= 2, 'the class texts take two lines at this width');
});

/** @type {Record<string, Record<string, unknown>>} what each screen is opened with */
const params = {
  waystone: { roomId: 'zz_ui_first' },
  saveinfo: { kind: 'storage' },
  credits: { lines: [{ text: 'A', at: 0.5 }], duration: 2 },
};
/**
 * Opens a screen and moves the focus down through it, checking the key line of each focused widget.
 * @param {string} id the screen
 * @returns {Set<string>} the widgets that took the focus
 */
function walk(id) {
  UI.open(id, params[id]);
  step();
  step();
  /** @type {Set<string>} */
  const seen = new Set();
  for (let k = 0; k < 40; k++) {
    const focused = UI.snapshot().focused;
    if (focused === null || seen.has(focused)) break;
    seen.add(focused);
    UI.draw(ctx);
    const focusedWidget = UI.snapshot().widgets.find((widget) => widget.id === focused);
    assert.ok(Registry.get('screen', id), id + ' is registered');
    // A deliberate stand-in for the screen's UI: its records are the snapshot's, which have every field keyLine reads.
    const screenUi = /** @type {Parameters<typeof lib.keyLine>[0]} */ (
      /** @type {unknown} */ ({
        focused,
        item: (/** @type {string} */ widgetId) =>
          UI.snapshot().widgets.find((widget) => widget.id === widgetId) || null,
      })
    );
    const keys = lib.keyLine(screenUi, ['confirm', 'ui.key.select']);
    if (focusedWidget && focusedWidget.disabled) {
      assert.deepEqual(keys, [], id + ': no Enter for the disabled ' + focused);
    }
    step('down');
  }
  UI.close(id);
  step();
  return seen;
}

test('every screen: no button hint is longer than its room; Enter is named only for what can be pressed', async () => {
  Scenes.go('title');
  step();
  step();
  walk('options');
  walk('slots');
  UI.activate('new');
  step();
  step();
  act('begin');
  assert.equal(Scenes.current, 'play');
  Game.hero.points = 2;
  Game.res.glim = 3;
  for (const id of ['pause', 'journal', 'smith', 'waystone', 'hint', 'saveinfo', 'ring', 'board']) walk(id);
  assert.deepEqual(lib.overflows, [], 'hints cut by their room');
  // The Waystone with no other stone lit: only Stay, and Enter says what it does there.
  UI.open('waystone', params.waystone);
  step();
  step();
  const snapshot = UI.snapshot();
  assert.deepEqual(
    snapshot.widgets.filter((widget) => widget.screen === 'waystone').map((widget) => widget.id),
    ['stay'],
  );
  const line = lib.keyLine(
    {
      focused: snapshot.focused,
      item: () => /** @type {import('../../src/ui/widgets.js').WidgetRecord} */ ({ disabled: false }), // only disabled is read
    },
    ['confirm', 'ui.waystone.go'],
    (await import('../../src/ui/screens/waystone.js')).enterKey,
  );
  assert.deepEqual(line, ['confirm', 'ui.key.select'], 'Enter on Stay is not "Travel"');
  UI.close('waystone');
  // The pause card before the first save: "Not saved yet".
  assert.equal(translate('ui.pause.saved.none'), 'Not saved yet');
  assert.deepEqual(errors(), []);
});

// ---------------------------------------------------------------- the journal's Gear tab: the cost row
/** @typedef {import('../../src/gfx/text.js').TextStyle} TextStyle */
/**
 * A stand-in text measure: every character as wide as a share of the font size, whatever the font. No installed font
 * is read. The game names Palatino, Palatino Linotype, Book Antiqua, Georgia and the generic serif; their text
 * averages about 0.45 to 0.55 of the font size a character, so 0.375 is narrower than any and 0.625 wider than any.
 * @param {number} share the width of a character, in font sizes
 * @returns {(text: string, style: TextStyle) => number} the measure
 */
const perCharacter = (share) => (text, style) => text.length * share * (style.size || 18);
const MEASURES = { narrow: perCharacter(0.375), wide: perCharacter(0.625), harness: TextDraw.measure };
/**
 * Every status a card can show for a temper to `toLevel`: each mix of its resources lacking, each lacking by 1 and
 * by the whole amount, and "ready".
 * @param {number} toLevel the level the temper reaches
 * @returns {{ parts: string[], bad: boolean }[]} the statuses: their parts, and whether it is a list of what is lacking
 */
function statusesFor(toLevel) {
  const cost = upgradeCost(toLevel);
  assert.ok(cost, 'level ' + toLevel + ' has a cost');
  const lacking = RESOURCE_IDS.filter((id) => cost[id] > 0),
    out = [{ parts: [translate('ui.gear.ready')], bad: false }];
  for (let mask = 1; mask < 1 << lacking.length; mask++) {
    for (const whole of [false, true]) {
      /** @type {Record<string, number>} */
      const missing = {};
      lacking.forEach((id, i) => {
        if (mask & (1 << i)) missing[id] = whole ? cost[id] : 1;
      });
      out.push({ parts: lib.missingParts(missing), bad: true });
    }
  }
  return out;
}

test('journal gear: what a piece lacks never overlaps the cost, never leaves its card, never is cut', () => {
  const textStyles = lib.styles(),
    longest = translate('ui.gear.more', { amount: 300, res: translate('res.glim.name') });
  let cases = 0;
  for (const [name, measure] of Object.entries(MEASURES)) {
    for (let toLevel = 2; toLevel <= 5; toLevel++) {
      const cost = upgradeCost(toLevel),
        label = translate('ui.gear.next', { level: toLevel });
      assert.ok(cost);
      for (const status of statusesFor(toLevel)) {
        const style = status.bad ? textStyles.smallBad : textStyles.good,
          row = gearCostRow(label, cost, status.parts, style, measure),
          what = name + ', level ' + toLevel + ': ' + JSON.stringify(status.parts) + ' ' + JSON.stringify(row);
        cases++;
        assert.ok(row.fits, 'fits: ' + what);
        assert.equal(
          [row.beside, row.below].filter(Boolean).join(' '),
          status.parts.join(lib.LIST_SEPARATOR),
          'nothing cut or changed: ' + what,
        );
        assert.ok(GEAR_CARD.left + measure(label, textStyles.smallInk) < row.costX, 'the label ends before the cost');
        assert.equal(row.costWidth, Widgets.costWidth(cost, measure));
        assert.ok(row.costX + row.costWidth <= GEAR_CARD.right, 'the cost is inside the card: ' + what);
        if (row.beside) {
          assert.ok(row.besideX >= row.costX + row.costWidth, 'beside starts after the cost: ' + what);
          assert.ok(row.besideX + measure(row.beside, style) <= GEAR_CARD.right, 'beside ends in the card: ' + what);
        }
        assert.ok(GEAR_CARD.left + measure(row.below, style) <= GEAR_CARD.right, 'below ends in the card: ' + what);
      }
    }
  }
  // per measure: "ready" at each of 4 levels; 3 mixes of level 2's two resources and 7 of the three of levels 3 to 5,
  // each lacking by 1 and by the whole amount
  assert.equal(cases, 3 * (4 + 3 * 2 + 3 * 7 * 2), 'every status of levels 2 to 5, at each measure');
  // The longest status, all of level 5 lacking: whole on its own line at the narrow measure, split at the wide one.
  const parts = lib.missingParts(/** @type {Record<string, number>} */ (upgradeCost(5)));
  assert.equal(parts[0], longest);
  assert.equal(parts.join(lib.LIST_SEPARATOR), '300 more Glim, 5 more Cinder Ore, 1 more Warden Core');
  const label = translate('ui.gear.next', { level: 5 }),
    cost = /** @type {Record<string, number>} */ (upgradeCost(5));
  const narrow = gearCostRow(label, cost, parts, textStyles.smallBad, MEASURES.narrow);
  assert.deepEqual([narrow.beside, narrow.below], ['', parts.join(lib.LIST_SEPARATOR)]);
  const wide = gearCostRow(label, cost, parts, textStyles.smallBad, MEASURES.wide);
  assert.deepEqual([wide.beside, wide.below], ['300 more Glim,', '5 more Cinder Ore, 1 more Warden Core']);
  // The lines of a card keep apart and inside it: the 18 px ready text is the tallest status, the icons 18 px.
  assert.ok(GEAR_CARD.perk3Y + 8 <= GEAR_CARD.perk5Y - 8, 'the perk lines');
  assert.ok(GEAR_CARD.perk5Y + 8 <= GEAR_CARD.costY - 9, 'the level 5 perk and the cost row');
  assert.ok(GEAR_CARD.costY + 9 <= GEAR_CARD.statusY - 9, 'the cost row and the status line');
  assert.ok(GEAR_CARD.statusY + 9 <= GEAR_CARD.height, "the status line and the card's bottom");
});

test('journal gear: the rule: whole below when it fits there, else the leading parts beside the cost', () => {
  const style = lib.styles().smallBad,
    /** @type {(text: string) => number} ten px a character, whatever the style */
    measure = (text) => text.length * 10,
    cost = { glim: 1 }, // one entry: 20 + 10 + 12 = 42 px
    label = 'L', // "L" and its gap: the cost starts at 16 + 10 + 10 = 36, the status beside it at 36 + 42 + 6 = 84
    room = { beside: GEAR_CARD.right - 84, below: GEAR_CARD.right - GEAR_CARD.left };
  assert.deepEqual([room.beside, room.below], [333, 401], 'the card is 429 px wide');
  const fitsBelow = gearCostRow(label, cost, ['a'.repeat(40)], style, measure);
  assert.deepEqual([fitsBelow.costX, fitsBelow.besideX, fitsBelow.beside, fitsBelow.fits], [36, 84, '', true]);
  const parts = ['a'.repeat(30), 'b'.repeat(18), 'c'.repeat(18)]; // 700 px whole; "a, b," would be 510 beside
  const split = gearCostRow(label, cost, parts, style, measure);
  assert.deepEqual(
    [split.beside, split.below, split.fits],
    ['a'.repeat(30) + ',', 'b'.repeat(18) + ', ' + 'c'.repeat(18), true],
  );
  const tooWide = gearCostRow(label, cost, ['a'.repeat(41)], style, measure); // one part, 410 px: no room anywhere
  assert.deepEqual([tooWide.beside, tooWide.below, tooWide.fits], ['', 'a'.repeat(41), false], 'drawn whole, noted');
  assert.deepEqual(gearCostRow(label, cost, [], style, measure).below, '', 'no status, nothing drawn');
});

test('journal gear: Widgets.costWidth is what Widgets.cost draws; the tab draws each state without an error', () => {
  for (let toLevel = 2; toLevel <= 5; toLevel++) {
    const cost = upgradeCost(toLevel);
    assert.equal(Widgets.costWidth(cost), Widgets.cost(ctx, cost, 0, 0), 'level ' + toLevel);
  }
  const odd = { glim: 0, resin: -1, glass: 'x', ore: 7, relic: 'r' }; // only the ore is drawn
  assert.equal(Widgets.costWidth(odd), Widgets.cost(ctx, odd, 0, 0));
  assert.equal(Widgets.costWidth(null), 0);
  // The Gear tab, drawn: every text on a cost row or a status line keeps inside its card and off the others.
  Scenes.go('title');
  step();
  State.newGame({ seed: 5 });
  Game.pos.room = 'zz_ui_first';
  assert.equal(Play.start(), true);
  step();
  // Only what the journal draws is recorded: the HUD under it and the toasts over it are not the cards.
  const journal = Registry.get('screen', 'journal');
  assert.ok(journal && journal.draw);
  const realDraw = journal.draw;
  let recording = false;
  journal.draw = function (/** @type {Parameters<typeof realDraw>} */ ...args) {
    recording = true;
    try {
      realDraw.apply(this, args);
    } finally {
      recording = false;
    }
  };
  /** @type {Drawn[]} */
  const drawn = [];
  properties.fillText = (/** @type {string} */ text, /** @type {number} */ x, /** @type {number} */ y) => {
    if (recording) drawn.push({ text, x, y, align: properties.textAlign });
  };
  try {
    /** @type {Record<string, number>} */
    const gear = Game.gear;
    GEAR_SLOTS.forEach((slot, i) => (gear[slot] = [1, 2, 4, 5][i])); // next levels 2, 3, 5, and fully tempered
    UI.open('journal', { tab: 'gear' });
    step();
    for (const held of [0, 999]) {
      for (const id of RESOURCE_IDS) Game.res[id] = held; // all lacking, then all ready
      drawn.length = 0;
      UI.draw(ctx);
      const rows = drawn.filter((call) => rowOf(call.x, call.y) !== '');
      assert.ok(rows.length >= 10, 'the cost rows and the status lines were drawn: ' + rows.length);
      if (held === 0) {
        const texts = rows.map((call) => call.text);
        assert.ok(texts.includes('300 more Glim,'), 'the harness measures 9 px a character: level 5 splits');
        assert.ok(texts.includes('5 more Cinder Ore, 1 more Warden Core'));
      } else assert.ok(rows.some((call) => call.text === translate('ui.gear.ready')));
      checkApartAndInside(rows);
    }
    assert.deepEqual(errors(), []);
  } finally {
    journal.draw = realDraw;
    delete properties.fillText;
    UI.close('journal');
    step();
  }
});
/** @typedef {{ text: string, x: number, y: number, align: unknown }} Drawn a fillText call: its text, anchor and alignment */
/**
 * Checks that each text keeps inside its card, and off every other text on the same line of the same card.
 * @param {Drawn[]} rows the texts drawn on the cards' cost rows and status lines
 */
function checkApartAndInside(rows) {
  for (const call of rows) {
    const span = spanOf(call),
      cardX = GEAR_CARD.x + (call.x >= GEAR_CARD.x + GEAR_CARD.columnStep ? GEAR_CARD.columnStep : 0);
    assert.ok(span[0] >= cardX + GEAR_CARD.left, 'inside on the left: ' + JSON.stringify(call));
    assert.ok(span[1] <= cardX + GEAR_CARD.right, 'inside on the right: ' + JSON.stringify(call));
    for (const other of rows) {
      if (other === call || rowOf(other.x, other.y) !== rowOf(call.x, call.y)) continue;
      const otherSpan = spanOf(other);
      assert.ok(
        span[1] <= otherSpan[0] || otherSpan[1] <= span[0],
        'apart: ' + JSON.stringify(call) + ' and ' + JSON.stringify(other),
      );
    }
  }
}
/**
 * The card line a text is drawn on, if it is a cost row (its label and status at its middle, the amounts 1 px lower)
 * or a status line.
 * @param {number} x the text's anchor in px
 * @param {number} y the text's middle in px
 * @returns {string} "column,row,line", or '' for any other text
 */
function rowOf(x, y) {
  const column = x >= GEAR_CARD.x + GEAR_CARD.columnStep ? 1 : 0;
  for (let row = 0; row < 2; row++) {
    const top = GEAR_CARD.y + row * GEAR_CARD.rowStep;
    if (y === top + GEAR_CARD.costY || y === top + GEAR_CARD.costY + 1) return column + ',' + row + ',cost';
    if (y === top + GEAR_CARD.statusY) return column + ',' + row + ',status';
  }
  return '';
}
/**
 * Where a drawn text runs, by its anchor and alignment, at the measure it was drawn with.
 * @param {Drawn} call the fillText call
 * @returns {[number, number]} its left and right edges in px
 */
function spanOf(call) {
  const width = TextDraw.measure(call.text),
    left = call.align === 'right' ? call.x - width : call.align === 'center' ? call.x - width / 2 : call.x;
  return [left, left + width];
}
