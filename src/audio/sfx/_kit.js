// Private helpers of the sound-effect recipes. The content index does not import files that start
// with "_"; the recipe files of this folder do. Positional arguments keep the recipes short and the
// bundle small. Every layer helper schedules from `time`, connects to `out`, and returns its END time, so a
// build() can return `len(t, a, b, c)`: the length of the longest layer.
//
// The world's character, shared by every family:
//   WARM   the hero, the village, rewards: near-harmonic bell partials, triangle and sine bodies, wood.
//   GLASS  Glimmerdeep: high, stretched partials, quick sparkle.
//   METAL  Cinderforge: clustered inharmonic partials, FM rings, breathy noise.
//   HOLLOW the Gloam: low sines that beat against each other, dark low-passed noise.
// Loud, frequent sounds keep their energy out of the band where speech and melody sit (dip()), are short,
// and vary in pitch on every play.
import { defineSfx } from '../../core/registry.js';
import { Synth } from '../synth.js';

const synth = Synth;
/** The frequency of a MIDI note: Synth.hertz, for the recipes. */
export const hertz = synth.hertz;

// Partial sets for bell(): ratio, amplitude, ratio, amplitude ... Ratios rise, so bell() can stop at the
// first one that is too high.
/**
 * The warm partial set (the hero, the village, rewards).
 * @type {number[]}
 */
export const WARM = [1, 1, 2, 0.42, 3.01, 0.2, 4.18, 0.1];
/**
 * The glass partial set (Glimmerdeep).
 * @type {number[]}
 */
export const GLASS = [1, 1, 2.32, 0.55, 4.25, 0.32, 6.63, 0.18];
/**
 * The metal partial set (Cinderforge).
 * @type {number[]}
 */
export const METAL = [1, 1, 1.59, 0.62, 2.14, 0.45, 2.83, 0.3, 3.51, 0.18];
/**
 * The hollow partial set (the Gloam).
 * @type {number[]}
 */
export const HOLLOW = [1, 1, 1.007, 0.8, 1.5, 0.22, 2.01, 0.12];

/**
 * defineSfx with the five numbers in one array.
 * @param {string} id the effect's registry id
 * @param {number[]} config [volume, pitchVariation, cooldown, maxVoices, reverb]
 * @param {(audioCtx: BaseAudioContext, out: AudioNode, time: number, play: { pitch: number, random: () => number }) => number}
 *   build the recipe: schedules the layers and returns the length in seconds; play.pitch is the play's pitch factor,
 *   play.random its seeded random numbers
 * @returns {void}
 */
export function sfx(id, config, build) {
  defineSfx(id, {
    volume: config[0],
    pitchVariation: config[1],
    cooldown: config[2],
    maxVoices: config[3],
    reverb: config[4],
    build,
  });
}
/**
 * The length of an effect: from time to its latest layer end, plus 10 ms.
 * @param {number} time the start time
 * @param {...number} ends the end times of the layers
 * @returns {number} the length in seconds
 */
export function len(time, ...ends) {
  let last = time;
  for (const end of ends) if (end > last) last = end;
  return last - time + 0.01;
}

/**
 * One oscillator, pitch sliding frequency -> endFrequency. Percussive when release is close to duration.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the layer goes
 * @param {'sine'|'triangle'|'square'|'sawtooth'} type the wave
 * @param {number} frequency the start frequency in Hz
 * @param {number} endFrequency the end frequency in Hz
 * @param {number} time the start time
 * @param {number} duration the length in seconds
 * @param {number} level the peak level
 * @param {number} [attack] the attack in seconds; 4 ms by default
 * @param {number} [release] the release in seconds; 0.9 duration by default
 * @returns {number} the end time
 */
export function tone(audioCtx, out, type, frequency, endFrequency, time, duration, level, attack, release) {
  synth.tone(audioCtx, out, {
    type,
    frequency,
    endFrequency,
    startTime: time,
    duration,
    volume: level,
    attack: attack === undefined ? 0.004 : attack,
    release: release === undefined ? duration * 0.9 : release,
  });
  return time + duration;
}
/**
 * Filtered noise, cutoff sliding frequency -> endFrequency.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the layer goes
 * @param {'lowpass'|'highpass'|'bandpass'|'lowshelf'|'highshelf'|'peaking'|'notch'|'allpass'|'none'} filter the
 *   filter type
 * @param {number} frequency the start cutoff in Hz
 * @param {number} endFrequency the end cutoff in Hz
 * @param {number} qFactor the filter's Q
 * @param {number} time the start time
 * @param {number} duration the length in seconds
 * @param {number} level the peak level
 * @param {number} [attack] the attack in seconds; 2 ms by default
 * @param {number} [release] the release in seconds; 0.9 duration by default
 * @returns {number} the end time
 */
export function noiseBand(
  audioCtx,
  out,
  filter,
  frequency,
  endFrequency,
  qFactor,
  time,
  duration,
  level,
  attack,
  release,
) {
  synth.noise(audioCtx, out, {
    filter,
    frequency,
    endFrequency,
    Q: qFactor,
    startTime: time,
    duration,
    volume: level,
    attack: attack === undefined ? 0.002 : attack,
    release: release === undefined ? duration * 0.9 : release,
  });
  return time + duration;
}
/**
 * Two-operator FM; the index (brightness) goes index -> index2.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the layer goes
 * @param {number} frequency the carrier frequency in Hz
 * @param {number} ratio modulator to carrier frequency
 * @param {number} index the start index
 * @param {number} index2 the end index
 * @param {number} time the start time
 * @param {number} duration the length in seconds
 * @param {number} level the peak level
 * @param {number} [attack] the attack in seconds; 2 ms by default
 * @param {number} [release] the release in seconds; 0.95 duration by default
 * @returns {number} the end time
 */
export function fmTone(audioCtx, out, frequency, ratio, index, index2, time, duration, level, attack, release) {
  synth.frequencyModulation(audioCtx, out, {
    frequency,
    ratio,
    index,
    index2,
    startTime: time,
    duration,
    volume: level,
    attack: attack === undefined ? 0.002 : attack,
    release: release === undefined ? duration * 0.95 : release,
  });
  return time + duration;
}
/**
 * The weight of a hit: a sine falling frequency -> endFrequency.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the layer goes
 * @param {number} frequency the start frequency in Hz
 * @param {number} endFrequency the end frequency in Hz
 * @param {number} time the start time
 * @param {number} duration the length in seconds
 * @param {number} level the peak level
 * @returns {number} the end time
 */
export function thump(audioCtx, out, frequency, endFrequency, time, duration, level) {
  synth.thump(audioCtx, out, { frequency, endFrequency, startTime: time, duration, volume: level });
  return time + duration;
}
/**
 * The transient: 14 ms of noise around frequency.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the layer goes
 * @param {number} time the start time
 * @param {number} level the level
 * @param {number} [frequency] the center frequency in Hz; 3 kHz by default
 * @returns {number} the end time (30 ms on, when the source stops)
 */
export function click(audioCtx, out, time, level, frequency) {
  synth.click(audioCtx, out, { startTime: time, volume: level, frequency });
  return time + 0.03;
}

/**
 * The core of an impact: a click, a short bright snap, a falling sine for the weight, and a triangle an
 * octave up so the weight still reads on small speakers that cannot play the sine's low notes.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the layer goes
 * @param {number} time the start time
 * @param {number} frequency the weight's start frequency in Hz
 * @param {number} level the level
 * @param {number} duration the length in seconds
 * @param {number} snap the snap's level, relative to level
 * @returns {number} the end time
 */
export function hit(audioCtx, out, time, frequency, level, duration, snap) {
  synth.click(audioCtx, out, { startTime: time, volume: level * 0.55, frequency: 3200 });
  synth.noise(audioCtx, out, {
    frequency: 4200,
    endFrequency: 2600,
    Q: 0.8,
    startTime: time,
    duration: 0.03,
    volume: level * snap,
    attack: 0.001,
    release: 0.028,
  });
  synth.thump(audioCtx, out, {
    frequency,
    endFrequency: frequency * 0.4,
    startTime: time,
    duration,
    volume: level * 0.8,
  });
  synth.tone(audioCtx, out, {
    type: 'triangle',
    frequency: frequency * 2,
    endFrequency: frequency * 0.9,
    startTime: time,
    duration: duration * 0.6,
    volume: level * 0.45,
    attack: 0.001,
    release: duration * 0.55,
  });
  synth.noise(audioCtx, out, {
    frequency: frequency * 2.5,
    endFrequency: frequency * 1.5,
    Q: 1.5,
    startTime: time,
    duration: duration * 0.5,
    volume: level * 0.9,
    attack: 0.001,
    release: duration * 0.45,
  });
  return time + duration;
}
/**
 * The body of a big, low blow: thump() plus an octave-up triangle and a knock of noise at 200 to 400 Hz, so a
 * slam keeps its size on small speakers, which play little below 150 Hz.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the layer goes
 * @param {number} frequency the start frequency in Hz
 * @param {number} endFrequency the end frequency in Hz
 * @param {number} time the start time
 * @param {number} duration the length in seconds
 * @param {number} level the level
 * @returns {number} the end time
 */
export function boom(audioCtx, out, frequency, endFrequency, time, duration, level) {
  synth.thump(audioCtx, out, {
    frequency,
    endFrequency,
    startTime: time,
    duration,
    volume: level * 0.65,
  });
  synth.tone(audioCtx, out, {
    type: 'triangle',
    frequency: frequency * 2,
    endFrequency: endFrequency * 2,
    startTime: time,
    duration: duration * 0.7,
    volume: level * 0.5,
    attack: 0.002,
    release: duration * 0.65,
  });
  synth.noise(audioCtx, out, {
    frequency: 420,
    endFrequency: 220,
    Q: 1,
    startTime: time,
    duration: duration * 0.6,
    volume: level * 1.8,
    attack: 0.002,
    release: duration * 0.55,
  });
  return time + duration;
}
/**
 * A struck bell from a partial set. Higher partials die sooner. Partials above 18 kHz are left out.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the layer goes
 * @param {number[]} set the partials: ratio, amplitude, ratio, amplitude ... (WARM, GLASS, METAL, HOLLOW)
 * @param {number} frequency the fundamental in Hz
 * @param {number} time the start time
 * @param {number} duration the length of the fundamental in seconds
 * @param {number} level the level
 * @returns {number} the end time
 */
export function bell(audioCtx, out, set, frequency, time, duration, level) {
  for (let i = 0; i < set.length; i += 2) {
    const partialFrequency = frequency * set[i];
    if (partialFrequency > 18000) break;
    const partialDuration = duration / (1 + i * 0.3);
    synth.tone(audioCtx, out, {
      frequency: partialFrequency,
      startTime: time,
      duration: partialDuration,
      volume: level * set[i + 1],
      attack: 0.0015,
      release: partialDuration * 0.97,
    });
  }
  return time + duration;
}
/**
 * Bell notes one after another (a rolled chord or an arpeggio).
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the layer goes
 * @param {number[]} set the partial set
 * @param {number[]} notes the MIDI notes
 * @param {number} time the first note's start time
 * @param {number} gap the seconds between note starts
 * @param {number} duration the length of each note in seconds
 * @param {number} level the level
 * @param {number} pitch a pitch factor applied to every note (the play's pitch variation)
 * @returns {number} the end time of the last note
 */
export function arpeggio(audioCtx, out, set, notes, time, gap, duration, level, pitch) {
  let end = time;
  for (let i = 0; i < notes.length; i++) {
    end = Math.max(end, bell(audioCtx, out, set, hertz(notes[i]) * pitch, time + i * gap, duration, level));
  }
  return end;
}
/**
 * A wooden knock: a click, a short falling triangle and a ringing band of noise.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the layer goes
 * @param {number} time the start time
 * @param {number} frequency the pitch in Hz
 * @param {number} level the level
 * @param {number} [duration] the length in seconds; 70 ms by default
 * @returns {number} the end time
 */
export function wood(audioCtx, out, time, frequency, level, duration) {
  const span = duration || 0.07;
  synth.click(audioCtx, out, { startTime: time, volume: level * 0.45, frequency: frequency * 2.6 });
  synth.tone(audioCtx, out, {
    type: 'triangle',
    frequency,
    endFrequency: frequency * 0.82,
    startTime: time,
    duration: span,
    volume: level * 0.55,
    attack: 0.001,
    release: span * 0.95,
  });
  synth.noise(audioCtx, out, {
    frequency: frequency * 2.1,
    Q: 5,
    startTime: time,
    duration: span * 0.8,
    volume: level * 1.4,
    attack: 0.001,
    release: span * 0.75,
  });
  return time + span;
}
/**
 * count tiny clicks over `spread` seconds: fire, grit, splinters, glass shards.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the layer goes
 * @param {number} time the start time
 * @param {number} spread the spread in seconds
 * @param {number} count how many clicks
 * @param {number} level the top level
 * @param {number} frequency the center frequency in Hz, varied per click
 * @param {() => number} random numbers in [0, 1): the recipe's p.random, so the clicks follow the play's seed
 * @returns {number} the end time
 */
export function crackle(audioCtx, out, time, spread, count, level, frequency, random) {
  for (let i = 0; i < count; i++) {
    synth.click(audioCtx, out, {
      startTime: time + spread * random(),
      volume: level * (0.35 + 0.65 * random()),
      frequency: frequency * (0.6 + 0.9 * random()),
    });
  }
  return time + spread + 0.03;
}
/**
 * A biquad in front of `out`; layers connected to the returned node go through it.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the filtered sound goes
 * @param {'lowpass'|'highpass'|'bandpass'|'lowshelf'|'highshelf'|'peaking'|'notch'|'allpass'} type the filter type
 * @param {number} frequency the frequency in Hz
 * @param {number} qFactor the Q
 * @param {number} [gainDb] the gain in dB, for shelf and peaking filters
 * @returns {BiquadFilterNode} the filter, to connect layers to
 */
export function filterIn(audioCtx, out, type, frequency, qFactor, gainDb) {
  const filter = audioCtx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = qFactor;
  if (gainDb) filter.gain.value = gainDb;
  filter.connect(out);
  return filter;
}
/**
 * A rough voice for big creatures: two detuned sawtooths through a low-pass at `cut`, their level shaken by a
 * slow wobble of `rate` Hz (a growl, a groan of stone).
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the layer goes
 * @param {number} frequency the start frequency in Hz
 * @param {number} endFrequency the end frequency in Hz
 * @param {number} time the start time
 * @param {number} duration the length in seconds
 * @param {number} level the level
 * @param {number} cut the low-pass cutoff in Hz
 * @param {number} rate the wobble in Hz
 * @returns {number} the end time
 */
export function growl(audioCtx, out, frequency, endFrequency, time, duration, level, cut, rate) {
  const tremolo = audioCtx.createGain(),
    lfo = audioCtx.createOscillator(),
    depth = audioCtx.createGain();
  tremolo.gain.value = 0.65;
  tremolo.connect(filterIn(audioCtx, out, 'lowpass', cut, 0.9));
  lfo.frequency.value = rate;
  depth.gain.value = 0.35;
  lfo.connect(depth);
  depth.connect(tremolo.gain);
  lfo.start(time);
  lfo.stop(time + duration + 0.02);
  synth.tone(audioCtx, tremolo, {
    type: 'sawtooth',
    frequency,
    endFrequency,
    startTime: time,
    duration,
    volume: level,
    attack: duration * 0.15,
    release: duration * 0.5,
  });
  synth.tone(audioCtx, tremolo, {
    type: 'sawtooth',
    frequency: frequency * 1.013,
    endFrequency: endFrequency * 1.013,
    startTime: time,
    duration,
    volume: level * 0.8,
    attack: duration * 0.15,
    release: duration * 0.5,
  });
  return time + duration;
}
/**
 * For loud, frequent sounds: a wide dip of 8 dB around 1.4 kHz, where speech and melody sit.
 * @param {BaseAudioContext} audioCtx the context
 * @param {AudioNode} out where the sound goes
 * @returns {BiquadFilterNode} the filter, to connect the effect's layers to
 */
export function dip(audioCtx, out) {
  return filterIn(audioCtx, out, 'peaking', 1400, 0.6, -8);
}
