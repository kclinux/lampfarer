// The fallback score's notation. A private helper: the track files beside it import it.
//
// A track is written the way music is written: sections with a chord line, melodies as note names,
// and accompaniment as figures that are played over whatever chord is sounding. `score(spec)` turns
// that into the kernel's defineTrack shape ({ bpm, bars, stepsPerBar, voices: [{ instrument, volume, notes }] }).
// Nothing is worked out when the file is imported: `bars`, `voices` and `meta` are filled in the first
// time one of them is read (when the track is first played, measured or checked).
//
//   score({
//     key: 'd', mode: 'dorian', chroma: ['bb'],     for the checks: the scale, and the listed tones outside it
//     bpm: 100, stepsPerBar: 12, beat: 4,           one step is a sixteenth note; beat = steps per pulse (4, or 6
//                                                   for 6/8): notes on the bar line are played a little louder and
//                                                   notes between pulses a little softer
//     form: 'a a2 b a2',                            the sections in playing order
//     like: { a2: 'a' },                            a2 uses a's chords and lines wherever it has none of its own
//     chords: { a: 'dm | c | dm:6 am | g' },        one bar each unless a length in steps is given (it sticks)
//     voices: [
//       { instrument: 'flute', volume: 0.5, role: 'lead', lines: { a: 'a4:8 d5:4 | c5:6 b4:2 a4:4 | ...' } },
//       { instrument: 'harp', volume: 0.4, figure: '0:2 1 2 3 2 1', lowest: 50 },  a figure: chord tones by number
//       { instrument: 'strings', volume: 0.3, hold: 1, lowest: 53, on: 'a2 b' },   the whole chord, held
//       { instrument: 'flute', volume: 0.3, from: 0, transpose: -12, on: 'a2' },   voice 0 again, an octave down
//       { instrument: 'drum', volume: 0.4, role: 'perc', loop: 1, lines: 'K:6 S:4 K:2' },  loop: a short line is
//                                                   repeated to fill each section
//     ],
//   })
//
// A line is a row of tokens. Each sounds and moves the cursor on by its length:
//   a4  bb3  c#5      a note (middle C is c4)          a4:8   with a length in steps (the length sticks)
//   d4+f4+a4          notes together                   -      a rest
//   |                 a check: the cursor must stand on a bar line here, or the track reports an error
//   a4^  a4_          louder, softer                   K S H ...  drum names (see DRUM), in a drum voice
// A figure is the same, with chord tones for notes: 0 1 2 are the triad from the bottom, 3 4 5 the same an
// octave up, x is the chord's fourth tone (a seventh) when it has one. `lowest` is the lowest MIDI note of the
// octave the chord is laid into. voicing 'root' (the default) puts the chord's bass note at the bottom;
// 'fold' keeps every chord inside the one octave, so chords move by the smallest steps.

import { clamp } from '../../core/mathx.js';

/** @typedef {{ root: number, bass: number, intervals: number[], name: string }} Chord a chord read by chord() */
/** @typedef {{ at: number, len: number, chord: Chord }} ChordAt a chord's start and length in steps */
/**
 * @typedef {{ at: number, len: number, keys: number[], accent: number }} Token a token of a line: keys sound together
 */
/** @typedef {{ at: number, len: number, midi: number, velocity: number }} ScoreEvent a note as the checks read it */
/** @typedef {{ name: string, at: number, steps: number, chords: ChordAt[] }} Section a section, placed in the loop */
/** @typedef {import('../music.js').TrackDefinition['voices'][number]} TrackVoice a voice of the defineTrack shape */

/** @type {Record<string, number>} */
const PITCH_CLASS = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
// Drum letters -> the MIDI notes of the `drum` instrument (src/audio/instruments/drums.js).
/** @type {Record<string, number>} */
const DRUM = { B: 35, K: 36, R: 37, S: 38, H: 42, T: 45, U: 47, C: 49, A: 51, M: 54 };
/** @type {Record<string, number[]>} */
const QUALITY = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  5: [0, 7, 12],
  sus4: [0, 5, 7],
  sus2: [0, 2, 7],
  dim: [0, 3, 6],
  7: [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  M7: [0, 4, 7, 11],
  6: [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
  '7sus4': [0, 5, 7, 10],
};
// Scales as semitones above the key, for the checks.
/** @type {Record<string, number[]>} */
const MODES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
};

/**
 * A note name as a number: 'bb3' -> 58. 'bb' -> 10 (a pitch class) when there is no octave.
 * @param {string} name the note name
 * @returns {number} the MIDI note, the pitch class 0..11, or NaN when it is not a note name
 */
export function pitch(name) {
  const match = /^([a-g])([#b]?)(-?\d)?$/.exec(name);
  if (!match) return NaN;
  const pitchClass = PITCH_CLASS[match[1]] + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0);
  return match[3] === undefined ? (pitchClass + 12) % 12 : pitchClass + 12 * (Number(match[3]) + 1);
}
/**
 * A chord name read: 'dm/f' -> { root: 2, bass: 5, intervals: [0, 3, 7], name: 'dm/f' }.
 * @param {string} symbol the chord name
 * @returns {Chord | null} root and bass as pitch classes, iv the intervals above the root; null when it is not a
 *   chord name
 */
export function chord(symbol) {
  const match = /^([a-g][#b]?)([a-zA-Z0-9]*)(?:\/([a-g][#b]?))?$/.exec(symbol);
  if (!match || !QUALITY[match[2]]) return null;
  const root = pitch(match[1]);
  return { root, bass: match[3] ? pitch(match[3]) : root, intervals: QUALITY[match[2]], name: symbol };
}
/**
 * A line's words.
 * @param {string | undefined} text the line
 * @returns {string[]} the words between spaces; none when it is not a string
 */
function words(text) {
  return typeof text === 'string' ? text.split(/\s+/).filter(Boolean) : [];
}
/**
 * The lowest note at or above `floor` with pitch class pitchClass.
 * @param {number} pitchClass the pitch class
 * @param {number} floor the MIDI note to start from
 * @returns {number} the MIDI note
 */
function above(pitchClass, floor) {
  return floor + ((((pitchClass - floor) % 12) + 12) % 12);
}

/**
 * One section's chord line read.
 * @param {string | undefined} text the chord line
 * @param {number} stepsPerBar steps per bar
 * @param {string[]} errors gets what is wrong
 * @param {string} where the line's name in an error
 * @returns {{ list: ChordAt[], steps: number }} the chords, and the section's length in steps
 */
function readChords(text, stepsPerBar, errors, where) {
  /** @type {ChordAt[]} */
  const out = [];
  let at = 0,
    len = stepsPerBar;
  for (const word of words(text)) {
    if (word === '|') {
      if (at % stepsPerBar) errors.push(where + ': bar line at step ' + at);
      continue;
    }
    const parts = word.split(':');
    if (parts[1] !== undefined) len = Number(parts[1]);
    const parsed = chord(parts[0]);
    if (!parsed || !(len > 0)) {
      errors.push(where + ': bad chord "' + word + '"');
      continue;
    }
    const last = out[out.length - 1];
    if (last && last.chord.name === parsed.name) last.len += len;
    else out.push({ at, len, chord: parsed });
    at += len;
  }
  if (at % stepsPerBar) errors.push(where + ': ' + at + ' steps is not a whole number of bars');
  return { list: out, steps: at };
}
/**
 * One line or figure read.
 * @param {string} text the line
 * @param {number} stepsPerBar steps per bar
 * @param {(name: string) => number} key a token's name as a number, or NaN
 * @param {string[]} errors gets what is wrong
 * @param {string} where the line's name in an error
 * @returns {{ list: Token[], steps: number }} the tokens that sound, and the line's length in steps
 */
function readLine(text, stepsPerBar, key, errors, where) {
  /** @type {Token[]} */
  const out = [];
  let at = 0,
    len = 4;
  for (let word of words(text)) {
    if (word === '|') {
      if (at % stepsPerBar) errors.push(where + ': bar line at step ' + at);
      continue;
    }
    let accent = 0;
    const end = word.charAt(word.length - 1);
    if (end === '^' || end === '_') {
      accent = end === '^' ? 1 : -1;
      word = word.slice(0, -1);
    }
    const parts = word.split(':');
    if (parts[1] !== undefined) len = Number(parts[1]);
    if (!(len > 0)) {
      errors.push(where + ': bad length in "' + word + '"');
      len = 4;
      continue;
    }
    if (parts[0] !== '-') {
      const keys = parts[0].split('+').map(key);
      if (
        keys.some(function (note) {
          return Number.isNaN(note);
        })
      ) {
        errors.push(where + ': bad note "' + word + '"');
      } else out.push({ at, len, keys, accent });
    }
    at += len;
  }
  return { list: out, steps: at };
}
/**
 * A line's token as a number.
 * @param {string} name a note or drum name
 * @returns {number} the MIDI note, or NaN
 */
function noteKey(name) {
  return DRUM[name] !== undefined ? DRUM[name] : pitch(name);
}
/**
 * A figure's token as a number.
 * @param {string} name a chord tone's number, or x
 * @returns {number} 0 to 9 (9 is x), or NaN
 */
function figureKey(name) {
  return name === 'x' ? 9 : /^\d$/.test(name) ? Number(name) : NaN;
}
/**
 * The chord laid out from `lowest` upward.
 * @param {Chord} harmony the chord
 * @param {number} lowest the lowest MIDI note
 * @param {boolean} fold keep the triad inside one octave
 * @returns {{ triad: number[], x: number, all: number[] }} the triad, its fourth tone (x, or the triad's top), and
 *   every tone
 */
function voicing(harmony, lowest, fold) {
  let triad;
  if (fold) {
    triad = [
      above(harmony.root + harmony.intervals[0], lowest),
      above(harmony.root + harmony.intervals[1], lowest),
      above(harmony.root + harmony.intervals[2], lowest),
    ].sort(function (left, right) {
      return left - right;
    });
  } else {
    const bass = above(harmony.bass, lowest);
    triad = [bass];
    for (let i = 0; i < 3; i++) {
      const pitchClass = (harmony.root + harmony.intervals[i]) % 12;
      if (pitchClass !== harmony.bass % 12) triad.push(above(pitchClass, triad[triad.length - 1] + 1));
    }
    if (triad.length < 3) triad.push(triad[0] + 12);
    triad.length = 3;
  }
  const top = harmony.intervals.length > 3 ? above(harmony.root + harmony.intervals[3], triad[1]) : triad[2];
  return {
    triad,
    x: top,
    all: harmony.intervals.length > 3 ? triad.concat([above(harmony.root + harmony.intervals[3], lowest)]) : triad,
  };
}
/**
 * A section's line.
 * @param {string | Record<string, string> | undefined} map one line, or one per section name
 * @param {string} name the section
 * @param {Record<string, string>} like a section that uses another's lines
 * @returns {string | undefined} the line, or undefined when the section has none
 */
function sectionOf(map, name, like) {
  if (map && typeof map === 'object') {
    if (map[name] !== undefined) return map[name];
    if (like && like[name] !== undefined && map[like[name]] !== undefined) return map[like[name]];
    return undefined;
  }
  return map; // one string for every section
}

/**
 * Works a score out.
 * @param {ScoreSpec} spec the score
 * @returns {{ bars: number, voices: TrackVoice[], meta: ScoreMeta }} the defineTrack fields, and what the checks
 *   read
 */
function expand(spec) {
  /** @type {string[]} */
  const errors = [];
  const stepsPerBar = spec.stepsPerBar,
    like = spec.like || {},
    pulse = spec.beat || 4;
  const form = words(spec.form);
  const seconds = []; // { name, at (steps), steps, chords }
  let total = 0;
  for (const name of form) {
    const chords = readChords(sectionOf(spec.chords, name, like), stepsPerBar, errors, 'chords ' + name);
    seconds.push({ name, at: total, steps: chords.steps, chords: chords.list });
    total += chords.steps;
  }
  /** @type {ChordAt[]} the chord timeline of the whole loop */
  const harmony = [];
  for (const section of seconds) {
    for (const entry of section.chords) harmony.push({ at: section.at + entry.at, len: entry.len, chord: entry.chord });
  }
  /**
   * The chord sounding at a step.
   * @param {number} step the step
   * @returns {Chord | null} the chord; null when the score has none
   */
  const chordAt = function (step) {
    for (let i = harmony.length - 1; i >= 0; i--) if (harmony[i].at <= step) return harmony[i].chord;
    return harmony.length ? harmony[0].chord : null;
  };
  const voices = [],
    rows = [];
  const src = Array.isArray(spec.voices) ? spec.voices : [];
  for (let voiceIndex = 0; voiceIndex < src.length; voiceIndex++) {
    const voice = src[voiceIndex];
    /** @type {number[][]} */
    const notes = [];
    /** @type {ScoreEvent[]} */
    const events = [];
    const base = typeof voice.from === 'number' && src[voice.from] ? src[voice.from] : voice;
    const sectionNames = voice.on ? words(voice.on) : null,
      transpose = voice.transpose || 0,
      velocity0 = voice.velocity === undefined ? 0.8 : voice.velocity;
    const percussion = (voice.role || base.role) === 'perc';
    const lift = voice.accent === undefined ? (percussion ? 0 : 0.08) : voice.accent;
    /**
     * Adds a note.
     * @param {number} at its step in the loop
     * @param {number} len its length in steps
     * @param {number} midi its MIDI note
     * @param {number} accent 1 louder, -1 softer, 0 as written
     */
    const put = function (at, len, midi, accent) {
      const beat = at % stepsPerBar === 0 ? 1 : at % pulse === 0 ? 0 : -1;
      let velocity = velocity0 * (1 + lift * beat) * (accent > 0 ? 1.22 : accent < 0 ? 0.7 : 1);
      velocity = Math.round(clamp(velocity, 0.05, 1) * 100) / 100;
      notes.push([Math.floor(at / stepsPerBar), at % stepsPerBar, midi + transpose, len, velocity]);
      events.push({ at, len, midi: midi + transpose, velocity });
    };
    for (const section of seconds) {
      if (sectionNames && sectionNames.indexOf(section.name) < 0) continue;
      const where = 'voice ' + voiceIndex + ' (' + voice.instrument + ') section ' + section.name;
      if (base.lines) {
        const lineText = sectionOf(base.lines, section.name, like);
        if (lineText === undefined) continue;
        const line = readLine(lineText, stepsPerBar, noteKey, errors, where);
        const fits = base.loop
          ? line.steps > 0 && line.steps % stepsPerBar === 0 && section.steps % line.steps === 0
          : line.steps === section.steps;
        if (!fits) {
          errors.push(where + ': the line is ' + line.steps + ' steps, the section ' + section.steps);
          continue;
        }
        for (let off = 0; off < section.steps; off += line.steps) {
          for (const note of line.list) {
            for (const key of note.keys) put(section.at + off + note.at, note.len, key, note.accent);
          }
        }
      } else if (base.figure !== undefined) {
        const figureText = sectionOf(base.figure, section.name, like);
        if (figureText === undefined) continue;
        const figure = readLine(figureText, stepsPerBar, figureKey, errors, where);
        if (!(figure.steps > 0) || figure.steps % stepsPerBar) {
          errors.push(where + ': the figure is ' + figure.steps + ' steps');
          continue;
        }
        for (let off = 0; off < section.steps; off += figure.steps) {
          for (const note of figure.list) {
            const at = section.at + off + note.at,
              chordNow = chordAt(at);
            if (at >= section.at + section.steps || !chordNow) break;
            const voiced = voicing(chordNow, base.lowest || 48, base.voicing === 'fold');
            for (const key of note.keys) {
              put(at, note.len, key === 9 ? voiced.x : voiced.triad[key % 3] + 12 * Math.floor(key / 3), note.accent);
            }
          }
        }
      } else if (base.hold) {
        for (const entry of section.chords) {
          const voiced = voicing(entry.chord, base.lowest || 48, base.voicing !== 'root');
          const tones = base.hold === 5 ? [voiced.triad[0], voiced.triad[0] + 7] : voiced.all;
          for (const tone of tones) put(section.at + entry.at, entry.len, tone, 0);
        }
      } else errors.push(where + ': no lines, figure or hold');
    }
    /** @type {TrackVoice} */
    const row = {
      instrument: voice.instrument,
      volume: Math.round(voice.volume * (spec.gain || 1) * 1000) / 1000,
      notes,
    };
    if (voice.reverb !== undefined) row.reverb = voice.reverb;
    voices.push(row);
    rows.push({ instrument: voice.instrument, role: voice.role || base.role || 'harmony', events });
  }
  const root = pitch(spec.key || 'd'),
    mode = MODES[spec.mode || 'minor'] || MODES.minor;
  const scale = mode.map(function (interval) {
    return (root + interval) % 12;
  });
  const chroma = (spec.chroma || []).map(pitch);
  return {
    bars: total / stepsPerBar,
    voices,
    meta: {
      errors,
      key: spec.key || 'd',
      mode: spec.mode || 'minor',
      root,
      scale,
      chroma,
      stepsPerBar,
      steps: total,
      form,
      sections: seconds,
      harmony,
      chordAt,
      voices: rows,
      beat: spec.beat || 4,
      note: spec.note || '',
    },
  };
}

/**
 * One voice of a score, in the notation above. It plays `lines`, a figure (`figure`) or held chords (`hold`).
 * @typedef {object} ScoreVoice
 * @property {string} instrument the instrument id
 * @property {number} volume its level, 0 to 1
 * @property {string} [role] 'lead', 'harmony' (the default), 'bass' or 'perc', for the checks
 * @property {string | Record<string, string>} [lines] a line, or one per section name
 * @property {string | Record<string, string>} [figure] a figure, or one per section name
 * @property {number} [hold] 1: the whole chord, held; 5: root and fifth
 * @property {number} [lowest] the lowest MIDI note of the octave the chord is laid into, 48 by default
 * @property {string} [voicing] 'root' or 'fold'
 * @property {string} [on] the sections it plays in, space-separated; all when left out
 * @property {number} [from] plays the lines, figure or chords of that voice instead
 * @property {number} [transpose] semitones added to every note
 * @property {number} [loop] 1: a short line repeats to fill each section
 * @property {number} [velocity] the velocity, 0.8 by default
 * @property {number} [accent] how much louder on the bar line and softer between pulses
 * @property {number} [reverb] the voice's reverb send
 */
/**
 * What a score works out to, for the checks.
 * @typedef {object} ScoreMeta
 * @property {string[]} errors what is wrong with the score
 * @property {string} key the key's tone
 * @property {string} mode the scale's name
 * @property {number} root the key as a pitch class
 * @property {number[]} scale the scale's pitch classes
 * @property {number[]} chroma the listed tones outside it, as pitch classes
 * @property {number} stepsPerBar steps per bar
 * @property {number} steps the loop's length in steps
 * @property {string[]} form the sections in playing order
 * @property {Section[]} sections each section
 * @property {ChordAt[]} harmony the chords of the whole loop
 * @property {(step: number) => Chord | null} chordAt the chord sounding at a step; null when there is none
 * @property {{ instrument: string, role: string, events: ScoreEvent[] }[]} voices each voice's notes
 * @property {number} beat steps per pulse
 * @property {string} note the score's note for the reader
 */
/**
 * A score in the notation above.
 * @typedef {object} ScoreSpec
 * @property {number} bpm beats per minute
 * @property {number} stepsPerBar steps per bar; one step is a sixteenth note
 * @property {number} [beat] steps per pulse, 4 by default (6 for 6/8)
 * @property {string} [key] the key's tone, 'd' by default
 * @property {string} [mode] the scale, 'minor' by default
 * @property {string[]} [chroma] the tones outside the scale the checks allow
 * @property {string} form the sections in playing order, space-separated
 * @property {Record<string, string>} [like] a section that uses another's chords and lines where it has none
 * @property {string | Record<string, string>} chords the chord line, or one per section name
 * @property {ScoreVoice[]} voices the voices
 * @property {number} [gain] multiplies every voice's level
 * @property {string} [note] a note for the reader, kept in meta
 */
/**
 * Turns a score written in the notation above into the kernel's defineTrack shape. Nothing is expanded until
 * bars, voices or meta is first read.
 * @param {ScoreSpec} spec the score (see the example at the top of this file)
 * @returns {{ bpm: number, stepsPerBar: number, readonly bars: number,
 *   readonly voices: TrackVoice[], readonly meta: ScoreMeta }}
 *   the track; meta.errors lists what is wrong with the score
 */
export function score(spec) {
  /** @type {{ bars: number, voices: TrackVoice[], meta: ScoreMeta } | null} */
  let built = null;
  const build = function () {
    return built || (built = expand(spec));
  };
  return {
    bpm: spec.bpm,
    stepsPerBar: spec.stepsPerBar,
    get bars() {
      return build().bars;
    },
    get voices() {
      return build().voices;
    },
    get meta() {
      return build().meta;
    },
  };
}
