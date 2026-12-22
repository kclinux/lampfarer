// The four villagers of Hearthglade: sprites `npc:<id>` for maren, brannoch, tindra and fenn.
// They face the viewer. args: { frame, idle }. frame = the same frames as the hero (0, standing, is the usual one).
// idle = the standing idle, which costs four cached paintings a villager and nothing per frame:
//   0 at rest, 1 a breath in (everything above the boots lifts 1 px), 2 a sway (the hem and the light
//   they hold shift 1 px: Maren's flame leans, Tindra's moth moves in its jar, Fenn's ember swells,
//   Brannoch shifts his hammer), 3 a blink.
// NPC_IDLE is one loop of it at 5 steps a second (6.4 s); start each villager at a different step.
// Anchor = where the figure stands (its collision center); the feet are 11 px below.
import { defineSprite } from '../../core/registry.js';
import { Paint } from '../paint.js';
import { Palette } from '../palette.js';
import { FIGURE, figure } from './_figure.js';

/** @typedef {import('./_figure.js').FigureSpec} FigureSpec */

/**
 * One loop of the standing idle, one entry per step at 5 steps a second: 0 rest, 1 breath, 2 sway, 3 blink.
 */
export const NPC_IDLE = Object.freeze([
  0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 3, 0, 0, 2, 2, 2, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 2, 2, 0, 0, 3, 0,
]);
/**
 * Defines a villager's sprite: their figure, facing the viewer, in the hero's frames and the standing idle.
 * @param {string} id the villager's id
 * @param {(look: typeof Palette.look, hearthglade: Readonly<Record<string, string>>) => FigureSpec} make their
 *   figure, from the creation colors and Hearthglade's palette
 */
function npc(id, make) {
  defineSprite(
    'npc:' + id,
    /** @satisfies {import('../sprites.js').SpriteDefinition<{ frame: number, idle: number }>} */ ({
      width: FIGURE.width,
      height: FIGURE.height,
      anchorX: FIGURE.anchorX,
      anchorY: FIGURE.anchorY,
      paint(ctx, width, height, args) {
        const spec = make(Palette.look, Palette.region('hearthglade'));
        spec.front = true;
        spec.frame = Number.isInteger(args.frame) ? args.frame : 0;
        spec.idle = args.idle === 1 || args.idle === 2 || args.idle === 3 ? args.idle : 0;
        figure(ctx, spec);
      },
    }),
  );
}
// Elder Maren: the last of the old Wardens. White hair up, a long shawl, her lantern on a staff.
npc('maren', (look, hearthglade) => ({
  cloak: Paint.mix(hearthglade.detail, hearthglade.base, 0.35),
  tunic: Paint.darken(hearthglade.light, 0.25),
  skin: look.skin[1],
  hair: look.hair[6],
  style: 2,
  gear: 'staff',
  trim: hearthglade.light,
}));
// Brannoch the smith: broad, bald, bearded, leather apron, hammer in hand.
npc('brannoch', (look, hearthglade) => ({
  cloak: look.cloak[6],
  tunic: Paint.darken(hearthglade.light, 0.3),
  apron: look.cloak[5],
  skin: look.skin[3],
  hair: look.hair[1],
  style: 4,
  beard: look.hair[1],
  build: 1,
  noCloak: true,
  gear: 'hammer',
  trim: Palette.ui.brass,
}));
// Tindra, who keeps the lantern-moths: a teal cloak, a long tail of red hair, a jar with a light in it.
npc('tindra', (look, hearthglade) => ({
  cloak: look.cloak[4],
  tunic: Paint.lighten(look.cloak[4], 0.45),
  skin: look.skin[0],
  hair: look.hair[3],
  style: 3,
  gear: 'jar',
  trim: hearthglade.light,
}));
// Fenn of the Ember Ring: a red cape, a headband, and the ring's staff.
npc('fenn', (look, hearthglade) => ({
  cloak: look.cloak[0],
  tunic: Paint.mix(Palette.ui.brass, hearthglade.light, 0.3),
  skin: look.skin[4],
  hair: look.hair[4],
  style: 0,
  cape: true,
  band: hearthglade.detail,
  gear: 'ringstaff',
  trim: Palette.ui.brassLight,
}));
