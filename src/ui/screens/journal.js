// Journal. ARCHITECTURE 3.19. Tabs: Character, Gear, Quests, Codex, Map. params.tab: index or name.
// Character: who the hero is, level and experience, attributes with points to spend, boon, talents and the
// numbers they add up to (Hero.stats, computed by the gameplay tables). Gear: the four pieces, their perks,
// and what the next temper costs ("2 more Deepglass"). Quests and bounties with their steps. The codex.
// The map of each region, and fast travel between found Waystones while standing at one (DESIGN 6.3).
import { ATTRIBUTE_IDS, GEAR_SLOTS, REGION_IDS, indexIn } from '../../core/const.js';
import { defineScreen, Registry } from '../../core/registry.js';
import { translate, Strings } from '../../core/strings.js';
import { TextDraw } from '../../gfx/text.js';
import { Palette } from '../../gfx/palette.js';
import { Sprites } from '../../gfx/sprites.js';
import { Game } from '../../game/state.js';
import { Play } from '../../game/play.js';
import { Hero } from '../../game/hero/hero.js';
import { Progress } from '../../game/progress.js';
import { Quests } from '../../game/quests.js';
import { TUNING, xpToNext } from '../../game/stats.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';
import {
  styles,
  footer,
  keyLine,
  hintLine,
  talentsInTreeOrder,
  drawHero,
  className,
  gearName,
  regionName,
  roomName,
  atWaystone,
  formatStat,
  missingParts,
  LIST_SEPARATOR,
  VIEW_WIDTH,
  VIEW_HEIGHT,
} from './_lib.js';
import { TAU } from '../../core/mathx.js';

/** @typedef {Record<string, import('../../gfx/text.js').TextStyle>} Styles the screens' text styles, as styles() makes them */
/**
 * What the journal keeps while open: the tab, the chosen quest, codex entry and Waystone, and the region on the map.
 * @typedef {{ tab: number, questIndex: number, codexIndex: number, waystoneIndex: number, region: string }} JournalData
 */
/** @typedef {import('../ui.js').ScreenUI<JournalData>} JournalUI */

const TAB_IDS = ['character', 'gear', 'quests', 'codex', 'map'];
const PANEL_X = 14,
  PANEL_Y = 10,
  PANEL_WIDTH = VIEW_WIDTH - 28,
  PANEL_HEIGHT = VIEW_HEIGHT - 50;
const CONTENT_X = PANEL_X + 22,
  CONTENT_Y = PANEL_Y + 104,
  CONTENT_WIDTH = PANEL_WIDTH - 44,
  CONTENT_HEIGHT = PANEL_HEIGHT - 116;
const FOOT = ['tabPrev', 'ui.key.tabs', 'up', 'ui.key.choose', 'confirm', 'ui.key.select', 'cancel', 'ui.key.back'];

// ---------------------------------------------------------------- shared bits
/**
 * A quest's or bounty's title.
 * @param {string} id the quest id
 * @returns {string} the title, or '' when it has none
 */
function questTitle(id) {
  const definition = Registry.get('quest', id);
  const titleKey = (definition && definition.kind === 'bounty' ? 'bounty.' : 'quest.') + id + '.title';
  return Strings.has(titleKey) ? translate(titleKey) : '';
}
/**
 * The quests and bounties to list: the active ones, then the done ones, each part in the quests' order.
 * @returns {string[]} their ids
 */
function questRows() {
  /** @type {string[]} */
  const act = [];
  /** @type {string[]} */
  const done = [];
  for (const id of Registry.ids('quest')) {
    const state = Quests.state(id);
    if (state === 'locked' || !questTitle(id)) continue;
    (state === 'active' ? act : done).push(id);
  }
  /**
   * The quests' order.
   * @param {string} left a quest id
   * @param {string} right a quest id
   * @returns {number} below 0 when left comes first
   */
  const order = function (left, right) {
    return Quests.order(left) - Quests.order(right);
  };
  act.sort(order);
  done.sort(order);
  return act.concat(done);
}
/**
 * The codex entries found.
 * @returns {string[]} their ids, in the registry's order
 */
function codexRows() {
  /** @type {string[]} */
  const out = [];
  for (const id of Registry.ids('codex')) if (Game.codex.has(id)) out.push(id);
  return out;
}
/**
 * A codex entry's title.
 * @param {string} id the entry id
 * @returns {string} the title
 */
function codexTitle(id) {
  const definition = Registry.get('codex', id);
  return Strings.resolve('codex.' + id + '.title', definition && definition.title ? definition.title : '');
}
/**
 * A codex entry's text.
 * @param {string} id the entry id
 * @returns {string} the text
 */
function codexBody(id) {
  const definition = Registry.get('codex', id);
  return Strings.resolve('codex.' + id + '.body', definition && definition.body ? definition.body : '');
}
/**
 * Whether the hero has been in a room.
 * @param {string} id the room id
 * @returns {boolean} true when visited
 */
function visited(id) {
  return Game.flags.has('visited.' + id) || Game.rooms.has(id);
}
/**
 * The regions with a map room visited, in story order.
 * @returns {string[]} their ids
 */
function mapRegions() {
  /** @type {string[]} */
  const out = [];
  for (let i = 0; i < REGION_IDS.length; i++) {
    const region = REGION_IDS[i];
    for (const id of Registry.ids('room')) {
      const definition = Registry.get('room', id);
      if (definition && definition.region === region && Array.isArray(definition.map) && visited(id)) {
        out.push(region);
        break;
      }
    }
  }
  return out;
}
/**
 * Where a room's region comes in the story.
 * @param {string} id a registered room id
 * @returns {number} the region's index in REGION_IDS
 */
function regionRank(id) {
  const definition = Registry.get('room', id);
  return definition ? indexIn(REGION_IDS, definition.region) : -1;
}
/**
 * The Waystones found, by region in story order, then by room id.
 * @returns {string[]} their room ids
 */
function travelRows() {
  /** @type {string[]} */
  const out = [];
  for (const id of Game.waystones) if (Registry.has('room', id)) out.push(id);
  out.sort(function (left, right) {
    const leftRank = regionRank(left),
      rightRank = regionRank(right);
    return leftRank - rightRank || (left < right ? -1 : 1);
  });
  return out;
}

defineScreen(
  'journal',
  /** @satisfies {import('../ui.js').ScreenDefinition<JournalData, { tab?: number | string }>} */ ({
    modal: true,
    pause: true,
    dim: 0.6,
    enter(ui, params) {
      const data = ui.data,
        tab = params && params.tab;
      data.tab =
        typeof tab === 'number' && tab >= 0 && tab < TAB_IDS.length
          ? tab | 0
          : typeof tab === 'string' && TAB_IDS.indexOf(tab) >= 0
            ? TAB_IDS.indexOf(tab)
            : 0;
      data.questIndex = 0;
      data.codexIndex = 0;
      data.waystoneIndex = 0;
      const regions = mapRegions(),
        here = Play.room ? Play.room.definition.region : '';
      data.region = regions.indexOf(here) >= 0 ? here : regions[0] || here;
    },
    layout(ui) {
      const data = ui.data;
      ui.tabs(
        'tabs',
        PANEL_X + 120,
        PANEL_Y + 58,
        PANEL_WIDTH - 240,
        36,
        TAB_IDS.map(function (tab) {
          return translate('ui.journal.' + tab);
        }),
        data.tab,
        function (index) {
          data.tab = index;
        },
      );
      const tab = TAB_IDS[data.tab];
      if (tab === 'character') layoutCharacter(ui);
      else if (tab === 'quests') {
        const rows = questRows().map(function (id) {
          return { id, text: questTitle(id), done: Quests.state(id) === 'done', selected: false };
        });
        if (data.questIndex >= rows.length) data.questIndex = Math.max(0, rows.length - 1);
        if (rows.length) rows[data.questIndex].selected = true;
        if (rows.length) {
          ui.list(
            'qlist',
            CONTENT_X,
            CONTENT_Y,
            330,
            CONTENT_HEIGHT - 10,
            rows,
            data.questIndex,
            function (index) {
              data.questIndex = index;
            },
            { rowHeight: 34, drawRow: rowQuest },
          );
        }
      } else if (tab === 'codex') {
        const rows = codexRows().map(function (id) {
          return { id, text: codexTitle(id), selected: false };
        });
        if (data.codexIndex >= rows.length) data.codexIndex = Math.max(0, rows.length - 1);
        if (rows.length) rows[data.codexIndex].selected = true;
        if (rows.length) {
          ui.list(
            'clist',
            CONTENT_X,
            CONTENT_Y + 26,
            330,
            CONTENT_HEIGHT - 36,
            rows,
            data.codexIndex,
            function (index) {
              data.codexIndex = index;
            },
            { rowHeight: 34, drawRow: rowCodex },
          );
        }
      } else if (tab === 'map') layoutMap(ui);
    },
    draw(ctx, ui) {
      const data = ui.data,
        textStyles = styles(),
        tab = TAB_IDS[data.tab];
      Widgets.panel(ctx, PANEL_X, PANEL_Y, PANEL_WIDTH, PANEL_HEIGHT, 'parchment');
      Widgets.title(ctx, translate('ui.journal.title'), PANEL_X, PANEL_Y + 6, PANEL_WIDTH);
      if (tab === 'character') drawCharacter(ctx, ui, textStyles);
      else if (tab === 'gear') drawGear(ctx, ui, textStyles);
      else if (tab === 'quests') drawQuests(ctx, ui, textStyles);
      else if (tab === 'codex') drawCodex(ctx, ui, textStyles);
      else drawMap(ctx, ui, textStyles);
      ui.drawWidgets(ctx);
      hintLine(
        ctx,
        ui.hintText,
        PANEL_X + PANEL_WIDTH / 2,
        PANEL_Y + PANEL_HEIGHT - 18,
        textStyles.smallCentered,
        PANEL_WIDTH - 40,
        1,
      );
      footer(ctx, VIEW_HEIGHT - 20, keyLine(ui, FOOT));
    },
    back() {
      UI.close('journal');
    },
  }),
);

// ---------------------------------------------------------------- Character
/**
 * The hero's value of an attribute.
 * @param {string} attribute an attribute id (ATTRIBUTE_IDS)
 * @returns {number} its value
 */
function attributeOf(attribute) {
  /** @type {Readonly<Record<string, number>>} */
  const attributes = Game.hero.attrs;
  return attributes[attribute];
}
/**
 * The Character tab's widgets: a + for each attribute, and the talent pick when one waits.
 * @param {JournalUI} ui the journal
 */
function layoutCharacter(ui) {
  const hero = Game.hero;
  for (let i = 0; i < ATTRIBUTE_IDS.length; i++) {
    const attribute = ATTRIBUTE_IDS[i],
      can = hero.points > 0 && attributeOf(attribute) < TUNING.attributeCap;
    ui.button(
      'add_' + attribute,
      CONTENT_X + 520,
      CONTENT_Y + 32 + i * 38,
      34,
      30,
      '+',
      function () {
        Progress.spendPoint(attribute);
      },
      can
        ? { hint: translate('attr.' + attribute + '.desc') }
        : {
            disabled: true,
            hint: hero.points > 0 ? translate('ui.journal.attr.cap') : translate('attr.' + attribute + '.desc'),
          },
    );
  }
  if (Progress.talentChoice() && Registry.has('screen', 'talent')) {
    ui.button(
      'talent',
      CONTENT_X + 300,
      CONTENT_Y + 256,
      254,
      36,
      translate('ui.journal.talent.pick'),
      function () {
        UI.open('talent');
      },
      { hint: translate('ui.journal.talent.hint') },
    );
  }
}
/**
 * Draws the Character tab: the portrait, level and experience, Boon, attributes, talents and the numbers.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {JournalUI} ui the journal
 * @param {Styles} textStyles the text styles
 */
function drawCharacter(ctx, ui, textStyles) {
  const hero = Game.hero,
    palette = Palette.ui;
  // Portrait.
  ctx.fillStyle = Widgets.rgba(palette.ink, 0.16);
  Widgets.roundedRect(ctx, CONTENT_X, CONTENT_Y, 260, 190, 10);
  ctx.fill();
  drawHero(ctx, hero.cls, hero.look, CONTENT_X + 130, CONTENT_Y + 166, 3, 0, 2, 1);
  TextDraw.draw(ctx, hero.name, CONTENT_X, CONTENT_Y + 212, textStyles.h2);
  TextDraw.draw(
    ctx,
    translate('ui.pause.who', { cls: className(hero.cls), level: hero.level }),
    CONTENT_X,
    CONTENT_Y + 238,
    textStyles.smallInk,
  );
  const need = xpToNext(hero.level);
  Widgets.bar(ctx, CONTENT_X, CONTENT_Y + 254, 260, 12, need > 0 ? hero.xp / need : 1, palette.gold);
  TextDraw.draw(
    ctx,
    need > 0 ? translate('ui.journal.xp', { xp: hero.xp, need }) : translate('ui.journal.xp.max'),
    CONTENT_X,
    CONTENT_Y + 282,
    textStyles.small,
  );
  const boonName = translate('boon.' + hero.boon + '.name');
  TextDraw.draw(ctx, translate('ui.journal.boon', { boon: boonName }), CONTENT_X, CONTENT_Y + 308, textStyles.smallInk);
  TextDraw.rich(ctx, translate('boon.' + hero.boon + '.desc'), CONTENT_X, CONTENT_Y + 320, textStyles.richSmall, 260);
  // Attributes.
  const attributesX = CONTENT_X + 300;
  TextDraw.draw(ctx, translate('ui.create.attrs'), attributesX, CONTENT_Y + 12, textStyles.h3);
  TextDraw.draw(
    ctx,
    hero.points === 1 ? translate('ui.journal.points1') : translate('ui.journal.points', { points: hero.points }),
    attributesX + 254,
    CONTENT_Y + 12,
    hero.points > 0 ? textStyles.goodRight : textStyles.smallRight,
  );
  for (let i = 0; i < ATTRIBUTE_IDS.length; i++) {
    const attribute = ATTRIBUTE_IDS[i],
      y = CONTENT_Y + 47 + i * 38;
    if (Sprites.has('icon:attr_' + attribute)) Widgets.icon(ctx, 'attr_' + attribute, attributesX + 12, y, 24);
    TextDraw.draw(ctx, translate('attr.' + attribute + '.name'), attributesX + 32, y, textStyles.body);
    TextDraw.draw(ctx, String(attributeOf(attribute)), attributesX + 210, y, textStyles.number);
  }
  // Talents.
  TextDraw.draw(ctx, translate('ui.journal.talents'), attributesX, CONTENT_Y + 244, textStyles.h3);
  let talentsY = CONTENT_Y + 272;
  if (Progress.talentChoice()) talentsY += 34;
  if (!hero.talents.length && !Progress.talentChoice()) {
    const noneText = translate('ui.journal.talents.none', { level: TUNING.talentLevels[0] });
    TextDraw.draw(ctx, noneText, attributesX, talentsY, textStyles.small);
  }
  const talents = talentsInTreeOrder(hero.talents, hero.cls); // never the stored order: see talentsInTreeOrder
  for (let i = 0; i < talents.length && i < 4; i++) {
    const talentName = translate('talent.' + talents[i] + '.name');
    TextDraw.draw(ctx, talentName, attributesX, talentsY + i * 22, textStyles.smallInk);
  }
  // Numbers.
  const stats = Hero.stats,
    notesX = CONTENT_X + 600,
    notesWidth = CONTENT_WIDTH - 600;
  TextDraw.draw(ctx, translate('ui.journal.numbers'), notesX, CONTENT_Y + 12, textStyles.h3);
  if (!stats) return;
  /** @type {[string, number, number][]} */
  const rows = [
    ['ui.stat.health', stats.maxHp, 0],
    ['ui.stat.damage', stats.shotDmg, 1],
    ['ui.stat.rate', stats.shotRate, 1],
    ['ui.stat.move', stats.moveSpeed, 0],
    ['ui.stat.regen', stats.aetherRegen, 1],
    ['ui.stat.crit', stats.critChance, 2],
    ['ui.stat.resist', stats.resist, 2],
    ['ui.stat.dashes', stats.dashCharges, 0],
    ['ui.stat.skill', stats.skillCost, 0],
  ];
  for (let i = 0; i < rows.length; i++) {
    const y = CONTENT_Y + 44 + i * 26;
    TextDraw.draw(ctx, translate(rows[i][0]), notesX, y, textStyles.smallInk);
    TextDraw.draw(ctx, formatStat(rows[i][1], rows[i][2]), notesX + notesWidth, y, textStyles.number);
  }
}

// ---------------------------------------------------------------- Gear
// Each card, from its top: the name and the level dots; what the piece does; the perks of levels 3 and 5; the cost
// row ("Level 2:" and the next temper's cost); and the status line under it: what the player still lacks, or that
// the piece is ready. The status has a line of its own, as on the smith's screen, because beside the cost it does not
// fit: at level 5 it is "300 more Glim, 5 more Cinder Ore, 1 more Warden Core". gearCostRow places it.
const GEAR_CARD_WIDTH = (CONTENT_WIDTH - 30) / 2,
  GEAR_CARD_HEIGHT = 170;
/**
 * Where the cards go, in px: the first card's corner and the step to the next column and row; a card's size; its
 * lines' middles from its top; and its inner edges from its left.
 */
export const GEAR_CARD = Object.freeze({
  x: CONTENT_X,
  y: CONTENT_Y,
  columnStep: GEAR_CARD_WIDTH + 30,
  rowStep: GEAR_CARD_HEIGHT + 12,
  width: GEAR_CARD_WIDTH,
  height: GEAR_CARD_HEIGHT,
  left: 16, // the inner left edge: the perks, "Level 2:" and the status line start here
  right: GEAR_CARD_WIDTH - 12, // the inner right edge
  perk3Y: 96,
  perk5Y: 117,
  costY: 138, // the cost row's middle
  statusY: 158, // the status line's middle
});
const LABEL_GAP = 10, // from "Level 2:" to the cost
  STATUS_GAP = 6; // from the cost (its own 12 px after the last amount included) to the status beside it
/** @typedef {import('../../gfx/text.js').TextStyle} TextStyle */
/** @typedef {import('../widgets.js').Measure} Measure */
/**
 * @typedef {object} GearCostRow where a card's cost row and status line go, in px from the card's left edge
 * @property {number} costX the cost's left edge ("Level 2:" starts at GEAR_CARD.left)
 * @property {number} costWidth the cost's width, as Widgets.cost draws it
 * @property {number} besideX the left edge of the status's part beside the cost
 * @property {string} beside the status's part beside the cost, on the cost row; '' when it all goes below
 * @property {string} below the status's part on its own line, from GEAR_CARD.left
 * @property {boolean} fits false when the part below is wider than its line (it is still drawn whole, so nothing is
 *   hidden); the unit test proves no status of the game is, at a measure wider than any font the game names
 */
/**
 * Parts of a status as one line: joined, with the list's comma at the end when more parts follow on the next line.
 * @param {string[]} parts the status's parts
 * @param {number} from the first part's index
 * @param {number} to the index after the last part
 * @returns {string} the line; '' for no parts
 */
function partsLine(parts, from, to) {
  const line = parts.slice(from, to).join(LIST_SEPARATOR);
  return line && to < parts.length ? line + LIST_SEPARATOR.trimEnd() : line;
}
/**
 * Lays out a card's cost row and status line. The status goes whole on its own line when it fits there (the usual
 * case). Only when it does not are its leading parts put beside the cost, as many as fit in the room left on the cost
 * row, and the rest below; a part is never split. Greedy is enough: any other split leaves more below.
 * @param {string} label the cost row's label, "Level 2:"
 * @param {Readonly<Record<string, number>>} cost the next temper's cost
 * @param {string[]} parts the status: one "57 more Glim" per resource lacking (missingParts), or the ready text alone
 * @param {TextStyle} style the status's style
 * @param {Measure} [measure] the text measure; TextDraw.measure by default (a test passes a stand-in)
 * @returns {GearCostRow} the layout
 */
export function gearCostRow(label, cost, parts, style, measure = TextDraw.measure) {
  const costX = GEAR_CARD.left + Math.ceil(measure(label, styles().smallInk)) + LABEL_GAP,
    costWidth = Widgets.costWidth(cost, measure),
    besideX = costX + costWidth + STATUS_GAP,
    belowWidth = GEAR_CARD.right - GEAR_CARD.left,
    whole = parts.join(LIST_SEPARATOR);
  if (measure(whole, style) <= belowWidth) return { costX, costWidth, besideX, beside: '', below: whole, fits: true };
  let besideCount = 0;
  while (
    besideCount < parts.length &&
    measure(partsLine(parts, 0, besideCount + 1), style) <= GEAR_CARD.right - besideX
  ) {
    besideCount++;
  }
  const beside = partsLine(parts, 0, besideCount),
    below = partsLine(parts, besideCount, parts.length);
  return { costX, costWidth, besideX, beside, below, fits: measure(below, style) <= belowWidth };
}
/**
 * Draws the Gear tab: each piece, its level and perks, and what its next temper costs.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {JournalUI} ui the journal
 * @param {Styles} textStyles the text styles
 */
function drawGear(ctx, ui, textStyles) {
  const objects = Quests.gearObjectives(),
    classId = Game.hero.cls,
    palette = Palette.ui,
    cardWidth = GEAR_CARD.width;
  /** @type {Readonly<Record<string, number>>} */
  const gear = Game.gear;
  for (let i = 0; i < GEAR_SLOTS.length; i++) {
    const slot = GEAR_SLOTS[i],
      level = gear[slot],
      x = GEAR_CARD.x + (i % 2) * GEAR_CARD.columnStep,
      y = GEAR_CARD.y + Math.floor(i / 2) * GEAR_CARD.rowStep;
    ctx.fillStyle = Widgets.rgba(palette.parchmentDark, 0.45);
    Widgets.roundedRect(ctx, x, y, cardWidth, GEAR_CARD.height, 8);
    ctx.fill();
    if (Sprites.has('icon:gear_' + slot)) Widgets.icon(ctx, 'gear_' + slot, x + 30, y + 30, 40);
    TextDraw.draw(ctx, gearName(slot, classId), x + 60, y + 22, textStyles.h2);
    for (let k = 0; k < 5; k++) {
      ctx.fillStyle = k < level ? palette.gold : Widgets.rgba(palette.ink, 0.2);
      ctx.beginPath();
      ctx.arc(x + cardWidth - 80 + k * 16, y + 22, 6, 0, TAU);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = palette.brass;
      ctx.stroke();
    }
    TextDraw.rich(
      ctx,
      translate(slot === 'focus' ? 'gear.focus.desc' : 'gear.' + slot + '.desc'),
      x + 60,
      y + 40,
      textStyles.richSmall,
      cardWidth - 76,
    );
    TextDraw.draw(
      ctx,
      (level >= 3 ? '\u2713 ' : '') + translate('ui.gear.at3', { perk: translate('gear.' + slot + '.perk3') }),
      x + GEAR_CARD.left,
      y + GEAR_CARD.perk3Y,
      level >= 3 ? textStyles.smallInk : textStyles.small,
    );
    TextDraw.draw(
      ctx,
      (level >= 5 ? '\u2713 ' : '') + translate('ui.gear.at5', { perk: translate('gear.' + slot + '.perk5') }),
      x + GEAR_CARD.left,
      y + GEAR_CARD.perk5Y,
      level >= 5 ? textStyles.smallInk : textStyles.small,
    );
    /** @type {(typeof objects)[number] | null} */
    let objective = null;
    for (let k = 0; k < objects.length; k++) if (objects[k].slot === slot) objective = objects[k];
    if (!objective) {
      TextDraw.draw(ctx, translate('ui.gear.max'), x + GEAR_CARD.left, y + GEAR_CARD.costY, textStyles.good);
      continue;
    }
    const label = translate('ui.gear.next', { level: objective.toLevel }),
      lacking = missingParts(objective.missing),
      parts = lacking.length ? lacking : [translate('ui.gear.ready')],
      statusStyle = lacking.length ? textStyles.smallBad : textStyles.good,
      row = gearCostRow(label, objective.cost, parts, statusStyle);
    TextDraw.draw(ctx, label, x + GEAR_CARD.left, y + GEAR_CARD.costY, textStyles.smallInk);
    Widgets.cost(ctx, objective.cost, x + row.costX, y + GEAR_CARD.costY);
    if (row.beside) TextDraw.draw(ctx, row.beside, x + row.besideX, y + GEAR_CARD.costY, statusStyle);
    TextDraw.draw(ctx, row.below, x + GEAR_CARD.left, y + GEAR_CARD.statusY, statusStyle);
  }
  TextDraw.draw(ctx, translate('ui.gear.where'), CONTENT_X, GEAR_CARD.y + 2 * GEAR_CARD.rowStep + 6, textStyles.small);
}

// ---------------------------------------------------------------- Quests
/**
 * Draws one row of the quest list: an icon for its kind or a check, and the title.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {{ id: string, text: string, done: boolean, selected: boolean }} row the row
 * @param {number} x the row's left edge
 * @param {number} y the row's top edge
 * @param {number} width the row's width
 * @param {number} height the row's height
 * @param {boolean} focused whether it has the focus
 */
function rowQuest(ctx, row, x, y, width, height, focused) {
  const textStyles = styles(),
    palette = Palette.ui;
  if (focused || row.selected) {
    ctx.fillStyle = Widgets.rgba(palette.brassLight, focused ? 0.55 : 0.3);
    Widgets.roundedRect(ctx, x + 2, y + 1, width - 4, height - 2, 4);
    ctx.fill();
  }
  const definition = Registry.get('quest', row.id),
    icon = row.done ? 'check' : definition && definition.kind === 'bounty' ? 'bounty' : 'quest';
  if (Sprites.has('icon:' + icon)) Widgets.icon(ctx, icon, x + 16, y + height / 2, 20);
  TextDraw.draw(ctx, row.text, x + 34, y + height / 2 + 1, row.done ? textStyles.small : textStyles.smallInk);
}
/**
 * Draws the Quests tab's page for the chosen quest: its kind, text, steps, count, reward.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {JournalUI} ui the journal
 * @param {Styles} textStyles the text styles
 */
function drawQuests(ctx, ui, textStyles) {
  const ids = questRows();
  if (!ids.length) {
    TextDraw.draw(ctx, translate('ui.journal.quests.none'), CONTENT_X, CONTENT_Y + 20, textStyles.small);
    return;
  }
  const id = ids[Math.min(ui.data.questIndex, ids.length - 1)],
    definition = Registry.get('quest', id),
    x = CONTENT_X + 350,
    width = CONTENT_WIDTH - 350;
  if (!definition) return; // never: questRows lists registered quests only
  const bounty = definition.kind === 'bounty',
    prefix = bounty ? 'bounty.' : 'quest.';
  TextDraw.draw(ctx, questTitle(id), x, CONTENT_Y + 12, textStyles.h2);
  TextDraw.draw(ctx, translate('ui.quest.kind.' + definition.kind), x + width, CONTENT_Y + 12, textStyles.smallRight);
  let y = CONTENT_Y + 30;
  if (Strings.has(prefix + id + '.desc')) {
    y += TextDraw.rich(ctx, translate(prefix + id + '.desc'), x, y, textStyles.richSmall, width) + 10;
  }
  const state = Quests.state(id),
    step = Quests.step(id);
  if (Array.isArray(definition.steps)) {
    for (let i = 0; i < definition.steps.length && i <= step; i++) {
      const stepKey = 'quest.' + id + '.s' + i;
      if (!Strings.has(stepKey)) continue;
      const done = i < step || state === 'done';
      TextDraw.draw(
        ctx,
        (done ? '\u2713 ' : '\u2022 ') + translate(stepKey),
        x + 6,
        y + 10,
        done ? textStyles.small : textStyles.smallInk,
      );
      y += 24;
    }
  }
  if (definition.count && definition.count.target > 0) {
    TextDraw.draw(
      ctx,
      translate('ui.count', {
        count: state === 'done' ? definition.count.target : Quests.count(id),
        of: definition.count.target,
      }),
      x + 6,
      y + 10,
      textStyles.smallInk,
    );
    y += 24;
  }
  if (definition.clean) {
    TextDraw.draw(
      ctx,
      translate('ui.quest.clean', { room: roomName(definition.clean.room) }),
      x + 6,
      y + 10,
      textStyles.smallInk,
    );
    y += 24;
  }
  if (state === 'done') {
    TextDraw.draw(ctx, translate('ui.quest.done'), x + 6, y + 10, textStyles.good);
    y += 24;
  }
  if (definition.reward) {
    TextDraw.draw(ctx, translate('ui.quest.reward'), x + 6, y + 14, textStyles.small);
    Widgets.cost(ctx, definition.reward, x + 100, y + 14);
  }
}

// ---------------------------------------------------------------- Codex
/**
 * Draws one row of the codex list.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {{ text: string, selected: boolean }} row the row
 * @param {number} x the row's left edge
 * @param {number} y the row's top edge
 * @param {number} width the row's width
 * @param {number} height the row's height
 * @param {boolean} focused whether it has the focus
 */
function rowCodex(ctx, row, x, y, width, height, focused) {
  const textStyles = styles(),
    palette = Palette.ui;
  if (focused || row.selected) {
    ctx.fillStyle = Widgets.rgba(palette.brassLight, focused ? 0.55 : 0.3);
    Widgets.roundedRect(ctx, x + 2, y + 1, width - 4, height - 2, 4);
    ctx.fill();
  }
  TextDraw.draw(ctx, row.text, x + 12, y + height / 2 + 1, textStyles.smallInk);
}
/**
 * Draws the Codex tab: how many entries were found, and the chosen entry.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {JournalUI} ui the journal
 * @param {Styles} textStyles the text styles
 */
function drawCodex(ctx, ui, textStyles) {
  const ids = codexRows(),
    all = Registry.ids('codex').length;
  TextDraw.draw(
    ctx,
    translate('ui.codex.found', { count: ids.length, of: all }),
    CONTENT_X,
    CONTENT_Y + 10,
    textStyles.small,
  );
  if (!ids.length) {
    TextDraw.draw(ctx, translate('ui.codex.none'), CONTENT_X, CONTENT_Y + 40, textStyles.small);
    return;
  }
  const id = ids[Math.min(ui.data.codexIndex, ids.length - 1)],
    definition = Registry.get('codex', id),
    x = CONTENT_X + 350,
    width = CONTENT_WIDTH - 350;
  if (!definition) return; // never: codexRows lists registered entries only
  TextDraw.draw(ctx, translate('ui.codex.group.' + definition.group), x, CONTENT_Y + 10, textStyles.h3);
  TextDraw.draw(ctx, codexTitle(id), x, CONTENT_Y + 36, textStyles.h2);
  TextDraw.rich(ctx, codexBody(id), x, CONTENT_Y + 56, textStyles.richSmall, width);
}

// ---------------------------------------------------------------- Map
/**
 * The Map tab's widgets: the region choice, and the Waystone list for fast travel.
 * @param {JournalUI} ui the journal
 */
function layoutMap(ui) {
  const data = ui.data,
    regions = mapRegions();
  if (regions.length > 1) {
    ui.choice(
      'region',
      CONTENT_X,
      CONTENT_Y,
      330,
      32,
      translate('ui.map.region'),
      regions.map(regionName),
      Math.max(0, regions.indexOf(data.region)),
      function (index) {
        data.region = regions[index];
      },
    );
  }
  const rows = travelRows();
  if (!rows.length) return;
  const can = atWaystone();
  if (data.waystoneIndex >= rows.length) data.waystoneIndex = rows.length - 1;
  const here = Play.room ? Play.room.id : '';
  ui.list(
    'travel',
    CONTENT_X + CONTENT_WIDTH - 260,
    CONTENT_Y + 30,
    260,
    CONTENT_HEIGHT - 70,
    rows.map(function (id) {
      return { id, text: roomName(id), disabled: !can || id === here };
    }),
    data.waystoneIndex,
    function (index, go) {
      data.waystoneIndex = index;
      if (!go) return;
      const id = rows[index];
      if (!can || id === here) return;
      UI.close('journal');
      Play.fastTravel(id);
    },
    { rowHeight: 32, drawRow: rowTravel },
  );
}
/**
 * Draws one row of the Waystone list.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {{ text: string, disabled: boolean, selected?: boolean }} row the row
 * @param {number} x the row's left edge
 * @param {number} y the row's top edge
 * @param {number} width the row's width
 * @param {number} height the row's height
 * @param {boolean} focused whether it has the focus
 */
function rowTravel(ctx, row, x, y, width, height, focused) {
  const textStyles = styles(),
    palette = Palette.ui;
  if (focused || row.selected) {
    ctx.fillStyle = Widgets.rgba(palette.brassLight, focused ? 0.55 : 0.3);
    Widgets.roundedRect(ctx, x + 2, y + 1, width - 4, height - 2, 4);
    ctx.fill();
  }
  if (Sprites.has('icon:waystone')) Widgets.icon(ctx, 'waystone', x + 14, y + height / 2, 20);
  TextDraw.draw(ctx, row.text, x + 30, y + height / 2 + 1, row.disabled ? textStyles.small : textStyles.smallInk);
}
/**
 * Draws the Map tab: the region's rooms seen, by map cell, the paths between them, the Waystones and the room the
 * hero is in; beside it, the fast-travel list's heading and what it needs.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {JournalUI} ui the journal
 * @param {Styles} textStyles the text styles
 */
function drawMap(ctx, ui, textStyles) {
  const data = ui.data,
    palette = Palette.ui,
    region = data.region;
  const mapX = CONTENT_X,
    mapY = CONTENT_Y + 44,
    mapWidth = CONTENT_WIDTH - 290,
    mapHeight = CONTENT_HEIGHT - 56;
  ctx.fillStyle = Widgets.rgba(palette.ink, 0.12);
  Widgets.roundedRect(ctx, mapX, mapY, mapWidth, mapHeight, 8);
  ctx.fill();
  if (mapRegions().length <= 1) TextDraw.draw(ctx, regionName(region), CONTENT_X, CONTENT_Y + 16, textStyles.h3);
  // Rooms of the region by their map cell.
  /** @type {string[]} */
  const ids = [];
  /** @type {number[][]} each listed room's map cell, [x, y] */
  const cells = [];
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  for (const id of Registry.ids('room')) {
    const definition = Registry.get('room', id);
    if (!definition || definition.region !== region || !Array.isArray(definition.map)) continue;
    ids.push(id);
    cells.push(definition.map);
    x0 = Math.min(x0, definition.map[0]);
    y0 = Math.min(y0, definition.map[1]);
    x1 = Math.max(x1, definition.map[0]);
    y1 = Math.max(y1, definition.map[1]);
  }
  if (!ids.length) {
    TextDraw.draw(ctx, translate('ui.map.none'), mapX + 20, mapY + 30, textStyles.small);
    return;
  }
  const cell = Math.min(110, (mapWidth - 40) / (x1 - x0 + 1), (mapHeight - 40) / (y1 - y0 + 1));
  const originX = mapX + mapWidth / 2 - ((x1 - x0 + 1) * cell) / 2,
    originY = mapY + mapHeight / 2 - ((y1 - y0 + 1) * cell) / 2;
  /**
   * Where a room's cell is drawn.
   * @param {number[]} map the room's map cell, [x, y]
   * @returns {[number, number]} the cell's center in px
   */
  const cellCenter = function (map) {
    return [originX + (map[0] - x0 + 0.5) * cell, originY + (map[1] - y0 + 0.5) * cell];
  };
  // Paths between rooms both seen.
  ctx.lineWidth = 3;
  ctx.strokeStyle = palette.brass;
  for (let i = 0; i < ids.length; i++) {
    const definition = Registry.get('room', ids[i]);
    if (!definition || !visited(ids[i]) || !Array.isArray(definition.objects)) continue;
    const from = cellCenter(cells[i]);
    for (let k = 0; k < definition.objects.length; k++) {
      const spec = definition.objects[k];
      if (spec.type !== 'exit' || typeof spec.to !== 'string') continue;
      const target = Registry.get('room', spec.to);
      if (!target || !Array.isArray(target.map) || target.region !== region || !visited(spec.to)) continue;
      const to = cellCenter(target.map);
      ctx.beginPath();
      ctx.moveTo(from[0], from[1]);
      ctx.lineTo(to[0], to[1]);
      ctx.stroke();
    }
  }
  const here = Play.room ? Play.room.id : '',
    boxSize = cell * 0.62;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i],
      pos = cellCenter(cells[i]),
      seen = visited(id);
    if (!seen) continue;
    ctx.fillStyle = id === here ? palette.gold : palette.parchmentDark;
    Widgets.roundedRect(ctx, pos[0] - boxSize / 2, pos[1] - boxSize / 2, boxSize, boxSize, 6);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = palette.brass;
    ctx.stroke();
    if (Game.waystones.has(id)) {
      if (Sprites.has('icon:waystone')) Widgets.icon(ctx, 'waystone', pos[0], pos[1], Math.min(26, boxSize * 0.6));
      else {
        ctx.fillStyle = palette.brass;
        ctx.beginPath();
        ctx.arc(pos[0], pos[1], 5, 0, TAU);
        ctx.fill();
      }
    }
    if (id === here) {
      TextDraw.draw(ctx, translate('ui.map.here'), pos[0], pos[1] + boxSize / 2 + 12, {
        size: 16,
        weight: 700,
        align: 'center',
        baseline: 'middle',
        color: palette.ink,
      });
    }
  }
  const textX = CONTENT_X + CONTENT_WIDTH - 260;
  TextDraw.draw(ctx, translate('ui.map.travel'), textX, CONTENT_Y + 14, textStyles.h3);
  if (!travelRows().length) {
    TextDraw.rich(ctx, translate('ui.map.travel.none'), textX, CONTENT_Y + 34, textStyles.richSmall, 260);
  } else {
    TextDraw.rich(
      ctx,
      atWaystone() ? translate('ui.map.travel.go') : translate('ui.map.travel.stand'),
      textX,
      CONTENT_Y + CONTENT_HEIGHT - 34,
      textStyles.richSmall,
      260,
    );
  }
}
