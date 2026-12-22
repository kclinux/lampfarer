// Puzzle objects. Every state change of a puzzle piece has its own sound, so the player hears what
// changed even off screen. Materials: blocks and gates are stone (grind, thud), plates are stone clicks,
// switches and receptors are crystal (glass partials), braziers are fire, runes are warm bells, mirrors are
// a stone pivot with a metal edge, beams hum. An "on" rises, an "off" falls. Solving a room is the big one.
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
  hit,
  filterIn,
  GLASS,
  WARM,
  hertz,
} from './_kit.js';

const PIECE = [0.7, 0.05, 0.05, 3, 0.12];
const CRYSTAL = [0.65, 0.03, 0.05, 3, 0.3];
const STONE = [0.8, 0.04, 0.1, 2, 0.15];

sfx('block_push', PIECE, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 520 * play.pitch, 360, 1.5, time, 0.24, 1.0, 0.03, 0.12),
    thump(audioCtx, out, 95 * play.pitch, 60, time, 0.2, 0.35),
    crackle(audioCtx, out, time + 0.02, 0.2, 5, 0.1, 1500, play.random),
  ),
);

sfx('block_slide', [0.6, 0.05, 0.1, 2, 0.12], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 1900 * play.pitch, 1500, 0.8, time, 0.5, 0.35, 0.05, 0.25),
    noiseBand(audioCtx, out, 'lowpass', 420, 380, 0.8, time, 0.5, 0.45, 0.05, 0.25),
  ),
);

sfx('block_stop', PIECE, (audioCtx, out, time, play) =>
  len(
    time,
    hit(audioCtx, out, time, 120 * play.pitch, 0.8, 0.18, 0.2),
    noiseBand(audioCtx, out, 'lowpass', 900, 400, 0.8, time, 0.1, 0.3, 0.002, 0.09),
  ),
);

sfx('block_sink', STONE, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.3, 1800),
    noiseBand(audioCtx, out, 'lowpass', 3200, 380, 0.8, time, 0.5, 0.5, 0.008, 0.45),
    tone(audioCtx, out, 'sine', 210 * play.pitch, 80, time, 0.4, 0.35, 0.005),
    tone(audioCtx, out, 'sine', 320 * play.pitch, 520 * play.pitch, time + 0.16, 0.05, 0.12, 0.003),
    tone(audioCtx, out, 'sine', 280 * play.pitch, 470 * play.pitch, time + 0.27, 0.05, 0.1, 0.003),
    boom(audioCtx, out, 80, 40, time, 0.3, 0.5),
  ),
);

sfx('block_fall', STONE, (audioCtx, out, time, play) =>
  len(
    time,
    tone(audioCtx, out, 'sine', 760 * play.pitch, 260 * play.pitch, time, 0.36, 0.08, 0.02),
    noiseBand(audioCtx, out, 'bandpass', 1300, 380, 1.2, time, 0.36, 0.14, 0.03, 0.2),
    click(audioCtx, out, time + 0.42, 0.18, 1400),
    boom(audioCtx, out, 90 * play.pitch, 38, time + 0.42, 0.3, 0.45),
  ),
);

sfx('plate_down', PIECE, (audioCtx, out, time, play) =>
  len(
    time,
    hit(audioCtx, out, time, 150 * play.pitch, 0.6, 0.1, 0.2),
    wood(audioCtx, out, time, 520 * play.pitch, 0.5, 0.08),
  ),
);

sfx('plate_up', PIECE, (audioCtx, out, time, play) =>
  len(
    time,
    wood(audioCtx, out, time, 720 * play.pitch, 0.8, 0.06),
    tone(audioCtx, out, 'sine', 300 * play.pitch, 420 * play.pitch, time, 0.07, 0.25),
  ),
);

sfx('switch_on', CRYSTAL, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.3, 6000),
    bell(audioCtx, out, GLASS, hertz(91) * play.pitch, time, 0.55, 0.26),
    bell(audioCtx, out, GLASS, hertz(98) * play.pitch, time + 0.05, 0.55, 0.18),
  ),
);

sfx('switch_off', CRYSTAL, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.2, 4500),
    bell(audioCtx, out, GLASS, hertz(89) * play.pitch, time, 0.35, 0.22),
    bell(audioCtx, out, GLASS, hertz(82) * play.pitch, time + 0.05, 0.4, 0.18),
  ),
);

sfx('timer_tick', [0.5, 0.01, 0.1, 2, 0.05], (audioCtx, out, time, play) =>
  len(time, wood(audioCtx, out, time, 2100 * play.pitch, 0.6, 0.03)),
);

sfx('timer_end', PIECE, (audioCtx, out, time, play) =>
  len(
    time,
    wood(audioCtx, out, time, 1800 * play.pitch, 0.6, 0.04),
    wood(audioCtx, out, time + 0.1, 1250 * play.pitch, 0.6, 0.05),
    thump(audioCtx, out, 120 * play.pitch, 60, time + 0.2, 0.16, 0.5),
    tone(audioCtx, out, 'triangle', 330 * play.pitch, 247 * play.pitch, time + 0.2, 0.25, 0.15),
  ),
);

sfx('brazier_light', [0.8, 0.05, 0.08, 3, 0.2], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 320 * play.pitch, 1600, 0.9, time, 0.38, 0.6, 0.04, 0.3),
    thump(audioCtx, out, 95 * play.pitch, 55, time, 0.22, 0.45),
    crackle(audioCtx, out, time + 0.05, 0.5, 8, 0.14, 3000, play.random),
    bell(audioCtx, out, WARM, hertz(79) * play.pitch, time + 0.08, 0.45, 0.1),
  ),
);

sfx('brazier_out', PIECE, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 1500 * play.pitch, 300, 0.9, time, 0.3, 0.45, 0.005, 0.28),
    noiseBand(audioCtx, out, 'bandpass', 4200, 5000, 0.6, time + 0.03, 0.4, 0.12, 0.02, 0.36),
    tone(audioCtx, out, 'sine', 220 * play.pitch, 150 * play.pitch, time, 0.2, 0.12),
  ),
);

// A wrong brazier: every flame goes out at once, under a low sour pair of notes.
sfx('brazier_wrong', STONE, (audioCtx, out, time) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 1800, 250, 0.8, time, 0.35, 0.5, 0.004, 0.33),
    noiseBand(audioCtx, out, 'bandpass', 4200, 5000, 0.6, time + 0.03, 0.45, 0.12, 0.02, 0.4),
    tone(audioCtx, out, 'triangle', 233, 220, time + 0.05, 0.55, 0.18, 0.01),
    tone(audioCtx, out, 'triangle', 247, 233, time + 0.05, 0.55, 0.18, 0.01),
    thump(audioCtx, out, 100, 48, time, 0.3, 0.5),
  ),
);

sfx('bramble_burn', [0.75, 0.05, 0.1, 3, 0.15], (audioCtx, out, time, play) =>
  len(
    time,
    crackle(audioCtx, out, time, 0.7, 14, 0.18, 2600, play.random),
    noiseBand(audioCtx, out, 'bandpass', 700, 2600, 0.9, time, 0.75, 0.4, 0.06, 0.5),
    noiseBand(audioCtx, out, 'lowpass', 500, 300, 0.8, time, 0.7, 0.35, 0.1, 0.4),
    wood(audioCtx, out, time + 0.45, 420 * play.pitch, 0.4, 0.1),
  ),
);

sfx('mirror_turn', PIECE, (audioCtx, out, time, play) =>
  len(
    time,
    wood(audioCtx, out, time, 580 * play.pitch, 1.0, 0.07),
    noiseBand(audioCtx, out, 'bandpass', 2500 * play.pitch, 2000, 2, time, 0.12, 0.5, 0.01, 0.1),
    fmTone(audioCtx, out, 1650 * play.pitch, 1.41, 1.5, 0, time + 0.08, 0.16, 0.14),
  ),
);

sfx('beam_on', CRYSTAL, (audioCtx, out, time, play) =>
  len(
    time,
    tone(audioCtx, out, 'sine', 220 * play.pitch, 440 * play.pitch, time, 0.32, 0.28, 0.05, 0.08),
    tone(audioCtx, out, 'triangle', 440 * play.pitch, 880 * play.pitch, time, 0.32, 0.1, 0.05, 0.08),
    bell(audioCtx, out, GLASS, hertz(93) * play.pitch, time + 0.22, 0.4, 0.14),
  ),
);

sfx('beam_off', CRYSTAL, (audioCtx, out, time, play) =>
  len(
    time,
    tone(audioCtx, out, 'sine', 440 * play.pitch, 170 * play.pitch, time, 0.3, 0.28, 0.005),
    noiseBand(audioCtx, out, 'bandpass', 3200, 3200, 0.6, time, 0.14, 0.08, 0.004, 0.12),
  ),
);

sfx('receptor_on', CRYSTAL, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.35, 5000),
    thump(audioCtx, out, 150 * play.pitch, 90, time, 0.1, 0.3),
    bell(audioCtx, out, GLASS, hertz(79) * play.pitch, time, 0.75, 0.26),
    bell(audioCtx, out, GLASS, hertz(86) * play.pitch, time + 0.06, 0.75, 0.2),
  ),
);

sfx('receptor_off', CRYSTAL, (audioCtx, out, time, play) =>
  len(
    time,
    bell(audioCtx, out, GLASS, hertz(79) * play.pitch, time, 0.35, 0.28),
    tone(audioCtx, out, 'sine', hertz(86) * play.pitch, hertz(79) * play.pitch, time, 0.28, 0.2, 0.005),
  ),
);

sfx('rune_on', [0.65, 0.03, 0.04, 4, 0.3], (audioCtx, out, time, play) =>
  len(
    time,
    bell(audioCtx, out, WARM, hertz(76) * play.pitch, time, 0.6, 0.24),
    bell(audioCtx, out, WARM, hertz(83) * play.pitch, time + 0.03, 0.6, 0.15),
    noiseBand(audioCtx, out, 'lowpass', 400, 1600, 0.8, time, 0.3, 0.12, 0.05, 0.2),
  ),
);

sfx('rune_off', [0.6, 0.03, 0.04, 4, 0.25], (audioCtx, out, time, play) =>
  len(
    time,
    bell(audioCtx, out, WARM, hertz(71) * play.pitch, time, 0.4, 0.32),
    tone(audioCtx, out, 'sine', hertz(71) * play.pitch, hertz(69) * play.pitch, time, 0.3, 0.12, 0.005),
  ),
);

sfx('gate_open', STONE, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'lowpass', 400, 1000, 1.2, time, 0.6, 0.6, 0.06, 0.15),
    noiseBand(audioCtx, out, 'bandpass', 700, 900, 2, time, 0.6, 0.3, 0.06, 0.15),
    boom(audioCtx, out, 70, 55, time, 0.6, 0.3),
    click(audioCtx, out, time + 0.6, 0.3, 1500),
    boom(audioCtx, out, 120 * play.pitch, 50, time + 0.6, 0.22, 0.6),
  ),
);

sfx('gate_close', STONE, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'lowpass', 1000, 320, 1.2, time, 0.45, 0.55, 0.04, 0.1),
    noiseBand(audioCtx, out, 'bandpass', 900, 600, 2, time, 0.45, 0.25, 0.04, 0.1),
    click(audioCtx, out, time + 0.45, 0.5, 1500),
    boom(audioCtx, out, 105 * play.pitch, 35, time + 0.45, 0.32, 0.9),
  ),
);

sfx('door_open', STONE, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 270 * play.pitch, 350 * play.pitch, 9, time, 0.6, 1.3, 0.08, 0.15),
    tone(
      audioCtx,
      filterIn(audioCtx, out, 'bandpass', 620 * play.pitch, 4),
      'sawtooth',
      34,
      52,
      time,
      0.7,
      1.3,
      0.06,
      0.1,
    ),
    noiseBand(audioCtx, out, 'lowpass', 500, 900, 1, time + 0.05, 0.7, 0.6, 0.1, 0.08),
    wood(audioCtx, out, time + 0.7, 300 * play.pitch, 0.7, 0.14),
    boom(audioCtx, out, 110 * play.pitch, 45, time + 0.7, 0.28, 0.6),
  ),
);

sfx('door_locked', PIECE, (audioCtx, out, time, play) =>
  len(
    time,
    wood(audioCtx, out, time, 480 * play.pitch, 0.7, 0.05),
    wood(audioCtx, out, time + 0.055, 450 * play.pitch, 0.6, 0.05),
    wood(audioCtx, out, time + 0.11, 470 * play.pitch, 0.55, 0.06),
    fmTone(audioCtx, out, 1250 * play.pitch, 1.41, 2, 0, time, 0.09, 0.08),
  ),
);

sfx('key_use', PIECE, (audioCtx, out, time, play) =>
  len(
    time,
    fmTone(audioCtx, out, 2000 * play.pitch, 1.41, 2, 0, time, 0.08, 0.12),
    wood(audioCtx, out, time + 0.08, 900 * play.pitch, 0.5, 0.05),
    click(audioCtx, out, time + 0.16, 0.4, 2500),
    thump(audioCtx, out, 135 * play.pitch, 70, time + 0.16, 0.1, 0.5),
  ),
);

// A solved room: a short original phrase on warm bells over a low chord, glass glints on top.
sfx('puzzle_solved', [0.9, 0.0, 1, 1, 0.4], (audioCtx, out, time) =>
  len(
    time,
    thump(audioCtx, out, 100, 50, time, 0.4, 0.5),
    arpeggio(audioCtx, out, WARM, [67, 72, 74, 79], time, 0.11, 1.0, 0.18, 1),
    bell(audioCtx, out, WARM, hertz(84), time + 0.48, 1.7, 0.2),
    tone(audioCtx, out, 'triangle', hertz(48), hertz(48), time + 0.45, 1.6, 0.16, 0.1, 1.2),
    tone(audioCtx, out, 'triangle', hertz(55), hertz(55), time + 0.45, 1.6, 0.12, 0.1, 1.2),
    bell(audioCtx, out, GLASS, hertz(96), time + 0.6, 0.8, 0.04),
    bell(audioCtx, out, GLASS, hertz(100), time + 0.72, 0.8, 0.035),
  ),
);

sfx('puzzle_reset', [0.75, 0.0, 0.5, 1, 0.3], (audioCtx, out, time) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 2600, 500, 1, time, 0.42, 0.4, 0.32, 0.06),
    tone(audioCtx, out, 'sine', 880, 440, time, 0.42, 0.15, 0.3, 0.06),
    bell(audioCtx, out, WARM, hertz(67), time + 0.42, 0.6, 0.22),
    wood(audioCtx, out, time + 0.42, 300, 0.5, 0.1),
  ),
);
