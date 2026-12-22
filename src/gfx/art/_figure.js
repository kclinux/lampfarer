// Figure painter. The hero and the villagers are the same small cloaked figure with different
// clothes, hair and things in their hands. Not a content file (leading _).
//
// The figure is drawn in a 48 x 56 box with the feet on y = 48 and the collision center at (24, 37);
// the sprite adds a margin around that box for glows and long things, and its anchor is that center.
// Three views. Side (the default): the figure looks right; the kernel flips it for left. `view: 1`:
// from behind, walking up the screen. `view: 2`: from the front, walking down the screen, both eyes
// on the viewer, the weapon hand forward. The lantern stays on the same side of the sprite in all
// three, so a flip treats them alike. (`front` alone is the villagers' standing front view.)
// Poses are picked with a frame number f (see POSE and POSE_UPRIGHT below); bob, lean and squash are for draw time.
import { Paint } from '../paint.js';
import { Palette } from '../palette.js';
import { TAU } from '../../core/mathx.js';

/**
 * Sprite box of the figure: width, height and the anchor (the collision center).
 */
export const FIGURE = Object.freeze({ width: 68, height: 68, anchorX: 34, anchorY: 45 });
const BOX_LEFT = 10,
  BOX_TOP = 8; // where the 48 x 56 drawing box sits in the sprite: room for glows
// f: 0 idle, 1-4 walk cycle, 5 shoot, 6 dash, 7 hurt, 8 cast (skill).
// lx, ly, rx, ry = boot offsets; bob = body lift; lean = shoulder shift; sway = cloak hem shift;
// arm = what the main hand does: 0 rest, 1 forward, 2 raised, 3 thrown back.
const POSE = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [-3, 0, 3.5, -1.6, -1, 0.7, -1.6, 0],
  [-1, -1.2, 1, 0, 0, 0.3, -0.4, 0],
  [3.5, -1.6, -3, 0, -1, 0.7, 1.6, 0],
  [1, 0, -1, -1.2, 0, 0.3, 0.4, 0],
  [-1.5, 0, 2, 0, 0, -1, -1.2, 1],
  [-4.5, -1, 5, -2.2, 1, 3.4, -5, 3],
  [2.5, 0, -2, -0.6, 1, -2.4, 3, 3],
  [-0.5, 0, 0.5, 0, -1.2, 0, 0.8, 2],
];
/**
 * Number of pose frames (f runs from 0 to FIGURE_FRAMES - 1).
 */
export const FIGURE_FRAMES = POSE.length;
// The same nine frames for the two upright views (from the front and from behind).
// lx, ly, rx, ry = boot offsets (the boot lower on the screen is the nearer one); bob; nod = how far
// the head tips the way the figure faces; sway = hem and lantern swing; arm as above; flare = how
// far the cloak is thrown out (dash, hurt).
const POSE_UPRIGHT = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [-0.5, 2, 0.5, -2.6, -1, 0.4, -1.4, 0, 0],
  [0, -0.5, 0, 0.3, 0, 0, -0.4, 0, 0],
  [-0.5, -2.6, 0.5, 2, -1, 0.4, 1.4, 0, 0],
  [0, 0.3, 0, -0.5, 0, 0, 0.4, 0, 0],
  [-1.2, 0.4, 1.2, 0.4, 0, 1, 0, 1, 0],
  [-1.6, -1.6, 1.6, 1.8, 1, 2.2, 0, 3, 1],
  [-2.4, 0, 2.4, -0.6, 1, -1.6, 0, 3, 0.45],
  [-0.5, 0, 0.5, 0, -1.2, -0.6, 0, 2, 0],
];
/**
 * How a figure looks and stands (figure()). Colors are hex.
 * @typedef {object} FigureSpec
 * @property {string} cloak the cloak
 * @property {string} tunic the tunic
 * @property {string} skin the skin
 * @property {string} hair the hair
 * @property {number} [frame] the frame, as the hero's (0 standing, and when left out)
 * @property {number} [style] 0 short, 1 long, 2 topknot, 3 tail, 4 bald
 * @property {number} [idle] the standing idle: 0 rest, 1 breath, 2 sway, 3 blink
 * @property {number} [view] 0 the side view, 1 from behind, 2 facing the viewer, upright
 * @property {boolean} [front] facing the viewer
 * @property {number} [build] 0 slight, 1 broad
 * @property {number} [hood] 0 none, 1 round, 2 pointed
 * @property {boolean} [cape] a short cloak
 * @property {boolean} [noCloak] no cloak at all
 * @property {boolean} [robe] a long tunic
 * @property {string} [beard] the beard
 * @property {string} [band] a headband
 * @property {string} [pauldrons] pauldrons
 * @property {string} [apron] an apron
 * @property {string | null} [lantern] the hand lantern's light, or none
 * @property {'wand' | 'bow' | 'gauntlet' | 'staff' | 'hammer' | 'jar' | 'ringstaff' | null} [gear] what the other hand
 *   holds
 * @property {string} [trim] the trim (default brass)
 */
const SMALL = { shade: 0.26, highlight: 0.18, lineWidth: 1.4 };
const PART = { shade: 0.28, highlight: 0.18, lineWidth: 1.6 };
const FLAT = { shade: 0, highlight: 0, lineWidth: 1.3 };

/**
 * A straight stick with its outline and round ends.
 * @param {CanvasRenderingContext2D} ctx the sprite's context
 * @param {string} color color
 * @param {number} lineWidth line width
 * @param {number} x0 start x
 * @param {number} y0 start y
 * @param {number} x1 end x
 * @param {number} y1 end y
 */
function stick(ctx, color, lineWidth, x0, y0, x1, y1) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = Paint.outlineOf(color);
  ctx.lineWidth = lineWidth + 2;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

/**
 * The hand lantern, hung from its ring at lanternX, lanternY (the middle of its glass), with the hand that holds it.
 * @param {CanvasRenderingContext2D} ctx the sprite's context
 * @param {number} lanternX x
 * @param {number} lanternY y
 * @param {string} light the lantern's light
 * @param {string} skin the hand's color
 */
function lantern(ctx, lanternX, lanternY, light, skin) {
  const brass = Palette.ui.brassLight,
    dark = Paint.outlineOf(Palette.ui.brass);
  Paint.glow(ctx, lanternX, lanternY, 15, light, 0.55);
  ctx.lineCap = 'round';
  ctx.strokeStyle = dark;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(lanternX, lanternY - 5.6, 2.2, Math.PI, 0);
  ctx.stroke(); // the carrying ring
  ctx.strokeStyle = brass;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(lanternX - 4.2, lanternY - 3.4);
  ctx.lineTo(lanternX, lanternY - 6.2);
  ctx.lineTo(lanternX + 4.2, lanternY - 3.4);
  ctx.closePath();
  ctx.fill(); // peaked cap
  ctx.fillRect(lanternX - 3.4, lanternY - 3.6, 6.8, 8.2);
  ctx.fillStyle = light;
  ctx.fillRect(lanternX - 2.3, lanternY - 2.4, 4.6, 5.4);
  ctx.fillStyle = Palette.hero.flame;
  ctx.beginPath();
  ctx.moveTo(lanternX + 0.2, lanternY - 1.9);
  ctx.quadraticCurveTo(lanternX + 1.7, lanternY + 1, lanternX, lanternY + 2.3);
  ctx.quadraticCurveTo(lanternX - 1.7, lanternY + 1, lanternX + 0.2, lanternY - 1.9);
  ctx.fill();
  ctx.fillStyle = brass;
  ctx.beginPath();
  ctx.moveTo(lanternX - 3.3, lanternY - 3.3);
  ctx.lineTo(lanternX, lanternY - 5.4);
  ctx.lineTo(lanternX + 3.3, lanternY - 3.3);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(lanternX - 3, lanternY + 3.2, 6, 1.2);
  Paint.blob(ctx, lanternX, lanternY - 7.6, 2.3, 2.2, skin, SMALL); // the hand on the ring
}

/**
 * Paints the figure into its sprite box.
 * @param {CanvasRenderingContext2D} ctx the sprite's context
 * @param {FigureSpec} spec { cloak, tunic, skin, hair, style (0 short, 1 long, 2 topknot, 3 tail, 4 bald), f,
 *   view, front, build (0 slight, 1 broad), hood (0 none, 1 round, 2 pointed), cape (short cloak), noCloak, beard, band
 *   (hex: a headband), pauldrons (hex), lantern (hex or null), gear, trim (hex) }. gear: 'wand' | 'bow' | 'gauntlet' |
 *   'staff' | 'hammer' | 'jar' | 'ringstaff' | null
 */
export function figure(ctx, spec) {
  ctx.save();
  ctx.translate(BOX_LEFT, BOX_TOP);
  if (spec.view === 1 || spec.view === 2) upright(ctx, spec);
  else body(ctx, spec);
  ctx.restore();
}
/**
 * The figure in the side view, or facing the viewer with spec.front.
 * @param {CanvasRenderingContext2D} ctx the sprite's context, its origin moved to the figure's box
 * @param {FigureSpec} spec the figure
 */
function body(ctx, spec) {
  const pose = POSE[spec.frame || 0] || POSE[0];
  // idle (the villagers' standing frames, see villagers.js): 1 a breath in (everything above the boots
  // lifts 1 px), 2 a sway (the hem and the held light shift 1 px), 3 a blink. 0 is the plain frame.
  const idle = (spec.idle || 0) | 0,
    swaying = idle === 2 ? 1 : 0;
  const bodyY = pose[4] - (idle === 1 ? 1 : 0),
    lean = spec.front ? 0 : pose[5],
    sway = pose[6] + swaying,
    arm = pose[7];
  const cx = 24 + lean * 0.5,
    headX = 24 + lean + (spec.front ? 0 : 0.6),
    headY = 17 + bodyY;
  const buildWidth = spec.build === 1 ? 1.8 : 0;
  const cloak = spec.cloak,
    cloakShadow = Paint.darken(cloak, 0.28),
    trim = spec.trim || Palette.ui.brassLight;
  const boot = Paint.darken(Palette.ui.brass, 0.5);
  const hem = spec.cape ? 37 : 44;

  // --- behind the body
  if (!spec.noCloak) {
    Paint.poly(
      ctx,
      [
        cx - 9 - buildWidth,
        25 + bodyY,
        cx + 9 + buildWidth,
        25 + bodyY,
        cx + 11 + buildWidth - sway,
        hem - 1,
        cx + 5 - sway * 1.3,
        hem + 1.5,
        cx - 2 - sway * 1.4,
        hem,
        cx - 8 - sway * 1.2,
        hem + 2,
        cx - 12 - buildWidth - sway,
        hem - 0.5,
      ],
      cloakShadow,
      PART,
    );
  }
  if (spec.gear === 'bow') {
    // quiver on the back
    Paint.poly(
      ctx,
      [cx - 12, 31 + bodyY, cx - 9, 18 + bodyY, cx - 5, 19 + bodyY, cx - 8, 32 + bodyY],
      Paint.darken(Palette.ui.brass, 0.2),
      SMALL,
    );
    stick(ctx, Palette.ui.parchment, 1, cx - 8.5, 18 + bodyY, cx - 8, 13.5 + bodyY);
    stick(ctx, Palette.ui.parchment, 1, cx - 6, 18.5 + bodyY, cx - 4.6, 14.5 + bodyY);
  }
  if (spec.style === 1 && !spec.hood) {
    Paint.blob(ctx, headX - (spec.front ? 0 : 3.6), headY + 6.5, spec.front ? 9.6 : 6.4, 8.4, spec.hair, SMALL);
  }

  // --- boots, body, belt
  Paint.blob(ctx, 20.5 + pose[0], 46.4 + pose[1], 3.9, 2.7, boot, SMALL);
  Paint.blob(ctx, 27.5 + pose[2], 46.4 + pose[3], 3.9, 2.7, boot, SMALL);
  Paint.blob(ctx, cx, (spec.robe ? 35 : 33.6) + bodyY, 7.4 + buildWidth, spec.robe ? 11 : 9.6, spec.tunic, PART);
  ctx.fillStyle = Paint.outlineOf(trim);
  ctx.fillRect(cx - 6.8 - buildWidth, 35.4 + bodyY, 13.6 + buildWidth * 2, 3);
  ctx.fillStyle = trim;
  ctx.fillRect(cx - 6.2 - buildWidth, 36 + bodyY, 12.4 + buildWidth * 2, 1.8);
  if (spec.apron) {
    Paint.poly(
      ctx,
      [cx - 5, 30 + bodyY, cx + 5, 30 + bodyY, cx + 6, 43 + bodyY, cx - 6, 43 + bodyY],
      spec.apron,
      SMALL,
    );
  }
  // --- the cloak's front edges and the mantle over the shoulders
  if (!spec.noCloak) {
    Paint.poly(
      ctx,
      [
        cx - 9.5 - buildWidth,
        25 + bodyY,
        cx - 4.5,
        25 + bodyY,
        cx - 6.5 - sway * 0.6,
        hem - 2,
        cx - 12 - buildWidth - sway,
        hem - 0.5,
      ],
      cloak,
      PART,
    );
    if (!spec.front) {
      Paint.poly(
        ctx,
        [
          cx + 6,
          25 + bodyY,
          cx + 9.5 + buildWidth,
          25 + bodyY,
          cx + 11 + buildWidth - sway,
          hem - 1,
          cx + 8 - sway * 0.6,
          hem - 2.5,
        ],
        cloak,
        PART,
      );
    } else {
      Paint.poly(
        ctx,
        [
          cx + 4.5,
          25 + bodyY,
          cx + 9.5 + buildWidth,
          25 + bodyY,
          cx + 12 + buildWidth - sway,
          hem - 0.5,
          cx + 6.5 - sway * 0.6,
          hem - 2,
        ],
        cloak,
        PART,
      );
    }
  }
  if (!spec.noCloak) {
    Paint.blob(ctx, cx, 26 + bodyY, 9.8 + buildWidth, 4.2, cloak, PART);
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.arc(cx + (spec.front ? 0 : 1.5), 28.2 + bodyY, 1.7, 0, TAU);
    ctx.fill();
  }
  if (spec.pauldrons) {
    Paint.blob(ctx, cx - 8.6 - buildWidth, 25.4 + bodyY, 4.8, 3.8, spec.pauldrons, SMALL);
    Paint.blob(ctx, cx + 8.6 + buildWidth, 25.4 + bodyY, 4.8, 3.8, spec.pauldrons, SMALL);
  }
  // --- the hand lantern: the hero's own light, and the thing that says "hero" (docs/LOOK.md).
  // Carried by its ring in the off hand, out in front of the cloak; the other hand has the weapon.
  if (spec.lantern) lantern(ctx, cx - 10 - buildWidth - sway * 0.5, 39.5 + bodyY, spec.lantern, spec.skin);

  // --- head
  const profileShift = spec.front ? 0 : 0.9;
  if (spec.hood) {
    if (spec.hood === 2) {
      Paint.poly(
        ctx,
        [headX - 6, headY - 8.5, headX - 12.5 - sway * 0.6, headY - 13.5, headX - 9.5, headY - 2],
        cloak,
        SMALL,
      );
    }
    Paint.blob(ctx, headX - profileShift * 1.4, headY - 0.4, 10.2, 10.3, cloak, PART);
  } else if (spec.style !== 4) {
    Paint.blob(ctx, headX - profileShift * 1.6, headY - 0.8, 9.3, 9.2, spec.hair, PART);
    if (spec.style === 3) Paint.blob(ctx, headX - (spec.front ? -8.2 : 9), headY + 3.5, 2.9, 5.4, spec.hair, SMALL);
    if (spec.style === 2) Paint.blob(ctx, headX - profileShift * 2, headY - 10, 3.3, 3, spec.hair, SMALL);
  }
  Paint.blob(ctx, headX + profileShift, headY + 1, 7.5, 7.5, spec.skin, PART);
  // fringe or hood rim over the brow
  if (spec.hood) {
    ctx.strokeStyle = cloakShadow;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(headX + profileShift, headY + 1.4, 7.6, Math.PI * 1.12, Math.PI * 1.9);
    ctx.stroke();
  }
  if (spec.style !== 4) {
    const hair = spec.hair;
    ctx.fillStyle = Paint.outlineOf(hair);
    ctx.beginPath();
    ctx.ellipse(headX + profileShift - 1, headY - 4.2, 7.3, 4.2, -0.12, Math.PI * 0.98, Math.PI * 2.04);
    ctx.fill();
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.ellipse(headX + profileShift - 1, headY - 4.6, 6.6, 3.5, -0.12, Math.PI, TAU);
    ctx.fill();
    ctx.fillStyle = Paint.lighten(hair, 0.25);
    ctx.beginPath();
    ctx.ellipse(headX + profileShift - 3, headY - 6, 2.6, 1, -0.3, 0, TAU);
    ctx.fill();
  }
  if (spec.band) {
    ctx.fillStyle = Paint.outlineOf(spec.band);
    ctx.fillRect(headX + profileShift - 7.2, headY - 4.4, 14.4, 3.2);
    ctx.fillStyle = spec.band;
    ctx.fillRect(headX + profileShift - 6.8, headY - 3.9, 13.6, 2.1);
  }
  // eyes: dark, never black
  ctx.fillStyle = Paint.darken(spec.skin, 0.78);
  const eyeX = spec.front ? headX - 3 : headX + 2.2,
    otherEyeX = spec.front ? headX + 3 : headX + 6;
  if (idle === 3) {
    ctx.fillRect(eyeX - 1.4, headY + 1.5, 2.8, 1);
    ctx.fillRect(otherEyeX - 1.4, headY + 1.5, 2.8, 1);
  } // a blink: two closed lids
  else {
    ctx.beginPath();
    ctx.ellipse(eyeX, headY + 1.6, 1.15, 1.75, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(otherEyeX, headY + 1.6, spec.front ? 1.15 : 0.95, 1.75, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = Paint.lighten(spec.skin, 0.6);
    ctx.fillRect(eyeX - 0.2, headY + 0.5, 0.8, 0.8);
    ctx.fillRect(otherEyeX - 0.2, headY + 0.5, 0.8, 0.8);
  }
  if (spec.beard) {
    Paint.blob(ctx, headX + profileShift + (spec.front ? 0 : 1), headY + 6.4, 5.6, 4.2, spec.beard, SMALL);
  }

  // --- hands and what they hold
  let armX = cx + 9 + buildWidth,
    armY = 34 + bodyY;
  if (arm === 1) {
    armX = cx + 12.5 + buildWidth;
    armY = 30 + bodyY;
  } else if (arm === 2) {
    armX = cx + 9.5 + buildWidth;
    armY = 21.5 + bodyY;
  } else if (arm === 3) {
    armX = cx - 6;
    armY = 33 + bodyY;
  }
  const gear = spec.gear;
  if (gear === 'wand') {
    const angle = arm === 1 ? -0.12 : arm === 2 ? -1.35 : arm === 3 ? 2.6 : -0.95;
    const tipX = armX + Math.cos(angle) * 10,
      tipY = armY + Math.sin(angle) * 10;
    stick(ctx, Paint.darken(Palette.ui.brass, 0.25), 1.7, armX, armY, tipX, tipY);
    Paint.glow(ctx, tipX, tipY, arm === 1 || arm === 2 ? 13 : 9, Palette.hero.gold, 0.6);
    Paint.blob(ctx, tipX, tipY, 2.5, 2.5, Palette.hero.ember, FLAT);
    ctx.fillStyle = Palette.hero.flame;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 1.1, 0, TAU);
    ctx.fill();
  } else if (gear === 'bow') {
    const bowX = armX + 1.5,
      pull = arm === 1 ? 5 : 0,
      wood = Paint.darken(Palette.ui.brass, 0.15);
    ctx.lineCap = 'round';
    ctx.strokeStyle = Paint.outlineOf(wood);
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(bowX - 2, armY - 11);
    ctx.quadraticCurveTo(bowX + 6, armY, bowX - 2, armY + 11);
    ctx.stroke();
    ctx.strokeStyle = wood;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(bowX - 2, armY - 11);
    ctx.quadraticCurveTo(bowX + 6, armY, bowX - 2, armY + 11);
    ctx.stroke();
    ctx.strokeStyle = Palette.ui.parchment;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(bowX - 2, armY - 11);
    ctx.lineTo(bowX - 2 - pull, armY);
    ctx.lineTo(bowX - 2, armY + 11);
    ctx.stroke();
    if (arm === 1) {
      stick(ctx, Palette.ui.parchment, 0.9, bowX - 7, armY, bowX + 6, armY);
      ctx.fillStyle = Palette.hero.gold;
      ctx.beginPath();
      ctx.moveTo(bowX + 9, armY);
      ctx.lineTo(bowX + 5, armY - 2);
      ctx.lineTo(bowX + 5, armY + 2);
      ctx.closePath();
      ctx.fill();
    }
  } else if (gear === 'gauntlet') {
    const stone = Paint.lighten(Palette.look.cloak[6], 0.22);
    if (arm === 1 || arm === 2) Paint.glow(ctx, armX + 1, armY, 12, Palette.hero.gold, 0.5);
    Paint.blob(ctx, armX + 0.5, armY, 5, 4.6, stone, SMALL);
    ctx.strokeStyle = Palette.hero.gold;
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(armX - 1.4, armY - 1.6);
    ctx.lineTo(armX + 1.2, armY);
    ctx.lineTo(armX - 0.6, armY + 1.8);
    ctx.stroke();
  } else if (gear === 'staff' || gear === 'ringstaff') {
    const staffX = armX + 1.5;
    stick(ctx, Paint.darken(Palette.ui.brass, 0.3), 1.8, staffX, 46, staffX, 11 + bodyY);
    if (gear === 'staff') {
      // Maren's lantern holds the last spark of the Everwick (docs/LOOK.md, "Maren and the hero"): the
      // hero's own gold, a small low flame standing on the floor of a dim glass, with a close glow.
      const gold = Palette.hero.gold,
        flameFootY = 11.4 + bodyY; // fy = the foot of the flame
      Paint.glow(ctx, staffX, 9.4 + bodyY, 11 + swaying, gold, 0.5);
      ctx.fillStyle = Paint.outlineOf(Palette.ui.brass);
      ctx.fillRect(staffX - 3.4, 4.6 + bodyY, 6.8, 8.4);
      ctx.fillStyle = Paint.darken(Palette.hero.ember, 0.62);
      ctx.fillRect(staffX - 2.2, 6.2 + bodyY, 4.4, 5.2);
      ctx.fillStyle = Palette.hero.ember;
      ctx.fillRect(staffX - 1.6, flameFootY - 0.7, 3.2, 0.7);
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.moveTo(staffX + swaying * 0.7, flameFootY - 3.9);
      ctx.quadraticCurveTo(staffX + 2, flameFootY - 1, staffX, flameFootY);
      ctx.quadraticCurveTo(staffX - 2, flameFootY - 1, staffX + swaying * 0.7, flameFootY - 3.9);
      ctx.fill();
      ctx.fillStyle = Palette.hero.flame;
      ctx.beginPath();
      ctx.moveTo(staffX + swaying * 0.4, flameFootY - 2.4);
      ctx.quadraticCurveTo(staffX + 1, flameFootY - 0.7, staffX, flameFootY - 0.1);
      ctx.quadraticCurveTo(staffX - 1, flameFootY - 0.7, staffX + swaying * 0.4, flameFootY - 2.4);
      ctx.fill();
      ctx.fillStyle = Palette.ui.brassLight;
      ctx.fillRect(staffX - 3, 4.8 + bodyY, 6, 1.3);
      ctx.fillRect(staffX - 3, 11.6 + bodyY, 6, 1.2);
    } else {
      ctx.strokeStyle = Paint.outlineOf(Palette.ui.brassLight);
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.arc(staffX, 8 + bodyY, 4.6, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = Palette.ui.brassLight;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(staffX, 8 + bodyY, 4.6, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = Palette.region('cinderforge').accent;
      ctx.beginPath();
      ctx.arc(staffX, 8 + bodyY, 1.6 + swaying * 0.6, 0, TAU);
      ctx.fill();
    }
  } else if (gear === 'hammer') {
    stick(ctx, Paint.darken(Palette.ui.brass, 0.3), 2, armX, armY + 1, armX + 4 + swaying, armY - 14);
    Paint.poly(
      ctx,
      [
        armX - 1.5 + swaying,
        armY - 18.5,
        armX + 9.5 + swaying,
        armY - 16,
        armX + 8.5 + swaying,
        armY - 10.5,
        armX - 2.5 + swaying,
        armY - 13,
      ],
      Paint.lighten(Palette.look.cloak[6], 0.1),
      SMALL,
    );
  } else if (gear === 'jar') {
    const jarX = armX - 2.5,
      jarY = armY - 2,
      glass = Palette.region('glimmerdeep').detail,
      mote = Palette.resource('glim');
    Paint.glow(ctx, jarX, jarY, 12 + swaying, mote, 0.5);
    ctx.fillStyle = Paint.outlineOf(glass);
    Paint.roundedRect(ctx, jarX - 4.3, jarY - 5.3, 8.6, 10.6, 2.6);
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = Paint.darken(glass, 0.45);
    Paint.roundedRect(ctx, jarX - 3.2, jarY - 4.2, 6.4, 8.4, 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = mote;
    ctx.beginPath();
    ctx.arc(jarX + 0.4 - swaying * 1.6, jarY + 0.6 - swaying * 1.8, 1.5, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = Paint.lighten(glass, 0.5);
    ctx.fillRect(jarX - 2.4, jarY - 3.4, 1.1, 5);
    ctx.globalAlpha = 1;
    ctx.fillStyle = Palette.ui.brass;
    ctx.fillRect(jarX - 3.4, jarY - 6.4, 6.8, 1.8);
  }
  if (gear !== 'gauntlet') Paint.blob(ctx, armX, armY, 2.4, 2.3, spec.skin, SMALL);
  if (arm === 2 && !spec.lantern) Paint.blob(ctx, cx - 9.5 - buildWidth, 22.5 + bodyY, 2.4, 2.3, spec.skin, SMALL); // the off hand rises too, unless it holds the lantern
}

// ---- the two upright views ---------------------------------------------------------------------
// view 2, from the front: the figure walks down the screen toward the viewer. Both eyes show, the
// weapon hand comes forward (so the weapon points down the screen) and the lantern hangs at the side.
// view 1, from behind: the figure walks up the screen. No face; the cloak's back, the hair or hood,
// the quiver and the headband's knot carry it, and the lantern still shows at the side.
// Both use the heroes' gear only (wand, bow, gauntlet); the villagers stand in body() above.

const WOOD = Paint.darken(Palette.ui.brass, 0.25),
  BOW = Paint.darken(Palette.ui.brass, 0.15),
  QUIVER = Paint.darken(Palette.ui.brass, 0.2);

/**
 * A wand held at (handX, handY), its tip alight.
 * @param {CanvasRenderingContext2D} ctx the sprite's context
 * @param {FigureSpec} spec the figure
 * @param {number} handX the hand's x
 * @param {number} handY the hand's y
 * @param {number} angle the wand's direction, radians
 * @param {number} len its length
 * @param {number} big 0 at rest, 1 raised, 2 casting: a brighter tip
 */
function wand(ctx, spec, handX, handY, angle, len, big) {
  const tipX = handX + Math.cos(angle) * len,
    tipY = handY + Math.sin(angle) * len;
  stick(ctx, WOOD, big ? 1.9 : 1.7, handX, handY, tipX, tipY);
  Paint.glow(ctx, tipX, tipY, big === 2 ? 15 : big ? 13 : 9, Palette.hero.gold, big === 2 ? 0.7 : 0.6);
  Paint.blob(ctx, tipX, tipY, big === 2 ? 3.1 : 2.5, big === 2 ? 3.1 : 2.5, Palette.hero.ember, FLAT);
  ctx.fillStyle = Palette.hero.flame;
  ctx.beginPath();
  ctx.arc(tipX, tipY, big === 2 ? 1.5 : 1.1, 0, TAU);
  ctx.fill();
}
/**
 * The bow held upright at the side, as in the side view at rest.
 * @param {CanvasRenderingContext2D} ctx the sprite's context
 * @param {number} bowX the stave's x
 * @param {number} handY the hand's y
 */
function bowUpright(ctx, bowX, handY) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = Paint.outlineOf(BOW);
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(bowX - 2, handY - 11);
  ctx.quadraticCurveTo(bowX + 6, handY, bowX - 2, handY + 11);
  ctx.stroke();
  ctx.strokeStyle = BOW;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(bowX - 2, handY - 11);
  ctx.quadraticCurveTo(bowX + 6, handY, bowX - 2, handY + 11);
  ctx.stroke();
  ctx.strokeStyle = Palette.ui.parchment;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(bowX - 2, handY - 11);
  ctx.lineTo(bowX - 2, handY + 11);
  ctx.stroke();
}
/**
 * The bow drawn and aimed along the screen: the stave lies across the body. dir 1 = it bulges down
 * the screen (aimed at the viewer), -1 = up the screen (aimed away).
 * @param {CanvasRenderingContext2D} ctx the sprite's context
 * @param {number} bowX the middle of the stave, x
 * @param {number} y its y
 * @param {number} dir 1 or -1
 * @param {number} [half] half the stave's length (default 12)
 */
function bowAcross(ctx, bowX, y, dir, half) {
  const halfLen = half || 12;
  ctx.lineCap = 'round';
  ctx.strokeStyle = Paint.outlineOf(BOW);
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(bowX - halfLen, y);
  ctx.quadraticCurveTo(bowX, y + 11.5 * dir, bowX + halfLen, y);
  ctx.stroke();
  ctx.strokeStyle = BOW;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(bowX - halfLen, y);
  ctx.quadraticCurveTo(bowX, y + 11.5 * dir, bowX + halfLen, y);
  ctx.stroke();
  ctx.strokeStyle = Palette.ui.parchment;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(bowX - halfLen, y);
  ctx.lineTo(bowX, y - 4 * dir);
  ctx.lineTo(bowX + halfLen, y);
  ctx.stroke();
}
/**
 * A stone gauntlet with its rune, alight or not.
 * @param {CanvasRenderingContext2D} ctx the sprite's context
 * @param {number} x its x
 * @param {number} y its y
 * @param {number} scale its scale
 * @param {boolean} lit its rune glows
 */
function gauntlet(ctx, x, y, scale, lit) {
  const stone = Paint.lighten(Palette.look.cloak[6], 0.22);
  if (lit) Paint.glow(ctx, x + 1, y, 12 * scale, Palette.hero.gold, 0.5);
  Paint.blob(ctx, x + 0.5, y, 5 * scale, 4.6 * scale, stone, SMALL);
  ctx.strokeStyle = Palette.hero.gold;
  ctx.lineWidth = 1.2 * scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 1.4 * scale, y - 1.6 * scale);
  ctx.lineTo(x + 1.2 * scale, y);
  ctx.lineTo(x - 0.6 * scale, y + 1.8 * scale);
  ctx.stroke();
}
/**
 * A bare hand.
 * @param {CanvasRenderingContext2D} ctx the sprite's context
 * @param {FigureSpec} spec the figure; its skin
 * @param {number} x its x
 * @param {number} y its y
 */
function hand(ctx, spec, x, y) {
  Paint.blob(ctx, x, y, 2.4, 2.3, spec.skin, SMALL);
}
/**
 * A fold of cloth: one soft line.
 * @param {CanvasRenderingContext2D} ctx the sprite's context
 * @param {string} color color
 * @param {number} alpha opacity
 * @param {number} lineWidth line width
 * @param {number} x0 start x
 * @param {number} y0 start y
 * @param {number} x1 end x
 * @param {number} y1 end y
 */
function fold(ctx, color, alpha, lineWidth, x0, y0, x1, y1) {
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/**
 * The figure upright, seen from behind (view 1) or facing the viewer (view 2).
 * @param {CanvasRenderingContext2D} ctx the sprite's context, its origin moved to the figure's box
 * @param {FigureSpec} spec the figure
 */
function upright(ctx, spec) {
  const pose = POSE_UPRIGHT[spec.frame || 0] || POSE_UPRIGHT[0],
    back = spec.view === 1;
  const bodyY = pose[4],
    nod = back ? -pose[5] : pose[5],
    sway = pose[6],
    arm = pose[7],
    flare = pose[8];
  const cx = 24,
    headX = 24 + sway * 0.15,
    headY = 17 + bodyY + nod * 0.7;
  const buildWidth = spec.build === 1 ? 1.8 : 0;
  const cloak = spec.cloak,
    cloakShadow = Paint.darken(cloak, 0.28),
    cloakHighlight = Paint.lighten(cloak, 0.2),
    trim = spec.trim || Palette.ui.brassLight;
  const boot = Paint.darken(Palette.ui.brass, 0.5),
    gear = spec.gear;
  // From the front a thrown cloak lifts behind the shoulders; from behind it streams toward the viewer.
  const hem = (spec.cape ? 37 : 44) + (back ? flare * 2 : -flare * 2.5),
    wide = 12 + buildWidth + flare * (back ? 3 : 4.5),
    wing = back ? 0 : flare * 5;
  // the weapon hand at rest, raised (cast) or thrown out (dash, hurt)
  let armX = cx + 9.5 + buildWidth,
    armY = 34.5 + bodyY + sway * 0.3;
  if (arm === 2) {
    armX = cx + 10 + buildWidth;
    armY = 21.5 + bodyY;
  } else if (arm === 3) {
    armX = cx + 12.5 + buildWidth;
    armY = 30 + bodyY;
  }
  const farArmX = cx - 10.5 - buildWidth - sway * 0.5 - flare * 2,
    farArmY = 39.5 + bodyY - flare * 1.5;
  const bootLeft = 46.4 + pose[1],
    bootRight = 46.4 + pose[3];

  if (back) {
    // --- what the body hides: the weapon held out ahead, up the screen
    if (arm === 1) {
      if (gear === 'wand') wand(ctx, spec, cx + 7 + buildWidth, 29 + bodyY, -1.28, 17.5, 1);
      else if (gear === 'bow') bowAcross(ctx, cx, 31 + bodyY, -1, 15.5);
      else if (gear === 'gauntlet') gauntlet(ctx, cx + 12 + buildWidth, 24.5 + bodyY, 0.95, true);
    }
    Paint.blob(ctx, 20.3 + pose[0], bootLeft, 3.9, 2.7, boot, SMALL);
    Paint.blob(ctx, 27.7 + pose[2], bootRight, 3.9, 2.7, boot, SMALL);
    if (spec.cape || spec.noCloak) {
      Paint.blob(ctx, cx, 33.6 + bodyY, 7.4 + buildWidth, 9.6, spec.tunic, PART);
      ctx.fillStyle = Paint.outlineOf(trim);
      ctx.fillRect(cx - 6.8 - buildWidth, 35.4 + bodyY, 13.6 + buildWidth * 2, 3);
      ctx.fillStyle = trim;
      ctx.fillRect(cx - 6.2 - buildWidth, 36 + bodyY, 12.4 + buildWidth * 2, 1.8);
    }
    // --- the cloak's back: one mass, a lit fold to the left, the middle fold, a shaded one to the right
    if (!spec.noCloak) {
      Paint.poly(
        ctx,
        [
          cx - 9 - buildWidth,
          25 + bodyY,
          cx + 9 + buildWidth,
          25 + bodyY,
          cx + wide - sway,
          hem - 1,
          cx + 5 - sway * 1.3,
          hem + 1.5,
          cx - 2 - sway * 1.4,
          hem,
          cx - 8 - sway * 1.2,
          hem + 2,
          cx - wide - sway,
          hem - 0.5,
        ],
        cloak,
        PART,
      );
      fold(ctx, cloakHighlight, 0.55, 1.3, cx - 5 - buildWidth * 0.5, 30.5 + bodyY, cx - 7.6 - sway * 1.2, hem - 1.2);
      fold(ctx, cloakShadow, 0.7, 1.4, cx + 0.4, 29.5 + bodyY, cx - 1.6 - sway * 1.4, hem - 1.6);
      fold(ctx, cloakShadow, 0.55, 1.3, cx + 5.4 + buildWidth * 0.5, 30.5 + bodyY, cx + 5.6 - sway * 1.3, hem - 0.6);
      Paint.blob(ctx, cx, 26 + bodyY, 9.8 + buildWidth, 4.2, cloak, PART);
    }
    if (spec.pauldrons) {
      Paint.blob(ctx, cx - 8.6 - buildWidth, 25.4 + bodyY, 4.8, 3.8, spec.pauldrons, SMALL);
      Paint.blob(ctx, cx + 8.6 + buildWidth, 25.4 + bodyY, 4.8, 3.8, spec.pauldrons, SMALL);
    }
    if (spec.lantern) lantern(ctx, farArmX, farArmY, spec.lantern, spec.skin);
    // --- the head from behind
    if (spec.hood) {
      Paint.blob(ctx, headX, headY - 0.4, 10.2, 10.3, cloak, PART);
      fold(ctx, cloakShadow, 0.6, 1.4, headX + 0.6, headY - 8.4, headX + 0.2, headY + 5);
      if (spec.hood === 2) {
        Paint.poly(
          ctx,
          [headX - 4.6, headY + 3.2, headX + 5, headY + 3.2, headX + 1.2 - sway * 0.5, headY + 14],
          cloak,
          SMALL,
        );
      } // the point hangs down the back
    } else if (spec.style === 4) {
      Paint.blob(ctx, headX, headY + 0.2, 7.9, 8.1, spec.skin, PART);
    } else {
      const hair = spec.hair,
        hairLight = Paint.lighten(hair, 0.25),
        hairDark = Paint.outlineOf(hair);
      if (spec.style === 1) {
        // long hair lies on the mantle
        Paint.blob(ctx, headX - sway * 0.3, headY + 7.6, 8.7, 9, hair, SMALL);
        fold(ctx, hairDark, 0.4, 1.1, headX - 3, headY + 6, headX - 3.6 - sway * 0.3, headY + 14.5);
        fold(ctx, hairDark, 0.4, 1.1, headX + 3, headY + 6, headX + 3.2 - sway * 0.3, headY + 14.5);
      }
      Paint.blob(ctx, headX, headY - 0.8, 9.3, 9.2, hair, PART);
      // a lit lock at the crown and three combed strands running down from it (upright strokes: an
      // arc on the back of a head reads as a mouth)
      ctx.fillStyle = hairLight;
      ctx.beginPath();
      ctx.ellipse(headX - 3.2, headY - 5.6, 2.8, 1.1, -0.4, 0, TAU);
      ctx.fill();
      fold(ctx, hairDark, 0.32, 1.1, headX - 2.6, headY - 2.6, headX - 4.4, headY + 4.2);
      fold(ctx, hairDark, 0.32, 1.1, headX + 1, headY - 3.2, headX + 1.2, headY + 5);
      fold(ctx, hairDark, 0.32, 1.1, headX + 4.4, headY - 2.4, headX + 5.8, headY + 3.6);
      if (spec.style === 2) {
        Paint.blob(ctx, headX, headY - 10, 3.3, 3, hair, SMALL);
        ctx.fillStyle = trim;
        ctx.fillRect(headX - 2.3, headY - 8.1, 4.6, 1.4);
      }
    }
    if (spec.band && !spec.hood) {
      ctx.fillStyle = Paint.outlineOf(spec.band);
      ctx.fillRect(headX - 8.6, headY - 4.4, 17.2, 3.2);
      ctx.fillStyle = spec.band;
      ctx.fillRect(headX - 8.2, headY - 3.9, 16.4, 2.1);
      stick(ctx, spec.band, 1.1, headX + 1.2, headY - 2.4, headX + 4.2 - sway * 0.6, headY + 4.6);
      stick(ctx, spec.band, 1.1, headX + 0.2, headY - 2.4, headX + 0.8 - sway * 0.6, headY + 5.4); // the knot's two tails
      Paint.blob(ctx, headX + 0.6, headY - 2.9, 1.9, 1.7, spec.band, SMALL);
    }
    if (gear === 'bow') {
      // the quiver, slung across the back, its arrows over the bow-arm shoulder
      Paint.poly(
        ctx,
        [
          cx - 7.5,
          36 + bodyY,
          cx - 3.6,
          38 + bodyY,
          cx + 9.4 + buildWidth,
          22.5 + bodyY,
          cx + 5.4 + buildWidth,
          20 + bodyY,
        ],
        QUIVER,
        SMALL,
      );
      stick(ctx, Palette.ui.parchment, 1, cx + 6.4 + buildWidth, 20.6 + bodyY, cx + 8.4 + buildWidth, 15.6 + bodyY);
      stick(ctx, Palette.ui.parchment, 1, cx + 8.6 + buildWidth, 22 + bodyY, cx + 11.6 + buildWidth, 17.6 + bodyY);
    }
    // --- the weapon hand, when it is not out ahead
    if (arm !== 1) {
      if (gear === 'wand') {
        wand(ctx, spec, armX, armY, arm === 2 ? -1.35 : arm === 3 ? -0.5 : -1.15, 10, arm === 2 ? 1 : 0);
        hand(ctx, spec, armX, armY);
      } else if (gear === 'bow') {
        bowUpright(ctx, armX + 1.5, armY);
        hand(ctx, spec, armX, armY);
      } else if (gear === 'gauntlet') gauntlet(ctx, armX, armY, 1, arm === 2);
    }
    return;
  }

  // --- from the front. Behind the body: the cloak, the quiver's top, long hair.
  if (!spec.noCloak) {
    Paint.poly(
      ctx,
      [
        cx - 9 - buildWidth,
        25 + bodyY,
        cx + 9 + buildWidth,
        25 + bodyY,
        cx + wide - sway,
        hem - 1 - wing,
        cx + 5 - sway * 1.3,
        hem + 1.5,
        cx - 2 - sway * 1.4,
        hem,
        cx - 8 - sway * 1.2,
        hem + 2,
        cx - wide - sway,
        hem - 0.5 - wing,
      ],
      cloakShadow,
      PART,
    );
  }
  if (gear === 'bow') {
    Paint.poly(
      ctx,
      [
        cx - 13 - buildWidth,
        27 + bodyY,
        cx - 11.6 - buildWidth,
        17.6 + bodyY,
        cx - 7 - buildWidth,
        17.6 + bodyY,
        cx - 7.6 - buildWidth,
        27 + bodyY,
      ],
      QUIVER,
      SMALL,
    );
    stick(ctx, Palette.ui.parchment, 1, cx - 10.6 - buildWidth, 17.4 + bodyY, cx - 11.4 - buildWidth, 12.4 + bodyY);
    stick(ctx, Palette.ui.parchment, 1, cx - 8.4 - buildWidth, 17.4 + bodyY, cx - 8 - buildWidth, 13 + bodyY);
  }
  if (spec.style === 1 && !spec.hood) Paint.blob(ctx, headX, headY + 6.5, 9.6, 8.4, spec.hair, SMALL);
  // --- boots (the one stepping toward the viewer is the larger), body, belt
  Paint.blob(
    ctx,
    20.3 + pose[0],
    bootLeft,
    3.9 + Math.max(0, pose[1]) * 0.25,
    2.7 + Math.max(0, pose[1]) * 0.2,
    boot,
    SMALL,
  );
  Paint.blob(
    ctx,
    27.7 + pose[2],
    bootRight,
    3.9 + Math.max(0, pose[3]) * 0.25,
    2.7 + Math.max(0, pose[3]) * 0.2,
    boot,
    SMALL,
  );
  Paint.blob(ctx, cx, (spec.robe ? 35 : 33.6) + bodyY, 7.4 + buildWidth, spec.robe ? 11 : 9.6, spec.tunic, PART);
  ctx.fillStyle = Paint.outlineOf(trim);
  ctx.fillRect(cx - 6.8 - buildWidth, 35.4 + bodyY, 13.6 + buildWidth * 2, 3);
  ctx.fillStyle = trim;
  ctx.fillRect(cx - 6.2 - buildWidth, 36 + bodyY, 12.4 + buildWidth * 2, 1.8);
  // --- the cloak's two front edges and the mantle with its clasp
  if (!spec.noCloak) {
    Paint.poly(
      ctx,
      [
        cx - 9.5 - buildWidth,
        25 + bodyY,
        cx - 4.5,
        25 + bodyY,
        cx - 6.5 - sway * 0.6,
        hem - 2,
        cx - wide - sway,
        hem - 0.5 - wing,
      ],
      cloak,
      PART,
    );
    Paint.poly(
      ctx,
      [
        cx + 4.5,
        25 + bodyY,
        cx + 9.5 + buildWidth,
        25 + bodyY,
        cx + wide - sway,
        hem - 0.5 - wing,
        cx + 6.5 - sway * 0.6,
        hem - 2,
      ],
      cloak,
      PART,
    );
    Paint.blob(ctx, cx, 26 + bodyY, 9.8 + buildWidth, 4.2, cloak, PART);
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.arc(cx, 28.2 + bodyY, 1.7, 0, TAU);
    ctx.fill();
  }
  if (spec.pauldrons) {
    Paint.blob(ctx, cx - 8.6 - buildWidth, 25.4 + bodyY, 4.8, 3.8, spec.pauldrons, SMALL);
    Paint.blob(ctx, cx + 8.6 + buildWidth, 25.4 + bodyY, 4.8, 3.8, spec.pauldrons, SMALL);
  }
  if (spec.lantern) lantern(ctx, farArmX, farArmY, spec.lantern, spec.skin);
  // --- head: hair or hood, the face, both eyes
  const hoodY = headY + nod * 0.35;
  if (spec.hood) {
    if (spec.hood === 2) {
      Paint.poly(
        ctx,
        [headX - 5.6, headY - 7.6, headX + 2.4 - sway * 0.5, headY - 15.6, headX + 5.2, headY - 8],
        cloak,
        SMALL,
      );
    }
    Paint.blob(ctx, headX, headY - 0.4, 10.2, 10.3, cloak, PART);
  } else if (spec.style !== 4) {
    Paint.blob(ctx, headX, headY - 0.8, 9.3, 9.2, spec.hair, PART);
    if (spec.style === 2) Paint.blob(ctx, headX, headY - 10, 3.3, 3, spec.hair, SMALL);
  }
  Paint.blob(ctx, headX, hoodY + 1, 7.5, 7.5, spec.skin, PART);
  if (spec.hood) {
    ctx.strokeStyle = cloakShadow;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(headX, hoodY + 1.4, 7.6, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  }
  if (spec.style !== 4) {
    const hair = spec.hair;
    ctx.fillStyle = Paint.outlineOf(hair);
    ctx.beginPath();
    ctx.ellipse(headX - 1, hoodY - 4.2, 7.3, 4.2, -0.12, Math.PI * 0.98, Math.PI * 2.04);
    ctx.fill();
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.ellipse(headX - 1, hoodY - 4.6, 6.6, 3.5, -0.12, Math.PI, TAU);
    ctx.fill();
    ctx.fillStyle = Paint.lighten(hair, 0.25);
    ctx.beginPath();
    ctx.ellipse(headX - 3, hoodY - 6, 2.6, 1, -0.3, 0, TAU);
    ctx.fill();
  }
  if (spec.band) {
    ctx.fillStyle = Paint.outlineOf(spec.band);
    ctx.fillRect(headX - 7.2, hoodY - 4.4, 14.4, 3.2);
    ctx.fillStyle = spec.band;
    ctx.fillRect(headX - 6.8, hoodY - 3.9, 13.6, 2.1);
  }
  ctx.fillStyle = Paint.darken(spec.skin, 0.78);
  ctx.beginPath();
  ctx.ellipse(headX - 3, hoodY + 1.6 + nod * 0.2, 1.15, 1.75, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(headX + 3, hoodY + 1.6 + nod * 0.2, 1.15, 1.75, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = Paint.lighten(spec.skin, 0.6);
  ctx.fillRect(headX - 3.2, hoodY + 0.5 + nod * 0.2, 0.8, 0.8);
  ctx.fillRect(headX + 2.8, hoodY + 0.5 + nod * 0.2, 0.8, 0.8);

  // --- the weapon hand: forward of the body when it shoots, so the weapon points down the screen
  if (gear === 'wand') {
    if (arm === 1) {
      wand(ctx, spec, cx + 6, 34.5 + bodyY, 1.72, 9, 2);
      hand(ctx, spec, cx + 6, 34.5 + bodyY);
    } else {
      wand(ctx, spec, armX, armY, arm === 2 ? -1.35 : arm === 3 ? -0.5 : -1.15, 10, arm === 2 ? 1 : 0);
      hand(ctx, spec, armX, armY);
    }
  } else if (gear === 'bow') {
    if (arm === 1) {
      const beltX = cx + 1,
        y = 36 + bodyY;
      bowAcross(ctx, beltX, y, 1);
      stick(ctx, Palette.ui.parchment, 0.9, beltX, y - 4.5, beltX, y + 7.5);
      ctx.fillStyle = Palette.hero.gold;
      ctx.beginPath();
      ctx.moveTo(beltX, y + 11.5);
      ctx.lineTo(beltX - 2.3, y + 7);
      ctx.lineTo(beltX + 2.3, y + 7);
      ctx.closePath();
      ctx.fill();
      hand(ctx, spec, beltX, y - 4);
      hand(ctx, spec, beltX, y + 5);
    } else {
      bowUpright(ctx, armX + 1.5, armY);
      hand(ctx, spec, armX, armY);
    }
  } else if (gear === 'gauntlet') {
    if (arm === 1) gauntlet(ctx, cx + 4.5 + buildWidth, 38 + bodyY, 1.25, true);
    else gauntlet(ctx, armX, armY, 1, arm === 2);
  }
}
