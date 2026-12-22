// Shared helpers of the music unit tests (not a test file): reads a fallback track the way a
// music teacher would mark it. Nobody can listen in the test container, so the written score is
// checked by rule, and the rendered sound is measured separately (tests/e2e/audio.music.mjs).
import { TRACK_IDS } from '../../src/core/const.js';
import { Registry } from '../../src/core/registry.js';
import '../../src/audio/instruments/band.js';
import '../../src/audio/instruments/drums.js';
for (const id of TRACK_IDS) await import('../../src/audio/tracks/' + id + '.js');

export { TRACK_IDS };
/** @typedef {ReturnType<typeof import('../../src/audio/tracks/_score.js').score>} ScoreTrack a track written as a score */
/** @typedef {NonNullable<ReturnType<typeof import('../../src/audio/tracks/_score.js').chord>>} Chord a chord, read */
/** @typedef {{ at: number, len: number, midi: number }} NoteEvent one note of a voice, in steps */
/** The twelve pitch names from C, with flats where the score's keys use them. */
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
/**
 * The name of a MIDI note, with its octave: 60 is C4.
 * @param {number} midi a MIDI note number
 * @returns {string} the note's name, such as 'Eb4'
 */
export function noteName(midi) {
  return NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}
/**
 * The head of the "come home" tune: up a fourth, then three steps back down to where it began. Its three diatonic
 * shapes in semitones; which one a tune uses depends on the degree it starts from.
 */
const HEAD = [
  [5, -2, -1, -2],
  [5, -2, -2, -1],
  [5, -1, -2, -2],
];
/** The head of the tune upside down: down a fourth, then three steps back up. */
const MIRROR = HEAD.map((shape) => shape.map((interval) => -interval));
/** The tune's walk home missing: it lands a semitone under the note it left. */
const BROKEN = [[5, -2, -2, -2]]; // the walk home misses: it lands a semitone under the note it left

/**
 * Whether two runs of intervals are the same.
 * @param {number[]} left one run
 * @param {number[]} right the other
 * @returns {boolean} whether they match, interval for interval
 */
function same(left, right) {
  return left.length === right.length && left.every((value, i) => value === right[i]);
}
/**
 * Where a shape of intervals occurs in a voice's run of single notes (of notes struck together, the first counts).
 * @param {{ at: number, midi: number }[]} events the voice's notes in time order
 * @param {number[][]} shapes interval shapes in semitones, four intervals each
 * @returns {{ at: number, from: number }[]} the step and the MIDI note where each match starts
 */
function findShape(events, shapes) {
  /** @type {{ at: number, midi: number }[]} */
  const mono = [];
  for (const event of events) {
    if (mono.length && mono[mono.length - 1].at === event.at) continue;
    mono.push(event);
  }
  const hits = [];
  for (let i = 0; i + 4 < mono.length; i++) {
    const intervals = [1, 2, 3, 4].map((k) => mono[i + k].midi - mono[i + k - 1].midi);
    if (shapes.some((shape) => same(shape, intervals))) hits.push({ at: mono[i].at, from: mono[i].midi });
  }
  return hits;
}

/**
 * Where a tune's head is quoted: the instrument, the bar and the note it starts from.
 * @typedef {{ instrument: string, bar: number, from: string }} Quote
 */
/**
 * The marks of one track, as analyze gives them.
 * @typedef {object} Marks
 * @property {string} id the track
 * @property {string[]} errors the track's own notation errors
 * @property {string} key the key and mode, such as 'Eb major'
 * @property {number} bpm beats a minute
 * @property {number} bars bars in the loop
 * @property {number} stepsPerBar steps a bar
 * @property {number} seconds the loop's length, to a tenth
 * @property {string} form the sections in order
 * @property {number} voices how many voices
 * @property {number} notes how many notes in all
 * @property {string[]} offScale the notes outside the scale and the listed tones
 * @property {Record<string, number>} chroma how often each listed tone outside the scale sounds
 * @property {Record<string, string>} range each tune's lowest and highest note
 * @property {string[]} leaps the awkward leaps, and any tune range over 19 semitones
 * @property {string[]} clashes tune notes on a strong step a semitone (or a minor ninth) from another voice, or a
 *   semitone from a tone of the chord that is not their own
 * @property {number} strongTotal tune notes sounding on a strong step, one count a note and step
 * @property {number} strongChord of those, the ones on a chord tone
 * @property {string} turn the last chord to the first, at the loop
 * @property {string} turnTune each tune's last note to its first, at the loop
 * @property {string[]} seam what goes wrong over the loop's seam
 * @property {number} perSecond notes struck a second
 * @property {number} poly the most notes sounding at once
 * @property {Quote[]} head where the tune's head is quoted
 * @property {Quote[]} mirror where it is quoted upside down
 * @property {Quote[]} broken where it is quoted with the walk home missing
 * @property {string[]} chords each section's chords, once each
 */
/**
 * Whether a registered track was written as a score: score() gives a track its tempo, its length and its notation.
 * @param {import('../../src/audio/music.js').TrackDefinition | undefined} definition the track, if registered
 * @returns {definition is ScoreTrack} true for a score
 */
function isScore(definition) {
  return (
    definition !== undefined &&
    definition.meta !== undefined &&
    definition.bpm !== undefined &&
    definition.bars !== undefined &&
    definition.stepsPerBar !== undefined
  );
}
/**
 * Marks one fallback track by rule, as a music teacher would read its written score: key, form, range, leaps,
 * density, polyphony, the turnaround at the loop and where the "come home" tune sits.
 * @param {string} id a track id of TRACK_IDS
 * @returns {Marks} the marks, one field each; `errors` lists the track's own notation errors
 * @throws {Error} when the track is not registered as a score
 */
export function analyze(id) {
  // Every fallback track is written as a score (src/audio/tracks/_score.js).
  const definition = Registry.get('track', id);
  if (!isScore(definition)) throw new Error(id + ' is not a registered score');
  const meta = definition.meta,
    stepsPerBar = meta.stepsPerBar,
    steps = meta.steps;
  const stepSeconds = 60 / definition.bpm / 4;
  const pitched = meta.voices.filter((voice) => voice.role !== 'perc');
  const leads = meta.voices.filter((voice) => voice.role === 'lead' || voice.role === 'counter');
  const strong = (/** @type {number} */ at) =>
    at % stepsPerBar === 0 || (meta.beat === 6 ? at % stepsPerBar === 6 : stepsPerBar === 16 && at % stepsPerBar === 8);
  /** @type {Marks} */
  const out = {
    id,
    errors: meta.errors.slice(),
    key: meta.key.toUpperCase().replace(/B$/, 'b') + ' ' + meta.mode,
    bpm: definition.bpm,
    bars: definition.bars,
    stepsPerBar,
    seconds: Math.round(steps * stepSeconds * 10) / 10,
    form: meta.form.join(' '),
    voices: meta.voices.length,
    notes: 0,
    offScale: [],
    chroma: {},
    range: {},
    leaps: [],
    clashes: [],
    strongTotal: 0,
    strongChord: 0,
    seam: [],
    head: [],
    mirror: [],
    broken: [],
    perSecond: 0,
    poly: 0,
    turn: '',
    turnTune: '',
    chords: [],
  };
  // 1. Every note in the scale, or one of the listed tones outside it.
  for (const voice of pitched) {
    for (const event of voice.events) {
      const pitchClass = ((event.midi % 12) + 12) % 12;
      if (meta.scale.indexOf(pitchClass) >= 0) continue;
      if (meta.chroma.indexOf(pitchClass) >= 0) {
        out.chroma[NAMES[pitchClass]] = (out.chroma[NAMES[pitchClass]] || 0) + 1;
      } else {
        out.offScale.push(
          voice.instrument + ' ' + noteName(event.midi) + ' at bar ' + (Math.floor(event.at / stepsPerBar) + 1),
        );
      }
    }
  }
  for (const voice of meta.voices) out.notes += voice.events.length;
  // 2. Each tune: its range, and no awkward leap (a tritone, a seventh, more than an octave).
  for (const voice of leads) {
    if (!voice.events.length) continue;
    let lowest = 127,
      highest = 0;
    for (const event of voice.events) {
      if (event.midi < lowest) lowest = event.midi;
      if (event.midi > highest) highest = event.midi;
    }
    out.range[voice.instrument + (voice.role === 'counter' ? ' (counter)' : '')] =
      noteName(lowest) + ' to ' + noteName(highest) + ' (' + (highest - lowest) + ')';
    if (highest - lowest > 19) out.leaps.push(voice.instrument + ': range of ' + (highest - lowest) + ' semitones');
    for (let i = 1; i < voice.events.length; i++) {
      const previous = voice.events[i - 1],
        current = voice.events[i];
      if (current.at === previous.at) continue;
      const leap = Math.abs(current.midi - previous.midi),
        rest = current.at - (previous.at + previous.len);
      const ok =
        leap <= 5 || leap === 7 || leap === 8 || leap === 9 || leap === 12 || (rest >= stepsPerBar && leap <= 12);
      if (!ok) {
        out.leaps.push(
          voice.instrument +
            ': ' +
            noteName(previous.midi) +
            ' to ' +
            noteName(current.midi) +
            ' at bar ' +
            (Math.floor(current.at / stepsPerBar) + 1),
        );
      }
    }
  }
  // 3. On strong beats: no tune note a semitone (or a minor ninth) from anything else that sounds, and none a
  //    semitone from a tone of the chord unless it is itself a chord tone.
  /** @type {(voice: { events: NoteEvent[] }, at: number) => NoteEvent[]} */
  const sounding = (voice, at) => voice.events.filter((event) => event.at <= at && at < event.at + event.len);
  for (const voice of leads) {
    for (const event of voice.events) {
      for (let at = event.at; at < event.at + event.len; at++) {
        if (!strong(at)) continue;
        const chord = /** @type {Chord} */ (meta.chordAt(at)),
          pitchClasses = chord.intervals.map((interval) => (chord.root + interval) % 12).concat([chord.bass]);
        const pitchClass = ((event.midi % 12) + 12) % 12,
          where =
            voice.instrument +
            ' ' +
            noteName(event.midi) +
            ' at bar ' +
            (Math.floor(at / stepsPerBar) + 1) +
            ' step ' +
            (at % stepsPerBar);
        out.strongTotal++;
        if (pitchClasses.indexOf(pitchClass) >= 0) out.strongChord++;
        else if (
          pitchClasses.some(
            (otherPitchClass) =>
              (pitchClass - otherPitchClass + 12) % 12 === 1 || (otherPitchClass - pitchClass + 12) % 12 === 1,
          )
        ) {
          out.clashes.push(where + ': a semitone from a tone of ' + chord.name);
        }
        for (const otherVoice of pitched) {
          if (otherVoice === voice) continue;
          // a semitone apart, or a minor ninth (the same clash an octave wider). A major seventh is not one.
          for (const otherEvent of sounding(otherVoice, at)) {
            if (Math.abs(otherEvent.midi - event.midi) % 12 === 1) {
              out.clashes.push(where + ': against ' + otherVoice.instrument + ' ' + noteName(otherEvent.midi));
            }
          }
        }
      }
    }
  }
  // 4. The seam: the last chord is not the first, the tune's last note is near its first, and nothing that
  //    rings over the end sits a semitone from the first chord.
  const first = meta.harmony[0].chord,
    last = meta.harmony[meta.harmony.length - 1].chord;
  out.turn = last.name + ' -> ' + first.name;
  if (last.name === first.name) out.seam.push('the last chord is the first chord (' + first.name + ')');
  // Each tune that sounds in both the last bar and the first: its last note to its first, a fifth at most (or the octave).
  /** @type {string[]} */
  const tune = [];
  for (const voice of meta.voices) {
    if (voice.role !== 'lead' || !voice.events.length) continue;
    const lastEvent = voice.events[voice.events.length - 1],
      firstEvent = voice.events[0],
      leap = Math.abs(lastEvent.midi - firstEvent.midi);
    if (lastEvent.at + lastEvent.len < steps - stepsPerBar || firstEvent.at >= stepsPerBar) continue;
    tune.push(voice.instrument + ' ' + noteName(lastEvent.midi) + ' -> ' + noteName(firstEvent.midi));
    if (leap > 7 && leap !== 12) out.seam.push(voice.instrument + ' leaps ' + leap + ' semitones over the seam');
  }
  out.turnTune = tune.join(', ') || 'the tune rests over the seam';
  const firstPitchClasses = first.intervals.map((interval) => (first.root + interval) % 12);
  for (const voice of pitched) {
    for (const event of voice.events) {
      if (event.at + event.len <= steps + 2) continue;
      const pitchClass = ((event.midi % 12) + 12) % 12;
      if (
        firstPitchClasses.indexOf(pitchClass) < 0 &&
        firstPitchClasses.some(
          (otherPitchClass) =>
            (pitchClass - otherPitchClass + 12) % 12 === 1 || (otherPitchClass - pitchClass + 12) % 12 === 1,
        )
      ) {
        out.seam.push(voice.instrument + ' ' + noteName(event.midi) + ' rings over the end against ' + first.name);
      }
    }
  }
  // 5. Room for effects and speech: how many notes start each second, and how many sound at once.
  let onsets = 0;
  const poly = new Uint8Array(steps + 1);
  for (const voice of pitched) {
    for (const event of voice.events) {
      onsets++;
      for (let step = event.at; step < Math.min(steps, event.at + event.len); step++) poly[step]++;
    }
  }
  out.perSecond = Math.round((onsets / (steps * stepSeconds)) * 10) / 10;
  for (let step = 0; step < steps; step++) if (poly[step] > out.poly) out.poly = poly[step];
  // 6. The tune's head, wherever it is quoted.
  for (const voice of pitched) {
    for (const hit of findShape(voice.events, HEAD)) {
      out.head.push({
        instrument: voice.instrument,
        bar: Math.floor(hit.at / stepsPerBar) + 1,
        from: noteName(hit.from),
      });
    }
    for (const hit of findShape(voice.events, MIRROR)) {
      out.mirror.push({
        instrument: voice.instrument,
        bar: Math.floor(hit.at / stepsPerBar) + 1,
        from: noteName(hit.from),
      });
    }
    for (const hit of findShape(voice.events, BROKEN)) {
      out.broken.push({
        instrument: voice.instrument,
        bar: Math.floor(hit.at / stepsPerBar) + 1,
        from: noteName(hit.from),
      });
    }
  }
  out.chords = meta.sections
    .map((section) => section.name + ': ' + section.chords.map((chord) => chord.chord.name).join(' '))
    .filter((value, i, list) => list.indexOf(value) === i);
  return out;
}
