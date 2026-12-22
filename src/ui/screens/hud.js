// HUD. ARCHITECTURE 3.19. Not modal: it draws over the game and takes no keys.
// Top left: health, the aether meter with the skill's cost marked, dash charges, the relics found.
// Top right: the quest objective, and "Not saved" while saving does not work (3.22).
// Bottom left: Glim always; the other resources while they change (and in the hub). Bottom: the boss bar.
// The room's name on arrival. Small, outlined, on a soft dark plate, so it reads on every floor and in the dark.
//
// The HUD is also where play-time screens are opened from when the moment is calm: the talent pick, the
// death overlay, the storage notice, the backup reminders (ARCHITECTURE 3.22, Export reminders).
import { VIEW_WIDTH, VIEW_HEIGHT, RESOURCE_IDS, RELIC_IDS, KINDLING_IDS } from '../../core/const.js';
import { defineScreen, Registry } from '../../core/registry.js';
import { translate, Strings } from '../../core/strings.js';
import { Events } from '../../core/events.js';
import { Options } from '../../core/options.js';
import { TextDraw } from '../../gfx/text.js';
import { Palette } from '../../gfx/palette.js';
import { Sprites } from '../../gfx/sprites.js';
import { Camera } from '../../gfx/camera.js';
import { Game, State } from '../../game/state.js';
import { Play } from '../../game/play.js';
import { Hero } from '../../game/hero/hero.js';
import { Boss } from '../../game/boss.js';
import { Quests } from '../../game/quests.js';
import { Progress } from '../../game/progress.js';
import { Save } from '../../game/save.js';
import { Cutscene } from '../../game/cutscene.js';
import { Dialogue } from '../../game/dialogue.js';
import { UI } from '../ui.js';
import { Widgets } from '../widgets.js';
import { calm, regionName, notSaved, watchSaves } from './_lib.js';
import { TAU } from '../../core/mathx.js';

const OUT = '#17121c';
/** @type {Record<string, import('../../gfx/text.js').TextStyle> | null} */
let styleCache = null;
/**
 * The HUD's text styles, made on first use.
 * @returns {Record<string, import('../../gfx/text.js').TextStyle>} the styles by name
 */
function style() {
  if (styleCache) return styleCache;
  const palette = Palette.ui;
  styleCache = {
    number: { size: 16, weight: 700, baseline: 'middle', color: palette.parchment, outline: OUT },
    numberRight: { size: 16, weight: 700, align: 'right', baseline: 'middle', color: palette.parchment, outline: OUT },
    plus: { size: 16, weight: 700, baseline: 'middle', color: palette.gold, outline: OUT },
    name: { size: 18, weight: 700, align: 'center', baseline: 'middle', color: palette.parchment, outline: OUT },
    quest: { size: 16, weight: 700, align: 'right', baseline: 'middle', color: palette.gold, outline: OUT },
    step: { size: 16, align: 'right', baseline: 'middle', color: palette.parchment, outline: OUT },
    warn: { size: 16, weight: 700, align: 'right', baseline: 'middle', color: '#ffd0c8', outline: OUT },
    room: {
      size: 30,
      weight: 700,
      align: 'center',
      baseline: 'middle',
      color: palette.parchment,
      outline: OUT,
      shadow: true,
    },
    region: { size: 18, italic: true, align: 'center', baseline: 'middle', color: palette.brassLight, outline: OUT },
    key: { size: 16, weight: 700, baseline: 'middle', color: palette.parchment, outline: OUT },
  };
  return styleCache;
}
const AETHER = '#5aa9e6',
  AETHER_READY = '#8fd0ff';
/** @type {{ ghost: number, back: string | null }} */
const barOptions = { ghost: 0, back: null };
/** @type {{ pips: number[] | null, ghost: number, back: string | null }} */
const bossOptions = { pips: null, ghost: 0, back: null };
/** @type {Record<string, number>} each resource's seconds left on the HUD since it changed */
const resourceTimer = { glim: 0, resin: 0, glass: 0, ore: 0, core: 0 };
/** @type {Record<string, number>} each resource's gain shown beside it while it stays */
const resourceAdd = { glim: 0, resin: 0, glass: 0, ore: 0, core: 0 };
const RESOURCE_SHOW = 5; // seconds a changed resource stays on the HUD

// ---------------------------------------------------------------- what the HUD listens to (wired once)
let wired = false;
let roomShow = 0,
  roomId = '';
/** @type {string | null} */
let reminder = null; // the backup reminder waiting for a calm moment
/** @type {Record<string, boolean>} */
const reminded = Object.create(null); // why -> true: that reminder was given this session
const REMIND_PLAY = 2 * 3600; // seconds of play after which a save reminds (3.22)
/** @type {{ kind: string } | null} */
let infoWanted = null; // saveinfo params waiting for a calm moment
/** @type {string | null} */
let talentSnooze = null; // the room in which the talent pick was put off (null: none yet)
// New journal entries that come together (meeting Maren writes five at once) are told one after another, each in its
// own line, CODEX_GAP seconds apart: at once they would push each other, and the quest line that came with them, out
// of the four toasts the UI keeps (TOAST_MAX in src/ui/ui.js). One entry alone is told at once, as it always was.
const CODEX_GAP = 1.5;
// The entries not yet told, oldest first. At most one per codex entry: each unlocks once a game, and a new or loaded
// game empties the list.
/** @type {string[]} */
const codexWaiting = [];
let codexWait = 0; // seconds until the next entry may be told
/**
 * Asks for a backup reminder at the next calm moment, once per reason a session, when reminders are on.
 * @param {string} why the reason: 'first', 'old', 'hollow' or 'boss.<kind>'
 */
function remind(why) {
  if (!Options.get('backupReminders') || reminded[why] || !State.active) return;
  reminded[why] = true;
  reminder = why;
}
/** Starts listening to the game's events, once. */
function wire() {
  if (wired) return;
  wired = true;
  watchSaves();
  Events.on('room:enter', function (payload) {
    roomId = payload.roomId;
    roomShow = payload.first || payload.from === '' || payload.from === null || payload.from === undefined ? 3.2 : 2.2;
    talentSnooze = null;
    if (!payload.from) forgetCodex(); // a game begins (Play.start enters its room from none): new or loaded
  });
  Events.on('res:gain', function (payload) {
    if (resourceTimer[payload.id] !== undefined) {
      resourceTimer[payload.id] = RESOURCE_SHOW;
      resourceAdd[payload.id] += payload.amount;
    }
  });
  Events.on('res:spend', function (payload) {
    if (resourceTimer[payload.id] !== undefined) resourceTimer[payload.id] = RESOURCE_SHOW;
  });
  Events.on('hero:levelup', function (payload) {
    UI.toast(translate('ui.toast.level', { level: payload.level }), {
      icon: Sprites.has('icon:level') ? 'level' : null,
      duration: 3.5,
      sfx: null,
    });
  });
  Events.on('quest:start', function (payload) {
    const titleKey = 'quest.' + payload.id + '.title';
    if (Strings.has(titleKey)) {
      UI.toast(translate('ui.toast.quest.new', { title: translate(titleKey) }), {
        icon: Sprites.has('icon:quest') ? 'quest' : null,
        duration: 3.5,
      });
    } else if (Strings.has('bounty.' + payload.id + '.title')) {
      UI.toast(translate('ui.toast.bounty.new', { title: translate('bounty.' + payload.id + '.title') }), {
        icon: Sprites.has('icon:bounty') ? 'bounty' : null,
        duration: 3,
        sfx: null,
      });
    }
  });
  Events.on('quest:done', function (payload) {
    const titleKey = Strings.has('quest.' + payload.id + '.title')
      ? 'quest.' + payload.id + '.title'
      : Strings.has('bounty.' + payload.id + '.title')
        ? 'bounty.' + payload.id + '.title'
        : '';
    if (titleKey) {
      UI.toast(translate('ui.toast.quest.done', { title: translate(titleKey) }), {
        icon: Sprites.has('icon:check') ? 'check' : null,
        duration: 3.5,
      });
    }
  });
  Events.on('codex:unlock', function (payload) {
    if (codexWait > 0 || codexWaiting.length > 0) codexWaiting.push(payload.id);
    else tellCodex(payload.id);
  });
  Events.on('item:heart', function () {
    UI.toast(translate('ui.toast.heart', { name: translate('item.heart.name') }), {
      icon: Sprites.has('icon:heart') ? 'heart' : null,
      duration: 3,
    });
  });
  Events.on('item:relic', function (payload) {
    UI.toast(translate('ui.toast.relic', { name: translate('relic.' + payload.id + '.name') }), {
      icon: Sprites.has('icon:' + payload.id) ? payload.id : null,
      duration: 3.5,
      sfx: null,
    });
  });
  Events.on('item:kindling', function (payload) {
    UI.toast(translate('ui.toast.kindling', { name: translate('kindling.' + payload.id + '.name') }), {
      icon: Sprites.has('icon:kindling_' + payload.id) ? 'kindling_' + payload.id : null,
      duration: 3.5,
      sfx: null,
    });
  });
  Events.on('ring:tier', function (payload) {
    UI.toast(translate(payload.won ? 'ui.toast.ring.won' : 'ui.toast.ring.lost', { tier: payload.tier }), {
      duration: 3.5,
      sfx: null,
    });
  });
  // Saving (3.22). A storage failure: the banner stays until a save works again; the notice waits for calm.
  Events.on('save:fail', function (payload) {
    if (payload.reason === 'storage') {
      UI.banner(translate('sys.storage.use_export'), 'warn');
      infoWanted = { kind: 'storage' };
    } else UI.toast(translate('ui.save.refused'), { kind: 'warn', duration: 5 }); // the whole story is on the pause menu's Save
  });
  Events.on('save:ok', function () {
    UI.banner(null);
    infoWanted = null;
    UI.toast(translate('ui.save.works'));
  });
  Events.on('save:done', function (payload) {
    if (payload.kind === 'manual') {
      UI.toast(translate('ui.save.done'), { icon: Sprites.has('icon:save') ? 'save' : null, sfx: null });
    }
    // Backup reminders: the first save in a browser that has never exported this slot, and any save after more
    // than two hours of play since the slot's last export, or since the game began if it has none. Play time is
    // Game.tally.time, which only runs while the game is played: a game left open and paused does not count.
    const last = Save.lastExport(payload.slot);
    const since =
      (typeof Game.tally.time === 'number' ? Game.tally.time : 0) - (last > 0 ? Save.lastExportPlay(payload.slot) : 0);
    if (!(last > 0) && !reminded.first) remind('first');
    else if (since > REMIND_PLAY) remind('old');
  });
  Events.on('boss:dead', function (payload) {
    remind('boss.' + payload.kind);
  });
  Events.on('flag:set', function (payload) {
    if (payload && payload.name === 'hollow_open') remind('hollow');
  });
  Events.on('scene:change', function (payload) {
    if (payload.to !== 'play') {
      reminder = null;
      infoWanted = null;
      forgetCodex();
    }
  });
}
/**
 * Tells the player of one new journal entry, in the HUD's line for it, and starts the gap before the next.
 * @param {string} id the codex entry
 */
function tellCodex(id) {
  const definition = Registry.get('codex', id);
  if (!definition) return;
  UI.toast(translate('ui.toast.codex', { title: Strings.resolve('codex.' + id + '.title', definition.title || '') }), {
    icon: Sprites.has('icon:tablet') ? 'tablet' : null,
    duration: 3,
    sfx: null,
  });
  codexWait = CODEX_GAP;
}
/**
 * Tells the next waiting journal entry once the gap since the last has passed, in play only: not over a cutscene, a
 * dialogue or a menu (under a modal screen the HUD is not stepped at all, so the gap waits too).
 * @param {number} dt the step in seconds
 */
function codexTick(dt) {
  if (codexWait > 0) codexWait -= dt;
  if (codexWait > 0 || codexWaiting.length === 0 || Play.mode !== 'playing') return;
  const next = codexWaiting.shift();
  if (next !== undefined) tellCodex(next);
}
/** Drops the entries not yet told: they belong to a game that is no longer in play. */
function forgetCodex() {
  codexWaiting.length = 0;
  codexWait = 0;
}

// ---------------------------------------------------------------- the boss bar steps back
// The name and bar sit at the bottom center (the Colossus's eye, which warns of its beam, is at the top), and
// every boss room's entry is there too. The zone: the plate's width plus a little, from 60 px above it down.
const BOSS_DIM = 0.3,
  BOSS_X0 = VIEW_WIDTH / 2 - 300,
  BOSS_X1 = VIEW_WIDTH / 2 + 300,
  BOSS_Y0 = VIEW_HEIGHT - 70 - 60;
const heroView = { x: 0, y: 0 };
/**
 * Whether the hero stands under the boss bar, so the bar steps back (dims).
 * @param {{ x: number, y: number }} hero the hero, in world px
 * @returns {boolean} true inside the zone
 */
export function heroUnderBossBar(hero) {
  Camera.worldToView(hero.x, hero.y, heroView);
  return heroView.x >= BOSS_X0 && heroView.x <= BOSS_X1 && heroView.y >= BOSS_Y0;
}

// ---------------------------------------------------------------- the quest line
/**
 * The objective shown top right: the first active quest (not a bounty) that has a title, and its step.
 * @returns {{ title: string, step: string } | null} its title and its step's text (with the count), or null
 */
function objective() {
  const ids = Quests.active();
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i],
      definition = Registry.get('quest', id);
    if (!definition || definition.kind === 'bounty') continue;
    const titleKey = 'quest.' + id + '.title';
    if (!Strings.has(titleKey)) continue;
    const stepKey = 'quest.' + id + '.s' + Quests.step(id);
    let step = Strings.has(stepKey) ? translate(stepKey) : '';
    if (definition.count && definition.count.target > 1) {
      step += (step ? ' ' : '') + translate('ui.count', { count: Quests.count(id), of: definition.count.target });
    }
    return { title: translate(titleKey), step };
  }
  return null;
}

/**
 * What the HUD keeps while open: the health and boss bars' trailing ghosts (fractions), the boss plate's opacity, the
 * objective shown and the seconds until it is looked up again.
 * @typedef {{ ghost: number, bossGhost: number, bossAlpha: number, quest: { title: string, step: string } | null,
 *   questTimer: number }} HudData
 */
defineScreen(
  'hud',
  /** @satisfies {import('../ui.js').ScreenDefinition<HudData>} */ ({
    modal: false,
    pause: false,
    enter(ui) {
      wire();
      ui.data.ghost = 1;
      ui.data.bossGhost = 1;
      ui.data.bossAlpha = 1;
      ui.data.quest = null;
      ui.data.questTimer = 0;
    },
    update(ui, dt) {
      const hero = Hero.e,
        data = ui.data;
      if (hero && hero.maxHp > 0) {
        const fraction = hero.hp / hero.maxHp;
        data.ghost = data.ghost > fraction ? Math.max(fraction, data.ghost - dt * 0.6) : fraction;
      }
      const fight = Boss.active;
      if (fight && fight.entity.maxHp > 0) {
        const fraction = fight.entity.hp / fight.entity.maxHp;
        data.bossGhost = data.bossGhost > fraction ? Math.max(fraction, data.bossGhost - dt * 0.4) : fraction;
      } else data.bossGhost = 1;
      // The boss's name and bar step back (to 30 %) while the hero stands under them or just above, so
      // they never hide him.
      const want = fight && hero && heroUnderBossBar(hero) ? BOSS_DIM : 1;
      data.bossAlpha += (want - data.bossAlpha) * Math.min(1, dt * 6);
      data.questTimer -= dt;
      if (data.questTimer <= 0) {
        data.questTimer = 0.5;
        data.quest = objective();
      }
      roomNameTick(dt);
      codexTick(dt);
      for (let i = 0; i < RESOURCE_IDS.length; i++) {
        const resource = RESOURCE_IDS[i];
        if (resourceTimer[resource] > 0) {
          resourceTimer[resource] -= dt;
          if (resourceTimer[resource] <= 0) resourceAdd[resource] = 0;
        }
      }

      // Death: the overlay while the play mode is 'death' (the kernel respawns on its own).
      if (Play.mode === 'death' && !UI.isOpen('death') && Registry.has('screen', 'death')) UI.open('death');
      if (UI.modal || !calm() || Dialogue.active) return;
      // Calm, and nothing else on screen: one thing at a time.
      if (infoWanted && Registry.has('screen', 'saveinfo')) {
        const wanted = infoWanted;
        infoWanted = null;
        UI.open('saveinfo', wanted);
        return;
      }
      // The room in play, not the last room:enter heard: the HUD may open after the first room's room:enter.
      const here = Play.room ? Play.room.id : roomId;
      if (Progress.talentChoice() && talentSnooze !== here && Registry.has('screen', 'talent')) {
        talentSnooze = here;
        UI.open('talent', { auto: true });
        return;
      }
      if (reminder) {
        reminder = null;
        UI.toast(translate('ui.remind.export'), { icon: Sprites.has('icon:save') ? 'save' : null, duration: 6 });
      }
    },
    draw(ctx, ui) {
      const hero = Hero.e,
        stats = Hero.stats,
        data = ui.data,
        styles = style(),
        palette = Palette.ui;
      if (!hero || !stats || Cutscene.active || !State.active) return; // the HUD steps aside for a cutscene
      if (!barOptions.back) {
        barOptions.back = Widgets.rgba(OUT, 0.75);
        bossOptions.back = barOptions.back;
      }

      // Plate behind the top-left cluster, so it reads on snow, lava and in the dark alike.
      ctx.fillStyle = Widgets.rgba(OUT, 0.38);
      Widgets.roundedRect(ctx, 8, 6, 290, 72, 10);
      ctx.fill();
      barOptions.ghost = data.ghost;
      Widgets.bar(
        ctx,
        16,
        14,
        210,
        18,
        hero.hp / hero.maxHp,
        hero.hp / hero.maxHp < 0.3 ? '#ff5a45' : palette.danger,
        barOptions,
      );
      TextDraw.draw(ctx, Math.ceil(hero.hp) + ' / ' + Math.round(hero.maxHp), 234, 24, styles.number);
      // Aether, with the skill's cost marked; brighter when the skill is ready.
      const ready = hero.aether >= stats.skillCost;
      barOptions.ghost = 0;
      Widgets.bar(ctx, 16, 40, 150, 12, hero.aether / stats.maxAether, ready ? AETHER_READY : AETHER, barOptions);
      const costX = 16 + 2 + 146 * Math.min(1, stats.skillCost / stats.maxAether);
      ctx.fillStyle = palette.parchment;
      ctx.fillRect(costX - 1, 38, 2, 16);
      // Dash charges.
      for (let i = 0; i < stats.dashCharges; i++) {
        const on = i < hero.dashCharges;
        ctx.fillStyle = on ? palette.gold : Widgets.rgba(OUT, 0.7);
        ctx.beginPath();
        ctx.arc(184 + i * 18, 46, 6, 0, TAU);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = palette.brassLight;
        ctx.stroke();
      }
      // Relics and Kindlings found, small.
      let relicX = 24;
      /** @type {Readonly<Record<string, boolean>>} */
      const relics = Game.relics;
      /** @type {Readonly<Record<string, boolean>>} */
      const kindlings = Game.kindlings;
      for (let i = 0; i < RELIC_IDS.length; i++) {
        if (relics[RELIC_IDS[i]]) {
          relic(ctx, RELIC_IDS[i], relicX, 66, palette.gold);
          relicX += 24;
        }
      }
      for (let i = 0; i < KINDLING_IDS.length; i++) {
        if (kindlings[KINDLING_IDS[i]]) {
          relic(ctx, 'kindling_' + KINDLING_IDS[i], relicX, 66, palette.brassLight);
          relicX += 24;
        }
      }
      if (Game.hero.points > 0 || Progress.talentChoice()) {
        Widgets.keyHint(ctx, 'journal', relicX + 4, 66, translate('ui.hud.points'));
      }

      // Resources: Glim always; the others while they change, and all of them in the hub.
      resources(ctx, styles);

      // Keys of this region.
      const region = Play.room && Play.room.definition ? Play.room.definition.region : '';
      const keys = region && Game.res.keys ? Game.res.keys[region] : 0;
      if (keys > 0) {
        relic(ctx, 'key', 24, VIEW_HEIGHT - 50, palette.brassLight);
        TextDraw.draw(ctx, String(keys), 38, VIEW_HEIGHT - 50, styles.key);
      }

      // Boss bar, with the phase marks and one dot per bar still to come.
      const fight = Boss.active;
      if (fight && !fight.entity.asleep && !fight.entity.dead) {
        bossOptions.pips = fight.pips;
        bossOptions.ghost = data.bossGhost;
        ctx.globalAlpha = data.bossAlpha;
        ctx.fillStyle = Widgets.rgba(OUT, 0.38);
        Widgets.roundedRect(ctx, VIEW_WIDTH / 2 - 280, VIEW_HEIGHT - 70, 560, 58, 10);
        ctx.fill();
        TextDraw.draw(ctx, translate(fight.nameKey), VIEW_WIDTH / 2, VIEW_HEIGHT - 54, styles.name);
        Widgets.bar(
          ctx,
          VIEW_WIDTH / 2 - 260,
          VIEW_HEIGHT - 40,
          520,
          16,
          fight.entity.hp / fight.entity.maxHp,
          fight.staggered > 0 ? palette.gold : palette.danger,
          bossOptions,
        );
        const more = fight.bars.length - 1 - fight.bar;
        for (let i = 0; i < more; i++) {
          ctx.fillStyle = palette.danger;
          ctx.beginPath();
          ctx.arc(VIEW_WIDTH / 2 + 250 - i * 14, VIEW_HEIGHT - 54, 5, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = palette.brassLight;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // The quest objective, top right.
      // On a soft dark plate sized to its text, like the one behind the health bars, so it reads on any floor.
      let questY = 20;
      if (data.quest) {
        const lines = data.quest.step ? TextDraw.wrap(data.quest.step, styles.step, 300) : [],
          count = Math.min(3, lines.length);
        let width = TextDraw.measure(data.quest.title, styles.quest);
        for (let i = 0; i < count; i++) width = Math.max(width, TextDraw.measure(lines[i], styles.step));
        const bottom = questY + 21 + (count > 0 ? (count - 1) * 20 + 12 : -9);
        ctx.fillStyle = Widgets.rgba(OUT, 0.5);
        Widgets.roundedRect(ctx, VIEW_WIDTH - 16 - width - 12, 6, width + 22, bottom - 2, 10);
        ctx.fill();
        TextDraw.draw(ctx, data.quest.title, VIEW_WIDTH - 16, questY, styles.quest);
        questY += 21;
        for (let i = 0; i < count; i++) TextDraw.draw(ctx, lines[i], VIEW_WIDTH - 16, questY + i * 20, styles.step);
        if (count > 0) questY += count * 20 + 4;
        questY += 10;
      }
      if (notSaved()) TextDraw.draw(ctx, translate('ui.hud.notsaved'), VIEW_WIDTH - 16, questY, styles.warn);

      roomName(ctx, region, styles);
    },
  }),
);

// The room's name on arrival, at the top center. It waits while a boss's name card is up (a boss met again,
// ARCHITECTURE 3.18): the two sit in the same place, and the card names what matters at that moment. Its time runs
// only while it can be seen, so it still shows for its usual time once the card has gone.
/**
 * Runs the room name's time while it can be seen.
 * @param {number} dt the step in seconds
 */
function roomNameTick(dt) {
  if (roomShow > 0 && !Cutscene.cardOverPlay()) roomShow -= dt;
}
/**
 * Draws the room's name and its region's on arrival, fading in and out.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {string} region the room's region id
 * @param {Record<string, import('../../gfx/text.js').TextStyle>} styles the HUD's text styles
 */
function roomName(ctx, region, styles) {
  if (roomShow <= 0 || !Play.room || Play.mode === 'transition' || Cutscene.cardOverPlay()) return;
  const alpha = roomShow > 2 ? Math.min(1, (3.2 - roomShow) * 3 + 0.4) : Math.min(1, roomShow / 0.8);
  ctx.globalAlpha = Math.max(0, alpha);
  TextDraw.draw(ctx, regionName(region), VIEW_WIDTH / 2, 92, styles.region);
  TextDraw.draw(ctx, Play.room.name, VIEW_WIDTH / 2, 122, styles.room);
  ctx.globalAlpha = 1;
}

/**
 * Draws a small icon, or a colored dot when the sprite is missing.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {string} icon the icon name
 * @param {number} x the center in px
 * @param {number} y the center in px
 * @param {string} color the dot's color
 */
function relic(ctx, icon, x, y, color) {
  if (Sprites.has('icon:' + icon)) {
    Widgets.icon(ctx, icon, x, y, 22);
    return;
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, TAU);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = OUT;
  ctx.stroke();
}
/**
 * Draws the resources bottom left: Glim always; the others while they change, and all of them in the hub.
 * @param {CanvasRenderingContext2D} ctx the canvas
 * @param {Record<string, import('../../gfx/text.js').TextStyle>} styles the HUD's text styles
 */
function resources(ctx, styles) {
  const hub = Play.room && Play.room.definition && Play.room.definition.region === 'hearthglade';
  /** @type {Readonly<Record<string, unknown>>} */
  const heldResources = Game.res;
  let x = 16;
  const y = VIEW_HEIGHT - 22;
  for (let i = 0; i < RESOURCE_IDS.length; i++) {
    const id = RESOURCE_IDS[i],
      held = heldResources[id],
      count = typeof held === 'number' ? held : 0;
    if (id !== 'glim' && !(resourceTimer[id] > 0) && !(hub && count > 0)) continue;
    const alpha = id === 'glim' || hub ? 1 : Math.min(1, resourceTimer[id] / 0.6);
    ctx.globalAlpha = alpha;
    if (Sprites.has('icon:' + id)) Widgets.icon(ctx, id, x + 9, y, 22);
    else {
      ctx.fillStyle = Palette.resource(id);
      ctx.beginPath();
      ctx.arc(x + 9, y, 8, 0, TAU);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = OUT;
      ctx.stroke();
    }
    const countText = String(count);
    TextDraw.draw(ctx, countText, x + 24, y + 1, styles.number);
    let width = 24 + Math.ceil(TextDraw.measure(countText, styles.number));
    if (resourceTimer[id] > 0 && resourceAdd[id] > 0) {
      const plus = '+' + resourceAdd[id];
      TextDraw.draw(ctx, plus, x + width + 6, y + 1, styles.plus);
      width += 6 + Math.ceil(TextDraw.measure(plus, styles.plus));
    }
    x += width + 16;
    ctx.globalAlpha = 1;
  }
}
