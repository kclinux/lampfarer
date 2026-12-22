// Debug helper for the game's art: __LF.extensions.gx. Debug build only. Used by the browser tests
// (tests/e2e/gfx.world.mjs). Nothing here runs unless a test calls it.
import { defineDebug } from '../../core/debug.js';
import { Registry } from '../../core/registry.js';
import { Renderer } from '../renderer.js';
import { Sprites } from '../sprites.js';
import { TextDraw } from '../text.js';
import { Particles } from '../particles.js';
import { Camera } from '../camera.js';
import { Hero } from '../../game/hero/hero.js';
import { Paint } from '../paint.js';
import { Palette } from '../palette.js';
import { Lights } from '../lights.js';

const labelStyle = { size: 12, color: '#ecdcb6', align: 'left', baseline: 'alphabetic' };
/** @typedef {import('../sprites.js').SpriteArgs} SpriteArgs */
/** @typedef {[string, SpriteArgs | null, number, number, number?, (boolean | number)?]} SheetItem [key, args, x, y, zoom, flip] */
/** @typedef {[string, number, number, number?, string?]} SheetLabel [text, x, y, size, color] */

/** The helpers under __LF.extensions.gx. */
const helpers = {
  /**
   * Draws a sheet straight onto the game canvas, in view space. spec: { bg, bands: [[x, y, w, h, color]],
   * items: [[key, args, x, y, zoom, flip]], labels: [[text, x, y, size, color]] }. Returns what it could not find.
   * @param {{ bg?: string, bands?: [number, number, number, number, string][], items?: SheetItem[],
   *   labels?: SheetLabel[] }} spec the sheet
   * @returns {string[]} the sprite keys it could not find
   */
  sheet(spec) {
    const ctx = Renderer.context,
      missing = [];
    Renderer.clear(spec.bg || '#16131c');
    for (const band of spec.bands || []) {
      ctx.fillStyle = band[4];
      ctx.fillRect(band[0], band[1], band[2], band[3]);
    }
    for (const item of spec.items || []) {
      if (!Sprites.has(item[0])) {
        missing.push(item[0]);
        continue;
      }
      const zoom = item[4] || 1;
      Sprites.drawTransformed(
        ctx,
        Sprites.get(item[0], item[1] || undefined),
        item[2],
        item[3],
        0,
        item[5] ? -zoom : zoom,
        zoom,
        1,
      );
    }
    for (const label of spec.labels || []) {
      labelStyle.size = label[3] || 12;
      labelStyle.color = label[4] || '#ecdcb6';
      TextDraw.draw(ctx, label[0], label[1], label[2], labelStyle);
    }
    return missing;
  },
  /**
   * Sprites over the frame that is on the canvas, in view space, each on a contact shadow.
   * items: [[key, args, x, y, zoom, flip]]. Shows figures the play code does not yet ask for.
   * @param {SheetItem[]} items the sprites
   * @returns {number} how many it was given
   */
  stamp(items) {
    const ctx = Renderer.context;
    Renderer.view();
    for (const item of items) {
      if (!Sprites.has(item[0])) continue;
      const zoom = item[4] || 1;
      Paint.shadow(ctx, item[2], item[3] + 11 * zoom, 12 * zoom, 5 * zoom, 0.5);
      Sprites.drawTransformed(
        ctx,
        Sprites.get(item[0], item[1] || undefined),
        item[2],
        item[3],
        0,
        item[5] ? -zoom : zoom,
        zoom,
        1,
      );
    }
    return items.length;
  },
  camera() {
    return { x: Camera.x, y: Camera.y };
  },
  snap() {
    Camera.snap();
    return true;
  }, // the camera on the hero at once (the room sweep moves the hero about)
  /**
   * Labels over the frame that is on the canvas, in view space. list: [[text, x, y, size, color]].
   * @param {SheetLabel[]} list the labels
   * @returns {number} how many it was given
   */
  labels(list) {
    const ctx = Renderer.context;
    Renderer.view();
    for (const label of list) {
      labelStyle.size = label[3] || 12;
      labelStyle.color = label[4] || '#ecdcb6';
      TextDraw.draw(ctx, label[0], label[1], label[2], labelStyle);
    }
    return list.length;
  },
  /**
   * Emits a preset in the world. Returns how many particles are alive afterwards.
   * @param {string} id the preset id
   * @param {number} x world x
   * @param {number} y world y
   * @param {{ dir?: number, scale?: number, color?: string | string[], count?: number } | null} [options] as Particles.emit takes
   * @returns {number} the live particles
   */
  emit(id, x, y, options) {
    Particles.emit(id, x, y, options || undefined);
    return Particles.count;
  },
  /**
   * A short light at a world point, as a shot or a lamp would carry (the proof strips use it to show a trail the way play does).
   * @param {number} x world x, px
   * @param {number} y world y, px
   * @param {number} reach reach, px
   * @param {number} [intensity] intensity (default 1)
   * @param {number} [duration] seconds (default 0.05)
   * @param {string} [color] CSS color (default the hero's gold)
   * @returns {number} the lights this frame
   */
  light(x, y, reach, intensity, duration, color) {
    Lights.flash(x, y, reach, color || Palette.hero.gold, intensity === undefined ? 1 : intensity, duration || 0.05);
    return Lights.count;
  },
  /**
   * Emits a preset count times, spread over the view.
   * @param {string} id the preset id
   * @param {number} count how many emits
   * @returns {number} the live particles
   */
  fill(id, count) {
    const camera = Camera;
    for (let i = 0; i < count; i++) {
      Particles.emit(id, camera.x + ((i * 97) % 900) - 450, camera.y + ((i * 61) % 500) - 250);
    }
    return Particles.count;
  },
  count() {
    return Particles.count;
  },
  load() {
    return Particles.load;
  }, // draw cost of the live particles, in points (budget: 1000 a frame)
  clear() {
    Particles.clear();
  },
  /**
   * Sets the weather.
   * @param {string | null} [id] a weather id, or 'none' or nothing for none
   */
  weather(id) {
    Particles.setWeather(id);
  },
  /**
   * Puts the hero in the middle of a tile.
   * @param {number} tileX tile column
   * @param {number} tileY tile row
   */
  place(tileX, tileY) {
    Hero.place(tileX * 40 + 20, tileY * 40 + 20);
  },
  /**
   * Every registered id of a type.
   * @param {string} type the type noun
   * @returns {string[]} the ids, sorted
   */
  ids(type) {
    return Registry.ids ? Registry.ids(type) : [];
  },
  /**
   * A copy of a particle preset.
   * @param {string} id the preset id
   * @returns {Record<string, unknown> | null} the preset, or null when there is none
   */
  spec(id) {
    const definition = Registry.get('fx', id);
    return definition ? Object.assign({}, definition) : null;
  },
};
/** @typedef {typeof helpers} ArtDebug The game art's drawing helpers, __LF.extensions.gx (DebugGroups) */

defineDebug('gx', helpers);
