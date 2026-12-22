// Combat sounds. Family character: punch without fatigue. Hits fire many times a second, so each is a
// short transient plus a low body (where the weight is felt) with the speech band dipped. A crit adds a warm
// gold glint; armor answers in metal; a reflect answers in glass. Deaths are a pop and a soft dissolve:
// the dark leaving a thing, not a gory end.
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
  crackle,
  dip,
  hit,
  WARM,
  GLASS,
  hertz,
} from './_kit.js';

const HIT = [0.7, 0.08, 0.025, 6, 0.05];

sfx('hit_soft', HIT, (audioCtx, out, time, play) => {
  const dipFilter = dip(audioCtx, out);
  return len(
    time,
    hit(audioCtx, dipFilter, time, 200 * play.pitch, 0.65, 0.09, 0.35),
    noiseBand(audioCtx, dipFilter, 'bandpass', 2200 * play.pitch, 900, 0.9, time, 0.08, 0.2, 0.002, 0.075),
  );
});

sfx('hit_hard', HIT, (audioCtx, out, time, play) => {
  const dipFilter = dip(audioCtx, out);
  return len(
    time,
    hit(audioCtx, dipFilter, time, 165 * play.pitch, 0.85, 0.16, 0.45),
    noiseBand(audioCtx, dipFilter, 'lowpass', 3200 * play.pitch, 450, 0.8, time, 0.14, 0.32, 0.002, 0.13),
    crackle(audioCtx, dipFilter, time + 0.005, 0.03, 2, 0.15, 4200, play.random),
  );
});

sfx('hit_crit', [0.88, 0.05, 0.04, 4, 0.18], (audioCtx, out, time, play) => {
  const dipFilter = dip(audioCtx, out);
  return len(
    time,
    hit(audioCtx, dipFilter, time, 175 * play.pitch, 0.9, 0.2, 0.5),
    click(audioCtx, out, time + 0.004, 0.3, 6500),
    noiseBand(audioCtx, dipFilter, 'lowpass', 4000, 450, 0.8, time, 0.16, 0.38, 0.002, 0.15),
    bell(audioCtx, out, WARM, hertz(93) * play.pitch, time + 0.006, 0.3, 0.12),
  );
});

sfx('hit_armor', [0.75, 0.07, 0.04, 4, 0.12], (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.5, 4600 * play.pitch),
    fmTone(audioCtx, out, 880 * play.pitch, 1.41, 3.5, 0.4, time, 0.22, 0.3),
    noiseBand(audioCtx, out, 'bandpass', 5000, 5000, 0.6, time, 0.06, 0.2, 0.001, 0.055),
    thump(audioCtx, out, 140 * play.pitch, 80, time, 0.07, 0.35),
  ),
);

sfx('hit_wall', [0.55, 0.1, 0.03, 4, 0.04], (audioCtx, out, time, play) => {
  const dipFilter = dip(audioCtx, out);
  return len(
    time,
    hit(audioCtx, dipFilter, time, 260 * play.pitch, 0.45, 0.05, 0.5),
    noiseBand(audioCtx, dipFilter, 'bandpass', 2600 * play.pitch, 1000, 1, time, 0.07, 0.3, 0.001, 0.065),
  );
});

sfx('enemy_death', [0.72, 0.07, 0.04, 4, 0.2], (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.5, 2800 * play.pitch),
    thump(audioCtx, out, 230 * play.pitch, 50, time, 0.22, 0.75),
    noiseBand(audioCtx, out, 'bandpass', 3200 * play.pitch, 500, 0.9, time + 0.02, 0.36, 0.3, 0.01, 0.33),
    bell(audioCtx, out, WARM, hertz(88) * play.pitch, time + 0.08, 0.32, 0.06),
  ),
);

sfx('elite_death', [0.88, 0.04, 0.1, 2, 0.3], (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.6, 2400),
    boom(audioCtx, out, 120 * play.pitch, 30, time, 0.55, 0.9),
    noiseBand(audioCtx, out, 'lowpass', 2800, 150, 0.8, time, 0.75, 0.45, 0.005, 0.7),
    crackle(audioCtx, out, time + 0.02, 0.25, 6, 0.18, 3500, play.random),
    arpeggio(audioCtx, out, WARM, [76, 83], time + 0.12, 0.09, 0.8, 0.1, play.pitch),
  ),
);

sfx('burn_tick', [0.45, 0.15, 0.05, 3, 0.03], (audioCtx, out, time, play) =>
  len(
    time,
    crackle(audioCtx, out, time, 0.06, 3, 0.35, 3200 * play.pitch, play.random),
    noiseBand(audioCtx, out, 'bandpass', 2400 * play.pitch, 1600, 1.5, time, 0.06, 0.18, 0.004, 0.05),
  ),
);

sfx('reflect', [0.7, 0.06, 0.04, 4, 0.2], (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.4, 6500),
    bell(audioCtx, out, GLASS, hertz(93) * play.pitch, time, 0.28, 0.24),
    fmTone(audioCtx, out, 1900 * play.pitch, 2.76, 2, 0, time, 0.14, 0.1),
  ),
);

// A telegraph: two soft rising pulses. Clear but not an alarm; it plays often in boss fights.
sfx('tele_warn', [0.6, 0.02, 0.12, 3, 0.1], (audioCtx, out, time, play) =>
  len(
    time,
    fmTone(audioCtx, out, hertz(81) * play.pitch, 2, 0.6, 0.2, time, 0.08, 0.28, 0.006, 0.06),
    fmTone(audioCtx, out, hertz(86) * play.pitch, 2, 0.6, 0.2, time + 0.09, 0.11, 0.3, 0.006, 0.09),
    thump(audioCtx, out, 110, 90, time, 0.08, 0.2),
  ),
);

// Something arrives out of the Gloam: a dark swell drawn inward, then a small pop.
sfx('spawn_in', [0.65, 0.06, 0.06, 4, 0.2], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 350 * play.pitch, 1700 * play.pitch, 1.4, time, 0.3, 0.45, 0.24, 0.05),
    tone(audioCtx, out, 'sine', 110 * play.pitch, 150 * play.pitch, time, 0.3, 0.2, 0.22, 0.06),
    tone(audioCtx, out, 'sine', 111 * play.pitch, 152 * play.pitch, time, 0.3, 0.16, 0.22, 0.06),
    click(audioCtx, out, time + 0.27, 0.35, 2500),
    thump(audioCtx, out, 200 * play.pitch, 80, time + 0.27, 0.08, 0.4),
  ),
);
