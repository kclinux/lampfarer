// Kernel debug helper: __LF.extensions.kernel_gfx. Used by tests/e2e/kernel.gfx.mjs to prove the gfx
// kernel in a real browser. Other debug helpers follow this shape: a `<name>.debug.js` file that
// calls defineDebug. Debug build only.
import { defineDebug } from '../../core/debug.js';
import { VIEW_WIDTH, VIEW_HEIGHT, TILE, MAX_PARTICLES } from '../../core/const.js';
import { Renderer } from '../renderer.js';
import { Sprites, makeCanvas } from '../sprites.js';
import { TextDraw } from '../text.js';
import { Camera } from '../camera.js';
import { TileCache } from '../tilecache.js';
import { Particles } from '../particles.js';
import { Lights } from '../lights.js';
import { Post } from '../post.js';
import { Telegraph } from '../telegraph.js';
import { Panels } from '../panels.js';
import { Time } from '../../core/clock.js';

const orbLit = { lit: 1 },
  orbDim = { lit: 0 };

/** The helpers under __LF.extensions.kernel_gfx. */
const helpers = {
  selfTest() {
    const out = {};
    // A stand-in room: 24 x 14 with a wall border, a pit and water. Only tileAt and a few fields are needed.
    const width = 24,
      height = 14;
    /** @type {import('../tilecache.js').CacheRoom} */
    const room = {
      id: 'zz_kernel_gfx',
      region: 'zz_kernel',
      width,
      height,
      tileAt(x, y) {
        if (x < 0 || y < 0 || x >= width || y >= height) return 0;
        if (x === 0 || y === 0 || x === width - 1 || y === height - 1) return 1;
        if (y === 7 && x > 8 && x < 12) return 5;
        if (y === 9 && x === 5) return 4;
        return (x + y) % 7 === 0 ? 3 : 2;
      },
    };
    TileCache.build(room);
    Camera.reset();
    Camera.setRoom(width * TILE, height * TILE);
    out.cameraSmallRoom = [Camera.x, Camera.y];
    // Sprites: cached per args, fallback for a missing key.
    const first = Sprites.get('zz_kernel_orb', orbLit),
      again = Sprites.get('zz_kernel_orb', orbLit),
      dim = Sprites.get('zz_kernel_orb', orbDim);
    out.spriteCached = first === again;
    out.spriteArgsDiffer = first !== dim;
    out.spritePixels = Sprites.pixels;
    out.flashCached = Sprites.flash(first) === Sprites.flash(first);
    // TextDraw: measure, wrap, cut.
    const style = { size: 18 };
    out.measure = TextDraw.measure('Lampfarer', style) > 40;
    out.wrapLines = TextDraw.wrap('one two three four five six seven eight nine ten', style, 120).length;
    out.wrapCached = TextDraw.wrap('one two three', style, 60) === TextDraw.wrap('one two three', style, 60);
    // Particles: the pool is fixed.
    Particles.clear();
    for (let i = 0; i < 600; i++) Particles.emit('zz_kernel_spark', 480, 280);
    out.particlesCapped = Particles.count === MAX_PARTICLES;
    Particles.clear();
    Particles.emit('zz_kernel_puff', 300, 300);
    Particles.emit('zz_kernel_spark', 520, 300);
    Particles.text(480, 240, '12', 'dmg');
    Particles.text(500, 240, '30', 'crit');
    Particles.ring(480, 280, 10, 80, 0.5, '#ffd27a');
    Particles.setWeather('zz_kernel_motes');
    for (let i = 0; i < 20; i++) {
      Time.advance();
      Particles.update();
      Lights.update(1 / 60);
    }
    out.particles = Particles.count;
    // Lights, telegraphs, post.
    const lid = Lights.add(200, 200, 120, '#ffd9a0', 1);
    Telegraph.clear();
    const telegraphId = Telegraph.circle(700, 300, 60, 0.5, { sfx: null });
    Telegraph.rect(120, 380, 80, 40, 0.5, { sfx: null });
    Telegraph.update(0.3);
    Post.reset();
    Post.vignette(0.4, 0);
    /** @type {import('../renderer.js').DrawItem[]} */
    const items = [
      {
        x: 480,
        y: 280,
        rx: 0,
        ry: 0,
        def: {
          draw(ctx, item) {
            Sprites.draw(ctx, Sprites.get('zz_kernel_orb', orbLit), item.rx, item.ry);
          },
          drawGlow(ctx, item) {
            Sprites.drawTransformed(ctx, Sprites.glow('#ffc46b'), item.rx, item.ry, 0, 1.5, 1.5, 0.6);
          },
        },
        shadow: 12,
        light: { r: 140, color: '#ffc46b', i: 1, flicker: 0.2 },
      },
      {
        x: 300,
        y: 320,
        rx: 0,
        ry: 0,
        def: {
          draw(ctx, item) {
            Sprites.draw(ctx, Sprites.get('zz_kernel_orb', orbDim), item.rx, item.ry);
          },
        },
        shadow: 12,
      },
      {
        x: 300,
        y: 200,
        rx: 0,
        ry: 0,
        def: {
          draw(ctx, item) {
            Sprites.draw(ctx, Sprites.get('zz_kernel_absent'), item.rx, item.ry);
          },
        },
      },
    ];
    Renderer.world(
      {
        room,
        items,
        count: items.length,
        dark: 0.55,
        ui(ctx) {
          TextDraw.draw(ctx, 'gfx self-test', 16, 28, { size: 18, color: '#ecdcb6', shadow: true });
          TextDraw.rich(
            ctx,
            'Plain and *gold* text that wraps over two lines.',
            16,
            44,
            { size: 16, color: '#ecdcb6' },
            220,
          );
        },
      },
      0,
    );
    out.drawn = Renderer.drawn;
    out.lights = Lights.count;
    out.telegraphs = Telegraph.count;
    out.telegraphDone = Telegraph.done(telegraphId);
    Telegraph.update(0.3);
    out.telegraphDoneAfter = Telegraph.done(telegraphId);
    Lights.remove(lid);
    // Panels: at most 2 in memory; a missing one gets a plain stand-in.
    Panels.prepare(['zz_kernel_panel', 'zz_kernel_absent_a', 'zz_kernel_absent_b']);
    out.panels = Panels.count;
    out.scale = Renderer.scale;
    out.canvas = [Renderer.context.canvas.width, Renderer.context.canvas.height];
    out.view = [VIEW_WIDTH, VIEW_HEIGHT];
    out.makeCanvas = makeCanvas(3.2, 1).width;
    return out;
  },
  cleanup() {
    Particles.clear();
    Particles.setWeather('none');
    Lights.clear();
    Telegraph.clear();
    Post.reset();
    TileCache.clear();
    Panels.clear();
    Camera.reset();
  },
};
/** @typedef {typeof helpers} KernelGfxDebug The gfx kernel's self-test, __LF.extensions.kernel_gfx (DebugGroups) */

defineDebug('kernel_gfx', helpers);
