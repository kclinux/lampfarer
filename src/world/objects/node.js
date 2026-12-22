// node. A resource node: a resin knot, a Deepglass cluster or a Cinder Ore vein (`kind`, else the
// region's material). Three hero shots break it; each hit cracks it further. Broken, it drops 1 to 2
// of its material (`node_<kind>` drop table) and tells the bus (`node:break`, which the bounties
// count). Broken nodes stay broken until the hero next returns to Hearthglade (ARCHITECTURE 5.3):
// Game.rooms[id].n = Game.hubVisits + 1 and bit i of nb for the room's i-th node.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Events } from '../../core/events.js';
import { clamp } from '../../core/mathx.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Drops } from '../../game/drops.js';
import { Game, State } from '../../game/state.js';
import { sfx, fx, frozenArgs, drawSprite, regionId, makeLight } from './_common.js';

/**
 * Hits a resource node takes before it breaks.
 */
export const NODE_HITS = 3;
/** @type {Record<string, string>} */
const REGION_KIND = {
  thornwood: 'resin',
  glimmerdeep: 'glass',
  cinderforge: 'ore',
  hearthglade: 'resin',
  hollow: 'ore',
};
/**
 * The resource a node gives: its `kind` param, or its region's resource.
 * @param {{ params: { kind?: string }, room: { region: string } }} node the node
 * @returns {string} 'resin', 'glass' or 'ore'
 */
export function nodeKind(node) {
  return node.params.kind === 'resin' || node.params.kind === 'glass' || node.params.kind === 'ore'
    ? node.params.kind
    : REGION_KIND[node.room.region] || 'resin';
}

defineSprite(
  'obj:node',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string, kind: string, stage: number }>} */ ({
    width: 44,
    height: 44,
    anchorX: 22,
    anchorY: 26,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        rock = Paint.mix(palette.alternate, palette.dark, 0.25),
        resourceColor = Palette.resource(args.kind);
      if (args.stage >= 3) {
        for (let k = 0; k < 4; k++) {
          Paint.blob(ctx, 10 + k * 8, 32 + (k % 2) * 2, 4, 2.5, rock, { lineWidth: 1, shade: 0.15 });
        }
        return;
      }
      if (args.kind === 'resin') {
        // a knotted stump weeping amber-green resin
        Paint.blob(ctx, 22, 28, 15, 11, Paint.mix(palette.midtone, palette.dark, 0.35), { shade: 0.3 });
        for (let k = 0; k < 3; k++) {
          Paint.blob(ctx, 14 + k * 8, 22 + (k % 2) * 4, 4.5, 5.5, resourceColor, { highlight: 0.45, lineWidth: 1.2 });
        }
      } else if (args.kind === 'glass') {
        Paint.blob(ctx, 22, 32, 14, 7, rock, { shade: 0.3 });
        Paint.poly(ctx, [14, 32, 17, 12, 21, 32], resourceColor, { highlight: 0.45, lineWidth: 1.2 });
        Paint.poly(ctx, [19, 32, 24, 6, 29, 32], Paint.lighten(resourceColor, 0.15), {
          highlight: 0.45,
          lineWidth: 1.2,
        });
        Paint.poly(ctx, [26, 32, 31, 16, 34, 32], resourceColor, { highlight: 0.45, lineWidth: 1.2 });
      } else {
        Paint.blob(ctx, 22, 27, 16, 12, rock, { shade: 0.35 });
        for (let k = 0; k < 4; k++) {
          ctx.beginPath();
          ctx.moveTo(10 + k * 7, 20 + (k % 2) * 6);
          ctx.lineTo(16 + k * 7, 26 + (k % 2) * 3);
          ctx.lineWidth = 2.4;
          ctx.strokeStyle = resourceColor;
          ctx.stroke();
        }
      }
      // cracks for each hit taken
      ctx.strokeStyle = Paint.darken(rock, 0.6);
      ctx.lineWidth = 1.5;
      if (args.stage >= 1) {
        ctx.beginPath();
        ctx.moveTo(12, 20);
        ctx.lineTo(18, 27);
        ctx.lineTo(15, 33);
        ctx.stroke();
      }
      if (args.stage >= 2) {
        ctx.beginPath();
        ctx.moveTo(32, 18);
        ctx.lineTo(27, 26);
        ctx.lineTo(31, 34);
        ctx.stroke();
      }
      Paint.grain(ctx, 4, 4, 36, 36, rng, 1.3);
    },
  }),
);

/** @typedef {import('./_common.js').Light} Light */
/** @typedef {{ kind: string, bit: number, hits: number, shake: number, sprite: Readonly<{ region: string, kind: string, stage: number }>[], glow: Light }} NodeData a node's own state, in node.data */
defineObject(
  'node',
  /** @satisfies {import('../objects.js').ObjectDefinition<NodeData, import('../puzzle-core.js').StaticRecord>} */ ({
    init(node, room) {
      const region = regionId(node),
        kind = nodeKind(node);
      const nodes = room.byType('node');
      node.data = {
        kind,
        bit: 1 << clamp(nodes.indexOf(node), 0, 15),
        hits: 0,
        shake: 0,
        sprite: [],
        glow: makeLight(48, Palette.resource(kind), 0.4),
      };
      for (let stage = 0; stage <= 3; stage++) {
        node.data.sprite.push(frozenArgs('nd|' + region + '|' + kind + '|' + stage, { region, kind, stage }));
      }
      const roomRecord = Game.rooms.get(room.id);
      if (roomRecord && roomRecord.n === Game.hubVisits + 1 && roomRecord.nb & node.data.bit) {
        node.data.hits = NODE_HITS;
        node.state = 'broken';
      }
      node.shadow = node.state === 'broken' ? 0 : 15;
      node.shadowY = 10;
    },
    // A node broken on an earlier visit stops nothing: the kernel built it solid, so clear it once.
    update(node, room, dt) {
      const data = node.data;
      if (node.state === 'broken' && node.record && node.record.solid) room.setStatic(node, false);
      if (data.shake > 0) data.shake = Math.max(0, data.shake - dt * 6);
      node.light = node.state === 'broken' ? null : data.glow;
    },
    drawDecal(ctx, node) {
      if (node.state === 'broken') drawSprite(ctx, node.data.sprite[3], 'obj:node', node.rx, node.ry);
    },
    draw(ctx, node) {
      if (node.state === 'broken') return;
      drawSprite(
        ctx,
        node.data.sprite[Math.min(2, node.data.hits)],
        'obj:node',
        node.rx + Math.sin(node.data.shake * 30) * node.data.shake * 2,
        node.ry,
      );
    },
    onShot(node, room, shot) {
      if (node.state === 'broken') return 'pass';
      if (shot.team !== 'hero') return 'stop';
      const data = node.data;
      data.hits++;
      data.shake = 1;
      fx('hit_spark', shot.x, shot.y);
      if (data.hits < NODE_HITS) {
        sfx('hit_armor', node, 0, 0.6);
        return 'stop';
      }
      node.state = 'broken';
      node.shadow = 0;
      room.setStatic(node, false);
      const roomRecord = State.room(room.id);
      if (roomRecord.n !== Game.hubVisits + 1) {
        roomRecord.n = Game.hubVisits + 1;
        roomRecord.nb = 0;
      }
      roomRecord.nb |= data.bit;
      State.touch();
      sfx('node_break', node);
      fx('node_break', node.x, node.y - 6);
      Drops.roll('node_' + data.kind, node.x, node.y);
      Events.emit('node:break', { roomId: room.id, kind: data.kind, x: node.x, y: node.y });
      return 'stop';
    },
  }),
);
