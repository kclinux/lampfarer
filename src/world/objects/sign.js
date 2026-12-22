// sign. A wooden signpost. E reads its line (room text, translatable through room.text) as a
// toast. A sign with `opens` ('board', 'ring', 'smith') stands for that place in the hub: E opens the
// screen of that name instead; screens are content, so if that one is not in the build the line is
// shown. The notice board, the Ember Ring's post and the forge sign are drawn as what they are.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
import { Flags } from '../../game/flags.js';
import { TAU } from '../../core/mathx.js';
import { sfx, frozenArgs, drawSprite, regionId, toast, openScreen, HALF, makeLight, flame } from './_common.js';

/** @type {Record<string, number>} */
/** @type {Record<string, number>} the screens a sign may open */
const OPENS = { board: 1, ring: 1, smith: 1 };

defineSprite(
  'obj:sign',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, opens: string }>} */ ({
    width: 48,
    height: 56,
    anchorX: 24,
    anchorY: 38,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        wood = Paint.mix(palette.midtone, palette.detail, 0.2),
        post = Paint.darken(wood, 0.25);
      if (args.opens === 'board') {
        Paint.poly(ctx, [8, 20, 12, 20, 12, 54, 8, 54], post);
        Paint.poly(ctx, [36, 20, 40, 20, 40, 54, 36, 54], post);
        Paint.poly(ctx, [3, 6, 45, 6, 45, 34, 3, 34], wood);
        const paper = Palette.ui.parchment;
        Paint.poly(ctx, [7, 10, 20, 9, 21, 22, 8, 23], paper, { lineWidth: 1, shade: 0.1 });
        Paint.poly(ctx, [24, 11, 38, 10, 39, 26, 25, 27], paper, { lineWidth: 1, shade: 0.1 });
        Paint.poly(ctx, [10, 24, 19, 24, 19, 32, 10, 32], Paint.darken(paper, 0.1), { lineWidth: 1, shade: 0.1 });
      } else if (args.opens === 'ring') {
        Paint.poly(ctx, [21, 14, 27, 14, 27, 54, 21, 54], post);
        ctx.beginPath();
        ctx.arc(24, 14, 11, 0, TAU);
        ctx.lineWidth = 4;
        ctx.strokeStyle = Palette.ui.brassLight;
        ctx.stroke();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = Paint.outlineOf(Palette.ui.brassLight);
        ctx.stroke();
      } else if (args.opens === 'smith') {
        Paint.poly(ctx, [21, 18, 27, 18, 27, 54, 21, 54], post);
        Paint.poly(ctx, [6, 8, 42, 8, 42, 26, 6, 26], wood);
        // an anvil burnt into the board
        ctx.fillStyle = Paint.darken(wood, 0.6);
        ctx.fillRect(15, 13, 18, 4);
        ctx.fillRect(20, 17, 8, 4);
        ctx.fillRect(16, 21, 16, 2);
      } else {
        Paint.poly(ctx, [21, 18, 27, 18, 27, 54, 21, 54], post);
        Paint.poly(ctx, [5, 8, 39, 8, 45, 17, 39, 26, 5, 26], wood);
        ctx.fillStyle = Paint.darken(wood, 0.45);
        ctx.fillRect(10, 14, 22, 1.5);
        ctx.fillRect(10, 19, 16, 1.5);
      }
      Paint.grain(ctx, 2, 4, 44, 50, rng, 1);
    },
  }),
);

// The Great Lantern of Hearthglade (docs/LOOK.md "The Great Lantern"). Dark (a cold lamp on its steps)
// until flag `boss.colossus.dead`; lit after it (the epilogue): glass filled gold to ember, the Everwick
// in its cradle, a wide warm glow with thin rays, and a real light over the square.
// hg_01's sign with id `great_lantern` is its plaque: `text` while dark, `textLit` once lit. The lantern stands on the 4x3 pillar block north
// of the sign (centered half a tile west, its steps ending on the sign's top edge), on a stone terrace
// that covers the block. It is drawn in the over layer: the tileset's pillars overhang the sorted layer.
const GREAT_LANTERN_HEIGHT = 216,
  GREAT_LANTERN_WIDTH = 206,
  GREAT_LANTERN_TERRACE = 134;
defineSprite('obj:great_lantern', {
  width: GREAT_LANTERN_WIDTH,
  height: GREAT_LANTERN_HEIGHT + 16,
  anchorX: GREAT_LANTERN_WIDTH / 2,
  anchorY: GREAT_LANTERN_HEIGHT + 6,
  paint(ctx, width, height, args, rng) {
    const hearthglade = Palette.region('hearthglade'),
      glimmerdeep = Palette.region('glimmerdeep'),
      cinderforge = Palette.region('cinderforge');
    const glassHeight = GREAT_LANTERN_HEIGHT,
      cx = width / 2,
      glassFootY = glassHeight + 6;
    /**
     * A height on the lantern as px down the sprite.
     * @param {number} fraction the share of the glass's height, from its foot
     * @returns {number} y, px
     */
    const atY = (fraction) => glassFootY - fraction * glassHeight;
    /**
     * A width on the lantern as px.
     * @param {number} fraction the share of the glass's height
     * @returns {number} px
     */
    const atX = (fraction) => fraction * glassHeight;
    const lit = args.lit === 1;
    const stone = Paint.mix(hearthglade.light, hearthglade.alternate, 0.3),
      brass = lit ? cinderforge.alternate : Paint.mix(cinderforge.alternate, glimmerdeep.base, 0.55),
      glass = Paint.mix(glimmerdeep.base, glimmerdeep.midtone, 0.35);
    const outline = { lineWidth: 2 };
    Paint.shadow(ctx, cx + 3, glassFootY + 2, atX(0.4), atX(0.4) * 0.4, 0.5);
    // the terrace: the top face of the plinth block, lighter, covering the tiles behind the steps
    const terraceWidth = atX(0.37) + 14; // a little wider than the steps: the tileset's pillars overhang their tiles
    Paint.poly(
      ctx,
      [
        cx - terraceWidth,
        glassFootY - GREAT_LANTERN_TERRACE,
        cx + terraceWidth,
        glassFootY - GREAT_LANTERN_TERRACE,
        cx + terraceWidth,
        atY(0.215),
        cx - terraceWidth,
        atY(0.215),
      ],
      Paint.lighten(stone, 0.12),
      { lineWidth: 2, highlight: 0 },
    );
    ctx.strokeStyle = Paint.darken(stone, 0.18);
    ctx.lineWidth = 1;
    for (let k = 1; k < 4; k++) {
      const stepY = glassFootY - GREAT_LANTERN_TERRACE + (k * (GREAT_LANTERN_TERRACE - atX(0.215))) / 4;
      ctx.beginPath();
      ctx.moveTo(cx - terraceWidth + 3, stepY);
      ctx.lineTo(cx + terraceWidth - 3, stepY);
      ctx.stroke();
    }
    // three steps and the plinth, top faces lighter
    const steps = [0.37, 0.31, 0.25];
    for (let i = 0; i < 3; i++) {
      const halfWidth = atX(steps[i]),
        y0 = atY(0.035 * (i + 1)),
        y1 = atY(0.035 * i);
      Paint.poly(
        ctx,
        [cx - halfWidth, y0, cx + halfWidth, y0, cx + halfWidth, y1, cx - halfWidth, y1],
        Paint.darken(stone, 0.12 * (2 - i) + 0.06),
        outline,
      );
      ctx.fillStyle = Paint.lighten(stone, 0.2);
      ctx.fillRect(cx - halfWidth + 1, y0 + 1, halfWidth * 2 - 2, 2);
    }
    const plinthHalf = atX(0.2);
    Paint.poly(
      ctx,
      [
        cx - plinthHalf,
        atY(0.215),
        cx + plinthHalf,
        atY(0.215),
        cx + plinthHalf,
        atY(0.105),
        cx - plinthHalf,
        atY(0.105),
      ],
      stone,
      outline,
    );
    // the small arched door, for scale
    const doorWidth = atX(0.03);
    ctx.beginPath();
    ctx.moveTo(cx - doorWidth, atY(0.105));
    ctx.lineTo(cx - doorWidth, atY(0.16));
    ctx.arc(cx, atY(0.16), doorWidth, Math.PI, 0);
    ctx.lineTo(cx + doorWidth, atY(0.105));
    ctx.closePath();
    ctx.fillStyle = Paint.darken(stone, 0.6);
    ctx.fill();
    // the plaque (the sign's text), on the plinth front over the sign's tile
    Paint.poly(
      ctx,
      [cx + atX(0.07), atY(0.19), cx + atX(0.17), atY(0.19), cx + atX(0.17), atY(0.13), cx + atX(0.07), atY(0.13)],
      Paint.mix(cinderforge.alternate, glimmerdeep.base, 0.3),
      { lineWidth: 1.5 },
    );
    // brass foot, a little wider than the glass
    Paint.poly(
      ctx,
      [cx - atX(0.18), atY(0.275), cx + atX(0.18), atY(0.275), cx + atX(0.19), atY(0.215), cx - atX(0.19), atY(0.215)],
      brass,
      outline,
    );
    // glass body, widening upward
    const bottomHalf = atX(0.155),
      topHalf = atX(0.188),
      glassBottomY = atY(0.275),
      glassTopY = atY(0.775);
    Paint.poly(
      ctx,
      [cx - topHalf, glassTopY, cx + topHalf, glassTopY, cx + bottomHalf, glassBottomY, cx - bottomHalf, glassBottomY],
      glass,
      {
        lineWidth: 2,
        highlight: 0,
      },
    );
    if (lit) {
      // filled with light, top to bottom gold, flame, ember (a gradient is fine here: the sprite is cached)
      const gradient = ctx.createLinearGradient(0, glassTopY, 0, glassBottomY);
      gradient.addColorStop(0, Palette.hero.gold);
      gradient.addColorStop(0.55, Palette.hero.flame);
      gradient.addColorStop(1, Palette.hero.ember);
      ctx.beginPath();
      ctx.moveTo(cx - topHalf + 1, glassTopY + 1);
      ctx.lineTo(cx + topHalf - 1, glassTopY + 1);
      ctx.lineTo(cx + bottomHalf - 1, glassBottomY - 1);
      ctx.lineTo(cx - bottomHalf + 1, glassBottomY - 1);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();
    }
    // two slanted sheen bars (dark glass only)
    if (!lit) ctx.fillStyle = Paint.rgba(Paint.lighten(glass, 0.6), 0.28);
    if (!lit) {
      ctx.beginPath();
      ctx.moveTo(cx - bottomHalf * 0.7, glassBottomY - 20);
      ctx.lineTo(cx - bottomHalf * 0.45, glassBottomY - 20);
      ctx.lineTo(cx - topHalf * 0.1, glassTopY + 20);
      ctx.lineTo(cx - topHalf * 0.35, glassTopY + 20);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - bottomHalf * 0.3, glassBottomY - 30);
      ctx.lineTo(cx - bottomHalf * 0.2, glassBottomY - 30);
      ctx.lineTo(cx + topHalf * 0.12, glassTopY + 34);
      ctx.lineTo(cx + topHalf * 0.02, glassTopY + 34);
      ctx.closePath();
      ctx.fill();
    }
    // the Everwick's chain and empty cradle
    ctx.strokeStyle = Paint.darken(brass, 0.2);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, glassTopY);
    ctx.lineTo(cx, atY(0.46));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 11, atY(0.46));
    ctx.quadraticCurveTo(cx, atY(0.42), cx + 11, atY(0.46));
    ctx.lineWidth = 2.5;
    ctx.stroke();
    if (lit) flame(ctx, cx, atY(0.44), glassHeight * 0.25, 0); // the Everwick, 0.25 high, standing in its cradle
    // ribs: corners, two thin uprights, two cross bars (nine panes)
    /**
     * One upright rib of the glass.
     * @param {number} fraction where across, -1 to 1
     * @param {number} lineWidth the line width
     */
    const ribAt = (fraction, lineWidth) => {
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(cx + fraction * bottomHalf, glassBottomY);
      ctx.lineTo(cx + fraction * topHalf, glassTopY);
      ctx.stroke();
    };
    ctx.strokeStyle = brass;
    ribAt(-1, 5);
    ribAt(1, 5);
    ribAt(-1 / 3, 2.5);
    ribAt(1 / 3, 2.5);
    for (let k = 1; k <= 2; k++) {
      const ringY = glassBottomY + ((glassTopY - glassBottomY) * k) / 3,
        halfWidth = bottomHalf + ((topHalf - bottomHalf) * k) / 3;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - halfWidth, ringY);
      ctx.lineTo(cx + halfWidth, ringY);
      ctx.stroke();
    }
    // collar and peaked cap with eaves, top cut flat
    const collarBottomY = atY(0.775),
      collarTopY = atY(0.81),
      eyeY = atY(0.83),
      topY = atY(0.945);
    Paint.poly(
      ctx,
      [
        cx - topHalf - 4,
        collarTopY,
        cx + topHalf + 4,
        collarTopY,
        cx + topHalf + 4,
        collarBottomY,
        cx - topHalf - 4,
        collarBottomY,
      ],
      Paint.darken(brass, 0.15),
      outline,
    );
    Paint.poly(
      ctx,
      [
        cx - atX(0.27),
        eyeY,
        cx - atX(0.04),
        topY,
        cx + atX(0.04),
        topY,
        cx + atX(0.27),
        eyeY,
        cx + atX(0.22),
        collarTopY,
        cx - atX(0.22),
        collarTopY,
      ],
      brass,
      { lineWidth: 2, highlight: 0.35 },
    );
    // carrying ring
    ctx.beginPath();
    ctx.arc(cx, atY(0.968), atX(0.03), 0, TAU);
    ctx.lineWidth = 3;
    ctx.strokeStyle = brass;
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = Paint.outlineOf(brass);
    ctx.stroke();
    Paint.grain(ctx, cx - atX(0.37), glassFootY - GREAT_LANTERN_TERRACE, atX(0.74), GREAT_LANTERN_TERRACE, rng, 1.5);
    Paint.grain(ctx, cx - topHalf, glassTopY, topHalf * 2, glassBottomY - glassTopY, rng, 0.5);
  },
});
const GREAT_LANTERN_DARK = Object.freeze({ lit: 0 }),
  GREAT_LANTERN_LIT = Object.freeze({ lit: 1 });
const LIT_FLAG = 'boss.colossus.dead';
// Lantern geometry for the glow layer, from the anchor (base center): glass center and half height.
const GREAT_LANTERN_GLASS_Y = -GREAT_LANTERN_HEIGHT * 0.525,
  GREAT_LANTERN_GLASS_RADIUS = GREAT_LANTERN_HEIGHT * 0.25;
/**
 * Whether the Great Lantern is lit: true once the colossus is dead.
 * @returns {boolean} true when lit
 */
export function lanternLit() {
  return Flags.get(LIT_FLAG);
}

/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ opens: string, sprite: Readonly<{ region: string, opens: string }>, lantern: boolean, glow: Light | null }} SignData a sign's own state, in sign.data */
defineObject(
  'sign',
  /** @satisfies {import('../objects.js').ObjectDefinition<SignData, import('../puzzle-core.js').StaticRecord>} */ ({
    init(sign) {
      const opens = typeof sign.params.opens === 'string' && OPENS[sign.params.opens] ? sign.params.opens : 'post',
        lantern = sign.params.id === 'great_lantern';
      sign.shadow = opens === 'board' ? 18 : 9;
      sign.shadowY = 12;
      sign.data = {
        opens,
        sprite: frozenArgs('sg|' + regionId(sign) + '|' + opens, { region: regionId(sign), opens }),
        lantern,
        glow: lantern ? makeLight(470, Palette.hero.gold, 1, 0.05) : null,
      };
      if (sign.data.lantern) {
        sign.cullR = GREAT_LANTERN_HEIGHT * 2;
        sign.shadow = 0;
      }
    },
    draw(ctx, sign) {
      if (!sign.data.lantern) drawSprite(ctx, sign.data.sprite, 'obj:sign', sign.rx, sign.ry);
    },
    update(sign) {
      if (sign.data.lantern) sign.light = lanternLit() ? sign.data.glow : null;
    },
    drawOver(ctx, sign) {
      if (!sign.data.lantern) return;
      const lit = lanternLit();
      drawSprite(
        ctx,
        lit ? GREAT_LANTERN_LIT : GREAT_LANTERN_DARK,
        'obj:great_lantern',
        sign.rx - HALF,
        sign.ry - HALF,
      );
    },
    // Lit: the glow (three times the body) and thin rays, in the additive layer under the lantern itself.
    drawGlow(ctx, sign) {
      if (!sign.data.lantern || !lanternLit()) return;
      const x = sign.rx - HALF,
        y = sign.ry - HALF + GREAT_LANTERN_GLASS_Y;
      Paint.glow(
        ctx,
        x,
        y,
        GREAT_LANTERN_GLASS_RADIUS * 3,
        Palette.hero.gold,
        0.45 + 0.05 * Math.sin(Renderer.time * 1.3),
      );
      Paint.glow(ctx, x, y, GREAT_LANTERN_GLASS_RADIUS * 1.4, Palette.hero.flame, 0.5);
      ctx.strokeStyle = Palette.hero.gold;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const angle = (k * Math.PI) / 4 + 0.2 + Renderer.time * 0.05,
          cos = Math.cos(angle),
          sin = Math.sin(angle);
        ctx.moveTo(x + cos * GREAT_LANTERN_GLASS_RADIUS * 1.2, y + sin * GREAT_LANTERN_GLASS_RADIUS * 1.2);
        ctx.lineTo(x + cos * GREAT_LANTERN_GLASS_RADIUS * 2.6, y + sin * GREAT_LANTERN_GLASS_RADIUS * 2.6);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    },
    prompt(sign) {
      return sign.data.opens === 'post' ? 'obj.prompt.read' : 'obj.prompt.' + sign.data.opens;
    },
    interact(sign, room) {
      if (sign.data.opens !== 'post' && openScreen(sign.data.opens)) return;
      // The Great Lantern's plaque reads its `textLit` line once the lantern is lit (room text, like `text`).
      const text = room.text(
        sign,
        sign.data.lantern && lanternLit() && typeof sign.params.textLit === 'string' ? 'textLit' : 'text',
      );
      if (!text) return;
      sfx('sign_read', sign);
      toast(text, 'info', true);
    },
  }),
);
