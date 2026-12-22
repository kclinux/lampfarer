// ARCHITECTURE 5.2, row "Migration": at every release
// real saves from full playthroughs of that version go into tests/unit/fixtures/, and every later build must load them.
//
// The 1.0.0 fixtures, save-1.0.0-<mid|end>-<class>.wick.json, are export files made by the game's 1.0.0 release
// itself: the debug build of the 1.0.0 release source, whose release build is byte for byte the one page in
// releases/1.0.0/release/ (sha256 fca0789c20c865e69e2afe04db5c7129f8916633b1c54ada260d20e015b17708),
// played by `node tools/play.mjs --keep-saves`, one hero per class, on 2026-12-17. "mid" is the save and Export from
// the pause menu in Lantern Green after the first boss (the Briarmother, end of slice one); "end" is the same after
// the credits (end of slice four, in ho_03; that game had just been exported, imported into slot 2 and loaded, so its
// file names slot 2). The debug build writes "1.0.0-debug" as the build; nothing else differs from the release.
// NEVER EDIT THESE FILES. They are what a 1.0.0 player has on disk. Their SHA-256 values are recorded below and
// checked first. A later release adds its own files and rows here; it never changes or replaces these.
// 1.0.0 wrote the old format id (Save.LEGACY_FORMAT); this build reads it and writes Save.FORMAT in its place.
//
// Each file goes through the real import path with the game's own wiring (src/game/savewire.js): Save.importSlot,
// the file seam's pickText, the check field, the import question (answered Yes), the slot write; then Save.load,
// Play.start in the room a load opens, and one save back. The game's real rooms, story and gameplay content are read.
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/kernel.save.release.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// A stand-in for the browser's store, so a write counts as a real one.
const stored = new Map();
globalThis.localStorage = /** @type {Storage} */ ({
  getItem: (key) => (stored.has(key) ? stored.get(key) : null),
  setItem: (key, value) => {
    stored.set(key, String(value));
  },
  removeItem: (key) => {
    stored.delete(key);
  },
  key: (index) => [...stored.keys()][index] ?? null,
  get length() {
    return stored.size;
  },
});

const { preflight } = await import('../../tools/lib/preflight.mjs');
const { listContent } = await import('../../tools/lib/content-list.mjs');
const { Registry: Registry } = await import('../../src/core/registry.js');
const { Log } = await import('../../src/core/errors.js');
const { Cue } = await import('../../src/core/cue.js');
const { accepted } = await import('./save.lib.mjs');
const { Platform } = await import('../../src/core/platform/platform.js');
const { Scenes } = await import('../../src/core/scenes.js');
const { Events } = await import('../../src/core/events.js');
const { Condition } = await import('../../src/game/flags.js');
const { Game, State } = await import('../../src/game/state.js');
const { Play } = await import('../../src/game/play.js');
const { Save } = await import('../../src/game/save.js');
const { installSave } = await import('../../src/game/savewire.js');
const { FIXTURES } = await import('./save.lib.mjs');

Log.quiet = true;
Play.headless = true;
Platform.window.onHidden = () => {};
Platform.window.warnOnClose = () => {};
const wanted = listContent({ debug: false }).filter((file) =>
  ['story', 'levels', 'gameplay', 'objects', 'bosses'].includes(file.set),
);
const loadedContent = await preflight(wanted);
installSave();
Scenes.define('title', {});
Scenes.define('play', {});
// The screens the game asks for. The import question is answered Yes, as a player does; every other id is kept.
/** @type {string[]} */
const screens = [];
Cue.bind('screen', (id, params) => {
  screens.push(id);
  if (id === 'confirm' && params && typeof params.onYes === 'function') params.onYes();
});

// Recorded from the files when they were added. Quest states: 1 open, 2 done.
const GEAR_MIDDLE = { focus: 2, mantle: 1, greaves: 1, lantern: 1 },
  GEAR_END = { focus: 4, mantle: 4, greaves: 3, lantern: 3 };
const RELICS_MIDDLE = { kindle: true, windstep: false, prism: false },
  RELICS_END = { kindle: true, windstep: true, prism: true };
const QUESTS_MIDDLE = {
  b_tw_1: 2,
  b_tw_2: 2,
  b_tw_3: 2,
  q_dark_lantern: 2,
  q_first_temper: 2,
  q_glass: 1,
  q_moths: 1,
  q_ring: 1,
  q_root: 2,
};
const questsEnd = (/** @type {number} */ cinderforgeBounty3) => ({
  b_cf_1: 2,
  b_cf_2: 2,
  b_cf_3: cinderforgeBounty3,
  b_gd_1: 2,
  b_gd_2: 2,
  b_gd_3: 1,
  b_tw_1: 2,
  b_tw_2: 2,
  b_tw_3: 2,
  q_cinder: 2,
  q_dark_lantern: 2,
  q_first_temper: 2,
  q_glass: 2,
  q_hollow: 2,
  q_moths: 1,
  q_ring: 2,
  q_root: 2,
});
const EXPECT = {
  'save-1.0.0-mid-emberwright.wick.json': {
    sha256: '406605da2147cffc861c3a3e93538a8b2210081f5b7f5c742aef098e74f823fc',
    bytes: 2299,
    name: 'Ash Vale',
    heroClass: 'emberwright',
    level: 5,
    xp: 172,
    gear: GEAR_MIDDLE,
    relics: RELICS_MIDDLE,
    quests: QUESTS_MIDDLE,
    flags: 45,
    room: 'hg_01',
    loadRoom: 'hg_01',
  },
  'save-1.0.0-mid-gladewatch.wick.json': {
    sha256: 'da4f7da80fa1e59e07c06999a4ce32bd3a49a3244cec4cdd0ffb596a719b03ef',
    bytes: 2300,
    name: 'Wren Holt',
    heroClass: 'gladewatch',
    level: 5,
    xp: 142,
    gear: GEAR_MIDDLE,
    relics: RELICS_MIDDLE,
    quests: QUESTS_MIDDLE,
    flags: 45,
    room: 'hg_01',
    loadRoom: 'hg_01',
  },
  'save-1.0.0-mid-stonewarden.wick.json': {
    sha256: '2213f646d31eb9733192311be29e44b6d053427b29b3c7a779d84c010ee4c71a',
    bytes: 2300,
    name: 'Bram Tor',
    heroClass: 'stonewarden',
    level: 5,
    xp: 162,
    gear: GEAR_MIDDLE,
    relics: RELICS_MIDDLE,
    quests: QUESTS_MIDDLE,
    flags: 45,
    room: 'hg_01',
    loadRoom: 'hg_01',
  },
  'save-1.0.0-end-emberwright.wick.json': {
    sha256: 'fbae299e05eb47477e40d43b7c92728e47dc95562677a5a0a2c2e48b1d346b78',
    bytes: 4814,
    name: 'Ash Vale',
    heroClass: 'emberwright',
    level: 14,
    xp: 1193,
    gear: GEAR_END,
    relics: RELICS_END,
    quests: questsEnd(1),
    flags: 140,
    room: 'ho_03',
    loadRoom: 'ho_03',
  },
  'save-1.0.0-end-gladewatch.wick.json': {
    sha256: '527f0f90bca63c7c45d994b98afb5661d802a2dcf03163b4bf31d93ff0d4f2fa',
    bytes: 4838,
    name: 'Wren Holt',
    heroClass: 'gladewatch',
    level: 14,
    xp: 1003,
    gear: GEAR_END,
    relics: RELICS_END,
    quests: questsEnd(2),
    flags: 141,
    room: 'ho_03',
    loadRoom: 'ho_03',
  },
  'save-1.0.0-end-stonewarden.wick.json': {
    sha256: '3e9164aeef80186ec4cc6a533b44e282e1eb0ad5f149a060bf68eec6438825f0',
    bytes: 4815,
    name: 'Bram Tor',
    heroClass: 'stonewarden',
    level: 14,
    xp: 1183,
    gear: GEAR_END,
    relics: RELICS_END,
    quests: questsEnd(2),
    flags: 140,
    room: 'ho_03',
    loadRoom: 'ho_03',
  },
};
const FILES = /** @type {(keyof typeof EXPECT)[]} */ (Object.keys(EXPECT));
const CHECK_TAIL = /,"check":"[0-9a-f]{8}"\}$/;

test('release saves: the content the save needs was read', (context) => {
  for (const error of loadedContent.errors) {
    context.diagnostic('skipped (does not import): ' + error.file + ': ' + error.message);
  }
  context.diagnostic(
    'content read: ' +
      loadedContent.count +
      ' of ' +
      wanted.length +
      ' files; rooms ' +
      Registry.count('room') +
      ', declared flags ' +
      Registry.count('flag'),
  );
  for (const room of ['hg_01', 'ho_03']) assert.ok(Registry.has('room', room), 'room ' + room);
});

test('release saves: every file is there and unedited (SHA-256 as recorded); every release save file has a row', () => {
  for (const name of FILES) {
    const file = path.join(FIXTURES, name);
    assert.ok(fs.existsSync(file), name + ' is in tests/unit/fixtures/');
    const bytes = fs.readFileSync(file);
    assert.equal(
      crypto.createHash('sha256').update(bytes).digest('hex'),
      EXPECT[name].sha256,
      name + ' was changed. These files are never edited (see the top of this file)',
    );
    assert.equal(bytes.length, EXPECT[name].bytes, name);
  }
  const onDisk = fs
    .readdirSync(FIXTURES)
    .filter((file) => /^save-[0-9]+\.[0-9]+\.[0-9]+-/.test(file))
    .sort();
  assert.deepEqual(
    onDisk,
    FILES.slice().sort(),
    'each release save in the folder has its row here, and each row its file',
  );
});

/**
 * Through the real import path into slot 1 of an empty store, then loaded and played.
 * @param {string} text the file's text
 * @returns {{ answer: Parameters<Parameters<typeof Save.importSlot>[1]>[0] | null,
 *   summary: ReturnType<typeof Save.summaries>[number], load: ReturnType<typeof Save.load>, started: boolean,
 *   flags: number, room: string, quests: Record<string, number> }} what the game holds
 */
function importAndPlay(text) {
  stored.clear();
  Save.refresh();
  screens.length = 0;
  /** @type {Parameters<Parameters<typeof Save.importSlot>[1]>[0] | null} */
  let answer = null;
  const keep = Platform.files;
  Platform.files = {
    saveText() {
      return false;
    },
    pickText(max, done) {
      assert.equal(max, Save.MAX_IMPORT);
      done(text, 'ok');
    },
  };
  try {
    Save.importSlot(0, (result) => {
      answer = result;
    });
  } finally {
    Platform.files = keep;
  }
  const summary = Save.summaries()[0];
  const load = Save.load(0);
  const flags = Game.flags.size,
    room = Game.pos.room;
  const started = Play.start();
  /** @type {Record<string, number>} */
  const quests = {};
  for (const [id, quest] of Game.quests) quests[id] = quest.s;
  return { answer, summary, load, started, flags, room, quests };
}

for (const name of FILES) {
  const want = EXPECT[name];
  test(
    'release save ' + name + ': imports with no repair, loads, and opens in ' + want.loadRoom + ' with the same game',
    () => {
      const text = fs.readFileSync(path.join(FIXTURES, name), 'utf8');
      const errors = Log.errors.length;
      // The file as Import first reads it: a version-1 save with a good check field and nothing to repair.
      const result = accepted(Save.importText(text), name);
      assert.deepEqual(
        [result.ok, result.fixes, result.check, result.v],
        [true, 0, 'ok', 1],
        name + ': ' + JSON.stringify(result.fixed),
      );
      const oldId = '{"format":' + JSON.stringify(Save.LEGACY_FORMAT) + ',';
      assert.ok(text.startsWith(oldId), name + ': the file carries the format id 1.0.0 wrote');
      if (Save.version === 1) {
        assert.equal(
          Save.serialize(result.save),
          '{"format":' + JSON.stringify(Save.FORMAT) + ',' + text.slice(oldId.length).replace(CHECK_TAIL, '}'),
          name + ': at format version 1 it is written back byte for byte, but for the format id',
        );
      }
      const played = importAndPlay(text);
      assert.deepEqual(played.answer, { ok: true, fixes: 0 }, name + ': the import, after the question');
      assert.ok(
        String(Platform.storage.get('slot0')).startsWith('{"format":' + JSON.stringify(Save.FORMAT) + ','),
        name + ': the slot the import wrote carries the new format id',
      );
      assert.ok(screens.includes('confirm'), name + ': the import asked first');
      assert.deepEqual(
        played.summary && [played.summary.name, played.summary.heroClass, played.summary.level],
        [want.name, want.heroClass, want.level],
        name + ': the slot shows the hero',
      );
      assert.deepEqual(
        [played.load.ok, played.load.fixes, played.load.restored],
        [true, 0, false],
        name + ': the load',
      );
      assert.equal(played.started, true, name + ': play starts');
      assert.deepEqual(
        [Game.hero.name, Game.hero.cls, Game.hero.level, Game.hero.xp],
        [want.name, want.heroClass, want.level, want.xp],
        name + ': hero',
      );
      assert.deepEqual(Object.assign({}, Game.gear), want.gear, name + ': gear');
      assert.deepEqual(Object.assign({}, Game.relics), want.relics, name + ': relics');
      assert.deepEqual(played.quests, want.quests, name + ': quests');
      assert.equal(played.flags, want.flags, name + ': flags');
      assert.equal(played.room, want.room, name + ': the room it was saved in');
      assert.equal(Play.room && Play.room.id, want.loadRoom, name + ': the room the load opens');
      assert.equal(
        Log.errors.length,
        errors,
        name +
          ': no error logged: ' +
          Log.errors
            .slice(errors)
            .map((error) => error.msg)
            .join(' | '),
      );
      // This build saves the loaded game again, and that save loads with no repair.
      assert.equal(Play.save('manual'), true, name + ': saved again by this build');
      const back = accepted(Save.loadWith(Platform.storage, 0), name);
      assert.deepEqual(
        [back.ok, back.fixes, back.save.hero.cls, back.save.hero.level, back.save.hero.xp, back.save.flags.length],
        [true, 0, want.heroClass, want.level, want.xp, want.flags],
        name + ': the save made after loading it',
      );
      State.active = false;
    },
  );
}

// 1.0.0 never unlocked the cx_ entries, which story progress earns (src/story/codex.js, their `unlock`): its saves hold
// the flags of that progress and the tablets read, nothing more. A load gives the entries those flags earned, at once
// and with no toast, and the next save keeps them. The three saves made after the credits hold every one: in each
// class the whole codex can be found.
for (const name of FILES) {
  test(
    'release save ' + name + ': loads with the codex entries its story progress earned, quietly, and keeps them',
    () => {
      const text = fs.readFileSync(path.join(FIXTURES, name), 'utf8');
      /** @type {{ flags: string[], codex: string[] }} */
      const raw = JSON.parse(text);
      const story = Registry.ids('codex').filter((id) => id.startsWith('cx_'));
      assert.ok(story.length > 0, 'the codex of this build has cx_ entries');
      // Worked out from the file's own flags, not from the game: an entry is earned when every flag its unlock names is
      // in the file. (The unlocks of this build name flags and nothing else; a term of another kind counts as not met
      // here, so such an unlock would fail this test until the test learns it.)
      const earned = story.filter((id) => {
        const entry = Registry.get('codex', id),
          terms = Condition.parse(entry && entry.unlock);
        return (
          terms.length > 0 && terms.every((term) => term.kind === 'flag' && !term.not && raw.flags.includes(term.name))
        );
      });
      assert.equal(
        raw.codex.some((id) => id.startsWith('cx_')),
        false,
        name + ': 1.0.0 wrote no cx_ entry',
      );
      /** @type {string[]} */
      const told = [];
      const off = Events.on('codex:unlock', (payload) => told.push(payload.id));
      try {
        const played = importAndPlay(text);
        assert.equal(played.started, true, name + ': play starts');
        for (const id of raw.codex) assert.equal(Game.codex.has(id), true, name + ': keeps ' + id);
        assert.deepEqual(
          [...Game.codex].filter((id) => id.startsWith('cx_')).sort(),
          earned,
          name + ': the entries its flags earned',
        );
        assert.equal(Game.codex.size, raw.codex.length + earned.length, name + ': and no other');
        if (name.includes('-end-')) assert.deepEqual(earned, story, name + ': after the credits, every cx_ entry');
        assert.deepEqual(told, [], name + ': no codex:unlock, so no toast for each');
        assert.equal(Play.save('manual'), true, name + ': saved again by this build');
        const back = accepted(Save.loadWith(Platform.storage, 0), name);
        assert.deepEqual(back.save.codex, [...Game.codex].sort(), name + ': the save made after loading holds them');
      } finally {
        off();
        State.active = false;
      }
    },
  );
}

test('a 1.0.0 save that holds the old codex id of the Wardens entry loads, and the entry is found under its new id', () => {
  const raw = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'save-1.0.0-end-emberwright.wick.json'), 'utf8'));
  delete raw.check; // a stored slot, as the game keeps it
  raw.codex = [...raw.codex, Save.LEGACY_WARDENS_CODEX].sort();
  const text = JSON.stringify(raw);
  const parsed = accepted(Save.parse(text), 'the save');
  assert.equal(parsed.fixes, 0, 'the old id is not a repair');
  assert.equal(parsed.save.codex.includes(Save.WARDENS_CODEX), true);
  assert.equal(parsed.save.codex.includes(Save.LEGACY_WARDENS_CODEX), false);
  assert.equal(Platform.storage.set('slot1', text), true);
  Save.refresh();
  const load = Save.load(1);
  assert.deepEqual([load.ok, load.ok && load.fixes], [true, 0]);
  // The journal's codex page lists every registered entry the game holds (journal.js, codexRows).
  assert.equal(Game.codex.has(Save.WARDENS_CODEX), true);
  assert.equal(Registry.get('codex', Save.WARDENS_CODEX)?.title, 'The Wardens');
  assert.equal(Play.save('manual'), true);
  const back = String(Platform.storage.get('slot1'));
  assert.equal(back.includes(JSON.stringify(Save.WARDENS_CODEX)), true, 'the next save holds the new id');
  assert.equal(back.includes(Save.LEGACY_WARDENS_CODEX), false, 'and not the old one');
  State.active = false;
});
