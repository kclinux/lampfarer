// World sounds: containers, signs, Waystones, hazards and the ground. Wood and clay in the village and
// Thornwood, warm bells for lore and rest, metal and steam for traps, water and lava for what lies below.
// A hazard's warning is quiet but distinct: it can repeat every few seconds in a room.
import {
  sfx,
  len,
  tone,
  noiseBand,
  fmTone,
  thump,
  boom,
  click,
  bell,
  arpeggio,
  wood,
  crackle,
  WARM,
  hertz,
} from './_kit.js';

const THING = [0.75, 0.05, 0.08, 3, 0.15];
const TRAP = [0.6, 0.06, 0.1, 4, 0.1];

sfx('chest_open', [0.8, 0.02, 0.3, 1, 0.3], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 560 * play.pitch, 760 * play.pitch, 7, time, 0.3, 0.7, 0.06, 0.08),
    wood(audioCtx, out, time + 0.28, 340 * play.pitch, 0.75, 0.12),
    thump(audioCtx, out, 115 * play.pitch, 60, time + 0.28, 0.14, 0.45),
    arpeggio(audioCtx, out, WARM, [84, 88, 91], time + 0.38, 0.07, 0.6, 0.09, play.pitch),
  ),
);

sfx('pot_break', THING, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.5, 2600 * play.pitch),
    crackle(audioCtx, out, time, 0.16, 8, 0.28, 2800 * play.pitch, play.random),
    noiseBand(audioCtx, out, 'bandpass', 1300 * play.pitch, 600, 1.2, time, 0.2, 0.4, 0.002, 0.19),
    thump(audioCtx, out, 210 * play.pitch, 90, time, 0.08, 0.45),
  ),
);

sfx('node_break', THING, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.5, 3400 * play.pitch),
    noiseBand(audioCtx, out, 'bandpass', 2100 * play.pitch, 1100, 2, time, 0.12, 0.35, 0.002, 0.11),
    crackle(audioCtx, out, time, 0.12, 5, 0.25, 3000, play.random),
    thump(audioCtx, out, 160 * play.pitch, 60, time, 0.12, 0.55),
    bell(audioCtx, out, WARM, hertz(86) * play.pitch, time + 0.05, 0.4, 0.09),
  ),
);

sfx('tablet_read', [0.7, 0.0, 0.5, 1, 0.4], (audioCtx, out, time) =>
  len(
    time,
    thump(audioCtx, out, 90, 70, time, 0.3, 0.3),
    bell(audioCtx, out, WARM, hertz(64), time, 1.3, 0.22),
    bell(audioCtx, out, WARM, hertz(71), time + 0.2, 1.2, 0.15),
    noiseBand(audioCtx, out, 'bandpass', 1200, 1500, 0.5, time, 0.9, 0.05, 0.3, 0.5),
  ),
);

sfx('sign_read', [0.6, 0.05, 0.2, 1, 0.08], (audioCtx, out, time, play) =>
  len(
    time,
    wood(audioCtx, out, time, 500 * play.pitch, 1.1, 0.07),
    noiseBand(audioCtx, out, 'bandpass', 1800, 2600, 0.9, time + 0.02, 0.1, 0.35, 0.01, 0.08),
  ),
);

// A Waystone: a deep resonant hum that beats slowly, and a warm rolled chord: rest.
sfx('waystone', [0.8, 0.0, 1, 1, 0.4], (audioCtx, out, time) =>
  len(
    time,
    boom(audioCtx, out, 75, 60, time, 0.8, 0.4),
    tone(audioCtx, out, 'sine', 110, 110, time, 2.0, 0.18, 0.3, 1.4),
    tone(audioCtx, out, 'sine', 110.7, 110.7, time, 2.0, 0.15, 0.3, 1.4),
    arpeggio(audioCtx, out, WARM, [60, 67, 72, 76], time + 0.15, 0.09, 1.6, 0.15, 1),
  ),
);

sfx('hazard_warn', TRAP, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 2800 * play.pitch, 3600, 2, time, 0.45, 0.35, 0.35, 0.06),
    tone(audioCtx, out, 'triangle', 300 * play.pitch, 400 * play.pitch, time, 0.45, 0.13, 0.3, 0.06),
    crackle(audioCtx, out, time + 0.2, 0.22, 4, 0.08, 4000, play.random),
  ),
);

sfx('spikes_up', TRAP, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.5, 5200),
    fmTone(audioCtx, out, 1800 * play.pitch, 1.41, 3, 0, time, 0.2, 0.16),
    noiseBand(audioCtx, out, 'bandpass', 5000, 5000, 0.6, time, 0.12, 0.22, 0.002, 0.11),
    thump(audioCtx, out, 130 * play.pitch, 60, time, 0.07, 0.4),
  ),
);

sfx('jet_fire', TRAP, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 420 * play.pitch, 1800, 0.8, time, 0.6, 0.7, 0.03, 0.3),
    noiseBand(audioCtx, out, 'lowpass', 650, 500, 0.8, time, 0.6, 0.4, 0.03, 0.3),
    crackle(audioCtx, out, time + 0.05, 0.5, 6, 0.12, 3000, play.random),
  ),
);

sfx('ice_slide', [0.55, 0.05, 0.2, 2, 0.1], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 3200 * play.pitch, 2700, 0.7, time, 0.45, 0.4, 0.05, 0.3),
    tone(audioCtx, out, 'sine', 2500 * play.pitch, 2100 * play.pitch, time, 0.22, 0.05, 0.03),
  ),
);

sfx('splash', THING, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.3, 2000),
    noiseBand(audioCtx, out, 'lowpass', 4200 * play.pitch, 600, 0.8, time, 0.35, 0.6, 0.004, 0.33),
    tone(audioCtx, out, 'sine', 420 * play.pitch, 820 * play.pitch, time + 0.1, 0.04, 0.14, 0.003),
    tone(audioCtx, out, 'sine', 360 * play.pitch, 700 * play.pitch, time + 0.17, 0.045, 0.12, 0.003),
    thump(audioCtx, out, 120, 60, time, 0.1, 0.3),
  ),
);

sfx('lava_hiss', THING, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 3600 * play.pitch, 4500, 0.6, time, 0.6, 0.3, 0.02, 0.5),
    noiseBand(audioCtx, out, 'bandpass', 600 * play.pitch, 400, 2, time, 0.4, 0.3, 0.01, 0.35),
    tone(audioCtx, out, 'sine', 140 * play.pitch, 90, time + 0.05, 0.18, 0.2, 0.01),
    crackle(audioCtx, out, time, 0.5, 6, 0.12, 3500, play.random),
  ),
);
