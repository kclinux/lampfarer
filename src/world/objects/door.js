// door. A view of puzzle-core's door record. Closed: a banded wooden door in a stone arch, and
// on it a sigil that says what opens it: the group's glyph ('group:X'), a keyhole ('key'), crossed
// blades ('enemies': clear the room), the puzzle mark ('solved': solve the room), a wax seal
// ('flag:...': something elsewhere in the story). Open: the threshold stays, with the sigil worn
// into it. A key door is the one door the hero acts on: E spends a small key of the region.
import { defineObject, defineSprite } from '../../core/registry.js';
import { translate } from '../../core/strings.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Sprites } from '../../gfx/sprites.js';
import { Progress } from '../../game/progress.js';
import { Game } from '../../game/state.js';
import { Flags } from '../../game/flags.js';
import { KINDLING_IDS } from '../../core/const.js';
import { TAU } from '../../core/mathx.js';
import {
  sfx,
  fx,
  frozenArgs,
  drawSprite,
  drawGlyph,
  glyphArgs,
  groupStyle,
  lockGroup,
  regionId,
  makeLight,
  toward,
  toast,
  flameIn,
  KINDLING_COLOR,
  KINDLING_FOOT,
} from './_common.js';

// hg_01's Hollow door (STORY: a stone door marked with three empty sockets): the door with id
// `hollow_door` carries a stone lintel over it and its twin, with one socket per Kindling, lit in that
// Kindling's color once the player holds it (flag kindling.<id>). Both doors drop their wax seal.
const KINDLING_FLAGS = KINDLING_IDS.map((id) => 'kindling.' + id);
const SOCKET_GAP = 13;

/**
 * A lock param's kind, one letter for the sprite key.
 * @param {unknown} lock the lock param
 * @returns {string} 'g' group, 'k' key, 'e' enemies, 'f' flag, 's' anything else
 */
function lockKind(lock) {
  return typeof lock !== 'string'
    ? 's'
    : lock.startsWith('group:')
      ? 'g'
      : lock === 'key'
        ? 'k'
        : lock === 'enemies'
          ? 'e'
          : lock.startsWith('flag:')
            ? 'f'
            : 's';
}

/**
 * The sigil of a lock kind, centered at x, y. Group locks draw their glyph separately.
 * @param {CanvasRenderingContext2D} ctx the drawing context
 * @param {string} kind the lock kind of lockKind
 * @param {number} x center x, px
 * @param {number} y center y, px
 * @param {string} ink the dark color
 * @param {string} metal the metal color
 */
function sigil(ctx, kind, x, y, ink, metal) {
  ctx.lineWidth = 2;
  if (kind === 'k') {
    ctx.beginPath();
    ctx.arc(x, y - 2, 3.4, 0, TAU);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 2, y);
    ctx.lineTo(x + 2, y);
    ctx.lineTo(x + 3, y + 6);
    ctx.lineTo(x - 3, y + 6);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y + 1, 8, 0, TAU);
    ctx.strokeStyle = metal;
    ctx.stroke();
  } else if (kind === 'e') {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x - 6, y - 6);
    ctx.lineTo(x + 6, y + 6);
    ctx.moveTo(x + 6, y - 6);
    ctx.lineTo(x - 6, y + 6);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = metal;
    ctx.beginPath();
    ctx.moveTo(x - 7, y + 3);
    ctx.lineTo(x - 3, y + 7);
    ctx.moveTo(x + 7, y + 3);
    ctx.lineTo(x + 3, y + 7);
    ctx.stroke();
  } else if (kind === 'f') {
    ctx.beginPath();
    ctx.arc(x, y, 6.5, 0, TAU);
    ctx.fillStyle = metal;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y - 3.5);
    ctx.lineTo(x + 3, y + 2.5);
    ctx.lineTo(x - 3, y + 2.5);
    ctx.closePath();
    ctx.fillStyle = ink;
    ctx.fill();
  } else if (kind === 's') {
    // the puzzle mark: four dots round a ring, the same mark as the reset rune's border
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, TAU);
    ctx.strokeStyle = metal;
    ctx.stroke();
    for (let k = 0; k < 4; k++) {
      const angle = (k * Math.PI) / 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.arc(x + Math.cos(angle) * 6, y + Math.sin(angle) * 6, 1.8, 0, TAU);
      ctx.fillStyle = ink;
      ctx.fill();
    }
  }
}

defineSprite(
  'obj:door',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, lock: string, color: string }>} */ ({
    width: 44,
    height: 58,
    anchorX: 22,
    anchorY: 38,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        stone = Paint.mix(palette.alternate, palette.light, 0.12),
        wood = Paint.mix(palette.midtone, Paint.darken(Palette.ui.brass, 0.1), 0.5),
        metal = Paint.mix(palette.alternate, palette.light, 0.45);
      Paint.poly(ctx, [1, 10, 43, 10, 43, 56, 1, 56], Paint.darken(stone, 0.15));
      Paint.roundedRect(ctx, 1, 1, 42, 20, 10);
      ctx.fillStyle = stone;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = Paint.outlineOf(stone);
      ctx.stroke();
      Paint.poly(ctx, [6, 12, 38, 12, 38, 56, 6, 56], wood, { shade: 0.3 });
      ctx.fillStyle = Paint.darken(wood, 0.35);
      for (let k = 1; k < 4; k++) ctx.fillRect(6 + k * 8, 13, 1.5, 43);
      ctx.fillStyle = metal;
      ctx.fillRect(6, 22, 32, 3);
      ctx.fillRect(6, 44, 32, 3);
      ctx.fillStyle = Paint.lighten(metal, 0.3);
      ctx.fillRect(6, 22, 32, 1);
      // the sigil plate
      Paint.blob(ctx, 22, 34, 10, 10, Paint.darken(wood, 0.45), { shade: 0.1, highlight: 0 });
      if (args.lock !== 'g') sigil(ctx, args.lock, 22, 34, Paint.darken(wood, 0.7), metal);
      else {
        ctx.beginPath();
        ctx.arc(22, 34, 10, 0, TAU);
        ctx.lineWidth = 2;
        ctx.strokeStyle = args.color;
        ctx.stroke();
      }
      Paint.grain(ctx, 0, 0, width, height, rng, 1.1);
    },
  }),
);
defineSprite(
  'obj:door_open',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string }>} */ ({
    width: 40,
    height: 40,
    paint(ctx, width, height, args) {
      const palette = Palette.region(args.region),
        shade = Paint.mix(palette.alternate, palette.dark, 0.35);
      Paint.roundedRect(ctx, 2, 26, 36, 10, 3);
      ctx.fillStyle = shade;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = Paint.outlineOf(shade);
      ctx.stroke();
      ctx.fillStyle = Paint.darken(shade, 0.3);
      ctx.fillRect(2, 2, 5, 34);
      ctx.fillRect(33, 2, 5, 34);
    },
  }),
);

/** @typedef {import('./_common.js').GlyphArgs} GlyphArgs */
/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ lock: string, group: string | null, sprite: Readonly<{ region: string, lock: string, color: string }>, open: Readonly<{ region: string }>, glyphPlate: GlyphArgs | null, glyphGlow: GlyphArgs | null, opening: number, lit: Light, hollow?: { dx: number, stone: string, line: string, hole: string, lit: Light, any: boolean } }} DoorData a door's own state, in door.data */
defineObject(
  'door',
  /** @satisfies {import('../objects.js').ObjectDefinition<DoorData, import('../puzzle-core.js').DoorRecord>} */ ({
    init(door, room) {
      const hollow = door.params.id === 'hollow_door',
        hollowDoor = hollow ? null : room.find('hollow_door');
      const twin =
        !!hollowDoor &&
        hollowDoor.type === 'door' &&
        hollowDoor.tileY === door.tileY &&
        Math.abs(hollowDoor.tileX - door.tileX) === 1 &&
        hollowDoor.params.lock === door.params.lock;
      const region = regionId(door),
        lock = hollow || twin ? 'n' : lockKind(door.params.lock),
        group = lockGroup(door.params.lock),
        style = groupStyle(group);
      door.data = {
        lock,
        group,
        sprite: frozenArgs('dr|' + region + '|' + lock + '|' + style.color, {
          region,
          lock,
          color: style.color,
        }),
        open: frozenArgs('do|' + region, { region }),
        glyphPlate: group ? glyphArgs(group, 'lit', 6) : null,
        glyphGlow: group ? glyphArgs(group, 'glow', 6) : null,
        opening: door.record && door.record.open ? 1 : 0,
        lit: makeLight(55, group ? style.color : Palette.region(region).light, 0.35),
      };
      door.sortBias = 6;
      if (hollow) {
        // the lintel spans this door and its twin (east or west of it)
        const lintelTwin = room.objects.find(
          (other) =>
            other !== door &&
            other.type === 'door' &&
            other.tileY === door.tileY &&
            Math.abs(other.tileX - door.tileX) === 1 &&
            other.params.lock === door.params.lock,
        );
        const stone = Paint.mix(Palette.region(region).alternate, Palette.region(region).light, 0.2);
        door.data.hollow = {
          dx: lintelTwin ? (lintelTwin.tileX - door.tileX) * 20 : 0,
          stone,
          line: Paint.outlineOf(stone),
          hole: Paint.darken(stone, 0.65),
          lit: makeLight(60, KINDLING_COLOR.root, 0.5),
          any: false,
        };
        door.sortBias = 7; // over its twin, which the lintel overlaps
      }
    },
    update(door, room, dt) {
      const open = !!door.record && door.record.open;
      door.data.opening = toward(door.data.opening, open ? 1 : 0, 3.5, dt);
      door.shadow = door.data.opening < 0.9 ? 18 : 0;
      door.light = !open && door.data.group ? door.data.lit : null;
      const hollow = door.data.hollow;
      if (hollow) {
        hollow.any = false;
        for (let i = 0; i < KINDLING_FLAGS.length; i++) if (Flags.get(KINDLING_FLAGS[i])) hollow.any = true;
        door.light = hollow.any ? hollow.lit : door.light;
      }
    },
    drawDecal(ctx, door) {
      if (door.data.opening > 0) drawSprite(ctx, door.data.open, 'obj:door_open', door.rx, door.ry, door.data.opening);
    },
    draw(ctx, door) {
      const opened = door.data.opening;
      if (opened >= 1) return;
      // opening: the door swings back into the dark (a squash toward its top edge, fading)
      if (opened <= 0) drawSprite(ctx, door.data.sprite, 'obj:door', door.rx, door.ry);
      else {
        Sprites.drawTransformed(
          ctx,
          Sprites.get('obj:door', door.data.sprite),
          door.rx,
          door.ry - opened * 6,
          0,
          1,
          1 - opened * 0.7,
          1 - opened,
        );
      }
      if (door.data.glyphPlate) drawGlyph(ctx, door.data.glyphPlate, door.rx, door.ry - 4 - opened * 6, 1 - opened);
    },
    // The Hollow door's lintel and sockets stay when the door opens: they are in the over layer, above
    // both doors and the hero passing under.
    drawOver(ctx, door) {
      const hollow = door.data.hollow;
      if (!hollow) return;
      const cx = door.rx + hollow.dx,
        cy = door.ry - 27;
      Paint.roundedRect(ctx, cx - 26, cy - 9, 52, 18, 5);
      ctx.fillStyle = hollow.stone;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = hollow.line;
      ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const x = cx + (i - 1) * SOCKET_GAP;
        ctx.beginPath();
        ctx.arc(x, cy, 5, 0, TAU);
        ctx.fillStyle = hollow.hole;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = hollow.line;
        ctx.stroke();
        if (Flags.get(KINDLING_FLAGS[i])) {
          const id = KINDLING_IDS[i];
          flameIn(ctx, x, cy + 4, 13, 0, KINDLING_COLOR[id], KINDLING_FOOT[id]);
        }
      }
    },
    drawGlow(ctx, door) {
      if (door.data.glyphGlow && door.data.opening < 1) {
        drawGlyph(ctx, door.data.glyphGlow, door.rx, door.ry - 4, 0.45 * (1 - door.data.opening));
      }
      const hollow = door.data.hollow;
      if (hollow && hollow.any) {
        for (let i = 0; i < 3; i++) {
          if (Flags.get(KINDLING_FLAGS[i])) {
            Paint.glow(
              ctx,
              door.rx + hollow.dx + (i - 1) * SOCKET_GAP,
              door.ry - 30,
              16,
              KINDLING_COLOR[KINDLING_IDS[i]],
              0.8,
            );
          }
        }
      }
    },
    prompt(door) {
      const record = door.record;
      if (!record || record.open || record.lock !== 'key') return null;
      return Game.res.keys[door.room.region] > 0 ? 'obj.prompt.unlock' : 'obj.prompt.need_key';
    },
    interact(door, room) {
      const record = door.record;
      if (!record || record.open || record.lock !== 'key') return;
      if (Progress.useKey(room.region)) {
        sfx('key_use', door);
        room.act({ type: 'ext', key: 'key:' + door.key, on: true });
      } else {
        sfx('door_locked', door);
        toast(translate('obj.door.locked'), 'info', true);
      }
    },
    onPuzzle(door, room, event) {
      if (event.type !== 'door') return;
      sfx(event.open ? 'door_open' : 'gate_close', door);
      fx('gate_dust', door.x, door.y + 14);
    },
  }),
);
