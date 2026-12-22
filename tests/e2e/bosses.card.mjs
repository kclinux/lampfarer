// The name card of a boss met again (ARCHITECTURE 3.18): exactly one card per visit, for one second, and none over
// the fight once it has gone. A first meeting shows no card after its intro, which has a card of its own. The room's
// name, which the HUD shows on arrival in the same place, waits until the card has gone and then shows for its usual
// time: in no frame do their texts overlap.
// The count is taken on the canvas itself: every fillText of the boss's title line is recorded per rendered frame. Only
// a name card shows the title line (the health bar shows the name alone), and no card style draws a text shadow, so
// one card is one fillText of that line.
import assert from 'node:assert/strict';
import { pageCaller, gameCaller, loggedErrors, read } from './lib/scenario.mjs';
/** The content sets this scenario cannot run without; the runner skips it in a build without them. */
export const needs = ['bosses'];

/** @typedef {{ text: string, font: string, x0: number, x1: number, y0: number, y1: number }} DrawnText a text drawn, with its box */
/** @typedef {import('./lib/scenario.mjs').PageState} PageState */

const BOSSES = [
  { kind: 'briarmother', room: 'tw_08', copy: 'zz_bo_tw' },
  { kind: 'glasswarden', room: 'gd_08', copy: 'zz_bo_gd' },
  { kind: 'bellowsking', room: 'cf_08', copy: 'zz_bo_cf' },
  { kind: 'colossus', room: 'ho_03', copy: 'zz_bo_ho' },
];
const FRAMES = 150; // rendered steps watched per visit: the card's second and more than a second after it
const NAME_FRAMES = 240; // rendered steps watched for the room's name: the card's second, then its 2.2 s
// The texts' fonts, as the canvas names them: the card's two lines (cutscene.js TITLE and SUB), and the room's name
// and its region's (hud.js room and region).
const CARD_FONTS = /^(bold 44px|italic 20px) /,
  NAME_FONTS = /^(bold 30px|italic 18px) /;

/**
 * In the page: records every fillText of `line`, then renders `frames` steps one by one. Answers how many times the
 * line was drawn in each frame.
 * @param {import('./lib/scenario.mjs').PageApi} LF the debug API
 * @param {string} line the boss's title line
 * @param {number} frames how many steps to render
 * @returns {number[]} draws of the line per frame
 */
function drawsPerFrame(LF, line, frames) {
  const prototype = CanvasRenderingContext2D.prototype;
  const fill = prototype.fillText;
  let drawCount = 0;
  prototype.fillText = function (text, ...rest) {
    if (text === line) drawCount++;
    return fill.call(this, text, ...rest);
  };
  const out = [];
  try {
    for (let i = 0; i < frames; i++) {
      drawCount = 0;
      LF.step(1, true);
      out.push(drawCount);
    }
  } finally {
    prototype.fillText = fill;
  }
  return out;
}

/**
 * In the page: renders `frames` steps one by one and answers the texts drawn on the game canvas in each, with the box
 * measureText gives each one in the real font.
 * @param {import('./lib/scenario.mjs').PageApi} LF the debug API
 * @param {number} frames how many steps to render
 * @returns {DrawnText[][]} the texts per frame
 */
function textsPerFrame(LF, frames) {
  const prototype = CanvasRenderingContext2D.prototype;
  const fill = prototype.fillText;
  /** @type {DrawnText[]} */
  let frame = [];
  prototype.fillText = function (text, x, y, ...rest) {
    if (this.canvas.id === 'game') {
      const metrics = this.measureText(text);
      frame.push({
        text: String(text),
        font: this.font,
        x0: x - metrics.actualBoundingBoxLeft,
        x1: x + metrics.actualBoundingBoxRight,
        y0: y - metrics.actualBoundingBoxAscent,
        y1: y + metrics.actualBoundingBoxDescent,
      });
    }
    return fill.call(this, text, x, y, ...rest);
  };
  const out = [];
  try {
    for (let i = 0; i < frames; i++) {
      frame = [];
      LF.step(1, true);
      out.push(frame);
    }
  } finally {
    prototype.fillText = fill;
  }
  return out;
}

/** @type {(box: DrawnText, other: DrawnText) => boolean} */
const meets = (box, other) => box.x0 < other.x1 && other.x0 < box.x1 && box.y0 < other.y1 && other.y0 < box.y1;
/** @type {(box: DrawnText) => string} */
const show = (box) =>
  JSON.stringify(box.text) + ' [' + [box.x0, box.y0, box.x1, box.y1].map(Math.round).join(', ') + ']';

/**
 * In the page: steps until the fight is on, for at most 1800 steps.
 * @param {import('./lib/scenario.mjs').PageApi} LF the debug API
 * @returns {number} the steps it took, as stepUntil answers (below 0 when the fight never started)
 */
function stepToFight(LF) {
  return LF.stepUntil((/** @type {PageState} */ state) => state.mode === 'playing' && !!state.boss, 1800);
}

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 */
export async function run(page, evaluate) {
  const call = pageCaller(evaluate);
  const game = gameCaller(evaluate);
  /** @type {import('./lib/scenario.mjs').Registry} */
  const registry = await read(evaluate, 'LF.registry()');
  for (const boss of BOSSES) {
    const room = registry.room && registry.room.includes(boss.room) ? boss.room : boss.copy;
    // A first meeting: the intro plays and is skipped; then the fight, with no card over it.
    assert.equal(
      await game((LF, id) => {
        LF.manual(true);
        return LF.newGame({ seed: 7, room: id });
      }, room),
      true,
    );
    await evaluate('(LF.ui && LF.ui.close("talent"), LF.skipCutscene(), true)');
    assert.ok(/** @type {number} */ (await call(stepToFight)) >= 0, boss.kind + ': the fight starts after the intro');
    // A return: out of the arena and back in. The kernel's card is up at once and carries the title line.
    const line = await game((LF, id) => {
      LF.warp(id);
      return LF.cutscene().sub;
    }, room);
    assert.ok(typeof line === 'string' && line.length > 0, boss.kind + ': the card of a return shows the title line');
    /** @type {number[]} */
    const back = await call(drawsPerFrame, line, FRAMES);
    const shown = back.filter((draws) => draws > 0).length;
    assert.equal(Math.max(...back), 1, boss.kind + ': one name card on a return, never two: ' + JSON.stringify(back));
    assert.ok(shown >= 50 && shown <= 60, boss.kind + ': the card shows for about a second (' + shown + ' frames)');
    assert.deepEqual(back.slice(70), Array(FRAMES - 70).fill(0), boss.kind + ': no card once it has gone');
    // Another return, watched for the room's name as well.
    /** @type {string[]} */
    const card = await game((LF, id) => {
      LF.warp(id);
      const cutscene = LF.cutscene();
      return [cutscene.title, cutscene.sub];
    }, room);
    /** @type {DrawnText[][]} */
    const frames = await call(textsPerFrame, NAME_FRAMES);
    /** @type {number[]} */
    const cardAt = [],
      /** @type {number[]} */
      nameAt = [];
    frames.forEach((texts, i) => {
      const cardTexts = texts.filter((text) => CARD_FONTS.test(text.font) && card.includes(text.text));
      const nameTexts = texts.filter((text) => NAME_FONTS.test(text.font));
      if (cardTexts.length) cardAt.push(i);
      if (nameTexts.length) nameAt.push(i);
      for (const cardText of cardTexts) {
        for (const nameText of nameTexts) {
          assert.ok(
            !meets(cardText, nameText),
            boss.kind + ', frame ' + i + ': the card ' + show(cardText) + ' overlaps the room name ' + show(nameText),
          );
        }
      }
    });
    assert.ok(
      cardAt.length >= 50,
      boss.kind + ': the card shows on the second return too (' + cardAt.length + ' frames)',
    );
    assert.ok(nameAt.length > 0, boss.kind + ": the room's name shows after the card");
    assert.ok(
      nameAt[0] > cardAt[cardAt.length - 1],
      boss.kind +
        ": the room's name waits until the card has gone (card frames " +
        cardAt[0] +
        '-' +
        cardAt.at(-1) +
        ', name from frame ' +
        nameAt[0] +
        ')',
    );
    // 2.2 s at 60 steps a second, as on any return to a room.
    assert.ok(
      nameAt.length >= 125 && nameAt.length <= 135,
      boss.kind + ": the room's name shows " + nameAt.length + ' frames',
    );
    // The first meeting again, in a fresh game: after the intro nothing draws the title line.
    await game((LF, id) => LF.newGame({ seed: 7, room: id }), room);
    await evaluate('(LF.ui && LF.ui.close("talent"), LF.skipCutscene(), true)');
    assert.ok(/** @type {number} */ (await call(stepToFight)) >= 0);
    const first = await call(drawsPerFrame, line, FRAMES);
    assert.deepEqual(first, Array(FRAMES).fill(0), boss.kind + ': no name card over the fight after the intro');
    assert.deepEqual(await loggedErrors(evaluate), [], boss.kind + ': errors');
  }
}
