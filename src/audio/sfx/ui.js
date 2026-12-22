// UI sounds. Family character: parchment and brass. Soft wooden ticks for moving, warm bells for
// confirming, paper for panels. Quiet and short, so a menu can be browsed for minutes without fatigue.
// Rare rewards (level up, quest done, talent, upgrade) are long and rich.
import {
  sfx,
  len,
  tone,
  noiseBand,
  fmTone,
  thump,
  click,
  bell,
  arpeggio,
  wood,
  WARM,
  GLASS,
  METAL,
  hertz,
} from './_kit.js';

const TICK = [0.55, 0.06, 0.03, 3, 0.05]; // volume, pitchVariation, cooldown, maxVoices, reverb
const PANEL = [0.6, 0.05, 0.05, 2, 0.12];
const CHIME = [0.7, 0.02, 0.08, 2, 0.3];
const FANFARE = [0.85, 0.01, 0.5, 1, 0.35];

sfx('ui_move', TICK, (audioCtx, out, time, play) =>
  len(
    time,
    wood(audioCtx, out, time, 1500 * play.pitch, 0.85, 0.035),
    tone(audioCtx, out, 'sine', 2350 * play.pitch, 2300 * play.pitch, time, 0.04, 0.12),
  ),
);

sfx('ui_select', [0.65, 0.03, 0.05, 2, 0.15], (audioCtx, out, time, play) =>
  len(
    time,
    wood(audioCtx, out, time, 1100 * play.pitch, 0.7, 0.05),
    bell(audioCtx, out, WARM, 880 * play.pitch, time + 0.008, 0.32, 0.32),
  ),
);

sfx('ui_back', TICK, (audioCtx, out, time, play) =>
  len(
    time,
    wood(audioCtx, out, time, 950 * play.pitch, 0.8, 0.045),
    wood(audioCtx, out, time + 0.055, 700 * play.pitch, 0.75, 0.05),
  ),
);

sfx('ui_open', PANEL, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 900, 3200, 0.8, time, 0.2, 0.35, 0.06, 0.12),
    bell(audioCtx, out, WARM, 660 * play.pitch, time + 0.07, 0.45, 0.18),
    bell(audioCtx, out, WARM, 990 * play.pitch, time + 0.12, 0.4, 0.1),
  ),
);

sfx('ui_close', PANEL, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 3000, 900, 0.8, time, 0.16, 0.5, 0.02, 0.12),
    wood(audioCtx, out, time + 0.1, 650 * play.pitch, 0.75, 0.06),
  ),
);

sfx('ui_tab', TICK, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 3400, 2400, 0.9, time, 0.06, 0.45, 0.004, 0.05),
    wood(audioCtx, out, time + 0.01, 1300 * play.pitch, 0.6, 0.04),
  ),
);

sfx('ui_error', [0.6, 0.02, 0.15, 1, 0.08], (audioCtx, out, time, play) =>
  len(
    time,
    wood(audioCtx, out, time, 330 * play.pitch, 0.5, 0.08),
    wood(audioCtx, out, time + 0.1, 290 * play.pitch, 0.5, 0.09),
    tone(audioCtx, out, 'triangle', 196 * play.pitch, 175 * play.pitch, time, 0.22, 0.22),
  ),
);

sfx('ui_slider', [0.45, 0.05, 0.035, 2, 0.03], (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.5, 3200 * play.pitch),
    tone(audioCtx, out, 'sine', 2100 * play.pitch, 2100 * play.pitch, time, 0.03, 0.4, 0.002, 0.027),
  ),
);

sfx('ui_type', [0.5, 0.1, 0.03, 3, 0.04], (audioCtx, out, time, play) =>
  len(time, wood(audioCtx, out, time, 1800 * play.pitch, 0.75, 0.035)),
);

sfx('ui_save', CHIME, (audioCtx, out, time, play) =>
  len(
    time,
    bell(audioCtx, out, WARM, hertz(72) * play.pitch, time, 0.7, 0.24),
    bell(audioCtx, out, WARM, hertz(79) * play.pitch, time + 0.11, 0.8, 0.22),
    tone(audioCtx, out, 'sine', hertz(60) * play.pitch, hertz(60) * play.pitch, time, 0.6, 0.1, 0.02, 0.5),
  ),
);

sfx('ui_toast', CHIME, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.08, 6000),
    bell(audioCtx, out, WARM, hertz(84) * play.pitch, time, 0.5, 0.22),
    bell(audioCtx, out, WARM, hertz(79) * play.pitch, time + 0.07, 0.45, 0.12),
  ),
);

sfx('ui_quest_new', CHIME, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 1200, 3500, 0.7, time, 0.22, 0.18, 0.08, 0.12),
    arpeggio(audioCtx, out, WARM, [67, 71, 74], time + 0.05, 0.09, 0.8, 0.2, play.pitch),
    tone(audioCtx, out, 'triangle', hertz(55) * play.pitch, hertz(55) * play.pitch, time + 0.05, 0.9, 0.12, 0.05, 0.7),
  ),
);

sfx('ui_quest_done', FANFARE, (audioCtx, out, time, play) =>
  len(
    time,
    arpeggio(audioCtx, out, WARM, [72, 76, 79, 84], time, 0.1, 1.2, 0.2, play.pitch),
    tone(audioCtx, out, 'triangle', hertz(48) * play.pitch, hertz(48) * play.pitch, time + 0.3, 1.2, 0.18, 0.1, 0.9),
    tone(audioCtx, out, 'triangle', hertz(55) * play.pitch, hertz(55) * play.pitch, time + 0.3, 1.2, 0.12, 0.1, 0.9),
    noiseBand(audioCtx, out, 'bandpass', 5000, 8000, 0.6, time + 0.3, 0.9, 0.05, 0.2, 0.6),
  ),
);

sfx('ui_levelup', FANFARE, (audioCtx, out, time, play) =>
  len(
    time,
    thump(audioCtx, out, 110, 55, time, 0.5, 0.45),
    arpeggio(audioCtx, out, WARM, [60, 64, 67, 72, 76, 79], time, 0.07, 1.3, 0.17, play.pitch),
    bell(audioCtx, out, WARM, hertz(84) * play.pitch, time + 0.45, 1.6, 0.2),
    tone(audioCtx, out, 'triangle', hertz(48) * play.pitch, hertz(48) * play.pitch, time + 0.42, 1.5, 0.16, 0.08, 1.1),
    tone(audioCtx, out, 'triangle', hertz(55) * play.pitch, hertz(55) * play.pitch, time + 0.42, 1.5, 0.12, 0.08, 1.1),
    tone(audioCtx, out, 'triangle', hertz(64) * play.pitch, hertz(64) * play.pitch, time + 0.42, 1.5, 0.08, 0.08, 1.1),
    noiseBand(audioCtx, out, 'bandpass', 3000, 9000, 0.6, time + 0.2, 1.4, 0.07, 0.3, 1),
  ),
);

sfx('ui_talent', CHIME, (audioCtx, out, time, play) =>
  len(
    time,
    fmTone(audioCtx, out, hertz(74) * play.pitch, 3, 1.2, 0, time, 1.0, 0.2, 0.003),
    fmTone(audioCtx, out, hertz(81) * play.pitch, 3, 1, 0, time + 0.13, 1.0, 0.17, 0.003),
    bell(audioCtx, out, GLASS, hertz(93) * play.pitch, time + 0.24, 0.6, 0.05),
    noiseBand(audioCtx, out, 'bandpass', 2500, 6000, 1, time, 0.9, 0.06, 0.3, 0.55),
  ),
);

sfx('ui_upgrade', [0.8, 0.02, 0.3, 1, 0.3], (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.5, 4000),
    bell(audioCtx, out, METAL, 1180 * play.pitch, time, 0.6, 0.2),
    thump(audioCtx, out, 180, 70, time, 0.18, 0.5),
    arpeggio(audioCtx, out, WARM, [72, 79], time + 0.2, 0.08, 1.0, 0.2, play.pitch),
    tone(audioCtx, out, 'triangle', hertz(60) * play.pitch, hertz(60) * play.pitch, time + 0.2, 0.9, 0.12, 0.05, 0.7),
  ),
);

sfx('ui_hint', CHIME, (audioCtx, out, time, play) =>
  len(
    time,
    bell(audioCtx, out, WARM, hertz(88) * play.pitch, time, 0.55, 0.12),
    bell(audioCtx, out, WARM, hertz(86) * play.pitch, time + 0.12, 0.6, 0.1),
    noiseBand(audioCtx, out, 'bandpass', 3000, 3000, 0.8, time, 0.5, 0.04, 0.2, 0.3),
  ),
);

sfx('text_blip', [0.32, 0.1, 0.035, 2, 0.02], (audioCtx, out, time, play) =>
  len(time, tone(audioCtx, out, 'triangle', 720 * play.pitch, 690 * play.pitch, time, 0.035, 0.45, 0.004, 0.028)),
);
