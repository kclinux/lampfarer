// emitter. A Lampwright lamp that throws a beam: a view of puzzle-core's emitter record. The beam
// is drawn here from room.puzzle.beams (every segment whose emitter is this one), in the glow layer so the
// darkness never hides it: a wide soft band, a bright core, and motes running along it in the
// direction of travel, so the player can see where the light goes and which way. Where it ends on a
// receptor or a crystal it flares; where it ends on a wall or a stone it splashes faintly.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Renderer } from '../../gfx/renderer.js';
import { Sprites } from '../../gfx/sprites.js';
import { TAU } from '../../core/mathx.js';
import { TILE, HALF, DIR_VEC, sfx, fx, frozenArgs, drawGlyph, glyphArgs, regionId, makeLight } from './_common.js';

// The beam's color: a pale lamp-light, cooler than the hero's gold so the two never mix up.
const BEAM = Paint.lighten(Palette.resource('glass'), 0.62),
  BEAM_CORE = Paint.lighten(Palette.resource('glass'), 0.9);

defineSprite(
  'obj:emitter',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, dir: string, on: number, color: string }>} */ ({
    width: 44,
    height: 52,
    anchorX: 22,
    anchorY: 32,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        brass = Paint.mix(palette.alternate, Palette.ui.brassLight, 0.55),
        stone = Paint.mix(palette.alternate, palette.midtone, 0.3);
      Paint.poly(ctx, [8, 30, 36, 30, 38, 50, 6, 50], stone);
      Paint.blob(ctx, 22, 24, 15, 15, brass, { shade: 0.35, highlight: 0.3 });
      Paint.blob(ctx, 22, 24, 9, 9, Paint.darken(brass, 0.45), { shade: 0.1, highlight: 0 });
      // the lens points in the beam's direction (drawn as a lit rim on that side)
      const vec = DIR_VEC[args.dir];
      Paint.blob(
        ctx,
        22 + vec[0] * 10,
        24 + vec[1] * 10,
        6.5,
        6.5,
        args.on ? BEAM : Paint.mix(BEAM, palette.dark, 0.6),
        {
          shade: 0.2,
          highlight: 0.5,
          lineWidth: 1.5,
        },
      );
      if (args.color) {
        ctx.beginPath();
        ctx.arc(22, 24, 15, 0, TAU);
        ctx.lineWidth = 2;
        ctx.strokeStyle = args.color;
        ctx.stroke();
      }
      Paint.grain(ctx, 4, 6, 36, 44, rng, 0.8);
    },
  }),
);

/** @typedef {import('./_common.js').GlyphArgs} GlyphArgs */
/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ on: Readonly<{ region: string, dir: string, on: number, color: string }>, off: Readonly<{ region: string, dir: string, on: number, color: string }>, glyph: GlyphArgs | null, glyphGlow: GlyphArgs | null, litLight: Light, offLight: Light, dir: string, hitTimer: number }} EmitterData an emitter's own state, in emitter.data */
defineObject(
  'emitter',
  /** @satisfies {import('../objects.js').ObjectDefinition<EmitterData, import('../puzzle-core.js').EmitterRecord>} */ ({
    init(emitter) {
      const region = regionId(emitter),
        dir = typeof emitter.params.dir === 'string' ? emitter.params.dir : 'e',
        group = typeof emitter.params.group === 'string' ? emitter.params.group : null;
      const color = group ? Palette.group(group).color : '';
      emitter.shadow = 16;
      emitter.shadowY = 12;
      emitter.cullR = 60 * TILE; // its beam can cross the whole room
      emitter.data = {
        on: frozenArgs('em|' + region + '|' + dir + '|1|' + color, { region, dir, on: 1, color }),
        off: frozenArgs('em|' + region + '|' + dir + '|0|' + color, { region, dir, on: 0, color }),
        glyph: group ? glyphArgs(group, 'lit', 4) : null,
        glyphGlow: group ? glyphArgs(group, 'glow', 4) : null,
        litLight: makeLight(120, BEAM, 0.8),
        offLight: makeLight(40, BEAM, 0.25),
        dir,
        hitTimer: 0,
      };
    },
    update(emitter, room, dt) {
      const record = emitter.record,
        on = !!record && record.on;
      emitter.light = on ? emitter.data.litLight : emitter.data.offLight;
      // a small flare where the beam ends, now and then
      if (record && on) {
        emitter.data.hitTimer -= dt;
        if (emitter.data.hitTimer <= 0) {
          emitter.data.hitTimer = 0.35;
          const beams = room.puzzle.beams;
          for (let i = beams.length - 1; i >= 0; i--) {
            if (beams[i].emitter === record.index) {
              fx('beam_hit', (beams[i].x1 + 0.5) * TILE, (beams[i].y1 + 0.5) * TILE);
              break;
            }
          }
        }
      }
    },
    draw(ctx, emitter) {
      const on = !!emitter.record && emitter.record.on;
      Sprites.draw(ctx, Sprites.get('obj:emitter', on ? emitter.data.on : emitter.data.off), emitter.rx, emitter.ry);
      if (emitter.data.glyph) drawGlyph(ctx, emitter.data.glyph, emitter.rx, emitter.ry + 12);
    },
    drawGlow(ctx, emitter) {
      if (emitter.data.glyphGlow) drawGlyph(ctx, emitter.data.glyphGlow, emitter.rx, emitter.ry + 12, 0.4);
      const record = emitter.record;
      if (!record || !record.on) return;
      const beams = emitter.room.puzzle.beams,
        time = Renderer.time;
      const vec = DIR_VEC[emitter.data.dir];
      Paint.glow(ctx, emitter.rx + vec[0] * 10, emitter.ry - 8 + vec[1] * 10, 30, BEAM, 0.7);
      ctx.lineCap = 'round';
      let last = -1;
      for (let i = 0; i < beams.length; i++) if (beams[i].emitter === record.index) last = i;
      for (let i = 0; i < beams.length; i++) {
        const segment = beams[i];
        if (segment.emitter !== record.index) continue;
        let x0 = (segment.x0 + 0.5) * TILE,
          y0 = (segment.y0 + 0.5) * TILE,
          x1 = (segment.x1 + 0.5) * TILE,
          y1 = (segment.y1 + 0.5) * TILE;
        const dx = Math.sign(x1 - x0),
          dy = Math.sign(y1 - y0);
        if (segment.x0 === record.x && segment.y0 === record.y) {
          x0 += dx * 14;
          y0 += dy * 14;
        }
        // the last segment: into the face of what stops it (a wall: up to the tile edge)
        if (i === last) {
          const hit = emitter.room.objectAt(segment.x1, segment.y1);
          if (hit && hit !== emitter) {
            x1 -= dx * 12;
            y1 -= dy * 12;
          } else {
            x1 += dx * HALF;
            y1 += dy * HALF;
          }
        }
        const beamOffsetY = -8; // the beam runs at the height of the lens
        ctx.strokeStyle = BEAM;
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.moveTo(x0, y0 + beamOffsetY);
        ctx.lineTo(x1, y1 + beamOffsetY);
        ctx.stroke();
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 3;
        ctx.strokeStyle = BEAM_CORE;
        ctx.beginPath();
        ctx.moveTo(x0, y0 + beamOffsetY);
        ctx.lineTo(x1, y1 + beamOffsetY);
        ctx.stroke();
        // motes running with the light: which way it travels
        const len = Math.abs(x1 - x0) + Math.abs(y1 - y0);
        ctx.fillStyle = BEAM_CORE;
        ctx.globalAlpha = 0.9;
        for (let pos = (time * 90) % 26; pos < len; pos += 26) {
          ctx.beginPath();
          ctx.arc(x0 + dx * pos, y0 + beamOffsetY + dy * pos, 2.2, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        if (i === last) Paint.glow(ctx, x1, y1 + beamOffsetY, 26 + Math.sin(time * 8) * 3, BEAM, 0.8);
      }
      ctx.lineCap = 'butt';
    },
    onPuzzle(emitter, room, event) {
      if (event.type !== 'emitter') return;
      sfx(event.on ? 'beam_on' : 'beam_off', emitter);
    },
  }),
);
