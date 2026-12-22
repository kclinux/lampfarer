// Pickups and rewards. Family character: warm bells, the Everwick's light.
// Glim is picked up in showers, so each mote is a tiny high ping drawn from a five-note scale: a shower
// becomes a little run of notes instead of one tone hammered. The rare finds (core, heart, relic, Kindling)
// are long and rich: rolled chords over a low swell, with a shimmer of air on top.
import {
  sfx,
  len,
  tone,
  noiseBand,
  fmTone,
  boom,
  click,
  bell,
  arpeggio,
  wood,
  crackle,
  WARM,
  GLASS,
  hertz,
} from './_kit.js';

const MOTES = [91, 93, 96, 98, 100, 103];
const BIG = [0.9, 0.0, 1, 1, 0.4];

sfx('pickup_glim', [0.52, 0.01, 0.035, 6, 0.12], (audioCtx, out, time, play) => {
  const mote = MOTES[Math.floor(play.random() * MOTES.length)];
  return len(
    time,
    click(audioCtx, out, time, 0.1, 7500),
    bell(audioCtx, out, WARM, hertz(mote) * play.pitch, time, 0.2, 0.42),
  );
});

sfx('pickup_res', [0.65, 0.05, 0.06, 3, 0.15], (audioCtx, out, time, play) =>
  len(
    time,
    wood(audioCtx, out, time, 760 * play.pitch, 0.6, 0.06),
    bell(audioCtx, out, WARM, hertz(83) * play.pitch, time + 0.03, 0.32, 0.18),
    bell(audioCtx, out, WARM, hertz(78) * play.pitch, time + 0.08, 0.3, 0.1),
  ),
);

sfx('pickup_health', [0.7, 0.03, 0.08, 2, 0.25], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'lowpass', 600, 1800, 0.8, time, 0.4, 0.2, 0.12, 0.25),
    bell(audioCtx, out, WARM, hertz(76) * play.pitch, time, 0.5, 0.22),
    bell(audioCtx, out, WARM, hertz(83) * play.pitch, time + 0.09, 0.55, 0.2),
  ),
);

sfx('pickup_key', [0.7, 0.03, 0.1, 2, 0.2], (audioCtx, out, time, play) =>
  len(
    time,
    fmTone(audioCtx, out, 2200 * play.pitch, 1.41, 2, 0, time, 0.2, 0.15),
    fmTone(audioCtx, out, 2650 * play.pitch, 1.41, 2, 0, time + 0.06, 0.2, 0.12),
    fmTone(audioCtx, out, 2420 * play.pitch, 1.41, 2, 0, time + 0.13, 0.25, 0.12),
    click(audioCtx, out, time, 0.25, 6000),
    bell(audioCtx, out, WARM, hertz(84) * play.pitch, time + 0.16, 0.4, 0.12),
  ),
);

sfx('pickup_core', BIG, (audioCtx, out, time) =>
  len(
    time,
    boom(audioCtx, out, 90, 55, time, 0.7, 0.55),
    bell(audioCtx, out, WARM, hertz(48), time, 1.8, 0.3),
    bell(audioCtx, out, WARM, hertz(55), time + 0.12, 1.7, 0.22),
    bell(audioCtx, out, WARM, hertz(64), time + 0.24, 1.6, 0.16),
    bell(audioCtx, out, GLASS, hertz(91), time + 0.36, 1.0, 0.05),
    noiseBand(audioCtx, out, 'bandpass', 4000, 9000, 0.6, time + 0.2, 1.4, 0.06, 0.4, 1),
  ),
);

// A lantern-moth: a flutter of four soft notes, light as wings.
sfx('pickup_moth', [0.75, 0.02, 0.3, 1, 0.35], (audioCtx, out, time, play) =>
  len(
    time,
    arpeggio(audioCtx, out, WARM, [88, 91, 88, 93], time, 0.055, 0.5, 0.13, play.pitch),
    noiseBand(audioCtx, out, 'bandpass', 3500, 5000, 1.5, time, 0.3, 0.06, 0.02, 0.25),
    tone(audioCtx, out, 'sine', hertz(76) * play.pitch, hertz(76) * play.pitch, time + 0.2, 0.7, 0.08, 0.05, 0.6),
  ),
);

sfx('pickup_heart', BIG, (audioCtx, out, time) =>
  len(
    time,
    boom(audioCtx, out, 80, 50, time, 0.2, 0.6),
    boom(audioCtx, out, 75, 48, time + 0.22, 0.2, 0.5),
    arpeggio(audioCtx, out, WARM, [60, 67, 72, 76, 79], time + 0.3, 0.06, 1.4, 0.15, 1),
    tone(audioCtx, out, 'triangle', hertz(48), hertz(48), time + 0.3, 1.3, 0.16, 0.1, 1),
  ),
);

sfx('relic_get', BIG, (audioCtx, out, time) =>
  len(
    time,
    tone(audioCtx, out, 'sine', 45, 65, time, 0.8, 0.5, 0.5, 0.25),
    noiseBand(audioCtx, out, 'bandpass', 400, 5000, 0.8, time, 0.8, 0.18, 0.6, 0.15),
    click(audioCtx, out, time + 0.78, 0.5, 4000),
    boom(audioCtx, out, 100, 40, time + 0.78, 0.5, 0.7),
    arpeggio(audioCtx, out, WARM, [62, 69, 74, 78, 81, 86], time + 0.78, 0.07, 1.8, 0.15, 1),
    tone(audioCtx, out, 'triangle', hertz(50), hertz(50), time + 0.8, 2.2, 0.16, 0.2, 1.6),
    tone(audioCtx, out, 'triangle', hertz(57), hertz(57), time + 0.8, 2.2, 0.12, 0.2, 1.6),
    noiseBand(audioCtx, out, 'bandpass', 5000, 9000, 0.6, time + 0.85, 2, 0.05, 0.4, 1.5),
  ),
);

// A Kindling: an ember catching (crackle and breath), then a hopeful rising phrase, then light.
sfx('kindling_get', BIG, (audioCtx, out, time, play) =>
  len(
    time,
    crackle(audioCtx, out, time, 0.9, 14, 0.14, 3000, play.random),
    noiseBand(audioCtx, out, 'bandpass', 300, 1500, 0.9, time, 1.0, 0.35, 0.6, 0.3),
    tone(audioCtx, out, 'sine', 40, 62, time, 1.0, 0.5, 0.7, 0.25),
    click(audioCtx, out, time + 0.95, 0.55, 3500),
    boom(audioCtx, out, 95, 38, time + 0.95, 0.6, 0.8),
    arpeggio(audioCtx, out, WARM, [60, 64, 67, 72], time + 0.95, 0.12, 1.6, 0.16, 1),
    arpeggio(audioCtx, out, WARM, [74, 79, 84], time + 1.5, 0.09, 1.8, 0.14, 1),
    tone(audioCtx, out, 'triangle', hertz(48), hertz(48), time + 1.0, 2.4, 0.16, 0.2, 1.8),
    tone(audioCtx, out, 'triangle', hertz(55), hertz(55), time + 1.0, 2.4, 0.12, 0.2, 1.8),
    noiseBand(audioCtx, out, 'bandpass', 4500, 9000, 0.6, time + 1.2, 2.2, 0.06, 0.5, 1.6),
  ),
);
