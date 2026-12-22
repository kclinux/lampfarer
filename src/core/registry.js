// The registry (ARCHITECTURE 3.1): content registers itself with a defineX call when its module is imported, and the
// game looks it up by type and id. DOM-free. Registration order never matters; a duplicate id throws, and after
// Registry.lock() (at the end of boot) every defineX throws, so nothing can be added while the game runs.
import { Log } from './errors.js';

/**
 * A line of a dialogue (ARCHITECTURE 4.2).
 * @typedef {object} DialogueLine
 * @property {string} text the text, at most 140 characters
 * @property {string} [speaker] the speaker of this line, in place of the dialogue's
 * @property {string[]} [set] flags set when the line is shown
 * @property {{ text: string, to: string | null, set?: string[] }[]} [choice] on the last line only: 2 to 4 options,
 *   each with its text, the dialogue or screen it goes to (null ends), and the flags it sets
 * @property {string} [voice] a voice id
 */
/** @typedef {{ speaker: string, lines: DialogueLine[] }} DialogueDefinition a dialogue (ARCHITECTURE 4.2) */
/** @typedef {{ when: string, say: string }} TalkRule a talk rule: the dialogue said when the condition holds (4.2) */
/**
 * A quest or bounty (ARCHITECTURE 4.4).
 * @typedef {object} QuestDefinition
 * @property {'main' | 'side' | 'bounty'} kind its kind
 * @property {number} order its place in the journal
 * @property {string} start the condition that starts it
 * @property {{ done: string, reward?: import('../game/progress.js').Loot }[]} [steps] a quest's steps, in order: the
 *   condition that completes each, and what it pays
 * @property {{ event: 'enemy:dead' | 'node:break' | 'pot:break' | 'chest:open', match?: Record<string, string>,
 *   target: number }} [count] a counting bounty: the event, the payload fields it must match and how many it needs
 * @property {{ room: string }} [clean] a clean bounty: the room to clear without being hit
 * @property {import('../game/progress.js').Loot} [reward] paid when it completes
 */
/**
 * A codex entry (ARCHITECTURE 4.5).
 * @typedef {{ group: string, title: string, body: string, unlock?: string }} CodexEntry its group (a region id,
 *   'world', 'people' or 'foes'), title, text, and the condition that unlocks an entry that is not a tablet's
 */
/**
 * What each registry type holds (ARCHITECTURE 3.1): the definition its defineX call takes.
 * @typedef {object} RegistryDefinitions
 * @property {import('../world/objects.js').ObjectDefinition} object a world object type
 * @property {import('../game/entities.js').EntityDefinition} enemy an enemy kind
 * @property {import('../game/boss.js').BossDefinition} boss a boss
 * @property {import('../game/projectiles.js').ProjectileDefinition} projectile a projectile kind
 * @property {import('../game/hero/hero.js').ClassDefinition} class a hero class's behavior
 * @property {import('../game/stats.js').TalentMods} talent a talent
 * @property {import('../ui/ui.js').ScreenDefinition} screen a UI screen
 * @property {Partial<import('../ui/widgets.js').SkinDefinition>} skin the UI skin painters
 * @property {import('../gfx/sprites.js').SpriteDefinition} sprite a sprite painter
 * @property {import('../gfx/tilecache.js').TilesetDefinition} tileset a region's tileset
 * @property {import('../gfx/particles.js').FxSpec} fx a particle effect preset
 * @property {import('../gfx/particles.js').WeatherDefinition} weather a weather kind
 * @property {import('../gfx/panels.js').PanelDefinition} panel a cutscene painting
 * @property {import('../audio/sfx.js').SfxDefinition} sfx a sound effect
 * @property {import('../audio/music.js').Instrument} instrument an instrument of the fallback score
 * @property {import('../audio/music.js').TrackDefinition} track a fallback music track
 * @property {import('../audio/ambience.js').AmbienceDefinition} ambience an ambience bed
 * @property {import('../world/puzzle-core.js').RoomDefinition} room a room
 * @property {import('../game/cutscene.js').CutsceneDefinition} cutscene a cutscene
 * @property {DialogueDefinition} dialogue a dialogue
 * @property {TalkRule[]} talk a village character's talk rules
 * @property {QuestDefinition} quest a quest or bounty
 * @property {CodexEntry} codex a codex entry
 * @property {true} flag a declared story flag
 * @property {true} voice a narration file id
 * @property {string} str a player-facing string, under '<lang>:<key>'
 */
/** @typedef {keyof RegistryDefinitions} RegistryType a registry type noun */

const TYPES = [
  'object',
  'enemy',
  'boss',
  'projectile',
  'class',
  'talent',
  'screen',
  'skin',
  'sprite',
  'tileset',
  'fx',
  'weather',
  'panel',
  'sfx',
  'instrument',
  'track',
  'ambience',
  'room',
  'cutscene',
  'dialogue',
  'talk',
  'quest',
  'codex',
  'flag',
  'voice',
  'str',
];
const maps = new Map();
for (const type of TYPES) maps.set(type, new Map());
let locked = false;
const ID_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.:-]{0,79}$/;

/**
 * Adds a definition under a type and id.
 * @param {string} type the registry type
 * @param {string} id the id; checked against ID_PATTERN
 * @param {unknown} definition the definition
 * @throws {Error} when the registry is locked, the id is not valid or it is taken
 */
function put(type, id, definition) {
  if (locked) throw new Error('registry is locked: define' + type + '("' + id + '") came after boot');
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) throw new Error('bad ' + type + ' id: ' + String(id));
  const map = maps.get(type);
  if (map.has(id)) throw new Error('duplicate ' + type + ' id "' + id + '"');
  map.set(id, definition);
}
/**
 * Refuses a missing definition.
 * @param {unknown} definition the definition
 * @param {string} type the registry type, for the message
 * @param {string} id the id, for the message
 * @throws {Error} when definition is null or undefined
 */
function need(definition, type, id) {
  if (definition === null || definition === undefined) throw new Error(type + ' "' + id + '" has no definition');
}
/**
 * Adds every entry of an id-to-definition object under one type.
 * @param {string} type the registry type
 * @param {Record<string, unknown>} map id to definition
 * @param {string} what the calling function's name, for the message
 * @throws {Error} when map is not a plain object, or put refuses an entry
 */
function putMap(type, map, what) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) throw new Error(what + ' takes an object of id: value');
  for (const id of Object.keys(map)) put(type, id, map[id]);
}

/**
 * Registers a world object type.
 * @template [D=unknown]
 * @template {import('../world/puzzle-core.js').PuzzleRecord} [R=import('../world/puzzle-core.js').PuzzleRecord]
 * @param {string} type the type id, for example 'door'
 * @param {import('../world/objects.js').ObjectDefinition<D, R>} definition the object type's behavior and drawing
 *   (ARCHITECTURE 3.16); a type whose objects keep data says its shape with ObjectDefinition<its data>, and a type with
 *   a puzzle-core record says its kind as well
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineObject(type, definition) {
  need(definition, 'object', type);
  put('object', type, definition);
}
/**
 * Registers an enemy kind.
 * @template [D=unknown]
 * @param {string} kind the kind, one of ENEMY_KINDS
 * @param {import('../game/entities.js').EntityDefinition<D>} definition the enemy definition (ARCHITECTURE 3.17)
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineEnemy(kind, definition) {
  need(definition, 'enemy', kind);
  put('enemy', kind, definition);
}
/**
 * Registers a boss.
 * @template [D=unknown]
 * @param {string} kind the kind, one of BOSS_KINDS
 * @param {import('../game/boss.js').BossDefinition<D>} definition the boss definition (ARCHITECTURE 3.18)
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineBoss(kind, definition) {
  need(definition, 'boss', kind);
  put('boss', kind, definition);
}
/**
 * Registers a projectile kind.
 * @param {string} id the projectile id
 * @param {import('../game/projectiles.js').ProjectileDefinition} definition the projectile definition (ARCHITECTURE
 *   3.13)
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineProjectile(id, definition) {
  need(definition, 'projectile', id);
  put('projectile', id, definition);
}
/**
 * Registers a hero class's behavior.
 * @param {string} id the class id, one of CLASS_IDS
 * @param {import('../game/hero/hero.js').ClassDefinition} definition the class behavior (ARCHITECTURE 3.12)
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineClass(id, definition) {
  need(definition, 'class', id);
  put('class', id, definition);
}
/**
 * Registers a talent.
 * @param {string} id the talent id, one of TALENT_IDS
 * @param {import('../game/stats.js').TalentMods} definition the talent definition (ARCHITECTURE 3.14)
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineTalent(id, definition) {
  need(definition, 'talent', id);
  put('talent', id, definition);
}
/**
 * Registers a UI screen.
 * @template {Record<string, unknown>} [D=Record<string, unknown>]
 * @template {Record<string, unknown>} [P=Record<string, unknown>]
 * @param {string} id the screen id
 * @param {import('../ui/ui.js').ScreenDefinition<D, P>} definition the screen definition (ARCHITECTURE 3.19); a screen
 *   that keeps its own data or takes its own params says their shapes with ScreenDefinition<its data, its params>
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineScreen(id, definition) {
  need(definition, 'screen', id);
  put('screen', id, definition);
}
/**
 * Registers the UI skin painters; there is one skin.
 * @param {Partial<import('../ui/widgets.js').SkinDefinition>} definition the skin painters (ARCHITECTURE 3.19); one it
 *   leaves out falls back to the kernel's
 * @throws {Error} when the definition is null or undefined, a skin is already registered, or the registry is locked
 */
export function defineSkin(definition) {
  need(definition, 'skin', 'skin');
  put('skin', 'skin', definition);
}
/**
 * Registers a sprite painter.
 * @template {import('../gfx/sprites.js').SpriteArgs} A
 * @param {string} key the sprite key
 * @param {import('../gfx/sprites.js').SpriteDefinition<A>} definition the sprite definition (ARCHITECTURE 3.7); a
 *   painter whose args have fields of known types says so with SpriteDefinition<its args>
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineSprite(key, definition) {
  need(definition, 'sprite', key);
  put('sprite', key, definition);
}
/**
 * Registers a region's tileset.
 * @param {string} regionId the region id
 * @param {import('../gfx/tilecache.js').TilesetDefinition} definition the tileset definition (ARCHITECTURE 3.7)
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineTileset(regionId, definition) {
  need(definition, 'tileset', regionId);
  put('tileset', regionId, definition);
}
/**
 * Registers a particle effect preset.
 * @param {string} id the preset id
 * @param {import('../gfx/particles.js').FxSpec} spec the preset (ARCHITECTURE 3.8)
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineFx(id, spec) {
  need(spec, 'fx', id);
  put('fx', id, spec);
}
/**
 * Registers a weather kind.
 * @param {string} id the weather id, one of WEATHER_IDS
 * @param {import('../gfx/particles.js').WeatherDefinition} definition the weather definition (ARCHITECTURE 3.8)
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineWeather(id, definition) {
  need(definition, 'weather', id);
  put('weather', id, definition);
}
/**
 * Registers a cutscene painting.
 * @param {string} id the panel id, one of PANEL_IDS
 * @param {import('../gfx/panels.js').PanelDefinition} definition the painting's layers (ARCHITECTURE 3.7)
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function definePanel(id, definition) {
  need(definition, 'panel', id);
  put('panel', id, definition);
}
/**
 * Registers a sound effect.
 * @param {string} id the effect id
 * @param {import('../audio/sfx.js').SfxDefinition} definition the effect definition (ARCHITECTURE 3.10)
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineSfx(id, definition) {
  need(definition, 'sfx', id);
  put('sfx', id, definition);
}
/**
 * Registers an instrument of the fallback score.
 * @param {string} id the instrument id
 * @param {import('../audio/music.js').Instrument} fn plays one note: fn(ac, out, t, midi, len, velocity) (ARCHITECTURE
 *   3.10)
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineInstrument(id, fn) {
  need(fn, 'instrument', id);
  put('instrument', id, fn);
}
/**
 * Registers a fallback music track.
 * @param {string} id the track id, one of TRACK_IDS
 * @param {import('../audio/music.js').TrackDefinition} definition the track definition (ARCHITECTURE 3.10)
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineTrack(id, definition) {
  need(definition, 'track', id);
  put('track', id, definition);
}
/**
 * Registers an ambience bed.
 * @param {string} id the bed id, one of AMBIENCE_IDS
 * @param {import('../audio/ambience.js').AmbienceDefinition} definition the bed definition (ARCHITECTURE 3.10)
 * @throws {Error} when the id is not a valid id or is taken, the definition is null or undefined, or the registry
 *   is locked
 */
export function defineAmbience(id, definition) {
  need(definition, 'ambience', id);
  put('ambience', id, definition);
}
/**
 * Registers a room under its own id.
 * @param {import('../world/puzzle-core.js').RoomDefinition} definition the room object, registered under its `id` field
 *   (ARCHITECTURE 4.1)
 * @throws {Error} when definition is not an object, its id is not a valid id or is taken, or the registry is locked
 */
export function defineRoom(definition) {
  if (!definition || typeof definition !== 'object') throw new Error('defineRoom needs the room object');
  put('room', definition.id, definition);
}
/**
 * Registers a cutscene under its own id.
 * @param {import('../game/cutscene.js').CutsceneDefinition} definition the cutscene object, registered under its `id`
 *   field (ARCHITECTURE 4.3)
 * @throws {Error} when definition is not an object, its id is not a valid id or is taken, or the registry is locked
 */
export function defineCutscene(definition) {
  if (!definition || typeof definition !== 'object') throw new Error('defineCutscene needs the cutscene object');
  put('cutscene', definition.id, definition);
}
/**
 * Registers dialogues. Several files may each register some.
 * @param {Record<string, DialogueDefinition>} map dialogue id to dialogue (ARCHITECTURE 4.2)
 * @throws {Error} when map is not a plain object, an id is not valid or is taken, or the registry is locked
 */
export function defineDialogue(map) {
  putMap('dialogue', map, 'defineDialogue');
}
/**
 * Registers what village characters say, by character.
 * @param {Record<string, TalkRule[]>} map character id to talk rules (ARCHITECTURE 4.2)
 * @throws {Error} when map is not a plain object, an id is not valid or is taken, or the registry is locked
 */
export function defineNpcTalk(map) {
  putMap('talk', map, 'defineNpcTalk');
}
/**
 * Registers quests.
 * @param {Record<string, QuestDefinition>} map quest id to quest (ARCHITECTURE 4.4)
 * @throws {Error} when map is not a plain object, an id is not valid or is taken, or the registry is locked
 */
export function defineQuests(map) {
  putMap('quest', map, 'defineQuests');
}
/**
 * Registers codex entries.
 * @param {Record<string, CodexEntry>} map entry id to entry (ARCHITECTURE 4.5)
 * @throws {Error} when map is not a plain object, an id is not valid or is taken, or the registry is locked
 */
export function defineCodex(map) {
  putMap('codex', map, 'defineCodex');
}
/**
 * Registers player-facing strings of one language, each under the id '<lang>:<key>'.
 * @param {string} lang the language code, 'en' or 'en-gb' style
 * @param {Record<string, string>} map string key to text (ARCHITECTURE 3.20)
 * @throws {Error} when the language code is malformed, map is not an object, a value is not text, a key is taken, or
 *   the registry is locked
 */
export function defineStrings(lang, map) {
  if (typeof lang !== 'string' || !/^[a-z]{2}(-[a-z]{2})?$/.test(lang)) {
    throw new Error('defineStrings: bad language "' + lang + '"');
  }
  if (!map || typeof map !== 'object') throw new Error('defineStrings takes (lang, map)');
  for (const key of Object.keys(map)) {
    if (typeof map[key] !== 'string') throw new Error('string "' + key + '" is not text');
    put('str', lang + ':' + key, map[key]);
  }
}
/**
 * Declares story flag names, so a mistyped flag is caught.
 * @param {string[]} names dotted lowercase names ('a_b.c_d')
 * @throws {Error} when names is not an array, a name is malformed or taken, or the registry is locked
 */
export function defineFlags(names) {
  if (!Array.isArray(names)) throw new Error('defineFlags takes an array of names');
  for (const name of names) {
    if (typeof name !== 'string' || !/^[a-z0-9_]+(\.[a-z0-9_]+)*$/.test(name)) {
      throw new Error('bad flag name: ' + String(name));
    }
    put('flag', name, true);
  }
}
/**
 * Declares the narration file ids: the only names a voice file path may be built from (ARCHITECTURE 7.1, S7).
 * @param {string[]} ids ids of 1 to 40 characters from a-z, 0-9 and _
 * @throws {Error} when ids is not an array, an id is malformed or taken, or the registry is locked
 */
export function defineVoiceIds(ids) {
  if (!Array.isArray(ids)) throw new Error('defineVoiceIds takes an array of ids');
  for (const id of ids) {
    if (typeof id !== 'string' || !/^[a-z0-9_]{1,40}$/.test(id)) throw new Error('bad voice id: ' + String(id));
    put('voice', id, true);
  }
}

/** Looks up registered content by type and id. */
export const Registry = {
  /**
   * A definition, of the type its kind registers.
   * @template {RegistryType} K
   * @overload
   * @param {K} type the lowercase type noun: 'enemy', 'object', 'room', 'fx', ...
   * @param {string} id the id
   * @returns {RegistryDefinitions[K] | undefined} the definition, or undefined for an unknown id
   */
  /**
   * A definition. Each defineX stores the type its kind registers, which the overload above hands back.
   * @param {string} type the lowercase type noun
   * @param {string} id the id
   * @returns {unknown} the definition, or undefined for an unknown type or id
   */
  get(type, id) {
    const map = maps.get(type);
    return map ? map.get(id) : undefined;
  },
  /**
   * Whether a definition exists.
   * @param {string} type the type noun
   * @param {string} id the id
   * @returns {boolean} true when registered
   */
  has(type, id) {
    const map = maps.get(type);
    return map ? map.has(id) : false;
  },
  /**
   * Every id of a type.
   * @param {string} type the type noun
   * @returns {string[]} the ids, sorted; empty for an unknown type
   */
  ids(type) {
    const map = maps.get(type);
    return map ? [...map.keys()].sort() : [];
  },
  /**
   * How many definitions a type has.
   * @param {string} type the type noun
   * @returns {number} the count; 0 for an unknown type
   */
  count(type) {
    const map = maps.get(type);
    return map ? map.size : 0;
  },
  /**
   * The type nouns the registry knows.
   * @returns {string[]} a copy of the list
   */
  types() {
    return TYPES.slice();
  },
  /** Ends registration: the kernel calls it after boot, and every later defineX throws. */
  lock() {
    locked = true;
  },
  /**
   * Whether registration has ended.
   * @returns {boolean} true after lock()
   */
  get locked() {
    return locked;
  },
  /**
   * For unit tests: forgets every definition of one type, or of all types, and unlocks. Outside a debug build it
   * changes nothing and logs an error.
   * @param {string} [type] the type to forget; all types when absent
   * @testSeam
   */
  _testReset(type) {
    if (DEBUG) {
      locked = false;
      if (type) {
        const map = maps.get(type);
        if (map) map.clear();
      } else for (const map of maps.values()) map.clear();
    } else Log.error('Registry._testReset is for tests');
  },
};
