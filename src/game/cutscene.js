// Cutscene runner (ARCHITECTURE 3.21, 4.3). One cutscene at a time; requests made meanwhile wait in a short queue.
// Scene cutscenes are a list of steps; panel cutscenes are run as a list of `panel` steps.
//
// The skip rule (ARCHITECTURE 3.21): every step has a state part and a presentation part. beginStep() does both,
// stateOf() does the state part alone. Skipping runs stateOf() for every step not yet begun, settles
// the one in flight, and then takes the same ending as watching: finish().
//
// Input (context 'cutscene'): hold skip for 0.8 s to skip; a tap goes to the next panel; pause opens the
// pause menu. While a `say` step runs the dialogue has the keys, and holding confirm for 0.8 s skips.
//
// Narration (`voice` on a caption or a painting line, ARCHITECTURE 4.3): the line plays voice/<voice>.mp3 when the
// file is there. A narrated caption holds, fully shown, until its voice ends (never longer than its duration
// + VOICE_WAIT), then takes its 0.25 s fade, and the step ends with the fade as it always does. A narrated painting line
// holds the painting's line clock (the next line and the painting's end) while its voice plays, at most VOICE_WAIT;
// the pan goes on. A tap still moves on and stops the voice. With no file nothing waits: Voice.busy() is false.
// The voice stops on a skip and when the cutscene is dropped; it waits while the pause menu is open.
// Each narrated line tells the voice whether it is the cutscene's last spoken part (spokenLater: no narrated caption,
// narrated painting line or `say` step comes later in the steps); after it the music and the ambience come back with
// no hold.
import { VIEW_WIDTH, VIEW_HEIGHT, TILE } from '../core/const.js';
import { Registry } from '../core/registry.js';
import { Events } from '../core/events.js';
import { Input } from '../core/input.js';
import { Log, messageOf } from '../core/errors.js';
import { Time } from '../core/clock.js';
import { Cue } from '../core/cue.js';
import { Strings, translate, format } from '../core/strings.js';
import { clamp, ease, clampAxis, TAU } from '../core/mathx.js';
import { Camera } from '../gfx/camera.js';
import { Post } from '../gfx/post.js';
import { Particles } from '../gfx/particles.js';
import { Panels } from '../gfx/panels.js';
import { Sprites } from '../gfx/sprites.js';
import { TextDraw } from '../gfx/text.js';
import { Palette } from '../gfx/palette.js';
import { Sfx } from '../audio/sfx.js';
import { Music } from '../audio/music.js';
import { Voice } from '../audio/voice.js';
import { UI } from '../ui/ui.js';
import { Widgets } from '../ui/widgets.js';
import { Game, State } from './state.js';
import { Flags } from './flags.js';
import { Entities } from './entities.js';
import { Boss } from './boss.js';
import { Play } from './play.js';
import { Dialogue } from './dialogue.js';

const SKIP_HOLD = 0.8; // seconds
const PANEL_IN = 0.8; // a panel's cross-fade, counted in its time (ARCHITECTURE 4.3)
const QUEUE_MAX = 4; // cutscenes that may wait behind the running one; more are dropped with a warning
const VOICE_WAIT = 6; // seconds a narrated line may hold past its own time, at most
const FADE = 0.25; // seconds a caption or painting line takes to fade in, and a caption to fade out
const PANEL_OUT = 0.5; // seconds a painting shown inside a scene takes to fade away once its step ends
// Every clock here is a sum of 1/60 s steps, which can fall a rounding error short of a duration that is a whole
// number of steps. Comparing against the end less this margin ends a timed thing on its last step, not one step late.
const TIME_EPSILON = 1e-9;
// Panels.draw takes the pan as -1..1 across the painting's spare margin. The painting is larger than the view, by
// MARGIN_X and MARGIN_Y on each side at zoom 1. The view shows 0.8 of the painting on each axis (ARCHITECTURE 4.3),
// so a pan center (0..1 of the painting) moves 0.1 either side of the middle across that margin: 10 times as far.
const MARGIN_X = (Panels.width - VIEW_WIDTH) / 2;
const MARGIN_Y = (Panels.height - VIEW_HEIGHT) / 2;
const PAN_PER_CENTER = 10;
/** @type {Readonly<Record<string, (fraction: number) => number>>} the easings, read by a `camera` step's name */
const EASES = ease;

/**
 * One painting of a panel cutscene, or of a `panel` step (ARCHITECTURE 4.3).
 * @typedef {object} CutscenePanel
 * @property {string} art the painting's id
 * @property {number} duration seconds it pans for
 * @property {{ from: number[], to: number[] }} [pan] [center x, center y, zoom] at the start and at the end
 * @property {{ text: string, at: number, voice?: string }[]} [lines] its captions: text, seconds in, voice id
 */
/**
 * Where a step points (ARCHITECTURE 4.3): a tile [tx, ty], 'hero', 'boss', 'actor:<id>' or 'obj:<object id>'.
 * @typedef {string | number[]} CutsceneTarget
 */
/**
 * A step of one kind: its `do`, its own fields, and `wait: false` when the scene goes on while the step's picture or
 * sound finishes (the only value of `wait` a script writes).
 * @template {string} Do the step's `do`
 * @template {object} Fields the fields of that kind
 * @typedef {{ do: Do, wait?: false } & Fields} StepOf
 */
/**
 * One step of a scene cutscene, a kind of the table of `do` in ARCHITECTURE 4.3, told apart by `do`. A field with a
 * default there is optional here. tools/validate-story.mjs accepts these fields and no others; it is stricter about
 * one value (an actor's `at` and `to` are tiles there).
 * @typedef {StepOf<'letterbox', { on: boolean, duration?: number }>
 *   | StepOf<'wait', { duration: number }>
 *   | StepOf<'camera', { to: CutsceneTarget, duration: number, zoom?: number, ease?: string }>
 *   | StepOf<'say', { dialogue: string }>
 *   | StepOf<'caption', { text: string, duration?: number, voice?: string }>
 *   | StepOf<'title', { text: string, subtitle?: string, duration?: number }>
 *   | StepOf<'shake', { amount: number }>
 *   | StepOf<'flash', { color?: string, alpha?: number, duration?: number }>
 *   | StepOf<'sfx', { id: string }>
 *   | StepOf<'music', { id: string | null, fade?: number }>
 *   | StepOf<'fade', { alpha: number, duration?: number, color?: string }>
 *   | StepOf<'fx', { id: string, at: CutsceneTarget }>
 *   | StepOf<'panel', CutscenePanel>
 *   | StepOf<'actor', { id: string, action: 'spawn' | 'move' | 'face' | 'remove', at?: CutsceneTarget,
 *     to?: CutsceneTarget, duration?: number, sprite?: string, keep?: boolean }>
 *   | StepOf<'flag', { set: string }>} CutsceneStep
 */
/** @typedef {Extract<CutsceneStep, { do: 'panel' }>} PanelStep a `panel` step: one painting inside a scene */
/** @typedef {Extract<CutsceneStep, { do: 'actor' }>} ActorStep an `actor` step: an actor's spawn, move, turn or exit */
/**
 * A registered cutscene (ARCHITECTURE 4.3).
 * @typedef {object} CutsceneDefinition
 * @property {string} id its id, one of CUTSCENE_IDS
 * @property {'panels' | 'scene'} kind a run of paintings, or scene steps in the room
 * @property {string} [music] a track played from the start
 * @property {CutscenePanel[]} [panels] a panel cutscene's paintings
 * @property {CutsceneStep[]} [steps] a scene cutscene's steps
 */
/**
 * The cutscene that is running.
 * @typedef {object} CutsceneRun
 * @property {string} id its registry id
 * @property {CutsceneDefinition} definition its registered definition (ARCHITECTURE 4.3)
 * @property {CutsceneStep[]} steps the steps to run; a panel cutscene's panels as `panel` steps
 * @property {boolean} panels true for a panel cutscene
 * @property {number} stepIndex the step in flight; -1 before the first
 * @property {number} elapsed seconds into that step
 * @property {number} wait seconds that step holds the scene: 0 none, -1 until its dialogue ends
 * @property {number} age seconds since the cutscene began (the skip mark shows for the first 3)
 * @property {(() => void) | null} onEnd called once when it ends, watched or skipped
 */
/** @type {CutsceneRun | null} */
let current = null;
/**
 * The id of the cutscene in play, for the string keys and the log.
 * @returns {string} its id, or '' between cutscenes
 */
function currentId() {
  return current ? current.id : '';
}
/**
 * A request to play a cutscene, running or waiting its turn.
 * @typedef {{ id: string, onEnd: (() => void) | null }} CutsceneRequest
 */
/**
 * A cutscene actor (an `actor` step's): a neutral entity whose data is its sprite key.
 * @typedef {object} Actor
 * @property {string} id its id in the script
 * @property {import('./entities.js').Entity} entity its entity
 * @property {string} sprite its sprite key
 * @property {boolean} keep true: it stays in the room after the cutscene
 * @property {{ x0: number, y0: number, x1: number, y1: number, elapsed: number, duration: number } | null} tween its
 *   move in progress: from, to, seconds in and seconds it takes
 */
/** @type {CutsceneRequest[]} */
const queue = []; // waiting requests
/** @type {Map<string, Actor>} */
const actors = new Map(); // actor id -> actor
// Where this room's boss was last seen: a defeat scene may still point at it after the boss is gone.
const bossAt = { x: 0, y: 0, has: false };
const scratchPoint = { x: 0, y: 0 };
let sayDone = false,
  hold = 0,
  pushed = false,
  roomMusic = false,
  credits = false,
  voicePaused = false;

// ---- what is on screen
// end: the caption's duration, or later while its voice holds it.
const caption = {
  on: false,
  text: '',
  elapsed: 0,
  duration: 0,
  end: 0,
  voice: /** @type {string | null} */ (null),
  step: -1,
};
const card = { on: false, text: '', subtitle: '', elapsed: 0, duration: 0 };
// lineTime: the line clock (elapsed, less the time a narrated line held it); held: how long the current line has held it.
const panel = {
  on: false,
  art: '',
  elapsed: 0,
  lineTime: 0,
  held: 0,
  duration: 0,
  from: /** @type {number[] | null} */ (null),
  to: /** @type {number[] | null} */ (null),
  lines: /** @type {{ text: string, at: number, voice: string | null }[]} */ ([]),
  step: -1, // the index of the painting's step: its lines' place in the cutscene
  line: -1,
  lineTimer: 0,
  previous: '',
  panX: 0,
  panY: 0,
  zoom: 1,
  out: 0,
  ahead: false,
};

const CAPTION = { size: 21, align: 'center', color: '#f6ecd4', outline: '#17121c' };
const TITLE = { size: 44, weight: 700, align: 'center', baseline: 'middle', color: '#eebb48', outline: '#17121c' };
const SUBTITLE = { size: 20, italic: true, align: 'center', baseline: 'middle', color: '#f6ecd4', outline: '#17121c' };

/**
 * A line of a cutscene: the text of its string key, else the script's own text.
 * @param {string} key the string key (ARCHITECTURE 3.20)
 * @param {unknown} fallback the script's text; anything but a string counts as ''
 * @returns {string} the text, its tags filled
 */
function text(key, fallback) {
  return format(Strings.resolve(key, typeof fallback === 'string' ? fallback : ''));
}
/**
 * A number the script gives.
 * @param {unknown} value the script's value
 * @param {number} fallback what is used when the value is not a number, or is NaN
 * @returns {number} the value, or fallback
 */
function numberOr(value, fallback) {
  return typeof value === 'number' && !Number.isNaN(value) ? value : fallback;
}
/**
 * Whether something spoken comes later in a cutscene than a given caption or painting line: a later line of the same
 * painting with a voice, a later step's narrated caption or narrated painting line, or a later `say` step (a
 * dialogue). The narrator's hold bridges the gap to that next spoken part; a line with none after it is the
 * cutscene's last spoken part, played with Voice.play's `last`. The one place this is worked out.
 * @param {ReadonlyArray<CutsceneStep>} steps the cutscene's steps (a panel cutscene's paintings as `panel` steps)
 * @param {number} stepIndex the index of the line's step
 * @param {number} lineIndex the line's index in that step's painting; -1 for a caption
 * @returns {boolean} true when a narrated caption or painting line, or a dialogue, comes after it
 */
export function spokenLater(steps, stepIndex, lineIndex) {
  for (let i = stepIndex; i < steps.length; i++) {
    const step = steps[i];
    if (i > stepIndex && (step.do === 'say' || (step.do === 'caption' && typeof step.voice === 'string'))) return true;
    const lines = step.do === 'panel' && Array.isArray(step.lines) ? step.lines : [];
    for (let k = i === stepIndex ? lineIndex + 1 : 0; k < lines.length; k++) {
      if (typeof lines[k].voice === 'string') return true;
    }
  }
  return false;
}

// ---- targets: [tx, ty] | 'hero' | 'boss' | 'actor:<id>' | 'obj:<objectId>' -> scratchPoint (world px)
/**
 * Where a target is. One the room lacks falls back to the hero, and is logged.
 * @param {string | number[] | undefined} spec the target: [tx, ty], 'hero', 'boss', 'actor:<id>' or 'obj:<id>'
 * @param {string} where which step asks, for the log
 * @returns {{ x: number, y: number }} the point in world px: one object, reused by every call
 */
function point(spec, where) {
  const hero = Entities.hero;
  if (Array.isArray(spec)) {
    scratchPoint.x = (numberOr(spec[0], 0) + 0.5) * TILE;
    scratchPoint.y = (numberOr(spec[1], 0) + 0.5) * TILE;
    return scratchPoint;
  }
  /** @type {{ x: number, y: number } | null} */
  let hitTarget = null;
  if (spec === 'hero') hitTarget = hero;
  else if (spec === 'boss') hitTarget = Boss.active ? Boss.active.entity : bossAt.has ? bossAt : null;
  else if (typeof spec === 'string' && spec.startsWith('actor:')) {
    const actor = actors.get(spec.slice(6));
    hitTarget = actor ? actor.entity : null;
  } else if (typeof spec === 'string' && spec.startsWith('obj:')) {
    hitTarget = Play.room ? Play.room.find(spec.slice(4)) : null;
  }
  if (!hitTarget) {
    // The hero is used. A room object that is not there is a fallback like any other id a build lacks (the room or
    // the object's content set is not in this build), so it goes on the missing list, as `target:<cutscene>:obj:<id>`:
    // a note in a build of some sets, a failure in a build of all content (smoke and e2e stages; the story
    // validator checks the same thing from the files). A boss or an actor that is not there is the script's fault
    // in any build, and stays an error.
    if (typeof spec === 'string' && spec.startsWith('obj:')) {
      Log.missing('target', currentId() + ':' + spec.slice(0, 44));
    } else if (spec !== 'hero') {
      Log.error(
        'cutscene "' +
          currentId() +
          '" ' +
          where +
          ': nothing to point at for ' +
          String(spec).slice(0, 40) +
          '; the hero is used',
      );
    }
    hitTarget = hero;
  }
  if (hitTarget) {
    scratchPoint.x = hitTarget.x;
    scratchPoint.y = hitTarget.y;
  } else {
    scratchPoint.x = Camera.x;
    scratchPoint.y = Camera.y;
  }
  return scratchPoint;
}

// ---- actors: plain neutral entities, so the play scene draws and sorts them with everything else
/** @type {import('./entities.js').EntityDefinition<string>} an actor's data is its sprite key */
const ACTOR = {
  r: 12,
  move: 'fixed',
  shadow: 10,
  draw(ctx, actor) {
    const key = actor.data;
    let sprite;
    if (key !== 'hero') sprite = Sprites.get(key);
    else sprite = Sprites.has('hero') ? Sprites.get('hero', Game.hero.look) : null;
    if (sprite) Sprites.drawTransformed(ctx, sprite, actor.rx, actor.ry, 0, Math.cos(actor.facing) < 0 ? -1 : 1, 1, 1);
    else {
      ctx.fillStyle = Palette.ui.brassLight;
      ctx.beginPath();
      ctx.arc(actor.rx, actor.ry, actor.r, 0, TAU);
      ctx.fill();
    }
  },
};
/**
 * Takes an actor out of the room and the cast.
 * @param {Actor} actor the actor
 */
function dropActor(actor) {
  actor.entity.hidden = true;
  Entities.remove(actor.entity);
  actors.delete(actor.id);
}
/**
 * Ends an actor's move at once, at its end point.
 * @param {Actor} actor the actor; one that is not moving is left as it is
 */
function settle(actor) {
  if (actor.tween) {
    actor.entity.x = actor.tween.x1;
    actor.entity.y = actor.tween.y1;
    actor.entity.px = actor.entity.x;
    actor.entity.py = actor.entity.y;
    actor.tween = null;
  }
}
/**
 * The state part of an `actor` step.
 * @param {ActorStep} step the step
 * @param {string} where which step it is, for the log
 * @param {boolean} walk true (watching): a move starts its tween instead of jumping to the end
 * @returns {number} seconds the step holds the scene: a move's walk, else 0
 */
function actorStep(step, where, walk) {
  const id = String(step.id);
  let actor = actors.get(id) || null;
  if (step.action === 'spawn') {
    if (actor) dropActor(actor);
    const spot = point(step.at, where);
    const entity = Entities.add(ACTOR, 'actor', spot.x, spot.y, 'neutral');
    if (!entity) return 0;
    const sprite = typeof step.sprite === 'string' ? step.sprite : 'hero';
    entity.data = sprite;
    actor = { id, entity, sprite, keep: step.keep === true, tween: null };
    actors.set(id, actor);
    return 0;
  }
  if (!actor) {
    Log.error('cutscene "' + currentId() + '" ' + where + ': no actor "' + id.slice(0, 40) + '"');
    return 0;
  }
  if (step.keep === true) actor.keep = true;
  if (step.action === 'remove') {
    dropActor(actor);
    return 0;
  }
  if (step.action === 'face') {
    settle(actor);
    const spot = point(step.to, where);
    actor.entity.facing = Math.atan2(spot.y - actor.entity.y, spot.x - actor.entity.x);
    return 0;
  }
  if (step.action === 'move') {
    settle(actor);
    const spot = point(step.to, where),
      duration = numberOr(step.duration, 0);
    actor.tween = { x0: actor.entity.x, y0: actor.entity.y, x1: spot.x, y1: spot.y, elapsed: 0, duration };
    if (spot.x !== actor.entity.x || spot.y !== actor.entity.y) {
      actor.entity.facing = Math.atan2(spot.y - actor.entity.y, spot.x - actor.entity.x);
    }
    if (!walk || duration <= 0) {
      settle(actor);
      return 0;
    }
    return duration;
  }
  Log.error(
    'cutscene "' + currentId() + '" ' + where + ': unknown actor action "' + String(step.action).slice(0, 20) + '"',
  );
  return 0;
}

/**
 * The state part of a step, alone (ARCHITECTURE 3.21). Everything else a step does is presentation.
 * @param {CutsceneStep} step the step
 * @param {number} index its index, for the log
 */
function stateOf(step, index) {
  switch (step.do) {
    case 'flag':
      Flags.set(step.set);
      break;
    case 'say':
      Dialogue.applySets(step.dialogue);
      break;
    case 'music':
      Music.play(step.id === undefined ? null : step.id, { fade: 0.3 });
      break;
    case 'actor':
      actorStep(step, 'step ' + index, false);
      break;
    default:
      break;
  }
}

/**
 * Shows a `panel` step's painting: the one on screen becomes the one it cross-fades from.
 * @param {PanelStep} step the step
 * @param {number} index its index, which names its lines' string keys
 */
function showPanel(step, index) {
  if (panel.on) {
    panel.previous = panel.art;
    panPos(panel, panel.duration > 0 ? Math.min(1, panel.elapsed / panel.duration) : 1);
    panel.panX = pan.x;
    panel.panY = pan.y;
    panel.zoom = pan.zoom;
  } else panel.previous = '';
  const from = step.pan && Array.isArray(step.pan.from) ? step.pan.from : null,
    to = step.pan && Array.isArray(step.pan.to) ? step.pan.to : from;
  panel.on = true;
  panel.art = String(step.art);
  panel.elapsed = 0;
  panel.lineTime = 0;
  panel.held = 0;
  panel.duration = numberOr(step.duration, 4) + PANEL_IN;
  panel.out = 0;
  panel.from = from;
  panel.to = to;
  panel.step = index;
  panel.line = -1;
  panel.lineTimer = 0;
  panel.ahead = false;
  panel.lines.length = 0;
  const lines = Array.isArray(step.lines) ? step.lines : [];
  for (let k = 0; k < lines.length; k++) {
    const voice = lines[k].voice;
    panel.lines.push({
      text: text('cs.' + currentId() + '.' + index + '.' + k, lines[k].text),
      at: numberOr(lines[k].at, 0),
      voice: typeof voice === 'string' ? voice : null,
    });
  }
  Panels.prepare([panel.art]);
}
// Where the painting sits now. [center x, center y, zoom] with x, y in 0..1 becomes Panels.draw's
// -1..1 pan, held inside the painting's spare margin so its edge never shows.
const pan = { x: 0, y: 0, zoom: 1 };
/**
 * Where a painting sits at a point of its pan.
 * @param {{ from: number[] | null, to: number[] | null }} panState the painting's pan: start and end, or none
 * @param {number} progress how far through the pan, 0 to 1
 * @returns {{ x: number, y: number, zoom: number }} Panels.draw's pan and zoom: one object, reused by every call
 */
function panPos(panState, progress) {
  const from = panState.from,
    to = panState.to;
  let cx = 0.5,
    cy = 0.5,
    zoom = 1;
  if (from && to) {
    const eased = ease.inOut(progress);
    cx = from[0] + (to[0] - from[0]) * eased;
    cy = from[1] + (to[1] - from[1]) * eased;
    zoom = numberOr(from[2], 1) + (numberOr(to[2], 1) - numberOr(from[2], 1)) * eased;
  }
  if (!(zoom >= 0.8)) zoom = 0.8;
  const panX = Math.max(0, (Panels.width * zoom - VIEW_WIDTH) / (2 * MARGIN_X * zoom)),
    panY = Math.max(0, (Panels.height * zoom - VIEW_HEIGHT) / (2 * MARGIN_Y * zoom));
  pan.x = clamp((cx - 0.5) * PAN_PER_CENTER, -panX, panX);
  pan.y = clamp((cy - 0.5) * PAN_PER_CENTER, -panY, panY);
  pan.zoom = zoom;
  return pan;
}

/**
 * Starts a step: its state part and its presentation.
 * @param {ReadonlyArray<CutsceneStep>} steps the running cutscene's steps
 * @param {number} index the index of the step to start
 * @returns {number} seconds the step holds the scene: 0 none, -1 until its dialogue ends
 */
function beginStep(steps, index) {
  const step = steps[index];
  const where = 'step ' + index,
    kind = step.do; // a script's `do` that none of the cases names reaches the default branch, which logs it
  switch (kind) {
    case 'letterbox': {
      const duration = numberOr(step.duration, 0.5);
      Post.letterbox(step.on === true, duration);
      return duration;
    }
    case 'wait':
      return numberOr(step.duration, 0);
    case 'camera': {
      const zoom = numberOr(step.zoom, 1) > 0 ? numberOr(step.zoom, 1) : 1,
        duration = numberOr(step.duration, 0),
        spot = point(step.to, where),
        room = Play.room;
      // The camera never shows past the room's edge: the follow camera's rule, for the zoom asked.
      const x = room ? clampAxis(spot.x, room.width * TILE, VIEW_WIDTH / zoom) : spot.x,
        y = room ? clampAxis(spot.y, room.height * TILE, VIEW_HEIGHT / zoom) : spot.y;
      const easing = EASES[step.ease ?? 'inOut'];
      Camera.panTo(x, y, duration, typeof easing === 'function' ? easing : ease.inOut);
      Camera.zoomTo(zoom, duration);
      return duration;
    }
    case 'say':
      sayDone = false;
      Dialogue.start(step.dialogue, {
        onEnd() {
          sayDone = true;
        },
      });
      return sayDone ? 0 : -1;
    case 'caption':
      caption.on = true;
      caption.text = text('cs.' + currentId() + '.' + index, step.text);
      caption.elapsed = 0;
      caption.duration = numberOr(step.duration, 3);
      caption.end = caption.duration;
      caption.voice = typeof step.voice === 'string' ? step.voice : null;
      caption.step = index;
      if (caption.voice !== null) {
        Voice.play(caption.voice, { last: !spokenLater(steps, index, -1) });
      }
      return caption.duration;
    case 'title':
      card.on = true;
      card.text = text('cs.' + currentId() + '.' + index, step.text);
      card.subtitle =
        typeof step.subtitle === 'string' ? text('cs.' + currentId() + '.' + index + '.s', step.subtitle) : '';
      card.elapsed = 0;
      card.duration = numberOr(step.duration, 2.5);
      Sfx.play('cs_title');
      return card.duration;
    case 'shake':
      Camera.shake(numberOr(step.amount, 0.5));
      return 0;
    case 'flash':
      Post.flash(
        typeof step.color === 'string' ? step.color : '#ffffff',
        numberOr(step.alpha, 0.6),
        numberOr(step.duration, 0.3),
      );
      return 0;
    case 'sfx':
      Sfx.play(step.id);
      return 0;
    case 'music':
      Music.play(step.id === undefined ? null : step.id, { fade: numberOr(step.fade, 1.2) });
      return 0;
    case 'fade': {
      const duration = numberOr(step.duration, 0);
      Post.fade(numberOr(step.alpha, 0), duration, typeof step.color === 'string' ? step.color : '#000');
      return duration;
    }
    case 'fx': {
      const spot = point(step.at, where);
      Particles.emit(step.id, spot.x, spot.y);
      return 0;
    }
    case 'panel':
      showPanel(step, index);
      if (index > 0 || !(current && current.panels)) Sfx.play('page_turn');
      return panel.duration;
    case 'actor':
      return actorStep(step, where, true);
    case 'flag':
      Flags.set(step.set);
      return 0;
    default:
      Log.error('cutscene "' + currentId() + '" ' + where + ': unknown step "' + String(kind).slice(0, 20) + '"');
      return 0;
  }
}

/**
 * Starts a cutscene: the runner's state, the play mode and the overlay, and its first steps.
 * @param {CutsceneRequest} request the request
 */
function begin(request) {
  const definition = Registry.get('cutscene', request.id);
  if (!definition) return; // never: play() asks only for a cutscene it found, and the registry keeps what it holds
  const panels = definition.kind === 'panels';
  /** @type {CutsceneStep[]} */
  let steps = [];
  if (panels) {
    if (Array.isArray(definition.panels)) {
      steps = definition.panels.map(
        /**
         * A painting as a `panel` step.
         * @param {CutscenePanel} step the painting
         * @returns {CutsceneStep} the step
         */
        function (step) {
          return { do: 'panel', art: step.art, duration: step.duration, pan: step.pan, lines: step.lines };
        },
      );
    }
  } else if (Array.isArray(definition.steps)) steps = definition.steps;
  current = {
    id: request.id,
    definition,
    steps,
    panels,
    stepIndex: -1,
    elapsed: 0,
    wait: 0,
    age: 0,
    onEnd: request.onEnd,
  };
  Cutscene.active = request.id;
  hold = 0;
  sayDone = false;
  caption.on = false;
  card.on = false;
  panel.on = false;
  panel.previous = '';
  panel.out = 0;
  if (State.active && !pushed) {
    pushed = true;
    Play.pushMode('cutscene');
  }
  Camera.lock(true);
  UI.open('cutscene');
  if (panels && typeof definition.music === 'string') {
    Music.play(definition.music);
    roomMusic = false;
  }
  credits = false;
  Events.emit('cutscene:start', { id: request.id });
  run(); // the first steps begin in the same step as the request
  // The credits: the `credits` screen shows the lines when the build has one; else they are captions.
  if (current && current.id === 'cs_credits' && Registry.has('screen', 'credits') && panel.on) {
    credits = UI.open('credits', {
      lines: panel.lines.map(function (lineText) {
        return { text: lineText.text, at: lineText.at };
      }),
      duration: panel.duration,
    });
  }
}
// Begins steps until one holds the scene, or the list ends.
function run() {
  let guard = 0;
  while (current && guard++ < 200) {
    if (current.stepIndex >= 0 && current.wait !== 0) return;
    current.stepIndex++;
    if (current.stepIndex >= current.steps.length) {
      finish(false);
      return;
    }
    const step = current.steps[current.stepIndex];
    const wait = beginStep(current.steps, current.stepIndex);
    if (!current) return;
    current.elapsed = 0;
    current.wait = step.wait === false && wait > 0 ? 0 : wait; // `wait: false`: its presentation goes on, the scene does too
  }
}
/**
 * The one ending, watched or skipped (ARCHITECTURE 3.21).
 * @param {boolean} skipped true when the cutscene was skipped
 */
function finish(skipped) {
  const was = current;
  if (!was) return; // the runner and skip() call it only during a cutscene
  if (skipped) Voice.stop();
  for (const actor of actors.values()) settle(actor);
  if (Dialogue.active) Dialogue.abort();
  caption.on = false;
  card.on = false;
  panel.on = false;
  panel.previous = '';
  panel.out = 0;
  Camera.reset();
  Camera.snap(); // unlocked, zoom 1, on the hero
  Time.setScale(1, 0);
  Post.reset();
  for (const actor of Array.from(actors.values())) if (!actor.keep) dropActor(actor);
  if (Flags.known('cs.' + was.id)) Flags.set('cs.' + was.id);
  if (credits) {
    UI.close('credits');
    credits = false;
  }
  UI.close('cutscene');
  if (pushed) {
    pushed = false;
    Play.popMode('cutscene');
  }
  if (was.panels) {
    Post.fade(1, 0);
    Post.fade(0, 0.5);
    if (typeof was.definition.music === 'string') roomMusic = true;
  }
  current = null;
  Cutscene.active = null;
  Events.emit('cutscene:end', { id: was.id, skipped: skipped === true });
  if (typeof was.onEnd === 'function') {
    try {
      was.onEnd();
    } catch (error) {
      Log.error('onEnd of cutscene "' + was.id + '" failed: ' + messageOf(error), error);
    }
  }
  // The credits follow the ending, after the ending's own onEnd (the boss's rewards and the autosave).
  if (was.id === 'cs_ending' && Registry.has('cutscene', 'cs_credits')) Cutscene.play('cs_credits');
  const waiting = current ? undefined : queue.shift();
  if (waiting) begin(waiting);
  // A panel cutscene brought its own music: the room's returns now, unless the next one brings its own too.
  // begin() above may have started the next cutscene, so `current` is read again here.
  const next = /** @type {CutsceneRun | null} */ (current);
  if (roomMusic && Play.room && !(next && next.panels && typeof next.definition.music === 'string')) {
    roomMusic = false;
    if (!Boss.active) Music.play(Play.room.properties.music);
  }
}
/**
 * Runs a cutscene's onEnd, logging rather than throwing when it fails.
 * @param {(() => void) | null} fn the onEnd, or null for none
 */
function done(fn) {
  if (typeof fn === 'function') {
    try {
      fn();
    } catch (error) {
      Log.error('a cutscene onEnd failed: ' + messageOf(error), error);
    }
  }
}

/** The cutscene runner. */
export const Cutscene = {
  /** @type {string | null} the id of the cutscene that is running, or null */
  active: null,
  /**
   * Plays a cutscene: enters the 'cutscene' play mode and sets the flag cs.<id> when it ends. While another cutscene
   * runs, the request waits its turn (up to QUEUE_MAX). onEnd always runs: at the end, or at once when the cutscene
   * is not in this build, will not play again, or the queue is full.
   * @param {string} id the cutscene's registry id
   * @param {{ onEnd?: () => void, once?: boolean }} [options] once: do nothing when flag cs.<id> is set, or the same
   *   cutscene is running or waiting
   * @returns {boolean} true when it will play, now or after the queue
   */
  play(id, options) {
    const settings = options || {},
      onEnd = typeof settings.onEnd === 'function' ? settings.onEnd : null;
    const definition = Registry.get('cutscene', id);
    if (!definition) {
      Log.missing('cutscene', String(id));
      done(onEnd);
      return false;
    }
    if (settings.once === true) {
      let repeat = Flags.get('cs.' + id) || (current !== null && current.id === id);
      for (let i = 0; i < queue.length; i++) if (queue[i].id === id) repeat = true;
      if (repeat) {
        done(onEnd);
        return false;
      }
    }
    const request = { id, onEnd };
    if (current) {
      if (queue.length >= QUEUE_MAX) {
        Log.warn('cutscene queue is full, "' + id + '" was dropped');
        done(onEnd);
        return false;
      }
      queue.push(request);
      return true;
    }
    begin(request);
    return true;
  },
  /**
   * Skips the running cutscene, leaving the game exactly as watching would. Holding the `skip` action calls it too.
   */
  skip() {
    if (!current) return;
    const steps = current.steps;
    // The step in flight: a dialogue has set the flags of the lines it showed; set the rest.
    const inFlight = current.stepIndex >= 0 && current.stepIndex < steps.length ? steps[current.stepIndex] : null;
    if (inFlight !== null && inFlight.do === 'say') {
      Dialogue.abort();
      Dialogue.applySets(inFlight.dialogue);
    }
    for (let i = current.stepIndex + 1; i < steps.length && current; i++) stateOf(steps[i], i);
    if (current) {
      current.stepIndex = steps.length;
      finish(true);
    }
  },
  /**
   * An actor spawned by the running cutscene, or one a cutscene left in the room with `keep`.
   * @param {string} id the actor's id in the cutscene
   * @returns {import('./entities.js').Entity | null} its entity, or null
   * @testSeam
   */
  actor(id) {
    const actor = actors.get(id);
    return actor ? actor.entity : null;
  },
  /**
   * Runs the cutscene for one play step, in every mode (ARCHITECTURE 2.5 step 4): its steps, the paintings, the
   * captions, the name card and the held skip.
   * @param {number} unscaledDt unscaled step length in seconds, so slow motion does not slow a cutscene
   */
  update(unscaledDt) {
    if (Boss.active) {
      bossAt.x = Boss.active.entity.x;
      bossAt.y = Boss.active.entity.y;
      bossAt.has = true;
    }
    if (!current) {
      // (The same, for a panel cutscene that ended before there was a room.)
      if (roomMusic && Play.room) {
        roomMusic = false;
        if (!Boss.active) Music.play(Play.room.properties.music);
      }
      // A name card shown on its own (Cutscene.card): it runs out while play goes on.
      if (card.on && !UI.pausing) {
        card.elapsed += unscaledDt;
        if (card.elapsed >= card.duration - TIME_EPSILON) {
          card.on = false;
          UI.close('cutscene');
        }
      }
      if (voicePaused) {
        voicePaused = false;
        Voice.resume();
      }
      return;
    }
    // The pause menu holds the narration where it is, and lets it go on when it closes.
    if (UI.pausing !== voicePaused) {
      voicePaused = UI.pausing;
      if (voicePaused) Voice.pause();
      else Voice.resume();
    }
    if (UI.pausing) return;
    if (!UI.modal) {
      if (Input.pressed('pause')) {
        Cue.screen('pause');
        return;
      }
      const held = Math.max(Input.held('skip'), Dialogue.active ? Input.held('confirm') : 0);
      hold = held;
      if (held >= SKIP_HOLD) {
        hold = 0;
        Cutscene.skip();
        return;
      }
      // A tap moves on from a panel early (never from the credits).
      if (
        Input.pressed('skip') &&
        panel.on &&
        current.stepIndex < current.steps.length &&
        current.steps[current.stepIndex].do === 'panel' &&
        !credits
      ) {
        current.elapsed = current.wait;
        Voice.stop();
      }
    }
    current.age += unscaledDt;
    if (caption.on) {
      caption.elapsed += unscaledDt;
      // A narrated caption: while its voice is still to be heard it stays fully shown (its end is kept a fade's
      // length ahead), up to duration + VOICE_WAIT. Its step, when it holds the scene, ends with it.
      if (caption.voice !== null && caption.end < caption.duration + VOICE_WAIT && Voice.busy(caption.voice)) {
        const end = Math.min(caption.duration + VOICE_WAIT, caption.elapsed + FADE);
        if (end > caption.end) {
          caption.end = end;
          if (current.stepIndex === caption.step && current.wait > 0) current.wait = end;
        }
      }
      if (caption.elapsed >= caption.end - TIME_EPSILON) caption.on = false;
    }
    if (card.on) {
      card.elapsed += unscaledDt;
      if (card.elapsed >= card.duration - TIME_EPSILON) card.on = false;
    }
    if (panel.on) {
      panel.elapsed += unscaledDt;
      panel.lineTimer += unscaledDt;
      // Once the cross-fade is over the painting before is not needed: paint the next one ahead of its turn.
      if (!panel.ahead && panel.elapsed >= PANEL_IN) {
        panel.ahead = true;
        panel.previous = '';
        // Every step of a panel cutscene is a `panel` step (begin makes them so).
        const next =
          current.panels && current.stepIndex + 1 < current.steps.length ? current.steps[current.stepIndex + 1] : null;
        if (next !== null && next.do === 'panel') Panels.prepare([String(next.art), panel.art]);
      }
      // The line clock. A narrated line whose voice is still to be heard holds it at the next line, or at the
      // painting's end (which is counted on this clock: the step's time grows by what is held), at most VOICE_WAIT.
      let lineDt = unscaledDt;
      const currentLine = panel.line >= 0 ? panel.lines[panel.line] : null;
      if (currentLine && currentLine.voice && panel.held < VOICE_WAIT && Voice.busy(currentLine.voice)) {
        const next = panel.line + 1 < panel.lines.length ? panel.lines[panel.line + 1].at : panel.duration;
        if (panel.lineTime + unscaledDt >= next - TIME_EPSILON) {
          const wait = Math.min(unscaledDt, VOICE_WAIT - panel.held);
          panel.held += wait;
          lineDt = unscaledDt - wait;
          if (
            current.stepIndex < current.steps.length &&
            current.steps[current.stepIndex].do === 'panel' &&
            current.wait > 0
          ) {
            current.wait += wait;
          }
        }
      }
      panel.lineTime += lineDt;
      let lineIndex = -1;
      for (let k = 0; k < panel.lines.length; k++) if (panel.lines[k].at <= panel.lineTime) lineIndex = k;
      if (lineIndex !== panel.line) {
        panel.line = lineIndex;
        panel.lineTimer = 0;
        panel.held = 0;
        const lineVoice = lineIndex >= 0 ? panel.lines[lineIndex].voice : null;
        if (lineVoice) Voice.play(lineVoice, { last: !spokenLater(current.steps, panel.step, lineIndex) });
      }
    } else if (panel.out > 0) panel.out -= unscaledDt;
    for (const actor of actors.values()) {
      const tween = actor.tween;
      if (!tween) continue;
      tween.elapsed += unscaledDt;
      const progress = tween.elapsed >= tween.duration ? 1 : ease.inOut(tween.elapsed / tween.duration);
      actor.entity.px = actor.entity.x;
      actor.entity.py = actor.entity.y;
      actor.entity.x = tween.x0 + (tween.x1 - tween.x0) * progress;
      actor.entity.y = tween.y0 + (tween.y1 - tween.y0) * progress;
      if (tween.elapsed >= tween.duration) settle(actor);
    }
    // The step that holds the scene.
    if (current.wait < 0) {
      if (sayDone) current.wait = 0;
    } else if (current.wait > 0) {
      current.elapsed += unscaledDt;
      if (current.elapsed >= current.wait - TIME_EPSILON) {
        // A panel inside a scene fades away while the scene goes on; in a panel cutscene the next one fades in over it.
        if (current.steps[current.stepIndex].do === 'panel' && !current.panels) {
          panPos(panel, 1);
          panel.panX = pan.x;
          panel.panY = pan.y;
          panel.zoom = pan.zoom;
          panel.previous = panel.art;
          panel.on = false;
          panel.out = PANEL_OUT;
        }
        current.wait = 0;
      }
    }
    if (current.wait === 0) run();
  },
  /**
   * Shows a name card on its own, with no cutscene and no change of mode, so play goes on under it: a boss met again
   * (ARCHITECTURE 3.18). Does nothing while a cutscene plays, because its own `title` step owns the card then. This
   * is the 'card' cue.
   * @param {string} title the card's main line, already translated
   * @param {string} [subtitle] the smaller line under it
   * @param {number} [duration] seconds on screen; 1 when left out
   * @returns {boolean} true when the card is shown
   */
  card(title, subtitle, duration) {
    if (current || typeof title !== 'string' || !title) return false;
    card.on = true;
    card.text = title;
    card.subtitle = typeof subtitle === 'string' ? subtitle : '';
    card.elapsed = 0;
    card.duration = numberOr(duration, 1);
    UI.open('cutscene');
    return true;
  },
  /**
   * Whether a name card shown on its own (see card) is up now, over play. The HUD holds the room's name back while it
   * is, because both sit at the top center of the view.
   * @returns {boolean} true while such a card is on screen
   */
  cardOverPlay() {
    return card.on && !current;
  },
  /**
   * Draws the overlay: paintings, captions, the name card and the skip mark. The UI draws it as the screen
   * `cutscene`.
   * @param {CanvasRenderingContext2D} ctx the view's context
   */
  draw(ctx) {
    if (!current) {
      if (card.on) drawCard(ctx);
      return;
    }
    if (current.panels) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    }
    if (panel.on) {
      const alpha = panel.elapsed >= PANEL_IN ? 1 : panel.elapsed / PANEL_IN;
      if (panel.previous && alpha < 1) Panels.draw(ctx, panel.previous, panel.panX, panel.panY, panel.zoom, 1);
      const view = panPos(panel, panel.duration > 0 ? Math.min(1, panel.elapsed / panel.duration) : 1);
      Panels.draw(ctx, panel.art, view.x, view.y, view.zoom, alpha);
      if (panel.line >= 0 && !credits) {
        line(ctx, panel.lines[panel.line].text, Math.min(1, panel.lineTimer / FADE));
      }
    } else if (panel.out > 0 && panel.previous) {
      Panels.draw(ctx, panel.previous, panel.panX, panel.panY, panel.zoom, panel.out / PANEL_OUT);
    }
    if (caption.on) {
      const fadeIn = caption.elapsed / FADE,
        fadeOut = (caption.end - caption.elapsed) / FADE;
      line(ctx, caption.text, Math.min(1, fadeIn, fadeOut));
    }
    if (card.on) drawCard(ctx);
    // The skip mark: shown for the first seconds, and while the key is held.
    if (hold > 0 || current.age < 3) {
      ctx.globalAlpha = hold > 0 ? 1 : clamp(3 - current.age, 0, 0.7);
      const x = VIEW_WIDTH - 196,
        y = 24; // inside the upper letterbox bar
      Widgets.keyHint(ctx, Dialogue.active ? 'confirm' : 'skip', x, y, translate('sys.cs.skip'));
      if (hold > 0) {
        ctx.strokeStyle = Palette.ui.gold;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x - 18, y, 9, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, hold / SKIP_HOLD));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  },
  /**
   * A copy of the cutscene's state, for the debug API and tests.
   * @returns {{ active: string | null, step: number, steps: number, queued: number, caption: string | null,
   *   title: string | null, sub: string | null, panel: string | null, hold: number,
   *   actors: { id: string, sprite: string, x: number, y: number, facing: number, keep: boolean }[] }} the running
   *   cutscene and step, the requests waiting, what is on screen, seconds skip has been held, and the actors sorted
   *   by id
   */
  snapshot() {
    const list = [];
    for (const actor of actors.values()) {
      list.push({
        id: actor.id,
        sprite: actor.sprite,
        x: actor.entity.x,
        y: actor.entity.y,
        facing: actor.entity.facing,
        keep: actor.keep,
      });
    }
    list.sort(function (left, right) {
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    });
    /** @type {string | null} */
    let shown = null; // the caption, or the painting's current line
    if (caption.on) shown = caption.text;
    else if (panel.on && panel.line >= 0) shown = panel.lines[panel.line].text;
    return {
      active: Cutscene.active,
      step: current ? current.stepIndex : -1,
      steps: current ? current.steps.length : 0,
      queued: queue.length,
      caption: shown,
      title: card.on ? card.text : null,
      sub: card.on ? card.subtitle : null,
      panel: panel.on ? panel.art : null,
      hold,
      actors: list,
    };
  },
};

/**
 * Draws one narration line at the bottom of the view.
 * @param {CanvasRenderingContext2D} ctx the context
 * @param {string} lineText the line; nothing is drawn for ''
 * @param {number} alpha how far it has faded in; nothing is drawn at 0 or below
 */
function line(ctx, lineText, alpha) {
  if (!lineText || alpha <= 0) return;
  const lines = TextDraw.wrap(lineText, CAPTION, 780).length,
    height = lines * 28,
    y = VIEW_HEIGHT - 16 - height; // one line sits inside the lower letterbox bar
  ctx.globalAlpha = Math.min(1, alpha) * 0.5;
  ctx.fillStyle = '#000';
  ctx.fillRect(VIEW_WIDTH / 2 - 410, y - 8, 820, height + 14);
  ctx.globalAlpha = Math.min(1, alpha);
  TextDraw.rich(ctx, lineText, VIEW_WIDTH / 2, y, CAPTION, 780);
  ctx.globalAlpha = 1;
}

/**
 * Draws the title card, fading it in and out.
 * @param {CanvasRenderingContext2D} ctx the context
 */
function drawCard(ctx) {
  const fade = Math.min(0.35, card.duration / 4);
  const alpha = clamp(Math.min(card.elapsed / fade, (card.duration - card.elapsed) / fade), 0, 1);
  ctx.globalAlpha = alpha;
  const width =
    Math.max(TextDraw.measure(card.text, TITLE), card.subtitle ? TextDraw.measure(card.subtitle, SUBTITLE) : 0) + 60;
  ctx.fillStyle = Palette.ui.brassLight;
  ctx.fillRect((VIEW_WIDTH - width) / 2, 118, width, 1.5);
  ctx.fillRect((VIEW_WIDTH - width) / 2, card.subtitle ? 214 : 182, width, 1.5);
  TextDraw.draw(ctx, card.text, VIEW_WIDTH / 2, 152, TITLE);
  if (card.subtitle) TextDraw.draw(ctx, card.subtitle, VIEW_WIDTH / 2, 194, SUBTITLE);
  ctx.globalAlpha = 1;
}

// The overlay is a screen of the kernel's own: above the HUD, below the dialogue box and the menus.
UI.define('cutscene', {
  modal: false,
  pause: false,
  draw(ctx) {
    Cutscene.draw(ctx);
  },
});

let installed = false;
/**
 * Binds the runner to the game: the 'cutscene' and 'card' cues, which bosses and room triggers use (the relic
 * cutscenes are played by the trigger round each relic chest, never from here), and the 'cutscene.update' cue that
 * Play runs every step. Leaving the room or the play scene drops the cutscene. Boot calls this once (src/main.js); a
 * second call does nothing.
 */
export function install() {
  if (installed) return;
  installed = true;
  Cue.bind('cutscene', function (id, onEnd) {
    Cutscene.play(id, { onEnd });
  });
  Cue.bind('cutscene.update', function (unscaledDt) {
    Cutscene.update(unscaledDt);
  });
  Cue.bind('card', function (title, subtitle, duration) {
    return Cutscene.card(title, subtitle, duration);
  });
  // The room is left under a cutscene (a load from the pause menu), or the play scene ends (quit to title):
  // the cutscene is dropped and nothing of it is applied. Actors left with `keep` go with the room, and so
  // does the place its boss was last seen. (A boss room's intro starts after the old room has gone.)
  Events.on('room:leave', drop);
  Events.on('scene:change', function (payload) {
    if (payload.to !== 'play') drop();
  });
}
// Drops the running cutscene and the queue without applying anything of them.
function drop() {
  Voice.stop(); // the narrator never talks on into the next room or the title
  queue.length = 0;
  actors.clear();
  bossAt.has = false;
  roomMusic = false;
  hold = 0;
  if (!current) {
    if (card.on) {
      card.on = false;
      UI.close('cutscene');
    }
    return;
  }
  current = null;
  Cutscene.active = null;
  if (Dialogue.active) Dialogue.abort();
  if (credits) {
    credits = false;
    UI.close('credits');
  }
  UI.close('cutscene');
  if (pushed) {
    pushed = false;
    Play.popMode('cutscene');
  }
  caption.on = false;
  card.on = false;
  panel.on = false;
  panel.previous = '';
  panel.out = 0;
  Camera.reset();
  Post.reset();
  Time.setScale(1, 0);
}
