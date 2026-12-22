// Enemy sounds. Each region's creatures share its material:
//   Thornwood   woody and green: knocks, rustles, wet pops, breath.
//   Glimmerdeep glassy: high stretched partials, sparkle, frost hiss.
//   Cinderforge metallic and breathy: FM clanks, bellows puffs, sizzle.
//   The Hollow  hollow and low: beating sines, dark air, armor that rings dull.
// Every tell (snort, howl, cast) comes before the danger, so it must read clearly; kept short all the same.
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
  wood,
  crackle,
  hit,
  growl,
  GLASS,
  METAL,
  HOLLOW,
} from './_kit.js';

const SMALL = [0.7, 0.08, 0.05, 4, 0.1];
const TELL = [0.8, 0.05, 0.15, 3, 0.15];
const BIG = [0.85, 0.05, 0.1, 3, 0.15];

// Thornwood
sfx('thornling_hop', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    tone(audioCtx, out, 'sine', 280 * play.pitch, 520 * play.pitch, time, 0.07, 0.4, 0.002),
    wood(audioCtx, out, time, 820 * play.pitch, 0.6, 0.05),
    noiseBand(audioCtx, out, 'bandpass', 2600, 1800, 0.9, time, 0.07, 0.18, 0.005, 0.06),
  ),
);

sfx('spitter_spit', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    tone(audioCtx, out, 'sine', 640 * play.pitch, 190 * play.pitch, time, 0.07, 0.5, 0.002),
    noiseBand(audioCtx, out, 'bandpass', 1500 * play.pitch, 900, 2, time, 0.06, 0.4, 0.002, 0.055),
    click(audioCtx, out, time, 0.3, 2200),
  ),
);

sfx('boar_snort', TELL, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 520 * play.pitch, 380, 3, time, 0.14, 1.2, 0.015, 0.1),
    noiseBand(audioCtx, out, 'bandpass', 600 * play.pitch, 340, 3, time + 0.17, 0.22, 1.3, 0.02, 0.18),
    tone(audioCtx, out, 'triangle', 115 * play.pitch, 95 * play.pitch, time + 0.17, 0.2, 0.25, 0.02),
  ),
);

sfx('boar_charge', BIG, (audioCtx, out, time, play) => {
  let end = time;
  for (let i = 0; i < 6; i++) {
    end = Math.max(end, boom(audioCtx, out, (95 + 6 * i) * play.pitch, 50, time + i * 0.075, 0.07, 0.45 + 0.07 * i));
  }
  return len(
    time,
    end,
    noiseBand(audioCtx, out, 'lowpass', 300, 900, 0.8, time, 0.5, 0.3, 0.3, 0.12),
    crackle(audioCtx, out, time, 0.45, 5, 0.12, 1800, play.random),
  );
});

sfx('boar_crash', BIG, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.7, 2000),
    boom(audioCtx, out, 120 * play.pitch, 35, time, 0.4, 0.95),
    wood(audioCtx, out, time, 380 * play.pitch, 0.9, 0.14),
    noiseBand(audioCtx, out, 'lowpass', 2600, 300, 0.8, time, 0.4, 0.4, 0.003, 0.38),
    crackle(audioCtx, out, time + 0.01, 0.22, 7, 0.2, 2200, play.random),
  ),
);

sfx('wisp_burst', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 3000 * play.pitch, 450, 1, time, 0.26, 0.5, 0.003, 0.24),
    tone(audioCtx, out, 'sine', 720 * play.pitch, 150 * play.pitch, time, 0.16, 0.35, 0.002),
    bell(audioCtx, out, HOLLOW, 82 * play.pitch, time, 0.4, 0.3),
  ),
);

// Glimmerdeep
sfx('bat_screech', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    fmTone(audioCtx, out, 2300 * play.pitch, 1.5, 1.6, 0.5, time, 0.15, 0.17, 0.01, 0.12),
    tone(audioCtx, out, 'sine', 3300 * play.pitch, 2500 * play.pitch, time + 0.02, 0.11, 0.13, 0.01),
    noiseBand(audioCtx, out, 'bandpass', 5000, 5000, 0.8, time, 0.06, 0.05, 0.005, 0.05),
  ),
);

sfx('shardback_lunge', TELL, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 2600, 6500, 0.6, time, 0.22, 0.35, 0.05, 0.12),
    fmTone(audioCtx, out, 1400 * play.pitch, 2.76, 3, 0, time, 0.25, 0.16),
    thump(audioCtx, out, 150 * play.pitch, 60, time, 0.15, 0.55),
    click(audioCtx, out, time, 0.4, 5500),
  ),
);

sfx('frost_cast', TELL, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 5200, 3500, 0.6, time, 0.38, 0.22, 0.22, 0.12),
    tone(audioCtx, out, 'sine', 784 * play.pitch, 1568 * play.pitch, time, 0.3, 0.1, 0.2, 0.08),
    bell(audioCtx, out, GLASS, 1568 * play.pitch, time + 0.26, 0.45, 0.2),
  ),
);

sfx('frost_land', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.45, 6000),
    crackle(audioCtx, out, time, 0.13, 6, 0.3, 5500, play.random),
    bell(audioCtx, out, GLASS, 2350 * play.pitch, time, 0.32, 0.15),
    noiseBand(audioCtx, out, 'bandpass', 4200, 2200, 0.6, time, 0.2, 0.3, 0.002, 0.18),
    thump(audioCtx, out, 160 * play.pitch, 80, time, 0.07, 0.35),
  ),
);

// Cinderforge
sfx('imp_lob', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 950 * play.pitch, 700, 1, time, 0.16, 0.55, 0.02, 0.12),
    fmTone(audioCtx, out, 690 * play.pitch, 1.41, 2.2, 0, time, 0.1, 0.18),
    tone(audioCtx, out, 'sine', 300 * play.pitch, 620 * play.pitch, time, 0.13, 0.2, 0.005),
  ),
);

sfx('cinder_land', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    thump(audioCtx, out, 160 * play.pitch, 60, time, 0.12, 0.65),
    click(audioCtx, out, time, 0.35, 2200),
    noiseBand(audioCtx, out, 'bandpass', 3600, 4500, 0.6, time + 0.01, 0.38, 0.22, 0.01, 0.34),
    crackle(audioCtx, out, time + 0.02, 0.3, 5, 0.18, 3800, play.random),
  ),
);

// A forge hound's call: breath through a metal throat, a wail that rises and falls.
sfx('hound_howl', TELL, (audioCtx, out, time, play) =>
  len(
    time,
    tone(audioCtx, out, 'triangle', 290 * play.pitch, 440 * play.pitch, time, 0.26, 0.2, 0.08, 0.02),
    tone(audioCtx, out, 'triangle', 440 * play.pitch, 300 * play.pitch, time + 0.25, 0.4, 0.2, 0.02, 0.3),
    tone(audioCtx, out, 'triangle', 293 * play.pitch, 446 * play.pitch, time, 0.26, 0.12, 0.08, 0.02),
    tone(audioCtx, out, 'triangle', 446 * play.pitch, 296 * play.pitch, time + 0.25, 0.4, 0.12, 0.02, 0.3),
    noiseBand(audioCtx, out, 'bandpass', 900 * play.pitch, 700, 4, time, 0.65, 0.5, 0.08, 0.35),
  ),
);

sfx('hound_leap', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 800 * play.pitch, 2600, 1.1, time, 0.16, 0.55, 0.02, 0.12),
    fmTone(audioCtx, out, 1800 * play.pitch, 1.41, 2, 0, time, 0.09, 0.12),
    thump(audioCtx, out, 130 * play.pitch, 70, time, 0.07, 0.35),
  ),
);

sfx('golem_step', [0.7, 0.06, 0.12, 3, 0.08], (audioCtx, out, time, play) =>
  len(
    time,
    hit(audioCtx, out, time, 95 * play.pitch, 0.6, 0.17, 0.1),
    noiseBand(audioCtx, out, 'bandpass', 380 * play.pitch, 240, 1.3, time, 0.12, 1.7, 0.002, 0.11),
    noiseBand(audioCtx, out, 'bandpass', 900, 500, 0.9, time, 0.15, 0.35, 0.003, 0.14),
  ),
);

sfx('golem_slam', BIG, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.6, 1900),
    boom(audioCtx, out, 75 * play.pitch, 28, time, 0.6, 1),
    noiseBand(audioCtx, out, 'lowpass', 1900, 150, 0.8, time, 0.6, 0.55, 0.003, 0.58),
    bell(audioCtx, out, METAL, 205 * play.pitch, time, 0.9, 0.12),
    crackle(audioCtx, out, time + 0.02, 0.3, 6, 0.15, 1800, play.random),
  ),
);

// The Hollow
sfx('knight_lunge', TELL, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 280 * play.pitch, 1300, 1, time, 0.22, 0.6, 0.06, 0.12),
    fmTone(audioCtx, out, 480 * play.pitch, 1.41, 2.2, 0, time, 0.16, 0.14),
    boom(audioCtx, out, 115 * play.pitch, 50, time + 0.04, 0.12, 0.5),
  ),
);

sfx('knight_block', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.45, 2400),
    fmTone(audioCtx, out, 400 * play.pitch, 1.41, 3, 0.3, time, 0.32, 0.3),
    thump(audioCtx, out, 160 * play.pitch, 80, time, 0.09, 0.45),
  ),
);

sfx('shade_blink', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 2200 * play.pitch, 300, 1.3, time, 0.22, 0.5, 0.15, 0.06),
    tone(audioCtx, out, 'sine', 320 * play.pitch, 120 * play.pitch, time, 0.22, 0.25, 0.1, 0.1),
    tone(audioCtx, out, 'sine', 324 * play.pitch, 122 * play.pitch, time, 0.22, 0.2, 0.1, 0.1),
  ),
);

sfx('shade_cast', TELL, (audioCtx, out, time, play) =>
  len(
    time,
    bell(audioCtx, out, HOLLOW, 110 * play.pitch, time, 0.5, 0.22),
    bell(audioCtx, out, HOLLOW, 220 * play.pitch, time, 0.45, 0.14),
    tone(audioCtx, out, 'triangle', 380 * play.pitch, 950 * play.pitch, time, 0.32, 0.14, 0.05, 0.1),
    noiseBand(audioCtx, out, 'bandpass', 700 * play.pitch, 1100, 5, time, 0.42, 0.6, 0.1, 0.25),
  ),
);

// Effects of their own for moments that used to borrow tele_warn or reflect.
const DEFLECT = [0.6, 0.08, 0.04, 4, 0.12];

sfx('bat_swoop', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 5200 * play.pitch, 1800, 0.9, time, 0.26, 0.4, 0.06, 0.16),
    fmTone(audioCtx, out, 2600 * play.pitch, 1.5, 1.4, 0.3, time, 0.06, 0.07),
    fmTone(audioCtx, out, 2400 * play.pitch, 1.5, 1.4, 0.3, time + 0.07, 0.06, 0.06),
    fmTone(audioCtx, out, 2200 * play.pitch, 1.5, 1.4, 0.3, time + 0.14, 0.06, 0.05),
  ),
);

sfx('shardback_rear', TELL, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 1800 * play.pitch, 4200, 2, time, 0.4, 0.3, 0.25, 0.1),
    fmTone(audioCtx, out, 620 * play.pitch, 2.32, 1.2, 2.6, time, 0.4, 0.08, 0.2, 0.1),
    click(audioCtx, out, time + 0.18, 0.3, 5000),
    click(audioCtx, out, time + 0.34, 0.35, 5500),
    thump(audioCtx, out, 120 * play.pitch, 70, time, 0.12, 0.3),
  ),
);

sfx('shardback_deflect', DEFLECT, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.5, 7000),
    bell(audioCtx, out, GLASS, 3100 * play.pitch, time, 0.15, 0.12),
    noiseBand(audioCtx, out, 'bandpass', 6000, 6000, 0.6, time, 0.04, 0.2, 0.001, 0.035),
    thump(audioCtx, out, 180 * play.pitch, 90, time, 0.05, 0.25),
  ),
);

sfx('shardback_land', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    hit(audioCtx, out, time, 110 * play.pitch, 0.7, 0.16, 0.15),
    crackle(audioCtx, out, time, 0.12, 5, 0.15, 4500, play.random),
    bell(audioCtx, out, GLASS, 1900 * play.pitch, time, 0.2, 0.06),
  ),
);

sfx('golem_raise', TELL, (audioCtx, out, time, play) =>
  len(
    time,
    growl(audioCtx, out, 70 * play.pitch, 95 * play.pitch, time, 0.6, 0.22, 700, 8),
    noiseBand(audioCtx, out, 'bandpass', 300, 700, 1.2, time, 0.6, 0.5, 0.3, 0.15),
    crackle(audioCtx, out, time, 0.55, 6, 0.12, 1600, play.random),
    fmTone(audioCtx, out, 330 * play.pitch, 1.41, 2.5, 0, time + 0.55, 0.2, 0.12),
  ),
);

sfx('golem_ring', BIG, (audioCtx, out, time, play) =>
  len(
    time,
    boom(audioCtx, out, 85 * play.pitch, 35, time, 0.35, 0.7),
    noiseBand(audioCtx, out, 'bandpass', 250, 900, 1, time, 0.45, 0.6, 0.01, 0.4),
    crackle(audioCtx, out, time + 0.05, 0.35, 7, 0.13, 1500, play.random),
    bell(audioCtx, out, METAL, 190 * play.pitch, time, 0.6, 0.08),
  ),
);

sfx('hound_land', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    thump(audioCtx, out, 140 * play.pitch, 70, time, 0.08, 0.4),
    tone(audioCtx, out, 'triangle', 280 * play.pitch, 200 * play.pitch, time, 0.06, 0.2, 0.002),
    thump(audioCtx, out, 150 * play.pitch, 70, time + 0.05, 0.08, 0.3),
    noiseBand(audioCtx, out, 'bandpass', 2400, 1500, 1, time + 0.03, 0.18, 0.25, 0.005, 0.16),
    crackle(audioCtx, out, time + 0.03, 0.15, 4, 0.12, 3000, play.random),
  ),
);

sfx('boar_skid', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 1400, 600, 1.2, time, 0.4, 0.5, 0.01, 0.25),
    crackle(audioCtx, out, time, 0.35, 8, 0.12, 1800, play.random),
    noiseBand(audioCtx, out, 'bandpass', 520 * play.pitch, 360, 3, time + 0.05, 0.15, 0.6, 0.01, 0.12),
    thump(audioCtx, out, 100 * play.pitch, 60, time, 0.1, 0.3),
  ),
);

sfx('knight_brace', SMALL, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.35, 1800),
    fmTone(audioCtx, out, 300 * play.pitch, 1.41, 2, 0.2, time, 0.3, 0.18),
    thump(audioCtx, out, 120 * play.pitch, 60, time, 0.12, 0.45),
    tone(audioCtx, out, 'sine', 180 * play.pitch, 150 * play.pitch, time, 0.35, 0.1, 0.01),
    tone(audioCtx, out, 'sine', 182 * play.pitch, 152 * play.pitch, time, 0.35, 0.1, 0.01),
    noiseBand(audioCtx, out, 'lowpass', 600, 300, 0.8, time, 0.35, 0.3, 0.05, 0.25),
  ),
);

sfx('shade_spiral', TELL, (audioCtx, out, time, play) =>
  len(
    time,
    bell(audioCtx, out, HOLLOW, 147 * play.pitch, time, 1.1, 0.15),
    noiseBand(audioCtx, out, 'bandpass', 500 * play.pitch, 900, 4, time, 1.1, 0.45, 0.15, 0.5),
    noiseBand(audioCtx, out, 'bandpass', 900 * play.pitch, 500, 4, time, 1.1, 0.35, 0.15, 0.5),
    tone(audioCtx, out, 'sine', 294 * play.pitch, 294 * play.pitch, time, 1.1, 0.08, 0.2, 0.5),
    tone(audioCtx, out, 'sine', 297 * play.pitch, 297 * play.pitch, time, 1.1, 0.08, 0.2, 0.5),
  ),
);
