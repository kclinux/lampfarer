// The smith's rows (src/ui/screens/smith.js): no text of a row overlaps another, and what the player still lacks
// ("30 more Glim, 5 more Thornresin") never runs into the cost beside it. Checked for every class, for the gear at
// every level that has a next one, and with nothing carried, with the Glim but not the materials, and with enough.
// Measured on the canvas itself: every fillText of one rendered frame is recorded with the box measureText gives for
// it in the real font, so what is checked is what the player sees.
import assert from 'node:assert/strict';
import { pageCaller, gameCaller, loggedErrors, read } from './lib/scenario.mjs';
import { CLASS_IDS, GEAR_SLOTS } from '../../src/core/const.js';
import { ECONOMY } from '../../src/world/economy.js';
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['ui'];

// The rows' place on the screen, as smith.js lays them out: the first row's top, the row height, and the band of
// the panel that holds the rows' texts (inside the shaded stripe, left of the Temper buttons).
const ROW_TOP = 110,
  ROW_HEIGHT = 78,
  ROWS_LEFT = 90,
  BUTTON_LEFT = 700;
// A cost amount is drawn 20 px right of its resource icon, which is 18 px wide and centered on the amount's line.
const ICON_GAP = 20,
  ICON_HALF = 9;
/**
 * A text drawn on the game canvas, with its anchor and its box, in canvas pixels.
 * @typedef {{ text: string, font: string, x: number, y: number, x0: number, x1: number, y0: number, y1: number }}
 *   TextBox
 */

/**
 * In the page: renders one frame and answers the box of every text drawn on the game canvas over the top screen's
 * dimmed backdrop, from measureText. Texts of the world under the backdrop (a room's title, the HUD) are left out:
 * the player cannot see them through the panel.
 * @param {import('./lib/scenario.mjs').PageApi} LF the debug API
 * @returns {TextBox[]} each text with its anchor and its box, in canvas pixels
 */
function textBoxes(LF) {
  const prototype = CanvasRenderingContext2D.prototype;
  const fillText = prototype.fillText,
    fillRect = prototype.fillRect;
  /** @type {TextBox[]} */
  let out = [];
  prototype.fillRect = function (x, y, width, height) {
    // A modal screen's backdrop covers the whole canvas: what was drawn before it is behind the screen.
    if (
      this.canvas.id === 'game' &&
      x <= 0 &&
      y <= 0 &&
      x + width >= this.canvas.width &&
      y + height >= this.canvas.height
    ) {
      out = [];
    }
    return fillRect.call(this, x, y, width, height);
  };
  prototype.fillText = function (text, x, y, ...rest) {
    if (this.canvas.id === 'game') {
      const metrics = this.measureText(text);
      out.push({
        text: String(text),
        font: this.font,
        x,
        y,
        x0: x - metrics.actualBoundingBoxLeft,
        x1: x + metrics.actualBoundingBoxRight,
        y0: y - metrics.actualBoundingBoxAscent,
        y1: y + metrics.actualBoundingBoxDescent,
      });
    }
    return fillText.call(this, text, x, y, ...rest);
  };
  try {
    LF.step(1, true);
  } finally {
    prototype.fillText = fillText;
    prototype.fillRect = fillRect;
  }
  return out;
}

/** @type {(box: TextBox, other: TextBox) => boolean} */
const meets = (box, other) => box.x0 < other.x1 && other.x0 < box.x1 && box.y0 < other.y1 && other.y0 < box.y1;
/** @type {(box: TextBox) => string} */
const show = (box) =>
  JSON.stringify(box.text) + ' [' + [box.x0, box.y0, box.x1, box.y1].map(Math.round).join(', ') + ']';

/**
 * Checks the texts of the four rows of one frame.
 * @param {ReturnType<typeof textBoxes>} boxes every text of the frame
 * @param {string} when the game state, for the messages
 * @returns {number} how many rows named something still lacking
 */
function checkRows(boxes, when) {
  let lacking = 0;
  for (let i = 0; i < GEAR_SLOTS.length; i++) {
    const top = ROW_TOP + i * ROW_HEIGHT;
    const row = boxes.filter((box) => box.y >= top && box.y < top + ROW_HEIGHT && box.x < BUTTON_LEFT);
    const at = when + ', row ' + (i + 1);
    assert.ok(row.length >= 2, at + ': the name and the next-level line are drawn');
    for (const box of row) {
      assert.ok(
        box.x0 >= ROWS_LEFT && box.x1 <= BUTTON_LEFT,
        at + ': ' + show(box) + ' stays between the icon and the button',
      );
      assert.ok(box.y0 >= top + 2 && box.y1 <= top + ROW_HEIGHT - 2, at + ': ' + show(box) + ' stays inside its row');
    }
    for (let first = 0; first < row.length; first++) {
      for (let second = first + 1; second < row.length; second++) {
        assert.ok(
          !meets(row[first], row[second]),
          at + ': ' + show(row[first]) + ' and ' + show(row[second]) + ' overlap',
        );
      }
    }
    // The amounts of the cost, each with its icon.
    const amounts = row
      .filter((box) => /^600 16px /.test(box.font) && /^\d+$/.test(box.text))
      .map((box) => ({
        ...box,
        x0: box.x - ICON_GAP - 1,
        y0: Math.min(box.y0, box.y - ICON_HALF),
        y1: Math.max(box.y1, box.y + ICON_HALF),
      }));
    const missing = row.filter((box) => /^\d+ more /.test(box.text));
    assert.ok(missing.length <= 1, at + ': what is lacking is drawn once');
    if (missing.length) {
      lacking++;
      assert.ok(amounts.length >= 2, at + ': the cost is drawn beside what is lacking');
      for (const amount of amounts) {
        assert.ok(
          !meets(missing[0], amount),
          at + ': the lacking text ' + show(missing[0]) + ' overlaps the cost ' + show(amount),
        );
      }
    }
  }
  return lacking;
}

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  const game = gameCaller(evaluate);
  let frames = 0,
    lacking = 0;
  for (const classId of CLASS_IDS) {
    for (let level = 1; level <= 4; level++) {
      const cost = ECONOMY.upgrade[/** @type {keyof typeof ECONOMY.upgrade} */ (level + 1)];
      /** @type {Record<string, number>[]} nothing carried; the Glim of the next level but none of its materials; and everything it costs */
      const purses = [{}, { glim: cost.glim }, cost];
      for (const purse of purses) {
        await game(
          (LF, heroClass, gearLevel, resources) => {
            LF.manual(true);
            LF.newGame({ seed: 7, cls: heroClass });
            LF.ui.close('talent');
            LF.grant({
              gear: { focus: gearLevel, mantle: gearLevel, greaves: gearLevel, lantern: gearLevel },
              res: resources,
            });
            LF.ui.open('smith');
            LF.step(2, true);
            return true;
          },
          classId,
          level,
          purse,
        );
        const when = classId + ', level ' + level + ', carrying ' + JSON.stringify(purse);
        /** @type {import('./lib/scenario.mjs').UiSnapshot} */
        const shown = await read(evaluate, 'LF.state().ui');
        assert.equal(shown.top, 'smith', when + ': the smith is open');
        const lackingRows = checkRows(await call(textBoxes), when);
        assert.equal(lackingRows, purse === cost ? 0 : 4, when + ': rows that name what is lacking');
        lacking += lackingRows;
        frames++;
      }
    }
    // Every level at once, so the rows hold the longest next-level texts and the three-material costs together.
    await game((LF, heroClass) => {
      LF.newGame({ seed: 7, cls: heroClass });
      LF.ui.close('talent');
      LF.grant({ gear: { focus: 2, mantle: 4, greaves: 3, lantern: 1 } });
      LF.ui.open('smith');
      LF.step(2, true);
      return true;
    }, classId);
    lacking += checkRows(await call(textBoxes), classId + ', mixed levels');
    frames++;
  }
  assert.equal(frames, CLASS_IDS.length * 13);
  // Per class: 4 levels x 2 purses that fall short x 4 rows, and the 4 rows of the mixed levels.
  assert.equal(lacking, CLASS_IDS.length * 36, 'rows that name what is lacking, checked');
  assert.deepEqual(await loggedErrors(evaluate), [], 'errors');
}
