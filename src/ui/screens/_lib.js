// Shared helpers for the UI screens. A private helper (the `_` prefix): the content index does not
// import it, the screen files beside it do. Nothing here runs at import time (styles are made on first use).
//
// What lives here: the text styles every screen shares (parchment and brass, the serif stack through TextDraw,
// gold accents), the footer of key hints, relative times, the hero preview, the slot summary lines, the
// "is it calm" test used before anything opens on its own during play, and the new-game flow.
import { VIEW_WIDTH, VIEW_HEIGHT, CLASS_IDS, CLASS_SHORT, RESOURCE_IDS, isOneOf } from '../../core/const.js';
import { TUNING } from '../../game/stats.js';
import { Registry } from '../../core/registry.js';
import { translate, Strings } from '../../core/strings.js';
import { Platform } from '../../core/platform/platform.js';
import { TextDraw } from '../../gfx/text.js';
import { Palette } from '../../gfx/palette.js';
import { Sprites, makeCanvas, ctx2d } from '../../gfx/sprites.js';
import { Rng } from '../../core/rng.js';
import { Game, State } from '../../game/state.js';
import { Play } from '../../game/play.js';
import { Entities } from '../../game/entities.js';
import { Boss } from '../../game/boss.js';
import { Cutscene } from '../../game/cutscene.js';
import { Ring } from '../../game/ring.js';
import { Save } from '../../game/save.js';
import { Events } from '../../core/events.js';
import { Log, messageOf } from '../../core/errors.js';
import { Widgets } from '../widgets.js';
import { clamp, TAU } from '../../core/mathx.js';

/** @typedef {import('../../gfx/text.js').TextStyle} TextStyle */
/** @typedef {import('../widgets.js').WidgetRecord} WidgetRecord */

// ---------------------------------------------------------------- text styles
// Made once, on first use (palette values are read then). Sizes never go below 16 px at 1x (ARCHITECTURE 7.5).
/** @type {Record<string, TextStyle> | null} */
let styleCache = null;
/**
 * The shared text styles, made on first use.
 * @returns {Record<string, TextStyle>} the styles by name (h1, body, small, gold, ...), each a TextDraw style
 */
export function styles() {
  if (styleCache) return styleCache;
  const palette = Palette.ui;
  styleCache = {
    h1: { size: 30, weight: 700, align: 'center', baseline: 'middle', color: palette.ink },
    h2: { size: 22, weight: 700, baseline: 'middle', color: palette.ink },
    h2Centered: { size: 22, weight: 700, align: 'center', baseline: 'middle', color: palette.ink },
    h3: { size: 18, weight: 700, baseline: 'middle', color: palette.brass },
    h3Centered: { size: 18, weight: 700, align: 'center', baseline: 'middle', color: palette.brass },
    body: { size: 18, baseline: 'middle', color: palette.ink },
    bodyCentered: { size: 18, align: 'center', baseline: 'middle', color: palette.ink },
    bodyRight: { size: 18, align: 'right', baseline: 'middle', color: palette.ink },
    small: { size: 16, baseline: 'middle', color: palette.dim },
    smallCentered: { size: 16, align: 'center', baseline: 'middle', color: palette.dim },
    smallRight: { size: 16, align: 'right', baseline: 'middle', color: palette.dim },
    smallInk: { size: 16, baseline: 'middle', color: palette.ink },
    number: { size: 18, weight: 700, align: 'right', baseline: 'middle', color: palette.ink },
    good: { size: 18, weight: 700, baseline: 'middle', color: palette.good },
    goodRight: { size: 18, weight: 700, align: 'right', baseline: 'middle', color: palette.good },
    bad: { size: 16, weight: 600, baseline: 'middle', color: palette.danger },
    smallBad: { size: 16, baseline: 'middle', color: palette.danger },
    badCentered: { size: 16, weight: 600, align: 'center', baseline: 'middle', color: palette.danger },
    rich: { size: 18, color: palette.ink },
    richCentered: { size: 18, color: palette.ink, align: 'center' },
    richSmall: { size: 16, color: palette.ink },
    // on a dark panel or straight over the world
    light: { size: 18, baseline: 'middle', color: palette.parchment },
    lightCentered: { size: 18, align: 'center', baseline: 'middle', color: palette.parchment },
    lightRich: { size: 18, color: palette.parchment },
    lightRichCentered: { size: 18, color: palette.parchment, align: 'center' },
    lightSmall: { size: 16, baseline: 'middle', color: palette.parchmentDark },
    lightSmallCentered: { size: 16, align: 'center', baseline: 'middle', color: palette.parchmentDark },
    goldCentered: { size: 20, weight: 700, align: 'center', baseline: 'middle', color: palette.gold },
    gold: { size: 18, weight: 700, baseline: 'middle', color: palette.gold },
    logo: {
      size: 72,
      weight: 700,
      align: 'center',
      baseline: 'middle',
      color: palette.gold,
      outline: palette.ink,
      shadow: true,
    },
    tagline: {
      size: 20,
      italic: true,
      align: 'center',
      baseline: 'middle',
      color: palette.parchment,
      outline: palette.ink,
    },
    debug: { size: 16, weight: 700, align: 'center', baseline: 'middle', color: palette.danger, outline: palette.ink },
  };
  return styleCache;
}

// ---------------------------------------------------------------- the footer: what the keys do here
// pairs: [action, labelKey, action, labelKey, ...]. Drawn centered on the line y, on a thin dark strip.
// Each hint's width, from Widgets.keyHintWidth: the key (its label for the device in use) and the words beside it.
/** @type {number[]} */
const footWidth = [];
/**
 * Draws the footer of key hints, centered on the line y.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {number} y the center line in px
 * @param {string[]} pairs [action, labelKey, action, labelKey, ...]
 * @param {boolean} [light] false leaves out the dark strip behind the hints
 * @returns {void}
 */
export function footer(ctx, y, pairs, light) {
  let total = 0;
  footWidth.length = 0;
  for (let i = 0; i < pairs.length; i += 2) {
    const width = Widgets.keyHintWidth(pairs[i], translate(pairs[i + 1]));
    footWidth.push(width);
    total += width + 22;
  }
  total -= 22;
  if (light !== false) {
    Widgets.panel(ctx, VIEW_WIDTH / 2 - total / 2 - 14, y - 15, total + 28, 30, 'tooltip');
  }
  let x = VIEW_WIDTH / 2 - total / 2;
  for (let i = 0, k = 0; i < pairs.length; i += 2, k++) {
    Widgets.keyHint(ctx, pairs[i], x, y, translate(pairs[i + 1]));
    x += footWidth[k] + 22;
  }
}

// ---------------------------------------------------------------- times
/**
 * Seconds of play as "2 h 05 min" / "14 min".
 * @param {number | undefined} seconds the seconds of play (none counts as 0)
 * @returns {string} the time in words
 */
export function playTime(seconds) {
  const minutes = Math.max(0, Math.floor((seconds || 0) / 60)),
    hours = Math.floor(minutes / 60),
    minutesPart = minutes % 60;
  if (hours > 0) {
    return translate('ui.time.hm', { hours, minutes: minutesPart < 10 ? '0' + minutesPart : String(minutesPart) });
  }
  return translate('ui.time.m', { minutes: minutesPart });
}
/**
 * An epoch time as "just now", "12 minutes ago", "3 hours ago", "2 days ago".
 * Relative, because the local clock time cannot be shown without the time zone (ARCHITECTURE 7.1, S15).
 * @param {number | undefined} ms the epoch time in ms; none, or 0 or less, means never
 * @returns {string} the time in words; "never" for 0 or less
 */
export function ago(ms) {
  if (ms === undefined || !(ms > 0)) return translate('ui.time.never');
  const seconds = Math.max(0, Platform.wallTime() - ms) / 1000;
  if (seconds < 60) return translate('ui.time.now');
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60);
    return translate(minutes === 1 ? 'ui.time.min1' : 'ui.time.mins', { minutes });
  }
  if (seconds < 86400) {
    const hours = Math.floor(seconds / 3600);
    return translate(hours === 1 ? 'ui.time.hour1' : 'ui.time.hours', { hours });
  }
  const days = Math.floor(seconds / 86400);
  return translate(days === 1 ? 'ui.time.day1' : 'ui.time.days', { days });
}

/**
 * A number of the stats table as shown.
 * @param {number} value the value
 * @param {number} how 0 whole, 1 one decimal, 2 a percentage
 * @returns {string} the value as text
 */
export function formatStat(value, how) {
  if (how === 2) return Math.round(value * 100) + '%';
  if (how === 1) return String(Math.round(value * 10) / 10);
  return String(Math.round(value));
}

/** What joins the parts of a list the player reads, such as what a cost still lacks. */
export const LIST_SEPARATOR = ', ';
/**
 * What a cost still lacks, one part per resource short, in the resources' order: ["2 more Deepglass", "40 more Glim"].
 * @param {Record<string, number>} missing what Progress.missing(cost) returns: an amount per resource id
 * @returns {string[]} the parts; none when nothing is missing
 */
export function missingParts(missing) {
  const parts = [];
  for (let i = 0; i < RESOURCE_IDS.length; i++) {
    const id = RESOURCE_IDS[i];
    if (missing[id] > 0) {
      parts.push(translate('ui.gear.more', { amount: missing[id], res: translate('res.' + id + '.name') }));
    }
  }
  return parts;
}
/**
 * What a cost still lacks, in words: "2 more Deepglass, 40 more Glim".
 * @param {Record<string, number>} missing what Progress.missing(cost) returns: an amount per resource id
 * @returns {string} the list, or '' when nothing is missing
 */
export function missingText(missing) {
  return missingParts(missing).join(LIST_SEPARATOR);
}

// ---------------------------------------------------------------- names of things (through translate, never ids)
/**
 * A class's name in the player's language.
 * @param {string | undefined} classId a class id
 * @returns {string} the name, or '' for anything that is not a class id
 */
export function className(classId) {
  return classId !== undefined && isOneOf(CLASS_IDS, classId) ? translate('class.' + classId + '.name') : '';
}
/**
 * A region's name in the player's language.
 * @param {string | null | undefined} id a region id
 * @returns {string} the name, or '' for no id
 */
export function regionName(id) {
  return typeof id === 'string' && id ? translate('region.' + id + '.name') : '';
}
/**
 * A room's name: its string, else the name in its definition.
 * @param {string} id a room id
 * @returns {string} the name, or '' for an unknown room
 */
export function roomName(id) {
  const definition = Registry.get('room', id);
  return definition ? Strings.resolve('room.' + id + '.name', definition.name || '') : '';
}
/**
 * The name of the class weapon ("Cinderwand").
 * @param {string} classId a class id
 * @returns {string} the name
 */
export function weaponName(classId) {
  return translate('gear.focus.' + classId + '.name');
}
/**
 * The name of a gear slot's item; the focus is the class weapon.
 * @param {string} slot a gear slot id
 * @param {string} classId a class id
 * @returns {string} the name
 */
export function gearName(slot, classId) {
  return slot === 'focus' ? weaponName(classId) : translate('gear.' + slot + '.name');
}

// ---------------------------------------------------------------- slot summaries (Save.summaries entries)
// Names are save-derived: drawn with TextDraw only.
/** @typedef {import('../../game/save.js').SlotSummary} SlotSummary */
/**
 * The state of a slot summary.
 * @param {SlotSummary | null} summary a Save.summaries() entry
 * @returns {'empty'|'save'|'erased'|'locked'|'damaged'} the state
 */
export function slotState(summary) {
  if (summary === null || summary === undefined) return 'empty';
  if (summary.locked) return 'locked';
  if (summary.damaged) return 'damaged';
  if (summary.erased) return 'erased';
  return typeof summary.name === 'string' ? 'save' : 'empty';
}
/**
 * A slot's title line: the hero's name, else "Slot n" and its state.
 * @param {SlotSummary | null} summary a Save.summaries() entry
 * @param {number} slot the slot index, 0..2
 * @returns {string} the title
 */
export function slotTitle(summary, slot) {
  const state = slotState(summary);
  if (state === 'save' && summary) return summary.name || '';
  return translate('ui.slots.slot', { slot: slot + 1 }) + '  ' + translate('ui.slots.state.' + state);
}
/**
 * A slot's second line: class, level and place for a save; else what the state means.
 * @param {SlotSummary | null} summary a Save.summaries() entry
 * @returns {string} the line
 */
export function slotLine(summary) {
  if (!summary) return translate('ui.slots.emptyline');
  const state = slotState(summary);
  if (state === 'save') {
    const where = summary.roomName || regionName(summary.regionId);
    return translate('ui.slots.line', { cls: className(summary.heroClass), level: summary.level, where });
  }
  if (state === 'locked') {
    return translate('ui.slots.locked', {
      build: typeof summary.build === 'string' && /^[0-9a-z.+-]{1,24}$/.test(summary.build) ? summary.build : '?',
    });
  }
  if (state === 'damaged') {
    return translate(
      'ui.slots.damaged.' +
        (summary.damaged === 'too_big' || summary.damaged === 'not_json' || summary.damaged === 'corrupt'
          ? summary.damaged
          : 'corrupt'),
    );
  }
  if (state === 'erased') return translate('ui.slots.erased');
  return translate('ui.slots.emptyline');
}
/**
 * A slot's play time and how long ago it was saved.
 * @param {SlotSummary | null} summary a Save.summaries() entry
 * @returns {string} the line, or '' for a slot without a save
 */
export function slotWhen(summary) {
  return slotState(summary) === 'save' && summary
    ? translate('ui.slots.when', { time: playTime(summary.playTime), ago: ago(summary.savedAt) })
    : '';
}
/**
 * The question asked before a slot in use is replaced: "Replace Ash, level 3, saved 12 minutes ago?"
 * @param {SlotSummary} summary the slot's Save.summaries() entry
 * @returns {string} the question
 */
export function replaceText(summary) {
  return translate('ui.guard.replace', { hero: summary.name, level: summary.level, ago: ago(summary.savedAt) });
}

// ---------------------------------------------------------------- talents in the tree's order
// A save stores the talents sorted by name; a running game holds them in pick order. No screen may depend on
// either, or the same hero would list its talents in a different order after a load: lists follow the tree,
// tier by tier (TUNING.talentLevels), and within a tier the order the pick offers them in (the a/b pair of
// Progress.talentChoice). Ids outside the tree go last, by name.
/**
 * Talents in the tree's order.
 * @param {string[]} list talent ids
 * @param {string} classId the class id
 * @returns {string[]} a sorted copy; the list is not changed
 */
export function talentsInTreeOrder(list, classId) {
  /** @type {Readonly<Record<string, string>>} */
  const shorts = CLASS_SHORT;
  const short = shorts[classId],
    /** @type {string[]} */
    tree = [];
  for (let i = 0; i < TUNING.talentLevels.length; i++) {
    const level = TUNING.talentLevels[i];
    tree.push(short + '_' + level + 'a', short + '_' + level + 'b');
  }
  /**
   * A talent's place in the tree; after the tree for one outside it.
   * @param {string} id the talent id
   * @returns {number} its rank
   */
  const rank = function (id) {
    const index = tree.indexOf(id);
    return index < 0 ? tree.length : index;
  };
  return list.slice().sort(function (left, right) {
    return rank(left) - rank(right) || (left < right ? -1 : left > right ? 1 : 0);
  });
}

// ---------------------------------------------------------------- the hero preview (the same sprite play uses)
/**
 * @typedef {Readonly<{ heroClass: string, cloak: number, skin: number, hair: number, style: number, frame: number, view: number }>}
 *   HeroArgs
 */
/** @type {Map<string, HeroArgs>} */
const argumentCache = new Map();
/**
 * Frozen args for Sprites.get('hero', ...). One object per distinct look, so the sprite cache hits by identity.
 * @param {string} classId the class id
 * @param {{ cloak: number, skin: number, hair: number, style: number }} look the hero's look
 * @param {number} frame the frame, 0..8
 * @param {number} view 0 side, 1 back, 2 front
 * @returns {HeroArgs} the args
 */
function heroArgs(classId, look, frame, view) {
  const key =
    classId + '|' + look.cloak + '|' + look.skin + '|' + look.hair + '|' + look.style + '|' + frame + '|' + view;
  let args = argumentCache.get(key);
  if (!args) {
    if (argumentCache.size > 400) argumentCache.clear();
    args = Object.freeze({
      heroClass: classId,
      cloak: look.cloak | 0,
      skin: look.skin | 0,
      hair: look.hair | 0,
      style: look.style | 0,
      frame,
      view,
    });
    argumentCache.set(key, args);
  }
  return args;
}
/**
 * Draws the hero standing at x, y (feet), scaled. Without the hero art, a plain cloaked shape.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {string} classId the class id
 * @param {{ cloak: number, skin: number, hair: number, style: number }} look the hero's look
 * @param {number} x the feet in px
 * @param {number} y the feet in px
 * @param {number} scale the size, 1 as in play
 * @param {number} frame the frame, 0..8
 * @param {number} view 0 side, 1 back, 2 front
 * @param {number} [flip] -1 faces left
 * @returns {void}
 */
export function drawHero(ctx, classId, look, x, y, scale, frame, view, flip) {
  if (!Sprites.has('hero')) {
    // a build without the art: a plain cloaked shape
    const color =
      Palette.look && Palette.look.cloak ? Palette.look.cloak[look.cloak | 0] || Palette.ui.brass : Palette.ui.brass;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y - 16 * scale, 12 * scale, 16 * scale, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle =
      Palette.look && Palette.look.skin
        ? Palette.look.skin[look.skin | 0] || Palette.ui.parchment
        : Palette.ui.parchment;
    ctx.beginPath();
    ctx.arc(x, y - 36 * scale, 8 * scale, 0, TAU);
    ctx.fill();
    return;
  }
  const args = heroArgs(classId, look, frame, view);
  const big = scale > 1.01 ? sharpHero(args, scale * Sprites.scale) : null;
  if (big === null) {
    const sprite = Sprites.get('hero', args);
    Sprites.drawTransformed(
      ctx,
      sprite,
      x,
      y - (sprite.height - sprite.anchorY) * scale,
      0,
      scale * (flip || 1),
      scale,
      1,
    );
    return;
  }
  ctx.save();
  ctx.translate(x, y - (big.height - big.anchorY) * scale);
  ctx.scale(scale * (flip || 1), scale);
  ctx.drawImage(big.canvas, -big.anchorX, -big.anchorY, big.width, big.height);
  ctx.restore();
}
// The hero painted at the size it is shown, for the large previews (creation, journal, pause): the sprite
// cache paints at the one render scale, so a preview drawn from it is an enlarged small picture. The painter
// is the hero sprite's own (Registry 'sprite' 'hero'), called into a canvas of this file's, once per look, frame
// and size. Up to 40 are kept (a preview cycles five frames of one look).
/** @typedef {{ canvas: HTMLCanvasElement, width: number, height: number, anchorX: number, anchorY: number }} Sharp a painting and its anchor */
/** @type {Map<string, Sharp>} */
const sharp = new Map();
/**
 * The hero painted at a scale, kept (see above).
 * @param {HeroArgs} args the hero sprite's args
 * @param {number} scale the scale, above 0 and at most 8
 * @returns {Sharp | null} the painting, or null without the painter or for a scale out of range, or when it threw
 */
function sharpHero(args, scale) {
  /** @type {import('../../gfx/sprites.js').SpriteDefinition | undefined} */
  const definition = Registry.get('sprite', 'hero');
  if (!definition || typeof definition.paint !== 'function' || !(scale > 0) || scale > 8) return null;
  const key =
    args.heroClass +
    '|' +
    args.cloak +
    '|' +
    args.skin +
    '|' +
    args.hair +
    '|' +
    args.style +
    '|' +
    args.frame +
    '|' +
    args.view +
    '|' +
    scale;
  let cached = sharp.get(key);
  if (cached) return cached;
  const width = definition.width,
    height = definition.height,
    canvas = makeCanvas(width * scale, height * scale),
    stampCtx = ctx2d(canvas);
  stampCtx.scale(scale, scale);
  try {
    definition.paint(stampCtx, width, height, args, Rng.generator('ui|hero'));
  } catch (error) {
    Log.error('ui: the hero preview could not be painted: ' + messageOf(error));
    return null;
  }
  if (sharp.size >= 40) sharp.clear();
  cached = {
    canvas,
    width,
    height,
    anchorX: definition.anchorX === undefined ? width / 2 : definition.anchorX,
    anchorY: definition.anchorY === undefined ? height / 2 : definition.anchorY,
  };
  sharp.set(key, cached);
  return cached;
}

// ---------------------------------------------------------------- play-time checks
// Things that open on their own during play (the talent pick, the backup reminder) wait for a calm moment.
/**
 * Whether play is calm: a game in play, no living awake enemy, no boss fight, no cutscene, no Ember Ring run,
 * no sealed room.
 * @returns {boolean} true when calm
 */
export function calm() {
  if (!State.active || !Play.room || Play.mode !== 'playing' || Cutscene.active || Ring.active) return false;
  if (Boss.active && !Boss.active.entity.dead) return false;
  if (Play.room.sealed) return false;
  const enemies = Entities.enemies;
  for (let i = 0; i < enemies.length; i++) if (!enemies[i].dead && !enemies[i].asleep) return false;
  return true;
}
/**
 * Whether the hero stands in a room that holds a Waystone they have found: fast travel is offered (DESIGN 6.3).
 * @returns {boolean} true at a found Waystone
 */
export function atWaystone() {
  return State.active && !!Play.room && Game.waystones.has(Play.room.id);
}

// ---------------------------------------------------------------- the new-game flow (ARCHITECTURE 2.3)
// A slot that holds anything (a game, an erased game that can still be recovered, a locked or damaged
// text) is never taken without the guard: the caller passes `replace: true` only after the player said yes
// to a question that named the hero and level in it (ARCHITECTURE 3.22).
/**
 * Whether a slot holds anything, so a new game there needs the guard.
 * @param {number} slot the slot index, 0..2
 * @returns {boolean} true when the slot is not empty
 */
export function slotTaken(slot) {
  return slotState(Save.summaries()[slot]) !== 'empty';
}
/**
 * Starts a new game, then the opening and the arrival, each skippable. A build without the start room
 * (kernel samples only) begins in its first room; Game.respawn is left alone (a respawn point must be a Waystone
 * room or the start room, or the save is refused, ARCHITECTURE 5.2).
 * @param {Parameters<typeof State.newGame>[0] & { replace?: boolean }} options State.newGame's { name, cls, boon,
 *   attrs, look, difficulty, slot }, and `replace: true` when the player agreed to replace the slot
 * @returns {boolean} false when the slot is in use without `replace`, or play could not start
 */
export function startNewGame(options) {
  const settings = options || {},
    slot = settings.slot === 1 || settings.slot === 2 ? settings.slot : 0;
  if (slotTaken(slot) && settings.replace !== true) {
    Log.warn('ui: New Game refused, slot ' + (slot + 1) + ' is in use and nobody said yes');
    return false;
  }
  State.newGame(settings);
  if (!Registry.has('room', Game.pos.room)) {
    const ids = Registry.ids('room');
    if (ids.length) Game.pos.room = ids[0];
  }
  if (!Play.start()) return false;
  if (Registry.has('cutscene', 'cs_intro')) {
    Cutscene.play('cs_intro', {
      onEnd() {
        if (Registry.has('cutscene', 'cs_arrival')) Cutscene.play('cs_arrival');
      },
    });
  }
  return true;
}
/**
 * The first free slot. An erased slot is not free: its backup can still be recovered.
 * @param {(SlotSummary | null)[]} sums Save.summaries()
 * @returns {number} the slot index, or -1 if none
 */
export function freeSlot(sums) {
  for (let i = 0; i < 3; i++) if (sums[i] === null) return i;
  return -1;
}

// ---------------------------------------------------------------- the key line names only what is there
/**
 * The footer's pairs with the Enter pair checked against the focused widget: gone when nothing focused can be
 * pressed (none, or disabled).
 * @param {{ focused: string | null, item: (id: string) => WidgetRecord | null }} ui the screen's UI
 * @param {string[]} pairs [action, labelKey, ...]
 * @param {(id: string, item: WidgetRecord) => string|null} [label] names the Enter pair: a key of the strings; null
 *   drops it
 * @returns {string[]} the pairs to draw
 */
export function keyLine(ui, pairs, label) {
  const focused = ui.focused,
    item = focused ? ui.item(focused) : null,
    out = [];
  for (let i = 0; i < pairs.length; i += 2) {
    if (pairs[i] !== 'confirm') {
      out.push(pairs[i], pairs[i + 1]);
      continue;
    }
    if (!item || item.disabled) continue;
    const keyLabel = label && focused ? label(focused, item) : pairs[i + 1];
    if (keyLabel) out.push('confirm', keyLabel);
  }
  return out;
}

// ---------------------------------------------------------------- hint lines that fit
// A button's hint under a panel: wrapped to the room it has (maxWidth, maxLines). Text that would need more lines
// than that is cut, and noted in `overflows`, which the unit test reads: no hint may be longer than its room.
/**
 * Hint texts that did not fit their room (at most 50), for the unit test.
 * @type {string[]}
 */
export const overflows = [];
/**
 * Draws a hint under a panel, wrapped to maxWidth and cut to maxLines.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {string} text the hint
 * @param {number} cx the center in px
 * @param {number} y the first line's middle in px
 * @param {TextStyle} style a TextDraw style
 * @param {number} maxWidth the width in px
 * @param {number} [maxLines] 1 by default
 * @returns {number} the lines drawn
 */
export function hintLine(ctx, text, cx, y, style, maxWidth, maxLines) {
  if (!text) return 0;
  const count = maxLines || 1,
    lines = TextDraw.wrap(text, style, maxWidth),
    lineHeight = Math.round((style.size || 16) * 1.3);
  if (lines.length > count && overflows.length < 50 && overflows.indexOf(text) < 0) overflows.push(text);
  const shown = Math.min(count, lines.length);
  for (let i = 0; i < shown; i++) TextDraw.draw(ctx, lines[i], cx, y + i * lineHeight, style);
  return shown;
}
/**
 * A tooltip box sized to its text: as wide as the text needs (at least minWidth, at most maxWidth), more lines if it
 * is longer than that. Centered on cx; the box's bottom stays at `bottom` (it grows upward).
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {string} text the text
 * @param {number} cx the center in px
 * @param {number} bottom the box's bottom in px
 * @param {TextStyle} style a TextDraw style
 * @param {number} minWidth the least width in px
 * @param {number} maxWidth the most width in px
 * @returns {void}
 */
export function hintBox(ctx, text, cx, bottom, style, minWidth, maxWidth) {
  if (!text) return;
  const pad = 20,
    lineHeight = Math.round((style.size || 16) * 1.3);
  const lines = TextDraw.wrap(text, style, maxWidth - pad);
  let widest = 0;
  for (let i = 0; i < lines.length; i++) widest = Math.max(widest, TextDraw.measure(lines[i], style) + pad);
  const width = clamp(widest, minWidth, Math.max(minWidth, maxWidth));
  const height = lines.length * lineHeight + 10;
  Widgets.panel(ctx, cx - width / 2, bottom - height, width, height, 'tooltip');
  for (let i = 0; i < lines.length; i++) {
    TextDraw.draw(ctx, lines[i], cx, bottom - height + 5 + lineHeight / 2 + i * lineHeight, style);
  }
}

// ---------------------------------------------------------------- the hero's name, by the save module's rule
// The rule is the save module's, never a copy, so the field can never accept a name the save would change: a name counts as good when a fresh state holding it
// goes through Save.serialize and Save.parse with the name unchanged and unrepaired. The longest legal
// name and each allowed character are found the same way, once, and kept.
const nameMemo = new Map();
/** @type {import('../../game/state.js').GameState | null} */
let probe = null;
let maxLen = 0;
/**
 * Whether a name goes through a save unchanged (see above), remembered.
 * @param {string} name the name
 * @returns {boolean} true when the save keeps it
 */
function saveKeeps(name) {
  let keeps = nameMemo.get(name);
  if (keeps !== undefined) return keeps;
  if (probe === null) probe = State.blank();
  probe.hero.name = name;
  const parsed = Save.parse(Save.serialize(probe));
  keeps = !!(
    parsed.ok &&
    parsed.save.hero.name === name &&
    !(Array.isArray(parsed.fixed) && parsed.fixed.indexOf('hero.name') >= 0)
  );
  if (nameMemo.size > 400) nameMemo.clear();
  nameMemo.set(name, keeps);
  return keeps;
}
/**
 * The name as it will be saved: outer spaces gone, inner runs folded to one.
 * @param {unknown} raw the typed text
 * @returns {string} the cleaned name
 */
export function cleanName(raw) {
  return String(raw || '')
    .replace(/ +/g, ' ')
    .replace(/^ | $/g, '');
}
/**
 * The longest name the save keeps, found once.
 * @returns {number} the length in characters
 */
export function nameMax() {
  if (maxLen === 0) {
    let count = 1;
    while (count < 64 && saveKeeps('A'.repeat(count + 1))) count++;
    maxLen = saveKeeps('A') ? count : 1;
  }
  return maxLen;
}
/** A character filter for ui.textInput (it calls test(character) after setting lastIndex): a character the save keeps inside a name. */
export const NAME_CHARACTER_FILTER = {
  lastIndex: 0,
  /**
   * Whether the save keeps a character inside a name.
   * @param {string} character one character
   * @returns {boolean} true when it is kept
   */
  test(character) {
    return typeof character === 'string' && character.length === 1 && saveKeeps('A' + character + 'A');
  },
};
/**
 * What the name field would save.
 * @param {unknown} raw the typed text
 * @returns {string|null} the cleaned name when the save keeps it exactly, else null
 */
export function heroName(raw) {
  const name = cleanName(raw);
  return name.length > 0 && saveKeeps(name) ? name : null;
}

// ---------------------------------------------------------------- saves that did not work (ARCHITECTURE 3.22)
// The kernel remembers that the last save failed (Save.unsaved, 3.22); a storage failure also shows in
// Save.health. Beside that, the reason of the last failure per slot, from save:fail, so the slot picker and
// the title can say it after the game is closed to the title. A good write of the slot clears it.
/** @type {(string | null)[]} the reason of the last failed save of each slot, or null */
const lastFail = [null, null, null];
let failWired = false;
/**
 * Starts following save:fail and save:done. Later calls do nothing.
 * @returns {void}
 */
export function watchSaves() {
  if (failWired) return;
  failWired = true;
  Events.on('save:fail', function (payload) {
    if (payload && (payload.slot === 0 || payload.slot === 1 || payload.slot === 2)) {
      lastFail[payload.slot] = typeof payload.reason === 'string' ? payload.reason : 'corrupt';
    }
  });
  Events.on('save:done', function (payload) {
    if (payload && (payload.slot === 0 || payload.slot === 1 || payload.slot === 2)) lastFail[payload.slot] = null;
  });
}
/**
 * Forgets a slot's failure: it was erased, recovered or imported over.
 * @param {number} slot the slot index, 0..2
 * @returns {void}
 */
export function clearFail(slot) {
  if (slot === 0 || slot === 1 || slot === 2) lastFail[slot] = null;
}
/**
 * Why the last save of a slot did not work.
 * @param {number} slot the slot index, 0..2
 * @returns {string|null} 'storage', 'locked', 'too_big', 'corrupt', or null when it worked
 */
export function saveFail(slot) {
  watchSaves();
  if (Save.health !== 'ok' && (!State.active || Game.slot === slot)) return 'storage';
  if (lastFail[slot]) return lastFail[slot];
  if (Save.unsaved === true && Game.slot === slot) return 'corrupt';
  return null;
}
/**
 * Whether the game in play is not saved right now ("Not saved" on the HUD, the quit guard).
 * @returns {boolean} true when its last save did not work
 */
export function notSaved() {
  return State.active && saveFail(Game.slot) !== null;
}
// Export the game in play to a file. When its last save did not work the slot holds an older game, so the
// game as it is now goes out instead (Save.exportSlot(slot, 'live'): the same check line as any other export).
/**
 * Exports the game in play to a file.
 * @returns {boolean} what Save.exportSlot returns; false with no game in play
 */
export function exportGame() {
  if (!State.active) return false;
  if (!notSaved()) return Save.exportSlot(Game.slot, 'save');
  return Save.exportSlot(Game.slot, 'live');
}
/**
 * The plain words for a failed save: what went wrong and what the player can do.
 * @param {string} reason a saveFail() reason
 * @returns {string} the text
 */
export function failText(reason) {
  return translate(
    'ui.save.failed.' + (reason === 'storage' || reason === 'locked' || reason === 'too_big' ? reason : 'other'),
  );
}

// ---------------------------------------------------------------- the title backdrop
// The painting of the first and last panel when the build has it; else plain ink. Dimmed either way.
const BACKDROP = 'everwick_dawn';
/**
 * Draws the title backdrop.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {number} time the screen's time in seconds (the painting drifts slowly)
 * @param {typeof import('../../gfx/panels.js').Panels} Panels the panel painter (src/gfx/panels.js)
 * @returns {void}
 */
export function backdrop(ctx, time, Panels) {
  if (Registry.has('panel', BACKDROP)) Panels.draw(ctx, BACKDROP, Math.sin(time * 0.05) * 0.6, -0.2, 1.02, 1);
  else {
    ctx.fillStyle = Palette.ui.ink;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  }
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = Palette.ui.ink;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.globalAlpha = 1;
}
export { VIEW_WIDTH, VIEW_HEIGHT };
