// Options. ARCHITECTURE 3.19 and 7.5, DESIGN 9 (accessibility). Every option takes effect at once;
// Options.set stores it through the save module (Options.persist), so nothing here touches storage.
// Three tabs: Sound, Play, Screen. Difficulty is part of the game in play (Game.difficulty), so it is shown
// only while a game runs.
import { DIFFICULTIES, indexIn } from '../../core/const.js';
import { defineScreen } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { Options } from '../../core/options.js';
import { TextDraw } from '../../gfx/text.js';
import { Game, State } from '../../game/state.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';
import { styles, footer, VIEW_WIDTH, VIEW_HEIGHT } from './_lib.js';

const PANEL_X = VIEW_WIDTH / 2 - 300,
  PANEL_WIDTH = 600,
  PANEL_Y = 24,
  PANEL_HEIGHT = 452;
const ROW_X = PANEL_X + 40,
  ROW_WIDTH = PANEL_WIDTH - 80,
  ROW_HEIGHT = 34,
  ROW = 40;
const FOOT = ['tabPrev', 'ui.key.tabs', 'left', 'ui.key.change', 'cancel', 'ui.key.back'];
/** @type {Readonly<Record<string, readonly string[]>>} each choice option's values, in the order shown */
const ENUMS = {
  musicSource: ['auto', 'synth'],
  flashes: ['full', 'reduced'],
  textSpeed: ['normal', 'slow', 'fast', 'instant'],
  keyHints: ['auto', 'kbm', 'pad'],
  quality: ['auto', 'low', 'medium', 'high'],
};
/**
 * [kind, key] per tab. 'diff' is the difficulty of the game in play.
 * @type {ReadonlyArray<ReadonlyArray<['slider' | 'toggle' | 'choice' | 'diff', string]>>}
 */
const TABS = [
  [
    ['slider', 'master'],
    ['slider', 'music'],
    ['slider', 'sfx'],
    ['slider', 'voice'],
    ['toggle', 'muted'],
    ['choice', 'musicSource'],
  ],
  [
    ['diff', 'difficulty'],
    ['toggle', 'holdToFire'],
    ['toggle', 'aimLine'],
    ['choice', 'textSpeed'],
    ['choice', 'keyHints'],
    ['toggle', 'backupReminders'],
  ],
  [
    ['slider', 'shake'],
    ['choice', 'flashes'],
    ['choice', 'quality'],
  ],
];
/** @type {Readonly<Record<string, [number, number, number]>>} each slider's [min, max, step] */
const RANGE = {
  master: [0, 1, 0.05],
  music: [0, 1, 0.05],
  sfx: [0, 1, 0.05],
  voice: [0, 1, 0.05],
  shake: [0, 1.5, 0.1],
};
/** @type {Record<string, string[]>} each choice's value names, made once per open */
const labels = {};
/**
 * String keys are dotted lowercase (3.20): the option holdToFire is ui.opt.hold_to_fire.
 * @param {string} key the option name
 * @returns {string} its part of a string key
 */
function snakeCase(key) {
  return key.replace(/[A-Z]/g, function (letter) {
    return '_' + letter.toLowerCase();
  });
}
/**
 * A choice option's value names, in the language of the moment.
 * @param {string} key the option name
 * @returns {string[]} the names, in ENUMS order
 */
function names(key) {
  if (!labels[key]) {
    labels[key] = ENUMS[key].map(function (value) {
      return translate('ui.opt.' + snakeCase(key) + '.' + value);
    });
  }
  return labels[key];
}

defineScreen(
  'options',
  /** @satisfies {import('../ui.js').ScreenDefinition<{ tab: number }, { tab?: number }>} */ ({
    modal: true,
    pause: true,
    dim: 0.6,
    enter(ui, params) {
      ui.data.tab =
        params && params.tab !== undefined && params.tab >= 0 && params.tab < TABS.length ? params.tab | 0 : 0;
      for (const key in labels) delete labels[key];
    },
    layout(ui) {
      const data = ui.data;
      ui.tabs(
        'tabs',
        ROW_X,
        PANEL_Y + 58,
        ROW_WIDTH,
        36,
        [translate('ui.opt.tab.sound'), translate('ui.opt.tab.play'), translate('ui.opt.tab.screen')],
        data.tab,
        function (index) {
          data.tab = index;
          ui.focus('tabs');
        },
      );
      const rows = TABS[data.tab];
      let y = PANEL_Y + 112;
      for (let i = 0; i < rows.length; i++) {
        const kind = rows[i][0],
          key = rows[i][1],
          label = translate('ui.opt.' + snakeCase(key));
        if (kind === 'slider') {
          const range = RANGE[key],
            now = Options.get(key); // a slider's option is a number
          ui.slider(
            key,
            ROW_X,
            y,
            ROW_WIDTH,
            ROW_HEIGHT,
            label,
            typeof now === 'number' ? now : range[0],
            range[0],
            range[1],
            range[2],
            function (value) {
              Options.set(key, value);
            },
          );
        } else if (kind === 'toggle') {
          ui.toggle(key, ROW_X, y, ROW_WIDTH, ROW_HEIGHT, label, Options.get(key) === true, function (value) {
            Options.set(key, value);
          });
        } else if (kind === 'choice') {
          const now = Options.get(key); // a choice's option is one of its ENUMS values
          const selectedIndex = typeof now === 'string' ? ENUMS[key].indexOf(now) : -1;
          ui.choice(key, ROW_X, y, ROW_WIDTH, ROW_HEIGHT, label, names(key), selectedIndex, function (index) {
            Options.set(key, ENUMS[key][index]);
          });
        } else if (State.active) {
          const difficultyNames = DIFFICULTIES.map(function (difficulty) {
            return translate('ui.diff.' + difficulty);
          });
          ui.choice(
            key,
            ROW_X,
            y,
            ROW_WIDTH,
            ROW_HEIGHT,
            label,
            difficultyNames,
            indexIn(DIFFICULTIES, Game.difficulty),
            function (index) {
              Game.difficulty = DIFFICULTIES[index];
              State.touch();
            },
          );
        } else {
          ui.label('diff_note', ROW_X + 12, y + ROW_HEIGHT / 2, translate('ui.opt.difficulty.title'), styles().small);
        }
        y += ROW;
      }
      const backLabel = translate('ui.back');
      ui.button('back', PANEL_X + PANEL_WIDTH / 2 - 100, PANEL_Y + PANEL_HEIGHT - 54, 200, 40, backLabel, function () {
        UI.close('options');
      });
    },
    draw(ctx, ui) {
      const textStyles = styles();
      Widgets.panel(ctx, PANEL_X, PANEL_Y, PANEL_WIDTH, PANEL_HEIGHT, 'parchment');
      Widgets.title(ctx, translate('ui.opt.title'), PANEL_X, PANEL_Y + 8, PANEL_WIDTH);
      ui.drawWidgets(ctx);
      const focused = ui.focused;
      const hint =
        focused && focused !== 'tabs' && focused !== 'back' ? translate('ui.opt.' + snakeCase(focused) + '.hint') : '';
      if (hint) {
        Widgets.panel(ctx, PANEL_X + 20, PANEL_Y + PANEL_HEIGHT - 100, PANEL_WIDTH - 40, 40, 'tooltip');
        TextDraw.rich(
          ctx,
          hint,
          VIEW_WIDTH / 2,
          PANEL_Y + PANEL_HEIGHT - 92,
          textStyles.lightRichCentered,
          PANEL_WIDTH - 70,
        );
      }
      footer(ctx, VIEW_HEIGHT - 26, FOOT);
    },
    back() {
      UI.close('options');
    },
  }),
);
