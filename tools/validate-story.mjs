#!/usr/bin/env node
// The gate's `story` stage: the story data against the rules of the architecture.
//
// Checks the story data against docs/ARCHITECTURE.md (3.14, 3.20, 3.21, 4.2 to 4.6):
//   - every id on the fixed lists has content (cutscenes, tablets, NPC talk, quest and
//     bounty text, names)
//   - no line over 140 characters (with {name} and {class} at their longest), codex bodies
//     at most 600
//   - tokens ({name}, {class}) and *emphasis* well formed, no markup
//   - conditions parse; every flag tested or set is declared or automatic
//   - every cx_ codex entry has an unlock condition that can come true: no negated term, and
//     no flag that nothing sets or that names a missing room
//   - every dialogue jump, talk rule and cutscene `say` resolves
//   - no cutscene leaves the game in a different state when skipped
//
// How it loads data: story modules import `../../core/registry.js`. A module loader hook
// (tools/lib/story-hooks.mjs) redirects that import (from src/story/ and src/world/data/ only)
// to a capture module, so this tool reads exactly what each file registers.
// Fixed lists come from src/core/const.js. Conditions are parsed with the kernel's own
// Condition.parse from src/game/flags.js, so the checker accepts exactly what the game accepts.
//
// Usage: node tools/validate-story.mjs [--quiet]
// Exit 0 when there are no errors (warnings allowed), 1 otherwise.

import nodeModule from 'node:module';
import { readdirSync, existsSync, statSync, readFileSync } from 'node:fs';
import { join, resolve, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readCommandLine } from './lib/cli.mjs';
import { ROOT } from './lib/util.mjs';
import { constLists } from './lib/solver/ids.mjs';
import * as storyHooks from './lib/story-hooks.mjs';
import './lib/test-globals.mjs'; // DEBUG and BUILD, which the game's modules read; before the first of them
import { Condition } from '../src/game/flags.js';

// ---------------------------------------------------------------------------------------
// Fixed lists (ARCHITECTURE 0, 3.8, 3.10, 3.19).

/**
 * The fixed lists the checker reads, with each id as a plain string: the checker tests ids it reads from the story
 * data against them.
 * @typedef {{ START_ROOM: string, REGIONS: Readonly<Record<string, { code: string }>>,
 *   CLASS_IDS: ReadonlyArray<string>, RELIC_IDS: ReadonlyArray<string>, KINDLING_IDS: ReadonlyArray<string>,
 *   RESOURCE_IDS: ReadonlyArray<string>, GEAR_SLOTS: ReadonlyArray<string>, BOSS_KINDS: ReadonlyArray<string>,
 *   NPC_IDS: ReadonlyArray<string>, TRACK_IDS: ReadonlyArray<string>, PANEL_IDS: ReadonlyArray<string>,
 *   CUTSCENE_IDS: ReadonlyArray<string>, QUEST_IDS: ReadonlyArray<string>, BOUNTY_IDS: ReadonlyArray<string>,
 *   TABLET_IDS: ReadonlyArray<string>, MOTH_IDS: ReadonlyArray<string> }} StoryLists
 */
/** @type {StoryLists} */
const LISTS = constLists([
  'START_ROOM',
  'REGIONS',
  'CLASS_IDS',
  'RELIC_IDS',
  'KINDLING_IDS',
  'RESOURCE_IDS',
  'GEAR_SLOTS',
  'BOSS_KINDS',
  'NPC_IDS',
  'TRACK_IDS',
  'PANEL_IDS',
  'CUTSCENE_IDS',
  'QUEST_IDS',
  'BOUNTY_IDS',
  'TABLET_IDS',
  'MOTH_IDS',
]);

// Not in const.js: the standard effect presets (3.8) and sound ids (3.10).
const FX_IDS = new Set(
  (
    'hit_spark hit_crit hit_block muzzle shot_trail_ember shot_trail_arrow ' +
    'shot_trail_shard wall_puff dust_step dust_land dash_trail blink_out blink_in hurt death_dissolve ' +
    'elite_aura heal levelup pickup_glim pickup_res pickup_health pot_break node_break chest_open ' +
    'flame flame_burst kindle_ignite bramble_burn smoke frost_puff ice_slide splash_water splash_lava ' +
    'block_dust plate_click rune_glow beam_hit mirror_glint switch_spark gate_dust waystone_rise ' +
    'moth_flutter spawn_in tele_flash nova shield_block reflect boss_charge boss_slam boss_death ' +
    'gloam_wisp ember_trail'
  ).split(/\s+/),
);

/**
 * The sound-effect ids a scene may call: the hand list below, then every id of the ARCHITECTURE 3.10 sound table
 * (added at load, see documentSfxIds).
 * @type {Set<string>}
 */
export const SFX_IDS = new Set(
  (
    'ui_move ui_select ui_back ui_open ui_close ui_tab ui_error ui_slider ui_type ui_save ui_toast ' +
    'ui_quest_new ui_quest_done ui_levelup ui_talent ui_upgrade ui_hint text_blip ' +
    'step_soft step_hard step_ice shot_ember shot_ember_blaze shot_arrow shot_shard skill_nova ' +
    'skill_volley skill_bulwark_up skill_bulwark_reflect skill_bulwark_burst skill_fail dash blink ' +
    'hero_hurt hero_death hero_respawn heal second_wind ' +
    'hit_soft hit_hard hit_crit hit_armor hit_wall enemy_death elite_death burn_tick reflect tele_warn spawn_in ' +
    'thornling_hop spitter_spit boar_snort boar_charge boar_crash wisp_burst bat_screech shardback_lunge ' +
    'frost_cast frost_land imp_lob cinder_land hound_howl hound_leap golem_step golem_slam knight_lunge ' +
    'knight_block shade_blink shade_cast ' +
    'pickup_glim pickup_res pickup_health pickup_key pickup_core pickup_moth pickup_heart relic_get kindling_get ' +
    'block_push block_slide block_stop block_sink block_fall plate_down plate_up switch_on switch_off ' +
    'timer_tick timer_end brazier_light brazier_out brazier_wrong bramble_burn mirror_turn beam_on beam_off ' +
    'receptor_on receptor_off rune_on rune_off gate_open gate_close door_open door_locked key_use ' +
    'puzzle_solved puzzle_reset chest_open pot_break node_break tablet_read sign_read waystone hazard_warn ' +
    'spikes_up jet_fire ice_slide splash lava_hiss ' +
    'boss_roar boss_slam boss_charge boss_hit boss_stagger boss_phase boss_death bm_whip bm_seed bm_roots ' +
    'bm_open gw_shatter gw_reform gw_beam gw_ice bk_breath bk_hammer bk_mortar bk_vent co_hand_slam co_sweep ' +
    'co_grab co_eye_beam co_rubble co_veil_drop co_tear_free co_floor_break co_fire_ring ' +
    'cs_whoosh cs_title cs_stinger_dark cs_stinger_light page_turn ring_wave ring_clear ring_fail'
  ).split(/\s+/),
);
// A row of the sound table: `| Group | \`id id ...\` |`. Spaces around the cells may vary (a Markdown formatter
// pads table cells to line them up), so the pattern allows any run of them.
const SFX_ROW = /^\|\s*([A-Za-z]+)\s*\|\s*`([a-z0-9_ ]+)`\s*\|\s*$/;

/**
 * Reads the sound-effect ids from the sound table of ARCHITECTURE 3.10, the one list of sound ids
 * (tests/unit/kernel.audio-ids.mjs reads it the same way). A sound added to that table is then known here at once
 * and a scene may call it; the hand list above is the floor when the document cannot be read.
 * @param {string} [file] the document to read; docs/ARCHITECTURE.md by default
 * @returns {string[]} the ids in table order; empty when the file or the table is not there
 */
export function documentSfxIds(file = join(ROOT, 'docs/ARCHITECTURE.md')) {
  /** @type {string[]} */
  const ids = [];
  if (!existsSync(file)) return ids;
  const text = readFileSync(file, 'utf8');
  const listStart = text.indexOf('Sound-effect ids.'),
    listEnd = text.indexOf('A stream that needs a sound not listed');
  if (listStart < 0 || listEnd < listStart) return ids;
  for (const line of text.slice(listStart, listEnd).split('\n')) {
    const match = line.match(SFX_ROW);
    if (match) for (const id of match[2].split(' ')) if (id) ids.push(id);
  }
  return ids;
}
for (const id of documentSfxIds()) SFX_IDS.add(id);

const EASES = new Set(['inOut', 'in', 'out', 'outBack', 'outElastic']);
const DIALOGUE_SPECIAL_TO = new Set(['@smith', '@board', '@ring']);
const CODEX_EXTRA_GROUPS = ['world', 'people', 'foes'];

// Prefixes the story content owns in the keyed string table (ARCHITECTURE 3.20).
const STRING_PREFIXES = [
  'item',
  'gear',
  'res',
  'relic',
  'kindling',
  'region',
  'name',
  'quest',
  'bounty',
  'codex',
  'credits',
];

// Step counts proposed in docs/STORY.md 12, used only while src/world/data/quests.js is absent.
/** @type {Record<string, number>} */
const PROPOSED_STEPS = {
  q_dark_lantern: 2,
  q_root: 3,
  q_glass: 3,
  q_cinder: 3,
  q_hollow: 3,
  q_first_temper: 1,
  q_moths: 3,
  q_ring: 3,
};

// Style (docs/STORY.md 2). Errors for words the style rules forbid; warnings for stock filler.
const BANNED_WORDS = [/\bjourney/i, /\bemployee/i];
const FILLER_WORDS = [/\bdestiny\b/i, /\bprophecy\b/i, /\bchosen one\b/i, /\bancient evil\b/i, /\brealm\b/i];

const MAX_LINE = 140;
const MAX_CODEX_BODY = 600;
const LONGEST_NAME = 'W'.repeat(14); // hero names are at most 14 characters
const LONGEST_CLASS = 'Stonewarden'; // longest class display name
const READ_CHARACTERS_PER_SECOND = 16; // comfortable reading speed, characters per second

// ---------------------------------------------------------------------------------------
// Loading

/**
 * Lists the .js files in a folder and its subfolders, in sorted order.
 * @param {string} dir the folder
 * @param {{ skipPrivate?: boolean }} [opts] skipPrivate: leave out files whose name starts with _ (true by default)
 * @returns {string[]} the file paths
 */
function listJs(dir, { skipPrivate = true } = {}) {
  if (!existsSync(dir)) return [];
  /** @type {string[]} */
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const entryPath = join(dir, name);
    if (statSync(entryPath).isDirectory()) out.push(...listJs(entryPath, { skipPrivate }));
    else if (name.endsWith('.js') && !(skipPrivate && name.startsWith('_'))) out.push(entryPath);
  }
  return out;
}

const relativePath = (/** @type {string} */ filePath) => relative(ROOT, filePath).split(sep).join('/');

/**
 * One story dialogue (ARCHITECTURE 4.2) as a story file registers it.
 * @typedef {{ speaker: string, lines: StoryLine[] }} StoryDialogue
 */
/**
 * One line of a dialogue: text, speaker, flags it sets, the choice on the last line, voice id.
 * @typedef {{ text?: string, speaker?: string, set?: string[], choice?: StoryChoice[], voice?: string }} StoryLine
 */
/**
 * One option of a dialogue choice: text, the dialogue it jumps to (or null, '@smith', '@board', '@ring'), flags it
 * sets.
 * @typedef {{ text?: string, to: string | null, set?: string[] }} StoryChoice
 */
/**
 * One NPC talk rule: the condition, and the dialogue it says.
 * @typedef {{ when: string, say: string }} TalkRule
 */
/**
 * One codex entry: its group, unlock condition, title and body.
 * @typedef {{ group: string, unlock?: string, title?: string, body?: string }} CodexEntry
 */
/**
 * One quest as src/world/data/quests.js registers it: its start condition and steps.
 * @typedef {{ start?: string, steps?: { done?: string }[] }} StoryQuest
 */
/**
 * One call a story or world data file made to the capture module.
 * @typedef {{ kind: string, args: unknown[], file: string }} CaptureCall
 */
/**
 * The capture hooks' globals: whether the loader hook is registered, and the calls captured so far.
 * @typedef {{ __lfStoryHooks?: boolean, __lfStoryCapture?: { calls: CaptureCall[], current: string | null } }}
 *   CaptureGlobals
 */

/**
 * What loadStory collects: each registration by id (dialogue, npcTalk, cutscenes, codex, strings, quests) with the
 * file of each, the flag and voice id lists, the duplicate ids and load errors, the room definitions, the fixed lists
 * from const.js, and notes for the report.
 * @typedef {ReturnType<typeof collect> & { rooms: import('../src/world/puzzle-core.js').RoomDefinition[],
 *   constants: StoryLists, notes: string[] }} StoryData
 */
/** @type {StoryData | null} */
let cached = null;

/**
 * Puts the capture hooks of tools/lib/story-hooks.mjs in place: through module.registerHooks, Node's synchronous hooks,
 * where this Node has them (22.15.0 and newer); else through module.register, which older Node 22 releases need and
 * which Node 26 deprecates (DEP0205, https://nodejs.org/api/deprecations.html#dep0205-moduleregister).
 */
function registerStoryHooks() {
  // Both are still marked experimental for Node 22, which has no stable module hook; the checker needs one.
  // eslint-disable-next-line n/no-unsupported-features/node-builtins -- no stable hook in Node 22, the reason is above
  const { registerHooks, register } = nodeModule;
  if (typeof registerHooks === 'function') registerHooks({ resolve: storyHooks.resolve, load: storyHooks.load });
  else register('./lib/story-hooks.mjs', import.meta.url);
}

/**
 * Imports every story and world data file with the capture hooks in place and collects what each one registers.
 * The result is cached for the process: ES modules are cached, so a second import would register nothing.
 * validateStory() never mutates it.
 * @returns {Promise<StoryData>} the collected data (dialogue, cutscenes, codex, strings, flags, quests, rooms, the
 *   fixed lists from const.js, and the load errors and duplicate ids found on the way)
 */
export async function loadStory() {
  if (cached) return cached;
  if (!(/** @type {CaptureGlobals} */ (globalThis).__lfStoryHooks)) {
    registerStoryHooks();
    /** @type {CaptureGlobals} */ (globalThis).__lfStoryHooks = true;
  }
  const notes = ["Fixed lists read from src/core/const.js; conditions parsed with the kernel's Condition.parse."];
  /** @type {{ calls: CaptureCall[], current: string | null }} */
  const cap = { calls: [], current: null };
  /** @type {CaptureGlobals} */ (globalThis).__lfStoryCapture = cap;
  /** @type {string[]} */
  const loadErrors = [];
  const files = [...listJs(join(ROOT, 'src/story')), ...listJs(join(ROOT, 'src/world/data'))];
  for (const file of files) {
    cap.current = relativePath(file);
    try {
      await import(pathToFileURL(file).href);
    } catch (error) {
      loadErrors.push(`${relativePath(file)}: failed to load: ${/** @type {Error} */ (error).message}`);
    }
  }
  /** @type {import('../src/world/puzzle-core.js').RoomDefinition[]} */
  const rooms = [];
  for (const file of listJs(join(ROOT, 'src/world/rooms'))) {
    try {
      const module = await import(pathToFileURL(file).href);
      if (module.default && typeof module.default === 'object') rooms.push(module.default);
    } catch (error) {
      loadErrors.push(`${relativePath(file)}: room failed to load: ${/** @type {Error} */ (error).message}`);
    }
  }
  cached = { ...collect(cap.calls, loadErrors), rooms, constants: LISTS, notes };
  return cached;
}

/**
 * Sorts the captured calls into the story data, by kind and id.
 * @param {CaptureCall[]} calls the calls the story and world data files made
 * @param {string[]} loadErrors the load errors so far; the strings language check adds to them
 * @returns {{ dialogue: Record<string, StoryDialogue>, npcTalk: Record<string, TalkRule[]>,
 *   cutscenes: Record<string, import('../src/game/cutscene.js').CutsceneDefinition>, codex: Record<string, CodexEntry>,
 *   strings: Record<string, string>, stringFiles: Record<string, string>, flags: { flag: unknown, file: string }[],
 *   levelFlags: { flag: unknown, file: string }[], voiceIds: unknown[], quests: Record<string, StoryQuest>,
 *   duplicates: string[], loadErrors: string[], files: Record<string, string> }} the data, by kind
 */
function collect(calls, loadErrors) {
  const data = {
    /** @type {Record<string, StoryDialogue>} */
    dialogue: {},
    /** @type {Record<string, TalkRule[]>} */
    npcTalk: {},
    /** @type {Record<string, import('../src/game/cutscene.js').CutsceneDefinition>} */
    cutscenes: {},
    /** @type {Record<string, CodexEntry>} */
    codex: {},
    /** @type {Record<string, string>} */
    strings: {},
    /** @type {Record<string, string>} */
    stringFiles: {},
    /** @type {{ flag: unknown, file: string }[]} */
    flags: [],
    /** @type {{ flag: unknown, file: string }[]} */
    levelFlags: [],
    /** @type {unknown[]} */
    voiceIds: [],
    /** @type {Record<string, StoryQuest>} */
    quests: {},
    /** @type {string[]} */
    duplicates: [],
    loadErrors,
    /** @type {Record<string, string>} */
    files: {},
  };
  // A captured value becomes the record it is registered as; validateStory checks its shape.
  /** @type {<T>(map: Record<string, T>, id: string, value: unknown, what: string, file: string) => void} */
  const once = (map, id, value, what, file) => {
    if (Object.prototype.hasOwnProperty.call(map, id)) {
      data.duplicates.push(`${what} '${id}' defined twice (${data.files[what + ':' + id]} and ${file})`);
    } else {
      map[id] = /** @type {(typeof map)[string]} */ (value);
      data.files[what + ':' + id] = file;
    }
  };
  for (const { kind, args, file } of calls) {
    const firstArgument = /** @type {Record<string, unknown>} */ (args[0]);
    switch (kind) {
      case 'dialogue':
        for (const id of Object.keys(firstArgument || {})) once(data.dialogue, id, firstArgument[id], 'dialogue', file);
        break;
      case 'npctalk':
        for (const id of Object.keys(firstArgument || {})) once(data.npcTalk, id, firstArgument[id], 'npc talk', file);
        break;
      case 'cutscene':
        once(
          data.cutscenes,
          /** @type {string} */ (firstArgument && firstArgument.id),
          firstArgument,
          'cutscene',
          file,
        );
        break;
      case 'codex':
        for (const id of Object.keys(firstArgument || {})) once(data.codex, id, firstArgument[id], 'codex entry', file);
        break;
      case 'strings': {
        const map = /** @type {Record<string, unknown>} */ (args[1] || {});
        if (args[0] !== 'en') {
          data.loadErrors.push(`${file}: defineStrings language '${args[0]}' (only 'en' is checked)`);
          break;
        }
        for (const key of Object.keys(map)) {
          once(data.strings, key, map[key], 'string', file);
          if (data.strings[key] === map[key]) data.stringFiles[key] = file;
        }
        break;
      }
      case 'flags':
        (file.startsWith('src/world/') ? data.levelFlags : data.flags).push(
          ...(Array.isArray(firstArgument)
            ? firstArgument.map((flagName) => ({ flag: flagName, file }))
            : [{ flag: firstArgument, file }]),
        );
        break;
      case 'voice':
        data.voiceIds.push(...(Array.isArray(firstArgument) ? firstArgument : [firstArgument]));
        break;
      case 'quests':
        for (const id of Object.keys(firstArgument || {})) once(data.quests, id, firstArgument[id], 'quest', file);
        break;
      default:
        break;
    }
  }
  return data;
}

// A flag name (ARCHITECTURE 3.14): dot-separated parts of lower-case letters, digits and _.
const FLAG_PATTERN = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;

// ---------------------------------------------------------------------------------------
// Text

/**
 * Checks one player-facing line. Inline story text (dialogue, cutscene and codex text in the story's own files) may
 * only use {name} and {class}, which the game fills in by itself. A defineStrings table is filled by the code that asks
 * for the string (translate(key, vars)), so with anyToken any {word} token is accepted there; a brace that is not a
 * whole token is still an error.
 * @param {unknown} text the line
 * @param {{ max?: number, allowEmpty?: boolean, anyToken?: boolean }} [opts] the longest allowed length (140 by
 *   default), whether an empty line is allowed, and whether any {word} token is allowed
 * @returns {string[]} one message per problem; empty when the line is fine
 */
export function textProblems(text, { max = MAX_LINE, allowEmpty = false, anyToken = false } = {}) {
  const problems = [];
  if (typeof text !== 'string') return ['text is not a string'];
  if (text === '' && !allowEmpty) return ['text is empty'];
  if (/[\n\r\t]/.test(text)) problems.push('contains a line break or tab');
  if (/[<>]/.test(text)) problems.push('contains < or > (no markup allowed)');
  if (/\b(?:https?|wss?|ftp):|\/\//i.test(text)) problems.push('contains something like a URL');
  if (/`/.test(text)) problems.push('contains a backtick');
  // tokens
  const tokenPattern = anyToken ? /\{[A-Za-z_][A-Za-z0-9_]*\}/g : /\{(name|class)\}/g;
  const stripped = text.replace(tokenPattern, '');
  if (/[{}]/.test(stripped)) {
    const bad = stripped.match(/\{[^}]*\}?/g) || ['{ or }'];
    problems.push(
      `bad token ${bad.join(', ') || 'brace'} (${anyToken ? 'a token is {word}' : 'only {name} and {class}'})`,
    );
  }
  // emphasis: pairs of single stars around text that neither starts nor ends with a space
  if (text.includes('**')) problems.push('empty or doubled emphasis (**)');
  const noEmphasis = text.replace(/\*[^*\s](?:[^*]*[^*\s])?\*/g, '');
  if (noEmphasis.includes('*')) problems.push('unbalanced or badly placed *emphasis*');
  // length as shown, with the longest name and class
  const shown = text
    .replace(/\{name\}/g, LONGEST_NAME)
    .replace(/\{class\}/g, LONGEST_CLASS)
    .replace(/\*/g, '');
  if (shown.length > max) problems.push(`${shown.length} characters as shown (limit ${max})`);
  for (const pattern of BANNED_WORDS) {
    if (pattern.test(text)) problems.push(`uses a banned word (${pattern.source.replace(/\\b/g, '')})`);
  }
  return problems;
}

const fillerIn = (/** @type {unknown} */ text) =>
  typeof text === 'string'
    ? FILLER_WORDS.filter((pattern) => pattern.test(text)).map((pattern) => pattern.source.replace(/\\b/g, ''))
    : [];
const shownLength = (/** @type {string} */ text) =>
  text
    .replace(/\{name\}/g, LONGEST_NAME)
    .replace(/\{class\}/g, LONGEST_CLASS)
    .replace(/\*/g, '').length;
const readTime = (/** @type {string} */ text) => shownLength(text) / READ_CHARACTERS_PER_SECOND + 0.4;

// ---------------------------------------------------------------------------------------
// Validation

/**
 * Checks the story data that loadStory() collected: ids, conditions, flags, text, cutscenes, dialogue, codex,
 * strings and quests, and their cross-references to the rooms and the fixed lists.
 * @param {StoryData} data the result of loadStory()
 * @returns {{ errors: string[], warnings: string[] }} the problems found, each as `where: message`
 */
export function validateStory(data) {
  const lists = data.constants;
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const warnings = [];
  /** @type {(where: string, msg: string) => number} */
  const err = (where, msg) => errors.push(`${where}: ${msg}`);
  /** @type {(where: string, msg: string) => number} */
  const warn = (where, msg) => warnings.push(`${where}: ${msg}`);

  for (const message of data.loadErrors) errors.push(message);
  for (const message of data.duplicates) errors.push(message);

  const regionIds = Object.keys(lists.REGIONS);
  const roomIds = new Set((data.rooms || []).map((room) => room && room.id));
  const haveRooms = roomIds.size > 0;

  // --- conditions
  // The terms of a condition, parsed as the game parses it; [] (and an error) when the game would refuse it.
  /** @type {(where: string, expression: string) => import('../src/game/flags.js').ConditionTerm[]} */
  const conditionCheck = (where, expression) => {
    try {
      return Condition.parse(expression);
    } catch (error) {
      err(where, `condition '${expression}' does not parse: ${/** @type {Error} */ (error).message}`);
      return [];
    }
  };

  // --- flags
  const declared = new Map();
  for (const { flag: flagName, file } of data.flags) {
    const where = `${file} flag '${flagName}'`;
    if (typeof flagName !== 'string' || !FLAG_PATTERN.test(flagName) || flagName.length > 48) {
      err(where, 'not a valid flag name (pattern, at most 48 characters)');
      continue;
    }
    if (declared.has(flagName)) err(where, `declared twice (also in ${declared.get(flagName)})`);
    declared.set(flagName, file);
    if (automaticFlag(flagName, lists, roomIds, haveRooms) !== 'no') {
      warn(where, 'looks like a kernel automatic flag; no need to declare it');
    }
  }
  const levelDeclared = new Set();
  for (const { flag: flagName, file } of data.levelFlags) {
    if (declared.has(flagName)) {
      warn(`${file} flag '${flagName}'`, `also declared by the story content (${declared.get(flagName)})`);
    }
    levelDeclared.add(flagName);
  }
  const setFlags = new Set(); // flags story data sets
  const testedFlags = new Map(); // flag -> first place it is tested

  /** @type {FlagReference} */
  const flagReference = (where, name, { setting = false } = {}) => {
    if (setting) {
      setFlags.add(name);
      if (!declared.has(name) && !levelDeclared.has(name)) {
        err(where, `sets flag '${name}', which is not declared with defineFlags`);
      }
      return;
    }
    if (!testedFlags.has(name)) testedFlags.set(name, where);
    if (declared.has(name) || levelDeclared.has(name)) return;
    const auto = automaticFlag(name, lists, roomIds, haveRooms);
    if (auto === 'no') err(where, `flag '${name}' is neither declared nor a kernel automatic flag`);
    else if (auto === 'room-missing') warn(where, `flag '${name}' names a room that does not exist yet`);
  };
  /** @type {(where: string, expression: string) => void} */
  const conditionFlags = (where, expression) => {
    for (const term of conditionCheck(where, expression)) if (term.kind === 'flag') flagReference(where, term.name);
  };
  // A cx_ entry's unlock (ARCHITECTURE 4.5). The game writes the entry into the journal when the condition turns true,
  // so every flag it names must be one the game sets: a negated term holds before anything happens, and a flag that
  // nothing sets never comes. The flags the story data sets are known only at the end, so the names wait there.
  /** @type {{ where: string, name: string }[]} */
  const unlockNames = [];
  /** @type {(where: string, expression: string) => void} */
  const unlockFlags = (where, expression) => {
    for (const term of conditionCheck(where, expression)) {
      if (term.kind !== 'flag') continue;
      flagReference(where, term.name);
      if (term.not) {
        err(where, `unlock '${expression}' tests '!flag:${term.name}', which holds before anything happens`);
      } else unlockNames.push({ where, name: term.name });
    }
  };

  // --- voice ids
  const voiceIds = new Set();
  for (const voiceId of data.voiceIds) {
    if (typeof voiceId !== 'string' || !/^[a-z0-9_]{1,40}$/.test(voiceId)) {
      err('src/story/voice.js', `bad voice id '${voiceId}'`);
    } else if (voiceIds.has(voiceId)) err('src/story/voice.js', `voice id '${voiceId}' listed twice`);
    voiceIds.add(voiceId);
  }
  /** @type {(where: string, voiceId: unknown) => void} */
  const voiceReference = (where, voiceId) => {
    if (voiceId !== undefined && !voiceIds.has(voiceId)) {
      err(where, `voice id '${voiceId}' is not in the voice id list`);
    }
  };

  // --- speakers and names
  const speakerOk = (/** @type {string} */ speaker) =>
    lists.NPC_IDS.includes(speaker) ||
    lists.BOSS_KINDS.includes(speaker) ||
    speaker === 'hero' ||
    speaker === 'narrator';
  const speakersUsed = new Set();

  // --- dialogues
  const dialogueIds = new Set(Object.keys(data.dialogue));
  const reachable = new Set();
  for (const id of Object.keys(data.dialogue)) {
    const dialogue = data.dialogue[id];
    const file = data.files['dialogue:' + id];
    const where = `${file} dialogue '${id}'`;
    if (!/^[a-z0-9_]+$/.test(id)) err(where, 'id must match [a-z0-9_]+');
    if (!dialogue || typeof dialogue !== 'object') {
      err(where, 'not an object');
      continue;
    }
    if (!speakerOk(dialogue.speaker)) {
      err(where, `speaker '${dialogue.speaker}' is not an NPC id, boss kind, hero or narrator`);
    } else speakersUsed.add(dialogue.speaker);
    if (!Array.isArray(dialogue.lines) || dialogue.lines.length === 0) {
      err(where, 'needs a non-empty lines array');
      continue;
    }
    dialogue.lines.forEach((line, i) => {
      const lineWhere = `${where} line ${i}`;
      if (!line || typeof line !== 'object') {
        err(lineWhere, 'not an object');
        return;
      }
      for (const field of Object.keys(line)) {
        if (!['text', 'speaker', 'set', 'choice', 'voice'].includes(field)) err(lineWhere, `unknown field '${field}'`);
      }
      for (const problem of textProblems(line.text)) err(lineWhere, problem);
      for (const word of fillerIn(line.text)) warn(lineWhere, `stock word '${word}'`);
      if (line.speaker !== undefined) {
        if (!speakerOk(line.speaker)) err(lineWhere, `speaker '${line.speaker}' is not valid`);
        else speakersUsed.add(line.speaker);
      }
      if (line.set !== undefined) {
        if (!Array.isArray(line.set)) err(lineWhere, 'set must be an array of flag names');
        else for (const flag of line.set) flagReference(lineWhere, flag, { setting: true });
      }
      voiceReference(lineWhere, line.voice);
      if (line.choice !== undefined) {
        if (i !== dialogue.lines.length - 1) err(lineWhere, 'choice is only allowed on the last line');
        if (!Array.isArray(line.choice) || line.choice.length < 2 || line.choice.length > 4) {
          err(lineWhere, 'choice needs 2 to 4 options');
          return;
        }
        line.choice.forEach((choice, j) => {
          const choiceWhere = `${lineWhere} choice ${j}`;
          if (!choice || typeof choice !== 'object') {
            err(choiceWhere, 'not an object');
            return;
          }
          for (const field of Object.keys(choice)) {
            if (!['text', 'to', 'set'].includes(field)) err(choiceWhere, `unknown field '${field}'`);
          }
          for (const problem of textProblems(choice.text)) err(choiceWhere, problem);
          if (!('to' in choice)) err(choiceWhere, "needs 'to' (a dialogue id, null, '@smith', '@board' or '@ring')");
          else if (choice.to !== null && !DIALOGUE_SPECIAL_TO.has(choice.to)) {
            if (!dialogueIds.has(choice.to)) err(choiceWhere, `jumps to unknown dialogue '${choice.to}'`);
            else reachable.add(choice.to);
          }
          if (choice.set !== undefined) {
            if (!Array.isArray(choice.set)) err(choiceWhere, 'set must be an array');
            else for (const flag of choice.set) flagReference(choiceWhere, flag, { setting: true });
          }
        });
      }
    });
  }
  const hasChoice = (/** @type {string} */ id) =>
    !!(
      data.dialogue[id] &&
      Array.isArray(data.dialogue[id].lines) &&
      data.dialogue[id].lines.some((line) => line && line.choice)
    );

  // --- NPC talk rules
  for (const npc of lists.NPC_IDS) if (!data.npcTalk[npc]) err('npc talk', `no talk rules for '${npc}'`);
  for (const npc of Object.keys(data.npcTalk)) {
    const rules = data.npcTalk[npc];
    const where = `${data.files['npc talk:' + npc]} talk '${npc}'`;
    if (!lists.NPC_IDS.includes(npc)) err(where, `'${npc}' is not in NPC_IDS`);
    if (!Array.isArray(rules) || rules.length === 0) {
      err(where, 'needs a non-empty array of rules');
      continue;
    }
    let always = -1;
    rules.forEach((rule, i) => {
      const ruleWhere = `${where} rule ${i}`;
      if (!rule || typeof rule !== 'object') {
        err(ruleWhere, 'not an object');
        return;
      }
      if (always >= 0) warn(ruleWhere, `can never be reached: rule ${always} is always true`);
      if (typeof rule.when !== 'string') err(ruleWhere, "needs 'when' (a condition string, '' for always)");
      else {
        conditionFlags(ruleWhere, rule.when);
        if (rule.when === '' && always < 0) always = i;
      }
      if (!dialogueIds.has(rule.say)) err(ruleWhere, `says unknown dialogue '${rule.say}'`);
      else reachable.add(rule.say);
    });
    if (rules[rules.length - 1] && rules[rules.length - 1].when !== '') {
      err(where, "the last rule should have when: ''");
    }
  }

  // --- cutscenes
  for (const id of lists.CUTSCENE_IDS) if (!data.cutscenes[id]) err('cutscenes', `no cutscene for '${id}'`);
  for (const id of Object.keys(data.cutscenes)) {
    const cutscene = data.cutscenes[id];
    const where = `${data.files['cutscene:' + id]} cutscene '${id}'`;
    if (!lists.CUTSCENE_IDS.includes(id)) err(where, 'id is not in CUTSCENE_IDS');
    const checked = checkCutscene(cutscene, {
      lists,
      data,
      dialogueIds,
      hasChoice,
      voiceReference,
      flagReference,
      err: (/** @type {string} */ message) => err(where, message),
      warn: (/** @type {string} */ message) => warn(where, message),
    });
    for (const dialogueId of checked.says) reachable.add(dialogueId);
    // the skip rule
    const difference = skipEquality(cutscene, data);
    for (const problem of difference) err(where, `skip rule: ${problem}`);
    // where it plays, for obj: targets
    if (checked.objectTargets.length) {
      const hosts = (data.rooms || []).filter((room) => roomPlaysCutscene(room, id));
      for (const rid of PLAYED_BY_CODE[id] || []) {
        const want = rid === 'START_ROOM' ? lists.START_ROOM || 'hg_01' : rid;
        const room = (data.rooms || []).find((candidate) => candidate && candidate.id === want);
        if (room && !hosts.includes(room)) hosts.push(room);
      }
      if (!hosts.length && PLAYED_BY_CODE[id]) {
        /* played by code; its room is not in this content set */
      } else if (!hosts.length) {
        warn(
          where,
          `points at ${checked.objectTargets.map((objectId) => 'obj:' + objectId).join(', ')}, but no room plays it yet`,
        );
      }
      for (const room of hosts) {
        const ids = roomObjectIds(room);
        for (const objectId of checked.objectTargets) {
          if (!ids.has(objectId)) err(where, `room '${room.id}' plays it but has no object with id '${objectId}'`);
        }
      }
    }
    if (id === 'cs_intro' && checked.seconds && (checked.seconds < 45 || checked.seconds > 80)) {
      warn(where, `runs ${checked.seconds.toFixed(1)} s; the opening should be about a minute`);
    }
  }

  // --- codex
  for (const id of lists.TABLET_IDS) if (!data.codex[id]) err('codex', `no entry for tablet '${id}'`);
  const groups = new Set([...regionIds, ...CODEX_EXTRA_GROUPS]);
  let codexExtras = 0;
  for (const id of Object.keys(data.codex)) {
    const entry = data.codex[id];
    const where = `${data.files['codex entry:' + id]} codex '${id}'`;
    const isTablet = lists.TABLET_IDS.includes(id);
    if (!isTablet && !/^cx_[a-z0-9_]+$/.test(id)) err(where, 'id must be a tablet id or start with cx_');
    if (!isTablet) codexExtras++;
    if (!entry || typeof entry !== 'object') {
      err(where, 'not an object');
      continue;
    }
    if (!groups.has(entry.group)) err(where, `group '${entry.group}' is not a region id or world, people, foes`);
    if (isTablet) {
      const code = id.split('_')[1];
      const region = regionIds.find((regionId) => lists.REGIONS[regionId].code === code);
      if (region && entry.group !== region) warn(where, `tablet group is '${entry.group}', expected '${region}'`);
      if (entry.unlock !== undefined) warn(where, 'tablets unlock when read; unlock is ignored');
    } else if (typeof entry.unlock !== 'string' || entry.unlock === '') {
      err(where, 'cx_ entries need an unlock condition');
    } else unlockFlags(where, entry.unlock);
    for (const problem of textProblems(entry.title, { max: 40 })) err(`${where} title`, problem);
    for (const problem of textProblems(entry.body, { max: MAX_CODEX_BODY })) err(`${where} body`, problem);
    for (const word of [...fillerIn(entry.title), ...fillerIn(entry.body)]) warn(where, `stock word '${word}'`);
  }
  if (codexExtras > 40) err('codex', `${codexExtras} cx_ entries (at most 40)`);

  // --- strings
  const strings = data.strings;
  for (const key of Object.keys(strings)) {
    const file = data.stringFiles[key] || '?';
    const mine = file === 'src/story/strings/story.js';
    const where = `${file} string '${key}'`;
    if (!/^[a-z0-9_]+(\.[a-z0-9_]+)+$/.test(key)) err(where, 'key must be dotted lowercase');
    const prefix = key.split('.')[0];
    if (mine && !STRING_PREFIXES.includes(prefix)) err(where, `prefix '${prefix}.' is not owned by the story content`);
    if (mine && prefix === 'codex') {
      warn(where, 'codex.* keys are derived from src/story/codex.js; English belongs there');
    }
    const problems = textProblems(strings[key], { allowEmpty: false, anyToken: true });
    for (const problem of problems) (mine ? err : warn)(where, problem);
    for (const word of fillerIn(strings[key])) warn(where, `stock word '${word}'`);
  }
  /** @type {(key: string, why: string) => void} */
  const need = (key, why) => {
    if (typeof strings[key] !== 'string') err('strings', `missing '${key}' (${why})`);
  };
  for (const speaker of new Set([...speakersUsed, ...lists.NPC_IDS, ...lists.BOSS_KINDS])) {
    if (speaker !== 'narrator') need(`name.${speaker}`, 'speaker name');
  }
  if (speakersUsed.has('narrator')) need('name.narrator', 'speaker name');
  for (const relic of lists.RELIC_IDS) {
    need(`relic.${relic}.name`, 'relic');
    need(`relic.${relic}.desc`, 'relic');
  }
  for (const kindling of lists.KINDLING_IDS) {
    need(`kindling.${kindling}.name`, 'Kindling');
    need(`kindling.${kindling}.desc`, 'Kindling');
  }
  for (const resource of lists.RESOURCE_IDS) {
    need(`res.${resource}.name`, 'resource');
    need(`res.${resource}.desc`, 'resource');
  }
  for (const regionId of regionIds) need(`region.${regionId}.name`, 'region');
  need('item.heart.name', 'heart pickup');
  for (const questId of lists.QUEST_IDS) {
    need(`quest.${questId}.title`, 'quest');
    need(`quest.${questId}.desc`, 'quest');
  }
  for (const bountyId of lists.BOUNTY_IDS) {
    need(`bounty.${bountyId}.title`, 'bounty');
    need(`bounty.${bountyId}.desc`, 'bounty');
  }
  if (!Object.keys(strings).some((key) => key.startsWith('credits.'))) err('strings', 'no credits.* strings');
  // quest step strings: against LV's quests.js when present, else the proposal in STORY.md
  const haveQuests = Object.keys(data.quests).length > 0;
  if (!haveQuests) {
    warn(
      'quests',
      'src/world/data/quests.js not found yet; step strings checked against the step counts proposed in docs/STORY.md 12',
    );
  }
  for (const questId of lists.QUEST_IDS) {
    const stepCount = haveQuests
      ? data.quests[questId] && Array.isArray(data.quests[questId].steps)
        ? data.quests[questId].steps.length
        : 0
      : PROPOSED_STEPS[questId];
    for (let i = 0; i < stepCount; i++) need(`quest.${questId}.s${i}`, 'quest step');
    for (const key of Object.keys(strings)) {
      const match = new RegExp(`^quest\\.${questId}\\.s([0-9]+)$`).exec(key);
      if (match && Number(match[1]) >= stepCount) {
        warn('strings', `'${key}' has no matching quest step (${stepCount} steps)`);
      }
    }
  }
  if (haveQuests) {
    for (const questId of Object.keys(data.quests)) {
      const definition = data.quests[questId] || {};
      const where = `${data.files['quest:' + questId]} quest '${questId}'`;
      if (typeof definition.start === 'string') conditionFlags(where + ' start', definition.start);
      (definition.steps || []).forEach((step, i) => {
        if (step && typeof step.done === 'string') conditionFlags(`${where} step ${i}`, step.done);
      });
    }
  }

  // --- codex unlocks that could never come true (a flag the world data declares is set by a room, which this checker
  // does not read for sets)
  for (const { where, name } of unlockNames) {
    if (declared.has(name) && !levelDeclared.has(name) && !setFlags.has(name)) {
      err(where, `unlock names flag '${name}', which nothing in the story data sets: the entry could never be found`);
    } else if (automaticFlag(name, lists, roomIds, haveRooms) === 'room-missing') {
      err(where, `unlock names flag '${name}', of a room that does not exist: the entry could never be found`);
    }
  }

  // --- usage warnings
  for (const id of dialogueIds) {
    if (!reachable.has(id)) {
      warn(`${data.files['dialogue:' + id]} dialogue '${id}'`, 'is never used by a talk rule, a choice or a cutscene');
    }
  }
  for (const [flagName, file] of declared) {
    if (!setFlags.has(flagName)) {
      warn(`${file} flag '${flagName}'`, 'is declared but nothing in the story data sets it');
    }
    if (!testedFlags.has(flagName)) {
      warn(`${file} flag '${flagName}'`, 'is never tested by a story condition (quests may use it)');
    }
  }

  return { errors, warnings };
}

/**
 * Tells whether a flag name is one of the kernel's automatic flags (ARCHITECTURE 3.14).
 * @param {string} name the flag name
 * @param {StoryLists} [lists] the fixed lists (REGIONS, CUTSCENE_IDS, NPC_IDS, RELIC_IDS, KINDLING_IDS,
 *   BOSS_KINDS); those of src/core/const.js by default
 * @param {Set<string>} [roomIds] the ids of the rooms that exist
 * @param {boolean} [haveRooms] true when the room data was loaded, so a room id can be checked against roomIds
 * @returns {'yes' | 'no' | 'room-missing'} 'room-missing' when the name has the shape of a room flag but names no
 *   room that exists
 */
export function automaticFlag(name, lists = LISTS, roomIds = new Set(), haveRooms = false) {
  const codes = Object.keys(lists.REGIONS)
    .map((regionId) => lists.REGIONS[regionId].code)
    .concat('zz');
  const roomish = (/** @type {string} */ id) => new RegExp(`^(${codes.join('|')})_[a-z0-9_]+$`).test(id);
  const roomCheck = (/** @type {string} */ id) =>
    !roomish(id) ? 'no' : haveRooms && !roomIds.has(id) ? 'room-missing' : 'yes';
  let match;
  if ((match = /^visited\.([a-z0-9_]+)$/.exec(name))) return roomCheck(match[1]);
  if ((match = /^cs\.([a-z0-9_]+)$/.exec(name))) return lists.CUTSCENE_IDS.includes(match[1]) ? 'yes' : 'no';
  if ((match = /^talk\.([a-z0-9_]+)$/.exec(name))) return lists.NPC_IDS.includes(match[1]) ? 'yes' : 'no';
  if ((match = /^has\.([a-z0-9_]+)$/.exec(name))) return lists.RELIC_IDS.includes(match[1]) ? 'yes' : 'no';
  if ((match = /^kindling\.([a-z0-9_]+)$/.exec(name))) return lists.KINDLING_IDS.includes(match[1]) ? 'yes' : 'no';
  if (/^kindlings\.[123]$/.test(name)) return 'yes';
  if ((match = /^boss\.([a-z0-9_]+)\.(seen|dead)$/.exec(name))) {
    return lists.BOSS_KINDS.includes(match[1]) ? 'yes' : 'no';
  }
  if (/^ring\.tier[123]$/.test(name)) return 'yes';
  if (name === 'gear.upgraded') return 'yes';
  if (/^moths\.(3|6|9)$/.test(name)) return 'yes';
  if ((match = /^([a-z0-9_]+)\.(solved|cleared)$/.exec(name))) return roomCheck(match[1]);
  if ((match = /^([a-z0-9_]+)\.[a-z0-9_]+(\.[0-9]+\.[0-9]+)?$/.exec(name))) return roomCheck(match[1]); // object keys
  return 'no';
}

// ---------------------------------------------------------------------------------------
// Cutscenes

// The fields each part of a cutscene may have (ARCHITECTURE 4.3). Any other is an unknown field, so a key the format
// no longer has is reported, not quietly passed over.
/** A painting's: a panel cutscene's painting, and a `panel` step's besides `do` and `wait`. */
const PANEL_FIELDS = ['art', 'duration', 'pan', 'lines'];
/** A painting line's: its text, its seconds from the painting's start, and its voice id. */
const PAINTING_LINE_FIELDS = ['text', 'at', 'voice'];
/** @type {Record<string, string[]>} a scene step's, by its `do`, besides `do` and `wait` */
const STEP_FIELDS = {
  letterbox: ['on', 'duration'],
  wait: ['duration'],
  camera: ['to', 'duration', 'zoom', 'ease'],
  say: ['dialogue'],
  caption: ['text', 'duration', 'voice'],
  title: ['text', 'subtitle', 'duration'],
  shake: ['amount'],
  flash: ['color', 'alpha', 'duration'],
  sfx: ['id'],
  music: ['id', 'fade'],
  fade: ['alpha', 'duration', 'color'],
  fx: ['id', 'at'],
  panel: PANEL_FIELDS,
  actor: ['id', 'action', 'at', 'to', 'duration', 'sprite', 'keep'],
  flag: ['set'],
};
/** @type {(value: unknown, low?: number, high?: number) => value is number} */
const isNumber = (value, low = -Infinity, high = Infinity) =>
  typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high;
const isTile = (/** @type {unknown} */ value) =>
  Array.isArray(value) &&
  value.length === 2 &&
  value.every((coordinate) => Number.isInteger(coordinate) && coordinate >= 0 && coordinate < 64);
const isHex = (/** @type {unknown} */ value) =>
  typeof value === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value);

// The runner's pan rule (panPos in src/game/cutscene.js): the screen shows 0.8/zoom of the painting
// each way, and the runner holds the view inside the painting, so a center nearer an edge than
// 0.4/zoom is quietly pulled back and the pan stops short of what was written. Below zoom 1 the
// range is a single point or empty; only the middle (0.5) is honest there.
/**
 * Checks a panel pan point against the runner's pan rule (described above).
 * @param {number[]} point the point, as [x, y, zoom] with x and y from 0 to 1
 * @returns {string} '' when the point is inside the rule, otherwise what is wrong with it
 */
export function panMargin(point) {
  const zoom = point[2],
    low = Math.min(0.5, 0.4 / zoom),
    high = 1 - low,
    epsilon = 1e-9,
    bad = [];
  if (point[0] < low - epsilon || point[0] > high + epsilon) bad.push(`x ${point[0]}`);
  if (point[1] < low - epsilon || point[1] > high + epsilon) bad.push(`y ${point[1]}`);
  if (!bad.length) return '';
  const rounded = (/** @type {number} */ value) => Math.round(value * 1000) / 1000;
  return `${bad.join(' and ')} is outside ${rounded(low)}..${rounded(high)} at zoom ${zoom} (the runner keeps a center between 0.4/zoom and 1 - 0.4/zoom)`;
}

/**
 * What checkCutscene and checkPanel report to: the fixed lists, the story data, the dialogue ids, and validateStory's
 * own checks, with err and warn already bound to the cutscene.
 * @typedef {{ lists: StoryLists, data: StoryData, dialogueIds: Set<string>, hasChoice: (id: string) => boolean,
 *   voiceReference: (where: string, voiceId: unknown) => void, flagReference: FlagReference, err: (message: string) =>
 *   number, warn: (message: string) => number }} CutsceneCtx
 */
/**
 * Records a flag a condition tests, or (with setting) one the story data sets, and reports one that is neither
 * declared nor automatic.
 * @callback FlagReference
 * @param {string} where
 * @param {string} name
 * @param {{ setting?: boolean }} [opts]
 * @returns {void}
 */

/**
 * Reports each field of a part of a cutscene that is not on its list.
 * @param {object} part the painting or painting line, an object
 * @param {string[]} fields the fields it may have
 * @param {string} where where it is, for the messages
 * @param {(message: string) => number} err reports an error
 */
function unknownFields(part, fields, where, err) {
  for (const field of Object.keys(part)) if (!fields.includes(field)) err(`${where}: unknown field '${field}'`);
}

/**
 * Checks one painting of a panel cutscene, or a `panel` step.
 * @param {import('../src/game/cutscene.js').CutscenePanel | import('../src/game/cutscene.js').PanelStep} panel
 *   the painting
 * @param {string} where where it is, for the messages
 * @param {CutsceneCtx} ctx the lists, data and checks
 * @returns {number} the seconds it lasts on screen (0 when its duration is not a number)
 */
function checkPanel(panel, where, ctx) {
  const { lists, err, warn, voiceReference } = ctx;
  if (!panel || typeof panel !== 'object') {
    err(`${where}: not an object`);
    return 0;
  }
  if (!lists.PANEL_IDS.includes(panel.art)) {
    err(`${where}: art '${panel.art}' is not in PANEL_IDS`);
  }
  if (!isNumber(panel.duration, 0.5, 120)) err(`${where}: duration must be a number of seconds`);
  const pan = panel.pan;
  const okPoint = (/** @type {unknown} */ point) =>
    Array.isArray(point) &&
    point.length === 3 &&
    isNumber(point[0], 0, 1) &&
    isNumber(point[1], 0, 1) &&
    isNumber(point[2], 0.8, 2);
  if (!pan || !okPoint(pan.from) || !okPoint(pan.to)) {
    err(`${where}: pan needs from and to, each [x 0..1, y 0..1, zoom 0.8..2]`);
  }
  // A warning, not an error: the runner clamps, so the game is safe and only the pan differs from the script.
  else {
    for (const end of /** @type {const} */ (['from', 'to'])) {
      const problem = panMargin(pan[end]);
      if (problem) warn(`${where}: pan.${end} ${problem}`);
    }
  }
  if (!Array.isArray(panel.lines)) {
    err(`${where}: lines must be an array`);
    return isNumber(panel.duration) ? panel.duration : 0;
  }
  const lines = panel.lines; // an array (checked above), kept so the callback below sees it as one
  let previous = -1;
  lines.forEach((line, i) => {
    const lineWhere = `${where} line ${i}`;
    if (!line || typeof line !== 'object') {
      err(`${lineWhere}: not an object`);
      return;
    }
    unknownFields(line, PAINTING_LINE_FIELDS, lineWhere, err);
    for (const problem of textProblems(line.text)) err(`${lineWhere}: ${problem}`);
    for (const word of fillerIn(line.text)) warn(`${lineWhere}: stock word '${word}'`);
    voiceReference(lineWhere, line.voice);
    if (!isNumber(line.at, 0)) {
      err(`${lineWhere}: at must be seconds from the panel start`);
      return;
    }
    if (line.at <= previous) err(`${lineWhere}: lines must come in time order`);
    if (isNumber(panel.duration) && line.at >= panel.duration) err(`${lineWhere}: starts after the panel ends`);
    const until =
      i + 1 < lines.length && isNumber(lines[i + 1].at)
        ? lines[i + 1].at
        : isNumber(panel.duration)
          ? panel.duration + 0.8
          : line.at;
    if (typeof line.text === 'string' && until - line.at < readTime(line.text) - 0.05) {
      const shown = (until - line.at).toFixed(1);
      warn(`${lineWhere}: on screen ${shown} s, needs about ${readTime(line.text).toFixed(1)} s to read`);
    }
    previous = line.at;
  });
  return isNumber(panel.duration) ? panel.duration + 0.8 : 0;
}

/**
 * Checks one cutscene: its kind, panels or steps, targets, dialogues and flags.
 * @param {import('../src/game/cutscene.js').CutsceneDefinition} cutscene the cutscene
 * @param {CutsceneCtx} ctx the lists, data and checks
 * @returns {{ says: string[], objectTargets: string[], seconds: number }} the dialogues it says, the obj: targets it
 *   points at, and about how long it runs
 */
function checkCutscene(cutscene, ctx) {
  const { lists, dialogueIds, hasChoice, flagReference, err, warn } = ctx;
  /** @type {{ says: string[], objectTargets: string[], seconds: number }} */
  const out = { says: [], objectTargets: [], seconds: 0 };
  if (!cutscene || typeof cutscene !== 'object') {
    err('not an object');
    return out;
  }
  if (cutscene.kind === 'panels') {
    if (cutscene.music !== undefined && cutscene.music !== null && !lists.TRACK_IDS.includes(cutscene.music)) {
      err(`music '${cutscene.music}' is not in TRACK_IDS`);
    }
    if (!Array.isArray(cutscene.panels) || !cutscene.panels.length) {
      err('panels cutscene needs panels');
      return out;
    }
    cutscene.panels.forEach((panel, i) => {
      if (panel && typeof panel === 'object') unknownFields(panel, PANEL_FIELDS, `panel ${i}`, err);
      out.seconds += checkPanel(panel, `panel ${i}`, ctx);
    });
    for (const field of Object.keys(cutscene)) {
      if (!['id', 'kind', 'music', 'panels'].includes(field)) err(`unknown field '${field}'`);
    }
    return out;
  }
  if (cutscene.kind !== 'scene') {
    err(`kind must be 'panels' or 'scene', not '${cutscene.kind}'`);
    return out;
  }
  for (const field of Object.keys(cutscene)) {
    if (!['id', 'kind', 'steps'].includes(field)) err(`unknown field '${field}'`);
  }
  if (!Array.isArray(cutscene.steps) || !cutscene.steps.length) {
    err('scene cutscene needs steps');
    return out;
  }
  /** @type {Set<string>} */
  const actors = new Set();
  const isDefeat = /_defeat$/.test(cutscene.id);
  /** @type {(value: unknown, where: string, options?: { allowBoss?: boolean }) => void} */
  const target = (value, where, { allowBoss = true } = {}) => {
    if (isTile(value) || value === 'hero') return;
    if (value === 'boss') {
      if (!allowBoss) err(`${where}: 'boss' is not allowed here`);
      else if (isDefeat) warn(`${where}: 'boss' in a defeat cutscene; the boss may have dissolved`);
      return;
    }
    let match;
    if (typeof value === 'string' && (match = /^actor:([a-z0-9_]+)$/.exec(value))) {
      if (!actors.has(match[1])) err(`${where}: actor '${match[1]}' is not on stage at this step`);
      return;
    }
    if (typeof value === 'string' && (match = /^obj:([a-z0-9_]+)$/.exec(value))) {
      if (!out.objectTargets.includes(match[1])) out.objectTargets.push(match[1]);
      return;
    }
    err(`${where}: target '${JSON.stringify(value)}' is not [tx, ty], 'hero', 'boss', 'actor:<id>' or 'obj:<id>'`);
  };
  cutscene.steps.forEach((step, i) => {
    const where = `step ${i}`;
    if (!step || typeof step !== 'object') {
      err(`${where}: not an object`);
      return;
    }
    const fields = STEP_FIELDS[step.do];
    if (!fields) {
      err(`${where}: unknown step '${step.do}'`);
      return;
    }
    for (const field of Object.keys(step)) {
      if (field !== 'do' && field !== 'wait' && !fields.includes(field)) {
        err(`${where} (${step.do}): unknown field '${field}'`);
      }
    }
    if (step.wait !== undefined && step.wait !== false) err(`${where}: wait may only be false`);
    const isDuration = (/** @type {unknown} */ seconds) => seconds === undefined || isNumber(seconds, 0, 60);
    switch (step.do) {
      case 'letterbox':
        if (typeof step.on !== 'boolean') err(`${where}: on must be true or false`);
        if (!isDuration(step.duration)) err(`${where}: bad duration`);
        out.seconds += step.duration ?? 0.5;
        break;
      case 'wait':
        if (!isNumber(step.duration, 0.05, 30)) err(`${where}: duration must be seconds`);
        out.seconds += step.duration || 0;
        break;
      case 'camera':
        target(step.to, where);
        if (!isNumber(step.duration, 0, 20)) err(`${where}: duration must be seconds`);
        if (step.zoom !== undefined && !isNumber(step.zoom, 0.5, 2)) err(`${where}: zoom must be 0.5 to 2`);
        if (step.ease !== undefined && !EASES.has(step.ease)) err(`${where}: unknown ease '${step.ease}'`);
        out.seconds += step.duration || 0;
        break;
      case 'say': {
        const dialogueId = step.dialogue; // a dialogue id; an unknown one is reported below
        if (!dialogueIds.has(dialogueId)) err(`${where}: unknown dialogue '${dialogueId}'`);
        else if (hasChoice(dialogueId)) {
          err(`${where}: dialogue '${dialogueId}' has a choice; cutscene dialogues must not`);
        }
        out.says.push(dialogueId);
        if (ctx.data.dialogue[dialogueId] && Array.isArray(ctx.data.dialogue[dialogueId].lines)) {
          out.seconds += ctx.data.dialogue[dialogueId].lines.reduce(
            (sum, line) => sum + (line && typeof line.text === 'string' ? readTime(line.text) + 0.6 : 0),
            0,
          );
        }
        break;
      }
      case 'caption':
        for (const problem of textProblems(step.text)) err(`${where}: ${problem}`);
        for (const word of fillerIn(step.text)) warn(`${where}: stock word '${word}'`);
        if (!isDuration(step.duration)) err(`${where}: bad duration`);
        ctx.voiceReference(where, step.voice);
        if (typeof step.text === 'string' && (step.duration ?? 3) < readTime(step.text) - 0.05) {
          warn(
            `${where}: caption lasts ${step.duration ?? 3} s, needs about ${readTime(step.text).toFixed(1)} s to read`,
          );
        }
        out.seconds += step.duration ?? 3;
        break;
      case 'title':
        for (const problem of textProblems(step.text, { max: 40 })) err(`${where} title: ${problem}`);
        if (step.subtitle !== undefined) {
          for (const problem of textProblems(step.subtitle, { max: 60 })) err(`${where} subtitle: ${problem}`);
        }
        if (!isDuration(step.duration)) err(`${where}: bad duration`);
        out.seconds += step.duration ?? 2.5;
        break;
      case 'shake':
        if (!isNumber(step.amount, 0, 1)) err(`${where}: amount must be 0 to 1`);
        break;
      case 'flash':
        if (step.color !== undefined && !isHex(step.color)) err(`${where}: color must be a hex color`);
        if (step.alpha !== undefined && !isNumber(step.alpha, 0, 1)) err(`${where}: alpha must be 0 to 1`);
        if (!isDuration(step.duration)) err(`${where}: bad duration`);
        break;
      case 'sfx':
        if (!SFX_IDS.has(step.id)) {
          err(`${where}: sound '${step.id}' is not in the sound table (3.10)`);
        }
        break;
      case 'music':
        if (step.id !== null && !lists.TRACK_IDS.includes(step.id)) {
          err(`${where}: music '${step.id}' is not in TRACK_IDS`);
        }
        if (step.fade !== undefined && !isNumber(step.fade, 0, 10)) err(`${where}: bad fade`);
        break;
      case 'fade':
        if (!isNumber(step.alpha, 0, 1)) err(`${where}: alpha must be 0 to 1`);
        if (!isDuration(step.duration)) err(`${where}: bad duration`);
        if (step.color !== undefined && !isHex(step.color)) err(`${where}: color must be a hex color`);
        out.seconds += step.duration || 0;
        break;
      case 'fx':
        if (!FX_IDS.has(step.id)) {
          err(`${where}: effect '${step.id}' is not a standard preset (3.8)`);
        }
        target(step.at, where);
        break;
      case 'panel':
        out.seconds += checkPanel(step, where, ctx);
        break;
      case 'actor': {
        if (typeof step.id !== 'string' || !/^[a-z0-9_]+$/.test(step.id)) {
          err(`${where}: actor id must match [a-z0-9_]+`);
          break;
        }
        if (step.action === 'spawn') {
          if (actors.has(step.id)) err(`${where}: actor '${step.id}' spawned twice`);
          if (
            typeof step.sprite !== 'string' ||
            !/^(hero|npc:[a-z0-9_]+|pickup:[a-z0-9_]+|obj:[a-z0-9_]+|enemy:[a-z0-9_]+)$/.test(step.sprite)
          ) {
            err(`${where}: sprite '${step.sprite}' is not a sprite key`);
          }
          if (!isTile(step.at)) err(`${where}: spawn needs at: [tx, ty]`);
          actors.add(step.id);
        } else if (step.action === 'move' || step.action === 'face') {
          if (!actors.has(step.id)) err(`${where}: actor '${step.id}' is not on stage`);
          if (!isTile(step.to)) {
            err(`${where}: ${step.action} needs to: [tx, ty] (a fixed tile, so skipping lands it in the same place)`);
          }
          if (step.action === 'move' && !isNumber(step.duration, 0, 20)) err(`${where}: move needs duration`);
          if (step.action === 'move') out.seconds += step.duration || 0;
        } else if (step.action === 'remove') {
          if (!actors.has(step.id)) err(`${where}: actor '${step.id}' is not on stage`);
          actors.delete(step.id);
        } else err(`${where}: action must be spawn, move, face or remove`);
        if (step.keep !== undefined && typeof step.keep !== 'boolean') err(`${where}: keep must be true or false`);
        break;
      }
      case 'flag':
        if (typeof step.set !== 'string') err(`${where}: set must be one flag name`);
        else flagReference(where, step.set, { setting: true });
        break;
      default:
        break;
    }
  });
  const first = cutscene.steps[0];
  if (first && first.do !== 'letterbox') warn('a scene usually starts with the letterbox');
  return out;
}

// The state a cutscene leaves behind if watched to the end, or skipped at step `skipAt`
// (ARCHITECTURE 3.21: on skip, the state part of every remaining step runs at once).
// Presentation never touches this model, so any difference means a step's state part
// depends on how it was presented, which the data must never allow.
/**
 * The state a cutscene leaves behind (see above), as JSON text so two can be compared.
 * @param {import('../src/game/cutscene.js').CutsceneDefinition} cutscene the cutscene
 * @param {StoryData} data the story data, for the dialogues it says
 * @param {number} [skipAt] the step it is skipped at; Infinity (by default) when watched to the end
 * @param {number} [choicePick] which option of each choice the player picks
 * @returns {string} the state, as JSON
 */
function cutsceneEndState(cutscene, data, skipAt = Infinity, choicePick = 0) {
  /** @type {{ flags: string[], music: string | null, actors: Record<string, { at: unknown, keep: boolean }> }} */
  const endState = { flags: [], music: '(unchanged)', actors: {} };
  const addFlag = (/** @type {string} */ flag) => {
    if (!endState.flags.includes(flag)) endState.flags.push(flag);
  };
  if (!cutscene || cutscene.kind !== 'scene' || !Array.isArray(cutscene.steps)) {
    if (cutscene && cutscene.kind === 'panels' && cutscene.music) endState.music = cutscene.music;
    return finish(endState, cutscene);
  }
  cutscene.steps.forEach((step, i) => {
    if (!step) return;
    const watched = i < skipAt;
    switch (step.do) {
      case 'flag':
        if (typeof step.set === 'string') addFlag(step.set);
        break;
      case 'music':
        endState.music = step.id === undefined ? endState.music : step.id;
        break;
      case 'say': {
        const dialogue = data.dialogue[step.dialogue];
        if (!dialogue || !Array.isArray(dialogue.lines)) break;
        // Watched: lines show one by one (their set flags apply), and a player could pick
        // a choice. Skipped: Dialogue.applySets applies line flags only.
        for (const line of dialogue.lines) {
          if (line && Array.isArray(line.set)) line.set.forEach(addFlag);
          if (watched && line && Array.isArray(line.choice)) {
            const choice = line.choice[choicePick % line.choice.length];
            if (choice && Array.isArray(choice.set)) choice.set.forEach(addFlag);
            if (choice && choice.to && !String(choice.to).startsWith('@')) addFlag('(jumps to ' + choice.to + ')');
          }
        }
        break;
      }
      case 'actor': {
        const id = step.id; // an actor id (checkCutscene reports a bad one)
        if (step.action === 'spawn') endState.actors[id] = { at: step.at, keep: !!step.keep };
        else if ((step.action === 'move' || step.action === 'face') && endState.actors[id]) {
          if (step.action === 'move') {
            endState.actors[id].at = watched || Array.isArray(step.to) ? step.to : '(unknown)';
          }
          if (step.keep !== undefined) endState.actors[id].keep = !!step.keep;
        } else if (step.action === 'remove') delete endState.actors[id];
        break;
      }
      default:
        break; // presentation only
    }
  });
  return finish(endState, cutscene);
}

/**
 * The shared ending of a cutscene's end state: actors without keep are removed; flag cs.<id> is set.
 * @param {{ flags: string[], music: string | null, actors: Record<string, { at: unknown, keep: boolean }> }} endState
 *   the state
 * @param {import('../src/game/cutscene.js').CutsceneDefinition} cutscene the cutscene
 * @returns {string} the state, as JSON
 */
function finish(endState, cutscene) {
  // Shared ending: actors without keep are removed; flag cs.<id> is set.
  /** @type {Record<string, unknown>} */
  const actors = {};
  for (const id of Object.keys(endState.actors).sort()) {
    if (endState.actors[id].keep) actors[id] = endState.actors[id].at;
  }
  const flags = endState.flags.slice();
  if (cutscene && cutscene.id) flags.push('cs.' + cutscene.id);
  return JSON.stringify({ flags: flags.sort(), music: endState.music, actors });
}

/**
 * Checks that skipping a scene at any step leaves the same state as watching it to the end, for each of the first
 * four choice picks (ARCHITECTURE 3.21).
 * @param {import('../src/game/cutscene.js').CutsceneDefinition} cutscene the cutscene
 * @param {StoryData} data the result of loadStory()
 * @returns {string[]} the first difference found, as one message; empty when every skip point agrees
 */
export function skipEquality(cutscene, data) {
  /** @type {string[]} */
  const problems = [];
  if (!cutscene || cutscene.kind !== 'scene' || !Array.isArray(cutscene.steps)) return problems;
  for (let pick = 0; pick < 4; pick++) {
    const watched = cutsceneEndState(cutscene, data, Infinity, pick);
    for (let at = 0; at <= cutscene.steps.length; at++) {
      const skipped = cutsceneEndState(cutscene, data, at, pick);
      if (skipped !== watched) {
        problems.push(`skipping at step ${at} ends in ${skipped}, watching ends in ${watched}`);
        return problems;
      }
    }
  }
  return problems;
}

// ---------------------------------------------------------------------------------------
// Rooms (read only, for cross-checks)

// Cutscenes that no room starts: the game's own code plays them. The value is the room the
// cutscene plays in, for its obj: targets ([] when it points at nothing in a room; 'START_ROOM' is
// const.js's START_ROOM).
//   cs_arrival  the new-game flow, straight after cs_intro, in the start room (ARCH 2.3)
//   cs_credits  the cutscene runner, when cs_ending ends
/** @type {Readonly<Record<string, ReadonlyArray<string>>>} */
export const PLAYED_BY_CODE = Object.freeze({
  cs_arrival: Object.freeze(['START_ROOM']),
  cs_credits: Object.freeze([]),
});

/**
 * Tells whether a room starts a cutscene, on entry or from one of its objects.
 * @param {import('../src/world/puzzle-core.js').RoomDefinition} room the room
 * @param {string} id the cutscene id
 * @returns {boolean} true when it does
 */
function roomPlaysCutscene(room, id) {
  if (!room) return false;
  if (room.onEnter === id) return true;
  return (
    Array.isArray(room.objects) &&
    room.objects.some((/** @type {Record<string, unknown>} */ object) => object && object.cutscene === id)
  );
}
/**
 * The ids of a room's objects, listed or in its legend.
 * @param {import('../src/world/puzzle-core.js').RoomDefinition} room the room
 * @returns {Set<string>} the ids
 */
function roomObjectIds(room) {
  /** @type {Set<string>} */
  const ids = new Set();
  for (const object of (room && room.objects) || []) if (object && typeof object.id === 'string') ids.add(object.id);
  const legend = (room && room.legend) || {};
  for (const key of Object.keys(legend)) {
    const spec = legend[key] && legend[key].obj;
    if (spec && typeof spec.id === 'string') ids.add(spec.id);
  }
  return ids;
}

// ---------------------------------------------------------------------------------------
// CLI

async function main() {
  const { values: args } = readCommandLine({
    usage: 'node tools/validate-story.mjs [--quiet]',
    options: { quiet: { type: 'boolean', default: false } },
  });
  const quiet = args.quiet;
  const data = await loadStory();
  const { errors, warnings } = validateStory(data);
  if (!quiet) for (const note of data.notes) console.log('note: ' + note);
  if (!quiet) for (const warning of warnings) console.log('warn: ' + warning);
  for (const error of errors) console.log('ERROR: ' + error);
  const counts =
    `${Object.keys(data.dialogue).length} dialogues, ${Object.keys(data.npcTalk).length} NPCs, ` +
    `${Object.keys(data.cutscenes).length} cutscenes, ${Object.keys(data.codex).length} codex entries, ` +
    `${Object.keys(data.strings).length} strings, ${data.flags.length} story flags`;
  console.log(`validate-story: ${counts}. ${errors.length} error(s), ${warnings.length} warning(s).`);
  process.exitCode = errors.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.log('ERROR: ' + ((error && error.stack) || error));
    process.exitCode = 1;
  });
}
