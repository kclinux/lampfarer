// Hero sounds. Family character: warm and a little woody, the player's own light.
// Steps are quiet and short. Shots fire up to 5 times a second, so each is a crisp transient over a low
// body, with the speech band dipped (dip) and a few percent of pitch change per play.
// Each class has its own shot voice: Emberwright fire (hiss and crackle), Gladewatch wood and air,
// Stonewarden stone chips and a rune glint. Skills are bigger, hurt and death are low and dull.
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
  dip,
  hit,
  WARM,
  GLASS,
  hertz,
} from './_kit.js';

const STEP = [0.5, 0.14, 0.06, 3, 0.02];
const SHOT = [0.68, 0.07, 0.03, 5, 0.06];
const SKILL = [0.9, 0.03, 0.2, 2, 0.25];

sfx('step_soft', STEP, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'lowpass', 520 * play.pitch, 320, 0.8, time, 0.07, 1.1, 0.004, 0.06),
    thump(audioCtx, out, 150 * play.pitch, 90, time, 0.05, 0.3),
    noiseBand(audioCtx, out, 'bandpass', 3600 * play.pitch, 3000, 1.2, time + 0.008, 0.035, 0.35, 0.002, 0.03),
  ),
);

sfx('step_hard', STEP, (audioCtx, out, time, play) =>
  len(
    time,
    hit(audioCtx, out, time, 180 * play.pitch, 0.5, 0.055, 0.15),
    noiseBand(audioCtx, out, 'bandpass', 1800 * play.pitch, 1200, 2, time, 0.04, 0.35, 0.001, 0.035),
  ),
);

sfx('step_ice', STEP, (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 3200 * play.pitch, 4500, 0.6, time, 0.055, 0.45, 0.003, 0.05),
    crackle(audioCtx, out, time, 0.03, 3, 0.25, 5000 * play.pitch, play.random),
    tone(audioCtx, out, 'sine', 2700 * play.pitch, 2400 * play.pitch, time + 0.01, 0.035, 0.06),
  ),
);

// Emberwright: a spark (click), a low push (thump), a short fire hiss and one or two embers popping.
sfx('shot_ember', SHOT, (audioCtx, out, time, play) => {
  const dipFilter = dip(audioCtx, out);
  return len(
    time,
    click(audioCtx, dipFilter, time, 0.45, 4800 * play.pitch),
    thump(audioCtx, dipFilter, 260 * play.pitch, 95, time, 0.07, 0.5),
    tone(audioCtx, dipFilter, 'triangle', 520 * play.pitch, 240 * play.pitch, time, 0.045, 0.16, 0.001),
    noiseBand(audioCtx, dipFilter, 'bandpass', 4200 * play.pitch, 2400, 0.9, time + 0.004, 0.085, 0.42, 0.003, 0.08),
    crackle(audioCtx, dipFilter, time + 0.02, 0.06, 2, 0.12, 5200, play.random),
  );
});
sfx('shot_ember_blaze', [0.85, 0.05, 0.05, 3, 0.14], (audioCtx, out, time, play) => {
  const dipFilter = dip(audioCtx, out);
  return len(
    time,
    click(audioCtx, dipFilter, time, 0.55, 4200 * play.pitch),
    thump(audioCtx, dipFilter, 200 * play.pitch, 55, time, 0.16, 0.75),
    noiseBand(audioCtx, dipFilter, 'bandpass', 2400 * play.pitch, 5200, 0.8, time, 0.2, 0.45, 0.01, 0.17),
    noiseBand(audioCtx, dipFilter, 'lowpass', 1200, 300, 0.7, time, 0.22, 0.35, 0.005, 0.2),
    crackle(audioCtx, dipFilter, time + 0.03, 0.15, 4, 0.14, 4500, play.random),
    bell(audioCtx, out, WARM, hertz(88) * play.pitch, time + 0.01, 0.22, 0.07),
  );
});
// Gladewatch: the bow's snap (a short low twang under the click) and the arrow's air.
sfx('shot_arrow', SHOT, (audioCtx, out, time, play) => {
  const dipFilter = dip(audioCtx, out);
  return len(
    time,
    click(audioCtx, dipFilter, time, 0.5, 2600 * play.pitch),
    tone(audioCtx, dipFilter, 'triangle', 196 * play.pitch, 180 * play.pitch, time, 0.11, 0.35, 0.001),
    thump(audioCtx, dipFilter, 150 * play.pitch, 60, time, 0.08, 0.45),
    noiseBand(audioCtx, dipFilter, 'bandpass', 1600, 5500, 1.1, time + 0.01, 0.15, 0.4, 0.02, 0.12),
  );
});
// Stonewarden: three shards of stone at once, a chip of grit and a faint rune glint.
sfx('shot_shard', SHOT, (audioCtx, out, time, play) => {
  const dipFilter = dip(audioCtx, out);
  return len(
    time,
    click(audioCtx, dipFilter, time, 0.5, 3400 * play.pitch),
    click(audioCtx, dipFilter, time + 0.009, 0.3, 2600 * play.pitch),
    thump(audioCtx, dipFilter, 190 * play.pitch, 70, time, 0.08, 0.5),
    tone(audioCtx, dipFilter, 'triangle', 380 * play.pitch, 190 * play.pitch, time, 0.05, 0.18, 0.001),
    noiseBand(audioCtx, dipFilter, 'bandpass', 950 * play.pitch, 700, 3, time, 0.05, 0.45, 0.001, 0.045),
    bell(audioCtx, out, WARM, hertz(91) * play.pitch, time + 0.01, 0.1, 0.035),
  );
});

sfx('skill_nova', SKILL, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.6, 3500),
    boom(audioCtx, out, 110 * play.pitch, 32, time, 0.55, 0.8),
    noiseBand(audioCtx, out, 'lowpass', 4000, 300, 0.8, time, 0.7, 0.45, 0.005, 0.65),
    noiseBand(audioCtx, out, 'bandpass', 600, 3000, 0.9, time, 0.45, 0.25, 0.01, 0.4),
    arpeggio(audioCtx, out, WARM, [72, 79], time + 0.02, 0.04, 0.9, 0.13, play.pitch),
  ),
);

sfx('skill_volley', SKILL, (audioCtx, out, time, play) => {
  const dipFilter = dip(audioCtx, out);
  let end = time;
  for (let i = 0; i < 5; i++) {
    const hitTime = time + i * 0.028;
    end = Math.max(
      end,
      click(audioCtx, dipFilter, hitTime, 0.3, 2600 + 300 * i),
      noiseBand(audioCtx, dipFilter, 'bandpass', 1500 + 200 * i, 5200, 1.1, hitTime, 0.15, 0.22, 0.015, 0.12),
    );
  }
  return len(
    time,
    end,
    tone(audioCtx, dipFilter, 'triangle', 175 * play.pitch, 160 * play.pitch, time, 0.14, 0.4, 0.001),
    thump(audioCtx, dipFilter, 140, 60, time, 0.1, 0.45),
  );
});

sfx('skill_bulwark_up', SKILL, (audioCtx, out, time, play) =>
  len(
    time,
    tone(audioCtx, out, 'sine', 70 * play.pitch, 140 * play.pitch, time, 0.4, 0.55, 0.03, 0.3),
    noiseBand(audioCtx, out, 'lowpass', 300, 1800, 0.9, time, 0.4, 0.35, 0.05, 0.3),
    wood(audioCtx, out, time + 0.32, 260 * play.pitch, 0.6, 0.12),
    bell(audioCtx, out, WARM, hertz(67) * play.pitch, time + 0.32, 1.0, 0.16),
    bell(audioCtx, out, WARM, hertz(74) * play.pitch, time + 0.34, 0.9, 0.08),
  ),
);

sfx('skill_bulwark_reflect', [0.75, 0.06, 0.05, 4, 0.18], (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.45, 5200),
    bell(audioCtx, out, WARM, hertz(91) * play.pitch, time, 0.35, 0.2),
    fmTone(audioCtx, out, 1250 * play.pitch, 1.41, 2, 0, time, 0.18, 0.12),
  ),
);

sfx('skill_bulwark_burst', SKILL, (audioCtx, out, time, play) =>
  len(
    time,
    click(audioCtx, out, time, 0.6, 2500),
    boom(audioCtx, out, 130 * play.pitch, 32, time, 0.5, 0.9),
    noiseBand(audioCtx, out, 'lowpass', 2400, 180, 0.8, time, 0.55, 0.5, 0.004, 0.5),
    wood(audioCtx, out, time, 220 * play.pitch, 0.6, 0.15),
    bell(audioCtx, out, WARM, hertz(62) * play.pitch, time + 0.02, 0.8, 0.12),
  ),
);

sfx('skill_fail', [0.55, 0.03, 0.2, 1, 0.05], (audioCtx, out, time, play) =>
  len(
    time,
    tone(audioCtx, out, 'triangle', 330 * play.pitch, 210 * play.pitch, time, 0.14, 0.5, 0.004),
    noiseBand(audioCtx, out, 'bandpass', 1400, 600, 2, time, 0.12, 0.4, 0.01, 0.1),
    wood(audioCtx, out, time, 240 * play.pitch, 0.7, 0.06),
  ),
);

sfx('dash', [0.65, 0.08, 0.05, 2, 0.06], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 500 * play.pitch, 2600 * play.pitch, 1.2, time, 0.16, 0.75, 0.025, 0.12),
    thump(audioCtx, out, 120 * play.pitch, 60, time, 0.09, 0.35),
  ),
);

// Windstep: air pulled through a small gap, and a glint of Glimmerdeep glass where the hero lands.
sfx('blink', [0.7, 0.05, 0.08, 2, 0.25], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 5000, 1400, 0.6, time, 0.18, 0.4, 0.06, 0.1),
    tone(audioCtx, out, 'sine', 900 * play.pitch, 2600 * play.pitch, time, 0.13, 0.12, 0.05, 0.06),
    click(audioCtx, out, time + 0.13, 0.25, 6000),
    bell(audioCtx, out, GLASS, hertz(96) * play.pitch, time + 0.13, 0.3, 0.07),
  ),
);

sfx('hero_hurt', [0.9, 0.05, 0.1, 2, 0.08], (audioCtx, out, time, play) =>
  len(
    time,
    hit(audioCtx, out, time, 210 * play.pitch, 0.85, 0.16, 0.4),
    noiseBand(audioCtx, out, 'bandpass', 1300 * play.pitch, 700, 1, time, 0.11, 0.45, 0.002, 0.1),
    tone(audioCtx, out, 'triangle', 240 * play.pitch, 150 * play.pitch, time, 0.14, 0.3, 0.003),
  ),
);

sfx('hero_death', [0.9, 0.01, 1, 1, 0.4], (audioCtx, out, time) =>
  len(
    time,
    click(audioCtx, out, time, 0.6, 1800),
    boom(audioCtx, out, 170, 38, time, 0.9, 0.85),
    tone(audioCtx, out, 'triangle', 330, 110, time, 1.1, 0.25, 0.01),
    noiseBand(audioCtx, out, 'lowpass', 2500, 150, 0.8, time, 1.3, 0.35, 0.01, 1.2),
    bell(audioCtx, out, WARM, hertz(76), time + 0.35, 1.2, 0.14),
    bell(audioCtx, out, WARM, hertz(69), time + 0.7, 1.4, 0.14),
  ),
);

sfx('hero_respawn', [0.75, 0.01, 0.5, 1, 0.35], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 1800, 6000, 0.6, time, 0.9, 0.12, 0.5, 0.4),
    arpeggio(audioCtx, out, WARM, [72, 76, 79, 84], time + 0.1, 0.1, 1.1, 0.15, play.pitch),
    tone(audioCtx, out, 'triangle', hertz(60), hertz(60), time + 0.1, 1.2, 0.12, 0.2, 0.9),
  ),
);

sfx('heal', [0.7, 0.03, 0.2, 2, 0.3], (audioCtx, out, time, play) =>
  len(
    time,
    noiseBand(audioCtx, out, 'bandpass', 900, 2600, 0.8, time, 0.5, 0.12, 0.2, 0.3),
    bell(audioCtx, out, WARM, hertz(79) * play.pitch, time, 0.6, 0.2),
    bell(audioCtx, out, WARM, hertz(84) * play.pitch, time + 0.12, 0.7, 0.18),
  ),
);

sfx('second_wind', [0.9, 0.01, 1, 1, 0.35], (audioCtx, out, time) =>
  len(
    time,
    boom(audioCtx, out, 75, 45, time, 0.14, 0.9),
    boom(audioCtx, out, 70, 42, time + 0.2, 0.16, 0.8),
    noiseBand(audioCtx, out, 'bandpass', 400, 4000, 0.8, time + 0.25, 0.4, 0.3, 0.2, 0.15),
    click(audioCtx, out, time + 0.42, 0.5, 4000),
    arpeggio(audioCtx, out, WARM, [72, 79, 84], time + 0.42, 0.03, 1.2, 0.16, 1),
  ),
);
