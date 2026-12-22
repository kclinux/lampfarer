// Voice: optional narration files (ARCHITECTURE 3.10), the same pattern as music files: one
// HTMLAudioElement, volume through element.volume, never routed through Web Audio.
// This is the one place a voice file path is built, and only from an id in the registered list
// (defineVoiceIds in src/story/voice.js), as security rule S7 of ARCHITECTURE 7.1 requires. Missing files
// are silent. After VOICE.MAX_MISSES misses in a row the game stops looking for voice files for the session.
// The narrator is the anchor of the mix: everything else goes under it. When a narration file starts to sound the
// music goes down to VOICE.DUCK and the ambience to VOICE.BEDS over VOICE.ATTACK. When it ends, stops or fails they
// stay down for VOICE.HOLD, so they do not swell in the short gap to the next spoken part of the cutscene, and then
// come back over VOICE.RELEASE. A line that starts sounding within the hold keeps them down; a dialogue that opens
// within it takes the music from VOICE.DUCK to its own level (below). After a cutscene's last spoken part there is no
// gap to bridge: the cutscene runner says so (Voice.play's `last`: no narrated caption, narrated painting line or
// `say` step comes later in its steps), and when that line ends, stops or fails they start coming back over
// VOICE.RELEASE at once, with no hold. A line the pause menu or a hidden page holds is waiting, not over: the hold
// applies then. When the cutscene ends or is skipped they start coming back over VOICE.RELEASE at once. The effects
// go down to VOICE.EFFECTS with each line and come back over VOICE.RETURN when it stops, so the ring of a stinger
// played just before a line does not cover its words, and one that follows a line is heard in full.
// A dialogue's own duck (MUSIC.DUCK_DIALOGUE) is never undone from here: while a dialogue is open the dialogue owns
// the music's level. With no file nothing is ever lowered. The voice's own level is the element's volume, master times
// voice, and nothing else changes it.
import { Registry } from '../core/registry.js';
import { Options } from '../core/options.js';
import { Log } from '../core/errors.js';
import { Events } from '../core/events.js';
import { Platform } from '../core/platform/platform.js';
import { AudioSystem, hook } from './engine.js';
import { Sfx } from './sfx.js';
import { Music } from './music.js';
import { Ambience } from './ambience.js';

/**
 * MAX_MISSES: missing files in a row that end the probing for the session. While the narrator speaks: DUCK, the
 * music's level (-14 dB); BEDS, the ambience's (-8 dB); EFFECTS, the effects' (-16.5 dB). ATTACK: the seconds all
 * three take to go down when a line starts. HOLD and RELEASE: the seconds the music and the ambience stay down after a
 * line (not after a cutscene's last spoken part) and take to come back. RETURN: the seconds the effects take to come
 * back when a line stops; they do not wait.
 */
export const VOICE = Object.freeze({
  MAX_MISSES: 3,
  DUCK: 0.2,
  BEDS: 0.4,
  EFFECTS: 0.15,
  ATTACK: 0.1,
  HOLD: 4.5,
  RELEASE: 1,
  RETURN: 0.3,
});

/**
 * One move of the narrator's ducks: at a time, over `duration` seconds, the levels it moves to (only those it moves).
 * @typedef {{ at: number, duration: number, music?: number, beds?: number, effects?: number }} DuckMove
 */
/**
 * The ducks the narrator makes for one cutscene's narrated lines heard at given times, by the rule the live player
 * follows: the music and the ambience go down when a line starts sounding and come back over VOICE.RELEASE,
 * VOICE.HOLD after a line stops unless the next starts first, and as soon as the last line stops unless a dialogue
 * follows it; the effects go down with each line and come back when it stops. A dialogue after the last line is
 * bridged by the hold as the next line would be; once it opens it owns the music's level (MUSIC.DUCK_DIALOGUE),
 * which is not modelled here. For measuring a scene offline the way the game plays it.
 * @param {ReadonlyArray<readonly [number, number]>} lines one cutscene's narrated lines, each one's start and end in
 *   seconds, in order
 * @param {boolean} [dialogueAfter] true when a dialogue (a `say` step) comes after the last line in the cutscene
 *   (spokenLater in src/game/cutscene.js): the last line then holds like the others
 * @returns {DuckMove[]} each move, in order of time
 */
export function narrationDucks(lines, dialogueAfter = false) {
  /** @type {DuckMove[]} */
  const out = [];
  for (let k = 0; k < lines.length; k++) {
    if (k === 0 || lines[k][0] > lines[k - 1][1] + VOICE.HOLD) {
      out.push({ at: lines[k][0], music: VOICE.DUCK, beds: VOICE.BEDS, duration: VOICE.ATTACK });
    }
    out.push({ at: lines[k][0], effects: VOICE.EFFECTS, duration: VOICE.ATTACK });
    out.push({ at: lines[k][1], effects: 1, duration: VOICE.RETURN });
    const final = k === lines.length - 1;
    if (final && !dialogueAfter) out.push({ at: lines[k][1], music: 1, beds: 1, duration: VOICE.RELEASE });
    else if (final || lines[k + 1][0] > lines[k][1] + VOICE.HOLD) {
      out.push({ at: lines[k][1] + VOICE.HOLD, music: 1, beds: 1, duration: VOICE.RELEASE });
    }
  }
  return out.sort((left, right) => left.at - right.at);
}

/**
 * The path of a narration file (ARCHITECTURE 7.1, S7): the one place it is built.
 * @param {unknown} voiceId the value to look up; anything else than a registered voice id gives null
 * @returns {string|null} 'voice/<id>.mp3', or null for anything that is not a registered voice id
 */
export function voicePath(voiceId) {
  return typeof voiceId === 'string' && /^[a-z0-9_]{1,40}$/.test(voiceId) && Registry.has('voice', voiceId)
    ? 'voice/' + voiceId + '.mp3'
    : null;
}

/** @type {HTMLAudioElement | null} */
let audioElement = null;
/** @type {string | null} */
let playingId = null; // the id the element is loaded with
let misses = 0; // in a row
let off = false; // true after MAX_MISSES: no more probing this session
const gone = Object.create(null); // id -> true: this file is missing
let held = false; // Voice.pause() is in force (the pause menu): the line is waiting, not over
let refused = false; // the browser refused to play the loaded line (no gesture): it will not sound
let sounding = false; // the element has said 'playing' for this line and not stopped since
let dialogue = false; // a dialogue is open: it owns the music's duck
let ducked = false; // this module lowered the beds (the music too, unless a dialogue owns it)
let under = false; // this module lowered the effects: a line is sounding
let releaseAt = 0; // the platform time the beds come back; 0 while a line sounds or nothing is lowered
let lastLine = false; // the loaded line is its cutscene's last spoken part: no hold after it

// A settled play() needs nothing more: the element's own 'playing', 'pause', 'ended' and 'error' events keep the
// state above. A refused play() after a resume leaves the line paused, and busy() then reports it as over.
function quiet() {}
function volume() {
  return (Options.get('muted') ? 0 : Options.get('master')) * Options.get('voice');
}
// The beds go down when a narration file sounds (the music only while no dialogue owns it), and the effects with it.
function lower() {
  releaseAt = 0;
  if (!under) {
    under = true;
    Sfx.duck(VOICE.EFFECTS, VOICE.ATTACK);
  }
  if (ducked) return;
  ducked = true;
  if (!dialogue) Music.duck(VOICE.DUCK, VOICE.ATTACK);
  Ambience.duck(VOICE.BEDS, VOICE.ATTACK);
}
// They come back after the hold, or at once after a cutscene's last spoken part and when the cutscene ends.
function raise() {
  releaseAt = 0;
  if (!ducked) return;
  ducked = false;
  if (!dialogue) Music.duck(1, VOICE.RELEASE);
  Ambience.duck(1, VOICE.RELEASE);
}
// The line stopped sounding: the effects come back now; the beds after the hold, or now after a cutscene's last
// spoken part unless the pause menu or a hidden page holds it (then it is waiting, not over).
function silent() {
  sounding = false;
  if (under) {
    under = false;
    Sfx.duck(1, VOICE.RETURN);
  }
  if (!ducked) return;
  if (lastLine && !held && !AudioSystem.hidden) raise();
  else if (releaseAt === 0) releaseAt = Platform.now() + VOICE.HOLD;
}
/**
 * Marks a line's file as missing, and switches narration off after too many.
 * @param {string | null} id the line id
 */
function miss(id) {
  if (id === null || gone[id]) return;
  gone[id] = true;
  misses++;
  if (misses >= VOICE.MAX_MISSES) off = true;
  if (playingId === id) playingId = null;
  silent();
}
/**
 * Starts (or restarts) the loaded line `id` and sorts out a refusal: a rejection for a line that has been
 * replaced or stopped meanwhile is the next line's business; an abort (the next line, or a pause while it
 * loaded) is expected; no gesture yet keeps the line for the resume but holds no caption; anything else is a miss.
 * @param {string} id the line id
 */
function start(id) {
  if (!audioElement) return; // play() makes the element before it starts a line
  const promise = audioElement.play();
  if (!promise || !promise.then) return; // an older browser may return no Promise
  promise.then(quiet, function (err) {
    if (playingId !== id) return;
    if (err && err.name === 'AbortError') return;
    if (err && err.name === 'NotAllowedError') {
      refused = true;
      return;
    }
    miss(id);
  });
}
function element() {
  if (audioElement || typeof Audio === 'undefined') return audioElement;
  const audio = new Audio();
  audioElement = audio;
  audio.preload = 'auto';
  audio.addEventListener('error', function () {
    if (audio.error) miss(playingId);
    else silent();
  });
  audio.addEventListener('playing', function () {
    misses = 0;
    refused = false;
    sounding = true;
    if (playingId !== null) lower();
  });
  audio.addEventListener('pause', silent);
  audio.addEventListener('ended', silent);
  return audio;
}

/** The narrator: one audio element, one line at a time (ARCHITECTURE 3.10). */
export const Voice = {
  /**
   * Plays voice/<voiceId>.mp3 if the id is registered and the file is there; otherwise nothing is heard.
   * An unregistered id goes on the missing list. Replaces the line that was playing.
   * @param {string} voiceId a registered voice id
   * @param {{ last?: boolean }} [options] last: true when nothing spoken comes after the line in its cutscene (no
   *   narrated line, no dialogue): the music and the ambience then come back as soon as it stops, with no VOICE.HOLD
   *   (by default they hold)
   * @returns {void}
   */
  play(voiceId, options) {
    const path = voicePath(voiceId);
    if (path === null) {
      Log.missing('voice', String(voiceId).slice(0, 40));
      return;
    }
    if (off || gone[voiceId] || !AudioSystem.unlocked || AudioSystem.hidden) return;
    const lineElement = element();
    if (!lineElement) return;
    const id = voiceId;
    playingId = id;
    refused = false;
    held = false;
    silent(); // the line before is over; this one counts once it sounds
    lastLine = !!(options && options.last);
    lineElement.volume = volume();
    lineElement.src = path;
    start(id);
  },
  /**
   * Stops the line and unloads it. The beds come back after VOICE.HOLD, unless another line sounds first; at once
   * after a line played as its cutscene's last spoken part.
   */
  stop() {
    playingId = null;
    held = false;
    refused = false;
    silent();
    if (!audioElement) return;
    audioElement.pause();
    audioElement.removeAttribute('src');
    audioElement.load();
  },
  /** The pause menu opened: the line waits where it is. Does nothing when no line is loaded. */
  pause() {
    held = true;
    if (audioElement && playingId !== null && !audioElement.paused) audioElement.pause();
  },
  /**
   * The pause menu closed: the line goes on from where it waited. Not while the page is hidden (the page's own
   * resume does it then). Does nothing when no line is loaded or the line has ended.
   */
  resume() {
    held = false;
    if (audioElement && playingId !== null && audioElement.paused && !audioElement.ended && !AudioSystem.hidden) {
      start(playingId);
    }
  },
  /**
   * Whether the line is loaded and still to be heard: loading, playing, or held by a pause or a hidden page.
   * False once it has ended, failed, been stopped or replaced, or the browser refused to play it; always false
   * with no file. The cutscene runner holds a narrated caption or painting line on it.
   * @param {string} voiceId the voice id to ask about
   * @returns {boolean} true while that line is still to be heard
   */
  busy(voiceId) {
    return (
      !!audioElement &&
      playingId !== null &&
      playingId === voiceId &&
      !audioElement.ended &&
      !refused &&
      (!audioElement.paused || held || AudioSystem.hidden)
    );
  },
  /**
   * @returns {boolean} the element is playing a line now
   * @testSeam
   */
  get playing() {
    return !!audioElement && playingId !== null && !audioElement.paused && !audioElement.ended;
  },
  /** @returns {boolean} true once the game has stopped looking for voice files this session */
  get stopped() {
    return off;
  },
};

hook(function (what) {
  if (what === 'init') {
    Events.on('dialogue:start', function () {
      dialogue = true;
    }); // the dialogue's 0.45 replaces ours
    Events.on('dialogue:end', function () {
      dialogue = false;
      if (ducked) Music.duck(VOICE.DUCK, VOICE.ATTACK); // after the music's own 1: the narration still holds it
    });
    Events.on('cutscene:end', function () {
      if (!sounding) raise();
    });
  } else if (what === 'tick') {
    if (releaseAt > 0 && Platform.now() >= releaseAt) raise();
  } else if (what === 'volume') {
    if (audioElement) audioElement.volume = volume();
  } else if (what === 'suspend') {
    if (audioElement && playingId !== null) audioElement.pause();
  } else if (what === 'resume') {
    if (audioElement && playingId !== null && !held && audioElement.paused && !audioElement.ended) {
      const promise = audioElement.play();
      if (promise && promise.catch) promise.catch(quiet);
    }
  } else if (what === 'reset') {
    audioElement = null;
    playingId = null;
    misses = 0;
    off = false;
    for (const id in gone) delete gone[id];
    held = false;
    refused = false;
    sounding = false;
    dialogue = false;
    ducked = false;
    under = false;
    releaseAt = 0;
    lastLine = false;
  }
});
