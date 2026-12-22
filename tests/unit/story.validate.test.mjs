// The story checker (tools/validate-story.mjs). Run with: node --test tests/unit/
// They load the real story data once through tools/validate-story.mjs, check it is clean,
// then break copies of it on purpose to prove each check catches what it should.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Condition } from '../../src/game/flags.js';
import {
  loadStory,
  validateStory,
  textProblems,
  skipEquality,
  automaticFlag,
  panMargin,
  PLAYED_BY_CODE,
} from '../../tools/validate-story.mjs';

/** @typedef {import('../../tools/validate-story.mjs').StoryData} StoryData */
/** @typedef {import('../../tools/validate-story.mjs').StoryLine} StoryLine */
/** @typedef {import('../../tools/validate-story.mjs').StoryChoice} StoryChoice */
/** @typedef {import('../../tools/validate-story.mjs').TalkRule} TalkRule */
/** @typedef {import('../../src/game/cutscene.js').CutsceneDefinition} CutsceneDefinition */
/** @typedef {import('../../src/game/cutscene.js').CutscenePanel} CutscenePanel */
/** @typedef {import('../../src/game/cutscene.js').CutsceneStep} CutsceneStep */
/** @typedef {import('../../src/game/cutscene.js').PanelStep} PanelStep */

const data = await loadStory();

// A deep copy that validateStory can be run on after a deliberate break.
const copy = () => structuredClone(data);
const errorsOf = (/** @type {StoryData} */ story) => validateStory(story).errors;
const hasError = (/** @type {StoryData} */ story, /** @type {RegExp} */ pattern) =>
  errorsOf(story).some((error) => pattern.test(error));

test('the real story data has no errors', () => {
  const { errors } = validateStory(data);
  assert.deepEqual(errors, []);
});

test('every id on the fixed lists has content', () => {
  const constants = data.constants;
  for (const id of constants.CUTSCENE_IDS) assert.ok(data.cutscenes[id], `cutscene ${id}`);
  for (const id of constants.TABLET_IDS) assert.ok(data.codex[id], `tablet ${id}`);
  for (const id of constants.NPC_IDS) assert.ok(data.npcTalk[id], `talk rules for ${id}`);
  for (const id of constants.QUEST_IDS) assert.ok(data.strings[`quest.${id}.title`], `quest ${id}`);
  for (const id of constants.BOUNTY_IDS) assert.ok(data.strings[`bounty.${id}.title`], `bounty ${id}`);
  assert.equal(Object.keys(data.cutscenes).length, constants.CUTSCENE_IDS.length);
  assert.ok(Array.isArray(data.voiceIds));
});

// The checker parses conditions with the game's own parser. It used to keep a grammar of its own beside it, which
// trimmed only spaces where the game trims all white space, so a term after a tab was refused by the checker, passed
// as a warning, and the flag it tested was never checked.
test('conditions: a condition the game accepts is checked term by term, as the game reads it', () => {
  const story = copy();
  story.npcTalk.maren[1].when = 'flag:boss.colossus.dead &\tflag:never_declared_anywhere';
  const { errors, warnings } = validateStory(story);
  assert.ok(
    errors.some((error) => /flag 'never_declared_anywhere' is neither declared nor/.test(error)),
    errors.join('\n'),
  );
  assert.ok(!warnings.some((warning) => /local grammar/.test(warning)), warnings.join('\n'));
});

test('conditions: one the game refuses is an error with the reason the game gives', () => {
  const story = copy();
  story.npcTalk.maren[1].when = 'kindlings>=100';
  assert.throws(() => Condition.parse('kindlings>=100'));
  assert.ok(hasError(story, /condition 'kindlings>=100' does not parse: bad condition/));
});

test('text checks: length, tokens, emphasis, markup, banned words', () => {
  assert.deepEqual(textProblems('Come home between, {name}. *Whatever* you find.'), []);
  assert.ok(textProblems('x'.repeat(141)).some((problem) => /141 characters/.test(problem)));
  // {name} counts at the longest hero name (14), so this 134-character line is too long as shown
  assert.ok(textProblems('{name}' + 'y'.repeat(128)).some((problem) => /limit 140/.test(problem)));
  assert.ok(textProblems('Hello {hero}.').some((problem) => /bad token/.test(problem)));
  assert.ok(textProblems('Hello {name.').some((problem) => /bad token/.test(problem)));
  assert.ok(textProblems('An *open emphasis.').some((problem) => /emphasis/.test(problem)));
  assert.ok(textProblems('Doubled **marks**.').some((problem) => /emphasis/.test(problem)));
  assert.ok(textProblems('A * loose * star.').some((problem) => /emphasis/.test(problem)));
  assert.ok(textProblems('<b>bold</b>').some((problem) => /markup/.test(problem)));
  assert.ok(textProblems('Line\nbreak').some((problem) => /line break/.test(problem)));
  assert.ok(textProblems('The long journey home.').some((problem) => /banned word/.test(problem)));
  assert.ok(textProblems('').length > 0);
  assert.deepEqual(textProblems('It hollows: what it touches keeps its shape.'), []);
});

test('every story line in the data fits 140 characters as shown', () => {
  for (const [id, dialogue] of Object.entries(data.dialogue)) {
    for (const line of dialogue.lines) assert.deepEqual(textProblems(line.text), [], `${id}: ${line.text}`);
  }
});

test('catches a dialogue jump to an unknown dialogue', () => {
  const story = copy();
  const last = /** @type {StoryLine} */ (story.dialogue.maren_ask.lines.at(-1));
  /** @type {StoryChoice[]} */ (last.choice)[0].to = 'maren_nowhere';
  assert.ok(hasError(story, /unknown dialogue 'maren_nowhere'/));
});

test('catches a talk rule that says an unknown dialogue, or does not end with an empty when', () => {
  const story = copy();
  story.npcTalk.fenn[0].say = 'fenn_missing';
  /** @type {TalkRule} */ (story.npcTalk.fenn.at(-1)).when = 'flag:fenn_met';
  assert.ok(hasError(story, /unknown dialogue 'fenn_missing'/));
  assert.ok(hasError(story, /last rule should have when: ''/));
});

test('catches a missing NPC, cutscene or tablet', () => {
  const story = copy();
  delete story.npcTalk.tindra;
  delete story.cutscenes.cs_ending;
  delete story.codex.tab_gd_3;
  assert.ok(hasError(story, /no talk rules for 'tindra'/));
  assert.ok(hasError(story, /no cutscene for 'cs_ending'/));
  assert.ok(hasError(story, /no entry for tablet 'tab_gd_3'/));
});

test('catches undeclared flags, bad conditions and unknown automatic flags', () => {
  const story = copy();
  story.dialogue.fenn_root.lines[0].set = ['fenn_typo'];
  story.npcTalk.maren[1].when = 'flag:boss.colossus.dead & flag:';
  story.npcTalk.brannoch[1].when = 'flag:boss.dragon.dead';
  assert.ok(hasError(story, /sets flag 'fenn_typo', which is not declared/));
  assert.ok(hasError(story, /does not parse/));
  assert.ok(hasError(story, /flag 'boss\.dragon\.dead' is neither declared nor/));
});

test('automatic flags are recognized', () => {
  for (const flag of [
    'visited.tw_01',
    'cs.cs_intro',
    'talk.maren',
    'has.prism',
    'kindling.root',
    'kindlings.3',
    'boss.colossus.seen',
    'ring.tier2',
    'gear.upgraded',
    'moths.6',
    'gd_03.solved',
    'cf_02.chest.4.5',
    'hg_01.hollow_door',
  ]) {
    assert.equal(automaticFlag(flag), 'yes', flag);
  }
  for (const flag of ['visited.nowhere', 'cs.cs_nope', 'talk.bob', 'moths.4', 'boss.dragon.dead', 'met_maren']) {
    assert.equal(automaticFlag(flag), 'no', flag);
  }
});

test('catches a cutscene `say` whose dialogue has a choice', () => {
  const story = copy();
  /** @type {StoryLine} */ (story.dialogue.hollow_maren.lines.at(-1)).choice = [
    { text: 'Yes.', to: null, set: ['maren_end'] },
    { text: 'No.', to: null },
  ];
  const errors = errorsOf(story);
  assert.ok(
    errors.some((error) => /cs_hollow_open.*has a choice/.test(error)),
    errors.join('\n'),
  );
  assert.ok(
    errors.some((error) => /cs_hollow_open.*skip rule/.test(error)),
    errors.join('\n'),
  );
});

test('skip rule: an actor moved to a moving target, or never spawned, is caught', () => {
  const story = copy();
  /** @type {CutsceneStep[]} */ (story.cutscenes.cs_arrival.steps).splice(
    1,
    0,
    { do: 'actor', id: 'moth', action: 'spawn', sprite: 'pickup:moth', at: [3, 3], keep: true },
    { do: 'actor', id: 'moth', action: 'move', to: 'hero', duration: 1 },
    { do: 'actor', id: 'ghost', action: 'move', to: [1, 1], duration: 1 },
  );
  const errors = errorsOf(story);
  assert.ok(
    errors.some((error) => /skip rule/.test(error)),
    errors.join('\n'),
  );
  assert.ok(
    errors.some((error) => /actor 'ghost' is not on stage/.test(error)),
    errors.join('\n'),
  );
});

test('skip rule: every real cutscene ends the same whether watched or skipped at any step', () => {
  for (const [id, cutscene] of Object.entries(data.cutscenes)) assert.deepEqual(skipEquality(cutscene, data), [], id);
});

test('catches unknown sounds, effects, panels, tracks and steps in cutscenes', () => {
  const story = copy();
  const steps = /** @type {CutsceneStep[]} */ (story.cutscenes.cs_relic_kindle.steps);
  steps.push({ do: 'sfx', id: 'kaboom' }, { do: 'fx', id: 'sparkles', at: 'hero' });
  // A step of a kind no script may hold, which the step type leaves out: it goes in as a value of no known type.
  /** @type {unknown[]} */ (steps).push({ do: 'dance' });
  steps.push({ do: 'camera', to: 'somewhere', duration: 1 });
  /** @type {CutscenePanel[]} */ (story.cutscenes.cs_intro.panels)[0].art = 'my_painting';
  story.cutscenes.cs_intro.music = 'disco';
  const errors = errorsOf(story);
  for (const pattern of [
    /sound 'kaboom'/,
    /effect 'sparkles'/,
    /unknown step 'dance'/,
    /target/,
    /art 'my_painting'/,
    /music 'disco'/,
  ]) {
    assert.ok(
      errors.some((error) => pattern.test(error)),
      `${pattern}\n${errors.join('\n')}`,
    );
  }
});

// Each part of a cutscene has a list of its fields, so a key under a name the format no longer has (left behind by a
// rename, or written to an older format) is an error, not a field the runner quietly passes over.
test('catches a leftover old key on a painting, a painting line or a step', () => {
  const paintings = (/** @type {StoryData} */ story) =>
    /** @type {Required<CutscenePanel>[]} */ (story.cutscenes.cs_intro.panels);
  const steps = (/** @type {StoryData} */ story) =>
    /** @type {CutsceneStep[]} */ (story.cutscenes.cs_hollow_open.steps);
  const paintingStep = (/** @type {StoryData} */ story) => /** @type {Required<PanelStep>} */ (steps(story)[6]);
  /** @type {[(story: StoryData) => object, string, string, RegExp][]} the record, its key, the old name, the error */
  const cases = [
    [(story) => paintings(story)[0], 'duration', 'dur', /cutscene 'cs_intro': panel 0: unknown field 'dur'/],
    [(story) => paintings(story)[0].lines[0], 'text', 't', /cutscene 'cs_intro': panel 0 line 0: unknown field 't'/],
    [(story) => paintings(story)[1].lines[1], 'voice', 'v', /cutscene 'cs_intro': panel 1 line 1: unknown field 'v'/],
    [(story) => paintingStep(story).lines[0], 'voice', 'v', /'cs_hollow_open': step 6 line 0: unknown field 'v'/],
    [paintingStep, 'duration', 'dur', /'cs_hollow_open': step 6 \(panel\): unknown field 'dur'/],
    [(story) => steps(story)[2], 'dialogue', 'dlg', /'cs_hollow_open': step 2 \(say\): unknown field 'dlg'/],
    [(story) => steps(story)[9], 'amount', 'amt', /'cs_hollow_open': step 9 \(shake\): unknown field 'amt'/],
    [
      (story) => /** @type {CutsceneStep[]} */ (story.cutscenes.cs_relic_kindle.steps)[5],
      'subtitle',
      'sub',
      /'cs_relic_kindle': step 5 \(title\): unknown field 'sub'/,
    ],
  ];
  for (const [recordOf, key, old, pattern] of cases) {
    const story = copy();
    const record = /** @type {Record<string, unknown>} */ (recordOf(story));
    assert.ok(key in record, `${pattern}: the record has ${key}`);
    record[old] = record[key];
    delete record[key];
    const errors = errorsOf(story);
    assert.ok(
      errors.some((error) => pattern.test(error)),
      `${pattern}\n${errors.join('\n')}`,
    );
  }
});

test('catches a codex body over 600 characters and a strings key outside the story prefixes', () => {
  const story = copy();
  story.codex.tab_tw_1.body = 'a '.repeat(301);
  story.strings['ui.pause.resume'] = 'Resume';
  story.stringFiles['ui.pause.resume'] = 'src/story/strings/story.js';
  assert.ok(hasError(story, /tab_tw_1' body: 602 characters/));
  assert.ok(hasError(story, /prefix 'ui\.' is not owned by the story content/));
});

// A cx_ entry is written into the journal when its unlock condition turns true (src/game/progress.js,
// unlockStoryCodex). Before that was built nothing read the field, so the codex could never be completed; the checker
// now refuses an unlock that could never come true, so that cannot come back unseen.
test('codex: a cx_ entry needs an unlock the game can read, naming only flags the game sets', () => {
  const entries = Object.keys(data.codex).filter((id) => id.startsWith('cx_'));
  assert.ok(entries.length > 0, 'the real codex has cx_ entries');
  for (const id of entries) assert.ok(Condition.parse(data.codex[id].unlock).length > 0, id + ' has an unlock');
  /**
   * The errors the checker gives about the entry on Fenn, with its unlock set to `unlock`.
   * @param {string | undefined} unlock the condition; undefined: none
   * @param {(story: StoryData) => void} [change] another change to the copy first
   * @returns {string[]} the errors that name cx_fenn
   */
  const fennErrors = (unlock, change) => {
    const story = copy();
    if (change) change(story);
    if (unlock === undefined) delete story.codex.cx_fenn.unlock;
    else story.codex.cx_fenn.unlock = unlock;
    return errorsOf(story).filter((error) => error.includes("codex 'cx_fenn'"));
  };
  assert.deepEqual(fennErrors('flag:fenn_met'), [], 'the real unlock passes');
  assert.deepEqual(
    fennErrors('flag:fenn_met & relic:kindle'),
    [],
    'a term of another kind is read as the game reads it',
  );
  /** @type {[string | undefined, RegExp, ((story: StoryData) => void)?][]} */
  const cases = [
    [undefined, /cx_ entries need an unlock condition/],
    ['', /cx_ entries need an unlock condition/],
    ['flag:fenn met', /condition 'flag:fenn met' does not parse/],
    ['fenn_met', /does not parse: .*unknown term/],
    ['flag:fenn_meet', /flag 'fenn_meet' is neither declared nor a kernel automatic flag/],
    ['flag:boss.dragon.dead', /flag 'boss\.dragon\.dead' is neither declared nor/],
    ['!flag:fenn_met', /tests '!flag:fenn_met', which holds before anything happens/],
    ['flag:visited.tw_99', /unlock names flag 'visited\.tw_99', of a room that does not exist/],
    [
      'flag:fenn_waved',
      /unlock names flag 'fenn_waved', which nothing in the story data sets/,
      (story) => story.flags.push({ flag: 'fenn_waved', file: 'src/story/flags.js' }),
    ],
  ];
  for (const [unlock, pattern, change] of cases) {
    const found = fennErrors(unlock, change);
    assert.ok(
      found.some((error) => pattern.test(error)),
      String(unlock) + ': ' + pattern + '\n' + found.join('\n'),
    );
  }
});

// --- The NPCs change as the story advances -------------------------------------------

/**
 * A small model of the story state the NPC talk rules read.
 * @typedef {{ flags: Set<string>, kindlings: number }} TalkState
 */
/**
 * Tells whether a condition holds in the model state.
 * @param {string} condition the condition
 * @param {TalkState} talkState the state
 * @returns {boolean} true when every term holds
 */
function holds(condition, talkState) {
  return Condition.parse(condition).every((term) => {
    if (term.kind === 'flag') return talkState.flags.has(term.name) !== term.not;
    if (term.kind === 'kindlings') return talkState.kindlings >= term.amount;
    if (term.kind === 'relic') return talkState.flags.has('has.' + term.id);
    return false;
  });
}
/**
 * The dialogue an NPC's first matching talk rule says.
 * @param {string} npc the NPC id
 * @param {TalkState} talkState the state
 * @returns {string | undefined} the dialogue id; undefined when no rule matches
 */
function pick(npc, talkState) {
  const rule = data.npcTalk[npc].find((candidate) => holds(candidate.when, talkState));
  return rule && rule.say;
}
/**
 * Talks to an NPC once: applies the chosen dialogue's line flags.
 * @param {string} npc the NPC id
 * @param {TalkState} talkState the state, changed in place
 * @returns {string | undefined} the dialogue id said
 */
function talk(npc, talkState) {
  // talk once: apply the chosen dialogue's line flags
  const id = pick(npc, talkState);
  for (const line of data.dialogue[/** @type {string} */ (id)].lines) {
    for (const flag of line.set || []) talkState.flags.add(flag);
  }
  return id;
}

test('every NPC has something new to say at each stage of the story', () => {
  const talkState = { flags: new Set(['met_maren', 'cs.cs_intro', 'cs.cs_arrival']), kindlings: 0 };
  const stages = [
    () => {},
    () => {
      talkState.flags.add('boss.briarmother.dead');
      talkState.kindlings = 1;
    },
    () => {
      talkState.flags.add('boss.glasswarden.dead');
      talkState.kindlings = 2;
    },
    () => {
      talkState.flags.add('boss.bellowsking.dead');
      talkState.kindlings = 3;
    },
    () => {
      talkState.flags.add('hollow_open');
    },
    () => {
      talkState.flags.add('boss.colossus.dead');
    },
  ];
  /** @type {Record<string, string[]>} */
  const seen = { maren: [], brannoch: [], tindra: [], fenn: [] };
  for (const advance of stages) {
    advance();
    for (const npc of Object.keys(seen)) {
      const first = talk(npc, talkState);
      const again = talk(npc, talkState);
      assert.ok(first && again, `${npc} has a line`);
      seen[npc].push(first);
    }
  }
  for (const npc of Object.keys(seen)) {
    const distinct = new Set(seen[npc]).size;
    assert.ok(distinct >= 4, `${npc} only has ${distinct} different talks across 6 stages: ${seen[npc].join(', ')}`);
  }
});

test('the moth talks set the flags the q_moths steps wait for, and catch up in one talk', () => {
  const talkState = { flags: new Set(['tindra_met', 'moths.3', 'moths.6', 'moths.9']), kindlings: 0 };
  assert.equal(talk('tindra', talkState), 'tindra_nine');
  for (const flag of ['tindra_three', 'tindra_six', 'tindra_nine']) assert.ok(talkState.flags.has(flag), flag);
  assert.equal(pick('tindra', talkState), 'tindra_idle');
});

test('the credits name the team as AI assistants and name no tool', () => {
  const credits = Object.keys(data.strings)
    .filter((key) => key.startsWith('credits.'))
    .sort()
    .map((key) => data.strings[key]);
  assert.ok(credits.some((line) => /AI assistants/.test(line)));
  assert.ok(credits.every((line) => !/employee/i.test(line)));
  const panelLines = /** @type {Required<CutscenePanel>[]} */ (data.cutscenes.cs_credits.panels)[0].lines.map(
    (line) => line.text,
  );
  assert.deepEqual(panelLines, credits);
});

// --- tokens in text: what a strings table and inline story text may use

test('tokens: a strings table may use any {word}; inline story text only {name} and {class}', () => {
  assert.deepEqual(textProblems('Costs {cost} Glim. Sells for {n}.', { anyToken: true }), []);
  assert.deepEqual(textProblems('Well met, {name} the {class}.', { anyToken: true }), []);
  assert.ok(
    textProblems('Costs {cost} Glim.').some((problem) => /bad token \{cost\}/.test(problem)),
    'inline text stays strict',
  );
  for (const bad of ['Open {brace.', 'Stray } here.', 'Empty {} token.', 'Two {a b} words.', 'Digit {1st}.']) {
    assert.ok(
      textProblems(bad, { anyToken: true }).some((problem) => /bad token/.test(problem)),
      bad,
    );
  }
  // through the whole check: a table string with a caller's token is clean, a dialogue line with one is not
  const story = copy();
  story.strings['ui.zz_test.price'] = 'Costs {cost} Glim.';
  story.stringFiles['ui.zz_test.price'] = 'src/story/strings/ui.js';
  const result = validateStory(story);
  assert.ok(
    ![...result.errors, ...result.warnings].some((message) => /zz_test/.test(message)),
    [...result.errors, ...result.warnings].filter((message) => /zz_test/.test(message)).join('\n'),
  );
  const edited = copy();
  const first = Object.values(edited.dialogue)[0];
  first.lines[0].text = 'It costs {cost}.';
  assert.ok(errorsOf(edited).some((error) => /bad token \{cost\}/.test(error)));
});

test('cutscenes the code plays: cs_arrival in the start room, cs_credits after cs_ending', () => {
  assert.deepEqual(Object.keys(PLAYED_BY_CODE).sort(), ['cs_arrival', 'cs_credits']);
  const { warnings } = validateStory(data);
  assert.ok(
    !warnings.some((warning) => /no room plays it yet/.test(warning) && /cs_arrival|cs_credits/.test(warning)),
    warnings.join('\n'),
  );
  // its obj: targets are still checked against the start room
  const start = (data.rooms || []).find((room) => room && room.id === (data.constants.START_ROOM || 'hg_01'));
  if (start) {
    const story = copy();
    const arrival = /** @type {Required<CutsceneDefinition>} */ (story.cutscenes.cs_arrival);
    const cameraStep =
      arrival.steps.find((step) => 'to' in step && typeof step.to === 'string' && step.to.startsWith('obj:')) ||
      arrival.steps.find((step) => 'at' in step && typeof step.at === 'string' && step.at.startsWith('obj:'));
    assert.ok(cameraStep, 'cs_arrival points at an object');
    if ('to' in cameraStep && typeof cameraStep.to === 'string' && cameraStep.to.startsWith('obj:')) {
      cameraStep.to = 'obj:zz_nobody';
    } else if ('at' in cameraStep) cameraStep.at = 'obj:zz_nobody';
    assert.ok(
      errorsOf(story).some((error) => /cs_arrival.*has no object with id 'zz_nobody'/.test(error)),
      errorsOf(story).join('\n'),
    );
  }
  // any other cutscene with an obj: target is still reported: an error where a room plays it, a warning where none does
  const edited = copy();
  const other = Object.keys(edited.cutscenes).find(
    (id) => !PLAYED_BY_CODE[id] && Array.isArray(edited.cutscenes[id].steps) && edited.cutscenes[id].steps.length,
  );
  assert.ok(other, 'a cutscene with steps that no code plays');
  /** @type {CutsceneStep[]} */ (edited.cutscenes[other].steps).push({
    do: 'camera',
    to: 'obj:zz_nobody',
    duration: 1,
  });
  const report = validateStory(edited);
  assert.ok(
    [...report.errors, ...report.warnings].some((message) => message.includes(other) && /zz_nobody/.test(message)),
    other,
  );
});

test("pans: the runner's rule, a center between 0.4/zoom and 1 - 0.4/zoom", () => {
  assert.equal(panMargin([0.5, 0.5, 1]), '');
  assert.equal(panMargin([0.4, 0.6, 1]), '');
  assert.equal(panMargin([0.2, 0.8, 2]), '');
  assert.equal(panMargin([0.5, 0.5, 0.8]), '');
  assert.match(panMargin([0.39, 0.5, 1]), /x 0\.39 is outside 0\.4\.\.0\.6 at zoom 1/);
  assert.match(panMargin([0.5, 0.62, 1.05]), /y 0\.62 is outside 0\.381\.\.0\.619/);
  assert.match(panMargin([0.45, 0.5, 0.8]), /x 0\.45/);
  assert.match(panMargin([0.1, 0.9, 2]), /x 0\.1 and y 0\.9/);
  // the same numbers as the runner: view of 960 x 540 on a 1200 x 675 painting
  for (const zoom of [0.8, 1, 1.05, 1.5, 2]) {
    const margin = Math.max(0, (1200 * zoom - 960) / (2 * 120 * zoom)) / 10;
    assert.equal(panMargin([0.5 + margin, 0.5 - margin, zoom]), '', 'edge at zoom ' + zoom);
    assert.notEqual(panMargin([0.5 + margin + 0.01, 0.5, zoom]), '', 'past the edge at zoom ' + zoom);
  }
  const story = copy();
  /** @type {CutscenePanel[]} */ (story.cutscenes.cs_intro.panels)[0].pan = { from: [0.5, 0.5, 1], to: [0.9, 0.5, 1] };
  const result = validateStory(story);
  assert.ok(
    result.warnings.some((warning) => /cs_intro.*panel 0: pan\.to x 0\.9 is outside/.test(warning)),
    result.warnings.join('\n'),
  );
});

// The checker's sound list is the table of ARCHITECTURE 3.10, not a hand copy that
// falls behind, so a scene may call a sound the audio content has added (the four boss voices), and a sound that is
// in no table is still refused.
test('a scene may call any sound of the 3.10 table, and no other', async () => {
  const { SFX_IDS, documentSfxIds } = await import('../../tools/validate-story.mjs');
  const document = documentSfxIds();
  assert.ok(document.length >= 191, 'the table was read: ' + document.length + ' ids');
  for (const id of document) assert.ok(SFX_IDS.has(id), id);
  assert.deepEqual(documentSfxIds('/nonexistent/ARCHITECTURE.md'), [], 'no document: the hand list stands');
  for (const id of ['bm_voice', 'gw_voice', 'bk_voice', 'co_voice']) {
    const story = copy();
    /** @type {CutsceneStep[]} */ (story.cutscenes.cs_relic_kindle.steps).push({ do: 'sfx', id });
    assert.ok(!hasError(story, /is not in the sound table/), id + ' is accepted');
  }
  const story = copy();
  /** @type {CutsceneStep[]} */ (story.cutscenes.cs_relic_kindle.steps).push({ do: 'sfx', id: 'zz_no_such_sound' });
  assert.ok(hasError(story, /sound 'zz_no_such_sound' is not in the sound table/));
});
