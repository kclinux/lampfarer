// block. A pushable stone. A view of puzzle-core's block record: the kernel moves o.x, o.y over
// the slide, puzzle-core decides everything. Reads as pushable: a dressed stone with a push-notch on
// each side and a carved band, clearly different from the round-topped pillars of the tilesets.
import { defineObject, defineSprite } from '../../core/registry.js';
import { Paint } from '../../gfx/paint.js';
import { Palette } from '../../gfx/palette.js';
import { Sprites } from '../../gfx/sprites.js';
import { TAU } from '../../core/mathx.js';
import { TILE, HALF, sfx, fx, frozenArgs, drawSprite, regionId, makeLight } from './_common.js';

defineSprite(
  'obj:block',
  /** @satisfies {import('../../gfx/sprites.js').SpriteDefinition<{ region: string }>} */ ({
    width: 44,
    height: 50,
    anchorX: 22,
    anchorY: 28,
    paint(ctx, width, height, args, rng) {
      const palette = Palette.region(args.region),
        stone = Paint.mix(palette.alternate, palette.light, 0.22);
      // body (front face), then the lit top
      Paint.poly(ctx, [4, 12, 40, 12, 40, 44, 4, 44], Paint.darken(stone, 0.18), { shade: 0.2 });
      Paint.roundedRect(ctx, 4, 5, 36, 26, 4);
      ctx.fillStyle = stone;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = Paint.outlineOf(stone);
      ctx.stroke();
      // carved band and a ring glyph on the face
      ctx.fillStyle = Paint.darken(stone, 0.35);
      ctx.fillRect(6, 33, 32, 2);
      ctx.beginPath();
      ctx.arc(22, 18, 6.5, 0, TAU);
      ctx.lineWidth = 2;
      ctx.strokeStyle = Paint.darken(stone, 0.3);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(21.4, 17.4, 6.5, Math.PI * 1.05, Math.PI * 1.6);
      ctx.strokeStyle = Paint.lighten(stone, 0.35);
      ctx.stroke();
      // push notches: a small chevron cut into each side, the sign that it moves
      ctx.fillStyle = Paint.darken(stone, 0.45);
      ctx.beginPath();
      ctx.moveTo(22, 6);
      ctx.lineTo(26, 10);
      ctx.lineTo(18, 10);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(22, 30);
      ctx.lineTo(26, 26);
      ctx.lineTo(18, 26);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(5, 18);
      ctx.lineTo(9, 14);
      ctx.lineTo(9, 22);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(39, 18);
      ctx.lineTo(35, 14);
      ctx.lineTo(35, 22);
      ctx.closePath();
      ctx.fill();
      Paint.grain(ctx, 2, 2, width - 4, height - 4, rng, 1.2);
    },
  }),
);

/** @typedef {{ sprite: Readonly<{ region: string }>, bump: number, sink: number }} BlockData a block's own state, in block.data */
defineObject(
  'block',
  /** @satisfies {import('../objects.js').ObjectDefinition<BlockData, import('../puzzle-core.js').BlockRecord>} */ ({
    init(block) {
      block.shadow = 17;
      block.shadowY = 14;
      block.sortBias = 0;
      block.data = { sprite: frozenArgs('blk|' + regionId(block), { region: regionId(block) }), bump: 0, sink: 0 };
      // a faint rim so stones never vanish in the dark
      block.light = makeLight(46, Palette.region(regionId(block)).light, 0.25);
    },
    update(block, room, dt) {
      const data = block.data;
      if (data.bump > 0) data.bump = Math.max(0, data.bump - dt * 6);
      if (data.sink > 0) data.sink = Math.max(0, data.sink - dt * 3);
      // Puzzle-core marks a stone gone the moment it is pushed; it stays on screen until its slide ends.
      let moving = false;
      for (let i = 0; i < room.tweens.length; i++) if (room.tweens[i].object === block) moving = true;
      block.hidden = !!block.record && block.record.gone && !moving && data.sink <= 0;
      block.shadow = block.record && block.record.gone ? 0 : 17;
    },
    draw(ctx, block) {
      if (!block.record) return;
      const data = block.data,
        bump = data.bump,
        squash = 1 + bump * 0.06;
      if (data.sink > 0) {
        Sprites.drawTransformed(
          ctx,
          Sprites.get('obj:block', data.sprite),
          block.rx,
          block.ry + (1 - data.sink) * 10,
          0,
          0.7 + data.sink * 0.3,
          0.7 + data.sink * 0.3,
          data.sink,
        );
        return;
      }
      if (bump > 0) {
        ctx.save();
        ctx.translate(block.rx, block.ry + 14);
        ctx.scale(squash, 2 - squash);
        ctx.translate(-block.rx, -block.ry - 14);
      }
      drawSprite(ctx, data.sprite, 'obj:block', block.rx, block.ry);
      if (bump > 0) ctx.restore();
    },
    onRoomEvent(block, room, name) {
      if (name === 'reset') {
        block.data.sink = 0;
        block.data.bump = 0;
      }
    },
    onPuzzle(block, room, event) {
      if (event.type === 'block_move') {
        sfx(event.slide ? 'block_slide' : 'block_push', block);
        fx('block_dust', (event.fromX + 0.5) * TILE, (event.fromY + 0.5) * TILE + 12);
        const duration = 0.25 + ((event.distance - 1) * 40) / 300;
        sfx('block_stop', block, duration);
        block.data.bump = 1;
      } else if (event.type === 'block_sink') {
        block.data.sink = 1;
        sfx('block_sink', block);
        sfx(event.into === 'lava' ? 'lava_hiss' : 'splash', block);
        fx(event.into === 'lava' ? 'splash_lava' : 'splash_water', (event.x + 0.5) * TILE, (event.y + 0.5) * TILE);
      } else if (event.type === 'block_fall') {
        block.data.sink = 1;
        sfx('block_fall', block);
        fx('dust_land', (event.x + 0.5) * TILE, (event.y + 0.5) * TILE + HALF * 0.3);
      }
    },
  }),
);
