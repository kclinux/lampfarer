// Panel `hearthmere_dawn`: the morning after. Light running down the valley from the Lantern, every
// window lit, people on their doorsteps lighting lamps from each other (STORY 4, 11.6). The Lampwrights'
// own picture again (`lampwrights`), the other way round: the fire going down the hill, house to house.
// Pan: from the Lantern, down and across the valley, to the street.
import { definePanel } from '../../core/registry.js';
import { Palette } from '../palette.js';
import {
  HEARTHGLADE,
  THORNWOOD,
  GLIMMERDEEP,
  HERO,
  mix,
  darken,
  lighten,
  rgba,
  wash,
  mist,
  glow,
  ridge,
  crest,
  clouds,
  dabs,
  tree,
  grass,
  house,
  smoke,
  figure,
  greatLantern,
  lanternLight,
  oathstone,
  noise,
  finish,
} from './_kit.js';

const LANTERN_X = 330,
  LANTERN_SIZE = 150;

definePanel('hearthmere_dawn', {
  layers: [
    // The dawn sky of `everwick_dawn`, a little later and fuller.
    {
      depth: 0,
      paint(ctx, width, height, rng) {
        const top = mix(HEARTHGLADE.alternate, GLIMMERDEEP.light, 0.4),
          rose = mix(HEARTHGLADE.alternate, HEARTHGLADE.accent, 0.6),
          peach = lighten(HEARTHGLADE.accent, 0.3),
          cream = lighten(HEARTHGLADE.accent, 0.75);
        wash(ctx, 0, 0, width, height, [0, top, 0.2, mix(top, rose, 0.6), 0.38, peach, 0.5, cream, 1, cream]);
        glow(ctx, 980, 330, 620, cream, 0.6);
        glow(ctx, 980, 330, 200, lighten(HERO.flame, 0.3), 0.6);
        clouds(
          ctx,
          rng,
          10,
          -60,
          70,
          width + 120,
          190,
          mix(top, rose, 0.5),
          lighten(HEARTHGLADE.accent, 0.55),
          0.55,
          10,
          5,
        );
        clouds(ctx, rng, 6, -60, 250, width + 120, 60, mix(rose, peach, 0.4), cream, 0.6, 8, 4);
        const far = mix(rose, HEARTHGLADE.alternate, 0.4);
        ridge(ctx, width, height, rng, {
          y: 330,
          amplitude: 46,
          len: 260,
          top: mix(far, peach, 0.3),
          bot: mix(far, cream, 0.6),
          fall: 110,
          rim: cream,
          rimAlpha: 0.35,
          rimWidth: 2,
          rimDir: 0,
        });
        ridge(ctx, width, height, rng, {
          y: 360,
          amplitude: 28,
          len: 180,
          top: mix(far, HEARTHGLADE.alternate, 0.3),
          bot: mix(far, cream, 0.5),
          fall: 120,
          brush: 160,
          depth: 60,
          mist: cream,
          mistAlpha: 0.3,
        });
        finish(ctx, width, height, rng, 0.4);
      },
    },
    // The Lantern on its hill, Oathstone beside it, and the valley filling with light below them.
    {
      depth: 0.35,
      paint(ctx, width, height, rng) {
        const cool = mix(THORNWOOD.base, HEARTHGLADE.alternate, 0.45),
          haze = lighten(HEARTHGLADE.accent, 0.5),
          lit = mix(THORNWOOD.light, HERO.gold, 0.4);
        const crestY = ridge(ctx, width, height, rng, {
          y: 392,
          amplitude: 12,
          len: 400,
          shape(x) {
            const fraction = (x - LANTERN_X - 58) / 255;
            return -128 * Math.exp(-fraction * fraction * fraction * fraction) + (x - 300) * 0.05;
          },
          top: mix(cool, haze, 0.3),
          bot: mix(THORNWOOD.base, HEARTHGLADE.alternate, 0.3),
          fall: 250,
          brush: 640,
          depth: 270,
          strokeLength: 16,
          lit,
        });
        ctx.save();
        crest(ctx, crestY, width, height);
        ctx.clip();
        // the light going down the valley: a long warm river of it, widening
        for (let i = 0; i < 9; i++) {
          const along = i / 8;
          glow(ctx, LANTERN_X + 90 + along * 760, 330 + along * 260, 130 + along * 150, HERO.gold, 0.2 - along * 0.06);
        }
        // the road, and the river beside it catching the sky
        ctx.strokeStyle = rgba(lighten(HEARTHGLADE.light, 0.3), 0.6);
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(LANTERN_X + 40, 300);
        ctx.bezierCurveTo(LANTERN_X + 160, 380, 560, 380, 660, 450);
        ctx.bezierCurveTo(760, 520, 900, 540, 1210, 640);
        ctx.stroke();
        ctx.strokeStyle = rgba(lighten(HEARTHGLADE.accent, 0.7), 0.7);
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(1210, 420);
        ctx.bezierCurveTo(1000, 440, 900, 470, 760, 470);
        ctx.bezierCurveTo(560, 470, 420, 540, 200, 560);
        ctx.stroke();
        ctx.lineCap = 'butt';
        ctx.restore();
        // far farms and hamlets, every one with its lamp lit
        for (let i = 0; i < 46; i++) {
          const x = 30 + rng.next() * 1150,
            y = crestY(x) + 24 + rng.next() * 170,
            size = 12 + (y - 380) * 0.1;
          if (Math.abs(x - LANTERN_X) < 120 && y < 340) continue;
          if (rng.chance(0.4)) tree(ctx, rng, x + size, y + 2, size * 1.3, mix(THORNWOOD.base, cool, 0.4));
          house(ctx, rng, x, y, size, {
            far: true,
            lamp: HERO.gold,
            dim: 0,
            door: 'open',
            flip: rng.chance(0.5),
            wall: mix(HEARTHGLADE.light, cool, 0.3),
            roof: mix(HEARTHGLADE.alternate, cool, 0.3),
          });
          glow(ctx, x, y - size * 0.2, size * 2.2, HERO.gold, 0.3);
        }
        const groundY = crestY(LANTERN_X + 124);
        oathstone(ctx, rng, LANTERN_X + 124, groundY + 8, LANTERN_SIZE * 0.95, {
          runeAlpha: 0.8,
          rune: HERO.gold,
          eyeAlpha: 0.9,
          eye: HERO.gold,
          heart: HERO.gold,
          heartAlpha: 0.9,
          top: THORNWOOD.midtone,
          topAlpha: 0.5,
          grass: mix(THORNWOOD.midtone, THORNWOOD.light, 0.3),
          shade: 0.5,
        });
        const flame = greatLantern(ctx, rng, LANTERN_X, crestY(LANTERN_X) + 6, LANTERN_SIZE, { lit: 1 });
        lanternLight(ctx, rng, flame[0], flame[1], LANTERN_SIZE, 1.15);
        mist(ctx, 0, 400, width, 160, haze, 0.2);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // A street going down the hill: doors open, lamps passing from hand to hand.
    {
      depth: 0.7,
      paint(ctx, width, height, rng) {
        const turf = mix(THORNWOOD.midtone, HEARTHGLADE.midtone, 0.35),
          deep = mix(THORNWOOD.base, HEARTHGLADE.dark, 0.4),
          wave = noise(rng, 3);
        const crestY = ridge(ctx, width, height, rng, {
          y: 482,
          amplitude: 6,
          len: 300,
          shape(x) {
            return -70 + (1200 - x) * 0.085 + wave(x / 300) * 6 - 60 * Math.exp((-(x - 1250) * (x - 1250)) / 90000);
          },
          top: lighten(turf, 0.1),
          bot: deep,
          fall: 210,
          brush: 620,
          depth: 200,
          strokeLength: 14,
          lit: mix(THORNWOOD.light, HERO.gold, 0.4),
        });
        ctx.save();
        crest(ctx, crestY, width, height);
        ctx.clip();
        // the street
        ctx.fillStyle = rgba(mix(HEARTHGLADE.light, HEARTHGLADE.midtone, 0.3), 0.75);
        ctx.beginPath();
        ctx.moveTo(-10, crestY(0) + 44);
        for (let x = 0; x <= width; x += 40) ctx.lineTo(x, crestY(x) + 40 - x * 0.012);
        for (let x = width; x >= 0; x -= 40) ctx.lineTo(x, crestY(x) + 78 + x * 0.02);
        ctx.closePath();
        ctx.fill();
        for (let i = 0; i < 9; i++) glow(ctx, 120 + i * 130, crestY(120 + i * 130) + 60, 120, HERO.gold, 0.14);
        ctx.restore();
        const cloaks = Palette.look.cloak,
          hairs = Palette.look.hair,
          skins = Palette.look.skin;
        // houses along the far side of the street, each with its people at the door
        const lots = [
          [150, 112],
          [345, 100],
          [540, 118],
          [735, 104],
          [925, 122],
          [1110, 108],
        ];
        for (let i = 0; i < lots.length; i++) {
          const x = lots[i][0],
            size = lots[i][1],
            y = crestY(x) + 34;
          tree(ctx, rng, x + size * 0.72, y - 4, size * 0.85, mix(THORNWOOD.base, THORNWOOD.midtone, 0.4), {
            lit: mix(THORNWOOD.light, HERO.gold, 0.4),
          });
          house(ctx, rng, x, y, size, { lamp: HERO.gold, dim: 0, door: 'open', flip: i % 2 === 1 });
          smoke(
            ctx,
            rng,
            x + (i % 2 ? -1 : 1) * size * 0.2,
            y - size * 0.72,
            90,
            lighten(HEARTHGLADE.accent, 0.5),
            0.35,
          );
          glow(ctx, x, y - size * 0.15, size * 1.1, HERO.gold, 0.25);
        }
        // the light handed on: every pair is someone giving and someone taking
        const pairs = [
          [226, 46, 0],
          [432, 44, 1],
          [630, 48, 0],
          [828, 46, 1],
          [1020, 50, 0],
        ];
        for (let i = 0; i < pairs.length; i++) {
          const x = pairs[i][0],
            size = pairs[i][1],
            y = crestY(x) + 62 + (i % 2) * 6;
          figure(ctx, x - size * 0.42, y, size * (0.92 + rng.next() * 0.14), {
            cloak: cloaks[(i * 3 + 1) % 8],
            hair: hairs[(i * 2 + 1) % 8],
            skin: skins[(i + 1) % 6],
            dir: 1,
            carry: pairs[i][2] ? 'lantern' : 'tongs',
          });
          figure(ctx, x + size * 0.5, y + 2, size * (0.7 + rng.next() * 0.3), {
            cloak: cloaks[(i * 5 + 4) % 8],
            hair: hairs[(i * 3 + 4) % 8],
            skin: skins[(i + 3) % 6],
            dir: -1,
            carry: 'lantern',
            lightAlpha: 0.75,
          });
        }
        // and children running ahead with theirs
        figure(ctx, 530, crestY(530) + 84, 30, { cloak: cloaks[4], hair: hairs[4], dir: 1, carry: 'lantern' });
        figure(ctx, 742, crestY(742) + 88, 28, { cloak: cloaks[0], hair: hairs[2], dir: 1, carry: 'lantern' });
        mist(ctx, 0, height - 170, width, 170, darken(deep, 0.3), 0.75);
        finish(ctx, width, height, rng, 0.5);
      },
    },
    // Nearest: a lamp post, lit, and the verge.
    {
      depth: 1,
      paint(ctx, width, height, rng) {
        const deep = mix(HEARTHGLADE.dark, THORNWOOD.dark, 0.5),
          wave = noise(rng, 3),
          iron = darken(HEARTHGLADE.alternate, 0.6);
        glow(ctx, 150, 452, 240, HERO.gold, 0.3);
        ctx.strokeStyle = iron;
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(150, 660);
        ctx.lineTo(150, 482);
        ctx.stroke();
        ctx.lineCap = 'butt';
        ctx.fillStyle = iron;
        ctx.beginPath();
        ctx.moveTo(128, 482);
        ctx.lineTo(172, 482);
        ctx.lineTo(164, 428);
        ctx.lineTo(136, 428);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(126, 428);
        ctx.lineTo(174, 428);
        ctx.lineTo(150, 404);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = HERO.gold;
        ctx.beginPath();
        ctx.moveTo(136, 478);
        ctx.lineTo(164, 478);
        ctx.lineTo(159, 433);
        ctx.lineTo(141, 433);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = HERO.flame;
        ctx.beginPath();
        ctx.ellipse(150, 460, 5, 12, 0, 0, 6.3);
        ctx.fill();
        glow(ctx, 150, 456, 70, HERO.flame, 0.6);
        /**
         * The near ground's crest.
         * @param {number} x the x
         * @returns {number} the y
         */
        const crestY = function (x) {
          return (
            640 +
            wave(x / 220) * 7 -
            26 * Math.exp((-x * x) / 80000) -
            30 * Math.exp((-(x - 1200) * (x - 1200)) / 60000)
          );
        };
        crest(ctx, crestY, width, height);
        ctx.fillStyle = deep;
        ctx.fill();
        dabs(ctx, rng, 60, 0, 640, 360, 30, rgba(HERO.gold, 0.12), { len: 20, width: 1.6, jitter: 0.1 });
        grass(ctx, rng, crestY, 0, width, 140, 16, deep);
        finish(ctx, width, height, rng, 0.4);
      },
    },
  ],
});
