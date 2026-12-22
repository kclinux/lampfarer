// Names the type check cannot see in the JavaScript sources (docs/STANDARDS.md 5): the two constants the build
// writes into every file, the build's virtual modules, the debug interface on window, and the older prefixed
// browser names the game falls back on. Types only: nothing here is built or shipped.

// Declared with var so that they are also properties of globalThis, where tools/lib/test-globals.mjs sets them for
// the unit tests.
/** True in the debug build (tools/build.mjs replaces the name in every file). */
declare var DEBUG: boolean;
/** The build's version text, with -debug in the debug build (tools/build.mjs). */
declare var BUILD: string;
/**
 * The debug build's test interface by its bare name (ARCHITECTURE 3.23; DebugApi in src/core/debug.js). It is the
 * interface itself, not optional: S16 allows the bare name only in debug-only files, and the tests and tools reach it
 * only inside the debug page. Declared const, not var, so that it is not also a property of globalThis in the type
 * check: there window.__LF keeps the type the Window interface below gives it, which says a page may have none.
 */
declare const __LF: import('../src/core/debug.js').DebugApi;

/** Every chosen content file, imported for its side effects only; it exports nothing (tools/content-plugin.mjs). */
declare module 'lf:content' {}
/** The later kernels that are present, in boot order (tools/content-plugin.mjs). */
declare module 'lf:kernels' {
  export const KERNELS: { install: () => void }[];
}
/** The debug interface in the debug build; null in a release build (tools/content-plugin.mjs). */
declare module 'lf:debug' {
  export const Debug: typeof import('../src/core/debug.js').Debug | null;
  export const gameDebug: typeof import('../src/game/play.debug.js').gameDebug | null;
}

interface Window {
  /** The debug build's test interface (ARCHITECTURE 3.23; DebugApi in src/core/debug.js); a release page has none. */
  __LF?: import('../src/core/debug.js').DebugApi;
  webkitAudioContext?: typeof AudioContext;
  webkitOfflineAudioContext?: typeof OfflineAudioContext;
}
interface Document {
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitFullscreenElement?: Element | null;
}
interface Element {
  webkitRequestFullscreen?: () => Promise<void> | void;
}
