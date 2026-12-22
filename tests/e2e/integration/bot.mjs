// The playthrough bot's Node half. Not a scenario by itself:
// tests/e2e/integration.play.mjs and tools/play.mjs drive it. The page half is inpage.js (window.__IB).
// Everything goes through the real screens and the virtual controls of the debug API. What the bot eases is
// listed in `eased` and printed at the end; nothing is eased without a line there.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { decode } from '../../../tools/lib/solver/search.mjs';
import { parseRoom, TILE_WALK, TILE_SHOT, TILE_GAP } from '../../../src/world/puzzle-core.js';
import { pageCaller, gameCaller, groupCaller, inPlay, loggedErrors, need, placed, read } from '../lib/scenario.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const INPAGE = fs.readFileSync(path.join(HERE, 'inpage.js'), 'utf8');
/** The three hero classes, in the order the playthrough runs them. */
export const CLASSES = ['emberwright', 'gladewatch', 'stonewarden'];
// The four free points at creation, per class: two into Vigor (health) and two into the class's weapon attribute.
/** @type {Record<string, Record<string, number>>} */
const POINTS = {
  emberwright: { vigor: 2, focus: 2 },
  gladewatch: { vigor: 2, might: 2 },
  stonewarden: { vigor: 2, might: 2 },
};

/** @typedef {import('../lib/scenario.mjs').Evaluator} Evaluator */
/** @typedef {import('../lib/scenario.mjs').PageValue} PageValue */
/** @typedef {import('../lib/scenario.mjs').PageState} PageState */
/** @typedef {import('../lib/scenario.mjs').PlayState} PlayState */
/** @typedef {import('../lib/scenario.mjs').UiSnapshot} UiSnapshot */
/** @typedef {import('../lib/scenario.mjs').PageObject} PageObject */
/** @typedef {import('../../../src/game/save.js').GameSummary} GameSummary */
/** @typedef {import('../lib/scenario.mjs').UiHero} UiHero */
/**
 * The numbers of the run, from the page half (`pageBot.numbers`, inpage.js): the scene, and with a hero the mode, room,
 * tile, level and progress, health, resources, gear, relics, kindlings, flags, quests, the Ember Ring and the hero.
 * @typedef {{ scene: string, mode: string, room: string, tile: [number, number], level: number, xp: number,
 *   points: number, hp: number, maxHp: number, res: PlayState['res'], gear: PlayState['gear'],
 *   relics: PlayState['relics'], kindlings: PlayState['kindlings'], flags: string[], quests: PlayState['quests'],
 *   ring: PlayState['ring'], hero: UiHero }} Numbers
 */
/**
 * A room as the bot plans on it: its file, size, walk and shot masks ('1' per tile that lets the hero, or a shot,
 * through), and its objects and tiles as the game's parser reads them.
 * @typedef {{ id: string, definition: import('../../../src/world/puzzle-core.js').RoomDefinition, w: number, h: number,
 *   walk: string, shot: string, objects: import('../../../src/world/puzzle-core.js').ObjectSpec[], tiles: Uint8Array }}
 *   RoomInfo
 */
/**
 * What a fight added up to: won, the hero fell or left, steps and kills, hits taken, the drops to sweep up, the
 * reason it ended and the hero's health at the end.
 * @typedef {{ won: boolean, dead: boolean, steps: number, kills: number, hurts: number, drops: PageValue[],
 *   why?: string, hp?: number, left?: boolean }} FightTotal
 */
/**
 * The numbers printed at a region gate: the level and progress, the purse, the gear, the play time at the last save
 * (null before the first) and the bot's wall time, in seconds.
 * @typedef {{ gate: string, level: number, xp: number, glim: number, resin: number, glass: number, ore: number,
 *   core: number, gear: PlayState['gear'], playTime: number | null, wall: number }} Gate
 */
/**
 * The playthrough bot (makeBot). Its methods are the steps the slices are written in; its fields record what it did.
 * Page data (states, the numbers) comes back from the page as JSON, as PageValue. The slices add their own records.
 * @typedef {object} Bot
 * @property {string} heroClass the hero's class
 * @property {string[]} eased what the bot eased, one line each
 * @property {Gate[]} gates the numbers at each region gate
 * @property {string[]} faults what went wrong without failing the run
 * @property {string[]} rooms the rooms visited, in order
 * @property {{ room: string, from: string, relics: string[], actions: number, solved: boolean, errors: number }[]}
 *   solved one record per puzzle replayed: the room, the entry and relics of its proof, its length, whether the room
 *   ended solved and the errors logged while it ran
 * @property {{ room: string, label: string, won: boolean, dead: boolean, seconds: number, kills: number, hurts: number,
 *   hp: string }[]} fights one record per fight
 * @property {{ label: string, room: string, level: number, playTime: number | null }[]} saves one record per save
 * @property {number} t0 when the bot was made, Date.now()
 * @property {string | null} room the room the hero is in, as last synced
 * @property {{ label: string, saved: boolean, kind: string | null, done: string[] }[]} saveLog the steps the game
 *   saved in, and the quests that ended there
 * @property {number} [talents] talents picked by the bot
 * @property {number} [blinks] Windstep blinks made
 * @property {{ label: string, saved: string, loaded: string }[]} [loadPlaces] where each load put the hero
 * @property {string} [loadPlace] the last export's load place, in words
 * @property {string} [talentOrder] set when the talents came back in another order after a load
 * @property {Record<string, PageValue>} [importOver] what the import over a slot in use showed
 * @property {{ name: string, bytes: number, fromSlot: number, toSlot: number, same: boolean }} [exported] the last
 *   export and import
 * @property {number} [leftRooms] slices: rooms left during a fight
 * @property {number} [deaths] slices: falls
 * @property {Record<string, Record<string, PageValue>>} [boss] slices: what each boss fight showed
 * @property {Record<string, { glim: number, seconds: number, hurts: number }>} [ring] slices: each Ember Ring tier
 * @property {string[]} [botWonWrong] slices: fights the bot won another way than intended
 * @property {number} [tempers] slices: tempers done
 * @property {number} [botStalls] slices: stalls of the bot
 * @property {string[]} [stalls] slices: stalls of the game
 * @property {Record<string, PageValue>} [ending] slices: what the ending showed
 * @property {Record<string, PageValue>} [endChecks] slices: the checks at the end of the run
 * @property {() => Promise<void>} inject puts the page half into the page
 * @property {() => Promise<Numbers>} numbers the numbers of the run now (the page half)
 * @property {(name: string) => Promise<void>} shot a screenshot, when the bot was given a folder
 * @property {() => Promise<RoomInfo | null>} sync tells the page half the room the hero is in
 * @property {() => Promise<boolean>} menu deals with a menu the game opened by itself; false when none was open
 * @property {(what?: string) => Promise<string>} settle watches what plays until the hero has the controls
 * @property {(name: string) => Promise<PageState>} newGame starts a game through the real screens
 * @property {(tileX: number, tileY: number) => Promise<boolean>} reach gets the hero to a tile
 * @property {(to: string) => Promise<PageState>} go walks to the next room
 * @property {(label: string, options?: { waves?: boolean, max?: number, calm?: number, keep?: number, ring?: boolean })
 *   => Promise<FightTotal>} fight plays a fight room until nothing is left: waves false leaves the wave trigger alone;
 *   max, calm and keep are step counts for the page half's fight routine; ring is an Ember Ring tier
 * @property {(label: string) => Promise<void>} saveWatch notes whether the game saved since the last call
 * @property {(options?: { at?: number[] }) => Promise<boolean>} solve replays a puzzle room's proof; at: the tile the
 *   proof starts on, the hero's tile when left out
 * @property {(x: number, y: number, type?: string) => Promise<boolean>} use uses the object on a tile
 * @property {(npcId: string, keepMenu?: boolean) => Promise<string | null>} talk talks to a villager; the dialogue id
 * @property {(types?: string[]) => Promise<number>} harvest breaks every node and pot a shot reaches
 * @property {() => Promise<string[]>} loot takes what can be reached on foot now
 * @property {(attribute: string) => Promise<number>} spend spends the attribute points
 * @property {(label: string) => Promise<{ numbers: Numbers, sum: GameSummary | null }>} save saves through the pause menu
 * @property {(label: string,
 *   options?: { soft?: boolean }) => Promise<{ before: Numbers, after: Numbers, sum: GameSummary | null }>} reloadAndCompare
 *   reloads, loads the slot and compares
 * @property {(label: string) => Promise<Bot['exported']>} exportImport exports the slot and imports it again
 * @property {(label: string) => Promise<Gate>} gate prints the numbers at a region gate
 * @property {Evaluator} evaluate the page's debug-API evaluator
 * @property {<T = unknown>(method: string, ...args: unknown[]) => Promise<T>} pageBotCall calls a method of the page
 *   half
 * @property {() => Promise<UiSnapshot>} ui the UI snapshot
 * @property {() => Promise<PageState>} state the debug API's state
 * @property {() => Promise<PlayState>} play the debug API's state with a game in play in a room; a failed test,
 *   "no game in play", when there is none (inPlay)
 * @property {(id: string, value?: string | number | boolean) => Promise<void>} act activates a widget and steps
 * @property {() => Promise<string[]>} errors the errors the game logged
 * @property {(where: string) => Promise<void>} noErrors fails when the game logged an error
 * @property {(line: string) => void} log writes a log line
 * @property {(id: string) => Promise<RoomInfo>} roomInfo a room as the bot plans on it
 */

/** @type {Map<string, RoomInfo>} */
const roomCache = new Map();
/**
 * A room as the bot plans on it, read once.
 * @param {string} id the room
 * @returns {Promise<RoomInfo>} the room
 */
async function roomInfo(id) {
  const known = roomCache.get(id);
  if (known) return known;
  const definition = (await import(pathToFileURL(path.join(ROOT, 'src/world/rooms', id + '.js')).href)).default;
  const parsed = parseRoom(definition);
  let walk = '',
    shot = '';
  for (let i = 0; i < parsed.width * parsed.height; i++) {
    walk += TILE_WALK[parsed.tiles[i]] ? '1' : '0';
    shot += TILE_SHOT[parsed.tiles[i]] ? '1' : '0';
  }
  const info = {
    id,
    definition,
    w: parsed.width,
    h: parsed.height,
    walk,
    shot,
    objects: parsed.objects,
    tiles: parsed.tiles,
  };
  roomCache.set(id, info);
  return info;
}

/**
 * The first blink on a planned route. The route is read back from its goal: each reached tile's key leads to the step
 * it was reached from, and the start's to null.
 * @param {Map<string, { x: number, y: number, blink: string | null } | null>} from each reached tile's step
 * @param {string} goal the goal tile's key, `x,y`
 * @returns {{ x: number, y: number, blink: string } | undefined} the step that blinks first, or none on a floor route
 */
function firstBlink(from, goal) {
  /** @type {{ x: number, y: number, blink: string } | undefined} */
  let first;
  for (let step = from.get(goal); step; step = from.get(step.x + ',' + step.y)) {
    if (step.blink) first = { x: step.x, y: step.y, blink: step.blink };
  }
  return first;
}

/**
 * Makes the playthrough bot for one hero on a debug page. The bot drives the real screens and the virtual controls
 * of the debug API; its methods (newGame, go, fight, solve, talk, save, ...) are the steps the slices are written in.
 * It puts its page half (inpage.js) into the page before it returns, and again after each reload it makes.
 * @param {import('playwright').Page} page the page with the debug build
 * @param {Evaluator} evaluate the page's debug-API evaluator
 * @param {{ heroClass?: string, log?: (line: string) => void, shots?: string }} [botOptions] the class (default
 *   emberwright), where log lines go (default the console), and a folder for screenshots (none without it)
 * @returns {Promise<Bot>} the bot; its fields record what it did (`eased`, `rooms`, `fights`, `saves`, ...)
 */
export async function makeBot(page, evaluate, botOptions = {}) {
  const classId = botOptions.heroClass || 'emberwright';
  const log = botOptions.log || ((line) => console.log('  play[' + classId + ']: ' + line));
  // The records first; every method is added below, before bot is returned.
  /** @type {Pick<Bot, 'heroClass' | 'eased' | 'gates' | 'faults' | 'rooms' | 'solved' | 'fights' | 'saves' | 't0' | 'room'>} */
  const records = {
    heroClass: classId,
    eased: [],
    gates: [],
    faults: [],
    rooms: [],
    solved: [],
    fights: [],
    saves: [],
    t0: Date.now(),
    room: null,
  };
  const bot = /** @type {Bot} */ (records);
  const call = pageCaller(evaluate);
  const game = gameCaller(evaluate);
  const objects = groupCaller(evaluate, 'wo');
  // A method of the page half: inPage('walkTo', x, y, steps) runs window.__IB.walkTo(x, y, steps) in the page. The
  // arguments travel as JSON, so pass null, never undefined.
  /** @type {<T = unknown>(method: string, ...args: unknown[]) => Promise<T>} */
  const inPage = (method, ...args) =>
    call(
      (LF, methodName, methodArgs) => {
        const pageBot = /** @type {Window & { __IB?: Record<string, (...args: unknown[]) => unknown> }} */ (window)
          .__IB;
        if (!pageBot) throw new TypeError('the page half is not in the page (bot.inject)');
        return pageBot[methodName](...methodArgs);
      },
      method,
      args,
    );
  const json = JSON.stringify;
  /** @type {() => Promise<UiSnapshot>} */
  const ui = () => read(evaluate, 'LF.state().ui');
  /** @type {() => Promise<PageState>} */
  const state = () => read(evaluate, 'LF.state()');
  /** @type {(id: string, value?: string | number | boolean) => Promise<void>} */
  const act = async (id, value) => {
    assert.equal(
      await game((LF, widgetId, widgetArgument) => LF.ui.activate(widgetId, widgetArgument), id, value),
      true,
      'activate ' + id + ' (open: ' + json((await ui()).open) + ')',
    );
    await evaluate('LF.step(3)');
  };
  // A real click on a widget, by its place on the canvas.
  const click = async (/** @type {string} */ id) => {
    const widget = (await ui()).widgets.find((item) => item.id === id);
    assert.ok(widget, 'widget ' + id + ' is there');
    const [x, y] = await page.evaluate(
      ([viewX, viewY]) => {
        const rect = /** @type {HTMLElement} */ (document.getElementById('game')).getBoundingClientRect(); // the game page has it
        return [rect.left + (viewX * rect.width) / 960, rect.top + (viewY * rect.height) / 540];
      },
      [widget.x + widget.w / 2, widget.y + widget.h / 2],
    );
    await page.mouse.move(x, y);
    await evaluate('LF.step(2)');
    await page.mouse.down();
    await evaluate('LF.step(1)');
    await page.mouse.up();
    await evaluate('LF.step(2)');
  };
  const errors = () => loggedErrors(evaluate);
  const noErrors = async (/** @type {string} */ where) => {
    const errorList = await errors();
    assert.deepEqual(errorList, [], 'errors ' + where);
  };

  bot.inject = async () => {
    await page.evaluate(INPAGE);
    await evaluate('LF.manual(true)');
  };
  bot.numbers = () => inPage('numbers');
  bot.shot = async (name) => {
    if (!botOptions.shots) return;
    fs.mkdirSync(botOptions.shots, { recursive: true });
    await evaluate('LF.step(0, true)');
    await page.locator('#game').screenshot({ path: path.join(botOptions.shots, classId + '-' + name + '.png') });
  };

  // The room the hero is in, told to the page half.
  bot.sync = async () => {
    /** @type {string | null} */
    const id = await read(evaluate, 'LF.state().room ? LF.state().room.id : null');
    if (!id) return null;
    const info = await roomInfo(id);
    const exits = [];
    for (const object of info.objects) {
      if (object.type === 'exit' && object.x !== undefined && object.y !== undefined) {
        for (let y = object.y - 1; y < object.y + (object.h || 1) + 1; y++) {
          for (let x = object.x - 1; x < object.x + (object.w || 1) + 1; x++) exits.push([x, y]);
        }
      }
    }
    await inPage('setRoom', { id, w: info.w, h: info.h, walk: info.walk, shot: info.shot, exits });
    if (bot.room !== id) {
      bot.room = id;
      if (!bot.rooms.includes(id)) bot.rooms.push(id);
    }
    return info;
  };
  // A menu the game opened by itself while the bot played (the talent pick on a level-up): deal with it.
  bot.menu = async () => {
    const uiState = await ui();
    if (uiState.top === 'talent') {
      await act('t0');
      bot.talents = (bot.talents || 0) + 1;
      log(
        'talent picked at level ' +
          (await evaluate('LF.state().hero.level')) +
          ': ' +
          json(await evaluate('LF.extensions.ui.hero().talents')),
      );
      return true;
    }
    if (uiState.top === 'waystone') {
      await act('stay');
      return true;
    }
    if (uiState.top === 'board' || uiState.top === 'smith' || uiState.top === 'ring') {
      await act('back');
      return true;
    }
    if (uiState.top === 'journal' || uiState.top === 'pause' || uiState.top === 'hint' || uiState.top === 'saveinfo') {
      await game((LF, top) => {
        LF.ui.close(top);
        return LF.step(3);
      }, uiState.top);
      return true;
    }
    return false;
  };
  // Watch whatever plays (cutscene, dialogue) until the hero has the controls again.
  bot.settle = async (what) => {
    for (let i = 0; i < 12; i++) {
      const settled = await inPage('settle', 7200);
      if (settled === 'playing') return settled;
      if (settled === 'menu') {
        if (await bot.menu()) continue;
      }
      if (settled === 'scene:credits' || settled === 'scene:title') return settled;
      assert.fail(
        (what || 'settle') +
          ': ' +
          settled +
          ' (cutscene ' +
          (await evaluate('LF.state().cutscene')) +
          ', ui ' +
          json((await ui()).open) +
          ')',
      );
    }
    // assert.fail, written as a throw so that the function visibly ends here
    throw new assert.AssertionError({ message: (what || 'settle') + ': menus kept opening', operator: 'fail' });
  };

  // ---- title -> New Game -> character creation -> play (the real screens; a real Enter; the name typed)
  bot.newGame = async (name) => {
    await evaluate('LF.step(2, true)');
    let uiState = await ui();
    assert.ok(uiState.open.includes('title'), 'the title is up: ' + json(uiState.open));
    if (uiState.focused !== 'new') await evaluate('(LF.ui.activate("new"), LF.step(4, true))');
    else {
      await page.keyboard.down('Enter');
      await evaluate('LF.step(2)');
      await page.keyboard.up('Enter');
      await evaluate('LF.step(4, true)');
    }
    uiState = await ui();
    if (uiState.top !== 'create' && uiState.widgets.some((widget) => widget.id === 'g_yes')) await act('g_yes');
    assert.equal((await ui()).top, 'create', 'New Game opens character creation');
    await click('name');
    assert.equal((await ui()).editing, 'name', 'the name field takes typing');
    for (let i = 0; i < 16; i++) {
      await page.keyboard.press('Backspace');
      await evaluate('LF.step(1)');
    }
    await page.keyboard.type(name);
    await evaluate('LF.step(2)');
    await page.keyboard.press('Enter');
    await evaluate('LF.step(2)');
    await act('class', CLASSES.indexOf(classId));
    const widgets = (await ui()).widgets;
    for (const [attribute, points] of Object.entries(POINTS[classId])) {
      const current = need(
        widgets.find((widget) => widget.id === 'attr_' + attribute),
        'the ' + attribute + ' widget',
      );
      await act('attr_' + attribute, /** @type {number} */ (current.value) + points);
    }
    await bot.shot('01-create');
    uiState = await ui();
    if (uiState.widgets.some((widget) => widget.id === 'g_yes')) await act('g_yes');
    await act('begin');
    uiState = await ui();
    if (uiState.widgets.some((widget) => widget.id === 'g_yes')) await act('g_yes'); // slot 1 holds a game: replace it
    await evaluate('LF.step(10, true)');
    await bot.settle('after Begin');
    const begun = await state();
    assert.deepEqual([begun.scene, begun.mode], ['play', 'playing'], 'play began');
    const room = inPlay(begun).room;
    /** @type {UiHero} */
    const hero = await read(evaluate, 'LF.extensions.ui.hero()');
    assert.deepEqual([hero.name, hero.heroClass], [name, classId], 'the hero is the one made: ' + json(hero));
    await bot.sync();
    log(
      'new game: ' +
        name +
        ', ' +
        classId +
        ', in ' +
        room.id +
        '; watched ' +
        json(await evaluate('window.__IB.seen.cutscenes')),
    );
    return begun;
  };

  // ---- getting to a tile: on foot where there is a floor, and with the Windstep blink over a gap of up to three tiles
  // (pit, water or lava) where there is none. The route is planned here on the room file's tiles and the objects that
  // stand in the way now; each blink is made with the real dash key (bot.act), and the plan is made again after it.
  bot.reach = async (tileX, tileY) => {
    /** @type {Array<[string, number, number]>} the direction's letter and its step */
    const DIRS = [
      ['e', 1, 0],
      ['w', -1, 0],
      ['s', 0, 1],
      ['n', 0, -1],
    ];
    for (let attempt = 0; attempt < 10; attempt++) {
      const seen = await state();
      if (seen.mode !== 'playing') return false;
      const playing = inPlay(seen);
      if (playing.hero.tx === tileX && playing.hero.ty === tileY) return true;
      if (await inPage('walkTo', tileX, tileY, 3000)) return true;
      const afterWalk = inPlay(await state());
      if (afterWalk.room.id !== bot.room || !afterWalk.relics.windstep) return false;
      const info = await roomInfo(need(bot.room, 'the synced room')),
        /** @type {string} */
        grid = await inPage('grid'),
        width = info.w,
        height = info.h;
      /** @type {(x: number, y: number) => boolean} */
      const free = (x, y) => x >= 0 && y >= 0 && x < width && y < height && grid[y * width + x] === '1';
      /** @type {(x: number, y: number) => boolean} */
      const gap = (x, y) => x >= 0 && y >= 0 && x < width && y < height && TILE_GAP[info.tiles[y * width + x]];
      const from = new Map(),
        start = afterWalk.hero.tx + ',' + afterWalk.hero.ty,
        queue = /** @type {number[][]} */ ([[afterWalk.hero.tx, afterWalk.hero.ty]]);
      from.set(start, null);
      let found = false;
      while (queue.length && !found) {
        const [x, y] = /** @type {number[]} */ (queue.shift()); // the loop runs while q has entries
        for (const [dir, dx, dy] of DIRS) {
          const nextX = x + dx,
            nextY = y + dy;
          /** @type {number[] | null} */
          let to = null;
          /** @type {string | null} */
          let blink = null;
          if (free(nextX, nextY)) to = [nextX, nextY];
          else if (gap(nextX, nextY)) {
            let span = 1;
            while (span < 3 && gap(x + dx * (span + 1), y + dy * (span + 1))) span++;
            const landX = x + dx * (span + 1),
              landY = y + dy * (span + 1);
            if (free(landX, landY)) {
              to = [landX, landY];
              blink = dir;
            }
          }
          if (!to) continue;
          const key = to[0] + ',' + to[1];
          if (from.has(key)) continue;
          from.set(key, { x, y, blink });
          if (to[0] === tileX && to[1] === tileY) {
            found = true;
            break;
          }
          queue.push(to);
        }
      }
      if (!found) return false;
      // the first blink on the way
      const blinkStep = firstBlink(from, tileX + ',' + tileY);
      if (!blinkStep) return false; // a floor route the game's own path finder did not take
      if (!(await inPage('walkTo', blinkStep.x, blinkStep.y, 3000))) return false;
      const moved = await game((LF, action) => LF.bot.act(action), { type: 'blink', dir: blinkStep.blink });
      bot.blinks = (bot.blinks || 0) + 1;
      if (!moved) {
        log(
          'a blink ' +
            blinkStep.blink +
            ' from ' +
            blinkStep.x +
            ',' +
            blinkStep.y +
            ' in ' +
            bot.room +
            ' did not move the hero',
        );
        return false;
      }
    }
    return false;
  };

  // ---- moving between rooms: through the exit, on foot
  bot.go = async (to) => {
    const info = need(await bot.sync(), 'the room the hero is in');
    const exit = placed(
      info.objects.find((object) => object.type === 'exit' && object.to === to),
      'the exit of ' + info.id + ' to ' + to,
    );
    const exitWidth = exit.w || 1,
      exitHeight = exit.h || 1;
    let tileX = exit.x,
      tileY = exit.y,
      dx = 0,
      dy = 0;
    if (exit.x === 0) {
      tileX = 1;
      dx = -1;
    } else if (exit.x + exitWidth >= info.w) {
      tileX = info.w - 2;
      dx = 1;
    } else if (exit.y === 0) {
      tileY = 1;
      dy = -1;
    } else {
      tileY = info.h - 2;
      dy = 1;
    }
    await bot.reach(tileX, tileY);
    let result = await inPage('leave', tileX, tileY, dx, dy, to);
    if (result !== 'ok' && (exitWidth > 1 || exitHeight > 1)) {
      result = await inPage('leave', tileX + (exitWidth > 1 ? 1 : 0), tileY + (exitHeight > 1 ? 1 : 0), dx, dy, to);
    }
    assert.equal(result, 'ok', 'leave ' + info.id + ' for ' + to);
    await bot.settle('arriving in ' + to);
    const arrived = inPlay(await state());
    assert.equal(arrived.room.id, to, 'arrived in ' + to);
    await bot.sync();
    await noErrors('on arriving in ' + to);
    await bot.saveWatch('enter ' + to);
    return arrived;
  };

  // ---- a fight room: play it until nothing is left. Returns the page's record. A fall is not hidden: it is counted.
  bot.fight = async (label, options = {}) => {
    const info = need(await bot.sync(), 'the room the hero is in');
    const waves = info.objects.find((object) => object.type === 'waves');
    if (waves && options.waves !== false) {
      const [zoneX, zoneY, zoneWidth, zoneHeight] = need(waves.trigger, 'the zone of the waves in ' + info.id);
      const cx = zoneX + Math.floor(zoneWidth / 2),
        cy = zoneY + Math.floor(zoneHeight / 2);
      let ok = false;
      for (const [x, y] of [
        [cx, cy],
        [cx - 1, cy],
        [cx + 1, cy],
        [cx, cy - 1],
        [cx, cy + 1],
        [zoneX, zoneY],
        [zoneX + zoneWidth - 1, zoneY + zoneHeight - 1],
      ]) {
        if (await inPage('walkTo', x, y, 2400)) {
          ok = true;
          break;
        }
        if (inPlay(await state()).enemies.length) {
          ok = true;
          break;
        }
      }
      assert.ok(ok, label + ': the wave trigger can be reached');
      await evaluate('LF.step(30)');
    }
    /** @type {FightTotal} */
    const total = { won: false, dead: false, steps: 0, kills: 0, hurts: 0, drops: [] };
    for (let i = 0; i < 12; i++) {
      /** @type {FightTotal} */
      const fight = await inPage('fight', options.max || 60 * 240, {
        calm: options.calm || 90,
        keep: options.keep || 170,
        ring: !!options.ring,
      });
      total.steps += fight.steps;
      total.kills += fight.kills;
      total.hurts += fight.hurts;
      total.drops.push(...fight.drops);
      total.why = fight.why;
      total.hp = fight.hp;
      if (fight.won) {
        total.won = true;
        break;
      }
      if (fight.why === 'menu' && (await bot.menu())) continue;
      total.dead = fight.dead;
      total.left = !!fight.left;
      break;
    }
    const after = await state();
    bot.fights.push({
      room: info.id,
      label,
      won: total.won,
      dead: total.dead,
      seconds: Math.round(total.steps / 60),
      kills: total.kills,
      hurts: total.hurts,
      hp: Math.round(total.hp || 0) + '/' + (after.hero ? after.hero.maxHp : '?'),
    });
    log('fight ' + label + ': ' + json(bot.fights[bot.fights.length - 1]) + (total.won ? '' : ' why: ' + total.why));
    await bot.saveWatch('fight ' + label);
    if (total.won && total.drops.length) await inPage('sweepDrops', total.drops.slice(-24));
    return total;
  };

  // ---- which steps of the run the game saved in, and which quests ended in them (does the game save after an upgrade
  // at the smith, after a quest reward?). Called at the end of a step; compares with the last call.
  /** @type {number | null} */
  let lastSave = null;
  /** @type {string[] | null} */
  let lastDone = null;
  bot.saveLog = [];
  bot.saveWatch = async (label) => {
    /** @type {Promise<{ at: number, kind: string, done: string[] } | null>} */
    const asked = gameCaller(
      evaluate,
      'ui',
    )((LF) => {
      const pageState = LF.state();
      if (pageState.scene !== 'play' || !pageState.hero) return null;
      const uiHero = LF.extensions.ui.hero();
      if (!uiHero) return null;
      const summary = LF.save.summaries()[uiHero.slot];
      const quests = pageState.quests || {};
      const doneQuests = Object.keys(quests).filter((id) => quests[id].state === 'done');
      return { at: summary ? summary.savedAt : 0, kind: summary ? summary.kind : '', done: doneQuests };
    });
    const savedMeta = await asked.catch(() => null);
    if (!savedMeta) return;
    const previous = lastDone;
    const newly = previous ? savedMeta.done.filter((id) => !previous.includes(id)) : [];
    const saved = lastSave !== null && savedMeta.at !== lastSave;
    if (saved || newly.length) bot.saveLog.push({ label, saved, kind: saved ? savedMeta.kind : null, done: newly });
    lastSave = savedMeta.at;
    lastDone = savedMeta.done;
  };

  // ---- a puzzle room: the stored proof for this entry and these relics, replayed with real controls
  bot.solve = async (options = {}) => {
    const info = need(await bot.sync(), 'the room the hero is in');
    const playing = inPlay(await state());
    if (playing.room.solved) {
      log('puzzle ' + info.id + ': already solved');
      return true;
    }
    /** @type {import('../../../tools/solve.mjs').RoomProofs} */
    const stored = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/solutions', info.id + '.json'), 'utf8'));
    const held = Object.entries(playing.relics)
      .filter(([, has]) => has)
      .map(([id]) => id)
      .sort();
    const here = options.at || [playing.hero.tx, playing.hero.ty];
    const fits = stored.proofs.filter(
      (proof) =>
        proof.at[0] === here[0] && proof.at[1] === here[1] && proof.flags.every((flag) => playing.flags.includes(flag)),
    );
    assert.ok(
      fits.length,
      'puzzle ' +
        info.id +
        ': a proof starts at ' +
        here +
        ' (proofs start at ' +
        [...new Set(stored.proofs.map((proof) => proof.at.join(',')))].join(' / ') +
        ')',
    );
    const score = (/** @type {import('../../../tools/solve.mjs').Proof} */ proof) =>
      (json(proof.relics.slice().sort()) === json(held)
        ? 100
        : proof.relics.every((relic) => held.includes(relic))
          ? 50 + proof.relics.length
          : -1) + proof.flags.length;
    fits.sort((left, right) => score(right) - score(left));
    const proof = fits[0];
    assert.ok(score(proof) >= 0, 'puzzle ' + info.id + ': a proof for relics [' + held + ']');
    if (playing.hero.tx !== proof.at[0] || playing.hero.ty !== proof.at[1]) {
      assert.ok(
        await inPage('walkTo', proof.at[0], proof.at[1], 2400),
        'puzzle ' + info.id + ': back to the start tile',
      );
    }
    const acts = decode(proof.actions);
    const errorsBefore = (await errors()).length;
    /** @type {{ solved: boolean, idle: unknown[] }} */
    const solveResult = await inPage('solve', acts);
    const solved = solveResult.solved;
    if (solveResult.idle.length) log('puzzle ' + info.id + ': actions that did nothing: ' + json(solveResult.idle));
    const solveErrors = (await errors()).slice(errorsBefore);
    bot.solved.push({
      room: info.id,
      from: proof.spawn,
      relics: proof.relics,
      actions: acts.length,
      solved,
      errors: solveErrors.length,
    });
    log(
      'puzzle ' +
        info.id +
        ' from ' +
        proof.spawn +
        ' [' +
        proof.relics +
        '] ' +
        acts.length +
        ' actions: ' +
        (solved ? 'solved' : 'NOT solved') +
        (solveErrors.length ? ' ' + json(solveErrors) : ''),
    );
    assert.equal(
      solved,
      true,
      'puzzle ' + info.id + ' ends solved by its action list' + (solveErrors.length ? ' ' + json(solveErrors) : ''),
    );
    await bot.settle('after the puzzle in ' + info.id);
    await bot.saveWatch('puzzle ' + info.id);
    return true;
  };

  // ---- things in the room
  bot.use = async (x, y, type) => {
    /** @type {boolean} */
    const ok = await inPage('use', x, y, type || null);
    return ok;
  };
  // Talk to a villager and hear them out. A choice takes its first answer (which may open a screen: it is closed again).
  bot.talk = async (npcId, keepMenu) => {
    const info = need(await bot.sync(), 'the room the hero is in');
    const object = placed(
      info.objects.find((entry) => entry.type === 'npc' && entry.id === npcId),
      npcId + ' in ' + info.id,
    );
    await bot.saveWatch('before a talk');
    assert.ok(await bot.use(object.x, object.y, 'npc'), 'talk to ' + npcId + ': the prompt is offered');
    /** @type {PageState['dialogue']} */
    const dialogue = await read(evaluate, 'LF.state().dialogue');
    assert.ok(dialogue && dialogue.active, npcId + ' speaks');
    const said = dialogue.id;
    const result = await inPage('settle', 3600);
    if (result === 'menu' && !keepMenu) await bot.menu();
    else if (result !== 'playing' && result !== 'menu') assert.fail('talk to ' + npcId + ': ' + result);
    await evaluate('LF.step(20)');
    await bot.saveWatch('talk ' + npcId + ' (' + said + ')');
    log('talked to ' + npcId + ' (' + said + ')');
    return said;
  };
  // Break every node and pot that a shot can reach; walk over what falls. -> how many broke
  bot.harvest = async (types = ['node', 'pot']) => {
    await bot.sync();
    let broken = 0,
      tried = 0;
    for (const type of types) {
      /** @type {PageObject[]} */
      const found = await objects((LF, typeName) => LF.extensions.wo.objects(typeName), type);
      for (const object of found) {
        if (object.state === 'broken') continue;
        tried++;
        if (await inPage('breakAt', object.tileX, object.tileY, type)) broken++;
        if ((await evaluate('LF.play.mode()')) !== 'playing') await bot.settle('harvest');
      }
    }
    if (tried) log('broke ' + broken + ' of ' + tried + ' nodes and pots in ' + bot.room);
    return broken;
  };
  // Chests, tablets, moths and signs that can be reached on foot now.
  bot.loot = async () => {
    const info = need(await bot.sync(), 'the room the hero is in');
    const got = [];
    for (const object of info.objects) {
      if ((object.type === 'chest' || object.type === 'tablet') && object.x !== undefined && object.y !== undefined) {
        /** @type {PageObject[]} */
        const roomObjects = await objects((LF, type) => LF.extensions.wo.objects(type), object.type);
        const pageObject = roomObjects.find(
          (candidate) => candidate.tileX === object.x && candidate.tileY === object.y,
        );
        if (pageObject && pageObject.state === 'open') continue;
        if (await bot.use(object.x, object.y, object.type)) {
          got.push(object.type + '@' + object.x + ',' + object.y);
          await evaluate('LF.step(30)');
          await bot.settle('after ' + object.type + ' in ' + info.id);
        }
      } else if (object.type === 'moth') {
        /** @type {PageObject[]} */
        const moths = await read(evaluate, 'LF.extensions.wo.objects("moth")');
        const pageObject = moths.find((candidate) => candidate.tileX === object.x && candidate.tileY === object.y);
        if (pageObject && !pageObject.hidden && (await inPage('walkTo', object.x, object.y, 1800))) {
          got.push('moth ' + object.id);
          await evaluate('LF.step(20)');
        }
      }
    }
    if (got.length) log('in ' + info.id + ': ' + got.join(', '));
    return got;
  };

  // ---- the journal: spend attribute points, pick a waiting talent
  bot.spend = async (attribute) => {
    /** @type {number} */
    const before = await read(evaluate, 'LF.state().hero.points');
    if (!(before > 0) && !(await evaluate('!!LF.extensions.ui.hero() && false'))) {
      /* nothing to spend */
    }
    await evaluate('(LF.input.press("journal", 1), LF.step(4))');
    let uiState = await ui();
    if (uiState.top !== 'journal') {
      log('journal did not open (top ' + uiState.top + ')');
      return 0;
    }
    const tabs = uiState.widgets.find((widget) => widget.id === 'tabs');
    if (tabs && tabs.index !== 0) await act('tabs', 0);
    let spent = 0;
    for (let i = 0; i < before; i++) {
      uiState = await ui();
      const button = uiState.widgets.find((widget) => widget.id === 'add_' + attribute && !widget.disabled);
      if (!button) break;
      await act('add_' + attribute);
      spent++;
    }
    uiState = await ui();
    if (uiState.widgets.some((widget) => widget.id === 'talent')) {
      await act('talent');
      if ((await ui()).top === 'talent') await bot.menu();
    }
    await evaluate('(LF.ui.close("journal"), LF.step(4))');
    if ((await ui()).top === 'journal') await evaluate('(LF.input.press("journal", 1), LF.step(4))');
    /** @type {number} */
    const after = await read(evaluate, 'LF.state().hero.points');
    if (spent) log('spent ' + spent + ' point(s) on ' + attribute + ' (' + before + ' -> ' + after + ')');
    return spent;
  };

  // ---- saving through the pause menu; the numbers at that moment
  bot.save = async (label) => {
    await evaluate('(LF.input.press("pause", 1), LF.step(4))');
    assert.equal((await ui()).top, 'pause', label + ': the pause menu opens');
    const saveButton = (await ui()).widgets.find((widget) => widget.id === 'save');
    assert.ok(saveButton && !saveButton.disabled, label + ': Save is offered');
    await act('save');
    assert.equal(await evaluate('LF.save.health()'), 'ok', label + ': save health');
    await act('resume');
    await evaluate('LF.step(4)');
    /** @type {(GameSummary | null)[]} */
    const sums = await read(evaluate, 'LF.save.summaries()');
    /** @type {number} */
    const heroSlot = await read(evaluate, 'LF.extensions.ui.hero().slot');
    const sum = sums[heroSlot];
    const numbers = await bot.numbers();
    bot.saves.push({ label, room: numbers.room, level: numbers.level, playTime: sum ? sum.playTime : null });
    return { numbers, sum };
  };
  // Reload the page, load the slot through the title's Load screen, and compare with what was saved.
  bot.reloadAndCompare = async (label, options = {}) => {
    const { numbers: was, sum } = await bot.save(label);
    const slot = was.hero.slot;
    await page.reload();
    await page.waitForFunction(() => window.__LF && window.__LF.ready, null, { timeout: 15000 });
    await bot.inject();
    await evaluate('LF.step(2, true)');
    assert.equal(
      need(
        (await ui()).widgets.find((widget) => widget.id === 'continue'),
        'the Continue widget',
      ).disabled,
      false,
      label + ': Continue is offered after a reload',
    );
    await act('load');
    assert.equal((await ui()).top, 'slots', label + ': the slot picker');
    await act('slot' + slot);
    await act('a_load');
    await evaluate('LF.step(6, true)');
    await bot.settle(label + ': after the load');
    const now = await bot.numbers();
    /**
     * Fails the test when a field of the numbers changed with the load.
     * @param {keyof Numbers} key a field of the numbers
     * @returns {void}
     */
    const same = (key) => assert.deepEqual(now[key], was[key], label + ': ' + key + ' after the load');
    bot.loadPlaces = (bot.loadPlaces || []).concat({
      label,
      saved: was.room + ' ' + was.tile,
      loaded: now.room + ' ' + now.tile,
    });
    for (const field of /** @type {const} */ ([
      'room',
      'level',
      'xp',
      'points',
      'res',
      'gear',
      'relics',
      'kindlings',
      'flags',
      'quests',
      'ring',
      'maxHp',
    ])) {
      if (!(options.soft && field === 'room')) same(field);
    }
    if (now.room !== was.room) log(label + ': saved in ' + was.room + ', loaded in ' + now.room + ' at ' + now.tile);
    // talents are a set: a load gives the ids back sorted by name (ew_12a before ew_3a), a running game in pick order
    /**
     * The hero with the talents sorted, so a load and a running game compare.
     * @param {UiHero} hero the hero
     * @returns {UiHero} a copy with the talents sorted (the hero itself when it has none)
     */
    const set = (hero) =>
      hero && Array.isArray(hero.talents) ? Object.assign({}, hero, { talents: hero.talents.slice().sort() }) : hero;
    if (was.hero && now.hero && Array.isArray(was.hero.talents) && json(was.hero.talents) !== json(now.hero.talents)) {
      bot.talentOrder =
        'talent ids came back in another order after a load: ' +
        json(was.hero.talents) +
        ' saved, ' +
        json(now.hero.talents) +
        ' loaded';
    }
    assert.deepEqual(set(now.hero), set(was.hero), label + ': the hero after the load');
    await bot.sync();
    log(
      'save and load at ' +
        label +
        ': same room (' +
        now.room +
        '), level ' +
        now.level +
        ', xp ' +
        now.xp +
        ', purse, gear, relics, ' +
        now.flags.length +
        ' flags and ' +
        Object.keys(now.quests).length +
        ' quests equal; hero stands at ' +
        now.tile +
        ' (saved at ' +
        was.tile +
        ')',
    );
    return { before: was, after: now, sum };
  };
  // Export and import through the Platform files seam. The double stands where the browser's own file dialogs are:
  // the download the seam asks for is caught and read, and the file picker it opens is answered with that file. The
  // game's side (Save.exportSlot, Platform.files.saveText and pickText, the import question, the slot write) is real.
  // The imported game is then loaded from its new slot and compared with the game that was exported.
  bot.exportImport = async (label) => {
    const { numbers: atSave } = await bot.save(label);
    /** @type {(GameSummary | null)[]} */
    const before = await read(evaluate, 'LF.save.summaries()');
    await evaluate('(LF.input.press("pause", 1), LF.step(4))');
    assert.equal((await ui()).top, 'pause', label + ': the pause menu opens');
    const downloadWait = page.waitForEvent('download', { timeout: 8000 });
    await act('export');
    const download = await downloadWait;
    const file = await download.path();
    const text = fs.readFileSync(file, 'utf8');
    const name = download.suggestedFilename();
    assert.ok(
      /^lampfarer-slot[1-3](-[0-9]{8}-[0-9]{4})?\.wick\.json$/.test(name),
      label + ': the export file name: ' + name,
    );
    assert.doesNotThrow(() => JSON.parse(text), label + ': the export is JSON');
    // Play on for ten seconds and save again, so the slot is ahead of the file: an import over it must put it back.
    await act('resume');
    await evaluate('LF.step(600)');
    const { sum: later } = await bot.save(label + ', ten seconds on');
    const exportedAt = need(before[atSave.hero.slot], 'the summary of the slot in play').playTime;
    const laterSum = need(later, 'the summary after ten seconds on');
    assert.ok(
      laterSum.playTime > exportedAt + 5,
      label + ': the slot is ahead of the file (' + laterSum.playTime + ' against ' + exportedAt + ')',
    );
    await evaluate('(LF.input.press("pause", 1), LF.step(4))');
    await act('quit');
    await evaluate('LF.step(4, true)');
    if ((await ui()).top === 'confirm') {
      await act('yes');
      await evaluate('LF.step(4, true)');
    }
    assert.equal(await evaluate('LF.state().scene'), 'title', label + ': back at the title');
    await act('import');
    assert.equal((await ui()).top, 'slots', label + ': the slot picker for an import');
    const fileChooserWait = page.waitForEvent('filechooser', { timeout: 8000 });
    await act('a_import');
    await page.keyboard.press('Space');
    await evaluate('LF.step(2)');
    const chooser = await fileChooserWait;
    await chooser.setFiles(file);
    let asked = false;
    for (let i = 0; i < 80 && !asked; i++) {
      await page.waitForTimeout(30);
      await evaluate('LF.step(1)');
      asked = (await ui()).top === 'confirm';
    }
    assert.ok(asked, label + ': the import asks before it writes');
    await act('yes');
    await evaluate('LF.step(4)');
    /** @type {(GameSummary | null)[]} */
    const after = await read(evaluate, 'LF.save.summaries()');
    let slot = -1;
    for (let i = 0; i < after.length; i++) {
      const now = after[i],
        was = before[i];
      if (now && !(was && was.name) && now.name) slot = i;
    }
    assert.ok(
      slot >= 0,
      label + ': the import went to an empty slot: ' + json(after.map((summary) => summary && summary.name)),
    );
    // ---- the same file over the occupied slot: what the game asks, and what it does
    {
      const texts = async () =>
        (await ui()).widgets
          .filter((widget) => typeof widget.text === 'string' && widget.text)
          .map((widget) => widget.id + ': ' + widget.text);
      assert.equal(
        (await ui()).top,
        'slots',
        label + ': still at the slot picker for the second import (open: ' + json((await ui()).open) + ')',
      );
      await act('slot' + atSave.hero.slot);
      const secondChooserWait = page.waitForEvent('filechooser', { timeout: 8000 });
      await act('a_import');
      const guardIds = (await ui()).widgets.map((widget) => widget.id);
      const guardText = await texts();
      assert.ok(
        guardIds.includes('g_yes'),
        label + ': an import over a slot that holds a game asks first: ' + json(guardIds),
      );
      await act('g_yes');
      await page.keyboard.press('Space');
      await evaluate('LF.step(2)');
      const secondChooser = await secondChooserWait;
      await secondChooser.setFiles(file);
      let asked2 = false;
      for (let i = 0; i < 80 && !asked2; i++) {
        await page.waitForTimeout(30);
        await evaluate('LF.step(1)');
        asked2 = (await ui()).top === 'confirm';
      }
      assert.ok(asked2, label + ': the import over a slot asks a second time, with the file in hand');
      const confirmText = await texts();
      await act('yes');
      await evaluate('LF.step(4)');
      /** @type {(GameSummary | null)[]} */
      const sums3 = await read(evaluate, 'LF.save.summaries()');
      const slotSummary = sums3[atSave.hero.slot];
      const toasts = (await ui()).toasts;
      bot.importOver = {
        slot: atSave.hero.slot + 1,
        guard: guardText,
        confirm: confirmText,
        toasts,
        playTimeBefore: laterSum.playTime,
        playTimeAfter: slotSummary ? slotSummary.playTime : null,
        fileTime: exportedAt,
      };
      log(
        'import over slot ' +
          (atSave.hero.slot + 1) +
          ' (occupied): first question ' +
          json(guardText) +
          '; second question ' +
          json(confirmText) +
          '; toasts ' +
          json(toasts) +
          '; the slot play time went ' +
          laterSum.playTime.toFixed(1) +
          ' -> ' +
          (slotSummary ? slotSummary.playTime.toFixed(1) : 'none') +
          ' (the file: ' +
          exportedAt.toFixed(1) +
          ')',
      );
      assert.ok(
        slotSummary && Math.abs(slotSummary.playTime - exportedAt) < 0.01,
        label + ': the slot holds the game of the file after the import over it',
      );
    }
    if ((await ui()).top !== 'slots') {
      await evaluate('LF.step(4, true)');
      if ((await ui()).top === 'title') await act('load');
    }
    assert.equal(
      (await ui()).top,
      'slots',
      label + ': the slot picker after the import (open: ' + json((await ui()).open) + ')',
    );
    await act('slot' + slot);
    await act('a_load');
    await evaluate('LF.step(6, true)');
    await bot.settle(label + ': after loading the imported game');
    const afterLoad = await bot.numbers();
    // The room: play.js sets the load place on entering a room, and in an arena whose Warden lives that is the
    // approach, so a game saved in the arena after the fight loads at the approach room. Recorded, not failed.
    bot.loadPlace =
      'saved in ' + atSave.room + ' at ' + atSave.tile + ', loaded in ' + afterLoad.room + ' at ' + afterLoad.tile;
    log(label + ': ' + bot.loadPlace);
    bot.loadPlaces = (bot.loadPlaces || []).concat({
      label,
      saved: atSave.room + ' ' + atSave.tile,
      loaded: afterLoad.room + ' ' + afterLoad.tile,
    });
    for (const field of /** @type {const} */ ([
      'level',
      'xp',
      'points',
      'res',
      'gear',
      'relics',
      'kindlings',
      'flags',
      'quests',
      'ring',
      'maxHp',
    ])) {
      assert.deepEqual(afterLoad[field], atSave[field], label + ': ' + field + ' in the imported game');
    }
    /**
     * The hero without its slot and with its talents sorted, to compare across an import.
     * @param {UiHero} hero the hero
     * @returns {Partial<UiHero>} the copy
     */
    const strip = (hero) => {
      /** @type {Partial<UiHero>} */
      const copy = Object.assign({}, hero);
      delete copy.slot;
      if (Array.isArray(copy.talents)) copy.talents = copy.talents.slice().sort();
      return copy;
    };
    assert.deepEqual(strip(afterLoad.hero), strip(atSave.hero), label + ': the hero in the imported game');
    await bot.sync();
    bot.exported = { name, bytes: text.length, fromSlot: atSave.hero.slot + 1, toSlot: slot + 1, same: true };
    log(
      'export and import at ' +
        label +
        ': ' +
        name +
        ', ' +
        text.length +
        ' bytes, slot ' +
        (atSave.hero.slot + 1) +
        ' -> slot ' +
        (slot + 1) +
        '; the imported game loads with the same level, xp, purse, gear, relics, ' +
        afterLoad.flags.length +
        ' flags and ' +
        Object.keys(afterLoad.quests).length +
        ' quests',
    );
    return bot.exported;
  };
  // The numbers printed at each region gate, for the balance of the run.
  bot.gate = async (label) => {
    const numbers = await bot.numbers();
    /** @type {(GameSummary | null)[]} */
    const sums = await read(evaluate, 'LF.save.summaries()');
    const sum = sums[numbers.hero.slot];
    const gate = {
      gate: label,
      level: numbers.level,
      xp: numbers.xp,
      glim: numbers.res.glim,
      resin: numbers.res.resin,
      glass: numbers.res.glass,
      ore: numbers.res.ore,
      core: numbers.res.core,
      gear: numbers.gear,
      playTime: sum ? Math.round(sum.playTime) : null,
      wall: Math.round((Date.now() - bot.t0) / 1000),
    };
    bot.gates.push(gate);
    console.log(
      'GATE ' +
        classId +
        ' ' +
        label +
        ': level ' +
        gate.level +
        ' (xp ' +
        gate.xp +
        '), Glim ' +
        gate.glim +
        ', resin ' +
        gate.resin +
        ', glass ' +
        gate.glass +
        ', ore ' +
        gate.ore +
        ', cores ' +
        gate.core +
        ', gear ' +
        json(gate.gear) +
        ', play time ' +
        (gate.playTime === null
          ? 'not saved yet'
          : Math.floor(gate.playTime / 60) + ' min ' + (gate.playTime % 60) + ' s (at the last save)') +
        '; bot wall time ' +
        gate.wall +
        ' s',
    );
    return gate;
  };

  bot.evaluate = evaluate;
  bot.pageBotCall = inPage;
  bot.ui = ui;
  bot.state = state;
  bot.play = async () => inPlay(await state());
  bot.act = act;
  bot.errors = errors;
  bot.noErrors = noErrors;
  bot.log = log;
  bot.roomInfo = roomInfo;
  await bot.inject();
  return bot;
}
