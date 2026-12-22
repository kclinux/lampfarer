// Narration in the cutscene runner. ARCHITECTURE 3.10, 3.21, 4.3. The real runner, the real Voice module,
// and a fake audio element in place of the browser's: each test says when a narration file starts, ends or is
// missing. What is proved here:
//   - with no file (every narration file missing) a cutscene runs step for step and line for line exactly as it
//     does with no narration at all, and so does one whose files end inside their lines' time;
//   - a narrated caption holds, fully shown, until its voice ends, then fades for 0.25 s; never past its duration
//     + 6 s;
//   - a narrated painting line holds the next line and the painting's end while its voice plays (the pan goes
//     on), never more than 6 s; a tap moves on and stops the voice;
//   - a skip, a load and a quit to the title stop the voice; the pause menu pauses it and its closing resumes it;
//   - spokenLater finds whether a narrated caption, a narrated painting line or a dialogue comes later, and the
//     runner plays the cutscene's last spoken part with Voice.play's `last` (no hold after it) and every other line
//     without.
import { test } from 'node:test';
import assert from 'node:assert/strict';

/** @typedef {import('./ui.lib.mjs').ScreenUi} ScreenUi */

// A stand-in canvas for Node that records every globalAlpha it is given.
/** @type {{ globalAlpha: number, lineWidth: number, [key: string | symbol]: unknown }} */
const properties = { globalAlpha: 1, lineWidth: 1 };
/** @type {number[]} every globalAlpha the stand-in was given */
const alphas = [];
// Not a context, on purpose: the stand-in is handed to the code under test as one.
const ctx = /** @type {CanvasRenderingContext2D} */ (
  /** @type {unknown} */ (
    new Proxy(function () {}, {
      get(target, key) {
        if (key in properties) return properties[key];
        if (key === 'measureText') return (/** @type {unknown} */ text) => ({ width: String(text).length * 9 });
        if (key === 'canvas') return null;
        return ctx;
      },
      set(target, key, value) {
        if (key === 'globalAlpha') alphas.push(value);
        properties[key] = value;
        return true;
      },
      apply() {
        return ctx;
      },
    })
  )
);
// A stand-in with only what the code under test calls.
globalThis.document = /** @type {Document} */ (
  /** @type {unknown} */ ({
    createElement() {
      return {
        width: 0,
        height: 0,
        getContext() {
          return ctx;
        },
      };
    },
  })
);

// A fake audio element. A file named in `files` loads and plays; any other is missing (an error at once, as a
// browser reports a missing file before the next frame).
const files = new Set();
class FakeAudio {
  constructor() {
    this.volume = 1;
    this.paused = true;
    this.ended = false;
    this.src = '';
    /** @type {{ code: number } | null} */
    this.error = null;
    /** @type {Record<string, (() => void)[]>} */
    this.on = {};
    this.plays = 0;
    FakeAudio.all.push(this);
  }
  /**
   * @param {string} type the event
   * @param {() => void} listener the listener
   */
  addEventListener(type, listener) {
    (this.on[type] = this.on[type] || []).push(listener);
  }
  /** @param {string} type the event to fire */
  emit(type) {
    for (const listener of this.on[type] || []) listener();
  }
  load() {}
  play() {
    this.plays++;
    this.paused = false;
    this.ended = false;
    const id = this.src.replace(/^voice\/|\.mp3$/g, '');
    if (!files.has(id)) {
      this.paused = true;
      this.error = { code: 4 };
      this.emit('error');
      this.error = null;
      return Promise.resolve();
    }
    this.emit('playing');
    return Promise.resolve();
  }
  pause() {
    if (!this.paused) {
      this.paused = true;
      this.emit('pause');
    }
  }
  /** @param {string} name the attribute */
  removeAttribute(name) {
    if (name === 'src') this.src = '';
  }
}
/** @type {FakeAudio[]} every fake audio element made since the last fresh() */
FakeAudio.all = [];
const voiceElement = () => FakeAudio.all[0] || null;
// The file that is playing comes to its end.
function endVoice() {
  const voice = voiceElement();
  voice.ended = true;
  voice.paused = true;
  voice.emit('ended');
}

const { defineRoom, defineScreen, defineStrings, defineCutscene, defineVoiceIds } =
  await import('../../src/core/registry.js');
const { Log } = await import('../../src/core/errors.js');
const { Options } = await import('../../src/core/options.js');
const { Scenes } = await import('../../src/core/scenes.js');
const { Platform } = await import('../../src/core/platform/platform.js');
const { AudioSystem } = await import('../../src/audio/engine.js');
const { Music } = await import('../../src/audio/music.js');
const { Voice } = await import('../../src/audio/voice.js');
const { Panels } = await import('../../src/gfx/panels.js');
const { Game, State } = await import('../../src/game/state.js');
const { Play } = await import('../../src/game/play.js');
const ui = await import('../../src/ui/ui.js');
const dialogue = await import('../../src/game/dialogue.js');
const cutsceneModule = await import('../../src/game/cutscene.js');
const { UI } = ui,
  { Cutscene, spokenLater } = cutsceneModule;

Log.quiet = true;
Play.headless = true;
const input = {
  actions: Object.create(null),
  taps: Object.create(null),
  move: null,
  aim: null,
  text: [],
  releaseAt: Object.create(null),
};
Platform.input.virtual = input;
Platform.gesture = () => {};
Platform.window.onHidden = () => {};
Platform.window.onVisible = () => {};

// ---- content
const WALL = '#'.repeat(40);
const layout = [WALL];
for (let y = 1; y <= 18; y++) layout.push('#' + '.'.repeat(38) + '#');
layout.push(WALL);
defineRoom({
  id: 'hg_01',
  name: 'hg_01',
  region: 'hearthglade',
  w: 40,
  h: 20,
  layout,
  objects: [],
  spawns: { default: [5, 10] },
  props: {},
  hints: [],
  onEnter: null,
});
defineScreen('dialogue', { modal: false, layout() {} });
defineScreen('hud', { modal: false, layout() {} });
defineScreen('pause', {
  modal: true,
  pause: true,
  layout(/** @type {ScreenUi} */ builder) {
    builder.button('x', 0, 0, 10, 10, 'x', () => {});
  },
});
defineStrings('en', { 'sys.cs.skip': 'Hold to skip' });
defineVoiceIds(['n_cap', 'n_cap2', 'n_l1', 'n_l3', 'n_end']);

// The same two cutscenes, once narrated and once not: 60 steps a second, so a duration of 1 is 60 steps.
/**
 * @type {(firstVoice: string | null, secondVoice: string | null) =>
 *   import('../../src/game/cutscene.js').CutsceneStep[]}
 */
const capSteps = (firstVoice, secondVoice) => [
  { do: 'wait', duration: 0.2 },
  firstVoice
    ? { do: 'caption', text: 'First caption.', duration: 1, voice: firstVoice }
    : { do: 'caption', text: 'First caption.', duration: 1 },
  secondVoice
    ? { do: 'caption', text: 'Second caption.', duration: 0.5, voice: secondVoice }
    : { do: 'caption', text: 'Second caption.', duration: 0.5 },
  { do: 'wait', duration: 0.2 },
];
defineCutscene({ id: 'zz_kernel_cap', kind: 'scene', steps: capSteps('n_cap', 'n_cap2') });
defineCutscene({ id: 'zz_kernel_cap_plain', kind: 'scene', steps: capSteps(null, null) });
// A dialogue after the last narrated line (its id is not registered: the step ends at once).
defineCutscene({
  id: 'zz_kernel_cap_say',
  kind: 'scene',
  steps: [...capSteps('n_cap', null), { do: 'say', dialogue: 'zz_kernel_none' }],
});
/** @type {(voiced: boolean) => import('../../src/game/cutscene.js').CutscenePanel[]} */
const panels = (voiced) => [
  {
    art: 'zz_kernel_a',
    duration: 1.2,
    pan: { from: [0.4, 0.5, 1], to: [0.6, 0.5, 1] },
    lines: [
      Object.assign({ text: 'Line one.', at: 0.2 }, voiced ? { voice: 'n_l1' } : {}),
      { text: '"A quoted line."', at: 1.0 },
    ],
  },
  {
    art: 'zz_kernel_b',
    duration: 1,
    lines: [Object.assign({ text: 'Line three.', at: 0.2 }, voiced ? { voice: 'n_l3' } : {})],
  },
];
defineCutscene({ id: 'zz_kernel_paint', kind: 'panels', panels: panels(true) });
defineCutscene({ id: 'zz_kernel_paint_plain', kind: 'panels', panels: panels(false) });

Scenes.define('title', {});
Scenes.define('play', {});
ui.install();
dialogue.install();
cutsceneModule.install();
AudioSystem.init();

// ---- the harness
/** @param {boolean} withAudio a fake audio element, unlocked; or no audio at all */
function fresh(withAudio) {
  for (const action of Object.keys(input.actions)) input.actions[action] = false;
  for (const tap of Object.keys(input.taps)) input.taps[tap] = false;
  AudioSystem._testReset();
  globalThis.Audio = /** @type {typeof Audio} */ (/** @type {unknown} */ (withAudio ? FakeAudio : undefined)); // or none
  FakeAudio.all.length = 0;
  files.clear();
  AudioSystem.init();
  if (withAudio) AudioSystem.unlock();
  Scenes.go('title');
  Options.reset();
  Options.set('musicSource', 'synth'); // no music elements: the only element is the narrator's
  Music.play(null, { fade: 0 });
  State.newGame({ name: 'Wren' });
  Game.pos.room = 'hg_01';
  Play.start();
  Log.clear();
}
/**
 * @param {number} count how many play steps
 * @param {string} [tap] an action pressed in the first
 */
function steps(count, tap) {
  for (let i = 0; i < count; i++) {
    if (tap && i === 0) input.taps[tap] = true;
    Play.step();
  }
}
/**
 * Runs a cutscene to its end.
 * @param {string} id the cutscene
 * @param {(step: number) => void} [each] runs before each step
 * @returns {string[]} one entry per step: "<step>|<caption or line on screen>|<painting>"
 */
function film(id, each) {
  const out = [];
  Cutscene.play(id);
  let step = 0;
  while (Cutscene.active && step < 3000) {
    if (each) each(step);
    Play.step();
    step++;
    const cutscene = Cutscene.snapshot();
    out.push(cutscene.step + '|' + cutscene.caption + '|' + cutscene.panel);
  }
  assert.ok(step < 3000, id + ' ends');
  return out;
}
// The caption's alpha as drawn now (the second alpha line() sets; the first is its backing at half).
function captionAlpha() {
  alphas.length = 0;
  Cutscene.draw(ctx);
  return alphas.length >= 2 ? Math.round(alphas[1] * 1000) / 1000 : 0;
}
const errors = () => Log.errors.filter((error) => error.type !== 'log.warn').map((error) => error.msg);
// The step count at which the snapshot first matches.
/** @type {(lines: string[], pattern: RegExp) => number} */
const first = (lines, pattern) => lines.findIndex((line) => pattern.test(line));

// ---- no file: exactly as without narration
test('no narration file: captions and painting lines run step for step exactly as they do with no narration', () => {
  fresh(false);
  const plainCap = film('zz_kernel_cap_plain').map((line) => line.replace('zz_kernel_cap_plain', ''));
  const plainPaint = film('zz_kernel_paint_plain');
  // Narrated, with no audio at all (no gesture yet, or no audio element): the same.
  fresh(false);
  assert.deepEqual(film('zz_kernel_cap'), plainCap, 'no audio');
  assert.deepEqual(film('zz_kernel_paint'), plainPaint, 'no audio');
  // Narrated, audio unlocked, every file missing: the same, and nothing is reported as an error.
  fresh(true);
  assert.deepEqual(film('zz_kernel_cap'), plainCap, 'files missing');
  fresh(true);
  assert.deepEqual(film('zz_kernel_paint'), plainPaint, 'files missing');
  assert.ok(FakeAudio.all.length === 1 && voiceElement().plays >= 1, 'the files were asked for');
  assert.deepEqual(errors(), []);
  // Files that end inside their lines' time change nothing either.
  fresh(true);
  for (const id of ['n_cap', 'n_cap2', 'n_l1', 'n_l3']) files.add(id);
  const ends = (/** @type {number} */ step) => {
    if (Voice.playing && step % 20 === 19) endVoice();
  }; // each file ends well inside its line
  assert.deepEqual(film('zz_kernel_cap', ends), plainCap, 'short files');
  fresh(true);
  for (const id of ['n_cap', 'n_cap2', 'n_l1', 'n_l3']) files.add(id);
  assert.deepEqual(film('zz_kernel_paint', ends), plainPaint, 'short files');
  // And the caption's fade is as before: fully shown in the middle, fading in its last 0.25 s.
  fresh(false);
  Cutscene.play('zz_kernel_cap');
  steps(12 + 30);
  assert.equal(captionAlpha(), 1);
  steps(30 - 6);
  assert.ok(captionAlpha() > 0 && captionAlpha() < 1, 'fading near its end');
});

// ---- captions
test('a narrated caption stays fully shown until its voice ends, then fades for 0.25 s, and the next step waits for it', () => {
  fresh(false);
  const plain = film('zz_kernel_cap_plain');
  fresh(true);
  files.add('n_cap');
  files.add('n_cap2');
  Cutscene.play('zz_kernel_cap');
  steps(12);
  assert.equal(Cutscene.snapshot().step, 1);
  assert.equal(voiceElement().src, 'voice/n_cap.mp3');
  steps(60 + 60); // the caption's duration is 1 s; the voice runs on for 2 s
  let cutscene = Cutscene.snapshot();
  assert.deepEqual([cutscene.step, cutscene.caption], [1, 'First caption.'], 'held a second past its duration');
  assert.equal(captionAlpha(), 1, 'fully shown while held');
  endVoice();
  steps(1);
  assert.equal(Cutscene.snapshot().caption, 'First caption.');
  const alpha = captionAlpha();
  assert.ok(alpha > 0.8 && alpha < 1, 'the fade starts when the voice ends (' + alpha + ')');
  steps(14);
  cutscene = Cutscene.snapshot();
  assert.deepEqual(
    [cutscene.step, cutscene.caption],
    [2, 'Second caption.'],
    'and after the 0.25 s fade the next step begins',
  );
  assert.equal(voiceElement().src, 'voice/n_cap2.mp3');
  // In all: the plain timing plus 75 steps: the caption ended at 2.25 s (voice end + fade), not at 1 s.
  endVoice();
  let count = 0;
  while (Cutscene.active) {
    steps(1);
    count++;
  }
  const total = 12 + 120 + 1 + 14 + count;
  assert.ok(
    Math.abs(total - (plain.length + 75)) <= 1,
    'the scene is longer by the time held: ' + total + ' against ' + plain.length,
  );
  assert.deepEqual(errors(), []);
});

test('a narrated caption never holds past its duration + 6 s, however long its voice runs', () => {
  fresh(true);
  files.add('n_cap');
  const lines = film('zz_kernel_cap');
  const start = first(lines, /^1\|First/),
    next = first(lines, /^2\|/);
  assert.equal(start, 11, 'step 1 begins after the 0.2 s wait (12 steps; the list is counted from 0)');
  // The caption's own 1 s plus 6 s at most, then the next step (one step of rounding).
  assert.ok(Math.abs(next - start - 7 * 60) <= 1, 'held ' + (next - start) + ' steps');
  assert.equal(Voice.busy('n_cap'), false, 'the next caption replaced the long voice');
});

// ---- painting lines
test("a narrated painting line holds the next line and the painting's end while its voice plays; the pan goes on; at most 6 s", () => {
  fresh(false);
  const plain = film('zz_kernel_paint_plain');
  const quotedAt = first(plain, /A quoted line/),
    secondAt = first(plain, /zz_kernel_b/);
  fresh(true);
  files.add('n_l1');
  /** @type {number[]} */
  const pans = [];
  const draw = Panels.draw;
  Panels.draw = function (drawCtx, art, x, ...rest) {
    if (art === 'zz_kernel_a') {
      assert.ok(x !== undefined, 'the cutscene pans the painting');
      pans.push(x);
    }
    return draw.call(this, drawCtx, art, x, ...rest);
  };
  try {
    Cutscene.play('zz_kernel_paint');
    steps(quotedAt + 60); // a second after the quoted line would have come
    assert.equal(Cutscene.snapshot().caption, 'Line one.', 'the next line waits for the voice');
    assert.ok(Voice.busy('n_l1'));
    pans.length = 0;
    Cutscene.draw(ctx);
    steps(30);
    Cutscene.draw(ctx);
    assert.ok(pans.length === 2 && pans[1] > pans[0], 'the painting goes on panning while the line clock waits');
    endVoice();
    steps(1);
    assert.equal(Cutscene.snapshot().caption, '"A quoted line."', 'the voice ended: the next line comes');
    let count = 0;
    while (Cutscene.snapshot().panel === 'zz_kernel_a') {
      steps(1);
      count++;
    }
    // The rest of the painting runs on the line clock: what was left after the quoted line, unchanged.
    assert.ok(
      Math.abs(count + 1 - (secondAt - quotedAt)) <= 1,
      'the painting ends its own time after the quoted line: ' + (count + 1) + ' against ' + (secondAt - quotedAt),
    );
  } finally {
    Panels.draw = draw;
  }
  // A voice that never ends: the line clock is held 6 s at most.
  fresh(true);
  files.add('n_l1');
  const lines = film('zz_kernel_paint');
  assert.ok(
    Math.abs(first(lines, /A quoted line/) - (quotedAt + 360)) <= 1,
    'the quoted line came 6 s late, not later: ' + first(lines, /A quoted line/),
  );
  assert.ok(Math.abs(lines.length - (plain.length + 360)) <= 2, 'and the whole cutscene is 6 s longer');
  // The painting's end: the last line of the last painting holds it, at most 6 s.
  fresh(true);
  files.add('n_l3');
  const waited = film('zz_kernel_paint');
  assert.ok(
    Math.abs(waited.length - (plain.length + 360)) <= 2,
    'the end waited 6 s for the last voice: ' + waited.length + ' against ' + plain.length,
  );
  fresh(true);
  files.add('n_l3');
  const hooked = film('zz_kernel_paint', (step) => {
    if (step === plain.length + 30) endVoice();
  });
  assert.ok(
    Math.abs(hooked.length - (plain.length + 31)) <= 2,
    'the end came as soon as the voice ended: ' + hooked.length,
  );
  assert.deepEqual(errors(), []);
});

test('a tap moves on from a painting whose voice is playing, and stops the voice', () => {
  fresh(true);
  files.add('n_l1');
  Cutscene.play('zz_kernel_paint');
  steps(60);
  assert.ok(Voice.busy('n_l1') && Cutscene.snapshot().panel === 'zz_kernel_a');
  steps(1, 'skip');
  assert.equal(Cutscene.snapshot().panel, 'zz_kernel_b', 'the tap moved on');
  assert.equal(Voice.busy('n_l1'), false, 'and stopped the voice');
  assert.ok(voiceElement().paused);
});

// ---- the last spoken part
test('spokenLater: a later narrated caption, a later painting line with a voice (same painting or a later step), or a later dialogue', () => {
  /** @type {import('../../src/game/cutscene.js').CutsceneStep[]} */
  const script = [
    { do: 'wait', duration: 1 },
    { do: 'caption', text: 'A.', voice: 'n_cap' }, // 1
    { do: 'caption', text: 'B.' },
    {
      do: 'panel', // 3
      art: 'zz_kernel_a',
      duration: 2,
      lines: [
        { text: 'C.', at: 0, voice: 'n_l1' },
        { text: 'D.', at: 1 },
      ],
    },
    { do: 'say', dialogue: 'zz_none' },
    { do: 'caption', text: 'E.', voice: 'n_cap2' }, // 5
    {
      do: 'panel', // 6
      art: 'zz_kernel_b',
      duration: 3,
      lines: [
        { text: 'F.', at: 0 },
        { text: 'G.', at: 1, voice: 'n_l3' },
        { text: 'H.', at: 2 },
      ],
    },
    { do: 'wait', duration: 1 },
  ];
  assert.deepEqual(
    [
      spokenLater(script, 1, -1),
      spokenLater(script, 3, 0),
      spokenLater(script, 5, -1),
      spokenLater(script, 6, 0),
      spokenLater(script, 6, 1),
    ],
    [true, true, true, true, false],
    'only the last spoken part has nothing spoken after it; a line with no voice and a wait do not count',
  );
  assert.equal(spokenLater([{ do: 'caption', text: 'A.', voice: 'n_cap' }], 0, -1), false, 'a lone caption');
  assert.equal(spokenLater(script.slice(0, 3), 1, -1), false, 'a caption with no voice after it does not count');
  /** @type {import('../../src/game/cutscene.js').CutsceneStep} */
  const say = { do: 'say', dialogue: 'zz_none' };
  assert.deepEqual(
    [
      spokenLater([...script, say], 6, 1),
      spokenLater([...script.slice(0, 4), say], 3, 0),
      spokenLater([script[1], script[0], say], 0, -1),
    ],
    [true, true, true],
    'a dialogue after the last narrated line counts, after a painting line or a caption',
  );
});

test("the runner plays the cutscene's last spoken part with Voice.play's `last`, and every other line without it", () => {
  fresh(true);
  const play = Voice.play;
  /** @type {[string, boolean][]} */
  const played = [];
  Voice.play = (voiceId, options) => {
    played.push([voiceId, !!(options && options.last)]);
  };
  try {
    film('zz_kernel_cap');
    film('zz_kernel_paint');
    film('zz_kernel_cap_say');
  } finally {
    Voice.play = play;
  }
  assert.deepEqual(played, [
    ['n_cap', false],
    ['n_cap2', true],
    ['n_l1', false],
    ['n_l3', true],
    ['n_cap', false], // a dialogue follows it
  ]);
  assert.deepEqual(errors(), []);
});

// ---- skip, leave, pause
test('a skip, a load and a quit to the title stop the voice; the pause menu pauses it and resumes it', () => {
  fresh(true);
  files.add('n_cap');
  Cutscene.play('zz_kernel_cap');
  steps(20);
  assert.equal(Voice.playing, true);
  Cutscene.skip();
  assert.deepEqual(
    [Cutscene.active, Voice.playing, voiceElement().src],
    [null, false, ''],
    'skipped: the narrator stops',
  );

  fresh(true);
  files.add('n_l1');
  Cutscene.play('zz_kernel_paint');
  steps(30);
  assert.equal(Voice.playing, true);
  State.newGame({ name: 'Wren' });
  Play.start(); // a load from the pause menu builds the room again
  assert.deepEqual([Cutscene.active, Voice.playing], [null, false], 'a load stops it');

  fresh(true);
  files.add('n_l1');
  Cutscene.play('zz_kernel_paint');
  steps(30);
  Play.quitToTitle();
  assert.deepEqual([Cutscene.active, Voice.playing], [null, false], 'a quit to the title stops it');

  fresh(true);
  files.add('n_cap');
  Cutscene.play('zz_kernel_cap');
  steps(20);
  const element = voiceElement(),
    plays = element.plays;
  UI.open('pause');
  steps(1);
  assert.deepEqual(
    [element.paused, Voice.busy('n_cap')],
    [true, true],
    'the pause menu pauses the voice; the caption still waits for it',
  );
  steps(120);
  assert.equal(Cutscene.snapshot().caption, 'First caption.', 'nothing moves while paused');
  UI.close('pause');
  steps(1);
  assert.deepEqual([element.paused, element.plays], [false, plays + 1], 'closing the menu resumes it');
  assert.deepEqual(errors(), []);
});
