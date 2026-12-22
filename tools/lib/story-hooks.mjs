// The module hooks of the story checker (tools/validate-story.mjs): an import of core/registry.js from src/story/ or
// src/world/data/ loads the capture module below instead, so the checker reads exactly what each file registers.
// The hooks are plain functions that return what the next hook returns. So the same two serve Node's synchronous
// hooks (module.registerHooks, Node 22.15 and newer) and its older asynchronous ones (module.register), which give a
// promise from next. This module imports nothing: under module.register it is loaded on the hooks' own thread.

// The stand-in for core/registry.js: each define call is written down, with the file being loaded, in the checker's
// global record (globalThis.__lfStoryCapture, set by the checker before it imports a file).
const CAPTURE_SRC = `
const rec = (kind) => (...args) => {
  const C = globalThis.__lfStoryCapture;
  C.calls.push({ kind, args, file: C.current });
};
export const defineObject = rec('object'), defineEnemy = rec('enemy'), defineBoss = rec('boss'),
  defineProjectile = rec('projectile'), defineClass = rec('class'), defineTalent = rec('talent'),
  defineScreen = rec('screen'), defineSkin = rec('skin'), defineSprite = rec('sprite'),
  defineTileset = rec('tileset'), defineFx = rec('fx'), defineWeather = rec('weather'),
  definePanel = rec('panel'), defineSfx = rec('sfx'), defineInstrument = rec('instrument'),
  defineTrack = rec('track'), defineAmbience = rec('ambience'), defineRoom = rec('room'),
  defineCutscene = rec('cutscene'), defineDialogue = rec('dialogue'), defineNpcTalk = rec('npctalk'),
  defineQuests = rec('quests'), defineCodex = rec('codex'), defineStrings = rec('strings'),
  defineFlags = rec('flags'), defineVoiceIds = rec('voice'), defineDebug = rec('debug');
export const Registry = { get() {}, has() { return false; }, ids() { return []; }, lock() {} };
`;
const CAPTURE_URL = 'data:text/javascript,' + encodeURIComponent(CAPTURE_SRC);

// The hooks are typed as Node's synchronous ones; under module.register, next gives a promise of the same, which the
// hook hands back as it is.
/** @typedef {import('node:module').ResolveHookSync} ResolveHook */
/** @typedef {import('node:module').LoadHookSync} LoadHook */

/**
 * The resolve hook: core/registry.js, imported from a story or world data file, is the capture module.
 * @param {string} specifier what the import names
 * @param {Parameters<ResolveHook>[1]} context the importing module (parentURL) and the rest Node knows
 * @param {Parameters<ResolveHook>[2]} nextResolve the next hook
 * @returns {ReturnType<ResolveHook>} the capture module's address, or what the next hook gives
 */
export function resolve(specifier, context, nextResolve) {
  const parent = context.parentURL || '';
  if (/(^|\/)core\/registry\.js$/.test(specifier) && /\/src\/(story|world\/data)\//.test(parent)) {
    return { url: CAPTURE_URL, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

/**
 * The load hook: a game source under src/ is an ES module whatever a package.json near it says.
 * @param {string} url the module's address
 * @param {Parameters<LoadHook>[1]} context what Node knows of it so far (its format, if any)
 * @param {Parameters<LoadHook>[2]} nextLoad the next hook
 * @returns {ReturnType<LoadHook>} what the next hook gives
 */
export function load(url, context, nextLoad) {
  if (url.startsWith('file:') && /\/src\/.*\.js$/.test(url)) return nextLoad(url, { ...context, format: 'module' });
  return nextLoad(url, context);
}
