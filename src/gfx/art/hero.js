// The hero sprite. ARCHITECTURE 3.7: key `hero`, args { heroClass, cloak, skin, hair, style, frame, view }.
//   heroClass  'emberwright' (robe, Cinderwand) | 'gladewatch' (cape, quiver, Thornbow) |
//              'stonewarden' (broad, pauldrons, Rune Gauntlet). Anything else draws the emberwright.
//   cloak, skin, hair   indexes into Palette.look (wrapped, so a bad index still draws).
//   style  hair: 0 short, 1 long, 2 topknot, 3 hood up (wrapped at 4).
//   frame  0 idle, 1-4 walk cycle, 5 shoot, 6 dash, 7 hurt, 8 cast. Missing = 0.
//   view   0 or missing = from the side, 1 = from behind (walking up the screen),
//          2 = from the front (walking down the screen). Anything else draws the side view.
// The side view looks right; flip it for left. The other two may be flipped too: it moves the
// lantern and the weapon to the other side, as the side view's flip does. Anchor = the collision center; the feet are 11 px below.
// Each distinct args object is painted once and cached, so keep the args objects constant.
import { defineSprite } from '../../core/registry.js';
import { Paint } from '../paint.js';
import { Palette } from '../palette.js';
import { FIGURE, figure } from './_figure.js';

/**
 * An entry of a list by index, wrapping round either way; 0 for an index that is not a whole number.
 * @template T
 * @param {ReadonlyArray<T>} list the list, not empty
 * @param {number} wanted the index
 * @returns {T} the entry
 */
function pick(list, wanted) {
  const len = list.length,
    index = Number.isInteger(wanted) ? wanted : 0;
  return list[((index % len) + len) % len];
}

defineSprite(
  'hero',
  /** @satisfies {import('../sprites.js').SpriteDefinition<{ heroClass: string, cloak: number, skin: number, hair: number, style: number, frame: number, view: number }>} */ ({
    width: FIGURE.width,
    height: FIGURE.height,
    anchorX: FIGURE.anchorX,
    anchorY: FIGURE.anchorY,
    paint(ctx, width, height, args) {
      const look = Palette.look;
      const cloak = pick(look.cloak, args.cloak),
        style = Number.isInteger(args.style) ? ((args.style % 4) + 4) % 4 : 0;
      /** @type {import('./_figure.js').FigureSpec} */
      const spec = {
        cloak,
        skin: pick(look.skin, args.skin),
        hair: pick(look.hair, args.hair),
        style: style === 3 ? 0 : style,
        hood: style === 3 ? 1 : 0,
        frame: Number.isInteger(args.frame) ? args.frame : 0,
        view: args.view === 1 ? 1 : args.view === 2 ? 2 : 0,
        lantern: Palette.hero.gold,
        tunic: Paint.darken(cloak, 0.34),
        gear: 'wand',
        robe: true,
        trim: Palette.hero.ember,
      };
      if (args.heroClass === 'gladewatch') {
        spec.gear = 'bow';
        spec.robe = false;
        spec.cape = true;
        spec.tunic = look.cloak[5];
        spec.band = Paint.darken(cloak, 0.15);
        spec.trim = Palette.ui.brassLight;
      } else if (args.heroClass === 'stonewarden') {
        spec.gear = 'gauntlet';
        spec.robe = false;
        spec.build = 1;
        spec.tunic = look.cloak[6];
        spec.pauldrons = Palette.ui.brassLight;
        spec.trim = Palette.ui.brassLight;
      } else if (style === 3) spec.hood = 2;
      figure(ctx, spec);
    },
  }),
);
