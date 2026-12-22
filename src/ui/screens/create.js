// Character creation. ARCHITECTURE 3.19, DESIGN 4.2 and 4.3. Name, class, 4 free attribute points,
// one Boon, looks (cloak, skin, hair, style), difficulty. A live preview of the hero (the sprite play uses)
// and the numbers of the hero as the points are spent.
//
// Every number shown comes from the gameplay tables: the class base attributes (CLASS_BASE) and the stats
// a new hero would have (computeStats), never copied here. params: { slot }.
import { ATTRIBUTE_IDS, BOON_IDS, CLASS_IDS, DIFFICULTIES, indexIn } from '../../core/const.js';
import { defineScreen } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { TextDraw } from '../../gfx/text.js';
import { Palette } from '../../gfx/palette.js';
import { CLASS_BASE, TUNING, computeStats } from '../../game/stats.js';
import { Save } from '../../game/save.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';
import {
  styles,
  footer,
  keyLine,
  hintLine,
  drawHero,
  startNewGame,
  freeSlot,
  weaponName,
  formatStat,
  cleanName,
  heroName,
  nameMax,
  NAME_CHARACTER_FILTER,
  slotTaken,
  replaceText,
  VIEW_WIDTH,
  VIEW_HEIGHT,
} from './_lib.js';
import { clamp, TAU } from '../../core/mathx.js';
export { cleanName };

/** @typedef {{ cloak: number, skin: number, hair: number, style: number }} Look the hero's looks, each an index */
/**
 * What the creation screen keeps while open: the slot and whether replacing it was agreed; whether the question
 * about replacing it is up; the choices made so far; the points added to each attribute; and the preview's flash.
 * @typedef {{ slot: number, replace: boolean, guard: boolean, name: string, heroClass: string, boon: string,
 *   difficulty: string, look: Look, add: Record<string, number>, flash: number }} CreateData
 */
/** @typedef {import('../ui.js').ScreenUI<CreateData>} CreateUI */

/**
 * Focus wanted from enter() or a button: the widgets of the next layout are not declared yet, so it waits for them.
 * @param {CreateUI} ui the creation screen
 * @param {string} id the widget to focus
 */
function want(ui, id) {
  ui.focus(id);
} // the kernel keeps an id asked for outside layout until the next one
const POINTS = 4; // DESIGN 4.3: four free points (State.newGame caps at the same)
/** @type {Readonly<Record<string, number>>} how many choices each look has */
const LOOK_COUNT = { cloak: 8, skin: 6, hair: 8, style: 6 };
/** @type {ReadonlyArray<keyof Look>} */
const LOOKS = ['cloak', 'skin', 'hair', 'style'];
/** @type {ReadonlyArray<keyof typeof Palette.look>} the looks that are colors: each has a swatch beside its row */
const SWATCHES = ['cloak', 'skin', 'hair'];
const FOOT = ['up', 'ui.key.choose', 'left', 'ui.key.change', 'confirm', 'ui.key.select', 'cancel', 'ui.key.back'];
// Panel and column positions.
const PANEL_X = 16,
  PANEL_Y = 12,
  PANEL_WIDTH = VIEW_WIDTH - 32,
  PANEL_HEIGHT = VIEW_HEIGHT - 58;
const PREVIEW_X = PANEL_X + 18,
  PREVIEW_WIDTH = 222; // preview column
const MIDDLE_X = PREVIEW_X + PREVIEW_WIDTH + 12,
  MIDDLE_WIDTH = 372; // name, class, boon, looks, difficulty (wide: the choice shows its value in the middle 40%)
const RIGHT_X = MIDDLE_X + MIDDLE_WIDTH + 12,
  RIGHT_WIDTH = PANEL_X + PANEL_WIDTH - 18 - RIGHT_X; // attributes and numbers
const TOP = PANEL_Y + 62,
  ROW = 36,
  ROW_HEIGHT = 32,
  ATTRIBUTE_ROW = 34,
  ATTRIBUTE_ROW_HEIGHT = 30;
const ROWS_BOTTOM = TOP + (ROW + 4) + ROW + (ROW + 4) + 4 * ROW + 4 + ROW_HEIGHT; // the bottom of the Difficulty row (name, class, boon, four looks, difficulty)
const numbers = (function () {
  /** @type {Record<string, string[]>} each look's choices: '1', '2', ... */
  const out = {};
  for (const part of Object.keys(LOOK_COUNT)) {
    out[part] = [];
    for (let i = 0; i < LOOK_COUNT[part]; i++) out[part].push(String(i + 1));
  }
  return out;
})();

/**
 * The free points spent.
 * @param {CreateData} data the screen's data
 * @returns {number} the points added over all attributes
 */
function allocate(data) {
  let count = 0;
  for (let i = 0; i < ATTRIBUTE_IDS.length; i++) count += data.add[ATTRIBUTE_IDS[i]];
  return count;
}
/**
 * The hero as chosen so far, as computeStats reads one.
 * @param {CreateData} data the screen's data
 * @param {boolean} withPoints true to count the points added, false for the class's start
 * @returns {Parameters<typeof computeStats>[0]} the class, the Boon and the attributes; no talents or hearts
 */
function heroOf(data, withPoints) {
  const base = CLASS_BASE[data.heroClass].attributes;
  /** @type {Record<string, number>} */
  const attributes = {};
  for (let i = 0; i < ATTRIBUTE_IDS.length; i++) {
    const attribute = ATTRIBUTE_IDS[i];
    attributes[attribute] = Math.min(TUNING.attributeCap, base[attribute] + (withPoints ? data.add[attribute] : 0));
  }
  return { cls: data.heroClass, boon: data.boon, attrs: attributes, talents: [], hearts: 0 };
}
const GEAR1 = { focus: 1, mantle: 1, greaves: 1, lantern: 1 },
  NO_RELICS = { kindle: false, windstep: false, prism: false };
/**
 * The stats of the hero as chosen so far, with the first gear and no relics.
 * @param {CreateData} data the screen's data
 * @param {boolean} withPoints true to count the points added, false for the class's start
 * @returns {ReturnType<typeof computeStats>} the stats
 */
function stats(data, withPoints) {
  return computeStats(heroOf(data, withPoints), GEAR1, NO_RELICS, null);
}

// The rows of numbers under the attributes: [label key, value of stats, how it is shown].
// The stats shown under the attributes: [string key, stat field, how formatStat shows it].
/** @type {[string, 'maxHp' | 'shotDmg' | 'shotRate' | 'moveSpeed' | 'aetherRegen' | 'critChance', number][]} */
const NUMBERS = [
  ['ui.stat.health', 'maxHp', 0],
  ['ui.stat.damage', 'shotDmg', 1],
  ['ui.stat.rate', 'shotRate', 1],
  ['ui.stat.move', 'moveSpeed', 0],
  ['ui.stat.regen', 'aetherRegen', 1],
  ['ui.stat.crit', 'critChance', 2],
];

/**
 * Begin: starts the new game. The name rule is the save module's (see heroName in _lib.js): the field takes only what
 * the save keeps, up to its longest name, and Begin sends exactly the cleaned name the field then shows. A taken slot
 * first asks.
 * @param {CreateUI} ui the creation screen
 */
function begin(ui) {
  const data = ui.data,
    name = heroName(data.name);
  if (name === null) {
    UI.toast(translate('ui.create.badname'), { kind: 'warn' });
    want(ui, 'name');
    return;
  }
  data.name = name;
  // The slot holds something and nobody has said yes yet: ask, naming what goes, with No in front.
  if (slotTaken(data.slot) && !data.replace) {
    data.guard = true;
    want(ui, 'g_cancel');
    return;
  }
  /** @type {Record<string, number>} */
  const attributes = {};
  for (let i = 0; i < ATTRIBUTE_IDS.length; i++) attributes[ATTRIBUTE_IDS[i]] = data.add[ATTRIBUTE_IDS[i]];
  const look = { cloak: data.look.cloak, skin: data.look.skin, hair: data.look.hair, style: data.look.style };
  startNewGame({
    name,
    cls: data.heroClass,
    boon: data.boon,
    attrs: attributes,
    look,
    difficulty: data.difficulty,
    slot: data.slot,
    replace: data.replace === true,
  });
}

defineScreen(
  'create',
  /** @satisfies {import('../ui.js').ScreenDefinition<CreateData, { slot?: number, replace?: boolean }>} */ ({
    modal: true,
    pause: false,
    dim: 0.7,
    enter(ui, params) {
      const data = ui.data;
      data.slot =
        params && (params.slot === 0 || params.slot === 1 || params.slot === 2)
          ? params.slot
          : Math.max(0, freeSlot(Save.summaries()));
      data.replace = !!(params && params.replace === true); // only the slot picker's guard passes it, after a yes
      data.guard = false;
      data.name = heroName(translate('ui.create.defaultname')) || Save.DEFAULT_NAME;
      data.heroClass = CLASS_IDS[0];
      data.boon = BOON_IDS[0];
      data.difficulty = 'adventure';
      data.look = { cloak: 0, skin: 0, hair: 0, style: 0 };
      data.add = {};
      for (let i = 0; i < ATTRIBUTE_IDS.length; i++) data.add[ATTRIBUTE_IDS[i]] = 0;
      data.flash = 0;
      want(ui, 'class');
      hintMemo = null; // strings may have changed since: measure again
    },
    layout(ui) {
      const data = ui.data;
      if (data.guard) {
        // the question, and nothing else, takes the keys
        const summary = Save.summaries()[data.slot],
          glowY = VIEW_HEIGHT / 2 + 30,
          glowX = VIEW_WIDTH / 2 - 300;
        const text = summary && typeof summary.name === 'string' ? replaceText(summary) : translate('ui.guard.erased');
        ui.label('g_text', VIEW_WIDTH / 2, VIEW_HEIGHT / 2 - 66, text, {
          size: 20,
          align: 'center',
          color: Palette.ui.ink,
          maxWidth: 520,
        });
        if (summary && typeof summary.name === 'string') {
          ui.button(
            'g_export',
            glowX,
            glowY,
            190,
            44,
            translate('ui.guard.exportfirst'),
            function () {
              const ok = Save.exportSlot(data.slot, 'save');
              UI.toast(translate(ok ? 'ui.export.done' : 'ui.export.failed', { slot: data.slot + 1 }));
              Save.refresh();
            },
            { hint: translate('ui.guard.exportfirst.hint') },
          );
        }
        ui.button('g_yes', glowX + 205, glowY, 190, 44, translate('ui.guard.replace.yes'), function () {
          data.guard = false;
          data.replace = true;
          begin(ui);
        });
        ui.button('g_cancel', glowX + 410, glowY, 190, 44, translate('ui.guard.cancel'), function () {
          data.guard = false;
          want(ui, 'begin');
        });
        return;
      }
      let y = TOP;
      ui.textInput(
        'name',
        MIDDLE_X,
        y,
        MIDDLE_WIDTH,
        ROW_HEIGHT,
        data.name,
        nameMax(),
        NAME_CHARACTER_FILTER,
        function (value) {
          data.name = value;
        },
      );
      y += ROW + 4;
      const classNames = CLASS_IDS.map(function (classId) {
        return translate('class.' + classId + '.name');
      });
      ui.choice(
        'class',
        MIDDLE_X,
        y,
        MIDDLE_WIDTH,
        ROW_HEIGHT,
        translate('ui.create.class'),
        classNames,
        indexIn(CLASS_IDS, data.heroClass),
        function (index) {
          data.heroClass = CLASS_IDS[index];
          // Points stay spent, but never past the cap of an attribute (the new class may start higher).
          const base = CLASS_BASE[data.heroClass].attributes;
          for (let k = 0; k < ATTRIBUTE_IDS.length; k++) {
            const attribute = ATTRIBUTE_IDS[k];
            data.add[attribute] = clamp(data.add[attribute], 0, Math.max(0, TUNING.attributeCap - base[attribute]));
          }
          data.flash = 0.35;
        },
      );
      y += ROW;
      const boonNames = BOON_IDS.map(function (boon) {
        return translate('boon.' + boon + '.name');
      });
      ui.choice(
        'boon',
        MIDDLE_X,
        y,
        MIDDLE_WIDTH,
        ROW_HEIGHT,
        translate('ui.create.boon'),
        boonNames,
        indexIn(BOON_IDS, data.boon),
        function (index) {
          data.boon = BOON_IDS[index];
        },
      );
      y += ROW + 4;
      for (let k = 0; k < LOOKS.length; k++) {
        const key = LOOKS[k],
          label = translate('ui.create.look.' + key);
        ui.choice(
          'look_' + key,
          MIDDLE_X,
          y,
          MIDDLE_WIDTH,
          ROW_HEIGHT,
          label,
          numbers[key],
          data.look[key],
          function (index) {
            data.look[key] = index;
          },
        );
        y += ROW;
      }
      y += 4;
      const difficultyNames = DIFFICULTIES.map(function (difficulty) {
        return translate('ui.diff.' + difficulty);
      });
      ui.choice(
        'diff',
        MIDDLE_X,
        y,
        MIDDLE_WIDTH,
        ROW_HEIGHT,
        translate('ui.create.diff'),
        difficultyNames,
        indexIn(DIFFICULTIES, data.difficulty),
        function (index) {
          data.difficulty = DIFFICULTIES[index];
        },
      );

      // Attributes: a slider each, from the class's start to start + 4. Left and right spend and take back.
      const base = CLASS_BASE[data.heroClass].attributes,
        left = POINTS - allocate(data);
      for (let k = 0; k < ATTRIBUTE_IDS.length; k++) {
        const attribute = ATTRIBUTE_IDS[k],
          baseValue = base[attribute];
        ui.slider(
          'attr_' + attribute,
          RIGHT_X,
          TOP + 34 + k * ATTRIBUTE_ROW,
          RIGHT_WIDTH,
          ATTRIBUTE_ROW_HEIGHT,
          translate('attr.' + attribute + '.name'),
          baseValue + data.add[attribute],
          baseValue,
          Math.min(TUNING.attributeCap, baseValue + POINTS),
          1,
          function (value) {
            const wanted = Math.max(0, Math.round(value) - baseValue),
              now = data.add[attribute];
            data.add[attribute] = Math.min(wanted, now + (POINTS - allocate(data)));
          },
        );
      }
      ui.button(
        'begin',
        RIGHT_X + RIGHT_WIDTH - 150,
        PANEL_Y + PANEL_HEIGHT - 50,
        150,
        40,
        translate('ui.create.begin'),
        function () {
          begin(ui);
        },
        { hint: left > 0 ? translate('ui.create.begin.left', { points: left }) : translate('ui.create.begin.hint') },
      );
      ui.button('back', RIGHT_X, PANEL_Y + PANEL_HEIGHT - 50, 110, 40, translate('ui.back'), function () {
        UI.close('create');
      });
    },
    update(ui, dt) {
      const data = ui.data;
      if (data.flash > 0) data.flash = Math.max(0, data.flash - dt);
      // Out of the field, it shows exactly the name that will be saved (spaces at the ends dropped).
      if (ui.focused !== 'name' && !data.guard) {
        const name = heroName(data.name);
        if (name !== null && name !== data.name) data.name = name;
      }
    },
    draw(ctx, ui) {
      const textStyles = styles(),
        data = ui.data,
        palette = Palette.ui;
      if (data.guard) {
        Widgets.panel(ctx, VIEW_WIDTH / 2 - 330, VIEW_HEIGHT / 2 - 120, 660, 220, 'parchment');
        ui.drawWidgets(ctx);
        hintLine(ctx, ui.hintText, VIEW_WIDTH / 2, VIEW_HEIGHT / 2 + 86, textStyles.smallCentered, 620, 1);
        return;
      }
      Widgets.panel(ctx, PANEL_X, PANEL_Y, PANEL_WIDTH, PANEL_HEIGHT, 'parchment');
      Widgets.title(ctx, translate('ui.create.title'), PANEL_X, PANEL_Y + 6, PANEL_WIDTH);

      // Preview: the hero from the front, as play draws it, standing and walking in turn.
      Widgets.panel(ctx, PREVIEW_X, TOP, PREVIEW_WIDTH, 200, 'dark');
      const frame = Math.floor(ui.time / 2.4) % 2 === 0 ? 0 : 1 + (Math.floor(ui.time * 8) % 4),
        view = 2,
        flip = 1; // from the front: stands, then walks
      ctx.fillStyle = Widgets.rgba(palette.ink, 0.35);
      ctx.beginPath();
      ctx.ellipse(PREVIEW_X + PREVIEW_WIDTH / 2, TOP + 169, 46, 10, 0, 0, TAU);
      ctx.fill();
      drawHero(ctx, data.heroClass, data.look, PREVIEW_X + PREVIEW_WIDTH / 2, TOP + 172, 3, frame, view, flip);
      if (data.flash > 0) {
        ctx.globalAlpha = data.flash;
        ctx.fillStyle = palette.gold;
        ctx.fillRect(PREVIEW_X + 4, TOP + 4, PREVIEW_WIDTH - 8, 192);
        ctx.globalAlpha = 1;
      }
      const shown = heroName(data.name); // the name that will be saved, or why there is none
      if (shown !== null) {
        TextDraw.draw(ctx, shown, PREVIEW_X + PREVIEW_WIDTH / 2, TOP + 184, textStyles.lightCentered);
      } else {
        TextDraw.draw(
          ctx,
          translate('ui.create.noname'),
          PREVIEW_X + PREVIEW_WIDTH / 2,
          TOP + 184,
          textStyles.badCentered,
        );
      }
      // The class in plain words: its weapon, its skill, its gift.
      const base = CLASS_BASE[data.heroClass];
      let y = TOP + 214;
      TextDraw.draw(
        ctx,
        translate('ui.create.weapon', { weapon: weaponName(data.heroClass) }),
        PREVIEW_X,
        y,
        textStyles.h3,
      );
      y += 14;
      y +=
        TextDraw.rich(
          ctx,
          translate('class.' + data.heroClass + '.desc'),
          PREVIEW_X,
          y,
          textStyles.richSmall,
          PREVIEW_WIDTH,
        ) + 6;
      TextDraw.draw(
        ctx,
        translate('ui.create.skill', { skill: translate('skill.' + base.skill + '.name') }),
        PREVIEW_X,
        y + 8,
        textStyles.h3,
      );
      y += 22;
      y +=
        TextDraw.rich(
          ctx,
          translate('skill.' + base.skill + '.desc'),
          PREVIEW_X,
          y,
          textStyles.richSmall,
          PREVIEW_WIDTH,
        ) + 4;
      TextDraw.rich(
        ctx,
        translate('class.' + data.heroClass + '.passive'),
        PREVIEW_X,
        y,
        textStyles.richSmall,
        PREVIEW_WIDTH,
      );

      ui.drawWidgets(ctx);
      // Swatches of the color looks, beside their rows.
      for (let k = 0; k < SWATCHES.length; k++) {
        const key = SWATCHES[k],
          item = ui.item('look_' + key),
          colors = Palette.look && Palette.look[key];
        if (!item || !colors) continue;
        ctx.fillStyle = colors[data.look[key]] || palette.dim;
        ctx.beginPath();
        ctx.arc(item.x + item.w * 0.72 - item.w * 0.2 - 22, item.y + item.h / 2, 8, 0, TAU);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = palette.ink;
        ctx.stroke();
      }

      // Attributes: points left, then the numbers of this hero, with what the points add.
      const left = POINTS - allocate(data);
      TextDraw.draw(ctx, translate('ui.create.attrs'), RIGHT_X, TOP + 14, textStyles.h2);
      TextDraw.draw(
        ctx,
        translate(left === 1 ? 'ui.create.left1' : 'ui.create.left', { points: left }),
        RIGHT_X + RIGHT_WIDTH,
        TOP + 14,
        left > 0 ? textStyles.goodRight : textStyles.smallRight,
      );
      const statsBefore = stats(data, false),
        statsAfter = stats(data, true);
      const numbersY = TOP + 34 + ATTRIBUTE_IDS.length * ATTRIBUTE_ROW + 12;
      Widgets.divider(ctx, RIGHT_X, numbersY - 6, RIGHT_WIDTH);
      for (let k = 0; k < NUMBERS.length; k++) {
        const statRow = NUMBERS[k],
          before = statsBefore[statRow[1]],
          after = statsAfter[statRow[1]],
          rowY = numbersY + 10 + k * 22;
        TextDraw.draw(ctx, translate(statRow[0]), RIGHT_X + 8, rowY, textStyles.smallInk);
        TextDraw.draw(ctx, formatStat(after, statRow[2]), RIGHT_X + RIGHT_WIDTH - 70, rowY, textStyles.number);
        if (formatStat(after, statRow[2]) !== formatStat(before, statRow[2])) {
          TextDraw.draw(
            ctx,
            '+' + formatStat(after - before, statRow[2]),
            RIGHT_X + RIGHT_WIDTH - 8,
            rowY,
            textStyles.goodRight,
          );
        }
      }
      // What the focused row means.
      // The box is as tall as the longest of all these texts needs at this width (measured, see hintBox).
      const description = describe(ui.focused, data) || ui.hintText;
      if (description) {
        const box = hintBox();
        Widgets.panel(ctx, box.x, box.y, box.width, box.height, 'tooltip');
        TextDraw.rich(ctx, description, box.x + 10, box.y + HINT_PAD, textStyles.lightRich, box.textWidth);
      }
      footer(ctx, VIEW_HEIGHT - 22, keyLine(ui, FOOT));
    },
    back(ui) {
      if (ui.data.guard) {
        ui.data.guard = false;
        want(ui, 'begin');
        return;
      }
      UI.close('create');
    },
  }),
);

/**
 * Every text the box below the rows can hold: each row's meaning, and the hints of the name, look and Begin rows.
 * @returns {string[]} the texts, translated
 */
export function hintTexts() {
  const out = [
    translate('ui.create.name.hint', { limit: nameMax() }),
    translate('ui.create.look.hint'),
    translate('ui.create.begin.hint'),
  ];
  for (let count = 1; count <= POINTS; count++) out.push(translate('ui.create.begin.left', { points: count }));
  for (const classId of CLASS_IDS) out.push(translate('class.' + classId + '.desc'));
  for (const boon of BOON_IDS) out.push(translate('boon.' + boon + '.desc'));
  for (const difficulty of DIFFICULTIES) out.push(translate('ui.diff.' + difficulty + '.desc'));
  for (const attribute of ATTRIBUTE_IDS) out.push(translate('attr.' + attribute + '.desc'));
  return out;
}
const HINT_PAD = 7,
  HINT_BOTTOM = PANEL_Y + PANEL_HEIGHT - 6,
  HINT_WIDTH = RIGHT_X - MIDDLE_X - 12;
/** @type {{ x: number, y: number, width: number, height: number, textWidth: number, lines: number, lineHeight: number, top: number } | null} */
let hintMemo = null;
/**
 * The hint box below the rows, sized once for the longest text.
 * @returns {{ x: number, y: number, width: number, height: number, textWidth: number, lines: number, lineHeight: number, top: number }} the box,
  the text width, the lines the longest text needs, the line height, and the highest point it may reach up to (the
  bottom of the last row above it)
 */
export function hintBox() {
  if (hintMemo) return hintMemo;
  const style = styles().lightRich,
    textWidth = HINT_WIDTH - 20,
    lineHeight = Math.round((style.size || 16) * 1.35);
  let lines = 1;
  const all = hintTexts();
  for (let i = 0; i < all.length; i++) lines = Math.max(lines, TextDraw.wrap(all[i], style, textWidth).length);
  const height = lines * lineHeight + HINT_PAD * 2;
  hintMemo = {
    x: MIDDLE_X,
    y: HINT_BOTTOM - height,
    width: HINT_WIDTH,
    height,
    textWidth,
    lines,
    lineHeight,
    top: ROWS_BOTTOM,
  };
  return hintMemo;
}

/**
 * What the focused row means, for the box below the rows.
 * @param {string | null} id the focused widget's id
 * @param {CreateData} data the screen's data
 * @returns {string} the text, or '' for a row with none
 */
function describe(id, data) {
  if (!id) return '';
  if (id === 'name') return translate('ui.create.name.hint', { limit: nameMax() });
  if (id === 'class') return translate('class.' + data.heroClass + '.desc');
  if (id === 'boon') return translate('boon.' + data.boon + '.desc');
  if (id === 'diff') return translate('ui.diff.' + data.difficulty + '.desc');
  if (id.slice(0, 5) === 'attr_') return translate('attr.' + id.slice(5) + '.desc');
  if (id.slice(0, 5) === 'look_') return translate('ui.create.look.hint');
  return '';
}
