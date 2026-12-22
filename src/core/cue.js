// Cue: a seam between the core of the game (core, the graphics kernel, world, game) and the audio, UI, save,
// dialogue and cutscene modules. The core asks here, so it builds and runs without them; those modules bind the real
// functions at boot with Cue.bind(name, fn). An unbound cue does nothing. Content modules call Sfx, UI, Dialogue and
// Cutscene directly.
//
// Names and what binds them:
//   'sfx' (id, x, y)            audio: Sfx.play(id, { x, y })
//   'music' (trackId)           audio: Music.play          'ambience' (id)   audio: Ambience.play
//   'audio.update' ()           audio: Music.update and Ambience.update, once per play step
//   'toast' (text, kind)        UI: the toast line         'screen' (id, params)  UI: UI.open
//   'ui.step' ()                UI: UI.step, once per play step      'ui.draw' (g, alpha)   UI: layer 13
//   'save' (kind) -> bool       save: Save.write(Game.slot, kind)
//   'save.begin' (slot)         save: Save.begin(slot), when a new game takes the slot (State.newGame)
//   'cutscene' (id, done)       cutscene runner: Cutscene.play(id, { onDone: done }). Unbound: `done` runs at once
//   'dialogue.update' (unscaledDt), 'cutscene.update' (unscaledDt)     the runners, once per play step
//   'card' (title, subtitle, duration) cutscene runner: Cutscene.card, a name card over play (a boss met again, 3.18)
/**
 * The function bound to each cue name, as the list above describes it.
 * @typedef {{ sfx: (id: string, x?: number, y?: number) => void, music: (trackId?: string | null) => void,
 *   ambience: (id?: string | null) => void, 'audio.update': () => void, toast: (text: string, kind?: string) => void,
 *   screen: (id: string, params?: Record<string, unknown>) => void, 'ui.step': () => void,
 *   'ui.draw': (ctx: CanvasRenderingContext2D, alpha: number) => void,
 *   save: (kind: 'auto' | 'manual' | 'waystone') => boolean, 'save.begin': (slot: number) => void,
 *   cutscene: (id: string, done: () => void) => void, 'dialogue.update': (unscaledDt: number) => void,
 *   'cutscene.update': (unscaledDt: number) => void, card: (title: string, subtitle?: string, duration?: number) =>
 *   void }} CueFunctions
 */
/** @typedef {keyof CueFunctions} CueName a cue name */
/**
 * A bound function as the table keeps it. Written as a method, so that the function of any one cue fits (methods are
 * compared bivariantly, even under strictFunctionTypes); bind() checks each function against its own cue.
 * @typedef {{ cue(first?: unknown, second?: unknown, third?: unknown): unknown }['cue']} Bound
 */
/** @type {Partial<Record<string, Bound | null>>} the bound function of each cue name */
const table = Object.create(null);
/** The cues. Each does nothing while its name is unbound. */
export const Cue = {
  /**
   * Plays a sound effect.
   * @param {string} id the effect id
   * @param {number} [x] the world position it comes from, for panning
   * @param {number} [y] the world position it comes from
   */
  sfx(id, x, y) {
    const play = table.sfx;
    if (play) play(id, x, y);
  },
  /**
   * Shows a toast line.
   * @param {string} text the text, already translated
   * @param {string} [kind] the toast's look
   */
  toast(text, kind) {
    const show = table.toast;
    if (show) show(text, kind);
  },
  /**
   * Opens a UI screen.
   * @param {string} id the screen id
   * @param {Record<string, unknown>} [params] passed to the screen
   * @returns {boolean} true when a UI is bound to open it
   */
  screen(id, params) {
    const open = table.screen;
    if (open) {
      open(id, params);
      return true;
    }
    return false;
  },
  /**
   * Runs a cue by name with the arguments its function takes.
   * @template {CueName} K
   * @overload
   * @param {K} name the cue name (see the list above)
   * @param {...Parameters<CueFunctions[K]>} args the arguments, up to three
   * @returns {ReturnType<CueFunctions[K]> | undefined} what the bound function returns, or undefined when nothing is
   *   bound
   */
  /**
   * Runs any cue by name with up to three arguments.
   * @param {string} name the cue name (see the list above)
   * @param {unknown} [first] the first argument
   * @param {unknown} [second] the second argument
   * @param {unknown} [third] the third argument
   * @returns {unknown} what the bound function returns, or undefined when nothing is bound
   */
  run(name, first, second, third) {
    const bound = table[name];
    return bound ? bound(first, second, third) : undefined;
  },
  /**
   * Whether a cue has a function bound.
   * @param {CueName} name the cue name
   * @returns {boolean} true when bound
   */
  bound(name) {
    return typeof table[name] === 'function';
  },
  /**
   * Binds a cue's function; null unbinds it. Anything else is ignored.
   * @template {CueName} K
   * @param {K} name the cue name
   * @param {CueFunctions[K] | null} fn the function, or null
   */
  bind(name, fn) {
    if (typeof name === 'string' && (typeof fn === 'function' || fn === null)) table[name] = fn;
  },
};
