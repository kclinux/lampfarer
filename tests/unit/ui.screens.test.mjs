// The UI screens without a browser. Built like a `--content kernel,ui` build plus the strings:
// sample rooms only. Creation makes a hero the save accepts; every screen opens, lays out and draws; the slot
// guards ask before anything is replaced or erased; options take effect at once; the HUD opens the talent pick
// and the death overlay; points, tempering and Back work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ctx,
  SCREENS,
  Registry,
  Log,
  Scenes,
  Options,
  Platform,
  Game,
  State,
  Play,
  Save,
  Hero,
  Combat,
  CLASS_BASE,
  UI,
  step,
  widget,
  ids,
  errors,
} from './ui.lib.mjs';
const { cleanName } = await import('../../src/ui/screens/create.js');
/** @type {(id: string, value?: string | number | boolean) => void} activates a widget, then two steps */
const act = (id, value) => {
  assert.equal(UI.activate(id, value), true, 'widget ' + id + ' is live: ' + ids().join(' '));
  step();
  step();
};

test('creation: New Game opens it; the name, the class, the four points and the looks make a hero the save takes', () => {
  assert.equal(cleanName('  Ash   Vale '), 'Ash Vale');
  Scenes.go('title');
  step('confirm');
  assert.deepEqual(
    [UI.top, Scenes.current],
    ['create', 'title'],
    'New Game opens creation ' + JSON.stringify(Log.errors) + JSON.stringify(UI.snapshot()),
  );
  step();
  assert.equal(UI.snapshot().focused, 'class', 'the focus starts on the class');
  act('name', ' Ash  Vale!?');
  assert.equal(widget('name').value, ' Ash  Vale', 'the pattern keeps letters, digits, spaces, dashes');
  act('class', 2);
  const base = CLASS_BASE.stonewarden.attributes;
  assert.equal(widget('attr_vigor').value, base.vigor, 'the sliders start at the class values');
  act('attr_vigor', base.vigor + 3);
  act('attr_luck', base.luck + 3);
  assert.deepEqual(
    [widget('attr_vigor').value, widget('attr_luck').value],
    [base.vigor + 3, base.luck + 1],
    'four points, no more',
  );
  act('boon', 3);
  act('look_cloak', 5);
  act('look_style', 5);
  act('diff', 0);
  UI.draw(ctx);
  act('begin');
  assert.deepEqual([Scenes.current, UI.snapshot().open], ['play', ['hud']]);
  const hero = Game.hero;
  assert.deepEqual(
    [
      hero.name,
      hero.cls,
      hero.boon,
      hero.attrs.vigor,
      hero.attrs.luck,
      hero.points,
      hero.look.cloak,
      hero.look.style,
      Game.difficulty,
      Game.slot,
    ],
    ['Ash Vale', 'stonewarden', 'scavenger', base.vigor + 3, base.luck + 1, 0, 5, 5, 'story', 0],
  );
  for (let i = 0; i < 10; i++) step();
  assert.equal(Play.save('auto'), true, 'the first save of the new hero is accepted');
  const first = Save.summaries()[0];
  assert.ok(first, 'slot 0 shows a save');
  assert.equal(first.name, 'Ash Vale');
  Game.res.glim = 3;
  State.touch();
  assert.equal(Play.save('manual'), true, 'and the next (the first becomes the backup)');
  assert.deepEqual(errors(), []);
});

test('creation: an empty name is refused with a note; Back leaves', () => {
  Play.quitToTitle();
  UI.open('create', { slot: 1 });
  act('name', '   ');
  act('begin');
  assert.deepEqual([UI.top, Scenes.current, UI.snapshot().toasts.length > 0], ['create', 'title', true]);
  step('cancel');
  assert.equal(UI.top, 'title');
});

test('every screen opens, lays out and draws in play; Back closes the modal ones', () => {
  UI.activate('continue');
  step();
  assert.equal(Scenes.current, 'play');
  /** @type {Record<string, Record<string, unknown>>} what each screen is opened with */
  const params = {
    waystone: { roomId: 'zz_ui_first' },
    saveinfo: { kind: 'storage' },
    credits: {
      lines: [
        { text: 'A', at: 0.5 },
        { text: 'B', at: 1.5 },
      ],
      duration: 4,
    },
    journal: { tab: 'map' },
  };
  Game.hero.level = 3;
  Game.hero.points = 1;
  for (const id of SCREENS) {
    if (id === 'title' || id === 'hud') continue;
    assert.equal(UI.open(id, params[id]), true, id + ' opens');
    for (let i = 0; i < 3; i++) step();
    UI.draw(ctx);
    const definition = Registry.get('screen', id);
    assert.ok(definition, id + ' is registered');
    if (definition.modal) {
      step('cancel');
      step();
      assert.equal(UI.isOpen(id), false, id + ': Back closes it');
    } else UI.close(id);
  }
  for (let tab = 0; tab < 5; tab++) {
    UI.open('journal', { tab });
    step();
    UI.draw(ctx);
    UI.close('journal');
  }
  for (let tab = 0; tab < 3; tab++) {
    UI.open('options', { tab });
    step();
    UI.draw(ctx);
    UI.close('options');
  }
  assert.deepEqual(errors(), []);
});

test('slots: replacing or erasing a game asks first, with Export first; an erased save can be recovered', () => {
  UI.open('slots', { mode: 'new' });
  step();
  assert.equal(UI.snapshot().focused, 'slot1', 'New: the first free slot is offered');
  UI.close('slots');
  UI.open('slots', { mode: 'load' });
  step();
  act('slot0');
  assert.deepEqual(
    [widget('a_import').disabled, widget('a_erase').disabled],
    [true, true],
    'the game in play cannot be imported over or erased: ' + ids().join(' '),
  );
  UI.close('slots');
  Play.quitToTitle();
  UI.open('slots', { mode: 'new' });
  step();
  act('slot0');
  act('a_new');
  assert.deepEqual(
    ids().filter((id) => id.startsWith('g_')),
    ['g_text', 'g_export', 'g_yes', 'g_cancel'],
    'Export first / Replace / Cancel',
  );
  assert.ok(widget('g_text').text.includes('Ash Vale'), 'the question names the game');
  assert.equal(UI.snapshot().focused, 'g_cancel', 'the focus starts on Cancel');
  act('g_cancel');
  assert.ok(ids().includes('slot0') && UI.top === 'slots', 'Cancel goes back to the slots');
  UI.close('slots');
  UI.open('slots', { mode: 'load' });
  step();
  act('slot0');
  act('a_erase');
  assert.ok(widget('g_text').text.includes('Ash Vale'));
  act('g_yes');
  const erased = Save.summaries()[0];
  assert.ok(erased, 'slot 0 still shows its backup');
  assert.equal(erased.erased, true, 'erased, the backup kept');
  act('slot0');
  assert.ok(ids().includes('a_recover'), 'Recover erased save is offered');
  act('a_recover');
  const back = Save.summaries()[0];
  assert.ok(back, 'slot 0 shows a save again');
  assert.equal(back.name, 'Ash Vale', 'and it is back');
  step('cancel');
  assert.equal(UI.top, 'title');
  assert.deepEqual(errors(), []);
});

test('options take effect at once; difficulty belongs to the game in play', () => {
  UI.open('options', { tab: 1 });
  step();
  assert.ok(ids().includes('diff_note') && !ids().includes('difficulty'), 'at the title: a note, no difficulty');
  const was = Options.get('holdToFire');
  act('holdToFire', !was);
  assert.equal(Options.get('holdToFire'), !was);
  act('holdToFire', was);
  UI.close('options');
  UI.open('options', { tab: 2 });
  step();
  act('shake', 0.3);
  assert.equal(Options.get('shake'), 0.3);
  act('flashes', 1);
  assert.equal(Options.get('flashes'), 'reduced');
  UI.close('options');
  UI.activate('continue');
  step();
  UI.open('options', { tab: 1 });
  step();
  act('difficulty', 2);
  assert.equal(Game.difficulty, 'heroic');
  UI.close('options');
});

test('in play: points from the journal, tempering at the smith, the talent pick and the death overlay', () => {
  Game.hero.points = 1;
  const might = Game.hero.attrs.might;
  UI.open('journal', { tab: 0 });
  step();
  act('add_might');
  assert.deepEqual([Game.hero.attrs.might, Game.hero.points], [might + 1, 0]);
  assert.ok(widget('add_luck').disabled, 'no points left: the buttons are off');
  UI.close('journal');
  UI.open('smith');
  step();
  assert.ok(widget('up_focus').disabled, 'nothing to pay with');
  Game.res.glim = 500;
  Game.res.resin = 50;
  Game.res.glass = 50;
  Game.res.ore = 50;
  State.touch();
  step();
  act('up_focus');
  assert.equal(Game.gear.focus, 2, 'tempered');
  UI.close('smith');
  // a talent waiting: the HUD opens the pick when the room is calm
  Game.hero.level = 3;
  Game.hero.talents.length = 0;
  for (let i = 0; i < 4 && UI.top !== 'talent'; i++) step();
  assert.equal(UI.top, 'talent', 'the pick opens on its own');
  act('t0');
  assert.deepEqual([Game.hero.talents.length, UI.top], [1, 'hud']);
  // the hero falls: the overlay, then the kernel wakes the hero and it goes
  Hero.god = false;
  Combat.kill(Hero.e, { kind: 'test', force: true });
  for (let i = 0; i < 4; i++) step();
  assert.ok(UI.isOpen('death'), 'the death overlay is up: ' + UI.snapshot().open.join(' '));
  UI.draw(ctx);
  for (let i = 0; i < 200 && UI.isOpen('death'); i++) step();
  assert.equal(UI.isOpen('death'), false, 'and goes with the respawn');
  assert.deepEqual(errors(), []);
});

test('pause: while saving does not work, Quit asks first and offers Export', () => {
  const real = Platform.storage.check;
  UI.open('pause');
  step();
  Platform.storage.check = () => 'session';
  Save.init();
  assert.equal(Save.health, 'session');
  act('quit');
  assert.deepEqual(ids(), ['g_text', 'g_export', 'g_yes', 'g_cancel']);
  act('g_cancel');
  assert.equal(UI.top, 'pause');
  act('quit');
  act('g_yes');
  assert.equal(Scenes.current, 'title', 'Quit anyway');
  Platform.storage.check = real;
  Save.init();
  assert.deepEqual(errors(), []);
});
