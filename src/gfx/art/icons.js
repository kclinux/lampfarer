// Icon sprites. ARCHITECTURE 3.7 and 3.19: `icon:<name>`, drawn by Widgets.icon, Widgets.cost, buttons and
// toasts. No args. 32 x 32, anchor in the middle; they are made to read at 18 px and up, on
// parchment and on the dark panel alike (every one carries its own outline).
// The architecture names no fixed list, so this is the set (ICON_NAMES below):
//   resources and pickups  glim resin glass ore core health key heart moth      (Widgets.cost uses the first five)
//   hero                   aether dash  emberwright gladewatch stonewarden  nova volley bulwark
//   relics, kindlings      kindle windstep prism  kindling_root kindling_glass kindling_cinder
//   gear slots             gear_focus gear_mantle gear_greaves gear_lantern
//   attributes             attr_might attr_vigor attr_swift attr_focus attr_luck
//   boons                  boon_kindled_heart boon_fleetfoot boon_deadeye boon_scavenger boon_aether_touched boon_second_wind
//   screens and marks      quest bounty hint map waystone tablet talent level smith ring save warn lock
//                          check cross options sound music skull
// Hero gold appears only where the icon shows the hero's own light (class, skill, relic of flame).
import { defineSprite } from '../../core/registry.js';
import { Paint } from '../paint.js';
import { Palette } from '../palette.js';
import { Bits, ink, stroke, rod, dab, drop, flame, shard, star, heart } from './_bits.js';
import { TAU } from '../../core/mathx.js';

/** @type {Record<string, (ctx: CanvasRenderingContext2D) => void>} icon name to its painter, in a 32 x 32 box */
const painters = {};
/**
 * A region's palette.
 * @param {string} id the region id
 * @returns {Readonly<Record<string, string>>} its colors
 */
function register(id) {
  return Palette.region(id);
}
function aetherColor() {
  return Paint.mix(register('glimmerdeep').light, register('glimmerdeep').accent, 0.55);
}
function wood() {
  return Palette.look.cloak[5];
}
function steel() {
  return Paint.mix(register('hollow').light, Palette.ui.parchment, 0.25);
}

// ---------------------------------------------------------------- shapes
/**
 * A ring, with its outline.
 * @param {CanvasRenderingContext2D} ctx the icon's context
 * @param {number} cx center x
 * @param {number} cy center y
 * @param {number} radius radius
 * @param {string} color color
 * @param {number} lineWidth line width
 */
function circle(ctx, cx, cy, radius, color, lineWidth) {
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, TAU);
  ctx.lineWidth = lineWidth + 2.4;
  ctx.strokeStyle = Paint.outlineOf(color);
  ctx.stroke();
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = color;
  ctx.stroke();
}
/**
 * A heater shield, inked and shaded.
 * @param {CanvasRenderingContext2D} ctx the icon's context
 * @param {number} cx center x
 * @param {number} cy center y
 * @param {number} width half its width
 * @param {number} height half its height
 * @param {string} color color
 */
function shield(ctx, cx, cy, width, height, color) {
  ctx.beginPath();
  ctx.moveTo(cx - width, cy - height);
  ctx.quadraticCurveTo(cx, cy - height * 1.25, cx + width, cy - height);
  ctx.quadraticCurveTo(cx + width * 1.05, cy + height * 0.35, cx, cy + height * 1.1);
  ctx.quadraticCurveTo(cx - width * 1.05, cy + height * 0.35, cx - width, cy - height);
  ctx.closePath();
  ink(ctx, color);
  ctx.save();
  ctx.clip();
  dab(ctx, cx + width * 0.6, cy + height * 0.3, width * 0.9, height * 1.1, Paint.darken(color, 0.3), 0.5);
  dab(ctx, cx - width * 0.5, cy - height * 0.55, width * 0.28, height * 0.4, Paint.lighten(color, 0.7), 0.7);
  ctx.restore();
}
/**
 * A boot, toe to the right.
 * @param {CanvasRenderingContext2D} ctx the icon's context
 * @param {number} cx center x
 * @param {number} cy center y
 * @param {string} color color
 */
function boot(ctx, cx, cy, color) {
  Paint.poly(
    ctx,
    [cx - 5, cy - 10, cx + 2, cy - 10, cx + 2, cy + 1, cx + 9, cy + 4, cx + 10, cy + 9, cx - 6, cy + 9],
    color,
    { shade: 0.3 },
  );
  stroke(ctx, Paint.darken(color, 0.45), 1.6, [cx - 6, cy + 9.4, cx + 10, cy + 9.4]);
  stroke(ctx, Paint.lighten(color, 0.4), 1.4, [cx - 5, cy - 6.5, cx + 2, cy - 6.5]);
}
/**
 * A feather with its quill and two barbs.
 * @param {CanvasRenderingContext2D} ctx the icon's context
 * @param {number} cx center x
 * @param {number} cy center y
 * @param {number} len half its length
 * @param {string} color color
 * @param {number} rotation rotation, radians
 */
function feather(ctx, cx, cy, len, color, rotation) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.beginPath();
  ctx.moveTo(0, -len);
  ctx.bezierCurveTo(len * 0.55, -len * 0.5, len * 0.45, len * 0.35, 0, len * 0.7);
  ctx.bezierCurveTo(-len * 0.45, len * 0.35, -len * 0.55, -len * 0.5, 0, -len);
  ctx.closePath();
  ink(ctx, color);
  stroke(ctx, Paint.darken(color, 0.45), 1.2, [0, -len * 0.8, 0, len]);
  stroke(ctx, Paint.darken(color, 0.3), 0.9, [0, -len * 0.3, len * 0.28, -len * 0.5]);
  stroke(ctx, Paint.darken(color, 0.3), 0.9, [0, len * 0.1, -len * 0.3, -len * 0.12]);
  ctx.restore();
}
/**
 * An arrow from (x0, y0) to its head at (x1, y1).
 * @param {CanvasRenderingContext2D} ctx the icon's context
 * @param {number} x0 tail x
 * @param {number} y0 tail y
 * @param {number} x1 head x
 * @param {number} y1 head y
 * @param {string} shaft the shaft's color
 * @param {string} head the head's color
 */
function arrow(ctx, x0, y0, x1, y1, shaft, head) {
  rod(ctx, shaft, 1.6, [x0, y0, x1, y1]);
  const angle = Math.atan2(y1 - y0, x1 - x0),
    cos = Math.cos(angle),
    sin = Math.sin(angle);
  Paint.poly(
    ctx,
    [
      x1 + cos * 4,
      y1 + sin * 4,
      x1 - cos * 2 - sin * 3,
      y1 - sin * 2 + cos * 3,
      x1 - cos * 2 + sin * 3,
      y1 - sin * 2 - cos * 3,
    ],
    head,
    { lineWidth: 1.2 },
  );
}
/**
 * A scroll: a sheet between two rolls.
 * @param {CanvasRenderingContext2D} ctx the icon's context
 * @param {string} color the sheet's color
 */
function scroll(ctx, color) {
  Paint.poly(ctx, [7, 6, 25, 6, 25, 25, 7, 25], color, { shade: 0.18, highlight: 0.1 });
  Paint.blob(ctx, 16, 6, 10.5, 2.6, Paint.lighten(color, 0.2), { lineWidth: 1.5 });
  Paint.blob(ctx, 16, 25.5, 10.5, 2.6, Paint.darken(color, 0.12), { lineWidth: 1.5 });
}
/**
 * Lines of writing, every other one a little shorter.
 * @param {CanvasRenderingContext2D} ctx the icon's context
 * @param {string} color color
 * @param {number} x0 left
 * @param {number} x1 right
 * @param {number[]} rows each line's y
 */
function lines(ctx, color, x0, x1, rows) {
  for (let i = 0; i < rows.length; i++) stroke(ctx, color, 1.4, [x0, rows[i], i % 2 ? x1 - 3 : x1, rows[i]]);
}
/**
 * A Kindling is the Everwick's flame in its Warden's color: the foot runs halfway to hero ember and
 * the core stays hero flame, so all three still read as the same fire (docs/LOOK.md).
 * @param {CanvasRenderingContext2D} ctx the icon's context
 * @param {string} color the Warden's color
 * @param {(ctx: CanvasRenderingContext2D) => void} base paints what the flame stands on
 */
function kindling(ctx, color, base) {
  Paint.glow(ctx, 16, 14, 15, color, 0.5);
  base(ctx);
  flame(ctx, 16, 22, 15, 20, color, Palette.hero.flame, Paint.mix(color, Palette.hero.ember, 0.5));
}

// ---------------------------------------------------------------- the painters
for (const item of ['glim', 'resin', 'glass', 'ore', 'core', 'health', 'key', 'heart', 'moth']) {
  painters[item] = function (ctx) {
    Bits[item](ctx, 16, 16, 1);
  };
}

painters.aether = function (ctx) {
  const color = aetherColor();
  Paint.glow(ctx, 16, 18, 14, color, 0.45);
  drop(ctx, 16, 19, 8, 15, color);
  star(ctx, 19, 20, 4, 1.1, 4, Paint.lighten(color, 0.85), 0, 0);
};
painters.dash = function (ctx) {
  boot(ctx, 17, 15, Palette.look.cloak[4]);
  const parchment = Palette.ui.parchment;
  rod(ctx, parchment, 1.6, [3, 9, 9, 9]);
  rod(ctx, parchment, 1.6, [2, 15, 8, 15]);
  rod(ctx, parchment, 1.6, [4, 21, 8, 21]);
};
painters.emberwright = function (ctx) {
  Paint.glow(ctx, 22, 8, 12, Palette.hero.gold, 0.6);
  rod(ctx, wood(), 3, [7, 26, 20, 11]);
  Paint.blob(ctx, 8, 25, 2.6, 2.6, Palette.ui.brassLight, { lineWidth: 1.2 });
  flame(ctx, 22, 13, 11, 13, Palette.hero.gold, Palette.hero.flame, Palette.hero.ember);
};
painters.gladewatch = function (ctx) {
  const bark = register('thornwood').midtone;
  ctx.beginPath();
  ctx.moveTo(10, 4);
  ctx.quadraticCurveTo(27, 16, 10, 28);
  ctx.lineWidth = 5.4;
  ctx.lineCap = 'round';
  ctx.strokeStyle = Paint.outlineOf(bark);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = Paint.lighten(bark, 0.15);
  ctx.stroke();
  stroke(ctx, Palette.ui.parchment, 1.1, [10, 4, 10, 28]);
  arrow(ctx, 5, 16, 24, 16, wood(), Palette.hero.gold);
};
painters.stonewarden = function (ctx) {
  const color = steel();
  Paint.poly(ctx, [9, 13, 23, 13, 24, 27, 8, 27], Paint.darken(color, 0.2), { shade: 0.3 });
  Paint.poly(ctx, [8, 6, 13, 5, 13, 14, 8, 14], color, { lineWidth: 1.5 });
  Paint.poly(ctx, [13, 4, 18, 4, 18, 14, 13, 14], color, { lineWidth: 1.5 });
  Paint.poly(ctx, [18, 5, 23, 6, 23, 14, 18, 14], color, { lineWidth: 1.5 });
  Paint.poly(ctx, [23, 15, 27, 13, 28, 19, 24, 21], color, { lineWidth: 1.5 });
  Paint.glow(ctx, 16, 20, 9, Palette.hero.gold, 0.7);
  star(ctx, 16, 20.5, 4.6, 2, 4, Palette.hero.gold, Math.PI / 4, 1.2);
};
painters.nova = function (ctx) {
  Paint.glow(ctx, 16, 16, 16, Palette.hero.gold, 0.6);
  star(ctx, 16, 16, 14, 6, 8, Palette.hero.ember, 0, 2);
  star(ctx, 16, 16, 9, 4, 8, Palette.hero.gold, Math.PI / 8, 0);
  Paint.blob(ctx, 16, 16, 3.4, 3.4, Palette.hero.flame, { outline: false, shade: 0, highlight: 0 });
};
painters.volley = function (ctx) {
  arrow(ctx, 6, 26, 11, 6, wood(), Palette.hero.gold);
  arrow(ctx, 9, 27, 21, 9, wood(), Palette.hero.gold);
  arrow(ctx, 12, 28, 27, 17, wood(), Palette.hero.gold);
};
painters.bulwark = function (ctx) {
  Paint.glow(ctx, 16, 16, 16, Palette.hero.gold, 0.45);
  shield(ctx, 16, 15, 9, 9, steel());
  circle(ctx, 16, 16, 13, Palette.hero.gold, 1.8);
  star(ctx, 16, 15, 4.5, 1.8, 4, Palette.hero.gold, 0, 1.2);
};
painters.kindle = function (ctx) {
  Paint.glow(ctx, 16, 13, 15, Palette.hero.gold, 0.6);
  rod(ctx, wood(), 3, [7, 27, 25, 23]);
  rod(ctx, wood(), 3, [8, 22, 24, 28]);
  flame(ctx, 16, 22, 15, 20, Palette.hero.gold, Palette.hero.flame, Palette.hero.ember);
};
painters.windstep = function (ctx) {
  const color = Paint.lighten(Palette.look.cloak[4], 0.35);
  feather(ctx, 18, 14, 13, color, 0.7);
  stroke(ctx, Paint.outlineOf(color), 3.6, [4, 24, 12, 26, 20, 24]);
  stroke(ctx, Palette.ui.parchment, 1.6, [4, 24, 12, 26, 20, 24]);
  stroke(ctx, Paint.outlineOf(color), 3.6, [6, 29, 13, 30]);
  stroke(ctx, Palette.ui.parchment, 1.6, [6, 29, 13, 30]);
};
painters.prism = function (ctx) {
  const color = register('glimmerdeep').detail;
  stroke(ctx, Palette.ui.parchment, 1.6, [2, 18, 13, 16]);
  for (let i = 0; i < 3; i++) stroke(ctx, Palette.group('ABC'[i]).color, 1.8, [19, 14 + i * 2, 30, 9 + i * 6]);
  Paint.poly(ctx, [16, 4, 26, 25, 6, 25], color, { highlight: 0.35 });
  ctx.beginPath();
  ctx.moveTo(16, 4);
  ctx.lineTo(14, 25);
  ctx.lineWidth = 1;
  ctx.strokeStyle = Paint.rgba(Paint.lighten(color, 0.8), 0.8);
  ctx.stroke();
};
painters.kindling_root = function (ctx) {
  const region = register('thornwood');
  kindling(ctx, Paint.mix(Palette.hero.gold, region.accent, 0.55), function () {
    rod(ctx, Paint.darken(region.midtone, 0.25), 3, [5, 27, 14, 23, 20, 27, 28, 24]);
    rod(ctx, Paint.darken(region.midtone, 0.25), 2.2, [10, 29, 16, 25, 23, 29]);
  });
};
painters.kindling_glass = function (ctx) {
  const region = register('glimmerdeep');
  kindling(ctx, Paint.mix(Palette.hero.flame, region.accent, 0.5), function () {
    shard(ctx, 8, 23, 6, 11, region.detail, -0.3);
    shard(ctx, 24, 23, 6, 11, region.detail, 0.3);
  });
};
painters.kindling_cinder = function (ctx) {
  const region = register('cinderforge');
  kindling(ctx, Paint.mix(Palette.hero.ember, region.accent, 0.5), function () {
    Paint.poly(ctx, [5, 28, 8, 22, 15, 21, 18, 26, 13, 30], region.midtone, { lineWidth: 1.5 });
    Paint.poly(ctx, [15, 29, 19, 22, 26, 23, 28, 28, 21, 30], Paint.darken(region.midtone, 0.2), { lineWidth: 1.5 });
  });
};
painters.gear_focus = function (ctx) {
  const color = aetherColor();
  rod(ctx, wood(), 3.4, [8, 27, 16, 17]);
  Paint.blob(ctx, 9, 26, 2.4, 2.4, Palette.ui.brassLight, { lineWidth: 1.2 });
  Paint.glow(ctx, 20, 11, 11, color, 0.5);
  shard(ctx, 20, 11, 10, 17, color, 0.35);
  Paint.poly(ctx, [13, 16, 18, 20, 16, 22, 11, 18], Palette.ui.brassLight, { lineWidth: 1.3 });
};
painters.gear_mantle = function (ctx) {
  const color = Palette.look.cloak[0];
  Paint.poly(ctx, [10, 6, 22, 6, 27, 14, 26, 27, 20, 25, 16, 28, 12, 25, 6, 27, 5, 14], color, { shade: 0.3 });
  Paint.poly(ctx, [10, 6, 22, 6, 20, 11, 16, 12, 12, 11], Paint.darken(color, 0.25), { lineWidth: 1.4 });
  stroke(ctx, Paint.darken(color, 0.35), 1.2, [16, 13, 16, 26]);
  Paint.blob(ctx, 16, 11.5, 2.2, 2.2, Palette.ui.brassLight, { lineWidth: 1.1, highlight: 0.4 });
};
painters.gear_greaves = function (ctx) {
  boot(ctx, 15, 16, Palette.look.cloak[5]);
  Paint.poly(ctx, [9, 5, 18, 5, 18, 12, 9, 12], steel(), { lineWidth: 1.5 });
  Paint.blob(ctx, 13.5, 8.5, 1.3, 1.3, Palette.ui.brassLight, { lineWidth: 0.8 });
};
painters.gear_lantern = function (ctx) {
  const brassLight = Palette.ui.brassLight;
  Paint.glow(ctx, 16, 18, 15, Palette.hero.gold, 0.6);
  circle(ctx, 16, 6.5, 3, brassLight, 1.6);
  Paint.poly(ctx, [10, 10, 22, 10, 24, 13, 8, 13], brassLight, { lineWidth: 1.5 });
  Paint.poly(ctx, [9, 13, 23, 13, 22, 26, 10, 26], Palette.hero.gold, { lineWidth: 1.5, shade: 0.1 });
  flame(ctx, 16, 25, 7, 10, Palette.hero.gold, Palette.hero.flame, Palette.hero.ember);
  rod(ctx, brassLight, 1.4, [9.5, 13, 10.5, 26]);
  rod(ctx, brassLight, 1.4, [22.5, 13, 21.5, 26]);
  Paint.poly(ctx, [8, 26, 24, 26, 22, 29, 10, 29], brassLight, { lineWidth: 1.5 });
};
painters.attr_might = function (ctx) {
  rod(ctx, wood(), 3.2, [9, 27, 19, 13]);
  ctx.save();
  ctx.translate(20, 11);
  ctx.rotate(-0.62);
  Paint.poly(ctx, [-9, -5, 9, -5, 9, 5, -9, 5], steel(), { shade: 0.3 });
  Paint.poly(ctx, [-9, -5, -5, -5, -5, 5, -9, 5], Paint.darken(steel(), 0.2), { lineWidth: 1.2 });
  ctx.restore();
};
painters.attr_vigor = function (ctx) {
  heart(ctx, 16, 16, 10.5, Paint.lighten(Palette.ui.danger, 0.1));
  Paint.poly(
    ctx,
    [14, 10, 18, 10, 18, 14, 22, 14, 22, 18, 18, 18, 18, 22, 14, 22, 14, 18, 10, 18, 10, 14, 14, 14],
    Palette.ui.parchment,
    { lineWidth: 1.3, shade: 0.1 },
  );
};
painters.attr_swift = function (ctx) {
  feather(ctx, 17, 15, 14, Paint.mix(Palette.ui.parchment, Palette.look.cloak[4], 0.35), 0.6);
  stroke(ctx, Paint.outlineOf(Palette.ui.parchment), 3.4, [3, 25, 11, 27]);
  stroke(ctx, Palette.ui.parchment, 1.5, [3, 25, 11, 27]);
};
painters.attr_focus = function (ctx) {
  const color = aetherColor();
  ctx.beginPath();
  ctx.moveTo(3, 16);
  ctx.quadraticCurveTo(16, 3, 29, 16);
  ctx.quadraticCurveTo(16, 29, 3, 16);
  ctx.closePath();
  ink(ctx, Palette.ui.parchment);
  Paint.blob(ctx, 16, 16, 6.2, 6.2, color, { highlight: 0.35, lineWidth: 1.5 });
  Paint.blob(ctx, 16, 16, 2.6, 2.6, Palette.ui.ink, { outline: false, shade: 0, highlight: 0 });
  dab(ctx, 14, 14, 1.3, 1.3, Paint.lighten(color, 0.9), 0.95);
};
painters.attr_luck = function (ctx) {
  const color = register('thornwood').midtone,
    tint = Paint.lighten(color, 0.2);
  rod(ctx, Paint.darken(color, 0.2), 1.8, [16, 17, 20, 29]);
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2;
    heart(ctx, 16 + Math.cos(angle) * 6.2, 15 + Math.sin(angle) * 6.2, 4.6, i === 2 ? tint : color);
  }
  Paint.blob(ctx, 16, 15, 1.6, 1.6, register('thornwood').detail, { lineWidth: 0.8 });
};
painters.boon_kindled_heart = function (ctx) {
  Paint.glow(ctx, 16, 10, 12, Palette.hero.gold, 0.5);
  heart(ctx, 16, 19, 9, Paint.lighten(Palette.ui.danger, 0.1));
  flame(ctx, 16, 13, 8, 12, Palette.hero.gold, Palette.hero.flame, Palette.hero.ember);
};
painters.boon_fleetfoot = function (ctx) {
  boot(ctx, 14, 16, Palette.look.cloak[5]);
  feather(ctx, 23, 10, 8, Palette.ui.parchment, 0.9);
};
painters.boon_deadeye = function (ctx) {
  circle(ctx, 16, 16, 11, Palette.ui.parchment, 2);
  circle(ctx, 16, 16, 6, Palette.ui.danger, 2);
  Paint.blob(ctx, 16, 16, 2.2, 2.2, Palette.ui.danger, { lineWidth: 1 });
  arrow(ctx, 29, 3, 19, 13, wood(), steel());
};
painters.boon_scavenger = function (ctx) {
  const color = Palette.look.cloak[5];
  Paint.blob(ctx, 16, 20, 10, 8.5, color, { shade: 0.3 });
  Paint.poly(ctx, [11, 13, 21, 13, 23, 7, 16, 9, 9, 7], Paint.lighten(color, 0.12), { lineWidth: 1.5 });
  rod(ctx, Palette.ui.brassLight, 1.6, [10.5, 13, 21.5, 13]);
  Bits.glim(ctx, 16, 21, 0.5);
};
painters.boon_aether_touched = function (ctx) {
  const color = aetherColor();
  Paint.glow(ctx, 16, 16, 15, color, 0.5);
  drop(ctx, 13, 20, 6.5, 13, color);
  star(ctx, 23, 10, 6.5, 1.8, 4, Paint.lighten(color, 0.6), 0, 1.2);
  star(ctx, 25, 23, 3.5, 1, 4, Paint.lighten(color, 0.6), 0, 1);
};
painters.boon_second_wind = function (ctx) {
  const color = Paint.lighten(Palette.look.cloak[4], 0.3);
  ctx.beginPath();
  ctx.arc(16, 16, 10.5, Math.PI * 0.2, Math.PI * 1.75);
  ctx.lineWidth = 5.6;
  ctx.lineCap = 'round';
  ctx.strokeStyle = Paint.outlineOf(color);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = color;
  ctx.stroke();
  Paint.poly(ctx, [19, 2, 28, 8.5, 18.5, 12.5], color, { lineWidth: 1.5 });
  heart(ctx, 16, 16.5, 5, Paint.lighten(Palette.ui.danger, 0.1));
};
painters.quest = function (ctx) {
  scroll(ctx, Palette.ui.parchment);
  lines(ctx, Palette.ui.dim, 11, 21, [11, 14.5, 18]);
  Paint.blob(ctx, 20, 21.5, 3.4, 3.4, Palette.ui.danger, { lineWidth: 1.2, highlight: 0.35 });
};
painters.bounty = function (ctx) {
  Paint.poly(ctx, [6, 6, 26, 6, 26, 26, 6, 26], wood(), { shade: 0.25 });
  Paint.poly(ctx, [10, 9, 23, 10, 22, 24, 9, 23], Palette.ui.parchment, { lineWidth: 1.3, shade: 0.15 });
  lines(ctx, Palette.ui.dim, 12.5, 20, [16, 19.5]);
  Paint.blob(ctx, 16, 11.5, 2.2, 2.2, Palette.ui.danger, { lineWidth: 1, highlight: 0.35 });
};
painters.hint = function (ctx) {
  const color = Palette.resource('glim');
  Paint.glow(ctx, 16, 14, 15, color, 0.5);
  ctx.beginPath();
  ctx.moveTo(10.5, 11.5);
  ctx.bezierCurveTo(10.5, 3, 22.5, 3, 22.5, 11);
  ctx.bezierCurveTo(22.5, 16, 16.5, 15, 16.5, 20.5);
  ctx.lineWidth = 6.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = Paint.outlineOf(color);
  ctx.stroke();
  ctx.lineWidth = 3.6;
  ctx.strokeStyle = color;
  ctx.stroke();
  Paint.blob(ctx, 16.5, 26.5, 2.6, 2.6, color, { lineWidth: 1.4, highlight: 0.3 });
};
painters.map = function (ctx) {
  const parchment = Palette.ui.parchment;
  Paint.poly(ctx, [4, 8, 12, 5, 12, 25, 4, 28], parchment, { lineWidth: 1.5, shade: 0.1 });
  Paint.poly(ctx, [12, 5, 20, 8, 20, 28, 12, 25], Paint.darken(parchment, 0.14), { lineWidth: 1.5, shade: 0.1 });
  Paint.poly(ctx, [20, 8, 28, 5, 28, 25, 20, 28], parchment, { lineWidth: 1.5, shade: 0.1 });
  stroke(ctx, Palette.ui.dim, 1.2, [7, 22, 10, 18, 14, 19, 17, 15]);
  ctx.save();
  ctx.translate(22, 13);
  ctx.rotate(Math.PI);
  drop(ctx, 0, 0, 3.4, 7, Palette.ui.danger);
  ctx.restore();
};
painters.waystone = function (ctx) {
  const region = register('hollow'),
    accent = register('hearthglade').accent;
  Paint.shadow(ctx, 16, 27, 12, 4, 0.5);
  Paint.poly(ctx, [10, 27, 9, 12, 13, 5, 19, 4, 23, 11, 23, 27], region.light, { shade: 0.32 });
  Paint.glow(ctx, 16, 15, 10, accent, 0.65);
  stroke(ctx, accent, 2, [16, 10, 16, 21]);
  stroke(ctx, accent, 2, [12.5, 13.5, 16, 10, 19.5, 13.5]);
  stroke(ctx, Paint.lighten(accent, 0.6), 0.9, [16, 11, 16, 20]);
};
painters.tablet = function (ctx) {
  const color = register('hollow').light;
  Paint.poly(ctx, [8, 28, 7, 9, 11, 4, 22, 4, 25, 8, 25, 28], color, { shade: 0.3 });
  lines(ctx, Paint.darken(color, 0.5), 11, 21.5, [10, 14, 18, 22]);
  stroke(ctx, Paint.darken(color, 0.45), 1, [25, 13, 21, 16, 22, 19]);
};
painters.talent = function (ctx) {
  const brassLight = Palette.ui.brassLight;
  rod(ctx, brassLight, 2, [16, 28, 16, 18, 8, 9]);
  rod(ctx, brassLight, 2, [16, 18, 24, 9]);
  Paint.blob(ctx, 16, 27, 3, 3, brassLight, { lineWidth: 1.3 });
  star(ctx, 8, 8.5, 5.5, 2.4, 5, Palette.ui.gold, 0, 1.4);
  star(ctx, 24, 8.5, 5.5, 2.4, 5, Palette.ui.parchment, 0, 1.4);
};
painters.level = function (ctx) {
  Paint.glow(ctx, 16, 16, 15, Palette.ui.gold, 0.45);
  star(ctx, 16, 16, 13, 5.6, 5, Palette.ui.gold, 0, 2);
  Paint.poly(ctx, [16, 9.5, 21, 15.5, 18, 15.5, 18, 21, 14, 21, 14, 15.5, 11, 15.5], Palette.ui.parchment, {
    lineWidth: 1.2,
    shade: 0.1,
  });
};
painters.smith = function (ctx) {
  const color = steel();
  Paint.poly(ctx, [3, 10, 25, 10, 29, 13, 23, 16, 20, 16, 20, 21, 25, 26, 7, 26, 12, 21, 12, 16, 7, 15], color, {
    shade: 0.32,
  });
  stroke(ctx, Paint.lighten(color, 0.6), 1.2, [6, 11.5, 23, 11.5]);
  const ember = register('cinderforge').accent;
  star(ctx, 24, 5, 3.6, 1, 4, ember, 0, 0);
  star(ctx, 18, 6, 2.2, 0.7, 4, ember, 0, 0);
};
painters.ring = function (ctx) {
  const ember = register('cinderforge').accent;
  Paint.glow(ctx, 16, 16, 16, ember, 0.45);
  ctx.save();
  ctx.translate(16, 18);
  ctx.scale(1, 0.62);
  circle(ctx, 0, 0, 12, Palette.ui.brassLight, 3);
  ctx.restore();
  flame(ctx, 6, 15, 6, 9, ember, Paint.lighten(ember, 0.7));
  flame(ctx, 26, 15, 6, 9, ember, Paint.lighten(ember, 0.7));
  flame(ctx, 16, 12, 7, 11, ember, Paint.lighten(ember, 0.7));
};
painters.save = function (ctx) {
  const color = Palette.look.cloak[2],
    parchment = Palette.ui.parchment;
  Paint.poly(ctx, [7, 7, 25, 5, 26, 25, 8, 27], parchment, { lineWidth: 1.5, shade: 0.15 });
  Paint.poly(ctx, [5, 6, 22, 4, 23, 24, 6, 26], color, { shade: 0.28 });
  stroke(ctx, Paint.lighten(color, 0.45), 1.2, [8.5, 7.5, 9.3, 24]);
  Paint.poly(ctx, [17, 4.5, 20, 4.2, 20.6, 15, 18.9, 13, 17.4, 15.2], Palette.ui.danger, { lineWidth: 1.1 });
  star(ctx, 14, 15, 4.4, 1.9, 4, Palette.ui.brassLight, 0, 1.2);
};
painters.warn = function (ctx) {
  Paint.poly(ctx, [16, 3, 29, 26, 3, 26], Palette.ui.gold, { shade: 0.2 });
  Paint.poly(ctx, [14.5, 10, 17.5, 10, 17, 19, 15, 19], Palette.ui.ink, { outline: false, shade: 0, highlight: 0 });
  Paint.blob(ctx, 16, 22.5, 1.7, 1.7, Palette.ui.ink, { outline: false, shade: 0, highlight: 0 });
};
painters.lock = function (ctx) {
  const brassLight = Palette.ui.brassLight;
  ctx.beginPath();
  ctx.moveTo(10.5, 15);
  ctx.lineTo(10.5, 11);
  ctx.arc(16, 11, 5.5, Math.PI, 0);
  ctx.lineTo(21.5, 15);
  ctx.lineWidth = 5.4;
  ctx.lineCap = 'butt';
  ctx.strokeStyle = Paint.outlineOf(steel());
  ctx.stroke();
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = steel();
  ctx.stroke();
  Paint.poly(ctx, [7, 14, 25, 14, 25, 28, 7, 28], brassLight, { shade: 0.3 });
  Paint.blob(ctx, 16, 19.5, 2.2, 2.2, Palette.ui.ink, { outline: false, shade: 0, highlight: 0 });
  Paint.poly(ctx, [15, 20, 17, 20, 17.6, 24.5, 14.4, 24.5], Palette.ui.ink, { outline: false, shade: 0, highlight: 0 });
};
painters.check = function (ctx) {
  const color = Paint.lighten(Palette.ui.good, 0.25);
  stroke(ctx, Paint.outlineOf(color), 7.5, [6, 17, 13, 24, 26, 8]);
  stroke(ctx, color, 4.6, [6, 17, 13, 24, 26, 8]);
  stroke(ctx, Paint.lighten(color, 0.5), 1.2, [7, 16, 13, 22, 25, 7.5]);
};
painters.cross = function (ctx) {
  const color = Paint.lighten(Palette.ui.danger, 0.1);
  stroke(ctx, Paint.outlineOf(color), 7.5, [8, 8, 24, 24]);
  stroke(ctx, Paint.outlineOf(color), 7.5, [24, 8, 8, 24]);
  stroke(ctx, color, 4.6, [8, 8, 24, 24]);
  stroke(ctx, color, 4.6, [24, 8, 8, 24]);
};
painters.options = function (ctx) {
  const brassLight = Palette.ui.brassLight,
    points = [];
  for (let i = 0; i < 16; i++) {
    const startAngle = (i * TAU) / 16 - 0.11,
      endAngle = (i * TAU) / 16 + 0.11 + (i % 2 ? 0 : 0),
      radius = i % 2 ? 9.5 : 13.5;
    points.push(
      16 + Math.cos(startAngle) * radius,
      16 + Math.sin(startAngle) * radius,
      16 + Math.cos(endAngle + 0.17) * radius,
      16 + Math.sin(endAngle + 0.17) * radius,
    );
  }
  Paint.poly(ctx, points, brassLight, { shade: 0.3 });
  Paint.blob(ctx, 16, 16, 4.4, 4.4, Paint.darken(Palette.ui.brass, 0.5), { lineWidth: 1.4, shade: 0, highlight: 0 });
};
painters.sound = function (ctx) {
  const brassLight = Palette.ui.brassLight;
  ctx.beginPath();
  ctx.moveTo(5, 24);
  ctx.quadraticCurveTo(9, 21, 9, 14);
  ctx.bezierCurveTo(9, 3, 23, 3, 23, 14);
  ctx.quadraticCurveTo(23, 21, 27, 24);
  ctx.closePath();
  ink(ctx, brassLight);
  ctx.save();
  ctx.clip();
  dab(ctx, 22, 18, 6, 10, Paint.darken(brassLight, 0.3), 0.5);
  dab(ctx, 12, 11, 1.6, 3.4, Paint.lighten(brassLight, 0.7), 0.8);
  ctx.restore();
  Paint.blob(ctx, 16, 27, 3, 2.6, Paint.darken(brassLight, 0.15), { lineWidth: 1.4 });
  Paint.blob(ctx, 16, 4.5, 2, 2, brassLight, { lineWidth: 1.2 });
};
painters.music = function (ctx) {
  const parchment = Palette.ui.parchment;
  rod(ctx, parchment, 2, [12, 24, 12, 7, 25, 4, 25, 21]);
  rod(ctx, parchment, 2.4, [12, 11, 25, 8]);
  ctx.save();
  ctx.translate(9, 24);
  ctx.rotate(-0.4);
  Paint.blob(ctx, 0, 0, 4.6, 3.4, parchment, { lineWidth: 1.6 });
  ctx.restore();
  ctx.save();
  ctx.translate(22, 21);
  ctx.rotate(-0.4);
  Paint.blob(ctx, 0, 0, 4.6, 3.4, parchment, { lineWidth: 1.6 });
  ctx.restore();
};
painters.skull = function (ctx) {
  const color = Paint.mix(Palette.ui.parchment, register('hollow').light, 0.4),
    dark = Palette.ui.ink;
  Paint.poly(ctx, [11, 20, 21, 20, 21, 27, 11, 27], Paint.darken(color, 0.12), { lineWidth: 1.6 });
  Paint.blob(ctx, 16, 13.5, 11, 10, color, { shade: 0.3 });
  Paint.blob(ctx, 11.5, 15, 3.2, 3.6, dark, { outline: false, shade: 0, highlight: 0 });
  Paint.blob(ctx, 20.5, 15, 3.2, 3.6, dark, { outline: false, shade: 0, highlight: 0 });
  Paint.poly(ctx, [16, 18, 17.5, 21.5, 14.5, 21.5], dark, { outline: false, shade: 0, highlight: 0 });
  stroke(ctx, dark, 1.1, [14, 23, 14, 27]);
  stroke(ctx, dark, 1.1, [18, 23, 18, 27]);
  Paint.glow(ctx, 11.5, 15, 3.6, register('hollow').accent, 0.8);
  Paint.glow(ctx, 20.5, 15, 3.6, register('hollow').accent, 0.8);
};

/**
 * Every icon name this file defines, in the order the painters are defined (sprite ids are `icon:<name>`).
 */
export const ICON_NAMES = Object.freeze(Object.keys(painters));

for (const name of ICON_NAMES) {
  defineSprite('icon:' + name, {
    width: 32,
    height: 32,
    anchorX: 16,
    anchorY: 16,
    paint(ctx, width, height, args, rng) {
      painters[name](ctx);
      Paint.grain(ctx, 0, 0, width, height, rng, 0.5);
    },
  });
}
