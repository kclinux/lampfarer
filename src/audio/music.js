// Music. ARCHITECTURE 3.10. A track is a file beside the HTML if there is one, else the synthesized
// track with the same id. The file is looked for only when its track is first asked for.
//   File:  two HTMLAudioElements per track, cross-faded at the loop point, volume through element.volume.
//          Never routed through Web Audio (ARCHITECTURE 7.2).
//   Synth: the sequencer below loops a defineTrack score and schedules notes 0.25 s ahead from Music.update().
// ARCHITECTURE 7.1, S7: this is the one place a music file path is built, and only from an id found in TRACK_IDS.
import { TRACK_IDS, isOneOf } from '../core/const.js';
import { Registry } from '../core/registry.js';
import { Options } from '../core/options.js';
import { Events } from '../core/events.js';
import { Platform } from '../core/platform/platform.js';
import { Log, messageOf } from '../core/errors.js';
import { clamp, clampedNumber } from '../core/mathx.js';
import { AudioSystem, hook, isSample, makeRamp } from './engine.js';

/** The player's timings and default levels. */
export const MUSIC = Object.freeze({
  FADE: 1.2, // default cross-fade, seconds
  LOOKAHEAD: 0.25, // the sequencer schedules this far ahead
  LEAD: 0.03, // a new synth track starts this long after it is asked for
  LOOP_OVERLAP: 2.5, // a file's second element starts this long before the first ends
  PROBE_TIMEOUT: 4, // a file not playable after this long is given up
  DUCK_DIALOGUE: 0.45, // the music level while dialogue is open
  DUCK_DURATION: 0.3, // seconds a duck takes
  VOICE_REVERB: 0.1, // default reverb send of a track voice
});

/**
 * The path of a track's file (ARCHITECTURE 7.1, S7).
 * @param {string} trackId a track id
 * @returns {string|null} 'music/<id>.mp3', or null for anything that is not an id of TRACK_IDS
 */
export function musicPath(trackId) {
  return typeof trackId === 'string' && isOneOf(TRACK_IDS, trackId) ? 'music/' + trackId + '.mp3' : null;
}

// ---- Fades. A fade is an amount 0..1 that moves in a straight line; the gain follows this bent line,
// which is 0.707 at the half-way point, so two tracks crossing keep about the same loudness.
/**
 * The gain for a fade amount: two straight pieces through (0, 0), (0.5, 0.707) and (1, 1).
 * @param {number} amount the fade amount, 0..1 (clamped)
 * @returns {number} the gain, 0..1
 */
export function fadeGain(amount) {
  return amount <= 0
    ? 0
    : amount >= 1
      ? 1
      : amount < 0.5
        ? amount * 1.41421356
        : 0.70710678 + (amount - 0.5) * 0.58578644;
}
/**
 * Schedules a fade of a gain from one fade amount to another, through the curve of fadeGain.
 * @param {AudioParam} param the gain to fade
 * @param {number} startAmount the start amount, 0..1
 * @param {number} endAmount the end amount, 0..1
 * @param {number} time the context time the fade starts
 * @param {number} duration the fade's length in seconds; 0 or less jumps
 */
function rampFade(param, startAmount, endAmount, time, duration) {
  param.cancelScheduledValues(time);
  param.setValueAtTime(fadeGain(startAmount), time);
  if (!(duration > 0)) {
    param.setValueAtTime(fadeGain(endAmount), time);
    return;
  }
  if ((startAmount < 0.5 && endAmount > 0.5) || (startAmount > 0.5 && endAmount < 0.5)) {
    param.linearRampToValueAtTime(0.70710678, time + (duration * (0.5 - startAmount)) / (endAmount - startAmount));
  }
  param.linearRampToValueAtTime(fadeGain(endAmount), time + duration);
}
/**
 * A deck's fade amount at a time.
 * @param {{ amountFrom: number, amountTo: number, fadeStart: number, fadeDuration: number }} deck a synthesized or file
 *   deck
 * @param {number} time the time, on the deck's clock
 * @returns {number} the amount, 0..1
 */
function amountOf(deck, time) {
  if (!(deck.fadeDuration > 0) || time >= deck.fadeStart + deck.fadeDuration) return deck.amountTo;
  if (time <= deck.fadeStart) return deck.amountFrom;
  return deck.amountFrom + ((deck.amountTo - deck.amountFrom) * (time - deck.fadeStart)) / deck.fadeDuration;
}
/**
 * Whether a value is a whole number from min to max.
 * @param {unknown} value the value
 * @param {number} min the least it may be
 * @param {number} max the most it may be
 * @returns {value is number} true for a whole number in the range
 */
function whole(value, min, max) {
  return typeof value === 'number' && value === Math.floor(value) && value >= min && value <= max;
}

/**
 * A music track (ARCHITECTURE 3.10, defineTrack). A note is [bar, step, midi, lenSteps, velocity].
 * @typedef {object} TrackDefinition
 * @property {number} [bpm] beats per minute, 20 to 300
 * @property {number} [bars] the loop's length in bars
 * @property {number} [stepsPerBar] sixteenth-note steps per bar: 16 is 4/4, 12 is 3/4
 * @property {{ instrument: string, volume?: number, reverb?: number, notes: number[][] }[]} voices instrument id,
 *   level, reverb send and notes of each voice
 * @property {import('./tracks/_score.js').ScoreMeta} [meta] a track written as a score (tracks/_score.js): what its
 *   checks read
 */
/**
 * A track as flat arrays sorted by time (compileTrack). The note arrays have noteCount entries each.
 * @typedef {object} CompiledTrack
 * @property {number} bpm beats per minute
 * @property {number} bars the loop's length in bars
 * @property {number} stepsPerBar steps per bar
 * @property {number} stepDuration seconds per step
 * @property {number} loopLen seconds per loop
 * @property {number} noteCount the number of notes
 * @property {{ instrument: string, volume: number, reverb: number }[]} voices each voice's instrument, level and send
 * @property {string[]} problems what is wrong with the definition
 * @property {Float64Array} time each note's start in seconds into the loop
 * @property {Uint8Array} voice each note's voice
 * @property {Float32Array} midi each note's pitch
 * @property {Float32Array} len each note's length in seconds
 * @property {Float32Array} velocity each note's velocity, 0 to 1
 */
/**
 * An instrument (defineInstrument): schedules one note on the context.
 * @typedef {(audioCtx: BaseAudioContext, out: AudioNode, time: number, midi: number, len: number,
 *   velocity: number) => void} Instrument
 */
/**
 * One track the synthesized player is playing or fading out.
 * @typedef {object} Deck
 * @property {TrackDefinition} definition the definition
 * @property {CompiledTrack} compiled its compiled form
 * @property {GainNode} dry the fade gain of the dry path
 * @property {GainNode | null} wet the fade gain of the reverb path, or null without a send
 * @property {GainNode[]} voiceGains each voice's gain
 * @property {(GainNode | null)[]} voiceSends each voice's reverb send
 * @property {(Instrument | null)[]} fn each voice's instrument, or null when it is missing
 * @property {number} t0 the context time the loop started
 * @property {number} cursor the next note
 * @property {number} loop loops played
 * @property {number} amountFrom the fade's start amount
 * @property {number} amountTo the fade's end amount
 * @property {number} fadeStart the fade's start time
 * @property {number} fadeDuration the fade's length in seconds
 * @property {number} endAt the time it stops, or 0 while it plays on
 */
/**
 * The synthesized player on one context (makeSynthMusic). Every call takes the context time it applies at.
 * @typedef {object} SynthMusic
 * @property {Deck[]} decks the tracks playing and fading out
 * @property {(definition: TrackDefinition | null, fade: number, time: number) => Deck | null} play cross-fades to a
 *   track, or to silence for null
 * @property {(time: number) => number} duckAt the duck multiplier at that time
 * @property {(amount: number, duration: number, time: number) => void} duck moves the duck multiplier to amount
 * @property {(until: number, from: number) => void} schedule schedules every note that starts before until
 * @property {(time: number) => void} sweep drops the tracks whose fade-out has ended
 * @property {() => void} stop stops every track at once
 * @property {number} active the tracks playing or fading in
 */

// ---- The score. One step is a quarter of a beat (a sixteenth note): stepsPerBar 16 is 4/4, 12 is 3/4.
// A note is [bar, step, midi, lenSteps, velocity]: bar and step count from 0, velocity is 0..1 (0.8 when left out).
/**
 * Notes a voice's level or reverb send that is given but not a number from 0 to 1 (either may be left out).
 * @param {{ volume?: number, reverb?: number }} voice the voice as written in the track
 * @param {number} voiceIndex the voice's index, for the message
 * @param {string[]} problems the list the problems go to
 * @returns {void}
 */
function checkLevels(voice, voiceIndex, problems) {
  if (voice.volume !== undefined && !(typeof voice.volume === 'number' && voice.volume >= 0 && voice.volume <= 1)) {
    problems.push('voice ' + voiceIndex + ': volume must be 0 to 1');
  }
  if (voice.reverb !== undefined && !(typeof voice.reverb === 'number' && voice.reverb >= 0 && voice.reverb <= 1)) {
    problems.push('voice ' + voiceIndex + ': reverb must be 0 to 1');
  }
}
/**
 * Whether a note is [bar, step, midi, lenSteps] or [bar, step, midi, lenSteps, velocity] inside the track: bar and step
 * whole numbers within it, midi 0 to 127, a length above 0 and at most the track's, velocity 0 to 1.
 * @param {unknown} note the note as written in the track
 * @param {{ bars: number, stepsPerBar: number }} track the track's length in bars and its steps per bar
 * @param {number} total the track's length in steps
 * @returns {boolean} true for a note the sequencer can play
 */
function isNote(note, track, total) {
  return (
    Array.isArray(note) &&
    (note.length === 4 || note.length === 5) &&
    whole(note[0], 0, track.bars - 1) &&
    whole(note[1], 0, track.stepsPerBar - 1) &&
    typeof note[2] === 'number' &&
    note[2] >= 0 &&
    note[2] <= 127 &&
    typeof note[3] === 'number' &&
    note[3] > 0 &&
    note[3] <= total &&
    (note.length === 4 || (typeof note[4] === 'number' && note[4] >= 0 && note[4] <= 1))
  );
}
/**
 * Reads a track's tempo, length and steps per bar into out, noting each that is given but out of range (any may be
 * left out: the default stays).
 * @param {TrackDefinition} definition the definition
 * @param {{ bpm: number, bars: number, stepsPerBar: number }} out where the values go
 * @param {string[]} problems the list the problems go to
 * @returns {void}
 */
function readTiming(definition, out, problems) {
  if (
    definition.bpm !== undefined &&
    !(typeof definition.bpm === 'number' && definition.bpm >= 20 && definition.bpm <= 300)
  ) {
    problems.push('bpm must be 20 to 300');
  }
  if (definition.bars !== undefined && !whole(definition.bars, 1, 256)) {
    problems.push('bars must be a whole number, 1 to 256');
  }
  if (definition.stepsPerBar !== undefined && !whole(definition.stepsPerBar, 1, 64)) {
    problems.push('stepsPerBar must be a whole number, 1 to 64');
  }
  out.bpm = clampedNumber(definition.bpm, 84, 20, 300);
  out.bars = whole(definition.bars, 1, 256) ? definition.bars : 16;
  out.stepsPerBar = whole(definition.stepsPerBar, 1, 64) ? definition.stepsPerBar : 16;
}
/**
 * Reads a defineTrack definition: its tempo, length and voices, with every problem noted, and, when rows is given,
 * each good note as a row [time, voice, midi, length, velocity, order] (times and lengths in seconds).
 * @param {TrackDefinition} definition the definition, as written: anything, for checkTrack, so every field is checked
 *   before use
 * @param {number[][] | null} rows where the notes go; null to check only
 * @param {string[]} problems the list the problems go to
 * @returns {{ bpm: number, bars: number, stepsPerBar: number, voices: { instrument: string, volume: number, reverb:
 *   number }[] }} the tempo, length and voices, with defaults where the definition is wrong
 */
function readTrack(definition, rows, problems) {
  /**
   * @type {{ bpm: number, bars: number, stepsPerBar: number,
   *   voices: { instrument: string, volume: number, reverb: number }[] }}
   */
  const out = { bpm: 84, bars: 16, stepsPerBar: 16, voices: [] };
  if (!definition || typeof definition !== 'object') {
    problems.push('the track is not an object');
    return out;
  }
  readTiming(definition, out, problems);
  if (!Array.isArray(definition.voices) || definition.voices.length === 0) {
    problems.push('voices must be a list with at least one voice');
    return out;
  }
  if (definition.voices.length > 16) problems.push('at most 16 voices');
  const stepDuration = 60 / out.bpm / 4,
    total = out.bars * out.stepsPerBar;
  for (let voiceIndex = 0; voiceIndex < definition.voices.length && voiceIndex < 16; voiceIndex++) {
    const voice = definition.voices[voiceIndex];
    if (!voice || typeof voice !== 'object' || typeof voice.instrument !== 'string') {
      problems.push('voice ' + voiceIndex + ': instrument must be an instrument id');
      out.voices.push({ instrument: '', volume: 0, reverb: 0 });
      continue;
    }
    checkLevels(voice, voiceIndex, problems);
    out.voices.push({
      instrument: voice.instrument,
      volume: clampedNumber(voice.volume, 0.5, 0, 1),
      reverb: clampedNumber(voice.reverb, MUSIC.VOICE_REVERB, 0, 1),
    });
    if (!Array.isArray(voice.notes)) {
      problems.push('voice ' + voiceIndex + ': notes must be a list');
      continue;
    }
    let bad = 0;
    for (let i = 0; i < voice.notes.length; i++) {
      const note = voice.notes[i];
      if (!isNote(note, out, total)) {
        if (bad++ < 3) {
          problems.push(
            'voice ' + voiceIndex + ', note ' + i + ': not [bar, step, midi, lenSteps, velocity] inside the track',
          );
        }
        continue;
      }
      if (rows) {
        rows.push([
          (note[0] * out.stepsPerBar + note[1]) * stepDuration,
          voiceIndex,
          note[2],
          note[3] * stepDuration,
          note.length === 5 ? note[4] : 0.8,
          rows.length,
        ]);
      }
    }
    if (bad > 3) problems.push('voice ' + voiceIndex + ': ' + (bad - 3) + ' more bad note(s)');
  }
  return out;
}
/**
 * For content unit tests: what is wrong with a defineTrack definition.
 * @param {unknown} definition the definition
 * @returns {string[]} the problems; an empty list means it is fine
 */
export function checkTrack(definition) {
  /** @type {string[]} */
  const problems = [];
  // readTrack checks every field before it reads it
  readTrack(/** @type {TrackDefinition} */ (definition), null, problems);
  return problems;
}

const compiled = new WeakMap();
/**
 * The score as flat arrays sorted by time, so the sequencer walks it without allocating. Kept per definition,
 * so a second call returns the same object.
 * @param {TrackDefinition} definition a defineTrack definition
 * @returns {CompiledTrack} the compiled track
 */
export function compileTrack(definition) {
  let track = definition && typeof definition === 'object' ? compiled.get(definition) : null;
  if (track) return track;
  /** @type {number[][]} */
  const rows = [],
    /** @type {string[]} */
    problems = [];
  const head = readTrack(definition, rows, problems);
  rows.sort(function (left, right) {
    return left[0] - right[0] || left[5] - right[5];
  });
  const count = rows.length,
    stepDuration = 60 / head.bpm / 4;
  track = {
    bpm: head.bpm,
    bars: head.bars,
    stepsPerBar: head.stepsPerBar,
    stepDuration,
    loopLen: head.bars * head.stepsPerBar * stepDuration,
    noteCount: count,
    voices: head.voices,
    problems,
    time: new Float64Array(count),
    voice: new Uint8Array(count),
    midi: new Float32Array(count),
    len: new Float32Array(count),
    velocity: new Float32Array(count),
  };
  for (let i = 0; i < count; i++) {
    const row = rows[i];
    track.time[i] = row[0];
    track.voice[i] = row[1];
    track.midi[i] = row[2];
    track.len[i] = row[3];
    track.velocity[i] = row[4];
  }
  if (definition && typeof definition === 'object') compiled.set(definition, track);
  return track;
}

// ---- The synthesized player on one context. Every call takes the context time it applies at, so the
// same code runs live (times near currentTime) and offline (times laid out in advance, for measuring).
//   voice gain -> deck gain (fade) -> duck gain -> out          and the same path again for the reverb send.
/**
 * The synthesized player on one context.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out the music bus
 * @param {AudioNode|null} send the reverb send, or null for none
 * @returns {SynthMusic} the player
 */
export function makeSynthMusic(audioCtx, out, send) {
  const duckDry = audioCtx.createGain();
  duckDry.connect(out);
  /** @type {GainNode | null} */
  let duckWet = null;
  if (send) {
    duckWet = audioCtx.createGain();
    duckWet.connect(send);
  }
  /** @type {Deck[]} */
  const decks = [];
  const duck = makeRamp(duckWet ? [duckDry.gain, duckWet.gain] : [duckDry.gain]);
  const badInstrument = new Set();
  /**
   * Fades a deck from where it is now to an amount.
   * @param {Deck} deck the deck
   * @param {number} to the end amount, 0..1
   * @param {number} duration the fade's length in seconds
   * @param {number} time the context time the fade starts
   */
  function fadeTo(deck, to, duration, time) {
    const startAmount = amountOf(deck, time);
    deck.amountFrom = startAmount;
    deck.amountTo = to;
    deck.fadeStart = time;
    deck.fadeDuration = duration;
    rampFade(deck.dry.gain, startAmount, to, time, duration);
    if (deck.wet) rampFade(deck.wet.gain, startAmount, to, time, duration);
  }
  /**
   * Disconnects a deck's nodes.
   * @param {Deck} deck the deck
   */
  function dispose(deck) {
    deck.dry.disconnect();
    if (deck.wet) deck.wet.disconnect();
    for (let i = 0; i < deck.voiceGains.length; i++) {
      deck.voiceGains[i].disconnect();
      const voiceSend = deck.voiceSends[i];
      if (voiceSend) voiceSend.disconnect();
    }
  }
  /** @type {SynthMusic} */
  const core = {
    decks,
    // Cross-fades to `definition` (a defineTrack definition, or null for silence) over `fade` seconds from `time`.
    play(definition, fade, time) {
      const fadeFor = fade > 0 ? fade : 0;
      for (let i = 0; i < decks.length; i++) {
        const deck = decks[i];
        if (!deck.endAt) {
          fadeTo(deck, 0, fadeFor, time);
          deck.endAt = time + fadeFor + 0.05;
        }
      }
      // quick switches: the oldest fading tracks go at once
      while (decks.length > 3) {
        const old = decks.shift();
        if (old) dispose(old);
      }
      if (!definition) return null;
      const track = compileTrack(definition);
      /** @type {Deck} */
      const newDeck = {
        definition,
        compiled: track,
        dry: audioCtx.createGain(),
        wet: duckWet ? audioCtx.createGain() : null,
        voiceGains: [],
        voiceSends: [],
        fn: [],
        t0: time + MUSIC.LEAD,
        cursor: 0,
        loop: 0,
        amountFrom: 0,
        amountTo: 0,
        fadeStart: time,
        fadeDuration: 0,
        endAt: 0,
      };
      newDeck.dry.gain.value = 0;
      if (newDeck.wet) newDeck.wet.gain.value = 0;
      for (let i = 0; i < track.voices.length; i++) {
        const voice = track.voices[i],
          gain = audioCtx.createGain();
        gain.gain.value = voice.volume;
        gain.connect(newDeck.dry);
        /** @type {GainNode | null} */
        let wetGain = null;
        if (newDeck.wet && voice.reverb > 0) {
          wetGain = audioCtx.createGain();
          wetGain.gain.value = voice.reverb;
          gain.connect(wetGain);
          wetGain.connect(newDeck.wet);
        }
        /** @type {Instrument | null | undefined} */
        let instrument = Registry.get('instrument', voice.instrument);
        if (typeof instrument !== 'function') {
          Log.missing('instrument', voice.instrument);
          instrument = null;
        }
        newDeck.voiceGains.push(gain);
        newDeck.voiceSends.push(wetGain);
        newDeck.fn.push(instrument);
      }
      newDeck.dry.connect(duckDry);
      if (newDeck.wet && duckWet) newDeck.wet.connect(duckWet); // a deck has a wet path only when there is a send
      decks.push(newDeck);
      fadeTo(newDeck, 1, fadeFor, time);
      return newDeck;
    },
    // Moves the music volume multiplier to `amount` (0..1) over `duration` seconds from `time`.
    duck: duck.move,
    duckAt: duck.at,
    // Schedules every note that starts before `until`. Notes that should have started before `from` are skipped.
    schedule(until, from) {
      for (let k = 0; k < decks.length; k++) {
        const deck = decks[k],
          track = deck.compiled;
        if (track.noteCount === 0) continue;
        for (let guard = 0; guard < 4096; guard++) {
          const noteTime = deck.t0 + deck.loop * track.loopLen + track.time[deck.cursor];
          if (noteTime >= until || (deck.endAt && noteTime >= deck.endAt)) break;
          if (noteTime >= from) {
            const voiceIndex = track.voice[deck.cursor],
              instrument = deck.fn[voiceIndex];
            if (instrument) {
              try {
                instrument(
                  audioCtx,
                  deck.voiceGains[voiceIndex],
                  noteTime,
                  track.midi[deck.cursor],
                  track.len[deck.cursor],
                  track.velocity[deck.cursor],
                );
              } catch (error) {
                const id = track.voices[voiceIndex].instrument;
                if (!badInstrument.has(id)) {
                  badInstrument.add(id);
                  Log.error('instrument "' + id + '" threw: ' + messageOf(error), error);
                }
              }
            }
          }
          deck.cursor++;
          if (deck.cursor >= track.noteCount) {
            deck.cursor = 0;
            deck.loop++;
          }
        }
      }
    },
    // Drops the tracks whose fade-out has ended.
    sweep(time) {
      for (let i = decks.length - 1; i >= 0; i--) {
        if (decks[i].endAt && decks[i].endAt <= time) {
          dispose(decks[i]);
          decks.splice(i, 1);
        }
      }
    },
    stop() {
      for (let old = decks.pop(); old; old = decks.pop()) dispose(old);
    },
    // Tracks that are playing or fading in (not the ones fading out).
    get active() {
      let count = 0;
      for (let i = 0; i < decks.length; i++) if (!decks[i].endAt) count++;
      return count;
    },
  };
  return core;
}

/**
 * A track the file player is starting, playing or fading out: two pooled audio elements that take turns at the loop
 * point.
 * @typedef {object} FileDeck
 * @property {string} id the track id
 * @property {string} path the file's path
 * @property {number} firstElement the first element's index in the pool, or -1
 * @property {number} secondElement the second element's index in the pool, or -1
 * @property {'probe' | 'ready' | 'play' | 'dead'} state probing the file, ready to start, playing, or dropped
 * @property {number} current 0 or 1: the element playing now
 * @property {boolean} crossfading true while the two elements cross-fade at the loop point
 * @property {number} t0 when the probe started, on the platform clock
 * @property {number} amountFrom the fade's start amount
 * @property {number} amountTo the fade's end amount
 * @property {number} fadeStart the fade's start time, on the platform clock
 * @property {number} fadeDuration the fade's length in seconds
 * @property {number} wantFade the fade-in to use once it starts
 * @property {boolean} ending true once it is fading out
 * @property {boolean} pending true while play() has not answered
 * @property {boolean} blocked true while the browser waits for a user gesture
 * @property {boolean} expectAbort true when the game paused it itself (page hidden)
 */

// ---- The live player.
/** @type {SynthMusic | null} */
let core = null; // makeSynthMusic on the live context, after unlock
let kind = 'none'; // what the current track plays from: 'file' | 'synth' | 'none'
let synthOn = false; // a synth track for Music.current is playing (or fading in)
/** @type {Record<string, boolean>} */
const failed = Object.create(null); // track id -> true: its file is missing or broken in this session
/** @type {HTMLAudioElement[]} */
const elements = []; // the element pool: two tracks times two elements, made on first need, reused
/** @type {(FileDeck | null)[]} */
const owner = []; // owner[i]: the file deck that holds element i, or null
/** @type {FileDeck[]} */
const fileDecks = []; // file decks: the current one and any that are fading out
const duckJs = makeRamp([]); // the same duck, kept on the platform clock for the elements
let retryArmed = false;

function quiet() {}
/**
 * The file player's duck multiplier at a time.
 * @param {number} now the platform time, s
 * @returns {number} the multiplier, 0..1
 */
function duckNow(now) {
  return duckJs.at(now);
}
function volumeBase() {
  return (Options.get('muted') ? 0 : Options.get('master')) * Options.get('music');
}
/**
 * Sets an element's volume, skipping changes too small to hear.
 * @param {HTMLAudioElement} element the element
 * @param {number} level the volume, clamped to 0..1
 */
function setVolume(element, level) {
  const volume = clamp(level, 0, 1);
  if (volume !== element.volume && (Math.abs(element.volume - volume) > 0.002 || volume === 0 || volume === 1)) {
    element.volume = volume;
  }
}
/**
 * Whether a file deck has not been dropped.
 * @param {FileDeck} deck the deck
 * @returns {boolean} true while it is not dead
 */
function alive(deck) {
  return deck.state !== 'dead';
}
/**
 * Makes the pool's element at an index and listens to it.
 * @param {number} index the pool index
 */
function makeElement(index) {
  const element = new Audio();
  element.preload = 'auto';
  element.addEventListener('canplay', function () {
    onCanPlay(index);
  });
  element.addEventListener('error', function () {
    onError(index);
  });
  elements[index] = element;
  owner[index] = null;
}
/**
 * Gives a free element of the pool to a deck, making it on first need.
 * @param {FileDeck} deck the deck
 * @returns {number} the element's index, or -1 when the pool is full
 */
function takeElement(deck) {
  for (let i = 0; i < 4; i++) {
    if (!elements[i]) makeElement(i);
    if (!owner[i]) {
      owner[i] = deck;
      return i;
    }
  }
  return -1;
}
/**
 * Gives an element back to the pool, stopped and emptied.
 * @param {number} index the pool index; -1 does nothing
 */
function freeElement(index) {
  if (index < 0 || !elements[index]) return;
  owner[index] = null;
  const element = elements[index];
  element.pause();
  element.removeAttribute('src');
  element.load();
}
/**
 * Drops a file deck and frees its elements.
 * @param {FileDeck} deck the deck
 */
function kill(deck) {
  if (!alive(deck)) return;
  deck.state = 'dead';
  const index = fileDecks.indexOf(deck);
  if (index >= 0) fileDecks.splice(index, 1);
  freeElement(deck.firstElement);
  freeElement(deck.secondElement);
}
/**
 * The file is missing, broken or too slow: remember it, and play the synthesized track instead. The player sees nothing.
 * @param {FileDeck} deck the deck
 */
function fail(deck) {
  if (!alive(deck)) return;
  failed[deck.id] = true;
  const current = !deck.ending && deck.id === Music.current;
  kill(deck);
  if (current) startSynth(deck.id, MUSIC.FADE);
}
/**
 * The first element of a probing deck can play: the deck is ready, and its second element loads.
 * @param {number} index the pool index
 */
function onCanPlay(index) {
  const deck = owner[index];
  if (!deck || index !== deck.firstElement || deck.state !== 'probe') return;
  deck.state = 'ready';
  elements[deck.secondElement].src = deck.path; // the second element, for the loop point. Asked for only now, so a missing file is asked for once
  elements[deck.secondElement].load();
  tryStart(deck);
}
/**
 * An element failed to load: its deck fails.
 * @param {number} index the pool index
 */
function onError(index) {
  const deck = owner[index];
  if (!deck || !elements[index].error) return;
  fail(deck);
}
function armRetry() {
  if (retryArmed) return;
  retryArmed = true;
  Platform.gesture(function () {
    retryArmed = false;
    for (let i = 0; i < fileDecks.length; i++) {
      const deck = fileDecks[i];
      deck.blocked = false;
      if (deck.state === 'ready') tryStart(deck);
      else if (deck.state === 'play') keepPlaying(deck);
    }
  });
}
/**
 * play() on one element. "No user gesture yet" is not a failure: the next raw input tries again.
 * @param {FileDeck} deck the deck
 * @param {HTMLAudioElement} element the element
 * @param {boolean} rewind true: from the start
 */
function playElement(deck, element, rewind) {
  if (rewind) element.currentTime = 0;
  const promise = element.play(); // an older browser may return no Promise
  if (promise && promise.then) {
    promise.then(quiet, function (error) {
      if (!alive(deck)) return;
      if (error && error.name === 'NotAllowedError') {
        deck.blocked = true;
        armRetry();
        return;
      }
      if (deck.expectAbort) return; // we paused it ourselves (page hidden)
      fail(deck);
    });
  }
}
/**
 * Starts a ready deck's first element, when the context is unlocked and the page is shown.
 * @param {FileDeck} deck the deck
 */
function tryStart(deck) {
  if (deck.state !== 'ready' || deck.pending || deck.blocked || !AudioSystem.unlocked || AudioSystem.hidden) return;
  if (deck.ending) {
    kill(deck);
    return;
  }
  deck.pending = true;
  const element = elements[deck.firstElement];
  element.volume = 0;
  element.currentTime = 0;
  const started = function () {
    deck.pending = false;
    if (!alive(deck)) return;
    if (deck.ending) {
      kill(deck);
      return;
    }
    deck.state = 'play';
    deck.amountFrom = 0;
    deck.amountTo = 1;
    deck.fadeStart = Platform.now();
    deck.fadeDuration = deck.wantFade;
  };
  const promise = element.play(); // an older browser may return no Promise: then it counts as started
  if (promise && promise.then) {
    promise.then(started, function (error) {
      deck.pending = false;
      if (!alive(deck)) return;
      if (error && error.name === 'NotAllowedError') {
        deck.blocked = true;
        armRetry();
        return;
      }
      if (deck.expectAbort) {
        deck.expectAbort = false;
        return;
      }
      fail(deck);
    });
  } else started();
}
/**
 * After a gesture or when the page is shown again: the elements that should be sounding are started again.
 * @param {FileDeck} deck the deck
 */
function keepPlaying(deck) {
  if (deck.state !== 'play' || AudioSystem.hidden) return;
  const playing = elements[deck.current ? deck.secondElement : deck.firstElement],
    spare = elements[deck.current ? deck.firstElement : deck.secondElement];
  if (playing.paused && !playing.ended) playElement(deck, playing, false);
  if (deck.crossfading && spare.paused) playElement(deck, spare, false);
}
/**
 * Starts a track from its file, or its synthesized score when there is no file or no free element.
 * @param {string} id the track id
 * @param {number} fade the fade-in in seconds
 */
function startFile(id, fade) {
  if (typeof Audio === 'undefined') {
    failed[id] = true;
    startSynth(id, fade);
    return;
  }
  const path = musicPath(id);
  if (path === null) {
    startSynth(id, fade);
    return;
  }
  /** @type {FileDeck} */
  const deck = {
    id,
    path,
    firstElement: -1,
    secondElement: -1,
    state: 'probe',
    current: 0,
    crossfading: false,
    t0: Platform.now(),
    amountFrom: 0,
    amountTo: 0,
    fadeStart: 0,
    fadeDuration: 0,
    wantFade: fade,
    ending: false,
    pending: false,
    blocked: false,
    expectAbort: false,
  };
  for (let tries = 0; tries < 3 && (deck.firstElement < 0 || deck.secondElement < 0); tries++) {
    if (deck.firstElement < 0) deck.firstElement = takeElement(deck);
    if (deck.secondElement < 0) deck.secondElement = takeElement(deck);
    if (deck.firstElement < 0 || deck.secondElement < 0) {
      // the pool is held by tracks fading out: the oldest of them goes now
      let old = null;
      for (let i = 0; i < fileDecks.length; i++) {
        if (fileDecks[i].ending) {
          old = fileDecks[i];
          break;
        }
      }
      if (!old) break;
      kill(old);
    }
  }
  if (deck.firstElement < 0 || deck.secondElement < 0) {
    if (deck.firstElement >= 0) owner[deck.firstElement] = null;
    if (deck.secondElement >= 0) owner[deck.secondElement] = null;
    startSynth(id, fade);
    return;
  }
  fileDecks.push(deck);
  kind = 'file';
  const element = elements[deck.firstElement];
  element.volume = 0;
  element.src = deck.path;
  element.load();
}
/**
 * Starts a track's synthesized score.
 * @param {string} id the track id
 * @param {number} fade the fade-in in seconds
 */
function startSynth(id, fade) {
  const definition = Registry.get('track', id);
  if (!definition) {
    kind = 'none';
    synthOn = false;
    Log.missing('track', id);
    return;
  }
  kind = 'synth';
  const audioCtx = AudioSystem.audioContext;
  if (!core || !audioCtx) {
    synthOn = false;
    return;
  } // starts in the 'unlock' hook
  core.play(definition, fade, audioCtx.currentTime + 0.005);
  synthOn = true;
}
/**
 * Fades out every file deck and the synthesized player.
 * @param {number} fade the fade-out in seconds
 */
function fadeOutAll(fade) {
  const now = Platform.now();
  for (let i = fileDecks.length - 1; i >= 0; i--) {
    const deck = fileDecks[i];
    if (deck.ending) continue;
    if (deck.state !== 'play' || !(fade > 0)) {
      if (deck.pending) deck.ending = true;
      else kill(deck);
      continue;
    }
    deck.amountFrom = amountOf(deck, now);
    deck.amountTo = 0;
    deck.fadeStart = now;
    deck.fadeDuration = fade;
    deck.ending = true;
  }
  const audioCtx = AudioSystem.audioContext;
  if (core && audioCtx && core.active > 0) core.play(null, fade, audioCtx.currentTime + 0.005);
  synthOn = false;
}
/**
 * Fades out what is playing and starts a track.
 * @param {string | null} id the track id, or null for silence
 * @param {number} fade the cross-fade in seconds
 */
function start(id, fade) {
  fadeOutAll(fade);
  kind = 'none';
  if (id === null) return;
  if (Music.source(id) === 'file') startFile(id, fade);
  else startSynth(id, fade);
}
/**
 * One step of a file deck: its probe timeout, its start, its fade and the loop point's cross-fade.
 * @param {FileDeck} deck the deck
 * @param {number} now the platform time, s
 */
function updateFile(deck, now) {
  if (deck.state === 'probe') {
    if (now - deck.t0 > MUSIC.PROBE_TIMEOUT) fail(deck);
    return;
  }
  if (deck.state === 'ready') {
    if (deck.ending) kill(deck);
    else tryStart(deck);
    return;
  }
  if (deck.state !== 'play') return;
  const amount = amountOf(deck, now);
  if (deck.ending && amount <= 0) {
    kill(deck);
    return;
  }
  const base = volumeBase() * fadeGain(amount) * duckNow(now);
  const playing = elements[deck.current ? deck.secondElement : deck.firstElement],
    spare = elements[deck.current ? deck.firstElement : deck.secondElement];
  const duration = playing.duration;
  let playingShare = 1,
    spareShare = 0;
  if (duration > 0 && duration < Infinity) {
    const overlap = Math.min(MUSIC.LOOP_OVERLAP, duration * 0.25);
    const left = duration - playing.currentTime;
    if (playing.ended || left <= overlap) {
      const fade = playing.ended || left <= 0 ? 1 : 1 - left / overlap;
      if (!deck.crossfading) {
        deck.crossfading = true;
        if (!deck.blocked) playElement(deck, spare, true);
      }
      if (fade >= 1) {
        // the hand-over: spare is now the element that carries the track
        playing.pause();
        deck.current = deck.current ? 0 : 1;
        deck.crossfading = false;
        setVolume(playing, 0);
        setVolume(spare, base);
        if (spare.paused && !deck.blocked) playElement(deck, spare, true);
        return;
      }
      playingShare = Math.cos(fade * 1.5707963);
      spareShare = Math.sin(fade * 1.5707963);
    }
  }
  setVolume(playing, base * playingShare);
  setVolume(spare, deck.crossfading ? base * spareShare : 0);
}

/** The live music player: a track's file when there is one, else its synthesized score. */
export const Music = {
  /** @type {string | null} the track id */
  current: null,
  /**
   * Cross-fades to a track. The same id as the current one does nothing. null stops. Anything that is not a
   * track id is logged and ignored.
   * @param {string|null} trackId an id of TRACK_IDS, or null
   * @param {{ fade?: number }} [options] fade: the cross-fade in seconds, at most 30; MUSIC.FADE by default
   * @returns {void}
   */
  play(trackId, options) {
    const fade =
      options && typeof options.fade === 'number' && options.fade >= 0 ? Math.min(options.fade, 30) : MUSIC.FADE;
    if (trackId === null || trackId === undefined) {
      Music.stop(fade);
      return;
    }
    if (musicPath(trackId) === null && !isSample('track', trackId)) {
      Log.error('Music.play: not a track id: ' + String(trackId).slice(0, 40));
      return;
    }
    if (trackId === Music.current) return;
    Music.current = trackId;
    start(trackId, fade);
  },
  /**
   * Fades the music out.
   * @param {number} [fade] the fade in seconds, at most 30; MUSIC.FADE by default
   * @returns {void}
   */
  stop(fade = MUSIC.FADE) {
    if (Music.current === null) return;
    Music.current = null;
    start(null, typeof fade === 'number' && fade >= 0 ? Math.min(fade, 30) : MUSIC.FADE);
  },
  /**
   * Moves the music level towards `amount`. Dialogue uses MUSIC.DUCK_DIALOGUE. Music.duck(1) restores.
   * @param {number} amount the volume multiplier target, 0..1
   * @param {number} [duration] the seconds it takes; MUSIC.DUCK_DURATION by default
   * @returns {void}
   */
  duck(amount, duration = MUSIC.DUCK_DURATION) {
    const now = Platform.now(),
      to = clampedNumber(amount, 1, 0, 1),
      span = typeof duration === 'number' && duration > 0 ? duration : 0;
    duckJs.move(to, span, now);
    const audioCtx = AudioSystem.audioContext;
    if (core && audioCtx) core.duck(to, span, audioCtx.currentTime);
  },
  /**
   * Where the track would play from right now.
   * @param {string} trackId a track id
   * @returns {'file'|'synth'|'none'} its file (not known to be missing), the synthesized track, or nothing
   */
  source(trackId) {
    if (musicPath(trackId) !== null && Options.get('musicSource') === 'auto' && !failed[trackId]) return 'file';
    return typeof trackId === 'string' &&
      Registry.has('track', trackId) &&
      (musicPath(trackId) !== null || isSample('track', trackId))
      ? 'synth'
      : 'none';
  },
  /**
   * The kernel calls it every step, in every scene (ARCHITECTURE 2.5, step 6). Runs AudioSystem.update, the file
   * fades and the sequencer.
   * @returns {void}
   */
  update() {
    AudioSystem.update();
    const now = Platform.now();
    for (let i = fileDecks.length - 1; i >= 0; i--) updateFile(fileDecks[i], now);
    const audioCtx = AudioSystem.audioContext;
    if (core && audioCtx && !AudioSystem.hidden) {
      const time = audioCtx.currentTime;
      core.schedule(time + MUSIC.LOOKAHEAD, time - 0.02);
      core.sweep(time);
    }
  },
  /**
   * For the debug API and tests: what is playing, from where, how loud.
   * @returns {{ current: string | null, source: string, kind: string, duck: number,
   *   files: { id: string, state: string, ending: boolean, current: number, blocked: boolean, volume: number[],
   *   time: number[], paused: boolean[], duration: number }[], synth: number, synthActive: number, failed: string[] }}
   *   the track, where it plays from, the duck level, each file deck and its two elements, the synthesized tracks
   *   and the tracks whose files failed
   */
  info() {
    const files = [];
    for (let i = 0; i < fileDecks.length; i++) {
      const deck = fileDecks[i],
        el0 = elements[deck.firstElement],
        el1 = elements[deck.secondElement];
      files.push({
        id: deck.id,
        state: deck.state,
        ending: deck.ending,
        current: deck.current,
        blocked: deck.blocked,
        volume: [el0.volume, el1.volume],
        time: [el0.currentTime, el1.currentTime],
        paused: [el0.paused, el1.paused],
        duration: el0.duration,
      });
    }
    /** @type {ReturnType<typeof Music.info>} */
    const out = {
      current: Music.current,
      source: Music.current === null ? 'none' : Music.source(Music.current),
      kind,
      duck: duckNow(Platform.now()),
      files,
      synth: core ? core.decks.length : 0,
      synthActive: core ? core.active : 0,
      failed: [],
    };
    for (const id in failed) out.failed.push(id);
    return out;
  },
};

hook(function (what, key) {
  if (what === 'init') {
    Events.on('dialogue:start', function () {
      Music.duck(MUSIC.DUCK_DIALOGUE);
    });
    Events.on('dialogue:end', function () {
      Music.duck(1);
    });
  } else if (what === 'unlock') {
    const audioCtx = AudioSystem.audioContext;
    if (audioCtx && AudioSystem.bus) {
      core = makeSynthMusic(audioCtx, AudioSystem.bus.music, AudioSystem.send ? AudioSystem.send.music : null);
      core.duck(duckJs.to, 0, audioCtx.currentTime);
      if (Music.current !== null && kind === 'synth' && !synthOn) startSynth(Music.current, MUSIC.FADE);
    }
    for (let i = 0; i < fileDecks.length; i++) tryStart(fileDecks[i]); // inside the gesture
  } else if (what === 'option') {
    if (key === 'musicSource' && Music.current !== null) start(Music.current, 0.6);
  } else if (what === 'suspend') {
    for (let i = 0; i < fileDecks.length; i++) {
      const deck = fileDecks[i];
      deck.expectAbort = true; // first, so the play() this pause rejects is not taken for a failure
      elements[deck.firstElement].pause();
      elements[deck.secondElement].pause();
    }
  } else if (what === 'resume') {
    for (let i = 0; i < fileDecks.length; i++) {
      const deck = fileDecks[i];
      deck.expectAbort = false;
      if (deck.state === 'ready') tryStart(deck);
      else keepPlaying(deck);
    }
  } else if (what === 'reset') {
    while (fileDecks.length) kill(fileDecks[0]);
    if (core) core.stop();
    core = null;
    kind = 'none';
    synthOn = false;
    Music.current = null;
    retryArmed = false;
    for (const id in failed) delete failed[id];
    duckJs.move(1, 0, 0);
    elements.length = 0;
    owner.length = 0;
  }
});
