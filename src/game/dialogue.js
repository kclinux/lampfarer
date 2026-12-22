// Dialogue runner (ARCHITECTURE 3.21, 4.2). One dialogue at a time. The `dialogue` screen draws Dialogue.view; this
// file owns the lines, the typewriter, the flags and the choices.
//
// Input (context 'dialogue'): confirm finishes the line that is typing, then goes on, or picks the
// highlighted choice. up / down move the highlight. cancel only finishes the typing.
import { Registry } from '../core/registry.js';
import { Events } from '../core/events.js';
import { Input } from '../core/input.js';
import { Log, messageOf } from '../core/errors.js';
import { Options } from '../core/options.js';
import { Cue } from '../core/cue.js';
import { Strings, translate, format } from '../core/strings.js';
import { Sfx } from '../audio/sfx.js';
import { Voice } from '../audio/voice.js';
import { UI } from '../ui/ui.js';
import { State } from './state.js';
import { Flags, Condition } from './flags.js';
import { Play } from './play.js';

/** @type {Readonly<Record<string, number>>} typewriter characters per second, by the text speed option */
const CHARACTERS_PER_SECOND = { slow: 30, normal: 45, fast: 70 };
/** @type {Readonly<Record<string, string>>} a choice's `to` that opens a screen instead of another dialogue */
const SCREENS = { '@smith': 'smith', '@board': 'board', '@ring': 'ring' };

/**
 * The dialogue in play: its id and definition (as the registry holds it), the line shown, what to call at the end
 * and the NPC who speaks.
 * @typedef {{ id: string, definition: import('../core/registry.js').DialogueDefinition, lineIndex: number, onEnd: (() => void) | null,
 *   npc: string | null }} Talk
 */
/** @type {Talk | null} */
let currentTalk = null;
/**
 * The dialogue in play, for lineDone() and show(), which run only during one.
 * @returns {Talk} current
 */
function talk() {
  return /** @type {Talk} */ (currentTalk);
}
let len = 0; // visible characters of the line (emphasis marks do not count)
let carry = 0; // typewriter position, with its fraction
let blip = 0; // characters since the last typing sound; one sound per three characters
let pushed = false; // this runner put the play mode 'dialogue' on

/** @type {{ speakerKey: string, speakerId: string, text: string, shown: number, done: boolean, choices: string[] | null, choiceIndex: number }} */
const view = { speakerKey: '', speakerId: '', text: '', shown: 0, done: false, choices: null, choiceIndex: 0 };

/**
 * Visible characters of a line: the `*` emphasis marks are not drawn, so they do not count.
 * @param {string} line the line's text
 * @returns {number} its characters less its emphasis marks
 */
function visible(line) {
  let count = 0;
  for (let i = 0; i < line.length; i++) if (line.charCodeAt(i) !== 42) count++;
  return count;
}
/**
 * Sets every flag in a line's or a choice's `set` list.
 * @param {unknown} list the flag names; anything but a list sets nothing
 */
function setAll(list) {
  if (Array.isArray(list)) for (let i = 0; i < list.length; i++) Flags.set(list[i]);
}
// Shows the whole line at once and, when it offers a choice, fills view.choices with the resolved texts.
function lineDone() {
  view.shown = len;
  view.done = true;
  carry = len;
  const current = talk();
  const line = current.definition.lines[current.lineIndex];
  if (Array.isArray(line.choice) && line.choice.length) {
    const out = [];
    for (let choice = 0; choice < line.choice.length; choice++) {
      out.push(
        format(
          Strings.resolve(
            'dlg.' + current.id + '.' + current.lineIndex + '.c' + choice,
            String(line.choice[choice].text),
          ),
        ),
      );
    }
    view.choices = out;
    view.choiceIndex = 0;
  }
}
/**
 * Starts typing a line: speaker, text, the line's flags, its voice and the `dialogue:line` event.
 * @param {number} index the line's index
 */
function show(index) {
  const current = talk();
  const line = current.definition.lines[index];
  current.lineIndex = index;
  const who =
    typeof line.speaker === 'string'
      ? line.speaker
      : typeof current.definition.speaker === 'string'
        ? current.definition.speaker
        : '';
  view.speakerId = who;
  // The narrator has a name plate only if the story gives one.
  view.speakerKey = who && (who !== 'narrator' || Strings.has('name.narrator')) ? 'name.' + who : '';
  view.text = format(Strings.resolve('dlg.' + current.id + '.' + index, String(line.text)));
  view.choices = null;
  view.choiceIndex = 0;
  len = visible(view.text);
  carry = 0;
  blip = 0;
  view.shown = 0;
  view.done = false;
  setAll(line.set); // when the line is first shown (ARCHITECTURE 3.21)
  if (typeof line.voice === 'string') Voice.play(line.voice);
  Events.emit('dialogue:line', { id: current.id, index, speaker: who });
  if (Options.get('textSpeed') === 'instant' || len === 0) lineDone();
}
/**
 * Starts a dialogue from its first line and emits `dialogue:start`.
 * @param {string} id the dialogue's registry id
 * @param {Talk['definition']} definition its definition, with at least one line
 * @param {(() => void) | null} onEnd what to call when it ends
 * @param {string | null} npc the NPC who speaks, if any
 */
function begin(id, definition, onEnd, npc) {
  currentTalk = { id, definition, lineIndex: 0, onEnd, npc };
  Events.emit('dialogue:start', { id, npc: npc || null });
  show(0);
}
/**
 * Ends the dialogue.
 * @param {string | null} then a screen id to open afterwards, or null
 */
function end(then) {
  const was = currentTalk;
  currentTalk = null;
  Dialogue.active = false;
  view.choices = null;
  if (UI.isOpen('dialogue')) UI.close('dialogue');
  Voice.stop();
  if (pushed) {
    pushed = false;
    Play.popMode('dialogue');
  }
  if (was) Events.emit('dialogue:end', { id: was.id });
  if (was && typeof was.onEnd === 'function') {
    try {
      was.onEnd();
    } catch (error) {
      Log.error('onEnd of dialogue "' + was.id + '" failed: ' + messageOf(error), error);
    }
  }
  if (then) UI.open(then);
}
/**
 * A dialogue's definition.
 * @param {string} id the dialogue's registry id
 * @returns {Talk['definition'] | null} the definition, or null (logged as missing) when it is unknown or has no lines
 */
function definitionOf(id) {
  const definition = Registry.get('dialogue', id);
  if (!definition || !Array.isArray(definition.lines) || definition.lines.length === 0) {
    Log.missing('dialogue', String(id));
    return null;
  }
  return definition;
}

/** The dialogue runner. */
export const Dialogue = {
  /** @type {boolean} true while a dialogue is open */
  active: false,
  /**
   * What the `dialogue` screen draws. speakerKey: a string key ('name.maren') or '' for no name plate; draw it with
   * translate(), which also puts the player's name in. `shown`: how many visible characters of `text` to draw
   * (Widgets.typed does it). `choices` is null until the line has finished typing.
   * @type {{ speakerKey: string, speakerId: string, text: string, shown: number, done: boolean,
   *   choices: string[] | null, choiceIndex: number }}
   */
  view,
  /**
   * Opens a dialogue: enters the 'dialogue' play mode and opens the screen. A dialogue already open ends first. The
   * music module lowers the music on `dialogue:start` and brings it back on `dialogue:end` (MUSIC.DUCK_DIALOGUE).
   * @param {string} id the dialogue's registry id
   * @param {{ onEnd?: () => void, npc?: string }} [options] onEnd runs when it ends; npc names who is speaking to the
   *   hero
   * @returns {boolean} false for an unknown id; onEnd still runs then, so nothing waits forever
   */
  start(id, options) {
    const settings = options || {};
    const definition = definitionOf(id);
    if (!definition) {
      if (typeof settings.onEnd === 'function') settings.onEnd();
      return false;
    }
    if (currentTalk) end(null); // one at a time: the old one ends first
    Dialogue.active = true;
    if (State.active && !pushed) {
      pushed = true;
      Play.pushMode('dialogue');
    }
    UI.open('dialogue');
    begin(id, definition, settings.onEnd || null, typeof settings.npc === 'string' ? settings.npc : null);
    return true;
  },
  /**
   * Talks to an NPC: starts the dialogue of its first talk rule whose `when` holds, and sets the flag talk.<npcId>.
   * @param {string} npcId the NPC's id, which names its talk rules
   * @returns {boolean} true when a dialogue started
   */
  talk(npcId) {
    const rules = Registry.get('talk', npcId);
    if (!Array.isArray(rules)) {
      Log.missing('talk', String(npcId));
      return false;
    }
    for (let i = 0; i < rules.length; i++) {
      if (!Condition.test(rules[i].when)) continue;
      const ok = Dialogue.start(rules[i].say, { npc: npcId });
      Flags.set('talk.' + npcId);
      return ok;
    }
    return false;
  },
  /** Finishes the line that is typing, or takes the highlighted choice, or goes to the next line, or ends. */
  advance() {
    if (!currentTalk) return;
    if (!view.done) {
      lineDone();
      return;
    }
    if (view.choices) {
      Dialogue.choose(view.choiceIndex);
      return;
    }
    if (currentTalk.lineIndex + 1 < currentTalk.definition.lines.length) show(currentTalk.lineIndex + 1);
    else end(null);
  },
  /**
   * Takes a choice: sets its flags, then opens its screen, goes on to its dialogue (keeping onEnd), or ends.
   * @param {number} index the choice's index; ignored when out of range or no choice is offered
   */
  choose(index) {
    if (!currentTalk || !view.choices || !(index >= 0 && index < view.choices.length)) return;
    const choices = currentTalk.definition.lines[currentTalk.lineIndex].choice;
    if (!choices) return; // never: view.choices is filled only from the choices of the line shown
    const choice = choices[index | 0];
    Sfx.play('ui_select');
    setAll(choice.set);
    const to = choice.to;
    if (typeof to === 'string' && SCREENS[to]) {
      end(SCREENS[to]);
      return;
    }
    if (typeof to === 'string') {
      const definition = definitionOf(to);
      if (definition) {
        const onEnd = currentTalk.onEnd,
          npc = currentTalk.npc;
        Events.emit('dialogue:end', { id: currentTalk.id });
        begin(to, definition, onEnd, npc);
        return;
      }
    }
    end(null);
  },
  /**
   * Sets every `set` flag of a dialogue without showing it, as the cutscene runner does when a scene is skipped.
   * A dialogue with a choice cannot be skipped this way, and that is logged as an error.
   * @param {string | undefined} id the dialogue's registry id (a step may leave it out)
   */
  applySets(id) {
    const definition = id === undefined ? undefined : Registry.get('dialogue', id);
    if (!definition || !Array.isArray(definition.lines)) {
      Log.missing('dialogue', String(id));
      return;
    }
    for (let i = 0; i < definition.lines.length; i++) {
      if (definition.lines[i].choice) Log.error('dialogue "' + id + '" has a choice and cannot be skipped over');
      setAll(definition.lines[i].set);
    }
  },
  /** Ends the dialogue at once without running onEnd, for a skipped cutscene, a scene change or a room left. */
  abort() {
    if (!currentTalk) return;
    currentTalk.onEnd = null;
    end(null);
  },
  /**
   * Types the line and reads the keys, once per play step in every mode (ARCHITECTURE 2.5 step 4). Paused while a
   * screen pauses the game; keys are left alone while a menu is on top.
   * @param {number} unscaledDt unscaled step length in seconds, so slow motion does not slow the text
   */
  update(unscaledDt) {
    if (!currentTalk || UI.pausing) return;
    if (!view.done) {
      const charactersPerSecond = CHARACTERS_PER_SECOND[Options.get('textSpeed')] || CHARACTERS_PER_SECOND.normal;
      carry += charactersPerSecond * unscaledDt;
      const shown = carry >= len ? len : Math.floor(carry);
      if (shown > view.shown) {
        view.shown = shown;
        blip += 1;
        if (blip >= 3) {
          blip = 0;
          Sfx.play('text_blip');
        }
      }
      if (shown >= len) lineDone();
    }
    if (UI.modal) return; // a menu has the keys
    if (view.choices) {
      const count = view.choices.length;
      if (Input.pressed('up')) {
        view.choiceIndex = (view.choiceIndex + count - 1) % count;
        Sfx.play('ui_move');
      } else if (Input.pressed('down')) {
        view.choiceIndex = (view.choiceIndex + 1) % count;
        Sfx.play('ui_move');
      }
    }
    if (Input.pressed('confirm')) {
      Input.consume('confirm');
      Dialogue.advance();
    } else if (Input.pressed('cancel') && currentTalk && !view.done) lineDone();
  },
  /**
   * A copy of the dialogue's state, for the debug API and tests.
   * @returns {{ active: boolean, id: string | null, index: number, npc: string | null, speakerId: string | null,
   *   speaker: string, text: string, shown: number, done: boolean, choices: string[] | null, choiceIndex: number }} the
   *   dialogue, its line, the speaker, the text and how much of it shows, and the choices
   */
  snapshot() {
    return {
      active: Dialogue.active,
      id: currentTalk ? currentTalk.id : null,
      index: currentTalk ? currentTalk.lineIndex : -1,
      npc: currentTalk ? currentTalk.npc : null,
      speakerId: view.speakerId,
      speaker: currentTalk && view.speakerKey ? translate(view.speakerKey) : '',
      text: currentTalk ? view.text : '',
      shown: view.shown,
      done: view.done,
      choices: view.choices ? view.choices.slice() : null,
      choiceIndex: view.choiceIndex,
    };
  },
};

let installed = false;
/**
 * Binds the runner to the game: Play runs the 'dialogue.update' cue every step, and a scene change away from play
 * or leaving the room drops any open dialogue. Boot calls this once (src/main.js); a second call does nothing.
 */
export function install() {
  if (installed) return;
  installed = true;
  Cue.bind('dialogue.update', function (unscaledDt) {
    Dialogue.update(unscaledDt);
  });
  // The play scene ends, or the room is left under a dialogue (a load from the pause menu): it is dropped.
  Events.on('scene:change', function (payload) {
    if (payload.to !== 'play') Dialogue.abort();
  });
  Events.on('room:leave', function () {
    Dialogue.abort();
  });
}
