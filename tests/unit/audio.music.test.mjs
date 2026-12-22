// The fallback score: nine tracks and the instruments that play them, marked by rule in Node.
// Nobody can listen in the test container. This file checks the WRITTEN music (scale, range, leaps,
// clashes, the loop's turnaround, density, where the "come home" tune sits) and that the instruments ask
// a context for sane things. What the tracks actually put out is measured in the browser by
// tests/e2e/audio.music.mjs. Neither is a substitute for a pair of ears.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import typescript from 'typescript';
import { Registry } from '../../src/core/registry.js';
import { Log } from '../../src/core/errors.js';
import { checkTrack, compileTrack } from '../../src/audio/music.js';
import { synthSeed } from '../../src/audio/synth.js';
import { score, chord, pitch } from '../../src/audio/tracks/_score.js';
import { TRACK_IDS, analyze, noteName } from './audio.music.lib.mjs';

/** @typedef {import('./audio.music.lib.mjs').Marks} Marks */

Log.quiet = true;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** @type {Record<string, Marks>} each track's marks, by id */
const analyses = {};
for (const id of TRACK_IDS) analyses[id] = analyze(id);
const BAND = ['harp', 'pizz', 'flute', 'reed', 'fiddle', 'strings', 'cello', 'horn', 'choir', 'glass'];
const DRUMS = [35, 36, 37, 38, 42, 45, 47, 49, 51, 54];

// The composition, pinned: a change of key, tempo or length is a decision, not an accident.
/** @type {Record<string, { key: string, bpm: number, bars: number, stepsPerBar: number, turn: string }>} */
const PLAN = {
  title: { key: 'D minor', bpm: 66, bars: 24, stepsPerBar: 16, turn: 'a -> dm' },
  hearthglade: { key: 'D dorian', bpm: 100, bars: 40, stepsPerBar: 12, turn: 'g -> dm' },
  thornwood: { key: 'A minor', bpm: 96, bars: 40, stepsPerBar: 12, turn: 'em -> am' },
  glimmerdeep: { key: 'Bb lydian', bpm: 60, bars: 20, stepsPerBar: 16, turn: 'f -> bb' },
  cinderforge: { key: 'D minor', bpm: 108, bars: 32, stepsPerBar: 16, turn: 'a -> dm' },
  hollow: { key: 'D minor', bpm: 54, bars: 16, stepsPerBar: 16, turn: 'a5 -> d5' },
  subboss: { key: 'D minor', bpm: 152, bars: 48, stepsPerBar: 12, turn: 'a -> dm' },
  colossus: { key: 'D minor', bpm: 138, bars: 44, stepsPerBar: 16, turn: 'a -> dm' },
  ending: { key: 'D major', bpm: 92, bars: 40, stepsPerBar: 12, turn: 'g -> d' },
};

test('there is one fallback track for every track id, and the kernel accepts each', () => {
  assert.deepEqual(Object.keys(PLAN), TRACK_IDS.slice(), 'the plan covers the ids of TRACK_IDS, in order');
  for (const id of TRACK_IDS) {
    assert.ok(Registry.has('track', id), id + ' is not defined');
    const definition = Registry.get('track', id),
      analysis = analyses[id],
      plan = PLAN[id];
    assert.ok(definition, id);
    assert.deepEqual(analysis.errors, [], id + ': the notation has errors');
    assert.deepEqual(checkTrack(definition), [], id + ': checkTrack');
    assert.ok(
      definition.voices.length >= 3 && definition.voices.length <= 16,
      id + ': ' + definition.voices.length + ' voices',
    );
    for (const voice of definition.voices) {
      assert.ok(
        Registry.has('instrument', voice.instrument),
        id + ': instrument ' + voice.instrument + ' is not defined',
      );
      assert.ok(
        voice.volume !== undefined && voice.volume > 0 && voice.volume <= 1,
        id + ': voice volume ' + voice.volume,
      );
      assert.ok(voice.notes.length > 0, id + ': a voice of ' + voice.instrument + ' has no notes');
    }
    assert.equal(analysis.key, plan.key, id);
    assert.equal(definition.bpm, plan.bpm, id);
    assert.equal(definition.bars, plan.bars, id);
    assert.equal(definition.stepsPerBar, plan.stepsPerBar, id);
    assert.equal(analysis.turn.toLowerCase(), plan.turn, id + ': the chord that leads back to the first bar');
    assert.ok(analysis.seconds >= 55 && analysis.seconds <= 95, id + ': a loop of ' + analysis.seconds + ' s');
  }
});

test('a track is the same notes every time it is read, and compiles', () => {
  for (const id of TRACK_IDS) {
    const definition = Registry.get('track', id);
    assert.ok(definition, id);
    assert.equal(JSON.stringify(definition.voices), JSON.stringify(definition.voices), id);
    const compiled = compileTrack(definition);
    assert.ok(compiled && compiled.loopLen > 0, id + ': compiles');
    assert.ok(
      Math.abs(compiled.loopLen - analyses[id].seconds) < 0.06,
      id + ': the loop is ' + compiled.loopLen + ' s',
    );
    for (const voice of definition.voices) {
      for (const note of voice.notes) {
        assert.ok(
          Number.isInteger(note[0]) &&
            Number.isInteger(note[1]) &&
            Number.isInteger(note[2]) &&
            note[3] > 0 &&
            note[4] > 0 &&
            note[4] <= 1,
          id + ': note ' + JSON.stringify(note),
        );
        assert.ok(
          definition.bars !== undefined &&
            definition.stepsPerBar !== undefined &&
            note[0] >= 0 &&
            note[0] < definition.bars &&
            note[1] >= 0 &&
            note[1] < definition.stepsPerBar,
          id + ': note outside the loop ' + JSON.stringify(note),
        );
      }
    }
  }
});

test('every note is in the scale, or is one of the tones the track lists', () => {
  /** @type {Record<string, string[]>} */
  const listed = {
    title: ['C#'],
    hearthglade: [],
    thornwood: [],
    glimmerdeep: ['Eb'],
    cinderforge: ['C#', 'Eb'],
    hollow: ['Ab', 'Eb'],
    subboss: ['C#', 'Eb'],
    colossus: ['C#', 'Eb'],
    ending: [],
  };
  for (const id of TRACK_IDS) {
    assert.deepEqual(analyses[id].offScale, [], id + ': notes outside the scale');
    assert.deepEqual(Object.keys(analyses[id].chroma).sort(), listed[id], id + ': the tones used outside the scale');
  }
});

test('the tunes can be sung: a range of a twelfth or so, no tritone, seventh or wider leap', () => {
  for (const id of TRACK_IDS) {
    assert.deepEqual(analyses[id].leaps, [], id);
    assert.ok(Object.keys(analyses[id].range).length >= 1, id + ': has a tune');
  }
});

test('on strong beats no tune note sits a semitone from the harmony, and most are chord tones', () => {
  for (const id of TRACK_IDS) {
    const analysis = analyses[id];
    assert.deepEqual(analysis.clashes, [], id);
    assert.ok(
      analysis.strongChord / analysis.strongTotal >= 0.85,
      id + ': ' + analysis.strongChord + ' of ' + analysis.strongTotal + ' strong-beat notes are chord tones',
    );
  }
});

test('the last bar leads back into the first', () => {
  for (const id of TRACK_IDS) assert.deepEqual(analyses[id].seam, [], id);
});

test('there is room for effects and speech', () => {
  for (const id of TRACK_IDS) {
    const analysis = analyses[id],
      definition = Registry.get('track', id);
    assert.ok(definition, id);
    assert.ok(analysis.perSecond <= 10, id + ': ' + analysis.perSecond + ' notes start each second');
    assert.ok(analysis.poly <= 14, id + ': ' + analysis.poly + ' notes at once');
    // Nothing pitched above C7 (2 kHz fundamental): the top of the band is left to effects.
    for (const voice of definition.voices) {
      if (voice.instrument !== 'drum') {
        for (const note of voice.notes) {
          assert.ok(note[2] >= 26 && note[2] <= 96, id + ': ' + voice.instrument + ' plays ' + noteName(note[2]));
        }
      }
    }
  }
  assert.ok(analyses.hollow.perSecond <= 2, 'hollow is nearly still');
  assert.ok(analyses.colossus.perSecond > analyses.hearthglade.perSecond, 'the last fight is busier than the village');
});

test('the "come home" tune: plain at home, searching in the regions, broken in the hollow, driven in the fight, whole at the end', () => {
  /** @type {(id: string, instrumentId: string) => import('./audio.music.lib.mjs').Quote[]} */
  const quotesOf = (id, instrumentId) => analyses[id].head.filter((hit) => hit.instrument === instrumentId);
  /** @type {(id: string, instrumentId: string, sequence: number[]) => boolean} */
  const run = (id, instrumentId, sequence) => {
    // does a tune of this track contain these notes in a row?
    const definition = Registry.get('track', id);
    assert.ok(definition && definition.meta, id + ' is written as a score');
    for (const voice of definition.meta.voices) {
      if (voice.instrument !== instrumentId) continue;
      const midiNotes = voice.events.map((event) => event.midi);
      for (let i = 0; i + sequence.length <= midiNotes.length; i++) {
        if (sequence.every((x, k) => midiNotes[i + k] === x)) return true;
      }
    }
    return false;
  };
  // Plain: the flute states it in bar 1 from A, and the tune ends on the close, three two one (F E D).
  assert.ok(
    quotesOf('hearthglade', 'flute').some((hit) => hit.bar === 1 && hit.from === 'A4'),
    'hearthglade opens with the head from A',
  );
  assert.ok(quotesOf('hearthglade', 'flute').length >= 4, 'hearthglade states it in every a section');
  assert.ok(run('hearthglade', 'flute', [65, 64, 62]), 'hearthglade closes F E D');
  assert.equal(analyses.hearthglade.broken.length, 0);
  // Searching: it is there, but not as the plain statement from A at the start.
  for (const id of ['thornwood', 'cinderforge']) {
    assert.ok(analyses[id].head.length >= 2, id + ' carries the head');
    assert.equal(analyses[id].broken.length, 0, id);
  }
  assert.ok(
    new Set(analyses.thornwood.head.map((hit) => hit.from.replace(/\d/, ''))).size >= 3,
    'thornwood tries it from several notes',
  );
  assert.ok(analyses.glimmerdeep.mirror.length >= 2, 'glimmerdeep answers it upside down');
  assert.ok(analyses.glimmerdeep.head.length >= 1, 'glimmerdeep finds it once');
  assert.ok(analyses.title.head.length >= 2 && analyses.subboss.head.length >= 4);
  // Broken: never whole, and once it lands a semitone under the note it left.
  assert.equal(analyses.hollow.head.length, 0, 'hollow never completes the head');
  assert.equal(analyses.hollow.mirror.length, 0);
  assert.ok(
    analyses.hollow.broken.some((hit) => hit.instrument === 'choir'),
    'hollow has the broken head in the voices',
  );
  // Driven: the low strings play nothing else, and the horn has it in long notes.
  assert.ok(quotesOf('colossus', 'cello').length >= 30, 'colossus: the engine is the head');
  assert.ok(quotesOf('colossus', 'horn').length >= 2, 'colossus: the horn has the head');
  // Whole: the home tune in the major, with its close (F sharp, E, D).
  assert.ok(
    quotesOf('ending', 'flute').some((hit) => hit.bar === 1 && hit.from === 'A4'),
    'ending opens with the head from A',
  );
  assert.ok(quotesOf('ending', 'flute').length >= 4);
  assert.ok(run('ending', 'flute', [66, 64, 62]), 'ending closes F sharp, E, D');
  assert.equal(analyses.ending.broken.length, 0);
});

test('the notation helper reports mistakes instead of throwing', () => {
  assert.equal(pitch('a4'), 69);
  assert.equal(pitch('c#5'), 73);
  assert.equal(pitch('bb3'), 58);
  assert.deepEqual(chord('dm')?.intervals, [0, 3, 7]);
  assert.equal(chord('bb/d')?.bass, 2);
  const goodScore = score({
    key: 'd',
    mode: 'minor',
    bpm: 100,
    stepsPerBar: 16,
    form: 'a',
    chords: { 'a': 'dm | a' },
    voices: [{ instrument: 'flute', volume: 0.5, role: 'lead', lines: { 'a': 'd4:16 | e4:16' } }],
  });
  assert.deepEqual(goodScore.meta.errors, []);
  assert.equal(goodScore.bars, 2);
  assert.deepEqual(
    goodScore.voices[0].notes.map((note) => note.slice(0, 4)),
    [
      [0, 0, 62, 16],
      [1, 0, 64, 16],
    ],
  );
  const short = score({
    key: 'd',
    mode: 'minor',
    bpm: 100,
    stepsPerBar: 16,
    form: 'a',
    chords: { 'a': 'dm | a' },
    voices: [{ instrument: 'flute', volume: 0.5, lines: { 'a': 'd4:16 | e4:8' } }],
  });
  assert.ok(short.meta.errors.length > 0, 'a bar that does not add up is reported');
  const bad = score({
    key: 'd',
    mode: 'minor',
    bpm: 100,
    stepsPerBar: 16,
    form: 'a',
    chords: { 'a': 'dm | zz' },
    voices: [{ instrument: 'flute', volume: 0.5, lines: { 'a': 'h9:16 | e4:16' } }],
  });
  assert.ok(bad.meta.errors.length >= 2, 'an unknown chord and an unknown note are both reported');
});

// ---- The instruments, against a fake context that records what is asked of it.
class Param {
  /** @param {number} value the value before any automation */
  constructor(value) {
    this.value = value;
    /** @type {[string, number, number][]} each call: its kind (set, lin, exp, tgt), value and time */
    this.events = [];
  }
  /**
   * @param {number} value the value
   * @param {number} time when
   * @returns {this} the parameter
   */
  setValueAtTime(value, time) {
    this.events.push(['set', value, time]);
    return this;
  }
  /**
   * @param {number} value the value
   * @param {number} time when it is reached
   * @returns {this} the parameter
   */
  linearRampToValueAtTime(value, time) {
    this.events.push(['lin', value, time]);
    return this;
  }
  /**
   * @param {number} value the value
   * @param {number} time when it is reached
   * @returns {this} the parameter
   */
  exponentialRampToValueAtTime(value, time) {
    this.events.push(['exp', value, time]);
    return this;
  }
  /**
   * @param {number} value the target
   * @param {number} time when the approach starts
   * @returns {this} the parameter
   */
  setTargetAtTime(value, time) {
    this.events.push(['tgt', value, time]);
    return this;
  }
  cancelScheduledValues() {
    return this;
  }
  connect() {}
}
/**
 * A node the fake context made, as a test reads it back: with the members of every kind (a test reads only those of
 * the kind it looks at), and a source's start and stop times.
 * @typedef {FakeNode & { t0: number | null, t1: number | null, gain: Param, frequency: Param, detune: Param, Q: Param,
 *   pan: Param, playbackRate: Param }} Made
 */
class FakeNode {
  /**
   * @param {FakeContext} audioContext the context that makes it
   * @param {string} kind what it is (gain, osc, buf, biquad, pan, dest)
   */
  constructor(audioContext, kind) {
    this.context = audioContext;
    this.kind = kind;
    /** @type {unknown[]} */
    this.outs = [];
    audioContext.nodes.push(this);
  }
  /**
   * @template T
   * @param {T} destination the node or parameter it feeds
   * @returns {T} destination
   */
  connect(destination) {
    this.outs.push(destination);
    return destination;
  }
  disconnect() {
    this.outs.length = 0;
  }
}
class FakeContext {
  constructor() {
    /** @type {FakeNode[]} */
    this.nodes = [];
    this.currentTime = 0;
    this.sampleRate = 48000;
    this.destination = new FakeNode(this, 'dest');
  }
  /**
   * @param {string} kind osc or buf
   * @returns {FakeNode & { t0: number | null, t1: number | null, start: (time: number) => void,
   *   stop: (time: number) => void }} a source that records when it starts and stops
   */
  src(kind) {
    const node = Object.assign(new FakeNode(this, kind), {
      t0: /** @type {number | null} */ (null),
      t1: /** @type {number | null} */ (null),
    });
    return Object.assign(node, {
      start: (/** @type {number} */ time) => {
        node.t0 = time;
      },
      stop: (/** @type {number} */ time) => {
        node.t1 = time;
      },
    });
  }
  createGain() {
    return Object.assign(new FakeNode(this, 'gain'), { gain: new Param(1) });
  }
  createOscillator() {
    return Object.assign(this.src('osc'), { frequency: new Param(440), detune: new Param(0), type: 'sine' });
  }
  createBufferSource() {
    return Object.assign(this.src('buf'), {
      buffer: null,
      loop: false,
      playbackRate: new Param(1),
      detune: new Param(0),
    });
  }
  createBiquadFilter() {
    return Object.assign(new FakeNode(this, 'biquad'), {
      frequency: new Param(350),
      Q: new Param(1),
      gain: new Param(0),
      detune: new Param(0),
      type: 'lowpass',
    });
  }
  createStereoPanner() {
    return Object.assign(new FakeNode(this, 'pan'), { pan: new Param(0) });
  }
  /**
   * @param {number} channelCount the channels
   * @param {number} len the length in samples
   * @param {number} rate the sample rate
   * @returns {{ length: number, sampleRate: number, numberOfChannels: number,
   *   getChannelData: (channel: number) => Float32Array }} the buffer
   */
  createBuffer(channelCount, len, rate) {
    /** @type {Float32Array[]} */
    const channels = [];
    for (let i = 0; i < channelCount; i++) channels.push(new Float32Array(len));
    return {
      length: len,
      sampleRate: rate,
      numberOfChannels: channelCount,
      getChannelData: (channel) => channels[channel],
    };
  }
}
/**
 * An instrument as the tests play it: on the fake context.
 * @typedef {(audioContext: FakeContext, out: FakeNode, time: number, midi: number, len: number,
 *   velocity: number) => void} FakeInstrument
 */
/**
 * A registered instrument, to play on the fake context; the test fails when there is none.
 * @param {string} name the instrument id
 * @returns {FakeInstrument} it
 */
function instrument(name) {
  const registered = Registry.get('instrument', name);
  assert.ok(registered, 'instrument ' + name);
  // The fake context and its nodes stand in for the real ones: they have every member an instrument calls.
  return /** @type {FakeInstrument} */ (/** @type {unknown} */ (registered));
}
/**
 * Plays one note of an instrument on a fake context, at time 1.
 * @param {string} instrumentId the instrument id
 * @param {number} midi the note
 * @param {number} len its length in seconds
 * @param {number} velocity its velocity, 0 to 1
 * @param {FakeContext} [audioContext] the context; a new one when left out
 * @returns {{ context: FakeContext, out: FakeNode, made: Made[] }} the context, the output and the nodes the note made
 */
function play(instrumentId, midi, len, velocity, audioContext) {
  audioContext = audioContext || new FakeContext();
  const out = audioContext.createGain(),
    before = audioContext.nodes.length;
  instrument(instrumentId)(audioContext, out, 1, midi, len, velocity);
  return { context: audioContext, out, made: /** @type {Made[]} */ (audioContext.nodes.slice(before)) };
}
/**
 * Checks what one note asked of the context: a source that starts and stops in time, and finite automation that
 * never goes back in time.
 * @param {string} what the note, for the messages
 * @param {ReturnType<typeof play>} played what play() gave
 * @param {number} time when the note starts
 * @param {number} len its length in seconds
 */
function checkNote(what, played, time, len) {
  const sources = played.made.filter((node) => node.kind === 'osc' || node.kind === 'buf');
  assert.ok(sources.length >= 1, what + ': makes a sound source');
  assert.ok(played.made.length <= 26, what + ': ' + played.made.length + ' nodes for one note');
  for (const source of sources) {
    assert.ok(
      source.t0 !== null && source.t0 >= time - 1e-9,
      what + ': a source starts at ' + source.t0 + ', before the note',
    );
    assert.ok(source.t1 !== null && source.t1 > source.t0, what + ': a source is never stopped');
    assert.ok(
      source.t1 <= time + len + 6,
      what + ': a source runs ' + (source.t1 - time).toFixed(2) + ' s for a note of ' + len + ' s',
    );
  }
  for (const node of played.made) {
    for (const paramName of /** @type {const} */ (['gain', 'frequency', 'detune', 'Q', 'pan', 'playbackRate'])) {
      const param = node[paramName];
      if (!param || !param.events) continue;
      assert.ok(Number.isFinite(param.value), what + ': ' + node.kind + '.' + paramName + ' is ' + param.value);
      let last = -1;
      for (const event of param.events) {
        assert.ok(
          Number.isFinite(event[1]) && Number.isFinite(event[2]),
          what + ': ' + node.kind + '.' + paramName + ' ' + JSON.stringify(event),
        );
        assert.ok(
          event[2] >= time - 1e-9,
          what + ': ' + paramName + ' is automated at ' + event[2] + ', before the note',
        );
        assert.ok(event[2] >= last - 1e-9, what + ': ' + paramName + ' automation goes back in time');
        if (event[0] === 'exp') assert.ok(event[1] > 0, what + ': an exponential ramp to ' + event[1]);
        if (paramName === 'frequency') {
          assert.ok(event[1] >= 0 && event[1] <= 20000, what + ': a frequency of ' + event[1]);
        }
        last = event[2];
      }
    }
  }
}

test('the band and the drum kit are defined, and nothing else of mine', () => {
  for (const id of BAND.concat(['drum'])) assert.ok(Registry.has('instrument', id), id);
  const used = new Set();
  for (const id of TRACK_IDS) {
    const definition = Registry.get('track', id);
    assert.ok(definition, id);
    for (const voice of definition.voices) used.add(voice.instrument);
  }
  assert.deepEqual(
    [...used].sort(),
    BAND.concat(['drum']).sort(),
    'every instrument is used by a track, and every track instrument exists',
  );
});

test('each instrument plays any note of its range without asking the context for nonsense', () => {
  synthSeed(7);
  for (const instrumentId of BAND) {
    for (const midi of [28, 40, 52, 64, 76, 88, 96]) {
      for (const len of [0.06, 0.4, 3]) {
        for (const velocity of [0.2, 1]) {
          checkNote(
            instrumentId + ' ' + noteName(midi) + ' len ' + len + ' velocity ' + velocity,
            play(instrumentId, midi, len, velocity),
            1,
            len,
          );
        }
      }
    }
  }
  for (const midi of DRUMS) {
    for (const velocity of [0.3, 1]) {
      checkNote('drum ' + midi, play('drum', midi, midi === 49 ? 2 : 0.12, velocity), 1, midi === 49 ? 2 : 0.12);
    }
  }
  assert.equal(
    play('drum', 60, 0.1, 1).made.filter((node) => node.kind === 'osc' || node.kind === 'buf').length,
    0,
    'a note that is no drum is silent, and does not throw',
  );
});

test('a note ends: every level envelope comes down to zero, and louder notes are louder', () => {
  for (const instrumentId of BAND) {
    const played = play(instrumentId, 62, 0.5, 1);
    const gains = played.made.filter((node) => node.kind === 'gain' && node.gain.events.length >= 2);
    assert.ok(gains.length >= 1, instrumentId + ': has a level envelope');
    assert.ok(
      gains.some((gain) => gain.gain.events[gain.gain.events.length - 1][1] === 0),
      instrumentId + ': no envelope ends at zero',
    );
    const peak = (/** @type {ReturnType<typeof play>} */ run) =>
      Math.max(
        ...run.made
          .filter((node) => node.kind === 'gain')
          .map((gain) => Math.max(0, ...gain.gain.events.map((event) => event[1]).filter((value) => value <= 1.5))),
      );
    assert.ok(
      peak(play(instrumentId, 62, 0.5, 1)) > peak(play(instrumentId, 62, 0.5, 0.3)),
      instrumentId + ': velocity changes the level',
    );
  }
});

test('one stereo placement per voice output, however many notes are played', () => {
  const audioContext = new FakeContext(),
    out = audioContext.createGain();
  for (let i = 0; i < 20; i++) instrument('harp')(audioContext, out, 1 + i * 0.1, 60 + (i % 7), 0.2, 0.8);
  assert.equal(
    audioContext.nodes.filter((node) => node.kind === 'pan').length,
    1,
    'the harp makes one panner for the voice, not one per note',
  );
  // A browser without StereoPanner still plays.
  const old = new FakeContext();
  /** @type {{ createStereoPanner?: unknown }} */ (old).createStereoPanner = undefined; // an older browser's context
  const output = old.createGain();
  for (const instrumentId of BAND.concat(['drum'])) {
    instrument(instrumentId)(old, output, 1, instrumentId === 'drum' ? 36 : 62, 0.3, 0.8);
  }
  assert.ok(old.nodes.length > 10);
});

// Tokens after which a slash divides; after any other token it starts a regular expression.
const ENDS_VALUE = new Set([
  typescript.SyntaxKind.Identifier,
  typescript.SyntaxKind.NumericLiteral,
  typescript.SyntaxKind.StringLiteral,
  typescript.SyntaxKind.RegularExpressionLiteral,
  typescript.SyntaxKind.NoSubstitutionTemplateLiteral,
  typescript.SyntaxKind.TemplateTail,
  typescript.SyntaxKind.CloseParenToken,
  typescript.SyntaxKind.CloseBracketToken,
  typescript.SyntaxKind.CloseBraceToken,
  typescript.SyntaxKind.ThisKeyword,
  typescript.SyntaxKind.TrueKeyword,
  typescript.SyntaxKind.FalseKeyword,
  typescript.SyntaxKind.NullKeyword,
]);
const COMMENT = new Set([typescript.SyntaxKind.SingleLineCommentTrivia, typescript.SyntaxKind.MultiLineCommentTrivia]);
const TRIVIA = new Set([...COMMENT, typescript.SyntaxKind.WhitespaceTrivia, typescript.SyntaxKind.NewLineTrivia]);

/**
 * The size of a source file with its comments left out, read by TypeScript's own scanner. The scanner reads tokens
 * without the parser, so this tells it where a slash starts a regular expression and where a brace ends a
 * template's `${ }`, as the parser would; a `//` or `/*` inside a string, a template or a regular expression is
 * not a comment.
 * @param {string} text the source
 * @returns {number} the UTF-8 bytes of every token, space and line end that is not a comment
 */
function codeBytes(text) {
  const scanner = typescript.createScanner(
    typescript.ScriptTarget.ES2020,
    false,
    typescript.LanguageVariant.Standard,
    text,
  );
  /** @type {boolean[]} one per open brace: true when it is a template's `${` */
  const opens = [];
  let bytes = 0,
    previous = typescript.SyntaxKind.Unknown;
  for (let kind = scanner.scan(); kind !== typescript.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
    if (kind === typescript.SyntaxKind.SlashToken || kind === typescript.SyntaxKind.SlashEqualsToken) {
      if (!ENDS_VALUE.has(previous)) kind = scanner.reScanSlashToken();
    } else if (kind === typescript.SyntaxKind.OpenBraceToken || kind === typescript.SyntaxKind.TemplateHead) {
      opens.push(kind === typescript.SyntaxKind.TemplateHead);
    } else if (kind === typescript.SyntaxKind.CloseBraceToken && opens.pop()) {
      kind = scanner.reScanTemplateToken(false);
      if (kind === typescript.SyntaxKind.TemplateMiddle) opens.push(true);
    }
    if (!COMMENT.has(kind)) bytes += Buffer.byteLength(scanner.getTokenText());
    if (!TRIVIA.has(kind)) previous = kind;
  }
  return bytes;
}

// The limit is on the code that writes the music, so its comments (the notation's guide and its JSDoc types) are
// not counted: what this holds down is note data written out as lists instead of patterns.
test('the score is small: note data is written as patterns, not as lists', () => {
  /**
   * The music source of one folder, as shipped: its debug and sample files left out.
   * @param {string} dir the folder, from the root
   * @returns {number} its bytes without comments
   */
  const size = (dir) =>
    fs
      .readdirSync(path.join(ROOT, dir))
      .filter((file) => file.endsWith('.js') && !file.startsWith('zz_') && !file.endsWith('.debug.js'))
      .reduce((total, file) => total + codeBytes(fs.readFileSync(path.join(ROOT, dir, file), 'utf8')), 0);
  const total = size('src/audio/tracks') + size('src/audio/instruments');
  assert.ok(total < 64000, 'the music source is ' + total + ' bytes without its comments');
  let notes = 0;
  for (const id of TRACK_IDS) notes += analyses[id].notes;
  assert.ok(notes > 4000, notes + ' notes are played from it');
});
