// Boss sounds. Rare and big: long tails, deep bodies, layered detail. Each boss speaks in its region's
// material: the Briarmother in wood and green breath, the Glass Warden in glass, the Bellows King in metal
// and steam, the Hollow Colossus in stone and the Gloam's low beating hum. boss_hit is the exception: it
// plays with every shot that lands, so it is short, low and dipped like the other hits.
// The defeat is a release, not a kill (STORY 2): boss_death ends on a warm, open chord.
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
  growl,
  dip,
  hit,
  WARM,
  GLASS,
  METAL,
  HOLLOW,
  hertz,
} from './_kit.js';

const HUGE = [0.85, 0.03, 0.3, 2, 0.3];
const ATTACK = [0.85, 0.05, 0.12, 3, 0.2];

sfx('boss_roar', [0.95, 0.03, 1, 1, 0.35], (audioCtx, out, time, play) =>
  len(
    time,
    growl(audioCtx, out, 112 * play.pitch, 90 * play.pitch, time, 1.6, 0.45, 1400, 11),
    noiseBand(audioCtx, out, 'bandpass', 420, 260, 1, time, 1.6, 0.55, 0.15, 0.8),
    noiseBand(audioCtx, out, 'bandpass', 650, 480, 2, time, 1.4, 0.35, 0.15, 0.7),
    thump(audioCtx, out, 65, 35, time, 0.9, 0.25),
    noiseBand(audioCtx, out, 'bandpass', 2500, 1500, 0.6, time + 0.05, 1.2, 0.08, 0.2, 0.8),
  ),
);

sfx('boss_slam', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.75, 1500),
    boom(audioCtx, out, 68 * play.pitch, 24, time, 0.85, 1),
    noiseBand(audioCtx, out, 'lowpass', 2600, 90, 0.8, time, 0.85, 0.6, 0.003, 0.83),
    crackle(audioCtx, out, time + 0.03, 0.4, 8, 0.15, 1200, play.random),
  ),
);

sfx('boss_charge', ATTACK, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 200, 1300, 1, time, 0.75, 0.6, 0.45, 0.12),
    tone(audioCtx, out, 'sine', 48 * play.pitch, 95 * play.pitch, time, 0.75, 0.4, 0.4, 0.12),
    boom(audioCtx, out, 110, 45, time + 0.7, 0.2, 0.6),
  ),
);

sfx('boss_hit', [0.75, 0.08, 0.03, 5, 0.06], (audioCtx, out, time, play) => {
  const dipFilter = dip(audioCtx, out);
  return len(
    time,
    hit(audioCtx, dipFilter, time, 120 * play.pitch, 0.8, 0.14, 0.4),
    noiseBand(audioCtx, dipFilter, 'bandpass', 1500 * play.pitch, 550, 0.9, time, 0.1, 0.3, 0.002, 0.095),
  );
});

sfx('boss_stagger', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.6, 2000),
    boom(audioCtx, out, 95 * play.pitch, 38, time, 0.45, 0.85),
    tone(audioCtx, out, 'sine', 310 * play.pitch, 150 * play.pitch, time + 0.05, 0.75, 0.16, 0.01),
    tone(audioCtx, out, 'sine', 322 * play.pitch, 156 * play.pitch, time + 0.05, 0.75, 0.16, 0.01),
    crackle(audioCtx, out, time, 0.3, 6, 0.15, 2500, play.random),
  ),
);

sfx('boss_phase', [0.85, 0.0, 1, 1, 0.4], (audioCtx, out, time) =>
  len(
    time,
    tone(audioCtx, out, 'sine', 38, 85, time, 1.1, 0.5, 0.8, 0.15),
    noiseBand(audioCtx, out, 'bandpass', 250, 3200, 0.9, time, 1.1, 0.4, 0.8, 0.12),
    click(audioCtx, out, time + 1.05, 0.75, 1800),
    boom(audioCtx, out, 85, 28, time + 1.05, 0.7, 1),
    noiseBand(audioCtx, out, 'lowpass', 3000, 120, 0.8, time + 1.05, 0.7, 0.5, 0.003, 0.68),
  ),
);

sfx('boss_death', [0.95, 0.0, 2, 1, 0.45], (audioCtx, out, time) =>
  len(
    time,
    click(audioCtx, out, time, 0.75, 1600),
    boom(audioCtx, out, 80, 26, time, 0.8, 1),
    click(audioCtx, out, time + 0.4, 0.6, 1400),
    boom(audioCtx, out, 72, 25, time + 0.4, 0.7, 0.85),
    click(audioCtx, out, time + 0.8, 0.5, 1200),
    boom(audioCtx, out, 64, 24, time + 0.8, 0.8, 0.75),
    noiseBand(audioCtx, out, 'lowpass', 3200, 100, 0.8, time, 2.4, 0.45, 0.01, 2.3),
    noiseBand(audioCtx, out, 'bandpass', 3000, 8000, 0.6, time + 1.2, 2.2, 0.06, 0.6, 1.4),
    arpeggio(audioCtx, out, WARM, [60, 67, 72, 76, 79], time + 1.3, 0.14, 2.1, 0.15, 1),
    tone(audioCtx, out, 'triangle', hertz(48), hertz(48), time + 1.3, 2.4, 0.16, 0.4, 1.8),
  ),
);

// The Briarmother
sfx('bm_whip', [0.7, 0.05, 0.12, 3, 0.2], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 600 * play.pitch, 3600, 1.1, time, 0.18, 0.6, 0.08, 0.06),
    click(audioCtx, out, time + 0.16, 0.6, 3400),
    wood(audioCtx, out, time + 0.16, 650 * play.pitch, 0.7, 0.08),
    thump(audioCtx, out, 140 * play.pitch, 60, time + 0.16, 0.1, 0.4),
  ),
);

sfx('bm_seed', ATTACK, (audioCtx, out, time, play) => {
  let end = time;
  for (let i = 0; i < 3; i++) {
    const hitTime = time + i * 0.055;
    end = Math.max(
      end,
      tone(audioCtx, out, 'sine', (560 - 40 * i) * play.pitch, 190, hitTime, 0.06, 0.4, 0.002),
      noiseBand(audioCtx, out, 'bandpass', 1500, 900, 2, hitTime, 0.05, 0.3, 0.002, 0.045),
    );
  }
  return len(time, end, click(audioCtx, out, time, 0.3, 2400));
});

sfx('bm_roots', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'lowpass', 320, 260, 0.8, time, 0.65, 0.6, 0.05, 0.3),
    crackle(audioCtx, out, time, 0.55, 12, 0.22, 1400, play.random),
    boom(audioCtx, out, 75 * play.pitch, 38, time, 0.5, 0.7),
    wood(audioCtx, out, time + 0.1, 300 * play.pitch, 0.6, 0.12),
    wood(audioCtx, out, time + 0.3, 260 * play.pitch, 0.6, 0.12),
  ),
);

sfx('bm_open', [0.9, 0.0, 0.5, 1, 0.35], (audioCtx, out, time) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 380, 1300, 1, time, 0.5, 0.35, 0.25, 0.2),
    wood(audioCtx, out, time + 0.28, 520, 0.6, 0.1),
    bell(audioCtx, out, WARM, hertz(76), time + 0.3, 0.9, 0.24),
    bell(audioCtx, out, WARM, hertz(83), time + 0.36, 0.9, 0.18),
  ),
);

// The Glass Warden
sfx('gw_shatter', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.7, 6000),
    crackle(audioCtx, out, time, 0.5, 20, 0.25, 5000, play.random),
    bell(audioCtx, out, GLASS, 1760 * play.pitch, time, 1.0, 0.18),
    bell(audioCtx, out, GLASS, 2640 * play.pitch, time + 0.02, 0.8, 0.12),
    noiseBand(audioCtx, out, 'bandpass', 3000, 6500, 0.6, time, 0.6, 0.3, 0.002, 0.58),
    thump(audioCtx, out, 100 * play.pitch, 40, time, 0.3, 0.65),
  ),
);

sfx('gw_reform', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 6500, 2500, 0.6, time, 0.5, 0.25, 0.42, 0.05),
    tone(audioCtx, out, 'sine', 880 * play.pitch, 1760 * play.pitch, time, 0.5, 0.1, 0.4, 0.06),
    crackle(audioCtx, out, time + 0.1, 0.38, 10, 0.12, 5500, play.random),
    bell(audioCtx, out, GLASS, hertz(84) * play.pitch, time + 0.48, 0.6, 0.22),
    thump(audioCtx, out, 130, 70, time + 0.48, 0.12, 0.4),
  ),
);

sfx('gw_beam', [0.75, 0.02, 0.5, 2, 0.25], (audioCtx, out, time, play) =>
  len(
    time,
    fmTone(audioCtx, out, 880 * play.pitch, 2.76, 1.6, 0.6, time, 1.25, 0.16, 0.1, 0.3),
    tone(audioCtx, out, 'sine', 1760 * play.pitch, 1760 * play.pitch, time, 1.25, 0.1, 0.1, 0.3),
    tone(audioCtx, out, 'sine', 1767 * play.pitch, 1767 * play.pitch, time, 1.25, 0.1, 0.1, 0.3),
    noiseBand(audioCtx, out, 'bandpass', 5200, 5200, 0.6, time, 1.25, 0.08, 0.1, 0.3),
    thump(audioCtx, out, 120, 60, time, 0.2, 0.35),
  ),
);

sfx('gw_ice', ATTACK, (audioCtx, out, time, play) =>
  len(
    time,
    crackle(audioCtx, out, time, 0.45, 10, 0.22, 5000, play.random),
    noiseBand(audioCtx, out, 'bandpass', 4200, 2200, 0.6, time, 0.5, 0.25, 0.02, 0.45),
    bell(audioCtx, out, GLASS, 2100 * play.pitch, time, 0.5, 0.12),
    thump(audioCtx, out, 150 * play.pitch, 70, time, 0.1, 0.35),
  ),
);

// The Bellows King
sfx('bk_breath', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 320 * play.pitch, 1300, 0.8, time, 1.0, 0.65, 0.1, 0.4),
    noiseBand(audioCtx, out, 'lowpass', 550, 400, 0.8, time, 1.0, 0.45, 0.1, 0.4),
    crackle(audioCtx, out, time + 0.1, 0.8, 10, 0.12, 3000, play.random),
    thump(audioCtx, out, 70, 45, time, 0.4, 0.4),
  ),
);

sfx('bk_hammer', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.75, 2000),
    boom(audioCtx, out, 72 * play.pitch, 26, time, 0.7, 1),
    bell(audioCtx, out, METAL, 178 * play.pitch, time, 1.3, 0.16),
    fmTone(audioCtx, out, 310 * play.pitch, 2.76, 3, 0, time, 0.9, 0.1),
    noiseBand(audioCtx, out, 'lowpass', 2200, 140, 0.8, time, 0.5, 0.5, 0.003, 0.48),
  ),
);

sfx('bk_mortar', ATTACK, (audioCtx, out, time, play) =>
  len(
    time,
    boom(audioCtx, out, 125 * play.pitch, 60, time, 0.13, 0.65),
    noiseBand(audioCtx, out, 'bandpass', 900 * play.pitch, 600, 1, time, 0.16, 0.45, 0.005, 0.15),
    fmTone(audioCtx, out, 520 * play.pitch, 1.41, 2, 0, time, 0.12, 0.12),
    tone(audioCtx, out, 'sine', 1450 * play.pitch, 880 * play.pitch, time + 0.12, 0.5, 0.06, 0.05, 0.2),
  ),
);

sfx('bk_vent', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.5, 2500),
    fmTone(audioCtx, out, 230 * play.pitch, 1.41, 3, 0, time, 0.25, 0.25),
    noiseBand(audioCtx, out, 'bandpass', 2600, 3400, 0.6, time, 1.0, 0.45, 0.02, 0.6),
    noiseBand(audioCtx, out, 'bandpass', 620, 420, 1, time, 0.6, 0.3, 0.02, 0.5),
    thump(audioCtx, out, 110, 50, time, 0.2, 0.5),
  ),
);

// The Hollow Colossus
sfx('co_hand_slam', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.75, 1200),
    boom(audioCtx, out, 58 * play.pitch, 21, time, 1.0, 1),
    noiseBand(audioCtx, out, 'lowpass', 1600, 80, 0.8, time, 1.0, 0.6, 0.003, 0.98),
    crackle(audioCtx, out, time + 0.04, 0.5, 9, 0.16, 1100, play.random),
    bell(audioCtx, out, HOLLOW, 70 * play.pitch, time, 1.2, 0.25),
  ),
);

sfx('co_sweep', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 150, 900, 1, time, 0.95, 0.7, 0.35, 0.4),
    tone(audioCtx, out, 'sine', 44 * play.pitch, 72 * play.pitch, time, 0.95, 0.35, 0.3, 0.4),
    noiseBand(audioCtx, out, 'bandpass', 260, 420, 1.2, time, 0.95, 0.6, 0.35, 0.4),
    noiseBand(audioCtx, out, 'lowpass', 400, 250, 0.8, time, 0.95, 0.3, 0.35, 0.4),
  ),
);

sfx('co_grab', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'lowpass', 600, 900, 1, time, 0.5, 0.5, 0.1, 0.1),
    growl(audioCtx, out, 60 * play.pitch, 50 * play.pitch, time, 0.5, 0.25, 500, 7),
    wood(audioCtx, out, time + 0.45, 240 * play.pitch, 0.8, 0.14),
    click(audioCtx, out, time + 0.45, 0.6, 1400),
    boom(audioCtx, out, 90 * play.pitch, 38, time + 0.45, 0.35, 0.8),
  ),
);

sfx('co_eye_beam', [0.8, 0.02, 1, 1, 0.3], (audioCtx, out, time, play) =>
  len(
    time,
    growl(audioCtx, out, 110 * play.pitch, 104 * play.pitch, time, 2.0, 0.22, 1300, 5),
    tone(audioCtx, out, 'sine', 880 * play.pitch, 870 * play.pitch, time, 2.0, 0.08, 0.2, 0.5),
    tone(audioCtx, out, 'sine', 886 * play.pitch, 875 * play.pitch, time, 2.0, 0.08, 0.2, 0.5),
    noiseBand(audioCtx, out, 'bandpass', 2000, 2400, 1, time, 2.0, 0.12, 0.2, 0.5),
    thump(audioCtx, out, 90, 50, time, 0.3, 0.4),
  ),
);

sfx('co_rubble', ATTACK, (audioCtx, out, time, play) => {
  let end = time;
  for (let i = 0; i < 6; i++) {
    const hitTime = time + 0.85 * play.random();
    end = Math.max(
      end,
      thump(audioCtx, out, (130 + 50 * play.random()) * play.pitch, 55, hitTime, 0.13, 0.35 + 0.2 * play.random()),
      click(audioCtx, out, hitTime, 0.25, 1400 + 800 * play.random()),
    );
  }
  return len(
    time,
    end,
    crackle(audioCtx, out, time, 0.9, 10, 0.12, 1500, play.random),
    noiseBand(audioCtx, out, 'lowpass', 1500, 700, 0.8, time, 0.9, 0.2, 0.05, 0.5),
  );
});

sfx('co_veil_drop', [0.9, 0.0, 1, 1, 0.4], (audioCtx, out, time) =>
  len(
    time,
    noiseBand(audioCtx, out, 'lowpass', 2200, 180, 0.9, time, 1.0, 0.4, 0.05, 0.8),
    tone(audioCtx, out, 'sine', 220, 110, time, 1.0, 0.25, 0.05, 0.8),
    tone(audioCtx, out, 'sine', 222, 111, time, 1.0, 0.2, 0.05, 0.8),
    bell(audioCtx, out, WARM, hertz(72), time + 0.8, 1.3, 0.24),
    bell(audioCtx, out, WARM, hertz(79), time + 0.9, 1.2, 0.2),
    noiseBand(audioCtx, out, 'bandpass', 4000, 8000, 0.6, time + 0.8, 1.1, 0.05, 0.3, 0.7),
  ),
);

sfx('co_tear_free', [0.72, 0.0, 2, 1, 0.4], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'lowpass', 300, 500, 0.8, time, 2.8, 0.55, 0.5, 1.2),
    growl(audioCtx, out, 55, 42, time + 0.3, 2.3, 0.3, 600, 6),
    crackle(audioCtx, out, time + 0.2, 2.2, 26, 0.2, 1300, play.random),
    click(audioCtx, out, time + 1.2, 0.75, 1300),
    boom(audioCtx, out, 62, 22, time + 1.2, 1.1, 1),
    bell(audioCtx, out, HOLLOW, 55, time + 1.2, 1.6, 0.3),
  ),
);

sfx('co_floor_break', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.75, 1800),
    crackle(audioCtx, out, time, 1.1, 20, 0.22, 1200, play.random),
    boom(audioCtx, out, 70 * play.pitch, 24, time, 0.8, 1),
    boom(audioCtx, out, 64 * play.pitch, 24, time + 0.55, 0.8, 0.8),
    noiseBand(audioCtx, out, 'lowpass', 1400, 120, 0.8, time, 1.6, 0.5, 0.01, 1.4),
  ),
);

sfx('co_fire_ring', ATTACK, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 220 * play.pitch, 1500, 0.9, time, 0.85, 0.6, 0.08, 0.5),
    tone(audioCtx, out, 'sine', 110 * play.pitch, 55 * play.pitch, time, 0.65, 0.35, 0.01),
    tone(audioCtx, out, 'triangle', 220 * play.pitch, 140 * play.pitch, time, 0.6, 0.2, 0.01),
    bell(audioCtx, out, HOLLOW, 147 * play.pitch, time, 0.9, 0.22),
    crackle(audioCtx, out, time + 0.05, 0.6, 8, 0.12, 2400, play.random),
  ),
);

// Added: each boss's own voice (its intro and its phase change; boss_roar is a beast and none of them is one),
// its death in its own material (laid over boss_death), and the attack moments that had no sound of their own.
const VOICE = [0.95, 0.02, 1, 1, 0.35];
const LAYER = [0.85, 0.0, 1, 1, 0.4];
const QUICK = [0.7, 0.08, 0.03, 5, 0.12];

// The Briarmother
sfx('bm_voice', VOICE, (audioCtx, out, time, play) =>
  len(
    time,
    growl(audioCtx, out, 62 * play.pitch, 48 * play.pitch, time, 1.5, 0.4, 700, 4),
    noiseBand(audioCtx, out, 'bandpass', 2200, 1400, 0.8, time, 1.5, 0.25, 0.3, 0.8),
    crackle(audioCtx, out, time + 0.1, 1.3, 14, 0.15, 1600, play.random),
    wood(audioCtx, out, time + 0.05, 190 * play.pitch, 0.9, 0.2),
    boom(audioCtx, out, 70, 35, time, 0.6, 0.6),
    tone(audioCtx, out, 'triangle', 124 * play.pitch, 96 * play.pitch, time, 1.5, 0.2, 0.3, 0.8),
  ),
);

sfx('bm_thorns', ATTACK, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 900, 3800, 1, time, 0.3, 0.5, 0.02, 0.2),
    crackle(audioCtx, out, time, 0.12, 12, 0.3, 2600, play.random),
    wood(audioCtx, out, time, 700 * play.pitch, 0.7, 0.07),
    thump(audioCtx, out, 130 * play.pitch, 60, time, 0.12, 0.45),
  ),
);

sfx('bm_sprout', QUICK, (audioCtx, out, time, play) =>
  len(
    time,
    tone(audioCtx, out, 'sine', 520 * play.pitch, 160, time, 0.06, 0.4, 0.002),
    noiseBand(audioCtx, out, 'bandpass', 1600, 900, 2, time, 0.05, 0.3, 0.002, 0.045),
    wood(audioCtx, out, time + 0.08, 900 * play.pitch, 0.4, 0.05),
    noiseBand(audioCtx, out, 'bandpass', 2600, 3400, 0.9, time + 0.08, 0.14, 0.15, 0.03, 0.1),
  ),
);

sfx('bm_bristle', ATTACK, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 1200, 2800, 0.9, time, 0.25, 0.45, 0.08, 0.12),
    crackle(audioCtx, out, time + 0.05, 0.2, 10, 0.25, 2400, play.random),
    wood(audioCtx, out, time + 0.05, 560 * play.pitch, 0.6, 0.08),
    thump(audioCtx, out, 120 * play.pitch, 60, time + 0.05, 0.1, 0.4),
  ),
);

sfx('bm_close', ATTACK, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 2400, 700, 1, time, 0.3, 0.4, 0.05, 0.2),
    wood(audioCtx, out, time + 0.26, 420 * play.pitch, 0.7, 0.09),
    thump(audioCtx, out, 110 * play.pitch, 55, time + 0.26, 0.1, 0.35),
  ),
);

sfx('bm_bloom', LAYER, (audioCtx, out, time) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 900, 3000, 0.8, time, 1.2, 0.2, 0.6, 0.5),
    wood(audioCtx, out, time + 0.1, 480, 0.4, 0.1),
    arpeggio(audioCtx, out, WARM, [79, 84, 88, 91], time + 0.3, 0.12, 1.4, 0.16, 1),
  ),
);

// The Glass Warden
sfx('gw_voice', VOICE, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.6, 6000),
    noiseBand(audioCtx, out, 'bandpass', 6000, 3000, 0.6, time, 1.4, 0.2, 0.3, 0.8),
    bell(audioCtx, out, GLASS, hertz(64) * play.pitch, time, 2.0, 0.3),
    bell(audioCtx, out, GLASS, hertz(71) * play.pitch, time + 0.06, 1.8, 0.22),
    tone(audioCtx, out, 'sine', 165, 165, time, 1.8, 0.2, 0.3, 1),
    tone(audioCtx, out, 'sine', 165.8, 165.8, time, 1.8, 0.2, 0.3, 1),
    thump(audioCtx, out, 90, 45, time, 0.4, 0.6),
  ),
);

sfx('gw_deflect', [0.6, 0.08, 0.04, 4, 0.12], (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.5, 7000),
    bell(audioCtx, out, GLASS, 3700 * play.pitch, time, 0.15, 0.12),
    noiseBand(audioCtx, out, 'bandpass', 6500, 6500, 0.6, time, 0.04, 0.2, 0.001, 0.035),
    thump(audioCtx, out, 150 * play.pitch, 75, time, 0.05, 0.2),
  ),
);

sfx('gw_shards', ATTACK, (audioCtx, out, time, play) => {
  let end = time;
  for (let i = 0; i < 5; i++) {
    end = Math.max(
      end,
      fmTone(audioCtx, out, (2600 + 300 * i) * play.pitch, 2.32, 1.5, 0, time + i * 0.025, 0.08, 0.06),
    );
  }
  return len(
    time,
    end,
    noiseBand(audioCtx, out, 'bandpass', 3500, 7000, 0.6, time, 0.22, 0.3, 0.01, 0.18),
    thump(audioCtx, out, 140 * play.pitch, 70, time, 0.08, 0.35),
  );
});

sfx('gw_release', LAYER, (audioCtx, out, time) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 5000, 2000, 0.6, time, 1.6, 0.12, 0.3, 1.2),
    arpeggio(audioCtx, out, GLASS, [88, 84, 81, 76], time, 0.18, 1.4, 0.12, 1),
    arpeggio(audioCtx, out, WARM, [64, 71, 76], time + 0.7, 0.12, 1.6, 0.14, 1),
  ),
);

// The Bellows King
sfx('bk_voice', VOICE, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 260, 700, 1.2, time, 1.5, 0.8, 0.5, 0.8),
    noiseBand(audioCtx, out, 'bandpass', 1800, 2600, 0.6, time + 0.3, 1.1, 0.15, 0.3, 0.6),
    fmTone(audioCtx, out, 98 * play.pitch, 1.41, 1.5, 3, time, 1.5, 0.25, 0.4, 0.6),
    click(audioCtx, out, time, 0.6, 2200),
    bell(audioCtx, out, METAL, 150 * play.pitch, time, 1.4, 0.14),
    thump(audioCtx, out, 70, 40, time, 0.5, 0.6),
  ),
);

sfx('bk_shockwave', ATTACK, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 200, 1200, 1, time, 0.8, 0.55, 0.02, 0.7),
    crackle(audioCtx, out, time, 0.7, 10, 0.12, 1600, play.random),
    bell(audioCtx, out, METAL, 140 * play.pitch, time, 0.9, 0.1),
    thump(audioCtx, out, 80, 45, time, 0.3, 0.4),
  ),
);

sfx('bk_mortar_land', QUICK, (audioCtx, out, time, play) =>
  len(
    time,
    hit(audioCtx, out, time, 105 * play.pitch, 0.75, 0.2, 0.15),
    fmTone(audioCtx, out, 420 * play.pitch, 1.41, 2.5, 0, time, 0.12, 0.1),
    noiseBand(audioCtx, out, 'bandpass', 3600, 4400, 0.6, time + 0.01, 0.35, 0.15, 0.01, 0.3),
  ),
);

sfx('bk_overheat', ATTACK, (audioCtx, out, time, play) =>
  len(
    time,
    tone(audioCtx, out, 'sine', 1200 * play.pitch, 2100 * play.pitch, time, 0.8, 0.08, 0.3, 0.1),
    tone(audioCtx, out, 'sine', 1207 * play.pitch, 2113 * play.pitch, time, 0.8, 0.06, 0.3, 0.1),
    noiseBand(audioCtx, out, 'bandpass', 2500, 3500, 0.6, time, 0.9, 0.3, 0.3, 0.3),
    crackle(audioCtx, out, time, 0.8, 14, 0.12, 2600, play.random),
    fmTone(audioCtx, out, 260 * play.pitch, 1.41, 2, 0, time + 0.75, 0.2, 0.2),
  ),
);

sfx('bk_vent_shut', ATTACK, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 2600, 2000, 0.6, time, 0.25, 0.3, 0.005, 0.2),
    click(audioCtx, out, time + 0.2, 0.6, 2200),
    fmTone(audioCtx, out, 250 * play.pitch, 1.41, 3, 0, time + 0.2, 0.4, 0.25),
    thump(audioCtx, out, 110 * play.pitch, 50, time + 0.2, 0.15, 0.5),
    bell(audioCtx, out, METAL, 180 * play.pitch, time + 0.2, 0.6, 0.08),
  ),
);

sfx('bk_stamp', [0.75, 0.05, 0.15, 2, 0.1], (audioCtx, out, time, play) =>
  len(
    time,
    hit(audioCtx, out, time, 90 * play.pitch, 0.8, 0.2, 0.08),
    noiseBand(audioCtx, out, 'bandpass', 360, 240, 1.2, time, 0.14, 0.9, 0.002, 0.13),
    fmTone(audioCtx, out, 205 * play.pitch, 1.59, 2, 0, time, 0.18, 0.16),
    noiseBand(audioCtx, out, 'bandpass', 2400, 3000, 0.6, time + 0.02, 0.2, 0.08, 0.02, 0.15),
  ),
);

sfx('bk_cool', LAYER, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 3000, 900, 0.6, time, 2.2, 0.3, 0.05, 1.8),
    crackle(audioCtx, out, time + 0.3, 1.8, 14, 0.1, 4000, play.random),
    click(audioCtx, out, time + 0.1, 0.5, 1800),
    boom(audioCtx, out, 70, 30, time + 0.1, 0.5, 0.6),
    bell(audioCtx, out, METAL, 130, time + 0.1, 1.6, 0.12),
  ),
);

// The Hollow Colossus
sfx('co_voice', VOICE, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'lowpass', 300, 600, 0.8, time, 2.2, 0.5, 0.6, 1.0),
    growl(audioCtx, out, 48 * play.pitch, 40 * play.pitch, time + 0.2, 2.0, 0.3, 550, 3),
    tone(audioCtx, out, 'sine', 220, 220, time, 2.2, 0.08, 0.6, 1),
    tone(audioCtx, out, 'sine', 223.5, 223.5, time, 2.2, 0.08, 0.6, 1),
    bell(audioCtx, out, HOLLOW, 55, time + 0.4, 2.2, 0.3),
    crackle(audioCtx, out, time + 0.2, 1.8, 12, 0.15, 1200, play.random),
    boom(audioCtx, out, 60, 24, time + 0.4, 0.9, 0.8),
  ),
);

sfx('co_hand_break', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.8, 1500),
    crackle(audioCtx, out, time, 0.25, 14, 0.3, 1400, play.random),
    boom(audioCtx, out, 66 * play.pitch, 24, time, 0.8, 1),
    wood(audioCtx, out, time + 0.02, 180 * play.pitch, 0.9, 0.2),
    noiseBand(audioCtx, out, 'lowpass', 1800, 120, 0.8, time, 0.9, 0.5, 0.003, 0.85),
    bell(audioCtx, out, HOLLOW, 62 * play.pitch, time, 1.3, 0.22),
  ),
);

sfx('co_runes_bare', [0.8, 0.0, 0.3, 2, 0.35], (audioCtx, out, time, play) =>
  len(
    time,
    arpeggio(audioCtx, out, WARM, [72, 76, 79], time, 0.08, 0.8, 0.14, play.pitch),
    noiseBand(audioCtx, out, 'bandpass', 3000, 5000, 0.6, time, 0.6, 0.05, 0.1, 0.4),
  ),
);

sfx('co_rumble', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'lowpass', 200, 450, 0.8, time, 1.0, 0.7, 0.3, 0.5),
    growl(audioCtx, out, 40 * play.pitch, 36 * play.pitch, time, 1.0, 0.2, 400, 4),
    crackle(audioCtx, out, time + 0.1, 0.9, 10, 0.12, 2200, play.random),
    noiseBand(audioCtx, out, 'bandpass', 300, 420, 1.2, time, 1.0, 0.4, 0.3, 0.5),
  ),
);

sfx('co_veil_rise', [0.9, 0.0, 1, 1, 0.4], (audioCtx, out, time) =>
  len(
    time,
    noiseBand(audioCtx, out, 'lowpass', 180, 2000, 0.9, time, 0.9, 0.35, 0.6, 0.2),
    tone(audioCtx, out, 'sine', 110, 220, time, 1.0, 0.25, 0.6, 0.3),
    tone(audioCtx, out, 'sine', 111, 222, time, 1.0, 0.2, 0.6, 0.3),
    bell(audioCtx, out, HOLLOW, 73, time + 0.85, 1.2, 0.25),
  ),
);

sfx('co_lance', HUGE, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.7, 3000),
    fmTone(audioCtx, out, 660 * play.pitch, 2, 3, 0.5, time, 0.55, 0.18),
    tone(audioCtx, out, 'sine', 1320 * play.pitch, 1320 * play.pitch, time, 0.5, 0.08, 0.005),
    noiseBand(audioCtx, out, 'bandpass', 2400, 1500, 2, time, 0.5, 0.3, 0.002, 0.45),
    thump(audioCtx, out, 100, 45, time, 0.3, 0.6),
    bell(audioCtx, out, HOLLOW, 110 * play.pitch, time, 0.9, 0.18),
  ),
);

sfx('co_lance_turned', [0.9, 0.0, 1, 1, 0.4], (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.8, 5000),
    bell(audioCtx, out, GLASS, 1320, time, 0.9, 0.2),
    tone(audioCtx, out, 'sine', 880, 110, time, 0.9, 0.2, 0.005),
    crackle(audioCtx, out, time, 0.3, 10, 0.25, 2400, play.random),
    boom(audioCtx, out, 72, 26, time + 0.05, 0.7, 0.9),
    bell(audioCtx, out, WARM, hertz(74), time + 0.5, 1.2, 0.2),
    bell(audioCtx, out, WARM, hertz(81), time + 0.6, 1.1, 0.16),
  ),
);

sfx('co_floor_crack', [0.85, 0.0, 1, 1, 0.3], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'lowpass', 250, 500, 0.8, time, 1.5, 0.5, 0.4, 0.5),
    crackle(audioCtx, out, time, 1.4, 24, 0.2, 1500, play.random),
    wood(audioCtx, out, time + 0.3, 220, 0.6, 0.12),
    wood(audioCtx, out, time + 0.8, 200, 0.6, 0.12),
    wood(audioCtx, out, time + 1.2, 180, 0.7, 0.14),
    growl(audioCtx, out, 45, 40, time, 1.5, 0.15, 450, 5),
  ),
);

sfx('co_crumble', LAYER, (audioCtx, out, time, play) => {
  let end = time;
  for (let i = 0; i < 5; i++) {
    const hitTime = time + i * 0.25 + 0.1 * play.random();
    end = Math.max(
      end,
      thump(audioCtx, out, 120 + 40 * play.random(), 50, hitTime, 0.15, 0.4),
      click(audioCtx, out, hitTime, 0.25, 1300 + 600 * play.random()),
    );
  }
  return len(
    time,
    end,
    noiseBand(audioCtx, out, 'lowpass', 1200, 150, 0.8, time, 2.2, 0.4, 0.05, 1.8),
    bell(audioCtx, out, HOLLOW, 55, time + 0.2, 2.4, 0.3),
    bell(audioCtx, out, WARM, hertz(60), time + 0.6, 2.0, 0.14),
  );
});
