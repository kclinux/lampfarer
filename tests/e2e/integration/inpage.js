// The playthrough bot's in-page half. Not a module: tests/e2e/integration/bot.mjs reads this file
// as text and evaluates it in the debug build's page, where it defines window.__IB. It uses only the debug API
// (window.__LF, ARCHITECTURE 3.23, and the __LF.extensions helpers of the content sets) and virtual input: it walks, aims, shoots,
// dashes and presses keys as a player would. It never changes game state directly.
// One call runs many steps in the page, so a fight is one round trip, not one per step.
(function () {
  'use strict';
  /** @typedef {import('../lib/scenario.mjs').PageState} PageState what LF.state() shows */
  /** @typedef {import('../lib/scenario.mjs').PlayState} PlayState what LF.state() shows with a game in play in a room */
  // The bot plays through the debug API, the game's commands on it (LF.bot) and the objects' helper group
  // (LF.extensions.wo).
  const found = window.__LF;
  if (!found) throw new Error('no debug interface on this page');
  const LF = found,
    TILE = 40;
  if (!LF.bot) throw new Error('the game commands are not in this build');
  if (!LF.extensions.wo) throw new Error('debug group wo is not in this build');
  const bot = LF.bot,
    worldObjects = LF.extensions.wo;
  const input = LF.input;
  /** @type {Record<string, number>} */
  const SOLID = {
    block: 1,
    gate: 1,
    door: 1,
    switch: 1,
    brazier: 1,
    bramble: 1,
    emitter: 1,
    mirror: 1,
    receptor: 1,
    chest: 1,
    npc: 1,
    torch: 1,
    tablet: 1,
    sign: 1,
    waystone: 1,
    pot: 1,
    node: 1,
  };
  /**
   * The room the bot plans on, as bot.mjs hands it over: its id and size, the walk and shot masks ('1' per tile that
   * lets the hero, or a shot, through), and the tiles of its exits and the tiles round them.
   * @typedef {{ id: string, w: number, h: number, walk: string, shot: string, exits: number[][] }} BotRoom
   */
  /**
   * What a fight added up to (see pageBot.fight).
   * @typedef {{ won: boolean, dead: boolean, steps: number, kills: number, hurts: number, drops: number[][],
   *   why: string, left?: boolean, hp?: number }} FightOut
   */
  /**
   * What the page half of the bot keeps: the room it plans on, what it has seen and chosen, its log, the hits taken.
   * @typedef {{ room: BotRoom | null,
   *   seen: { cutscenes: string[], dialogues: string[], choices: string[], skipped: string[] },
   *   chosen: Record<string, boolean>, log: string[], hurts: number }} PageBotState
   */
  /** @typedef {Parameters<import('../lib/scenario.mjs').GameApi['bot']['act']>[0]} BotAction one action of a stored proof, as the game's bot.act takes it */
  /**
   * The page half of the bot, window.__IB: its state, and the calls bot.mjs makes (each below).
   * @typedef {PageBotState & { setRoom: (room: BotRoom) => boolean,
   *   grid: () => string, reach: (tileX: number, tileY: number) => number[] | null, settle: (max?: number) => string,
   *   walkTo: (tileX: number, tileY: number, max?: number) => boolean,
   *   use: (tileX: number, tileY: number, type?: string) => boolean,
   *   leave: (tileX: number, tileY: number, dx: number, dy: number, to: string) => string,
   *   fight: (max: number, options?: { calm?: number, keep?: number, ring?: boolean }) => FightOut,
   *   solve: (actions: BotAction[]) => { solved: boolean, done: number, idle: number[] },
   *   breakAt: (tileX: number, tileY: number, type?: string) => boolean,
   *   shootFrom: (tileX: number, tileY: number, dx: number, dy: number, frames?: number) => boolean,
   *   sweepDrops: (drops: number[][]) => number, numbers: () => Record<string, unknown> }} InPageBot
   */
  // The calls are set below.
  const pageBot = /** @type {InPageBot} */ (
    /** @type {PageBotState} */ ({
      room: /** @type {BotRoom | null} */ (null),
      seen: { cutscenes: [], dialogues: [], choices: [], skipped: [] },
      chosen: {},
      log: [],
      hurts: 0,
    })
  );
  /** @type {(list: string[], value: string | null | undefined) => void} */
  function note(list, value) {
    if (value && list.indexOf(value) < 0) list.push(value);
  }
  /** @type {(pixel: number) => number} */
  function tileOf(pixel) {
    return Math.floor(pixel / TILE);
  }
  /**
   * Whether a state shows a game in play in a room: the test of isPlaying in tests/e2e/lib/scenario.mjs, written again
   * here because this script is evaluated as text and imports nothing. The game's view adds the hero together with
   * the rest of a game's fields, and pz together with the room, so these stand for all of them.
   * @param {PageState} state what LF.state() handed back
   * @returns {state is PlayState} true with a game in play in a room
   */
  function isPlaying(state) {
    return state.hero !== undefined && state.room !== undefined && state.room !== null && state.pz !== undefined;
  }
  /**
   * A state with a game in play in a room ({@link isPlaying}), for the calls that read the hero, the room or the
   * enemies; it fails with "no game in play" when there is none.
   * @param {PageState} state what LF.state() handed back
   * @returns {PlayState} the state
   * @throws {Error} when the state shows no game in play
   */
  function inPlay(state) {
    if (!isPlaying(state)) throw new Error('no game in play');
    return state;
  }

  // ---- the room's grid. room: { id, w, h, walk: '0110..', shot: '0110..' } (one char a tile), from the room file.
  // walk, shot and blocked are set by pageBot.setRoom, which bot.mjs calls before anything that reads them.
  let width = 0,
    height = 0,
    walk = /** @type {Uint8Array} */ (/** @type {unknown} */ (null)),
    shot = /** @type {Uint8Array} */ (/** @type {unknown} */ (null)),
    blocked = /** @type {Uint8Array} */ (/** @type {unknown} */ (null)),
    dynamicAt = -1;
  pageBot.setRoom = function (room) {
    pageBot.room = room;
    width = room.w;
    height = room.h;
    walk = new Uint8Array(width * height);
    shot = new Uint8Array(width * height);
    blocked = new Uint8Array(width * height);
    for (let i = 0; i < width * height; i++) {
      walk[i] = room.walk.charCodeAt(i) === 49 ? 1 : 0;
      shot[i] = room.shot.charCodeAt(i) === 49 ? 1 : 0;
    }
    dynamicAt = -1;
    return true;
  };
  // Objects that stand in the way now (blocks, shut gates, pots, signs...). Read again every 20 steps.
  /** @type {(frame: number, open?: boolean) => void} */
  function refresh(frame, open) {
    if (dynamicAt >= 0 && frame - dynamicAt < 20 && !open) return;
    dynamicAt = open ? -1 : frame;
    blocked.fill(0);
    // the tiles of an exit, and the tile before each: a step back in a fight must not be a step out of the room
    const exits = pageBot.room && pageBot.room.exits && !open ? pageBot.room.exits : [];
    for (let exitIndex = 0; exitIndex < exits.length; exitIndex++) {
      if (
        exits[exitIndex][0] >= 0 &&
        exits[exitIndex][1] >= 0 &&
        exits[exitIndex][0] < width &&
        exits[exitIndex][1] < height
      ) {
        blocked[exits[exitIndex][1] * width + exits[exitIndex][0]] = 1;
      }
    }
    const placedObjects = worldObjects.objects();
    for (let i = 0; i < placedObjects.length; i++) {
      const object = placedObjects[i];
      if (
        !SOLID[object.type] ||
        object.hidden ||
        object.state === 'broken' ||
        object.state === 'open' ||
        object.state === 'burnt' ||
        object.state === 'gone'
      ) {
        continue;
      }
      if (
        (object.type === 'gate' || object.type === 'door' || object.type === 'block' || object.type === 'bramble') &&
        !object.solid
      ) {
        continue;
      }
      if (object.tileX >= 0 && object.tileY >= 0 && object.tileX < width && object.tileY < height) {
        blocked[object.tileY * width + object.tileX] = 1;
      }
    }
  }
  /** @type {(tileX: number, tileY: number) => boolean} */
  function canWalk(tileX, tileY) {
    return (
      tileX >= 0 &&
      tileY >= 0 &&
      tileX < width &&
      tileY < height &&
      walk[tileY * width + tileX] === 1 &&
      blocked[tileY * width + tileX] === 0
    );
  }
  /** @type {(x: number, y: number) => boolean} */
  function canWalkPx(x, y) {
    return canWalk(tileOf(x), tileOf(y));
  }
  // A clear line for a shot from (x0,y0) to (x1,y1): no wall, pillar or standing object on the way (the end tile is free to be one).
  /** @type {(x0: number, y0: number, x1: number, y1: number) => boolean} */
  function sight(x0, y0, x1, y1) {
    const dx = x1 - x0,
      dy = y1 - y0,
      length = Math.sqrt(dx * dx + dy * dy),
      samples = Math.max(1, Math.ceil(length / 8));
    const endX = tileOf(x1),
      endY = tileOf(y1);
    for (let i = 1; i < samples; i++) {
      const tileX = tileOf(x0 + (dx * i) / samples),
        tileY = tileOf(y0 + (dy * i) / samples);
      if (tileX === endX && tileY === endY) break;
      if (tileX < 0 || tileY < 0 || tileX >= width || tileY >= height) return false;
      const tile = tileY * width + tileX;
      if (shot[tile] === 0 || blocked[tile] === 1) return false;
    }
    return true;
  }
  // Breadth-first over walkable tiles. -> the first step [tileX, tileY] towards the reachable tile nearest the goal,
  // or null.
  const queueX = new Int16Array(4096),
    queueY = new Int16Array(4096),
    from = new Int32Array(4096),
    mark = new Int32Array(4096);
  let stamp = 0;
  /** @type {(startX: number, startY: number, goalX: number, goalY: number) => number[] | null} */
  function nextStep(startX, startY, goalX, goalY) {
    if (!canWalk(startX, startY)) {
      // off the grid for a moment (a dash): head for the goal directly
      return [goalX, goalY];
    }
    stamp++;
    let head = 0,
      tail,
      best = 0,
      bestDistance = 1e9;
    queueX[0] = startX;
    queueY[0] = startY;
    from[0] = -1;
    mark[startY * width + startX] = stamp;
    tail = 1;
    while (head < tail) {
      const x = queueX[head],
        y = queueY[head];
      const distanceSquared = (x - goalX) * (x - goalX) + (y - goalY) * (y - goalY);
      if (distanceSquared < bestDistance) {
        bestDistance = distanceSquared;
        best = head;
        if (distanceSquared === 0) break;
      }
      for (let k = 0; k < 4; k++) {
        const nextX = x + (k === 0 ? 1 : k === 1 ? -1 : 0),
          nextY = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
        if (!canWalk(nextX, nextY) || mark[nextY * width + nextX] === stamp || tail >= 4096) continue;
        mark[nextY * width + nextX] = stamp;
        queueX[tail] = nextX;
        queueY[tail] = nextY;
        from[tail] = head;
        tail++;
      }
      head++;
    }
    let at = best;
    if (from[at] < 0) return null;
    while (from[from[at]] >= 0) at = from[at];
    return [queueX[at], queueY[at]];
  }
  // The tiles a hero can stand on now, one char a tile ('1' free), exits included: for the Node half's route planning.
  pageBot.grid = function () {
    refresh(0, true);
    let out = '';
    for (let i = 0; i < width * height; i++) out += walk[i] === 1 && blocked[i] === 0 ? '1' : '0';
    dynamicAt = -1;
    return out;
  };
  pageBot.reach = function (tileX, tileY) {
    const state = inPlay(LF.state());
    refresh(state.frame);
    dynamicAt = -1;
    const step = nextStep(state.hero.tx, state.hero.ty, tileX, tileY);
    return step;
  };

  // ---- cutscenes and dialogue: watched, not skipped. A line is confirmed as a player would, a painting is tapped on.
  // -> 'playing' | 'menu' | 'death' | 'scene:<name>' | 'timeout'
  pageBot.settle = function (max) {
    const limit = max || 5400;
    let quiet = 0;
    for (let i = 0; i < limit; i++) {
      const state = LF.state();
      if (state.scene !== 'play') return 'scene:' + state.scene;
      const dialogue = state.dialogue;
      const talking = !!(dialogue && dialogue.active);
      if (state.cutscene) note(pageBot.seen.cutscenes, state.cutscene);
      if (talking) note(pageBot.seen.dialogues, dialogue.id);
      if (state.mode === 'playing' && !state.cutscene && !talking) {
        quiet++;
        if (quiet > 2) return 'playing';
      } else quiet = 0;
      if (state.mode === 'menu') return 'menu';
      if (state.mode === 'death') return 'death';
      if (talking) {
        if (dialogue.choices && dialogue.done) {
          // A choice: every answer but the last is taken once (the last one is the way out), with the arrow keys.
          let want = dialogue.choices.length - 1;
          for (let choice = 0; choice < dialogue.choices.length - 1; choice++) {
            if (!pageBot.chosen[dialogue.id + ':' + choice]) {
              want = choice;
              break;
            }
          }
          if (i % 4 === 0) {
            if (dialogue.choiceIndex < want) input.press('down', 1);
            else if (dialogue.choiceIndex > want) input.press('up', 1);
            else {
              pageBot.chosen[dialogue.id + ':' + want] = true;
              note(pageBot.seen.choices, dialogue.id + ': ' + dialogue.choices[want]);
              input.press('confirm', 1);
            }
          }
        } else if (i % 8 === 0) input.press('confirm', 1);
      } else if (state.mode === 'cutscene' && state.cutscene && state.cutscene !== 'cs_credits' && i % 45 === 44) {
        input.press('skip', 1);
      }
      LF.step(1);
    }
    return 'timeout';
  };

  // ---- walking
  pageBot.walkTo = function (tileX, tileY, max) {
    input.release('shoot');
    const ok = bot.walkTo(tileX, tileY, max || 2400);
    input.move(0, 0);
    return ok;
  };
  // Stand beside the tile (tileX, tileY) and press the interact key when the game offers that object. -> true when
  // pressed on it.
  pageBot.use = function (tileX, tileY, type) {
    const near = [
      [0, 1],
      [0, -1],
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ];
    for (let k = 0; k < near.length; k++) {
      const seen = LF.state();
      if (seen.mode !== 'playing') return false;
      const state = inPlay(seen);
      refresh(state.frame);
      const besideX = tileX + near[k][0],
        besideY = tileY + near[k][1];
      if (!canWalk(besideX, besideY)) continue;
      if (!(state.hero.tx === besideX && state.hero.ty === besideY) && !bot.walkTo(besideX, besideY, 2400)) continue;
      input.move(0, 0);
      LF.step(2);
      const focus = worldObjects.focus();
      if (!focus || focus.tileX !== tileX || focus.tileY !== tileY || (type && focus.type !== type)) continue;
      input.press('interact', 2);
      LF.step(4);
      return true;
    }
    return false;
  };
  // Walk to the tile inside the room that faces an exit, then push on into it until the room changes.
  pageBot.leave = function (tileX, tileY, dx, dy, to) {
    let state = inPlay(LF.state());
    if (state.room.id === to) return 'ok';
    if (!bot.walkTo(tileX, tileY, 3000)) {
      state = inPlay(LF.state());
      if (state.room.id !== to) {
        return (
          'no way to ' + tileX + ',' + tileY + ' from ' + state.hero.tx + ',' + state.hero.ty + ' in ' + state.room.id
        );
      }
    }
    input.move(dx, dy);
    for (let i = 0; i < 240; i++) {
      LF.step(1);
      if (inPlay(LF.state()).room.id === to) break;
    }
    input.move(0, 0);
    state = inPlay(LF.state());
    if (state.room.id !== to) {
      return (
        'the exit at ' +
        tileX +
        ',' +
        tileY +
        ' did not lead to ' +
        to +
        ' (in ' +
        state.room.id +
        ', mode ' +
        state.mode +
        ', sealed ' +
        state.room.sealed +
        ')'
      );
    }
    return 'ok';
  };

  // ---- fighting. Plain play: aim at the nearest enemy that can be seen, hold the trigger, keep a distance, walk
  // round what is in the way, dash out when crowded, use the skill when close. No help beyond the controls.
  // options: { calm: steps with no enemy before the room counts as won (90), keep: distance held in px (170) }
  // -> { won, dead, steps, kills, hurts, drops: [[tileX, tileY]..] }
  /** @typedef {PlayState['enemies'][number]} SeenEnemy an enemy as the last state showed it */
  let previous = /** @type {Record<string, SeenEnemy>} */ ({}),
    side = 1,
    sideTime = 0,
    goId = 0,
    goTime = 0;
  pageBot.fight = function (max, options) {
    const settings = options || {},
      calmNeed = settings.calm || 90,
      keep = settings.keep || 170;
    let steps = 0,
      calm = 0,
      kills = 0;
    const drops = /** @type {number[][]} */ ([]),
      out = /** @type {FightOut} */ ({ won: false, dead: false, steps: 0, kills: 0, hurts: 0, drops, why: '' });
    const hero0 = LF.state().hero;
    const hpBefore = hero0 ? hero0.hp : 0;
    let lastHp = hpBefore,
      stuck = 0,
      lastX = 0,
      lastY = 0,
      noHit = 0,
      targetId = 0,
      targetHp = 0;
    previous = {};
    for (; steps < max; steps++) {
      const seen = LF.state();
      if (seen.scene !== 'play') {
        out.why = 'scene ' + seen.scene;
        break;
      }
      const state = inPlay(seen);
      if (!pageBot.room) throw new TypeError('the room is not set (pageBot.setRoom)');
      if (state.room.id !== pageBot.room.id) {
        out.why = 'left the room for ' + state.room.id;
        out.left = true;
        break;
      }
      if (state.mode !== 'playing') {
        input.release('shoot');
        input.move(0, 0);
        if (state.mode === 'death' || (state.hero && state.hero.dead)) {
          out.dead = true;
          out.why = 'the hero fell';
          break;
        }
        const settled = pageBot.settle(5400);
        if (settled !== 'playing') {
          out.why = settled;
          out.dead = settled === 'death';
          break;
        }
        continue;
      }
      const hero = state.hero,
        enemies = state.enemies,
        now = /** @type {Record<string, SeenEnemy>} */ ({});
      if (hero.hp < lastHp - 0.01) out.hurts++;
      lastHp = hero.hp;
      for (let i = 0; i < enemies.length; i++) now[enemies[i].id] = enemies[i];
      for (const id in previous) {
        if (!now[id]) {
          kills++;
          drops.push([tileOf(previous[id].x), tileOf(previous[id].y)]);
        }
      }
      previous = now;
      if (!enemies.length) {
        input.release('shoot');
        input.move(0, 0);
        calm++;
        if (
          calm >= calmNeed &&
          !state.room.sealed &&
          !state.boss &&
          !(settings.ring && state.ring && state.ring.active)
        ) {
          out.won = true;
          break;
        }
        LF.step(1);
        continue;
      }
      calm = 0;
      refresh(state.frame);
      // the target: the nearest enemy in sight, else the nearest
      // near starts at the first enemy (there is one), which the loop then compares as it does every other
      let best = null,
        bestDistance = 1e9,
        near = enemies[0],
        nearDistance = 1e9;
      for (let i = 0; i < enemies.length; i++) {
        const enemy = enemies[i],
          dx = enemy.x - hero.x,
          dy = enemy.y - hero.y,
          distance = Math.sqrt(dx * dx + dy * dy);
        if (distance < nearDistance) {
          nearDistance = distance;
          near = enemy;
        }
        if (distance < bestDistance && sight(hero.x, hero.y, enemy.x, enemy.y)) {
          bestDistance = distance;
          best = enemy;
        }
      }
      const range = (hero.stats && hero.stats.shotRange ? hero.stats.shotRange : 320) * 0.85;
      let moveX = 0,
        moveY = 0;
      if (best && bestDistance <= range) {
        input.aimAt(best.x, best.y);
        input.hold('shoot');
        // shots that do not land for 2 s (something low in the way): come closer
        if (best.id === targetId && best.hp >= targetHp) noHit++;
        else {
          noHit = 0;
          targetId = best.id;
        }
        targetHp = best.hp;
      } else {
        input.release('shoot');
        noHit = 0;
      }
      let towardX = near.x - hero.x,
        towardY = near.y - hero.y;
      const towardLength = Math.sqrt(towardX * towardX + towardY * towardY) || 1;
      towardX /= towardLength;
      towardY /= towardLength;
      // Crowded means an enemy is near and can reach the hero: one behind a tree is walked round to, not backed away from
      // (backing away from it and walking back to it, turn about, was a standstill).
      if (nearDistance < keep * 0.75 && (nearDistance < 70 || sight(hero.x, hero.y, near.x, near.y))) {
        // crowded: step away, by the freest of eight directions
        let bestScore = -1e9;
        for (let angle = 0; angle < 8; angle++) {
          const headingX = Math.cos((angle * Math.PI) / 4),
            headingY = Math.sin((angle * Math.PI) / 4);
          if (!canWalkPx(hero.x + headingX * 26, hero.y + headingY * 26)) continue;
          let score = 1e9;
          for (let i = 0; i < enemies.length; i++) {
            const toEnemyX = enemies[i].x - (hero.x + headingX * 60),
              toEnemyY = enemies[i].y - (hero.y + headingY * 60);
            score = Math.min(score, Math.sqrt(toEnemyX * toEnemyX + toEnemyY * toEnemyY));
          }
          if (canWalkPx(hero.x + headingX * 70, hero.y + headingY * 70)) score += 25;
          if (score > bestScore) {
            bestScore = score;
            moveX = headingX;
            moveY = headingY;
          }
        }
        if (nearDistance < 80 && state.frame % 20 === 0) input.press('dash', 2);
        if (nearDistance < 120 && state.frame % 45 === 0) input.press('skill', 2);
      } else if (best && bestDistance <= range && noHit < 120) {
        // in range and in sight: sidestep, so a shot aimed at the hero misses
        sideTime++;
        if (sideTime > 70) {
          sideTime = 0;
          side = -side;
        }
        let sideX = -towardY * side,
          sideY = towardX * side;
        if (!canWalkPx(hero.x + sideX * 30, hero.y + sideY * 30)) {
          side = -side;
          sideTime = 0;
          sideX = -sideX;
          sideY = -sideY;
        }
        if (canWalkPx(hero.x + sideX * 30, hero.y + sideY * 30)) {
          moveX = sideX;
          moveY = sideY;
        }
      } else {
        // not in sight, out of range or not landing: go to it round the walls
        // one enemy is walked to for up to 3 s before another is chosen: two enemies, each in sight from one side of a
        // tree only, were walked to turn about, which was a standstill
        let target = best || near;
        if (goId && now[goId] && goTime < 180) {
          target = now[goId];
          goTime++;
        } else {
          goId = target.id;
          goTime = 0;
        }
        const step = nextStep(hero.tx, hero.ty, tileOf(target.x), tileOf(target.y));
        if (step) {
          const toStepX = (step[0] + 0.5) * TILE - hero.x,
            toStepY = (step[1] + 0.5) * TILE - hero.y,
            toStepLength = Math.sqrt(toStepX * toStepX + toStepY * toStepY) || 1;
          moveX = toStepX / toStepLength;
          moveY = toStepY / toStepLength;
        }
        if (noHit >= 120 && bestDistance < 90) noHit = 0;
      }
      if (Math.abs(hero.x - lastX) + Math.abs(hero.y - lastY) < 0.3 && (moveX || moveY)) stuck++;
      else stuck = 0;
      if (stuck > 30) {
        side = -side;
        stuck = 0;
        dynamicAt = -1;
      }
      lastX = hero.x;
      lastY = hero.y;
      input.move(moveX, moveY);
      LF.step(1);
    }
    input.release('shoot');
    input.move(0, 0);
    out.steps = steps;
    out.kills = kills;
    const heroEnd = LF.state().hero;
    out.hp = heroEnd ? heroEnd.hp : 0;
    if (!out.won && !out.why) out.why = 'ran out of steps';
    return out;
  };

  // A stored proof, action by action, through the kernel's bot.act (real controls). bot.act waits for the fire
  // cooldown itself, so nothing is added here.
  // -> { solved, done: actions used, idle: [indexes that did nothing] }
  pageBot.solve = function (actions) {
    const idle = [];
    let i = 0;
    for (; i < actions.length; i++) {
      const state = LF.state();
      if (state.mode !== 'playing') break;
      if (inPlay(state).room.solved) break;
      if (!bot.act(actions[i])) idle.push(i);
    }
    LF.step(60);
    return { solved: !!inPlay(LF.state()).room.solved, done: i, idle };
  };

  // Shoot one standing thing (a node or a pot) until it breaks: find a tile with a clear line within 5 tiles, stand
  // there, aim, hold the trigger. -> true when it broke.
  pageBot.breakAt = function (tileX, tileY, type) {
    const seen = LF.state();
    if (seen.mode !== 'playing') return false;
    const state = inPlay(seen);
    dynamicAt = -1;
    refresh(state.frame);
    const cx = (tileX + 0.5) * TILE,
      cy = (tileY + 0.5) * TILE,
      spots = [];
    for (let y = tileY - 5; y <= tileY + 5; y++) {
      for (let x = tileX - 5; x <= tileX + 5; x++) {
        if (!canWalk(x, y) || (x === tileX && y === tileY)) continue;
        const distance = Math.abs(x - tileX) + Math.abs(y - tileY);
        if (distance < 2 || distance > 6) continue;
        if (!sight((x + 0.5) * TILE, (y + 0.5) * TILE, cx, cy)) continue;
        const heroDistance = Math.abs(x - state.hero.tx) + Math.abs(y - state.hero.ty);
        spots.push([heroDistance + (x === tileX || y === tileY ? 0 : 3), x, y]);
      }
    }
    spots.sort(function (left, right) {
      return left[0] - right[0];
    });
    for (let k = 0; k < spots.length && k < 6; k++) {
      if (!bot.walkTo(spots[k][1], spots[k][2], 2400)) continue;
      input.move(0, 0);
      input.aimAt(cx, cy);
      input.hold('shoot');
      let done = false;
      for (let i = 0; i < 240 && !done; i++) {
        LF.step(1);
        if (i % 10 === 9) {
          const placedObjects = worldObjects.objects(type);
          for (let j = 0; j < placedObjects.length; j++) {
            if (
              placedObjects[j].tileX === tileX &&
              placedObjects[j].tileY === tileY &&
              placedObjects[j].state === 'broken'
            ) {
              done = true;
            }
          }
        }
        if (LF.state().mode !== 'playing') break;
      }
      input.release('shoot');
      LF.step(2);
      if (done) {
        LF.step(20);
        bot.walkTo(tileX, tileY, 600);
        input.move(0, 0);
        LF.step(10);
        return true;
      }
    }
    return false;
  };

  // Stand on a tile, face a way and hold the trigger for `frames` steps (a bramble in the road, a crystal
  // across a gap).
  pageBot.shootFrom = function (tileX, tileY, dx, dy, frames) {
    const state = inPlay(LF.state());
    if (!(state.hero.tx === tileX && state.hero.ty === tileY) && !bot.walkTo(tileX, tileY, 2400)) return false;
    input.move(0, 0);
    input.aimDir(dx, dy);
    LF.step(2);
    input.hold('shoot');
    LF.step(frames || 60);
    input.release('shoot');
    LF.step(20);
    return true;
  };

  // Walk over the places where things fell, to pick them up.
  pageBot.sweepDrops = function (drops) {
    let reached = 0;
    for (let i = 0; i < drops.length; i++) {
      const state = LF.state();
      if (state.mode !== 'playing') break;
      dynamicAt = -1;
      refresh(state.frame);
      if (!canWalk(drops[i][0], drops[i][1])) continue;
      if (bot.walkTo(drops[i][0], drops[i][1], 900)) reached++;
    }
    input.move(0, 0);
    return reached;
  };

  // The numbers a tester compares: place, level, purse, gear, relics, flags, quests.
  pageBot.numbers = function () {
    const state = LF.state(),
      uiHero = LF.extensions.ui && LF.extensions.ui.hero ? LF.extensions.ui.hero() : null;
    if (!state.hero) return { scene: state.scene };
    return {
      scene: state.scene,
      mode: state.mode,
      room: state.room ? state.room.id : null,
      tile: [state.hero.tx, state.hero.ty],
      level: state.hero.level,
      xp: state.hero.xp,
      points: state.hero.points,
      hp: state.hero.hp,
      maxHp: state.hero.maxHp,
      res: state.res,
      gear: state.gear,
      relics: state.relics,
      kindlings: state.kindlings,
      flags: state.flags,
      quests: state.quests,
      ring: state.ring,
      hero: uiHero,
    };
  };

  /** @type {Window & { __IB?: typeof pageBot }} */ (window).__IB = pageBot;
  return true;
})();
