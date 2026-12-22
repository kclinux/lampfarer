// The canvas takes the keyboard focus (its tabindex in tools/template.html) and shows that it has it when the focus
// came from the keyboard: WCAG 2.2 success criterion 2.4.7, Focus Visible. The page's style sheet (tools/style.css)
// must not take the outline away; it draws one of at least 2 CSS pixels.
import assert from 'node:assert/strict';

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 */
export async function run(page) {
  // A player reaches the canvas with Tab from the browser's own bar, which the page never sees as a key press (the
  // game keeps Tab for itself once the page has the focus). The test makes the same keyboard-led focus: a key press,
  // so the browser counts the keyboard as the last way of input, then the focus moved to the canvas.
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.keyboard.press('Shift');
  await page.evaluate(() => /** @type {HTMLCanvasElement} */ (document.getElementById('game')).focus()); // the game page has it
  const ring = await page.evaluate(() => {
    const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('game')); // the game page has it
    const style = getComputedStyle(canvas);
    return {
      focused: document.activeElement === canvas,
      focusVisible: canvas.matches(':focus-visible'),
      outline: style.outlineStyle,
      width: parseFloat(style.outlineWidth),
    };
  });
  assert.ok(ring.focused, 'the canvas takes the focus');
  assert.ok(ring.focusVisible, 'keyboard focus matches :focus-visible');
  assert.notEqual(ring.outline, 'none', 'the focused canvas shows an outline');
  assert.ok(ring.width >= 2, 'the outline is at least 2px wide, measured ' + ring.width);
}
