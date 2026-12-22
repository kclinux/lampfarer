// Cutscene stingers and the Ember Ring. Rare, so long and rich. The light stinger and the Ring's win
// sit on warm bells; the dark stinger on the Gloam's low beating hum. Original phrases only.
import {
  sfx,
  len,
  tone,
  noiseBand,
  thump,
  boom,
  click,
  bell,
  arpeggio,
  wood,
  growl,
  WARM,
  HOLLOW,
  hertz,
} from './_kit.js';

const STING = [0.9, 0.0, 1, 1, 0.45];

sfx('cs_whoosh', [0.75, 0.04, 0.3, 2, 0.25], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 280 * play.pitch, 2800 * play.pitch, 0.9, time, 0.8, 0.6, 0.45, 0.33),
    noiseBand(audioCtx, out, 'lowpass', 300, 600, 0.8, time, 0.8, 0.25, 0.45, 0.33),
  ),
);

sfx('cs_title', STING, (audioCtx, out, time) =>
  len(
    time,
    tone(audioCtx, out, 'sine', 50, 65, time, 1.4, 0.45, 0.9, 0.4),
    click(audioCtx, out, time + 0.6, 0.4, 3000),
    boom(audioCtx, out, 90, 40, time + 0.6, 0.6, 0.6),
    bell(audioCtx, out, WARM, hertz(48), time + 0.6, 2.8, 0.28),
    bell(audioCtx, out, WARM, hertz(55), time + 0.7, 2.7, 0.2),
    bell(audioCtx, out, WARM, hertz(64), time + 0.8, 2.6, 0.16),
    bell(audioCtx, out, WARM, hertz(72), time + 0.9, 2.5, 0.12),
    tone(audioCtx, out, 'triangle', hertz(43), hertz(43), time + 0.6, 2.8, 0.15, 0.3, 2.2),
    noiseBand(audioCtx, out, 'bandpass', 4500, 9000, 0.6, time + 0.7, 2.6, 0.05, 0.5, 2),
  ),
);

sfx('cs_stinger_dark', STING, (audioCtx, out, time) =>
  len(
    time,
    click(audioCtx, out, time, 0.4, 1200),
    boom(audioCtx, out, 70, 28, time, 1.0, 0.6),
    bell(audioCtx, out, HOLLOW, 55, time, 2.8, 0.2),
    bell(audioCtx, out, HOLLOW, 110, time, 2.4, 0.16),
    noiseBand(audioCtx, out, 'bandpass', 300, 180, 1, time, 2.2, 0.35, 0.05, 1.8),
    tone(audioCtx, out, 'triangle', 58.3, 58.3, time, 2.6, 0.1, 0.05, 2),
    growl(audioCtx, out, 82, 76, time + 0.1, 2.4, 0.16, 900, 3),
    bell(audioCtx, out, HOLLOW, 220, time, 2.2, 0.2),
    bell(audioCtx, out, HOLLOW, hertz(67), time + 0.25, 2.2, 0.12),
    bell(audioCtx, out, HOLLOW, hertz(68), time + 0.5, 2.0, 0.09),
    noiseBand(audioCtx, out, 'lowpass', 500, 150, 0.8, time, 2.6, 0.3, 0.1, 2.2),
  ),
);

sfx('cs_stinger_light', STING, (audioCtx, out, time) =>
  len(
    time,
    tone(audioCtx, out, 'sine', 55, 70, time, 0.6, 0.35, 0.4, 0.2),
    arpeggio(audioCtx, out, WARM, [67, 71, 74, 79, 83], time + 0.35, 0.12, 2.2, 0.15, 1),
    tone(audioCtx, out, 'triangle', hertz(43), hertz(43), time + 0.35, 2.5, 0.15, 0.4, 2),
    tone(audioCtx, out, 'triangle', hertz(50), hertz(50), time + 0.35, 2.5, 0.11, 0.4, 2),
    noiseBand(audioCtx, out, 'bandpass', 4500, 9000, 0.6, time + 0.5, 2.3, 0.05, 0.6, 1.6),
  ),
);

sfx('page_turn', [0.6, 0.06, 0.2, 2, 0.12], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 1400 * play.pitch, 4200, 0.8, time, 0.26, 0.45, 0.03, 0.2),
    noiseBand(audioCtx, out, 'bandpass', 5200, 6000, 0.6, time + 0.15, 0.1, 0.18, 0.01, 0.08),
    click(audioCtx, out, time + 0.2, 0.15, 5000),
  ),
);

sfx('ring_wave', [0.85, 0.0, 0.5, 1, 0.35], (audioCtx, out, time) =>
  len(
    time,
    click(audioCtx, out, time, 0.5, 2500),
    boom(audioCtx, out, 85, 45, time, 0.35, 0.6),
    bell(audioCtx, out, WARM, 220, time, 1.6, 0.3),
    bell(audioCtx, out, WARM, 330, time + 0.02, 1.4, 0.12),
    wood(audioCtx, out, time, 300, 0.6, 0.12),
  ),
);

sfx('ring_clear', [0.9, 0.0, 1, 1, 0.4], (audioCtx, out, time) =>
  len(
    time,
    thump(audioCtx, out, 100, 45, time, 0.4, 0.6),
    arpeggio(audioCtx, out, WARM, [60, 64, 67, 72], time, 0.09, 1.4, 0.17, 1),
    arpeggio(audioCtx, out, WARM, [76, 79, 84], time + 0.42, 0.07, 1.8, 0.15, 1),
    tone(audioCtx, out, 'triangle', hertz(48), hertz(48), time + 0.4, 2.0, 0.16, 0.1, 1.5),
    tone(audioCtx, out, 'triangle', hertz(55), hertz(55), time + 0.4, 2.0, 0.12, 0.1, 1.5),
    noiseBand(audioCtx, out, 'bandpass', 4500, 9000, 0.6, time + 0.4, 1.8, 0.05, 0.4, 1.3),
  ),
);

sfx('ring_fail', [0.85, 0.0, 1, 1, 0.35], (audioCtx, out, time) =>
  len(
    time,
    bell(audioCtx, out, WARM, hertz(67), time, 1.0, 0.26),
    bell(audioCtx, out, WARM, hertz(63), time + 0.28, 1.2, 0.24),
    boom(audioCtx, out, 75, 34, time + 0.28, 0.6, 0.6),
    tone(audioCtx, out, 'triangle', hertz(43), hertz(43), time + 0.28, 1.2, 0.13, 0.05, 1),
  ),
);
