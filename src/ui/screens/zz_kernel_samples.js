// Kernel samples, debug build only: one screen with every widget, two dialogues and one cutscene
// with every kind of step. tests/e2e/kernel.ui.mjs and kernel.story.mjs drive them; they are also the
// copyable examples of defineScreen, defineDialogue and defineCutscene.
import { defineScreen, defineDialogue, defineCutscene, defineFlags, defineStrings } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';

/** What the sample screen edits. A real screen keeps such values in Options, Game, or ui.data. */
export const SAMPLE = { presses: 0, on: false, volume: 0.5, pick: 0, tab: 0, row: 0, chosen: -1, name: '', custom: 0 };
const OPTIONS = ['zz.slow', 'zz.normal', 'zz.fast'];
/** @type {{ text: string, disabled: boolean }[]} */
const ROWS = [];
for (let i = 0; i < 12; i++) ROWS.push({ text: 'Row ' + (i + 1), disabled: i === 3 });
const NAME_CHARS = /[A-Za-z0-9 -]/;
const PANEL_X = 240,
  PANEL_WIDTH = 480;

defineStrings('en', {
  'zz.title': 'Kernel Sample',
  'zz.tab.a': 'Widgets',
  'zz.tab.b': 'List',
  'zz.press': 'Press me',
  'zz.pressed': 'Pressed {count} times',
  'zz.toggle': 'A toggle',
  'zz.slider': 'A slider',
  'zz.choice': 'A choice',
  'zz.locked': 'Locked',
  'zz.locked.hint': 'This one is disabled.',
  'zz.close': 'Close',
  'zz.ask': 'Ask',
  'zz.sure': 'A question with two answers. Is this the *standard* dialog?',
  'zz.slow': 'Slow',
  'zz.normal': 'Normal',
  'zz.fast': 'Fast',
  'name.zz_kernel_npc': 'Sample Speaker',
});

defineScreen(
  'zz_kernel_menu',
  /** @satisfies {import('../ui.js').ScreenDefinition<Record<string, never>, { tab?: number }>} */ ({
    modal: true,
    pause: true,
    dim: 0.5,
    enter(ui, params) {
      if (params && params.tab) SAMPLE.tab = params.tab;
    },
    layout(ui) {
      ui.tabs(
        'tabs',
        PANEL_X + 20,
        96,
        PANEL_WIDTH - 40,
        36,
        [translate('zz.tab.a'), translate('zz.tab.b')],
        SAMPLE.tab,
        function (index) {
          SAMPLE.tab = index;
        },
      );
      if (SAMPLE.tab === 0) {
        ui.button(
          'press',
          PANEL_X + 20,
          146,
          210,
          40,
          translate('zz.press'),
          function () {
            SAMPLE.presses++;
          },
          { subtitle: SAMPLE.presses ? translate('zz.pressed', { count: SAMPLE.presses }) : '' },
        );
        ui.button(
          'locked',
          PANEL_X + 250,
          146,
          210,
          40,
          translate('zz.locked'),
          function () {
            SAMPLE.presses += 100;
          },
          { disabled: true, hint: translate('zz.locked.hint') },
        );
        ui.toggle(
          'toggle',
          PANEL_X + 20,
          196,
          PANEL_WIDTH - 40,
          38,
          translate('zz.toggle'),
          SAMPLE.on,
          function (value) {
            SAMPLE.on = value;
          },
        );
        ui.slider(
          'slider',
          PANEL_X + 20,
          242,
          PANEL_WIDTH - 40,
          38,
          translate('zz.slider'),
          SAMPLE.volume,
          0,
          1,
          0.05,
          function (value) {
            SAMPLE.volume = value;
          },
        );
        ui.choice(
          'choice',
          PANEL_X + 20,
          288,
          PANEL_WIDTH - 40,
          38,
          translate('zz.choice'),
          OPTIONS.map((key) => translate(key)),
          SAMPLE.pick,
          function (index) {
            SAMPLE.pick = index;
          },
        );
        ui.textInput('name', PANEL_X + 20, 334, PANEL_WIDTH - 40, 38, SAMPLE.name, 14, NAME_CHARS, function (value) {
          SAMPLE.name = value;
        });
      } else {
        ui.list('list', PANEL_X + 20, 146, PANEL_WIDTH - 160, 204, ROWS, SAMPLE.row, function (index, picked) {
          SAMPLE.row = index;
          if (picked) SAMPLE.chosen = index;
        });
        ui.custom('custom', PANEL_X + PANEL_WIDTH - 120, 146, 100, 100, {
          focusable: true,
          onPress() {
            SAMPLE.custom++;
          },
          draw(ctx, item, focused) {
            Widgets.panel(ctx, item.x, item.y, item.w, item.h, focused ? 'brass' : 'dark');
            Widgets.bar(ctx, item.x + 10, item.y + 44, item.w - 20, 12, (SAMPLE.custom % 5) / 4, '#2e8a4e');
          },
        });
      }
      ui.button('ask', PANEL_X + 20, 390, 210, 40, translate('zz.ask'), function () {
        UI.confirm(
          translate('zz.sure'),
          function () {
            SAMPLE.chosen = 100;
          },
          function () {
            SAMPLE.chosen = 200;
          },
        );
      });
      ui.button('close', PANEL_X + 250, 390, 210, 40, translate('zz.close'), function () {
        UI.close('zz_kernel_menu');
      });
    },
    draw(ctx, ui) {
      Widgets.panel(ctx, PANEL_X, 40, PANEL_WIDTH, 410, 'parchment');
      Widgets.title(ctx, translate('zz.title'), PANEL_X, 48, PANEL_WIDTH);
      ui.drawWidgets(ctx);
      if (ui.hintText) {
        Widgets.panel(ctx, PANEL_X + 20, 456, PANEL_WIDTH - 40, 30, 'tooltip');
        Widgets.keyHint(ctx, 'confirm', PANEL_X + 30, 471, ui.hintText);
      }
    },
  }),
);

defineFlags(['zz_kernel_met', 'zz_kernel_more', 'zz_kernel_said', 'zz_kernel_flag']);

defineDialogue({
  // Two lines, then a choice: one option goes on to another dialogue, the other ends.
  zz_kernel_talk: {
    speaker: 'zz_kernel_npc',
    lines: [
      { text: 'A first line, long enough to see the *typewriter* at work.', set: ['zz_kernel_met'] },
      { speaker: 'narrator', text: 'And a line without a name plate, for {name}.' },
      {
        text: 'Which way?',
        choice: [
          { text: 'Tell me more.', to: 'zz_kernel_more', set: ['zz_kernel_more'] },
          { text: 'That is all.', to: null },
        ],
      },
    ],
  },
  zz_kernel_more: { speaker: 'zz_kernel_npc', lines: [{ text: 'More, then. This one ends the talk.' }] },
  // No choice: a cutscene may `say` it, and a skip sets its flags.
  zz_kernel_lines: {
    speaker: 'narrator',
    lines: [{ text: 'A line inside a cutscene.' }, { text: 'Its second line sets a flag.', set: ['zz_kernel_said'] }],
  },
});

defineCutscene({
  id: 'zz_kernel_cs',
  kind: 'scene',
  steps: [
    { do: 'letterbox', on: true, duration: 0.3 },
    { do: 'camera', to: [12, 6], duration: 0.5, zoom: 1.2 },
    { do: 'actor', id: 'guide', action: 'spawn', sprite: 'zz_kernel_orb', at: [12, 6] },
    { do: 'actor', id: 'ghost', action: 'spawn', sprite: 'zz_kernel_orb', at: 'hero' },
    { do: 'title', text: 'Kernel Scene', subtitle: 'Every kind of step', duration: 0.6 },
    { do: 'caption', text: 'A caption, with *emphasis*.', duration: 0.6 },
    { do: 'actor', id: 'guide', action: 'move', to: [15, 8], duration: 0.5, keep: true },
    { do: 'actor', id: 'guide', action: 'face', to: 'hero' },
    { do: 'say', dialogue: 'zz_kernel_lines' },
    { do: 'shake', amount: 0.3 },
    { do: 'flash', color: '#ffd58a', alpha: 0.3, duration: 0.2 },
    { do: 'fx', id: 'zz_kernel_spark', at: 'actor:guide' },
    {
      do: 'panel',
      art: 'zz_kernel_panel',
      duration: 0.6,
      pan: { from: [0.45, 0.5, 1], to: [0.55, 0.5, 1.1] },
      lines: [{ text: 'A painting inside a scene.', at: 0.2 }],
    },
    { do: 'fade', alpha: 0.5, duration: 0.2 },
    { do: 'flag', set: 'zz_kernel_flag' },
    { do: 'wait', duration: 0.2 },
    { do: 'camera', to: 'hero', duration: 0.3 },
    { do: 'letterbox', on: false, duration: 0.2 },
  ],
});
